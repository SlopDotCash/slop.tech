import type { PaidPlan, Plan } from "../../../gen/billing__prices.ts"
import { priceOf, annualPlan, businessPlan, listedPlan, tierOf } from "../../../gen/billing__prices.ts"
import { type Membership, spaceMenuLabel } from "../../../gen/web.ts"

export function spaceChoices(spaces: ReadonlyArray<Membership>, captionOf: (space: Membership) => string) {
  const choices = spaces.map((space) => {
    const caption = captionOf(space).trim().replace(/\s+/g, " ")
    return { space, org: space.org, caption, brief: `${caption} · ${space.org.slice(-6)}`, fullLabel: `${caption} · ${space.org}` }
  })
  return choices.map((choice) => ({ space: choice.space, label: spaceMenuLabel(choices, choice) }))
}

export type ListedTeam = Membership & { readonly label: string }

export const listedTeams = (teams: ReadonlyArray<Membership>): ReadonlyArray<ListedTeam> =>
  spaceChoices(teams, (team) => team.name).map(({ space, label }) => ({ ...space, label }))

export const priceText = (plan: Plan): string => (plan === "Free" ? "Free" : `$${(priceOf(plan) / 100).toLocaleString("en-US")}`)

export const periodText = (plan: Plan): string => annualPlan(plan) ? "a year" : "a month"

export const planLabel = (plan: Plan): string => plan === "Free" ? "Free" : businessPlan(plan) ? "Business" : "Pro"

export const planName = (plan: Plan): string => plan === "Free" ? "Free"
  : listedPlan(plan) ? `${planLabel(plan)} ${count(tierOf(plan).points)}` : `the legacy ${priceText(plan)} plan`

export const offerText = (plan: PaidPlan): string => `${planLabel(plan)} · ${priceText(plan)} ${periodText(plan)}`

export const count = (n: number): string => n.toLocaleString("en-US")

export const creditsText = (n: number): string => `${(n / 100).toLocaleString("en-US", { minimumFractionDigits: 2 })} points`

export const dayText = (at: number): string => new Date(at).toLocaleDateString("en-US", { month: "long", day: "numeric" })
