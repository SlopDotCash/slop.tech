// spec/web/index.md, "Every signed-in page of a paused account says it is paused and why"; spec/web/index.md, "Story: Find and manage my projects"; spec/identity/index.md, "Story: Sign in and stay signed in"; spec/web/index.md, "Story: Choose a plan and know what is left"; spec/web/index.md, "Story: Work with my teams"
import { Alert, Badge, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger, useToast } from "@repo/ui"
import { type ReactNode, useSyncExternalStore } from "react"
import { creditsLeft, switcherOf, teamsOf } from "../../gen/web.effect.vibe"
import { accountOf, pausedFor, spacesOf } from "../account.vibe"
import { Icon } from "../Icon.tsx"
import { Link } from "../Link.tsx"
import { useLive } from "../live.ts"
import { navigate, useOnPricing } from "../location.ts"
import { type Place, to } from "../routes.ts"
import { attempt } from "../run.ts"
import type { AppRuntime } from "../runtime.vibe"
import { spaceChoices } from "../screens/account/words.ts"
import { leftSaid } from "../screens/project/words.ts"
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

export function Avatar({ name }: { readonly name: string }) {
  const initials = name.split(/\s+/).map((part) => part[0] ?? "").slice(0, 2).join("").toUpperCase()
  return <span aria-hidden className="inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-accent text-xs font-semibold text-accent-foreground">{initials}</span>
}

const accountPlaces: ReadonlyArray<readonly [Place, string]> = [["billing", "Plan and billing"], ["people", "People"], ["settings", "Settings"], ["help", "Help"]]

function CallsLeft({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const live = useLive(runtime, `account/${viewer.id}`, () => accountOf(viewer.id))
  if (live.kind !== "value") return null
  return (
    <Link to={to.place("billing")} className="rounded-md px-1.5 py-1 text-sm whitespace-nowrap text-muted-foreground no-underline tabular-nums hover:bg-muted hover:text-foreground sm:px-2">
      {leftSaid(creditsLeft(live.value.account))}
    </Link>
  )
}

function AccountMenu({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const spaces = useLive(runtime, `spaces/${viewer.id}`, () => spacesOf(viewer.id))
  const memberships = spaces.kind === "value" ? spaces.value : []
  const choices = spaceChoices([...memberships.filter((space) => !space.team), ...teamsOf([...memberships])], (space) => space.team ? space.name : "Just me")
  const switcher = switcherOf([...memberships])
  const { toast, clear } = useToast()
  const leave = async () => {
    const outcome = await attempt(runtime, signOut())
    if (outcome.kind === "failed") return toast({ title: outcome.error?.reason ?? "Could not confirm sign-out. Try again.", variant: "danger" })
    clear()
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
        {switcher.length > 0 ? (
          <>
            <DropdownMenuLabel>Show the projects of</DropdownMenuLabel>
            {switcher.map((org) => (
              <DropdownMenuItem key={org} onSelect={() => navigate(to.team(org))}>
                <span className="max-w-64 break-all whitespace-normal">
                  {choices.find(({ space }) => space.team ? space.org === org : org === "")?.label ?? "Just me"}
                </span>
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
          </>
        ) : null}
        {accountPlaces.map(([place, label]) => <DropdownMenuItem key={place} onSelect={() => navigate(to.place(place))}>{label}</DropdownMenuItem>)}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void leave()}>Sign out</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function Paused({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const live = useLive(runtime, `paused/${viewer.id}`, () => pausedFor(viewer.id))
  if (live.kind !== "value" || live.value === "") return null
  return (
    <Alert variant="destructive" className="m-3 flex flex-wrap items-center gap-x-3 gap-y-1 md:mx-4">
      <span className="grow">{`Your account is paused: ${live.value}`}</span>
      <Link to={to.place("help")}>Contact support</Link>
    </Alert>
  )
}

interface ShellProps {
  readonly runtime: AppRuntime
  readonly viewer: Viewer
  readonly title?: ReactNode
  readonly center?: ReactNode
  readonly actions?: ReactNode
  readonly full?: boolean
  readonly children: ReactNode
}

export function Shell({ runtime, viewer, title, center, actions, full = false, children }: ShellProps) {
  const pricing = useOnPricing()
  return (
    <div className={full ? "flex h-dvh flex-col bg-background pt-safe-top" : "flex min-h-dvh flex-col bg-background pt-safe-top"}>
      <header className="flex min-h-14 shrink-0 flex-wrap items-center gap-2 border-b border-border bg-card px-3 py-2 md:flex-nowrap md:gap-3 md:px-4 [@media(max-height:30rem)]:gap-y-1 [@media(max-height:30rem)]:py-1">
        <Link to={to.projects} aria-label="slop.tech, your projects" className="flex items-center gap-1 rounded-md p-1.5 font-semibold tracking-tight text-foreground no-underline hover:bg-muted">
          {title === undefined ? null : <Icon name="back" />}
          <Icon name="brand" className="size-5.5" />
          {title === undefined ? <span className="pl-1">slop.tech</span> : null}
        </Link>
        {title === undefined ? null : <div className="flex min-w-28 flex-1 items-center gap-1 md:min-w-0 md:flex-none">{title}</div>}
        {center === undefined ? null : <div className="order-last flex w-full flex-wrap items-center justify-center gap-2 min-[32rem]:justify-between md:order-none md:w-auto md:flex-1 md:justify-center">{center}</div>}
        <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
          {actions}
          <Connection />
          {pricing ? <Link to={to.place("billing")} className="text-sm text-muted-foreground hover:text-foreground">Plan and billing</Link> : <CallsLeft runtime={runtime} viewer={viewer} />}
          <AccountMenu runtime={runtime} viewer={viewer} />
        </div>
      </header>
      <Paused runtime={runtime} viewer={viewer} />
      <main id="view" className={full ? "flex min-h-56 flex-1 flex-col" : "flex-1 px-4 pt-6 pb-16 md:pt-8"}>{children}</main>
    </div>
  )
}
