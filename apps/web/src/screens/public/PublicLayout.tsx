// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/projects/index.md, "Story: Start a project from a prompt"
import { Button, EmptyState, Skeleton } from "@repo/ui"
import type { ReactNode } from "react"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { type Place, startHref, type StartReturn } from "../../routes.ts"
import type { Viewer } from "../../session.vibe"
import { to } from "../../shell/where.ts"

export function Bare({ children }: { readonly children: ReactNode }) {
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

export function PageLoading({ children = "Workspace" }: { readonly children?: string }) {
  return (
    <div role="status" aria-label={`Loading ${children}`} className="mx-auto flex w-full max-w-3xl flex-col gap-4 pt-6">
      <h1 className="text-lg font-semibold tracking-tight">{children}</h1>
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-1/2" />
    </div>
  )
}

interface PublicLayoutProps {
  readonly place: Place
  readonly viewer: Viewer | Pick<Viewer, "id"> | undefined
  readonly joining?: boolean
  readonly start?: StartReturn
  readonly children: ReactNode
}

export function PublicLayout({ place, viewer, joining, start, children }: PublicLayoutProps) {
  const member = viewer && "orgs" in viewer ? viewer : undefined
  const home = member ? to.home(member) : start ? startHref({ ...start, mode: "in" }) : "/signin?mode=in"
  const onboarding = member?.orgs.length === 0
  const hideNavAction = (place === "signin" || place === "start") && !joining
  return (
    <div className="flex min-h-dvh flex-col bg-background pt-safe-top">
      <header className="mx-auto flex w-full max-w-307 items-center gap-4 px-4 py-5 sm:px-6">
        <Link to="/" aria-label="slop.tech" className="flex items-center gap-2.5 text-[1.375rem] font-extrabold tracking-tighter text-foreground no-underline">
          <Icon name="brand" className="size-8" />
          <span>slop<span className="text-primary">.</span>tech</span>
        </Link>
        {hideNavAction ? null : (
          <nav aria-label="Site" className="ml-auto flex items-center gap-3 text-sm whitespace-nowrap sm:gap-5 sm:text-base">
            <Button asChild className="h-11 bg-foreground px-5 font-bold text-background hover:bg-primary hover:text-primary-foreground">
              {viewer ? (
                <Link to={home} kept={{ person: viewer.id }}>{onboarding ? "Continue setup" : "Open workspace"}</Link>
              ) : (
                <Link data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' data-quint="signIn" to={home}>Sign in</Link>
              )}
            </Button>
          </nav>
        )}
      </header>
      <main className="flex-1 overflow-x-clip px-4 pt-6 pb-16 sm:px-6">{children}</main>
    </div>
  )
}

export function NotFound({ viewer }: { readonly viewer: Viewer | undefined }) {
  return (
    <>
      <h1 className="sr-only">Not found</h1>
      <EmptyState title="Not found">
        <Link to={viewer ? to.home(viewer) : "/"}>{viewer ? "Your projects" : "Home"}</Link>
      </EmptyState>
    </>
  )
}
