# Railway and the data layer for VibeCloud

Researched and verified on 2026-12-02. Every price and limit below was read from the linked official page on that date unless it is marked UNVERIFIED. "Estimate" means arithmetic from verified rates under stated assumptions.

## Decisions

1. Default database for a customer app stays SQLite Durable Objects: zero idle cost, already in the stack, 10 GB per object.
2. Postgres is opt-in, provisioned only when a spec declares a need SQLite cannot meet (extensions, an external SQL client, a dataset over 10 GB, an existing Postgres schema).
3. Postgres goes on Railway per policy, behind a `PostgresProvider` interface, reached from Workers through Hyperdrive. Neon (Agent plan) is the designated second provider.
4. Blocking before build: Railway's Acceptable Use Policy bans "reselling compute resources". Get written approval or an Enterprise agreement first.
5. Blocking before scale: Railway Pro lists 100 projects and 100 services; Cloudflare allows 100 Hyperdrive configs per paid account. Both need raising.
6. Default cache is Cloudflare (KV, Durable Object memory/SQLite, Cache API). Redis on Railway only when a Railway-hosted service needs the Redis protocol.
7. The control plane's own data (tenants, ledger, usage) lives on Cloudflare (D1 plus Queues), never on Railway, so billing and suspension survive a Railway outage or restriction.
8. Isolation unit: one Railway project per customer project, one environment per stage or preview branch, created lazily on first Railway need.
9. Cost pass-through: Railway `usage` query grouped by `PROJECT_ID`/`SERVICE_ID` returns raw units; VibeCloud prices them with published rates and reconciles to the invoice monthly.
10. Planning numbers: idle Railway Postgres about $0.50 to $3 a month; lightly used about $6; production Postgres + Redis + container about $58.

## 1. Pricing table

All rows dated 2026-12-02.

### Railway

| Item | Unit | Price | Included | Limits | Source |
|---|---|---|---|---|---|
| Free plan | month | $0 | $1 usage/month, no rollover | 1 project, 3 services, 1 vCPU / 0.5 GB per service, 0.5 GB volume, services and databases sleep after 5 to 10 min idle, no custom domains, no cron | [pricing](https://railway.com/pricing), [free plan](https://docs.railway.com/pricing/free-plan) |
| Free Trial | one-time | $0 | $5 credit, 30 days | 2 projects, 5 services, 2 vCPU / 1 GB, 0.5 GB volume | same |
| Hobby | month | $5 | $5 usage/month | 50 projects, 50 services, 48 vCPU / 48 GB per service, 6 replicas, 5 GB volume, 10 volumes per project, 2 custom domains | [pricing](https://railway.com/pricing), [plans](https://docs.railway.com/pricing/plans), [volumes](https://docs.railway.com/volumes/reference) |
| Pro | month per workspace | $20 | $20 usage/month, unlimited seats | 100 projects, 100 services, 1,000 vCPU / 1 TB RAM per service, 42 replicas, volume 50 GB default and 1 TB self-serve, 20 volumes per project (raisable), 20 custom domains, 10 concurrent builds | same |
| Enterprise | month | custom | custom | 2,400 vCPU / 2.4 TB RAM, 50 replicas, 5 TB volume, limits per agreement | [plans](https://docs.railway.com/pricing/plans) |
| Committed spend | month | $1,000 / $2,000 / $5,000 / $10,000 | 90-day logs and HIPAA BAA / SSO, SCIM, RBAC / enterprise resource limits, Slack / dedicated instances | Requires Pro; shortfall is billed | [committed spend](https://docs.railway.com/pricing/committed-spend) |
| CPU | vCPU-month (vCPU-minute) | $20 ($0.000463) | plan credit | billed on measured use, metered per second/minute | [plans](https://docs.railway.com/pricing/plans) |
| RAM | GB-month (GB-minute) | $10 ($0.000231) | plan credit | same | same |
| Volume | GB-month | $0.15 | plan credit | pay for storage used; 3,000 read / 3,000 write IOPS; one volume per service; no replicas with a volume; grow only | [plans](https://docs.railway.com/pricing/plans), [volumes](https://docs.railway.com/volumes/reference) |
| Volume backups | GB-month | $0.15 (volume rate) | none | incremental; daily kept 6 days, weekly 27, monthly 89; restore only in same project and environment | [backups](https://docs.railway.com/volumes/backups) |
| Network egress | GB | $0.05 | none | private network traffic is not egress; TCP proxy traffic is | [plans](https://docs.railway.com/pricing/plans), [bill](https://docs.railway.com/pricing/understanding-your-bill) |
| Storage bucket | GB-month | $0.015 | free egress and operations | Hobby 1 TB total, Pro unlimited; uploads from a service count as service egress | [bucket billing](https://docs.railway.com/storage-buckets/billing) |
| Sandbox VM CPU | vCPU-month | $50 | plan credit | per-second; Pro 100 per environment, max 24 vCPU / 24 GB | [pricing](https://railway.com/pricing), [sandboxes](https://docs.railway.com/sandboxes) |
| Sandbox VM RAM | GB-month | $50 | plan credit | same | same |
| Postgres PITR | none | no separate fee | none | pgBackRest to a Railway bucket; about 4 weeks window; bucket storage plus upload egress billed | [PITR](https://docs.railway.com/volumes/point-in-time-recovery) |
| Postgres HA | none | no separate fee | none | default 9 services (1 primary, 2 replicas, 3 etcd, 3 HAProxy), each node its own volume; versions 14 to 18; failover "within seconds" | [HA](https://docs.railway.com/databases/postgresql-ha) |
| PgBouncer | none | resource use only | none | transaction mode default, pool 20 server / 1,000 client connections per replica, 1 to 6 replicas | [PgBouncer](https://docs.railway.com/databases/postgresql-pgbouncer) |
| Public API | request | free | none | Free 100/h; Hobby 1,000/h and 10/s; Pro 10,000/h and 50/s; Enterprise custom | [public API](https://docs.railway.com/reference/public-api) |
| Usage limits | workspace | free | none | soft and hard dollar limits per workspace only (hard minimum $10); no per-project limit | [cost control](https://docs.railway.com/pricing/cost-control) |
| Regions | none | same price | none | US West (California), US East (Virginia), EU West (Amsterdam), Southeast Asia (Singapore) | [regions](https://docs.railway.com/deployments/regions) |
| HTTP edge | none | none | none | 15 min max request, websockets unlimited duration, about 11,000 req/s per domain | [specs](https://docs.railway.com/networking/public-networking/specs-and-limits) |
| Serverless sleep | none | no compute charge while asleep | none | sleeps 5 to 10 min after last outbound packet; first request may 502; no cold-start number published | [serverless](https://docs.railway.com/deployments/serverless) |

Not published by Railway: Postgres `max_connections` default, an uptime SLA in the docs (the HA page says none is published), cold-start time. A third-party tracker reports availability targets of 99.9% (Hobby), 99.99% (Pro), 99.999% (Enterprise): UNVERIFIED, not on the pricing page today.

### Cloudflare (data layer and containers)

| Item | Unit | Price | Included (Workers Paid, $5/month) | Limits | Source |
|---|---|---|---|---|---|
| Durable Object SQLite storage | GB-month | $0.20 | 5 GB | 10 GB per object | [DO pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [DO limits](https://developers.cloudflare.com/durable-objects/platform/limits/) |
| DO SQLite rows read / written | million | $0.001 / $1.00 | 25 billion / 50 million | none | same |
| DO requests / duration | million / million GB-s | $0.15 / $12.50 | 1 million / 400,000 GB-s | no duration charge while hibernating | same |
| D1 rows read / written | million | $0.001 / $1.00 | 25 billion / 50 million | 10 GB per database (cannot be raised), single-threaded | [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) |
| D1 storage | GB-month | $0.75 | 5 GB | 1 TB per account, Time Travel 30 days | same |
| D1 databases | database-month | $0.10 | first 100,000 | 1,000,000 per account | same |
| KV reads / writes | million | $0.50 / $5.00 | 10 million / 1 million | none | [KV pricing](https://developers.cloudflare.com/kv/platform/pricing/) |
| KV storage / namespaces | GB-month / namespace-month | $0.50 / $0.10 | 1 GB / first 1,000 | none | same |
| Hyperdrive | none | $0 | unlimited queries on Paid (100,000/day on Free) | 100 configs per paid account, about 1,500 origin connections per config, 60 s max statement, 10 min idle timeout | [pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/), [limits](https://developers.cloudflare.com/hyperdrive/platform/limits/) |
| Containers memory | GiB-second | $0.0000025 | 25 GiB-hours | billed on provisioned memory | [containers pricing](https://developers.cloudflare.com/containers/pricing/) |
| Containers CPU | vCPU-second | $0.000020 | 375 vCPU-minutes | billed on active use | same |
| Containers disk | GB-second | $0.00000007 | 200 GB-hours | ephemeral; max instance 4 vCPU / 12 GiB / 20 GB | same, [limits](https://developers.cloudflare.com/containers/platform-details/limits/), [FAQ](https://developers.cloudflare.com/containers/faq/) |
| Containers egress | GB | $0.025 NA/EU, $0.04 to $0.05 elsewhere | 1 TB NA/EU | none | same |
| Workers CPU | invocation | none | none | 5 min CPU max per request, 15 min wall for cron/queue/alarm, 128 MB memory, 6 simultaneous connections, 1,000 cron triggers per account | [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) |

### Alternative databases: price per idle and per active database

"Idle" means a provisioned database with about 0.1 GB of data and no queries for the month. "Active" means the smallest instance awake all month.

| Provider | Idle database / month | Active small database / month | Scale to zero | Platform fit | Source |
|---|---|---|---|---|---|
| Cloudflare DO SQLite | $0 (storage only, $0.20/GB beyond 5 GB) | usage only | yes, native | already in stack | above |
| Cloudflare D1 | $0 (storage only, $0.75/GB beyond 5 GB) | usage only | yes, native | 100,000 databases included | above |
| Railway Postgres | about $0.50 to $3 (estimate; RAM held while running) | about $6 at 0.5 GB / light CPU (estimate) | optional sleep, cold boot, first request may fail | 100-project cap on Pro; AUP risk | Railway rows above |
| Neon Launch / Agent | about $0.04 (0.1 GB at $0.35/GB-month) | $19.35 (0.25 CU x 730 h x $0.106) | yes, 5 min, resumes in "a few hundred milliseconds" | Agent plan: unlimited projects, free and paid orgs, up to $25,000 credits; Scale plan 1,000 projects | [pricing](https://neon.com/pricing), [plans](https://neon.com/docs/introduction/plans), [Agent plan](https://neon.com/docs/introduction/agent-plan), [scale to zero](https://neon.com/docs/introduction/scale-to-zero) |
| PlanetScale Postgres | $5 (PS-5 single node, 1/16 vCPU, 512 MiB) | $5 single node, $15 HA (3 nodes) | no | billable through the Cloudflare account since 2026-06-18 | [pricing](https://planetscale.com/pricing), [Cloudflare changelog](https://developers.cloudflare.com/changelog/post/2026-06-18-planetscale-databases-cloudflare-billing/) |
| Supabase | $10 (Micro compute) on a $25 Pro org; free projects pause after 1 week | $10 Micro, $15 Small | Nano only, select customers by form | "Supabase for Platforms" is invite-only | [pricing](https://supabase.com/pricing), [platforms](https://supabase.com/docs/guides/integrations/supabase-for-platforms) |
| Prisma Postgres | $0 per database; plan fee $10 (Starter) covers 1,000 databases, 1M operations, 10 GB | $8 per extra million operations (Starter), $2 (Pro, $49) | not claimed for databases | operation pricing is easy to pass through | [pricing](https://www.prisma.io/pricing?view=full) |
| Xata | about $0.03 (0.1 GB at $0.28/GB-month) | $8.76 (micro, $0.012/h) | yes, about 1 s wake on Xata Cloud | copy-on-write branches, no per-branch fee | [pricing](https://xata.io/pricing) |
| Turso (SQLite, not Postgres) | storage only; Developer $4.99 covers unlimited databases and 9 GB | plan plus $1 per billion rows read | yes | not needed; DO SQLite covers it | [pricing](https://turso.tech/pricing) |
| Upstash Redis | $0 compute; $0.25/GB storage; $0.50 per database beyond 10 | $0.20 per 100,000 commands | yes | 100 databases max on pay-as-you-go | [pricing](https://upstash.com/pricing/redis) |
| Railway Redis | about $0.50 to $1.50 (estimate) | about $6 at 0.5 GB (estimate) | optional sleep | unmanaged single node; HA via Sentinel | [Redis](https://docs.railway.com/databases/redis) |

Neon after the Databricks acquisition: the pricing page reads "from Databricks" and names the product Lakebase Postgres; paid plans have no monthly minimum. Reported history (Launch compute cut from $0.16 or $0.14 to $0.106 per CU-hour) is from third-party trackers: UNVERIFIED.

## 2. Recommendation

### Default database for a customer app

SQLite Durable Objects stay the default. An idle app costs nothing, there is no second vendor in the request path, and no credential to manage.

Provision Postgres only when the spec declares one of these:

- a Postgres extension (pgvector, PostGIS, TimescaleDB);
- an external SQL client that needs a wire connection (BI tool, ETL, an existing ORM migration set);
- a single relational dataset over 10 GB, or cross-entity analytical queries that do not shard by Durable Object;
- an import of an existing Postgres database.

Where: Railway, in the Railway region nearest the app's Durable Object location, reached through one Hyperdrive config per database. Railway is the cheapest option for an always-on small database (about $2 to $6) and is the only vendor that also runs Redis and containers on the same private network.

Railway loses to Neon on three counts for the "database per project" model: idle cost at scale (cents versus dollars), preview branches (Neon copies data copy-on-write; a Railway preview environment starts with an empty database), and contractual fit (Neon's Agent plan exists for platforms; Railway's policy forbids reselling compute). Build the provider interface so a project's Postgres can be Railway or Neon, and switch the default to Neon if Railway does not approve the use case in writing.

PlanetScale deserves a note against the "Cloudflare for everything" policy: it is billed on the Cloudflare invoice and has first-party Hyperdrive setup, but $5 flat with no scale to zero is the wrong shape for hobby apps, and creation from Cloudflare is dashboard-only today.

### Default cache

Cloudflare: Cache API for HTTP responses, KV for read-heavy shared values, a Durable Object for counters, rate limits, sessions and locks. None has an idle cost.

Provision Redis on Railway only when a Railway-hosted service needs the Redis protocol (BullMQ, pub/sub, sorted sets). It then talks over the private network with no egress charge. Workers reaching Redis directly should not be supported in v1: it needs raw TCP through the public proxy and billed egress.

### Control plane data

Put it on Cloudflare, not Railway:

- tenants, projects, plans, the billing ledger: D1 (transactions, 30-day Time Travel, 10 GB cap is ample for a ledger; export to R2 nightly);
- usage events: Queues into hourly rollups written to the ledger, raw events to R2 or Analytics Engine;
- per-tenant live counters and spend caps: one Durable Object per tenant.

Reason: the ledger must stay available to bill, cap and suspend tenants when Railway is down or has restricted the workspace. Move the ledger to Postgres only if D1's single-threaded write path or 10 GB cap is hit.

## 3. Worked monthly costs

Rates: CPU $20/vCPU-month, RAM $10/GB-month, volume and backups $0.15/GB-month, egress $0.05/GB, bucket $0.015/GB-month. All totals are estimates from verified rates. Resident memory of an idle Railway Postgres is not published; community reports range from 30 to 50 MB after restart to about 300 MB warm (UNVERIFIED), and one moderator reports $0.40/month idle (UNVERIFIED).

### Reference: one small Postgres on Railway

| Case | Assumptions | CPU | RAM | Volume | Egress | Total |
|---|---|---|---|---|---|---|
| Idle, low | 0.002 vCPU, 50 MB, 0.1 GB used | $0.04 | $0.50 | $0.02 | $0 | about $0.55 |
| Idle, typical | 0.005 vCPU, 150 MB, 0.2 GB used | $0.10 | $1.50 | $0.03 | $0 | about $1.65 |
| Idle, warm | 0.005 vCPU, 300 MB, 0.2 GB used | $0.10 | $3.00 | $0.03 | $0 | about $3.15 |
| Idle, sleeping | serverless on, asleep 95% of the month | $0.01 | $0.08 | $0.03 | $0 | about $0.12 |
| Lightly used | 0.5 vCPU allocated at 5% average (0.025 vCPU), 512 MB held, 1 GB volume full, 1 GB egress | $0.50 | $5.00 | $0.15 | $0.05 | about $5.70 |

If "5%" is read as 5% of one vCPU the CPU line is $1.00 and the total about $6.20. Sleeping a database behind Hyperdrive is UNVERIFIED: pooled connections may keep it awake, and the first connection after sleep may fail.

### (a) Hobby app with Postgres

| Line | Assumption | Railway cost |
|---|---|---|
| Postgres CPU | 0.01 vCPU average | $0.20 |
| Postgres RAM | 200 MB average | $2.00 |
| Volume | 0.5 GB used | $0.08 |
| Daily backups | 0.2 GB unique | $0.03 |
| Egress to Cloudflare | 0.5 GB | $0.03 |
| Hyperdrive | included in Workers Paid | $0 |
| Total data layer | | about $2.35 |

Frontend, Worker and Durable Object usage are on Cloudflare and are covered in the Cloudflare research; at hobby scale they fall inside the platform account's included usage. The same app on the default SQLite Durable Object has a data-layer cost of about $0. On Neon it would be about $1 (30 active hours at 0.25 CU plus 0.5 GB); on PlanetScale $5; on Supabase $10.

### (b) Production app: Postgres, Redis, one always-on container

| Service | Assumptions | Cost |
|---|---|---|
| Postgres | 0.25 vCPU average ($5.00), 2 GB RAM ($20.00), 20 GB volume ($3.00), 10 GB backups ($1.50), PITR bucket 10 GB ($0.15) plus 10 GB upload egress ($0.50), 20 GB query egress ($1.00) | $31.15 |
| Redis | 0.05 vCPU ($1.00), 0.5 GB RAM ($5.00), 1 GB volume ($0.15), private network only | $6.15 |
| Container | 0.5 vCPU average ($10.00), 1 GB RAM ($10.00), 10 GB egress ($0.50) | $20.50 |
| Total | | about $57.80 |

Converting Postgres to HA adds two replicas (about $56) plus three etcd and three HAProxy services (about $8, UNVERIFIED sizing): roughly $122 in total.

The same container on Cloudflare Containers needs `standard-1` (1/2 vCPU, 4 GiB, 8 GB): memory $25.92, CPU $25.92 at full use, disk $1.45, about $53 before included allowances. Railway is cheaper for always-on services because it bills measured memory; Cloudflare Containers win when the service can sleep.

The $20 Pro fee per Railway workspace is platform overhead, not tenant cost; its $20 credit offsets the first $20 of pooled usage.

## 4. Credentials and tenant isolation

### Secrets the control plane holds

| Secret | Scope | Use |
|---|---|---|
| Railway workspace token (one per tenant workspace shard) | one workspace, `Authorization: Bearer` | all provisioning and the `usage` query; Railway states this is the narrowest token that can read usage |
| Railway project tokens (optional) | one environment, `Project-Access-Token` header | scoped deploys from a build job; cannot be relied on for usage queries |
| Per-database Postgres password and URLs | one database | written once into the Hyperdrive config; stored encrypted for rotation and restore |
| Per-instance Redis password | one environment | injected into Railway services as a variable reference |
| PITR bucket credentials | one bucket, read and write (no read-only variant exists) | restore operations |
| Container registry credentials | one registry | pulling private tenant images (`registryCredentials` on the service instance) |
| Cloudflare API token | Hyperdrive and Workers edit | creating one Hyperdrive config per tenant database and binding it |
| Neon organization API key (if the fallback is enabled) | one organization | project and branch lifecycle |

Never use an account token in production: it reaches every workspace the owner can. Tenants never receive a Railway credential or project membership. Tenant Workers receive only a Hyperdrive binding, not the origin password.

Non-secret identifiers to store per tenant: workspace ID, project ID, environment IDs, service IDs, volume IDs, TCP proxy host and port, Hyperdrive config ID.

### Isolation design

- Workspace: tenant workloads live in dedicated Pro workspaces owned by VibeCloud, separate from anything VibeCloud runs for itself. A ban "takes all workspace services offline", so shard tenants across several workspaces to bound the blast radius and to get past the per-plan project limit.
- Project: one Railway project per customer project, created lazily when the first Railway resource is requested. Railway staff call the project "the best boundary" for per-client separation.
- Environment: `production` plus one ephemeral environment per preview branch (`environmentCreate` with `sourceEnvironmentId` and `ephemeral`). Private networking is isolated per environment. Preview databases start empty and are filled by migrations and seed data.
- Service: `postgres`, `redis`, and one service per declared container. Each gets `serviceInstanceLimitsUpdate` (vCPUs, memoryGB) from the tenant's plan, since Railway has no per-project spend limit.
- Network: everything private by default. Enable the TCP proxy only on Postgres, with TLS and a generated password. Egress through the proxy is billed.
- Previews: `sleepApplication: true`, small limits, deleted on branch delete or after a time limit.
- Cleanup: `projectDelete` (or `projectScheduleDelete`) on project deletion. Volumes and backups keep billing through the 48-hour recovery window; query usage with `includeDeleted`.

### API surface verified by live schema introspection (2026-12-02)

Endpoint `https://backboard.railway.com/graphql/v2`. Present: `projectCreate`, `projectDelete`, `projectScheduleDelete`, `projectTokenCreate`, `environmentCreate`, `environmentDelete`, `serviceCreate`, `serviceDelete`, `serviceInstanceUpdate` (includes `sleepApplication`, `region`, `numReplicas`, `cronSchedule`, `registryCredentials`), `serviceInstanceLimitsUpdate`, `templateDeployV2`, `volumeCreate`, `volumeDelete`, `volumeInstanceBackupCreate`, `volumeInstancePITRRestore`, `bucketCreate`, `sandboxCreate`, `usageLimitSet`, `apiTokenCreate`.

Cost attribution: `usage(workspaceId, projectId, startDate, endDate, measurements, groupBy, includeDeleted)` and `estimatedUsage`. Measurements include `CPU_USAGE`, `MEMORY_USAGE_GB`, `NETWORK_TX_GB`, `DISK_USAGE_GB`, `BACKUP_USAGE_GB`. Group-by tags include `PROJECT_ID`, `ENVIRONMENT_ID`, `SERVICE_ID`, `VOLUME_ID`. The query returns resource quantities, not dollars; the CLI keeps 90 days of history.

Not found: a `tcpProxyCreate` mutation (only `tcpProxyDelete`). Enabling the proxy by API probably goes through the environment change-set mutations: UNVERIFIED.

### Connecting Workers to Railway Postgres

- Hyperdrive is the path Cloudflare recommends. Pools sit near the origin database, pooling is transaction mode, and reads are cached by default. It costs nothing extra on Workers Paid.
- Unsupported through Hyperdrive: session advisory locks and `SET` state across statements. Read-after-write flows need a config with caching off.
- Region: put the database in the Railway region nearest the app's Durable Objects and set Worker placement to that region when a request makes several queries.
- Direct `connect()` sockets work without Hyperdrive but pay connection setup on every request and are capped at 6 simultaneous connections per invocation.
- Private alternative: Workers VPC over a Cloudflare Tunnel avoids the public proxy but is beta and needs a tunnel service in each environment.
- Railway Postgres is the `postgres-ssl` image; whether Hyperdrive accepts its certificate without extra configuration is UNVERIFIED and should be tested first.

## 5. What else needs Railway

| Workload | Cloudflare option | Verdict |
|---|---|---|
| Postgres, MySQL, MongoDB | none native (Containers disk is ephemeral) | Railway, or Neon / PlanetScale |
| Redis / Valkey | KV, Durable Objects cover most cache uses | Railway only for protocol-level Redis next to a Railway service |
| Long-running stateful service with a disk | Containers have no persistent disk; snapshots and R2 FUSE only | Railway (one volume per service, no replicas with a volume) |
| Always-on stateless service | Containers, max 4 vCPU / 12 GiB, no autoscaling yet, hosts restart irregularly | Railway when always-on or larger than 4 vCPU; Containers when it can sleep |
| Background work over Worker limits (5 min CPU, 15 min wall for cron and queue consumers) | Workflows and Queues first, then Containers | Railway only for multi-hour jobs or jobs needing a disk |
| Cron-heavy jobs | Cron Triggers (1,000 per account) or Durable Object alarms | Cloudflare; Railway cron has a 5-minute minimum and skips overlapping runs |
| WebSocket server with native dependencies | Durable Object hibernation for plain JS; Containers behind a Durable Object for native code | Cloudflare first; Railway websockets may stay open indefinitely |
| ffmpeg and other object processing | Containers (stateless, 1 to 3 s cold start, scale to zero) | Cloudflare Containers |
| Search (Meilisearch, Typesense) | SQLite FTS in Durable Objects or D1 for small indexes | Railway with a volume when a dedicated engine is required |
| Temporal | Workflows replaces it for most apps | Railway (needs Postgres and several always-on services) only if Temporal itself is required |
| Self-hosted Forgejo or Gitea | none | Railway (volume, Postgres, TCP proxy for SSH) if a git host is unavoidable |
| Self-hosted CI runners, untrusted builds | Containers or sandboxes | Railway Sandboxes (isolated VMs, $50 per vCPU-month and GB-month, per second) are the Railway-side option; compare with the sandbox research |
| Images needing a special kernel, privileged mode or GPUs | none | neither Railway nor Cloudflare Containers documents support: UNVERIFIED; use a VM provider |
| Object storage, queues, email, browser automation | R2, Queues, Email Workers, Browser Rendering | Cloudflare; do not use Railway |

## 6. Railway's stance on abuse and customer code

- The Acceptable Use Policy prohibits "cryptocurrency mining, torrenting, reselling compute resources", evading usage or billing limits, "operating proxies or anonymization services", and bots or scrapers that break other sites' terms. It adds: "If you are unsure whether your use case is allowed, ask us before deploying." ([AUP](https://railway.com/legal/acceptable-use), [fair use](https://railway.com/legal/fair-use))
- Trust and safety docs add VPNs, remote desktops, proxyware, miners "bundled inside other applications", spam, and multi-accounting. Reverse proxies for your own services are allowed. ([trust and safety](https://docs.railway.com/platform/trust-and-safety))
- Enforcement is automated detection plus reports. Restrictions can hit a service, a feature or a whole workspace; bans take every service in the workspace offline. Appeals are generally allowed once.
- Neither document addresses platforms that host their own customers' workloads. The only official signals are forum replies: staff confirm projects can be created by API "on any plan" and recommend a project per client; a staff member removed a 25-services-per-day new-account limit for a prompt-to-website platform on request. Community members, not staff, say hosting client backends is fine and reselling "Railway computing usage" directly is not.
- VibeCloud is therefore accountable for every tenant workload. Controls needed: a payment method before any Railway resource, CPU and memory caps per service, egress and sustained-CPU alerts, no arbitrary images on the lowest tier, workspace sharding.

## 7. Risks and open questions

1. Reselling clause. Per-use pass-through with a markup is close to the literal meaning of "reselling compute resources". Ask Railway in writing, and expect an Enterprise or committed-spend agreement ($1,000 to $10,000 a month tiers) to be the price of a yes.
2. Project cap. The pricing page lists 100 projects on Pro and does not state the scope (assumed per workspace: UNVERIFIED). A project per customer project runs out at 100 without an agreement or many workspaces at $20 each.
3. Hyperdrive cap. 100 configs per paid Cloudflare account means 100 tenant Postgres databases until Cloudflare raises it. Ask whether this limit is raisable.
4. Railway Postgres is a template, not a managed service. Changing image, start command or variables makes it "your responsibility"; no SLA is published in the docs; `max_connections` is undocumented; redeploying a service with a volume causes brief downtime. VibeCloud becomes the DBA.
5. Idle cost is real. An always-on idle database costs $0.50 to $3 a month; thousands of abandoned hobby databases cost thousands of dollars. Sleep or archive-to-bucket-and-delete is needed, and database sleep behind Hyperdrive is untested.
6. Usage units. The one public data point for the `usage` query did not reconcile to the dashboard dollars, and Railway confirms the query returns quantities with no real-time cost. Calibrate against an invoice before billing tenants, and handle the pooled $20 credit and sub-$0.50 invoices explicitly.
7. No per-project spend limit. The workspace hard limit takes every tenant offline at once. Caps must be enforced by VibeCloud through service limits and deployment stops.
8. Blast radius. One tenant's miner or proxy can restrict the shared workspace. Sharding and pre-screening reduce it; they do not remove it.
9. API rate limit. 10,000 requests an hour on Pro. Poll usage once per workspace with `groupBy`, never per project.
10. Egress. Every query result from Railway to Cloudflare is billed at $0.05/GB, as is WAL upload to the PITR bucket. Chatty apps need Worker placement near the database and Hyperdrive caching.
11. Preview data. Railway preview environments get empty databases. If previews must carry production-like data, Neon branching is the only cheap answer found.
12. Open: does the TCP proxy wake a sleeping database; can the proxy be enabled by API; does Railway allow IP restrictions on the proxy; does Railway support privileged containers or Docker-in-Docker; what Neon's Agent plan charges beyond list rates.

## Sources

Railway: [pricing](https://railway.com/pricing), [plans](https://docs.railway.com/pricing/plans), [free plan](https://docs.railway.com/pricing/free-plan), [understanding your bill](https://docs.railway.com/pricing/understanding-your-bill), [pricing FAQ](https://docs.railway.com/pricing/faqs), [committed spend](https://docs.railway.com/pricing/committed-spend), [cost control](https://docs.railway.com/pricing/cost-control), [project usage](https://docs.railway.com/projects/project-usage), [CLI usage](https://docs.railway.com/cli/usage), [public API](https://docs.railway.com/reference/public-api), [manage projects](https://docs.railway.com/integrations/api/manage-projects), [manage services](https://docs.railway.com/integrations/api/manage-services), [API cookbook](https://docs.railway.com/integrations/api/api-cookbook), [Postgres](https://docs.railway.com/databases/postgresql), [Postgres HA](https://docs.railway.com/databases/postgresql-ha), [PgBouncer](https://docs.railway.com/databases/postgresql-pgbouncer), [Redis](https://docs.railway.com/databases/redis), [volumes](https://docs.railway.com/volumes/reference), [backups](https://docs.railway.com/volumes/backups), [PITR](https://docs.railway.com/volumes/point-in-time-recovery), [bucket billing](https://docs.railway.com/storage-buckets/billing), [serverless](https://docs.railway.com/deployments/serverless), [serverless guide](https://railway.com/guides/cut-idle-costs-serverless), [regions](https://docs.railway.com/deployments/regions), [private networking](https://docs.railway.com/networking/private-networking), [TCP proxy](https://docs.railway.com/networking/tcp-proxy), [network limits](https://docs.railway.com/networking/public-networking/specs-and-limits), [sandboxes](https://docs.railway.com/sandboxes), [workspaces](https://docs.railway.com/projects/workspaces), [trust and safety](https://docs.railway.com/platform/trust-and-safety), [acceptable use](https://railway.com/legal/acceptable-use), [fair use](https://railway.com/legal/fair-use).

Railway forum (staff replies noted in the text): [tenant automation by API](https://station.railway.com/questions/b2b-saa-s-full-lifecycle-automation-via-0e0e39c8), [project per client](https://station.railway.com/questions/max-number-of-projects-services-7299572d), [25 services per day limit](https://station.railway.com/questions/pro-workspace-still-blocked-by-25-servi-11a15720), [token scope for usage queries](https://station.railway.com/questions/project-token-scope-for-usage-queries-d-73192a41), [per-project cost by API](https://station.railway.com/questions/is-there-a-way-to-access-per-project-cdf37adc), [license terms question](https://station.railway.com/billing/license-terms-and-limitations-bbb99e93), [idle Postgres cost](https://station.railway.com/questions/postgres-pricing-question-d64cad37), [Postgres memory](https://station.railway.com/questions/postgress-memory-usage-3fd2be77).

Cloudflare: [Hyperdrive pricing](https://developers.cloudflare.com/hyperdrive/platform/pricing/), [Hyperdrive limits](https://developers.cloudflare.com/hyperdrive/platform/limits/), [how Hyperdrive works](https://developers.cloudflare.com/hyperdrive/concepts/how-hyperdrive-works/), [connect to Postgres](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/), [TCP sockets](https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/), [Workers VPC](https://developers.cloudflare.com/workers-vpc/), [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/), [Workers limits](https://developers.cloudflare.com/workers/platform/limits/), [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/), [Durable Objects limits](https://developers.cloudflare.com/durable-objects/platform/limits/), [D1 pricing](https://developers.cloudflare.com/d1/platform/pricing/), [D1 limits](https://developers.cloudflare.com/d1/platform/limits/), [KV pricing](https://developers.cloudflare.com/kv/platform/pricing/), [Containers pricing](https://developers.cloudflare.com/containers/pricing/), [Containers limits](https://developers.cloudflare.com/containers/platform-details/limits/), [Containers FAQ](https://developers.cloudflare.com/containers/faq/), [PlanetScale billing changelog](https://developers.cloudflare.com/changelog/post/2026-06-18-planetscale-databases-cloudflare-billing/).

Alternatives: [Neon pricing](https://neon.com/pricing), [Neon plans](https://neon.com/docs/introduction/plans), [Neon Agent plan](https://neon.com/docs/introduction/agent-plan), [Neon scale to zero](https://neon.com/docs/introduction/scale-to-zero), [Supabase pricing](https://supabase.com/pricing), [Supabase for Platforms](https://supabase.com/docs/guides/integrations/supabase-for-platforms), [PlanetScale pricing](https://planetscale.com/pricing), [PlanetScale Postgres pricing docs](https://planetscale.com/docs/postgres/pricing), [Prisma pricing](https://www.prisma.io/pricing?view=full), [Xata pricing](https://xata.io/pricing), [Turso pricing](https://turso.tech/pricing), [Upstash Redis pricing](https://upstash.com/pricing/redis).

Third-party, used only for UNVERIFIED items: [PricingSaaS Railway tracker](https://pricingsaas.com/companies/railway/diffs/2026Q2).
