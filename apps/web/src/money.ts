// spec/billing/index.md, "Story: Know what everything costs"
import { pointUnits } from "@vc/billing"

export const usd = (cents: number, digits = 2) =>
  `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`

export const dollars = (cents: number) => `$${Math.round(cents / 100).toLocaleString("en-US")}`

export const untilText = (minutes: number) =>
  minutes >= 1440 ? `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h` : `${Math.floor(minutes / 60)}h ${String(minutes % 60).padStart(2, "0")}m`

export const agoText = (minutes: number) =>
  minutes < 1 ? "now" : minutes < 60 ? `${Math.round(minutes)}m` : minutes < 1440 ? `${Math.round(minutes / 60)}h` : `${Math.round(minutes / 1440)}d`

export const points = (hundredths: number, digits = 2) =>
  `${hundredths < 0 ? "−" : ""}${(Math.abs(hundredths) / pointUnits).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })} points`

export const credits = points

export { creditGrant as purchasedCredits } from "@vc/billing"
