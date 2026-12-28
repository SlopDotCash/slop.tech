// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change"; spec/containers/index.md, "Story: Start working in seconds"; spec/projects/index.md, "Story: Start a project from a prompt"
import type { PreviewPosition } from "../PreviewPicker.tsx"
import { AdditionalExpectations, AppAccessRequest, ApiChecks, checkedApiKey, checksRunKey, ExpectationIndex, ids, ListingSchema, matchesCheckRun, revisionChecksKey, surplusModels, SurplusTier, SourceRevisionSchema, threadNumberOf, type InstanceKey, type OrgId, type ProjectId, type ThreadId } from "@vc/kit"
import { Schema } from "effect"
import { type PromptAttachment, toAttachmentInput } from "../../attachments.ts"
import {
  type CellWatch,
  ChecksCellFrame,
  ContainerCellFrame,
  type CheckStageRow,
  HandoffCellFrame,
  HostingCellFrame,
  normalizePreviewUrl,
  ProjectCellFrame,
  type ThreadRow,
  type Watch,
} from "../../frames.vibe"
import type { SentTurn } from "../../location.ts"
import type { Frame } from "../../shell/watches.ts"

export const modelName = (tier: SurplusTier) => surplusModels[tier].name

export const ThreadStateSchema = Schema.Literals(["unstarted", "working", "waiting", "review", "done"])
export const ThreadNeedSchema = Schema.Literals(["NoNeed", "Question", "Approval", "Retry"])

export const AttachmentSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  mimeType: Schema.String,
  kind: Schema.Literals(["Image", "Html", "Pdf", "Markdown", "Text"]),
  bytes: Schema.Number,
  content: Schema.optional(Schema.String),
  sha256: Schema.optional(Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/))),
  encoding: Schema.optional(Schema.Literals(["utf8", "base64"])),
})

export const CheckStageSchema = Schema.Struct({
  access: Schema.optional(AppAccessRequest),
  name: Schema.String,
  label: Schema.optional(Schema.String),
  state: Schema.Literals(["ok", "run", "fail", "wait", "off"]),
  secs: Schema.optional(Schema.Number),
  cached: Schema.optional(Schema.Boolean),
  log: Schema.optional(Schema.String),
})

export const BuildStepSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  status: Schema.Literals(["pending", "running", "done", "failed"]),
  checkedApi: Schema.optional(Schema.String),
  startedAt: Schema.optional(Schema.Number),
  finishedAt: Schema.optional(Schema.Number),
})

export const BuildStateSchema = Schema.Struct({
  apiChecks: Schema.optional(ApiChecks),
  failedExpectation: Schema.optional(ExpectationIndex),
  alsoMissing: Schema.optional(AdditionalExpectations),
  requirements: Schema.optional(Schema.String),
  listing: Schema.optional(ListingSchema),
  phase: Schema.Literals(["idle", "provisioning", "container", "writing", "checking", "previewing", "ready", "waiting", "failed", "done"]),
  currentStep: Schema.String,
  steps: Schema.Array(BuildStepSchema),
  containerId: Schema.optional(Schema.String),
  sandboxId: Schema.optional(Schema.String),
  branch: Schema.optional(Schema.String),
  runKey: Schema.optional(Schema.String),
  developing: Schema.optional(Schema.Boolean),
  developError: Schema.optional(Schema.String),
  repairable: Schema.optional(Schema.Boolean),
  mergeError: Schema.optional(Schema.String),
  sha: Schema.optional(Schema.String),
  threadSha: Schema.optional(SourceRevisionSchema.fields.sha),
  previewUrl: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
  updatedAt: Schema.optional(Schema.Number),
})

export const MessageSchema = Schema.Struct({
  id: Schema.String,
  clientId: Schema.optional(Schema.String),
  from: Schema.Literals(["user", "agent", "system"]),
  tier: Schema.optional(SurplusTier),
  kind: Schema.optional(Schema.Literals(["message", "ack", "progress", "question", "summary", "error"])),
  failedCheck: Schema.optional(Schema.Literal(true)),
  text: Schema.String,
  mode: Schema.optional(Schema.Literals(["plan", "build"])),
  attachments: Schema.optional(Schema.Array(AttachmentSchema)),
  createdAt: Schema.optional(Schema.Number),
  previewUrl: Schema.optional(Schema.String),
})

export const TurnSchema = Schema.Struct({
  seq: Schema.Number,
  action: Schema.Literals(["startThread", "steer", "answer", "addToGoal", "applyCheckpoint"]),
  mode: Schema.Literals(["Plan", "Build", "plan", "build"]),
  tier: Schema.optional(SurplusTier),
  text: Schema.optional(Schema.String),
  attachments: Schema.Array(AttachmentSchema),
})

export const ThreadSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  workerGoal: Schema.optional(Schema.String),
  state: ThreadStateSchema,
  need: Schema.optional(ThreadNeedSchema),
  mode: Schema.optional(Schema.Literals(["plan", "build"])),
  harness: Schema.optional(Schema.String),
  where: Schema.optional(Schema.String),
  conflict: Schema.optional(Schema.Boolean),
  asleepDevice: Schema.optional(Schema.String),
  previewUrl: Schema.optional(Schema.String),
  messages: Schema.optional(Schema.Array(MessageSchema)),
  turns: Schema.optional(Schema.Array(TurnSchema)),
  draftAttachments: Schema.optional(Schema.Array(AttachmentSchema)),
  unstarted: Schema.optional(Schema.Boolean),
  checksPassed: Schema.optional(Schema.Boolean),
  checksFailed: Schema.optional(Schema.Boolean),
  agents: Schema.optional(Schema.Number),
  subagents: Schema.optional(Schema.Number),
  commands: Schema.optional(Schema.Number),
  failures: Schema.optional(Schema.Number),
  steers: Schema.optional(Schema.Number),
  stopped: Schema.optional(Schema.Boolean),
  applyingCheckpoint: Schema.optional(Schema.Literal(true)),
  savedBuild: Schema.optional(Schema.Struct({
    turnId: Schema.optional(Schema.NonEmptyString),
    checkpoint: Schema.optional(Schema.Literal(true)),
  })),
  requiresFreshInstruction: Schema.optional(Schema.Boolean),
  restarted: Schema.optional(Schema.Boolean),
  paused: Schema.optional(Schema.Boolean),
  starterLeft: Schema.optional(Schema.Boolean),
  merging: Schema.optional(Schema.Boolean),
  merged: Schema.optional(Schema.Boolean),
  setAside: Schema.optional(Schema.Boolean),
  buildState: Schema.optional(BuildStateSchema),
  containerId: Schema.optional(Schema.String),
  sandboxId: Schema.optional(Schema.String),
  error: Schema.optional(Schema.String),
})

export const SwarmGoalSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  done: Schema.Number,
  total: Schema.Number,
  running: Schema.Boolean,
})

// spec/swarm/index.md, "Story: Give a goal and let it run"
const count = Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0)))
const taskCounts = {
  blocked: count, ready: count, running: count, retrying: count, review: count, waiting: count,
  stopped: count, merged: count, dropped: count,
}

// spec/swarm/index.md, "A goal is done only when no task is left and the checks pass on the result"
const pendingGoal = { phase: Schema.Literals(["Draft", "Running", "Stopped"]), checked: Schema.Boolean }
const checkedGoal = { phase: Schema.Literal("Done"), checked: Schema.Literal(true) }
const CountedGoal = Schema.Union([
  Schema.Struct({ ...pendingGoal, ...taskCounts }),
  Schema.Struct({ ...checkedGoal, ...taskCounts }),
])
const WorkerGoalFrame = Schema.Union([
  CountedGoal,
  Schema.Struct(pendingGoal),
  Schema.Struct(checkedGoal),
])

// spec/swarm/index.md, "A goal counts its tasks as blocked, ready, running, retrying, ready for review, waiting on me, stopped, merged or dropped"
export function goalProgress(goal: typeof CountedGoal.Type) {
  const status = goal.phase === "Done" ? "Goal complete" : goal.phase === "Stopped" ? "Goal stopped" : "Goal running"
  const { blocked, ready, running, retrying, review, waiting, stopped, merged, dropped } = goal
  const counts = [blocked, ready, running, retrying, review, waiting, stopped, merged, dropped]
  const details = [status]
  if (counts.every((n) => n !== undefined)) {
    const total = counts.reduce((sum, n) => sum + n, 0)
    if (Number.isSafeInteger(total)) details.push(`${total} ${total === 1 ? "task" : "tasks"}`)
  }
  if (merged !== undefined) details.push(`${merged} merged`)
  if (dropped !== undefined) details.push(`${dropped} dropped`)
  if (review) details.push(`${review} in review`)
  if (waiting) details.push(`${waiting} waiting`)
  if (running) details.push(`${running} running`)
  if (blocked) details.push(`${blocked} blocked`)
  if (ready) details.push(`${ready} ready`)
  if (retrying) details.push(`${retrying} retrying`)
  if (stopped) details.push(`${stopped} stopped`)
  return details.join(" · ")
}

export const workerGoalOf = (org: OrgId, project: ProjectId, goal?: string): CellWatch<typeof WorkerGoalFrame.Type> | undefined =>
  goal !== undefined && ids.parse("OrgId", org) && ids.parse("ProjectId", project)
    ? { schema: WorkerGoalFrame, cell: { kind: "project", org, project }, area: "swarm", key: goal as InstanceKey }
    : undefined

export const ChatFrameSchema = Schema.Struct({
  autoMerge: Schema.optional(Schema.Boolean),
  goal: Schema.optional(SwarmGoalSchema),
  threads: Schema.Array(ThreadSchema),
})

export function remainingWork(requirements?: string) {
  const open = requirements?.split(/^## /m).find((section) => /^Remaining work[ \t]*\r?\n/i.test(section))
  const body = open?.split("\n").slice(1).join("\n").trim()
  return body && !/^(?:[-*] )?(?:none|nothing outstanding|n\/a)\.?$/i.test(body) ? body : undefined
}

export type Thread = Schema.Schema.Type<typeof ThreadSchema>

// spec/chat/index.md, "A swarm thread follows the latest worker report for its own task"
export function workerTask(thread: Thread) {
  if (thread.workerGoal === undefined) return undefined
  const target = { goal: thread.workerGoal, thread: thread.id }
  switch (thread.state) {
    case "working": return { ...target, which: "Working" } as const
    case "waiting": return thread.need === "Retry" ? { ...target, which: "Stuck" } as const : undefined
    case "review": return {
      ...target,
      which: thread.conflict ? "Conflicted" : thread.checksFailed ? "ChecksFailed" : thread.checksPassed ? "Passed" : "Unchecked",
    } as const
    case "done":
    case "unstarted": return undefined
  }
}

function backendVerified(thread: Thread | undefined, head: ChecksCellFrame | undefined, revision: ChecksCellFrame | undefined) {
  if (!thread || thread.checksFailed || head?.result !== "Passed" || head.external) return false
  const build = thread.buildState
  if (!build?.requirements || !build.apiChecks?.length || !Schema.is(SourceRevisionSchema.fields.sha)(build.sha) || /^0+$/.test(build.sha)) return false
  const expected = checkedApiKey(build.sha, build.requirements, build.apiChecks)
  if (thread.merged) {
    return thread.state === "done" && build.phase === "done" && !build.runKey &&
      head.thread === "main" && head.checkedApi === expected && revision?.result === "Passed" && !revision.external &&
      revision.thread === "main" && revision.runKey === head.runKey && revision.checkedApi === expected
  }
  const branch = `thread/${thread.id}`
  if (!thread.checksPassed || !followsBranch(thread) || (build.phase !== "previewing" && build.phase !== "ready") ||
      build.threadSha !== build.sha || build.branch !== branch ||
      build.runKey !== checksRunKey(`refs/heads/${branch}`, build.sha)) return false
  const step = build.steps.find(item => item.id === "checks")
  return step?.status === "done" && step.checkedApi === expected
}

function failedOutcomes(thread: Thread | undefined) {
  if (!thread || thread.merged || thread.checksPassed) return []
  const failed = thread.state === "review" ? thread.checksFailed
    : thread.state === "waiting" && (thread.need === "Question" || thread.need === "Retry")
  const build = thread.buildState
  const branch = `thread/${thread.id}`
  if (!failed || build?.phase !== "failed" || !build.failedExpectation ||
      !Schema.is(SourceRevisionSchema.fields.sha)(build.sha) || /^0+$/.test(build.sha) ||
      (build.threadSha ?? build.sha) !== build.sha || (build.branch ?? branch) !== branch ||
      build.runKey !== checksRunKey(`refs/heads/${branch}`, build.sha)) return []
  const rows = build.apiChecks
  if (!rows?.[build.failedExpectation - 1]) return []
  const positions = new Set([build.failedExpectation, ...(build.alsoMissing ?? [])])
  return rows.filter((_, index) => positions.has(index + 1))
}

export function backendStatus(thread: Thread | undefined, chat: Frame<ChatFrame>, head: Frame<ChecksCellFrame>, revision: Frame<ChecksCellFrame>) {
  const source = thread?.merged ? revisionSource(thread, thread.id, undefined) : undefined
  const current = chat.kind === "value" && !chat.refreshing && head.kind === "value" && !head.refreshing
    ? currentChecks(thread, head.value, source) : undefined
  const latest = source && revision.kind === "value" && !revision.refreshing
    ? currentChecks(thread, revision.value, source) : undefined
  const showFailure = current?.result === "Failed"
  return {
    verified: backendVerified(thread, current, latest),
    failed: showFailure ? failedOutcomes(thread) : [],
    showFailure,
  }
}

export function planReady(thread: Thread): boolean {
  const last = thread.messages?.at(-1)
  return !thread.savedBuild && thread.mode === "plan" && thread.state === "waiting" && thread.need === "Question" &&
    !thread.paused && !thread.error && thread.buildState?.phase === "waiting" && Boolean(thread.buildState.requirements?.trim()) &&
    last?.from === "agent" && last.mode === "plan" && last.kind === "question" && last.text === thread.buildState.requirements
}

export type ChatMessage = Schema.Schema.Type<typeof MessageSchema>
export type ChatFrame = Schema.Schema.Type<typeof ChatFrameSchema>
export type BuildStep = Schema.Schema.Type<typeof BuildStepSchema>
export type CheckStage = Schema.Schema.Type<typeof CheckStageSchema>
export type SendTool = "chat_answer" | "chat_addToGoal" | "chat_startThread" | "chat_steer"

export const chatOf = (org: OrgId, project: ProjectId, thread: ThreadId): Watch<ChatFrame> => ({
  schema: ChatFrameSchema,
  cell: { kind: "thread", org, project, thread },
  area: "chat",
  key: (ids.parse("ThreadId", thread) ? thread : "") as InstanceKey,
})

export const projectStateOf = (org: OrgId, project: ProjectId): Watch<ProjectCellFrame> | undefined =>
  ids.parse("OrgId", org) && ids.parse("ProjectId", project)
    ? { schema: ProjectCellFrame, cell: { kind: "project", org, project }, area: "projects", key: project as unknown as InstanceKey }
    : undefined

export const canShowImport = (active: Thread | undefined, selectedThread: string | undefined) =>
  selectedThread === undefined && (!active || (active.state === "unstarted" && !active.buildState?.sha))

export function revisionSource(active: Thread | undefined, selectedThread: string | undefined, project: ProjectCellFrame | undefined) {
  if (active?.merged && active.buildState?.sha) return { sha: active.buildState.sha, ref: "refs/heads/main" }
  return canShowImport(active, selectedThread) ? project?.importRevision : undefined
}

export const revisionChecks = (org: OrgId, project: ProjectId, source: ProjectCellFrame["importRevision"], scope: "revision" | "branch" = "revision"): CellWatch<ChecksCellFrame> | undefined =>
  source && Schema.is(SourceRevisionSchema.fields.sha)(source.sha) && Schema.is(SourceRevisionSchema.fields.ref)(source.ref)
    ? { schema: ChecksCellFrame, cell: { kind: "project", org, project }, area: "checks", key: scope === "branch" ? source.ref as InstanceKey : revisionChecksKey(source.ref, source.sha) }
    : undefined

export const followsBranch = (active: Thread | undefined) =>
  active?.state === "review" && !active.merged && active.workerGoal === undefined && !active.applyingCheckpoint && !active.setAside

export function backendWatch(org: OrgId, project: ProjectId, thread: ThreadId, active: Thread | undefined) {
  if (!active || active.id !== thread || !active.buildState?.apiChecks?.length) return undefined
  if (active.merged) return revisionChecks(org, project, revisionSource(active, thread, undefined), "branch")
  if (!(followsBranch(active) && (active.checksPassed || active.checksFailed)) && !failedOutcomes(active).length) return undefined
  return checksOf(org, project, thread, active, true)
}

export const checksOf = (org: OrgId, project: ProjectId, thread: ThreadId, active: Thread, followBranch: boolean): Watch<ChecksCellFrame> | undefined => {
  const build = active.buildState
  if (active.id !== thread || active.state === "unstarted" || active.state === "working" || !build || !Schema.is(SourceRevisionSchema.fields.sha)(build.sha)) return undefined
  if (!ids.parse("OrgId", org) || !ids.parse("ProjectId", project) || !ids.parse("ThreadId", thread)) return undefined
  const ref = `refs/heads/thread/${thread}`
  const key = checksRunKey(ref, build.sha)
  return build.runKey === key ? { schema: ChecksCellFrame, cell: { kind: "project", org, project }, area: "checks", key: followBranch ? ref as InstanceKey : key } : undefined
}

export function currentChecks(active: Thread | undefined, checks: ChecksCellFrame | undefined, source: ProjectCellFrame["importRevision"], followBranch = false) {
  if (source) {
    const trigger = source.ref === "refs/heads/main" ? "Merge" : "Push"
    return checks?.trigger === trigger && checks.sha === source.sha && matchesCheckRun(checks.runKey, source.ref, source.sha) ? checks : undefined
  }
  if (!active || checks?.trigger !== "Push" || checks.thread !== active.id || !Schema.is(SourceRevisionSchema.fields.sha)(checks.sha) ||
      /^0+$/.test(checks.sha) || checks.runKey !== checksRunKey(`refs/heads/thread/${active.id}`, checks.sha)) return undefined
  return followBranch || (checks.runKey === active.buildState?.runKey && checks.sha === active.buildState?.sha) ? checks : undefined
}

export function revisionActivityOf(org: OrgId, project: ProjectId, checks?: ChecksCellFrame): CellWatch<ContainerCellFrame> | undefined {
  if (!checks?.runKey || checks.result !== "Running" || checks.external || checks.position !== 0) return undefined
  const container = ids.parse("ContainerId", checks.container)
  if (!container) return undefined
  return { schema: ContainerCellFrame, area: "containers", cell: { kind: "container", org, project, container }, key: container as unknown as InstanceKey }
}

export const hostingOf = (org: OrgId, project: ProjectId): Watch<HostingCellFrame> => ({
  schema: HostingCellFrame,
  cell: { kind: "project", org, project },
  area: "hosting",
  key: "" as InstanceKey,
})

export const handoffOf = (org: OrgId, project: ProjectId, thread: ThreadId): Watch<HandoffCellFrame> | undefined =>
  ids.parse("OrgId", org) && ids.parse("ProjectId", project) && ids.parse("ThreadId", thread)
    ? { schema: HandoffCellFrame, cell: { kind: "thread", org, project, thread }, area: "handoff", key: "" as InstanceKey }
    : undefined

export const messagesFromThread = (thread: Thread): ReadonlyArray<ChatMessage> => {
  if (thread.messages && thread.messages.length > 0) return thread.messages
  if (!thread.turns || thread.turns.length === 0) return []
  return thread.turns.map((turn) => ({
    id: `turn-${turn.seq}`,
    from: "user" as const,
    tier: turn.tier,
    text: turn.text ?? "",
    mode: turn.mode.toLowerCase() === "plan" ? ("plan" as const) : ("build" as const),
    attachments: turn.attachments,
  }))
}

export const reconcileMessages = (
  thread: Thread,
  keptSentTurn: SentTurn | undefined,
  localMessages: ReadonlyArray<ChatMessage>,
): ReadonlyArray<ChatMessage> => {
  const serverMessages = messagesFromThread(thread)
  const serverUserMessages = serverMessages.filter((msg) => msg.from === "user")
  const serverClientIds = new Set(serverMessages.map((msg) => msg.clientId).filter((id): id is string => typeof id === "string"))
  const remainingServerTexts = serverUserMessages.map((msg) => msg.text.trim())

  const keptList: ReadonlyArray<ChatMessage> =
    keptSentTurn && serverUserMessages.length === 0
      ? [{ id: "kept-initial", from: "user", text: keptSentTurn.text, tier: keptSentTurn.tier, mode: "build", attachments: keptSentTurn.attachments }]
      : []

  const pendingLocal: Array<ChatMessage> = []
  for (const msg of localMessages) {
    if (msg.clientId && serverClientIds.has(msg.clientId)) continue
    if (msg.from === "user") {
      const idx = remainingServerTexts.indexOf(msg.text.trim())
      if (idx >= 0) {
        remainingServerTexts.splice(idx, 1)
        continue
      }
    }
    pendingLocal.push(msg)
  }

  const transcript = serverMessages.filter((msg) => msg.kind !== "error" || !msg.text.includes(legacySetupFailure))
  return [...keptList, ...transcript, ...pendingLocal]
}

const legacySetupFailure = "The build machine could not complete the checks. Retry the build before changing the app."

export function buildProblem(active: Thread) {
  const error = active.error ?? active.buildState?.error
  return error?.includes(legacySetupFailure) ? "Setup stopped before checks ran." : error
}

export function retryFor(active: Thread) {
  const build = active.buildState
  if (active.workerGoal !== undefined || active.savedBuild || active.requiresFreshInstruction || active.paused || active.starterLeft ||
      (active.state !== "waiting" && active.state !== "review")) return undefined
  if (active.state !== "waiting" || active.need !== "Question" || build?.phase !== "failed" || build.repairable ||
      (!build.sha && !build.runKey)) return { kind: "build" } as const
  if (active.draftAttachments?.length || !build.sha || (build.threadSha ?? build.sha) !== build.sha ||
      build.branch !== `thread/${active.id}` || build.runKey !== checksRunKey(`refs/heads/${build.branch}`, build.sha)) return { kind: "instruction" } as const
  return { kind: "checks", sha: build.sha } as const
}

export const sendActionFor = (active: Thread, goalActive: boolean): { readonly tool: SendTool; readonly label: string } => {
  if (active.state === "waiting") return { tool: "chat_answer", label: "Send" }
  if (active.state === "done") return { tool: "chat_startThread", label: "Start new thread" }
  if (active.id === "root" || active.unstarted || active.state === "unstarted") {
    return goalActive ? { tool: "chat_addToGoal", label: "Add to goal" } : { tool: "chat_startThread", label: "Send" }
  }
  return { tool: "chat_steer", label: "Send" }
}

export const buildSendInput = (
  tool: SendTool,
  org: OrgId,
  project: ProjectId,
  thread: string,
  mode: "build" | undefined,
  text: string,
  attachments: ReadonlyArray<PromptAttachment>,
  clientId?: string,
  tier: SurplusTier = "Normal",
): Record<string, unknown> => {
  const attachmentPayload = attachments.map(toAttachmentInput)
  const base: Record<string, unknown> = {
    org,
    project,
    thread,
    tier,
    ...(clientId ? { clientId } : {}),
    attachments: attachmentPayload,
  }
  if (tool === "chat_answer") return text ? { ...base, answer: text, message: text } : base
  if (tool === "chat_addToGoal") return text ? { ...base, note: text, message: text } : base
  if (tool === "chat_startThread") return { ...base, ...(mode && { mode }), ...(text && { prompt: text, message: text }) }
  return text ? { ...base, note: text, message: text } : base
}

export const viewports = [
  { label: "Desktop", width: "w-full" },
  { label: "Tablet", width: "w-3xl max-w-none" },
  { label: "Mobile", width: "w-[375px] max-w-full" },
] as const

export type PreviewPoint = PreviewPosition & { readonly viewport: (typeof viewports)[number]["label"] }

export const previewLocation = ({ x, y, width, height, viewport }: PreviewPoint) =>
  `${viewport} preview (${width} × ${height}) · ${x}% from the left, ${y}% from the top`

export type ResolvedPreview =
  | { readonly state: "Live"; readonly sha: string; readonly url: string; readonly displayUrl: string }
  | { readonly state: "Lapsed" | "NeedsLink" | "None"; readonly url?: never; readonly displayUrl?: never; readonly previous?: never }
  | {
      readonly state: "Building" | "Failed" | "Stopped"
      readonly url?: never
      readonly displayUrl?: never
      readonly previous?: { readonly url: string; readonly sha: string }
    }

function currentPreview(active: Thread, hosting: HostingCellFrame | undefined) {
  const thread = threadNumberOf(active.id)
  const entries = hosting?.previews.filter((p) => p.thread === thread)
  return entries?.length === 1 && entries[0]?.threadId === active.id ? entries[0] : undefined
}

export function pushedPreview(active: Thread, sha: string, hosting: HostingCellFrame | undefined) {
  if (!hosting || hosting.paused || hosting.stopped || active.paused || active.stopped) return undefined
  const current = currentPreview(active, hosting)
  return current?.state === "Live" && current.sha === sha
    ? normalizePreviewUrl(current.previewUrl, sha, window.location.hostname) : undefined
}

export const resolvePreview = (
  active: Thread,
  checks: ChecksCellFrame | undefined,
  hosting: HostingCellFrame | undefined,
): ResolvedPreview => {
  if (active.paused || active.merged || hosting?.paused || hosting?.stopped) return { state: "None" }
  const current = currentPreview(active, hosting)
  const prior = current?.sha && (current.state === "Building" || current.state === "Failed") &&
    (!active.buildState?.sha || active.buildState.sha === current.sha) ? current.lastGood : undefined
  const previousUrl = prior && normalizePreviewUrl(prior.previewUrl, prior.sha, window.location.hostname)
  const previous = prior && previousUrl ? { url: previousUrl, sha: prior.sha } : undefined
  if (active.stopped || checks?.result === "Cancelled") return { state: "Stopped", previous }
  if (active.checksFailed || (active.buildState?.phase === "failed" && !active.buildState.mergeError) || checks?.result === "Failed") return { state: "Failed", previous }
  if (active.state === "working" || checks?.result === "Running") return { state: "Building", previous }
  if (active.state !== "review" || !active.checksPassed || active.error || checks?.result !== "Passed" ||
    !checks.sha || !current || checks.sha !== current.sha) return { state: "None" }
  if (current.state === "Lapsed" || current.state === "NeedsLink") return { state: current.state }
  if (current.state !== "Live") return { state: current.state, previous }
  const url = normalizePreviewUrl(current.previewUrl, checks.sha, window.location.hostname)
  return url ? { state: "Live", sha: checks.sha, url, displayUrl: new URL(url).host } : { state: "Failed" }
}

export interface ResolvedChecks {
  readonly stages: ReadonlyArray<CheckStage>
  readonly checkLog: string | undefined
  readonly passed: number
  readonly total: number
  readonly activity: string | undefined
  readonly failedStage: string | undefined
  readonly result: "Idle" | "Running" | "Passed" | "Failed" | "Cancelled"
  readonly shows: string | undefined
}

const checkDetails = (log?: string) => log?.split("\n").filter((line) => !line.includes(legacySetupFailure)).join("\n").trim() || undefined

const mapCheckRow = (row: CheckStageRow): CheckStage => ({
  name: row.name,
  ...(row.access && { access: row.access }),
  ...(row.label !== undefined ? { label: row.label } : {}),
  state: row.state,
  ...(row.secs !== undefined ? { secs: row.secs } : {}),
  ...(row.cached !== undefined ? { cached: row.cached } : {}),
  log: checkDetails(row.log),
})

const revisionLabels = {
  Checkout: "Preparing the source",
  Install: "Installing dependencies",
  Generate: "Generating modules",
  Verify: "Checking the app",
  Models: "Checking the app model",
  Simulation: "Simulating user actions",
  Types: "Checking the code",
  Proofs: "Verifying the rules",
  Tests: "Running app tests",
  Stories: "Checking user journeys",
  Browser: "Testing in a browser",
  Review: "Checking the requirements",
  Replay: "Replaying user journeys",
  Package: "Building the preview",
  Report: "Collecting results",
} as const

export const resolveChecks = (checksState: ChecksCellFrame | undefined, activity?: ContainerCellFrame["activity"]): ResolvedChecks => {
  const pending = checksState?.result === "Running" && checksState.position === 0 && checksState.runKey
  const progress = !pending ? undefined : checksState.external ? "Running GitHub Actions"
    : !checksState.container ? undefined : activity?.runKey === pending ? revisionLabels[activity.step] : "Starting the build"
  const stages = progress ? [] : checksState?.stages.map(mapCheckRow) ?? []
  const passed = stages.filter((s) => s.state === "ok").length
  const running = stages.find((s) => s.state === "run")
  const failed = stages.find((s) => s.state === "fail")
  const stageLogs = stages
    .filter((s) => typeof s.log === "string" && s.log.trim() !== "")
    .map((s) => `[${s.label ?? s.name}]\n${s.log}`)
    .join("\n\n")
  const checkLog = checkDetails(checksState?.checkLog) || stageLogs || undefined
  return {
    stages,
    checkLog,
    passed,
    total: stages.length,
    activity: progress ?? (running ? `Checking ${running.label ?? running.name}` : undefined),
    failedStage: failed ? (failed.label ?? failed.name) : undefined,
    result: checksState?.result ?? "Idle",
    shows: checksState && checksState.shows !== "NoEvidence" ? checksState.shows : undefined,
  }
}

export function deriveBuildSteps(active: Thread, checks: ResolvedChecks, preview: ResolvedPreview): ReadonlyArray<BuildStep> {
  const { buildState } = active
  const planning = active.mode === "plan"
  const writing = active.state === "working" && !active.stopped
  const ready = active.state === "review" || active.state === "done"
  const preparing = writing && (buildState?.phase === "provisioning" || buildState?.phase === "container")
  const steps: BuildStep[] = [{
    id: "setup", label: "Set up workspace", status: preparing ? "running" : "done",
  }, {
    id: "code", label: planning ? "Draft plan" : "Make changes",
    status: active.error ? "failed" : ready || planReady(active) ? "done" : writing && !preparing ? "running" : "pending",
  }]
  if (active.workerGoal !== undefined) {
    steps.splice(0, 2, { id: "worker", label: "Worker task", status: ready ? "done" : active.state === "waiting" ? "failed" : "running" })
  }
  if (planning) return steps
  steps.push({
    id: "checks", label: "Run checks",
    status: active.checksFailed || checks.result === "Failed" ? "failed" : checks.result === "Passed" ? "done"
      : checks.result === "Running" || (ready && !active.stopped && checks.result === "Idle") ? "running" : "pending",
  }, {
    id: "preview", label: "Prepare preview",
    status: preview.state === "Live" || preview.state === "NeedsLink" ? "done"
      : preview.state === "Failed" && checks.result === "Passed" ? "failed"
      : checks.result === "Passed" && preview.state !== "Lapsed" && !active.merged ? "running" : "pending",
  })
  if (buildState?.developing || buildState?.developError) steps.push({
    id: "develop", label: "Save changes to develop", status: buildState.developing ? "running" : "failed",
  })
  return steps
}

export const projectThreads = (
  liveThreads: ReadonlyArray<Thread>,
  listedThreads: ReadonlyArray<ThreadRow> | undefined,
  active: Thread,
): ReadonlyArray<Thread> => {
  const byId = new Map<string, Thread>()
  for (const row of listedThreads ?? []) {
    if (!row.id) continue
    byId.set(row.id, {
      id: row.id,
      title: row.title,
      workerGoal: row.workerGoal,
      state: row.state,
      ...(row.need !== undefined ? { need: row.need } : {}),
      ...(row.mode !== undefined ? { mode: row.mode === "Plan" ? "plan" : "build" } : {}),
      unstarted: row.state === "unstarted",
      messages: [],
    })
  }
  for (const item of liveThreads) {
    byId.set(item.id, item)
  }
  byId.set(active.id, active)
  return [...byId.values()]
}
