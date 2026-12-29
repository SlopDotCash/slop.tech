// spec/chat/index.md, "Story: Talk to one chat per project"
import type { ApiChecks } from "@vc/kit";

export const discussionProject = {
  requirements: "Members publish a post, follow each other and reply. The board shows posts and work after a reload. Contributors upload private evidence. Only the owner can approve a submitted bounty.",
  apiChecks: [
    { story: "Publish a post", method: "POST", path: "/api/posts", status: 200 },
    { story: "Reject anonymous posts", method: "POST", path: "/api/posts", status: 401 },
    { story: "Follow another member", method: "POST", path: "/api/follow", status: 200 },
    { story: "Read the feed", method: "GET", path: "/api/feed", status: 200 },
    { story: "Read posts and work on the board", method: "GET", path: "/api/board", status: 200 },
    { story: "Attach evidence", method: "PUT", path: "/api/evidence", status: 204 },
    { story: "Keep evidence private", method: "GET", path: "/api/evidence", status: 404 },
    { story: "Submit work", method: "POST", path: "/api/submit", status: 200 },
    { story: "Refuse self-approval", method: "POST", path: "/api/approve", status: 409 },
    { story: "Approve work", method: "POST", path: "/api/approve", status: 200 },
    { story: "Keep member data private", method: "GET", path: "/api/me", status: 401 },
  ] satisfies typeof ApiChecks.Type,
  resources: JSON.stringify({ buckets: ["EVIDENCE"], schedules: ["*/2 * * * *"], secrets: ["APP_KEY"], origins: ["SITE"],
    generatedKeys: ["SESSION_KEY"], settings: ["RUN_MODE"], sessionCookie: "__Host-discussion" }),
  migration: "CREATE TABLE jobs (minute INTEGER PRIMARY KEY, cron TEXT NOT NULL, site TEXT NOT NULL);",
  client: `import { useState } from "react"

type Entry = { id: number; author: number; text: string; parent: number | null }
type Offer = { id: number; owner: number; contributor: number | null; approved: number }
type Reader = { id: number; token?: string }
type Board = { posts: Entry[]; offers: Offer[]; following: number[]; viewer?: number }

export default function App() {
  const [board, show] = useState<Board>({ posts: [], offers: [], following: [] })
  const [actor, remember] = useState<Reader>()
  const [draft, edit] = useState("")
  const [reply, respond] = useState<Entry>()
  const [error, report] = useState("")

  async function send(name: string, data: unknown = {}, method = "POST") {
    report("")
    let identity = actor
    if (name !== "board" && !identity) {
      const join = await fetch("/api/join", { method: "POST" })
      if (!join.ok) return report("Could not join")
      identity = await join.json() as Reader
      remember(identity)
    }
    const headers = identity?.token ? { "x-app-token": identity.token } : undefined
    if (name !== "board") {
      const result = await fetch("/api/" + name, {
        method, headers, body: typeof data === "string" ? data : JSON.stringify(data),
      })
      if (!result.ok) return report("Could not save. Refresh and try again.")
    }
    const latest = await fetch("/api/board", { headers })
    if (!latest.ok) return report("Could not load the discussion")
    const dataNow = await latest.json() as Board
    if (!identity && dataNow.viewer) remember({ id: dataNow.viewer })
    show(dataNow)
    if (name === "posts") {
      edit("")
      respond(undefined)
    }
    return true
  }
  return <main>
    <h1>Discussion</h1>
    {error && <p role="alert">{error}</p>}
    <textarea aria-label="Message" value={draft} onChange={event => edit(event.currentTarget.value)} />
    <button disabled={!draft.trim()} onClick={() => send("posts", { text: draft.trim(), parent: reply?.id })}>
      {reply ? "Send reply" : "Publish"}
    </button>
    {reply && <button onClick={() => respond(undefined)}>Cancel</button>}
    <button onClick={() => send("board")}>Read</button>
    {board.posts.filter(post => post.parent === null).map(post =>
      <article key={post.id}>
        <p>{post.text}</p>
        <button onClick={() => respond(post)}>Reply</button>
        {post.author !== actor?.id && (board.following.includes(post.author)
          ? <span>Following</span>
          : <button onClick={() => send("follow", { author: post.author })}>Follow</button>)}
        {board.posts.filter(row => row.parent === post.id).map(row => <blockquote key={row.id}>{row.text}</blockquote>)}
      </article>)}
    <h2>Work</h2>
    <button onClick={() => send("offer")}>Offer work</button>
    {board.offers.map(({ id, owner, contributor, approved }) =>
      <section key={id}>
        <h3>Offer {id}</h3>
        {approved ? <p>Approved</p> : contributor
          ? actor?.id === owner ? <button onClick={() => send("approve", { id })}>Approve</button> : <p>Submitted</p>
          : actor?.id === owner ? <p>Waiting for work</p>
          : <input aria-label={"Submit evidence for offer " + id} type="file" onChange={async event => {
              const file = event.currentTarget.files?.[0]
              if (!file?.size || file.size > 4096) return report("Choose a small text file.")
              if (await send("evidence", await file.text(), "PUT")) await send("submit", { id })
            }} />}
      </section>)}
  </main>
}`,
  schema: `export const schema = [
    "CREATE TABLE IF NOT EXISTS members (id INTEGER PRIMARY KEY AUTOINCREMENT, token TEXT NOT NULL UNIQUE)",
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
      if (path === "session-proof" || path === "binding-proof") {
        const enc = new TextEncoder()
        const key = await crypto.subtle.importKey("raw",enc.encode(path === "binding-proof" ? APP_KEY : SESSION_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign"])
        const proof = await crypto.subtle.sign("HMAC",key,enc.encode("discussion"))
        return new Response(Array.from(new Uint8Array(proof),n => n.toString(16).padStart(2,"0")).join(""))
      }
      if (path === "mode") return new Response(RUN_MODE)
      if (path === "ticks") return Response.json((await DB.prepare("SELECT * FROM jobs ORDER BY minute").all()).results)
      await DB.batch(schema.map(sql => DB.prepare(sql)))
      const sql = (text,...values) => DB.prepare(text).bind(...values)
      if (path === "events") {
        const cursor = await sql("SELECT COALESCE(MAX(id),0) AS cursor FROM posts").first("cursor")
        const encode = text => new TextEncoder().encode("data: " + text + "\\n\\n")
        let closed = false
        return new Response(new ReadableStream({
          async start(controller) {
            controller.enqueue(encode("connected"))
            for (let i = 0; i < 40; i++) {
              await new Promise(resolve => setTimeout(resolve, 300))
              if (closed) return
              const post = await sql("SELECT id,text FROM posts WHERE id>? AND parent IS NULL ORDER BY id LIMIT 1", cursor).first()
              if (closed) return
              if (post) {
                controller.enqueue(encode(JSON.stringify(post)))
                break
              }
            }
            controller.close()
          },
          cancel() { closed = true }
        }), { headers: { "content-type": "text/event-stream" } })
      }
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
      if (path === "board" && request.method === "GET") {
        const [posts,offers,following] = await DB.batch([
          sql("SELECT id,author,text,parent FROM posts ORDER BY id DESC LIMIT 100"),
          sql("SELECT id,owner,contributor,approved FROM bounty ORDER BY id DESC LIMIT 20"),
          sql("SELECT author FROM follows WHERE reader=?",member?.id ?? -1),
        ])
        return Response.json({ posts: posts.results, offers: offers.results, viewer: member?.id,
          following: following.results.map(row => row.author) })
      }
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
      if (path === "posts" && data.parent != null &&
          !await sql("SELECT id FROM posts WHERE id=? AND parent IS NULL", data.parent).first()) return new Response(null,{status:404})
      if (path === "posts") return Response.json(await sql("INSERT INTO posts(author,text,parent) VALUES (?,?,?) RETURNING id",actor,data.text,data.parent ?? null).first())
      if (path === "follow") return Response.json(await sql("INSERT INTO follows VALUES (?,?) RETURNING reader",actor,data.author).first())
      if (path === "offer") {
        const insert = "INSERT INTO bounty(owner) VALUES (?) RETURNING [id]"
        const saved = await DB.prepare(insert).bind(actor).first()
        return Response.json(saved)
      }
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
      assert.equal((await request("/api/me")).status, 401)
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
      const thread = await (await request("/api/board", { headers: { "x-app-token": writer.token } })).json()
      const reply = thread.posts.find(post => post.text === "Hi")
      assert.equal(reply.parent,entry.id)
      assert.equal(reply.author,reader.id)
      assert.equal((await request("/api/me",{ method:"DELETE",headers })).status,204)
      assert.equal((await request("/api/evidence",{ headers })).status,401)
      const next = await (await post("join")).json()
      assert.notEqual(next.id,reader.id)
      assert.equal((await request("/api/evidence",{ headers:{ "x-app-token": next.token } })).status,404)
      const visitor = await site.open()
      const subscription = await visitor.evaluateHandle(async () => {
        const events = new EventSource("/api/events")
        const first = await new Promise((resolve, reject) => {
          events.onmessage = event => resolve(event.data)
          events.onerror = () => reject(new Error("Could not subscribe"))
        })
        if (first !== "connected") throw new Error("Unexpected subscriber response")
        const update = new Promise(resolve => {
          events.onmessage = event => { events.close(); resolve(event.data) }
          events.onerror = () => { events.close(); resolve(null) }
        })
        return { update }
      })
      await site.page.getByRole("textbox", {name:"Message"}).fill("First post")
      await site.page.getByRole("button", {name:"Publish"}).click()
      await site.page.getByRole("article").getByText("First post", {exact:true}).waitFor()
      const update = await subscription.evaluate(subscription => subscription.update)
      assert.equal(JSON.parse(update)?.text, "First post")
      await visitor.reload()
      await visitor.getByRole("button", {name:"Read"}).click()
      await visitor.getByRole("article").getByText("First post", {exact:true}).waitFor()
      assert.equal(await visitor.evaluate(async () => (await fetch("/api/me")).status), 401)
      const original = visitor.getByRole("article").filter({ hasText:"First post" })
      await original.getByRole("button", {name:"Follow"}).click()
      await original.getByText("Following").waitFor()
      await original.getByRole("button", {name:"Reply"}).click()
      await visitor.getByRole("textbox", {name:"Message"}).fill("A reply")
      await visitor.getByRole("button", {name:"Send reply"}).click()
      await original.getByText("A reply").waitFor()
      await site.page.reload()
      await site.page.getByRole("button", {name:"Read"}).click()
      await site.page.getByRole("article").filter({ hasText:"First post" }).getByText("A reply").waitFor()
      await site.page.getByRole("button", {name:"Offer work"}).click()
      await site.page.getByText("Waiting for work").waitFor()
      await visitor.reload()
      await visitor.getByRole("button", {name:"Read"}).click()
      await visitor.getByLabel(/Submit evidence for offer/).setInputFiles({
        name:"evidence.txt",mimeType:"text/plain",buffer:Buffer.from("For review"),
      })
      await visitor.getByText("Submitted").waitFor()
      assert.equal(await visitor.getByRole("button", {name:"Approve", exact:true}).count(),0)
      await site.page.getByRole("button", {name:"Read"}).click()
      await site.page.getByRole("button", {name:"Approve", exact:true}).click()
      await site.page.getByText("Approved", {exact:true}).nth(1).waitFor()
      await visitor.reload()
      await visitor.getByRole("button", {name:"Read"}).click()
      await visitor.getByText("Approved", {exact:true}).nth(1).waitFor()
    }`,
};

export function discussionCreation(server = discussionProject.server, ...modules: { path: string; content: string }[]) {
  const { requirements, schema, client, resources, migration, check: journey } = discussionProject;
  const screen = { path: "src/App.tsx", content: "export default function App() { return <main>Discussion</main> }" };
  const save = 'await site.page.getByRole("textbox", {name:"Message"}).fill("First post"); await site.page.getByRole("button", {name:"Publish"}).click()';
  const first = `export default async function check(request, site) { if (!site.page) throw new Error("Missing browser check"); ${save}
}`;
  const shared = first.replace("\n}", `
  const visitor = await site.open(); await visitor.goto("/api/board")
  await visitor.getByRole("button", {name:"Read"}).click()
  await visitor.getByText("First post", {exact:true}).waitFor()
}`);
  return [
    { kind: "tool_use", name: "plan", input: { server: false, requirements } },
    { kind: "tool_use", name: "plan", input: { dataFlow: "sharedChanges", requirements, apiChecks: discussionProject.apiChecks } },
    { kind: "tool_use", name: "write", input: { files: [
      { path: "src/main.tsx", content: "throw new Error('Replaced startup')" },
      { path: "src/unrequested.ts", content: "export const incomplete = true" },
    ] } },
    { kind: "tool_use", name: "build", input: { server: false, summary: "Added a screen.", requirements, files: [screen] } },
    { kind: "tool_use", name: "write", input: { files: [screen], next: "Write the screen again." } },
    { kind: "tool_use", name: "write", input: {
      files: [{ path: "server/index.mjs", content: server.replace("INSERT INTO bounty(owner) VALUES (?) RETURNING [id]", "INSERT INTO bounty(owner) VALUES (?)") }, ...modules],
      remaining: ["server/schema.mjs", "server/migrations/0001_jobs.sql"],
    } },
    { kind: "tool_use", name: "write", input: { files: [{ path: "src/App.tsx", content: client }] } },
    { kind: "tool_use", name: "write", input: { files: [{ path: "server/schema.mjs", content: schema }] } },
    { kind: "blocks", stopReason: "max_tokens", content: [{ type: "tool_use", name: "write", input: {
      files: [{ path: "server/index.mjs", content: "export default {}" }], next: "Submit an incomplete server.",
    } }] },
    { kind: "tool_use", name: "write", input: { files: [
      { path: "server/migrations/0001_jobs.sql", content: migration },
    ], next: "Wire the UI and check approvals." } },
    { kind: "tool_use", name: "write", input: { files: [
      { path: "src/discarded.ts", content: "throw new Error('Unexpected module')" },
      { path: "/server/check.mjs", content: journey },
    ] } },
    { kind: "tool_use", name: "build", input: { summary: "Added the journey.", files: [
      { path: "server/check.mjs", content: first },
    ] } },
    { kind: "tool_use", name: "build", input: { summary: "Submit the offer route without a returned row." } },
    { kind: "tool_use", name: "write", input: { returning: ["id"] } },
    { kind: "tool_use", name: "build", input: { summary: "Submit without a second browser." } },
    { kind: "tool_use", name: "write", input: { files: [
      { path: "server/check.mjs", content: shared },
    ] } },
    { kind: "tool_use", name: "build", input: { summary: "Read a board through the browser request client." } },
    { kind: "tool_use", name: "write", input: { files: [], edits: [
      { path: "server/check.mjs", before: 'visitor.goto("/api/board")', after: "visitor.reload()" },
    ] } },
    { kind: "tool_use", name: "write", input: {
      files: [{ path: "server/check.mjs", content: journey }], remaining: ["server/resources.json"],
    } },
    { kind: "tool_use", name: "build", input: { summary: "Added bindings.", files: [{ path: "server/resources.json", content: resources }] } },
    { kind: "tool_use", name: "build", input: { summary: "Readers can follow writers and submit work.", requirements: "Publish only.", apiChecks: discussionProject.apiChecks.slice(0, 1), files: [
      { path: "server/check.mjs", content: journey },
    ] } },
  ];
}
