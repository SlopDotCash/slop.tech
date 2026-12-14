// spec/billing/index.md, "Story: Know what everything costs"
import { Schema } from "effect"

const prices = new Map([
  [100, { Pro: 25, Business: 50 }],
  [200, { Pro: 50, Business: 100 }],
  [400, { Pro: 100, Business: 200 }],
  [800, { Pro: 200, Business: 400 }],
  [1200, { Pro: 294, Business: 588 }],
  [2000, { Pro: 480, Business: 960 }],
  [3000, { Pro: 705, Business: 1410 }],
  [4000, { Pro: 920, Business: 1840 }],
  [5000, { Pro: 1125, Business: 2250 }],
  [7500, { Pro: 1688, Business: 3300 }],
  [10000, { Pro: 2250, Business: 4300 }],
])
export const workspaceTiers = [...prices.keys()]
export { pointUnits } from "../gen/billing__prices.ts"
export const WorkspaceOffer = Schema.Struct({
  plan: Schema.Literals(["Pro", "Business"]),
  cadence: Schema.Literals(["month", "year"]),
  points: Schema.Int.check(Schema.makeFilter((points) => prices.has(points))),
})
export type WorkspaceOffer = typeof WorkspaceOffer.Type

export function offerPrice(offer: WorkspaceOffer) {
  const tier = prices.get(offer.points)
  if (!tier) return 0
  return tier[offer.plan] * (offer.cadence === "year" ? 1000 : 100)
}
