// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/checks/index.md, "Story: Check every change"; spec/swarm/index.md, "Story: Give a goal and let it run"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser"; spec/hosting/index.md, "Story: Preview every change"; spec/containers/index.md, "Story: Start working in seconds"
import {
  Alert,
  Button,
  Card,
  cn,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
  Disclosure,
  EmptyState,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Skeleton,
  Textarea,
  useToast,
} from "@repo/ui"
import { type IdemKey, ids, previewAddress, type ProjectId, storyForChecks, type SurplusTier, type ThreadId } from "@vc/kit"
import { Schema, Stream } from "effect"
import { type ClipboardEvent, type DragEvent, type ReactNode, createContext, use, useState } from "react"
import { ModelPicker } from "../../ModelPicker.tsx"
import { DocumentText } from "../../DocumentText.tsx"
import { AttachmentChips, AttachmentPicker } from "../../AttachmentChips.tsx"
import {
  clearSubmittedDraft,
  type PromptAttachment,
  readBrowserFiles,
  toAttachmentInput,
} from "../../attachments.ts"
import { resolveFiles } from "../../drafts.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { GenerationStatus } from "../agents/GenerationStatus.tsx"
import { PlanApproval, type ReviewedPlan } from "../PlanApproval.tsx"
import { type Kept, navigate, useHere } from "../../location.ts"
import { approvePlan, confirmedRefusal, projectNameFromPrompt, replyFailureMessage, rootThreadId } from "../../projects.ts"
import { href } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { Settle } from "../../Settle.tsx"
import { may } from "../../shell/may.ts"
import { refreshFrame, threadsOf, useFrame, valueOf } from "../../shell/watches.ts"
import { outline } from "../../headings.ts"
import { studioFocus, studioThread, to, type Where } from "../../shell/where.ts"
import { launchTool } from "../../transport.vibe"
import { SourceHistoryPanel } from "../settings/SourceHistoryPanel.tsx"
import {
  buildProblem,
  buildSendInput,
  canShowImport,
  chatOf,
  checksOf,
  closedWithoutMerge,
  currentChecks,
  deriveBuildSteps,
  followsBranch,
  goalProgress,
  handoffOf,
  hostingOf,
  revisionActivityOf,
  revisionChecks,
  revisionSource,
  retryFor,
  modelName,
  messagesFromThread,
  projectThreads,
  backendStatus,
  backendWatch,
  planReady,
  projectStateOf,
  reconcileMessages,
  remainingWork,
  type PreviewPoint,
  previewLocation,
  resolveChecks,
  pushedPreview,
  resolvePreview,
  sendActionFor,
  workerGoalOf,
  workerTask,
  type ChatMessage,
  type Thread,
} from "./chatFrames.ts"
import { BranchRules, CheckResults, ConnectionRequest, DesignPreview, StepIcon, StepList } from "./WorkProgress.tsx"
import { ThreadComputer } from "./ThreadComputer.tsx"

const groups = [
  ["waiting", "Waiting on you"],
  ["working", "In progress"],
  ["review", "Ready for review"],
  ["unstarted", "Drafts"],
  ["done", "Done"],
] as const

const isDiscarded = Schema.is(Schema.Struct({
  state: Schema.Struct({ stage: Schema.Literal("Done"), merged: Schema.Literal(false) }),
}))

function ThreadHeader({ where, workspace, draftFiles, runAction }: {
  readonly where: Where
  readonly workspace: ReturnType<typeof useThreadWorkspace>
  readonly draftFiles: ReturnType<typeof useChatDraft>
  readonly runAction: ReturnType<typeof createChatActions>["runAction"]
}) {
  const { projectId, active, activeTitle: title, canBuild, live, chatLive } = workspace
  const threads = [...workspace.threads, ...draftFiles.unsent.filter(({ id }) => !workspace.threads.some((item) => item.id === id))]
  const blank = active.state === "unstarted" && !draftFiles.text.trim() && !draftFiles.attachments.length
  const [confirming, setConfirming] = useState(false)
  const select = (id: string) => navigate(to.chat(where.org, projectId, id))
  const multiple = threads.length > 1
  const canClose = canBuild && live?.threads.includes(active) && active.workerGoal === undefined &&
    active.state !== "unstarted" && active.state !== "done"
  const blocked = draftFiles.busy || !!draftFiles.retry || !!active.applyingCheckpoint ||
    !!active.buildState?.developing || chatLive.kind !== "value" || chatLive.refreshing
  const discard = () => void runAction("chat_discard", { thread: active.id },
    (receipt) => isDiscarded(receipt) ? "Closed without merging" : undefined, draftFiles.reset)
  const picker = multiple || canClose ? (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex max-w-[50vw] items-center gap-1.5 rounded-md px-1 py-1 font-semibold hover:bg-muted" aria-label={`${title}, ${multiple ? "switch chat" : "chat options"}`}>
        <span className="truncate">{title}</span><Icon name="down" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[50dvh] w-64 overflow-y-auto">
        {multiple && groups.map(([state, label]) => {
          const items = threads.filter((item) => item.state === state)
          return items.length ? (
            <div key={state}>
              <DropdownMenuLabel>{label}</DropdownMenuLabel>
              {items.map((item) => (
                <DropdownMenuItem key={item.id} onSelect={() => select(item.id)} aria-current={item.id === active.id ? "page" : undefined}>
                  <span className="truncate">{item.title || "New thread"}</span>
                  {item.id === active.id ? <Icon name="check" /> : null}
                </DropdownMenuItem>
              ))}
            </div>
          ) : null
        })}
        {canClose ? <>
          {multiple ? <DropdownMenuSeparator /> : null}
          <DropdownMenuItem variant="destructive" disabled={blocked} onSelect={() => setConfirming(true)}>Close without merging</DropdownMenuItem>
        </> : null}
      </DropdownMenuContent>
    </DropdownMenu>
  ) : <h2 className="truncate text-base font-semibold">{title}</h2>
  return (
    <div className="flex min-w-0 items-center justify-between gap-2">
      {picker}
      {canBuild && !blank ? <Button size="sm" variant="ghost" onClick={() => select(ids.make("ThreadId"))} className="gap-1.5 text-muted-foreground">
        <Icon name="plus" />New thread
      </Button> : null}
      {canClose ? <Dialog open={confirming} onOpenChange={setConfirming}>
        <DialogContent>
          <DialogTitle>Close “{title}” without merging?</DialogTitle>
          <DialogDescription>This stops work and clears unsent drafts in this thread. Its history stays in Done.</DialogDescription>
          <div className="flex flex-wrap justify-end gap-2">
            <DialogClose asChild><Button variant="ghost">Cancel</Button></DialogClose>
            <DialogClose asChild>
              <Button variant="destructive" disabled={blocked} onClick={discard}
                data-story='spec/chat/index.md, "Story: Talk to one chat per project"' data-quint="discard">Close thread</Button>
            </DialogClose>
          </div>
        </DialogContent>
      </Dialog> : null}
    </div>
  )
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

function failedChecksByReply(messages: ReadonlyArray<ChatMessage>) {
  const history = new Map<ChatMessage, Array<ChatMessage>>()
  let reply: ChatMessage | undefined
  let checks: Array<ChatMessage> = []
  for (const msg of messages) {
    if (msg.from === "user") {
      if (reply && checks.length) history.set(reply, checks)
      reply = undefined
      checks = []
    } else if (msg.from === "agent" && msg.kind === "summary") reply = msg
    else if (msg.from === "system" && msg.kind === "progress" && msg.failedCheck) checks.push(msg)
  }
  if (reply && checks.length) history.set(reply, checks)
  return history
}

function Conversation({ messages, active, undo, verified }: {
  readonly verified: boolean
  readonly messages: ReadonlyArray<ChatMessage>
  readonly active: Thread
  readonly undo: ReactNode
}) {
  const lastRequest = messages.findLastIndex((message) => message.from === "user")
  const lastReply = messages.findLastIndex((message) => message.from === "agent" && message.kind === "summary")
  const closed = closedWithoutMerge(active)
  const currentErrors = closed ? [] : [active.error, active.buildState?.error, active.buildState?.mergeError, active.buildState?.developError]
  const history = failedChecksByReply(messages)
  const retried = (active.checksPassed || active.merged) && messages.some((msg, index) =>
    msg.kind === "error" && !currentErrors.includes(msg.text) && index > lastRequest && index < lastReply)
  let previousTier: SurplusTier | undefined
  return messages.map((msg, index) => {
    if (msg.kind === "ack" || msg.kind === "progress" || (msg.from === "system" && msg.kind === "summary")) return null
    if (msg.kind === "error" && currentErrors.includes(msg.text)) return null
    const repaired = index < lastRequest || active.checksPassed || active.merged ? history.get(msg) : undefined
    const earlierFailure = msg.kind === "error" && (closed || index < lastRequest || (retried && index < lastReply))
    const user = msg.from === "user"
    const showTier = user && msg.tier !== previousTier
    if (user) previousTier = msg.tier
    const plan = !user && msg.mode === "plan" && msg.text === active.buildState?.requirements
    return (
      <div key={msg.id} className="flex min-w-0 flex-col gap-1">
        <div className={cn(
          "text-base leading-relaxed wrap-anywhere",
          user ? "ml-auto max-w-[85%] rounded-xl bg-accent px-4 py-2.5 text-accent-foreground"
            : earlierFailure ? "text-sm text-muted-foreground" : msg.kind === "error" ? "text-destructive" : "text-foreground",
        )}>
          {earlierFailure ? <span className="font-medium">Earlier attempt failed</span> : null}
          {msg.tier && showTier ? <span className="mt-1 block text-xs text-muted-foreground">{msg.tier} · {modelName(msg.tier)}</span> : null}
          {plan ? <DocumentText body={msg.text} /> : msg.text ? <p className="whitespace-pre-wrap">{msg.text}</p> : null}
          {repaired ? (
            <details className="mt-1 text-sm text-muted-foreground">
              <summary className="cursor-pointer">Earlier failed checks</summary>
              {repaired.map((attempt) => <p key={attempt.id} className="mt-1 whitespace-pre-wrap">{attempt.text}</p>)}
            </details>
          ) : null}
          {verified && index === lastReply && index > lastRequest && (retried || repaired) ? <p className="mt-1 text-sm font-medium">Checks passed. Preview ready.</p> : null}
          {msg.attachments?.length ? <AttachmentChips attachments={msg.attachments} variant="sent" className={msg.text ? "mt-2" : undefined} /> : null}
        </div>
        {index === lastRequest ? undo : null}
      </div>
    )
  })
}

interface ChatComposerProps {
  readonly computer: ReactNode
  readonly modelPicker: ReactNode
  readonly taskOnly: boolean
  readonly threadState: Thread["state"]
  readonly draft: string
  readonly sendBlocked: boolean
  readonly attachments: ReadonlyArray<PromptAttachment>
  readonly attachError: string | undefined
  readonly busy: boolean
  readonly saving: boolean
  readonly updatingFiles: boolean
  readonly sendLabel: string
  readonly onDraftChange: (value: string) => void
  readonly onAddFiles: (files: ReadonlyArray<File>) => void
  readonly onRemoveAttachment: (id: string) => void
  readonly onClearAttachments: () => void
  readonly onSend: () => void
}

function ChatComposer({
  modelPicker,
  taskOnly,
  computer,
  threadState,
  draft,
  sendBlocked,
  attachments,
  attachError,
  busy,
  saving,
  updatingFiles,
  sendLabel,
  onDraftChange,
  onAddFiles,
  onRemoveAttachment,
  onClearAttachments,
  onSend,
}: ChatComposerProps) {
  const [dragging, setDragging] = useState(false)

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

  const placeholder = threadState === "done" ? "Start a follow-up chat…"
    : threadState === "waiting" ? "Reply or describe a change…"
    : threadState === "unstarted" ? "What would you like to make?" : "What would you like to change?"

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
        "gap-2 rounded-xl p-2 shadow-sm focus-within:ring-1 focus-within:ring-ring",
        dragging && "border-ring bg-accent/20 ring-2 ring-ring/20",
      )}
    >
      <form
        className="flex flex-col gap-2"
        onSubmit={(event) => {
          event.preventDefault()
          onSend()
        }}
      >
        <Textarea
          aria-label="Message coordinator"
          className="min-h-16 resize-y border-0 bg-transparent px-2 shadow-none focus-visible:ring-0"
          placeholder={placeholder}
          value={draft}
          disabled={busy && !updatingFiles}
          onChange={(e) => onDraftChange(e.target.value)}
          onPaste={handlePaste}
          onKeyDown={(event) => {
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !event.nativeEvent.isComposing) {
              event.preventDefault()
              onSend()
            }
          }}
        />
        <AttachmentChips attachments={attachments} disabled={busy} onRemove={onRemoveAttachment} />
        {attachError ? (
          <p role="alert" className="text-xs text-destructive">
            {attachError}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {modelPicker}
            {!taskOnly ? <AttachmentPicker disabled={busy} onAddFiles={onAddFiles} /> : null}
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
            {computer}
          </div>
          <Button
            type="submit"
            disabled={busy || saving || sendBlocked || (draft.trim().length === 0 && attachments.length === 0)}
            loading={busy}
          >
            {sendLabel}
          </Button>
        </div>
      </form>
    </Card>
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
  readonly goal: { readonly id: string; readonly title: string; readonly done: number; readonly total: number; readonly running: boolean } | undefined
  readonly goalStopped: boolean
  readonly asleepDevice: string | undefined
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
  goal,
  goalStopped,
  asleepDevice,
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

      {active.starterLeft && active.state !== "done" ? (
        <Alert variant="info">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>The original builder no longer has access to this thread.</span>
            {canBuild && active.workerGoal === undefined ? (
              <Button type="button" size="sm" disabled={busy} onClick={onContinueThread}>
                Continue on my account
              </Button>
            ) : null}
          </div>
        </Alert>
      ) : null}

      {goal ? (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span className="truncate" title={goal.title}>{goal.title}</span>
          <span className="shrink-0 tabular-nums">{goalStopped ? "Stopped" : `${goal.done} of ${goal.total}`}</span>
          {canBuild && goal.running && !goalStopped ? (
            <>
              <Button aria-describedby="worker-scheduling-notice" className="ml-auto" size="sm" variant="ghost" disabled={busy} onClick={onStopGoal}>
                <Icon name="stop" />Stop goal
              </Button>
              {schedulingNotice}
            </>
          ) : null}
        </div>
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

      {active.state !== "done" && active.conflict ? (
        <Alert variant="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>This branch has a merge conflict with main.</span>
            {canBuild && !active.starterLeft && (active.workerGoal === undefined || !active.paused) ? (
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

function WaitingActions({ active, busy, onRetry, onApprove, onApprovePlan }: {
  readonly active: Thread
  readonly busy: boolean
  readonly onRetry: () => void
  readonly onApprove: () => void
  readonly onApprovePlan: (reviewed: ReviewedPlan) => void
}) {
  if (active.state !== "waiting" || active.paused || active.starterLeft) return null
  if (active.requiresFreshInstruction) {
    return active.error ? null : <Alert variant="warn">The preview changed. Send a new instruction for the latest version.</Alert>
  }
  if (active.savedBuild) {
    return (
      <Alert variant="info">
        {!active.savedBuild.turnId ? "Only the original builder can resume these saved changes."
          : "Resume to use the saved files."}
         A new instruction replaces the saved work.
      </Alert>
    )
  }
  if (active.need === "Question" && (active.error || active.buildState?.phase === "failed")) return null
  if (active.need === "Retry") return <Button size="sm" disabled={busy} onClick={onRetry}>Retry build</Button>
  if (active.need === "Approval") return <Button size="sm" disabled={busy} onClick={onApprove}>Approve & continue</Button>
  return <PlanApproval active={active} disabled={busy} onApprove={onApprovePlan} />
}

interface ChatDraft {
  readonly unsentThread?: string
  readonly tier?: SurplusTier
  readonly mark?: { readonly point: PreviewPoint; readonly sha: string; readonly registration: string }
  readonly text: string
  readonly attachments?: ReadonlyArray<PromptAttachment>
  readonly stagedIds?: ReadonlyArray<string>
  readonly attachError?: string
  readonly pending?: "action" | "files"
  readonly dismissed?: boolean
  readonly retry?: {
    readonly tier: SurplusTier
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
  const prefix = `${where.viewer.id}/${where.org}/${project}/`
  const scope = prefix + active.id
  const context = use(DraftContext)
  if (!context) throw new Error("A project must own chat drafts")
  const [drafts, setDrafts] = context
  const closed = closedWithoutMerge(active)
  const draftKey = closed ? scope + "/next" : scope
  const currentDraft = (stored: ChatDraft | undefined): ChatDraft => {
    const pending = stored?.retry
    if (pending && messagesFromThread(active).some((message) => message.from === "user" && message.clientId === pending.clientId)) {
      return { text: "", dismissed: true }
    }
    return stored ?? (closed ? { text: "" } : { text: kept.prompt ?? "", tier: kept.tier, attachments: kept.attachments })
  }
  const draft = currentDraft(drafts[draftKey])
  const update = (change: Partial<ChatDraft>) => setDrafts((all) => ({
    ...all, [draftKey]: { ...currentDraft(all[draftKey]), unsentThread: active.state === "unstarted" ? active.id : undefined, ...change },
  }))
  const attachments = draft.attachments ?? (closed ? [] : active.draftAttachments ?? [])
  const followUp = active.state === "done"
  const stagedIds = new Set((followUp ? [] : attachments).filter((file) =>
    draft.stagedIds?.includes(file.id) || active.draftAttachments?.some((staged) => staged.id === file.id),
  ).map((file) => file.id))
  const address = { org: where.org, project, thread: active.id }
  const busy = !!draft.pending || active.merging === true
  const addFiles = async (files: ReadonlyArray<File>) => {
    if (!files.length || !canBuild || busy) return
    if (!followUp && active.workerGoal !== undefined) {
      update({ attachError: "Task instructions accept text only. Start a new thread to send files." })
      return
    }
    update({ pending: "files" })
    const result = await readBrowserFiles(files, attachments)
    if (!result.ok) {
      update({ pending: undefined, attachError: result.message })
      return
    }
    let attachError: string | undefined
    for (const file of followUp ? [] : result.attachments) {
      const outcome = await attempt(where.runtime, launchTool(where.viewer.id, "chat_attachFile", { ...address, ...toAttachmentInput(file) }, ids.make("IdemKey")))
      if (outcome.kind !== "ok" || outcome.value.kind !== "done") {
        attachError = `Could not sync ${file.name}. The files are still in your draft and will be included when you send.`
        break
      }
      stagedIds.add(file.id)
    }
    update({ attachments: [...attachments, ...result.attachments], stagedIds: [...stagedIds], pending: undefined, retry: undefined, attachError })
  }
  const remove = async (id?: string) => {
    if (busy || !canBuild) return
    const remaining = id === undefined ? [] : attachments.filter((item) => item.id !== id)
    if (remaining.length === attachments.length) return
    const keepIds = remaining.filter((file) => stagedIds.has(file.id)).map((file) => file.id)
    if (keepIds.length !== stagedIds.size) {
      update({ pending: "files" })
      const outcome = await attempt(where.runtime, launchTool(where.viewer.id, "chat_clearAttachments", { ...address, keepIds, expectedIds: [...stagedIds] }, ids.make("IdemKey")))
      if (outcome.kind !== "ok" || outcome.value.kind !== "done") {
        update({ pending: undefined, attachError: "Could not update the attached files. Refresh to review the latest draft before removing them again." })
        return
      }
    }
    update({ attachments: remaining, stagedIds: keepIds, pending: undefined, retry: undefined, attachError: undefined })
  }
  const reset = () => {
    if (kept.threadError) clearSubmittedDraft({ person: where.viewer.id, prompt: kept.prompt ?? "", tier: kept.tier ?? "Normal", attachments: kept.attachments ?? [] })
    update({ text: "", mark: undefined, attachments: [], stagedIds: [], pending: undefined, attachError: undefined, retry: undefined, dismissed: true })
  }
  const unsent = Object.entries(drafts).flatMap(([key, { unsentThread: id, text, attachments }]) =>
    canBuild && id && key === prefix + id && (text.trim() || attachments?.length)
      ? [{ id, title: projectNameFromPrompt(text, attachments), state: "unstarted" as const }]
      : [])
  return {
    ...draft, unsent, scope, busy, attachments, addFiles, remove, update, reset,
    setDraft: (text: string) => update(draft.retry ? { text, retry: undefined, attachError: undefined } : { text }),
    setBusy: (next: boolean) => update({ pending: next ? "action" : undefined }),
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
  readonly task: ReturnType<typeof workerTask>
  readonly tier: SurplusTier
  readonly canBuild: boolean
  readonly sendAction: ReturnType<typeof sendActionFor>
  readonly markInvalid: boolean
  readonly draftFiles: ReturnType<typeof useChatDraft>
  readonly setLocalMessages: React.Dispatch<React.SetStateAction<Readonly<Record<string, ReadonlyArray<ChatMessage>>>>>
  readonly toast: ReturnType<typeof useToast>["toast"]
}) {
  const { where, projectId, active, task, tier, canBuild, sendAction, draftFiles, setLocalMessages, toast } = args
  const { scope, setBusy } = draftFiles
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
      if (where.route.place === "build") toast({ title: "Send or remove your draft files in Chat before retrying checks.", variant: "danger" })
      else draftFiles.update({ attachError: "Send or remove your draft files first so they aren't submitted with this action." })
      return
    }
    setBusy(true)
    const from = window.location.href
    const target = { org: where.org, project: projectId }
    const resuming = tool === "chat_answer" && typeof input.resumeBuild === "string"
    if (resuming && active.mode !== "build") {
      const changed = await attempt(where.runtime, launchTool(where.viewer.id, "chat_setMode", {
        ...target, thread: active.id, mode: "Build",
      }, ids.make("IdemKey")))
      if (changed.kind !== "ok" || changed.value.kind !== "done") {
        setBusy(false)
        toast({ title: replyFailureMessage(changed, "Could not resume the build") ?? "Could not resume the build", variant: "danger" })
        return
      }
    }
    const payload = resuming || (tool === "chat_answer" && typeof input.retryChecks === "string")
      ? { ...target, ...input, thread: active.id }
      : { ...target, ...(message ? { attachments: [], tier } : {}), ...input }
    const worker = tool === "swarm_retryTask" || tool === "swarm_steerTask" ||
      tool === "swarm_rebase" || tool === "swarm_dropTask" || tool === "swarm_stopGoal"
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, tool, payload))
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

  const sendMessage = async () => {
    const note = draftFiles.text.trim() ? draftFiles.text : ""
    if ((!note && !draftFiles.attachments.length) || !canBuild || draftFiles.busy || active.applyingCheckpoint || active.buildState?.developing || active.merging || args.markInvalid) return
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
      draftFiles.update({ pending: undefined, attachError: loaded.error ?? "Could not load your files. Reattach them to continue." })
      return
    }
    const command = draftFiles.retry ?? {
      tool: sendAction.tool,
      tier,
      thread: active.state === "done" ? ids.make("ThreadId") : active.id,
      clientId: ids.make("IdemKey"),
      replaceBuild: active.savedBuild ? active.messages?.findLast((entry) => entry.from === "agent" && entry.kind === "summary")?.id : undefined,
    }
    const { tool, thread, clientId, replaceBuild } = command
    const attachments = loaded.value
    const input = buildSendInput(tool, where.org, projectId, thread, undefined, text, attachments, clientId, command.tier)
    const payload = replaceBuild ? { ...input, replaceBuild } : mark ? { ...input, expectedSha: mark.sha } : input
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, tool, payload, clientId))
    if (outcome.kind !== "ok" || outcome.value.kind !== "done") {
      const refused = confirmedRefusal(outcome) || (mark && outcome.kind === "ok" && outcome.value.kind === "refused" &&
        !(outcome.value.why.kind === "NotAnInput" && outcome.value.why.retryable))
      if (mark && !refused) followChanges(from)
      const reason = refused ? "Could not send message" : "Delivery is unconfirmed. Retry without editing to check the same request."
      draftFiles.update({
        pending: undefined,
        retry: refused ? undefined : command,
        attachError: replyFailureMessage(outcome, reason) ?? reason,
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
      tier: command.tier,
      ...(attachments.length > 0 ? { attachments } : {}),
    }
    setLocalMessages((prev) => ({ ...prev, [scope]: [...(prev[scope] ?? []), nextMsg] }))
  }

  const retry = retryFor(active)
  const retryBuild = async () => {
    if (active.workerGoal !== undefined) {
      if (task?.which === "Stuck") await runAction("swarm_retryTask", { goal: task.goal, thread: task.thread }, "Task retry queued")
      return
    }
    if (!retry || retry.kind === "instruction") return
    if (retry.kind === "checks") {
      await runAction("chat_answer", { thread: active.id, retryChecks: retry.sha }, "Retrying checks")
      return
    }
    if (active.state === "waiting") {
      await runAction("chat_answer", { thread: active.id, answer: "Retry", message: "Retry" }, "Retrying build")
      return
    }
    await runAction("chat_steer", { thread: active.id, note: "Fix the failing build and re-run checks", message: "Fix the failing build and re-run checks" }, "Retrying build")
  }

  const approvePlanAndBuild = async (reviewed: ReviewedPlan) => {
    if (draftFiles.attachments.length) {
      draftFiles.update({ attachError: "Send or remove your draft files before approving a build." })
      return
    }
    setBusy(true)
    const from = window.location.href
    const failure = await approvePlan(where.runtime, where.viewer.id, { org: where.org, project: projectId, tier, ...reviewed })
    setBusy(false)
    if (failure) {
      toast({ title: failure, variant: "danger" })
      return
    }
    followChanges(from)
  }

  return { steerable, runAction, sendMessage, retry, retryBuild, approvePlanAndBuild }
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

  const chatWatch = projectId ? chatOf(where.org, projectId, threadId) : undefined
  const chatLive = useFrame(where.runtime, chatWatch, "missing")
  const live = valueOf(chatLive)
  const awaitingSource = !selectedThread && !live?.threads[0]?.buildState?.sha && live?.threads[0]?.state === "working"
  const needsDetails = build || awaitingSource || project?.settingUp !== undefined || canShowImport(live?.threads[0], selectedThread)
  const projectLive = valueOf(useFrame(where.runtime, projectId && canBuild && needsDetails ? projectStateOf(where.org, projectId) : undefined, "missing"))
  const projectActive = needsDetails ? projectLive?.phase === "Active" : project !== undefined
  const threadList = useFrame(where.runtime, projectId ? threadsOf(where.org, projectId) : undefined, "missing")
  const listedThreads = valueOf(threadList)?.threads
  const listed = listedThreads?.find((row) => row.project === projectId && row.id === defaultThreadId)

  const fallbackThread: Thread = {
    id: defaultThreadId,
    workerGoal: listed?.workerGoal,
    title: project?.name ?? projectLive?.name ?? "New thread",
    state: here.kept.sentTurn ? "working" : "unstarted",
    unstarted: here.kept.sentTurn === undefined,
    messages: [],
  }
  const liveThreads = live && live.threads.length > 0 ? live.threads : [fallbackThread]
  const active = (selectedThread ? liveThreads.find((t) => t.id === selectedThread) : liveThreads[0]) ?? fallbackThread
  const goalFrame = useFrame(where.runtime, !build && canBuild && live?.threads.includes(active)
    ? workerGoalOf(where.org, projectId, active.workerGoal) : undefined, "missing")
  const workerGoal = goalFrame.kind === "value" && !goalFrame.refreshing ? goalFrame.value : undefined
  const source = revisionSource(active, selectedThread, projectLive)
  const mainChecks = revisionChecks(where.org, projectId, source)
  const followBranch = build && canBuild && followsBranch(active)
  const pendingChecks = build && active.state === "waiting" ? backendWatch(where.org, projectId, threadId, active) : undefined
  const checksWatch = canBuild ? mainChecks ?? pendingChecks ?? checksOf(where.org, projectId, threadId, active, followBranch) : undefined
  const checkFrame = useFrame(where.runtime, checksWatch, "missing")
  const checksLive = currentChecks(active, valueOf(checkFrame), source, followBranch)
  const revision = followBranch ? checksLive?.sha : active.buildState?.sha ?? source?.sha
  const branchChanged = followBranch && revision !== active.buildState?.sha
  const pushed = branchChanged && projectActive && checksLive?.result === "Passed" ? checksLive.sha : undefined
  const needHosting = canBuild && Boolean(projectId) && (branchChanged ? !!pushed : design || active.state === "review")
  const hostingFrame = useFrame(where.runtime, needHosting ? hostingOf(where.org, projectId) : undefined, "missing")
  const hostingLive = hostingFrame.kind === "value" && hostingFrame.refreshing ? undefined : valueOf(hostingFrame)
  const needHandoff = !build && !active.starterLeft && projectId && active.workerGoal === undefined && (active.state === "working" || active.state === "waiting")
  const handoffLive = valueOf(useFrame(where.runtime, needHandoff ? handoffOf(where.org, projectId, threadId) : undefined, "missing"))
  const threads = projectThreads(liveThreads, listedThreads, active)
  const revisionFrame = useFrame(where.runtime, canBuild ? revisionActivityOf(where.org, projectId, checksLive) : undefined, "missing")
  const activity = revisionFrame.kind === "value" && !revisionFrame.refreshing ? revisionFrame.value.activity : undefined
  const checks = resolveChecks(checksLive, activity)
  const preview = branchChanged ? { state: "None" as const } : resolvePreview(active, mainChecks ? undefined : checksLive, hostingLive)
  const buildSteps = deriveBuildSteps(active, checks, preview)
  const activeTitle = active.title || project?.name || projectLive?.name || "New thread"
  const working = active.state === "working" && !active.stopped && (active.workerGoal !== undefined || active.agents !== 0)
  const failure = closedWithoutMerge(active) ? undefined : buildProblem(active) ?? active.buildState?.mergeError ?? active.buildState?.developError
    ?? (active.checksFailed || checks.result === "Failed" ? (checks.failedStage ? `Checks failed at ${checks.failedStage}.` : "Checks failed.") : undefined)
    ?? (active.state === "waiting" && !active.savedBuild && active.buildState?.phase === "failed" ? "Build stopped." : undefined)
  const reviewOpen = canBuild && active.state === "review" && !active.conflict && !active.starterLeft && !failure
  const refreshThread = reviewOpen && !active.paused && !active.stopped && followsBranch(active) && !branchChanged &&
    !active.checksPassed && checks.result === "Passed" && chatWatch ? () => refreshFrame(where.runtime, chatWatch) : undefined
  const pendingReview = reviewOpen && !refreshThread &&
    checkFrame.kind !== "failed" && (checks.result === "Running" || (
      !hostingLive?.paused && !hostingLive?.stopped && hostingFrame.kind !== "failed" &&
      (preview.state === "Building" || (preview.state === "None" && Boolean(active.buildState?.runKey)))
    ))
  const setup = projectLive?.phase === "Provisioning" ? projectLive : undefined
  const preparing = setup && (setup.importRepo && !setup.importRevision
    ? `Importing ${setup.importRepo.replace("https://github.com/", "")}`
    : `Setting up · ${setup.provisioned} of 4`)
  const retryAt = setup?.retryAt ? new Date(setup.retryAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : undefined
  const setupIssue = setup?.importError ?? (setup && retryAt ? [
    "Waiting for repository setup.", "Waiting for the build cache.",
    "Waiting for preview hosting.", "Waiting for Slop to confirm build capacity.",
  ][setup.provisioned] : undefined)
  const setupProblem = setupIssue && retryAt ? `${setupIssue} Next attempt ${retryAt}. Slop retries automatically.` : setupIssue
  const progress = active.paused || active.stopped || active.setAside ? undefined
    : preparing ? preparing
    : active.merging ? "Merging for release"
    : working && active.workerGoal !== undefined ? active.buildState?.currentStep ?? "Running task"
    : working ? active.mode === "plan" && active.buildState?.phase !== "writing" ? "Drafting your plan" : active.buildState?.phase === "container" || active.buildState?.phase === "provisioning" ? "Setting up your workspace" : active.buildState?.currentStep || "Making changes"
    : active.buildState?.developing ? "Saving your changes"
    : pendingReview || (active.merged && checks.result === "Running") ? checks.result === "Passed" ? "Preparing preview" : checks.activity ?? "Running checks"
    : undefined
  const focus = studioFocus(where)
  const stale = !!focus.revision && focus.revision !== revision && (!followBranch || !!revision)
  const canMerge = !stale && preview.state === "Live" && !active.buildState?.developing && !active.merging && !active.conflict && !active.starterLeft
  const [opened, setOpened] = useState<string>()
  const chatKey = `${where.viewer.id}/${where.org}/${projectId}/${threadId}`
  const known = opened === chatKey || listed !== undefined || active !== fallbackThread || here.kept.sentTurn !== undefined
  if (known && opened !== chatKey) setOpened(chatKey)
  const watchTrouble = chatLive.kind !== "failed" ? undefined
    : known && chatLive.trouble === "missing" ? "refused" : chatLive.trouble
  const showLoadingSkeleton = (chatLive.kind === "waiting" && here.kept.sentTurn === undefined) ||
    (watchTrouble === "missing" && threadList.kind === "waiting")

  const resumeThread = !design && !selectedThread && !where.route.query.size && !here.hash && !here.kept.sentTurn &&
    !here.kept.threadError && !live?.goal?.running && !showLoadingSkeleton && (!watchTrouble || watchTrouble === "missing") &&
    active.state === "unstarted" && !active.draftAttachments?.length && projectLive && !projectLive.importRepo
    ? listedThreads?.filter((row) => row.project === projectId && row.workerGoal === undefined && row.id !== active.id &&
        (row.state === "working" || row.state === "waiting" || row.state === "review"))
        .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0]?.id
    : undefined

  const go = (place: "prd" | "design" | "build" | "chat") =>
    to.spine(where.org, projectId, place, selectedThread, branchChanged ? { ...focus, revision: undefined }
      : place === "design" && canMerge ? { ...focus, revision: preview.sha } : focus)
  const release = !stale && mainChecks && checksLive?.result === "Passed" && checksLive.trigger === "Merge" && source
    ? href("/:org/:project/ship/:target?", { org: where.org, project: projectId }, { thread: active.merged ? active.id : selectedThread, revision: source.sha }) : undefined
  return {
    here, projectId, canBuild, design, build, active, threads, live, workerGoal, projectLive, projectActive, source, resumeThread: ids.parse("ThreadId", resumeThread),
    checks, chatWatch, chatLive, checkFrame, revision, branchChanged, preview, handoffLive, buildSteps, activeTitle, refreshThread,
    branchRules: !active.merged && !stale && checkFrame.kind === "value" && !checkFrame.refreshing &&
      (source || (chatLive.kind === "value" && !chatLive.refreshing)) ? checksLive?.rules : undefined,
    refreshChecks: checksWatch && checkFrame.kind === "failed" && checkFrame.trouble === "broken"
      ? () => refreshFrame(where.runtime, checksWatch) : undefined,
    previewUnavailable: checks.result === "Passed" && hostingFrame.kind === "failed" && hostingFrame.trouble === "broken",
    refreshPreview: () => refreshFrame(where.runtime, hostingOf(where.org, projectId)),
    pushedUrl: pushed && !stale ? pushedPreview(active, pushed, hostingLive) : undefined,
    working, progress, preparing, setupProblem, failure, canMerge, showLoadingSkeleton, watchTrouble, go, release, focus, stale,
  }
}

function UnconfirmedChecks({ refresh }: { readonly refresh: () => void }) {
  return <Alert variant="info">
    <div className="flex flex-wrap items-center gap-2">
      <span>Chat hasn’t confirmed these checks yet. If they stay unconfirmed, send a new instruction in Chat.</span>
      <Button size="sm" variant="outline" onClick={refresh}>Refresh thread</Button>
    </div>
  </Alert>
}

function ThreadRecovery({ where, project, active, head = active.buildState?.sha }: { where: Where; project: ProjectId; active: Thread; head?: string }) {
  const sha = active.merged ? active.buildState?.threadSha : head
  if (!head || !sha || active.paused || active.stopped || active.setAside || active.conflict || active.merging || active.starterLeft) return null
  if (active.state !== "review" && !(active.state === "done" && active.merged)) return null
  const reviewedBranch = head === active.buildState?.sha ? active.buildState?.branch : undefined
  const branch = active.merged ? "main" : reviewedBranch ?? "thread/" + active.id
  return <SourceHistoryPanel key={project + "/" + branch + "/" + head + "/" + sha} where={where} project={project} canBuild thread={{ branch, sha, head }} />
}

function CheckedBuild({ where, workspace, busy, context, runAction, retryChecks }: {
  readonly where: Where
  readonly workspace: ReturnType<typeof useThreadWorkspace>
  readonly busy: boolean
  readonly context: ReactNode
  readonly retryChecks: ReturnType<typeof createChatActions>["retryBuild"] | undefined
  readonly runAction: ReturnType<typeof createChatActions>["runAction"]
}) {
  const { active, projectId, projectLive, source, checks, checkFrame, revision, branchChanged, preview, failure, working, progress, buildSteps, canBuild, canMerge, go, release } = workspace
  const original = !source && !active.buildState?.sha && canBuild && workspace.projectActive && !workspace.stale
    ? projectLive?.importRevision : undefined
  const originalFrame = useFrame(where.runtime, revisionChecks(where.org, projectId, original), "missing")
  const originalRun = original && currentChecks(undefined, valueOf(originalFrame), original)
  const originalChecks = resolveChecks(originalRun)
  const originalStatus = originalChecks.result === "Passed" ? "Original version passed checks"
    : originalChecks.result === "Failed" ? "Original version failed checks"
    : originalChecks.result === "Cancelled" ? "Checks cancelled for the original version"
    : originalChecks.result === "Running" ? "Checking the original version"
    : originalFrame.kind === "failed" && originalFrame.trouble !== "missing" ? "Original checks unavailable" : "Waiting for the original checks"
  const managed = active.workerGoal !== undefined
  const reviewingPlan = !branchChanged && planReady(active)
  const outstanding = branchChanged ? undefined : remainingWork(active.buildState?.requirements)
  const backend = !branchChanged && (!source || active.merged) && active.buildState?.apiChecks?.length
  const failedRevision = !workspace.stale && workspace.projectActive && canBuild && checks.result === "Failed" ? source : undefined
  const main = canBuild && active.merged && backend ? source : failedRevision
  const headFrame = useFrame(where.runtime, revisionChecks(where.org, projectId, main, "branch"), "missing")
  const { failed: unmet, verified, showFailure } = backendStatus(backend ? active : undefined, workspace.chatLive, active.merged ? headFrame : checkFrame, checkFrame)
  const staleFailure = backend && !showFailure && (active.checksFailed || active.buildState?.failedExpectation)
  const problem = branchChanged ? undefined : workspace.setupProblem ?? projectLive?.importError ?? (staleFailure ? undefined : failure)
  const linked = storyForChecks(active.buildState?.requirements, unmet)
  const failed = checks.stages.find(step => step.state === "fail")
  const head = valueOf(headFrame)
  const currentRun = failedRevision && head?.result === "Failed" && head.sha === failedRevision.sha &&
    head.runKey === valueOf(checkFrame)?.runKey ? head : undefined
  const retryRun = currentRun?.opened ? currentRun.runKey : undefined
  const setup = failed?.access
  const access = setup && checks.result === "Failed" && !workspace.stale && (!source || currentRun) && setup.org === where.org &&
    setup.project === projectId && setup.sha === revision && setup.ref === (source?.ref ?? `refs/heads/thread/${active.id}`) ? setup : undefined
  const status = access ? access.ref === "refs/heads/main" ? "Production needs access" : "Preview needs access"
    : workspace.preparing ? workspace.preparing
    : closedWithoutMerge(active) ? "Closed without merging"
    : problem ? "Build needs attention"
    : checks.result === "Failed" ? "Checks failed"
    : checks.result === "Cancelled" ? "Checks cancelled"
    : checkFrame.kind === "failed" && checkFrame.trouble !== "missing" ? "Check results unavailable"
    : workspace.previewUnavailable ? "Preview status unavailable"
    : branchChanged ? checks.result === "Passed" ? "Git push passed checks" : checks.activity ?? "Waiting for branch checks"
    : active.merging ? "Merging for release"
    : active.buildState?.developing ? "Saving your changes"
    : active.starterLeft && active.state !== "done" ? "Continue on your account in Chat"
    : active.conflict ? "Resolve the conflict in Chat"
    : active.paused ? "Build paused"
    : active.stopped ? "Build stopped"
    : workspace.refreshThread ? "Waiting for thread confirmation"
    : outstanding && (release || canMerge) ? "Checks passed with work remaining"
    : release ? "Ready for release review"
    : source && checks.result === "Passed" ? "Import verified"
    : canMerge ? "Build complete"
    : reviewingPlan ? "Review your plan"
    : checks.activity ? checks.activity
    : active.state === "working" ? active.buildState?.currentStep ?? "Building"
    : active.merged ? "Checking merged revision"
    : source ? "Checking imported revision"
    : active.state === "waiting" && managed ? "Retry this task in Chat"
    : active.state === "waiting" ? "Waiting for your reply"
    : preview.state === "Failed" ? "Preview unavailable"
    : preview.state === "Lapsed" ? "Preview expired"
    : preview.state === "NeedsLink" ? "Preview access unavailable"
    : active.state === "review" ? checks.result === "Passed" ? "Preparing preview" : "Waiting for checks"
    : "No build yet"
  const reviewProject = canMerge && canBuild && projectLive?.phase === "Active" ? projectLive : undefined
  const mergeSha = reviewProject?.mirrored === false && preview.state === "Live" ? preview.sha : undefined
  return (
    <section className="mx-auto w-full max-w-2xl">
      <div className="flex min-w-0 flex-col gap-5">
        <div role="status" aria-live="polite" className="space-y-2">
          <h2 className="break-words text-3xl font-bold tracking-tight">{status}</h2>
          {projectLive?.importRepo && !workspace.preparing ? <p className="text-sm break-all text-muted-foreground">{projectLive.importRepo}</p> : null}
        </div>
        {branchChanged ? revision && <p>Showing the latest Git push, <code>{revision.slice(0, 12)}</code>. Chat is reviewing a different commit.</p> : context}
        {backend ? <Link className="w-fit text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground" to={to.spine(where.org, projectId, "prd", active.id,
          linked ? { section: linked.section.id, story: linked.story.id } : undefined)}>
          {unmet.length > 1 ? `Review ${unmet.length} failed checks in Plan` : unmet.length ? "Review failed check in Plan" : `${backend} ${verified ? "passed " : ""}backend ${backend === 1 ? "check" : "checks"} in Plan`}
        </Link> : null}
        {source && !release && checks.result === "Passed" ? <p>Publishing requires a checked build on main. This import uses {source.ref.replace("refs/heads/", "")}.</p> : null}
        {access ? <ConnectionRequest request={access} /> : problem ? <Alert variant="destructive">{problem}</Alert> : null}
        {outstanding ? <Alert variant="warn"><Link to={go("prd")}>Remaining work in Plan</Link><DocumentText body={outstanding} /></Alert> : null}
        {workspace.refreshThread ? <UnconfirmedChecks refresh={workspace.refreshThread} /> : null}
        {progress && !workspace.preparing && !branchChanged ? <StepList steps={buildSteps} /> : null}
        <CheckResults checks={checks} />
        {workspace.branchRules ? <BranchRules key={revision} stories={workspace.branchRules} imported={!!source} /> : null}
        {original ? (
          <div className="space-y-2 border-t pt-4 text-sm">
            <p role="status">{originalStatus}</p>
            {originalChecks.failedStage ? <p>{originalChecks.stages.find(stage => stage.state === "fail")?.log || originalChecks.failedStage}</p> : null}
            <CheckResults checks={originalChecks} />
            {originalRun?.rules && originalFrame.kind === "value" && !originalFrame.refreshing
              ? <BranchRules key={originalRun.runKey} stories={originalRun.rules} imported /> : null}
          </div>
        ) : null}
        {mergeSha ? <p className="text-sm text-muted-foreground">This merges the full checked version into main. It may include earlier changes from develop. Publishing needs separate approval.</p> : null}
        {!setup && checks.failedStage ? <p>{failed?.log || `Review the ${checks.failedStage} results before publishing.`}</p> : null}
        <div className="flex flex-wrap gap-2">
          {workspace.refreshChecks ? <Button variant="outline" onClick={workspace.refreshChecks}>Refresh check results</Button> : null}
          {workspace.previewUnavailable ? <Button variant="outline" onClick={workspace.refreshPreview}>Refresh preview status</Button> : null}
          {retryRun ? <Button disabled={busy} onClick={() => void runAction("checks_retryRevision", { expectedRun: retryRun }, "Retrying checks")}>Retry checks</Button>
            : !source && canBuild && retryChecks ? <Button disabled={busy} onClick={() => void retryChecks()}>Retry checks</Button> : null}
          {reviewProject?.mirrored ? <GitHubReview repo={reviewProject.githubRepo} /> : null}
          {mergeSha ? <Button disabled={busy} onClick={() => void runAction("chat_mergeThread", { thread: active.id, expectedSha: mergeSha }, "Merge requested")}>{active.buildState?.mergeError ? "Retry merge" : "Merge for release"}</Button> : null}
          {release ? <Button asChild><Link to={release}>Review release</Link></Button> : null}
          {branchChanged && revision ? (
            <>
              {workspace.pushedUrl ? <Button asChild><a href={workspace.pushedUrl} target="_blank" rel="noopener noreferrer">Open preview</a></Button> : null}
              <ThreadRecovery where={where} project={projectId} active={active} head={revision} />
              <Button asChild variant="outline"><Link to={href("/:org/:project/settings/:section?", { org: where.org, project: projectId, section: "history" }, { revision })}>Export this revision</Link></Button>
            </>
          ) : null}
          {reviewingPlan ? <Button asChild><Link to={go("prd")}>Review plan</Link></Button> : null}
          {preview.state === "NeedsLink" ? <Button type="button" variant="outline" onClick={workspace.refreshPreview}>Refresh access</Button> : null}
          {canMerge ? <Button asChild variant="outline"><Link to={go("design")}>Review design</Link></Button> : null}
          {working && canBuild && !managed && (active.agents ?? 0) > 0 ? <Button variant="outline" disabled={busy} onClick={() => void runAction("chat_stopAgent", { thread: active.id }, "Stopped active agent")}>Stop</Button> : null}
          {!setup && <Button asChild variant="ghost"><Link to={go("chat")} kept={problem || checks.failedStage ? { prompt: `Explain why ${checks.failedStage ?? "the build"} failed in plain English, which requirement is affected, and how to fix it. Check the result after fixing it.` } : undefined}>{problem || checks.failedStage ? "Discuss in Chat" : "Open chat"}</Link></Button>}
        </div>
      </div>
    </section>
  )
}

function planContext({ focus, active, go }: ReturnType<typeof useThreadWorkspace>) {
  const selection = focus.section && active.buildState?.requirements
    ? outline(active.buildState.requirements).find((part) => part.id === focus.section)
    : undefined
  const selectedStory = selection?.proposals.find((story) => story.id === focus.story)
  return focus.section ? (
    <aside className="flex flex-col gap-1 border-l-2 border-primary pl-3 text-sm">
      <Link to={go("prd")} className="font-medium">{selectedStory?.title ?? selection?.title ?? "Back to Plan"}</Link>
      {selectedStory ? <DocumentText body={selectedStory.body} /> : null}
    </aside>
  ) : null
}

export function ChatScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const workspace = useThreadWorkspace(where)
  const {
    here, projectId, canBuild, design, build, active, live, workerGoal, projectActive,
    checks, preview, handoffLive, buildSteps, activeTitle,
    working, progress, failure, canMerge, showLoadingSkeleton, watchTrouble, go, release, focus, stale,
  } = workspace
  const [localMessages, setLocalMessages] = useState<Readonly<Record<string, ReadonlyArray<ChatMessage>>>>({})
  const [stoppedGoal, setStoppedGoal] = useState<string>()
  const goalStopped = stoppedGoal !== undefined && stoppedGoal === live?.goal?.id
  const draftFiles = useChatDraft(where, projectId, active, canBuild, here.kept)
  const { scope, busy } = draftFiles
  const thread = ids.parse("ThreadId", active.id)

  const messages = reconcileMessages(active, here.kept.sentTurn, localMessages[scope] ?? [])
  const tier = draftFiles.retry?.tier ?? draftFiles.tier ?? messages.findLast((message) => message.from === "user" && message.tier)?.tier ?? "Normal"
  const managed = active.workerGoal !== undefined
  const taskOnly = managed && active.state !== "done"
  const asleepDevice = managed || active.starterLeft ? undefined : active.asleepDevice ?? handoffLive?.asleepDevice
  const goalActive = live?.goal?.running === true && !goalStopped
  const sendAction = sendActionFor(active, goalActive)
  const savedTurn = active.state === "waiting" && active.need === "Question" && !active.paused && !active.starterLeft && !active.requiresFreshInstruction && !active.applyingCheckpoint
    ? active.savedBuild?.turnId : undefined
  const sha = active.buildState?.sha
  const registration = preview.state === "Live" ? previewAddress(preview.url)?.token.slice(0, 32) : undefined
  const target = !managed && canBuild && canMerge && registration && thread && sha && sendAction.tool === "chat_steer"
    ? { sha, registration } : undefined
  const { mark } = draftFiles
  const checkpointBase = active.state === "review" && active.checksPassed && checks.result === "Passed" && !stale &&
    active.buildState?.branch === `thread/${active.id}` && active.mode === "build" && !active.merging && !active.buildState.developing &&
    live?.autoMerge === false && !active.paused && !active.starterLeft &&
    !active.conflict && !active.savedBuild && !active.draftAttachments?.length && !busy && !mark &&
    !draftFiles.text && !draftFiles.attachments.length && !draftFiles.retry ? sha : undefined
  const changedPreview = !!mark && (mark.sha !== target?.sha || mark.registration !== target.registration)
  const markInvalid = changedPreview && !draftFiles.retry
  const task = workerGoal?.phase === "Stopped" || workerGoal?.phase === "Done" ? undefined : workerTask(active)
  const { steerable, runAction, sendMessage, retry, retryBuild, approvePlanAndBuild } = createChatActions({
    where, projectId, active, task, tier, canBuild, sendAction,
    draftFiles, markInvalid, setLocalMessages, toast,
  })

  const taskFiles = taskOnly && draftFiles.attachments.length > 0
  const showComposer = canBuild && (!active.starterLeft || active.state === "done") && !showLoadingSkeleton && workspace.chatLive.kind !== "waiting" &&
    (!taskOnly || steerable || draftFiles.text || taskFiles) &&
    (!draftFiles.retry || draftFiles.retry.tool === "chat_startThread" || live?.threads.some((entry) => entry.id === active.id))
  const taskActions = task && canBuild ? (
    <>
      <Button size="sm" variant="outline" aria-describedby="worker-scheduling-notice" disabled={busy}
        onClick={() => void runAction("swarm_dropTask", task, task.which === "Working" ? `Task dropped. ${externalWorkers}` : "Task dropped")}>Drop task</Button>
      <Button size="sm" variant="destructive" aria-describedby="worker-scheduling-notice" disabled={busy}
        onClick={() => void runAction("swarm_stopGoal", { goal: task.goal }, goalStoppedMessage)}>Stop goal</Button>
    </>
  ) : null
  const reviewingPlan = planReady(active)
  const latest = messages.findLast((message) => message.from === "user")
  const pending = latest?.id.startsWith("local-")
  const settled = !pending && !progress && !showLoadingSkeleton && !watchTrouble && !busy
  const undo = settled && canBuild && latest && messages.slice(messages.indexOf(latest) + 1).some((msg) => msg.from === "agent" && msg.kind === "summary")
    ? <ThreadRecovery where={where} project={projectId} active={active} /> : null
  const context = planContext(workspace)
  const next = workspace.resumeThread
  if (next && !busy && !draftFiles.text && !draftFiles.attachments.length && !draftFiles.retry && !messages.length) {
    return <Settle runtime={where.runtime} id={`conversation/${where.viewer.id}/${here.href}/${next}`}
      facts={() => Stream.succeed({ conversation: { from: here.href, thread: next } })} />
  }
  const { chatWatch } = workspace
  if (chatWatch && (watchTrouble === "broken" || watchTrouble === "refused")) {
    return (
      <EmptyState title={watchTrouble === "refused" ? "This chat is unavailable." : "Could not load this chat."}>
        <Button variant="outline" onClick={() => refreshFrame(where.runtime, chatWatch)}>Retry chat</Button>
      </EmptyState>
    )
  }
  if (stale && !showLoadingSkeleton) {
    return (
      <EmptyState title="This build has changed">
        <Link to={to.spine(where.org, projectId, "build", studioThread(where), { ...focus, revision: undefined })}>View latest build</Link>
      </EmptyState>
    )
  }
  if (build) return <CheckedBuild where={where} workspace={workspace} busy={busy} context={context} runAction={runAction} retryChecks={!workspace.branchChanged && retry?.kind === "checks" ? retryBuild : undefined} />
  const resume = !savedTurn ? null : draftFiles.attachments.length || active.draftAttachments?.length ? (
    <span>Remove your draft files to resume, or send them with a new instruction.</span>
  ) : (
    <Button type="button" size="sm" disabled={busy}
      onClick={() => void runAction("chat_answer", { resumeBuild: savedTurn }, "Resuming saved build")}>
      Resume saved build
    </Button>
  )
  return (
    <div className={cn("mx-auto grid w-full min-w-0 grid-cols-1 gap-7", design ? "flex-1 content-start xl:min-h-0 xl:grid-cols-[minmax(0,1fr)_24rem] xl:grid-rows-[minmax(0,1fr)]" : "h-full max-w-3xl grid-rows-[minmax(0,1fr)]")}>
      {design ? (
        <DesignPreview key={active.id} preview={preview}
          memberLink={new URL(to.spine(where.org, projectId, "design", studioThread(where), {
            revision: preview.state === "Live" ? preview.sha : undefined,
          }), window.location.origin).href}
          onRefresh={workspace.refreshPreview}
          onRefreshChecks={workspace.refreshChecks}
          point={changedPreview ? undefined : mark?.point}
          onPoint={target && !busy && !draftFiles.retry ? (point) => draftFiles.update({ mark: { ...target, point } }) : undefined}
          registration={registration} />
      ) : null}
      <section aria-label={activeTitle} className="flex min-h-0 min-w-0 flex-col gap-4">
        {!design ? <ThreadHeader key={scope} where={where} workspace={workspace} draftFiles={draftFiles} runAction={runAction} /> : null}
        {context}
        <ChatBanners
          key={scope + "/" + (asleepDevice ?? "")}
          where={where}
          active={active}
          threadError={draftFiles.dismissed ? undefined : here.kept.threadError}
          goal={managed ? undefined : live?.goal}
          goalStopped={goalStopped}
          asleepDevice={asleepDevice}
          canBuild={canBuild && (!taskOnly || task !== undefined)}
          busy={busy}
          onDismissThreadError={() => draftFiles.update({ dismissed: true })}
          onContinueThread={() => void runAction("chat_continueThread", { thread: active.id }, "Continuing thread on your account")}
          onStopGoal={() => void runAction("swarm_stopGoal", { goal: live?.goal?.id }, goalStoppedMessage, () => setStoppedGoal(live?.goal?.id))}
          onHandOff={(confirmed) => void runAction("handoff_handOff", { thread: active.id, target: "Cloud" }, handoffMessage, confirmed)}
          onRebase={() => active.workerGoal !== undefined
            ? void runAction("swarm_rebase", { goal: active.workerGoal, thread: active.id }, "Task rebase queued")
            : void runAction("chat_rebase", { thread: active.id }, "Rebase started")}
        />

        {showLoadingSkeleton ? (
          <Card className="flex min-h-0 min-w-0 flex-1 flex-col gap-4 border-0 bg-transparent p-0 shadow-none">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-16 w-3/4 self-end" />
            <Skeleton className="h-24 w-5/6" />
          </Card>
        ) : (
          <div role="region" aria-label="Conversation history" className={cn(
            "flex min-h-0 flex-auto flex-col-reverse overflow-y-auto",
            design ? "max-xl:max-h-[60dvh] xl:overscroll-contain" : "overscroll-contain",
          )}>
            <div className="flex shrink-0 flex-col gap-5 px-1 py-2">
              <Conversation active={active} messages={messages} undo={undo}
                verified={Boolean(settled && !failure && canMerge && active.checksPassed && checks.result === "Passed")} />
              {active.applyingCheckpoint ? (
                <p role="status" className="text-sm text-muted-foreground">Applying edits from a paired computer. Stop leaves the original files on the computer.</p>
              ) : null}
              {managed && !progress && !failure ? <p role="status">{active.buildState?.currentStep || "Waiting for a worker update"}</p> : null}
              {workerGoal && workerGoal.phase !== "Draft" ? (
                <p role="status" data-story='spec/swarm/index.md, "Story: Give a goal and let it run"' className="text-sm text-muted-foreground">
                  {goalProgress(workerGoal)}
                </p>
              ) : null}
              {taskActions ? <div className="flex flex-wrap gap-2">{taskActions}{schedulingNotice}</div> : null}
              {workspace.setupProblem ? <Alert variant="warn">{workspace.setupProblem}</Alert> : null}
              {workspace.refreshThread ? <UnconfirmedChecks refresh={workspace.refreshThread} /> : null}
              {progress ? (
                <div className="flex items-start justify-between gap-2" aria-label="Build progress" role="status">
                  {workspace.preparing ? (
                    <span className="flex min-w-0 items-center gap-2 break-all"><StepIcon status="running" />{progress}</span>
                  ) : (
                    <Disclosure summary={<span className="flex items-center gap-2"><StepIcon status="running" />{progress}</span>}>
                      <StepList steps={buildSteps} />
                    </Disclosure>
                  )}
                  {working && canBuild && !managed && (active.agents ?? 0) > 0 ? (
                    <Button size="sm" variant="ghost" disabled={busy} onClick={() => void runAction("chat_stopAgent", { thread: active.id }, "Stopped")}>
                      <Icon name="stop" />Stop
                    </Button>
                  ) : null}
                </div>
              ) : active.stopped && !managed ? <p role="status" className="text-sm text-muted-foreground">Stopped</p> : null}
              {!progress && failure ? (
                <Alert variant="destructive">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>{failure}</span>
                    {canBuild && retry && active.need !== "Retry" && !active.buildState?.mergeError && !active.buildState?.developError
                      ? retry.kind === "instruction"
                        ? <span>Send a new instruction to continue.</span>
                        : <Button size="sm" disabled={busy} onClick={() => void retryBuild()}>{retry.kind === "checks" ? "Retry checks" : "Retry build"}</Button>
                      : null}
                  </div>
                </Alert>
              ) : null}
              {settled ? (
                <div className="flex flex-wrap items-center gap-2 empty:hidden">
                  {reviewingPlan || (active.buildState?.requirements && !context && (canMerge || release)) ? <Button asChild variant="outline" size="sm"><Link to={go("prd")}>{reviewingPlan ? "Open in Plan" : "Review plan"}</Link></Button> : null}
                  {release ? <Button asChild size="sm"><Link to={release}>Review release</Link></Button> : null}
                  {canMerge && !design ? <Button asChild size="sm"><Link to={go("design")}>Open design</Link></Button> : null}
                  {active.buildState?.sha || failure ? <Button asChild variant="ghost" size="sm"><Link to={go("build")}>Build status</Link></Button> : null}
                  {canBuild && (!managed || task?.which === "Stuck") ? (
                    <WaitingActions
                      active={active}
                      busy={busy}
                      onRetry={() => void retryBuild()}
                      onApprove={() => void runAction("chat_answer", { thread: active.id, answer: "Approved", message: "Approved" }, "Approved")}
                      onApprovePlan={(reviewed) => void approvePlanAndBuild(reviewed)}
                    />
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        )}
        {showComposer ? (
          <div className="flex shrink-0 flex-col gap-2 bg-background">
            {active.savedBuild?.checkpoint && resume ? <div className="text-sm">{resume}</div> : null}
            <GenerationStatus where={where} compact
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
              computer={!managed && !design && thread && active.state !== "unstarted" && ids.parse("OrgId", where.org) && ids.parse("ProjectId", projectId)
                ? <ThreadComputer key={scope} where={where} target={{ org: where.org, project: projectId, thread }} title={activeTitle}
                    automaticRelease={live?.autoMerge === true} checkpointBase={checkpointBase} canPair={projectActive && !active.merged && !active.setAside} />
                : null}
              threadState={active.state}
              draft={draftFiles.text}
              attachments={draftFiles.attachments}
              attachError={taskFiles ? "Remove draft files before sending text instructions to this worker." : draftFiles.attachError}
              busy={busy}
              saving={Boolean(active.applyingCheckpoint || active.buildState?.developing || active.merging)}
              updatingFiles={draftFiles.pending === "files"}
              sendLabel={taskOnly ? "Send changes" : draftFiles.retry ? "Retry send" : sendAction.label}
              onDraftChange={draftFiles.setDraft}
              onAddFiles={(files) => void draftFiles.addFiles(files)}
              onRemoveAttachment={(id) => void draftFiles.remove(id)}
              onClearAttachments={() => void draftFiles.remove()}
              onSend={() => void sendMessage()}
            />
          </div>
        ) : null}
      </section>
    </div>
  )
}
