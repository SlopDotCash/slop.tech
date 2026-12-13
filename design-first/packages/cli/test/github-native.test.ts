// spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits"
import { nativeWorkflow } from "@repo/native";
import { createServer } from "node:http";
import { createHash, generateKeyPairSync, sign } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { Schema } from "effect";
import { afterEach, expect, it } from "vitest";
import { githubNativeClient, verifyNativeGitHubReceipt, type GitHubNativeBinding, GitHubNativeOperation, type GitHubNativeReceipt } from "@repo/native";
import { githubNativeArchive } from "@repo/native";
import { githubNativeLedger } from "@repo/native";

const requester = { person: "owner", epoch: "one" };
const cleanup: (() => Promise<void> | void)[] = [];
afterEach(async () => { for (const close of cleanup.splice(0).reverse()) await close(); });
const hash = (data: string | Uint8Array) => createHash("sha256").update(data).digest("hex");
function zip(name: string, data: Buffer) {
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const entry = Buffer.concat([local, Buffer.from(name), data]);
  const directory = Buffer.alloc(46); directory.writeUInt32LE(0x02014b50); directory.writeUInt32LE(data.length, 20); directory.writeUInt32LE(data.length, 24); directory.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(46 + name.length, 12); end.writeUInt32LE(entry.length, 16);
  return Buffer.concat([entry, directory, Buffer.from(name), end]);
}
async function github() {
  const db = new DatabaseSync(":memory:");
  cleanup.push(() => db.close());
  const ledger = githubNativeLedger({
    rows: <R>(sql: string, ...binds: (string | number)[]) => db.prepare(sql).all(...binds) as R[],
    run: (sql, ...binds) => db.prepare(sql).run(...binds),
  });
  const keys = generateKeyPairSync("ed25519");
  const jwk = keys.publicKey.export({ format: "jwk" });
  let binding: GitHubNativeBinding = { githubRepo: "publisher/app", githubCI: true, installationId: "11", repositoryId: 12,
    nativeWorkflowId: 13, mirrorAuthority: { epoch: "one" }, environment: "native-publisher", publisherKey: Buffer.from(jwk.x!, "base64url").toString("base64") };
  const source = { id: "checked", org: "org_a", project: "prj_a", ref: "refs/heads/main", sha: "a".repeat(40) };
  const input = { ...source, ref: source.sha, files: [], target: "android" as const, platform: "linux" as const,
    clientReference: "approved-target", build: 1, appId: "com.test.app", version: "1.0.0", unsigned: false };
  type Run = { id: number; workflow_id: number; head_sha: string; event: string; run_attempt: number; repository: { id: number }; head_repository: { id: number }; status: string; conclusion: string | null; display_title: string };
  const operations = new Map<number, GitHubNativeOperation>();
  const runs = new Map<number, Run>();
  const artifacts = new Map<number, { id: number; name: string; expired: boolean; workflow_run: { id: number; repository_id: number; head_repository_id: number; head_sha: string }; zip: Buffer }>();
  const requests: { method: string; path: string; body: string; authorization: string | undefined }[] = [];
  let dropDispatch = false;
  let refuseDispatch = false;
  let protectedEnvironment = true;
  let workflow = nativeWorkflow.join("\n");
  const server = createServer(async (req, res) => {
    let body = ""; for await (const chunk of req) body += chunk;
    const path = req.url!.replace("/repos/publisher/app", "");
    requests.push({ method: req.method!, path, body, authorization: req.headers.authorization });
    const send = (data: unknown, status = 200) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(data)); };
    if (path === "") return send({ id: 12, private: true });
    if (path === "/actions/workflows/13") return send({ id: 13, state: "active", path: ".github/workflows/slop-native.yml" });
    if (path === "/contents/.github/workflows/slop-native.yml?ref=" + source.sha) return send({ encoding: "base64", content: Buffer.from(workflow).toString("base64") });
    if (path === "/git/ref/heads/main") return send({ object: { sha: source.sha } });
    if (path.startsWith("/environments/")) return send({ protection_rules: protectedEnvironment ? [{ type: "required_reviewers" }] : [] });
    if (path === "/actions/workflows/13/dispatches") {
      if (refuseDispatch) {
        refuseDispatch = false;
        return send({ message: "Workflow unavailable" }, 422);
      }
      const dispatch = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ inputs: Schema.Struct({ operation: Schema.String }) })))(body);
      const op = Schema.decodeUnknownSync(Schema.fromJsonString(GitHubNativeOperation))(dispatch.inputs.operation);
      const id = runs.size + 100;
      operations.set(id, op);
      runs.set(id, { id, workflow_id: 13, head_sha: source.sha, event: "workflow_dispatch", run_attempt: 1,
        repository: { id: 12 }, head_repository: { id: 12 }, status: "queued", conclusion: null, display_title: op.id });
      if (dropDispatch) { res.destroy(); return; }
      return send({ workflow_run_id: id });
    }
    if (path.startsWith("/actions/workflows/13/runs?")) return send({ workflow_runs: [...runs.values()] });
    const run = /^\/actions\/runs\/(\d+)(.*)$/.exec(path);
    if (run) {
      const value = runs.get(Number(run[1]))!;
      if (run[2].startsWith("/artifacts")) {
        const files = [...artifacts.values()].filter((item) => item.workflow_run.id === value.id).map(({ zip: _zip, ...item }) => item);
        return send({ total_count: files.length, artifacts: files.slice(0, 100) });
      }
      if (run[2] === "/cancel") { value.status = "completed"; value.conclusion = "cancelled"; return send({}); }
      return send(value);
    }
    const item = /^\/actions\/artifacts\/(\d+)(.*)$/.exec(path);
    if (item) {
      const artifact = artifacts.get(Number(item[1]))!;
      if (req.method === "DELETE") { artifacts.delete(artifact.id); return send({}); }
      if (item[2] === "/zip") { res.end(artifact.zip); return; }
    }
    return send({ error: "unknown boundary request" }, 404);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  cleanup.push(() => new Promise<void>((resolve) => server.close(() => resolve())));
  const address = server.address(); if (!address || typeof address === "string") throw new Error("Missing server");
  const authority = { ledger, authorize: () => Promise.resolve({ binding, token: "installation-only", expiresAt: Date.now() + 55 * 60_000 }),
    client: () => Promise.resolve({ url: "https://checked.example/client.json", sha256: hash("[]") }) };
  const client = githubNativeClient(authority, githubNativeArchive, "http://127.0.0.1:" + address.port);
  const envelope = (receipt: GitHubNativeReceipt) => { const payload = JSON.stringify(receipt); return { payload, signature: sign(null, Buffer.from(payload), keys.privateKey).toString("base64") }; };
  const upload = (runId: number, name: string, filename: string, content: Buffer) => {
    const id = artifacts.size + 200;
    artifacts.set(id, { id, name, expired: false, workflow_run: { id: runId, repository_id: 12, head_repository_id: 12, head_sha: source.sha }, zip: zip(filename, content) });
    return id;
  };
  const approve = async (runId: number) => {
    const operation = operations.get(runId)!;
    const run = runs.get(runId)!;
    const allowed = (person: string) => Promise.resolve(person === requester.person);
    const prepare = { operation, runId, stage: "prepare" as const };
    const execute = { ...prepare, stage: "execute" as const };
    expect(await client.authorizeWorkflow(prepare, allowed)).toBe(false);
    run.status = "in_progress";
    expect(await client.authorizeWorkflow(execute, allowed)).toBe(false);
    expect(await client.authorizeWorkflow({ ...prepare, runId: runId + 1 }, allowed)).toBe(false);
    expect(await client.authorizeWorkflow({ ...prepare, operation: { ...operation, build: { ...operation.build, build: 5 } } }, allowed)).toBe(false);
    expect(await client.authorizeWorkflow(prepare, () => Promise.resolve(false))).toBe(false);
    const attempts = await Promise.all([client.authorizeWorkflow(prepare, allowed), client.authorizeWorkflow(prepare, allowed)]);
    expect(attempts.sort()).toEqual([false, true]);
    expect(await client.authorizeWorkflow(execute, () => Promise.resolve(false))).toBe(false);
    if (operation.release) {
      const approved = artifacts.get(operation.release.artifactId)!;
      approved.expired = true;
      expect(await client.authorizeWorkflow(execute, allowed)).toBe(false);
      approved.expired = false;
      artifacts.set(approved.id, { ...approved, id: approved.id + 1000 });
      expect(await client.authorizeWorkflow(execute, allowed)).toBe(false);
      artifacts.set(approved.id, approved);
    }
    expect(await client.authorizeWorkflow(execute, allowed)).toBe(true);
    expect(await client.authorizeWorkflow(execute, allowed)).toBe(false);
  };
  const complete = (id: number, status: GitHubNativeReceipt["status"] = "succeeded") => {
    const op = operations.get(id)!;
    const content = Buffer.from("publisher signed package " + id);
    const suffixes = { ios: [".app.zip", ".ipa"], android: [".apk", ".aab"], macos: [".dmg", ".pkg"], windows: [".msi", ".msix"], linux: [".AppImage", ".snap"] };
    const [preview, store] = suffixes[op.build.target];
    const file = { name: op.build.target + "-1" + store, size: content.length, sha256: hash(content), url: "" };
    const receipt: GitHubNativeReceipt = { operation: op, runId: id, attempt: 1, sequence: 1, issuedAt: Date.now(), status, artifacts: op.release ? [] : [file, { ...file, name: op.build.target + "-1" + preview, signature: "publisher-update-signature" }] };
    upload(id, "native-receipt-" + op.id, "receipt.json", Buffer.from(JSON.stringify(envelope(receipt))));
    if (!op.release) {
      upload(id, "native-package-" + op.id + "-" + file.name, file.name, content);
      upload(id, "native-package-" + op.id + "-" + op.build.target + "-1" + preview, op.build.target + "-1" + preview, content);
    }
    const run = runs.get(id)!; run.status = "completed"; run.conclusion = "success";
    return { receipt, content };
  };
  return { client, input, source, authority, ledger, runs, operations, requests, artifacts, complete, approve, envelope,
    environment: (environment: string) => { binding = { ...binding, environment } },
    changeWorkflow: () => { workflow += "unexpected-workflow"; },
    changeBinding: () => { binding = { ...binding, mirrorAuthority: { epoch: "two" } }; },
    refuseDispatch: () => { refuseDispatch = true; },
    dropDispatch: () => { dropDispatch = true; }, unprotect: () => { protectedEnvironment = false; } };
}

it('Build, approve, submit and reconcile without Slop charges (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async () => {
  const g = await github();
  const initial = await g.client.start(g.input, "build", g.source, requester);
  expect(initial.status).toBe("running"); expect(initial.billedSeconds).toBe(0);
  await expect(g.client.start(g.input, "build", g.source, { ...requester, epoch: "previous" })).rejects.toThrow("different connection");
  await g.approve(100);
  const { content } = g.complete(100);
  const built = await g.client.job(initial.id);
  expect(built.status).toBe("succeeded"); expect(built.billedSeconds).toBe(0);
  expect(Buffer.from(await g.client.artifact(built.id, built.artifacts[0]))).toEqual(content);
  const preview = built.artifacts[1];
  const request = { target: built.target, platform: "android" as const, jobId: built.id, clientReference: built.clientReference,
    artifactName: preview.name, artifactUrl: preview.url, sha256: preview.sha256, idleTimeoutSeconds: 60 };
  await expect(g.client.preview(built.id, { ...request, sha256: "b".repeat(64) })).rejects.toThrow("Unapproved GitHub preview");
  const imported = await g.client.preview(built.id, request);
  expect(Buffer.from(await new Response(imported.body).arrayBuffer())).toEqual(content);
  expect(imported.metadata.build.clientReference).toBe(built.clientReference);
  expect(JSON.stringify(imported.metadata)).not.toContain("installation-only");
  const approved = { name: built.artifacts[0].name, sha256: built.artifacts[0].sha256, track: "GooglePlay" as const,
    appId: g.input.appId, version: g.input.version, clientReference: g.input.clientReference };
  await expect(g.client.release(built.id, { ...approved, track: "AppStore" }, "wrong", requester)).rejects.toThrow("destination");
  await expect(g.client.release(built.id, { ...approved, sha256: "b".repeat(64) }, "wrong", requester)).rejects.toThrow("destination");
  g.source.sha = "d".repeat(40);
  g.refuseDispatch();
  await expect(g.client.release(built.id, approved, "passkey", requester)).rejects.toThrow("422");
  expect(await g.client.receipts(built.id)).toEqual([]);
  const pending = await g.client.release(built.id, approved, "passkey", requester);
  expect(pending.status).toBe("unconfirmed");
  expect(g.operations.get(101)?.build.ref).toBe(built.ref);
  expect(g.operations.get(101)?.workflowSha).toBe(g.source.sha);
  await g.approve(101);
  const { receipt } = g.complete(101, "submitted");
  expect((await g.client.receipts(built.id))[0].status).toBe("submitted");
  expect((await g.client.release(built.id, approved, "passkey", requester)).id).toBe(pending.id);
  const released = { ...receipt, sequence: 2, issuedAt: Date.now(), status: "released" as const };
  await expect(g.client.acceptReceipt(pending.id, g.envelope({ ...released, revision: "74" }))).rejects.toThrow("revision");
  await expect(g.client.acceptReceipt(pending.id, g.envelope({ ...released, url: "https://not-allowed@store.example/" }))).rejects.toThrow("URL");
  await g.client.acceptReceipt(pending.id, g.envelope(released));
  await g.client.acceptReceipt(pending.id, g.envelope(released));
  expect((await g.client.receipts(built.id))[0].status).toBe("released");
  await expect(g.client.acceptReceipt(pending.id, g.envelope(receipt))).rejects.toThrow("Stale");
  await expect(g.client.acceptReceipt(pending.id, g.envelope({ ...released, sequence: 3, status: "rejected" }))).rejects.toThrow("Stale");
  await expect(g.client.expire(built.id)).rejects.toThrow("submitted");
  const store = [...g.artifacts.values()].find((a) => a.name.endsWith(".aab"))!;
  store.expired = true;
  const selected = await g.client.inspect(built.id);
  expect(selected.job).toMatchObject({ status: "expired", artifacts: [] });
  expect((await selected.receipts())[0].status).toBe("released");
  await expect(g.client.artifact(built.id, built.artifacts[0])).rejects.toThrow("expired");
  await expect(g.client.preview(built.id, request)).rejects.toThrow("expired");
  await expect(g.client.release(built.id, approved, "expired", requester)).rejects.toThrow("expired");
  store.workflow_run.repository_id += 1;
  await expect(g.client.inspect(built.id)).rejects.toThrow("provenance");
  g.artifacts.delete(store.id);
  expect((await g.client.inspect(built.id)).job).toMatchObject({ status: "unavailable", artifacts: [] });
  expect((await g.client.receipts(built.id))[0].status).toBe("released");
  expect(g.requests.filter((item) => item.path.endsWith("/dispatches"))).toHaveLength(3);
  expect(g.runs.size).toBe(2);
  expect(g.requests.every((item) => item.authorization === "Bearer installation-only")).toBe(true);
  expect(JSON.stringify(g.requests)).not.toContain("signingSecrets");
});

it('Reconcile an uncertain dispatch once and reject provenance drift (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async () => {
  const g = await github(); g.dropDispatch();
  await expect(g.client.start(g.input, "build", g.source, requester)).rejects.toThrow();
  const recovered = await g.client.start(g.input, "build", g.source, requester);
  expect(recovered.status).toBe("running");
  expect(g.requests.filter((item) => item.path.endsWith("/dispatches"))).toHaveLength(1);
  for (const [key, bad] of [["head_sha", "b".repeat(40)], ["workflow_id", 14], ["run_attempt", 2]] as const) {
    const run = g.runs.get(100)!; const previous = { ...run }; Object.assign(run, { [key]: bad });
    await expect(g.client.job(recovered.id)).rejects.toThrow("provenance"); Object.assign(run, previous);
  }
  const completed = g.complete(100);
  await expect(g.client.job(recovered.id)).rejects.toThrow("Missing native workflow authorization");
  const wrong = { ...completed.receipt, runId: 101 };
  await expect(verifyNativeGitHubReceipt(g.envelope(wrong), completed.receipt.operation, 100)).rejects.toThrow("approved");
  await expect(verifyNativeGitHubReceipt({ ...g.envelope(completed.receipt), signature: Buffer.alloc(64).toString("base64") }, completed.receipt.operation, 100)).rejects.toThrow("signature");
  g.changeBinding(); await expect(g.client.job(recovered.id)).rejects.toThrow("binding changed");
});

it('Reject missing protection, secrets, platform mismatch and unsigned success (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async () => {
  const g = await github();
  await expect(g.client.start({ ...g.input, signingSecrets: { ASC_PRIVATE_KEY: "do-not-send" } }, "secret", g.source, requester)).rejects.toThrow("never receives");
  await expect(g.client.start({ ...g.input, platform: "macos" }, "platform", g.source, requester)).rejects.toThrow("platform");
  const changed = await github(); changed.changeWorkflow();
  await expect(changed.client.start(changed.input, "build", changed.source, requester)).rejects.toThrow("Update the native workflow");
  expect(changed.requests.some(({ path }) => path.endsWith("/dispatches"))).toBe(false);
  g.unprotect(); await expect(g.client.start(g.input, "no-protection", g.source, requester)).rejects.toThrow("protected");
  expect(g.requests.filter((item) => item.path.endsWith("/dispatches"))).toHaveLength(0);
  const other = await github(); const job = await other.client.start(other.input, "build", other.source, requester);
  await other.approve(100);
  Object.assign(other.runs.get(100)!, { status: "completed", conclusion: "success" });
  await expect(other.client.job(job.id)).rejects.toThrow("signed native receipt");
  expect((await other.client.inspect(job.id)).job).toMatchObject({ status: "unavailable", artifacts: [] });
});

it('Read recent GitHub builds without reopening expired downloads (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async () => {
  const g = await github();
  const recent: string[] = [];
  for (let n = 0; n <= 10; n++) {
    const job = await g.client.start(g.input, "build-" + n, g.source, requester);
    recent.unshift(job.id);
  }
  await g.approve(109);
  const { content } = g.complete(109);
  const latest = await g.client.job(recent[1]);
  await g.client.cancel(recent[0]);
  await g.client.expire(recent[0]);
  const history = () => g.client.history(g.input.org, g.input.project, g.input.target);
  const jobs = await history();
  expect(jobs.map((j) => j.id)).toEqual(recent.slice(1));
  expect(jobs[0]).toMatchObject({ status: "succeeded", artifacts: [] });
  expect(jobs[1]).toMatchObject({ status: "unconfirmed", artifacts: [] });
  await expect(g.client.job(recent[0])).rejects.toThrow("expired");
  expect(Buffer.from(await g.client.artifact(latest.id, latest.artifacts[0]))).toEqual(content);
  expect(await g.client.history(g.input.org, g.input.project, "ios")).toEqual([]);
  expect(await g.client.history(g.input.org, "prj_other", g.input.target)).toEqual([]);
  g.environment("other");
  const other = await g.client.start(g.input, "changed-publisher", g.source, requester);
  expect((await history()).map((entry) => entry.id)).toEqual([other.id]);
  g.environment("native-publisher");
  expect((await history()).map((entry) => entry.id)).toEqual(recent.slice(1));
  g.changeBinding();
  expect(await history()).toEqual([]);
  await expect(g.client.inspect(latest.id)).rejects.toThrow("binding changed");
});

it('Stream verified packages and reject corrupted bytes (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async () => {
  const content = Buffer.alloc(200000, 9); const file = { name: "android.aab", size: content.length, sha256: hash(content), url: "" };
  const valid = await githubNativeArchive.stream(new Response(zip(file.name, content)), file);
  expect(Buffer.from(await new Response(valid.body).arrayBuffer())).toEqual(content);
  const corrupt = await githubNativeArchive.stream(new Response(zip(file.name, Buffer.alloc(content.length, 8))), file);
  await expect(new Response(corrupt.body).arrayBuffer()).rejects.toThrow("changed");
  await expect(githubNativeArchive.stream(new Response(zip("another.aab", content)), file)).rejects.toThrow("changed");
});

it('Persist one destination claim across concurrent approvals (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async () => {
  const g = await github(); const job = await g.client.start(g.input, "build", g.source, requester); await g.approve(100); g.complete(100);
  const built = await g.client.job(job.id); const file = built.artifacts[0];
  const approval = { name: file.name, sha256: file.sha256, track: "GooglePlay" as const, appId: g.input.appId, version: g.input.version, clientReference: g.input.clientReference };
  const outcomes = await Promise.allSettled([g.client.release(job.id, approval, "approval-a", requester), g.client.release(job.id, approval, "approval-b", requester)]);
  expect(outcomes.filter((row) => row.status === "fulfilled")).toHaveLength(1);
  expect(g.requests.filter((row) => row.path.endsWith("/dispatches"))).toHaveLength(2);
  expect(await g.ledger.releases(job.id)).toHaveLength(1);
  Object.assign(g.runs.get(101)!, { status: "completed", conclusion: "cancelled" });
  const [stopped] = await g.client.receipts(job.id);
  expect(stopped.status).toBe("rejected");
  expect((await g.ledger.read(stopped.id))?.aborted).toBe(true);
  const fresh = await g.client.release(job.id, approval, "replacement", requester);
  expect(fresh.id).not.toBe(stopped.id);
  await g.approve(102);
  Object.assign(g.runs.get(102)!, { status: "completed", conclusion: "cancelled" });
  expect((await g.client.receipts(job.id))[0].status).toBe("unconfirmed");
  await expect(g.client.release(job.id, approval, "unsafe-retry", requester)).rejects.toThrow("Submission already pending");
  expect(g.runs.size).toBe(3);
  const recovery = { operation: g.operations.get(102)!, runId: 102, attempt: 1 as const, sequence: 2,
    issuedAt: Date.now(), artifacts: [], status: "in_review" as const };
  await expect(g.client.acceptReceipt(fresh.id, g.envelope({ ...recovery, sequence: 1 }))).rejects.toThrow("unverified");
  await expect(g.client.acceptReceipt(stopped.id, g.envelope({ ...recovery, operation: g.operations.get(101)!, runId: 101 }))).rejects.toThrow("authorization");
  await g.client.acceptReceipt(fresh.id, g.envelope(recovery));
  expect((await g.client.receipts(job.id))[0].status).toBe("in_review");
});

it.each(["missing", "expired"])('Recover a successful store handoff when the receipt is %s (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async (loss) => {
  const g = await github();
  const job = await g.client.start(g.input, "build", g.source, requester);
  await g.approve(100);
  g.complete(100);
  const built = await g.client.job(job.id);
  const file = built.artifacts[0];
  const approval = { name: file.name, sha256: file.sha256, track: "GooglePlay" as const, appId: g.input.appId, version: g.input.version, clientReference: g.input.clientReference };
  const pending = await g.client.release(job.id, approval, "authorized", requester);
  await g.approve(101);
  const { receipt } = g.complete(101, "submitted");
  const uploaded = [...g.artifacts.values()].find((item) => item.workflow_run.id === 101)!;
  const status = { ...receipt, sequence: 2, status: "in_review" as const, issuedAt: Date.now() };
  if (loss === "expired") uploaded.expired = true;
  else g.artifacts.delete(uploaded.id);
  expect((await g.client.receipts(job.id))[0]).toMatchObject({ id: pending.id, status: "unconfirmed" });
  await expect(g.client.release(job.id, approval, "duplicate", requester)).rejects.toThrow("pending");
  await expect(g.client.acceptReceipt(pending.id, g.envelope(receipt))).rejects.toThrow("unverified");
  await g.client.acceptReceipt(pending.id, g.envelope(status));
  await g.client.acceptReceipt(pending.id, g.envelope(status));
  expect((await g.client.receipts(job.id))[0]).toMatchObject({ id: pending.id, status: "in_review" });
  expect(g.runs.size).toBe(2);
});

it.each([
  ["ios", "macos"], ["android", "linux"], ["macos", "macos"], ["windows", "windows"], ["linux", "linux"],
] as const)('Keep %s native artifacts on %s with zero billed seconds (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async (target, platform) => {
  const g = await github();
  const job = await g.client.start({ ...g.input, target, platform }, "all-platforms", g.source, requester);
  await g.approve(100);
  g.complete(100);
  const finished = await g.client.job(job.id);
  expect(finished).toMatchObject({ status: "succeeded", target, platform, billedSeconds: 0, secretReleased: false });
  expect(finished.artifacts).toHaveLength(2);
  if (target !== "linux") return;
  const file = finished.artifacts[0];
  const approval = { name: file.name, sha256: file.sha256, appId: g.input.appId, version: g.input.version, clientReference: g.input.clientReference };
  const candidate = await g.client.release(job.id, { ...approval, track: "SnapCandidate" }, "beta", requester);
  await g.approve(101);
  const { receipt } = g.complete(101, "submitted");
  await g.client.acceptReceipt(candidate.id, g.envelope({ ...receipt, issuedAt: Date.now(), sequence: 2, status: "released", revision: "74" }));
  const promotion = await g.client.release(job.id, { ...approval, track: "SnapStore" }, "stable", requester);
  await g.approve(102);
  Object.assign(g.runs.get(102)!, { status: "completed", conclusion: "success" });
  const update = { operation: g.operations.get(102)!, runId: 102, attempt: 1 as const, sequence: 2, issuedAt: Date.now(), status: "released" as const, artifacts: [] };
  await expect(g.client.acceptReceipt(promotion.id, g.envelope(update))).rejects.toThrow("revision");
  await expect(g.client.acceptReceipt(promotion.id, g.envelope({ ...update, revision: "75" }))).rejects.toThrow("revision");
  const confirmed = g.envelope({ ...update, revision: "74" });
  await Promise.all([g.client.acceptReceipt(promotion.id, confirmed), g.client.acceptReceipt(promotion.id, confirmed)]);
  g.runs.get(101)!.run_attempt = 2;
  expect((await g.client.receipts(job.id)).map((row) => [row.id, row.status, row.revision])).toEqual([
    [promotion.id, "released", "74"], [candidate.id, "released", "74"],
  ]);
});
