// spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/billing/index.md, "Story: Never be surprised by a bill"
import { Alert, Button, EmptyState, Spinner, Toaster, ToastProvider } from "@repo/ui"
import type { OrgId } from "@vc/kit"
import { type ReactNode, useId, useState } from "react"
import { Icon } from "../Icon.tsx"
import { Link } from "../Link.tsx"
import { mergeSeededProjects } from "../lists.vibe"
import { navigate } from "../location.ts"
import type { Route } from "../routes.ts"
import type { Viewer } from "../session.vibe"
import { YourAccount } from "./Account.tsx"
import { Banner } from "./banner/Banner.tsx"
import { BellDrawer, RunningDrawer } from "./Drawers.tsx"
import { may, walletActive } from "./may.ts"
import { Rail } from "./Rail.tsx"
import { TabBar, TopBar } from "./TopBar.tsx"
import { type AppRuntime, meterOf, orgOf, projectsOf, useFrame, valueOf, waitingOf } from "./watches.ts"
import { to, type Where } from "./where.ts"

interface ShellProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly route: Route
  readonly org: OrgId
  readonly href: string
  readonly children: ReactNode | ((where: Where) => ReactNode)
}

type Open = { readonly drawer: "running" | "bell"; readonly at: string } | undefined

const missingNoticeOf = (missing: string | null): string | undefined => {
  if (missing === "project") return "That project was deleted or is no longer available."
  if (missing === "org") return "That organization was closed or is no longer available."
  if (missing === "thread") return "That thread is no longer available."
  if (missing) return "That item was moved or deleted."
  return undefined
}

export function Shell({ runtime, viewer, route, org, href, children }: ShellProps) {
  const railId = useId()
  const [open, setOpen] = useState<Open>(undefined)
  const orgLive = useFrame(runtime, orgOf(org, viewer.id), "missing")
  const orgFrame = valueOf(orgLive)
  const canBuild = may(orgFrame?.role, "build")
  const projectsLive = useFrame(runtime, canBuild ? projectsOf(org) : undefined)
  const projects = canBuild ? mergeSeededProjects(org, valueOf(projectsLive)?.projects) : undefined
  const wallet = valueOf(useFrame(runtime, may(orgFrame?.role, "billing") ? meterOf(org) : undefined, "missing"))
  const meter = wallet?.made === false ? undefined : wallet
  const waitingLive = useFrame(runtime, canBuild ? waitingOf(org, viewer.id) : undefined)
  const where: Where = {
    runtime, viewer, route, org,
    orgFrame,
    projects,
    project: projects?.find((p) => p.id === route.params.project),
  }
  const studio = route.shell === "project"
  const showing = open?.at === href ? open.drawer : undefined
  const toggle = (drawer: "running" | "bell") => (next: boolean) => setOpen(next ? { drawer, at: href } : undefined)
  const gone = orgLive.kind === "failed" && orgLive.trouble === "missing"
  const broken = [orgLive, projectsLive].some((live) => live.kind === "failed")
  const missing = projects !== undefined && route.params.project !== undefined && where.project === undefined
  const missingNotice = missingNoticeOf(route.query.get("missing"))
  const fallbackOrg = viewer.orgs[0]?.id ?? org
  const initialToasts = missingNotice ? [{ id: `missing-${route.query.get("missing")}`, title: missingNotice, variant: "warning" as const }] : []

  return (
    <ToastProvider key={`${org}-${missingNotice ?? ""}`} initialToasts={initialToasts}>
      <div className="flex h-dvh overflow-hidden pt-safe-top">
        {studio ? null : <aside aria-label="Navigation" className="hidden w-60 shrink-0 border-r border-border lg:flex lg:flex-col">
          <Rail where={where} meter={meter} sheet={false} />
        </aside>}
        <div
          id={railId}
          popover="auto"
          aria-label="Navigation"
          className={`fixed inset-y-0 right-auto left-0 m-0 h-dvh max-h-none w-72 max-w-[86vw] border-r border-border p-0 pt-safe-top shadow-md backdrop:bg-foreground/40 ${studio ? "" : "lg:hidden"}`}
        >
          <Rail where={where} meter={meter} sheet />
        </div>
        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <TopBar where={where} railId={railId} meter={meter} waiting={waitingLive} openRunning={() => toggle("running")(true)} openBell={() => toggle("bell")(true)} />
          <Banner meter={meter} billing={meter && walletActive(meter) && may(where.orgFrame?.role, "topUp") ? to.orgPlace(org, "billing") : undefined} />
          <main key={route.place + (route.params.section ?? "")} id="view" className="min-h-0 flex-1 overflow-y-auto px-4 pt-5 pb-12 md:pt-8 md:pb-16">
            {gone || (!broken && missing) ? (
              <EmptyState title="Not found">
                <Button
                  variant="outline"
                  onClick={() => navigate(`${to.org(fallbackOrg)}?missing=${gone ? "org" : "project"}`, { replace: true })}
                >
                  Your projects
                </Button>
              </EmptyState>
            ) : broken ? (
              <Alert variant="destructive">This page could not load. Reload to try again.</Alert>
            ) : !orgFrame ? <Spinner aria-label="Loading organization" /> : typeof children === "function" ? children(where) : children}
          </main>
          <TabBar where={where} />
        </div>
        {canBuild ? <>
          <RunningDrawer where={where} open={showing === "running"} onOpenChange={toggle("running")} />
          <BellDrawer where={where} waiting={waitingLive} open={showing === "bell"} onOpenChange={toggle("bell")} />
        </> : null}
        <Toaster position="bottom-center" />
      </div>
    </ToastProvider>
  )
}

export function PersonShell({ runtime, viewer, route, children }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly route: Route; readonly children: ReactNode }) {
  return (
    <ToastProvider>
      <div className="flex min-h-dvh flex-col bg-background pt-safe-top">
        <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-2 py-2 md:gap-3 md:px-4">
          <Link to={to.home(viewer)} aria-label="slop.tech" className="flex items-center gap-2 rounded-md p-1.5 font-semibold tracking-tight text-foreground no-underline hover:bg-muted">
            <Icon name="brand" className="size-5.5" />
          </Link>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight">{route.title}</h1>
          <YourAccount where={{ runtime, viewer, route }} />
        </header>
        <main key={route.place + (route.params.section ?? "")} id="view" className="flex-1 px-4 pt-5 pb-12 md:pt-8 md:pb-16">{children}</main>
        <Toaster position="bottom-center" />
      </div>
    </ToastProvider>
  )
}
