// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/checks/index.md, "Story: Check every change"; spec/swarm/index.md, "Story: Give a goal and let it run"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser"; spec/hosting/index.md, "Story: Preview every change"; spec/containers/index.md, "Story: Start working in seconds"
import {
  Alert,
  Badge,
  Button,
  Card,
  cn,
  Disclosure,
  EmptyState,
  Input,
  Label,
  Progress,
  Skeleton,
  Spinner,
  Switch,
  Tabs,
  TabsList,
  TabsTrigger,
  Textarea,
  useToast,
} from "@repo/ui"
import { type IdemKey, ids, type OrgId, type ProjectId, type SurplusTier, type ThreadId } from "@vc/kit"
import { Schema } from "effect"
import { type ChangeEvent, type ClipboardEvent, type DragEvent, type ReactNode, createContext, use, useRef, useState } from "react"
import { ModelPicker } from "../../ModelPicker.tsx"
import { DocumentText } from "../../DocumentText.tsx"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  clearSubmittedDraft,
  type PromptAttachment,
  readBrowserFiles,
  toAttachmentInput,
} from "../../attachments.ts"
import { resolveFiles } from "../../drafts.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { GenerationStatus } from "../agents/GenerationStatus.tsx"
import { type Kept, navigate, useHere } from "../../location.ts"
import { approvePlan, confirmedRefusal, replyFailureMessage, rootThreadId } from "../../projects.ts"
import { href } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { threadsOf, useFrame, valueOf } from "../../shell/watches.ts"
import { outline } from "../../headings.ts"
import { studioFocus, studioThread, to, type Where } from "../../shell/where.ts"
import { callTool, launchTool } from "../../transport.vibe"
import { SourceHistoryPanel } from "../settings/SourceHistoryPanel.tsx"
import {
  type BuildStep,
  buildSendInput,
  chatOf,
  checksOf,
  containerBadgeOf,
  containerOf,
  currentChecks,
  deriveBuildSteps,
  type DiffFile,
  followsBranch,
  handoffOf,
  hostingOf,
  revisionChecks,
  revisionSource,
  mergeSidebarThreads,
  modelName,
  planReady,
  projectStateOf,
  reconcileMessages,
  remainingWork,
  type ResolvedChecks,
  type ResolvedPreview,
  type PreviewPoint,
  previewLocation,
  resolveChecks,
  resolveDiffFiles,
  resolvePreview,
  sendActionFor,
  workerTask,
  type ChatMessage,
  type Thread,
} from "./chatFrames.ts"
import { InspectionPanel, type InspectionTab } from "./InspectionPanel.tsx"
import { ThreadComputer } from "./ThreadComputer.tsx"

const threadBadgeVariant = (state: Thread["state"]) => {
  switch (state) {
    case "unstarted": return "neutral" as const
    case "working": return "info" as const
    case "waiting": return "warning" as const
    case "review": return "neutral" as const
    case "done": return "neutral" as const
  }
}

const threadStateLabel = (thread: Thread) => {
  if (thread.state === "working" && thread.stopped) return "stopped"
  if (thread.workerGoal !== undefined && thread.state === "working" && thread.agents === 0) return "retrying"
  switch (thread.state) {
    case "unstarted": return "draft"
    case "working": return "working"
    case "waiting": return "waiting"
    case "review": return "review"
    case "done": return "done"
  }
}

const stepBadgeVariant = (status: BuildStep["status"]) => {
  switch (status) {
    case "done": return "success" as const
    case "running": return "info" as const
    case "failed": return "danger" as const
    case "pending": return "neutral" as const
  }
}

function ThreadGroup({ label, items, activeId, org, projectId }: {
  readonly label: string
  readonly items: ReadonlyArray<Thread>
  readonly activeId: string | undefined
  readonly org: OrgId
  readonly projectId: string
}) {
  if (items.length === 0) return null
  return (
    <div className="flex flex-col gap-1">
      {label ? <span className="px-2 text-xs font-medium text-muted-foreground">{label}</span> : null}
      {items.map((thread) => (
        <Link
          key={thread.id}
          to={to.chat(org, projectId, thread.id)}
          aria-current={thread.id === activeId ? "page" : undefined}
          className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm text-foreground no-underline hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-medium"
        >
          <span className="min-w-0 flex-1 truncate">{thread.title || "New thread"}</span>
          <Badge variant={threadBadgeVariant(thread.state)} dot>{threadStateLabel(thread)}</Badge>
        </Link>
      ))}
    </div>
  )
}

interface BuildProgressCardProps {
  readonly steps: ReadonlyArray<BuildStep>
  readonly currentStep: string | undefined
  readonly hasAssistantAck: boolean
  readonly canStop: boolean
  readonly busy: boolean
  readonly onStop: () => void
  readonly onViewChecks: () => void
}

function BuildProgressCard({
  steps,
  currentStep,
  hasAssistantAck,
  canStop,
  busy,
  onStop,
  onViewChecks,
}: BuildProgressCardProps) {
  const completed = steps.filter((step) => step.status === "done").length
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex max-w-[92%] flex-col gap-3 rounded-lg border border-border bg-muted/70 px-3.5 py-3 text-sm text-foreground"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-medium">
          <Spinner size="sm" aria-hidden className="text-info" />
          <span>{currentStep || (hasAssistantAck ? "Building your changes…" : "Got it — setting up your workspace and building now…")}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <Button type="button" size="sm" variant="outline" onClick={onViewChecks}>
            View checks
          </Button>
          {canStop ? (
            <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onStop}>
              Stop
            </Button>
          ) : null}
        </div>
      </div>
      <Progress value={completed} max={Math.max(1, steps.length)} aria-label="Build progress" />
      <ol className="flex flex-col gap-1.5">
        {steps.map((step) => (
          <li
            key={step.id}
            className="flex items-center justify-between gap-3 rounded-md border border-border bg-card px-3 py-1.5 text-xs"
          >
            <div className="flex min-w-0 items-center gap-2">
              {step.status === "running" ? <Spinner size="sm" aria-hidden className="size-3 shrink-0 text-info" /> : null}
              <span className="shrink-0 font-medium text-foreground">{step.label}</span>
              {step.detail ? <span className="truncate text-muted-foreground">{step.detail}</span> : null}
            </div>
            <Badge variant={stepBadgeVariant(step.status)} dot className="shrink-0">{step.status}</Badge>
          </li>
        ))}
      </ol>
    </div>
  )
}

interface ChatMessagesCardProps {
  readonly active: Thread
  readonly title: string
  readonly options: ReactNode
  readonly messages: ReadonlyArray<ChatMessage>
  readonly steps: ReadonlyArray<BuildStep>
  readonly diffFiles: ReadonlyArray<DiffFile>
  readonly checks: ResolvedChecks
  readonly preview: ResolvedPreview
  readonly containerBadge: { readonly label: string; readonly variant: "info" | "success" | "warning" | "neutral" | "danger" } | undefined
  readonly autoMerge: boolean
  readonly canBuild: boolean
  readonly canMerge: boolean
  readonly mirror?: { readonly githubRepo?: string }
  readonly busy: boolean
  readonly queued: boolean
  readonly showConflict: boolean
  readonly showProgress: boolean
  readonly onToggleAutoMerge: (checked: boolean) => void
  readonly onMergeReady: () => void
  readonly onMergeThread: () => void
  readonly onStopAgent: () => void
  readonly onRetry: () => void
  readonly onOpenPanel: (tab: InspectionTab) => void
}

function GitHubReview({ repo }: { repo?: string }) {
  return repo && /^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/.test(repo)
    ? <Button size="sm" asChild><a href={`https://github.com/${repo}/pulls`} target="_blank" rel="noreferrer">Review and merge on GitHub</a></Button>
    : <span>Review and merge on GitHub</span>
}

const externalWorkers = "External workers may still be running."
const goalStoppedMessage = `Scheduling stopped. ${externalWorkers}`
const schedulingNotice = (
  <p id="worker-scheduling-notice" className="w-full text-xs text-muted-foreground">
    External workers may keep running after you stop a goal or drop a task.
  </p>
)

function ChatMessagesCard({
  active,
  title,
  options,
  messages,
  steps,
  diffFiles,
  checks,
  preview,
  containerBadge,
  autoMerge,
  canBuild,
  canMerge,
  mirror,
  busy,
  queued,
  showConflict,
  showProgress,
  onToggleAutoMerge,
  onMergeReady,
  onMergeThread,
  onStopAgent,
  onRetry,
  onOpenPanel,
}: ChatMessagesCardProps) {
  const hasAssistantAck = messages.some((msg) => msg.from === "agent")
  const managed = active.workerGoal !== undefined
  const hasBuildError = active.checksFailed === true || checks.result === "Failed" || Boolean(active.error) || (active.buildState?.phase === "failed" && !active.buildState.mergeError && !(managed && showConflict))
  const reviewing = active.state === "review" && !hasBuildError && !showConflict && !active.paused
  const reviewStatus = mirror ? undefined : active.merging ? "Merging to main…" : !reviewing || canMerge ? undefined
    : checks.result === "Running" ? "Checks running…"
    : checks.result === "Cancelled" ? "Checks cancelled"
    : checks.result !== "Passed" || !active.checksPassed ? "Waiting for checks on this commit"
    : preview.state === "Failed" ? "Preview unavailable"
    : preview.state === "Lapsed" ? "Preview expired"
    : "Waiting for a published preview."

  return (
    <Card className="flex min-h-64 min-w-0 flex-1 flex-col gap-4 border-0 bg-transparent p-0 shadow-none">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="truncate text-base font-semibold">{title}</h2>
          <Badge variant={canMerge ? "success" : threadBadgeVariant(active.state)} dot>{canMerge ? "Ready for review" : threadStateLabel(active)}</Badge>
          {active.mode ? <Badge variant="neutral">{active.mode === "plan" ? "Plan" : "Build"}</Badge> : null}
          {containerBadge ? <Badge variant={containerBadge.variant} dot>{containerBadge.label}</Badge> : null}
        </div>
        {active.harness || active.where || options ? (
          <div className="ml-auto flex min-w-0 items-center gap-2">
            <span className="truncate text-xs text-muted-foreground">{[active.harness, active.where].filter(Boolean).join(" · ")}</span>
            {options}
          </div>
        ) : null}
        {managed && options ? schedulingNotice : null}
      </div>

      <div className="flex flex-1 flex-col gap-3">
        {messages.length === 0 && !showProgress && !hasBuildError && active.state !== "review" ? (
          <EmptyState title={managed ? active.buildState?.currentStep ?? "Waiting for a worker update" : "Describe what to build or plan next"} />
        ) : (
          <>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "rounded-xl px-3.5 py-3 text-base leading-relaxed break-words",
                  msg.from === "user"
                    ? "ml-auto max-w-[85%] bg-accent text-accent-foreground"
                    : msg.kind === "error"
                      ? "max-w-[92%] border border-destructive/40 bg-destructive/10 text-foreground"
                      : "max-w-[95%] px-0 text-foreground",
                )}
              >
                {msg.kind === "ack" ? <span className="mb-1 block text-xs font-medium text-info">Acknowledged</span> : null}
                {msg.kind === "question" && msg.mode !== "plan" ? <span className="mb-1 block text-xs font-medium text-warn">Question</span> : null}
                {msg.kind === "error" ? <span className="mb-1 block text-xs font-medium text-destructive">Build error</span> : null}
                {msg.text === active.buildState?.requirements && msg.mode === "plan" && msg.from === "agent"
                  ? <p>Your plan is ready. Review it in Plan or describe a change here.</p>
                  : msg.text ? <p className="whitespace-pre-wrap">{msg.text}</p> : null}
                {msg.tier && msg.from === "user" ? <p className="mt-1 text-xs opacity-80">{msg.tier} · {modelName(msg.tier)}</p> : null}
                {msg.diffSummary ? <p className="mt-1.5 font-mono text-xs text-muted-foreground">{msg.diffSummary}</p> : null}
                {msg.attachments && msg.attachments.length > 0 ? (
                  <AttachmentChips
                    attachments={msg.attachments}
                    variant="sent"
                    className={msg.text ? "mt-2" : undefined}
                  />
                ) : null}
              </div>
            ))}

            {showProgress ? (
              <BuildProgressCard
                steps={steps}
                currentStep={reviewStatus ?? (active.state === "working" ? active.buildState?.currentStep : undefined)}
                hasAssistantAck={hasAssistantAck}
                canStop={canBuild && !managed && active.state === "working" && (active.agents ?? 0) > 0}
                busy={busy}
                onStop={onStopAgent}
                onViewChecks={() => onOpenPanel("checks")}
              />
            ) : null}

            {hasBuildError ? (
              <Alert variant="destructive">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    {active.error
                      ?? (checks.failedStage ? `Checks failed at ${checks.failedStage}.` : "This build encountered an error.")}
                  </span>
                  <div className="flex items-center gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => onOpenPanel("checks")}>
                      View checks
                    </Button>
                    {canBuild && !managed && !active.savedBuild && !active.requiresFreshInstruction && (active.state === "waiting" || active.state === "review") && !active.paused && !active.starterLeft ? (
                      <Button type="button" size="sm" disabled={busy} onClick={onRetry}>
                        Retry
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Alert>
            ) : null}

            {active.state === "review" && preview.url && !hasBuildError ? (
              <div role="status" aria-live="polite" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-3 text-sm">
                <div className="flex min-w-0 flex-col gap-0.5">
                  <div className="flex items-center gap-2">
                    <Badge variant="success" dot>Preview ready</Badge>
                    {diffFiles.length > 0 ? (
                      <span className="text-xs text-muted-foreground">
                        {diffFiles.length} {diffFiles.length === 1 ? "file" : "files"} changed
                      </span>
                    ) : null}
                  </div>
                  <a
                    href={preview.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="truncate font-mono text-xs text-muted-foreground hover:text-foreground"
                  >
                    {preview.displayUrl}
                  </a>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" size="sm" variant="outline" onClick={() => onOpenPanel("preview")}>
                    View preview
                  </Button>
                  <Button asChild size="sm" variant="ghost">
                    <a href={preview.url} target="_blank" rel="noopener noreferrer">Open in new tab</a>
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>

      {active.state === "review" || (!managed && autoMerge) ? <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        {!managed ? <div className="flex items-center gap-2">
          <Switch
            id="chat-auto-merge"
            checked={!mirror && autoMerge}
            disabled={!canBuild || !!mirror || busy || active.applyingCheckpoint}
            onCheckedChange={onToggleAutoMerge}
          />
          <Label htmlFor="chat-auto-merge" className="text-xs text-muted-foreground">Auto-merge when checks pass</Label>
        </div> : null}
        {canBuild ? (
          <div className="flex flex-wrap items-center gap-2">
            {reviewStatus && !showProgress ? <span role="status" className="text-xs text-muted-foreground">{reviewStatus}</span> : null}
            {mirror && active.state === "review" ? (
              <GitHubReview repo={mirror.githubRepo} />
            ) : canMerge ? (
              <Button size="sm" disabled={busy} onClick={queued ? onMergeReady : onMergeThread}>
                {active.buildState?.mergeError ? "Retry merge" : queued ? "Merge this ready thread" : "Merge"}
              </Button>
            ) : null}
          </div>
        ) : null}
      </div> : null}
    </Card>
  )
}

interface ChatComposerProps {
  readonly modelPicker: ReactNode
  readonly taskOnly: boolean
  readonly mode: "plan" | "build"
  readonly threadState: Thread["state"]
  readonly draft: string
  readonly sendBlocked: boolean
  readonly attachments: ReadonlyArray<PromptAttachment>
  readonly attachError: string | undefined
  readonly busy: boolean
  readonly applyingCheckpoint?: true
  readonly sendLabel: string
  readonly onModeChange: (mode: "plan" | "build") => void
  readonly onDraftChange: (value: string) => void
  readonly onAddFiles: (files: ReadonlyArray<File>) => void
  readonly onRemoveAttachment: (id: string) => void
  readonly onClearAttachments: () => void
  readonly onSend: () => void
  readonly onStartNewThread: () => void
}

function ChatComposer({
  modelPicker,
  taskOnly,
  mode,
  threadState,
  draft,
  sendBlocked,
  attachments,
  attachError,
  busy,
  applyingCheckpoint,
  sendLabel,
  onModeChange,
  onDraftChange,
  onAddFiles,
  onRemoveAttachment,
  onClearAttachments,
  onSend,
  onStartNewThread,
}: ChatComposerProps) {
  const [dragging, setDragging] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.currentTarget.files
    if (!selected || selected.length === 0) return
    const files = [...selected]
    event.currentTarget.value = ""
    onAddFiles(files)
  }

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    setDragging(false)
    const dropped = [...event.dataTransfer.files]
    if (dropped.length > 0) onAddFiles(dropped)
  }

  const handlePaste = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const pasted = [...event.clipboardData.files]
    if (pasted.length === 0) return
    const hasText = event.clipboardData.getData("text/plain").length > 0
    if (!hasText) event.preventDefault()
    onAddFiles(pasted)
  }

  const isDone = threadState === "done"
  const isWaiting = threadState === "waiting"
  const placeholder = isDone
    ? "Start a follow-up thread to build what comes next…"
    : isWaiting
      ? "Reply or describe a change…"
      : mode === "plan"
        ? "Describe what the app should do…"
        : "What would you like to change?"

  return (
    <Card
      data-dragging={dragging ? "true" : "false"}
      onDragEnter={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragOver={(event) => {
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={handleDrop}
      className={cn(
        "gap-3 p-3 transition-all",
        dragging && "border-ring bg-accent/20 ring-2 ring-ring/20",
      )}
    >
      {isDone ? (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span>This thread is done. Send a message below to start a new follow-up thread.</span>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onStartNewThread}>
            New thread
          </Button>
        </div>
      ) : !isWaiting && !taskOnly ? (
        <Tabs value={mode} variant="segmented" onValueChange={(v) => onModeChange(v as "plan" | "build")}>
          <TabsList aria-label="Composer mode">
            <TabsTrigger value="plan" disabled={busy || applyingCheckpoint}>Plan</TabsTrigger>
            <TabsTrigger value="build" disabled={busy || applyingCheckpoint}>Build</TabsTrigger>
          </TabsList>
        </Tabs>
      ) : null}
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          onSend()
        }}
      >
        {!taskOnly ? <span className="sr-only">
          <Input
            ref={fileInputRef}
            type="file"
            accept={ALLOWED_ATTACHMENT_ACCEPT}
            multiple
            aria-label="Add files"
            onChange={handleFileChange}
          />
        </span> : null}
        <Textarea
          aria-label="Message coordinator"
          placeholder={placeholder}
          value={draft}
          disabled={busy}
          onChange={(e) => onDraftChange(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault()
              onSend()
            }
          }}
        />
        <AttachmentChips attachments={attachments} onRemove={onRemoveAttachment} />
        {attachError ? (
          <p role="alert" className="text-xs text-destructive">
            {attachError}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {modelPicker}
            {!taskOnly ? <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy || isDone}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 gap-1.5 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <Icon name="paperclip" className="size-3.5" />
              Add files
            </Button> : null}
            {attachments.length > 1 ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={busy}
                onClick={onClearAttachments}
                className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground"
              >
                Clear files
              </Button>
            ) : null}
            <span className="hidden text-xs text-muted-foreground sm:inline">⌘↵ to send</span>
          </div>
          <Button
            type="submit"
            disabled={busy || applyingCheckpoint || sendBlocked || (draft.trim().length === 0 && attachments.length === 0)}
            loading={busy}
          >
            {isDone ? "Start new thread" : sendLabel}
          </Button>
        </div>
      </form>
    </Card>
  )
}

function ChatSidebar({
  threads,
  activeId,
  org,
  projectId,
  canBuild,
  onStartNewThread,
}: {
  readonly threads: ReadonlyArray<Thread>
  readonly activeId: string
  readonly org: OrgId
  readonly projectId: string
  readonly canBuild: boolean
  readonly onStartNewThread: () => void
}) {
  const workingThreads = threads.filter((t) => t.state === "working")
  const waitingThreads = threads.filter((t) => t.state === "waiting")
  const reviewThreads = threads.filter((t) => t.state === "review")
  const draftThreads = threads.filter((t) => t.state === "unstarted")
  const doneThreads = threads.filter((t) => t.state === "done")
  return (
    <aside aria-label="Threads" className="order-last flex min-w-0 flex-col gap-4 border-t border-border pt-4 lg:order-first lg:border-0 lg:pt-0">
      <div className="flex items-center justify-between gap-2 px-1">
        <span className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Threads</span>
        {canBuild ? (
          <Button type="button" size="sm" variant="ghost" onClick={onStartNewThread} className="h-7 gap-1 px-2 text-xs">
            <Icon name="plus" className="size-3.5" />
            New thread
          </Button>
        ) : null}
      </div>
      <ThreadGroup label="Working" items={workingThreads} activeId={activeId} org={org} projectId={projectId} />
      <ThreadGroup label="Waiting on you" items={waitingThreads} activeId={activeId} org={org} projectId={projectId} />
      <ThreadGroup label="Review queue" items={reviewThreads} activeId={activeId} org={org} projectId={projectId} />
      <ThreadGroup label="Draft" items={draftThreads} activeId={activeId} org={org} projectId={projectId} />
      {doneThreads.length > 0 ? (
        <Disclosure summary={`Done (${doneThreads.length})`}>
          <ThreadGroup label="" items={doneThreads} activeId={activeId} org={org} projectId={projectId} />
        </Disclosure>
      ) : null}
    </aside>
  )
}

const isCloudHandoff = Schema.is(Schema.Struct({
  after: Schema.Struct({ driver: Schema.Literals(["Local", "Cloud"]), pending: Schema.Literals(["Nobody", "Cloud"]) }),
}))

function handoffMessage(value: unknown) {
  if (!isCloudHandoff(value)) return undefined
  if (value.after.pending === "Cloud") return "Cloud handoff queued"
  return value.after.driver === "Cloud" ? "Continuing in the cloud" : undefined
}

interface ChatBannersProps {
  readonly where: Where
  readonly active: Thread
  readonly threadError: string | undefined
  readonly watchTrouble: "missing" | "refused" | "broken" | undefined
  readonly goal: { readonly id: string; readonly title: string; readonly done: number; readonly total: number; readonly running: boolean } | undefined
  readonly goalStopped: boolean
  readonly asleepDevice: string | undefined
  readonly showConflict: boolean
  readonly canBuild: boolean
  readonly busy: boolean
  readonly onDismissThreadError: () => void
  readonly onContinueThread: () => void
  readonly onStopGoal: () => void
  readonly onHandOff: (confirmed: () => void) => void
  readonly onRebase: () => void
}

function ChatBanners({
  where,
  active,
  threadError,
  watchTrouble,
  goal,
  goalStopped,
  asleepDevice,
  showConflict,
  canBuild,
  busy,
  onDismissThreadError,
  onContinueThread,
  onStopGoal,
  onHandOff,
  onRebase,
}: ChatBannersProps) {
  const [handedOff, setHandedOff] = useState(false)
  return (
    <>
      {threadError ? (
        <Alert variant="destructive">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{threadError}</span>
            <Button type="button" size="sm" variant="ghost" onClick={onDismissThreadError}>
              Dismiss
            </Button>
          </div>
        </Alert>
      ) : null}

      {watchTrouble === "broken" || watchTrouble === "refused" ? (
        <Alert variant="destructive">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              {watchTrouble === "refused"
                ? "You do not have permission to view this thread."
                : "Live updates for this thread could not connect."}
            </span>
            <Button type="button" size="sm" variant="outline" onClick={() => window.location.reload()}>
              Reload
            </Button>
          </div>
        </Alert>
      ) : null}

      {active.paused ? (
        <Alert variant="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>Builds are paused. Check your plan, balance and spending limits in Billing.</span>
            {may(where.orgFrame?.role, "billing") ? (
              <Button asChild size="sm" variant="outline">
                <Link to={to.orgPlace(where.org, "billing")}>Open billing</Link>
              </Button>
            ) : null}
          </div>
        </Alert>
      ) : null}

      {active.starterLeft ? (
        <Alert variant="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>The teammate who started this thread left the organization.</span>
            {canBuild && active.workerGoal === undefined ? (
              <Button type="button" size="sm" disabled={busy} onClick={onContinueThread}>
                Continue on my account
              </Button>
            ) : null}
          </div>
        </Alert>
      ) : null}

      {goal ? (
        <Card className="gap-3 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <strong className="text-sm">{goal.title}</strong>
              <Badge variant={goalStopped || !goal.running ? "neutral" : "info"} dot>
                {goalStopped || !goal.running ? "Stopped" : `${goal.done} of ${goal.total}`}
              </Badge>
            </div>
            {canBuild && goal.running && !goalStopped ? (
              <>
                <Button size="sm" variant="destructive" aria-describedby="worker-scheduling-notice" disabled={busy} onClick={onStopGoal}>
                  Stop goal
                </Button>
                {schedulingNotice}
              </>
            ) : null}
          </div>
          <Progress value={goal.done} max={Math.max(1, goal.total)} aria-label="Swarm goal progress" />
        </Card>
      ) : null}

      {asleepDevice && !handedOff ? (
        <Alert variant="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{asleepDevice} went to sleep while working on this thread.</span>
            {canBuild ? (
              <Button size="sm" disabled={busy} onClick={() => onHandOff(() => setHandedOff(true))}>
                Continue in the cloud
              </Button>
            ) : null}
          </div>
        </Alert>
      ) : null}

      {showConflict ? (
        <Alert variant="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>This branch has a merge conflict with main.</span>
            {canBuild && (active.workerGoal === undefined || !active.paused) ? (
              <Button size="sm" variant="outline" disabled={busy} onClick={onRebase}>
                Rebase
              </Button>
            ) : null}
          </div>
        </Alert>
      ) : null}
    </>
  )
}

function WaitingBanner({
  active,
  mode,
  canBuild,
  busy,
  onRetry,
  onApprove,
  onApprovePlan,
}: {
  readonly active: Thread
  readonly mode: "plan" | "build"
  readonly canBuild: boolean
  readonly busy: boolean
  readonly onRetry: () => void
  readonly onApprove: () => void
  readonly onApprovePlan: () => void
}) {
  if (active.state !== "waiting") return null
  if (active.requiresFreshInstruction) {
    return active.error ? null : <Alert variant="warn">The preview changed. Send a new instruction for the latest version.</Alert>
  }
  if (active.savedBuild) {
    return (
      <Alert variant="info">
        {!active.savedBuild.turnId ? "Only the original builder can resume these saved changes."
          : active.mode === "build" && mode === "build" ? "Resume to use the saved files." : "Switch to Build to resume the saved files."}
        {canBuild ? " A new instruction replaces the saved work." : null}
      </Alert>
    )
  }
  if (active.need === "Question" && (active.error || active.buildState?.phase === "failed")) return null
  const ready = mode === "plan" && planReady(active)
  return (
    <Alert variant={active.need === "Retry" ? "destructive" : mode === "plan" ? "info" : "warn"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {active.need === "Retry"
            ? "The previous build attempt stopped and needs a retry."
            : active.need === "Approval"
              ? "Approval is required before the coordinator can continue."
              : ready
                ? "Reply with changes or start building."
                : "The coordinator is waiting on your answer. Reply below to continue."}
        </span>
        {canBuild && active.need === "Retry" ? (
          <Button type="button" size="sm" disabled={busy} onClick={onRetry}>
            Retry build
          </Button>
        ) : canBuild && active.need === "Approval" ? (
          <Button type="button" size="sm" disabled={busy} onClick={onApprove}>
            Approve & continue
          </Button>
        ) : canBuild && ready ? (
          <Button type="button" size="sm" disabled={busy} onClick={onApprovePlan}>
            Approve plan & build
          </Button>
        ) : null}
      </div>
    </Alert>
  )
}

interface ChatDraft {
  readonly tier?: SurplusTier
  readonly mark?: { readonly point: PreviewPoint; readonly sha: string; readonly url: string }
  readonly text: string
  readonly attachments?: ReadonlyArray<PromptAttachment>
  readonly stagedIds?: ReadonlyArray<string>
  readonly attachError?: string
  readonly busy?: boolean
  readonly dismissed?: boolean
  readonly retry?: {
    readonly tier: SurplusTier
    readonly mode: "plan" | "build"
    readonly tool: ReturnType<typeof sendActionFor>["tool"]
    readonly thread: string
    readonly clientId: IdemKey
    readonly replaceBuild?: string
  }
}

type Drafts = Readonly<Record<string, ChatDraft>>
const DraftContext = createContext<readonly [Drafts, React.Dispatch<React.SetStateAction<Drafts>>] | undefined>(undefined)

export function ProjectDrafts({ children }: { readonly children: ReactNode }) {
  const [drafts, setDrafts] = useState<Drafts>({})
  return <DraftContext value={[drafts, setDrafts]}>{children}</DraftContext>
}

function useChatDraft(where: Where, project: ProjectId, active: Thread, canBuild: boolean, kept: Kept) {
  const scope = `${where.viewer.id}/${where.org}/${project}/${active.id}`
  const context = use(DraftContext)
  if (!context) throw new Error("A project must own chat drafts")
  const [drafts, setDrafts] = context
  const currentDraft = (stored: ChatDraft | undefined): ChatDraft => {
    const pending = stored?.retry
    if (pending && active.messages?.some((message) => message.from === "user" && message.clientId === pending.clientId)) {
      return { text: "", dismissed: true }
    }
    return stored ?? { text: kept.prompt ?? "", tier: kept.tier, attachments: kept.attachments }
  }
  const draft = currentDraft(drafts[scope])
  const update = (change: Partial<ChatDraft>) => setDrafts((all) => ({
    ...all, [scope]: { ...currentDraft(all[scope]), ...change },
  }))
  const attachments = draft.attachments ?? active.draftAttachments ?? []
  const stagedIds = new Set(attachments.filter((file) =>
    draft.stagedIds?.includes(file.id) || active.draftAttachments?.some((staged) => staged.id === file.id),
  ).map((file) => file.id))
  const address = { org: where.org, project, thread: active.id }
  const busy = draft.busy === true || active.merging === true
  const stage = async (files: ReadonlyArray<PromptAttachment>, next: ReadonlyArray<PromptAttachment>) => {
    for (const file of files) {
      const outcome = await attempt(where.runtime, launchTool(where.viewer.id, "chat_attachFile", { ...address, ...toAttachmentInput(file) }, ids.make("IdemKey")))
      if (outcome.kind !== "ok" || outcome.value.kind !== "done") {
        update({ attachments: next, stagedIds: [...stagedIds], busy: false, retry: undefined, attachError: `Could not sync ${file.name}. The files are still in your draft and will be included when you send.` })
        return
      }
      stagedIds.add(file.id)
    }
    update({ attachments: next, stagedIds: [...stagedIds], busy: false, retry: undefined, attachError: undefined })
  }
  const addFiles = async (files: ReadonlyArray<File>) => {
    if (!files.length || !canBuild || busy || active.state === "done") return
    if (active.workerGoal !== undefined) {
      update({ attachError: "Task instructions accept text only. Start a new thread to send files." })
      return
    }
    update({ busy: true })
    const result = await readBrowserFiles(files, attachments)
    if (!result.ok) {
      update({ busy: false, attachError: result.message })
      return
    }
    await stage(result.attachments, [...attachments, ...result.attachments])
  }
  const remove = async (id?: string) => {
    if (busy || !canBuild) return
    const remaining = id === undefined ? [] : attachments.filter((item) => item.id !== id)
    if (remaining.length === attachments.length) return
    const keepIds = remaining.filter((file) => stagedIds.has(file.id)).map((file) => file.id)
    if (keepIds.length !== stagedIds.size) {
      update({ busy: true })
      const outcome = await attempt(where.runtime, launchTool(where.viewer.id, "chat_clearAttachments", { ...address, keepIds, expectedIds: [...stagedIds] }, ids.make("IdemKey")))
      if (outcome.kind !== "ok" || outcome.value.kind !== "done") {
        update({ busy: false, attachError: "Could not update the attached files. Refresh to review the latest draft before removing them again." })
        return
      }
    }
    update({ attachments: remaining, stagedIds: keepIds, busy: false, retry: undefined, attachError: undefined })
  }
  const reset = () => {
    if (kept.threadError) clearSubmittedDraft({ person: where.viewer.id, prompt: kept.prompt ?? "", tier: kept.tier ?? "Normal", attachments: kept.attachments ?? [] })
    update({ text: "", mark: undefined, attachments: [], stagedIds: [], busy: false, attachError: undefined, retry: undefined, dismissed: true })
  }
  return {
    ...draft, scope, busy, attachments, addFiles, remove, update, reset,
    setDraft: (text: string) => update({ text, retry: undefined }),
    setBusy: (next: boolean) => update({ busy: next }),
  }
}

const isGoalReceipt = Schema.is(Schema.Struct({ state: Schema.Struct({ phase: Schema.Literals(["Running", "Stopped"]) }) }))

function confirmsTask(tool: string, receipt: unknown) {
  if (!isGoalReceipt(receipt)) return false
  if (tool === "swarm_dropTask") return true
  return receipt.state.phase === (tool === "swarm_stopGoal" ? "Stopped" : "Running")
}

function createChatActions(args: {
  readonly where: Where
  readonly projectId: ProjectId
  readonly active: Thread
  readonly mode: "plan" | "build"
  readonly tier: SurplusTier
  readonly canBuild: boolean
  readonly sendAction: ReturnType<typeof sendActionFor>
  readonly markInvalid: boolean
  readonly draftFiles: ReturnType<typeof useChatDraft>
  readonly setModeByThread: React.Dispatch<React.SetStateAction<Readonly<Record<string, "plan" | "build">>>>
  readonly setLocalMessages: React.Dispatch<React.SetStateAction<Readonly<Record<string, ReadonlyArray<ChatMessage>>>>>
  readonly toast: ReturnType<typeof useToast>["toast"]
}) {
  const { where, projectId, active, mode, tier, canBuild, sendAction, draftFiles, setModeByThread, setLocalMessages, toast } = args
  const { scope, setBusy } = draftFiles
  const task = workerTask(active)
  const steerable = task && (task.which === "Unchecked" || task.which === "Passed" || task.which === "ChecksFailed") &&
    !active.paused && !active.starterLeft && !active.merging

  const followChanges = (from: string) => {
    if (from !== window.location.href || !where.route.query.has("revision")) return
    const url = new URL(from)
    url.searchParams.delete("revision")
    navigate(url.pathname + url.search + url.hash, { replace: true })
  }

  const runAction = async (tool: string, input: Record<string, unknown>, successMessage: string | ((receipt: unknown) => string | undefined), after?: () => void) => {
    const message = tool === "chat_answer" || tool === "chat_steer"
    if (message && draftFiles.attachments.length) {
      draftFiles.update({ attachError: "Send or remove your draft files first so they aren't submitted with this action." })
      return
    }
    setBusy(true)
    const from = window.location.href
    const target = { org: where.org, project: projectId }
    const payload = tool === "chat_answer" && typeof input.resumeBuild === "string"
      ? { ...target, thread: active.id, resumeBuild: input.resumeBuild }
      : { ...target, ...(message ? { attachments: [], tier } : {}), ...input }
    const worker = tool === "swarm_retryTask" || tool === "swarm_steerTask" ||
      tool === "swarm_rebase" || tool === "swarm_dropTask" || tool === "swarm_stopGoal"
    const request = message || worker ? launchTool(where.viewer.id, tool, payload, ids.make("IdemKey")) : callTool(tool, payload)
    const outcome = await attempt(where.runtime, request)
    setBusy(false)
    const failure = replyFailureMessage(outcome, "Action could not be completed")
    if (outcome.kind !== "ok" || outcome.value.kind !== "done") {
      toast({ title: failure ?? "Action is still unconfirmed", variant: "danger" })
      return
    }
    const title = typeof successMessage === "string" ? successMessage : successMessage(outcome.value.value)
    if (!title || (worker && !confirmsTask(tool, outcome.value.value))) {
      toast({ title: "Action is still unconfirmed", variant: "danger" })
      return
    }
    if (worker || ["chat_answer", "chat_steer", "chat_rebase", "chat_mergeThread", "chat_mergeReady"].includes(tool)) followChanges(from)
    after?.()
    toast({ title, variant: "success" })
  }

  const handleModeChange = async (next: "plan" | "build") => {
    if (draftFiles.busy || active.applyingCheckpoint) return
    if (canBuild && ids.parse("ThreadId", active.id)) {
      setBusy(true)
      const outcome = await attempt(where.runtime, launchTool(where.viewer.id, "chat_setMode", {
        org: where.org,
        project: projectId,
        thread: active.id,
        mode: next === "plan" ? "Plan" : "Build",
      }, ids.make("IdemKey")))
      setBusy(false)
      if (outcome.kind !== "ok" || outcome.value.kind !== "done") {
        const message = "Could not switch mode"
        toast({ title: replyFailureMessage(outcome, message) ?? message, variant: "danger" })
        return
      }
    }
    setModeByThread((prev) => ({ ...prev, [scope]: next }))
  }

  const sendMessage = async () => {
    const note = draftFiles.text.trim()
    if ((!note && !draftFiles.attachments.length) || !canBuild || draftFiles.busy || active.applyingCheckpoint || args.markInvalid) return
    if (active.workerGoal !== undefined && active.state !== "done") {
      if (!task || !steerable || !note || draftFiles.attachments.length || draftFiles.mark || draftFiles.retry) return
      await runAction("swarm_steerTask", { ...task, message: note }, "Task instructions queued", draftFiles.reset)
      return
    }
    const mark = draftFiles.mark
    const text = mark ? [previewLocation(mark.point), note].filter(Boolean).join("\n") : note
    setBusy(true)
    const from = window.location.href
    const loaded = await attempt(where.runtime, resolveFiles(draftFiles.attachments, "chat"))
    if (loaded.kind === "failed") {
      draftFiles.update({ busy: false, attachError: loaded.error ?? "Could not load your files. Reattach them to continue." })
      return
    }
    const command = draftFiles.retry ?? {
      tool: active.state === "done" ? "chat_startThread" : sendAction.tool,
      mode,
      tier,
      thread: active.state === "done" ? ids.make("ThreadId") : active.id,
      clientId: ids.make("IdemKey"),
      replaceBuild: active.savedBuild ? active.messages?.findLast((entry) => entry.from === "agent" && entry.kind === "summary")?.id : undefined,
    }
    const { tool, thread, clientId, replaceBuild } = command
    const attachments = loaded.value
    const input = buildSendInput(tool, where.org, projectId, thread, command.mode, text, attachments, clientId, command.tier)
    const payload = replaceBuild ? { ...input, replaceBuild } : mark ? { ...input, expectedSha: mark.sha } : input
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, tool, payload, clientId))
    if (outcome.kind !== "ok" || outcome.value.kind !== "done") {
      const refused = confirmedRefusal(outcome) || (mark && outcome.kind === "ok" && outcome.value.kind === "refused" &&
        !(outcome.value.why.kind === "NotAnInput" && outcome.value.why.retryable))
      if (mark && !refused) followChanges(from)
      draftFiles.update({
        busy: false,
        retry: refused ? undefined : command,
        attachError: replyFailureMessage(outcome, "Could not send message") ?? "Message delivery is unconfirmed. Try again.",
      })
      return
    }
    draftFiles.reset()
    if (thread !== active.id) {
      if (window.location.href === from) {
        navigate(to.chat(where.org, projectId, thread), { kept: { sentTurn: { text, tier: command.tier, attachments } } })
      }
      return
    }
    followChanges(from)
    const nextMsg: ChatMessage = {
      id: `local-${clientId}`,
      clientId,
      from: "user",
      text,
      mode: tool === "chat_answer" ? undefined : command.mode,
      tier: command.tier,
      ...(attachments.length > 0 ? { attachments } : {}),
    }
    setLocalMessages((prev) => ({ ...prev, [scope]: [...(prev[scope] ?? []), nextMsg] }))
  }

  const retryBuild = async () => {
    if (active.workerGoal !== undefined) {
      if (task?.which === "Stuck") await runAction("swarm_retryTask", { goal: task.goal, thread: task.thread }, "Task retry queued")
      return
    }
    if (active.state === "waiting") {
      await runAction("chat_answer", { thread: active.id, answer: "Retry", message: "Retry" }, "Retrying build")
      return
    }
    await runAction("chat_steer", { thread: active.id, mode: "build", note: "Fix the failing build and re-run checks", message: "Fix the failing build and re-run checks" }, "Retrying build")
  }

  const approvePlanAndBuild = async () => {
    if (draftFiles.attachments.length) {
      draftFiles.update({ attachError: "Send or remove your draft files before approving a build." })
      return
    }
    setBusy(true)
    const from = window.location.href
    const failure = await approvePlan(where.runtime, where.viewer.id, { org: where.org, project: projectId, thread: active.id, tier, expectedPlan: active.buildState?.requirements })
    setBusy(false)
    if (failure) {
      toast({ title: failure, variant: "danger" })
      return
    }
    setModeByThread((prev) => ({ ...prev, [scope]: "build" }))
    if (from === window.location.href) navigate(to.spine(where.org, projectId, "design", studioThread(where)))
  }

  return { task, steerable, runAction, handleModeChange, sendMessage, retryBuild, approvePlanAndBuild }
}

function useThreadWorkspace(where: Where) {
  const here = useHere()
  const project = where.project
  const projectId = (project?.id ?? where.route.params.project ?? "") as ProjectId
  const canBuild = may(where.orgFrame?.role, "build")
  const design = where.route.place === "design"
  const build = where.route.place === "build"
  const selectedThread = studioThread(where)
  const threadId = (selectedThread ?? (ids.parse("ProjectId", projectId) ? rootThreadId(projectId) : "main")) as ThreadId
  const defaultThreadId = selectedThread ?? (ids.parse("ThreadId", threadId) ? threadId : "root")

  const chatLive = useFrame(where.runtime, projectId ? chatOf(where.org, projectId, threadId) : undefined, "missing")
  const live = valueOf(chatLive)
  const projectLive = valueOf(useFrame(where.runtime, projectId && canBuild ? projectStateOf(where.org, projectId) : undefined, "missing"))
  const listedThreads = valueOf(useFrame(where.runtime, projectId ? threadsOf(where.org, projectId) : undefined, "missing"))?.threads

  const [panelTabState, setPanelTabState] = useState<{ readonly threadId: string; readonly tab?: InspectionTab } | undefined>(undefined)

  const initialPanel: InspectionTab = design ? "preview" : build || where.route.query.get("panel") === "checks"
    ? "checks"
    : where.route.query.get("panel") === "preview"
      ? "preview"
      : "changes"

  const fallbackThread: Thread = {
    id: defaultThreadId,
    workerGoal: listedThreads?.find((row) => row.id === defaultThreadId)?.workerGoal,
    title: project?.name ?? projectLive?.name ?? "New thread",
    state: here.kept.sentTurn ? "working" : "unstarted",
    unstarted: here.kept.sentTurn === undefined,
    messages: [],
  }
  const liveThreads = live && live.threads.length > 0 ? live.threads : [fallbackThread]
  const active = (selectedThread ? liveThreads.find((t) => t.id === selectedThread) : liveThreads[0]) ?? fallbackThread
  const activeTab: InspectionTab = panelTabState?.threadId === active.id ? panelTabState.tab ?? initialPanel : initialPanel
  const setActiveTab = (tab?: InspectionTab) => setPanelTabState({ threadId: active.id, tab })
  const source = revisionSource(active, selectedThread, projectLive)
  const mainChecks = revisionChecks(where.org, projectId, source)
  const followBranch = build && canBuild && followsBranch(active)
  const checkFrame = useFrame(where.runtime, canBuild ? mainChecks ?? checksOf(where.org, projectId, threadId, active, followBranch) : undefined, "missing")
  const checksLive = currentChecks(active, valueOf(checkFrame), source, followBranch)
  const revision = followBranch ? checksLive?.sha : active.buildState?.sha ?? source?.sha
  const branchChanged = followBranch && revision !== active.buildState?.sha
  const needHosting = canBuild && !branchChanged && Boolean(projectId) && (activeTab === "preview" || active.state === "review")
  const hostingLive = valueOf(useFrame(where.runtime, needHosting ? hostingOf(where.org, projectId) : undefined, "missing"))
  const needHandoff = projectId && active.workerGoal === undefined && (active.state === "working" || active.state === "waiting")
  const handoffLive = valueOf(useFrame(where.runtime, needHandoff ? handoffOf(where.org, projectId, threadId) : undefined, "missing"))
  const containerLive = valueOf(useFrame(where.runtime, projectId ? containerOf(where.org, projectId, active.containerId ?? active.buildState?.containerId) : undefined, "missing"))

  const threads = mergeSidebarThreads(liveThreads, listedThreads, active)
  const checks = resolveChecks(checksLive)
  const preview: ResolvedPreview = branchChanged ? { state: "None" } : resolvePreview(active, mainChecks ? undefined : checksLive, hostingLive)
  const diffFiles = branchChanged ? [] : resolveDiffFiles(active)
  const buildSteps = deriveBuildSteps(active, projectLive, containerLive, checks, preview)
  const containerBadge = active.stopped ? undefined : containerBadgeOf(containerLive, active)
  const activeTitle = active.title || project?.name || projectLive?.name || "New thread"
  const working = active.state === "working" && !active.stopped && active.agents !== 0
  const showProgress = working || (active.state === "review" && checks.result === "Running" && !active.checksFailed)
  const focus = studioFocus(where)
  const stale = !!focus.revision && focus.revision !== revision && (!followBranch || !!revision)
  const canMerge = !stale && preview.state === "Live" && !active.merging && !active.conflict && !active.starterLeft
  const showLoadingSkeleton = chatLive.kind === "waiting" && here.kept.sentTurn === undefined
  const watchTrouble = chatLive.kind === "failed" ? chatLive.trouble : undefined

  const go = (place: "prd" | "design" | "build" | "chat") =>
    to.spine(where.org, projectId, place, selectedThread, branchChanged ? { ...focus, revision: undefined }
      : place === "design" && canMerge ? { ...focus, revision: active.buildState?.sha } : focus)
  const release = !stale && mainChecks && checksLive?.result === "Passed" && checksLive.trigger === "Merge" && source
    ? href("/:org/:project/ship/:target?", { org: where.org, project: projectId }, { thread: selectedThread, revision: source.sha }) : undefined
  const showInspector = panelTabState?.threadId === active.id ? !!panelTabState.tab : where.route.query.has("panel")
  return {
    here, projectId, canBuild, design, build, active, threads, live, projectLive, source, mainChecks,
    checks, checkFrame, revision, branchChanged, preview, hostingLive, handoffLive, diffFiles, buildSteps, containerBadge, activeTitle,
    working, showProgress, canMerge, showLoadingSkeleton, watchTrouble, go, release, showInspector, activeTab, setActiveTab, focus, stale,
  }
}

function ThreadRecovery({ where, project, active, sha }: { where: Where; project: ProjectId; active: Thread; sha?: string }) {
  if (active.applyingCheckpoint) return (
    <p role="status" className="text-sm text-muted-foreground">
      Applying edits from a paired computer. You can keep drafting in Chat. Stop leaves the original files on the computer.
    </p>
  )
  if (!sha || !active.buildState?.sha || (active.state !== "review" && active.state !== "done")) return null
  const reviewedBranch = sha === active.buildState.sha ? active.buildState.branch : undefined
  const branch = active.merged ? "main" : reviewedBranch ?? "thread/" + active.id
  return <SourceHistoryPanel key={project + "/" + branch + "/" + sha} where={where} project={project} canBuild thread={{ branch, sha }} />
}

function ThreadPlanContext({ focus, requirements, back }: { focus: ReturnType<typeof studioFocus>; requirements?: string; back: string }) {
  if (!focus.section) return null
  const section = requirements ? outline(requirements).find((part) => part.id === focus.section) : undefined
  const story = section?.proposals.find((proposal) => proposal.id === focus.story)
  return (
    <aside className="flex flex-col gap-1 border-l-2 border-primary pl-3 text-sm">
      <Link to={back} className="font-medium">{story?.title ?? section?.title ?? "Back to Plan"}</Link>
      {story ? <DocumentText body={story.body} /> : null}
    </aside>
  )
}

function CheckedBuild({ workspace, busy, reviewingPlan, context, recovery, inspector, runAction }: {
  readonly workspace: ReturnType<typeof useThreadWorkspace>
  readonly busy: boolean
  readonly reviewingPlan: boolean
  readonly context: ReactNode
  readonly recovery: ReactNode
  readonly inspector: ReactNode
  readonly runAction: ReturnType<typeof createChatActions>["runAction"]
}) {
  const { active, canBuild, projectLive, source, mainChecks, checks, checkFrame, revision, branchChanged, preview, release, canMerge, working, go, buildSteps } = workspace
  const problem = branchChanged ? undefined : projectLive?.importError ?? active.error ?? active.buildState?.mergeError
  const outstanding = branchChanged ? undefined : remainingWork(active.buildState?.requirements)
  const status = problem ? "Build needs attention"
    : checks.result === "Failed" ? "Checks failed"
    : checks.result === "Cancelled" ? "Checks cancelled"
    : checkFrame.kind === "failed" && checkFrame.trouble !== "missing" ? "Check results unavailable"
    : branchChanged ? checks.result === "Passed" ? "Git push passed checks" : checks.activeStage ? `Checking ${checks.activeStage}` : "Waiting for branch checks"
    : active.merging ? "Merging changes"
    : active.conflict ? "Resolve the conflict in Chat"
    : active.paused ? "Build paused"
    : active.stopped ? "Build stopped"
    : outstanding && (release || canMerge) ? "Checks passed with work remaining"
    : release ? "Ready for release review"
    : source && checks.result === "Passed" ? "Import verified"
    : canMerge ? "Build complete"
    : reviewingPlan ? "Review your plan"
    : checks.activeStage ? `Checking ${checks.activeStage}`
    : active.state === "working" ? active.buildState?.currentStep ?? "Building"
    : active.merged ? "Checking merged revision"
    : source ? "Checking imported revision"
    : projectLive?.phase === "Provisioning" ? "Setting up project"
    : active.workerGoal !== undefined && active.state === "waiting" ? "Retry this task in Chat"
    : active.state === "waiting" ? "Waiting for your reply"
    : preview.state === "Failed" ? "Preview unavailable"
    : preview.state === "Lapsed" ? "Preview expired"
    : active.state === "review" ? checks.result === "Passed" ? "Preparing preview" : "Waiting for checks"
    : "No build yet"
  return (
    <section className="mx-auto grid w-full max-w-6xl items-start gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-14">
      <div className="flex min-w-0 flex-col gap-5">
        <div role="status" aria-live="polite" className="space-y-2">
          <h2 className="text-3xl font-bold tracking-tight">{status}</h2>
          {projectLive?.importRepo ? <p className="text-sm break-all text-muted-foreground">{projectLive.importRepo}</p> : null}
          {revision ? <p className="font-mono text-sm text-muted-foreground">{revision.slice(0, 12)}</p> : null}
        </div>
        {branchChanged ? revision && <p>Showing the latest Git push. Chat is reviewing a different commit.</p> : context}
        {source && !release && checks.result === "Passed" ? <p>Publishing requires a checked build on main. This import uses {source.ref.replace("refs/heads/", "")}.</p> : null}
        {problem ? <Alert variant="destructive">{problem}</Alert> : null}
        {outstanding ? <Alert variant="warn"><Link to={go("prd")}>Remaining work in Plan</Link><DocumentText body={outstanding} /></Alert> : null}
        {working || (active.state === "review" && !mainChecks && !branchChanged) ? (
          <ol className="divide-y divide-border">
            {buildSteps.map((step) => (
              <li key={step.id} className="flex items-center justify-between gap-4 py-3">
                <span>{step.label}</span>
                <span className={cn("text-sm text-muted-foreground", step.status === "running" && "text-primary", step.status === "failed" && "text-destructive", step.status === "done" && "text-ok")}>{step.status}</span>
              </li>
            ))}
          </ol>
        ) : null}
        {checks.failedStage ? <p>{checks.stages.find((step) => step.state === "fail")?.log || `Review the ${checks.failedStage} results before publishing.`}</p> : null}
        <div className="flex flex-wrap gap-2">
          {canMerge && canBuild ? projectLive?.mirrored ? <GitHubReview repo={projectLive.githubRepo} />
            : <Button disabled={busy} onClick={() => void runAction("chat_mergeThread", { thread: active.id }, "Merge requested")}>Merge for release</Button> : null}
          {release ? <Button asChild><Link to={release}>Review release</Link></Button> : null}
          {reviewingPlan ? <Button asChild><Link to={go("prd")}>Review plan</Link></Button> : null}
          {canMerge ? <Button asChild variant="outline"><Link to={go("design")}>Review design</Link></Button> : null}
          {working && canBuild && active.workerGoal === undefined && (active.agents ?? 0) > 0 ? <Button variant="outline" disabled={busy} onClick={() => void runAction("chat_stopAgent", { thread: active.id }, "Stopped active agent")}>Stop</Button> : null}
          <Button asChild variant="ghost"><Link to={go("chat")} kept={problem || checks.failedStage ? { prompt: `Explain why ${checks.failedStage ?? "the build"} failed in plain English, which requirement is affected, and how to fix it. Check the result after fixing it.` } : undefined}>{problem || checks.failedStage ? "Discuss in Chat" : "Open chat"}</Link></Button>
        </div>
        {recovery}
      </div>
      {inspector}
    </section>
  )
}

export function ChatScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const workspace = useThreadWorkspace(where)
  const {
    here, projectId, canBuild, design, build, active, threads, live, projectLive,
    checks, revision, branchChanged, preview, hostingLive, handoffLive, diffFiles, buildSteps, containerBadge, activeTitle,
    working, showProgress, canMerge, showLoadingSkeleton, watchTrouble, go, release, showInspector, activeTab, setActiveTab, focus, stale,
  } = workspace
  const [modeByThread, setModeByThread] = useState<Readonly<Record<string, "plan" | "build">>>({})
  const [localMessages, setLocalMessages] = useState<Readonly<Record<string, ReadonlyArray<ChatMessage>>>>({})
  const [autoMergeOverride, setAutoMergeOverride] = useState<{ readonly value: boolean; readonly syncedFrom: boolean | undefined } | undefined>(undefined)
  const [goalStopped, setGoalStopped] = useState(false)
  const draftFiles = useChatDraft(where, projectId, active, canBuild, here.kept)
  const { scope, busy } = draftFiles
  const thread = ids.parse("ThreadId", active.id)

  const serverAutoMerge = live?.autoMerge
  const autoMerge = autoMergeOverride && autoMergeOverride.syncedFrom === serverAutoMerge
    ? autoMergeOverride.value
    : (serverAutoMerge ?? false)

  const mode: "plan" | "build" = modeByThread[scope] ?? active.mode ?? (here.kept.sentTurn ? "plan" : "build")

  const messages = reconcileMessages(active, here.kept.sentTurn, localMessages[scope] ?? [])
  const tier = draftFiles.retry?.tier ?? draftFiles.tier ?? messages.findLast((message) => message.from === "user" && message.tier)?.tier ?? "Normal"
  const managed = active.workerGoal !== undefined
  const taskOnly = managed && active.state !== "done"
  const asleepDevice = managed ? undefined : active.asleepDevice ?? handoffLive?.asleepDevice
  const showConflict = active.conflict === true
  const goalActive = live?.goal?.running === true && !goalStopped
  const sendAction = sendActionFor(active, mode, goalActive)
  const savedTurn = active.state === "waiting" && active.need === "Question" && !active.paused && !active.starterLeft && !active.requiresFreshInstruction && !active.applyingCheckpoint
    ? active.savedBuild?.turnId : undefined
  const sha = active.buildState?.sha
  const target = !managed && canBuild && canMerge && preview.state === "Live" && thread && sha && sendAction.tool === "chat_steer"
    ? { sha, url: preview.url } : undefined
  const { mark } = draftFiles
  const checkpointBase = active.state === "review" && active.checksPassed && checks.result === "Passed" && !stale &&
    active.buildState?.branch === `thread/${active.id}` && active.mode === "build" && mode === "build" &&
    !autoMerge && serverAutoMerge === false && !active.paused && !active.starterLeft &&
    !active.conflict && !active.savedBuild && !active.draftAttachments?.length && !busy && !mark &&
    !draftFiles.text && !draftFiles.attachments.length && !draftFiles.retry ? sha : undefined
  const changedPreview = !!mark && (mark.sha !== target?.sha || mark.url !== target.url)
  const markInvalid = changedPreview && !draftFiles.retry
  const startNewThread = () => navigate(to.chat(where.org, projectId, ids.make("ThreadId")))
  const { task, steerable, runAction, handleModeChange, sendMessage, retryBuild, approvePlanAndBuild } = createChatActions({
    where, projectId, active, mode, tier, canBuild, sendAction,
    draftFiles, markInvalid, setModeByThread, setLocalMessages, toast,
  })

  const taskFiles = taskOnly && draftFiles.attachments.length > 0
  const showComposer = canBuild && (!taskOnly || steerable || draftFiles.text || taskFiles) &&
    (!draftFiles.retry || live?.threads.some((entry) => entry.id === active.id))
  const taskActions = task && canBuild ? (
    <>
      <Button size="sm" variant="outline" aria-describedby="worker-scheduling-notice" disabled={busy}
        onClick={() => void runAction("swarm_dropTask", task, task.which === "Working" ? `Task dropped. ${externalWorkers}` : "Task dropped")}>Drop task</Button>
      <Button size="sm" variant="destructive" aria-describedby="worker-scheduling-notice" disabled={busy}
        onClick={() => void runAction("swarm_stopGoal", { goal: task.goal }, goalStoppedMessage)}>Stop goal</Button>
    </>
  ) : null
  const inspector = (
      <InspectionPanel
        design={design}
        checksOnly={branchChanged}
        key={active.id}
        tab={activeTab}
        onTabChange={setActiveTab}
        diffFiles={diffFiles}
        checks={checks}
        preview={preview}
        point={changedPreview ? undefined : mark?.point}
        onPoint={target && !busy && !draftFiles.retry
          ? (point) => {
              draftFiles.update({ mark: { ...target, point } })
              if (build) navigate(go("design"))
            } : undefined}
        previewVersion={`${active.steers ?? 0}-${hostingLive?.pushed ?? 0}-${checks.result}-${active.buildState?.sha ?? ""}`}
        isWorking={working}
      />
  )
  const reviewingPlan = mode === "plan" && planReady(active)
  const recovery = canBuild ? <ThreadRecovery where={where} project={projectId} active={active} sha={revision} /> : null
  const context = <ThreadPlanContext focus={focus} requirements={active.buildState?.requirements} back={go("prd")} />
  if (stale && !showLoadingSkeleton) {
    return (
      <EmptyState title="This build has changed">
        <Link to={to.spine(where.org, projectId, "build", studioThread(where), { ...focus, revision: undefined })}>View latest build</Link>
      </EmptyState>
    )
  }
  if (build) {
    return (
      <CheckedBuild workspace={workspace} busy={busy} reviewingPlan={reviewingPlan}
        context={context} recovery={recovery} inspector={inspector} runAction={runAction} />
    )
  }
  const resume = !savedTurn ? null : draftFiles.attachments.length || active.draftAttachments?.length ? (
    <span>Remove your draft files to resume, or send them with a new instruction.</span>
  ) : active.mode !== "build" || mode !== "build" ? (
    <Button type="button" size="sm" disabled={busy} onClick={() => void handleModeChange("build")}>
      Switch to Build
    </Button>
  ) : (
    <Button type="button" size="sm" disabled={busy}
      onClick={() => void runAction("chat_answer", { resumeBuild: savedTurn }, "Resuming saved build")}>
      Resume saved build
    </Button>
  )
  return (
    <div className={cn("mx-auto grid w-full grid-cols-1 items-start gap-7", design ? "max-w-screen-2xl xl:grid-cols-[minmax(0,1fr)_24rem]" : showInspector ? "max-w-7xl xl:grid-cols-[13rem_minmax(0,1fr)_minmax(0,1fr)]" : "max-w-5xl lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-14")}>
      {design ? (reviewingPlan ? (
        <section className="space-y-4 rounded-xl border border-border bg-card p-6">
          <h2 className="text-2xl font-bold tracking-tight">Review your plan</h2>
          <DocumentText body={active.buildState?.requirements ?? messages.at(-1)?.text ?? ""} />
          <Button asChild variant="outline"><Link to={go("prd")}>Edit in Plan</Link></Button>
        </section>
      ) : inspector) : (
      <ChatSidebar
        threads={threads}
        activeId={active.id}
        org={where.org}
        projectId={projectId}
        canBuild={canBuild}
        onStartNewThread={startNewThread}
      />
      )}

      <section aria-label={activeTitle} className="flex min-w-0 flex-col gap-4">
        {context}
        {projectLive?.phase === "Provisioning" ? (
          <p role="status" className="text-sm text-muted-foreground">
            Setting up · {projectLive.provisioned} of 4
            {projectLive.retryAt ? ` · Next attempt ${new Date(projectLive.retryAt).toLocaleString()}` : null}
          </p>
        ) : null}
        <ChatBanners
          key={scope + "/" + (asleepDevice ?? "")}
          where={where}
          active={active}
          threadError={draftFiles.dismissed ? undefined : here.kept.threadError}
          watchTrouble={watchTrouble}
          goal={managed ? undefined : live?.goal}
          goalStopped={goalStopped}
          asleepDevice={asleepDevice}
          showConflict={showConflict}
          canBuild={canBuild}
          busy={busy}
          onDismissThreadError={() => draftFiles.update({ dismissed: true })}
          onContinueThread={() => void runAction("chat_continueThread", { thread: active.id }, "Continuing thread on your account")}
          onStopGoal={() => void runAction("swarm_stopGoal", { goal: live?.goal?.id }, goalStoppedMessage, () => setGoalStopped(true))}
          onHandOff={(confirmed) => void runAction("handoff_handOff", { thread: active.id, target: "Cloud" }, handoffMessage, confirmed)}
          onRebase={() => active.workerGoal !== undefined
            ? void runAction("swarm_rebase", { goal: active.workerGoal, thread: active.id }, "Task rebase queued")
            : void runAction("chat_rebase", { thread: active.id }, "Rebase started")}
        />

        {showLoadingSkeleton ? (
          <Card className="flex min-h-64 min-w-0 flex-1 flex-col gap-4 border-0 bg-transparent p-0 shadow-none">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-16 w-3/4 self-end" />
            <Skeleton className="h-24 w-5/6" />
          </Card>
        ) : (
          <ChatMessagesCard
            active={active}
            title={activeTitle}
            options={managed ? taskActions : canBuild && !design && thread && active.state !== "unstarted" && ids.parse("OrgId", where.org) && ids.parse("ProjectId", projectId)
              ? <ThreadComputer key={scope} where={where} target={{ org: where.org, project: projectId, thread }} title={activeTitle}
                  checkpointBase={checkpointBase}
                  canPair={projectLive?.phase === "Active" && !active.merged && !active.setAside} />
              : null}
            messages={messages}
            steps={buildSteps}
            diffFiles={diffFiles}
            checks={checks}
            preview={preview}
            containerBadge={containerBadge}
            autoMerge={autoMerge}
            canBuild={canBuild}
            canMerge={canMerge}
            mirror={projectLive?.mirrored ? projectLive : undefined}
            busy={busy}
            queued={!managed && threads.some((thread) => thread.id !== active.id && thread.state === "review")}
            showConflict={showConflict}
            showProgress={showProgress}
            onToggleAutoMerge={(checked) => void runAction("chat_setAutoMerge", { thread: active.id, allowed: checked }, checked ? "Auto-merge enabled" : "Auto-merge disabled", () => setAutoMergeOverride({ value: checked, syncedFrom: serverAutoMerge }))}
            onMergeReady={() => void runAction("chat_mergeReady", { thread: active.id }, `Merge requested for ${activeTitle}`)}
            onMergeThread={() => void runAction("chat_mergeThread", { thread: active.id }, `Merge requested for ${activeTitle}`)}
            onStopAgent={() => void runAction("chat_stopAgent", { thread: active.id }, "Stopped active agent")}
            onRetry={() => void retryBuild()}
            onOpenPanel={setActiveTab}
          />
        )}

        <div className="flex flex-wrap items-center gap-2">
          {active.buildState?.requirements && !context ? <Button asChild variant="outline" size="sm"><Link to={go("prd")}>Review plan</Link></Button> : null}
          {release ? <Button asChild size="sm"><Link to={release}>Review release</Link></Button> : null}
          {canMerge && !design ? <Button asChild size="sm"><Link to={go("design")}>Open design</Link></Button> : null}
          {active.buildState?.sha || active.error ? <Button asChild variant="ghost" size="sm"><Link to={go("build")}>Build status</Link></Button> : null}
          {!design && (diffFiles.length > 0 || active.state === "review" || showInspector) ? <Button variant="ghost" size="sm" onClick={() => setActiveTab(showInspector ? undefined : "changes")}>{showInspector ? "Close inspector" : "Inspect changes"}</Button> : null}
        </div>
        {recovery}
        <WaitingBanner
          active={active}
          mode={mode}
          canBuild={canBuild && (!managed || (task?.which === "Stuck" && !active.paused))}
          busy={busy}
          onRetry={() => void retryBuild()}
          onApprove={() => void runAction("chat_answer", { thread: active.id, answer: "Approved", message: "Approved" }, "Approved — continuing")}
          onApprovePlan={() => void approvePlanAndBuild()}
        />

        {showComposer ? (
          <>
            {active.savedBuild?.checkpoint && resume ? <div className="text-sm">{resume}</div> : null}
            <GenerationStatus where={where} compact key={draftFiles.attachError ?? active.id}
              whenCovered={active.savedBuild?.checkpoint ? null : resume} />
            {mark ? (
              <div className="flex flex-wrap items-center gap-2 rounded-md border border-border p-2 text-sm">
                <span role="status" className="min-w-0 flex-1">
                  {previewLocation(mark.point)}
                  {markInvalid ? " · The preview changed. Remove the mark or choose a new spot." : null}
                  {changedPreview && draftFiles.retry ? " · Delivery is unconfirmed. Retry sends the same request for the earlier preview." : null}
                </span>
                <Button type="button" size="sm" variant="ghost" disabled={busy}
                  onClick={() => draftFiles.update({ mark: undefined, retry: undefined })}>Remove mark</Button>
              </div>
            ) : null}
            <ChatComposer
              taskOnly={taskOnly}
              modelPicker={taskOnly ? null : <ModelPicker runtime={where.runtime} tier={tier} disabled={busy || !!draftFiles.retry} onChange={(tier) => draftFiles.update({ tier })} />}
              sendBlocked={markInvalid || (taskOnly && (!steerable || taskFiles || !!draftFiles.retry))}
              mode={mode}
              threadState={active.state}
              draft={draftFiles.text}
              attachments={draftFiles.attachments}
              attachError={taskFiles ? "Remove draft files before sending text instructions to this worker." : draftFiles.attachError}
              busy={busy}
              applyingCheckpoint={active.applyingCheckpoint}
              sendLabel={taskOnly ? "Send changes" : mark && draftFiles.retry ? "Retry send" : sendAction.label}
              onModeChange={(next) => void handleModeChange(next)}
              onDraftChange={draftFiles.setDraft}
              onAddFiles={(files) => void draftFiles.addFiles(files)}
              onRemoveAttachment={(id) => void draftFiles.remove(id)}
              onClearAttachments={() => void draftFiles.remove()}
              onSend={() => void sendMessage()}
              onStartNewThread={startNewThread}
            />
          </>
        ) : null}
      </section>

      {showInspector && !design ? inspector : null}
    </div>
  )
}
