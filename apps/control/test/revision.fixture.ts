import { execFile, execFileSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign, verify } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { snapshotHost } from "@repo/cli";
import { nativeWorkflow } from "@vc/builds";
import { checksWorkflow } from "@vc/checks";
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
        GIT_CONFIG_VALUE_0: (env.SLOP_GITHUB_URL ?? "https://github.com") + "/tidewater/exit-app.git",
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
    mirrorRefs: () => git("-C", mirror, "for-each-ref", "--format=%(objectname) %(refname)", "refs/heads", "refs/tags"),
    sourceRefs: () => git("for-each-ref", "--format=%(objectname) %(refname)", "refs/heads", "refs/tags"),
    addMirrorRefs: () => {
      git("-C", mirror, "branch", "github-only", "main");
      git("-C", mirror, "tag", "github-release", "main");
    },
    resetMirror: () => {
      for (const ref of git("-C", mirror, "for-each-ref", "--format=%(refname)").split("\n").filter(Boolean)) git("-C", mirror, "update-ref", "-d", ref);
    },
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
    sandboxState?: "provisioning" | "idle" | "running";
    typeError?: string;
    failure?: "network" | "transport" | "timeout" | "invalidReport" | "source";
    moveDraft?: boolean;
    dropMirrorConfirmation: boolean;
    mirrorAttempts: number;
    duringCheck?: (commandsSent: number) => Promise<void>;
    duringMirrorLookup?: () => Promise<void>;
    afterMergeVerification?: () => Promise<void>;
    duringWriteToken?: () => Promise<void>;
    beforeMergePush?: () => void;
    oauthExchanges: number;
    githubAdmin: boolean;
    changedWorkflow?: string;
    githubInstallation: number;
    githubExists: boolean;
    githubRepositoryId: number;
    githubDefaultBranch: string;
    githubCreates: number;
    statuses: Array<{ sha: string; state: string }>;
  } = { commands, sha, disposed: 0, created: 0, tokens, failNextCommand: false, dropMirrorConfirmation: false, mirrorAttempts: 0, oauthExchanges: 0, githubAdmin: true, githubInstallation: 1, githubExists: true, githubRepositoryId: 42, githubDefaultBranch: "main", githubCreates: 0, statuses: [] };
  const sandboxes = new Map<string, { readonly settings: typeof BoatCreate.Type; remainingSeconds: number }>();
  const upstreamFetch = globalThis.fetch;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const { hostname, pathname } = new URL(request.url);
    const emulator = hostname === "127.0.0.1" && pathname.startsWith("/github/");
    const path = emulator ? pathname.slice("/github".length) : pathname;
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
    if (repository?.workspace && (hostname === "github.com" || emulator) && path === "/login/oauth/access_token") {
      observations.oauthExchanges += 1;
      return Response.json({ access_token: "github_user", token_type: "bearer" });
    }
    if (repository?.workspace && (hostname === "api.github.com" || emulator)) {
      const installation = { id: observations.githubInstallation, app_id: 123, account: { login: "tidewater", type: "Organization" }, repository_selection: "all", suspended_at: null };
      const repo = { id: observations.githubRepositoryId, full_name: "tidewater/exit-app", private: true, default_branch: observations.githubDefaultBranch, permissions: { admin: observations.githubAdmin } };
      if (path === "/app") return Response.json({ slug: "slop-test" });
      if (path.startsWith("/user/installations?" ) || path === "/user/installations") return Response.json({ installations: [installation] });
      if (path.endsWith("/installation")) return Response.json(installation);
      if (path === "/orgs/tidewater/repos" && request.method === "POST") {
        assert.deepEqual(await request.json(), { name: "exit-app", private: true, auto_init: false });
        observations.githubExists = true;
        observations.githubCreates += 1;
        return Response.json(repo, { status: 201 });
      }
      if (path === "/repos/tidewater/exit-app" && !observations.githubExists) return Response.json({ message: "Not Found" }, { status: 404 });
      if (request.headers.get("authorization") === "Bearer github_user") {
        const name = path.split("/")[3];
        const other = ["busy", "tagged", "unreadable"].indexOf(name);
        if (path.endsWith("/branches")) return Response.json(name === "busy" || (name === "exit-app" && repository.workspace.mirrorExists()) ? [{ name: "main" }] : []);
        if (path.endsWith("/tags")) {
          if (name === "unreadable") return Response.json({}, { status: 403 });
          return Response.json(name === "tagged" ? [{ name: "v1" }] : []);
        }
        if (other !== -1) return Response.json({ ...repo, full_name: "tidewater/" + name, id: 100 + other });
        return Response.json(repo);
      }
      if (request.headers.get("authorization") === "Bearer github_setup") {
        assert.equal(request.method, "PATCH");
        assert.deepEqual(await request.json(), { default_branch: "main" });
        observations.githubDefaultBranch = "main";
        return Response.json({ ...repo, default_branch: "main" });
      }
      if (path === "/app/installations/1/access_tokens" && repository.publicKey) {
        const [header, payload, signature] = (request.headers.get("authorization") ?? "").slice("Bearer ".length).split(".");
        assert.isTrue(verify("RSA-SHA256", Buffer.from(header + "." + payload), repository.publicKey, Buffer.from(signature ?? "", "base64url")));
        const scope = Schema.decodeUnknownSync(Schema.Struct({
          repositories: Schema.optional(Schema.Array(Schema.String)),
          repository_ids: Schema.optional(Schema.Array(Schema.Int)),
          permissions: Schema.optional(Schema.Record(Schema.String, Schema.String)),
        }))(await request.json());
        if (scope.permissions?.actions === "write") {
          assert.deepEqual(scope.repository_ids, [42]);
          assert.deepEqual(scope.permissions, { actions: "write", contents: "read" });
          return Response.json({ token: "github_actions", expires_at: new Date(Date.now() + 3600_000).toISOString() });
        }
        if (scope.permissions?.contents === "read") {
          assert.deepEqual(scope.repository_ids, [observations.githubRepositoryId]);
          assert.deepEqual(scope.permissions, scope.permissions.checks ? { contents: "read", checks: "write", statuses: "write" } : scope.permissions.actions ? { contents: "read", actions: "write" } : { contents: "read" });
          return Response.json({ token: "github_read", expires_at: new Date(Date.now() + 3600_000).toISOString() });
        }
        assert.deepEqual(scope.repository_ids, [observations.githubRepositoryId]);
        assert.deepEqual(scope.permissions, scope.permissions?.administration ? { administration: "write", contents: "write" } : { contents: "write", workflows: "write", statuses: "write", pull_requests: "write" });
        return Response.json({ token: scope.permissions?.administration ? "github_setup" : "github_repo", expires_at: new Date(Date.now() + 3600_000).toISOString() });
      }
      if (request.headers.get("authorization") === "Bearer github_actions") {
        assert.equal(request.method, "GET");
        if (path === "/repos/tidewater/exit-app/git/ref/heads/main") return Response.json({ object: { sha: repository.workspace.mirrorMain() } });
        const file = /^\/repos\/tidewater\/exit-app\/contents\/\.github\/workflows\/(slop-checks|slop-native)\.yml$/.exec(path);
        if (file) {
          assert.equal(new URL(request.url).searchParams.get("ref"), repository.workspace.mirrorMain());
          const yaml = file[1] === observations.changedWorkflow ? "name: unexpected\n" : file[1] === "slop-checks" ? checksWorkflow : nativeWorkflow;
          return Response.json({ type: "file", encoding: "base64", content: Buffer.from(yaml).toString("base64") });
        }
        if (path === "/repos/tidewater/exit-app/environments/ship") return Response.json({ protection_rules: [{ type: "required_reviewers" }] });
        if (path === "/repos/tidewater/exit-app/environments/unprotected") return Response.json({ protection_rules: [] });
        const workflow = /^\/repos\/tidewater\/exit-app\/actions\/workflows\/(slop-checks|slop-native)\.yml$/.exec(path);
        if (!workflow) return Response.json({}, { status: 404 });
        return Response.json({ id: workflow[1] === "slop-checks" ? 332 : 333, path: ".github/workflows/" + workflow[1] + ".yml", state: "active" });
      }
      if (request.headers.get("authorization") === "Bearer github_read") {
        assert.equal(request.method, "GET");
        if (path === "/repos/tidewater/exit-app/branches") {
          const during = observations.duringMirrorLookup;
          observations.duringMirrorLookup = undefined;
          await during?.();
          return Response.json(repository.workspace.mirrorExists() ? [{ name: "main" }] : []);
        }
        if (path === "/repos/tidewater/exit-app/git/ref/heads/main") return Response.json({ object: { sha: repository.workspace.mirrorMain() } });
        assert.equal(path, "/repos/tidewater/exit-app");
        return Response.json({ ...repo, full_name: path.slice("/repos/".length) });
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
        return Response.json(repo);
      }
      assert.equal(request.headers.get("authorization"), "Bearer github_project");
      if (path.endsWith("/branches")) {
        const hasHistory = path.includes("/busy/") || (path.includes("/exit-app/") && repository.workspace.mirrorExists());
        return Response.json(hasHistory ? [{ name: "main" }] : []);
      }
      return Response.json({ ...repo, full_name: path.slice("/repos/".length) });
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
        assert.equal(command.env.SLOP_REPO_AUTH, (task.kind === "reconcile" || task.kind === "initialize") ? "scoped-write-token" : "scoped-read-token");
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
        const during = observations.duringCheck;
        observations.duringCheck = undefined;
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
    if (box && request.method === "GET") return Response.json({ sandbox: { id, ...box.settings, state: "idle" } });
    const create = Schema.decodeUnknownSync(BoatCreate)(await request.json());
    assert.strictEqual(create.noEnv, true);
    observations.created += 1;
    const sandboxId = `bx_fixture_${observations.created}`;
    sandboxes.set(sandboxId, { settings: create, remainingSeconds: create.ttlSeconds });
    return Response.json({ sandbox: { id: sandboxId, ...create, state: observations.sandboxState ?? "ready" } });
  });
  return { observations, restore: () => fetch.mockRestore() };
}

export async function checksInstallation(endpoints: { readonly github: string; readonly clock: string }, workflow: string) {
  const apiUrl = endpoints.github;
  const root = apiUrl.replace(/\/github$/, "");
  const fixture = async (path: string, body?: unknown, authorization?: string) => {
    const response = await fetch(path, {
      method: body ? "POST" : "GET",
      headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error("GitHub fixture returned " + response.status + " on " + path + " " + await response.text());
    return response.json();
  };
  const control = (path: string, body: unknown) => fixture(root + "/__control/github/" + path, body);
  const { privateKey, publicKey } = githubApp();
  const repo = "tidewater/ship";
  await control("app", {
    id: 1555, public_key: publicKey,
    installations: [{
      id: 7666, account: "tidewater", repository_selection: "selected", repositories: [repo],
      permissions: { contents: "write", metadata: "read", actions: "write", workflows: "write" },
    }],
  });
  const { repository } = Schema.decodeUnknownSync(Schema.Struct({
    repository: Schema.Struct({ id: Schema.Int, clone_url: Schema.String }),
  }))(await control("repo", { owner: "tidewater", name: "ship", private: true }));
  const { now } = Schema.decodeUnknownSync(Schema.Struct({ now: Schema.Number }))(await fixture(endpoints.clock + "/now"));
  const issued = Math.floor(now / 1000);
  const part = (data: unknown) => Buffer.from(JSON.stringify(data)).toString("base64url");
  const payload = part({ alg: "RS256", typ: "JWT" }) + "." + part({ iss: 1555, iat: issued - 30, exp: issued + 300 });
  const assertion = payload + "." + sign("RSA-SHA256", Buffer.from(payload), privateKey).toString("base64url");
  const { token } = Schema.decodeUnknownSync(Schema.Struct({ token: Schema.NonEmptyString }))(
    await fixture(apiUrl + "/app/installations/7666/access_tokens", {}, "Bearer " + assertion),
  );
  const cwd = mkdtempSync(join(tmpdir(), "slop-actions-"));
  const git = async (...args: string[]) => (await promisify(execFile)("git", args, {
    cwd, env: { PATH: process.env.PATH, GIT_TERMINAL_PROMPT: "0" },
  })).stdout.trim();
  const path = ".github/workflows/slop-checks.yml";
  const inputs = ["sha", "request", "branch"];
  try {
    await git("init", "-q", "-b", "main");
    await git("config", "user.name", "Actions");
    await git("config", "user.email", "ci@example.invalid");
    mkdirSync(join(cwd, ".github/workflows"), { recursive: true });
    writeFileSync(join(cwd, path), workflow);
    await git("add", path);
    await git("commit", "-qm", "Install workflow");
    const main = await git("rev-parse", "HEAD");
    await git("switch", "-c", "thread/one");
    writeFileSync(join(cwd, path), "name: Untrusted branch\n");
    await git("commit", "-qam", "Change thread workflow");
    const branch = await git("rev-parse", "HEAD");
    await git("branch", "thread/two");
    await git("branch", "thread/three");
    const basic = Buffer.from("x-access-token:" + token).toString("base64");
    await git("-c", "http.extraHeader=Authorization: Basic " + basic, "push", "--all", repository.clone_url);
    const { id } = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.Int }))(
      await control("workflow", { owner: "tidewater", repo: "ship", path, inputs, required: inputs }),
    );
    return {
      main, branch, token, apiUrl, control,
      meta: { githubRepo: repo, githubCI: true, mirrorAuthority: { epoch: "one" }, installationId: "7666", repositoryId: repository.id, workflowId: id },
      runs: async () => Schema.decodeUnknownSync(Schema.Struct({
        workflow_runs: Schema.Array(Schema.Struct({ id: Schema.Int, display_title: Schema.String, head_sha: Schema.String })),
      }))(await fixture(apiUrl + "/repos/" + repo + "/actions/runs", undefined, "Bearer " + token)).workflow_runs,
      archive: (receipt: unknown, manifest?: Uint8Array) => Buffer.concat([
        Buffer.from(JSON.stringify(receipt) + "\n"), manifest ?? new Uint8Array(),
      ]).toString("base64"),
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}
