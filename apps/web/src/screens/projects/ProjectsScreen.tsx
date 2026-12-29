// spec/projects/index.md, "Story: Start a project from a prompt"; spec/chat/index.md, "Story: Decide what waits on me"; spec/chat/index.md, "Story: Attach files to a prompt or message"; spec/billing/index.md, "Story: Never be surprised by a bill"
import {
  Alert,
  Badge,
  Button,
  Card,
  CardFooter,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  Disclosure,
  EmptyState,
  Input,
  Label,
  Textarea,
  useToast,
} from "@repo/ui"
import { Icon } from "../../Icon.tsx"
import { ModelPicker } from "../../ModelPicker.tsx"
import { ids, type OrgId, type SurplusTier } from "@vc/kit"
import { Schema } from "effect"
import { useRef, useState, useSyncExternalStore } from "react"
import { AttachmentChips, AttachmentPicker } from "../../AttachmentChips.tsx"
import { clearSubmittedDraft, draftOwner, hasPreviousHomeDraft } from "../../attachments.ts"
import { useProjectDraft } from "../public/useProjectDraft.tsx"
import { committedCents, type ProjectRow, type Stop, type Watch } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { waitingKey } from "../../lists.vibe"
import { navigate, trackVisit } from "../../location.ts"
import { agoText } from "../../money.ts"
import { createProjectAndThread, type CreateSource } from "../../projects.ts"
import { attempt } from "../../run.ts"
import { may, walletActive, walletWarning } from "../../shell/may.ts"
import { WalletReminder } from "../../shell/Drawers.tsx"
import { meterOf, refreshFrame, useFrame, valueOf, waitingOf } from "../../shell/watches.ts"
import { to, type Where } from "../../shell/where.ts"
import { launchTool, notifyInvalidation } from "../../transport.vibe"

const DeletedProject = Schema.Struct({
  id: Schema.String.check(Schema.makeFilter((id) => ids.parse("ProjectId", id) !== undefined)),
  name: Schema.NonEmptyString,
  daysLeft: Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(30)),
})

const DeletedProjectsFrame = Schema.Union([
  Schema.Struct({ deleted: Schema.Array(DeletedProject) }),
  Schema.Struct({ unavailable: Schema.Literal(true) }),
])

const restored = Schema.is(Schema.Struct({ phase: Schema.Literal("Active") }))

type DeletedProjects = Schema.Schema.Type<typeof DeletedProjectsFrame>

const deletedOf = (org: OrgId): Watch<DeletedProjects> => ({
  schema: DeletedProjectsFrame,
  list: { kind: "deleted", org },
})

type CardProject = Pick<ProjectRow, "id" | "name" | "settingUp"> & Partial<Pick<ProjectRow, "waiting" | "running">>

const statusOf = (project: CardProject, stopped?: boolean): { readonly variant: "danger" | "warning" | "info" | "success" | "neutral"; readonly label: string } => {
  if (stopped) return { variant: "danger", label: "Production stopped" }
  if (project.settingUp !== undefined) return { variant: "info", label: `Setting up · ${project.settingUp} of 4` }
  if (project.waiting === undefined || project.running === undefined || stopped === undefined) return { variant: "neutral", label: "Status unavailable" }
  if (project.waiting > 0) return { variant: "warning", label: `${project.waiting} waiting on you` }
  if (project.running > 0) return { variant: "info", label: `${project.running} running` }
  return { variant: "success", label: "Ready" }
}

export function ProjectGrid({ projects, stopped, org }: {
  readonly projects: readonly CardProject[]
  readonly stopped?: boolean
  readonly org?: OrgId
}) {
  const [query, setQuery] = useState("")
  const searchRef = useRef<HTMLInputElement>(null)
  const term = query.trim().toLowerCase()
  const sorted = projects.filter((project) => project.name.toLowerCase().includes(term)).sort((a, b) => Number(!!b.waiting) - Number(!!a.waiting) || (b.running ?? 0) - (a.running ?? 0))
  const grid = (
    <section aria-label="Project list" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {sorted.map((project) => {
        const status = statusOf(project, stopped)
        return (
          <Card key={project.id} className={org ? "relative gap-3 p-5 transition-colors focus-within:border-ring hover:border-input" : "gap-3 p-5"}>
            <CardTitle className="truncate">
              {org ? <Link to={to.chat(org, project.id)} className="text-foreground no-underline after:absolute after:inset-0 hover:underline">{project.name}</Link> : project.name}
            </CardTitle>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant={status.variant} dot>{status.label}</Badge>
              {org ? <Link to={to.settings(org, project.id)} aria-label={`Settings for ${project.name}`} className="relative py-1 text-xs text-muted-foreground hover:text-foreground">Settings</Link> : null}
            </div>
          </Card>
        )
      })}
    </section>
  )
  if (projects.length < 2 && !query) return grid
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Input
          ref={searchRef}
          type="search"
          aria-label="Find a project by name"
          placeholder="Find a project by name"
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-w-0 max-w-sm"
        />
        {query ? (
          <Button variant="ghost" aria-label="Clear project search" onClick={() => {
            setQuery("")
            searchRef.current?.focus()
          }}>Clear</Button>
        ) : null}
      </div>
      {sorted.length ? grid : <p role="status" className="text-sm text-muted-foreground">No projects match this name.</p>}
    </div>
  )
}

interface ProjectRecovery {
  readonly id: string
  readonly person: string
  readonly org: OrgId
  readonly source: CreateSource
  readonly name: string
  readonly repoUrl: string
  readonly prompt: string
  readonly tier: SurplusTier
  readonly message: string
  readonly project?: string
}

const recoveries = new WeakMap<Where["runtime"], readonly ProjectRecovery[]>()
const recoveryListeners = new Set<() => void>()
function subscribeRecoveries(listener: () => void) {
  recoveryListeners.add(listener)
  return () => { recoveryListeners.delete(listener) }
}

function updateRecoveries(runtime: Where["runtime"], change: (items: readonly ProjectRecovery[]) => readonly ProjectRecovery[]) {
  recoveries.set(runtime, change(recoveries.get(runtime) ?? []))
  for (const listener of recoveryListeners) listener()
}

function ProjectRecoveryAlerts({ where, dialogOpen, busy, onRetry }: {
  readonly where: Where
  readonly dialogOpen: boolean
  readonly busy: boolean
  readonly onRetry: (item: ProjectRecovery) => void
}) {
  const failures = useSyncExternalStore(subscribeRecoveries, () => recoveries.get(where.runtime))
  return failures?.filter((item) => item.org === where.org && item.person === where.viewer.id).map((item) => {
    const dismiss = () => updateRecoveries(where.runtime, (items) => items.filter((other) => other !== item))
    const review = () => {
      dismiss()
      if (item.project) {
        navigate(to.chat(where.org, item.project), { kept: { prompt: item.prompt, tier: item.tier, threadError: item.message } })
      } else {
        onRetry(item)
      }
    }
    return (
      <Alert key={item.id} variant="warn">
        <p className="break-words font-medium">{item.project ? `Created ${item.name}. Your first message didn’t send.` : item.name || item.repoUrl || "Project request"}</p>
        <p>{item.message}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={dialogOpen || busy} onClick={review}>{item.project ? "Open draft in Chat" : "Review and retry"}</Button>
          <Button size="sm" variant="ghost" disabled={dialogOpen} onClick={dismiss}>Dismiss</Button>
        </div>
      </Alert>
    )
  })
}

interface NewProjectDialogProps {
  readonly recovery?: ProjectRecovery
  readonly where: Where
  readonly pauseReason: string | undefined
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly source: CreateSource
}

function NewProjectDialog({ where, pauseReason, open, onOpenChange, source, recovery }: NewProjectDialogProps) {
  const { toast } = useToast()
  const dialogFormRef = useRef<HTMLFormElement>(null)
  const [name, setName] = useState(recovery?.name ?? "")
  const [prompt, setPrompt] = useState(recovery?.prompt ?? "")
  const [tier, setTier] = useState<SurplusTier>(recovery?.tier ?? "Normal")
  const [repoUrl, setRepoUrl] = useState(recovery?.repoUrl ?? "")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(recovery?.message)

  const submit = async () => {
    if (busy || pauseReason) return
    const cleanName = name.trim()
    if (!cleanName && !prompt.trim() && source !== "github") {
      setError("Give your project a name or prompt.")
      return
    }
    setBusy(true)
    setError(undefined)
    const stillHere = trackVisit()
    const request = source === "github" && !prompt.includes("\n") ? prompt.trim() : prompt
    const brief = request.trim() ? request : undefined
    const outcome = await createProjectAndThread(where.runtime, {
      person: where.viewer.id,
      org: where.org,
      source,
      name: cleanName,
      prompt: brief,
      tier,
      repoUrl: source === "github" ? repoUrl.trim() : undefined,
    })
    setBusy(false)
    if (!stillHere() || !dialogFormRef.current) {
      const message = outcome.ok ? outcome.threadError : outcome.message
      if (message && draftOwner() === where.viewer.id) {
        const failed = {
          id: ids.make("IdemKey"), person: where.viewer.id, org: where.org,
          source, name, repoUrl, prompt, tier, message,
          ...(outcome.ok ? { project: outcome.id, name: outcome.name } : {}),
        }
        updateRecoveries(where.runtime, (items) => [...items, failed])
      }
      return
    }
    if (!outcome.ok) {
      setError(outcome.message)
      return
    }
    onOpenChange(false)
    toast({ title: `Started ${outcome.name}`, variant: "success" })
    navigate(
      source === "github" && !brief ? to.spine(where.org, outcome.id, "build") : to.chat(where.org, outcome.id),
      outcome.threadStarted && brief
        ? { kept: { sentTurn: { text: brief, tier, attachments: [] } } }
        : brief || outcome.threadError
          ? { kept: { tier, ...(brief ? { prompt: brief } : {}), ...(outcome.threadError ? { threadError: outcome.threadError } : {}) } }
          : {},
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{source === "github" ? "Import from GitHub" : "Start with a name"}</DialogTitle>
        <form
          ref={dialogFormRef}
          data-story='spec/projects/index.md, "Story: Start a project from a prompt"'
          data-quint="create"
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          {pauseReason ? <Alert variant="warn">{pauseReason}</Alert> : error ? <Alert variant="destructive">{error}</Alert> : null}
          {source === "github" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project-repo">Public GitHub repository</Label>
              <Input id="project-repo" disabled={busy} required autoCapitalize="none" spellCheck={false} placeholder="owner/repository" value={repoUrl} onChange={(e) => { setRepoUrl(e.target.value); setError(undefined) }} />
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="project-name">Project name (optional)</Label>
            <Input id="project-name" disabled={busy} placeholder={source === "github" ? "Use repository name" : "Harbor Booking"} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="project-prompt">{source === "github" ? "What should change?" : "What do you want to build?"} (optional)</Label>
            <Textarea
              id="project-prompt"
              disabled={busy}
              placeholder={source === "github" ? "Add a waitlist when a session fills up" : "A marina berth booking app with deposits and daily reports"}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            {prompt.trim() ? <ModelPicker runtime={where.runtime} tier={tier} disabled={busy} onChange={setTier} /> : null}
          </div>
          {busy ? <p role="status" className="text-sm text-muted-foreground">You can close this window. Your request will continue.</p> : null}
          <CardFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">{busy ? "Close" : "Cancel"}</Button>
            </DialogClose>
            <Button type="submit" disabled={busy || !!pauseReason} loading={busy}>{source === "prompt" ? "Create project" : prompt.trim() ? "Import and plan" : "Import project"}</Button>
          </CardFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function ProjectInbox({ where, warning }: { readonly where: Where; readonly warning: Stop | undefined }) {
  const watch = waitingOf(where.org, where.viewer.id)
  const inbox = useFrame(where.runtime, watch)
  const retry = () => inbox.kind === "failed" ? refreshFrame(where.runtime, watch) : notifyInvalidation(`list:${where.org}:waiting`)
  const error = inbox.kind === "failed" && inbox.trouble !== "broken"
    ? <Alert variant="warn">You don’t have access to this inbox.</Alert>
    : inbox.kind === "failed" || (inbox.kind === "value" && "unavailable" in inbox.value)
      ? <Alert variant="warn">
          We couldn’t load your questions and approvals.{" "}
          <Button size="sm" variant="outline" onClick={retry}>Retry inbox</Button>
        </Alert>
      : null
  const projectNames = new Map((where.projects ?? []).map((p) => [p.id, p.name]))
  const orgWaits = inbox.kind === "value" && "waiting" in inbox.value
    ? inbox.value.waiting.filter((item) => item.project === undefined || projectNames.has(item.project)) : []
  if (!orgWaits.length && !warning) return error
  return (
    <section aria-labelledby="projects-waiting-heading" className="flex flex-col gap-3">
      <h2 id="projects-waiting-heading" className="text-base font-semibold tracking-tight">Waiting on you</h2>
      {error}
      <Card className="divide-y divide-border p-0">
        {warning ? <WalletReminder where={where} warning={warning} /> : null}
        {orgWaits.map((item) => {
          const destination = to.waiting(where.org, item)
          const project = item.project && projectNames.get(item.project)
          return (
            <div key={waitingKey(item)} className="relative flex items-center justify-between gap-2 px-4 py-3">
              <div className="flex min-w-0 flex-col gap-0.5">
                {destination ? (
                  <Link to={destination} aria-label={project ? `${item.title}, ${project}` : undefined} className="font-medium wrap-anywhere text-foreground after:absolute after:inset-0 hover:underline">
                    {item.title}
                  </Link>
                ) : (
                  <span className="truncate font-medium text-foreground">{item.title}</span>
                )}
                <span className="truncate text-xs text-muted-foreground">
                  {project ? `${project} · ` : ""}{agoText(item.minutesAgo)} ago
                </span>
              </div>
              {destination ? <Icon name="arrow" className="size-4 shrink-0 text-muted-foreground" /> : null}
            </div>
          )
        })}
      </Card>
    </section>
  )
}

export function ProjectsScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const role = where.orgFrame?.role
  const canBuild = may(role, "build")
  const canManage = may(role, "manage")
  const meter = valueOf(useFrame(where.runtime, may(role, "billing") ? meterOf(where.org) : undefined, "missing"))
  const trash = useFrame(where.runtime, canManage ? deletedOf(where.org) : undefined, "missing")
  const deleted = trash.kind === "value" && "deleted" in trash.value ? trash.value.deleted : []
  const [sending, setSending] = useState(false)
  const [modal, setModal] = useState<{ readonly open: boolean; readonly source: CreateSource; readonly recovery?: ProjectRecovery }>({ open: false, source: "prompt" })
  const [restoring, setRestoring] = useState<string>()

  const projects = where.projects ?? []
  const warning = walletWarning(role, meter)
  const stopped = meter?.stop?.stopped === true
  const capReached = meter !== undefined && meter.capCents > 0 && committedCents(meter) >= meter.capCents
  const pauseReason = meter && !walletActive(meter) ? "The wallet is inactive. Check Billing before starting a new project."
    : stopped ? "Production is stopped."
    : capReached ? "Paused at the spend cap. You can edit your draft and start it when builds resume."
    : meter?.buildsPaused ? "Builds are paused. Check Billing before starting a new project."
    : undefined
  const blocked = pauseReason !== undefined
  const draft = useProjectDraft(where.runtime, where.viewer.id, sending)
  const { prompt: quickPrompt, attachments: quickAttachments, tier: quickTier = "Normal", busy: quickBusy } = draft

  const startFromPrompt = async () => {
    if (blocked || quickBusy) return
    if (!quickPrompt.trim() && !quickAttachments.length) return draft.fieldRef.current?.focus()
    draft.setError(undefined)
    setSending(true)
    const stillHere = trackVisit()
    const carried = quickAttachments
    const outcome = await createProjectAndThread(where.runtime, {
      person: where.viewer.id,
      org: where.org,
      source: "prompt",
      prompt: quickPrompt,
      tier: quickTier,
      attachments: carried,
    })
    setSending(false)
    if (outcome.ok && outcome.threadStarted) clearSubmittedDraft({ person: where.viewer.id, prompt: quickPrompt, tier: quickTier, attachments: carried })
    if (!stillHere()) return
    if (!outcome.ok) {
      draft.setError(outcome.message)
      return
    }
    const sentTurn = outcome.threadStarted
      ? { text: quickPrompt, tier: quickTier, attachments: carried }
      : undefined
    if (outcome.threadStarted) {
      toast({ title: `Started ${outcome.name}`, variant: "success" })
    }
    navigate(
      to.chat(where.org, outcome.id),
      sentTurn
        ? { kept: { sentTurn } }
        : { kept: { tier: quickTier, prompt: quickPrompt, attachments: carried, ...(outcome.threadError ? { threadError: outcome.threadError } : {}) } },
    )
  }

  const restoreProject = async ({ id, name }: typeof DeletedProject.Type) => {
    if (!canManage || restoring) return
    setRestoring(id)
    const outcome = await attempt(where.runtime, launchTool(where.viewer.id, "projects_restore", { org: where.org, project: id }, ids.make("IdemKey")))
    setRestoring(undefined)
    if (outcome.kind !== "ok" || outcome.value.kind !== "done" || !restored(outcome.value.value)) {
      toast({ title: `Could not restore ${name}`, variant: "danger" })
      return
    }
    toast({ title: `Restored ${name}`, variant: "success" })
  }

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8">
      {blocked && !warning ? (
        <Alert variant="warn">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>{pauseReason}</span>
            {may(role, "billing") ? (
              <Button asChild size="sm" variant="outline">
                <Link to={to.orgPlace(where.org, "billing")}>Open billing</Link>
              </Button>
            ) : null}
          </div>
        </Alert>
      ) : null}

      {canBuild ? (
        <section aria-label="Start a project" className="flex max-w-2xl flex-col gap-2">
          {projects.length === 0 ? <h2 className="text-base font-semibold tracking-tight">Start your first project</h2> : null}
          <ProjectRecoveryAlerts
            where={where}
            dialogOpen={modal.open}
            busy={quickBusy}
            onRetry={(recovery) => setModal({ open: true, source: recovery.source, recovery })}
          />
          <form
            data-story='spec/projects/index.md, "Story: Start a project from a prompt"'
            data-quint="create"
            className="flex flex-wrap items-center gap-2 rounded-xl border border-input bg-card p-3 focus-within:border-ring data-[dragging=true]:bg-accent"
            data-dragging={draft.dragging}
            onDragOver={(event) => {
              event.preventDefault()
              if (!quickBusy) draft.setDragging(true)
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null)) draft.setDragging(false)
            }}
            onDrop={draft.handleDrop}
            onSubmit={(event) => {
              event.preventDefault()
              void startFromPrompt()
            }}
          >
            <Textarea
              ref={draft.fieldRef}
              aria-label="What do you want to build?"
              placeholder="What do you want to build?"
              value={quickPrompt}
              disabled={sending}
              onChange={(event) => draft.updatePrompt(event.target.value)}
              onPaste={draft.handlePaste}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault()
                  void startFromPrompt()
                }
              }}
              className="min-h-20 w-full border-0 bg-transparent px-1 shadow-none focus-visible:ring-0"
            />
            <AttachmentChips attachments={quickAttachments} disabled={quickBusy} onRemove={draft.removeAttachment} className="w-full" />
            {hasPreviousHomeDraft(where.viewer.id) ? (
              <div className="flex w-full flex-wrap items-center gap-2">
                <Button type="button" size="sm" variant="outline" disabled={quickBusy} onClick={() => draft.chooseDraft("restore")}>Restore saved draft</Button>
                <Button type="button" size="sm" variant="ghost" disabled={quickBusy} onClick={() => draft.chooseDraft("keep")}>Keep current</Button>
              </div>
            ) : null}
            {draft.error ? <Alert variant="warn" className="w-full">{draft.error}</Alert> : null}
            <AttachmentPicker disabled={quickBusy} size="md" onAddFiles={draft.onAddFiles} />
            <ModelPicker runtime={where.runtime} tier={quickTier} disabled={blocked || sending} side="bottom" onChange={draft.updateTier} />
            <Button className="ml-auto" type="submit" disabled={blocked || quickBusy} loading={sending}>Start</Button>
          </form>
          <div className="flex flex-wrap gap-4 pl-1 text-xs text-muted-foreground">
            <button
              type="button"
              disabled={blocked || quickBusy}
              className="cursor-pointer hover:text-foreground hover:underline disabled:opacity-50"
              onClick={() => setModal({ open: true, source: "prompt" })}
            >
              Start with a name
            </button>
            <button
              type="button"
              disabled={blocked || quickBusy}
              className="cursor-pointer hover:text-foreground hover:underline disabled:opacity-50"
              onClick={() => setModal({ open: true, source: "github" })}
            >
              Import from GitHub
            </button>
          </div>
        </section>
      ) : null}

      <ProjectInbox where={where} warning={warning} />

      {projects.length ? (
        <ProjectGrid key={where.org} projects={projects} stopped={stopped} org={where.org} />
      ) : canBuild ? null : (
        <EmptyState title="No projects yet. Owners, Admins and Developers start them.">
          {may(role, "billing") ? (
            <Button asChild variant="outline">
              <Link to={to.orgPlace(where.org, "billing")}>Go to Billing</Link>
            </Button>
          ) : null}
        </EmptyState>
      )}

      {canManage && trash.kind === "failed" && trash.trouble === "missing" ? <Alert variant="warn">You don’t have access to deleted projects.</Alert> : null}
      {canManage && ((trash.kind === "failed" && trash.trouble === "broken") || (trash.kind === "value" && "unavailable" in trash.value)) ? (
        <Alert variant="warn">
          Deleted projects are unavailable.{" "}
          <Button size="sm" variant="outline" onClick={() => trash.kind === "failed"
            ? refreshFrame(where.runtime, deletedOf(where.org))
            : notifyInvalidation(`list:${where.org}:deleted`)}>Retry deleted projects</Button>
        </Alert>
      ) : null}
      {canManage && deleted.length > 0 ? (
        <Disclosure key={meter?.stop?.deleted ? "restore" : "trash"} defaultOpen={meter?.stop?.deleted} summary={`Deleted (${deleted.length})`}>
          <p className="text-sm text-muted-foreground">Restoring a project can bring its site back online and resume monthly fees.</p>
          <Card className="divide-y divide-border p-0">
            {deleted.map((item) => (
              <div key={item.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="truncate font-medium">{item.name}</span>
                  <span className="text-xs text-muted-foreground">{item.daysLeft}d left</span>
                </div>
                <Button size="sm" variant="ghost" disabled={restoring !== undefined} onClick={() => void restoreProject(item)}>
                  {restoring === item.id ? "Restoring…" : "Restore"}
                </Button>
              </div>
            ))}
          </Card>
        </Disclosure>
      ) : null}

      <NewProjectDialog
        key={`${modal.open}-${modal.source}`}
        where={where}
        open={modal.open && canBuild}
        pauseReason={pauseReason}
        onOpenChange={(open) => setModal((prev) => ({ ...prev, open }))}
        source={modal.source}
        recovery={modal.recovery}
      />
    </div>
  )
}
