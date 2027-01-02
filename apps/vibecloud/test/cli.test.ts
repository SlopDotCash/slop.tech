// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/containers/index.md, "Story: Start working in seconds"
import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { checkpointId, checksRunKey, ids } from "@vc/kit";
import { Schema } from "effect";
import { afterEach, describe, expect, it } from "vitest";
import { connectAgents, DEFAULT_CONTROL_URL, loadSession, runGit, runInContainer, runVibecloudCli, saveSession, sessionFilePath } from "../src/index.ts";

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

function execBinary(argv: readonly string[], cwd: string, configDir: string) {
  const entry = path.resolve(import.meta.dirname, "../src/main.ts");
  return promisify(execFile)(process.execPath, [entry, ...argv], { cwd, env: { ...process.env, SLOP_CONFIG_DIR: configDir } });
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

function vendorProcess(agent: "claude" | "codex", account: "subscription" | "key", edit?: string) {
  const dir = makeTempDir("vendor");
  const record = path.join(dir, "launch.json");
  const status = path.join(dir, "verified-project.txt");
  const filename = process.platform === "win32"
    ? path.join(dir, "node_modules", agent === "codex" ? "@openai/codex/bin/codex.js" : "@anthropic-ai/claude-code/cli.js")
    : path.join(dir, agent);
  fs.mkdirSync(path.dirname(filename), { recursive: true });
  const command = agent === "codex" ? "login status" : "auth status";
  const response = agent === "codex"
    ? account === "subscription" ? "Logged in using ChatGPT" : "API key configured - secret"
    : JSON.stringify({ loggedIn: true, authMethod: account === "subscription" ? "claude.ai" : "api_key", email: "private@example.com" });
  fs.writeFileSync(filename, `#!${process.execPath}
const fs = require("node:fs");
const args = process.argv.slice(2);
if (process.env.SLOP_CONFIG_DIR || process.env.ANTHROPIC_API_KEY || process.env.OPENAI_API_KEY || process.env.NODE_OPTIONS) process.exit(1);
if (args.join(" ") === ${JSON.stringify(command)}) {
  fs.writeFileSync(${JSON.stringify(status)}, process.cwd());
  process.${agent === "codex" ? "stderr" : "stdout"}.write(${JSON.stringify(response)});
} else {
  fs.writeFileSync(${JSON.stringify(record)}, JSON.stringify({ directory: process.cwd(), args }));
  ${edit === undefined ? "" : `fs.writeFileSync("src/App.tsx", ${JSON.stringify(edit)});`}
}
`, { mode: 0o700 });
  const env = {
    PATH: dir, HOME: dir, SystemRoot: process.env.SystemRoot, SLOP_CONFIG_DIR: dir,
    ANTHROPIC_API_KEY: "private", OPENAI_API_KEY: "private", NODE_OPTIONS: "--not-a-real-option",
  };
  return { env, record, status };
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
  it(`Check a vendor sign-in locally and launch the configured project without sharing credentials (spec/agents/index.md, "Story: Bring my own subscriptions")`, async () => {
    for (const agent of ["claude", "codex"] as const) {
      const cwd = makeTempDir("project");
      const key = vendorProcess(agent, "key");
      const denied = await execCli(["connect", agent, "--open"], { cwd, env: key.env });
      expect(denied.code).toBe(1);
      expect(denied.stderr).not.toMatch(/secret|private/);
      expect(fs.existsSync(key.record)).toBe(false);
      expect(fs.readdirSync(cwd)).toEqual([]);

      const vendor = vendorProcess(agent, "subscription");
      const options = { cwd, env: vendor.env };
      const report = await execCli(["connect", agent, "--status", "--json"], options);
      expect(report.code, report.stderr).toBe(0);
      expect(JSON.parse(report.stdout)).toEqual({ agent, signedInWith: agent === "codex" ? "ChatGPT" : "Claude" });
      expect(fs.readFileSync(vendor.status, "utf8")).toBe(fs.realpathSync(cwd));
      expect(fs.readdirSync(cwd)).toEqual([]);
      expect(fs.existsSync(vendor.record)).toBe(false);

      const launch = await execCli(["connect", agent, "--open"], options);
      expect(launch.code, launch.stderr).toBe(0);
      expect(JSON.parse(fs.readFileSync(vendor.record, "utf8"))).toEqual({ directory: fs.realpathSync(cwd), args: [] });
      expect(launch.stdout).not.toMatch(/secret|private/);
    }
  });

  it(`connect configures all 5 agents idempotently, preserves user files, and respects --dry-run (spec/handoff/index.md, "Story: Connect the agent I already use")`, async () => {
    const linked = makeTempDir("linked");
    const outside = makeTempDir("other-project");
    fs.symlinkSync(outside, path.join(linked, ".codex"), process.platform === "win32" ? "junction" : "dir");
    const stopped = await execCli(["connect", "--all", "--json"], { cwd: linked });
    expect(stopped.code).toBe(1);
    expect(fs.readdirSync(outside)).toEqual([]);
    expect(fs.readdirSync(linked)).toEqual([".codex"]);

    const untouched = makeTempDir("options");
    for (const [args, invalid] of [
      [["connect", "--all", "--dryrun"], "--dryrun"],
      [["connect", "--all", "--dry-run=yes"], "--dry-run"],
      [["connect", "--all", "--dry-run", "--dry-run=false"], "--dry-run"],
      [["connect", "--all", "--dir", "--dry-run"], "--dir"],
      [["connect", "--all", "--url="], "--url"],
      [["connect", "--all", "unknown-agent"], "unknown-agent"],
      [["connect", "codex", "--project", "example"], "--project"],
    ] as const) {
      const rejected = await execCli(args, { cwd: untouched });
      expect(rejected, args.join(" ")).toMatchObject({ code: 1, stdout: "" });
      expect(rejected.stderr).toContain(invalid);
    }
    expect(fs.readdirSync(untouched)).toEqual([]);
    const plan = await execCli(["connect", "codex", "--url", "https://old.test", "--url=https://next.test", "--dry-run=true", "--json"], { cwd: untouched });
    expect(JSON.parse(plan.stdout)).toMatchObject({ dryRun: true, mcpUrl: "https://next.test/mcp" });
    expect(fs.readdirSync(untouched)).toEqual([]);

    const dir = makeTempDir("connect");
    fs.writeFileSync(path.join(dir, "AGENTS.md"), "# My Team Notes\n\nKeep this untouched.\n", "utf8");
    const existing = { type: "http", url: "https://other.test/mcp", headers: { Authorization: "private-other-credential" } };
    fs.writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { existing } }, null, 2), "utf8");
    fs.mkdirSync(path.join(dir, ".codex"), { recursive: true });
    fs.writeFileSync(path.join(dir, ".codex", "config.toml"), "model = \"gpt-5.4\"\n", "utf8");

    const dry = await execBinary(["connect", "--all", "--dir", dir, "--url", "https://control.slop.test", "--dry-run", "--json"], dir, dir);
    const dryJson = JSON.parse(dry.stdout) as { readonly dryRun: boolean; readonly files: readonly { readonly changed: boolean }[] };
    expect(dryJson.dryRun).toBe(true);
    expect(dryJson).toMatchObject({ status: "planned", mcpUrl: "https://control.slop.test/mcp" });
    expect(dry.stdout).not.toContain(existing.headers.Authorization);
    expect(dryJson.files.every((f) => f.changed)).toBe(true);
    expect(fs.existsSync(path.join(dir, ".agents", "skills", "slop", "SKILL.md"))).toBe(false);

    const first = await execCli(["connect", "--all", "--dir", dir, "--url", "https://control.slop.test", "--json"], { cwd: dir });
    expect(first.code).toBe(0);
    expect(JSON.parse(first.stdout)).toMatchObject({ status: "configured", dryRun: false });
    expect(first.stdout).not.toContain(existing.headers.Authorization);

    const claudeMcp = JSON.parse(fs.readFileSync(path.join(dir, ".mcp.json"), "utf8")) as { mcpServers: Record<string, { url: string }> };
    expect(claudeMcp.mcpServers.existing).toEqual(existing);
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

    const skillPath = path.join(dir, ".agents", "skills", "slop", "SKILL.md");
    const codexPath = path.join(dir, ".codex", "config.toml");
    const claudePath = path.join(dir, ".mcp.json");
    const originalJson = fs.readFileSync(claudePath, "utf8");
    const retarget = () => execCli(["connect", "--all", "--url", "https://next.slop.test", "--json"], { cwd: dir });
    const expectConflict = async (file: string, contents: string) => {
      const saved = fs.readFileSync(file, "utf8");
      fs.writeFileSync(file, contents);
      const result = await retarget();
      expect(result).toMatchObject({ code: 1, stdout: "" });
      expect(result.stderr).not.toContain(existing.headers.Authorization);
      expect(fs.readFileSync(file, "utf8")).toBe(contents);
      expect(fs.readFileSync(path.join(dir, "AGENTS.md"), "utf8")).toBe(agentsMd);
      if (file !== claudePath) expect(fs.readFileSync(claudePath, "utf8")).toBe(originalJson);
      fs.writeFileSync(file, saved);
    };
    await expectConflict(skillPath, skill + "\nAdditional team instructions.\n");
    for (const declaration of [
      '[mcp_servers."slop"]\nurl = "https://existing.test/mcp"',
      "mcp_servers.'slop'.url = 'https://existing.test/mcp'",
      '[mcp_servers]\nslop = { url = "https://existing.test/mcp" }',
      'mcp_servers = { slop = { url = "https://existing.test/mcp" } }',
      codexToml.replace("# <<<", `bearer_token_env_var = "PRIVATE_TOKEN"\n# <<<`),
      codexToml + 'http_headers = { "Authorization" = "private-other-credential" }',
    ]) await expectConflict(codexPath, declaration);
    await expectConflict(claudePath, JSON.stringify({ mcpServers: { slop: { command: "custom-slop" } } }));
    await expectConflict(claudePath, JSON.stringify({ mcpServers: { slop: existing } }));
    const custom = JSON.stringify({ mcpServers: { slop: { ...claudeMcp.mcpServers.slop, headers: existing.headers } } });
    await expectConflict(claudePath, custom);
    fs.writeFileSync(claudePath, custom);
    const same = await execCli(["connect", "claude", "--url", "https://control.slop.test", "--json"], { cwd: dir });
    expect(same.code).toBe(0);
    expect(same.stdout).not.toContain(existing.headers.Authorization);
    expect(fs.readFileSync(claudePath, "utf8")).toBe(custom);
    fs.writeFileSync(claudePath, originalJson);

    const updated = await retarget();
    expect(updated.code).toBe(0);
    const retargeted = { mcpServers: { existing, slop: { type: "http", url: "https://next.slop.test/mcp" } } };
    expect(JSON.parse(fs.readFileSync(claudePath, "utf8"))).toEqual(retargeted);
    expect(fs.readFileSync(codexPath, "utf8")).toBe(codexToml.replace("control.slop.test", "next.slop.test"));
    expect(fs.readFileSync(skillPath, "utf8")).toContain("https://next.slop.test/mcp");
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

    const conflict = '[mcp_servers.slop]\nurl = "https://existing.test/mcp"\n';
    fs.writeFileSync(path.join(dir, ".codex", "config.toml"), conflict);
    expect((await execCli(["connect", "--all"], { cwd: dir })).code).toBe(1);
    expect(fs.readFileSync(path.join(dir, ".codex", "config.toml"), "utf8")).toBe(conflict);
    expect(JSON.parse(fs.readFileSync(claudePath, "utf8"))).toEqual(retargeted);
    const malformed = JSON.stringify({ mcpServers: [existing] });
    fs.writeFileSync(path.join(dir, ".mcp.json"), malformed);
    expect((await execCli(["connect", "claude"], { cwd: dir })).code).toBe(1);
    expect(fs.readFileSync(path.join(dir, ".mcp.json"), "utf8")).toBe(malformed);

    const checkout = makeTempDir("connect-crlf");
    const connect = (controlUrl: string) => connectAgents({ agents: ["codex"], dir: checkout, controlUrl });
    const files = connect(DEFAULT_CONTROL_URL).files.map(({ path }) => ({
      path, contents: fs.readFileSync(path, "utf8").replaceAll("\n", "\r\n"),
    }));
    for (const file of files) fs.writeFileSync(file.path, file.contents);
    expect(connect(DEFAULT_CONTROL_URL).files.every((file) => !file.changed)).toBe(true);
    const staging = "https://staging.slop.tech";
    connect(staging);
    for (const file of files) {
      expect(fs.readFileSync(file.path, "utf8")).toBe(file.contents.replaceAll(DEFAULT_CONTROL_URL, staging));
    }
  });

  it(`login, whoami, pair, unpair, and logout run OAuth device code flow with 0o600 session storage (spec/identity/index.md, "Story: Sign in and stay signed in")`, async () => {
    const configDir = makeTempDir("auth-cfg");
    const cwd = makeTempDir("auth-cwd");
    let tokenPolls = 0;
    let refusePairing = false;
    let wrongIssuer = false;
    let revoked = false;
    let accessToken = "vc_tok_ada_1";
    let otherUser = false;
    let registrations = 0;
    let userinfo = 0;
    const seenTools: string[] = [];
    const target = { org: ids.make("OrgId"), project: ids.make("ProjectId"), thread: ids.make("ThreadId") };
    const signedOut = { ...target, key: "", state: { access: "SignedOut" } };
    const hidden = { ...signedOut, state: { access: "SignedIn" } };
    let readOverride: object | undefined;
    let denyRequest = false;
    const args = ["pair", "--org", target.org, "--project", target.project, "--thread", target.thread, "--name", "ada-studio", "--json"];
    let computerId = "";
    let polls = 0;
    let wrongThread = false;
    let wrongComputer = false;
    let busy = false;
    const proofs: string[] = [];
    const codes: string[] = [];
    const options = { cwd, configDir, sleepImpl: async () => {} };


    const server = await startHttpServer((req, res, body) => {
      const json = (status: number, value: unknown) => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
      const origin = `http://${req.headers.host}`;
      if (req.url === "/auth/oauth2/userinfo") {
        userinfo += 1;
        if (revoked || req.headers.authorization !== `Bearer ${accessToken}`) return json(401, { error: "invalid_token" });
        return json(200, { sub: otherUser ? "usr_2" : "usr_1", email: "ada@slop.test", name: "Ada" });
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
        registrations++;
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
        return json(200, { access_token: accessToken, refresh_token: "vc_ref_1", token_type: "Bearer", expires_in: 3600, scope: "openid mcp" });
      }
      if (req.url?.startsWith("/api/v1/tools/") && req.method === "POST") {
        if (req.headers.authorization !== `Bearer ${accessToken}`) return json(401, { error: "unauthorized" });
        const tool = decodeURIComponent(req.url.slice("/api/v1/tools/".length));
        seenTools.push(tool);
        if (refusePairing && tool !== "identity_readOrg") return json(404, { error: "not found" });
        const input = JSON.parse(body.toString("utf8")) as Record<string, unknown>;
        if (input.org !== target.org || input.project !== target.project || input.thread !== target.thread) return json(403, {});
        if (tool === "handoff_requestCode") {
          if (denyRequest) return json(403, {});
          if (typeof input.proof !== "string" || typeof input.code !== "string" || input.name !== "ada-studio") return json(400, {});
          readOverride = undefined;
          proofs.push(input.proof);
          codes.push(input.code);
          polls = 0;
          computerId = ids.make("ComputerId");
          return json(200, { kind: "done", value: { ...target, computerId, status: "pending" } });
        }
        if (input.proof !== proofs.at(-1)) return json(403, {});
        if (tool === "handoff_readHandoff") {
          if (readOverride) return json(200, { kind: "done", value: readOverride });
          if (busy) {
            busy = false;
            return json(503, {});
          }
          const pending = polls++ === 0;
          return json(200, { kind: "done", value: {
            ...target, thread: wrongThread ? ids.make("ThreadId") : target.thread, key: "",
            state: { access: pending ? "CodeShown" : "SignedIn" },
            pairing: { computerId: wrongComputer ? ids.make("ComputerId") : computerId, name: "ada-studio", status: pending ? "pending" : "paired" },
          } });
        }
        if (tool === "handoff_releaseComputer" && input.computerId === computerId) {
          if (readOverride) return json(403, {});
          return json(200, { kind: "done", value: { computerId: wrongComputer ? ids.make("ComputerId") : computerId, forgotten: true } });
        }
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

      const loggedIn = fs.readFileSync(file);
      for (const args of [["logout", "--dry-run"], ["logout", "another-account"], ["logout", "--json=maybe"], ["logout", "--json", "--json=false"]]) {
        expect(await execCli(args, { cwd, configDir })).toMatchObject({ code: 1, stdout: "" });
        expect(fs.readFileSync(file)).toEqual(loggedIn);
      }
      for (const interval of ["NaN", "0", "-1", "2.5", "2147483648"]) {
        const invalid = await execCli(["login", "--url", server.url, "--poll-interval", interval], { cwd, configDir });
        expect(invalid).toMatchObject({ code: 1, stdout: "" });
        expect(invalid.stderr).toContain("--poll-interval");
      }
      expect(tokenPolls).toBe(3);

      const who = await execCli(["whoami", "--json"], { cwd, configDir });
      expect(who.code).toBe(0);
      expect(JSON.parse(who.stdout)).toEqual({
        controlUrl: server.url,
        clientId: "registered-device",
        defaultOrg: "acme",
        user: { id: "usr_1", email: "ada@slop.test", name: "Ada" },
      });
      const session = loadSession(configDir);
      if (!session) throw new Error("Missing session after login.");
      const { defaultOrg, ...legacy } = session;
      fs.writeFileSync(file, JSON.stringify({ ...legacy, user: { ...legacy.user, org: defaultOrg, role: "Owner" } }));
      expect(JSON.parse((await execCli(["whoami", "--json"], { cwd, configDir })).stdout)).toEqual(JSON.parse(who.stdout));
      revoked = true;
      expect((await execCli(["whoami"], { cwd, configDir })).code).toBe(1);
      revoked = false;

      const saved = fs.readFileSync(file);
      expect((await execCli(["pair", "--name", "other"], options)).code).toBe(1);
      expect((await execCli(["pair", "--project", target.project, "--thread", "recipes"], options)).code).toBe(1);
      expect(seenTools).toEqual([]);
      refusePairing = true;
      expect((await execCli(args, options)).code).toBe(1);
      expect(JSON.parse((await execCli(["unpair", "--json"], options)).stdout)).toMatchObject({ unpaired: false });
      refusePairing = false;
      wrongThread = true;
      expect((await execCli(args, options)).code).toBe(1);
      wrongThread = false;
      wrongComputer = true;
      expect((await execCli(args, options)).code).toBe(1);
      wrongComputer = false;
      const withdrawn = await execCli(args, { ...options, sleepImpl: () => {
        readOverride = signedOut;
        return Promise.resolve();
      } });
      expect(withdrawn).toMatchObject({ code: 1, stdout: "" });
      expect(fs.readFileSync(file).equals(saved)).toBe(true);
      let clock = 0;
      const expired = await execCli(args, { ...options, nowImpl: () => clock, sleepImpl: () => { clock += 15 * 60_000; return Promise.resolve(); } });
      expect(expired).toMatchObject({ code: 1, stdout: "" });
      expect(polls).toBe(0);
      expect(fs.readFileSync(file).equals(saved)).toBe(true);
      const legacyComputer = { id: "old", name: "legacy", pairedAt: "2026-12-06T00:00:00.000Z" };
      saveSession({ ...session, computer: legacyComputer }, configDir);
      expect((await execCli(args, options)).code).toBe(1);
      expect((await execCli(["unpair"], options)).code).toBe(1);
      expect(loadSession(configDir)?.computer).toMatchObject(legacyComputer);
      fs.writeFileSync(file, saved);
      const changed = await execCli(args, { ...options, sleepImpl: () => {
        saveSession({ ...session, accessToken: "changed-session" }, configDir);
        return Promise.resolve();
      } });
      expect(changed.code).toBe(1);
      expect(loadSession(configDir)?.accessToken).toBe("changed-session");
      fs.writeFileSync(file, saved);

      busy = true;
      const paired = await execCli(args, { ...options, sleepImpl: () => {
        expect(fs.readFileSync(file).equals(saved)).toBe(true);
        return Promise.resolve();
      } });
      expect(paired.code).toBe(0);
      expect(polls).toBe(2);
      const proof = proofs.at(-1) ?? "";
      const code = codes.at(-1) ?? "";
      expect(proof).toMatch(/^[a-f0-9]{64}$/);
      expect(code).toMatch(/^[A-F0-9]{10}$/);
      expect(paired.stderr).toContain(`${server.url}/${target.org}/${target.project}/chat/${target.thread}`);
      expect(paired.stderr).toContain(code.slice(0, 5) + "-" + code.slice(5));
      expect(JSON.parse(paired.stdout)).toMatchObject({ computer: { id: computerId, name: "ada-studio", target } });
      expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      expect(loadSession(configDir)).toMatchObject({ pairingProof: proof, computer: { id: computerId, target } });
      const pairedInfo = await execCli(["whoami", "--json"], options);
      expect(JSON.parse(pairedInfo.stdout)).toMatchObject({ savedComputer: { name: "ada-studio", id: computerId, target } });
      expect(JSON.stringify([paired, pairedInfo])).not.toContain(proof);
      const savedPair = fs.readFileSync(file);
      const again = await execBinary(["pair", "--project", target.project, "--thread", target.thread, "--json", "--url", server.url], cwd, configDir);
      expect(JSON.parse(again.stdout)).toEqual(JSON.parse(paired.stdout));
      const attempts = seenTools.length;
      expect((await execCli([...args, "--thread", ids.make("ThreadId")], options)).code).toBe(1);
      expect((await execCli(["unpair", "--project", ids.make("ProjectId")], options)).code).toBe(1);
      expect((await execCli(["unpair", "--url", "https://wrong.test"], options)).code).toBe(1);
      expect((await execCli(["unpair", "--dry-run"], options)).code).toBe(1);
      expect((await execCli(["unpair", target.thread], options)).code).toBe(1);
      for (const flag of ["--url", "--org", "--project", "--thread"]) {
        for (const command of [args, ["unpair"]]) {
          for (const invalid of [[flag], [flag, "  "], [flag + "="]]) {
            expect((await execCli([...command, ...invalid], options)).code).toBe(1);
          }
        }
      }
      expect(seenTools).toHaveLength(attempts);
      refusePairing = true;
      expect((await execCli(["unpair"], options)).code).toBe(1);
      refusePairing = false;
      wrongComputer = true;
      expect((await execCli(["unpair"], options)).code).toBe(1);
      wrongComputer = false;
      expect(fs.readFileSync(file).equals(savedPair)).toBe(true);
      expect(userinfo).toBe(5);

      const oldId = computerId;
      const requests = proofs.length;
      accessToken = "vc_tok_ada_2";
      expect((await execCli(args, options)).code).toBe(1);
      const refresh = () => execCli(["login", "--json"], options);
      expect((await execCli(["login", "--url", server.url + "/other"], options)).code).toBe(1);
      otherUser = true;
      expect((await refresh()).code).toBe(1);
      otherUser = false;
      readOverride = hidden;
      expect((await refresh()).code).toBe(1);
      readOverride = undefined;
      wrongComputer = true;
      expect((await refresh()).code).toBe(1);
      wrongComputer = false;
      expect(fs.readFileSync(file).equals(savedPair)).toBe(true);
      const renewed = await refresh();
      expect(renewed.code).toBe(0);
      expect(registrations).toBe(1);
      expect(JSON.stringify(renewed)).not.toContain(proof);
      expect(loadSession(configDir)).toMatchObject({ accessToken, defaultOrg: target.org, pairingProof: proof, computer: { id: oldId, target } });
      const savedRenewal = fs.readFileSync(file);

      for (readOverride of [
        hidden, { ...signedOut, thread: ids.make("ThreadId") }, { ...signedOut, key: "other" },
        { ...signedOut, pairing: null }, { ...signedOut, state: {} },
      ]) expect((await execCli(args, options)).code).toBe(1);
      readOverride = signedOut;
      expect(await execCli(["unpair", "--json"], options)).toMatchObject({ code: 1, stdout: "" });
      otherUser = true;
      expect((await execCli(args, options)).code).toBe(1);
      otherUser = false;
      denyRequest = true;
      expect((await execCli(args, options)).code).toBe(1);
      denyRequest = false;
      expect(proofs).toHaveLength(requests);
      expect(fs.readFileSync(file).equals(savedRenewal)).toBe(true);
      const repaired = await execCli(args, { ...options, sleepImpl: () => {
        expect(fs.readFileSync(file).equals(savedRenewal)).toBe(true);
        return Promise.resolve();
      } });
      expect(repaired.code).toBe(0);
      expect(computerId).not.toEqual(oldId);
      expect(proofs).toHaveLength(requests + 1);
      expect(loadSession(configDir)).toMatchObject({ accessToken, pairingProof: proofs.at(-1), computer: { id: computerId, target } });
      expect(JSON.stringify(repaired)).not.toContain(proofs.at(-1));

      const unpaired = await execCli(["unpair", "--json"], options);
      expect(unpaired.code).toBe(0);
      expect(JSON.parse(unpaired.stdout)).toEqual({ unpaired: true, computerId });
      expect(new Set(seenTools)).toEqual(new Set(["handoff_requestCode", "handoff_readHandoff", "handoff_releaseComputer"]));
      expect(fs.existsSync(file)).toBe(false);

      const afterUnpair = await execCli(["whoami"], { cwd, configDir });
      expect(afterUnpair.code).toBe(1);

      const loggedOut = await execCli(["logout"], { cwd, configDir });
      expect(loggedOut.code).toBe(0);
      const pairedAgain = await execCli([...args, "--url", server.url], {
        cwd, configDir, sleepImpl: async () => {},
      });
      expect(pairedAgain.stderr).toContain("WDJB-MJHT");
      expect(pairedAgain.code).toBe(0);
      expect(JSON.parse(pairedAgain.stdout)).toMatchObject({ computer: { id: computerId, target } });
      expect(new Set(proofs).size).toBe(proofs.length);
      expect(new Set(codes).size).toBe(codes.length);
      expect((await execCli(["logout"], { cwd, configDir })).code).toBe(0);
      wrongIssuer = true;
      const misdirected = await execCli(["login", "--url", server.url], { cwd, configDir, sleepImpl: async () => {} });
      expect(misdirected.code).toBe(1);
      expect(fs.existsSync(file)).toBe(false);
    } finally {
      await server.close();
    }
  });

  it(`git-credential serves Control only on its own origin and Git pushes, clones and fetches a real bare repository (spec/projects/index.md, "Story: Start a project from a prompt"; spec/projects/index.md, "A member can clone the repository from the moment it is set up until the project is purged")`, async () => {
    const configDir = makeTempDir("git-cfg");
    const repoDir = makeTempDir("git-repo");
    const bareRoot = makeTempDir("git-bare");
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const bareRepo = path.join(bareRoot, org, `${project}.git`);
    fs.mkdirSync(bareRepo, { recursive: true });
    await runGit(["init", "--bare", "-b", "main", bareRepo], bareRoot);

    const headSha = await initTempGitRepo(repoDir, "main");
    const sessionToken = "vc_session_tok";
    const created = { phase: "Provisioning", name: "", provisioned: 0, fromPrompt: false };
    const active = { org, project, phase: "Active", name: "Recipe Box", partsNeeded: 4, retentionDays: 30 };
    let creation: unknown = created;
    let snapshot: unknown = active;
    let allowGit = true;
    let retryProject: string | undefined;
    let failRead = false;

    const server = await startHttpServer(async (req, res, body) => {
      const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
      if (parsed.pathname.startsWith("/git/")) {
        if (!allowGit) {
          res.writeHead(403).end();
          return;
        }
        const read = parsed.searchParams.get("service") === "git-upload-pack" || parsed.pathname.endsWith("/git-upload-pack");
        const basic = "Basic " + Buffer.from("slop:" + sessionToken).toString("base64");
        if (req.headers.authorization !== (read ? basic : `Bearer ${sessionToken}`)) {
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
        if (failRead) retryProject ??= ids.parse("ProjectId", input.project);
        expect(input).toMatchObject({ org, project: retryProject ?? project, origin: "Imported" });
        if (creation === undefined) {
          res.writeHead(409, { "content-type": "application/json" }).end(JSON.stringify({ kind: "refused", why: { kind: "Rejected" } }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ kind: "done", value: creation }));
        return;
      }
      if (parsed.pathname === "/api/v1/tools/projects_readProject" && req.method === "POST") {
        expect(JSON.parse(body.toString("utf8"))).toEqual({ org, project: retryProject ?? project });
        if (failRead) {
          res.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({ error: `Reflected Bearer ${sessionToken}` }));
          return;
        }
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ kind: "done", value: snapshot }));
        snapshot = active;
        return;
      }
      res.writeHead(404).end();
    });

    try {
      saveSession({
        controlUrl: server.url,
        accessToken: sessionToken,
        tokenType: "Bearer",
        defaultOrg: org,
      }, configDir);

      expect(await execCli(["git-credential", "get", "--dry-run"], {
        cwd: repoDir, configDir, stdin: `protocol=http\nhost=${server.host}\npath=git/${org}/${project}.git\n\n`,
      })).toMatchObject({ code: 1, stdout: "" });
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

      const wrongTransport = await execCli(["git-credential", "get"], {
        cwd: repoDir, configDir, stdin: `protocol=https\nhost=${server.host}\npath=git/${org}/${project}.git\n\n`,
      });
      expect(wrongTransport.stdout).toBe("");
      const previous = `${server.url}/git/${org}/${ids.make("ProjectId")}.git`;
      await runGit(["remote", "add", "slop", previous], repoDir);
      const push = ["push", "--org", org, "--project", project, "--name", "Recipe Box", "--dir", repoDir, "--json"];
      const session = fs.readFileSync(sessionFilePath(configDir), "utf8");
      const rejected = async (args = push) => {
        const result = await execCli(args, { cwd: repoDir, configDir });
        expect(result).toMatchObject({ code: 1, stdout: "" });
        expect((await runGit(["remote", "get-url", "slop"], repoDir)).stdout.trim()).toBe(previous);
        expect(fs.readFileSync(sessionFilePath(configDir), "utf8")).toBe(session);
        expect((await runGit(["rev-parse", "--verify", "refs/heads/main"], bareRepo)).code).not.toBe(0);
        return result.stderr;
      };
      expect(await rejected([...push, "--dry-run"])).toContain("--dry-run");
      expect(await rejected([...push, "--project"])).toContain("--project");
      expect(await rejected([...push, "--remote", "--branch", "main"])).toContain("--remote");
      expect(await rejected([...push, "other-repository"])).toContain("slop push");
      const upstream = "https://example.com/elsewhere.git";
      await runGit(["remote", "add", "origin", upstream], repoDir);
      expect(await rejected([...push, "--remote", "origin"])).toContain("different --remote");
      expect((await runGit(["remote", "get-url", "origin"], repoDir)).stdout.trim()).toBe(upstream);
      expect(await rejected([...push, "--org", ids.make("OrgId")])).toContain("different --remote");
      await runGit(["branch", "release"], repoDir);
      await runGit(["config", "branch.release.remote", "slop"], repoDir);
      await runGit(["config", "branch.release.merge", "refs/heads/main"], repoDir);
      expect(await rejected()).toContain("different --remote");
      await runGit(["branch", "-d", "release"], repoDir);
      await runGit(["checkout", "--detach", headSha], repoDir);
      expect(await rejected()).toContain("--branch");
      expect(await rejected([...push, "--branch", "HEAD"])).toContain("other than HEAD");
      await runGit(["symbolic-ref", "refs/remotes/slop/latest", "refs/remotes/slop/main"], repoDir);
      expect(await rejected([...push, "--branch", "latest"])).toContain("symbolic");
      expect((await runGit(["rev-parse", "--verify", "refs/remotes/slop/main"], repoDir)).code).not.toBe(0);
      await runGit(["checkout", "main"], repoDir);
      for (creation of [{}, { phase: "Deleted" }, { ...created, project: ids.make("ProjectId") }]) await rejected();
      creation = created;
      snapshot = { ...active, phase: "Deleted" };
      await rejected();
      creation = undefined;
      for (snapshot of [
        {}, { ...active, org: ids.make("OrgId") }, { ...active, project: ids.make("ProjectId") },
        { ...active, phase: "Absent" }, { ...active, phase: "Deleted" }, { ...active, phase: "Purged" },
      ]) await rejected();
      snapshot = { ...active, phase: "Provisioning" };
      const pending = await rejected();
      expect(pending).toContain("Project setup is still in progress");
      expect(pending).toContain(`slop push --org ${org} --project ${project}`);
      snapshot = active;
      allowGit = false;
      const blocked = await rejected();
      expect(blocked).toContain("git push failed");
      expect(blocked).toContain(`slop push --org ${org} --project ${project}`);
      expect(blocked).not.toContain(sessionToken);
      allowGit = true;
      await runGit(["remote", "set-url", "--push", "slop", previous], repoDir);
      expect(await rejected()).toContain("separate push URL");
      await runGit(["config", "--unset", "remote.slop.pushurl"], repoDir);

      creation = { ...created, previewUrl: "https://acme--recipe-box.preview.slop.test" };
      snapshot = { ...active, phase: "Provisioning" };
      const pushRes = await execBinary(push, repoDir, configDir);
      const pushJson = JSON.parse(pushRes.stdout) as { previewUrl: string; commitSha: string };
      expect(pushJson.previewUrl).toBe("https://acme--recipe-box.preview.slop.test");
      expect(pushJson.commitSha).toBe(headSha);
      expect((await runGit(["rev-parse", "--abbrev-ref", "@{upstream}"], repoDir)).stdout.trim()).toBe("slop/main");

      creation = undefined;
      const repeat = await execCli(["push", "--branch", "review", "--json"], { cwd: repoDir, configDir });
      expect(repeat.code).toBe(0);
      expect(JSON.parse(repeat.stdout)).toMatchObject({ org, project, name: active.name, branch: "review", commitSha: headSha });
      expect((await runGit(["rev-parse", "refs/heads/review"], bareRepo)).stdout.trim()).toBe(headSha);
      expect((await runGit(["rev-parse", "--abbrev-ref", "@{upstream}"], repoDir)).stdout.trim()).toBe("slop/main");

      const remoteHead = await runGit(["rev-parse", "refs/heads/main"], bareRepo);
      expect(remoteHead.stdout.trim()).toBe(headSha);

      const remoteUrl = (await runGit(["remote", "get-url", "slop"], repoDir)).stdout.trim();
      expect(remoteUrl).toBe(`${server.url}/git/${org}/${project}.git`);
      expect(remoteUrl).not.toContain(sessionToken);

      const checkout = makeTempDir("git-member");
      const helper = { SLOP_CONFIG_DIR: configDir, SLOP_NODE: process.execPath, SLOP_ENTRY: path.resolve(import.meta.dirname, "../src/main.ts") };
      const cloned = await runGit(["clone", remoteUrl, "--config", "credential.helper=", "--config", 'credential.helper=!"$SLOP_NODE" "$SLOP_ENTRY" git-credential'], checkout, helper);
      expect(cloned.code, cloned.stderr).toBe(0);
      const copy = path.join(checkout, project);
      expect((await runGit(["rev-parse", "HEAD"], copy)).stdout.trim()).toBe(headSha);
      expect((await runGit(["rev-parse", "origin/review"], copy)).stdout.trim()).toBe(headSha);
      expect(fs.readFileSync(path.join(copy, ".git", "config"), "utf8")).not.toContain(sessionToken);
      allowGit = false;
      const removed = await runGit(["fetch", "origin"], copy, helper);
      expect(removed.code).not.toBe(0);
      expect(removed.stderr).not.toContain(sessionToken);
      allowGit = true;
      expect((await runGit(["fetch", "origin"], copy, helper)).code).toBe(0);

      await runGit(["checkout", "--detach", headSha], repoDir);
      creation = created;
      failRead = true;
      const retryArgs = ["push", "--org", org, "--remote", "draft", "--branch", "draft", "--name", "Ada's Draft", "--dir", repoDir];
      const interrupted = await execCli(retryArgs, { cwd: repoDir, configDir });
      expect(interrupted.code).toBe(1);
      if (!retryProject || retryProject === project) throw new Error("Expected a new project");
      expect(interrupted.stderr).toContain(`slop push --org ${org} --project ${retryProject} --branch draft --remote draft --name 'Ada'\\''s Draft' --dir`);
      expect(interrupted.stderr).not.toContain(sessionToken);
      expect((await runGit(["remote", "get-url", "draft"], repoDir)).code).not.toBe(0);
      const draft = path.join(bareRoot, org, `${retryProject}.git`);
      await runGit(["init", "--bare", draft], bareRoot);
      failRead = false;
      creation = undefined;
      snapshot = { ...active, project: retryProject, name: "Ada's Draft" };
      expect((await execCli([...retryArgs, "--project", retryProject], { cwd: repoDir, configDir })).code).toBe(0);
      expect((await runGit(["rev-parse", "refs/heads/draft"], draft)).stdout.trim()).toBe(headSha);
      expect((await runGit(["config", "--get", "branch.main.remote"], repoDir)).stdout.trim()).toBe("slop");
    } finally {
      await server.close();
    }
  });

  it(`Show project checks, report unavailable logs, and stream output and forwarded URLs on servers that support them (spec/handoff/index.md, "Story: Connect the agent I already use"; spec/containers/index.md, "Story: Start working in seconds"; spec/checks/index.md, "Story: Check every change")`, async () => {
    const configDir = makeTempDir("run-cfg");
    const cwd = makeTempDir("run-cwd");
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const key = checksRunKey("refs/heads/main", "a".repeat(40));
    const checks = ["Restore", "Generate", "Model", "Simulate", "Replay", "Types", "Proofs", "Tests", "Exploration", "Preview"];
    const remoteCommands: unknown[] = [];
    const requests: unknown[] = [];
    let streaming = false;
    let trigger = "Push";
    let revision: { runKey: string; ref: string; sha: string } | undefined;
    let checkResult = "Running";
    let position = 7;
    const finish = Promise.withResolvers<void>();
    const started = { type: "started", commandId: "build-1" };
    const exit = { type: "exit", exitCode: 0, success: true };
    const refusals = new Map<string, Record<string, string>>([
      ["unavailable", { kind: "NoLease" }],
      ["disconnected", { kind: "Rejected", event: "runHeavyCommand" }],
      ["unknown", { kind: "Rejected", event: "private\n\u001b[2J", reason: "private\rhidden" }],
    ]);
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
      if (tool === "handoff_runHeavyCommand") remoteCommands.push(input);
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
        const why = refusals.get(String(input.command));
        if (why) {
          res.writeHead(409, { "content-type": "application/json" }).end(JSON.stringify({ kind: "refused", why }));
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
      if (tool === "checks_readChecks") {
        requests.push(input);
        if (streaming) {
          res.writeHead(200, { "content-type": "application/x-ndjson" }).end(`${JSON.stringify({ type: "stdout", data: "[check] all green\n" })}\n${JSON.stringify({ type: "exit", exitCode: 0 })}\n`);
          return;
        }
        const stages = checks.map((stage, i) => ({
          stage, index: i + 1, displayName: stage === "Preview" ? "Deploy preview" : stage,
          status: i < position ? "passed" : i === position && trigger !== "NotArrived" ? checkResult.toLowerCase() : "pending",
        }));
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
          kind: "done",
          value: { run: { trigger, result: checkResult, position }, revision, nextStage: checks[position] ?? "Preview", stages },
        }));
        return;
      }
      res.writeHead(404).end();
    });

    try {
      saveSession({ controlUrl: server.url, accessToken: "vc_run_tok", tokenType: "Bearer" }, configDir);

      for (const args of [["run", "--projet", "app", "node"], ["exec", "--dry-run", "node"], ["run", "--org", "--json", "node"], ["run", "--watch=maybe", "node"], ["exec", "--cwd", ""], ["exec", "-x", "node"]]) {
        expect(await execCli(args, { cwd, configDir })).toMatchObject({ code: 1, stdout: "" });
      }
      expect(remoteCommands).toEqual([]);
      const child = await execCli(["exec", "--project", project, "--cwd", "/work", "--", "pnpm", "test", "--", "--dry-run"], { cwd, configDir });
      expect(child.code).toBe(0);
      expect(remoteCommands.at(-1)).toMatchObject({ mode: "exec", project, cwd: "/work", argv: ["pnpm", "test", "--", "--dry-run"] });
      const watched = await execCli(["run", "--watch", "node", "app.js", "--", "--project", "other"], { cwd, configDir });
      expect(watched.code).toBe(0);
      expect(remoteCommands.at(-1)).toMatchObject({ watch: true, argv: ["node", "app.js", "--", "--project", "other"] });
      const ran = await execCli(["run", "pnpm", "dev", "--watch"], { cwd, configDir });
      expect(remoteCommands.at(-1)).toMatchObject({ argv: ["pnpm", "dev", "--watch"] });
      expect(remoteCommands.at(-1)).not.toHaveProperty("watch");
      expect(ran.code).toBe(0);
      expect(ran.stdout).toContain("Starting vite dev server...");
      expect(ran.stdout).toContain("[slop.tech] http://localhost:5173");
      expect(ran.stderr).toContain("warm cache miss");

      const failedRun = await execCli(["run", "false"], { cwd, configDir });
      expect(failedRun.code).toBe(1);
      const noLease = await execCli(["run", "unavailable"], { cwd, configDir });
      expect(noLease).toMatchObject({ code: 1, stdout: "" });
      expect(noLease.stderr).toContain("spending limits in Billing");
      const refused = await runInContainer({
        mode: "run", org, project, threadId: ids.make("ThreadId"), container: "test-box", command: ["disconnected"], configDir,
      });
      expect(refused.exitCode).toBe(1);
      expect(refused).toHaveProperty("error", expect.stringContaining("controls the thread"));
      expect(await execCli(["run", "unknown"], { cwd, configDir })).toMatchObject({ code: 1, stdout: "", stderr: "Request rejected\n" });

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

      const options = { cwd, configDir };
      const target = ["--org", org, "--project", project];
      expect((await execCli(["status"], options)).stderr).toContain("--project");
      const statusRes = await execCli(["status", ...target, "--json"], options);
      expect(statusRes.code).toBe(0);
      expect(JSON.parse(statusRes.stdout)).toMatchObject({ kind: "checks", org, project, result: "Running", running: 1, nextStage: "Tests" });
      expect(requests).toEqual([{ org, project }]);
      checkResult = "Failed";
      const failed = await execCli(["status", ...target, "--run", key], options);
      expect(failed.stdout).toContain("Checks: Failed");
      expect(failed.stdout).toContain("Tests: failed");
      expect(failed.stdout).toContain("Revision unavailable.");
      expect(failed.stdout).not.toContain(key);
      expect(requests.at(-1)).toEqual({ org, project, key });
      checkResult = "Cancelled";
      expect((await execCli(["status", ...target], options)).stdout).toContain("Tests: cancelled");
      checkResult = "Passed";
      expect((await execCli(["status", ...target], options)).code).toBe(1);
      position = 10;
      expect((await execCli(["status", ...target], options)).stdout).toContain("Deploy preview: passed");
      const ref = `refs/heads/thread/${ids.make("ThreadId")}`;
      const sha = "b".repeat(40);
      revision = { runKey: checksRunKey(ref, sha), ref, sha };
      const latest = await execCli(["status", ...target], options);
      expect(latest.stdout).toContain("Latest project run (Push)");
      expect(latest.stdout).toContain(revision.runKey);
      expect(latest.stdout).not.toContain("main");
      const latestJson = await execCli(["status", ...target, "--json"], options);
      expect(JSON.parse(latestJson.stdout)).toMatchObject({ scope: "latest-project", trigger: "Push", result: "Passed", revision });
      expect((await execCli(["status", ...target, "--run", key], options)).code).toBe(1);
      revision = { runKey: key, ref, sha };
      expect((await execCli(["status", ...target], options)).code).toBe(1);
      revision = { runKey: key, ref: "refs/heads/main", sha: "a".repeat(40) };
      expect((await execCli(["status", ...target], options)).code).toBe(1);
      trigger = "Merge";
      checkResult = "Failed";
      position = 7;
      const pinned = await execCli(["status", ...target, "--run", key], options);
      expect(pinned.stdout).toContain("Pinned run (Merge)");
      expect(pinned.stdout).toContain(key);
      expect(pinned.stdout).toContain("Checks: Failed");
      revision = undefined;
      position = 0;
      checkResult = "Running";
      trigger = "NotArrived";
      const empty = await execCli(["status", ...target], options);
      expect(empty.stdout).toBe("No checks reported yet.\n");
      const none = await execCli(["status", ...target, "--json"], options);
      expect(JSON.parse(none.stdout)).toMatchObject({ result: "NotArrived", running: 0 });
      const unavailable = await execCli(["logs", ...target, "--run", key, "--tail", "50"], options);
      expect(unavailable).toMatchObject({ code: 1, stdout: "" });
      expect(unavailable.stderr).toContain("slop status");
      expect(requests.at(-1)).toEqual({ org, project, key, tail: 50 });
      const logsJson = await execCli(["logs", ...target, "--json"], options);
      expect(logsJson.code).toBe(1);
      const failure: unknown = JSON.parse(logsJson.stdout);
      expect(failure).toMatchObject({ ok: false });
      expect(failure).toHaveProperty("error", expect.stringContaining("slop status"));
      saveSession({
        controlUrl: server.url, accessToken: "vc_run_tok", tokenType: "Bearer",
        computer: { name: "Laptop", id: ids.make("ComputerId"), pairedAt: "2026-12-16T12:00:00Z", target: { org, project, thread: ids.make("ThreadId") } },
      }, configDir);
      const previous = requests.length;
      for (const args of [["status", "--org", ids.make("OrgId")], ["status", "--run"], ["logs", "--tail", "0"], ["logs", "--container", "wrong"]]) {
        expect((await execCli(args, options)).code).toBe(1);
      }
      expect(requests).toHaveLength(previous);
      streaming = true;
      const logsRes = await execCli(["logs", "--tail", "50"], { cwd, configDir });
      expect(logsRes.code).toBe(0);
      expect(logsRes.stdout).toContain("[check] all green");
      expect(requests.at(-1)).toEqual({ org, project, tail: 50 });
    } finally {
      finish.resolve();
      await server.close();
    }
  });

  it(`A paired computer checks out a verified thread, previews tracked edits and offers them once without running a daemon (spec/handoff/index.md, "Story: Start on my computer, continue in the browser"; spec/handoff/index.md, "Only the paired computer can offer edits for its owner to review")`, async () => {
    const configDir = makeTempDir("ho-cfg");
    const repoDir = makeTempDir("ho-repo");
    const bareRoot = makeTempDir("ho-bare");
    const target = { org: ids.make("OrgId"), project: ids.make("ProjectId"), thread: ids.make("ThreadId") };
    const branch = `thread/${target.thread}`;
    const computerId = ids.make("ComputerId");
    const proof = "e".repeat(64);
    const accessToken = "vc_ho_secret_token";
    const gitToken = "slopgit.short_lived_token";
    const oldSha = await initTempGitRepo(repoDir, branch);
    fs.mkdirSync(path.join(repoDir, "src"));
    const app = "src/App.tsx";
    const initial = "export default function App() { return null }\n";
    fs.writeFileSync(path.join(repoDir, app), initial);
    await runGit(["add", app], repoDir);
    await runGit(["commit", "-m", "App"], repoDir);
    const baseSha = (await runGit(["rev-parse", "HEAD"], repoDir)).stdout.trim();
    const slug = `${target.org}/${target.project}.git`;
    fs.mkdirSync(path.join(bareRoot, target.org));
    expect((await runGit(["clone", "--bare", repoDir, path.join(bareRoot, slug)], bareRoot)).code).toBe(0);
    fs.writeFileSync(path.join(repoDir, "README.md"), "# Recipe Box\n\nCheckout WIP\n");
    fs.writeFileSync(path.join(repoDir, "checkout.ts"), "export const checkout = true;\n");
    const note = "Finishing checkout tests";
    const content = "export default function App() { return <p>Checkout ✓</p> }\n";
    const edits = { baseSha, note, files: [{ path: app, content }] };
    const id = checkpointId(computerId, edits);
    const offered = { ...target, computerId, id, baseSha, offered: true };
    let enabled = false;
    let passing = true;
    let checked = baseSha;
    let pending: string | undefined;
    let consumeOnRead = false;
    let stored: string | undefined;
    let receipt: Record<string, unknown> = offered;
    const submissions: { readonly key: string | string[] | undefined; readonly input: unknown }[] = [];
    const unexpected: unknown[] = [];
    const gitAuth: Array<string | undefined> = [];
    const server = await startHttpServer(async (req, res, body) => {
      const parsed = new URL(req.url ?? "/", "http://127.0.0.1");
      if (parsed.pathname.startsWith("/git/")) {
        gitAuth.push(req.headers.authorization);
        if (req.headers.authorization !== `Bearer ${gitToken}` || !parsed.pathname.startsWith(`/git/${slug}/`)) {
          res.writeHead(403).end();
          return;
        }
        const cgi = await runGitHttpBackend(bareRoot, parsed.pathname.slice(4), parsed.search.slice(1), req, body);
        res.writeHead(cgi.status, cgi.headers).end(cgi.body);
        return;
      }
      if (req.headers.authorization !== `Bearer ${accessToken}`) {
        res.writeHead(401).end();
        return;
      }
      const input = JSON.parse(body.toString("utf8")) as Record<string, unknown>;
      if (parsed.pathname === "/api/v1/git/repo-token" && input.org === target.org && input.project === target.project) {
        res.writeHead(200).end(JSON.stringify({ token: gitToken, remote: `http://${req.headers.host}/git/${slug}` }));
        return;
      }
      const tool = parsed.pathname.slice("/api/v1/tools/".length);
      const done = (value: unknown) => res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ kind: "done", value }));
      if (tool === "handoff_readHandoff" && input.proof === proof) {
        done({
          ...target, key: "", state: { access: "SignedIn" },
          pairing: {
            computerId, name: "ada-mac", status: "paired",
            ...(enabled ? { checkpointVersion: 1 } : { transfers: true }),
            ...(pending ? { checkpoint: { id: pending } } : {}),
          },
        });
      } else if (tool === "chat_readThread" && input.org === target.org && input.project === target.project && input.thread === target.thread) {
        if (consumeOnRead) pending = undefined;
        done({
          state: { stage: "Review", checksPassed: passing, checksFailed: !passing, mode: "Build", setAside: false, merging: false, autoMerge: false, merged: false },
          buildState: { branch, sha: checked, runKey: checksRunKey(`refs/heads/${branch}`, checked) },
        });
      } else if (tool === "handoff_offerCheckpoint") {
        submissions.push({ key: req.headers["idempotency-key"], input });
        pending = stored;
        done(receipt);
      } else {
        unexpected.push({ tool, input });
        res.writeHead(404).end();
      }
    });

    try {
      saveSession({
        controlUrl: server.url, accessToken, tokenType: "Bearer",
        computer: { id: computerId, name: "ada-mac", pairedAt: "2026-12-06T00:00:00.000Z", target },
        pairingProof: proof,
      }, configDir);
      const cliOptions = { cwd: repoDir, configDir };
      const local = () => execCli(["handoff", "--target", "local", "--dir", repoDir, "--json"], cliOptions);
      const unavailable = await execCli(["handoff", "--json"], cliOptions);
      expect(unavailable).toMatchObject({ code: 1, stdout: "" });
      expect(unavailable.stderr).toContain("slop push");
      const daemon = (beats: number) => execCli(["daemon", "--thread", target.thread, "--interval", "60000", "--quiet", "120000", "--max-beats", String(beats), "--dir", repoDir, "--json"], cliOptions);
      expect(await daemon(1)).toMatchObject({ code: 1, stdout: "" });
      enabled = true;
      expect((await local()).code).toBe(1);
      const remote = `${server.url}/git/${slug}`;
      await runGit(["remote", "add", "slop", remote], repoDir);
      await runGit(["config", "url.https://example.invalid/.insteadOf", remote], repoDir);
      expect((await local()).code).toBe(1);
      await runGit(["config", "--unset", "url.https://example.invalid/.insteadOf"], repoDir);
      expect((await execCli(["handoff", "--thread", ids.make("ThreadId")], cliOptions)).code).toBe(1);
      expect((await execCli(["handoff", "--target", "locla"], cliOptions)).code).toBe(1);
      passing = false;
      expect((await local()).code).toBe(1);
      expect(gitAuth).toHaveLength(0);
      passing = true;
      checked = oldSha;
      expect((await local()).code).toBe(1);
      checked = baseSha;
      const download = await local();
      expect(download.code, download.stderr).toBe(0);
      const copy = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
        kind: Schema.Literal("checkout"), target: Schema.Literal("local"), branch: Schema.String, baseSha: Schema.String,
        threadId: Schema.String, directory: Schema.NonEmptyString,
      })))(download.stdout);
      expect(copy).toMatchObject({ kind: "checkout", target: "local", branch, baseSha, threadId: target.thread });
      const directory = copy.directory;
      if (directory === repoDir) throw new Error("Expected an isolated checkout");
      tempDirs.push(directory);
      expect(gitAuth.length).toBeGreaterThan(0);
      expect(new Set(gitAuth)).toEqual(new Set([`Bearer ${gitToken}`]));
      expect((await runGit(["rev-parse", "HEAD"], directory)).stdout.trim()).toBe(baseSha);
      expect(fs.readFileSync(path.join(directory, app), "utf8")).toBe(initial);
      expect(fs.readFileSync(path.join(repoDir, "README.md"), "utf8")).toContain("Checkout WIP");
      expect(fs.existsSync(path.join(directory, "checkout.ts"))).toBe(false);
      const config = fs.readFileSync(path.join(directory, ".git/config"), "utf8");
      expect(config).toContain(remote);
      for (const secret of [accessToken, gitToken, proof]) expect(config + download.stdout + download.stderr).not.toContain(secret);

      const agent = vendorProcess("codex", "subscription", content);
      const task = "Simplify checkout & keep the total";
      const launch = await execCli(["handoff", "--target", "local", "--agent", "codex", "--task", task], { ...cliOptions, env: agent.env });
      expect(launch.code, launch.stderr).toBe(0);
      const result = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
        directory: Schema.NonEmptyString, args: Schema.Array(Schema.String),
      })))(fs.readFileSync(agent.record, "utf8"));
      expect(result.directory).not.toBe(directory);
      expect(result.directory).not.toBe(repoDir);
      tempDirs.push(result.directory);
      expect(fs.readFileSync(agent.status, "utf8")).toBe(result.directory);
      expect(result.args).toEqual([expect.stringContaining(task)]);
      expect(fs.readFileSync(path.join(result.directory, app), "utf8")).toBe(content);
      expect(submissions).toEqual([]);
      const localPreview = await execCli(["handoff", "--note", note, "--dir", result.directory, "--json"], cliOptions);
      expect(localPreview.code, localPreview.stderr).toBe(0);
      expect(JSON.parse(localPreview.stdout)).toMatchObject({ kind: "preview", paths: [app] });
      expect(submissions).toEqual([]);

      const offer = (args: readonly string[] = [], message = note) => execCli([
        "handoff", "--thread", target.thread, "--note", message, "--dir", directory, "--json", ...args,
      ], cliOptions);
      expect((await execCli(["handoff", "--note", note], cliOptions)).code).toBe(1);
      expect((await offer()).code).toBe(1);
      const file = path.join(directory, app);
      fs.unlinkSync(file);
      fs.symlinkSync(sessionFilePath(configDir), file);
      expect((await offer()).code).toBe(1);
      fs.unlinkSync(file);
      for (const invalid of [Buffer.from([0xff]), Buffer.from("a\0b"), Buffer.alloc(128 * 1024 + 1, "a")]) {
        fs.writeFileSync(file, invalid);
        expect((await offer()).code).toBe(1);
      }
      fs.writeFileSync(file, content);
      const extra = path.join(directory, "credentials");
      fs.writeFileSync(extra, "untracked-secret");
      expect((await offer()).code).toBe(1);
      fs.unlinkSync(extra);
      expect((await offer(["--confirm"])).code).toBe(1);
      expect((await offer([], "unsafe\nnote")).code).toBe(1);
      const preview = await offer();
      expect(preview.code, preview.stderr).toBe(0);
      const readPreview = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
        kind: Schema.Literal("preview"), target: Schema.Literal("cloud"), branch: Schema.String, baseSha: Schema.String,
        threadId: Schema.String, digest: Schema.NonEmptyString, replacing: Schema.Boolean, paths: Schema.Array(Schema.String),
      })));
      const review = readPreview(preview.stdout);
      expect(review).toMatchObject({ kind: "preview", target: "cloud", threadId: target.thread, baseSha, branch, paths: [app], replacing: false });
      expect(review.digest).toMatch(/^[a-f0-9]{64}$/);
      const confirm = ["--confirm", review.digest];
      expect((await offer(confirm, "Different note")).code).toBe(1);
      fs.writeFileSync(file, content + "\n");
      expect((await offer(confirm)).code).toBe(1);
      fs.writeFileSync(file, content);
      expect(submissions).toHaveLength(0);
      for (receipt of [
        {}, { threadId: target.thread }, { ...offered, offered: false }, { ...offered, id: "f".repeat(64) },
        { ...offered, computerId: ids.make("ComputerId") }, { ...offered, project: ids.make("ProjectId") },
        { ...offered, thread: ids.make("ThreadId") }, { ...offered, baseSha: oldSha },
      ]) {
        expect(await offer(confirm)).toMatchObject({ code: 1, stdout: "" });
      }
      receipt = offered;
      stored = "a".repeat(64);
      expect(await offer(confirm)).toMatchObject({ code: 1, stdout: "" });
      expect((await offer(confirm)).code).toBe(1);
      pending = undefined;
      stored = id;
      const sent = await offer(confirm);
      expect(sent.code, sent.stderr).toBe(0);
      expect(JSON.parse(sent.stdout)).toMatchObject({ kind: "offered", id, paths: [app], threadId: target.thread, baseSha });
      expect(submissions.at(-1)?.input).toEqual({ ...target, computerId, proof, replaces: null, ...edits });
      const count = submissions.length;
      expect((await offer(confirm)).code).toBe(0);
      consumeOnRead = true;
      expect(await offer(confirm)).toMatchObject({ code: 1, stdout: "" });
      consumeOnRead = false;
      pending = id;
      expect(submissions).toHaveLength(count);
      const replacement = { ...edits, note: "Simplify checkout" };
      const next = readPreview((await offer([], replacement.note)).stdout);
      expect(next).toMatchObject({ kind: "preview", replacing: true, paths: [app] });
      const replaceArgs = ["--confirm", next.digest];
      pending = undefined;
      expect((await offer(replaceArgs, replacement.note)).code).toBe(1);
      expect(submissions).toHaveLength(count);
      pending = id;
      stored = checkpointId(computerId, replacement);
      receipt = { ...offered, id: stored };
      expect((await offer(replaceArgs, replacement.note)).code).toBe(0);
      expect((await offer(replaceArgs, replacement.note)).code).toBe(0);
      expect(submissions).toHaveLength(count + 1);
      expect(submissions.at(-1)?.input).toEqual({ ...target, computerId, proof, replaces: id, ...replacement });
      const firstReplacementKey = submissions.at(-1)?.key;
      const back = readPreview((await offer()).stdout);
      stored = id;
      receipt = offered;
      expect((await offer(["--confirm", back.digest])).code).toBe(0);
      stored = checkpointId(computerId, replacement);
      receipt = { ...offered, id: stored };
      expect((await offer(replaceArgs, replacement.note)).code).toBe(0);
      expect(submissions).toHaveLength(count + 3);
      expect(submissions.at(-1)?.key).not.toBe(firstReplacementKey);
      for (const secret of [accessToken, gitToken, proof, content]) {
        expect(preview.stdout + preview.stderr + sent.stdout + sent.stderr).not.toContain(secret);
      }
      expect(await daemon(7)).toMatchObject({ code: 1, stdout: "" });
      expect(await daemon(3)).toMatchObject({ code: 1, stdout: "" });
      expect(unexpected).toEqual([]);
      expect(loadSession(configDir)?.computer?.id).toBe(computerId);
      expect(fs.readFileSync(file, "utf8")).toBe(content);
      expect(fs.readFileSync(path.join(repoDir, app), "utf8")).toBe(initial);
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
