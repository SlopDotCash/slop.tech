// spec/web/index.md, "Story: Find and manage my projects"; spec/web/index.md, "Story: Work on the design on its canvas"; spec/projects/index.md, "Story: Keep my work mine"; spec/design/index.md, "Story: Undo, redo and restore"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, EmptyState, Skeleton, useToast } from "@repo/ui"
import { ids, type ProjectId } from "@vc/kit"
import { useCallback, useState } from "react"
import { actionsOn } from "../../../gen/web.effect.vibe"
import { useMachine } from "../../../gen/web.react.ts"
import { designOf } from "../../design.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { mine, type ProjectCard } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { type Tab, tabs, to } from "../../routes.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { LoadFailed, Redirect } from "../../shell/Notices.tsx"
import { Shell } from "../../shell/Shell.tsx"
import { DeleteProject, RenameProject } from "../projects/ProjectDialogs.tsx"
import { type Place, undoOrRedo } from "./acting.tsx"
import { Composer } from "./Composer.tsx"
import { DesignCanvas } from "./Design.tsx"
import { versionSaid } from "./words.ts"

const empty: Readonly<Record<Exclude<Tab, "design">, string>> = {
  stories: "No stories yet",
  app: "No app yet",
}

export function ProjectFrame({ runtime, viewer, project, tab }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly project: string; readonly tab: Tab }) {
  const id = ids.parse("ProjectId", project)
  return id === undefined
    ? <Redirect runtime={runtime} to={to.projects} notice="Project not found" />
    : <OpenProject runtime={runtime} viewer={viewer} project={id} tab={tab} />
}

function OpenProject({ runtime, viewer, project, tab }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly project: ProjectId; readonly tab: Tab }) {
  const live = useLive(runtime, `mine/${viewer.id}/${project}`, () => mine(viewer.id, project))
  const known = live.kind === "value" ? live.value.cards[0] : undefined
  if (live.kind === "value" && known === undefined) return <Redirect runtime={runtime} to={to.projects} notice="Project not found" />
  if (known?.phase === "Deleted") return <Redirect runtime={runtime} to={to.deleted} notice={`${known.name} is in Deleted`} />
  if (known !== undefined) return <Workspace runtime={runtime} viewer={viewer} card={known} tab={tab} />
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

function Workspace({ runtime, viewer, card, tab }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly card: ProjectCard; readonly tab: Tab }) {
  const { toast } = useToast()
  const { state } = useMachine(runtime)
  const [open, setOpen] = useState<Open>("none")
  const { org, project } = card
  const place: Place = { runtime, toast, org, project }
  const design = useLive(runtime, `design/${org}/${project}`, () => designOf(org, project))
  const shown = design.kind === "value" ? design.value : undefined
  const actions = actionsOn(card.access, card.phase)
  const canEdit = actions.includes("Rename")
  const waiting = state?.waiting ?? false
  const undoTo = shown?.view.undo
  const redoTo = shown?.view.redo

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
            {actions.map((action) => (
              <DropdownMenuItem key={action} variant={action === "Delete" ? "destructive" : "default"} onSelect={() => setOpen(action === "Delete" ? "delete" : "rename")}>
                {action === "Delete" ? "Delete" : "Rename"}
              </DropdownMenuItem>
            ))}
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
          aria-current={tab === id ? "page" : undefined}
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

  return (
    <Shell runtime={runtime} viewer={viewer} title={title} center={nav} actions={history} full>
      <div ref={keys} className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <Composer place={place} shown={shown} canEdit={canEdit} />
        {tab !== "design" ? (
          <div className="flex flex-1 items-center justify-center p-6"><EmptyState title={empty[tab]} /></div>
        ) : design.kind === "failed" ? (
          <div className="flex-1 p-4"><LoadFailed why={design.error} retry={design.retry} subject="The design" /></div>
        ) : shown === undefined ? (
          <Skeleton className="m-4 flex-1 rounded-xl" />
        ) : (
          <DesignCanvas place={{ runtime, org, project }} shown={shown} canEdit={canEdit} />
        )}
      </div>
      {open === "rename" ? <RenameProject runtime={runtime} card={card} onClose={() => setOpen("none")} /> : null}
      {open === "delete" ? <DeleteProject runtime={runtime} card={card} onClose={() => setOpen("none")} /> : null}
    </Shell>
  )
}
