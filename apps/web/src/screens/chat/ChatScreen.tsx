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
import { ids, type OrgId, type ProjectId, type ThreadId } from "@vc/kit"
import { type ChangeEvent, type ClipboardEvent, type DragEvent, useRef, useState } from "react"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  clearHomeDraft,
  type PromptAttachment,
  readBrowserFiles,
  toAttachmentInput,
} from "../../attachments.ts"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { navigate, useHere } from "../../location.ts"
import { replyFailureMessage, rootThreadId } from "../../projects.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { threadsOf, useFrame, valueOf } from "../../shell/watches.ts"
import { to, type Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"
import {
  type BuildStep,
  buildSendInput,
  chatOf,
  checksOf,
  containerBadgeOf,
  containerOf,
  deriveBuildSteps,
  type DiffFile,
  handoffOf,
  hostingOf,
  mergeSidebarThreads,
  projectStateOf,
  reconcileMessages,
  type ResolvedChecks,
  type ResolvedPreview,
  resolveChecks,
  resolveDiffFiles,
  resolvePreview,
  sendActionFor,
  type ChatMessage,
  type Thread,
} from "./chatFrames.ts"
import { InspectionPanel, type InspectionTab } from "./InspectionPanel.tsx"

const threadBadgeVariant = (state: Thread["state"]) => {
  switch (state) {
    case "unstarted": return "neutral" as const
    case "working": return "info" as const
    case "waiting": return "warning" as const
    case "review": return "success" as const
    case "done": return "neutral" as const
  }
}

const threadStateLabel = (state: Thread["state"]) => {
  switch (state) {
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
          <Badge variant={threadBadgeVariant(thread.state)} dot>{threadStateLabel(thread.state)}</Badge>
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
  readonly messages: ReadonlyArray<ChatMessage>
  readonly steps: ReadonlyArray<BuildStep>
  readonly diffFiles: ReadonlyArray<DiffFile>
  readonly checks: ResolvedChecks
  readonly preview: ResolvedPreview
  readonly containerBadge: { readonly label: string; readonly variant: "info" | "success" | "warning" | "neutral" | "danger" } | undefined
  readonly autoMerge: boolean
  readonly canBuild: boolean
  readonly canMerge: boolean
  readonly busy: boolean
  readonly readyCount: number
  readonly showConflict: boolean
  readonly showProgress: boolean
  readonly onToggleAutoMerge: (checked: boolean) => void
  readonly onMergeReady: () => void
  readonly onMergeThread: () => void
  readonly onStopAgent: () => void
  readonly onRetry: () => void
  readonly onOpenPanel: (tab: InspectionTab) => void
}

function ChatMessagesCard({
  active,
  title,
  messages,
  steps,
  diffFiles,
  checks,
  preview,
  containerBadge,
  autoMerge,
  canBuild,
  canMerge,
  busy,
  readyCount,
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
  const hasBuildError = active.checksFailed === true || checks.result === "Failed" || Boolean(active.error) || active.buildState?.phase === "failed"
  const checksStillRunning = active.state === "review" && active.checksPassed === false && !active.checksFailed && !showConflict

  return (
    <Card className="flex min-h-72 flex-1 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <h2 className="truncate text-base font-semibold">{title}</h2>
          <Badge variant={threadBadgeVariant(active.state)} dot>{threadStateLabel(active.state)}</Badge>
          {active.mode ? <Badge variant="neutral">{active.mode === "plan" ? "Plan" : "Build"}</Badge> : null}
          {containerBadge ? <Badge variant={containerBadge.variant} dot>{containerBadge.label}</Badge> : null}
        </div>
        {active.harness ? (
          <span className="text-xs text-muted-foreground">
            {active.harness}{active.where ? ` · ${active.where}` : ""}
          </span>
        ) : active.where ? (
          <span className="text-xs text-muted-foreground">{active.where}</span>
        ) : null}
      </div>

      <div className="flex flex-1 flex-col gap-3">
        {messages.length === 0 && !showProgress ? (
          <EmptyState title="Describe what to build or plan next" />
        ) : (
          <>
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={cn(
                  "rounded-lg px-3.5 py-2.5 text-sm",
                  msg.from === "user"
                    ? "ml-auto max-w-[85%] bg-accent text-accent-foreground"
                    : msg.kind === "error"
                      ? "max-w-[92%] border border-destructive/40 bg-destructive/10 text-foreground"
                      : "max-w-[92%] bg-muted text-foreground",
                )}
              >
                {msg.mode ? <span className="mb-1 block text-xs text-muted-foreground">{msg.mode === "plan" ? "Plan" : "Build"}</span> : null}
                {msg.kind === "ack" ? <span className="mb-1 block text-xs font-medium text-info">Acknowledged</span> : null}
                {msg.kind === "question" ? <span className="mb-1 block text-xs font-medium text-warn">Question</span> : null}
                {msg.kind === "error" ? <span className="mb-1 block text-xs font-medium text-destructive">Build error</span> : null}
                {msg.text ? <p className="whitespace-pre-wrap">{msg.text}</p> : null}
                {msg.diffSummary ? <p className="mt-1.5 font-mono text-xs text-muted-foreground">{msg.diffSummary}</p> : null}
                {msg.previewUrl ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge variant="success" dot>Preview ready</Badge>
                    <Button type="button" size="sm" variant="outline" onClick={() => onOpenPanel("preview")}>
                      View preview
                    </Button>
                    <a
                      href={msg.previewUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="truncate font-mono text-xs underline"
                    >
                      {msg.previewUrl.replace(/^https?:\/\//i, "")}
                    </a>
                  </div>
                ) : null}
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
                currentStep={active.buildState?.currentStep || undefined}
                hasAssistantAck={hasAssistantAck}
                canStop={canBuild && active.state === "working"}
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
                    {canBuild ? (
                      <Button type="button" size="sm" disabled={busy} onClick={onRetry}>
                        Retry
                      </Button>
                    ) : null}
                  </div>
                </div>
              </Alert>
            ) : null}

            {active.state === "review" && preview.url && !hasBuildError && !messages.some((msg) => msg.previewUrl === preview.url) ? (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-3.5 py-3 text-sm">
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
                    {preview.displayUrl ?? preview.url}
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

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
        <div className="flex items-center gap-2">
          <Switch
            id="chat-auto-merge"
            checked={autoMerge}
            disabled={!canBuild || busy}
            onCheckedChange={onToggleAutoMerge}
          />
          <Label htmlFor="chat-auto-merge" className="text-xs text-muted-foreground">Auto-merge when checks pass</Label>
        </div>
        {canBuild ? (
          <div className="flex flex-wrap items-center gap-2">
            {readyCount > 1 ? (
              <Button size="sm" variant="outline" disabled={busy} onClick={onMergeReady}>
                Merge all ready ({readyCount})
              </Button>
            ) : null}
            {checksStillRunning ? (
              <Button size="sm" variant="outline" disabled>
                Checks running…
              </Button>
            ) : null}
            {canMerge ? (
              <Button size="sm" disabled={busy} onClick={onMergeThread}>
                Merge
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </Card>
  )
}

interface ChatComposerProps {
  readonly mode: "plan" | "build"
  readonly threadState: Thread["state"]
  readonly draft: string
  readonly attachments: ReadonlyArray<PromptAttachment>
  readonly attachError: string | undefined
  readonly busy: boolean
  readonly disabledAttach: boolean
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
  mode,
  threadState,
  draft,
  attachments,
  attachError,
  busy,
  disabledAttach,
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
      ? "Reply to the coordinator to continue…"
      : mode === "plan"
        ? "Ask the coordinator to plan changes before editing…"
        : "Tell the coordinator what to build…"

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
      ) : !isWaiting ? (
        <Tabs value={mode} variant="segmented" onValueChange={(v) => onModeChange(v as "plan" | "build")}>
          <TabsList aria-label="Composer mode">
            <TabsTrigger value="plan">Plan</TabsTrigger>
            <TabsTrigger value="build">Build</TabsTrigger>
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
        <span className="sr-only">
          <Input
            ref={fileInputRef}
            type="file"
            accept={ALLOWED_ATTACHMENT_ACCEPT}
            multiple
            aria-label="Add files"
            onChange={handleFileChange}
          />
        </span>
        <Textarea
          aria-label="Message coordinator"
          placeholder={placeholder}
          value={draft}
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
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={busy || disabledAttach}
              onClick={() => fileInputRef.current?.click()}
              className="h-8 gap-1.5 px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              <Icon name="paperclip" className="size-3.5" />
              Add files
            </Button>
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
            disabled={busy || (draft.trim().length === 0 && attachments.length === 0)}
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
    <aside aria-label="Threads" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-3">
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
      <ThreadGroup label="Ready for review" items={reviewThreads} activeId={activeId} org={org} projectId={projectId} />
      <ThreadGroup label="Draft" items={draftThreads} activeId={activeId} org={org} projectId={projectId} />
      {doneThreads.length > 0 ? (
        <Disclosure summary={`Done (${doneThreads.length})`}>
          <ThreadGroup label="" items={doneThreads} activeId={activeId} org={org} projectId={projectId} />
        </Disclosure>
      ) : null}
    </aside>
  )
}

interface ChatBannersProps {
  readonly where: Where
  readonly active: Thread
  readonly threadError: string | undefined
  readonly watchTrouble: "missing" | "refused" | "broken" | undefined
  readonly goal: { readonly id: string; readonly title: string; readonly done: number; readonly total: number; readonly running: boolean } | undefined
  readonly goalStopped: boolean
  readonly asleepDevice: string | undefined
  readonly showHandoff: boolean
  readonly showConflict: boolean
  readonly canBuild: boolean
  readonly busy: boolean
  readonly onDismissThreadError: () => void
  readonly onContinueThread: () => void
  readonly onStopGoal: () => void
  readonly onHandOff: () => void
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
  showHandoff,
  showConflict,
  canBuild,
  busy,
  onDismissThreadError,
  onContinueThread,
  onStopGoal,
  onHandOff,
  onRebase,
}: ChatBannersProps) {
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
            <span>Builds are paused for this organization. Top up or raise the spend limit to resume.</span>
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
            {canBuild ? (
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
              <Button size="sm" variant="destructive" disabled={busy} onClick={onStopGoal}>
                Stop goal
              </Button>
            ) : null}
          </div>
          <Progress value={goal.done} max={Math.max(1, goal.total)} aria-label="Swarm goal progress" />
        </Card>
      ) : null}

      {showHandoff ? (
        <Alert variant="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{asleepDevice} went to sleep while working on this thread.</span>
            {canBuild ? (
              <Button size="sm" disabled={busy} onClick={onHandOff}>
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
            {canBuild ? (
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
  return (
    <Alert variant={active.need === "Retry" ? "destructive" : "warn"}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {active.need === "Retry"
            ? "The previous build attempt stopped and needs a retry."
            : active.need === "Approval"
              ? "Approval is required before the coordinator can continue."
              : mode === "plan"
                ? "Review the plan above — reply with adjustments or approve to start building."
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
        ) : canBuild && mode === "plan" ? (
          <Button type="button" size="sm" disabled={busy} onClick={onApprovePlan}>
            Approve plan & build
          </Button>
        ) : null}
      </div>
    </Alert>
  )
}

function useChatAttachments({
  where,
  projectId,
  active,
  canBuild,
  initialAttachments,
  defaultThreadId,
  setBusy,
  toast,
}: {
  readonly where: Where
  readonly projectId: ProjectId
  readonly active: Thread
  readonly canBuild: boolean
  readonly initialAttachments: ReadonlyArray<PromptAttachment> | undefined
  readonly defaultThreadId: string
  readonly setBusy: (next: boolean) => void
  readonly toast: (opts: { readonly title: string; readonly variant: "danger" | "success" }) => void
}) {
  const [byThread, setByThread] = useState<Readonly<Record<string, ReadonlyArray<PromptAttachment>>>>(() =>
    initialAttachments && initialAttachments.length > 0 ? { [where.route.params.thread ?? defaultThreadId]: initialAttachments } : {},
  )
  const [stagedThreads, setStagedThreads] = useState<Readonly<Record<string, boolean>>>({})
  const [attachError, setAttachError] = useState<string | undefined>(undefined)

  const attachments: ReadonlyArray<PromptAttachment> = byThread[active.id] ?? active.draftAttachments ?? []

  const addFiles = async (files: ReadonlyArray<File>) => {
    if (files.length === 0 || !canBuild || active.state === "done") return
    const result = await readBrowserFiles(files, attachments)
    if (!result.ok) {
      setAttachError(result.message)
      return
    }
    setBusy(true)
    const staged: Array<PromptAttachment> = []
    for (const att of result.attachments) {
      const outcome = await attempt(where.runtime, callTool("chat_attachFile", {
        org: where.org,
        project: projectId,
        thread: active.id,
        ...toAttachmentInput(att),
      }))
      if (outcome.kind === "failed" || outcome.value.kind === "refused") {
        setBusy(false)
        setAttachError(`Could not attach ${att.name}.`)
        if (staged.length > 0) {
          setByThread((prev) => ({ ...prev, [active.id]: [...attachments, ...staged] }))
          setStagedThreads((prev) => ({ ...prev, [active.id]: true }))
        }
        return
      }
      staged.push(att)
    }
    setBusy(false)
    setAttachError(undefined)
    setByThread((prev) => ({ ...prev, [active.id]: [...attachments, ...staged] }))
    setStagedThreads((prev) => ({ ...prev, [active.id]: true }))
  }

  const clearAll = async () => {
    if (attachments.length === 0) return
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool("chat_clearAttachments", { org: where.org, project: projectId, thread: active.id }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind === "refused") {
      toast({ title: replyFailureMessage(outcome, "Could not clear attachments") ?? "Could not clear attachments", variant: "danger" })
      return
    }
    setByThread((prev) => ({ ...prev, [active.id]: [] }))
    setStagedThreads((prev) => ({ ...prev, [active.id]: false }))
    setAttachError(undefined)
  }

  const remove = async (id: string) => {
    const remaining = attachments.filter((item) => item.id !== id)
    if (remaining.length === attachments.length) return
    setBusy(true)
    await attempt(where.runtime, callTool("chat_clearAttachments", { org: where.org, project: projectId, thread: active.id }))
    for (const item of remaining) {
      await attempt(where.runtime, callTool("chat_attachFile", {
        org: where.org,
        project: projectId,
        thread: active.id,
        ...toAttachmentInput(item),
      }))
    }
    setBusy(false)
    setByThread((prev) => ({ ...prev, [active.id]: remaining }))
    setStagedThreads((prev) => ({ ...prev, [active.id]: remaining.length > 0 }))
    setAttachError(undefined)
  }

  const resetFor = (id: string) => {
    setByThread((prev) => ({ ...prev, [id]: [] }))
    setStagedThreads((prev) => ({ ...prev, [id]: false }))
    setAttachError(undefined)
  }

  return {
    attachments,
    isStaged: stagedThreads[active.id] === true,
    attachError,
    addFiles,
    clearAll,
    remove,
    resetFor,
  }
}

function createChatActions(args: {
  readonly where: Where
  readonly projectId: ProjectId
  readonly active: Thread
  readonly mode: "plan" | "build"
  readonly canBuild: boolean
  readonly sendAction: ReturnType<typeof sendActionFor>
  readonly draft: string
  readonly draftFiles: ReturnType<typeof useChatAttachments>
  readonly setDraft: (v: string) => void
  readonly setBusy: (v: boolean) => void
  readonly setModeByThread: React.Dispatch<React.SetStateAction<Readonly<Record<string, "plan" | "build">>>>
  readonly setLocalMessages: React.Dispatch<React.SetStateAction<Readonly<Record<string, ReadonlyArray<ChatMessage>>>>>
  readonly toast: ReturnType<typeof useToast>["toast"]
}) {
  const { where, projectId, active, mode, canBuild, sendAction, draft, draftFiles, setDraft, setBusy, setModeByThread, setLocalMessages, toast } = args

  const runAction = async (tool: string, input: Record<string, unknown>, successMessage: string, after?: () => void) => {
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool(tool, { org: where.org, project: projectId, ...input }))
    setBusy(false)
    const failure = replyFailureMessage(outcome, "Action could not be completed")
    if (failure !== undefined) {
      toast({ title: failure, variant: "danger" })
      return
    }
    after?.()
    toast({ title: successMessage, variant: "success" })
  }

  const handleModeChange = async (next: "plan" | "build") => {
    setModeByThread((prev) => ({ ...prev, [active.id]: next }))
    if (!canBuild || !ids.parse("ThreadId", active.id)) return
    const outcome = await attempt(where.runtime, callTool("chat_setMode", {
      org: where.org,
      project: projectId,
      thread: active.id,
      mode: next === "plan" ? "Plan" : "Build",
    }))
    const failure = replyFailureMessage(outcome, "Could not switch mode")
    if (failure !== undefined) toast({ title: failure, variant: "danger" })
  }

  const sendMessage = async () => {
    const text = draft.trim()
    const attachmentsToSend = draftFiles.attachments
    if ((!text && attachmentsToSend.length === 0) || !canBuild) return
    setBusy(true)
    if (active.state === "done") {
      const nextThread = ids.make("ThreadId")
      const clientId = ids.make("IdemKey")
      const input = buildSendInput("chat_startThread", where.org, projectId, nextThread, mode, text, attachmentsToSend, clientId)
      const outcome = await attempt(where.runtime, callTool("chat_startThread", input))
      setBusy(false)
      const sendFailure = replyFailureMessage(outcome, "Could not start a new thread")
      if (sendFailure !== undefined) {
        toast({ title: sendFailure, variant: "danger" })
        return
      }
      setDraft("")
      draftFiles.resetFor(active.id)
      clearHomeDraft()
      navigate(to.chat(where.org, projectId, nextThread), { kept: { sentTurn: { text, attachments: attachmentsToSend } } })
      return
    }
    if (attachmentsToSend.length > 0 && draftFiles.isStaged) {
      await attempt(where.runtime, callTool("chat_clearAttachments", { org: where.org, project: projectId, thread: active.id }))
    }
    const clientId = ids.make("IdemKey")
    const input = buildSendInput(sendAction.tool, where.org, projectId, active.id, mode, text, attachmentsToSend, clientId)
    const outcome = await attempt(where.runtime, callTool(sendAction.tool, input))
    setBusy(false)
    const sendFailure = replyFailureMessage(outcome, "Could not send message")
    if (sendFailure !== undefined) {
      toast({ title: sendFailure, variant: "danger" })
      return
    }
    const nextMsg: ChatMessage = {
      id: `local-${clientId}`,
      clientId,
      from: "user",
      text,
      mode: active.state === "waiting" ? undefined : mode,
      ...(attachmentsToSend.length > 0 ? { attachments: attachmentsToSend } : {}),
    }
    setLocalMessages((prev) => ({ ...prev, [active.id]: [...(prev[active.id] ?? []), nextMsg] }))
    setDraft("")
    draftFiles.resetFor(active.id)
    clearHomeDraft()
  }

  const retryBuild = async () => {
    if (active.state === "waiting") {
      await runAction("chat_answer", { thread: active.id, answer: "Retry", message: "Retry" }, "Retrying build")
      return
    }
    await runAction("chat_steer", { thread: active.id, mode: "build", note: "Fix the failing build and re-run checks", message: "Fix the failing build and re-run checks" }, "Retrying build")
  }

  const approvePlanAndBuild = async () => {
    setBusy(true)
    setModeByThread((prev) => ({ ...prev, [active.id]: "build" }))
    await attempt(where.runtime, callTool("chat_setMode", { org: where.org, project: projectId, thread: active.id, mode: "Build" }))
    const outcome = await attempt(where.runtime, callTool("chat_answer", {
      org: where.org,
      project: projectId,
      thread: active.id,
      answer: "Approved — proceed with building this plan.",
      message: "Approved — proceed with building this plan.",
    }))
    setBusy(false)
    const failure = replyFailureMessage(outcome, "Could not start building the plan")
    if (failure !== undefined) {
      toast({ title: failure, variant: "danger" })
      return
    }
    toast({ title: "Plan approved — building now", variant: "success" })
  }

  return { runAction, handleModeChange, sendMessage, retryBuild, approvePlanAndBuild }
}

export function ChatScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const here = useHere()
  const project = where.project
  const projectId = (project?.id ?? where.route.params.project ?? "") as ProjectId
  const canBuild = may(where.orgFrame?.role, "build")
  const threadId = (where.route.params.thread ?? (ids.parse("ProjectId", projectId) ? rootThreadId(projectId) : "main")) as ThreadId
  const defaultThreadId = ids.parse("ThreadId", threadId) ? threadId : "root"

  const chatLive = useFrame(where.runtime, projectId ? chatOf(where.org, projectId, threadId) : undefined, "missing")
  const live = valueOf(chatLive)
  const watchProjectCell = Boolean(projectId) && (!project || !live || live.threads.every((t) => t.state === "unstarted" || t.state === "working"))
  const projectLive = valueOf(useFrame(where.runtime, watchProjectCell ? projectStateOf(where.org, projectId) : undefined, "missing"))
  const listedThreads = valueOf(useFrame(where.runtime, projectId ? threadsOf(where.org, projectId) : undefined, "missing"))?.threads

  const [modeByThread, setModeByThread] = useState<Readonly<Record<string, "plan" | "build">>>({})
  const [draft, setDraft] = useState(() => here.kept.prompt ?? "")
  const [dismissedThreadError, setDismissedThreadError] = useState(false)
  const [busy, setBusy] = useState(false)
  const [localMessages, setLocalMessages] = useState<Readonly<Record<string, ReadonlyArray<ChatMessage>>>>({})
  const [autoMergeOverride, setAutoMergeOverride] = useState<{ readonly value: boolean; readonly syncedFrom: boolean | undefined } | undefined>(undefined)
  const [goalStopped, setGoalStopped] = useState(false)
  const [rebasedIds, setRebasedIds] = useState<ReadonlyArray<string>>([])
  const [handedOffIds, setHandedOffIds] = useState<ReadonlyArray<string>>([])
  const [panelTabState, setPanelTabState] = useState<{ readonly threadId: string; readonly tab: InspectionTab } | undefined>(undefined)

  const initialPanel: InspectionTab = where.route.query.get("panel") === "checks"
    ? "checks"
    : where.route.query.get("panel") === "preview"
      ? "preview"
      : "changes"

  const fallbackThread: Thread = {
    id: defaultThreadId,
    title: project?.name ?? projectLive?.name ?? "New thread",
    state: here.kept.sentTurn ? "working" : "unstarted",
    unstarted: here.kept.sentTurn === undefined,
    messages: [],
  }
  const liveThreads = live && live.threads.length > 0 ? live.threads : [fallbackThread]
  const active = liveThreads.find((t) => t.id === where.route.params.thread) ?? liveThreads[0] ?? fallbackThread
  const activeTab: InspectionTab = panelTabState?.threadId === active.id ? panelTabState.tab : initialPanel
  const setActiveTab = (tab: InspectionTab) => setPanelTabState({ threadId: active.id, tab })
  const checksLive = valueOf(useFrame(where.runtime, projectId && active.state !== "unstarted" ? checksOf(where.org, projectId, threadId, active.steers ?? 0) : undefined, "missing"))
  const needHosting = Boolean(projectId) && (activeTab === "preview" || (active.state === "review" && !active.previewUrl && !checksLive?.previewUrl))
  const hostingLive = valueOf(useFrame(where.runtime, needHosting ? hostingOf(where.org, projectId) : undefined, "missing"))
  const needHandoff = projectId && (active.state === "working" || active.state === "waiting")
  const handoffLive = valueOf(useFrame(where.runtime, needHandoff ? handoffOf(where.org, projectId, threadId) : undefined, "missing"))
  const containerLive = valueOf(useFrame(where.runtime, projectId ? containerOf(where.org, projectId, active.containerId ?? active.buildState?.containerId) : undefined, "missing"))

  const draftFiles = useChatAttachments({
    where,
    projectId,
    active,
    canBuild,
    initialAttachments: here.kept.attachments,
    defaultThreadId,
    setBusy,
    toast,
  })

  const threads = mergeSidebarThreads(liveThreads, listedThreads, active)
  const serverAutoMerge = live?.autoMerge
  const autoMerge = autoMergeOverride && autoMergeOverride.syncedFrom === serverAutoMerge
    ? autoMergeOverride.value
    : (serverAutoMerge ?? false)

  const mode: "plan" | "build" = modeByThread[active.id] ?? active.mode ?? "build"

  const readyThreads = threads.filter((t) => t.state === "review" && !t.conflict && t.checksPassed !== false && !t.paused)
  const messages = reconcileMessages(active, here.kept.sentTurn, localMessages[active.id] ?? [])
  const asleepDevice = active.asleepDevice ?? handoffLive?.asleepDevice
  const showConflict = active.conflict === true && !rebasedIds.includes(active.id)
  const showHandoff = asleepDevice !== undefined && !handedOffIds.includes(active.id)
  const goalActive = live?.goal?.running === true && !goalStopped
  const sendAction = sendActionFor(active, mode, goalActive)
  const checks = resolveChecks(active, checksLive)
  const preview = resolvePreview(active, checksLive, hostingLive)
  const diffFiles = resolveDiffFiles(active)
  const buildSteps = deriveBuildSteps(active, projectLive, containerLive, checks, preview)
  const containerBadge = containerBadgeOf(containerLive, active)
  const activeTitle = active.title || project?.name || projectLive?.name || "New thread"
  const showProgress = active.state === "working" || (projectLive?.phase === "Provisioning" && messages.length > 0)
  const canMerge = active.state === "review" && active.checksPassed !== false && !active.checksFailed && !showConflict && !active.paused
  const showLoadingSkeleton = chatLive.kind === "waiting" && here.kept.sentTurn === undefined
  const watchTrouble = chatLive.kind === "failed" ? chatLive.trouble : undefined

  const startNewThread = () => navigate(to.chat(where.org, projectId, ids.make("ThreadId")))
  const { runAction, handleModeChange, sendMessage, retryBuild, approvePlanAndBuild } = createChatActions({
    where,
    projectId,
    active,
    mode,
    canBuild,
    sendAction,
    draft,
    draftFiles,
    setDraft,
    setBusy,
    setModeByThread,
    setLocalMessages,
    toast,
  })

  return (
    <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)_26rem]">
      <ChatSidebar
        threads={threads}
        activeId={active.id}
        org={where.org}
        projectId={projectId}
        canBuild={canBuild}
        onStartNewThread={startNewThread}
      />

      <section aria-label={activeTitle} className="flex min-w-0 flex-col gap-4">
        <ChatBanners
          where={where}
          active={active}
          threadError={dismissedThreadError ? undefined : here.kept.threadError}
          watchTrouble={watchTrouble}
          goal={live?.goal}
          goalStopped={goalStopped}
          asleepDevice={asleepDevice}
          showHandoff={showHandoff}
          showConflict={showConflict}
          canBuild={canBuild}
          busy={busy}
          onDismissThreadError={() => setDismissedThreadError(true)}
          onContinueThread={() => void runAction("chat_continueThread", { thread: active.id }, "Continuing thread on your account")}
          onStopGoal={() => void runAction("swarm_stopGoal", { goal: live?.goal?.id }, "Swarm goal stopped", () => setGoalStopped(true))}
          onHandOff={() => void runAction("handoff_handOff", { thread: active.id, target: "Cloud" }, "Continuing in the cloud", () => setHandedOffIds((prev) => [...prev, active.id]))}
          onRebase={() => void runAction("chat_rebase", { thread: active.id }, "Rebase started", () => setRebasedIds((prev) => [...prev, active.id]))}
        />

        {showLoadingSkeleton ? (
          <Card className="flex min-h-72 flex-1 flex-col gap-3 p-4">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-16 w-3/4 self-end" />
            <Skeleton className="h-24 w-5/6" />
          </Card>
        ) : (
          <ChatMessagesCard
            active={active}
            title={activeTitle}
            messages={messages}
            steps={buildSteps}
            diffFiles={diffFiles}
            checks={checks}
            preview={preview}
            containerBadge={containerBadge}
            autoMerge={autoMerge}
            canBuild={canBuild}
            canMerge={canMerge}
            busy={busy}
            readyCount={readyThreads.length}
            showConflict={showConflict}
            showProgress={showProgress}
            onToggleAutoMerge={(checked) => void runAction("chat_setAutoMerge", { thread: active.id, allowed: checked }, checked ? "Auto-merge enabled" : "Auto-merge disabled", () => setAutoMergeOverride({ value: checked, syncedFrom: serverAutoMerge }))}
            onMergeReady={() => void runAction("chat_mergeReady", { thread: active.id }, `Merged ${readyThreads.length} ready threads`)}
            onMergeThread={() => void runAction("chat_mergeThread", { thread: active.id }, `Merged ${activeTitle}`)}
            onStopAgent={() => void runAction("chat_stopAgent", { thread: active.id }, "Stopped active agent")}
            onRetry={() => void retryBuild()}
            onOpenPanel={setActiveTab}
          />
        )}

        <WaitingBanner
          active={active}
          mode={mode}
          canBuild={canBuild}
          busy={busy}
          onRetry={() => void retryBuild()}
          onApprove={() => void runAction("chat_answer", { thread: active.id, answer: "Approved", message: "Approved" }, "Approved — continuing")}
          onApprovePlan={() => void approvePlanAndBuild()}
        />

        {canBuild ? (
          <ChatComposer
            mode={mode}
            threadState={active.state}
            draft={draft}
            attachments={draftFiles.attachments}
            attachError={draftFiles.attachError}
            busy={busy}
            disabledAttach={active.state === "done"}
            sendLabel={sendAction.label}
            onModeChange={(next) => void handleModeChange(next)}
            onDraftChange={setDraft}
            onAddFiles={(files) => void draftFiles.addFiles(files)}
            onRemoveAttachment={(id) => void draftFiles.remove(id)}
            onClearAttachments={() => void draftFiles.clearAll()}
            onSend={() => void sendMessage()}
            onStartNewThread={startNewThread}
          />
        ) : null}
      </section>

      <InspectionPanel
        key={active.id}
        tab={activeTab}
        onTabChange={setActiveTab}
        diffFiles={diffFiles}
        checks={checks}
        preview={preview}
        previewVersion={`${active.steers ?? 0}-${hostingLive?.pushed ?? 0}-${checks.result}-${active.buildState?.sha ?? ""}`}
        isWorking={active.state === "working"}
      />
    </div>
  )
}
