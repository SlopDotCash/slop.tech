// spec/projects/index.md, "Story: Start a project from a prompt"; spec/projects/index.md, "Story: Keep my work mine"; spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/checks/index.md, "Story: Check every change"; spec/swarm/index.md, "Story: Give a goal and let it run"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser"; spec/hosting/index.md, "Story: Keep secrets in their environment"; spec/containers/index.md, "Story: Pay only for seconds that work"; spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/keys/index.md, "Story: Redeem a key"; spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/identity/index.md, "Story: Close the organization"; spec/approvals/index.md, "Story: Step up for anything risky"
// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest"
import { initial as initialWallet } from "@vc/billing"
import { type Checkpoint, checkpointId, type IdemKey, type InstanceKey, type OrgId, ids, threadNumberOf, Transport } from "@vc/kit"
import { Layer, ManagedRuntime, Option, Stream } from "effect"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach } from "vitest"
import { waitForUi } from "./wait-for-ui.ts"
import { webRequest } from "./web-contract.ts"
import { App } from "../src/App.tsx"
import { Lists } from "../src/frames.vibe"
import { makeHttpLists } from "../src/lists.vibe"
import { navigate } from "../src/location.ts"
import type { ChatFrame } from "../src/screens/chat/chatFrames.ts"
import type { TurnstileWidgets } from "../src/shell/browser.ts"
import { acceptInvite, askOf, makeHttpSession, respondToDevice, reviewInvite, signIn, signOut, viewer } from "../src/session.vibe"
import type { AppRuntime } from "../src/shell/watches.ts"
import { connectionState, makeHttpTransport, setConnectionState } from "../src/transport.vibe"

await import("../src/Workspace.tsx")

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const mounted: Array<() => Promise<void>> = []
const currentViewer = async (runtime: AppRuntime) => Option.getOrThrow(await runtime.runPromise(Stream.runHead(viewer)))

afterEach(async () => {
  setConnectionState("connected")
  for (const unmount of mounted.splice(0)) await unmount()
})

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

const sseResponse = (chunks: ReadonlyArray<string>, keepOpen = false, subscribe?: (send: (text: string) => void, close: () => void) => void) =>
  new Response(
    new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder()
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        subscribe?.((text) => controller.enqueue(encoder.encode(text)), () => controller.close())
        if (!keepOpen) controller.close()
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  )

type Role = "Owner" | "Admin" | "Developer" | "Billing"

const chatOrg = ids.make("OrgId")
const chatProject = ids.make("ProjectId")
const chatThread = ids.make("ThreadId")
const finishedThread = ids.make("ThreadId")
const chatSha = "b".repeat(40)
const chatRef = `refs/heads/thread/${chatThread}`
const chatRun = `${chatRef}:${chatSha}`
const chatHosting = `project:${chatOrg}/${chatProject}/hosting/`
const branchChecks = `project:${chatOrg}/${chatProject}/checks/${chatRef}`
const chatChecks = `${branchChecks}:${chatSha}`
const chatPreview = `https://tenant.slop.tech/_slop/preview/${"f".repeat(64)}/${chatSha}/`
const mara = { id: "mara", name: "Mara Okafor", email: "mara@tidewater.example" }
const devon = { id: "devon", name: "Devon Brooks", email: "devon@tidewater.example" }

interface FakeServerOptions {
  readonly closed?: boolean
  readonly membership?: Readonly<Record<string, unknown>>
  readonly authResponse?: (path: string, init?: RequestInit) => Response | Promise<Response> | undefined
  readonly chatResponse?: (tool: string) => Response | undefined
  readonly chatFrame?: ChatFrame
  readonly setAside?: boolean
  readonly getAssertion?: () => Promise<Credential>
  readonly role?: Role
  readonly signedIn?: boolean
  readonly projectsResponse?: () => Response | undefined
  readonly projects?: ReadonlyArray<{ readonly id: string; readonly name: string; readonly running: number; readonly waiting: number }>
  readonly wallet?: typeof initialWallet
  readonly waitingWatch?: (attempt: number) => Response
  readonly dropFirstWatch?: boolean
  readonly malformedFirstSecrets?: boolean
  readonly stepUpTools?: ReadonlySet<string>
}

function makeFakeServer(options: FakeServerOptions = {}) {
  const role = options.role ?? "Owner"
  let isSignedIn = options.signedIn ?? true
  const toolCalls: Array<{ readonly tool: string; readonly input: unknown; readonly idem: string | null }> = []
  const exportResponses: Array<() => Response> = []
  const recoveryResponses: Array<() => Response> = []
  let projects = options.projects ?? [
    { id: "harbor", name: "Harbor Booking", running: 2, waiting: 1 },
    { id: "fieldnotes", name: "Fieldnotes", running: 0, waiting: 0 },
  ]
  const watchCounts = new Map<string, number>()
  const secretsSub = "project:tidewater/harbor/hosting/"
  const chatSub = `thread:${chatOrg}/${chatProject}/${chatThread}/chat/${chatThread}`
  let sendChat: ((text: string) => void) | undefined
  let closeChat: (() => void) | undefined
  let reconnect: Promise<void> | undefined
  const dropChat = () => {
    const gate = Promise.withResolvers<void>()
    reconnect = gate.promise
    if (!closeChat) assert.fail("Chat watch is not open")
    closeChat()
    return () => {
      reconnect = undefined
      gate.resolve()
    }
  }
  let sendSecrets: ((text: string) => void) | undefined
  const names = { productionSecrets: ["STRIPE_SECRET_KEY"], previewSecrets: [] as string[] }
  const production = { sha: "a".repeat(40), version: 1, revisionId: "release-1", status: "live", url: "https://harbor.example" }
  const publish = (sha: string) => {
    production.sha = sha
    production.version += 1
    production.revisionId = "release-" + production.version
    sendSecrets?.(`event: frame\ndata: ${JSON.stringify({ sub: secretsSub, frame: { seq: toolCalls.length, state: names } })}\n\n`)
  }
  let requested: { readonly tool: string; readonly idem: string; readonly ask: string; verified: boolean } | undefined
  const membership = { id: "m-1", organizationId: "tidewater", userId: mara.id, role: role.toLowerCase() }
  const pending = { organizationId: "tidewater", status: "pending", expiresAt: new Date(Date.now() + 5 * 86_400_000).toISOString() }
  const invitation = { ...pending, id: "inv-123", role: membership.role, email: mara.email, organizationName: "Tidewater Studio", inviterEmail: devon.email }

  const status = { phase: options.closed ? "Deleted" : "Active", suspended: false, daysDeleted: 0 }
  const scenes: Record<string, unknown> = {
    "org:tidewater/identity/mara": { ...(options.membership ?? { name: "Tidewater Studio", role }), ...status },
    "org:tidewater/identity/devon": { name: "Tidewater Studio", role: "Developer", ...status },
    "org:tidewater/keys/": { held: true, kind: "Unlimited", percent: 0, allowance: 9000, label: "Free hosting" },
    "org:tidewater/billing/": options.wallet ?? {
      spentCents: 16500,
      capCents: 20000,
      balanceCents: 4200,
      month: "December",
      includedCents: 1000,
      trialCreditCents: 125,
      refunds: { kind: "walletRefunds", refundableCents: 2800 },
      registration: { mode: "live", wallet: { ...initialWallet, made: true, balance: 4200 }, orders: [] },
      lines: [
        { line: "Machines", providerCents: 900, markupCents: 180 },
        { line: "Hosting", providerCents: 12850, markupCents: 2570 },
      ],
      projectCaps: [
        { id: "harbor", name: "Harbor Booking", spentCents: 1200, capCents: 5000 },
      ],
      invoices: [
        { kind: "planInvoice", id: "in_november", periodStart: Date.UTC(2026, 10, 1), periodEnd: Date.UTC(2026, 11, 1),
          totalCents: 3800, refundedCents: 0, creditHundredths: 5700, status: "paid" },
      ],
    },
    "org:tidewater/identity/": status,
    [`org:${chatOrg}/identity/mara`]: { name: "Tidewater Studio", role, ...status },
    [`org:${chatOrg}/billing/`]: { made: true, spent: 0, cap: 20000, balance: 4200 },
    [`project:${chatOrg}/${chatProject}/projects/${chatProject}`]: { phase: "Active", name: "Harbor Booking" },
    [chatHosting]: { pushed: 1, production: 0, paused: false, stopped: false },
    [chatChecks]: { trigger: "Push", position: 10, result: "Passed" },
    [chatSub]: options.chatFrame ?? {
      autoMerge: false,
      goal: { id: "g1", title: "Ship berth deposits", done: 2, total: 3, running: true },
      threads: [
        {
          id: chatThread,
          title: "Deposit refund flow",
          setAside: options.setAside ?? false,
          state: "review",
          harness: "Claude Code",
          where: "MacBook Air",
          conflict: true,
          asleepDevice: "MacBook Air",
          checksPassed: true,
          diffFilename: "src/deposits.ts",
          diff: "@@ -1,2 +1,3 @@\n export const minDays = 2\n-export const refundPct = 50\n+export const refundPct = 80\n+export const graceHours = 24",
          buildState: { phase: "checking", currentStep: "Checking the commit", runKey: chatRun, sha: chatSha, steps: [] },
          messages: [
            { id: "m1", from: "user", text: "Add 24-hour refund grace period", mode: "build" },
            { id: "m2", from: "agent", text: "Updated deposit policy and tests." },
          ],
        },
        { id: "t2", title: "Daily harbormaster report", state: "review", messages: [] },
        { id: "t3", title: "Mobile check-in", state: "working", messages: [] },
        { id: "t4", title: "Approve Stripe webhook", state: "waiting", messages: [] },
        { id: finishedThread, title: "Initial scaffold", state: "done", messages: [] },
      ],
    },
    [secretsSub]: names,
    "project:tidewater/harbor/projects/harbor": {
      phase: "Active", name: "Harbor Booking", provisioned: 4, mirrored: false,
      cloneUrl: "https://slop.example/tidewater/harbor.git",
      githubRepo: "tidewater/harbor",
      cacheHitPercent: 94,
      containers: [
        { id: "harbor-1", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "ready", rateCentsPerHour: 5 },
        { id: "harbor-2", role: "Warm spare", size: "4 vCPU, 8 GB", state: "ready", rateCentsPerHour: 5 },
        { id: "harbor-3", role: "Older thread", size: "4 vCPU, 8 GB", state: "hibernated", rateCentsPerHour: 5 },
      ],
      sweeps: [{ id: "sw1", what: "Slept idle container harbor-0", savedCents: 420, minutesAgo: 120 }],
    },
  }

  const handleFetch = (input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]): Response | Promise<Response> => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
    const url = new URL(rawUrl, "https://slop.example")
    const path = url.pathname
    const auth = path.startsWith("/auth/") ? options.authResponse?.(path, init) : undefined
    if (auth) return auth

    if (path === "/auth/get-session") {
      if (!isSignedIn) return jsonResponse(null)
      return jsonResponse({ user: { ...mara, staff: true } })
    }
    if (path === "/auth/organization/list") {
      if (!isSignedIn) return jsonResponse([], 401)
      return jsonResponse([{ slug: "tidewater", name: "Tidewater Studio" }])
    }
    if (path === "/auth/human-check") return jsonResponse({ siteKey: null })
    if (path === "/auth/sign-in/magic-link") {
      return jsonResponse({ ok: true })
    }
    if (path === "/auth/sign-in/social") {
      return jsonResponse({ redirect: true, url: "https://github.com/login/oauth/authorize?state=abc" })
    }
    if (path === "/auth/passkey/list-user-passkeys") return jsonResponse([{ id: "pk-1" }])
    if (path === "/auth/passkey/generate-authenticate-options") {
      return jsonResponse({ challenge: "dGVzdC1jaGFsbGVuZ2U", rpId: "slop.example", allowCredentials: [{ id: "Y3JlZC0x" }] })
    }
    if (path === "/auth/passkey/verify-authentication") {
      const headers = new Headers(init?.headers)
      if (requested && headers.get("x-vibecloud-ask") === requested.ask && headers.get("x-slop-person") === mara.id) {
        requested.verified = true
        return jsonResponse({ user: mara })
      }
      isSignedIn = true
      return jsonResponse({ verified: true })
    }
    if (path === "/auth/sign-out") {
      isSignedIn = false
      return jsonResponse({ success: true })
    }
    if (path === "/auth/device") {
      const code = url.searchParams.get("user_code")
      if (code !== "HBRK4472") return jsonResponse({ error: "invalid_request" }, 400)
      const grant = isSignedIn ? { client_id: "cli", scope: "openid mcp", resource: `${url.origin}/mcp` } : {}
      return jsonResponse({ user_code: code, status: "pending", ...grant })
    }
    if (path === "/auth/oauth2/public-client" && isSignedIn && url.searchParams.get("client_id") === "cli") {
      return jsonResponse({ client_id: "cli" })
    }
    if (path === "/auth/organization/list-members" && url.searchParams.get("organizationId") === "tidewater") {
      const members = [
        { ...membership, user: mara },
        { id: "m-2", organizationId: "tidewater", userId: devon.id, role: role === "Owner" ? "developer" : "owner", user: devon },
      ]
      return jsonResponse({ members, total: members.length })
    }
    if (path === "/auth/organization/list-invitations" && url.searchParams.get("organizationId") === "tidewater") {
      if (role !== "Owner" && role !== "Admin") return jsonResponse({}, 403)
      return jsonResponse([
        { ...pending, id: "invite-sam", email: "sam@tidewater.example", role: "billing" },
        { ...pending, id: "expired", email: "expired@tidewater.example", role: "developer", expiresAt: new Date(0).toISOString() },
        { ...pending, id: "canceled", email: "canceled@tidewater.example", role: "developer", status: "canceled" },
      ])
    }
    if (path === "/auth/organization/get-invitation") {
      return url.searchParams.get("id") === invitation.id ? jsonResponse(invitation) : jsonResponse({}, 403)
    }
    if (path === "/auth/organization/accept-invitation") {
      return jsonResponse({ invitation: { ...invitation, status: "accepted" }, member: membership })
    }

    if (path === "/api/v1/git/history") {
      const request: unknown = JSON.parse(typeof init?.body === "string" ? init.body : "{}")
      if (request && typeof request === "object" && "kind" in request && request.kind === "compare") {
        return jsonResponse({ kind: "compare", tree: "c".repeat(40), diff: "-later", stats: "1 deletion", truncated: false })
      }
      return jsonResponse({ kind: "history", head: "a".repeat(40), branch: "main", branches: ["main"], commits: [
        { sha: "b".repeat(40), author: "Aria", date: "2026-01-01", message: "Before the edit" },
      ] })
    }
    if (path.startsWith("/api/v1/tools/")) {
      const tool = decodeURIComponent(path.slice("/api/v1/tools/".length))
      const bodyText = typeof init?.body === "string" ? init.body : "{}"
      const parsed: unknown = JSON.parse(bodyText)
      const headers = new Headers(init?.headers)
      if (!webRequest(init?.method, tool, parsed)) return jsonResponse({}, 400)
      toolCalls.push({ tool, input: parsed, idem: headers.get("idempotency-key") })
      if (tool === "chat_startThread") {
        const next = recoveryResponses.shift()
        if (next) return next()
      }
      if (tool === "chat_setAutoMerge" && options.chatFrame) {
        if (headers.get("x-slop-person") !== mara.id) return jsonResponse({}, 403)
        const state = { ...options.chatFrame, autoMerge: false }
        scenes[chatSub] = state
        const seq = (watchCounts.get(chatSub) ?? 0) + 1
        sendChat?.(`event: frame\ndata: ${JSON.stringify({ sub: chatSub, frame: { seq, state } })}\n\n`)
        return jsonResponse({ kind: "done", seq, value: { state } })
      }
      if (tool.startsWith("handoff_") || tool === "chat_applyCheckpoint" || tool === "swarm_stopGoal") {
        if (tool !== "handoff_handOff" && headers.get("x-slop-person") !== mara.id) return jsonResponse({}, 403)
        const reply = options.chatResponse?.(tool)
        if (reply) return reply
      }
      if (options.stepUpTools?.has(tool)) {
        return jsonResponse({ kind: "refused", why: { kind: "NeedsBrowser", url: "/approve/ask-1" } }, 403)
      }
      if (["hosting_setProductionSecret", "hosting_setPreviewSecret", "hosting_removeSecret"].includes(tool)) {
        const idem = headers.get("idempotency-key")
        if (!idem || !parsed || typeof parsed !== "object" || !("name" in parsed) || typeof parsed.name !== "string") return jsonResponse({}, 400)
        if (!headers.has("x-vibecloud-ask")) {
          const ask = ids.make("AskId")
          requested = { tool, idem, ask, verified: false }
          const url = `/approve/${ask}?${new URLSearchParams({ cell: "project:tidewater/harbor" }).toString()}`
          return jsonResponse({ kind: "refused", why: { kind: "NeedsBrowser", url } }, 403)
        }
        if (!requested?.verified || requested.tool !== tool || requested.idem !== idem || requested.ask !== headers.get("x-vibecloud-ask")) return jsonResponse({}, 403)
        requested = undefined
        const { name } = parsed
        const seq = toolCalls.length
        if (name === "OTHER_ENV") return jsonResponse({ kind: "done", seq, value: { name, environment: "production", declared: true } })
        if (tool === "hosting_setProductionSecret") names.productionSecrets.push(name)
        if (tool === "hosting_setPreviewSecret") names.previewSecrets.push(name)
        if (tool === "hosting_removeSecret") names.previewSecrets = names.previewSecrets.filter((entry) => entry !== name)
        const value = tool === "hosting_removeSecret" ? { name, place: "InPreview", removed: true }
          : { name, environment: tool === "hosting_setProductionSecret" ? "production" : "preview", declared: true }
        sendSecrets?.(`event: frame\ndata: ${JSON.stringify({ sub: secretsSub, frame: { seq, state: names } })}\n\n`)
        return jsonResponse({ kind: "done", seq, value })
      }
      if (tool === "hosting_readHosting") {
        return jsonResponse({ kind: "done", seq: toolCalls.length, value: { release: { production } } })
      }
      if (tool === "projects_exportProject") {
        const next = exportResponses.shift()
        if (next) return next()
        const sha = parsed && typeof parsed === "object" && "selected" in parsed ? parsed.selected : production.sha
        const value = { sha, digest: "b".repeat(64), size: 2048, expires: Date.now() + 600_000, filename: "harbor-export.tar.gz", href: "/api/v1/git/archive?grant=one" }
        return jsonResponse({ kind: "done", seq: toolCalls.length, value })
      }
      if (tool === "projects_create" && typeof parsed === "object" && parsed !== null && "project" in parsed && "name" in parsed && "origin" in parsed) {
        const record = parsed as Record<string, unknown>
        const created = { id: String(record.project), name: String(record.name), running: 1, waiting: 0 }
        if (!projects.some((item) => item.id === created.id)) projects = [created, ...projects]
      }
      return jsonResponse({ kind: "done", value: { ok: true }, seq: toolCalls.length })
    }

    if (path === "/api/v1/lists/activity") {
      if (role === "Admin") return jsonResponse({ error: "unavailable" }, 404)
      return jsonResponse({ kind: "activity", org: "tidewater", items: [
        { org_id: "tidewater", project_id: "harbor", event_id: "a1", event_kind: "approvals_approve", actor: "mara", summary: "Deployed v12 of Harbor Booking", occurred_at: Date.now() },
      ] })
    }
    if (path === "/api/v1/lists/projects") {
      if (!isSignedIn) return jsonResponse({ error: "forbidden" }, 403)
      return options.projectsResponse?.() ?? jsonResponse({ seq: 1, state: { projects } })
    }
    if (path === "/api/v1/lists/deleted") {
      if (!isSignedIn || (role !== "Owner" && role !== "Admin")) return jsonResponse({ error: "forbidden" }, 403)
      return jsonResponse({ kind: "deleted", org: url.searchParams.get("org"), items: [{ id: ids.make("ProjectId"), name: "Old Landing", daysLeft: 18 }], limit: 50, offset: 0 })
    }
    if (path === "/api/v1/lists/waiting") {
      if (!isSignedIn) return jsonResponse({ error: "forbidden" }, 403)
      const project = projects.find((item) => item.waiting > 0)
      return jsonResponse({
        kind: "waiting", org: url.searchParams.get("org"), person: url.searchParams.get("person"),
        items: role === "Billing" || !project ? [] : [{ id: chatThread, title: "Approve deposit policy", project: project.id, minutesAgo: 12 }],
      })
    }
    if (path === "/api/v1/lists/running") {
      return jsonResponse({ seq: 1, state: { running: [] } })
    }
    if (path === "/api/v1/lists/sections") {
      return jsonResponse({ seq: 1, state: { sections: [] } })
    }

    if (path === "/api/v1/watch") {
      const sub = url.searchParams.get("sub") ?? ""
      if (sub === chatSub && reconnect) return reconnect.then(() => handleFetch(input, init))
      const count = (watchCounts.get(sub) ?? 0) + 1
      watchCounts.set(sub, count)
      if (!isSignedIn) return jsonResponse({ error: "unauthorized" }, 401)
      if (options.waitingWatch && sub === `list:${chatOrg}:waiting`) return options.waitingWatch(count)
      if (options.dropFirstWatch && count === 1) {
        return sseResponse([], false)
      }
      if (sub === `list:${chatOrg}:waiting` || (sub === `list:${chatOrg}:projects` && role !== "Billing")) return sseResponse([], true)
      if (sub === `list:${chatOrg}:deleted` && (role === "Owner" || role === "Admin")) return sseResponse([], true)
      if (options.malformedFirstSecrets && sub === secretsSub && count === 1) {
        return sseResponse([`event: frame\ndata: ${JSON.stringify({ sub, frame: { seq: count, state: {} } })}\n\n`], true)
      }
      const key = sub === branchChecks ? chatChecks : sub
      if (Object.hasOwn(scenes, key)) {
        const rows = sub === chatHosting ? [{
          kind: "hosting_detail",
          previews: [{ thread: threadNumberOf(chatThread), threadId: chatThread, sha: chatSha, previewUrl: chatPreview, state: "Live" }],
        }] : key === chatChecks ? [{
          kind: "checks_detail", thread: chatThread, sha: chatSha, runKey: chatRun, checkLog: "pnpm check: all green",
          stages: ["Restore", "Generate", "Model", "Simulate", "Replay", "Types", "Proofs", "Tests", "Exploration", "Preview"].map((name) => ({ name, status: "ok" })),
        }] : undefined
        const frame = { seq: count, state: scenes[key], rows }
        return sseResponse([`event: frame\ndata: ${JSON.stringify({ sub, frame })}\n\n`], true, (send, close) => {
          if (sub === secretsSub) sendSecrets = send
          if (sub === chatSub) {
            sendChat = send
            closeChat = close
          }
        })
      }
      return sseResponse([`event: forbidden\ndata: ${JSON.stringify({ sub })}\n\n`], false)
    }

    return jsonResponse({ error: "not found" }, 404)
  }

  const fetcher: typeof globalThis.fetch = (input, init) => Promise.resolve(handleFetch(input, init))

  return { fetcher, toolCalls, watchCounts, exportResponses, recoveryResponses, publish, dropChat }
}

const mountApp = (to: string, options: FakeServerOptions = {}) => {
  const server = makeFakeServer(options)
  const stepUps: Array<string> = []
  const layer = Layer.mergeAll(
    makeHttpSession({ baseUrl: "https://slop.example", fetch: server.fetcher, getAssertion: options.getAssertion }),
    makeHttpTransport({
      baseUrl: "https://slop.example",
      fetch: server.fetcher,
      initialBackoffMs: 10,
      maxBackoffMs: 20,
      onStepUp: (url) => stepUps.push(url),
    }),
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
  return { server, stepUps, runtime, text, shows, close }
}

const setInputValue = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  act(() => {
    Reflect.set(proto, "value", value, el)
    el.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

const clickByText = (label: string, tag: "button" | "a" = "button") => {
  const el = [...document.querySelectorAll<HTMLElement>(tag)].find((node) => node.textContent?.trim() === label)
  if (!el) assert.fail(`no ${tag} with text "${label}"`)
  act(() => el.click())
}

it(`Real Transport, Lists, and Better Auth Session handle HTTP tools, step-up redirects, SSE reconnect, passkey, OAuth, magic link, and invite acceptance (spec/identity/index.md, "Story: Sign in and stay signed in"; spec/approvals/index.md, "Story: Step up for anything risky")`, async () => {
  let organizationReads = 0
  let sessionReads = 0
  let accountChanged = false
  let invitationAccepted = false
  const deviceDecisions: Array<string | null> = []
  let unavailable = true
  const server = makeFakeServer({
    signedIn: false,
    dropFirstWatch: true,
    stepUpTools: new Set(["billing_refund"]),
    authResponse(path, init) {
      if (path === "/auth/get-session") sessionReads++
      if (path === "/auth/sign-in/social" && unavailable) return jsonResponse({ redirect: true, url: "http://provider.example/unavailable" })
      if (accountChanged && path === "/auth/get-session") return jsonResponse({ user: { id: "devon", email: "devon@tidewater.example" } })
      if (accountChanged && path === "/auth/organization/get-invitation") return jsonResponse({ code: "ACCOUNT_CHANGED" }, 403)
      if (path === "/auth/organization/accept-invitation") invitationAccepted = true
      if (path === "/auth/device/approve" || path === "/auth/device/deny") {
        const person = new Headers(init?.headers).get("x-slop-person")
        deviceDecisions.push(person)
        if (path === "/auth/device/deny") {
          accountChanged = true
          return person === mara.id ? jsonResponse({ code: "ACCOUNT_CHANGED" }, 403) : jsonResponse({ success: true })
        }
        return jsonResponse({ success: false })
      }
      if (path !== "/auth/organization/list") return undefined
      organizationReads++
      return invitationAccepted ? undefined : jsonResponse([])
    },
  })
  const redirects: Array<string> = []
  const stepUps: Array<string> = []

  const sessionLayer = makeHttpSession({
    baseUrl: "https://slop.example",
    fetch: server.fetcher,
    redirect: (url) => redirects.push(url),
    getAssertion: () => Promise.resolve({
      id: "cred-1",
      rawId: new Uint8Array([1, 2, 3]).buffer,
      type: "public-key",
      response: {
        authenticatorData: new Uint8Array([4, 5]).buffer,
        clientDataJSON: new Uint8Array([6, 7]).buffer,
        signature: new Uint8Array([8, 9]).buffer,
        userHandle: null,
      },
    } as unknown as PublicKeyCredential),
  })
  const transportLayer = makeHttpTransport({
    baseUrl: "https://slop.example",
    fetch: server.fetcher,
    initialBackoffMs: 10,
    maxBackoffMs: 20,
    onStepUp: (url) => stepUps.push(url),
  })
  const listsLayer = makeHttpLists({ baseUrl: "https://slop.example", fetch: server.fetcher })
  const rt = ManagedRuntime.make(Layer.mergeAll(sessionLayer, transportLayer, listsLayer))
  assert.isUndefined(await currentViewer(rt))
  assert.strictEqual(organizationReads, 0)

  const linkEntry = await rt.runPromise(signIn({ kind: "email", email: "mara@tidewater.example" }, "in"))
  assert.deepStrictEqual(linkEntry, { kind: "linkSent", email: "mara@tidewater.example" })

  const refused = await rt.runPromiseExit(signIn({ kind: "provider", provider: "GitHub" }, "in"))
  assert.strictEqual(refused._tag, "Failure")
  assert.isEmpty(redirects)
  unavailable = false
  assert.strictEqual(sessionReads, 1)
  const before = sessionReads
  const handoff = await rt.runPromise(signIn({ kind: "provider", provider: "GitHub" }, "in"))
  assert.deepStrictEqual(handoff, { kind: "redirecting", provider: "GitHub" })
  assert.strictEqual(sessionReads, before)
  assert.isUndefined(await currentViewer(rt))
  assert.strictEqual(organizationReads, 0)
  assert.strictEqual(redirects[0], "https://github.com/login/oauth/authorize?state=abc")

  const deviceAsk = await rt.runPromise(askOf("HBRK4472"))
  assert.deepStrictEqual(deviceAsk, { kind: "signIn" })

  const passkeyEntry = await rt.runPromise(signIn({ kind: "passkey" }, "in"))
  assert.strictEqual(passkeyEntry.kind, "signedIn")
  assert.strictEqual(organizationReads, 1)
  assert.deepStrictEqual((await currentViewer(rt))?.orgs, [])
  const request = await rt.runPromise(askOf("HBRK4472"))
  if (request.kind !== "review") assert.fail("The signed-in account could not review its device code")
  accountChanged = true
  assert.strictEqual((await rt.runPromiseExit(respondToDevice(request, "approve")))._tag, "Failure")
  assert.isEmpty(deviceDecisions)
  assert.strictEqual((await currentViewer(rt))?.id, "devon")
  accountChanged = false
  await rt.runPromise(signIn({ kind: "passkey" }, "in"))
  assert.strictEqual((await rt.runPromiseExit(respondToDevice(request, "approve")))._tag, "Failure")
  assert.deepStrictEqual(deviceDecisions, [mara.id])
  assert.strictEqual((await rt.runPromiseExit(respondToDevice(request, "deny")))._tag, "Failure")
  assert.deepStrictEqual(deviceDecisions, [mara.id, mara.id])
  assert.strictEqual((await currentViewer(rt))?.id, "devon")
  accountChanged = false
  await rt.runPromise(signIn({ kind: "passkey" }, "in"))
  assert.deepStrictEqual((await currentViewer(rt))?.orgs, [])

  const review = await rt.runPromise(reviewInvite("inv-123"))
  const inviteResult = await rt.runPromise(acceptInvite(review))
  assert.strictEqual(inviteResult.orgId, "tidewater")
  assert.strictEqual((await currentViewer(rt))?.orgs[0]?.id, "tidewater")

  const stepUpReply = await rt.runPromise(Transport.use((t) => t.tool("billing_refund", { org: inviteResult.orgId, amount: 1000 }, "idem-1" as IdemKey)))
  assert.strictEqual(stepUpReply.kind, "refused")
  assert.deepStrictEqual(stepUps, ["/approve/ask-1"])

  const frame = await rt.runPromise(
    Transport.use((t) =>
      Stream.runHead(Stream.take(t.watch({ kind: "org", org: "tidewater" as OrgId }, "identity", "mara" as InstanceKey), 1)),
    ),
  )
  assert.strictEqual(frame._tag, "Some")
  assert.strictEqual(connectionState(), "connected")

  const listFrame = await rt.runPromise(
    Lists.use((l) => Stream.runHead(Stream.take(l.watch({ kind: "projects", org: "tidewater" as OrgId }), 1))),
  )
  assert.strictEqual(listFrame._tag, "Some")

  accountChanged = true
  assert.strictEqual((await rt.runPromiseExit(reviewInvite("inv-123")))._tag, "Failure")
  assert.strictEqual((await currentViewer(rt))?.id, "devon")
  await rt.runPromise(signOut())
  assert.isUndefined(await currentViewer(rt))
  await rt.dispose()

  // spec/chat/index.md, "Story: Decide what waits on me"
  const project = { id: chatProject, name: "Harbor Booking", running: 0, waiting: 1 }
  const inbox = mountApp("/tidewater", {
    authResponse: (path) => path === "/auth/organization/list" ? jsonResponse([{ id: chatOrg, slug: "tidewater", name: "Tidewater Studio" }]) : undefined,
    projects: [project],
    waitingWatch(attempt) {
      if (attempt === 1) return sseResponse([])
      if (attempt === 2) return jsonResponse({}, 503)
      project.waiting = 0
      return sseResponse([], true)
    },
  })
  await inbox.shows("Approve deposit policy")
  await waitForUi(() => assert.strictEqual(inbox.server.watchCounts.get(`list:${chatOrg}:waiting`), 3), { timeout: 5000 })
  await waitForUi(() => assert.notInclude(inbox.text(), "Approve deposit policy"))
  await inbox.close()
})

it(`Start signing up while the session loads, retry a failed check and resume from an email link (spec/identity/index.md, "Story: Sign in and stay signed in")`, async () => {
  const session = Promise.withResolvers<Response>()
  const provider = Promise.withResolvers<Response>()
  const link = Promise.withResolvers<Response>()
  let signingIn = false
  let firstCheck = true
  const submissions: string[] = []
  const proofs: Array<string | null> = []
  const siteKey = "1x00000000000000000000AA"
  const page = mountApp("/signin?mode=in", {
    signedIn: false,
    authResponse(path, init) {
      if (path === "/auth/get-session") {
        if (signingIn) return jsonResponse({ user: mara })
        if (!firstCheck) return jsonResponse(null)
        firstCheck = false
        return session.promise
      }
      if (path === "/auth/organization/list") return jsonResponse([])
      if (path === "/auth/human-check") return jsonResponse({ siteKey })
      if (!path.startsWith("/auth/sign-in/")) return undefined
      if (path === "/auth/sign-in/magic-link") proofs.push(new Headers(init?.headers).get("cf-turnstile-response"))
      submissions.push(path)
      return path.endsWith("/social") ? provider.promise : link.promise
    },
  })
  await page.shows("Sign up")
  clickByText("Sign up", "a")
  assert.strictEqual(window.location.search, "?mode=join")
  const email = document.querySelector<HTMLInputElement>('input[type="email"]') ?? assert.fail("no email field")
  setInputValue(email, mara.email)
  clickByText("Email me a link")
  assert.isEmpty(submissions)
  session.resolve(jsonResponse(null, 503))
  await page.shows("Try again")
  clickByText("Try again")
  await waitForUi(() => assert.isFalse(document.querySelector<HTMLButtonElement>('form button[type="submit"]')?.disabled))
  assert.isTrue(email.isConnected)
  assert.strictEqual(email.value, mara.email)
  const github = [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "GitHub") ?? assert.fail("no GitHub sign-in")
  act(() => github.click())
  await waitForUi(() => assert.deepStrictEqual(submissions, ["/auth/sign-in/social"]))
  assert.strictEqual(document.querySelector('button[aria-busy="true"]'), github)
  clickByText("Google")
  clickByText("Email me a link")
  provider.resolve(jsonResponse(null, 502))
  await waitForUi(() => assert.isFalse(email.disabled))
  const attempts: string[] = []
  const removed: string[] = []
  const cloudflare: TurnstileWidgets = {
    render(container, params) {
      assert.isTrue(container.isConnected)
      attempts.push(params.sitekey)
      if (attempts.length === 1) params["error-callback"]()
      else params.callback("XXXX.DUMMY.TOKEN.XXXX")
      return String(attempts.length)
    },
    remove(id) { removed.push(id) },
  }
  Reflect.set(window, "turnstile", cloudflare)
  try {
    clickByText("Email me a link")
    await page.shows("Verification did not finish")
    assert.strictEqual(email.value, mara.email)
    assert.deepStrictEqual(submissions, ["/auth/sign-in/social"])
    assert.deepStrictEqual(removed, ["1"])
    clickByText("Email me a link")
    await waitForUi(() => assert.deepStrictEqual(submissions, ["/auth/sign-in/social", "/auth/sign-in/magic-link"]))
    assert.deepStrictEqual(attempts, [siteKey, siteKey])
    assert.deepStrictEqual(removed, ["1", "2"])
    assert.deepStrictEqual(proofs, ["XXXX.DUMMY.TOKEN.XXXX"])
    assert.isTrue(email.disabled)
    link.resolve(jsonResponse({ ok: true }))
    await page.shows("Check your email")
  } finally {
    Reflect.deleteProperty(window, "turnstile")
  }
  signingIn = true
  clickByText("Continue")
  await waitForUi(() => assert.strictEqual(window.location.pathname, "/start"))
  assert.strictEqual((await currentViewer(page.runtime))?.id, mara.id)
})

it(`Recover the requested account page after session and organization failures and keep it open until sign-out succeeds (spec/identity/index.md, "Story: Sign in and stay signed in")`, async () => {
  const sessionFailures = [jsonResponse(null, 503), jsonResponse({ user: {} })]
  const organizationFailures = [jsonResponse([], 503), jsonResponse([{ name: "Invalid organization" }])]
  const signOutFailures = [jsonResponse({ success: true }, 503), jsonResponse({ success: false })]
  const failureCount = sessionFailures.length + organizationFailures.length
  const failedSignOuts = signOutFailures.length
  const destination = "/account/closed?org=tidewater"
  const page = await act(() => Promise.resolve(mountApp(destination, {
    authResponse(path) {
      if (path === "/auth/get-session") return sessionFailures.shift()
      if (path === "/auth/organization/list") return organizationFailures.shift()
      if (path === "/auth/sign-out") return signOutFailures.shift()
      return undefined
    },
  })))
  for (let retry = 0; retry < failureCount; retry++) {
    await page.shows("Try again")
    assert.strictEqual(window.location.pathname + window.location.search, destination)
    await act(() => Promise.resolve(clickByText("Try again")))
  }
  assert.strictEqual((await currentViewer(page.runtime))?.orgs[0]?.id, "tidewater")
  for (let retry = 0; retry < failedSignOuts; retry++) {
    await act(() => Promise.resolve(clickByText("Sign out")))
    assert.strictEqual(window.location.pathname + window.location.search, destination)
    assert.strictEqual((await currentViewer(page.runtime))?.id, "mara")
  }
  await act(() => Promise.resolve(clickByText("Sign out")))
  assert.strictEqual(window.location.pathname, "/signin")
  assert.isUndefined(await currentViewer(page.runtime))
})

it(`Projects screen renders grid, waiting-on-you list, prompt creation, deleted restore, and missing-resource toast, and the first workspace tour (spec/identity/index.md, "Story: Sign in and stay signed in"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Decide what waits on me")`, async () => {
  let projectList: "offline" | "empty" | "ready" | "malformed" | "forbidden" = "offline"
  let failedReads = 0
  const page = mountApp("/tidewater?missing=project", {
    authResponse: (path) => path === "/auth/organization/list" ? jsonResponse([{ id: chatOrg, slug: "tidewater", name: "Tidewater Studio" }]) : undefined,
    projectsResponse() {
      if (projectList === "forbidden") return jsonResponse({}, 403)
      if (projectList === "malformed") {
        projectList = "empty"
        return jsonResponse({ seq: 2, state: { projects: null } })
      }
      if (projectList === "empty") return jsonResponse({ seq: 1, state: { projects: [] } })
      if (projectList === "ready") return undefined
      failedReads += 1
      return jsonResponse({}, 503)
    },
  })
  await page.shows("Try again")
  assert.notInclude(page.text(), "Start your first project")
  projectList = "empty"
  clickByText("Try again")
  await page.shows("Start your first project")
  const firstStart = document.querySelector('section[aria-label="Start a project"]') ?? assert.fail("missing starter")
  assert.strictEqual(firstStart.querySelector("h2")?.textContent, "Start your first project")
  assert.lengthOf(firstStart.querySelectorAll(`form[data-story='spec/projects/index.md, "Story: Start a project from a prompt"'][data-quint="create"]`), 1)
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Start your first project"))
  projectList = "ready"
  act(() => { window.dispatchEvent(new Event("online")) })
  await page.shows("Harbor Booking")
  await page.shows("Approve deposit policy")
  await page.shows("That project was deleted or is no longer available.")
  await page.shows("Deleted (1)")

  act(() => setConnectionState("reconnecting"))
  await page.shows("Reconnecting")
  act(() => setConnectionState("connected"))

  clickByText("Start with a name")
  const projectName = () => document.querySelector<HTMLInputElement>("#project-name")
  setInputValue(await waitForUi(() => projectName() ?? assert.fail("no project name")), "Harbor Weather")
  projectList = "malformed"
  act(() => { window.dispatchEvent(new Event("online")) })
  await page.shows("Start your first project")
  assert.strictEqual(projectName()?.value, "Harbor Weather")
  projectList = "forbidden"
  act(() => { window.dispatchEvent(new Event("online")) })
  await page.shows("Try again")
  assert.isNull(projectName())
  projectList = "ready"
  clickByText("Try again")
  await page.shows("Harbor Booking")

  const promptInput = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no prompt input")
  clickByText("Start")
  assert.strictEqual(document.activeElement, promptInput)
  const projectBrief = "Dockside Weather\nShow wind and tide times."
  setInputValue(promptInput, projectBrief)
  const search = document.querySelector<HTMLInputElement>('input[aria-label="Find a project by name"]') ?? assert.fail("no project search")
  const grid = () => document.querySelector('[aria-label="Project list"]')?.textContent ?? ""
  setInputValue(search, "  FiELd  ")
  assert.include(grid(), "Fieldnotes")
  assert.notInclude(grid(), "Harbor Booking")
  setInputValue(search, "nothing matches")
  await page.shows("No projects match this name.")
  assert.include(page.text(), "Approve deposit policy")
  assert.include(page.text(), "Deleted (1)")
  assert.strictEqual(promptInput.value, projectBrief)
  clickByText("Clear")
  assert.include(grid(), "Harbor Booking")
  assert.include(grid(), "Fieldnotes")
  assert.strictEqual(document.activeElement, search)
  const drop = new Event("drop", { bubbles: true, cancelable: true })
  Object.defineProperty(drop, "dataTransfer", { value: { files: [new File(["High tide at noon"], "tide.txt", { type: "text/plain" })] } })
  act(() => { promptInput.dispatchEvent(drop) })
  await page.shows("tide.txt")
  const remove = document.querySelector<HTMLButtonElement>('button[aria-label="Remove tide.txt"]') ?? assert.fail("missing file removal")
  act(() => remove.click())
  assert.notInclude(page.text(), "tide.txt")
  act(() => { promptInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true, bubbles: true })) })
  act(() => { promptInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true })) })
  assert.isFalse(page.server.toolCalls.some((call) => call.tool === "projects_create"))
  projectList = "offline"
  failedReads = 0
  act(() => { window.dispatchEvent(new Event("online")) })
  await waitForUi(() => assert.isAtLeast(failedReads, 3), { timeout: 3000 })
  assert.include(page.text(), "Harbor Booking")
  assert.isTrue(promptInput.isConnected)
  assert.strictEqual(promptInput.value, projectBrief)
  projectList = "ready"
  clickByText("Start")
  await waitForUi(() => assert.deepInclude(page.server.toolCalls.find((c) => c.tool === "projects_create")?.input, { org: chatOrg, prompt: projectBrief }))
  await waitForUi(() => assert.deepInclude(page.server.toolCalls.find((c) => c.tool === "chat_startThread")?.input, { prompt: projectBrief, attachments: [] }))
  await page.close()

  let workspaceTourPending = true
  let tourOffline = true
  const account = {
    authResponse(path: string, init?: RequestInit) {
      if (path === "/auth/get-session") return jsonResponse({ user: { ...mara, workspaceTourPending } })
      if (path === "/auth/organization/list") return jsonResponse([{ id: chatOrg, slug: "tidewater", name: "Tidewater Studio" }])
      if (path !== "/auth/update-user") return undefined
      if (tourOffline) return jsonResponse({}, 503)
      workspaceTourPending = new Headers(init?.headers).get("x-slop-person") !== "mara" || init?.body !== JSON.stringify({ workspaceTourPending: false })
      return jsonResponse({ status: true })
    },
  }
  const firstVisit = mountApp("/", account)
  await firstVisit.shows("Your workspace")
  assert.exists(document.querySelector('button[aria-label="Skip tour"]'))
  const stages = document.querySelectorAll('[aria-label="Project stages"] li strong')
  assert.deepStrictEqual([...stages].map((stage) => stage.textContent), ["Chat", "Plan", "Design", "Build", "Publish"])
  const more = document.querySelector<HTMLDetailsElement>('[role="dialog"] details') ?? assert.fail("missing optional workspace help")
  assert.isFalse(more.open)
  const help = more.querySelector("summary") ?? assert.fail("missing optional help toggle")
  act(() => help.click())
  assert.isTrue(more.open)
  assert.include(more.textContent, "Connect computer")
  assert.include(more.textContent, "Version History")
  act(() => help.click())
  assert.isFalse(more.open)
  clickByText("Done")
  await firstVisit.shows("Retry saving")
  const firstBrief = document.querySelector<HTMLTextAreaElement>("#app-brief") ?? assert.fail("no home prompt")
  act(() => firstBrief.focus())
  assert.include(firstVisit.text(), "Retry saving")
  assert.isTrue(workspaceTourPending)
  tourOffline = false
  clickByText("Retry saving")
  await waitForUi(() => assert.isFalse(workspaceTourPending))
  assert.strictEqual(firstVisit.server.watchCounts.size, 0)
  await firstVisit.close()

  const session = Promise.withResolvers<void>()
  const authReads: string[] = []
  const signedInHome = mountApp("/", {
    authResponse(path) {
      authReads.push(path)
      if (path === "/auth/organization/list" && authReads.filter((call) => call === "/auth/get-session").length === 1) {
        return jsonResponse({ code: "ACCOUNT_CHANGED" }, 403)
      }
      return path === "/auth/get-session" ? session.promise.then(() => jsonResponse({ user: mara })) : undefined
    },
  })
  await waitForUi(() => assert.include(authReads, "/auth/get-session"))
  await signedInHome.shows("Open in your agent")
  const draft = document.querySelector<HTMLTextAreaElement>("main form textarea") ?? assert.fail("no home prompt")
  assert.strictEqual(document.querySelector("header nav a")?.textContent?.trim(), "Sign in")
  act(() => draft.focus())
  setInputValue(draft, "Build a tide chart")
  session.resolve()
  await signedInHome.shows("Open workspace")
  assert.strictEqual(document.activeElement, draft)
  assert.strictEqual(draft.value, "Build a tide chart")
  assert.notInclude(authReads, "/auth/organization/list")
  assert.strictEqual(signedInHome.server.watchCounts.size, 0)
  assert.strictEqual(window.location.pathname, "/")
  const header = document.querySelector("header") ?? assert.fail("no header")
  assert.isNull(header.querySelector('a[href="/connect"]'))
  assert.isNull(header.querySelector('a[href="/pricing"]'))
  assert.notInclude(header.textContent ?? "", "Pricing")
  assert.notInclude(header.textContent ?? "", "Open app")
  assert.deepStrictEqual(
    [...header.querySelectorAll<HTMLAnchorElement>("nav a")].map((a) => [a.textContent?.trim(), a.getAttribute("href")]),
    [["Open workspace", "/signin?mode=in"]],
  )
  const promptForm = document.querySelector("main form") ?? assert.fail("no prompt form")
  const agentSection = document.querySelector('section[aria-labelledby="open-in-agent-heading"]') ?? assert.fail("no agent section")
  assert.isTrue(Boolean(promptForm.compareDocumentPosition(agentSection) & Node.DOCUMENT_POSITION_FOLLOWING))
  assert.isNull(document.querySelector("figure"))
  assert.notInclude(signedInHome.text(), "per builder, a month")
  assert.notInclude(signedInHome.text(), "Harbor Booking")
  assert.isNull(document.querySelector('main a[href="/tidewater"]'))
  clickByText("Open workspace", "a")
  await signedInHome.shows("Try again")
  clickByText("Try again")
  await signedInHome.shows("Harbor Booking")
  await signedInHome.shows("Fieldnotes")
  assert.strictEqual(window.location.pathname, "/tidewater")
  assert.include(authReads, "/auth/organization/list")
  assert.isTrue(signedInHome.server.watchCounts.has("org:tidewater/identity/mara"))
  const membershipReads = signedInHome.server.watchCounts.get("org:tidewater/identity/mara")
  const harborLink = document.querySelector<HTMLAnchorElement>('a[href="/tidewater/harbor/chat"]') ?? assert.fail("no workspace link to harbor")
  act(() => harborLink.click())
  await waitForUi(() => assert.strictEqual(window.location.pathname, "/tidewater/harbor/chat"))
  for (const [label, path] of [["Plan", "prd"], ["Design", "design"], ["Build", "build"], ["Publish", "ship"], ["Chat", "chat"]]) {
    const link = await waitForUi(() => [...document.querySelectorAll<HTMLAnchorElement>("header nav a")].find((a) => a.textContent?.trim() === label) ?? assert.fail("No stage link"))
    act(() => link.click())
    await waitForUi(() => {
      assert.equal(window.location.pathname, "/tidewater/harbor/" + path)
      assert.equal(document.getElementById("view")?.inert, path !== "chat")
      if (path === "ship") {
        assert.include(document.body.textContent, "Publish opens when checks pass on main.")
        assert.include(document.querySelector("main [role=status]")?.textContent ?? "", "Publish opens when checks pass on main.")
        assert.equal(document.querySelector("main h1")?.textContent, "Publish")
        assert.isNull(document.querySelector("#ship-target"))
        const next = [...document.querySelectorAll("a")].find((a) => a.textContent === "Go to Chat")
        assert.strictEqual(next?.pathname, "/tidewater/harbor/chat")
        assert.isNull(next?.closest("[inert]"))
      }
    })
  }
  act(() => navigate("/tidewater"))
  await signedInHome.shows("Harbor Booking")
  assert.strictEqual(signedInHome.server.watchCounts.get("org:tidewater/identity/mara"), membershipReads)
  await signedInHome.close()

  const returning = mountApp("/tidewater", account)
  await returning.shows("Harbor Booking")
  assert.isUndefined((await currentViewer(returning.runtime))?.workspaceTourPending)
  clickByText("Start with a name")
  const name = await waitForUi(() => projectName() ?? assert.fail("missing new project dialog"))
  setInputValue(name, "Weather Radar")
  assert.isNull(name.form?.querySelector('button[aria-label^="Model quality,"]'))
  clickByText("Create project")
  assert.isTrue(name.disabled)
  clickByText("Close")
  clickByText("Import from GitHub")
  await waitForUi(() => assert.include(grid(), "Weather Radar"))
  assert.strictEqual(window.location.pathname, "/tidewater")
  assert.exists(document.querySelector("#project-repo"))
  assert.lengthOf(returning.server.toolCalls.filter(({ tool }) => tool === "projects_create"), 1)
  const repository = () => document.querySelector<HTMLInputElement>("#project-repo") ?? assert.fail("missing repository")
  const request = () => document.querySelector<HTMLTextAreaElement>("#project-prompt") ?? assert.fail("missing project prompt")
  setInputValue(repository(), "tidewater/weather")
  setInputValue(projectName() ?? assert.fail("missing import name"), "Storm Watch")
  setInputValue(request(), "Add a storm alert")
  returning.server.recoveryResponses.push(
    () => jsonResponse({ kind: "refused", why: { kind: "NotAnInput", issues: "Message unconfirmed" } }, 409),
    () => jsonResponse({ kind: "refused", why: { kind: "NoLease" } }, 409),
  )
  clickByText("Import and plan")
  clickByText("Close")
  clickByText("Start with a name")
  const other = projectName() ?? assert.fail("missing second dialog")
  setInputValue(other, "Tide Gauge")
  await returning.shows("Review and retry")
  assert.strictEqual(projectName(), other)
  assert.strictEqual(other.value, "Tide Gauge")
  assert.strictEqual(window.location.pathname, "/tidewater")
  clickByText("Cancel")
  clickByText("Review and retry")
  assert.strictEqual(repository().value, "tidewater/weather")
  assert.strictEqual(projectName()?.value, "Storm Watch")
  assert.strictEqual(request().value, "Add a storm alert")
  clickByText("Import and plan")
  clickByText("Close")
  act(() => navigate("/tidewater/harbor/chat"))
  const starts = () => returning.server.toolCalls.filter(({ tool }) => tool === "chat_startThread")
  await waitForUi(() => assert.lengthOf(starts(), 2))
  assert.isString(starts()[0]?.idem)
  assert.strictEqual(starts()[0]?.idem, starts()[1]?.idem)
  assert.strictEqual(window.location.pathname, "/tidewater/harbor/chat")
  act(() => navigate("/tidewater"))
  await returning.shows("Open draft in Chat")
  const creates = returning.server.toolCalls.filter(({ tool }) => tool === "projects_create")
  assert.isString(creates[1]?.idem)
  assert.deepStrictEqual(creates[2], creates[1])
  assert.lengthOf(document.querySelectorAll('[aria-label="Project list"] a[aria-label="Settings for Storm Watch"]'), 1)
  clickByText("Open draft in Chat")
  const project = window.location.pathname.split("/")[2]
  assert.deepInclude(starts()[0]?.input, { project })
  assert.strictEqual(window.location.pathname, `/${chatOrg}/${project}/chat`)
  assert.deepInclude(window.history.state, {
    prompt: "Add a storm alert", tier: "Normal",
    threadError: "Check your trial or subscription, balance and spending limits in Billing.",
  })
  assert.lengthOf(returning.server.toolCalls.filter(({ tool }) => tool === "projects_create"), 3)
  await returning.close()

  const recovering = Promise.withResolvers<void>()
  let offline = true
  const delayed = mountApp("/", {
    authResponse(path) {
      if (path !== "/auth/get-session") return undefined
      return offline ? jsonResponse({}, 503) : recovering.promise.then(() => jsonResponse({ user: mara }))
    },
  })
  await delayed.shows("Try again")
  const brief = document.querySelector<HTMLTextAreaElement>("#app-brief") ?? assert.fail("no home prompt")
  assert.strictEqual(brief.value, "")
  assert.notInclude(delayed.text(), "Restore saved draft")
  setInputValue(brief, "Fresh brief")
  setInputValue(brief, "")
  offline = false
  clickByText("Try again")
  act(() => brief.focus())
  setInputValue(brief, "Build a lighthouse")
  assert.notInclude(delayed.text(), "Restore saved draft")
  recovering.resolve()
  await delayed.shows("Restore saved draft")
  assert.strictEqual(document.activeElement, brief)
  assert.strictEqual(brief.value, "Build a lighthouse")
  clickByText("Restore saved draft")
  assert.strictEqual(brief.value, "Build a tide chart")
  assert.notInclude(delayed.text(), "Keep current")
  assert.isEmpty(delayed.server.toolCalls)
  await delayed.close()

  const confirm = Promise.withResolvers<void>()
  const choosing = mountApp("/", {
    authResponse: (path) => path === "/auth/get-session" ? confirm.promise.then(() => jsonResponse({ user: { ...mara, workspaceTourPending: true } })) : undefined,
  })
  const latest = document.querySelector<HTMLTextAreaElement>("#app-brief") ?? assert.fail("no home prompt")
  act(() => latest.focus())
  setInputValue(latest, "A new chart")
  confirm.resolve()
  await choosing.shows("Keep current")
  assert.isNull(document.querySelector('button[aria-label="Skip tour"]'))
  assert.strictEqual(document.activeElement, latest)
  assert.strictEqual(latest.value, "A new chart")
  clickByText("Keep current")
  assert.strictEqual(latest.value, "A new chart")
  assert.notInclude(choosing.text(), "Restore saved draft")
  clickByText("Open workspace", "a")
  await choosing.shows("Your workspace")
  assert.exists(document.querySelector('button[aria-label="Skip tour"]'))
  await choosing.close()

  const emptyPage = mountApp("/tidewater", { projects: [], role: "Billing" })
  await emptyPage.shows("Owners, Admins and Developers start them.")
  await emptyPage.close()
})

it(`Connect a computer in Chat, resolve a conflict, review checks and preview, then steer without a mode (spec/chat/index.md, "Story: Talk to one chat per project"; spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change"; spec/swarm/index.md, "Story: Give a goal and let it run"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser")`, async () => {
  const route = `/${chatOrg}/${chatProject}/chat/${chatThread}`
  const target = { org: chatOrg, project: chatProject, thread: chatThread }
  const computer = { computerId: "cmp_01ARZ3NDEKTSV4RRFFQ69G5FAV", name: "Mara’s laptop" }
  let readThread = chatThread
  let occupied = false
  let replaceable = false
  let handoffAfter = { driver: "Local", pending: "Nobody" }
  let pairing: { status: "pending" | "paired"; disconnected?: boolean } | undefined
  let checkpoint: Checkpoint | undefined
  const decisions: Response[] = []
  const done = (value: unknown) => jsonResponse({ kind: "done", seq: 1, value })
  const options = {
    chatResponse: (tool: string) => {
      if (tool === "handoff_readHandoff") return done({
        ...target, thread: readThread, key: "", replaceable,
        state: { access: pairing?.status === "pending" ? "CodeShown" : pairing || occupied ? "SignedIn" : "SignedOut",
          driver: "Nobody", paused: false, turn: false },
        pairing: pairing && { ...computer, ...pairing, agent: pairing.disconnected ? undefined : { name: "Slop CLI", clientId: "founder" },
          checkpointVersion: 1, checkpoint },
      })
      if (tool === "chat_applyCheckpoint" || tool === "swarm_stopGoal") return decisions.shift()
      if (tool === "handoff_handOff") return done({ after: handoffAfter })
      if (tool === "handoff_confirmCode") {
        pairing = { status: "paired" }
        return done({ paired: true, computerId: computer.computerId })
      }
      if (tool === "handoff_forgetComputer") {
        pairing = undefined
        return done({ forgotten: true, computerId: computer.computerId })
      }
      return undefined
    },
    authResponse: (path: string) => path === "/auth/organization/list" ? jsonResponse([{ slug: chatOrg, name: "Tidewater Studio" }]) : undefined,
    projects: [{ id: chatProject, name: "Harbor Booking", running: 2, waiting: 1 }],
  }
  const page = mountApp(route, options)
  await page.shows("Deposit refund flow")
  await page.shows("Ship berth deposits")
  await page.shows("MacBook Air went to sleep")
  await page.shows("merge conflict with main")
  const readPairings = () => page.server.toolCalls.filter((call) => call.tool === "handoff_readHandoff")
  const pairingCode = () => document.querySelector<HTMLInputElement>('input[autocomplete="off"]#thread-pairing-code')
  const pairAction = (label: string) => act(() => Promise.resolve(clickByText(label)))
  const connect = () => [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Connect computer")
  const computers = async () => {
    const button = await waitForUi(() => connect() ?? assert.fail("No computer connection action"))
    act(() => button.click())
  }
  assert.isEmpty(readPairings())
  const composer = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("No composer")
  const draft = "Draft the refund state machine"
  setInputValue(composer(), draft)
  const resume = page.server.dropChat()
  await page.shows("Reconnecting")
  const meter = await page.runtime.runPromise(Transport.use((transport) =>
    Stream.runHead(transport.watch({ kind: "org", org: chatOrg }, "billing", "" as InstanceKey))))
  assert.isTrue(Option.isSome(meter))
  assert.strictEqual(connectionState(), "reconnecting")
  assert.include(page.text(), "Reconnecting")
  resume()
  await waitForUi(() => assert.notInclude(page.text(), "Reconnecting"))
  assert.strictEqual(composer().value, draft)
  await computers()
  await page.shows(`slop pair --org ${chatOrg} --project ${chatProject} --thread ${chatThread}`)
  assert.deepEqual(readPairings().at(-1)?.input, target)
  occupied = true
  await pairAction("Refresh")
  await page.shows("Another computer is paired")
  assert.notInclude(page.text(), "slop pair --org")
  replaceable = true
  await pairAction("Refresh")
  await page.shows(`slop pair --org ${chatOrg}`)
  occupied = replaceable = false
  pairing = { status: "pending" }
  readThread = ids.make("ThreadId")
  await pairAction("Refresh")
  await page.shows("Could not check this thread")
  assert.isNull(pairingCode())
  readThread = chatThread
  pairing = { status: "pending", disconnected: true }
  await pairAction("Refresh")
  await page.shows(computer.name)
  assert.isNull(pairingCode())
  pairing = { status: "pending" }
  await pairAction("Refresh")
  const code = await waitForUi(() => pairingCode() ?? assert.fail("No pairing input"))
  setInputValue(code, "12345-ghijk")
  assert.isTrue(code.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled)
  setInputValue(code, " a3ce1-234bd ")
  await pairAction("Approve pairing")
  await page.shows("Disconnect computer")
  assert.isFalse(page.server.toolCalls.some((call) => call.tool === "chat_steer"))
  assert.strictEqual(composer().value, draft)
  assert.deepEqual(page.server.toolCalls.find((call) => call.tool === "handoff_confirmCode")?.input, {
    ...target, computerId: computer.computerId, code: "A3CE1234BD",
  })
  assert.isNull(pairingCode())
  assert.isFalse(page.server.toolCalls.some((call) => call.tool === "handoff_handOff"))
  act(() => navigate(`/${chatOrg}/${chatProject}/chat/${ids.make("ThreadId")}`))
  await waitForUi(() => assert.isNull(document.querySelector('[role="dialog"]')))
  pairing = { status: "paired", disconnected: true }
  act(() => navigate(route))
  await computers()
  await page.shows("Disconnect computer")
  await pairAction("Disconnect computer")
  assert.isFalse(page.server.toolCalls.some((call) => call.tool === "handoff_forgetComputer"))
  await pairAction("Confirm disconnect")
  await page.shows("Computer disconnected")
  assert.deepEqual(page.server.toolCalls.find((call) => call.tool === "handoff_forgetComputer")?.input, {
    ...target, computerId: computer.computerId,
  })
  const closeDialog = () => {
    const close = document.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label="Close"]') ?? assert.fail("No close button")
    act(() => close.click())
  }
  closeDialog()

  clickByText("Continue in the cloud")
  await page.shows("Action is still unconfirmed")
  assert.include(page.text(), "MacBook Air went to sleep")
  assert.notInclude(page.text(), "Continuing in the cloud")
  handoffAfter = { driver: "Cloud", pending: "Nobody" }
  clickByText("Continue in the cloud")
  await waitForUi(() => assert.lengthOf(page.server.toolCalls.filter((c) => c.tool === "handoff_handOff"), 2))
  await page.shows("Continuing in the cloud")
  assert.notInclude(page.text(), "MacBook Air went to sleep")

  clickByText("Rebase")
  await waitForUi(() => assert.isTrue(page.server.toolCalls.some((c) => c.tool === "chat_rebase")))
  await page.shows("Rebase started")

  decisions.push(done({ state: { phase: "Running" } }), done({ state: { phase: "Stopped" } }))
  clickByText("Stop goal")
  await waitForUi(() => {
    assert.lengthOf(decisions, 1)
    assert.isTrue([...document.querySelectorAll("button")].some((el) => el.textContent === "Stop goal" && !el.disabled))
  })
  clickByText("Stop goal")
  await page.shows("Scheduling stopped. External workers may still be running.")
  assert.lengthOf(page.server.toolCalls.filter((c) => c.tool === "swarm_stopGoal"), 2)
  assert.notInclude(page.text(), "Stop goal")

  clickByText("Build", "a")
  await page.shows("All 10 stages passed")
  clickByText("All 10 stages passed")
  await page.shows("pnpm check: all green")

  clickByText("Design", "a")
  await waitForUi(() => assert.strictEqual(document.querySelector('iframe[title="Live preview"]')?.getAttribute("src"), chatPreview))

  clickByText("Chat", "a")
  setInputValue(await waitForUi(composer), draft)
  clickByText("Send")
  const steer = await waitForUi(() => page.server.toolCalls.find((call) => call.tool === "chat_steer") ?? assert.fail("Missing follow-up"))
  assert.deepStrictEqual(steer.input, { ...target, clientId: steer.idem, tier: "Normal", attachments: [], note: draft, message: draft })
  clickByText("Deposit refund flow")
  clickByText("Initial scaffold")
  await waitForUi(() => assert.strictEqual(window.location.pathname, `/${chatOrg}/${chatProject}/chat/${finishedThread}`))
  act(() => navigate(`/${chatOrg}`))
  await page.shows("Approve deposit policy")
  clickByText("Approve deposit policy", "a")
  await waitForUi(() => assert.strictEqual(window.location.pathname, route))
  await page.shows("Deposit refund flow")
  const release = page.server.dropChat()
  await page.shows("Reconnecting")
  await page.close()
  assert.strictEqual(connectionState(), "connected")
  release()

  const checked = mountApp(route, { ...options, chatFrame: { autoMerge: true, threads: [{
    id: chatThread, title: "Deposit refund flow", state: "review", mode: "build", checksPassed: true,
    buildState: { phase: "ready", currentStep: "Ready", branch: `thread/${chatThread}`, runKey: chatRun, sha: chatSha, steps: [] },
  }] } })
  pairing = { status: "paired" }
  await computers()
  await checked.shows("Enable local edits")
  assert.notInclude(checked.text(), "slop handoff --target local")
  await pairAction("Enable local edits")
  await checked.shows("slop handoff --target local")
  assert.deepEqual(checked.server.toolCalls.filter((call) => call.tool === "chat_setAutoMerge").map((call) => call.input), [{ ...target, allowed: false }])
  await pairAction("Claude Code")
  const handoff = document.querySelector<HTMLButtonElement>('button[aria-label^="Copy slop handoff --target local"]') ?? assert.fail("no handoff")
  act(() => handoff.click())
  assert.strictEqual(await navigator.clipboard.readText(), "slop handoff --target local --agent claude")
  const offer = (baseSha: string, note: string): Checkpoint => {
    const files = [
      { path: "src/App.tsx", content: "export default function App() { return <main>Refunds</main> }" },
      { path: "src/styles.css", content: "main { margin: 0 }" },
    ]
    const edits = { baseSha, note, files }
    return { ...edits, id: checkpointId(computer.computerId, edits) }
  }
  const applied = () => checked.server.toolCalls.filter((call) => call.tool === "chat_applyCheckpoint")
  checkpoint = offer("a".repeat(40), "Prior revision")
  await pairAction("Refresh")
  await checked.shows("older revision")
  assert.notInclude(checked.text(), "Apply and check")
  checkpoint = { ...offer(chatSha, "This note changed after confirmation"), id: checkpoint.id }
  await pairAction("Refresh")
  await checked.shows("Could not verify these changes")
  assert.notInclude(checked.text(), "Apply and check")
  closeDialog()
  checkpoint = offer(chatSha, "Review the refund layout")
  const reviewDraft = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no review composer")
  setInputValue(reviewDraft, "Initial draft")
  await computers()
  await checked.shows(computer.name)
  assert.notInclude(checked.text(), checkpoint.note)
  assert.isEmpty(applied())
  assert.notInclude(checked.text(), "Apply and check")
  closeDialog()
  assert.strictEqual(reviewDraft.value, "Initial draft")
  setInputValue(reviewDraft, "")
  await computers()
  await checked.shows(checkpoint.note)
  await checked.shows(chatSha)
  assert.deepEqual([...document.querySelectorAll('[role="dialog"] pre')].map((node) => node.textContent), checkpoint.files.map((file) => file.content))
  assert.isEmpty(applied())
  const first = { ...target, computerId: computer.computerId, id: checkpoint.id }
  checkpoint = offer(chatSha, "Review the updated layout")
  decisions.push(jsonResponse({ kind: "refused", why: { kind: "NotAnInput", issues: "Offer replaced" } }, 409))
  await pairAction("Apply and check")
  await checked.shows(checkpoint.note)
  assert.deepEqual(applied().map((call) => call.input), [first])
  assert.notInclude(checked.text(), "Checkpoint queued")
  const latest = { ...first, id: checkpoint.id }
  decisions.push(done({ ...first, queued: true }), done({ ...latest, queued: true }))
  await pairAction("Apply and check")
  await checked.shows("Could not confirm the checkpoint")
  assert.notInclude(checked.text(), "Checkpoint queued")
  await pairAction("Apply and check")
  await checked.shows("Checkpoint queued")
  assert.deepEqual(applied().map((call) => call.input), [first, latest, latest])
  assert.notInclude(checked.text(), "Apply and check")
  pairing = { status: "paired", disconnected: true }
  await pairAction("Refresh")
  await checked.shows("authorization was removed")
  assert.notInclude(checked.text(), checkpoint.note)
  assert.notInclude(checked.text(), "Apply and check")
  await checked.close()

  const archived = mountApp(route, { ...options, setAside: true })
  pairing = { status: "pending" }
  await computers()
  await archived.shows(computer.name)
  assert.isNull(pairingCode())
  pairing = { status: "paired", disconnected: true }
  await pairAction("Refresh")
  await archived.shows("Disconnect computer")
  await pairAction("Disconnect computer")
  await pairAction("Confirm disconnect")
  await archived.shows("Computer disconnected")
  assert.notInclude(archived.text(), "slop pair --org")
  await archived.close()

  const billing = mountApp(route + "?panel=preview", { ...options, role: "Billing" })
  await waitForUi(() => assert.strictEqual(document.querySelector('[aria-label="Wallet balance"]')?.textContent, "140.00 points"))
  assert.isNull(document.querySelector('button[aria-label="Thread options"]'))
  assert.isUndefined(connect())
  assert.notInclude(billing.text(), "Deposit refund flow")
  assert.isFalse(billing.server.watchCounts.has(`thread:${chatOrg}/${chatProject}/${chatThread}/chat/${chatThread}`))
  assert.isFalse(billing.server.watchCounts.has(chatChecks))
  assert.isFalse(billing.server.watchCounts.has(chatHosting))
  assert.isNull(document.querySelector('iframe[title="Live preview"]'))
  assert.isNull(document.querySelector('a[href*="/_slop/preview/"]'))
  await billing.close()
})

it(`Settings screen manages General, secret names, Machines, Code, and Delete/Restore with role gating (spec/projects/index.md, "Story: Keep my work mine"; spec/hosting/index.md, "Story: Keep secrets in their environment"; spec/containers/index.md, "Story: Pay only for seconds that work")`, async () => {
  let otherAccount = false
  const page = mountApp("/tidewater/harbor/settings/secrets", {
    malformedFirstSecrets: true,
    authResponse: (path) => otherAccount && path === "/auth/get-session" ? jsonResponse({ user: devon }) : undefined,
    getAssertion: () => Promise.resolve({
      id: "cred-1", rawId: new Uint8Array([1]).buffer, type: "public-key",
      response: { authenticatorData: new Uint8Array([2]).buffer, clientDataJSON: new Uint8Array([3]).buffer, signature: new Uint8Array([4]).buffer, userHandle: null },
    }),
  })
  await page.shows("Could not load secret names.")
  assert.isNull(document.querySelector("#secret-name"))
  clickByText("Retry")
  await page.shows("STRIPE_SECRET_KEY")
  await page.shows("Declare a secret name")

  const nameInput = document.querySelector<HTMLInputElement>("#secret-name") ?? assert.fail("no secret name")
  assert.isNull(document.querySelector("#secret-value"))
  setInputValue(nameInput, "STRIPE_SECRET_KEY")
  clickByText("Declare secret name")
  await page.shows("Already recorded in Production")
  assert.isFalse(page.server.toolCalls.some((entry) => entry.tool === "hosting_setProductionSecret"))
  assert.equal(nameInput.value, "STRIPE_SECRET_KEY")
  setInputValue(nameInput, "POSTMARK_TOKEN")
  clickByText("Declare secret name")
  await waitForUi(() => assert.isTrue(page.server.toolCalls.some((c) => c.tool === "hosting_setProductionSecret")))
  await page.shows("Save with passkey")
  const rows = () => [...document.querySelectorAll('table[aria-label="Environment secrets"] tbody tr')].filter((r) => r.textContent?.includes("POSTMARK_TOKEN"))
  assert.isEmpty(rows())
  clickByText("Save with passkey")
  await waitForUi(() => assert.lengthOf(rows(), 1))
  await page.shows("POSTMARK_TOKEN")
  const scope = { org: "tidewater", project: "harbor", name: "POSTMARK_TOKEN" }
  const confirmed = (tool: string, input: object) => {
    const pair = page.server.toolCalls.filter((entry) => entry.tool === tool)
    assert.lengthOf(pair, 2)
    assert.isString(pair[0].idem)
    assert.deepStrictEqual(pair[0].input, input)
    assert.deepStrictEqual(pair[1], pair[0])
  }
  confirmed("hosting_setProductionSecret", { ...scope, value: "" })

  const savePreview = (name: string) => {
    const env = document.querySelector<HTMLSelectElement>("#secret-env") ?? assert.fail("no secret environment")
    env.value = "Preview"
    setInputValue(nameInput, name)
    clickByText("Declare secret name")
  }
  savePreview("POSTMARK_TOKEN")
  await page.shows("Save with passkey")
  clickByText("Save with passkey")
  await waitForUi(() => assert.lengthOf(rows(), 2))
  confirmed("hosting_setPreviewSecret", { ...scope, value: "" })
  const remove = rows().find((row) => row.textContent?.includes("Preview"))?.querySelector("button") ?? assert.fail("preview not listed")
  act(() => remove.click())
  clickByText("Continue to passkey")
  await page.shows("Remove with passkey")
  clickByText("Remove with passkey")
  await waitForUi(() => assert.lengthOf(rows(), 1))
  assert.include(rows()[0].textContent ?? "", "Production")
  confirmed("hosting_removeSecret", { ...scope, place: "InPreview" })

  savePreview("OTHER_ENV")
  await page.shows("Save with passkey")
  clickByText("Save with passkey")
  await page.shows("Could not confirm the secret change")
  clickByText("Cancel")
  assert.isEmpty(page.stepUps)
  assert.notInclude(page.text(), "OTHER_ENV")
  clickByText("General")
  await waitForUi(() => assert.equal(document.querySelector<HTMLInputElement>("#settings-project-name")?.value, "Harbor Booking"))

  clickByText("Machines")
  await page.shows("harbor-1")
  await page.shows("1 warm spare ready")
  await page.shows("Per hour")
  await page.shows("Cleaned-up savings")
  await page.shows("14.00 points")
  clickByText("Sleep now")
  await waitForUi(() => assert.isTrue(page.server.toolCalls.some((c) => c.tool === "containers_hibernate")))
  await page.shows("harbor-1 put to sleep")
  clickByText("Asleep, free (2)")
  clickByText("Wake")
  await page.shows("Woke harbor-1")
  const awake = [...document.querySelectorAll('table[aria-label="Awake machines"] tbody tr')]
  const workspace = awake.find((row) => row.textContent?.includes("harbor-1"))
  assert.include(workspace?.textContent ?? "", "0.17 points")

  await act(() => Promise.resolve(clickByText("Code")))
  await page.shows("git clone https://slop.example/tidewater/harbor.git")
  clickByText("View history and export", "a")
  await page.shows("Export source")
  clickByText("Delete")
  await page.shows("Export a copy before deleting")
  clickByText("Export a copy before deleting", "a")
  await page.shows("Export source")
  assert.isFalse(page.server.toolCalls.some((entry) => entry.tool === "projects_remove" || entry.tool === "projects_exportProject"))
  const exportsSent = () => page.server.toolCalls.filter((call) => call.tool === "projects_exportProject")
  const interrupted = async (response: () => Response, button = "Resume source export", after = button) => {
    const count = exportsSent().length
    page.server.exportResponses.push(response)
    await act(() => Promise.resolve(clickByText(button)))
    await waitForUi(() => {
      assert.lengthOf(exportsSent(), count + 1)
      assert.isTrue([...document.querySelectorAll("button")].some((el) => el.textContent === after && !el.disabled))
      assert.isNull(document.querySelector("a[download]"))
    })
    return ids.parse("IdemKey", exportsSent().at(-1)?.idem) ?? assert.fail("Export missing request key")
  }
  const lost = () => { throw new TypeError("Connection closed") }
  const pending = () => jsonResponse({ kind: "refused", why: { kind: "NotAnInput", issues: "Preparing archive", retryable: true } }, 409)
  const initial = "a".repeat(40)
  const promoted = "c".repeat(40)
  await page.shows("Live · " + initial.slice(0, 12))
  const original = await interrupted(lost, "Export source", "Resume source export")
  const reopenHistory = async () => {
    const count = exportsSent().length
    clickByText("Code")
    await page.shows("git clone https://slop.example/tidewater/harbor.git")
    clickByText("History")
    await page.shows("Resume source export")
    assert.lengthOf(exportsSent(), count)
    assert.isNull(document.querySelector("a[download]"))
  }
  await reopenHistory()
  otherAccount = true
  assert.equal(await interrupted(() => jsonResponse({ error: "unauthorized" }, 401), "Resume source export", "Export source"), original)
  assert.equal((await currentViewer(page.runtime))?.id, devon.id)
  assert.notInclude(page.text(), "Resume source export")
  assert.notInclude(page.text(), "Export complete project")
  otherAccount = false
  act(() => { window.dispatchEvent(new Event("pageshow")) })
  await page.shows("Resume source export")
  assert.equal((await currentViewer(page.runtime))?.id, mara.id)
  assert.equal(await interrupted(() => jsonResponse({ kind: "refused", why: { kind: "NotPermitted", needs: "Build" } }, 403)), original)
  await page.shows("Check your account and export access")
  await reopenHistory()
  await act(() => Promise.resolve(page.server.publish(promoted)))
  await page.shows("Live · " + promoted.slice(0, 12))
  await page.shows("Revision " + initial.slice(0, 12))
  assert.equal(await interrupted(() => new Response("truncated")), original)
  await page.shows("Selected · " + initial.slice(0, 12))
  assert.equal(await interrupted(() => jsonResponse({ error: "gateway unavailable" }, 503)), original)
  assert.equal(await interrupted(() => jsonResponse({ kind: "refused", why: { kind: "NotAnInput", issues: {} } }, 409)), original)
  assert.equal(await interrupted(() => jsonResponse({ kind: "refused", why: { kind: "NotAnInput", issues: "Interrupted", retryable: "yes" } }, 409)), original)
  assert.equal(await interrupted(() => jsonResponse({ kind: "done", seq: 1, value: {} })), original)
  const wrong = { sha: promoted, digest: "b".repeat(64), size: 2048, expires: Date.now() + 600_000, filename: "wrong.tar.gz", href: "/api/v1/git/archive?grant=wrong" }
  assert.equal(await interrupted(() => jsonResponse({ kind: "done", seq: 2, value: wrong })), original)
  assert.equal(await interrupted(pending), original)
  await act(() => Promise.resolve(clickByText("Resume source export")))
  await page.shows("harbor-export.tar.gz")
  const local = Object.keys(window.sessionStorage).map((key) => window.sessionStorage.getItem(key)).find((item) => item?.includes(original))
  assert.isString(local)
  assert.notInclude(local ?? "", "grant=")
  await reopenHistory()
  await act(() => Promise.resolve(clickByText("Resume source export")))
  await page.shows("harbor-export.tar.gz")
  for (const sent of exportsSent()) {
    assert.equal(sent.idem, original)
    assert.deepInclude(sent.input, { scope: "source", selected: initial })
  }
  assert.equal(document.querySelector("a[download]")?.getAttribute("href"), "/api/v1/git/archive?grant=one")
  const nextSource = await interrupted(pending, "Export source", "Resume source export")
  assert.notEqual(nextSource, original)
  assert.deepInclude(exportsSent().at(-1)?.input, { scope: "source", selected: promoted })
  const complete = await interrupted(pending, "Export complete project", "Resume complete project export")
  assert.notEqual(complete, nextSource)
  const expired = () => jsonResponse({ kind: "refused", why: { kind: "NotAnInput", issues: "Expired" } }, 409)
  await reopenHistory()
  assert.equal(await interrupted(expired, "Resume complete project export", "Export complete project"), complete)
  await act(() => Promise.resolve(clickByText("Export complete project")))
  await page.shows("harbor-export.tar.gz")
  assert.deepInclude(exportsSent().at(-1)?.input, { scope: "complete" })
  assert.notEqual(exportsSent().at(-1)?.idem, complete)
  clickByText("View history")
  await page.shows("Before the edit")
  await act(() => Promise.resolve(clickByText("Select for export")))
  assert.isNull(document.querySelector("a[download]"))
  assert.equal(new URLSearchParams(window.location.search).get("revision"), "b".repeat(40))
  const selected = await interrupted(lost, "Export source", "Resume source export")
  assert.deepInclude(exportsSent().at(-1)?.input, { selected: "b".repeat(40) })
  await act(() => Promise.resolve(clickByText("Use default")))
  assert.isFalse(new URLSearchParams(window.location.search).has("revision"))
  const resumed = await interrupted(lost)
  assert.notEqual(resumed, selected)
  assert.equal(resumed, nextSource)
  clickByText("Compare")
  await page.shows("Restore as a new change")
  assert.isFalse(page.server.toolCalls.some((c) => c.tool === "chat_startThread"))
  page.server.recoveryResponses.push(() => jsonResponse({ kind: "refused", why: { kind: "NotAnInput", issues: "Activity unavailable", retryable: true } }, 503))
  clickByText("Restore as a new change")
  await waitForUi(() => assert.deepInclude(page.server.toolCalls.find((c) => c.tool === "chat_startThread")?.input, {
    recovery: { branch: "main", action: "restore", head: "a".repeat(40), selected: "b".repeat(40), tree: "c".repeat(40) },
  }))
  await page.shows("Could not confirm the recovery thread")
  clickByText("Restore as a new change")
  await waitForUi(() => {
    const attempts = page.server.toolCalls.filter((call) => call.tool === "chat_startThread")
    assert.lengthOf(attempts, 2)
    assert.deepStrictEqual(attempts[1], attempts[0])
  })
  await page.close()

  const devPage = mountApp("/tidewater/harbor/settings/secrets", { role: "Developer" })
  await devPage.shows("Only Owners and Admins manage project secrets.")
  assert.isNull(document.querySelector("#secret-name"))
  assert.notInclude(devPage.text(), "STRIPE_SECRET_KEY")
  await devPage.shows("Machines")
  clickByText("Machines")
  await devPage.shows("harbor-1")
  assert.isFalse(devPage.server.watchCounts.has("project:tidewater/harbor/hosting/"))
  assert.isFalse([...document.querySelectorAll('[role="tab"]')].some((tab) => tab.textContent === "Secrets"))
  await devPage.shows("Sleep now")
  clickByText("Cleaned up (1)")
  await devPage.shows("Slept idle container harbor-0")
  for (const amount of ["Per hour", "0.17 points", "Cleaned-up savings", "14.00 points"]) assert.notInclude(devPage.text(), amount)
  await devPage.close()

  const reader = mountApp("/tidewater/harbor/settings/machines", { role: "Billing" })
  await reader.shows("0.17 points")
  await reader.shows("14.00 points")
  assert.notInclude(reader.text(), "Sleep now")
  clickByText("Asleep, free (1)")
  await reader.shows("harbor-3")
  assert.notInclude(reader.text(), "Wake")
  await reader.close()
})

it(`Billing screen renders caps, wallet, itemized usage, a read-only key notice, and blocks Developer role (spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/billing/index.md, "A top-up is at least $10"; spec/keys/index.md, "Story: Redeem a key")`, async () => {
  const page = mountApp("/tidewater/billing")
  await page.shows("550.00 points")
  await page.shows("80% alert")
  await page.shows("Add domain funds")
  await page.shows("Machines")
  await page.shows("November")
  await page.shows("40.00 points / 166.67 points")
  assert.isFalse(page.server.watchCounts.has("org:tidewater/billing/detail"))
  assert.isFalse([...document.querySelectorAll("button")].some((button) => ["Edit", "Email"].includes(button.textContent?.trim() ?? "")))

  await page.shows("No discount has been verified")
  assert.include(page.text(), "Check the list price and contact support before paying")
  assert.notInclude(page.text(), "Free hosting")
  assert.notInclude(page.text(), "$90.00")
  assert.notInclude(page.text(), "Remove key")
  assert.include(page.text(), "Included points remaining33.33 points")
  assert.isFalse(page.server.toolCalls.some(({ tool }) => tool.startsWith("keys_")))

  assert.strictEqual(document.querySelector('[aria-label="Total points remaining"]')?.textContent, "177.50 points")
  assert.strictEqual(document.querySelector('[aria-label="Wallet balance"]')?.textContent, "140.00 points")
  clickByText("Add domain funds")
  const topUp = await waitForUi(() => document.querySelector<HTMLInputElement>("#topup-amount") ?? assert.fail("no top-up input"))
  setInputValue(topUp, "25.01")
  assert.isTrue(topUp.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled)
  setInputValue(topUp, "25")
  await page.shows("Stripe will collect $25.00 for domain registration")
  assert.isFalse(topUp.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled)
  setInputValue(topUp, "12.34")
  await page.shows("Stripe will collect $12.34 for domain registration")
  setInputValue(topUp, "9.99")
  assert.isTrue(topUp.form?.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled)
  assert.isFalse(page.server.toolCalls.some(({ tool }) => tool === "billing_topUp"))
  assert.strictEqual(document.querySelector('[aria-label="Wallet balance"]')?.textContent, "140.00 points")
  clickByText("Cancel")
  clickByText("Request refund")
  await page.shows("Stripe will return $28.00")
  assert.notInclude(document.querySelector('[role="dialog"]')?.textContent ?? "", "$42.00")
  clickByText("Cancel")


  clickByText("Cap 666.67 points")
  const cap = await waitForUi(() => document.querySelector<HTMLInputElement>("#cap-amount") ?? assert.fail("no cap input"))
  setInputValue(cap, "99.999")
  clickByText("Save cap")
  await page.shows("Enter a positive amount")
  clickByText("Save cap")
  assert.strictEqual(cap.getAttribute("aria-describedby"), "cap-error")
  assert.strictEqual(cap.getAttribute("aria-invalid"), "true")
  assert.lengthOf(document.querySelectorAll('[role="dialog"] #cap-error[role="alert"]'), 1)
  assert.strictEqual(page.text().split("Enter a positive amount").length, 2)
  assert.isFalse(page.server.toolCalls.some((c) => c.tool === "billing_changeCap"))
  setInputValue(cap, "550")
  await page.shows("You’ve already reached 550.00 points. New builds and previews will pause.")
  assert.strictEqual(cap.getAttribute("aria-describedby"), "cap-impact")
  setInputValue(cap, "551")
  assert.isNull(document.querySelector("#cap-impact"))
  setInputValue(cap, "99.99")
  assert.isNull(document.querySelector("#cap-error"))
  await page.shows("You’ve already reached 99.97 points. New builds and previews will pause.")
  assert.isFalse(page.server.toolCalls.some((c) => c.tool === "billing_changeCap"))
  clickByText("Save cap")
  await page.shows("Could not confirm the new organization cap.")
  assert.strictEqual(document.querySelector<HTMLInputElement>("#cap-amount")?.value, "99.99")
  assert.include(page.text(), "Cap 666.67 points")
  await page.close()

  // spec/billing/index.md, "Production stays up until the wallet is empty and for 72 hours after, then stops"
  const grace = mountApp("/tidewater", { wallet: { ...initialWallet, made: true, emptyHours: 24 } })
  await grace.shows("Builds paused · Production stops in 2d 0h")
  await grace.shows("Open billing")
  assert.isTrue(document.querySelector<HTMLButtonElement>('[aria-label="Start a project"] button[type="submit"]')?.disabled)
  assert.lengthOf([...document.links].filter((link) => link.getAttribute("href") === "/tidewater/billing" && link.textContent?.includes("Open billing")), 1)
  await grace.close()

  const admin = mountApp("/tidewater/billing", { role: "Admin" })
  await admin.shows("November")
  await admin.shows("550.00 points of 666.67 points")
  assert.notInclude(admin.text(), "Cap 666.67 points")
  assert.include(admin.text(), "Project spend caps")
  assert.notInclude(admin.text(), "Edit cap")
  assert.notInclude(admin.text(), "Add domain funds")
  assert.notInclude(admin.text(), "Redeem key")
  assert.notInclude(admin.text(), "deal key on record")
  assert.isFalse(admin.server.watchCounts.has("org:tidewater/keys/"))
  await admin.close()

  const devPage = mountApp("/tidewater/billing", {
    role: "Developer",
    membership: { role: "Developer", watched: "Owner", name: "Tidewater Studio" },
    authResponse: (path) => path === "/auth/organization/list" ? jsonResponse([{ slug: "tidewater", name: "Tidewater Labs" }]) : undefined,
  })
  await devPage.shows("Billing is only visible to Owners, Admins, and Billing members.")
  await devPage.shows("Tidewater Labs")
  assert.isTrue(devPage.server.watchCounts.has("org:tidewater/identity/mara"))
  assert.isFalse(devPage.server.watchCounts.has("org:tidewater/billing/"))
  await devPage.close()

  const unknown = mountApp("/tidewater/billing", { membership: { owners: 1, watched: "Outsider" } })
  await unknown.shows("Could not load Billing")
  clickByText("Try again")
  await waitForUi(() => assert.strictEqual(unknown.server.watchCounts.get("org:tidewater/identity/mara"), 2))
  assert.isFalse(unknown.server.watchCounts.has("org:tidewater/billing/"))
  assert.notInclude(unknown.text(), "Add domain funds")
  await unknown.close()
})

it(`Team screen renders 4 seated roles, invites, activity log export, #closed landing, and ?invite= banner (spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Close the organization")`, async () => {
  const page = mountApp("/tidewater/team")
  await page.shows("Mara Okafor")
  await page.shows("Devon Brooks")
  await page.shows("Invited · 5d")
  assert.notInclude(page.text(), "expired@tidewater.example")
  assert.notInclude(page.text(), "canceled@tidewater.example")
  assert.isNull(document.querySelector('[aria-label="Role for Mara Okafor"]'))

  clickByText("Activity")
  await page.shows("Deployed v12 of Harbor Booking")
  clickByText("Export activity")
  await waitForUi(() => assert.isTrue(page.server.toolCalls.some((c) => c.tool === "identity_exportRecord")))
  await page.shows("Could not prepare this export.")
  assert.isNull(document.querySelector("a[download]"))
  await page.close()

  const admin = mountApp("/tidewater/team", { role: "Admin" })
  await admin.shows("Invited · 5d")
  assert.isNull(document.querySelector('[aria-label="Role for Devon Brooks"]'))
  assert.notInclude(admin.text(), "Rename organization")
  clickByText("Activity")
  await admin.shows("Recent activity is unavailable.")
  assert.notInclude(admin.text(), "Export activity")
  clickByText("Members")
  clickByText("Invite member")
  assert.isNull(document.querySelector('#invite-role option[value="Owner"]'))
  await admin.close()

  const developer = mountApp("/tidewater/team", { role: "Developer" })
  await developer.shows("Devon Brooks")
  assert.notInclude(developer.text(), "$")
  assert.notInclude(developer.text(), "sam@tidewater.example")
  assert.notInclude(developer.text(), "Invite member")
  assert.notInclude(developer.text(), "Rename organization")
  await developer.close()

  const billingPage = mountApp("/tidewater/team", { role: "Billing" })
  await billingPage.shows("Team management is available to Owners, Admins, and Developers.")
  await billingPage.close()

  const closedPage = mountApp("/#closed", { closed: true })
  await closedPage.shows("Your organizations are closed")
  await closedPage.shows("Restore organization")
  await closedPage.close()

  const invitePage = mountApp("/signin?invite=inv-99", { signedIn: false })
  await invitePage.shows("Accept invitation")
  await invitePage.shows("You have been invited to join an organization on slop.tech.")
  await invitePage.close()

  const wrongAccount = mountApp("/signin?invite=inv-99")
  await wrongAccount.shows("Use the account with the verified email address")
  assert.notInclude(wrongAccount.text(), "Accept invite")
  clickByText("Sign out")
  await wrongAccount.shows("You have been invited to join an organization on slop.tech.")
  await wrongAccount.close()
})
