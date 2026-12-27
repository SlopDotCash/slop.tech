// spec/web/index.md, "Story: Find and manage my projects"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/web/index.md, "Story: Choose a plan and know what is left"; spec/web/index.md, "Story: Work with my teams"; spec/web/index.md, "Story: Choose what I see"; spec/web/index.md, "Story: Share a project and open what is shared"
import { EmptyState, Skeleton, Toaster, ToastProvider } from "@repo/ui"
import { ids } from "@vc/kit"
import { useState } from "react"
import { goTo } from "./account.vibe"
import { Link } from "./Link.tsx"
import { useLive } from "./live.ts"
import { navigate, useHere } from "./location.ts"
import { type Place, type Route, titleOf, to } from "./routes.ts"
import { attempt } from "./run.ts"
import type { AppRuntime } from "./runtime.vibe"
import { Billing } from "./screens/account/Billing.tsx"
import { Help } from "./screens/account/Help.tsx"
import { Invitation, NotForYou } from "./screens/account/Invitation.tsx"
import { People } from "./screens/account/People.tsx"
import { Settings } from "./screens/account/Settings.tsx"
import { ProjectFrame } from "./screens/project/ProjectFrame.tsx"
import { Projects } from "./screens/projects/Projects.tsx"
import { Home } from "./screens/public/Home.tsx"
import { Pricing } from "./screens/public/Pricing.tsx"
import { Privacy } from "./screens/public/Privacy.tsx"
import { PublicLayout } from "./screens/public/PublicLayout.tsx"
import { SignIn } from "./screens/public/SignIn.tsx"
import { ReportPage } from "./screens/shared/ReportPage.tsx"
import { SharedView } from "./screens/shared/SharedView.tsx"
import { Staff } from "./screens/staff/Staff.tsx"
import { sessionState, type Viewer } from "./session.vibe"
import { LearnAdvanced, Leave, LoadFailed, Redirect } from "./shell/Notices.tsx"
import { Paused, Shell } from "./shell/Shell.tsx"

function Unreachable({ retry }: { readonly retry: () => void }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4">
      <LoadFailed why={undefined} retry={retry} subject="slop.tech" />
    </main>
  )
}

function Loading() {
  return (
    <div aria-busy className="flex min-h-dvh flex-col">
      <div className="flex min-h-14 items-center gap-3 border-b border-border px-4">
        <Skeleton className="size-7 rounded-md" />
        <Skeleton className="ml-auto size-7 rounded-full" />
      </div>
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-3 px-4 pt-8 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((n) => <Skeleton key={n} className="h-28 rounded-xl" />)}
      </div>
    </div>
  )
}

function AccountPlace({ runtime, viewer, place }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly place: Exclude<Place, "pricing" | "privacy"> }) {
  switch (place) {
    case "billing":
      return <Billing runtime={runtime} viewer={viewer} />
    case "people":
      return <People runtime={runtime} viewer={viewer} />
    case "settings":
      return <Settings runtime={runtime} viewer={viewer} />
    case "help":
      return <Help runtime={runtime} viewer={viewer} />
    default: {
      const _exhaustive: never = place
      return _exhaustive
    }
  }
}

function returnPath(route: Route) {
  if (route.kind === "changePlan") return to.changePlan
  if (route.kind === "projects" && route.shelf === "SharedWithMe") return to.sharedWithMe
  if (route.kind === "place" && route.place !== "privacy" && route.place !== "pricing") return to.place(route.place)
  if (route.kind !== "project" || !ids.parse("ProjectId", route.project)) return undefined
  return route.sharing ? to.share(route.project, route.pane) : to.tab(route.project, route.pane)
}

function Page({ runtime, viewer, route }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly route: Route }) {
  const [typed, setTyped] = useState<string | undefined>(undefined)
  const invite = route.kind === "signin" ? route.invite : undefined
  const plan = route.kind === "signin" && invite === undefined ? route.plan : undefined
  const next = route.kind === "signin" && invite === undefined && plan === undefined ? route.next : undefined
  const invitedAs = route.kind === "signin" && plan === undefined && next === undefined ? route.invitedAs : undefined
  const back = invite !== undefined ? to.invite(invite) : plan !== undefined ? to.chosen(plan) : next ?? (invitedAs === undefined ? returnPath(route) : to.sharedWithMe)
  const retry = next !== undefined ? `${to.signin}?next=${encodeURIComponent(next)}` : plan !== undefined ? to.choose(plan) : back ?? to.signin
  const entered = () => (next !== undefined ? void attempt(runtime, goTo(next)) : navigate(invite !== undefined ? to.invite(invite, invitedAs) : back ?? to.projects, { replace: true }))
  const signIn = (
    <PublicLayout runtime={runtime} viewer={undefined} signingIn plan={plan}>
      <SignIn runtime={runtime} invite={invite} invitedAs={invitedAs} plan={plan} returnTo={{ callbackURL: back ?? to.projects, retry }} onEntered={entered} />
    </PublicLayout>
  )
  switch (route.kind) {
    case "home":
      return <PublicLayout runtime={runtime} viewer={viewer}><Home runtime={runtime} viewer={viewer} typed={typed} setTyped={setTyped} /></PublicLayout>
    case "signin":
      if (viewer === undefined) return signIn
      if (next !== undefined) return <Leave runtime={runtime} to={next} />
      if (route.invite !== undefined) return <Shell runtime={runtime} viewer={viewer}><Invitation runtime={runtime} viewer={viewer} org={route.invite} invitedAs={route.invitedAs} /></Shell>
      if (invitedAs !== undefined && invitedAs.toLowerCase() !== viewer.email.toLowerCase()) {
        return <Shell runtime={runtime} viewer={viewer}><div className="mx-auto flex max-w-md flex-col gap-4 pt-2 sm:pt-12"><NotForYou runtime={runtime} viewer={viewer} invitedAs={invitedAs} then={to.sharedAs(invitedAs)} doing="open what was shared with you" /></div></Shell>
      }
      return <Redirect runtime={runtime} to={back ?? to.projects} />
    case "projects":
      return viewer ? <Shell runtime={runtime} viewer={viewer}><Projects runtime={runtime} viewer={viewer} shelf={route.shelf} team={route.team} /></Shell> : signIn
    case "project":
      return viewer ? <ProjectFrame key={route.project} runtime={runtime} viewer={viewer} project={route.project} pane={route.pane} sharing={route.sharing} /> : signIn
    case "shared":
      return <SharedView key={route.link} runtime={runtime} viewer={viewer} org={route.org} project={route.project} link={route.link} />
    case "report":
      return (
        <>
          {viewer ? <Paused runtime={runtime} viewer={viewer} /> : null}
          <ReportPage key={route.page} runtime={runtime} page={route.page} person={viewer?.id} />
        </>
      )
    case "changePlan":
      return viewer ? <Shell runtime={runtime} viewer={viewer}><Pricing key={to.changePlan} runtime={runtime} viewer={viewer} chosen={undefined} from={undefined} /></Shell> : signIn
    case "place":
      if (route.place === "pricing") return viewer ? <Shell runtime={runtime} viewer={viewer}><Pricing runtime={runtime} viewer={viewer} chosen={route.plan} from={route.from} /></Shell> : <PublicLayout runtime={runtime} viewer={viewer}><Pricing runtime={runtime} viewer={viewer} chosen={route.plan} from={undefined} /></PublicLayout>
      if (route.place === "privacy") return <PublicLayout runtime={runtime} viewer={viewer}><Privacy viewer={viewer} /></PublicLayout>
      return viewer ? <Shell runtime={runtime} viewer={viewer}><AccountPlace runtime={runtime} viewer={viewer} place={route.place} /></Shell> : signIn
    case "staff":
      return viewer ? <Staff runtime={runtime} viewer={viewer} page={route.page} /> : signIn
    case "notFound":
      return viewer ? <Redirect runtime={runtime} to={to.projects} notice="Page not found" /> : (
        <PublicLayout runtime={runtime} viewer={viewer}>
          <h1 className="sr-only">Not found</h1>
          <EmptyState title="There is nothing at this address">
            <Link to={to.home}>Home</Link>
          </EmptyState>
        </PublicLayout>
      )
    default: {
      const _exhaustive: never = route
      return _exhaustive
    }
  }
}

export function App({ runtime }: { readonly runtime: AppRuntime }) {
  const { href, route } = useHere()
  const session = useLive(runtime, "session", () => sessionState)
  const { viewer, notice } = session.kind === "value" ? session.value : { viewer: undefined, notice: undefined }
  const scope = href.split("?")[0] ?? ""
  const title = titleOf(route)
  const toasts = notice === undefined ? [] : [{ id: "session", ...notice, ...(notice.variant === "success" && route.kind !== "home" ? {} : { scope }) }]
  return (
    <ToastProvider key={viewer?.id ?? notice?.variant} scope={scope} limit={1} initialToasts={toasts}>
      <title>{title ? `${title} · slop.tech` : "slop.tech"}</title>
      <LearnAdvanced runtime={runtime} />
      {session.kind === "waiting" ? <Loading /> : session.kind === "failed" ? <Unreachable retry={session.retry} /> : <Page runtime={runtime} viewer={viewer} route={route} />}
      <Toaster position="bottom-center" />
    </ToastProvider>
  )
}
