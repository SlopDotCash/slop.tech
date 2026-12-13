import type { Plan } from "../../../gen/billing__prices.ts"
import { priceOf } from "../../../gen/billing__prices.ts"

export const priceText = (plan: Plan): string => (plan === "Free" ? "Free" : `$${(priceOf(plan) / 100).toLocaleString("en-US")}`)

export const planName = (plan: Plan): string => (plan === "Free" ? "Free" : `the ${priceText(plan)} plan`)

export const count = (n: number): string => n.toLocaleString("en-US")

export const creditsText = (n: number): string => `${(n / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })} credits`

export const dayText = (at: number): string => new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric" })
