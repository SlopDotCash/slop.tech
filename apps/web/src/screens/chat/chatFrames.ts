// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/checks/index.md, "Story: Check every change"; spec/hosting/index.md, "Story: Preview every change"; spec/containers/index.md, "Story: Start working in seconds"; spec/projects/index.md, "Story: Start a project from a prompt"
import { ids, threadNumberOf, type InstanceKey, type OrgId, type ProjectId, type ThreadId } from "@vc/kit"
import { Schema } from "effect"
import { type PromptAttachment, toAttachmentInput } from "../../attachments.ts"
import {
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

export const ThreadStateSchema = Schema.Literals(["unstarted", "working", "waiting", "review", "done"])
export const ThreadNeedSchema = Schema.Literals(["NoNeed", "Question", "Approval", "Retry"])

export const AttachmentSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  mimeType: Schema.String,
  kind: Schema.Literals(["Image", "Html", "Pdf", "Markdown", "Text"]),
  bytes: Schema.Number,
  content: Schema.optional(Schema.String),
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
  phase: Schema.Literals(["idle", "provisioning", "container", "writing", "checking", "previewing", "ready", "waiting", "failed", "done"]),
  currentStep: Schema.String,
  steps: Schema.Array(BuildStepSchema),
  containerId: Schema.optional(Schema.String),
  sandboxId: Schema.optional(Schema.String),
  branch: Schema.optional(Schema.String),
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
  action: Schema.Literals(["startThread", "steer", "answer", "addToGoal"]),
  mode: Schema.Literals(["Plan", "Build", "plan", "build"]),
  text: Schema.optional(Schema.String),
  attachments: Schema.Array(AttachmentSchema),
})

export const ThreadSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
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
  checkLog: Schema.optional(Schema.String),
  stages: Schema.optional(Schema.Array(CheckStageSchema)),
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
  restarted: Schema.optional(Schema.Boolean),
  paused: Schema.optional(Schema.Boolean),
  starterLeft: Schema.optional(Schema.Boolean),
  merged: Schema.optional(Schema.Boolean),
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

export type Thread = Schema.Schema.Type<typeof ThreadSchema>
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

export const checksOf = (org: OrgId, project: ProjectId, thread: ThreadId, steers = 0): Watch<ChecksCellFrame> | undefined =>
  ids.parse("OrgId", org) && ids.parse("ProjectId", project) && ids.parse("ThreadId", thread)
    ? {
        schema: ChecksCellFrame,
        cell: { kind: "project", org, project },
        area: "checks",
        key: (steers > 0 ? `${thread}:r${steers + 1}` : thread) as unknown as InstanceKey,
      }
    : undefined

export const hostingOf = (org: OrgId, project: ProjectId): Watch<HostingCellFrame> | undefined =>
  ids.parse("OrgId", org) && ids.parse("ProjectId", project)
    ? { schema: HostingCellFrame, cell: { kind: "project", org, project }, area: "hosting", key: "" as InstanceKey }
    : undefined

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
      ? [{ id: "kept-initial", from: "user", text: keptSentTurn.text, mode: "build", attachments: keptSentTurn.attachments }]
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

  return [...keptList, ...serverMessages, ...pendingLocal]
}

export const sendActionFor = (active: Thread, mode: "plan" | "build", goalActive: boolean): { readonly tool: SendTool; readonly label: string } => {
  if (active.state === "waiting") return { tool: "chat_answer", label: "Send answer" }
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
): Record<string, unknown> => {
  const attachmentPayload = attachments.map(toAttachmentInput)
  const base: Record<string, unknown> = {
    org,
    project,
    thread,
    ...(clientId ? { clientId } : {}),
    ...(attachmentPayload.length > 0 ? { attachments: attachmentPayload } : {}),
  }
  if (tool === "chat_answer") return text ? { ...base, answer: text, message: text } : base
  if (tool === "chat_addToGoal") return text ? { ...base, note: text, message: text } : base
  if (tool === "chat_startThread") return text ? { ...base, mode, prompt: text, message: text } : { ...base, mode }
  return text ? { ...base, mode, note: text, message: text } : { ...base, mode }
}

export interface ResolvedPreview {
  readonly url: string | undefined
  readonly displayUrl: string | undefined
  readonly state: "Live" | "Building" | "Lapsed" | "Failed" | "None"
}

const stripProtocol = (url: string): string => url.replace(/^https?:\/\//i, "")

export const resolvePreview = (
  active: Thread,
  checksState: ChecksCellFrame | undefined,
  hostingState: HostingCellFrame | undefined,
): ResolvedPreview => {
  const activeThreadNum = threadNumberOf(active.id)
  const hostingMatch = hostingState?.previews.find((p) => p.threadId === active.id || p.thread === activeThreadNum)
    ?? hostingState?.previews.find((p) => p.threadId === undefined)
  if (hostingMatch) {
    const url = normalizePreviewUrl(hostingMatch.previewUrl)
    return { url, displayUrl: url ? stripProtocol(url) : undefined, state: hostingMatch.state }
  }
  const rawUrl = checksState?.previewUrl ?? active.previewUrl ?? active.buildState?.previewUrl
  const url = normalizePreviewUrl(rawUrl)
  if (url) {
    return {
      url,
      displayUrl: stripProtocol(url),
      state: active.buildState?.phase === "previewing" ? "Building" : "Live",
    }
  }
  if (active.buildState?.phase === "previewing" || (checksState?.trigger !== "NotArrived" && checksState?.position === 9 && checksState?.result === "Running")) {
    return { url: undefined, displayUrl: undefined, state: "Building" }
  }
  return { url: undefined, displayUrl: undefined, state: "None" }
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
  ...(row.log !== undefined ? { log: row.log } : {}),
})

export const resolveChecks = (active: Thread, checksState: ChecksCellFrame | undefined): ResolvedChecks => {
  const hasRealChecks = checksState !== undefined && (checksState.trigger !== "NotArrived" || checksState.checkLog !== undefined || checksState.stages.some((s) => s.state !== "wait"))
  const stages: ReadonlyArray<CheckStage> = hasRealChecks
    ? checksState.stages.map(mapCheckRow)
    : (active.stages ?? [])
  const passed = stages.filter((s) => s.state === "ok").length
  const running = stages.find((s) => s.state === "run")
  const failed = stages.find((s) => s.state === "fail")
  const stageLogs = stages
    .filter((s) => typeof s.log === "string" && s.log.trim() !== "")
    .map((s) => `[${s.label ?? s.name}]\n${s.log}`)
    .join("\n\n")
  const checkLog = checksState?.checkLog ?? active.checkLog ?? (stageLogs || undefined)
  const result = hasRealChecks
    ? checksState.result
    : failed
      ? "Failed"
      : running
        ? "Running"
        : stages.length > 0 && passed === stages.length
          ? "Passed"
          : "Idle"
  return {
    stages,
    checkLog,
    passed,
    total: stages.length,
    activeStage: running ? (running.label ?? running.name) : undefined,
    failedStage: failed ? (failed.label ?? failed.name) : undefined,
    result,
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
  if (active.buildState && active.buildState.steps.length > 0) {
    return active.buildState.steps
  }
  const provisionDone = projectState === undefined || projectState.phase === "Active" || projectState.provisioned >= 4
  const provisionStep: BuildStep = {
    id: "provision",
    label: "Provision workspace",
    status: provisionDone ? "done" : "running",
    detail: projectState && projectState.phase === "Provisioning" ? `${projectState.provisioned} of 4 ready` : undefined,
  }

  const containerRunning = containerState?.phase === "Provisioning" || containerState?.phase === "Cold"
  const containerDone = containerState?.phase === "Ready" || containerState?.phase === "Busy" || active.state === "review" || active.state === "done" || Boolean(active.sandboxId)
  const containerStep: BuildStep = {
    id: "container",
    label: "Start container",
    status: containerDone ? "done" : provisionDone ? (containerRunning || active.state === "working" ? "running" : "pending") : "pending",
    detail: containerState?.phase === "Busy" ? "Running" : containerState?.phase === "Ready" ? "Ready" : containerState?.phase === "Provisioning" ? "Starting…" : undefined,
  }

  const codeFailed = Boolean(active.error) || active.need === "Retry"
  const codeDone = active.state === "review" || active.state === "done" || checks.result !== "Idle" || resolveDiffFiles(active).length > 0
  const codeStep: BuildStep = {
    id: "code",
    label: "Write code",
    status: codeFailed ? "failed" : codeDone ? "done" : active.state === "working" ? "running" : "pending",
    detail: active.agents && active.agents > 0 ? `${active.agents} agent${active.commands ? ` · ${active.commands} cmd` : ""}` : undefined,
  }

  const checksStatus: BuildStep["status"] =
    checks.result === "Passed" || active.checksPassed
      ? "done"
      : checks.result === "Failed" || active.checksFailed
        ? "failed"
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
        : preview.state === "Building"
          ? "running"
          : "pending"
  const previewStep: BuildStep = {
    id: "preview",
    label: "Publish preview",
    status: previewStatus,
    detail: preview.displayUrl,
  }

  return [provisionStep, containerStep, codeStep, checksStep, previewStep]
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
