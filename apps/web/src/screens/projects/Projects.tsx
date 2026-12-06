// spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/projects/index.md, "Story: Keep my work mine"
import {
  Alert,
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  EmptyState,
  Input,
  Label,
  Skeleton,
  Spinner,
  Textarea,
  useToast,
} from "@repo/ui"
import { ids, type OrgId, type ProjectId } from "@vc/kit"
import { Effect, Stream } from "effect"
import { type FormEvent, type ReactNode, useState } from "react"
import { useMachine } from "../../../gen/web.react.ts"
import { actionsOn, type Card, daysLeft, enoughToStart, type Shelf, shelved } from "../../../gen/web.effect.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { mine } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { createProject, deleteProject, renameProject, restoreProject, startKept } from "../../projects.vibe"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import { Said } from "../public/Said.tsx"

const minute = 60_000

const agoText = (at: number, now: number): string => {
  const minutes = Math.floor((now - at) / minute)
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes} min ago`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h ago`
  const days = Math.floor(minutes / (60 * 24))
  return days === 1 ? "yesterday" : `${days} days ago`
}

const daysText = (days: number) => (days === 1 ? "1 day" : `${days} days`)

type Open = { readonly kind: "none" } | { readonly kind: "new" } | { readonly kind: "rename"; readonly card: Card } | { readonly kind: "delete"; readonly card: Card }

const closed: Open = { kind: "none" }

interface FormDialogProps {
  readonly title: string
  readonly open: boolean
  readonly busy: boolean
  readonly problem: string | undefined
  readonly submit: string
  readonly destructive?: boolean
  readonly onClose: () => void
  readonly onSubmit: () => void
  readonly children?: ReactNode
}

function FormDialog({ title, open, busy, problem, submit, destructive = false, onClose, onSubmit, children }: FormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent>
        <DialogTitle>{title}</DialogTitle>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event: FormEvent) => {
            event.preventDefault()
            onSubmit()
          }}
        >
          {problem ? <Alert variant="destructive">{problem}</Alert> : null}
          {children}
          <div className="flex justify-end gap-2">
            <DialogClose asChild><Button type="button" variant="ghost">Cancel</Button></DialogClose>
            <Button type="submit" variant={destructive ? "destructive" : "primary"} loading={busy} disabled={busy}>{submit}</Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface ActProps {
  readonly runtime: AppRuntime
  readonly org: OrgId
  readonly onClose: () => void
}

interface CardProps {
  readonly runtime: AppRuntime
  readonly card: Card
  readonly onClose: () => void
}

function NewProject({ runtime, org, onClose }: ActProps) {
  const [project] = useState(() => ids.make("ProjectId"))
  const [name, setName] = useState("")
  const [prompt, setPrompt] = useState("")
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async () => {
    if (!enoughToStart(name.trim(), prompt.trim())) return setProblem("Give it a name or say what you want to make.")
    setBusy(true)
    const outcome = await attempt(runtime, createProject(org, project, name, prompt.trim()))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "The project was not made. Try again.")
    navigate(to.tab(project, "design"))
  }
  return (
    <FormDialog title="New project" open busy={busy} problem={problem} submit="Create" onClose={onClose} onSubmit={() => void submit()}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="new-name">Name</Label>
        <Input id="new-name" placeholder="Yoga studio" value={name} onChange={(event) => setName(event.target.value)} />
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="new-prompt">What do you want to make?</Label>
        <Textarea id="new-prompt" placeholder="A booking page for my yoga studio with class passes" value={prompt} onChange={(event) => setPrompt(event.target.value)} />
      </div>
    </FormDialog>
  )
}

function RenameProject({ runtime, card, onClose }: CardProps) {
  const { toast } = useToast()
  const [name, setName] = useState(card.name)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async () => {
    const newName = name.trim()
    if (newName === "") return setProblem("Give it a name.")
    if (newName === card.name) return onClose()
    setBusy(true)
    const outcome = await attempt(runtime, renameProject(card.org as OrgId, card.project as ProjectId, newName))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "The name did not change. Try again.")
    onClose()
    toast({ title: `Renamed to ${newName}`, variant: "success" })
  }
  return (
    <FormDialog title={`Rename ${card.name}`} open busy={busy} problem={problem} submit="Rename" onClose={onClose} onSubmit={() => void submit()}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="rename-name">Name</Label>
        <Input id="rename-name" value={name} onChange={(event) => setName(event.target.value)} />
      </div>
    </FormDialog>
  )
}

function DeleteProject({ runtime, card, onClose }: CardProps) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, deleteProject(card.org as OrgId, card.project as ProjectId))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "The project was not deleted. Try again.")
    onClose()
    toast({ title: `${card.name} is in Deleted`, variant: "success" })
  }
  return (
    <FormDialog title={`Delete ${card.name}?`} open busy={busy} problem={problem} submit="Delete" destructive onClose={onClose} onSubmit={() => void submit()}>
      <p className="text-sm">Its links, its preview and its published app stop working straight away.</p>
      <p className="text-sm text-muted-foreground">You can bring it back from Deleted for 30 days.</p>
    </FormDialog>
  )
}

function RestoreButton({ runtime, card }: { readonly runtime: AppRuntime; readonly card: Card }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const restore = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, restoreProject(card.org as OrgId, card.project as ProjectId))
    setBusy(false)
    toast(outcome.kind === "failed"
      ? { title: outcome.error?.reason ?? `${card.name} was not restored. Try again.`, variant: "danger" }
      : { title: `${card.name} is back in My projects`, variant: "success" })
  }
  return <Button size="sm" variant="outline" loading={busy} disabled={busy} onClick={() => void restore()} aria-label={`Restore ${card.name}`}>Restore</Button>
}

function ProjectCard({ runtime, card, now, onOpen }: { readonly runtime: AppRuntime; readonly card: Card; readonly now: number; readonly onOpen: (open: Open) => void }) {
  const actions = actionsOn(card.access, card.phase)
  const menu = actions.filter((action) => action !== "Restore")
  const where = card.phase === "Deleted" ? `Gone for good in ${daysText(daysLeft(card.changedAt, now))}` : card.phase === "Provisioning" ? "Setting up" : `Changed ${agoText(card.changedAt, now)}`
  return (
    <li className="relative flex min-h-28 flex-col justify-between gap-3 rounded-xl border border-border bg-card p-4 shadow-sm transition-colors has-[a:hover]:border-input">
      <div className="flex items-start justify-between gap-2">
        {card.phase === "Deleted" ? (
          <span className="min-w-0 truncate font-medium tracking-tight">{card.name}</span>
        ) : (
          <Link to={to.tab(card.project, "design")} className="min-w-0 truncate font-medium tracking-tight text-foreground no-underline after:absolute after:inset-0 after:rounded-xl">{card.name}</Link>
        )}
        {menu.length > 0 ? (
          <div className="relative z-10">
            <DropdownMenu>
              <DropdownMenuTrigger aria-label={`${card.name}, more`} className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                <Icon name="more" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {menu.map((action) => (
                  <DropdownMenuItem key={action} variant={action === "Delete" ? "destructive" : "default"} onSelect={() => onOpen(action === "Delete" ? { kind: "delete", card } : { kind: "rename", card })}>
                    {action === "Delete" ? "Delete" : "Rename"}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm text-muted-foreground">{where}</span>
        {actions.includes("Restore") ? <div className="relative z-10"><RestoreButton runtime={runtime} card={card} /></div> : null}
      </div>
    </li>
  )
}

function KeptStart({ runtime, org, kept }: { readonly runtime: AppRuntime; readonly org: OrgId; readonly kept: string }) {
  const { send } = useMachine(runtime)
  const started = useLive(runtime, `kept/${org}`, () =>
    Stream.tap(Stream.fromEffect(startKept(org)), (project) => Effect.sync(() => navigate(to.tab(project, "design"), { replace: true }))))
  if (started.kind !== "failed") {
    return (
      <div role="status" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4">
        <Said text={kept} />
        <span className="flex items-center gap-2 text-sm text-muted-foreground"><Spinner />Starting your project</span>
      </div>
    )
  }
  return (
    <Alert variant="destructive">
      <div className="flex flex-col gap-3">
        <span>{started.error?.reason ?? "Your project was not started."}</span>
        <Said text={kept} />
        <div className="flex gap-2">
          <Button size="sm" onClick={started.retry}>Try again</Button>
          <Button size="sm" variant="ghost" onClick={() => void send({ type: "dropKept" })}>Let it go</Button>
        </div>
      </div>
    </Alert>
  )
}

const shelves: ReadonlyArray<readonly [Shelf, string, string]> = [
  ["MyProjects", "My projects", to.projects],
  ["DeletedProjects", "Deleted", to.deleted],
]

export function Projects({ runtime, viewer, shelf }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly shelf: Shelf }) {
  const org = viewer.orgs[0]?.id
  const kept = useMachine(runtime).state?.kept ?? ""
  const live = useLive(runtime, `mine/${viewer.id}`, () => mine(viewer.id))
  const [open, setOpen] = useState<Open>(closed)
  const close = () => setOpen(closed)
  const [now] = useState(() => Date.now())
  const cards = live.kind === "value" ? shelved([...live.value], shelf) : undefined
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        {org ? <Button className="ml-auto" onClick={() => setOpen({ kind: "new" })}><Icon name="plus" />New project</Button> : null}
      </div>
      {org === undefined ? <Alert variant="warn">Your account has no workspace yet, so there is nowhere to make a project.</Alert> : null}
      {org !== undefined && kept !== "" ? <KeptStart runtime={runtime} org={org} kept={kept} /> : null}
      <nav aria-label="Shelves" className="flex gap-1 border-b border-border">
        {shelves.map(([id, label, path]) => (
          <Link key={id} to={path} aria-current={shelf === id ? "page" : undefined} className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground no-underline hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:font-medium aria-[current=page]:text-foreground">
            {label}
          </Link>
        ))}
      </nav>
      {live.kind === "failed" ? (
        <LoadFailed why={live.error} retry={live.retry} />
      ) : cards === undefined ? (
        <ul aria-label="Loading projects" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((n) => <li key={n}><Skeleton className="h-28 rounded-xl" /></li>)}
        </ul>
      ) : cards.length === 0 ? (
        <EmptyState title={shelf === "DeletedProjects" ? "Nothing deleted" : "No projects yet"}>
          {shelf === "MyProjects" && org ? <Button variant="outline" onClick={() => setOpen({ kind: "new" })}>New project</Button> : null}
        </EmptyState>
      ) : (
        <ul aria-label={shelf === "DeletedProjects" ? "Deleted" : "My projects"} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((card) => <ProjectCard key={card.project} runtime={runtime} card={card} now={now} onOpen={setOpen} />)}
        </ul>
      )}
      {org && open.kind === "new" ? <NewProject runtime={runtime} org={org} onClose={close} /> : null}
      {open.kind === "rename" ? <RenameProject key={open.card.project} runtime={runtime} card={open.card} onClose={close} /> : null}
      {open.kind === "delete" ? <DeleteProject key={open.card.project} runtime={runtime} card={open.card} onClose={close} /> : null}
    </div>
  )
}
