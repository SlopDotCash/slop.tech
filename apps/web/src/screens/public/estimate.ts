// spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit"
import { dayLine, hourSeconds, markup, offerPrice, pointUnits, type WorkspaceOffer } from "@vc/billing"
import { defaultMachine, type Price, prices } from "./catalog.ts"

export type Dial = "machineHours" | "checkRuns" | "appleMinutes" | "requestsM" | "dbGb" | "cacheGb" | "filesGb" | "domains"
export type Usage = Readonly<Record<Dial, number>> & { readonly postgres: boolean }

type Line = "Machines" | "Checks" | "Apple builds" | "Hosting" | "Cache" | "Custom domains"
type Item = Extract<Price, { millicents: number }>["item"]
const byItem = new Map(prices.map((p) => [p.item, p] as const))

interface Uses {
  readonly label: string
  readonly max: number
  readonly step: number
  readonly line: Line
  readonly of: ReadonlyArray<readonly [item: Item, each: number, once?: true]>
}

export const dials: Readonly<Record<Dial, Uses>> = {
  machineHours: { label: "Machine hours", max: 500, step: 5, line: "Machines", of: [[defaultMachine.item, 1]] },
  checkRuns: { label: "Check runs (8 min each)", max: 500, step: 10, line: "Checks", of: [[defaultMachine.item, 8 / 60]] },
  appleMinutes: { label: "Apple build minutes", max: 300, step: 5, line: "Apple builds", of: [["Apple build", 1]] },
  requestsM: {
    label: "Visits (millions of requests)", max: 100, step: 1, line: "Hosting",
    of: [["Requests", 1], ["Compute", 5], ["Database requests", 1], ["Database active time", 2.56], ["Database reads", 20], ["Database writes", 1], ["File writes", 0.1], ["File reads", 1], ["Logs", 1.5], ["Log storage", 0.35], ["App", 1, true]],
  },
  dbGb: { label: "GB of database", max: 50, step: 1, line: "Hosting", of: [["Database storage", 1]] },
  cacheGb: { label: "GB of cache", max: 20, step: 1, line: "Cache", of: [["Cache", 1]] },
  filesGb: { label: "GB of files", max: 500, step: 5, line: "Hosting", of: [["Files", 1]] },
  domains: { label: "Custom domains", max: 10, step: 1, line: "Custom domains", of: [["Custom domain", 1]] },
}

export function isUsage(value: unknown): value is Usage {
  if (typeof value !== "object" || value === null || !("postgres" in value) || typeof value.postgres !== "boolean") return false
  return (Object.keys(dials) as Dial[]).every((dial) => {
    const n = (value as Record<string, unknown>)[dial]
    return typeof n === "number" && n >= 0 && n <= dials[dial].max && n % dials[dial].step === 0
  })
}

const postgres: Uses["of"] = [["CPU", 0.025], ["Memory", 0.5], ["Disk", 1], ["Egress", 1]]

export const none: Usage = { machineHours: 0, checkRuns: 0, appleMinutes: 0, requestsM: 0, dbGb: 0, cacheGb: 0, filesGb: 0, domains: 0, postgres: false }

export const presets: ReadonlyArray<readonly [name: string, per: string, usage: Usage]> = [
  ["First version", "to build", { ...none, machineHours: 60, checkRuns: 40, appleMinutes: 20, cacheGb: 5 }],
  ["Small app", "a month", { ...none, requestsM: 1, dbGb: 1, filesGb: 10, domains: 1 }],
  ["Busy app", "a month", { ...none, requestsM: 50, dbGb: 8, filesGb: 200, domains: 1 }],
]

export interface Quote {
  readonly lines: ReadonlyArray<{ readonly line: Line; readonly provider: number; readonly pay: number }>
  readonly provider: number
  readonly markup: number
  readonly rounding: number
  readonly credit: number
  readonly included: number
  readonly plan: number
  readonly total: number
}

export function quote(usage: Usage, offer: WorkspaceOffer): Quote {
  const uses: ReadonlyArray<readonly [Line, Uses["of"], number]> = [
    ...(Object.keys(dials) as Dial[]).map((dial) => [dials[dial].line, dials[dial].of, usage[dial]] as const),
    ["Hosting", postgres, usage.postgres ? 1 : 0],
  ]
  const amounts = new Map<Line, { line: Line; provider: number; pay: number }>()
  let provider = 0
  let fee = 0
  let rounding = 0
  for (const [line, items, n] of uses) {
    if (!n) continue
    const row = amounts.get(line) ?? { line, provider: 0, pay: 0 }
    for (const [item, each, once] of items) {
      const rate = byItem.get(item)
      if (!rate || typeof rate.millicents !== "number") throw new Error(`No unit price for ${item}`)
      const quantity = (once ? 1 : n) * each
      const millicents = Math.round(rate.millicents * quantity)
      const cost = dayLine(millicents)
      const added = item === "Cache" ? dayLine(millicents + markup(millicents, "Building")) - cost : markup(cost, "Building")
      const pay = rate === defaultMachine ? Math.floor(defaultMachine.hourlyCents * Math.round(hourSeconds * quantity) / hourSeconds) : cost + added
      row.provider += cost
      row.pay += pay
      provider += cost
      fee += added
      rounding += pay - cost - added
    }
    if (row.pay > 0) amounts.set(line, row)
  }
  const spend = provider + fee + rounding
  const plan = offerPrice(offer)
  const credit = offer.points * pointUnits
  const included = Math.min(credit, spend)
  return { lines: [...amounts.values()], provider, markup: fee, rounding, credit, included, plan, total: spend }
}
