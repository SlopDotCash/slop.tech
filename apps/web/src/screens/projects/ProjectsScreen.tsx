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
import links from "../../../links.json" with { type: "json" }
import { ModelPicker } from "../../ModelPicker.tsx"
import { ids, type OrgId, type SurplusTier } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import { clearSubmittedDraft, saveHomeDraft } from "../../attachments.ts"
import { useHomeDraft, useHomeFiles } from "../public/useProjectDraft.tsx"
import { committedCents, type ProjectRow, type Watch } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { waitingKey } from "../../lists.vibe"
import { navigate, trackVisit } from "../../location.ts"
import { agoText } from "../../money.ts"
import { createProjectAndThread, type CreateSource } from "../../projects.ts"
import { attempt } from "../../run.ts"
import { may, walletActive } from "../../shell/may.ts"
import { meterOf, useFrame, valueOf, waitingOf } from "../../shell/watches.ts"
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
  const sorted = [...projects].sort((a, b) => Number(!!b.waiting) - Number(!!a.waiting) || (b.running ?? 0) - (a.running ?? 0))
  return (
    <section aria-label="Project list" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {sorted.map((project) => {
        const status = statusOf(project, stopped)
        return (
          <Card key={project.id} className={org ? "gap-3 p-5 transition-colors hover:border-input" : "gap-3 p-5"}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <CardTitle className="min-w-0 truncate">
                {org ? <Link to={to.chat(org, project.id)} className="text-foreground no-underline hover:underline">{project.name}</Link> : project.name}
              </CardTitle>
              <Badge variant={status.variant} dot>{status.label}</Badge>
            </div>
            {org ? <div className="mt-auto flex items-center justify-end pt-2 text-xs">
              <Link to={to.settings(org, project.id)} className="text-muted-foreground hover:text-foreground">Settings</Link>
            </div> : null}
          </Card>
        )
      })}
    </section>
  )
}

interface NewProjectDialogProps {
  readonly where: Where
  readonly pauseReason: string | undefined
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly source: CreateSource
}

function NewProjectDialog({ where, pauseReason, open, onOpenChange, source }: NewProjectDialogProps) {
  const { toast } = useToast()
  const [name, setName] = useState("")
  const [prompt, setPrompt] = useState("")
  const [tier, setTier] = useState<SurplusTier>("Normal")
  const [repoUrl, setRepoUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  const submit = async () => {
    if (busy || pauseReason) return
    const cleanName = name.trim()
    if (!cleanName && !prompt.trim() && source !== "github") {
      setError("Give your project a name or prompt.")
      return
    }
    setBusy(true)
    setError(undefined)
    const trimmedPrompt = prompt.trim()
    const outcome = await createProjectAndThread(where.runtime, {
      person: where.viewer.id,
      org: where.org,
      source,
      name: cleanName,
      prompt: trimmedPrompt || undefined,
      tier,
      repoUrl: source === "github" ? repoUrl.trim() : undefined,
    })
    setBusy(false)
    if (!outcome.ok) {
      setError(outcome.message)
      return
    }
    onOpenChange(false)
    toast({ title: `Started ${outcome.name}`, variant: "success" })
    navigate(
      source === "github" && !trimmedPrompt ? to.spine(where.org, outcome.id, "build") : to.chat(where.org, outcome.id),
      outcome.threadStarted && trimmedPrompt
        ? { kept: { sentTurn: { text: trimmedPrompt, tier, attachments: [] } } }
        : trimmedPrompt || outcome.threadError
          ? { kept: { tier, ...(trimmedPrompt ? { prompt: trimmedPrompt } : {}), ...(outcome.threadError ? { threadError: outcome.threadError } : {}) } }
          : {},
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>{source === "github" ? "Import from GitHub" : "New project"}</DialogTitle>
        <form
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
              <Input id="project-repo" required autoCapitalize="none" spellCheck={false} placeholder="owner/repository" value={repoUrl} onChange={(e) => { setRepoUrl(e.target.value); setError(undefined) }} />
              <p className="text-sm text-muted-foreground">
                Want outside help with it?{" "}
                <a href={links.counted.list} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-foreground">List it on Slop Cash</a>, free.
              </p>
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="project-name">Project name{source === "github" ? " (optional)" : ""}</Label>
            <Input id="project-name" placeholder={source === "github" ? "Use repository name" : "Harbor Booking"} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="project-prompt">{source === "github" ? "What should change?" : "What do you want to build?"} (optional)</Label>
            <Textarea
              id="project-prompt"
              placeholder={source === "github" ? "Add a waitlist when a session fills up" : "A marina berth booking app with deposits and daily reports"}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
            />
            {source === "prompt" || prompt.trim() ? <ModelPicker runtime={where.runtime} tier={tier} disabled={busy} onChange={setTier} /> : null}
          </div>
          <CardFooter>
            <DialogClose asChild>
              <Button type="button" variant="ghost">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={busy || !!pauseReason} loading={busy}>{source === "prompt" ? "Create project" : prompt.trim() ? "Import and plan" : "Import project"}</Button>
          </CardFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export function ProjectsScreen({ where }: { readonly where: Where }) {
  const { toast } = useToast()
  const role = where.orgFrame?.role
  const canBuild = may(role, "build")
  const canManage = may(role, "manage")
  const meter = valueOf(useFrame(where.runtime, may(role, "billing") ? meterOf(where.org) : undefined, "missing"))
  const waiting = valueOf(useFrame(where.runtime, waitingOf(where.org, where.viewer.id)))?.waiting ?? []
  const trash = useFrame(where.runtime, canManage ? deletedOf(where.org) : undefined, "missing")
  const deleted = trash.kind === "value" && "deleted" in trash.value ? trash.value.deleted : []
  const { prompt: quickPrompt, attachments: quickAttachments, tier: quickTier = "Normal" } = useHomeDraft(where.viewer.id)
  const [sending, setSending] = useState(false)
  const files = useHomeFiles(where.viewer.id)
  const quickBusy = files.reading || sending
  const [modal, setModal] = useState<{ readonly open: boolean; readonly source: CreateSource }>({ open: false, source: "prompt" })
  const [restoring, setRestoring] = useState<string>()

  const projects = where.projects ?? []
  const stopped = meter?.stop?.stopped === true
  const capReached = meter !== undefined && meter.capCents > 0 && committedCents(meter) >= meter.capCents
  const pauseReason = meter && !walletActive(meter) ? "The wallet is inactive. Check Billing before starting a new project."
    : stopped ? "Production is stopped."
    : capReached ? "Paused at the spend cap. New projects start when builds resume."
    : meter?.buildsPaused ? "Builds are paused. Check Billing before starting a new project."
    : undefined
  const blocked = pauseReason !== undefined
  const projectNames = new Map(projects.map((p) => [p.id, p.name]))
  const orgWaits = waiting.filter((item) => item.project === undefined || projectNames.has(item.project))

  const startFromPrompt = async () => {
    const trimmed = quickPrompt.trim()
    if ((!trimmed && quickAttachments.length === 0) || blocked || quickBusy) return
    setSending(true)
    const stillHere = trackVisit()
    const carried = quickAttachments
    const outcome = await createProjectAndThread(where.runtime, {
      person: where.viewer.id,
      org: where.org,
      source: "prompt",
      prompt: trimmed,
      tier: quickTier,
      attachments: carried,
    })
    setSending(false)
    if (outcome.ok && outcome.threadStarted) clearSubmittedDraft({ person: where.viewer.id, prompt: trimmed, tier: quickTier, attachments: carried })
    if (!stillHere()) return
    if (!outcome.ok) {
      toast({ title: outcome.message, variant: "danger" })
      return
    }
    const sentTurn = outcome.threadStarted && (trimmed || carried.length > 0)
      ? { text: trimmed, tier: quickTier, attachments: carried }
      : undefined
    if (outcome.threadStarted) {
      toast({ title: `Started ${outcome.name}`, variant: "success" })
    }
    navigate(
      to.chat(where.org, outcome.id),
      sentTurn
        ? { kept: { sentTurn } }
        : trimmed || carried.length > 0 || outcome.threadError
          ? { kept: { tier: quickTier, ...(trimmed ? { prompt: trimmed } : {}), ...(carried.length > 0 ? { attachments: carried } : {}), ...(outcome.threadError ? { threadError: outcome.threadError } : {}) } }
          : {},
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
      {blocked ? (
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
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void startFromPrompt()
            }}
          >
            <Input
              aria-label="What do you want to build?"
              placeholder="What do you want to build?"
              value={quickPrompt}
              disabled={blocked || sending}
              onChange={(e) => {
                saveHomeDraft({ person: where.viewer.id, prompt: e.target.value, tier: quickTier, attachments: quickAttachments })
              }}
              className="min-w-44 flex-1"
            />
            <ModelPicker runtime={where.runtime} tier={quickTier} disabled={blocked || sending} side="bottom" onChange={(tier) => {
              saveHomeDraft({ person: where.viewer.id, prompt: quickPrompt, tier, attachments: quickAttachments })
            }} />
            <Button type="submit" disabled={blocked || quickBusy} loading={quickBusy}>Start</Button>
            <Button
              variant="outline"
              disabled={blocked}
              onClick={() => setModal({ open: true, source: "prompt" })}
            >
              New project
            </Button>
          </form>
          {files.error ? <Alert variant="warn">{files.error} <Link className="underline" to="/">Edit draft</Link></Alert> : null}
          <AttachmentChips
            attachments={quickAttachments}
            onRemove={(id) => {
              const next = quickAttachments.filter((item) => item.id !== id)
              saveHomeDraft({ person: where.viewer.id, prompt: quickPrompt, tier: quickTier, attachments: next })
            }}
          />
          <div className="flex flex-wrap gap-4 pl-1 text-xs text-muted-foreground">
            <button
              type="button"
              disabled={blocked}
              className="cursor-pointer hover:text-foreground hover:underline disabled:opacity-50"
              onClick={() => setModal({ open: true, source: "github" })}
            >
              Import from GitHub
            </button>
          </div>
        </section>
      ) : null}

      {orgWaits.length > 0 ? (
        <section aria-labelledby="projects-waiting-heading" className="flex flex-col gap-3">
          <h2 id="projects-waiting-heading" className="text-base font-semibold tracking-tight">Waiting on you</h2>
          <Card className="divide-y divide-border p-0">
            {orgWaits.map((item) => {
              const destination = to.waiting(where.org, item)
              return (
                <div key={waitingKey(item)} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="flex min-w-0 flex-col gap-0.5">
                    {destination ? (
                      <Link to={destination} className="truncate font-medium text-foreground">
                        {item.title}
                      </Link>
                    ) : (
                      <span className="truncate font-medium text-foreground">{item.title}</span>
                    )}
                    <span className="text-xs text-muted-foreground">
                      {item.release ? `${projectNames.get(item.release.project)} · ` : ""}{agoText(item.minutesAgo)} ago
                    </span>
                  </div>
                  {destination ? (
                    <Button asChild size="sm" variant="outline">
                      <Link to={destination}>Review</Link>
                    </Button>
                  ) : null}
                </div>
              )
            })}
          </Card>
        </section>
      ) : null}

      {projects.length === 0 ? (
        <EmptyState title={canBuild ? "No projects yet" : "No projects yet. Owners, Admins and Developers start them."}>
          {canBuild ? (
            <Button disabled={blocked} onClick={() => setModal({ open: true, source: "prompt" })}>
              Start your first project
            </Button>
          ) : may(role, "billing") ? (
            <Button asChild variant="outline">
              <Link to={to.orgPlace(where.org, "billing")}>Go to Billing</Link>
            </Button>
          ) : null}
        </EmptyState>
      ) : (
        <ProjectGrid projects={projects} stopped={stopped} org={where.org} />
      )}

      {canManage && trash.kind === "failed" ? <Alert variant="warn">Deleted projects are unavailable. Reload to try again.</Alert> : null}
      {canManage && trash.kind === "value" && "unavailable" in trash.value ? (
        <Alert variant="warn">
          Deleted projects are unavailable.{" "}
          <Button size="sm" variant="outline" onClick={() => notifyInvalidation(`list:${where.org}:deleted`)}>Retry</Button>
        </Alert>
      ) : null}
      {canManage && deleted.length > 0 ? (
        <Disclosure summary={`Deleted (${deleted.length})`}>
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
      />
    </div>
  )
}
