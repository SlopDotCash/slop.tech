// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: Decide what waits on me"
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { assert } from "vitest"
import { Miniflare, Response as WorkerResponse, convertV4MiniflareOptions } from "miniflare"

export async function verifyScreens(screens: readonly { app: string; file?: string }[]) {
  const ts = await import("typescript")
  const root = mkdtempSync(join(import.meta.dirname, "../node_modules/.slop-screen-"))
  try {
    const inputs = screens.flatMap(({ app, file }, index) => {
      const directory = join(root, String(index))
      mkdirSync(directory)
      const entry = join(directory, "App.tsx")
      writeFileSync(entry, app)
      if (!file) return [entry]
      const panel = join(directory, "PersonalFile.tsx")
      writeFileSync(panel, file)
      return [entry, panel]
    })
    const program = ts.createProgram(inputs, {
      target: ts.ScriptTarget.ES2023, module: ts.ModuleKind.NodeNext, strict: true, noEmit: true,
      jsx: ts.JsxEmit.ReactJSX, allowImportingTsExtensions: true, skipLibCheck: true, types: [],
    })
    const diagnostics = ts.getPreEmitDiagnostics(program)
    assert.deepEqual(diagnostics.map(issue => {
      const line = issue.file?.getLineAndCharacterOfPosition(issue.start ?? 0).line ?? 0
      return [issue.file?.fileName.slice(root.length + 1), line + 1, issue.code, ts.flattenDiagnosticMessageText(issue.messageText, " ")]
    }), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function sessionWorker(entry: string, sessions: string, groups: readonly string[] = [], personal?: string) {
  return new Miniflare(convertV4MiniflareOptions({
    cf: false, host: "127.0.0.1", logRequests: false, compatibilityDate: "2026-01-01",
    modules: [
      { type: "ESModule", path: "server/index.mjs", contents: entry },
      { type: "ESModule", path: "server/session.mjs", contents: sessions },
      ...(personal ? [{ type: "ESModule" as const, path: "server/personal.mjs", contents: personal }] : []),
      ...groups.map((contents, i) => ({ type: "ESModule" as const, path: "server/routes/group-" + (i + 1) + ".mjs", contents })),
    ],
    ...(personal ? { r2Buckets: ["UPLOADS"] } : {}),
    d1Databases: ["DB"], outboundService: () => new WorkerResponse(null, { status: 403 }),
  }))
}

async function workflowTag(worker: Miniflare, cookie: string, name: string) {
  const session = await worker.dispatchFetch("https://catalog.invalid/api/session", { headers: { cookie } })
  assert.equal(session.status, 200)
  const member = await session.json()
  const db = await worker.getD1Database("DB")
  const expires = await db.prepare("SELECT expires FROM _app_sessions JOIN members ON member = members.id WHERE name = ?").bind(name).first("expires")
  assert.isNumber(expires)
  assert.deepEqual(member, { name, expires })
  const tag = session.headers.get("etag") ?? ""
  assert.match(tag, /^"app-view-[0-9a-f]{64}"$/)
  assert.isFalse(tag.includes(cookie.split("=")[1]))
  return tag
}

function workflowClient(worker: Miniflare) {
  return (method: string, route: string, cookie = "", body?: object, tag?: string) =>
    worker.dispatchFetch("https://catalog.invalid/api/" + route, {
      method, headers: { cookie, "content-type": "application/json", ...(tag ? { "if-match": tag } : {}) },
      body: body && JSON.stringify(body),
    })
}

export async function verifyPrivateDirectory(entry: string, sessions: string, migration: string, personal: string) {
  const worker = sessionWorker(entry, sessions, [], personal)
  try {
    const db = await worker.getD1Database("DB")
    for (const sql of migration.split(";").map(value => value.trim()).filter(Boolean)) await db.prepare(sql).run()
    const send = (route: string, method = "GET", cookie = "", body?: string) =>
      worker.dispatchFetch("https://catalog.invalid/api/" + route, { method, headers: { cookie }, body })
    const join = async (name: string) => {
      const response = await send("members", "POST", "", JSON.stringify({ name }))
      assert.equal(response.status, 201)
      const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? ""
      return { cookie, tag: await workflowTag(worker, cookie, name) }
    }
    const { cookie: first, tag: expected } = await join("Zoe")
    assert.equal((await send("file", "PUT", first, "Zoe's drawing")).status, 204)
    const { cookie: second, tag: now } = await join("Amy")
    assert.equal(await workflowTag(worker, first, "Zoe"), expected)
    assert.notEqual(now, expected)
    const guarded = (path: string, method: string, tag: string, body?: string, cookie = second) =>
      worker.dispatchFetch("https://catalog.invalid/api/" + path, { method, headers: { cookie, "if-match": tag }, body })
    assert.equal((await guarded("file", "GET", expected, undefined, "")).status, 401)
    assert.equal((await guarded("file", "GET", expected)).status, 412)
    assert.equal((await guarded("file", "PUT", expected, "Old drawing")).status, 412)
    assert.equal((await guarded("file", "DELETE", expected)).status, 412)
    assert.equal((await guarded("session", "DELETE", expected)).status, 412)
    assert.equal((await guarded("members", "POST", '"app-view-out"', JSON.stringify({ name: "New account" }))).status, 412)
    assert.equal((await send("file", "GET", second)).status, 404)
    assert.equal((await send("file", "DELETE", second)).status, 404)
    assert.equal((await guarded("file", "PUT", now, "Amy's drawing")).status, 204)
    assert.equal((await guarded("file", "PUT", expected, "Old replacement")).status, 412)
    assert.equal((await guarded("file", "DELETE", expected)).status, 412)
    assert.equal(await (await guarded("file", "GET", now)).text(), "Amy's drawing")
    assert.equal(await (await send("file", "GET", first)).text(), "Zoe's drawing")
    assert.deepEqual(await (await send("members")).json(), [{ name: "Amy" }, { name: "Zoe" }])
    assert.equal((await send("session", "DELETE", first)).status, 204)
    assert.equal((await send("file", "GET", first)).status, 401)
    assert.equal((await guarded("file", "PUT", expected, "Old drawing", first)).status, 401)
    assert.equal((await guarded("file", "DELETE", now)).status, 204)
    assert.equal((await guarded("file", "GET", now)).status, 404)
    await db.prepare("UPDATE _app_sessions SET expires = unixepoch()").run()
    assert.equal((await guarded("session", "GET", now)).status, 401)
    assert.equal((await guarded("file", "PUT", now, "Expired member")).status, 401)
    assert.equal((await (await worker.getR2Bucket("UPLOADS")).list()).objects.length, 1)
  } finally {
    await worker.dispose()
  }
}

export async function verifyEntries(entry: string, sessions: string, migration: string, completion?: "author" | "assignee", limit?: number, deletion = false, personal?: string) {
  const worker = sessionWorker(entry, sessions, [], personal)
  try {
    const db = await worker.getD1Database("DB")
    for (const sql of migration.split(";").map(value => value.trim()).filter(Boolean)) await db.prepare(sql).run()
    const send = workflowClient(worker)
    async function join(name: string) {
      const response = await send("POST", "members", "", { name }, '"app-view-out"')
      assert.equal(response.status, 201)
      const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? ""
      return { cookie, tag: await workflowTag(worker, cookie, name) }
    }
    const { cookie: me, tag: oldTab } = await join("Ari")
    const { cookie: other, tag: current } = await join("Rue")
    const draft = (method: string, cookie: string, tag: string, body?: string) =>
      worker.dispatchFetch("https://catalog.invalid/api/file", { method, headers: { cookie, "if-match": tag }, body })
    if (personal) {
      assert.equal((await draft("PUT", me, oldTab, "Ari’s first draft")).status, 204)
      assert.equal((await draft("GET", other, current)).status, 404)
      assert.equal((await draft("PUT", other, current, "Rue’s copy")).status, 204)
      assert.equal((await draft("PUT", other, oldTab, "Unsent")).status, 412)
    }
    const unsubmitted = await send("POST", "entries", other, { text: "Unsent" }, oldTab)
    assert.equal(unsubmitted.status, 412)
    assert.deepEqual(await (await send("GET", "entries")).json(), [])
    const forged = { author: "Ari", member: 1, userId: 1, entry: 2, text: "  When? " }
    assert.equal((await send("POST", "entries", "", forged)).status, 401)
    assert.equal((await send("POST", "entries", me, { text: "   " })).status, 400)
    assert.equal((await send("POST", "entries", me, { text: "Seed swap" })).status, 201)
    assert.equal((await send("POST", "entries", other, { text: "Watering" })).status, 201)
    for (const [method, action] of [["POST", "replies"], ["PUT", "mark"], ["DELETE", "mark"]]) {
      assert.equal((await send(method, "entries/1/" + action, other, forged, oldTab)).status, 412)
      assert.equal((await send(method, "entries/1/" + action, "", forged)).status, 401)
      assert.equal((await send(method, "entries/3/" + action, other, forged)).status, 404)
      assert.equal((await send(method, "entries/01/" + action, other, forged)).status, 404)
    }
    assert.equal((await send("POST", "entries/1/replies", other, { text: " " })).status, 400)
    assert.equal((await send("POST", "entries/1/replies", other, forged, current)).status, 201)
    assert.equal((await send("POST", "entries/1/replies", me, { text: "Saturday" })).status, 201)
    const apply = (cookie: string) => send("PUT", "entries/1/mark", cookie, forged)
    const reactions = await Promise.all([apply(other), apply(other)])
    assert.deepEqual(reactions.map(item => item.status), [204, 204])
    const initial = completion ? "Open" : "Posted"
    async function read(cookie: string, count: number, marked: boolean, status = initial, assignee: string | null = null, more?: { post: string; reply?: string; replyId?: number }) {
      const list = await send("GET", "entries", cookie)
      assert.deepEqual(await list.json(), [
        ...(more ? [{ id: 3, owner: "Rue", status: initial, text: more.post, assignee: null, replies: [], count: 0, marked: false }] : []),
        { id: 2, owner: "Rue", status: initial, text: "Watering", assignee: null, replies: [], count: 0, marked: false },
        { id: 1, owner: "Ari", status, text: "Seed swap", assignee, count, marked,
          replies: [{ id: 1, author: "Rue", text: "When?" }, { id: 2, author: "Ari", text: "Saturday" },
            ...(more?.reply !== undefined ? [{ id: more.replyId ?? 3, author: "Rue", text: more.reply }] : [])] },
      ])
    }
    await read("", 1, false)
    assert.equal((await send("DELETE", "entries/1/mark", other, forged, oldTab)).status, 412)
    await read(other, 1, true)
    await read(me, 1, false)
    assert.equal((await apply(me)).status, 204)
    await read(other, 2, true)
    for (let n = 0; n < 2; n++) assert.equal((await send("DELETE", "entries/1/mark", other, forged)).status, 204)
    await read(other, 1, false)
    await read(me, 1, true)
    let finalStatus = initial
    let winnerName: string | null = null
    if (completion) {
      const finish = completion === "author" ? "complete" : "finish"
      const attempt = (action: string, cookie: string, id = "1") => send("POST", "entries/" + id + "/" + action, cookie, forged)
      for (const action of ["claim", finish]) {
        assert.equal((await attempt(action, "")).status, 401)
        assert.equal((await attempt(action, other, "3")).status, 404)
        assert.equal((await attempt(action, other, "01")).status, 404)
      }
      assert.equal((await attempt("claim", me)).status, 403)
      assert.equal((await attempt(finish, me)).status, completion === "author" ? 409 : 403)
      const { cookie: third } = await join("Max")
      const race = await Promise.all([attempt("claim", other), attempt("claim", third)])
      assert.deepEqual(race.map(item => item.status).sort(), [200, 409])
      const rueWon = race[0].status === 200
      winnerName = rueWon ? "Rue" : "Max"
      const winner = rueWon ? other : third
      const loser = rueWon ? third : other
      const allowed = completion === "author" ? me : winner
      assert.equal((await attempt("claim", winner)).status, 409)
      assert.equal((await attempt(finish, loser)).status, 403)
      assert.equal((await attempt(finish, completion === "author" ? winner : me)).status, 403)
      await read(me, 1, true, "Taken", winnerName)
      await read(loser, 1, false, "Taken", winnerName)
      assert.equal((await attempt(finish, allowed)).status, 200)
      assert.equal((await attempt(finish, allowed)).status, 409)
      assert.equal((await attempt("claim", loser)).status, 409)
      finalStatus = "Done"
      await read(me, 1, true, finalStatus, winnerName)
      await read("", 1, false, finalStatus, winnerName)
    }
    if (personal) {
      assert.equal((await draft("GET", me, oldTab)).status, 200)
      assert.equal(await (await draft("GET", me, oldTab)).text(), "Ari’s first draft")
      assert.equal((await draft("DELETE", other, oldTab)).status, 412)
      assert.equal((await draft("DELETE", me, oldTab)).status, 204)
      assert.equal((await draft("GET", me, oldTab)).status, 404)
      assert.equal(await (await draft("GET", other, current)).text(), "Rue’s copy")
      await read("", 1, false, finalStatus, winnerName)
    }
    if (deletion) assert.equal((await send("DELETE", "entries/1/replies/1", me, forged)).status, 403)
    assert.equal((await send("DELETE", "session", me)).status, 204)
    assert.equal((await apply(me)).status, 401)
    await read(me, 1, false, finalStatus, winnerName)
    if (limit) {
      const post = "entries"
      const reply = "entries/1/replies"
      const action = completion === "author" ? reply : post
      const text = "a".repeat(limit - 1) + "🌱"
      assert.equal((await send("POST", action, other, { text: text + "b" })).status, 400)
      await read(other, 1, false, finalStatus, winnerName)
      assert.equal((await send("POST", action, other, { text })).status, 201)
      assert.equal((await send("POST", action === post ? reply : post, other, { text: text + "b" })).status, 201)
      await read(other, 1, false, finalStatus, winnerName, {
        post: action === post ? text : text + "b", reply: action === reply ? text : text + "b",
      })
      if (deletion) {
        const target = reply + "/3"
        assert.equal((await send("DELETE", target, "", forged)).status, 401)
        assert.equal((await send("DELETE", "entries/2/replies/3", other)).status, 404)
        assert.equal((await send("DELETE", reply + "/2", other, forged)).status, 403)
        assert.equal((await send("DELETE", target, other, forged, oldTab)).status, 412)
        const concurrent = await Promise.all([send("DELETE", target, other), send("DELETE", target, other)])
        assert.deepEqual(concurrent.map(result => result.status).sort(), [204, 404])
        assert.equal((await send("DELETE", target, other)).status, 404)
        const savedPost = action === post ? text : text + "b"
        await read("", 1, false, finalStatus, winnerName, { post: savedPost })
        assert.equal((await send("POST", reply, other, { text: "Fresh" })).status, 201)
        assert.equal((await send("DELETE", target, other)).status, 404)
        await read("", 1, false, finalStatus, winnerName, { post: savedPost, reply: "Fresh", replyId: 4 })
      }
    }
  } finally {
    await worker.dispose()
  }
}

export async function verifyWorkflow(entry: string, sessions: string, migration: string, history = false) {
  const worker = sessionWorker(entry, sessions)
  try {
    const db = await worker.getD1Database("DB")
    for (const sql of migration.split(";").map(value => value.trim()).filter(Boolean)) await db.prepare(sql).run()
    const send = workflowClient(worker)
    async function join(alias: string) {
      const response = await send("POST", "join", "", { alias })
      assert.equal(response.status, 201)
      const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? ""
      return { cookie, tag: await workflowTag(worker, cookie, alias) }
    }
    const { cookie: owner, tag: ownerTag } = await join("Ari")
    const { cookie: first, tag: firstTag } = await join("Rue")
    const { cookie: other } = await join("Max")
    assert.equal((await send("POST", "join", "", { alias: "Ari" })).status, 409)
    assert.equal((await send("POST", "plants", owner, { name: "   " })).status, 400)
    assert.equal((await send("GET", "session", owner, undefined, firstTag)).status, 412)
    assert.equal((await send("POST", "plants", owner, { name: "Oak" }, firstTag)).status, 412)
    assert.deepEqual(await (await send("GET", "plants")).json(), [])
    const created = await send("POST", "plants", owner, { name: "Fern", owner: "Max", status: "Cared for" }, ownerTag)
    assert.equal(created.status, 201)
    assert.deepEqual(await created.json(), { id: 1, name: "Fern", owner: "Ari", assignee: null, status: "Open" })
    if (history) {
      assert.equal(await workflowTag(worker, owner, "Ari"), ownerTag)
      assert.equal((await send("GET", "history")).status, 401)
      assert.equal((await send("GET", "history", owner, undefined, firstTag)).status, 412)
      const mine = await send("GET", "history", owner, undefined, ownerTag)
      assert.equal(mine.headers.get("etag"), null)
      assert.deepEqual(await mine.json(), [{ id: 1 }])
      assert.deepEqual(await (await send("GET", "history", first, undefined, firstTag)).json(), [])
    }
    const claim = (cookie: string) => send("PATCH", "plants/1/claim", cookie, { userId: 1 })
    const finish = (cookie: string) => send("PUT", "plants/1/complete", cookie)
    assert.equal((await claim(owner)).status, 403)
    assert.equal((await finish(owner)).status, 409)
    assert.equal((await send("PATCH", "plants/1/claim", first, undefined, ownerTag)).status, 412)
    const pair = await Promise.all([claim(first), claim(other)])
    assert.deepEqual(pair.map(response => response.status).sort(), [200, 409])
    const assignee = pair[0].status === 200 ? "Rue" : "Max"
    assert.equal((await finish(first)).status, 403)
    assert.equal((await finish(other)).status, 403)
    assert.equal((await send("PUT", "plants/1/complete", owner, undefined, firstTag)).status, 412)
    assert.equal((await finish(owner)).status, 200)
    assert.equal((await finish(owner)).status, 409)
    assert.equal((await send("POST", "leave", owner, undefined, firstTag)).status, 412)
    assert.equal((await send("POST", "leave", owner, undefined, ownerTag)).status, 204)
    assert.equal((await send("GET", "session", owner)).status, 401)
    assert.equal((await send("GET", "session", other)).status, 200)
    assert.deepEqual(await (await send("GET", "plants")).json(), [{ id: 1, name: "Fern", owner: "Ari", assignee, status: "Cared for" }])
  } finally {
    await worker.dispose()
  }
}

export async function verifyAssignments(entry: string, sessions: string, migration: string, discussion = false) {
  const worker = sessionWorker(entry, sessions)
  try {
    const db = await worker.getD1Database("DB")
    for (const sql of migration.split(";").map(value => value.trim()).filter(Boolean)) await db.prepare(sql).run()
    const client = workflowClient(worker)
    const join = async (name: string) => {
      const reply = await client("POST", "members", "", { name })
      assert.equal(reply.status, 201)
      return { name, token: reply.headers.get("set-cookie")?.split(";")[0] ?? "" }
    }
    const author = await join("Fern")
    const users = [await join("Mei"), await join("Zoe")]
    const send = (person: typeof author, action: string, body = {}) => client("POST", "jobs/1/" + action, person.token, body)
    const scores = async () => (await client("GET", "scores")).json()
    const jobs = async () => (await client("GET", "jobs")).json()
    assert.equal((await client("POST", "jobs", author.token, { title: "Reproduce an issue", points: 17 })).status, 201)
    assert.equal((await send(author, "approve")).status, 409)
    assert.equal((await send(author, "take")).status, 403)
    const attempts = await Promise.all(users.map(person => send(person, "take")))
    assert.deepEqual(attempts.map(attempt => attempt.status).sort(), [200, 409])
    const winner = users[attempts.findIndex(result => result.status === 200)]
    const other = users[attempts.findIndex(result => result.status === 409)]
    assert.equal((await send(author, "approve")).status, 409)
    assert.equal((await send(other, "submit", { note: "Wrong person" })).status, 403)
    assert.equal((await send(winner, "submit", { note: "  " })).status, 400)
    assert.deepEqual(await scores(), [])
    assert.equal((await send(winner, "submit", { note: " Steps recorded " })).status, 200)
    assert.equal((await send(winner, "submit", { note: "Changed" })).status, 409)
    if (discussion) {
      assert.equal((await client("POST", "jobs/1/replies", "", { text: "Anon" })).status, 401)
      assert.equal((await send(other, "replies", { text: " " })).status, 400)
      assert.equal((await client("POST", "jobs/99/replies", other.token, { text: "Missing" })).status, 404)
      assert.equal((await send(other, "replies", { text: " Which release? ", author: winner.name, status: "Accepted", points: 99 })).status, 201)
      assert.equal((await send(winner, "replies", { text: "Next week" })).status, 201)
    }
    assert.equal((await send(winner, "approve")).status, 403)
    assert.equal((await send(other, "approve")).status, 403)
    assert.deepEqual(await scores(), [])
    const approvals = await Promise.all([send(author, "approve"), send(author, "approve")])
    assert.deepEqual(approvals.map(attempt => attempt.status).sort(), [200, 409])
    assert.equal((await send(author, "approve")).status, 409)
    assert.deepEqual(await scores(), [{ name: winner.name, total: 17 }])
    const accepted = { id: 1, owner: author.name, title: "Reproduce an issue", points: 17,
      assignee: winner.name, status: "Accepted", notes: { "1": "Steps recorded" },
      ...(discussion ? { replies: [
        { id: 1, author: other.name, text: "Which release?" }, { id: 2, author: winner.name, text: "Next week" },
      ] } : {}) }
    assert.deepEqual(await jobs(), [accepted])
    if (discussion) {
      assert.equal((await client("POST", "jobs", author.token, { title: "Second", points: 7 })).status, 201)
      assert.equal((await client("POST", "jobs/2/replies", author.token, { text: "Review this", entry: 1 })).status, 201)
      assert.deepEqual(await jobs(), [{ id: 2, owner: author.name, assignee: null, status: "Open", notes: {}, title: "Second", points: 7,
        replies: [{ id: 3, author: author.name, text: "Review this" }] }, accepted])
      assert.deepEqual(await scores(), [{ name: winner.name, total: 17 }])
    }
  } finally {
    await worker.dispose()
  }
}

export async function verifyRecordModel(entry: string, sessions: string, migration: string) {
  const worker = sessionWorker(entry, sessions)
  try {
    const db = await worker.getD1Database("DB")
    for (const sql of migration.split(";").map(value => value.trim()).filter(Boolean)) await db.prepare(sql).run()
    const client = workflowClient(worker)
    const join = async (name: string) => {
      const reply = await client("POST", "members", "", { name })
      assert.equal(reply.status, 201)
      return reply.headers.get("set-cookie")?.split(";")[0] ?? ""
    }
    const first = await join("Fern")
    const other = await join("Mei")
    const plant = (seeds: unknown, cookie = first) => client("POST", "plants", cookie, { name: "Rose", seeds, owner: 2 })
    const totals = async () => (await client("GET", "seeds")).json()
    const plots = async () => (await client("GET", "plots/count")).json()
    assert.deepEqual(await totals(), [])
    assert.equal((await plant(1, "")).status, 401)
    for (const bad of [0, "1", 1.5, 100, null]) assert.equal((await plant(bad)).status, 400)
    assert.equal((await plant(1)).status, 201)
    assert.equal((await plant(99)).status, 201)
    assert.equal((await plant(1, other)).status, 201)
    assert.equal((await client("POST", "plots", other, { name: "Bed", seeds: 99 })).status, 201)
    assert.deepEqual(await plots(), [{ name: "Mei", total: 1 }])
    assert.deepEqual(await (await client("GET", "plants")).json(), [
      { id: 3, owner: "Mei", seeds: 1, name: "Rose", status: "Saved", assignee: null },
      { id: 2, owner: "Fern", seeds: 99, name: "Rose", status: "Saved", assignee: null },
      { id: 1, owner: "Fern", seeds: 1, name: "Rose", status: "Saved", assignee: null },
    ])
    assert.equal((await client("DELETE", "plants/2")).status, 401)
    assert.equal((await client("DELETE", "plants/2", other)).status, 403)
    assert.equal((await client("DELETE", "plants/4", other)).status, 404)
    assert.deepEqual(await totals(), [{ name: "Fern", total: 100 }, { name: "Mei", total: 1 }])
    const remove = () => client("DELETE", "plants/2", first)
    assert.deepEqual((await Promise.all([remove(), remove()])).map(result => result.status).sort(), [204, 404])
    assert.deepEqual(await totals(), [{ name: "Fern", total: 1 }, { name: "Mei", total: 1 }])
    assert.equal((await client("DELETE", "plants/1", first)).status, 204)
    assert.deepEqual(await totals(), [{ name: "Mei", total: 1 }])
    assert.deepEqual(await plots(), [{ name: "Mei", total: 1 }])
    assert.equal((await plant(2)).status, 201)
    assert.equal((await client("DELETE", "plants/5", first)).status, 204)
    assert.equal((await plant(3)).status, 201)
    assert.equal((await client("DELETE", "plants/5", first)).status, 404)
    assert.deepEqual(await totals(), [{ name: "Fern", total: 3 }, { name: "Mei", total: 1 }])
  } finally {
    await worker.dispose()
  }
}

export async function verifyMemberChanges(entry: string, sessions: string, migration: string) {
  const worker = sessionWorker(entry, sessions)
  try {
    const db = await worker.getD1Database("DB")
    for (const sql of migration.split(";").map(value => value.trim()).filter(Boolean)) await db.prepare(sql).run()
    const send = async (method: string, path: string, status: number, cookie = "", body?: object) => {
      const reply = await worker.dispatchFetch("https://catalog.invalid/api/" + path, {
        method, headers: { cookie, "content-type": "application/json" }, body: body && JSON.stringify(body),
      })
      assert.equal(reply.status, status, method + " " + path)
      return reply
    }
    const join = async (name: string) => {
      const response = await send("POST", "members", 201, "", { name })
      const cookie = response.headers.get("set-cookie")?.split(";")[0] ?? ""
      assert.match(cookie, /^__Host-app-session=[a-f0-9]{64}$/)
      const person = await response.json()
      assert.deepEqual(await (await send("GET", "session", 200, cookie)).json(), person)
      return cookie
    }
    await send("GET", "session", 401)
    await send("POST", "members", 400, "", { name: " " })
    const first = await join("Fern")
    const other = await join("Mei")
    await send("POST", "members", 409, "", { name: " Fern " })
    await send("POST", "plants", 401, "", { name: "Rose" })
    await send("POST", "plants", 400, first, { name: " " })
    await send("POST", "plants", 201, first, { name: "Rose", owner: 2 })
    await send("DELETE", "plants/1", 401)
    await send("DELETE", "plants/1", 403, other)
    assert.deepEqual(await (await send("GET", "plants", 200)).json(), [{ id: 1, name: "Rose" }])
    await send("DELETE", "plants/1", 204, first)
    await send("DELETE", "plants/1", 404, first)
    assert.deepEqual(await (await send("GET", "plants", 200, other)).json(), [])
    await send("POST", "plants", 201, first, { name: "Iris" })
    await send("DELETE", "plants/1", 404, first)
    assert.deepEqual(await (await send("GET", "plants", 200, other)).json(), [{ id: 2, name: "Iris" }])
    await send("DELETE", "session", 204, first)
    await send("GET", "session", 401, first)
    await send("DELETE", "session", 401, first)
    await send("POST", "members", 409, "", { name: "Fern" })
    await send("GET", "session", 200, other)
  } finally {
    await worker.dispose()
  }
}

export async function verifySessionWorker(entry: string, sessions: string, migration: string, groups: readonly string[] = [], personal?: string) {
  const worker = sessionWorker(entry, sessions, groups, personal)
  try {
    const db = await worker.getD1Database("DB")
    for (const sql of migration.split(";").map(value => value.trim()).filter(Boolean)) await db.prepare(sql).run()
    const send = async (method: string, route: string, status: number, cookie = "", body?: object) => {
      const response = await worker.dispatchFetch("https://catalog.invalid/api/" + route, {
        method, headers: { cookie, "content-type": "application/json" }, body: body && JSON.stringify(body),
      })
      assert.equal(response.status, status, method + " " + route)
      return response
    }
    const join = async (prior?: string) => {
      const response = await send("POST", "join", 201, prior)
      const cookie = response.headers.get("set-cookie") ?? ""
      assert.match(cookie, /^__Host-app-session=[a-f0-9]{64}; Path=\/; Max-Age=604800; HttpOnly; Secure; SameSite=Strict$/)
      return cookie.split(";")[0]
    }
    const first = await join()
    const other = await join()
    assert.notEqual(first, other)
    await send("GET", "session", 401)
    await send("GET", "session", 401, first + "; " + other)
    assert.deepEqual(await (await send("GET", "session", 200, first)).json(), { id: 1 })
    assert.deepEqual(await (await send("GET", "session", 200, other)).json(), { id: 2 })
    await send("POST", "plants", 401, "", { name: "Fern" })
    await send("POST", "plants", 400, first, { name: "   " })
    await send("POST", "plants", 400, first, { name: 1 })
    await send("POST", "plants", 400, first, [])
    const invalid = await worker.dispatchFetch("https://catalog.invalid/api/plants", {
      method: "POST", headers: { cookie: first, "content-type": "application/json" }, body: "{",
    })
    assert.equal(invalid.status, 400)
    const plant = { name: "Fern", id: 1 }
    assert.deepEqual(await (await send("POST", "plants", 201, first, { name: "Fern", owner: 2 })).json(), plant)
    if (groups.length) {
      assert.deepEqual(await (await send("GET", "plants/latest", 200)).json(), [plant])
      assert.deepEqual(await (await send("GET", "plants/total", 200)).json(), [{ total: 1 }])
      const third = await join()
      await send("PATCH", "plants/1/claim", 401)
      await send("PATCH", "plants/1/claim", 403, first)
      await send("PUT", "plants/1/complete", 403, first)
      const attempts = await Promise.all([other, third].map(cookie => worker.dispatchFetch("https://catalog.invalid/api/plants/1/claim", {
        method: "PATCH", headers: { cookie },
      })))
      assert.deepEqual(attempts.map(response => response.status).sort(), [200, 409])
      const volunteer = attempts[0].status === 200 ? 2 : 3
      await send("PATCH", "plants/1/claim", 409, other)
      await send("PUT", "plants/1/complete", 403, other)
      await send("PUT", "plants/1/complete", 403, third)
      await send("PUT", "plants/1/complete", 200, first)
      assert.deepEqual(await db.prepare("SELECT owner, volunteer, done FROM plants WHERE id=1").first(), { owner: 1, volunteer, done: 1 })
      if (personal) {
        const upload = (cookie: string, body: Uint8Array<ArrayBuffer>, slot = "1") =>
          worker.dispatchFetch("https://catalog.invalid/api/drawings/" + slot + "?userId=1", {
            method: "PUT", headers: { cookie, "Content-Type": "text/html", "X-User-ID": "1" }, body,
          })
        const read = async (cookie: string, data: number[], slot = "1") => {
          const response = await send("GET", "drawings/" + slot, 200, cookie)
          assert.equal(response.headers.get("content-type"), "application/octet-stream")
          assert.equal(response.headers.get("content-disposition"), "attachment")
          assert.equal(response.headers.get("x-content-type-options"), "nosniff")
          assert.equal(response.headers.get("cache-control"), "private, no-store")
          assert.deepEqual([...new Uint8Array(await response.arrayBuffer())], data)
        }
        const bytes = new Uint8Array([0, 255, 195, 10, 13, 128])
        await send("GET", "drawings/1", 401)
        assert.equal((await upload("", bytes)).status, 401)
        assert.equal((await upload(first, bytes)).status, 204)
        await send("GET", "drawings/1", 404, other)
        await send("DELETE", "drawings/1", 404, other)
        assert.equal((await upload(other, new Uint8Array([1]))).status, 204)
        assert.equal((await upload(first, new Uint8Array([2]), "2")).status, 204)
        assert.equal((await upload(first, new Uint8Array())).status, 400)
        assert.equal((await upload(first, new Uint8Array(8 * 1024 * 1024 + 1))).status, 413)
        await read(first, [...bytes], "%31")
        const bucket = await worker.getR2Bucket("UPLOADS")
        const { objects } = await bucket.list()
        assert.lengthOf(objects, 3)
        for (const object of objects) assert.match(object.key, /^[a-f0-9]{64}$/)
        assert.equal((await upload(first, new Uint8Array([3]))).status, 204)
        await read(first, [3])
        await send("DELETE", "drawings/1", 204, first)
        await send("GET", "drawings/1", 404, first)
        await read(first, [2], "2")
        await read(other, [1])
        const limit = new Uint8Array(8 * 1024 * 1024).fill(77)
        assert.equal((await upload(first, limit, "2")).status, 204)
        assert.equal((await upload(first, new Uint8Array(limit.length + 1), "2")).status, 413)
        const kept = await send("GET", "drawings/2", 200, first)
        assert.isTrue(Buffer.from(await kept.arrayBuffer()).equals(limit))
      }
      await send("POST", "leave", 204, third)
      if (personal) await send("GET", "drawings/1", 401, third)
    }
    await send("DELETE", "plants/1", 403, other)
    assert.deepEqual(await (await send("GET", "plants", 200, other)).json(), [plant])
    await send("DELETE", "plants/1", 204, first)
    assert.deepEqual(await (await send("GET", "plants", 200, other)).json(), [])
    const rows = await db.prepare("SELECT digest FROM _app_sessions").all<{ digest: string }>()
    assert.lengthOf(rows.results, 2)
    for (const row of rows.results) {
      assert.notInclude(first, row.digest)
      assert.notInclude(other, row.digest)
    }
    const replacement = await join(first)
    await send("GET", "session", 401, first)
    await send("GET", "session", 200, replacement)
    const logout = await send("POST", "leave", 204, replacement)
    assert.include(logout.headers.get("set-cookie") ?? "", "Max-Age=0")
    await send("GET", "session", 401, replacement)
    await send("GET", "session", 200, other)
    await db.prepare("UPDATE _app_sessions SET expires = unixepoch()").run()
    await send("GET", "session", 401, other)
    if (personal) await send("GET", "drawings/1", 401, other)
  } finally {
    await worker.dispose()
  }
}
