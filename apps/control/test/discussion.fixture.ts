// spec/chat/index.md, "Story: Talk to one chat per project"
import type { ApiChecks } from "@vc/kit";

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

export function discussionCreation(client = discussionProject.client, ...modules: { path: string; content: string }[]) {
  const { requirements, schema, server, resources, migration, check: journey } = discussionProject;
  return [
    { kind: "tool_use", name: "plan", input: { server: true, requirements: "Server" } },
    { kind: "tool_use", name: "plan", input: { server: true, requirements, apiChecks: discussionProject.apiChecks } },
    { kind: "tool_use", name: "build", input: { server: false, summary: "Added a screen.", requirements, files: [
      { path: "src/App.tsx", content: "export default function App() { return <main>Discussion</main> }" },
    ] } },
    { kind: "tool_use", name: "write", input: { files: [
      { path: "server/index.mjs", content: server }, { path: "server/schema.mjs", content: schema }, { path: "server/resources.json", content: resources },
      { path: "server/migrations/0001_jobs.sql", content: migration },
    ], next: "Wire the UI and check approvals." } },
    { kind: "tool_use", name: "build", input: { summary: "Readers can follow writers and submit work.", requirements: "Publish only.", apiChecks: discussionProject.apiChecks.slice(0, 1), files: [
      { path: "server/check.mjs", content: journey }, { path: "src/App.tsx", content: client }, ...modules,
    ] } },
  ];
}
