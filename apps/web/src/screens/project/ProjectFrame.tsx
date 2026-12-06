// spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Keep my work mine"
import { EmptyState, Skeleton } from "@repo/ui"
import { ids, type ProjectId } from "@vc/kit"
import { Link } from "../../Link.tsx"
import { mine } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { type Tab, tabs, to } from "../../routes.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { LoadFailed, Redirect } from "../../shell/Notices.tsx"
import { Shell } from "../../shell/Shell.tsx"

const empty: Readonly<Record<Tab, string>> = {
  design: "No screens yet",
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
  const known = live.kind === "value" ? live.value[0] : undefined
  const card = known?.phase === "Deleted" ? undefined : known
  if (live.kind === "value" && card === undefined) return <Redirect runtime={runtime} to={to.projects} notice={`${known?.name ?? "Project"} not found`} />
  const title = card ? <h1 className="min-w-0 truncate text-base font-semibold tracking-tight">{card.name}</h1> : live.kind === "waiting" ? <Skeleton className="h-5 w-32" /> : null
  const nav = card ? (
    <nav aria-label="Project" className="flex shrink-0 gap-1 overflow-x-auto border-b border-border bg-card px-3 md:px-4">
      {tabs.map(([id, label]) => (
        <Link
          key={id}
          to={to.tab(project, id)}
          aria-current={tab === id ? "page" : undefined}
          className="-mb-px border-b-2 border-transparent px-3 py-2 text-sm whitespace-nowrap text-muted-foreground no-underline hover:text-foreground aria-[current=page]:border-foreground aria-[current=page]:font-medium aria-[current=page]:text-foreground"
        >
          {label}
        </Link>
      ))}
    </nav>
  ) : null
  return (
    <Shell runtime={runtime} viewer={viewer} title={title} tabs={nav}>
      {live.kind === "failed" ? (
        <div className="mx-auto w-full max-w-5xl">
          <h1 className="sr-only">Project</h1>
          <LoadFailed why={live.error} retry={live.retry} />
        </div>
      ) : card === undefined ? (
        <Skeleton className="mx-auto h-64 w-full max-w-5xl rounded-xl" />
      ) : (
        <EmptyState title={empty[tab]} />
      )}
    </Shell>
  )
}
