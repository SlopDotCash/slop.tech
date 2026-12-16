// spec/identity/index.md, "Story: Work as a team"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/review/index.md, "Story: Share a prototype with a client"; spec/approvals/index.md, "Story: Step up for anything risky"
import { Button } from "@repo/ui"
import { Stream } from "effect"
import { lazy, Suspense, useReducer } from "react"
import { useLive } from "./live.ts"
import { useHere } from "./location.ts"
import { Connect } from "./screens/public/Connect.tsx"
import { Home } from "./screens/public/Home.tsx"
import { Bare, NotFound, PageLoading, PublicLayout } from "./screens/public/PublicLayout.tsx"
import { Gallery, GalleryLink, OpeningExample } from "./screens/public/Showcase.tsx"
import { identity, viewer } from "./session.vibe"
import type { AppRuntime } from "./shell/watches.ts"

function ReloadPage() {
  return <Button variant="outline" onClick={() => window.location.reload()}>Reload page</Button>
}

function PageUnavailable() {
  const { route } = useHere()
  return (
    <div className="flex flex-wrap items-center justify-center gap-4 p-8">
      <ReloadPage />
      {route?.place === "example" ? <GalleryLink>All projects</GalleryLink> : null}
    </div>
  )
}

const SessionPage = lazy(() => import("./SessionPage.tsx").catch(() => ({ default: PageUnavailable })))
const WorkspaceTour = lazy(() => import("./shell/WorkspaceTour.tsx").catch(() => ({ default: () => null })))
const Guest = lazy(() => import("./screens/guest/Guest.tsx").catch(() => ({ default: PageUnavailable })))

export function App({ runtime }: { readonly runtime: AppRuntime }) {
  const { route } = useHere()
  if (route?.place === "example") {
    const { project } = route.params
    return (
      <>
        <title>{route.title + " · slop.tech"}</title>
        {!project ? (
          <PublicLayout place="example" viewer={undefined}>
            <div className="mx-auto max-w-6xl"><Gallery standalone /></div>
          </PublicLayout>
        )
          : project === "feed" || project === "cash" || project === "operator"
          ? <Suspense fallback={<OpeningExample back={GalleryLink} />}><Guest key={project} project={project} runtime={runtime} /></Suspense>
          : <NotFound viewer={undefined} />}
      </>
    )
  }
  return <Site runtime={runtime} />
}

function Site({ runtime }: { readonly runtime: AppRuntime }) {
  const here = useHere()
  const { route } = here
  const landing = route?.place === "home" || route?.place === "connect"
  const needsWorkspace = !landing && route?.place !== "review" && route?.place !== "reviewStop"
  const [check, checkAgain] = useReducer((previous: number) => previous + 1, 0)
  const session = useLive(runtime, landing ? `identity/${check}` : "unopened", () => landing ? identity : Stream.never)
  const account = useLive(runtime, needsWorkspace ? `viewer/${check}` : "unopened", () => needsWorkspace ? viewer : Stream.never)
  const title = route?.title ? `${route.title} · slop.tech` : "slop.tech"
  const current = landing ? session : account
  const user = current.kind === "value" ? current.value : undefined
  const tour = route?.place === "home" || route?.place === "start" || route?.place === "projects" || route?.place === "chat"
  return (
    <>
      <title>{title}</title>
      {landing ? (
        <PublicLayout place={route.place} viewer={user}>
          {route.place === "home" ? <Home runtime={runtime} person={user?.id} retryIdentity={session.kind === "failed" ? checkAgain : undefined} /> : <Connect agent={route.query.get("agent")} />}
        </PublicLayout>
      ) : (
        <Suspense fallback={
          <Bare>
            <PageLoading>{here.kept.person && route?.place === "signin" ? "Workspace" : route?.title}</PageLoading>
            {route?.place === "signin" ? <div className="mx-auto mt-6 max-w-3xl"><ReloadPage /></div> : null}
          </Bare>
        }>
          <SessionPage runtime={runtime} here={here} viewer={account} retry={checkAgain} />
        </Suspense>
      )}
      {tour && user?.workspaceTourPending ? (
        <Suspense fallback={null}><WorkspaceTour key={user.id} runtime={runtime} person={user.id} /></Suspense>
      ) : null}
    </>
  )
}
