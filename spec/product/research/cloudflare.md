# Cloudflare platform research for slop.tech

Researched 2026-12-02 as VibeCloud. The product was renamed slop.tech and
refocused on 2026-12-06; the hosting, storage and container findings are
unchanged by that. Domains, the Registrar API and payments on Workers were
re-read on 2026-12-06 and are in
[section 8](#8-domains-and-payments-on-workers-2026-12-06), which is current
where it differs from earlier sections. Where this file says VibeCloud, read
slop.tech.

## Decisions

1. Host every customer app as a user Worker in one Workers for Platforms dispatch namespace (`production`, plus `staging`); the 500-Workers-per-account cap rules out plain Workers, and Pages caps at 100 projects.
2. Give each tenant app its own SQLite Durable Object namespace (vibestack default) or its own D1 database; never share a database across tenants. DO storage is $0.20/GB-month against D1's $0.75.
3. Bill tenants at Cloudflare's marginal list price plus markup, ignoring included allowances: allowances are per account and vanish at platform scale. Fixed platform cost is about $30/month ($5 Workers Paid + $25 Workers for Platforms).
4. Use R2 for the Turborepo remote cache, pnpm store tarballs and build outputs: $0.015/GB-month, $4.50/M writes, $0.36/M reads, free egress, free deletes, prefix lifecycle expiry.
5. Run agent swarms and CI in Cloudflare Containers through the Sandbox SDK (GA 2026-04-13), with the `durable_object` scheduling policy and snapshots (both public beta). Roughly $0.07 to $0.13 per hour for 1 vCPU / 6 GiB.
6. Use Cloudflare Artifacts (open beta, Workers Paid) as the Git store agents push to; build PRD, review and merge UI ourselves. Keep a GitHub mirror/export path until Artifacts is GA.
7. Run CI as Workflows + Sandbox using `@cloudflare/ci`, triggered by Artifacts push events. Workers Builds (6 concurrent builds per account, 20-minute timeout) is too small to be the tenant CI.
8. Postgres, Redis-protocol caches, macOS/iOS builds, GPU jobs, KVM-dependent Android emulators and long-lived processes with persistent disks go to Railway or elsewhere. Cloudflare has no first-party Postgres; PlanetScale is resold on the Cloudflare invoice.
9. Custom domains via Cloudflare for SaaS custom hostnames (100 free, then $0.10 each per month) with a `*/*` route to the dispatch Worker. Refined 2026-12-06 (section 8): an originless fallback origin, a CNAME target such as `customers.slop.tech`, no bring-your-own apex at launch, and Workers Custom Domains for a domain bought through slop.tech.
10. Meter per tenant ourselves (Analytics Engine events from the dispatch Worker plus GraphQL `workersInvocationsAdaptive`); Cloudflare enforces only per-invocation CPU and subrequest limits, not monthly budgets.

## How to read this document

- Date verified for every row: **2026-12-02**. All figures were read from the official page named in the source column unless marked otherwise.
- Pages were read through a fetch tool that summarises page content with a small model. Numbers were cross-checked between the product page, the consolidated Workers pricing page and `cloudflare.com/rates` where possible. Conflicts are flagged with **CONFLICT**.
- **UNVERIFIED** means no official page confirming the number or claim was read in this session.
- Free-plan figures are listed for reference. VibeCloud runs on Workers Paid.

## 1. Pricing table

### 1.1 Compute, routing and builds

| Product | Unit | Free / included | Price | Hard limits | Source | Verified |
|---|---|---|---|---|---|---|
| Workers Paid plan | account/month | n/a | $5.00 minimum | covers included usage of Workers, Pages Functions, KV, Hyperdrive, DO | https://developers.cloudflare.com/workers/platform/pricing/ | 2026-12-02 |
| Workers requests | million requests | Free: 100,000/day. Paid: 10M/month | $0.30 per M | none on Paid; Free returns error 1027 past the daily cap | same | 2026-12-02 |
| Workers CPU time | million CPU ms | Free: 10 ms per invocation. Paid: 30M CPU ms/month | $0.02 per M CPU ms | 5 min per invocation (default 30 s); 15 min for cron with interval of 1 h or more | same | 2026-12-02 |
| Workers duration, bandwidth, subrequests | - | free | $0 | wall time unlimited for HTTP; 15 min for cron, DO alarm, queue consumer; `waitUntil` 30 s | https://developers.cloudflare.com/workers/platform/limits/ | 2026-12-02 |
| Workers limits | - | - | - | memory 128 MB per isolate; bundle 64 MiB uncompressed (Free and Paid); startup 1 s; subrequests 50 (Free) / 10,000 default, configurable to 10M (Paid); 6 simultaneous outgoing connections; env vars 64 / 128, 5 KB each; **Workers per account 100 / 500**; cron triggers 5 / 1,000; routes per zone 1,000; custom domains per zone 100; log data 256 KB per request; request body 100 MB (Free/Pro zone), 200 MB (Business), 5 GB (Enterprise) | https://developers.cloudflare.com/workers/platform/limits/ | 2026-12-02 |
| Static Assets | request | unlimited | $0 | files per Worker version 20,000 (Free) / 100,000 (Paid); 25 MiB per file; `_redirects` 2,100 rules; `_headers` 100 rules | pricing + limits pages above | 2026-12-02 |
| Pages | - | static requests free; Functions billed as Workers | - | 100 projects per account ("not routinely increased"); builds/month 500 / 5,000 / 20,000; concurrent builds 1 / 5 / 20; 20 min build timeout; Cloudflare points platforms to Workers for Platforms or Workers Static Assets | https://developers.cloudflare.com/pages/platform/limits/ | 2026-12-02 |
| Workers Builds | build minute | Free: 3,000 min/month. Paid: 6,000 min/month | $0.005 per minute | concurrent builds 1 (Free) / 6 (Paid); 20 min timeout; build machine 2 vCPU (Free) / 4 vCPU (Paid), 8 GB RAM, 20 GB disk; no larger instance listed | https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ | 2026-12-02 |
| Workers for Platforms | account/month | 20M requests, 60M CPU ms, 1,000 scripts | $25/month; then $0.30 per M requests, $0.02 per M CPU ms, $0.02 per additional script | scripts unlimited; DO namespaces unlimited; CPU max 30 s per invocation (15 min cron/queue); 8 tags per script; `caches.default` disabled in user Workers; no gradual deployments for user Workers; one request billed across dispatch -> user -> outbound, CPU summed across all three | https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/reference/pricing/ and .../reference/limits/ | 2026-12-02 |
| Workers for Platforms custom limits | per invocation | included | $0 | only `cpuMs` and `subRequests`, set in `env.dispatcher.get(name, {}, { limits })`; exceeding throws | https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/configuration/custom-limits/ | 2026-12-02 |
| Outbound Workers (WfP) | - | included | no extra request charge; CPU billed | intercepts only global `fetch()`; not bindings, service bindings, Hyperdrive, VPC; enabling it disables `connect()` in user Workers (Hyperdrive still works) | https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/configuration/outbound-workers/ | 2026-12-02 |
| Dynamic Workers | unique Worker per day | 1,000 unique per month | $0.002 per Dynamic Worker per day; requests and CPU at Workers Standard rates | Workers Paid only; billing began 2026-05-26 | https://developers.cloudflare.com/dynamic-workers/pricing/ | 2026-12-02 |
| Cloudflare for SaaS custom hostnames | hostname/month | 100 | $0.10 per hostname | 50,000 max on Free/Pro/Business; wildcard custom hostnames, custom certs, apex proxying/BYOIP are Enterprise only | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/ | 2026-12-02 |
| Service bindings | - | - | no extra request fee; CPU of both Workers billed | - | https://developers.cloudflare.com/workers/platform/pricing/ | 2026-12-02 |

Whether the $25 Workers for Platforms plan includes or stacks on the $5 Workers Paid plan: **UNVERIFIED**. This document assumes both are paid ($30/month).

### 1.2 State and storage

| Product | Unit | Free / included | Price | Hard limits | Source | Verified |
|---|---|---|---|---|---|---|
| Durable Objects requests | million | Free: 100,000/day. Paid: 1M/month | $0.15 per M | HTTP, RPC session, alarm each 1 request; incoming WebSocket messages billed 20:1 | https://developers.cloudflare.com/durable-objects/platform/pricing/ | 2026-12-02 |
| Durable Objects duration | GB-second | Free: 13,000 GB-s/day. Paid: 400,000 GB-s/month | $12.50 per M GB-s | billed at 128 MB allocated while active; hibernatable idle objects not billed | same | 2026-12-02 |
| DO SQLite rows read | million rows | Free: 5M/day. Paid: 25B/month | $0.001 per M | billing enabled January 2026 (target 2026-01-07) | same | 2026-12-02 |
| DO SQLite rows written | million rows | Free: 100,000/day. Paid: 50M/month | $1.00 per M | each `setAlarm()` and each delete counts as a row written | same | 2026-12-02 |
| DO SQLite stored data | GB-month | Free: 5 GB total. Paid: 5 GB-month | $0.20 per GB-month | **10 GB per object**; account storage unlimited on Paid; 500 classes per account on Paid (100 Free); 8 MB max row/value; 100 KB SQL statement; 100 columns; 100 bound parameters; CPU 30 s default, up to 5 min | https://developers.cloudflare.com/durable-objects/platform/limits/ | 2026-12-02 |
| DO SQLite point-in-time recovery | - | - | not priced separately on the page | SQLite-backed objects only; `getBookmarkForTime(timestamp)` returns a bookmark for any point in the last 30 days; `onNextSessionRestoreBookmark(bookmark)` restores the whole database **in place** on the object's next restart (call `ctx.abort()`), and returns a bookmark to undo it; the page offers no restore into another object; not available in local development | https://developers.cloudflare.com/durable-objects/api/sqlite-storage-api/ | 2026-12-03 |
| DO key-value backend (legacy) | - | 1M read units, 1M write units, 1 GB | $0.20 per M reads, $1.00 per M writes, $0.20 per GB-month | only for accounts that already have a KV-backed namespace | pricing page above | 2026-12-02 |
| D1 rows read | million rows | Free: 5M/day. Paid: 25B/month | $0.001 per M | - | https://developers.cloudflare.com/d1/platform/pricing/ | 2026-12-02 |
| D1 rows written | million rows | Free: 100,000/day. Paid: 50M/month | $1.00 per M | - | same | 2026-12-02 |
| D1 storage | GB-month | Free: 5 GB total. Paid: 5 GB | $0.75 per GB-month | **10 GB per database** (500 MB Free); 1 TB per account (raisable) | https://developers.cloudflare.com/d1/platform/limits/ | 2026-12-02 |
| D1 databases | database/month | Free: 10. Paid: 100,000 | $0.10 per additional database | 1,000,000 max; 1,000 queries per invocation; 30 s query; 2 MB row; Time Travel 30 days; about 5,000 bindings per script; 50 MB max result (from 2026-11-04) | same | 2026-12-02 |
| KV | million ops / GB-month | Free: 100k reads, 1k writes, 1k deletes, 1k lists per day, 1 GB. Paid: 10M reads, 1M each of writes/deletes/lists, 1 GB | reads $0.50 per M; writes, deletes, lists $5.00 per M; storage $0.50 per GB-month | 1,000 namespaces included, then $0.10 each per month | https://developers.cloudflare.com/kv/platform/pricing/ | 2026-12-02 |
| R2 Standard storage | GB-month | 10 GB-month | $0.015 | object 5 TiB; single PUT 5 GiB; key 1,024 bytes; 100,000 buckets included, then $0.10 each per month; 1 write per second to the same key; bucket management 50 ops/s; 100 custom domains per bucket | https://developers.cloudflare.com/r2/pricing/ and https://developers.cloudflare.com/r2/platform/limits/ | 2026-12-02 |
| R2 Class A ops (Put, Copy, List, multipart) | million | 1M/month | $4.50 per M | - | same | 2026-12-02 |
| R2 Class B ops (Get, Head) | million | 10M/month | $0.36 per M | - | same | 2026-12-02 |
| R2 delete, egress | - | free | $0 | DeleteObject, DeleteBucket, AbortMultipartUpload are free; failed-auth requests not charged | same | 2026-12-02 |
| R2 Infrequent Access | GB-month / million / GB | no free tier | $0.01 per GB-month; Class A $9.00 per M; Class B $0.90 per M; retrieval $0.01 per GB | 30-day minimum storage duration | same | 2026-12-02 |
| R2 lifecycle rules | - | included | transition to IA costs one Class A op per object | 1,000 rules per bucket; prefix filter; expire after N days or on a date; objects removed "typically within 24 hours"; default rule aborts multipart uploads after 7 days | https://developers.cloudflare.com/r2/buckets/object-lifecycles/ | 2026-12-02 |
| R2 presigned URLs | - | - | not priced separately on the page | 7-day max expiry; GET/HEAD/PUT/DELETE; S3 API domain only, not custom domains; not generated by the Workers binding | https://developers.cloudflare.com/r2/api/s3/presigned-urls/ | 2026-12-02 |
| Queues | million ops | Free: 10,000/day. Paid: 1M/month | $0.40 per M | one op per 64 KB written, read or deleted; retention 24 h (Free), 4 days default up to 14 (Paid); 10,000 queues included, then $0.10 each per month | https://developers.cloudflare.com/queues/platform/pricing/ | 2026-12-02 |
| Workflows | requests / CPU / steps / GB-month | Paid: 10M requests, 30M CPU ms, 500,000 steps, 1 GB-month | $0.30 per M requests; $0.02 per M CPU ms; $0.80 per 100,000 steps; $0.20 per GB-month | step and storage billing since 2026-08-10; 50,000 concurrent instances (100 Free); 10,000 steps per Workflow, configurable to 25,000; 1 GB state per instance; sleep up to 365 days; 300 creations/s per account; retention 7 days default, 30 max | https://developers.cloudflare.com/workflows/reference/pricing/ and .../limits/ | 2026-12-02 |
| Hyperdrive | queries | Free: 100,000/day. Paid: unlimited | $0 | **100 configs per account** on Paid (10 Free); about 1,500 origin connections per config (about 20 Free); 60 s query; 50 MB cached response | https://developers.cloudflare.com/hyperdrive/platform/pricing/ and .../limits/ | 2026-12-02 |
| Vectorize | million dimensions | Paid: 50M queried/month, 10M stored | $0.01 per M queried; $0.05 per 100M stored | 50,000 indexes included, then $0.10 each per month | https://developers.cloudflare.com/vectorize/platform/pricing/ | 2026-12-02 |
| Secrets Store | - | open beta | no price published (**UNVERIFIED**) | **100 secrets per account, one store per account**, 65,536 bytes per secret; works with Workers and AI Gateway only | https://developers.cloudflare.com/secrets-store/manage-secrets/ | 2026-12-02 |
| Artifacts operations | 1,000 ops | 10,000/month | $0.15 per 1,000 | Workers Paid only; push, pull/clone/fetch, create, fork, delete are 1 op each; content reads 100:1; token ops 5:1 | https://developers.cloudflare.com/artifacts/platform/pricing/ | 2026-12-02 |
| Artifacts storage | GB-month | 1 GB | $0.50 per GB-month | **1 GB per repo** (10 GB for repos created before 2026-09-29); 1 TB per account (raisable); 64 MiB per push; 50,000 objects per push; 32 MiB per file; 100,000 entries per folder; 2,000 requests per 10 s per namespace (control) and per repo (git); repos and namespaces unlimited | https://developers.cloudflare.com/artifacts/platform/limits/ | 2026-12-02 |
| Artifacts repositories (announced, not yet billed) | repo/month | 100,000 | $0.01 per additional repo | Cloudflare will notify before it starts | https://developers.cloudflare.com/artifacts/platform/pricing/ | 2026-12-02 |

### 1.3 Containers and sandboxes

| Product | Unit | Free / included | Price | Hard limits | Source | Verified |
|---|---|---|---|---|---|---|
| Containers memory | GiB-second | 25 GiB-hours/month | $0.0000025 | billed on provisioned memory, 10 ms increments, only while running | https://developers.cloudflare.com/containers/pricing/ | 2026-12-02 |
| Containers CPU | vCPU-second | 375 vCPU-minutes/month | $0.000020 | billed on **active** CPU use | same | 2026-12-02 |
| Containers disk | GB-second | 200 GB-hours/month | $0.00000007 | billed on provisioned disk | same | 2026-12-02 |
| Containers egress | GB | NA+EU 1 TB; elsewhere 500 GB | $0.025 (NA, EU); $0.05 (Oceania, Korea, Taiwan); $0.04 (elsewhere) | - | same | 2026-12-02 |
| Instance types | - | - | - | lite 1/16 vCPU, 256 MiB, 2 GB; basic 1/4, 1 GiB, 4 GB; standard-1 1/2, 4 GiB, 8 GB; standard-2 1, 6 GiB, 12 GB; standard-3 2, 8 GiB, 16 GB; standard-4 4, 12 GiB, 20 GB; custom types allowed | https://developers.cloudflare.com/containers/platform-details/limits/ | 2026-12-02 |
| Account limits | - | - | - | per instance max 4 vCPU, 12 GiB, 20 GB disk; concurrent 15,000 vCPU, 60 TiB memory, 300 TB disk; image size up to instance disk; 50 GB total image storage; all "defaults that can be increased" on request | same | 2026-12-02 |
| Snapshots | - | free during public beta | pricing "announced at general availability" | expire 30 days after creation or last restore; `durable_object` policy only; tied to the image they came from | https://developers.cloudflare.com/containers/pricing/ and https://developers.cloudflare.com/sandbox/concepts/lifetime/ | 2026-12-02 |
| Sandbox SDK | - | - | Containers rates + Workers + DO + logs | Workers Paid only | https://developers.cloudflare.com/sandbox/platform/pricing/ | 2026-12-02 |

Derived hourly cost (computed from the rates above, not quoted by Cloudflare):

| Instance | Memory/h | Disk/h | CPU/h at 100% | Total/h at 100% CPU | Total/h at 20% CPU |
|---|---|---|---|---|---|
| basic (1/4 vCPU, 1 GiB, 4 GB) | $0.0090 | $0.0010 | $0.0180 | $0.028 | $0.014 |
| standard-2 (1 vCPU, 6 GiB, 12 GB) | $0.0540 | $0.0030 | $0.0720 | $0.129 | $0.071 |
| standard-3 (2 vCPU, 8 GiB, 16 GB) | $0.0720 | $0.0040 | $0.1440 | $0.220 | $0.105 |
| standard-4 (4 vCPU, 12 GiB, 20 GB) | $0.1080 | $0.0050 | $0.2880 | $0.401 | $0.171 |

### 1.4 Observability, AI, media, mail, security

| Product | Unit | Free / included | Price | Hard limits | Source | Verified |
|---|---|---|---|---|---|---|
| Cloudflare Observability (Workers Logs, traces, Containers logs, AI Gateway logs, R2 data access logs) | GB ingested / GB-month stored | Free: 0.5 GB/day ingestion, 7-day retention. Paid: 50 GB ingestion and 10 GB-month storage per cycle | $0.25 per GB ingested; $0.10 per GB-month stored | effective 2026-12-01 for Free/Pro/Business; 7-day retention (30/90/365 planned); ingestion measured uncompressed. **CONFLICT**: a search snippet of the same page said 12 GB-month included | https://developers.cloudflare.com/observability/pricing/ | 2026-12-02 |
| Workers Logs (pricing until 2026-11-30) | million events | Free: 200,000/day. Paid: 20M/month | $0.60 per M | 5B logs per account per day, then 1% sampling; 256 KB per log | https://developers.cloudflare.com/workers/observability/logs/workers-logs/ | 2026-12-02 |
| Workers Trace Events Logpush | million requests | 10M/month | $0.05 per M | Paid only | https://developers.cloudflare.com/workers/platform/pricing/ | 2026-12-02 |
| Analytics Engine | million data points / million queries | Free: 100,000 points/day, 10,000 queries/day. Paid: 10M points, 1M queries per month | $0.25 per M points; $1.00 per M queries | "Currently, you will not be billed" | https://developers.cloudflare.com/analytics/analytics-engine/pricing/ | 2026-12-02 |
| Workers AI | 1,000 neurons | 10,000 neurons/day | $0.011 per 1,000 neurons | examples per M tokens in/out: llama-3.3-70b-fast $0.293 / $2.253; gpt-oss-120b $0.35 / $0.75; kimi-k2.5 $0.60 / $3.00; bge-base embeddings $0.067 | https://developers.cloudflare.com/workers-ai/platform/pricing/ | 2026-12-02 |
| AI Gateway | - | core features free | Unified Billing: 5% fee on credits purchased; provider inference passed through at cost | legacy logs 100,000 total (Free) / 10M per gateway (Paid); gateways created on or after 2026-09-24 log to Workers Logs. **CONFLICT**: `cloudflare.com/rates` lists "200,000 logs included; $8 per 100K" | https://developers.cloudflare.com/ai-gateway/reference/pricing/ | 2026-12-02 |
| Browser Run (formerly Browser Rendering) | browser hour / concurrent browser | Free: 10 min/day, 3 browsers. Paid: 10 hours/month, 10 concurrent | $0.09 per hour; $2.00 per additional concurrent browser | - | https://developers.cloudflare.com/browser-rendering/platform/pricing/ | 2026-12-02 |
| Images | 1,000 transformations / 100,000 images | 5,000 unique transformations/month | $0.50 per 1,000 unique transformations; $5 per 100,000 stored; $1 per 100,000 delivered | Free plan errors (9422) past 5,000 | https://developers.cloudflare.com/images/pricing/ | 2026-12-02 |
| Email Service (sending) | 1,000 emails | Paid: 3,000/month; sends to verified addresses free on all plans | $0.35 per 1,000 | **public beta** (since 2026-04-16); new accounts get an unpublished, growing daily quota; 50 recipients per email; 25 MiB message; 30 domains per zone | https://developers.cloudflare.com/email-service/platform/pricing/ and .../limits/ | 2026-12-02 |
| Email Routing (inbound) | - | unlimited | $0 (Email Workers billed as Workers) | 200 rules per domain; 200 destination addresses per account | same | 2026-12-02 |
| Realtime SFU + TURN | GB egress | 1,000 GB/month | $0.05 per GB | ingress free | https://developers.cloudflare.com/realtime/sfu/pricing/ | 2026-12-02 |
| RealtimeKit | participant minute | 10,000 min A/V, 10,000 min audio-only, 100 min export | $0.002 per A/V minute; $0.0005 audio-only; export $0.010 per minute | - | https://developers.cloudflare.com/realtime/realtimekit/pricing/ | 2026-12-02 |
| Turnstile | - | free | Enterprise: contact sales | 20 widgets; 10 hostnames per widget (Enterprise: unlimited widgets, 200 hostnames, any-hostname widgets) | https://developers.cloudflare.com/turnstile/plans/ | 2026-12-02 |
| Zero Trust / Access | user/month | Free: $0, 50 users | Pay-as-you-go $7 per user per month; Contract: custom | Access has no standalone price | https://www.cloudflare.com/plans/sase-zero-trust/ | 2026-12-02 |
| PlanetScale via Cloudflare billing | - | - | PlanetScale's standard pricing, on the Cloudflare invoice; figures **UNVERIFIED** (PlanetScale pricing page not read) | billed daily from creation to deletion; support from PlanetScale | https://developers.cloudflare.com/hyperdrive/planetscale/ and https://developers.cloudflare.com/changelog/post/2026-06-18-planetscale-databases-cloudflare-billing/ | 2026-12-02 |
| Cloudflare API | requests | - | $0 | **1,200 requests per 5 minutes per user or account token** (global across dashboard, key, tokens); 200 req/s per IP; GraphQL max 320 per 5 min; 500 account tokens per account; 50 user tokens per user; exceeding blocks all calls for 5 minutes (HTTP 429) | https://developers.cloudflare.com/fundamentals/api/reference/limits/ | 2026-12-02 |

## 2. Topic notes

### 2.1 Workers for Platforms (tenant hosting)

- One dispatch namespace holds all customers' Workers. Cloudflare says: do not create a namespace per customer; use `production` and `staging`. Source: https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/how-workers-for-platforms-works/
- User Workers run in untrusted mode by default: no shared cache between user Workers, no `request.cf`, `caches.default` disabled.
- Bindings for user Workers: KV, R2, D1, Durable Objects, Queues, Workflows, Containers (as a DO), Hyperdrive, VPC, Analytics Engine. They are declared in the `metadata` part of the multipart upload API, not in a Wrangler config; `keep_bindings` preserves existing ones. Source: https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/configuration/bindings/
- Static assets for user Workers are supported through a three-step API (upload session with manifest -> upload buckets with a session JWT -> PUT script with `assets.jwt`), or `wrangler deploy --dispatch-namespace`. Both JWTs expire after one hour. Source: https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/configuration/static-assets/
- Routing: Cloudflare for SaaS custom hostnames + fallback origin + a `*/*` route on the platform zone to the dispatch Worker; hostname -> script name lookup in KV or custom-hostname metadata. Source: https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/configuration/hostname-routing/
- Per-tenant metrics: GraphQL `workersInvocationsAdaptive` filtered by `scriptName` or `dispatchNamespaceName` gives request and error sums and CPU quantiles (P50, P99), not a CPU total. Source: https://developers.cloudflare.com/cloudflare-for-platforms/workers-for-platforms/configuration/observability/
- Cloudflare's own reference architecture for an "AI vibe coding platform" is: AI Gateway for model calls, Sandboxes (Containers or Dynamic Workers) for dev and preview, Workers for Platforms for deployment, one Worker and one set of bindings per app, outbound Workers for egress control. Source: https://developers.cloudflare.com/reference-architecture/diagrams/ai/ai-vibe-coding-platform/
- Whether Alchemy v2 can target a dispatch namespace and attach DO migrations there: **UNVERIFIED**. If not, VibeCloud's deployer must call the upload API directly.

### 2.2 Containers and the Sandbox SDK

- Status: Containers and Sandbox SDK went GA on 2026-04-13 (changelog). Workers Paid only. Source: https://developers.cloudflare.com/changelog/product/containers/
- Isolation: each instance is a microVM with its own kernel and network. Images must be `linux/amd64`. The hypervisor is not named in the docs (third-party reports say Firecracker; **UNVERIFIED**). Source: https://developers.cloudflare.com/containers/platform-details/architecture/
- Cold start: "often in the 1-3 second range", depending on image size and entrypoint. Source: https://developers.cloudflare.com/containers/faq/
- Sleep and wake: an instance stops when its Durable Object goes inactive and the inactivity timeout (max 6 hours via `setInactivityTimeout()`) ends. **Work running inside the container does not keep it alive**; only DO activity (requests, alarms, open WebSockets) does. An alarm must ping more often than the timeout during long builds or agent runs. After a stop the next start is a new instance with a fresh disk. No maximum runtime, and no guaranteed minimum: host restarts can stop an instance at any time. Source: https://developers.cloudflare.com/sandbox/concepts/lifetime/
- Persistence options: (a) snapshots of the root filesystem (public beta since 2026-09-30, 30-day expiry, free in beta, price to come); (b) directory backups to R2 (`createBackup` / `restoreBackup`, since 2026-02-23); (c) R2 bucket mounted over FUSE (not SSD-like; renames, locks and permissions differ). No persistent block volume. Sources: https://developers.cloudflare.com/sandbox/files/ and the Containers FAQ.
- Scheduling policies: `default` is **deprecated**; `durable_object` is **public beta** (2026-09-30). `durable_object` lets DO code choose image and instance size per start, supports snapshots, does not support `max_instances`, takes up to 100 named images, and requires images built from a Dockerfile or pinned in `registry.cloudflare.com`. Changing policy requires a new application. Source: https://developers.cloudflare.com/containers/configuration/scheduling-policy/
- Docker-in-Docker: supported since 2026-02-17 using `docker:dind`, daemon as root, `--network=host` for inner containers, no iptables isolation, images lost on sleep, does not work under `wrangler dev`. Source: https://developers.cloudflare.com/sandbox/guides/docker-in-docker/
- KVM, `/dev/kvm`, nested virtualisation: **not mentioned on any Containers or Sandbox page read. UNVERIFIED; assume unavailable.** Android emulators with hardware acceleration should not be planned on Cloudflare until tested with `ls /dev/kvm` in a deployed instance.
- GPU: no GPU instance type is listed. arm64: not supported (amd64 only).
- Egress control: containers default to `enableInternet: false`; outbound Workers for Containers (2026-04-13) add allow/deny lists, credential injection and TLS interception, so secrets stay in the Worker. Source: https://developers.cloudflare.com/sandbox/concepts/security/
- Inbound: HTTP through Worker -> DO -> container. Raw TCP and bidirectional gRPC via Spectrum are public beta (2026-11-19). UDP not mentioned.
- Previews: a Worker routes `/previews/<name>/` to the sandbox; per-preview hostnames are possible; authentication is the platform's job. Source: https://developers.cloudflare.com/sandbox/previews/
- Autoscaling: not built in; "planned for a future release". No other roadmap dates found.
- Sandbox SDK subrequests: each `exec()`/`readFile()` over the default HTTP transport is one subrequest; RPC transport uses one. The Sandbox limits page says 1,000 subrequests per request on Paid, the Workers limits page says 10,000 default. **CONFLICT**. Source: https://developers.cloudflare.com/sandbox/platform/limits/

### 2.3 Artifacts (Git-compatible storage)

- Exists. Private beta 2026-04-16; open beta 2026-10-01; Workers Paid only. Source: https://developers.cloudflare.com/changelog/product/artifacts/
- Interfaces: Workers binding, REST API, standard Git protocol (works with Git clients and isomorphic-git). Repo-scoped tokens. Namespaces with US or EU jurisdiction (fixed at creation). Import of existing repos. Forks. `wrangler artifacts` commands. Local development since 2026-11-16.
- Event subscriptions (created, imported, forked, deleted, pushed, cloned, fetched) can trigger Workers and Workflows.
- Workers Builds can build from an Artifacts repo: push to `main` deploys, other branches create previews. Only `main` is supported as production branch. Source: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/artifacts-integration/
- CI: `@cloudflare/ci` (blog 2026-08-04) defines a pipeline as a Workflow; each command runs in its own sandbox; a `cache` option keyed on lockfiles stores a sandbox snapshot in an R2 bucket on your account; omitting `repo_name` in the event filter runs one pipeline for every repo in a namespace; deploy target can be a Workers for Platforms user Worker. Upcoming: monorepo support, gradual deployments. Sources: https://blog.cloudflare.com/ci-workflows and https://developers.cloudflare.com/changelog/post/2026-08-04-build-and-deploy-on-push/
- Billing start date: pricing page says 2026-11-19; changelog said 2026-10-14; launch blog said 2026-10-15. **CONFLICT**; treat as already billing.
- Can it replace GitHub? As storage and transport, yes for VibeCloud-sized repos (1 GB per repo, 32 MiB per file, 64 MiB per push). It has no pull requests, review UI, issues, or Actions-style runner marketplace; Cloudflare's 2026-10-01 post explicitly leaves the "coordination, review and merge layer" to builders. Git LFS is not mentioned (**UNVERIFIED**). Source: https://blog.cloudflare.com/next-git-platform-on-cloudflare/

### 2.4 Postgres and MySQL

- No first-party managed Postgres or MySQL was found. Cloudflare's relational products are D1 and SQLite Durable Objects.
- PlanetScale partnership: PlanetScale Postgres and MySQL (Vitess) databases can be created from the Cloudflare dashboard (Storage & databases > Postgres & MySQL (Hyperdrive)) or with `npx wrangler hyperdrive planetscale signature | pscale database create --cloudflare-billing @-`. Usage appears on the Cloudflare invoice at PlanetScale's standard price (changelog 2026-06-18). The signature command is experimental. No Cloudflare REST API for creating these databases is documented.
- Hyperdrive connects Workers to any Postgres/MySQL (including Railway's) at no charge on Paid, but only 100 configs per account by default, which blocks one-config-per-tenant at scale without a limit increase.

### 2.5 R2 as build cache

Turborepo remote cache:

- Any HTTP server implementing the Remote Cache API works. Endpoints (v8): `GET /artifacts/status`, `HEAD|GET|PUT /artifacts/{hash}`, `POST /artifacts` (batch query), `POST /artifacts/events`. Bearer token auth; token validation is up to the server. Sources: https://turborepo.dev/docs/core-concepts/remote-caching and https://turborepo.dev/docs/openapi
- Client config: `turbo.json` `remoteCache.apiUrl` and `teamSlug`, `TURBO_TOKEN` in the environment, or `turbo login --manual`. Optional HMAC-SHA256 artifact signing with `remoteCache.signature: true` and `TURBO_REMOTE_CACHE_SIGNATURE_KEY`. The `TURBO_API` / `TURBO_TEAM` variables and `teamId`/`slug` query parameters were not on the pages read (**UNVERIFIED**).
- Open-source Workers + R2 implementations: `AdiRishi/turborepo-remote-cache` (MIT, about 250 stars, R2/KV/S3 backends, listed in Turborepo's docs), `Turbo-R2-Archive` (uses R2 lifecycle rules for purging), `turboflare` (R2 + KV + D1 admin). `ducktors/turborepo-remote-cache` is the general Node server. Source: https://github.com/AdiRishi/turborepo-remote-cache-cloudflare

Design notes for VibeCloud:

- Key layout `cache/<ttl-class>/<tenant>/<kind>/<hash>` in one bucket (or one bucket per TTL class). Derive the tenant from the bearer token, never from a client-supplied team parameter.
- Lifecycle rules filter by prefix and cap at 1,000 per bucket, so use a few TTL-class prefixes, not one rule per tenant. Expiry counts from object age (the page implies creation time, not last access). For least-recently-used eviction, record last access in a DO/D1 table and delete explicitly; deletes are free.
- Cost per GB-month $0.015; per million writes $4.50; per million reads $0.36; egress $0. A cold `turbo run` with 200 tasks costs about 200 Class B + up to 200 Class A = $0.00097.
- Uploads through a Worker are capped by the zone's request-body limit (100 MB on Free/Pro zones). pnpm store tarballs and `node_modules` snapshots above that must go straight to the S3 endpoint with presigned URLs (max 7 days, S3 domain only) or multipart upload (5 GiB per part ceiling on single PUT).
- Content-addressed writes are idempotent, which sidesteps the limit of one write per second per key.
- Infrequent Access suits cold snapshots only: 30-day minimum, $0.01/GB retrieval, twice the operation prices.
- Sandbox snapshots are the cheaper path for "warm workspace with dependencies installed" but expire after 30 days and are tied to one image.

### 2.6 Multi-tenant isolation patterns

| Pattern | What Cloudflare says | Fit for VibeCloud |
|---|---|---|
| Workers for Platforms, one user Worker per app | recommended for platforms; untrusted mode; per-script bindings | primary pattern |
| One resource per tenant (D1 database, KV namespace, DO namespace, R2 bucket) | "For full isolation, create a unique resource ... for each User Worker" | use DO namespace or D1 per app; R2 bucket per app is affordable (100,000 buckets included) |
| Outbound Worker | intercept `fetch()` egress, inject credentials, log | use for metering and blocking abuse; note it disables `connect()` |
| Custom limits | `cpuMs`, `subRequests` per invocation | set per plan tier |
| Sandbox per user/task | each sandbox its own microVM; `enableInternet: false` by default | agent swarms and CI |
| Account per tenant (Tenant API) | for Channel and Alliance partners after a signed partner agreement; `POST /accounts`, then members, zones, subscriptions; recommended "to avoid rate limiting" | only for enterprise "bring your own Cloudflare" tier; needs a partner contract. Source: https://developers.cloudflare.com/tenant/get-started/ |
| API token scoping | account tokens (500 per account); R2 tokens can be scoped to named buckets with Object Read / Object Read & Write; temporary R2 credentials can be derived from a parent token | mint narrow tokens per CI deploy step; never hand tenants a platform token. Source: https://developers.cloudflare.com/r2/api/tokens/ |

Provisioning rate limit: 1,200 API requests per 5 minutes per user or token, counted globally; exceeding it blocks every call for 5 minutes. Only Enterprise can raise it. A deploy of one app costs roughly 5 to 15 API calls (asset session, bucket uploads, script PUT, DO/D1 creation, hostname), so the ceiling is on the order of 100 to 200 deploys per 5 minutes per token. Queue provisioning and spread it over several account tokens only if Cloudflare confirms tokens are counted separately (the docs say the limit is "per user/account token" but also "global ... per user"; **UNVERIFIED** which applies to account-owned tokens).

## 3. Mapping: VibeCloud need -> Cloudflare product

| VibeCloud need | Cloudflare product | Why | Gotchas |
|---|---|---|---|
| Control-plane API and dashboard | Workers + Static Assets + SQLite DOs (vibestack's own target) | dogfoods the stack; static requests free | 128 MB memory, 5 min CPU; heavy work must go to Containers |
| Tenant app frontend | Static Assets on the tenant's user Worker | free, unlimited requests | 100,000 files, 25 MiB per file; asset upload JWTs last 1 hour |
| Tenant app backend | Workers for Platforms user Worker | unlimited scripts at $0.02 each, untrusted isolation, custom limits | no gradual deployments; `caches.default` disabled; bindings via API metadata; Alchemy v2 support unverified |
| Tenant app database | SQLite Durable Object (default) or D1 | DO storage $0.20/GB-month with 30-day point-in-time recovery in place; D1 $0.75/GB-month with Time Travel and HTTP API | 10 GB per DO and per D1 database; rows written $1.00 per million dominates write-heavy apps |
| Tenant app cache | KV, DO storage, or Cache API via `fetch` | no Redis needed for most apps | KV writes $5 per million and eventually consistent; no Redis protocol |
| Tenant file storage | R2 bucket per app | free egress; bucket-scoped tokens | request-body limit when proxying uploads through Workers |
| Custom domains | Cloudflare for SaaS custom hostnames | 100 free, $0.10 after; automatic certificates | wildcard hostnames and apex proxying are Enterprise only |
| Repo hosting | Artifacts | Git protocol, repo-scoped tokens, push events, millions of repos | open beta; 1 GB per repo; 32 MiB per file; no PR/review UI; repo fee announced |
| Editable PRD linked to specs | Control-plane Worker + DO (collaboration over WebSockets with hibernation) + Artifacts for the Markdown source | DO gives per-document coordination | incoming WebSocket messages billed 20:1 as DO requests |
| Shareable prototype review pages | Workers preview URLs / per-branch user Worker, or Sandbox previews; Access or signed links for gating | cheap, instant | Sandbox preview auth is ours to build; Access is $7 per user beyond 50 seats |
| Agent swarm containers | Sandbox SDK on Containers, `durable_object` policy | per-second billing, active-CPU pricing, 15,000 concurrent vCPU default | ephemeral disk; inside-container work does not keep it alive; 4 vCPU / 12 GiB / 20 GB ceiling; beta policy and snapshots |
| CI | Workflows + Sandbox via `@cloudflare/ci`, triggered by Artifacts push | multi-tenant by design; snapshot cache in R2 | young SDK; no monorepo support yet (vibestack uses Turborepo, so drive `turbo` inside one sandbox step); no macOS or Windows |
| Deploy-only builds for simple apps | Workers Builds | $0.005 per minute, zero setup | 6 concurrent builds per account, 20 min timeout: not a tenant CI |
| Turbo cache, pnpm store, Quint/Dafny results | R2 behind a cache Worker | free egress, cheap reads, prefix expiry | lifecycle by age only; 1,000 rules per bucket; large uploads need presigned URLs |
| Usage metering and billing | Analytics Engine events from dispatch and outbound Workers; GraphQL Analytics; Queues to the billing pipeline | per-script dimensions available | GraphQL gives CPU quantiles, not totals; no documented billable-usage API; AE not billed yet but priced |
| Cleanup of stale caches, containers, Workers | Cron Triggers + Workflows; R2 lifecycle rules; container inactivity timeout; DO alarms | built in | idle user Workers still cost $0.02 per month each and stored data bills until deleted; snapshots expire on their own at 30 days |
| Logs and traces | Cloudflare Observability | one dataset for Workers, Containers, AI Gateway | GB-based pricing since 2026-12-01; set `head_sampling_rate` per tenant |
| Model calls for platform features | AI Gateway (+ Workers AI where a hosted model suffices) | caching, rate limits, spend tracking; pass-through pricing | 5% fee on Unified Billing credits |
| Tenant secrets | Per-script secrets in upload metadata; platform secrets in Worker secrets | simple | Secrets Store is capped at 100 secrets per account: not usable per tenant |
| Sign-up abuse control | Turnstile | free | 20 widgets, 10 hostnames each on Free: cannot give every tenant domain a widget without Enterprise |
| Staff/admin access | Access (Zero Trust) | free to 50 users | $7 per user per month after |
| Transactional email | Email Service | $0.35 per 1,000, native binding | public beta; unpublished daily quota for new accounts |
| Screenshots of prototypes, visual review | Browser Run | $0.09 per browser hour | 10 concurrent browsers included, $2 each after |
| Postgres for apps that need it | PlanetScale (Cloudflare-billed) or Railway Postgres, through Hyperdrive | policy: Railway for the rest | 100 Hyperdrive configs per account; no Cloudflare API to create PlanetScale databases |

## 4. Worked cost estimates

Method: marginal list price for a tenant inside the VibeCloud account (no allowances), then the same app on its own Workers Paid account for comparison. Figures are Cloudflare cost before markup.

### 4.1 Small app: 1M requests per month

Assumptions: 1M dynamic Worker requests (static asset requests are free and extra); 5 ms CPU per request; each request makes one DO call lasting 20 ms wall time; 20 rows read and 1 row written per request; 1 GB in one SQLite DO; 10 GB in R2 with 100,000 Class A and 1M Class B operations; 1.5 KB of logs per request, unsampled, 7-day retention; one custom hostname.

| Line | Quantity | Rate | Cost |
|---|---|---|---|
| Worker requests | 1M | $0.30 per M | $0.30 |
| Worker CPU | 5M ms | $0.02 per M | $0.10 |
| DO requests | 1M | $0.15 per M | $0.15 |
| DO duration | 2,560 GB-s | $12.50 per M | $0.03 |
| DO rows read | 20M | $0.001 per M | $0.02 |
| DO rows written | 1M | $1.00 per M | $1.00 |
| DO storage | 1 GB | $0.20 | $0.20 |
| R2 storage | 10 GB | $0.015 | $0.15 |
| R2 Class A | 0.1M | $4.50 per M | $0.45 |
| R2 Class B | 1M | $0.36 per M | $0.36 |
| WfP script | 1 | $0.02 | $0.02 |
| Logs ingest + storage | 1.5 GB + 0.35 GB-month | $0.25, $0.10 | $0.41 |
| Custom hostname | 1 | $0.10 | $0.10 |
| **Total (DO variant)** | | | **about $3.29** |

- D1 instead of a DO: remove DO requests, duration and storage ($0.38), add 1 GB D1 storage ($0.75): **about $3.66**.
- Same app on its own Workers Paid account: everything fits inside the included allowances and R2's free tier: **$5.00 flat**.

### 4.2 Heavy app: 50M requests per month

Assumptions: 50M dynamic requests; 7 ms CPU per request; one DO call of 20 ms per request; 20 rows read and 1 row written per request; 8 GB of SQLite spread over several DOs (one DO cannot exceed 10 GB); 200 GB in R2 with 5M Class A and 50M Class B; logs sampled at 10%; one custom hostname.

| Line | Quantity | Rate | Cost |
|---|---|---|---|
| Worker requests | 50M | $0.30 per M | $15.00 |
| Worker CPU | 350M ms | $0.02 per M | $7.00 |
| DO requests | 50M | $0.15 per M | $7.50 |
| DO duration | 128,000 GB-s | $12.50 per M | $1.60 |
| DO rows read | 1,000M | $0.001 per M | $1.00 |
| DO rows written | 50M | $1.00 per M | $50.00 |
| DO storage | 8 GB | $0.20 | $1.60 |
| R2 storage | 200 GB | $0.015 | $3.00 |
| R2 Class A | 5M | $4.50 per M | $22.50 |
| R2 Class B | 50M | $0.36 per M | $18.00 |
| WfP script + hostname | | | $0.12 |
| Logs at 10% sampling | 7.5 GB + 1.75 GB-month | | $2.05 |
| **Total** | | | **about $129** |

- Sensitivity: rows written are 39% of the bill. At 0.1 writes per request the total falls to about $84. Unsampled logs add about $18.
- Same app on its own Workers Paid account (allowances applied): about **$67**. The gap is the allowances, which a platform cannot pass on per tenant.

### 4.3 Platform fixed and variable costs

- Fixed: $5 Workers Paid + $25 Workers for Platforms = $30 per month (stacking **UNVERIFIED**).
- Agent container: standard-2 for one hour at 20% average CPU is about $0.071; a 10-agent swarm for 2 hours is about $1.43.
- CI run: 5 minutes on standard-3 at full CPU is about $0.018 (Workers Builds would charge $0.025 for the same 5 minutes).
- Turbo/pnpm cache: 100 GB is $1.50 per month; 1M uploads $4.50; 1M downloads $0.36.
- Artifacts: 1,000 repos averaging 50 MB is 50 GB = $24.50 per month after the first GB; 100,000 pushes/clones is $13.50 after the first 10,000.

## 5. What Cloudflare cannot do, and open risks

Must go elsewhere:

1. Managed Postgres/MySQL. Not first-party; PlanetScale is resold. Railway Postgres or PlanetScale behind Hyperdrive.
2. Redis-protocol cache or any other managed stateful server software. No such product was found in the docs read (**UNVERIFIED by absence**). Railway.
3. macOS, iOS and Windows builds. Containers are Linux amd64 only.
4. GPU workloads beyond the Workers AI model catalogue. No GPU container type listed.
5. Android emulators needing KVM. Nested virtualisation is undocumented; assume no.
6. Long-lived stateful processes. Container disks are ephemeral, there are no persistent volumes, runtime is not guaranteed, and instances stop when their DO goes idle.
7. Big machines. 4 vCPU / 12 GiB / 20 GB disk per instance by default (raisable on request); large Dafny/Z3 proofs or big monorepo builds may not fit.
8. arm64 containers.
9. A complete Git forge. Artifacts has no PRs, reviews, issues; repos are capped at 1 GB and files at 32 MiB.
10. Monthly spend caps per tenant. Only per-invocation CPU and subrequest limits exist; budget enforcement is ours.
11. Per-tenant invoice-grade metering. No documented billable-usage API; GraphQL lacks CPU totals.
12. Inbound UDP; raw TCP is beta and needs Spectrum.

Open risks:

1. Beta dependencies: Artifacts (open beta), `durable_object` scheduling policy and snapshots (public beta, while the `default` policy is already deprecated), Email sending (beta), Secrets Store (beta), inbound TCP (beta).
2. Prices still moving: Observability switched to GB pricing on 2026-12-01; Artifacts per-repo fee announced without a date; snapshot pricing arrives at GA; Analytics Engine is priced but not yet billed; Workflows steps billed since 2026-08-10.
3. API rate limit of 1,200 requests per 5 minutes, with a 5-minute lockout, throttles bulk provisioning and migrations. Raising it needs Enterprise.
4. Single-account blast radius: all tenants share account-level limits (5B logs per day, container concurrency, 1 TB D1 and Artifacts storage, 50 GB image registry) and one abuse suspension would hit everyone. Account-per-tenant needs a partner agreement.
5. Cost shape: rows written ($1.00 per million) and R2 Class A ($4.50 per million) dominate chatty apps; a transparent markup must expose these units to customers.
6. Sandbox lifetime semantics (idle DO stops a busy container) will surprise agent workloads unless the control plane runs keep-alive alarms.
7. Tooling fit: Alchemy v2 with dispatch namespaces, and `@cloudflare/ci` with Turborepo monorepos, are both unverified.
8. Research method: figures came through an automated page summariser; the three CONFLICT items and any number that drives pricing should be re-read by a person before launch.

## 6. Credentials the control plane needs from Cloudflare

Identifiers:

- `CLOUDFLARE_ACCOUNT_ID` for the platform account (Alchemy reads `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID` or `~/.alchemy/profiles.json`; it does not read Wrangler's OAuth token).
- Zone IDs: the platform zone (dashboard, API), the tenant zone (`*.apps` subdomains and Cloudflare for SaaS fallback origin), and a separate previews zone so preview code cannot ride platform cookies.
- Dispatch namespace names (`production`, `staging`), the `workers.dev` subdomain, R2 bucket names, Artifacts namespace names, AI Gateway ID, Secrets Store ID, Hyperdrive config IDs.

API tokens (account-owned, one per duty; permission group names as listed at https://developers.cloudflare.com/fundamentals/api/reference/permissions/):

| Token | Permission groups |
|---|---|
| Deployer (provisions tenant apps) | Workers Scripts Edit; Workers KV Storage Edit; Workers R2 Storage Edit; D1 Edit; Queues Edit; Hyperdrive Edit; Workers Routes Edit (zone); Zone Read; DNS Write (zone); SSL and Certificates Edit (zone, for custom hostnames) |
| Containers/CI | Containers Edit; Cloudchamber Edit; Workers CI Edit; Workers Scripts Edit |
| Repos | Artifacts Read; Artifacts Edit (named on the Workers Builds Artifacts page; not in the permissions list read, **UNVERIFIED** exact group name) |
| Metering (read-only) | Account Analytics Read; Workers Tail Read; Billing Read; Account Settings Read |
| AI | AI Gateway Edit / Run; Workers AI Read |
| Security | Access: Apps and Policies Edit; Turnstile Edit |
| Mail | Email Routing Addresses Edit; Email Routing Rules Edit (zone); Email Sending group name **UNVERIFIED** |

- Workers for Platforms, Durable Objects, Workflows, Secrets Store and Observability have no separately listed permission group on the page read; they are presumed covered by Workers Scripts Edit and related groups (**UNVERIFIED**).
- R2 S3 credentials for the cache service and presigned URLs: Access Key ID = the R2 token's `id`; Secret Access Key = SHA-256 of the token `value`; endpoint `https://<ACCOUNT_ID>.r2.cloudflarestorage.com`. Scope to named buckets with Object Read & Write; derive temporary credentials for sandboxes.
- Per-repo Artifacts tokens minted at runtime for each agent or CI run (token operations bill 5:1).
- Turnstile site key and secret; Access service-token client ID and secret for machine-to-machine admin calls.
- Limits to design around: 500 account API tokens per account; 1,200 requests per 5 minutes.
- Outside Cloudflare but tied to it: a PlanetScale organisation and service token if PlanetScale is used (the Cloudflare billing signature from `wrangler hyperdrive planetscale signature` is itself a credential); Railway credentials for everything in section 5.
- Tenant API access (account-per-tenant) would additionally need a signed partner agreement and the partner user's API key.

## 7. Changelog dates referenced

| Date | Event | Source |
|---|---|---|
| 2026-01 (target 01-07) | SQLite Durable Object storage billing enabled | https://developers.cloudflare.com/durable-objects/platform/pricing/ |
| 2026-02-17 | Docker-in-Docker for Containers and Sandboxes | https://developers.cloudflare.com/changelog/product/containers/ |
| 2026-02-25 | Container concurrent limits raised about 15x | same |
| 2026-04-13 | Containers and Sandbox SDK GA; outbound Workers for Containers | same |
| 2026-04-16 | Artifacts private beta; Email Sending public beta | https://developers.cloudflare.com/changelog/product/artifacts/ , https://developers.cloudflare.com/changelog/product/email-service/ |
| 2026-05-26 | Dynamic Workers creation billing starts | https://developers.cloudflare.com/dynamic-workers/pricing/ |
| 2026-06-18 | PlanetScale databases billed through Cloudflare | https://developers.cloudflare.com/changelog/post/2026-06-18-planetscale-databases-cloudflare-billing/ |
| 2026-08-04 | Build and deploy Artifacts repos on push with `@cloudflare/ci` | https://developers.cloudflare.com/changelog/post/2026-08-04-build-and-deploy-on-push/ |
| 2026-08-10 | Workflows step and storage billing starts | https://developers.cloudflare.com/workflows/reference/pricing/ |
| 2026-09-29 | Artifacts new repos limited to 1 GB | https://developers.cloudflare.com/changelog/product/artifacts/ |
| 2026-09-30 | `durable_object` scheduling policy and snapshot APIs (public beta) | https://developers.cloudflare.com/changelog/product/containers/ |
| 2026-10-01 | Artifacts open beta; Workers Builds integration | https://developers.cloudflare.com/changelog/product/artifacts/ |
| 2026-11-19 | Artifacts billing start per pricing page; inbound TCP and gRPC public beta | https://developers.cloudflare.com/artifacts/platform/pricing/ |
| 2026-11-24 | Email Sending on Workers Free for verified addresses | https://developers.cloudflare.com/changelog/product/email-service/ |
| 2026-12-01 | Workers and Containers logs move to Cloudflare Observability pricing | https://developers.cloudflare.com/observability/pricing/ |

## 8. Domains and payments on Workers (2026-12-06)

Read 2026-12-06 from the URL on each row. The registrar comparison, the Stripe
plan design and their decisions are in
[identity-billing-security](./identity-billing-security.md#7-domains-and-stripe-plans-for-sloptech-2026-12-06);
the model gateway a Worker calls is in [model-gateway](./model-gateway.md).

Decisions:

1. Ship "Connect a domain you own" first, on Cloudflare for SaaS custom hostnames: one SaaS zone, an originless fallback origin (`AAAA 100::`), a `*/*` Workers route to a single router Worker that maps the Host header to the tenant app, and a CNAME target such as `customers.slop.tech`.
2. Keep each hostname's status in a Durable Object and show the user one plain instruction ("add this one record") with a live waiting or connected state driven by `result.status` and `result.ssl.status`.
3. Do not promise a bring-your-own apex (`example.com` without `www`) at launch: apex proxying is an Enterprise add-on. The user connects `www.example.com` and redirects the apex, or buys the domain through slop.tech, where the apex works because slop.tech controls the DNS.
4. Do not build domain selling on the Cloudflare Registrar API yet (reasons in the table). If Cloudflare's registrar-as-a-service has launched it becomes the obvious choice, because DNS and Workers Custom Domains, apex included, sit in the same account.

| Topic | Finding | Source |
|---|---|---|
| Custom hostnames: price | 100 hostnames included on Free, Pro and Business; $0.10 per additional hostname a month; at most 50,000 (Enterprise unlimited). Wildcard custom hostnames, apex proxying and BYOIP, custom certificates and custom metadata are Enterprise only or paid add-ons | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/index.md |
| Custom hostnames: setup | One SaaS zone with a fallback origin and a proxied CNAME target (for example `customers.<your-domain>`). Per tenant, call the Create Custom Hostname API; the customer adds a CNAME to the target; Cloudflare issues and renews the certificate (HTTP validation is automatic once the CNAME exists; TXT and delegated DCV allow pre-validation). A hostname is ready when `result.status` and `result.ssl.status` are both `active` | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/getting-started/index.md |
| Apex domains | An apex pointing by A record is not supported without apex proxying, so a bring-your-own apex needs a subdomain such as `www` | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/advanced-settings/apex-proxying/index.md |
| A Worker as origin | Set the fallback origin to an originless record (`AAAA 100::`) and add a Workers route `*/*` on the SaaS zone; the Worker routes per tenant by Host header. The Worker route overrides a per-hostname `custom_origin_server` | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/start/advanced-settings/worker-as-origin/index.md |
| Workers Custom Domains | Attach a hostname in a zone you own directly to a Worker; the DNS record and certificate are created for you; attachable through the Workers domains API. `www` and apex are separate hostnames; no wildcards. This is the path for a domain bought through Cloudflare Registrar into the platform's own account, where the apex works | https://developers.cloudflare.com/workers/configuration/routing/custom-domains/index.md |
| Registrar API: status | Programmatic registration, in beta, announced 2026-04-15: search, real-time check (availability and price) and register. Registration usually completes in seconds; otherwise a 202 with a workflow URL to poll | https://blog.cloudflare.com/registrar-api-beta |
| Registrar API: endpoints | Base `https://api.cloudflare.com/client/v4`. `GET /accounts/{id}/registrar/domain-search` (cached, not authoritative); `POST /accounts/{id}/registrar/domain-check` (real-time price and availability, up to 20 domains a call); `POST /accounts/{id}/registrar/registrations` (optional `Prefer: respond-async`); `GET .../registrations/{domain}/registration-status`; `GET .../registrations/{domain}`. Needs an API token with Registrar write permission and a billing profile with a default payment method | https://developers.cloudflare.com/registrar/registrar-api/index.md |
| Registrar API: limits | A subset of TLDs (examples `.com`, `.dev`, `.app`; `.uk` returns `extension_not_supported_via_api`). Renewals, transfers and contact updates are "not yet available through the API". `auto_renew` defaults to false. Charges go to the account's default payment method and are non-refundable. `domain_name` acts as an idempotency key. A registrant contact can be passed per request (`contacts.registrant`) or defaults to the account's | https://developers.cloudflare.com/registrar/registrar-api/index.md , https://developers.cloudflare.com/api/resources/registrar/subresources/registrations/methods/create/index.md |
| Registrar API: premium names and cap | The register endpoint does not support premium domains: do not call it when `domain-check` returns `tier: premium`. One account is capped at 500 domains across dashboard and API (a search summary of the same docs said 100: UNVERIFIED which is right) | https://developers.cloudflare.com/api/resources/registrar/subresources/registrations/methods/create/index.md |
| Registrar API: not a reseller product | A "registrar-as-a-service" offering for website builders and hosting providers was "in development", aimed at "later this year" (2026). No launch announcement was found. Pricing is at registry cost with no markup | https://blog.cloudflare.com/registrar-api-beta , https://domainnamewire.com/2026/04/15/cloudflare-launches-domain-registration-api/ |
| Registrar: nameservers | Every Cloudflare Registrar domain must use Cloudflare nameservers and cannot move to another DNS provider while it stays there. IDNs are not supported. An unverified registrant email causes an ICANN hold with parking nameservers | https://developers.cloudflare.com/registrar/get-started/register-domain/index.md |
| Outbound IP | Dedicated egress IPs are documented only for Zero Trust Gateway (Enterprise) and Aegis (requests to your own origin). No static outbound IP was found for a Worker's `fetch()` to a third-party API, which rules out IP-allowlisted APIs without a separate fixed-IP proxy | https://developers.cloudflare.com/cloudflare-one/traffic-controls/egress-policies/dedicated-egress-ips/ |
| Stripe from a Worker | `stripe-node` with `Stripe.createFetchHttpClient()`; webhooks verified with `constructEventAsync` and `Stripe.createSubtleCryptoProvider()` over `request.text()`. The announcement dates from 2021-11-19 (page modified 2026-07-15) | https://blog.cloudflare.com/announcing-stripe-support-in-workers |
| The model gateway from a Worker | Plain HTTPS, a Bearer key and SSE, so `fetch()` fits; nothing Workers-specific is documented by the provider (UNVERIFIED, inferred) | https://www.surplusintelligence.ai/llms-full.txt |

UNVERIFIED as of 2026-12-06:

- Whether Cloudflare's registrar-as-a-service has launched since the April 2026 post; no announcement was found, which is not proof it has not shipped.
- Whether Cloudflare's Registrar terms allow a platform to register domains in its own account for paying end customers; the Domain Registration Agreement was not read.
- The per-account domain cap: 500 on the API reference page fetched, 100 in a search summary of the same docs.
- Whether a domain registered through the Registrar API is created as a DNS zone in the same account automatically. Assumed, not stated.
- A search summary's claim that later updates added transfers to the Registrar API; the docs page fetched says they are not available. Treat as not available.
- Whether Workers has any newer static-egress option. None was found documented, and no explicit statement that none exists.
- Whether a customer whose DNS provider supports CNAME flattening or ALIAS at the apex can bring an apex to Cloudflare for SaaS without Enterprise apex proxying. The Cloudflare page does not say.
- Whether `nodejs_compat` is needed for the current `stripe-node` on Workers; verify against the installed SDK.
- Workers for Platforms dispatch namespaces were not re-researched on 2026-12-06. Section 2.1 routes custom hostnames to the dispatch Worker; the 2026-12-06 read assumed a single router Worker in front of tenant apps, which the dispatch Worker is.
