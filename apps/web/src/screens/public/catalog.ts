// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/billing/index.md, "Story: Know what everything costs"
import { defaultHourlyMillicents, freeBuildSeconds, freePromptLimit, hourSeconds, largeHourlyMillicents, machineHourlyCents, milliPerCent, nativeMinuteCents, planPrice, smallHourlyMillicents, trialGrant, trialLength } from "@vc/billing"
import { purchasedCredits } from "../../money.ts"

export const hostedGeneration = "Generating in Studio uses your workspace’s free prompts or points, even through a connected agent or CLI."

export const vendors = {
  claude: { name: "Claude", harness: "Claude Code", short: "Cl" },
  codex: { name: "Codex", harness: "Codex CLI", short: "Cx" },
  antigravity: { name: "Antigravity", harness: "Antigravity CLI", short: "Ag" },
  grok: { name: "Grok Build", harness: "Grok CLI", short: "Gk" },
  muse: { name: "Muse", harness: "Muse CLI", short: "Mu" },
} as const

export type Vendor = keyof typeof vendors

export const isVendor = (value: string | null | undefined): value is Vendor => value !== null && value !== undefined && Object.hasOwn(vendors, value)

export const targets = [
  ["Web", "globe"],
  ["iOS", "apple"],
  ["Android", "android"],
  ["macOS", "desktop"],
  ["Windows", "desktop"],
  ["Linux", "desktop"],
] as const

export const standardPoints = { Pro: 100, Business: 200 } as const

export const trial = { cents: trialGrant, days: trialLength } as const

export const builder = { cents: planPrice, includedCents: purchasedCredits(planPrice) } as const
export const freeAllowance = `Free includes ${freePromptLimit} prompts and ${freeBuildSeconds / hourSeconds} hours of machine builds.`
export const builderApproval = "Signed-in builders can generate during an active trial. Pro and Business workspace plans include all builders at no added cost. Existing per-builder subscriptions keep their seat pricing: an Owner or Billing member must approve a prorated charge and Stripe must confirm payment before an added builder can generate."

export type Group = "Think" | "Build" | "Run" | "Service or Postgres"

const hourly = <Item extends string>(item: Item, millicents: number) =>
  ({ group: "Build", item, unit: "an hour", millicents, hourlyCents: machineHourlyCents(millicents) }) as const

export const defaultMachine = hourly("Machine, 4 vCPU and 8 GB", defaultHourlyMillicents)

export const prices = [
  defaultMachine,
  hourly("Machine, 8 vCPU and 16 GB (when available)", largeHourlyMillicents),
  { group: "Build", item: "Apple build", unit: "per minute (estimated)", millicents: 8000 },
  { group: "Build", item: "Windows build", unit: "per minute (estimated)", millicents: 800 },
  { group: "Build", item: "Device test", unit: "a minute", millicents: nativeMinuteCents * milliPerCent },
  hourly("Browser test", smallHourlyMillicents),
  { group: "Build", item: "Cache", unit: "per GB a month", millicents: 1500 },
  { group: "Build", item: "Code storage", unit: "per GB a month", millicents: 50000 },
  { group: "Build", item: "Code operations", unit: "per thousand", millicents: 15000 },
  { group: "Run", item: "Requests", unit: "per million", millicents: 30000 },
  { group: "Run", item: "Compute", unit: "per million CPU ms", millicents: 2000 },
  { group: "Run", item: "Database requests", unit: "per million", millicents: 15000 },
  { group: "Run", item: "Database active time", unit: "per thousand GB-seconds", millicents: 1250 },
  { group: "Run", item: "Database reads", unit: "per million rows", millicents: 100 },
  { group: "Run", item: "Database writes", unit: "per million rows", millicents: 100000 },
  { group: "Run", item: "Database storage", unit: "per GB a month", millicents: 20000 },
  { group: "Run", item: "Files", unit: "per GB a month", millicents: 1500 },
  { group: "Run", item: "File writes", unit: "per million", millicents: 450000 },
  { group: "Run", item: "File reads", unit: "per million", millicents: 36000 },
  { group: "Run", item: "Logs", unit: "per GB ingested", millicents: 25000 },
  { group: "Run", item: "Log storage", unit: "per GB a month", millicents: 10000 },
  { group: "Run", item: "App", unit: "a month", millicents: 2000 },
  { group: "Run", item: "Custom domain", unit: "hosting per month", millicents: 10000 },
  { group: "Service or Postgres", item: "CPU", unit: "per vCPU a month", millicents: 2000000 },
  { group: "Service or Postgres", item: "Memory", unit: "per GB a month", millicents: 1000000 },
  { group: "Service or Postgres", item: "Disk", unit: "per GB a month", millicents: 15000 },
  { group: "Service or Postgres", item: "Egress", unit: "per GB", millicents: 5000 },
  { group: "Build", item: "GitHub Actions", unit: "", millicents: "github" },
  { group: "Think", item: "Slop app generation", unit: "", millicents: "surplus" },
  { group: "Think", item: "Your own agent subscription or API key", unit: "", millicents: "own" },
] as const

export type Price = (typeof prices)[number]

export const groups: ReadonlyArray<readonly [Group, string]> = [["Think", "App generation"], ["Build", "Building"], ["Run", "Your live app"], ["Service or Postgres", "Servers and Postgres"]]
