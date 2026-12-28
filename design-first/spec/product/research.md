# slop.tech research plan

What has to be known before slop.tech can be specified, priced and built, and
what we assume until the answer is in. Findings land in
[`research/`](./research/), one file per track, each opening with its
decisions. The product they feed is the [PRD](./prd.md).

Tracks 1 to 3, 6 to 8 were first verified on 2026-12-02, when the product was
VibeCloud. On 2026-12-06 it was renamed slop.tech and refocused, tracks 4 and
5 were replaced, and tracks 1, 6 and 8 gained a dated section. A number no
official page confirmed is marked UNVERIFIED in its track file and never
reaches the pricing page.

## The product in one paragraph

slop.tech is where a person who can use Claude artifacts, most often a UX or
UI designer, designs a complete app by chatting and gets it built and hosted.
The chat changes the design and the user stories together; a comment on a
design element is added to the chat and sent; editing a story updates the
design, and deleting something in the prototype that a story covers updates
the story; caching and undo and redo keep that painless. Rules, states and
models stay hidden unless advanced mode is on. The user then builds the real
application, watching the swarm's progress, sees a preview, and publishes to a
subdomain or a domain bought in the app. Hosting, containers and builds are
all inside the app. Public plans are Free, Pro at $25 a month and Business
at $100 a month. Stripe handles paid plans. Free uses Normal and paid
plans also offer High through surplusintelligence.ai. Prototypes and
previews are shared like Claude
artifacts: anyone added can view; editing needs a subscription.

## What changed on 2026-12-06

| Removed | Replaced by |
|---|---|
| Bring your own coding agent: a user's Claude, Codex, Antigravity, Grok Build or Muse subscription driving the platform, a remote MCP server, an agent skill and a CLI | Chat in the product, on models slop.tech serves ([model-gateway](./research/model-gateway.md)) |
| A prepaid dollar wallet, pass-through infrastructure prices and a printed markup | Four flat plans counted in calls ([identity-billing-security](./research/identity-billing-security.md), section 7) |
| The PRD and its specs as the user's working surface | The design and its stories; specs behind advanced mode ([design-tools](./research/design-tools.md)) |

The research for the removed direction (Anthropic's and other vendors'
subscription terms, account rotation, elizaOS/pool, per-harness control
surfaces) was deleted from tracks 4 and 5 and remains in git history at commit
`16cde8a`, as `research/claude-and-pool.md` and
`research/agents-other-vendors.md`. In the tracks that were kept, a decision
that assumed that direction is marked historical where it stands.

## Tracks

| # | Track | Questions it answers | File |
|---|---|---|---|
| 1 | Cloudflare platform | Price, limits and fit of Workers, Static Assets, Workers for Platforms, Durable Objects, D1, KV, R2, Queues, Workflows, Containers, Sandbox SDK, Artifacts, Browser Rendering, Secrets Store. What Cloudflare cannot do. Since 2026-12-06: custom hostnames with a Worker as origin, Workers Custom Domains, the Registrar API, and calling Stripe from a Worker. | [cloudflare](./research/cloudflare.md) |
| 2 | Railway and the data layer | Railway rates, API, reseller terms, per-project cost attribution. When an app gets Postgres instead of SQLite Durable Objects, and where. | [railway-data](./research/railway-data.md) |
| 3 | Containers and cache | boat.dev versus Cloudflare Containers, E2B, Daytona, Modal, Fly and others. Warm-pool sizing, idle timeouts, garbage collection. The R2 cache key scheme and its isolation rules. | [containers-cache](./research/containers-cache.md) |
| 4 | Model gateway | What surplusintelligence.ai is, its API, historical model ids and price samples, trusted discounts, trust and privacy, limits, resale terms, and calling it from a Worker. | [model-gateway](./research/model-gateway.md) |
| 5 | Design tools | How Claude Design and Claude artifacts handle element comments, undo, versions and sharing. Figma's file browser, menus, sharing and the seat complaints to avoid. A review of the open-source open-design. | [design-tools](./research/design-tools.md) |
| 6 | Competitors | Lovable, Bolt, v0 and others: first run, publish and preview, domains, element editing and comments, sharing, pricing, and what users call extractive. | [competitors](./research/competitors.md) |
| 7 | Builds, CI and repositories | Repo hosting behind the curtain. CI compute. Native builds, signing and store delivery. Browser use and computer use. | [builds-ci-repos](./research/builds-ci-repos.md) |
| 8 | Identity, billing, security | Login, organizations and roles. Stripe plans, the Customer Portal, entitlements, proration and webhooks. Registrars for selling a domain. Secrets, audit, compliance, legal documents. | [identity-billing-security](./research/identity-billing-security.md) |

Tracks 2, 3 and 7 were not re-read on 2026-12-06. They still speak of
VibeCloud and of a user's own agent subscription in places; their provider
facts stand, and those passages are historical.

## Services to price

| Layer | Candidates | Track |
|---|---|---|
| Model calls | Surplus Normal and High from the [current size table](../models/sizes.md) | 4 |
| Edge compute and static hosting | Cloudflare Workers, Static Assets, Workers for Platforms | 1 |
| App state | SQLite Durable Objects, D1, KV, Hyperdrive | 1 |
| Object storage and cache | R2 | 1, 3 |
| Async work | Queues, Workflows, Cron Triggers | 1 |
| Relational database | Railway Postgres, Neon, PlanetScale | 2 |
| Build and swarm containers | boat.dev, Cloudflare Containers and Sandbox SDK, E2B, Daytona, Modal, Fly | 3 |
| Repositories | Cloudflare Artifacts, GitHub App, Forgejo | 7 |
| Identity | Better Auth, WorkOS, Clerk | 8 |
| Payments | Stripe Checkout, Billing, Customer Portal, Entitlements | 8 |
| Custom domains | Cloudflare for SaaS custom hostnames, Workers Custom Domains | 1 |
| Domain registration | Name.com, Cloudflare Registrar, Vercel, Porkbun, Dynadot | 1, 8 |

## Secrets to inventory

| Class | Examples | Lives in |
|---|---|---|
| Platform | Model gateway key, Cloudflare API tokens, registrar key, container provider token, Stripe keys and webhook secret, OAuth client secrets, session signing keys | Worker secrets, each bound to the one Worker that needs it (Secrets Store is a beta capped at 100 secrets per account; see [cloudflare](./research/cloudflare.md) and [identity-billing-security](./research/identity-billing-security.md)) |
| Tenant | A built app's environment variables and custom-domain records | Envelope-encrypted per team; decrypted only inside the run that needs it |

slop.tech holds no user's model-vendor login: the "Personal" class of the
earlier plan went with the bring-your-own-agent direction.

## Costs to compute

1. **A call** at each model size: tokens in and out for a typical design
   message and a typical build step, at the trusted-provider price, which
   moves. Record actual buyer costs for each tier.
2. **A plan's margin** at each current price with actual calls and builds.
   Measure the cost of the Free allowance separately.
3. **A build**: model calls plus container seconds, cache reads and CI minutes
   for a typical app.
4. **A running app** a month, small and busy, which the plan absorbs.
5. **A domain**: registry price, yearly renewal, and the card fee on it.

## What the research settled

| Question | Answer | Track |
|---|---|---|
| Which model ids? | The [current size table](../models/sizes.md) maps Normal to `gpt-6.2-sol` and High to `gpt-6.3-astra`. | 4 |
| How is the provider called? | One gateway in the Worker, separate keys for chat and builds, `/v1/chat/completions`, always streamed, trusted providers only, cost reconciled per request. Traces are kept in our own storage. | 4 |
| What may we promise about privacy? | Not zero retention: ZDR routing was unavailable when checked, and the provider cannot guarantee a seller serves the claimed model or does not log. | 4 |
| How does a comment reach the chat? | Click an element, type; the comment is a chip in the composer and goes with the next send. Never sent on a mode switch, never lost. | 5, 6 |
| How is an element identified? | A stable id the generator writes on each meaningful element, resolved by a postMessage bridge in a sandboxed iframe (open-design). | 5 |
| How does sharing work? | Like Claude artifacts: private first, one Share button, viewer, commenter and editor. Viewing and commenting are free and use nobody's calls. | 5 |
| What does navigation look like? | Figma's project grid with rename, duplicate, move and trash, without its sidebar; one top-right menu for team, billing and settings. | 5 |
| What do competitors leave open? | A designed build-progress view, user stories linked to design elements, version history that covers both, and a unit of cost a person can predict. | 5, 6 |
| What reads as extractive? | Unpredictable units, paying for the tool's own errors, daily caps, forfeited allowance, seats billed by someone else's click, badges, paywalled sharing. | 5, 6 |
| Where do apps run? | Workers for Platforms, one Worker per app and environment, SQLite Durable Objects for data. | 1 |
| Which containers build? | boat.dev first; Cloudflare Containers for small jobs. | 3 |
| How does a custom domain attach? | Cloudflare for SaaS custom hostname, a Worker as origin, one CNAME for the user to add. No bring-your-own apex at launch. | 1 |
| Who registers a bought domain? | Name.com's CORE API until Cloudflare's reseller product ships; payment first, by Stripe Checkout, then register. | 8 |
| How are plans billed? | Three Stripe Products, hosted Checkout, the Customer Portal after; free has no Stripe object. Upgrades charge now, downgrades wait for period end. One subscription per team, no seats. | 8 |
| Login? | Better Auth on Workers. | 8 |

## Still to confirm before launch

- Confirm both current models stream the requested tool call from a Worker
  with live credentials. Record the selected tier, returned model and usage.
  The routine `pnpm cli gateway probe` checks both catalog entries and
  exercises Normal only. With a funded key, `pnpm cli gateway probe both`
  can send two billable calls from Node. The separate Worker check and
  one-story build in the [release criteria](./prd.md#release-order) remain open.
- The whitelabel agreement surplusintelligence.ai's docs say is required, a
  Data Processing Agreement and a plan for outages. The PRD excludes
  cross-tier fallback at launch.
- Name.com's reseller terms, wholesale prices and funding model; whether
  Cloudflare's registrar-as-a-service has launched.
- Whether `nodejs_compat` is needed for the current `stripe-node` on Workers,
  and the Customer Portal's proration and downgrade settings.
- Tax on subscriptions and on domain resale.
- Written confirmation from boat.dev, Railway and Cloudflare that this use of
  their platforms is within their terms.
- How to restore a SQLite Durable Object into a copy first. Its point-in-time
  recovery reaches any point in the last 30 days (cited in
  [cloudflare](./research/cloudflare.md)) but restores the object in place.
- Every figure marked UNVERIFIED in a track file, before it reaches the
  pricing page.

## Method

- Agents read official pricing, docs and terms pages and cite each figure with
  the date read. Each track lists what it could not confirm as UNVERIFIED.
- Pages were read through a summarizing fetcher. Re-read any clause or price
  at its source before relying on it legally or printing it.
- Competitor and reference products were read from their documentation, not
  used. A claim that rests on a review, a forum post or a search summary says
  so.
- The findings are folded into the PRD and into the specs' constants.
