// spec/billing/index.md, "A domain order reserves the entire price from paid balance and settles or releases once"
import { ids } from "@vc/kit"
import { Schema } from "effect"

const Cents = Schema.Int.check(Schema.isGreaterThan(0), Schema.isLessThanOrEqualTo(99_999_999))
const Name = Schema.String.check(Schema.isPattern(/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{0,58}[a-z0-9])$/))
const Project = Schema.String.check(Schema.makeFilter((id) => ids.parse("ProjectId", id) !== undefined))
const OrderId = Schema.String.check(Schema.makeFilter((id) => ids.parse("IdemKey", id) !== undefined))
export const QuoteDomainInput = Schema.Struct({ org: Schema.String, project: Project, hostname: Name })
export const Target = Schema.Struct({ ...QuoteDomainInput.fields, orderId: OrderId })
export const QuoteJob = Schema.Struct({ ...Target.fields, sandbox: Schema.Boolean })
const Price = Schema.Struct({ registrationCents: Cents, renewalCents: Cents, expiresAt: Schema.Int.check(Schema.isGreaterThan(0)) })
export const Offer = Schema.Struct({ ...QuoteJob.fields, ...Price.fields })
const Credits = Schema.Int.check(Schema.isGreaterThan(0))
export const BuyDomainInput = Schema.Struct({ ...Offer.fields, acceptedTerms: Schema.Literal(true), holdCredits: Schema.optional(Credits) })
export const ReserveDomainInput = Schema.Struct({ ...BuyDomainInput.fields, holdCredits: Credits })
export const Held = Schema.Struct({ ...BuyDomainInput.fields, approvedAt: Schema.Int })

export const QuoteUnavailableReason = Schema.Literals([
  "extension_not_supported_via_api", "extension_not_supported", "extension_disallows_registration",
  "domain_premium", "domain_unavailable", "exceeds_limit", "requires_longer_term", "requires_contact_details", "privacy_unavailable",
])
export type QuoteUnavailableReason = typeof QuoteUnavailableReason.Type
export const QuoteResult = Schema.Union([Price, Schema.Literal("unavailable"), Schema.Struct({ reason: QuoteUnavailableReason })])
export const DomainOrderSchema = Schema.Struct({
  ...Target.fields,
  status: Schema.Literals(["requested", "unavailable", "quoted", "reserved", "checking", "review", "released", "registered"]),
  sandbox: Schema.Boolean,
  reason: Schema.optional(QuoteUnavailableReason),
  registrationCents: Schema.optional(Cents), renewalCents: Schema.optional(Cents),
  holdCredits: Schema.optional(Credits), backedCredits: Schema.optional(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  expiresAt: Schema.optional(Schema.Int), approvedAt: Schema.optional(Schema.Int), expiresOn: Schema.optional(Schema.String),
})

export const liveRegistrationLimitCents = 2_500
export const liveRegistrationUsed = (orders: ReadonlyArray<typeof DomainOrderSchema.Type>) =>
  orders.some(order => !order.sandbox && order.status === "registered")
export type DomainRequest = typeof Target.Type
export type HeldRegistration = typeof Held.Type
