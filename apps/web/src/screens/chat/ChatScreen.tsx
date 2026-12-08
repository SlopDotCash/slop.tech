// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/checks/index.md, "Story: Check every change"; spec/swarm/index.md, "Story: Give a goal and let it run"; spec/handoff/index.md, "Story: Start on my computer, continue in the browser"
import {
  Alert,
  Badge,
  Button,
  Card,
  cn,
  CodeBlock,
  CopyButton,
  DiffView,
  Disclosure,
  EmptyState,
  Input,
  Label,
  Progress,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  useToast,
} from "@repo/ui"
import { ids, type InstanceKey, type OrgId, type ProjectId, type ThreadId } from "@vc/kit"
import { Schema } from "effect"
import { type ChangeEvent, type ClipboardEvent, type DragEvent, useRef, useState } from "react"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import {
  ALLOWED_ATTACHMENT_ACCEPT,
  clearHomeDraft,
  type PromptAttachment,
  readBrowserFiles,
  toAttachmentInput,
} from "../../attachments.ts"
import type { Watch } from "../../frames.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { useHere } from "../../location.ts"
import { replyFailureMessage, rootThreadId } from "../../projects.ts"
import { attempt } from "../../run.ts"
import { may } from "../../shell/may.ts"
import { useFrame, valueOf } from "../../shell/watches.ts"
import { to, type Where } from "../../shell/where.ts"
import { callTool } from "../../transport.vibe"

const ThreadState = Schema.Literals(["working", "waiting", "review", "done"])

const AttachmentSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  mimeType: Schema.String,
  kind: Schema.Literals(["Image", "Html", "Pdf", "Markdown", "Text"]),
  bytes: Schema.Number,
  content: Schema.optional(Schema.String),
  encoding: Schema.optional(Schema.Literals(["utf8", "base64"])),
})

const CheckStageSchema = Schema.Struct({
  name: Schema.String,
  state: Schema.Literals(["ok", "run", "fail", "wait", "off"]),
  secs: Schema.optional(Schema.Number),
})

const MessageSchema = Schema.Struct({
  id: Schema.String,
  from: Schema.Literals(["user", "agent", "system"]),
  text: Schema.String,
  mode: Schema.optional(Schema.Literals(["plan", "build"])),
  attachments: Schema.optional(Schema.Array(AttachmentSchema)),
})

const TurnSchema = Schema.Struct({
  seq: Schema.Number,
  action: Schema.Literals(["startThread", "steer", "answer", "addToGoal"]),
  mode: Schema.Literals(["Plan", "Build", "plan", "build"]),
  text: Schema.optional(Schema.String),
  attachments: Schema.Array(AttachmentSchema),
})

const ThreadSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  state: ThreadState,
  harness: Schema.optional(Schema.String),
  where: Schema.optional(Schema.String),
  conflict: Schema.optional(Schema.Boolean),
  asleepDevice: Schema.optional(Schema.String),
  previewUrl: Schema.optional(Schema.String),
  diffFilename: Schema.optional(Schema.String),
  diff: Schema.optional(Schema.String),
  checkLog: Schema.optional(Schema.String),
  stages: Schema.optional(Schema.Array(CheckStageSchema)),
  messages: Schema.optional(Schema.Array(MessageSchema)),
  turns: Schema.optional(Schema.Array(TurnSchema)),
  draftAttachments: Schema.optional(Schema.Array(AttachmentSchema)),
  unstarted: Schema.optional(Schema.Boolean),
})

const SwarmGoalSchema = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  done: Schema.Number,
  total: Schema.Number,
  running: Schema.Boolean,
})

const ChatFrameSchema = Schema.Struct({
  autoMerge: Schema.optional(Schema.Boolean),
  goal: Schema.optional(SwarmGoalSchema),
  threads: Schema.Array(ThreadSchema),
})

type Thread = Schema.Schema.Type<typeof ThreadSchema>
type ChatMessage = Schema.Schema.Type<typeof MessageSchema>
type ChatFrame = Schema.Schema.Type<typeof ChatFrameSchema>
type SendTool = "chat_answer" | "chat_addToGoal" | "chat_startThread" | "chat_steer"

const chatOf = (org: OrgId, project: ProjectId, thread: ThreadId): Watch<ChatFrame> => ({
  schema: ChatFrameSchema,
  cell: { kind: "thread", org, project, thread },
  area: "chat",
  key: (ids.parse("ThreadId", thread) ? thread : "") as InstanceKey,
})

const stageBadgeVariant = (state: "ok" | "run" | "fail" | "wait" | "off") => {
  switch (state) {
    case "ok": return "success" as const
    case "run": return "info" as const
    case "fail": return "danger" as const
    case "wait": return "warning" as const
    case "off": return "neutral" as const
  }
}

const threadBadgeVariant = (state: Thread["state"]) => {
  switch (state) {
    case "working": return "info" as const
    case "waiting": return "warning" as const
    case "review": return "success" as const
    case "done": return "neutral" as const
  }
}

const messagesFromThread = (thread: Thread): ReadonlyArray<ChatMessage> => {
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

const sendActionFor = (active: Thread, mode: "plan" | "build", goalActive: boolean): { readonly tool: SendTool; readonly label: string } => {
  if (active.state === "waiting") return { tool: "chat_answer", label: "Send answer" }
  const isUnstarted = active.id === "root" || active.unstarted === true
  if (isUnstarted && mode === "build" && goalActive) return { tool: "chat_addToGoal", label: "Add to goal" }
  if (isUnstarted) return { tool: "chat_startThread", label: mode === "plan" ? "Send plan" : "Send" }
  return { tool: "chat_steer", label: mode === "plan" ? "Send plan" : "Send" }
}

const buildSendInput = (
  tool: SendTool,
  org: OrgId,
  project: ProjectId,
  thread: string,
  mode: "plan" | "build",
  text: string,
  attachments: ReadonlyArray<PromptAttachment>,
): Record<string, unknown> => {
  const attachmentPayload = attachments.map(toAttachmentInput)
  const base: Record<string, unknown> = {
    org,
    project,
    thread,
    ...(attachmentPayload.length > 0 ? { attachments: attachmentPayload } : {}),
  }
  if (tool === "chat_answer") return text ? { ...base, answer: text, message: text } : base
  if (tool === "chat_addToGoal") return text ? { ...base, note: text, message: text } : base
  if (tool === "chat_startThread") return text ? { ...base, mode, prompt: text, message: text } : { ...base, mode }
  return text ? { ...base, mode, note: text, message: text } : { ...base, mode }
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
      <span className="px-2 text-xs font-medium text-muted-foreground">{label}</span>
      {items.map((thread) => (
        <Link
          key={thread.id}
          to={to.chat(org, projectId, thread.id)}
          aria-current={thread.id === activeId ? "page" : undefined}
          className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm text-foreground no-underline hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-medium"
        >
          <span className="min-w-0 flex-1 truncate">{thread.title}</span>
          <Badge variant={threadBadgeVariant(thread.state)} dot>{thread.state}</Badge>
        </Link>
      ))}
    </div>
  )
}

function InspectionPanel({ thread, defaultTab }: { readonly thread: Thread; readonly defaultTab: string }) {
  const stages = thread.stages ?? []
  return (
    <Card className="flex flex-col gap-4 p-4">
      <Tabs defaultValue={defaultTab} variant="segmented">
        <TabsList aria-label="Inspect thread">
          <TabsTrigger value="changes">Changes</TabsTrigger>
          <TabsTrigger value="checks">Checks</TabsTrigger>
          <TabsTrigger value="preview">Preview</TabsTrigger>
        </TabsList>

        <TabsContent value="changes" className="pt-2">
          {thread.diff ? (
            <DiffView filename={thread.diffFilename ?? "changes.diff"} diff={thread.diff} showLineNumbers />
          ) : (
            <EmptyState title="No file changes yet" />
          )}
        </TabsContent>

        <TabsContent value="checks" className="flex flex-col gap-3 pt-2">
          {stages.length === 0 ? (
            <EmptyState title="No checks have run on this thread yet" />
          ) : (
            <div className="flex flex-col gap-2">
              {stages.map((stage) => (
                <div key={stage.name} className="flex items-center justify-between rounded-md border border-border px-3 py-2 text-sm">
                  <span className="font-medium">{stage.name}</span>
                  <div className="flex items-center gap-2">
                    {stage.secs !== undefined ? <span className="text-xs text-muted-foreground tabular-nums">{stage.secs}s</span> : null}
                    <Badge variant={stageBadgeVariant(stage.state)} dot>{stage.state}</Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
          {thread.checkLog ? <CodeBlock code={thread.checkLog} language="log" showLineNumbers /> : null}
        </TabsContent>

        <TabsContent value="preview" className="flex flex-col gap-3 pt-2">
          {thread.previewUrl ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted px-3 py-2">
                <a href={`https://${thread.previewUrl}`} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-xs">
                  {thread.previewUrl}
                </a>
                <CopyButton value={`https://${thread.previewUrl}`} label="Copy preview URL" />
              </div>
              <Button asChild size="sm" variant="outline" className="w-fit">
                <a href={`https://${thread.previewUrl}`} target="_blank" rel="noopener noreferrer">Open preview</a>
              </Button>
            </div>
          ) : (
            <EmptyState title="Preview appears after checks pass" />
          )}
        </TabsContent>
      </Tabs>
    </Card>
  )
}

interface ChatMessagesCardProps {
  readonly active: Thread
  readonly messages: ReadonlyArray<ChatMessage>
  readonly autoMerge: boolean
  readonly canBuild: boolean
  readonly busy: boolean
  readonly readyCount: number
  readonly showConflict: boolean
  readonly onToggleAutoMerge: (checked: boolean) => void
  readonly onMergeReady: () => void
  readonly onMergeThread: () => void
}

function ChatMessagesCard({
  active,
  messages,
  autoMerge,
  canBuild,
  busy,
  readyCount,
  showConflict,
  onToggleAutoMerge,
  onMergeReady,
  onMergeThread,
}: ChatMessagesCardProps) {
  return (
    <Card className="flex min-h-72 flex-1 flex-col gap-3 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-base font-semibold">{active.title}</h2>
          <Badge variant={threadBadgeVariant(active.state)} dot>{active.state}</Badge>
        </div>
        {active.harness ? <span className="text-xs text-muted-foreground">{active.harness}{active.where ? ` · ${active.where}` : ""}</span> : null}
      </div>

      <div className="flex flex-1 flex-col gap-3">
        {messages.length === 0 ? (
          <EmptyState title="Describe what to build or plan next" />
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={msg.from === "user" ? "ml-auto max-w-[85%] rounded-lg bg-accent px-3.5 py-2.5 text-sm text-accent-foreground" : "max-w-[90%] rounded-lg bg-muted px-3.5 py-2.5 text-sm text-foreground"}
            >
              {msg.mode ? <span className="mb-1 block text-xs text-muted-foreground">{msg.mode === "plan" ? "Plan" : "Build"}</span> : null}
              {msg.text ? <p className="whitespace-pre-wrap">{msg.text}</p> : null}
              {msg.attachments && msg.attachments.length > 0 ? (
                <AttachmentChips
                  attachments={msg.attachments}
                  variant="sent"
                  className={msg.text ? "mt-2" : undefined}
                />
              ) : null}
            </div>
          ))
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
            {active.state === "review" && !showConflict ? (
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
}

function ChatComposer({
  mode,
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
      <Tabs value={mode} variant="segmented" onValueChange={(v) => onModeChange(v as "plan" | "build")}>
        <TabsList aria-label="Composer mode">
          <TabsTrigger value="plan">Plan</TabsTrigger>
          <TabsTrigger value="build">Build</TabsTrigger>
        </TabsList>
      </Tabs>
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
          placeholder={mode === "plan" ? "Ask the coordinator to plan changes before editing…" : "Tell the coordinator what to build…"}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onPaste={handlePaste}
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
          </div>
          <Button
            type="submit"
            disabled={busy || (draft.trim().length === 0 && attachments.length === 0)}
            loading={busy}
          >
            {sendLabel}
          </Button>
        </div>
      </form>
    </Card>
  )
}

export function ChatScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const here = useHere()
  const project = where.project
  const projectId = (project?.id ?? where.route.params.project ?? "") as ProjectId
  const canBuild = may(where.orgFrame?.role, "build")
  const threadId = (where.route.params.thread ?? (ids.parse("ProjectId", projectId) ? rootThreadId(projectId) : "main")) as ThreadId
  const defaultThreadId = ids.parse("ThreadId", threadId) ? threadId : "root"
  const live = valueOf(useFrame(where.runtime, projectId ? chatOf(where.org, projectId, threadId) : undefined, "missing"))

  const [mode, setMode] = useState<"plan" | "build">("build")
  const [draft, setDraft] = useState(() => here.kept.prompt ?? "")
  const [draftAttachmentsByThread, setDraftAttachmentsByThread] = useState<Readonly<Record<string, ReadonlyArray<PromptAttachment>>>>(() =>
    here.kept.attachments && here.kept.attachments.length > 0 ? { [where.route.params.thread ?? defaultThreadId]: here.kept.attachments } : {},
  )
  const [stagedThreads, setStagedThreads] = useState<Readonly<Record<string, boolean>>>({})
  const [attachError, setAttachError] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState(false)
  const [localMessages, setLocalMessages] = useState<Readonly<Record<string, ReadonlyArray<ChatMessage>>>>({})
  const [autoMergeOverride, setAutoMergeOverride] = useState<boolean | undefined>(undefined)
  const [goalStopped, setGoalStopped] = useState(false)
  const [rebasedIds, setRebasedIds] = useState<ReadonlyArray<string>>([])
  const [handedOffIds, setHandedOffIds] = useState<ReadonlyArray<string>>([])

  const fallbackThread: Thread = { id: defaultThreadId, title: project?.name ?? "Coordinator", state: "working", unstarted: true, messages: [] }
  const threads = live && live.threads.length > 0 ? live.threads : [fallbackThread]
  const active = threads.find((t) => t.id === where.route.params.thread) ?? threads[0] ?? fallbackThread
  const autoMerge = autoMergeOverride ?? live?.autoMerge ?? false
  const readyThreads = threads.filter((t) => t.state === "review" && !t.conflict)
  const workingThreads = threads.filter((t) => t.state === "working")
  const waitingThreads = threads.filter((t) => t.state === "waiting")
  const reviewThreads = threads.filter((t) => t.state === "review")
  const doneThreads = threads.filter((t) => t.state === "done")

  const baseMessages = messagesFromThread(active)
  const keptSentMessage: ReadonlyArray<ChatMessage> =
    here.kept.sentTurn && baseMessages.length === 0
      ? [{ id: "kept-initial", from: "user", text: here.kept.sentTurn.text, mode: "build", attachments: here.kept.sentTurn.attachments }]
      : []
  const messages: ReadonlyArray<ChatMessage> = [...keptSentMessage, ...baseMessages, ...(localMessages[active.id] ?? [])]
  const activeDraftAttachments: ReadonlyArray<PromptAttachment> = draftAttachmentsByThread[active.id] ?? active.draftAttachments ?? []
  const showConflict = active.conflict === true && !rebasedIds.includes(active.id)
  const showHandoff = active.asleepDevice !== undefined && !handedOffIds.includes(active.id)
  const defaultPanel = where.route.query.get("panel") === "checks" ? "checks" : where.route.query.get("panel") === "preview" ? "preview" : "changes"
  const goalActive = live?.goal?.running === true && !goalStopped
  const sendAction = sendActionFor(active, mode, goalActive)

  const addFiles = async (files: ReadonlyArray<File>) => {
    if (files.length === 0 || !canBuild || active.state === "done") return
    const result = await readBrowserFiles(files, activeDraftAttachments)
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
          setDraftAttachmentsByThread((prev) => ({ ...prev, [active.id]: [...activeDraftAttachments, ...staged] }))
          setStagedThreads((prev) => ({ ...prev, [active.id]: true }))
        }
        return
      }
      staged.push(att)
    }
    setBusy(false)
    setAttachError(undefined)
    setDraftAttachmentsByThread((prev) => ({ ...prev, [active.id]: [...activeDraftAttachments, ...staged] }))
    setStagedThreads((prev) => ({ ...prev, [active.id]: true }))
  }

  const clearAllAttachments = async () => {
    if (activeDraftAttachments.length === 0) return
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool("chat_clearAttachments", { org: where.org, project: projectId, thread: active.id }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind === "refused") {
      toast({ title: "Could not clear attachments", variant: "danger" })
      return
    }
    setDraftAttachmentsByThread((prev) => ({ ...prev, [active.id]: [] }))
    setStagedThreads((prev) => ({ ...prev, [active.id]: false }))
    setAttachError(undefined)
  }

  const removeAttachment = async (id: string) => {
    const remaining = activeDraftAttachments.filter((item) => item.id !== id)
    if (remaining.length === activeDraftAttachments.length) return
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
    setDraftAttachmentsByThread((prev) => ({ ...prev, [active.id]: remaining }))
    setStagedThreads((prev) => ({ ...prev, [active.id]: remaining.length > 0 }))
    setAttachError(undefined)
  }

  const sendMessage = async () => {
    const text = draft.trim()
    const attachmentsToSend = activeDraftAttachments
    if ((!text && attachmentsToSend.length === 0) || !canBuild) return
    setBusy(true)
    if (attachmentsToSend.length > 0 && stagedThreads[active.id]) {
      await attempt(where.runtime, callTool("chat_clearAttachments", { org: where.org, project: projectId, thread: active.id }))
    }
    const input = buildSendInput(sendAction.tool, where.org, projectId, active.id, mode, text, attachmentsToSend)
    const outcome = await attempt(where.runtime, callTool(sendAction.tool, input))
    setBusy(false)
    const sendFailure = replyFailureMessage(outcome, "Could not send message")
    if (sendFailure !== undefined) {
      toast({ title: sendFailure, variant: "danger" })
      return
    }
    const nextMsg: ChatMessage = {
      id: `local-${messages.length + 1}`,
      from: "user",
      text,
      mode,
      ...(attachmentsToSend.length > 0 ? { attachments: attachmentsToSend } : {}),
    }
    setLocalMessages((prev) => ({ ...prev, [active.id]: [...(prev[active.id] ?? []), nextMsg] }))
    setDraft("")
    setDraftAttachmentsByThread((prev) => ({ ...prev, [active.id]: [] }))
    setStagedThreads((prev) => ({ ...prev, [active.id]: false }))
    setAttachError(undefined)
    clearHomeDraft()
  }

  const runAction = async (tool: string, input: Record<string, unknown>, successMessage: string, after?: () => void) => {
    setBusy(true)
    const outcome = await attempt(where.runtime, callTool(tool, { org: where.org, project: projectId, ...input }))
    setBusy(false)
    if (outcome.kind === "failed" || outcome.value.kind === "refused") {
      toast({ title: "Action could not be completed", variant: "danger" })
      return
    }
    after?.()
    toast({ title: successMessage, variant: "success" })
  }

  return (
    <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)_24rem]">
      <aside aria-label="Threads" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-3">
        <ThreadGroup label="Working" items={workingThreads} activeId={active.id} org={where.org} projectId={projectId} />
        <ThreadGroup label="Waiting on you" items={waitingThreads} activeId={active.id} org={where.org} projectId={projectId} />
        <ThreadGroup label="Ready for review" items={reviewThreads} activeId={active.id} org={where.org} projectId={projectId} />
        {doneThreads.length > 0 ? (
          <Disclosure summary={`Done (${doneThreads.length})`}>
            <ThreadGroup label="" items={doneThreads} activeId={active.id} org={where.org} projectId={projectId} />
          </Disclosure>
        ) : null}
      </aside>

      <section aria-label={active.title} className="flex min-w-0 flex-col gap-4">
        {live?.goal ? (
          <Card className="gap-3 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <strong className="text-sm">{live.goal.title}</strong>
                <Badge variant={goalStopped || !live.goal.running ? "neutral" : "info"} dot>
                  {goalStopped || !live.goal.running ? "Stopped" : `${live.goal.done} of ${live.goal.total}`}
                </Badge>
              </div>
              {canBuild && live.goal.running && !goalStopped ? (
                <Button
                  size="sm"
                  variant="destructive"
                  disabled={busy}
                  onClick={() => void runAction("swarm_stopGoal", { goal: live.goal?.id }, "Swarm goal stopped", () => setGoalStopped(true))}
                >
                  Stop goal
                </Button>
              ) : null}
            </div>
            <Progress value={live.goal.done} max={Math.max(1, live.goal.total)} aria-label="Swarm goal progress" />
          </Card>
        ) : null}

        {showHandoff ? (
          <Alert variant="info">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>{active.asleepDevice} went to sleep while working on this thread.</span>
              {canBuild ? (
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void runAction("handoff_handOff", { thread: active.id }, "Continuing in the cloud", () => setHandedOffIds((prev) => [...prev, active.id]))}
                >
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
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void runAction("chat_rebase", { thread: active.id }, "Rebase started", () => setRebasedIds((prev) => [...prev, active.id]))}
                >
                  Rebase
                </Button>
              ) : null}
            </div>
          </Alert>
        ) : null}

        <ChatMessagesCard
          active={active}
          messages={messages}
          autoMerge={autoMerge}
          canBuild={canBuild}
          busy={busy}
          readyCount={readyThreads.length}
          showConflict={showConflict}
          onToggleAutoMerge={(checked) => void runAction("chat_setAutoMerge", { enabled: checked }, checked ? "Auto-merge enabled" : "Auto-merge disabled", () => setAutoMergeOverride(checked))}
          onMergeReady={() => void runAction("chat_mergeReady", {}, `Merged ${readyThreads.length} ready threads`)}
          onMergeThread={() => void runAction("chat_mergeThread", { thread: active.id }, `Merged ${active.title}`)}
        />

        {canBuild ? (
          <ChatComposer
            mode={mode}
            draft={draft}
            attachments={activeDraftAttachments}
            attachError={attachError}
            busy={busy}
            disabledAttach={active.state === "done"}
            sendLabel={sendAction.label}
            onModeChange={setMode}
            onDraftChange={setDraft}
            onAddFiles={(files) => void addFiles(files)}
            onRemoveAttachment={(id) => void removeAttachment(id)}
            onClearAttachments={() => void clearAllAttachments()}
            onSend={() => void sendMessage()}
          />
        ) : null}
      </section>

      <InspectionPanel key={active.id} thread={active} defaultTab={defaultPanel} />
    </div>
  )
}
