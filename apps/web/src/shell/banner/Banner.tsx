// spec/billing/index.md, "Production stays up until the wallet is empty and for 72 hours after, then stops"
// spec/billing/index.md, "A project's builds and previews are paused exactly when its own spend has reached its own cap, or everyone's are"
import { Button } from "@repo/ui"
import { committedCents, type MeterFrame, projectBudget } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { untilText } from "../../money.ts"

interface BannerProps {
  readonly meter: MeterFrame | undefined
  readonly project: string | undefined
  readonly billing: string | undefined
}

export function Banner({ meter, project, billing }: BannerProps) {
  const stop = meter?.stop
  const capped = meter !== undefined && committedCents(meter) >= meter.capCents
  const budget = meter && project ? projectBudget(meter, project) : undefined
  const projectCapped = budget !== undefined && budget.spent + budget.held >= budget.cap
  if (meter?.made === false || meter?.dormantClosed || (!stop && !capped && !meter?.buildsPaused && !projectCapped)) return null
  const message = stop
    ? stop.stopped ? "Production stopped · data, domains and secrets kept 30 days" : `Production stops in ${untilText(stop.leftMinutes)}`
    : capped ? "Paid work paused at the cap. Review your point limit in Billing."
    : meter?.buildsPaused ? "Paid work paused. Check your points and plan payment in Billing."
    : "This project reached its spending cap. An Owner or Billing member can raise it to resume builds and previews."
  return (
    <div role="status" className="flex shrink-0 items-center gap-3 border-b border-border bg-card px-4 py-2 font-medium text-destructive">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
      <span className="min-w-0 flex-1">{message}</span>
      {billing ? (
        <Button asChild size="sm" variant="outline" className="border-destructive text-destructive">
          <Link to={billing}>Open billing</Link>
        </Button>
      ) : null}
    </div>
  )
}
