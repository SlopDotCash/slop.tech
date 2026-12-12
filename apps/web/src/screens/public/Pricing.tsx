// spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Try before paying"
import { Button, Checkbox, cn, Input, Label } from "@repo/ui"
import { markupPercent, milliPerCent } from "@vc/billing"
import { type ReactNode, useState } from "react"
import { Link } from "../../Link.tsx"
import { dollars, usd } from "../../money.ts"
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
        <strong>Trial</strong>
        <div className="flex items-baseline gap-2"><span className={big}>{dollars(trial.cents)}</span><span className="text-muted-foreground">of usage</span></div>
        <ul className="flex flex-col gap-2">
          <li>Sign in to generate apps for up to {trial.days} days while trial credit remains.</li>
          <li>No card required. Model calls never use your trial credit.</li>
        </ul>
        {start}
      </div>
      <div className={card}>
        <strong>Builder</strong>
        <div className="flex flex-wrap items-baseline gap-2"><span className={big}>{usd(builder.cents, 0)}</span><span className="text-muted-foreground">per builder per month</span></div>
        <ul className="flex flex-col gap-2">
          <li>Slop app generation is included with no per-call fee.</li>
          <li>Each builder adds {dollars(builder.includedCents)} to your team’s monthly infrastructure credit.</li>
          <li>Add a builder halfway through the month for {usd(builder.cents / 2)} and get {usd(builder.includedCents / 2)} in credit for the rest of that month.</li>
          <li>Owners, Admins and Developers count as builders. Billing members and reviewers are free.</li>
          <li>Machine time, builds and hosting cost the provider rate +{markupPercent}%. Machine and browser rates round up to the next cent per hour.</li>
          <li>Slop charges nothing extra for your own agent subscription or API key.</li>
        </ul>
        <p className="mt-auto text-sm text-muted-foreground">An Owner or Billing member approves the quote in Billing. Wallet top-ups are separate.</p>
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
    { value: q.plan, tone: "bg-input", label: "Builder plan" },
  ].filter((p) => p.value > 0)
  const sum = parts.reduce((n, p) => n + p.value, 0) || 1
  const line = (tone: string, label: string, value: ReactNode) => <div className="flex items-center gap-2">{swatch(tone)}<span>{label}</span><span className="ml-auto tabular-nums">{value}</span></div>
  return (
    <div aria-label="Receipt" className="flex flex-col gap-4 rounded-lg border border-border bg-card p-5">
      <div className="flex items-baseline justify-between"><span className="text-muted-foreground">A month</span><output className={big} aria-label="Monthly total">{usd(q.total)}</output></div>
      <div role="img" aria-label="Monthly costs with included usage outlined" className="flex h-2.5 gap-px overflow-hidden rounded-full bg-muted">
        {parts.map((p) => <span key={p.label} title={p.label} className={p.tone} style={{ width: `${((p.value / sum) * 100).toFixed(2)}%` }} />)}
      </div>
      <div className="flex flex-col gap-1">
        {line("bg-foreground", "Provider price", usd(q.provider))}
        {line("bg-info", `Markup ${markupPercent}%`, usd(q.markup))}
        {q.rounding > 0 ? line("bg-warn", "Hourly rate rounding", usd(q.rounding)) : null}
        {line("bg-card ring-1 ring-input ring-inset", `Credit used (of ${usd(q.credit)})`, <output aria-label="Infrastructure credit applied">{usd(-q.included)}</output>)}
        {line("bg-input", `${builders} ${builders === 1 ? "builder" : "builders"}`, <output aria-label="Monthly builder fee">{usd(q.plan)}</output>)}
      </div>
      <Disclosure summary="Every line">
        {q.lines.length === 0 ? <span className="text-sm text-muted-foreground">Nothing yet</span> : (
          <div className="flex flex-col gap-1 text-sm">
            <div className="flex gap-2 text-xs text-muted-foreground"><span className="ml-auto">Provider</span><span className="w-16 text-right">You pay</span></div>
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
              <span className="text-lg font-medium tracking-tight tabular-nums sm:text-2xl">{valid ? usd(quote(set, builders).total) : "—"}</span>
              <span className="text-xs text-muted-foreground">{per}</span>
            </button>
          ))}
        </div>
        <Disclosure summary="Adjust">
          <p className="text-sm text-muted-foreground">Machines and checks use 4 vCPU and 8 GB at {usd(defaultMachine.hourlyCents)} an hour, billed by the second. We add up time across machines in the same project. Every 12 minutes costs one cent. Leftover seconds count toward your next run.</p>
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
        <p className="text-sm text-muted-foreground">Custom domain estimates cover hosting only. Registration and renewal prices vary by domain and are quoted separately.</p>
      </div>
    </section>
  )
}

const cents = (millicents: number) => {
  const [whole, part = ""] = (millicents / (100 * milliPerCent)).toFixed(5).replace(/0+$/, "").split(".")
  return `$${whole}.${part.padEnd(2, "0")}`
}

function PriceCells({ price }: { readonly price: Price }) {
  if (price.millicents === "included") return <><td className="px-4 py-2 text-right text-muted-foreground">Slop</td><td className="px-4 py-2 text-right font-semibold">Included</td></>
  if (price.millicents === "own") return <><td className="px-4 py-2 text-right text-muted-foreground">Your provider bills you</td><td className="px-4 py-2 text-right font-semibold">$0 to Slop</td></>
  const pay = "hourlyCents" in price ? price.hourlyCents * milliPerCent : price.millicents * (1 + markupPercent / 100)
  return <><td className="px-4 py-2 text-right tabular-nums">{cents(price.millicents)}</td><td className="px-4 py-2 text-right font-semibold tabular-nums">{cents(pay)}</td></>
}

function PriceList() {
  return (
    <Disclosure summary="Full price list">
      <span className="text-sm text-muted-foreground">We add {markupPercent}% to provider prices for builds and hosting. For machines and browser tests, we round the hourly rate up to a whole cent once and bill by the second.</span>
      <div className="overflow-x-auto rounded-lg border border-border bg-card">
        <table className="w-full border-collapse text-xs sm:text-sm">
          <thead><tr className="text-muted-foreground"><th className="px-4 py-2 text-left font-normal">Item</th><th className="px-4 py-2 text-right font-normal">Provider</th><th className="px-4 py-2 text-right font-normal">You pay</th></tr></thead>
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
