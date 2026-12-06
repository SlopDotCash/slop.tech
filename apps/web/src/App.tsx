// spec/web/index.md, "Story: Find and manage my projects"; spec/identity/index.md, "Story: Sign in and stay signed in"
import { EmptyState, Skeleton, Toaster, ToastProvider } from "@repo/ui"
import { Effect, Stream } from "effect"
import { Link } from "./Link.tsx"
import { useLive } from "./live.ts"
import { navigate, useHere } from "./location.ts"
import { type Route, titleOf, to } from "./routes.ts"
import type { AppRuntime } from "./runtime.vibe"
import { ProjectFrame } from "./screens/project/ProjectFrame.tsx"
import { Projects } from "./screens/projects/Projects.tsx"
import { Home } from "./screens/public/Home.tsx"
import { PublicLayout } from "./screens/public/PublicLayout.tsx"
import { SignIn } from "./screens/public/SignIn.tsx"
import { type Viewer, viewer as viewerStream } from "./session.vibe"
import { Shell } from "./shell/Shell.tsx"

function Redirect({ runtime, to: target }: { readonly runtime: AppRuntime; readonly to: string }) {
  useLive(runtime, `redirect${target}`, () => Stream.fromEffect(Effect.sync(() => navigate(target, { replace: true }))))
  return null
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

function Page({ runtime, viewer, route }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly route: Route }) {
  const signIn = <PublicLayout viewer={undefined} signingIn><SignIn runtime={runtime} onEntered={() => navigate(to.projects, { replace: true })} /></PublicLayout>
  switch (route.kind) {
    case "home":
      return <PublicLayout viewer={viewer}><Home runtime={runtime} viewer={viewer} /></PublicLayout>
    case "signin":
      return viewer ? <Redirect runtime={runtime} to={to.projects} /> : signIn
    case "projects":
      return viewer ? <Shell runtime={runtime} viewer={viewer}><Projects runtime={runtime} viewer={viewer} shelf={route.shelf} /></Shell> : signIn
    case "project":
      return viewer ? <ProjectFrame key={route.project} runtime={runtime} viewer={viewer} project={route.project} tab={route.tab} /> : signIn
    case "notFound":
      return (
        <PublicLayout viewer={viewer}>
          <h1 className="sr-only">Not found</h1>
          <EmptyState title="There is nothing at this address">
            <Link to={viewer ? to.projects : to.home}>{viewer ? "Your projects" : "Home"}</Link>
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
  const { route } = useHere()
  const viewer = useLive(runtime, "viewer", () => viewerStream)
  const title = titleOf(route)
  return (
    <ToastProvider>
      <title>{title ? `${title} · slop.tech` : "slop.tech"}</title>
      {viewer.kind === "waiting" ? <Loading /> : <Page runtime={runtime} viewer={viewer.kind === "value" ? viewer.value : undefined} route={route} />}
      <Toaster position="bottom-center" />
    </ToastProvider>
  )
}
