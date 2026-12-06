// spec/web/index.md, "Story: Find and manage my projects"; spec/identity/index.md, "Story: Sign in and stay signed in"
import { Badge, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@repo/ui"
import { type ReactNode, useSyncExternalStore } from "react"
import { Icon } from "../Icon.tsx"
import { Link } from "../Link.tsx"
import { navigate } from "../location.ts"
import { to } from "../routes.ts"
import type { AppRuntime } from "../runtime.vibe"
import { signOut, type Viewer } from "../session.vibe"
import { connectionState, subscribeConnection } from "../transport.vibe"

function Connection() {
  const state = useSyncExternalStore(subscribeConnection, connectionState, connectionState)
  if (state === "connected") return null
  return (
    <Badge variant="warning" dot role="status" aria-live="polite">
      {state === "offline" ? "Offline" : "Reconnecting"}
    </Badge>
  )
}

function Avatar({ name }: { readonly name: string }) {
  const initials = name.split(/\s+/).map((part) => part[0] ?? "").slice(0, 2).join("").toUpperCase()
  return <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{initials}</span>
}

function AccountMenu({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const leave = async () => {
    await runtime.runPromise(signOut())
    navigate(to.home)
  }
  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={`${viewer.name}, your account`} className="rounded-full p-0.5 hover:bg-muted">
        <Avatar name={viewer.name} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          <span className="block font-medium text-foreground">{viewer.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{viewer.email}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void leave()}>Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

interface ShellProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly title?: ReactNode
  readonly tabs?: ReactNode
  readonly children: ReactNode
}

export function Shell({ runtime, viewer, title, tabs, children }: ShellProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-background pt-safe-top">
      <header className="flex min-h-14 shrink-0 items-center gap-2 border-b border-border bg-card px-3 py-2 md:gap-3 md:px-4">
        <Link to={to.projects} aria-label="slop.tech, your projects" className="flex items-center gap-2 rounded-md p-1.5 font-semibold tracking-tight text-foreground no-underline hover:bg-muted">
          <Icon name="brand" className="size-5.5" />
          {title === undefined ? <span>slop.tech</span> : null}
        </Link>
        {title === undefined ? null : <div className="flex min-w-0 flex-1 items-center gap-2">{title}</div>}
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <Connection />
          <AccountMenu runtime={runtime} viewer={viewer} />
        </div>
      </header>
      {tabs}
      <main id="view" className="flex-1 px-4 pt-6 pb-16 md:pt-8">{children}</main>
    </div>
  )
}
