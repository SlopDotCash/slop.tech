// spec/identity/index.md, "Story: Suspend an organization"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/billing/index.md, "Story: Know what everything costs"; spec/containers/index.md, "Story: Clean up after me"
import { createHmac } from "node:crypto";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { stopApplicationCheck } from "../src/commands/app-check.ts";
import { snapshotHost } from "../src/commands/snapshots.ts";
import { nativeHost, reconcile } from "../src/commands/native.ts";
import { devices } from "../src/native-device.ts";
import { Option, Schema } from "effect";
import { Socket } from "node:net";
import { checkSettings, digest, host, spec, stageClient, type Build } from "../src/native-host.ts";
import fs from "node:fs";
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands, runCli } from "../src/index.ts";

interface CapturedCall {
  readonly method: string;
  readonly path: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly json: unknown;
}

interface MockServer {
  readonly url: string;
  readonly calls: CapturedCall[];
  readonly close: () => Promise<void>;
}

const openServers: MockServer[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  while (openServers.length > 0) {
    const server = openServers.pop();
    if (server) await server.close();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function parseMaybeJson(raw: string): unknown {
  if (raw.trim() === "") return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

async function startServer(
  handler: (call: CapturedCall, req: IncomingMessage, res: ServerResponse) => void,
): Promise<MockServer> {
  const calls: CapturedCall[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const headers = Object.fromEntries(
        Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(", ") : String(v ?? "")]),
      );
      const call: CapturedCall = {
        method: req.method ?? "GET",
        path: req.url ?? "/",
        headers,
        body,
        json: parseMaybeJson(body),
      };
      calls.push(call);
      handler(call, req, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  const mock: MockServer = {
    url: `http://127.0.0.1:${String(port)}`,
    calls,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
  openServers.push(mock);
  return mock;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(payload));
}

function dealManifest(verifiesCode: boolean) {
  const org = { type: "string" };
  const code = { anyOf: [{ type: "string" }, { type: "null" }] };
  const tools = ["keys_issuePercent", "keys_issueUnlimited", "keys_revoke"].map((name) => ({
    name,
    inputSchema: { type: "object", properties: name === "keys_revoke" && verifiesCode ? { org, code } : { org } },
  }));
  return { tools };
}

async function execCli(argv: readonly string[], rootDir = path.resolve(import.meta.dirname, "../../..")): Promise<{ readonly code: number; readonly out: string; readonly err: string; readonly json: unknown }> {
  let out = "";
  let err = "";
  const code = await runCli({
    argv,
    commands,
    rootDir,
    cwd: rootDir,
    io: {
      writeOut: (chunk) => {
        out += chunk;
      },
      writeErr: (chunk) => {
        err += chunk;
      },
    },
  });
  return { code, out, err, json: parseMaybeJson(out) };
}

function makeTempSqliteCell(dir: string, filename: string, cellName: string, options: { readonly mismatchSeq?: boolean } = {}): string {
  const filePath = path.join(dir, filename);
  const db = new DatabaseSync(filePath);
  try {
    db.exec(`
      create table cell (name text primary key);
      create table machine (area text, key text, state text not null, seq integer not null, primary key (area, key));
      create table row (area text, kind text, id text, body text not null, primary key (area, kind, id));
      create table log (area text, key text, seq integer, event text, by text, at integer, cause text, primary key (area, key, seq));
      create table outbox (id text primary key, kind text, target text, body text, due integer, attempts integer default 0);
      create table inbox (id text primary key, at integer);
      create table lease (id text primary key, holder text, until integer, epoch integer);
    `);
    db.prepare("insert into cell (name) values (?)").run(cellName);
    db.prepare("insert into machine (area, key, state, seq) values (?, ?, ?, ?)").run(
      "identity",
      "",
      JSON.stringify({ suspended: false, members: 2 }),
      options.mismatchSeq ? 9 : 2,
    );
    const cause = JSON.stringify({ cell: { kind: "org", org: cellName.slice(4) }, area: "~tool", key: "command", seq: 0 });
    const thread = "thr_" + "2".repeat(26);
    const delivered = JSON.stringify({
      cell: { kind: "thread", org: cellName.slice(4), project: "prj_" + "3".repeat(26), thread },
      area: "handoff", key: thread, seq: 1, at: 1700000000000,
    });
    const log = db.prepare("insert into log (area, key, seq, event, by, at, cause) values (?, ?, ?, ?, ?, ?, ?)");
    log.run("identity", "", 1, JSON.stringify({ type: "pairComputer" }), "null", 1700000000000, delivered);
    log.run("identity", "", 2, JSON.stringify({ type: "invite" }), JSON.stringify("Owner"), 1700000001000, cause);
    const outbox = db.prepare("insert into outbox (id, kind, target, body, due, attempts) values (?, ?, ?, ?, ?, ?)");
    for (let n = 1; n <= 51; n++) outbox.run(`out_${n}`, "wire", cellName, JSON.stringify({ type: "orgUpdated" }), 1700000002000 + n, 0);
    db.prepare("insert into inbox (id, at) values (?, ?)").run("in_1", 1700000000500);
    db.prepare("insert into lease (id, holder, until, epoch) values (?, ?, ?, ?)").run("lse_1", "runner-1", 1700000090000, 1);
  } finally {
    db.close();
  }
  return filePath;
}

describe("Ops CLI commands: cells, seed, Stripe and staff", () => {
  it('app-check: refuse a different history without using local edits (spec/checks/index.md, "The leased container reports results for the revision it actually checked")', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "private-app-"));
    try {
      const git = (...args: string[]) => execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" });
      git("init", "-q", "-b", "main");
      fs.writeFileSync(path.join(dir, "package.json"), "{}");
      git("add", "package.json");
      git("-c", "user.name=Test", "-c", "user.email=test@slop.invalid", "-c", "commit.gpgsign=false", "commit", "-qm", "unrelated");
      fs.writeFileSync(path.join(dir, "package.json"), "uncommitted-token");
      const status = () => [git("rev-parse", "HEAD"), git("status", "--porcelain"), git("diff")];
      const before = status();
      const temp = fs.mkdtempSync(path.join(os.tmpdir(), "app-check-"));
      tempDirs.push(temp);
      vi.stubEnv("TMPDIR", temp);
      const result = await execCli(["app-check", "--json", "--case", "feed", "--directory", dir]);
      expect(result.code).toBe(1);
      expect(fs.readdirSync(temp)).toEqual([]);
      expect(result.json).toMatchObject({ ok: false });
      expect(result.json).toHaveProperty("data.stage", expect.stringMatching(/[0-9a-f]{40}/));
      expect(result.out + result.err).not.toContain(dir);
      expect(result.out + result.err).not.toContain("uncommitted-token");
      expect(status()).toEqual(before);
      if (process.platform !== "win32") {
        const nested = path.join(dir, "private-application-workspace".repeat(3), "tmp");
        vi.stubEnv("TMPDIR", nested);
        const isolated = await execCli(["app-check", "--json", "--case", "feed", "--directory", dir]);
        expect(isolated.code).toBe(1);
        expect(isolated.json).toHaveProperty("data.stage", expect.stringMatching(/[0-9a-f]{40}/));
        expect(isolated.out + isolated.err).not.toContain(nested);
        expect(fs.existsSync(nested)).toBe(false);
        expect(status()).toEqual(before);
        vi.stubEnv("TMPDIR", temp);
        const worker = 'require("node:net").createServer().listen(0, "127.0.0.1", () => process.stdout.write(String(process.pid)))';
        const job = spawn(process.execPath, ["-e", `
          require("node:child_process").spawn(process.execPath, ["-e", ${JSON.stringify(worker)}], { stdio: "inherit", detached: true })
        `], { detached: true, stdio: ["ignore", "pipe", "ignore"] });
        const signal = AbortSignal.timeout(4000);
        let pid: number | undefined;
        try {
          const ready: unknown = (await once(job.stdout, "data", { signal }))[0];
          if (!Buffer.isBuffer(ready)) throw new Error("Missing worker id");
          pid = Number(ready.toString("utf8"));
          expect(pid).toBeGreaterThan(1);
          const closed = once(job, "close", { signal });
          stopApplicationCheck(job);
          await closed;
          expect(job.signalCode).toBe("SIGKILL");
          pid = undefined;
        } finally {
          if (pid && pid > 1) process.kill(pid, "SIGKILL");
          job.kill("SIGKILL");
        }
      }
    } finally {
      vi.unstubAllEnvs();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('deploy: check an application request in its own environment before publishing (spec/hosting/index.md, "Story: Preview every change")', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "app-access-"));
    try {
      const server = await startServer((_call, _req, res) => sendJson(res, 200, { ok: true }));
      const invoke = (...args: string[]) => execCli(["deploy", "--json", ...args], dir);
      for (const args of [
        ["production"], ["--destroy", "staging"], ["--verify", server.url],
        ["--url", server.url], ["--destroy", "--url", server.url],
        ["--destroy", "--verify"], ["--destroy", "--verify", "--url", server.url],
        ["--dry-run", "--destroy"], ["--dry-run", "--verify"], ["--dry-run", "--verify", "--url", server.url],
        ["--stage", "staging", "--check-connections", " "], ["--stage", "staging", "--check-connections", "request.json", "--verify", "--url", server.url],
        ["--verify", "--url", server.url, "--", "production"], ["--verify", "--dist", dir],
      ]) {
        expect.soft(await invoke(...args), args.join(" ")).toMatchObject({ code: 2, json: { ok: false, command: "deploy" } });
      }
      for (const args of [
        ["--stage=staging", "--stage", "production", "--destroy"],
        ["-s", "staging", "--stage=production", "--verify", "--url", server.url],
        ["--verify", "--url", server.url, "--url", server.url],
      ]) {
        const result = await invoke(...args);
        expect.soft(result.code, args.join(" ")).not.toBe(0);
        expect.soft(result.json, args.join(" ")).toMatchObject({ ok: false });
        expect.soft(result.json, args.join(" ")).toHaveProperty("error", expect.stringContaining("may be supplied only once"));
      }
      expect(server.calls).toHaveLength(0);
      const request = path.join(dir, "request.json");
      const scope = { org: "tidewater", project: "feed", ref: "refs/heads/thread/review" };
      const requirements = [
        { kind: "service", name: "INDEX", entrypoint: "Publisher" },
        { kind: "secret_text", name: "APPLICATION_KEY" },
      ];
      fs.writeFileSync(request, JSON.stringify({ ...scope, sha: "5".repeat(40), requirements }));
      const mode = { name: "MODE", type: "plain_text", text: "standard" };
      const grant = {
        ...scope, accountId: "private-account", namespace: "vibecloud-tenants-staging",
        bindings: [
          { name: "INDEX", type: "service", service: "private-service", entrypoint: "Publisher" },
          { name: "APPLICATION_KEY", type: "secret_text", text: "private-credential" },
          mode,
        ],
      };
      const main = { ...grant, ref: "refs/heads/main", bindings: [mode] };
      const configure = (...grants: (typeof grant)[]) =>
        vi.stubEnv("SLOP_CONTROL_CONFIG", JSON.stringify({ AUTH_SECRET: "private-root", APP_CONNECTIONS: JSON.stringify(grants) }));
      vi.stubEnv("CLOUDFLARE_ACCOUNT_ID", grant.accountId);
      configure(grant, main);
      const run = (stage: string, ...extra: string[]) => execCli(["deploy", "--json", "--stage", stage, "--check-connections", request, ...extra]);
      expect((await run("staging", "--destroy")).code).toBe(2);
      const approved = await run("staging");
      const other = await run("production");
      expect(approved.json).toEqual({ ok: true, command: "deploy", data: { stage: "staging", kind: "ready" } });
      expect(other.json).toMatchObject({ ok: false, data: { stage: "production", kind: "missing", missing: requirements } });
      expect([approved, other].map(item => item.out + item.err).join("")).not.toContain("private-");
      const reused = { ...mode, text: "private-credential" };
      for (const grants of [
        [{ ...main, bindings: [reused] }, grant],
        [grant, { ...main, bindings: [reused] }],
        [grant, { ...grant, accountId: "private-other", bindings: [{ ...reused, type: "secret_text" }] }],
      ]) {
        configure(...grants);
        const refused = await run("staging");
        expect(refused.json).toMatchObject({ ok: false });
        expect(refused.json).toHaveProperty("error", expect.stringContaining("Check the setup request"));
        expect(refused.out + refused.err).not.toContain("private-");
      }
    } finally {
      vi.unstubAllEnvs();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('keeps shared website checks separate from API twin startup (spec/checks/index.md, "Story: Check every change")', async () => {
    const help = await execCli(["twin", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("websites [site ...]");
    expect(help.out).toContain("--tasks");
    const wrongMode = await execCli(["twin", "up", "--browse", "--json"]);
    expect(wrongMode.code).toBe(2);
    expect(wrongMode.json).toMatchObject({ ok: false, error: "--run and --browse require twin websites." });
    const wrongTasks = await execCli(["twin", "up", "--tasks", "--json"]);
    expect(wrongTasks.code).toBe(2);
    expect(wrongTasks.json).toMatchObject({ ok: false, error: "--tasks requires twin websites." });
    vi.stubEnv("VIBESTACK_EMULATORS_DIR", "../untrusted");
    try {
      const result = await execCli(["twin", "websites", "cloudflare", "--run", "example", "--browse", "--json"]);
      expect(result.code).toBe(2);
      expect(result.json).toMatchObject({ ok: false, error: "Set VIBESTACK_EMULATORS_DIR to the absolute path of a trusted vibestack-emulators checkout." });
      const prompts = await execCli(["twin", "websites", "gmail", "--run", "example", "--browse", "--tasks", "--json"]);
      expect(prompts.code).toBe(2);
      expect(prompts.json).toEqual(result.json);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('deploy: verify all public example links against the live Studio release (spec/projects/index.md, "Story: Start a project from a prompt")', async () => {
    let fault: "links" | "home" | "prefix" | "health" | "revision" | "malformed" | "propagating" | "title" | "none" = "links";
    const stale = new Set<string>();
    const changed = new Set<string>();
    const revision = "ab".repeat(20);
    const shell = '<html><head><script type="module" src="/assets/studio.js"></script><link rel="modulepreload" href="/assets/ui.js"><link rel="stylesheet" href="/assets/theme.css"></head><body><div id="root"></div>';
    const titled = (path: string) => shell.replace("</head>", `<title>${path}</title><meta property="og:url" content="${path}"><link rel="canonical" href="${path}"></head>`);
    const files = new Map([
      ["/assets/studio.js", "import './ui.js'"],
      ["/assets/ui.js", "export const ui = 1"],
      ["/assets/theme.css", "body { margin: 0 }"],
      ["/assets/Guest.js", "export default 'example'"],
    ]);
    const downloads = new Map<string, Buffer>();
    const broken = new Map<string, number>();
    const server = await startServer(({ path, headers }, _req, res) => {
      if (path.startsWith("/assets/")) {
        const body = files.get(path);
        if (stale.delete(path)) return res.writeHead(503).end();
        if (changed.delete(path)) {
          if (path.endsWith(".css")) return res.writeHead(200, { "content-type": "text/html" }).end(body);
          return res.writeHead(200, { "content-type": "text/javascript" }).end(body?.replace("example", "earlier"));
        }
        const status = broken.get(path);
        if (status === 302) return res.writeHead(status, { location: "/" }).end();
        if (status === 200) return res.writeHead(status, { "content-type": "text/html" }).end(shell + "</body></html>");
        if (status || body === undefined) return res.writeHead(status ?? 404).end();
        return res.writeHead(200, { "content-type": path.endsWith(".js") ? "text/javascript; charset=utf-8" : "text/css" }).end(body);
      }
      const pack = downloads.get(path);
      if (pack) {
        if (stale.delete(path)) return res.writeHead(503).end();
        if (changed.delete(path)) return res.writeHead(200).end(pack.subarray(1));
        const status = broken.get(path);
        if (status === 302) return res.writeHead(status, { location: "/" }).end();
        if (status === 200) return res.writeHead(status, { "content-type": "text/html" }).end(shell + "</body></html>");
        if (status) return res.writeHead(status).end();
        return res.writeHead(200, { "content-type": "application/octet-stream" }).end(pack);
      }
      if (path === "/api/v1/health") {
        res.setHeader("x-commit-sha", fault === "revision" ? revision.slice(0, 7) : fault === "propagating" ? "cd".repeat(20) : revision);
        if (fault === "propagating") fault = "none";
        if (fault === "malformed") return res.writeHead(200, { "content-type": "application/json" }).end("private upstream detail");
        return sendJson(res, 200, fault === "health" ? { ok: false, details: { ok: true } } : { ok: true });
      }
      if (headers.accept !== "text/html") return res.writeHead(406).end();
      if (stale.delete(path)) return res.writeHead(200, { "content-type": "text/html" }).end(shell.replace("studio.js", "old.js") + "</body></html>");
      if (path === "/") {
        const prefix = fault === "home" ? "</body>" : "";
        const beacon = '<script type="module" src="https://static.cloudflareinsights.com/beacon.min.js/v1" data-cf-beacon="{}"></script>\n';
        return res.writeHead(200, { "content-type": "text/html" }).end(prefix + titled(path) + beacon + "</body></html>");
      }
      if (fault === "links" && path === "/examples/feed") return res.writeHead(302, { location: "/" }).end();
      if (fault === "links" && path === "/examples/operator") return res.writeHead(410).end();
      let page = titled(path === "/examples/cash" && fault === "title" ? "/" : path);
      if (path === "/examples/cash" && fault === "title") fault = "none";
      if (path === "/examples/cash" && fault === "links") page = shell.replace("studio.js", "old.js");
      if (path === "/examples/cash" && fault === "prefix") page = "<html><body>Wrong app</body></html>" + shell;
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page + "<script></script></body></html>");
    });
    const dist = fs.mkdtempSync(path.join(os.tmpdir(), "studio-release-"));
    tempDirs.push(dist);
    const verify = () => execCli(["deploy", "--verify", "--url", server.url, "--json"], dist);
    const probe = Schema.Struct({ url: Schema.String, ok: Schema.Boolean, status: Schema.Number, attempts: Schema.Int, error: Schema.optional(Schema.String) });
    const probes = Schema.Array(probe);
    const receipt = Schema.Struct({ ok: Schema.Literal(false), probes });
    const failures = async (check = verify) => {
      const result = await check();
      expect(result.code).toBe(1);
      const { data } = Schema.decodeUnknownSync(Schema.Struct({ ok: Schema.Literal(false), data: Schema.Struct({ action: Schema.Literal("verify"), receipt }) }))(result.json);
      return data.receipt.probes.filter((probe) => !probe.ok);
    };
    vi.stubEnv("DEPLOY_SHA", revision);
    try {
      expect(await failures()).toEqual(expect.arrayContaining([
        expect.objectContaining({ url: server.url + "/examples/feed", status: 302 }),
        expect.objectContaining({ url: server.url + "/examples/operator", status: 410 }),
        expect.objectContaining({ url: server.url + "/examples/cash", status: 200 }),
      ]));
      const plain = await execCli(["deploy", "--verify", "--url", server.url], dist);
      expect(plain.code).toBe(1);
      for (const [path, status] of [["feed", "302"], ["operator", "410"], ["cash", "200"]]) {
        expect(plain.err).toContain(`/examples/${path} (HTTP ${status}`);
      }
      expect(plain.err).not.toContain("/api/v1/health");
      expect(plain.err).not.toContain("old.js");
      fault = "home";
      expect(await failures()).toContainEqual(expect.objectContaining({ url: server.url + "/" }));
      fault = "prefix";
      const [failure] = await failures();
      expect(failure.url).toBe(server.url + "/examples/cash");
      expect(failure.error).toContain("/examples/cash");
      expect(failure.error).not.toContain(shell);
      fault = "health";
      expect(await failures()).toMatchObject([{ url: server.url + "/api/v1/health" }]);
      fault = "revision";
      expect(await failures()).toMatchObject([{ url: server.url + "/api/v1/health" }]);
      expect((await verify()).out).not.toContain(revision.slice(0, 7));
      fault = "malformed";
      const invalid = await verify();
      expect(invalid.code).toBe(1);
      expect(invalid.out).toContain("/api/v1/health");
      expect(invalid.out).not.toContain("private upstream detail");
      fault = "propagating";
      const propagated = await verify();
      expect(propagated.code).toBe(0);
      const success = Schema.Struct({ ok: Schema.Literal(true), data: Schema.Struct({ action: Schema.Literal("verify"), receipt: Schema.Struct({ ok: Schema.Literal(true), probes }) }) });
      const { data } = Schema.decodeUnknownSync(success)(propagated.json);
      expect(data.receipt.probes.find(item => item.url === server.url + "/api/v1/health")).toMatchObject({ attempts: 2, ok: true });
      for (const [file, code] of [["/assets/studio.js", 404], ["/assets/ui.js", 302], ["/assets/theme.css", 200]] as const) {
        broken.set(file, code);
        expect(await failures()).toMatchObject([{ url: server.url + "/", status: code, error: "Invalid download at " + file }]);
        broken.clear();
      }
      files.set("/assets/studio.js", "");
      expect(await failures()).toMatchObject([{ url: server.url + "/", status: 200, error: "Invalid download at /assets/studio.js" }]);
      files.set("/assets/studio.js", "import './ui.js'");
      fs.mkdirSync(path.join(dist, "examples"));
      for (const page of ["/", "/examples/cash", "/examples/feed", "/examples/operator"]) {
        fs.writeFileSync(path.join(dist, page === "/" ? "index.html" : `${page}.html`), titled(page) + "</body></html>");
      }
      fs.mkdirSync(path.join(dist, "assets"));
      for (const [file, body] of files) fs.writeFileSync(path.join(dist, file), body);
      const checkBuild = () => execCli(["deploy", "--verify", "--url", server.url, "--dist", dist, "--json"], dist);
      const missingManifest = await checkBuild();
      expect(missingManifest.code).toBe(1);
      expect(missingManifest.out).toContain("guest/manifest.json");
      const manifest: Record<string, string> = {};
      for (const project of ["cash", "feed", "operator"]) {
        fs.mkdirSync(path.join(dist, "guest", project), { recursive: true });
        for (const kind of ["workspace", "app", "prototype", "components", ...(project === "cash" ? ["states"] : [])]) {
          const key = `${project}/${kind}.pack`;
          const pack = gzipSync(JSON.stringify({ project, kind, revision }));
          downloads.set("/guest/" + key, pack);
          fs.writeFileSync(path.join(dist, "guest", key), pack);
          manifest[key] = digest(pack);
        }
      }
      expect(downloads.size).toBe(13);
      const manifestFile = path.join(dist, "guest", "manifest.json");
      const incomplete = { ...manifest };
      delete incomplete["cash/states.pack"];
      fs.writeFileSync(manifestFile, JSON.stringify(incomplete));
      const missingStates = await checkBuild();
      expect(missingStates.code).toBe(1);
      expect(missingStates.out).toContain("guest/cash/states.pack");
      fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, "../outside.pack": "0".repeat(64) }));
      const unexpected = await checkBuild();
      expect(unexpected.code).toBe(1);
      expect(unexpected.out).toContain("guest/manifest.json");
      fs.writeFileSync(manifestFile, JSON.stringify({ ...manifest, "operator/app.pack": "0".repeat(64) }));
      const invalidManifest = await checkBuild();
      expect(invalidManifest.code).toBe(1);
      expect(invalidManifest.out).toContain("guest/operator/app.pack");
      fs.writeFileSync(manifestFile, JSON.stringify(manifest));
      const components = path.join(dist, "guest/feed/components.pack");
      const outside = path.join(dist, "outside.pack");
      fs.renameSync(components, outside);
      fs.symlinkSync(outside, components);
      const linked = await checkBuild();
      expect(linked.code).toBe(1);
      expect(linked.out).toContain("guest/feed/components.pack");
      fs.unlinkSync(components);
      fs.renameSync(outside, components);
      for (const url of ["/", "/examples/cash", "/examples/feed", "/examples/operator"]) stale.add(url);
      const deployed = await checkBuild();
      expect(deployed.code).toBe(0);
      const verified = Schema.decodeUnknownSync(success)(deployed.json);
      expect(verified.data.receipt.probes).toHaveLength(5);
      expect(server.calls.filter((call) => call.path.startsWith("/guest/")).map((call) => call.path).sort()).toEqual([...downloads.keys()].sort());
      expect(verified.data.receipt.probes.filter(item => item.attempts === 2).map(item => new URL(item.url).pathname).sort()).toEqual([
        "/", "/examples/cash", "/examples/feed", "/examples/operator",
      ]);
      for (const [check, attempts] of [[verify, 1], [checkBuild, 2]] as const) {
        fault = "title";
        const { data } = Schema.decodeUnknownSync(success)((await check()).json);
        expect(data.receipt.probes.find(item => item.url === server.url + "/examples/cash")).toMatchObject({ ok: true, attempts });
      }
      fault = "home";
      expect(await failures(checkBuild)).toMatchObject([{ url: server.url + "/", status: 200, attempts: 1 }]);
      fault = "none";
      broken.set("/guest/feed/workspace.pack", 404);
      broken.set("/guest/cash/app.pack", 302);
      broken.set("/guest/operator/prototype.pack", 200);
      const rejected = await failures(checkBuild);
      expect(rejected).toHaveLength(3);
      for (const [asset, status] of broken) {
        expect(rejected).toContainEqual(expect.objectContaining({
          url: server.url + "/examples/" + asset.split("/")[2], status, error: `Invalid download at ${asset}`,
        }));
      }
      broken.clear();
      files.set("/assets/Guest.js", "export default 'changed'");
      expect(await failures(checkBuild)).toMatchObject([{ url: server.url + "/", status: 200, attempts: 2, error: "Invalid download at /assets/Guest.js" }]);
      files.set("/assets/Guest.js", "export default 'example'");
      const preview = "/guest/operator/prototype.pack";
      const good = fs.readFileSync(path.join(dist, preview));
      downloads.set(preview, Buffer.alloc(good.length));
      const states = "/guest/cash/states.pack";
      const original = fs.readFileSync(path.join(dist, states));
      downloads.set(states, original.subarray(1));
      broken.set("/guest/feed/components.pack", 404);
      const damaged = await failures(checkBuild);
      expect(damaged).toHaveLength(3);
      expect(damaged).toContainEqual(expect.objectContaining({ url: server.url + "/examples/operator", status: 200, error: `Invalid download at ${preview}` }));
      expect(damaged).toContainEqual(expect.objectContaining({ url: server.url + "/examples/cash", status: 200, error: `Invalid download at ${states}` }));
      expect(damaged).toContainEqual(expect.objectContaining({ url: server.url + "/examples/feed", status: 404, error: "Invalid download at /guest/feed/components.pack" }));
      broken.clear();
      downloads.set(states, original);
      downloads.set(preview, good);
      stale.add("/assets/ui.js");
      stale.add(preview);
      const recovered = Schema.decodeUnknownSync(success)((await checkBuild()).json);
      expect(await execCli(["deploy", "-s", "staging", "--verify", "--url", server.url, "--dist", dist, "--json"], dist)).toMatchObject({
        code: 0, json: { ok: true, data: { action: "verify", stage: "staging", url: server.url, receipt: { ok: true } } },
      });
      expect(recovered.data.receipt.probes.find(item => item.url === server.url + "/examples/operator")).toMatchObject({ attempts: 2, ok: true });
      expect(recovered.data.receipt.probes.find(item => item.url === server.url + "/")).toMatchObject({ attempts: 2, ok: true });
      const requests = server.calls.length;
      const mismatch = ["/assets/Guest.js", "/assets/theme.css", preview];
      for (const file of mismatch) changed.add(file);
      const propagatedFiles = Schema.decodeUnknownSync(success)((await checkBuild()).json);
      expect(propagatedFiles.data.receipt.probes.filter(item => item.attempts === 2).map(item => item.url).sort()).toEqual([
        server.url + "/", server.url + "/examples/operator",
      ]);
      const fetched = server.calls.slice(requests);
      for (const path of mismatch) expect(fetched.filter(call => call.path === path)).toHaveLength(2);
      for (const asset of mismatch.filter(file => file.startsWith("/assets/"))) {
        const [first, retry] = fetched.filter(call => call.path === asset);
        expect(first.headers["cache-control"]).toBeUndefined();
        expect(retry.headers["cache-control"]).toBe("no-cache");
      }
      expect(fetched.filter(call => call.path === "/assets/studio.js")).toHaveLength(1);
      fs.unlinkSync(path.join(dist, "assets/studio.js"));
      const missingScript = await checkBuild();
      expect(missingScript.code).toBe(1);
      expect(missingScript.out).toContain("assets/studio.js");
      expect(await verify()).toMatchObject({ code: 0, json: { ok: true, data: { receipt: { ok: true } } } });
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it('stripe-webhook: verify, extend and recheck only the selected billing endpoint (spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit")', async () => {
    const key = "rk_live_fixture";
    const production = { id: "acct_1SRAVOJjh0QG9ZAX", object: "account" };
    const endpoint = {
      object: "webhook_endpoint", id: "we_Slop", application: null, livemode: true, status: "enabled",
      url: "https://slop.tech/hooks/stripe", enabled_events: ["checkout.session.completed", "customer.created"],
    };
    const expected = [
      "checkout.session.completed", "customer.created", "checkout.session.expired",
      "refund.created", "refund.updated", "refund.failed",
      "invoice.paid", "invoice.payment_failed", "invoice.payment_action_required", "invoice.voided",
      "customer.subscription.pending_update_expired", "customer.subscription.deleted",
      "charge.refunded", "charge.dispute.created", "charge.dispute.updated", "charge.dispute.closed",
    ];
    let identity = production;
    let current = endpoint;
    let persist = true;
    let error = "";
    let duplicates: unknown[] = [];
    let listing: unknown;
    const unrelated = "https://other.example/hooks/stripe";
    const server = await startServer((call, _req, res) => {
      if (error === "redirect") return void res.writeHead(302, { location: "/unexpected" }).end();
      if (error === "unauthorized") return sendJson(res, 403, { message: key });
      if (call.path === "/v1/account") return sendJson(res, 200, identity);
      if (error === "unbounded") {
        return sendJson(res, 200, { object: "list", has_more: true, data: [{ ...current, url: unrelated, id: "we_" + String(server.calls.length) }] });
      }
      if (call.path === "/v1/webhook_endpoints?limit=100") {
        return sendJson(res, 200, { object: "list", has_more: true, data: [{ ...current, id: "we_Other", url: unrelated }] });
      }
      if (call.path === "/v1/webhook_endpoints?limit=100&starting_after=we_Other") {
        return sendJson(res, 200, { object: "list", has_more: false, data: [listing ?? current, ...duplicates] });
      }
      if (call.path === "/v1/webhook_endpoints/we_Slop") {
        if (call.method === "GET") return sendJson(res, 200, current);
        const update = { ...current, enabled_events: new URLSearchParams(call.body).getAll("enabled_events[]") };
        if (persist) current = update;
        return sendJson(res, 200, update);
      }
      return sendJson(res, 403, { message: key });
    });
    const local = globalThis.fetch;
    const route: typeof fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.origin !== "https://api.stripe.com" || init?.redirect !== "error") throw new Error(key);
      return local(server.url + url.pathname + url.search, init);
    };
    const invoke = (...args: string[]) => execCli(["stripe-webhook", "--json", ...args]);
    const apply = () => invoke("--stage", "production", "--ensure");
    const updates = () => server.calls.filter((call) => call.method === "POST");
    vi.stubGlobal("fetch", route);
    vi.stubEnv("STRIPE_SECRET_KEY", key);
    vi.stubEnv("STRIPE_WEBHOOK_SECRET", "");
    vi.stubEnv("SLOP_CONTROL_DOMAIN", "slop.tech");
    try {
      expect((await apply()).code).toBe(1);
      vi.stubEnv("STRIPE_WEBHOOK_SECRET", "whsec_fixture");
      vi.stubEnv("SLOP_CONTROL_DOMAIN", "staging.slop.tech");
      expect((await apply()).code).toBe(1);
      vi.stubEnv("SLOP_CONTROL_DOMAIN", "slop.tech");
      expect((await invoke("--ensure")).code).toBe(2);
      expect((await invoke("--stage=staging", "--stage", "production", "--ensure")).code).not.toBe(0);
      expect((await invoke("--stage", "staging", "--ensure")).code).toBe(1);
      expect(server.calls).toHaveLength(0);
      for (error of ["unauthorized", "redirect", "unbounded"]) {
        const denied = await apply();
        expect(denied.code).toBe(1);
        expect(denied.out + denied.err).not.toContain(key);
      }
      expect(server.calls.some((call) => call.path === "/unexpected")).toBe(false);
      expect(server.calls).toHaveLength(13);
      error = "";
      identity = { ...production, id: "acct_wrong" };
      expect((await apply()).code).toBe(1);
      identity = production;
      for (const override of [
        { url: endpoint.url + "/" }, { url: "https://staging.slop.tech/hooks/stripe" },
        { status: "disabled" }, { livemode: false }, { application: "ca_connect" }, { connect: true },
        { enabled_events: key }, { enabled_events: ["*"] },
      ]) {
        listing = { ...endpoint, ...override };
        const denied = await apply();
        expect(denied.code).toBe(1);
        expect(denied.out + denied.err).not.toContain(key);
      }
      duplicates = [{ ...endpoint, id: "we_Second" }];
      listing = undefined;
      expect((await apply()).code).toBe(1);
      duplicates = [];
      listing = { ...endpoint, enabled_events: ["invoice.paid"] };
      expect((await apply()).code).toBe(1);
      listing = undefined;
      const dry = await invoke("--stage", "production");
      expect(dry.code).toBe(1);
      expect(dry.json).toMatchObject({ ok: false, data: { missing: expected.slice(2), added: [] } });
      expect(updates()).toHaveLength(0);
      persist = false;
      expect((await apply()).code).toBe(1);
      persist = true;
      const ensured = await apply();
      expect(ensured.code).toBe(0);
      expect(ensured.json).toMatchObject({ ok: true, data: { account: production.id, endpoint: endpoint.id, missing: [], added: expected.slice(2) } });
      expect(ensured.out + ensured.err).not.toContain(key);
      expect(current.enabled_events).toEqual(expected);
      expect((await apply()).json).toMatchObject({ ok: true, data: { added: [], missing: [] } });
      expect(updates()).toHaveLength(2);
      for (const write of updates()) {
        expect(write.path).toBe("/v1/webhook_endpoints/we_Slop");
        expect(write.headers.authorization).toBe(`Bearer ${key}`);
        expect([...new URLSearchParams(write.body)]).toEqual(expected.map((name) => ["enabled_events[]", name]));
      }
      vi.stubEnv("STRIPE_SECRET_KEY", "sk_test_fixture");
      current = { ...current, url: "https://staging.slop.tech/hooks/stripe", livemode: false };
      identity = { ...identity, id: "acct_1UkBEUR7FXudS6o1" };
      expect((await invoke("--stage", "staging")).json).toMatchObject({ ok: true, data: { account: identity.id, live: false } });
      vi.stubEnv("SLOP_STAGING_CONTROL_DOMAIN", "");
      expect((await invoke("--stage", "staging", "--ensure")).code).toBe(1);
      vi.stubEnv("SLOP_STAGING_CONTROL_DOMAIN", "staging.slop.tech");
      expect((await invoke("--stage", "staging", "--ensure")).code).toBe(0);
      expect(updates()).toHaveLength(2);
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });

  it('cells: inspect the right cell and verify its log without side effects (spec/identity/index.md, "Story: Work as a team"; spec/delivery/index.md, "Story: Nothing is lost and nothing is taken twice")', async () => {
    const goodName = "org:org_" + "0".repeat(26);
    const badName = "org:org_" + "1".repeat(26);
    const directory = [
      { cell: "platform", status: "reported", machines: 2, outboxPending: 0, updated_at: 1700000002000 },
      { cell: goodName, status: "reported", machines: 3, outboxPending: 1, updated_at: 1700000001000 },
    ];
    let secondPage: Record<string, unknown> = {};
    const server = await startServer((call, _req, res) => {
      if (call.path === "/api/v1/health") {
        sendJson(res, 200, { ok: true, region: "local" });
        return;
      }
      if (call.path === "/api/v1/tools") {
        sendJson(res, 200, { tools: [{ name: "identity_exportRecord" }, { name: "identity_suspend" }] });
        return;
      }
      if (call.headers.authorization !== "Bearer staff_secret") {
        sendJson(res, 401, { error: "unauthorized" });
        return;
      }
      if (call.path.startsWith("/api/v1/lists/cells")) {
        const query = new URL(call.path, "http://localhost").searchParams;
        const offset = Number(query.get("offset"));
        const limit = Math.min(1, Number(query.get("limit")));
        sendJson(res, 200, {
          kind: "cells", offset, limit, items: directory.slice(offset, offset + limit).map((item) => ({ ...item, data: { notes: ["private"] } })),
          ...(offset === 1 ? secondPage : {}),
        });
        return;
      }
      sendJson(res, 404, { error: "not found" });
    });

    const help = await execCli(["cells", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("--url");
    expect(help.out).toContain("--token");
    expect(help.out).toContain("--cell");

    const health = await execCli(["cells", "health", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(health.code).toBe(0);
    const healthData = (health.json as { readonly data: { readonly healthy: boolean; readonly toolCount: number } }).data;
    expect(healthData.healthy).toBe(true);
    expect(healthData.toolCount).toBe(2);

    const unauth = await execCli(["cells", "list", "--url", server.url, "--json"]);
    expect(unauth.code).toBe(1);

    const listed = await execCli(["cells", "list", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(listed.code).toBe(0);
    expect((listed.json as { data: { cells: unknown[] } }).data.cells).toEqual(directory);

    const remote = ["--url", server.url, "--token", "staff_secret", "--json"];
    const inspected = await execCli(["cells", "inspect", "--cell", goodName, ...remote]);
    expect(inspected).toMatchObject({ code: 0, json: { data: directory[1] } });
    expect((await execCli(["cells", "inspect", "org:org", ...remote])).code).toBe(1);
    for (const invalid of [
      { kind: "orgs" }, { offset: 0 }, { limit: 0 }, { limit: 201 }, { items: directory }, { items: [directory[0]] },
      { items: [{ ...directory[1], updated_at: -1 }] }, { items: [{ ...directory[1], updated_at: Number.MAX_SAFE_INTEGER }] },
      { items: [{ ...directory[1], status: "healthy" }] },
    ]) {
      secondPage = invalid;
      expect((await execCli(["cells", "list", ...remote])).code).toBe(1);
    }
    expect((await execCli(["cells", "inspect", "platform", ...remote])).code).toBe(1);
    secondPage = {};
    const before = server.calls.length;
    expect((await execCli(["cells", "replay", goodName, ...remote, "--area", "identity", "--from-seq", "1"])).code).toBe(2);
    expect((await execCli(["cells", "verify-log", goodName, ...remote])).code).toBe(2);
    expect(server.calls).toHaveLength(before);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vc-cli-cells-"));
    tempDirs.push(dir);
    const goodDb = makeTempSqliteCell(dir, "org_01.sqlite", goodName);
    const badDb = makeTempSqliteCell(dir, "org_bad.sqlite", badName, { mismatchSeq: true });
    const original = fs.readFileSync(goodDb);
    const local = (action: string, file: string, ...args: string[]) => execCli(["cells", action, "--sqlite", file, "--json", ...args]);

    const sqliteList = await local("list", dir);
    expect(sqliteList.code).toBe(0);
    expect((sqliteList.json as { readonly data: { readonly cells: readonly unknown[] } }).data.cells).toHaveLength(2);
    const unnamed = fs.mkdtempSync(path.join(dir, "unnamed-"));
    new DatabaseSync(path.join(unnamed, "unrelated.db")).close();
    expect((await local("list", unnamed)).code).toBe(1);
    expect(await local("list", dir, "--cell", "platform")).toMatchObject({ code: 0, json: { data: { cells: [] } } });
    const snapshot = await local("inspect", goodDb);
    expect(snapshot).toMatchObject({
      code: 0, json: { data: { cell: goodName, machines: [{ area: "identity", key: "", seq: 2 }], inboxCount: 1, outboxPending: 51 } },
    });
    expect((snapshot.json as { data: { outbox: unknown[] } }).data.outbox).toHaveLength(50);
    expect(await local("inspect", dir, badName)).toMatchObject({ code: 0, json: { data: { cell: badName, file: badDb } } });
    for (const action of ["inspect", "verify-log"]) {
      expect((await local(action, dir)).code).toBe(1);
      expect((await local(action, goodDb, "--cell", badName)).code).toBe(1);
      expect((await local(action, dir, "--cell", "org_01")).code).toBe(1);
      expect((await local(action, dir, goodName, "--cell", badName)).code).toBe(2);
    }
    expect((await local("replay", goodDb)).code).toBe(2);
    expect(await local("verify-log", dir, "--cell", goodName)).toMatchObject({
      code: 0, json: { data: { cell: goodName, file: goodDb, eventsChecked: 2, machinesChecked: 1 } },
    });
    expect(await local("verify-log", goodDb, "--area", "identity", "--from-seq", "2")).toMatchObject({
      code: 0, json: { data: { area: "identity", fromSeq: 2, eventsChecked: 1 } },
    });
    expect((await local("verify-log", badDb)).code).toBe(1);
    expect((await local("verify-log", badDb, "--from-seq", "2")).code).toBe(1);
    expect((await local("verify-log", goodDb, "--area", "unknown")).code).toBe(1);
    expect((await local("verify-log", goodDb, "--from-seq", "3")).code).toBe(1);
    for (const seq of ["0", "2.5", "9007199254740992"]) {
      expect((await local("verify-log", goodDb, "--from-seq", seq)).code).toBe(2);
    }
    expect(fs.readFileSync(goodDb)).toEqual(original);

    const copy = path.join(dir, "copy.db");
    fs.copyFileSync(goodDb, copy);
    expect((await local("verify-log", dir, goodName)).code).toBe(1);
    for (const change of [
      "DROP TABLE log",
      "DELETE FROM cell",
      "INSERT INTO cell VALUES ('platform')",
      "UPDATE cell SET name = 'other'",
      "DELETE FROM machine",
      "DELETE FROM log",
      "INSERT INTO machine SELECT area, 'extra', state, seq FROM machine",
      "INSERT INTO log SELECT area, 'extra', seq, event, by, at, cause FROM log",
      "DELETE FROM log WHERE seq = 1",
      "UPDATE log SET seq = 3 WHERE seq = 2; UPDATE machine SET seq = 3",
      "UPDATE machine SET state = 'null'",
      "UPDATE log SET event = '{}' WHERE seq = 2",
      "UPDATE log SET by = 'bad' WHERE seq = 2",
      "UPDATE log SET cause = 'null' WHERE seq = 2",
      "UPDATE log SET cause = json_remove(cause, '$.cell.org') WHERE seq = 2",
      "UPDATE log SET cause = json_set(cause, '$.cell.kind', 'other', '$.area', 'identity') WHERE seq = 2",
      "UPDATE log SET cause = json_set(cause, '$.cell.org', 'invalid', '$.area', 'identity') WHERE seq = 2",
      "UPDATE log SET cause = json_set(cause, '$.at', -1) WHERE seq = 2",
      `UPDATE log SET cause = json_set(cause, '$.cell.org', '${badName.slice(4)}') WHERE seq = 2`,
      `UPDATE cell SET name = 'project:${goodName.slice(4)}/prj_${"0".repeat(26)}';
       UPDATE machine SET area = 'projects', state = '{"phase":"Purged"}';
       UPDATE log SET area = 'projects';
       UPDATE log SET cause = json_set(cause, '$.cell.kind', 'project', '$.cell.project', 'prj_${"0".repeat(26)}') WHERE seq = 2;
       INSERT INTO row VALUES ('~kit', 'erased', 'project', 'true')`,
    ]) {
      fs.copyFileSync(goodDb, copy);
      const db = new DatabaseSync(copy);
      try {
        db.exec(change);
      } finally {
        db.close();
      }
      expect((await local("verify-log", copy, "--from-seq", "2")).code, change).toBe(1);
    }
  });

  it('seed: resets and seeds the demo org, members, projects, deal key, and Stripe test payment (spec/billing/index.md, "Story: Know what everything costs")', async () => {
    let nsExists = false;
    const twins = await startServer((call, _req, res) => {
      if (call.method === "POST" && call.path === "/__control/reset") {
        nsExists = false;
        sendJson(res, 200, { ok: true, reset: true });
        return;
      }
      if (call.method === "POST" && call.path === "/stripe/v1/customers") {
        expect(call.headers.authorization).toMatch(/^Bearer sk_test_/);
        sendJson(res, 200, { id: "cus_seed_01", object: "customer" });
        return;
      }
      if (call.method === "POST" && call.path === "/stripe/v1/payment_intents") {
        expect(call.body).toContain("amount=5000");
        expect(call.body).toContain("payment_method=pm_card_visa");
        sendJson(res, 200, { id: "pi_seed_01", status: "succeeded", amount: 5000 });
        return;
      }
      if (call.method === "POST" && call.path.endsWith("/artifacts/namespaces")) {
        expect(call.headers.authorization).toBe("Bearer cf_twin_token");
        if (nsExists) {
          sendJson(res, 409, { success: false, errors: [{ code: 10201, message: "already exists" }] });
          return;
        }
        nsExists = true;
        sendJson(res, 200, { success: true, result: { name: "acme-builders" } });
        return;
      }
      if (call.method === "POST" && call.path.endsWith("/repos")) {
        sendJson(res, 200, { success: true, result: { name: "recipe-box" } });
        return;
      }
      if (call.method === "POST" && call.path === "/__control/telegram/bot") {
        sendJson(res, 201, { ok: true, bot: { username: "acme_builders_bot" } });
        return;
      }
      if (call.method === "POST" && call.path === "/__control/webpush/subscriptions") {
        sendJson(res, 201, { ok: true, id: "wpsub_seed_01", endpoint: `${twins.url}/webpush/push/wpsub_seed_01` });
        return;
      }
      sendJson(res, 404, { error: `unexpected twin route ${call.method} ${call.path}` });
    });

    const control = await startServer((call, _req, res) => {
      if (call.path === "/api/v1/health") {
        sendJson(res, 200, { ok: true });
        return;
      }
      if (call.headers.authorization !== "Bearer seed_staff_token") {
        sendJson(res, 401, { error: "unauthorized" });
        return;
      }
      if (call.method === "GET" && call.path === "/api/v1/tools") return sendJson(res, 200, dealManifest(true));
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_signIn") {
        sendJson(res, 200, { orgId: "org_acme_01", slug: "acme-builders" });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_invite") {
        sendJson(res, 200, { invited: true, ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/projects_create") {
        sendJson(res, 200, { projectId: "prj_01", ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/keys_issuePercent") {
        sendJson(res, 200, { kind: "done", value: {
          code: "VC-DEMO-7Q2K",
          deal: { kind: "Percent", percent: 50, allowance: 0, status: "Active", usesLeft: 10, daysLeft: 30, label: "Demo Launch 50%", held: false },
        } });
        return;
      }
      sendJson(res, 404, { error: `unexpected control route ${call.method} ${call.path}` });
    });

    const help = await execCli(["seed", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("--control-url");
    expect(help.out).toContain("--twins-url");
    expect(help.out).toContain("--reset");

    const hosted = await startServer((_call, _req, res) => sendJson(res, 200, { tools: [] }));
    const unsupported = await execCli(["seed", "--control-url", hosted.url, "--twins-url", twins.url, "--reset", "--json"]);
    expect(unsupported.code).toBe(1);
    expect(hosted.calls.map(({ method, path }) => [method, path])).toEqual([["GET", "/api/v1/tools"]]);
    expect(twins.calls).toHaveLength(0);

    const seeded = await execCli([
      "seed",
      "--control-url",
      control.url,
      "--twins-url",
      twins.url,
      "--token",
      "seed_staff_token",
      "--org",
      "Acme Builders",
      "--namespace",
      "seed-ns",
      "--reset",
      "--json",
    ]);
    expect(seeded.code).toBe(0);
    const data = (seeded.json as {
      readonly data: {
        readonly reset: boolean;
        readonly stripeTestPaymentCents: number;
        readonly twins: { readonly stripeCustomerId: string; readonly webpushSubscriptionId: string };
        readonly control: { readonly members: readonly unknown[]; readonly projects: readonly unknown[] };
      };
    }).data;
    expect(data.reset).toBe(true);
    expect(data.stripeTestPaymentCents).toBe(5000);
    expect(data.twins.stripeCustomerId).toBe("cus_seed_01");
    expect(data.twins.webpushSubscriptionId).toBe("wpsub_seed_01");
    expect(data.control.members).toHaveLength(3);
    expect(data.control.projects).toHaveLength(2);
    expect(data.control).toMatchObject({ dealKey: { code: "VC-DEMO-7Q2K" } });
    expect(twins.calls[0]?.path).toBe("/__control/reset");
    expect(twins.calls[0]?.headers["x-vibestack-namespace"]).toBe("seed-ns");

    const idempotent = await execCli([
      "seed",
      "--control-url",
      control.url,
      "--twins-url",
      twins.url,
      "--token",
      "seed_staff_token",
      "--org",
      "Acme Builders",
      "--json",
    ]);
    expect(idempotent.code).toBe(0);
  });

  it(`staff: manages orgs, suspend/reinstate, deal keys, margins (lowest first), and orphan cleanup (spec/identity/index.md, "Story: Suspend an organization"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/billing/index.md, "Story: Watch each organization's margin"; spec/containers/index.md, "Story: Clean up after me")`, async () => {
    const launch = { kind: "Percent", percent: 50, allowance: 0, status: "Active", usesLeft: 5, daysLeft: 30, label: "Launch week", held: false };
    const launchCode = "VC-LAUNCH-7Q2K";
    const acme = "org_01JDW000000000000000000001";
    const other = "org_01JDW000000000000000000002";
    const loss = { org_id: acme, period: "2026-10", revenue_cents: 2000, cost_cents: 4500, margin_cents: -2500 };
    const monthly = [
      { org_id: acme, period: "2026-12", revenue_cents: 10000, cost_cents: 3500, margin_cents: 6500 },
      { org_id: acme, period: "2026-11", revenue_cents: 5000, cost_cents: 4800, margin_cents: 200 },
      loss,
      { org_id: other, period: "2026-11", revenue_cents: 12000, cost_cents: 9000, margin_cents: 3000 },
    ];
    let secondPage: unknown;
    let unknownStatus = false;
    let suspendReply: unknown;
    const resource = { id: "sb_orphan_9", provider: "boat", kind: "sandbox", costCents: 340 };
    const orphan = {
      ...resource, org: acme, project: "prj_01JDW000000000000000000001",
      hours: 24, owned: false, running: false, listed: true,
    };
    const otherProject = "prj_01JDW000000000000000000002";
    const complete = { complete: true, orphans: [orphan] };
    const receipt = { org: orphan.org, project: orphan.project, container: orphan.id, id: orphan.id, deleted: true };
    let inventory: unknown = { orphans: [resource] };
    let inventoryStatus = 200;
    let cleanupReply: { status: number; body: unknown } | undefined;
    const server = await startServer((call, _req, res) => {
      if (call.headers.authorization !== "Bearer staff_secret") {
        sendJson(res, 403, { kind: "refused", why: { kind: "NotPermitted", needs: "Staff" } });
        return;
      }
      if (call.method === "GET" && call.path === "/api/v1/tools") return sendJson(res, 200, dealManifest(true));
      if (call.method === "GET" && call.path === "/api/v1/lists/orgs") {
        sendJson(res, 200, {
          orgs: [
            { id: "org_01", name: "Acme", suspended: false, balanceCents: 4200 },
            { id: "org_02", name: "AbuseCo", suspended: unknownStatus ? undefined : true, balanceCents: 0 },
          ],
        });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_suspend") {
        sendJson(res, 200, suspendReply ?? { ok: true, suspended: true, ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_reinstate") {
        sendJson(res, 200, { ok: true, suspended: false, ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "GET" && call.path.startsWith("/api/v1/lists/keys")) {
        if (call.path.endsWith("?org=org_hosted")) return sendJson(res, 404, { error: "unsupported list" });
        const items = call.path.endsWith("?org=org_empty") ? [] : [{ ...launch, code: launchCode, usesLeft: 4, daysLeft: 29 }];
        sendJson(res, 200, { kind: "keys", items });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/keys_issuePercent") {
        const { org } = Schema.decodeUnknownSync(Schema.Struct({ org: Schema.String }))(call.json);
        if (org === "org_hosted") return sendJson(res, 404, { kind: "refused", why: { kind: "NotAnInput", issues: "no tool named keys_issuePercent" } });
        if (org === "org_invalid") return sendJson(res, 200, { code: launchCode });
        sendJson(res, 200, { kind: "done", value: { code: launchCode, deal: launch } });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/keys_issueUnlimited") {
        sendJson(res, 200, { kind: "done", value: {
          code: "VC-FREE-9K1M",
          deal: { kind: "Unlimited", percent: 0, allowance: 5000, status: "Active", usesLeft: 2, daysLeft: 14, label: "Test", held: false },
        } });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/keys_revoke") {
        const { code } = Schema.decodeUnknownSync(Schema.Struct({ code: Schema.String }))(call.json);
        if (code !== launchCode) return sendJson(res, 200, { kind: "refused", why: { kind: "Rejected" } });
        sendJson(res, 200, { kind: "done", value: { ...launch, status: "Revoked" } });
        return;
      }
      if (call.method === "GET" && call.path.startsWith("/api/v1/lists/margins")) {
        const query = new URL(call.path, "http://localhost").searchParams;
        const org = query.get("org") ?? undefined;
        const offset = Number(query.get("offset"));
        const limit = 2;
        const items = monthly.filter((row) => !org || row.org_id === org).slice(offset, offset + limit);
        sendJson(res, 200, offset === limit && secondPage ? secondPage : { kind: "margins", org, offset, limit, items });
        return;
      }
      if (call.method === "GET" && call.path === "/api/v1/staff/orphans") {
        sendJson(res, inventoryStatus, inventory);
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/staff/orphans") {
        sendJson(res, cleanupReply?.status ?? 200, cleanupReply?.body ?? receipt);
        return;
      }
      sendJson(res, 404, { error: "not found" });
    });

    const help = await execCli(["staff", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("--url");
    expect(help.out).toContain("--token");

    const forbidden = await execCli(["staff", "orgs", "--url", server.url, "--token", "wrong", "--json"]);
    expect(forbidden.code).toBe(1);
    expect(forbidden.out).toContain("NotPermitted");

    const orgs = await execCli(["staff", "orgs", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(orgs.code).toBe(0);
    expect((orgs.json as { readonly data: { readonly orgs: readonly unknown[] } }).data.orgs).toHaveLength(2);

    const staff = (...args: string[]) => execCli(["staff", "--url", server.url, "--token", "staff_secret", ...args]);
    unknownStatus = true;
    const directory = await staff("orgs");
    expect(directory.out).toContain("AbuseCo  [unknown]");
    expect(directory.out).toContain("Acme  [active]");
    const cleanup = ["cleanup", "orphans", "--delete", "sb_orphan_9"];
    const scope = ["--org", orphan.org, "--project", orphan.project];
    const beforeInvalid = server.calls.length;
    for (const args of [
      ["suspend", "org_01", "--org", "org_02"], ["reinstate", "org_02", "org_01"], ["suspend", "org_01", "--delete", "sb_orphan_9"],
      [...cleanup, "--project", orphan.project], [...cleanup, "--org", orphan.org], [...cleanup, ...scope, "other"],
      ["cleanup", "orphans", "--delete", " ", ...scope], ["cleanup", "--delete", "sb_orphan_9", ...scope],
      ["cleanup", "orphans", ...scope], ["cleanup", "--reason", "unused"],
      [...cleanup, "--org", "org_01", "--project", orphan.project],
      [...cleanup, "--org", orphan.org, "--project", "prj_01"],
      [...cleanup, "--org", orphan.org, "--project", `${orphan.project} `],
    ]) expect((await staff(...args)).code).toBe(2);
    expect((await staff(...cleanup, ...scope, "--project", "prj_02")).code).toBe(1);
    expect((await staff(...cleanup, ...scope, "--delete", "sb_orphan_8")).code).toBe(1);
    expect(server.calls).toHaveLength(beforeInvalid);

    const suspended = await execCli(["staff", "suspend", "org_02", "--reason", "abuse", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(suspended.code).toBe(0);
    const suspendCall = server.calls.find((c) => c.path === "/api/v1/tools/identity_suspend");
    expect(suspendCall?.json).toEqual({ org: "org_02", reason: "abuse" });

    const reinstated = await execCli(["staff", "reinstate", "org_02", "--reason", "verified", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(reinstated.code).toBe(0);
    suspendReply = { kind: "done", value: { suspended: true }, seq: 1 };
    expect((await staff("suspend", "org_02")).code).toBe(0);
    for (const reply of [{ kind: "queued" }, { kind: "done", value: { suspended: false } }, { ok: true, org: "org_01", suspended: true }]) {
      suspendReply = reply;
      expect((await staff("suspend", "org_02")).code).toBe(1);
    }

    const invalidPercent = await execCli(["staff", "keys", "issue", "--kind", "percent", "--percent", "101", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(invalidPercent.code).toBe(2);

    const issuedPercent = await execCli([
      "staff",
      "keys",
      "issue",
      "--kind",
      "percent",
      "--percent",
      "50",
      "--uses",
      "5",
      "--days",
      "30",
      "--label",
      "Launch week",
      "--org",
      "org_01",
      "--url",
      server.url,
      "--token",
      "staff_secret",
      "--json",
    ]);
    expect(issuedPercent.code).toBe(0);
    expect((issuedPercent.json as { readonly data: { readonly key: { readonly code: string } } }).data.key.code).toBe("VC-LAUNCH-7Q2K");

    const issuedUnlimited = await execCli([
      "staff",
      "keys",
      "issue",
      "--kind",
      "unlimited",
      "--allowance",
      "5000",
      "--uses",
      "2",
      "--days",
      "14",
      "--org",
      "org_02",
      "--url",
      server.url,
      "--token",
      "staff_secret",
      "--json",
    ]);
    expect(issuedUnlimited.code).toBe(0);
    expect((issuedUnlimited.json as { readonly data: { readonly key: { readonly code: string } } }).data.key.code).toBe("VC-FREE-9K1M");

    const listedKeys = await execCli(["staff", "keys", "list", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(listedKeys.code).toBe(0);
    expect((listedKeys.json as { readonly data: { readonly keys: readonly unknown[] } }).data.keys).toHaveLength(1);

    const keys = (...args: string[]) => execCli(["staff", "keys", ...args, "--url", server.url, "--token", "staff_secret", "--json"]);
    const rejected = await keys("issue", "--org", "org_hosted", "--percent", "50");
    expect(rejected.code).toBe(1);
    expect(rejected.out).toContain("unavailable");
    expect((await keys("issue", "--percent", "50")).code).toBe(2);
    expect((await keys("issue", "--org", "org_invalid", "--percent", "50")).code).toBe(1);
    expect((await keys("issue", "--org", "org_01", "--percent", "25", "--uses", "5")).code).toBe(1);
    expect((await keys("list", "--org", "org_hosted")).code).toBe(1);
    expect((await keys("list", "--org", "org_empty")).code).toBe(1);
    expect((await keys("revoke", "VC-OTHER-1234", "--org", "org_01")).code).toBe(1);
    const revoked = await keys("revoke", " vc-launch-7q2k ", "--org", "org_01");
    expect(revoked.code).toBe(0);
    expect(server.calls.at(-1)?.json).toEqual({ org: "org_01", code: launchCode });

    const old = await startServer((_call, _req, res) => sendJson(res, 200, dealManifest(false)));
    for (const action of [["issue", "--percent", "50"], ["revoke", launchCode]]) {
      const unsupported = await execCli(["staff", "keys", ...action, "--org", "org_01", "--url", old.url, "--json"]);
      expect(unsupported.code).toBe(1);
    }
    expect(old.calls.map(({ method, path }) => [method, path])).toEqual([["GET", "/api/v1/tools"], ["GET", "/api/v1/tools"]]);

    const margins = (...args: string[]) => execCli(["staff", "margins", "--url", server.url, "--token", "staff_secret", ...args]);
    const all = await margins("--json");
    expect(all.code).toBe(0);
    expect(all.json).toMatchObject({ data: { margins: [
      { org: acme, period: "2026-10", revenueCents: 2000, costCents: 4500, marginCents: -2500 },
      { org: acme, period: "2026-11", marginCents: 200 },
      { org: other, period: "2026-11", marginCents: 3000 },
      { org: acme, period: "2026-12", marginCents: 6500 },
    ] } });
    const filtered = await margins("--org", acme);
    expect(filtered.code).toBe(0);
    expect(filtered.out).toContain(`${acme}  2026-10  revenue:$20.00  cost:$45.00  margin:$-25.00 (-125.0%)`);
    expect(filtered.out).not.toContain(other);
    const pages = server.calls.filter((call) => call.path.startsWith("/api/v1/lists/margins")).map((call) => {
      const params = new URL(call.path, server.url).searchParams;
      return [params.get("org"), params.get("offset")];
    });
    expect(pages).toEqual([[null, "0"], [null, "2"], [null, "4"], [acme, "0"], [acme, "2"]]);
    expect((await margins("--org", " ")).code).toBe(2);
    expect((await margins("--org", "not-an-org")).code).toBe(2);
    expect((await margins("--org", acme, "--org", other)).code).toBe(1);
    const page = { kind: "margins", org: acme, offset: 2, limit: 2, items: [loss] };
    for (const invalid of [
      { ...page, org: other }, { ...page, offset: 0 }, { ...page, items: [monthly[0]] },
      ...[{ cost_cents: undefined }, { cost_cents: 4500.5 }, { margin_cents: 0 }, { period: "2026-13" }, { org_id: other }]
        .map((change) => ({ ...page, items: [{ ...loss, ...change }] })),
    ]) {
      secondPage = invalid;
      const refused = await margins("--org", acme, "--json");
      expect(refused.code).toBe(1);
      expect(refused.out).not.toContain(acme);
    }

    const beforeCleanup = server.calls.length;
    expect((await staff(...cleanup, ...scope)).code).toBe(1);
    inventory = { complete: true, orphans: [] };
    expect((await staff("cleanup")).out).toContain("orphans (0)");
    expect((await staff(...cleanup, ...scope)).code).toBe(1);
    inventory = complete;
    const orphans = await execCli(["staff", "cleanup", "orphans", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(orphans.code).toBe(0);
    expect((orphans.json as { readonly data: { readonly orphans: readonly unknown[] } }).data.orphans).toHaveLength(1);
    expect(orphans.json).toMatchObject({ data: complete });
    expect((await staff("cleanup")).out).toContain("sb_orphan_9  boat/sandbox  cost:$3.40  unowned 24h");

    const hosted = { kind: "orphans", limit: 50, offset: 0, items: [{ orphan_id: orphan.id, resource_kind: "sandbox", resource_ref: orphan.id }] };
    for (const invalid of [
      {}, { orphans: [] }, { ...hosted, items: [] }, hosted, { ...hosted, orphans: [orphan] },
      { ...hosted, items: [orphan] }, { orphans: [resource] }, { orphans: [orphan, orphan] },
      { orphans: [orphan] }, { ...complete, complete: false }, { ...complete, offset: 0 },
      { ...complete, orphans: [orphan, orphan] }, { ...complete, orphans: [resource] },
      ...[
        { costCents: -1 }, { provider: "" }, { owned: true }, { owned: undefined },
        { running: true }, { running: undefined }, { listed: false }, { listed: undefined },
        { hours: undefined }, { hours: 23 }, { hours: 24.5 }, { hours: "24" },
        { hours: Number.MAX_SAFE_INTEGER + 1 }, { org: undefined }, { project: undefined },
        { org: "org_01" }, { project: "prj_01" }, { id: "sb/9" }, { costCents: 0.5 },
      ].map((change) => ({ ...complete, orphans: [{ ...orphan, ...change }] })),
    ]) {
      inventory = invalid;
      const unavailable = await staff("cleanup", "orphans", "--json");
      expect(unavailable.code).toBe(1);
      expect(unavailable.out).toContain("Provider inventory unavailable");
      expect((await staff(...cleanup, ...scope)).code).toBe(1);
    }
    for (const change of [{ id: "sb_other" }, { provider: "other" }, { kind: "snapshot" }, { org: other }, { project: otherProject }]) {
      inventory = { ...complete, orphans: [{ ...orphan, ...change }] };
      expect((await staff(...cleanup, ...scope)).code).toBe(1);
    }
    inventory = complete;
    inventoryStatus = 202;
    expect((await staff(...cleanup, ...scope)).code).toBe(1);
    inventoryStatus = 200;
    expect(server.calls.slice(beforeCleanup).every((call) => call.method === "GET")).toBe(true);

    const deleted = await staff(...cleanup, ...scope, "--json");
    expect(deleted.code).toBe(0);
    expect(server.calls.slice(-2).map((call) => [call.method, call.path])).toEqual([
      ["GET", "/api/v1/staff/orphans"], ["POST", "/api/v1/staff/orphans"],
    ]);
    const delCall = server.calls.at(-1);
    expect(delCall?.headers["idempotency-key"]).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
    expect(delCall?.json).toEqual({ org: orphan.org, project: orphan.project, container: "sb_orphan_9", id: "sb_orphan_9" });
    expect(deleted.json).toMatchObject({ data: { deleted: "sb_orphan_9", result: receipt } });
    cleanupReply = { status: 409, body: { ...receipt, error: "Resource reclaimed" } };
    const reclaimed = await staff(...cleanup, ...scope, "--reason", "check again", "--json");
    expect(reclaimed.code).toBe(1);
    expect(reclaimed.out).toContain("Resource reclaimed");
    expect(reclaimed.out).toContain("Refresh the orphan list");
    expect(reclaimed.out).not.toContain('"deleted"');
    expect(server.calls.at(-1)?.json).toEqual({ org: orphan.org, project: orphan.project, container: orphan.id, id: orphan.id, reason: "check again" });
    expect(server.calls.at(-1)?.headers["idempotency-key"]).not.toEqual(delCall?.headers["idempotency-key"]);
    for (const reply of [
      { status: 503, body: receipt }, { status: 202, body: receipt }, { status: 200, body: { kind: "queued" } },
      { status: 200, body: { kind: "done", value: { phase: "Destroyed" }, seq: 1 } },
      ...[{ deleted: false }, { org: other }, { project: otherProject }, { container: "other" }, { id: "other" }, { kind: "queued" }, { pending: true }]
        .map((change) => ({ status: 200, body: { ...receipt, ...change } })),
    ]) {
      cleanupReply = reply;
      const pending = await staff(...cleanup, ...scope, "--json");
      expect(pending.code).toBe(1);
      expect(pending.out).toContain("at the provider");
      expect(pending.out).not.toContain('"deleted"');
    }
  });

  it('contract parity: every Control tool called by packages/cli exists in generated domain specs (spec/identity/index.md, "Story: Suspend an organization")', () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../..");
    const packagesDir = path.join(repoRoot, "packages");
    // spec/containers/index.md, "Story: Clean up after me"
    const containers = fs.readFileSync(path.join(packagesDir, "containers", "gen", "containers.ts"), "utf8");
    expect(containers).toMatch(/^export const unownedSweepHours:\s*number\s*=\s*24;/m);
    const registered = new Set<string>();
    for (const pkg of fs.readdirSync(packagesDir)) {
      const genDir = path.join(packagesDir, pkg, "gen");
      if (!fs.existsSync(genDir)) continue;
      for (const file of fs.readdirSync(genDir)) {
        if (!file.endsWith(".ts") || file.startsWith("_") || file.endsWith(".conformance.ts")) continue;
        const text = fs.readFileSync(path.join(genDir, file), "utf8");
        for (const match of text.matchAll(/"fullName"\s*:\s*"([^"]+)"/g)) {
          if (match[1] !== undefined) registered.add(match[1]);
        }
      }
    }
    expect(registered.size).toBeGreaterThanOrEqual(180);

    const commandsDir = path.join(repoRoot, "packages", "cli", "src", "commands");
    const called: string[] = [];
    for (const file of fs.readdirSync(commandsDir)) {
      if (!file.endsWith(".ts")) continue;
      const text = fs.readFileSync(path.join(commandsDir, file), "utf8");
      for (const match of text.matchAll(/callControlTool\([\s\S]{0,160}?"([a-z]+_[a-zA-Z0-9_]+)"/g)) {
        if (match[1] !== undefined) called.push(match[1]);
      }
      for (const match of text.matchAll(/\/api\/v1\/tools\/([a-z]+_[a-zA-Z0-9_]+)/g)) {
        if (match[1] !== undefined) called.push(match[1]);
      }
      for (const match of text.matchAll(/"(identity_[a-zA-Z0-9_]+|keys_[a-zA-Z0-9_]+|billing_[a-zA-Z0-9_]+|projects_[a-zA-Z0-9_]+|containers_[a-zA-Z0-9_]+|staff_[a-zA-Z0-9_]+|cells_[a-zA-Z0-9_]+)"/g)) {
        if (match[1] !== undefined) called.push(match[1]);
      }
    }
    expect(called.length).toBeGreaterThan(0);
    const unknown = [...new Set(called)].filter((name) => !registered.has(name));
    expect(unknown).toEqual([]);
  });
});

it('Run an authenticated packaging host and replay one immutable job (spec/builds/index.md, "Each native platform offers its own store channels")', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "runner-"));
  tempDirs.push(dir);
  const configFile = path.join(dir, "host.json");
  const template = path.join(dir, "template");
  fs.mkdirSync(template);
  const token = "runner-authentication-key-for-testing";
  const signing = { ASC_PRIVATE_KEY: "secret-never-in-logs-or-job" };
  const identity = { org: "org_a", project: "prj_a", appId: "com.example.checked",
    target: host === "macos" ? "ios" : host === "windows" ? "windows" : "android" };
  const config = checkSettings({
    origin: "http://127.0.0.1:8197", directory: path.join(dir, "results"),
    profiles: [{ ...identity, template, signing }],
  });
  fs.writeFileSync(configFile, JSON.stringify(config));
  const report = await execCli(["native", "--config", configFile, "--json"]);
  expect(report.code).toBe(0);
  expect(report.out).not.toContain(signing.ASC_PRIVATE_KEY);
  const checked = await execCli(["native", "--config", configFile, "--verify", "--json"]);
  expect(checked.code).toBe(1);
  expect(checked.out + checked.err).toContain("preview device");
  expect(checked.out + checked.err).not.toContain(signing.ASC_PRIVATE_KEY);
  const files = [
    { path: "/index.html", base64: Buffer.from("<main>Current version</main>").toString("base64") },
    { path: "/.well-known/agent-skills/index.json", base64: Buffer.from("[]").toString("base64") },
  ];
  const verifyClient = await stageClient(files, path.join(dir, "dist"));
  const index = path.join(dir, "dist/index.html");
  expect(fs.readFileSync(index, "utf8")).toBe("<main>Current version</main>");
  await verifyClient();
  fs.writeFileSync(index, "Old shell build");
  await expect(verifyClient()).rejects.toThrow();
  fs.rmSync(index);
  await expect(verifyClient()).rejects.toThrow();
  const invalid = [{ ...files[0], path: "../escaped" }];
  await expect(stageClient(invalid, path.join(dir, "invalid"))).rejects.toThrow();
  expect(fs.existsSync(path.join(dir, "escaped"))).toBe(false);
  const input = { ...identity, platform: host, ref: "a".repeat(40), version: "1.0.2", build: 2,
    unsigned: true, clientReference: "review-2", files: invalid, signingSecrets: signing };
  const id = digest("/v1/jobs\nbuild-2");
  const callbackKey = "a-different-verified-webhook-key-for-testing";
  const open = async (settings = config) => {
    const server = await nativeHost(settings, token, callbackKey);
    await new Promise<void>((accept, reject) => server.once("error", reject).listen(0, "127.0.0.1", accept));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing runner address");
    const url = "http://127.0.0.1:" + address.port;
    const call = (resource: string, data?: unknown, key = "build-2") => fetch(url + "/v1/" + resource, {
      method: data === undefined ? "GET" : "POST",
      headers: { authorization: "Bearer " + token, "idempotency-key": key },
      body: JSON.stringify(data),
    });
    const close = () => new Promise<void>((accept, reject) => server.close((err) => err ? reject(err) : accept()));
    return { url, call, close };
  };
  const runner = await open();
  try {
    expect((await fetch(runner.url + "/v1/jobs/" + id)).status).toBe(401);
    expect((await runner.call("jobs", { ...input, project: "another" })).status).toBe(400);
    const created = await runner.call("jobs", input);
    expect(created.status).toBe(202);
    expect(await created.json()).toEqual({ ...identity, id, platform: host, clientReference: input.clientReference,
      ref: input.ref, build: 2, unsigned: true, version: input.version, billedSeconds: 0, secretReleased: false,
      artifacts: [], status: "running" });
    expect((await runner.call("jobs", { ...input, files })).status).toBe(409);
    expect((await runner.call("release-status", {})).status).toBe(401);
    await vi.waitFor(async () => expect(await (await runner.call("jobs/" + id)).json()).toMatchObject({ id, status: "failed", artifacts: [] }), { timeout: 15000 });
    expect((await runner.call("jobs/" + id + "/releases", {})).status).toBe(409);
    expect((await runner.call("jobs/" + id + "/expire", {})).status).toBe(200);
    expect(fs.existsSync(path.join(config.directory, id))).toBe(false);
  } finally {
    await runner.close();
  }
  const releasedJob = digest("previously packaged");
  const receipt = digest("submission that was being reviewed at restart");
  const binary = "previously signed binary";
  const checksum = digest(binary);
  const snapJob = digest("archived Linux job");
  const snapKey = "approved-candidate";
  const snapReceipt = digest(JSON.stringify([snapJob, checksum, "SnapCandidate", snapKey]));
  const snap = { name: "app.snap", sha256: checksum, size: binary.length, url: config.origin + "/v1/jobs/" + snapJob + "/artifacts/app.snap" };
  fs.mkdirSync(path.join(config.directory, snapJob));
  fs.writeFileSync(path.join(config.directory, snapJob, snap.name), binary);
  const saved = new DatabaseSync(path.join(config.directory, "runner.sqlite"));
  try {
    const archived = { ...identity, id: releasedJob, platform: host, clientReference: input.clientReference,
      ref: input.ref, build: 2, unsigned: false, version: input.version, billedSeconds: 1, secretReleased: false,
      artifacts: [], status: "cancelled" };
    const insert = saved.prepare("INSERT INTO request (id, fingerprint, result) VALUES (?, ?, ?)");
    insert.run(releasedJob, digest("package"), JSON.stringify(archived));
    insert.run(receipt, releasedJob, null);
    const track = host === "macos" ? "AppStore" : host === "windows" ? "MicrosoftStore" : "GooglePlay";
    const submission = saved.prepare("INSERT INTO submission(id,jobId,track,sha256,idempotencyKey) VALUES (?,?,?,?,?)");
    submission.run(receipt, releasedJob, track, checksum, "approved-second-build");
    insert.run(snapJob, digest("snap"), JSON.stringify({ ...archived, id: snapJob, target: "linux", platform: "linux", status: "succeeded", artifacts: [snap] }));
    insert.run(snapReceipt, snapJob, null);
    submission.run(snapReceipt, snapJob, "SnapCandidate", checksum, snapKey);
  } finally {
    saved.close();
  }
  const restarted = await open();
  try {
    const report = async (status: string, sha256 = checksum, age = 0) => {
      const body = JSON.stringify({ type: "release.updated", job: { id: releasedJob, clientReference: input.clientReference },
        release: { status, id: receipt, sha256 } });
      const t = Math.floor(Date.now() / 1000) - age;
      const signature = createHmac("sha256", callbackKey).update(t + "." + body).digest("hex");
      return fetch(restarted.url + "/v1/release-status", {
        method: "POST", headers: { authorization: "Bearer " + token, "x-runners-signature": "t=" + t + ",v1=" + signature }, body,
      });
    };
    const list = "jobs/" + releasedJob + "/releases";
    expect(await (await restarted.call(list)).json()).toMatchObject({ receipts: [{ id: receipt, status: "unconfirmed" }] });
    expect((await report("released", checksum, 301)).status).toBe(401);
    expect((await report("released", digest("other build"))).status).toBe(409);
    expect((await report("in_review")).status).toBe(200);
    const released = await reconcile(Number(new URL(restarted.url).port), JSON.stringify({
      type: "release.updated", job: { id: releasedJob, clientReference: input.clientReference },
      release: { status: "released", id: receipt, sha256: checksum },
    }), token, callbackKey);
    expect(released).toMatchObject({ id: receipt, status: "released" });
    expect((await report("rejected")).status).toBe(409);
    expect(await (await restarted.call(list + "/" + receipt)).json()).toMatchObject({ id: receipt, status: "released" });
    expect(await (await restarted.call("jobs?org=org_b&project=prj_a&target=" + identity.target)).json()).toEqual({ jobs: [] });
    const candidate = (revision?: string) => reconcile(Number(new URL(restarted.url).port), JSON.stringify({
      type: "release.updated", job: { id: snapJob, clientReference: input.clientReference },
      release: { status: "released", id: snapReceipt, sha256: checksum, revision },
    }), token, callbackKey);
    await expect(candidate()).rejects.toThrow();
    await expect(candidate("latest")).rejects.toThrow();
    expect(await candidate("42")).toMatchObject({ id: snapReceipt, status: "released", revision: "42" });
    await expect(candidate("43")).rejects.toThrow();
    expect(await candidate()).toMatchObject({ revision: "42" });
    const submit = { appId: identity.appId, clientReference: input.clientReference, version: input.version,
      name: snap.name, sha256: checksum, track: "SnapCandidate", signingSecrets: {} };
    const candidates = "jobs/" + snapJob + "/releases";
    expect(await (await restarted.call(candidates, submit, snapKey)).json()).toMatchObject({
      id: snapReceipt, jobId: snapJob, sha256: checksum, track: "SnapCandidate", idempotencyKey: snapKey, status: "released",
    });
    expect((await restarted.call(candidates, submit, "another-approval")).status).toBe(409);
    expect((await restarted.call(candidates, { ...submit, track: "SnapStore" }, snapKey)).status).toBe(409);
    const replay = await restarted.call("jobs", input);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ id, status: "cancelled", artifacts: [] });
  } finally {
    await restarted.close();
  }

  if (host === "linux" || host === "macos") {
    const profile = { ...identity, template, target: host, device: "adapter:vc-preview-ci" };
    const sessions = devices(checkSettings({ ...config, profiles: [profile] }));
    fs.writeFileSync(path.join(template, "preview"), [
      "#!/bin/sh",
      "set -eu",
      'test "$4" = vc-preview-ci',
      'case "$1" in',
      'launch) cp "$5" "$5.active" ;;',
      'capture) cat "$5.active" ;;',
      'close) rm "$5.active" ;;',
      '*) exit 1 ;;',
      "esac",
    ].join("\n"), { mode: 0o700 });
    const name = host === "macos" ? "macos-2.dmg" : "linux-2.AppImage";
    const file = path.join(config.directory, id, name);
    fs.mkdirSync(path.dirname(file));
    const frame = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAwUBAScY42YAAAAASUVORK5CYII=", "base64");
    fs.writeFileSync(file, frame);
    const sha256 = digest(frame);
    const job: Build = { ...input, target: host, platform: host };
    const lookup = () => Option.some({ ...job, status: "succeeded", artifacts: [{ name, sha256, url: config.origin + "/" + name }] });
    const preview = { target: host, platform: "desktop", clientReference: input.clientReference, jobId: id, artifactName: name, sha256, idleTimeoutSeconds: 60 };
    await expect(sessions.open("invalid", { ...preview, sha256: "invalid" }, lookup)).rejects.toThrow();
    const session = await sessions.open("first", preview, lookup);
    expect((await sessions.open("first", preview, lookup)).streamUrl).toBe(session.streamUrl);
    expect(sessions.current(id)?.id).toBe("first");
    await expect(sessions.open("other", preview, lookup)).rejects.toThrow();
    const view = async () => {
      const socket = new Socket();
      try {
        const response = new ServerResponse(new IncomingMessage(socket));
        await sessions.view(new URL(session.streamUrl).pathname, response);
        return response.statusCode;
      } finally {
        socket.destroy();
      }
    };
    expect(await view()).toBe(200);
    await expect(sessions.end("first", "other")).rejects.toThrow();
    await Promise.all([sessions.end("first", id), sessions.end("first", id)]);
    expect(await view()).toBe(410);
    expect(sessions.active(id)).toBe(false);
    expect(fs.existsSync(file + ".active")).toBe(false);
    await sessions.open("second", preview, lookup);
    fs.rmSync(file + ".active");
    await expect(sessions.end("second", id)).rejects.toThrow();
    expect(sessions.active(id)).toBe(false);
    expect(sessions.current(id)).toBeUndefined();

    const external = await open(checkSettings({ ...config, profiles: [profile] }));
    try {
      const jobId = "gha-" + "e".repeat(64);
      const artifact = { name, size: frame.length, sha256, url: "https://api.github.com/repos/publisher/app/actions/artifacts/12/zip" };
      const build = Schema.decodeUnknownSync(spec)(job);
      const upload = (bytes: Buffer) => fetch(external.url + "/v1/sessions", {
        method: "POST", body: new Uint8Array(bytes),
        headers: { authorization: "Bearer " + token, "idempotency-key": "preview",
          "x-slop-preview": encodeURIComponent(JSON.stringify({ jobId, build, artifact, idleTimeoutSeconds: 60 })) },
      });
      expect((await upload(Buffer.alloc(frame.length))).status).toBe(400);
      const accepted = await upload(frame);
      expect(accepted.status).toBe(200);
      const imported = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.String, streamUrl: Schema.String }))(await accepted.json());
      expect((await fetch(external.url + new URL(imported.streamUrl).pathname)).status).toBe(200);
      expect((await external.call("sessions/" + imported.id + "/end", { jobId })).status).toBe(200);
      expect(fs.readdirSync(config.directory).some((file) => file.startsWith("preview-"))).toBe(false);
    } finally {
      await external.close();
    }
  }
}, 30_000);

it('Export a signed, project-bound snapshot and restore its rows and files (spec/projects/index.md, "Story: Keep my work mine")', async () => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "snapshots-")));
  tempDirs.push(dir);
  const sqlite = path.join(dir, "production.sqlite");
  const service = path.join(dir, "Dockerfile");
  const files = path.join(dir, "objects");
  const config = path.join(dir, "snapshot.json");
  const secret = "private-snapshot-signing-key-for-testing";
  const owner = { org: "org_a", project: "prj_a" };
  const primary = { key: "", id: "db-291" };
  const other = { key: "worker", id: "svc-871" };
  const value = "buyer\nCOMMIT;\nPRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\n'東京'";
  const image = Buffer.from([0, 17, 211, 255]);
  const recipe = "FROM scratch\nCOPY app /app\n";
  fs.mkdirSync(path.join(files, "items"), { recursive: true });
  fs.writeFileSync(path.join(files, "items", "sample.bin"), image);
  fs.writeFileSync(service, recipe);
  const database = new DatabaseSync(sqlite);
  try {
    database.exec("CREATE TABLE orders(name TEXT NOT NULL)");
    database.prepare("INSERT INTO orders(rowid,name) VALUES (?,?)").run(19, value);
  } finally {
    database.close();
  }
  const privateConfig = { ...owner, resources: [{ ...primary, sqlite, files }, { ...other, service }] };
  fs.writeFileSync(config, JSON.stringify(privateConfig), { mode: 0o600 });
  const check = await execCli(["snapshots", "--config", config, "--json"]);
  expect(check.code).toBe(0);
  expect(check.out + check.err).not.toContain(dir);
  const inventory = [
    { ...primary, sqlite: true, postgres: false, files: true, service: false },
    { ...other, sqlite: false, postgres: false, files: false, service: true },
  ];
  const request = { ...owner, resources: inventory, at: Date.now(), nonce: "attempt-1" };
  const launch = async () => {
    const server = await snapshotHost(config, secret);
    await new Promise<void>((accept, reject) => server.once("error", reject).listen(0, "127.0.0.1", accept));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("No snapshot listener");
    const call = (message: unknown, key = secret) => {
      const body = JSON.stringify(message);
      return fetch("http://127.0.0.1:" + address.port + "/v1/snapshot", {
        method: "POST", body, headers: { "x-snapshot-signature": createHmac("sha256", key).update(body).digest("hex") },
      });
    };
    const close = () => new Promise<void>((accept, reject) => server.close((err) => err ? reject(err) : accept()));
    return { call, close };
  };
  const runner = await launch();
  try {
    expect((await runner.call(request, "wrong-secret")).status).toBe(401);
    expect((await runner.call({ ...request, at: request.at - 121_000 })).status).toBe(401);
    expect((await runner.call({ ...request, project: "prj_b" })).status).toBe(403);
    expect((await runner.call({ ...request, resources: [inventory[0]] })).status).toBe(403);
    expect((await runner.call({ ...request, resources: [inventory[0], inventory[0]] })).status).toBe(403);
    expect((await runner.call({ ...request, resources: [inventory[0], { ...inventory[1], id: "other" }] })).status).toBe(403);
    expect((await runner.call({ ...request, resources: [inventory[0], { ...inventory[1], service: false }] })).status).toBe(403);
    expect((await runner.call({ ...request, resources: [inventory[0], { ...inventory[1], path: config }] })).status).toBe(400);
    const response = await runner.call(request);
    expect(response.status).toBe(200);
    const result = Schema.decodeUnknownSync(Schema.Struct({ nonce: Schema.String, resources: Schema.Array(Schema.Struct({
      id: Schema.String, key: Schema.String, capturedAt: Schema.String, entries: Schema.Array(Schema.Struct({
        kind: Schema.String, name: Schema.String, sha256: Schema.String, base64: Schema.String,
      })),
    })) }))(await response.json());
    expect(result.nonce).toBe(request.nonce);
    expect(result.resources.map(({ key, id }) => ({ key, id }))).toEqual([primary, other]);
    const restored = new DatabaseSync(":memory:");
    try {
      const recovered = result.resources.flatMap((resource) => resource.entries.map((entry) => {
        const data = Buffer.from(entry.base64, "base64");
        expect(digest(data)).toBe(entry.sha256);
        if (entry.kind === "sqlite") {
          restored.exec("BEGIN;\n" + data.toString() + "\nCOMMIT;");
          return [entry.name, restored.prepare("SELECT rowid,name FROM orders").all()];
        }
        return [entry.name, data];
      }));
      expect(recovered).toEqual([
        ["sqlite.sql", [{ rowid: 19, name: value }]], ["items/sample.bin", image], ["Dockerfile", Buffer.from(recipe)],
      ]);
    } finally {
      restored.close();
    }
  } finally {
    await runner.close();
  }
  const restarted = await launch();
  try {
    expect((await restarted.call(request)).status).toBe(409);
    fs.symlinkSync(config, path.join(files, "private"));
    const refused = await restarted.call({ ...request, nonce: "attempt-2" });
    expect(refused.status).toBe(503);
    expect(await refused.json()).toEqual({});
    fs.unlinkSync(path.join(files, "private"));
    fs.truncateSync(path.join(files, "items", "sample.bin"), 20 * 1024 * 1024);
    expect((await restarted.call({ ...request, nonce: "attempt-3" })).status).toBe(503);
    fs.rmSync(path.join(files, "items"), { recursive: true });
    expect((await restarted.call({ ...request, nonce: "attempt-4" })).status).toBe(200);
    fs.writeFileSync(sqlite, "broken database");
    expect((await restarted.call({ ...request, nonce: "attempt-5" })).status).toBe(503);
  } finally {
    await restarted.close();
  }
}, 30_000);

function verifySimulationGroups(project: string, workflow: string) {
  const git = (...args: string[]) => execFileSync("git", ["-C", project, ...args], { encoding: "utf8" }).trim();
  const run = (input: string, env: NodeJS.ProcessEnv) => execFileSync(process.execPath, ["--input-type=module"], {
    cwd: project,
    env: { ...process.env, ...env },
    input,
    stdio: "pipe",
    encoding: "utf8",
  }).trim();
  const start = workflow.indexOf("node <<'SLOP_SCOPE'");
  const scope = workflow.slice(workflow.indexOf("\n", start), workflow.indexOf("\n          SLOP_SCOPE", start));
  const output = path.join(project, "groups");
  const groups = (revision: string, env: NodeJS.ProcessEnv = {}) => {
    fs.writeFileSync(output, "");
    run(scope, { ...env, SLOP_SHA: revision, GITHUB_OUTPUT: output });
    return fs.readFileSync(output, "utf8").trim();
  };
  const commit = () => {
    git("add", "spec", "vibestack");
    git("-c", "user.name=Test", "-c", "user.email=test@slop.invalid", "-c", "commit.gpgsign=false", "commit", "-qm", "Application");
    return git("rev-parse", "HEAD");
  };
  git("init", "-q", "-b", "main");
  const version = path.join(project, "vibestack", "VERSION");
  fs.mkdirSync(path.dirname(version));
  fs.writeFileSync(version, "0.3.8\n");
  fs.mkdirSync(path.join(project, "spec"));
  for (let i = 1; i <= 159; i++) fs.writeFileSync(path.join(project, "spec", i + ".md"), "# Stories");
  const small = commit();
  fs.writeFileSync(path.join(project, "spec", "index.md"), "# Application");
  expect(groups(small)).toBe("groups=0");
  const sha = commit();
  expect(() => groups(small)).toThrow(/Wrong revision/);
  const empty = path.join(project, "empty-objects");
  fs.mkdirSync(empty);
  const unavailable = { GIT_OBJECT_DIRECTORY: empty, GIT_ALTERNATE_OBJECT_DIRECTORIES: "" };
  expect(groups(sha, unavailable)).toBe("groups=0");
  expect(() => groups(small, unavailable)).toThrow(/Wrong revision/);

  const marker = workflow.indexOf("node <<'SLOP_DEADLINE'");
  const report = workflow.slice(workflow.indexOf("\n", marker), workflow.indexOf("\n          SLOP_DEADLINE", marker));
  const result = path.join(project, "result.bin");
  const deadline = (revision: string, end: string) => run(report, {
    SLOP_REQUEST: "request", SLOP_BRANCH: "main", SLOP_SHA: revision, SLOP_DEADLINE: end, RUNNER_TEMP: project,
  });
  deadline(sha, "");
  deadline(sha, "9999999999");
  expect(() => deadline(small, "1")).toThrow(/Wrong revision/);
  expect(fs.existsSync(result)).toBe(false);
  deadline(sha, "1");
  expect(parseMaybeJson(fs.readFileSync(result, "utf8"))).toEqual({
    request: "request", branch: "main", sha, seconds: [], setupFailure: "deadline",
  });
  fs.writeFileSync(result, "original");
  deadline(sha, "1");
  expect(fs.readFileSync(result, "utf8")).toBe("original");

  fs.writeFileSync(version, "other\n");
  expect(groups(sha)).toBe("groups=8");
  expect(groups(commit())).toBe("groups=0");

  const folder = path.join(project, "entries");
  fs.mkdirSync(folder);
  const file = path.join(folder, "simulate-1234567890abcdef12345678.json.gz");
  fs.writeFileSync(file, gzipSync("{}"));
  const imports = workflow.slice(workflow.indexOf("import fs from 'node:fs'"), workflow.indexOf("const output = temp"));
  const digest = workflow.slice(workflow.indexOf("function simulationProof("), workflow.indexOf("function precompute("));
  const receipt = (fn: "simulationProof" | "matchesGroup", env: NodeJS.ProcessEnv) => run(imports + digest +
    "\nconsole.log(" + fn + "(process.cwd(), Number(process.env.SLOP_PART)))", {
    SLOP_REQUEST: "request",
    SLOP_SHA: sha,
    SLOP_BRANCH: "main",
    SLOP_PART: "1",
    GITHUB_RUN_ID: "101",
    GITHUB_RUN_ATTEMPT: "1",
    ...env,
  });
  const proof = (env: NodeJS.ProcessEnv = {}) => receipt("simulationProof", env);
  const matches = (env: NodeJS.ProcessEnv = {}) => receipt("matchesGroup", env) === "true";
  const expected = proof();
  const seal = path.join(project, "digest");
  fs.writeFileSync(seal, expected);
  expect(matches()).toBe(true);
  expect(matches({ GITHUB_RUN_ID: "102" })).toBe(false);
  expect(matches({ SLOP_REQUEST: "another" })).toBe(false);
  expect(matches({ SLOP_BRANCH: "another" })).toBe(false);
  const saved = path.join(project, "saved");
  fs.renameSync(seal, saved);
  fs.symlinkSync(saved, seal);
  expect(matches()).toBe(false);
  fs.unlinkSync(seal);
  fs.renameSync(saved, seal);
  expect(expected).toMatch(/^[a-f0-9]{64}$/);
  expect(proof()).toBe(expected);
  expect(proof({ SLOP_SHA: small })).not.toBe(expected);
  expect(proof({ GITHUB_RUN_ATTEMPT: "2" })).not.toBe(expected);
  expect(proof({ SLOP_PART: "2" })).not.toBe(expected);
  expect(() => proof({ SLOP_PART: "9" })).toThrow(/Unknown simulation group/);
  fs.writeFileSync(file, gzipSync("[]"));
  expect(proof()).not.toBe(expected);
  expect(matches()).toBe(false);
  const link = path.join(folder, "action-1234567890abcdef12345678.json.gz");
  fs.symlinkSync(file, link);
  expect(() => proof()).toThrow(/Unexpected simulation file/);
  fs.unlinkSync(link);
  fs.renameSync(file, path.join(folder, "another-result"));
  expect(() => proof()).toThrow(/Unexpected simulation receipt/);
}

it('Install GitHub checks, verify the file and protect local edits (spec/checks/index.md, "GitHub Actions checks the selected commit without spending Slop credits")', async () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "slop-workflow-")));
  const cli = (...flags: string[]) => execCli(["github-actions", "--directory", project, "--json", ...flags]);
  const file = path.join(project, ".github/workflows/slop-checks.yml");
  try {
    fs.writeFileSync(path.join(project, "package.json"), "{}");
    expect((await cli("--check")).code).not.toBe(0);
    expect(fs.existsSync(file)).toBe(false);
    expect((await cli()).json).toMatchObject({ ok: true, data: [{ created: true, path: file }] });
    expect((await cli("--check")).code).toBe(0);
    expect((await cli("--native", "--check")).code).not.toBe(0);
    const native = path.join(project, ".github/workflows/slop-native.yml");
    expect((await cli("--native")).json).toMatchObject({ data: [{ created: false }, { created: true, path: native }] });
    expect((await cli("--native", "--check")).code).toBe(0);
    const previous = fs.readFileSync(file);
    verifySimulationGroups(project, previous.toString("utf8"));
    fs.appendFileSync(file, "\n");
    expect((await cli()).code).not.toBe(0);
    expect(fs.readFileSync(file)).toEqual(Buffer.concat([previous, Buffer.from("\n")]));
    fs.rmSync(path.join(project, ".github"), { recursive: true });
    fs.symlinkSync(project, path.join(project, ".github"), "dir");
    expect((await cli()).code).not.toBe(0);
    expect(fs.existsSync(path.join(project, "workflows"))).toBe(false);
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});
