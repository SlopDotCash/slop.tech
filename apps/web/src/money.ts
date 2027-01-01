// spec/billing/index.md, "Story: Know what everything costs"
import { pointUnits } from "@vc/billing"
import type { Stop } from "./frames.vibe"

const finiteOrZero = (value: number) => (Number.isFinite(value) ? value : 0)
const clampDigits = (digits: number) => (Number.isFinite(digits) ? Math.min(20, Math.max(0, Math.trunc(digits))) : 2)

export const usd = (cents: number, digits = 2) => {
  const value = finiteOrZero(cents)
  const places = clampDigits(digits)
  return `${value < 0 ? "−" : ""}$${(Math.abs(value) / 100).toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places })}`
}

export const dollars = (cents: number) => {
  const value = finiteOrZero(cents)
  return `${value < 0 ? "−" : ""}$${Math.round(Math.abs(value) / 100).toLocaleString("en-US")}`
}

export const untilText = (minutes: number) => {
  const whole = Math.max(0, Math.floor(finiteOrZero(minutes)))
  return whole >= 1440 ? `${Math.floor(whole / 1440)}d ${Math.floor((whole % 1440) / 60)}h` : `${Math.floor(whole / 60)}h ${String(whole % 60).padStart(2, "0")}m`
}

// spec/billing/index.md, "Story: Never be surprised by a bill"
export const productionStatus = (stop: Stop) =>
  stop.stopped ? "Production stopped" : `Production stops in ${untilText(stop.leftMinutes)}`

export const agoText = (minutes: number) => {
  const value = finiteOrZero(minutes)
  return value < 1 ? "now" : value < 60 ? `${Math.round(value)}m` : value < 1440 ? `${Math.round(value / 60)}h` : `${Math.round(value / 1440)}d`
}

export const points = (hundredths: number, digits = 2) => {
  const value = finiteOrZero(hundredths)
  const places = clampDigits(digits)
  return `${value < 0 ? "−" : ""}${(Math.abs(value) / pointUnits).toLocaleString("en-US", { minimumFractionDigits: places, maximumFractionDigits: places })} points`
}

export { creditGrant as purchasedCredits } from "@vc/billing"
