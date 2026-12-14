// spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Try before paying"
import { Button, Checkbox, cn, Input, Label } from "@repo/ui"
import { freeBuildSeconds, freePromptLimit, hourSeconds, markupPercent, milliPerCent } from "@vc/billing"
import { type ReactNode, useState } from "react"
import { Link } from "../../Link.tsx"
import { credits, usd } from "../../money.ts"
import type { Viewer } from "../../session.vibe"
import { to } from "../../shell/where.ts"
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

function Plans({ viewer }: { readonly viewer: Viewer | undefined }) {
  const start = viewer ? null : <Button asChild variant="outline" className="mt-auto self-start"><Link to="/signin?mode=join">Start free</Link></Button>
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className={card}>
        <strong>Free</strong>
        <div className="flex flex-wrap items-baseline gap-2"><span className={big}>{freePromptLimit} prompts</span><span>+ {freeBuildSeconds / hourSeconds} hours of machine builds</span></div>
        <ul className="flex flex-col gap-2">
          <li>One allowance for your first workspace. No card required.</li>
          <li>{credits(trial.cents, 0)} for other usage and extra build time. Free ends after {trial.days} days or when those credits run out.</li>
          <li>Automatic repairs and retries use the original prompt. Choose Builder for more prompts.</li>
        </ul>
        {start}
      </div>
      <div className={card}>
        <strong>Builder</strong>
        <div className="flex flex-wrap items-baseline gap-2"><span className={big}>{usd(builder.cents, 0)}</span><span className="text-muted-foreground">per builder per month</span></div>
        <ul className="flex flex-col gap-2">
          <li>Subscriptions, prorated payments and top-ups grant 1.5 credits per $1 paid. One credit has $1 face value.</li>
          <li>Each builder adds {credits(builder.includedCents)} to your team’s monthly balance.</li>
          <li>Add a builder halfway through the month for {usd(builder.cents / 2)} and get {credits(builder.includedCents / 2)} for the rest of that month.</li>
          <li>Owners, Admins and Developers count as builders. Billing members and reviewers are free.</li>
          <li>Slop runners and Boat compute on Linux, macOS and Windows, plus hosting, use credits at 1.80× provider cost. Machine and browser hourly quotes round up once.</li>
          <li>Surplus generation uses credits at 2.5× actual provider cost (150% markup). Prices vary by model and request; fractions carry forward.</li>
          <li>GitHub Actions costs 0 credits to Slop. GitHub may bill you separately.</li>
          <li>Slop charges nothing extra for your own agent subscription or API key.</li>
        </ul>
        <p className="mt-auto text-sm text-muted-foreground">An Owner or Billing member approves the quote in Billing. A $25 top-up adds 37.50 credits; it does not start a subscription.</p>
        {!viewer ? (
          <Button asChild className="self-start"><Link to="/signin?mode=in">Sign in for Builder</Link></Button>
        ) : viewer.orgs.length === 0 ? (
          <Button asChild className="self-start"><Link to={to.home(viewer)}>Continue setup</Link></Button>
        ) : viewer.orgs.length === 1 ? (
          <Button asChild className="self-start"><Link to={to.orgPlace(viewer.orgs[0].id, "billing")}>Open billing</Link></Button>
        ) : (
          <Disclosure summary="Choose a workspace for billing">
            {viewer.orgs.map((org) => <Link key={org.id} to={to.orgPlace(org.id, "billing")} className="wrap-anywhere">{org.name}</Link>)}
          </Disclosure>
        )}
      </div>
    </div>
  )
}

const swatch = (tone: string) => <span aria-hidden className={cn("size-2.5 shrink-0 rounded-sm", tone)} />

function Receipt({ usage, builders }: { readonly usage: Usage; readonly builders: number }) {
  const q = quote(usage, builders)
  const usageCents = q.provider + q.markup + q.rounding
  const paid = usageCents ? (usageCents - q.included) / usageCents : 0
  const parts = [
    { value: q.provider * paid, tone: "bg-foreground", label: "Provider price" },
    { value: q.markup * paid, tone: "bg-info", label: "Markup" },
    { value: q.rounding * paid, tone: "bg-warn", label: "Hourly rate rounding" },
    { value: q.included, tone: "bg-card ring-1 ring-input ring-inset", label: "Included usage" },
  ].filter((p) => p.value > 0)
  const sum = parts.reduce((n, p) => n + p.value, 0) || 1
  const line = (tone: string, label: string, value: ReactNode) => <div className="flex items-center gap-2">{swatch(tone)}<span>{label}</span><span className="ml-auto tabular-nums">{value}</span></div>
  return (
    <div aria-label="Receipt" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
      <div className="flex items-baseline justify-between"><span className="text-muted-foreground">Monthly usage</span><output className={big} aria-label="Monthly total">{credits(q.total)}</output></div>
      <div role="img" aria-label="Monthly costs with included usage outlined" className="flex h-2.5 gap-px overflow-hidden rounded-full bg-muted">
        {parts.map((p) => <span key={p.label} title={p.label} className={p.tone} style={{ width: `${((p.value / sum) * 100).toFixed(2)}%` }} />)}
      </div>
      <div className="flex flex-col gap-1">
        {line("bg-foreground", "Provider price", credits(q.provider))}
        {line("bg-info", "Infrastructure adjustment 80%", credits(q.markup))}
        {q.rounding > 0 ? line("bg-warn", "Hourly rate rounding", credits(q.rounding)) : null}
        {line("bg-card ring-1 ring-input ring-inset", `Credit used (of ${credits(q.credit)})`, <output aria-label="Included credits applied">{credits(-q.included)}</output>)}
        {line("bg-card", "Top-up credits needed", <output aria-label="Top-up credits needed">{credits(q.total - q.included)}</output>)}
        {line("bg-input", `${builders} ${builders === 1 ? "builder" : "builders"}`, <output aria-label="Monthly builder fee">{usd(q.plan)}</output>)}
      </div>
      <Disclosure summary="Every line">
        {q.lines.length === 0 ? <span className="text-sm text-muted-foreground">Nothing yet</span> : (
          <div className="flex flex-col gap-1 text-sm">
            <div className="flex gap-2 text-xs text-muted-foreground"><span className="ml-auto">Base credits</span><span className="w-16 text-right">Credits used</span></div>
            {q.lines.map((l) => (
              <div key={l.line} className="flex gap-2">
                <span className="truncate">{l.line}</span>
                <span className="ml-auto text-muted-foreground tabular-nums">{credits(l.provider)}</span>
                <span className="w-16 text-right tabular-nums">{credits(l.pay)}</span>
              </div>
            ))}
          </div>
        )}
      </Disclosure>
    </div>
  )
}

function Estimate() {
  const [usage, setUsage] = useState<Usage>(presets[1][2])
  const [count, setCount] = useState("1")
  const builders = Number(count)
  const valid = Number.isSafeInteger(builders) && builders > 0 && builders <= Number.MAX_SAFE_INTEGER / builder.cents
  const same = (a: Usage, b: Usage) => (Object.keys(a) as Array<keyof Usage>).every((k) => a[k] === b[k])
  return (
    <section aria-label="Estimate" className="grid items-start gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:gap-8">
      <div className="flex flex-col gap-6">
        <label className="flex items-center justify-between gap-3">
          Builders
          <Input type="number" inputMode="numeric" min={1} step={1} value={count} aria-invalid={!valid} onChange={(event) => setCount(event.target.value)} className="w-28 tabular-nums" />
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
              <span className="text-lg font-medium tracking-tight tabular-nums sm:text-2xl">{valid ? credits(quote(set, builders).total) : "—"}</span>
              <span className="text-xs text-muted-foreground">{per}</span>
            </button>
          ))}
        </div>
        <Disclosure summary="Adjust">
          <p className="text-sm text-muted-foreground">Machines and checks use 4 vCPU and 8 GB at {credits(defaultMachine.hourlyCents)} an hour, billed by the second. We add up time across machines in the same project. Fractional usage carries toward your next run.</p>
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
        {valid ? <Receipt usage={usage} builders={builders} /> : <p role="alert">Enter a whole number of builders, starting at one.</p>}
        <p className="text-sm text-muted-foreground">Estimates show infrastructure usage before included credits. Generation varies with actual Surplus cost and is additional. Paid work pauses when credits run out or a cap is reached; top up or raise the cap to resume. Custom domain estimates cover hosting only. Registration and renewal prices vary by domain and are quoted separately.</p>
      </div>
    </section>
  )
}

function PriceCells({ price }: { readonly price: Price }) {
  if (price.millicents === "surplus") return <><td className="px-4 py-2 text-right text-muted-foreground">Varies by model and request</td><td className="px-4 py-2 text-right font-semibold">2.5× actual Surplus cost in credits</td></>
  if (price.millicents === "github" || price.millicents === "own") return <><td className="px-4 py-2 text-right text-muted-foreground">Your provider bills you</td><td className="px-4 py-2 text-right font-semibold">0 credits to Slop</td></>
  const pay = "hourlyCents" in price ? price.hourlyCents * milliPerCent : price.millicents * (100 + markupPercent) / 100
  return <><td className="px-4 py-2 text-right tabular-nums">{credits(price.millicents / milliPerCent, 5)}</td><td className="px-4 py-2 text-right font-semibold tabular-nums">{credits(pay / milliPerCent, 5)}</td></>
}

function PriceList() {
  return (
    <Disclosure summary="Full price list">
      <span className="text-sm text-muted-foreground">Internal builds and hosting use credits at 1.80× provider cost. Machine and browser hourly quotes round up to 0.01 credits once and bill by the second. GitHub Actions has no Slop charge.</span>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full border-collapse text-xs sm:text-sm">
          <thead><tr className="text-muted-foreground"><th className="px-4 py-2 text-left font-normal">Item</th><th className="px-4 py-2 text-right font-normal">Base credits</th><th className="px-4 py-2 text-right font-normal">Credits used</th></tr></thead>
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
  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-12 pt-2 sm:gap-16 sm:pt-10">
      <h1 className="sr-only">Pricing</h1>
      <Plans viewer={viewer} />
      <Estimate />
      <PriceList />
    </div>
  )
}
