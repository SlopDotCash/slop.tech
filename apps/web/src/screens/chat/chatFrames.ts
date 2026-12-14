// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change"; spec/containers/index.md, "Story: Start working in seconds"; spec/projects/index.md, "Story: Start a project from a prompt"
import type { PreviewPosition } from "../PreviewPicker.tsx"
import { checksRunKey, ids, ListingSchema, surplusModels, SurplusTier, SourceRevisionSchema, threadNumberOf, type InstanceKey, type OrgId, type ProjectId, type ThreadId } from "@vc/kit"
import { Schema } from "effect"
import { type PromptAttachment, toAttachmentInput } from "../../attachments.ts"
import {
  type CellWatch,
  ChecksCellFrame,
  type CheckStageRow,
  ContainerCellFrame,
  HandoffCellFrame,
  HostingCellFrame,
  normalizePreviewUrl,
  ProjectCellFrame,
  type ThreadRow,
  type Watch,
} from "../../frames.vibe"
import type { SentTurn } from "../../location.ts"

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
  name: Schema.String,
  label: Schema.optional(Schema.String),
  state: Schema.Literals(["ok", "run", "fail", "wait", "off"]),
  secs: Schema.optional(Schema.Number),
  cached: Schema.optional(Schema.Boolean),
  log: Schema.optional(Schema.String),
})

export const DiffFileSchema = Schema.Struct({
  path: Schema.String,
  additions: Schema.Number,
  deletions: Schema.Number,
  patch: Schema.String,
})

export const BuildStepSchema = Schema.Struct({
  id: Schema.String,
  label: Schema.String,
  status: Schema.Literals(["pending", "running", "done", "failed"]),
  detail: Schema.optional(Schema.String),
  startedAt: Schema.optional(Schema.Number),
  finishedAt: Schema.optional(Schema.Number),
})

export const BuildStateSchema = Schema.Struct({
  requirements: Schema.optional(Schema.String),
  listing: Schema.optional(ListingSchema),
  phase: Schema.Literals(["idle", "provisioning", "container", "writing", "checking", "previewing", "ready", "waiting", "failed", "done"]),
  currentStep: Schema.String,
  steps: Schema.Array(BuildStepSchema),
  containerId: Schema.optional(Schema.String),
  sandboxId: Schema.optional(Schema.String),
  branch: Schema.optional(Schema.String),
  runKey: Schema.optional(Schema.String),
  repairable: Schema.optional(Schema.Boolean),
  mergeError: Schema.optional(Schema.String),
  sha: Schema.optional(Schema.String),
  diffFiles: Schema.optional(Schema.Array(DiffFileSchema)),
  diff: Schema.optional(Schema.String),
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
  text: Schema.String,
  mode: Schema.optional(Schema.Literals(["plan", "build"])),
  attachments: Schema.optional(Schema.Array(AttachmentSchema)),
  createdAt: Schema.optional(Schema.Number),
  previewUrl: Schema.optional(Schema.String),
  diffSummary: Schema.optional(Schema.String),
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
  diffFilename: Schema.optional(Schema.String),
  diff: Schema.optional(Schema.String),
  diffFiles: Schema.optional(Schema.Array(DiffFileSchema)),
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

export const planReady = (thread: Thread): boolean =>
  !thread.savedBuild && thread.mode === "plan" && thread.state === "waiting" && thread.need === "Question" &&
  !thread.paused && !thread.error && thread.buildState?.phase === "waiting" && Boolean(thread.buildState.requirements?.trim())
export type ChatMessage = Schema.Schema.Type<typeof MessageSchema>
export type ChatFrame = Schema.Schema.Type<typeof ChatFrameSchema>
export type DiffFile = Schema.Schema.Type<typeof DiffFileSchema>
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

export const revisionChecks = (org: OrgId, project: ProjectId, source: ProjectCellFrame["importRevision"]): CellWatch<ChecksCellFrame> | undefined =>
  source && Schema.is(SourceRevisionSchema.fields.sha)(source.sha) && Schema.is(SourceRevisionSchema.fields.ref)(source.ref)
    ? { schema: ChecksCellFrame, cell: { kind: "project", org, project }, area: "checks", key: checksRunKey(source.ref, source.sha) }
    : undefined

export const checksOf = (org: OrgId, project: ProjectId, thread: ThreadId, active: Thread): Watch<ChecksCellFrame> | undefined => {
  const build = active.buildState
  if (active.id !== thread || active.state === "unstarted" || active.state === "working" || !build || !Schema.is(SourceRevisionSchema.fields.sha)(build.sha)) return undefined
  if (!ids.parse("OrgId", org) || !ids.parse("ProjectId", project) || !ids.parse("ThreadId", thread)) return undefined
  const key = checksRunKey(`refs/heads/thread/${thread}`, build.sha)
  return build.runKey === key ? { schema: ChecksCellFrame, cell: { kind: "project", org, project }, area: "checks", key } : undefined
}

export function currentChecks(active: Thread | undefined, checks: ChecksCellFrame | undefined, source: ProjectCellFrame["importRevision"]) {
  if (source) {
    const trigger = source.ref === "refs/heads/main" ? "Merge" : "Push"
    return checks?.trigger === trigger && checks.sha === source.sha && checks.runKey === checksRunKey(source.ref, source.sha) ? checks : undefined
  }
  return active && checks?.trigger === "Push" && checks.thread === active.id && checks.runKey !== undefined && checks.runKey === active.buildState?.runKey
    && checks.sha === active.buildState.sha ? checks : undefined
}

export const hostingOf = (org: OrgId, project: ProjectId): Watch<HostingCellFrame> => ({
  schema: HostingCellFrame,
  cell: { kind: "project", org, project },
  area: "hosting",
  key: "" as InstanceKey,
})

export const containerOf = (org: OrgId, project: ProjectId, containerId: string | undefined): Watch<ContainerCellFrame> | undefined => {
  if (!containerId) return undefined
  const parsed = ids.parse("ContainerId", containerId)
  if (!parsed || !ids.parse("OrgId", org) || !ids.parse("ProjectId", project)) return undefined
  return {
    schema: ContainerCellFrame,
    cell: { kind: "container", org, project, container: parsed },
    area: "containers",
    key: parsed as unknown as InstanceKey,
  }
}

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

  const transcript = serverMessages.filter((msg, index) => {
    if (msg.kind === "ack") return index === serverMessages.length - 1 && thread.state === "working"
    if (msg.kind !== "error") return true
    if (msg.text.includes(legacySetupFailure)) return false
    return index !== serverMessages.length - 1 || msg.text !== thread.error
  })
  return [...keptList, ...transcript, ...pendingLocal]
}

const legacySetupFailure = "The build machine could not complete the checks. Retry the build before changing the app."

export function buildProblem(active: Thread) {
  const error = active.error ?? active.buildState?.error
  return error?.includes(legacySetupFailure) ? "Setup stopped before checks ran." : error
}

export function retryRevision(active: Thread) {
  const build = active.buildState
  if (active.workerGoal !== undefined || active.savedBuild || active.requiresFreshInstruction || active.paused || active.starterLeft ||
      active.state !== "waiting" || active.need !== "Question" || build?.phase !== "failed" || build.repairable ||
      !build.sha || build.runKey !== checksRunKey(`refs/heads/thread/${active.id}`, build.sha)) return undefined
  return build.sha
}

export const sendActionFor = (active: Thread, mode: "plan" | "build", goalActive: boolean): { readonly tool: SendTool; readonly label: string } => {
  if (active.state === "waiting") return { tool: "chat_answer", label: "Send" }
  const isUnstarted = active.id === "root" || active.unstarted === true || active.state === "unstarted"
  if (isUnstarted && mode === "build" && goalActive) return { tool: "chat_addToGoal", label: "Add to goal" }
  if (isUnstarted) return { tool: "chat_startThread", label: mode === "plan" ? "Send plan" : "Send" }
  return { tool: "chat_steer", label: mode === "plan" ? "Send plan" : "Send" }
}

export const buildSendInput = (
  tool: SendTool,
  org: OrgId,
  project: ProjectId,
  thread: string,
  mode: "plan" | "build",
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
  if (tool === "chat_startThread") return text ? { ...base, mode, prompt: text, message: text } : { ...base, mode }
  return text ? { ...base, mode, note: text, message: text } : { ...base, mode }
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
  | { readonly state: "Live"; readonly url: string; readonly displayUrl: string }
  | { readonly state: "Lapsed" | "None"; readonly url?: never; readonly displayUrl?: never; readonly previous?: never }
  | {
      readonly state: "Building" | "Failed" | "Stopped"
      readonly url?: never
      readonly displayUrl?: never
      readonly previous?: { readonly url: string; readonly sha: string }
    }

export const resolvePreview = (
  active: Thread,
  checks: ChecksCellFrame | undefined,
  hosting: HostingCellFrame | undefined,
): ResolvedPreview => {
  if (active.paused || active.merged || hosting?.paused || hosting?.stopped) return { state: "None" }
  const thread = threadNumberOf(active.id)
  const entries = hosting?.previews.filter((p) => p.thread === thread)
  const current = entries?.length === 1 && entries[0]?.threadId === active.id ? entries[0] : undefined
  const prior = current?.sha && (current.state === "Building" || current.state === "Failed") &&
    (!active.buildState?.sha || active.buildState.sha === current.sha) ? current.lastGood : undefined
  const previousUrl = prior && normalizePreviewUrl(prior.previewUrl, prior.sha, window.location.hostname)
  const previous = prior && previousUrl ? { url: previousUrl, sha: prior.sha } : undefined
  if (active.stopped || checks?.result === "Cancelled") return { state: "Stopped", previous }
  if (active.checksFailed || (active.buildState?.phase === "failed" && !active.buildState.mergeError) || checks?.result === "Failed") return { state: "Failed", previous }
  if (active.state === "working" || checks?.result === "Running") return { state: "Building", previous }
  if (active.state !== "review" || !active.checksPassed || active.error || checks?.result !== "Passed" ||
    !checks.sha || !current || checks.sha !== current.sha) return { state: "None" }
  if (current.state === "Lapsed") return { state: "Lapsed" }
  if (current.state !== "Live") return { state: current.state, previous }
  const url = normalizePreviewUrl(current.previewUrl, checks.sha, window.location.hostname)
  return url ? { state: "Live", url, displayUrl: new URL(url).host } : { state: "Failed" }
}

const countDiffStats = (patch: string): { readonly additions: number; readonly deletions: number } => {
  let additions = 0
  let deletions = 0
  for (const line of patch.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) additions += 1
    else if (line.startsWith("-") && !line.startsWith("---")) deletions += 1
  }
  return { additions, deletions }
}

export const resolveDiffFiles = (active: Thread): ReadonlyArray<DiffFile> => {
  const files = active.diffFiles ?? active.buildState?.diffFiles
  if (files && files.length > 0) return files
  const single = active.diff ?? active.buildState?.diff
  if (!single) return []
  const stats = countDiffStats(single)
  return [{
    path: active.diffFilename ?? "changes.diff",
    additions: stats.additions,
    deletions: stats.deletions,
    patch: single,
  }]
}

export interface ResolvedChecks {
  readonly stages: ReadonlyArray<CheckStage>
  readonly checkLog: string | undefined
  readonly passed: number
  readonly total: number
  readonly activeStage: string | undefined
  readonly failedStage: string | undefined
  readonly result: "Idle" | "Running" | "Passed" | "Failed" | "Cancelled"
  readonly shows: string | undefined
}

const mapCheckRow = (row: CheckStageRow): CheckStage => ({
  name: row.name,
  ...(row.label !== undefined ? { label: row.label } : {}),
  state: row.state,
  ...(row.secs !== undefined ? { secs: row.secs } : {}),
  ...(row.cached !== undefined ? { cached: row.cached } : {}),
  ...(row.log && row.log !== legacySetupFailure ? { log: row.log } : {}),
})

export const resolveChecks = (checksState: ChecksCellFrame | undefined): ResolvedChecks => {
  const stages = checksState?.stages.map(mapCheckRow) ?? []
  const passed = stages.filter((s) => s.state === "ok").length
  const running = stages.find((s) => s.state === "run")
  const failed = stages.find((s) => s.state === "fail")
  const stageLogs = stages
    .filter((s) => typeof s.log === "string" && s.log.trim() !== "")
    .map((s) => `[${s.label ?? s.name}]\n${s.log}`)
    .join("\n\n")
  const checkLog = checksState?.checkLog?.split("\n").filter((line) => !line.includes(legacySetupFailure)).join("\n").trim() || stageLogs || undefined
  return {
    stages,
    checkLog,
    passed,
    total: stages.length,
    activeStage: running ? (running.label ?? running.name) : undefined,
    failedStage: failed ? (failed.label ?? failed.name) : undefined,
    result: checksState?.result ?? "Idle",
    shows: checksState && checksState.shows !== "NoEvidence" ? checksState.shows : undefined,
  }
}

export const deriveBuildSteps = (
  active: Thread,
  projectState: ProjectCellFrame | undefined,
  containerState: ContainerCellFrame | undefined,
  checks: ResolvedChecks,
  preview: ResolvedPreview,
): ReadonlyArray<BuildStep> => {
  const codeDone = active.state === "review" || active.state === "done" || checks.result !== "Idle" || resolveDiffFiles(active).length > 0
  const containerDone = containerState?.phase === "Ready" || containerState?.phase === "Busy" || codeDone || Boolean(active.sandboxId)
  const provisionDone = containerDone || projectState?.phase === "Active" || (projectState?.provisioned ?? 0) >= 4
  const provisionStep: BuildStep = {
    id: "provision",
    label: "Provision workspace",
    status: provisionDone ? "done" : "running",
    detail: projectState && projectState.phase === "Provisioning" ? `${projectState.provisioned} of 4 ready` : undefined,
  }

  const containerRunning = containerState?.phase === "Provisioning" || containerState?.phase === "Cold"
  const containerStep: BuildStep = {
    id: "container",
    label: "Start container",
    status: containerDone ? "done" : provisionDone ? (containerRunning || active.state === "working" ? "running" : "pending") : "pending",
    detail: containerState?.phase === "Busy" ? "Running" : containerState?.phase === "Ready" ? "Ready" : containerState?.phase === "Provisioning" ? "Starting…" : undefined,
  }

  const codeFailed = Boolean(active.error) || active.need === "Retry"
  const codeStep: BuildStep = {
    id: "code",
    label: "Write code",
    status: codeFailed ? "failed" : codeDone ? "done" : active.state === "working" ? "running" : "pending",
    detail: active.agents && active.agents > 0 ? `${active.agents} agent${active.commands ? ` · ${active.commands} cmd` : ""}` : undefined,
  }

  const checksStatus: BuildStep["status"] =
    checks.result === "Failed" || active.checksFailed
      ? "failed"
      : checks.result === "Passed"
        ? "done"
        : checks.result === "Running"
          ? "running"
          : "pending"
  const checksStep: BuildStep = {
    id: "checks",
    label: "Run checks",
    status: checksStatus,
    detail: checks.total > 0 ? `${checks.passed}/${checks.total}${checks.activeStage ? ` · ${checks.activeStage}` : ""}` : undefined,
  }

  const previewStatus: BuildStep["status"] =
    preview.state === "Live"
      ? "done"
      : preview.state === "Failed"
        ? "failed"
        : preview.state === "Building" && checks.result === "Passed"
          ? "running"
          : "pending"
  const previewStep: BuildStep = {
    id: "preview",
    label: "Publish preview",
    status: previewStatus,
    detail: preview.displayUrl,
  }

  if (active.workerGoal !== undefined) return [{ ...codeStep, label: "Worker task" }, checksStep, previewStep]
  const recorded = active.buildState?.steps.filter((step) => step.id !== "checks" && step.id !== "preview")
  return [...(recorded?.length ? recorded : [provisionStep, containerStep, codeStep]), checksStep, previewStep]
}

export const containerBadgeOf = (
  containerState: ContainerCellFrame | undefined,
  active: Thread,
): { readonly label: string; readonly variant: "info" | "success" | "warning" | "neutral" | "danger" } | undefined => {
  if (containerState) {
    switch (containerState.phase) {
      case "Provisioning": return { label: "Container starting", variant: "info" }
      case "Ready": return { label: "Container ready", variant: "success" }
      case "Busy": return { label: "Container running", variant: "info" }
      case "Hibernated": return { label: "Container idle", variant: "neutral" }
      case "Destroyed": return { label: "Container stopped", variant: "neutral" }
      case "Cold": return { label: "Container cold", variant: "neutral" }
    }
  }
  if (active.buildState?.phase === "container") return { label: "Container starting", variant: "info" }
  if (active.sandboxId || active.buildState?.sandboxId) {
    return active.state === "working"
      ? { label: "Container running", variant: "info" }
      : { label: "Container ready", variant: "success" }
  }
  return undefined
}

export const mergeSidebarThreads = (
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
