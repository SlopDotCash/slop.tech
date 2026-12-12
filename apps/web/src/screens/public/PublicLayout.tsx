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
      <header className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 py-3.5">
        <Link to="/" aria-label="slop.tech" className="flex items-center gap-2 px-1 py-0.5 font-semibold tracking-tight text-foreground no-underline">
          <Icon name="brand" className="size-5.5" />
          <span>slop.tech</span>
        </Link>
        {hideNavAction ? null : (
          <nav aria-label="Site" className="ml-auto flex items-center gap-3 text-sm whitespace-nowrap sm:gap-5 sm:text-base">
            <Button asChild size="sm">
              <Link to={home ?? "/signin?mode=in"} aria-current={home === undefined && place === "signin" && signinMode !== "join" ? "page" : undefined}>
                {home === undefined ? "Sign in" : onboarding ? "Continue setup" : "Open workspace"}
              </Link>
            </Button>
          </nav>
        )}
      </header>
      <main className="flex-1 px-4 pt-6 pb-16">{children}</main>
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
