// spec/identity/index.md, "Story: Work as a team"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/review/index.md, "Story: Share a prototype with a client"; spec/approvals/index.md, "Story: Step up for anything risky"
import { Button, Spinner } from "@repo/ui"
import { Stream } from "effect"
import { lazy, type ReactNode, Suspense, useReducer } from "react"
import { loadHomeDraft } from "./attachments.ts"
import { firstOpenWorkspace } from "./frames.vibe"
import { Icon } from "./Icon.tsx"
import { Link } from "./Link.tsx"
import { useLive } from "./live.ts"
import { type Here, type Kept, navigate, useHere } from "./location.ts"
import { approvalTarget, isConsentRoute, projectReturn, type Route } from "./routes.ts"
import { ApproveScreen } from "./screens/approve/ApproveScreen.tsx"
import { Closed } from "./screens/public/Closed.tsx"
import { deviceCode } from "./screens/public/code.ts"
import { Connect } from "./screens/public/Connect.tsx"
import { Consent } from "./screens/public/Consent.tsx"
import { BadCode, Device, EnterCode } from "./screens/public/Device.tsx"
import { Home } from "./screens/public/Home.tsx"
import { Pricing } from "./screens/public/Pricing.tsx"
import { NotFound, PublicLayout } from "./screens/public/PublicLayout.tsx"
import { InviteBanner, type Mode, SignIn } from "./screens/public/SignIn.tsx"
import { Gallery } from "./screens/public/Showcase.tsx"
import { Start } from "./screens/public/Start.tsx"
import { ReviewScreen, StopReviewEmails } from "./screens/review/ReviewScreen.tsx"
import { type Viewer, viewer as viewerStream } from "./session.vibe"
import { Settle } from "./Settle.tsx"
import type { AppRuntime } from "./shell/watches.ts"
import { to } from "./shell/where.ts"

const modeOf = (route: Route): Mode => (route.query.get("mode") === "join" ? "join" : "in")

function WorkspaceLoading() {
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-8">
      <Spinner aria-hidden />
      <h1 className="text-sm font-medium">Loading workspace…</h1>
    </div>
  )
}

function WorkspaceHome({ runtime, viewer, kept, signin = false }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly kept: Kept; readonly signin?: boolean }) {
  const ids = viewer.orgs.map(({ id }) => id)
  const [revision, retry] = useReducer((prior: boolean) => !prior, false)
  const choice = useLive(runtime, `home/${viewer.id}/${ids.join("/")}/${revision}`, () => Stream.fromEffect(firstOpenWorkspace(viewer.id, ids)))
  if (choice.kind === "waiting") return <WorkspaceLoading />
  if (choice.kind === "failed" || choice.value.kind === "unavailable") {
    return <Bare><h1>Could not check your organizations.</h1><Button onClick={retry}>Try again</Button><Link to="/account/closed">Organization recovery</Link></Bare>
  }
  const org = choice.value.kind === "open" ? choice.value.org : undefined
  if (signin) {
    const home = org ? to.org(org) : ids.length ? "/account/closed" : "/start"
    return <><WorkspaceLoading /><Settle runtime={runtime} id={`home${home}`} facts={() => Stream.make({ home })} /></>
  }
  if (!org) return <Bare><Closed runtime={runtime} viewer={viewer} /></Bare>
  const selected = { ...viewer, orgs: [...viewer.orgs.filter((item) => item.id === org), ...viewer.orgs.filter((item) => item.id !== org)] }
  return <PublicLayout place="home" signinMode={null} viewer={selected}><Home runtime={runtime} viewer={selected} kept={kept} /></PublicLayout>
}

function SignInPage({ runtime, viewer, route, kept }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly route: Route; readonly kept: Kept }) {
  if (isConsentRoute(route)) return <Consent key={`${viewer?.id}/${route.query}`} runtime={runtime} viewer={viewer} query={route.query} />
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
          key={`${viewer.id}/${invite}`}
          runtime={runtime}
          inviteId={invite}
          viewer={viewer}
          onAccepted={(orgId) => navigate(to.org(orgId), { replace: true })}
        />
      </div>
    )
  }
  if (viewer) return <WorkspaceHome runtime={runtime} viewer={viewer} kept={kept} signin />
  const mode = modeOf(route)
  const entered = () => {
    if (!invite && mode === "join") navigate("/start", { replace: true, kept })
  }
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

function WorkspaceUnavailable() {
  return (
    <Bare>
      <div className="flex flex-col items-center gap-4 p-8 text-center" role="alert">
        <h1 className="text-lg font-semibold">Could not load the workspace</h1>
        <p className="text-sm text-muted-foreground">Check your connection and reload this page to get the latest version.</p>
        <Button onClick={() => window.location.reload()}>Reload workspace</Button>
      </div>
    </Bare>
  )
}

const Workspace = lazy(() => import("./Workspace.tsx").catch(() => ({ default: WorkspaceUnavailable })))

function BarePage({ runtime, viewer, route, signIn }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly route: Route; readonly signIn: ReactNode }) {
  if (route.place === "closed") {
    return <Bare>{viewer ? <Closed runtime={runtime} viewer={viewer} closedOrg={route.query.get("org") ?? undefined} /> : signIn}</Bare>
  }
  if (route.place === "review") {
    return <Bare><ReviewScreen runtime={runtime} link={route.params.link ?? ""} /></Bare>
  }
  if (route.place === "approve") {
    return <Bare>{viewer ? <ApproveScreen key={`${viewer.id}/${route.params.ask}/${route.query}`} runtime={runtime} viewer={viewer} target={approvalTarget(route)} /> : signIn}</Bare>
  }
  return <Bare>{route.who === "person" && !viewer ? signIn : <NotFound viewer={viewer} />}</Bare>
}

function Page({ runtime, viewer, here }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly here: Here }) {
  const route = here.route
  if (route === undefined) return <PublicLayout place="home" signinMode={null} viewer={viewer}><NotFound viewer={viewer} /></PublicLayout>
  const signIn = <SignIn runtime={runtime} mode="in" kept={here.kept} returnTo={approvalTarget(route) ?? projectReturn(route)} onEntered={() => undefined} />
  if (route.shell === "bare") return <BarePage runtime={runtime} viewer={viewer} route={route} signIn={signIn} />
  const inOnboarding = viewer !== undefined && (
    route.place === "start" ||
    (viewer.orgs.length === 0 && (route.place === "home" || route.shell === "org" || route.shell === "project"))
  )
  if (inOnboarding) {
    return (
      <PublicLayout place="start" signinMode={null} viewer={viewer}>
        <Start runtime={runtime} viewer={viewer} agent={route.query.get("agent")} step={route.query.get("step")} org={route.query.get("org")} kept={here.kept} />
      </PublicLayout>
    )
  }
  if (route.place === "home" && viewer) return <WorkspaceHome runtime={runtime} viewer={viewer} kept={here.kept} />
  if (route.shell !== "public" && viewer) return (
    <Suspense fallback={<Bare><WorkspaceLoading /></Bare>}>
      <Workspace runtime={runtime} viewer={viewer} route={route} here={here} />
    </Suspense>
  )
  const layout = (page: ReactNode) => <PublicLayout place={route.place} signinMode={route.query.get("mode")} viewer={viewer}>{page}</PublicLayout>
  return layout(route.who === "person" ? signIn : <PublicPage runtime={runtime} viewer={viewer} route={route} here={here} />)
}

function SessionPage({ runtime, retry }: { readonly runtime: AppRuntime; readonly retry: () => void }) {
  const viewer = useLive(runtime, "viewer", () => viewerStream)
  const here = useHere()
  const publicFallback = viewer.kind === "failed" && (here.route?.place === "pricing" ||
    (here.route?.place === "home" && !loadHomeDraft().person && !here.kept.person))
  if (publicFallback) return <Page runtime={runtime} viewer={undefined} here={{ ...here, kept: {} }} />
  if (viewer.kind === "waiting" || viewer.kind === "failed") {
    const waiting = viewer.kind === "waiting"
    return (
      <Bare>
        <div className="flex flex-col items-center gap-4 p-8 text-center" role={waiting ? "status" : "alert"}>
          <h1 className="text-sm font-medium text-muted-foreground">
            {waiting ? "Checking your session" : viewer.error?.reason ?? "Could not check your session."}
          </h1>
          {waiting ? <Spinner aria-hidden /> : <Button onClick={retry}>Try again</Button>}
          {!waiting && here.route?.place === "home" ? <Link to="/examples">Explore projects</Link> : null}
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

const Guest = lazy(() => import("./screens/guest/Guest.tsx"))

export function App({ runtime }: { readonly runtime: AppRuntime }) {
  const [attempt, retry] = useReducer((previous: number) => previous + 1, 0)
  const { route, hash } = useHere()
  if (route?.place === "reviewStop") {
    return <Bare><title>{route.title + " · slop.tech"}</title><StopReviewEmails runtime={runtime} hash={hash} /></Bare>
  }
  if (route?.place === "example") {
    const { project } = route.params
    return (
      <>
        <title>{route.title + " · slop.tech"}</title>
        {!project ? (
          <PublicLayout place="example" signinMode={null} viewer={undefined}>
            <div className="mx-auto max-w-6xl"><Gallery standalone /></div>
          </PublicLayout>
        )
          : project === "feed" || project === "cash" || project === "operator"
          ? <Suspense fallback={<Spinner />}><Guest key={project} project={project} /></Suspense>
          : <NotFound viewer={undefined} />}
      </>
    )
  }
  return <SessionPage key={attempt} runtime={runtime} retry={retry} />
}
