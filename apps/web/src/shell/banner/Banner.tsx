// spec/billing/index.md, "Production stays up until the wallet is empty and for 72 hours after, then stops"
import { Button } from "@repo/ui"
import type { MeterFrame } from "../../frames.vibe"
import { Link } from "../../Link.tsx"
import { untilText } from "../../money.ts"

interface BannerProps {
  readonly meter: MeterFrame | undefined
  readonly billing: string | undefined
}

export function Banner({ meter, billing }: BannerProps) {
  const stop = meter?.stop
  const capped = meter !== undefined && meter.spentCents >= meter.capCents
  const paused = capped || meter?.buildsPaused === true
  if (meter?.made === false || meter?.dormantClosed || (stop === undefined && !paused)) return null
  return (
    <div role="status" className="flex shrink-0 items-center gap-3 border-b border-border bg-card px-4 py-2 font-medium text-destructive">
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-destructive" />
      <span className="min-w-0 flex-1">{stop ? stop.stopped ? "Production stopped · data, domains and secrets kept 30 days" : `Production stops in ${untilText(stop.leftMinutes)}` : capped ? "Paid work paused at the cap. Review your credit limit in Billing." : "Paid work paused. Check your credits and plan payment in Billing."}</span>
      {billing ? (
        <Button asChild size="sm" variant="outline" className="border-destructive text-destructive">
          <Link to={billing}>{stop ? "Top up" : "Open billing"}</Link>
        </Button>
      ) : null}
    </div>
  )
}
