// spec/billing/index.md, "Story: Never be surprised by a bill"
import { cn } from "@repo/ui"
import { committedCents, type MeterFrame } from "../../frames.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { points, untilText } from "../../money.ts"

interface MeterProps {
  readonly meter: MeterFrame
  readonly to: string
}

const facts = (meter: MeterFrame) => {
  const ratio = meter.capCents > 0 ? committedCents(meter) / meter.capCents : 1
  const paused = ratio >= 1 || meter.buildsPaused === true
  const trial = meter.trialDaysLeft !== undefined && meter.trialCreditCents !== undefined ? `, ${points(meter.trialCreditCents)} left in trial` : ""
  const stopLabel = meter.stop ? (meter.stop.stopped ? "Production stopped" : `Production stops in ${untilText(meter.stop.leftMinutes)}`) : undefined
  return {
    ratio,
    paused,
    when: meter.trialDaysLeft === undefined ? meter.month : `Trial, ${meter.trialDaysLeft}d left`,
    label: `${points(meter.spentCents)} spent in ${meter.month}, monthly cap ${points(meter.capCents)}${trial}${meter.domainHoldCents ? `, ${points(meter.domainHoldCents)} reserved` : ""}${meter.trialDaysLeft === undefined ? "" : `, ${meter.trialDaysLeft} trial days left`}${ratio >= 1 ? ", builds paused at the cap" : paused ? ", builds paused" : ""}${stopLabel ? `, ${stopLabel}` : ""}`,
    mark: stopLabel ? "stop" : paused ? "pause" : undefined,
  } as const
}

function Mark({ meter }: { readonly meter: MeterFrame }) {
  const { mark } = facts(meter)
  return mark ? <Icon name={mark} className="size-3.5 text-destructive" /> : null
}

export function RailMeter({ meter, to }: MeterProps) {
  const f = facts(meter)
  return (
    <Link to={to} aria-label={f.label} title={f.label} className="flex flex-col gap-1.5 rounded-lg border border-border bg-card p-3 text-foreground no-underline transition-colors hover:border-input">
      <span className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{f.when}</span>
        <Mark meter={meter} />
      </span>
      <span className="text-2xl font-medium tracking-tight tabular-nums">{points(meter.spentCents)}</span>
      <span className="h-1.5 overflow-hidden rounded-full bg-muted">
        <span
          className={cn("block h-full rounded-full", f.paused ? "bg-destructive" : f.ratio >= 0.8 ? "bg-warn" : "bg-foreground")}
          style={{ width: `${Math.min(100, Math.max(0, f.ratio * 100)).toFixed(1)}%` }}
        />
      </span>
    </Link>
  )
}

export function MeterAmount({ meter, to, inRail }: MeterProps & { readonly inRail: boolean }) {
  const { label } = facts(meter)
  return (
    <Link to={to} aria-label={label} title={label} className={cn("flex items-center gap-1 rounded-md px-1.5 py-1 text-sm text-foreground tabular-nums hover:bg-muted", inRail && "lg:hidden")}>
      <Mark meter={meter} />
      {points(meter.spentCents)}
    </Link>
  )
}
