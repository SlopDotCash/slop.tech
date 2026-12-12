# Builds, CI and repositories for VibeCloud

Research date: 2026-12-02. Every price was read from the linked page on that date unless marked **UNVERIFIED** (page could not be fetched, showed placeholders, or the figure comes from a third party). Durations in cost examples are estimates, not measurements; they are labelled as such.

## Decisions

1. **Repositories:** default to a managed repo the user never sees on **Cloudflare Artifacts** (Git-compatible, open beta, billing since 2026-11-19); offer "Connect your own GitHub" through a GitHub App that mirrors and opens PRs. Do not use a VibeCloud-owned GitHub org as the hidden store.
2. **Review UI:** VibeCloud builds its own diff/review/merge screen on Artifacts (Artifacts has no PRs, issues or web UI); when GitHub is connected, GitHub PRs are the review surface and VibeCloud reports as a Checks provider.
3. **CI orchestration:** own orchestrator on Workers + Workflows + Queues, no GitHub Actions in the default path. GitHub's Actions terms forbid offering Actions inside another service, and we keep one code path for managed and connected repos.
4. **Linux compute:** boat.dev sandboxes (per-second, $0.036/h for 4 vCPU/8 GB) for `pnpm check`, builds, Android builds and browser tests; Cloudflare Containers only for light jobs (max 4 vCPU/12 GiB). Railway only for long-lived services.
5. **Cache:** a Worker implementing the Turborepo Remote Cache API on R2 with per-project tokens and signed artifacts; pnpm store baked into sandbox snapshots.
6. **Native shells:** PWA is the zero-cost default; **Capacitor** for iOS and Android; **Tauri v2** for macOS, Windows and Linux. vibestack assumes no native shell today.
7. **Apple builds:** must run on Apple hardware. Start on a rented per-minute macOS provider behind our orchestrator; move to our own Mac minis (2 macOS VMs per host under the macOS licence) once volume justifies it.
8. **Signing:** every store identity belongs to the user. The user supplies an Apple Developer account ($99/yr), a Google Play account ($25 once), and for Windows a validated signing identity. VibeCloud holds only revocable API keys and upload keys, envelope-encrypted, and never an Apple ID or Google password.
9. **Device testing for agents:** Playwright (Chromium + WebKit) in the Linux sandbox for every run; real iOS Simulator and Android Emulator sessions through a rented simulator service at first ($0.10/min), our own Macs later.
10. **Unavoidable human steps:** Apple enrollment (and D-U-N-S for organisations), Play identity and device verification, the Play 12-testers-for-14-days rule for new personal accounts, creating the first app record in each store, store review, and Windows identity validation. VibeCloud guides these; it cannot remove them.

---

## 0. What vibestack does today (local skim)

Files read: `/Users/shawwalters/vibestack/vibestack/README.md`, `CONTRIBUTING.md`, `.github/workflows/*.yml`, `.github/actions/setup/action.yml`, `template/packages/cli/src/commands/device.ts`, `deploy.ts`.

- **Native shell: none.** No Capacitor, Tauri, Electron, Expo or React Native dependency exists in the template. The grep hits for "expo" are all `exports`.
- **`pnpm cli device`** (`template/packages/cli/src/commands/device.ts`, 437 lines) serves the Vite dev server on the LAN, prints a QR code, and:
  - `--ios`: `xcrun simctl list/bootstatus/openurl` opens `http://localhost:<port>/` in **mobile Safari inside the iOS Simulator** (macOS only).
  - `--android`: `adb reverse` plus an `android.intent.action.VIEW` intent opens the URL in the **browser of an emulator or USB phone**, booting the only AVD if none is attached.
  - So "device" means "the web app in a mobile browser", not an installed app.
- **`pnpm cli deploy`** (`deploy.ts`) wraps `alchemy plan/deploy/destroy` for Cloudflare with stages (`dev_<user>_<worktree>` by default) and an HTTP verify probe. Web only.
- **CI** (`.github/workflows/`): `ci.yml` (563 lines), `deploy-examples.yml`, `deploy-site.yml`, `fuzz.yml`, `release.yml`, `retire-merged-pr.yml`. All jobs are `runs-on: ubuntu-latest`. No macOS or Windows job exists.
  - The composite `setup` action installs Node 26, pnpm with store cache, Dafny 4.11, the Quint evaluator and Chromium, and restores spec, simulation-receipt and Turborepo caches via `actions/cache`.
  - Turborepo remote cache is already wired: `TURBO_TOKEN`, `TURBO_CACHE=local:rw,remote:rw|r`, with separate `turbo-cache-publish` / `turbo-cache-read` environments.
  - Deploy uses `pnpm exec alchemy deploy --stage ... --adopt --yes --no-input` with `CLOUDFLARE_WORKERS_API_TOKEN` / `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, and R2 state keys (`R2_STATE_ACCESS_KEY_ID`, `R2_STATE_SECRET_ACCESS_KEY`).
- **Remote boxes** (`vibestack remote`): heavy commands already run on **boat.dev** sandboxes (x86_64 Ubuntu) or SSH boxes. One sandbox per worktree, stopped 10 minutes after the last command, templates for warm starts, `~/.config/vibestack/turbo-cache.json` copied to each box, per-command memory cgroups (`vibestack.json` example: `check` at 12 GB).

Consequence: VibeCloud's Linux CI path is mostly "run the existing `vibestack remote` model server-side". Everything native (shells, signing, stores, macOS/Windows runners) is new.

---

## 1. Decision table

Per-build dollar figures are compute only and use the estimates in section 3.

| Target | Shell | Build runner | Signing | Distribution | Test method | $ per build (est.) | User must supply | Fees |
|---|---|---|---|---|---|---|---|---|
| Web | none (React + Vite, Worker + Static Assets via Alchemy) | boat.dev Linux sandbox | none (TLS by Cloudflare) | `*.vibecloud` subdomain; custom domain via Cloudflare for SaaS | Vitest, Playwright/Bombadil in sandbox; Quint, Dafny | $0.003 to $0.01 | nothing; optionally a domain | Domain registration (recurring, user's registrar) |
| PWA | manifest + service worker on the web build | same build | none | same URL, "Add to Home Screen" | Playwright Chromium + WebKit device emulation; real mobile Safari via Simulator session | $0 extra | nothing | none |
| iOS | Capacitor 9 | macOS runner (rented per minute, later own Mac mini VMs) | User's Apple team: App Store Connect API key; distribution cert + profile created via API; private key in VibeCloud KMS | TestFlight then App Store; OTA web-layer updates (Capgo-style) | iOS Simulator session (simctl, Maestro/Appium/agent-device) | $0.40 to $1.15 | Apple Developer Program membership; first app record; agreements | $99/yr recurring (Apple) |
| Android | Capacitor 9 | boat.dev Linux sandbox (JDK + Android SDK) | Upload key generated by VibeCloud, Play App Signing holds the app key | Play internal track then production; or signed APK download | Emulator session (needs KVM) or Firebase Test Lab virtual device | $0.01 to $0.03 | Play Console account; first app record; identity + device verification | $25 one-time (Google) |
| macOS | Tauri v2 (.app in .dmg) | macOS runner | User's Developer ID Application cert + notarization (notarytool with API key) | .dmg on R2 + Tauri updater feed on R2 | Launch in macOS VM, screenshot/computer use | $0.40 to $1.15 | Apple Developer Program membership (same one as iOS) | $99/yr recurring (shared with iOS) |
| Windows | Tauri v2 (NSIS .exe; .msi needs Windows) | Windows runner (rented per minute) | Azure Artifact Signing in the user's validated identity, or unsigned beta | .exe on R2 + Tauri updater; Microsoft Store optional | Launch on Windows runner, screenshot | $0.08 to $0.20 | A validated signing identity (org in supported countries; individuals US/Canada only) or accept SmartScreen warnings | Artifact Signing monthly (price UNVERIFIED); Store: free for individuals |
| Linux | Tauri v2 (AppImage, .deb) | boat.dev Linux sandbox | none required (optional GPG) | file on R2 + Tauri updater (AppImage) | Launch under virtual desktop in sandbox | $0.01 to $0.03 | nothing | none |

---

## 2. Price table

All retrieved 2026-12-02.

### Repositories

| Service | Unit | Price | Source |
|---|---|---|---|
| GitHub Free (org) | per user/month | $0; unlimited private repos; $12 Actions compute included | https://github.com/pricing , https://docs.github.com/en/billing/concepts/product-billing/github-actions |
| GitHub Team | per user/month | $4; $18 Actions compute included (pricing page says 3,000 minutes) | same |
| GitHub Enterprise Cloud | per user/month | $21; $300 Actions compute (about 50,000 Linux minutes) | same |
| Cloudflare Artifacts | operations | 10,000/month included, then $0.15 per 1,000; reads count 100:1, token ops 5:1 | https://developers.cloudflare.com/artifacts/platform/pricing/ |
| Cloudflare Artifacts | storage | 1 GB included, then $0.50 per GB-month | same |
| Cloudflare Artifacts | repositories | "coming soon": 100,000 included, then $0.01 per repo; not yet billed | same |
| Railway (for Forgejo) | vCPU / GB RAM / GB volume | $20 per vCPU-month, $10 per GB-month, $0.15 per GB-month; egress $0.05/GB; Pro $20/workspace | https://railway.com/pricing |
| Cloudflare R2 | storage / ops | $0.015 per GB-month; Class A $4.50/M; Class B $0.36/M; egress free; 10 GB free | https://developers.cloudflare.com/r2/pricing/ |

### CI compute (per minute unless stated)

| Service | Linux | Windows | macOS | Source |
|---|---|---|---|---|
| GitHub-hosted standard | $0.006 (2-core x64), $0.005 (arm), $0.002 (1-core) | $0.010 | $0.062 (3-4 core) | https://docs.github.com/en/billing/reference/actions-runner-pricing |
| GitHub-hosted larger | 4c $0.012, 8c $0.022, 16c $0.042, 32c $0.082, 64c $0.162 | 4c $0.022, 8c $0.042, 16c $0.082 | 12-core $0.077; M2 Pro 5-core $0.102 | same |
| GitHub self-hosted | free; the announced $0.002/min platform fee (due 2026-03-01) was postponed on 2025-12-15 with no new date | | | https://github.com/resources/insights/2026-pricing-changes-for-github-actions |
| Blacksmith | $0.004 x64, $0.0025 arm; 3,000 free min/month | $0.008 | $0.08 (M4) | https://www.blacksmith.sh/pricing |
| Depot | $0.006 (2 vCPU) to $0.192 (64); plans $20 / $200 per month | $0.008 (2) to $0.256 (64) | $0.08 (M2 or M4) | https://depot.dev/pricing , https://depot.dev/docs/github-actions/runner-types |
| Depot sandboxes / Depot CI | $0.00005 per vCPU-second ($0.003 per vCPU-minute) | n/a | n/a | https://depot.dev/pricing |
| Namespace | $0.004 prepaid / $0.006 overage (4 vCPU/8 GB) | $0.008 / $0.012 | $0.04 / $0.06 (4 vCPU), $0.06 / $0.09 (6 vCPU); Team plan $100/month | https://namespace.so/pricing |
| WarpBuild | $0.004 (2 vCPU) to $0.064 (32); arm from $0.003 | from $0.016 (4 vCPU) | $0.08 (6 vCPU), $0.16 (12 vCPU) | https://www.warpbuild.com/pricing |
| Ubicloud | $0.00125 (2 vCPU std), $0.0025 (4), $0.005 (8); premium $0.002/$0.004/$0.008; $2.50 free credit/month | not offered | not offered | https://www.ubicloud.com/docs/about/pricing |
| BuildJet | $0.004 (2 vCPU) to $0.048 (32) | not listed | not listed | https://buildjet.com/for-github-actions/pricing |
| Cirrus Runners | $150 per runner per month, unlimited minutes; **closed to new customers** since 2026-04-07 (Cirrus Labs joined OpenAI; Cirrus CI shut down 2026-06-01) | | macOS M4 Pro 4 vCPU same price | https://cirrus-runners.app/pricing/ , https://cirruslabs.org/ |
| boat.dev | $0.018/h (2 vCPU/4 GB), $0.036/h (4/8), $0.072/h (8/16), $0.200/h (16/32); $20/month minimum; snapshots $0.056/day; extra starts $0.03 to $0.07 each | n/a | n/a | https://boat.dev |
| Cloudflare Containers | $0.000020 per vCPU-s, $0.0000025 per GiB-s, $0.00000007 per GB-disk-s; max instance 4 vCPU/12 GiB/20 GB | n/a | n/a | https://developers.cloudflare.com/containers/pricing/ |
| Cloudflare Workers Builds | 6,000 min/month included on Paid, then $0.005/min; 4 vCPU/8 GB; 20 min timeout; 6 concurrent | n/a | n/a | https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ |
| Cloudflare Workflows | 500,000 steps/month included, then $0.80 per 100,000; 10M requests included | | | https://developers.cloudflare.com/workflows/reference/pricing/ |
| Railway | $0.00000772 per vCPU-s, $0.00000386 per GB-s | n/a | n/a | https://railway.com/pricing |

### Apple build and hosting

| Service | Unit | Price | Source |
|---|---|---|---|
| Codemagic | per minute | Mac mini M2 $0.095, M4 $0.114; Linux/Windows $0.045; 500 free M2 min/month for individuals; annual unlimited from $3,990/yr (3 concurrencies) | https://codemagic.io/pricing/ |
| Expo EAS Build | per build | iOS $2 (medium) / $4 (large); Android $1 / $2; Starter $19/month, Production $199/month | https://expo.dev/pricing |
| Expo EAS Workflows | per minute | Linux $0.018; Linux with nested virtualization $0.020; macOS medium $0.075, large $0.150 | same |
| Bitrise | plan | Hobby free (500 min); Starter $99/month; Pro $218/month. The per-minute machine rates the page returned ($0.0072 macOS medium) look like credit rates: **UNVERIFIED** | https://bitrise.io/pricing |
| Xcode Cloud | compute hours/month | 25 h included with membership; 100 h $49.99; 250 h $99.99; 1,000 h $399.99; 10,000 h $3,999.99 | https://developer.apple.com/xcode-cloud/ |
| MacStadium bare metal | per month | Mac mini M2 8 GB $109; M4 16 GB $149; M4 24 GB $249; M4 Pro 48 GB $349; Orka: contact sales | https://www.macstadium.com/pricing |
| Scaleway Apple silicon | per hour | M4 about EUR 0.22/h (about EUR 149/month), M4 Pro about EUR 0.49/h. Official page returned HTTP 403: **UNVERIFIED**; 24 h minimum also **UNVERIFIED** | https://www.scaleway.com/en/pricing/apple-silicon/ |
| AWS EC2 Mac | per hour, 24 h minimum (verified) | mac2.metal $0.65, mac2-m2 $0.878, mac-m4 $1.23, mac-m4pro $1.97 in us-east-1: third-party figures, **UNVERIFIED** | https://aws.amazon.com/ec2/instance-types/mac/ |
| Hetzner Mac mini | | current availability **UNVERIFIED** | |
| Tart / Orchard | licence | licence fees discontinued 2026-04-07; relicensing to a more permissive licence announced | https://cirruslabs.org/ |
| Apple Developer Program | per year | $99 | https://developer.apple.com/programs/enroll/ |

### Android and device testing

| Service | Unit | Price | Source |
|---|---|---|---|
| Google Play Console | one-time | $25 | https://support.google.com/googleplay/android-developer/answer/6112435 |
| Expo Simulators (iOS + Android, any framework) | per simulator minute | $0.10; 60 min/month included on paid plans until 2027; 2 h session cap | https://expo.dev/blog/introducing-expo-simulators-cloud-simulators-built-for-agents (2026-11-12) |
| Firebase Test Lab | per device hour | virtual $1, physical $5; Blaze free 60 min/day virtual, 30 min/day physical | https://firebase.google.com/docs/test-lab/usage-quotas-pricing |
| AWS Device Farm | per device minute | $0.17; unmetered $250 per slot/month; private device from $200/month | https://aws.amazon.com/device-farm/pricing/ |
| Maestro Cloud | per device/month | $250 (unlimited runs, per concurrent device) | https://maestro.dev/pricing |
| Sauce Labs | per parallel/month | $39 annual / $49 monthly (self-serve Live Testing; emulators and simulators included) | https://saucelabs.com/pricing |
| BrowserStack App Automate | | price hidden behind a button: **UNVERIFIED** | https://www.browserstack.com/pricing |
| emulator.wtf | per minute | minute-precision billing confirmed; rate **UNVERIFIED** | https://docs.emulator.wtf/concepts/billing/ |

### Windows signing and stores

| Service | Unit | Price | Source |
|---|---|---|---|
| Azure Artifact Signing (formerly Trusted Signing) | per month | Basic 5,000 signatures, Premium 100,000; the page shows "$-" placeholders. Commonly quoted $9.99 / $99.99: **UNVERIFIED** | https://azure.microsoft.com/en-us/pricing/details/artifact-signing/ |
| SSL.com EV code signing | per year | $349 (1 yr) down to $149/yr (5 yr); eSigner cloud signing is an extra subscription, tiers **UNVERIFIED** | https://www.ssl.com/products/software-integrity/code-signing/ev/ (via search) |
| SignPath | | pricing page 404: **UNVERIFIED** | |
| Microsoft Store | registration | individuals: free via storedeveloper.microsoft.com (government ID + selfie). Company fee **UNVERIFIED** | https://learn.microsoft.com/en-us/windows/apps/publish/whats-new-individual-developer |

### Agent browser and computer use

| Service | Unit | Price | Source |
|---|---|---|---|
| Cloudflare Browser Run (formerly Browser Rendering) | browser hour | 10 h/month included, then $0.09/h; 10 concurrent included, then $2.00 per extra concurrent browser | https://developers.cloudflare.com/browser-rendering/platform/pricing/ |
| Browserbase | plan | Developer $20/month (100 h, then $0.12/h, 25 concurrent); Startup $99/month (500 h, then $0.10/h, 100 concurrent); proxies $10 to $12/GB | https://www.browserbase.com/pricing |
| E2B | per second | $0.000014 per vCPU-s, $0.0000045 per GiB-s; Pro $150/month (100 concurrent, 24 h sessions); desktop template 8 vCPU/8 GiB is about $0.53/h | https://e2b.dev/pricing |
| boat.dev (has a virtual desktop) | per hour | $0.018 to $0.072 | https://boat.dev |
| macOS desktops for agents | per hour | own Mac mini VMs; AWS mac-m4pro $1.97/h with 24 h minimum (**UNVERIFIED**); NoMac $0.80 to $0.90/h (**UNVERIFIED**) | |

### Distribution extras

| Service | Unit | Price | Source |
|---|---|---|---|
| Cloudflare for SaaS custom hostnames | per hostname | 100 included, then $0.10 each; max 50,000 below Enterprise | https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/ |
| Capgo (Capacitor OTA) | per month | Solo $14 (2,000 MAU), Maker $39 (10,000), Team $99 (100,000); pay-as-you-go $3 per 1,000 MAU; open source, self-hostable | https://capgo.app/pricing/ |
| Expo Updates | MAU | 1,000 free; then $0.005 per MAU on paid plans (Expo/React Native apps only) | https://expo.dev/pricing |
| Tauri updater | | free; static JSON + signed bundles on any static host | https://v2.tauri.app/plugin/updater/ |
| Sentry | per month | Developer free (1 user, 5k errors); Team $29 ($26 annual), Business $89 ($80 annual), 50k errors each | https://sentry.io/pricing/ |

---

## A. Repository hosting

### A1. GitHub through a GitHub App

- **Permissions.** `POST /orgs/{org}/repos`, `POST /user/repos` and template generation accept both installation and user access tokens and need **Administration: write** (or the narrower "Repository creation" group). Source: https://docs.github.com/en/rest/authentication/permissions-required-for-github-apps
- **Rate limits.** Installation tokens: 5,000 requests/hour, plus 50/hour per repo and per org user above 20, capped at 12,500; 15,000 on Enterprise Cloud. Secondary limits: 100 concurrent requests, 900 REST points/minute, and **about 80 content-creating requests per minute and 500 per hour**. Source: https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- **Repo limits.** 100,000 repositories per organisation or account (warnings from 50,000); 10 GB recommended on-disk size; 100 MB file limit; 2 GB push limit; 6 pushes per minute per repo recommended. Source: https://docs.github.com/en/repositories/creating-and-managing-repositories/repository-limits
- **Terms.**
  - "You must be a human to create an Account"; one free account per person or entity; a paid organisation may give access only to as many accounts as it has seats. Source: https://docs.github.com/en/site-policy/github-terms/github-terms-of-service
  - Acceptable Use section 6: you may not "sell, resell or exploit any portion of the Service" without written permission; section 9 lets GitHub throttle accounts well above typical usage. Source: https://docs.github.com/en/site-policy/acceptable-use-policies/github-acceptable-use-policies
  - Actions terms prohibit "the provision of a stand-alone or integrated application or service offering the Actions product or service", and using Actions "as part of a serverless application". Source: https://docs.github.com/en/site-policy/github-terms/github-terms-for-additional-products-and-features
- **Cost of a VibeCloud-owned org.** Free plan has unlimited private repos and needs no seat for users who never log in, but the 100,000-repo cap, the 500 creations/hour ceiling and the resale clause make it unsuitable as a hidden store without a written agreement with GitHub.

### A2. Cloudflare Artifacts (exists)

- **Status.** Beta announced 2026-04-16; **open beta for Workers Paid on 2026-10-01**; billing started **2026-11-19** per the pricing page (the blog and changelog give October 14/15; the pricing page is the latest). Sources: https://developers.cloudflare.com/artifacts/ , https://blog.cloudflare.com/next-git-platform-on-cloudflare/
- **What it gives.** Git protocol from standard clients, programmatic create and fork, repo-scoped tokens, import of existing repos, a Workers binding and REST API (manage repos, read files, view commits), event subscriptions (created, imported, forked, deleted, pushed, cloned, fetched), Workers Builds integration (deploy on production-branch push, previews for other branches), US/EU jurisdiction controls, metrics.
- **What it lacks.** Pull requests, issues, review UI, web UI, general CI. Cloudflare's own post asks developers to build that layer. Git LFS is not mentioned.
- **Limits.** 1 GB per repo (repos created from 2026-09-29), 1 TB per account (raisable), unlimited repos and namespaces, **64 MiB per push, 32 MiB per file**, 50,000 objects per push, 2,000 requests per 10 s per repo. Source: https://developers.cloudflare.com/artifacts/platform/limits/
- **Cost shape.** A project doing 300 pushes/pulls a month costs about $0.045 in operations once past the free 10,000; storage is $0.50 per GB-month, 33 times R2's raw rate, so large binaries belong in R2, not in the repo.

### A3. Forgejo or Gitea on Railway

- Forgejo is at v17.0; Forgejo Actions needs a separate Forgejo Runner and "performs remote code execution". Source: https://forgejo.org/docs/latest/admin/actions/
- Gives a complete PR/review/issue UI for free, but it is a single stateful service (volume + Postgres) that VibeCloud must operate, scale and secure, and it becomes a second product users see.
- Railway cost for one 4 vCPU/8 GB instance is about $160/month plus volume.
- Keep as the fallback if Artifacts proves too immature.

### A4. Plain git over R2 or Durable Objects

Building a smart-HTTP git server on Workers + DO + R2 is what Artifacts already is. Do not build it.

### Recommendation

- **Default: one Artifacts repo per project**, in a namespace per customer, created at project creation. Agents and sandboxes receive short-lived repo-scoped tokens. Push events drive CI.
- **Connect your own GitHub:** a GitHub App installed on the user's account or org with Contents RW, Pull requests RW, Checks W, Commit statuses W, Metadata R, and Administration W only if the user asks VibeCloud to create the repo. Mirror every merged change; import from GitHub on connect. Tokens are minted per use from the App key; nothing long-lived is stored per user.
- **Review UI:** in-product diff, agent review, check results and merge when unconnected; GitHub PRs with VibeCloud Checks when connected.
- **Export:** `git clone` with a user token at any time, plus a generated `.github/workflows/ci.yml` (vibestack already ships a `setup` action) so an exported repo runs on plain GitHub Actions.

---

## B. CI compute

### GitHub Actions in 2026

- Hosted prices were cut by up to 39% on 2026-01-01; a $0.002/min "cloud platform charge" is built into hosted rates. The same charge for **self-hosted runners, due 2026-03-01, was postponed on 2025-12-15 with no new date**; billing docs still say self-hosted usage is free. Sources: https://github.com/resources/insights/2026-pricing-changes-for-github-actions , https://docs.github.com/en/billing/concepts/product-billing/github-actions
- Included compute is now expressed in dollars: Free $12, Team $18, Enterprise $300 per month. Standard runners on public repos stay free. Minutes round up per job.
- Storage: artifacts $0.25/GB-month, cache $0.07/GB-month, 10 GB cache per repo.
- Linux runners "support hardware acceleration for Android SDK tools"; arm64 macOS runners do not support nested virtualization. Source: https://docs.github.com/en/actions/reference/runners/github-hosted-runners

### Third-party runners

See the price table. All of them (Blacksmith, Depot, Namespace, WarpBuild, Ubicloud, BuildJet) are drop-in `runs-on` replacements and therefore still depend on GitHub Actions as the orchestrator and on a GitHub repo. Namespace and Depot also sell API-driven compute that does not need GitHub; Namespace's includes macOS and Windows (generic API for macOS **UNVERIFIED**).

### CI with no GitHub Actions

Orchestrator on Workers + Workflows + Queues + Durable Objects, executors in sandboxes.

What we lose:
- the Actions marketplace and YAML that users already know;
- hosted macOS and Windows runners (must be rented elsewhere);
- `GITHUB_TOKEN` and GitHub OIDC federation (we must issue our own short-lived credentials);
- built-in logs, annotations, artifacts, caches, environments and approval gates, concurrency groups, schedules;
- the fork-PR isolation model.

What we gain:
- no dependency on GitHub's Actions resale clause;
- one path for managed and connected repos;
- per-second billing and warm snapshots instead of per-minute rounding and cold installs;
- direct reuse of `vibestack remote`.

### Effect of caching

vibestack already caches at three levels: Turborepo task outputs, spec and proof results keyed by input hash, and simulation receipts. With a shared remote cache, a run that changes one package replays the rest; the README notes boxes "share the Turbo remote cache with your machine and CI". Expect warm runs to cost a quarter or less of cold runs (estimate).

- Turborepo's Remote Cache API is an open OpenAPI spec; any HTTP server can implement it; artifact signing uses HMAC-SHA256 with `TURBO_REMOTE_CACHE_SIGNATURE_KEY`. Vercel's hosted cache is free on all plans. Source: https://turborepo.dev/docs/core-concepts/remote-caching
- Run it as a Worker over R2 so the token is per project and artifacts never cross tenants.

### Recommendation

Own orchestrator; boat.dev for Linux; rented macOS and Windows minutes behind the same job interface; generated GitHub workflow only for export.

Two capacity warnings:
- **boat.dev regions are Germany, Finland and France only**, and plans cap concurrent sandboxes (100 to 2,000) and daily starts (200 to 2,400), with $0.03 to $0.07 per extra start. At scale the start fee exceeds the compute cost of a short run. A volume agreement is needed.
- **Cloudflare Containers top out at 4 vCPU/12 GiB**, exactly the memory vibestack's own example gives `check`. Use them for lint, small builds and preview servers, not for proofs.

---

## C. Apple builds

### Legal

- Capacitor's and Tauri's docs both state iOS builds require macOS with full Xcode. Sources: https://capacitorjs.com/docs/getting-started/environment-setup , https://v2.tauri.app/start/prerequisites/
- The macOS 27 licence, as quoted on Apple's developer forum in September 2026, allows "up to two (2) additional copies or instances of the Apple Software ... within virtual operating system environments on each Apple-branded computer you own or control" for software development and testing. Apple engineering confirmed the Virtualization framework enforces two macOS guests per host; Linux guests are not capped. Source: https://developer.apple.com/forums/thread/845455
- The licence's leasing clause for "permitted developer services" could not be read directly from Apple's PDF: **UNVERIFIED**. AWS states its 24-hour minimum host allocation exists because of the macOS licence.

### Options

| Option | Fit |
|---|---|
| GitHub macOS runners ($0.062/min) | Cheap, but only via GitHub Actions and a GitHub repo; resale clause applies |
| Namespace ($0.04 to $0.09/min), Depot / Blacksmith / WarpBuild ($0.08/min) | Per-minute M4-class; GitHub-Actions-bound except Namespace/Depot compute APIs |
| Codemagic ($0.095 to $0.114/min) | Own API and YAML, works with any git remote, handles signing; a second CI product inside ours |
| Expo EAS Build ($2 per iOS build) | Aimed at Expo/React Native; Capacitor support **UNVERIFIED** |
| Xcode Cloud (25 h/month free per membership) | Runs in the user's Apple account; SCM connection and setup are manual in Xcode/App Store Connect |
| MacStadium Mac mini M4 ($149/month) | Our own fleet; 2 VMs per host with Tart (now free of licence fees) |
| Scaleway Mac mini M4 (about EUR 0.22/h) | Hourly, EU; price and minimum **UNVERIFIED** |
| AWS EC2 Mac | 24 h minimum per host; expensive for bursts |
| Cirrus Runners | Closed to new customers |

Break-even: one MacStadium M4 at $149/month running two VM slots equals about 1,860 minutes at $0.08/min. Above roughly 31 build-hours a month per host, owning is cheaper.

### Signing and stores

- **Membership.** $99/year. Individuals need an Apple Account with two-factor authentication and their legal name; organisations also need a legal entity, a **D-U-N-S number**, a work email on the organisation's domain, a public website, and an Account Holder with authority to bind the organisation. Source: https://developer.apple.com/programs/enroll/
- **Free accounts cannot distribute.** A free Personal Team gets 10 App IDs and 3 devices, with profiles expiring after 7 days; no TestFlight, no App Store. Source: https://developer.apple.com/support/compare-memberships/
- **Can the platform sign for users? No, not for store apps.**
  - Guideline 4.2.6: "Apps created from a commercialized template or app generation service will be rejected unless they are submitted directly by the provider of the app's content. These services should not submit apps on behalf of their clients".
  - Guideline 5.2.1: apps "should be submitted by the person or legal entity that owns or has licensed the intellectual property".
  - Guideline 4.2: an app must be more than "a repackaged website". A thin Capacitor wrapper around a web app is a real rejection risk.
  - Source: https://developer.apple.com/app-store/review/guidelines/
- **What the platform can hold instead: an App Store Connect API team key.**
  - The Account Holder must first request API access (Users and Access, Integrations); Account Holder or Admin then generates a team key with a role; the `.p8` downloads once; keys can be revoked. Source: https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/
  - With that key VibeCloud can register bundle IDs, create distribution certificates and profiles, upload builds, manage TestFlight and submit for review. This is the fastlane match / EAS credentials pattern, done server-side.
- **What the API cannot do.**
  - **Create the app record.** Apple's API reference says to create apps on the App Store Connect website; `POST /v1/apps` returns "does not allow 'CREATE'". Sources: https://developer.apple.com/forums/thread/851298 and the Apps API reference.
  - Accept agreements or renew membership (Account Holder only). Source: https://developer.apple.com/help/account/access/roles/
  - Whether an API key can create Developer ID certificates, or only the Account Holder can: **UNVERIFIED**.
- **macOS outside the Mac App Store.** Developer ID Application certificate plus notarization; notarization is a membership feature. Signing and notarizing happen on the macOS runner.
- **TestFlight.** 100 internal testers; 10,000 external testers; builds last 90 days; up to 100 builds; the first build for external testers needs Beta App Review. Sources: https://developer.apple.com/testflight/ , https://developer.apple.com/help/app-store-connect/test-a-beta-version/testflight-overview
- **App Review.** "50% of submissions in less than 24 hours and 90% in less than 48 hours"; expedited review on request. Source: https://developer.apple.com/distribute/app-review/
- **OTA updates.** Guideline 2.5.2 bars downloading code that "introduces or changes features or functionality". Web-layer OTA (Capgo, Expo Updates) is widely used for fixes; treat feature-changing OTA as a review risk.

### iOS Simulator for agents

Only on macOS: `xcodebuild`, `xcrun simctl` (already used by `pnpm cli device --ios`), idb, Maestro, Appium. Simulators are processes, not VMs, so several run on one Mac. Expo Simulators offers hosted iOS Simulator and Android Emulator sessions for any framework at $0.10/min with agent-device, Argent or Appium control and a 2-hour cap.

---

## D. Android

- **Build on Linux** in the boat.dev sandbox with JDK and Android SDK (Capacitor 9 needs Android Studio 2026.1.4-level tooling and SDK API 26+).
- **Signing.** Play App Signing is required for new apps (optional only for apps created before August 2021). Google holds the app signing key; the developer signs uploads with an **upload key**, which can be reset through the Play Console if lost. Source: https://developer.android.com/studio/publish/app-signing
  - VibeCloud generates and holds the upload key. Losing it is recoverable.
- **Play Console.** $25 one-time; Google may ask for government ID and a card in the legal name; **personal accounts must verify access to an Android device with the Play Console mobile app** before publishing. Source: https://support.google.com/googleplay/android-developer/answer/6112435
  - Organisation requirements (D-U-N-S) are on a linked page not fetched: **UNVERIFIED**.
- **Testing rule, current state.** Personal accounts created after 2023-11-13 must run a closed test with **at least 12 testers opted in continuously for 14 days**, then apply for production access (review usually within seven days). Internal testing has no requirement; open testing unlocks only after production access. Source: https://support.google.com/googleplay/android-developer/answer/14151465
- **Play Developer API.** Uploads and track releases work with a service account. Creating the app itself appears to be Play Console only: **UNVERIFIED**.
- **Developer verification (new in 2026).** Registration is required for installs on certified devices in Brazil, Indonesia, Singapore and Thailand since **2026-09-30**, global in 2027; it applies whatever the download source. A free "limited distribution" account (email only, up to 20 devices) launched in August 2026; ADB installs remain exempt. Source: https://android-developers.googleblog.com/2026/03/android-developer-verification-rolling-out-to-all-developers.html
  - Direct APK downloads from VibeCloud will need this in those countries.
- **Emulators need KVM.**

| Provider | KVM / emulator support |
|---|---|
| GitHub-hosted Linux runners | Yes (hardware acceleration for Android SDK tools) |
| Expo EAS Workflows | Yes, dedicated "nested virtualization" Linux workers ($0.020 to $0.040/min) |
| Expo Simulators | Hosted emulator, $0.10/min |
| Cirrus Runners | Yes, but closed to new customers |
| Firebase Test Lab | Hosted virtual devices, $1/device-hour |
| boat.dev | Not documented: **UNVERIFIED**, must test `/dev/kvm` |
| Cloudflare Containers / Sandbox SDK | Not documented: **UNVERIFIED**, assume no |
| Namespace, Depot | Not confirmed on the pages read: **UNVERIFIED** |
| Hetzner bare metal (via `vibestack remote add ssh`) | Yes by nature of bare metal |

Device farm prices are in the price table. Firebase Test Lab virtual devices ($1/h, 60 free minutes a day) are the cheapest verified per-use option.

---

## E. Windows

- **Cross-compiling from Linux.** Tauri supports it for NSIS only, with `cargo-xwin`, and says it "should only be used as a last resort" and "is not tested as much"; **`.msi` can only be created on Windows**; cross-compiled installers need an external signing command. Source: https://v2.tauri.app/distribute/windows-installer/
- **Runner.** Use a real Windows runner: $0.008/min (Blacksmith, Depot, Namespace prepaid) to $0.010/min (GitHub). Neither Cloudflare nor Railway offers Windows, so this is rented outside the policy's two vendors.
- **Signing.**
  - Azure Artifact Signing: public-trust certificates for **organisations in the US, Canada, EU, UK, Australia, New Zealand, Japan, South Korea, Singapore, Switzerland, Norway and Israel; individuals only in the US and Canada**. Identity validation is done in the Azure portal only (government ID, selfie through Microsoft Authenticator) and takes 1 to 30 business days. No free or trial subscriptions. It does not issue EV certificates. The certificate never leaves the service. Sources: https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart , https://learn.microsoft.com/en-us/azure/artifact-signing/faq
  - Tauri documents Artifact Signing through `signCommand` with `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`, `AZURE_TENANT_ID`. Source: https://v2.tauri.app/distribute/sign/windows/
  - EV certificates no longer give instant SmartScreen reputation: "EV and OV certificates now build SmartScreen reputation the same way" (Microsoft's position as cited by Tauri). Microsoft: "SmartScreen reputation builds up automatically".
  - Unsigned apps run with a warning, but Windows 11 Smart App Control blocks them outright.
- **Platform-signed option.** VibeCloud could sign user apps with its own certificate ("Published by VibeCloud"). One abusive app could get the shared certificate revoked for every customer, and the service terms on signing third-party code were not checked: **UNVERIFIED**. Offer only for previews, if at all.
- **Microsoft Store.** Free for individual developers through the new onboarding flow (ID + selfie). The Store re-signs MSIX packages, which avoids the certificate problem for Store-only distribution.
- **Auto-update.** Tauri updater reading a static `latest.json` on R2; update bundles must be signed with the Tauri updater key and "this cannot be disabled"; losing the key means existing installs can never update.

---

## F. Which native shell

| | Capacitor 9 | Tauri v2 | Electron | Expo / React Native |
|---|---|---|---|---|
| Reuses the React + Vite UI unchanged | Yes | Yes | Yes | No (React Native components) |
| Targets | iOS, Android | macOS, Windows, Linux (+ mobile) | macOS, Windows, Linux | iOS, Android |
| Toolchain | Node 24, Xcode 27, Android SDK | Rust + platform toolchains | Node only | Expo toolchain |
| Engine | System WebView | System WebView (WebKitGTK, WKWebView, WebView2) | Bundled Chromium | Native views |
| Updater | third party (Capgo) | built in, signed | third party | Expo Updates |
| Binary size | small | small | large (bundles Chromium) | medium |

- **PWA** is the default for every project: no build, no signing, no fee.
- **iOS and Android: Capacitor.** Thinnest path from a Vite build to a store binary; Swift Package Manager is the default dependency manager since Capacitor 8, removing CocoaPods.
- **macOS, Windows, Linux: Tauri v2.** Small binaries and a built-in signed updater. Cost: a Rust compile per app (cache `target/` in the remote cache) and system-webview rendering differences that vibestack's Chromium-based tests will not catch.
- **Not Tauri for mobile:** the updater plugin is initialised for desktop only and mobile support is unclear in its docs.
- **Not Electron by default,** but it is the fallback if WebKit rendering differences hurt: it matches the Chromium the tests run on and needs no Rust.
- **Not Expo/React Native:** it would mean rewriting the UI.

---

## G. Agent browser and computer use

- **Default: Playwright inside the project's own boat.dev sandbox.** The dev server, browser and tests share one machine, which is what Bombadil exploration already assumes. $0.036/h for 4 vCPU/8 GB. boat.dev sandboxes include a virtual desktop, so Linux computer use runs in the same place.
- **Cloudflare Browser Run** for browsing outside the sandbox (screenshots, crawl, markdown, Playwright/Puppeteer/CDP/Stagehand, Playwright MCP): $0.09 per browser hour after 10 free hours; $2.00 per concurrent browser above 10.
- **Browserbase** ($0.10 to $0.12/h) only if stealth or residential proxies are needed.
- **E2B Desktop** is about 10 times boat.dev's price for the same shape; no reason to add it.
- **macOS computer use** needs a macOS VM: reuse the build fleet (2 VMs per Mac mini). No verified per-minute macOS desktop service was found.
- **Windows computer use:** the Windows build runner, or Windows 365 for Agents (about $0.40/h, **UNVERIFIED**).

---

## H. Distribution extras

- **Custom domains and TLS.** Cloudflare for SaaS custom hostnames: 100 free, $0.10 per additional hostname, up to 50,000 before Enterprise. The user adds one CNAME (plus a TXT record for pre-validation). Wildcards and custom certificates are Enterprise only.
- **OTA updates.** Capgo for Capacitor (open source, self-hostable; $3 per 1,000 MAU pay-as-you-go); Tauri updater on R2 for desktop. Expo Updates applies only to Expo apps.
- **Crash reporting.** Sentry Developer is free for one user and 5,000 errors; Team is $26 to $29/month. A per-project Sentry DSN is not a secret.

---

## 3. CI architecture and cost

```
Artifacts push event / GitHub webhook
        |
   Worker (ingest) --> Queue --> Workflow (one per run; steps = jobs)
                                   |
        +--------------------------+---------------------------+
        |                          |                           |
  Linux job                  macOS job                   Windows job
  boat.dev sandbox           rented M4 minute            rented Windows minute
  (forked from project       (later: own Mac mini VM)
   snapshot, pnpm store
   warm)
        |                          |                           |
        +-----------> R2: turbo cache, build outputs, logs, updater feeds
                          Durable Object per run: live log stream + status
```

- A Workflow step leases a sandbox, clones with a repo-scoped token, runs the command, streams logs to a Durable Object, and writes outputs to R2.
- Secrets are injected per step from the secret store, never written to the snapshot.
- Deploy runs `alchemy deploy` with a token scoped to the project's Cloudflare resources.

### Typical web run (estimates)

Assumed on 8 vCPU/16 GB: install with warm store 0.5 min; `turbo build` 1 min cold; `pnpm check` (Quint simulation, Dafny proofs, Vitest, Playwright/Bombadil) 5 min cold; deploy 1 min. Cold about 8 minutes, warm about 2.

| Runner | Rate | Cold (8 min) | Warm (2 min) |
|---|---|---|---|
| boat.dev large (8 vCPU/16 GB) | $0.0012/min | $0.010 | $0.002 |
| boat.dev default (4 vCPU/8 GB) | $0.0006/min | $0.005 (if it fits in 8 GB) | $0.001 |
| GitHub-hosted Linux 2-core | $0.006/min | $0.07 (about 12 min on 2 cores) | $0.02 |
| Cloudflare Containers standard-4 | about $0.0067/min at full CPU | $0.05 (12 GiB cap) | $0.013 |
| Railway 8 vCPU/16 GB | about $0.0074/min | $0.06 | $0.015 |
| Workers Builds | $0.005/min after 6,000 | $0.05 (20 min timeout) | $0.01 |

Add up to $0.03 to $0.07 per boat.dev start above the plan's daily allowance, plus fractions of a cent for Workflows steps and R2 operations. **At list prices a typical run costs about one cent cold and well under a cent warm.**

### iOS build and TestFlight upload (estimates)

Assumed on an M4-class runner: web build 0.5 min, `cap sync` plus `xcodebuild archive` and export 6 to 8 min, upload 1 to 2 min. About 10 billed minutes. Apple's processing afterwards (typically 5 to 30 minutes) costs nothing.

| Runner | Rate | Cost for 10 min |
|---|---|---|
| Namespace macOS 4 vCPU | $0.04 to $0.06/min | $0.40 to $0.60 |
| GitHub-hosted macOS | $0.062/min | $0.62 |
| Depot / Blacksmith / WarpBuild M4 | $0.08/min | $0.80 |
| Codemagic M2 / M4 | $0.095 / $0.114 per min | $0.95 / $1.14 |
| Expo EAS Build | flat | $2.00 |
| Own MacStadium M4, 2 VM slots at 30% use | about $0.006/min | about $0.06 |
| Xcode Cloud in the user's account | 25 h/month included | $0 to the platform |

---

## 4. Credentials and secrets

### Platform level (VibeCloud holds; in Cloudflare Secrets Store / Worker secrets, never in repos or snapshots)

| Secret | Purpose |
|---|---|
| Cloudflare API tokens (Workers, R2, Artifacts, DNS, custom hostnames), account ID | Deploys, repos, domains |
| R2 S3 keys for Alchemy state, cache, build outputs | State and storage |
| Master key for envelope-encrypting per-user secrets | Everything below |
| boat.dev API key; Railway token | Sandboxes, services |
| macOS / Windows runner provider tokens, or SSH keys to our Macs | Native builds |
| GitHub App private key, client secret, webhook secret | Connected GitHub |
| Turbo cache root signing key (per-project keys derived from it) | Cache integrity and isolation |
| Simulator/device-farm, Sentry and Capgo API tokens | Testing, telemetry, OTA |
| VibeCloud's own Apple and Google accounts | Only for VibeCloud's own apps |

### Per user or per project (encrypted per tenant, released to one job step at a time)

| Secret | Origin | Recoverable if lost? |
|---|---|---|
| App Store Connect API key (`.p8`, key ID, issuer ID) | User generates, uploads once | Yes, revoke and regenerate |
| iOS distribution certificate private key; provisioning profiles | VibeCloud generates via the API | Yes |
| Developer ID Application certificate and key | User's team | Yes |
| APNs auth key | User generates | Yes |
| Play service-account access (prefer the user inviting VibeCloud's service account in Play Console, so no per-user key exists; **UNVERIFIED** as a supported flow) | User grants | Yes |
| Android upload keystore and passwords | VibeCloud generates | Yes, upload-key reset in Play Console |
| Azure tenant ID, client ID, client secret with the "Artifact Signing Certificate Profile Signer" role | User's Azure | Yes |
| Tauri updater private key | VibeCloud generates per app | **No.** Loss strands every installed copy; back it up |
| GitHub installation ID (tokens minted on demand, 1 hour) | User installs the App | n/a |
| Per-project turbo cache token; repo-scoped Artifacts tokens | VibeCloud | Yes |
| The app's own runtime secrets (`.env`, `.dev.vars`) | User | User's responsibility |

### Never held by the platform

- Apple Account password and its two-factor device; the Account Holder's acceptance of Apple agreements.
- Google account password and two-factor; the Android device used for Play verification.
- Government ID, selfie and D-U-N-S records used for Apple, Google and Microsoft identity checks.
- The Play **app signing key** (Google holds it) and the Artifact Signing certificate (Microsoft holds it).
- Payment cards for the $99 and $25 fees; banking and tax details in the stores.

---

## 5. "Just works" gaps and the guided flow for each

| Human step | Why it cannot be automated | Smoothest flow |
|---|---|---|
| Apple enrollment, $99/yr | Apple verifies a legal person; 2FA required | Ask "individual or company?" first. Individuals: deep-link to the Apple Developer app; show status until membership is active. Start this at project creation, not at first iOS build |
| D-U-N-S for organisations | Issued by Dun & Bradstreet; days to weeks | Offer "ship as an individual now, transfer the app later" |
| Requesting App Store Connect API access and creating a team key | Account Holder only; key downloads once | Three-screenshot wizard with a drop zone for the `.p8`; validate the key immediately by listing apps |
| Creating the app record in App Store Connect | API cannot create apps | VibeCloud pre-registers the bundle ID through the API, then deep-links to "New App" with name, bundle ID and SKU shown for copy-paste; poll until the record appears |
| Accepting updated Apple agreements | Account Holder only | Detect the API's agreement error and show a single "Accept in App Store Connect" link |
| App Review and Beta App Review | Human review, 24 to 48 hours typical | Pre-flight checklist (privacy labels, screenshots, review notes) generated by the agent; warn that a bare web wrapper risks 4.2 rejection |
| Play Console signup, $25, identity and Android-device verification | Google verifies ID; device check needs the Play Console mobile app | Checklist with live status; tell users without an Android device before they pay |
| 12 testers for 14 days (new personal Play accounts) | Policy | Start the closed test on day one; give a shareable opt-in link and a tester counter; suggest an organisation account, which is exempt |
| Creating the Play app and first declarations | Play Console forms | Agent prepares every answer (data safety, content rating) as copy-paste text |
| Android developer verification for APK downloads | Required in four countries now, global in 2027 | Default to Play internal testing; for direct APKs, guide the limited-distribution account (20 devices, email only) |
| Windows signing identity | Microsoft validates ID in the Azure portal only; 1 to 30 business days; individuals outside US/Canada are ineligible | Ship unsigned "preview" builds immediately with an honest SmartScreen notice; offer Microsoft Store (free, re-signs) as the path for ineligible users |
| Custom domain DNS | User controls their registrar | Show the exact CNAME; verify automatically; offer Cloudflare Registrar purchase in-product later |
| Installing the GitHub App | OAuth consent is the user's | One click; request only the permissions listed in A |

---

## 6. Risks and open questions

1. **Artifacts is in beta** with a 1 GB repo cap, 32 MiB file cap, no LFS and no PR primitives. Does a vibestack repo with generated `gen/` output and snapshots stay under 1 GB? What is the migration path if the product changes?
2. **boat.dev concentration:** EU-only regions, plan-level caps on concurrent sandboxes and starts, per-start fees, no documented KVM, and a small vendor. Need a volume contract and a second Linux executor (Hetzner bare metal over SSH already works with `vibestack remote`).
3. **Policy gap:** neither Cloudflare nor Railway provides macOS or Windows. A third vendor class is unavoidable; choose it deliberately.
4. **GitHub terms:** hidden repos in a VibeCloud org and reselling Actions both conflict with published terms. Connected-GitHub mode is fine because the user owns the account.
5. **Self-hosted Actions fee:** postponed, not cancelled. Do not design around free self-hosted Actions minutes.
6. **Apple 4.2 / 4.2.6:** VibeCloud is an "app generation service". Apps must be submitted from the user's own account and must be more than a wrapped website. Expect rejections; build the pre-flight around them.
7. **macOS licence:** two macOS VMs per host limits density; the leasing terms need a legal read before we rent Mac time to customers.
8. **Windows signing eligibility** excludes most individual developers worldwide. Artifact Signing's price could not be read. Is a Store-first Windows path acceptable?
9. **Rendering parity:** tests run in Chromium; shipped apps run in WKWebView, Android WebView, WebView2 and WebKitGTK. Add WebKit to the Playwright matrix and decide whether Electron is the desktop fallback.
10. **Updater key custody:** the Tauri updater key is unrecoverable. Needs backup, export on project transfer, and a documented rotation story.
11. **Unverified numbers** to confirm before pricing the product: Scaleway and AWS Mac rates, Artifact Signing price, BrowserStack and emulator.wtf rates, Bitrise per-minute rates, Namespace generic macOS API, Play API app creation, API-created Developer ID certificates, KVM on boat.dev and Namespace.
12. **Simulator vendor dependence:** Expo Simulators is new (GA 2026-11-12) and its included minutes end in 2027. Our own Macs remove the dependence but add operations.
13. **Durations in section 3 are estimates.** Measure a real vibestack template run on each candidate runner before committing prices.
