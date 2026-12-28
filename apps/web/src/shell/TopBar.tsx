// spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"
import { Badge, Button, cn } from "@repo/ui"
import { type ReactNode, useSyncExternalStore } from "react"
import type { MeterFrame, WaitingList } from "../frames.vibe"
import { Icon } from "../Icon.tsx"
import { Link } from "../Link.tsx"
import type { StudioProgress } from "./useBuildNotice.ts"
import { spine } from "../routes.ts"
import { connectionState, subscribeConnection } from "../transport.vibe"
import { AccountMenu } from "./Account.tsx"
import { Menu, MenuLink } from "./Menu.tsx"
import { may } from "./may.ts"
import { MeterAmount } from "./meter/Meter.tsx"
import { type Frame } from "./watches.ts"
import { studioFocus, studioThread, to, workspaceName, type Where } from "./where.ts"

interface TopBarProps {
  readonly where: Where
  readonly progress: StudioProgress
  readonly railId: string
  readonly meter: MeterFrame | undefined
  readonly waiting: Frame<WaitingList>
  readonly openRunning: () => void
  readonly openBell: (() => void) | undefined
}

function BuildSignal({ notice }: { readonly notice: StudioProgress["notice"] }) {
  const status = notice?.status
  return (
    <span role="status" aria-label={status} title={status} className="absolute top-1 right-0 md:-right-0.5 lg:right-1">
      {status ? <span className={cn("block size-1.5 rounded-full", notice?.error ? "bg-destructive" : notice?.checked ? "bg-ok" : "bg-primary motion-safe:animate-pulse")} /> : null}
    </span>
  )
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
  const count = waiting.kind === "value" && "waiting" in waiting.value ? waiting.value.waiting.length : undefined
  const failed = waiting.kind !== "waiting" && count === undefined
  const words = count !== undefined ? `${count} waiting on you`
    : !failed ? "Waiting on you"
    : waiting.kind === "failed" && waiting.trouble !== "broken" ? "Waiting on you is not shown"
    : "Waiting on you could not load"
  return (
    <div className="ml-auto flex shrink-0 items-center gap-1.5">
      <ConnectionIndicator />
      {extra}
      {meter && may(where.orgFrame?.role, "billing") ? <MeterAmount meter={meter} inRail={where.route.shell !== "project"} to={to.orgPlace(where.org, "billing")} /> : null}
      {openBell ? <Button variant="ghost" size="icon" aria-label={words} title={words} onClick={openBell} className="relative gap-0.5">
        <Icon name="bell" />
        {count ? <span className="text-xs text-warn tabular-nums">{count}</span> : null}
        {failed ? <span aria-hidden className="text-xs text-destructive">!</span> : null}
      </Button> : null}
      <AccountMenu where={where} />
    </div>
  )
}

function RailButton({ railId, studio }: { readonly railId: string; readonly studio?: boolean }) {
  return (
    <button type="button" popoverTarget={railId} aria-label="Menu" className={cn("inline-flex rounded-md p-1.5 hover:bg-muted", !studio && "lg:hidden")}>
      <Icon name={studio ? "brand" : "menu"} className={studio ? "size-7" : "size-4"} />
    </button>
  )
}

const bar = "flex min-h-15 shrink-0 items-center gap-1 border-b border-border bg-background px-2 py-2 md:gap-3 md:px-4"

export function TopBar(props: TopBarProps) {
  const { where, railId, openRunning, progress } = props
  const { route, project, org } = where
  if (route.shell !== "project" || project === undefined) {
    const orgName = workspaceName(where)
    const title = route.place === "projects" ? orgName : route.place === "settings" && project ? `${project.name} settings` : route.title
    return (
      <header className={bar}>
        <RailButton railId={railId} studio={route.shell === "project"} />
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight">{title}</h1>
        <Right {...props} />
      </header>
    )
  }
  const running = project.running > 0 ? (
    <Button variant="outline" size="sm" onClick={openRunning} aria-label={`${project.running} running`} title={`${project.running} running`}>
      <Icon name="cycle" className="size-4 motion-safe:animate-spin" />
      <span className="tabular-nums">{project.running}</span>
      <span className="hidden md:inline">running</span>
    </Button>
  ) : null
  return (
    <header className={bar}>
      <RailButton railId={railId} studio />
      <h1 className="sr-only">{project.name} · {route.title}</h1>
      <div className="flex min-w-0 flex-1 md:max-w-44">
        <Menu label={`${project.name}, project menu`} side="left" buttonClassName="max-w-full px-1.5 py-1 font-semibold" button={<><span className="truncate">{project.name}</span><Icon name="down" className="size-3.5" /></>}>
          <MenuLink to={to.org(org)}>Workspace</MenuLink>
          <MenuLink to={to.settings(org, project.id)}>Project Settings</MenuLink>
          {may(where.orgFrame?.role, "build") ? <MenuLink to={to.settings(org, project.id, "history")}>Version History</MenuLink> : null}
        </Menu>
      </div>
      <nav aria-label="Project" className="hidden min-w-fit flex-1 justify-center gap-1 md:flex">
        {spine.map(([place, label]) => (
          <Link
            key={place}
            to={to.spine(org, project.id, place, studioThread(where), studioFocus(where))}
            aria-current={route.place === place ? "page" : undefined}
            data-blocked={progress.blocked[place] ? true : undefined}
            aria-description={progress.blocked[place]}
            title={progress.blocked[place]}
            className="relative flex items-center gap-1.5 border-b-2 border-transparent px-2 py-2 text-sm font-medium whitespace-nowrap text-muted-foreground no-underline transition-colors hover:text-foreground aria-[current=page]:border-primary aria-[current=page]:text-foreground data-blocked:decoration-dotted data-blocked:underline data-blocked:underline-offset-4 lg:px-4 lg:text-base"
          >
            {label}
            {place === "build" ? <BuildSignal notice={progress.notice} /> : null}
          </Link>
        ))}
      </nav>
      <Right {...props} extra={running} />
    </header>
  )
}

export function TabBar({ where, progress }: Pick<TopBarProps, "where" | "progress">) {
  const { route, project, org } = where
  if (route.shell !== "project" || project === undefined) return null
  return (
    <nav aria-label="Project tabs" className="flex shrink-0 border-t border-border bg-card pb-safe-bottom md:hidden">
      {spine.map(([place, label, icon]) => (
        <Link
          key={place}
          to={to.spine(org, project.id, place, studioThread(where), studioFocus(where))}
          aria-current={route.place === place ? "page" : undefined}
          data-blocked={progress.blocked[place] ? true : undefined}
          aria-description={progress.blocked[place]}
          title={progress.blocked[place]}
          className="relative flex flex-1 flex-col items-center gap-0.5 px-1 pt-2 pb-1.5 text-xs text-muted-foreground no-underline aria-[current=page]:font-semibold aria-[current=page]:text-primary data-blocked:decoration-dotted data-blocked:underline data-blocked:underline-offset-4"
        >
          <Icon name={icon} className="size-5" />
          {label}
          {place === "build" ? <BuildSignal notice={progress.notice} /> : null}
        </Link>
      ))}
    </nav>
  )
}
