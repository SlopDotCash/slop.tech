import { execFile, execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, verify } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { snapshotHost } from "@repo/cli";
import { join } from "node:path";
import { promisify } from "node:util";
import { assert, expect, vi } from "vitest";
import { Schema } from "effect";

const BoatCommand = Schema.Struct({
  command: Schema.String,
  timeoutSeconds: Schema.Int.check(Schema.isGreaterThan(0)),
  env: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
const BoatCreate = Schema.Struct({
  name: Schema.NonEmptyString,
  labels: Schema.optionalKey(Schema.Struct({ slop: Schema.NonEmptyString })),
  noEnv: Schema.Literal(true),
  ttlSeconds: Schema.Int.check(Schema.isGreaterThan(0)),
});

export function packWorkspace(prepare: string, command: string) {
  const cwd = mkdtempSync(join(tmpdir(), "slop-pack-"));
  const env = { PATH: process.env.PATH, SLOP_DIST: "apps/app/dist/web" };
  const git = (...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  try {
    git("init", "--quiet");
    git("-c", "user.email=preview@example.invalid", "-c", "user.name=Preview", "commit", "--quiet", "--allow-empty", "-m", "Preview");
    const dist = join(cwd, env.SLOP_DIST);
    mkdirSync(join(dist, ".well-known/agent-skills/preview"), { recursive: true });
    writeFileSync(join(dist, ".well-known/agent-skills/preview/SKILL.md"), "Preview");
    mkdirSync(join(cwd, "vendor/eliza/packages/core/src"), { recursive: true });
    writeFileSync(join(cwd, "package.json"), JSON.stringify({
      private: true, scripts: { "eliza:gen": "printf '<h1>Preview</h1>' > apps/app/dist/web/index.html" },
    }));
    execFileSync("sh", ["-ec", prepare], { cwd, env });
    writeFileSync(join(dist, "first.png"), Buffer.alloc(5 * 1024 * 1024, 0xff));
    writeFileSync(join(dist, "second.png"), Buffer.alloc(4 * 1024 * 1024, 0x80));
    writeFileSync(join(dist, "_worker.js"), "private worker");
    writeFileSync(join(dist, "notify.js"), "private worker");
    execFileSync("sh", ["-ec", command], { cwd, env });
    return { sha: git("rev-parse", "HEAD"), artifact: readFileSync(join(cwd, "site.bin")) };
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
}

export const localFetch: typeof globalThis.fetch = (input, init) => globalThis.fetch(input, init);

export function githubApp() {
  return generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "pem" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
}

const snapshotSecret = "dedicated-local-snapshot-host-key-for-j13";
const snapshotOrigin = "https://project-snapshot.example";
const snapshotIdentity = { key: "", id: "verified-production-source" };

export const snapshotBindings = (org: string, project: string) => JSON.stringify({
  [org + "/" + project]: {
    origin: snapshotOrigin, secret: snapshotSecret,
    resources: [{ ...snapshotIdentity, sqlite: true, files: true, postgres: false, service: false }],
  },
});

async function openSnapshot(root: string, project: { readonly org: string; readonly project: string }) {
  const dir = realpathSync(root);
  const sqlite = join(dir, "sales.sqlite");
  const db = new DatabaseSync(sqlite);
  try {
    db.exec("CREATE TABLE orders(number INTEGER PRIMARY KEY, total INTEGER); INSERT INTO orders VALUES (7,1499)");
  } finally {
    db.close();
  }
  const files = join(dir, "store");
  mkdirSync(files);
  writeFileSync(join(files, "receipt.txt"), "order seven");
  const config = join(dir, "snapshot.json");
  writeFileSync(config, JSON.stringify({ ...project, resources: [{ ...snapshotIdentity, sqlite, files }] }), { mode: 0o600 });
  const server = await snapshotHost(config, snapshotSecret);
  await new Promise<void>((accept, reject) => server.once("error", reject).listen(0, "127.0.0.1", accept));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing snapshot endpoint");
  return { url: "http://127.0.0.1:" + address.port, close: () => new Promise<void>((accept, reject) => server.close((err) => err ? reject(err) : accept())) };
}

export function gitWorkspace(root: string, archivePath: string, repositoryCommand: string, tenant?: { readonly org: string; readonly project: string }) {
  const work = join(root, "project");
  const mirror = join(root, "mirror.git");
  const archive = (sandbox: string) => join(root, sandbox + ".tar.gz");
  const downloads = new Map<string, string>();
  const git = (...args: string[]) => execFileSync("git", ["-C", work, ...args], { encoding: "utf8" }).trim();
  mkdirSync(work);
  git("init", "-q", "-b", "main");
  git("config", "user.name", "Author");
  git("config", "user.email", "author@example.org");
  git("config", "commit.gpgsign", "false");
  function commit(file: string, value: string) {
    writeFileSync(join(work, file), value);
    git("add", file);
    git("commit", "-q", "-m", value);
    return git("rev-parse", "HEAD");
  }
  const base = commit("index.html", "first");
  const changed = commit("index.html", "coupon");
  git("branch", "draft");
  git("tag", "initial", base);
  const head = commit("timezone.txt", "UTC");
  git("init", "--bare", "-q", mirror);
  const run = async (env: Readonly<Record<string, string>>, sandbox = "local") => {
    const command = repositoryCommand.replace(archivePath, archive(sandbox));
    const host = tenant && env.SLOP_TASK.includes(snapshotOrigin) ? await openSnapshot(root, tenant) : undefined;
    try {
      const { stdout } = await promisify(execFile)("sh", ["-c", command], { cwd: root, encoding: "utf8", env: {
        PATH: process.env.PATH,
        TMPDIR: root,
        ...env,
        SLOP_TASK: host ? env.SLOP_TASK.replace(snapshotOrigin, host.url) : env.SLOP_TASK,
        SLOP_REPO_URL: work,
        GIT_CONFIG_COUNT: "1",
        GIT_CONFIG_KEY_0: "url." + mirror + ".insteadOf",
        GIT_CONFIG_VALUE_0: "https://github.com/tidewater/exit-app.git",
      } });
      return stdout;
    } finally {
      await host?.close();
    }
  };
  const recover = (selection: unknown, thread: string) =>
    run({ SLOP_BRANCH: "thread/" + thread, SLOP_TASK: JSON.stringify({ ...Schema.decodeUnknownSync(Schema.Record(Schema.String, Schema.String))(selection), kind: "recover" }) });
  return {
    base, head, changed, run, archivePath, repositoryCommand,
    download(sandbox: string) {
      const path = archive(sandbox);
      const bytes = readFileSync(path);
      downloads.set(createHash("sha256").update(bytes).digest("hex"), path);
      return bytes;
    },
    currentMain: () => git("rev-parse", "main"),
    moveMain: (sha: string) => git("branch", "-f", "main", sha),
    mirrorMain: () => git("-C", mirror, "rev-parse", "refs/heads/main"),
    mirrorExists: () => !!git("-C", mirror, "branch", "--list", "main"),
    renameDefault: (branch: string) => git("branch", "-m", branch),
    advanceDraft: () => git("branch", "-f", "draft", head),
    changeMirror: () => git("-C", mirror, "tag", "unrelated", head),
    repairMirror: () => git("-C", mirror, "tag", "-d", "unrelated"),
    mergeThread(branch: string) {
      git("checkout", "-q", "-b", branch, "main");
      const change = commit("feature.txt", branch);
      git("checkout", "-q", "--detach", "main");
      git("merge", "-q", "--no-ff", "-m", "Merged " + branch, change);
      const merged = git("rev-parse", "HEAD");
      git("push", "-q", mirror, branch, merged + ":refs/heads/main");
      return { change, merged };
    },
    diverge() {
      git("checkout", "-q", "main");
      const update = commit("local.txt", "independent");
      git("checkout", "-q", "--detach", "main");
      return update;
    },
    async verifyRecovery(undo: unknown, restore: unknown) {
      const first = await recover(undo, "undo");
      assert.equal(await recover(undo, "undo"), first);
      await recover(restore, "restore");
      assert.equal(git("show", "thread/undo:index.html"), "first");
      assert.equal(git("show", "thread/undo:timezone.txt"), "UTC");
      assert.equal(git("rev-parse", "thread/restore^{tree}"), git("rev-parse", base + "^{tree}"));
      assert.equal(git("rev-parse", "thread/restore^"), head);
      assert.equal(git("rev-parse", "main"), head);
    },
    verifySource(bytes: Uint8Array) {
      const manifest = execFileSync("tar", ["-xzOf", "-", "./manifest.json"], { input: bytes, encoding: "utf8" });
      const { resources } = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ resources: Schema.Record(Schema.String, Schema.String) })))(manifest);
      assert.equal(resources.databases, "excluded");
      assert.equal(resources.fileStore, "excluded");
      assert.isFalse(execFileSync("tar", ["-tzf", "-"], { input: bytes, encoding: "utf8" }).includes(".env.example"));
    },
    verifyDownload(bytes: Uint8Array, digest: string) {
      assert.equal(createHash("sha256").update(bytes).digest("hex"), digest);
      const out = join(root, "unpacked");
      mkdirSync(out);
      execFileSync("tar", ["-xzf", "-", "-C", out], { input: bytes });
      const bundle = join(out, "repo/history.bundle");
      const clone = join(root, "clone");
      git("clone", "-q", bundle, clone);
      assert.equal(git("-C", clone, "rev-parse", "origin/draft"), changed);
      assert.equal(git("-C", clone, "rev-parse", "initial"), base);
      assert.equal(git("-C", mirror, "rev-parse", "refs/heads/main"), head);
      assert.equal(readFileSync(join(out, "source/index.html"), "utf8"), "first");
      assert.equal(readFileSync(join(out, ".env.example"), "utf8"), "");
      const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
        commit: Schema.String, files: Schema.Array(Schema.Struct({ path: Schema.String, size: Schema.Int, sha256: Schema.String })),
      })))(readFileSync(join(out, "manifest.json"), "utf8"));
      assert.equal(manifest.commit, base);
      for (const file of manifest.files) {
        const data = readFileSync(join(out, file.path));
        assert.equal(data.length, file.size);
        assert.equal(createHash("sha256").update(data).digest("hex"), file.sha256);
      }
      const restored = new DatabaseSync(":memory:");
      try {
        restored.exec(readFileSync(join(out, "data/0/sqlite.sql"), "utf8"));
        assert.equal(restored.prepare("SELECT total FROM orders WHERE number = 7").get()?.total, 1499);
      } finally {
        restored.close();
      }
      assert.equal(readFileSync(join(out, "data/0/files/receipt.txt"), "utf8"), "order seven");
      assert.isFalse(execFileSync("tar", ["-xzOf", "-"], { input: bytes }).includes(snapshotSecret));
      const file = downloads.get(digest);
      if (!file) throw new Error("The archive was never downloaded");
      writeFileSync(file, "tampered");
    },
    async conflict(undo: unknown) {
      const next = commit("index.html", "conflicting work");
      await expect(recover(undo, "stale")).rejects.toMatchObject({ code: 1 });
      assert.equal(git("branch", "--list", "thread/stale"), "");
      return next;
    },
  };
}

export function stubBoatRevision(
  sha: string,
  repository?: {
    readonly accountId: string;
    readonly name: string;
    readonly workspace?: ReturnType<typeof gitWorkspace>;
    readonly publicKey?: string;
  },
  duringFirstCheck?: (commandsSent: number) => Promise<void>,
) {
  const commands: Array<typeof BoatCommand.Type> = [];
  const tokens: unknown[] = [];
  const observations: {
    commands: Array<typeof BoatCommand.Type>;
    sha: string;
    artifact?: Uint8Array<ArrayBuffer>;
    disposed: number;
    created: number;
    tokens: unknown[];
    failNextCommand: boolean;
    typeError?: string;
    failure?: "network" | "transport" | "timeout" | "invalidReport" | "source";
    moveDraft?: boolean;
    dropMirrorConfirmation: boolean;
    mirrorAttempts: number;
    duringMirrorLookup?: () => Promise<void>;
    afterMergeVerification?: () => Promise<void>;
    duringWriteToken?: () => Promise<void>;
    beforeMergePush?: () => void;
    statuses: Array<{ sha: string; state: string }>;
  } = { commands, sha, disposed: 0, created: 0, tokens, failNextCommand: false, dropMirrorConfirmation: false, mirrorAttempts: 0, statuses: [] };
  const sandboxes = new Map<string, { readonly settings: typeof BoatCreate.Type; remainingSeconds: number }>();
  let onCheck = duringFirstCheck;
  const upstreamFetch = globalThis.fetch;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const { hostname, pathname: path } = new URL(request.url);
    if (repository !== undefined && hostname === `${repository.accountId}.artifacts.cloudflare.net` && path.endsWith("/info/refs")) {
      const line = `${observations.sha} refs/heads/main\n`;
      return new Response(`${(line.length + 4).toString(16).padStart(4, "0")}${line}0000`);
    }
    if (hostname === "api.cloudflare.com" && repository !== undefined && path.includes("/artifacts/")) {
      if (path.endsWith("/tokens")) {
        const input = await request.json();
        tokens.push(input);
        const { scope } = Schema.decodeUnknownSync(Schema.Struct({ scope: Schema.Literals(["read", "write"]) }))(input);
        if (scope === "write") {
          const during = observations.duringWriteToken;
          observations.duringWriteToken = undefined;
          await during?.();
        }
        return Response.json({
          success: true,
          result: {
            id: "test-token",
            plaintext: "scoped-" + scope + "-token",
            scope,
            expires_at: new Date(Date.now() + 120_000).toISOString(),
          },
        });
      }
      return Response.json({
        success: true,
        result: {
          id: "test-repository",
          name: repository.name,
          remote: `https://${repository.accountId}.artifacts.cloudflare.net/${repository.name}`,
          default_branch: "main",
        },
      });
    }
    if (repository?.workspace && hostname === "api.github.com") {
      if (path === "/app/installations/1/access_tokens" && repository.publicKey) {
        const [header, payload, signature] = (request.headers.get("authorization") ?? "").slice("Bearer ".length).split(".");
        assert.isTrue(verify("RSA-SHA256", Buffer.from(header + "." + payload), repository.publicKey, Buffer.from(signature ?? "", "base64url")));
        const scope = Schema.decodeUnknownSync(Schema.Struct({
          repositories: Schema.optional(Schema.Array(Schema.String)),
          permissions: Schema.optional(Schema.Record(Schema.String, Schema.String)),
        }))(await request.json());
        if (scope.permissions?.contents === "read") {
          assert.deepEqual(scope.permissions, { contents: "read" });
          return Response.json({ token: "github_read" });
        }
        return Response.json({ token: scope.repositories ? "github_repo" : "github_project" });
      }
      if (request.headers.get("authorization") === "Bearer github_read") {
        assert.equal(request.method, "GET");
        assert.equal(path, "/repos/tidewater/exit-app");
        return Response.json({ full_name: path.slice("/repos/".length), private: true });
      }
      if (request.headers.get("authorization") === "Bearer github_repo") {
        if (path === "/repos/tidewater/exit-app/branches") {
          const during = observations.duringMirrorLookup;
          observations.duringMirrorLookup = undefined;
          await during?.();
          return Response.json(repository.workspace.mirrorExists() ? [{ name: "main" }] : []);
        }
        const status = /^\/repos\/tidewater\/exit-app\/statuses\/([a-f0-9]{40})$/.exec(path);
        if (status && request.method === "POST") {
          const body = Schema.decodeUnknownSync(Schema.Struct({ context: Schema.Literal("VibeCloud"), state: Schema.String }))(await request.json());
          observations.statuses.push({ sha: status[1], state: body.state });
          return Response.json(body, { status: 201 });
        }
        assert.equal(path, "/repos/tidewater/exit-app");
        return Response.json({ full_name: "tidewater/exit-app", private: true });
      }
      assert.equal(request.headers.get("authorization"), "Bearer github_project");
      if (path.endsWith("/branches")) {
        const hasHistory = path.includes("/busy/") || (path.includes("/exit-app/") && repository.workspace.mirrorExists());
        return Response.json(hasHistory ? [{ name: "main" }] : []);
      }
      return Response.json({ full_name: path.slice("/repos/".length), private: true });
    }
    if (hostname !== "boat.example") return upstreamFetch(input, init);
    const id = /\/sandboxes\/([^/]+)/.exec(path)?.[1];
    const box = id && sandboxes.get(id);
    if (id && !box) return Response.json({ error: "not_found" }, { status: 404 });
    if (path.endsWith("/files/download-url")) {
      const file = Schema.decodeUnknownSync(Schema.Struct({ path: Schema.String }))(await request.json());
      const archive = file.path === repository?.workspace?.archivePath;
      if (!archive) assert.equal(file.path, "/tmp/slop-dist.bin");
      return Response.json({ url: archive ? `https://boat.example/sandboxes/${id}/archive` : "https://boat.example/download", method: "GET", path: file.path });
    }
    if (id && path.endsWith("/archive") && repository?.workspace) return new Response(repository.workspace.download(id));
    if (path === "/download") {
      if (observations.artifact) return new Response(observations.artifact);
      const html = Buffer.from("<h1>Built source</h1>");
      const index = Buffer.from(JSON.stringify({ sha: observations.sha, files: [{ path: "/index.html", size: html.length }] }));
      const length = Buffer.alloc(4);
      length.writeUInt32BE(index.length);
      return new Response(Buffer.concat([length, index, html]));
    }
    if (box && path.endsWith("/commands")) {
      const command = Schema.decodeUnknownSync(BoatCommand)(await request.json());
      commands.push(command);
      if (repository?.workspace && command.env?.SLOP_TASK) {
        assert.isTrue(command.command.endsWith(repository.workspace.repositoryCommand));
        const task = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ kind: Schema.String })))(command.env.SLOP_TASK);
        assert.equal(command.env.SLOP_REPO_AUTH, task.kind === "reconcile" ? "scoped-write-token" : "scoped-read-token");
        if (task.kind === "verifyMerge") assert.equal(atob(command.env.SLOP_MIRROR_AUTH), "x-access-token:github_read");
        else if (task.kind === "reconcile") assert.isUndefined(command.env.SLOP_MIRROR_AUTH);
        else if (command.env.SLOP_MIRROR_AUTH) assert.equal(atob(command.env.SLOP_MIRROR_AUTH), "x-access-token:github_repo");
        try {
          if (task.kind === "reconcile") {
            const before = observations.beforeMergePush;
            observations.beforeMergePush = undefined;
            before?.();
          }
          if (task.kind === "sync") {
            observations.mirrorAttempts += 1;
            if (observations.moveDraft) {
              observations.moveDraft = false;
              repository.workspace.advanceDraft();
            }
          }
          const stdout = await repository.workspace.run(command.env, id);
          if (task.kind === "verifyMerge") {
            const after = observations.afterMergeVerification;
            observations.afterMergeVerification = undefined;
            await after?.();
          }
          if (task.kind === "sync" && observations.dropMirrorConfirmation) {
            observations.dropMirrorConfirmation = false;
            return Response.json({ success: false, exitCode: 1, stdout: "" });
          }
          return Response.json({ success: true, exitCode: 0, stdout });
        } catch (error) {
          if (!(error instanceof Error && "stdout" in error && error.stdout)) throw error;
          return Response.json({ success: false, exitCode: 1, stdout: error.stdout });
        }
      }
      box.remainingSeconds -= command.timeoutSeconds;
      if (observations.failNextCommand || box.remainingSeconds <= 0) {
        observations.failNextCommand = false;
        return Response.json({ success: false, exitCode: 1, timedOut: box.remainingSeconds <= 0 });
      }
      if (command.command.includes("check --frozen --json --timings")) {
        const during = onCheck;
        onCheck = undefined;
        await during?.(commands.length);
        const ok = observations.typeError === undefined;
        const results = ["model", "always", "sometimes", "replay", "types", "proof", "tests", "explore"]
          .map((stage) => stage === "types" && !ok ? { stage, ok, summary: observations.typeError } : { stage, ok: true });
        const stderr = ["generation", "simulation", "types", "proof", "tests", "explore"]
          .map((phase) => `  ${phase} 0.05s`).join("\n");
        if (observations.failure === "invalidReport") {
          return Response.json({ success: false, exitCode: 1, stdout: JSON.stringify({ ok: false, results }), stderr: stderr + "\nTS2307" });
        }
        return Response.json({ success: ok, exitCode: ok ? 0 : 1, stdout: JSON.stringify({ ok, results }), stderr });
      }
      if (command.command.includes("SLOP_PACK") && observations.failure) {
        if (observations.failure === "transport") return Response.json({ error: "refused" }, { status: 403 });
        return Response.json({
          success: false, exitCode: 1, timedOut: observations.failure === "timeout", egressBlocked: observations.failure === "network",
        });
      }
      return Response.json({ success: true, exitCode: 0 });
    }
    if (id && request.method === "DELETE") {
      sandboxes.delete(id);
      observations.disposed += 1;
      return Response.json({ ok: true }, { status: 202 });
    }
    if (box && request.method === "GET") return Response.json({ sandbox: { id, ...box.settings, state: "ready" } });
    const create = Schema.decodeUnknownSync(BoatCreate)(await request.json());
    assert.strictEqual(create.noEnv, true);
    observations.created += 1;
    const sandboxId = `bx_fixture_${observations.created}`;
    sandboxes.set(sandboxId, { settings: create, remainingSeconds: create.ttlSeconds });
    return Response.json({ sandbox: { id: sandboxId, ...create, state: "ready" } });
  });
  return { observations, restore: () => fetch.mockRestore() };
}
