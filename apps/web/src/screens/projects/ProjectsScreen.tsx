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
  Select,
  SelectOption,
  Textarea,
  useToast,
} from "@repo/ui"
import { ids, type OrgId } from "@vc/kit"
import { Schema } from "effect"
import { useState } from "react"
import { AttachmentChips } from "../../AttachmentChips.tsx"
import { clearSubmittedDraft, loadHomeDraft, type PromptAttachment, saveHomeDraft } from "../../attachments.ts"
import type { ProjectRow, Watch } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { navigate } from "../../location.ts"
import { agoText } from "../../money.ts"
import { createProjectAndThread, type CreateSource } from "../../projects.ts"
import { attempt } from "../../run.ts"
import { may, walletActive } from "../../shell/may.ts"
import { meterOf, useFrame, valueOf, waitingOf } from "../../shell/watches.ts"
import { to, type Where } from "../../shell/where.ts"
import { callTool, notifyInvalidation } from "../../transport.vibe"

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

const statusOf = (project: ProjectRow, stopped: boolean): { readonly variant: "danger" | "warning" | "info" | "success" | "neutral"; readonly label: string } => {
  if (stopped) return { variant: "danger", label: "Production stopped" }
  if (project.settingUp !== undefined) return { variant: "info", label: `Setting up · ${project.settingUp} of 4` }
  if (project.waiting > 0) return { variant: "warning", label: `${project.waiting} waiting on you` }
  if (project.running > 0) return { variant: "info", label: `${project.running} running` }
  return { variant: "success", label: "Ready" }
}

interface NewProjectDialogProps {
  readonly where: Where
  readonly pauseReason: string | undefined
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly initialSource: CreateSource
}

function NewProjectDialog({ where, pauseReason, open, onOpenChange, initialSource }: NewProjectDialogProps) {
  const { toast } = useToast()
  const [source, setSource] = useState<CreateSource>(initialSource)
  const [name, setName] = useState("")
  const [prompt, setPrompt] = useState("")
  const [template, setTemplate] = useState("web")
  const [repoUrl, setRepoUrl] = useState("")
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | undefined>(undefined)

  const submit = async () => {
    if (busy || pauseReason) return
    const cleanName = name.trim() || (source === "prompt" ? prompt.trim().split(/\s+/).slice(0, 3).join(" ") : template)
    if (!cleanName) {
      setError("Give your project a name or prompt.")
      return
    }
    setBusy(true)
    setError(undefined)
    const trimmedPrompt = source === "prompt" ? prompt.trim() : ""
    const outcome = await createProjectAndThread(where.runtime, {
      person: where.viewer.id,
      org: where.org,
      source,
      name: cleanName,
      prompt: trimmedPrompt || undefined,
      template: source === "template" ? template : undefined,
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
      to.chat(where.org, outcome.id),
      outcome.threadStarted && trimmedPrompt
        ? { kept: { sentTurn: { text: trimmedPrompt, attachments: [] } } }
        : trimmedPrompt || outcome.threadError
          ? { kept: { ...(trimmedPrompt ? { prompt: trimmedPrompt } : {}), ...(outcome.threadError ? { threadError: outcome.threadError } : {}) } }
          : {},
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogTitle>New project</DialogTitle>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
        >
          {pauseReason ? <Alert variant="warn">{pauseReason}</Alert> : error ? <Alert variant="destructive">{error}</Alert> : null}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="project-source">Start from</Label>
            <Select id="project-source" value={source} onValueChange={(v) => setSource(v as CreateSource)}>
              <SelectOption value="prompt">Prompt</SelectOption>
              <SelectOption value="template">Template</SelectOption>
              <SelectOption value="github">GitHub repository</SelectOption>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="project-name">Project name</Label>
            <Input id="project-name" placeholder="Harbor Booking" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          {source === "prompt" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project-prompt">What do you want to build?</Label>
              <Textarea
                id="project-prompt"
                placeholder="A marina berth booking app with deposits and daily reports"
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
              />
            </div>
          ) : source === "template" ? (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project-template">Template</Label>
              <Select id="project-template" value={template} onValueChange={setTemplate}>
                <SelectOption value="web">Web application</SelectOption>
                <SelectOption value="mobile">Web + iOS + Android</SelectOption>
                <SelectOption value="api">API service</SelectOption>
                <SelectOption value="blank">Blank workspace</SelectOption>
              </Select>
            </div>
          ) : (
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="project-repo">Repository</Label>
              <Input id="project-repo" placeholder="owner/repository" value={repoUrl} onChange={(e) => setRepoUrl(e.target.value)} />
            </div>
          )}
          <CardFooter>
            <DialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DialogClose>
            <Button type="submit" disabled={busy || !!pauseReason} loading={busy}>Create project</Button>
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
  const [quickPrompt, setQuickPrompt] = useState(() => loadHomeDraft().prompt)
  const [quickAttachments, setQuickAttachments] = useState<ReadonlyArray<PromptAttachment>>(() => loadHomeDraft().attachments)
  const [quickBusy, setQuickBusy] = useState(false)
  const [modal, setModal] = useState<{ readonly open: boolean; readonly source: CreateSource }>({ open: false, source: "prompt" })
  const [restoring, setRestoring] = useState<string>()

  const projects = where.projects ?? []
  const stopped = meter?.stop?.stopped === true
  const capReached = meter !== undefined && meter.capCents > 0 && meter.spentCents >= meter.capCents
  const pauseReason = meter && !walletActive(meter) ? "The wallet is inactive. Check Billing before starting a new project."
    : stopped ? "Production is stopped."
    : capReached ? "Paused at the spend cap. New projects start when builds resume."
    : meter?.buildsPaused ? "Builds are paused. Check Billing before starting a new project."
    : undefined
  const blocked = pauseReason !== undefined
  const orgProjectIds = new Set(projects.map((p) => p.id))
  const orgWaits = waiting.filter((item) => item.project === undefined || orgProjectIds.has(item.project))

  const startFromPrompt = async () => {
    const trimmed = quickPrompt.trim()
    if ((!trimmed && quickAttachments.length === 0) || blocked) return
    setQuickBusy(true)
    const carried = quickAttachments
    const outcome = await createProjectAndThread(where.runtime, {
      person: where.viewer.id,
      org: where.org,
      source: "prompt",
      prompt: trimmed,
      attachments: carried,
    })
    setQuickBusy(false)
    if (!outcome.ok) {
      toast({ title: outcome.message, variant: "danger" })
      return
    }
    const sentTurn = outcome.threadStarted && (trimmed || carried.length > 0)
      ? { text: trimmed, attachments: carried }
      : undefined
    if (outcome.threadStarted) {
      setQuickPrompt("")
      setQuickAttachments([])
      clearSubmittedDraft({ prompt: trimmed, attachments: carried })
      toast({ title: `Started ${outcome.name}`, variant: "success" })
    }
    navigate(
      to.chat(where.org, outcome.id),
      sentTurn
        ? { kept: { sentTurn } }
        : trimmed || carried.length > 0 || outcome.threadError
          ? { kept: { ...(trimmed ? { prompt: trimmed } : {}), ...(carried.length > 0 ? { attachments: carried } : {}), ...(outcome.threadError ? { threadError: outcome.threadError } : {}) } }
          : {},
    )
  }

  const restoreProject = async ({ id, name }: typeof DeletedProject.Type) => {
    if (!canManage || restoring) return
    setRestoring(id)
    const outcome = await attempt(where.runtime, callTool("projects_restore", { org: where.org, project: id }, ids.make("IdemKey")))
    setRestoring(undefined)
    if (outcome.kind !== "ok" || outcome.value.kind !== "done" || !restored(outcome.value.value)) {
      toast({ title: `Could not restore ${name}`, variant: "danger" })
      return
    }
    toast({ title: `Restored ${name}`, variant: "success" })
  }

  const sorted = [...projects].sort((a, b) => Number(b.waiting > 0) - Number(a.waiting > 0) || b.running - a.running)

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
            className="flex items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault()
              void startFromPrompt()
            }}
          >
            <Input
              aria-label="What do you want to build?"
              placeholder="What do you want to build?"
              value={quickPrompt}
              disabled={blocked || quickBusy}
              onChange={(e) => {
                setQuickPrompt(e.target.value)
                saveHomeDraft({ prompt: e.target.value, attachments: quickAttachments })
              }}
              className="flex-1"
            />
            <Button type="submit" disabled={blocked || quickBusy} loading={quickBusy}>Start</Button>
            <Button
              variant="outline"
              disabled={blocked}
              onClick={() => setModal({ open: true, source: "template" })}
            >
              New project
            </Button>
          </form>
          <AttachmentChips
            attachments={quickAttachments}
            onRemove={(id) => {
              const next = quickAttachments.filter((item) => item.id !== id)
              setQuickAttachments(next)
              saveHomeDraft({ prompt: quickPrompt, attachments: next })
            }}
          />
          <div className="flex flex-wrap gap-4 pl-1 text-xs text-muted-foreground">
            <button
              type="button"
              disabled={blocked}
              className="cursor-pointer hover:text-foreground hover:underline disabled:opacity-50"
              onClick={() => setModal({ open: true, source: "template" })}
            >
              From a template
            </button>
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
            {orgWaits.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div className="flex min-w-0 flex-col gap-0.5">
                  {item.project ? (
                    <Link to={to.chat(where.org, item.project)} className="truncate font-medium text-foreground">
                      {item.title}
                    </Link>
                  ) : (
                    <span className="truncate font-medium text-foreground">{item.title}</span>
                  )}
                  <span className="text-xs text-muted-foreground">{agoText(item.minutesAgo)} ago</span>
                </div>
                {item.project ? (
                  <Button asChild size="sm" variant="outline">
                    <Link to={to.chat(where.org, item.project)}>Review</Link>
                  </Button>
                ) : null}
              </div>
            ))}
          </Card>
        </section>
      ) : null}

      {sorted.length === 0 ? (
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
        <section aria-label="Project list" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {sorted.map((project) => {
            const status = statusOf(project, stopped)
            return (
              <Card key={project.id} className="gap-3 p-5 transition-colors hover:border-input">
                <div className="flex items-start justify-between gap-2">
                  <CardTitle className="min-w-0 truncate">
                    <Link to={to.chat(where.org, project.id)} className="text-foreground no-underline hover:underline">
                      {project.name}
                    </Link>
                  </CardTitle>
                  <Badge variant={status.variant} dot>{status.label}</Badge>
                </div>
                <div className="mt-auto flex items-center justify-between gap-2 pt-2 text-xs text-muted-foreground">
                  <span className="font-mono">{project.id}</span>
                  <Link to={to.settings(where.org, project.id)} className="text-muted-foreground hover:text-foreground">
                    Settings
                  </Link>
                </div>
              </Card>
            )
          })}
        </section>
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
        initialSource={modal.source}
      />
    </div>
  )
}
