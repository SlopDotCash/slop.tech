// spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/identity/index.md, "Story: Remove someone completely"
// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: Attach files to a prompt or message"
import { Alert, Button, cn, EmptyState, Toaster, ToastProvider } from "@repo/ui"
import type { OrgId } from "@vc/kit"
import { Stream } from "effect"
import { type ReactNode, useId, useReducer, useState } from "react"
import { Icon } from "../Icon.tsx"
import { Link } from "../Link.tsx"
import { mergeSeededProjects } from "../lists.vibe"
import { useLive } from "../live.ts"
import { navigate } from "../location.ts"
import type { Route } from "../routes.ts"
import { ProjectDrafts } from "../screens/chat/ChatScreen.tsx"
import { Bare, PageLoading } from "../screens/public/PublicLayout.tsx"
import { Closed } from "../screens/public/Closed.tsx"
import { refreshViewer, type Viewer } from "../session.vibe"
import { YourAccount } from "./Account.tsx"
import { Banner } from "./banner/Banner.tsx"
import { BellDrawer, RunningDrawer } from "./Drawers.tsx"
import { may } from "./may.ts"
import { Rail } from "./Rail.tsx"
import { ProjectTabs, TopBar } from "./TopBar.tsx"
import { useStudioProgress } from "./useBuildNotice.ts"
import { type AppRuntime, meterOf, orgOf, projectsOf, useFrame, valueOf, waitingOf } from "./watches.ts"
import { studioFocus, studioThread, to, workspaceName, type Where } from "./where.ts"

interface ShellProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly route: Route
  readonly org: OrgId
  readonly href: string
  readonly retry: () => void
  readonly children: (where: Where) => ReactNode
}

type Open = { readonly drawer: "running" | "bell"; readonly at: string } | undefined

const missingNoticeOf = (missing: string | null): string | undefined => {
  if (missing === "project") return "That project was deleted or is no longer available."
  if (missing === "org") return "That organization was closed or is no longer available."
  if (missing === "thread") return "That thread is no longer available."
  if (missing) return "That item was moved or deleted."
  return undefined
}

function MissingOrganization({ runtime, viewer, org }: Pick<ShellProps, "runtime" | "viewer" | "org">) {
  const [attempt, retry] = useReducer((prior: boolean) => !prior, false)
  const checked = useLive(runtime, `membership/${viewer.id}/${org}/${attempt}`, () => Stream.fromEffect(refreshViewer()))
  if (checked.kind === "waiting") return <PageLoading>Your organizations</PageLoading>
  if (checked.kind === "failed") {
    return <EmptyState title="Could not check your organizations"><Button onClick={retry}>Try again</Button></EmptyState>
  }
  const next = checked.value?.orgs.find((item) => item.id !== org && item.slug !== org)
  const destination = next ? `${to.org(next.id)}?missing=org` : checked.value ? "/start" : "/signin?mode=in"
  return (
    <EmptyState title="This organization is no longer available">
      <Button onClick={() => navigate(destination, { replace: true })}>
        {next ? "Your projects" : checked.value ? "Create organization" : "Sign in"}
      </Button>
    </EmptyState>
  )
}

export function Shell({ runtime, viewer, route, org, href, retry, children }: ShellProps) {
  const railId = useId()
  const [open, setOpen] = useState<Open>(undefined)
  const orgLive = useFrame(runtime, orgOf(org, viewer.id), "missing")
  const orgFrame = valueOf(orgLive)
  const inactive = orgFrame?.phase === "Deleted" || orgFrame?.phase === "Purged" || orgFrame?.suspended === true
  const canBuild = !inactive && may(orgFrame?.role, "build")
  const projectsLive = useFrame(runtime, canBuild ? projectsOf(org) : undefined)
  const projects = canBuild ? mergeSeededProjects(viewer.id, org, valueOf(projectsLive)?.projects) : undefined
  const wallet = valueOf(useFrame(runtime, !inactive && may(orgFrame?.role, "billing") ? meterOf(org) : undefined, "missing"))
  const meter = wallet?.made === false ? undefined : wallet
  const canReview = canBuild || (!inactive && may(orgFrame?.role, "caps"))
  const waitingLive = useFrame(runtime, canReview ? waitingOf(org, viewer.id) : undefined)
  const where: Where = {
    runtime, viewer, route, org,
    orgFrame,
    projects,
    project: projects?.find((p) => p.id === route.params.project),
  }
  const studio = route.shell === "project"
  const progress = useStudioProgress(where)
  const showing = open?.at === href ? open.drawer : undefined
  const toggle = (drawer: "running" | "bell") => (next: boolean) => setOpen(next ? { drawer, at: href } : undefined)
  if (orgLive.kind === "failed" && orgLive.trouble === "missing") {
    return <MissingOrganization runtime={runtime} viewer={viewer} org={org} />
  }
  if (orgFrame?.phase === "Active" && orgFrame.suspended) {
    const billing = may(orgFrame.role, "billing")
    const activity = may(orgFrame.role, "audit")
    const visible = (billing && route.place === "billing") || (activity && route.place === "team" && route.params.section === "activity")
    return (
      <ToastProvider>
        <main className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-8">
          <header><h1 className="break-words text-2xl font-semibold">{workspaceName(where)}</h1></header>
          <Alert variant="warn">Read only while suspended. Contact support to restore full access.</Alert>
          <nav aria-label="Available while suspended" className="flex flex-wrap gap-4">
            {billing ? <Link to={to.orgPlace(org, "billing")}>Usage and billing</Link> : null}
            {activity ? <Link to={`${to.orgPlace(org, "team")}/activity`}>Activity</Link> : null}
            <Link to={to.account()}>Your account</Link>
            <Link to="/account/closed">Your organizations</Link>
          </nav>
          {visible ? children(where) : null}
          <Toaster />
        </main>
      </ToastProvider>
    )
  }
  if (inactive) return <Bare><Closed runtime={runtime} viewer={viewer} closedOrg={org} /></Bare>
  const needsProjects = canBuild && (route.place === "projects" || route.params.project !== undefined)
  const broken = orgLive.kind === "failed" || (needsProjects && projectsLive.kind === "failed")
  const missing = projectsLive.kind === "value" && route.params.project !== undefined && where.project === undefined
  const destination = route.place === "ship" && (route.params.target !== undefined || route.query.has("revision"))
  const blocked = studio && canBuild && !broken && !missing && !destination ? progress.blocked[route.place] : undefined
  const waitingToPublish = blocked && route.place === "ship"
  const pending = !orgFrame || (canBuild && route.place === "projects" && !projects) || (waitingToPublish && !where.project)
  const viewBuild = (route.place === "design" || route.place === "ship") && !progress.blocked.build
  const refreshStatus = route.place === "design" || route.place === "ship" ? progress.retryHosting : undefined
  const missingNotice = missingNoticeOf(route.query.get("missing"))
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
          <TopBar where={where} progress={progress} railId={railId} meter={meter} waiting={waitingLive} openRunning={() => toggle("running")(true)} openBell={canReview ? () => toggle("bell")(true) : undefined} />
          <Banner meter={meter} where={where} />
          <main className="flex min-h-0 flex-1 flex-col">
            {blocked && where.project ? (
              <div className={cn("flex flex-wrap items-center justify-center gap-3 px-4 pt-5", waitingToPublish && "flex-col pt-16")}>
                {waitingToPublish ? <h1 className="text-lg font-semibold">Publish</h1> : null}
                <p role="status" className="text-center text-sm text-muted-foreground">{blocked}</p>
                {refreshStatus ? (
                  <Button size="sm" onClick={refreshStatus}>Refresh status</Button>
                ) : (
                  <Button asChild size="sm">
                    <Link to={to.spine(org, where.project.id, viewBuild ? "build" : "chat", studioThread(where), studioFocus(where))}>
                      {viewBuild ? "View build" : "Go to Chat"}
                    </Link>
                  </Button>
                )}
                {waitingToPublish ? (
                  <Link className="text-sm underline" to={to.web(org, where.project.id, route.query)}>Manage hosting and devices</Link>
                ) : null}
              </div>
            ) : null}
            <ProjectDrafts>
              <div key={studio ? `${route.params.project}/${route.place}/${route.place === "prd" ? "" : route.params.section ?? ""}` : route.params.project} id="view" inert={Boolean(blocked)}
                className={cn("min-h-0 flex-1 overflow-y-auto px-4 pt-5 md:pt-8",
                  route.place === "chat" ? "pb-4 md:pb-6" : "pb-12 md:pb-16", blocked && "opacity-50")}>
                {!broken && missing ? (
                  <EmptyState title="Not found">
                    <Button
                      variant="outline"
                      onClick={() => navigate(`${to.org(org)}?missing=project`, { replace: true })}
                    >
                      Your projects
                    </Button>
                  </EmptyState>
                ) : broken ? (
                  <EmptyState title={`Could not load ${route.title}`}>
                    <Button onClick={retry}>Try again</Button>
                  </EmptyState>
                ) : pending ? <PageLoading>{route.title}</PageLoading> : waitingToPublish ? null : children(where)}
              </div>
            </ProjectDrafts>
          </main>
          <ProjectTabs where={where} progress={progress} mobile />
        </div>
        {canBuild ? <RunningDrawer where={where} open={showing === "running"} onOpenChange={toggle("running")} /> : null}
        {canReview ? <BellDrawer where={where} build={progress.notice} waiting={waitingLive} open={showing === "bell"} onOpenChange={toggle("bell")} /> : null}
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
        <main key={route.place === "account" ? viewer.id : route.place + (route.params.section ?? "")} id="view" className="flex-1 px-4 pt-5 pb-12 md:pt-8 md:pb-16">{children}</main>
        <Toaster position="bottom-center" />
      </div>
    </ToastProvider>
  )
}
