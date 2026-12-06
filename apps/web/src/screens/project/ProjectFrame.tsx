// spec/web/index.md, "Story: Find and manage my projects"; spec/projects/index.md, "Story: Keep my work mine"
import { Button, EmptyState, Skeleton } from "@repo/ui"
import { Link } from "../../Link.tsx"
import { mine } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { type Tab, tabs, to } from "../../routes.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { Shell } from "../../shell/Shell.tsx"

const empty: Readonly<Record<Tab, string>> = {
  design: "No screens yet",
  stories: "No stories yet",
  app: "No app yet",
}

export function ProjectFrame({ runtime, viewer, project, tab }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly project: string; readonly tab: Tab }) {
  const live = useLive(runtime, `mine/${viewer.id}`, () => mine(viewer.id))
  const card = live.kind === "value" ? live.value.find((c) => c.project === project && c.phase !== "Deleted") : undefined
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
      {live.kind === "waiting" ? (
        <Skeleton className="mx-auto h-64 w-full max-w-5xl rounded-xl" />
      ) : card === undefined ? (
        <>
          <h1 className="sr-only">Not found</h1>
          <EmptyState title="This project was deleted or is not yours">
            <Button asChild variant="outline"><Link to={to.projects}>Your projects</Link></Button>
          </EmptyState>
        </>
      ) : (
        <EmptyState title={empty[tab]} />
      )}
    </Shell>
  )
}
