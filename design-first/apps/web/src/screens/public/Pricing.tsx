// spec/web/index.md, "Story: Choose a plan and know what is left"; spec/billing/prices.md, "Story: Know what a plan gives"; spec/billing/index.md, "Story: Choose a plan"
import { Alert, Button, Select, useToast } from "@repo/ui"
import { type ReactNode, useState } from "react"
import type { Account } from "../../../gen/billing.effect.vibe"
import { addressBytesOf, allowed, annualPlan, businessPlan, allowanceOf, pointCents, costOf, type PaidPlan, type Plan, plans, tierOf, topUpCents, topUpPoints } from "../../../gen/billing__prices.ts"
import { sizes } from "../../../gen/models__sizes.ts"
import { choiceOn, type PlanChoice } from "../../../gen/web.effect.vibe"
import { accountOf, choosePlan, openPortal } from "../../account.vibe"
import { Icon } from "../../Icon.tsx"
import { Link } from "../../Link.tsx"
import { mine } from "../../lists.vibe"
import { useLive } from "../../live.ts"
import { to } from "../../routes.ts"
import { attempt } from "../../run.ts"
import type { AppRuntime } from "../../runtime.vibe"
import { ids, type ProjectId } from "@vc/kit"
import type { Viewer } from "../../session.vibe"
import { LoadFailed } from "../../shell/Notices.tsx"
import { CancelPlan } from "../account/Billing.tsx"
import { count, offerText, priceText, periodText } from "../account/words.ts"
import { roomSaid, sizeHints } from "../project/words.ts"

const gives = (plan: Plan) => plan === "Free"
  ? ["Surplus Normal", "Design, stories and version history", "Share with anyone"]
  : ["Normal and High", "Build, publish and use your own domain",
    annualPlan(plan) ? "Points expire one month after your year ends" : "Unused points carry over one month",
    `${topUpPoints} extra points for $${topUpCents(plan) / 100}`]

const never = ["Editing by hand", "Undo and Redo", "Looking and commenting", "Sharing", "External GitHub Actions", "Generation using your own key"]

const answers: ReadonlyArray<readonly [string, string]> = [
  ["What happens when points run out?", "Paid work stops. Your designs, stories and existing artifacts stay available."],
  ["How are points priced?", "One point covers $0.30 of metered usage. Each paid plan releases points monthly. Paying yearly costs ten monthly payments for twelve releases."],
  ["What does generation cost?", "2.5 times Surplus actual buyer cost. Normal and High prices vary with usage and current market prices. Failed, stopped and repair attempts are charged for actual usage."],
  ["What does compute cost?", "Slop Boat and native runners on all operating systems use provider cost × 1.80. External GitHub Actions have no Slop charge."],
  ["Do points carry over?", "Monthly points last two months from issue. Yearly points last until one month after the term. Top-ups last twelve months. Paid points lock when your plan ends. Resubscribing unlocks any that have not expired. Older cash purchases keep their value."],
  ["How do I cancel?", "In Plan and billing, choose Cancel plan. Your access lasts through the paid period."],
]


function useStripe(runtime: AppRuntime, viewer: Viewer | undefined, plan: Plan, choice: PlanChoice, back: string) {
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)
  const go = async () => {
    if (viewer === undefined || plan === "Free") return
    setBusy(true)
    const outcome = await attempt(runtime, choice === "Checkout" ? choosePlan(viewer.id, plan, back) : openPortal(viewer.id, plan))
    setBusy(false)
    if (outcome.kind === "failed") toast({ title: outcome.error?.reason ?? "Stripe's page did not open. Try again.", variant: "danger" })
  }
  return { busy, go }
}

function PlanButton({ runtime, viewer, account, plan, choice, back }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly account: Account | undefined; readonly plan: Plan; readonly choice: PlanChoice; readonly back: string }) {
  const { busy, go } = useStripe(runtime, viewer, plan, choice, back)
  const [cancelling, setCancelling] = useState(false)
  switch (choice) {
    case "SignInFirst":
      return <Button asChild variant={plan === "Free" ? "outline" : "primary"}><Link to={plan === "Free" ? to.signin : to.choose(plan)}>{plan === "Free" ? "Start free" : `Choose ${priceText(plan)}`}</Link></Button>
    case "Yours":
      return <span className="flex items-center gap-1.5 text-sm font-medium"><Icon name="check" />Your plan</span>
    case "Checkout":
      return <Button loading={busy} disabled={busy} onClick={() => void go()}>Choose {priceText(plan)}</Button>
    case "Portal":
      return <Button variant="outline" loading={busy} disabled={busy} onClick={() => void go()}>Move to {priceText(plan)}</Button>
    case "EndPlan":
      return (
        <>
          <Button variant="outline" onClick={() => setCancelling(true)}>Move to {priceText(plan)}</Button>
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

function Chosen({ runtime, viewer, plan, choice }: { readonly runtime: AppRuntime; readonly viewer: Viewer; readonly plan: PaidPlan; readonly choice: "Checkout" | "Portal" }) {
  const { busy, go } = useStripe(runtime, viewer, plan, choice, "")
  return (
    <Alert role="status">
      <div className="flex flex-wrap items-center gap-3">
        <span className="grow">{offerText(plan)}</span>
        <Button size="sm" loading={busy} disabled={busy} onClick={() => void go()}>Continue to Stripe</Button>
      </div>
    </Alert>
  )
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
  return <Plans key={chosen ?? account?.plan} runtime={runtime} viewer={viewer} account={account} chosen={chosen} notice={notice} back={back} returnTo={project === undefined ? "" : to.tab(project, "design")} />
}

export function Pricing({ runtime, viewer, chosen, from }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly chosen: PaidPlan | undefined; readonly from: string | undefined }) {
  return viewer === undefined ? <Plans runtime={runtime} viewer={undefined} account={undefined} notice={undefined} back={undefined} returnTo="" /> : <YourPlans runtime={runtime} viewer={viewer} chosen={chosen} from={from} />
}

const choiceFor = (viewer: Viewer | undefined, account: Account | undefined, plan: Plan): PlanChoice =>
  viewer === undefined ? "SignInFirst" : account === undefined ? "NoChoice" : choiceOn(account, true, plan)

function Plans({ runtime, viewer, account, chosen, notice, back, returnTo }: { readonly runtime: AppRuntime; readonly viewer: Viewer | undefined; readonly account: Account | undefined; readonly chosen?: PaidPlan; readonly notice: ReactNode; readonly back: ReactNode; readonly returnTo: string }) {
  const initial = tierOf(chosen ?? account?.plan ?? "Free")
  const [yearly, setYearly] = useState(initial.annual)
  const [points, setPoints] = useState(initial.points || 100)
  const shown = plans.filter((p) => p === "Free" || (annualPlan(p) === yearly && tierOf(p).points === points))
  const pending = chosen && shown.includes(chosen) ? choiceFor(viewer, account, chosen) : undefined
  const levels = plans.filter((p) => p !== "Free" && !annualPlan(p) && !businessPlan(p))
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-10">
      <div className="flex flex-col gap-4">
        {back}
        <h1 className="text-3xl font-semibold tracking-tight">Pricing</h1>
        {notice}
        {viewer && chosen && (pending === "Checkout" || pending === "Portal") ? <Chosen runtime={runtime} viewer={viewer} plan={chosen} choice={pending} /> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-2 text-sm font-medium">Monthly points
          <Select id="plan-points" value={String(points)} onValueChange={(next) => setPoints(Number(next))}>
            {levels.map((p) => <option key={p} value={tierOf(p).points}>{count(tierOf(p).points)}</option>)}
          </Select>
        </label>
        <label className="flex flex-col gap-2 text-sm font-medium">Billing
          <Select id="plan-interval" value={yearly ? "year" : "month"} onValueChange={(next) => setYearly(next === "year")}>
            <option value="month">Monthly</option>
            <option value="year">Yearly · two months free</option>
          </Select>
        </label>
      </div>
      <ul aria-label="Plans" className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {shown.map((plan) => (
          <li key={plan} aria-label={plan === "Free" ? plan : businessPlan(plan) ? "Business" : "Pro"} className="flex flex-col gap-4 rounded-xl border border-border bg-card p-5 shadow-sm aria-[current=true]:border-ring" aria-current={plan === account?.plan ? "true" : undefined}>
            <strong>{plan === "Free" ? plan : businessPlan(plan) ? "Business" : "Pro"}</strong>
            <h2 className="flex items-baseline gap-1.5"><span className="text-2xl font-semibold tracking-tight">{plan === "Free" ? "$0" : priceText(plan)}</span>{plan === "Free" ? null : <span className="text-sm text-muted-foreground">{periodText(plan)}</span>}</h2>
            <p><strong className="tabular-nums">{count(pointCents(allowanceOf(plan)) / 100)}</strong> points a month</p>
            <ul className="flex flex-1 flex-col gap-1 text-sm text-muted-foreground">{gives(plan).map((give) => <li key={give}>{give}</li>)}<li>{roomSaid(addressBytesOf(plan))} per app address</li></ul>
            <div><PlanButton runtime={runtime} viewer={viewer} account={account} plan={plan} choice={choiceFor(viewer, account, plan)} back={returnTo} /></div>
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">Design Studio plans belong to individuals. Projects, viewers and team members are unlimited. Each person spends their own points.</p>
      <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
        <section aria-labelledby="price-call" className="flex flex-col gap-3">
          <h2 id="price-call" className="text-lg font-semibold tracking-tight">What each message uses</h2>
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border bg-card">
            {sizes.map((size) => (
              <li key={size} className="flex items-center gap-3 p-3">
                <span className="flex grow flex-col"><strong>{size}</strong><span className="text-sm text-muted-foreground">{sizeHints[size]}</span><span className="text-xs text-muted-foreground">{allowed("Free", "Send", size) ? "On every plan" : "On paid plans"}</span></span>
                <span className="text-sm whitespace-nowrap tabular-nums">Actual provider cost × 2.5</span>
              </li>
            ))}
            {(["CreateApp", "UpdateApp"] as const).map((work) => (
              <li key={work} className="flex items-center gap-3 p-3">
                <span className="flex grow flex-col"><strong>{work === "CreateApp" ? "Create app" : "Update app"}</strong><span className="text-sm text-muted-foreground">{work === "CreateApp" ? "Turns your design into a real app." : "Brings the app up to date with the design."}</span><span className="text-xs text-muted-foreground">On paid plans</span></span>
                <span className="text-sm whitespace-nowrap tabular-nums">Est. {count(pointCents(costOf(work, "Normal")) / 100)} points at estimated usage</span>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="price-free" className="flex flex-col gap-3">
          <h2 id="price-free" className="text-lg font-semibold tracking-tight">No Slop usage charge</h2>
          <ul className="flex flex-col gap-2">{never.map((item) => <li key={item} className="flex items-start gap-2"><Icon name="check" className="mt-1 text-ok" />{item}</li>)}</ul>
        </section>
      </div>
      <dl className="grid grid-cols-1 gap-6 md:grid-cols-2">
        {answers.map(([question, answer]) => <div key={question} className="flex flex-col gap-1"><dt className="font-medium">{question}</dt><dd className="text-muted-foreground">{answer}</dd></div>)}
      </dl>
    </div>
  )
}
