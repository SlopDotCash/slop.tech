# Model gateway: surplusintelligence.ai as slop.tech's model provider

The model choices, discounts and pricing below are a historical snapshot.
See the [current size table](../../models/sizes.md) for Normal and High,
and the [launch checklist](../research.md#still-to-confirm-before-launch)
for the remaining provider checks.

Checked 2026-12-06. Facts come from the provider's own documentation, terms
and public API routes, cited per row. No account was created and no
authenticated call was made: everything about streaming, tool use and the
Anthropic-compatible surface is as documented, not as exercised. Items no
source confirmed are listed under [Unverified](#unverified) and stay marked
UNVERIFIED wherever they are repeated. The Terms and Privacy Policy were read
through a summarizing fetcher; re-read a clause at its source before relying
on it legally.

This file replaces the track that covered Claude subscriptions and
elizaOS/pool. That research served only the removed bring-your-own-agent
direction (users running their own Claude, Codex or other subscription inside
the platform) and was deleted on 2026-12-06; it remains in git history at
commit `16cde8a` as `spec/product/research/claude-and-pool.md`. slop.tech
sells model calls on its own plans and holds no user's vendor login.

## Decisions

1. Map the four model sizes to these exact ids: tiny = `deepseek-v4.1-flash`, small = `claude-haiku-5.5`, medium = `claude-sonnet-5.5`, large = `claude-opus-5.5`. The free plan's 10 calls use `claude-sonnet-5.5`. "Deepseek v4.1" has no bare id at this provider; that Flash is what the product means is UNVERIFIED and needs the user's confirmation.
2. Never hard-code prices or the catalog. Read `GET /v1/models` at build or deploy time and fail loudly when an id disappears; the Terms allow removal without notice.
3. One gateway service inside the Worker (the provider's whitelabel Pattern B): one Surplus organization, its key a Worker secret, with slop.tech owning identity, plan quotas and the free-call counter. One scoped key per team (Pattern A) only if spend caps enforced upstream become necessary.
4. Collect every trace, log and context input and output in slop.tech's own storage at the gateway. Do not depend on Surplus body capture (30 days, 256,000 characters, owner-only switch).
5. Keep the default trusted-only routing; never enable `allow_untrusted`. The 73 to 98% headline discounts on these four models come from untrusted sellers, where neither model authenticity nor prompt privacy is assured. Budget plan margins on the trusted discounts (about 35 to 45% off list for Claude, 45 to 77% for DeepSeek in the snapshot) and treat even those as variable.
6. Set a privacy floor on the key: at least `min_privacy: seller_private`. Consider pinning Claude models to direct providers (`anthropic`, `bedrock`) and routing DeepSeek away from China-region hosts. Do not promise zero data retention: ZDR routing was unavailable when checked. The privacy copy says prompts pass through a third-party marketplace and its providers.
7. Always stream, send `stream_options: {include_usage: true}`, and reconcile cost from `GET /v1/requests/{id}`. On any non-streaming call, parse the body for an error even on HTTP 200. Send an `Idempotency-Key` on retries.
8. Use one wire format, the OpenAI-compatible `/v1/chat/completions`: it covers all four models, has machine-readable error codes and its own rate bucket. Use `/anthropic` only for an Anthropic-only feature.
9. Treat `404 no_sellers_for_model`, `404 minimum_discount_not_met` and `429` with `Retry-After` as ordinary states with a plain-language message: supply for a model can vanish for a while.
10. The provider is prepaid. Wire auto top-up and a `buyer.balance_low` alert so a paying user is never blocked by an empty slop.tech balance, and set a per-key budget as the runaway guard for swarm builds.
11. Before launch: authenticated test calls for each id with streaming and tool use from a Worker; the whitelabel agreement the docs say is required and a DPA from Surplus; and a fallback path (a direct provider key, which Surplus supports as a BYOK priority or fallback provider), because there is no SLA and liability is capped at $100 or 12 months of payments.

## 1. What it is

Surplus Intelligence is not a model host. It is an open marketplace and router
for LLM inference: third-party sellers list spare capacity (their own provider
accounts and keys) at a discount to list price, and a router sends each
request to the cheapest healthy seller for the requested model. The operator
per the Terms is Surplus Intelligence LLC, Sheridan, Wyoming; the site footer
says "Surplus Intelligence Corporation".

Sources: https://www.surplusintelligence.ai/ ,
https://www.surplusintelligence.ai/llms.txt ,
https://www.surplusintelligence.ai/terms-of-service

Documentation is extensive: full docs at
https://www.surplusintelligence.ai/docs , an agent index at
https://www.surplusintelligence.ai/llms.txt , and one 11,491-line agent guide
with every endpoint, error table and limit at
https://www.surplusintelligence.ai/llms-full.txt (each docs page also has a
`.md` form). The website path `/models` is a 404; the catalog is the API route
below.

## 2. API

| Item | Fact | Source |
|---|---|---|
| Host | `https://api.surplusintelligence.ai` | https://www.surplusintelligence.ai/llms-full.txt ("Base URL") |
| OpenAI-compatible | `POST /v1/chat/completions` (primary), `/v1/completions`, `/v1/responses`, `/v1/embeddings`, plus image, video, music and audio | https://www.surplusintelligence.ai/llms-full.txt ("B4 Call inference"), https://www.surplusintelligence.ai/docs |
| Anthropic-compatible "skin" | Base `https://api.surplusintelligence.ai/anthropic`: `POST /v1/messages` (non-stream and Anthropic SSE), `POST /v1/messages/count_tokens`, `GET /v1/models` | https://www.surplusintelligence.ai/llms-full.txt (Anthropic skin) |
| Public reads, no auth | `GET /v1/models`, `GET /v1/prices`, `GET /v1/providers`, `GET /api/markets`, `GET /api/markets/{model}`, `GET /api/providers` | same |
| Buyer key | `inf_` + 32 hex, sent as `Authorization: Bearer inf_...`; on `/anthropic` also accepted in `x-api-key` | https://www.surplusintelligence.ai/llms-full.txt (B1, Anthropic skin, whitelabel) |
| Other keys | `inf_admin_...` management keys provision and read only (no inference, no money movement); `si_seller_...` seller keys | same |
| Minting keys | Dashboard, or headless by wallet signature (SIWE). Payment per request without an account by x402 (USDC on Base) | same |
| Streaming | SSE on chat completions, and Anthropic-format SSE on its Anthropic-compatible messages route. Docs: "Streaming, tools and the usual parameters work" (documented, not exercised) | https://www.surplusintelligence.ai/llms-full.txt |
| Tools | Tools in any shape are normalized to one function-tool format (documented, not exercised) | https://www.surplusintelligence.ai/docs/reference/tool-format-normalization |
| Cost of a streamed call | Send `stream_options: {include_usage: true}`. The cost header `x-si-buyer-cost-micro` is absent on streams; `GET /v1/requests/{id}` is the authoritative per-request record | https://www.surplusintelligence.ai/llms-full.txt |
| Capabilities | Each catalog entry lists `supported_features` and `supported_parameters` | https://api.surplusintelligence.ai/v1/models |

## 3. The four models

Live catalog of 549 models, fetched 2026-12-06 from
https://api.surplusintelligence.ai/v1/models . Reference (list) prices per
million tokens are Surplus's own, per
https://www.surplusintelligence.ai/docs/marketplace/pricing .

| Size | Id | Context | Max output | Input / output per 1M | Cache read / write per 1M |
|---|---|---|---|---|---|
| tiny | `deepseek-v4.1-flash` | 1,048,576 | 384,000 | $0.2117 / $0.876 | $0.0063 / none listed |
| small | `claude-haiku-5.5` | 1,000,000 | 128,000 | $0.10 / $0.50 | $0.01 / $0.125 |
| medium | `claude-sonnet-5.5` | 1,000,000 | 128,000 | $2 / $10 | $0.10 / $2.50 |
| large | `claude-opus-5.5` | 1,000,000 | 128,000 | $4 / $20 | $0.20 / $5 |

- There is no id `deepseek-v4.1` and no V4.1 Pro. The DeepSeek V4.1 entries are `deepseek-v4.1-flash`, a dated `deepseek-v4.1-flash-1017`, and uncensored or abliterated variants that must not be used.
- All four list streaming, tools, vision, reasoning and `json_mode`; the three Claude ids also list `web_search`.
- The marketplace id uses a dot. Anthropic's own upstream ids per `/v1/prices` are hyphenated (`claude-haiku-5-5`, `claude-opus-5-5`).
- The buyer pays the reference price times the seller's `cost_multiplier`. The docs say what the buyer pays is exactly what the seller earns: no platform fee on prepaid-credit text calls; x402 adds a flat fee.
- UNVERIFIED: these names and list prices were not checked against Anthropic's or DeepSeek's own pricing pages. The reference prices are sourced by Surplus from OpenRouter, per the order book.

### Live discounts, one snapshot

From `https://api.surplusintelligence.ai/api/markets/{model}` on 2026-12-06.
These move constantly; none belongs on a pricing page.

| Model | Best offer overall | Best offer from a trusted provider |
|---|---|---|
| `deepseek-v4.1-flash` | 98.5% off (Baidu Qianfan, untrusted) | 77% off (dashscope-cn, about $0.049 / $0.20); about 45% off on trusted hosts outside China |
| `claude-haiku-5.5` | 80% off (InferHub, untrusted) | 45% off (Venice); 41% off from Anthropic-direct sellers (about $0.059 / $0.295) |
| `claude-sonnet-5.5` | 73% off (InferHub, untrusted) | 34% off (Venice, $1.32 / $6.60); no Anthropic-direct seller was live for Sonnet 5.5 at that moment |
| `claude-opus-5.5` | 84% off (InferHub, untrusted) | 74% off (one Bedrock offer); 45% Venice; 35% Anthropic-direct ($2.60 / $13) |

The homepage claims a mean realized discount of 82.2% over 7 days. That figure
is dominated by untrusted and open-weight supply.

## 4. Trust, authenticity and privacy

- **Trusted by default.** New accounts route to trusted providers only. Untrusted providers (InferHub, Baidu Qianfan and others flagged `trusted: false` in https://api.surplusintelligence.ai/api/providers ) serve only if the buyer opts in with `allow_untrusted`, per account or per key. Source: https://www.surplusintelligence.ai/docs/marketplace/security-privacy
- **Discount floor.** A minimum discount can be required by URL prefix `/min{N}/v1/...`, header `X-Min-Discount`, or key scope. Unmet, the request fails with `404 minimum_discount_not_met` instead of paying more. Providers can be pinned or blocked per request or per key. Source: https://www.surplusintelligence.ai/docs/marketplace/routing-controls
- **Regions.** Region routing (US, EU, China, in or out) exists. Source: https://www.surplusintelligence.ai/docs/marketplace/region-routing
- **Model authenticity is not guaranteed.** The docs state there is no cryptographic proof that a seller served the claimed model and no automatic detection of a seller proxying to a cheaper hidden model. The Terms say Surplus cannot guarantee that a request is served by the exact model, version or configuration a seller lists, and exclude liability for it. Sources: https://www.surplusintelligence.ai/docs/marketplace/provider-verification , https://www.surplusintelligence.ai/docs/marketplace/security-privacy , https://www.surplusintelligence.ai/terms-of-service
- **What Surplus keeps.** By default usage and settlement metadata only, not prompt or response bodies for synchronous text inference. Opt-in workspace body capture (owner or admin; `PUT /v1/requests/settings {body_capture_enabled: true}`) stores bodies encrypted for 30 days, up to 256,000 characters each. A request sent with an `Idempotency-Key` has its response kept encrypted for 24 to 48 hours for replay. The privacy policy says chat bodies are not used for training; request metadata is kept as long as billing and audit need. Named subprocessors include AWS, Stripe, Cloudflare (edge, short-lived encrypted request copies for failover), Upstash (one-way hashes of prompt starts), Mixpanel and Privy. Sources: https://www.surplusintelligence.ai/docs/marketplace/security-privacy , https://www.surplusintelligence.ai/privacy-policy , https://www.surplusintelligence.ai/terms-of-service (both last updated 2026-11-22)
- **What sellers see.** The request body goes to the seller's provider account or a seller-run endpoint. Surplus states it cannot guarantee that a seller does not log prompts and responses; its Acceptable Use Policy forbids sellers from logging. Mitigations are privacy levels (`min_privacy`: `none`, `seller_private` "Protected", `zero_retention`, and `confidential`, the last not offered yet), settable per account, key or request, and ZDR routing (`/zdr` path prefix, `X-SI-Require: data.zdr`, or key `provider_trust: zdr`). When fetched, https://api.surplusintelligence.ai/api/providers returned `zdr_routing_available: false`, and the docs say not to rely on ZDR while it is false. ZDR labels are a reading of provider terms, not an audit. Sources: https://www.surplusintelligence.ai/docs/marketplace/privacy-levels , https://www.surplusintelligence.ai/docs/marketplace/zero-data-retention

## 5. Limits

Per minute, per credential, compile-time constants with no per-account
override. Source: https://www.surplusintelligence.ai/llms-full.txt ("Rate
limits").

| Bucket | Limit |
|---|---|
| `/v1/chat/completions` + `/v1/completions` (shared) | 1,200 a minute |
| "Read" fallback bucket, which includes `/anthropic/*` and `/v1/responses` (shared) | 1,200 a minute |
| Buyer reads | 600 a minute |
| Analytics | 300 a minute |
| `/api/markets*` | 180 a minute per IP |
| Keys per workspace | 200 |

Every response carries `X-RateLimit-Limit`, `-Remaining` and `-Reset`; a
`429 rate_limit_exceeded` carries `Retry-After`. No token-per-minute limit is
documented; real throughput also depends on seller supply and health.

## 6. Reselling, funding and terms

- **Whitelabel.** The guide gives two patterns. A: mint one scoped buyer key per end customer through `/v1/keys` with an `inf_admin` key (per-key model allow-list, budget, minimum discount, `trusted_only`, privacy level; all spending from one prepaid organization balance; every write needs an `Idempotency-Key`). B: your own gateway in front, with a small pool of keys under one organization. The guide's description says these need an agreement with Surplus first. Source: https://www.surplusintelligence.ai/docs/getting-started/whitelabel
- **Resale terms.** Section 8 of the Terms allows resale only if customers accept terms at least as strict, the product is not presented as provided by or affiliated with a model provider, and the reseller does not build a directly competing routing service. Source: https://www.surplusintelligence.ai/terms-of-service
- **Organizations** have workspaces, roles, spend limits, request logs and analytics. Source: https://www.surplusintelligence.ai/docs/organizations/api-keys
- **Funding is prepaid only.** Card credit through Stripe (spendable, not withdrawable; refundable only within 24 hours at their discretion), deposited USDC on Base (withdrawable), auto top-up, or x402 per request. Source: https://www.surplusintelligence.ai/llms-full.txt
- **No SLA** or uptime commitment. Models and providers may be removed without notice. Liability is capped at the greater of 12 months of payments or $100. Source: https://www.surplusintelligence.ai/terms-of-service

## 7. Calling it from Cloudflare Workers

Nothing in the docs is specific to Workers and no SDK is required: it is plain
HTTPS, a Bearer key and SSE, so `fetch()` from a Worker or Durable Object
fits. That fit is inferred, not documented. Behaviors that matter there, all
from https://www.surplusintelligence.ai/llms-full.txt :

1. A long non-streaming request commits HTTP 200 early with leading whitespace and puts the real outcome and routing information in the body (a `surplus` object). Failures must be read from the body, not the status. See https://www.surplusintelligence.ai/docs/reference/long-running-responses
2. The `/anthropic` surface returns errors without a machine `code` field and maps a payment failure to 400. Use `/v1/*` where payment codes are needed.
3. `Idempotency-Key` makes a repeated call free and not re-run for 24 hours, which suits Worker retries, at the cost of a response copy stored 24 to 48 hours.
4. CORS headers exist on `/v1/*` inference routes. The key still stays server-side.
5. `X-SI-Support-Hint: off` strips Surplus support text from error messages that are passed on to end users.
6. `X-SI-Adapted-Params` names the parameters the router changed or dropped for a seller.

## Unverified

Every item below is UNVERIFIED as of 2026-12-06.

- No authenticated inference call was made (no account was created). Streaming, tool use, vision and the Anthropic-compatible surface are confirmed only as documented and as flagged in the catalog, not as working end to end for these four models.
- Whether the models served under `claude-haiku-5.5`, `claude-sonnet-5.5`, `claude-opus-5.5` and `deepseek-v4.1-flash` are the genuine models: the provider itself says it cannot guarantee this. The model names and list prices were not checked against Anthropic's or DeepSeek's own pricing pages; the reference prices are Surplus's (sourced by it from OpenRouter per the order book).
- Whether "Deepseek v4.1" in the goal means V4.1 Flash. The catalog has no bare `deepseek-v4.1` and no V4.1 Pro id.
- The discount and offer figures are one snapshot from 2026-12-06 and change continuously. The homepage figures (549 models, 19,371 offers, 82.2% mean realized discount, $100M+ liquidity) are the site's own claims.
- The exact terms of the whitelabel agreement the docs index mentions, and whether a Data Processing Agreement is available: the Terms summary referenced a DPA for commercial users while the privacy policy summary did not mention one. Both documents were read through an automated summarizer, not line by line.
- Whether reselling Anthropic or DeepSeek capacity through sellers' accounts complies with those providers' own terms. Surplus puts that responsibility on sellers and buyers.
- Nothing specific to Cloudflare Workers is documented: no stated connection or idle timeouts, no Workers example, no AI Gateway integration. The threshold at which a long request gets the early 200 was not found as a number.
- No token-per-minute or concurrency limits are documented, only request-per-minute buckets. Throughput under a build swarm is untested.
- The entity name mismatch (LLC in the Terms, "Corporation" in the footer) and the company's track record, funding and uptime history were not investigated. Web search returned no independent coverage of the provider.

## Sources

All read 2026-12-06.

- https://www.surplusintelligence.ai/
- https://www.surplusintelligence.ai/docs
- https://www.surplusintelligence.ai/llms.txt
- https://www.surplusintelligence.ai/llms-full.txt
- https://www.surplusintelligence.ai/terms-of-service
- https://www.surplusintelligence.ai/privacy-policy
- https://www.surplusintelligence.ai/docs/marketplace/pricing
- https://www.surplusintelligence.ai/docs/marketplace/security-privacy
- https://www.surplusintelligence.ai/docs/marketplace/routing-controls
- https://www.surplusintelligence.ai/docs/marketplace/region-routing
- https://www.surplusintelligence.ai/docs/marketplace/provider-verification
- https://www.surplusintelligence.ai/docs/marketplace/privacy-levels
- https://www.surplusintelligence.ai/docs/marketplace/zero-data-retention
- https://www.surplusintelligence.ai/docs/getting-started/whitelabel
- https://www.surplusintelligence.ai/docs/organizations/api-keys
- https://www.surplusintelligence.ai/docs/reference/tool-format-normalization
- https://www.surplusintelligence.ai/docs/reference/long-running-responses
- https://api.surplusintelligence.ai/v1/models
- https://api.surplusintelligence.ai/v1/prices
- https://api.surplusintelligence.ai/api/markets/{model}
- https://api.surplusintelligence.ai/api/providers
