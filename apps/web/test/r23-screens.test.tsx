// spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"; spec/prd/index.md, "Story: See whether each rule holds"; spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"; spec/hosting/index.md, "Story: Ship to production safely"; spec/hosting/index.md, "Story: Use my own domain"; spec/hosting/index.md, "Story: Run a long-lived backend"; spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Reach the store"; spec/builds/index.md, "Story: Try it on a device I don't own"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/identity/index.md, "Story: Delete my account"; spec/billing/index.md, "Story: Watch each organization's margin"; spec/identity/index.md, "Story: Answer a support question"; spec/approvals/index.md, "Story: Answer from anywhere"; spec/approvals/index.md, "Story: Step up for anything risky"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/containers/index.md, "Story: Clean up after me"
// @vitest-environment happy-dom
import { assert, it } from "@effect/vitest"
import { ids, threadNumberOf, type ThreadId } from "@vc/kit"
import { Layer, ManagedRuntime, Schema } from "effect"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, vi } from "vitest"
import { waitForUi } from "./wait-for-ui.ts"
import { approvalServer, expired, mismatched, pending, policy, webRequest } from "./web-contract.ts"
import { nativeTarget } from "./native-target.ts"
import { App } from "../src/App.tsx"
import { makeHttpLists } from "../src/lists.vibe"
import { navigate } from "../src/location.ts"
import { makeHttpSession } from "../src/session.vibe"
import { makeHttpTransport, setConnectionState } from "../src/transport.vibe"

await import("../src/Workspace.tsx")

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

const decodeRequestBody = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.Unknown)))

const mounted: Array<() => Promise<void>> = []

afterEach(async () => {
  setConnectionState("connected")
  for (const unmount of mounted.splice(0)) await unmount()
})

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })

const sseResponse = (subscribe?: (send: (chunk: string) => void) => void, keepOpen = true) =>
  new Response(
    new ReadableStream({
      start(controller) {
        const encoder = new TextEncoder()
        subscribe?.((chunk) => controller.enqueue(encoder.encode(chunk)))
        if (!keepOpen) controller.close()
      },
    }),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  )

type Role = "Owner" | "Admin" | "Developer" | "Billing"

const sharedLink = "a".repeat(64)
const endedLink = "b".repeat(64)
const invalidPreviewLink = "d".repeat(64)
const protectedLink = "f".repeat(64)
const reviewGrant = "a".repeat(43)
const reviewPassword = "harbor design May"
const designOrg = ids.make("OrgId")
const designProject = ids.make("ProjectId")
const designThread = ids.make("ThreadId")
const designSha = "b".repeat(40)
const alternateThread = ids.make("ThreadId")
const alternateSha = "f".repeat(40)
const livePreview = (threadId: ThreadId, sha: string, grant: string) => ({
  thread: threadNumberOf(threadId), threadId, sha, state: "Live",
  previewUrl: `https://tenant.slop.tech/_slop/preview/${grant.repeat(64)}/${sha}/`,
})
const currentPreview = livePreview(designThread, designSha, "a")
const alternatePreview = livePreview(alternateThread, alternateSha, "e")
type Previews = ReadonlyArray<ReturnType<typeof livePreview>>
const publishedReview = { link: sharedLink, threadId: designThread, sha: designSha, version: 2 }

interface Publication {
  current: typeof publishedReview | "missing" | "unavailable"
  delay?: Promise<void>
  expired?: boolean
}

interface ServerOptions {
  readonly refuseBuild?: boolean
  readonly requirements?: string
  readonly canonicalOrg?: boolean
  readonly unsharedRevision?: boolean
  readonly previews?: Previews
  readonly publication?: Publication
  readonly role?: Role
  readonly staff?: boolean
  readonly directoryReady?: Promise<void>
  readonly signedIn?: boolean
}

function makeServer(options: ServerOptions = {}) {
  const windows = { target: "macos", version: "1.0.2" }
  const starterQuote = { quotedMonthlyCents: 1026, providerMonthlyCents: 570, vCPUs: 0.025, memoryGB: 0.5 }
  const serviceQuote = { ...starterQuote, resource: "ServiceFee" }
  const providerSetup = { postgres: "unknown", service: "unconfirmed" }
  const domain = { state: "AwaitingRecord", status: "pending" }
  let publishPreviews = (_previews: Previews): void => assert.fail("No preview subscription")
  let publishPrd = (_sections: unknown[], _orphans: unknown[]): void => assert.fail("No PRD subscription")
  let publishShare = (_link: string): void => assert.fail("No review subscription")
  const share = {
    ...publishedReview, on: !options.unsharedRevision, opens: 3,
    ...(options.publication?.expired ? { passwordProtected: true, expired: true, expiresAt: 1 } : {}),
    ...(options.unsharedRevision ? { link: "", sha: "a".repeat(40) } : {}),
  }
  const role = options.role ?? "Owner"
  const membership: { soleOwner?: boolean; soleMember: boolean } = { soleOwner: role === "Owner", soleMember: false }
  let reviewer: { name: string; subscribed: boolean; verdict?: "approved" } | undefined
  const privateAccess = {
    grant: reviewGrant, visitor: "visitor:" + "b".repeat(64), fileGrantExpiresAt: Date.now() + 3_600_000,
    replyDelays: new Array<Promise<void>>(),
  }
  const staff = {
    invites: new Map<string, Record<string, unknown>>(),
    logs: new Array<Record<string, unknown>>(),
    orphans: new Array<Record<string, unknown>>(),
    deletions: new Array<Record<string, unknown>>(),
    complete: true,
    changes: new Array<Record<string, unknown>>(),
    granted: options.staff === true,
    accessDelays: new Array<Promise<void>>(),
    status: 200,
    organizations: [
      { id: ids.make("OrgId"), name: "Trial Heavy", slug: "heavy", builders: 1, revenueCents: 0, costCents: 450, marginCents: -450, suspended: false },
      { id: ids.make("OrgId"), name: "Tidewater Studio", slug: "tidewater", builders: 2, revenueCents: 9000, costCents: 6200, marginCents: 2800 },
      { id: ids.make("OrgId"), name: "Anchor Labs", slug: "anchor", builders: 4, revenueCents: 18000, costCents: 6000, marginCents: 12000 },
      ...Array.from({ length: 23 }, (_, index) => ({ id: ids.make("OrgId"), name: `Workspace ${index}`, slug: `workspace-${index}`, builders: 1 })),
    ],
    mismatch: false,
    inconsistentBill: false,
    changed: false,
    visits: new Set<string>(),
  }
  let signedIn = options.signedIn ?? true
  const design = options.unsharedRevision || options.publication
  const org = design || options.canonicalOrg ? designOrg : "tidewater"
  const approvals = approvalServer(org, "ProductionDeploy", 1500)
  const project = design ? designProject : "harbor"
  let userId = "mara"
  const createdAt = new Date().toISOString()
  const generation: { status: number; reply: { kind: string; person: string; org: string; through?: number } } = {
    status: 200,
    reply: { kind: "trial", person: userId, org },
  }
  const agents = {
    generation,
    unchanged: true,
    connections: [
      { id: "grant-a", clientId: "studio-a", name: "Studio CLI", scopes: ["openid", "mcp"], createdAt },
      { id: "grant-b", clientId: "studio-b", name: "Studio CLI", scopes: ["openid"], createdAt },
    ],
  }
  const passkeys = [{ id: "pk1", name: "MacBook Touch ID", userId, createdAt }]
  const deletion = { ask: ids.make("AskId"), verified: "", closed: false, wrongReceipt: false, status: 200, billing: false, requests: new Array<Record<string, unknown>>() }
  const sessions = ["MacBook Pro · Chrome", "iPhone · slop.tech", "Windows · Firefox"].map((userAgent, i) => ({
    id: `s${i}`, token: `device-${i}`, userId, userAgent, updatedAt: createdAt,
  }))
  const devices = {
    current: "s0", switchOnWrite: "", passkeyAt: Date.now() - 12 * 60_000,
    passkeyStatus: 200, reads: new Array<string>(),
    unchanged: false, status: 200, revocations: new Array<string>(), delays: new Array<Promise<void>>(),
  }
  const tablet = { id: "tablet", token: "sam-tablet", userId: "sam", userAgent: "Sam’s tablet", updatedAt: createdAt }
  const toolCalls: Array<{ readonly tool: string; readonly input: Record<string, unknown> }> = []
  const watches = new Set<string>()

  const organization = { name: "Tidewater Studio", role, phase: "Active", suspended: false, daysDeleted: 0 }
  const scenes: Record<string, unknown> = {
    [`org:${org}/identity/mara`]: organization,
    [`org:${org}/billing/`]: { spentCents: 4200, capCents: 20000, month: "December" },
    "project:tidewater/harbor/prd/": {
      sections: [
        {
          id: "deposits",
          title: "Deposits and refunds",
          body: "Guests pay a 25% deposit on booking.",
          version: 7,
          stories: [
            { spec: "payments", story: "s2", title: "Charge a deposit", drift: "prd", thread: "charge-deposit", specVersion: 1, rules: [] },
            {
              spec: "payments",
              story: "s4",
              title: "Refund a cancelled stay",
              drift: "prd",
              specVersion: 3,
              rules: [
                { id: "r1", title: "Refunds never exceed the deposit", state: "proved", checking: true, quint: "val noOverRefund = refunded <= deposit" },
                { id: "r2", title: "24-hour grace period returns 100%", state: "tested", quint: "val fullRefund = refund == deposit" },
                { id: "r3", title: "Late cancellation keeps fee", state: "failing" },
                { id: "r4", title: "Currency rounds down to cents", state: "unchecked" },
              ],
            },
            { spec: "payments", story: "s5", title: "Extend a booking", drift: "spec", specVersion: 2, rules: [] },
            { story: "1", title: "Story 1", drift: "prd", specVersion: 1, rules: [] },
          ],
        },
        {
          id: "berths",
          title: "Berths",
          body: "Assign vessels to berths by draft.",
          stories: [
            { spec: "berths", story: "s1", title: "Assign a berth", drift: "ok", rules: [{ id: "r5", title: "No double booking", state: "proved" }] },
          ],
        },
      ],
    },
    [`project:${org}/${project}/hosting/`]: { pushed: 1, production: 0, paused: false, stopped: false },
    [`project:${org}/${project}/review/review`]: {
      version: 2, approvals: 0, changes: 0,
      share,
      comments: [
        { n: 1, v: 2, x: 40, y: 30, by: "Nadia (Client)", text: "Make the deposit total bolder", state: "open", replies: [] },
      ],
    },
    "project:tidewater/harbor/hosting/ship": {
      web: {
        production: { version: "v12", url: "harbor.slop.example", state: "live" },
        previews: [{ version: "v13", title: "Grace period refund", url: `https://tenant.slop.tech/_slop/preview/${"a".repeat(64)}/${"b".repeat(40)}/`, state: "ok" }],
        deploys: [
          { v: "v12", what: "Berth calendar", minutesAgo: 60, live: true },
          { v: "v11", what: "Initial launch", minutesAgo: 400 },
        ],
        restorePoints: [{ id: "rp1", label: "Before v12 migration", minutesAgo: 65 }],
        services: [
          { kind: "postgres", state: "off", monthCents: 1500 },
          { kind: "redis", state: "off", monthCents: 700 },
          { kind: "service", state: "on", monthCents: 2000 },
        ],
        health: {
          requests: 14200,
          errors: 3,
          costCents: 840,
          logs: [{ at: "09:40", verb: "GET", path: "/api/berths", status: 200, ms: 18 }],
        },
      },
      targets: [
        {
          id: "ios",
          needs: [
            { id: "asc-key", label: "App Store Connect API key", done: false, upload: ".p8" },
            { id: "apple-dev", label: "Apple Developer membership", done: true, reused: true },
          ],
          builds: [{ n: 4, state: "ok", step: "In TestFlight", track: "TestFlight", rejected: "Demo account missing (Guideline 2.1)" }],
          testers: ["qa@tidewater.example"],
        },
        {
          id: "android",
          needs: [{ id: "play-key", label: "Play API access", done: true, reused: true }],
          builds: [{ n: 3, state: "ok", step: "In Play testing", track: "Play testing" }],
          testers: ["android-qa@tidewater.example"],
        },
        {
          id: "macos",
          needs: [{ id: "dev-id", label: "Developer ID certificate", done: true }],
          builds: [{ n: 2, state: "ok", step: "Notarized" }],
          testers: [],
          feedUrl: "https://releases.slop.example/harbor/macos/latest.json",
        },
        {
          id: "windows",
          needs: [{ id: "win-cert", label: "Code signing certificate", done: true }],
          builds: [{ n: 1, state: "ok", step: "Installer ready" }],
          testers: [],
          feedUrl: "https://releases.slop.example/harbor/windows/latest.json",
        },
      ],
    },
    "project:tidewater/harbor/builds/android": { platform: "Android", added: true, device: "NoDevice", paused: false, idle: 0, keptRecordings: 0 },
    "project:tidewater/harbor/builds/macos": { platform: "MacOs", added: true, device: "NoDevice", paused: false, idle: 0, keptRecordings: 0 },
    "project:tidewater/harbor/builds/linux": { platform: "Linux", added: true, device: "NoDevice", paused: false, idle: 0, keptRecordings: 0 },
    "project:tidewater/harbor/builds/ios": { added: true, platform: "Ios", device: "Live", idle: 480, keptRecordings: 1, paused: false },
    "project:tidewater/harbor/builds/windows": { added: true, platform: "Windows", device: "Live", idle: 10, keptRecordings: 1, paused: false },
    ...approvals.frames,
    [`org:${org}/approvals/mara`]: policy,
  }

  if (options.requirements) {
    scenes["thread:tidewater/harbor/main/chat/"] = {
      threads: [{
        id: "main", title: "Harbor plan", state: "waiting", mode: "plan", need: "Question",
        buildState: { requirements: options.requirements, phase: "waiting", currentStep: "Review", steps: [] },
        messages: [{ id: "plan", from: "agent", mode: "plan", kind: "question", text: options.requirements }],
      }],
    }
  }

  const handleFetch = (input: Parameters<typeof globalThis.fetch>[0], init?: Parameters<typeof globalThis.fetch>[1]): Response => {
    const rawUrl = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url
    const url = new URL(rawUrl, "https://slop.example")
    const path = url.pathname

    if (path === "/auth/get-session") {
      if (!signedIn) return jsonResponse({ error: "unauthorized" }, 401)
      return jsonResponse({ session: { id: userId === "mara" ? devices.current : tablet.id, passkeyAt: devices.passkeyAt }, user: { id: userId, name: userId === "mara" ? "Mara Okafor" : "Sam Lee", email: `${userId}@tidewater.example`, staff: true, role: "admin" } })
    }
    if (path === "/auth/organization/list") {
      if (!signedIn) return jsonResponse([], 401)
      return jsonResponse(options.staff === true ? [] : [{ id: org, slug: "tidewater", name: "Tidewater Studio", ...membership }])
    }
    if (path === "/api/v1/generation") {
      if (!signedIn || init?.credentials !== "include" || new Headers(init.headers).get("x-slop-person") !== userId) return jsonResponse({}, 403)
      if (url.searchParams.get("org") !== org || init.cache !== "no-store") return jsonResponse({}, 400)
      return jsonResponse(generation.reply, generation.status)
    }
    if (path === "/api/v1/staff/access" || path === "/api/v1/lists/orgs" || path === "/api/v1/staff/invites" || path === "/api/v1/staff/suspension" || path === "/api/v1/staff/logs" || path === "/api/v1/staff/orphans") {
      if (!signedIn || init?.credentials !== "include" || new Headers(init.headers).get("x-slop-person") !== userId) return jsonResponse({}, 403)
      if (path === "/api/v1/staff/access") return jsonResponse({ staff: staff.granted })
      if (!staff.granted) return jsonResponse({}, 403)
      if (path === "/api/v1/staff/orphans") {
        const headers = new Headers(init.headers)
        if (init.cache !== "no-store" || init.redirect !== "error" || headers.has("x-vibecloud-support")) return jsonResponse({}, 400)
        if ((init.method ?? "GET") === "GET") return jsonResponse({ complete: staff.complete, orphans: staff.orphans }, staff.status)
        if (typeof init.body !== "string" || init.method !== "POST" || !headers.has("idempotency-key") || headers.get("content-type") !== "application/json") return jsonResponse({}, 400)
        const action = decodeRequestBody(init.body)
        staff.deletions.push(action)
        const index = staff.orphans.findIndex((item) => item.id === action.id && item.id === action.container && item.org === action.org && item.project === action.project)
        if (index < 0) return jsonResponse({}, 409)
        if (staff.mismatch) return jsonResponse({ ...action, deleted: true, project: ids.make("ProjectId") })
        staff.orphans.splice(index, 1)
        return jsonResponse({ ...action, deleted: true })
      }
      if (path === "/api/v1/staff/logs") {
        if (typeof init.body !== "string" || init.method !== "POST" || !new Headers(init.headers).has("idempotency-key")) return jsonResponse({}, 400)
        const query = decodeRequestBody(init.body)
        staff.logs.push(query)
        const org = staff.organizations[0]
        const at = 1700000000000
        return jsonResponse({
          items: [{ at, position: query.before ? 1 : 2, category: "build", summary: query.before ? "Earlier check" : "Verified build", org: org.id, name: org.name }],
          ...(!query.before && { before: { at, position: 2 } }),
        })
      }
      if (path === "/api/v1/staff/suspension") {
        const headers = new Headers(init.headers)
        if (typeof init.body !== "string" || init.method !== "POST" || headers.has("x-vibecloud-support") || !headers.has("idempotency-key")) return jsonResponse({}, 400)
        const action = decodeRequestBody(init.body)
        staff.changes.push(action)
        const row = staff.organizations.find((item) => item.id === action.org)
        if (!row || !("suspended" in row) || row.name !== action.name || row.suspended === (action.kind === "suspend")) return jsonResponse({}, 409)
        row.suspended = action.kind === "suspend"
        return jsonResponse({ org: row.id, suspended: row.suspended })
      }
      if (path === "/api/v1/staff/invites") {
        if (typeof init.body !== "string" || init.method !== "POST" || !new Headers(init.headers).has("idempotency-key")) return jsonResponse({}, 400)
        const action = decodeRequestBody(init.body)
        if (action.kind === "issue") staff.invites.set("promo_test", { ...action, active: true, redemptions: 0, promotion: "promo_test" })
        if (action.kind === "revoke" && typeof action.promotion === "string") staff.invites.delete(action.promotion)
        return jsonResponse({ items: [...staff.invites.values()] })
      }
      const limit = Number(url.searchParams.get("limit"))
      const offset = Number(url.searchParams.get("offset"))
      const search = url.searchParams.get("q")?.toLowerCase()
      const matches = search ? staff.organizations.filter((org) => org.name.toLowerCase().includes(search)) : staff.organizations
      return jsonResponse({ kind: "orgs", limit, offset, items: matches.slice(offset, offset + limit) }, staff.status)
    }

    if (path.startsWith("/auth/")) {
      if (!signedIn || new Headers(init?.headers).get("x-slop-person") !== userId) return jsonResponse({ code: "ACCOUNT_CHANGED" }, 403)
      const body: Record<string, unknown> = typeof init?.body === "string" ? decodeRequestBody(init.body) : {}
      if (path === "/auth/passkey/list-user-passkeys" || path === "/auth/list-sessions") devices.reads.push(path)
      if (path === "/auth/passkey/list-user-passkeys") return jsonResponse(passkeys.filter((key) => key.userId === userId), devices.passkeyStatus)
      if (path === "/auth/account/deletion") {
        const item = { id: org, name: organization.name }
        const closed = membership.soleOwner && deletion.closed ? [item] : []
        const close = !closed.length && membership.soleOwner && membership.soleMember && !organization.suspended && !deletion.billing ? [item] : []
        const blocked = membership.soleOwner && !closed.length && !close.length ? [{ ...item, suspended: organization.suspended, billing: deletion.billing }] : []
        const email = `${userId}@tidewater.example`
        const passkey = deletion.verified !== devices.current
        if (init?.cache !== "no-store" || init.credentials !== "include" || init.redirect !== "error") return jsonResponse({}, 400)
        if (init.method !== "POST") return jsonResponse({ person: userId, email, session: devices.current, close, closed, blocked, passkey, ask: deletion.ask })
        deletion.requests.push(body)
        if (new Headers(init.headers).get("x-slop-session") !== devices.current || passkey || blocked.length ||
          String(body.email).toLowerCase() !== email || JSON.stringify(body.close) !== JSON.stringify(close.map(({ id }) => id))) return jsonResponse({}, 403)
        if (deletion.wrongReceipt) return jsonResponse({ deleted: true, person: "sam" })
        if (deletion.status !== 200) return jsonResponse({ deleted: true, person: userId }, deletion.status)
        signedIn = false
        sessions.splice(0)
        return jsonResponse({ deleted: true, person: userId })
      }
      if (path === "/auth/agent-connections") return jsonResponse({ connections: agents.connections })
      if (path === "/auth/agent-connections/disconnect" && init?.method === "POST") {
        const index = agents.connections.findIndex((connection) => connection.id === body.id)
        if (index < 0) return jsonResponse({}, 404)
        if (!agents.unchanged) agents.connections.splice(index, 1)
        return jsonResponse({ success: true })
      }
      if (path === "/auth/list-sessions") return jsonResponse(userId === "mara" ? sessions : [tablet], devices.status)
      if (path === "/auth/passkey/generate-authenticate-options") return jsonResponse({ challenge: "Y2hhbGxlbmdl", allowCredentials: [{ id: "cGsx" }] })
      if (path === "/auth/passkey/verify-authentication" && body.response) {
        const ask = new Headers(init?.headers).get("x-vibecloud-ask")
        if (ask === deletion.ask && passkeys.length) {
          devices.current = "s1"
          deletion.verified = devices.current
        } else if (ask && !approvals.verify(ask)) return jsonResponse({}, 403)
        devices.passkeyAt = Date.now()
        return jsonResponse({ user: { id: userId } })
      }
      if (path === "/auth/passkey/generate-register-options") return jsonResponse({
        challenge: "Y2hhbGxlbmdl", rp: { name: "slop.tech" },
        user: { id: "bWFyYQ", name: "mara@tidewater.example", displayName: "Mara" },
        pubKeyCredParams: [{ type: "public-key", alg: -7 }],
      })
      if (path === "/auth/passkey/verify-registration" && body.response) {
        const key = { id: "pk2", name: "YubiKey 5", userId, createdAt }
        passkeys.push(key)
        return jsonResponse(key)
      }
      if (path === "/auth/passkey/delete-passkey" && passkeys.length > 1) {
        if (new Headers(init?.headers).get("x-slop-session") !== devices.current) return jsonResponse({ code: "ACCOUNT_CHANGED" }, 403)
        const target = passkeys.findIndex((key) => key.id === body.id)
        if (target < 0) return jsonResponse({}, 404)
        passkeys.splice(target, 1)
        return jsonResponse({ status: true })
      }
      if (path === "/auth/revoke-session" || path === "/auth/revoke-other-sessions") {
        if (devices.switchOnWrite) {
          devices.current = devices.switchOnWrite
          devices.switchOnWrite = ""
        }
        if (new Headers(init?.headers).get("x-slop-session") !== devices.current) return jsonResponse({ code: "ACCOUNT_CHANGED" }, 403)
        devices.revocations.push(path)
      }
      if (path === "/auth/revoke-session") {
        const target = sessions.findIndex((session) => session.token === body.token)
        if (target <= 0) return jsonResponse({}, 404)
        if (!devices.unchanged) sessions.splice(target, 1)
        return jsonResponse({ status: true })
      }
      if (path === "/auth/revoke-other-sessions") {
        if (!devices.unchanged) sessions.splice(1)
        return jsonResponse({ status: true })
      }
      if (path === "/auth/sign-out") {
        signedIn = false
        sessions.splice(0, 1)
        return jsonResponse({ success: true })
      }
    }

    if (path.startsWith("/api/v1/tools/")) {
      const person = new Headers(init?.headers).get("x-slop-person")
      if (person !== null && (!signedIn || person !== userId)) return jsonResponse({ error: "unauthorized" }, 401)
      const tool = decodeURIComponent(path.slice("/api/v1/tools/".length))
      const body: Record<string, unknown> = typeof init?.body === "string" ? decodeRequestBody(init.body) : {}
      if (!webRequest(init?.method, tool, body)) return jsonResponse({}, 400)
      toolCalls.push({ tool, input: body })

      if (tool === "identity_openSupportView") {
        const headers = new Headers(init?.headers)
        const idem = headers.get("idempotency-key")
        if (!signedIn || !staff.granted || !idem || headers.get("x-slop-person") !== userId || headers.get("x-vibecloud-support") !== "1") return jsonResponse({}, 403)
        const row = staff.organizations.find((item) => item.id === body.org)
        if (!row) return jsonResponse({}, 404)
        if (staff.changed && staff.visits.has(idem)) return jsonResponse({}, 409)
        staff.visits.add(idem)
        return jsonResponse({ kind: "done", seq: staff.visits.size, value: {
          org: staff.mismatch ? ids.make("OrgId") : row.id, name: row.name, builders: row.builders, suspended: false, plan: "Trial",
          ...(staff.inconsistentBill ? { billCents: 1200, planChargedCents: 0, cashSpentCents: 600 } : {}),
          stopped: false, freePromptsUsed: 8, freeSecondsUsed: 61,
          projects: [{ id: "delta", name: "Project Delta", running: 4, waiting: 1, leases: 2, usage: { project: "delta", calls: 12, prompts: 8, tokens: 150, seconds: 61, charged: 28 } }],
          ...(JSON.stringify(body.activity) === JSON.stringify({ through: 400, offset: 5 })
            ? { activity: [{ id: "earlier", summary: "Updated a thread", occurredAt: 300 }] }
            : { activity: [{ id: "later", summary: "Requested a merge", occurredAt: 400 }], older: { through: 400, offset: 5 } }),
        } })
      }
      if (tool === "builds_readTarget") {
        const { org, project, key, target } = body
        if (typeof org !== "string" || typeof project !== "string" || typeof key !== "string" || typeof target !== "string") {
          return jsonResponse({ error: "Invalid device target" }, 400)
        }
        const state = scenes[`project:${org}/${project}/builds/${key}`]
        const metadata = key === "windows"
          ? { org, project, key: windows.target, activeDeviceSessionId: "mac-2", lastRecordingUrl: "https://r2.slop.example/rec-2.mp4" }
          : { org, project, key, activeDeviceSessionId: "sim-1", lastRecordingUrl: "https://r2.slop.example/rec-1.mp4" }
        const current = nativeTarget(key, target, state, metadata)
        if (key === "windows") current.storeFile.version = windows.version
        return jsonResponse({ kind: "done", seq: 1, value: { ...current, deviceConfigured: true, deviceAvailable: true } })
      }

      if (tool === "hosting_readHosting") {
        return jsonResponse({ kind: "done", seq: 1, value: {
          app: {
            production: 12, shipped: [11, 12], previews: { 1: { state: "Live" } }, domain: domain.state, hostname: "book.tidewater.example", paused: false, stopped: false,
            engine: "Sqlite", service: "Running", fees: ["ServiceFee"],
          },
          customDomainsAvailable: false,
          customDomain: { hostname: "book.tidewater.example", status: domain.status, records: [{ type: "CNAME", name: "book.tidewater.example", value: "apps.slop.example" }] },
          previewDays: 7,
          logRetentionDays: 90,
          providerSetup,
          quotes: { postgres: { ...starterQuote, resource: "PostgresFee" }, service: serviceQuote },
        } })
      }

      if (tool === "review_readReview") {
        if (body.org !== org || body.project !== project || body.link !== share.link) return jsonResponse({}, 409)
        const current = options.publication?.current ?? publishedReview
        if (current === "unavailable") return jsonResponse({ kind: "refused", why: { kind: "Rejected", event: "reviewUnavailable" } }, 503)
        return jsonResponse({ kind: "done", seq: 0, value: current === "missing" ? { linkOpens: false } : { linkOpens: true, ...current } })
      }
      if (tool === "review_stopSharing" && body.link === share.link) {
        publishShare("")
        return jsonResponse({ kind: "done", seq: 0, value: { linkOpens: false } })
      }
      if (tool === "review_setExpiry" && share.on && body.link === share.link) {
        share.expired = false
        share.expiresAt = Date.now() + 7 * 86_400_000
        publishShare(share.link)
        return jsonResponse({ kind: "done", seq: 1, value: { linkOpens: true, link: share.link } })
      }
      if (tool === "review_share") return jsonResponse({ kind: "done", seq: 1, value: { linkOpens: true, link: sharedLink } })
      if (tool === "review_openLink" || tool === "review_joinReview" || tool === "review_approve" ||
          tool === "review_changeVerdict" || tool === "review_comment" || tool === "review_reply") {
        if (body.link === endedLink) return jsonResponse({ kind: "refused", why: { kind: "Rejected", event: tool } }, 409)
        if (body.link === protectedLink && body.password !== reviewPassword && body.grant !== privateAccess.grant) {
          if (tool !== "review_openLink") return jsonResponse({ kind: "refused", why: { kind: "Rejected", event: "reviewGrantExpired" } }, 403)
          return jsonResponse({ kind: "done", seq: 0, value: { passwordRequired: true } })
        }
        if (tool === "review_joinReview" && typeof body.name === "string") reviewer = { name: body.name, subscribed: !!body.email }
        if (tool === "review_approve" && reviewer) reviewer.verdict = "approved"
        return jsonResponse({
          kind: "done",
          seq: 1,
          value: {
            project: "Harbor Booking",
            ...(body.link === protectedLink && { grant: privateAccess.grant, reviewerKey: privateAccess.visitor, fileGrantExpiresAt: privateAccess.fileGrantExpiresAt }),
            me: reviewer,
            versions: [{ n: 2, minutesAgo: 5, url: body.link === invalidPreviewLink ? "https://tidewater--harbor--t2.preview.slop.tech" : `https://tenant.slop.tech/_slop/review/${"c".repeat(64)}/${"b".repeat(40)}/` }],
            comments: [{ n: 1, v: 2, x: 40, y: 30, by: "Mara", text: "Check mobile spacing", state: "open", replies: [] }],
            since: { versions: [2], fixed: [1] },
          },
        })
      }
      if (tool.startsWith("approvals_")) {
        const headers = new Headers(init?.headers)
        const result = approvals.handle(tool, body, headers.get("x-vibecloud-ask"), headers.get("idempotency-key"))
        return jsonResponse(result.reply, result.status)
      }
      if (tool === "chat_startThread" && options.refuseBuild) return jsonResponse({ kind: "refused", why: { kind: "NoLease" } }, 409)
      if (tool === "prd_sendToAgent") return jsonResponse({ kind: "done", seq: 1, value: { thread: "t-prd" } })
      if (tool === "review_sendToAgent") return jsonResponse({ kind: "done", seq: 1, value: { thread: "t-rev" } })
      return jsonResponse({ kind: "done", seq: toolCalls.length, value: { ok: true } })
    }

    if (path === "/api/v1/lists/projects") {
      return jsonResponse({ seq: 1, state: { projects: [{ id: project, name: "Harbor Booking", running: 1, waiting: 0 }] } })
    }
    if (path === "/api/v1/lists/waiting") return jsonResponse({ kind: "waiting", org: url.searchParams.get("org"), person: url.searchParams.get("person"), items: [] })
    if (path === "/api/v1/lists/running") return jsonResponse({ seq: 1, state: { running: [] } })
    if (path === "/api/v1/lists/sections") return jsonResponse({ seq: 1, state: { sections: [] } })

    if (path === "/api/v1/watch") {
      const sub = url.searchParams.get("sub") ?? ""
      watches.add(sub)
      if (sub === `list:${org}:waiting` || (sub === `list:${org}:projects` && role !== "Billing")) return sseResponse()
      if (Object.hasOwn(scenes, sub)) {
        return sseResponse((send) => {
          let seq = 0
          const publish = (previews?: Previews) => {
            const rows = previews && [{ kind: "hosting_detail", previews }]
            const frame = { seq: ++seq, state: scenes[sub], rows }
            send(`event: frame\ndata: ${JSON.stringify({ sub, frame })}\n\n`)
          }
          if (sub === `project:${org}/${project}/prd/`) {
            publishPrd = (sections, orphans) => {
              scenes[sub] = { sections, orphans }
              publish()
            }
          }
          if (sub === `project:${org}/${project}/review/review`) {
            publishShare = (link) => {
              share.link = link
              share.on = !!link
              publish()
            }
          }
          if (sub !== `project:${org}/${project}/hosting/`) return publish()
          publishPreviews = publish
          publish(options.previews ?? (options.unsharedRevision ? [currentPreview, alternatePreview] : [currentPreview]))
        })
      }
      return sseResponse((send) => send(`event: forbidden\ndata: ${JSON.stringify({ sub })}\n\n`), false)
    }

    return jsonResponse({ error: "not found" }, 404)
  }

  const fetcher: typeof globalThis.fetch = async (input, init) => {
    if (typeof input === "string" && input.includes("/api/v1/lists/orgs?")) await options.directoryReady
    const response = handleFetch(input, init)
    if (typeof input === "string" && input.endsWith("/api/v1/tools/review_readReview")) await options.publication?.delay
    if (typeof input === "string" && input.endsWith("/api/v1/tools/review_reply")) await privateAccess.replyDelays.shift()
    if (typeof input === "string" && input.endsWith("/api/v1/staff/access")) await staff.accessDelays.shift()
    if (typeof input === "string" && input.endsWith("/auth/list-sessions")) await devices.delays.shift()
    return response
  }
  return {
    fetcher, toolCalls, watches, passkeys, sessions, devices, staff, agents, membership, organization, windows, serviceQuote, providerSetup, domain, privateAccess,
    deletion,
    switchAccount: () => {
      userId = "sam"
      scenes[`org:${org}/identity/sam`] = scenes[`org:${org}/identity/mara`]
    },
    publishPreviews: (previews: Previews) => publishPreviews(previews),
    publishPrd: (sections: unknown[], orphans: unknown[] = []) => publishPrd(sections, orphans),
    publishShare: (link: string) => publishShare(link),
  }
}

const mountApp = (to: string, options: ServerOptions = {}) => {
  const server = makeServer(options)
  const layer = Layer.mergeAll(
    makeHttpSession({
      baseUrl: "https://slop.example", fetch: server.fetcher,
      createPasskey: () => Promise.resolve({
        id: "pk2", rawId: "cGsy", type: "public-key", authenticatorAttachment: "platform",
        response: { attestationObject: "dGVzdA", clientDataJSON: "dGVzdA", transports: ["internal"] },
      }),
    }),
    makeHttpTransport({ baseUrl: "https://slop.example", fetch: server.fetcher, initialBackoffMs: 10, maxBackoffMs: 20 }),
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
  return { server, text, shows, close }
}

const setInput = (el: HTMLInputElement | HTMLTextAreaElement, value: string) => {
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  act(() => {
    Reflect.set(proto, "value", value, el)
    el.dispatchEvent(new Event("input", { bubbles: true }))
  })
}

const setSelect = (el: HTMLSelectElement, value: string) => {
  act(() => {
    Reflect.set(HTMLSelectElement.prototype, "value", value, el)
    el.dispatchEvent(new Event("change", { bubbles: true }))
  })
}

const clickByText = (label: string) => {
  const el = [...document.querySelectorAll<HTMLElement>("button")].find((node) => node.textContent?.trim() === label)
  if (!el) assert.fail(`no button "${label}"`)
  act(() => el.click())
}

it(`PRD screen edits sections, shows bidirectional links, drift badges, rule status counts, Quint viewer, and sends an existing story to its update thread (spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"; spec/prd/index.md, "Story: See whether each rule holds")`, async () => {
  const page = mountApp("/tidewater/harbor/prd/deposits?story=s4")
  await page.shows("Deposits and refunds")
  await page.shows("PRD ahead")
  await page.shows("Story out of date")
  await page.shows("1 failing")
  await page.shows("1 proved")
  await page.shows("1 tested")
  await page.shows("1 unchecked")
  assert.isNotNull(document.querySelector('ul[aria-label="Rules of Refund a cancelled stay"]'))
  await page.shows("spec/payments/index.md · s4")
  await page.shows("1 failing · Checking · 1 of 4 proved")
  const rules = document.querySelector('ul[aria-label="Rules of Refund a cancelled stay"]') ?? assert.fail("no rule list")
  assert.equal(rules.getAttribute("data-story"), 'spec/prd/index.md, "Story: See whether each rule holds"')
  const first = rules.querySelector("li") ?? assert.fail("no proof")
  assert.include(first.textContent ?? "", "Proved")
  assert.include(first.textContent ?? "", "Checking")
  assert.include(rules.lastElementChild?.textContent ?? "", "Not checked")
  const toggle = first.querySelector('button[aria-label="Quint for Refunds never exceed the deposit"]') ?? assert.fail("no rule toggle")
  assert.equal(toggle.getAttribute("aria-expanded"), "false")
  assert.isNull(rules.querySelector("code"))
  clickByText("Quint")
  await page.shows("noOverRefund")
  assert.equal(toggle.getAttribute("aria-expanded"), "true")
  assert.notInclude(page.text(), "fullRefund")
  clickByText("Quint")
  assert.isNull(rules.querySelector("code"))

  const editButtons = [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent?.trim() === "Edit")
  act(() => editButtons[0]?.click())
  const area = document.querySelector<HTMLTextAreaElement>("#prd-edit-deposits") ?? assert.fail("no prd textarea")
  const save = area.form?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? assert.fail("no section save")
  assert.equal(save.textContent?.trim(), "Save")
  assert.equal(save.dataset.story, 'spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"')
  assert.equal(save.dataset.quint, "editPrd")
  assert.isTrue(save.disabled)
  setInput(area, `  ${area.value}  `)
  assert.isTrue(save.disabled)
  act(() => area.form?.requestSubmit())
  assert.isFalse(page.server.toolCalls.some((c) => c.tool === "prd_editPrd"))
  setInput(area, "Guests pay a 30% deposit on booking.")
  assert.isFalse(save.disabled)
  clickByText("Save")
  await waitForUi(() => assert.isTrue(page.server.toolCalls.some((c) => c.tool === "prd_editPrd")))
  await page.shows("Saved Deposits and refunds")

  clickByText("Update story")
  await waitForUi(() => assert.deepEqual(page.server.toolCalls.find((c) => c.tool === "prd_sendToAgent")?.input, {
    org: "tidewater", project: "harbor", section: "deposits", id: 4, expectedVersion: 7, expectedSpecVersion: 3,
  }))
  await page.close()

  const update = mountApp("/tidewater/harbor/prd/deposits?story=s5")
  await update.shows("Extend a booking")
  await update.shows("PRD out of date")
  await update.shows("spec/payments/index.md · s5")
  await update.shows("No rule results")
  assert.isNull(document.querySelector('ul[aria-label="Rules of Extend a booking"]'))
  assert.isNull(document.querySelector('[aria-label="0 proved, 0 tested, 0 failing, 0 unchecked"]'))
  clickByText("Add to PRD")
  const revision = document.querySelector<HTMLTextAreaElement>("#prd-edit-deposits") ?? assert.fail("no PRD draft")
  const confirm = revision.form?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? assert.fail("no section confirmation")
  assert.equal(confirm.textContent?.trim(), "Confirm wording")
  assert.equal(confirm.dataset.quint, "catchUpPrd")
  assert.isFalse(confirm.disabled)
  const body = "Guests pay a 25% deposit and can extend by one night."
  setInput(revision, body)
  clickByText("Save")
  const target = { org: "tidewater", project: "harbor", section: "deposits", id: 5, expectedVersion: 7, expectedSpecVersion: 2 }
  await waitForUi(() => assert.deepEqual(update.server.toolCalls.find((c) => c.tool === "prd_catchUpPrd")?.input, { ...target, body }))
  await update.close()

  const unlinked = mountApp("/tidewater/harbor/prd/deposits?story=1")
  await unlinked.shows("Story 1")
  await unlinked.shows("No rule results")
  assert.notInclude(unlinked.text(), "spec/")
  clickByText("Edit story")
  const placeholder = await waitForUi(() => document.querySelector<HTMLInputElement>("#prd-title") ?? assert.fail("no story title"))
  const empty = document.querySelector<HTMLTextAreaElement>("#prd-body") ?? assert.fail("no story text")
  assert.equal(placeholder.value, "Story 1")
  assert.equal(empty.value, "")
  setInput(placeholder, "Change a booking")
  setInput(empty, "Guests can move a booking up to one week ahead.")
  assert.isFalse(document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]')?.disabled)
  clickByText("Cancel")
  assert.isFalse(unlinked.server.toolCalls.some(({ tool }) => tool === "prd_editSpec"))
  clickByText("Update story")
  await waitForUi(() => assert.isTrue(unlinked.server.toolCalls.some((c) => c.tool === "prd_sendToAgent" && c.input.id === 1)))
  await unlinked.close()
})

it(`Billing reads the saved Plan and follows rule links without Chat or editing access (spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"; spec/prd/index.md, "Story: See whether each rule holds")`, async () => {
  const page = mountApp("/tidewater/harbor/prd", { role: "Billing", requirements: "## Private proposal\nOnly visible in Chat." })
  const readOnly = () => {
    assert.notInclude(page.text(), "Private proposal")
    assert.notInclude(page.text(), "Billing members manage payments for projects")
    assert.isNull(document.querySelector('a[href^="/tidewater/harbor/chat"], a[href^="/tidewater/harbor/design"], a[href^="/tidewater/harbor/build"]'))
    assert.isNull(document.querySelector("main form"))
    const controls = [...document.querySelectorAll("main article button")].map((button) => button.textContent?.trim())
    assert.deepEqual(controls.filter((label) => label !== "Rules" && label !== "Quint"), [])
  }
  await page.shows("Product requirements")
  await page.shows("Guests pay a 25% deposit on booking.")
  await page.shows("PRD out of date")
  await page.shows("Story out of date")
  readOnly()
  const refund = document.querySelector<HTMLAnchorElement>('a[href="/tidewater/harbor/prd/deposits?story=s4"]') ?? assert.fail("no refund story link")
  act(() => refund.click())
  await page.shows("spec/payments/index.md · s4")
  readOnly()
  clickByText("Quint")
  await page.shows("noOverRefund")
  const full = document.querySelector<HTMLAnchorElement>('a[href="/tidewater/harbor/prd"]') ?? assert.fail("no full plan link")
  act(() => full.click())
  await page.shows("Assign a berth")
  assert.notInclude(page.text(), "noOverRefund")
  const rule = { id: "r1", title: "Refunds require confirmation", state: "unchecked", quint: "val confirmed = approved" }
  const publish = (rules: unknown[]) => act(() => page.server.publishPrd([{
    id: "deposits", title: "Deposits and refunds", body: "Check before refunding.", version: 8,
    stories: [{ spec: "spec/payments/index.md", story: "s4", title: "Refund a cancelled stay", specVersion: 4, drift: "spec", rules }],
  }]))
  publish([{ ...rule, checking: true }])
  await page.shows("Checking · 0 of 1 proved")
  await page.shows(rule.title)
  assert.notInclude(page.text(), "Not checked")
  assert.notInclude(page.text(), "1 failing")
  assert.notInclude(page.text(), "noOverRefund")
  const revised = document.querySelector<HTMLAnchorElement>('a[href="/tidewater/harbor/prd/deposits?story=s4"]') ?? assert.fail("no revised story")
  act(() => revised.click())
  await page.shows("spec/payments/index.md · s4")
  assert.notInclude(page.text(), "spec/spec/")
  publish([rule])
  await page.shows("Not checked")
  assert.notInclude(page.text(), "Checking")
  publish([{ ...rule, state: "tested" }])
  await page.shows("1 tested")
  assert.include(page.text(), "0 of 1 proved")
  assert.notInclude(page.text(), "Not checked")
  clickByText("Quint")
  await page.shows("val confirmed")
  publish([])
  await page.shows("No rule results")
  assert.notInclude(page.text(), "val confirmed")
  assert.notInclude(page.text(), "of 1 proved")
  assert.isNull(document.querySelector('[aria-label^="Rules of"]'))
  readOnly()
  act(() => page.server.publishPrd([
    { id: "arrival", title: "Arrival", body: "Guests check in at the desk.", version: 2, stories: [] },
  ], [
    { id: "deposits", version: 8, stories: [{ story: "4", title: "Refund a cancelled stay", body: "Verify the booking code.", specVersion: 3 }] },
  ]))
  await page.shows("No story yet")
  await page.shows("Verify the booking code.")
  readOnly()
  assert.isTrue(page.server.watches.has("project:tidewater/harbor/prd/"))
  assert.deepEqual([...page.server.watches].filter((sub) => sub.startsWith("thread:") || sub.includes("/chat/")), [])
  assert.deepEqual(page.server.toolCalls, [])
  await page.close()
})

it(`Builders write linked stories, retain stale edits, and reconnect orphan stories without starting a generation (spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"; spec/prd/index.md, "Story: See whether each rule holds")`, async () => {
  const page = mountApp("/tidewater/harbor/prd", { requirements: "## Arrivals\nProposed arrival plan." })
  await page.shows("Review full plan")
  await page.shows("Deposits and refunds")
  const section = { id: "plan-arrivals", title: "Saved arrivals", body: "Help guests check in.", version: 4 }
  const base = { org: "tidewater", project: "harbor", section: section.id, expectedVersion: 4 }
  const story = { title: "Check in", body: "A guest checks in with a booking code." }
  const linked = { ...story, story: "8", specVersion: 1, drift: "ok", rules: [] }
  const open = async (button: string) => {
    clickByText(button)
    const title = await waitForUi(() => document.querySelector<HTMLInputElement>("#prd-title") ?? assert.fail("no title field"))
    const body = document.querySelector<HTMLTextAreaElement>("#prd-body") ?? assert.fail("no text field")
    const save = document.querySelector<HTMLButtonElement>('[role="dialog"] button[type="submit"]') ?? assert.fail("no save button")
    const approve = [...document.querySelectorAll("button")].find((node) => node.textContent === "Review full plan")
    assert.isTrue(approve?.disabled)
    assert.notInclude(page.text(), "Approve plan & build")
    return { title, body, save }
  }
  const submit = async (button: string, tool: string, input: Record<string, unknown>) => {
    clickByText(button)
    await waitForUi(() => {
      assert.deepEqual(page.server.toolCalls.at(-1), { tool, input })
      assert.isNull(document.querySelector("#prd-title"))
    })
  }

  act(() => page.server.publishPrd([{ ...section, stories: [] }]))
  await page.shows("Write the story")
  assert.isNotNull(document.querySelector('a[href="/tidewater/harbor/prd/plan-arrivals"]'))
  const savedLink = document.querySelector<HTMLAnchorElement>('a[href="/tidewater/harbor/prd/~plan-arrivals"]') ?? assert.fail("no saved section link")
  act(() => savedLink.click())
  await waitForUi(() => assert.notInclude(page.text(), "Proposed arrival plan."))
  await page.shows("Write the story")
  await page.shows("Review full plan")
  assert.notInclude(page.text(), "Approve plan & build")
  clickByText("Review full plan")
  const review = await waitForUi(() => document.querySelector('[role="dialog"]') ?? assert.fail("Missing proposal"))
  assert.include(review.textContent ?? "", "Proposed arrival plan.")
  assert.include(review.textContent ?? "", "Approve plan & build")
  clickByText("Cancel")
  const first = await open("Write the story")
  assert.isTrue(first.save.disabled)
  setInput(first.title, story.title)
  setInput(first.body, story.body)
  await submit("Save story", "prd_writeStory", { ...base, ...story })
  act(() => page.server.publishPrd([{ ...section, stories: [linked] }]))
  await page.shows(story.body)
  await page.shows("No rule results")
  assert.isNull(document.querySelector('[aria-label^="Rules of"]'))

  const another = await open("Add story")
  const extra = { title: "Late arrivals", body: "Notify the harbor when a guest is late." }
  setInput(another.title, extra.title)
  setInput(another.body, extra.body)
  await submit("Save story", "prd_writeStory", { ...base, ...extra })

  const edit = await open("Edit story")
  assert.equal(edit.title.value, story.title)
  assert.equal(edit.body.value, story.body)
  const revision = { title: "Verify arrivals", body: "Confirm each guest’s booking code at the desk." }
  setInput(edit.title, revision.title)
  setInput(edit.body, revision.body)
  act(() => page.server.publishPrd([{ ...section, stories: [{ ...linked, specVersion: 2, body: "A concurrent revision.", drift: "spec" }] }]))
  await page.shows("Copy your draft")
  assert.isTrue(edit.save.disabled)
  assert.equal(edit.title.value, revision.title)
  assert.equal(edit.body.value, revision.body)
  clickByText("Copy your draft")
  await page.shows("Copied")
  assert.equal(await navigator.clipboard.readText(), `${revision.title}\n\n${revision.body}`)
  assert.isTrue(edit.save.disabled)
  clickByText("Cancel")
  assert.isFalse(page.server.toolCalls.some(({ tool }) => tool === "prd_editSpec"))
  const current = await open("Edit story")
  assert.equal(current.body.value, "A concurrent revision.")
  setInput(current.title, revision.title)
  setInput(current.body, revision.body)
  await submit("Save story", "prd_editSpec", { ...base, ...revision, id: 8, expectedSpecVersion: 2 })

  act(() => page.server.publishPrd([], [{
    id: section.id, version: 5, stories: [{ ...revision, story: "8", specVersion: 3 }, { ...extra, story: "11", specVersion: 1 }],
  }]))
  await page.shows("Stories with no PRD section")
  await page.shows(revision.body)
  await page.shows(extra.body)
  assert.lengthOf([...document.querySelectorAll("button")].filter((el) => el.textContent === "Write the section"), 1)
  const restore = await open("Write the section")
  setInput(restore.title, section.title)
  setInput(restore.body, section.body)
  await submit("Save section", "prd_writeSection", { ...base, expectedVersion: 5, title: section.title, body: section.body })
  act(() => page.server.publishPrd([{ ...section, version: 6, stories: [
    { ...linked, ...revision, drift: "both", specVersion: 3 }, { ...linked, ...extra, story: "11", drift: "prd" },
  ] }]))
  await page.shows("2 stories out of date")
  await page.shows("Story out of date · PRD out of date")
  assert.notInclude(page.text(), "Stories with no PRD section")
  assert.isFalse(page.server.toolCalls.some(({ tool }) => tool === "prd_sendToAgent" || tool.startsWith("chat_")))
  await page.close()
})

it(`Design screen and bare Client Review surface handle versions, share links, comments, verdicts, and ended links (spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client")`, async () => {
  const publication: Publication = { current: publishedReview }
  const design = mountApp(`/tidewater/${designProject}/design`, { publication })
  await design.shows(`${globalThis.location.origin}/r/${sharedLink}`)
  await design.shows("opened 3 times")
  await design.shows("Make the deposit total bolder")
  const frame = document.querySelector<HTMLIFrameElement>('iframe[title="Prototype version 2"]') ?? assert.fail("no prototype frame")
  assert.strictEqual(frame.getAttribute("src"), `https://tenant.slop.tech/_slop/preview/${"a".repeat(64)}/${"b".repeat(40)}/`)
  assert.strictEqual(frame.getAttribute("sandbox"), "allow-scripts allow-forms")
  assert.strictEqual(frame.getAttribute("referrerpolicy"), "no-referrer")

  const pin = document.querySelector<HTMLButtonElement>('button[aria-label="Comment 1"]') ?? assert.fail("no comment pin")
  act(() => pin.click())
  await design.shows("Send to agent")
  clickByText("No change needed")
  await waitForUi(() => assert.isTrue(design.server.toolCalls.some((c) => c.tool === "review_markNoChangeNeeded")))
  await design.close()

  const changed = mountApp(`/tidewater/${designProject}/design`, { unsharedRevision: true })
  const enable = await waitForUi(() => document.querySelector<HTMLButtonElement>("#design-share") ?? assert.fail("no share switch"))
  act(() => enable.click())
  await waitForUi(() => assert.deepEqual(changed.server.toolCalls.find((c) => c.tool === "review_share")?.input, {
    org: designOrg, project: designProject, threadId: designThread, sha: designSha,
  }))
  await changed.close()

  const secured = mountApp(`/tidewater/${designProject}/design`, { unsharedRevision: true })
  await secured.shows("Password (optional)")
  const password = await waitForUi(() => document.querySelector<HTMLInputElement>("#share-password") ?? assert.fail("no password input"))
  setInput(password, reviewPassword)
  act(() => document.querySelector<HTMLButtonElement>("#design-share")?.click())
  await waitForUi(() => assert.deepEqual(secured.server.toolCalls.find((c) => c.tool === "review_share")?.input, {
    org: designOrg, project: designProject, threadId: designThread, sha: designSha, password: reviewPassword,
  }))
  await secured.close()

  const switched = mountApp(`/tidewater/${designProject}/design`, { unsharedRevision: true })
  const previous = await waitForUi(() => document.querySelector<HTMLInputElement>("#share-password") ?? assert.fail("no password input"))
  setInput(previous, reviewPassword)
  switched.server.switchAccount()
  act(() => document.querySelector<HTMLButtonElement>("#design-share")?.click())
  await waitForUi(() => assert.strictEqual(document.querySelector<HTMLInputElement>("#share-password")?.value, ""))
  assert.isFalse(switched.server.toolCalls.some((c) => c.tool === "review_share"))
  act(() => document.querySelector<HTMLButtonElement>("#design-share")?.click())
  await waitForUi(() => assert.deepEqual(switched.server.toolCalls.find((c) => c.tool === "review_share")?.input, {
    org: designOrg, project: designProject, threadId: designThread, sha: designSha,
  }))
  await switched.close()

  const reviewPath = `/${designOrg}/${designProject}/design?view=review`
  const pinned = `thread=${designThread}&revision=${designSha}`
  const designUrl = currentPreview.previewUrl
  const alternateUrl = alternatePreview.previewUrl
  const previews = mountApp(`${reviewPath}&${pinned}&section=deposits&story=s4`, { unsharedRevision: true })
  const version = await waitForUi(() => document.querySelector<HTMLSelectElement>("#design-version") ?? assert.fail("no preview selector"))
  assert.strictEqual(version.value, designThread)
  const original = document.querySelector("iframe") ?? assert.fail("no running preview")
  const renewed = { ...currentPreview, previewUrl: designUrl.replace("a".repeat(64), "a".repeat(32) + "e".repeat(32)) }
  act(() => previews.server.publishPreviews([renewed]))
  await waitForUi(() => assert.lengthOf(version.options, 1))
  assert.isTrue(original.isConnected)
  assert.strictEqual(original.getAttribute("src"), designUrl)
  act(() => previews.server.publishPreviews([renewed, alternatePreview]))
  await waitForUi(() => assert.lengthOf(version.options, 2))
  setSelect(version, alternateThread)
  await waitForUi(() => assert.strictEqual(document.querySelector("iframe")?.getAttribute("src"), alternateUrl))
  const edit = [...document.querySelectorAll("a")].find((link) => link.textContent === "Edit with Chat") ?? assert.fail("no edit link")
  act(() => edit.click())
  await waitForUi(() => assert.deepStrictEqual(Object.fromEntries(new URLSearchParams(window.location.search)), {
    view: "edit", thread: alternateThread, revision: alternateSha,
  }))
  assert.strictEqual(window.location.pathname, `/${designOrg}/${designProject}/design`)
  await previews.close()

  const recover = async (path: string, url?: string) => {
    const link = await waitForUi(() => document.querySelector<HTMLAnchorElement>(`main a[href="${path}"]`) ?? assert.fail(`No recovery link to ${path}`))
    assert.isNull(link.closest("[inert]"))
    assert.isNull(document.querySelector("iframe"))
    assert.isNull(document.querySelector("#design-share"))
    act(() => link.click())
    assert.strictEqual(window.location.pathname + window.location.search, path)
    if (url) await waitForUi(() => assert.strictEqual(document.querySelector("iframe")?.getAttribute("src"), url))
  }
  const stale = mountApp(`${reviewPath}&thread=${designThread}&revision=${"a".repeat(40)}`, { unsharedRevision: true })
  await recover(reviewPath, designUrl)
  for (const selection of [
    `thread=${ids.make("ThreadId")}`,
    `thread=${designThread}&revision=${alternateSha}`,
    `${pinned}&thread=${alternateThread}`,
    `${pinned}&revision=${alternateSha}`,
    "thread=", "revision=", "view=edit",
  ]) {
    act(() => navigate(`${reviewPath}&${selection}`))
    await recover(reviewPath, designUrl)
  }
  act(() => navigate(`/${designOrg}/${designProject}/design?view=unknown&${pinned}`))
  await recover(reviewPath, designUrl)
  act(() => navigate(`${reviewPath}&revision=${alternateSha}`))
  await waitForUi(() => assert.strictEqual(document.querySelector("iframe")?.getAttribute("src"), alternateUrl))
  const sameRevision = livePreview(designThread, alternateSha, "c")
  act(() => stale.server.publishPreviews([sameRevision, alternatePreview]))
  await recover(reviewPath, sameRevision.previewUrl)
  act(() => navigate(`${reviewPath}&thread=${alternateThread}&revision=${alternateSha}`))
  await waitForUi(() => assert.strictEqual(document.querySelector<HTMLSelectElement>("#design-version")?.value, alternateThread))
  act(() => stale.server.publishPreviews([currentPreview, livePreview(alternateThread, designSha, "d")]))
  await recover(reviewPath, designUrl)
  assert.isFalse(stale.server.toolCalls.some((c) => c.tool === "review_share"))
  const recoveredShare = document.querySelector<HTMLButtonElement>("#design-share") ?? assert.fail("no share switch")
  act(() => recoveredShare.click())
  await waitForUi(() => assert.deepStrictEqual(stale.server.toolCalls.filter((c) => c.tool === "review_share"), [
    { tool: "review_share", input: { org: designOrg, project: designProject, threadId: designThread, sha: designSha } },
  ]))
  await stale.close()

  const unavailable = () => {
    assert.isNull(document.querySelector('button[aria-label="Copy share link"], a[href^="/r/"]'))
    assert.notInclude(document.body.textContent ?? "", `${location.origin}/r/`)
    const stop = document.querySelector<HTMLButtonElement>("#design-share") ?? assert.fail("no share switch")
    assert.strictEqual(stop.getAttribute("aria-checked"), "true")
    assert.isFalse(stop.disabled)
    return stop
  }
  publication.current = "missing"
  const missing = mountApp(reviewPath, { publication })
  await missing.shows("Check again")
  unavailable()
  await missing.close()

  const renewal = mountApp(reviewPath, { publication: { current: publishedReview, expired: true } })
  await renewal.shows("The link expired.")
  await renewal.shows("the link and password")
  await renewal.shows(`${location.origin}/r/${sharedLink}`)
  assert.isNull(document.querySelector('button[aria-label="Copy share link"], a[href^="/r/"]'))
  assert.notInclude(renewal.text(), "Remove expiry")
  assert.isFalse(renewal.server.toolCalls.some((c) => c.tool === "review_setExpiry"))
  clickByText("Renew for seven days")
  await renewal.shows("Remove expiry")
  await renewal.shows("Password required")
  await waitForUi(() => assert.isNotNull(document.querySelector(`a[href="/r/${sharedLink}"]`)))
  assert.deepEqual(renewal.server.toolCalls.filter((c) => c.tool === "review_setExpiry" || c.tool === "review_clearExpiry"), [
    { tool: "review_setExpiry", input: { org: designOrg, project: designProject, link: sharedLink } },
  ])
  await renewal.close()

  publication.current = "unavailable"
  const reloaded = mountApp(reviewPath, { publication })
  await reloaded.shows("Check again")
  unavailable()
  const previousRead = Promise.withResolvers<void>()
  publication.current = publishedReview
  publication.delay = previousRead.promise
  clickByText("Check again")
  const reads = () => reloaded.server.toolCalls.filter((call) => call.tool === "review_readReview")
  await waitForUi(() => assert.lengthOf(reads(), 2))
  unavailable()

  const rotated = "e".repeat(64)
  delete publication.delay
  publication.current = { ...publishedReview, link: rotated, sha: alternateSha }
  act(() => reloaded.server.publishShare(rotated))
  await waitForUi(() => assert.deepEqual(reads().at(-1)?.input, { org: designOrg, project: designProject, link: rotated }))
  await reloaded.shows("Check again")
  await act(async () => {
    previousRead.resolve()
    await previousRead.promise
  })
  unavailable()

  publication.current = { ...publishedReview, link: rotated }
  clickByText("Check again")
  await reloaded.shows(`${location.origin}/r/${rotated}`)
  assert.isFalse(document.querySelector<HTMLButtonElement>('button[aria-label="Copy share link"]')?.disabled)
  assert.isNotNull(document.querySelector(`a[href="/r/${rotated}"]`))
  publication.current = "missing"
  act(() => reloaded.server.publishPreviews([livePreview(designThread, designSha, "f")]))
  await reloaded.shows("Check again")
  act(() => unavailable().click())
  await waitForUi(() => assert.strictEqual(document.querySelector("#design-share")?.getAttribute("aria-checked"), "false"))
  await reloaded.close()

  publication.current = publishedReview
  const conflict = mountApp(`${reviewPath}&thread=${alternateThread}&revision=${alternateSha}`, { previews: [alternatePreview, currentPreview], publication })
  await recover(reviewPath, designUrl)
  assert.strictEqual(document.querySelector<HTMLSelectElement>("#design-version")?.value, designThread)
  await conflict.close()

  const empty = mountApp(`${reviewPath}&${pinned}&section=deposits&story=s4`, { unsharedRevision: true, previews: [] })
  await recover(`/${designOrg}/${designProject}/chat`)
  await empty.close()

  const review = mountApp(`/r/${sharedLink}`, { signedIn: false })
  await review.shows("What changed since your last visit: v2 · fixed comment 1")
  assert.strictEqual(document.querySelector("iframe")?.getAttribute("src"), `https://tenant.slop.tech/_slop/review/${"c".repeat(64)}/${"b".repeat(40)}/`)
  const nameField = document.querySelector<HTMLInputElement>("#review-name") ?? assert.fail("no review name")
  setInput(nameField, "Nadia")
  clickByText("Continue")
  await waitForUi(() => assert.isTrue(review.server.toolCalls.some((c) => c.tool === "review_joinReview")))
  await review.shows("Looks good")

  clickByText("Looks good")
  await waitForUi(() => assert.isTrue(review.server.toolCalls.some((c) => c.tool === "review_approve")))
  await review.shows("You approved v2")
  clickByText("Change my verdict")
  await review.shows("We couldn’t confirm your verdict")
  await review.shows("Check the current review in a new tab")
  assert.notInclude(review.text(), "You asked for changes")
  await review.shows("You approved v2")
  await review.close()

  const privateReview = mountApp(`/r/${protectedLink}`, { signedIn: false })
  const unlock = await waitForUi(() => document.querySelector<HTMLInputElement>("#review-password") ?? assert.fail("no unlock field"))
  const openReview = unlock.form?.querySelector<HTMLButtonElement>('button[data-quint="openLink"]') ?? assert.fail("no open link action")
  assert.strictEqual(openReview.dataset.story, 'spec/review/index.md, "Story: Comment and approve as a client"')
  assert.strictEqual(openReview.textContent?.trim(), "Open review")
  assert.isNull(document.querySelector("iframe"))
  setInput(unlock, "incorrect")
  clickByText("Open review")
  await waitForUi(() => assert.isNotNull(document.querySelector('[role="alert"]')))
  assert.isNull(document.querySelector("iframe"))
  setInput(unlock, reviewPassword)
  clickByText("Open review")
  const guest = await waitForUi(() => document.querySelector<HTMLInputElement>("#review-name") ?? assert.fail("no guest field"))
  setInput(guest, "Sam")
  clickByText("Continue")
  await privateReview.shows("Looks good")
  assert.deepEqual(privateReview.server.toolCalls.find((c) => c.tool === "review_joinReview")?.input,
    { link: protectedLink, name: "Sam", grant: reviewGrant })
  const comment = () => document.querySelector<HTMLTextAreaElement>("#review-comment") ?? assert.fail("no comment field")
  const feedback = () => privateReview.server.toolCalls.filter(({ tool }) => tool === "review_comment")
  const renew = async (nextGrant: string) => {
    privateReview.server.privateAccess.grant = nextGrant
    clickByText("Post")
    await privateReview.shows("Your session expired")
    assert.isNull(document.querySelector("iframe"))
    assert.isNull(document.querySelector("#review-comment"))
    setInput(document.querySelector<HTMLInputElement>("#review-password") ?? assert.fail("no password prompt"), reviewPassword)
    clickByText("Open review")
    await privateReview.shows("Looks good")
  }
  setInput(comment(), "Move the total above the button")
  clickByText("Pin on preview")
  const picker = document.querySelector<HTMLButtonElement>('[aria-label="Place a comment pin on the preview"]') ?? assert.fail("missing pin picker")
  act(() => {
    picker.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
    picker.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", shiftKey: true, bubbles: true }))
  })
  act(() => picker.click())
  const selectThread = () => act(() => (document.querySelector<HTMLButtonElement>('[aria-label="Comment threads"] button') ?? assert.fail("no discussion")).click())
  const reply = () => document.querySelector<HTMLInputElement>('[aria-label="Reply to comment 1"]') ?? assert.fail("no reply field")
  selectThread()
  setInput(reply(), "Keep the mobile spacing")
  await renew("c".repeat(43))
  await privateReview.shows("Remove pin")
  assert.strictEqual(comment().value, "Move the total above the button")
  assert.strictEqual(reply().value, "Keep the mobile spacing")
  assert.lengthOf(feedback(), 1)
  privateReview.server.privateAccess.visitor = "visitor:" + "d".repeat(64)
  await renew("e".repeat(43))
  await privateReview.shows("Pin on preview")
  assert.strictEqual(comment().value, "")
  selectThread()
  assert.strictEqual(reply().value, "")
  assert.lengthOf(feedback(), 2)
  assert.deepEqual(feedback()[1]?.input, { link: protectedLink, text: "Move the total above the button", version: 2, x: 55, y: 49, grant: "c".repeat(43) })
  setInput(comment(), "Check the desktop version")
  clickByText("Post")
  await privateReview.shows("We couldn’t confirm delivery")
  assert.strictEqual(comment().value, "Check the desktop version")
  assert.notInclude(privateReview.text(), "Comment 1 posted")
  setInput(reply(), "Please keep the padding")
  clickByText("Reply")
  await waitForUi(() => assert.isTrue(privateReview.server.toolCalls.some((c) => c.tool === "review_reply")))
  await waitForUi(() => assert.isFalse(reply().form?.querySelector("button")?.disabled))
  assert.strictEqual(reply().value, "Please keep the padding")
  assert.notInclude(privateReview.text(), "Reply posted")
  privateReview.server.privateAccess.fileGrantExpiresAt = Date.now() - 1
  clickByText("Looks good")
  await privateReview.shows("Your session expired")
  assert.isNull(document.querySelector("iframe"))
  privateReview.server.privateAccess.fileGrantExpiresAt = Date.now() + 1_500
  setInput(document.querySelector<HTMLInputElement>("#review-password") ?? assert.fail("no file renewal"), reviewPassword)
  clickByText("Open review")
  await privateReview.shows("You approved v2")
  assert.strictEqual(comment().value, "Check the desktop version")
  assert.strictEqual(reply().value, "Please keep the padding")
  assert.lengthOf(privateReview.server.toolCalls.filter((c) => c.tool === "review_approve"), 1)
  const heldReply = Promise.withResolvers<void>()
  const access = privateReview.server.privateAccess
  access.replyDelays.push(heldReply.promise)
  access.grant = "f".repeat(43)
  clickByText("Reply")
  await waitForUi(() => assert.isEmpty(access.replyDelays))
  await privateReview.shows("Your session expired")
  assert.isNull(document.querySelector("iframe"))
  assert.isNull(document.querySelector("#review-comment"))
  access.visitor = "visitor:" + "f".repeat(64)
  access.fileGrantExpiresAt = Date.now() + 3_600_000
  setInput(document.querySelector<HTMLInputElement>("#review-password") ?? assert.fail("missing renewal"), reviewPassword)
  clickByText("Open review")
  await privateReview.shows("You approved v2")
  selectThread()
  assert.strictEqual(reply().value, "")
  setInput(reply(), "Check the heading")
  assert.isFalse(reply().form?.querySelector("button")?.disabled)
  await act(async () => {
    heldReply.resolve()
    await heldReply.promise
  })
  assert.strictEqual(reply().value, "Check the heading")
  assert.isNull(document.querySelector("#review-password"))
  assert.lengthOf(privateReview.server.toolCalls.filter((c) => c.tool === "review_reply"), 2)
  await privateReview.close()

  const invalid = mountApp(`/r/${invalidPreviewLink}`, { signedIn: false })
  await invalid.shows("This preview is unavailable.")
  assert.isNull(document.querySelector("iframe"))
  assert.isNull(document.querySelector("#review-name"))
  assert.notInclude(invalid.text(), "Looks good")
  await invalid.close()

  const ended = mountApp(`/r/${endedLink}`, { signedIn: false })
  await ended.shows("This link has ended")
  await ended.close()
})

it(`Ship screen covers all 7 targets (Web, PWA, iOS, Android, macOS, Windows, Linux), domains, Railway quote, keys upload, and device sessions (spec/hosting/index.md, "Story: Ship to production safely"; spec/hosting/index.md, "Story: Use my own domain"; spec/hosting/index.md, "Story: Run a long-lived backend"; spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Reach the store"; spec/builds/index.md, "Story: Try it on a device I don't own")`, async () => {
  const web = mountApp("/tidewater/harbor/ship/web", { refuseBuild: true })
  await web.shows("tenant.slop.tech")
  const destination = () => document.querySelector<HTMLSelectElement>("#ship-target") ?? assert.fail("Missing destination")
  assert.strictEqual(destination().value, "web")
  assert.deepStrictEqual([...destination().options].map((option) => option.text), ["Web", "PWA", "iOS", "Android", "macOS", "Windows", "Linux"])
  assert.strictEqual(document.querySelector<HTMLAnchorElement>('a[href*="/_slop/preview/"]')?.href, `https://tenant.slop.tech/_slop/preview/${"a".repeat(64)}/${"b".repeat(40)}/`)
  assert.notInclude(document.body.textContent ?? "", "a".repeat(64))
  await web.shows("book.tidewater.example")
  await web.shows("apps.slop.example")
  assert.isNull(document.querySelector("#ship-domain"))
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Remove domain"))
  await web.shows("Before v12 migration")
  await web.shows("14,200")
  const health = () => document.querySelector('[aria-label="Health"]')?.textContent ?? assert.fail("Missing health report")
  assert.include(health(), "28.00 points")
  assert.notInclude(health(), "Last 7 days")
  await web.shows("Production publishing is unavailable")
  assert.deepStrictEqual(web.server.toolCalls.find(({ tool }) => tool === "hosting_readHosting")?.input, { org: "tidewater", project: "harbor" })
  const fees = document.querySelector<HTMLElement>(`[data-story='spec/hosting/index.md, "Story: Run a long-lived backend"']`) ?? assert.fail("Missing service quotes")
  clickByText("Database and service fees")
  await web.shows("Railway Postgres · 34.20 points a month")
  await web.shows("Railway estimate · 34.20 points a month")
  assert.include(fees.textContent, "0.025 vCPU · 0.5 GB memory")
  assert.include(fees.textContent, "$5.70 provider cost before markup")
  assert.include(fees.textContent, "SQLite")
  assert.include(fees.textContent, "Start requested")
  assert.include(fees.textContent, "Railway setup is unconfirmed")
  assert.include(fees.textContent, "Monthly fee accepted")
  assert.include(fees.textContent, "Monthly fee not accepted")
  assert.include(fees.textContent, "Provider health is unavailable")
  assert.notInclude(fees.textContent, "Running")
  assert.notInclude(fees.textContent, "Redis")
  web.server.domain.state = "RenewalDue"
  web.server.domain.status = "active"
  web.server.serviceQuote.quotedMonthlyCents = -1
  clickByText("Refresh")
  await web.shows("Service settings and quotes are unavailable")
  assert.notInclude(fees.textContent, "Railway estimate")
  await web.shows("Certificate renewal is automatic")
  assert.include(web.text(), "book.tidewater.example")
  assert.notInclude(web.text(), "Add these records")
  web.server.providerSetup.service = "confirmed"
  web.server.serviceQuote.quotedMonthlyCents = 1200
  clickByText("Retry")
  await web.shows("Railway estimate · 40.00 points a month")
  assert.include(fees.textContent, "Railway confirmed setup")
  assert.notInclude(fees.textContent, "Railway setup is unconfirmed")
  assert.isFalse(web.server.toolCalls.some(({ tool }) => ["hosting_acceptBuilderFee", "hosting_startService", "hosting_askForPostgres"].includes(tool)))
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent?.startsWith("Deploy")))

  clickByText("Roll back")
  await waitForUi(() => assert.deepStrictEqual(web.server.toolCalls.find((c) => c.tool === "hosting_rollBack")?.input,
    { org: "tidewater", project: "harbor", version: 11, current: 12 }))
  await web.shows("Requested v11. Customer data stays unchanged.")

  setSelect(destination(), "pwa")
  await web.shows("Start PWA build")
  const builds = () => web.server.toolCalls.filter((c) => c.tool === "chat_startThread")
  assert.isEmpty(builds())
  clickByText("Start PWA build")
  await web.shows("Check your trial or subscription")
  assert.lengthOf(builds(), 1)
  assert.strictEqual(window.location.pathname, "/tidewater/harbor/ship/pwa")
  assert.isFalse(web.server.toolCalls.some((c) => c.tool === "builds_addTarget"))

  setSelect(destination(), "ios")
  await web.shows("Demo account missing (Guideline 2.1)")
  await web.shows("Reused from your organization")
  await web.shows("Idle 8m of 10m")
  assert.isNotNull(document.querySelector('a[href="https://r2.slop.example/rec-1.mp4"]'))

  setSelect(destination(), "android")
  await web.shows("Submit to Google Play")
  await web.shows("android-qa@tidewater.example")

  setSelect(destination(), "macos")
  await web.shows("https://releases.slop.example/harbor/macos/latest.json")
  clickByText("Release download")
  await waitForUi(() => assert.isTrue(web.server.toolCalls.some((c) => c.tool === "builds_publishDownload")))

  setSelect(destination(), "linux")
  await web.shows("Submit to Snap Store")
  await web.shows("Try on Linux")
  const launch = document.querySelector<HTMLButtonElement>('button[data-quint="openDevice"]') ?? assert.fail("Missing device launch")
  assert.strictEqual(launch.textContent, "Try on Linux")
  assert.strictEqual(launch.dataset.story, `spec/builds/index.md, "Story: Try it on a device I don't own"`)
  clickByText("Try on Linux")
  await waitForUi(() => assert.deepStrictEqual(web.server.toolCalls.find((call) => call.tool === "builds_openDevice")?.input, {
    org: "tidewater", project: "harbor", key: "linux", target: "Linux", device: "desktop",
    previewFile: { platform: "Linux", build: 3, revision: "3".repeat(40), version: "1.0.3", appId: "com.tidewater.harbor", sha256: "d".repeat(64) },
  }))

  setSelect(destination(), "windows")
  await web.shows("Could not verify this device session")
  assert.isFalse(document.body.textContent.includes("https://releases.slop.example/harbor/windows/latest.json"))
  assert.isNull(document.querySelector('a[href="https://r2.slop.example/rec-2.mp4"]'))
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Stop"))
  web.server.windows.target = "windows"
  clickByText("Check again")
  await web.shows("Could not verify this device session")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Release download"))
  web.server.windows.version = "1.0.3"
  clickByText("Check again")
  await web.shows("Release download")
  assert.isFalse(web.server.toolCalls.some(({ tool, input }) => tool !== "builds_readTarget" && input.key === "windows"))
  await web.close()

  const developer = mountApp("/tidewater/harbor/ship/web", { role: "Developer" })
  await developer.shows("14,200")
  assert.include(health(), "Errors")
  assert.notInclude(health(), "Cost")
  assert.notInclude(health(), "28.00 points")
  await developer.close()
})

it(`Agents screen verifies a disconnect, keeps other grants and offers setup without collecting credentials (spec/handoff/index.md, "Story: Connect the agent I already use"; spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit")`, async () => {
  const page = mountApp("/tidewater/agents", { role: "Developer", canonicalOrg: true })
  await page.shows("studio-a")
  await page.shows("Generation allowance")
  const row = (clientId: string) => document.querySelector<HTMLButtonElement>(`button[aria-label="Disconnect Studio CLI (${clientId})"]`) ?? assert.fail("Missing client")
  const access = page.server.agents.generation
  await page.shows("Free includes 10 prompts and 2 hours of machine builds.")
  const refresh = () => act(() => { window.dispatchEvent(new Event("pageshow")) })
  access.reply.kind = "promptLimit"
  refresh()
  await page.shows("All 10 free prompts used.")
  assert.isNull(document.querySelector('a[href$="/billing"]'))
  access.reply.kind = "approvalRequired"
  refresh()
  await page.shows("Ask an Owner or Billing member to approve your builder seat.")
  assert.isNull(document.querySelector('a[href$="/billing"]'))
  access.reply.kind = "paused"
  refresh()
  await page.shows("Generation is paused for you in this workspace.")
  assert.notInclude(page.text(), "approve your builder seat")
  assert.isNull(document.querySelector('a[href$="/billing"]'))
  access.reply.kind = "included"
  access.reply.through = Date.now() + 60_000
  const org = access.reply.org
  access.reply.org = ids.make("OrgId")
  clickByText("Check again")
  await page.shows("Could not verify your generation allowance.")
  access.reply.org = org
  clickByText("Check again")
  await page.shows("Generation uses your workspace allowance. See model rates in Chat.")
  access.reply.through = Date.now() - 1
  refresh()
  await page.shows("Could not verify your generation allowance.")
  access.reply.through = Date.now() + 60_000
  clickByText("Check again")
  await page.shows("Generation uses your workspace allowance. See model rates in Chat.")
  access.status = 503
  refresh()
  await page.shows("Could not verify your generation allowance.")
  assert.notInclude(page.text(), "Your paid seat includes")
  assert.notInclude(page.text(), "Generation uses your workspace allowance. See model rates in Chat.")
  assert.isNull(document.querySelector('a[href$="/billing"]'))
  await page.shows("studio-a")
  assert.isFalse(row("studio-a").disabled)
  assert.isFalse(row("studio-b").disabled)
  access.status = 200
  refresh()
  await page.shows("Generation uses your workspace allowance. See model rates in Chat.")
  access.status = 503
  refresh()
  await page.shows("Could not verify your generation allowance.")
  access.status = 200
  access.reply.kind = "subscriptionRequired"
  delete access.reply.through
  clickByText("Check again")
  await page.shows("A paid subscription is required")
  assert.include(row("studio-a").closest("li")?.textContent ?? "", "openid, mcp")
  assert.include(row("studio-b").closest("li")?.textContent ?? "", "No workspace access")
  act(() => row("studio-b").click())
  clickByText("Confirm disconnect")
  await page.shows("This agent still has access")
  page.server.agents.unchanged = false
  act(() => row("studio-b").click())
  clickByText("Confirm disconnect")
  await page.shows("Authorization removed")
  assert.notInclude(page.text(), "studio-b")
  assert.deepStrictEqual(page.server.agents.connections.map((client) => client.id), ["grant-a"])

  clickByText("Connect agent")
  const setup = await waitForUi(() => document.querySelector('[role="dialog"]') ?? assert.fail("missing agent setup"))
  const pick = (name: string) => {
    const option = setup.querySelector<HTMLButtonElement>(`[role="radio"][aria-label="${name}"]`) ?? assert.fail("Missing vendor")
    act(() => option.click())
  }
  pick("Muse")
  assert.strictEqual(setup.querySelector("a")?.getAttribute("href"), "/connect?agent=muse")
  pick("Grok Build")
  assert.isNull(setup.querySelector('input, textarea, [contenteditable="true"]'))
  const steps = setup.querySelector<HTMLAnchorElement>("a") ?? assert.fail("missing agent connection steps")
  act(() => steps.click())
  await page.shows(`slop connect grok --url ${window.location.origin}`)
  assert.strictEqual(`${window.location.pathname}${window.location.search}${window.location.hash}`, "/connect?agent=grok")
  assert.deepStrictEqual(page.server.toolCalls, [])

  act(() => navigate("/tidewater/agents"))
  await page.shows("studio-a")
  assert.notInclude(page.text(), "studio-b")
  await page.close()

  const billing = mountApp("/tidewater/agents", { role: "Billing" })
  await billing.shows("Agents are for Owners, Admins and Developers.")
  act(() => navigate("/account/sign-in"))
  await billing.shows("Authorized agents")
  assert.notInclude(billing.text(), "studio-a")
  clickByText("Authorized agents")
  await billing.shows("studio-a")
  assert.notInclude(billing.text(), "Connect agent")
  billing.server.agents.unchanged = false
  act(() => row("studio-a").click())
  clickByText("Confirm disconnect")
  await billing.shows("Authorization removed")
  assert.deepStrictEqual(billing.server.agents.connections.map((client) => client.id), ["grant-b"])
  await billing.close()
})

it(`Account and Approve screens handle passkey freshness, notifications, approval policy, and WebAuthn step-up ceremony (spec/identity/index.md, "Story: Sign in and stay signed in"; spec/identity/index.md, "Story: Delete my account"; spec/approvals/index.md, "Story: Answer from anywhere"; spec/approvals/index.md, "Story: Step up for anything risky")`, async () => {
  const originalCreds = navigator.credentials
  Object.defineProperty(navigator, "credentials", {
    configurable: true,
    value: {
      get: () => Promise.resolve({
        id: "pk-1",
        rawId: new Uint8Array([1, 2]).buffer,
        type: "public-key",
        response: {
          authenticatorData: new Uint8Array([3]).buffer,
          clientDataJSON: new Uint8Array([4]).buffer,
          signature: new Uint8Array([5]).buffer,
          userHandle: null,
        },
      }),
    },
  })
  try {
    const account = mountApp("/account/sign-in")
    await account.shows("MacBook Touch ID")
    await account.shows("presented in the last 5 minutes")
    await account.shows("iPhone · slop.tech")
    await account.shows("Delete my account")
    assert.notInclude(account.text(), "Account deletion isn’t available yet.")
    await account.shows("You’re the only verified Owner.")
    await account.shows("Make another member an Owner before you leave.")
    assert.isNull(document.querySelector('button[aria-label="Leave Tidewater Studio"]'))
    assert.strictEqual(document.querySelector('a[aria-label="Open Team for Tidewater Studio"]')?.getAttribute("href"), "/tidewater/team")
    const clickAction = async (label: string, quint?: "signOut" | "signOutOthers") => {
      const action = await waitForUi(() => [...document.querySelectorAll("button")].find((button) => (button.getAttribute("aria-label") ?? button.textContent?.trim()) === label && !button.disabled) ?? assert.fail(`No available action for ${label}`))
      if (quint) {
        assert.strictEqual(action.dataset.story, 'spec/identity/index.md, "Story: Sign in and stay signed in"')
        assert.strictEqual(action.dataset.quint, quint)
      }
      act(() => action.click())
    }
    await clickAction("Delete my account")
    await account.shows("Transfer ownership or close this organization first.")
    assert.strictEqual(document.querySelector('[role="dialog"] a')?.getAttribute("href"), "/tidewater/team")
    assert.isNull(document.querySelector('[data-quint="deleteAccount"]'))
    await clickAction("Cancel")
    account.server.membership.soleMember = true
    await clickAction("Refresh organizations")
    await account.shows("Invite someone to take ownership before leaving, or close this organization in Team.")
    account.server.deletion.billing = true
    await clickAction("Delete my account")
    await account.shows("End the current plan or resolve a pending checkout first.")
    assert.strictEqual(document.querySelector('[role="dialog"] a')?.getAttribute("href"), "/tidewater/billing")
    assert.isNull(document.querySelector('[data-quint="deleteAccount"]'))
    await clickAction("Cancel")
    account.server.deletion.billing = false
    assert.isNull(document.querySelector('button[aria-label="Leave Tidewater Studio"]'))
    account.server.organization.suspended = true
    await clickAction("Refresh organizations")
    await account.shows("Ask support to reinstate the organization before transferring ownership or closing it.")
    await clickAction("Delete my account")
    await account.shows("Ask support to reinstate this organization first.")
    assert.isNull(document.querySelector('[role="dialog"] a'))
    assert.isNull(document.querySelector('[data-quint="deleteAccount"]'))
    await clickAction("Cancel")
    assert.isEmpty(account.server.deletion.requests)
    assert.isNull(document.querySelector('a[aria-label="Open Team for Tidewater Studio"]'))
    assert.isNull(document.querySelector('button[aria-label="Leave Tidewater Studio"]'))
    account.server.organization.suspended = false
    account.server.membership.soleMember = false
    account.server.membership.soleOwner = false
    await clickAction("Refresh organizations")
    await waitForUi(() => assert.isNotNull(document.querySelector('button[aria-label="Leave Tidewater Studio"]')))
    assert.notInclude(account.text(), "Make another member an Owner before you leave.")
    assert.notInclude(account.text(), "You’re the only verified Owner.")
    delete account.server.membership.soleOwner
    await clickAction("Leave Tidewater Studio")
    await account.shows("Couldn’t verify another Owner. Try leaving again.")
    assert.isNull(document.querySelector('[role="dialog"]'))
    account.server.membership.soleOwner = true
    await clickAction("Leave Tidewater Studio")
    await account.shows("You’re the only verified Owner.")
    assert.isNull(document.querySelector('[role="dialog"]'))
    assert.isNull(document.querySelector('button[aria-label="Leave Tidewater Studio"]'))
    await waitForUi(() => assert.strictEqual(document.querySelector('a[aria-label="Open Team for Tidewater Studio"]')?.getAttribute("href"), "/tidewater/team"))
    assert.notInclude(account.text(), "Couldn’t verify another Owner.")
    const passkeyStory = 'spec/identity/index.md, "Story: Sign in and stay signed in"'
    clickByText("Verify with a passkey")
    await account.shows("Add a passkey")
    assert.strictEqual(document.querySelector('button[data-quint="addPasskey"]')?.getAttribute("data-story"), passkeyStory)
    clickByText("Add a passkey")
    await account.shows("YubiKey 5")
    const { devices, sessions } = account.server
    const resume = (name: string) => act(() => { window.dispatchEvent(new Event(name)) })
    await clickAction("Remove passkey YubiKey 5")
    await account.shows("Remove YubiKey 5?")
    devices.passkeyAt = 0
    resume("pageshow")
    await account.shows("Verify with a passkey")
    await waitForUi(() => assert.isNull(document.querySelector('[role="dialog"]')))
    assert.lengthOf(account.server.passkeys, 2)
    devices.passkeyAt = Date.now() - 5 * 60_000 + 1_500
    resume("pageshow")
    await clickAction("Remove passkey YubiKey 5")
    await account.shows("Remove YubiKey 5?")
    await account.shows("Verify with a passkey")
    await waitForUi(() => assert.isNull(document.querySelector('[role="dialog"]')))
    assert.lengthOf(account.server.passkeys, 2)
    await clickAction("Verify with a passkey")
    await account.shows("Add a passkey")
    assert.isNull(document.querySelector('[role="dialog"]'))
    await clickAction("Remove passkey MacBook Touch ID")
    await account.shows("Remove MacBook Touch ID?")
    account.server.passkeys.pop()
    resume("pageshow")
    await waitForUi(() => {
      assert.isNull(document.querySelector('[role="dialog"]'))
      assert.include(account.text(), "MacBook Touch ID")
      assert.notInclude(account.text(), "YubiKey 5")
    })
    clickByText("Add a passkey")
    await account.shows("YubiKey 5")
    await clickAction("Remove passkey YubiKey 5")
    assert.strictEqual(document.querySelector('[role="dialog"] button[data-quint="removePasskey"]')?.getAttribute("data-story"), passkeyStory)
    clickByText("Remove passkey")
    await waitForUi(() => assert.deepStrictEqual(account.server.passkeys.map((key) => key.id), ["pk1"]))
    await waitForUi(() => {
      assert.notInclude(account.text(), "YubiKey 5")
      assert.include(account.text(), "iPhone · slop.tech")
    })
    // spec/identity/index.md, "Each device holds its own sign-in, and only the person signs a device out"
    devices.current = "s1"
    await clickAction("Sign out iPhone · slop.tech", "signOut")
    await account.shows("Your sign-in changed.")
    assert.isEmpty(devices.revocations)
    devices.current = "s0"
    resume("pageshow")
    await account.shows("That device is still signed in.")
    devices.unchanged = true
    await clickAction("Sign out iPhone · slop.tech", "signOut")
    await account.shows("That device is still signed in.")
    assert.notInclude(account.text(), "Device signed out")
    assert.deepStrictEqual(sessions.map((session) => session.id), ["s0", "s1", "s2"])
    devices.unchanged = false
    devices.passkeyStatus = 503
    resume("pageshow")
    await account.shows("Could not load your passkeys.")
    assert.notInclude(account.text(), "No passkeys yet.")
    assert.notInclude(account.text(), "Add a passkey")
    await clickAction("Sign out iPhone · slop.tech", "signOut")
    await waitForUi(() => assert.deepStrictEqual(account.server.sessions.map((session) => session.id), ["s0", "s2"]))
    await account.shows("That sign-in is no longer listed.")
    await account.shows("Sign out other devices")
    devices.passkeyStatus = 200
    devices.reads.length = 0
    clickByText("Try again")
    await account.shows("MacBook Touch ID")
    assert.deepStrictEqual(devices.reads, ["/auth/passkey/list-user-passkeys"])
    assert.include(account.text(), "That sign-in is no longer listed.")
    devices.switchOnWrite = "s2"
    await clickAction("Sign out other devices", "signOutOthers")
    await account.shows("Your sign-in changed.")
    assert.deepStrictEqual(sessions.map((session) => session.id), ["s0", "s2"])
    assert.deepStrictEqual(devices.revocations, ["/auth/revoke-session", "/auth/revoke-session"])
    devices.current = "s0"
    resume("pageshow")
    await account.shows("Another device is still signed in.")
    devices.unchanged = true
    await clickAction("Sign out other devices", "signOutOthers")
    await account.shows("Another device is still signed in.")
    assert.notInclude(account.text(), "Other devices signed out")
    assert.include(account.text(), "Windows · Firefox")
    devices.unchanged = false
    devices.status = 503
    await clickAction("Sign out other devices", "signOutOthers")
    await waitForUi(() => assert.deepStrictEqual(account.server.sessions.map((session) => session.id), ["s0"]))
    await account.shows("Could not verify device sign-out.")
    assert.notInclude(account.text(), "Only this device is signed in.")
    await account.shows("MacBook Touch ID")
    devices.reads.length = 0
    devices.status = 200
    const delayed = Promise.withResolvers<void>()
    devices.delays.push(delayed.promise)
    clickByText("Try again")
    await waitForUi(() => assert.isEmpty(devices.delays))
    assert.deepStrictEqual(devices.reads, ["/auth/list-sessions"])
    assert.include(account.text(), "MacBook Touch ID")
    resume("offline")
    await account.shows("Reconnect to check your signed-in devices.")
    sessions.push({ id: "s3", token: "device-3", userAgent: "Travel laptop", userId: "mara", updatedAt: new Date().toISOString() })
    resume("online")
    await account.shows("Travel laptop")
    delayed.resolve()
    await account.shows("Another device is still signed in.")
    assert.notInclude(account.text(), "Only this device is signed in.")
    sessions.pop()
    resume("pageshow")
    await account.shows("Only this device is signed in.")
    assert.include(account.text(), "This device")
    assert.notInclude(account.text(), "Sign out other devices")
    assert.deepStrictEqual(devices.revocations, ["/auth/revoke-session", "/auth/revoke-session", "/auth/revoke-other-sessions", "/auth/revoke-other-sessions"])
    assert.deepStrictEqual(account.server.agents.connections.map((agent) => agent.id), ["grant-a", "grant-b"])

    clickByText("Notifications")
    await account.shows("Open inbox")
    assert.notInclude(account.text(), "Paired channels")
    assert.notInclude(account.text(), "Quiet hours")
    clickByText("Open inbox")
    await account.shows("Nothing waits on you")
    await clickAction("Close")

    clickByText("Approvals")
    await account.shows("Production deploys")

    clickByText("Appearance")
    const themeSelect = document.querySelector<HTMLSelectElement>("#prefs-theme") ?? assert.fail("no theme select")
    setSelect(themeSelect, "dark")
    await waitForUi(() => assert.isTrue(document.documentElement.classList.contains("dark")))
    clickByText("Sign-in")
    await clickAction("Sign out this device", "signOut")
    await waitForUi(() => assert.isEmpty(account.server.sessions))
    await account.close()

    const switched = mountApp("/account/sign-in")
    switched.server.devices.current = "missing"
    await switched.shows("Your account changed. Reload and try again.")
    assert.notInclude(switched.text(), "MacBook Touch ID")
    assert.notInclude(switched.text(), "Sign out other devices")
    switched.server.devices.current = "s0"
    clickByText("Try again")
    await switched.shows("iPhone · slop.tech")
    switched.server.switchAccount()
    await clickAction("Sign out other devices", "signOutOthers")
    await switched.shows("Sam’s tablet")
    assert.isEmpty(switched.server.devices.revocations)
    assert.notInclude(switched.text(), "iPhone · slop.tech")
    assert.notInclude(switched.text(), "Only this device is signed in.")
    assert.notInclude(switched.text(), "Your sign-in changed.")
    await switched.close()

    const input = () => document.querySelector<HTMLInputElement>("#delete-email") ?? assert.fail("No account confirmation field")
    const confirm = () => document.querySelector<HTMLButtonElement>('[role="dialog"] button[data-quint="deleteAccount"]') ?? assert.fail("No deletion action")
    const stale = mountApp("/account/sign-in")
    stale.server.deletion.closed = true
    await clickAction("Delete my account")
    await stale.shows("After deletion, nobody can restore these already closed organizations.")
    assert.include(document.querySelector('[role="dialog"]')?.textContent, "Tidewater Studio")
    assert.strictEqual(confirm().textContent, "Delete my account")
    await clickAction("Cancel")
    stale.server.membership.soleOwner = false
    await clickAction("Delete my account")
    await stale.shows("Type mara@tidewater.example to confirm")
    setInput(input(), "mara@tidewater.example")
    await clickAction("Cancel")
    await clickAction("Delete my account")
    await stale.shows("Type mara@tidewater.example to confirm")
    assert.strictEqual(input().value, "")
    assert.isTrue(confirm().disabled)
    setInput(input(), "mara@tidewater.example")
    stale.server.switchAccount()
    act(() => confirm().click())
    await clickAction("Check again")
    await stale.shows("Sam’s tablet")
    assert.isEmpty(stale.server.deletion.requests)
    assert.isNull(document.querySelector("#delete-email"))
    await stale.close()

    const solo = mountApp("/account/sign-in")
    solo.server.membership.soleMember = true
    solo.server.passkeys.length = 0
    await clickAction("Delete my account")
    await solo.shows("Nobody can restore them")
    await solo.shows("Add a passkey first.")
    assert.include(document.querySelector('[role="dialog"]')?.textContent, "Tidewater Studio")
    assert.isNull(document.querySelector('[data-quint="deleteAccount"]'))
    setInput(input(), "mara@tidewater.example")
    act(() => document.querySelector<HTMLButtonElement>('[role="dialog"] button[data-quint="addPasskey"]')?.click())
    await solo.shows("Close and delete my account")
    assert.isEmpty(solo.server.deletion.requests)
    assert.strictEqual(confirm().dataset.story, 'spec/identity/index.md, "Story: Delete my account"')
    setInput(input(), "different@tidewater.example")
    assert.isTrue(confirm().disabled)
    setInput(input(), "mara@tidewater.example")
    solo.server.membership.soleMember = false
    act(() => confirm().click())
    await solo.shows("Your account or organizations changed.")
    assert.isEmpty(solo.server.deletion.requests)
    solo.server.membership.soleMember = true
    for (const status of [200, 202, 206]) {
      solo.server.deletion.wrongReceipt = status === 200
      solo.server.deletion.status = status
      await clickAction("Check again")
      await solo.shows("Close and delete my account")
      assert.strictEqual(input().value, "")
      setInput(input(), "mara@tidewater.example")
      act(() => confirm().click())
      await solo.shows("Could not confirm account deletion.")
      assert.notInclude(solo.text(), "Your account was deleted.")
      assert.isNotEmpty(solo.server.sessions)
    }
    solo.server.deletion.status = 200
    solo.server.deletion.wrongReceipt = false
    solo.server.deletion.verified = ""
    solo.server.devices.current = "s0"
    await clickAction("Check again")
    await solo.shows("Your passkey will confirm deletion.")
    setInput(input(), " MARA@tidewater.example ")
    act(() => confirm().click())
    await solo.shows("Your account was deleted. All devices are signed out.")
    assert.isEmpty(solo.server.sessions)
    assert.deepStrictEqual(solo.server.deletion.requests.at(-1), { email: "MARA@tidewater.example", close: ["tidewater"] })
    assert.strictEqual(window.location.pathname, "/signin")
    act(() => navigate("/signin?mode=in"))
    assert.notInclude(solo.text(), "Your account was deleted.")
    await solo.close()

    const approval = (key: string) => mountApp(`/approve/${key}?org=${designOrg}`, { canonicalOrg: true })
    const approve = approval(pending)
    await approve.shows("Production deployment")
    await approve.shows("Tidewater Studio")
    await approve.shows("$15.00")
    await approve.shows("Hard to undo")
    clickByText("Continue to approval")
    await approve.shows("Approve with passkey")
    clickByText("Approve with passkey")
    await approve.shows("Approved. You can close this page.")
    const request = { org: designOrg, key: pending, change: "ProductionDeploy", cents: 1500, approve: true }
    assert.deepStrictEqual(approve.server.toolCalls.filter((c) => c.tool === "approvals_presentPasskey").map((c) => c.input), [request, request])
    await approve.close()

    const decline = approval(pending)
    await decline.shows("Decline")
    clickByText("Decline")
    await decline.shows("Already declined")
    assert.isFalse(decline.server.toolCalls.some((c) => c.tool === "approvals_presentPasskey"))
    await decline.close()

    for (const [page, message] of [
      [() => approval(expired), "This ask has expired"],
      [() => approval(mismatched), "Nothing to approve"],
      [() => mountApp(`/approve/${pending}?org=${designOrg}&org=${designOrg}`, { canonicalOrg: true }), "Nothing to approve"],
    ] as const) {
      const unavailable = page()
      await unavailable.shows(message)
      assert.notInclude(unavailable.text(), "Continue to approval")
      assert.notInclude(unavailable.text(), "Decline")
      await unavailable.close()
    }
  } finally {
    Object.defineProperty(navigator, "credentials", { configurable: true, value: originalCreds })
  }
})

it(`Staff console sorts organizations lowest margin first, confirms suspension separately from support and refuses non-staff (spec/billing/index.md, "Story: Watch each organization's margin"; spec/identity/index.md, "Story: Answer a support question"; spec/identity/index.md, "Only staff suspend or reinstate an organization"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/containers/index.md, "Story: Clean up after me")`, async () => {
  const nonStaff = mountApp("/staff/organizations", { staff: false })
  await nonStaff.shows("Not found")
  await nonStaff.close()

  const ready = Promise.withResolvers<void>()
  const page = mountApp("/staff/organizations", { staff: true, directoryReady: ready.promise })
  await waitForUi(() => assert.isNotNull(document.querySelector('[aria-label="Loading organizations"]')))
  assert.notInclude(page.text(), "No organizations found")
  const staff = page.server.staff
  staff.status = 503
  ready.resolve()
  await page.shows("Could not load organizations")
  assert.notInclude(page.text(), "Trial Heavy")
  staff.status = 200
  const orgs = staff.organizations.splice(0)
  clickByText("Try again")
  await page.shows("No organizations found")
  staff.organizations.push(...orgs)
  clickByText("Refresh")
  await page.shows("Trial Heavy")
  await page.shows("Anchor Labs")

  const rows = [...document.querySelectorAll("tbody tr")].map((tr) => tr.textContent ?? "")
  assert.include(rows[0] ?? "", "Trial Heavy")
  assert.include(rows[1] ?? "", "Tidewater Studio")
  assert.include(rows[2] ?? "", "Anchor Labs")
  assert.include(rows[0] ?? "", "−$4.50")
  clickByText("Next")
  await page.shows("Workspace 22")
  assert.notInclude(page.text(), "Trial Heavy")
  assert.notInclude(page.text(), "$0.00")
  clickByText("Previous")
  await page.shows("Trial Heavy")

  const find = () => document.querySelector<HTMLInputElement>('input[aria-label="Find an organization"]') ?? assert.fail("Missing organization search")
  setInput(find(), "  Workspace 22  ")
  clickByText("Search")
  await page.shows("Workspace 22")
  assert.notInclude(page.text(), "Trial Heavy")
  assert.strictEqual(find().value, "Workspace 22")
  setInput(find(), "Workspace 22&offset=0")
  clickByText("Search")
  await page.shows("No matching organizations")
  clickByText("Clear search")
  await page.shows("Trial Heavy")

  const target = staff.organizations[0] ?? assert.fail("Missing organization")
  if (!("marginCents" in target) || target.marginCents === undefined) assert.fail("Missing margin")
  target.marginCents = 1
  clickByText("Refresh")
  await page.shows("Could not load organizations")
  assert.notInclude(page.text(), "Trial Heavy")
  target.marginCents = -450
  clickByText("Try again")
  await page.shows("Trial Heavy")
  const confirm = () => document.querySelector<HTMLInputElement>("main label input") ?? assert.fail("Missing name confirmation")
  assert.isNull(document.querySelector('[aria-label="Manage access for Anchor Labs"]'))
  clickByText("Manage access")
  setInput(confirm(), "Anchor Labs")
  clickByText("Suspend organization")
  assert.isEmpty(staff.changes)
  setInput(confirm(), target.name)
  target.name = "Updated Studio"
  clickByText("Suspend organization")
  await page.shows("Organization details changed")
  assert.deepStrictEqual(staff.changes, [{ org: target.id, name: "Trial Heavy", kind: "suspend" }])
  target.name = "Trial Heavy"
  clickByText("Refresh")
  await page.shows("Trial Heavy")
  clickByText("Manage access")
  setInput(confirm(), target.name)
  clickByText("Suspend organization")
  await page.shows("Suspended")
  clickByText("Manage access")
  setInput(confirm(), target.name)
  clickByText("Reinstate organization")
  await page.shows("Not suspended")
  assert.deepStrictEqual(staff.changes.slice(1), ["suspend", "reinstate"].map((kind) => ({ kind, org: target.id, name: target.name })))
  assert.isEmpty([...staff.visits])

  setInput(find(), "Trial")
  clickByText("Search")
  await page.shows("Trial Heavy")
  const openButtons = [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent?.trim() === "Open read-only")
  assert.lengthOf(openButtons, 1)
  staff.mismatch = true
  act(() => openButtons[0]?.click())
  await page.shows("Could not confirm the support view")
  assert.notInclude(page.text(), "Project Delta")
  staff.mismatch = false
  staff.inconsistentBill = true
  clickByText("Try again")
  await page.shows("Could not confirm the support view")
  assert.notInclude(page.text(), "$12.00")
  assert.notInclude(page.text(), "Project Delta")
  staff.inconsistentBill = false
  clickByText("Try again")
  await page.shows("Support view · read-only for Trial Heavy")
  assert.isNull(document.querySelector('[aria-label^="Manage access for"]'))
  await page.shows("Project Delta")
  assert.strictEqual(staff.visits.size, 1)
  assert.notInclude(page.text(), "$0.00")
  clickByText("Close support view")
  await page.shows("Trial Heavy")
  assert.strictEqual(find().value, "Trial")
  clickByText("Clear search")
  await page.shows("Anchor Labs")
  staff.mismatch = true
  clickByText("Open read-only")
  await page.shows("Could not confirm the support view")
  staff.mismatch = false
  staff.changed = true
  clickByText("Try again")
  await page.shows("The support summary changed")
  assert.notInclude(page.text(), "Project Delta")
  assert.notInclude(page.text(), "Try again")
  clickByText("Close support view")
  await page.shows("Trial Heavy")
  clickByText("Open read-only")
  await page.shows("Project Delta")
  assert.strictEqual(staff.visits.size, 3)
  await page.shows("8 prompts")
  await page.shows("2 active leases")
  clickByText("View as customer")
  await page.shows("1 waiting on you")
  await page.shows("118m 59s")
  const grid = document.querySelector('[aria-label="Project list"]') ?? assert.fail("Missing read-only workspace")
  assert.include(grid.textContent, "Project Delta")
  assert.isNull(grid.querySelector("a, button, input, textarea"))
  assert.notInclude(page.text(), "Requested a merge")
  clickByText("Back to usage")
  clickByText("Older activity")
  await page.shows("Updated a thread")
  await page.shows("Requested a merge")
  assert.strictEqual(staff.visits.size, 4)
  clickByText("Close support view")

  clickByText("Discounts")
  await page.shows("No active codes")
  assert.notInclude(page.text(), "New deal key")
  const inviteFields = document.querySelectorAll<HTMLInputElement>("form label input")
  setInput(inviteFields.item(0), "studio25")
  setInput(inviteFields.item(1), "25")
  setInput(inviteFields.item(2), "3")
  clickByText("Create code")
  await page.shows("STUDIO25")
  assert.deepInclude(staff.invites.get("promo_test"), { months: 3, percent: 25, code: "STUDIO25" })
  clickByText("Revoke")
  await page.shows("Stop new redemptions")
  assert.strictEqual(staff.invites.size, 1)
  clickByText("Stop new redemptions")
  await page.shows("No active codes")
  assert.strictEqual(staff.invites.size, 0)
  assert.notInclude(page.text(), "Nothing unowned at providers")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => ["Scan providers", "Delete"].includes(button.textContent ?? "")))
  clickByText("Cleanup")
  await page.shows("No sandboxes to clean up")
  const sandbox = { id: "sandbox_24", org: target.id, project: ids.make("ProjectId"), provider: "boat", kind: "sandbox",
    listed: true, running: false, owned: false, hours: 24, costCents: 267 }
  staff.orphans.push(sandbox)
  staff.complete = false
  clickByText("Refresh")
  await page.shows("Could not verify provider inventory")
  assert.notInclude(page.text(), "Delete…")
  staff.complete = true
  staff.status = 206
  clickByText("Refresh")
  await page.shows("Could not verify provider inventory")
  assert.notInclude(page.text(), sandbox.id)
  staff.status = 200
  for (const invalid of [{ org: ids.make("OrgId") }, { id: "other", owned: true }, { id: "other", running: true }, { id: "other", hours: 23 }, { id: "other", listed: false }]) {
    staff.orphans.push({ ...sandbox, ...invalid })
    clickByText("Refresh")
    await page.shows("Could not verify provider inventory")
    assert.notInclude(page.text(), "Delete…")
    staff.orphans.pop()
  }
  clickByText("Refresh")
  await page.shows("Boat sandbox sandbox_24")
  assert.include(page.text(), sandbox.org)
  assert.include(page.text(), sandbox.project)
  assert.include(page.text(), "Unowned for 24 hours · $2.67 spent")
  clickByText("Delete…")
  const confirmDelete = () => {
    const button = document.querySelector<HTMLButtonElement>('button[data-quint="sweepProvider"]') ?? assert.fail("Missing provider confirmation")
    assert.equal(button.dataset.story, 'spec/containers/index.md, "Story: Clean up after me"')
    assert.equal(button.textContent?.trim(), "Delete at provider")
    act(() => button.click())
  }
  clickByText("Cancel")
  assert.notInclude(page.text(), "Delete at provider")
  clickByText("Delete…")
  clickByText("Refresh")
  await page.shows("Delete…")
  assert.notInclude(page.text(), "Delete at provider")
  assert.isEmpty(staff.deletions)
  clickByText("Delete…")
  const moved = { ...sandbox, project: ids.make("ProjectId") }
  staff.orphans[0] = moved
  confirmDelete()
  await page.shows("The sandbox changed")
  await page.shows(moved.project)
  assert.notInclude(page.text(), sandbox.project)
  assert.notInclude(page.text(), "Delete at provider")
  assert.deepEqual(staff.deletions, [{ id: sandbox.id, container: sandbox.id, org: sandbox.org, project: sandbox.project }])
  staff.mismatch = true
  clickByText("Delete…")
  confirmDelete()
  await page.shows("Could not confirm deletion")
  await page.shows("Delete…")
  assert.notInclude(page.text(), "Delete at provider")
  staff.mismatch = false
  clickByText("Delete…")
  confirmDelete()
  await page.shows("No sandboxes to clean up")
  assert.isEmpty(staff.orphans)
  assert.deepEqual(staff.deletions.at(-1), { id: moved.id, container: moved.id, org: moved.org, project: moved.project })
  clickByText("Logs")
  await page.shows("Verified build")
  clickByText("Trial Heavy")
  const org = staff.organizations[0].id
  await waitForUi(() => assert.deepEqual(staff.logs.at(-1), { org }))
  await page.shows("Older events")
  clickByText("Older events")
  await page.shows("Earlier check")
  assert.deepEqual(staff.logs.at(-1), { org, before: { at: 1700000000000, position: 2 } })
  clickByText("Reset")
  await page.shows("Verified build")
  assert.deepEqual(staff.logs.at(-1), {})
  clickByText("Organizations")
  await page.shows("Trial Heavy")
  clickByText("Open read-only")
  await page.shows("Project Delta")
  const previous = Promise.withResolvers<void>()
  const revoked = Promise.withResolvers<void>()
  staff.accessDelays.push(previous.promise, revoked.promise)
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
  try {
    act(() => { document.dispatchEvent(new Event("visibilitychange")) })
    await waitForUi(() => assert.notInclude(page.text(), "Project Delta"))
    visibility.mockReturnValue("visible")
    act(() => { document.dispatchEvent(new Event("visibilitychange")) })
    await waitForUi(() => assert.lengthOf(staff.accessDelays, 1))
  } finally {
    visibility.mockRestore()
  }
  assert.notInclude(page.text(), "Project Delta")
  assert.notInclude(page.text(), "Trial Heavy")
  staff.granted = false
  act(() => { window.dispatchEvent(new Event("focus")) })
  await waitForUi(() => assert.isEmpty(staff.accessDelays))
  assert.notInclude(page.text(), "Project Delta")
  revoked.resolve()
  await page.shows("Not found")
  await act(async () => {
    previous.resolve()
    await previous.promise
  })
  assert.notInclude(page.text(), "Project Delta")
  assert.notInclude(page.text(), "Trial Heavy")
  assert.strictEqual(staff.visits.size, 5)
  await page.close()
})
