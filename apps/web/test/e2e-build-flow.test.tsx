// spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change"; spec/containers/index.md, "Story: Start working in seconds"
// @vitest-environment happy-dom
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { assert, it } from "@effect/vitest"
import { checkedApiKey, ids, threadNumberOf } from "@vc/kit"
import { Layer, ManagedRuntime } from "effect"
import { TestClock } from "effect/testing"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, vi } from "vitest"
import { waitForUi } from "./wait-for-ui.ts"
import { webRequest } from "./web-contract.ts"
import { App } from "../src/App.tsx"
import { clearHomeDraft } from "../src/attachments.ts"
import { clearSeededProjects, makeHttpLists } from "../src/lists.vibe"
import { navigate } from "../src/location.ts"
import { makeHttpSession } from "../src/session.vibe"
import { connectionState, makeHttpTransport, setConnectionState } from "../src/transport.vibe"

await import("../src/Workspace.tsx")

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const cleanups: Array<() => Promise<void>> = []

afterEach(async () => {
  clearHomeDraft()
  clearSeededProjects()
  setConnectionState("connected")
  for (const fn of cleanups.splice(0).reverse()) await fn()
})

const textOf = (value: unknown, fallback = ""): string => (typeof value === "string" ? value : fallback)

const readJsonBody = (req: IncomingMessage): Promise<Record<string, unknown>> =>
  new Promise((resolve) => {
    const chunks: Array<Buffer> = []
    req.on("data", (chunk: Buffer) => chunks.push(chunk))
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8")
      if (!raw) return resolve({})
      try {
        const parsed: unknown = JSON.parse(raw)
        resolve(typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {})
      } catch {
        resolve({})
      }
    })
  })

const corsHeaders = (req: IncomingMessage): Record<string, string> => ({
  "access-control-allow-origin": req.headers.origin ?? "*",
  "access-control-allow-credentials": "true",
  "access-control-allow-methods": "GET, POST, OPTIONS",
  "access-control-allow-headers": "content-type, idempotency-key, x-csrf-token, x-vibecloud-ask, x-slop-person, accept",
})

const writeJson = (req: IncomingMessage, res: ServerResponse, status: number, body: unknown) => {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    ...corsHeaders(req),
    "content-type": "application/json",
    "content-length": Buffer.byteLength(payload),
  })
  res.end(payload)
}

interface CellSnapshot {
  readonly state: unknown
  readonly rows?: ReadonlyArray<unknown>
}

async function startRealShapeServer() {
  const orgId = ids.make("OrgId")
  const personId = ids.make("PersonId")
  const generation = { org: orgId, person: personId, kind: "trial" }
  const containerId = ids.make("ContainerId")
  const toolCalls: Array<{ readonly tool: string; readonly input: Record<string, unknown> }> = []
  const steerReplies: unknown[] = []
  const watchRequests: Array<string> = []
  const historyRequests: Array<Record<string, unknown>> = []
  const watchers = new Map<string, Set<ServerResponse>>()
  let seq = 1

  const projects: Array<Record<string, unknown>> = []
  const deleted: Array<{ id: string; name: string; daysLeft: number }> = []
  let trashAccess = true
  const threads: Array<Record<string, unknown>> = []
  const running: Array<Record<string, unknown>> = []

  const cells = new Map<string, CellSnapshot>([
    [`org:${orgId}/identity/${personId}`, { state: { owners: 1, admins: 0, developers: 0, billers: 0, watched: "Owner", name: "Todo Studio", phase: "Active", suspended: false, daysDeleted: 0 } }],
    [`org:${orgId}/billing/`, { state: { spent: 120, cap: 5000, balance: 2500, productionUp: true, emptyHours: 0 } }],
  ])

  const publish = (sub: string, state: unknown, rows?: ReadonlyArray<unknown>) => {
    cells.set(sub, { state, ...(rows !== undefined ? { rows } : {}) })
    seq += 1
    const payload = `event: frame\ndata: ${JSON.stringify({ sub, frame: { seq, state, ...(rows !== undefined ? { rows } : {}) } })}\n\n`
    for (const res of watchers.get(sub) ?? []) {
      if (!res.writableEnded) res.write(payload)
    }
  }

  const invalidateList = (kind: string) => {
    const sub = `list:${orgId}:${kind}`
    const payload = `event: list_invalidated\ndata: ${JSON.stringify({ sub, kind, scope: orgId, updatedAt: Date.now() })}\n\n`
    for (const res of watchers.get(sub) ?? []) {
      if (!res.writableEnded) res.write(payload)
    }
  }

  const server = createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, corsHeaders(req))
      res.end()
      return
    }
    const url = new URL(req.url ?? "/", "http://127.0.0.1")
    const path = url.pathname

    if (path === "/auth/get-session") {
      return writeJson(req, res, 200, { user: { id: personId, name: "Shaw", email: "shaw@example.com", staff: false } })
    }
    if (path === "/auth/organization/list") {
      return writeJson(req, res, 200, [{ id: orgId, slug: "todo-studio", name: "Todo Studio" }])
    }
    if (req.method === "GET" && path === "/api/v1/staff/access") {
      if (req.headers["x-slop-person"] !== personId) return writeJson(req, res, 403, {})
      res.setHeader("cache-control", "private, no-store")
      return writeJson(req, res, 200, { staff: false })
    }
    if (path === "/api/v1/generation" && req.headers["x-slop-person"] === personId && url.searchParams.get("org") === orgId) {
      return writeJson(req, res, 200, generation)
    }
    if (path === "/api/v1/lists/projects") {
      return writeJson(req, res, 200, { kind: "projects", org: orgId, items: projects, limit: 50, offset: 0 })
    }
    if (path === "/api/v1/lists/deleted" && url.searchParams.get("org") === orgId) {
      if (!trashAccess) return writeJson(req, res, 403, { error: "forbidden" })
      return writeJson(req, res, 200, { kind: "deleted", org: orgId, items: deleted, limit: 50, offset: 0 })
    }
    if (path === "/api/v1/lists/threads") {
      const projectParam = url.searchParams.get("project")
      return writeJson(req, res, 200, { kind: "threads", org: orgId, items: threads.filter((t) => !projectParam || t.project_id === projectParam), limit: 50, offset: 0 })
    }
    if (path === "/api/v1/lists/running") {
      return writeJson(req, res, 200, { kind: "running", org: orgId, items: running, limit: 50, offset: 0 })
    }
    if (path === "/api/v1/lists/waiting") {
      return writeJson(req, res, 200, { kind: "waiting", org: orgId, person: url.searchParams.get("person"), items: [], limit: 50, offset: 0 })
    }
    if (path === "/api/v1/lists/sections") {
      return writeJson(req, res, 200, { kind: "sections", org: orgId, items: [], limit: 50, offset: 0 })
    }
    if (path === "/api/v1/watch") {
      const sub = url.searchParams.get("sub") ?? ""
      watchRequests.push(sub)
      if (sub.includes("/deleted/")) {
        return writeJson(req, res, 400, { error: "invalid cell name" })
      }
      res.writeHead(200, {
        ...corsHeaders(req),
        "content-type": "text/event-stream",
        "cache-control": "no-cache",
        connection: "keep-alive",
      })
      res.flushHeaders()
      const bucket = watchers.get(sub) ?? new Set<ServerResponse>()
      bucket.add(res)
      watchers.set(sub, bucket)
      req.on("close", () => bucket.delete(res))
      if (sub.startsWith("list:")) return
      const existing = cells.get(sub)
      if (existing) {
        seq += 1
        res.write(`event: frame\ndata: ${JSON.stringify({ sub, frame: { seq, ...existing } })}\n\n`)
      } else if (sub.startsWith(`project:${orgId}/`) && sub.includes("/checks/")) {
        const state = { trigger: "NotArrived", result: "Running", position: 0, reused: 0, billed: 0 }
        res.write(`event: frame\ndata: ${JSON.stringify({ sub, frame: { seq: 0, state, rows: [] } })}\n\n`)
      } else {
        res.end(`event: forbidden\ndata: ${JSON.stringify({ sub })}\n\n`)
      }
      return
    }
    if (path === "/api/v1/git/history") {
      const input = await readJsonBody(req)
      historyRequests.push(input)
      if (input.kind === "compare") return writeJson(req, res, 200, {
        kind: "compare", tree: "e".repeat(40), diff: "-due date", stats: "1 deletion", truncated: false,
      })
      const branch = input.branch ?? "develop"
      const head = "d".repeat(40)
      return writeJson(req, res, 200, { kind: "history", branch, head, branches: [branch],
        commits: [
          { sha: head, message: "Add due dates and dark mode", author: "Shaw", date: "2026-12-12T10:00:00Z" },
          { sha: "a".repeat(40), message: "Before due dates", author: "Sam", date: "2026-05-01T12:00:00Z" },
        ],
      })
    }
    if (path.startsWith("/api/v1/tools/")) {
      const tool = decodeURIComponent(path.slice("/api/v1/tools/".length))
      const input = await readJsonBody(req)
      if (!webRequest(req.method, tool, input)) return writeJson(req, res, 400, {})
      const message = ["chat_setMode", "chat_startThread", "chat_steer", "chat_answer", "chat_addToGoal", "chat_attachFile", "chat_clearAttachments"]
      if ((message.includes(tool) || tool.startsWith("swarm_")) && req.headers["x-slop-person"] !== personId) return writeJson(req, res, 403, {})
      toolCalls.push({ tool, input })
      if (tool.startsWith("swarm_")) {
        if (tool === "swarm_steerTask" && steerReplies.length) return writeJson(req, res, 200, steerReplies.shift())
        const phase = tool === "swarm_stopGoal" ? "Stopped" : "Running"
        return writeJson(req, res, 200, { kind: "done", value: { state: { phase } }, seq: ++seq })
      }
      if (tool === "projects_exportProject") {
        const value = { sha: input.selected, digest: "b".repeat(64), size: 1024, expires: Date.now() + 600_000, filename: "todo.tar.gz", href: "/api/v1/git/archive?grant=todo" }
        return writeJson(req, res, 200, { kind: "done", value, seq: ++seq })
      }

      if (tool === "projects_create") {
        const projectId = textOf(input.project)
        const name = textOf(input.name, "Simple todo app")
        projects.unshift({ project_id: projectId, name, slug: "simple-todo", status: "Provisioning", data: { id: projectId, name, running: 1, waiting: 0 } })
        publish(`project:${orgId}/${projectId}/projects/${projectId}`, { name, phase: "Provisioning", provisioned: 2, running: 1, waiting: 0, mirrored: false }, [{ kind: "project_meta", name, prompt: input.prompt, createdAt: Date.now() }])
        publish(`project:${orgId}/${projectId}/hosting/`, { pushed: 0, production: 0, paused: false, stopped: false }, [{ kind: "hosting_detail", previews: [] }])
        return writeJson(req, res, 200, { kind: "done", value: { phase: "Provisioning" }, seq: ++seq })
      }

      if (tool === "chat_startThread") {
        const projectId = textOf(input.project)
        const threadId = textOf(input.thread)
        const promptText = textOf(input.prompt) || textOf(input.message)
        const sub = `thread:${orgId}/${projectId}/${threadId}/chat/${threadId}`
        threads.unshift({ thread_id: threadId, project_id: projectId, title: promptText || "New thread", stage: "Working", need: "NoNeed", mode: "Build", updated_at: Date.now() })
        running.push({ container_id: containerId, status: "running", started_at: Date.now() - 120_000, data: { thread: threadId, title: promptText, harness: "Coordinator", where: "Cloud box" } })
        publish(`container:${orgId}/${projectId}/${containerId}/containers/${containerId}`, { phase: "Provisioning", restored: false, runs: 0, stopped: false }, [{ kind: "container_detail", sandboxId: "sbx_todo_1" }])
        publish(sub, {
          stage: "Working", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: false, checksFailed: false,
          agents: 1, subagents: 0, commands: 1, failures: 0, steers: 0, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
        }, [{
          kind: "chat_meta",
          title: "Simple todo app",
          turns: [
            { id: "t-user-1", clientId: input.clientId, role: "user", kind: "message", mode: "Build", text: promptText, createdAt: Date.now() },
            { id: "t-ack-1", role: "assistant", kind: "ack", text: threads.length === 1 ? "Got it — spinning up a container and building your simple todo app." : "The new thread has a build container.", createdAt: Date.now() },
          ],
          draftAttachments: [],
          buildState: {
            phase: "container",
            currentStep: "Starting build container…",
            containerId,
            sandboxId: "sbx_todo_1",
            steps: [
              { id: "provision", label: "Provision workspace", status: "done" },
              { id: "container", label: "Start container", status: "running", detail: "Starting…" },
              { id: "code", label: "Write code", status: "pending" },
              { id: "checks", label: "Run checks", status: "pending" },
              { id: "preview", label: "Publish preview", status: "pending" },
            ],
          },
        }])
        return writeJson(req, res, 200, { kind: "done", value: { ok: true }, seq: ++seq })
      }

      if (tool === "chat_steer") {
        const projectId = textOf(input.project)
        const threadId = textOf(input.thread)
        const note = textOf(input.note) || textOf(input.message)
        const sub = `thread:${orgId}/${projectId}/${threadId}/chat/${threadId}`
        const current = cells.get(sub)
        const prevMeta = (current?.rows?.[0] as Record<string, unknown> | undefined) ?? {}
        const prevTurns: ReadonlyArray<unknown> = Array.isArray(prevMeta.turns) ? (prevMeta.turns as ReadonlyArray<unknown>) : []
        publish(sub, {
          stage: "Working", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: false, checksFailed: false,
          agents: 1, subagents: 0, commands: 1, failures: 0, steers: 1, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
        }, [{
          ...prevMeta,
          turns: [
            ...prevTurns,
            { id: `t-user-${prevTurns.length + 1}`, clientId: input.clientId, role: "user", kind: "message", mode: "Build", text: note, createdAt: Date.now() },
            { id: `t-ack-${prevTurns.length + 2}`, role: "assistant", kind: "ack", text: "Updating the todo app with due dates and dark mode.", createdAt: Date.now() },
          ],
        }])
        if (input.expectedSha) return res.destroy()
        return writeJson(req, res, 200, { kind: "done", value: { ok: true }, seq: ++seq })
      }

      if (tool === "chat_mergeThread") {
        const projectId = textOf(input.project)
        const threadId = textOf(input.thread)
        const sub = `thread:${orgId}/${projectId}/${threadId}/chat/${threadId}`
        const current = cells.get(sub)
        publish(sub, {
          stage: "Review", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: true, checksFailed: false,
          agents: 0, subagents: 0, commands: 0, failures: 0, steers: 1, stopped: false, restarted: false, paused: false, starterLeft: false, merging: true, merged: false,
        }, current?.rows?.map((row) => {
          if (!row || typeof row !== "object" || !("buildState" in row) || !row.buildState || typeof row.buildState !== "object") return row
          return { ...row, buildState: { ...row.buildState, phase: "checking", currentStep: "Merging to main", mergeError: undefined } }
        }))
        return writeJson(req, res, 200, { kind: "done", value: { ok: true }, seq: ++seq })
      }

      return writeJson(req, res, 200, { kind: "done", value: { ok: true }, seq: ++seq })
    }

    writeJson(req, res, 404, { error: "not found" })
  })

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const port = (server.address() as AddressInfo).port
  const baseUrl = `http://127.0.0.1:${port}`
  const close = async () => {
    for (const set of watchers.values()) {
      for (const res of set) {
        if (!res.writableEnded) res.end()
      }
    }
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }
  return { orgId, personId, generation, containerId, baseUrl, projects, threads, deleted, revokeTrash: () => { trashAccess = false }, toolCalls, steerReplies, watchRequests, historyRequests, cells, publish, invalidateList, close }
}

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  const descriptor = Object.getOwnPropertyDescriptor(proto, "value")
  act(() => {
    descriptor?.set?.call(el, value)
    el.dispatchEvent(new Event("input", { bubbles: true }))
    el.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

function visit(stage: string) {
  const link = [...document.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Project"] a')].find((item) => item.textContent?.trim() === stage)
  if (!link) return assert.fail("Missing stage " + stage)
  act(() => link.click())
}

async function clickButton(label: string) {
  const btn = await waitForUi(() => {
    const found = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label)
    if (!found) assert.fail(`no button "${label}"`)
    assert.isFalse(found.disabled, `button "${label}" is disabled`)
    return found
  }, { timeout: 4000 })
  act(() => btn.click())
  return btn
}

function mountRealApp(initialPath: string, baseUrl: string, clock = false) {
  window.history.replaceState({}, "", initialPath)
  navigate(initialPath, { replace: true })
  const runtime = ManagedRuntime.make(Layer.mergeAll(
    makeHttpSession({ baseUrl }),
    makeHttpTransport({ baseUrl, initialBackoffMs: 10, maxBackoffMs: 40, maxAttempts: 2 }),
    makeHttpLists({ baseUrl }),
    clock ? TestClock.layer() : Layer.empty,
  ))
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  act(() => root.render(<App runtime={runtime} />))
  const close = async () => {
    act(() => root.unmount())
    container.remove()
    await runtime.dispose()
  }
  cleanups.push(close)
  const shows = (text: string) => waitForUi(() => assert.include(document.body.textContent ?? "", text), { timeout: 4000 })
  return { shows, close, advance: (ms: number) => act(() => runtime.runPromise(TestClock.adjust(ms))) }
}

const completedStages = () => [
  { name: "Restore", label: "Set up", status: "ok", cached: true, secs: 1 },
  { name: "Generate", label: "Generate", status: "ok", secs: 2 },
  { name: "Model", label: "Model", status: "ok", cached: true, secs: 1 },
  { name: "Simulate", label: "Simulate", status: "ok", secs: 1 },
  { name: "Replay", label: "Replay", status: "ok", secs: 1 },
  { name: "Types", label: "Types", status: "ok", secs: 2 },
  { name: "Proofs", label: "Proofs", status: "ok", secs: 3 },
  { name: "Tests", label: "Tests", status: "ok", secs: 4 },
  { name: "Exploration", label: "Click-through", status: "ok", secs: 2 },
  { name: "Preview", label: "Deploy preview", status: "ok", secs: 2 },
]

it(`Real-shape todo app lifecycle: prompt -> expandable progress -> 10-stage checks -> embedded preview -> follow-up steer -> merge -> new thread (spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: Decide what waits on me"; spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change")`, async () => {
  const srv = await startRealShapeServer()
  cleanups.push(srv.close)

  const page = mountRealApp("/", srv.baseUrl)
  await page.shows("What do you want to build?")
  const promptBox = await waitForUi(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no home prompt"), { timeout: 4000 })
  setInput(promptBox, "a simple todo app")
  await clickButton("Start")

  await waitForUi(() => {
    assert.isTrue(srv.toolCalls.some((c) => c.tool === "projects_create"))
    assert.isTrue(srv.toolCalls.some((c) => c.tool === "chat_startThread"))
  })
  const projectId = String(srv.toolCalls.find((c) => c.tool === "projects_create")?.input.project)
  const initial = srv.toolCalls.find((c) => c.tool === "chat_startThread")
  assert.strictEqual(initial?.input.mode, "plan")
  const threadId = String(initial?.input.thread)
  assert.isDefined(ids.parse("ProjectId", projectId))
  assert.isDefined(ids.parse("ThreadId", threadId))

  await waitForUi(() => assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/chat`))
  assert.notInclude(document.body.textContent ?? "", "Not found")

  await page.shows("a simple todo app")
  await page.shows("Setting up · 2 of 4")
  const projectState = `project:${srv.orgId}/${projectId}/projects/${projectId}`
  const delayed = { name: "Simple todo app", phase: "Provisioning", provisioned: 3, running: 1, waiting: 0, mirrored: false }
  act(() => srv.publish(projectState, delayed, [{ kind: "project_meta", retryAt: Date.UTC(2030, 1, 1, 12) }]))
  await page.shows("Setting up · 3 of 4")
  await page.shows("Waiting for Slop to confirm build capacity.")
  assert.notInclude(document.body.textContent ?? "", "Drafting your plan")
  assert.lengthOf(srv.toolCalls.filter((c) => c.tool === "projects_create"), 1)
  assert.lengthOf(srv.toolCalls.filter((c) => c.tool === "chat_startThread"), 1)
  act(() => srv.publish(projectState, { ...delayed, phase: "Active", provisioned: 4 }))
  const progress = await clickButton("Setting up your workspace")
  assert.strictEqual(progress.getAttribute("aria-expanded"), "true")
  assert.isNotNull(document.querySelector('[aria-label="Build progress"] [aria-label="running"]'))
  assert.isNull(document.querySelector('main a[href*="/build/"]'))

  const chatSub = `thread:${srv.orgId}/${projectId}/${threadId}/chat/${threadId}`
  const runKey = (revision: string, owner = threadId) => `refs/heads/thread/${owner}:${revision}`
  const checksSub = (revision: string) => `project:${srv.orgId}/${projectId}/checks/${runKey(revision)}`
  const hostingSub = `project:${srv.orgId}/${projectId}/hosting/`
  const thread = threadNumberOf(threadId)
  const sha = "a".repeat(40)
  const previewFor = (revision: string) => `https://tenant-stage.slop.tech/_slop/preview/${"f".repeat(64)}/${revision}/`
  const previewUrl = previewFor(sha)
  const hosting = (state: string, url = previewUrl, revision = sha, owner = threadId, number = thread) => {
    srv.publish(hostingSub, { pushed: 1, production: 0, paused: false, stopped: false }, [{
      kind: "hosting_detail",
      previews: [{ thread: number, threadId: owner, sha: revision, scriptName: "prev-todo-t1", previewUrl: url, state, updatedAt: Date.now() }],
    }])
  }
  const containerSub = `container:${srv.orgId}/${projectId}/${srv.containerId}/containers/${srv.containerId}`

  const checked = (revision: string, fields: Record<string, unknown> = {}, main = false, result = "Passed", owner = threadId) => {
    const id = main ? "refs/heads/main:" + revision : runKey(revision, owner)
    const state = { trigger: main ? "Merge" : "Push", position: 10, result, reused: 2, billed: 18, shows: "NoEvidence", opened: false }
    const detail = [{
      kind: "checks_detail",
      runKey: id,
      thread: main ? "main" : owner,
      sha: revision,
      stages: completedStages(),
      checkLog: "All 10 stages passed in 19s",
      previewUrl,
      ...fields,
    }]
    srv.publish(`project:${srv.orgId}/${projectId}/checks/${id}${main ? ":latest" : ""}`, state, detail)
    if (!main) srv.publish(`project:${srv.orgId}/${projectId}/checks/refs/heads/thread/${owner}`, state, detail)
  }
  act(() => {
    srv.publish(`project:${srv.orgId}/${projectId}/projects/${projectId}`, { name: "Simple todo app", phase: "Active", provisioned: 4, running: 1, waiting: 0, mirrored: false })
    srv.publish(containerSub, { phase: "Busy", restored: true, runs: 1, stopped: false }, [{ kind: "container_detail", sandboxId: "sbx_todo_1", currentCommand: "pnpm test" }])
    checked(sha)
    hosting("Live", previewUrl, sha, "other-thread")
    srv.publish(chatSub, {
      stage: "Review", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: true, checksFailed: false,
      agents: 0, subagents: 0, commands: 0, failures: 0, steers: 0, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
    }, [{
      kind: "chat_meta",
      title: "Simple todo app",
      turns: [
        { id: "t-user-1", role: "user", kind: "message", mode: "Build", text: "a simple todo app", createdAt: 1 },
        { id: "t-ack-1", role: "assistant", kind: "ack", text: "Got it — spinning up a container and building your simple todo app.", createdAt: 2 },
        { id: "t-sum-1", role: "assistant", kind: "summary", text: "Built the todo app with add, complete, and filter actions.", previewUrl, diffSummary: "2 files changed (+48 / -0)", createdAt: 3 },
      ],
      draftAttachments: [],
      buildState: {
        phase: "checking",
        sha,
        runKey: runKey(sha),
        currentStep: "Checking the commit",
        containerId: srv.containerId,
        sandboxId: "sbx_todo_1",
        diffFiles: [
          { path: "src/App.tsx", additions: 28, deletions: 0, patch: "@@ -0,0 +1,2 @@\n+export function App() {\n+  return <h1>Todos</h1>\n+}" },
          { path: "src/TodoList.tsx", additions: 20, deletions: 0, patch: "@@ -0,0 +1,2 @@\n+export function TodoList() {\n+  return <ul />\n+}" },
        ],
        steps: [
          { id: "provision", label: "Provision workspace", status: "done" },
          { id: "container", label: "Start container", status: "done" },
          { id: "code", label: "Write code", status: "done" },
          { id: "checks", label: "Run checks", status: "running" },
          { id: "preview", label: "Publish preview", status: "pending" },
        ],
      },
    }])
  })

  await page.shows("Built the todo app with add, complete, and filter actions.")
  assert.notInclude(document.body.textContent ?? "", "2 files changed")
  await waitForUi(() => assert.include(srv.watchRequests, checksSub(sha)))
  assert.isNull(document.querySelector('[aria-label="Search changed files"]'))
  assert.isNull(document.querySelector('main a[href*="/design?"]'))
  assert.isNull(document.querySelector('main a[href*="/build/"]'))
  visit("Design")
  await page.shows("Waiting for a published preview.")
  await waitForUi(() => assert.include(srv.watchRequests, checksSub(sha)))
  const noCurrentPreview = () => {
    assert.isNull(document.querySelector('iframe[title="Live preview"]'))
    assert.isNull(document.querySelector('a[href*="/ship"][href*="revision="]'))
    assert.notInclude(document.body.textContent ?? "", "Preview ready")
    assert.notInclude(document.body.textContent ?? "", "Ready for review")
    assert.isFalse([...document.querySelectorAll("button")].some((b) => b.textContent?.trim().startsWith("Merge")))
  }
  const noPreview = (retryAccess = false) => {
    noCurrentPreview()
    assert.strictEqual([...document.querySelectorAll("button")].some((b) => b.textContent === "Refresh access"), retryAccess)
    assert.isNull(document.querySelector('a[href*="/_slop/preview/"]'))
    assert.isNull(document.querySelector('a[href="https://slop.tech/signin"]'))
  }
  noPreview()
  act(() => hosting("Failed"))
  await page.shows("This preview is unavailable.")
  noPreview()
  act(() => hosting("Live", previewUrl, "b".repeat(40)))
  await page.shows("Waiting for a published preview.")
  noPreview()
  act(() => hosting("Live", "https://slop.tech/signin"))
  await page.shows("This preview is unavailable.")
  noPreview()
  act(() => hosting("Live", `https://other--app--t${thread}.preview-staging.slop.tech`))
  await page.shows("This preview is unavailable.")
  noPreview()
  act(() => hosting("Live", previewFor("b".repeat(40))))
  await page.shows("This preview is unavailable.")
  noPreview()
  act(() => hosting("Building"))
  await page.shows("Building live preview…")
  noPreview()
  const prior = "b".repeat(40)
  const lastGood = { sha: prior, previewUrl: previewFor(prior) }
  const rebuilding = { thread, threadId, sha, state: "Building", lastGood }
  const publishPrevious = (previews: readonly unknown[], paused = false) =>
    srv.publish(hostingSub, { pushed: 2, production: 0, paused, stopped: false }, [{ kind: "hosting_detail", previews }])
  const previousOnly = () => waitForUi(() => {
    noCurrentPreview()
    const links = document.querySelectorAll<HTMLAnchorElement>('a[href*="/_slop/preview/"]')
    assert.lengthOf(links, 1)
    assert.strictEqual(links[0]?.href, lastGood.previewUrl)
    assert.isNull(links[0]?.closest("[inert]"))
    assert.notInclude(links[0]?.textContent ?? "", prior.slice(0, 8))
    assert.notInclude(document.body.textContent ?? "", "f".repeat(64))
  })
  act(() => publishPrevious([rebuilding]))
  await previousOnly()
  for (const [result, status] of [["Failed", "This preview is unavailable."], ["Cancelled", "Build stopped."], ["Running", "Building live preview…"]] as const) {
    act(() => checked(sha, {}, false, result))
    await page.shows(status)
    await previousOnly()
  }
  for (const invalid of [
    [{ ...rebuilding, threadId: "other-thread" }],
    [{ ...rebuilding, thread: thread + 1 }],
    [rebuilding, rebuilding],
    [{ ...rebuilding, sha: "c".repeat(40) }],
    [{ ...rebuilding, lastGood: { sha, previewUrl } }],
    [{ ...rebuilding, lastGood: { sha: prior, previewUrl } }],
    [{ ...rebuilding, lastGood: { sha: prior, previewUrl: "https://slop.tech/signin" } }],
    [{ ...rebuilding, state: "Lapsed" }],
  ]) {
    act(() => publishPrevious(invalid))
    await waitForUi(noPreview)
    act(() => publishPrevious([rebuilding]))
    await previousOnly()
  }
  act(() => publishPrevious([rebuilding], true))
  await waitForUi(noPreview)
  act(() => checked(sha))
  act(() => hosting("Live"))
  await page.shows("Open preview")
  assert.isNull(document.querySelector(`a[href="${lastGood.previewUrl}"]`))
  for (const invalid of [{ sha: undefined }, { sha: "b".repeat(40) }, { runKey: runKey("c".repeat(40)) }, { thread: "other-thread" }, { stages: [] }]) {
    act(() => checked(sha, invalid))
    await page.shows("Waiting for a published preview.")
    noPreview()
    act(() => checked(sha))
    await page.shows("Open preview")
  }

  visit("Build")
  await clickButton("All 10 stages passed")
  await page.shows("Click-through")
  await page.shows("All 10 stages passed in 19s")

  visit("Design")
  const iframe = await waitForUi(() => document.querySelector<HTMLIFrameElement>('iframe[title="Live preview"]') ?? assert.fail("no preview iframe"), { timeout: 4000 })
  assert.strictEqual(iframe.getAttribute("src"), previewUrl)
  assert.notInclude(document.body.textContent ?? "", "f".repeat(64))
  const copyMember = document.querySelector<HTMLButtonElement>('button[aria-label="Copy member link"]') ?? assert.fail("missing member link")
  act(() => copyMember.click())
  const member = new URL(await navigator.clipboard.readText())
  assert.strictEqual(member.origin, window.location.origin)
  assert.strictEqual(member.pathname, `/${srv.orgId}/${projectId}/design`)
  assert.deepEqual([...member.searchParams], [["revision", sha], ["view", "edit"]])
  assert.strictEqual(member.hash, "")
  assert.strictEqual(iframe.getAttribute("sandbox"), "allow-scripts allow-forms")
  assert.strictEqual(iframe.getAttribute("referrerpolicy"), "no-referrer")
  assert.isFalse(iframe.hasAttribute("srcdoc"))
  const tablet = await clickButton("Tablet")
  assert.strictEqual(tablet.getAttribute("aria-pressed"), "true")
  assert.strictEqual(document.querySelector('iframe[title="Live preview"]'), iframe)
  assert.strictEqual(iframe.getAttribute("src"), previewUrl)
  assert.strictEqual(iframe.getAttribute("sandbox"), "allow-scripts allow-forms")
  await clickButton("Mobile")
  assert.strictEqual(tablet.getAttribute("aria-pressed"), "false")
  assert.include(iframe.className, "w-[375px]")
  const hostingReads = () => srv.watchRequests.filter((sub) => sub === hostingSub).length
  const beforeRefresh = hostingReads()
  const replacement = previewUrl.replace("f".repeat(64), "f".repeat(32) + "d".repeat(32))
  const livePreview = { thread, threadId, sha, scriptName: "prev-todo-t1", previewUrl, state: "Live" }
  act(() => publishPrevious([livePreview, { ...livePreview, thread: thread + 1, threadId: "other-thread" }]))
  assert.isTrue(iframe.isConnected)
  act(() => publishPrevious([{ ...livePreview, previewUrl: replacement }]))
  await waitForUi(() => assert.isNotNull(document.querySelector(`a[href="${replacement}"]`)))
  assert.isTrue(iframe.isConnected)
  assert.strictEqual(iframe.getAttribute("src"), previewUrl)
  assert.isNull(document.querySelector(`a[href="${previewUrl}"]`))
  assert.strictEqual(hostingReads(), beforeRefresh)
  const refreshPreview = async (state: string, url: string, button = "Refresh") => {
    srv.cells.set(hostingSub, { state: { pushed: 1, production: 0, paused: false, stopped: false }, rows: [{
      kind: "hosting_detail", previews: [{ thread, threadId, sha, scriptName: "prev-todo-t1", previewUrl: url, state }],
    }] })
    await clickButton(button)
  }
  await refreshPreview("Live", previewUrl)
  await waitForUi(() => {
    const current = document.querySelector<HTMLIFrameElement>('iframe[title="Live preview"]') ?? assert.fail("Missing refreshed preview")
    assert.isFalse(iframe.isConnected)
    assert.strictEqual(current.getAttribute("src"), previewUrl)
    assert.include(current.className, "w-[375px]")
  })
  assert.strictEqual(hostingReads(), beforeRefresh + 1)
  const actionsBeforeRetry = srv.toolCalls.length
  await refreshPreview("Live", "")
  await page.shows("Could not load the preview link.")
  noPreview(true)
  await refreshPreview("Live", replacement, "Refresh access")
  await waitForUi(() => {
    const current = document.querySelector<HTMLIFrameElement>('iframe[title="Live preview"]') ?? assert.fail("Missing renewed preview")
    assert.strictEqual(current.getAttribute("src"), replacement)
    assert.include(current.className, "w-[375px]")
    assert.isNull(document.querySelector(`a[href="${previewUrl}"]`))
  })
  assert.strictEqual(hostingReads(), beforeRefresh + 3)
  assert.strictEqual(srv.toolCalls.length, actionsBeforeRetry)
  const registration = previewUrl.replace("f".repeat(64), "a".repeat(64))
  act(() => hosting("Live", registration))
  await waitForUi(() => assert.strictEqual(document.querySelector('iframe[title="Live preview"]')?.getAttribute("src"), registration))
  await refreshPreview("Lapsed", "")
  await page.shows("This preview has expired.")
  noPreview()
  act(() => hosting("Live"))
  await page.shows("Open preview")
  act(() => hosting("Lapsed"))
  await page.shows("This preview has expired.")
  noPreview()
  visit("Build")
  await page.shows("Preview expired")
  noPreview()
  act(() => hosting("Live", ""))
  await waitForUi(() => assert.strictEqual(document.querySelector('main [role="status"] h2')?.textContent, "Preview access unavailable"), { timeout: 4000 })
  noPreview(true)
  const buildReads = hostingReads()
  const buildActions = srv.toolCalls.length
  await refreshPreview("Live", replacement, "Refresh access")
  await page.shows("Review design")
  await page.shows("Merge for release")
  assert.strictEqual(hostingReads(), buildReads + 1)
  assert.strictEqual(srv.toolCalls.length, buildActions)
  act(() => hosting("Lapsed"))
  await page.shows("Preview expired")
  const backToChat = await waitForUi(() => {
    const link = [...document.querySelectorAll<HTMLAnchorElement>("main a")].find((item) => item.textContent === "Open chat") ?? assert.fail("Missing chat recovery")
    assert.isNull(link.closest("[inert]"))
    return link
  })
  noPreview()
  act(() => backToChat.click())
  await waitForUi(() => assert.include(window.location.pathname, "/chat"))
  act(() => hosting("Live"))
  await page.shows("Open design")
  const edit = document.querySelector<HTMLAnchorElement>('main a[href*="/design?"]') ?? assert.fail("Missing design link")
  assert.strictEqual(new URLSearchParams(edit.search).get("revision"), sha)
  assert.strictEqual(new URLSearchParams(edit.search).get("view"), "edit")
  act(() => edit.click())
  await waitForUi(() => assert.strictEqual(document.querySelector('iframe[title="Live preview"]')?.getAttribute("src"), previewUrl))

  const composer = await waitForUi(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no composer"), { timeout: 4000 })
  setInput(composer, "add due dates and dark mode")
  const mark = async () => {
    await clickButton("Mark a spot")
    const picker = document.querySelector<HTMLButtonElement>('button[aria-label="Place a mark on the preview"]') ?? assert.fail("No mark picker")
    picker.getBoundingClientRect = () => new DOMRect(0, 0, 768, 460)
    act(() => picker.click())
  }
  await clickButton("Tablet")
  await mark()
  assert.strictEqual(composer.value, "add due dates and dark mode")
  assert.isFalse(srv.toolCalls.some((c) => c.tool === "chat_steer" || c.tool === "review_share" || c.tool === "review_comment"))
  act(() => hosting("Lapsed"))
  await page.shows("This preview has expired.")
  await waitForUi(() => assert.isNull(composer.closest("[inert]")))
  await act(() => composer.form?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })))
  await clickButton("Remove mark")
  assert.strictEqual(composer.value, "add due dates and dark mode")
  assert.isFalse(srv.toolCalls.some((c) => c.tool === "chat_steer"))
  act(() => hosting("Live"))
  await mark()
  const renewed = previewUrl.replace("f".repeat(64), "f".repeat(32) + "e".repeat(32))
  const actionsBeforeRefresh = srv.toolCalls.length
  await refreshPreview("Live", renewed)
  await waitForUi(() => {
    assert.strictEqual(document.querySelector('iframe[title="Live preview"]')?.getAttribute("src"), renewed)
    assert.isNotNull(document.querySelector('[aria-label="Marked spot"]'))
    assert.isTrue([...document.querySelectorAll<HTMLAnchorElement>("a")].some(link => link.textContent === "Open preview" && link.href === renewed))
  })
  assert.strictEqual(composer.value, "add due dates and dark mode")
  assert.strictEqual(srv.toolCalls.length, actionsBeforeRefresh)
  const marked = "Tablet preview (768 × 460) · 50% from the left, 50% from the top\nadd due dates and dark mode"
  await clickButton("Send")
  await waitForUi(() => assert.deepStrictEqual(srv.toolCalls.filter((c) => c.tool === "chat_steer").map(({ input }) =>
    [input.project, input.thread, input.expectedSha, input.note, input.mode]), [[projectId, threadId, sha, marked, undefined]]))
  await page.shows(marked)
  await waitForUi(() => assert.isFalse(new URLSearchParams(window.location.search).has("revision")))
  await waitForUi(() => {
    assert.strictEqual(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]')?.value, "")
    assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Remove mark"))
  })
  assert.isTrue(window.location.pathname.endsWith("/design"))
  noPreview()

  const userBubbles = [...document.querySelectorAll("p")].filter((el) => el.textContent === marked)
  assert.strictEqual(userBubbles.length, 1)

  const next = "d".repeat(40)
  const plan = {
    requirements: "## Tasks\n### Complete a task\nMark a task complete.\n## Dates\nShow due dates in the local timezone.",
    apiChecks: [
      { story: "Complete a task", method: "PATCH", path: "/api/tasks/:id", status: 204 },
      { story: "List deadlines", method: "GET", path: "/api/deadlines", status: 200 },
    ],
  } as const
  act(() => {
    checked(next, { sha })
    hosting("Live", previewFor(next), next)
    srv.publish(chatSub, {
      stage: "Review", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: true, checksFailed: false,
      agents: 0, subagents: 0, commands: 0, failures: 0, steers: 1, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
    }, [{
      kind: "chat_meta",
      title: "Simple todo app",
      turns: [
        { id: "t-user-1", role: "user", kind: "message", mode: "Build", text: "a simple todo app", createdAt: 1 },
        { id: "t-user-2", clientId: srv.toolCalls.find((c) => c.tool === "chat_steer")?.input.clientId, role: "user", kind: "message", mode: "Build", text: marked, createdAt: 4 },
        { id: "t-sum-2", role: "assistant", kind: "summary", text: "Added due dates and dark mode toggle.", previewUrl, createdAt: 5 },
      ],
      draftAttachments: [],
      buildState: {
        phase: "checking", runKey: runKey(next), sha: next, currentStep: "Checking the commit", steps: [],
        ...plan,
      },
    }])
  })

  await waitForUi(() => assert.include(srv.watchRequests, checksSub(next)))
  await page.shows("Waiting for a published preview.")
  noPreview()
  act(() => checked(next))
  await page.shows("Open preview")
  visit("Plan")
  await page.shows("Mark a task complete.")
  await page.shows("Show due dates in the local timezone.")
  const dates = document.querySelector<HTMLAnchorElement>('nav[aria-label="PRD sections"] a[href$="/plan-dates"]') ?? assert.fail("No dates section")
  act(() => dates.click())
  await page.shows("Show due dates in the local timezone.")
  assert.notInclude(document.body.textContent ?? "", "Mark a task complete.")
  const full = document.querySelector<HTMLAnchorElement>('nav[aria-label="PRD sections"] a[href$="/prd"]') ?? assert.fail("Missing full plan")
  act(() => full.click())
  await page.shows("Mark a task complete.")
  const task = document.querySelector<HTMLAnchorElement>('a[href*="/prd/plan-tasks?story=complete-a-task"]') ?? assert.fail("Missing story")
  act(() => task.click())
  await page.shows("View in Design")
  await page.shows("PATCH /api/tasks/:id · 204")
  assert.notInclude(document.body.textContent ?? "", "/api/deadlines")
  const design = document.querySelector<HTMLAnchorElement>(`a[href*="/design?"][href*="revision=${next}"]`) ?? assert.fail("Missing checked design")
  act(() => design.click())
  await waitForUi(() => assert.strictEqual(document.querySelector('iframe[title="Live preview"]')?.getAttribute("src"), previewFor(next)))
  assert.strictEqual(new URLSearchParams(window.location.search).get("story"), "complete-a-task")
  visit("Build")
  await page.shows("Build complete")
  await page.shows("All 10 stages passed")
  await page.shows("Mark a task complete.")
  const publishTab = () => [...document.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Project"] a')].find(a => a.textContent?.trim() === "Publish") ?? assert.fail("Missing Publish tab")
  await waitForUi(() => assert.strictEqual(publishTab().title, "Review the preview, then merge in Build. Publish opens when checks pass on main."))
  assert.strictEqual(publishTab().dataset.blocked, "true")
  assert.isFalse(publishTab().hasAttribute("aria-disabled"))
  assert.isNull(document.querySelector('nav[aria-label="Project tabs"] a[aria-disabled]'))
  assert.strictEqual(publishTab().getAttribute("aria-description"), publishTab().title)
  assert.strictEqual(document.querySelector('nav[aria-label="Project tabs"] a[href*="/ship"]')?.getAttribute("aria-description"), publishTab().title)
  const beforeStatusRefresh = srv.toolCalls.length
  const confirmed = srv.cells.get(chatSub)
  if (!confirmed?.state || typeof confirmed.state !== "object") assert.fail("Missing checked thread")
  const unconfirmed = { ...confirmed.state, checksPassed: false }
  const conflicted = { ...unconfirmed, cantMerge: true }
  act(() => srv.publish(chatSub, conflicted, confirmed.rows))
  await page.shows("Resolve the conflict in Chat")
  const mergeError = "The earlier merge could not be confirmed."
  act(() => srv.publish(chatSub, { ...conflicted, stage: "Done" }, [{
    kind: "chat_meta", title: "Simple todo app",
    turns: [{ id: "t-closed", role: "system", kind: "error", text: mergeError }],
    buildState: { phase: "done", runKey: runKey(next), sha: next, mergeError, currentStep: "Closed without merging", steps: [], ...plan },
  }]))
  await page.shows("Closed without merging")
  assert.notInclude(document.body.textContent ?? "", "Resolve the conflict in Chat")
  assert.notInclude(document.body.textContent ?? "", mergeError)
  assert.isNull(document.querySelector('[aria-label="Build needs attention"]'))
  visit("Chat")
  await page.shows("Earlier attempt failed")
  assert.include(document.querySelector('[aria-label="Conversation history"]')?.textContent ?? "", mergeError)
  visit("Build")
  await page.shows("Closed without merging")
  act(() => srv.publish(chatSub, { ...unconfirmed, starterLeft: true }, confirmed.rows))
  await page.shows("Continue on your account in Chat")
  assert.notInclude(document.body.textContent ?? "", "Refresh thread")
  act(() => srv.publish(chatSub, unconfirmed, confirmed.rows))
  await page.shows("Waiting for thread confirmation")
  await page.shows("All 10 stages passed")
  assert.notInclude(document.body.textContent ?? "", "Preparing preview")
  assert.notInclude(document.body.textContent ?? "", "Merge for release")
  assert.isNull(document.querySelector('main a[href*="/design?"]'))
  const chatReads = () => srv.watchRequests.filter((sub) => sub === chatSub).length
  const previousReads = chatReads()
  srv.cells.set(chatSub, confirmed)
  await clickButton("Refresh thread")
  await waitForUi(() => assert.isAbove(chatReads(), previousReads))
  await page.shows("Build complete")
  assert.notInclude(document.body.textContent ?? "", "Refresh thread")
  assert.strictEqual(srv.toolCalls.length, beforeStatusRefresh)
  const canRefreshStatus = (reason: string) => {
    assert.strictEqual(publishTab().title, reason)
    assert.isNull(document.querySelector("main[inert], main #view[inert]"))
    assert.notInclude(document.querySelector("main")?.textContent ?? "", "Merge for release")
    assert.isNull(document.querySelector('main a[href*="/design?"]'))
  }
  const branchStatus = `project:${srv.orgId}/${projectId}/checks/refs/heads/thread/${threadId}`
  act(() => srv.publish(branchStatus, null))
  await page.shows("Check results unavailable")
  canRefreshStatus("Could not load check results. Review the build before publishing.")
  act(() => checked(next))
  await clickButton("Refresh check results")
  await page.shows("Build complete")
  act(() => srv.publish(hostingSub, null))
  await page.shows("Preview status unavailable")
  canRefreshStatus("Could not check whether the app is ready to publish.")
  act(() => hosting("Live", previewFor(next), next))
  await clickButton("Refresh preview status")
  await page.shows("Build complete")
  assert.strictEqual(srv.toolCalls.length, beforeStatusRefresh)
  const reviewDesign = document.querySelector<HTMLAnchorElement>('main a[href*="/design?"]') ?? assert.fail("Missing design link from Build")
  act(() => reviewDesign.click())
  await clickButton("Tablet")
  await mark()
  await waitForUi(() => {
    assert.isTrue(window.location.pathname.endsWith("/design"))
    assert.strictEqual(new URLSearchParams(window.location.search).get("revision"), next)
    assert.isNotNull(document.querySelector('[aria-label="Marked spot"]'))
    assert.strictEqual(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]')?.value, "")
  })
  await clickButton("Remove mark")
  assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_steer").length, 1)
  visit("Build")
  await page.shows("Build complete")
  const reviewUndo = async (branch: string, head: string, fromBuild = false) => {
    if (!fromBuild) visit("Chat")
    await clickButton("Undo")
    await page.shows("Undo in a new chat")
    assert.deepStrictEqual(srv.historyRequests.at(-1), { org: srv.orgId, project: projectId, kind: "compare", branch, head, selected: next, action: "undo" })
    await clickButton("Cancel")
    assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_startThread").length, fromBuild ? 4 : 1)
    if (!fromBuild) visit("Build")
  }
  await reviewUndo("thread/" + threadId, next)
  const mirror = (mirrored?: boolean) => srv.publish(`project:${srv.orgId}/${projectId}/projects/${projectId}`,
    { name: "Simple todo app", phase: "Active", provisioned: 4, running: 0, waiting: 0, mirrored }, [{ kind: "project_meta", name: "Simple todo app", githubRepo: "acme/todo" }])
  act(() => mirror(true))
  await waitForUi(() => assert.isNotNull(document.querySelector('a[href="https://github.com/acme/todo/pulls"]')))
  assert.strictEqual(publishTab().title, "Review the preview, then merge on GitHub. Publish opens when checks pass on main.")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Merge for release"))
  act(() => mirror())
  await waitForUi(() => assert.isNull(document.querySelector('a[href="https://github.com/acme/todo/pulls"]')))
  assert.strictEqual(publishTab().title, "Publish opens when checks pass on main.")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Merge for release"))
  act(() => mirror(false))
  await page.shows("Merge for release")
  const storyBuild = window.location.pathname + window.location.search
  act(() => navigate(`/${srv.orgId}/${projectId}/settings/history`))
  await clickButton("View history")
  await clickButton("Select for export")
  await clickButton("Export source")
  await waitForUi(() => assert.equal(document.querySelector("a[download]")?.getAttribute("href"), "/api/v1/git/archive?grant=todo"))
  assert.deepStrictEqual(srv.toolCalls.find((c) => c.tool === "projects_exportProject")?.input, { org: srv.orgId, project: projectId, selected: next, scope: "source" })
  act(() => navigate(storyBuild))
  await page.shows("Mark a task complete.")
  visit("Plan")
  await page.shows("Mark a task complete.")
  assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/prd/plan-tasks`)
  assert.strictEqual(new URLSearchParams(window.location.search).get("story"), "complete-a-task")
  assert.notInclude(document.body.textContent ?? "", "Show due dates in the local timezone.")
  visit("Build")
  await clickButton("Merge for release")
  await waitForUi(() => assert.deepStrictEqual(srv.toolCalls.filter((c) => c.tool === "chat_mergeThread").map((c) => c.input),
    [{ org: srv.orgId, project: projectId, thread: threadId, expectedSha: next }]))
  await page.shows("Merging for release")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent?.trim() === "Merge"))
  act(() => srv.publish(chatSub, { stage: "Review", checksPassed: true, merging: false, merged: false }, [{
    kind: "chat_meta",
    title: "Simple todo app",
    turns: [{ id: "t-error", role: "system", kind: "error", text: "Could not confirm a merge to main." }],
    buildState: { phase: "failed", runKey: runKey(next), sha: next, mergeError: "Could not confirm a merge to main.", currentStep: "Merge failed", steps: [] },
  }]))
  await page.shows("Could not confirm a merge to main.")
  await clickButton("Retry merge")
  await waitForUi(() => assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_mergeThread").length, 2))
  await page.shows("Merging for release")
  const merged = "b".repeat(40)
  act(() => srv.publish(chatSub, { stage: "Done", checksPassed: true, merging: false, merged: true }, [{
    kind: "chat_meta",
    title: "Simple todo app",
    turns: [
      { id: "t-user-2", clientId: srv.toolCalls.find((c) => c.tool === "chat_steer")?.input.clientId, role: "user", kind: "message", mode: "Build", text: marked, createdAt: 4 },
      { id: "t-sum-2", role: "assistant", kind: "summary", text: "Added due dates and dark mode toggle.", createdAt: 5 },
      { id: "t-success", role: "system", kind: "summary", text: "Merged to main." },
    ],
    buildState: { phase: "done", sha: merged, threadSha: next, currentStep: "Merged to main", steps: [], ...plan },
  }]))
  await page.shows("Checking merged revision")
  const releaseLink = () => document.querySelector<HTMLAnchorElement>('main a[href*="/ship?"]')
  await waitForUi(() => assert.strictEqual(publishTab().title, "Publish opens when checks pass on main."))
  assert.isNull(releaseLink())
  act(() => checked(merged, { sha }, true))
  await page.shows("Checking merged revision")
  assert.isNull(releaseLink())
  const mainRun = `refs/heads/main:${merged}`
  const mainHead = `project:${srv.orgId}/${projectId}/checks/refs/heads/main`
  const failedMain = { trigger: "Merge", result: "Failed", position: 9, opened: true }
  const failedDetails = [{
    kind: "checks_detail", thread: "main", sha: merged, runKey: mainRun,
    stages: [{ name: "Preview", status: "fail", access: {
      org: srv.orgId, project: projectId, ref: "refs/heads/main", sha: merged,
      requirements: [{ kind: "secret_text", name: "APP_KEY" }],
    } }],
  }]
  act(() => {
    srv.publish(`${mainHead}:${merged}:latest`, failedMain, failedDetails)
    srv.publish(mainHead, failedMain, failedDetails)
  })
  await page.shows("Production needs access")
  assert.isNull(releaseLink())
  const setupRequest = () => document.querySelector<HTMLAnchorElement>('main a[download="request.json"]')
  assert.isNotNull(setupRequest())
  const newer = "c".repeat(40)
  act(() => srv.publish(mainHead, failedMain, [{ ...failedDetails[0], sha: newer, runKey: `refs/heads/main:${newer}` }]))
  await waitForUi(() => {
    assert.isNull(setupRequest())
    assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Retry checks"))
  })
  await page.shows("Checks failed at Preview.")
  act(() => srv.publish(mainHead, failedMain, failedDetails))
  await clickButton("Retry checks")
  await waitForUi(() => assert.deepStrictEqual(srv.toolCalls.filter(c => c.tool === "checks_retryRevision").map(c => c.input), [{
    org: srv.orgId, project: projectId, expectedRun: mainRun,
  }]))
  const mainAttempt = `${mainRun}:${ids.make("ContainerId")}`
  act(() => checked(merged, { runKey: mainAttempt }, true))
  await page.shows("Ready for release review")
  await waitForUi(() => assert.isFalse(publishTab().hasAttribute("data-blocked")))
  assert.isFalse(publishTab().hasAttribute("aria-disabled"))
  assert.strictEqual(publishTab().title, "")
  assert.deepStrictEqual(Object.fromEntries(new URLSearchParams(releaseLink()?.search)), { thread: threadId, revision: merged })
  const allChecks = [...document.querySelectorAll<HTMLAnchorElement>("main a")].find((a) => a.textContent === "2 backend checks in Plan") ?? assert.fail("Missing plan checks")
  act(() => allChecks.click())
  await page.shows("GET /api/deadlines · 200")
  await page.shows("List deadlines")
  await page.shows("Mark a task complete.")
  assert.strictEqual(window.location.pathname + window.location.search, `/${srv.orgId}/${projectId}/prd?thread=${threadId}`)
  await page.shows("Expected backend checks")
  const mainReceipt = checkedApiKey(merged, plan.requirements, plan.apiChecks)
  const checkedHead = (fields: Record<string, unknown> = {}) => act(() =>
    srv.publish(mainHead, { trigger: "Merge", position: 10, result: "Passed" }, [{
      kind: "checks_detail", thread: "main", sha: merged, runKey: mainAttempt, checkedApi: mainReceipt, stages: completedStages(), ...fields,
    }]))
  checkedHead()
  await page.shows("Expected backend checks")
  act(() => checked(merged, { runKey: mainAttempt, checkedApi: mainReceipt }, true))
  await page.shows("Backend checks passed")
  for (const invalid of [
    { runKey: mainRun },
    { sha: newer, runKey: `refs/heads/main:${newer}` },
    { checkedApi: checkedApiKey(next, plan.requirements, plan.apiChecks) },
    { stages: completedStages().slice(0, -1) },
  ]) {
    checkedHead(invalid)
    await page.shows("Expected backend checks")
    checkedHead()
    await page.shows("Backend checks passed")
  }
  act(() => checked(merged, { runKey: mainAttempt }, true))
  await page.shows("Expected backend checks")
  act(() => checked(merged, { runKey: mainAttempt, checkedApi: mainReceipt }, true))
  await page.shows("Backend checks passed")
  visit("Build")
  await page.shows("Ready for release review")
  await page.shows("2 passed backend checks in Plan")
  act(() => srv.publish(mainHead, failedMain, failedDetails))
  await page.shows("2 backend checks in Plan")
  checkedHead()
  await page.shows("2 passed backend checks in Plan")
  await reviewUndo("main", merged)
  const bell = document.querySelector<HTMLButtonElement>('header button[aria-label*="waiting on you" i]') ?? assert.fail("No project notifications")
  act(() => bell.click())
  const notice = await waitForUi(() => document.querySelector<HTMLAnchorElement>(`a[href$="/build/${threadId}?revision=${merged}"]`) ?? assert.fail("Missing release review notice"))
  act(() => notice.click())
  await waitForUi(() => assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/build/${threadId}`))
  await page.shows("Ready for release review")
  visit("Chat")
  await page.shows("Start new thread")

  const nextComposer = await waitForUi(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no done composer"), { timeout: 4000 })
  setInput(nextComposer, "add keyboard shortcuts")
  const picker = nextComposer.form?.querySelector<HTMLInputElement>('input[aria-label="Add files"]') ?? assert.fail("Missing follow-up picker")
  assert.isFalse(picker.disabled)
  const shortcuts = new File(["Ctrl+S to save"], "shortcuts.txt", { type: "text/plain" })
  Object.defineProperty(picker, "files", { value: [shortcuts], configurable: true })
  act(() => { picker.dispatchEvent(new Event("change", { bubbles: true })) })
  await page.shows(shortcuts.name)
  assert.isFalse(srv.toolCalls.some((call) => call.tool === "chat_attachFile" && call.input.thread === threadId))
  await clickButton("Start new thread")
  await waitForUi(() => {
    const starts = srv.toolCalls.filter((call) => call.tool === "chat_startThread")
    assert.lengthOf(starts, 2)
    const created = ids.parse("ThreadId", starts[1]?.input.thread) ?? assert.fail("Missing new thread")
    assert.notStrictEqual(created, threadId)
    assert.deepInclude((starts[1]?.input.attachments as ReadonlyArray<Record<string, unknown>>)[0] ?? {}, { name: shortcuts.name, content: "Ctrl+S to save" })
    assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/chat/${created}`)
    assert.include(srv.watchRequests, `thread:${srv.orgId}/${projectId}/${created}/chat/${created}`)
    assert.include(document.body.textContent ?? "", "add keyboard shortcuts")
    assert.include(document.body.textContent ?? "", "Setting up your workspace")
  })
  act(() => navigate(`/${srv.orgId}/${projectId}/chat/${threadId}`))
  await clickButton("Undo")
  await clickButton("Undo in a new chat")
  const recovery = await waitForUi(() => srv.toolCalls.find((call) => call.tool === "chat_startThread" && call.input.recovery)?.input ?? assert.fail("Missing recovery"))
  assert.deepStrictEqual(recovery.recovery, { branch: "main", action: "undo", head: merged, selected: next, tree: "e".repeat(40) })
  const recoveryThread = ids.parse("ThreadId", recovery.thread) ?? assert.fail("Missing recovery thread")
  assert.notStrictEqual(recoveryThread, threadId)
  await waitForUi(() => assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/chat/${recoveryThread}`))
  assert.strictEqual(connectionState(), "connected")

  act(() => navigate(`/${srv.orgId}/${projectId}/settings/history`))
  await clickButton("View history")
  await clickButton("Compare")
  await clickButton("Restore as a new change")
  const restored = await waitForUi(() => {
    const start = srv.toolCalls.filter((call) => call.tool === "chat_startThread").at(-1)
    assert.deepStrictEqual(start?.input.recovery, { action: "restore", branch: "develop", selected: sha, head: next, tree: "e".repeat(40) })
    const restoredThread = ids.parse("ThreadId", start?.input.thread) ?? assert.fail("Missing recovery thread")
    assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/chat/${restoredThread}`)
    return restoredThread
  })
  const buildPath = `/${srv.orgId}/${projectId}/build/${restored}`
  const latest = `project:${srv.orgId}/${projectId}/checks/refs/heads/thread/${restored}`
  const previous = "1".repeat(40)
  const failed = "2".repeat(40)
  const branchStory = {
    file: "spec/index.md", story: "Restore a task", body: "I want to bring a completed task back.",
    rules: [{ id: "restored", hash: "e".repeat(64), title: "Restored tasks are open", state: "proved", quint: "pure def alwaysRestored(t: Task): bool = t.restored implies t.open" }],
  }
  const noThreadRules = () => assert.notInclude(document.body.textContent ?? "", "Rules in this thread")
  const result = (revision: string, outcome: "Failed" | "Cancelled") => srv.publish(latest, {
    trigger: "Push", result: outcome, position: 0,
  }, [{
    kind: "checks_detail", thread: restored, sha: revision, runKey: runKey(revision, restored),
    ...(outcome === "Cancelled" ? { rules: [branchStory] } : {}),
    stages: [{ name: "Restore", label: "Set up", status: outcome === "Failed" ? "fail" : "off", log: outcome === "Failed" ? "Lockfile mismatch" : undefined }],
  }])
  act(() => {
    srv.publish(`thread:${srv.orgId}/${projectId}/${restored}/chat/${restored}`, { stage: "Review", mode: "Build" }, [{
      kind: "chat_meta", turns: [], title: "Restore earlier version", draftAttachments: [],
      buildState: { phase: "checking", sha: previous, runKey: runKey(previous, restored), currentStep: "Checking", steps: [] },
    }])
    result(previous, "Cancelled")
    navigate(buildPath)
  })
  await page.shows("Checks cancelled")
  await clickButton("Checks cancelled · 0 of 1 passed")
  await page.shows("Set up · Cancelled")
  noThreadRules()
  act(() => result(failed, "Failed"))
  await page.shows("Lockfile mismatch")
  await page.shows("Set up failed · 0 of 1 passed")
  await page.shows(failed.slice(0, 12))
  assert.notInclude(document.body.textContent ?? "", previous.slice(0, 12))
  act(() => navigate(buildPath + "?revision=" + previous))
  const latestBuild = await waitForUi(() => document.querySelector<HTMLAnchorElement>(`a[href="${buildPath}"]`) ?? assert.fail("No latest build"))
  act(() => latestBuild.click())
  await page.shows("Lockfile mismatch")
  const access = {
    org: srv.orgId, project: projectId, ref: `refs/heads/thread/${restored}`, sha: failed,
    requirements: [{ kind: "secret_text", name: "AUTH_DIGEST_KEY" }, { kind: "service", name: "INDEX", entrypoint: "Index" }],
  }
  const needsAccess = (commit: string) => act(() => srv.publish(latest, {
    trigger: "Push", result: "Failed", position: 9,
  }, [{
    kind: "checks_detail", thread: restored, sha: failed, runKey: runKey(failed, restored), rules: [branchStory],
    stages: [{ name: "Preview", status: "fail", access: { ...access, sha: commit, private: "private-token" } }],
  }]))
  needsAccess(failed)
  const download = await waitForUi(() => document.querySelector<HTMLAnchorElement>('a[download="request.json"]') ?? assert.fail("Missing connection request"))
  assert.deepStrictEqual(JSON.parse(decodeURIComponent(download.href.split(",")[1] ?? "")), access)
  noThreadRules()
  needsAccess(previous)
  await waitForUi(() => assert.isNull(document.querySelector('a[download="request.json"]')))
  const broken = { ...branchStory, rules: branchStory.rules.map(rule => ({ ...rule, state: "failing" })) }
  act(() => srv.publish(latest, { trigger: "Push", result: "Failed", position: 2 }, [{
    kind: "checks_detail", thread: restored, sha: failed, runKey: runKey(failed, restored), rules: [broken],
    stages: completedStages().map((stage, index) => ({ ...stage, status: index === 2 ? "fail" : index > 2 ? "wait" : "ok" })),
  }]))
  await page.shows("Restored tasks are open")
  await page.shows("1 failing")
  act(() => checked(next, { thread: threadId, rules: [branchStory] }, false, "Passed", restored))
  await page.shows("Waiting for branch checks")
  noThreadRules()
  noPreview()
  act(() => checked(next, { rules: [branchStory] }, false, "Passed", restored))
  await page.shows("Git push passed checks")
  await clickButton("Rules in this thread")
  await page.shows(branchStory.body)
  await page.shows("1 of 1 proved")
  await clickButton("Quint")
  await page.shows("alwaysRestored")
  act(() => checked(next, { rules: [branchStory, branchStory] }, false, "Passed", restored))
  await waitForUi(noThreadRules)
  assert.notInclude(document.body.textContent ?? "", "alwaysRestored")
  await page.shows("Git push passed checks")
  noPreview()
  const livePush = () => hosting("Live", previewFor(next), next, restored, threadNumberOf(restored))
  const pushed = () => document.querySelector<HTMLAnchorElement>('a[href*="/_slop/preview/"]')?.href
  act(livePush)
  await waitForUi(() => assert.strictEqual(pushed(), previewFor(next)))
  noCurrentPreview()
  act(() => hosting("Live", previewFor(previous), next, restored, threadNumberOf(restored)))
  await waitForUi(noPreview)
  act(livePush)
  await waitForUi(() => assert.strictEqual(pushed(), previewFor(next)))
  act(() => result(failed, "Failed"))
  await page.shows("Lockfile mismatch")
  noPreview()
  act(() => checked(next, {}, false, "Passed", restored))
  await page.shows("Git push passed checks")
  noCurrentPreview()
  await reviewUndo("thread/" + restored, next, true)
  const exportLink = document.querySelector<HTMLAnchorElement>(`a[href$="/settings/history?revision=${next}"]`) ?? assert.fail("Missing export link")
  act(() => exportLink.click())
  await clickButton("Resume source export")
  await page.shows("Download todo.tar.gz")
  assert.strictEqual(srv.toolCalls.filter((call) => call.tool === "projects_exportProject").at(-1)?.input.selected, next)
})

it(`Plan mode, Waiting/Retry, failed checks gating, exact tool payloads, and no 400 reconnect loop on real orgs (spec/chat/index.md, "Story: Decide what waits on me"; spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"; spec/checks/index.md, "Story: Check every change"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser"; spec/swarm/index.md, "Story: Give a goal and let it run")`, async () => {
  const srv = await startRealShapeServer()
  cleanups.push(srv.close)

  const projectId = ids.make("ProjectId")
  const threadId = ids.make("ThreadId")
  srv.projects.push({ project_id: projectId, name: "Todo Pro", slug: "todo-pro", status: "Active", data: { id: projectId, name: "Todo Pro", running: 1, waiting: 0 } })
  srv.publish(`project:${srv.orgId}/${projectId}/projects/${projectId}`, { name: "Todo Pro", phase: "Active", provisioned: 4, running: 1, waiting: 0, mirrored: false })
  const chatSub = `thread:${srv.orgId}/${projectId}/${threadId}/chat/${threadId}`
  const sha = "e".repeat(40)
  const runKey = `refs/heads/thread/${threadId}:${sha}`
  const checksSub = `project:${srv.orgId}/${projectId}/checks/${runKey}`
  srv.publish(checksSub, { trigger: "Push", result: "Running", position: 1 },
    [{ kind: "checks_detail", thread: threadId, runKey, sha }])
  srv.publish(chatSub, {
    stage: "Review", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: false, checksFailed: false,
    agents: 0, subagents: 0, commands: 0, failures: 0, steers: 0, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
  }, [{ kind: "chat_meta", title: "Todo Pro", turns: [{ id: "u1", role: "user", kind: "message", text: "Build todo pro", createdAt: 1 }], draftAttachments: [],
    buildState: { phase: "checking", sha, runKey, currentStep: "Checking the commit", steps: [] } }])

  const archived = ids.make("ProjectId")
  srv.deleted.push({ id: archived, name: "Calendar", daysLeft: 18 })
  const projectsPage = mountRealApp(`/${srv.orgId}`, srv.baseUrl, true)
  await projectsPage.shows("Todo Studio")
  await projectsPage.shows("Todo Pro")
  await clickButton("Deleted (1)")
  await projectsPage.shows("Calendar")
  await waitForUi(() => assert.include(srv.watchRequests, `list:${srv.orgId}:deleted`))
  assert.isFalse(srv.watchRequests.some((sub) => sub.includes("/deleted/")))
  assert.strictEqual(connectionState(), "connected")
  srv.deleted.length = 0
  srv.projects.push({ project_id: archived, name: "Calendar restored", status: "Active" })
  await projectsPage.advance(61_000)
  await projectsPage.shows("Calendar restored")
  await waitForUi(() => assert.notInclude(document.body.textContent ?? "", "Deleted (1)"))

  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
  const network = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false)
  try {
    srv.projects.pop()
    srv.deleted.push({ id: archived, name: "Calendar", daysLeft: 30 })
    await projectsPage.advance(61_000)
    await projectsPage.shows("Calendar restored")
    visibility.mockReturnValue("visible")
    act(() => { document.dispatchEvent(new Event("visibilitychange")) })
    await projectsPage.advance(1_000)
    assert.notInclude(document.body.textContent ?? "", "Deleted (1)")
    network.mockReturnValue(true)
    act(() => {
      window.dispatchEvent(new Event("online"))
      window.dispatchEvent(new Event("focus"))
    })
    await projectsPage.advance(1_000)
    await clickButton("Deleted (1)")
    await projectsPage.shows("30d left")
    await waitForUi(() => assert.notInclude(document.body.textContent ?? "", "Calendar restored"))
    srv.revokeTrash()
    act(() => { window.dispatchEvent(new Event("pageshow")) })
    await projectsPage.advance(1_000)
    await waitForUi(() => assert.notInclude(document.body.textContent ?? "", "Deleted (1)"))
    assert.notInclude(document.body.textContent ?? "", "Calendar")
  } finally {
    visibility.mockRestore()
    network.mockRestore()
  }
  await projectsPage.close()

  srv.threads.push({ thread_id: threadId, project_id: projectId, title: "Todo Pro", stage: "Review", mode: "Build" })
  const live = mountRealApp(`/${srv.orgId}/${projectId}`, srv.baseUrl, true)
  await live.shows("Todo Pro")
  const progress = await clickButton("Checking Generate")
  assert.strictEqual(progress.getAttribute("aria-expanded"), "true")
  assert.isNotNull(document.querySelector('[aria-label="Build progress"] [aria-label="running"]'))
  assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/chat/${threadId}`)
  assert.isUndefined([...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Merge"))

  assert.isNull(document.querySelector('#chat-auto-merge, [aria-label="Composer mode"]'))
  assert.isNull(document.querySelector('main a[href*="/build/"]'))
  assert.isFalse(srv.toolCalls.some((c) => c.tool === "chat_setMode" || c.tool === "chat_setAutoMerge"))

  const waitingPlan = {
    stage: "Waiting", need: "Question", mode: "Plan", autoMerge: false, cantMerge: false, checksPassed: false, checksFailed: false,
    agents: 0, subagents: 0, commands: 0, failures: 0, steers: 0, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
  }
  const watches = () => [chatSub, checksSub].map((sub) => srv.watchRequests.filter((request) => request === sub).length)
  const refreshed = watches().map((count) => count + 1)
  const tools = srv.toolCalls.length
  srv.cells.set(checksSub, { state: { trigger: "Push", result: "Failed", position: 2 }, rows: [{ kind: "checks_detail", thread: threadId, runKey, sha }] })
  srv.cells.set(chatSub, { state: { ...waitingPlan, mode: "Build", checksFailed: true }, rows: [{
    kind: "chat_meta", title: "Todo Pro", turns: [], draftAttachments: [],
    buildState: { phase: "failed", branch: `thread/${threadId}`, sha, runKey, error: "Model failed.", currentStep: "Checks failed", steps: [] },
  }] })
  await live.advance(30_000)
  await live.shows("Model failed.")
  await live.shows("Retry checks")
  assert.isNull(document.querySelector('[aria-label="Build progress"]'))
  await waitForUi(() => assert.deepStrictEqual(watches(), refreshed))
  await live.advance(30_000)
  assert.deepStrictEqual(watches(), refreshed)
  assert.strictEqual(srv.toolCalls.length, tools)
  await live.close()

  const page = mountRealApp(`/${srv.orgId}/${projectId}/chat/${threadId}`, srv.baseUrl)
  await page.shows("Retry checks")
  const planningStep = "Checking how data is shared"
  act(() => srv.publish(chatSub, { ...waitingPlan, stage: "Working", need: "NoNeed", agents: 1 }, [
    { kind: "chat_meta", title: "Todo Pro", turns: [], draftAttachments: [], buildState: { phase: "writing", currentStep: planningStep, steps: [] } },
  ]))
  await page.shows(planningStep)
  const problem = "Generation requires an active trial or subscription."
  act(() => srv.publish(chatSub, waitingPlan, [{ kind: "chat_meta", title: "Todo Pro", draftAttachments: [],
    turns: [{ id: "blocked", role: "assistant", kind: "error", text: problem, createdAt: 1 }],
    buildState: { phase: "failed", error: problem, requirements: "Older plan", currentStep: "Build failed", steps: [] } }]))
  await page.shows(problem)
  assert.notInclude(document.body.textContent ?? "", "Approve plan & build")
  assert.notInclude(document.body.textContent ?? "", "Review full plan")
  act(() => srv.publish(chatSub, waitingPlan, [{ kind: "chat_meta", title: "Todo Pro", draftAttachments: [],
    turns: [{ id: "clarify", role: "assistant", kind: "question", mode: "Build", text: "Which tasks should sync?", createdAt: 2 }],
    buildState: { phase: "waiting", requirements: "Older plan", currentStep: "Waiting on your answer", steps: [] } }]))
  await page.shows("Which tasks should sync?")
  assert.notInclude(document.body.textContent ?? "", "Approve plan & build")
  assert.notInclude(document.body.textContent ?? "", "Review full plan")
  act(() => srv.publish(chatSub, waitingPlan, [{ kind: "chat_meta", title: "Todo Pro", draftAttachments: [],
    turns: [{ id: "a1", role: "assistant", kind: "question", mode: "Plan", text: "Should todos sync to cloud?", createdAt: 2 }],
    buildState: { phase: "waiting", requirements: "Should todos sync to cloud?", currentStep: "Waiting for plan confirmation", steps: [] } }]))
  const reviewPlan = async () => {
    const trigger = await clickButton("Review full plan")
    assert.strictEqual(trigger.dataset.story, 'spec/chat/index.md, "Story: Decide what waits on me"')
    const review = await waitForUi(() => document.querySelector('[role="dialog"]') ?? assert.fail("Missing plan review"))
    const confirm = review.querySelector<HTMLButtonElement>('button[data-quint="answer"]') ?? assert.fail("Missing plan approval")
    assert.strictEqual(confirm.dataset.story, 'spec/chat/index.md, "Story: Decide what waits on me"')
    assert.strictEqual(confirm.textContent, "Approve plan & build")
    return { review, confirm }
  }
  await page.shows("Should todos sync to cloud?")
  assert.notInclude(document.body.textContent ?? "", "Approve plan & build")
  const original = await reviewPlan()
  assert.include(original.review.textContent ?? "", "Should todos sync to cloud?")
  assert.isFalse(srv.toolCalls.some((c) => c.tool === "chat_answer"))
  await clickButton("Approve plan & build")
  await waitForUi(() => {
    const approved = srv.toolCalls.find((c) => c.tool === "chat_answer")
    assert.strictEqual(approved?.input.approvePlan, true)
    assert.strictEqual(approved?.input.expectedPlan, "Should todos sync to cloud?")
    assert.isFalse(srv.toolCalls.some((c) => c.tool === "chat_setMode" && c.input.mode === "Build"))
  })

  act(() => {
    srv.publish(chatSub, {
      stage: "Waiting", need: "Retry", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: false, checksFailed: true,
      agents: 0, subagents: 0, commands: 0, failures: 2, steers: 0, stopped: false, restarted: true, paused: false, starterLeft: false, merged: false,
    }, [{ kind: "chat_meta", title: "Todo Pro", turns: [{ id: "e1", role: "assistant", kind: "error", text: "Tests failed in TodoList.test.tsx", createdAt: 3 }], draftAttachments: [], buildState: { phase: "failed", currentStep: "Tests failed", error: "Tests failed in TodoList.test.tsx", steps: [] } }])
  })
  await page.shows("Tests failed in TodoList.test.tsx")
  assert.strictEqual(document.body.textContent?.split("Tests failed in TodoList.test.tsx").length, 2)
  await clickButton("Retry build")
  await waitForUi(() => assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").length, 2))
  act(() => srv.publish(chatSub, {
    ...waitingPlan, mode: "Build", need: "Retry", checksFailed: true,
  }, [{ kind: "chat_meta", title: "Todo Pro", requiresFreshInstruction: true, turns: [], draftAttachments: [],
    buildState: { phase: "failed", error: "The checked version moved in Git.", steps: [] } }]))
  await page.shows("The checked version moved in Git.")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => /^Retry( build| checks)?$/.test(button.textContent.trim())))
  const requirements = "## Assignments\n### Share a task\nOnly an assignee can edit a shared task."
  const saved = { ...waitingPlan, mode: "Build" }
  const summary = "Added an assignment filter to the task list."
  const turnId = "turn_7"
  const meta = {
    kind: "chat_meta", title: "Todo Pro", savedBuild: { turnId },
    turns: [{ id: turnId, role: "assistant", kind: "summary", mode: "Build", text: summary, createdAt: 7 }],
    buildState: { phase: "waiting", requirements, steps: [] },
  }
  const savedLink = () => waitForUi(() => assert.strictEqual(document.querySelector('article [role="status"] a')?.getAttribute("href"),
    `/${srv.orgId}/${projectId}/chat/${threadId}`))
  const prdSub = `project:${srv.orgId}/${projectId}/prd/`
  srv.publish(prdSub, {}, [])
  act(() => srv.publish(chatSub, {
    stage: "Waiting", need: "Question", mode: "Plan", agents: 0, subagents: 0, commands: 0, failures: 0, steers: 1, merged: false,
  }, [{ kind: "chat_meta", title: "Todo Pro", turns: [{ id: "a3", role: "assistant", kind: "question", mode: "Plan", text: requirements, createdAt: 5 }],
    draftAttachments: [], buildState: { phase: "waiting", requirements, currentStep: "Waiting for plan confirmation", steps: [] } }]))
  visit("Plan")
  await page.shows("Only an assignee can edit a shared task.")
  const proposal = srv.cells.get(chatSub)
  if (!proposal?.state || typeof proposal.state !== "object") assert.fail("Missing proposed plan")
  const departed = { ...proposal.state, starterLeft: true }
  const closed = { ...proposal.state, stage: "Done" }
  const approval = await reviewPlan()
  act(() => srv.publish(chatSub, departed, proposal.rows))
  await page.shows("Continue in Chat")
  assert.isFalse(approval.review.isConnected)
  assert.notInclude(document.body.textContent ?? "", "Review full plan")
  assert.isNull(document.querySelector("#prd-plan-assignments button"))
  const continueLink = [...document.querySelectorAll("article a")].find((link) => link.textContent === "Continue in Chat")
  assert.strictEqual(continueLink?.getAttribute("href"), `/${srv.orgId}/${projectId}/chat/${threadId}`)
  assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").length, 2)
  act(() => srv.publish(chatSub, closed, proposal.rows))
  await page.shows("View design")
  assert.notInclude(document.body.textContent ?? "", "Continue in Chat")
  assert.notInclude(document.body.textContent ?? "", "Ask for a change")
  act(() => srv.publish(chatSub, proposal.state, proposal.rows))
  await page.shows("Review full plan")
  await clickButton("Edit")
  const editor = document.querySelector<HTMLTextAreaElement>("#prd-edit-plan-assignments") ?? assert.fail("No section editor")
  const update = editor.form?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? assert.fail("Missing plan update")
  assert.equal(update.textContent?.trim(), "Update plan")
  assert.equal(update.dataset.story, 'spec/chat/index.md, "Story: Decide what waits on me"')
  assert.equal(update.dataset.quint, "answer")
  assert.isTrue(update.disabled)
  setInput(editor, `  ${editor.value}  `)
  assert.isTrue(update.disabled)
  act(() => editor.form?.requestSubmit())
  assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").length, 2)
  setInput(editor, "An owner can edit a shared task.")
  assert.isFalse(update.disabled)
  assert.notInclude(document.body.textContent ?? "", "Ask for a change")
  const approve = [...document.querySelectorAll("button")].find((item) => item.textContent?.trim() === "Review full plan")
  assert.isTrue(approve?.disabled)
  act(() => srv.publish(chatSub, saved, [meta]))
  await savedLink()
  assert.isTrue(editor.isConnected)
  assert.strictEqual(editor.value, "An owner can edit a shared task.")
  assert.isTrue(editor.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled)
  act(() => { editor.form?.requestSubmit() })
  const revised = "## Roles\n### Invite a member\nOwners invite members.\n" + requirements
  const apiChecks = [
    { story: "Share a task", method: "GET", path: "/api/tasks/:id", status: 200 },
    { story: "Share a task", method: "PATCH", path: "/api/tasks/:id", status: 204 },
    { story: "Share a task", method: "PATCH", path: "/api/tasks/:id", status: 403 },
    { story: "Story: Share a task", method: "DELETE", path: "/api/tasks/:id", status: 403 },
    { story: "Invite a member", method: "POST", path: "/api/invitations", status: 201 },
    { story: "Share a task", method: "GET", path: "/api/tasks/:id", status: 200 },
  ] as const
  const publishRevised = (text = revised, outcomes: readonly (typeof apiChecks)[number][] = apiChecks) => act(() => srv.publish(chatSub, waitingPlan, [{ kind: "chat_meta", title: "Todo Pro", draftAttachments: [],
    turns: [{ id: "a4", role: "assistant", kind: "question", mode: "Plan", text, createdAt: 6 }],
    buildState: { phase: "waiting", requirements: text, apiChecks: outcomes, currentStep: "Waiting for plan confirmation", steps: [] } }]))
  publishRevised()
  await page.shows("This section changed")
  await clickButton("Copy your draft")
  await page.shows("Copied")
  assert.strictEqual(await navigator.clipboard.readText(), "An owner can edit a shared task.")
  assert.isTrue(editor.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled)
  assert.strictEqual(editor.value, "An owner can edit a shared task.")
  assert.isTrue(editor.isConnected)
  await clickButton("Cancel")
  act(() => {
    srv.publish(chatSub, saved, [{ ...meta, savedBuild: {} }])
    srv.publish(prdSub, {}, [{ kind: "section", id: "access", title: "Access", body: "Only owners invite.", stories: [], version: 2 }])
  })
  await savedLink()
  await page.shows("Only owners invite.")
  assert.isNotNull(document.querySelector("#prd-plan-assignments"))
  assert.isNull(document.querySelector("#prd-plan-assignments button"))
  await clickButton("Edit")
  const linked = document.querySelector<HTMLTextAreaElement>("#prd-edit-access") ?? assert.fail("No linked section editor")
  setInput(linked, "Admins can invite members.")
  await clickButton("Save")
  await waitForUi(() => assert.isFalse(linked.isConnected))
  assert.deepStrictEqual(srv.toolCalls.find((c) => c.tool === "prd_editPrd")?.input, {
    org: srv.orgId, project: projectId, section: "access", body: "Admins can invite members.", expectedVersion: 2,
  })
  assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").length, 2)
  publishRevised()
  const share = await waitForUi(() => document.querySelector<HTMLAnchorElement>('#prd-plan-assignments h3 a') ?? assert.fail("Missing proposed story"))
  act(() => share.click())
  await waitForUi(() => assert.notInclude(document.body.textContent ?? "", "Owners invite members."))
  assert.notInclude(document.body.textContent ?? "", "Approve plan & build")
  await page.shows("Ask for a change")
  act(() => srv.publish(chatSub, departed, proposal.rows))
  await page.shows("Continue in Chat")
  assert.notInclude(document.body.textContent ?? "", "Ask for a change")
  publishRevised()
  await page.shows("Ask for a change")
  for (const change of [() => publishRevised(revised.replace("Owners", "Admins")), () => publishRevised(revised, apiChecks.slice(0, 4))]) {
    const { review, confirm } = await reviewPlan()
    assert.include(review.textContent ?? "", revised)
    for (const { method, path, status } of apiChecks) assert.include(review.textContent ?? "", `${method} ${path} · ${status}`)
    assert.include(review.textContent ?? "", "×2")
    change()
    await waitForUi(() => assert.isTrue(confirm.disabled))
    assert.include(review.textContent ?? "", "The plan changed")
    act(() => confirm.click())
    assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").length, 2)
    publishRevised()
    await waitForUi(() => assert.isFalse(confirm.disabled))
    await clickButton("Cancel")
    await waitForUi(() => assert.isNull(document.querySelector('[role="dialog"]')))
  }
  const latestReview = await reviewPlan()
  assert.include(latestReview.review.textContent ?? "", revised)
  await clickButton("Approve plan & build")
  await waitForUi(() => assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").length, 3))
  assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").at(-1)?.input.expectedPlan, revised)
  assert.deepStrictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").at(-1)?.input.expectedChecks, apiChecks)
  await waitForUi(() => assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/chat/${threadId}`))
  const exhausted = { ...waitingPlan, mode: "Build", room: true, agents: 1, failures: 4 }
  const awaitingWorker = { ...waitingPlan, mode: "Build", stage: "Review", need: "NoNeed", room: false, checksFailed: true, failures: 1 }
  const failedPlan = (requirements: string, state = exhausted, report = { runKey, threadSha: sha }, alsoMissing?: readonly number[]) => act(() => srv.publish(chatSub, state,
    [{ kind: "chat_meta", title: "Todo Pro", draftAttachments: [], turns: [], buildState: {
      phase: "failed", sha, ...report, branch: `thread/${threadId}`, steps: [], repairable: true,
      currentStep: state.checksFailed ? "Checks failed" : "Build failed",
      error: state.checksFailed ? "An unauthorized change succeeded." : "I couldn’t get past this check in three attempts. Review it in Build and tell me what to change.",
      requirements, apiChecks, failedExpectation: alsoMissing ? 1 : 3, alsoMissing,
    } }]))
  const failedLink = () => [...document.querySelectorAll<HTMLAnchorElement>("main a")].find((a) => a.textContent === "Review failed check in Plan")
  const otherSha = "a".repeat(40)
  const reportAt = (revision: string, result: "Passed" | "Running" | "Failed" = "Passed", stages = result === "Passed" ? completedStages() : []) => act(() =>
    srv.publish(`project:${srv.orgId}/${projectId}/checks/refs/heads/thread/${threadId}`,
      { trigger: "Push", result, position: result === "Passed" ? 10 : 2 },
      [{ kind: "checks_detail", thread: threadId, runKey: runKey.replace(sha, revision), sha: revision, stages }]))
  reportAt(sha, "Failed")
  failedPlan(revised)
  visit("Build")
  await page.shows("Review failed check in Plan")
  reportAt(otherSha, "Failed")
  await page.shows("6 backend checks in Plan")
  assert.isUndefined(failedLink())
  assert.notInclude(document.querySelector("main")?.textContent ?? "", "I couldn’t get past this check")
  reportAt(sha, "Failed")
  await page.shows("Review failed check in Plan")
  const openStory = failedLink() ?? assert.fail("Missing failed story")
  act(() => openStory.click())
  await page.shows("Needs attention")
  assert.isTrue(window.location.pathname.endsWith("/prd/plan-assignments"))
  assert.strictEqual(new URLSearchParams(window.location.search).get("story"), "share-a-task")
  const markedChecks = () => [...document.querySelectorAll("li")].filter((row) => row.textContent?.includes("Needs attention") && !row.querySelector("li"))
  assert.strictEqual(markedChecks().length, 1)
  assert.include(markedChecks()[0]?.textContent ?? "", "PATCH /api/tasks/:id · 403")
  const reviewFailures = async (alsoMissing: readonly number[]) => {
    visit("Build")
    failedPlan(revised, exhausted, { runKey, threadSha: sha }, alsoMissing)
    const count = 1 + alsoMissing.length
    const label = `Review ${count} failed checks in Plan`
    await page.shows(label)
    const review = [...document.querySelectorAll<HTMLAnchorElement>("main a")].find(link => link.textContent === label) ?? assert.fail("Missing failed checks link")
    act(() => review.click())
    await waitForUi(() => assert.strictEqual(markedChecks().length, count))
    assert.strictEqual(new URLSearchParams(window.location.search).get("thread"), threadId)
  }
  await reviewFailures([3])
  assert.strictEqual(new URLSearchParams(window.location.search).get("story"), "share-a-task")
  assert.include(markedChecks()[0]?.textContent ?? "", "GET /api/tasks/:id · 200")
  assert.include(markedChecks()[1]?.textContent ?? "", "PATCH /api/tasks/:id · 403")
  assert.include(markedChecks()[0]?.textContent ?? "", "Needs attention (1 of 2)")
  visit("Build")
  failedPlan(revised, exhausted, { runKey, threadSha: sha }, [6])
  await page.shows("Review 2 failed checks in Plan")
  const repeatedChecks = [...document.querySelectorAll<HTMLAnchorElement>("main a")].find(link => link.textContent === "Review 2 failed checks in Plan") ?? assert.fail("Missing repeated checks link")
  act(() => repeatedChecks.click())
  await page.shows("Needs attention (2 of 2)")
  assert.strictEqual(markedChecks().length, 1)
  await reviewFailures([3, 4])
  assert.isTrue(window.location.pathname.endsWith("/prd/plan-assignments"))
  assert.strictEqual(new URLSearchParams(window.location.search).get("story"), "share-a-task")
  assert.include(markedChecks()[2]?.textContent ?? "", "DELETE /api/tasks/:id · 403")
  await reviewFailures([3, 4, 5])
  assert.isTrue(window.location.pathname.endsWith("/prd"))
  assert.isNull(new URLSearchParams(window.location.search).get("story"))
  assert.deepStrictEqual(markedChecks().map(row => row.closest("article")?.querySelector("h3")?.textContent),
    ["Invite a member", "Share a task", "Share a task", "Share a task"])
  const requests = () => Array.from(document.querySelectorAll("main li code"), code => code.textContent)
  assert.deepStrictEqual(requests(), [
    "POST /api/invitations · 201", "GET /api/tasks/:id · 200", "PATCH /api/tasks/:id · 403", "DELETE /api/tasks/:id · 403",
  ])
  reportAt(otherSha, "Failed")
  await waitForUi(() => assert.isEmpty(markedChecks()))
  assert.isEmpty(requests())
  reportAt(sha, "Failed")
  await waitForUi(() => assert.lengthOf(markedChecks(), 4))
  const buildLinks = () => [...document.querySelectorAll<HTMLAnchorElement>("main a")].filter(link => link.textContent === "Build checks")
  assert.isEmpty(buildLinks())
  visit("Build")
  const repeated = revised + "\n## Sharing\n### Share a task\nAnother task."
  failedPlan(repeated)
  await waitForUi(() => assert.isTrue(new URL(failedLink()?.href ?? "/", location.href).pathname.endsWith("/prd")))
  act(() => failedLink()?.click())
  await page.shows("Needs attention")
  assert.include(markedChecks()[0]?.textContent ?? "", "Share a task")
  assert.lengthOf(buildLinks(), 1)
  const back = buildLinks()[0] ?? assert.fail("Missing build link for ambiguous checks")
  assert.strictEqual(back.getAttribute("href"), `/${srv.orgId}/${projectId}/build/${threadId}?revision=${sha}`)
  act(() => back.click())
  await page.shows("Review failed check in Plan")
  act(() => failedLink()?.click())
  await page.shows("Needs attention")
  failedPlan(repeated, exhausted, { runKey: runKey.replace(sha, otherSha), threadSha: sha })
  await waitForUi(() => assert.strictEqual(markedChecks().length, 0))
  reportAt(sha, "Failed")
  failedPlan(repeated, awaitingWorker)
  await waitForUi(() => assert.strictEqual(markedChecks().length, 1))
  reportAt(sha, "Running")
  await waitForUi(() => assert.strictEqual(markedChecks().length, 0))
  visit("Build")
  await page.shows("6 backend checks in Plan")
  assert.isUndefined(failedLink())
  assert.notInclude(document.querySelector("main")?.textContent ?? "", "An unauthorized change succeeded.")
  reportAt(sha, "Failed")
  await page.shows("Review failed check in Plan")
  visit("Plan")
  await waitForUi(() => assert.strictEqual(markedChecks().length, 1))
  reportAt(otherSha, "Failed")
  await waitForUi(() => assert.strictEqual(markedChecks().length, 0))
  reportAt(sha, "Failed")
  await waitForUi(() => assert.strictEqual(markedChecks().length, 1))
  failedPlan(repeated, awaitingWorker, { runKey, threadSha: otherSha })
  await waitForUi(() => assert.strictEqual(markedChecks().length, 0))
  failedPlan(repeated, awaitingWorker, { runKey, threadSha: sha }, [5])
  await waitForUi(() => assert.strictEqual(markedChecks().length, 2))
  assert.strictEqual(markedChecks()[0]?.closest("article")?.querySelector("h3")?.textContent, "Invite a member")
  assert.include(markedChecks()[1]?.textContent ?? "", "Share a task")
  reportAt(otherSha)
  await waitForUi(() => assert.strictEqual(markedChecks().length, 0))
  failedPlan(repeated, { ...exhausted, need: "Retry", agents: 0, restarted: true })
  reportAt(sha, "Failed")
  await waitForUi(() => assert.strictEqual(markedChecks().length, 1))
  reportAt(otherSha, "Failed")
  await waitForUi(() => assert.strictEqual(markedChecks().length, 0))
  reportAt(sha, "Failed")
  await waitForUi(() => assert.strictEqual(markedChecks().length, 1))
  reportAt(sha)
  await waitForUi(() => assert.strictEqual(markedChecks().length, 0))
  const receipt = checkedApiKey(sha, revised, apiChecks)
  const passedPlan = (checkedApi?: string, threadSha = sha) => act(() => srv.publish(chatSub,
    { ...waitingPlan, stage: "Review", mode: "Build", need: "NoNeed", checksPassed: true },
    [{ kind: "chat_meta", title: "Todo Pro", draftAttachments: [], turns: [], buildState: {
      phase: "ready", sha, runKey, threadSha, branch: `thread/${threadId}`, currentStep: "Ready", requirements: revised, apiChecks,
      steps: [{ id: "checks", label: "Check revision", status: "done", checkedApi }],
    } }]))
  passedPlan(receipt)
  await page.shows("Backend checks passed")
  assert.strictEqual(markedChecks().length, 0)
  const expectedOnly = async () => {
    await page.shows("Expected backend checks")
    assert.notInclude(document.querySelector("main")?.textContent ?? "", "Backend checks passed")
  }
  reportAt(otherSha)
  await expectedOnly()
  reportAt(sha, "Running", [])
  await expectedOnly()
  reportAt(sha, "Passed", completedStages().slice(0, -1))
  await expectedOnly()
  reportAt(sha)
  await page.shows("Backend checks passed")
  passedPlan(checkedApiKey(sha, repeated, apiChecks))
  await expectedOnly()
  passedPlan(checkedApiKey(sha, revised, apiChecks.toReversed()))
  await expectedOnly()
  passedPlan(receipt, otherSha)
  await expectedOnly()
  passedPlan()
  await expectedOnly()
  passedPlan(receipt)
  visit("Build")
  await page.shows("6 passed backend checks in Plan")
  reportAt(sha, "Running")
  await page.shows("6 backend checks in Plan")
  reportAt(otherSha)
  await page.shows("Git push passed checks")
  assert.notInclude(document.querySelector("main")?.textContent ?? "", "6 passed backend checks in Plan")
  reportAt(sha)
  await page.shows("6 passed backend checks in Plan")
  const passedLink = [...document.querySelectorAll<HTMLAnchorElement>("main a")].find(link => link.textContent === "6 passed backend checks in Plan")
  act(() => passedLink?.click())
  await page.shows("Backend checks passed")
  publishRevised()
  await expectedOnly()
  await waitForUi(() => assert.strictEqual(markedChecks().length, 0))
  visit("Chat")
  const running = { ...waitingPlan, stage: "Working", mode: "Build", need: "NoNeed", agents: 1 }
  for (const currentStep of ["Building the backend", "Connecting the interface", "Writing browser and API checks", "Reviewing the app against your plan"]) {
    act(() => srv.publish(chatSub, running, [{ kind: "chat_meta", title: "Todo Pro", turns: [], draftAttachments: [],
      buildState: { phase: "writing", currentStep, steps: [] } }]))
    await waitForUi(() => assert.include(document.querySelector('[aria-label="Build progress"] button')?.textContent ?? "", currentStep))
  }
  const writing = [{ kind: "chat_meta", title: "Todo Pro", turns: [], draftAttachments: [],
    buildState: { phase: "writing", currentStep: "Repairing failed checks", sha, runKey, steps: [] } }]
  act(() => srv.publish(chatSub, running, writing))
  visit("Chat")
  const unavailable = () => assert.isFalse([...document.querySelectorAll("button")].some((button) =>
    /^(Resume saved build|Retry( build| checks)?|Review full plan|Approve plan & build)$/.test(button.textContent.trim())))
  act(() => srv.publish(chatSub, saved, [{ ...meta, savedBuild: {} }]))
  await page.shows(summary)
  await page.shows("Only the original builder")
  unavailable()
  act(() => srv.publish(chatSub, { ...saved, paused: true }, [meta]))
  await page.shows("Builds are paused")
  unavailable()
  srv.generation.kind = "paused"
  act(() => { window.dispatchEvent(new Event("pageshow")) })
  await page.shows("Generation is paused")
  const file = { id: "note", name: "follow-up.txt", kind: "Text", mimeType: "text/plain", bytes: 5, content: "later" }
  act(() => srv.publish(chatSub, saved, [{ ...meta, draftAttachments: [file] }]))
  await page.shows(file.name)
  unavailable()
  const draft = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no composer")
  setInput(draft, "Follow up after the build")
  srv.generation.kind = "trial"
  await clickButton("Check again")
  await page.shows("Remove your draft files to resume")
  unavailable()
  assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").length, 3)
  assert.strictEqual(draft.value, "Follow up after the build")
  const remove = document.querySelector<HTMLButtonElement>('button[aria-label="Remove follow-up.txt"]') ?? assert.fail("No draft file")
  act(() => remove.click())
  await waitForUi(() => assert.deepStrictEqual(srv.toolCalls.find((c) => c.tool === "chat_clearAttachments")?.input.expectedIds, [file.id]))
  act(() => srv.publish(chatSub, waitingPlan, [{ ...meta, draftAttachments: [] }]))
  await waitForUi(() => assert.notInclude(document.body.textContent ?? "", file.name))
  const beforeResume = srv.toolCalls.length
  const resume = await clickButton("Resume saved build")
  assert.isTrue(resume.disabled)
  await waitForUi(() => {
    assert.deepStrictEqual(srv.toolCalls.slice(beforeResume), [
      { tool: "chat_setMode", input: { org: srv.orgId, project: projectId, thread: threadId, mode: "Build" } },
      { tool: "chat_answer", input: { org: srv.orgId, project: projectId, thread: threadId, resumeBuild: turnId } },
    ])
    assert.isFalse(draft.disabled)
  })
  act(() => srv.publish(chatSub, running, writing))
  await waitForUi(() => assert.isNotNull(document.querySelector('[aria-label="Build progress"]')))
  assert.isTrue(draft.isConnected)
  assert.strictEqual(draft.value, "Follow up after the build")
  await clickButton("Stop")
  await waitForUi(() => assert.strictEqual(srv.toolCalls.find((c) => c.tool === "chat_stopAgent")?.input.thread, threadId))
  act(() => srv.publish(chatSub, { ...running, stopped: true, agents: 0 }, writing))
  const stopped = () => {
    assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent?.trim() === "Stop"))
    assert.isNull(document.querySelector('[aria-label="Build progress"]'))
  }
  await waitForUi(stopped)
  visit("Build")
  await page.shows("Build stopped")
  stopped()
  visit("Chat")
  const composer = await waitForUi(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no composer"))
  srv.generation.kind = "subscriptionRequired"
  act(() => { window.dispatchEvent(new Event("pageshow")) })
  await page.shows("A paid subscription is required")
  const edits = [
    { id: "u8", role: "user", kind: "message", tier: "High", mode: "Build", text: "Group tasks by priority", createdAt: 8 },
    { id: "u9", role: "user", kind: "message", action: "applyCheckpoint", mode: "Build", text: "Keep headings visible", createdAt: 9 },
  ]
  const held = { ...meta, savedBuild: { turnId: "turn_10" }, turns: [...edits, { ...meta.turns[0], id: "turn_10", text: "Saved the local changes.", createdAt: 10 }] }
  act(() => srv.publish(chatSub, saved, [held]))
  await page.shows("Saved the local changes.")
  unavailable()
  act(() => srv.publish(chatSub, saved, [{ ...held, savedBuild: {} }]))
  await page.shows("Only the original builder")
  unavailable()
  act(() => srv.publish(chatSub, saved, [{ ...held, savedBuild: { turnId: "turn_10", checkpoint: true } }]))
  await clickButton("Resume saved build")
  await waitForUi(() => assert.deepStrictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").slice(4), [
    { tool: "chat_answer", input: { org: srv.orgId, project: projectId, thread: threadId, resumeBuild: "turn_10" } },
  ]))
  const applying = { ...writing[0], turns: edits, applyingCheckpoint: true }
  act(() => srv.publish(chatSub, running, [applying]))
  await page.shows("Stop leaves the original files on the computer")
  await waitForUi(() => assert.isFalse(composer.disabled))
  setInput(composer, "Keep the assignment filter")
  assert.isTrue(composer.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled)
  assert.isNull(document.querySelector('[aria-label="Composer mode"]'))
  act(() => {
    composer.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }))
    composer.form?.requestSubmit()
  })
  await clickButton("Stop")
  await waitForUi(() => assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_stopAgent").length, 2))
  act(() => srv.publish(chatSub, { ...running, stopped: true, agents: 0 }, [{ ...writing[0], turns: edits }]))
  await waitForUi(stopped)
  assert.isFalse(srv.toolCalls.some((c) => c.tool === "chat_steer"))
  assert.strictEqual(composer.value, "Keep the assignment filter")
  srv.generation.kind = "trial"
  await clickButton("Check again")
  await waitForUi(() => assert.notInclude(document.body.textContent ?? "", "A paid subscription is required"))
  assert.notInclude(document.body.textContent ?? "", "Free includes")
  await waitForUi(() => assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Check again")))
  await clickButton("Send")
  await waitForUi(() => {
    assert.deepInclude(srv.toolCalls.find((c) => c.tool === "chat_steer")?.input ?? {}, { thread: threadId, tier: "High" })
    assert.isNotNull(document.querySelector('[aria-label="Build progress"]'))
  })
  const later = { ...meta.turns[0], id: "turn_12", createdAt: 12, text: "Changed the assignment filter." }
  act(() => srv.publish(chatSub, saved, [{ ...meta, savedBuild: {}, turns: [...meta.turns, later] }]))
  await page.shows(later.text)
  await waitForUi(() => assert.isFalse(composer.disabled))
  unavailable()
  const replacement = "Replace the filter with a team selector"
  setInput(composer, replacement)
  const fileInput = document.querySelector<HTMLInputElement>('input[aria-label="Add files"]') ?? assert.fail("Missing file picker")
  const notes = new File(["Team owners first"], "order.txt", { type: "text/plain" })
  Object.defineProperty(fileInput, "files", { value: [notes], configurable: true })
  act(() => { fileInput.dispatchEvent(new Event("change", { bubbles: true })) })
  await page.shows(notes.name)
  const attachment = srv.toolCalls.find((c) => c.tool === "chat_attachFile")?.input ?? assert.fail("Missing draft attachment")
  assert.deepInclude(attachment, { org: srv.orgId, project: projectId, thread: threadId, name: notes.name })
  await clickButton("Send")
  await waitForUi(() => {
    const answer = srv.toolCalls.filter((c) => c.tool === "chat_answer").at(-1)?.input ?? assert.fail("Missing replacement")
    assert.deepInclude(answer, { org: srv.orgId, project: projectId, thread: threadId, answer: replacement, replaceBuild: later.id })
    assert.deepStrictEqual(answer.attachments, [{ id: attachment.id, name: notes.name, bytes: notes.size, mimeType: notes.type, content: "Team owners first", encoding: "utf8" }])
    assert.isUndefined(answer.resumeBuild)
    assert.strictEqual(composer.value, "")
  })
  act(() => srv.publish(chatSub, saved, [{
    kind: "chat_meta", title: "Todo Pro", turns: [], draftAttachments: [],
    buildState: { phase: "failed", currentStep: "Build failed", error: "Generation interrupted.", steps: [] },
  }]))
  await page.shows("Generation interrupted.")
  await clickButton("Retry build")
  await waitForUi(() => {
    const answer = srv.toolCalls.filter((c) => c.tool === "chat_answer").at(-1)?.input ?? assert.fail("Missing build retry")
    assert.deepInclude(answer, { thread: threadId, answer: "Retry", message: "Retry" })
    assert.isUndefined(answer.retryChecks)
  })
  const legacy = "Restore failed. The build machine could not complete the checks. Retry the build before changing the app."
  const failedRevision = (threadSha: string) => act(() => srv.publish(chatSub, saved, [{
    kind: "chat_meta", title: "Todo Pro", turns: [{ id: "error", role: "system", kind: "error", text: legacy }],
    draftAttachments: [], buildState: { phase: "failed", currentStep: "Checks failed", error: legacy, branch: `thread/${threadId}`, sha, threadSha, runKey, steps: [] },
  }]))
  failedRevision("a".repeat(40))
  await page.shows("Setup stopped before checks ran.")
  assert.notInclude(document.body.textContent ?? "", legacy)
  await page.shows("Send a new instruction to continue.")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => /^Retry( build| checks)?$/.test(button.textContent.trim())))
  failedRevision(sha)
  await clickButton("Retry checks")
  await waitForUi(() => assert.deepStrictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").at(-1)?.input, {
    org: srv.orgId, project: projectId, thread: threadId, retryChecks: sha,
  }))
  visit("Build")
  await page.shows("Build needs attention")
  const beforeRetry = srv.toolCalls.length
  await clickButton("Retry checks")
  await waitForUi(() => assert.deepStrictEqual(srv.toolCalls.slice(beforeRetry), [
    { tool: "chat_answer", input: { org: srv.orgId, project: projectId, thread: threadId, retryChecks: sha } },
  ]))
  const branch = `thread/${threadId}`
  const retryProgress = (title: string) => waitForUi(() => {
    assert.strictEqual(document.querySelector("main h2")?.textContent, title)
    assert.isNull(document.querySelector("main[inert], main #view[inert]"))
    assert.notInclude(document.body.textContent ?? "", "Build opens when your design is ready.")
    assert.isNotNull(document.querySelector('nav[aria-label="Project"] a[aria-current="page"] [aria-label="Build in progress"]'))
    assert.isNull(document.querySelector('main a[href*="/design?"], main a[href*="/ship?"]'))
    unavailable()
  })
  act(() => srv.publish(chatSub, { ...running, failures: 1 }, [{
    kind: "chat_meta", title: "Todo Pro", turns: [],
    buildState: { phase: "provisioning", branch, sha, threadSha: sha, currentStep: "Preparing to retry checks", steps: [] },
  }]))
  await retryProgress("Preparing to retry checks")
  const child = "c".repeat(40)
  const retryKey = `refs/heads/${branch}:${child}`
  const branchSub = `project:${srv.orgId}/${projectId}/checks/refs/heads/${branch}`
  const advanceChecks = (position: number, container?: string, external = false) =>
    srv.publish(branchSub, { trigger: "Push", result: "Running", position, external },
      [{ kind: "checks_detail", thread: threadId, runKey: retryKey, sha: child, container }])
  act(() => {
    advanceChecks(0)
    srv.publish(chatSub, { ...running, stage: "Review", agents: 0, failures: 1 }, [{
      kind: "chat_meta", title: "Todo Pro", turns: [],
      buildState: { phase: "checking", branch, sha: child, threadSha: child, runKey: retryKey, currentStep: "Checking the pushed revision", steps: [] },
    }])
  })
  await retryProgress("Checking Set up")
  const machine = ids.make("ContainerId")
  const revisionSub = `container:${srv.orgId}/${projectId}/${machine}/containers/${machine}`
  const activity = (step: string, runKey = retryKey) => srv.publish(revisionSub, { phase: "Busy" },
    [{ kind: "container_detail", activity: { step, runKey }, currentCommand: "private command", lastOutput: "private output" }])
  act(() => {
    srv.publish(revisionSub, { phase: "Cold" }, [])
    advanceChecks(0, machine)
  })
  await waitForUi(() => assert.include(srv.watchRequests, revisionSub))
  await retryProgress("Starting the build")
  act(() => activity("Package", retryKey + ":previous"))
  await retryProgress("Starting the build")
  act(() => activity("Generate"))
  await retryProgress("Generating modules")
  act(() => activity("Verify"))
  await retryProgress("Checking the app")
  act(() => activity("Tests"))
  await retryProgress("Running app tests")
  act(() => activity("Browser"))
  await retryProgress("Testing in a browser")
  assert.notInclude(document.body.textContent ?? "", "private command")
  assert.notInclude(document.body.textContent ?? "", "private output")
  assert.notInclude(document.body.textContent ?? "", "0 of 10 checks passed")
  act(() => activity("Package"))
  await retryProgress("Building the preview")
  act(() => advanceChecks(0, machine, true))
  await retryProgress("Running GitHub Actions")
  act(() => advanceChecks(2, machine))
  await retryProgress("Checking Model")
  await page.shows("2 of 10 checks passed")
  act(() => srv.publish(branchSub, { trigger: "Push", result: "Failed", position: 2 },
    [{ kind: "checks_detail", thread: threadId, runKey: retryKey, sha: child }]))
  await page.shows("Build needs attention")
  const repairing = { ...running, failures: 2 }
  const repair = {
    phase: "writing", branch, sha: child, threadSha: child, runKey: retryKey, repairable: true,
    currentStep: "Repairing failed checks · 1 of 3", steps: [],
  }
  const repairFrame = { kind: "chat_meta", title: "Todo Pro", turns: [], buildState: repair }
  act(() => srv.publish(chatSub, repairing, [repairFrame]))
  await retryProgress(repair.currentStep)
  assert.strictEqual(document.querySelector('main li [aria-label="running"]')?.parentElement?.textContent, "Make changes")
  assert.notInclude(document.body.textContent ?? "", "2 of 10 checks passed")
  for (const [state, frame] of [
    [{ ...repairing, stopped: true, agents: 0 }, repairFrame],
    [{ ...repairing, paused: true }, repairFrame],
    [repairing, { ...repairFrame, workerGoal: "" }],
    [repairing, { ...repairFrame, buildState: { ...repair, runKey } }],
  ] as const) {
    act(() => srv.publish(chatSub, state, [frame]))
    await page.shows("Build opens when your design is ready.")
    assert.isNotNull(document.querySelector("main:not([inert]) #view[inert]"))
    act(() => srv.publish(chatSub, repairing, [{ ...repairFrame, buildState: { ...repair, currentStep: "Reading project files" } }]))
    await retryProgress("Reading project files")
  }
  assert.strictEqual(srv.toolCalls.length, beforeRetry + 1)
  act(() => srv.publish(chatSub, waitingPlan, [{ kind: "chat_meta", title: "Todo Pro", turns: [] }]))
  await page.shows("Build opens when your design is ready.")
  assert.isNotNull(document.querySelector("main:not([inert]) #view[inert]"))
  const backToChat = [...document.querySelectorAll<HTMLAnchorElement>("a")].find(a => a.textContent?.trim() === "Go to Chat") ?? assert.fail("Missing Chat link")
  assert.isNull(backToChat.closest("[inert]"))
  assert.strictEqual(backToChat.pathname, window.location.pathname.replace("/build", "/chat"))
  // spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Approving a plan builds the reviewed wording in one answer"
  passedPlan(receipt)
  reportAt(sha)
  visit("Plan")
  await page.shows("Backend checks passed")
  const beforeEdit = srv.toolCalls.length
  await clickButton("Edit")
  const roles = document.querySelector<HTMLTextAreaElement>("#prd-edit-plan-roles") ?? assert.fail("Missing Roles editor")
  setInput(roles, roles.value.replace("Owners", "Admins"))
  const revise = await clickButton("Update plan")
  assert.strictEqual(revise.dataset.story, 'spec/chat/index.md, "Story: Talk to one chat per project"')
  assert.strictEqual(revise.dataset.quint, "steer")
  await waitForUi(() => assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/chat/${threadId}`))
  const edit = srv.toolCalls[beforeEdit] ?? assert.fail("Missing plan revision")
  assert.strictEqual(edit.tool, "chat_steer")
  assert.deepInclude(edit.input, { mode: "plan", thread: threadId, expectedPlan: revised, expectedChecks: apiChecks, attachments: [] })
  assert.include(textOf(edit.input.note), "Admins invite members.")
  publishRevised(revised.replace("Owners", "Admins"))
  visit("Plan")
  await page.shows("Admins invite members.")
  await page.shows("Review full plan")
  await expectedOnly()
  assert.strictEqual(srv.toolCalls.length, beforeEdit + 1)
  reportAt(sha, "Failed")
  failedPlan(revised)
  visit("Build")
  await page.shows("Review failed check in Plan")
  act(() => (failedLink() ?? assert.fail("Missing exhausted check link")).click())
  await page.shows("Needs attention")
  await clickButton("Edit")
  const assignment = document.querySelector<HTMLTextAreaElement>("#prd-edit-plan-assignments") ?? assert.fail("Missing failed story editor")
  setInput(assignment, assignment.value.replace("Only an assignee", "Only the owner"))
  const correction = await clickButton("Update plan")
  assert.strictEqual(correction.dataset.quint, "answer")
  await waitForUi(() => assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/chat/${threadId}`))
  const answer = srv.toolCalls[beforeEdit + 1] ?? assert.fail("Missing failed plan revision")
  assert.strictEqual(answer.tool, "chat_answer")
  assert.deepInclude(answer.input, { thread: threadId, expectedPlan: revised, expectedChecks: apiChecks, attachments: [] })
  assert.isUndefined(answer.input.approvePlan)
  assert.include(textOf(answer.input.answer), "Only the owner can edit a shared task.")
  assert.strictEqual(srv.toolCalls.length, beforeEdit + 2)
  // spec/swarm/index.md, "Story: Give a goal and let it run"
  const worker = { org: srv.orgId, project: projectId, thread: ids.make("ThreadId"), goal: "" }
  const taskSub = `thread:${worker.org}/${worker.project}/${worker.thread}/chat/${worker.thread}`
  const goalSub = `project:${worker.org}/${worker.project}/swarm/`
  const goal = { phase: "Running", checked: false, running: 1, merged: 0, dropped: 0 }
  assert.isFalse(srv.watchRequests.some((sub) => sub.startsWith(goalSub)))
  srv.publish(goalSub, goal)
  const task = (stage: string, fields: Record<string, unknown> = {}, files: readonly unknown[] = []) =>
    act(() => srv.publish(taskSub, { ...running, agents: 0, stage, ...fields }, [{
      kind: "chat_meta", title: "Team filter", workerGoal: worker.goal, turns: [], draftAttachments: files,
    }]))
  const actions = srv.toolCalls.length
  task("Working", { restarted: true })
  act(() => navigate(`/${worker.org}/${worker.project}/chat/${worker.thread}`))
  await page.shows("Drop task")
  await page.shows("Goal running")
  const status = () => document.querySelector('[role="status"][data-story^="spec/swarm/index.md"]')?.textContent
  assert.strictEqual(status(), "Goal running · 0 merged · 0 dropped · 1 running")
  act(() => srv.publish(goalSub, { phase: "Running", checked: false, waiting: 2 }))
  await waitForUi(() => assert.strictEqual(status(), "Goal running · 2 waiting"))
  const mixed = { ...goal, blocked: 1, ready: 1, retrying: 1, waiting: 1, review: 2, reviewPassed: 1, stopped: 0, merged: 2, dropped: 1 }
  act(() => srv.publish(goalSub, mixed))
  await waitForUi(() => assert.strictEqual(status(), "Goal running · 10 tasks · 2 merged · 1 dropped · 2 in review · 1 waiting · 1 running · 1 blocked · 1 ready · 1 retrying"))
  assert.include(srv.watchRequests, goalSub)
  const taskButtons = () => [...document.querySelectorAll("button")].map((el) => el.textContent.trim())
    .filter((label) => label === "Drop task" || label === "Stop goal")
  assert.deepStrictEqual(taskButtons(), ["Drop task", "Stop goal"])
  unavailable()
  assert.isNull(document.querySelector('[aria-label="Message coordinator"]'))
  task("Waiting", { need: "Retry" })
  await clickButton("Retry build")
  task("Review", { cantMerge: true })
  await clickButton("Rebase")
  task("Review", { checksPassed: true }, [file])
  await page.shows(file.name)
  const request = document.querySelector<HTMLTextAreaElement>('[aria-label="Message coordinator"]') ?? assert.fail("No worker composer")
  await waitForUi(() => assert.isFalse(request.disabled))
  const changes = "Group tasks by team"
  setInput(request, changes)
  assert.isTrue(request.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled)
  assert.isNull(document.querySelector('input[aria-label="Add files"]'))
  assert.isNull(document.querySelector("#chat-auto-merge"))
  const clearFile = document.querySelector<HTMLButtonElement>(`button[aria-label="Remove ${file.name}"]`) ?? assert.fail("Missing worker draft")
  assert.isFalse(clearFile.disabled)
  act(() => clearFile.click())
  assert.isTrue(clearFile.disabled)
  await waitForUi(() => assert.isFalse(clearFile.isConnected))
  task("Review", { checksPassed: true })
  srv.steerReplies.push({ kind: "refused", why: { kind: "NoLease" } }, { kind: "done", value: {}, seq: 1 })
  for (const remaining of [1, 0]) {
    await clickButton("Send changes")
    await waitForUi(() => {
      assert.lengthOf(srv.steerReplies, remaining)
      assert.isFalse(request.disabled)
      assert.strictEqual(request.value, changes)
    })
  }
  await clickButton("Send changes")
  await waitForUi(() => assert.strictEqual(request.value, ""))
  task("Working", { restarted: true })
  await waitForUi(() => assert.isFalse(request.isConnected))
  await clickButton("Drop task")
  await clickButton("Stop goal")
  act(() => srv.publish(goalSub, { ...goal, phase: "Stopped", running: 0, dropped: 1 }))
  await page.shows("Goal stopped")
  assert.strictEqual(status(), "Goal stopped · 0 merged · 1 dropped")
  assert.notInclude(document.body.textContent, "Goal complete")
  assert.deepStrictEqual(taskButtons(), [])
  act(() => srv.publish(goalSub, { ...mixed, phase: "Stopped", merged: -1 }))
  await waitForUi(() => assert.strictEqual(status(), "Goal stopped"))
  assert.deepStrictEqual(taskButtons(), [])
  const notice = "Closed without merging. The external worker may still be running."
  act(() => srv.publish(taskSub, { ...running, stage: "Done", agents: 0, stopped: true }, [{
    kind: "chat_meta", title: "Team filter", workerGoal: worker.goal,
    turns: [{ id: "dropped", role: "system", kind: "progress", text: notice }],
    buildState: { phase: "done", currentStep: notice, steps: [] },
  }]))
  await page.shows(notice)
  unavailable()
  const mergedTask = (workerGoal: string) => {
    const thread = ids.make("ThreadId")
    srv.publish(`thread:${worker.org}/${worker.project}/${thread}/chat/${thread}`, { ...running, stage: "Done", agents: 0, merged: true }, [{
      kind: "chat_meta", title: "Team calendar", workerGoal, turns: [],
      buildState: { phase: "done", currentStep: "Merged to main", steps: [] },
    }])
    act(() => navigate(`/${worker.org}/${worker.project}/chat/${thread}`))
  }
  const waitingForChecks = { ...goal, running: 0, merged: 1, dropped: 1, blocked: 0, ready: 0, retrying: 0, waiting: 0, review: 0, stopped: 0 }
  srv.publish(goalSub + "calendar", waitingForChecks)
  mergedTask("calendar")
  await page.shows("Merged to main")
  await page.shows("Goal running")
  assert.strictEqual(status(), "Goal running · 2 tasks · 1 merged · 1 dropped")
  assert.notInclude(document.body.textContent, "Goal complete")
  act(() => srv.publish(goalSub + "calendar", { ...waitingForChecks, phase: "Done", checked: true }))
  await page.shows("Goal complete")
  assert.strictEqual(status(), "Goal complete · 2 tasks · 1 merged · 1 dropped")
  assert.notInclude(document.body.textContent, "Goal stopped")
  assert.deepStrictEqual(taskButtons(), [])
  mergedTask("missing")
  await waitForUi(() => assert.include(srv.watchRequests, goalSub + "missing"))
  await page.shows("Merged to main")
  assert.notMatch(document.body.textContent ?? "", /Goal (running|complete|stopped)/)
  assert.isUndefined(status())
  await waitForUi(() => assert.deepStrictEqual(srv.toolCalls.slice(actions), [
    { tool: "swarm_retryTask", input: worker },
    { tool: "swarm_rebase", input: worker },
    { tool: "chat_clearAttachments", input: { org: worker.org, project: projectId, thread: worker.thread, keepIds: [], expectedIds: [file.id] } },
    ...Array.from({ length: 3 }, () => ({ tool: "swarm_steerTask", input: { ...worker, which: "Passed", message: changes } })),
    { tool: "swarm_dropTask", input: { ...worker, which: "Working" } },
    { tool: "swarm_stopGoal", input: { org: worker.org, project: projectId, goal: worker.goal } },
  ]))
  assert.strictEqual(connectionState(), "connected")
})
