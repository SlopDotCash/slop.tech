// spec/builds/index.md, "Each native platform offers its own store channels"
import { createServer, type IncomingMessage } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { join, resolve } from "node:path";
import { mkdir, readFile, rm } from "node:fs/promises";
import { Option, Schema } from "effect";
import { GitHubNativePreview } from "@repo/native";
import { defineCommand } from "../runner.ts";
import { channels, checkSettings, digest, host, packageClient, packages, readiness, release, request, selectProfile, spec, submit, verifySubmission, type Build, type Settings } from "../native-host.ts";
import { executeNativeWorkflow, reportStoreStatus } from "../native-actions.ts";
import { devices } from "../native-device.ts";

const artifact = Schema.Struct({ name: Schema.String, size: Schema.Int, sha256: Schema.String, url: Schema.String, signature: Schema.optional(Schema.String) });
const job = Schema.Struct({
  ...spec.fields, id: Schema.String, status: Schema.Literals(["running", "cancelled", "succeeded", "failed"]),
  artifacts: Schema.Array(artifact), billedSeconds: Schema.Int, secretReleased: Schema.Literal(false),
});
type Job = typeof job.Type;
const receipt = Schema.Struct({
  id: Schema.String, status: Schema.Literals(["submitted", "in_review", "released", "rejected"]),
  revision: Schema.optional(Schema.String), reason: Schema.optional(Schema.String), url: Schema.optional(Schema.String),
});

const notification = Schema.Struct({
  type: Schema.Literal("release.updated"),
  job: Schema.Struct({ id: Schema.String, clientReference: Schema.String }),
  release: Schema.Struct({ ...receipt.fields, sha256: Schema.String, status: Schema.Literals(["in_review", "released", "rejected"]) }),
});

function verified(raw: string, header: string | string[] | undefined, key: string) {
  const parts = typeof header === "string" && /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header);
  if (!parts || key.length < 32 || Math.abs(Date.now() / 1000 - Number(parts[1])) > 300) return false;
  const expected = createHmac("sha256", key).update(parts[1] + "." + raw).digest();
  return timingSafeEqual(expected, Buffer.from(parts[2], "hex"));
}

async function rawBody(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    if (!(chunk instanceof Uint8Array)) throw new Error("Invalid request body");
    const part = Buffer.from(chunk);
    size += part.length;
    if (size > 56 * 1024 * 1024) throw new Error("Request too large");
    chunks.push(part);
  }
  return Buffer.concat(chunks).toString();
}

async function body(req: IncomingMessage): Promise<unknown> {
  return JSON.parse(await rawBody(req));
}

const identifier = /^[a-f0-9]{64}$/;
const seconds = (start: number) => Math.max(0, Math.ceil((Date.now() - start) / 1000));

export async function nativeHost(config: Settings, token: string, webhookKey = "", callback?: string) {
  if (token.length < 32) throw new Error("A private runner token is required");
  await mkdir(config.directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(join(config.directory, "runner.sqlite"));
  db.exec("CREATE TABLE IF NOT EXISTS request(id TEXT PRIMARY KEY, fingerprint TEXT NOT NULL, result TEXT)");
  db.exec("UPDATE request SET result=json_set(result,'$.status','failed') WHERE json_extract(result,'$.status')='running'");
  db.exec("CREATE TABLE IF NOT EXISTS submission(id TEXT PRIMARY KEY, jobId TEXT NOT NULL, track TEXT NOT NULL, sha256 TEXT NOT NULL, idempotencyKey TEXT NOT NULL)");
  const record = db.prepare("INSERT INTO submission(id,jobId,track,sha256,idempotencyKey) VALUES (?,?,?,?,?)");
  const submissions = db.prepare("SELECT id,track,sha256,idempotencyKey FROM submission WHERE jobId=? ORDER BY rowid DESC");
  const history = db.prepare("SELECT id FROM request WHERE json_extract(result,'$.org')=? AND json_extract(result,'$.project')=? AND json_extract(result,'$.target')=? ORDER BY rowid DESC");
  const save = db.prepare("UPDATE request SET result=? WHERE id=?");
  const lookup = db.prepare("SELECT fingerprint,result FROM request WHERE id=?");
  const register = db.prepare("INSERT INTO request (id,fingerprint) VALUES (?,?)");
  const submitting = new Set<string>();
  const running = new Map<string, { controller: AbortController; start: number; done: Promise<void> }>();
  const find = (id: string) => {
    const active = running.get(id);
    if (active) {
      db.prepare("UPDATE request SET result=json_set(result,'$.billedSeconds',?) WHERE id=? AND json_extract(result,'$.status')='running'")
        .run(seconds(active.start), id);
    }
    return Schema.decodeUnknownOption(Schema.fromJsonString(job))(lookup.get(id)?.result);
  };
  const result = (id: string) => Schema.decodeUnknownOption(Schema.fromJsonString(receipt))(lookup.get(id)?.result);
  const sessions = devices(config);
  async function build(id: string, input: typeof request.Type, initial: Job, controller: AbortController, start: number) {
    const output = join(config.directory, id);
    try {
      await mkdir(output, { mode: 0o700 });
      const files = await packageClient(input, selectProfile(config, input), output, controller.signal);
      const artifacts = files.map((file) => ({ ...file, url: config.origin + "/v1/jobs/" + id + "/artifacts/" + file.name }));
      controller.signal.throwIfAborted();
      save.run(JSON.stringify({ ...initial, artifacts, status: "succeeded", billedSeconds: seconds(start) }), id);
    } catch {
      save.run(JSON.stringify({ ...initial, status: controller.signal.aborted ? "cancelled" : "failed", billedSeconds: seconds(start) }), id);
    } finally {
      running.delete(id);
    }
  }
  const server = createServer(async (req, res) => {
    const respond = (status: number, data: unknown) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify(data));
    };
    try {
      const path = req.url ?? "";
      if (path.startsWith("/preview/") && req.method === "GET") return await sessions.view(path, res);
      if (!timingSafeEqual(Buffer.from(digest(req.headers.authorization ?? "")), Buffer.from(digest("Bearer " + token)))) {
        return respond(401, { error: "Runner authentication required" });
      }
      const post = req.method === "POST";
      if (post && path === "/v1/release-status") {
        const raw = await rawBody(req);
        const signature = req.headers["x-runners-signature"];
        if (typeof signature !== "string" || !verified(raw, signature, webhookKey)) return respond(401, {});
        const event = Schema.decodeUnknownSync(Schema.fromJsonString(notification))(raw);
        const { id: jobId, clientReference } = event.job;
        const { id: reference, status, sha256, reason, url } = event.release;
        const stored = find(jobId);
        const submitted = submissions.all(jobId).find((row) => row.id === reference && row.sha256 === sha256);
        if (!submitted || stored._tag === "None" || stored.value.clientReference !== clientReference ||
            lookup.get(reference)?.fingerprint !== jobId || !identifier.test(reference) ||
            (url && new URL(url).protocol !== "https:") || submitting.has(jobId)) return respond(409, {});
        const previous = result(reference);
        const prior = previous._tag === "Some" ? previous.value : undefined;
        if (prior && (prior.status === "rejected" || prior.status === "released") && prior.status !== status) return respond(409, {});
        const revision = event.release.revision ?? prior?.revision;
        if (revision !== undefined && (!/^[1-9]\d*$/.test(revision) ||
            (submitted.track !== "SnapCandidate" && submitted.track !== "SnapStore") ||
            (prior?.revision !== undefined && revision !== prior.revision))) return respond(409, {});
        if (submitted.track === "SnapCandidate" && status === "released" && !revision) {
          return respond(409, { error: "Confirm the Snap Store revision of the candidate." });
        }
        const updated = { id: reference, status, reason, url, revision };
        save.run(JSON.stringify(updated), reference);
        if (callback) {
          const forwarded = await fetch(callback, {
            method: "POST", redirect: "error", body: raw, signal: AbortSignal.timeout(10000),
            headers: { "content-type": "application/json", "x-runners-signature": signature },
          }).catch(() => undefined);
          if (!forwarded?.ok) return respond(502, { error: "Status saved. Retry callback delivery." });
        }
        return respond(200, updated);
      }
      const rawKey = req.headers["idempotency-key"];
      const key = typeof rawKey === "string" ? rawKey : "";
      if (post && !key.trim()) return respond(400, { error: "Missing request identity" });
      const id = digest(path + "\n" + key);
      if (req.method === "GET" && path.startsWith("/v1/jobs?")) {
        const query = new URL(path, config.origin).searchParams;
        const { org, project, target } = Object.fromEntries(query);
        if (!org || !project || !target) return respond(400, {});
        const jobs = history.all(org, project, target).flatMap((item) => {
          const stored = find(String(item.id));
          return stored._tag === "Some" ? [{ ...stored.value, preview: sessions.current(stored.value.id) }] : [];
        });
        return respond(200, { jobs });
      }
      if (post && path === "/v1/jobs") {
        const input = Schema.decodeUnknownSync(request)(await body(req));
        selectProfile(config, input);
        if (input.platform !== host) return respond(409, { error: "Wrong platform host" });
        const metadata: Build = Schema.decodeUnknownSync(spec)(input);
        const fingerprint = digest(JSON.stringify([metadata, input.files]));
        const prior = lookup.get(id);
        if (prior) {
          const found = find(id);
          return found._tag === "Some" && prior.fingerprint === fingerprint ? respond(200, found.value) : respond(409, { error: "Job conflict" });
        }
        const initial: Job = { ...metadata, id, status: "running", artifacts: [], billedSeconds: 0, secretReleased: false };
        register.run(id, fingerprint);
        save.run(JSON.stringify(initial), id);
        const controller = new AbortController();
        const start = Date.now();
        running.set(id, { controller, start, done: build(id, input, initial, controller, start) });
        return respond(202, initial);
      }
      if (post && path === "/v1/sessions") {
        const upload = req.headers["x-slop-preview"];
        if (typeof upload !== "string") return respond(200, await sessions.open(id, await body(req), find));
        const { jobId, build, artifact, idleTimeoutSeconds } = Schema.decodeUnknownSync(Schema.fromJsonString(GitHubNativePreview))(decodeURIComponent(upload));
        if (build.platform !== host || artifact.size > 2_147_483_648) return respond(409, {});
        const { target, clientReference } = build;
        const platform = target === "ios" || target === "android" ? target : "desktop";
        const input = { jobId, target, platform, clientReference, idleTimeoutSeconds, artifactName: artifact.name, sha256: artifact.sha256 };
        const imported = () => Option.some({ ...build, status: "succeeded", artifacts: [artifact] });
        return respond(200, await sessions.open(id, input, imported, { bytes: req, size: artifact.size }));
      }
      const stop = /^\/v1\/sessions\/([a-f0-9]{64})\/end$/.exec(path);
      if (post && stop) {
        const raw = await rawBody(req);
        const expected = raw && Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ jobId: Schema.String })))(raw);
        return respond(200, await sessions.end(stop[1], expected ? expected.jobId : undefined));
      }
      const [, prefix, resource, jobId, action, name, extra] = path.split("/");
      if (prefix !== "v1" || resource !== "jobs" || !identifier.test(jobId) || extra !== undefined) return respond(404, {});
      const stored = find(jobId);
      if (stored._tag === "None") return respond(404, {});
      const current = stored.value;
      if (req.method === "GET" && !action) return respond(200, { ...current, preview: sessions.current(jobId) });
      if (req.method === "GET" && action === "releases" && !name) {
        const receipts = submissions.all(jobId).map((row) => {
          const prior = result(String(row.id));
          return { jobId, ...row, ...(prior._tag === "Some" ? prior.value : { status: "unconfirmed" }) };
        });
        return respond(200, { receipts });
      }
      if (post && action === "cancel" && !name) {
        const active = running.get(jobId);
        if (!active) return respond(200, current);
        active.controller.abort();
        await active.done;
        const final = find(jobId);
        return final._tag === "Some" ? respond(200, final.value) : respond(404, {});
      }
      if (post && action === "expire" && !name) {
        if (running.has(jobId) || submitting.has(jobId) || sessions.active(jobId)) return respond(409, {});
        const expired = { ...current, status: "cancelled", artifacts: [] };
        save.run(JSON.stringify(expired), jobId);
        await rm(join(config.directory, jobId), { recursive: true, force: true });
        return respond(200, expired);
      }
      if (req.method === "GET" && action === "releases" && identifier.test(name)) {
        const prior = result(name);
        return prior._tag === "Some" && lookup.get(name)?.fingerprint === jobId ? respond(200, prior.value) : respond(404, {});
      }
      if (current.status !== "succeeded") return respond(409, {});
      const artifactPath = (file: string) => join(config.directory, jobId, file);
      if (req.method === "GET" && action === "artifacts") {
        const file = current.artifacts.find((item) => item.name === name);
        if (!file) return respond(404, {});
        const bytes = await readFile(artifactPath(name));
        if (digest(bytes) !== file.sha256) return respond(409, {});
        res.writeHead(200, { "content-type": "application/octet-stream", "content-length": String(bytes.byteLength), "cache-control": "no-store" });
        res.end(bytes);
        return;
      }
      if (action !== "releases") return respond(404, {});
      if (post && !name) {
        const input = Schema.decodeUnknownSync(release)(await body(req));
        const file = current.artifacts.find((item) => item.name === input.name);
        if (input.clientReference !== current.clientReference || current.unsigned || !file || !file.name.endsWith(packages[current.target][1]) || input.sha256 !== file.sha256 ||
            channels[input.track] !== current.target || input.version !== current.version || input.appId !== current.appId ||
            digest(await readFile(artifactPath(file.name))) !== file.sha256) return respond(409, { error: "Unapproved package or destination" });
        const reference = digest(JSON.stringify([jobId, file.sha256, input.track, key]));
        const previous = submissions.all(jobId);
        const prior = previous.find((row) => row.idempotencyKey === key);
        if (prior) {
          if (prior.id !== reference || prior.track !== input.track || prior.sha256 !== file.sha256) return respond(409, { error: "Submission conflict" });
          const known = result(reference);
          if (known._tag === "None") return respond(409, { id: reference, error: "Verify pending submission before retrying" });
          return respond(200, { jobId, ...prior, ...known.value });
        }
        for (const row of previous) {
          if (row.track !== input.track) continue;
          const known = result(String(row.id));
          if (known._tag === "None" || known.value.status !== "rejected") return respond(409, { error: "This package already has a submission for that destination" });
        }
        const testing = input.track === "AppStore" ? "TestFlightExternal" : input.track === "GooglePlay" ? "PlayClosedTesting" : input.track === "SnapStore" ? "SnapCandidate" : undefined;
        const attempt = previous.find((row) => row.track === testing);
        const beta = attempt && result(String(attempt.id));
        if (beta && (beta._tag === "None" || beta.value.status !== "released")) {
          return respond(409, { error: "Wait for the test release of this package to be confirmed." });
        }
        if (input.track === "SnapStore" && beta?._tag === "Some" && !beta.value.revision) {
          return respond(409, { error: "Reconcile the Snap candidate revision before promotion." });
        }
        const profile = selectProfile(config, current);
        verifySubmission(input, profile);
        const latest = find(jobId);
        if (submitting.has(jobId) || latest._tag === "None" || latest.value.status !== "succeeded") return respond(409, {});
        db.exec("BEGIN IMMEDIATE");
        try {
          register.run(reference, jobId);
          record.run(reference, jobId, input.track, file.sha256, key);
          db.exec("COMMIT");
        } catch (error) {
          db.exec("ROLLBACK");
          throw error;
        }
        submitting.add(jobId);
        try {
          const revision = await submit({ ...input, signingSecrets: { ...input.signingSecrets, BUILD_NUMBER: String(current.build) } },
            profile, artifactPath(file.name), new AbortController().signal, !!beta && beta._tag === "Some" ? beta.value : undefined);
          const outcome = { id: reference, status: "submitted", revision };
          save.run(JSON.stringify(outcome), reference);
          return respond(200, { ...outcome, jobId, track: input.track, sha256: file.sha256, idempotencyKey: key });
        } catch {
          return respond(409, { id: reference, error: "Submission unconfirmed. Reconcile this receipt before retrying." });
        } finally {
          submitting.delete(jobId);
        }
      }
      return respond(404, {});
    } catch {
      if (!res.headersSent) respond(400, { error: "Invalid input, unavailable device, or unconfirmed provider operation" });
      else res.destroy();
    }
  });
  server.once("close", () => {
    for (const { controller } of running.values()) controller.abort();
    if (!running.size) db.close();
    else void Promise.allSettled([...running.values()].map(({ done }) => done)).then(() => db.close());
  });
  return server;
}

export async function reconcile(port: number, raw: string, token: string, secret: string) {
  if (secret.length < 32 || token.length < 32) throw new Error("Configure runner authentication and webhook signing");
  const update = Schema.decodeUnknownSync(Schema.fromJsonString(notification))(raw);
  const body = JSON.stringify(update);
  const timestamp = Math.floor(Date.now() / 1000);
  const mac = createHmac("sha256", secret).update(timestamp + "." + body).digest("hex");
  const response = await fetch("http://127.0.0.1:" + port + "/v1/release-status", {
    method: "POST", redirect: "error", body, signal: AbortSignal.timeout(20000),
    headers: {
      authorization: "Bearer " + token, "content-type": "application/json",
      "x-runners-signature": "t=" + timestamp + ",v1=" + mac,
    },
  });
  if (!response.ok) throw new Error(response.status === 502
    ? "Status saved. Retry to deliver the update to Control." : "Runner refused this status. Check the package and receipt.");
  const value = Schema.decodeUnknownSync(receipt)(await response.json());
  if (value.id !== update.release.id || value.status !== update.release.status) throw new Error("Runner returned another submission");
  return value;
}

export const nativeCommand = defineCommand({
  name: "native",
  summary: "Inspect an isolated native packaging host or start the authenticated runner on loopback",
  usage: "pnpm cli native --config <file> [--verify | --serve | --reconcile <receipt.json>] [--port <number>] [--json]",
  flags: {
    config: { kind: "string", description: "Host configuration with trusted signing profiles" },
    verify: { kind: "boolean", description: "Check local packaging programs, shell files and device configuration without building" },
    serve: { kind: "boolean", description: "Serve authenticated build, preview and release requests" },
    reconcile: { kind: "string", description: "Report a verified store status for a local or GitHub submission" },
    port: { kind: "string", description: "Loopback port, default 8197" },
  },
  run: async ({ flags }, ctx) => {
    const port = Number(flags.port ?? 8197);
    if (!flags.config || !Number.isSafeInteger(port) || port < 1 || port > 65535) return { ok: false, message: "Provide --config and a valid port" };
    const config = checkSettings(JSON.parse(await readFile(resolve(ctx.cwd, flags.config), "utf8")));
    if (flags.verify) {
      if (flags.serve || flags.reconcile) return { ok: false, message: "Run --verify separately" };
      const profiles = await Promise.all(config.profiles.map(readiness));
      const data = { host, profiles };
      if (profiles.some((profile) => profile.missing.length)) {
        return { ok: false, data, message: profiles.map((p) => p.appId + " " + p.missing.join(", ")).join("\n") };
      }
      return { ok: true, data, lines: [JSON.stringify(data)] };
    }
    if (flags.reconcile) {
      if (flags.serve) return { ok: false, message: "Use --reconcile against a running host" };
      const report = await readFile(resolve(ctx.cwd, flags.reconcile), "utf8");
      if (process.env.SLOP_NATIVE_RECEIPT_KEY) {
        const data = await reportStoreStatus(config, resolve(ctx.cwd, flags.reconcile));
        return { ok: true, data, lines: [JSON.stringify(data)] };
      }
      const data = await reconcile(port, report, process.env.RUNNERS_API_TOKEN ?? "", process.env.RUNNERS_WEBHOOK_SECRET ?? "");
      return { ok: true, data, lines: [JSON.stringify(data)] };
    }
    if (process.env.SLOP_NATIVE_OPERATION) {
      if (flags.serve) return { ok: false, message: "GitHub workflows execute one approved operation" };
      const data = await executeNativeWorkflow(config, process.env.SLOP_NATIVE_OPERATION);
      return { ok: true, data, lines: [JSON.stringify(data)] };
    }
    if (flags.serve) {
      const server = await nativeHost(config, process.env.RUNNERS_API_TOKEN ?? "", process.env.RUNNERS_WEBHOOK_SECRET, process.env.RUNNERS_WEBHOOK_URL);
      await new Promise<void>((accept, reject) => server.once("error", reject).listen(port, "127.0.0.1", accept));
    }
    const data = { host, profiles: config.profiles.map(({ target, appId }) => ({ target, appId })), port: flags.serve ? port : undefined };
    return { ok: true, data, lines: [JSON.stringify(data)] };
  },
});
