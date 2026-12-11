// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/containers/index.md, "Story: Start working in seconds"
import { spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { ids } from "@vc/kit";
import { afterEach, describe, expect, it } from "vitest";
import { DEFAULT_CONTROL_URL, runGit, runInContainer, runVibecloudCli, saveSession, sessionFilePath } from "../src/index.ts";

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `vc-cli-${prefix}-`));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir !== undefined) fs.rmSync(dir, { recursive: true, force: true });
  }
});

interface CliCapture {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

async function execCli(
  argv: readonly string[],
  options: {
    readonly cwd: string;
    readonly configDir?: string;
    readonly stdin?: string;
    readonly env?: Readonly<Record<string, string | undefined>>;
    readonly nowImpl?: () => number;
    readonly sleepImpl?: (ms: number) => Promise<void>;
    readonly isActiveImpl?: (beat: number) => boolean | Promise<boolean>;
  },
): Promise<CliCapture> {
  let stdout = "";
  let stderr = "";
  const code = await runVibecloudCli({
    argv,
    cwd: options.cwd,
    configDir: options.configDir,
    stdin: options.stdin,
    env: options.env ?? {},
    nowImpl: options.nowImpl,
    sleepImpl: options.sleepImpl,
    isActiveImpl: options.isActiveImpl,
    io: {
      writeOut: (chunk) => {
        stdout += chunk;
      },
      writeErr: (chunk) => {
        stderr += chunk;
      },
    },
  });
  return { code, stdout, stderr };
}

interface TestServer {
  readonly url: string;
  readonly host: string;
  readonly close: () => Promise<void>;
}

function startHttpServer(
  handler: (req: http.IncomingMessage, res: http.ServerResponse, body: Buffer) => unknown,
): Promise<TestServer> {
  const server = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      void Promise.resolve(handler(req, res, Buffer.concat(chunks))).catch((err: unknown) => {
        res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: String(err) }));
      });
    });
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      const port = typeof addr === "object" && addr !== null ? addr.port : 0;
      resolve({
        url: `http://127.0.0.1:${port}`,
        host: `127.0.0.1:${port}`,
        close: () => new Promise((done) => server.close(() => done())),
      });
    });
  });
}

function runGitHttpBackend(
  gitRoot: string,
  pathInfo: string,
  queryString: string,
  req: http.IncomingMessage,
  body: Buffer,
): Promise<{ readonly status: number; readonly headers: Record<string, string>; readonly body: Buffer }> {
  return new Promise((resolve) => {
    const child = spawn("git", ["http-backend"], {
      env: {
        ...process.env,
        GIT_PROJECT_ROOT: gitRoot,
        GIT_HTTP_EXPORT_ALL: "1",
        PATH_INFO: pathInfo,
        QUERY_STRING: queryString,
        REQUEST_METHOD: req.method ?? "GET",
        CONTENT_TYPE: String(req.headers["content-type"] ?? ""),
        CONTENT_LENGTH: String(body.byteLength),
        REMOTE_USER: "slop",
      },
      stdio: ["pipe", "pipe", "pipe"],
    });
    const out: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.on("close", () => {
      const full = Buffer.concat(out);
      const crlf = full.indexOf("\r\n\r\n");
      const lf = full.indexOf("\n\n");
      const splitAt = crlf >= 0 ? crlf : lf;
      const sepLen = crlf >= 0 ? 4 : 2;
      const headText = splitAt < 0 ? "" : full.subarray(0, splitAt).toString("utf8");
      const payload = splitAt < 0 ? full : full.subarray(splitAt + sepLen);
      const headers: Record<string, string> = {};
      let status = 200;
      for (const line of headText.split(/\r?\n/)) {
        const colon = line.indexOf(":");
        if (colon < 0) continue;
        const k = line.slice(0, colon).trim().toLowerCase();
        const v = line.slice(colon + 1).trim();
        if (k === "status") status = Number(v.split(" ")[0]) || 200;
        else headers[k] = v;
      }
      resolve({ status, headers, body: payload });
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(body);
  });
}

async function initTempGitRepo(dir: string, branch = "main"): Promise<string> {
  await runGit(["init", "-b", branch], dir);
  await runGit(["config", "user.email", "ada@slop.test"], dir);
  await runGit(["config", "user.name", "Ada Lovelace"], dir);
  fs.writeFileSync(path.join(dir, "README.md"), "# Recipe Box\n", "utf8");
  await runGit(["add", "README.md"], dir);
  await runGit(["commit", "-m", "initial commit"], dir);
  const sha = await runGit(["rev-parse", "HEAD"], dir);
  return sha.stdout.trim();
}

describe(`slop.tech user CLI (spec/handoff/index.md, "Story: Connect the agent I already use")`, () => {
  it(`connect configures all 5 agents idempotently, preserves user files, and respects --dry-run (spec/handoff/index.md, "Story: Connect the agent I already use")`, async () => {
    const dir = makeTempDir("connect");
    fs.writeFileSync(path.join(dir, "AGENTS.md"), "# My Team Notes\n\nKeep this untouched.\n", "utf8");
    fs.writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { existing: { type: "http", url: "https://other.test/mcp" } } }, null, 2), "utf8");
    fs.mkdirSync(path.join(dir, ".codex"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".codex", "config.toml"), "model = \"gpt-5.4\"\n", "utf8");

    const dry = await execCli(["connect", "--all", "--dir", dir, "--url", "https://control.slop.test", "--dry-run", "--json"], { cwd: dir });
    expect(dry.code).toBe(0);
    const dryJson = JSON.parse(dry.stdout) as { readonly dryRun: boolean; readonly files: readonly { readonly changed: boolean }[] };
    expect(dryJson.dryRun).toBe(true);
    expect(dryJson.files.every((f) => f.changed)).toBe(true);
    expect(fs.existsSync(path.join(dir, ".agents", "skills", "slop", "SKILL.md"))).toBe(false);

    const first = await execCli(["connect", "--all", "--dir", dir, "--url", "https://control.slop.test", "--json"], { cwd: dir });
    expect(first.code).toBe(0);

    const claudeMcp = JSON.parse(fs.readFileSync(path.join(dir, ".mcp.json"), "utf8")) as { mcpServers: Record<string, { url: string }> };
    expect(claudeMcp.mcpServers.existing?.url).toBe("https://other.test/mcp");
    expect(claudeMcp.mcpServers.slop?.url).toBe("https://control.slop.test/mcp");

    const codexToml = fs.readFileSync(path.join(dir, ".codex", "config.toml"), "utf8");
    expect(codexToml).toContain("model = \"gpt-5.4\"");
    expect(codexToml).toContain("[mcp_servers.slop]");
    expect(codexToml).toContain("https://control.slop.test/mcp");

    for (const rel of [".antigravity/mcp.json", ".grok/mcp.json", ".muse/mcp.json"]) {
      const parsed = JSON.parse(fs.readFileSync(path.join(dir, rel), "utf8")) as { mcpServers: Record<string, { url: string }> };
      expect(parsed.mcpServers.slop?.url).toBe("https://control.slop.test/mcp");
    }

    const skill = fs.readFileSync(path.join(dir, ".agents", "skills", "slop", "SKILL.md"), "utf8");
    expect(skill).toContain("name: slop");
    expect(skill).toContain("https://control.slop.test/mcp");

    const agentsMd = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
    expect(agentsMd).toContain("# My Team Notes\n\nKeep this untouched.");
    expect(agentsMd).toContain("<!-- >>> slop.tech >>> -->");
    expect(agentsMd).toContain("https://control.slop.test/mcp");

    const second = await execCli(["connect", "--all", "--dir", dir, "--url", "https://control.slop.test", "--json"], { cwd: dir });
    expect(second.code).toBe(0);
    const secondJson = JSON.parse(second.stdout) as { readonly files: readonly { readonly changed: boolean }[] };
    expect(secondJson.files.every((f) => !f.changed)).toBe(true);
    expect(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8")).toBe(agentsMd);

    const updated = await execCli(["connect", "codex", "--dir", dir, "--url", "https://next.slop.test"], { cwd: dir });
    expect(updated.code).toBe(0);
    const updatedAgents = fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8");
    expect(updatedAgents.match(/<!-- >>> slop\.tech >>> -->/g)?.length).toBe(1);
    expect(updatedAgents).toContain("https://next.slop.test/mcp");
    expect(updatedAgents).toContain("Keep this untouched.");

    const help = await execCli(["--help"], { cwd: dir });
    expect(help.code).toBe(0);
    expect(help.stdout).toContain("slop.tech");
    expect(DEFAULT_CONTROL_URL).toBe("https://slop.tech");

    const bad = await execCli(["connect", "unknown-agent", "--dir", dir], { cwd: dir });
    expect(bad.code).toBe(1);
  });

  it(`login, whoami, pair, unpair, and logout run OAuth device code flow with 0o600 session storage (spec/identity/index.md, "Story: Sign in and stay signed in")`, async () => {
    const configDir = makeTempDir("auth-cfg");
    const cwd = makeTempDir("auth-cwd");
    let tokenPolls = 0;
    let refusePairing = false;
    let wrongIssuer = false;
    let revoked = false;
    let userinfo = 0;
    const seenTools: string[] = [];

    const server = await startHttpServer((req, res, body) => {
      const json = (status: number, value: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
      const origin = `http://${req.headers.host}`;
      if (req.url === "/auth/oauth2/userinfo") {
        userinfo += 1;
        if (revoked || req.headers.authorization !== "Bearer vc_tok_ada_1") return json(401, { error: "invalid_token" });
        return json(200, { sub: "usr_1", email: "ada@slop.test", name: "Ada" });
      }
      if (req.url === "/.well-known/oauth-authorization-server/auth") {
        return json(200, {
          issuer: wrongIssuer ? "https://unrelated.test/auth" : `${origin}/auth`,
          registration_endpoint: `${origin}/register`,
          token_endpoint: `${origin}/token`,
          device_authorization_endpoint: `${origin}/auth/device/code`,
        });
      }
      if (req.url === "/register" && req.method === "POST") {
        return json(201, { client_id: "registered-device" });
      }
      if (req.url === "/auth/device/code" || req.url === "/token") {
        const form = new URLSearchParams(body.toString("utf8"));
        if (form.get("resource") !== `${origin}/mcp` || form.get("client_id") !== "registered-device") {
          return json(400, { error: "invalid_client" });
        }
      }
      if (req.url === "/auth/device/code" && req.method === "POST") {
        return json(200, {
          device_code: "dev_code_1",
          user_code: "WDJB-MJHT",
          verification_uri: `${origin}/signin`,
          verification_uri_complete: `${origin}/signin?user_code=WDJB-MJHT`,
          expires_in: 900,
          interval: 1,
        });
      }
      if (req.url === "/token" && req.method === "POST") {
        tokenPolls += 1;
        if (tokenPolls === 1) return json(400, { error: "authorization_pending" });
        if (tokenPolls === 2) return json(400, { error: "slow_down" });
        return json(200, { access_token: "vc_tok_ada_1", refresh_token: "vc_ref_1", token_type: "Bearer", expires_in: 3600, scope: "openid mcp" });
      }
      if (req.url?.startsWith("/api/v1/tools/") && req.method === "POST") {
        if (req.headers.authorization !== "Bearer vc_tok_ada_1") return json(401, { error: "unauthorized" });
        const tool = decodeURIComponent(req.url.slice("/api/v1/tools/".length));
        seenTools.push(tool);
        if (refusePairing && tool !== "identity_readOrg") return json(404, { error: "not found" });
        const input = JSON.parse(body.toString("utf8")) as Record<string, unknown>;
        if (tool === "identity_pairComputer") return json(200, { kind: "done", value: { computerId: input.key, org: input.org } });
        if (tool === "handoff_confirmCode") return json(200, { kind: "done", value: { computerId: input.key, org: input.org, project: input.project, thread: input.thread } });
        if (tool === "identity_forgetComputer") return json(200, { kind: "done", value: { forgotten: true } });
        if (tool === "handoff_forgetComputer") return json(200, { kind: "done", value: { forgotten: true } });
        return json(404, { kind: "refused", why: { kind: "NotAnInput", issues: "unknown tool" } });
      }
      return json(404, { error: "not found" });
    });

    try {
      const waits: number[] = [];
      const login = await execCli(["login", "--url", server.url, "--org", "acme", "--computer", "ada-mac", "--poll-interval", "10"], {
        cwd,
        configDir,
        sleepImpl: (ms) => { waits.push(ms); return Promise.resolve(); },
      });
      expect(login.code).toBe(0);
      expect(login.stdout).toContain("WDJB-MJHT");
      expect(tokenPolls).toBe(3);
      expect(waits).toEqual([1000, 1000, 6000]);

      const file = sessionFilePath(configDir);
      const mode = fs.statSync(file).mode & 0o777;
      expect(mode).toBe(0o600);

      const who = await execCli(["whoami", "--json"], { cwd, configDir });
      expect(who.code).toBe(0);
      const whoJson = JSON.parse(who.stdout) as { user: { email: string; org: string }; computer?: { name: string } };
      expect(whoJson.user.email).toBe("ada@slop.test");
      expect(whoJson.user.org).toBe("acme");
      expect(whoJson.computer).toBeUndefined();
      revoked = true;
      expect((await execCli(["whoami"], { cwd, configDir })).code).toBe(1);
      revoked = false;

      const saved = fs.readFileSync(file);
      refusePairing = true;
      expect((await execCli(["pair", "--name", "other"], { cwd, configDir })).code).toBe(1);
      expect(JSON.parse((await execCli(["unpair", "--json"], { cwd, configDir })).stdout)).toMatchObject({ unpaired: false });
      expect(fs.readFileSync(file).equals(saved)).toBe(true);
      refusePairing = false;

      const paired = await execCli(["pair", "--name", "ada-studio", "--json"], { cwd, configDir });
      expect(paired.code).toBe(0);
      expect((JSON.parse(paired.stdout) as { computer: { name: string } }).computer.name).toBe("ada-studio");
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);

      const pairedInfo = await execCli(["whoami", "--json"], { cwd, configDir });
      expect(JSON.parse(pairedInfo.stdout)).toMatchObject({ computer: { name: "ada-studio", id: "registered-device" } });
      const savedPair = fs.readFileSync(file);
      refusePairing = true;
      expect((await execCli(["unpair"], { cwd, configDir })).code).toBe(1);
      expect(fs.readFileSync(file).equals(savedPair)).toBe(true);
      refusePairing = false;

      const pairedThread = await execCli(["pair", "--org", "acme", "--project", "recipes", "--thread", "th_42", "--name", "ada-studio", "--json"], { cwd, configDir });
      expect(pairedThread.code).toBe(0);

      const unpaired = await execCli(["unpair", "--json"], { cwd, configDir });
      expect(unpaired.code).toBe(0);
      expect(userinfo).toBe(4);
      expect(seenTools).toContain("identity_pairComputer");
      expect(seenTools).toContain("handoff_confirmCode");
      expect(seenTools).toContain("identity_forgetComputer");
      expect(fs.existsSync(file)).toBe(false);

      const afterUnpair = await execCli(["whoami"], { cwd, configDir });
      expect(afterUnpair.code).toBe(1);

      const loggedOut = await execCli(["logout"], { cwd, configDir });
      expect(loggedOut.code).toBe(0);
      const pairedAgain = await execCli(["pair", "--json", "--url", server.url, "--org", "acme"], {
        cwd, configDir, sleepImpl: async () => {},
      });
      expect(pairedAgain.stderr).toContain("WDJB-MJHT");
      expect(pairedAgain.code).toBe(0);
      expect(JSON.parse(pairedAgain.stdout)).toMatchObject({ computer: { id: "registered-device" } });
      expect(seenTools.filter((name) => name === "identity_pairComputer")).toHaveLength(3);
      expect((await execCli(["logout"], { cwd, configDir })).code).toBe(0);
      wrongIssuer = true;
      const misdirected = await execCli(["login", "--url", server.url], { cwd, configDir, sleepImpl: async () => {} });
      expect(misdirected.code).toBe(1);
      expect(fs.existsSync(file)).toBe(false);
    } finally {
      await server.close();
    }
  });

  it(`git-credential serves Control only on its own host and push uploads to a real bare git repository (spec/projects/index.md, "Story: Start a project from a prompt")`, async () => {
    const configDir = makeTempDir("git-cfg");
    const repoDir = makeTempDir("git-repo");
    const bareRoot = makeTempDir("git-bare");
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const bareRepo = path.join(bareRoot, org, `${project}.git`);
    fs.mkdirSync(bareRepo, { recursive: true });
    await runGit(["init", "--bare", bareRepo], bareRoot);

    const headSha = await initTempGitRepo(repoDir, "main");
    const sessionToken = "vc_session_tok";

    const server = await startHttpServer(async (req, res, body) => {
      const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
      if (parsed.pathname.startsWith("/git/")) {
        if (req.headers.authorization !== `Bearer ${sessionToken}`) {
          res.writeHead(401, { "www-authenticate": "Basic realm=\"slop.tech\"" }).end();
          return;
        }
        const pathInfo = parsed.pathname.slice("/git".length);
        const cgi = await runGitHttpBackend(bareRoot, pathInfo, parsed.search.replace(/^\?/, ""), req, body);
        res.writeHead(cgi.status, cgi.headers).end(cgi.body);
        return;
      }
      if (parsed.pathname === "/api/v1/tools/projects_create" && req.method === "POST") {
        const input = JSON.parse(body.toString("utf8")) as { org: string; project: string; origin: string };
        expect(input).toMatchObject({ org, project, origin: "Imported" });
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
          kind: "done",
          value: {
            org: input.org,
            project: input.project,
            remoteUrl: `${server.url}/git/${input.org}/${input.project}.git`,
            projectUrl: `${server.url}/${input.org}/${input.project}`,
            previewUrl: "https://acme--recipe-box.preview.slop.test",
          },
        }));
        return;
      }
      res.writeHead(404).end();
    });

    try {
      saveSession({
        controlUrl: server.url,
        accessToken: sessionToken,
        tokenType: "Bearer",
        user: { org },
      }, configDir);

      const vcCred = await execCli(["git-credential", "get"], {
        cwd: repoDir,
        configDir,
        stdin: `protocol=http\nhost=${server.host}\npath=git/${org}/${project}.git\n\n`,
      });
      expect(vcCred.code).toBe(0);
      expect(vcCred.stdout).toContain("username=slop");
      expect(vcCred.stdout).toContain(`password=${sessionToken}`);

      const ghCred = await execCli(["git-credential", "get"], {
        cwd: repoDir,
        configDir,
        stdin: "protocol=https\nhost=github.com\npath=octocat/hello.git\n\n",
      });
      expect(ghCred.code).toBe(0);
      expect(ghCred.stdout).toBe("");

      const pushRes = await execCli(["push", "--org", org, "--project", project, "--name", "Recipe Box", "--dir", repoDir, "--json"], {
        cwd: repoDir,
        configDir,
      });
      expect(pushRes.code).toBe(0);
      const pushJson = JSON.parse(pushRes.stdout) as { previewUrl: string; commitSha: string };
      expect(pushJson.previewUrl).toBe("https://acme--recipe-box.preview.slop.test");
      expect(pushJson.commitSha).toBe(headSha);

      const remoteHead = await runGit(["rev-parse", "refs/heads/main"], bareRepo);
      expect(remoteHead.stdout.trim()).toBe(headSha);

      const remoteUrl = (await runGit(["remote", "get-url", "slop"], repoDir)).stdout.trim();
      expect(remoteUrl).not.toContain(sessionToken);
    } finally {
      await server.close();
    }
  });

  it(`run, exec, status, and logs stream container output and surface forwarded dev URLs (spec/containers/index.md, "Story: Start working in seconds")`, async () => {
    const configDir = makeTempDir("run-cfg");
    const cwd = makeTempDir("run-cwd");
    const finish = Promise.withResolvers<void>();
    const started = { type: "started", commandId: "build-1" };
    const exit = { type: "exit", exitCode: 0, success: true };
    const ndjson = (...frames: readonly unknown[]) =>
      ["application/x-ndjson", frames.map((frame) => JSON.stringify(frame)).join("\n") + "\n"] as const;
    const failures = new Map<string, readonly [string, string]>([
      ["interrupted", ndjson({ type: "stdout", data: "Started" })],
      ["invalid", ndjson({ type: "exit", exitCode: 256 })],
      ["contradiction", ndjson({ type: "error", message: "Build failed" }, exit)],
      ["pending", ["application/json", '{"kind":"done","value":{"driver":"Cloud"}}']],
      ["misrouted", ["text/html", "<html>Sign in</html>"]],
      ["wrong-command", ndjson(started, { ...exit, commandId: "build-2" })],
      ["unidentified-exit", ndjson(started, exit)],
      ["duplicate-start", ndjson(started, started, { ...exit, commandId: started.commandId })],
      ["wrong-output", ndjson(started, { type: "stdout", commandId: "build-2", data: "wrong" }, { ...exit, commandId: started.commandId })],
      ["after-exit", ndjson(exit, { type: "stderr", data: "late" })],
      ["partial-event", ["text/event-stream", 'data: {"type":"exit","exitCode":0}\n\ndata: {"type":"error"}\n']],
      ["killed", ndjson({ ...exit, signal: "SIGKILL" })],
      ["failed-json", ["application/json", '{"kind":"done","value":{"exitCode":0,"timedOut":true}}']],
    ]);
    for (const flag of ["timedOut", "interrupted", "outputTruncated", "egressBlocked"]) {
      failures.set(`false-success-${flag}`, ndjson({ ...exit, [flag]: true }));
    }

    const server = await startHttpServer(async (req, res, body) => {
      const tool = req.url?.startsWith("/api/v1/tools/") ? decodeURIComponent(req.url.slice("/api/v1/tools/".length)) : "";
      const input = body.byteLength > 0 ? (JSON.parse(body.toString("utf8")) as Record<string, unknown>) : {};
      if (tool === "handoff_runHeavyCommand" && input.mode === "run") {
        if (input.command === "watch") {
          res.writeHead(200, { "content-type": "text/event-stream" });
          const first = Buffer.from('event: output\r\ndata: {"type":"stdout",\r\ndata: "data":"café"}\r\n\r\n');
          const split = first.indexOf("é") + 1;
          res.write(first.subarray(0, split));
          res.write(first.subarray(split));
          await finish.promise;
          res.end('data: {"type":"exit","exitCode":0}\r\n\r\n');
          return;
        }
        const failure = failures.get(String(input.command));
        if (failure) {
          res.writeHead(200, { "content-type": failure[0] }).end(failure[1]);
          return;
        }
        const frames = input.command === "urls" ? [
          started,
          { type: "stdout", data: "Preview ht" },
          { type: "stderr", data: "Docs https://doc" },
          { type: "stdout", data: "tp://localhost:5" },
          { type: "stderr", data: "s.example/help" },
          { type: "stdout", data: "173/app\n" },
          { type: "url", url: "http://localhost:5173/app" },
          { ...exit, commandId: started.commandId },
        ] : [
          { type: "stdout", data: "Starting vite dev server...\n" },
          { type: "url", url: "http://localhost:5173" },
          { type: "stderr", data: "warn: warm cache miss\n" },
          { type: "exit", exitCode: input.command === "false" ? 1 : 0 },
        ];
        res.writeHead(200, { "content-type": "application/x-ndjson" }).end(ndjson(...frames)[1]);
        return;
      }
      if (tool === "handoff_runHeavyCommand" && input.mode === "exec") {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
          kind: "done",
          value: { stdout: "node v26.13.0\n", stderr: "", exitCode: 0, urls: [] },
        }));
        return;
      }
      if (tool === "containers_readPool") {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
          kind: "done",
          value: { running: 1, paused: false, org: "acme" },
        }));
        return;
      }
      if (tool === "checks_readChecks") {
        res.writeHead(200, { "content-type": "application/x-ndjson" }).end(`${JSON.stringify({ type: "stdout", data: "[check] all green\n" })}\n${JSON.stringify({ type: "exit", exitCode: 0 })}\n`);
        return;
      }
      res.writeHead(404).end();
    });

    try {
      saveSession({ controlUrl: server.url, accessToken: "vc_run_tok", tokenType: "Bearer" }, configDir);

      const ran = await execCli(["run", "pnpm", "dev", "--watch"], { cwd, configDir });
      expect(ran.code).toBe(0);
      expect(ran.stdout).toContain("Starting vite dev server...");
      expect(ran.stdout).toContain("[slop.tech] http://localhost:5173");
      expect(ran.stderr).toContain("warm cache miss");

      const failedRun = await execCli(["run", "false"], { cwd, configDir });
      expect(failedRun.code).toBe(1);

      for (const command of failures.keys()) {
        const result = await execCli(["run", command], { cwd, configDir });
        expect(result.code, command).toBe(1);
        if (command === "interrupted") {
          expect(result.stdout).toBe("Started");
          expect(result.stderr).toMatch(/exit/i);
        }
        if (command === "wrong-output") expect(result.stdout).toBe("");
      }

      const forwarded: string[] = [];
      const split = await runInContainer({ mode: "run", command: ["urls"], configDir, onUrl: (url) => forwarded.push(url) });
      expect(split.exitCode).toBe(0);
      expect(forwarded).toEqual(["http://localhost:5173/app", "https://docs.example/help"]);
      expect(split.urls).toEqual(forwarded);

      const observed: string[] = [];
      const stream = await runInContainer({
        mode: "run", command: ["watch"], configDir,
        onStdout: (chunk) => {
          observed.push(chunk);
          finish.resolve();
        },
      });
      expect([observed, stream.stdout, stream.exitCode]).toEqual([["café"], "café", 0]);

      const execRes = await execCli(["exec", "node", "-v"], { cwd, configDir });
      expect(execRes.code).toBe(0);
      expect(execRes.stdout).toContain("node v26.13.0");

      const statusRes = await execCli(["status", "--org", "acme", "--json"], { cwd, configDir });
      expect(statusRes.code).toBe(0);
      expect((JSON.parse(statusRes.stdout) as { running: number }).running).toBe(1);

      const logsRes = await execCli(["logs", "--tail", "50"], { cwd, configDir });
      expect(logsRes.code).toBe(0);
      expect(logsRes.stdout).toContain("[check] all green");
    } finally {
      finish.resolve();
      await server.close();
    }
  });

  it(`handoff captures branch, uncommitted diff, untracked files, and note, and daemon detects 2-minute quiet threshold (spec/handoff/index.md, "Story: Start on my computer, continue in the browser")`, async () => {
    const configDir = makeTempDir("ho-cfg");
    const repoDir = makeTempDir("ho-repo");
    const headSha = await initTempGitRepo(repoDir, "feat/checkout");

    fs.writeFileSync(path.join(repoDir, "README.md"), "# Recipe Box\n\nCheckout WIP\n", "utf8");
    fs.writeFileSync(path.join(repoDir, "checkout.ts"), "export const checkout = true;\n", "utf8");

    let capturedHandoff: Record<string, unknown> | undefined;
    const heartbeats: Record<string, unknown>[] = [];
    const quietNotices: Record<string, unknown>[] = [];

    const server = await startHttpServer((req, res, body) => {
      const tool = req.url?.startsWith("/api/v1/tools/") ? decodeURIComponent(req.url.slice("/api/v1/tools/".length)) : "";
      const input = JSON.parse(body.toString("utf8")) as Record<string, unknown>;
      if (tool === "handoff_handOff" && input.patch !== undefined) {
        capturedHandoff = input;
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
          kind: "done",
          value: { threadId: input.thread ?? "th_42", url: "https://slop.test/acme/recipes/t/th_42" },
        }));
        return;
      }
      if (tool === "handoff_readHandoff") {
        heartbeats.push(input);
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ kind: "done", value: { ok: true } }));
        return;
      }
      if (tool === "handoff_handOff") {
        quietNotices.push(input);
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ kind: "done", value: { offeredCloud: true } }));
        return;
      }
      res.writeHead(404).end();
    });

    try {
      saveSession({
        controlUrl: server.url,
        accessToken: "vc_ho_secret_token",
        tokenType: "Bearer",
        computer: { id: "cmp_laptop1", name: "ada-mac", pairedAt: "2026-12-06T00:00:00.000Z" },
      }, configDir);

      const ho = await execCli(["handoff", "--thread", "th_42", "--note", "Finishing checkout tests", "--dir", repoDir, "--json"], {
        cwd: repoDir,
        configDir,
      });
      expect(ho.code).toBe(0);
      expect(capturedHandoff?.branch).toBe("feat/checkout");
      expect(capturedHandoff?.commitSha).toBe(headSha);
      expect(capturedHandoff?.note).toBe("Finishing checkout tests");
      expect(capturedHandoff?.uncommittedFiles).toEqual(["README.md", "checkout.ts"]);
      const patch = typeof capturedHandoff?.patch === "string" ? capturedHandoff.patch : "";
      expect(patch).toContain("+Checkout WIP");
      expect(patch).toContain("+export const checkout = true;");
      expect(JSON.stringify(capturedHandoff)).not.toContain("vc_ho_secret_token");

      let virtualClock = 1_700_000_000_000;
      const daemon = await execCli(["daemon", "--thread", "th_42", "--interval", "60000", "--quiet", "120000", "--max-beats", "4", "--dir", repoDir, "--json"], {
        cwd: repoDir,
        configDir,
        nowImpl: () => virtualClock,
        sleepImpl: (ms) => {
          virtualClock += ms;
          return Promise.resolve();
        },
        isActiveImpl: (beat) => beat === 1,
      });
      expect(daemon.code).toBe(0);
      const summary = JSON.parse(daemon.stdout) as { beatsSent: number; wentQuiet: boolean; quietAtBeat: number };
      expect(summary.beatsSent).toBe(4);
      expect(summary.wentQuiet).toBe(true);
      expect(summary.quietAtBeat).toBe(3);
      expect(heartbeats.map((h) => h.quiet)).toEqual([false, false, true, true]);
      expect(quietNotices.length).toBe(1);
    } finally {
      await server.close();
    }
  });

  it(`contract parity: every Control tool called by apps/vibecloud exists in generated domain specs (spec/handoff/index.md, "Story: Connect the agent I already use")`, () => {
    const repoRoot = path.resolve(import.meta.dirname, "../../..");
    const packagesDir = path.join(repoRoot, "packages");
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

    const srcDir = path.join(repoRoot, "apps", "vibecloud", "src");
    const called: string[] = [];
    for (const file of fs.readdirSync(srcDir)) {
      if (!file.endsWith(".ts")) continue;
      const text = fs.readFileSync(path.join(srcDir, file), "utf8");
      for (const match of text.matchAll(/(?:callControlTool|streamControlTool)[\s\S]{0,240}?"([a-z]+_[a-zA-Z0-9_]+)"/g)) {
        if (match[1] !== undefined) called.push(match[1]);
      }
      for (const match of text.matchAll(/\/api\/v1\/tools\/([a-z]+_[a-zA-Z0-9_]+)/g)) {
        if (match[1] !== undefined) called.push(match[1]);
      }
    }
    expect(called.length).toBeGreaterThan(0);
    const unknown = [...new Set(called)].filter((name) => !registered.has(name));
    expect(unknown).toEqual([]);
  });
});
