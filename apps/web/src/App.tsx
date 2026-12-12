// spec/identity/index.md, "Story: Work as a team"; spec/handoff/index.md, "Story: Connect the agent I already use"; spec/projects/index.md, "Story: Start a project from a prompt"; spec/review/index.md, "Story: Share a prototype with a client"; spec/approvals/index.md, "Story: Step up for anything risky"
import { Button, Spinner } from "@repo/ui"
import { Stream } from "effect"
import { lazy, Suspense, useReducer } from "react"
import { useLive } from "./live.ts"
import { useHere } from "./location.ts"
import { Connect } from "./screens/public/Connect.tsx"
import { Home } from "./screens/public/Home.tsx"
import { NotFound, PublicLayout } from "./screens/public/PublicLayout.tsx"
import { Gallery } from "./screens/public/Showcase.tsx"
import { identity, viewer } from "./session.vibe"
import type { AppRuntime } from "./shell/watches.ts"

function PageUnavailable() {
  return <div className="flex justify-center p-8"><Button onClick={() => window.location.reload()}>Reload page</Button></div>
}

const SessionPage = lazy(() => import("./SessionPage.tsx").catch(() => ({ default: PageUnavailable })))
const Guest = lazy(() => import("./screens/guest/Guest.tsx"))

export function App({ runtime }: { readonly runtime: AppRuntime }) {
  const [attempt, retry] = useReducer((previous: number) => previous + 1, 0)
  const { route } = useHere()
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
  return <Site key={attempt} runtime={runtime} retry={retry} />
}

function Site({ runtime, retry }: { readonly runtime: AppRuntime; readonly retry: () => void }) {
  const session = useLive(runtime, "identity", () => identity)
  const here = useHere()
  const { route, kept } = here
  const person = session.kind === "value" ? session.value : undefined
  const landing = route?.place === "home" || route?.place === "connect"
  const needsWorkspace = !!person && !landing && route?.place !== "review"
  const account = useLive(runtime, needsWorkspace ? `viewer/${person}` : "unopened", () => needsWorkspace ? viewer : Stream.never)
  const title = route?.title ? `${route.title} · slop.tech` : "slop.tech"
  if (landing) {
    return (
      <PublicLayout place={route.place} signinMode={null} viewer={person ? { id: person } : undefined}>
        <title>{title}</title>
        {route.place === "home" ? <Home runtime={runtime} person={person} kept={kept} /> : <Connect agent={route.query.get("agent")} />}
      </PublicLayout>
    )
  }
  const access = session.kind !== "value" ? session : needsWorkspace ? account : { kind: "value" as const, value: undefined }
  return (
    <>
      <title>{title}</title>
      <Suspense fallback={<Spinner />}>
        <SessionPage runtime={runtime} here={here} viewer={access} retry={retry} />
      </Suspense>
    </>
  )
}
