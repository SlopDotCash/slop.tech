// spec/handoff/index.md, "Story: Connect the agent I already use"
import { Button, EmptyState } from "@repo/ui"
import type { ReactNode } from "react"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import type { Place } from "../../routes.ts"
import type { Viewer } from "../../session.vibe"
import { to } from "../../shell/where.ts"

interface PublicLayoutProps {
  readonly place: Place
  readonly signinMode: string | null
  readonly viewer: Viewer | undefined
  readonly children: ReactNode
}

export function PublicLayout({ place, signinMode, viewer, children }: PublicLayoutProps) {
  const home = viewer === undefined ? undefined : to.home(viewer)
  const onboarding = viewer !== undefined && viewer.orgs.length === 0
  const hideNavAction = viewer !== undefined && (place === "start" || (onboarding && place === "home"))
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
              <Link to={home ?? "/signin?mode=in"} aria-current={home === undefined && place === "signin" && signinMode !== "join" ? "page" : undefined}>
                {home === undefined ? "Sign in" : onboarding ? "Continue setup" : "Open workspace"}
              </Link>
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
