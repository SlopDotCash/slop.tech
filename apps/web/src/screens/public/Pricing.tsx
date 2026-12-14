// spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Try before paying"
import { Button, Checkbox, cn, Input, Label } from "@repo/ui"
import { freeBuildSeconds, freePromptLimit, hourSeconds, markupPercent, milliPerCent, offerPrice, pointUnits, type WorkspaceOffer, workspaceTiers } from "@vc/billing"
import { type ReactNode, useState } from "react"
import { Link } from "../../Link.tsx"
import { points, usd } from "../../money.ts"
import { billingHref, startHref } from "../../routes.ts"
import type { Viewer } from "../../session.vibe"
import { builder, defaultMachine, groups, type Price, prices, trial } from "./catalog.ts"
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

function BillingLink({ viewer, offer }: { readonly viewer: Viewer | undefined; readonly offer: WorkspaceOffer }) {
  if (!viewer?.orgs.length) return <Button asChild className="mt-auto self-start"><Link to={startHref({ place: "start", offer })}>{viewer ? "Continue setup" : "Get started"}</Link></Button>
  if (viewer.orgs.length === 1) return <Button asChild className="mt-auto self-start"><Link to={billingHref(viewer.orgs[0].id, offer)}>Open billing</Link></Button>
  return <Disclosure summary="Choose a workspace for billing">
    {viewer.orgs.map((org) => <Link key={org.id} to={billingHref(org.id, offer)} className="wrap-anywhere">{org.name}</Link>)}
  </Disclosure>
}

function Plans({ viewer, offer, change }: {
  readonly viewer: Viewer | undefined
  readonly offer: WorkspaceOffer
  readonly change: (offer: WorkspaceOffer) => void
}) {
  return (
    <section aria-label="Workspace plans" className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div role="group" aria-label="Billing cadence" className="flex flex-wrap gap-2">
          <Button variant={offer.cadence === "month" ? undefined : "outline"} aria-pressed={offer.cadence === "month"} onClick={() => change({ ...offer, cadence: "month" })}>Monthly</Button>
          <Button variant={offer.cadence === "year" ? undefined : "outline"} aria-pressed={offer.cadence === "year"} onClick={() => change({ ...offer, cadence: "year" })}>Annual · 2 months free</Button>
        </div>
        <label className="flex items-center gap-3 text-sm">
          Monthly points
          <select value={offer.points} onChange={(event) => change({ ...offer, points: Number(event.target.value) })} className="rounded-md border border-input bg-background px-3 py-2 text-foreground">
            {workspaceTiers.map((tier) => <option key={tier} value={tier}>{tier.toLocaleString("en-US")} points</option>)}
          </select>
        </label>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className={card}>
          <strong>Free trial</strong>
          <div className="flex items-baseline gap-2"><span className={big}>{usd(0, 0)}</span></div>
          <ul className="flex flex-col gap-2 text-sm">
            <li>{freePromptLimit} prompts and {freeBuildSeconds / hourSeconds} hours of machine builds for your first workspace.</li>
            <li>Automatic repairs and retries use the original prompt.</li>
            <li>{points(trial.cents)} for other usage and extra build time.</li>
            <li>Up to {trial.days} days while trial points remain.</li>
            <li>No card required. Paid work pauses at zero or your cap.</li>
          </ul>
          {!viewer ? <Button asChild variant="outline" className="mt-auto self-start"><Link to="/signin?mode=join">Start free</Link></Button> : null}
        </div>
        {(["Pro", "Business"] as const).map((plan) => {
          const price = offerPrice({ ...offer, plan })
          return <div key={plan} aria-label={`${plan} plan`} className={cn(card, plan === offer.plan && "border-primary")}>
            <strong>{plan}</strong>
            <div className="flex flex-wrap items-baseline gap-2"><output aria-label={`${plan} price`} className={big}>{usd(price, 0)}</output><span className="text-muted-foreground">/ {offer.cadence === "year" ? "year" : "month"}</span></div>
            <ul className="flex flex-col gap-2 text-sm">
              <li>{offer.points.toLocaleString("en-US")} points per workspace each month.</li>
              <li>All builders included at no added cost.</li>
              {plan === "Business" ? <li>Monthly team spending reports and invoice exports.</li> : null}
              <li>{offer.cadence === "year" ? "Pay annually. Points arrive in 12 monthly installments and expire one month after the annual term ends." : "Unused points roll over for one month and expire after two billing cycles."}</li>
              <li>Top up {usd(plan === "Pro" ? 1500 : 3000, 0)} per 50 points, valid for 12 months.</li>
            </ul>
            <BillingLink viewer={viewer} offer={{ ...offer, plan }} />
          </div>
        })}
      </div>
      <Disclosure summary="How points and subscriptions work">
        <p>Points cover generation, compute and hosting. Every {pointUnits / 10} existing credits convert to 10 points. Your paid balance keeps its value. Subscription payments and cash purchases are shown in dollars.</p>
        <p>When a paid plan ends, unexpired paid points are suspended. Subscribe to a paid plan before they expire to use them again. Top-ups do not start a subscription.</p>
        <p>An Owner or Billing member approves the quote in Billing. Existing per-builder subscriptions continue at {usd(builder.cents, 0)} per builder per month with {points(builder.includedCents)} per builder.</p>
        <p>GitHub Actions costs 0 points to Slop. GitHub may bill you separately. Slop charges nothing extra for your own agent subscription or API key.</p>
      </Disclosure>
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
      <div className="flex items-baseline justify-between"><span className="text-muted-foreground">Monthly usage</span><output className={big} aria-label="Monthly total">{points(q.total)}</output></div>
      <div role="img" aria-label="Monthly costs with included usage outlined" className="flex h-2.5 gap-px overflow-hidden rounded-full bg-muted">
        {parts.map((p) => <span key={p.label} title={p.label} className={p.tone} style={{ width: `${((p.value / sum) * 100).toFixed(2)}%` }} />)}
      </div>
      <div className="flex flex-col gap-1">
        {line("bg-foreground", "Base usage", points(q.provider))}
        {line("bg-info", "Infrastructure adjustment 80%", points(q.markup))}
        {q.rounding > 0 ? line("bg-warn", "Hourly rate rounding", points(q.rounding)) : null}
        {line("bg-card ring-1 ring-input ring-inset", `Points used (of ${points(q.credit)})`, <output aria-label="Included points applied">{points(-q.included)}</output>)}
        {line("bg-card", "Additional points needed", <output aria-label="Additional points needed">{points(q.total - q.included)}</output>)}
        {line("bg-input", `${offer.plan} workspace · ${offer.cadence === "year" ? "paid annually" : "paid monthly"}`, <output aria-label="Workspace payment">{usd(q.plan)}</output>)}
      </div>
      <Disclosure summary="Every line">
        {q.lines.length === 0 ? <span className="text-sm text-muted-foreground">Nothing yet</span> : (
          <div className="flex flex-col gap-1 text-sm">
            <div className="flex gap-2 text-xs text-muted-foreground"><span className="ml-auto">Base points</span><span className="w-16 text-right">Points used</span></div>
            {q.lines.map((l) => (
              <div key={l.line} className="flex gap-2">
                <span className="truncate">{l.line}</span>
                <span className="ml-auto text-muted-foreground tabular-nums">{points(l.provider)}</span>
                <span className="w-16 text-right tabular-nums">{points(l.pay)}</span>
              </div>
            ))}
          </div>
        )}
      </Disclosure>
    </div>
  )
}

function Estimate({ offer, change }: { readonly offer: WorkspaceOffer; readonly change: (offer: WorkspaceOffer) => void }) {
  const [usage, setUsage] = useState<Usage>(presets[1][2])
  const same = (a: Usage, b: Usage) => (Object.keys(a) as Array<keyof Usage>).every((k) => a[k] === b[k])
  return (
    <section aria-label="Estimate" className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-8">
      <div className="flex flex-col gap-6">
        <label className="flex items-center justify-between gap-3">
          Estimate for
          <select value={offer.plan} onChange={(event) => {
            const plan = event.target.value
            if (plan === "Pro" || plan === "Business") change({ ...offer, plan })
          }} className="rounded-md border border-input bg-background px-3 py-2 text-foreground">
            <option value="Pro">Pro workspace</option>
            <option value="Business">Business workspace</option>
          </select>
        </label>
        <div role="group" aria-label="Examples" className="grid grid-cols-3 gap-2">
          {presets.map(([name, per, set]) => (
            <button
              key={name}
              type="button"
              aria-pressed={same(usage, set)}
              onClick={() => setUsage(set)}
              className="flex flex-col gap-1 rounded-lg border border-border bg-card p-2 text-left transition-colors hover:border-input aria-pressed:border-info aria-pressed:ring-1 aria-pressed:ring-info sm:p-3.5"
            >
              <span className="text-sm">{name}</span>
              <span className="text-lg font-medium tracking-tight tabular-nums sm:text-2xl">{points(quote(set, offer).total)}</span>
              <span className="text-xs text-muted-foreground">{per}</span>
            </button>
          ))}
        </div>
        <Disclosure summary="Adjust">
          <p className="text-sm text-muted-foreground">Machines and checks use 4 vCPU and 8 GB at {points(defaultMachine.hourlyCents)} an hour, billed by the second. We add up time across machines in the same project. Fractional usage carries toward your next run.</p>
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
                  onChange={(event) => setUsage({ ...usage, [dial]: Number(event.target.value) })}
                  className="h-auto border-0 bg-transparent px-0 accent-info"
                />
              </label>
            ))}
            <Label className="justify-between font-normal">
              Postgres
              <Checkbox checked={usage.postgres} onCheckedChange={(checked) => setUsage({ ...usage, postgres: checked === true })} />
            </Label>
          </div>
        </Disclosure>
      </div>
      <div className="flex flex-col gap-3">
        <Receipt usage={usage} offer={offer} />
        <p className="text-sm text-muted-foreground">Estimates show infrastructure usage before included points. Generation varies with actual Surplus cost and is additional. Paid work pauses when points run out or a cap is reached. Top up or raise the cap to resume. Custom domain estimates cover hosting only. Registration and renewal prices vary by domain and are quoted separately.</p>
      </div>
    </section>
  )
}

function PriceCells({ price }: { readonly price: Price }) {
  if (price.millicents === "surplus") return <><td className="px-4 py-2 text-right text-muted-foreground">Varies by model and request</td><td className="px-4 py-2 text-right font-semibold">2.5× actual Surplus cost in points</td></>
  if (price.millicents === "github" || price.millicents === "own") return <><td className="px-4 py-2 text-right text-muted-foreground">Your provider bills you</td><td className="px-4 py-2 text-right font-semibold">0 points to Slop</td></>
  const pay = "hourlyCents" in price ? price.hourlyCents * milliPerCent : price.millicents * (100 + markupPercent) / 100
  return <><td className="px-4 py-2 text-right tabular-nums">{points(price.millicents / milliPerCent, 5)}</td><td className="px-4 py-2 text-right font-semibold tabular-nums">{points(pay / milliPerCent, 5)}</td></>
}

function PriceList() {
  return (
    <Disclosure summary="Full price list">
      <span className="text-sm text-muted-foreground">Internal builds and hosting use points at 1.80× provider cost. Generation uses points at 2.5× actual Surplus cost. Convert dollar rates to points by dividing by {(pointUnits / 100).toFixed(2)}. Machine and browser hourly quotes round up once in increments of {points(1, 5)} and bill by the second. GitHub Actions has no Slop charge.</span>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full border-collapse text-xs sm:text-sm">
          <thead><tr className="text-muted-foreground"><th className="px-4 py-2 text-left font-normal">Item</th><th className="px-4 py-2 text-right font-normal">Base points</th><th className="px-4 py-2 text-right font-normal">Points used</th></tr></thead>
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

export function Pricing({ viewer }: { readonly viewer: Viewer | undefined }) {
  const [offer, setOffer] = useState<WorkspaceOffer>({ plan: "Pro", cadence: "month", points: 100 })
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-12 pt-2 sm:gap-16 sm:pt-10">
      <h1 className="sr-only">Pricing</h1>
      <Plans viewer={viewer} offer={offer} change={setOffer} />
      <Estimate offer={offer} change={setOffer} />
      <PriceList />
    </div>
  )
}
