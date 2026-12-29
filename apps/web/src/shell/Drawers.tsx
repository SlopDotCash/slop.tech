// spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"
import { ids, type ProjectId } from "@vc/kit"
import { Alert, Dialog, DialogContent, DialogTitle, Skeleton } from "@repo/ui"
import type { ReactNode } from "react"
import type { ProjectRow, Stop, WaitingList, WaitRow } from "../frames.vibe"
import type { StudioProgress } from "./useBuildNotice.ts"
import { Link } from "../Link.tsx"
import { waitingKey } from "../lists.vibe"
import { agoText, productionStatus } from "../money.ts"
import { may, walletWarning } from "./may.ts"
import { type Frame, meterOf, runningOf, useFrame, valueOf } from "./watches.ts"
import { to, type Where } from "./where.ts"

interface DrawerProps {
  readonly title: string
  readonly open: boolean
  readonly onOpenChange: (open: boolean) => void
  readonly children: ReactNode
}

export function Drawer({ title, open, onOpenChange, children }: DrawerProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="top-0 right-0 left-auto h-dvh max-h-dvh w-full max-w-md translate-0 gap-0 overflow-y-hidden rounded-none border-y-0 border-r-0 p-0 pt-safe-top pb-safe-bottom">
        <div className="flex items-center gap-2 border-b border-border px-4 py-3 pr-12">
          <DialogTitle className="text-base">{title}</DialogTitle>
        </div>
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4">{children}</div>
      </DialogContent>
    </Dialog>
  )
}

function RunningList({ where, project }: { readonly where: Where; readonly project: ProjectRow }) {
  const live = useFrame(where.runtime, runningOf(where.org, project.id as ProjectId))
  if (live.kind === "waiting") return <>{[0, 1].map((n) => <Skeleton key={n} className="h-16" />)}</>
  if (live.kind === "failed") return <Alert variant="destructive">{live.trouble === "broken" ? "What is running could not load. Reload to try again." : `What is running in ${project.name} is not shown to you.`}</Alert>
  if (live.value.running.length === 0) return <p className="text-muted-foreground">Nothing is running in {project.name}</p>
  return (
    <>
      {live.value.running.map((r) => {
        const targetThread = ids.parse("ThreadId", r.thread) || !ids.parse("ProjectId", project.id) ? r.thread : undefined
        return (
          <section key={r.thread} aria-label={r.title} className="flex flex-col gap-1 rounded-lg border border-border bg-card p-3">
            <Link to={to.chat(where.org, project.id, targetThread)} className="truncate font-medium text-foreground">{r.title}</Link>
            <span className="text-sm text-muted-foreground">{r.harness} · {r.where} · <span className="tabular-nums">{r.minutes}m</span></span>
          </section>
        )
      })}
    </>
  )
}

export function RunningDrawer({ where, open, onOpenChange }: { readonly where: Where; readonly open: boolean; readonly onOpenChange: (open: boolean) => void }) {
  const project = where.project
  if (project === undefined) return null
  return (
    <Drawer title="Running" open={open} onOpenChange={onOpenChange}>
      <RunningList where={where} project={project} />
    </Drawer>
  )
}

function WaitingItem({ where, row }: { readonly where: Where; readonly row: WaitRow }) {
  const project = where.projects?.find((p) => p.id === row.project)
  const destination = to.waiting(where.org, row)
  const here = row.project !== undefined && row.project === where.project?.id
  return (
    <div className="flex flex-col gap-1.5 border-t border-border px-4 py-3.5 wrap-anywhere first:border-t-0">
      <span className="text-xs text-muted-foreground">{here || project === undefined ? "" : `${project.name} · `}{agoText(row.minutesAgo)}</span>
      {destination ? <Link to={destination} className="font-medium text-foreground">{row.title}</Link> : <strong className="font-medium">{row.title}</strong>}
    </div>
  )
}

export function WalletReminder({ where, warning, close }: { readonly where: Where; readonly warning: Stop; readonly close?: () => void }) {
  return (
    <Link to={to.orgPlace(where.org, "billing")} onClick={close} className="block px-4 py-3 font-medium text-foreground hover:underline"
      data-story='spec/billing/index.md, "Story: Never be surprised by a bill"' data-quint="warningsDue">
      {productionStatus(warning)} · Open billing
    </Link>
  )
}

export function BellDrawer({ where, waiting, open, onOpenChange, build }: { readonly build?: StudioProgress["notice"]; readonly where: Where; readonly waiting: Frame<WaitingList>; readonly open: boolean; readonly onOpenChange: (open: boolean) => void }) {
  const meter = useFrame(where.runtime, open && may(where.orgFrame?.role, "topUp") ? meterOf(where.org) : undefined, "missing")
  const warning = walletWarning(where.orgFrame?.role, valueOf(meter))
  const here = where.project?.id
  const rows = waiting.kind === "value" && "waiting" in waiting.value ? waiting.value.waiting : []
  const sorted = [...rows].sort((a, b) => Number(b.project === here) - Number(a.project === here) || b.minutesAgo - a.minutesAgo)
  return (
    <Drawer title="Waiting on you" open={open} onOpenChange={onOpenChange}>
      {build && (build.error || build.checked) ? (
        <Link to={build.url} onClick={() => onOpenChange(false)} className="flex flex-col gap-1 rounded-lg border border-border p-4 no-underline hover:bg-muted">
          <strong>{build.status}</strong>
          <span className="text-sm break-words text-muted-foreground">{build.title}</span>
        </Link>
      ) : null}
      {warning ? <WalletReminder where={where} warning={warning} close={() => onOpenChange(false)} /> : null}
      {waiting.kind === "waiting"
        ? <Skeleton className="h-16" />
        : waiting.kind === "failed"
          ? <Alert variant="destructive">{waiting.trouble === "broken" ? "What waits on you could not load. Reload to try again." : "What waits on you is not shown to you."}</Alert>
          : "unavailable" in waiting.value
            ? <Alert variant="warn">What waits on you could not load. Retrying automatically.</Alert>
            : sorted.length === 0
              ? warning || build?.checked || build?.error ? null : <p className="text-muted-foreground">Nothing waits on you</p>
              : <div className="shrink-0 overflow-hidden rounded-lg border border-border bg-card">{sorted.map((row) => <WaitingItem key={waitingKey(row)} where={where} row={row} />)}</div>}
    </Drawer>
  )
}
