// spec/web/index.md, "Story: Choose a plan and know what is left"; spec/billing/prices.md, "Story: Know what a plan gives"; spec/billing/index.md, "Story: Choose a plan"
import { Alert, Button, Select, useToast } from "@repo/ui"
import { type ReactNode, useState } from "react"
import type { Account } from "../../../gen/billing.effect.vibe"
import { addressBytesOf, annualPlan, businessPlan, allowanceOf, pointCents, type PaidPlan, type Plan, plans, tierOf, topUpCents, topUpPoints } from "../../../gen/billing__prices.ts"
import { choiceOn, type PlanChoice } from "../../../gen/web.effect.vibe"
import { accountOf, choosePlan, openPortal } from "../../account.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { mine } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { clearPricingOffer, useOnPricing } from "../../location.ts"
import { featuredPlans, to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { ids, type ProjectId } from "@vc/kit"
import type { Viewer } from "../../session.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import { CancelPlan } from "../account/Billing.tsx"
import { stripeProblem } from "../account/stripeProblem.ts"
import { count, offerText, planLabel, priceText, periodText } from "../account/words.ts"
import { roomSaid } from "../project/words.ts"

const binding = { "data-story": 'spec/web/index.md, "Story: Choose a plan and know what is left"', "data-quint": "choiceOn" }

const gives = (plan: Plan) => plan === "Free"
  ? ["Normal generation", "Design, stories and version history", "Share with anyone"]
  : ["Normal and High generation", "Build, publish and use your own domain", `${roomSaid(addressBytesOf(plan))} per app address`]

const privateTerms = (plan: Plan) => plan === "Free" ? [] : [
  annualPlan(plan) ? "Points expire one month after your year ends" : "Unused points carry over one month",
  `${topUpPoints} extra points for $${topUpCents(plan) / 100}`,
]

const usage = (plan: Plan) => plan === "Free" ? "Try designing an app."
  : businessPlan(plan) ? "Extra usage for larger projects." : "More usage to build and publish."

const levels = plans.filter((p) => p !== "Free" && !annualPlan(p) && !businessPlan(p))

type StripeAction = {
  readonly busy: PaidPlan | undefined
  readonly go: (plan: Plan, choice: PlanChoice) => void
}

function PlanButton({ runtime, viewer, account, plan, choice, busy, go }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly account: Account | undefined; readonly plan: Plan; readonly choice: PlanChoice } & StripeAction) {
  const [cancelling, setCancelling] = useState(false)
  const { dismiss } = useToast()
  switch (choice) {
    case "SignInFirst":
      return <Button {...binding} asChild variant={plan === "Free" ? "outline" : "primary"}><Link to={plan === "Free" ? to.signin : to.choose(plan)}>{plan === "Free" ? "Start free" : `Choose ${planLabel(plan)}`}</Link></Button>
    case "Yours":
      return <span className="flex items-center gap-1.5 text-sm font-medium"><Icon name="check" />Your plan</span>
    case "Checkout":
      return <Button {...binding} loading={busy === plan} disabled={busy !== undefined} onClick={() => go(plan, choice)}>Choose {planLabel(plan)}</Button>
    case "Portal":
      return <Button {...binding} variant="outline" loading={busy === plan} disabled={busy !== undefined} onClick={() => go(plan, choice)}>Move to {planLabel(plan)}</Button>
    case "EndPlan":
      return (
        <>
          <Button {...binding} variant="outline" disabled={busy !== undefined} onClick={() => { dismiss("stripe"); setCancelling(true) }}>Move to {planLabel(plan)}</Button>
          {cancelling && viewer !== undefined && account !== undefined ? <CancelPlan runtime={runtime} viewer={viewer} account={account} onClose={() => setCancelling(false)} /> : null}
        </>
      )
    case "NoChoice":
      return null
    default: {
      const _exhaustive: never = choice
      return _exhaustive
    }
  }
}

function BackTo({ runtime, viewer, project }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly project: ProjectId }) {
  const live = useLive(runtime, `mine/${viewer.id}/${project}`, () => mine(viewer.id, project))
  const name = live.kind === "value" ? live.value.cards[0]?.name : undefined
  return <Link to={to.tab(project, "design")} className="flex items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground"><Icon name="back" />{name === undefined ? "Back to the project" : `Back to ${name}`}</Link>
}

function YourPlans({ runtime, viewer, chosen, from }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly chosen: PaidPlan | undefined; readonly from: string | undefined }) {
  const live = useLive(runtime, `account/${viewer.id}`, () => accountOf(viewer.id))
  const account = live.kind === "value" ? live.value.account : undefined
  const notice = live.kind === "failed" ? <LoadFailed why={live.error} retry={live.retry} subject="Your plan" /> : undefined
  const project = from === undefined ? undefined : ids.parse("ProjectId", from)
  const back = project === undefined ? undefined : <BackTo runtime={runtime} viewer={viewer} project={project} />
  return <Plans runtime={runtime} viewer={viewer} account={account} chosen={chosen} notice={notice} back={back} returnTo={project === undefined ? "" : to.tab(project, "design")} />
}

export function Pricing({ runtime, viewer, chosen, from }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly chosen: PaidPlan | undefined; readonly from: string | undefined }) {
  return viewer === undefined ? <Plans runtime={runtime} viewer={undefined} chosen={chosen} account={undefined} notice={undefined} back={undefined} returnTo="" /> : <YourPlans runtime={runtime} viewer={viewer} chosen={chosen} from={from} />
}

const choiceFor = (viewer: Viewer | undefined, account: Account | undefined, plan: Plan): PlanChoice =>
  viewer === undefined ? "SignInFirst" : account === undefined ? "NoChoice" : choiceOn(account, true, plan)

function Plans({ runtime, viewer, account, chosen, notice, back, returnTo }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly account: Account | undefined; readonly chosen?: PaidPlan; readonly notice: ReactNode; readonly back: ReactNode; readonly returnTo: string }) {
  const pricing = useOnPricing()
  const initial = tierOf(chosen ?? account?.plan ?? "Free")
  const [annual, setAnnual] = useState<boolean>()
  const [allowance, setAllowance] = useState<number>()
  const yearly = chosen ? initial.annual : annual ?? initial.annual
  const points = allowance ?? (initial.points || 100)
  const { toast, dismiss } = useToast()
  const [busy, setBusy] = useState<PaidPlan>()
  const go = async (plan: Plan, choice: PlanChoice) => {
    if (busy !== undefined || viewer === undefined || plan === "Free" || (choice !== "Checkout" && choice !== "Portal")) return
    if (chosen && chosen !== plan) {
      setAnnual(yearly)
      clearPricingOffer()
    }
    dismiss("stripe")
    setBusy(plan)
    const outcome = await attempt(runtime, choice === "Checkout" ? choosePlan(viewer.id, plan, returnTo) : openPortal(viewer.id, plan))
    setBusy(undefined)
    if (outcome.kind === "failed") toast(stripeProblem(runtime, outcome.error, "Stripe's page did not open. Try again.", (retrying) => setBusy(retrying ? plan : undefined)))
  }
  const changeInterval = (next: boolean) => {
    if (next === yearly) return
    dismiss("stripe")
    setAnnual(next)
    if (chosen) clearPricingOffer()
  }
  const shown: ReadonlyArray<Plan> = pricing
    ? ["Free", ...(yearly ? featuredPlans.yearly : featuredPlans.monthly)]
    : plans.filter((p) => p === "Free" || (annualPlan(p) === yearly && tierOf(p).points === points))
  const pending = chosen && shown.includes(chosen) ? choiceFor(viewer, account, chosen) : undefined
  return (
    <div {...binding} className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      {pricing ? back : <Link to={to.place("billing")} className="flex items-center gap-1.5 self-start text-sm text-muted-foreground hover:text-foreground"><Icon name="back" />Plan and billing</Link>}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">{pricing ? "Pricing" : "Change plan"}</h1>
        {pricing ? null : (
          <label className="flex flex-col gap-2 text-sm font-medium">Monthly points
            <Select id="plan-points" disabled={busy !== undefined} value={String(points)} onValueChange={(next) => { dismiss("stripe"); setAllowance(Number(next)) }}>
              {levels.map((p) => <option key={p} value={tierOf(p).points}>{count(tierOf(p).points)}</option>)}
            </Select>
          </label>
        )}
        <div role="group" aria-label="Billing interval" className="flex gap-1 rounded-lg bg-muted p-1">
          <Button {...binding} size="sm" disabled={busy !== undefined} variant={yearly ? "ghost" : "outline"} aria-pressed={!yearly} onClick={() => changeInterval(false)}>Monthly</Button>
          <Button {...binding} size="sm" disabled={busy !== undefined} variant={yearly ? "outline" : "ghost"} aria-pressed={yearly} onClick={() => changeInterval(true)}>Yearly</Button>
        </div>
      </div>
      {notice}
      {!pricing && account?.subscription ? <p className="text-sm text-muted-foreground">Stripe shows the amount due today before you confirm.</p> : null}
      {viewer && chosen && (pending === "Checkout" || pending === "Portal") ? (
        <Alert role="status">
          <div className="flex flex-wrap items-center gap-3">
            <span className="grow">{offerText(chosen)}</span>
            <Button {...binding} size="sm" loading={busy === chosen} disabled={busy !== undefined} onClick={() => void go(chosen, pending)}>Continue to Stripe</Button>
          </div>
        </Alert>
      ) : null}
      <ul aria-label="Plans" className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {shown.map((plan) => (
          <li key={plan} aria-label={planLabel(plan)} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-sm aria-[current=true]:border-ring" aria-current={plan === account?.plan ? "true" : undefined}>
            <h2 className="text-lg font-semibold">{planLabel(plan)}</h2>
            <p className="flex items-baseline gap-1.5"><span className="text-3xl font-semibold tracking-tight">{plan === "Free" ? "$0" : priceText(plan)}</span>{plan === "Free" ? null : <span className="text-sm text-muted-foreground">{periodText(plan)}</span>}</p>
            <p>{pricing ? usage(plan) : `${count(pointCents(allowanceOf(plan)) / 100)} points a month`}</p>
            <ul className="flex flex-1 flex-col gap-2 text-sm text-muted-foreground">
              {(pricing ? gives(plan) : [...gives(plan), ...privateTerms(plan)]).map((give) => <li key={give} className="flex items-start gap-2"><Icon name="check" className="mt-0.5 shrink-0" />{give}</li>)}
            </ul>
            <div><PlanButton runtime={runtime} viewer={viewer} account={account} plan={plan} choice={choiceFor(viewer, account, plan)} busy={busy} go={(next, action) => void go(next, action)} /></div>
          </li>
        ))}
      </ul>
    </div>
  )
}
