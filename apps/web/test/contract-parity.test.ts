// spec/delivery/index.md, "Story: Nothing is lost and nothing is taken twice"; spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/identity/index.md, "Story: Work as a team"
import { readdirSync, readFileSync } from "node:fs"
import path from "node:path"
import { assert, it } from "@effect/vitest"
import { QuoteUnavailableReason } from "@vc/billing"
import type { InstanceKey, OrgId, PersonId, ProjectId } from "@vc/kit"
import { Schema } from "effect"
import {
  ChecksCellFrame,
  ContainerCellFrame,
  HandoffCellFrame,
  HostingCellFrame,
  MeterFrame,
  normalizeCellState,
  normalizePreviewUrl,
  OrgFrame,
  PrdFrame,
  ProjectCellFrame,
  ProjectsFrame,
  RunningFrame,
  ThreadsFrame,
  WaitingFrame,
} from "../src/frames.vibe"
import { listUrl, normalizeListEnvelope } from "../src/lists.vibe"
import { ChatFrameSchema } from "../src/screens/chat/chatFrames.ts"
import { reviewDevice } from "../src/screens/public/device.vibe"

const repoRoot = path.resolve(import.meta.dirname, "../../..")
const areas = [
  "identity",
  "billing",
  "keys",
  "projects",
  "hosting",
  "containers",
  "cache",
  "checks",
  "chat",
  "handoff",
  "agents",
  "approvals",
  "swarm",
  "prd",
  "review",
  "builds",
] as const

const walkFiles = (dir: string): ReadonlyArray<string> =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return walkFiles(full)
    return /\.(ts|tsx|vibe)$/.test(entry.name) ? [full] : []
  })

const loadControlRegistry = () => {
  const tools = new Set<string>()
  const hostPairs = new Set<string>()
  for (const area of areas) {
    const genDir = path.join(repoRoot, "packages", area, "gen")
    for (const file of readdirSync(genDir)) {
      if (!file.endsWith(".ts") || file.startsWith("_") || file.endsWith(".conformance.ts")) continue
      const content = readFileSync(path.join(genDir, file), "utf8")
      for (const match of content.matchAll(/"fullName":"([^"]+)"/g)) {
        const name = match[1]
        if (name) tools.add(name)
      }
    }
    const srcDir = path.join(repoRoot, "packages", area, "src")
    for (const file of readdirSync(srcDir)) {
      if (!/\.(vibe|ts)$/.test(file)) continue
      const content = readFileSync(path.join(srcDir, file), "utf8")
      for (const match of content.matchAll(/cell:\s*"(org|project|thread|container|person|cache|platform)"/g)) {
        const kind = match[1]
        if (kind) hostPairs.add(`${kind}:${area}`)
      }
    }
  }
  return { tools, hostPairs }
}

const isIdPrefix = (token: string) => /^(?:org|prj|thr|per|ask|key|run|cnt)_/.test(token)
const isQuoteReason = Schema.is(QuoteUnavailableReason)
const nonToolSnakeTokens = new Set([
  "chat_meta",
  "project_meta",
  "checks_detail",
  "hosting_detail",
  "container_detail",
  "list_invalidated",
  "user_code",
  "offline_access",
  "client_id",
  "redirect_uri",
  "response_type",
  "code_challenge",
  "code_challenge_method",
  "max_age",
  "ba_param",
  "error_description",
  "access_denied",
])

it(`Web tool names and watch targets match Control's real 191-tool and 16-area host registry (spec/delivery/index.md, "Story: Nothing is lost and nothing is taken twice"; spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it")`, () => {
  const { tools, hostPairs } = loadControlRegistry()
  assert.strictEqual(tools.size, 191)
  assert.isAtLeast(hostPairs.size, 16)

  const webSrc = path.join(repoRoot, "apps/web/src")
  const unknownTools: Array<string> = []
  const invalidWatches: Array<string> = []
  let checkedToolRefs = 0
  let checkedWatchRefs = 0

  for (const file of walkFiles(webSrc)) {
    const rel = path.relative(repoRoot, file)
    const content = readFileSync(file, "utf8")
    for (const match of content.matchAll(/["']([a-z]+_[a-zA-Z0-9_]+)["']/g)) {
      const token = match[1]
      if (!token || isIdPrefix(token) || nonToolSnakeTokens.has(token) || isQuoteReason(token)) continue
      checkedToolRefs += 1
      if (!tools.has(token)) unknownTools.push(`${rel}: ${token}`)
    }
    for (const match of content.matchAll(/cell:\s*\{\s*kind:\s*"([^"]+)"[^}]*\},\s*area:\s*"([^"]+)"/g)) {
      const kind = match[1]
      const area = match[2]
      if (!kind || !area) continue
      checkedWatchRefs += 1
      const pair = `${kind}:${area}`
      if (!hostPairs.has(pair)) invalidWatches.push(`${rel}: ${pair}`)
    }
  }

  assert.isAbove(checkedToolRefs, 40)
  assert.isAbove(checkedWatchRefs, 10)
  assert.deepStrictEqual(unknownTools, [], `non-existent tool names in apps/web/src: ${unknownTools.join(", ")}`)
  assert.deepStrictEqual(invalidWatches, [], `invalid (cell.kind, area) watch pairs in apps/web/src: ${invalidWatches.join(", ")}`)

  const person = "per_01J00000000000000000000001" as PersonId
  const resource = "https://slop.example/mcp"
  const pending = { user_code: "HBRK4472", status: "pending", client_id: "cli", scope: "openid mcp", resource }
  const grant = (changes: Record<string, unknown>) => reviewDevice({ ...pending, ...changes }, pending.user_code, resource, person)
  assert.strictEqual(grant({ resource: [resource] }).kind, "review")
  for (const changes of [
    { status: "approved" }, { status: "denied" }, { user_code: "DIFFERNT" }, { client_id: "" },
    { scope: "openid" }, { scope: "admin mcp" }, { resource: "https://other.example/mcp" },
    { resource: [resource, "https://other.example/mcp"] }, { resource: undefined },
  ]) assert.strictEqual(grant(changes).kind, "unknown")

  const chatSource = readFileSync(path.join(webSrc, "screens/chat/ChatScreen.tsx"), "utf8")
  assert.match(chatSource, /"chat_setAutoMerge",\s*\{\s*thread:\s*active\.id,\s*allowed:\s*checked\s*\}/)
  assert.match(chatSource, /"chat_mergeReady",\s*\{\s*thread:\s*active\.id\s*\}/)
  assert.match(chatSource, /"handoff_handOff",\s*\{\s*thread:\s*active\.id,\s*target:\s*"Cloud"\s*\}/)
  assert.match(chatSource, /"chat_setMode",\s*\{[\s\S]*?thread:\s*active\.id[\s\S]*?mode:/)
})

it(`Web list URLs, Control D1 list envelopes, and Quint Org/Wallet cell states decode cleanly (spec/billing/index.md, "Story: Never be surprised by a bill"; spec/identity/index.md, "Story: Work as a team")`, () => {
  const controlLists = readFileSync(path.join(repoRoot, "apps/control/src/lists.vibe"), "utf8")
  const org = "org_01J00000000000000000000001" as OrgId
  const project = "prj_01J00000000000000000000001" as ProjectId
  const person = "per_01J00000000000000000000001" as PersonId

  const urls = [
    listUrl("https://slop.example", { kind: "projects", org }),
    listUrl("https://slop.example", { kind: "running", org, project }),
    listUrl("https://slop.example", { kind: "waiting", org, person }),
    listUrl("https://slop.example", { kind: "sections", org, project }),
  ]
  for (const raw of urls) {
    const parsed = new URL(raw)
    const kind = parsed.pathname.split("/").pop() ?? ""
    assert.include(controlLists, `"${kind}"`)
    assert.strictEqual(parsed.searchParams.get("org"), org)
  }

  const projectsFrame = normalizeListEnvelope("projects", {
    kind: "projects",
    org,
    items: [{ project_id: "harbor", name: "Harbor Booking", slug: "harbor", data: { running: 2, waiting: 1 } }],
    limit: 50,
    offset: 0,
  }, 1)
  assert.deepStrictEqual(Schema.decodeUnknownSync(ProjectsFrame)(projectsFrame.state), {
    projects: [{ id: "harbor", name: "Harbor Booking", running: 2, waiting: 1 }],
  })

  const runningFrame = normalizeListEnvelope("running", {
    kind: "running",
    org,
    items: [{ container_id: "c1", status: "running", data: { thread: "t1", title: "Refund flow", harness: "Claude Code", where: "Cloud box", minutes: 4 } }],
    limit: 50,
    offset: 0,
  }, 1)
  assert.deepStrictEqual(Schema.decodeUnknownSync(RunningFrame)(runningFrame.state), {
    running: [{ thread: "t1", title: "Refund flow", harness: "Claude Code", where: "Cloud box", minutes: 4 }],
  })

  const waitingFrame = normalizeListEnvelope("waiting", {
    kind: "waiting",
    org,
    items: [{ ask_id: "ask-1", ask_kind: "deploy", project_id: "harbor", data: { title: "Approve deploy", minutesAgo: 3 } }],
    limit: 50,
    offset: 0,
  }, 1)
  assert.deepStrictEqual(Schema.decodeUnknownSync(WaitingFrame)(waitingFrame.state), {
    waiting: [{ id: "ask-1", title: "Approve deploy", project: "harbor", minutesAgo: 3 }],
  })

  const sectionsFrame = normalizeListEnvelope("sections", {
    kind: "sections",
    org,
    items: [{ section_id: "deposits", title: "Deposits", data: { links: [{ spec: "payments", story: "s4" }] } }],
    limit: 50,
    offset: 0,
  }, 1)
  assert.deepStrictEqual(Schema.decodeUnknownSync(PrdFrame)(sectionsFrame.state), {
    sections: [{ id: "deposits", title: "Deposits", links: [{ spec: "payments", story: "s4" }] }],
  })

  const orgWatch = { schema: OrgFrame, cell: { kind: "org" as const, org }, area: "identity", key: String(person) as InstanceKey }
  const status = { phase: "Deleted", suspended: false, daysDeleted: 3 }
  const normalizedOrg = normalizeCellState(orgWatch, { owners: 1, admins: 0, developers: 1, billers: 0, watched: "Admin", ...status })
  assert.deepStrictEqual(Schema.decodeUnknownSync(OrgFrame)(normalizedOrg), { name: "", role: "Admin", ...status })
  for (const malformed of [{ owners: 1 }, { watched: "Outsider" }, { watched: "Owner", role: null }, { watched: "Owner", role: "Unknown" }]) {
    assert.strictEqual(Schema.decodeUnknownOption(OrgFrame)(normalizeCellState(orgWatch, { ...malformed, ...status }))._tag, "None")
  }
  assert.strictEqual(Schema.decodeUnknownOption(OrgFrame)(normalizeCellState(orgWatch, { watched: "Owner" }))._tag, "None")

  const meterWatch = { schema: MeterFrame, cell: { kind: "org" as const, org }, area: "billing", key: "" as InstanceKey }
  const normalizedMeter = normalizeCellState(meterWatch, {
    spent: 4200,
    cap: 20000,
    trialGranted: true,
    trialDays: 12,
    productionUp: false,
    emptyHours: 72,
  })
  const decodedMeter = Schema.decodeUnknownSync(MeterFrame)(normalizedMeter)
  assert.strictEqual(decodedMeter.spentCents, 4200)
  assert.strictEqual(decodedMeter.capCents, 20000)
  assert.strictEqual(decodedMeter.trialDaysLeft, 12)
  assert.deepStrictEqual(decodedMeter.stop, { stopped: true, leftMinutes: 0 })

  const threadId = "thr_01J00000000000000000000001" as InstanceKey
  const threadsUrl = listUrl("https://slop.example", { kind: "threads", org, project })
  assert.strictEqual(new URL(threadsUrl).pathname, "/api/v1/lists/threads")
  const threadsFrame = normalizeListEnvelope("threads", {
    kind: "threads",
    org,
    items: [{ thread_id: threadId, project_id: project, title: "Simple todo app", stage: "Review", need: "NoNeed", mode: "Build", updated_at: 1700000000000 }],
    limit: 50,
    offset: 0,
  }, 1)
  assert.deepStrictEqual(Schema.decodeUnknownSync(ThreadsFrame)(threadsFrame.state), {
    threads: [{ id: threadId, project, title: "Simple todo app", state: "review", need: "NoNeed", mode: "Build", updatedAt: 1700000000000 }],
  })

  const fiveMinsAgo = Date.now() - 5 * 60_000
  const runningTimestampFrame = normalizeListEnvelope("running", {
    kind: "running",
    org,
    items: [{ container_id: "ctr_01J00000000000000000000001", status: "running", started_at: fiveMinsAgo, data: { thread: threadId, title: "Simple todo app" } }],
  }, 1)
  const decodedRunningTs = Schema.decodeUnknownSync(RunningFrame)(runningTimestampFrame.state)
  assert.isAtLeast(decodedRunningTs.running[0]?.minutes ?? 0, 4)

  const chatWatch = { schema: ChatFrameSchema, cell: { kind: "thread" as const, org, project, thread: threadId as never }, area: "chat", key: threadId }
  const normalizedChat = normalizeCellState(
    chatWatch,
    { stage: "Review", need: "NoNeed", mode: "Build", autoMerge: true, cantMerge: false, checksPassed: true, checksFailed: false, agents: 0, subagents: 0, commands: 0, failures: 0, steers: 1, stopped: false, restarted: false, paused: false, starterLeft: false, merged: false },
    [{
      kind: "chat_meta",
      title: "Simple todo app",
      turns: [
        { id: "u1", role: "user", kind: "message", mode: "Build", text: "a simple todo app", createdAt: 1 },
        { id: "a1", role: "assistant", kind: "ack", text: "Building your todo app.", createdAt: 2 },
      ],
      draftAttachments: [],
      buildState: {
        phase: "ready",
        currentStep: "Preview ready",
        steps: [{ id: "provision", label: "Provision workspace", status: "done" }],
        previewUrl: "https://acme--todo--t1.preview.slop.tech",
        diffFiles: [{ path: "src/App.tsx", additions: 12, deletions: 1, patch: "@@ -1 +1 @@\n-old\n+new" }],
      },
    }],
  )
  const decodedChat = Schema.decodeUnknownSync(ChatFrameSchema)(normalizedChat)
  assert.strictEqual(decodedChat.autoMerge, true)
  assert.strictEqual(decodedChat.threads[0]?.title, "Simple todo app")
  assert.strictEqual(decodedChat.threads[0]?.state, "review")
  assert.strictEqual(decodedChat.threads[0]?.checksPassed, true)
  assert.strictEqual(decodedChat.threads[0]?.messages?.length, 2)
  assert.isUndefined(decodedChat.threads[0]?.previewUrl)

  const projectWatch = { schema: ProjectCellFrame, cell: { kind: "project" as const, org, project }, area: "projects", key: project as unknown as InstanceKey }
  const decodedProject = Schema.decodeUnknownSync(ProjectCellFrame)(normalizeCellState(projectWatch, { name: "", phase: "Provisioning", provisioned: 2, running: 1, waiting: 0, mirrored: false }, [{ kind: "project_meta", name: "Simple todo", prompt: "a simple todo app", createdAt: 1 }]))
  assert.strictEqual(decodedProject.name, "Simple todo")
  assert.strictEqual(decodedProject.provisioned, 2)

  const checksWatch = { schema: ChecksCellFrame, cell: { kind: "project" as const, org, project }, area: "checks", key: threadId }
  const decodedChecks = Schema.decodeUnknownSync(ChecksCellFrame)(normalizeCellState(checksWatch, { trigger: "Push", position: 6, result: "Running", reused: 1, billed: 14, shows: "NoEvidence", opened: false }))
  assert.strictEqual(decodedChecks.stages.length, 10)
  assert.strictEqual(decodedChecks.stages[5]?.state, "ok")
  assert.strictEqual(decodedChecks.stages[6]?.state, "run")

  const hostingWatch = { schema: HostingCellFrame, cell: { kind: "project" as const, org, project }, area: "hosting", key: "" as InstanceKey }
  const sha = "b".repeat(40)
  const previewUrl = `https://tenant.slop.tech/_slop/preview/${"a".repeat(64)}/${sha}/`
  const decodedHosting = Schema.decodeUnknownSync(HostingCellFrame)(normalizeCellState(hostingWatch, { pushed: 1, production: 0, paused: false, stopped: false }, [{ kind: "hosting_detail", previews: [{ thread: 1, threadId, sha, previewUrl, state: "Live" }] }]))
  assert.strictEqual(decodedHosting.previews[0]?.previewUrl, previewUrl)
  assert.strictEqual(normalizePreviewUrl(previewUrl, sha), previewUrl)
  assert.isUndefined(normalizePreviewUrl(previewUrl, sha, "staging.slop.tech"))
  assert.isUndefined(normalizePreviewUrl(previewUrl.replace("tenant.", "tenant-stage."), sha, "slop.tech"))
  assert.isUndefined(normalizePreviewUrl("acme--todo--t1.preview.slop.tech"))
  const invalid = [
    previewUrl.replace("https:", "http:"), previewUrl.replace("tenant.", "tenant.slop.tech.example."),
    previewUrl.replace("tenant.", "user@tenant."), previewUrl.replace("tech/", "tech:443/"),
    previewUrl.replace(sha, "c".repeat(40)), previewUrl.replace("a".repeat(64), "a".repeat(63)),
    previewUrl + "?continue=elsewhere", previewUrl + "#fragment", "https://acme--todo--t1.preview.slop.tech",
    "https://slop.tech/signin", "https://staging.slop.tech", "http://acme--todo--t1.preview.slop.tech",
    "https://user@acme--todo--t1.preview.slop.tech", "https://acme--todo--t1.preview.slop.tech.example",
    "https://acme--todo--t1.preview.slop.tech:443/login", "https://acme--todo--t2.preview.slop.tech",
    "javascript:alert(1)", "data:text/html,preview", "//acme--todo--t1.preview.slop.tech",
  ]
  const blocked = Schema.decodeUnknownSync(HostingCellFrame)(normalizeCellState(hostingWatch, {}, [{
    kind: "hosting_detail", previews: [...invalid.map((previewUrl) => ({ thread: 1, threadId, sha, previewUrl, state: "Live" })), { thread: 1, threadId, previewUrl, state: "Live" }],
  }]))
  assert.isFalse(blocked.previews.some((entry) => entry.state === "Live" || entry.previewUrl !== undefined))

  const containerWatch = { schema: ContainerCellFrame, cell: { kind: "container" as const, org, project, container: "ctr_01J00000000000000000000001" as never }, area: "containers", key: "ctr_01J00000000000000000000001" as InstanceKey }
  const decodedContainer = Schema.decodeUnknownSync(ContainerCellFrame)(normalizeCellState(containerWatch, { phase: "Busy", restored: true, runs: 1, stopped: false }, [{ kind: "container_detail", sandboxId: "sbx-1", currentCommand: "pnpm test" }]))
  assert.strictEqual(decodedContainer.phase, "Busy")
  assert.strictEqual(decodedContainer.sandboxId, "sbx-1")

  const handoffWatch = { schema: HandoffCellFrame, cell: { kind: "thread" as const, org, project, thread: threadId as never }, area: "handoff", key: "" as InstanceKey }
  const decodedHandoff = Schema.decodeUnknownSync(HandoffCellFrame)(normalizeCellState(handoffWatch, { driver: "Local", machineAway: true, turn: false }))
  assert.strictEqual(decodedHandoff.asleepDevice, "Your computer")
})
