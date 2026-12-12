# slop.tech research: identity, billing, notifications, security

Researched 2026-12-02 as VibeCloud; domain selling and Stripe plans re-researched 2026-12-06 for slop.tech (section 7). Every price below was read from the linked page on its date unless the row says UNVERIFIED (not confirmed on an official page: from a third-party source, a search summary, or prior knowledge). Prices are USD, US list prices.

The product was renamed slop.tech and refocused on 2026-12-06. It now sells four plans (free, $20, $100, $200 a month) that include model calls, where VibeCloud sold a prepaid dollar wallet with pass-through infrastructure and a markup, and let users bring their own coding-agent subscription. Sections 1 to 6 are kept as evidence; what in them is historical is marked in the decisions below. Where section 7 and an earlier section disagree, section 7 is current.

## Decisions for slop.tech (2026-12-06)

Evidence is in [section 7](#7-domains-and-stripe-plans-for-sloptech-2026-12-06).

1. **Two domain features, in this order:** "Connect a domain you own" through Cloudflare for SaaS custom hostnames first (documented, 100 hostnames free then $0.10 a month each, automatic TLS, no registrar relationship), then "Buy a domain" through a registrar API. The Cloudflare side is in [cloudflare](./cloudflare.md#8-domains-and-payments-on-workers-2026-12-06).
2. **Registrar:** Name.com's CORE API until Cloudflare's registrar-as-a-service ships: plain REST with Basic auth, callable from a Worker by `fetch` with no documented IP allowlist, a real sandbox, search, availability, pricing and create endpoints, and a reseller track. Reseller terms, wholesale pricing and funding are UNVERIFIED and must be confirmed with Name.com first. Vercel's Registrar API is the fallback, if its terms allow resale (UNVERIFIED).
3. **Not Cloudflare Registrar's API as the reseller backbone yet:** it bills the platform's own Cloudflare account, caps domains per account, covers a subset of TLDs, registers no premium names, and has no API for renewals, transfers or contact updates. Recheck for the reseller product before committing; if it has launched it is the obvious choice.
4. **Not OpenSRS or Namecheap** on a Workers-only backend: both require a fixed caller IP in production, and OpenSRS is XML with MD5 signing.
5. **Buying a domain:** search and price from the Worker, show the exact price, take payment with a Stripe Checkout Session in payment mode (`price_data` with the quoted amount, the domain in metadata), then register on `checkout.session.completed`. Re-run the registrar's real-time availability check just before registering, make registration idempotent on the domain name, and refund through Stripe automatically if registration fails. Never register before payment clears: registrations are non-refundable.
6. **Renewal** is a yearly Stripe subscription item or yearly invoice per domain. Registrar auto-renew is turned on only after the customer's renewal payment succeeds, and an email goes out well before expiry.
7. **Stripe catalog:** three Products (the $20, $100 and $200 plans), each with one monthly Price. Free has no Stripe object: it is "no active subscription" in slop.tech's own data, with the 10 calls counted in the app, so Stripe is not in the sign-up path.
8. **Checkout and Portal:** Stripe-hosted Checkout in subscription mode for the first purchase; the Stripe Customer Portal for everything after (switch plan, cancel, card, invoices), its catalog configured with the three plans.
9. **Plan changes:** an upgrade charges the prorated difference now (`proration_behavior=always_invoice` with pending updates, so the plan changes only if the charge succeeds) and unlocks the bigger models at once. A downgrade takes effect at period end with no refund arithmetic shown. The portal's proration setting matches.
10. **Entitlements:** Stripe Features on each plan for the boolean gates (model sizes, can-edit, custom-domain), mirrored into a per-account Durable Object from `entitlements.active_entitlement_summary.updated`. Numeric limits (calls per period) live in slop.tech's own plan table under the same lookup keys and are enforced in the Durable Object that meters model calls; Stripe Entitlements carry no quantities.
11. **Webhooks:** one Worker route reads `request.text()`, verifies with `constructEventAsync` and the SubtleCrypto provider, stores the event id in the account's Durable Object to drop duplicates, enqueues the work and returns 200. Each event is a trigger to re-fetch the subscription and entitlements, never trusted for order. Subscribed events: `checkout.session.completed`, `customer.subscription.created`, `.updated`, `.deleted`, `invoice.paid`, `invoice.payment_failed`, `entitlements.active_entitlement_summary.updated`, `charge.refunded`, `charge.dispute.created`.
12. **Teams:** the Stripe Customer is the team or workspace, not the person. One subscription makes that workspace editable while invited stakeholders preview free. No per-seat quantity.
13. **Secrets and tests:** registrar and Stripe keys are Worker secrets. Preview and offline environments use Stripe sandboxes and the registrar sandbox (`api.dev.name.com`); tests fake only the registrar and Stripe, at their network boundary, since both cost money and cannot be undone.

## Decisions

From the 2026-12-02 research, for VibeCloud. Each line carries its standing on 2026-12-06.

1. *Holds for login, organizations and passkeys. The device-authorization, MCP/OAuth provider and API-key plugins served the removed bring-your-own-agent direction and are historical.* **Auth:** self-host Better Auth on Workers (organization, passkey, device-authorization, MCP/OAuth 2.1 provider with CIMD, API-key plugins). Licence cost $0 at 1k, 10k and 100k MAU. Fallback and enterprise SSO: WorkOS AuthKit (free to 1M MAU, $125 per SSO connection per month).
2. *Superseded: Stripe direct holds, but Checkout runs in subscription mode for the plans and in payment mode only for a domain; wallet top-ups and auto top-up are historical.* **Payments:** Stripe direct (not a merchant of record) with Checkout for top-ups, off-session PaymentIntents for auto top-up, Stripe Billing only for the optional monthly platform fee, Stripe Tax, Customer Portal, Radar.
3. *Historical as a dollar wallet. What survives: usage limits are counted in our own data, because Stripe objects cannot enforce a limit in real time (decision 10 above).* **Metering and ledger:** our own append-only ledger (per-org wallet Durable Object + D1 journal, Queues for usage events). Do not use Stripe Meters or Stripe billing credits for the wallet: they settle at invoice finalization, cannot enforce a real-time hard cap, and Stripe forbids using them as stored value.
4. *Historical: slop.tech sells flat plans, with no pass-through line, markup or top-up.* **Pricing:** infra cost passed through at list price plus a 20% markup, payment processing included. Minimum top-up $10, suggested $25, auto top-up $25 when the balance drops below $5.
5. *Superseded: the free plan is 10 calls with Sonnet, no card and no expiry. The abuse controls still apply.* **Free trial:** $5 one-time credit, 30-day expiry, no card, gated by Turnstile, verified non-disposable email and a social-account check; trial sandboxes get an egress allowlist and CPU caps. Card on file lifts the limits.
6. *Historical as designed: deal keys discounted a wallet that no longer exists. They are not in the slop.tech plans.* **Deal keys:** first-class objects in our ledger (not Stripe coupons). "Unlimited-free" keys are 100%-off entitlements that still carry a hard monthly infra cap; "N%-off" keys discount the rated price. Stripe Coupons and Promotion Codes are used only to mirror the discount onto the monthly-fee subscription.
7. *Historical in part: the remote MCP server for Claude and Codex mobile served the removed bring-your-own-agent direction. Messaging channels are outside the slop.tech goal as stated.* **Messaging v1:** installed-PWA web push, Telegram bot, and email reply-to-agent (Cloudflare Email Routing in, Cloudflare Email Service out). Defer WhatsApp, SMS, native apps and iMessage. Integrate with Claude and Codex mobile surfaces by exposing a remote MCP server instead of rebuilding them.
8. *Stands as a principle for a domain purchase or a plan change; the mobile-reply channel it guarded is outside the slop.tech goal.* **Risky actions from mobile** need a passkey step-up on an approval page; a plain text reply never approves a production deploy, deletion, secret change, domain purchase or spend increase.
9. *Holds. The platform secrets now include the model gateway key ([model-gateway](./model-gateway.md)) and the registrar key.* **Secrets:** platform secrets in Workers Secrets (and Secrets Store for shared ones); tenant secrets envelope-encrypted with per-tenant data keys; containers receive short-lived scoped tokens and reach third parties through an outbound proxy that injects credentials.
10. *Holds.* **Compliance order:** ToS, Privacy, AUP, DPA, subprocessor list, refund policy and DMCA agent before launch; SOC 2 Type I when the first business customer asks (budget roughly $15k to $35k for year one, UNVERIFIED estimate).

---

## 1. Price tables

### A. Auth

| Item | Unit | Price | Free tier | Source | Date |
|---|---|---|---|---|---|
| Better Auth framework | licence | $0 (open source, self-hosted) | all features | https://better-auth.com/pricing | 2026-12-02 |
| Better Auth Infrastructure Starter | month | $0 | 1 dashboard seat, 10,000 audit logs/mo (1-day retention), 1,000 security detections/mo | https://better-auth.com/pricing | 2026-12-02 |
| Better Auth Infrastructure Pro | month | $20; then $0.0001 per audit event, $0.001 per detection, $0.001 per email, $0.09 per SMS, $50/mo per extra SSO or Directory Sync connection | 20,000 audit logs/mo (7-day retention), 10,000 detections, 1 SSO + 1 directory connection | https://better-auth.com/pricing | 2026-12-02 |
| WorkOS AuthKit | MAU | $2,500/mo per additional 1M MAU | first 1M MAU free | https://workos.com/pricing | 2026-12-02 |
| WorkOS SSO | connection/mo | $125 (1-15), $100 (16-30), $80 (31-50), $65 (51-100) | none | https://workos.com/pricing | 2026-12-02 |
| WorkOS Directory Sync (SCIM) | connection/mo | same tiers as SSO | none | https://workos.com/pricing | 2026-12-02 |
| WorkOS custom domain | month | $99 | none | https://workos.com/pricing | 2026-12-02 |
| WorkOS Audit Logs | month | $125 per SIEM connection; $99 per 1M events retained | none | https://workos.com/pricing | 2026-12-02 |
| WorkOS Radar | checks | $100/mo per additional 50K checks | first 1,000 checks | https://workos.com/pricing | 2026-12-02 |
| Clerk Hobby | month | $0 | 50,000 monthly retained users (MRU) per app, 3 dashboard seats | https://clerk.com/pricing | 2026-12-02 |
| Clerk Pro | month | $25 ($20 annual); overage $0.02 per MRU (50,001-100,000), $0.018 (to 1M) | 50,000 MRU | https://clerk.com/pricing | 2026-12-02 |
| Clerk Business | month | $300 ($250 annual) | 50,000 MRU, 10 seats | https://clerk.com/pricing | 2026-12-02 |
| Clerk organizations (B2B add-on) | month | Enhanced $100 ($85 annual); extra orgs $1 each (101-1,000), $0.90 (to 10,000), $0.75 (to 100,000) | 100 monthly retained orgs, 20 members per org | https://clerk.com/pricing | 2026-12-02 |
| Clerk enterprise SSO | connection/mo | $75 (2-15), $60 (16-100) | 1 on Pro and Business | https://clerk.com/pricing | 2026-12-02 |
| Stytch pay-as-you-go | MAU | rate beyond free tier not listed | 10,000 MAU and AI agents, 5 SSO/SCIM connections ($125 each after), 1,000 M2M tokens, 10,000 device fingerprints ($0.005 each after) | https://stytch.com/pricing | 2026-12-02 |
| Auth0 Free | month | $0 | 25,000 MAU, 5 organizations, 1 enterprise connection | https://auth0.com/pricing | 2026-12-02 |
| Auth0 B2C Essentials | month | $35 (500 MAU), $70 (1,000), $700 (10,000) | n/a | https://auth0.com/pricing | 2026-12-02 |
| Auth0 B2B Essentials | month | $150 (500 MAU), $300 (1,000), $2,100 (10,000); extra enterprise connection $100/mo | 3 enterprise connections | https://auth0.com/pricing | 2026-12-02 |
| Auth0 B2B Professional | month | $800 (to 1,000 MAU), $2,400 (10,000) | 5 enterprise connections | https://auth0.com/pricing | 2026-12-02 |
| Cloudflare Access | user/mo | $7 pay-as-you-go, billed annually (UNVERIFIED: official pricing URL returned 404; figure from search summary of cloudflare.com Access page) | free plan for teams under 50 users | https://www.cloudflare.com/plans/zero-trust-services/ | 2026-12-02 |
| OpenAuth (SST) | licence | $0, self-hosted, beta | all | https://openauth.js.org/docs/ | 2026-12-02 |

Cost at scale (auth vendor fee only, per month):

| Option | 1k MAU | 10k MAU | 100k MAU | Notes |
|---|---|---|---|---|
| Better Auth self-hosted | $0 | $0 | $0 | plus D1/Workers usage; optional $20 Infrastructure Pro |
| WorkOS AuthKit | $0 | $0 | $0 | add $99 custom domain; SSO $125/connection |
| Clerk | $0 (Hobby) | $0 (Hobby) or $25 (Pro) | $25 + 50,000 x $0.02 = $1,025 | organizations are billed per retained org: if every user gets a personal org, 10,000 orgs is about $100 + $900 + $8,100 = $9,100/mo |
| Stytch | $0 | $0 | not published | sales quote above 10k |
| Auth0 B2C Essentials | $0 (Free) or $70 | $0 (Free, under 25k) or $700 | custom | B2B plans cost 3x to 4x more |

Capability matrix:

| Capability | Better Auth | WorkOS AuthKit | Clerk | Stytch | Auth0 | OpenAuth |
|---|---|---|---|---|---|---|
| Runs inside our Workers | yes | no (hosted) | no (hosted) | no (hosted) | no (hosted) | yes |
| Orgs, roles, invitations | organization plugin: owner/admin/member, custom roles via `createAccessControl`, teams, runtime roles | yes | yes (paid add-on at scale) | yes (B2B) | yes (B2B plans) | no ("does not attempt to solve user management") |
| OAuth authorization server for remote MCP | `mcp()` plugin, built on the OAuth 2.1 Provider; RFC 9728 metadata | "spec-compatible OAuth authorization server" | yes | Connected Apps | yes | partial |
| Client ID Metadata Documents (CIMD) | recommended mechanism (`@better-auth/cimd`, `mcp-2026-07-28` profile) | yes, toggle in dashboard | beta since 2026-08-05 | not mentioned on the page read | UNVERIFIED | not mentioned |
| Dynamic Client Registration | supported, off by default ("MCP deprecates Dynamic Client Registration") | yes, toggle | yes, toggle, forces consent screen | yes | UNVERIFIED | not mentioned |
| CLI device-code login (RFC 8628) | `deviceAuthorization()` and `oauthDeviceAuthorization()` | CLI Auth | docs say supported, details UNVERIFIED | UNVERIFIED | yes (UNVERIFIED today) | not mentioned |
| API keys | plugin: per-key rate limit, expiry, remaining/refill, permissions, metadata, org-owned keys | yes (UNVERIFIED) | yes (UNVERIFIED) | M2M tokens | M2M tokens | no |
| Passkeys, GitHub/Google/Apple login | yes (plugins and social providers; UNVERIFIED on a page today) | yes | yes | yes | yes | provider-based |

Sources: https://www.better-auth.com/docs/plugins/mcp, https://www.better-auth.com/docs/plugins/device-authorization, https://www.better-auth.com/docs/plugins/organization, https://www.better-auth.com/docs/plugins/api-key, https://workos.com/docs/authkit/mcp, https://workos.com/docs/authkit/cli-auth, https://clerk.com/changelog/2026-08-05-client-id-metadata-documents, https://stytch.com/docs/guides/connected-apps/mcp-servers, https://developers.cloudflare.com/agents/model-context-protocol/authorization/ (all 2026-12-02).

Cloudflare's own `workers-oauth-provider` library also implements the authorization-server and resource-server sides of MCP auth on Workers, with CIMD (`clientIdMetadataDocumentEnabled: true`, needs the `global_fetch_strictly_public` flag) and optional DCR. It is a usable fallback if the Better Auth MCP plugin proves immature.

UNVERIFIED: Better Auth on D1. The official SQLite adapter page read today lists only better-sqlite3, node:sqlite and bun:sqlite and says "any database supported by Kysely would also be supported"; a community source claims v1.5 accepts a D1 binding directly. Durable Object SQLite storage is supported only by a third-party adapter (`@mertdogar/better-auth-do-sqlite`). Prove this in a spike before committing.

### B. Payments and billing

| Item | Unit | Price | Free tier | Source | Date |
|---|---|---|---|---|---|
| Stripe card, US domestic | transaction | 2.9% + $0.30 | none | https://stripe.com/pricing | 2026-12-02 |
| Stripe international card | transaction | +1.5% | none | https://stripe.com/pricing | 2026-12-02 |
| Stripe currency conversion | transaction | +1% | none | https://stripe.com/pricing | 2026-12-02 |
| Stripe ACH Direct Debit | transaction | 0.8%, capped at $5.00 | none | https://stripe.com/pricing | 2026-12-02 |
| Stripe Billing | Billing volume | 0.7% pay-as-you-go ("excludes one-off invoices"); or from $620/mo on a 1-year contract | none | https://stripe.com/pricing | 2026-12-02 |
| Stripe Invoicing (Starter) | paid invoice | 0.4% | none | https://stripe.com/pricing | 2026-12-02 |
| Stripe Tax Basic, no-code (Checkout, Billing, Invoicing, Payment Links) | transaction | 0.5%, only "where you're registered to collect taxes" | not charged where unregistered | https://stripe.com/tax/pricing | 2026-12-02 |
| Stripe Tax Basic, API | transaction | $0.50 incl. 10 calculation calls, then $0.05 per call | none | https://stripe.com/tax/pricing | 2026-12-02 |
| Stripe Tax Complete | month | $90 (2 registrations/yr, 200 txns/mo, 4 filings/yr), $430, $1,000, $1,500 | none | https://stripe.com/tax/pricing | 2026-12-02 |
| Stripe Radar | month / transaction | Standard from $10/mo, Plus from $14/mo, Pro from $20/mo; pay-as-you-go from $0.05 per screened transaction | Radar Lite: "fraud alerts included at no additional charge for businesses on standard payments pricing" | https://stripe.com/radar/pricing, https://stripe.com/pricing | 2026-12-02 |
| Stripe dispute | dispute | $15 received; $15 to counter (refunded if won) | none | https://stripe.com/pricing | 2026-12-02 |
| Stripe minimum charge | charge | $0.50 for USD settlement (UNVERIFIED: from search summary of docs.stripe.com/currencies) | n/a | https://docs.stripe.com/currencies | 2026-12-02 |
| Stripe Managed Payments (merchant of record) | transaction | 3.5% on top of standard processing fees (UNVERIFIED: from search summary of Stripe support article) | none | https://support.stripe.com/questions/managed-payments-pricing | 2026-12-02 |
| Paddle | transaction | 5% + $0.50; "products under $10 need bespoke pricing" | none | https://www.paddle.com/pricing | 2026-12-02 |
| Polar Starter | transaction | 5% + $0.50; +1.5% non-US cards; $15 per dispute | no monthly fee | https://polar.sh/docs/merchant-of-record/fees | 2026-12-02 |
| Polar Pro / Growth / Scale | month + transaction | $20 + 3.8% + $0.40 / $100 + 3.6% + $0.35 / $400 + 3.4% + $0.30 | n/a | https://polar.sh/docs/merchant-of-record/fees | 2026-12-02 |
| Creem | transaction | 3.9% + $0.40, "No international card fees" | no monthly fee | https://www.creem.io/pricing | 2026-12-02 |
| Dodo Payments | transaction | 4% + $0.40; +1.5% international; +0.5% subscriptions and usage billing; +3% PayPal/BNPL | no monthly fee | https://dodopayments.com/pricing | 2026-12-02 |
| Lemon Squeezy | transaction | 5% + $0.50 | closed to new sign-ups; "will shut down on March 31, 2027" | https://www.lemonsqueezy.com/pricing | 2026-12-02 |
| Lago, self-hosted | licence | $0 (AGPLv3) | all open-source features | https://www.getlago.com/pricing | 2026-12-02 |
| Lago Cloud Launch | billings / events | 0.7% of processed billings + $20 per 1M events | first $100,000 billings and 5M events free, one time | https://www.getlago.com/pricing | 2026-12-02 |
| Lago Cloud Scale | year | $12,000 minimum; from 0.6% | n/a | https://www.getlago.com/pricing | 2026-12-02 |
| Metronome Starter (now part of Stripe) | billings | 0.8% of billing volume | "Start free" (terms not stated) | https://metronome.com/pricing | 2026-12-02 |
| Orb Business | credit | $6.00 per credit | 100 free credits | https://www.withorb.com/pricing | 2026-12-02 |
| OpenMeter (now Kong Konnect Metering & Billing) | n/a | not published | "Start for free" | https://openmeter.io/pricing | 2026-12-02 |
| Autumn Free | month | $0 | $25K monthly billing volume, 10,000 customers, 10M API requests | https://useautumn.com/pricing | 2026-12-02 |
| Autumn Pro | month | $375; 20M API requests then $5 per 1M | n/a | https://useautumn.com/pricing | 2026-12-02 |
| Clerk Billing | billing volume | 0.7% plus Stripe fees | none | https://clerk.com/pricing | 2026-12-02 |

Merchant-of-record support for metered billing: Polar yes (meters, a Meter Credits benefit, but "doesn't block usage when a balance runs out"); Creem yes ("usage-based billing and custom meters"); Dodo yes (with +0.5%), plus license keys; Paddle not stated on its pricing page (UNVERIFIED); Stripe Managed Payments works with Billing subscriptions created through Checkout or Payment Links but does not support advanced PaymentIntents integrations, one-off invoices outside the billing period, or Connect (https://docs.stripe.com/payments/managed-payments, 2026-12-02). Its eligible tax codes include SaaS, PaaS, IaaS and website hosting, and US businesses are eligible (https://docs.stripe.com/payments/managed-payments/eligibility).

Stripe limits that shape the design (https://docs.stripe.com/billing/subscriptions/usage-based/recording-usage-api, https://docs.stripe.com/billing/subscriptions/usage-based/billing-credits, https://docs.stripe.com/billing/subscriptions/coupons; all 2026-12-02):

- Meter events: 1,000 calls per second per account in live mode, one concurrent call per customer per meter; 10,000 events per second on v2 meter event streams (up to 200,000 by contacting sales). Timestamps must be within the past 35 days and at most 5 minutes in the future. Processing is asynchronous. Dimension limits: 10,000 unique combinations per meter per hour, 100 per customer per meter.
- Billing credits (credit grants): apply only to subscription items with metered prices that report through Meters; not to one-off invoices, licensed prices, or one-time items. Categories paid and promotional; optional `expires_at`; priority order is priority, earliest expiry, promotional first. Applied only at invoice finalization, after discounts and before tax. Maximum 100 unused grants per customer. Scope can be limited to a list of metered prices.
- Stripe prohibits using billing credits "as stored value", as gift cards, for third-party payments, or linked to digital wallets.
- Coupons: `percent_off` up to 100, `duration` once / repeating / forever, `max_redemptions`, `redeem_by`, `applies_to` up to 100 products. Promotion codes add per-customer restriction, first-time-transaction restriction, minimum amount, `expires_at`, `max_redemptions`, and can be deactivated (coupons can only be deleted). Up to 20 discounts per subscription, item or invoice. A subscription can be created without a payment method "if no immediate payment is required after you apply coupons to it".

Fees on small top-ups (US card, Stripe Tax fee included where registered):

| Top-up | Stripe 2.9% + $0.30 | Tax 0.5% | Total fee | Fee as % of top-up | International card (+1.5%) | International + FX (+2.5%) |
|---|---|---|---|---|---|---|
| $5 | $0.445 | $0.025 | $0.47 | 9.4% | $0.545 (10.9%) | $0.595 (11.9%) |
| $10 | $0.59 | $0.05 | $0.64 | 6.4% | $0.79 (7.9%) | $0.89 (8.9%) |
| $25 | $1.025 | $0.125 | $1.15 | 4.6% | $1.525 (6.1%) | $1.775 (7.1%) |
| $50 | $1.75 | $0.25 | $2.00 | 4.0% | $2.75 (5.5%) | $3.25 (6.5%) |

Same $10 through a merchant of record: Stripe Managed Payments about $0.94 (UNVERIFIED rate), Creem $0.79, Dodo $0.85 (usage), Paddle and Polar Starter $1.00.

### C. Trial and abuse controls: what others do

| Platform | Trial / free terms | Card | Abuse gate | Source | Date |
|---|---|---|---|---|---|
| Railway | one-time $5 credit, expires after 30 days; 1 GB RAM, shared vCPU, 5 services per project; services stop when credit or time runs out; volumes deleted 30 days after expiry | not required | GitHub-account check decides Full trial or Limited trial (restricted outbound network, limited ports) | https://docs.railway.com/reference/pricing/free-trial | 2026-12-02 |
| Railway plans | Free $0 with $1 usage/mo; Hobby $5 incl. $5 usage; Pro $20 incl. $20 usage | Free: no | n/a | https://docs.railway.com/reference/pricing/plans | 2026-12-02 |
| Fly.io | $1 credit with no card; $5 of usage every month after adding a card | required for all orgs otherwise | card | https://docs.fly.io/about/pricing | 2026-12-02 |
| Lovable | Free: 5 build credits/day (up to 30/mo), 20 Cloud credits/mo; Pro $25/mo with 100 credits | not required | daily metering | https://lovable.dev/pricing | 2026-12-02 |
| Replit | Starter free (limits not listed on pricing page); Core $20/mo incl. $20 credits; Pro $100/mo incl. $100 credits | UNVERIFIED | daily Agent credits; free published app expires after 30 days (UNVERIFIED, third-party) | https://replit.com/pricing | 2026-12-02 |
| Bolt.new | 1M tokens/mo, 300K daily cap on free (UNVERIFIED, third-party) | not required (UNVERIFIED) | daily token cap | third-party reviews | 2026-12-02 |
| Cloudflare Turnstile | Free: unlimited challenges, 20 widgets, 10 hostnames per widget | n/a | n/a | https://developers.cloudflare.com/turnstile/plans/ | 2026-12-02 |
| Device fingerprinting | Stytch 10,000 included then $0.005 each; WorkOS Radar 1,000 checks free then $100 per 50K; Clerk Protect 10,000 checks free then $0.002 | n/a | n/a | vendor pricing pages above | 2026-12-02 |
| Cloudflare Sandbox egress | outbound handlers with `allowedHosts` / `deniedHosts` (glob patterns; setting `allowedHosts` makes the sandbox deny-by-default); handlers intercept HTTP and HTTPS only; can inject credentials | n/a | n/a | https://developers.cloudflare.com/changelog/post/2026-04-13-sandbox-outbound-workers-tls-auth/ (via search summary, UNVERIFIED in detail) | 2026-12-02 |

### D. Messaging channels

| Channel | Unit | Price | Free tier | Source | Date |
|---|---|---|---|---|---|
| Web push (VAPID) on installed PWA | message | $0 | unlimited | browser push services; iOS/iPadOS 16.4+ only after Add to Home Screen; on iOS 26 Home Screen sites open as web apps by default; no silent push (UNVERIFIED: secondary sources, not Apple/WebKit pages) | 2026-12-02 |
| APNs / FCM native push | message | $0 (UNVERIFIED); Apple Developer Program $99/yr (UNVERIFIED) | n/a | not fetched | 2026-12-02 |
| Telegram Bot API | message | $0; 1 msg/s per private chat, 20/min per group, about 30 msg/s in bulk; paid broadcast 0.1 Stars per message above 30/s (needs 100,000 Stars and 100,000 MAU) | free | https://core.telegram.org/bots/faq | 2026-12-02 |
| WhatsApp Business Platform | message | per delivered message by category and market; from 2026-10-01 service (free-form reply) messages are charged after the first 1,000 per business number per month, and utility templates inside the open window are charged too; North America utility about $0.0034 (UNVERIFIED, third-party) | first 1,000 service messages per number per month; user-to-business messages free | https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing | 2026-12-02 |
| Twilio SMS, US | segment | $0.0083 outbound and inbound, plus carrier fee $0.0035 (AT&T), $0.0045 out / $0.0025 in (T-Mobile), $0.005 out (Verizon) | none | https://www.twilio.com/en-us/sms/pricing/us | 2026-12-02 |
| Twilio US number | month | $1.15 long code, $2.15 toll-free | none | https://www.twilio.com/en-us/sms/pricing/us | 2026-12-02 |
| A2P 10DLC registration | one-time / month | brand $4.50 (+ $41.50 standard vetting = $46), campaign vetting $15, campaign $1.50 to $10 per month, sole proprietor $2 per month (UNVERIFIED: from search summary of Twilio support pages; the fetched article showed no amounts) | none | https://help.twilio.com/articles/1260803965530 | 2026-12-02 |
| Cloudflare Email Routing (inbound to an Email Worker) | message | $0 (Email Workers billed as Workers) | unlimited | https://developers.cloudflare.com/email-service/platform/pricing/ | 2026-12-02 |
| Cloudflare Email Service (outbound) | 1,000 emails | $0.35 | 3,000 per account per month on Workers Paid; Workers Free can send only to verified addresses | https://developers.cloudflare.com/email-service/platform/pricing/ | 2026-12-02 |
| Resend | month | Pro $20 for 50,000 emails, overage $0.90 per 1,000; Scale $90 for 100,000; inbound counts against quota; dedicated IP $30/mo (Scale only) | 3,000 emails/mo, 100/day, 3 domains | https://resend.com/pricing | 2026-12-02 |
| Postmark | month | 10,000 emails: Basic $15 (overage $1.80 per 1,000, no inbound), Pro $16.50 ($1.30, inbound included), Platform $18 ($1.20) | 100 emails/mo | https://postmarkapp.com/pricing | 2026-12-02 |
| Slack app / Discord bot | message | $0 platform fee (UNVERIFIED, not fetched) | n/a | n/a | 2026-12-02 |
| iMessage | line/mo | no public Apple API. Apple Messages for Business is customer-initiated only. Third-party device farms: Sendblue from $100 per line per month, Linq about $250+/mo (UNVERIFIED, vendor blogs) | none | vendor blogs | 2026-12-02 |

Vendor mobile surfaces:

| Surface | What it does | Limits that matter to us | Source | Date |
|---|---|---|---|---|
| Claude Code Remote Control | Claude iOS/Android app or claude.ai/code steers a Claude Code session running on the user's own machine; outbound HTTPS only, short-lived credentials | "available on Pro, Max, Ultra, Team, and Enterprise plans. API keys are not supported"; not available behind an LLM gateway; transcript stored on Anthropic servers; no third-party embedding API | https://code.claude.com/docs/en/remote-control | 2026-12-02 |
| Claude Code cloud sessions (web and mobile Code tab) | sessions run in Anthropic-managed VMs, steerable from any device; limited network access by default; credentials kept outside the sandbox and attached by a proxy | Pro, Max, Ultra, Team, and Enterprise with premium seats; cloning and PRs need GitHub; claude.ai sign-in only | https://code.claude.com/docs/en/claude-code-on-the-web | 2026-12-02 |
| Codex in the ChatGPT mobile app | preview since 2026-05-14 on iOS and Android, all plans including Free and Go; start tasks, approve commands, answer questions; work stays on the paired machine or managed remote environment through a secure relay | preview; Windows pairing "coming soon"; programmatic access tokens need Business or Enterprise | https://openai.com/index/work-with-codex-from-anywhere/ | 2026-12-02 |

### E. Secrets, residency, compliance

| Item | Unit | Price / limit | Free tier | Source | Date |
|---|---|---|---|---|---|
| Cloudflare Secrets Store | account | open beta; 100 secrets per account, 1 store per account, 65,536 bytes per secret; values cannot be read back through API or dashboard; integrates with Workers and AI Gateway; pricing not published | beta | https://developers.cloudflare.com/secrets-store/, https://developers.cloudflare.com/secrets-store/manage-secrets/ | 2026-12-02 |
| Durable Objects jurisdiction | namespace | `eu`, `us`, `fedramp`; restricts where the object runs and stores data; Workers can still call it from anywhere; object IDs are logged outside the jurisdiction; objects do not move after creation | included | https://developers.cloudflare.com/durable-objects/reference/data-location/ | 2026-12-02 |
| D1 / R2 jurisdictions | database / bucket | EU and FedRAMP options (UNVERIFIED, not fetched today) | n/a | n/a | 2026-12-02 |
| SOC 2 automation platform | year | Vanta $10,000+, Drata roughly $7,500 to $60,000 (median about $20,300 for Advanced), Oneleet about $12,000 to $60,000 flat incl. pentest (all UNVERIFIED third-party estimates; vendors are quote-based) | none | https://soc2auditors.org/insights/soc-2-software-pricing-comparison/ | 2026-12-02 |
| SOC 2 audit fee | report | Type 1 $7,500 to $15,000; Type 2 $12,000 to $100,000+ (Drata's published guide) | none | https://drata.com/grc-central/soc-2/how-much-does-a-soc-2-audit-cost | 2026-12-02 |
| SOC 2 timeline | n/a | Type 1: 1 to 3 months of readiness; Type 2: 3 to 12 month observation window after that (UNVERIFIED, general practice) | n/a | n/a | 2026-12-02 |
| DMCA designated agent | registration | $6 per designation, renew every 3 years (UNVERIFIED, not fetched) | n/a | https://www.copyright.gov/dmca-directory/ | 2026-12-02 |

### F. Domains and email for user apps

| Item | Unit | Price | Free tier | Source | Date |
|---|---|---|---|---|---|
| Cloudflare for SaaS custom hostname | hostname/mo | $0.10 | 100 included on Free, Pro and Business; maximum 50,000 before Enterprise | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/ | 2026-12-02 |
| Wildcard custom hostnames, custom certificates, apex proxying | n/a | Enterprise only (apex proxying is a paid add-on) | none | same | 2026-12-02 |
| Cloudflare Registrar | domain/yr | "at cost, without markup fees" | n/a | https://developers.cloudflare.com/registrar/ | 2026-12-02 |
| Cloudflare Registrar API | n/a | beta since 2026-04-15: search, availability and price check, register; subset of TLDs; premium domains need explicit price acknowledgement; docs tell agents to ask the user before registering | n/a | https://blog.cloudflare.com/registrar-api-beta, https://developers.cloudflare.com/registrar/registrar-api/ (via search summary) | 2026-12-02 |
| Transactional email for user apps | 1,000 emails | Cloudflare Email Service $0.35; Resend $0.90 overage; Postmark $1.20 to $1.80 overage | see table D | see table D | 2026-12-02 |

UNVERIFIED: whether Cloudflare's terms allow a platform to register domains in its own account for paying end customers. The 2026-12-06 read ([section 7](#7-domains-and-stripe-plans-for-sloptech-2026-12-06)) found that the Registrar API registers only into the platform's own account and is not a reseller product, that the register endpoint does not support premium domains (correcting the row above), and it covers the registrars with reseller programs.

### G. Platform tooling (cheapest sensible stack)

| Item | Unit | Price | Free tier | Source | Date |
|---|---|---|---|---|---|
| Sentry | month | Team $29 ($26 annual) with 50,000 errors; Business $89 | Developer: 1 user, 5,000 errors | https://sentry.io/pricing/ | 2026-12-02 |
| PostHog | event | about $0.000198 per event after free tier (UNVERIFIED, search summary) | 1M analytics events/mo, 5,000 web session recordings/mo (UNVERIFIED, search summary; pricing page did not render) | https://posthog.com/pricing | 2026-12-02 |
| Cloudflare Workers Logs (until 2026-11-30) | log events | Paid: $0.60 per additional million, 7-day retention | Free 200,000/day (3-day retention); Paid 20M/mo included | https://developers.cloudflare.com/workers/observability/logs/workers-logs/ | 2026-12-02 |
| Cloudflare Observability pricing (from 2026-12-01) | GB | $0.25 per GB ingested, $0.10 per GB-month stored beyond included | Paid: 50 GB ingestion and 12 GB-month storage per cycle; Free: 0.5 GB/day, 7-day retention (UNVERIFIED: search summary of https://developers.cloudflare.com/observability/pricing/) | https://developers.cloudflare.com/observability/pricing/ | 2026-12-02 |
| Axiom | month | Axiom Cloud $25 platform fee incl. 1 TB/mo data loading; $0.12/GB beyond | Personal: 500 GB/mo data loading, 25 GB storage, 30-day retention | https://axiom.co/pricing | 2026-12-02 |
| Better Stack (uptime + status page) | month | Responder $34 ($29 annual); extra status page $15 | 10 monitors and heartbeats, 1 status page, Slack and email alerts | https://betterstack.com/pricing | 2026-12-02 |
| Plain (support inbox) | user/mo | Foundation $45 annual ($55 monthly); Horizon $99 | 7-day trial only | https://www.plain.com/pricing | 2026-12-02 |

Cheapest sensible launch stack: Sentry Developer (free) then Team $29; PostHog free; Cloudflare Observability inside the Workers Paid allowance; Better Stack free status page and monitors; support by a `support@` address on Cloudflare Email Routing into a shared mailbox plus a community Discord. About $0 to $29 per month until volume forces upgrades.

---

## 2. Recommended stack

### Auth: Better Auth, self-hosted on Workers

Why:

- One data model next to the ledger. Users, orgs, roles, API keys, OAuth clients and device codes sit in our own database, so billing, RBAC and audit join without a vendor round trip.
- It covers every surface we need in one library: browser sessions with passkeys and GitHub/Google/Apple, device-code login for the CLI, an OAuth 2.1 authorization server with CIMD for the remote MCP server, and scoped API keys for CI and agents.
- $0 at any MAU. Clerk's per-org billing would be punishing because every VibeCloud user owns at least one org.
- Fits the "Cloudflare for everything it can do" policy: no hosted identity vendor in the login path.

Costs: $0 licence. Optional Better Auth Infrastructure Pro at $20/mo for the admin dashboard and audit trail. Later, enterprise SSO/SCIM either with Better Auth's own SSO plugin or by delegating to WorkOS at $125 per connection per month, passed through to the customer.

Risks: we own the security patching of a fast-moving library; D1 and Durable Object storage support is UNVERIFIED on official pages; the MCP plugin requires the MCP TypeScript SDK v2 and the JWT plugin. If the spike fails, use WorkOS AuthKit (free to 1M MAU, hosted, has CIMD, DCR and CLI Auth) and keep our own org/role tables keyed by WorkOS user ID.

Cloudflare Access is for our internal admin tools only (free under 50 users). OpenAuth is not recommended: still beta, no user management, docs last updated April 2025.

MCP auth settings: CIMD on, DCR off (enable only behind an allowlist if a needed client lacks CIMD), PKCE required, consent screen always shown, access tokens audience-bound to the MCP resource (RFC 8707/9728), short access-token life with refresh rotation.

### Billing and metering

```text
usage sources (Workers, DO, R2, D1, containers, Postgres, builds, email, domains)
   -> usage events (Queue, idempotency key, org_id, project_id, meter, quantity, ts)
   -> rater (cost price x (1 + markup), deal-key discount)
   -> Wallet Durable Object per org (real-time balance, holds, caps)
   -> D1 journal (append-only double-entry) -> daily reconciliation vs Cloudflare/Railway bills

money in: Stripe Checkout (top-up) / off-session PaymentIntent (auto top-up) / Billing subscription (monthly fee)
   -> webhook -> journal credit
```

Stripe objects we use: Customer (one per org), Checkout Session in `payment` mode with the card saved for off-session use, PaymentIntent for auto top-up, Product/Price/Subscription for the optional monthly platform fee, Coupon and Promotion Code (subscription only), Customer Portal (cards, receipts, cancel), Stripe Tax, Radar, webhook endpoints, Refund, Dispute.

Stripe objects we deliberately skip: Meters, meter events, credit grants, customer invoice balance. Reasons: credits apply only at invoice finalization, so they cannot stop a runaway container in real time; usage ingestion is asynchronous; grants only apply to metered subscription items; Stripe prohibits stored-value use; and routing usage through Billing adds 0.7%.

Third-party metering (Orb, Metronome, Lago, OpenMeter/Kong, Autumn, Polar meters) is not needed for v1. Revisit Lago self-hosted or Autumn (free to $25K monthly volume, then $375/mo) if invoicing rules outgrow the ledger. Cloudflare Analytics Engine is fine for dashboards but is sampled, so it must not be the billing source of truth (UNVERIFIED today; known product behaviour).

Merchant of record: not for v1. Paddle needs bespoke pricing under $10, Polar does not block usage at zero balance, and Stripe Managed Payments excludes the PaymentIntents-based auto top-up flow. Revisit Stripe Managed Payments (3.5% extra) when non-US tax registrations become a burden.

### Ledger design

- Money unit: integer micro-USD (1e-6 USD). Never floats.
- Accounts per org: `wallet_paid`, `wallet_promo` (one bucket per grant with its own expiry), `holds`, plus platform accounts `revenue_markup`, `cost_passthrough`, `promo_expense`, `stripe_clearing`, `refunds`, `chargebacks`.
- Every entry is double-entry, append-only, with `idempotency_key`, `source` (stripe event id, usage batch id, key redemption id, staff action id), `actor`, and timestamp. Corrections are new reversing entries.
- Spend order: promotional buckets first (earliest expiry first), then paid balance. This matches Stripe's own credit priority rules and limits breakage.
- Holds: starting a container or build places a hold for the next billing quantum (for example 10 minutes of max cost); settled against actual usage. Zero available balance stops new holds, so the hard cap is real.
- Caps: per-org monthly spend cap (hard), per-project cap (hard), soft alert thresholds at 50/80/100%, per-key caps. At cap: scale containers to zero, keep static assets and data, notify.
- Standing charges (custom hostnames, reserved Postgres, storage GB-months) accrue daily so "continuous fees" are visible as they happen.
- Reconciliation: nightly job compares rated cost-price totals with Cloudflare billing/GraphQL usage and Railway usage; drift over 2% pages the operator.
- Paid balance policy: non-transferable, usable only for VibeCloud services, refundable on request within a defined window (see legal). Promotional balance is never refundable and always has an expiry.

### Deal keys (license keys)

Two kinds, one object.

| Field | Meaning |
|---|---|
| `id`, `key_hash` | key shown once as `vc_deal_<26 base32 chars + checksum>`; only an HMAC-SHA-256 hash (with a platform pepper) is stored |
| `kind` | `free_unlimited` (100% off) or `percent_off` (1 to 99) |
| `applies_to` | `usage` (all meters), a meter list, `platform_fee`, or both |
| `discount_base` | `total` (off the customer price) or `markup_only` (never sells below infra cost) |
| `monthly_cost_cap_micro` | hard cap on infra cost this key may absorb per month; mandatory even for `free_unlimited` (default, for example $100 of infra per month; raised per key by an owner) |
| `lifetime_cost_cap_micro` | optional total cap |
| `starts_at`, `expires_at` | validity window; `expires_at` may be null for "forever" keys |
| `max_redemptions`, `redeemed_count` | default 1; campaign keys can allow N |
| `bound_org_id`, `bound_email_domain` | optional pre-binding; a redeemed single-use key binds to the redeeming org and cannot move |
| `issuer_id`, `reason`, `campaign` | who issued it and why |
| `status` | active / revoked / exhausted / expired |

Rules:

- Who issues: only VibeCloud staff with the `billing_admin` role, through an internal tool behind Cloudflare Access with passkey sign-in. `free_unlimited` keys need two-person approval. Partners get a quota of `percent_off`, `markup_only` keys they can mint.
- Scope: a key attaches to an org, not a user. An org can hold several; the best single discount per meter applies (no stacking by default).
- How it bills: usage is still metered and rated at full price; the discount is written as a separate journal line to `promo_expense`. The customer statement shows list price, discount and net, and we can report the true cost of every key.
- Caps and abuse: when a key's monthly cap is reached, usage falls back to the org's wallet at list price (or stops if the wallet is empty); the owner and the issuer are notified. Abuse rules (AUP, crypto-mining detection, egress limits) apply to free keys exactly as to trials. Redemption is rate-limited per IP and per account and requires a verified email.
- Revocation: immediate; stops future discounting, never claws back past usage. All issue, redeem, cap-hit and revoke events go to the audit log.
- A 20% markup means our margin is 16.7% of the customer price. Any `percent_off` key on `total` above 16.7% sells below infra cost. That is why `discount_base` exists and why caps are mandatory.

Mapping to Stripe: usage discounts live only in our ledger. If the org also pays the monthly platform fee, redeeming a key creates a customer-restricted Promotion Code on a Coupon with the same `percent_off` and `duration` (`forever`, or `repeating` to match `expires_at`) and applies it to the subscription; a 100%-off forever coupon lets the subscription exist with no payment method. Revoking the key removes the discount from the subscription. Top-up bonuses ("pay $50, get $55") are ledger promo grants, not Stripe discounts.

Free-trial credit is the same mechanism: a promo grant of $5 with a 30-day expiry created at signup once the abuse gate passes.

### Trial and abuse controls

1. Signup gate: Turnstile on signup and on key redemption; verified email; disposable-domain blocklist; GitHub or Google sign-in with account-age and activity heuristics (Railway's model); one trial per verified identity and per card fingerprint.
2. No card for the trial; adding a card (Stripe SetupIntent through Checkout, screened by Radar) lifts limits. Card fingerprint reuse across orgs flags review.
3. Trial sandbox profile: 1 small container at a time, CPU and memory caps, max session length, auto-sleep, HTTP/HTTPS egress only through the outbound handler with an allowlist (package registries, GitHub, model APIs), no outbound email except to the account's verified address, no custom domains.
4. Paid profile: deny-list egress (mining pools, known abuse), per-org hard spend cap on by default, auto top-up capped per day and per month.
5. Mining and abuse detection: sustained near-100% CPU with low network I/O, connections to stratum-style ports or known pool hosts, known miner binary names and hashes, outbound SMTP attempts, port-scan patterns. Action: freeze the container, snapshot evidence, notify, suspend on repeat.
6. Add device fingerprinting only if Turnstile plus email plus card checks prove insufficient (Stytch $0.005 per fingerprint, WorkOS Radar $100 per 50K, Clerk Protect $0.002).

### Notifications and "message my agent"

v1 channels:

| Channel | Direction | Why | Marginal cost |
|---|---|---|---|
| Installed PWA + web push | out, with deep link back in | zero cost, works on Android and desktop immediately and on iOS 16.4+ after Add to Home Screen; the approval UI lives here | $0 |
| Telegram bot | two-way | free, instant, no carrier registration, good on mobile, supports inline buttons | $0 |
| Email reply-to-agent | two-way | universal fallback; inbound via Email Routing to an Email Worker, outbound via Email Service | $0 in, $0.35 per 1,000 out |

v1.1: Slack app (teams) and Discord bot. Later, only on demand: WhatsApp (business verification, per-message fees for replies beyond 1,000 per number per month since 2026-10-01), SMS (10DLC brand and campaign registration, about $0.012 to $0.013 per segment all-in, opt-in/opt-out rules), native app with APNs/FCM (app-store review and $99/yr), iMessage (no official API; third-party device farms from about $100 per line per month, and a terms-of-service risk).

Integrate, do not rebuild, the vendor surfaces. Claude Remote Control, Claude cloud sessions and Codex mobile already give users a phone UI for their coding agent, but they authenticate with the user's vendor subscription and offer no embedding API. VibeCloud's part is a remote MCP server (OAuth, CIMD) so that any of those agents can deploy, inspect logs, read spend and manage projects on VibeCloud from the vendor's own mobile app. Our own channels carry VibeCloud events (deploy finished, build failed, approval needed, spend cap reached, trial ending) and messages to agents that VibeCloud itself hosts in containers.

Security model:

- Pairing: the user starts pairing from a signed-in web session, which shows a one-time code (8 characters, 10-minute life, single use). Sending it to the bot, or opening the emailed link, binds that channel identity (Telegram `chat_id`, push subscription, verified email address) to the user. Paired channels are listed and revocable in settings; every pairing is audited.
- Scopes per channel: `notify` (receive), `ask` (send prompts to a named project's agent), `approve_low` (approve low-risk actions inline). No channel can hold a scope for high-risk actions.
- Risk tiers: low (status, logs, start a preview build) can be done by message. Medium (deploy to production of an existing app within budget) needs an inline confirm on a paired channel. High (delete a project or data, rotate or reveal secrets, raise spend caps, top up, buy a domain, change members or roles, connect a new credential) always opens an approval page that requires a passkey assertion. Approvals show the exact action, project, cost estimate and expire in 10 minutes.
- Email is spoofable: accept inbound email only when DMARC passes for the paired address and the reply-to carries a signed, per-thread, expiring token; treat email as low-risk scope only.
- Inbound message bodies are untrusted input to the agent. Agents acting on a message run with the sender's role and the channel's scope, never more.
- Quiet hours: per user, in their time zone, default 22:00 to 08:00; non-urgent notifications queue into a morning digest. Security alerts, hard-cap hits and requested approvals bypass quiet hours unless the user opts out. Per-channel rate limits prevent notification storms.

### Secrets and tenant security

- Platform secrets: Workers Secrets per Worker, least privilege (the billing Worker alone holds Stripe keys). Shared, account-level values can move to Secrets Store, but it is open beta, limited to 100 secrets per account, so it cannot hold tenant secrets.
- Tenant secrets (app env vars, deploy credentials, connected-agent tokens): envelope encryption. A random 256-bit data key per org (AES-256-GCM through Web Crypto), wrapped by a versioned key-encryption key. Ciphertext, key version and AAD (org id, project id, secret name) are stored in the org's Durable Object or D1. Values are write-only in the UI, decrypted only in the deploy/injection path, and every read is audited.
- Key-encryption key: start with a Worker secret held only by a small "vault" Worker reached through a service binding. Upgrade path: an external KMS (AWS KMS or Google Cloud KMS over HTTPS) so the root key never exists in our code. Cloudflare has no general-purpose KMS product (UNVERIFIED). Customer-managed keys are an enterprise feature for later.
- Containers and sandboxes never receive long-lived credentials. They get a signed token (Ed25519, 5 to 15 minute life, bound to org, project, sandbox id and scope) and call third parties through the outbound handler, which injects the real credential outside the sandbox. This mirrors how Anthropic's cloud sessions keep git credentials out of the VM.
- Egress: default-deny allowlist for trials, deny-list for paid, per-project custom allowlists; non-HTTP egress blocked unless explicitly enabled, because outbound handlers only see HTTP and HTTPS.
- Audit log: append-only per org (who, what, when, from where, result) for sign-ins, role changes, secret access, deploys, approvals, key redemptions, billing changes, staff access. Exportable; retention 1 year by default.
- Staff access to tenant data: break-glass only, time-boxed, reason required, visible to the tenant in their audit log.
- Residency: offer an EU region flag per org that pins Durable Objects to the `eu` jurisdiction (and D1/R2 equivalents, UNVERIFIED). Be explicit that request routing is global unless Regional Services (Enterprise) is bought, and that containers on Railway run in the Railway region chosen.

### RBAC roles for orgs

| Role | Projects and deploys | Secrets | Members | Billing | Notes |
|---|---|---|---|---|---|
| Owner | all, incl. delete org and transfer | all | all, incl. owners | all | at least one per org; passkey required |
| Admin | all except delete org | all | invite and remove non-owners | view | |
| Developer | create, deploy, logs, sandboxes in assigned projects | write; read only at deploy time | none | view own project spend | default role |
| Billing | none | none | none | top up, caps, invoices, keys, payment methods | for finance contacts |
| Client-reviewer | view previews, comment, approve or reject a release | none | none | none | for agencies' customers; free seat |
| Guest | read-only on named projects, time-boxed | none | none | none | auto-expires |

Implement with the Better Auth organization plugin's `createAccessControl` (resources: project, deployment, secret, domain, member, billing, key, audit; actions per resource). API keys and OAuth tokens carry a subset of the creator's permissions, never more. SSO and SCIM are an enterprise add-on that passes through the per-connection fee.

---

## 3. Unit-economics worksheet

Model: the customer pays T into the wallet. Usage is charged at infra cost x (1 + m). So T buys T / (1 + m) of infra, and gross margin is T x m / (1 + m). Payment costs: Stripe 2.9% + $0.30, Stripe Tax 0.5% (where registered), plus 0.7% Stripe Billing only when the payment is a subscription. Sales tax or VAT is added on top and remitted; Stripe's percentage fee also applies to the tax amount, which costs a further 0.6 to 0.9 cents per dollar of tax collected (not included below).

### $10 top-up (one-off Checkout payment, US card)

| Markup | Infra cost passed through | Gross margin | Stripe + tax fee | Net to VibeCloud | Net % of top-up | Net with international card | Net with international + FX |
|---|---|---|---|---|---|---|---|
| 10% | $9.09 | $0.91 | $0.64 | $0.27 | 2.7% | $0.12 | $0.02 |
| 15% | $8.70 | $1.30 | $0.64 | $0.66 | 6.6% | $0.51 | $0.41 |
| 20% | $8.33 | $1.67 | $0.64 | $1.03 | 10.3% | $0.88 | $0.78 |
| 30% | $7.69 | $2.31 | $0.64 | $1.67 | 16.7% | $1.52 | $1.42 |

### $25 per month typical user

| Markup | Infra cost passed through | Gross margin | Net as a $25 top-up (fee $1.15) | Net as a $25 Billing subscription (fee $1.325) | Net as top-up, international card (fee $1.525) |
|---|---|---|---|---|---|
| 10% | $22.73 | $2.27 | $1.12 | $0.95 | $0.75 |
| 15% | $21.74 | $3.26 | $2.11 | $1.94 | $1.74 |
| 20% | $20.83 | $4.17 | $3.02 | $2.84 | $2.64 |
| 30% | $19.23 | $5.77 | $4.62 | $4.44 | $4.24 |

### Break-even minimum top-up (net = $0)

T* = $0.30 / (m / (1 + m) - f), where f is the percentage fee rate.

| Markup | US card + tax (f = 3.4%) | International (f = 4.9%) | International + FX (f = 5.9%) |
|---|---|---|---|
| 10% | $5.27 | $7.16 | $9.40 |
| 15% | $3.11 | $3.69 | $4.20 |
| 20% | $2.26 | $2.55 | $2.79 |
| 30% | $1.52 | $1.65 | $1.75 |

A $5 top-up at 10% markup loses about 1.5 cents; at 20% it nets $0.36.

### Costs the table does not show

- Disputes: $15 each plus the lost amount. At a 0.5% dispute rate on $10 top-ups that is about $0.13 per top-up.
- Trial credit: a $5 credit at 20% markup exposes up to $4.17 of infra per signup. At a 10% trial-to-paid conversion, each paying customer carries up to $41.70 of trial cost, so cap trial containers tightly; expected real usage should be far below the cap.
- Refunds: Stripe keeps its fee on refunded payments (UNVERIFIED today), so a refunded $10 top-up costs about $0.59.
- Fixed costs (tooling, compliance, support) and our own Cloudflare and Railway platform minimums.
- Metering error: we rate from our own events; unmetered or under-priced infra comes straight out of margin. Reconcile nightly.

### Recommendation

- Markup: 20% on all pass-through infra, shown as its own line ("VibeCloud fee 20%"), with payment processing and tax compliance included. It leaves about 10% of revenue on a $10 top-up and 12% on $25 after Stripe, which is the smallest margin that still covers disputes and trial burn. 15% is workable only if the minimum top-up is $25. 10% does not cover payment costs on small top-ups.
- Minimum top-up $10; presets $10 / $25 / $50 / $100 with $25 preselected. Auto top-up default $25 when the balance drops below $5, with a per-day and per-month ceiling.
- Optional monthly plan (for teams): a flat platform fee through Stripe Billing that buys team features (roles, SSO, audit export, priority support) and a lower markup, for example $20 per month with 10% markup. It breaks even against pay-as-you-go at about $240 of monthly usage price, so it is a volume plan. Keep the plan count at two.
- Continuous fees (custom hostnames at $0.10 per month, storage, always-on containers, reserved Postgres) are metered daily at cost plus the same markup and shown on the pricing page as "standing charges" with a monthly estimate per app.
- Prefer larger, less frequent top-ups: the $0.30 fixed fee is the main drag. Offer ACH (0.8%, capped at $5) for top-ups of $100 and more.

---

## 4. Platform secrets and credentials inventory

| Secret | Purpose | Where it lives | Rotation |
|---|---|---|---|
| Stripe restricted secret key (per service) | create Checkout sessions, PaymentIntents, subscriptions, refunds | Workers Secret on the billing Worker only | 90 days, or on staff change |
| Stripe publishable key | client-side Checkout redirect | public config | n/a |
| Stripe webhook signing secret (one per endpoint, per environment) | verify webhooks | Workers Secret on the webhook Worker | on endpoint change |
| Auth session secret (`BETTER_AUTH_SECRET`) | sign and encrypt sessions and cookies | Workers Secret on the auth Worker | yearly, with overlap |
| OAuth/JWT signing keys (JWKS private keys) | sign access tokens for API, CLI and MCP | generated by the auth service, private keys encrypted at rest in the auth database; public keys at `/.well-known/jwks.json` | 90 days, overlapping `kid`s |
| GitHub OAuth app client secret | "Sign in with GitHub" | Workers Secret (auth) | yearly |
| Google OAuth client secret | "Sign in with Google" | Workers Secret (auth) | yearly |
| Apple Sign in private key (.p8), key ID, team ID, services ID | mint Apple client-secret JWTs (max 6 months each) | Workers Secret (auth) | yearly |
| GitHub App private key and webhook secret | hidden per-tenant repos and CI under VibeCloud's GitHub org | Workers Secret (source-control Worker) | yearly |
| Cloudflare API tokens (separate, scoped: Workers for Platforms deploy, DNS and custom hostnames, R2, D1, Registrar, analytics read) | provision tenant resources | Workers Secrets on the provisioning Worker; CI uses OIDC or a separate deploy token in the CI secret store | 90 days |
| R2 S3 access key pair | presigned uploads/downloads | Workers Secret (storage Worker) | 90 days |
| Turnstile secret key | verify challenges | Workers Secret (auth, signup) | yearly |
| Railway API token (workspace) and per-project tokens | create and stop containers, Postgres | Workers Secret (provisioning Worker) | 90 days |
| Postgres admin connection string; per-tenant role passwords | tenant databases | admin string as Workers Secret / Hyperdrive config; tenant passwords envelope-encrypted in tenant vault | admin 90 days; tenant on demand |
| Key-encryption key(s), versioned | wrap per-tenant data keys | Workers Secret on the vault Worker only (later: external KMS key ARN + KMS credentials) | yearly, re-wrap in background |
| Service-to-service signing key (Ed25519) | mint short-lived sandbox and container tokens | Workers Secret on the token Worker; public key distributed | 90 days |
| Deal-key and API-key hashing pepper | HMAC stored key hashes | Workers Secret (auth, billing) | only with a re-hash plan |
| Outbound webhook signing secrets | sign webhooks we send to users' endpoints | per-endpoint, in tenant vault | user-triggered |
| VAPID key pair | web push | private key as Workers Secret (notification Worker); public key in client | rarely (rotation invalidates subscriptions) |
| Telegram bot token and webhook secret token | bot API, verify inbound updates | Workers Secret (notification Worker) | on suspicion |
| Slack client secret and signing secret; per-workspace bot tokens | Slack app | app secrets as Workers Secrets; workspace tokens in tenant vault | yearly |
| Discord bot token and interactions public key | Discord bot | Workers Secret | on suspicion |
| Email: DKIM private keys / Email Service binding; Resend or Postmark API key if used | send platform and tenant email | DKIM managed by Cloudflare Email Service; API key as Workers Secret | yearly |
| Inbound-email reply-token signing key | sign per-thread reply-to addresses | Workers Secret (notification Worker) | 90 days, overlapping |
| Twilio auth token, WhatsApp access token and app secret, APNs .p8 key, FCM service account | only if SMS, WhatsApp or native push ship | Workers Secrets (notification Worker) | per vendor guidance |
| LLM provider keys (if VibeCloud proxies model calls) | AI Gateway upstream auth | Secrets Store (AI Gateway integration) | 90 days |
| Domain registrar credentials (if not Cloudflare Registrar) | buy and renew domains | Workers Secret (domains Worker) | 90 days |
| Sentry DSN (public) and auth token (source maps); PostHog project key (public) and personal API key; Axiom token; Better Stack API key; support-tool API key | observability and support | DSN and project key in client config; tokens in CI secret store or Workers Secrets | yearly |
| Internal admin access | staff tools | Cloudflare Access with passkeys; no shared passwords | per person |
| Break-glass credentials (Cloudflare account owner, Stripe owner, domain registrar, GitHub org owner) | account recovery | hardware keys plus a password manager with two-person access | reviewed quarterly |

Tenant-owned secrets we hold (in the tenant vault, never in Workers Secrets): app environment variables, users' own Cloudflare/GitHub/Stripe tokens if they connect them, per-workspace chat tokens, tenant Postgres passwords, custom-domain validation tokens, and any agent credentials (see risks: storing users' Claude or ChatGPT subscription tokens may breach those vendors' terms).

---

## 5. Legal documents

| Document | Needed for |
|---|---|
| Terms of Service (incl. billing terms) | contract, limits of liability, suspension rights |
| Privacy Policy (and cookie notice) | GDPR/UK GDPR, CCPA/CPRA, notice of processing |
| Acceptable Use Policy | hosting user code and agents |
| Data Processing Addendum with SCCs and UK addendum | B2B customers; we are processor for data in their apps |
| Subprocessor list, with change notifications | DPA obligation |
| Refund and credits policy | prepaid wallet, trial credit, deal keys |
| DMCA / copyright policy with a registered designated agent | safe harbour for hosted user content |
| Abuse and takedown policy, law-enforcement request policy | phishing, malware, illegal content reports; EU Digital Services Act notice-and-action duties for hosting providers (UNVERIFIED scope and exemptions for small providers) |
| Security overview and vulnerability disclosure policy | trust, later SOC 2 |
| Service-level statement (even "no SLA" for self-serve) | expectations |
| Age terms | 18+ to hold an account and pay; state that the service is not directed to children under 13 (COPPA) and that customers may not use it to build child-directed services without their own compliance |

Likely subprocessors at launch: Cloudflare (compute, storage, DNS, email, Turnstile), Railway (containers, Postgres), Stripe (payments, tax, fraud), GitHub (source hosting, if hidden repos stay), Sentry, PostHog, Better Stack, Telegram/Slack/Discord (only when a user connects them), an LLM provider if we proxy model calls, and the support-inbox provider.

Trickiest clauses:

1. **Prepaid balance is not stored value.** State that balance buys only VibeCloud services, is non-transferable, earns no interest, and is not redeemable for cash except as required by law or under the refund window. Stripe's own rules forbid stored-value use of its credits; money-transmitter and unclaimed-property (escheat) rules are a real risk if balances can be withdrawn or never expire. Decide: paid balance does not expire but accounts dormant for N months are closed after notice and the remaining paid balance refunded to the original payment method.
2. **Promotional credit and deal keys.** No cash value, expiry stated at grant, revocable for abuse, "unlimited" defined as subject to the fair-use cap and the AUP.
3. **Pass-through pricing changes.** We must be able to change prices when Cloudflare or Railway change theirs; commit to a notice period (for example 30 days) and to the published markup.
4. **Usage is final once metered; hard caps are best effort within one metering interval.** Say how fast the cap acts and who pays for overshoot (us, beyond one interval).
5. **Tax on top-ups.** State that taxes are added at purchase and that prepaid credit is taxed when bought (UNVERIFIED treatment: the EU single-purpose voucher rule and US state rules need a tax adviser).
6. **We host and run user code.** Customer owns its code and data and grants us only the licence needed to run, cache, back up and display it. Customer is responsible for its app's legality, its own end users, its own privacy notices, and anything its agent does with its authority.
7. **Agent actions are the customer's actions.** Instructions from a paired channel or an authorized agent are treated as the customer's. We are not liable for actions an agent takes within the granted scope; we commit to the approval and step-up controls we advertise.
8. **Credentials we hold.** What we store, how it is encrypted, when staff can access it (break-glass, logged, disclosed), the customer's duty to scope and rotate tokens, and our duty to notify on a breach (72 hours to match GDPR).
9. **Third-party agent accounts.** The customer warrants it is allowed to connect its Claude, ChatGPT or other accounts; we do not resell or share those subscriptions.
10. **Suspension without notice** for security threats, mining, phishing, malware, spam, sanctions hits, or chargebacks; data retention period after suspension and a path to export.
11. **AUP specifics for a compute platform:** no crypto-mining, no open proxies/VPNs/Tor exits, no scanning or attacks, no bulk unsolicited email, no phishing or impersonation, no malware hosting, no evading the egress controls, no reselling trial credit, no multiple trial accounts, no child sexual abuse material (report to NCMEC where required), no content that infringes IP.
12. **DPA roles.** We are controller for account and billing data, processor for data inside customer apps. List residency options honestly: EU jurisdiction pins storage, not request routing.
13. **Liability cap** at fees paid in the prior 12 months, with carve-outs considered for data breach caused by us; disclaimer for previews and beta features; no SLA on the free trial.
14. **Custom domains and domain registration.** Who the registrant is, renewal and auto-renew charges, what happens to a domain when the account closes or the balance is empty, transfer-out rights.
15. **Email sent by user apps.** Sender responsibility under CAN-SPAM and GDPR; our right to throttle or block.

PCI scope: taking cards only through Stripe-hosted Checkout and the Customer Portal keeps us in the lightest self-assessment category (SAQ A) because card data never touches our systems (UNVERIFIED today against Stripe's integration-security guide). Do not build a custom card form.

---

## 6. Risks and open questions

1. Better Auth on D1 or Durable Object SQLite is UNVERIFIED on official docs. Run a one-day spike covering sessions, organization plugin, device flow and the MCP plugin on Workers before committing. WorkOS AuthKit is the fallback.
2. MCP client registration is in transition (DCR deprecated in favour of CIMD). Check which mechanism Claude, ChatGPT/Codex, Cursor and others use at build time, and decide whether to enable DCR behind controls.
3. Sales tax and VAT on prepaid credit and on pass-through infrastructure need a tax adviser. Stripe Tax's 0.5% applies only where we are registered; thresholds must be monitored from day one.
4. Stored-value, money-transmission and unclaimed-property exposure of a wallet. Keep balances non-withdrawable and single-merchant; get a legal opinion before allowing transfers between orgs or cash refunds on demand.
5. Stripe Radar pricing appears to have been restructured (Lite included, Standard from $10/mo, pay-as-you-go from $0.05 per screened transaction). Confirm what a standard-pricing account pays before modelling fraud costs.
6. Whether Stripe charges the 0.4% Invoicing fee for invoices generated from one-off Checkout payments (UNVERIFIED). Default to receipts plus our own monthly usage statement.
7. Auto top-up failures under SCA/3DS and regional mandates (EU, UK, India): the off-session payment can require authentication. The flow must pause workloads gracefully and ask the user to authenticate.
8. Cloudflare Observability moved to GB-based pricing on 2026-12-01 (search-summary figures). Re-read the pricing page before sizing log volume.
9. Secrets Store is beta with 100 secrets per account; do not design tenant secrets around it. Cloudflare-native KMS options are UNVERIFIED; the root key in a Worker secret is a single point of compromise until an external KMS is added.
10. Sandbox egress control only covers HTTP and HTTPS in outbound handlers; confirm how to block or meter other protocols on Cloudflare Containers and what Railway offers for the same.
11. Registrar API is beta with a subset of TLDs; resale and registrant-of-record terms are UNVERIFIED. Launch with bring-your-own-domain (custom hostnames) and add purchase later. The registrar choice for purchase is in section 7.
12. Cloudflare for SaaS on non-Enterprise plans has no wildcard hostnames or apex proxying. Apex domains need the customer to use CNAME flattening at their DNS host or move DNS to us.
13. iOS web push requires Add to Home Screen and offers no silent push; onboarding must walk users through installation. EU behaviour is reported as working since Apple reversed its 2024 plan (UNVERIFIED against Apple/WebKit pages).
14. WhatsApp's October 2026 change makes agent-style chat on WhatsApp a per-message cost after 1,000 replies per number per month; North America rates are UNVERIFIED. Recheck before adding the channel.
15. *Historical: removed bring-your-own-agent direction; slop.tech holds no user's vendor login.* Holding users' vendor agent credentials (Claude or ChatGPT subscription tokens) to run their agent in our containers may violate those vendors' terms. Claude Remote Control explicitly does not support API keys and offers no third-party API. Prefer user-supplied API keys or the vendors' own cloud/mobile surfaces talking to our MCP server.
16. *Historical with the wallet.* Deal keys of kind `free_unlimited` are an uncapped liability without the mandatory infra cap. Decide the default cap, who can raise it, and how the cost is reported monthly.
17. *Superseded: the free plan is 10 calls; the same watch applies to cost per free account.* Trial abuse economics: a $5 no-card credit will attract farming. Track cost per trial, conversion, and fraud rate weekly; be ready to drop to $2 or require a card.
18. SOC 2 costs are third-party estimates; get three quotes (platform plus auditor) against the same scope. Hosting user code widens the scope (tenant isolation, change management for a multi-tenant control plane).
19. EU Digital Services Act, DMCA and CSAM reporting duties for a hosting provider need counsel review before public launch; the designated-agent fee and DSA exemptions are UNVERIFIED here.
20. Lemon Squeezy shuts down on 2027-03-31; do not consider it. Metronome is now part of Stripe and OpenMeter part of Kong, so their roadmaps and pricing may change.
21. Not covered here (other research topics): Cloudflare and Railway infrastructure unit costs and the "average price for an app" calculation. The worksheet above takes infra cost as an input.

---

## 7. Domains and Stripe plans for slop.tech (2026-12-06)

Read 2026-12-06 from the URL on each row. The Cloudflare half of the domain
work (custom hostnames, a Worker as origin, Workers Custom Domains, the
Registrar API's endpoints) is in
[cloudflare](./cloudflare.md#8-domains-and-payments-on-workers-2026-12-06).

### Registrars with an API

| Registrar | What the API offers | What stands in the way | Source |
|---|---|---|---|
| Cloudflare Registrar | Beta since 2026-04-15: search, real-time check with price, register; usually done in seconds, otherwise a 202 with a workflow URL to poll. Priced at registry cost with no markup | Not a reseller product: a "registrar-as-a-service" for website builders and hosts was "in development" for "later this year" (2026), with no launch announcement found. Charges go to the account's own default payment method and are non-refundable; subset of TLDs; no premium names; no API for renewals, transfers or contact updates; `auto_renew` defaults to false; one account is capped at 500 domains (a search summary said 100: UNVERIFIED); Cloudflare nameservers are mandatory; no IDNs | https://blog.cloudflare.com/registrar-api-beta , https://domainnamewire.com/2026/04/15/cloudflare-launches-domain-registration-api/ , https://developers.cloudflare.com/registrar/registrar-api/index.md , https://developers.cloudflare.com/api/resources/registrar/subresources/registrations/methods/create/index.md , https://developers.cloudflare.com/registrar/get-started/register-domain/index.md |
| Name.com CORE API | REST, OpenAPI 3.1, official TypeScript SDK. HTTP Basic auth (username and API token). Production `https://api.name.com`; sandbox `https://api.dev.name.com` (username with a `-test` suffix). `POST /core/v1/domains:search`, `POST /core/v1/domains:checkAvailability`, `POST /core/v1/domains` (create), and Get Pricing. 20 requests a second and 3,000 an hour. A "Reseller MVP Quickstart" (search, register, manage); reseller contact reseller@name.com. A premium name needs the exact `purchasePrice` | Funding model, wholesale pricing, approval requirements and any IP restriction are UNVERIFIED | https://docs.name.com/docs/api-overview , https://docs.name.com/ , https://docs.name.com/guides/domain-pricing |
| Vercel Domains Registrar API | Public search with price for 1 to 200 names, no token, at `POST https://api.vercel.com/v1/registrar/domains/search`; TLD list; per-TLD and per-domain pricing; availability, single and bulk; TLD contact-info schemas. Authenticated: buy (`POST /v1/registrar/domains/{domain}/buy`, bulk `/v1/registrar/domains/buy`), order status, transfer in, renew, auto-renew toggle, nameserver update. Docs last updated 2026-09-22 | The docs do not say whether buying for third-party end customers is permitted (UNVERIFIED) | https://vercel.com/docs/domains/registrar-api |
| OpenSRS (Tucows) | Reseller API: XML over HTTPS POST with a double-MD5 signature. Test environment "Horizon" (`horizon.opensrs.net:55443`) needs no allowlist | The live environment requires the caller's IP on an allowlist | https://domains.opensrs.guide/docs/overview |
| Namecheap | 50 a minute, 700 an hour, 8,000 a day | Production access needs 20 domains, or a $50 balance, or $50 spent in the last two years; at least one IPv4 address must be allowlisted. Read from its knowledge-base FAQ through a search summary; the API intro page returned 403 (UNVERIFIED) | https://www.namecheap.com/support/knowledgebase/article.aspx/9739/63/api-faq/ |
| Dynadot REST API v2 | Docs marked Beta. Bearer key plus an HMAC-SHA256 `X-Signature` on transactional requests; search at `/restful/v2/domains/{domain}/search`; sandbox at `https://api-sandbox.dynadot.com` pre-funded with test credit; webhooks for registration, renewal and expiry | 60 requests a minute and 1 thread on regular accounts; resale terms UNVERIFIED | https://www.dynadot.com/domain/api-document |
| Porkbun API v3 | Availability and pricing (1 or 25 names a call), register, renew, transfer in. `GET /domain/getRegistrationRequirements/{tld}` says whether a TLD is API-registrable and gives the create payload schema | Purchases draw on prepaid account credit with a default $100 a month credit-add limit; the page does not address reselling (UNVERIFIED) | https://porkbun.com/api/json/v3/documentation |

A Worker has no documented static outbound IP for `fetch()` to a third party:
Cloudflare documents dedicated egress IPs only for Zero Trust Gateway
(Enterprise) and Aegis (requests to your own origin). That makes the
IP-allowlisted registrars (OpenSRS live, Namecheap) awkward without a separate
fixed-IP proxy. Source:
https://developers.cloudflare.com/cloudflare-one/traffic-controls/egress-policies/dedicated-egress-ips/

### Stripe Billing for four plans and a one-off domain

| Topic | Finding | Source |
|---|---|---|
| Checkout | One subscription-mode Checkout Session can mix recurring and one-time prices (up to 20 of each); one-time items land on the first invoice only | https://docs.stripe.com/payments/checkout/migrating-prices , https://docs.stripe.com/api/checkout/sessions/create |
| Customer Portal | A Stripe-hosted page for plan switching, cancellation, payment methods and invoices. Configure a catalog of the prices customers may switch between, create a session with `POST /v1/billing_portal/sessions` (`customer`, `return_url`) and redirect. Deep links to specific actions exist | https://docs.stripe.com/customer-management/integrate-customer-portal |
| Entitlements | Create Features with a `lookup_key` and attach them to Products. Stripe keeps each customer's active entitlements, fires `entitlements.active_entitlement_summary.updated` on any change (at most 10 entitlements inline) and exposes `GET /v1/entitlements/active_entitlements?customer=`. Stripe recommends persisting them locally. They are boolean flags: the page shows no numeric quota or usage limit. A feature change on a product reaches existing subscriptions at the next billing period | https://docs.stripe.com/billing/entitlements.md?dashboard-or-api=api |
| Proration | The default `proration_behavior` is `create_prorations`, which adds proration items to the next invoice and bills nothing now. To charge an upgrade now use `always_invoice`, ideally with pending updates so the plan changes only if payment succeeds; `none` disables it. Preview the amount with the create-preview invoice API and pass the same `proration_date` to the update. A same-interval switch keeps the billing date. A downgrade at period end uses subscription schedules | https://docs.stripe.com/billing/subscriptions/prorations , https://docs.stripe.com/billing/subscriptions/change-price |
| Subscription webhooks | `customer.subscription.created`, `.updated`, `.deleted`, `invoice.paid`, `invoice.payment_failed`, `invoice.payment_action_required`, `entitlements.active_entitlement_summary.updated`, plus `charge.dispute.created` and `charge.refunded`. Revoke access on status `canceled` or `unpaid`; `past_due` means retries are in progress | https://docs.stripe.com/billing/subscriptions/webhooks |
| Webhook rules | Verify `Stripe-Signature` against the raw body (5-minute default tolerance), dedupe by event id, do not rely on event order, return 2xx quickly and process asynchronously. Live-mode retries run up to 3 days with exponential backoff | https://docs.stripe.com/webhooks |
| Stripe on Workers | `stripe-node` works with `httpClient: Stripe.createFetchHttpClient()`. Verify webhooks with `await stripe.webhooks.constructEventAsync(rawBody, signature, secret, undefined, Stripe.createSubtleCryptoProvider())`, taking the body from `request.text()`. Cloudflare's announcement dates from 2021-11-19 (page modified 2026-07-15) | https://blog.cloudflare.com/announcing-stripe-support-in-workers |

### Unverified

Every item below is UNVERIFIED as of 2026-12-06.

- Whether Cloudflare's registrar-as-a-service (reseller) product has launched since the April 2026 post. No announcement was found, which is not proof it has not shipped.
- Whether Cloudflare's Registrar terms allow a platform to register domains in its own account on behalf of paying end customers. The API docs do not address it and the Domain Registration Agreement was not read.
- The per-account domain cap for the Cloudflare Registrar API: the API reference page fetched said 500, a search summary of the same docs said 100.
- Whether a domain registered through the Cloudflare Registrar API is automatically created as a DNS zone in the same account. The docs say only that it must use Cloudflare nameservers; it is assumed, not stated.
- A search summary claimed later updates added transfers to the Cloudflare Registrar API; the docs page fetched still says transfers are not available. Treat as not available.
- Name.com: how reseller purchases are funded (prepaid credit or card on file), wholesale pricing, reseller approval requirements, and whether any IP restriction applies. The docs pages read do not say.
- Vercel, Porkbun and Dynadot: whether their terms permit reselling registrations to third-party end customers, and whether Vercel-purchased domains can be freely pointed away from Vercel (a nameserver-update endpoint exists, which suggests yes).
- OpenSRS's live billing model (prepaid reseller balance) and exact command names (`lookup`, `get_price`, `sw_register`): from memory only, not confirmed on the page fetched.
- Namecheap's requirements came from its knowledge-base FAQ through a search summary; the official API intro page returned 403.
- Whether Workers has any newer static-egress option. None was found documented, and no explicit statement that none exists was found either.
- Whether a customer whose DNS provider supports CNAME flattening or ALIAS at the apex can bring an apex domain to Cloudflare for SaaS without Enterprise apex proxying. The Cloudflare page does not say. Risk 12 in section 6 assumed yes.
- Current `stripe-node` README wording on Cloudflare Workers support, and whether the `nodejs_compat` flag is needed with the current SDK version. The primary source read is Cloudflare's 2021 post (updated 2026); verify against the installed SDK.
- The Stripe Customer Portal's exact proration options and any limit on scheduling a downgrade at period end from the portal. The integration page was read, not the portal configuration reference.
- Stripe's hosted Checkout details (embedded or hosted, `client_reference_id`, `checkout.session.async_payment_succeeded`) were not fetched in full; the mixed one-time and recurring cart claim comes from a search summary of Stripe's docs.
- Tax handling (Stripe Tax on subscriptions and on domain resale), ICANN registrant-verification emails reaching end users, and WHOIS privacy defaults per reseller were not researched.
- Workers for Platforms (dispatch namespaces) as the hosting layer was not re-researched on 2026-12-06; the custom-hostname recommendation assumes a single router Worker in front of tenant apps.

### Sources

All read 2026-12-06.

- https://blog.cloudflare.com/registrar-api-beta
- https://domainnamewire.com/2026/04/15/cloudflare-launches-domain-registration-api/
- https://developers.cloudflare.com/registrar/registrar-api/index.md
- https://developers.cloudflare.com/api/resources/registrar/subresources/registrations/methods/create/index.md
- https://developers.cloudflare.com/registrar/get-started/register-domain/index.md
- https://vercel.com/docs/domains/registrar-api
- https://docs.name.com/docs/api-overview
- https://docs.name.com/
- https://docs.name.com/guides/domain-pricing
- https://domains.opensrs.guide/docs/overview
- https://www.namecheap.com/support/knowledgebase/article.aspx/9739/63/api-faq/
- https://www.dynadot.com/domain/api-document
- https://porkbun.com/api/json/v3/documentation
- https://developers.cloudflare.com/cloudflare-one/traffic-controls/egress-policies/dedicated-egress-ips/
- https://docs.stripe.com/payments/checkout/migrating-prices
- https://docs.stripe.com/api/checkout/sessions/create
- https://docs.stripe.com/customer-management/integrate-customer-portal
- https://docs.stripe.com/billing/entitlements.md?dashboard-or-api=api
- https://docs.stripe.com/billing/subscriptions/prorations
- https://docs.stripe.com/billing/subscriptions/change-price
- https://docs.stripe.com/billing/subscriptions/webhooks
- https://docs.stripe.com/webhooks
- https://blog.cloudflare.com/announcing-stripe-support-in-workers
