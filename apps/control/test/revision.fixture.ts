import { execFile, execFileSync, spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync, sign, verify, X509Certificate } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:https";
import { buffer } from "node:stream/consumers";
import { deviceCertificate, snapshotHost } from "@repo/cli";
import { nativeWorkflow } from "@vc/builds";
import { checksWorkflow } from "@vc/checks";
import { ApiChecks } from "@vc/kit";
import { join } from "node:path";
import { promisify } from "node:util";
import { assert, expect, vi } from "vitest";
import { Schema } from "effect";
import { chromium } from "playwright";
import { build } from "esbuild";

export const discussionProject = {
  requirements: "Members publish a post, follow each other and reply. Contributors upload private evidence. Only the owner can approve a submitted bounty.",
  apiChecks: [
    { story: "Publish a post", method: "POST", path: "/api/posts", status: 200 },
    { story: "Reject anonymous posts", method: "POST", path: "/api/posts", status: 401 },
    { story: "Follow another member", method: "POST", path: "/api/follow", status: 200 },
    { story: "Read the feed", method: "GET", path: "/api/feed", status: 200 },
    { story: "Attach evidence", method: "PUT", path: "/api/evidence", status: 204 },
    { story: "Keep evidence private", method: "GET", path: "/api/evidence", status: 404 },
    { story: "Submit work", method: "POST", path: "/api/submit", status: 200 },
    { story: "Refuse self-approval", method: "POST", path: "/api/approve", status: 409 },
    { story: "Approve work", method: "POST", path: "/api/approve", status: 200 },
  ] satisfies typeof ApiChecks.Type,
  resources: JSON.stringify({ buckets: ["EVIDENCE"], schedules: ["*/2 * * * *"], secrets: ["APP_KEY"], origins: ["SITE"],
    generatedKeys: ["SESSION_KEY"], settings: ["RUN_MODE"], sessionCookie: "__Host-discussion" }),
  migration: "CREATE TABLE jobs (minute INTEGER PRIMARY KEY, cron TEXT NOT NULL, site TEXT NOT NULL);",
  client: `import { useState } from "react"
    export default function App() {
      const [posts, update] = useState<string[]>([])
      async function refresh() {
        const result = await fetch("/api/posts?limit=10")
        update(await result.json())
      }
      async function publish() {
        const { token } = await (await fetch("/api/join", { method: "POST" })).json()
        await fetch("/api/posts", { method: "POST", headers: { "X-App-Token": token, "Content-Type": "application/json" }, body: JSON.stringify({ text: "First post" }) })
        await refresh()
      }
      return <main><button onClick={publish}>Publish</button><button onClick={refresh}>Read</button>{posts.map((text,i) => <p key={i}>{text}</p>)}</main>
    }`,
  schema: `export const schema = [
    "CREATE TABLE IF NOT EXISTS members (id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE)",
    "CREATE TABLE IF NOT EXISTS posts (id INTEGER PRIMARY KEY, author INTEGER, text TEXT, parent INTEGER)",
    "CREATE TABLE IF NOT EXISTS follows (reader INTEGER, author INTEGER, PRIMARY KEY (reader, author))",
    "CREATE TABLE IF NOT EXISTS bounty (id INTEGER PRIMARY KEY, owner INTEGER, contributor INTEGER, approved INTEGER NOT NULL DEFAULT 0)"
  ]`,
  server: `import { schema } from "./schema.mjs"
    export default {
      async scheduled({ scheduledTime, cron }, { DB, SITE }, ctx) {
        ctx.waitUntil(DB.prepare("INSERT INTO jobs VALUES (?,?,?)").bind(scheduledTime,cron,SITE).run())
      },
      async fetch(request,{DB, EVIDENCE, APP_KEY, SESSION_KEY, RUN_MODE, SITE}) {
      const url = new URL(request.url)
      if (!APP_KEY || SESSION_KEY?.length !== 64 || !RUN_MODE || !SITE) return new Response(null,{status:503})
      const cookie = request.headers.get("cookie")
      if ((cookie && !/^__Host-discussion=[a-f0-9-]+$/.test(cookie)) || request.headers.has("authorization") || request.headers.has("referer") ||
          url.pathname.includes("_slop") || request.headers.has("x-vc-session")) return new Response(null,{status:400})
      const path = url.pathname.slice(5)
      if (path === "session-proof") {
        const enc = new TextEncoder()
        const key = await crypto.subtle.importKey("raw",enc.encode(SESSION_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"])
        const proof = await crypto.subtle.sign("HMAC",key,enc.encode("discussion"))
        return new Response(Array.from(new Uint8Array(proof),n => n.toString(16).padStart(2,"0")).join(""))
      }
      if (path === "mode") return new Response(RUN_MODE)
      if (path === "ticks") return Response.json((await DB.prepare("SELECT * FROM jobs ORDER BY minute").all()).results)
      if (path === "events") return new Response(new ReadableStream({
        start(controller) { controller.enqueue(new TextEncoder().encode("data: connected\\n\\n")) }
      }), { headers: { "content-type": "text/event-stream" } })
      await DB.batch(schema.map(sql => DB.prepare(sql)))
      const sql = (text,...values) => DB.prepare(text).bind(...values)
      if (path === "join" && request.method === "POST") {
        const token = crypto.randomUUID()
        const member = await sql("INSERT INTO members(token) VALUES (?) RETURNING id", token).first()
        return Response.json({ token, id: member.id }, { headers: { "Set-Cookie": "__Host-discussion=" + token + "; HttpOnly; Secure; Path=/" } })
      }
      if (path === "posts" && request.method === "GET") {
        const limit = Number(url.searchParams.get("limit"))
        return Response.json((await sql("SELECT text FROM posts ORDER BY id LIMIT ?", limit).all()).results.map(p => p.text))
      }
      const member = await sql("SELECT id FROM members WHERE token=?",request.headers.get("x-app-token") ?? cookie?.split("=")[1] ?? "").first()
      if (!member) return new Response(null,{status:401})
      const actor = member.id
      if (path === "me" && request.method === "GET") return Response.json(actor)
      if (path === "me" && request.method === "DELETE") {
        await sql("DELETE FROM members WHERE id=?", actor).run()
        return new Response(null, { status: 204, headers: { "Set-Cookie": "__Host-discussion=; Max-Age=0; HttpOnly; Secure; Path=/" } })
      }
      if (path === "evidence") {
        const key = "private/" + actor
        if (request.method === "PUT") {
          const body = await request.text()
          if (!body || body.length > 4096) return new Response(null,{status:400})
          await EVIDENCE.put(key,body)
          return new Response(null, { status:204 })
        }
        const record = await EVIDENCE.get(key)
        return record ? new Response(record.body) : new Response(null,{status:404})
      }
      if (path === "feed" && request.method === "GET") {
        const rows = await sql("SELECT text FROM posts JOIN follows USING (author) WHERE reader=? ORDER BY id",actor).all()
        return Response.json(rows.results)
      }
      if (request.method !== "POST") return new Response(null,{status:405})
      const data = await request.json()
      if (path === "posts") return Response.json(await sql("INSERT INTO posts(author,text,parent) VALUES (?,?,?) RETURNING id",actor,data.text,data.parent ?? null).first())
      if (path === "follow") return Response.json(await sql("INSERT INTO follows VALUES (?,?) RETURNING reader",actor,data.author).first())
      if (path === "offer") return Response.json(await sql("INSERT INTO bounty(owner) VALUES (?) RETURNING id",actor).first())
      if (path === "submit" || path === "approve") {
        const row = path === "submit"
          ? await sql("UPDATE bounty SET contributor=? WHERE id=? AND owner!=? AND contributor IS NULL RETURNING id",actor,data.id,actor).first()
          : await sql("UPDATE bounty SET approved=1 WHERE id=? AND owner=? AND contributor IS NOT NULL AND approved=0 RETURNING id",data.id,actor).first()
        return row ? Response.json(row) : new Response(null,{status:409})
      }
      return new Response(null,{status:404})
    } }`,
  check: `import assert from "node:assert/strict"
    export const testBindings = { RUN_MODE: "discussion" }
    export default async function check(request, site) {
      assert.equal(await (await request("/api/mode")).text(), "discussion")
      assert.deepEqual(await (await request("/api/ticks")).json(), [])
      const post = (name, token, value) => request("/api/"+name,{ method: "POST", headers: { "x-app-token": token ?? "" }, body: JSON.stringify(value) })
      const writer = await (await post("join")).json()
      const reader = await (await post("join")).json()
      const browser = request.session()
      const registration = await browser("/api/join", {method:"POST"})
      assert.equal(registration.headers.get("set-cookie"), null)
      assert.equal(await (await browser("/api/me")).json(), (await registration.json()).id)
      assert.equal((await request.session()("/api/me")).status,401)
      assert.equal((await browser("/api/me",{method:"DELETE"})).status,204)
      assert.equal((await browser("/api/me")).status,401)
      const entry = await (await post("posts",writer.token,{ text: "Hello" })).json()
      assert.equal((await post("posts",null,{ text: "Spoof" })).status, 401)
      await post("follow", reader.token, { author: writer.id })
      await post("posts", reader.token, { text: "Hi", parent: entry.id })
      assert.deepEqual(await (await request("/api/feed", { headers: { "x-app-token": reader.token } })).json(), [{ text: "Hello" }])
      assert.deepEqual(await (await request("/api/posts?limit=2")).json(), ["Hello","Hi"])
      const bounty = await (await post("offer",writer.token,{})).json()
      const headers = { "x-app-token": reader.token }
      assert.equal((await request("/api/evidence",{ method:"PUT", headers, body: "review attachment" })).status,204)
      assert.equal((await request("/api/evidence",{ headers: { "x-app-token": writer.token } })).status,404)
      assert.equal(await (await request("/api/evidence",{ headers })).text(),"review attachment")
      assert.equal((await post("submit",reader.token,bounty)).status,200)
      assert.equal((await post("approve",reader.token,bounty)).status,409)
      assert.deepEqual((await Promise.all([post("approve",writer.token,bounty),post("approve",writer.token,bounty)])).map(r => r.status).sort(), [200,409])
      const visitor = await site.open()
      const subscription = await visitor.evaluateHandle(async () => {
        const events = new EventSource("/api/events")
        const first = await new Promise((resolve, reject) => {
          events.onmessage = event => resolve(event.data)
          events.onerror = () => reject(new Error("Could not subscribe"))
        })
        if (first !== "connected") throw new Error("Unexpected subscriber response")
        return events
      })
      await site.page.getByRole("button", {name:"Publish"}).click()
      await site.page.getByText("First post", {exact:true}).waitFor()
      await subscription.evaluate(events => events.close())
      await visitor.reload()
      await visitor.getByRole("button", {name:"Read"}).click()
      await visitor.getByText("First post", {exact:true}).waitFor()
      assert.equal(await visitor.evaluate(async () => (await fetch("/api/me")).status), 401)
    }`,
};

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
    const plan = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({ apiChecks: ApiChecks, requirements: Schema.String })))(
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
      await frame.getByText("First post").waitFor();
      assert.equal(await frame.evaluate<string>("document.cookie"), "");
      await frame.evaluate<void>("history.pushState(null, '', '/posts/1')");
      assert.equal(frame.url(), root + "posts/1");
      const detail = await frame.goto(root + "posts/1");
      assert.strictEqual(detail?.status(), 200);
      await frame.getByRole("button", { name: "Read" }).click();
      await frame.getByText("First post").waitFor();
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
    await author.getByRole("button", { name: "Publish" }).click();
    await author.getByText("First post").waitFor();
    const reader = await open();
    await reader.getByRole("button", { name: "Read" }).click();
    await reader.getByText("First post").waitFor();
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
  labels: Schema.optionalKey(Schema.Struct({ slop: Schema.NonEmptyString })),
  noEnv: Schema.Literal(true),
  ttlSeconds: Schema.Int.check(Schema.isGreaterThan(0)),
});

export function packWorkspace(prepare: string, pack: (outputPath: string, tools: string) => string) {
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
    writeFileSync(join(dist, "_worker.js"), `import { publish } from "./notify.js";
      export default { async fetch(request, { DB, ASSETS }) {
        if (!new URL(request.url).pathname.startsWith("/api/")) return ASSETS.fetch(request);
        await DB.prepare("CREATE TABLE IF NOT EXISTS posts (body TEXT)").run();
        if (request.method === "POST") await publish(DB, await request.text());
        return Response.json((await DB.prepare("SELECT body FROM posts").all()).results);
      } }`);
    writeFileSync(join(dist, "notify.js"), `export const publish = (db, text) => db.prepare("INSERT INTO posts VALUES (?)").bind(text).run()`);
    mkdirSync(join(cwd, "server"));
    writeFileSync(join(cwd, "server/check.mjs"), `import { strict as assert } from "node:assert";
      export default async function check(request) {
        await request("/api/posts", { method: "POST", body: "Published" });
        assert.deepEqual(await (await request("/api/posts")).json(), [{ body: "Published" }]);
      }`);
    execFileSync("sh", ["-ec", pack("site.bin", import.meta.dirname)], { cwd, env });
    const failed = (check: string, issue: "serverJourney" | "serverInteraction" | "serverClient" = "serverJourney") => {
      writeFileSync(join(cwd, "server/check.mjs"), check);
      const result = spawnSync("sh", ["-ec", pack("failed.bin", import.meta.dirname)], { cwd, env, encoding: "utf8" });
      assert.notEqual(result.status, 0);
      assert.ok(result.stderr.includes("SLOP_SERVER:" + issue), result.stderr.slice(-500));
      return result.stderr;
    };
    failed(`export default async request => { await request("/api/posts"); await request("/api/posts") }`);
    failed(`export default async request => { await request("/api/posts", {headers:{cookie:"vc_session=private"}}) }`);
    const requirements = join(cwd, "slop.project.json");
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
    rmSync(requirements);
    const diagnostic = failed(`import { strict as assert } from "node:assert";
      export default async request => {
        await request("/api/posts", {method:"POST",body:"private text"})
        assert.equal((await request("/api/posts?token=private")).status, 401)
      }`);
    writeFileSync(join(dist, "_worker.js"), `const posts = [];
      export default { async fetch(request, env) {
        if (!new URL(request.url).pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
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
    return {
      sha: git("rev-parse", "HEAD"), artifact: readFileSync(join(cwd, "site.bin")),
      postgres: readFileSync(join(cwd, "postgres.bin")), diagnostic,
    };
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
    generations: number;
    generating?: boolean;
    loseGenerationStart?: boolean;
    serverFailure?: string;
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
  } = { commands, sha, disposed: 0, created: 0, generations: 0, tokens, failNextCommand: false, dropMirrorConfirmation: false, mirrorAttempts: 0, oauthExchanges: 0, githubAdmin: true, githubInstallation: 1, githubExists: true, githubRepositoryId: 42, githubDefaultBranch: "main", githubCreates: 0, statuses: [] };
  const sandboxes = new Map<string, { readonly settings: typeof BoatCreate.Type; remainingSeconds: number }>();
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
    if (box && path.endsWith("/command-history")) {
      const q = new URL(request.url).searchParams.get("q");
      const matches = Array.from(processes.values()).filter(item => item.sandboxId === id && q && item.command.includes(q));
      return Response.json({ ok: true, type: "command.list", commands: matches, nextCursor: null });
    }
    const processId = Number(/\/commands\/(\d+)$/.exec(path)?.[1]);
    if (box && processId) {
      const current = processes.get(processId);
      if (!current || current.sandboxId !== id) return Response.json({}, { status: 404 });
      const running = Boolean(current.generation && observations.generating);
      const started = Date.now() - (current.generation && observations.generating === false ? 46 * 60_000 : 500);
      return Response.json({
        type: "command.status", known: true, processId, command: current.command, startedAt: new Date(started).toISOString(),
        status: running ? "running" : "exited", running, success: true, stdout: "", stderr: "",
        ...running ? { exitCode: null } : { exitCode: 0, finishedAt: new Date().toISOString(), ...current.output },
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
      box.remainingSeconds -= command.timeoutSeconds ?? 1;
      if (observations.failNextCommand || box.remainingSeconds <= 0) {
        observations.failNextCommand = false;
        return respond({ success: false, exitCode: 1, timedOut: box.remainingSeconds <= 0 });
      }
      if (command.command.includes("check --frozen --json --timings")) {
        const during = observations.duringCheck;
        observations.duringCheck = undefined;
        await during?.(commands.length);
        const ok = observations.typeError === undefined;
        const results = ["generation", "simulation", "replay", "types", "proof", "tests", "explore"]
          .map((phase) => phase === "types" && !ok ? { phase, ok, seconds: 1, summary: observations.typeError } : { phase, ok: true, seconds: 1 });
        if (observations.failure === "invalidReport") {
          return respond({ success: false, exitCode: 1, stdout: JSON.stringify({ ok: false, results }), stderr: "TS2307" });
        }
        return respond({ success: ok, exitCode: ok ? 0 : 1, stdout: JSON.stringify({ ok, results }) });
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
