// spec/projects/index.md, "Story: Keep my work mine"
import { execFile } from "node:child_process";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { constants, type BigIntStats } from "node:fs";
import { lstat, open, opendir, readFile, realpath } from "node:fs/promises";
import { createServer, type IncomingMessage } from "node:http";
import { devNull, homedir } from "node:os";
import { isAbsolute, join, resolve, sep } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { promisify } from "node:util";
import { Schema } from "effect";
import { defineCommand } from "../runner.ts";

const limit = 20 * 1024 * 1024;
const freshness = 120_000;
const digest = (data: Uint8Array | string) => createHash("sha256").update(data).digest("hex");
const label = Schema.String.check(Schema.isPattern(/^(?!.*:\/\/)[^\p{Cc}]{1,512}$/u));
const binding = { key: Schema.String, id: label };
const project = { org: label, project: label };
const hostResource = Schema.Struct({
  ...binding,
  sqlite: Schema.optionalKey(Schema.NonEmptyString),
  postgres: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_.-]+$/))),
  files: Schema.optionalKey(Schema.NonEmptyString),
  service: Schema.optionalKey(Schema.NonEmptyString),
});
const inventory = Schema.Struct({
  ...binding, sqlite: Schema.Boolean, postgres: Schema.Boolean, files: Schema.Boolean, service: Schema.Boolean,
});
const config = Schema.Struct({ ...project, resources: Schema.Array(hostResource).check(Schema.isMinLength(1)) });
const request = Schema.Struct({ ...project, at: Schema.Int, nonce: label, resources: Schema.Array(inventory) });
const strict = { onExcessProperty: "error" } as const;
type Resource = typeof hostResource.Type;
type Entry = { kind: "sqlite" | "postgres" | "files" | "service"; name: string; sha256: string; base64: string };

async function inspect(path: string, directory = false) {
  const stat = await lstat(path, { bigint: true });
  if (!isAbsolute(path) || path !== await realpath(path) ||
      !(directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1n)) throw new Error("Unsafe snapshot source");
  return stat;
}

function unchanged(before: BigIntStats, after: BigIntStats) {
  if (before.dev !== after.dev || before.ino !== after.ino || before.size !== after.size ||
      before.ctimeNs !== after.ctimeNs || before.mtimeNs !== after.mtimeNs) throw new Error("Snapshot source changed");
}

async function readRegular(path: string, remaining: number) {
  const info = await inspect(path);
  if (info.size > BigInt(remaining)) throw new Error("Snapshot too large");
  const handle = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    unchanged(info, await handle.stat({ bigint: true }));
    const bytes = Buffer.alloc(Number(info.size));
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset);
      if (!bytesRead) throw new Error("Incomplete snapshot");
      offset += bytesRead;
    }
    unchanged(info, await inspect(path));
    return bytes;
  } finally {
    await handle.close();
  }
}

async function configuration(path: string) {
  const privateFile = await inspect(path);
  if ((privateFile.mode & 0o077n) !== 0n) throw new Error("Use a private configuration file");
  const value = Schema.decodeUnknownSync(Schema.fromJsonString(config), strict)(await readFile(path, "utf8"));
  const keys = new Set<string>();
  const ids = new Set<string>();
  const sources = [path, process.env.PGSERVICEFILE ?? join(homedir(), ".pg_service.conf"), process.env.PGPASSFILE ?? join(homedir(), ".pgpass")];
  const resources = [];
  for (const item of value.resources) {
    if (keys.has(item.key) || ids.has(item.id) || !(item.sqlite || item.postgres || item.service || item.files)) throw new Error("Invalid binding");
    keys.add(item.key);
    ids.add(item.id);
    for (const file of [item.sqlite, item.service]) {
      if (file) {
        await inspect(file);
        sources.push(file);
      }
    }
    if (item.files) await inspect(item.files, true);
    resources.push({ key: item.key, id: item.id, sqlite: !!item.sqlite, postgres: !!item.postgres, service: !!item.service, files: !!item.files });
  }
  for (const item of value.resources) {
    const dir = item.files;
    if (dir && (dir === sep || sources.some((file) => resolve(file).startsWith(dir + sep)))) throw new Error("File store must be isolated");
  }
  return { bindings: value.resources, plan: { org: value.org, project: value.project, resources } };
}

function matches(plan: Awaited<ReturnType<typeof configuration>>["plan"], input: typeof request.Type) {
  return plan.org === input.org && plan.project === input.project && plan.resources.length === input.resources.length &&
    plan.resources.every((item) => input.resources.some((other) =>
      item.key === other.key && item.id === other.id && item.sqlite === other.sqlite &&
      item.postgres === other.postgres && item.files === other.files && item.service === other.service));
}

async function verifyDatabaseFiles(path: string) {
  for (const suffix of ["", "-wal", "-shm", "-journal"]) {
    try {
      await inspect(path + suffix);
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
  }
}

async function sqlite(path: string, remaining: number) {
  const info = await inspect(path);
  if (!info.size) throw new Error("No database");
  await verifyDatabaseFiles(path);
  const header = Buffer.from("ok\n0\nPRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\n");
  const footer = Buffer.from("COMMIT;\n");
  const result = await promisify(execFile)("sqlite3", [
    "-readonly", "-safe", "-batch", "-bail", "-init", devNull, path,
    "PRAGMA trusted_schema=OFF; BEGIN; PRAGMA integrity_check;",
    "SELECT count(*) FROM pragma_table_list WHERE schema='main' AND (type='virtual' OR lower(name)='_cf_kv');",
    ".dump --preserve-rowids",
  ], { env: { PATH: process.env.PATH }, encoding: "buffer", timeout: 30_000, maxBuffer: remaining + header.length + footer.length });
  const dump = result.stdout;
  const after = await inspect(path);
  if (info.dev !== after.dev || info.ino !== after.ino || result.stderr.length || !dump.subarray(0, header.length).equals(header) ||
      !dump.subarray(-footer.length).equals(footer)) throw new Error("Incomplete SQLite dump");
  return Buffer.concat([Buffer.from("PRAGMA defer_foreign_keys=TRUE;\n"), dump.subarray(header.length, -footer.length)]);
}

async function postgres(profile: string, remaining: number) {
  const { PATH, HOME, PGSERVICEFILE, PGPASSFILE } = process.env;
  const env = { PATH, HOME, PGSERVICEFILE, PGPASSFILE, PGCONNECT_TIMEOUT: "8", PGOPTIONS: "-c default_transaction_read_only=on" };
  const { stdout, stderr } = await promisify(execFile)("pg_dump", [
    "--format=custom", "--no-password", "--no-owner", "--no-privileges", "--no-tablespaces", "--no-subscriptions",
    "--lock-wait-timeout=5s", "--dbname=service=" + profile,
  ], { env, encoding: "buffer", timeout: 60_000, maxBuffer: remaining });
  if (stderr.length || stdout.subarray(0, 5).toString() !== "PGDMP") throw new Error("Incomplete PostgreSQL dump");
  const verify = async (...args: string[]) => {
    const process = promisify(execFile)("pg_restore", args, { env: { PATH }, timeout: 30_000, maxBuffer: limit });
    process.child.stdin?.on("error", () => undefined).end(stdout);
    const checked = await process;
    if (checked.stderr) throw new Error("Invalid PostgreSQL dump");
    return checked.stdout;
  };
  if (/^\d+;\s+\d+\s+\d+\s+(SERVER|FOREIGN TABLE|FOREIGN DATA WRAPPER|USER MAPPING)\b/m.test(await verify("--list"))) {
    throw new Error("External PostgreSQL resources require a separate snapshot");
  }
  await verify("--exit-on-error", "--file=" + devNull);
  return stdout;
}

async function capture(bindings: readonly Resource[]) {
  let remaining = limit;
  let count = 0;
  const resources = [];
  for (const item of bindings) {
    const capturedAt = new Date().toISOString();
    const entries: Entry[] = [];
    const add = (kind: Entry["kind"], name: string, data: Buffer) => {
      remaining -= data.length;
      if (remaining < 0 || ++count > 5000) throw new Error("Snapshot too large");
      entries.push({ kind, name, sha256: digest(data), base64: data.toString("base64") });
    };
    if (item.sqlite) add("sqlite", "sqlite.sql", await sqlite(item.sqlite, remaining));
    if (item.postgres) add("postgres", "postgres.dump", await postgres(item.postgres, remaining));
    if (item.service) {
      const file = await readRegular(item.service, remaining);
      if (!/^FROM\s+\S/im.test(new TextDecoder("utf-8", { fatal: true }).decode(file))) throw new Error("Invalid service recipe");
      add("service", "Dockerfile", file);
    }
    if (item.files) {
      const root = item.files;
      const visit = async (folder: string) => {
        const path = join(root, folder);
        const before = await inspect(path, true);
        for await (const child of await opendir(path)) {
          if (/[\p{Cc}\\:\ufffd]/u.test(child.name) || child.name === "." || child.name === "..") throw new Error("Invalid object name");
          const name = folder ? folder + "/" + child.name : child.name;
          if (child.isDirectory()) await visit(name);
          else add("files", name, await readRegular(join(root, name), remaining));
        }
        unchanged(before, await inspect(path, true));
      };
      await visit("");
    }
    resources.push({ key: item.key, id: item.id, capturedAt, entries });
  }
  return resources;
}

async function authenticated(req: IncomingMessage, secret: string) {
  const signature = req.headers["x-snapshot-signature"];
  if (typeof signature !== "string" || !/^[a-f0-9]{64}$/.test(signature)) return undefined;
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const data of req) {
    if (!(data instanceof Uint8Array) || (bytes += data.byteLength) > limit) return undefined;
    chunks.push(Buffer.from(data));
  }
  const raw = Buffer.concat(chunks);
  if (!timingSafeEqual(createHmac("sha256", secret).update(raw).digest(), Buffer.from(signature, "hex"))) return undefined;
  return Schema.decodeUnknownSync(Schema.fromJsonString(request), strict)(new TextDecoder("utf-8", { fatal: true }).decode(raw));
}

export async function snapshotHost(path: string, secret: string) {
  if (secret.length < 32) throw new Error("Missing snapshot signing key");
  const { plan, bindings } = await configuration(path);
  const replayPath = path + ".nonces.sqlite";
  await verifyDatabaseFiles(replayPath);
  const db = new DatabaseSync(replayPath);
  db.exec("CREATE TABLE IF NOT EXISTS seen(nonce TEXT PRIMARY KEY, expires INTEGER NOT NULL)");
  const remember = db.prepare("INSERT OR IGNORE INTO seen VALUES (?,?)");
  const purge = db.prepare("DELETE FROM seen WHERE expires < ?");
  let busy = false;
  const server = createServer(async (req, res) => {
    const reply = (code: number, data: unknown = {}) => {
      res.writeHead(code, { "content-type": "application/json", "cache-control": "private, no-store" });
      res.end(JSON.stringify(data));
    };
    if (req.method !== "POST" || req.url !== "/v1/snapshot") return reply(404);
    try {
      const input = await authenticated(req, secret);
      const now = Date.now();
      if (!input || Math.abs(now - input.at) > freshness) return reply(401);
      if (!matches(plan, input)) return reply(403);
      if (busy) return reply(409);
      purge.run(now);
      if (!remember.run(digest(input.nonce), input.at + freshness).changes) return reply(409);
      busy = true;
      try {
        const resources = await capture(bindings);
        return reply(200, { nonce: input.nonce, resources });
      } catch {
        return reply(503);
      } finally {
        busy = false;
      }
    } catch {
      return reply(400);
    }
  });
  server.once("close", () => db.close());
  return server;
}

export const snapshotsCommand = defineCommand({
  name: "snapshots",
  summary: "Inspect or serve a project's read-only export sources",
  usage: "pnpm cli snapshots --config <file> [--serve --port 8198] [--json]",
  flags: {
    config: { kind: "string", description: "Private snapshot bindings for one project" },
    serve: { kind: "boolean", description: "Serve signed snapshot requests on loopback" },
    port: { kind: "string", description: "Loopback port, default 8198" },
  },
  run: async ({ flags }, ctx) => {
    const port = Number(flags.port ?? 8198);
    if (!flags.config || !Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, message: "Provide a snapshot configuration and valid port" };
    try {
      const path = resolve(ctx.cwd, flags.config);
      const { plan } = await configuration(path);
      if (flags.serve) {
        const server = await snapshotHost(path, process.env.SNAPSHOT_SECRET ?? "");
        await new Promise<void>((accept, reject) => server.once("error", reject).listen(port, "127.0.0.1", accept));
      }
      const data = { ...plan, port: flags.serve ? port : undefined };
      return { ok: true, data, lines: [JSON.stringify(data)] };
    } catch {
      return { ok: false, message: "Check private snapshot configuration, permissions, listener port and SNAPSHOT_SECRET." };
    }
  },
});
