// spec/web/index.md, "Story: Find and manage my projects"; spec/web/index.md, "Story: Create the app, follow its build and publish it"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/projects/index.md, "Story: Keep my work mine"; spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "Shared with me lists the live projects others shared with the person, and someone invited to edit acts as a viewer until they have a paid plan"
import { SetupProgress } from "./SetupProgress.tsx"
import { Invitations } from "../account/People.tsx"
import { listedTeams } from "../account/words.ts"
import {
  Alert,
  Button,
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
} from "@repo/ui"
import { ids, type OrgId, spaceOf } from "@vc/kit"
import { Stream } from "effect"
import { type ReactNode, useRef, useState } from "react"
import { useMachine } from "../../../gen/web.react.ts"
import { actionsOn, type CardSaid, daysLeft, dotOn, enoughToStart, sharedAccess, type Shelf, teamsOf } from "../../../gen/web.effect.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { mine, onShelf, type ProjectCard } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { accountOf, spacesOf } from "../../account.vibe"
import { cardSaidNow, cardViewOf, primaryNow } from "../../building.vibe"
import { firstScreenOf } from "../../design.vibe"
import { createProject, startKept } from "../../projects.vibe"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import { type AppRuntime, projectPrompts } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { sharedWithMe } from "../../sharing.vibe"
import { LoadFailed, Notice } from "../../shell/Notices.tsx"
import { Said } from "../public/Said.tsx"
import { Thumb } from "../project/Thumb.tsx"
import { DeleteProject, FormDialog, RenameProject, RestoreButton } from "./ProjectDialogs.tsx"
import { useDuplicate } from "./useDuplicate.ts"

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

type Open = { readonly kind: "none" } | { readonly kind: "new" } | { readonly kind: "rename"; readonly card: ProjectCard } | { readonly kind: "delete"; readonly card: ProjectCard }

const closed: Open = { kind: "none" }

interface ActProps {
  readonly runtime: AppRuntime
  readonly org: OrgId
  readonly onClose: () => void
}

function NewProject({ runtime, org, onClose }: ActProps) {
  const [project] = useState(() => ids.make("ProjectId"))
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const [prompt, setPrompt] = useState("")
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const submit = async () => {
    if (!enoughToStart(prompt.trim())) return setProblem("Say what you want to make.")
    setBusy(true)
    const outcome = await attempt(runtime, createProject(org, project, prompt.trim()))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "The project was not made. Try again.")
    if (fieldRef.current) navigate(to.tab(project, "design"))
  }
  return (
    <FormDialog title="New project" open busy={busy} problem={problem} submit="Create project" onClose={onClose} onSubmit={() => void submit()}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="new-prompt">What do you want to make?</Label>
        <Textarea ref={fieldRef} readOnly={busy} id="new-prompt" placeholder="A booking page for my yoga studio with class passes" value={prompt} onChange={(event) => { setPrompt(event.target.value); setProblem(undefined) }} />
      </div>
    </FormDialog>
  )
}

function Tile({ runtime, card, now, owner, preview = true, onOpen }: { readonly runtime: AppRuntime; readonly card: ProjectCard; readonly now: number; readonly owner?: string; readonly preview?: boolean; readonly onOpen: (open: Open) => void }) {
  const duplicate = useDuplicate(runtime)
  const actions = actionsOn(card.access, card.phase)
  const menu = actions.filter((action) => action !== "Restore")
  const where = card.phase === "Deleted" ? `Gone for good in ${daysText(daysLeft(card.changedAt, now))}` : card.phase === "Provisioning" ? <SetupProgress runtime={runtime} org={card.org} project={card.project} /> : `Changed ${agoText(card.changedAt, now)}`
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
                  <DropdownMenuItem
                    key={action}
                    variant={action === "Delete" ? "destructive" : "default"}
                    onSelect={() => (action === "Duplicate" ? void duplicate(card) : onOpen(action === "Delete" ? { kind: "delete", card } : { kind: "rename", card }))}
                  >
                    {action}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ) : null}
      </div>
      <div className="flex items-end justify-between gap-2">
        <span className="flex min-w-0 flex-col text-sm text-muted-foreground">
          {owner === undefined ? null : <span className="truncate">{`${owner} · ${card.access === "Editor" ? "Can edit" : "Can view"}`}</span>}
          <span>{where}</span>
        </span>
        {actions.includes("Restore") ? <div className="relative z-10"><RestoreButton runtime={runtime} card={card} /></div> : null}
        {card.phase === "Active" && preview ? <AppStatus runtime={runtime} card={card} /> : null}
      </div>
      <div className="order-first">{card.phase === "Active" ? <CardThumb runtime={runtime} card={card} /> : <Thumb view={undefined} className="h-32" />}</div>
    </li>
  )
}

const cardWords: Readonly<Record<CardSaid, string>> = {
  SaysNothing: "",
  SaysBuilding: "Building the app",
  SaysFailed: "The build failed",
  SaysPreviewReady: "Preview ready",
  SaysDesignChanged: "The design changed since the app was built",
  SaysPublished: "Published",
  SaysPaused: "Paused",
  SaysTakenDown: "Taken down",
}

function CardThumb({ runtime, card }: { readonly runtime: AppRuntime; readonly card: ProjectCard }) {
  const first = useLive(runtime, `thumb/${card.org}/${card.project}/${card.changedAt}`, () => Stream.fromEffect(firstScreenOf(card.org, card.project)))
  return first.kind === "waiting" ? <Skeleton className="h-32 rounded-sm" /> : <Thumb view={first.kind === "value" ? first.value : undefined} className="h-32" />
}

function AppStatus({ runtime, card }: { readonly runtime: AppRuntime; readonly card: ProjectCard }) {
  const app = useLive(runtime, `app-card/${card.org}/${card.project}/${card.appSeq}`, () => cardViewOf(card.org, card.project))
  if (app.kind !== "value") return null
  const said = cardWords[cardSaidNow(app.value)]
  if (said === "") return null
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
      {dotOn(primaryNow(app.value)) ? <span role="img" aria-label="Something new" className="size-2 rounded-full bg-primary" /> : null}
      {said}
    </span>
  )
}

interface KeptProps {
  readonly runtime: AppRuntime
  readonly org: OrgId
  readonly kept: string
}

function PendingPrompt({ runtime, org, kept, next }: KeptProps & { readonly next: string | undefined }) {
  const [resume, setResume] = useState(false)
  const { send } = useMachine(runtime)
  if (!next || resume) return <KeptStart runtime={runtime} org={org} kept={kept} />
  return (
    <Alert variant="warn">
      <div className="flex flex-col gap-3">
        <span>Your earlier project hasn’t finished starting.</span>
        <Said text={kept} />
        <span>If you retry it, this prompt will start next time you open Projects.</span>
        <Said text={next} />
        <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={() => setResume(true)}>Retry earlier project</Button>
          <Button size="sm" variant="outline" onClick={() => void send({ type: "dropKept" })}>Discard earlier prompt and start new</Button>
        </div>
      </div>
    </Alert>
  )
}

function KeptStart({ runtime, org, kept }: KeptProps) {
  const { send } = useMachine(runtime)
  const started = useLive(runtime, `kept/${org}`, () => Stream.fromEffect(startKept(org, (project) => navigate(to.tab(project, "design"), { replace: true }))))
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
  ["SharedWithMe", "Shared with me", to.sharedWithMe],
  ["DeletedProjects", "Deleted", to.deleted],
]

function TeamProjects({ runtime, viewer, team }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly team: string }) {
  const live = useLive(runtime, `spaces/${viewer.id}`, () => spacesOf(viewer.id))
  const name = live.kind === "value" ? listedTeams(teamsOf([...live.value])).find((space) => space.org === team)?.label : undefined
  const [open, setOpen] = useState<Open>(closed)
  const close = () => setOpen(closed)
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <h1 className="break-all text-2xl font-semibold tracking-tight">{name === undefined ? "Projects" : `Projects of ${name}`}</h1>
      {live.kind === "failed" ? <LoadFailed why={live.error} retry={live.retry} subject="Your teams" /> : live.kind === "waiting" ? <Skeleton className="h-28 rounded-xl" /> : name === undefined ? (
        <EmptyState title="You are not in this team">
          <Button asChild variant="outline"><Link to={to.projects}>Show my projects</Link></Button>
        </EmptyState>
      ) : (
        <SharedShelf runtime={runtime} viewer={viewer} team={team} label={`Shared with ${name}`} onOpen={setOpen} empty={(
          <EmptyState title={`Nothing is shared with ${name} yet`}>
            <p className="text-sm text-muted-foreground">Projects shared with the team show here. A new project is private wherever you make it.</p>
            <Button asChild variant="outline"><Link to={to.projects}>Show my projects</Link></Button>
          </EmptyState>
        )} />
      )}
      {open.kind === "rename" ? <RenameProject key={open.card.project} runtime={runtime} card={open.card} onClose={close} /> : null}
      {open.kind === "delete" ? <DeleteProject key={open.card.project} runtime={runtime} card={open.card} onClose={close} /> : null}
    </div>
  )
}

export function Projects({ runtime, viewer, shelf, team }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly shelf: Shelf; readonly team: string | undefined }) {
  return team === undefined ? <MyProjects runtime={runtime} viewer={viewer} shelf={shelf} /> : <TeamProjects runtime={runtime} viewer={viewer} team={team} />
}

const sharedEmpty = <EmptyState title="Nothing is shared with you yet"><p className="text-sm text-muted-foreground">Projects others share with you, or with your teams, show here.</p></EmptyState>

function ProjectGrid({ cards, label, children }: { readonly cards: ReadonlyArray<ProjectCard>; readonly label: string; readonly children: (card: ProjectCard) => ReactNode }) {
  const searchRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState("")
  const name = query.trim().toLocaleLowerCase()
  const filtered = name ? cards.filter((card) => card.name.toLocaleLowerCase().includes(name)) : cards
  return (
    <>
      {cards.length > 1 || query ? (
        <div className="flex items-center gap-2">
          <Input ref={searchRef} type="search" aria-label="Find a project by name" placeholder="Find a project by name" value={query} onChange={(event) => setQuery(event.target.value)} className="max-w-sm" />
          {query ? <Button variant="ghost" onClick={() => { setQuery(""); searchRef.current?.focus() }}>Clear</Button> : null}
        </div>
      ) : null}
      {filtered.length === 0 ? <p role="status" className="text-sm text-muted-foreground">No projects match this name.</p> : (
        <ul aria-label={label} className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map(children)}
        </ul>
      )}
    </>
  )
}

function SharedShelf({ runtime, viewer, team, label, empty, onOpen }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly team?: string; readonly label: string; readonly empty: ReactNode; readonly onOpen: (open: Open) => void }) {
  const live = useLive(runtime, `shared/${viewer.id}`, () => sharedWithMe(viewer.id))
  const account = useLive(runtime, `account/${viewer.id}`, () => accountOf(viewer.id))
  if (live.kind === "failed") return <LoadFailed why={live.error} retry={live.retry} subject="What is shared with you" />
  if (live.kind === "waiting" || account.kind === "waiting") return <Skeleton className="h-28 rounded-xl" />
  const plan = account.kind === "value" ? account.value.account.plan : "Free"
  const rows = live.value.rows.filter((row) => (team === undefined ? row.held !== "Own" : row.teams.includes(team)))
  const byProject = new Map(rows.map((row) => [`${row.card.org}/${row.card.project}`, row]))
  const cards = onShelf(rows.map((row) => ({ ...row.card, access: row.held === "Own" ? "Owner" as const : sharedAccess(row.held, plan) })), "SharedWithMe")
  if (cards.length === 0) return empty
  return (
    <ProjectGrid key={team} cards={cards} label={label}>
      {(card) => {
        const row = byProject.get(`${card.org}/${card.project}`)
        return <Tile key={`${card.org}/${card.project}`} runtime={runtime} card={card} now={live.value.readAt} owner={row === undefined || row.held === "Own" ? undefined : row.owner} preview={row?.preview ?? false} onOpen={onOpen} />
      }}
    </ProjectGrid>
  )
}

function MyProjects({ runtime, viewer, shelf }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly shelf: Shelf }) {
  const org = spaceOf(viewer.id)
  const saved = useLive(runtime, `pending/${viewer.id}`, () => projectPrompts(org))
  const prompts = saved.kind === "value" ? saved.value : undefined
  const live = useLive(runtime, `mine/${viewer.id}`, () => mine(viewer.id))
  const [open, setOpen] = useState<Open>(closed)
  const close = () => setOpen(closed)
  const now = live.kind === "value" ? live.value.readAt : 0
  const cards = live.kind === "value" ? onShelf(live.value.cards, shelf) : undefined
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        <Button className="ml-auto" onClick={() => setOpen({ kind: "new" })}><Icon name="plus" />New project</Button>
      </div>
      <Notice />
      {prompts?.earlier ? <PendingPrompt key={prompts.earlier} runtime={runtime} org={org} kept={prompts.earlier} next={prompts.next} /> : null}
      <nav aria-label="Shelves" className="flex gap-1 overflow-x-auto border-b border-border whitespace-nowrap">
        {shelves.map(([id, label, path]) => (
          <Link key={id} to={path} aria-current={shelf === id ? "page" : undefined} className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm text-muted-foreground no-underline hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:font-medium aria-[current=page]:text-foreground">
            {label}
          </Link>
        ))}
      </nav>
      {shelf === "SharedWithMe" ? <><Invitations runtime={runtime} viewer={viewer} /><SharedShelf runtime={runtime} viewer={viewer} label="Shared with me" empty={sharedEmpty} onOpen={setOpen} /></> : live.kind === "failed" ? (
        <LoadFailed why={live.error} retry={live.retry} />
      ) : cards === undefined ? (
        <ul aria-label="Loading projects" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((n) => <li key={n}><Skeleton className="h-28 rounded-xl" /></li>)}
        </ul>
      ) : cards.length === 0 ? (
        <EmptyState title={shelf === "DeletedProjects" ? "Nothing deleted" : "No projects yet"}>
          {shelf === "MyProjects" ? <p className="text-sm text-muted-foreground">Choose New project and describe the first thing someone should be able to do.</p> : null}
        </EmptyState>
      ) : (
        <ProjectGrid key={shelf} cards={cards} label={shelf === "DeletedProjects" ? "Deleted" : "My projects"}>
          {(card) => <Tile key={`${card.org}/${card.project}`} runtime={runtime} card={card} now={now} onOpen={setOpen} />}
        </ProjectGrid>
      )}
      {open.kind === "new" ? <NewProject runtime={runtime} org={org} onClose={close} /> : null}
      {open.kind === "rename" ? <RenameProject key={open.card.project} runtime={runtime} card={open.card} onClose={close} /> : null}
      {open.kind === "delete" ? <DeleteProject key={open.card.project} runtime={runtime} card={open.card} onClose={close} /> : null}
    </div>
  )
}
