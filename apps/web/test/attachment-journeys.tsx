// spec/chat/index.md, "Story: Attach files to a prompt or message"
import { assert, it } from "@effect/vitest"
import { ids } from "@vc/kit"
import { Layer, ManagedRuntime } from "effect"
import { FetchHttpClient } from "effect/http"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, vi } from "vitest"
import { waitForUi } from "./wait-for-ui.ts"
import type { webRequest as validateRequest } from "./web-contract.ts"
import { App } from "../src/App.tsx"
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  classifyAttachment,
  clearHomeDraft,
  loadHomeDraft,
  MAX_ATTACHMENT_BYTES,
  MAX_ATTACHMENTS_PER_MESSAGE,
  MAX_TOTAL_ATTACHMENT_BYTES,
  readBrowserFiles,
  restoreHomeDraft,
  saveHomeDraft,
  validateAttachmentBatch,
} from "../src/attachments.ts"
import { makeHttpLists } from "../src/lists.vibe"
import { navigate } from "../src/location.ts"
import { makeHttpSession } from "../src/session.vibe"
import { draftFile } from "../src/shell/browser.ts"
import { makeHttpTransport, setConnectionState } from "../src/transport.vibe"

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const orgId = ids.make("OrgId")
const mounted: Array<() => Promise<void>> = []

afterEach(async () => {
  clearHomeDraft()
  setConnectionState("connected")
  for (const unmount of mounted.splice(0)) await unmount()
})

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

const sseResponse = (chunks: ReadonlyArray<string>, keepOpen = false, onOpen?: (disconnect: () => void) => void) =>
  new Response(
    new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder()
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        if (!keepOpen) controller.close()
        else onOpen?.(() => controller.close())
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  )

const TINY_PNG_BYTES = new Uint8Array([
  137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1,
  8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 207, 192, 0, 0,
  3, 1, 1, 0, 24, 221, 141, 176, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
])

const makeSampleFiles = () => {
  const image = new File([TINY_PNG_BYTES], "hero.png", { type: "image/png" })
  const html = new File(["<!doctype html><h1>Yoga Studio</h1>"], "landing.html", { type: "text/html" })
  const pdf = new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF"], "waiver.pdf", { type: "application/pdf" })
  const markdown = new File(["# Class Passes\n- 10 classes for $120"], "spec.md", { type: "text/markdown" })
  const text = new File(["Open 7am to 8pm daily."], "notes.txt", { type: "text/plain" })
  return { image, html, pdf, markdown, text }
}

const makeOversizedFile = (name: string, type: string, size: number) => {
  const file = new File(["x"], name, { type })
  Object.defineProperty(file, "size", { value: size, configurable: true })
  return file
}

interface FakeServerOptions {
  readonly projectId?: string
  readonly frames?: Readonly<Record<string, { readonly state: unknown; readonly rows?: readonly unknown[] }>>
  readonly signedIn?: boolean
  readonly sessionReady?: Promise<void>
  readonly socialReplies?: ReadonlyArray<Promise<Response>>
  readonly pendingLaunch?: { readonly tool: "projects_create" | "chat_startThread"; readonly reply: Promise<Response> }
  readonly person?: string
  readonly additionalMember?: string
  readonly additionalOrg?: typeof orgId
  readonly pendingProjectList?: boolean
  readonly goalRunning?: boolean
  readonly stagedFiles?: ReadonlyArray<unknown>
}

export function appJourney(webRequest?: typeof validateRequest) {
  function makeFakeServer(options: FakeServerOptions = {}) {
    let isSignedIn = options.signedIn ?? true
    let sessionPerson = options.person ?? "mara"
    let sessionReady = options.sessionReady
    let sessionReads = 0
    let disconnectChat = (): void => assert.fail("Chat has no live connection")
    const goalRunning = options.goalRunning ?? false
    const toolCalls: Array<{ readonly tool: string; readonly input: Record<string, unknown>; readonly idem: string | null }> = []
    const social: unknown[] = []
    const accepted = new Map<string, string>()
    const refuse = new Set<string>()
    const loseReply = new Set<string>()
    const corruptReply = new Set<string>()
    let projects = [
      { id: options.projectId ?? "harbor", name: "Harbor Booking", running: 1, waiting: 1 },
    ]

    const scenes: Record<string, unknown> = {
      [`org:${orgId}/identity/${options.person ?? "mara"}`]: { name: "Tidewater Studio", role: "Owner", phase: "Active", suspended: false, daysDeleted: 0 },
      [`org:${orgId}/billing/`]: { spentCents: 4200, capCents: 20000, month: "December" },
      [`thread:${orgId}/harbor/t1/chat/`]: {
        autoMerge: false,
        ...(goalRunning ? { goal: { id: "g1", title: "Ship class passes", done: 1, total: 3, running: true } } : {}),
        threads: [
          {
            id: "t1",
            title: "Class passes checkout",
            state: "working",
            harness: "Claude Code",
            where: "Cloud box",
            messages: [
              {
                id: "m1",
                from: "user",
                text: "Start with the attached mockup and brief.",
                mode: "build",
                attachments: [
                  {
                    id: "att-existing-img",
                    name: "wireframe.png",
                    mimeType: "image/png",
                    kind: "Image",
                    bytes: 4096,
                    content: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
                    encoding: "base64",
                  },
                  {
                    id: "att-existing-pdf",
                    name: "brief.pdf",
                    mimeType: "application/pdf",
                    kind: "Pdf",
                    bytes: 24576,
                  },
                ],
              },
            ],
          },
          { id: "t4", title: "Approve refund window", state: "waiting", messages: [] },
          { id: "root", title: "Coordinator", state: "working", messages: [] },
        ],
      },
      [`thread:${orgId}/harbor/t4/chat/`]: {
        autoMerge: false,
        threads: [
          { id: "t4", title: "Approve refund window", state: "waiting", messages: [], draftAttachments: options.stagedFiles ?? [] },
        ],
      },
      [`thread:${orgId}/harbor/root/chat/`]: {
        autoMerge: false,
        ...(goalRunning ? { goal: { id: "g1", title: "Ship class passes", done: 1, total: 3, running: true } } : {}),
        threads: [
          { id: "root", title: "Coordinator", state: "working", messages: [] },
        ],
      },
    }

    if (options.additionalMember) scenes[`org:${orgId}/identity/${options.additionalMember}`] = scenes[`org:${orgId}/identity/${sessionPerson}`]
    const orgs = [{ id: orgId, slug: "tidewater", name: "Tidewater Studio" }]
    if (options.additionalOrg) {
      orgs.push({ id: options.additionalOrg, slug: "portlab", name: "Port Lab" })
      scenes[`org:${options.additionalOrg}/identity/${sessionPerson}`] = { name: "Port Lab", role: "Owner", phase: "Active", suspended: false, daysDeleted: 0 }
      scenes[`thread:${options.additionalOrg}/harbor/t4/chat/`] = {
        autoMerge: false, threads: [{ id: "t4", title: "Check fares", state: "waiting", messages: [] }],
      }
    }

    const handleFetch = (input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]): Response | Promise<Response> => {
      const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
      const url = new URL(rawUrl, "https://slop.example")
      const path = url.pathname

      if (path === "/auth/sign-in/social") {
        social.push(typeof init?.body === "string" ? JSON.parse(init.body) : undefined)
        return options.socialReplies?.[social.length - 1] ?? jsonResponse({ ok: true })
      }
      if (path === "/auth/passkey/generate-authenticate-options") return jsonResponse({ message: "Passkey request cancelled" }, 400)
      if (path === "/auth/get-session") {
        sessionReads++
        if (!isSignedIn) return jsonResponse({ error: "unauthorized" }, 401)
        const session = jsonResponse({ user: { id: sessionPerson, name: "Mara Okafor", email: "mara@tidewater.example", staff: false } })
        return sessionReady?.then(() => session) ?? session
      }
      if (path === "/auth/sign-out" && init?.method === "POST") {
        isSignedIn = false
        return jsonResponse({ success: true })
      }
      if (path === "/auth/organization/list") {
        if (!isSignedIn) return jsonResponse([], 401)
        return jsonResponse(orgs)
      }
      const headers = new Headers(init?.headers)
      const expected = headers.get("x-slop-person")
      if (expected !== null && (!isSignedIn || expected !== sessionPerson)) return jsonResponse({ error: "unauthorized" }, 401)
      if (path.startsWith("/api/v1/tools/")) {
        const tool = decodeURIComponent(path.slice("/api/v1/tools/".length))
        const bodyText = typeof init?.body === "string" ? init.body : "{}"
        const parsed: unknown = JSON.parse(bodyText)
        const record = typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {}
        const idem = headers.get("idempotency-key")
        if (init?.method !== "POST" || !ids.parse("IdemKey", idem) || webRequest?.(init.method, tool, parsed) === false) return jsonResponse({}, 400)
        toolCalls.push({ tool, input: record, idem })
        if (options.pendingLaunch?.tool === tool) return options.pendingLaunch.reply
        if (refuse.delete(tool)) return jsonResponse({ kind: "refused", why: { kind: "Rejected", event: tool } })
        const key = `${tool}/${idem}`
        if (accepted.has(key)) {
          if (accepted.get(key) !== bodyText) return jsonResponse({ kind: "refused", why: { kind: "Rejected", event: tool } })
          if (corruptReply.delete(tool)) return new Response("truncated")
          return jsonResponse({ kind: "done", value: { ok: true }, seq: accepted.size })
        }
        if (tool === "projects_create" && typeof record.project === "string" && typeof record.name === "string" && typeof record.origin === "string") {
          const projectId = record.project
          const threadId = projectId.startsWith("prj_") ? `thr_${projectId.slice(4)}` : "main"
          if (!options.pendingProjectList) projects = [{ id: projectId, name: record.name, running: 1, waiting: 0 }, ...projects]
          scenes[`thread:${orgId}/${projectId}/${threadId}/chat/${projectId.startsWith("prj_") ? threadId : ""}`] = {
            autoMerge: false,
            threads: [{ id: threadId, title: record.name, state: "working", messages: [] }],
          }
        }
        accepted.set(key, bodyText)
        if (loseReply.delete(tool)) throw new TypeError("Disconnected after submit")
        return jsonResponse({ kind: "done", value: { ok: true }, seq: accepted.size })
      }
      if (path === "/api/v1/lists/projects") {
        return isSignedIn ? jsonResponse({ seq: 1, state: { projects } }) : jsonResponse({ error: "forbidden" }, 403)
      }
      if (path === "/api/v1/lists/waiting") {
        return isSignedIn ? jsonResponse({ kind: "waiting", org: url.searchParams.get("org"), person: url.searchParams.get("person"), items: [] }) : jsonResponse({ error: "forbidden" }, 403)
      }
      if (path === "/api/v1/lists/running") {
        return jsonResponse({ seq: 1, state: { running: [] } })
      }
      if (path === "/api/v1/lists/sections") {
        return jsonResponse({ seq: 1, state: { sections: [] } })
      }
      if (path === "/api/v1/watch") {
        const sub = url.searchParams.get("sub") ?? ""
        if (!isSignedIn) return jsonResponse({ error: "unauthorized" }, 401)
        if (orgs.some(({ id }) => sub.startsWith(`list:${id}:`))) return sseResponse([], true)
        const supplied = options.frames?.[sub]
        if (supplied || Object.hasOwn(scenes, sub)) {
          const frame = { seq: 1, state: scenes[sub], ...supplied }
          return sseResponse([`event: frame\ndata: ${JSON.stringify({ sub, frame })}\n\n`], true,
            sub.startsWith("thread:") ? (disconnect) => { disconnectChat = disconnect } : undefined)
        }
        return sseResponse([`event: forbidden\ndata: ${JSON.stringify({ sub })}\n\n`], false)
      }
      return jsonResponse({ error: "not found" }, 404)
    }

    return {
      fetcher: ((input, init) => Promise.resolve(handleFetch(input, init))) as typeof globalThis.fetch,
      get sessionReads() { return sessionReads },
      switchPerson: (person: string, ready?: Promise<void>) => {
        sessionPerson = person
        sessionReady = ready
      },
      disconnectChat: () => disconnectChat(),
      social,
      toolCalls,
      accepted,
      refuse,
      loseReply,
      corruptReply,
    }
  }

  const mountApp = (to: string, options: FakeServerOptions = {}, server = makeFakeServer(options)) => {
    const redirects: string[] = []
    const layer = Layer.mergeAll(
      Layer.succeed(FetchHttpClient.Fetch, server.fetcher),
      makeHttpSession({ baseUrl: "https://slop.example", fetch: server.fetcher, redirect: (url) => { redirects.push(url) } }),
      makeHttpTransport({ baseUrl: "https://slop.example", fetch: server.fetcher }),
      makeHttpLists({ baseUrl: "https://slop.example", fetch: server.fetcher }),
    )
    const runtime = ManagedRuntime.make(layer)
    navigate(to, { replace: true })
    const host = document.createElement("div")
    document.body.append(host)
    const root = createRoot(host)
    act(() => root.render(<App runtime={runtime} />))
    const close = async () => {
      act(() => root.unmount())
      host.remove()
      await runtime.dispose()
    }
    mounted.push(close)
    const text = () => document.body.textContent ?? ""
    const shows = (words: string) => waitForUi(() => assert.include(text(), words), { timeout: 3000 })
    const lands = (address: string) => waitForUi(() => assert.strictEqual(`${window.location.pathname}${window.location.search}`, address), { timeout: 3000 })
    return { server, redirects, text, shows, lands, close }
  }

  return { orgId, mountApp }
}

export async function attachmentContract() {
  assert.strictEqual(MAX_ATTACHMENTS_PER_MESSAGE, 10)
  assert.strictEqual(MAX_ATTACHMENT_BYTES, 10_485_760)
  assert.strictEqual(MAX_TOTAL_ATTACHMENT_BYTES, 26_214_400)
  assert.strictEqual(
    ALLOWED_ATTACHMENT_ACCEPT,
    "image/*,.png,.jpg,.jpeg,.webp,.gif,.svg,.html,.htm,text/html,.pdf,application/pdf,.md,.markdown,text/markdown,.txt,text/plain",
  )

  assert.strictEqual(classifyAttachment("shot.png", "image/png"), "Image")
  assert.strictEqual(classifyAttachment("photo.jpg", "image/jpeg"), "Image")
  assert.strictEqual(classifyAttachment("icon.svg", "image/svg+xml"), "Image")
  assert.strictEqual(classifyAttachment("page.html", "text/html"), "Html")
  assert.strictEqual(classifyAttachment("brief.pdf", "application/pdf"), "Pdf")
  assert.strictEqual(classifyAttachment("notes.md", "text/markdown"), "Markdown")
  assert.strictEqual(classifyAttachment("notes.md", "text/plain"), "Markdown")
  assert.strictEqual(classifyAttachment("readme.txt", "text/plain"), "Text")
  assert.isUndefined(classifyAttachment("payload.exe", "application/x-msdownload"))
  assert.isUndefined(classifyAttachment("archive.zip", "application/zip"))
  assert.isUndefined(classifyAttachment("fake.png", "application/zip"))

  const { image, html, pdf, markdown, text } = makeSampleFiles()
  const loaded = await readBrowserFiles([image, html, pdf, markdown, text])
  assert.isTrue(loaded.ok)
  if (loaded.ok) {
    assert.deepStrictEqual(loaded.attachments.map((a) => a.kind), ["Image", "Html", "Pdf", "Markdown", "Text"])
    assert.strictEqual(loaded.attachments[0]?.encoding, "base64")
    assert.strictEqual(loaded.attachments[1]?.encoding, "utf8")
    assert.include(loaded.attachments[1]?.content ?? "", "Yoga Studio")
    assert.strictEqual(loaded.attachments[2]?.encoding, "base64")
    assert.strictEqual(loaded.attachments[3]?.encoding, "utf8")
    assert.include(loaded.attachments[3]?.content ?? "", "Class Passes")
    assert.strictEqual(loaded.attachments[4]?.encoding, "utf8")
    assert.include(loaded.attachments[4]?.content ?? "", "7am to 8pm")

    saveHomeDraft({ prompt: "Yoga studio", attachments: loaded.attachments })
    const restored = loadHomeDraft()
    assert.strictEqual(restored.prompt, "Yoga studio")
    assert.strictEqual(restored.attachments.length, 5)
  }

  const badType = validateAttachmentBatch([{ name: "bundle.zip", mimeType: "application/zip", bytes: 2048 }])
  assert.isFalse(badType.ok)
  if (!badType.ok) assert.strictEqual(badType.reason, "unsupported-type")

  const tooBig = validateAttachmentBatch([{ name: "huge.png", mimeType: "image/png", bytes: MAX_ATTACHMENT_BYTES + 1 }])
  assert.isFalse(tooBig.ok)
  if (!tooBig.ok) assert.strictEqual(tooBig.reason, "file-too-large")

  const eleven = Array.from({ length: 11 }, (_, i) => ({ name: `f${i}.txt`, mimeType: "text/plain", bytes: 64 }))
  const tooMany = validateAttachmentBatch(eleven)
  assert.isFalse(tooMany.ok)
  if (!tooMany.ok) assert.strictEqual(tooMany.reason, "too-many-files")

  const totalTooBig = validateAttachmentBatch([
    { name: "a.pdf", mimeType: "application/pdf", bytes: 9 * 1024 * 1024 },
    { name: "b.pdf", mimeType: "application/pdf", bytes: 9 * 1024 * 1024 },
    { name: "c.pdf", mimeType: "application/pdf", bytes: 8 * 1024 * 1024 },
  ])
  assert.isFalse(totalTooBig.ok)
  if (!totalTooBig.ok) assert.strictEqual(totalTooBig.reason, "total-size-exceeded")
}

export function attachmentJourneys(webRequest?: typeof validateRequest) {
  const { mountApp } = appJourney(webRequest)
  const setTextarea = (el: HTMLTextAreaElement, value: string) => {
    act(() => {
      Reflect.set(HTMLTextAreaElement.prototype, "value", value, el)
      el.dispatchEvent(new Event("input", { bubbles: true }))
    })
  }

  const selectFiles = (input: HTMLInputElement, files: ReadonlyArray<File>) => {
    Object.defineProperty(input, "files", { value: files, configurable: true })
    act(() => {
      input.dispatchEvent(new Event("change", { bubbles: true }))
    })
  }

  const selectSlowFile = (file: File) => {
    const reading = Promise.withResolvers<ArrayBuffer>()
    const bytes = file.arrayBuffer()
    Object.defineProperty(file, "arrayBuffer", { value: () => reading.promise })
    selectFiles(document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("No picker"), [file])
    return () => reading.resolve(bytes)
  }

  const clickButton = (label: string) => {
    const btn = [...document.querySelectorAll<HTMLButtonElement>("button")].find((b) => (b.textContent ?? "").trim() === label)
    assert.isDefined(btn, `button not found: ${label}`)
    act(() => btn.click())
  }

  const focusHigh = () => {
    clickButton("Normal")
    const high = document.querySelector<HTMLButtonElement>('button[aria-label="High, GPT-6.3 Astra"]') ?? assert.fail("No high model option")
    act(() => high.focus())
    return high
  }

  const selectHigh = () => {
    const high = focusHigh()
    const trigger = document.querySelector<HTMLButtonElement>('button[aria-label^="Model quality,"]') ?? assert.fail("No model picker")
    act(() => high.click())
    assert.strictEqual(document.activeElement, trigger)
    assert.isFalse(high.isConnected)
  }

  const timeout = 30_000

  it(`Keep the Home draft through picker dismissal, invalid files and sign-up (spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/chat/index.md, "Story: Talk to one chat per project")`, async () => {
    const page = mountApp("/", { signedIn: false })
    await page.shows("What do you want to build?")

    const promptArea = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no home prompt")
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"][aria-label="Add files"]') ?? assert.fail("no home file input")
    assert.strictEqual(fileInput.getAttribute("accept"), ALLOWED_ATTACHMENT_ACCEPT)

    setTextarea(promptArea, "Yoga studio booking with passes")
    const brief = loadHomeDraft()
    const option = focusHigh()
    act(() => promptArea.focus())
    assert.strictEqual(document.activeElement, promptArea)
    assert.isFalse(option.isConnected)
    assert.deepStrictEqual(loadHomeDraft(), brief)
    const { image, html, pdf, markdown, text } = makeSampleFiles()
    selectFiles(fileInput, [image, html, pdf, markdown, text])

    await page.shows("hero.png")
    await page.shows("landing.html")
    await page.shows("waiver.pdf")
    await page.shows("spec.md")
    await page.shows("notes.txt")
    assert.isNotNull(document.querySelector('img[alt="hero.png"]'))

    const badZip = new File(["PK"], "archive.zip", { type: "application/zip" })
    selectFiles(fileInput, [badZip])
    await waitForUi(() => assert.include(document.querySelector('[role="alert"]')?.textContent ?? "", "archive.zip is not a supported file type"))
    assert.strictEqual(promptArea.value, "Yoga studio booking with passes")
    assert.include(page.text(), "hero.png")
    assert.include(page.text(), "notes.txt")

    const huge = makeOversizedFile("banner.png", "image/png", MAX_ATTACHMENT_BYTES + 1024)
    selectFiles(fileInput, [huge])
    await waitForUi(() => assert.include(document.querySelector('[role="alert"]')?.textContent ?? "", "banner.png is larger than"))
    assert.strictEqual(promptArea.value, "Yoga studio booking with passes")

    const removeNotes = document.querySelector<HTMLButtonElement>('button[aria-label="Remove notes.txt"]') ?? assert.fail("no remove notes button")
    act(() => removeNotes.click())
    await waitForUi(() => assert.notInclude(page.text(), "notes.txt"))
    assert.include(page.text(), "hero.png")

    clickButton("Start")
    await page.lands("/signin?mode=join")
    await page.shows("Yoga studio booking with passes")
    await page.shows("hero.png")
    await page.shows("landing.html")
    await page.shows("waiver.pdf")
    await page.shows("spec.md")
    await page.close()
  }, timeout)

  it(`Keep large files through sign-in and block missing files (spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/projects/index.md, "Story: Start a project from a prompt")`, async () => {
    const body = "\ufeff" + "draft".repeat(1_250_000)
    const page = mountApp("/", { signedIn: false })
    await page.shows("What do you want to build?")
    const field = () => document.querySelector("textarea") ?? assert.fail("No prompt")
    const finishLarge = selectSlowFile(new File([body], "large.txt", { type: "text/plain" }))
    setTextarea(field(), "Turn my draft into a site")
    act(() => navigate("/examples"))
    await page.lands("/examples")
    finishLarge()
    await waitForUi(() => assert.lengthOf(loadHomeDraft().attachments, 1))
    act(() => navigate("/"))
    await page.shows("large.txt")
    clickButton("Start")
    await page.lands("/signin?mode=join")
    await page.close()
    const signedIn = mountApp("/start", { signedIn: true })
    await signedIn.shows("large.txt")
    selectHigh()
    await signedIn.close()

    const session = Promise.withResolvers<void>()
    const during = mountApp("/", { sessionReady: session.promise })
    const finishNotes = selectSlowFile(makeSampleFiles().text)
    assert.notInclude(during.text(), "large.txt")
    session.resolve()
    await during.shows("Open workspace")
    assert.notInclude(during.text(), "large.txt")
    act(() => navigate("/examples"))
    await during.lands("/examples")
    act(() => navigate("/"))
    await during.shows("Open workspace")
    setTextarea(field(), "Build a calendar from the notes")
    selectHigh()
    finishNotes()
    await during.shows("notes.txt")
    assert.strictEqual(field().value, "Build a calendar from the notes")
    assert.strictEqual(loadHomeDraft().tier, "High")
    assert.notInclude(during.text(), "large.txt")
    clickButton("Restore saved draft")
    await during.shows("large.txt")
    assert.notInclude(during.text(), "notes.txt")
    assert.isEmpty(during.server.toolCalls)
    await during.close()

    const start = mountApp("/start", { signedIn: true })
    await start.shows("Turn my draft into a site")
    await start.shows("large.txt")
    clickButton("Start in browser")
    await waitForUi(() => assert.isTrue(start.server.toolCalls.some(({ tool }) => tool === "chat_startThread")))
    const submission = start.server.toolCalls.find(({ tool }) => tool === "chat_startThread")
    assert.isDefined(submission)
    assert.strictEqual(submission.input.tier, "High")
    const files = submission.input.attachments as ReadonlyArray<Record<string, unknown>>
    assert.strictEqual(files.length, 1)
    assert.strictEqual(files[0]?.content, body)
    await start.lands(`/${orgId}/${String(submission.input.project)}/chat`)
    assert.isEmpty(loadHomeDraft().attachments)
    await start.close()

    const setup = mountApp("/", { signedIn: true })
    await setup.shows("Open workspace")
    setTextarea(field(), "A discarded brief")
    const finishDiscarded = selectSlowFile(makeSampleFiles().text)
    setTextarea(field(), "")
    const earlier = "Start a recipe blog"
    setTextarea(field(), earlier)
    finishDiscarded()
    await waitForUi(() => assert.isFalse(document.querySelector<HTMLButtonElement>('main form button[type="submit"]')?.disabled))
    assert.notInclude(setup.text(), "notes.txt")
    act(() => navigate("/start?step=project", { kept: { prompt: earlier, tier: "Normal" } }))
    await setup.shows("Start your first project")
    setTextarea(document.querySelector("textarea") ?? assert.fail("No prompt"), "Start a reading journal")
    selectFiles(document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("No picker"), [makeSampleFiles().markdown])
    await setup.shows("spec.md")
    selectHigh()
    act(() => navigate("/"))
    await setup.shows("Open workspace")
    act(() => window.history.back())
    await setup.lands("/start?step=project")
    await setup.shows("Start your first project")
    clickButton("Connect your coding agent instead")
    await setup.shows("Start a reading journal")
    assert.notInclude(setup.text(), earlier)
    clickButton("Edit brief")
    await setup.lands(`/start?org=${orgId}&agent=claude&step=project`)
    await setup.shows("Start your first project")
    assert.strictEqual(document.querySelector("textarea")?.value, "Start a reading journal")
    act(() => window.history.back())
    await setup.shows("Connect your agent")
    assert.isEmpty(setup.server.toolCalls)
    clickButton("Start in browser")
    await waitForUi(() => assert.isTrue(setup.server.toolCalls.some(({ tool }) => tool === "chat_startThread")))
    const switched = setup.server.toolCalls.find(({ tool }) => tool === "chat_startThread")
    assert.isDefined(switched)
    assert.strictEqual(switched.input.tier, "High")
    assert.strictEqual(switched.input.prompt, "Start a reading journal")
    assert.deepStrictEqual((switched.input.attachments as ReadonlyArray<Record<string, unknown>>).map((file) => file.name), ["spec.md"])
    await setup.lands(`/${orgId}/${String(switched.input.project)}/chat`)
    assert.isEmpty(loadHomeDraft().attachments)
    await setup.close()

    const empty = mountApp("/start?step=project", { signedIn: true })
    await empty.shows("Start your first project")
    clickButton("Connect your coding agent instead")
    await empty.shows("Connect your agent")
    clickButton("Start a project here")
    await empty.shows("Start your first project")
    assert.strictEqual(document.querySelector("textarea")?.value, "")
    assert.isEmpty(empty.server.toolCalls)
    await empty.close()

    saveHomeDraft({ prompt: "Build a storefront", attachments: [{ id: "missing", name: "missing.txt", mimeType: "text/plain", bytes: 30, kind: "Text" }] })
    const missing = mountApp(`/start?org=${orgId}`, { signedIn: true })
    await missing.shows("missing.txt")
    selectHigh()
    for (const agent of [false, true]) {
      if (agent) {
        clickButton("Connect your coding agent instead")
        await missing.shows("Connect your agent")
      }
      clickButton("Start in browser")
      await missing.shows("Remove and reattach missing.txt")
      assert.isEmpty(missing.server.toolCalls)
      clickButton("Edit brief")
      await missing.shows("Start your first project")
    }
    clickButton("Start project")
    await missing.shows("Remove and reattach missing.txt")
    assert.isEmpty(missing.server.toolCalls)
    const remove = document.querySelector<HTMLButtonElement>('button[aria-label="Remove missing.txt"]') ?? assert.fail("No remove action")
    act(() => remove.click())
    selectFiles(document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("No picker"), [makeSampleFiles().text])
    await missing.shows("notes.txt")
    clickButton("Start project")
    await waitForUi(() => assert.isTrue(missing.server.toolCalls.some(({ tool }) => tool === "chat_startThread")))
    const sends = missing.server.toolCalls.filter(({ tool }) => tool === "chat_startThread")
    assert.deepStrictEqual(sends.map(({ input }) => [input.org, input.prompt, input.tier]), [[orgId, "Build a storefront", "High"]])
    assert.deepStrictEqual((sends[0]?.input.attachments as ReadonlyArray<Record<string, unknown>>).map((file) => file.name), ["notes.txt"])
  }, timeout)

  it(`Delayed file reads and unconfirmed sends stay with their original thread (spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/chat/index.md, "Story: Talk to one chat per project")`, async () => {
    const page = mountApp("/tidewater/harbor/chat/t1", { signedIn: true })
    await page.shows("Class passes checkout")
    const composer = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("No composer")
    setTextarea(composer(), "Use my")
    const finishRead = selectSlowFile(new File(["Only for checkout"], "private.txt", { type: "text/plain" }))
    assert.isFalse(composer().disabled)
    setTextarea(composer(), "Use my private notes")
    assert.isTrue(composer().form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled)
    act(() => { composer().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true })) })
    act(() => navigate("/tidewater/harbor/chat/t4"))
    await page.shows("Approve refund window")
    assert.strictEqual(composer().value, "")
    setTextarea(composer(), "Refund window only")
    finishRead()
    await waitForUi(() => assert.strictEqual(page.server.toolCalls.find(({ tool }) => tool === "chat_attachFile")?.input.thread, "t1"))
    assert.notInclude(page.text(), "private.txt")
    clickButton("Send")
    await waitForUi(() => assert.strictEqual(composer().value, ""))
    const refund = page.server.toolCalls.find(({ tool }) => tool === "chat_answer")
    assert.strictEqual(refund?.input.thread, "t4")
    assert.strictEqual(refund?.input.message, "Refund window only")
    assert.deepStrictEqual(refund?.input.attachments, [])
    act(() => navigate("/tidewater/harbor/chat/t1"))
    await page.shows("Class passes checkout")
    await page.shows("private.txt")
    assert.strictEqual(composer().value, "Use my private notes")
    page.server.refuse.add("chat_clearAttachments")
    const remove = document.querySelector<HTMLButtonElement>('button[aria-label="Remove private.txt"]') ?? assert.fail("No attachment")
    act(() => remove.click())
    await page.shows("Could not update the attached files")
    assert.include(page.text(), "private.txt")
    selectHigh()
    page.server.loseReply.add("chat_steer")
    clickButton("Send")
    await page.shows("Delivery is unconfirmed")
    assert.strictEqual(composer().value, "Use my private notes")
    assert.include(page.text(), "private.txt")
    clickButton("Retry send")
    await waitForUi(() => assert.strictEqual(composer().value, ""))
    const sends = page.server.toolCalls.filter(({ tool }) => tool === "chat_steer")
    assert.strictEqual(sends.length, 2)
    assert.deepStrictEqual(sends[0]?.input, sends[1]?.input)
    assert.strictEqual(sends[0]?.input.thread, "t1")
    assert.strictEqual(sends[0]?.input.tier, "High")
    assert.strictEqual(page.server.toolCalls.filter(({ tool }) => tool === "chat_clearAttachments").length, 1)

    clickButton("New thread")
    await waitForUi(() => assert.strictEqual(composer().placeholder, "What would you like to make?"))
    const route = window.location.pathname
    const request = "Add the summer hours"
    setTextarea(composer(), request)
    page.server.loseReply.add("chat_startThread")
    clickButton("Send")
    await page.shows("Delivery is unconfirmed")
    assert.strictEqual(composer().value, request)
    clickButton("New thread")
    await waitForUi(() => assert.strictEqual(composer().value, ""))
    assert.notStrictEqual(window.location.pathname, route)
    assert.isFalse([...document.querySelectorAll("button")].some((item) => item.textContent?.trim() === "New thread"))
    const menu = document.querySelector<HTMLButtonElement>('button[aria-label$=", switch chat"]') ?? assert.fail("No draft switcher")
    act(() => menu.click())
    await page.shows("Drafts")
    clickButton(request)
    await page.lands(route)
    await page.shows("Delivery is unconfirmed")
    assert.strictEqual(composer().value, request)
    clickButton("Retry send")
    await waitForUi(() => assert.strictEqual(composer().value, ""))
    const starts = page.server.toolCalls.filter(({ tool }) => tool === "chat_startThread")
    assert.lengthOf(starts, 2)
    assert.deepStrictEqual(starts[0], starts[1])
    await page.close()

    const prompt = "Add the private opening hours"
    const threadError = "Could not confirm your first message"
    const files = await readBrowserFiles([makeSampleFiles().text])
    if (!files.ok) assert.fail(files.message)
    assert.isTrue(saveHomeDraft({ person: "mara", prompt, tier: "High", attachments: files.attachments }))
    const chat = "/tidewater/harbor/chat/t1"
    const kept = { prompt, tier: "High" as const, attachments: files.attachments, threadError }
    navigate(chat, { kept })
    const submitted: unknown = window.history.state
    const legacy = { person: "mara", draftFileIds: files.attachments.map((file) => file.id), threadError }
    const legacyDraft = JSON.stringify({ person: "mara", prompt, attachments: files.attachments.map(({ content: _content, ...file }) => file) })
    const saved = () => window.sessionStorage.getItem("slop.home-draft.v1") ?? assert.fail("No saved draft")
    assert.isTrue(saveHomeDraft({ person: "mara", prompt, tier: "Normal", attachments: [...files.attachments] }))
    const original = saved()
    assert.isTrue(saveHomeDraft({ person: "mara", prompt: "Build an unrelated project", attachments: files.attachments }))
    const edited = saved()
    assert.isTrue(saveHomeDraft({ person: "mara", prompt, attachments: [] }))
    const missing = saved()
    for (const [person, state, draft, recover] of [
      ["other", submitted, original, false],
      ["mara", submitted, edited, false],
      ["mara", submitted, missing, false],
      ["mara", submitted, original, true],
      ["mara", legacy, edited, false],
      ["mara", legacy, legacyDraft, true],
    ] as const) {
      clearHomeDraft()
      window.sessionStorage.setItem("slop.home-draft.v1", draft)
      assert.isEmpty(restoreHomeDraft().attachments)
      const session = Promise.withResolvers<void>()
      const returning = mountApp(chat, { person, sessionReady: session.promise })
      window.history.replaceState(state, "")
      act(() => { window.dispatchEvent(new PopStateEvent("popstate", { state })) })
      assert.notInclude(returning.text(), "notes.txt")
      assert.notInclude(returning.text(), threadError)
      session.resolve()
      await returning.shows("Class passes checkout")
      if (recover) {
        await returning.shows("notes.txt")
        assert.include(returning.text(), threadError)
        assert.strictEqual(composer().value, prompt)
      } else {
        assert.notInclude(returning.text(), "notes.txt")
        assert.notInclude(returning.text(), threadError)
        assert.strictEqual(composer().value, "")
      }
      assert.isEmpty(returning.server.toolCalls)
      if (recover) {
        const remove = document.querySelector<HTMLButtonElement>('button[aria-label="Remove notes.txt"]') ?? assert.fail("No attachment")
        act(() => remove.click())
        await waitForUi(() => assert.notInclude(returning.text(), "notes.txt"))
        clickButton("Send")
        await waitForUi(() => assert.strictEqual(returning.server.toolCalls.find(({ tool }) => tool === "chat_steer")?.input.tier, "Normal"))
      }
      await returning.close()
    }
  }, timeout)

  it(`Recover one project and one initial build after both responses are lost (spec/projects/index.md, "Story: Start a project from a prompt"; spec/delivery/index.md, "Story: Nothing is lost and nothing is taken twice")`, async () => {
    const page = mountApp("/", { signedIn: true })
    await page.shows("What do you want to build?")
    const formatted = "  Build a customer portal\n    Keep this indentation.\n"
    setTextarea(document.querySelector("textarea") ?? assert.fail("No prompt"), formatted)
    selectFiles(document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("No picker"), [makeSampleFiles().markdown])
    await page.shows("spec.md")
    const { server } = page
    server.loseReply.add("projects_create")
    clickButton("Start")
    await page.shows("Could not start the project")
    const project = String(server.toolCalls.find(({ tool }) => tool === "projects_create")?.input.project)
    assert.match(project, /^prj_[0-9A-HJKMNP-TV-Z]{26}$/)
    server.loseReply.add("chat_startThread")
    clickButton("Start")
    await page.shows("Could not confirm your first message")
    await page.close()
    const recovered = mountApp("/start", {}, server)
    await recovered.shows("Build a customer portal")
    server.corruptReply.add("chat_startThread")
    clickButton("Start in browser")
    await recovered.shows("Could not confirm your first message")
    clickButton("Start in browser")
    await recovered.lands(`/${orgId}/${project}/chat`)
    await recovered.shows("spec.md")
    const accepted = [...server.accepted.keys()].map((key) => key.split("/")[0])
    assert.deepStrictEqual(accepted, ["projects_create", "chat_startThread"])
    const sends = server.toolCalls.filter(({ tool }) => tool === "chat_startThread")
    assert.strictEqual(sends.length, 3)
    assert.deepInclude(sends[0]?.input, { prompt: formatted, message: formatted })
    assert.deepStrictEqual(sends[2], sends[0])
    assert.deepStrictEqual(sends[1], sends[0])
    assert.isString(sends[0]?.idem)
    assert.strictEqual(sends[0]?.input.clientId, sends[0]?.idem)
    assert.isEmpty(loadHomeDraft().attachments)
    await recovered.close()

    const projects = mountApp("/tidewater")
    await projects.shows("Harbor Booking")
    const box = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("No prompt")
    const picker = document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("No picker")
    const file = makeSampleFiles().text
    setTextarea(box, formatted)
    selectFiles(picker, [file])
    await projects.shows("notes.txt")
    const remove = document.querySelector<HTMLButtonElement>('button[aria-label="Remove notes.txt"]') ?? assert.fail("No attachment")
    act(() => remove.click())
    assert.notInclude(projects.text(), "notes.txt")
    selectFiles(picker, [file])
    await projects.shows("notes.txt")
    clickButton("Start")
    const sent = await waitForUi(() => projects.server.toolCalls.find(({ tool }) => tool === "chat_startThread") ?? assert.fail("No first message"))
    assert.deepInclude(sent.input, { org: orgId, prompt: formatted, message: formatted })
    assert.deepStrictEqual((sent.input.attachments as ReadonlyArray<Record<string, unknown>>).map((item) => item.name), ["notes.txt"])
    assert.deepInclude(projects.server.toolCalls.find(({ tool }) => tool === "projects_create")?.input, { name: "Build a customer portal", prompt: formatted })
    await projects.lands(`/${orgId}/${String(sent.input.project)}/chat`)
    assert.isEmpty(loadHomeDraft().attachments)
    await projects.close()
  }, timeout)

  it(`Changing account cannot resume a previous user's pending project (spec/projects/index.md, "Story: Start a project from a prompt"; spec/identity/index.md, "Story: Sign in and stay signed in")`, async () => {
    const field = () => document.querySelector("textarea") ?? assert.fail("No prompt")
    const first = mountApp("/", { signedIn: true })
    await first.shows("What do you want to build?")
    setTextarea(field(), "A shopping list")
    first.server.loseReply.add("projects_create")
    clickButton("Start")
    await first.shows("Could not start the project")
    const previous = first.server.toolCalls.find(({ tool }) => tool === "projects_create")
    assert.isDefined(previous)
    await first.close()
    const changed = Promise.withResolvers<void>()
    const second = mountApp("/", { signedIn: true, person: "other", additionalMember: "returning", sessionReady: changed.promise, pendingProjectList: true })
    await second.shows("What do you want to build?")
    assert.strictEqual(field().value, "")
    setTextarea(field(), "A shopping list")
    changed.resolve()
    await second.shows("Open workspace")
    assert.strictEqual(field().value, "A shopping list")
    assert.notInclude(second.text(), "Restore saved draft")
    clickButton("Start")
    await waitForUi(() => assert.isTrue(second.server.toolCalls.some(({ tool }) => tool === "chat_startThread")))
    const next = second.server.toolCalls.find(({ tool }) => tool === "projects_create")
    assert.isDefined(next)
    assert.notStrictEqual(next.input.project, previous.input.project)
    assert.notStrictEqual(next.idem, previous.idem)
    const nextId = ids.parse("ProjectId", next.input.project) ?? assert.fail("No created project")
    await second.lands(`/${orgId}/${nextId}/chat`)
    await second.shows("Send")
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
    try {
      act(() => { document.dispatchEvent(new Event("visibilitychange")) })
      second.server.switchPerson("returning")
      visibility.mockReturnValue("visible")
      act(() => { document.dispatchEvent(new Event("visibilitychange")) })
      await waitForUi(() => assert.strictEqual(loadHomeDraft().person, "returning"))
      await second.shows("Your projects")
      assert.notInclude(second.text(), "A shopping list")
      second.server.switchPerson("other")
      act(() => { window.dispatchEvent(new Event("focus")) })
      await waitForUi(() => assert.strictEqual(loadHomeDraft().person, "other"))
      assert.lengthOf(second.server.toolCalls.filter(({ tool }) => tool === "chat_startThread"), 1)
    } finally {
      visibility.mockRestore()
    }
    await second.close()

    const gallery = mountApp("/")
    await gallery.shows("Open workspace")
    setTextarea(field(), "Private launch notes")
    selectHigh()
    selectFiles(document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("No picker"), [makeSampleFiles().text])
    await gallery.shows("notes.txt")
    const before = gallery.server.sessionReads
    act(() => navigate("/examples"))
    await gallery.shows("No sign-in required")
    const nextSession = Promise.withResolvers<void>()
    gallery.server.switchPerson("teammate", nextSession.promise)
    await act(async () => {
      window.dispatchEvent(new Event("focus"))
      await Promise.resolve()
    })
    assert.strictEqual(gallery.server.sessionReads, before)
    act(() => window.history.back())
    await gallery.lands("/")
    try {
      await waitForUi(() => assert.isAbove(gallery.server.sessionReads, before))
      assert.strictEqual(field().value, "")
      assert.notInclude(gallery.text(), "notes.txt")
      assert.isNotNull(document.querySelector('button[aria-label^="Model quality, Normal,"]'))
      assert.notInclude(gallery.text(), "Open workspace")
    } finally {
      nextSession.resolve()
    }
    await gallery.shows("Open workspace")
    assert.strictEqual(loadHomeDraft().person, "teammate")
    assert.strictEqual(field().value, "")
    assert.notInclude(gallery.text(), "notes.txt")
    assert.notInclude(gallery.text(), "Restore saved draft")
    assert.isEmpty(gallery.server.toolCalls)
    await gallery.close()

    const reconnect = mountApp("/tidewater", { person: "returning" })
    await reconnect.shows("Harbor Booking")
    assert.notInclude(reconnect.text(), "A shopping list")
    act(() => navigate("/tidewater/harbor/chat/t1"))
    await reconnect.shows("wireframe.png")
    reconnect.server.switchPerson("teammate")
    reconnect.server.disconnectChat()
    await waitForUi(() => assert.strictEqual(loadHomeDraft().person, "teammate"), { timeout: 3000 })
    await waitForUi(() => assert.notInclude(reconnect.text(), "wireframe.png"))
    await reconnect.close()

    const created = Promise.withResolvers<Response>()
    const switched = mountApp("/start?step=project", { pendingLaunch: { tool: "projects_create", reply: created.promise } })
    await switched.shows("Start your first project")
    setTextarea(field(), "Personal journal")
    selectFiles(document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("No picker"), [makeSampleFiles().text])
    await switched.shows("notes.txt")
    clickButton("Start project")
    await waitForUi(() => assert.isTrue(switched.server.toolCalls.some(({ tool }) => tool === "projects_create")))
    switched.server.switchPerson("teammate")
    await act(async () => {
      created.resolve(jsonResponse({ kind: "done", value: { ok: true }, seq: 1 }))
      await created.promise
    })
    await waitForUi(() => assert.strictEqual(loadHomeDraft().person, "teammate"))
    assert.isFalse(switched.server.toolCalls.some(({ tool }) => tool === "chat_startThread"))
    assert.strictEqual(window.location.pathname, "/start")
    assert.strictEqual(loadHomeDraft().prompt, "")
    assert.isEmpty(loadHomeDraft().attachments)
    assert.notInclude(switched.text(), "notes.txt")
    assert.notInclude(switched.text(), "Personal journal")
    await switched.close()

    const pendingStart = Promise.withResolvers<Response>()
    saveHomeDraft({ prompt: "Build a booking form", attachments: [] })
    const connecting = mountApp(`/start?org=${orgId}&agent=codex`, { pendingLaunch: { tool: "chat_startThread", reply: pendingStart.promise } })
    await connecting.shows("Connect your agent")
    await connecting.shows("Start in browser")
    clickButton("Start in browser")
    const started = await waitForUi(() => connecting.server.toolCalls.find(({ tool }) => tool === "chat_startThread") ?? assert.fail("No first message"))
    for (const label of ["Claude", "Codex"]) {
      const option = document.querySelector<HTMLButtonElement>(`button[role="radio"][aria-label="${label}"]`) ?? assert.fail("No agent picker")
      act(() => option.click())
    }
    await act(async () => {
      pendingStart.resolve(jsonResponse({ kind: "done", value: { ok: true }, seq: 2 }))
      await pendingStart.promise
    })
    await connecting.lands(`/${orgId}/${String(started.input.project)}/chat`)
    await connecting.close()

    const marina = "A calendar for the marina"
    for (const [path, edited] of [["/examples", ""], ["/", ""], ["/", "A second brief"], ["/", "  " + marina + "\n"], ["/", makeSampleFiles().text]] as const) {
      const sent = Promise.withResolvers<Response>()
      const exploring = mountApp("/start?step=project", { pendingLaunch: { tool: "chat_startThread", reply: sent.promise } })
      await exploring.shows("Start your first project")
      setTextarea(field(), marina)
      clickButton("Start project")
      const thread = await waitForUi(() => exploring.server.toolCalls.find(({ tool }) => tool === "chat_startThread") ?? assert.fail("No first message"))
      act(() => navigate(path))
      assert.strictEqual(loadHomeDraft().prompt, marina)
      if (path === "/") {
        await exploring.shows("Open workspace")
        assert.strictEqual(field().value, loadHomeDraft().prompt)
        if (typeof edited === "string" && edited) setTextarea(field(), edited)
      }
      const finish = typeof edited === "string" ? undefined : selectSlowFile(edited)
      const project = ids.parse("ProjectId", thread.input.project) ?? assert.fail("No project")
      const retry = Object.keys(window.sessionStorage).find((key) => window.sessionStorage.getItem(key)?.includes(project)) ?? assert.fail("No pending launch")
      await act(async () => {
        sent.resolve(jsonResponse({ kind: "done", value: { ok: true }, seq: 2 }))
        await sent.promise
      })
      await waitForUi(() => assert.isNull(window.sessionStorage.getItem(retry)))
      if (finish) {
        finish()
        await exploring.shows("notes.txt")
      }
      const expected = typeof edited === "string" ? edited : marina
      await waitForUi(() => assert.strictEqual(loadHomeDraft().prompt, expected))
      assert.strictEqual(window.location.pathname, path)
      if (path === "/") assert.strictEqual(field().value, expected)
      await exploring.close()
      if (finish) clearHomeDraft()
    }

    for (const tool of ["projects_create", "chat_startThread"] as const) {
      const pending = Promise.withResolvers<Response>()
      const page = mountApp("/start?step=project", { pendingLaunch: { tool, reply: pending.promise } })
      await page.shows("Start your first project")
      setTextarea(field(), "Private client proposal")
      selectFiles(document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("No picker"), [makeSampleFiles().text])
      await page.shows("notes.txt")
      clickButton("Start project")
      await waitForUi(() => assert.isTrue(page.server.toolCalls.some((call) => call.tool === tool)))
      act(() => navigate("/account/closed"))
      await page.shows("Sign out")
      clickButton("Sign out")
      await page.lands("/signin?mode=in")
      await act(async () => {
        pending.resolve(tool === "projects_create"
          ? jsonResponse({ kind: "done", value: { ok: true }, seq: 1 })
          : jsonResponse({ kind: "refused", why: { kind: "NotPermitted", needs: "a session" } }, 401))
        await pending.promise
      })
      assert.strictEqual(window.location.pathname, "/signin")
      assert.notInclude(page.text(), "Private client proposal")
      assert.notInclude(page.text(), "notes.txt")
      assert.strictEqual(page.server.toolCalls.filter((call) => call.tool === "chat_startThread").length, tool === "chat_startThread" ? 1 : 0)
      await page.close()
    }
  }, timeout)

  it(`Resuming a server draft sends retained digests and removes only the selected file (spec/chat/index.md, "Story: Attach files to a prompt or message")`, async () => {
    const kept = { id: "a", name: "draft.txt", kind: "Text", mimeType: "text/plain", encoding: "utf8", bytes: 200, sha256: "a".repeat(64) }
    const remove = { ...kept, id: "b", name: "remove.txt", sha256: "b".repeat(64) }
    const page = mountApp("/tidewater/harbor/chat/t4", { stagedFiles: [kept, remove] })
    await page.shows("remove.txt")
    const drop = document.querySelector<HTMLButtonElement>('button[aria-label="Remove remove.txt"]') ?? assert.fail("No remove action")
    act(() => drop.click())
    await waitForUi(() => assert.notInclude(page.text(), "remove.txt"))
    assert.deepStrictEqual(page.server.toolCalls[0]?.input, { org: orgId, project: "harbor", thread: "t4", expectedIds: ["a", "b"], keepIds: ["a"] })
    clickButton("Send")
    await waitForUi(() => assert.isTrue(page.server.toolCalls.some(({ tool }) => tool === "chat_answer")))
    const answer = page.server.toolCalls.find(({ tool }) => tool === "chat_answer")
    const [file] = answer?.input.attachments as ReadonlyArray<Record<string, unknown>>
    assert.strictEqual(file?.sha256, kept.sha256)
    assert.strictEqual(file?.id, kept.id)
    assert.isUndefined(file?.content)
    assert.isFalse(page.server.toolCalls.some(({ tool }) => tool === "chat_attachFile"))
  }, timeout)

  it(`Signed-in Home prompt creates project, sends attachments on chat_startThread, and renders sent attachments in Chat (spec/chat/index.md, "Story: Attach files to a prompt or message")`, async () => {
    const page = mountApp("/", { signedIn: true })
    await page.shows("What do you want to build?")

    const promptArea = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no home prompt")
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"][aria-label="Add files"]') ?? assert.fail("no home file input")
    selectHigh()
    setTextarea(promptArea, "Yoga studio passes")
    const { image, pdf, markdown } = makeSampleFiles()
    selectFiles(fileInput, [image, pdf, markdown])

    await page.shows("hero.png")
    await page.shows("waiver.pdf")
    await page.shows("spec.md")

    clickButton("Start")
    await waitForUi(() => assert.isTrue(page.server.toolCalls.some((c) => c.tool === "projects_create")))
    await waitForUi(() => assert.isTrue(page.server.toolCalls.some((c) => c.tool === "chat_startThread")))

    const createCall = page.server.toolCalls.find((c) => c.tool === "projects_create")
    assert.isDefined(createCall)
    const createdId = String(createCall.input.project)
    assert.match(createdId, /^prj_[0-9A-HJKMNP-TV-Z]{26}$/)
    assert.strictEqual(createCall.input.origin, "Prompted")
    const startCall = page.server.toolCalls.find((c) => c.tool === "chat_startThread")
    assert.isDefined(startCall)
    assert.strictEqual(startCall.input.thread, `thr_${createdId.slice(4)}`)
    assert.strictEqual(startCall.input.tier, "High")
    const sentAttachments = startCall.input.attachments as ReadonlyArray<Record<string, unknown>>
    assert.strictEqual(sentAttachments.length, 3)
    assert.deepStrictEqual(sentAttachments.map((a) => a.name), ["hero.png", "waiver.pdf", "spec.md"])
    assert.strictEqual(sentAttachments[0]?.encoding, "base64")
    assert.strictEqual(sentAttachments[1]?.encoding, "base64")
    assert.strictEqual(sentAttachments[2]?.encoding, "utf8")

    await page.lands(`/${orgId}/${createdId}/chat`)
    await page.shows("Yoga studio passes")
    await page.shows("hero.png")
    await page.shows("waiver.pdf")
    await page.shows("spec.md")
    assert.strictEqual(loadHomeDraft().attachments.length, 0)
    await page.close()
  }, timeout)

  it(`Chat validates, stages and removes files, then sends follow-ups, answers and goals (spec/chat/index.md, "Story: Attach files to a prompt or message")`, async () => {
    const page = mountApp("/tidewater/harbor/chat/t1", { signedIn: true })
    await page.shows("Class passes checkout")
    await page.shows("wireframe.png")
    await page.shows("brief.pdf")
    assert.isNotNull(document.querySelector('img[alt="wireframe.png"]'))

    const composer = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no chat composer")
    const fileInput = document.querySelector<HTMLInputElement>('input[type="file"][aria-label="Add files"]') ?? assert.fail("no chat file input")
    assert.strictEqual(fileInput.getAttribute("accept"), ALLOWED_ATTACHMENT_ACCEPT)

    setTextarea(composer, "Apply these 5 reference files")
    const { image, html, pdf, markdown, text } = makeSampleFiles()
    selectFiles(fileInput, [image, html, pdf, markdown, text])

    await page.shows("hero.png")
    await page.shows("landing.html")
    await page.shows("waiver.pdf")
    await page.shows("spec.md")
    await page.shows("notes.txt")
    await waitForUi(() => assert.strictEqual(page.server.toolCalls.filter((c) => c.tool === "chat_attachFile").length, 5))

    const badExe = new File(["MZ"], "installer.exe", { type: "application/x-msdownload" })
    selectFiles(fileInput, [badExe])
    await waitForUi(() => assert.include(document.querySelector('[role="alert"]')?.textContent ?? "", "installer.exe is not a supported file type"))
    assert.strictEqual(composer.value, "Apply these 5 reference files")
    assert.strictEqual(page.server.toolCalls.filter((c) => c.tool === "chat_attachFile").length, 5)

    const hugePdf = makeOversizedFile("giant.pdf", "application/pdf", MAX_ATTACHMENT_BYTES + 1)
    selectFiles(fileInput, [hugePdf])
    await waitForUi(() => assert.include(document.querySelector('[role="alert"]')?.textContent ?? "", "giant.pdf is larger than"))
    assert.strictEqual(composer.value, "Apply these 5 reference files")

    const removeNotes = document.querySelector<HTMLButtonElement>('button[aria-label="Remove notes.txt"]') ?? assert.fail("no remove notes")
    act(() => removeNotes.click())
    await waitForUi(() => assert.notInclude(page.text(), "notes.txt"))
    await waitForUi(() => assert.isTrue(page.server.toolCalls.some((c) => c.tool === "chat_clearAttachments")))

    clickButton("Send")
    await waitForUi(() => assert.isTrue(page.server.toolCalls.some((c) => c.tool === "chat_steer")))
    const steerCall = page.server.toolCalls.find((c) => c.tool === "chat_steer")
    assert.isDefined(steerCall)
    const steerAttachments = steerCall.input.attachments as ReadonlyArray<Record<string, unknown>>
    assert.deepStrictEqual(steerAttachments.map((a) => a.name), ["hero.png", "landing.html", "waiver.pdf", "spec.md"])
    await waitForUi(() => assert.strictEqual(composer.value, ""))
    await page.shows("Apply these 5 reference files")
    await page.shows("landing.html")
    await page.close()

    const waiting = mountApp("/tidewater/harbor/chat/t4", { signedIn: true, additionalMember: "teammate", additionalOrg: ids.make("OrgId") })
    await waiting.shows("Approve refund window")
    const answerInput = document.querySelector<HTMLInputElement>('input[type="file"][aria-label="Add files"]') ?? assert.fail("no waiting file input")
    const answerBox = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no waiting composer")
    setTextarea(answerBox, "Approve with 24h policy")
    selectFiles(answerInput, [markdown])
    await waiting.shows("spec.md")
    const billing = document.querySelector<HTMLAnchorElement>('header a[aria-label*="monthly cap"][href$="/billing"]') ?? assert.fail("No billing link")
    act(() => billing.click())
    await waiting.shows("December settled spending")
    act(() => window.history.back())
    await waiting.shows("Approve refund window")
    const answer = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("No composer")
    assert.strictEqual(answer().value, "Approve with 24h policy")
    assert.include(waiting.text(), "spec.md")
    assert.lengthOf(waiting.server.toolCalls.filter((call) => call.tool === "chat_attachFile"), 1)
    clickButton("Send")
    await waitForUi(() => assert.isTrue(waiting.server.toolCalls.some((c) => c.tool === "chat_answer")))
    const answerCall = waiting.server.toolCalls.find((c) => c.tool === "chat_answer")
    assert.isDefined(answerCall)
    assert.deepStrictEqual((answerCall.input.attachments as ReadonlyArray<Record<string, unknown>>).map((a) => a.name), ["spec.md"])
    await waitForUi(() => assert.strictEqual(answer().value, ""))
    setTextarea(answer(), "Private follow-up")
    selectFiles(document.querySelector<HTMLInputElement>('input[aria-label="Add files"]') ?? assert.fail("No picker"), [text])
    await waiting.shows("notes.txt")
    waiting.server.switchPerson("teammate")
    act(() => { window.dispatchEvent(new Event("focus")) })
    await waitForUi(() => assert.strictEqual(loadHomeDraft().person, "teammate"))
    await waiting.shows("Approve refund window")
    assert.strictEqual(answer().value, "")
    assert.notInclude(waiting.text(), "notes.txt")
    waiting.server.switchPerson("mara")
    act(() => { window.dispatchEvent(new Event("focus")) })
    await waitForUi(() => assert.strictEqual(loadHomeDraft().person, "mara"))
    await waiting.shows("Approve refund window")
    assert.strictEqual(answer().value, "")
    setTextarea(answer(), "Tidewater only")
    act(() => navigate("/portlab/harbor/chat/t4"))
    await waiting.shows("Check fares")
    assert.strictEqual(answer().value, "")
    await waiting.close()

    const goal = mountApp("/tidewater/harbor/chat/root", { signedIn: true, goalRunning: true })
    await goal.shows("Ship class passes")
    const goalInput = document.querySelector<HTMLInputElement>('input[type="file"][aria-label="Add files"]') ?? assert.fail("no goal file input")
    const goalBox = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no goal composer")
    setTextarea(goalBox, "Include the waiver PDF too")
    selectFiles(goalInput, [pdf])
    await goal.shows("waiver.pdf")
    clickButton("Add to goal")
    await waitForUi(() => assert.isTrue(goal.server.toolCalls.some((c) => c.tool === "chat_addToGoal")))
    const goalCall = goal.server.toolCalls.find((c) => c.tool === "chat_addToGoal")
    assert.isDefined(goalCall)
    assert.deepStrictEqual((goalCall.input.attachments as ReadonlyArray<Record<string, unknown>>).map((a) => a.name), ["waiver.pdf"])
    await goal.close()
  }, timeout)

  it(`Recover files at sign-in (spec/identity/index.md, "Story: Sign in and stay signed in"; spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/projects/index.md, "Story: Start a project from a prompt")`, async () => {
    const { image, markdown, html } = makeSampleFiles()
    const stale = Promise.withResolvers<Response>()
    const removed = Promise.withResolvers<Response>()
    const destination = "https://provider.example/continue"
    const page = mountApp("/", {
      signedIn: false,
      socialReplies: [stale.promise, removed.promise, Promise.resolve(jsonResponse({ redirect: true, url: destination }))],
    })
    await page.shows("What do you want to build?")

    const form = document.querySelector<HTMLFormElement>("main form") ?? assert.fail("no home form")
    const dropEvent = new Event("drop", { bubbles: true, cancelable: true })
    Object.defineProperty(dropEvent, "dataTransfer", { value: { files: [image, html] } })
    act(() => {
      form.dispatchEvent(dropEvent)
    })
    await page.shows("hero.png")
    await page.shows("landing.html")
    const field = () => document.querySelector("textarea") ?? assert.fail("No prompt")
    const brief = "Private studio plans"
    const signIn = async () => {
      const link = document.querySelector<HTMLAnchorElement>('header a[href="/signin?mode=in"]') ?? assert.fail("No Sign in link")
      act(() => link.click())
      await page.lands("/signin?mode=in")
      await page.shows("Sign in with passkey")
    }
    const editDraft = async () => {
      await page.shows("Edit draft")
      assert.isEmpty(page.redirects)
      const edit = document.querySelector<HTMLAnchorElement>('[role="alert"] a[href="/"]') ?? assert.fail("No way back to the draft")
      act(() => edit.click())
      await page.lands("/")
      await page.shows("hero.png")
      assert.include(page.text(), "landing.html")
    }
    const blocked = async (provider: "GitHub" | "Google") => {
      clickButton(provider)
      await waitForUi(() => assert.isFalse(document.querySelector<HTMLButtonElement>('form button[type="submit"]')?.disabled))
      await editDraft()
      assert.isEmpty(page.server.social)
    }
    const full = vi.spyOn(window.sessionStorage, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError")
    })
    try {
      setTextarea(field(), "Unsaved studio plans")
      assert.isNotNull(document.querySelector('[role="alert"]'))
      await signIn()
      clickButton("Sign in with passkey")
      await page.shows("Passkey request cancelled")
      await blocked("Google")
      assert.strictEqual(field().value, "Unsaved studio plans")
    } finally {
      full.mockRestore()
    }
    setTextarea(field(), brief)
    const hero = () => loadHomeDraft().attachments.find(({ name }) => name === image.name) ?? assert.fail("No image")
    const reattach = async () => {
      assert.strictEqual(field().value, brief)
      const remove = document.querySelector<HTMLButtonElement>('button[aria-label="Remove hero.png"]') ?? assert.fail("No remove action")
      act(() => remove.click())
      selectFiles(document.querySelector<HTMLInputElement>('input[type="file"]') ?? assert.fail("No picker"), [image])
      await page.shows("hero.png")
      await signIn()
    }
    await draftFile(hero().id, "remove")
    await signIn()
    await blocked("GitHub")
    await reattach()

    clickButton("Google")
    await waitForUi(() => assert.lengthOf(page.server.social, 1))
    act(() => navigate("/signin?mode=in"))
    await page.lands("/signin?mode=in")
    await page.shows("Sign in with passkey")
    await act(async () => {
      stale.resolve(jsonResponse({ redirect: true, url: "https://provider.example/stale" }))
      await stale.promise
    })
    await waitForUi(() => assert.isFalse(document.querySelector<HTMLButtonElement>('form button[type="submit"]')?.disabled))
    assert.isEmpty(page.redirects)
    clickButton("GitHub")
    await waitForUi(() => assert.lengthOf(page.server.social, 2))
    await draftFile(hero().id, "remove")
    removed.resolve(jsonResponse({ redirect: true, url: "https://provider.example/missing" }))
    await page.shows("Remove and reattach hero.png")
    await editDraft()
    await reattach()
    clickButton("GitHub")
    await page.shows("Continue in GitHub")
    assert.deepStrictEqual(page.redirects, [destination])
    clickButton("Back")
    await waitForUi(() => assert.isFalse(document.querySelector<HTMLButtonElement>('form button[type="submit"]')?.disabled))
    assert.deepStrictEqual(page.server.social, ["google", "github", "github"].map((provider) => ({ provider, callbackURL: "/signin?mode=in", errorCallbackURL: "/signin?mode=in&signInFailed=provider" })))
    await page.close()

    const restored = restoreHomeDraft()
    assert.strictEqual(restored.prompt, brief)
    assert.sameMembers(restored.attachments.map(({ name }) => name), [image.name, html.name])
    const session = Promise.withResolvers<void>()
    const signingIn = mountApp("/", { sessionReady: session.promise })
    const quota = vi.spyOn(window.sessionStorage, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError")
    })
    try {
      session.resolve()
      await signingIn.shows("Open workspace")
    } finally {
      quota.mockRestore()
    }
    assert.strictEqual(field().value, brief)
    assert.include(signingIn.text(), "hero.png")
    assert.isNotNull(document.querySelector('[role="alert"]'))
    await signingIn.close()
    restoreHomeDraft()
    const signedOut = mountApp("/", { signedIn: false })
    assert.strictEqual(field().value, "")
    assert.notInclude(signedOut.text(), "hero.png")
    assert.notInclude(signedOut.text(), "landing.html")
    await signedOut.close()

    const loaded = await readBrowserFiles([markdown])
    assert.isTrue(loaded.ok)
    if (loaded.ok) {
      const originalSetItem = window.sessionStorage.setItem.bind(window.sessionStorage)
      vi.spyOn(window.sessionStorage, "setItem").mockImplementationOnce(() => {
        throw new DOMException("Quota exceeded", "QuotaExceededError")
      }).mockImplementation(originalSetItem)
      const persistedFull = saveHomeDraft({ prompt: "Yoga passes from start", attachments: loaded.attachments })
      assert.isFalse(persistedFull)
      assert.strictEqual(loadHomeDraft().attachments[0]?.name, "spec.md")
      vi.restoreAllMocks()
    }

    const startPage = mountApp("/start", { signedIn: true })
    await startPage.shows("Connect your agent")
    await startPage.shows("Yoga passes from start")
    await startPage.shows("spec.md")
    clickButton("Start in browser")
    await waitForUi(() => assert.isTrue(startPage.server.toolCalls.some((c) => c.tool === "projects_create")))
    await waitForUi(() => assert.isTrue(startPage.server.toolCalls.some((c) => c.tool === "chat_startThread")))
    const createCall = startPage.server.toolCalls.find((c) => c.tool === "projects_create")
    assert.isDefined(createCall)
    const createdId = String(createCall.input.project)
    assert.match(createdId, /^prj_[0-9A-HJKMNP-TV-Z]{26}$/)
    const startCall = startPage.server.toolCalls.find((c) => c.tool === "chat_startThread")
    assert.isDefined(startCall)
    assert.deepStrictEqual((startCall.input.attachments as ReadonlyArray<Record<string, unknown>>).map((a) => a.name), ["spec.md"])
    await startPage.lands(`/${orgId}/${createdId}/chat`)
    await startPage.shows("spec.md")
    await startPage.close()
  }, timeout)
}
