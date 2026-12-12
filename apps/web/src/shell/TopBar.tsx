// spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"
import { Badge, Button, cn } from "@repo/ui"
import { type ReactNode, useSyncExternalStore } from "react"
import type { MeterFrame, WaitingFrame } from "../frames.vibe"
import { Icon } from "../Icon.tsx"
import { Link } from "../Link.tsx"
import { spine } from "../routes.ts"
import { connectionState, subscribeConnection } from "../transport.vibe"
import { AccountMenu } from "./Account.tsx"
import { Menu, MenuLink, MenuSeparator } from "./Menu.tsx"
import { may } from "./may.ts"
import { MeterAmount } from "./meter/Meter.tsx"
import type { Frame } from "./watches.ts"
import { to, type Where } from "./where.ts"

interface TopBarProps {
  readonly where: Where
  readonly railId: string
  readonly meter: MeterFrame | undefined
  readonly waiting: Frame<WaitingFrame>
  readonly openRunning: () => void
  readonly openBell: () => void
}

function ConnectionIndicator() {
  const state = useSyncExternalStore(subscribeConnection, connectionState, connectionState)
  if (state === "connected") return null
  return (
    <Badge variant="warning" dot role="status" aria-live="polite">
      {state === "offline" ? "Offline" : "Reconnecting"}
    </Badge>
  )
}

function Right({ where, meter, waiting, openBell, extra }: Pick<TopBarProps, "where" | "meter" | "waiting" | "openBell"> & { readonly extra?: ReactNode }) {
  const count = waiting.kind === "value" ? waiting.value.waiting.length : undefined
  const words = count !== undefined ? `${count} waiting on you` : waiting.kind !== "failed" ? "Waiting on you" : waiting.trouble === "broken" ? "Waiting on you could not load" : "Waiting on you is not shown"
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1.5">
      <ConnectionIndicator />
      {extra}
      {meter && may(where.orgFrame?.role, "billing") ? <MeterAmount meter={meter} to={to.orgPlace(where.org, "billing")} /> : null}
      {may(where.orgFrame?.role, "build") ? <Button variant="ghost" size="icon" aria-label={words} title={words} onClick={openBell} className="relative gap-0.5">
        <Icon name="bell" />
        {count ? <span className="text-xs text-warn tabular-nums">{count}</span> : null}
        {waiting.kind === "failed" ? <span aria-hidden className="text-xs text-destructive">!</span> : null}
      </Button> : null}
      <AccountMenu where={where} />
    </div>
  )
}

function RailButton({ railId }: { readonly railId: string }) {
  return (
    <button type="button" popoverTarget={railId} aria-label="Menu" className="inline-flex rounded-md p-1.5 hover:bg-muted lg:hidden">
      <Icon name="menu" />
    </button>
  )
}

const bar = "flex min-h-14 shrink-0 items-center gap-1 border-b border-border bg-card px-2 py-2 md:gap-3 md:px-4"

export function TopBar(props: TopBarProps) {
  const { where, railId, openRunning } = props
  const { route, project, org } = where
  if (route.shell !== "project" || project === undefined) {
    const fallbackOrgName = where.viewer.orgs.find((o) => o.id === where.org)?.name ?? route.title
    const title = route.place === "projects" ? (where.orgFrame?.name || fallbackOrgName) : route.place === "settings" && project ? `${project.name} settings` : route.title
    return (
      <header className={bar}>
        <RailButton railId={railId} />
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight">{title}</h1>
        <Right {...props} />
      </header>
    )
  }
  const others = (where.projects ?? []).filter((p) => p.id !== project.id)
  const running = project.running > 0 ? (
    <Button variant="outline" size="sm" onClick={openRunning} aria-label={`${project.running} running`} title={`${project.running} running`}>
      <span aria-hidden className="size-2 rounded-full bg-info motion-safe:animate-pulse" />
      <span className="tabular-nums">{project.running}</span>
      <span className="hidden md:inline">running</span>
    </Button>
  ) : null
  return (
    <header className={bar}>
      <RailButton railId={railId} />
      <h1 className="sr-only">{project.name} · {route.title}</h1>
      <div className="flex min-w-0 flex-1 md:hidden">
        <Menu label={`${project.name}, switch project`} side="left" buttonClassName="max-w-full px-1.5 py-1 font-semibold" button={<><span className="truncate">{project.name}</span><Icon name="down" className="size-3.5" /></>}>
          {others.map((p) => <MenuLink key={p.id} to={to.chat(org, p.id)}>{p.name}</MenuLink>)}
          {others.length ? <MenuSeparator /> : null}
          <MenuLink to={to.settings(org, project.id)}>Project settings</MenuLink>
          <MenuLink to={to.org(org)}>New project</MenuLink>
        </Menu>
      </div>
      <nav aria-label="Project" className="hidden min-w-0 flex-1 gap-1 overflow-x-auto md:flex">
        {spine.map(([place, label, icon]) => (
          <Link
            key={place}
            to={to.spine(org, project.id, place)}
            aria-current={route.place === place ? "page" : undefined}
            className={cn("flex items-center gap-1.5 rounded-md px-3 py-1.5 whitespace-nowrap text-muted-foreground no-underline transition-colors hover:bg-muted hover:text-foreground", "aria-[current=page]:bg-accent aria-[current=page]:font-medium aria-[current=page]:text-foreground")}
          >
            <Icon name={icon} />
            {label}
          </Link>
        ))}
      </nav>
      <Right {...props} extra={running} />
    </header>
  )
}

export function TabBar({ where }: { readonly where: Where }) {
  const { route, project, org } = where
  if (route.shell !== "project" || project === undefined) return null
  return (
    <nav aria-label="Project tabs" className="flex shrink-0 border-t border-border bg-card pb-safe-bottom md:hidden">
      {spine.map(([place, label, icon]) => (
        <Link
          key={place}
          to={to.spine(org, project.id, place)}
          aria-current={route.place === place ? "page" : undefined}
          className="flex flex-1 flex-col items-center gap-0.5 px-1 pt-2 pb-1.5 text-xs text-muted-foreground no-underline aria-[current=page]:font-medium aria-[current=page]:text-foreground"
        >
          <Icon name={icon} className="size-5" />
          {label}
        </Link>
      ))}
    </nav>
  )
}
