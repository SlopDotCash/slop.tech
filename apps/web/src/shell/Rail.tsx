// spec/chat/index.md, "Story: See what is running"; spec/identity/index.md, "Story: Work as a team"
import { cn, Skeleton } from "@repo/ui"
import { useState } from "react"
import type { MeterFrame, ProjectRow } from "../frames.vibe"
import { Icon } from "../Icon.tsx"
import { Link } from "../Link.tsx"
import { href, orgPlaces } from "../routes.ts"
import type { OrgLink } from "../session.vibe"
import { AccountItems } from "./Account.tsx"
import { Menu, MenuLink } from "./Menu.tsx"
import { may } from "./may.ts"
import { RailMeter } from "./meter/Meter.tsx"
import { orgOf, useFrame, valueOf } from "./watches.ts"
import { to, workspaceLabel, workspaceName, type Where } from "./where.ts"

interface RailProps {
  readonly where: Where
  readonly meter: MeterFrame | undefined
  readonly sheet: boolean
}

const navItem = "flex w-full min-w-0 items-center gap-2 rounded-md px-2 py-1.5 text-sm text-foreground no-underline transition-colors hover:bg-muted aria-[current=page]:bg-accent aria-[current=page]:font-medium"

function ProjectDot({ project }: { readonly project: ProjectRow }) {
  const [tone, word] = project.running > 0 ? ["bg-info motion-safe:animate-pulse", "working"] : project.waiting > 0 ? ["bg-warn", "waiting"] : ["ring-1 ring-input ring-inset", "idle"]
  return <span role="img" aria-label={word} title={word} className={cn("size-2 shrink-0 rounded-full", tone)} />
}

function OrgChoice({ org, where, open }: { readonly org: OrgLink; readonly where: Where; readonly open: boolean }) {
  const current = org.id === where.org
  const frame = useFrame(where.runtime, open && !current ? orgOf(org.id, where.viewer.id) : undefined, "missing")
  const state = current ? where.orgFrame : valueOf(frame)
  if (state?.phase === "Purged") return null
  const closed = state?.phase === "Deleted"
  return (
    <MenuLink to={closed ? href("/account/closed", {}, { org: org.id }) : to.org(org.id)} aria-current={current ? "true" : undefined}>
      <span className="min-w-0 flex-1 wrap-anywhere whitespace-normal">{workspaceLabel(where.viewer, org)}</span>
      {current ? <Icon name="check" className="size-3.5" /> : null}
      {closed ? <span className="text-xs">Closed · {Math.max(0, 30 - state.daysDeleted)} days left</span> : null}
      {closed && state.role === "Owner" && !state.suspended && state.daysDeleted < 30 ? <span>Restore</span> : null}
    </MenuLink>
  )
}

function OrgSwitcher({ where }: { readonly where: Where }) {
  const [open, setOpen] = useState(false)
  const name = workspaceName(where)
  return (
    <Menu label={`${name}, switch organization`} side="left" onOpenChange={setOpen} buttonClassName="w-full px-2 py-1.5 font-semibold tracking-tight" button={<><span className="min-w-0 flex-1 truncate text-left">{name}</span><Icon name="down" className="size-3.5" /></>}>
      {where.viewer.orgs.map((org) => <OrgChoice key={org.id} where={where} org={org} open={open} />)}
    </Menu>
  )
}

function Projects({ where }: { readonly where: Where }) {
  const { org, route, projects, project } = where
  const inSettings = route.place === "settings"
  return (
    <nav aria-label="Projects" className="flex flex-col gap-px">
      <div className="flex items-center justify-between pr-0.5">
        <span className="px-2 pb-1 text-xs text-muted-foreground">Projects</span>
        <Link to={to.org(org)} aria-label="New project" className="rounded-md p-1 text-foreground hover:bg-muted">
          <Icon name="plus" className="size-3.5" />
        </Link>
      </div>
      {projects === undefined
        ? [0, 1, 2].map((n) => <Skeleton key={n} className="my-1.5 h-4" />)
        : projects.map((p) => (
          <div key={p.id} className="flex flex-col gap-px">
            <Link to={to.chat(org, p.id)} className={navItem} aria-current={p.id === project?.id && !inSettings ? "page" : undefined}>
              <ProjectDot project={p} />
              <span className="min-w-0 flex-1 truncate">{p.name}</span>
              {p.waiting > 0 ? <span role="img" aria-label={`${p.waiting} waiting on you`} className="text-xs text-warn tabular-nums">{p.waiting}</span> : null}
            </Link>
            {p.id === project?.id ? (
              <Link to={to.settings(org, p.id)} className={cn(navItem, "pl-6 text-xs text-muted-foreground aria-[current=page]:text-foreground")} aria-current={inSettings ? "page" : undefined}>
                Project settings
              </Link>
            ) : null}
          </div>
        ))}
    </nav>
  )
}

export function Rail({ where, meter, sheet }: RailProps) {
  const role = where.orgFrame?.role
  const billing = to.orgPlace(where.org, "billing")
  return (
    <div className="flex h-full min-h-0 flex-col gap-5 bg-card px-2.5 py-3.5">
      <OrgSwitcher where={where} />
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto">
        {may(role, "build") ? <Projects where={where} /> : null}
        <nav aria-label="Organization" className="flex flex-col gap-px">
          {orgPlaces.filter(([place]) => may(role, place)).map(([place, label, icon]) => (
            <Link key={place} to={to.orgPlace(where.org, place)} className={navItem} aria-current={where.route.place === place ? "page" : undefined}>
              <Icon name={icon} />
              <span className="min-w-0 flex-1 truncate">{label}</span>
            </Link>
          ))}
        </nav>
      </div>
      {meter && !sheet && may(role, "billing") && where.route.place !== "billing" ? <RailMeter meter={meter} to={billing} /> : null}
      {sheet ? (
        <nav aria-label="Your account" className="flex flex-col gap-px border-t border-border pt-3">
          <AccountItems where={where} item={navItem} />
        </nav>
      ) : null}
    </div>
  )
}
