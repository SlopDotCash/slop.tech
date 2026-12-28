// spec/identity/index.md, "Story: Work as a team"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/review/index.md, "Story: Share a prototype with a client"; spec/approvals/index.md, "Story: Step up for anything risky"
import { Button } from "@repo/ui"
import { Stream } from "effect"
import { lazy, type ReactNode, Suspense, useReducer } from "react"
import { firstOpenWorkspace } from "./frames.vibe"
import { Link } from "./Link.tsx"
import { type Live, useLive } from "./live.ts"
import { type Here, navigate } from "./location.ts"
import { approvalTarget, awaited, isConsentRoute, projectReturn, requestedAgent, type Route, startHref, startReturn } from "./routes.ts"
import { ApproveScreen } from "./screens/approve/ApproveScreen.tsx"
import { Closed } from "./screens/public/Closed.tsx"
import { deviceCode } from "./screens/public/code.ts"
import { Consent } from "./screens/public/Consent.tsx"
import { Device, EnterCode } from "./screens/public/Device.tsx"
import { Pricing, UsageEstimator } from "./screens/public/Pricing.tsx"
import { Bare, NotFound, PageLoading, PublicLayout } from "./screens/public/PublicLayout.tsx"
import { InviteBanner, type Mode, SignIn } from "./screens/public/SignIn.tsx"
import { Start } from "./screens/public/Start.tsx"
import { ReviewScreen, StopReviewEmails } from "./screens/review/ReviewScreen.tsx"
import type { SignInRefused, Viewer } from "./session.vibe"
import { Settle } from "./Settle.tsx"
import type { AppRuntime } from "./shell/watches.ts"
import { to } from "./shell/where.ts"

const modeOf = (route: Route): Mode => (route.query.get("mode") === "join" ? "join" : "in")

function WorkspaceHome({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const ids = viewer.orgs.map(({ id }) => id)
  const [revision, retry] = useReducer((prior: boolean) => !prior, false)
  const choice = useLive(runtime, `home/${viewer.id}/${ids.join("/")}/${revision}`, () => Stream.fromEffect(firstOpenWorkspace(viewer.id, ids, "open")))
  if (choice.kind === "waiting") return <PageLoading />
  if (choice.kind === "failed" || choice.value.kind === "unavailable") {
    return (
      <div className="mx-auto flex max-w-md flex-col gap-4 pt-8">
        <h1 role="alert" className="font-semibold text-destructive">Could not check your organizations.</h1>
        <Button onClick={retry}>Try again</Button>
        <Link to="/account/closed">Organization recovery</Link>
      </div>
    )
  }
  const org = choice.value.kind === "open" ? choice.value.org : undefined
  const home = org ? to.org(org) : ids.length ? "/account/closed" : "/start"
  return <><PageLoading /><Settle runtime={runtime} id={`home${home}`} facts={() => Stream.make({ home })} /></>
}

function SignInPage({ runtime, viewer, route, checking }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly route: Route; readonly checking: boolean }) {
  if (isConsentRoute(route)) return <Consent key={`${viewer?.id}/${route.query}`} runtime={runtime} viewer={viewer} query={route.query} />
  const codes = [...route.query.getAll("user_code"), ...route.query.getAll("code")]
  const back = route.query.get("back")
  const invite = route.query.get("invite")
  if (codes.length > 0) {
    const code = codes.length === 1 ? deviceCode(codes[0] ?? "") : undefined
    return code ? <Device key={code} runtime={runtime} viewer={viewer} code={code} back={back} /> : <EnterCode back={back} rejected />
  }
  if (route.query.get("device") !== null) return <EnterCode back={back} />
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
  if (viewer) return <WorkspaceHome runtime={runtime} viewer={viewer} />
  const mode = modeOf(route)
  const entered = () => {
    if (!invite && mode === "join") navigate("/start", { replace: true })
  }
  return <SignIn runtime={runtime} mode={mode} checking={checking} invite={invite} returnTo={mode === "in" ? "/signin?mode=in" : undefined} onEntered={entered} />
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
    return <Bare>{viewer ? <Closed runtime={runtime} viewer={viewer} closedOrg={route.query.get("org") ?? undefined} agent={requestedAgent(route.query)} /> : signIn}</Bare>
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
  if (route === undefined) return <PublicLayout place="home" viewer={viewer}><NotFound viewer={viewer} /></PublicLayout>
  const signIn = <SignIn runtime={runtime} mode="in" returnTo={approvalTarget(route) ?? projectReturn(route)} onEntered={() => undefined} />
  if (route.shell === "bare") return <BarePage runtime={runtime} viewer={viewer} route={route} signIn={signIn} />
  if (route.place === "start" || (viewer?.orgs.length === 0 && (route.shell === "org" || route.shell === "project"))) {
    const target = startReturn(route)
    if (!target) return (
      <Bare>
        <div className="mx-auto flex max-w-md flex-col items-start gap-4 pt-8">
          <h1 className="text-2xl font-semibold tracking-tight">Invalid organization link</h1>
          <Button asChild variant="outline"><Link to="/">Back to Home</Link></Button>
        </div>
      </Bare>
    )
    const mode = target.mode ?? "join"
    return (
      <PublicLayout place="start" viewer={viewer} joining={!viewer && mode === "join"} start={target}>
        {viewer
          ? <Start key={viewer.id} runtime={runtime} viewer={viewer} destination={target} />
          : <SignIn key={startHref(target)} runtime={runtime} mode={mode} returnTo={target} onEntered={() => undefined} />}
      </PublicLayout>
    )
  }
  if (route.shell !== "public" && viewer) return (
    <Suspense fallback={<Bare><PageLoading>{route.title}</PageLoading></Bare>}>
      <Workspace runtime={runtime} viewer={viewer} route={route} here={here} />
    </Suspense>
  )
  const layout = (page: ReactNode) => <PublicLayout place={route.place} viewer={viewer}>{page}</PublicLayout>
  if (route.place !== "pricing") return layout(signIn)
  const cadence = route.query.get("cadence") === "year" ? "year" : "month"
  const path = (annual: boolean) => annual ? route.pattern + "?cadence=year" : route.pattern
  if (route.pattern !== "/pricing/usage") return layout(<Pricing viewer={viewer} cadence={cadence} onCadence={(value) => navigate(path(value === "year"), { replace: true })} />)
  return layout(<UsageEstimator
    viewer={viewer}
    cadence={cadence}
    estimate={here.kept.estimate}
    initialUsage={here.kept.usage}
    onChange={(estimate, usage) => navigate(path(estimate.cadence === "year"), { replace: true, kept: { estimate, usage } })}
  />)
}

export default function SessionPage({ runtime, here, viewer, retry }: {
  readonly runtime: AppRuntime
  readonly here: Here
  readonly viewer: Live<Viewer | undefined, SignInRefused>
  readonly retry: () => void
}) {
  const { route } = here
  const place = route?.place
  const plainSignIn = route?.place === "signin" && awaited(route, here.hash)?.fact === "home" && !route.query.has("invite")
  const workspace = plainSignIn && here.kept.person
  if (route?.place === "signin" && (viewer.kind === "value" || (plainSignIn && !workspace))) {
    const member = viewer.kind === "value" ? viewer.value : undefined
    return (
      <PublicLayout place={route.place} viewer={member} joining={!member && plainSignIn && modeOf(route) === "join"}>
        <SignInPage runtime={runtime} route={route} viewer={member} checking={viewer.kind !== "value"} />
        {viewer.kind === "failed" ? (
          <div role="alert" className="mx-auto mt-4 flex max-w-sm items-center justify-between gap-4 text-sm">
            {viewer.error?.reason ?? "Could not check your session."}
            <Button onClick={retry}>Try again</Button>
          </div>
        ) : null}
      </PublicLayout>
    )
  }
  if (place === "reviewStop") return <Bare><StopReviewEmails runtime={runtime} hash={here.hash} /></Bare>
  if (viewer.kind !== "value" && place !== "pricing" && place !== "review") {
    return (
      <Bare>
        {viewer.kind === "waiting" ? <PageLoading>{workspace ? "Workspace" : route?.title}</PageLoading> : (
          <div className="flex flex-col items-center gap-4 p-8 text-center" role="alert">
            <h1 className="text-sm font-medium text-muted-foreground">{viewer.error?.reason ?? "Could not check your session."}</h1>
            <Button onClick={retry}>Try again</Button>
          </div>
        )}
      </Bare>
    )
  }
  return <Page runtime={runtime} viewer={viewer.kind === "value" ? viewer.value : undefined} here={here} />
}
