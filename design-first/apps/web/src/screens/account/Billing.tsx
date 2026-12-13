// spec/web/index.md, "Story: Choose a plan and know what is left"; spec/billing/index.md, "Story: Choose a plan"
import { Alert, Button, Progress, Skeleton, useToast } from "@repo/ui"
import { useState } from "react"
import type { Account } from "../../../gen/billing.effect.vibe"
import { callsOf } from "../../../gen/billing__prices.ts"
import { billingOffers, callsBack, callsLeft } from "../../../gen/web.effect.vibe"
import { accountOf, cancelPlan, openPortal } from "../../account.vibe"
import { Link } from "../../Link.tsx"
import { useLive } from "../../live.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import type { Viewer } from "../../session.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import { FormDialog } from "../projects/ProjectDialogs.tsx"
import { callsText, count, dayText, planName, priceText } from "./words.ts"

const waitingChange = (account: Account): string | undefined => {
  const on = account.periodEnds > 0 ? dayText(account.periodEnds) : "the end of the month"
  if (account.pastDue) return `Your last payment of ${priceText(account.plan)} didn't go through. Your plan stays as it is while Stripe tries again over the next few days.`
  if (account.ending) return `Your plan ends on ${on}. After that you're on Free, with ${count(callsOf("Free"))} calls a month.`
  if (account.next !== account.plan) return `You move to ${planName(account.next)} on ${on}. Until then nothing changes.`
  return undefined
}

function usePortal(runtime: AppRuntime, viewer: Viewer) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const open = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, openPortal(viewer.id))
    setBusy(false)
    if (outcome.kind === "failed") toast({ title: outcome.error?.reason ?? "Stripe's page did not open. Try again.", variant: "danger" })
  }
  return { busy, open }
}

export function CancelPlan({ runtime, viewer, account, onClose }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly account: Account; readonly onClose: () => void }) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | undefined>(undefined)
  const until = account.periodEnds > 0 ? dayText(account.periodEnds) : "the end of the month you paid for"
  const submit = async () => {
    setBusy(true)
    const outcome = await attempt(runtime, cancelPlan(viewer.id))
    setBusy(false)
    if (outcome.kind === "failed") return setProblem(outcome.error?.reason ?? "Your plan is not cancelled. Try again.")
    onClose()
    toast({ title: `Asked Stripe to end ${planName(account.plan)} at the end of the month you paid for. This page shows the day once Stripe confirms.`, variant: "info" })
  }
  return (
    <FormDialog title="Cancel your plan?" open busy={busy} problem={problem} submit="Cancel plan" dismiss="Keep my plan" destructive onClose={onClose} onSubmit={() => void submit()}>
      <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">
        <li>You keep {planName(account.plan)} until {until}. After that you're on Free, with {count(callsOf("Free"))} calls a month.</li>
        <li>Your projects, designs, stories and versions all stay.</li>
      </ul>
    </FormDialog>
  )
}

function Plan({ runtime, viewer, account }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly account: Account }) {
  const [cancelling, setCancelling] = useState(false)
  const portal = usePortal(runtime, viewer)
  const left = callsLeft(account)
  const gives = callsOf(account.plan)
  const back = callsBack(account)
  const offers = billingOffers(account)
  const change = waitingChange(account)
  return (
    <>
      <section aria-label="Your plan" className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5">
        <span className="text-muted-foreground">{account.plan === "Free" ? "Free" : `${priceText(account.plan)} a month`}</span>
        <p className="flex items-baseline gap-2"><span className="text-4xl font-semibold tracking-tight tabular-nums">{count(left)}</span><span className="text-muted-foreground">{left === 1 ? "call" : "calls"} left of {count(gives)}</span></p>
        <Progress aria-label="Calls left" value={left} max={gives} />
        {back > 0 ? <p className="text-sm text-muted-foreground">Back to {callsText(back)} on {dayText(account.periodEnds)}.</p> : null}
        {change === undefined ? null : (
          <Alert variant={account.pastDue ? "destructive" : "warn"} role="status">
            <div className="flex flex-wrap items-center gap-3">
              <span className="grow">{change}</span>
              {offers.includes("KeepPlan") ? <Button size="sm" variant="outline" loading={portal.busy} disabled={portal.busy} onClick={() => void portal.open()}>Keep my plan</Button> : null}
            </div>
          </Alert>
        )}
      </section>
      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline"><Link to={to.place("pricing")}>Change plan</Link></Button>
        {offers.includes("CardAndReceipts") ? <Button variant="outline" loading={portal.busy} disabled={portal.busy} onClick={() => void portal.open()}>Card and receipts</Button> : null}
        {offers.includes("CancelPlan") ? <Button variant="ghost" onClick={() => setCancelling(true)}>Cancel plan</Button> : null}
      </div>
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
