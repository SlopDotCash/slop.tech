// spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Try before paying"
import { Button, Checkbox, cn, Input, Label } from "@repo/ui"
import { freeBuildSeconds, freePromptLimit, hourSeconds, markupPercent, milliPerCent, offerPrice, type WorkspaceOffer, workspaceTiers } from "@vc/billing"
import { type ReactNode, useState } from "react"
import { Link } from "../../Link.tsx"
import { usd } from "../../money.ts"
import { startHref } from "../../routes.ts"
import { defaultMachine, groups, type Price, prices, standardPoints, trial } from "./catalog.ts"
import { type Dial, dials, presets, quote, type Usage } from "./estimate.ts"

const card = "flex flex-col gap-5 rounded-lg border border-border bg-card p-6"
const big = "text-4xl font-medium tracking-tighter tabular-nums"

function Disclosure({ summary, children }: { readonly summary: string; readonly children: ReactNode }) {
  return (
    <details className="group">
      <summary className="inline-flex cursor-pointer list-none items-center gap-2 py-1 text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
        <span aria-hidden className="size-1.5 -rotate-45 border-r-[1.5px] border-b-[1.5px] border-current transition-transform group-open:rotate-45" />
        {summary}
      </summary>
      <div className="flex flex-col gap-3 pt-3">{children}</div>
    </details>
  )
}

type Audience = { readonly viewer: { readonly orgs: ReadonlyArray<unknown> } | undefined }
type Cadence = WorkspaceOffer["cadence"]

type PricingPage = Audience & {
  readonly cadence: Cadence
  readonly onCadence: (cadence: Cadence) => void
}

function BillingLink({ viewer, offer }: Audience & { readonly offer: WorkspaceOffer }) {
  const label = !viewer ? "Get started" : viewer.orgs.length ? "Open billing" : "Continue setup"
  return <Button asChild className="mt-auto"><Link to={startHref({ place: "start", offer })}>{label}</Link></Button>
}

function CadenceSwitch({ cadence, change }: { readonly cadence: Cadence; readonly change: (value: Cadence) => void }) {
  return (
    <div role="group" aria-label="Billing cadence" className="flex flex-wrap items-center gap-1 rounded-lg bg-muted p-1">
      <Button variant={cadence === "month" ? "primary" : "ghost"} aria-pressed={cadence === "month"} onClick={() => change("month")}>Monthly</Button>
      <Button variant={cadence === "year" ? "primary" : "ghost"} aria-pressed={cadence === "year"} onClick={() => change("year")}>Annual · 2 months free</Button>
    </div>
  )
}

export function Pricing({ viewer, cadence, onCadence }: PricingPage) {
  return (
    <section data-story='spec/billing/index.md, "Story: Know what everything costs"' aria-label="Workspace plans" className="mx-auto flex max-w-5xl flex-col gap-7 py-6 sm:py-12">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-4xl font-semibold tracking-tight">Pricing</h1>
        <CadenceSwitch cadence={cadence} change={onCadence} />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        <div className={card} data-story='spec/billing/index.md, "Story: Try before paying"'>
          <h2 className="text-xl font-semibold">Free trial</h2>
          <span className={big}>$0</span>
          <p>Try your first project.</p>
          <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
            <li>{freePromptLimit} prompts and {freeBuildSeconds / hourSeconds} hours of builds</li>
            <li>Up to {trial.days} days</li>
            <li>No card required</li>
          </ul>
          <Button asChild variant="outline" className="mt-auto"><Link to={viewer ? "/" : "/signin?mode=join"}>{viewer ? "Start a project" : "Start free"}</Link></Button>
        </div>
        {(["Pro", "Business"] as const).map((plan) => {
          const offer = { plan, cadence, points: standardPoints[plan] }
          const pro = plan === "Pro"
          return <div key={plan} role="group" aria-label={plan + " plan"} className={cn(card, pro && "border-primary")}>
            <h2 className="text-xl font-semibold">{plan}</h2>
            <div className="flex flex-wrap items-baseline gap-2">
              <output aria-label={plan + " price"} className={big}>{usd(offerPrice(offer), 0)}</output>
              <span className="text-muted-foreground">/ {cadence === "year" ? "year" : "month"}</span>
            </div>
            <p>{pro ? "Build and ship regularly." : "Run multiple projects with your team."}</p>
            <ul className="flex flex-col gap-2 text-sm text-muted-foreground">
              <li>{pro ? "Generation, builds and hosting" : "Twice the included usage of Pro"}</li>
              <li>All builders included</li>
              <li>{pro ? "Workspace spending limits" : "Spending reports and invoice exports"}</li>
            </ul>
            <BillingLink viewer={viewer} offer={offer} />
          </div>
        })}
      </div>
      <Link className="self-center text-sm underline underline-offset-4" to={cadence === "year" ? "/pricing/usage?cadence=year" : "/pricing/usage"}>Estimate usage</Link>
    </section>
  )
}

const swatch = (tone: string) => <span aria-hidden className={cn("size-2.5 shrink-0 rounded-sm", tone)} />

function Receipt({ usage, offer }: { readonly usage: Usage; readonly offer: WorkspaceOffer }) {
  const q = quote(usage, offer)
  const usageCents = q.provider + q.markup + q.rounding
  const paid = usageCents ? (usageCents - q.included) / usageCents : 0
  const parts = [
    { value: q.provider * paid, tone: "bg-foreground", label: "Base usage" },
    { value: q.markup * paid, tone: "bg-info", label: "Markup" },
    { value: q.rounding * paid, tone: "bg-warn", label: "Hourly rate rounding" },
    { value: q.included, tone: "bg-card ring-1 ring-input ring-inset", label: "Included usage" },
  ].filter((p) => p.value > 0)
  const sum = parts.reduce((n, p) => n + p.value, 0) || 1
  const line = (tone: string, label: string, value: ReactNode) => <div className="flex items-center gap-2">{swatch(tone)}<span>{label}</span><span className="ml-auto tabular-nums">{value}</span></div>
  return (
    <div aria-label="Receipt" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
      <div className="flex items-baseline justify-between"><span className="text-muted-foreground">Monthly resource value</span><output className={big} aria-label="Monthly total">{usd(q.total)}</output></div>
      <div role="img" aria-label="Monthly costs with included usage outlined" className="flex h-2.5 gap-px overflow-hidden rounded-full bg-muted">
        {parts.map((p) => <span key={p.label} title={p.label} className={p.tone} style={{ width: `${((p.value / sum) * 100).toFixed(2)}%` }} />)}
      </div>
      <div className="flex flex-col gap-1">
        {line("bg-foreground", "Base usage", usd(q.provider))}
        {line("bg-info", "Infrastructure adjustment 80%", usd(q.markup))}
        {q.rounding > 0 ? line("bg-warn", "Hourly rate rounding", usd(q.rounding)) : null}
        {line("bg-card ring-1 ring-input ring-inset", `Included usage (of ${usd(q.credit)})`, <output aria-label="Included usage applied">{usd(-q.included)}</output>)}
        {line("bg-card", "Beyond included usage", <output aria-label="Beyond included usage">{usd(q.total - q.included)}</output>)}
        {line("bg-input", `${offer.plan} workspace · ${offer.cadence === "year" ? "paid annually" : "paid monthly"}`, <output aria-label="Workspace payment">{usd(q.plan)}</output>)}
      </div>
      <Disclosure summary="Every line">
        {q.lines.length === 0 ? <span className="text-sm text-muted-foreground">Nothing yet</span> : (
          <div className="flex flex-col gap-1 text-sm">
            <div className="flex gap-2 text-xs text-muted-foreground"><span className="ml-auto">Base rate</span><span className="w-16 text-right">Usage value</span></div>
            {q.lines.map((l) => (
              <div key={l.line} className="flex gap-2">
                <span className="truncate">{l.line}</span>
                <span className="ml-auto text-muted-foreground tabular-nums">{usd(l.provider)}</span>
                <span className="w-16 text-right tabular-nums">{usd(l.pay)}</span>
              </div>
            ))}
          </div>
        )}
      </Disclosure>
    </div>
  )
}

function Estimate({ offer, change, usage, adjust }: {
  readonly offer: WorkspaceOffer
  readonly change: (offer: WorkspaceOffer) => void
  readonly usage: Usage
  readonly adjust: (usage: Usage, preview?: boolean) => void
}) {
  const same = (a: Usage, b: Usage) => (Object.keys(a) as Array<keyof Usage>).every((k) => a[k] === b[k])
  return (
    <section data-story='spec/billing/index.md, "Story: Know what everything costs"' aria-label="Estimate" className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-8">
      <div className="flex flex-col gap-6">
        <label className="flex items-center justify-between gap-3">
          Estimate for
          <select value={offer.plan} onChange={(event) => {
            const plan = event.target.value
            if (plan === "Pro" || plan === "Business") change({ ...offer, plan, points: standardPoints[plan] })
          }} className="rounded-md border border-input bg-background px-3 py-2 text-foreground">
            <option value="Pro">Pro workspace</option>
            <option value="Business">Business workspace</option>
          </select>
        </label>
        <label className="flex items-center justify-between gap-3">
          {offer.cadence === "year" ? "Annual plan" : "Monthly plan"}
          <select value={offer.points} onChange={(event) => change({ ...offer, points: Number(event.target.value) })} className="rounded-md border border-input bg-background px-3 py-2 text-foreground">
            {workspaceTiers.filter((tier) => tier >= standardPoints[offer.plan]).map((tier) => (
              <option key={tier} value={tier}>{usd(offerPrice({ ...offer, points: tier }), 0)} / {offer.cadence}</option>
            ))}
          </select>
        </label>
        <div role="group" aria-label="Examples" className="grid grid-cols-3 gap-2">
          {presets.map(([name, per, set]) => (
            <button
              key={name}
              type="button"
              aria-pressed={same(usage, set)}
              onClick={() => adjust(set)}
              className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2 text-left transition-colors hover:border-input aria-pressed:border-info aria-pressed:ring-1 aria-pressed:ring-info sm:p-3.5"
            >
              <span className="text-sm">{name}</span>
              <span className="text-lg font-medium tracking-tight tabular-nums sm:text-2xl">{usd(quote(set, offer).total)}</span>
              <span className="text-xs text-muted-foreground">{per}</span>
            </button>
          ))}
        </div>
        <Disclosure summary="Adjust">
          <p className="text-sm text-muted-foreground">Machines and checks use 4 vCPU and 8 GB at {usd(defaultMachine.hourlyCents)} an hour, billed by the second. We add up time across machines in the same project. Fractional usage carries toward your next run.</p>
          <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {(Object.keys(dials) as Dial[]).map((dial) => (
              <label key={dial} className="flex flex-col gap-1">
                <span className="flex justify-between text-sm"><span>{dials[dial].label}</span><span className="tabular-nums">{usage[dial]}</span></span>
                <Input
                  type="range"
                  min={0}
                  max={dials[dial].max}
                  step={dials[dial].step}
                  value={usage[dial]}
                  onChange={(event) => adjust({ ...usage, [dial]: Number(event.target.value) }, true)}
                  onPointerUp={() => adjust(usage)}
                  onKeyUp={() => adjust(usage)}
                  onBlur={() => adjust(usage)}
                  className="h-auto border-0 bg-transparent px-0 accent-info"
                />
              </label>
            ))}
            <Label className="justify-between font-normal">
              Postgres
              <Checkbox checked={usage.postgres} onCheckedChange={(checked) => adjust({ ...usage, postgres: checked === true })} />
            </Label>
          </div>
        </Disclosure>
      </div>
      <div className="flex flex-col gap-3">
        <Receipt usage={usage} offer={offer} />
        <p className="text-sm text-muted-foreground">Estimates cover the dollar value of infrastructure usage only. Generation in Studio is additional. Your own agent bills you separately. Domain registration and renewal are quoted separately.</p>
      </div>
    </section>
  )
}

function PriceCells({ price }: { readonly price: Price }) {
  if (price.millicents === "surplus") return <><td className="px-4 py-2 text-right text-muted-foreground">Varies by model and request</td><td className="px-4 py-2 text-right font-semibold">2.5× actual Surplus cost</td></>
  if (price.millicents === "github" || price.millicents === "own") return <><td className="px-4 py-2 text-right text-muted-foreground">Your provider bills you</td><td className="px-4 py-2 text-right font-semibold">No Slop charge</td></>
  const pay = "hourlyCents" in price ? price.hourlyCents * milliPerCent : price.millicents * (100 + markupPercent) / 100
  return <><td className="px-4 py-2 text-right tabular-nums">{usd(price.millicents / milliPerCent, 5)}</td><td className="px-4 py-2 text-right font-semibold tabular-nums">{usd(pay / milliPerCent, 5)}</td></>
}

function PriceList() {
  return (
    <Disclosure summary="Full price list">
      <span className="text-sm text-muted-foreground">Build and hosting rates include an 80% markup. Machine and browser rates round up to the nearest cent per hour and bill by the second.</span>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full border-collapse text-xs sm:text-sm">
          <thead><tr className="text-muted-foreground"><th className="px-4 py-2 text-left font-normal">Item</th><th className="px-4 py-2 text-right font-normal">Base rate</th><th className="px-4 py-2 text-right font-normal">Usage value</th></tr></thead>
          {groups.map(([group, label]) => (
            <tbody key={group}>
              <tr><th colSpan={3} scope="rowgroup" className="px-4 pt-5 pb-2 text-left font-semibold">{label}</th></tr>
              {prices.filter((p) => p.group === group).map((p) => (
                <tr key={p.item} className="border-t border-border">
                  <td className="px-4 py-2">{p.item} {p.unit ? <span className="block text-muted-foreground sm:inline">{p.unit}</span> : null}</td>
                  <PriceCells price={p} />
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
    </Disclosure>
  )
}

export function UsageEstimator({ viewer, estimate, cadence, initialUsage, onChange }: Audience & {
  readonly estimate: WorkspaceOffer | undefined
  readonly cadence: Cadence
  readonly initialUsage: Usage | undefined
  readonly onChange: (offer: WorkspaceOffer, usage: Usage) => void
}) {
  const [usage, setUsage] = useState(initialUsage ?? presets[1][2])
  const change = (next: WorkspaceOffer) => onChange(next, usage)
  const offer: WorkspaceOffer = estimate && estimate.points >= standardPoints[estimate.plan]
    ? { ...estimate, cadence }
    : { plan: "Pro", cadence, points: standardPoints.Pro }
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-8 py-6 sm:py-12">
      <Link to={offer.cadence === "year" ? "/pricing?cadence=year" : "/pricing"} className="self-start text-sm underline underline-offset-4">Compare plans</Link>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-semibold tracking-tight">Usage estimator</h1>
        <CadenceSwitch cadence={offer.cadence} change={(value) => change({ ...offer, cadence: value })} />
      </div>
      <Estimate offer={offer} change={change} usage={usage} adjust={(next, preview) => {
        setUsage(next)
        if (!preview && next !== initialUsage) onChange(offer, next)
      }} />
      <BillingLink viewer={viewer} offer={offer} />
      <PriceList />
    </div>
  )
}
