// spec/web/index.md, "Story: Find and manage my projects"
import { Button } from "@repo/ui"
import type { ReactNode } from "react"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { to } from "../../routes.ts"
import type { Viewer } from "../../session.vibe"

interface PublicLayoutProps {
  readonly viewer: Viewer | undefined
  readonly signingIn?: boolean
  readonly children: ReactNode
}

export function PublicLayout({ viewer, signingIn = false, children }: PublicLayoutProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-background pt-safe-top">
      <header className="mx-auto flex w-full max-w-5xl items-center gap-4 px-4 py-3.5">
        <Link to={to.home} aria-label="slop.tech" className="flex items-center gap-2 px-1 py-0.5 font-semibold tracking-tight text-foreground no-underline">
          <Icon name="brand" className="size-5.5" />
          <span>slop.tech</span>
        </Link>
        <div className="ml-auto">
          {viewer ? (
            <Button asChild size="sm" variant="outline"><Link to={to.projects}>Your projects</Link></Button>
          ) : (
            <Button asChild size="sm"><Link to={to.signin} aria-current={signingIn ? "page" : undefined}>Sign in</Link></Button>
          )}
        </div>
      </header>
      <main className="flex-1 px-4 pt-6 pb-16">{children}</main>
    </div>
  )
}
