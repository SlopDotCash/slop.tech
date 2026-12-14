// spec/billing/index.md, "Each paid builder includes generation and shared infrastructure credit"
import { ids, shown } from "@vc/kit"
import { Schema } from "effect"

const positive = Schema.Int.check(Schema.isGreaterThan(0))
const nonnegative = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
const identifier = Schema.String.check(Schema.makeFilter((id) => ids.parse("IdemKey", id) !== undefined))

export const PromotionId = Schema.String.check(Schema.isPattern(/^promo_[a-zA-Z0-9_]+$/))
export const InviteCode = Schema.String.check(Schema.isPattern(/^[A-Z0-9]{3,32}$/))
export const DiscountTerms = Schema.Struct({
  percent: positive.check(Schema.isLessThanOrEqualTo(100)),
  months: nonnegative,
})
export const BuilderDiscount = Schema.Struct({ promotion: PromotionId, ...DiscountTerms.fields })
export const Invite = Schema.Struct({ ...BuilderDiscount.fields, code: InviteCode, active: Schema.Boolean, redemptions: nonnegative })
export const InvitePage = Schema.Struct({ items: Schema.Array(Invite), next: Schema.optional(PromotionId) })
export const InviteAction = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("list"), after: Schema.optional(PromotionId) }),
  Schema.Struct({ kind: Schema.Literal("issue"), code: InviteCode, ...DiscountTerms.fields }),
  Schema.Struct({ kind: Schema.Literal("revoke"), promotion: PromotionId }),
])
const discount = Schema.optional(BuilderDiscount)
export const PlanQuoteSchema = Schema.Struct({
  quoteId: identifier, amount: nonnegative, credit: nonnegative, builders: positive, added: positive, discount,
  renewalAmount: Schema.optional(nonnegative),
  periodEnd: nonnegative, expiresAt: positive,
})

export const BuilderPlanSchema = Schema.Struct({
  kind: Schema.Literal("builderPlan"),
  discount, periodStart: Schema.optional(positive),
  revision: positive,
  seats: Schema.Array(Schema.Struct({
    person: Schema.NonEmptyString, name: Schema.NonEmptyString, covered: Schema.Boolean,
    exclusion: Schema.optional(Schema.Literals(["disputed", "reversed", "restored"])),
  })),
  renewing: nonnegative,
  renewalAmount: Schema.optional(nonnegative),
  belowMinimum: Schema.optional(Schema.Literal(true)),
  adjustment: Schema.optional(Schema.Literals(["dispute", "review", "reversed"])),
  phase: Schema.Literals(["ready", "quoting", "quoted", "starting", "checkout", "pending", "review", "updating", "ending", "failed"]),
  endingAt: Schema.optional(positive),
  paidThrough: Schema.optional(positive),
  quote: Schema.optional(PlanQuoteSchema),
  checkoutUrl: Schema.optional(Schema.NonEmptyString),
  paymentUrl: Schema.optional(Schema.NonEmptyString),
})

export const QuotePlanInput = Schema.Struct({ org: Schema.String, revision: positive, code: Schema.optional(InviteCode) })

export class StopRenewalInput extends Schema.Class<StopRenewalInput>("StopRenewalInput")({
  org: shown(Schema.String), revision: shown(positive), periodEnd: shown(positive), renewing: shown(positive),
}) {}

export class ApprovePlanInput extends Schema.Class<ApprovePlanInput>("ApprovePlanInput")({
  org: shown(Schema.String), revision: shown(positive), quoteId: shown(identifier),
  amount: shown(nonnegative), credit: shown(nonnegative), builders: shown(positive), added: shown(positive),
  discount: Schema.optional(shown(BuilderDiscount)),
  renewalAmount: Schema.optional(shown(nonnegative)),
  periodEnd: shown(nonnegative), expiresAt: shown(positive),
}) {}

export const Seat = Schema.Struct({ person: Schema.NonEmptyString, name: Schema.NonEmptyString, tenure: Schema.NonEmptyString })
export const Roster = Schema.Struct({ revision: positive, seats: Schema.Array(Seat), billers: nonnegative })
export const Grants = Schema.Struct({
  kind: Schema.Literal("builderGrants"), through: positive,
  seats: Schema.Array(Schema.Struct({ person: Schema.NonEmptyString, tenure: Schema.NonEmptyString })),
})

const SubscriptionReference = {
  subscription: Schema.NonEmptyString, customer: Schema.NonEmptyString,
  item: Schema.NonEmptyString, price: Schema.NonEmptyString, attempt: identifier,
}
const Subscription = { ...SubscriptionReference, checkout: Schema.NonEmptyString }
export const UnpaidRenewal = Schema.Struct({
  ...SubscriptionReference,
  discount,
  orgId: Schema.NonEmptyString, invoice: Schema.NonEmptyString, builders: positive, amount: positive,
  periodStart: positive, periodEnd: positive, paymentUrl: Schema.optional(Schema.NonEmptyString),
})
const AdjustedInvoice = {
  orgId: Schema.NonEmptyString, attempt: identifier, subscription: Schema.NonEmptyString, invoice: Schema.NonEmptyString,
  paymentIntent: Schema.NonEmptyString, reference: Schema.NonEmptyString, amount: positive, affectedAmount: positive,
}
export const PlanAdjustment = Schema.Union([
  Schema.Struct({ ...AdjustedInvoice, kind: Schema.Literal("refund"), status: Schema.Literals(["partial", "refunded"]) }),
  Schema.Struct({
    ...AdjustedInvoice, kind: Schema.Literal("dispute"), status: Schema.Literals(["paused", "won", "lost"]),
    reportedAmount: Schema.optional(positive),
  }),
])
export const InvoiceSummary = Schema.Struct({
  kind: Schema.Literal("planInvoice"), id: Schema.NonEmptyString,
  periodStart: positive, periodEnd: positive,
  totalCents: nonnegative, refundedCents: nonnegative, creditHundredths: nonnegative,
  status: Schema.Literals(["paid", "partial", "refunded", "disputed", "restored", "reversed"]),
}).check(Schema.makeFilter((invoice) => invoice.periodStart < invoice.periodEnd && invoice.periodEnd <= 8_640_000_000_000_000 &&
  invoice.refundedCents <= invoice.totalCents))
export type InvoiceSummary = typeof InvoiceSummary.Type

export const PaidInvoice = Schema.Struct({
  ...Subscription, orgId: Schema.NonEmptyString, invoice: Schema.NonEmptyString, paymentIntent: Schema.NullOr(Schema.NonEmptyString), discount,
  paid: Schema.Literal(true), reason: Schema.Literals(["subscription_create", "subscription_cycle", "subscription_update"]),
  elapsed: Schema.optional(Schema.Literal(true)), adjustments: Schema.optional(Schema.Array(PlanAdjustment)),
  builders: positive, previousBuilders: nonnegative, amount: nonnegative, periodStart: positive, periodEnd: positive,
}).check(Schema.makeFilter((invoice) => invoice.amount > 0 ? invoice.paymentIntent !== null
  : invoice.paymentIntent === null && invoice.discount?.percent === 100 && !invoice.adjustments?.length))
export const CreditGrant = Schema.Struct({
  invoice: Schema.NonEmptyString,
  seats: Schema.Array(Seat), granted: Schema.optional(nonnegative), remaining: nonnegative, adjustments: Schema.Array(PlanAdjustment),
})
const Contract = Schema.Struct({
  discount, periodStart: Schema.optional(positive),
  credits: Schema.Array(CreditGrant),
  ...Subscription, periodEnd: positive, seats: Schema.Array(Seat), expired: Schema.Boolean,
  canceled: Schema.optional(Schema.Boolean),
  renewalOff: Schema.optional(Schema.Boolean),
})
const Request = {
  discount, code: Schema.optional(InviteCode),
  quoteId: identifier, revision: positive, at: positive, seats: Schema.Array(Seat),
  closure: Schema.optional(nonnegative), uncertain: Schema.optional(Schema.Boolean),
}
export const QuoteRequest = Schema.Struct({ ...QuotePlanInput.fields, quoteId: identifier })
const ReleasedAttempt = { orgId: Schema.NonEmptyString, attempt: identifier }
export const PlanRelease = Schema.Union([
  Schema.Struct({ ...ReleasedAttempt, kind: Schema.Literal("checkout"), checkout: Schema.NonEmptyString }),
  Schema.Struct({ ...ReleasedAttempt, kind: Schema.Literal("invoice"), subscription: Schema.NonEmptyString, invoice: Schema.NonEmptyString }),
  Schema.Struct({ ...ReleasedAttempt, kind: Schema.Literal("subscription"), subscription: Schema.NonEmptyString, customer: Schema.NonEmptyString }),
])
export const PlanProbe = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("checkout"), checkout: Schema.NonEmptyString, attempt: identifier, builders: positive, discount }),
  Schema.Struct({ kind: Schema.Literal("upgrade"), subscription: Schema.NonEmptyString, invoice: Schema.NonEmptyString, attempt: identifier }),
  Schema.Struct({ kind: Schema.Literal("cycle"), subscription: Schema.NonEmptyString, attempt: identifier, customer: Schema.NonEmptyString, priorEnd: positive }),
])
export const PlanObservation = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("paid"), invoice: PaidInvoice }),
  Schema.Struct({ kind: Schema.Literal("release"), release: PlanRelease }),
  Schema.Struct({ kind: Schema.Literal("unpaid"), due: UnpaidRenewal }),
  Schema.Struct({ kind: Schema.Literal("waiting") }),
])
export const Approval = Schema.Struct({ ...QuotePlanInput.fields, ...PlanQuoteSchema.fields, approver: Schema.NonEmptyString })
const Approved = { ...Request, quote: PlanQuoteSchema, approver: Schema.NonEmptyString }
export const Reduction = Schema.Struct({ seats: Schema.Array(Seat), stopRenewal: Schema.optional(Schema.Boolean) })
const Pending = Schema.Union([
  Schema.Struct({ phase: Schema.Literals(["ready", "failed"]) }),
  Schema.Struct({ phase: Schema.Literal("quoting"), ...Request }),
  Schema.Struct({ phase: Schema.Literal("quoted"), ...Request, quote: PlanQuoteSchema }),
  Schema.Struct({ phase: Schema.Literal("starting"), ...Approved }),
  Schema.Struct({ phase: Schema.Literal("checkout"), ...Approved, checkout: Schema.NonEmptyString, url: Schema.NonEmptyString, expiresAt: positive }),
  Schema.Struct({ phase: Schema.Literal("settling"), ...Approved, checkout: Schema.NonEmptyString, invoice: Schema.NonEmptyString }),
  Schema.Struct({ phase: Schema.Literal("pending"), ...Approved, invoice: Schema.NonEmptyString, paymentUrl: Schema.optional(Schema.NonEmptyString) }),
  Schema.Struct({ phase: Schema.Literal("renewal"), ...UnpaidRenewal.fields, reduction: Schema.optional(Reduction) }),
  Schema.Struct({ phase: Schema.Literal("updating"), ...Request, ...Reduction.fields }),
])
export const WorkspacePlan = Schema.Struct({ roster: Roster, contract: Schema.optional(Contract), action: Pending })
export type WorkspacePlan = typeof WorkspacePlan.Type
export const StoredPlan = Schema.fromJsonString(WorkspacePlan)
export const PlanResult = Schema.Union([
  Schema.Struct({ kind: Schema.Literals(["failed", "review", "reduced"]) }),
  Schema.Struct({ kind: Schema.Literal("quote"), amount: nonnegative, discount }),
  Schema.Struct({ kind: Schema.Literal("checkout"), id: Schema.NonEmptyString, url: Schema.NonEmptyString, expiresAt: positive }),
  Schema.Struct({ kind: Schema.Literal("settling"), id: Schema.NonEmptyString, invoice: Schema.NonEmptyString }),
  Schema.Struct({ kind: Schema.Literal("invoice"), invoice: Schema.NonEmptyString, paymentUrl: Schema.optional(Schema.NonEmptyString) }),
])
