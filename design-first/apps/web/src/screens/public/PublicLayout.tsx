// spec/web/index.md, "Story: Find and manage my projects"; spec/web/index.md, "Story: Choose a plan and know what is left"
import { Button } from "@repo/ui"
import type { ReactNode } from "react"
import type { PaidPlan } from "../../../gen/billing__prices.ts"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { to } from "../../routes.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { Paused } from "../../shell/Shell.tsx"

interface PublicLayoutProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer | undefined
  readonly signingIn?: boolean
  readonly plan?: PaidPlan | undefined
  readonly children: ReactNode
}

export function PublicLayout({ runtime, viewer, signingIn = false, plan, children }: PublicLayoutProps) {
  const pricing = plan ? to.chosen(plan) : to.place("pricing")
  return (
    <div className="flex min-h-dvh flex-col bg-background pt-safe-top">
      <header className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 py-3.5">
        <Link to={to.home} aria-label="slop.tech" className="flex items-center gap-2 px-1 py-0.5 font-semibold tracking-tight text-foreground no-underline">
          <Icon name="brand" className="size-5.5" />
          <span>slop.tech</span>
        </Link>
        <div className="ml-auto flex items-center gap-2">
          <Link to={pricing} className="rounded-md px-2 py-1 text-sm text-muted-foreground no-underline hover:text-foreground">Pricing</Link>
          {viewer ? (
            <Button asChild size="sm" variant="outline"><Link to={to.projects}>Your projects</Link></Button>
          ) : signingIn ? null : (
            <Button asChild size="sm"><Link to={to.signin}>Sign in</Link></Button>
          )}
        </div>
      </header>
      {viewer ? <Paused runtime={runtime} viewer={viewer} /> : null}
      <main className="flex-1 px-4 pt-6 pb-16">{children}</main>
      <footer className="mx-auto flex w-full max-w-5xl gap-4 px-4 py-6 text-sm text-muted-foreground">
        <Link to={pricing} className="text-muted-foreground no-underline hover:text-foreground">Pricing</Link>
        <Link to={to.place("privacy")} className="text-muted-foreground no-underline hover:text-foreground">Privacy</Link>
      </footer>
    </div>
  )
}
