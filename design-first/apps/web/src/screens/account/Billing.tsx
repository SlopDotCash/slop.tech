// spec/web/index.md, "Story: Choose a plan and know what is left"; spec/billing/index.md, "Story: Choose a plan"
import { Alert, Button, Progress, Skeleton, type ToastInput, useToast } from "@repo/ui"
import { useState } from "react"
import { availableIn, spendable, type Account } from "../../../gen/billing.effect.vibe"
import { allowanceOf, pointCents, pointUnits, topUpCents, topUpPoints } from "../../../gen/billing__prices.ts"
import { billingOffers, creditsLeft, renewalCreditCents } from "../../../gen/web.effect.vibe"
import { accountOf, cancelPlan, openPortal, retryStripe, StripeBlocked, topUpCredits } from "../../account.vibe"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { useOnPricing } from "../../location.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import { Refused } from "../../transport.vibe"
import { FormDialog } from "../projects/ProjectDialogs.tsx"
import { count, dayText, planName, priceText, periodText } from "./words.ts"

const waitingChange = (account: Account): string | undefined => {
  const on = account.periodEnds > 0 ? dayText(account.periodEnds) : "the end of the period"
  if (account.pastDue) return `Your last payment of ${priceText(account.plan)} didn't go through. Your plan stays as it is while Stripe tries again over the next few days.`
  if (account.ending) return `Your plan ends on ${on}. After that you're on Free, with ${count(pointCents(allowanceOf("Free")) / 100)} points a month.`
  if (account.next !== account.plan) return `You move to ${planName(account.next)} on ${on}. Until then nothing changes.`
  return undefined
}

function RetryStripe({ runtime, blocked }: { readonly runtime: AppRuntime; readonly blocked: StripeBlocked }) {
  const [busy, setBusy] = useState(false)
  const { toast, dismiss } = useToast()
  const retry = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, retryStripe(blocked.person, blocked.key))
    setBusy(false)
    if (outcome.kind === "ok") dismiss("stripe")
    else toast(stripeProblem(runtime, outcome.error, blocked.reason))
  }
  return <Button size="sm" variant="outline" disabled={busy} loading={busy} onClick={() => void retry()}>Retry Stripe</Button>
}

export function stripeProblem(runtime: AppRuntime, error: unknown, fallback: string): ToastInput {
  const blocked = error instanceof StripeBlocked
  return {
    id: "stripe", local: true, variant: "danger",
    title: blocked || error instanceof Refused ? error.reason : fallback,
    action: blocked ? <RetryStripe runtime={runtime} blocked={error} /> : null,
  }
}

function usePortal(runtime: AppRuntime, viewer: Viewer) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const open = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, openPortal(viewer.id))
    setBusy(false)
    if (outcome.kind === "failed") toast(stripeProblem(runtime, outcome.error, "Stripe's page did not open. Try again."))
  }
  return { busy, open }
}

export function CancelPlan({ runtime, viewer, account, onClose }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly account: Account; readonly onClose: () => void }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const pricing = useOnPricing()
  const name = pricing ? "your paid plan" : planName(account.plan)
  const until = account.periodEnds > 0 ? dayText(account.periodEnds) : "the end of the period you paid for"
  const submit = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, cancelPlan(viewer.id))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "Your plan is not cancelled. Try again.")
    onClose()
    toast({ title: `Asked Stripe to end ${name} at the end of the period you paid for. This page shows the day once Stripe confirms.`, variant: "info" })
  }
  return (
    <FormDialog title="Cancel your plan?" open busy={busy} problem={problem} submit="Cancel plan" dismiss="Keep my plan" destructive onClose={onClose} onSubmit={() => void submit()}>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        <li>You keep {name} until {until}. After that you're on Free{pricing ? "." : `, with ${count(pointCents(allowanceOf("Free")) / 100)} points a month.`}</li>
        <li>{pricing ? "Unused paid usage locks when your plan ends. Resubscribe before it expires to use it again." : "Paid points lock at the end of your plan and keep their expiry dates. Resubscribe to use unexpired points."}</li>
        <li>Your projects, designs, stories and versions all stay.</li>
      </ul>
    </FormDialog>
  )
}

function Plan({ runtime, viewer, account }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly account: Account }) {
  const [cancelling, setCancelling] = useState(false)
  const [usageCount, setUsageCount] = useState(20)
  const usages = account.usages.slice(-usageCount).toReversed()
  const portal = usePortal(runtime, viewer)
  const left = creditsLeft(account)
  const monthly = pointCents(allowanceOf(account.plan))
  const lots = account.lots.filter((lot) => lot.pendingSub === "" && lot.expires > account.now && availableIn(lot) > 0)
  const released = lots.filter((lot) => lot.start <= account.now)
  const upcoming = lots.filter((lot) => lot.start > account.now).sort((a, b) => a.start - b.start)[0]
  const topUpPrice = topUpCents(account.plan)
  const back = renewalCreditCents(account)
  const offers = billingOffers(account)
  const change = waitingChange(account)
  const { toast } = useToast()
  const [toppingUp, setToppingUp] = useState(false)
  const topUp = async () => {
    setToppingUp(true)
    const result = await attempt(runtime, topUpCredits(viewer.id))
    setToppingUp(false)
    if (result.kind === "failed") toast(stripeProblem(runtime, result.error, "Point checkout could not open. Try again."))
  }
  return (
    <>
      <section aria-label="Your plan" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
        <span className="text-muted-foreground">Personal Design Studio plan · {account.plan === "Free" ? "Free" : `${planName(account.plan)} · ${priceText(account.plan)} ${periodText(account.plan)}`}</span>
        <p className="flex items-baseline gap-2"><span className="text-4xl font-semibold tracking-tight tabular-nums">{count(left / 100)}</span><span className="text-muted-foreground">points available</span></p>
        <Progress aria-label="Points available" value={left} max={Math.max(monthly, left)} />
        {released.length > 0 ? (
          <ul className="divide-y divide-border text-sm">
            {released.map((lot) => (
              <li className="flex flex-wrap justify-between gap-2 py-2" key={lot.payment + "/" + String(lot.start)}>
                <span>{lot.topUp ? "Top-up" : "Plan"} · {count(pointCents(availableIn(lot)) / 100)} points{spendable(account, lot) ? null : " · locked"}</span>
                <span className="text-muted-foreground">Expires {dayText(lot.expires)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {released.some((lot) => !spendable(account, lot)) ? <Alert role="status">Resubscribe to unlock your paid points before they expire.</Alert> : null}
        {upcoming && account.plan !== "Free" ? <p className="text-sm">Next release of {count(pointCents(upcoming.units) / 100)} points on {dayText(upcoming.start)}.</p> : null}
        {back > 0 ? <p className="text-sm text-muted-foreground">Next renewal adds {count(back / 100)} points on {dayText(account.periodEnds)} after payment. Renewal price {priceText(account.next)} {periodText(account.next)}.</p> : null}
        {change === undefined ? null : (
          <Alert variant={account.pastDue ? "destructive" : "warn"} role="status">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grow">{change}</span>
              {offers.includes("KeepPlan") ? <Button size="sm" variant="outline" loading={portal.busy} disabled={portal.busy} onClick={() => void portal.open()}>Keep my plan</Button> : null}
            </div>
          </Alert>
        )}
      </section>
      <p className="text-sm text-muted-foreground">Your team does not share this balance. One point covers $0.30 in usage. Generation costs 2.5 times Surplus cost. Compute costs 1.8 times provider cost. Failed and stopped work can use points.</p>
      {account.usages.some((u) => u.pending) ? <Alert role="status">A provider charge is pending. Paid work waits for its receipt.</Alert> : null}
      {account.usages.length > 0 ? (
        <section aria-label="Point usage" className="flex flex-col gap-2">
          <h2 className="text-lg font-semibold">Recent usage</h2>
          <ul className="divide-y divide-border rounded-xl border border-border">
            {usages.map((usage) => (
              <li key={usage.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                <span>{usage.kind === "Compute" ? "Compute" : usage.kind === "SurplusBuild" ? "Build generation" : "Design generation"}</span>
                <span className="text-muted-foreground">{usage.pending ? "Receipt pending" : usage.final ? "Settled" : "Running"}</span>
                <span className="tabular-nums">{(usage.debited / pointUnits).toLocaleString("en-US", { maximumFractionDigits: 7 })} points</span>
              </li>
            ))}
          </ul>
          {usages.length < account.usages.length ? (
            <Button size="sm" variant="outline" className="self-start" onClick={() => setUsageCount((shown) => shown + 20)}>Show older usage</Button>
          ) : null}
        </section>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {topUpPrice > 0 ? <Button loading={toppingUp} disabled={toppingUp} onClick={() => void topUp()}>{`Add ${topUpPoints} points · $${topUpPrice / 100}`}</Button> : null}
        <Button asChild variant="outline"><Link to={to.changePlan}>Change plan</Link></Button>
        {offers.includes("CardAndReceipts") ? <Button variant="outline" loading={portal.busy} disabled={portal.busy} onClick={() => void portal.open()}>Card and receipts</Button> : null}
        {offers.includes("CancelPlan") ? <Button variant="ghost" onClick={() => setCancelling(true)}>Cancel plan</Button> : null}
      </div>
      {topUpPrice > 0 ? <p className="text-sm text-muted-foreground">Top-ups last 12 months and require an active plan.</p> : null}
      {cancelling ? <CancelPlan runtime={runtime} viewer={viewer} account={account} onClose={() => setCancelling(false)} /> : null}
    </>
  )
}

export function Billing({ runtime, viewer }: { readonly runtime: AppRuntime; readonly viewer: Viewer }) {
  const live = useLive(runtime, `account/${viewer.id}`, () => accountOf(viewer.id))
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
      <h1 className="text-2xl font-semibold tracking-tight">Plan and billing</h1>
      {live.kind === "failed" ? <LoadFailed why={live.error} retry={live.retry} subject="Your plan" />
        : live.kind === "waiting" ? <Skeleton className="h-48 rounded-xl" />
        : <Plan runtime={runtime} viewer={viewer} account={live.value.account} />}
    </div>
  )
}
