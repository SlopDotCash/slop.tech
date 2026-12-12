# Swarm containers and shared cache: provider research

Researched 2026-12-02. Every price and limit below was read from the linked official page on that date unless it is marked **UNVERIFIED** (not found on an official page, derived by arithmetic from official numbers, or an engineering estimate). Vendor performance figures are vendor claims, not measurements.

## Decisions

1. **Primary compute: boat.dev.** $0.036/h for 4 vCPU / 8 GB, billed per second, about 9x under E2B, Daytona and Blaxel list price; every sandbox has `/dev/kvm`, Docker, Chrome and a streamed desktop.
2. **boat's terms allow this product.** TOS-8 lets a product give End Users their own sandboxes and charge for them without approval; TOS-6 forbids selling boat as plain compute. Get that reading confirmed in writing before launch.
3. **Cloudflare is the control plane, cache and browser tier, not the main compute.** Workers + Durable Objects hold container state, R2 holds the cache, Browser Run serves stateless browser jobs. Containers cap at 4 vCPU / 12 GiB / 20 GB with an ephemeral disk and no documented KVM.
4. **Fallback compute: Cloudflare Containers for small non-KVM jobs, and vibestack's existing SSH pool provider on dedicated hosts for everything else.** Evaluate Freestyle or Northflank as a second KVM-capable source; E2B and Daytona terms forbid resale without written consent.
5. **One provider-neutral container** with states `cold -> provisioning -> warm -> busy -> idle -> hibernated -> destroyed`, driven by a Durable Object per container and a ledger that owns billing.
6. **Defaults:** idle to hibernate 10 min (5 min swarm workers, 30 min dev servers), hibernated to destroyed 7 days (CI: destroy at job end), TTL renewed at one third of its length, warm pool 1 per active project plus a global pool of 5.
7. **On boat, starts are scarcer than hours.** An extra start costs $0.03 to $0.07, as much as 50 to 117 minutes of a `default` box. Reuse running boxes; stretch idle timeouts when the start budget runs low.
8. **Warm start = boat saved snapshot per project (lockfile hash), a few seconds at any disk size.** R2 is the second layer: Turbo remote cache, pnpm store, `node_modules` squashfs, `.spec-cache`, Playwright browsers, toolchains.
9. **Cache isolation:** every key is under a tenant prefix; only registry tarballs and toolchains fetched by a trusted VibeCloud fetcher are shared. Containers never hold R2 credentials; writes go through a gateway that verifies hashes and signs manifests.
10. **Billing:** meter from boat's per-sandbox usage endpoint (`seconds`, `dollars` at list price) reconciled with webhook events; bill list price plus a visible markup (default 20%). The 8-box, 30-minute swarm costs $0.144 at boat list price.

## 1. How vibestack uses remote boxes today

Read from `vibestack/.agents/skills/remote/SKILL.md`, `README.md`, `CONTRIBUTING.md` and `packages/vibestack/src/remote/` (`boat.ts`, `provider.ts`, `client.ts`, `cli.ts`).

| Concern | Today |
|---|---|
| Unit | One boat sandbox per git worktree, created by the worktree's first command (`boat new --type T --name "vs <dir> <key>" --ttl S [--from <template>] --json`) |
| Provider seam | `Provider` in `ssh.ts`/`provider.ts`: `acquire`, `recover`, `keepAlive`, `list`, `stop`, `destroy`, `saveTemplate`. Two implementations: `boat` and an SSH `pool` of always-on boxes. Everything after the SSH endpoint is provider-independent (`box.ts`) |
| Sizing | `boatTypeFor`: smallest type whose RAM is at least 1.25x the largest command's `memoryGb`; steps down when the plan refuses a type. Types: `small` 2/4, `default` 4/8, `large` 8/16, `xlarge` 16/32 (vCPU/GB) |
| Idle | boat's TTL counts from the last start or extend, not from idleness. vibestack sets TTL to `idleMinutes` (default 10) and calls `boat extend` when a third of it has passed while runs last |
| Resume | `boat resume <id> [--type bigger]`, wait out `...ing` states up to 180 s, `boat ssh <id> true` to authorize the key, re-pin the host key (it changes on every resume) |
| Warm start | After a repository's first setup, `boat snapshot <id> vs-<repoKey>` saves a template; later worktrees pass `--from` |
| Sync | Worktree snapshotted as a git commit with a private index, pushed over one multiplexed SSH connection; outputs (`gen/**`) come back; files over 50 MB stay local |
| Setup / provision | `pnpm install --frozen-lockfile --prefer-offline` when `setupInputs` change; provision once per boot: Dafny + Z3, Playwright Chromium, Quint evaluator |
| Cache | `~/.config/vibestack/turbo-cache.json` is copied to each box, so boxes share the private Cloudflare/R2 Turbo remote cache with the laptop and CI. CI: pull requests read the shared cache, only branch pushes get the publishing credential; the pnpm store cache holds public packages only |
| Memory | Each run in a systemd user scope capped at its limit; admission by reserved memory |
| GC | `gc` deletes sandboxes whose worktree is gone and lists `vs ...` sandboxes this machine has no record of; `gc --yes` deletes those. State is local files (`~/.cache/vibestack/remote`) |
| Auth | The `boat` CLI's browser login on the developer's machine; SSH key `~/.ssh/ascii_box_ed25519`, user `user` |

What VibeCloud must change: the creator is a server, not a laptop; identity is tenant/project/role, not a worktree path; state lives in a ledger, not local files; auth is an org API key, not a browser login; and the agent harness itself runs in the box.

## 2. boat.dev

| Topic | Finding | Source |
|---|---|---|
| What | Persistent Ubuntu 24.04 x86_64 VMs for agents: SSH, Docker, public IPv6 + outbound IPv4, 1080p60 desktop stream, Chrome, VS Code, gh, Rust, Node, Bun preinstalled | https://boat.dev |
| Who | Dedale AI, Corp. (Delaware); YC Fall 2026; founders Anicet Nougaret (CEO) and Kirill (CTO); team of 3; Paris; support at ascii.dev (formerly "Box") | https://boat.dev/terms, https://www.ycombinator.com/companies/boat |
| Compute price | `small` 2/4/51 GB $0.018/h; `default` 4/8/51 GB $0.036/h; `large` 8/16/111 GB $0.072/h; `xlarge` 16/32/251 GB $0.200/h. Per second, only while running. No GPU. No egress charge | https://docs.boat.dev/pricing.md |
| Plans | $20: 100 concurrent, 12/60/200 starts per min/hour/day, 555 h included, 10 saved snapshots. $100: 300, 30/210/840, 2,777 h, 50. $500: 1,000, 65/420/1,680, 13,888 h, 250. $2,000: 2,000, 90/600/2,400, 55,555 h, 1,000. Custom above. Included time does not roll over. Trial: 7 days, 25 h, 2 concurrent | same |
| Seats | A seat costs the plan price. On $2,000 each seat adds full limits; below it each adds 20%, never past the next plan. Included time, starts and concurrency pool across the org | https://docs.boat.dev/organizations/seats-and-limits.md |
| Starts | Create, fork and resume each count as one start. Extra starts $0.03 (to 1.5x included), $0.05 (to 2x), $0.07 (to 6x), then refused; per-minute maximum is 3x. Extra-start invoice cap per seat per month: $80 / $400 / $1,500 | https://docs.boat.dev/limits.md |
| Storage | Stopped disk kept at least 14 days (cleanup job currently report-only). Automatic snapshots free. Saved snapshots beyond the included count $0.056/day each ($1.68 per 30 days) | pricing, https://docs.boat.dev/snapshots/templates.md |
| Snapshot content | Changed disk only. Memory, hand-started processes and open ports are not saved; enabled systemd services and running Docker containers restart. A resume within 10 minutes of a stop usually lands on the same machine | https://docs.boat.dev/snapshots/whats-saved.md |
| Start and resume time | "A few seconds, whatever the size of the disk" for resume, fork and deploy from a saved snapshot. Files are visible at `ready` and hydrate lazily; a read of a file not yet downloaded fetches it first. No numeric create time published | https://docs.boat.dev/readiness.md |
| Auto-stop | Fixed deadline, default 1 h, maximum 30 days or off; only a running agent prompt moves it; `extend` sets now + TTL. Stop typically within about 5 s | https://docs.boat.dev/long-running-tasks/auto-stop.md |
| KVM | "Every sandbox has nested virtualization", `/dev/kvm` present; Android 14 emulator documented, boots in about 25 s, needs `default` or bigger | https://docs.boat.dev/machines/virtualization.md, https://docs.boat.dev/ci.md |
| API / SDK | HTTP API `https://boat.dev/api/v1`, bearer key; `@boatdev/sdk` (TypeScript, fetch-based, Node 18+), Python SDK, CLI. Idempotency keys on create and fork. 10,000 requests per 60 s per IP. Workers compatibility of the SDK not stated | https://docs.boat.dev/sdks/typescript.md, limits |
| Auth for platforms | One account or org API key on your backend. Keys have actions (`sandbox.create`, `exec`, `ssh`, `snapshot.write`, `account.admin`, ...) and can be restricted to a set of sandboxes or environments; TTL 30 days default, 365 max, or never. No sub-accounts. End users must never receive your login or keys | https://docs.boat.dev/api-keys/scopes.md, terms TOS-8 |
| Tenant safety | Create with `noEnv: true` or from an environment made `--safe-for-third-parties true`: the sandbox gets none of the account's secrets and cannot act on the account. Network policy: outbound deny/allowlist, inbound `boat-only`. One sandbox per end user recommended; `user` has passwordless sudo | https://docs.boat.dev/platform-guide.md, https://docs.boat.dev/network-policy/untrusted-code.md, https://docs.boat.dev/security.md |
| Usage attribution | `GET /sandboxes/{id}/usage?since=&until=` returns `seconds` (multiplier applied), `dollars` at list price, `secondsPerDollar`, `running`. Per sandbox only: no filter by label, name or key. Per-member caps exist for org members only | https://docs.boat.dev/api/reference/sandboxes/get-sandbox-usage.md |
| Events | Webhooks `sandbox.ready`, `hydrated`, `error`, `archived` (= stopped), `degraded`, `recovered`; HMAC-SHA256 signed; 8 attempts; at most 10 endpoints per account | https://docs.boat.dev/webhooks.md |
| Networking | `https://<subdomain>-<port>.on.boat.dev`, up to 50 ports, token-protected by default (`_token`, 7-day cookie), `--public` to open. HTTPS and WebSockets only; no custom domains (front it with your own proxy). Raw ports by IP, which changes on resume; some boxes are IPv6-only | https://docs.boat.dev/hosting.md |
| Desktop / computer use | Moonlight (WebRTC) stream 1920x1080 at 60 fps, browser-only view, MP4 recording; integrated agents drive it with `computer` tools. Not available on network-restricted untrusted sandboxes | https://docs.boat.dev/desktop-streaming.md |
| Agents | Eight harnesses on every sandbox: Claude Code, Codex, pi, OpenCode, Prime Agent, Kimi Code, Mistral Vibe, Antigravity CLI; `boat prompt --provider`. Grok is a model in pi, not a harness. Grok Build is not listed | https://docs.boat.dev/integrated-agents/harnesses-and-models.md |
| AI credentials proxy | Keeps Claude, ChatGPT and Grok sign-ins and API keys out of the sandbox; $1 per UTC day on + $1 per 1,000 proxied requests; per-sandbox token usage and blocking. Gemini, Bedrock and Kimi sign-in are not proxied and are withheld while it is on | https://docs.boat.dev/ai-credentials.md |
| CI | `runs-on: boat` GitHub App runners, fresh sandbox per job, `runs-on: boat-large/from=ci-base` starts from a saved snapshot; jobs up to 6 h | https://docs.boat.dev/ci.md |
| Regions | Germany, Finland, France. No US or Asia region. Snapshot copies can be stored outside the EU | https://boat.dev, https://docs.boat.dev/compliance.md |
| Reliability | No SLA ("as is"); liability capped at the greater of $100 or three months of fees; 99.95% historical sandbox uptime claimed; SOC 2 in progress; boat may suspend or delete accounts without notice | terms TOS-11/14/15, compliance |
| Reselling | TOS-8: you may build a product on boat, give End Users their own sandboxes and charge them, without approval. TOS-6: no selling boat "as a plain sandbox, virtual machine, or compute offering" without approval, no crypto mining. TOS-2: keys and accounts cannot be shared or resold. Effective 2026-10-12 | https://boat.dev/terms |

Consequences for VibeCloud:

- A swarm box hibernates to disk only. The harness must resume from its on-disk transcript (`claude --resume`, Codex session files) or run as a systemd service; nothing in memory survives.
- "Always-on /swarm" is a product behaviour, not eight boxes burning 24/7: eight `default` boxes always on cost 8 x $25.92 = $207/month at list price. Run boxes while there is work and hibernate between.
- Starts cap the scale before hours do. The $2,000 plan includes 2,400 starts a day per seat: 300 eight-box swarm launches. Overage runs to 14,400 a day at $0.03 to $0.07 each.
- Saved snapshots cap per-project templates: 1,000 included on the $2,000 plan, $1.68 per month each beyond.
- EU-only regions put 80 to 150 ms (**UNVERIFIED**) between a US user and a dev-server preview, and fix where customer code rests.

## 3. Comparison

Normalised cost is for one 4 vCPU / 8 GiB container-hour at list price. "Active CPU" providers bill CPU only while it is used; both ends are shown.

| Provider | $/vCPU-h | $/GiB-h | Storage | Billing increment | Cold start | Snapshot resume | Max size | KVM | Reseller-friendly | 4 vCPU/8 GiB per hour | Source | Date |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| **boat.dev** | bundled: $0.009 (`default`), $0.0125 (`xlarge`) | bundled (2 GB per vCPU) | disk included; saved snapshots $0.056/day beyond plan count | 1 s | "seconds" (no number) | "a few seconds" at any disk size; disk only | 16 vCPU / 32 GB / 251 GB; no GPU | Yes, every sandbox | Yes for products (TOS-8); not as plain compute (TOS-6) | **$0.036** | https://docs.boat.dev/pricing.md | 2026-12-02 |
| **Cloudflare Containers / Sandbox SDK** | $0.072 (active CPU only) | $0.009 (provisioned) | disk $0.000252/GB-h; snapshots free in beta | 10 ms | "often 1-3 s" | not published; disk is ephemeral, snapshots in public beta, R2 squashfs backups mount as COW overlay | 4 vCPU / 12 GiB / 20 GB (raisable on request) | Not documented (**UNVERIFIED**: assume no) | Self-serve §2.2.1(a) forbids selling access to third parties; needs Enterprise terms | $0.36 at 100% CPU, $0.15 at 25% (8 GiB custom type, **UNVERIFIED** that 4 vCPU/8 GiB is allowed); `standard-4` (12 GiB) $0.40 / $0.19 | https://developers.cloudflare.com/containers/pricing/ (modified 2026-11-13), https://developers.cloudflare.com/containers/platform-details/limits/, https://developers.cloudflare.com/containers/faq/ | 2026-12-02 |
| **E2B** | $0.0504 | $0.0162 | disk free (10 GiB Hobby, 20 GiB Pro) | per second (rate is per second; increment not stated) | ~150 ms claimed (**UNVERIFIED**) | pause ~4 s per GiB RAM, resume ~1 s; memory + disk; kept indefinitely | 8 vCPU / 8 GiB (more on request); Pro $150/mo, 100 concurrent | **UNVERIFIED** (not documented) | No: resale and third-party apps need written consent | $0.331 | https://e2b.dev/pricing, https://docs.e2b.dev/sandbox/persistence, https://e2b.dev/terms | 2026-12-02 |
| **Daytona** | $0.0504 | $0.0162 | $0.000108/GiB-h after 5 GiB; stopped bills disk only; archived free | per second | "<90 ms" containers (claim) | VM sandboxes pause with memory; time not published | default org max 4 vCPU / 8 GiB / 10 GiB per sandbox; GPUs to 8 | Yes on Linux VM sandboxes, enabled per org by support | No: "internal business purposes", no resale (Terms §7) | $0.331 | https://www.daytona.io/pricing, https://www.daytona.io/docs/en/sandboxes/, https://www.daytona.io/docs/en/billing/, https://www.daytona.io/terms-of-service | 2026-12-02 |
| **Modal Sandboxes** | $0.0710 (= $0.1419 per physical core-h, 3x non-preemptible rate) | $0.0240 | volumes $0.09/GiB-mo after 1 TiB free | 1 s, max(request, actual) | not published | filesystem snapshots 30-day default; memory snapshots alpha, 7 days | not published; GPUs available; 24 h max timeout | Not documented (VM runtime exists; **UNVERIFIED**) | Terms not checked (**UNVERIFIED**) | $0.476 (2 physical cores) to $0.760 (4 cores, boat's reading) | https://modal.com/pricing, https://modal.com/docs/guide/sandboxes, https://modal.com/docs/guide/sandbox-snapshots | 2026-12-02 |
| **Fly Machines** | performance: $0.0458 with 2 GB (from $33.00 per 30 days for performance-1x 2 GB) | extra RAM $0.0083 ($6/GB-mo) | volumes $0.15/GB-mo; stopped rootfs $0.15/GB-mo; snapshots $0.08/GB-mo | 1 s | not published on the pricing or states page (**UNVERIFIED**: sub-second for stopped Machines) | `suspended` keeps memory and disk; time not published | not on pricing page (**UNVERIFIED**) | **UNVERIFIED** (assume no) | Terms not checked (**UNVERIFIED**) | $0.183 performance-4x 8 GB (**UNVERIFIED**: derived, preset table did not render) | https://docs.fly.io/about/pricing, https://docs.fly.io/machines/machine-states | 2026-12-02 |
| **Fly Sprites** | $0.0385 (CPU used) | $0.021875 | hot $0.000683/GB-h (~$0.50/GB-mo), cold $0.000027/GB-h (~$0.02/GB-mo) | hourly on actual usage | not published | checkpoint ~1 s live; restore "quick"; sleeps within seconds of idle, wakes on request | 100 GB disk; vCPU/RAM max not stated | **UNVERIFIED** | Terms not checked (**UNVERIFIED**) | $0.329 at 100% CPU, $0.214 at 25% | https://fly.io/sprites/ | 2026-12-02 |
| **Vercel Sandbox** | $0.128 (active CPU) | $0.0212 (provisioned, 1-minute minimum) | snapshots $0.08/GB-mo; drives $0.05/GB-mo; 64 GB ephemeral NVMe | CPU by use; memory 1 min minimum; $0.60 per 1M creations | not published | filesystem snapshot on stop (persistent sandboxes default); expire 30 days after last use | Pro 8 vCPU / 16 GB; Enterprise 32 / 64 GB; 24 h session; 10,000 concurrent | **UNVERIFIED** | Terms not checked (**UNVERIFIED**) | $0.68 at 100% CPU, $0.22 at 10% | https://vercel.com/docs/sandbox/pricing (updated 2026-09-10), https://vercel.com/docs/sandbox/concepts/snapshots | 2026-12-02 |
| **Runloop** | $0.108 | $0.0252 | devbox $0.000342/GB-h; snapshots $0.000072/GB-h | 1 s | "10 GB image startup in <2 s" (claim) | suspend bills storage only; time not published | not published; Pro $250/mo | Not mentioned (**UNVERIFIED**) | Terms not checked (**UNVERIFIED**) | $0.634 | https://www.runloop.ai/pricing, https://www.runloop.ai/ | 2026-12-02 |
| **Morph Cloud** | 1 MCU = $0.05 = 1 vCPU-h + 4 GB RAM-h + 16 GB disk-h; billed on the largest dimension | in MCU | in MCU; snapshots 5 TB-h per MCU | hourly in MCUs | "seconds" (claim) | branching from snapshots; time not on the pages read (**UNVERIFIED**) | Developer 64 vCPU / 256 GB; Team 256 / 1,024 GB | **UNVERIFIED** | Terms not checked (**UNVERIFIED**) | $0.20 | https://cloud.morph.so/web/pricing | 2026-12-02 |
| **Blaxel** | included in memory price | $0.0414 ($0.0000115/GB-s) | snapshots $0.20/GB-mo; volumes $0.12/GB-mo | per second | not published | ~25 ms from standby; scales to zero after ~5 s idle | 256 GB RAM (Custom plan) | **UNVERIFIED** | Terms not checked (**UNVERIFIED**) | $0.331 | https://blaxel.ai/pricing | 2026-12-02 |
| **Northflank** | $0.01667 | $0.00833 | NVMe $0.11657/GiB-mo; ephemeral free | 1 s | not published | not published | estimator to 32 vCPU / 488 GB; GPUs; BYOC $0.02083/node vCPU-h | **UNVERIFIED** (microVM + gVisor sandboxing listed) | Terms not checked (**UNVERIFIED**); BYOC suits platforms | $0.133 | https://northflank.com/pricing | 2026-12-02 |
| **CodeSandbox SDK (Together)** | legacy: credits at $0.01486; Micro 20 credits/h | in credits | not read | not read | not read | hibernation; times **UNVERIFIED** | new Together SDK: 0.1-16 cores, 1-8 GB per core, pricing by sales | **UNVERIFIED** | Terms not checked (**UNVERIFIED**) | ~$0.297 (**UNVERIFIED**: pricing pages returned 403; from search snippets, size mapping assumed) | https://codesandbox.io/docs/sdk/pricing (403), https://docs.together.ai/docs/together-code-sandbox.md | 2026-12-02 |
| **Freestyle** | $0.04032 | $0.0129 | $0.000086/GiB-h | not stated | "65 ms" (claim) | pause/resume and live clone with memory (claim); times not published | Pro 32 vCPU / 64 GiB / 256 GiB, 400 concurrent ($500/mo); Hobby 8 / 16 / 64, 40 concurrent ($50/mo) | Yes: nested virtualization listed | Terms not checked (**UNVERIFIED**) | $0.265 | https://www.freestyle.sh/pricing, https://www.freestyle.sh/ | 2026-12-02 |
| **GitHub Codespaces** | $0.09 per core-h | bundled (RAM per size **UNVERIFIED**) | $0.07/GB-mo | not stated | tens of seconds (**UNVERIFIED**) | stop/start keeps disk; 30 min default idle timeout, 240 max | 32-core $2.88/h | **UNVERIFIED** | A per-user developer product, not a platform API | $0.36 (4-core) | https://docs.github.com/en/billing/concepts/product-billing/github-codespaces | 2026-12-02 |

Also seen: Hyperbrowser sells sandboxes at $0.045/vCPU-h and $0.015/GiB-h ($0.30 for 4/8), https://www.hyperbrowser.ai/pricing.

Reading the table:

- boat is the cheapest by a wide margin and the only one that combines KVM, a desktop, per-second billing and terms that name this use case.
- Northflank ($0.133) and Morph ($0.20) are the next cheapest; Freestyle ($0.265) is the cheapest alternative with documented nested virtualization and published per-VM maxima.
- Active-CPU billing (Cloudflare, Vercel, Sprites) only wins when a box mostly waits on a model. A vibestack `check` (Quint, Dafny, Vitest, Playwright) pins its CPUs.
- Memory snapshots (E2B, Daytona VM, Freestyle, Fly suspend, Modal alpha) keep a harness process alive across a pause. boat does not; plan for disk-only resume everywhere so the abstraction holds on every provider.

## 4. Warm versus cold

What makes a container productive, slowest first:

| Step on a bare box | Time (**UNVERIFIED** estimates unless cited) | Removed by |
|---|---|---|
| Provision Dafny + Z3, JDK, Quint evaluator, Playwright Chromium with OS deps | 1 to 4 min | toolchain template |
| Clone repository history | 5 to 60 s | project template, or shallow fetch |
| `pnpm install` cold (network) | 30 to 120 s | store or `node_modules` cache |
| First `turbo` build and `check` | minutes | Turbo remote cache, `.spec-cache` |
| VM create and boot | seconds (boat: "a few seconds"; Cloudflare: "often 1-3 s") | warm pool |

Techniques:

- **Prewarmed pool.** Keeps running boxes ready; removes boot and hydration. Costs idle hours, and on boat each pool refill is a start. Worth it only where a person is waiting.
- **Disk snapshot / template** (boat saved snapshot, Vercel snapshot, Daytona snapshot, Modal filesystem snapshot). boat's are lazily hydrated: files are visible at `ready` and a read of a not-yet-downloaded file fetches it first, so start time is "about the same whatever the snapshot holds" (https://docs.boat.dev/readiness.md). The first full read of a large `node_modules` still pays for the download; boat records a startup list of the first 20,000 paths to prefetch.
- **Memory checkpoint** (Firecracker snapshot: guest memory file + VM state, restored through a `MAP_PRIVATE` mapping so pages load on demand; https://github.com/firecracker-microvm/firecracker/blob/main/docs/snapshotting/snapshot-support.md). Fastest resume and keeps processes, but cloning one snapshot many times duplicates entropy, tokens and identifiers unless the guest reseeds (VMGenID, Linux 5.18+), connections drop, and restore needs matching hardware. Not available on boat.
- **Image layering.** Order layers by churn: OS, toolchain, dependencies, source. Applies to Cloudflare Containers images (image size limited to instance disk, 50 GB total image storage).
- **Lazy-loading filesystems** (eStargz, SOCI, Nydus, or a squashfs/EROFS image mounted read-only with an overlay). Start reads only what is touched. Cloudflare's Sandbox SDK ships this shape: `createBackup` writes a squashfs to R2 and `restoreBackup` mounts it as a copy-on-write overlay, lost on sleep (https://developers.cloudflare.com/sandbox/guides/backup-restore/).

Restoring a 2 GB `node_modules` (about 600 MB compressed, 100k to 300k files; all **UNVERIFIED** estimates, measure before committing):

| Method | Time to usable | Notes |
|---|---|---|
| Baked into the box's snapshot (boat `--from`) | 0 s extra beyond resume; first cold reads fetch lazily | best where the provider has snapshots |
| squashfs from R2, downloaded then loop-mounted with overlayfs | 3 to 8 s (download at 100 to 300 MB/s) + under 1 s mount | best on ephemeral-disk providers; read-only lower layer suits pnpm's symlink layout |
| `tar.zst` from R2 extracted to disk | 15 to 45 s; dominated by creating small files, not by download | simplest; works everywhere |
| pnpm store tarball from R2, then `pnpm install --frozen-lockfile --offline` | 20 to 60 s (extract store, then hardlink) | tolerates lockfile drift; nearest-key fallback |
| R2 bucket FUSE-mounted (s3fs) as `node_modules` | start 0 s, every file open is a network round trip | do not: Cloudflare warns mounted buckets are slower than local disk and says to copy hot files local |
| Network `pnpm install` | 30 to 120 s | the miss path |

pnpm store sharing, from pnpm's docs:

- "The store should be always on the same disk on which installation is happening"; from another disk pnpm copies instead of hard-linking (https://pnpm.io/settings/store). So never point `storeDir` at a network or FUSE mount: restore the store onto the box's own filesystem.
- `packageImportMethod: auto` hardlinks on Linux; `clone` needs a copy-on-write filesystem such as btrfs (https://pnpm.io/settings/node-modules).
- `enableGlobalVirtualStore` makes `node_modules` symlinks into `<store>/links`, shared by projects on one box. It fits one box hosting several worktrees of a project (vibestack's layout); pnpm notes it may slow installs where caches are absent.
- "Only cache pnpm's store and cache directories in locations writable by trusted jobs" (https://pnpm.io/continuous-integration). Cache the metadata cache (`pnpm cache path`) as well.
- A read-through registry mirror is the safe way to share public packages across tenants: tarballs are verified against the lockfile's integrity hash, and only the mirror writes.

Turborepo remote cache protocol (https://turborepo.dev/docs/core-concepts/remote-caching, https://turborepo.dev/api/remote-cache-spec):

- Bearer-token HTTP API, `v8` endpoints: `GET /artifacts/status`, `HEAD|GET|PUT /artifacts/{hash}`, `POST /artifacts` (batch query), `POST /artifacts/events`; `teamId` or `slug` query parameters; `PUT` requires `Content-Length` and accepts `x-artifact-duration`, `x-artifact-tag`, `x-artifact-sha`.
- With `remoteCache.signature: true` and `TURBO_REMOTE_CACHE_SIGNATURE_KEY`, turbo signs artifacts with HMAC-SHA256 before upload and treats any artifact that fails verification as a miss.
- Logs are artifacts: anything a task prints is shared with every reader of the cache.

## 5. Browser use and computer use

| Option | Price | Notes | Source |
|---|---|---|---|
| Chrome inside a boat box | $0.018/h (`small`) to $0.036/h | Chrome and a desktop are preinstalled; 1080p60 stream via `boat desktop <id>` (URL valid 10 min to open), browser-only view, MP4 recording; agents use built-in `computer` tools | https://docs.boat.dev/desktop-streaming.md |
| Cloudflare Browser Run (Browser Rendering) | $0.09 per browser-hour after 10 h/month; 10 concurrent included, $2.00 per extra concurrent (monthly average of daily peaks) | Puppeteer, Playwright, CDP from a Worker; no desktop | https://developers.cloudflare.com/browser-rendering/pricing/ (modified 2026-11-20) |
| Browserbase | Developer $20/mo with 100 h then $0.12/h, 25 concurrent; Startup $99/mo with 500 h then $0.10/h, 100 concurrent; proxies $10 to $12/GB | stealth, session replay | https://www.browserbase.com/pricing |
| Steel | Launch $0.10/h, 10 concurrent, 15 min sessions; Scale $250/mo, $0.08/h, 100 concurrent, 1 h sessions | | https://steel.dev/pricing |
| Hyperbrowser | $0.10/h; Startup $30/mo, 25 concurrent; agents $0.02 per step | | https://www.hyperbrowser.ai/pricing |
| E2B Desktop | sandbox rates ($0.0504/vCPU-h + $0.0162/GiB-h) | Ubuntu 22.04 + XFCE, VNC stream, `@e2b/desktop` with click, type, screenshot | https://docs.e2b.dev/desktop |
| Daytona computer use | sandbox rates; Windows $0.0858/vCPU-h, macOS $0.0082/core-h | Xvfb + xfce4 + x11vnc + noVNC; mouse, keyboard, screenshot, recording, accessibility tree; Linux and Windows, macOS on Apple silicon | https://www.daytona.io/docs/en/computer-use/, https://www.daytona.io/pricing |

A browser in a boat `small` box costs a fifth of a hosted browser-hour and sits next to the code under test. Use it for Playwright, Bombadil exploration and computer use. Use Browser Run for stateless jobs a Worker starts (screenshots, link checks, previews of deployed apps). On providers without a built-in desktop, the portable stack is Xvfb + a light window manager + x11vnc + noVNC, about 300 to 500 MB of image (**UNVERIFIED**).

Gaps: the Android emulator needs KVM (boat yes; Daytona Linux VM on request; Freestyle claims it). iOS Simulator needs macOS; of the providers read only Daytona lists macOS sandboxes. CocoaPods caching therefore has no home on the primary provider.

## 6. Recommendation

### Providers

- **Primary: boat.dev**, on one organization. Start on the $500 plan (1,000 concurrent, 1,680 starts/day, $500 of included time) and move to $2,000 seats as start counts demand; each $2,000 seat adds 2,000 concurrent and 2,400 starts/day.
- **Control plane, cache, browser tier: Cloudflare.** Workers for the API, one Durable Object per container for the state machine and alarms, D1 or DO SQLite for the ledger, R2 for the cache, Queues for metering events, Browser Run for stateless browser work.
- **Fallback A: Cloudflare Containers** (Sandbox SDK) for jobs that fit 4 vCPU / 12 GiB / 20 GB and need no KVM: lint, typecheck, small test shards, preview servers for US users. Disk is ephemeral, so these always restore from R2.
- **Fallback B: SSH pool** (vibestack's existing `pool` provider) on dedicated hosts VibeCloud rents, for boat outages and for tenants who need a region boat lacks. It is always on, so it is capacity, not elasticity.
- **Second source to qualify:** Freestyle (KVM, 32 vCPU / 64 GiB on Pro) or Northflank (cheapest after boat, BYOC). Read their terms first. E2B and Daytona are out unless they grant resale in writing.

### The container abstraction

One record per container, owned by a Durable Object:

```
Container {
  id, tenantId, projectId
  role: "swarm" | "goal" | "ci" | "build" | "test" | "dev" | "browser" | "desktop"
  provider: "boat" | "cloudflare" | "ssh"      providerId
  size: { vcpu, memoryGb, diskGb }             needs: { kvm, desktop, docker }
  state: cold | provisioning | warm | busy | idle | hibernated | destroyed
  templateKey   leaseId   lastActivityAt   ttlDeadline   startedAt
  meter: { billedSeconds, listDollars, lastReconciledAt }
}
```

Provider interface, kept the shape of vibestack's `Provider`: `create(spec, template?)`, `wake(id)`, `extend(id, ttl)`, `hibernate(id)`, `destroy(id)`, `list()`, `usage(id, since, until)`, `saveTemplate(id, key)`, `exec`/`endpoint(id)`, `expose(id, port)`, `desktop(id)`. Capabilities (`kvm`, `desktop`, `memorySnapshot`, `persistentDisk`, `maxSize`) are data on the provider, and placement filters on them.

| Transition | Trigger | boat call | Default |
|---|---|---|---|
| cold -> provisioning | a job or session needs a box and no warm or hibernated one fits | `create` with `from` = project template, else toolchain template; `noEnv`; idempotency key = container id | timeout 120 s, then one retry, then fall back |
| provisioning -> warm | `sandbox.ready` webhook (or poll); cache restore finished; `doctor` passes | | target p50 10 s from template (**UNVERIFIED** until measured) |
| warm -> busy | a lease is taken | `extend` | lease heartbeat every 60 s |
| busy -> idle | lease released or heartbeat missed for 4 min (vibestack's client-gone rule) | | |
| idle -> busy | new lease | `extend` | |
| idle -> hibernated | idle timeout | `stop` | 10 min; swarm and CI workers 5 min; dev servers and desktops 30 min |
| hibernated -> provisioning | new lease | `resume` (optionally a larger `type`) | |
| hibernated -> destroyed | retention | `delete` | 7 days without a lease; before day 13 save a template if the project had activity in the last 30 days |
| any -> destroyed | project deleted, tenant over hard budget and unpaid, CI or one-shot job finished | `delete` | CI and one-shot: at job end |

Rules and numbers:

- **TTL.** Set the provider TTL to 3x the idle timeout and extend when a third has passed, as vibestack does. A control-plane crash then stops boxes by itself within 30 minutes.
- **Start budget.** Track starts against the plan's minute, hour and day windows. Above 70% of the day's included starts, double idle timeouts (an idle `default` hour is $0.036, an extra start $0.03 to $0.07) and refill pools from idle boxes instead of forks. Above 100%, queue non-interactive work.
- **Warm pool.** Per project: 1 warm box while a person or a `/goal` run has been active in the last 15 minutes, 0 otherwise; raise to `min(4, ceil(0.25 x peak concurrent boxes in the last hour))` during a swarm. Global: 5 boxes from the current toolchain template (cost 5 x $0.036 x 24 = $4.32/day), sized up to 10% of the trailing-hour p95 of creates per minute x 60 s. Pool boxes older than 30 minutes or built from a superseded template are destroyed.
- **Sizing.** Default `default` (4 vCPU / 8 GB), matching vibestack's `memoryGb` 6 with 25% headroom; `large` when a command asks for more than 6.4 GB; `small` for browser-only and watcher boxes; `xlarge` only on request. Swarm default 8 boxes, tenant cap 16 until raised.
- **Budgets.** Per tenant: soft cap alerts at 50%, 80%, 100%; at the hard cap (default 2x soft) hibernate everything and refuse new leases. boat has no per-tenant cap, so the ledger enforces it.
- **GC.** Every 5 minutes reconcile `provider.list()` with the ledger. A provider box with no ledger record: stop it once it is 15 minutes old, delete it after 24 hours stopped. A ledger record whose box is gone: mark destroyed and close its meter. Never stop a box that holds a live lease. Saved templates unused for 14 days are deleted (the R2 cache rebuilds them). Deletion of user data follows only an explicit user action or the 7-day rule above; boat's advice is to tie permanent deletion to "delete my project", never to an idle timeout.
- **Metering.** Open a meter interval on `sandbox.ready`, close it on `sandbox.archived`; every 5 minutes and at close, read `GET /sandboxes/{id}/usage` and store `seconds` and `dollars`. Bill the tenant `dollars x (1 + markup)`, default markup 20%, shown on the invoice next to the provider's list price. Plan-included hours and wallet bonuses are VibeCloud's margin, not the tenant's line item. Starts beyond the included count, saved templates beyond the included count ($0.056/day) and the AI proxy ($1/day + $1 per 1,000 requests) are separate pass-through lines.
- **Harness state.** Run each harness under systemd inside the box with its session directory on disk, so hibernation and resume are a restart with `--resume`, on any provider.

## 7. Cache design on R2

### Buckets and keys

Two buckets per region, located next to the compute (EU for boat): `vc-cache-private-<region>` and `vc-cache-public-<region>`. Containers never hold R2 credentials; they call a cache gateway Worker with a short-lived token and get presigned URLs for large bodies.

```
private:  t/<tenantId>/p/<projectId>/<kind>/<platform>/<toolchain>/<key>
public:   pub/<kind>/<platform>/<toolchain>/<contentSha256>
platform  = linux-x64-ubuntu24.04        (os-arch-libc/distro)
toolchain = the versions that change the bytes of that kind
```

| Kind | Scope | Key | Format | TTL (since last hit) |
|---|---|---|---|---|
| `turbo` | private | Turbo's own task hash, namespaced by `teamId` = project | turbo artifact, HMAC-signed by turbo | 14 days |
| `pnpm-store` | private | `pnpm<major>/<sha256(pnpm-lock.yaml)>`, with a per-project `latest` pointer for nearest-key fallback | `tar.zst` of store + metadata cache | 30 days |
| `node-modules` | private | `node<abi>-pnpm<version>/<sha256(setupInputs)>` where `setupInputs` is vibestack's list: lockfile, `pnpm-workspace.yaml`, every `package.json`, `.npmrc`, `patches/**` | squashfs, zstd | 14 days |
| `spec-cache` | private | `quint<v>-dafny<v>-z3<v>-vibestack<v>/<entry name>`; entries are already "named by the tools and inputs that produced" them | per-entry files or one `tar.zst` per package | 30 days |
| `gradle` | private | `gradle<v>-jdk<v>/<sha256(wrapper properties + lockfiles + version catalogs)>` | `tar.zst` of `~/.gradle/caches` (no daemon, no lock files) | 14 days |
| `cocoapods` | private | `xcode<v>-pods<v>/<sha256(Podfile.lock)>` | `tar.zst` | 14 days; macOS providers only |
| `template` | private | same key as `node-modules`; value is the provider's saved-snapshot name | pointer record | 14 days, then the snapshot is deleted |
| `npm` | public | `sha512` integrity from registry metadata | registry tarball, written only by the mirror | 180 days |
| `playwright` | public | `<browser>-<revision>` | `tar.zst` of the `PLAYWRIGHT_BROWSERS_PATH` entry | pinned while any lockfile on the platform references it, then 90 days |
| `toolchain` | public | `dafny-<v>`, `z3-<v>`, `quint-evaluator-<v>`, `temurin-<v>`, `node-<v>` | upstream archive, checksum pinned in VibeCloud's own manifest | pinned |

Playwright facts used: browsers live in `~/.cache/ms-playwright` on Linux, `PLAYWRIGHT_BROWSERS_PATH` moves them, `PLAYWRIGHT_DOWNLOAD_HOST` points downloads at a mirror, Chromium is about 281 MB, and `--only-shell` skips full Chromium for headless runs (https://playwright.dev/docs/browsers). OS dependencies from `--with-deps` are apt packages and belong in the toolchain template, not the cache.

### Restore order

1. **Template hit.** If the project has a saved snapshot whose key equals the current `node-modules` key, create from it and skip to step 6. This is the normal path on boat.
2. **Toolchain.** Otherwise create from the shared toolchain template (Node 26, pnpm 10, Dafny + Z3, JDK, Quint evaluator, Playwright OS deps; no tenant data). On a provider with no templates, fetch `pub/toolchain/*` in parallel.
3. **Dependencies.** Exact `node-modules` squashfs: mount read-only under an overlay. Miss: exact `pnpm-store`, then the project's `latest` store, then `pnpm install --frozen-lockfile --prefer-offline` through the registry mirror.
4. **Browsers.** `pub/playwright/<revision>` into `PLAYWRIGHT_BROWSERS_PATH`, only when the lockfile has Playwright.
5. **Proof results.** `spec-cache` entries for the packages in the checkout.
6. **Turbo.** Nothing to restore: write `turbo-cache.json` (API URL, team, token) and let turbo pull per task.
7. **Save back.** After a successful setup on a trusted lease: upload what missed, and if step 1 missed, save the box as the project's template in the background (vibestack's `saveTemplateOnce`).

Steps 2 to 5 run in parallel with the repository fetch. Budget: 15 s to productive on a template hit, 60 s on a full R2 restore, both **UNVERIFIED** targets.

### Eviction

- R2 lifecycle rules act on object age, not last access, so the gateway records `lastHitAt` and size per object in the ledger and a daily job deletes by the TTLs above; a lifecycle rule at 2x the TTL is the backstop.
- Per-tenant quota: 20 GB default, least-recently-hit first when exceeded. R2 Standard is $0.015/GB-month, Class A $4.50 per million, Class B $0.36 per million, egress free (https://developers.cloudflare.com/r2/pricing/, modified 2026-10-30); 20 GB costs $0.30 a month. Do not use Infrequent Access: 30-day minimum and $0.01/GB retrieval.
- Templates: keep one per project (the newest key). Beyond the plan's included count each costs $0.056/day, so delete on the 14-day rule and rebuild from R2.

### Tenant isolation

- Private keys start with `t/<tenantId>/`; the gateway derives the prefix from the token, never from the request.
- The public bucket holds only bytes that a VibeCloud-run fetcher downloaded from a public upstream and verified against a hash that came from the upstream's metadata or VibeCloud's pinned manifest. Tenants read it; no tenant token can write it.
- Private registry packages (anything fetched with a tenant's npm token), build outputs, pnpm's side-effects cache, `node_modules` images, Turbo artifacts, proof results and templates are never shared across tenants.
- Secrets stay out of caches: `.env*` and `.dev.vars*` (vibestack's `include` set) are excluded from every archive and from templates; a template that held them is private to the project and deleted with it.
- Turbo logs are artifacts, so the per-project `teamId` is also the boundary for anything a task printed.

### Poisoning protections

- **Two trust levels per lease.** A trusted lease (default-branch CI, the project owner's own session) may write. An untrusted lease (pull requests from forks, agents working on unreviewed input, third-party code) reads the project's cache and writes only to `t/<tenant>/p/<project>/scratch/<leaseId>/`, which nothing else reads. This is vibestack's CI rule: "Pull requests read shared results; only branch pushes receive the publishing credential."
- **Content-addressed kinds** (`npm`, `playwright`, `toolchain`): the gateway rejects a body whose hash differs from its key.
- **Input-addressed kinds** (`node-modules`, `pnpm-store`, `spec-cache`, `gradle`): the gateway computes the body's SHA-256, and stores a manifest `{key, sha256, size, tenant, project, leaseId, commit, toolchain, createdAt}` signed with an Ed25519 key that only the gateway holds. A restore verifies the signature and the hash before mounting or extracting; a failure is a miss and an alert.
- **Turbo:** `signature: true` with a per-project `TURBO_REMOTE_CACHE_SIGNATURE_KEY`, injected only into trusted leases for writing; turbo itself drops artifacts that fail verification.
- **Tokens:** scoped to tenant, project, kinds and read or write; 15-minute life, refreshed over the lease heartbeat; presigned URLs live 5 minutes.
- **Proof results deserve the most care:** a forged `.spec-cache` entry makes a check pass that should not. Scheduled runs with a cold spec cache (vibestack's nightly "fresh verification results") bound how long a bad entry could survive.

## 8. Worked costs

Swarm: 8 containers x 4 vCPU x 8 GiB x 30 minutes = 4 container-hours, 16 vCPU-hours, 32 GiB-hours. List prices, compute only.

| Provider | Arithmetic | Cost | With 20% markup |
|---|---|---|---|
| boat (`default`) | 4 x $0.036 | **$0.144** | $0.173 |
| Northflank | 16 x 0.01667 + 32 x 0.00833 | $0.53 | $0.64 |
| Fly performance-4x 8 GB | 4 x $0.1833 (**UNVERIFIED**, derived) | $0.73 | $0.88 |
| Morph | 4 MCU/h x 4 h x $0.05 | $0.80 | $0.96 |
| Freestyle | 16 x 0.04032 + 32 x 0.0129 | $1.06 | $1.27 |
| CodeSandbox legacy Micro | 4 x $0.2972 (**UNVERIFIED**) | $1.19 | $1.43 |
| E2B | 16 x 0.0504 + 32 x 0.0162 | $1.32 | $1.59 |
| Daytona | same rates as E2B | $1.32 | $1.59 |
| Blaxel | 32 x 0.0414 | $1.32 | $1.59 |
| Fly Sprites | 100% CPU: 16 x 0.0385 + 32 x 0.021875 = $1.32; 25% CPU: $0.85 | $0.85 to $1.32 | $1.02 to $1.58 |
| GitHub Codespaces 4-core | 4 x $0.36 | $1.44 | $1.73 |
| Cloudflare Containers `standard-4` (12 GiB) | 100% CPU: 16 x 0.072 + 48 x 0.009 + 80 GB-h x 0.000252 = $1.60; 25% CPU: $0.74 | $0.74 to $1.60 | $0.89 to $1.92 |
| Modal Sandboxes | 4 x $0.476 (2 physical cores each); $3.04 if 4 cores each | $1.90 to $3.04 | $2.28 to $3.65 |
| Runloop | 16 x 0.108 + 32 x 0.0252 | $2.53 | $3.04 |
| Vercel Sandbox | 100% CPU: 16 x 0.128 + 32 x 0.0212 = $2.73; 10% CPU: $0.88 | $0.88 to $2.73 | $1.06 to $3.28 |

On boat the same swarm also spends 8 starts (free within the plan; $0.24 to $0.56 if every one were an extra start, more than the compute). Run eight hours a day for 22 days it is $50.69 a month at list price; always on, $207.36.

A 10-minute CI run on one 4 vCPU / 8 GiB container (1/6 hour):

| Provider | Cost |
|---|---|
| boat `default` | $0.006 ($0.012 on `large`, $0.033 on `xlarge`) |
| Northflank | $0.022 |
| Freestyle | $0.044 |
| E2B / Daytona / Blaxel | $0.055 |
| Cloudflare `standard-4`, 100% CPU | $0.067 |
| Modal | $0.079 |
| Runloop | $0.106 |
| Vercel, 100% CPU | $0.114 |

boat's own CI page prices a 6-minute `small` run at about $0.002. Cache traffic for either example is negligible: 600 MB down from R2 is free egress and a handful of Class B operations.

## 9. Secrets and credentials

| Secret | Held by | Notes |
|---|---|---|
| boat org API key (`full-sandbox` actions) | control-plane Worker secret | create with a TTL of 90 days and rotate; never enters a sandbox |
| boat admin key (`account.admin`) | deploy pipeline only | registers webhooks and environments |
| boat webhook signing secret (`whsec_...`) | webhook Worker | verify HMAC over `delivery_id.timestamp.raw_body`, reject older than 300 s, dedupe on delivery id |
| Per-sandbox scoped boat key | issued on demand | only if a user's own tool must reach one sandbox directly |
| SSH key for boxes | control plane, or per-lease keys set through the API | vibestack uses `~/.ssh/ascii_box_ed25519`; prefer the exec and file API from Workers |
| Cloudflare API token | deploy pipeline | Workers, Durable Objects, R2, Queues, Containers, Browser Run |
| R2 S3 access key | cache gateway only | for presigning; containers get presigned URLs, never the key |
| Cache manifest signing key (Ed25519) | cache gateway | public half baked into the toolchain template |
| `TURBO_TOKEN`, `TURBO_REMOTE_CACHE_SIGNATURE_KEY` | per project, generated | signature key only in trusted leases |
| GitHub App private key | control plane | short-lived installation tokens for the first fetch (vibestack uses `gh auth token` for that fetch only) |
| Tenant secrets (`.env`, npm tokens, deploy keys) | encrypted per project | injected as explicit `env` on create; never in templates or caches |
| AI credentials (Claude, ChatGPT, Grok sign-ins; Anthropic, OpenAI, xAI, Google keys) | boat AI credentials proxy, or VibeCloud's own proxy | the user's, not VibeCloud's; see open questions |
| Stripe key | billing service | metered usage lines with the markup shown |

## 10. Risks and open questions

Risks:

1. **Vendor concentration on a three-person, YC F26 company** with no SLA, a $100-or-three-months liability cap and the right to suspend without notice. Mitigation: the provider seam, the SSH pool, R2 as the source of truth for everything rebuildable, user code always pushed to git.
2. **EU-only regions.** Latency for US and Asia users on previews and desktops, and EU data location whether wanted or not; snapshot copies "can be stored outside the EU".
3. **Start limits.** 2,400 included starts a day per $2,000 seat; fork-heavy swarms and aggressive hibernation exhaust them. The start-budget rule above is not optional.
4. **Disk-only snapshots.** Any harness or dev server not under systemd is gone after hibernation.
5. **Terms.** TOS-8 fits, but TOS-6 draws the line at "plain compute": a raw "rent a container" feature would cross it. Cloudflare's self-serve agreement forbids selling access to the Services to third parties; hosting tenant workloads on Containers needs an Enterprise or platform agreement.
6. **Subscription credentials in the cloud.** Running the official harnesses on a user's Claude or ChatGPT subscription from VibeCloud's servers depends on those vendors' terms, not on boat's. Not researched here.
7. **Preview URLs are bearer tokens** (`_token`), cannot take a custom domain, and third-party iframes break the cookie. Put VibeCloud's own proxy in front.
8. **Cache poisoning of proofs** is a correctness risk, not only a security one; see section 7.
9. **boat's retention job is "report-only" today.** The 14-day rule will start deleting stopped disks at some point; do not build on the current leniency.
10. **Pricing drift.** boat grandfathered seat limits on 2026-10-28 and its terms took effect 2026-10-12: the offer is changing monthly.

Open questions for boat:

- Written confirmation that VibeCloud is a TOS-8 product, and what plan covers 2,000+ concurrent with a custom start rate.
- Per-tenant usage: any label or metadata filter on usage, or a bulk usage export, instead of one call per sandbox?
- AI credentials proxy across tenants: can credential profiles be bound per sandbox so that each tenant's own subscription is used, and is the $1/day charged once per org?
- Is `@boatdev/sdk` supported in Cloudflare Workers?
- A US region date; a numeric p50/p95 for create-from-saved-snapshot; the maximum saved-snapshot size.
- Is Grok Build (or any harness not in the list of eight) installable and supported under `boat prompt`, or only as a user-installed binary?

Open questions for VibeCloud:

- Measure, on boat: create from a template holding a 2 GB `node_modules`, time to first `pnpm check` stage, and the R2 restore paths in section 4. Every timing there is an estimate.
- Does Cloudflare allow a 4 vCPU / 8 GiB custom instance type, what do snapshots cost at GA, and is `/dev/kvm` ever exposed?
- Whether iOS builds are in scope; if so a macOS provider (Daytona lists one) joins the matrix.
- Whether memory-preserving pause matters enough for interactive desktops to qualify a second provider that has it.
- Read the terms of Freestyle, Northflank, Fly, Modal, Vercel, Runloop, Morph and Blaxel before any of them becomes a fallback; they were not checked.
