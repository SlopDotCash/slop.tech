export interface Sent { readonly method: string; readonly headers: Record<string, string>; readonly body?: string }

export interface Received { readonly status: number; readonly text: string; readonly headers: Record<string, string> }

const kept = ["www-authenticate", "mcp-session-id", "allow", "content-type", "set-cookie", "cache-control"];

/** @throws {never} */
async function firstEvents(body: ReadableStream<Uint8Array> | null, events: number): Promise<string> {
  if (body === null) return "";
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  while (text.split("\n\n").length <= events) {
    const { done, value } = await reader.read();
    if (done) return text;
    text += decoder.decode(value, { stream: true });
  }
  await reader.cancel();
  return text;
}

/** @throws {never} */
export async function sendTo(handler: (request: Request) => Promise<Response>, url: string, sent: Sent, events = 0): Promise<Received> {
  const response = await handler(new Request(url, sent));
  const streamed = response.headers.get("content-type") === "text/event-stream";
  const text = streamed ? await firstEvents(response.body, events) : await response.text();
  const headers = Object.fromEntries(kept.flatMap((name) => {
    const value = response.headers.get(name);
    return value === null ? [] : [[name, value]];
  }));
  return { status: response.status, text, headers };
}

export interface Opened {
  readonly status: number;
  readonly next: () => Promise<string | undefined>;
  readonly close: () => Promise<void>;
}

/** @throws {never} */
export async function openEvents(handler: (request: Request) => Promise<Response>, url: string, sent: Sent): Promise<Opened> {
  const response = await handler(new Request(url, sent));
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = response.body?.getReader();
  const decoder = new TextDecoder();
  let buffered = "";
  return {
    status: response.status,
    next: async () => {
      while (!buffered.includes("\n\n")) {
        const read = await reader?.read();
        if (read === undefined || read.done) return undefined;
        buffered += decoder.decode(read.value, { stream: true });
      }
      const end = buffered.indexOf("\n\n") + 2;
      const event = buffered.slice(0, end);
      buffered = buffered.slice(end);
      return event;
    },
    close: async () => {
      await reader?.cancel();
    },
  };
}

export interface Sse { readonly sub: string; readonly frame?: { readonly state: unknown } }

/** @throws {SyntaxError} */
export function sseEvents(text: string): ReadonlyArray<readonly [string, Sse]> {
  return text.split("\n\n").filter((event) => event !== "").map((event) => {
    const [name = "", data = ""] = event.split("\n").map((line) => line.replace(/^(event|data): /, ""));
    return [name, JSON.parse(data) as Sse] as const;
  });
}

/** @throws {never} */
export async function hmacOf(secret: string, body: Uint8Array | string): Promise<string> {
  const bytes = typeof body === "string" ? new TextEncoder().encode(body) : new Uint8Array(body);
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signed = await crypto.subtle.sign("HMAC", key, bytes);
  return [...new Uint8Array(signed)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

// spec/projects/index.md, "A builder turns the mirror to their own GitHub on and off, and a mirrored project is reviewed there"
export async function gitHttpTwin(name: string) {
  const { execFileSync, spawn } = await import("node:child_process");
  const { mkdtempSync, rmSync } = await import("node:fs");
  const { tmpdir, devNull } = await import("node:os");
  const { join } = await import("node:path");
  const root = mkdtempSync(join(tmpdir(), "git-transfer-"));
  const env = { PATH: process.env.PATH, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: devNull, GIT_AUTHOR_NAME: "Builder", GIT_AUTHOR_EMAIL: "builder@example.invalid", GIT_COMMITTER_NAME: "Builder", GIT_COMMITTER_EMAIL: "builder@example.invalid" };
  type Repository = "github" | "internal";
  const git = (repo: Repository, args: readonly string[], input?: string) => execFileSync("git", ["-C", join(root, `${repo}.git`), ...args], { env, input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim();
  for (const repo of ["github", "internal"] as const) {
    execFileSync("git", ["init", "--bare", "--initial-branch=main", join(root, `${repo}.git`)], { env, stdio: "ignore" });
    git(repo, ["config", "http.receivepack", "true"]);
  }
  interface GitCall { readonly path: string; readonly method: string; readonly authorization: string; readonly body: Buffer }
  const calls: GitCall[] = [];
  const controls: {
    before?: (call: GitCall) => void;
    response?: (call: GitCall, bytes: Buffer) => Buffer;
    redirect?: string;
    remote?: string;
    tokenStatus?: number;
  } = {};
  const tokens = new Map<string, string>();
  const origin = "http://127.0.0.1:17771";
  const exchange: typeof fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.origin !== origin) throw new Error("Unexpected external request");
    try {
      const call = { path: url.pathname + url.search, method: request.method, authorization: request.headers.get("authorization") ?? "", body: Buffer.from(await request.arrayBuffer()) };
      calls.push(call);
      controls.before?.(call);
      if (controls.redirect) {
        return new Response(null, { status: 307, headers: { location: controls.redirect } });
      }
      if (url.pathname.startsWith("/client/v4/")) {
        if (call.authorization !== "Bearer cf-transfer-test") {
          return new Response(null, { status: 401 });
        }
        const reply = (value: unknown) => Response.json(value);
        if (url.pathname.endsWith(`/repos/${name}`)) {
          return reply({ success: true, result: { id: name, name, remote: controls.remote ?? `${origin}/artifacts/internal.git`, default_branch: "main" } });
        } else if (url.pathname.endsWith("/tokens")) {
          if (controls.tokenStatus) {
            return new Response(null, { status: controls.tokenStatus });
          }
          const input = JSON.parse(call.body.toString()) as { scope: string; repo: string };
          if (input.repo !== name || !["read", "write"].includes(input.scope)) throw new Error("Invalid token scope");
          const token = `internal-${input.scope}-${tokens.size}`;
          tokens.set(`Bearer ${token}`, input.scope);
          return reply({ success: true, result: { id: token, plaintext: token, scope: input.scope, expires_at: new Date(Date.now() + 600_000).toISOString() } });
        } else return new Response(null, { status: 404 });
      }
      const repo = url.pathname.startsWith("/github/owner/repo.git/") ? "github"
        : url.pathname.startsWith("/artifacts/internal.git/") ? "internal" : undefined;
      const write = call.path.includes("git-receive-pack");
      if (!repo || (repo === "github" ? call.authorization !== `Basic ${btoa("x-access-token:github-transfer-test")}`
        : !tokens.has(call.authorization) || (write && tokens.get(call.authorization) !== "write"))) {
        return new Response(null, { status: 401 });
      }
      const suffix = url.pathname.slice(url.pathname.indexOf(".git/") + 4);
      const cgi = spawn("git", ["http-backend"], { env: {
        ...env, GIT_PROJECT_ROOT: root, GIT_HTTP_EXPORT_ALL: "1", PATH_INFO: `/${repo}.git${suffix}`,
        REQUEST_METHOD: call.method, QUERY_STRING: url.search.slice(1), CONTENT_TYPE: request.headers.get("content-type") ?? "",
        CONTENT_LENGTH: String(call.body.length), REMOTE_USER: "builder", SERVER_PROTOCOL: "HTTP/1.1",
      }, stdio: ["pipe", "pipe", "pipe"] });
      const output: Buffer[] = [];
      cgi.stdout.on("data", (chunk: Buffer) => output.push(chunk));
      cgi.stderr.resume();
      cgi.stdin.on("error", () => undefined);
      cgi.stdin.end(call.body);
      await new Promise<void>((resolve, reject) => {
        cgi.on("error", reject);
        cgi.on("close", (code) => code === 0 ? resolve() : reject(new Error(`Git HTTP failed: ${code}`)));
      });
      const raw = Buffer.concat(output);
      const split = raw.indexOf("\r\n\r\n");
      if (split < 0) throw new Error("Missing Git CGI headers");
      let status = 200;
      const headers = new Headers();
      for (const header of raw.subarray(0, split).toString().split("\r\n")) {
        const colon = header.indexOf(":");
        const key = header.slice(0, colon).toLowerCase();
        const value = header.slice(colon + 1).trim();
        if (key === "status") status = Number(value.split(" ")[0]);
        else headers.set(key, value);
      }
      const bytes = raw.subarray(split + 4);
      return new Response(new Uint8Array(controls.response?.(call, bytes) ?? bytes), { status, headers });
    } catch {
      return new Response(null, { status: 500 });
    }
  };
  return {
    origin, calls, controls, git, exchange,
    github: { url: `${origin}/github/owner/repo.git`, token: "github-transfer-test" },
    commit: (repo: Repository, parents: readonly string[], content: string) => {
      const blob = git(repo, ["hash-object", "-w", "--stdin"], content);
      const tree = git(repo, ["mktree"], `100644 blob ${blob}\tfile.txt\n`);
      return git(repo, ["commit-tree", tree, ...parents.flatMap((parent) => ["-p", parent])], `${content.slice(-40)}\n`);
    },
    copy: (from: Repository, to: Repository, sha: string) => git(to, ["fetch", "--quiet", join(root, `${from}.git`), sha]),
    close: () => {
      rmSync(root, { recursive: true, force: true });
      return Promise.resolve();
    },
  };
}
