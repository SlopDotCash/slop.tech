import type { Plan } from "../../../gen/billing__prices.ts"
import { priceOf } from "../../../gen/billing__prices.ts"

export const priceText = (plan: Plan): string => (plan === "Free" ? "Free" : `$${(priceOf(plan) / 100).toLocaleString("en-US")}`)

export const planName = (plan: Plan): string => (plan === "Free" ? "Free" : `the ${priceText(plan)} plan`)

export const count = (n: number): string => n.toLocaleString("en-US")

export const callsText = (n: number): string => (n === 1 ? "1 call" : `${count(n)} calls`)

export const dayText = (at: number): string => new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric" })
