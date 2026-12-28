// spec/web/index.md, "Story: Find and manage my projects"; spec/web/index.md, "Story: Create the app, follow its build and publish it"; spec/web/index.md, "Story: Share a project and open what is shared"; spec/web/index.md, "Shared with me lists the live projects others shared with the person, and someone invited to edit acts as a viewer until they have a paid plan"; spec/web/index.md, "The owner and anyone who can edit download a copy of the design and its stories; someone who can view does not"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "On a phone the project shows the chat or the tab's canvas, one at a time"; spec/web/index.md, "Story: Write the stories and link them to the design"; spec/web/index.md, "Story: Send from the workspace"; spec/projects/index.md, "Story: Keep my work mine"; spec/design/index.md, "Story: Undo, redo and restore"
import { Alert, Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, Skeleton, useToast } from "@repo/ui"
import { ids, type ProjectId } from "@vc/kit"
import { useCallback, useMemo, useState } from "react"
import { actionsOn, buildDetailOn, chatAvailable, downloads, manageSource, planLine, sourceShown, sharedAccess, shareOffers, type Side } from "../../../gen/web.effect.vibe"
import { useMachine } from "../../../gen/web.react.ts"
import { accountOf, membersOf } from "../../account.vibe"
import { appViewOf } from "../../building.vibe"
import { talkOf } from "../../chat.vibe"
import { designOf } from "../../design.vibe"
import { Icon, type IconName } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { mine, type ProjectCard } from "../../lists.vibe"
import { granteesOf, sharedWithMe } from "../../sharing.vibe"
import { ExportProject } from "./ExportProject.tsx"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { type Pane, paneTitle, tabs, to } from "../../routes.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { LoadFailed, Notice, Redirect } from "../../shell/Notices.tsx"
import { Shell } from "../../shell/Shell.tsx"
import { DeleteProject, RenameProject } from "../projects/ProjectDialogs.tsx"
import { useDuplicate } from "../projects/useDuplicate.ts"
import { type Place, undoOrRedo } from "./acting.tsx"
import { type AppDialog, AppDialogs, AppPane, BuildNotice, PrimaryAction, ReleaseControls } from "./App.tsx"
import { Composer } from "./Composer.tsx"
import { DesignCanvas } from "./Design.tsx"
import { DomainPane } from "./Domain.tsx"
import { HistoryPane } from "./History.tsx"
import { Presence } from "./Presence.tsx"
import { ShareDialog } from "./ShareDialog.tsx"
import { StoriesPane } from "./Stories.tsx"
import { namerOf, versionSaid } from "./words.ts"

const paneIcons: Readonly<Record<Pane, IconName>> = { design: "design", stories: "story", app: "app", history: "history", domain: "link" }

const sidesOf = (pane: Pane): ReadonlyArray<readonly [Side, string, IconName]> => [["Chat", "Chat", "chat"], ["Canvas", paneTitle(pane), paneIcons[pane]]]

interface FrameProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly pane: Pane
  readonly sharing: boolean
}

export function ProjectFrame({ project, ...props }: FrameProps & { readonly project: string }) {
  const id = ids.parse("ProjectId", project)
  return id === undefined
    ? <Redirect runtime={props.runtime} to={to.projects} notice="Project not found" />
    : <OpenProject {...props} project={id} />
}

interface Opened {
  readonly card: ProjectCard
  readonly owner: string
  readonly toldOfPlans: boolean
  readonly preview: boolean
}

function OpenProject({ runtime, viewer, project, pane, sharing }: FrameProps & { readonly project: ProjectId }) {
  const live = useLive(runtime, `mine/${viewer.id}/${project}`, () => mine(viewer.id, project))
  const shared = useLive(runtime, `shared/${viewer.id}`, () => sharedWithMe(viewer.id))
  const account = useLive(runtime, `account/${viewer.id}`, () => accountOf(viewer.id))
  const own = live.kind === "value" ? live.value.cards[0] : undefined
  const found = shared.kind === "value" ? shared.value.rows.find((each) => each.card.project === project) : undefined
  const row = found === undefined || found.held === "Own" ? undefined : { ...found, can: found.held }
  const plan = account.kind === "value" ? account.value.account.plan : account.kind === "failed" ? "Free" : undefined
  const opened: Opened | undefined = own !== undefined ? { card: own, owner: viewer.name, toldOfPlans: false, preview: true }
    : row !== undefined && plan !== undefined ? { card: { ...row.card, access: sharedAccess(row.can, plan) }, owner: row.owner, toldOfPlans: planLine(row.can, plan), preview: row.preview }
    : undefined
  if (live.kind === "value" && own === undefined && shared.kind === "value" && row === undefined) return <Redirect runtime={runtime} to={to.projects} notice="Project not found" />
  if (own?.phase === "Deleted") return <Redirect runtime={runtime} to={to.deleted} notice={`${own.name} is in Deleted`} />
  if (opened !== undefined) return <Workspace runtime={runtime} viewer={viewer} opened={opened} pane={pane} sharing={sharing} />
  return (
    <Shell runtime={runtime} viewer={viewer} title={live.kind === "waiting" ? <Skeleton className="h-5 w-32" /> : null} full>
      {live.kind === "failed" || (own === undefined && shared.kind === "failed") ? (
        <div className="mx-auto w-full max-w-5xl p-4">
          <h1 className="sr-only">Project</h1>
          {live.kind === "failed" ? <LoadFailed why={live.error} retry={live.retry} /> : shared.kind === "failed" ? <LoadFailed why={shared.error} retry={shared.retry} /> : null}
        </div>
      ) : (
        <div role="status" className="m-4 flex flex-1 flex-col">
          <h1 className="sr-only">Opening the project</h1>
          <Skeleton className="flex-1 rounded-xl" />
        </div>
      )}
    </Shell>
  )
}

type Open = "none" | "rename" | "delete" | "export"

function Workspace({ runtime, viewer, opened, pane, sharing }: Omit<FrameProps, "project"> & { readonly opened: Opened }) {
  const { card, owner, toldOfPlans, preview } = opened
  const { toast } = useToast()
  const { state, send } = useMachine(runtime)
  const duplicate = useDuplicate(runtime)
  const [open, setOpen] = useState<Open>("none")
  const { org, project } = card
  const design = useLive(runtime, `design/${org}/${project}`, () => designOf(org, project))
  const shown = design.kind === "value" ? design.value : undefined
  const actions = actionsOn(card.access, card.phase)
  const canEdit = actions.includes("Rename")
  const canChat = chatAvailable(card.access, card.phase)
  const chat = useLive(runtime, `chat/${org}/${project}/${canChat ? "edit" : "view"}`, () => talkOf(org, project, canChat))
  const talk = chat.kind === "value" ? chat.value : undefined
  const app = useLive(runtime, `app/${org}/${project}`, () => appViewOf(org, project))
  const view = app.kind === "value" ? app.value : undefined
  const [appDialog, setAppDialog] = useState<AppDialog>("none")
  const account = useLive(runtime, `account/${viewer.id}`, () => accountOf(viewer.id))
  const members = useLive(runtime, `members/${org}`, () => membersOf(org))
  const grantees = useLive(runtime, `grantees/${project}`, () => granteesOf(org, project))
  const people = useMemo(() => [
    ...(members.kind === "value" ? members.value : []),
    ...(grantees.kind === "value" ? grantees.value.map((g) => ({ key: g.grantee, name: g.name || g.address })) : []),
  ], [members, grantees])
  const place: Place = useMemo(() => ({ runtime, toast: (input) => toast({ ...input, local: true }), nameOf: namerOf(viewer.id, people), org, project }), [runtime, toast, viewer.id, people, org, project])
  const { nameOf } = place
  const unloaded = chat.kind === "failed" ? <LoadFailed why={chat.error} retry={chat.retry} subject="The conversation" />
    : account.kind === "failed" ? <LoadFailed why={account.error} retry={account.retry} subject="Your points balance" />
    : null
  const waiting = state?.waiting ?? false
  const undoTo = shown?.view.undo
  const redoTo = shown?.view.redo
  const side = state?.side ?? "Canvas"
  const toCanvas = () => {
    if (side !== "Canvas") void send({ type: "switchSide", side: "Canvas" })
  }

  const expected = shown?.view
  const keys = useCallback((node: HTMLDivElement | null) => {
    if (node === null || !canEdit || expected === undefined) return
    const pressed = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [role="dialog"], [role="alertdialog"]') !== null)) return
      event.preventDefault()
      void undoOrRedo(place, event.shiftKey ? "redo" : "undo", expected)
    }
    window.addEventListener("keydown", pressed)
    return () => window.removeEventListener("keydown", pressed)
  }, [canEdit, place, expected])

  const undo = canEdit ? (
    <div className="flex items-center">
      <button
        type="button"
        aria-label={undoTo === undefined ? "Undo" : `Undo: ${versionSaid(undoTo, nameOf)}`}
        title={undoTo === undefined ? "Nothing to undo" : `Undo: ${versionSaid(undoTo, nameOf)}`}
        disabled={undoTo === undefined || waiting}
        onClick={() => void undoOrRedo(place, "undo", expected)}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
      >
        <Icon name="undo" />
      </button>
      <button
        type="button"
        aria-label={redoTo === undefined ? "Redo" : `Redo: ${versionSaid(redoTo, nameOf)}`}
        title={redoTo === undefined ? "Nothing to redo" : `Redo: ${versionSaid(redoTo, nameOf)}`}
        disabled={redoTo === undefined || waiting}
        onClick={() => void undoOrRedo(place, "redo", expected)}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
      >
        <Icon name="redo" />
      </button>
    </div>
  ) : null
  const title = (
    <>
      <h1 className="sr-only">{card.name}</h1>
      {actions.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`${card.name}, project menu`} className="flex min-w-16 items-center gap-1 rounded-md px-2 py-1 text-base font-semibold tracking-tight hover:bg-muted">
            <span className="truncate">{card.name}</span>
            <Icon name="down" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {actions.includes("Rename") ? <DropdownMenuItem onSelect={() => setOpen("rename")}>Rename</DropdownMenuItem> : null}
            {actions.includes("Duplicate") ? <DropdownMenuItem onSelect={() => void duplicate(card)}>Duplicate</DropdownMenuItem> : null}
            {canEdit ? <DropdownMenuItem onSelect={() => { toCanvas(); navigate(to.tab(project, "history")) }}><Icon name={paneIcons.history} />Version history</DropdownMenuItem> : null}
            {downloads(card.access) ? <DropdownMenuItem onSelect={() => setOpen("export")}><Icon name="download" />Download a copy</DropdownMenuItem> : null}
            {actions.includes("Delete") ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setOpen("delete")}>Delete</DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : <span className="min-w-16 truncate px-2 text-base font-semibold tracking-tight">{card.name}</span>}
      {undo}
    </>
  )
  const nav = (
    <>
      <nav aria-label="Project" className="flex gap-1 rounded-lg bg-muted p-0.5">
        {tabs.map(([id, label]) => (
          <Link
            key={id}
            to={to.tab(project, id)}
            onClick={toCanvas}
            aria-current={pane === id || (pane === "domain" && id === "app") ? "page" : undefined}
            className="rounded-md px-3 py-1 text-sm whitespace-nowrap text-muted-foreground no-underline hover:text-foreground aria-[current=page]:bg-background aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:shadow-sm"
          >
            {label}
          </Link>
        ))}
      </nav>
      <div role="group" aria-label={`Chat or ${paneTitle(pane)}`} data-story='spec/web/index.md, "Story: Work on the design on its canvas"' data-quint="switchSide" className="flex w-full gap-1 rounded-lg bg-muted p-0.5 min-[32rem]:w-auto md:hidden">
        {sidesOf(pane).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={side === id}
            onClick={() => { if (side !== id) void send({ type: "switchSide", side: id }) }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1 text-sm whitespace-nowrap text-muted-foreground aria-pressed:bg-background aria-pressed:font-medium aria-pressed:text-foreground"
          >
            <Icon name={icon} />{label}
          </button>
        ))}
      </div>
    </>
  )
  const shares = shareOffers(card.access, "Design").length > 0
  const history = (
    <div className="flex items-center gap-2">
      <Presence runtime={runtime} org={org} project={project} as={viewer.id} />
      {shares ? <Button asChild size="sm" variant="outline"><Link to={to.share(project, pane)}><Icon name="share" /><span className="sr-only sm:not-sr-only">Share</span></Link></Button> : null}
      {canEdit && pane !== "app" && pane !== "domain" && view !== undefined ? <PrimaryAction place={place} view={view} account={account.kind === "value" ? account.value.account : undefined} shown={shown} onOpen={setAppDialog} /> : null}
    </div>
  )

  const canvas = pane === "history" ? (
    <HistoryPane place={place} canEdit={canEdit} />
  ) : pane === "domain" ? (
    <DomainPane
      place={place}
      viewer={viewer.id}
      access={card.access}
      hosting={view?.hosting}
      published={view?.name.addresses?.published ?? ""}
      failed={app.kind === "failed" ? <LoadFailed why={app.error} retry={app.retry} subject="The app" /> : account.kind === "failed" ? <LoadFailed why={account.error} retry={account.retry} subject="Your plan" /> : null}
      account={account.kind === "value" ? account.value.account : undefined}
    />
  ) : pane === "app" ? (
    <AppPane
      place={place}
      view={view}
      failed={app.kind === "failed" ? <LoadFailed why={app.error} retry={app.retry} subject="The app" /> : design.kind === "failed" ? <LoadFailed why={design.error} retry={design.retry} subject="The design" /> : null}
      shown={shown}
      account={account.kind === "value" ? account.value.account : undefined}
      canEdit={canEdit}
      owner={card.access === "Owner"}
      onExport={() => setOpen("export")}
      opensPreview={preview}
      gate={state?.gate ?? "Unread"}
      onOpen={setAppDialog}
    />
  ) : design.kind === "failed" ? (
    <div className="flex-1 p-4"><LoadFailed why={design.error} retry={design.retry} subject="The design" /></div>
  ) : shown === undefined ? (
    <Skeleton className="m-4 flex-1 rounded-xl" />
  ) : pane === "stories" ? (
    <StoriesPane
      place={place}
      shown={shown}
      talk={talk}
      account={account.kind === "value" ? account.value.account : undefined}
      canEdit={canEdit}
      builds={view?.build.builds}
      rulesFailed={app.kind === "failed" ? <LoadFailed why={app.error} retry={app.retry} subject="Story rules" /> : null}
    />
  ) : (
    <DesignCanvas place={{ runtime, org, project, nameOf }} shown={shown} talk={talk} canEdit={canEdit} />
  )

  const workspace = (
    <Shell runtime={runtime} viewer={viewer} title={title} center={nav} actions={history} full>
      <div ref={keys} className="flex min-h-0 flex-1 flex-col md:flex-row" data-side={side}>
        <div className={side === "Chat" ? "flex min-h-0 flex-1 md:flex-none" : "hidden min-h-0 md:flex"}>
          <Composer place={place} shown={shown} talk={talk} account={account.kind === "value" ? account.value.account : undefined} unloaded={unloaded} canEdit={canChat} viewer={viewer.id} people={people} />
        </div>
        <div className={side === "Canvas" ? "flex min-h-0 min-w-0 flex-1 flex-col" : "hidden min-h-0 min-w-0 flex-1 flex-col md:flex"}>
          <Notice />
          {toldOfPlans ? (
            <Alert variant="info" className="m-2">
              <span>You can view and comment. With a paid plan you can edit this project and use its chat. </span>
              <Link to={to.plansFrom(place.project)}>See plans</Link>
            </Alert>
          ) : null}
          {canEdit && view !== undefined ? <BuildNotice place={place} view={view} onApp={pane === "app"} opensPreview={preview} onOpen={setAppDialog} /> : null}
          {canvas}
        </div>
      </div>
      {open === "rename" ? <RenameProject runtime={runtime} card={card} onClose={() => setOpen("none")} /> : null}
      {open === "delete" ? <DeleteProject runtime={runtime} card={card} onClose={() => setOpen("none")} /> : null}
      {sharing && shares ? <ShareDialog runtime={runtime} viewer={viewer} card={card} owner={owner} first={pane === "app" || pane === "domain" ? "AppPreview" : "Design"} onClose={() => navigate(to.tab(project, pane), { replace: true })} /> : null}
      {view === undefined ? null : <AppDialogs place={place} view={view} shown={shown} account={account.kind === "value" ? account.value.account : undefined} name={card.name} open={appDialog} onClose={() => setAppDialog("none")} />}
      {open === "export" && downloads(card.access) ? <ExportProject place={place} owner={manageSource(card.access, card.phase)} name={card.name} design={shown?.view.version} app={view?.hosting.app} advanced={buildDetailOn(state?.gate ?? "Unread", "AppPage")} source={sourceShown(card.access, card.phase, state?.gate ?? "Unread")} free={account.kind === "value" && account.value.account.plan === "Free"} onClose={() => setOpen("none")} /> : null}
    </Shell>
  )
  return <ReleaseControls key={`${org}/${project}`} place={place} view={view}>{workspace}</ReleaseControls>
}
