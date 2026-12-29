import { execFile, execFileSync, spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign, verify, X509Certificate } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:https";
import { buffer } from "node:stream/consumers";
import { deviceCertificate, snapshotHost } from "@repo/cli";
import { nativeWorkflow } from "@vc/builds";
import { applicationVerificationSource, checksWorkflow } from "@vc/checks";
import type { DispatchNamespaceBinding } from "@vc/dispatch";
import { deleteDispatchWorker, uploadDispatchWorker, type DispatchConfig } from "@vc/hosting";
import { ApiChecks, AppResources, describeProbe, ServerProbe, type CompilerFinding, type RuleEvidenceList } from "@vc/kit";
import { join } from "node:path";
import { promisify } from "node:util";
import { assert, expect, vi } from "vitest";
import { Schema } from "effect";
import { chromium } from "playwright";
import { build } from "esbuild";
import { tenantInvoker } from "../src/revision.platform.ts";
import { discussionProject } from "./discussion.fixture.ts";

// spec/hosting/index.md, "Story: Preview every change"
export async function checkPreviewStorageInWorker(registry: DatabaseSync, dispatch: DispatchConfig, branch: string, dispatcher: DispatchNamespaceBinding) {
  const { Miniflare, Response: WorkerResponse, convertV4MiniflareOptions, fetch: toTwin } = await import("miniflare");
  const resource = Schema.Struct({ name: Schema.NonEmptyString, resource_id: Schema.NonEmptyString });
  const [database, bucket] = Schema.decodeUnknownSync(Schema.Tuple([resource, resource]))(
    registry.prepare("SELECT name, resource_id FROM dispatch_storage WHERE scope = ? ORDER BY binding").all(branch),
  );
  const { apiUrl, r2ApiUrl, namespace, accountId, token, storageToken } = dispatch;
  const { outputFiles } = await build({
    bundle: true, format: "esm", write: false,
    alias: { "@vc/kit": join(import.meta.dirname, "../../../packages/kit/src/fetch.ts") },
    stdin: { resolveDir: import.meta.dirname, contents: `
      import { provisionAppBucket, provisionAppDatabase } from "../../../packages/hosting/src/cloudflare.ts";
      export default { async fetch(request) {
        const { config, database, bucket } = await request.json();
        const signal = new AbortController().signal;
        try {
          const db = await provisionAppDatabase(config, database.name, signal, database.resource_id);
          const files = await provisionAppBucket(config, bucket.name, signal, bucket.resource_id);
          return Response.json([db, files]);
        } catch (error) {
          if (error instanceof TypeError) return new Response(error.message, { status: 502 });
          throw error;
        }
      } };
    ` },
  });
  const requests: string[] = [];
  let redirect = false;
  const worker = new Miniflare(convertV4MiniflareOptions({
    cf: false, host: "127.0.0.1", logRequests: false, modules: true, compatibilityDate: "2026-01-01",
    script: outputFiles[0].text,
    outboundService: (request) => {
      requests.push(request.method);
      if (redirect) return WorkerResponse.redirect("https://other.invalid/", 307);
      return toTwin(request, { redirect: "manual" });
    },
  }));
  const read = () => worker.dispatchFetch("https://control.invalid/", {
    method: "POST", body: JSON.stringify({ config: { apiUrl, r2ApiUrl, namespace, accountId, token, storageToken }, database, bucket }),
  });
  try {
    const current = await read();
    assert.equal(current.status, 200);
    assert.deepStrictEqual(await current.json(), [database.resource_id, bucket.resource_id]);
    redirect = true;
    const blocked = await read();
    assert.equal(blocked.status, 502);
    assert.match(await blocked.text(), /redirect/i);
    assert.deepStrictEqual(requests, ["GET", "GET", "GET"]);
  } finally {
    await worker.dispose();
  }
  await checkPreviewRequests(dispatch, dispatcher);
}

async function checkPreviewRequests(dispatch: DispatchConfig, dispatcher: DispatchNamespaceBinding) {
  const sha = "a".repeat(40);
  const { scriptName } = await uploadDispatchWorker(dispatch, {
    scriptName: "preview-probe-test", mainModule: "index.mjs",
    modules: [{ name: "index.mjs", content: `export default { fetch(request) {
      const path = new URL(request.url).pathname;
      const headers = { "x-slop-revision": "${sha}" };
      if (path === "/") return new Response("<main>Preview</main>", { headers: { ...headers, "content-type": "text/html" } });
      if (path === "/api/redirect") return new Response(null, { status: 302, headers: { ...headers, location: "read" } });
      if (path === "/api/me") return new Response(null, { status: 401, headers: { ...headers, "set-cookie": "session=unexpected; Secure" } });
      return Response.json([], { headers });
    } }` }],
  });
  try {
    const invoke = tenantInvoker({ get: (name: string) => {
      const target = dispatcher.get(name);
      return { fetch: async (request: Request) => {
        const path = new URL(request.url).pathname;
        assert.equal(request.method, "GET");
        assert.equal(request.headers.get("accept"), path === "/" ? "text/html" : "application/json");
        assert.equal(request.headers.get("sec-fetch-mode"), path === "/" ? "navigate" : null);
        assert.isFalse(request.headers.has("x-slop-navigate"));
        const response = await target.fetch(request);
        if (path === "/api/redirect") assert.equal(response.status, 302);
        if (path === "/api/me") assert.isTrue(response.headers.has("set-cookie"));
        return response;
      } };
    } });
    if (!invoke) throw new Error("Missing preview dispatcher");
    const signal = new AbortController().signal;
    const probe = (path: string, status: number) => invoke(scriptName, {}, { sha, path, status, signal });
    assert.equal(await probe("/", 200), 200);
    assert.equal(await probe("/api/read", 200), 200);
    assert.equal(await probe("/api/redirect", 200), 0);
    assert.equal(await probe("/api/me", 401), 0);
  } finally {
    await deleteDispatchWorker(dispatch, scriptName);
  }
}

export async function packageCommit(remote: string, branch: string, sha: string, token: string, pack: (output: string, tools: string) => string) {
  const cwd = mkdtempSync(join(tmpdir(), "slop-branch-"));
  const env = { PATH: process.env.PATH, SLOP_DIST: "dist" };
  const run = (program: string, args: string[]) => promisify(execFile)(program, args, { cwd, env });
  try {
    await run("git", ["init", "-q"]);
    await run("git", ["-c", "credential.helper=", "-c", "http.extraHeader=Authorization: Bearer " + token,
      "fetch", "--no-tags", "--depth=1", remote, branch]);
    await run("git", ["checkout", "--detach", "FETCH_HEAD"]);
    assert.equal((await run("git", ["rev-parse", "HEAD"])).stdout.trim(), sha);
    const plan = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ shared: Schema.Literal(true), apiChecks: ApiChecks, requirements: Schema.String })))(
      readFileSync(join(cwd, "slop.project.json"), "utf8"),
    );
    assert.deepStrictEqual(plan.apiChecks, discussionProject.apiChecks);
    assert.equal(plan.requirements, discussionProject.requirements);
    mkdirSync(join(cwd, "dist"));
    writeFileSync(join(cwd, "dist/index.html"), '<main id="root"></main><script type="module" src="/app.js"></script>');
    await build({
      absWorkingDir: cwd, nodePaths: [join(import.meta.dirname, "../../web/node_modules")],
      stdin: { contents: 'import App from "./src/App.tsx";import {createRoot} from "react-dom/client";createRoot(document.querySelector("#root")).render(<App/>)', loader: "tsx", resolveDir: cwd },
      jsx: "automatic", format: "esm", minify: true, bundle: true, outfile: "dist/app.js",
    });
    await run("sh", ["-ec", pack("app.bin", import.meta.dirname)]);
    const body = new Response(readFileSync(join(cwd, "app.bin"))).body;
    assert.isNotNull(body);
    return body;
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

type Site = (address: string, init: RequestInit) => Promise<Response>;

async function localBrowser(hosts: readonly string[], serve: Site) {
  const dir = mkdtempSync(join(tmpdir(), "slop-browser-"));
  const tls = await deviceCertificate(dir, hosts).finally(() => rmSync(dir, { recursive: true, force: true }));
  const key = new X509Certificate(tls.cert).publicKey.export({ type: "spki", format: "der" });
  const thumbprint = createHash("sha256").update(key).digest("base64");
  const server = createServer(tls, (req, res) => {
    const respond = async () => {
      const host = req.headers.host;
      if (!host || !hosts.includes(host)) return res.writeHead(404).end();
      const headers = new Headers();
      for (const [name, value] of Object.entries(req.headers)) {
        if (typeof value === "string") headers.set(name, value);
      }
      const body = req.method === "HEAD" || req.method === "GET" ? undefined : new Uint8Array(await buffer(req));
      const response = await serve("https://" + host + req.url, { method: req.method, headers, body });
      response.headers.forEach((value, name) => res.setHeader(name, value));
      const cookies = response.headers.getSetCookie();
      if (cookies.length) res.setHeader("set-cookie", cookies);
      return res.writeHead(response.status).end(Buffer.from(await response.arrayBuffer()));
    };
    void respond().catch(() => res.destroy());
  });
  await new Promise<void>((accept, reject) => server.once("error", reject).listen(0, "127.0.0.1", accept));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Missing local application endpoint");
  try {
    const browser = await chromium.launch({ args: [
      "--no-proxy-server", "--host-resolver-rules=MAP * 127.0.0.1:" + address.port,
      "--ignore-certificate-errors-spki-list=" + thumbprint,
    ] });
    return { browser, close: () => browser.close().finally(() => server.close()) };
  } catch (error) {
    server.close();
    throw error;
  }
}

export async function publishInBrowser(url: string, request: (address: string, init?: RequestInit) => Promise<Response>, ownDomain = false, revoke?: () => Promise<void>) {
  const root = new URL(url).origin + "/";
  const studio = "https://slop.tech/";
  const { browser, close } = await localBrowser([new URL(url).host, "slop.tech"], (address, init) => {
    if (revoke && address === studio) return Promise.resolve(new Response(
      `<iframe sandbox="allow-scripts allow-forms allow-same-origin" referrerpolicy="no-referrer" src="${url}"></iframe>`,
      { headers: { "content-type": "text/html" } },
    ));
    return request(address, init);
  });
  try {
    const open = async () => {
      const page = await browser.newPage();
      const response = await page.goto(revoke ? studio : url);
      assert.strictEqual(response?.status(), 200, "The application loads on its published host");
      if (!revoke) assert.strictEqual(page.url(), root);
      if (ownDomain) assert.ok(response?.headers()["content-security-policy"]?.includes("allow-same-origin"));
      return page;
    };
    const author = await open();
    if (revoke) {
      const frame = author.frame({ url: root }) ?? assert.fail("The review did not open the app");
      await frame.getByRole("button", { name: "Read" }).click();
      await frame.getByRole("article").getByText("First post", { exact: true }).waitFor();
      assert.equal(await frame.evaluate<string>("document.cookie"), "");
      await frame.evaluate<void>("history.pushState(null, '', '/posts/1')");
      assert.equal(frame.url(), root + "posts/1");
      const detail = await frame.goto(root + "posts/1");
      assert.strictEqual(detail?.status(), 200);
      await frame.getByRole("button", { name: "Read" }).click();
      await frame.getByRole("article").getByText("First post", { exact: true }).waitFor();
      await revoke();
      assert.equal(await frame.evaluate(async () => (await fetch("/api/posts?limit=1")).status), 404);
      return;
    }
    if (ownDomain) {
      const registration = await author.evaluate(async () => {
        const reply = await fetch("./api/join", { method: "POST" });
        if (!reply.ok) throw new Error("Join failed with HTTP " + reply.status);
        return reply.json();
      });
      const { id } = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.Int }))(registration);
      await author.reload();
      const cookie = (await author.context().cookies()).find(item => item.name.startsWith("__Host-app-"));
      assert.ok(cookie?.secure && cookie.httpOnly && cookie.sameSite === "Lax");
      assert.strictEqual(await author.evaluate(async () => (await fetch("./api/me")).json()), id);
      const outsider = await open();
      assert.strictEqual(await outsider.evaluate(async () => (await fetch("./api/me")).status), 401);
      assert.strictEqual(await author.evaluate(async () => (await fetch("./api/me", { method: "DELETE" })).status), 204);
      assert.strictEqual((await author.context().cookies()).some(item => item.name.startsWith("__Host-app-")), false);
      return;
    }
    await author.getByRole("textbox", { name: "Message" }).fill("First post");
    await author.getByRole("button", { name: "Publish" }).click();
    await author.getByRole("article").getByText("First post", { exact: true }).waitFor();
    const reader = await open();
    await reader.getByRole("button", { name: "Read" }).click();
    await reader.getByRole("article").getByText("First post", { exact: true }).waitFor();
  } finally {
    await close();
  }
}

const BoatCommand = Schema.Struct({
  command: Schema.String,
  timeoutSeconds: Schema.optionalKey(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 600 }))),
  detached: Schema.optionalKey(Schema.Literal(true)),
  env: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
const BoatCreate = Schema.Struct({
  name: Schema.NonEmptyString,
  type: Schema.NonEmptyString,
  labels: Schema.optionalKey(Schema.Record(Schema.String, Schema.NonEmptyString)),
  noEnv: Schema.Literal(true),
  ttlSeconds: Schema.Int.check(Schema.isGreaterThan(0)),
});

type Pack = (outputPath: string, tools: string) => string;
interface PackFixture {
  cwd: string;
  dist: string;
  env: NodeJS.ProcessEnv;
  sha: string;
  requirements: string;
  failed: (check: string, issue?: "serverJourney" | "serverInteraction" | "serverClient") => string;
}
const rejectedPost = { story: "Reject invalid posts", method: "POST", path: "/api/posts", status: 400 };

const packEnvironment = (cwd: string) => ({
  PATH: process.env.PATH,
  NODE_COMPILE_CACHE: join(cwd, ".git", "node-compile-cache"),
});

function withWorkspace<T>(prepare: string, pack: Pack, run: (fixture: PackFixture) => T): T {
  const cwd = mkdtempSync(join(tmpdir(), "slop-pack-"));
  const env = { ...packEnvironment(cwd), SLOP_DIST: "apps/app/dist/web" };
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
    writeFileSync(join(dist, "_worker.js"), `import { publish } from "./notify.js";
      export default { async fetch(request, { DB, ASSETS }) {
        if (!new URL(request.url).pathname.startsWith("/api/")) return ASSETS.fetch(request);
        await DB.prepare("CREATE TABLE IF NOT EXISTS posts (body TEXT)").run();
        if (new URL(request.url).pathname === "/api/visits") {
          const accept = request.headers.get("accept");
          if (accept === "text/csv") return new Response("body", { headers: { "content-type": "text/csv" } });
          if (accept !== "application/json") return new Response(null, { status: 406 });
          await publish(DB, "Visited");
        }
        if (new URL(request.url).searchParams.has("unavailable")) return new Response("private-message", { status: 500 });
        if (new URL(request.url).searchParams.has("reserve")) {
          await DB.prepare("INSERT INTO posts(body) VALUES (?) ON CONFLICT(body) DO NOTHING").bind(await request.text()).run();
        }
        if (request.method === "POST") await publish(DB, await request.text());
        const headers = { ["x-slop-check-" + crypto.randomUUID()]: "fixture" };
        return Response.json((await DB.prepare("SELECT body FROM posts").all()).results, { headers });
      } }`);
    writeFileSync(join(dist, "notify.js"), `export const publish = (db, text) => db.prepare("INSERT INTO posts VALUES (?)").bind(text).run()`);
    mkdirSync(join(cwd, "server"));
    const failed = (check: string, issue: "serverJourney" | "serverInteraction" | "serverClient" = "serverJourney") => {
      writeFileSync(join(cwd, "server/check.mjs"), check);
      const result = spawnSync("sh", ["-ec", pack("failed.bin", import.meta.dirname)], { cwd, env, encoding: "utf8" });
      assert.notEqual(result.status, 0);
      assert.ok(result.stderr.includes("SLOP_SERVER:" + issue), result.stderr.slice(-500));
      return result.stderr;
    };
    const requirements = join(cwd, "slop.project.json");
    return run({ cwd, dist, env, sha: git("rev-parse", "HEAD"), requirements, failed });
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
}

export function checkInvalidApiCalls(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ failed }) => {
    failed(`export default async request => { await request("/api/posts"); await request("/api/posts") }`);
    failed(`export default async request => { await request("/api/posts", {headers:{cookie:"vc_session=private"}}) }`);
    const brokenImport = failed('import "missing-private-check-module"');
    assert.ok(brokenImport.includes('SLOP_SERVER:serverJourney {"check":"import"}') && !brokenImport.includes("missing-private-check-module"));
  });
}

export function checkPrivateAssertions(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ failed, requirements }) => {
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [rejectedPost, rejectedPost] }));
    const compare = (values: string[]) => failed(`import assert from "node:assert/strict"
      export default async () => {
        assert.deepEqual(${JSON.stringify(values)}, ["hidden-first", "hidden-second", "hidden-first"])
      }`);
    const order = compare(["hidden-first", "hidden-first", "hidden-second"]);
    const different = compare(["hidden-second", "hidden-second", "hidden-first"]);
    assert.match(order, /SLOP_SERVER:serverJourney \{"check":"order","at":\{"line":3,/);
    assert.match(different, /SLOP_SERVER:serverJourney \{"check":"assertion","at":\{"line":3,/);
    assert.ok(!(order + different).includes("hidden-"));
    const badMethod = failed(`export default async request => {
      await request("/api/posts")
      await request.post("/api/posts?token=private")
    }`);
    assert.match(badMethod, /SLOP_SERVER:serverJourney \{"check":"type","at":\{"line":3,"column":\d+\}\}/);
    assert.ok(!badMethod.includes("token=private"));
  });
}

export function checkApiFailures(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ failed, requirements }) => {
    const mismatch = () => failed(`import assert from "node:assert/strict"
      export default async request => {
        const response = await request("/api/posts?token=hidden", { method: "POST", body: "private-value" })
        assert.equal(response.status, 400, "private-assertion")
      }`);
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [rejectedPost] }));
    const linked = mismatch();
    assert.match(linked, /"last":\{"request":1,"method":"POST","status":200\},"expectation":1\}/);
    const crashed = failed(`import assert from "node:assert/strict"
      export default async request => {
        const response = await request("/api/posts?unavailable", { method: "POST" })
        assert.equal(response.status, 400, "private-assertion")
      }`);
    assert.match(crashed, /"last":\{"request":1,"method":"POST","status":500\},"expectation":1\}/);
    assert.ok(!/private-message|private-assertion|unavailable/.test(crashed));
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [rejectedPost, rejectedPost] }));
    const ambiguous = mismatch();
    assert.match(ambiguous, /SLOP_SERVER:serverJourney \{"check":"assertion","at":\{"line":4,"column":\d+\},"last":\{"request":1,"method":"POST","status":200\}\}/);
    assert.ok(!/private-assertion|private-value|token=hidden/.test(linked + ambiguous));
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [
      { story: "Save a post", method: "POST", path: "/api/posts", status: 200 },
      rejectedPost,
      { story: "Read posts", method: "GET", path: "/api/posts", status: 200 },
    ] }));
    const interrupted = mismatch();
    assert.match(interrupted, /"expectation":2,"unseen":\[3\]/);
    assert.ok(!/private-value|token=hidden|private-assertion|alsoMissing/.test(interrupted));
  });
}

const readProbe = (text: string) =>
  Schema.decodeUnknownSync(Schema.fromJsonString(ServerProbe))(/SLOP_SERVER:serverJourney (\{[^\n]*\}) /.exec(text)?.[1] ?? "");

export function checkPrivateForwarding(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ failed, requirements }) => {
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [rejectedPost, rejectedPost] }));
    const relative = failed(`export default async (request, site) => {
      await request("/api/posts")
      await site.page.request.post("/api/posts?token=private")
    }`);
    assert.match(relative, /SLOP_SERVER:serverJourney \{"check":"type","at":\{"line":3,"column":\d+\}\}/);
    assert.ok(!/token=private|"status":200/.test(relative));
    const forwarding = failed(`export default async (request, site) => {
      await request("/api/posts")
      await site.page.route(url => url.pathname === "/api/posts", route => route.fallback(), { times: 1 })
      await site.page.evaluate(async () => { await fetch("/api/posts?query=private-value") })
    }`);
    assert.deepEqual(readProbe(forwarding), { check: "forward" });
    assert.ok(!forwarding.includes("private-value"));
  });
}

export function checkBrowserControls(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ failed, requirements }) => {
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [rejectedPost, rejectedPost] }));
    const multiple = failed(`export default async (request, site) => {
      await request("/api/posts")
      await site.page.setContent("<button>private-label</button><button>private-label</button>")
      await site.page.getByRole("button", {name:"private-label"}).click()
    }`);
    assert.match(multiple, /SLOP_SERVER:serverJourney \{"check":"ambiguous","at":\{"line":4,"column":\d+\}\}/);
    assert.ok(!/private-label|"status":200/.test(multiple));
    const stalled = failed(`export default async (request, site) => {
      await request("/api/posts")
      await site.page.getByText("private-selector").waitFor({timeout:150})
    }`);
    assert.match(stalled, /SLOP_SERVER:serverJourney \{"check":"wait","at":\{"line":3,"column":\d+\}\}/);
    assert.ok(!stalled.includes("private-selector"));
    const disabled = failed(`export default async (request, site) => {
      await request("/api/posts")
      await site.page.setContent("<button disabled>private-submit</button>")
      await site.page.getByRole("button", {name:"private-submit"}).click({timeout:600})
    }`);
    assert.match(disabled, /SLOP_SERVER:serverJourney \{"check":"disabled","at":\{"line":4,"column":\d+\}\}/);
    assert.ok(!/private-submit|"status":200/.test(disabled));
    assert.match(describeProbe(readProbe(disabled), false), /control stayed disabled.*line 4/);
  });
}

export function checkExpectationLimit(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ failed, requirements }) => {
    const product = Array.from({ length: 1024 }, (_, index) => ({
      story: "Read post " + index, method: "GET", path: "/api/posts/" + index, status: 200,
    }));
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: product }));
    const partial = failed(`export default async request => {
      for (let i = 0; i < 1023; i++) await request("/api/posts/" + i)
    }`);
    assert.deepEqual(readProbe(partial), { expectation: 1024, method: "GET", status: 200 });
    const absent = failed(`export default async request => { await request("/api/posts") }`);
    assert.deepEqual(readProbe(absent), {
      expectation: 1, method: "GET", status: 200, alsoMissing: product.slice(1).map((_, i) => i + 2),
    });
    assert.ok(!absent.includes("Read post "));
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [...product, product[0]] }));
    assert.match(failed(`export default async request => { await request("/api/posts") }`), /Check the approved API expectations/);
  });
}

export function checkBrowserFailures(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ failed, requirements }) => {
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [
      { story: "Create a post", method: "POST", path: "/api/posts", status: 200 },
      { story: "Deny another member's edit", method: "PATCH", path: "/api/posts/:id", status: 403 },
    ] }));
    const missing = failed(`export default async request => {
      await request("/api/posts",{ method:"POST", body:"Published" })
      await request("/api/posts")
      await request("/api/posts/7",{ method:"PATCH" })
    }`);
    assert.match(missing, /SLOP_SERVER:serverJourney \{"expectation":2,"method":"PATCH","status":403\}/);
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [
      { story: "Read the chosen post", method: "GET", path: "/api/posts/:id", status: 200 },
      { story: "Check the updated post", method: "GET", path: "/api/posts/:id", status: 200 },
    ] }));
    const templates = failed(`export default async request => {
      await request("/api/posts",{ method:"POST", body:"Published" })
      for (const id of [":id", "%3Aid", "%7Bid%7D", "$%7Bpost.id%7D", "x%2Fy", "%zz", "%20", "7"]) {
        await request("/api/posts/" + id)
      }
    }`);
    assert.match(templates, /SLOP_SERVER:serverJourney \{"expectation":2,"method":"GET","status":200\}/);
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [
      { story: "Read the newest post", method: "GET", path: "/api/posts/new", status: 200 },
      { story: "Read one post", method: "GET", path: "/api/posts/:id", status: 200 },
      { story: "Read my current entry", method: "GET", path: "/api/:group/current", status: 200 },
    ] }));
    const overlaps = failed(`export default async request => {
      await request("/api/posts/new")
      await request("/api/posts/new")
      await request("/api/posts/current")
      await request("/api/posts/current")
    }`);
    assert.ok(overlaps.includes('SLOP_SERVER:serverJourney {"expectation":2,"method":"GET","status":200,"alsoMissing":[3]}'));
    const unobserved = Array.from({ length: 128 }, (_, index) => ({
      story: "Check post " + index, method: "GET", path: "/api/posts/" + index, status: 404,
    }));
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: unobserved }));
    const allMissing = failed(`export default async request => {
      await request("/api/posts")
    }`);
    assert.ok(allMissing.includes("SLOP_SERVER:serverJourney " + JSON.stringify({
      expectation: 1, method: "GET", status: 404, alsoMissing: unobserved.slice(1).map((_, index) => index + 2),
    })));
    assert.ok(!allMissing.includes("Check post "));
    assert.match(describeProbe(readProbe(allMissing), false), /^128 backend checks .*check 1 /);
  });
}

export function checkBrowserSharing(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ failed, requirements }) => {
    writeFileSync(requirements, JSON.stringify({ server: true, shared: true, apiChecks: [
      { story: "Create a post", method: "POST", path: "/api/posts", status: 200 },
      { story: "Read posts", method: "GET", path: "/api/posts", status: 200 },
    ] }));
    failed(`import assert from "node:assert/strict";
      export default async (request, site) => {
        await request("/api/posts", { method:"POST", body:"Written" })
        assert.deepEqual(await (await request("/api/posts")).json(), [{body:"Written"}])
        const status = await site.page.evaluate(async () => (await fetch("/api/activity", {method:"POST", body:"Visited"})).status)
        assert.equal(status, 200)
      }`, "serverInteraction");
    const stale = failed(`import assert from "node:assert/strict";
      export default async (request, site) => {
        await site.page.evaluate(async () => {
          await fetch("/api/posts")
          await fetch("/api/posts", {method:"POST", body:"Written"})
          await fetch("/api/activity")
        })
        assert.deepEqual(await (await request("/api/posts")).json(), [{body:"Written"}])
      }`);
    assert.ok(stale.includes('SLOP_SERVER:serverJourney {"check":"readback"}'));
    const alone = failed(`import assert from "node:assert/strict";
      export default async (request, site) => {
        const other = await site.open()
        await other.evaluate(async () => (await fetch("/api/posts")).json())
        await site.page.evaluate(async () => {
          await fetch("/api/posts", {method:"POST", body:"Written"})
          await fetch("/api/posts")
        })
        assert.deepEqual(await (await request("/api/posts")).json(), [{body:"Written"}])
      }`);
    assert.ok(alone.includes('SLOP_SERVER:serverJourney {"check":"sharing"}'));
  });
}

export function checkBrowserDownloads(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ failed, requirements, cwd, dist, env }) => {
    rmSync(join(dist, "_worker.js"));
    rmSync(join(dist, "notify.js"));
    writeFileSync(requirements, JSON.stringify({ requirements: "Download my original", apiChecks: [
      { story: "Save", method: "PUT", path: "/api/file", status: 204 },
      { story: "Download", method: "GET", path: "/api/file", status: 200 },
    ] }));
    writeFileSync(join(cwd, "server/resources.json"), JSON.stringify({ sessionCookie: "__Host-files", buckets: ["UPLOADS"] }));
    writeFileSync(join(cwd, "server/index.mjs"), `export default { async fetch(request, { UPLOADS }) {
      if (request.method === "PUT" && request.headers.get("if-match") === '"app-view-out"') {
        await UPLOADS.put("original", await request.arrayBuffer())
        return new Response(null, { status: 204, headers: { "Set-Cookie": "__Host-files=active; Secure; HttpOnly; Path=/" } })
      }
      if (request.headers.get("cookie") !== "__Host-files=active") return new Response(null, { status: 401 })
      const body = new URL(request.url).search
        ? new ReadableStream({ start(controller) { controller.enqueue(new Uint8Array(2048)) } })
        : (await UPLOADS.get("original")).body
      return new Response(body, { headers: { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment" } })
    } }`);
    const exercise = (last: string) => `import assert from "node:assert/strict"
      export default async (request, { page }) => {
        await page.evaluate(async () => {
          await fetch("/api/file", { method: "PUT", headers: { "if-match": '"app-view-out"' }, body: new Uint8Array([0, 42, 255]) })
          const saved = await (await fetch("/api/file")).blob()
          const changed = new Blob([new Uint8Array([0, 43, 255])])
          for (const [id, href] of [["saved", URL.createObjectURL(saved)], ["changed", URL.createObjectURL(changed)], ["pending", "/api/file?pending"]]) {
            const link = document.createElement("a")
            Object.assign(link, { id, href, download: "original.bin", textContent: id })
            document.body.append(link)
          }
        })
        async function save(id) {
          const event = page.waitForEvent("download")
          await page.locator("#" + id).click()
          return event
        }
        const chunks = []
        for await (const part of await (await save("saved")).createReadStream()) chunks.push(part)
        assert.deepEqual(Buffer.concat(chunks), Buffer.from([0, 42, 255]))
        ${last}
      }`;
    writeFileSync(join(cwd, "server/check.mjs"), exercise('await (await save("saved")).path()'));
    execFileSync("sh", ["-ec", pack("downloads.bin", import.meta.dirname)], { cwd, env });
    const artifact = readFileSync(join(cwd, "downloads.bin"));
    const manifest = Schema.fromJsonString(Schema.Struct({ server: AppResources }));
    const { server } = Schema.decodeUnknownSync(manifest)(artifact.toString("utf8", 4, 4 + artifact.readUInt32BE(0)));
    assert.equal(server.downloads, true);
    assert.ok(server.checkedApi);
    for (const last of ['await (await save("changed")).path()', 'await (await save("pending")).cancel()']) {
      assert.match(failed(exercise(last)), /Every download must match a complete attachment for that visitor/);
    }
  });
}

async function packNested(prepare: string, build: string, pack: Pack) {
  const cwd = mkdtempSync(join(tmpdir(), "slop-nested-"));
  const env = packEnvironment(cwd);
  const git = (...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  const app = join(cwd, "apps/reading-room");
  const library = join(cwd, "packages/copy");
  const packageFile = (path: string, contents: object) => writeFileSync(join(path, "package.json"), JSON.stringify(contents));
  try {
    git("init", "--quiet");
    mkdirSync(join(app, "server/migrations"), { recursive: true });
    mkdirSync(library, { recursive: true });
    writeFileSync(join(cwd, "pnpm-workspace.yaml"), 'packages: ["apps/*", "packages/*"]\n');
    packageFile(cwd, { private: true, scripts: { build: "exit 1" } });
    packageFile(library, { name: "@club/copy", version: "1.0.0", scripts: { build: "printf 'Reading room' > heading" } });
    packageFile(app, {
      name: "@club/room", dependencies: { "@club/copy": "workspace:*" },
      scripts: { "build:web": "node build.mjs", "build:worker": "mkdir -p dist/server && cp server/room.mjs dist/server/worker.js" },
    });
    writeFileSync(join(cwd, "slop.project.json"), JSON.stringify({
      server: true, shared: true, apiChecks: [
        { story: "List books", method: "GET", path: "/api/books", status: 200 },
        { story: "Add a book", method: "POST", path: "/api/books", status: 201 },
        { story: "Reject blanks", method: "POST", path: "/api/books", status: 400 },
      ],
    }));
    writeFileSync(join(app, "build.mjs"), `import fs from "node:fs"
      fs.mkdirSync("dist/web", { recursive: true })
      const heading = fs.readFileSync("../../packages/copy/heading", "utf8")
      fs.writeFileSync("dist/web/index.html", fs.readFileSync("index.html", "utf8").replace("TITLE", heading))
    `);
    writeFileSync(join(app, "index.html"), `<h1>TITLE</h1><button>Add book</button><ol></ol><script>
      async function load() {
        const all = await (await fetch("/api/books")).json()
        const books = all.map(book => Object.assign(document.createElement("li"), { textContent: book.title }))
        document.querySelector("ol").replaceChildren(...books)
      }
      document.querySelector("button").onclick = async () => {
        await fetch("/api/books", { method: "POST", body: "A Wizard of Earthsea" })
        await load()
      }
      load()
    </script>`);
    writeFileSync(join(app, "server/room.mjs"), `export default { async fetch(request, { CATALOG, ASSETS }) {
      if (new URL(request.url).pathname !== "/api/books") return ASSETS.fetch(request)
      if (request.method === "POST") {
        const title = (await request.text()).trim()
        if (!title) return new Response(null, { status: 400 })
        await CATALOG.prepare("INSERT INTO books(title) VALUES (?)").bind(title).run()
        return Response.json({ title }, { status: 201 })
      }
      return Response.json((await CATALOG.prepare("SELECT title FROM books ORDER BY id").all()).results)
    } }`);
    writeFileSync(join(app, "server/resources.json"), JSON.stringify({ database: "CATALOG" }));
    writeFileSync(join(app, "server/migrations/0001_books.sql"), "CREATE TABLE books(id INTEGER PRIMARY KEY, title TEXT NOT NULL);");
    writeFileSync(join(app, "server/check.mjs"), `import assert from "node:assert/strict"
      export default async function check(request, { page, open }) {
        await page.getByRole("heading", { name: "Reading room" }).waitFor()
        assert.equal((await request("/api/books", { method: "POST", body: " " })).status, 400)
        assert.equal((await request("/api/books", { method: "POST", body: "Kindred" })).status, 201)
        await page.getByRole("button", { name: "Add book" }).click()
        await page.getByText("A Wizard of Earthsea").waitFor()
        const visitor = await open()
        await visitor.getByText("A Wizard of Earthsea").waitFor()
        assert.deepEqual(await (await request("/api/books")).json(), [{ title: "Kindred" }, { title: "A Wizard of Earthsea" }])
      }`);
    git("add", ".");
    git("-c", "user.email=preview@example.invalid", "-c", "user.name=Preview", "commit", "--quiet", "-m", "Nested web and Worker");
    const sha = git("rev-parse", "HEAD");
    mkdirSync(join(cwd, "dist"));
    writeFileSync(join(cwd, "dist/index.html"), "Stale root");
    await promisify(execFile)("sh", ["-ec", [prepare, build, pack("books.bin", import.meta.dirname)].join("\n")], { cwd, env });
    git("diff", "--quiet", "HEAD");
    assert.equal(readFileSync(join(cwd, "dist/index.html"), "utf8"), "Stale root");
    packageFile(library, { scripts: { "build:web": "exit 1" } });
    const ambiguous = spawnSync("sh", ["-ec", build], { cwd, env, encoding: "utf8" });
    assert.notEqual(ambiguous.status, 0);
    assert.ok(ambiguous.stderr.includes("SLOP_SERVER:appWorkspace"));
    return { sha, artifact: readFileSync(join(cwd, "books.bin")) };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

export function checkUnverifiedSubmission(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ dist, failed, requirements }) => {
    writeFileSync(requirements, JSON.stringify({ server: true }));
    const submit = `export default async (request, site) => {
      await request("/api/posts", { method:"POST", body:"Written" })
      await request("/api/posts")
      await site.page.evaluate(() => fetch("/api/posts", {method:"POST",credentials:"omit"}))
    }`;
    failed(submit, "serverInteraction");
    writeFileSync(join(dist, "index.html"), "<h1>Preview</h1><script>throw Error('private diagnostic')</script>");
    assert.ok(!failed(submit, "serverClient").includes("private diagnostic"));
    writeFileSync(join(dist, "index.html"), "<h1>Preview</h1>");
  });
}

export function checkTransientMemory(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ cwd, dist, env }) => {
    writeFileSync(join(dist, "_worker.js"), `const posts = [];
      export default { async fetch(request, env) {
        if (!new URL(request.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
        await env.DB.prepare("CREATE TABLE IF NOT EXISTS empty_items (id INTEGER)").run();
        if (request.method === "POST") posts.push(await request.text());
        return Response.json(posts);
      } }`);
    writeFileSync(join(cwd, "server/check.mjs"), `import assert from "node:assert/strict";
      export default async request => {
        await request("/api/posts", { method:"POST", body:"A post" });
        assert.deepEqual(await (await request("/api/posts")).json(), ["A post"]);
      }`);
    const transient = spawnSync("sh", ["-ec", pack("memory.bin", import.meta.dirname)], { cwd, env, encoding: "utf8" });
    assert.notEqual(transient.status, 0);
    assert.match(transient.stderr, /SLOP_SERVER:serverPersistence/);
  });
}

export async function packWorkspace(prepare: string, build: string, pack: Pack) {
  const [nested, web] = await Promise.all([
    packNested(prepare, build, pack),
    Promise.resolve().then(() => packWeb(prepare, pack)),
  ]);
  return { ...web, nested };
}

function packWeb(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ cwd, dist, sha, env }) => {
    writeFileSync(join(dist, "first.png"), Buffer.alloc(5 * 1024 * 1024, 0xff));
    writeFileSync(join(dist, "second.png"), Buffer.alloc(4 * 1024 * 1024, 0x80));
    writeFileSync(join(cwd, "server/check.mjs"), `import { strict as assert } from "node:assert";
      export default async function check(request) {
        await request("/api/posts", { method: "POST", body: "Published" });
        assert.deepEqual(await (await request("/api/posts")).json(), [{ body: "Published" }]);
      }`);
    execFileSync("sh", ["-ec", pack("site.bin", import.meta.dirname)], { cwd, env });
    return { sha, artifact: readFileSync(join(cwd, "site.bin")) };
  });
}

export function packPreviewReads(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ cwd, sha, env, requirements }) => {
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [
      { story: "Read posts", method: "GET", path: "/api/posts", status: 200 },
      { story: "Record visits", method: "GET", path: "/api/visits", status: 200 },
      { story: "Create a post", method: "POST", path: "/api/posts", status: 200 },
    ] }));
    writeFileSync(join(cwd, "server/check.mjs"), `import assert from "node:assert/strict"
      export default async (request, site) => {
        await request("/api/posts", { headers: { "accept-language": "fr" } })
        const csv = await request("/api/visits", { headers: { accept: "text/csv" } })
        assert.equal(csv.headers.get("content-type"), "text/csv")
        assert.equal((await request("/api/visits")).status, 200)
        assert.deepEqual(await (await request("/api/posts")).json(), [{body:"Visited"}])
        const posts = await site.page.evaluate(async () => {
          await fetch("/api/posts", {method:"POST", body:"Published"})
          return (await fetch("/api/posts")).json()
        })
        assert.deepEqual(posts, [{body:"Visited"},{body:"Published"}])
      }`);
    execFileSync("sh", ["-ec", pack("visits.bin", import.meta.dirname)], { cwd, env });
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [
      { story: "Read the summary", method: "GET", path: "/api/summary", status: 200 },
      { story: "Read activity", method: "GET", path: "/api/activity", status: 200 },
      { story: "Read history", method: "GET", path: "/api/history", status: 200 },
      { story: "Create a post", method: "POST", path: "/api/posts", status: 200 },
      { story: "Read posts", method: "GET", path: "/api/posts", status: 200 },
    ] }));
    writeFileSync(join(cwd, "server/check.mjs"), `import assert from "node:assert/strict"
      export default async (request, site) => {
        assert.deepEqual(await (await request("/api/history")).json(), [])
        const [activity, summary] = await Promise.all([request("/api/activity"), request("/api/summary")])
        assert.ok(summary.headers.get("content-type")?.startsWith("application/json"))
        assert.ok(![...summary.headers.keys()].some(name => name.startsWith("x-slop-check-")))
        assert.deepEqual(await activity.json(), [])
        assert.deepEqual(await summary.json(), [])
        const posts = await site.page.evaluate(async () => {
          await fetch("/api/posts", {method:"POST", body:"Published"})
          const response = await fetch("/api/posts")
          if (!response.headers.get("content-type")?.startsWith("application/json") ||
              [...response.headers.keys()].some(name => name.startsWith("x-slop-check-"))) throw new Error("Unexpected browser response headers")
          return response.json()
        })
        assert.deepEqual(posts, [{body:"Published"}])
      }`);
    execFileSync("sh", ["-ec", pack("ordered.bin", import.meta.dirname)], { cwd, env });
    return {
      sha,
      visits: readFileSync(join(cwd, "visits.bin")),
      ordered: readFileSync(join(cwd, "ordered.bin")),
    };
  });
}

export function packDatabaseChecks(prepare: string, pack: Pack) {
  return withWorkspace(prepare, pack, ({ cwd, dist, sha, env, requirements, failed }) => {
    writeFileSync(requirements, JSON.stringify({ server: true, apiChecks: [rejectedPost] }));
    const conflict = failed(`import assert from "node:assert/strict"
      export default async request => {
        const response = await request("/api/posts?reserve", { method: "POST", body: "private-post" })
        assert.ok(![...response.headers.keys()].some(name => name.startsWith("x-slop-")))
        assert.equal(response.status, 201)
      }`);
    assert.ok(!/private-post|reserve|SQLITE|D1_ERROR|ON CONFLICT/.test(conflict));
    rmSync(requirements);
    const diagnostic = failed(`import { strict as assert } from "node:assert";
      export default async request => {
        await request("/api/posts", {method:"POST",body:"private text"})
        assert.equal((await request("/api/posts?token=private")).status, 401)
      }`);
    writeFileSync(join(cwd, "server/resources.json"), JSON.stringify({ postgres: "HYPERDRIVE", origins: ["SITE"] }));
    writeFileSync(join(dist, "_worker.js"), `import pg from ${JSON.stringify(realpathSync(new URL(import.meta.resolve("pg"))))};
      export default { async fetch(request, env) {
        if (!/^app-[a-f0-9]{32}--preview\\.slop\\.tech$/.test(new URL(env.SITE).host) || new URL(request.url).origin !== env.SITE) return new Response(null, {status:403});
        if (!new URL(request.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
        const client = new pg.Client({ connectionString: env.HYPERDRIVE.connectionString });
        await client.connect();
        try {
          if (request.method === "POST") {
            await client.query("CREATE TABLE posts (body TEXT NOT NULL)");
            await client.query("INSERT INTO posts VALUES ($1)", [await request.text()]);
            return Response.json({saved:true}, { status:201 });
          }
          return Response.json((await client.query("SELECT * FROM posts")).rows);
        } finally { await client.end() }
      } }`);
    writeFileSync(join(cwd, "server/check.mjs"), `import assert from "node:assert/strict";
      export const testOrigin = "https://journal.example.org";
      export default async request => {
        assert.equal((await request("/api/posts", {method:"POST", body:"A post"})).status, 201);
        assert.deepEqual(await (await request("/api/posts")).json(), [{body:"A post"}]);
      }`);
    execFileSync("sh", ["-ec", pack("postgres.bin", import.meta.dirname)], { cwd, env });
    return { sha, postgres: readFileSync(join(cwd, "postgres.bin")), diagnostic, conflict };
  });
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
  const downloads = new Set<string>();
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
      const bytes = readFileSync(archive(sandbox));
      downloads.add(createHash("sha256").update(bytes).digest("hex"));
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
      assert.isTrue(downloads.has(digest), "The archive was never downloaded");
    },
    async conflict(undo: unknown) {
      const next = commit("index.html", "conflicting work");
      await expect(recover(undo, "stale")).rejects.toMatchObject({ code: 1 });
      assert.equal(git("branch", "--list", "thread/stale"), "");
      return next;
    },
  };
}

// spec/checks/index.md, "Story: Check every change"
function verifyInBoat(fault: "explorerPage" | "endOfModule" | "mixedTest" | "nestedTest" | "ambiguousTest" | "noTestLocation" | "explorerTimeout" | "explorerReload" | "explorerEmpty" | "explorerConsole" | "importFinding" | "listResponse" | "mixedExplorer") {
  const cwd = mkdtempSync(join(tmpdir(), "slop-explore-"));
  try {
    const browser = {
      stage: "explore", ok: false, summary: fault === "explorerConsole" ? "index.html: the page breaks noConsoleErrors (pnpm run dev)" : "Bombadil could not explore the page (exit 1)",
      detail: fault === "explorerConsole" ? "noConsoleErrors was violated:\nconsoleErrors = private-request" : fault === "explorerTimeout" ? "timed out waiting for response for Page.captureScreenshot" :
        fault === "explorerEmpty" ? "00:00.000 Reloading page\n00:00.493 Waiting\nError: no actions available" :
        fault === "importFinding" ? [
          'server/index.mjs:1:20: ERROR: No matching export in "private-source" for import "private-name"',
          'server/index.mjs:1:20: ERROR: No matching export in "private-source" for import "private-name"',
          'server/index.mjs:1:999: ERROR: No matching export in "private-source"',
          'server/index.mjs:4:2: ERROR: No matching export in "private-source"',
          'server/index.mjs:2:7: ERROR: Could not resolve "private-dependency"',
        ].join("\n") :
        "00:04.233 Clicking button\n00:05.444 Reloading page\n[2026 WARN bombadil_browser::browser] quiescence timer fired\n00:05.446 Waiting\nError: no actions available\n",
    };
    const violation = { stage: "explore", ok: false, summary: "noUncaughtExceptions", detail: "Uncaught TypeError: response.map is not a function" };
    const failures = fault === "mixedExplorer" ? [browser, violation] : [fault === "listResponse" ? violation : browser];
    const results = ["model", "always", "replay", "types", "proof", "tests"].map(stage => ({ stage, ok: true }));
    const nested = fault === "nestedTest" || fault === "ambiguousTest";
    const testFailure = nested || fault === "mixedTest" || fault === "noTestLocation";
    if (testFailure) {
      mkdirSync(join(cwd, "test"));
      if (nested) {
        mkdirSync(join(cwd, "apps/reader.web/test"), { recursive: true });
        writeFileSync(join(cwd, "apps/reader.web/test/board.test.ts"), '\nit("wait for messages", async () => await next())');
      }
      writeFileSync(join(cwd, "test/board.test.ts"), [
        'it("wait for messages", async () => await receive())',
        'it("list the rooms", () => expect(rooms).toHaveLength(2))',
      ].join("\n"));
    }
    if (fault === "importFinding") {
      mkdirSync(join(cwd, "server"));
      writeFileSync(join(cwd, "server/index.mjs"), [
        '/* 🎉 */ import { createClient } from "local-module";',
        'import "missing-dependency";',
      ].join("\n"));
    }
    if (fault === "endOfModule") {
      mkdirSync(join(cwd, "server"));
      writeFileSync(join(cwd, "server/index.mjs"), "export default { async fetch() {\n  return Response.json([])\n}\n");
    }
    if (testFailure || fault === "importFinding" || fault === "endOfModule") {
      const git = (...args: string[]) => execFileSync("git", args, { cwd, stdio: "pipe" });
      git("init", "-q");
      if (nested) git("add", "apps/reader.web/test/board.test.ts");
      git("add", testFailure ? "test/board.test.ts" : "server/index.mjs");
      git("-c", "user.name=Tester", "-c", "user.email=test@example.invalid", "-c", "commit.gpgSign=false", "commit", "-qm", "Board");
    }
    const detail = [
      " FAIL  node  " + (fault === "nestedTest" ? "apps/reader.web/" : "") + "test/board.test.ts > " + (nested || fault === "mixedTest" ? "wait for messages" : "board > wait for messages"),
      " TimeoutError: Test timed out",
      " FAIL  node  test/board.test.ts > list the rooms",
      " AssertionError: private expected value",
      " ❯ test/board.test.ts:2:30",
    ].join("\n");
    const report = fault === "explorerPage" ? { ok: true, results } : { ok: false, results: fault === "endOfModule"
      ? [...results.slice(0, 3), { stage: "types", ok: false, summary: "Syntax error", detail: "server/index.mjs(4,1): error TS1005: '}' expected." }]
      : testFailure
      ? [...results.slice(0, -1), { stage: "tests", ok: false, summary: "Tests failed", detail, where: nested ? "apps/reader.web" : undefined }]
      : [...results, ...failures] };
    const writeReport = (receipt: { readonly ok: boolean; readonly results: readonly unknown[] }) => writeFileSync(join(cwd, "spec.mjs"), `import fs from "node:fs"
      if (process.argv[2] === "conformance") process.exit(0)
      fs.appendFileSync("attempts", "+")
      const seconds = fs.statSync("attempts").size === 1 ? 2 : 5
      for (const phase of ["generation", "simulation", "replay", "types", "proof", "tests", "explore"]) console.error(" " + phase + " " + seconds + "s")
      console.log(JSON.stringify(${JSON.stringify(receipt)}))
      process.exitCode = ${receipt.ok ? 0 : 1}`);
    const verify = () => spawnSync(process.execPath, ["--input-type=module"], {
      cwd, encoding: "utf8", input: `import fs from "node:fs"
        import { spawnSync } from "node:child_process"
        ${applicationVerificationSource}
        const report = await verifyApplication(["./spec.mjs"], ${JSON.stringify(import.meta.dirname)})
        console.log(JSON.stringify(report))
        if (!report.ok) process.exitCode = 1`,
    });
    writeReport(report);
    const run = verify();
    assert.equal(run.status, 1, run.stderr);
    assert.equal(readFileSync(join(cwd, "attempts"), "utf8"), testFailure || fault === "endOfModule" || fault === "importFinding" || fault === "explorerPage" || fault === "explorerEmpty" || fault === "explorerConsole" || failures.includes(violation) ? "+" : "++");
    assert.notInclude(run.stdout, "private expected value");
    assert.notInclude(run.stdout, "private-");
    if (fault === "explorerPage") {
      const observed = (where: string | undefined, matches: boolean) => {
        writeReport({ ok: true, results: [...results, { stage: "explore", ok: true, where }] });
        const checked = verify();
        assert.equal(checked.status, matches ? 0 : 1, checked.stderr || checked.stdout);
        if (!matches) assert.include(checked.stdout, '"issue":"explorerPage"');
      };
      observed(undefined, true);
      observed("index.html", true);
      observed("packages/docs", false);
      mkdirSync(join(cwd, "apps/reading-room"), { recursive: true });
      writeFileSync(join(cwd, "apps/reading-room/package.json"), JSON.stringify({ scripts: { "build:web": "vite build" } }));
      observed("packages/docs", false);
      observed("index.html", false);
      observed("apps/reading-room", true);
    }
    return { success: false, exitCode: 1, stdout: run.stdout };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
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
    generations: number;
    networkWrites: number[];
    networkFailure?: "denied" | "pending" | "mismatch";
    generating?: boolean;
    verifying?: string | undefined;
    rules?: typeof RuleEvidenceList.Type | undefined;
    loseGenerationStart?: boolean;
    serverFailure?: string;
    sandboxState?: "provisioning" | "idle" | "running";
    typeError?: { summary: string; compiler: typeof CompilerFinding.Type };
    failure?: "network" | "transport" | "timeout" | "invalidReport" | "source" | "explore" | "contradiction" | "listResponse" | "explorerPage" | "explorerTimeout" | "explorerReload" | "explorerEmpty" | "explorerConsole" | "mixedExplorer" | "mixedTest" | "nestedTest" | "ambiguousTest" | "noTestLocation" | "staleSpec" | "unproved" | "staleLockfile" | "testFinding" | "wrongTestStage" | "importFinding" | "wrongImportStage" | "endOfModule";
    moveDraft?: boolean;
    dropMirrorConfirmation: boolean;
    mirrorAttempts: number;
    duringProvision?: () => Promise<void>;
    retrySetup?: boolean;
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
  } = { commands, sha, disposed: 0, created: 0, generations: 0, networkWrites: [], tokens, failNextCommand: false, dropMirrorConfirmation: false, mirrorAttempts: 0, oauthExchanges: 0, githubAdmin: true, githubInstallation: 1, githubExists: true, githubRepositoryId: 42, githubDefaultBranch: "main", githubCreates: 0, statuses: [] };
  const sandboxes = new Map<string, { readonly settings: typeof BoatCreate.Type & { createdAt: string }; remainingSeconds: number; allow?: ReadonlyArray<string> }>();
  const processes = new Map<number, { sandboxId: string; processId: number; mode: string; command: string; generation: boolean; output: Record<string, unknown> }>();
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
    if (id && !box) return Response.json({ ok: false, type: "sandbox.error", code: "not_found" }, { status: 404 });
    if (box && path.endsWith("/network")) {
      const writing = request.method === "PUT";
      if (writing) {
        observations.networkWrites.push(commands.length);
        if (observations.networkFailure === "denied") return Response.json({ ok: false }, { status: 403 });
        const policy = Schema.decodeUnknownSync(Schema.Struct({ mode: Schema.Literal("allow"), allow: Schema.Array(Schema.String) }))(await request.json());
        assert.include(policy.allow, "registry.npmjs.org");
        box.allow = observations.networkFailure === "mismatch" ? [...policy.allow, "outside.example"] : policy.allow;
      } else assert.equal(request.method, "GET");
      return Response.json({
        ok: true, type: writing ? "network.updated" : "network.info",
        network: { mode: box.allow ? "allow" : "open", allow: box.allow ?? [], status: !box.allow ? "none" : writing && observations.networkFailure === "pending" ? "pending" : "enforced" },
      });
    }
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
    if (box && path.endsWith("/command-history")) {
      const q = new URL(request.url).searchParams.get("q");
      const matches = Array.from(processes.values()).filter(item => item.sandboxId === id && q && item.command.includes(q));
      return Response.json({ ok: true, type: "command.list", commands: matches, nextCursor: null });
    }
    const processId = Number(/\/commands\/(\d+)$/.exec(path)?.[1]);
    if (box && processId) {
      const current = processes.get(processId);
      if (!current || current.sandboxId !== id) return Response.json({}, { status: 404 });
      const tail = Number(new URL(request.url).searchParams.get("tailBytes"));
      assert.isTrue(Number.isSafeInteger(tail) && tail > 0);
      const verify = current.command.includes("check --frozen --json --timings");
      const running = Boolean(current.generation && observations.generating) || (verify && observations.verifying !== undefined);
      const started = Date.now() - (current.generation && observations.generating === false ? 46 * 60_000 : 500);
      return Response.json({
        type: "command.status", known: true, processId, command: current.command, startedAt: new Date(started).toISOString(),
        status: running ? "running" : "exited", running, success: true, stdout: "",
        stderr: running ? (verify ? observations.verifying : "SLOP_PHASE Browser\n") : "",
        ...running ? { exitCode: null } : {
          exitCode: 0, finishedAt: new Date().toISOString(), ...current.output,
          stdout: typeof current.output.stdout === "string" ? Buffer.from(current.output.stdout).subarray(-tail).toString() : "",
        },
      });
    }
    if (box && path.endsWith("/commands")) {
      const command = Schema.decodeUnknownSync(BoatCommand)(await request.json());
      assert.isTrue(Boolean(command.timeoutSeconds) !== Boolean(command.detached));
      commands.push(command);
      function respond(output: Record<string, unknown>) {
        if (!command.detached || !id) return Response.json(output);
        const processId = commands.length;
        const generation = /^node \S+ gen$/m.test(command.command);
        if (generation) observations.generations += 1;
        processes.set(processId, { processId, mode: "detached", sandboxId: id, command: command.command, generation, output });
        if (generation && observations.loseGenerationStart) {
          observations.loseGenerationStart = false;
          return Response.json({}, { status: 503 });
        }
        return Response.json({ type: "command.started", success: true, processId });
      }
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
      if (observations.retrySetup) {
        observations.retrySetup = false;
        return Response.json({}, { status: 503 });
      }
      box.remainingSeconds -= command.timeoutSeconds ?? 1;
      if (observations.failNextCommand || box.remainingSeconds <= 0) {
        observations.failNextCommand = false;
        return respond({ success: false, exitCode: 1, timedOut: box.remainingSeconds <= 0 });
      }
      if (observations.failure === "staleLockfile" && command.command.includes("SLOP_TOOLS")) {
        return respond({ success: false, exitCode: 1, stderr: "SLOP_SETUP:staleLockfile" });
      }
      if (command.command.includes("check --frozen --json --timings")) {
        const during = observations.duringCheck;
        observations.duringCheck = undefined;
        await during?.(commands.length);
        const ok = observations.typeError === undefined;
        const results = ["generation", "simulation", "replay", "types", "proof", "tests", "explore"]
          .slice(0, ok ? 7 : 4)
          .map((phase) => phase === "types" && !ok ? { phase, ok, seconds: 1, ...observations.typeError } : { phase, ok: true, seconds: 1 });
        if (observations.failure === "wrongImportStage") {
          const index = 3;
          const compiler = {
            file: "b".repeat(64), line: 1, column: 10, code: "ESBUILD_EXPORT",
            related: [{ line: 2, column: 10, code: "ESBUILD_EXPORT" }],
          };
          return respond({ success: false, exitCode: 1, stdout: JSON.stringify({
            ok: false, results: [...results.slice(0, index), { ...results[index], ok: false, compiler }],
          }) });
        }
        if (observations.failure === "testFinding" || observations.failure === "wrongTestStage") {
          const index = observations.failure === "testFinding" ? 5 : 3;
          const testFinding = { file: "a".repeat(64), line: 26, reason: "generatedOnly" };
          return respond({ success: false, exitCode: 1, stdout: JSON.stringify({
            ok: false, results: [...results.slice(0, index), { ...results[index], ok: false, testFinding }],
          }) });
        }
        if (observations.failure === "explorerPage" || observations.failure === "endOfModule" || observations.failure === "importFinding" || observations.failure === "explorerEmpty" || observations.failure === "explorerConsole" ||
            observations.failure === "mixedTest" || observations.failure === "nestedTest" || observations.failure === "ambiguousTest" || observations.failure === "noTestLocation" ||
            observations.failure === "mixedExplorer" || observations.failure === "listResponse" ||
            observations.failure === "explorerTimeout" || observations.failure === "explorerReload") {
          assert.include(command.command, applicationVerificationSource);
          return respond(verifyInBoat(observations.failure));
        }
        if (observations.failure === "staleSpec" || observations.failure === "unproved") {
          const index = observations.failure === "unproved" ? 4 : 6;
          return respond({ success: false, exitCode: 1, stdout: JSON.stringify({
            ok: false, results: [...results.slice(0, index), { ...results[index], ok: false, issue: observations.failure }],
          }) });
        }
        if (observations.failure === "contradiction") return respond({ success: true, exitCode: 1, stdout: JSON.stringify({ ok: true, results }) });
        if (observations.failure === "explore") {
          return respond({ success: true, exitCode: 1, stdout: JSON.stringify({
            ok: false, results: [...results.slice(0, 6), { phase: "explore", ok: false, seconds: 16 }],
          }) });
        }
        if (observations.failure === "invalidReport") {
          return respond({ success: false, exitCode: 1, stdout: JSON.stringify({ ok: false, results }), stderr: "TS2307" });
        }
        return respond({ success: ok, exitCode: ok ? 0 : 1, stdout: JSON.stringify({ ok, results, rules: observations.rules }) });
      }
      if (command.command.includes("SLOP_PACK") && observations.serverFailure) {
        return respond({ success: false, exitCode: 65, stderr: observations.serverFailure });
      }
      if (command.command.includes("SLOP_PACK") && observations.failure) {
        if (observations.failure === "transport") return Response.json({ error: "refused" }, { status: 403 });
        return respond({
          success: false, exitCode: 1, timedOut: observations.failure === "timeout", egressBlocked: observations.failure === "network",
        });
      }
      return respond({ success: true, exitCode: 0 });
    }
    if (id && request.method === "DELETE") {
      sandboxes.delete(id);
      observations.disposed += 1;
      return Response.json({ ok: true, type: "sandbox.deleting", operation: { targetId: id, status: "completed" } }, { status: 202 });
    }
    if (box && request.method === "GET") return Response.json({ ok: true, type: "sandbox.info", sandbox: { id, ...box.settings, state: "idle" } });
    const create = { ...Schema.decodeUnknownSync(BoatCreate)(await request.json()), createdAt: new Date().toISOString() };
    assert.strictEqual(create.noEnv, true);
    observations.created += 1;
    const sandboxId = `bx_fixture_${observations.created}`;
    sandboxes.set(sandboxId, { settings: create, remainingSeconds: create.ttlSeconds });
    const during = observations.duringProvision;
    observations.duringProvision = undefined;
    await during?.();
    return Response.json({ ok: true, type: "sandbox.created", sandbox: { id: sandboxId, ...create, state: observations.sandboxState ?? "ready" } });
  });
  return { observations, restore: () => fetch.mockRestore() };
}

export async function checksInstallation(endpoints: { readonly github: string; readonly clock: string }, workflow: string) {
  const apiUrl = endpoints.github;
  const root = apiUrl.replace(/\/github$/, "");
  const fixture = async (path: string, body?: unknown, authorization?: string, method = body ? "POST" : "GET") => {
    const response = await fetch(path, {
      method,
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
    await git("branch", "thread/review");
    await git("branch", "thread/test");
    await git("branch", "thread/invalid-test");
    await git("branch", "thread/invalid");
    await git("branch", "thread/timeout");
    await git("branch", "thread/deadline");
    await git("branch", "thread/invalid-deadline");
    const basic = Buffer.from("x-access-token:" + token).toString("base64");
    await git("-c", "http.extraHeader=Authorization: Basic " + basic, "push", "--all", repository.clone_url);
    const { id } = Schema.decodeUnknownSync(Schema.Struct({ id: Schema.Int }))(
      await control("workflow", { owner: "tidewater", repo: "ship", path, inputs, required: inputs }),
    );
    return {
      main, branch, token, apiUrl, control,
      writeWorkflow: async (source: string) => {
        const url = apiUrl + "/repos/" + repo + "/contents/" + path;
        const auth = "Bearer " + token;
        const object = Schema.Struct({ sha: Schema.NonEmptyString });
        const { sha } = Schema.decodeUnknownSync(object)(await fixture(url + "?ref=main", undefined, auth));
        const updated = await fixture(url, {
          message: "Update workflow", branch: "main", content: Buffer.from(source).toString("base64"), sha,
        }, auth, "PUT");
        return Schema.decodeUnknownSync(Schema.Struct({ commit: object }))(updated).commit.sha;
      },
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
