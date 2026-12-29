// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/projects/index.md, "Story: Keep my work mine"; spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/swarm/index.md, "Story: Give a goal and let it run"; spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"; spec/prd/index.md, "Story: See whether each rule holds"; spec/checks/index.md, "Story: Check every change"; spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"; spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Reach the store"; spec/builds/index.md, "Story: Try it on a device I don't own"; spec/approvals/index.md, "Story: Answer from anywhere"; spec/approvals/index.md, "Story: Step up for anything risky"; spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/billing/index.md, "Story: Try before paying"; spec/keys/index.md, "Story: Redeem a key"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/hosting/index.md, "Story: Ship to production safely"; spec/hosting/index.md, "Story: Use my own domain"; spec/hosting/index.md, "Story: Keep secrets in their environment"; spec/hosting/index.md, "Story: Run a long-lived backend"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Close the organization"; spec/billing/index.md, "Story: Watch each organization's margin"; spec/identity/index.md, "Story: Answer a support question"; spec/containers/index.md, "Story: Clean up after me"
// @vitest-environment happy-dom
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http"
import type { AddressInfo } from "node:net"
import { assert, it } from "@effect/vitest"
import nativeWorkflow from "@repo/native/slop-native.json" with { type: "json" }
import checksWorkflow from "@vc/checks/slop-checks.json" with { type: "json" }
import { BuyDomainInput, initial as initialWallet, type WorkspaceOffer, PlanQuoteSchema, ProjectBudgetRow, QuoteDomainInput, StopRenewalInput } from "@vc/billing"
import { ids, mostSubscriptions, threadNumberOf } from "@vc/kit"
import { Layer, ManagedRuntime, Schema } from "effect"
import { TestClock } from "effect/testing"
import { DetachedWindowAPI } from "happy-dom"
import { act } from "react"
import { createRoot } from "react-dom/client"
import { afterEach, vi } from "vitest"
import { approvalServer, expired, pending as pendingApproval, policy, webRequest } from "./web-contract.ts"
import { nativeTarget } from "./native-target.ts"
import { waitForUi } from "./wait-for-ui.ts"
import { App } from "../src/App.tsx"
import { clearHomeDraft, loadHomeDraft, restoreHomeDraft, saveHomeDraft } from "../src/attachments.ts"
import { makeHttpLists } from "../src/lists.vibe"
import { navigate } from "../src/location.ts"
import { makeHttpSession, type OrgLink, type Provider } from "../src/session.vibe"
import { makeHttpTransport, setConnectionState } from "../src/transport.vibe"

await import("../src/Workspace.tsx")

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

type Role = "Owner" | "Admin" | "Developer" | "Billing"

interface LoopbackOptions {
  readonly interruptFirstBuild?: boolean
  readonly failFirstSession?: boolean
  readonly stallFirstWatchError?: boolean
  readonly anotherWorkspace?: boolean
  readonly billingOrgs?: ReadonlyArray<OrgLink & { readonly slug: string }>
  readonly membershipReady?: (subscriptions: ReadonlyArray<string>) => Promise<void>
  readonly role?: Role
  readonly staff?: boolean
  readonly signedIn?: boolean
  readonly workspaceApproval?: boolean
  readonly stepUpTools?: ReadonlySet<string>
  readonly toolDelays?: ReadonlyMap<string, Promise<void>>
  readonly checkoutOrg?: string
  readonly agentProject?: string
  readonly projectListReady?: Promise<void>
  readonly organizationReady?: Promise<void>
  readonly deviceDenialReady?: Promise<void>
  readonly firstOrg?: string
  readonly needsPasskey?: boolean
  readonly publishRelease?: boolean
  readonly sharedComments?: ReviewState["comments"]
  readonly interruptReview?: boolean
  readonly failCreateProject?: string
  readonly failCreateOrg?: string
  readonly interruptAcceptance?: boolean
}

interface ToolRecord {
  readonly tool: string
  readonly input: Record<string, unknown>
  readonly idem?: string | ReadonlyArray<string>
  readonly ask?: string | ReadonlyArray<string>
}

interface ReviewState {
  me?: { name: string; subscribed: boolean; verdict?: "approved" | "changes" }
  project: string
  versions: Array<{ readonly n: number; readonly minutesAgo: number; readonly url: string }>
  comments: Array<{
    readonly n: number
    readonly v: number
    readonly x: number
    readonly y: number
    readonly by: string
    readonly text: string
    readonly state: "open" | "sent" | "resolved"
    readonly replies: ReadonlyArray<{ readonly n: number; readonly by: string; readonly text: string }>
  }>
  since?: { readonly versions: ReadonlyArray<number>; readonly fixed: ReadonlyArray<number> }
}

const cleanups: Array<() => void | Promise<void>> = []

afterEach(async () => {
  setConnectionState("connected")
  for (const fn of cleanups.splice(0).reverse()) await fn()
})

const sharedLink = "a".repeat(64)
const reviewedProject = ids.make("ProjectId")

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
  "access-control-allow-headers": "content-type, idempotency-key, x-csrf-token, x-vibecloud-ask, x-slop-person, x-vibecloud-support, accept",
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

const listPage = (url: URL, rows: ReadonlyArray<unknown>, maximum = 50) => {
  const offset = Number(url.searchParams.get("offset") ?? 0)
  const limit = Math.min(maximum, Number(url.searchParams.get("limit") ?? 50))
  return { items: rows.slice(offset, offset + limit), limit, offset }
}

async function startLoopbackServer(options: LoopbackOptions = {}) {
  const role = options.role ?? "Owner"
  const staff = options.staff === true
  let signedIn = options.signedIn ?? true
  let user = options.firstOrg === undefined
    ? { id: "mara", name: "Mara Okafor", email: "mara@tidewater.example" }
    : { id: "mara", name: "mara.okafor@tidewater.example", email: "mara.okafor@tidewater.example" }
  let failSession = options.failFirstSession
  let stallWatch = options.stallFirstWatchError
  let organization = options.firstOrg === undefined ? { id: options.checkoutOrg, slug: "tidewater", name: "Tidewater Studio" } : undefined
  const organizationId = organization?.id ?? "tidewater"
  const harbor = options.sharedComments || options.workspaceApproval ? reviewedProject : "harbor"
  const harborCell = `project:${organizationId}/${harbor}`
  const approval = approvalServer(organizationId, "CapRaise", 2000)
  let preferences = policy
  const directory = [
    { id: ids.make("OrgId"), name: "Trial Heavy", slug: "trial-heavy", suspended: true, builders: 1, revenueCents: 0, costCents: 450, marginCents: -450 },
    { id: organizationId, name: "Tidewater Studio", slug: "tidewater", suspended: false, builders: 2, revenueCents: 9000, costCents: 6200, marginCents: 2800 },
    { id: ids.make("OrgId"), name: "Anchor Labs", slug: "anchor", status: "Active", builders: 4, revenueCents: 18000, costCents: 6000, marginCents: 12000 },
  ]
  const suspensionHistory = [
    { org_id: organizationId, project_id: "", event_id: "a3", event_kind: "identity_reinstate", actor: "Slop staff",
      summary: "Slop staff reinstated the organization", occurred_at: 1_750_050_000_000 },
    { org_id: organizationId, project_id: "", event_id: "a2", event_kind: "identity_suspend", actor: "Slop staff",
      summary: "Slop staff suspended the organization", occurred_at: 1_750_020_000_000 },
  ]
  const exportDelays = new Array<Promise<void>>()
  const activityDelays = new Array<Promise<void>>()
  const activityPages: Array<string> = []
  const interruptedPages: Array<"missing" | "other" | "incomplete"> = []
  const visits = new Map<string, { org_id: string; project_id: string; event_id: string; actor: string; event_kind: string; summary: string; occurred_at: number }>()
  let replacement: typeof organization
  const joinedOrg = { id: ids.make("OrgId"), slug: "harbor-group", name: "Harbor Group" }
  const expiresAt = new Date(Date.now() + 5 * 86_400_000).toISOString()
  const received = {
    id: "inv-99", email: "mara@tidewater.example", organizationId: joinedOrg.id, organizationName: joinedOrg.name,
    inviterEmail: "sam@harbor.example", role: "developer", status: "pending", expiresAt,
  }
  const members = [
    { id: "m-1", organizationId, userId: "mara", role: role.toLowerCase(), user: { id: "mara", name: "Mara Okafor", email: received.email } },
    { id: "m-2", organizationId, userId: "devon", role: "developer", user: { id: "devon", name: "Devon Brooks", email: "devon@tidewater.example" } },
  ]
  const invitations: Array<{ id: string; organizationId: string; email: string; role: string; status: string; expiresAt: string }> = []
  let hasPasskey = options.needsPasskey !== true
  const toolCalls: Array<ToolRecord> = []
  const pending = new Set(["HBRK4472", "KQ7M2298"])
  const claimed = new Set<string>()
  const decisions: Array<{ readonly path: string; readonly body: Record<string, unknown> }> = []
  const connections = [{ id: "grant-1", name: "Slop CLI", clientId: "terminal-1", scopes: ["openid", "mcp"], createdAt: new Date().toISOString() }]
  const signInReturns: Array<unknown> = []
  const pendingSignIns = new Map<string, { callbackURL: string; errorCallbackURL: string }>()
  const resume = "R".repeat(32)
  let pendingConsent: string | undefined
  let invalidCallback = false
  const checkoutUrl = "https://checkout.stripe.com/g/pay/cs_test_wallet"
  let portalSessions = 0
  let checkoutAsk = ids.make("AskId")
  let planQuote = ids.make("IdemKey")
  const replaceQuote = () => (planQuote = ids.make("IdemKey"))
  let domainOrder = ids.make("IdemKey")
  const domainProject = ids.make("ProjectId")
  let checkoutIdem: string | ReadonlyArray<string> | undefined
  let approvedCheckout = false
  let omitPlanReceipt = false
  let expireCheckout = false
  let releaseCandidate = { revisionId: options.workspaceApproval ? "repo:harbor/refs/heads/main" : "verified-main-push", sha: "b".repeat(40), branch: 0, version: 13, storage: "postgresAndFiles" }
  const releaseAsk = ids.make("AskId")
  let packageAsk = ids.make("AskId")
  let packageRequest: ToolRecord | undefined
  let verifiedPackage = false
  let releaseIdem: ToolRecord["idem"]
  let assertedRelease = false
  let replaceOnAssertion: "request" | "candidate" | undefined
  let releaseRequest = { requestSeq: 16, requestedAt: Date.now() }
  const issueRelease = () => {
    releaseRequest = { requestSeq: releaseRequest.requestSeq + 1, requestedAt: Date.now() }
    releaseStatus = "requested"
  }
  let releaseStatus: "requested" | "approved" | "publishing" | undefined
  let releaseRead: "available" | "drop-next" | "dropped" = "available"
  let customDomainsAvailable = false
  let hostname = ""
  let domainStatus: "pending" | "active" | "removing" = "pending"
  let productionStatus: "live" | "stopped" | undefined = "live"
  let liveRelease = { revisionId: "previous-main-push", sha: "a".repeat(40), version: 12, url: "https://harbor.slop.example", status: "live", storage: "database" }
  const history = [{ revisionId: "archived-main-push", sha: "1".repeat(40), version: 11, storage: "databaseAndFiles" }]
  let switchingTo: (typeof history)[number] | undefined
  let seq = 1
  const watchers = new Map<ServerResponse, Set<string>>()
  const paused = new Set<string>()

  let projects = [
    ...(options.agentProject ? [
      ...Array.from({ length: 50 }, (_, i) => ({ id: ids.make("ProjectId"), name: `Recent project ${i + 1}`, running: 0, waiting: 0 })),
      { id: options.agentProject, name: "Kayak Rentals", running: 0, waiting: 1 },
    ] : []),
    { id: harbor, name: "Harbor Booking", running: 2, waiting: 1 },
    { id: "fieldnotes", name: "Fieldnotes", running: 0, waiting: 0 },
    ...(options.checkoutOrg ? [{ id: domainProject, name: "Domain project", running: 0, waiting: 0 }] : []),
  ]
  const deletedProjects: Array<{ id: string; name: string; daysLeft: number }> = [{ id: ids.make("ProjectId"), name: "Old Landing", daysLeft: 18 }]
  const deletionAsk = ids.make("AskId")
  const closeAsk = ids.make("AskId")
  let closeIdem: ToolRecord["idem"]
  let closeApproved = false
  let unconfirmedRestore = false
  let deletionIdem: ToolRecord["idem"]
  let deletionApproved = false
  let rejectNextRestore = false
  let denyDeletedList = false
  const trash = { unavailable: false }
  let waitingWatches = 0
  const inbox = { status: 200, failures: 0 }
  const questionThread = ids.make("ThreadId")
  let waitingRows = [
    ...(options.workspaceApproval ? [{ ask_id: pendingApproval, org_id: organizationId, data: { title: "Review spending cap increase" }, created_at: Date.now() - 120_000 }] : []),
    ...(options.workspaceApproval ? [harbor, domainProject].map((project) => ({
      org_id: organizationId, project_id: project, ask_id: questionThread, data: { id: questionThread, project, title: "Choose an address" },
    })) : []),
    { id: "w1", title: "Approve deposit refund grace period", project: harbor, minutesAgo: 10 },
  ]
  const runningRows = [
    { thread: "t1", title: "Deposit refund flow", harness: "Claude Code", where: "MacBook Air", minutes: 9 },
    { thread: "t2", title: "Berth calendar", harness: "Codex CLI", where: "Cloud box", minutes: 3 },
  ]

  const replyResponses: Array<Promise<200 | 409 | "disconnect" | "unconfirmed">> = []
  const delegationResponses: Array<Promise<"disconnect" | {
    thread: string
    state?: { version: number } | { prdVersion: number }
    standings?: Array<{ id: number; specVersion: number }>
  }>> = []
  const stopEmailResponses: Array<{ status: number; stopped: boolean }> = []
  const reviewState: ReviewState = {
    project: "Harbor Booking",
    versions: [
      { n: 2, minutesAgo: 15, url: `https://tenant.slop.tech/_slop/review/${"c".repeat(64)}/${"2".repeat(40)}/` },
      { n: 1, minutesAgo: 200, url: `https://tenant.slop.tech/_slop/review/${"c".repeat(64)}/${"1".repeat(40)}/` },
    ],
    comments: options.sharedComments ?? [
      { n: 1, v: 2, x: 40, y: 30, by: "Nadia (Client)", text: "Make the deposit total bolder", state: "open", replies: [] },
    ],
  }

  const wallet = {
    ...initialWallet,
    made: true, spent: 4200, cap: 20000, balance: 4200, trialCredit: 0, included: 0,
    cashSpent: 3200, markupSpent: 700, paidFor: 3, planCharged: 7500, buildsPaused: false,
    projectCap: 6543, projectSpent: 347, dormantClosed: false,
  }
  const active = { phase: "Active", suspended: false, daysDeleted: 0 }
  const joinedIdentity = { name: joinedOrg.name, role: "Developer", ...active }
  const scenes: Record<string, unknown> = {
    "org:tidewater/identity/mara": { name: "Tidewater Studio", role, ...active },
    ...(options.anotherWorkspace ? { [`org:${joinedOrg.id}/identity/mara`]: joinedIdentity } : {}),
    ...(options.checkoutOrg === undefined ? {} : {
      [`org:${options.checkoutOrg}/identity/mara`]: { watched: role, ...active },
      [`org:${options.checkoutOrg}/billing/`]: wallet,
      [`project:${options.checkoutOrg}/${domainProject}/projects/${domainProject}`]: {
        phase: "Active", name: "", provisioned: 4, mirrored: false, running: 0, waiting: 0,
      },
    }),
    "org:tidewater/keys/": { held: false },
    "org:tidewater/billing/": {
      spentCents: 4200,
      capCents: 20000,
      balanceCents: 4200,
      registration: { mode: "sandbox", wallet, orders: [] },
      month: "December",
      includedCents: 1000,
      lines: [
        { line: "Machines", providerCents: 900, markupCents: 180 },
        { line: "Hosting", providerCents: 2600, markupCents: 520 },
      ],
      projectCaps: [
        { id: "harbor", name: "Harbor Booking", spentCents: 1200, capCents: 5000 },
      ],
      invoices: [
        { kind: "planInvoice", id: "in_november", periodStart: Date.UTC(2026, 10, 1), periodEnd: Date.UTC(2026, 11, 1),
          totalCents: 3800, refundedCents: 0, creditHundredths: 5700, status: "paid" },
      ],
    },
    [`org:${organizationId}/identity/`]: active,
    [`${harborCell}/hosting/`]: { pushed: 1, production: 0, paused: false, stopped: false },
    "thread:tidewater/harbor/t1/chat/": {
      autoMerge: false,
      goal: { id: "g1", title: "Ship berth deposits", done: 1, total: 2, running: true },
      threads: [
        {
          id: "t1",
          title: "Deposit refund flow",
          state: "review",
          harness: "Claude Code",
          where: "MacBook Air",
          checksPassed: true,
          diffFilename: "src/deposits.ts",
          diff: "@@ -1,2 +1,3 @@\n export const minDays = 2\n-export const refundPct = 50\n+export const refundPct = 80\n+export const graceHours = 24",
          checkLog: "pnpm check: all green",
          stages: [
            { name: "Generate", state: "ok", secs: 2 },
            { name: "Types", state: "ok", secs: 4 },
            { name: "Tests", state: "ok", secs: 6 },
          ],
          messages: [
            { id: "m1", from: "user", text: "Add 24-hour refund grace period", mode: "build" },
            { id: "m2", from: "agent", text: "Updated deposit policy and tests." },
          ],
        },
        { id: "t2", title: "Berth calendar", state: "review", previewUrl: "tidewater--harbor--t2.preview.slop.tech", messages: [] },
      ],
    },
    "project:tidewater/harbor/prd/": {
      sections: [
        {
          id: "deposits",
          title: "Deposits and refunds",
          body: "Guests pay a 25% deposit on booking.",
          stories: [
            {
              spec: "payments",
              story: "s4",
              title: "Refund a cancelled stay",
              drift: "ok",
              rules: [
                { id: "r1", title: "Refunds never exceed the deposit", state: "proved", quint: "val noOverRefund = refunded <= deposit" },
                { id: "r2", title: "24-hour grace period returns 100%", state: "tested" },
                { id: "r3", title: "Late cancellation keeps fee", state: "failing" },
              ],
            },
          ],
        },
      ],
    },
    [`${harborCell}/review/review`]: { version: 2 },
    "project:tidewater/harbor/hosting/ship": {
      web: {
        production: { version: "v12", url: "harbor.slop.example", state: "live" },
        previews: [{ version: "v13", title: "Grace period refund", url: "tidewater--harbor--t13.preview.slop.tech", state: "ok" }],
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
    "project:tidewater/harbor/builds/linux": { platform: "Linux", engine: "GitHubNative", added: true, device: "NoDevice", paused: true, idle: 0, keptRecordings: 0 },
    "project:tidewater/harbor/builds/ios": { platform: "Ios", added: true, device: "Live", paused: false, idle: 480, keptRecordings: 1 },
    "project:tidewater/harbor/builds/android": { platform: "Android", added: true, device: "NoDevice", paused: false, idle: 0, keptRecordings: 0 },
    "project:tidewater/harbor/builds/macos": { platform: "MacOs", added: true, device: "Live", paused: false, idle: 0, keptRecordings: 0 },
    "project:tidewater/harbor/builds/windows": { platform: "Windows", added: true, device: "NoDevice", paused: false, idle: 0, keptRecordings: 0 },
    "project:tidewater/harbor/builds/web": { platform: "Web", added: false, device: "NoDevice", paused: false, idle: 0, keptRecordings: 0 },
    "project:tidewater/harbor/builds/pwa": { platform: "Ios", added: false, device: "NoDevice", paused: false, idle: 0, keptRecordings: 0 },
    "project:tidewater/harbor/projects/harbor": {
      phase: "Active", name: "Harbor Booking", provisioned: 4, mirrored: false,
      autoMerge: false,
      maxParallel: 8,
      cloneUrl: "https://slop.example/tidewater/harbor.git",
      githubRepo: "tidewater/harbor",
      cacheHitPercent: 94,
      secrets: [{ name: "STRIPE_SECRET_KEY", env: "Production", setMinutesAgo: 30 }],
      containers: [
        { id: "harbor-1", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "ready", rateCentsPerHour: 5 },
      ],
      sweeps: [{ id: "sw1", what: "Slept idle container harbor-0", savedCents: 420, minutesAgo: 120 }],
    },
    ...approval.frames,
    [`org:${organizationId}/approvals/mara`]: preferences,
  }

  for (const { id, name } of options.billingOrgs ?? []) scenes[`org:${id}/identity/mara`] = { name, role: "Billing", ...active }
  const rowsBySub = new Map<string, ReadonlyArray<unknown>>()
  const devices = new Map<string, { activeDeviceSessionId?: string; lastRecordingUrl?: string; lastDeviceSeconds?: number; recordingForLatest?: boolean }>([
    ["ios", { activeDeviceSessionId: "sim-1", lastRecordingUrl: "https://r2.slop.example/rec-1.mp4" }],
    ["macos", { activeDeviceSessionId: "mac-1" }],
  ])
  const published = { link: sharedLink, threadId: "t1", sha: "2".repeat(40), version: 2 }
  const board = {
    kind: "reviewBoard", version: 2, approvals: 0, changes: 0, comments: reviewState.comments,
    share: { ...published, on: !!options.sharedComments, opens: 3 },
  }
  rowsBySub.set(`${harborCell}/review/review`, [board])
  rowsBySub.set(`${harborCell}/hosting/`, [{
    kind: "hosting_detail",
    previews: [options.sharedComments
      ? { thread: 1, threadId: published.threadId, sha: published.sha, previewUrl: `https://tenant.slop.tech/_slop/preview/${"a".repeat(64)}/${published.sha}/`, state: "Live" }
      : { thread: 1, threadId: "t1", previewUrl: "https://tidewater--harbor--t1.preview.slop.tech", state: "Live" }],
  }])
  if (options.checkoutOrg !== undefined) {
    rowsBySub.set(`org:${options.checkoutOrg}/billing/`, [
      { kind: "walletRefunds", organizationActive: true, refundableCents: 4200 }, { kind: "domainRegistrar", sandbox: true },
    ])
  }
  const publish = (sub: string, nextState: unknown, rows?: ReadonlyArray<unknown>, position = ++seq) => {
    paused.delete(sub)
    scenes[sub] = nextState
    if (rows !== undefined) rowsBySub.set(sub, rows)
    const frame = { seq: position, state: nextState, rows: rowsBySub.get(sub) }
    const payload = `event: frame\ndata: ${JSON.stringify({ sub, frame })}\n\n`
    for (const [res, subscriptions] of watchers) {
      if (!res.writableEnded && subscriptions.has(sub)) res.write(payload)
    }
  }
  const revoke = (sub: string) => {
    for (const [res, subscriptions] of watchers) {
      if (res.writableEnded || !subscriptions.delete(sub)) continue
      res.write(`event: forbidden\ndata: ${JSON.stringify({ sub })}\n\n`)
      if (!subscriptions.size) res.end()
    }
  }

  const server: Server = createServer((req, res) => {
    void (async () => {
      if (req.method === "OPTIONS") {
        res.writeHead(204, corsHeaders(req))
        res.end()
        return
      }
      const url = new URL(req.url ?? "/", "http://127.0.0.1")
      const path = url.pathname

      if (path === "/api/v1/review/stop-email" && req.method === "POST") {
        const body = await readJsonBody(req)
        decisions.push({ path, body })
        const result = stopEmailResponses.shift()
        if (!result) return writeJson(req, res, 409, {})
        if (result.status === 200 && result.stopped && reviewState.me) reviewState.me.subscribed = false
        return writeJson(req, res, result.status, { stopped: result.stopped })
      }
      if (path === "/auth/get-session") {
        if (failSession) {
          failSession = false
          return writeJson(req, res, 503, {})
        }
        if (!signedIn) return writeJson(req, res, 401, { error: "unauthorized" })
        return writeJson(req, res, 200, { user })
      }
      if (path.startsWith("/auth/organization/") && req.headers["x-slop-person"] !== user.id) {
        return writeJson(req, res, 403, { code: "ACCOUNT_CHANGED" })
      }
      if (path.startsWith("/auth/agent-connections")) {
        if (!signedIn || req.headers["x-slop-person"] !== "mara") return writeJson(req, res, 403, { code: "ACCOUNT_CHANGED" })
        if (path === "/auth/agent-connections" && req.method === "GET") return writeJson(req, res, 200, { connections })
        if (path === "/auth/agent-connections/disconnect" && req.method === "POST") {
          const body = await readJsonBody(req)
          decisions.push({ path, body })
          const index = connections.findIndex((agent) => agent.id === body.id)
          if (index < 0) return writeJson(req, res, 404, {})
          connections.splice(index, 1)
          return writeJson(req, res, 200, { success: true })
        }
      }
      if (path === "/auth/organization/list") {
        if (!signedIn) return writeJson(req, res, 401, [])
        const orgs = organization === undefined ? [] : [{ ...organization, ...(role === "Owner" ? { soleOwner: false } : {}) }]
        if (replacement) orgs.push(replacement)
        if (options.billingOrgs) orgs.unshift(...options.billingOrgs)
        if (options.anotherWorkspace) orgs.unshift(joinedOrg)
        if (received.status === "accepted") orgs.push(joinedOrg)
        return writeJson(req, res, 200, orgs)
      }
      if (path === "/auth/organization/create") {
        const { name, slug } = await readJsonBody(req)
        if (options.organizationReady) await options.organizationReady
        if (options.failCreateOrg !== undefined) {
          return writeJson(req, res, 400, { message: options.failCreateOrg })
        }
        if (!signedIn || typeof name !== "string" || typeof slug !== "string" || replacement || organization?.slug === slug) {
          return writeJson(req, res, 400, { error: "Could not create the organization." })
        }
        const created = { id: options.firstOrg ?? ids.make("OrgId"), slug, name }
        if (organization) replacement = created
        else organization = created
        const identity = `org:${created.id}/identity/mara`
        publish(identity, scenes[identity] ?? { name, role: "Owner", ...active })
        scenes[`org:${created.id}/billing/`] = { spent: 0, cap: 20000, balance: 0 }
        return writeJson(req, res, 503, { error: "Try again." })
      }
      if (path === "/auth/human-check") return writeJson(req, res, 200, { siteKey: null })
      if (path === "/auth/sign-in/magic-link") {
        signInReturns.push((await readJsonBody(req)).callbackURL)
        return writeJson(req, res, 200, { ok: true })
      }
      if (path === "/auth/sign-in/social") {
        const { provider, callbackURL, errorCallbackURL } = await readJsonBody(req)
        if ((provider !== "google" && provider !== "github") || typeof callbackURL !== "string" || typeof errorCallbackURL !== "string") return writeJson(req, res, 400, { message: "Invalid sign-in" })
        signInReturns.push(callbackURL)
        const url = `https://oauth.example/${provider}/${ids.make("IdemKey")}`
        pendingSignIns.set(url, { callbackURL, errorCallbackURL })
        return writeJson(req, res, 200, { redirect: true, url })
      }
      if (path === "/auth/passkey/list-user-passkeys") {
        return writeJson(req, res, 200, hasPasskey ? [{ id: "pk-1" }] : [])
      }
      if (path === "/auth/passkey/generate-register-options") {
        return writeJson(req, res, 200, {
          challenge: "dGVzdC1jaGFsbGVuZ2U",
          rp: { id: "127.0.0.1", name: "slop.tech" },
          user: { id: "bWFyYQ", name: "mara@tidewater.example", displayName: "Mara Okafor" },
          pubKeyCredParams: [{ type: "public-key", alg: -7 }],
        })
      }
      if (path === "/auth/passkey/verify-registration") {
        const body = await readJsonBody(req)
        if (!signedIn || hasPasskey || req.headers["x-vibecloud-ask"] !== undefined || !("response" in body)) {
          return writeJson(req, res, 400, { error: "Could not add the passkey." })
        }
        hasPasskey = true
        return writeJson(req, res, 200, { id: "pk-1" })
      }
      if (path === "/auth/passkey/generate-authenticate-options") {
        return writeJson(req, res, 200, { challenge: "dGVzdC1jaGFsbGVuZ2U", rpId: "127.0.0.1", allowCredentials: hasPasskey ? [{ id: "Y3JlZC0x" }] : [] })
      }
      if (path === "/auth/passkey/verify-authentication") {
        if (req.headers["x-vibecloud-ask"] !== undefined) {
          const body = await readJsonBody(req)
          const ask = req.headers["x-vibecloud-ask"]
          if (!hasPasskey || !("response" in body)) {
            return writeJson(req, res, 403, { error: "no approval" })
          }
          if (ask === releaseAsk && releaseIdem !== undefined && releaseStatus === "requested") {
            assertedRelease = true
            if (replaceOnAssertion === "request") {
              issueRelease()
              replaceOnAssertion = undefined
            } else if (replaceOnAssertion === "candidate") {
              releaseStatus = undefined
              releaseCandidate = { revisionId: "new-main-push", sha: "c".repeat(40), branch: 0, version: 14, storage: "postgres" }
            }
          } else if (ask === packageAsk && packageRequest?.idem !== undefined) verifiedPackage = true
          else if (ask === deletionAsk && deletionIdem !== undefined) deletionApproved = true
          else if (ask === closeAsk && closeIdem !== undefined) closeApproved = true
          else if (ask === checkoutAsk && checkoutIdem !== undefined) approvedCheckout = true
          else if (!approval.verify(ask)) return writeJson(req, res, 403, { error: "no approval" })
        }
        signedIn = true
        return writeJson(req, res, 200, { user: { id: "mara" } })
      }
      if (path === "/auth/sign-out") {
        signedIn = false
        return writeJson(req, res, 200, { success: true })
      }
      if (path === "/auth/device") {
        const code = url.searchParams.get("user_code")
        if (!code || !pending.has(code)) return writeJson(req, res, 400, { error: "invalid_request" })
        const status = { user_code: code, status: "pending" }
        if (!signedIn) return writeJson(req, res, 200, status)
        claimed.add(code)
        return writeJson(req, res, 200, { ...status, client_id: "cli", scope: "openid profile email offline_access mcp", resource: `${baseUrl}/mcp` })
      }
      if (path === "/auth/oauth2/public-client" && signedIn && url.searchParams.get("client_id") === "cli") {
        return writeJson(req, res, 200, { client_id: "cli", client_name: "Slop CLI on MacBook Air" })
      }
      if (path === "/auth/oauth2/consent-request") {
        const body = await readJsonBody(req)
        const query = body.resume === resume ? pendingConsent : body.query
        if (typeof query !== "string" || !["signed", "renewed", "redirect", "switched"].includes(new URLSearchParams(query).get("sig") ?? "")) {
          return writeJson(req, res, 400, {})
        }
        if (signedIn) return writeJson(req, res, 200, { query, person: "mara" })
        pendingConsent = query
        return writeJson(req, res, 200, { resume })
      }
      if (path === "/auth/oauth2/consent") {
        const body = await readJsonBody(req)
        if (!signedIn || req.headers["x-slop-person"] !== "mara" || typeof body.oauth_query !== "string") return writeJson(req, res, 403, {})
        decisions.push({ path, body })
        const params = new URLSearchParams(body.oauth_query)
        const callback = new URL(params.get("redirect_uri") ?? "")
        callback.searchParams.set("iss", `${baseUrl}/auth`)
        callback.searchParams.set("state", params.get("state") ?? "")
        callback.searchParams.set(body.accept ? "code" : "error", body.accept ? "protected" : "access_denied")
        if (invalidCallback) callback.hostname = "other.example"
        return writeJson(req, res, 200, { redirect: true, url: callback.href })
      }
      if (req.method === "POST" && (path === "/auth/device/approve" || path === "/auth/device/deny")) {
        const body = await readJsonBody(req)
        decisions.push({ path, body })
        if (!signedIn || typeof body.userCode !== "string" || !claimed.has(body.userCode) || !pending.delete(body.userCode)) {
          return writeJson(req, res, 400, { error: "invalid_request" })
        }
        if (path === "/auth/device/deny" && options.deviceDenialReady) await options.deviceDenialReady
        return writeJson(req, res, 200, { success: true })
      }
      if (signedIn && path === "/auth/organization/get-invitation" && url.searchParams.get("id") === received.id) {
        return writeJson(req, res, 200, received)
      }
      if (signedIn && path === "/auth/organization/accept-invitation" && req.method === "POST") {
        const body = await readJsonBody(req)
        if (body.invitationId !== received.id || received.status !== "pending") return writeJson(req, res, 400, {})
        received.status = "accepted"
        scenes[`org:${joinedOrg.id}/identity/mara`] = joinedIdentity
        if (options.interruptAcceptance) return writeJson(req, res, 500, { message: "Response interrupted after acceptance." })
        const member = { id: "m-3", userId: "mara", organizationId: joinedOrg.id, role: received.role }
        return writeJson(req, res, 200, { invitation: received, member })
      }
      if (signedIn && path === "/auth/organization/leave" && req.method === "POST") {
        const body = await readJsonBody(req)
        if (received.status === "accepted" && body.organizationId === joinedOrg.id) {
          received.status = "left"
          return writeJson(req, res, 503, { message: "Response interrupted after leaving." })
        }
        if (!organization || body.organizationId !== organizationId) return writeJson(req, res, 400, {})
        if (role === "Owner") return writeJson(req, res, 400, { code: "YOU_CANNOT_LEAVE_THE_ORGANIZATION_AS_THE_ONLY_OWNER" })
        organization = undefined
        return writeJson(req, res, 200, members[0])
      }
      if (signedIn && url.searchParams.get("organizationId") === organizationId) {
        if (path === "/auth/organization/list-members") {
          const offset = Number(url.searchParams.get("offset"))
          return writeJson(req, res, 200, { members: members.slice(offset, offset + 1), total: members.length })
        }
        if (path === "/auth/organization/list-invitations") return writeJson(req, res, 200, invitations)
      }
      if (signedIn && path.startsWith("/auth/organization/") && req.method === "POST" && organization && role === "Owner") {
        const body = await readJsonBody(req)
        if (path === "/auth/organization/cancel-invitation") {
          const invitation = invitations.find((item) => item.id === body.invitationId)
          if (!invitation) return writeJson(req, res, 404, {})
          invitation.status = "canceled"
          return writeJson(req, res, 200, invitation)
        }
        if (body.organizationId !== organizationId) return writeJson(req, res, 400, {})
        if (path === "/auth/organization/invite-member" && typeof body.email === "string" && body.role === "developer") {
          const invitation = { id: "inv-56", organizationId, email: body.email, role: body.role, status: "pending", expiresAt }
          invitations.push(invitation)
          return writeJson(req, res, 200, invitation)
        }
        if (path === "/auth/organization/update" && body.data && typeof body.data === "object" && "name" in body.data && typeof body.data.name === "string") {
          organization.name = body.data.name
          return writeJson(req, res, 200, organization)
        }
        if (path === "/auth/organization/update-member-role" && body.memberId === "m-2" && body.role === "billing") {
          const target = members.find((item) => item.id === body.memberId)
          if (!target) return writeJson(req, res, 404, {})
          target.role = body.role
          return writeJson(req, res, 503, { message: "The team update was interrupted." })
        }
        if (path === "/auth/organization/remove-member" && body.memberIdOrEmail === "m-2") {
          return writeJson(req, res, 200, { member: members.pop() })
        }
        return writeJson(req, res, 400, {})
      }

      if (path === "/api/v1/generation") {
        if (!signedIn || req.headers["x-slop-person"] !== "mara") return writeJson(req, res, 403, {})
        return writeJson(req, res, 200, { org: url.searchParams.get("org"), person: "mara", kind: "trial" })
      }
      if (path === "/api/v1/staff/access" || path === "/api/v1/lists/orgs" || path === "/api/v1/staff/invites") {
        if (!signedIn || req.headers["x-slop-person"] !== "mara") return writeJson(req, res, 403, {})
        if (path === "/api/v1/staff/access") return writeJson(req, res, 200, { staff })
        if (!staff) return writeJson(req, res, 403, {})
        if (path === "/api/v1/staff/invites") return writeJson(req, res, 200, { items: [] })
        const limit = Number(url.searchParams.get("limit"))
        const offset = Number(url.searchParams.get("offset"))
        return writeJson(req, res, 200, { kind: "orgs", limit, offset, items: directory.slice(offset, offset + limit) })
      }
      if (path === "/api/v1/lists/deleted") {
        if (trash.unavailable) return writeJson(req, res, 400, {})
        if (denyDeletedList || !signedIn || (role !== "Owner" && role !== "Admin")) return writeJson(req, res, 403, { error: "forbidden" })
        const org = url.searchParams.get("org")
        if (!org || org !== (organization?.id ?? "tidewater")) return writeJson(req, res, 400, { error: "invalid org" })
        return writeJson(req, res, 200, { kind: "deleted", org, items: deletedProjects, limit: 50, offset: 0 })
      }
      if (path === "/api/v1/lists/projects") {
        if (!signedIn || role === "Billing") return writeJson(req, res, 403, { error: "forbidden" })
        const orgParam = url.searchParams.get("org")
        if (!orgParam) return writeJson(req, res, 400, { error: "org query parameter is required" })
        if (options.projectListReady) await options.projectListReady
        const items = orgParam === joinedOrg.id ? [{ id: domainProject, name: "Marina scheduling", running: 0, waiting: 0 }] : projects
        return writeJson(req, res, 200, { kind: "projects", org: orgParam, ...listPage(url, items) })
      }
      if (path === "/api/v1/lists/waiting") {
        if (!signedIn || url.searchParams.get("person") !== "mara") return writeJson(req, res, 403, { error: "forbidden" })
        const orgParam = url.searchParams.get("org")
        if (!orgParam) return writeJson(req, res, 400, { error: "org query parameter is required" })
        if (inbox.status !== 200) {
          inbox.failures += 1
          return writeJson(req, res, inbox.status, {})
        }
        const items = orgParam === joinedOrg.id ? [] : waitingRows.filter((row) =>
          "ask_id" in row && !("project_id" in row) ? role === "Owner" || role === "Billing" : role !== "Billing")
        const release = orgParam === organizationId && releaseStatus === "requested" && (role === "Owner" || role === "Admin")
          ? [{ org_id: organizationId, ask_id: `release:${harbor}`, created_at: releaseRequest.requestedAt,
            data: { title: "Review production deployment", release: { project: harbor, ...releaseCandidate, ...releaseRequest } } }]
          : []
        return writeJson(req, res, 200, { kind: "waiting", org: orgParam, person: "mara", ...listPage(url, [...items, ...release], options.workspaceApproval ? 1 : 50) })
      }
      if (path === "/api/v1/lists/running") {
        const orgParam = url.searchParams.get("org")
        if (!orgParam) return writeJson(req, res, 400, { error: "org query parameter is required" })
        return writeJson(req, res, 200, { kind: "running", org: orgParam, items: runningRows, limit: 50, offset: 0 })
      }
      if (path === "/api/v1/lists/activity" && url.searchParams.get("org") === organizationId) {
        await activityDelays.shift()
        const threadStart = {
          org_id: organizationId, event_kind: "chat_startThread", actor: "mara",
          summary: "Started a thread · Booking deposits", occurred_at: 1_750_010_000_000,
        }
        const rows = [
          ...[...visits.values(), ...suspensionHistory].filter((visit) => visit.org_id === organizationId).map((visit) => ({ ...visit, data: { via: "staff" } })),
          { org_id: organizationId, project_id: "", event_id: "deleted", event_kind: "accountDeleted", actor: "former-member",
            summary: "Deleted their account", occurred_at: 1_750_015_000_000, data: { via: "web" } },
          { ...threadStart, project_id: harbor, event_id: "start-harbor", data: { thread: "root", via: "web" } },
          { ...threadStart, project_id: "fieldnotes", event_id: "start-notes", data: { thread: "root", via: "agent" } },
          { org_id: organizationId, project_id: "fieldnotes", event_id: "create-notes", actor: "mara", event_kind: "projects_create",
            summary: "Created project Fieldnotes", occurred_at: 1_750_005_000_000, data: { via: "cli" } },
          { org_id: organizationId, project_id: harbor, event_id: "store-release", actor: "AppStore", event_kind: "builds_releaseInStore",
            summary: "Released build 12 on App Store", occurred_at: 1_750_001_000_000, data: { via: "store", build: 12 } },
          { org_id: organizationId, project_id: domainProject, event_id: "a1", actor: "mara", event_kind: "approvals_approve",
            summary: "Deployed v12 of Harbor Booking", occurred_at: 1_750_000_000_000, data: { private: true, via: "legacy" } },
        ]
        const through = url.searchParams.get("activityThrough")
        const page = listPage(url, rows)
        if (through === null) return writeJson(req, res, 200, { kind: "activity", org: organizationId, ...page })
        activityPages.push(`${through}/${page.offset}`)
        const interrupted = page.offset ? interruptedPages.shift() : undefined
        if (interrupted === "missing") return writeJson(req, res, 503, { error: "unavailable" })
        return writeJson(req, res, 200, {
          kind: "activity", org: organizationId, ...page, total: rows.length, activityThrough: 1_750_400_000_000,
          ...(interrupted === "other" ? { items: rows.slice(page.offset, page.offset + page.limit).map((row) => ({ ...row, org_id: joinedOrg.id })) } : {}),
          ...(interrupted === "incomplete" ? { items: [] } : {}),
        })
      }
      if (path === "/api/v1/lists/sections") {
        const orgParam = url.searchParams.get("org")
        if (!orgParam) return writeJson(req, res, 400, { error: "org query parameter is required" })
        return writeJson(req, res, 200, {
          kind: "sections",
          org: orgParam,
          items: [{ section_id: "deposits", title: "Deposits and refunds", data: { links: [{ spec: "payments", story: "s4" }] } }],
          limit: 50,
          offset: 0,
        })
      }

      if (path === "/api/v1/watch") {
        if (!signedIn) return writeJson(req, res, 401, { error: "unauthorized" })
        const requested = [...new Set(url.searchParams.getAll("sub"))]
        if (!requested.length || requested.length > mostSubscriptions) return writeJson(req, res, 400, { error: "invalid subscriptions" })
        if (options.workspaceApproval && requested.length === 1 && requested[0] === `list:${organizationId}:waiting`) {
          waitingWatches += 1
          res.writeHead(204, { ...corsHeaders(req), "cache-control": "no-store" })
          res.end()
          return
        }
        const list = (sub: string) => sub === `list:${organization?.id}:waiting` || sub === `list:${joinedOrg.id}:waiting`
          || (sub === `list:${organization?.id}:deleted` && !denyDeletedList && (role === "Owner" || role === "Admin"))
          || (sub === `list:${organization?.id}:activity` && (role === "Owner" || role === "Admin"))
          || (sub === `list:${organization?.id}:projects` && role !== "Billing")
          || (sub === `list:${joinedOrg.id}:projects` && (options.anotherWorkspace || received.status === "accepted"))
        const allowed = new Set(requested.filter((sub) => list(sub) || Object.hasOwn(scenes, sub)))
        if (!allowed.size) return writeJson(req, res, 403, { error: "forbidden" })
        watchers.set(res, allowed)
        res.once("close", () => watchers.delete(res))
        if (stallWatch) {
          stallWatch = false
          res.writeHead(503, corsHeaders(req))
          res.flushHeaders()
          return
        }
        res.writeHead(200, {
          ...corsHeaders(req),
          "content-type": "text/event-stream",
          "cache-control": "no-cache",
          connection: "keep-alive",
        })
        res.flushHeaders()
        if (options.membershipReady && requested.every((sub) => sub.endsWith("/identity/mara"))) {
          await options.membershipReady(requested)
          if (res.destroyed) return
        }
        for (const sub of requested.reverse()) {
          if (!allowed.has(sub)) res.write(`event: forbidden\ndata: ${JSON.stringify({ sub })}\n\n`)
          else if (!list(sub) && !paused.has(sub)) {
            const frame = { seq, state: scenes[sub], rows: rowsBySub.get(sub) }
            res.write(`event: frame\ndata: ${JSON.stringify({ sub, frame })}\n\n`)
          }
        }
        return
      }

      if (path.startsWith("/api/v1/tools/")) {
        const expected = req.headers["x-slop-person"]
        if (expected !== undefined && (!signedIn || expected !== user.id)) return writeJson(req, res, 401, {})
        const tool = decodeURIComponent(path.slice("/api/v1/tools/".length))
        const body = await readJsonBody(req)
        const idem = req.headers["idempotency-key"]
        const ask = req.headers["x-vibecloud-ask"]
        if (!webRequest(req.method, tool, body)) return writeJson(req, res, 400, {})
        toolCalls.push({ tool, input: body, idem, ask })
        if (options.toolDelays) await options.toolDelays.get(tool)

        if (tool === "chat_discard") {
          if (toolCalls.filter((call) => call.tool === tool).length === 1) {
            return writeJson(req, res, 409, { kind: "refused", why: { kind: "NotAnInput", issues: "Changes are still saving. Try again when saving finishes." } })
          }
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { state: { stage: "Done", merged: false } } })
        }
        if (tool === "handoff_handOff") {
          const after = toolCalls.filter((call) => call.tool === tool).length === 1
            ? { driver: "Cloud", pending: "Nobody" }
            : { driver: "Local", pending: "Cloud" }
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { after } })
        }
        if (tool === "identity_openSupportView") {
          if (!signedIn || !staff || req.headers["x-vibecloud-support"] !== "1" || req.headers["x-slop-person"] !== "mara" ||
            typeof idem !== "string" || !idem || req.method !== "POST") return writeJson(req, res, 403, {})
          const row = directory.find((item) => item.id === body.org)
          if (!row) return writeJson(req, res, 404, {})
          const summary = `Slop support opened ${row.name} read-only`
          visits.set(idem, {
            org_id: row.id, project_id: "", event_id: `identity_openSupportView:${row.id}`, actor: "Slop support",
            event_kind: tool, summary, occurred_at: 1_750_100_000_000,
          })
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: {
            org: row.id, name: row.name, builders: row.builders, suspended: row.suspended, billCents: row.revenueCents,
            ...(row.id === organizationId
              ? { plan: "Builder", planChargedCents: 5000, cashSpentCents: 4000 }
              : { plan: "Trial", planChargedCents: 0, cashSpentCents: 0 }),
            projectsTruncated: row.id === organizationId,
            projects: row.id === organizationId ? [
              { id: domainProject, name: "Harbor Booking", usage: { project: domainProject, prompts: 6, calls: 9, tokens: 400, charged: 125, seconds: 240 } },
              ...Array.from({ length: 199 }, (_, index) => ({ id: `project-${index + 2}`, name: `Project ${index + 2}` })),
            ] : [],
            activity: row.id === organizationId ? [
              ...suspensionHistory.map(({ event_id, summary, occurred_at }) => ({ id: event_id, summary, occurredAt: occurred_at })),
              { id: "a1", summary: "Approved a request", occurredAt: 1_750_000_000_000 },
            ] : [],
          } })
        }
        if (tool === "identity_exportRecord" && body.org === organizationId) {
          await exportDelays.shift()
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { recordExports: 1 } })
        }
        if ((tool === "identity_closeOrganization" || tool === "identity_restore") && body.org === organizationId && role === "Owner") {
          const closing = tool === "identity_closeOrganization"
          if (closing && !ask) {
            closeIdem = idem
            const url = `/approve/${closeAsk}?cell=${encodeURIComponent(`org:${organizationId}`)}`
            return writeJson(req, res, 403, { kind: "refused", why: { kind: "NeedsBrowser", url } })
          }
          if (closing && (!closeApproved || ask !== closeAsk || !idem || closeIdem !== idem)) {
            return writeJson(req, res, 403, { kind: "refused", why: { kind: "NotPermitted", needs: "Passkey" } })
          }
          if (!closing && unconfirmedRestore) {
            unconfirmedRestore = false
            return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { ok: true } })
          }
          closeApproved = false
          unconfirmedRestore = closing
          const value = { phase: closing ? "Deleted" : "Active", suspended: false, daysDeleted: 0 }
          publish(`org:${organizationId}/identity/`, value)
          publish(`org:${organizationId}/identity/mara`, { ...value, name: organization?.name, role })
          return writeJson(req, res, 200, { kind: "done", seq, value })
        }
        if (tool === "projects_exportProject") {
          const value = { sha: "a".repeat(40), digest: "b".repeat(64), size: 2048, expires: Date.now() + 600_000, filename: "harbor-export.tar.gz", href: "/api/v1/git/archive?grant=two" }
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value })
        }
        if (tool === "builds_readTarget") {
          const { org, project, key, target } = body
          if (typeof org !== "string" || typeof project !== "string" || typeof key !== "string" || typeof target !== "string") {
            return writeJson(req, res, 400, { error: "Invalid device target" })
          }
          const state = scenes[`project:${org}/${project}/builds/${key}`]
          const metadata = { org, project, key, ...devices.get(key) }
          const deviceConfigured = key !== "web"
          return writeJson(req, res, 200, { kind: "done", seq, value: {
            ...nativeTarget(key, target, state, metadata),
            deviceConfigured, deviceAvailable: deviceConfigured && key !== "android",
            browserUrl: key === "web" || key === "pwa" ? "https://harbor.slop.example" : undefined,
            production: key === "web" || key === "pwa" ? { revisionId: "main-12", sha: "9".repeat(40), version: 12 } : undefined,
          } })
        }

        if (options.checkoutOrg && tool === "hosting_readHosting" && body.org === options.checkoutOrg && body.project === domainProject) {
          return writeJson(req, res, 200, { kind: "done", seq, value: {
            publication: "platformAndCustom",
            app: { domain: "NoDomain", hostname: "", paused: false, stopped: false },
            customDomainsAvailable: false, quotes: {},
          } })
        }
        if (options.publishRelease && tool === "hosting_readHosting") {
          if (releaseRead === "drop-next") {
            releaseRead = "dropped"
            res.destroy()
            return
          }
          const approval = releaseStatus === undefined ? undefined : {
            revisionId: releaseCandidate.revisionId, sha: releaseCandidate.sha, status: releaseStatus,
            ...releaseRequest,
          }
          return writeJson(req, res, 200, { kind: "done", seq, value: {
            release: { candidate: releaseCandidate, approval, history, production: productionStatus && { ...liveRelease, status: productionStatus },
              rollback: switchingTo && { release: switchingTo, status: "publishing" } },
            app: {
              hostname: domainStatus === "removing" ? "" : hostname,
              domain: !hostname || domainStatus === "removing" ? "NoDomain" : domainStatus === "active" ? "Serving" : "AwaitingRecord",
              paused: false, stopped: productionStatus === "stopped",
            },
            publication: customDomainsAvailable ? "platformAndCustom" : "platform",
            customDomainsAvailable: customDomainsAvailable && productionStatus === "live",
            quotes: { domain: { resource: "DomainFee", quotedMonthlyCents: 137 } },
            customDomain: hostname ? {
              hostname, status: domainStatus,
              records: [
                { type: "TXT", name: `_slop.${hostname}`, value: "slop=proof-token" },
                { type: "CNAME", name: hostname, value: "customers.slop.tech" },
              ],
              ...(domainStatus === "pending" ? {} : { checkedAt: 1781787800000 }),
            } : undefined,
          } })
        }
        if (options.publishRelease && tool === "hosting_rollBack") {
          const target = history.find((entry) => entry.version === body.version)
          if (!target || switchingTo || body.current !== liveRelease.version) {
            return writeJson(req, res, 409, { kind: "refused", why: { kind: "NotAnInput", issues: "Refresh the live release before switching" } })
          }
          switchingTo = target
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { ok: true } })
        }
        if (options.publishRelease && (tool === "hosting_addDomain" || tool === "hosting_removeDomain")) {
          const eligible = customDomainsAvailable && body.org === "tidewater" && body.project === "harbor" && idem !== undefined
          if (eligible && tool === "hosting_addDomain" && !hostname && body.hostname === "book.tidewater.example" && body.quotedMonthlyCents === 137) {
            hostname = body.hostname
          } else if (eligible && tool === "hosting_removeDomain" && hostname && body.hostname === hostname) {
            domainStatus = "removing"
          } else return writeJson(req, res, 409, { kind: "refused", why: { kind: "NotAnInput", issues: "This hostname is already linked." } })
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { ok: true } })
        }

        if (options.publishRelease && ["hosting_requestApproval", "hosting_approve", "hosting_refuseApproval", "hosting_promote"].includes(tool)) {
          if (body.org !== organizationId || body.project !== harbor || body.branch !== 0 || body.revisionId !== releaseCandidate.revisionId || body.sha !== releaseCandidate.sha ||
            body.requestSeq !== (tool === "hosting_requestApproval" ? undefined : releaseRequest.requestSeq)) {
            return writeJson(req, res, 409, { kind: "refused", why: { kind: "NotAnInput", issues: "Release candidate changed" } })
          }
          if (tool === "hosting_requestApproval" && releaseStatus === undefined) issueRelease()
          else if (tool === "hosting_refuseApproval" && releaseStatus === "requested") releaseStatus = undefined
          else if (tool === "hosting_approve" && releaseStatus === "requested") {
            if (ask === releaseAsk && idem === releaseIdem && assertedRelease) releaseStatus = "approved"
            else {
              releaseIdem = idem
              assertedRelease = false
              return writeJson(req, res, 403, { kind: "refused", why: { kind: "NeedsBrowser", url: `/approve/${releaseAsk}` } })
            }
          } else if (tool === "hosting_promote" && releaseStatus === "approved") releaseStatus = "publishing"
          else return writeJson(req, res, 409, { kind: "refused", why: { kind: "Rejected", event: tool } })
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { ok: true } })
        }

        if (tool === "billing_changeProjectCap" && options.checkoutOrg !== undefined) {
          if (body.org !== options.checkoutOrg || (body.project !== undefined && body.project !== domainProject) || typeof body.cap !== "number" || !Number.isInteger(body.cap) || !idem) {
            return writeJson(req, res, 400, { kind: "refused", why: { kind: "NotAnInput", issues: "expected a project and cap" } })
          }
          const sub = `org:${options.checkoutOrg}/billing/`
          const rows = (rowsBySub.get(sub) ?? []).map((row) => Schema.is(ProjectBudgetRow)(row) && row.project === (body.project ?? "") ? { ...row, cap: body.cap } : row)
          if (body.project && !rows.some((row) => Schema.is(ProjectBudgetRow)(row) && row.project === body.project)) {
            const state = scenes[sub]
            if (Schema.is(Schema.Struct({ projectCap: Schema.Int }))(state) && !rows.some(Schema.is(ProjectBudgetRow))) {
              rows.push({ kind: "projectBudget", project: "", spent: 0, held: 0, cap: state.projectCap })
            }
            rows.push({ kind: "projectBudget", project: body.project, spent: 0, held: 0, cap: body.cap })
          }
          publish(sub, scenes[sub], rows)
          return writeJson(req, res, 200, { kind: "done", seq, value: { ...wallet, projectCap: body.cap } })
        }

        if (tool === "billing_changeCap" && options.checkoutOrg !== undefined) {
          if (body.org !== options.checkoutOrg || typeof body.cap !== "number" || !Number.isInteger(body.cap) || idem === undefined) {
            return writeJson(req, res, 400, { kind: "refused", why: { kind: "NotAnInput", issues: "expected organization and cap in cents" } })
          }
          const next = { ...wallet, cap: body.cap }
          publish(`org:${options.checkoutOrg}/billing/`, next)
          return writeJson(req, res, 200, { kind: "done", seq, value: next })
        }

        if (tool === "billing_quoteDomain" && options.checkoutOrg !== undefined && body.org === options.checkoutOrg && Schema.is(QuoteDomainInput)(body)) {
          domainOrder = ids.make("IdemKey")
          return writeJson(req, res, 200, { kind: "done", seq: 0, value: { orderId: domainOrder } })
        }
        if (tool === "billing_readInvoices" && body.org === organizationId && typeof body.reportMonth === "string") {
          if (!signedIn || expected !== user.id) return writeJson(req, res, 401, {})
          await exportDelays.shift()
          const month = body.reportMonth
          const date = new Date(month + "-01T00:00:00Z")
          const periodStart = date.getTime()
          const periodEnd = date.setUTCMonth(date.getUTCMonth() + 1)
          return writeJson(req, res, 200, { kind: "done", seq, value: {
            available: true, month, asOf: Date.now(),
            usage: [
              { project: "prj_harbor", meter: "boat", receipts: 123, charged: 45 },
              { project: "prj_harbor", meter: "cache", receipts: 24, charged: 0 },
              { project: '=SUM(1,2)"', meter: "surplus", receipts: 4, charged: 60 },
            ],
            invoices: [{ kind: "planInvoice", id: "in_test", periodStart, periodEnd,
              totalCents: 5000, refundedCents: 1250, creditHundredths: 2250, status: "partial" }],
          } })
        }
        if (tool === "billing_quotePlan" && options.checkoutOrg !== undefined && body.org === options.checkoutOrg && Number.isInteger(body.revision)) {
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { quoteId: replaceQuote() } })
        }
        const capRaise = tool === "billing_approveCapRaise" || tool === "billing_approveProjectCapRaise"
        if ((capRaise || tool === "billing_topUp" || tool === "billing_refund" || tool === "billing_reserveDomain" ||
            tool === "billing_approvePlan" || tool === "billing_stopRenewal" || tool === "billing_managePlan") && options.checkoutOrg !== undefined) {
          const valid = tool === "billing_reserveDomain"
            ? Schema.is(BuyDomainInput)(body) && body.orderId === domainOrder && body.project === domainProject
            : capRaise ? typeof body.cap === "number" && typeof body.previousCap === "number" && body.cap - body.previousCap > 500 &&
              (body.project === undefined || (tool === "billing_approveProjectCapRaise" && body.project === domainProject))
            : tool === "billing_approvePlan" ? Schema.is(PlanQuoteSchema)(body) && body.quoteId === planQuote
            : tool === "billing_stopRenewal" ? Schema.decodeUnknownOption(StopRenewalInput)(body)._tag === "Some"
            : tool === "billing_managePlan" || (typeof body.amount === "number" && Number.isInteger(body.amount))
          if (body.org !== options.checkoutOrg || !valid || idem === undefined) {
            return writeJson(req, res, 400, { kind: "refused", why: { kind: "NotAnInput", issues: "invalid wallet request" } })
          }
          if (approvedCheckout && ask === checkoutAsk && idem === checkoutIdem) {
            if (expireCheckout) {
              expireCheckout = false
              return writeJson(req, res, 409, { kind: "refused", why: { kind: "NotAnInput", issues: "Wallet Checkout approval expired" } })
            }
            if (omitPlanReceipt && (tool === "billing_approvePlan" || tool === "billing_stopRenewal")) {
              omitPlanReceipt = false
              return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: {} })
            }
            const value = tool === "billing_reserveDomain" ? { orderId: domainOrder }
              : tool === "billing_approveProjectCapRaise" ? { ...wallet, projectCap: body.cap }
              : tool === "billing_approveCapRaise" ? { ...wallet, cap: body.cap }
              : tool === "billing_approvePlan" ? { quoteId: planQuote }
              : tool === "billing_stopRenewal" ? { periodEnd: body.periodEnd, renewing: body.renewing }
              : tool === "billing_managePlan" ? { url: ++portalSessions === 1 ? "https://billing.stripe.com/p/session/test_workspace" : "https://billing.stripe.com/p/session?secret=test_workspace" }
              : tool === "billing_refund" ? { kind: "refundRequested", amount: body.amount } : { checkoutUrl }
            return writeJson(req, res, 200, { kind: "done", seq: ++seq, value })
          }
          if (checkoutIdem !== idem) {
            checkoutAsk = ids.make("AskId")
            approvedCheckout = false
          }
          checkoutIdem = idem
          const url = `/approve/${checkoutAsk}?cell=${encodeURIComponent(`org:${options.checkoutOrg}`)}`
          return writeJson(req, res, 403, { kind: "refused", why: { kind: "NeedsBrowser", url } })
        }

        if (options.stepUpTools?.has(tool)) {
          if (tool === "builds_submitForReview" || tool === "builds_publishDownload" || tool === "hosting_setProductionSecret") {
            if (!ask) {
              packageAsk = ids.make("AskId")
              packageRequest = { tool, input: body, idem }
              verifiedPackage = false
              const cell = tool === "hosting_setProductionSecret" ? "?cell=project%3Atidewater%2Fharbor" : ""
              return writeJson(req, res, 403, { kind: "refused", why: { kind: "NeedsBrowser", url: `/approve/${packageAsk}${cell}` } })
            }
            if (verifiedPackage && ask === packageAsk && packageRequest?.tool === tool && idem === packageRequest.idem &&
                JSON.stringify(body) === JSON.stringify(packageRequest.input)) {
              verifiedPackage = false
              if (tool === "hosting_setProductionSecret" && body.value === "" && body.name === "STRIPE_WEBHOOK_SECRET") {
                publish("project:tidewater/harbor/hosting/", { productionSecrets: ["STRIPE_SECRET_KEY", body.name], previewSecrets: [] })
                return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { name: body.name, environment: "production", declared: true } })
              }
              return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: {} })
            }
            return writeJson(req, res, 409, { kind: "refused", why: { kind: "Rejected", event: tool } })
          }
          return writeJson(req, res, 409, { kind: "refused", why: { kind: "Rejected", event: tool } })
        }

        if (tool === "chat_startThread" && options.interruptFirstBuild && toolCalls.filter((row) => row.tool === tool).length === 1) {
          res.destroy()
          return
        }
        if (tool === "projects_create") {
          if (options.failCreateProject !== undefined) {
            return writeJson(req, res, 400, { kind: "refused", why: { kind: "NotAnInput", issues: options.failCreateProject } })
          }
          const projectId = typeof body.project === "string" ? body.project : ""
          const origin = typeof body.origin === "string" ? body.origin : ""
          const orgId = typeof body.org === "string" ? body.org : "tidewater"
          if (!ids.parse("ProjectId", projectId) || !["Prompted", "Named", "Imported"].includes(origin)) {
            return writeJson(req, res, 400, { kind: "refused", why: { kind: "NotAnInput", issues: "not an input of projects_create" } })
          }
          const name = typeof body.name === "string" ? body.name : "Kayak Rental"
          const threadId = `thr_${projectId.slice(4)}`
          projects = [{ id: projectId, name, running: 1, waiting: 0 }, ...projects]
          scenes[`project:${orgId}/${projectId}/hosting/`] = { pushed: 0, production: 0, paused: false, stopped: false }
          if (origin === "Imported") {
            const watch = `project:${orgId}/${projectId}/projects/${projectId}`
            scenes[watch] = { phase: "Provisioning", name, provisioned: 0, mirrored: false, running: 0, waiting: 0 }
            rowsBySub.set(watch, [{ kind: "project_meta", importRepo: body.importRepo }])
          }
          scenes[`thread:${orgId}/${projectId}/${threadId}/chat/${threadId}`] = origin === "Imported"
            ? { threads: [{ id: threadId, title: name, state: "unstarted", messages: [] }] }
            : {
                autoMerge: false,
                goal: { id: "g-new", title: typeof body.prompt === "string" ? body.prompt : name, done: 0, total: 2, running: true },
                threads: [
                  { id: threadId, title: "Booking deposits", state: "review", previewUrl: `t10.${projectId}.slop.example`, messages: [] },
                  { id: "t11", title: "Waiver form", state: "review", previewUrl: `t11.${projectId}.slop.example`, messages: [] },
                ],
              }
        }
        if (tool === "projects_remove" || tool === "projects_rename" || tool === "projects_restore") {
          const refuse = () => writeJson(req, res, 409, { kind: "refused", why: { kind: "Rejected", event: tool } })
          if (!signedIn || !idem || body.org !== options.checkoutOrg || body.project !== domainProject) return refuse()
          if (role === "Billing" || (role === "Developer" && tool !== "projects_rename")) return refuse()
          const cell = `project:${options.checkoutOrg}/${domainProject}`
          const target = projects.find((p) => p.id === domainProject)
          let name: string
          if (tool === "projects_restore") {
            const at = deletedProjects.findIndex((p) => p.id === domainProject)
            if (at < 0) return refuse()
            if (rejectNextRestore) {
              rejectNextRestore = false
              return writeJson(req, res, 200, { kind: "ack" })
            }
            const [restored] = deletedProjects.splice(at, 1)
            if (!restored) return refuse()
            name = restored.name
            projects = [{ id: domainProject, name, running: 0, waiting: 0 }, ...projects]
          } else if (tool === "projects_rename") {
            if (!target || typeof body.newName !== "string" || !body.newName.trim()) return refuse()
            name = body.newName
            target.name = name
          } else {
            if (!target) return refuse()
            if (!ask) {
              deletionIdem = idem
              deletionApproved = false
              const url = `/approve/${deletionAsk}?cell=${encodeURIComponent(cell)}`
              return writeJson(req, res, 403, { kind: "refused", why: { kind: "NeedsBrowser", url } })
            }
            if (!deletionApproved || ask !== deletionAsk || idem !== deletionIdem) return refuse()
            deletionApproved = false
            name = target.name
            projects = projects.filter((p) => p.id !== domainProject)
            deletedProjects.unshift({ id: domainProject, name, daysLeft: 30 })
          }
          const value = { name, phase: tool === "projects_remove" ? "Deleted" : "Active", provisioned: 4, mirrored: false, running: 0, waiting: 0 }
          publish(`${cell}/projects/${domainProject}`, value)
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value })
        }
        if (tool === "review_readReview") {
          const opens = board.share.on && body.org === organizationId && body.project === harbor && body.link === published.link
          return writeJson(req, res, 200, { kind: "done", seq, value: opens ? { linkOpens: true, ...published } : { linkOpens: false } })
        }
        if (tool === "review_openLink") {
          if (options.interruptReview && toolCalls.filter((call) => call.tool === tool).length === 1) {
            return writeJson(req, res, 503, { kind: "refused", why: { kind: "Rejected", event: "reviewUnavailable" } })
          }
          if (body.link === "b".repeat(64)) return writeJson(req, res, 409, { kind: "refused", why: { kind: "Rejected", event: tool } })
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: reviewState })
        }
        if (tool === "review_joinReview" && typeof body.name === "string") reviewState.me = { name: body.name, subscribed: !!body.email }
        if (tool === "review_addEmail" && reviewState.me) reviewState.me.subscribed = !!body.email
        if (tool === "review_stopEmail" && reviewState.me) reviewState.me.subscribed = false
        if (tool === "review_approve" && reviewState.me) reviewState.me.verdict = "approved"
        if (tool === "review_joinReview" || tool === "review_approve" || tool === "review_addEmail" || tool === "review_stopEmail") {
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: reviewState })
        }
        if (tool === "review_comment") {
          const nextN = Math.max(0, ...reviewState.comments.map((c) => c.n)) + 1
          reviewState.comments.push({
            n: nextN,
            v: Number(body.version ?? 2),
            x: Number(body.x ?? 50),
            y: Number(body.y ?? 50),
            by: "Ines Ortega",
            text: typeof body.text === "string" ? body.text : "",
            state: "open",
            replies: [],
          })
          publish(`${harborCell}/review/review`, { version: 2 }, [board])
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { ...reviewState, posted: nextN } })
        }
        if (tool === "review_reply") {
          const index = reviewState.comments.findIndex((c) => c.n === body.comment)
          const comment = reviewState.comments[index]
          const response = await replyResponses.shift()
          if (response === "disconnect") {
            res.destroy()
            return
          }
          if (!comment || !reviewState.me || typeof body.text !== "string" || response === 409) {
            return writeJson(req, res, 409, { kind: "refused", why: { kind: "Rejected", event: "review" } })
          }
          const n = reviewState.comments.reduce((total, pin) => total + pin.replies.length, 1)
          if (response === "unconfirmed") return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { ...reviewState, posted: n } })
          const reply = { n, by: reviewState.me.name, text: body.text }
          reviewState.comments[index] = { ...comment, replies: [...comment.replies, reply] }
          publish(`${harborCell}/review/review`, { version: 2 }, [board])
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { ...reviewState, posted: n } })
        }
        if (tool === "review_sendToAgent" || tool === "prd_sendToAgent") {
          const response = await delegationResponses.shift()
          if (response === "disconnect") {
            res.destroy()
            return
          }
          if (tool === "review_sendToAgent" && response?.state && "version" in response.state &&
              response.state.version === board.version && ids.parse("ThreadId", response.thread)) {
            const index = reviewState.comments.findIndex((pin) => pin.n === body.comment)
            const comment = reviewState.comments[index]
            if (!comment) return writeJson(req, res, 409, { kind: "refused", why: { kind: "Rejected", event: tool } })
            reviewState.comments[index] = { ...comment, state: "sent" }
            board.comments = board.comments.map((pin) => pin.n === body.comment ? { ...pin, state: "sent" as const, thread: response.thread } : pin)
            publish(`${harborCell}/review/review`, { version: board.version }, [board])
          }
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: response })
        }
        if (tool === "approvals_setSpendLimit" || tool === "approvals_requireApproval") {
          if (body.org !== organizationId || body.key !== "mara") return writeJson(req, res, 403, {})
          if (tool === "approvals_setSpendLimit" && typeof body.cents === "number") preferences = { ...preferences, limit: body.cents }
          else if (body.change === "Routine" && body.required === true) preferences = { ...preferences, needing: [...preferences.needing, "Routine"] }
          else return writeJson(req, res, 400, {})
          publish(`org:${organizationId}/approvals/mara`, preferences)
          return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: {}, after: preferences })
        }
        if (tool.startsWith("approvals_")) {
          const result = approval.handle(tool, body, ask, idem)
          return writeJson(req, res, result.status, result.reply)
        }
        return writeJson(req, res, 200, { kind: "done", seq: ++seq, value: { ok: true } })
      }

      return writeJson(req, res, 404, { error: "not found" })
    })()
  })

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve))
  const address = server.address() as AddressInfo
  const baseUrl = `http://127.0.0.1:${address.port}`

  const stop = async () => {
    for (const res of watchers.keys()) if (!res.writableEnded) res.end()
    watchers.clear()
    server.closeAllConnections()
    await new Promise<void>((resolve) => server.close(() => resolve()))
  }

  return {
    baseUrl,
    toolCalls,
    suspensionHistory,
    exportDelays,
    activityDelays,
    activityPages,
    interruptedPages,
    decisions,
    connections,
    invalidateCallback: () => { invalidCallback = true },
    signInReturns,
    finishSignIn: (url: string, result: "allow" | "deny") => {
      const back = pendingSignIns.get(url) ?? assert.fail("No sign-in waiting for this provider")
      pendingSignIns.delete(url)
      if (result === "deny") return `${back.errorCallbackURL}&error=access_denied&error_description=private_detail`
      signedIn = true
      return back.callbackURL
    },
    joinedOrg,
    checkoutUrl,
    domainOrder: () => domainOrder,
    domainProject,
    questionThread,
    deletionAsk,
    watchConnections: () => [...watchers.values()].map((subs) => [...subs]),
    pauseWatch: (sub: string) => {
      paused.add(sub)
      for (const [res, subscriptions] of watchers) if (subscriptions.delete(sub)) res.end()
    },
    waitingWatches: () => waitingWatches,
    inbox,
    trash,
    answerQuestion: () => { waitingRows = waitingRows.filter((row) => "ask_id" in row) },
    interruptRestore: () => { rejectNextRestore = true },
    removeMembership: (id: string) => {
      if (id === organizationId) organization = undefined
      else if (id === joinedOrg.id) received.status = "removed"
      const sub = `org:${id}/identity/mara`
      delete scenes[sub]
      revoke(sub)
    },
    revokeTrash: () => {
      denyDeletedList = true
      revoke(`list:${options.checkoutOrg}:deleted`)
    },
    checkoutAsk: () => checkoutAsk,
    omitPlanReceipt: () => { omitPlanReceipt = true },
    planQuote: () => planQuote,
    replaceQuote,
    position: () => seq,
    expireCheckout: () => { expireCheckout = true },
    interruptReleaseRead: () => { releaseRead = "drop-next" },
    interruptedReleaseRead: () => releaseRead === "dropped",
    replaceReleaseOnApproval: () => { replaceOnAssertion = "candidate" },
    reissueOnApproval: () => { replaceOnAssertion = "request" },
    enableDomains: () => { customDomainsAvailable = true },
    verifyDomain: () => { domainStatus = "active" },
    loseProductionRecord: () => { productionStatus = undefined },
    stopProduction: () => { productionStatus = "stopped" },
    finishRemovalAndResume: () => { hostname = ""; productionStatus = "live" },
    completeRollback: (from: 12 | 13) => {
      const target = history.shift()
      if (!target || switchingTo !== target || liveRelease.version !== from || target.version !== 11) throw new Error("Missing rollback target")
      switchingTo = undefined
      if (from === 13) history.push({ revisionId: "previous-main-push", sha: "a".repeat(40), version: 12, storage: "database" })
      history.push(liveRelease)
      liveRelease = { ...liveRelease, ...target }
    },
    completeRelease: () => {
      if (releaseStatus !== "publishing") throw new Error("release was not approved and queued")
      releaseStatus = undefined
      liveRelease = { revisionId: releaseCandidate.revisionId, sha: releaseCandidate.sha, version: releaseCandidate.version, url: liveRelease.url, status: "live", storage: releaseCandidate.storage }
    },
    scenes,
    devices,
    reviewState,
    rebindReview: (threadId: string) => {
      board.share.threadId = threadId
      publish(`${harborCell}/review/review`, { version: board.version }, [board])
    },
    replyResponses,
    delegationResponses,
    stopEmailResponses,
    publish,
    updateWithoutPush: (sub: string, rows: ReadonlyArray<unknown>) => {
      rowsBySub.set(sub, rows)
      seq += 1
    },
    setSignedIn: (next: boolean) => { signedIn = next },
    switchAccount: (next: typeof user) => {
      user = next
      scenes[`org:${organizationId}/identity/${user.id}`] = { name: "Tidewater Studio", role, ...active }
    },
    stop,
  }
}

const fakePasskeyAssertion = () =>
  Promise.resolve({
    id: "pk-1",
    rawId: new Uint8Array([1, 2, 3]).buffer,
    type: "public-key",
    response: {
      authenticatorData: new Uint8Array([4, 5]).buffer,
      clientDataJSON: new Uint8Array([6, 7]).buffer,
      signature: new Uint8Array([8, 9]).buffer,
      userHandle: null,
    },
  } as unknown as PublicKeyCredential)

const fakePasskeyRegistration = () => Promise.resolve({
  id: "pk-1",
  rawId: "cGstMQ",
  type: "public-key",
  authenticatorAttachment: "platform",
  response: { attestationObject: "dGVzdA", clientDataJSON: "dGVzdA", transports: ["internal"] },
})

async function mountLoopback(to: string, options: LoopbackOptions = {}) {
  const srv = await startLoopbackServer(options)
  const redirects: string[] = []
  const stepUps: Array<string> = []
  const pageErrors: Array<string> = []
  const consoleErrors: Array<string> = []
  const errorSpy = vi.spyOn(console, "error").mockImplementation((...args: ReadonlyArray<unknown>) => {
    consoleErrors.push(args.map(String).join(" "))
  })
  const onWindowError = (event: ErrorEvent) => pageErrors.push(String(event.message))
  window.addEventListener("error", onWindowError)

  const layer = Layer.mergeAll(
    makeHttpSession({ baseUrl: srv.baseUrl, getAssertion: fakePasskeyAssertion, createPasskey: fakePasskeyRegistration, redirect: (url) => redirects.push(url) }),
    makeHttpTransport({
      baseUrl: srv.baseUrl,
      initialBackoffMs: 10,
      maxBackoffMs: 25,
      onStepUp: (url) => {
        stepUps.push(url)
        navigate(url)
      },
    }),
    makeHttpLists({ baseUrl: srv.baseUrl }),
    options.membershipReady ? TestClock.layer() : Layer.empty,
  )
  const host = document.createElement("div")
  document.body.append(host)
  const mount = (path: string) => {
    const runtime = ManagedRuntime.make(layer)
    navigate(path, { replace: true })
    const root = createRoot(host)
    act(() => root.render(<App runtime={runtime} />))
    return { runtime, root }
  }
  let page = mount(to)
  const leave = async () => {
    act(() => page.root.unmount())
    await page.runtime.dispose()
  }
  const throughProvider = async (provider: Provider, result: "allow" | "deny" = "allow") => {
    const before = redirects.length
    await clickButton(provider)
    await waitForUi(() => assert.lengthOf(redirects, before + 1))
    const url = redirects.pop() ?? assert.fail("Missing sign-in redirect")
    assert.strictEqual(new URL(url).pathname.split("/")[1], provider.toLowerCase())
    await leave()
    restoreHomeDraft()
    page = mount(srv.finishSignIn(url, result))
  }

  let closed = false
  const close = async () => {
    if (closed) return
    closed = true
    window.removeEventListener("error", onWindowError)
    errorSpy.mockRestore()
    await leave()
    host.remove()
    await srv.stop()
    assert.deepStrictEqual(pageErrors, [], `unexpected page errors: ${pageErrors.join("; ")}`)
    assert.deepStrictEqual(consoleErrors, [], `unexpected console errors: ${consoleErrors.join("; ")}`)
  }
  cleanups.push(close)

  const text = () => document.body.textContent ?? ""
  const shows = (words: string) => waitForUi(() => assert.include(text(), words), { timeout: 4000 })
  const here = () => `${window.location.pathname}${window.location.search}${window.location.hash}`
  const lands = (addr: string) => waitForUi(() => assert.strictEqual(here(), addr), { timeout: 4000 })
  return { srv, redirects, stepUps, get runtime() { return page.runtime }, throughProvider, text, shows, here, lands, close }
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

const clickButton = async (label: string, scope: ParentNode = document) => {
  const el = await waitForUi(() => {
    const button = [...scope.querySelectorAll<HTMLButtonElement>("button")].find((node) => node.textContent?.trim() === label)
    if (!button) assert.fail(`no button "${label}"`)
    assert.isFalse(button.disabled, `button "${label}" is disabled`)
    return button
  })
  act(() => el.click())
}

const clickLink = (label: string) => {
  const el = [...document.querySelectorAll<HTMLAnchorElement>("a")].find((node) => node.textContent?.trim() === label)
  if (!el) assert.fail(`no link "${label}"`)
  act(() => el.click())
}

const openWorkspace = async (page: Awaited<ReturnType<typeof mountLoopback>>) => {
  await page.shows("Open workspace")
  clickLink("Open workspace")
}

const journeyTimeout = 30_000

it(`An Owner opens Stripe for a quoted Builder plan, resolves a failed renewal, and Billing approves a prorated addition before turning off renewal (spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/approvals/index.md, "Story: Step up for anything risky")`, async () => {
  await import("../src/Workspace.tsx")
  const org = ids.make("OrgId")
  const channel = `org:${org}/billing/`
  const current = { ...initialWallet, made: true, balance: 4250, builders: 1, paidFor: 1 }
  const first = { person: "devon", name: "Devon Brooks", covered: false }
  const active = { ...first, covered: true }
  const plan = { kind: "builderPlan", revision: 10, seats: [first], renewing: 0, phase: "ready" }
  const declined = { ...current, planDeclined: true, paidThroughMs: Date.now() - 1, buildsPaused: true }
  const renewal = { ...plan, phase: "pending", renewing: 1 }
  const invoice = { ...renewal, paymentUrl: "https://invoice.stripe.com/i/acct_test/test_renewal", paymentExpiresAt: Date.now() + 30 * 86400000 }
  const owner = await mountLoopback("/pricing", { checkoutOrg: org, needsPasskey: true })
  const redirect = vi.spyOn(window.location, "assign").mockImplementation(() => undefined)
  const planControls = () => [...document.querySelectorAll('[aria-label="Builder plan"] button')].filter((button) => !button.hasAttribute("disabled"))
  const paidAccess = (name: string) => document.querySelector(`output[aria-label="Paid access for ${name}"]`)?.textContent
  try {
    await owner.shows("Open billing")
    clickLink("Open billing")
    await owner.lands(`/${org}/billing?plan=Pro&points=100&cadence=month`)
    await owner.shows("Add domain funds")
    assert.isEmpty(planControls())
    const update = (row: object) => act(() => owner.srv.publish(channel, current, [row]))
    update(plan)
    await clickButton("Get Builder quote")
    const ask = await waitForUi(() => owner.srv.toolCalls.find(({ tool }) => tool === "billing_quotePlan") ?? assert.fail("Missing quote request"))
    assert.deepStrictEqual(ask.input, { org, revision: 10 })
    const original = { quoteId: owner.srv.planQuote(), amount: 2500, credit: 500, builders: 1, added: 1, periodEnd: 0, expiresAt: Date.now() + 300_000 }
    act(() => owner.srv.publish(channel, current, [{ ...plan, phase: "quoted", quote: { ...original, quoteId: ids.make("IdemKey") } }], owner.srv.position() - 1))
    await owner.shows("Waiting for the latest plan details")
    assert.isEmpty(planControls())
    update({ ...plan, phase: "quoted", quote: original })
    await clickButton("Continue to plan approval")
    const attempts = () => owner.srv.toolCalls.filter(({ tool }) => tool === "billing_approvePlan")
    await clickButton("Add a passkey to approve this")
    const initialApproval = attempts()[0] ?? assert.fail("Missing approval")
    assert.deepStrictEqual(initialApproval.input, { org, revision: 10, ...original })
    assert.isUndefined(initialApproval.ask)
    await owner.shows("Approve $25.00 with passkey")
    const firstAsk = owner.srv.checkoutAsk()
    await clickButton("Add invite code")
    const invite = document.querySelector<HTMLInputElement>('[aria-label="Builder plan"] input') ?? assert.fail("Missing code field")
    setInput(invite, " studio25 ")
    const session = { ...plan, phase: "checkout", quote: original, checkoutUrl: owner.srv.checkoutUrl }
    update(session)
    await owner.shows("Stripe Checkout is unavailable")
    assert.isEmpty(planControls())
    update({ ...session, paymentExpiresAt: Date.now() + 3_600_000 })
    await owner.shows("Open Stripe Checkout")
    assert.isNull(document.querySelector('[aria-label="Builder plan"] input'))
    assert.isEmpty(redirect.mock.calls)
    update({ ...plan, phase: "quoted", quote: original })
    await waitForUi(() => assert.strictEqual(document.querySelector<HTMLInputElement>('[aria-label="Builder plan"] input')?.value, "STUDIO25"))
    await clickButton("Get Builder quote")
    await waitForUi(() => assert.deepStrictEqual(owner.srv.toolCalls.filter(({ tool }) => tool === "billing_quotePlan").at(-1)?.input, {
      org, revision: 10, code: "STUDIO25",
    }))
    await owner.shows("Waiting for the latest plan details")
    const quote = {
      ...original, quoteId: owner.srv.planQuote(), expiresAt: Date.now() + 300_000,
      discount: { promotion: "promo_studio", percent: 25, months: 3 }, amount: 1875, renewalAmount: 1875,
    }
    update({ ...plan, phase: "quoted", quote })
    await owner.shows("25% off the first 3 months")
    await owner.shows("$18.75/mo")
    await owner.shows("$25.00/mo")
    await clickButton("Continue to plan approval")
    await owner.shows("Approve $18.75 with passkey")
    const approval = attempts()[1] ?? assert.fail("Missing replacement approval")
    assert.notStrictEqual(approval.idem, initialApproval.idem)
    assert.notStrictEqual(owner.srv.checkoutAsk(), firstAsk)
    assert.deepStrictEqual(approval.input, { org, revision: 10, ...quote })
    assert.isUndefined(approval.ask)
    await clickButton("Approve $18.75 with passkey")
    await waitForUi(() => assert.deepStrictEqual(attempts(), [initialApproval, approval, { ...approval, ask: owner.srv.checkoutAsk() }]))
    await owner.shows("Waiting for the latest plan details")
    assert.isEmpty(planControls())
    const checkout = { ...session, quote, paymentExpiresAt: Date.now() + 3_600_000 }
    update({ ...checkout, checkoutUrl: "https://checkout.stripe.com@untrusted.example/pay" })
    await owner.shows("Stripe Checkout is unavailable")
    assert.isEmpty(planControls())
    owner.srv.updateWithoutPush(channel, [checkout])
    await clickButton("Refresh billing")
    await owner.shows("Open Stripe Checkout")
    assert.deepStrictEqual(attempts(), [initialApproval, approval, { ...approval, ask: owner.srv.checkoutAsk() }])
    assert.isEmpty(redirect.mock.calls)
    await clickButton("Open Stripe Checkout")
    assert.deepStrictEqual(redirect.mock.calls, [[checkout.checkoutUrl]])
    update({ ...checkout, paymentExpiresAt: Date.now() - 1 })
    await owner.shows("Stripe Checkout is unavailable")
    assert.isEmpty(planControls())
    assert.strictEqual(paidAccess("Devon Brooks"), "After payment")
    update({ ...plan, phase: "pending", quote })
    await owner.shows("Waiting for Stripe to confirm payment")
    assert.isEmpty(planControls())
    assert.strictEqual(paidAccess("Devon Brooks"), "After payment")
    act(() => owner.srv.publish(channel, { ...current, paidFor: 1, included: 500 }, [{ ...plan, seats: [active], renewing: 1 }]))
    await waitForUi(() => assert.strictEqual(paidAccess("Devon Brooks"), "Active"))
    assert.strictEqual(document.querySelector('[aria-label="Wallet balance"]')?.textContent, "141.67 points")
    const beforeRenewal = [...owner.srv.toolCalls]
    act(() => owner.srv.publish(channel, declined, [renewal]))
    await owner.shows("The renewal invoice is unavailable")
    assert.isEmpty(planControls())
    act(() => owner.srv.publish(channel, declined, [invoice]))
    await clickButton("Pay renewal on Stripe")
    assert.deepStrictEqual(redirect.mock.calls, [[checkout.checkoutUrl], [invoice.paymentUrl]])
    assert.strictEqual(paidAccess("Devon Brooks"), "No paid seat")
    await owner.shows("Included points remaining0.00 points")
    assert.deepStrictEqual(owner.srv.toolCalls, beforeRenewal)
    act(() => owner.srv.publish(channel, declined, [{ ...invoice, paymentExpiresAt: undefined }]))
    await owner.shows("The renewal invoice is unavailable")
    assert.isEmpty(planControls())
    act(() => owner.srv.publish(channel, declined, [invoice]))
    await owner.shows("Pay renewal on Stripe")
    act(() => owner.srv.publish(channel, declined, [{ ...invoice, paymentUrl: "https://invoice.stripe.com@untrusted.example/pay" }]))
    await waitForUi(() => assert.isEmpty(planControls()))
    const paidThrough = Date.now() + 30 * 86400000
    act(() => owner.srv.publish(channel, { ...current, paidFor: 1, paidThroughMs: paidThrough, included: 500 }, [
      { ...plan, seats: [active], renewing: 1, paidThrough },
    ]))
    await owner.shows("Included points remaining16.67 points")
    assert.strictEqual(paidAccess("Devon Brooks"), "Active")
    assert.deepStrictEqual(owner.srv.toolCalls, beforeRenewal)
    await clickButton("Turn off renewal")
    await clickButton("Keep renewal on")
    assert.isFalse(owner.srv.toolCalls.some(({ tool }) => tool === "billing_stopRenewal"))
  } finally {
    redirect.mockRestore()
    await owner.close()
  }
  const billing = await mountLoopback("/tidewater/billing", { checkoutOrg: org, role: "Billing" })
  await billing.shows("Add domain funds")
  act(() => billing.srv.publish(channel, declined, [invoice]))
  await billing.shows("Pay renewal on Stripe")
  assert.lengthOf(planControls(), 1)
  const excluded = [
    { person: "jo", name: "Jo Reyes", covered: false, exclusion: "disputed" },
    { person: "sam", name: "Sam Bell", covered: false, exclusion: "reversed" },
    { person: "lee", name: "Lee Patel", covered: true, exclusion: "restored" },
  ]
  const prior = { ...plan, seats: [active, ...excluded], renewing: 1, adjustment: "dispute" }
  const roster = { ...prior, revision: 11, seats: [...prior.seats, { person: "bo", name: "Bo Chen", covered: false }] }
  const paid = { ...current, paidFor: 4, builders: 5, included: 400, heldIncluded: 250 }
  const update = (row: object) => act(() => billing.srv.publish(channel, paid, [row]))
  act(() => billing.srv.publish(channel, { ...paid, builders: 4 }, [prior]))
  await billing.shows("Lee Patel")
  assert.isEmpty(planControls())
  update(roster)
  await clickButton("Review prorated price")
  await waitForUi(() => assert.isTrue(billing.srv.toolCalls.some((request) => request.tool === "billing_quotePlan")))
  const prorated = { amount: 1254, credit: 250, builders: 2, added: 1, periodEnd: Date.now() + 15 * 86400000 }
  update({ ...roster, phase: "quoted", quote: { ...prorated, quoteId: billing.srv.planQuote(), expiresAt: Date.now() - 1 } })
  await clickButton("Get a new quote")
  await waitForUi(() => assert.lengthOf(billing.srv.toolCalls.filter(({ tool }) => tool === "billing_quotePlan"), 2))
  const quote = { ...prorated, quoteId: billing.srv.planQuote(), expiresAt: Date.now() + 300_000 }
  update({ ...roster, phase: "quoted", quote: { ...quote, builders: 5, added: 4 } })
  await billing.shows("Waiting for a complete quote")
  assert.isEmpty(planControls())
  update({ ...roster, phase: "quoted", quote })
  await clickButton("Continue to plan approval")
  await billing.shows("Approve $12.54 with passkey")
  const attempts = () => billing.srv.toolCalls.filter(({ tool }) => tool === "billing_approvePlan")
  const approval = attempts()[0] ?? assert.fail("Missing prorated approval")
  assert.deepStrictEqual(approval.input, { org, revision: 11, ...quote })
  await clickButton("Approve $12.54 with passkey")
  await waitForUi(() => assert.deepStrictEqual(attempts(), [approval, { ...approval, ask: billing.srv.checkoutAsk() }]))
  update({ ...roster, phase: "pending", quote })
  await billing.shows("Waiting for Stripe to confirm payment")
  update({ ...roster, phase: "pending", quote, paymentUrl: "https://invoice.stripe.com@untrusted.example/pay" })
  await waitForUi(() => assert.isEmpty(planControls()))
  const paymentUrl = "https://invoice.stripe.com/i/acct_test/test_retry"
  const recovery = vi.spyOn(window.location, "assign").mockImplementation(() => undefined)
  try {
    update({ ...roster, phase: "pending", quote, paymentUrl })
    await clickButton("Complete payment on Stripe")
    assert.deepStrictEqual(recovery.mock.calls, [[paymentUrl]])
    assert.lengthOf(attempts(), 2)
  } finally {
    recovery.mockRestore()
  }
  assert.strictEqual(paidAccess("Bo Chen"), "After payment")
  assert.strictEqual(paidAccess("Devon Brooks"), "Active")
  assert.strictEqual(paidAccess("Jo Reyes"), "Payment disputed · access paused")
  assert.strictEqual(paidAccess("Sam Bell"), "Payment reversed · no access")
  assert.strictEqual(paidAccess("Lee Patel"), "Active this term only · no renewal")
  const covered = { ...roster, seats: roster.seats.map((seat) => seat.person === "bo" ? { ...seat, covered: true } : seat), renewing: 2 }
  const account = { ...paid, paidFor: 5, paidThroughMs: quote.periodEnd, included: 650 }
  const publish = (row: object) => act(() => billing.srv.publish(channel, account, [row]))
  publish(covered)
  await waitForUi(() => assert.strictEqual(paidAccess("Bo Chen"), "Active"))
  assert.isEmpty(planControls())
  const renewing = { ...covered, paidThrough: quote.periodEnd }
  publish(renewing)
  const stops = () => billing.srv.toolCalls.filter(({ tool }) => tool === "billing_stopRenewal")
  await clickButton("Turn off renewal")
  await clickButton("Continue to confirmation")
  await billing.shows("Turn off renewal with passkey")
  const stale = stops()[0] ?? assert.fail("Missing renewal confirmation")
  assert.deepStrictEqual(stale.input, { org, revision: 11, periodEnd: quote.periodEnd, renewing: 2 })
  publish({ ...renewing, revision: 12 })
  await waitForUi(() => assert.isNull(document.querySelector('[role="dialog"]')))
  await clickButton("Turn off renewal")
  await clickButton("Continue to confirmation")
  await billing.shows("Turn off renewal with passkey")
  const fresh = stops()[1] ?? assert.fail("Missing replacement approval")
  assert.notStrictEqual(fresh.idem, stale.idem)
  assert.deepStrictEqual(fresh.input, { ...stale.input, revision: 12 })
  billing.srv.omitPlanReceipt()
  await clickButton("Turn off renewal with passkey")
  await waitForUi(() => assert.deepStrictEqual(stops(), [stale, fresh, { ...fresh, ask: billing.srv.checkoutAsk() }]))
  await waitForUi(() => assert.isEmpty(planControls()))
  await billing.shows("Could not confirm the plan change")
  billing.srv.updateWithoutPush(channel, [{ ...renewing, revision: 12, phase: "updating" }])
  await clickButton("Refresh billing")
  await billing.shows("Updating the renewal with Stripe")
  assert.lengthOf(stops(), 3)
  publish({ ...covered, revision: 12, phase: "ending", endingAt: quote.periodEnd, renewing: 0 })
  await billing.shows("Renewal is off")
  assert.isEmpty(planControls())
  assert.strictEqual(paidAccess("Bo Chen"), "Active")
  assert.strictEqual(paidAccess("Devon Brooks"), "Active")
  await billing.close()

  const admin = await mountLoopback("/tidewater/billing", { checkoutOrg: org, role: "Admin" })
  await admin.shows("Plan charged · 3 builders")
  const single = { ...current, paidThroughMs: quote.periodEnd, planCharged: 2500 }
  act(() => admin.srv.publish(channel, single, []))
  await admin.shows("Plan charged · 1 builder$25.00")
  await admin.shows("Seats paid for this term1")
  act(() => admin.srv.publish(channel, { ...single, subscriptionIssued: undefined }, []))
  await admin.shows("Plan charged$25.00")
  assert.notInclude(admin.text(), "Builder plan")
  assert.notInclude(admin.text(), "Seats paid for this term")
  act(() => admin.srv.publish(channel, paid, [{ ...roster, phase: "checkout", quote, checkoutUrl: admin.srv.checkoutUrl, paymentExpiresAt: Date.now() + 3_600_000 }]))
  await admin.shows("Bo Chen")
  assert.isEmpty(planControls())
  act(() => admin.srv.publish(channel, account, [renewing]))
  await waitForUi(() => assert.strictEqual(paidAccess("Bo Chen"), "Active"))
  assert.isEmpty(planControls())
  act(() => admin.srv.publish(channel, declined, [invoice]))
  await waitForUi(() => assert.strictEqual(paidAccess("Devon Brooks"), "No paid seat"))
  assert.isEmpty(planControls())
  await admin.close()
}, journeyTimeout)

it(`An Owner subscribes a workspace, upgrades and schedules a tier, restores renewal, and reactivates suspended points (spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/approvals/index.md, "Story: Step up for anything risky")`, async () => {
  const org = ids.make("OrgId")
  const channel = `org:${org}/billing/`
  const requested = "plan=Business&points=400&cadence=year"
  const page = await mountLoopback(`/start?${requested}`, { checkoutOrg: org, needsPasskey: true, signedIn: false, anotherWorkspace: true,
    billingOrgs: [
      { id: ids.make("OrgId"), slug: "dock", name: "Dock Works" },
      { id: ids.make("OrgId"), slug: "inlet", name: "Tidewater Studio" },
    ] })
  const redirect = vi.spyOn(window.location, "assign").mockImplementation(() => undefined)
  const now = Date.now()
  const end = now + 365 * 86400000
  const base = { ...initialWallet, made: true, balance: 4200, builders: 3 }
  const plan = { kind: "builderPlan", revision: 20, seats: [
    { person: "devon", name: "Devon Brooks", covered: false },
    { person: "jo", name: "Jo Reyes", covered: false },
    { person: "sam", name: "Sam Bell", covered: false },
  ], renewing: 0, phase: "ready", current: 0, rollover: 0, frozen: 0 }
  const annual: WorkspaceOffer = { plan: "Pro", cadence: "year", points: 100 }
  const business: WorkspaceOffer = { plan: "Business", cadence: "year", points: 200 }
  const reports = { kind: "businessReports", through: end, revision: 20, points: business.points, cadence: business.cadence }
  const monthly: WorkspaceOffer = { plan: "Pro", cadence: "month", points: 100 }
  const publish = (row: object, wallet = base) => act(() => page.srv.publish(channel, wallet, [row]))
  const select = (id: string, value: string) => setSelect(document.querySelector<HTMLSelectElement>(`#${id}`) ?? assert.fail(`Missing ${id}`), value)
  const calls = (tool: string) => page.srv.toolCalls.filter((call) => call.tool === tool)
  const quote = (offer: WorkspaceOffer, change: "start" | "upgrade" | "schedule" | "resume", amount: number, credit: number, periodEnd: number) => ({
    quoteId: page.srv.planQuote(), offer, change, amount, credit, builders: 1, added: change === "start" ? 1 : 0, periodEnd, expiresAt: Date.now() + 300_000,
  })
  const approve = async (terms: ReturnType<typeof quote>, enroll = false) => {
    const count = calls("billing_approvePlan").length
    await clickButton("Continue to plan approval")
    if (enroll) await clickButton("Add a passkey to approve this")
    const label = `Approve $${(terms.amount / 100).toFixed(2)} with passkey`
    await page.shows(label)
    const first = calls("billing_approvePlan")[count] ?? assert.fail("Missing workspace approval")
    assert.deepStrictEqual(first.input, { org, revision: 20, ...terms })
    await clickButton(label)
    await waitForUi(() => assert.deepStrictEqual(calls("billing_approvePlan").slice(count), [first, { ...first, ask: page.srv.checkoutAsk() }]))
  }
  try {
    await page.throughProvider("GitHub")
    await page.shows("Choose a workspace for Business")
    assert.deepStrictEqual([...document.querySelectorAll("a[href*=billing]")].map((link) => link.textContent), ["Dock Works", "Tidewater Studio · inlet", "Tidewater Studio · tidewater"])
    assert.deepStrictEqual(page.srv.signInReturns, [`/start?${requested}`])
    clickLink("Tidewater Studio · tidewater")
    await page.lands(`/${org}/billing?${requested}`)
    await page.shows("Add domain funds")
    publish(plan)
    await page.shows("All builders in this workspace are included at no added cost")
    assert.notInclude(page.text(), "per builder each month")
    assert.deepStrictEqual(["plan", "points", "cadence"].map((id) => document.querySelector<HTMLSelectElement>(`#workspace-${id}`)?.value), ["Business", "400", "year"])
    assert.isEmpty(calls("billing_quotePlan"))
    assert.isEmpty(calls("billing_approvePlan"))
    const paymentExpiresAt = now + 3_600_000
    publish({ ...plan, phase: "checkout", quote: quote(monthly, "start", 2500, 3000, 0), checkoutUrl: page.srv.checkoutUrl, paymentExpiresAt })
    await page.shows("Open Stripe Checkout")
    const checkoutTerms = document.querySelector('[aria-label="Workspace subscription"]')?.textContent ?? ""
    assert.include(checkoutTerms, "Pro · 100 points/month")
    assert.include(checkoutTerms, "Due now$25.00")
    assert.notInclude(checkoutTerms, "12 monthly installments")
    assert.isNull(document.querySelector("#workspace-plan"))
    assert.isEmpty(redirect.mock.calls)
    try {
      vi.setSystemTime(paymentExpiresAt)
      await clickButton("Open Stripe Checkout")
      await page.shows("Stripe Checkout is unavailable")
      assert.notInclude(page.text(), "Open Stripe Checkout")
      assert.notInclude(page.text(), "Review workspace plan")
      assert.isEmpty(redirect.mock.calls)
    } finally {
      vi.useRealTimers()
    }
    publish(plan)
    await page.shows("Review workspace plan")
    select("workspace-plan", "Pro")
    assert.strictEqual(document.querySelector<HTMLSelectElement>("#workspace-points")?.value, "400")
    select("workspace-points", "100")
    select("workspace-cadence", "month")
    select("workspace-plan", "Business")
    await page.shows("$100.00/month")
    select("workspace-points", "100")
    await page.shows("$50.00/month")
    select("workspace-plan", "Pro")
    select("workspace-cadence", "year")
    await page.shows("$250.00/year")
    await page.shows("12 monthly installments")
    await clickButton("Review workspace plan")
    await page.lands(`/${org}/billing`)
    await waitForUi(() => assert.deepStrictEqual(calls("billing_quotePlan").at(-1)?.input, { org, revision: 20, offer: annual }))
    const expiredQuote = quote(annual, "start", 25000, 3000, 0)
    publish({ ...plan, phase: "quoted", quote: { ...expiredQuote, quoteId: ids.make("IdemKey") } })
    await page.shows("Waiting for the latest plan details")
    assert.isNull(document.querySelector('[aria-label="Workspace quote"]'))
    publish({ ...plan, phase: "quoted", quote: { ...expiredQuote, expiresAt: Date.now() - 1 } })
    await clickButton("Get a new quote")
    await waitForUi(() => assert.lengthOf(calls("billing_quotePlan"), 2))
    publish({ ...plan, phase: "quoted", quote: quote(annual, "start", 25000, 3000, 0) })
    await page.shows("Due now$250.00")
    await clickButton("Add invite code")
    const code = document.querySelector<HTMLInputElement>('[aria-label="Workspace subscription"] input') ?? assert.fail("Missing workspace invite field")
    setInput(code, " founder25 ")
    await clickButton("Review workspace plan")
    await waitForUi(() => assert.deepStrictEqual(calls("billing_quotePlan").at(-1)?.input, { org, revision: 20, offer: annual, code: "FOUNDER25" }))
    const discounted = { ...quote(annual, "start", 18750, 3000, 0), discount: { promotion: "promo_founder", percent: 25, months: 0 }, renewalAmount: 18750 }
    publish({ ...plan, phase: "quoted", quote: discounted })
    await page.shows("Due now$187.50")
    await page.shows("25% off each term")
    await page.shows("Points added now100.00 points")
    await clickButton("Change invite code")
    setInput(document.querySelector<HTMLInputElement>('[aria-label="Workspace subscription"] input') ?? assert.fail("Missing code to remove"), "")
    await clickButton("Review workspace plan")
    await waitForUi(() => assert.deepStrictEqual(calls("billing_quotePlan").at(-1)?.input, { org, revision: 20, offer: annual }))
    const original = quote(annual, "start", 25000, 3000, 0)
    publish({ ...plan, phase: "quoted", quote: original })
    await page.shows("Due now$250.00")
    await page.shows("Points added now100.00 points")
    page.srv.omitPlanReceipt()
    await approve(original, true)
    await page.shows("Could not confirm the plan change")
    const beforeRefresh = [...page.srv.toolCalls]
    const checkout = { ...plan, phase: "checkout", quote: original, checkoutUrl: page.srv.checkoutUrl, paymentExpiresAt }
    act(() => page.srv.publish(channel, base, [checkout], page.srv.position() - 1))
    await waitForUi(() => assert.isNull(document.querySelector("#workspace-plan")))
    await page.shows("Could not confirm the plan change")
    assert.notInclude(page.text(), "Open Stripe Checkout")
    page.srv.updateWithoutPush(channel, [checkout])
    await clickButton("Refresh billing")
    await page.shows("Open Stripe Checkout")
    assert.deepStrictEqual(page.srv.toolCalls, beforeRefresh)
    publish({ ...checkout, checkoutUrl: "https://checkout.stripe.com@untrusted.example/pay" })
    await page.shows("Stripe Checkout is unavailable")
    assert.isEmpty(redirect.mock.calls)
    publish({ ...checkout, quote: { ...original, expiresAt: now - 1 } })
    await clickButton("Open Stripe Checkout")
    assert.deepStrictEqual(redirect.mock.calls, [[page.srv.checkoutUrl]])
    const active = { ...plan, seats: plan.seats.map((seat) => ({ ...seat, covered: true })), renewing: 1, offer: annual, paidThrough: end,
      current: 3000, rollover: 600, releasesAt: now + 30 * 86400000, expiresAt: end + 31 * 86400000 }
    const subscribed = { ...base, paidFor: 1, paidThroughMs: end, subscriptionIssued: 3600, included: 3600, planCharged: 25000 }
    publish(active, subscribed)
    await page.shows("Plan charged$250.00")
    await page.shows("Current points100.00 points")
    await page.shows("Rollover points20.00 points")
    await page.shows("Next monthly points deposit")
    assert.notInclude(page.text(), "Review workspace plan")
    assert.isNull(document.querySelector("#report-month"))
    assert.strictEqual(document.querySelector('[aria-label="Wallet balance"]')?.textContent, "140.00 points")
    publish({ ...active, adjustment: "reversed" }, subscribed)
    await page.shows("Any unused points from that payment were removed.")
    assert.notInclude(page.text(), "paid access have been adjusted")
    const due = { ...active, phase: "pending", paidThrough: undefined, current: 0, rollover: 0, frozen: 3600, paymentExpiresAt: end }
    publish(due)
    await page.shows("Waiting for Stripe to confirm payment.")
    assert.notInclude(page.text(), "Paid access hasn’t changed")
    assert.notInclude(page.text(), "Resubscribe to a paid plan")
    publish(due, { ...base, planDeclined: true })
    await page.shows("The renewal invoice is unavailable")
    assert.notInclude(page.text(), "Resubscribe to a paid plan")
    const invoice = "https://invoice.stripe.com/i/acct_test/workspace_renewal"
    publish({ ...due, paymentUrl: "https://invoice.stripe.com@untrusted.example/pay" }, { ...base, planDeclined: true })
    await page.shows("The renewal invoice is unavailable")
    publish({ ...due, paymentUrl: invoice }, { ...base, planDeclined: true })
    await clickButton("Pay renewal on Stripe")
    assert.notInclude(page.text(), "Resubscribe to a paid plan")
    assert.deepStrictEqual(redirect.mock.calls, [[page.srv.checkoutUrl], [invoice]])
    try {
      vi.setSystemTime(end)
      await clickButton("Pay renewal on Stripe")
      await page.shows("The renewal invoice is unavailable")
      assert.notInclude(page.text(), "Pay renewal on Stripe")
      assert.deepStrictEqual(redirect.mock.calls, [[page.srv.checkoutUrl], [invoice]])
    } finally {
      vi.useRealTimers()
    }
    publish(active, subscribed)
    await page.shows("Current points100.00 points")
    await clickButton("Update payment method")
    await page.shows("Open payment settings with passkey")
    const management = calls("billing_managePlan")[0] ?? assert.fail("Missing payment settings approval")
    assert.deepStrictEqual(management.input, { org })
    await clickButton("Open payment settings with passkey")
    await waitForUi(() => assert.deepStrictEqual(calls("billing_managePlan"), [management, { ...management, ask: page.srv.checkoutAsk() }]))
    await waitForUi(() => assert.deepStrictEqual(redirect.mock.calls.at(-1), ["https://billing.stripe.com/p/session/test_workspace"]))
    await clickButton("Update payment method")
    await page.shows("Open payment settings with passkey")
    await clickButton("Open payment settings with passkey")
    await waitForUi(() => assert.deepStrictEqual(redirect.mock.calls.at(-1), ["https://billing.stripe.com/p/session?secret=test_workspace"]))
    assert.notInclude(page.text(), "Add domain funds")
    await clickButton("Buy points")
    await page.shows("Pro top-ups cost $15.00 per 50 points")
    await page.shows("expire 12 months after purchase")
    select("topup-amount", "3000")
    await page.shows("100.00 points added after Stripe confirms payment")
    await clickButton("Continue to Stripe")
    await page.shows("Approve with passkey")
    const topup = calls("billing_topUp").at(-1) ?? assert.fail("Missing point top-up")
    assert.deepStrictEqual(topup.input, { org, amount: 3000, plan: "Pro", points: 100 })
    assert.isTrue(document.querySelector<HTMLSelectElement>("#topup-amount")?.disabled)
    await clickButton("Approve with passkey")
    await waitForUi(() => assert.deepStrictEqual(calls("billing_topUp"), [topup, { ...topup, ask: page.srv.checkoutAsk() }]))
    await clickButton("Cancel")
    act(() => page.srv.publish(channel, subscribed, [active, { kind: "domainRegistrar", sandbox: true }]))
    await clickButton("Add domain funds")
    setInput(document.querySelector<HTMLInputElement>("input#topup-amount") ?? assert.fail("Missing prepaid wallet input"), "12.34")
    await clickButton("Continue to Stripe")
    await page.shows("Approve with passkey")
    const cash = calls("billing_topUp").at(-1) ?? assert.fail("Missing prepaid wallet request")
    assert.deepStrictEqual(cash.input, { org, amount: 1234, purpose: "domain" })
    await clickButton("Approve with passkey")
    await waitForUi(() => assert.deepStrictEqual(calls("billing_topUp").slice(2), [cash, { ...cash, ask: page.srv.checkoutAsk() }]))
    await clickButton("Cancel")
    select("workspace-plan", "Business")
    select("workspace-points", "200")
    await clickButton("Review workspace plan")
    await waitForUi(() => assert.deepStrictEqual(calls("billing_quotePlan").at(-1)?.input, { org, revision: 20, offer: business }))
    const upgrade = quote(business, "upgrade", 12500, 1500, end)
    publish({ ...active, phase: "quoted", quote: upgrade })
    await page.shows("Upgrade charge now$125.00")
    select("workspace-plan", "Pro")
    select("workspace-points", "100")
    assert.notInclude(page.text(), "Review workspace plan")
    assert.isNull(document.querySelector('[aria-label="Workspace quote"]'))
    select("workspace-plan", "Business")
    select("workspace-points", "200")
    await page.shows("Upgrade charge now$125.00")
    await approve(upgrade)
    const upgradeInvoice = "https://invoice.stripe.com/i/acct_test/workspace_upgrade"
    publish({ ...active, phase: "pending", quote: upgrade, paymentUrl: upgradeInvoice, paymentExpiresAt: end }, subscribed)
    await page.shows("Complete payment on Stripe to apply this upgrade.")
    assert.include(page.text(), "Pro workspace subscription")
    await clickButton("Complete payment on Stripe")
    assert.deepStrictEqual(redirect.mock.calls.at(-1), [upgradeInvoice])
    const upgraded = { ...active, offer: business, current: 4500 }
    act(() => page.srv.publish(channel, base, [upgraded, reports]))
    await page.shows("Business workspace subscription")
    const month = await waitForUi(() => document.querySelector<HTMLInputElement>("#report-month") ?? assert.fail("Missing report month"))
    setInput(month, "2025-01")
    await clickButton("View report")
    const download = (name: string) => waitForUi(() => {
      const link = document.querySelector<HTMLAnchorElement>(`a[download="${name}-2025-01.csv"]`) ?? assert.fail("No report download")
      return decodeURIComponent(link.href.slice(link.href.indexOf(",") + 1)).trim().split("\r\n").slice(1)
    })
    const usage = await download("usage")
    assert.deepStrictEqual(calls("billing_readInvoices").at(-1)?.input, { org, reportMonth: "2025-01" })
    const usageDetails = (rows: string[]) => rows.map((row) => row.split(",").slice(2).join(","))
    assert.deepStrictEqual(usageDetails(usage), [
      '"prj_harbor","Boat containers",123,1.5', '"prj_harbor","Cache storage",24,0', `"'=SUM(1,2)""","Model usage",4,2`,
    ])
    assert.deepStrictEqual((await download("invoices")).map((row) => row.slice(row.indexOf(",") + 1)), [
      '"in_test","2025-01-01T00:00:00.000Z","2025-02-01T00:00:00.000Z","Partially refunded",50,12.5,75',
    ])
    setInput(month, "2025-02")
    assert.isNull(document.querySelector("a[download]"))
    const pendingReport = Promise.withResolvers<void>()
    page.srv.exportDelays.push(pendingReport.promise)
    try {
      await clickButton("View report")
      await waitForUi(() => assert.isEmpty(page.srv.exportDelays))
      setInput(month, "2025-01")
      await clickButton("View report")
      assert.deepStrictEqual(usageDetails(await download("usage")), usageDetails(usage))
    } finally {
      pendingReport.resolve()
    }
    await clickButton("Buy points")
    await page.shows("Business top-ups cost $30.00 per 50 points")
    await clickButton("Cancel")
    assert.deepStrictEqual(usageDetails(await download("usage")), usageDetails(usage))
    select("workspace-plan", "Pro")
    select("workspace-points", "100")
    select("workspace-cadence", "month")
    await clickButton("Review workspace plan")
    await waitForUi(() => assert.deepStrictEqual(calls("billing_quotePlan").at(-1)?.input, { org, revision: 20, offer: monthly }))
    const scheduled = quote(monthly, "schedule", 0, 0, end)
    publish({ ...upgraded, phase: "quoted", quote: scheduled })
    await page.shows("No charge now. This change starts")
    await approve(scheduled)
    await page.shows("Waiting for the latest plan details")
    act(() => page.srv.publish(channel, base, [{ ...upgraded, nextOffer: monthly }, reports], page.srv.position()))
    await page.shows("Scheduled: Pro · 100 points/month at $25.00/month")
    assert.isNull(document.querySelector("#workspace-plan"))
    const expiredRestore = { ...quote(business, "resume", 0, 0, end), expiresAt: Date.now() - 1 }
    publish({ ...upgraded, nextOffer: monthly, phase: "quoted", quote: expiredRestore })
    await page.shows("This quote expired.")
    await clickButton("Get a new quote")
    await waitForUi(() => assert.deepStrictEqual(calls("billing_quotePlan").at(-1)?.input, { org, revision: 20, offer: business }))
    publish({ ...upgraded, nextOffer: monthly })
    await page.shows("Keep current plan")
    await clickButton("Turn off renewal")
    await page.shows("Turn off renewal for Tidewater Studio · tidewater?")
    await page.shows("This stops the $25.00 monthly Pro workspace renewal")
    await clickButton("Keep renewal on")
    const reviewRenewal = async (action: "Keep current plan" | "Restore renewal") => {
      const prior = calls("billing_quotePlan").length
      await clickButton(action)
      await waitForUi(() => assert.deepStrictEqual(calls("billing_quotePlan").slice(prior).map((call) => call.input), [{ org, revision: 20, offer: business }]))
      return quote(business, "resume", 0, 0, end)
    }
    const kept = await reviewRenewal("Keep current plan")
    publish({ ...upgraded, nextOffer: monthly, phase: "quoted", quote: kept })
    await page.shows("Restore renewal without a charge now")
    await approve(kept)
    await page.shows("Waiting for the latest plan details")
    act(() => page.srv.publish(channel, base, [upgraded, reports], page.srv.position()))
    await clickButton("Turn off renewal")
    await page.shows("Unexpired subscription and pack points are then suspended")
    await clickButton("Continue to confirmation")
    await clickButton("Turn off renewal with passkey")
    await waitForUi(() => assert.lengthOf(calls("billing_stopRenewal"), 2))
    act(() => page.srv.publish(channel, base, [{ ...upgraded, phase: "ending", renewing: 0, paidThrough: undefined, endingAt: end }, reports]))
    await clickButton("View report")
    await waitForUi(() => assert.exists(document.querySelector("a[download]")))
    const restored = await reviewRenewal("Restore renewal")
    publish({ ...upgraded, phase: "quoted", quote: restored })
    await page.shows("Restore renewal without a charge now")
    await approve(restored)
    publish(upgraded)
    await page.shows("Business workspace subscription")
    publish({ ...plan, frozen: 2100, expiresAt: end })
    await page.shows("Suspended paid points70.00 points")
    assert.include(page.text(), "Resubscribe to a paid plan")
    assert.isNull(document.querySelector("#report-month"))
    assert.isNull(document.querySelector("a[download]"))
    await clickButton("Review resubscription")
    await waitForUi(() => assert.deepStrictEqual(calls("billing_quotePlan").at(-1)?.input, { org, revision: 20, offer: monthly }))
    const restart = quote(monthly, "start", 2500, 3000, 0)
    publish({ ...plan, frozen: 2100, phase: "quoted", quote: restart })
    await approve(restart)
    publish({ ...plan, frozen: 2100, phase: "pending", quote: restart })
    await page.shows("Waiting for Stripe to confirm payment.")
    assert.notInclude(page.text(), "Resubscribe to a paid plan")
    publish({ ...active, offer: monthly, current: 3000, rollover: 2100, frozen: 0 }, { ...base, cap: 20000 })
    await page.shows("Suspended paid points0.00 points")
    await page.shows("Rollover points70.00 points")
    await clickButton("Cap 666.67 points")
    setInput(document.querySelector<HTMLInputElement>("#cap-amount") ?? assert.fail("Missing cap editor"), "100")
    page.srv.switchAccount({ id: "jo", name: "Jo Reyes", email: "jo@tidewater.example" })
    await clickButton("Save cap")
    await waitForUi(() => assert.include(page.srv.watchConnections().flat(), `org:${org}/identity/jo`))
    await page.shows("Cap 666.67 points")
    assert.isEmpty(calls("billing_changeCap"))
    assert.isNull(document.querySelector("#cap-amount"))
    select("workspace-plan", "Business")
    const previous = page.srv.planQuote()
    page.srv.switchAccount({ id: "sam", name: "Sam Bell", email: "sam@tidewater.example" })
    await clickButton("Review workspace plan")
    await waitForUi(() => assert.include(page.srv.watchConnections().flat(), `org:${org}/identity/sam`))
    assert.strictEqual(page.srv.planQuote(), previous)
    await page.shows("Update payment method")
    const beforeSwitch = calls("billing_managePlan")
    page.srv.switchAccount({ id: "mara", name: "Mara Okafor", email: "mara@tidewater.example" })
    await clickButton("Update payment method")
    await waitForUi(() => assert.include(page.srv.watchConnections().flat(), `org:${org}/identity/mara`))
    assert.deepStrictEqual(calls("billing_managePlan"), beforeSwitch)
  } finally {
    redirect.mockRestore()
    await page.close()
  }
  const admin = await mountLoopback(`/tidewater/billing?${requested}`, { checkoutOrg: org, role: "Admin" })
  try {
    await admin.shows("Plan charged")
    const workspace = { ...base, paidFor: 1, paidThroughMs: end, subscriptionIssued: 3000, included: 3000, planCharged: 2500 }
    act(() => admin.srv.publish(channel, workspace, []))
    await admin.shows("Plan charged$25.00")
    assert.notInclude(admin.text(), "Builder plan")
    assert.notInclude(admin.text(), "prorated price")
    assert.isNull(document.querySelector("#workspace-plan"))
    act(() => admin.srv.publish(channel, workspace, [{ ...plan, offer: monthly, paidThrough: end, renewing: 1 }]))
    await admin.shows("An Owner or Billing member can approve subscription changes")
    const summary = document.querySelector('[aria-label="Workspace subscription"]') ?? assert.fail("Missing subscription details")
    const summaryText = summary.textContent ?? ""
    assert.include(summaryText, "Current subscriptionPro · 100 points/month")
    assert.include(summaryText, "Subscription price$25.00/month")
    assert.include(summaryText, "Paid through")
    assert.include(summaryText, "Unused monthly points roll over")
    assert.notInclude(summaryText, "Business")
    assert.notInclude(summaryText, "400 points")
    assert.isNull(summary.querySelector("input, select, button, a, textarea"))
    act(() => admin.srv.publish(channel, base, [reports]))
    await clickButton("View report")
    await waitForUi(() => assert.exists(document.querySelector("a[download]")))
    act(() => admin.srv.publish(channel, base, [{ ...reports, through: end + 86400000 }]))
    await waitForUi(() => assert.isNull(document.querySelector("a[download]")))
    await clickButton("View report")
    await waitForUi(() => assert.exists(document.querySelector("a[download]")))
    act(() => admin.srv.publish(`org:${org}/identity/mara`, { role: "Admin", name: "Tidewater Studio", phase: "Active", suspended: true, daysDeleted: 0 }))
    await waitForUi(() => assert.isNull(document.querySelector("a[download]")))
    assert.isNull(document.querySelector("#report-month"))
    act(() => admin.srv.publish(`org:${org}/identity/mara`, { role: "Admin", name: "Tidewater Studio", phase: "Active", suspended: false, daysDeleted: 0 }))
    await waitForUi(() => assert.exists(document.querySelector("#report-month")))
    const date = new Date(now)
    const next = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1))
    vi.setSystemTime(next)
    act(() => { window.dispatchEvent(new Event("pageshow")) })
    const nextMonth = next.toISOString().slice(0, 7)
    await waitForUi(() => assert.strictEqual(document.querySelector<HTMLInputElement>("#report-month")?.max, nextMonth))
    await clickButton("View report")
    await waitForUi(() => assert.exists(document.querySelector(`a[download="usage-${nextMonth}.csv"]`)))
    const delayed = Promise.withResolvers<void>()
    admin.srv.exportDelays.push(delayed.promise)
    try {
      act(() => { window.dispatchEvent(new Event("pagehide")) })
      await waitForUi(() => assert.isNull(document.querySelector("a[download]")))
      act(() => { window.dispatchEvent(new Event("pageshow")) })
      await waitForUi(() => assert.isEmpty(admin.srv.exportDelays))
      admin.srv.setSignedIn(false)
      act(() => { window.dispatchEvent(new Event("focus")) })
      await admin.shows("Sign in with passkey")
    } finally {
      delayed.resolve()
    }
    assert.isNull(document.querySelector("#report-month"))
    assert.isNull(document.querySelector("a[download]"))
  } finally {
    vi.useRealTimers()
    await admin.close()
  }
}, journeyTimeout)

const checkStages = ["Restore", "Generate", "Model", "Simulate", "Replay", "Types", "Proofs", "Tests", "Exploration", "Preview"]

function publishCheckedReview(srv: Awaited<ReturnType<typeof startLoopbackServer>>, org: string, project: string, title: string) {
  const threadId = `thr_${project.slice(4)}`
  const thread = threadNumberOf(threadId)
  const sha = "b".repeat(40)
  const runKey = `refs/heads/thread/${threadId}:${sha}`
  const host = "tenant.slop.tech"
  const previewUrl = `https://${host}/_slop/preview/${"a".repeat(64)}/${sha}/`
  srv.publish(`project:${org}/${project}/projects/${project}`, { name: title, phase: "Active", provisioned: 4, mirrored: false, running: 0, waiting: 0 })
  for (const key of [runKey, `refs/heads/thread/${threadId}`]) {
    srv.publish(`project:${org}/${project}/checks/${key}`, { trigger: "Push", position: 10, result: "Passed" }, [{
      kind: "checks_detail", thread: threadId, sha, runKey, stages: checkStages.map((name) => ({ name, status: "ok" })),
    }])
  }
  srv.publish(`project:${org}/${project}/hosting/`, { pushed: 1, production: 0, paused: false, stopped: false }, [{
    kind: "hosting_detail", previews: [{ thread, threadId, sha, previewUrl, state: "Live" }],
  }])
  srv.publish(`thread:${org}/${project}/${threadId}/chat/${threadId}`, {
    threads: [
      { id: threadId, title, state: "review", checksPassed: true, buildState: { phase: "checking", currentStep: "Running checks", sha, runKey, steps: [] } },
      { id: "t11", title: "Waiver form", state: "review", checksPassed: true, messages: [] },
    ],
  })
  return { threadId, host, previewUrl, sha }
}

it(`Journey 1 — First app from my agent: connect Claude, confirm device code over loopback HTTP, and open agent project (spec/handoff/index.md, "Story: Connect the agent I already use"; spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it")`, async () => {
  const org = ids.make("OrgId")
  const project = ids.make("ProjectId")
  const denial = Promise.withResolvers<void>()
  const page = await mountLoopback("/connect", { signedIn: false, checkoutOrg: org, agentProject: project, deviceDenialReady: denial.promise })
  cleanups.push(() => denial.resolve())
  await page.shows("Use your agent")
  await page.shows(`${window.location.origin}/mcp`)
  await page.shows(`slop login --url ${window.location.origin}`)

  clickLink("Enter the code")
  await page.lands("/signin?device=1&back=%2Fconnect")
  const enterCode = async (code: string) => {
    const codeField = await waitForUi(() => document.querySelector<HTMLInputElement>("#device-code") ?? assert.fail("no device code field"))
    setInput(codeField, code)
    await clickButton("Continue")
  }
  await enterCode("hbrk-4472")
  await page.lands("/signin?user_code=HBRK4472&back=%2Fconnect")

  await clickButton("Sign in with passkey")
  await page.shows("Slop CLI on MacBook Air")
  assert.deepStrictEqual(page.srv.decisions, [])
  await clickButton("Approve")
  await page.lands("/connect")
  assert.deepStrictEqual(page.srv.decisions, [{ path: "/auth/device/approve", body: { userCode: "HBRK4472" } }])
  assert.deepStrictEqual(page.srv.toolCalls, [])

  const codex = await waitForUi(() => [...document.querySelectorAll<HTMLButtonElement>('button[role="radio"]')]
    .find((item) => item.textContent?.includes("Codex")) ?? assert.fail("no Codex option"))
  act(() => codex.click())
  clickLink("Enter the code")
  await page.lands(`/signin?device=1&back=${encodeURIComponent("/connect?agent=codex")}`)
  await enterCode("KQ7M2298")
  await clickButton("Deny")
  await waitForUi(() => assert.lengthOf(page.srv.decisions, 2))
  act(() => navigate("/examples"))
  const browser = "happyDOM" in window && window.happyDOM instanceof DetachedWindowAPI ? window.happyDOM : assert.fail("No test browser")
  await act(async () => {
    denial.resolve()
    await browser.waitUntilComplete()
  })
  assert.strictEqual(page.here(), "/examples")
  assert.deepStrictEqual(page.srv.decisions.slice(1), [{ path: "/auth/device/deny", body: { userCode: "KQ7M2298" } }])

  const reviewed = publishCheckedReview(page.srv, org, project, "Deposit refund flow")
  act(() => navigate(`/${org}/${project}/chat/${reviewed.threadId}`))
  await page.shows("Deposit refund flow")
  await page.shows("Open design")
  clickLink("Open design")
  await page.shows(reviewed.host)
  assert.strictEqual(document.querySelector('iframe[title="Live preview"]')?.getAttribute("src"), reviewed.previewUrl)
  act(() => navigate(`/${org}`))
  await page.shows("Recent project 50")
  await page.shows("Kayak Rentals")
  clickLink("Kayak Rentals")
  await page.lands(`/${org}/${project}/chat`)
  await page.close()

  const target = `/${org}/${project}`
  const link = await mountLoopback(`${target}?back=https%3A%2F%2Fother.example#ignore`, { signedIn: false, checkoutOrg: org, agentProject: project })
  await link.lands(`${target}/chat?back=https%3A%2F%2Fother.example`)
  const address = await waitForUi(() => document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("no email field"))
  setInput(address, "mara@tidewater.example")
  await clickButton("Email me a link")
  await clickButton("Back")
  act(() => navigate(`/%2F%2Fother.example/${project}/chat`))
  await clickButton("Email me a link")
  await clickButton("Back")
  const thread = `${target}/chat/${reviewed.threadId}`
  act(() => navigate(`${target}#chat/${reviewed.threadId}`))
  await link.lands(thread)
  await clickButton("Email me a link")
  await clickButton("Back")
  act(() => navigate(`${thread}?back=%2Faccount`))
  await clickButton("Google")
  await waitForUi(() => assert.deepStrictEqual(link.srv.signInReturns, [`${target}/chat`, "/", thread, thread]))
  const returned = link.srv.signInReturns[0]
  await link.close()
  if (typeof returned !== "string") assert.fail("Missing sign-in destination")
  const reopened = await mountLoopback(returned, { signedIn: true, checkoutOrg: org, agentProject: project })
  await reopened.shows("Kayak Rentals")
  await reopened.lands(`${target}/chat`)
  await reopened.close()

  const direct = await mountLoopback("/signin?user_code=KQ7M2298&back=https%3A%2F%2Fother.example&agent=untrusted", { signedIn: false })
  const email = await waitForUi(() => document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("no email field"))
  setInput(email, "mara@tidewater.example")
  await clickButton("Email me a link")
  await clickButton("Back")
  await direct.throughProvider("Google")
  await direct.shows("Slop CLI on MacBook Air")
  await direct.shows("Generating in Studio uses your workspace’s free prompts or points")
  assert.deepStrictEqual(direct.srv.signInReturns, ["/signin?user_code=KQ7M2298", "/signin?user_code=KQ7M2298"])
  assert.deepStrictEqual(direct.srv.decisions, [])
  await clickButton("Deny")
  await waitForUi(() => assert.deepStrictEqual(direct.srv.decisions, [{ path: "/auth/device/deny", body: { userCode: "KQ7M2298" } }]))
  await direct.close()

  const consent = await mountLoopback("/connect", { signedIn: false })
  const callback = "http://127.0.0.1:33418/callback?client=cli"
  const params = new URLSearchParams({
    client_id: "cli", response_type: "code", redirect_uri: callback, state: "A+B &=/?",
    resource: `${consent.srv.baseUrl}/mcp`, scope: "openid offline_access mcp", code_challenge_method: "S256",
    code_challenge: "p".repeat(43), sig: "signed",
  })
  params.append("ba_param", "client_id")
  params.append("ba_param", "state")
  const launch = (query: string) => act(() => navigate(`/signin/consent?${query}`))
  act(() => navigate(`/signin?${params}`))
  const field = await waitForUi(() => document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("missing email"))
  setInput(field, "mara@tidewater.example")
  await clickButton("Email me a link")
  await clickButton("Back")
  const resume = `/signin/consent?resume=${"R".repeat(32)}`
  await consent.throughProvider("GitHub", "deny")
  await consent.lands(resume)
  await consent.shows("request an email link for your original account")
  assert.notInclude(consent.text(), "private_detail")
  assert.deepStrictEqual(consent.srv.decisions, [])
  await consent.throughProvider("GitHub")
  await consent.shows("Slop CLI on MacBook Air")
  await consent.shows("Generating in Studio uses your workspace’s free prompts or points")
  await consent.lands(resume)
  assert.deepStrictEqual(consent.srv.signInReturns, [resume, resume, resume])
  assert.deepStrictEqual(consent.srv.decisions, [])
  await clickButton("Deny")
  await waitForUi(() => assert.lengthOf(consent.redirects, 1))
  const denied = new URL(consent.redirects[0])
  assert.strictEqual(denied.searchParams.get("error"), "access_denied")
  assert.isFalse(denied.searchParams.has("code"))
  const deniedQuery = params.toString()
  params.set("sig", "renewed")
  launch(params.toString())
  await clickButton("Approve")
  await waitForUi(() => assert.lengthOf(consent.redirects, 2))
  const approved = new URL(consent.redirects[1])
  assert.strictEqual(approved.searchParams.get("code"), "protected")
  assert.strictEqual(approved.searchParams.get("state"), params.get("state"))
  assert.deepStrictEqual(consent.srv.decisions, [
    { path: "/auth/oauth2/consent", body: { accept: false, oauth_query: deniedQuery } },
    { path: "/auth/oauth2/consent", body: { accept: true, oauth_query: params.toString() } },
  ])
  for (const [field, value] of [
    ["redirect_uri", "javascript:alert(1)"], ["resource", "https://other.example/mcp"], ["scope", "email"], ["sig", "expired"], ["duplicate", callback],
    ["prompt", "create"], ["max_age", "0"],
  ] as const) {
    const invalid = new URLSearchParams(params)
    if (field === "duplicate") invalid.append("redirect_uri", value)
    else invalid.set(field, value)
    launch(invalid.toString())
    await consent.shows("invalid or has expired")
    assert.isFalse(consent.text().includes("Approve"))
  }
  consent.srv.invalidateCallback()
  params.set("sig", "redirect")
  launch(params.toString())
  await clickButton("Approve")
  await consent.shows("Could not confirm the response")
  assert.lengthOf(consent.redirects, 2)
  params.set("sig", "switched")
  launch(`${params}&prompt=consent`)
  await consent.shows("Slop CLI on MacBook Air")
  consent.srv.setSignedIn(false)
  await clickButton("Approve")
  await consent.shows("Your account changed")
  assert.lengthOf(consent.srv.decisions, 3)
  await consent.close()
}, journeyTimeout)

it(`Journey 2 — First app in the browser: sign up, create an organization and project, review a checked build for release, and verify non-staff gating (spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Talk to one chat per project"; spec/swarm/index.md, "Story: Give a goal and let it run"; spec/identity/index.md, "An organization is named by its maker, and only an Owner renames it")`, async () => {
  const page = await mountLoopback("/", { signedIn: false, staff: false })
  await page.shows("What do you want to build?")
  const homePrompt = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no home prompt")
  setInput(homePrompt, "A kayak rental with deposits and a waiver")
  await clickButton("Start")

  await page.lands("/signin?mode=join")
  assert.deepStrictEqual(page.srv.toolCalls, [])
  await page.shows("Start free")
  await page.shows("A kayak rental with deposits and a waiver")
  const doors = [...document.querySelectorAll("main button")].map((button) => button.textContent?.trim())
  assert.includeMembers(doors, ["GitHub", "Google", "Email me a link"])
  assert.notInclude(doors, "Apple")
  await page.shows("Free includes 10 prompts and 2 hours of machine builds.")
  await page.shows("$5 of extra usage. The trial ends after 30 days or when that runs out.")
  await page.shows("No card")

  const emailField = document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("no email field")
  setInput(emailField, "sam@kayaks.example")
  await clickButton("Email me a link")
  await page.shows("Check your email")
  await page.shows("sam@kayaks.example")
  const resume = document.querySelector<HTMLAnchorElement>('main a[href="/start"]')?.pathname ?? assert.fail("no route to resume the draft")
  assert.deepStrictEqual(page.srv.signInReturns, [resume])
  clickLink("Continue with my draft")
  await page.shows("Open the email link in this browser first.")
  page.srv.setSignedIn(true)
  clickLink("Continue with my draft")
  await page.lands(resume)
  await page.shows("A kayak rental with deposits and a waiver")
  assert.isEmpty(page.srv.toolCalls)
  await page.close()

  const org = "org_00000000000000000000000002"
  const resumed = await mountLoopback(resume, { firstOrg: org, staff: false })
  await resumed.shows("Name your organization")
  await resumed.shows("A kayak rental with deposits and a waiver")
  clickLink("Your account")
  await resumed.lands("/account")
  await resumed.shows("Signed in as mara.okafor@tidewater.example")
  await resumed.shows("Authorized agents")
  const back = document.querySelector<HTMLAnchorElement>('header a[href="/start"]') ?? assert.fail("no return to setup")
  act(() => back.click())
  await resumed.lands(resume)
  await resumed.shows("Name your organization")
  await resumed.shows("A kayak rental with deposits and a waiver")
  assert.deepStrictEqual(resumed.srv.toolCalls, [])
  await resumed.close()
  clearHomeDraft()
  const setup = await mountLoopback("/", { firstOrg: org, staff: false })
  await openWorkspace(setup)
  await setup.shows("Name your organization")
  assert.isNull(document.querySelector('a[href="/start"]'))
  assert.notInclude(setup.text(), "Create organization")
  const orgInput = document.querySelector<HTMLInputElement>('input[aria-label="Organization name"]') ?? assert.fail("no org name input")
  assert.strictEqual(orgInput.value, "Mara Okafor")
  setInput(orgInput, "")
  await clickButton("Continue")
  await setup.shows("Enter a name for your organization.")
  setInput(orgInput, "Kayak Studio")
  await clickButton("Continue")
  await setup.lands("/start?step=project")
  await setup.shows("Start your first project")
  await setup.shows("Kayak Studio")
  const firstPrompt = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no first project prompt")
  setInput(firstPrompt, "A new todo app")
  await clickButton("Start project")
  await waitForUi(() => assert.isTrue(setup.srv.toolCalls.some((c) => c.tool === "projects_create")))
  const firstCreate = setup.srv.toolCalls.find((c) => c.tool === "projects_create")
  assert.isDefined(firstCreate)
  const firstProjectId = String(firstCreate.input.project)
  assert.isDefined(ids.parse("ProjectId", firstProjectId))
  assert.strictEqual(firstCreate.input.origin, "Prompted")
  await waitForUi(() => assert.isTrue(setup.srv.toolCalls.some((c) => c.tool === "chat_startThread")))
  const firstThread = setup.srv.toolCalls.find((c) => c.tool === "chat_startThread")
  assert.strictEqual(firstThread?.input.thread, `thr_${firstProjectId.slice(4)}`)
  await setup.lands(`/${org}/${firstProjectId}/chat`)
  await setup.shows("Booking deposits")
  await waitForUi(() => assert.exists(document.querySelector(`a[href="/${org}/billing"]`)))
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent?.startsWith("Merge")))
  const ready = publishCheckedReview(setup.srv, org, firstProjectId, "Booking deposits")
  await setup.shows("Build status")
  clickLink("Build status")
  await clickButton("Merge for release")
  await waitForUi(() => assert.deepStrictEqual(setup.srv.toolCalls.filter((c) => c.tool === "chat_mergeThread").map((c) => c.input),
    [{ org, project: firstProjectId, thread: ready.threadId, expectedSha: ready.sha }]))
  await setup.close()

  const reservedOrg = await mountLoopback("/", { firstOrg: "org_00000000000000000000000004", staff: false, failCreateOrg: "That organization slug is reserved." })
  await openWorkspace(reservedOrg)
  await reservedOrg.shows("Name your organization")
  const reservedInput = document.querySelector<HTMLInputElement>('input[aria-label="Organization name"]') ?? assert.fail("no org name input for reserved slug")
  setInput(reservedInput, "Admin")
  await clickButton("Continue")
  await reservedOrg.shows("That organization slug is reserved.")
  await reservedOrg.shows("Name your organization")
  await reservedOrg.close()

  const orgWithDraft = "org_00000000000000000000000003"
  saveHomeDraft({ prompt: "Build a todo app with reminders", attachments: [] })
  const autoStart = await mountLoopback("/", { firstOrg: orgWithDraft, staff: false })
  await openWorkspace(autoStart)
  await autoStart.shows("Name your organization")
  await autoStart.shows("Build a todo app with reminders")
  const draftOrgInput = document.querySelector<HTMLInputElement>('input[aria-label="Organization name"]') ?? assert.fail("no org name input for kept draft")
  assert.strictEqual(draftOrgInput.value, "Mara Okafor")
  assert.notInclude(autoStart.text(), "Step 1 of 2")
  const newProject = document.querySelector(`button[data-story='spec/projects/index.md, "Story: Start a project from a prompt"'][data-quint="create"]`) ?? assert.fail("missing project action")
  assert.strictEqual(newProject.textContent, "Create workspace and start project")
  await clickButton("Create workspace and start project")
  await waitForUi(() => assert.isTrue(autoStart.srv.toolCalls.some((c) => c.tool === "projects_create")))
  const autoProjectId = String(autoStart.srv.toolCalls.find((c) => c.tool === "projects_create")?.input.project)
  await autoStart.lands(`/${orgWithDraft}/${autoProjectId}/chat`)
  await autoStart.close()

  const originalPrompt = "Build a reading list"
  for (const currentPrompt of [originalPrompt, "Build a travel diary"]) {
    const organizationReady = Promise.withResolvers<void>()
    const delayedOrg = ids.make("OrgId")
    saveHomeDraft({ prompt: originalPrompt, tier: "High", attachments: [] })
    const delayed = await mountLoopback("/start", { firstOrg: delayedOrg, organizationReady: organizationReady.promise })
    cleanups.push(() => organizationReady.resolve())
    await delayed.shows("Name your organization")
    await delayed.shows(originalPrompt)
    setInput(document.querySelector<HTMLInputElement>('input[aria-label="Organization name"]') ?? assert.fail("no org name input"), "Library Studio")
    await clickButton("Create workspace and start project")
    await delayed.lands("/start?step=project")
    act(() => navigate("/"))
    await delayed.shows("Open workspace")
    const edit = document.querySelector<HTMLTextAreaElement>("#app-brief") ?? assert.fail("no home prompt")
    assert.strictEqual(edit.value, originalPrompt)
    if (currentPrompt !== originalPrompt) setInput(edit, currentPrompt)
    act(() => navigate("/start?step=project"))
    await delayed.shows("Name your organization")
    organizationReady.resolve()
    await delayed.shows("Start your first project")
    assert.strictEqual(document.querySelector<HTMLTextAreaElement>("textarea")?.value, currentPrompt)
    assert.deepStrictEqual(delayed.srv.toolCalls, [])
    await clickButton("Start project")
    await waitForUi(() => assert.isTrue(delayed.srv.toolCalls.some((call) => call.tool === "chat_startThread")))
    const created = delayed.srv.toolCalls.filter((call) => call.tool === "projects_create")
    assert.deepStrictEqual(created.map((call) => call.input.prompt), [currentPrompt])
    await delayed.lands(`/${delayedOrg}/${String(created[0]?.input.project)}/chat`)
    await delayed.close()
  }

  const orgDraftFail = "org_00000000000000000000000005"
  saveHomeDraft({ prompt: "Build a todo app that fails first", attachments: [] })
  const autoFail = await mountLoopback("/", { firstOrg: orgDraftFail, staff: false, failCreateProject: "Project quota exceeded in control" })
  await openWorkspace(autoFail)
  await autoFail.shows("Name your organization")
  const failOrgInput = document.querySelector<HTMLInputElement>('input[aria-label="Organization name"]') ?? assert.fail("no org name input for draft fail")
  setInput(failOrgInput, "Quota Studio")
  await clickButton("Create workspace and start project")
  await autoFail.lands("/start?step=project")
  await autoFail.shows("Start your first project")
  await autoFail.shows("Project quota exceeded in control")
  act(() => clearHomeDraft())
  await autoFail.close()

  const verifyLaunch = async (launch: typeof setup, eligible: string, prompt: string) => {
    const project = await waitForUi(() =>
      ids.parse("ProjectId", launch.srv.toolCalls.find((call) => call.tool === "projects_create")?.input.project) ?? assert.fail("no project created"))
    await launch.lands(`/${eligible}/${project}/chat`)
    const writes = launch.srv.toolCalls.filter(({ tool }) => tool === "projects_create" || tool === "chat_startThread")
    assert.deepStrictEqual(writes.map(({ tool, input }) => [tool, input.org, input.project, input.prompt]), [
      ["projects_create", eligible, project, prompt],
      ["chat_startThread", eligible, project, prompt],
    ])
    return project
  }

  const agentOrg = ids.make("OrgId")
  const agentPrompt = "Plan a community book swap"
  saveHomeDraft({ prompt: agentPrompt, tier: "High", attachments: [] })
  const agentSetup = await mountLoopback("/start?agent=codex", { firstOrg: agentOrg, staff: false })
  await agentSetup.shows("Name your organization")
  setInput(document.querySelector<HTMLInputElement>("#org-name") ?? assert.fail("no org name input"), "Book Club")
  await clickButton("Continue")
  await agentSetup.lands(`/start?org=${agentOrg}&agent=codex`)
  await agentSetup.shows("Connect your agent")
  await agentSetup.shows(agentPrompt)
  assert.isEmpty(agentSetup.srv.toolCalls)
  await clickButton("Edit brief")
  await agentSetup.lands(`/start?org=${agentOrg}&agent=codex&step=project`)
  await agentSetup.shows("Start your first project")
  assert.strictEqual(document.querySelector("textarea")?.value, agentPrompt)
  await clickButton("Connect your coding agent instead")
  await agentSetup.shows("slop connect codex")
  await clickButton("Edit brief")
  await agentSetup.shows("Start your first project")
  assert.isEmpty(agentSetup.srv.toolCalls)
  await clickButton("Start project")
  await verifyLaunch(agentSetup, agentOrg, agentPrompt)
  await agentSetup.close()

  const active = { phase: "Active", suspended: false, daysDeleted: 0 }
  saveHomeDraft({ prompt: agentPrompt, attachments: [] })
  const moved = await mountLoopback(`/start?org=${agentOrg}&agent=codex`, { checkoutOrg: agentOrg })
  moved.srv.publish(`org:${agentOrg}/identity/mara`, { ...active, suspended: true, name: "Book Club", role: "Owner" })
  await moved.shows("Organization recovery")
  clickLink("Start a new organization")
  await moved.shows("Name your organization")
  setInput(document.querySelector<HTMLInputElement>("#org-name") ?? assert.fail("no org name input"), "Book Club Two")
  await clickButton("Continue")
  await moved.shows("slop connect codex")
  await moved.shows(agentPrompt)
  assert.isEmpty(moved.srv.toolCalls)
  await moved.close()

  const newOrg = ids.make("OrgId")
  const newPrompt = "Build a boat repair log"
  saveHomeDraft({ prompt: newPrompt, attachments: [] })
  const recovery = await mountLoopback("/start", { firstOrg: newOrg })
  const createdIdentity = `org:${newOrg}/identity/mara`
  recovery.srv.publish(createdIdentity, {})
  await recovery.shows("Name your organization")
  setInput(document.querySelector<HTMLInputElement>("#org-name") ?? assert.fail("no org name input"), "Repair Studio")
  await clickButton("Create workspace and start project")
  await recovery.shows("Could not check your organizations.")
  assert.isEmpty(recovery.srv.toolCalls)
  recovery.srv.scenes[createdIdentity] = { ...active, name: "Repair Studio", role: "Owner" }
  await clickButton("Try again")
  await recovery.shows("Start your first project")
  assert.strictEqual(document.querySelector<HTMLTextAreaElement>("textarea")?.value, newPrompt)
  assert.isEmpty(recovery.srv.toolCalls)
  await clickButton("Start project")
  await verifyLaunch(recovery, newOrg, newPrompt)
  await recovery.close()

  for (const { signedIn, prompt, ...membership } of [
    { signedIn: true, prompt: "Build a tide chart", role: "Billing", suspended: false },
    { signedIn: false, prompt: "Build a marina calendar", role: "Developer", suspended: true },
  ] as const) {
    const eligible = ids.make("OrgId")
    const launch = await mountLoopback("/", { checkoutOrg: eligible, anotherWorkspace: true, signedIn })
    const first = launch.srv.joinedOrg
    const channel = `org:${first.id}/identity/mara`
    const identity = { name: first.name, phase: "Active", daysDeleted: 0, ...membership }
    launch.srv.publish(channel, signedIn ? {} : identity)
    await launch.shows(signedIn ? "Open workspace" : "What do you want to build?")
    setInput(document.querySelector<HTMLTextAreaElement>("#app-brief") ?? assert.fail("no home prompt"), prompt)
    await clickButton("Start")
    if (signedIn) {
      await launch.shows("Could not check your organizations. Try again.")
      assert.isEmpty(launch.srv.toolCalls)
      launch.srv.publish(channel, identity)
      await clickButton("Start")
    } else {
      await launch.lands("/signin?mode=join")
      await launch.throughProvider("Google")
      await launch.lands(resume)
      assert.deepStrictEqual(launch.srv.signInReturns, [resume])
      await launch.shows(prompt)
      await clickButton("Start in browser")
    }
    await verifyLaunch(launch, eligible, prompt)
    if (membership.suspended) {
      act(() => navigate("/pricing"))
      await openWorkspace(launch)
      await launch.lands(`/${eligible}`)
    }
    await launch.close()
  }

  const billingOrgs = Array.from({ length: 39 }, (_, i) => ({ id: ids.make("OrgId"), name: `Dock ${i + 1}`, slug: `dock-${i + 1}` }))
  const fleet = "Schedule daily ferry runs"
  saveHomeDraft({ prompt: fleet, attachments: [] })
  const many = await mountLoopback("/start", { checkoutOrg: org, billingOrgs, stallFirstWatchError: true })
  await many.shows("Start in Tidewater Studio")
  assert.isBelow(many.srv.watchConnections().length, 6)
  await waitForUi(() => assert.lengthOf(many.srv.watchConnections().flat(), billingOrgs.length + 1))
  const changeMember = ({ id, name }: OrgLink, role?: Role) =>
    act(() => many.srv.publish(`org:${id}/identity/mara`, role ? { ...active, name, role } : {}))
  changeMember(billingOrgs[32])
  await many.shows("Could not check your organizations.")
  assert.notInclude(many.text(), "Start in browser")
  changeMember(billingOrgs[1], "Developer")
  await many.shows("Start in Dock 2")
  changeMember(billingOrgs[1], "Billing")
  await many.shows("Could not check your organizations.")
  changeMember(billingOrgs[32], "Billing")
  await many.shows("Start in Tidewater Studio")
  await many.shows(fleet)
  assert.isEmpty(many.srv.toolCalls)
  await clickButton("Start in browser")
  const fleetProject = await verifyLaunch(many, org, fleet)
  await many.shows("Booking deposits")
  publishCheckedReview(many.srv, org, fleetProject, "Booking deposits")
  await many.shows("Open design")
  act(() => navigate("/"))
  await many.shows("Open workspace")
  await waitForUi(() => assert.deepStrictEqual(many.srv.watchConnections(), []))
  await many.close()

  const early = Promise.withResolvers<void>()
  const late = Promise.withResolvers<void>()
  cleanups.push(() => {
    early.resolve()
    late.resolve()
  })
  const queuedPrompt = "Plan the ferry maintenance schedule"
  const queued = await mountLoopback("/", {
    checkoutOrg: org,
    failFirstSession: true,
    billingOrgs: Array.from({ length: 3 * mostSubscriptions }, (_, i) => ({ id: ids.make("OrgId"), name: `Port ${i}`, slug: `port-${i}` })),
    membershipReady: (subscriptions) => subscriptions.includes(`org:${org}/identity/mara`) ? late.promise : early.promise,
  })
  await queued.shows("We couldn’t check your sign-in.")
  setInput(document.querySelector<HTMLTextAreaElement>("#app-brief") ?? assert.fail("no home prompt"), queuedPrompt)
  const startQueued = async () => {
    await clickButton("Start")
    await waitForUi(() => assert.deepStrictEqual(queued.srv.watchConnections().map((group) => group.length), Array(3).fill(mostSubscriptions)))
  }
  await startQueued()
  await act(() => queued.runtime.runPromise(TestClock.adjust(11000)))
  await queued.shows("Could not check your organizations. Try again.")
  await waitForUi(() => assert.deepStrictEqual(queued.srv.watchConnections(), []))
  assert.isEmpty(queued.srv.toolCalls)
  assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#app-brief")?.value, queuedPrompt)
  await queued.shows("Open workspace")
  await startQueued()
  act(() => navigate("/examples"))
  await waitForUi(() => assert.deepStrictEqual(queued.srv.watchConnections(), []))
  assert.isEmpty(queued.srv.toolCalls)
  act(() => navigate("/"))
  await queued.shows("Open workspace")
  assert.strictEqual(document.querySelector<HTMLTextAreaElement>("#app-brief")?.value, queuedPrompt)
  await startQueued()
  await act(() => queued.runtime.runPromise(TestClock.adjust(6000)))
  early.resolve()
  await waitForUi(() => assert.deepStrictEqual(queued.srv.watchConnections(), [[`org:${org}/identity/mara`]]))
  await act(() => queued.runtime.runPromise(TestClock.adjust(6000)))
  assert.isEmpty(queued.srv.toolCalls)
  late.resolve()
  await verifyLaunch(queued, org, queuedPrompt)
  await queued.close()

  const payer = await mountLoopback("/", { checkoutOrg: org, role: "Billing" })
  await payer.shows("Open workspace")
  const payerPrompt = "Build a store for charts"
  setInput(document.querySelector<HTMLTextAreaElement>("#app-brief") ?? assert.fail("no home prompt"), payerPrompt)
  await clickButton("Start")
  await payer.lands("/start")
  await payer.shows(payerPrompt)
  const changeRole = (role: Role) => act(() => payer.srv.publish(`org:${org}/identity/mara`, { ...active, name: "Tidewater Studio", role }))
  changeRole("Developer")
  await payer.shows("Start in browser")
  await payer.shows(payerPrompt)
  changeRole("Billing")
  await payer.shows("Builder access needed")
  assert.notInclude(payer.text(), "Start in browser")
  clickLink("Create organization")
  await payer.shows("Name your organization")
  assert.strictEqual(document.querySelector<HTMLInputElement>("#org-name")?.value, "Mara's organization")
  await payer.shows(payerPrompt)
  act(() => navigate("/"))
  await openWorkspace(payer)
  await payer.lands(`/${org}`)
  assert.isEmpty(payer.srv.toolCalls.filter(({ tool }) => tool === "projects_create" || tool === "chat_startThread"))
  await payer.close()

  const pinned = await mountLoopback(`/start?org=${org}`, { checkoutOrg: org, anotherWorkspace: true, role: "Billing" })
  await pinned.shows("Builder access needed")
  assert.isEmpty(pinned.srv.toolCalls)
  await pinned.close()
  clearHomeDraft()

  const destination = `/start?org=${org}&step=project`
  const pinnedPrompt = "Build a ferry schedule"
  saveHomeDraft({ prompt: pinnedPrompt, attachments: [] })
  const header = await mountLoopback("/", { signedIn: false, checkoutOrg: org })
  await header.shows("Sign in")
  clickLink("Sign in")
  await header.shows(pinnedPrompt)
  setInput(document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("no email field"), "mara@tidewater.example")
  await clickButton("Email me a link")
  await header.shows("Check your email")
  assert.deepStrictEqual(header.srv.signInReturns, ["/signin?mode=in"])
  header.srv.setSignedIn(true)
  clickLink("Continue with my draft")
  await header.lands(`/${org}`)
  await waitForUi(() => assert.strictEqual(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]')?.value, pinnedPrompt))
  assert.isEmpty(header.srv.toolCalls.filter(({ tool }) => tool === "projects_create" || tool === "chat_startThread"))
  await header.close()
  clearHomeDraft()
  saveHomeDraft({ prompt: pinnedPrompt, attachments: [] })
  const returning = await mountLoopback(destination, { signedIn: false, checkoutOrg: org, anotherWorkspace: true })
  await returning.shows(pinnedPrompt)
  setInput(document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("no email field"), "mara@tidewater.example")
  await clickButton("Email me a link")
  await returning.shows("Check your email")
  assert.exists(document.querySelector(`main a[href="${destination}"]`))
  await clickButton("Back")
  await returning.throughProvider("Google")
  await returning.shows("Start your first project")
  assert.deepStrictEqual(returning.srv.signInReturns, [destination, destination])
  await returning.lands(destination)
  await clickButton("Start project")
  await verifyLaunch(returning, org, pinnedPrompt)
  await returning.close()

  const withAgent = `/start?org=${org}&agent=codex&step=project`
  for (const door of ["passkey", "Google", "email"]) {
    clearHomeDraft()
    saveHomeDraft({ prompt: pinnedPrompt, tier: "High", attachments: [] })
    const resumedStart = await mountLoopback(withAgent, { signedIn: false, checkoutOrg: org, anotherWorkspace: true })
    await resumedStart.shows(pinnedPrompt)
    clickLink("Sign in")
    const signInPath = `${withAgent}&mode=in`
    await resumedStart.lands(signInPath)
    await resumedStart.shows("Sign in with passkey")
    if (door === "email") {
      setInput(document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("no email field"), "mara@tidewater.example")
      await clickButton("Email me a link")
      await resumedStart.shows("Check your email")
      assert.exists(document.querySelector(`main a[href="${signInPath}"]`))
      resumedStart.srv.setSignedIn(true)
      clickLink("Continue with my draft")
    } else if (door === "Google") await resumedStart.throughProvider("Google")
    else await clickButton("Sign in with passkey")
    await resumedStart.shows("Start your first project")
    await resumedStart.shows("Tidewater Studio")
    await resumedStart.lands(signInPath)
    assert.deepStrictEqual(resumedStart.srv.signInReturns, door === "passkey" ? [] : [signInPath])
    assert.strictEqual(document.querySelector("textarea")?.value, pinnedPrompt)
    await clickButton("Connect your coding agent instead")
    await resumedStart.lands(`/start?org=${org}&agent=codex`)
    await resumedStart.shows("slop connect codex")
    assert.isEmpty(resumedStart.srv.toolCalls)
    await resumedStart.close()
  }
  clearHomeDraft()

  for (const [typed, goal] of [
    ["   ", ""],
    ["  Let members reply to a post. Keep visitors read-only.  ", "Let members reply to a post. Keep visitors read-only."],
    ["  Keep these roles:\n    editor\n    reader\n", "  Keep these roles:\n    editor\n    reader\n"],
  ] as const) {
    const imported = await mountLoopback("/tidewater", { checkoutOrg: org, signedIn: true, staff: false })
    await imported.shows("Harbor Booking")
    await clickButton("Import from GitHub")
    const github = await waitForUi(() => document.querySelector<HTMLInputElement>("#project-repo") ?? assert.fail("no repository field"))
    setInput(github, "feedforagents/feed.git")
    const change = document.querySelector<HTMLTextAreaElement>("#project-prompt") ?? assert.fail("no import request")
    setInput(change, typed)
    await clickButton(goal ? "Import and plan" : "Import project")
    const createImport = await waitForUi(() => imported.srv.toolCalls.find((call) => call.tool === "projects_create") ?? assert.fail("missing import"))
    const project = ids.parse("ProjectId", createImport.input.project) ?? assert.fail("invalid import id")
    const repo = "https://github.com/feedforagents/feed"
    await imported.lands(`/${org}/${project}/${goal ? "chat" : "build"}`)
    const { origin, name, importRepo, prompt } = createImport.input
    assert.deepStrictEqual([origin, name, importRepo, prompt], ["Imported", "feed", repo, undefined])
    const starts = imported.srv.toolCalls.filter((call) => call.tool === "chat_startThread")
    const thread = `thr_${project.slice(4)}`
    assert.deepStrictEqual(starts.map(({ input }) => [input.project, input.thread, input.mode, input.prompt, input.message]),
      goal ? [[project, thread, "plan", goal, goal]] : [])
    const watch = `project:${org}/${project}/projects/${project}`
    const state = { phase: "Provisioning", name: "feed", provisioned: 0, mirrored: false, running: 0, waiting: 0 }
    const meta = { kind: "project_meta", importRepo: repo }
    act(() => {
      imported.srv.publish(watch, state, [{ ...meta, importError: "Copy delayed.", retryAt: Date.UTC(2030, 1, 1, 12) }])
      imported.srv.publish(`thread:${org}/${project}/${thread}/chat/${thread}`, { threads: [{
        id: thread, title: "feed", mode: "plan", agents: goal ? 1 : 0, state: goal ? "working" : "unstarted",
        messages: goal ? [{ id: "first", from: "user", text: goal }] : [],
      }] })
    })
    await imported.shows("Importing feedforagents/feed")
    await imported.shows("Copy delayed. Next attempt")
    if (goal) await imported.shows(goal)
    assert.notInclude(imported.text(), "Drafting your plan")
    const copied = { ...meta, importRevision: { ref: "refs/heads/main", sha: "3".repeat(40) } }
    act(() => imported.srv.publish(watch, { ...state, provisioned: 1 }, [copied]))
    await imported.shows("Setting up · 1 of 4")
    assert.notInclude(imported.text(), "Copy delayed.")
    act(() => imported.srv.publish(watch, { ...state, provisioned: 3 }, [{ ...copied, retryAt: Date.UTC(2030, 1, 1, 12) }]))
    await imported.shows("Waiting for Slop to confirm build capacity. Next attempt")
    await imported.shows("Slop retries automatically.")
    assert.notInclude(imported.text(), "Drafting your plan")
    act(() => imported.srv.publish(watch, { ...state, phase: "Active", provisioned: 4 }, [copied]))
    await waitForUi(() => assert.notInclude(imported.text(), "Waiting for Slop"))
    await imported.shows(goal ? "Drafting your plan" : "Checking imported revision")
    assert.notInclude(imported.text(), goal ? "Import verified" : "Drafting your plan")
    if (goal) {
      const sourceCheck = `project:${org}/${project}/checks/refs/heads/main:${copied.importRevision.sha}:latest`
      const detail = { kind: "checks_detail", sha: copied.importRevision.sha, runKey: `refs/heads/main:${copied.importRevision.sha}`,
        stages: [{ name: "Types", status: "fail", log: "An existing type error needs attention." }] }
      act(() => {
        imported.srv.publish(sourceCheck, { trigger: "Merge", position: 5, result: "Failed" }, [detail])
        navigate(`/${org}/${project}/build`)
      })
      await imported.shows("Original version failed checks")
      await imported.shows("An existing type error needs attention.")
      assert.notInclude(imported.text(), "Build needs attention")
      act(() => imported.srv.publish(sourceCheck, { trigger: "Merge", position: 5, result: "Failed" }, [{ ...detail, sha: "4".repeat(40) }]))
      await imported.shows("Waiting for the original checks")
      assert.notInclude(imported.text(), "An existing type error needs attention.")
      assert.notInclude(imported.text(), "Review release")
    }
    const ref = "refs/heads/master"
    const { sha } = copied.importRevision
    const story = {
      story: "Publish an article", body: "Readers see only published articles.",
      rules: [{ id: "visible", title: "Drafts are hidden", hash: "1".repeat(64), state: "failing" }],
    }
    const importedHead = `project:${org}/${project}/checks/${ref}:${sha}:latest`
    const pushed = { trigger: "Push", position: 2, result: "Failed" }
    const report = {
      kind: "checks_detail", sha, runKey: `${ref}:${sha}`,
      stages: checkStages.map((name, i) => ({ name, status: i === 2 ? "fail" : i > 2 ? "wait" : "ok" })),
      rules: ["web", "mobile"].map(client => ({ ...story, file: `spec/${client}/index.md` })),
    }
    act(() => {
      imported.srv.publish(watch, { ...state, phase: "Active", provisioned: 4 }, [{ ...copied, importRevision: { ref, sha } }])
      imported.srv.publish(importedHead, pushed, [report])
      navigate(`/${org}/${project}/build`)
    })
    await imported.shows("Rules in this import")
    await imported.shows("Publish an article · spec/web/index.md")
    await imported.shows("Publish an article · spec/mobile/index.md")
    assert.notInclude(imported.text(), "Rules in this thread")
    act(() => imported.srv.publish(importedHead, pushed, [{ ...report, runKey: `refs/heads/other:${sha}` }]))
    await waitForUi(() => assert.notInclude(imported.text(), "Rules in this import"))
    await imported.close()
  }

  const failing = await mountLoopback("/tidewater", { checkoutOrg: org, signedIn: true, staff: false, failCreateProject: "Project name is required by control" })
  await failing.shows("Harbor Booking")
  await clickButton("Start with a name")
  const dialogName = await waitForUi(() => document.querySelector<HTMLInputElement>("#project-name") ?? assert.fail("no dialog project name"))
  setInput(dialogName, "Todo App")
  act(() => failing.srv.publish(`org:${org}/billing/`, { spent: 4200, cap: 4200, balance: 4200, buildsPaused: true }))
  await failing.shows("Paused at the spend cap")
  const create = [...document.querySelectorAll("button")].find((button) => button.textContent === "Create project") ?? assert.fail("no create button")
  assert.isTrue(create.disabled)
  assert.isFalse(failing.srv.toolCalls.some((call) => call.tool === "projects_create"))
  act(() => failing.srv.publish(`org:${org}/billing/`, { spent: 4200, cap: 20000, balance: 4200, buildsPaused: false }))
  await waitForUi(() => assert.isFalse(create.disabled))
  assert.strictEqual(dialogName.value, "Todo App")
  await clickButton("Create project")
  await failing.shows("Project name is required by control")
  assert.notInclude(failing.text(), "Check your limits and try again.")
  await failing.close()

  const authed = await mountLoopback("/tidewater", { checkoutOrg: org, signedIn: true, staff: false })
  await authed.shows("Harbor Booking")
  const directory = 'nav[aria-label="Projects"]'
  assert.strictEqual(document.querySelector(`${directory} [aria-current="page"]`)?.textContent, "Projects")
  assert.isNull(document.querySelector(`${directory} [aria-label="New project"]`))
  const promptInput = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no project prompt")
  act(() => authed.srv.publish(`org:${org}/billing/`, { spent: 4200, cap: 4200, balance: 4200, buildsPaused: true }))
  await authed.shows("Paused at the spend cap")
  assert.isFalse(promptInput.disabled)
  const start = promptInput.form?.querySelector<HTMLButtonElement>('button[type="submit"]') ?? assert.fail("no Start")
  assert.isTrue(start.disabled)
  setInput(promptInput, "Kayak Rental")
  act(() => {
    promptInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }))
    promptInput.form?.requestSubmit()
  })
  assert.isFalse(authed.srv.toolCalls.some((call) => call.tool === "projects_create"))
  act(() => authed.srv.publish(`org:${org}/billing/`, { spent: 4200, cap: 20000, balance: 4200, buildsPaused: false }))
  await waitForUi(() => assert.isFalse(start.disabled))
  assert.strictEqual(promptInput.value, "Kayak Rental")
  assert.isFalse(authed.srv.toolCalls.some((call) => call.tool === "projects_create"))
  await clickButton("Start")
  await waitForUi(() => assert.isTrue(authed.srv.toolCalls.some((c) => c.tool === "projects_create")))
  const kayakId = String(authed.srv.toolCalls.find((c) => c.tool === "projects_create")?.input.project)
  assert.isDefined(ids.parse("ProjectId", kayakId))

  await authed.lands(`/${org}/${kayakId}/chat`)
  await authed.shows("Booking deposits")
  assert.strictEqual(document.querySelector(`${directory} a[href="/${org}"]`)?.textContent, "Projects")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent?.startsWith("Merge")))
  assert.isFalse(authed.srv.toolCalls.some((c) => c.tool === "chat_mergeReady"))

  act(() => navigate("/staff/organizations"))
  await authed.shows("Not found")
  await authed.close()
}, journeyTimeout)

it(`Journey 3 — Start local, continue in the cloud: live SSE sleep update, Running and Bell drawers, handoff to cloud box, follow-up reply and close without merging (spec/handoff/index.md, "Story: Start on my computer, continue in the browser"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/chat/index.md, "Story: Talk to one chat per project")`, async () => {
  const page = await mountLoopback("/tidewater/harbor/chat/t1")
  await page.shows("Deposit refund flow")

  const currentChat = page.srv.scenes["thread:tidewater/harbor/t1/chat/"] as {
    readonly autoMerge: boolean
    readonly goal: unknown
    readonly threads: ReadonlyArray<Record<string, unknown>>
  }
  act(() => {
    page.srv.publish("thread:tidewater/harbor/t1/chat/", {
      ...currentChat,
      threads: currentChat.threads.map((t) => (t.id === "t1" ? { ...t, asleepDevice: "MacBook Air" } : t)),
    })
  })
  await page.shows("MacBook Air went to sleep")

  const runningBtn = await waitForUi(() => document.querySelector<HTMLButtonElement>('button[aria-label="2 running"]') ?? assert.fail("no running button"))
  act(() => runningBtn.click())
  await waitForUi(() => assert.include(document.querySelector('[role="dialog"]')?.textContent ?? "", "Berth calendar"))
  assert.isNotNull(document.querySelector('[role="dialog"] a[href="/tidewater/harbor/chat/t2"]'))
  assert.isNull(document.querySelector('[role="dialog"] a[href$="/settings/machines"]'))
  const closeDialog = document.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label="Close"]') ?? assert.fail("no drawer close button")
  act(() => closeDialog.click())

  await clickButton("Continue in the cloud")
  await waitForUi(() => assert.deepStrictEqual(page.srv.toolCalls.find((c) => c.tool === "handoff_handOff")?.input,
    { org: "tidewater", project: "harbor", thread: "t1", target: "Cloud" }))
  await page.shows("Continuing in the cloud")

  act(() => {
    page.srv.publish("thread:tidewater/harbor/t1/chat/", {
      ...currentChat,
      threads: currentChat.threads.map((t) => (t.id === "t1" ? { ...t, where: "Cloud box", asleepDevice: undefined } : t)),
    })
  })
  await waitForUi(() => assert.notInclude(document.body.textContent ?? "", "MacBook Air went to sleep"))
  act(() => runningBtn.click())
  await waitForUi(() => assert.include(document.querySelector('[role="dialog"]')?.textContent ?? "", "Cloud box"))
  const closeRunning = document.querySelector<HTMLButtonElement>('[role="dialog"] button[aria-label="Close"]') ?? assert.fail("no drawer close button")
  act(() => closeRunning.click())

  act(() => {
    page.srv.publish("thread:tidewater/harbor/t1/chat/", {
      ...currentChat,
      threads: currentChat.threads.map((t) => (t.id === "t1" ? { ...t, asleepDevice: "MacBook Air" } : t)),
    })
  })
  await page.shows("MacBook Air went to sleep")
  await clickButton("Continue in the cloud")
  await page.shows("Cloud handoff queued")

  const composer = document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no composer")
  const followUp = "Show the berth length too"
  setInput(composer, followUp)
  const beforeRetry = page.srv.toolCalls.length
  const composing = new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, isComposing: true, bubbles: true, cancelable: true })
  act(() => { composer.dispatchEvent(composing) })
  assert.isFalse(composing.defaultPrevented)
  const channel = "thread:tidewater/harbor/t1/chat/"
  act(() => page.srv.publish(channel, null))
  await page.shows("Retry chat")
  assert.isNull(document.querySelector('textarea[aria-label="Message coordinator"]'))
  delete page.srv.scenes[channel]
  await clickButton("Retry chat")
  await page.shows("This chat is unavailable.")
  assert.isNull(document.querySelector('textarea[aria-label="Message coordinator"]'))
  assert.strictEqual(page.srv.toolCalls.length, beforeRetry)
  const messages = [
    { id: "m1", from: "user", text: "Add 24-hour refund grace period", tier: "Normal" },
    { id: "m2", from: "agent", text: "Updated deposit policy and tests." },
    { id: "m3", from: "user", text: followUp, tier: "Normal", clientId: ids.make("IdemKey") },
    { id: "m4", from: "user", text: "Check the refund deadline", tier: "High" },
  ]
  const updateChat = (turns: ReadonlyArray<unknown>) => act(() => page.srv.publish(channel, {
    ...currentChat,
    threads: currentChat.threads.map((t) => t.id === "t1" ? { ...t, messages: turns } : t),
  }))
  updateChat(messages)
  await clickButton("Retry chat")
  await page.shows("Check the refund deadline")
  assert.strictEqual(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]')?.value, followUp)
  assert.strictEqual(page.srv.toolCalls.length, beforeRetry)
  const history = () => document.querySelector('[aria-label="Conversation history"]')?.textContent ?? ""
  const labels = () => history().match(/Normal · GPT-6\.2 Sol|High · GPT-6\.3 Astra/g)
  assert.deepStrictEqual(labels(), ["Normal · GPT-6.2 Sol", "High · GPT-6.3 Astra"])
  await clickButton("Send")
  await waitForUi(() => assert.isTrue(page.srv.toolCalls.some((c) => c.tool === "chat_steer")))
  const bothRequests = () => assert.lengthOf(history().split(followUp), 3)
  await waitForUi(bothRequests)
  assert.deepStrictEqual(labels(), ["Normal · GPT-6.2 Sol", "High · GPT-6.3 Astra"])
  assert.deepStrictEqual(page.srv.toolCalls.slice(beforeRetry).map(({ tool, input }) => [tool, input.thread, input.message, input.tier]),
    [["chat_steer", "t1", followUp, "High"]])
  const clientId = ids.parse("IdemKey", page.srv.toolCalls[beforeRetry]?.input.clientId) ?? assert.fail("No request ID")
  updateChat([...messages, { id: "m5", from: "user", text: followUp, tier: "High", clientId },
    { id: "m6", from: "agent", text: "Added berth dimensions." }])
  await page.shows("Added berth dimensions.")
  bothRequests()
  act(() => page.srv.publish(channel, {
    ...currentChat,
    threads: currentChat.threads.map((t) => t.id === "t1" ? { ...t, starterLeft: true, conflict: true, asleepDevice: "MacBook Air" } : t),
  }))
  await page.shows("The original builder no longer has access to this thread.")
  await page.shows("Continue on my account")
  assert.notInclude(page.text(), "Continue in the cloud")
  assert.notInclude(page.text(), "Rebase")
  assert.isNull(document.querySelector('textarea[aria-label="Message coordinator"]'))
  await clickButton("New thread")
  await waitForUi(() => assert.strictEqual(document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]')?.value, ""))
  assert.strictEqual(page.srv.toolCalls.length, beforeRetry + 1)

  const waiting = { ...currentChat.threads[0], state: "waiting", need: "Question", messages: [{ id: "q1", from: "agent", text: "Which berth?" }] }
  act(() => page.srv.publish(channel, { threads: [waiting] }))
  act(() => navigate("/tidewater/harbor/chat/t1"))
  await page.shows("Which berth?")
  const draft = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message coordinator"]') ?? assert.fail("no composer")
  const closeThread = async () => {
    const menu = document.querySelector<HTMLButtonElement>('button[aria-label^="Deposit refund flow,"]') ?? assert.fail("no thread menu")
    act(() => menu.click())
    await clickButton("Close without merging")
    await page.shows("Close “Deposit refund flow” without merging?")
    assert.isNotNull(document.querySelector('[role="dialog"] button[data-quint="discard"]'))
  }
  setInput(draft(), "Use berth 6")
  await closeThread()
  await clickButton("Cancel")
  assert.strictEqual(draft().value, "Use berth 6")
  assert.strictEqual(page.srv.toolCalls.length, beforeRetry + 1)
  await closeThread()
  await clickButton("Close thread")
  await page.shows("Changes are still saving.")
  assert.strictEqual(draft().value, "Use berth 6")
  await closeThread()
  await clickButton("Close thread")
  await page.shows("Closed without merging")
  assert.strictEqual(draft().value, "")
  const close = ["chat_discard", { org: "tidewater", project: "harbor", thread: "t1" }]
  assert.deepStrictEqual(page.srv.toolCalls.slice(beforeRetry + 1).map(({ tool, input }) => [tool, input]), [close, close])
  setInput(draft(), "Discard this old draft")
  const done = { ...waiting, state: "done", need: undefined, merged: false, starterLeft: true }
  act(() => page.srv.publish(channel, { threads: [done] }))
  await page.shows("Start new thread")
  assert.notInclude(page.text(), "Continue on my account")
  assert.strictEqual(draft().value, "")
  setInput(draft(), "Keep this new draft")
  act(() => page.srv.publish(channel, { threads: [done] }))
  assert.strictEqual(draft().value, "Keep this new draft")
  act(() => page.srv.publish(channel, { threads: [{ ...done, title: "Closed berth review", starterLeft: false, conflict: true }] }))
  await page.shows("Closed berth review")
  assert.notInclude(page.text(), "merge conflict with main")
  assert.notInclude(page.text(), "Rebase")
  assert.strictEqual(draft().value, "Keep this new draft")
  assert.include(history(), "Which berth?")
  await page.close()
}, journeyTimeout)

it(`Journey 4 — Client review: share link, client opens bare /r/:link, posts pinned comment, builder sends to agent, v3 publishes, client approves (spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client")`, async () => {
  const client = await mountLoopback(`/r/${sharedLink}`, { signedIn: false, interruptReview: true })
  await client.shows("Could not load the review.")
  await clickButton("Try again")
  await client.shows("Harbor Booking")
  const nameField = document.querySelector<HTMLInputElement>("#review-name") ?? assert.fail("no review name")
  setInput(nameField, "Ines Ortega")
  const emailField = document.querySelector<HTMLInputElement>("#review-email") ?? assert.fail("no review email")
  setInput(emailField, "ines@portofastoria.example")
  await clickButton("Continue")
  await waitForUi(() => assert.isTrue(client.srv.toolCalls.some((c) => c.tool === "review_joinReview")))

  const commentBox = await waitForUi(() => document.querySelector<HTMLTextAreaElement>("#review-comment") ?? assert.fail("no comment box"))
  setInput(commentBox, "Show tide times beside arrivals")
  await clickButton("Stop emailing me")
  await client.shows("Version emails stopped")
  assert.deepEqual(client.srv.reviewState.me, { name: "Ines Ortega", subscribed: false })
  assert.deepEqual(client.srv.toolCalls.find((c) => c.tool === "review_stopEmail")?.input, { link: sharedLink })
  await clickButton("Email me new versions")
  const email = "ines+review@portofastoria.example"
  setInput(document.querySelector<HTMLInputElement>("#review-email") ?? assert.fail("no new email field"), email)
  await clickButton("Save email")
  await client.shows("Version emails enabled")
  assert.deepEqual(client.srv.toolCalls.find((c) => c.tool === "review_addEmail")?.input, { link: sharedLink, email })
  assert.notInclude(client.text(), email)
  assert.strictEqual(commentBox.value, "Show tide times beside arrivals")
  const post = commentBox.form?.querySelector<HTMLButtonElement>('button[data-quint="comment"]') ?? assert.fail("no Post action")
  assert.strictEqual(post.dataset.story, 'spec/review/index.md, "Story: Comment and approve as a client"')
  assert.strictEqual(post.textContent?.trim(), "Post")
  await clickButton("Post")
  await waitForUi(() => assert.isTrue(client.srv.toolCalls.some((c) => c.tool === "review_comment")))
  await client.shows("Comment 2 posted")
  setInput(commentBox, "Include the port time zone")
  await clickButton("Pin on preview")
  const picker = () => document.querySelector<HTMLButtonElement>('button[aria-label="Place a comment pin on the preview"]') ?? assert.fail("no pin placement")
  assert.strictEqual(document.activeElement, picker())
  act(() => { picker().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape" })) })
  assert.strictEqual(document.activeElement, commentBox)
  assert.strictEqual(commentBox.value, "Include the port time zone")
  assert.lengthOf(client.srv.toolCalls.filter((c) => c.tool === "review_comment"), 1)
  await clickButton("Pin on preview")
  act(() => picker().click())
  assert.strictEqual(document.activeElement, commentBox)
  assert.strictEqual(commentBox.value, "Include the port time zone")
  await clickButton("Post")
  await client.shows("Comment 3 posted")
  const comments = client.srv.reviewState.comments
  assert.deepEqual(comments.slice(1).map(({ x, y }) => [x, y]), [[50, 50], [50, 50]])
  const choose = (n: number) => {
    const choices = document.querySelectorAll<HTMLButtonElement>('[aria-label="Comment threads"] button')
    const entry = [...choices].find((button) => button.textContent?.startsWith(`${n}. `)) ?? assert.fail(`missing thread ${n}`)
    act(() => entry.click())
  }
  const reply = (n: number) => document.querySelector<HTMLInputElement>(`input[aria-label="Reply to comment ${n}"]`) ?? assert.fail(`no reply for ${n}`)
  const tide = "Use the time at the arrivals dock"
  const zone = "Use the local abbreviation"
  choose(2)
  setInput(reply(2), tide)
  choose(3)
  assert.strictEqual(reply(3).value, "")
  setInput(reply(3), zone)
  choose(2)
  assert.strictEqual(reply(2).value, tide)
  const accepted = Promise.withResolvers<200>()
  client.srv.replyResponses.push(Promise.resolve("disconnect" as const), accepted.promise)
  await clickButton("Reply")
  await client.shows("We couldn’t confirm delivery")
  await client.shows("Try sending it again")
  assert.isNull(document.querySelector('[role="alert"] a'))
  assert.strictEqual(reply(2).value, tide)
  assert.deepEqual(comments[1]?.replies, [])
  const nextVersion = { n: 3, minutesAgo: 0, url: `https://tenant.slop.tech/_slop/review/${"c".repeat(64)}/${"3".repeat(40)}/` }
  client.srv.reviewState.versions.unshift(nextVersion)
  await clickButton("Stop emailing me")
  await client.shows("Version emails stopped")
  assert.strictEqual(document.querySelector<HTMLSelectElement>('select[aria-label="Version"]')?.value, "3")
  assert.strictEqual(reply(2).value, tide)
  try {
    await clickButton("Reply")
    await waitForUi(() => assert.lengthOf(client.srv.toolCalls.filter((c) => c.tool === "review_reply"), 2))
    choose(3)
  } finally {
    accepted.resolve(200)
  }
  await client.shows("Reply posted")
  assert.strictEqual(reply(3).value, zone)
  assert.deepEqual(comments[2]?.replies, [])
  choose(2)
  await client.shows(tide)
  assert.strictEqual(reply(2).value, "")
  assert.deepEqual(comments[1]?.replies, [{ n: 1, by: "Ines Ortega", text: tide }])
  setInput(reply(2), tide)
  client.srv.replyResponses.push(Promise.resolve("unconfirmed" as const))
  await clickButton("Reply")
  await client.shows("We couldn’t confirm delivery")
  assert.strictEqual(reply(2).value, tide)
  assert.lengthOf(comments[1]?.replies ?? [], 1)
  setInput(reply(2), "Try a different label")
  client.srv.replyResponses.push(Promise.resolve(409 as const))
  await clickButton("Reply")
  await client.shows("That did not go through")
  assert.strictEqual(reply(2).value, "Try a different label")
  setInput(reply(2), tide)
  await clickButton("Reply")
  await waitForUi(() => assert.strictEqual(reply(2).value, ""))
  assert.deepEqual(comments[1]?.replies.map((r) => [r.n, r.text]), [[1, tide], [2, tide]])
  const attempts = client.srv.toolCalls.filter((call) => call.tool === "review_reply").map((call) => call.idem)
  assert.lengthOf(attempts, 5)
  assert.isString(attempts[0])
  assert.strictEqual(attempts[0], attempts[1])
  assert.notStrictEqual(attempts[1], attempts[2])
  assert.notStrictEqual(attempts[2], attempts[3])
  assert.strictEqual(attempts[2], attempts[4])
  choose(3)
  client.srv.replyResponses.push(Promise.resolve(409 as const))
  await clickButton("Reply")
  await client.shows("That did not go through")
  await client.shows("Check the current review in a new tab")
  assert.notInclude(client.text(), "Try sending it again")
  assert.strictEqual(reply(3).value, zone)
  assert.deepEqual(comments[2]?.replies, [])
  const checkReview = document.querySelector<HTMLAnchorElement>('[role="alert"] a') ?? assert.fail("no review recovery link")
  assert.strictEqual(checkReview.getAttribute("href"), `/r/${sharedLink}`)
  assert.strictEqual(checkReview.target, "_blank")
  await client.close()

  const org = ids.make("OrgId")
  const project = `/${org}/${reviewedProject}`
  const builder = await mountLoopback(`${project}/design`, { checkoutOrg: org, sharedComments: comments })
  await builder.shows(`${globalThis.location.origin}/r/${sharedLink}`)
  const pin = document.querySelector<HTMLButtonElement>('button[aria-label="Comment 1"]') ?? assert.fail("no pin 1")
  act(() => pin.click())
  choose(2)
  await builder.shows(tide)
  const thread = ids.make("ThreadId")
  const reviewStory = 'spec/review/index.md, "Story: Comment and approve as a client"'
  assert.strictEqual(document.querySelector('button[data-quint="sendToAgent"]')?.getAttribute("data-story"), reviewStory)
  const sends = () => builder.srv.toolCalls.filter((call) => call.tool === "review_sendToAgent")
  builder.srv.delegationResponses.push(Promise.resolve("disconnect" as const), Promise.resolve({ thread: ids.make("ThreadId") }),
    Promise.resolve({ thread: "../settings", state: { version: 2 } }),
    Promise.resolve({ thread, state: { version: 2 } }))
  await clickButton("Send to agent")
  await builder.shows("Could not start a thread")
  act(() => navigate(`/${org}`))
  await builder.shows("Domain project")
  act(() => navigate(`${project}/design`))
  await builder.shows(`${globalThis.location.origin}/r/${sharedLink}`)
  choose(2)
  await clickButton("Send to agent")
  await builder.shows("Thread not confirmed")
  await clickButton("Send to agent")
  await builder.shows("Thread not confirmed")
  assert.strictEqual(builder.here(), `${project}/design`)
  assert.notInclude(builder.text(), "Comment 2 sent to an agent")
  await clickButton("Send to agent")
  await waitForUi(() => assert.isTrue(builder.srv.toolCalls.some((c) => c.tool === "review_sendToAgent")))
  assert.deepEqual(sends()[0]?.input, {
    org, project: reviewedProject, comment: 2, expected: { version: 2, sha: "2".repeat(40), threadId: "t1" },
  })
  await builder.lands(`${project}/chat/${thread}`)
  assert.lengthOf(sends(), 4)
  assert.isString(sends()[0]?.idem)
  assert.strictEqual(new Set(sends().map((call) => call.idem)).size, 1)
  act(() => navigate(`${project}/design`))
  await builder.shows(`${globalThis.location.origin}/r/${sharedLink}`)
  choose(2)
  await builder.shows("Open thread")
  assert.notInclude(builder.text(), "Send to agent")
  assert.notInclude(builder.text(), "No change needed")
  const open = document.querySelector(`a[href="${project}/chat/${thread}"]`) ?? assert.fail("no link to the sent comment")
  assert.strictEqual(open.getAttribute("data-story"), reviewStory)
  clickLink("Open thread")
  await builder.lands(`${project}/chat/${thread}`)
  assert.lengthOf(sends(), 4)
  assert.strictEqual(builder.srv.reviewState.comments[1]?.state, "sent")

  act(() => navigate(`${project}/design`))
  await builder.shows(`${globalThis.location.origin}/r/${sharedLink}`)
  choose(1)
  const delayed = Promise.withResolvers<{ thread: string; state: { version: number } }>()
  builder.srv.delegationResponses.push(delayed.promise)
  try {
    await clickButton("Send to agent")
    await waitForUi(() => assert.lengthOf(sends(), 5))
    assert.notStrictEqual(sends()[4]?.idem, sends()[0]?.idem)
    act(() => navigate(`/${org}`))
    await builder.shows("Domain project")
  } finally {
    delayed.resolve({ thread: ids.make("ThreadId"), state: { version: 2 } })
  }
  await waitForUi(() => assert.strictEqual(builder.srv.reviewState.comments[0]?.state, "sent"))
  assert.strictEqual(builder.here(), `/${org}`)
  assert.notInclude(builder.text(), "Comment 1 sent to an agent")

  act(() => navigate(`${project}/design`))
  await builder.shows(`${globalThis.location.origin}/r/${sharedLink}`)
  choose(3)
  const rebound = Promise.withResolvers<{ thread: string; state: { version: number } }>()
  builder.srv.delegationResponses.push(rebound.promise)
  try {
    await clickButton("Send to agent")
    await waitForUi(() => assert.lengthOf(sends(), 6))
    act(() => builder.srv.rebindReview("t2"))
    await builder.shows("The shared preview is unavailable")
  } finally {
    rebound.resolve({ thread: ids.make("ThreadId"), state: { version: 2 } })
  }
  await waitForUi(() => assert.isFalse(document.querySelector<HTMLButtonElement>("#design-share")?.disabled))
  assert.strictEqual(builder.here(), `${project}/design`)
  assert.notInclude(builder.text(), "Comment 3 sent to an agent")

  builder.srv.reviewState.versions.unshift(nextVersion)
  builder.srv.reviewState.since = { versions: [3], fixed: [1] }

  act(() => navigate(`/r/${sharedLink}`))
  await builder.shows("What changed since your last visit: v3 · fixed comment 1")
  const clientName = document.querySelector<HTMLInputElement>("#review-name") ?? assert.fail("no review name on revisit")
  setInput(clientName, "Ines Ortega")
  await clickButton("Continue")
  await builder.shows("Looks good")
  choose(2)
  await builder.shows(tide)
  assert.notInclude(builder.text(), "Open thread")
  assert.notInclude(builder.text(), "Send to agent")
  assert.notInclude(document.body.innerHTML, thread)
  await clickButton("Looks good")
  await waitForUi(() => assert.isTrue(builder.srv.toolCalls.some((c) => c.tool === "review_approve")))
  await builder.shows("You approved v3")
  await clickButton("Email me new versions")
  setInput(document.querySelector<HTMLInputElement>("#review-email") ?? assert.fail("no email field after approval"), email)
  await clickButton("Save email")
  await builder.shows("Version emails enabled")
  await builder.shows("You approved v3")
  builder.srv.setSignedIn(false)
  act(() => navigate(`/r/${"b".repeat(64)}`))
  await builder.shows("This link has ended")
  const opened = builder.srv.toolCalls.length
  const token = "d".repeat(64)
  const stop = "/r/stop/email"
  act(() => navigate(`${stop}#${token}`))
  await builder.lands(stop)
  await builder.shows("Stop version emails?")
  assert.notInclude(document.body.innerHTML, token)
  assert.notInclude(builder.text(), "Harbor Booking")
  assert.notInclude(builder.text(), "Ines Ortega")
  assert.isNull(document.querySelector("iframe"))
  assert.deepEqual(builder.srv.decisions, [])
  assert.isTrue(builder.srv.reviewState.me?.subscribed)
  builder.srv.stopEmailResponses.push({ status: 503, stopped: true }, { status: 200, stopped: false }, { status: 200, stopped: true })
  for (const count of [1, 2]) {
    await clickButton("Stop emailing me")
    await waitForUi(() => assert.lengthOf(builder.srv.decisions, count))
    await builder.shows("Could not confirm the change")
    assert.isTrue(builder.srv.reviewState.me?.subscribed)
    assert.notInclude(builder.text(), "Version emails stopped")
  }
  await clickButton("Stop emailing me")
  await builder.shows("Version emails stopped")
  assert.deepEqual(builder.srv.reviewState.me, { name: "Ines Ortega", subscribed: false, verdict: "approved" })
  assert.deepEqual(builder.srv.decisions, Array(3).fill({ path: "/api/v1/review/stop-email", body: { token } }))
  act(() => navigate(`${stop}#${"e".repeat(64)}`))
  await builder.shows("Stop version emails?")
  assert.notInclude(builder.text(), "Version emails stopped")
  act(() => navigate(`${stop}#review/other`))
  await builder.shows("This email link is incomplete")
  assert.isNull(document.querySelector("button"))
  assert.lengthOf(builder.srv.toolCalls, opened)
  await builder.close()

  const billing = await mountLoopback(`${project}/design`, { checkoutOrg: org, role: "Billing", sharedComments: comments })
  await billing.shows("Billing members manage payments")
  assert.notInclude(billing.text(), "Open thread")
  assert.notInclude(billing.text(), tide)
  assert.isFalse(billing.srv.toolCalls.some(({ tool }) => tool.startsWith("review_")))
  await billing.close()
}, journeyTimeout)

it(`Journey 5 — Manage authorized agents across tabs and see setup steps for each vendor (spec/handoff/index.md, "Story: Connect the agent I already use")`, async () => {
  const page = await mountLoopback("/tidewater/agents")
  await page.shows("terminal-1")
  await clickButton("Disconnect")
  await clickButton("Cancel")
  assert.deepStrictEqual(page.srv.decisions, [])
  await clickButton("Disconnect")
  await clickButton("Confirm disconnect")
  await page.shows("No authorized agents")
  assert.deepStrictEqual(page.srv.decisions, [{ path: "/auth/agent-connections/disconnect", body: { id: "grant-1" } }])
  page.srv.connections.push({ id: "grant-2", name: "Slop CLI", clientId: "terminal-2", scopes: ["mcp", "offline_access"], createdAt: new Date().toISOString() })
  act(() => { window.dispatchEvent(new Event("pageshow")) })
  await page.shows("terminal-2")
  assert.notInclude(page.text(), "terminal-1")
  assert.include(page.text(), "offline_access")
  page.srv.connections.push({ id: "grant-3", name: "Slop CLI", clientId: "terminal-1", scopes: ["mcp"], createdAt: new Date().toISOString() })
  act(() => { window.dispatchEvent(new Event("focus")) })
  await page.shows("terminal-1")
  assert.notInclude(page.text(), "Authorization removed")
  assert.include(page.text(), "This agent still has access")

  await clickButton("Connect agent")
  const dialog = await waitForUi(() => document.querySelector('[role="dialog"]') ?? assert.fail("missing agent setup"))
  for (const [name, vendor] of [["Grok Build", "grok"], ["Codex", "codex"], ["Claude", "claude"], ["Antigravity", "antigravity"], ["Muse", "muse"]] as const) {
    const option = dialog.querySelector<HTMLButtonElement>(`[role="radio"][aria-label="${name}"]`) ?? assert.fail("Missing vendor")
    act(() => option.click())
    assert.strictEqual(dialog.querySelector("a")?.getAttribute("href"), `/connect?agent=${vendor}`)
  }
  await page.close()

  const billingRole = await mountLoopback("/tidewater/agents", { role: "Billing" })
  await billingRole.shows("Agents are for Owners, Admins and Developers.")
  await billingRole.close()
}, journeyTimeout)

const shipDestination = () => document.querySelector<HTMLSelectElement>("#ship-target") ?? assert.fail("Missing destination")

it(`Journey 6 — Ship to the stores: iOS/Android/macOS/Windows/Linux/PWA targets, checklists, TestFlight, hosted device session idle timer, and desktop release (spec/builds/index.md, "Story: Build for every screen"; spec/builds/index.md, "Story: Reach the store"; spec/builds/index.md, "Story: Try it on a device I don't own")`, async () => {
  const buildResponse = Promise.withResolvers<void>()
  const stopResponse = Promise.withResolvers<void>()
  const page = await mountLoopback("/tidewater/harbor/ship/ios", {
    toolDelays: new Map([["builds_startBuild", buildResponse.promise], ["builds_endRun", stopResponse.promise]]),
    stepUpTools: new Set(["builds_submitForReview", "builds_publishDownload"]), interruptFirstBuild: true,
  })
  const approve = async (tool: string) => {
    const request = await waitForUi(() => page.srv.toolCalls.filter((row) => row.tool === tool).at(-1) ?? assert.fail("Missing package approval"))
    assert.isUndefined(request.ask)
    await clickButton("Approve with passkey")
    const approved = await waitForUi(() => page.srv.toolCalls.find((row) => row.tool === tool && row.idem === request.idem && row.ask) ?? assert.fail("Missing approved package"))
    assert.deepStrictEqual(approved, { ...request, ask: approved.ask })
    assert.deepStrictEqual(page.stepUps, [])
  }
  await page.shows("Reused from your organization")
  assert.strictEqual(shipDestination().value, "ios")
  await page.shows("Demo account missing (Guideline 2.1)")
  await page.shows("Idle 8m of 10m")
  await page.shows("Watch saved recording")
  assert.notInclude(page.text(), "Watch latest recording")
  assert.isNotNull(document.querySelector('a[href="https://devices.slop.example/preview/ios"]'))
  assert.isNotNull(document.querySelector('a[href="https://r2.slop.example/rec-1.mp4"]'))
  const project = { org: "tidewater", project: "harbor" }
  const stops = () => page.srv.toolCalls.filter((c) => c.tool === "builds_endRun").map((c) => c.input)
  const launches = () => page.srv.toolCalls.filter((c) => c.tool === "builds_openDevice").map((c) => c.input)
  act(() => navigate("/tidewater/harbor/ship"))
  await page.shows("Manage hosting and devices")
  assert.isNotNull(document.querySelector("main:not([inert]) #view[inert]"))
  assert.isNull(document.querySelector("#ship-target"))
  assert.equal(document.querySelector("main h1")?.textContent, "Publish")
  const manage = document.querySelector('a[href="/tidewater/harbor/ship/web"]') ?? assert.fail("Missing device management")
  assert.isNotNull(manage.closest("main"))
  assert.isNull(manage.closest("[inert]"))
  clickLink("Manage hosting and devices")
  await page.lands("/tidewater/harbor/ship/web")
  await waitForUi(() => assert.strictEqual(shipDestination().value, "web"))
  const stop = () => [...document.querySelectorAll("button")].find((button) => button.textContent === "Stop") ?? assert.fail("Missing device stop")
  try {
    setSelect(shipDestination(), "android")
    await clickButton("Build")
    await waitForUi(() => assert.isTrue(page.srv.toolCalls.some((call) => call.tool === "builds_startBuild" && call.input.key === "android")))
    setSelect(shipDestination(), "ios")
    await page.shows("Idle 8m of 10m")
    assert.deepStrictEqual(launches(), [])
    assert.isNull(stop().closest("[inert]"))
    assert.isFalse(stop().disabled)
    await clickButton("Stop")
    await waitForUi(() => assert.deepStrictEqual(stops(), [{ ...project, key: "ios", session: "sim-1" }]))
    buildResponse.resolve()
    await page.shows("Build requested")
    setSelect(shipDestination(), "android")
    await page.shows("Submit to Google Play")
    setSelect(shipDestination(), "ios")
    await page.shows("Idle 8m of 10m")
    assert.isTrue(stop().disabled)
    assert.lengthOf(stops(), 1)
  } finally {
    buildResponse.resolve()
    stopResponse.resolve()
  }
  const ios = { platform: "Ios", added: true, paused: false, idle: 480, keptRecordings: 1 }
  page.srv.publish("project:tidewater/harbor/builds/ios", { ...ios, device: "Closing" })
  await page.shows("Stopping the session")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Try on iPhone"))
  page.srv.devices.set("ios", { lastDeviceSeconds: 83, lastRecordingUrl: "javascript:alert(1)" })
  page.srv.publish("project:tidewater/harbor/builds/ios", { ...ios, device: "Ended", charged: 480 })
  await page.shows("83 seconds")
  assert.isNull(document.querySelector('a[href^="javascript:"]'))
  assert.isNull(document.querySelector('a[href="https://r2.slop.example/rec-1.mp4"]'))
  await page.shows("No recording confirmed for this session.")
  page.srv.devices.set("ios", { lastDeviceSeconds: 83, lastRecordingUrl: "https://r2.slop.example/rec-1.mp4" })
  await clickButton("Check for recording")
  await page.shows("Watch saved recording")
  await page.shows("No recording confirmed for this session.")
  assert.notInclude(page.text(), "Watch latest recording")
  const recording = "https://r2.slop.example/rec-2.mp4"
  page.srv.devices.set("ios", { lastDeviceSeconds: 83, lastRecordingUrl: recording, recordingForLatest: true })
  await clickButton("Check for recording")
  await page.shows("Watch latest recording")
  assert.isNotNull(document.querySelector('a[href="' + recording + '"]'))
  assert.notInclude(page.text(), "Watch saved recording")
  assert.notInclude(page.text(), "No recording confirmed for this session.")

  setSelect(shipDestination(), "android")
  await page.shows("Submit to Google Play")
  await page.shows("Build this target before starting a device test")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Try on Android"))
  await clickButton("Submit to Google Play")
  await waitForUi(() => assert.deepStrictEqual(page.srv.toolCalls.find((c) => c.tool === "builds_submitForReview")?.input,
    { ...project, key: "android", platform: "Android", build: 3, revision: "3".repeat(40), version: "1.0.3", appId: "com.tidewater.harbor", sha256: "c".repeat(64), track: "GooglePlay" }))
  await approve("builds_submitForReview")

  const stale = "b".repeat(40)
  act(() => navigate("/tidewater/harbor/ship/android?revision=" + stale))
  await page.shows("Review current Android build")
  setSelect(shipDestination(), "macos")
  await page.shows("Review current macOS build")
  assert.strictEqual(new URLSearchParams(window.location.search).get("revision"), stale)
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Release download"))
  const current = document.querySelector<HTMLAnchorElement>('main a[href="/tidewater/harbor/ship/macos"]') ?? assert.fail("Missing current Mac release")
  act(() => current.click())
  await page.shows("https://releases.slop.example/harbor/macos/latest.json")
  await clickButton("Release download")
  await waitForUi(() => assert.isTrue(page.srv.toolCalls.some((c) => c.tool === "builds_publishDownload")))
  await approve("builds_publishDownload")

  setSelect(shipDestination(), "linux")
  await page.shows("Submit to Snap Store")
  await clickButton("Build")
  await waitForUi(() => assert.deepStrictEqual(page.srv.toolCalls.find((c) => c.tool === "builds_startBuild" && c.input.key === "linux")?.input,
    { ...project, key: "linux", revision: "3".repeat(40), version: "1.0.0" }))
  await clickButton("Submit to Snap candidate")
  await waitForUi(() => assert.deepStrictEqual(page.srv.toolCalls.filter((c) => c.tool === "builds_submitForReview").at(-1)?.input,
    { ...project, key: "linux", platform: "Linux", build: 3, revision: "3".repeat(40), version: "1.0.3", appId: "com.tidewater.harbor", sha256: "c".repeat(64), track: "SnapCandidate" }))
  await approve("builds_submitForReview")

  setSelect(shipDestination(), "windows")
  await page.shows("https://releases.slop.example/harbor/windows/latest.json")
  await page.shows("Build 3 · com.tidewater.harbor · SHA-256 dddddddddddd")
  await clickButton("Try on PC")
  await waitForUi(() => assert.deepStrictEqual(launches(), [{ ...project, key: "windows", target: "Windows", device: "desktop",
    previewFile: { platform: "Windows", build: 3, revision: "3".repeat(40), version: "1.0.3", appId: "com.tidewater.harbor", sha256: "d".repeat(64) } }]))
  const windows = { platform: "Windows", added: true, paused: false, idle: 0, keptRecordings: 0 }
  page.srv.publish("project:tidewater/harbor/builds/windows", { ...windows, device: "Starting" })
  await page.shows("Waiting for the device")
  page.srv.devices.set("windows", { activeDeviceSessionId: "win-1" })
  page.srv.publish("project:tidewater/harbor/builds/windows", { ...windows, device: "Live", paused: true })
  await clickButton("Stop")
  await waitForUi(() => assert.deepStrictEqual(stops().at(-1), { ...project, key: "windows", session: "win-1" }))

  page.srv.publish("project:tidewater/harbor/hosting/ship", { paused: false })
  setSelect(shipDestination(), "web")
  await page.shows("Remote testing is not configured for this target.")
  const local = document.querySelector<HTMLAnchorElement>('section[aria-label="Try it"] a') ?? assert.fail("Missing local browser link")
  assert.strictEqual(local.textContent, "Open in this browser")
  assert.strictEqual(local.href, "https://harbor.slop.example/")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Try in browser"))
  assert.notInclude(page.text(), "Publish a live release before testing in a browser.")
  assert.lengthOf(launches(), 1)
  setSelect(shipDestination(), "pwa")
  await page.shows("Start PWA build")
  page.srv.publish("project:tidewater/harbor/hosting/ship", {
    web: { previews: [], deploys: [], restorePoints: [], health: { requests: 14202, errors: 0, costCents: 840, logs: [] } },
  })
  setSelect(shipDestination(), "web")
  await page.shows("14,202")
  assert.isNull(document.querySelector('[aria-label="Release history"], [aria-label="Restore points"]'))
  setSelect(shipDestination(), "pwa")
  await page.shows("Start PWA build")
  await page.shows("Live release 12 · 99999999")
  await clickButton("Try PWA in browser")
  await waitForUi(() => assert.deepStrictEqual(launches().at(-1), { ...project, key: "pwa", target: "WebApp", device: "browser",
    production: { revisionId: "main-12", sha: "9".repeat(40), version: 12 } }))
  page.srv.publish("project:tidewater/harbor/builds/pwa", { platform: "WebApp", added: true, device: "Unavailable", paused: true, idle: 0, keptRecordings: 0 })
  await page.shows("Session unavailable")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => button.textContent === "Try PWA in browser"))
  const starts = () => page.srv.toolCalls.filter((call) => call.tool === "chat_startThread")
  assert.isEmpty(starts())
  saveHomeDraft({ prompt: "Keep this separate draft", attachments: [] })
  cleanups.push(clearHomeDraft)
  await clickButton("Start PWA build")
  await page.shows("Could not confirm the build")
  const initial = starts()[0] ?? assert.fail("Missing Build thread")
  const thread = ids.parse("ThreadId", initial.input.thread) ?? assert.fail("Missing fresh thread ID")
  const clientId = ids.parse("IdemKey", initial.idem) ?? assert.fail("Missing retry key")
  const prompt = initial.input.prompt
  assert.isString(prompt)
  assert.match(String(prompt), /manifest.*icons.*service worker/i)
  assert.deepStrictEqual(initial.input, { ...project, thread, mode: "build", tier: "Normal", prompt, message: prompt, attachments: [], clientId })
  setSelect(shipDestination(), "windows")
  setSelect(shipDestination(), "pwa")
  await clickButton("Start PWA build")
  await page.lands(`/tidewater/harbor/chat/${thread}`)
  assert.deepStrictEqual(starts(), [initial, initial])
  assert.strictEqual(loadHomeDraft().prompt, "Keep this separate draft")
  assert.isFalse(page.srv.toolCalls.some((call) => call.tool === "builds_addTarget"))
  await page.close()
}, journeyTimeout)

it(`Journey 7 — Out and about: Studio inbox, approval policy, workspace approval link with HTTP 403 NeedsBrowser, and WebAuthn passkey ceremony (spec/chat/index.md, "Story: Decide what waits on me"; spec/approvals/index.md, "Story: Answer from anywhere"; spec/approvals/index.md, "Story: Step up for anything risky"; spec/identity/index.md, "Story: Sign in and stay signed in")`, async () => {
  const originalCreds = navigator.credentials
  Object.defineProperty(navigator, "credentials", {
    configurable: true,
    value: { get: fakePasskeyAssertion },
  })
  try {
    const org = ids.make("OrgId")
    const link = `/approve/${pendingApproval}?org=${org}`
    const guest = await mountLoopback(link, { checkoutOrg: org, signedIn: false })
    const email = await waitForUi(() => document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("no email field"))
    setInput(email, "mara@tidewater.example")
    await clickButton("Email me a link")
    await clickButton("Back")
    await guest.throughProvider("GitHub")
    await guest.shows("Spending cap increase")
    assert.deepStrictEqual(guest.srv.signInReturns, [link, link])
    assert.strictEqual(guest.here(), link)
    await clickButton("Continue to approval")
    await guest.shows("Approve with passkey")
    act(() => guest.srv.publish(`org:${org}/approvals/${pendingApproval}`, {
      kind: "Approval", raisedBy: "Person", bySelf: false, change: "CapRaise", cents: 2000, status: "Refused",
    }))
    await guest.shows("Already declined")
    assert.notInclude(guest.text(), "Approve with passkey")
    assert.notInclude(guest.text(), "Decline")
    assert.lengthOf(guest.srv.toolCalls.filter(({ tool }) => tool === "approvals_presentPasskey"), 1)
    await guest.close()

    const delays = new Map<string, Promise<void>>()
    const stale = await mountLoopback(link, { checkoutOrg: org, toolDelays: delays })
    await clickButton("Continue to approval")
    await stale.shows("Approve with passkey")
    const settled = await fetch(`${stale.srv.baseUrl}/api/v1/tools/approvals_refuse`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": ids.make("IdemKey") },
      body: JSON.stringify({ org, key: pendingApproval, change: "CapRaise", cents: 2000 }),
    })
    assert.strictEqual(settled.status, 200)
    const read = Promise.withResolvers<void>()
    delays.set("approvals_readPending", read.promise)
    await clickButton("Approve with passkey")
    try {
      await stale.shows("Checking the decision")
      assert.notInclude(stale.text(), "Continue to approval")
      assert.notInclude(stale.text(), "Decline")
    } finally {
      read.resolve()
    }
    await stale.shows("Already declined")
    assert.deepStrictEqual(stale.srv.toolCalls.map(({ tool }) => tool), [
      "approvals_readPending", "approvals_presentPasskey", "approvals_refuse", "approvals_presentPasskey", "approvals_readPending",
    ])
    await stale.close()

    const other = { id: ids.make("OrgId"), slug: "inlet", name: "Tidewater Studio" }
    const page = await mountLoopback("/account/notifications", {
      checkoutOrg: org, workspaceApproval: true, anotherWorkspace: true, billingOrgs: [other],
    })
    const organization = () => document.querySelector<HTMLSelectElement>("#prefs-org") ?? assert.fail("Missing organization selector")
    await page.shows("Open inbox")
    assert.include(page.text(), "can’t reply to approval requests by email, Telegram or push notification")
    assert.notInclude(page.text(), "Paired channels")
    assert.strictEqual(page.srv.waitingWatches(), 0)
    assert.strictEqual(organization().value, page.srv.joinedOrg.id)
    assert.deepStrictEqual([...organization().options].map((option) => option.textContent),
      ["Harbor Group", "Tidewater Studio · inlet", "Tidewater Studio · tidewater"])
    setSelect(organization(), org)
    await clickButton("Approvals")
    await waitForUi(() => assert.strictEqual(organization().value, org))
    await page.shows("Production deploys")
    const manageCaps = "Manage spending caps in Billing"
    const preferences = "Personal preferences · saved only"
    await page.shows(manageCaps)
    assert.isNull(document.querySelector("#prefs-spend"))
    assert.notInclude(page.srv.watchConnections().flat(), `org:${org}/approvals/mara`)
    setSelect(organization(), other.id)
    await waitForUi(() => assert.strictEqual(document.querySelector('a[href$="/billing"]')?.getAttribute("href"), `/${other.id}/billing`))
    setSelect(organization(), page.srv.joinedOrg.id)
    await waitForUi(() => assert.notInclude(page.text(), manageCaps))
    await page.shows(preferences)
    assert.notInclude(page.text(), manageCaps)
    setSelect(organization(), org)
    await page.shows(manageCaps)
    await clickButton(preferences)
    await page.shows("don’t pause agent work")
    const approvalStory = `spec/approvals/index.md, "Story: Step up for anything risky"`
    assert.strictEqual(document.querySelector('button[data-quint="setSpendLimit"]')?.getAttribute("data-story"), approvalStory)
    const threshold = () => document.querySelector<HTMLInputElement>("#prefs-spend") ?? assert.fail("missing threshold")
    setInput(threshold(), "3.755")
    await page.shows("up to two decimal places")
    assert.isFalse(page.srv.toolCalls.some(({ tool }) => tool === "approvals_setSpendLimit"))
    setInput(threshold(), "3.75")
    await clickButton("Save")
    await page.shows("Threshold saved.")
    setInput(threshold(), "17.50")
    const routine = () => document.querySelector<HTMLButtonElement>("#prefs-rest") ?? assert.fail("missing routine work switch")
    assert.strictEqual(routine().getAttribute("data-story"), approvalStory)
    assert.strictEqual(routine().getAttribute("data-quint"), "requireApproval")
    act(() => routine().click())
    await waitForUi(() => assert.strictEqual(routine().getAttribute("aria-checked"), "true"))
    await page.shows("Routine work preference saved.")
    assert.strictEqual(threshold().value, "17.50")
    assert.notInclude(page.text(), "Threshold saved.")
    await clickButton("Notifications")
    await clickButton("Approvals")
    await clickButton(preferences)
    await waitForUi(() => assert.strictEqual(threshold().value, "3.75"))
    assert.strictEqual(routine().getAttribute("aria-checked"), "true")
    assert.deepStrictEqual(page.srv.toolCalls.filter(({ tool }) => tool.startsWith("approvals_")).map(({ input }) => input), [
      { org, key: "mara", cents: 375 }, { org, key: "mara", change: "Routine", required: true },
    ])
    clickLink(manageCaps)
    await page.lands(`/${org}/billing`)
    await page.shows("settled spending")
    act(() => navigate("/tidewater"))
    await page.shows("Review spending cap increase")
    await page.shows("Approve deposit refund grace period")
    const bothQuestions = () => waitForUi(() => {
      for (const project of [reviewedProject, page.srv.domainProject]) {
        assert.ok(document.querySelector(`a[href="/${org}/${project}/chat/${page.srv.questionThread}"]`))
      }
    })
    await bothQuestions()
    for (const [project, name] of [[reviewedProject, "Harbor Booking"], [page.srv.domainProject, "Domain project"]]) {
      const links = document.querySelectorAll(`section[aria-labelledby="projects-waiting-heading"] a[href="/${org}/${project}/chat/${page.srv.questionThread}"]`)
      assert.lengthOf(links, 1)
      assert.strictEqual(links[0]?.getAttribute("aria-label"), `Choose an address, ${name}`)
    }
    await waitForUi(() => assert.strictEqual(page.srv.waitingWatches(), 1))
    const inboxBell = await waitForUi(() => document.querySelector<HTMLButtonElement>('button[aria-label="4 waiting on you"]') ?? assert.fail("missing workspace inbox"))
    const projectPrompt = () => document.querySelector<HTMLTextAreaElement>('textarea[aria-label="What do you want to build?"]') ?? assert.fail("no project prompt")
    setInput(projectPrompt(), "Plan a new marina")
    page.srv.inbox.status = 400
    act(() => { window.dispatchEvent(new Event("pageshow")) })
    await page.shows("We couldn’t load your questions and approvals.")
    assert.notInclude(page.text(), "Review spending cap increase")
    const production = { ...initialWallet, made: true, cap: 20000, buildsPaused: true, productionUp: false, emptyHours: 72 }
    act(() => page.srv.publish(`org:${org}/billing/`, production))
    await page.shows("data, domains and secrets kept 30 days")
    const billingActions = () => [...document.querySelectorAll<HTMLAnchorElement>(`a[href="/${org}/billing"]`)]
      .filter((a) => a.textContent?.includes("Open billing"))
    await waitForUi(() => {
      assert.lengthOf(billingActions(), 1)
      assert.strictEqual(billingActions()[0]?.dataset.quint, "warningsDue")
      assert.include(inboxBell.getAttribute("aria-label"), "1 billing reminder")
      assert.include(inboxBell.getAttribute("aria-label"), "could not load")
    })
    const failures = page.srv.inbox.failures
    page.srv.inbox.status = 200
    await clickButton("Retry inbox")
    await page.shows("Review spending cap increase")
    assert.notInclude(page.text(), "Retry inbox")
    await waitForUi(() => assert.strictEqual(inboxBell.getAttribute("aria-label"), "5 waiting on you"))
    assert.lengthOf(billingActions(), 1)
    act(() => page.srv.publish(`org:${org}/billing/`, { ...production, balance: 100, productionUp: true, buildsPaused: false, emptyHours: 0 }))
    await waitForUi(() => assert.strictEqual(inboxBell.getAttribute("aria-label"), "4 waiting on you"))
    assert.strictEqual(projectPrompt().value, "Plan a new marina")
    setInput(projectPrompt(), "")
    assert.strictEqual(page.srv.waitingWatches(), 1)
    act(() => inboxBell.click())
    const drawer = await waitForUi(() => document.querySelector('[role="dialog"]') ?? assert.fail("missing inbox drawer"))
    assert.include(drawer.textContent ?? "", "Approve deposit refund grace period")
    page.srv.inbox.status = 503
    act(() => { window.dispatchEvent(new Event("pageshow")) })
    await page.shows("What waits on you could not load. Retrying automatically.")
    assert.isAtLeast(page.srv.inbox.failures, failures + 3)
    assert.strictEqual(inboxBell.getAttribute("aria-label"), "Waiting on you could not load")
    assert.notInclude(page.text(), "Approve deposit refund grace period")
    assert.notInclude(page.text(), "Nothing waits on you")
    page.srv.answerQuestion()
    page.srv.inbox.status = 200
    act(() => { window.dispatchEvent(new Event("pageshow")) })
    await waitForUi(() => assert.strictEqual(inboxBell.getAttribute("aria-label"), "3 waiting on you"), { timeout: 4000 })
    assert.include(drawer.textContent ?? "", "Review spending cap increase")
    assert.notInclude(drawer.textContent ?? "", "Retrying automatically.")
    assert.exists(document.querySelector("#projects-waiting-heading"))
    await bothQuestions()
    await waitForUi(() => assert.notInclude(page.text(), "Approve deposit refund grace period"))
    assert.strictEqual(page.srv.waitingWatches(), 1)
    page.srv.inbox.status = 403
    act(() => { window.dispatchEvent(new Event("pageshow")) })
    await page.shows("What waits on you is not shown to you.")
    assert.include(page.text(), "You don’t have access to this inbox.")
    assert.notInclude(page.text(), "Retry inbox")
    assert.notInclude(page.text(), "Review spending cap increase")
    assert.notInclude(page.text(), "Choose an address")
    assert.strictEqual(inboxBell.getAttribute("aria-label"), "Waiting on you is not shown")
    page.srv.inbox.status = 200
    act(() => navigate("/account/notifications"))
    await page.shows("Open inbox")
    setSelect(organization(), org)
    await clickButton("Open inbox")
    await page.shows("Review spending cap increase")
    await bothQuestions()
    assert.notInclude(page.text(), "Approve deposit refund grace period")
    clickLink("Review spending cap increase")
    await page.lands(`/approve/${pendingApproval}?org=${org}`)
    await page.shows("Spending cap increase")
    await page.shows("A workspace member")
    await page.shows("Increase by66.67 points")
    await page.shows("Hard to undo")
    await clickButton("Continue to approval")
    await page.shows("Approve with passkey")
    assert.notInclude(page.text(), "Approved. You can close this page.")
    await clickButton("Approve with passkey")
    await page.shows("Approved. You can close this page.")
    const requests = page.srv.toolCalls.filter(({ tool }) => tool === "approvals_presentPasskey")
    const action = { org, key: pendingApproval, change: "CapRaise", cents: 2000, approve: true }
    assert.deepStrictEqual(requests.map(({ input }) => input), [action, action])
    assert.strictEqual(requests[0]?.idem, requests[1]?.idem)
    assert.isUndefined(requests[0]?.ask)
    assert.isString(requests[1]?.ask)
    assert.deepStrictEqual(page.stepUps, [])
    act(() => navigate(`/approve/${expired}?org=${org}`))
    await page.shows("This ask has expired")
    await page.close()

    const payer = await mountLoopback("/tidewater/billing", { checkoutOrg: org, role: "Billing", workspaceApproval: true })
    const bell = await waitForUi(() => document.querySelector<HTMLButtonElement>('button[aria-label="1 waiting on you"]') ?? assert.fail("no Billing bell"))
    act(() => bell.click())
    await payer.shows("Review spending cap increase")
    assert.notInclude(payer.text(), "Approve deposit refund grace period")
    clickLink("Review spending cap increase")
    await payer.shows("Spending cap increase")
    await clickButton("Decline")
    await payer.shows("Already declined")
    await payer.close()
  } finally {
    Object.defineProperty(navigator, "credentials", { configurable: true, value: originalCreds })
  }
}, journeyTimeout)

it(`Journey 8 — The bill: public pricing, itemized provider vs markup table, SSE cap-exceeded banner, passkey-approved Checkout, refunds and domain registration (spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/billing/index.md, "Story: Try before paying"; spec/billing/index.md, "A top-up is at least $10"; spec/billing/index.md, "A refund pays back only the paid balance, never trial credit or included usage"; spec/billing/index.md, "A domain order reserves the entire price from paid balance and settles or releases once"; spec/identity/index.md, "A person without a passkey adds one when a step asks for it, and the step goes on")`, async () => {
  const firstOrg = ids.make("OrgId")
  const pub = await mountLoopback("/pricing", { signedIn: false, firstOrg })
  await pub.shows("Pro")
  await pub.shows("Business")
  assert.strictEqual(document.querySelector('[aria-label="Pro price"]')?.textContent, "$25")
  assert.strictEqual(document.querySelector('[aria-label="Business price"]')?.textContent, "$100")
  assert.notMatch(document.body.textContent ?? "", /\bpoints?\b/i)
  assert.isNull(document.querySelector("details, summary, select"))
  clickLink("Estimate usage")
  await pub.lands("/pricing/usage")
  await pub.shows("2.5× actual Surplus cost")
  await pub.shows("No Slop charge")
  await pub.shows("Generation in Studio is additional")
  assert.notMatch(document.body.textContent ?? "", /\bpoints?\b/i)
  const total = () => document.querySelector('output[aria-label="Monthly total"]')?.textContent
  const example = (name: string) => {
    const button = [...document.querySelectorAll<HTMLButtonElement>('[aria-label="Examples"] button')].find((b) => b.textContent?.startsWith(name))
    if (!button) assert.fail(`no pricing example for ${name}`)
    act(() => button.click())
  }
  const expand = (name: string) => {
    const control = [...document.querySelectorAll("summary")].find((node) => node.textContent?.includes(name))
    if (!control) assert.fail(`no pricing disclosure for ${name}`)
    act(() => control.click())
  }
  assert.strictEqual(total(), "$5.87")
  assert.strictEqual(document.querySelector('output[aria-label="Beyond included usage"]')?.textContent, "$0.00")
  example("Busy app")
  assert.strictEqual(total(), "$262.47")
  assert.strictEqual(document.querySelector('output[aria-label="Beyond included usage"]')?.textContent, "$232.47")
  example("First version")
  assert.strictEqual(total(), "$4.70")
  const receipt = document.querySelector('[aria-label="Receipt"]') ?? assert.fail("missing estimate")
  assert.include(receipt.textContent ?? "", "$0.35")
  expand("Every line")
  assert.include(receipt.textContent ?? "", "$0.37")
  expand("Adjust")
  const adjust = (name: string, value: string) => {
    const label = [...document.querySelectorAll('[aria-label="Estimate"] label')].find((l) => l.textContent?.startsWith(name))
    setInput(label?.querySelector("input") ?? assert.fail(`no control for ${name}`), value)
  }
  assert.notInclude(receipt.textContent ?? "", "Apple builds")
  adjust("Apple build minutes", "20")
  assert.strictEqual(total(), "$7.58")
  assert.include(receipt.textContent ?? "", "Apple builds")
  adjust("Visits", "1")
  adjust("GB of database", "1")
  adjust("GB of files", "10")
  adjust("Custom domains", "1")
  assert.strictEqual(total(), "$13.45")
  const tier = document.querySelectorAll<HTMLSelectElement>('[aria-label="Estimate"] select')[1] ?? assert.fail("Missing monthly plan")
  setSelect(tier, "400")
  assert.strictEqual(total(), "$13.45")
  assert.strictEqual(receipt.querySelector('output[aria-label="Included usage applied"]')?.textContent, "−$13.45")
  example("Busy app")
  assert.strictEqual(receipt.querySelector('output[aria-label="Workspace payment"]')?.textContent, "$100.00")
  assert.strictEqual(receipt.querySelector('output[aria-label="Included usage applied"]')?.textContent, "−$120.00")
  assert.strictEqual(total(), "$262.47")
  setSelect(tier, "100")
  assert.strictEqual(receipt.querySelector('output[aria-label="Workspace payment"]')?.textContent, "$25.00")
  assert.strictEqual(total(), "$262.47")
  expand("Full price list")
  const rates = [...document.querySelectorAll("tbody tr")].map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent))
  assert.deepStrictEqual(rates.filter(([name]) => name?.includes("vCPU and") || name?.startsWith("Browser test")).map((row) => row.slice(1)), [
    ["$0.03600", "$0.07000"], ["$0.07200", "$0.13000"], ["$0.01800", "$0.04000"],
  ])
  clickLink("Get started")
  await pub.lands("/start?plan=Pro&points=100&cadence=month")
  await pub.shows("Continue with Pro")
  await pub.shows("$25 / month")
  await pub.throughProvider("GitHub")
  await pub.shows("Name your organization")
  setInput(document.querySelector<HTMLInputElement>("#org-name") ?? assert.fail("Missing organization name"), "Riverside Studio")
  await clickButton("Continue")
  await pub.lands(`/${firstOrg}/billing?plan=Pro&points=100&cadence=month`)
  assert.isEmpty(pub.srv.toolCalls)
  await pub.close()

  const offer = "plan=Business&points=200&cadence=year"
  const privateDraft = "Plan a surprise retirement party"
  saveHomeDraft({ prompt: privateDraft, attachments: [] })
  cleanups.push(clearHomeDraft)
  const returning = await mountLoopback(`/start?${offer}`, { signedIn: false, checkoutOrg: firstOrg, anotherWorkspace: true })
  await returning.shows("Continue with Business")
  await returning.shows("$1,000 / year")
  assert.notInclude(document.body.textContent ?? "", "Free includes")
  assert.notInclude(returning.text(), privateDraft)
  clickLink("Sign in")
  await returning.lands(`/start?${offer}&mode=in`)
  await returning.shows("Continue with Business")
  await returning.shows("$1,000 / year")
  await returning.shows("Sign up")
  assert.notInclude(returning.text(), privateDraft)
  assert.strictEqual(loadHomeDraft().prompt, privateDraft)
  clickLink("Sign up")
  await returning.lands(`/start?${offer}`)
  await returning.shows("Continue with Business")
  await returning.shows("$1,000 / year")
  assert.notInclude(document.body.textContent ?? "", "Free includes")
  clickLink("Sign in")
  await returning.shows("Sign in with passkey")
  await clickButton("Sign in with passkey")
  await returning.lands(`/${firstOrg}/billing?${offer}`)
  await returning.shows("Add domain funds")
  act(() => returning.srv.publish(`org:${firstOrg}/billing/`, { ...initialWallet, made: true }, [{
    kind: "builderPlan", revision: 20, seats: [{ person: "mara", name: "Mara Okafor", covered: false }], renewing: 0, phase: "quoted",
    quote: { quoteId: returning.srv.planQuote(), offer: { plan: "Pro", points: 100, cadence: "month" }, change: "start",
      amount: 2500, credit: 3000, builders: 1, added: 1, periodEnd: 0, expiresAt: Date.now() + 300_000 },
  }]))
  await returning.shows("$1,000.00/year")
  assert.isNull(document.querySelector('[aria-label="Workspace quote"]'))
  assert.isEmpty(returning.srv.toolCalls)
  await clickButton("Review workspace plan")
  await waitForUi(() => assert.deepStrictEqual(returning.srv.toolCalls.find(({ tool }) => tool === "billing_quotePlan")?.input,
    { org: firstOrg, revision: 20, offer: { plan: "Business", points: 200, cadence: "year" } }))
  await returning.close()

  const reader = await mountLoopback("/pricing", { checkoutOrg: firstOrg, role: "Admin", anotherWorkspace: true })
  await reader.shows("Open billing")
  assert.isNull(document.querySelector('[aria-label="Workspace plans"] select'))
  assert.strictEqual(document.querySelector('[aria-label="Business price"]')?.textContent, "$100")
  await clickButton("Annual · 2 months free")
  const business = document.querySelector<HTMLAnchorElement>('[aria-label="Business plan"] a') ?? assert.fail("Missing Business billing link")
  act(() => business.click())
  await reader.lands(`/start?${offer}`)
  await reader.shows("Name your organization")
  setInput(document.querySelector<HTMLInputElement>("#org-name") ?? assert.fail("Missing organization name"), "My next studio")
  await clickButton("Continue")
  await waitForUi(() => {
    assert.match(window.location.pathname, /^\/org_[^/]+\/billing$/)
    assert.notStrictEqual(window.location.pathname, `/${firstOrg}/billing`)
    assert.strictEqual(window.location.search, `?${offer}`)
  })
  assert.isEmpty(reader.srv.toolCalls)
  await reader.close()

  const page = await mountLoopback("/tidewater/billing")
  await page.shows("Machines")
  await page.shows("30.00 points")
  await page.shows("6.00 points")
  await page.shows("Add domain funds")

  const priced = { ...initialWallet, made: true, spent: 4205, cashSpent: 4205, markupSpent: 700, machinePaid: 5, machineProviderMilli: 3600 }
  const amounts = () => [...document.querySelectorAll('table[aria-label="Monthly cap spending"] tbody tr')].map((row) =>
    [...row.querySelectorAll("td")].slice(1).map((cell) => cell.textContent))
  const invoiceAmounts = () => [...document.querySelectorAll('table[aria-label="Subscription invoices"] tbody tr')].map((row) =>
    [...row.querySelectorAll("td")].slice(2).map((cell) => cell.textContent))
  assert.deepStrictEqual(invoiceAmounts(), [["$38.00", "$0.00", "190.00 points"]])
  const detail = { kind: "usageReceipt", at: Date.UTC(2026, 11, 12, 9), project: "harbor", quoted: 0, charged: 0 }
  act(() => page.srv.publish("org:tidewater/billing/", priced, [
    { kind: "planInvoice", id: "in_november", periodStart: Date.UTC(2026, 10, 1), periodEnd: Date.UTC(2026, 11, 1),
      totalCents: 3800, refundedCents: 100, creditHundredths: 5550, status: "partial" },
    { ...detail, id: "inference", meter: "surplus", model: "gpt-6.3-astra", buyerCostMicro: 1999,
      inputTokens: 321, outputTokens: 88, providerMilli: 199, creditTicks: 899550, providerTicks: 359820 },
    { ...detail, id: "runner", meter: "runner", seconds: 15, platform: "MacOs", quoted: 3, charged: 3,
      providerMilli: 2000, creditTicks: 6480000, providerTicks: 3600000 },
    { ...detail, id: "compute", meter: "boat", seconds: 500, platform: "Boat",
      providerMilli: 500, creditTicks: 1750000, providerTicks: 900000 },
    { ...detail, id: "storage", meter: "cache", byteHours: 24 * 1024 ** 3, readings: 24,
      providerMilli: 50, creditTicks: 162000, providerTicks: 90000 },
  ]))
  const receipts = () => [...document.querySelectorAll('table[aria-label="Recent usage receipts"] tbody tr')].map((row) => {
    const [project, resource, ...prices] = row.querySelectorAll("td")
    const quantity = resource?.lastElementChild?.textContent?.match(/\d+/g)?.map(Number)
    return [project?.querySelector("time")?.dateTime, quantity, ...prices.map((cell) => cell.textContent)]
  })
  const when = new Date(detail.at).toISOString()
  await waitForUi(() => assert.deepStrictEqual(receipts(), [
    [when, [321, 88], "$0.001999", "0.01665833 points", "0.00 points"],
    [when, [15], "$0.020000", "0.12 points", "0.10 points"],
    [when, [500], "$0.005000", "0.03240741 points", "0.00 points"],
    [when, [24, 24], "$0.000500", "0.003 points", "0.00 points"],
  ]))
  assert.include(page.text(), "24 GB-hours · 24 hourly readings")
  assert.deepStrictEqual(invoiceAmounts(), [["$38.00", "$1.00", "185.00 points"]])
  await waitForUi(() => assert.deepStrictEqual(amounts(), [
    ["116.67 points", "23.33 points", "140.00 points"], ["0.10 points", "0.07 points", "0.17 points"],
  ]))
  act(() => page.srv.publish("org:tidewater/billing/", { ...priced, cap: 4201, spent: 4201, cashSpent: 4201, machinePaid: 1 }))
  await waitForUi(() => assert.deepStrictEqual(amounts(), [
    ["116.67 points", "23.33 points", "140.00 points"], ["0.10 points", "−0.07 points", "0.03 points"],
  ]))
  act(() => page.srv.publish("org:tidewater/billing/", { ...priced, machineProviderMilli: undefined }))
  await waitForUi(() => assert.isEmpty(amounts()))
  assert.include(page.text(), "140.17 points")
  // spec/billing/index.md, "Alerts go out at 50%, 80% and 100% of the cap, and never go quiet as spend grows"
  const progress = (scope: string) => document.querySelector(`[aria-label="${scope}"]`)?.parentElement?.textContent
  for (const [spent, held, label] of [
    [2499, 1501, "49% used"], [2500, 1500, "50% alert"], [4000, 1000, "80% alert · Cap reserved"],
    [4000, 0, "80% alert"], [5000, 0, "100% cap reached"],
  ] as const) {
    act(() => page.srv.publish("org:tidewater/billing/", { ...priced, cap: 5000, spent, cashSpent: spent, balance: 100, domainHold: held }, [
      { kind: "projectBudget", project: "harbor", spent, held, cap: 5000 },
    ]))
    await waitForUi(() => {
      assert.include(progress("Organization spend cap progress"), label)
      if (!held) assert.notInclude(progress("Organization spend cap progress"), "Cap reserved")
      if (spent >= 2500) assert.include(progress("Harbor Booking spend cap"), label)
      else assert.notInclude(progress("Harbor Booking spend cap"), "80% alert")
    })
  }
  act(() => page.srv.publish("org:tidewater/billing/", { ...priced, domainCash: 1200, balance: 100, buildsPaused: false }))
  await waitForUi(() => assert.notInclude(page.text(), "Production stops in"))
  // spec/billing/index.md, "A warning is due when the wallet empties and each day after: three before production stops"
  const bell = await waitForUi(() => document.querySelector<HTMLButtonElement>('button[aria-label="1 waiting on you"]') ?? assert.fail("missing inbox"))
  act(() => bell.click())
  const walletLinks = () => [...document.querySelectorAll<HTMLAnchorElement>('[role=dialog] a[data-quint="warningsDue"]')]
  for (const emptyHours of [0, 24, 48]) {
    act(() => page.srv.publish("org:tidewater/billing/", { ...priced, domainCash: 1200, emptyHours }))
    await waitForUi(() => {
      assert.strictEqual(bell.getAttribute("aria-label"), "2 waiting on you")
      assert.lengthOf(walletLinks(), 1)
      assert.strictEqual(walletLinks()[0]?.getAttribute("href"), "/tidewater/billing")
      assert.strictEqual(walletLinks()[0]?.dataset.story, 'spec/billing/index.md, "Story: Never be surprised by a bill"')
      assert.include(walletLinks()[0]?.textContent, `Production stops in ${3 - emptyHours / 24}d 0h · Open billing`)
    })
  }
  const payerRole = (role: "Admin" | "Billing" | "Owner") => act(() => page.srv.publish("org:tidewater/identity/mara", {
    role, name: "Tidewater Studio", phase: "Active", suspended: false, daysDeleted: 0,
  }))
  payerRole("Admin")
  await waitForUi(() => {
    assert.strictEqual(bell.getAttribute("aria-label"), "1 waiting on you")
    assert.isEmpty(walletLinks())
  })
  payerRole("Billing")
  await waitForUi(() => assert.lengthOf(walletLinks(), 1))
  payerRole("Owner")
  act(() => page.srv.publish("org:tidewater/billing/", { ...priced, domainCash: 1200, balance: 100, buildsPaused: false }))
  await waitForUi(() => {
    assert.strictEqual(bell.getAttribute("aria-label"), "1 waiting on you")
    assert.isEmpty(walletLinks())
  })
  act(() => page.srv.publish("org:tidewater/billing/", { ...priced, domainCash: 1200 }))
  await page.shows("Production stops in 3d 0h")
  act(() => page.srv.publish("org:tidewater/billing/", { ...priced, productionUp: false, emptyHours: 72 }))
  await page.shows("data, domains and secrets kept 30 days")
  await waitForUi(() => assert.include(walletLinks()[0]?.textContent, "Production stopped"))
  act(() => walletLinks()[0]?.click())
  await waitForUi(() => assert.isNull(document.querySelector('[role=dialog]')))
  act(() => page.srv.publish("org:tidewater/billing/", { ...priced, productionUp: false, productionDeleted: true, balance: 100 }))
  await page.shows("restore the project while it’s in Deleted")
  assert.strictEqual(bell.getAttribute("aria-label"), "1 waiting on you")
  assert.strictEqual([...document.links].find((link) => link.textContent === "Review deleted projects")?.getAttribute("href"), "/tidewater")
  assert.notInclude(page.text(), "data, domains and secrets kept 30 days")
  act(() => page.srv.publish("org:tidewater/billing/", { spentCents: 0, capCents: 0, month: "December" }))
  await page.shows("Paid work paused at the cap")
  assert.notInclude(page.text(), "No cap")

  act(() => {
    page.srv.publish("org:tidewater/billing/", {
      spentCents: 20500,
      capCents: 20000,
      month: "December",
      stop: { stopped: false, leftMinutes: 2400 },
    })
  })
  await page.shows("Production stops in")
  await page.close()

  const org = "org_00000000000000000000000001"
  const checkout = await mountLoopback("/tidewater/billing", { checkoutOrg: org, needsPasskey: true })
  const redirect = vi.spyOn(window.location, "assign").mockImplementation(() => undefined)
  try {
    const wallet = () => document.querySelector('[aria-label="Wallet balance"]')?.textContent
    await waitForUi(() => assert.strictEqual(wallet(), "140.00 points"))
    await checkout.shows("Base points116.67 points")
    await checkout.shows("Markup23.33 points")
    await checkout.shows("Wallet share of spending106.67 points")
    await checkout.shows("Included points remaining0.00 points")
    await checkout.shows("Plan charged · 3 builders$75.00")
    assert.notInclude(checkout.text(), "Project spend caps")
    assert.notInclude(checkout.text(), "$50.00")
    assert.notInclude(checkout.text(), "$65.43")
    assert.notInclude(checkout.text(), "No metered usage")
    await clickButton("Cap 666.67 points")
    const input = await waitForUi(() => document.querySelector<HTMLInputElement>("#cap-amount") ?? assert.fail("no cap input"))
    setInput(input, "411.50")
    await clickButton("Save cap")
    await checkout.shows("140.00 points of 411.50 points")
    assert.deepStrictEqual(checkout.srv.toolCalls.find((call) => call.tool === "billing_changeCap")?.input, { org, cap: 12345 })
    await clickButton("Cap 411.50 points")
    await waitForUi(() => assert.strictEqual(document.querySelector<HTMLInputElement>("#cap-amount")?.value, "411.50"))
    await clickButton("Cancel")
    act(() => checkout.srv.publish(`org:${org}/billing/`, { spent: 4200, cap: 12346, balance: 4200 }))
    await clickButton("Cap 411.53 points")
    await clickButton("Save cap")
    await waitForUi(() => assert.isNull(document.querySelector("#cap-amount")))
    assert.lengthOf(checkout.srv.toolCalls.filter((call) => call.tool === "billing_changeCap"), 1)
    const pilot = { kind: "domainRegistrar", sandbox: false }
    const fundedWallet = { ...initialWallet, made: true, spent: 4200, cap: 20000, balance: 4200 }
    act(() => checkout.srv.publish(`org:${org}/billing/`, fundedWallet, [pilot, { kind: "walletRefunds", refundableCents: 4200 }]))
    await checkout.shows("140.00 points of 666.67 points")
    await clickButton("Add domain funds")
    const topUpInput = await waitForUi(() => document.querySelector<HTMLInputElement>("#topup-amount") ?? assert.fail("no top-up amount"))
    setInput(topUpInput, "8.20")
    assert.isTrue(topUpInput.form?.querySelector<HTMLButtonElement>("button[type=submit]")?.disabled)
    setInput(topUpInput, "25")
    await checkout.shows("Stripe will collect $25.00 for domain registration")
    setInput(topUpInput, "12.34")
    await checkout.shows("Stripe will collect $12.34 for domain registration")
    await clickButton("Continue to Stripe")
    assert.isTrue(topUpInput.readOnly)
    const checkoutCalls = () => checkout.srv.toolCalls.filter((call) => call.tool === "billing_topUp")
    const first = await waitForUi(() => checkoutCalls()[0] ?? assert.fail("no Checkout request"))
    assert.deepStrictEqual(first.input, { org, amount: 1234, purpose: "domain" })
    assert.isUndefined(first.ask)
    assert.isEmpty(redirect.mock.calls)

    const oldAsk = checkout.srv.checkoutAsk()
    await clickButton("Add a passkey to approve this")
    const approve = await waitForUi(() => [...document.querySelectorAll("button")].find((button) => button.textContent?.trim() === "Approve with passkey" && !button.disabled) ?? assert.fail("no separate approval"))
    assert.strictEqual(topUpInput.value, "12.34")
    assert.isTrue(topUpInput.readOnly)
    assert.strictEqual(checkoutCalls().length, 1)
    assert.isEmpty(redirect.mock.calls)
    checkout.srv.expireCheckout()
    act(() => approve.click())
    await checkout.shows("Checkout approval expired")
    assert.isFalse(topUpInput.readOnly)
    assert.deepStrictEqual(checkoutCalls()[1], { ...first, ask: oldAsk })
    assert.isEmpty(redirect.mock.calls)

    await clickButton("Continue to Stripe")
    const fresh = await waitForUi(() => checkoutCalls()[2] ?? assert.fail("no fresh Checkout request"))
    assert.notStrictEqual(fresh.idem, first.idem)
    assert.deepStrictEqual(fresh.input, first.input)
    assert.isUndefined(fresh.ask)
    await clickButton("Approve with passkey")
    await waitForUi(() => assert.deepStrictEqual(redirect.mock.calls, [[checkout.srv.checkoutUrl]]))
    assert.deepStrictEqual(checkoutCalls()[3], { ...fresh, ask: checkout.srv.checkoutAsk() })
    await checkout.lands("/tidewater/billing")
    assert.strictEqual(wallet(), "140.00 points")
    act(() => checkout.srv.publish(`org:${org}/billing/`, { ...fundedWallet, domainCash: 1851 }, [pilot, { kind: "walletRefunds", refundableCents: 5434 }]))
    await waitForUi(() => assert.strictEqual(document.querySelector('[aria-label="Refundable cash"]')?.textContent, "$54.34"))
    assert.strictEqual(wallet(), "140.00 points")
    assert.strictEqual(document.querySelector('[aria-label="Total points remaining"]')?.textContent, "140.00 points")
    await clickButton("Cancel")
    await clickButton("Request refund")
    await checkout.shows("$54.34")
    await clickButton("Continue to approval")
    const refundCalls = () => checkout.srv.toolCalls.filter((call) => call.tool === "billing_refund")
    const refund = await waitForUi(() => refundCalls()[0] ?? assert.fail("no refund request"))
    assert.deepStrictEqual(refund.input, { org, amount: 5434 })
    assert.isUndefined(refund.ask)
    await clickButton("Approve with passkey")
    await checkout.shows("Refund requested")
    assert.deepStrictEqual(refundCalls()[1], { ...refund, ask: checkout.srv.checkoutAsk() })
    act(() => checkout.srv.publish(`org:${org}/billing/`, { spent: 4200, cap: 20000, balance: 0 }, [
      { kind: "walletRefunds", refundableCents: 0, latest: { amount: 5434, status: "pending" } },
    ]))
    await checkout.shows("Refund pending for $54.34")
    act(() => checkout.srv.publish(`org:${org}/billing/`, { spent: 4200, cap: 20000, balance: 0 }, [
      { kind: "walletRefunds", refundableCents: 0, latest: { amount: 5434, status: "succeeded" } },
    ]))
    await checkout.shows("Stripe refunded $54.34")
    act(() => checkout.srv.publish(`org:${org}/billing/`, { made: true, dormantClosed: true, spent: 4200, cap: 20000, balance: 0 }))
    await checkout.shows("This wallet is inactive.")
    assert.notInclude(checkout.text(), "Add domain funds")
    assert.notInclude(checkout.text(), "Cap 666.67 points")
    act(() => checkout.srv.publish(`org:${org}/billing/`, { made: false, spent: 0, cap: 5000, balance: 0 }))
    await checkout.shows("Wallet information is unavailable.")
    assert.isUndefined(wallet())
    assert.notInclude(checkout.text(), "$50.00")
    await clickButton("Try again")
    await checkout.shows("Wallet information is unavailable.")

    act(() => checkout.srv.publish(`org:${org}/billing/`, { ...initialWallet, made: true, domainCash: 1851 }, [{ kind: "walletRefunds", refundableCents: 1234 }]))
    await waitForUi(() => assert.strictEqual(document.querySelector('[aria-label="Refundable cash"]')?.textContent, "$12.34"))
    await checkout.shows("0.00 points / 166.67 points")
    assert.isNotNull(document.querySelector('button[aria-label="Edit Domain project cap"]'))
    assert.isNull(document.querySelector("#cap-project"))
    assert.notInclude(checkout.text(), "Add domain funds")
    assert.strictEqual(document.querySelector('[aria-label="Total points remaining"]')?.textContent, "0.00 points")
    await clickButton("Request refund")
    await checkout.shows("Stripe will return $12.34")
    await clickButton("Cancel")

    const project = checkout.srv.domainProject
    const path = `/tidewater/${project}/ship/web`
    const funded = { ...initialWallet, made: true, cap: 20000, projectCap: 10000, balance: 3500 }
    const registrar = { kind: "domainRegistrar", sandbox: true }
    const update = (state: typeof funded, ...rows: ReadonlyArray<unknown>) => act(() => checkout.srv.publish(`org:${org}/billing/`, state, [
      { kind: "walletRefunds", organizationActive: true, refundableCents: state.domainHold ? 0 : state.balance }, ...rows,
    ]))
    const defaults = { kind: "projectBudget", project: "", spent: 0, cap: 6000, held: 0 }
    const budget = { ...defaults, project, spent: 120, cap: 1200, held: 180 }
    update({ ...funded, spent: 120, projectSpent: 120, domainHold: 180 }, registrar, defaults, budget)
    await checkout.shows("10.00 points / 40.00 points")
    await checkout.shows("Includes 6.00 points reserved for a domain.")
    await checkout.shows("0.00 points / 200.00 points")
    assert.notInclude(checkout.text(), "Edit shared limit")
    const editDomainCap = async () => {
      const edit = await waitForUi(() => document.querySelector<HTMLButtonElement>('button[aria-label="Edit Domain project cap"]') ?? assert.fail("no project cap editor"))
      assert.strictEqual(edit.dataset.quint, "changeProjectCap")
      act(() => edit.click())
      await checkout.shows("Domain project spend cap")
      return waitForUi(() => document.querySelector<HTMLInputElement>("#cap-amount") ?? assert.fail("no project cap"))
    }
    const projectCap = await editDomainCap()
    assert.strictEqual(projectCap.value, "40.00")
    setInput(projectCap, "9.99")
    await clickButton("Save cap")
    await checkout.shows("The cap must cover current usage and the pending domain order.")
    const projectCapCalls = () => checkout.srv.toolCalls.filter((call) => call.tool === "billing_changeProjectCap")
    assert.isEmpty(projectCapCalls())
    setInput(projectCap, "11")
    await clickButton("Save cap")
    await checkout.shows("10.00 points / 11.00 points")
    await waitForUi(() => assert.isNull(document.querySelector("#cap-amount")))
    assert.deepStrictEqual(projectCapCalls().map((call) => call.input), [{ org, project, cap: 330 }])
    assert.include(checkout.text(), "0.00 points / 200.00 points")
    assert.include(checkout.text(), "Cap 666.67 points")
    update({ ...funded, spent: 30, projectSpent: 30 }, registrar, { ...defaults, spent: 30 })
    await checkout.shows("Earlier usage could not be assigned to a project.")
    assert.strictEqual(checkout.text().split("Edit shared limit").length, 2)
    setInput(await editDomainCap(), "201")
    await clickButton("Save cap")
    await checkout.shows("Enter at most 200.00 points while usage is shared.")
    await clickButton("Cancel")
    await waitForUi(() => assert.isNull(document.querySelector("#cap-amount")))
    setInput(await editDomainCap(), "50")
    const setRole = (role: "Admin" | "Owner") => act(() => checkout.srv.publish(`org:${org}/identity/mara`, {
      role, name: "Tidewater Studio", phase: "Active", suspended: false, daysDeleted: 0,
    }))
    setRole("Admin")
    await waitForUi(() => assert.isNull(document.querySelector("#cap-amount")))
    assert.include(checkout.text(), "Project spend caps")
    assert.notInclude(checkout.text(), "Edit shared limit")
    assert.isNull(document.querySelector('[data-quint="changeProjectCap"]'))
    setRole("Owner")
    await waitForUi(() => assert.isNotNull(document.querySelector('[data-quint="changeProjectCap"]')))
    assert.lengthOf(projectCapCalls(), 1)
    const setProjectCap = (cap: number) => update({ ...funded, spent: 120, projectSpent: 120 }, registrar, defaults, { ...budget, cap, held: 0 })
    setProjectCap(330)
    await checkout.shows("4.00 points / 11.00 points")
    setInput(await editDomainCap(), "27.67")
    await clickButton("Save cap")
    await checkout.shows("4.00 points / 27.67 points")
    assert.deepStrictEqual(projectCapCalls()[1]?.input, { org, project, cap: 830 })
    const raises = () => checkout.srv.toolCalls.filter((call) => call.tool === "billing_approveProjectCapRaise")
    const requestRaise = async () => {
      const input = await editDomainCap()
      setInput(input, "44.37")
      await clickButton("Continue to approval")
      await checkout.shows("Approve with passkey")
      assert.isTrue(input.readOnly)
      return raises().at(-1) ?? assert.fail("missing project cap approval")
    }
    const staleRaise = await requestRaise()
    assert.deepStrictEqual(staleRaise.input, { org, project, previousCap: 830, cap: 1331 })
    await checkout.shows("Raising the cap from 27.67 points to 44.37 points requires a passkey.")
    setProjectCap(800)
    await waitForUi(() => assert.isNull(document.querySelector("#cap-amount")))
    const freshRaise = await requestRaise()
    assert.notStrictEqual(freshRaise.idem, staleRaise.idem)
    assert.deepStrictEqual(freshRaise.input, { org, project, previousCap: 800, cap: 1331 })
    await clickButton("Approve with passkey")
    await checkout.shows("Domain project cap set to 44.37 points")
    assert.deepStrictEqual(raises(), [staleRaise, freshRaise, { ...freshRaise, ask: checkout.srv.checkoutAsk() }])
    await clickButton("Cap 666.67 points")
    setInput(await waitForUi(() => document.querySelector<HTMLInputElement>("#cap-amount") ?? assert.fail("no workspace cap")), "700")
    await clickButton("Continue to approval")
    await checkout.shows("Approve with passkey")
    const orgRaises = () => checkout.srv.toolCalls.filter((call) => call.tool === "billing_approveCapRaise")
    const orgRaise = orgRaises()[0] ?? assert.fail("missing workspace cap approval")
    assert.deepStrictEqual(orgRaise.input, { org, previousCap: 20000, cap: 21000 })
    await clickButton("Approve with passkey")
    await checkout.shows("Organization cap set to 700.00 points")
    assert.deepStrictEqual(orgRaises(), [orgRaise, { ...orgRaise, ask: checkout.srv.checkoutAsk() }])
    update({ ...funded, domainHold: 180 }, registrar, { ...defaults, held: 180 })
    const editShared = async (value: string) => {
      await clickButton("Edit shared limit")
      await checkout.shows("Shared project spend cap")
      setInput(document.querySelector<HTMLInputElement>("#cap-amount") ?? assert.fail("no shared cap"), value)
    }
    await editShared("201")
    await clickButton("Save cap")
    await checkout.shows("Projects share a limit of 201.00 points")
    assert.deepStrictEqual(projectCapCalls().at(-1)?.input, { org, cap: 6030 })
    await editShared("220")
    await clickButton("Continue to approval")
    await checkout.shows("Approve with passkey")
    const sharedRaise = raises().at(-1) ?? assert.fail("missing shared cap approval")
    assert.deepStrictEqual(sharedRaise.input, { org, previousCap: 6030, cap: 6600 })
    await clickButton("Approve with passkey")
    await checkout.shows("Shared project cap set to 220.00 points")
    assert.deepStrictEqual(raises().at(-1), { ...sharedRaise, ask: checkout.srv.checkoutAsk() })
    update(funded, registrar, pilot)
    act(() => navigate(path))
    await checkout.lands(path)
    await checkout.shows("Publish this project to production before linking a domain.")
    const openChat = document.querySelector<HTMLAnchorElement>('[aria-label="Production"] a')
    assert.strictEqual(openChat?.pathname, `/${org}/${project}/chat`)
    assert.isNull(document.querySelector("#ship-domain"))
    assert.isNull(document.querySelector("#domain-search"))
    update(funded, registrar)
    await checkout.shows("Register a domain")
    const search = await waitForUi(() => document.querySelector<HTMLInputElement>("#domain-search") ?? assert.fail("no sandbox registration search"))
    assert.strictEqual(document.querySelector('[aria-label="Domains"], [aria-label="Domain registration"]')?.getAttribute("aria-label"), "Domains")
    setInput(search, "https://app.example.net/")
    assert.isTrue(search.form?.querySelector("button")?.disabled)
    for (const [hostname, reason, outcome] of [
      ["app.example.net", "domain_unavailable", "unavailable for registration"],
      ["slopstack.app", "extension_not_supported_via_api", "unavailable in the sandbox"],
      ["slop-test.co.uk", "requires_contact_details", "requires additional details"],
    ] as const) {
      setInput(search, hostname)
      await clickButton("Check price")
      await checkout.shows("Waiting for the registrar")
      update(funded, registrar, {
        kind: "domainOrder", org, project, hostname, orderId: checkout.srv.domainOrder(), sandbox: true, status: "unavailable", reason,
      })
      await checkout.shows(outcome)
      assert.isNull(document.querySelector("#registration-terms"))
    }
    setInput(search, " Slop-Test.COM.CO ")
    await clickButton("Check price")
    await checkout.shows("Waiting for the registrar")
    const query = { org, project, hostname: "slop-test.com.co" }
    assert.deepStrictEqual(checkout.srv.toolCalls.filter(({ tool }) => tool === "billing_quoteDomain").at(-1)?.input, query)
    const order = { ...query, orderId: checkout.srv.domainOrder(), sandbox: true }
    const offer = { ...order, registrationCents: 1143, holdCredits: 1143, renewalCents: 1399, expiresAt: Date.now() + 600000 }
    const quoted = { kind: "domainOrder", ...offer, status: "quoted", backedCredits: funded.balance }
    update(funded, registrar, { ...quoted, project: ids.make("ProjectId") }, { ...quoted, sandbox: false }, { kind: "domainOrder", ...order, status: "requested" })
    await checkout.shows("Checking availability")
    assert.isNull(document.querySelector("#registration-terms"))
    update(funded, registrar, { ...quoted, expiresAt: Date.now() - 1000 })
    await checkout.shows("This quote expired")
    update(funded, registrar, { ...quoted, holdCredits: undefined })
    await checkout.shows("verify the original Stripe payments")
    assert.isNull(document.querySelector("#registration-terms"))
    update({ ...funded, balance: 100 }, registrar, { ...quoted, backedCredits: 100 })
    await checkout.shows("Add domain funds in Billing")
    const paymentLink = document.querySelector<HTMLAnchorElement>('a[target="_blank"][href$="/billing"]')
    assert.strictEqual(paymentLink?.pathname, `/${org}/billing`)
    act(() => checkout.srv.publish(`org:${org}/billing/`, funded, [
      { kind: "walletRefunds", organizationActive: true, refundableCents: funded.balance - 1 }, registrar, { ...quoted, backedCredits: funded.balance - 1 },
    ]))
    await checkout.shows("verify the original Stripe payments")
    assert.isNull(document.querySelector("#registration-terms"))
    update({ ...funded, balance: 0, cap: 200 }, registrar, { ...quoted, backedCredits: 0 })
    await checkout.shows("spending caps")
    assert.isNull(document.querySelector('a[target="_blank"][href$="/billing"]'))
    update({ ...funded, projectCap: 100 }, registrar, quoted)
    await checkout.shows("spending caps")
    assert.isNull(document.querySelector("#registration-terms"))
    const neighbor = { ...budget, project: ids.make("ProjectId"), spent: 1200, held: 0 }
    const activeWallet = { ...funded, buildsPaused: false, spent: 1200, projectSpent: 1200, projectCap: defaults.cap }
    update({ ...activeWallet, projectCap: 1200 }, registrar, quoted, defaults, neighbor)
    await waitForUi(() => assert.isNotNull(document.querySelector("#registration-terms")))
    const cappedProject = "This project reached its spending cap."
    assert.notInclude(checkout.text(), cappedProject)
    update(activeWallet, registrar, quoted, defaults, { ...neighbor, project })
    await checkout.shows(cappedProject)
    assert.isNull(document.querySelector("#registration-terms"))
    update({ ...activeWallet, spent: 120, projectSpent: 120 }, registrar, quoted, defaults, { ...budget, held: 0 })
    await waitForUi(() => assert.notInclude(checkout.text(), cappedProject))
    assert.include(checkout.text(), "spending caps")
    assert.isNull(document.querySelector("#registration-terms"))
    update(funded, registrar, quoted)
    const terms = () => document.querySelector<HTMLButtonElement>("#registration-terms") ?? assert.fail("no terms")
    await waitForUi(terms)
    assert.include(checkout.text(), "$11.43")
    assert.include(checkout.text(), "$13.99")
    const reservations = () => checkout.srv.toolCalls.filter(({ tool }) => tool === "billing_reserveDomain")
    const approvalDisabled = () => [...document.querySelectorAll("button")].find((button) => button.textContent === "Continue to approval")?.disabled
    assert.isTrue(approvalDisabled())
    act(() => terms().click())
    update(funded, registrar, { ...quoted, renewalCents: 1499 })
    await checkout.shows("$14.99")
    assert.isTrue(approvalDisabled())
    assert.isEmpty(reservations())
    act(() => terms().click())
    await clickButton("Continue to approval")
    await checkout.shows("Approve with passkey")
    const reserve = reservations()[0] ?? assert.fail("no reserve request")
    assert.deepStrictEqual(reserve.input, { ...offer, renewalCents: 1499, acceptedTerms: true })
    assert.isDefined(ids.parse("IdemKey", reserve.idem))
    assert.isUndefined(reserve.ask)
    await clickButton("Approve with passkey")
    await checkout.shows("Order submitted")
    assert.deepStrictEqual(reservations(), [reserve, { ...reserve, ask: checkout.srv.checkoutAsk() }])
    assert.notInclude(checkout.text(), "Sandbox registration confirmed")
    const held = { ...funded, domainHold: offer.holdCredits, balance: funded.balance - offer.holdCredits }
    const reserved = { ...quoted, renewalCents: 1499, approvedAt: Date.now(), status: "reserved" }
    update(held, registrar, reserved)
    await checkout.shows("Wallet hold placed")
    update(held, registrar, { ...reserved, status: "checking" })
    await checkout.shows("Awaiting registrar confirmation")
    act(() => navigate("/tidewater/billing"))
    await checkout.shows("38.10 points of the spending cap")
    await clickButton("View domain order")
    await checkout.shows(`Order ${reserved.orderId}`)
    assert.include(checkout.text(), "Project Domain project")
    assert.include(checkout.text(), "Awaiting registrar confirmation")
    assert.isNotNull(document.querySelector('[aria-label="Copy domain order ID"]'))
    setRole("Admin")
    await waitForUi(() => assert.notInclude(checkout.text(), reserved.orderId))
    assert.notInclude(checkout.text(), "View domain order")
    setRole("Owner")
    await checkout.shows("View domain order")
    update(held, registrar, { ...reserved, org: ids.make("OrgId") })
    await waitForUi(() => assert.notInclude(checkout.text(), "View domain order"))
    update(held, registrar, reserved)
    await checkout.shows("View domain order")
    update(held, registrar, reserved, { ...reserved, orderId: ids.make("IdemKey") })
    await waitForUi(() => assert.notInclude(checkout.text(), "View domain order"))
    update(held, registrar, reserved)
    await checkout.shows("View domain order")
    update(held, registrar, { ...reserved, holdCredits: offer.holdCredits + 1 })
    await waitForUi(() => assert.notInclude(checkout.text(), "View domain order"))
    assert.notInclude(checkout.text(), "Request refund")
    assert.notInclude(checkout.text(), "Add domain funds")
    const capCalls = () => checkout.srv.toolCalls.filter((call) => call.tool === "billing_changeCap")
    const previous = capCalls().length
    await clickButton("Cap 666.67 points")
    setInput(document.querySelector<HTMLInputElement>("#cap-amount") ?? assert.fail("Missing cap"), "38")
    await clickButton("Save cap")
    await checkout.shows("The cap must cover current usage and the pending domain order.")
    assert.strictEqual(capCalls().length, previous)
    await clickButton("Cancel")
    update(held, { ...reserved, status: "review" })
    act(() => navigate(path))
    await checkout.shows("Support review needed")
    assert.isNull(document.querySelector("#domain-search"))
    const settled = { ...held, domainHold: 0, spent: offer.holdCredits, projectSpent: offer.holdCredits, cashSpent: offer.holdCredits }
    const registered = { ...reserved, status: "registered" }
    update(settled, registrar, registered)
    await checkout.shows("Waiting for a complete registration receipt")
    assert.notInclude(checkout.text(), "Sandbox registration confirmed")
    update(settled, registrar, { ...registered, expiresOn: "2031-04-01" }, {
      ...reserved, orderId: ids.make("IdemKey"), hostname: "retired.net", status: "released",
    })
    await checkout.shows("Sandbox registration confirmed")
    assert.include(checkout.text(), "2031-04-01")
    assert.include(checkout.text(), "The wallet hold was released")
    assert.notInclude(checkout.text(), "Funds remain reserved")
    const next = document.querySelector<HTMLInputElement>("#domain-search") ?? assert.fail("no next domain search")
    setInput(next, order.hostname)
    assert.isTrue(next.form?.querySelector("button")?.disabled)
    setInput(next, "retired.net")
    assert.isFalse(next.form?.querySelector("button")?.disabled)
    assert.strictEqual(reservations().length, 2)

    act(() => checkout.srv.publish(`org:${org}/identity/mara`, { name: "Tidewater Studio", role: "Admin", phase: "Active", suspended: false, daysDeleted: 0 }))
    update(funded, pilot)
    await waitForUi(() => assert.isNull(document.querySelector("#domain-search")))
    act(() => checkout.srv.publish(`org:${org}/identity/mara`, { name: "Tidewater Studio", role: "Billing", phase: "Active", suspended: false, daysDeleted: 0 }))
    await checkout.shows("Live purchase")
    const liveSearch = document.querySelector<HTMLInputElement>("#domain-search") ?? assert.fail("no pilot search")
    setInput(liveSearch, "slop-test.new")
    await clickButton("Check price")
    await checkout.shows("Waiting for the registrar")
    update(funded, pilot, {
      kind: "domainOrder", org, project, hostname: "slop-test.new", orderId: checkout.srv.domainOrder(),
      sandbox: false, status: "unavailable", reason: "extension_not_supported_via_api",
    })
    await checkout.shows("only in its dashboard")
    assert.isNull(document.querySelector("#registration-terms"))
    setInput(liveSearch, "SlopStack.App")
    await clickButton("Check price")
    await checkout.shows("Waiting for the registrar")
    const liveOrder = {
      ...order, hostname: "slopstack.app", sandbox: false, orderId: checkout.srv.domainOrder(),
      registrationCents: 2500, holdCredits: 3750, renewalCents: 2999, expiresAt: Date.now() + 600000,
    }
    assert.notStrictEqual(liveOrder.orderId, order.orderId)
    const liveQuote = { kind: "domainOrder", ...liveOrder, status: "quoted", backedCredits: 3750 }
    update(funded, pilot, { ...liveQuote, sandbox: true }, { ...liveQuote, registrationCents: 2501 })
    await checkout.shows("exceeds the $25.00 first-year limit")
    assert.isNull(document.querySelector("#registration-terms"))
    const bonus = { ...funded, balance: 0, domainCash: 3750 }
    const refreshQuote = (state: typeof funded, refundableCents: number, holdCredits: number) =>
      act(() => checkout.srv.publish(`org:${org}/billing/`, state, [
        { kind: "walletRefunds", organizationActive: true, refundableCents }, pilot,
        { ...liveQuote, backedCredits: state.balance + state.domainCash, holdCredits },
      ]))
    refreshQuote({ ...bonus, projectCap: 3749 }, 2500, 3750)
    await checkout.shows("spending caps")
    assert.isNull(document.querySelector("#registration-terms"))
    refreshQuote({ ...bonus, domainCash: 3000 }, 2000, 3750)
    await checkout.shows("Add domain funds in Billing")
    assert.isNull(document.querySelector("#registration-terms"))
    refreshQuote(funded, 3500, 2500)
    await waitForUi(terms)
    assert.include(checkout.text(), "$29.99")
    assert.include(checkout.text(), "Eliza Labs Inc")
    assert.include(checkout.text(), "real $25.00 wallet hold")
    assert.include(checkout.text(), "No automatic renewal")
    assert.isTrue(approvalDisabled())
    act(() => terms().click())
    await waitForUi(() => assert.isFalse(approvalDisabled()))
    await clickButton("Continue to approval")
    await checkout.shows("Approve $25.00 purchase with passkey")
    const stale = reservations()[2] ?? assert.fail("no initial challenge")
    const staleAsk = checkout.srv.checkoutAsk()
    refreshQuote(bonus, 2500, 3750)
    await waitForUi(() => assert.isTrue(approvalDisabled()))
    assert.strictEqual(reservations().length, 3)
    act(() => terms().click())
    await clickButton("Continue to approval")
    await checkout.shows("Approve $25.00 purchase with passkey")
    const liveReserve = reservations()[3] ?? assert.fail("no pilot challenge")
    assert.deepStrictEqual(liveReserve.input, { ...liveOrder, acceptedTerms: true })
    assert.isDefined(ids.parse("IdemKey", liveReserve.idem))
    assert.notStrictEqual(liveReserve.idem, stale.idem)
    assert.notStrictEqual(checkout.srv.checkoutAsk(), staleAsk)
    assert.isUndefined(liveReserve.ask)
    await clickButton("Approve $25.00 purchase with passkey")
    await checkout.shows("Order submitted")
    assert.deepStrictEqual(reservations().slice(3), [liveReserve, { ...liveReserve, ask: checkout.srv.checkoutAsk() }])
    assert.notInclude(checkout.text(), "Domain registered")
    const pending = { ...liveQuote, approvedAt: Date.now(), status: "checking" }
    update({ ...bonus, domainCash: 0, domainCashHeld: liveOrder.holdCredits, domainHold: liveOrder.holdCredits }, pilot, pending)
    await checkout.shows("Awaiting registrar confirmation")
    assert.isNull(document.querySelector("#domain-search"))
    await clickButton("View domain order")
    await checkout.shows("Pending domain order")
    const receipt = document.querySelector('[role="dialog"]')?.textContent ?? ""
    assert.include(receipt, project)
    assert.include(receipt, pending.orderId)
    assert.notInclude(receipt, "Domain project")
    const paid = { ...bonus, domainCash: 0, spent: liveOrder.holdCredits, projectSpent: liveOrder.holdCredits, cashSpent: liveOrder.holdCredits }
    const confirmed = { ...pending, status: "registered", expiresOn: "2031-05-01" }
    update(paid, pilot, confirmed)
    await checkout.shows("Domain registered. Set up DNS separately.")
    assert.notInclude(checkout.text(), "Pending domain order")
    assert.notInclude(checkout.text(), "View domain order")
    assert.isNull(document.querySelector("#domain-search"))
    update(paid, pilot, { ...confirmed, project: ids.make("ProjectId") })
    await waitForUi(() => assert.notInclude(checkout.text(), "Domain registered. Set up DNS separately."))
    assert.include(checkout.text(), "used its one live registration")
    assert.isNull(document.querySelector("#domain-search"))
    act(() => navigate("/tidewater/billing"))
    await checkout.lands("/tidewater/billing")
    await checkout.shows("Refundable cash")
    await checkout.shows("used its one live registration")
    assert.notInclude(checkout.text(), "Add domain funds")
    await checkout.shows("Wallet share of spending125.00 points")
    assert.notInclude(checkout.text(), "Cash value of wallet share")
    assert.notInclude(checkout.text(), "Usage paid from wallet")
    const statement = (state: typeof paid, cashBonusSpent: number) => act(() => checkout.srv.publish(`org:${org}/billing/`, state, [
      { kind: "walletRefunds", organizationActive: true, refundableCents: state.balance, cashBonusSpent, domainBonusSpent: cashBonusSpent },
      pilot, { ...confirmed, holdCredits: state.cashSpent },
    ]))
    statement(paid, 1250)
    await checkout.shows("Cash value of wallet share$25.00")
    assert.strictEqual(document.querySelector('[aria-label="Total points remaining"]')?.textContent, "0.00 points")
    assert.deepStrictEqual(amounts(), [["125.00 points", "0.00 points", "125.00 points"]])
    const mixed = { ...paid, balance: 2000, spent: 3000, projectSpent: 3000, cashSpent: 3000 }
    statement(mixed, 500)
    await checkout.shows("Wallet share of spending100.00 points")
    assert.include(checkout.text(), "Cash value of wallet share$25.00")
    assert.strictEqual(document.querySelector('[aria-label="Total points remaining"]')?.textContent, "66.67 points")
    statement(mixed, 3001)
    await waitForUi(() => assert.notInclude(checkout.text(), "Cash value of wallet share"))
  } finally {
    redirect.mockRestore()
  }
  await checkout.close()

  const payer = await mountLoopback("/tidewater", { signedIn: false, role: "Billing", checkoutOrg: org, needsPasskey: true })
  const payerProject = payer.srv.domainProject
  const payerLink = `/tidewater/${payerProject}/ship/web`
  act(() => navigate(`/%2F%2Fother.example/${payerProject}/ship/web`))
  const payerEmail = await waitForUi(() => document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("no email field"))
  setInput(payerEmail, "mara@tidewater.example")
  await clickButton("Email me a link")
  await clickButton("Back")
  act(() => navigate(`${payerLink}?back=https%3A%2F%2Fother.example#ignore`))
  await clickButton("Email me a link")
  await clickButton("Back")
  await payer.throughProvider("GitHub")
  await payer.shows("140.00 points")
  assert.deepStrictEqual(payer.srv.signInReturns, ["/", payerLink, payerLink])
  assert.isNull(document.querySelector('[aria-label="Production"]'))
  act(() => navigate("/tidewater"))
  await payer.shows("Owners, Admins and Developers start them.")
  await clickButton("Add domain funds")
  const sandboxAmount = await waitForUi(() => document.querySelector<HTMLInputElement>("#topup-amount") ?? assert.fail("missing sandbox deposit"))
  setInput(sandboxAmount, "30")
  await payer.shows("Stripe will simulate a $30.00 deposit")
  assert.isFalse(sandboxAmount.form?.querySelector<HTMLButtonElement>("button[type=submit]")?.disabled)
  await clickButton("Cancel")
  assert.isNull(document.querySelector('[aria-label="New project"]'))
  act(() => {
    payer.srv.publish(`org:${org}/billing/`, { ...initialWallet, made: true, balance: 4200, projectCap: 6000 }, [
      { kind: "domainRegistrar", sandbox: true },
    ])
    navigate(payerLink)
  })
  await payer.shows("Register a domain")
  assert.include(payer.text(), payerProject)
  assert.isNull(document.querySelector('[aria-label="Production"]'))
  act(() => navigate("/tidewater/billing"))
  await payer.lands("/tidewater/billing")
  await payer.shows("Project spend caps")
  assert.notInclude(payer.text(), "Domain project")
  assert.notInclude(payer.text(), payerProject)
  const capProject = document.querySelector<HTMLInputElement>("#cap-project") ?? assert.fail("no project ID field")
  setInput(capProject, "prj_bad")
  await payer.shows("Enter the full project ID")
  assert.isNull(document.querySelector('[data-quint="changeProjectCap"]'))
  setInput(capProject, ` ${payerProject} `)
  const editNewCap = async () => {
    await clickButton("Edit cap")
    const input = await waitForUi(() => document.querySelector<HTMLInputElement>("#cap-amount") ?? assert.fail("missing inherited cap"))
    assert.strictEqual(input.value, "200.00")
    return input
  }
  setInput(await editNewCap(), "220")
  await clickButton("Continue to approval")
  await payer.shows("Add a passkey to approve this")
  assert.deepStrictEqual(payer.srv.toolCalls.find((call) => call.tool === "billing_approveProjectCapRaise")?.input,
    { org, project: payerProject, previousCap: 6000, cap: 6600 })
  await clickButton("Cancel")
  await waitForUi(() => assert.isNull(document.querySelector("#cap-amount")))
  setInput(await editNewCap(), "50")
  await clickButton("Save cap")
  await payer.shows("This project is listed below.")
  await payer.shows("0.00 points / 50.00 points")
  assert.deepStrictEqual(payer.srv.toolCalls.filter((call) => call.tool === "billing_changeProjectCap").map((call) => call.input),
    [{ org, project: payerProject, cap: 1500 }])
  assert.lengthOf(document.querySelectorAll('[data-quint="changeProjectCap"]'), 1)
  assert.notInclude(payer.text(), "Domain project")
  assert.strictEqual(document.querySelector('[data-quint="changeProjectCap"]')?.getAttribute("aria-label"), `Edit ${payerProject} cap`)
  await clickButton("Add domain funds")
  await waitForUi(() => assert.isNotNull(document.querySelector("#topup-amount")))
  const openCheckout = vi.spyOn(window.location, "assign").mockImplementation(() => undefined)
  try {
    await clickButton("Continue to Stripe")
    await clickButton("Add a passkey to approve this")
    const calls = () => payer.srv.toolCalls.filter(({ tool }) => tool === "billing_topUp")
    const first = calls()[0] ?? assert.fail("missing wallet approval")
    assert.deepStrictEqual(first.input, { org, amount: 1000, purpose: "domain" })
    assert.isUndefined(first.ask)
    assert.isEmpty(openCheckout.mock.calls)
    await clickButton("Approve with passkey")
    await waitForUi(() => assert.deepStrictEqual(openCheckout.mock.calls, [[payer.srv.checkoutUrl]]))
    assert.deepStrictEqual(calls(), [first, { ...first, ask: payer.srv.checkoutAsk() }])
  } finally {
    openCheckout.mockRestore()
  }
  await payer.close()

  const dev = await mountLoopback("/tidewater/billing", { role: "Developer" })
  await dev.shows("Billing is only visible to Owners, Admins, and Billing members.")
  assert.isNull(document.querySelector('header a[href$="/billing"]'))
  await dev.close()
}, journeyTimeout)

it(`Journey 9 — A recorded deal key leaves the paid seat, price and wallet unchanged (spec/keys/index.md, "Story: Redeem a key"; spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Try before paying")`, async () => {
  const page = await mountLoopback("/tidewater/billing", { role: "Billing" })
  await page.shows("Add domain funds")
  const paidThrough = Date.now() + 30 * 86400000
  act(() => page.srv.publish("org:tidewater/billing/", {
    ...initialWallet, made: true, paidFor: 1, paidThroughMs: paidThrough, planCharged: 2500, included: 500, balance: 4250,
    trialGranted: true, trialCredit: 225, trialDays: 12, cap: 5000,
  }, [{
    kind: "builderPlan", revision: 10, seats: [{ person: "devon", name: "Devon Brooks", covered: true }],
    renewing: 1, phase: "ready", paidThrough,
  }, { kind: "walletRefunds", refundableCents: 2833 }]))
  await page.shows("Trial points remaining · 12d left7.50 points")
  const meter = document.querySelector('header a[href$="/billing"]') ?? assert.fail("missing spending meter")
  const label = meter.getAttribute("aria-label") ?? ""
  assert.include(label, "monthly cap 166.67 points, 7.50 points left in trial, 12 trial days left")
  assert.strictEqual(meter.getAttribute("title"), label)
  const checkBilling = () => {
    assert.strictEqual(document.querySelector('[aria-label="Refundable cash"]')?.textContent, "$28.33")
    assert.strictEqual(document.querySelector('[aria-label="Wallet balance"]')?.textContent, "141.67 points")
    assert.include(page.text(), "Included points remaining16.67 points")
    assert.include(page.text(), "Currently renewing · 1$25.00/mo")
    assert.strictEqual(document.querySelector('output[aria-label="Paid access for Devon Brooks"]')?.textContent, "Active")
    assert.isNull(document.querySelector('input[aria-label="Deal key"]'))
    assert.notInclude(page.text(), "Redeem key")
    assert.notInclude(page.text(), "Remove key")
    assert.isFalse(page.srv.toolCalls.some(({ tool }) => tool.startsWith("keys_")))
  }
  checkBilling()
  act(() => page.srv.publish("org:tidewater/keys/", { held: true, kind: "Percent", percent: 50, allowance: 0, label: "Launch promo" }))
  await page.shows("No discount has been verified")
  assert.notInclude(page.text(), "Launch promo")
  assert.notInclude(page.text(), "50% off")
  checkBilling()
  act(() => page.srv.publish("org:tidewater/keys/", { held: false }))
  await waitForUi(() => assert.notInclude(page.text(), "deal key on record"))
  assert.notInclude(page.text(), "No discount has been verified")
  checkBilling()
  const channel = "org:tidewater/keys/"
  const position = page.srv.position()
  act(() => page.srv.publish(channel, { held: true }, [], position))
  await page.shows("No discount has been verified")
  checkBilling()
  act(() => page.srv.publish(channel, { held: false }, [], position))
  await waitForUi(() => assert.notInclude(page.text(), "deal key on record"))
  checkBilling()
  await page.close()
}, journeyTimeout)

it(`Journey 10 — Leaving: GitHub sync, Export archive, Delete & Restore project, #closed org recovery, ?invite= acceptance and revocation (spec/projects/index.md, "Story: Keep my work mine"; spec/identity/index.md, "Story: Close the organization"; spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Remove someone completely")`, async () => {
  const projectList = Promise.withResolvers<void>()
  const page = await mountLoopback("/tidewater/harbor/settings/code", { projectListReady: projectList.promise })
  try {
    await page.shows("git clone https://slop.example/tidewater/harbor.git")
    await clickButton("History")
    await clickButton("Export source")
    await waitForUi(() => assert.isTrue(page.srv.toolCalls.some((c) => c.tool === "projects_exportProject")))
    await page.shows("harbor-export.tar.gz")
    assert.equal(document.querySelector("a[download]")?.getAttribute("href"), "/api/v1/git/archive?grant=two")
    assert.notInclude(page.text(), "Fieldnotes")
  } finally {
    projectList.resolve()
  }
  await page.shows("Fieldnotes")
  assert.include(page.text(), "harbor-export.tar.gz")
  page.srv.publish("org:tidewater/identity/", { phase: "Deleted", suspended: false, daysDeleted: 1 })
  page.srv.publish("org:tidewater/identity/mara", { name: "Tidewater Studio", role: "Owner", phase: "Deleted", suspended: false, daysDeleted: 1 })
  act(() => navigate("/#closed"))
  await page.shows("Your organizations are closed")
  await clickButton("Restore organization")
  await waitForUi(() => assert.isTrue(page.srv.toolCalls.some((c) => c.tool === "identity_restore")))
  await page.lands("/tidewater")

  act(() => navigate("/signin?invite=inv-99"))
  await page.shows("Accept invitation")
  await page.shows("Harbor Group")
  await clickButton("Accept invite")
  await page.lands(`/${page.srv.joinedOrg.id}`)
  await page.shows("Marina scheduling")
  assert.notInclude(page.text(), "Harbor Booking")
  act(() => navigate("/account"))
  const leaveOrg = async (name: string) => {
    const button = await waitForUi(() => document.querySelector<HTMLButtonElement>(`button[aria-label="Leave ${name}"]`) ?? assert.fail("No leave button"))
    act(() => button.click())
    await waitForUi(() => assert.include(document.querySelector('[role="dialog"]')?.textContent ?? "", "Your account stays active."))
    await clickButton("Leave organization")
  }
  await leaveOrg("Harbor Group")
  await page.lands("/tidewater")
  act(() => navigate("/account"))
  await leaveOrg("Tidewater Studio")
  await page.shows("Make another member an Owner before you leave.")
  assert.isNull(document.querySelector('button[aria-label="Leave Harbor Group"]'))
  assert.strictEqual(page.here(), "/account")
  clickLink("Open Team")
  await page.lands("/tidewater/team")
  await page.close()

  const billing = await mountLoopback("/account", { role: "Billing", checkoutOrg: ids.make("OrgId") })
  await leaveOrg("Tidewater Studio")
  await billing.lands("/signin?mode=in")
  await billing.shows("Sign in with passkey")
  act(() => navigate("/account"))
  await billing.shows("Sign in with passkey")
  assert.isNull(document.querySelector('button[aria-label="Leave Tidewater Studio"]'))
  await billing.close()

  const closed = { id: ids.make("OrgId"), name: "Old Dock", slug: "old-dock" }
  const open = { id: ids.make("OrgId"), name: "New Dock", slug: "new-dock" }
  for (const billingOrgs of [[closed, open], [closed]]) {
    const member = await mountLoopback("/account", { role: "Developer", checkoutOrg: ids.make("OrgId"), billingOrgs })
    act(() => member.srv.publish(`org:${closed.id}/identity/mara`, { name: closed.name, role: "Billing", phase: "Deleted", suspended: false, daysDeleted: 1 }))
    await member.shows("Closed · Review")
    assert.isNull(document.querySelector('button[aria-label="Leave Old Dock"]'))
    assert.strictEqual(document.querySelector(`a[href="/account/closed?org=${closed.id}"]`)?.textContent, "Closed · Review")
    await leaveOrg("Tidewater Studio")
    if (billingOrgs.includes(open)) await member.lands(`/${open.id}`)
    else {
      await member.lands("/signin?mode=in")
      act(() => navigate("/account"))
      await member.shows("Sign in with passkey")
    }
    await member.close()
  }

  const invitation = "/signin?invite=inv-99"
  const guest = await mountLoopback(invitation, { signedIn: false, interruptAcceptance: true })
  const email = await waitForUi(() => document.querySelector<HTMLInputElement>('input[aria-label="Email"]') ?? assert.fail("no email field"))
  setInput(email, "mara@tidewater.example")
  await clickButton("Email me a link")
  await clickButton("Back")
  await guest.throughProvider("Google")
  await guest.shows("Harbor Group")
  assert.deepStrictEqual(guest.srv.signInReturns, [invitation, invitation])
  assert.strictEqual(guest.here(), invitation)
  await clickButton("Sign out")
  await clickButton("Sign in with passkey")
  await guest.shows("Harbor Group")
  assert.strictEqual(guest.here(), invitation)
  await clickButton("Accept invite")
  await guest.shows("Your account already has access to")
  assert.strictEqual(guest.here(), invitation)
  await clickButton("Open Harbor Group")
  await guest.lands(`/${guest.srv.joinedOrg.id}`)
  await guest.shows("Marina scheduling")
  act(() => navigate("/tidewater"))
  await guest.shows("Harbor Booking")
  guest.srv.removeMembership("tidewater")
  await clickButton("Your projects")
  await guest.lands(`/${guest.srv.joinedOrg.id}?missing=org`)
  await guest.shows("Marina scheduling")
  assert.notInclude(guest.text(), "Harbor Booking")
  guest.srv.removeMembership(guest.srv.joinedOrg.id)
  await guest.shows("Name your organization")
  assert.notInclude(guest.text(), "Marina scheduling")
  await guest.close()

  const org = ids.make("OrgId")
  const owner = await mountLoopback(`/${org}`, { checkoutOrg: org, needsPasskey: true })
  const project = owner.srv.domainProject
  const settings = `/${org}/${project}/settings`
  await owner.shows("Domain project")
  act(() => navigate(`${settings}/code`))
  await owner.shows("Connect GitHub App")
  assert.notInclude(document.querySelector('[aria-label="Project settings sections"]')?.textContent ?? assert.fail("Missing settings tabs"), "Machines")
  act(() => navigate(`${settings}/machines`))
  await owner.shows("Machine activity unavailable")
  assert.notInclude(owner.text(), "No awake machines")
  assert.notInclude(owner.text(), "Cache hit rate")
  await owner.shows("Open project chat")
  assert.isNotNull(document.querySelector(`[role="tabpanel"] a[href="/${org}/${project}/chat"]`))
  const inventory = (containers: ReadonlyArray<unknown>) => act(() => owner.srv.publish(`project:${org}/${project}/projects/${project}`, {
    phase: "Active", name: "Domain project", provisioned: 4, mirrored: false, containers, cacheHitPercent: 0,
  }))
  const workspace = { id: "work-1", role: "Agent workspace", size: "4 vCPU", state: "ready" }
  inventory([workspace])
  await owner.shows("Sleep now")
  assert.notInclude(owner.text(), "Per hour")
  await clickButton("Sleep now")
  await owner.shows("Asleep, free (1)")
  inventory([workspace])
  await owner.shows("Sleep now")
  inventory([])
  await owner.shows("No awake machines")
  await owner.shows("Cache hit rate")
  assert.notInclude(owner.text(), "Machine activity unavailable")
  act(() => navigate(`${settings}/code`))
  await owner.shows("Connect GitHub App")
  const mirror = (githubCI: boolean) => owner.srv.publish(`project:${org}/${project}/projects/${project}`, {
    phase: "Active", name: "Domain project", provisioned: 4, mirrored: true,
  }, [{ kind: "project_meta", githubRepo: "tidewater/harbor", githubCI }])
  act(() => mirror(false))
  await owner.shows("Use GitHub Actions")
  for (const [name, lines] of [["slop-checks.yml", checksWorkflow], ["slop-native.yml", nativeWorkflow]] as const) {
    const link = document.querySelector<HTMLAnchorElement>(`a[download="${name}"]`) ?? assert.fail("Missing workflow download")
    const downloaded = await fetch(link.href)
    assert.strictEqual(await downloaded.text(), lines.join("\n"))
  }
  const selections = () => owner.srv.toolCalls.filter(call => call.tool === "projects_chooseRunner").map(call => call.input)
  await clickButton("Verify and use GitHub Actions")
  const scope = { org, project }
  await waitForUi(() => assert.deepStrictEqual(selections(), [{ ...scope, githubCI: true }]))
  act(() => mirror(true))
  await clickButton("Use Slop runners and spend points")
  await waitForUi(() => assert.deepStrictEqual(selections(), [{ ...scope, githubCI: true }, { ...scope, githubCI: false }]))
  await clickButton("Move back to Slop")
  await waitForUi(() => assert.deepStrictEqual(owner.srv.toolCalls.find(call => call.tool === "projects_stopMirror")?.input, scope))

  act(() => navigate(`${settings}/general`))
  await owner.shows("Project name")
  const name = document.querySelector<HTMLInputElement>("#settings-project-name") ?? assert.fail("missing project name")
  await waitForUi(() => assert.isFalse(name.disabled))
  setInput(name, "  Harbor Rentals  ")
  await clickButton("Rename")
  await owner.shows("Renamed project to Harbor Rentals")
  assert.deepStrictEqual(owner.srv.toolCalls.find((c) => c.tool === "projects_rename")?.input, { org, project, newName: "Harbor Rentals" })

  act(() => navigate(`${settings}/delete`))
  await owner.shows("Delete Harbor Rentals")
  await clickButton("Delete project")
  await owner.shows("Delete Harbor Rentals?")
  await clickButton("Continue to passkey")
  await clickButton("Add a passkey")
  await owner.shows("Delete with passkey")
  const removals = () => owner.srv.toolCalls.filter((c) => c.tool === "projects_remove")
  assert.strictEqual(removals().length, 1)
  await owner.lands(`${settings}/delete`)
  await clickButton("Delete with passkey")
  await owner.lands(`/${org}`)
  const idem = removals()[0]?.idem
  assert.isString(idem)
  assert.deepStrictEqual(removals(), [
    { tool: "projects_remove", input: { org, project }, idem, ask: undefined },
    { tool: "projects_remove", input: { org, project }, idem, ask: owner.srv.deletionAsk },
  ])
  assert.deepStrictEqual(owner.stepUps, [])
  await clickButton("Deleted (2)")
  await owner.shows("30d left")
  const projectLink = () => document.querySelector<HTMLAnchorElement>(`a[href="/${org}/${project}/chat"]`)
  await waitForUi(() => assert.isNull(projectLink()))
  owner.srv.interruptRestore()
  await clickButton("Restore")
  await owner.shows("Could not restore Harbor Rentals")
  assert.isNull(projectLink())
  await clickButton("Restore")
  await owner.shows("Deleted (1)")
  await waitForUi(() => assert.strictEqual(projectLink()?.textContent, "Harbor Rentals"))
  const restores = owner.srv.toolCalls.filter((c) => c.tool === "projects_restore")
  assert.deepStrictEqual(restores.map((c) => c.input), [{ org, project }, { org, project }])
  assert.notStrictEqual(restores[0]?.idem, restores[1]?.idem)
  await owner.shows("Old Landing")
  owner.srv.trash.unavailable = true
  act(() => { window.dispatchEvent(new Event("pageshow")) })
  await owner.shows("Retry deleted projects")
  assert.notInclude(owner.text(), "Old Landing")
  owner.srv.trash.unavailable = false
  await clickButton("Retry deleted projects")
  await clickButton("Deleted (1)")
  await owner.shows("Old Landing")
  owner.srv.revokeTrash()
  await owner.shows("You don’t have access to deleted projects.")
  assert.notInclude(owner.text(), "Retry deleted projects")
  await waitForUi(() => assert.notInclude(owner.text(), "Old Landing"))
  assert.notInclude(owner.text(), "Deleted (1)")
  await owner.close()

  const developer = await mountLoopback(`/${org}`, { checkoutOrg: org, role: "Developer" })
  await developer.shows("Domain project")
  assert.notInclude(developer.text(), "Deleted (")
  act(() => navigate(`/${org}/${developer.srv.domainProject}/settings/delete`))
  await developer.shows("Project name")
  assert.notInclude(developer.text(), "Delete project")
  await developer.close()
}, journeyTimeout)

it(`Journey 11 — Change the requirements: edit PRD section in place, live SSE drift & rule status transition to proved, Quint viewer, and Update story (spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: Follow a link both ways"; spec/prd/index.md, "Story: See whether each rule holds"; spec/checks/index.md, "Story: Check every change")`, async () => {
  const page = await mountLoopback("/tidewater/harbor/prd/deposits?story=s4")
  await page.shows("Deposits and refunds")
  await page.shows("1 failing")

  await clickButton("Edit")
  const area = document.querySelector<HTMLTextAreaElement>("#prd-edit-deposits") ?? assert.fail("no prd textarea")
  setInput(area, "Guests pay a 30% deposit and may extend by one night when free.")
  await clickButton("Save")
  await waitForUi(() => assert.isTrue(page.srv.toolCalls.some((c) => c.tool === "prd_editPrd")))
  await page.shows("Saved Deposits and refunds")
  await clickButton("Edit")
  const draft = document.querySelector<HTMLTextAreaElement>("#prd-edit-deposits") ?? assert.fail("no new draft")
  setInput(draft, "Recheck late refunds.")

  act(() => page.srv.publish("project:tidewater/harbor/prd/", {}, [
    { kind: "orphan", id: "deposits", stories: [{ story: "4", specVersion: 3 }] },
  ]))
  await page.shows("Stories with no PRD section")
  await page.shows("Story 4")
  await page.shows("Former section deposits · Version 3")
  assert.notInclude(page.text(), "Update story")
  assert.notInclude(page.text(), "Refund a cancelled stay")
  assert.notInclude(page.text(), "1 failing")
  assert.isNull(document.querySelector('[aria-label^="Rules of"]'))
  await page.shows("Copy your draft")
  assert.equal(draft.value, "Recheck late refunds.")
  await clickButton("Cancel")

  const back = page.here()
  const reserved = { kind: "section", id: "~main", title: "Saved section", body: "Written by a builder.", version: 1, stories: [] }
  const onMain = {
    story: "spec-123", title: "Keep a guest list", body: "Record arrivals at the desk.", spec: "spec/guests/index.md", drift: "ok",
    rules: [{ id: "r1", title: "Guests have a berth", state: "tested", quint: "val assigned = berth > 0" }],
  }
  act(() => page.srv.publish("project:tidewater/harbor/prd/", {}, [
    reserved, { kind: "mainSpecs", stories: [onMain] },
  ]))
  await page.shows("Other specs on main")
  await page.shows("Guests have a berth")
  assert.isNotNull(document.querySelector('a[href="/tidewater/harbor/prd/~~main"]'))
  clickLink("Keep a guest list")
  await page.lands("/tidewater/harbor/prd/~main?story=spec-123")
  await page.shows("spec/guests/index.md")
  await page.shows("0 of 1 proved")
  assert.notInclude(page.text(), "spec-123")
  assert.notInclude(page.text(), reserved.body)
  const main = document.getElementById("prd-~main") ?? assert.fail("no specs section")
  assert.deepEqual([...main.querySelectorAll("button")].map((button) => button.textContent), ["Quint"])
  await clickButton("Quint", main)
  await page.shows("val assigned")
  const prd = "project:tidewater/harbor/prd/"
  page.srv.pauseWatch(prd)
  await page.shows("Waiting for current rule results")
  assert.include(page.text(), onMain.body)
  assert.notInclude(page.text(), "0 of 1 proved")
  assert.notInclude(page.text(), "val assigned")
  await waitForUi(() => assert.isTrue(page.srv.watchConnections().some((subs) => subs.includes(prd))))
  act(() => page.srv.publish(prd, {}, [reserved]))
  await page.shows("That section has moved.")
  assert.notInclude(page.text(), "Other specs on main")
  assert.notInclude(page.text(), "val assigned")
  act(() => navigate(back))

  const publishSection = (version: number, thread?: string) => act(() => {
    page.srv.publish("project:tidewater/harbor/prd/", {
      sections: [
        {
          id: "deposits",
          version,
          title: "Deposits and refunds",
          body: `Guests pay a ${version === 4 ? 30 : 40}% deposit and may extend by one night when free.`,
          stories: [
            {
              spec: "payments",
              story: "s4",
              specVersion: 3,
              thread,
              title: "Refund a cancelled stay",
              drift: "prd",
              rules: [
                { id: "r1", title: "Refunds never exceed the deposit", state: "proved", quint: "val noOverRefund = refunded <= deposit" },
                { id: "r2", title: "24-hour grace period returns 100%", state: "tested" },
                { id: "r3", title: "Late cancellation keeps fee", state: "proved" },
              ],
            },
          ],
        },
      ],
    })
  })
  publishSection(4)
  await page.shows("PRD ahead")
  await page.shows("2 proved")
  assert.notInclude(page.text(), "Stories with no PRD section")
  await clickButton("Quint")
  await page.shows("noOverRefund")
  const thread = ids.make("ThreadId")
  const replacement = ids.make("ThreadId")
  const storyPath = page.here()
  const chatPath = (target: string) => `/tidewater/harbor/chat/${target}?section=deposits&story=s4`
  const sends = () => page.srv.toolCalls.filter((call) => call.tool === "prd_sendToAgent")
  const story = 'spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"'
  assert.strictEqual(document.querySelector('button[data-quint="sendToAgent"]')?.getAttribute("data-story"), story)
  const receipt = { state: { prdVersion: 5 }, standings: [{ id: 4, specVersion: 3 }] }
  const delayed = Promise.withResolvers<typeof receipt & { thread: string }>()
  page.srv.delegationResponses.push(Promise.resolve("disconnect" as const),
    Promise.resolve({ thread: ids.make("ThreadId") }),
    Promise.resolve({ thread: ids.make("ThreadId"), state: { prdVersion: 4 } }),
    Promise.resolve({ thread: ids.make("ThreadId"), state: { prdVersion: 3 }, standings: receipt.standings }),
    Promise.resolve({ thread: ids.make("ThreadId"), state: { prdVersion: 4 }, standings: [{ id: 4, specVersion: 2 }] }),
    delayed.promise, Promise.resolve({ thread, ...receipt }), Promise.resolve({ thread: replacement, ...receipt }))
  await clickButton("Update story")
  await page.shows("Could not start a thread")
  for (let i = 0; i < 4; i += 1) {
    await clickButton("Update story")
    await page.shows("Thread not confirmed")
    assert.strictEqual(page.here(), storyPath)
  }
  try {
    await clickButton("Update story")
    await waitForUi(() => assert.lengthOf(sends(), 6))
    assert.isString(sends()[0]?.idem)
    assert.strictEqual(new Set(sends().map((call) => call.idem)).size, 1)
    publishSection(5)
    await page.shows("Guests pay a 40% deposit")
  } finally {
    delayed.resolve({ thread: ids.make("ThreadId"), state: { prdVersion: 4 }, standings: receipt.standings })
  }
  await waitForUi(() => assert.isFalse(document.querySelector<HTMLButtonElement>('button[data-quint="sendToAgent"]')?.disabled))
  assert.strictEqual(page.here(), storyPath)
  await clickButton("Update story")
  await waitForUi(() => assert.isTrue(page.srv.toolCalls.some((c) => c.tool === "prd_sendToAgent" && c.input.id === 4)))
  await page.lands(chatPath(thread))
  assert.notStrictEqual(sends()[6]?.idem, sends()[5]?.idem)
  assert.deepEqual(sends().map(({ input }) => [input.expectedVersion, input.expectedSpecVersion]), [
    [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [4, 3], [5, 3],
  ])
  publishSection(5, thread)
  act(() => navigate(storyPath))
  await page.shows("Replace request")
  assert.strictEqual(document.querySelector(`a[href="${chatPath(thread)}"]`)?.getAttribute("data-story"), story)
  clickLink("Open thread")
  await page.lands(chatPath(thread))
  assert.lengthOf(sends(), 7)
  act(() => navigate(storyPath))
  await clickButton("Replace request")
  await page.lands(chatPath(replacement))
  assert.lengthOf(sends(), 8)
  assert.notStrictEqual(sends()[7]?.idem, sends()[6]?.idem)
  await page.close()
}, journeyTimeout)

it(`Journey 12 — Ship and take it back: approve an exact commit with a passkey and wait for publication, rollback, custom domain, and environment secret names (spec/hosting/index.md, "Story: Take it back"; spec/hosting/index.md, "Story: Ship to production safely"; spec/hosting/index.md, "Story: Use my own domain"; spec/hosting/index.md, "Story: Keep secrets in their environment"; spec/hosting/index.md, "Story: Run a long-lived backend"; spec/approvals/index.md, "Story: Step up for anything risky")`, async () => {
  const path = "/tidewater/harbor/ship/web"
  const sha = "b".repeat(40)
  const org = ids.make("OrgId")
  const project = `/${org}/${reviewedProject}/ship/web`
  const pinned = `${project}?revision=${sha}&revisionId=repo%3Aharbor%2Frefs%2Fheads%2Fmain&version=13&requestSeq=17`
  const guest = await mountLoopback(pinned, { signedIn: false, checkoutOrg: org, workspaceApproval: true, publishRelease: true })
  await guest.throughProvider("GitHub")
  await guest.shows("Review current release")
  assert.deepStrictEqual(guest.srv.signInReturns, [pinned])
  assert.notInclude(guest.text(), "Request production approval")
  clickLink("Review current release")
  await clickButton("Request production approval")
  await guest.shows("Approve release")
  act(() => navigate(`/${org}`))
  const requestTitle = "Review production deployment · v13 · bbbbbbbb"
  await guest.shows(requestTitle)
  clickLink(requestTitle)
  await guest.lands(pinned)
  await guest.shows("Approve release")
  const malformed = `${pinned}&requestSeq=17`
  act(() => navigate(malformed))
  await guest.shows("Review current release")
  assert.notInclude(guest.text(), "Approve release")
  setSelect(shipDestination(), "pwa")
  await guest.lands(malformed.replace("/ship/web?", "/ship/pwa?"))
  setSelect(shipDestination(), "web")
  await guest.lands(malformed)
  await guest.shows("Review current release")
  assert.notInclude(guest.text(), "Approve release")
  assert.notInclude(guest.text(), "Decline release")
  act(() => navigate(pinned))
  await clickButton("Approve release")
  guest.srv.reissueOnApproval()
  await clickButton("Approve with passkey")
  await guest.shows("Review current release")
  assert.notInclude(guest.text(), "Approve release")
  assert.notInclude(guest.text(), "Deploy to production")
  const decisions = () => guest.srv.toolCalls.filter(({ tool }) => tool === "hosting_approve")
  assert.deepStrictEqual(decisions().map(({ input, ask }) => [input.requestSeq, ask]), [[17, undefined]])
  act(() => navigate(`/${org}`))
  const reissued = pinned.replace("requestSeq=17", "requestSeq=18")
  await waitForUi(() => assert.isNotNull(document.querySelector(`a[href="${reissued}"]`)))
  assert.isNull(document.querySelector(`a[href="${pinned}"]`))
  clickLink(requestTitle)
  await guest.lands(reissued)
  await clickButton("Decline release")
  await guest.shows("Request production approval")
  const declined = guest.srv.toolCalls.filter(({ tool }) => tool === "hosting_refuseApproval")
  assert.deepStrictEqual(declined.map(({ input, ask }) => [input, ask]), [[{
    org, project: reviewedProject, branch: 0, revisionId: "repo:harbor/refs/heads/main", sha, requestSeq: 18,
  }, undefined]])
  act(() => navigate(`/${org}`))
  await guest.shows("Review spending cap increase")
  await waitForUi(() => assert.notInclude(guest.text(), requestTitle))
  act(() => navigate(reissued))
  await guest.shows("Review current release")
  assert.notInclude(guest.text(), "Decline release")
  clickLink("Review current release")
  await clickButton("Request production approval")
  await guest.shows("Approve release")
  act(() => navigate(`/${org}`))
  await guest.shows(requestTitle)
  clickLink(requestTitle)
  const current = pinned.replace("requestSeq=17", "requestSeq=19")
  await guest.lands(current)
  await clickButton("Approve release")
  await clickButton("Approve with passkey")
  await guest.shows("Deploy to production")
  assert.deepStrictEqual(decisions().map(({ input }) => input.requestSeq), [17, 19, 19])
  assert.isFalse(guest.srv.toolCalls.some(({ tool }) => tool === "hosting_promote" || tool.startsWith("approvals_")))
  act(() => navigate(`/${org}`))
  await guest.shows("Review spending cap increase")
  await waitForUi(() => assert.notInclude(guest.text(), requestTitle))
  act(() => navigate(current))
  await clickButton("Roll back")
  await guest.shows("Switching traffic to v11")
  assert.isTrue([...document.querySelectorAll("button")].find((button) => button.textContent === "Deploy to production")?.disabled)
  guest.srv.completeRollback(12)
  await guest.shows("v11 live")
  await clickButton("Deploy to production")
  const publishingLink = `/${org}/${reviewedProject}/ship?revision=${sha}`
  await guest.lands(publishingLink)
  assert.strictEqual(shipDestination().value, "web")
  await guest.shows("Publishing")
  assert.deepStrictEqual(guest.srv.toolCalls.filter(({ tool }) => tool === "hosting_promote").map(({ input }) => input.requestSeq), [19])
  act(() => navigate(reissued))
  await guest.shows("Review current release")
  assert.notInclude(guest.text(), "Publishing")
  act(() => navigate(publishingLink))
  guest.srv.completeRelease()
  await guest.shows("v13 live")
  assert.notInclude(guest.text(), "Review current release")
  act(() => navigate(reissued))
  await guest.shows("Review current release")
  await guest.shows("v13 live")
  await guest.close()

  const duplicated = `${path}?revision=${sha}&revision=${"a".repeat(40)}`
  const developer = await mountLoopback(duplicated, { role: "Developer", publishRelease: true })
  await developer.shows("Review current release")
  setSelect(shipDestination(), "pwa")
  await developer.lands(duplicated.replace("/ship/web?", "/ship/pwa?"))
  setSelect(shipDestination(), "web")
  await developer.lands(duplicated)
  await developer.shows("Review current release")
  assert.notInclude(developer.text(), "Request production approval")
  clickLink("Review current release")
  await clickButton("Request production approval")
  await developer.shows("Awaiting approval")
  assert.notInclude(developer.text(), "Approve release")
  assert.notInclude(developer.text(), "Decline release")
  await developer.close()

  const imported = await mountLoopback(`${path}?revision=${sha}`, { publishRelease: true })
  await imported.shows("harbor.slop.example")
  await clickButton("Request production approval")
  await clickButton("Approve release")
  await imported.shows("Approve with passkey")
  imported.srv.replaceReleaseOnApproval()
  await clickButton("Approve with passkey")
  await imported.shows("Review current release")
  assert.deepStrictEqual(imported.srv.toolCalls.filter(({ tool }) => tool === "hosting_approve").map(({ ask }) => ask), [undefined])
  assert.isFalse(imported.srv.toolCalls.some(({ tool }) => tool === "hosting_promote"))
  clickLink("Review current release")
  await imported.shows("c".repeat(40))
  await imported.close()

  const threadId = ids.make("ThreadId")
  const previewUrl = `https://tenant.slop.tech/_slop/preview/${"d".repeat(64)}/${sha}/`
  const page = await mountLoopback(`${path}?thread=invalid&revision=${sha}`, { publishRelease: true, stepUpTools: new Set(["hosting_setProductionSecret"]) })
  await page.shows("harbor.slop.example")
  await page.shows("Review current release")
  assert.notInclude(page.text(), "Request production approval")
  const listing = { title: "Book a slip", description: "Reserve your berth at Harbor", image: "https://harbor.slop.example/share.png" }
  const merge = (commit: string) => page.srv.publish(`thread:tidewater/harbor/${threadId}/chat/${threadId}`, {
    threads: [{ id: threadId, title: "Marina", state: "done", merged: true, buildState: { phase: "done", currentStep: "Merged", sha: commit, steps: [], listing } }],
  })
  merge("a".repeat(40))
  act(() => navigate(`${path}?thread=${threadId}&revision=${sha}`))
  await page.shows("Review current release")
  assert.notInclude(page.text(), listing.description)
  assert.notInclude(page.text(), "Request production approval")
  act(() => merge(sha))
  await page.shows(listing.description)
  assert.isNull(document.querySelector('a[href*="/_slop/preview/"]'))
  act(() => page.srv.publish("project:tidewater/harbor/hosting/", { pushed: 13, production: 12, paused: false, stopped: false }, [{
    kind: "hosting_detail", previews: [{ thread: threadNumberOf(threadId), threadId, sha, state: "Live", previewUrl }],
  }]))
  act(() => navigate(path))
  await waitForUi(() => assert.strictEqual(document.querySelector<HTMLAnchorElement>('a[href*="/_slop/preview/"]')?.href, previewUrl))
  await page.shows(listing.description)
  assert.isNotNull(document.querySelector(`a[href="${listing.image}"]`))
  assert.isNotNull(document.querySelector(`a[href="/tidewater/harbor/chat/${threadId}"]`))
  assert.isNotNull(document.querySelector(`a[href="/tidewater/harbor/build/${threadId}?revision=${sha}"]`))
  await page.shows("Domain linking is currently unavailable")
  assert.isNull(document.querySelector("#ship-domain"))
  await clickButton("Request production approval")
  await clickButton("Approve release")
  const first = await waitForUi(() => page.srv.toolCalls.find(({ tool }) => tool === "hosting_approve") ?? assert.fail("no approval request"))
  assert.isUndefined(first.ask)
  assert.isFalse(page.srv.toolCalls.some(({ tool }) => tool === "hosting_promote"))
  await clickButton("Approve with passkey")
  await clickButton("Deploy to production")
  const publishing = await waitForUi(() => page.srv.toolCalls.find(({ tool }) => tool === "hosting_promote") ?? assert.fail("no publish request"))
  const request = page.srv.toolCalls.find(({ tool }) => tool === "hosting_requestApproval")
  const approval = page.srv.toolCalls.filter(({ tool }) => tool === "hosting_approve")[1]
  assert.isString(approval?.ask)
  assert.deepStrictEqual(approval, { ...first, ask: approval?.ask })
  const target = { org: "tidewater", project: "harbor", branch: 0, revisionId: "verified-main-push", sha }
  const approved = { ...target, requestSeq: 17 }
  assert.deepStrictEqual([request?.input, first.input, publishing.input], [target, approved, approved])
  await page.shows("Publishing")
  await page.shows("v12 live")
  await page.shows("v12 uses SQLite.")
  await page.shows("PostgreSQL and private files")
  assert.notInclude(page.text(), "v13 live")
  page.srv.interruptReleaseRead()
  await waitForUi(() => assert.isTrue(page.srv.interruptedReleaseRead()), { timeout: 4000 })
  page.srv.completeRelease()
  await page.shows("v13 live")
  await page.shows("v13 uses PostgreSQL and private files.")
  await page.shows("Switching versions changes only the code. Data and migrations stay in place.")
  assert.strictEqual(document.querySelector('[aria-label="Roll back to v11"]')?.getAttribute("data-quint"), "rollBack")
  assert.strictEqual(document.querySelector('section[aria-label="Release history"], section[aria-label="Domains"]')?.getAttribute("aria-label"), "Release history")
  await page.shows("SQLite and private files")
  assert.notInclude(page.text(), "v12 uses SQLite.")
  assert.notInclude(page.text(), "Request production approval")
  assert.notInclude(page.text(), "Deploy to production")

  await clickButton("Roll back")
  await waitForUi(() => assert.deepStrictEqual(page.srv.toolCalls.find((c) => c.tool === "hosting_rollBack")?.input,
    { org: "tidewater", project: "harbor", version: 11, current: 13 }))
  await page.shows("Requested v11. Customer data stays unchanged.")
  assert.notInclude(page.text(), "Rolled back to v11")

  page.srv.enableDomains()
  await clickButton("Refresh")
  const domain = await waitForUi(() => document.querySelector<HTMLInputElement>("#ship-domain") ?? assert.fail("no domain field"))
  setInput(domain, "https://book.tidewater.example/")
  assert.isTrue(domain.form?.querySelector<HTMLButtonElement>("button[type=submit]")?.disabled)
  assert.isFalse(page.srv.toolCalls.some(({ tool }) => tool === "hosting_addDomain"))
  setInput(domain, "taken.example")
  await clickButton("Add for 4.57 points/month")
  await page.shows("This hostname is already linked.")
  await waitForUi(() => assert.isFalse(domain.disabled))
  setInput(domain, " BOOK.Tidewater.Example ")
  await clickButton("Add for 4.57 points/month")
  await page.shows("book.tidewater.example")
  await page.shows("Waiting for DNS and certificate")
  await page.shows("customers.slop.tech")
  await page.shows("_slop.book.tidewater.example")
  await page.shows("slop=proof-token")
  const address = () => document.querySelector('section[aria-label="Domains"]')?.textContent ?? ""
  assert.notInclude(address(), "Live")
  assert.isNull(document.querySelector("#ship-domain"))
  page.srv.verifyDomain()
  await clickButton("Refresh")
  await waitForUi(() => assert.include(address(), "Live"))
  assert.notInclude(address(), "proof-token")
  page.srv.loseProductionRecord()
  await clickButton("Refresh")
  await waitForUi(() => assert.include(address(), "Connection unconfirmed"))
  assert.notInclude(address(), "Live")
  await clickButton("Remove domain")
  await clickButton("Cancel")
  page.srv.stopProduction()
  await clickButton("Refresh")
  await waitForUi(() => assert.include(address(), "Production stopped"))
  assert.notInclude(address(), "Live")
  await clickButton("Remove domain")
  await clickButton("Confirm removal")
  await waitForUi(() => assert.include(address(), "Removing"))
  assert.include(address(), "book.tidewater.example")
  assert.isNull(document.querySelector("#ship-domain"))
  page.srv.finishRemovalAndResume()
  await clickButton("Refresh")
  await waitForUi(() => assert.exists(document.querySelector("#ship-domain")))
  assert.notInclude(address(), "book.tidewater.example")
  page.srv.completeRollback(13)
  await clickButton("Refresh")
  await page.shows("v11 live")
  const switches = () => Array.from(document.querySelectorAll('section[aria-label="Release history"] button'), button => button.getAttribute("aria-label"))
  await waitForUi(() => assert.deepStrictEqual(switches(), ["Roll forward to v13", "Roll forward to v12"]))
  await clickButton("Roll forward")
  await waitForUi(() => assert.deepStrictEqual(page.srv.toolCalls.filter((c) => c.tool === "hosting_rollBack").at(-1)?.input,
    { org: "tidewater", project: "harbor", version: 13, current: 11 }))
  const scope = { org: "tidewater", project: "harbor" }
  assert.deepStrictEqual(page.srv.toolCalls.filter(({ tool }) => tool === "hosting_addDomain" || tool === "hosting_removeDomain").map(({ input }) => input), [
    { ...scope, hostname: "taken.example", quotedMonthlyCents: 137 },
    { ...scope, hostname: "book.tidewater.example", quotedMonthlyCents: 137 },
    { ...scope, hostname: "book.tidewater.example" },
  ])
  for (const call of page.srv.toolCalls.filter(({ tool }) => tool === "hosting_readHosting")) assert.deepStrictEqual(call.input, scope)

  act(() => page.srv.publish("project:tidewater/harbor/hosting/", { pushed: 13, production: 12, paused: false, stopped: false,
    productionSecrets: ["STRIPE_SECRET_KEY"], previewSecrets: [] }))
  act(() => navigate("/tidewater/harbor/settings/secrets"))
  await page.shows("STRIPE_SECRET_KEY")
  const nameInput = document.querySelector<HTMLInputElement>("#secret-name") ?? assert.fail("no secret name")
  assert.isNull(document.querySelector("#secret-value"))
  setInput(nameInput, "STRIPE_WEBHOOK_SECRET")
  await clickButton("Declare secret name")
  await clickButton("Save with passkey")
  await waitForUi(() => assert.include(document.querySelector('table[aria-label="Environment secrets"] tbody')?.textContent ?? "", "STRIPE_WEBHOOK_SECRET"))
  const writes = page.srv.toolCalls.filter(({ tool }) => tool === "hosting_setProductionSecret")
  const declaration = { org: "tidewater", project: "harbor", name: "STRIPE_WEBHOOK_SECRET", value: "" }
  assert.deepStrictEqual(writes.map(({ input }) => input), [declaration, declaration])
  assert.strictEqual(writes[0]?.idem, writes[1]?.idem)
  assert.isUndefined(writes[0]?.ask)
  assert.isString(writes[1]?.ask)
  await page.close()
}, journeyTimeout)

it(`Journey 13 — Staff and Team: lowest-margin-first sorting, read-only support view, suspension status, restricted key and cleanup actions, team activity export and passkey closure (spec/billing/index.md, "Story: Watch each organization's margin"; spec/identity/index.md, "Story: Answer a support question"; spec/identity/index.md, "Story: Suspend an organization"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/containers/index.md, "Story: Clean up after me"; spec/identity/index.md, "Story: Work as a team"; spec/identity/index.md, "Story: Close the organization"; spec/identity/index.md, "Every membership change, rename and staff action is recorded once, and only an Owner or an Admin reads the record"; spec/identity/index.md, "Only an Owner or an Admin exports the activity record, and exporting changes nothing else")`, async () => {
  const teamOrg = ids.make("OrgId")
  const page = await mountLoopback("/staff/organizations", { staff: true, checkoutOrg: teamOrg, anotherWorkspace: true })
  await page.shows("Trial Heavy")
  const rows = [...document.querySelectorAll("tbody tr")].map((tr) => tr.textContent ?? "")
  assert.include(rows[0] ?? "", "Trial Heavy")
  assert.include(rows[1] ?? "", "Tidewater Studio")
  assert.include(rows[2] ?? "", "Anchor Labs")
  assert.include(rows[0] ?? "", "Suspended")
  assert.include(rows[1] ?? "", "Not suspended")
  assert.include(rows[2] ?? "", "Status unavailable")
  assert.notInclude(rows[2] ?? "", "Active")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => ["Suspend", "Reinstate"].includes(button.textContent ?? "")))

  const readOnlyButtons = [...document.querySelectorAll<HTMLButtonElement>("button")].filter((b) => b.textContent?.trim() === "Open read-only")
  act(() => readOnlyButtons[0]?.click())
  await page.shows("Support view · read-only for Trial Heavy")
  await page.shows("Suspended")
  await page.shows("No recent activity")
  const facts = () => Object.fromEntries([...document.querySelectorAll("dt")].map((term) => [term.textContent, term.nextElementSibling?.textContent]))
  assert.deepStrictEqual(facts(), {
    "Workspace plan": "Trial", Builders: "1",
    "Plan charges": "$0.00", "Usage paid from wallet": "$0.00", "Paid this month": "$0.00",
  })
  await page.shows("No projects")
  assert.notInclude(page.text(), "most recently updated")
  assert.notInclude(page.text(), "Slop support opened Trial Heavy read-only")
  assert.notInclude(page.text(), "Harbor Booking")
  await clickButton("Close support view")
  await page.shows("Tidewater Studio")
  await clickButton("Open read-only", [...document.querySelectorAll("tbody tr")][1] ?? assert.fail("Missing Tidewater Studio"))
  await page.shows("Support view · read-only for Tidewater Studio")
  await page.shows("Not suspended")
  assert.deepStrictEqual(facts(), {
    "Workspace plan": "Builder", Builders: "2",
    "Plan charges": "$50.00", "Usage paid from wallet": "$40.00", "Paid this month": "$90.00",
  })
  await page.shows("Showing the 200 most recently updated projects.")
  await page.shows("6 prompts · 9 model calls · 400 tokens · 4m 0s compute · 4.17 points")
  const projects = document.querySelectorAll('ul[aria-label="Projects"] li')
  assert.deepStrictEqual([projects.length, projects[0]?.firstChild?.textContent, projects[199]?.firstChild?.textContent], [200, "Harbor Booking", "Project 200"])
  assert.include(projects[199]?.textContent ?? "", "No usage recorded")
  await page.shows("Slop staff reinstated the organization")
  await page.shows("Slop staff suspended the organization")
  await page.shows("Approved a request")
  assert.notInclude(page.text(), "Deployed v12 of Harbor Booking")
  assert.notInclude(page.text(), "Slop support opened Tidewater Studio read-only")
  await page.shows("$90.00")
  await clickButton("Close support view")

  await clickButton("Discounts")
  await page.shows("No active codes")
  assert.notInclude(page.text(), "New deal key")
  assert.isFalse([...document.querySelectorAll("button")].some((button) => ["Scan providers", "Delete"].includes(button.textContent ?? "")))

  act(() => navigate("/tidewater/team"))
  await page.shows("Mara Okafor")
  await page.shows("Devon Brooks")
  const members = () => document.querySelector('table[aria-label="Organization members"]')?.textContent ?? assert.fail("Team has not loaded")
  const dialog = () => document.querySelector('[role="dialog"]') ?? assert.fail("Expected confirmation")
  await clickButton("Invite member")
  setInput(document.querySelector<HTMLInputElement>("#invite-email") ?? assert.fail("no invite email"), "avery@tidewater.example")
  await clickButton("Send invite")
  await waitForUi(() => assert.include(members(), "avery@tidewater.example"))
  await clickButton("Cancel invite")
  await clickButton("Cancel invite", dialog())
  await waitForUi(() => assert.notInclude(members(), "avery@tidewater.example"))
  const rolePicker = () => document.querySelector<HTMLSelectElement>('[aria-label="Role for Devon Brooks"]') ?? assert.fail("no member role selector")
  const teamStory = 'spec/identity/index.md, "Story: Work as a team"'
  assert.strictEqual(rolePicker().dataset.story, teamStory)
  assert.strictEqual(rolePicker().dataset.quint, "changeRole")
  setSelect(rolePicker(), "Billing")
  assert.include(dialog().textContent, "devon@tidewater.example")
  assert.include(dialog().textContent, "API keys")
  await clickButton("Keep", dialog())
  await clickButton("Refresh")
  await waitForUi(() => assert.strictEqual(rolePicker().value, "Developer"))
  setSelect(rolePicker(), "Billing")
  const roleConfirmation = dialog().querySelector('button[data-quint="changeRole"]')
  assert.strictEqual(roleConfirmation?.getAttribute("data-story"), teamStory)
  assert.strictEqual(roleConfirmation?.textContent, "Make Billing")
  await clickButton("Make Billing", dialog())
  await page.shows("The team update was interrupted.")
  await waitForUi(() => assert.strictEqual(rolePicker().value, "Billing"))
  await clickButton("Remove")
  await clickButton("Remove", dialog())
  await waitForUi(() => assert.notInclude(members(), "devon@tidewater.example"))
  await clickButton("Rename organization")
  setInput(document.querySelector<HTMLInputElement>("#org-name-input") ?? assert.fail("no organization name"), "Tidewater Labs")
  await clickButton("Save name")
  await waitForUi(() => assert.isNotNull(document.querySelector('[aria-label="Tidewater Labs, switch organization"]')))
  act(() => navigate(`/${teamOrg}/team`))
  await waitForUi(() => assert.isTrue(members().includes("mara@tidewater.example") && !members().includes("devon@tidewater.example")))
  await clickButton("Activity")
  await page.shows("Deployed v12 of Harbor Booking")
  await page.shows("Slop support opened Tidewater Studio read-only")
  await page.shows("Slop staff reinstated the organization")
  await page.shows("Slop staff suspended the organization")
  // spec/identity/index.md, "Story: Delete my account"; spec/identity/index.md, "Deleting an account is recorded in each organization it left"
  await page.shows("Deleted their account")
  await page.shows("Former member")
  assert.notInclude(page.text(), "Slop support opened Trial Heavy read-only")
  const exportActivity = async () => {
    await clickButton("Export activity")
    const link = await waitForUi(() => document.querySelector<HTMLAnchorElement>("a[download]") ?? assert.fail("Expected a downloadable activity record"))
    return JSON.parse(decodeURIComponent(link.href.split(",")[1] ?? "")) as unknown
  }
  const suspended = {
    event_id: "a2", event_kind: "identity_suspend", actor: "Slop staff", project_id: "", channel: "staff",
    summary: "Slop staff suspended the organization", occurred_at: new Date(1_750_020_000_000).toISOString(),
  }
  const started = {
    event_kind: "chat_startThread", actor: "mara", summary: "Started a thread · Booking deposits",
    occurred_at: new Date(1_750_010_000_000).toISOString(),
  }
  const threadStarts = [
    { ...started, project_id: "harbor", event_id: "start-harbor", channel: "web" },
    { ...started, project_id: "fieldnotes", event_id: "start-notes", channel: "agent" },
  ]
  assert.deepStrictEqual(await exportActivity(), [{
    event_id: `identity_openSupportView:${teamOrg}`, event_kind: "identity_openSupportView", actor: "Slop support", project_id: "", channel: "staff",
    summary: "Slop support opened Tidewater Studio read-only", occurred_at: new Date(1_750_100_000_000).toISOString(),
  }, {
    event_id: "a3", event_kind: "identity_reinstate", actor: "Slop staff", project_id: "", channel: "staff",
    summary: "Slop staff reinstated the organization", occurred_at: new Date(1_750_050_000_000).toISOString(),
  }, suspended, {
    event_id: "deleted", event_kind: "accountDeleted", actor: "former-member", project_id: "", channel: "web",
    summary: "Deleted their account", occurred_at: new Date(1_750_015_000_000).toISOString(),
  }, ...threadStarts, {
    event_id: "create-notes", event_kind: "projects_create", actor: "mara", channel: "cli", project_id: "fieldnotes",
    summary: "Created project Fieldnotes", occurred_at: new Date(1_750_005_000_000).toISOString(),
  }, {
    event_id: "store-release", event_kind: "builds_releaseInStore", actor: "AppStore", channel: "store", project_id: "harbor",
    summary: "Released build 12 on App Store", occurred_at: new Date(1_750_001_000_000).toISOString(),
  }, {
    event_id: "a1", event_kind: "approvals_approve", actor: "mara", project_id: page.srv.domainProject,
    summary: "Deployed v12 of Harbor Booking", occurred_at: new Date(1_750_000_000_000).toISOString(),
  }])
  const filterActivity = (kind: string) => setSelect(document.querySelector<HTMLSelectElement>("#activity-filter") ?? assert.fail("No activity filter"), kind)
  filterActivity("chat_startThread")
  assert.deepStrictEqual(await exportActivity(), threadStarts)
  filterActivity("identity_suspend")
  assert.isNull(document.querySelector("a[download]"))
  assert.notInclude(page.text(), "Slop staff reinstated the organization")
  assert.deepStrictEqual(await exportActivity(), [suspended])
  assert.lengthOf(page.srv.toolCalls.filter((c) => c.tool === "identity_exportRecord"), 3)
  const resumeAfterSuspension = async (id: string, at: number, count: number) => {
    const entry = { ...suspended, event_id: id, occurred_at: at }
    page.srv.suspensionHistory.unshift({ ...entry, org_id: teamOrg })
    act(() => { window.dispatchEvent(new Event("pageshow")) })
    await waitForUi(() => assert.lengthOf(document.querySelectorAll('table[aria-label="Recent activity"] tbody tr'), count))
    assert.strictEqual(document.querySelector<HTMLSelectElement>("#activity-filter")?.value, "identity_suspend")
    assert.isNull(document.querySelector("a[download]"))
    return { ...entry, occurred_at: new Date(at).toISOString() }
  }
  const reinstated = page.srv.suspensionHistory[0] ?? assert.fail("No reinstatement in staff history")
  const second = await resumeAfterSuspension("a4", 1_750_200_000_000, 2)
  const pending = Promise.withResolvers<void>()
  page.srv.exportDelays.push(pending.promise)
  try {
    await clickButton("Export activity")
    await waitForUi(() => assert.isEmpty(page.srv.exportDelays))
    page.srv.suspensionHistory.unshift({ ...reinstated, event_id: "a5", occurred_at: 1_750_250_000_000 })
    const third = await resumeAfterSuspension("a6", 1_750_300_000_000, 3)
    assert.deepStrictEqual(await exportActivity(), [third, second, suspended])
    page.srv.activityPages.length = 0
  } finally {
    pending.resolve()
  }
  await clickButton("Members")
  const recent = Array.from({ length: 52 }, (_, index) => ({ ...reinstated, event_id: `event-${index}`, occurred_at: 1_750_390_000_000 - index }))
  page.srv.suspensionHistory.unshift(...recent)
  await clickButton("Activity")
  await waitForUi(() => assert.lengthOf(document.querySelectorAll('table[aria-label="Recent activity"] tbody tr'), 50))
  filterActivity("chat_startThread")
  await page.shows("No matches in recent activity")
  for (const error of ["missing", "other", "incomplete"] as const) {
    page.srv.interruptedPages.push(error)
    await clickButton("Export activity")
    await waitForUi(() => assert.isEmpty(page.srv.interruptedPages))
    await page.shows("Could not prepare this export.")
    assert.isNull(document.querySelector("a[download]"))
  }
  assert.deepStrictEqual(page.srv.activityPages, Array.from({ length: 3 }, () => ["latest/0", "1750400000000/50"]).flat())
  page.srv.activityPages.length = 0
  assert.deepStrictEqual(await exportActivity(), threadStarts)
  assert.deepStrictEqual(page.srv.activityPages, ["latest/0", "1750400000000/50"])
  filterActivity("all")
  const complete = await exportActivity()
  assert.lengthOf(Array.isArray(complete) ? complete : assert.fail("Missing activity rows"), 64)
  await page.shows("64 events ready to download.")
  await clickButton("Members")
  page.srv.suspensionHistory.splice(0, recent.length)
  const unredacted = page.srv.suspensionHistory[0] ?? assert.fail("No staff history")
  const previousActor = unredacted.actor
  unredacted.actor = "individual@staff.example"
  await clickButton("Activity")
  await page.shows("Recent activity is unavailable.")
  assert.notInclude(page.text(), unredacted.actor)
  assert.notInclude(page.text(), "Export activity")
  assert.isNull(document.querySelector("a[download]"))
  unredacted.actor = previousActor
  const retry = Promise.withResolvers<void>()
  page.srv.activityDelays.push(retry.promise)
  try {
    await clickButton("Try again")
    await waitForUi(() => assert.isEmpty(page.srv.activityDelays))
    assert.isNotNull(document.querySelector('[aria-label="Loading activity"]'))
    assert.notInclude(page.text(), "Recent activity is unavailable.")
  } finally {
    retry.resolve()
  }
  await page.shows("Export activity")
  assert.notInclude(page.text(), "individual@staff.example")
  await clickButton("Members")
  await clickButton("Close organization")
  const confirmation = () => dialog().querySelector<HTMLInputElement>("input") ?? assert.fail("No organization name confirmation")
  setInput(confirmation(), "Tidewater Studio")
  const advance = [...dialog().querySelectorAll<HTMLButtonElement>("button")].find((button) => button.textContent === "Continue to passkey")
  assert.isTrue(advance?.disabled)
  setInput(confirmation(), "Tidewater Labs")
  await clickButton("Continue to passkey")
  await clickButton("Close with passkey")
  await page.lands(`/${page.srv.joinedOrg.id}`)
  await page.shows("Marina scheduling")
  act(() => navigate(`/${teamOrg}/team`))
  await page.shows("Closed · 30 days left")
  assert.notInclude(page.text(), "Invite member")
  act(() => navigate(`/account/closed?org=${teamOrg}`))
  await page.lands(`/account/closed?org=${teamOrg}`)
  await clickButton("Restore organization")
  await page.shows("Could not confirm restoration of Tidewater Labs")
  assert.strictEqual(page.here(), `/account/closed?org=${teamOrg}`)
  await clickButton("Restore organization")
  await page.lands(`/${teamOrg}`)
  assert.deepStrictEqual(page.srv.toolCalls.filter((c) => c.tool === "identity_restore").map((c) => c.input), [{ org: teamOrg }, { org: teamOrg }])
  page.srv.publish(`org:${page.srv.joinedOrg.id}/identity/mara`, { name: page.srv.joinedOrg.name, role: "Developer", phase: "Deleted", daysDeleted: 4, suspended: false })
  act(() => navigate("/account/closed"))
  await page.shows("Closed · 26 days left")
  await page.shows("Open Tidewater Labs")
  assert.notInclude(page.text(), "Your organizations are closed")
  act(() => navigate("/signin?mode=in"))
  await page.lands(`/${teamOrg}`)
  act(() => navigate(`/${page.srv.joinedOrg.id}`))
  await page.shows("Closed · 26 days left")
  assert.notInclude(page.text(), "Restore organization")
  await page.close()

  const single = ids.make("OrgId")
  const last = await mountLoopback(`/${single}/team`, { checkoutOrg: single })
  await clickButton("Close organization")
  setInput(confirmation(), "Tidewater Studio")
  await clickButton("Continue to passkey")
  await clickButton("Close with passkey")
  await last.lands("/signin?mode=in")
  await clickButton("Sign in with passkey")
  await last.lands("/account/closed")
  await last.shows("Restore organization")
  clickLink("Your account")
  await last.lands("/account")
  await last.shows("Signed in as mara@tidewater.example")
  await last.shows("Authorized agents")
  await last.shows("Closed · Review")
  clickLink("Closed · Review")
  await last.lands(`/account/closed?org=${single}`)
  await last.shows("Restore organization")
  assert.isFalse(last.srv.toolCalls.some((call) => call.tool === "identity_restore"))
  act(() => navigate("/"))
  await openWorkspace(last)
  await last.shows("Your organizations are closed")
  clickLink("Start a new organization")
  await last.shows("Name your organization")
  setInput(document.querySelector<HTMLInputElement>('input[aria-label="Organization name"]') ?? assert.fail("Missing name field"), "New Dock")
  await clickButton("Continue")
  await last.shows("Start your first project")
  await last.shows("New Dock")
  const workspace = document.querySelector<HTMLAnchorElement>('a[href^="/org_"]') ?? assert.fail("Missing workspace link")
  assert.notStrictEqual(workspace.getAttribute("href"), `/${single}`)
  await last.close()
}, journeyTimeout)
