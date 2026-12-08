// spec/web/index.md, "Story: Find and manage my projects"; spec/web/index.md, "With Advanced mode off, no advanced page is reached, from a menu or from an address typed by hand"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/web/index.md, "On a phone the project shows the chat or the tab's canvas, one at a time"; spec/web/index.md, "Story: Write the stories and link them to the design"; spec/projects/index.md, "Story: Keep my work mine"; spec/design/index.md, "Story: Undo, redo and restore"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, EmptyState, Skeleton, useToast } from "@repo/ui"
import { ids, type ProjectId } from "@vc/kit"
import { useCallback, useState } from "react"
import { actionsOn, arrive, menuPages, type Page, type Side } from "../../../gen/web.effect.vibe"
import { useMachine } from "../../../gen/web.react.ts"
import { designOf } from "../../design.vibe"
import { Icon, type IconName } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { mine, type ProjectCard } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { navigate } from "../../location.ts"
import { type Pane, paneTitle, tabs, to } from "../../routes.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { AdvancedUnread, LoadFailed, Notice, Redirect } from "../../shell/Notices.tsx"
import { Shell } from "../../shell/Shell.tsx"
import { DeleteProject, RenameProject } from "../projects/ProjectDialogs.tsx"
import { useDuplicate } from "../projects/useDuplicate.ts"
import { type Place, undoOrRedo } from "./acting.tsx"
import { Composer } from "./Composer.tsx"
import { DesignCanvas } from "./Design.tsx"
import { HistoryPane } from "./History.tsx"
import { RulesPane } from "./Rules.tsx"
import { StoriesPane } from "./Stories.tsx"
import { versionSaid } from "./words.ts"

const paneIcons: Readonly<Record<Pane, IconName>> = { design: "design", stories: "story", app: "app", history: "history", rules: "rules" }

const pages: Readonly<Record<Pane, Page>> = { design: "DesignPage", stories: "StoriesPage", app: "AppPage", history: "HistoryPage", rules: "RulesPage" }

const menuPanes: ReadonlyArray<readonly [Page, Pane, string]> = [["HistoryPage", "history", "Version history"], ["RulesPage", "rules", "Rules"]]

const sidesOf = (pane: Pane): ReadonlyArray<readonly [Side, string, IconName]> => [["Chat", "Chat", "chat"], ["Canvas", paneTitle(pane), paneIcons[pane]]]

export function ProjectFrame({ runtime, viewer, project, pane }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly project: string; readonly pane: Pane }) {
  const id = ids.parse("ProjectId", project)
  return id === undefined
    ? <Redirect runtime={runtime} to={to.projects} notice="Project not found" />
    : <OpenProject runtime={runtime} viewer={viewer} project={id} pane={pane} />
}

function OpenProject({ runtime, viewer, project, pane }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly project: ProjectId; readonly pane: Pane }) {
  const live = useLive(runtime, `mine/${viewer.id}/${project}`, () => mine(viewer.id, project))
  const known = live.kind === "value" ? live.value.cards[0] : undefined
  if (live.kind === "value" && known === undefined) return <Redirect runtime={runtime} to={to.projects} notice="Project not found" />
  if (known?.phase === "Deleted") return <Redirect runtime={runtime} to={to.deleted} notice={`${known.name} is in Deleted`} />
  if (known !== undefined) return <Workspace runtime={runtime} viewer={viewer} card={known} pane={pane} />
  return (
    <Shell runtime={runtime} viewer={viewer} title={live.kind === "waiting" ? <Skeleton className="h-5 w-32" /> : null} full>
      {live.kind === "failed" ? (
        <div className="mx-auto w-full max-w-5xl p-4">
          <h1 className="sr-only">Project</h1>
          <LoadFailed why={live.error} retry={live.retry} />
        </div>
      ) : <Skeleton className="m-4 flex-1 rounded-xl" />}
    </Shell>
  )
}

type Open = "none" | "rename" | "delete"

function Workspace({ runtime, viewer, card, pane }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly card: ProjectCard; readonly pane: Pane }) {
  const { toast } = useToast()
  const { state, send } = useMachine(runtime)
  const duplicate = useDuplicate(runtime)
  const [open, setOpen] = useState<Open>("none")
  const gate = state?.gate ?? "Unread"
  const arrival = arrive(gate, pages[pane])
  const { org, project } = card
  const place: Place = { runtime, toast, org, project }
  const design = useLive(runtime, `design/${org}/${project}`, () => designOf(org, project))
  const shown = design.kind === "value" ? design.value : undefined
  const actions = actionsOn(card.access, card.phase)
  const canEdit = actions.includes("Rename")
  const waiting = state?.waiting ?? false
  const undoTo = shown?.view.undo
  const redoTo = shown?.view.redo
  const side = state?.side ?? "Canvas"
  const toCanvas = () => {
    if (side !== "Canvas") void send({ type: "switchSide", side: "Canvas" })
  }

  const keys = useCallback((node: HTMLDivElement | null) => {
    if (node === null || !canEdit) return
    const pressed = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") return
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input, textarea, select") !== null)) return
      event.preventDefault()
      void undoOrRedo({ runtime, toast, org, project }, event.shiftKey ? "redo" : "undo")
    }
    window.addEventListener("keydown", pressed)
    return () => window.removeEventListener("keydown", pressed)
  }, [canEdit, runtime, toast, org, project])

  const title = (
    <>
      <h1 className="sr-only">{card.name}</h1>
      {actions.length > 0 ? (
        <DropdownMenu>
          <DropdownMenuTrigger aria-label={`${card.name}, project menu`} className="flex min-w-0 items-center gap-1 rounded-md px-2 py-1 text-base font-semibold tracking-tight hover:bg-muted">
            <span className="truncate">{card.name}</span>
            <Icon name="down" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {actions.includes("Rename") ? <DropdownMenuItem onSelect={() => setOpen("rename")}>Rename</DropdownMenuItem> : null}
            {actions.includes("Duplicate") ? <DropdownMenuItem onSelect={() => void duplicate(card)}>Duplicate</DropdownMenuItem> : null}
            {canEdit ? menuPanes.filter(([page]) => menuPages(gate).includes(page)).map(([page, target, label]) => (
              <DropdownMenuItem key={page} data-advanced={page === "RulesPage" ? "" : undefined} onSelect={() => { toCanvas(); navigate(to.tab(project, target)) }}><Icon name={paneIcons[target]} />{label}</DropdownMenuItem>
            )) : null}
            {actions.includes("Delete") ? (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem variant="destructive" onSelect={() => setOpen("delete")}>Delete</DropdownMenuItem>
              </>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : <span className="min-w-0 truncate px-2 text-base font-semibold tracking-tight">{card.name}</span>}
    </>
  )
  const nav = (
    <nav aria-label="Project" className="flex gap-1 rounded-lg bg-muted p-0.5">
      {tabs.map(([id, label]) => (
        <Link
          key={id}
          to={to.tab(project, id)}
          onClick={toCanvas}
          aria-current={pane === id ? "page" : undefined}
          className="rounded-md px-3 py-1 text-sm whitespace-nowrap text-muted-foreground no-underline hover:text-foreground aria-[current=page]:bg-background aria-[current=page]:font-medium aria-[current=page]:text-foreground aria-[current=page]:shadow-sm"
        >
          {label}
        </Link>
      ))}
    </nav>
  )
  const history = canEdit ? (
    <div className="flex items-center">
      <button
        type="button"
        aria-label={undoTo === undefined ? "Undo" : `Undo: ${versionSaid(undoTo, viewer.id)}`}
        title={undoTo === undefined ? "Nothing to undo" : `Undo: ${versionSaid(undoTo, viewer.id)}`}
        disabled={undoTo === undefined || waiting}
        onClick={() => void undoOrRedo(place, "undo")}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
      >
        <Icon name="undo" />
      </button>
      <button
        type="button"
        aria-label={redoTo === undefined ? "Redo" : `Redo: ${versionSaid(redoTo, viewer.id)}`}
        title={redoTo === undefined ? "Nothing to redo" : `Redo: ${versionSaid(redoTo, viewer.id)}`}
        disabled={redoTo === undefined || waiting}
        onClick={() => void undoOrRedo(place, "redo")}
        className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-40"
      >
        <Icon name="redo" />
      </button>
    </div>
  ) : undefined

  const canvas = arrival === "SendBack" ? (
    <Redirect runtime={runtime} to={to.tab(project, "stories")} notice="Rules show with Advanced mode on, in Settings" />
  ) : arrival === "WaitForGate" ? (
    <AdvancedUnread runtime={runtime} />
  ) : pane === "history" ? (
    <HistoryPane place={place} viewer={viewer.id} canEdit={canEdit} />
  ) : pane === "app" ? (
    <div className="flex flex-1 items-center justify-center p-6"><EmptyState title="No app yet" /></div>
  ) : design.kind === "failed" ? (
    <div className="flex-1 p-4"><LoadFailed why={design.error} retry={design.retry} subject="The design" /></div>
  ) : shown === undefined ? (
    <Skeleton className="m-4 flex-1 rounded-xl" />
  ) : pane === "rules" ? (
    <RulesPane shown={shown} />
  ) : pane === "stories" ? (
    <StoriesPane place={place} shown={shown} canEdit={canEdit} />
  ) : (
    <DesignCanvas place={{ runtime, org, project }} shown={shown} canEdit={canEdit} />
  )

  return (
    <Shell runtime={runtime} viewer={viewer} title={title} center={nav} actions={history} full>
      <div role="group" aria-label={`Chat or ${paneTitle(pane)}`} className="flex gap-1 border-b border-border p-1.5 md:hidden">
        {sidesOf(pane).map(([id, label, icon]) => (
          <button
            key={id}
            type="button"
            aria-pressed={side === id}
            onClick={() => { if (side !== id) void send({ type: "switchSide", side: id }) }}
            className="flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-sm text-muted-foreground aria-pressed:bg-muted aria-pressed:font-medium aria-pressed:text-foreground"
          >
            <Icon name={icon} />{label}
          </button>
        ))}
      </div>
      <div ref={keys} className="flex min-h-0 flex-1 flex-col md:flex-row" data-side={side}>
        <div className={side === "Chat" ? "flex min-h-0 flex-1 md:flex-none" : "hidden min-h-0 md:flex"}>
          <Composer place={place} shown={shown} canEdit={canEdit} viewer={viewer.id} />
        </div>
        <div className={side === "Canvas" ? "flex min-h-0 flex-1 flex-col" : "hidden min-h-0 flex-1 flex-col md:flex"}>
          <Notice />
          {canvas}
        </div>
      </div>
      {open === "rename" ? <RenameProject runtime={runtime} card={card} onClose={() => setOpen("none")} /> : null}
      {open === "delete" ? <DeleteProject runtime={runtime} card={card} onClose={() => setOpen("none")} /> : null}
    </Shell>
  )
}
