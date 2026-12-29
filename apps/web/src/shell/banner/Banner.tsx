// spec/billing/index.md, "Production stays up until the wallet is empty and for 72 hours after, then stops"
// spec/billing/index.md, "A project's builds and previews are paused exactly when its own spend has reached its own cap, or everyone's are"
import { Button } from "@repo/ui"
import { committedCents, type MeterFrame, projectBudget } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { productionStatus } from "../../money.ts"
import { may, walletActive } from "../may.ts"
import { to, type Where } from "../where.ts"

interface BannerProps {
  readonly meter: MeterFrame | undefined
  readonly where: Where
}

export function Banner({ meter, where }: BannerProps) {
  const project = where.route.params.project
  const stop = meter?.stop
  const capped = meter !== undefined && committedCents(meter) >= meter.capCents
  const budget = meter && project ? projectBudget(meter, project) : undefined
  const projectCapped = budget !== undefined && budget.spent + budget.held >= budget.cap
  if (meter?.made === false || meter?.dormantClosed || (!stop && !capped && !meter?.buildsPaused && !projectCapped)) return null
  const role = where.orgFrame?.role
  const action = stop?.deleted
    ? may(role, "manage") && where.route.place !== "projects" && <Link to={to.org(where.org)}>Review deleted projects</Link>
    : meter && walletActive(meter) && may(role, "topUp") && where.route.place !== "billing" &&
      (where.route.place !== "projects" || !stop) && <Link to={to.orgPlace(where.org, "billing")}>Open billing</Link>
  const message = stop?.deleted ? "Production stopped. An Owner or Admin can restore the project while it’s in Deleted."
    : stop?.stopped ? "Production stopped · data, domains and secrets kept 30 days"
    : stop ? `${meter.buildsPaused ? "Builds paused · " : ""}${productionStatus(stop)}`
    : capped ? "Paid work paused at the cap. Review your point limit in Billing."
    : meter?.buildsPaused ? "Paid work paused. Check your points and plan payment in Billing."
    : "This project reached its spending cap. An Owner or Billing member can raise it to resume builds and previews."
  return (
    <div role="status" className="flex shrink-0 items-center gap-3 border-b border-border bg-card px-4 py-2 font-medium text-destructive">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
      <span className="min-w-0 flex-1">{message}</span>
      {action ? (
        <Button asChild size="sm" variant="outline" className="border-destructive text-destructive">
          {action}
        </Button>
      ) : null}
    </div>
  )
}
