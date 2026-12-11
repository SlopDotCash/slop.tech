// spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change"; spec/containers/index.md, "Story: Start working in seconds"
// @vitest-environment happy-dom
import { createServer, type IncomingMessage, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { assert, it } from "@effect/vitest"
import { ids, threadNumberOf } from "@vc/kit"
import { Layer, ManagedRuntime } from "effect"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, vi } from "vitest"
import { App } from "../src/App.tsx"
import { clearHomeDraft } from "../src/attachments.ts"
import { clearSeededProjects, makeHttpLists } from "../src/lists.vibe"
import { navigate } from "../src/location.ts"
import { makeHttpSession } from "../src/session.vibe"
import { connectionState, makeHttpTransport, setConnectionState } from "../src/transport.vibe"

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
  "access-control-allow-headers": "content-type, idempotency-key, x-csrf-token, x-vibecloud-ask, accept",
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
  const containerId = ids.make("ContainerId")
  const toolCalls: Array<{ readonly tool: string; readonly input: Record<string, unknown> }> = []
  const watchRequests: Array<string> = []
  const watchers = new Map<string, Set<ServerResponse>>()
  let seq = 1

  const projects: Array<Record<string, unknown>> = []
  const threads: Array<Record<string, unknown>> = []
  const running: Array<Record<string, unknown>> = []

  const cells = new Map<string, CellSnapshot>([
    [`org:${orgId}/identity/${personId}`, { state: { owners: 1, admins: 0, developers: 0, billers: 0, watched: "Owner", name: "Todo Studio" } }],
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
    if (path === "/api/v1/lists/projects") {
      return writeJson(req, res, 200, { kind: "projects", org: orgId, items: projects, limit: 50, offset: 0 })
    }
    if (path === "/api/v1/lists/threads") {
      const projectParam = url.searchParams.get("project")
      return writeJson(req, res, 200, { kind: "threads", org: orgId, items: threads.filter((t) => !projectParam || t.project_id === projectParam), limit: 50, offset: 0 })
    }
    if (path === "/api/v1/lists/running") {
      return writeJson(req, res, 200, { kind: "running", org: orgId, items: running, limit: 50, offset: 0 })
    }
    if (path === "/api/v1/lists/waiting") {
      return writeJson(req, res, 200, { kind: "waiting", org: orgId, items: [], limit: 50, offset: 0 })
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
      } else {
        res.end(`event: forbidden\ndata: ${JSON.stringify({ sub })}\n\n`)
      }
      return
    }
    if (path.startsWith("/api/v1/tools/")) {
      const tool = decodeURIComponent(path.slice("/api/v1/tools/".length))
      const input = await readJsonBody(req)
      toolCalls.push({ tool, input })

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
        publish(`project:${orgId}/${projectId}/checks/${threadId}`, { trigger: "NotArrived", position: 0, result: "Running", reused: 0, billed: 0, shows: "NoEvidence", opened: false })
        publish(sub, {
          stage: "Working", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: false, checksFailed: false,
          agents: 1, subagents: 0, commands: 1, failures: 0, steers: 0, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
        }, [{
          kind: "chat_meta",
          title: "Simple todo app",
          turns: [
            { id: "t-user-1", clientId: input.clientId, role: "user", kind: "message", mode: "Build", text: promptText, createdAt: Date.now() },
            { id: "t-ack-1", role: "assistant", kind: "ack", text: "Got it — spinning up a container and building your simple todo app.", createdAt: Date.now() },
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
        return writeJson(req, res, 200, { kind: "done", value: { ok: true }, seq: ++seq })
      }

      if (tool === "chat_mergeThread") {
        const projectId = textOf(input.project)
        const threadId = textOf(input.thread)
        const sub = `thread:${orgId}/${projectId}/${threadId}/chat/${threadId}`
        const current = cells.get(sub)
        publish(sub, {
          stage: "Done", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: true, checksFailed: false,
          agents: 0, subagents: 0, commands: 0, failures: 0, steers: 1, stopped: false, restarted: false, paused: false, starterLeft: false, merged: true,
        }, current?.rows)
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
  return { orgId, personId, containerId, baseUrl, projects, toolCalls, watchRequests, publish, invalidateList, close }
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

async function clickButton(label: string) {
  const btn = await vi.waitFor(() => {
    const found = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent?.trim() === label)
    if (!found) assert.fail(`no button "${label}"`)
    assert.isFalse(found.disabled, `button "${label}" is disabled`)
    return found
  }, { timeout: 4000 })
  act(() => btn.click())
}

function mountRealApp(initialPath: string, baseUrl: string) {
  window.history.replaceState({}, "", initialPath)
  navigate(initialPath, { replace: true })
  const runtime = ManagedRuntime.make(Layer.mergeAll(
    makeHttpSession({ baseUrl }),
    makeHttpTransport({ baseUrl, initialBackoffMs: 10, maxBackoffMs: 40, maxAttempts: 2 }),
    makeHttpLists({ baseUrl }),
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
  const shows = (text: string) => vi.waitFor(() => assert.include(document.body.textContent ?? "", text), { timeout: 4000 })
  return { shows, close }
}

it(`Real-shape todo app lifecycle: prompt -> immediate ack -> 5-step progress -> 10-stage checks -> multi-file diff -> embedded preview -> follow-up steer -> merge -> new thread (spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Talk to one chat per project"; spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change")`, async () => {
  const srv = await startRealShapeServer()
  cleanups.push(srv.close)

  const page = mountRealApp("/", srv.baseUrl)
  await page.shows("What do you want to build?")
  const promptBox = await vi.waitFor(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no home prompt"), { timeout: 4000 })
  setInput(promptBox, "a simple todo app")
  await clickButton("Start")

  await vi.waitFor(() => {
    assert.isTrue(srv.toolCalls.some((c) => c.tool === "projects_create"))
    assert.isTrue(srv.toolCalls.some((c) => c.tool === "chat_startThread"))
  })
  const projectId = String(srv.toolCalls.find((c) => c.tool === "projects_create")?.input.project)
  const threadId = String(srv.toolCalls.find((c) => c.tool === "chat_startThread")?.input.thread)
  assert.isDefined(ids.parse("ProjectId", projectId))
  assert.isDefined(ids.parse("ThreadId", threadId))

  await vi.waitFor(() => assert.strictEqual(window.location.pathname, `/${srv.orgId}/${projectId}/chat`))
  assert.notInclude(document.body.textContent ?? "", "Not found")

  await page.shows("a simple todo app")
  await page.shows("Got it — spinning up a container and building your simple todo app.")
  await page.shows("Starting build container…")
  await page.shows("Provision workspace")
  await page.shows("Start container")
  await page.shows("Container starting")

  const chatSub = `thread:${srv.orgId}/${projectId}/${threadId}/chat/${threadId}`
  const checksSub = `project:${srv.orgId}/${projectId}/checks/${threadId}`
  const hostingSub = `project:${srv.orgId}/${projectId}/hosting/`
  const thread = threadNumberOf(threadId)
  const sha = "a".repeat(40)
  const previewUrl = `https://acme--todo--t${thread}.preview-staging.slop.tech`
  const hosting = (state: string, url = previewUrl, revision = sha, owner = threadId) => {
    srv.publish(hostingSub, { pushed: 1, production: 0, paused: false, stopped: false }, [{
      kind: "hosting_detail",
      previews: [{ thread, threadId: owner, sha: revision, scriptName: "prev-todo-t1", previewUrl: url, state, updatedAt: Date.now() }],
    }])
  }
  const containerSub = `container:${srv.orgId}/${projectId}/${srv.containerId}/containers/${srv.containerId}`

  act(() => {
    srv.publish(containerSub, { phase: "Busy", restored: true, runs: 1, stopped: false }, [{ kind: "container_detail", sandboxId: "sbx_todo_1", currentCommand: "pnpm test" }])
    srv.publish(checksSub, { trigger: "Push", position: 10, result: "Passed", reused: 2, billed: 18, shows: "NoEvidence", opened: false }, [{
      kind: "checks_detail",
      runKey: threadId,
      thread: threadId,
      sha,
      stages: [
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
      ],
      checkLog: "All 10 stages passed in 19s",
      previewUrl,
    }])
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
        phase: "ready",
        sha,
        currentStep: "Preview live",
        containerId: srv.containerId,
        sandboxId: "sbx_todo_1",
        previewUrl,
        diffFiles: [
          { path: "src/App.tsx", additions: 28, deletions: 0, patch: "@@ -0,0 +1,2 @@\n+export function App() {\n+  return <h1>Todos</h1>\n+}" },
          { path: "src/TodoList.tsx", additions: 20, deletions: 0, patch: "@@ -0,0 +1,2 @@\n+export function TodoList() {\n+  return <ul />\n+}" },
        ],
        steps: [
          { id: "provision", label: "Provision workspace", status: "done" },
          { id: "container", label: "Start container", status: "done" },
          { id: "code", label: "Write code", status: "done" },
          { id: "checks", label: "Run checks", status: "done" },
          { id: "preview", label: "Publish preview", status: "done" },
        ],
      },
    }])
  })

  await page.shows("2 files changed")
  await page.shows("src/App.tsx")
  await page.shows("src/TodoList.tsx")
  await clickButton("Preview")
  await page.shows("Waiting for a published preview.")
  const noPreview = () => {
    assert.isNull(document.querySelector('iframe[title="Live preview"]'))
    assert.isNull(document.querySelector('a[href*="preview-staging.slop.tech"]'))
    assert.notInclude(document.body.textContent ?? "", "Preview ready")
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
  act(() => hosting("Building"))
  await page.shows("Building live preview…")
  noPreview()
  act(() => hosting("Live"))
  await page.shows("Preview ready")

  await clickButton("Checks")
  await page.shows("All 10 stages passed")
  await page.shows("Click-through")
  await page.shows("All 10 stages passed in 19s")

  await clickButton("View preview")
  const iframe = await vi.waitFor(() => document.querySelector<HTMLIFrameElement>('iframe[title="Live preview"]') ?? assert.fail("no preview iframe"), { timeout: 4000 })
  assert.strictEqual(iframe.getAttribute("src"), previewUrl)
  assert.strictEqual(iframe.getAttribute("sandbox"), "allow-scripts allow-forms")
  assert.strictEqual(iframe.getAttribute("referrerpolicy"), "no-referrer")
  assert.isFalse(iframe.hasAttribute("srcdoc"))
  await clickButton("Mobile")
  assert.include(iframe.className, "w-[375px]")
  act(() => hosting("Lapsed"))
  await page.shows("This preview has expired.")
  noPreview()

  const composer = await vi.waitFor(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no composer"), { timeout: 4000 })
  setInput(composer, "add due dates and dark mode")
  await clickButton("Send")
  await vi.waitFor(() => assert.isTrue(srv.toolCalls.some((c) => c.tool === "chat_steer")))
  await page.shows("Updating the todo app with due dates and dark mode.")

  const userBubbles = [...document.querySelectorAll("p")].filter((el) => el.textContent === "add due dates and dark mode")
  assert.strictEqual(userBubbles.length, 1)

  act(() => {
    srv.publish(chatSub, {
      stage: "Review", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: true, checksFailed: false,
      agents: 0, subagents: 0, commands: 0, failures: 0, steers: 1, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
    }, [{
      kind: "chat_meta",
      title: "Simple todo app",
      turns: [
        { id: "t-user-1", role: "user", kind: "message", mode: "Build", text: "a simple todo app", createdAt: 1 },
        { id: "t-user-2", role: "user", kind: "message", mode: "Build", text: "add due dates and dark mode", createdAt: 4 },
        { id: "t-sum-2", role: "assistant", kind: "summary", text: "Added due dates and dark mode toggle.", previewUrl, createdAt: 5 },
      ],
      draftAttachments: [],
      buildState: { phase: "ready", currentStep: "Preview live", previewUrl, steps: [] },
    }])
  })

  await clickButton("Merge")
  await vi.waitFor(() => assert.isTrue(srv.toolCalls.some((c) => c.tool === "chat_mergeThread")))
  await page.shows("This thread is done.")

  const nextComposer = await vi.waitFor(() => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no done composer"), { timeout: 4000 })
  setInput(nextComposer, "add keyboard shortcuts")
  await clickButton("Start new thread")
  await vi.waitFor(() => assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_startThread").length, 2))
  assert.strictEqual(connectionState(), "connected")
})

it(`Plan mode, Waiting/Retry, failed checks gating, exact tool payloads, and no 400 reconnect loop on real orgs (spec/chat/index.md, "Story: Decide what waits on me"; spec/checks/index.md, "Story: Check every change"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser")`, async () => {
  const srv = await startRealShapeServer()
  cleanups.push(srv.close)

  const projectId = ids.make("ProjectId")
  const threadId = ids.make("ThreadId")
  srv.projects.push({ project_id: projectId, name: "Todo Pro", slug: "todo-pro", status: "Active", data: { id: projectId, name: "Todo Pro", running: 1, waiting: 0 } })
  srv.publish(`project:${srv.orgId}/${projectId}/projects/${projectId}`, { name: "Todo Pro", phase: "Active", provisioned: 4, running: 1, waiting: 0, mirrored: false })
  const chatSub = `thread:${srv.orgId}/${projectId}/${threadId}/chat/${threadId}`
  srv.publish(chatSub, {
    stage: "Review", need: "NoNeed", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: false, checksFailed: false,
    agents: 0, subagents: 0, commands: 0, failures: 0, steers: 0, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
  }, [{ kind: "chat_meta", title: "Todo Pro", turns: [{ id: "u1", role: "user", kind: "message", text: "Build todo pro", createdAt: 1 }], draftAttachments: [] }])

  const projectsPage = mountRealApp(`/${srv.orgId}`, srv.baseUrl)
  await projectsPage.shows("Todo Studio")
  assert.isFalse(srv.watchRequests.some((sub) => sub.includes("/deleted/")))
  assert.strictEqual(connectionState(), "connected")
  await projectsPage.close()

  const page = mountRealApp(`/${srv.orgId}/${projectId}/chat/${threadId}`, srv.baseUrl)
  await page.shows("Todo Pro")
  await page.shows("Checks running…")
  assert.isUndefined([...document.querySelectorAll("button")].find((b) => b.textContent?.trim() === "Merge"))

  const switchEl = await vi.waitFor(() => document.querySelector<HTMLButtonElement>("#chat-auto-merge") ?? assert.fail("no auto-merge switch"), { timeout: 4000 })
  act(() => switchEl.click())
  await vi.waitFor(() => {
    const call = srv.toolCalls.find((c) => c.tool === "chat_setAutoMerge")
    assert.isDefined(call)
    assert.strictEqual(call?.input.thread, threadId)
    assert.strictEqual(call?.input.allowed, true)
    assert.isUndefined(call?.input.enabled)
  })

  await clickButton("Plan")
  await vi.waitFor(() => {
    const call = srv.toolCalls.find((c) => c.tool === "chat_setMode")
    assert.isDefined(call)
    assert.strictEqual(call?.input.thread, threadId)
    assert.strictEqual(call?.input.mode, "Plan")
  })

  act(() => {
    srv.publish(chatSub, {
      stage: "Waiting", need: "Question", mode: "Plan", autoMerge: false, cantMerge: false, checksPassed: false, checksFailed: false,
      agents: 0, subagents: 0, commands: 0, failures: 0, steers: 0, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false,
    }, [{ kind: "chat_meta", title: "Todo Pro", turns: [{ id: "a1", role: "assistant", kind: "question", text: "Should todos sync to cloud?", createdAt: 2 }], draftAttachments: [] }])
  })
  await page.shows("Approve plan & build")
  await clickButton("Approve plan & build")
  await vi.waitFor(() => {
    const setBuild = srv.toolCalls.filter((c) => c.tool === "chat_setMode").at(-1)
    assert.strictEqual(setBuild?.input.mode, "Build")
    assert.isTrue(srv.toolCalls.some((c) => c.tool === "chat_answer"))
  })

  act(() => {
    srv.publish(chatSub, {
      stage: "Waiting", need: "Retry", mode: "Build", autoMerge: false, cantMerge: false, checksPassed: false, checksFailed: true,
      agents: 0, subagents: 0, commands: 0, failures: 2, steers: 0, stopped: false, restarted: true, paused: false, starterLeft: false, merged: false,
    }, [{ kind: "chat_meta", title: "Todo Pro", turns: [{ id: "e1", role: "assistant", kind: "error", text: "Tests failed in TodoList.test.tsx", createdAt: 3 }], draftAttachments: [], buildState: { phase: "failed", currentStep: "Tests failed", error: "Tests failed in TodoList.test.tsx", steps: [] } }])
  })
  await page.shows("The previous build attempt stopped and needs a retry.")
  await clickButton("Retry build")
  await vi.waitFor(() => assert.strictEqual(srv.toolCalls.filter((c) => c.tool === "chat_answer").length, 2))
  assert.strictEqual(connectionState(), "connected")
})
