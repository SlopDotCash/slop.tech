// spec/identity/index.md, "Story: Work as a team"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/review/index.md, "Story: Share a prototype with a client"; spec/approvals/index.md, "Story: Step up for anything risky"
import { Button, EmptyState, Spinner } from "@repo/ui"
import { ids, type OrgId, type ProjectId } from "@vc/kit"
import { Stream } from "effect"
import { type ReactNode, useReducer } from "react"
import { Icon } from "./Icon.tsx"
import { Link } from "./Link.tsx"
import { useLive } from "./live.ts"
import { type Here, type Kept, navigate, useHere } from "./location.ts"
import { awaited, type Route } from "./routes.ts"
import { AccountScreen } from "./screens/account/AccountScreen.tsx"
import { AgentsScreen } from "./screens/agents/AgentsScreen.tsx"
import { ApproveScreen } from "./screens/approve/ApproveScreen.tsx"
import { BillingScreen } from "./screens/billing/BillingScreen.tsx"
import { ChatScreen } from "./screens/chat/ChatScreen.tsx"
import { DesignScreen } from "./screens/design/DesignScreen.tsx"
import { PrdScreen } from "./screens/prd/PrdScreen.tsx"
import { ProjectsScreen } from "./screens/projects/ProjectsScreen.tsx"
import { DomainRegistration } from "./screens/ship/DomainRegistration.tsx"
import { Closed } from "./screens/public/Closed.tsx"
import { deviceCode } from "./screens/public/code.ts"
import { Connect } from "./screens/public/Connect.tsx"
import { BadCode, Device, EnterCode } from "./screens/public/Device.tsx"
import { Home } from "./screens/public/Home.tsx"
import { Pricing } from "./screens/public/Pricing.tsx"
import { PublicLayout } from "./screens/public/PublicLayout.tsx"
import { InviteBanner, type Mode, SignIn } from "./screens/public/SignIn.tsx"
import { Start } from "./screens/public/Start.tsx"
import { ReviewScreen } from "./screens/review/ReviewScreen.tsx"
import { SettingsScreen } from "./screens/settings/SettingsScreen.tsx"
import { ShipScreen } from "./screens/ship/ShipScreen.tsx"
import { StaffScreen } from "./screens/staff/StaffScreen.tsx"
import { TeamScreen } from "./screens/team/TeamScreen.tsx"
import { type Viewer, viewer as viewerStream } from "./session.vibe"
import { Settle } from "./Settle.tsx"
import { PersonShell, Shell } from "./shell/Shell.tsx"
import { type AppRuntime, runningFacts, sectionFacts } from "./shell/watches.ts"
import { to, type Where } from "./shell/where.ts"

const modeOf = (route: Route): Mode => (route.query.get("mode") === "join" ? "join" : "in")

function NotFound({ viewer }: { readonly viewer: Viewer | undefined }) {
  return (
    <>
      <h1 className="sr-only">Not found</h1>
      <EmptyState title="Not found">
        <Link to={viewer ? to.home(viewer) : "/"}>{viewer ? "Your projects" : "Home"}</Link>
      </EmptyState>
    </>
  )
}

function SignInPage({ runtime, viewer, route, kept }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly route: Route; readonly kept: Kept }) {
  const codes = [...route.query.getAll("user_code"), ...route.query.getAll("code")]
  const back = route.query.get("back")
  const invite = route.query.get("invite")
  if (codes.length > 0) {
    const code = codes.length === 1 ? deviceCode(codes[0] ?? "") : undefined
    return code ? <Device key={code} runtime={runtime} viewer={viewer} code={code} back={back} kept={kept} /> : <BadCode />
  }
  if (route.query.get("device") !== null) return <EnterCode back={back} kept={kept} />
  if (viewer && invite) {
    return (
      <div className="mx-auto flex max-w-sm flex-col gap-6 pt-2 sm:pt-12">
        <h1 className="text-2xl font-semibold tracking-tight">Accept invitation</h1>
        <InviteBanner
          runtime={runtime}
          inviteId={invite}
          viewer={viewer}
          onAccepted={(orgId) => navigate(to.org(orgId as OrgId), { replace: true })}
        />
      </div>
    )
  }
  if (viewer) {
    const home = to.home(viewer)
    return <Settle runtime={runtime} id={`home${home}`} facts={() => Stream.make({ home })} />
  }
  const mode = modeOf(route)
  const entered = (who: Viewer) => navigate(mode === "join" && !invite ? "/start" : to.home(who), { replace: true, kept })
  return <SignIn runtime={runtime} mode={mode} kept={kept} invite={invite} onEntered={entered} />
}

function PublicPage({ runtime, viewer, route, here }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly route: Route; readonly here: Here }) {
  if (route.place === "home") return <Home runtime={runtime} viewer={viewer} kept={here.kept} />
  if (route.place === "pricing") return <Pricing viewer={viewer} />
  if (route.place === "connect") return <Connect agent={route.query.get("agent")} />
  if (route.place === "start") {
    return <SignIn runtime={runtime} mode="join" kept={here.kept} onEntered={() => undefined} />
  }
  return <SignInPage runtime={runtime} viewer={viewer} route={route} kept={here.kept} />
}

function Bare({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background pt-safe-top">
      <header className="flex items-center px-4 py-3">
        <Link to="/" aria-label="slop.tech" className="flex items-center gap-2 px-2 py-0.5 font-semibold tracking-tight text-foreground no-underline">
          <Icon name="brand" className="size-5.5" />
          <span>slop.tech</span>
        </Link>
      </header>
      <main className="flex-1 px-4 pt-6 pb-16">{children}</main>
    </div>
  )
}

const orgFor = (route: Route, viewer: Viewer): OrgId | undefined =>
  route.params.org === undefined
    ? viewer.orgs[0]?.id
    : viewer.orgs.find((org) => org.id === route.params.org || org.slug === route.params.org)?.id ?? (route.params.org as OrgId)

function shipWeb(route: Route) {
  const { org, project, target } = route.params
  if (route.place !== "ship" || (target && target !== "web") || !org) return undefined
  if (!ids.parse("OrgId", org) && !(org.length <= 40 && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(org))) return undefined
  const id = ids.parse("ProjectId", project)
  return id ? { org, project: id } : undefined
}

function ScreenOf({ where }: { readonly where: Where }) {
  const place = where.route.place
  if (where.orgFrame?.role === "Billing" && (place === "projects" || where.route.shell === "project")) {
    const id = shipWeb(where.route)?.project
    return <>
      <div className="mx-auto mb-4 w-full max-w-6xl">
        {id ? <DomainRegistration key={`registrar/${where.org}/${id}/${where.viewer.id}`} where={where} project={{ org: where.org, project: id }} />
          : <p className="text-sm text-muted-foreground">Billing members manage payments for projects. Owners, Admins and Developers start them. To register a domain, ask a builder for the project’s Ship → Web link.</p>}
      </div>
      <BillingScreen where={where} />
    </>
  }
  if (place === "projects") return <ProjectsScreen where={where} />
  if (place === "chat") return <ChatScreen where={where} />
  if (place === "prd") return <PrdScreen where={where} />
  if (place === "design") return <DesignScreen where={where} />
  if (place === "ship") return <ShipScreen where={where} />
  if (place === "settings") return <SettingsScreen where={where} />
  if (place === "agents") return <AgentsScreen where={where} />
  if (place === "billing") return <BillingScreen where={where} />
  if (place === "team") return <TeamScreen where={where} />
  if (place === "account") return <AccountScreen self={where} />
  if (place === "staff") return <StaffScreen self={where} />
  return <NotFound viewer={where.viewer} />
}

function PersonScreen({ runtime, viewer, route }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly route: Route }) {
  const self = { runtime, viewer, route }
  if (route.place === "account") return <AccountScreen self={self} />
  if (route.place === "staff") return <StaffScreen self={self} />
  return <NotFound viewer={viewer} />
}

function AppPage({ runtime, viewer, route, here }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly route: Route; readonly here: Here }) {
  if (route.place === "staff" && !viewer.staff) {
    return <PublicLayout place={route.place} signinMode={null} viewer={viewer}><NotFound viewer={viewer} /></PublicLayout>
  }
  const org = orgFor(route, viewer)
  if (org === undefined || route.shell === "person") {
    return <PersonShell runtime={runtime} viewer={viewer} route={route}><PersonScreen runtime={runtime} viewer={viewer} route={route} /></PersonShell>
  }
  const waits = awaited(route, here.hash)
  return (
    <Shell key={org} runtime={runtime} viewer={viewer} route={route} org={org} href={here.href}>
      {(where) => (
        <>
          {where.orgFrame?.role !== "Billing" && waits !== undefined && waits.fact !== "home" ? (
            <Settle
              runtime={runtime}
              id={`${waits.fact}/${waits.org}/${waits.project}`}
              facts={() => (waits.fact === "running" ? runningFacts : sectionFacts)(waits.org as OrgId, waits.project as ProjectId)}
            />
          ) : null}
          <ScreenOf where={where} />
        </>
      )}
    </Shell>
  )
}

function BarePage({ runtime, viewer, route, signIn }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly route: Route; readonly signIn: ReactNode }) {
  if (route.place === "closed") {
    return <Bare>{viewer ? <Closed runtime={runtime} viewer={viewer} closedOrg={(route.query.get("org") as OrgId | null) ?? undefined} /> : signIn}</Bare>
  }
  if (route.place === "review") {
    return <Bare><ReviewScreen runtime={runtime} link={route.params.link ?? ""} /></Bare>
  }
  if (route.place === "approve") {
    return <Bare>{viewer ? <ApproveScreen runtime={runtime} ask={route.params.ask ?? ""} /> : signIn}</Bare>
  }
  return <Bare>{route.who === "person" && !viewer ? signIn : <NotFound viewer={viewer} />}</Bare>
}

function Page({ runtime, viewer, here }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly here: Here }) {
  const route = here.route
  if (route === undefined) return <PublicLayout place="home" signinMode={null} viewer={viewer}><NotFound viewer={viewer} /></PublicLayout>
  const signIn = <SignIn runtime={runtime} mode="in" kept={here.kept} invite={route.query.get("invite")} returnTo={shipWeb(route)} onEntered={() => undefined} />
  if (route.shell === "bare") return <BarePage runtime={runtime} viewer={viewer} route={route} signIn={signIn} />
  const inOnboarding = viewer !== undefined && (
    route.place === "start" ||
    (viewer.orgs.length === 0 && (route.place === "home" || route.shell === "org" || route.shell === "project"))
  )
  if (inOnboarding) {
    return (
      <PublicLayout place="start" signinMode={null} viewer={viewer}>
        <Start runtime={runtime} viewer={viewer} agent={route.query.get("agent")} step={route.query.get("step")} kept={here.kept} />
      </PublicLayout>
    )
  }
  if (route.shell !== "public" && viewer) return <AppPage runtime={runtime} viewer={viewer} route={route} here={here} />
  const layout = (page: ReactNode) => <PublicLayout place={route.place} signinMode={route.query.get("mode")} viewer={viewer}>{page}</PublicLayout>
  return layout(route.who === "person" ? signIn : <PublicPage runtime={runtime} viewer={viewer} route={route} here={here} />)
}

function SessionPage({ runtime, retry }: { readonly runtime: AppRuntime; readonly retry: () => void }) {
  const viewer = useLive(runtime, "viewer", () => viewerStream)
  const here = useHere()
  if (viewer.kind === "waiting" || viewer.kind === "failed") {
    const waiting = viewer.kind === "waiting"
    return (
      <Bare>
        <div className="flex flex-col items-center gap-4 p-8 text-center" role={waiting ? "status" : "alert"}>
          <h1 className="text-sm font-medium text-muted-foreground">
            {waiting ? "Checking your session" : viewer.error?.reason ?? "Could not check your session."}
          </h1>
          {waiting ? <Spinner aria-hidden /> : <Button onClick={retry}>Try again</Button>}
        </div>
      </Bare>
    )
  }
  const title = here.route?.title ? `${here.route.title} · slop.tech` : "slop.tech"
  return (
    <>
      <title>{title}</title>
      <Page runtime={runtime} viewer={viewer.value} here={here} />
    </>
  )
}

export function App({ runtime }: { readonly runtime: AppRuntime }) {
  const [attempt, retry] = useReducer((previous: number) => previous + 1, 0)
  return <SessionPage key={attempt} runtime={runtime} retry={retry} />
}
