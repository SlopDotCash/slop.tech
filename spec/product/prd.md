# VibeCloud PRD

VibeCloud is the hosted platform for [vibestack](https://github.com/lalalune/vibestack).
You describe an app to the coding agent you already pay for, or to VibeCloud
in a browser, and VibeCloud supplies everything between the prompt and a
running product. You never open GitHub, Cloudflare, Railway, boat.dev, a CI
dashboard or a signing portal.

Each requirement area below links to the spec that states its rules, and each
spec links back here. The evidence behind every number is in the
[research](./research.md). The [prototype](../../prototype/index.html) shows
every screen named in this document.

## Problem

A coding agent can write an app in an afternoon. Shipping it still takes a
repository, a remote cache, CI, a sandbox per agent, a host for the frontend
and the backend, a database, signing certificates, store accounts and five
bills. Every one of those is a vendor console the builder has to learn, and a
place where an idle resource keeps charging.

App builders such as Lovable and Bolt hide that work, but they lock the model,
meter in private credits, and stop at the web. Agent clouds such as Claude Code
on the web and Codex cloud run one vendor's agent and host nothing.

## Goals

| Goal | Held by |
|---|---|
| From a prompt to a deployed, checked app with no vendor console | The user names what they want (a preview, a database, an iOS build); VibeCloud chooses and operates the provider. |
| Any agent: Claude, Codex, Antigravity, Grok Build and Muse, on the user's own subscription or key, through the vendor's own harness | [Agents](#agents-and-subscriptions), [Vendor terms](#vendor-terms) |
| Every change specified and simulated, and proved where a proof exists, before it ships, as vibestack already does, with a PRD a client can read | [PRD and specs](#prd-and-specs), [Checks](#checks) |
| Parallel by default: a goal becomes a swarm, each task in its own container, and the user can see every agent and command that is running | [Goals and swarm](#goals-and-swarm), [Chat](#chat) |
| Web, installable web app, iOS, Android, macOS and Windows from one project | [App builds and stores](#app-builds-and-stores) |
| One bill in dollars that shows what each provider charged and what VibeCloud added | Show provider price, markup and any hourly rounding separately in dollars. No credits. |
| Nothing left running: every resource has an owner, a last use and an end | [Cleanup](#cleanup) |
| Leaving is one click | `git clone` always works, and an export deploys to the user's own Cloudflare account. |

## Not goals

- Selling model calls. Slop includes Surplus app generation in the
  subscription. Customers may also connect their own subscriptions or
  keys. Slop charges no per-call or token fee in either case.
- Proxying, pooling or sharing subscription accounts, as
  [elizaOS/pool](./research/claude-and-pool.md) does. Its own join page says it
  breaks the vendor's terms.
- A general cloud. VibeCloud hosts vibestack apps, not arbitrary workloads.
- Owning the user's store identity. Apple and Google accounts stay theirs.

## People

| Who | Wants | Uses |
|---|---|---|
| **Builder** | To ship without operating anything | Their agent, the chat, the PRD |
| **Owner** | To know what is running and what it costs, and to cap it | Billing, Team, approvals |
| **Client** | To see the thing and say what is wrong, with no account | The client link |
| **Staff** | To issue keys, watch margins and catch abuse | The Staff console |

## Product map

```mermaid
flowchart LR
  subgraph You
    A[Your agent<br/>Claude · Codex · Antigravity · Grok Build · Muse]
    W[VibeCloud in the browser]
    P[Your phone]
  end
  subgraph Project
    C[Chat<br/>one per project] --> T[Threads<br/>one per piece of work]
    D[PRD<br/>stories under each section]
    R[Design<br/>prototype · versions · client review]
    S[Ship<br/>web · stores · desktop · try on a device]
  end
  subgraph Hidden
    G[Repository]
    K[Containers + cache]
    I[Checks]
    H[Hosting<br/>site · API · database · cache · files]
    B[App builds<br/>iOS · Android · macOS · Windows]
  end
  A -- connector --> C
  W --> C
  P -- answers and approvals --> C
  T --> K --> I --> H
  I --> B
  T --> G
  D --> I
  R --> T
  S --> H
  S --> B
```

A project keeps the selected thread across five places in this order.

| Place | Shows | Prototype |
|---|---|---|
| Chat | The conversation, its threads, each thread's changes and checks | `#chat` |
| Plan | Full PRD with linked sections, user stories, service behavior, rules and their verification status | `#prd` |
| Design | The checked prototype, a chat for changes, versions and client comments | `#design`, `#review` |
| Build | The revision, change summary, test results, repairs and preview link | `#build` |
| Publish | Release review, web hosting, domains, sharing metadata, stores and devices | `#ship` |

Always in view: the **Meter** (this month's spend against the cap, in the
project header or organization navigation, for a role that sees usage), **N running** (what is running now, in
every project's top bar while anything runs) and the **bell** (Waiting on you).

An action shows its button busy until the server answers; a failure keeps the
dialog open with the reason. What each failure leaves is in its spec: a merge
that conflicts with main leaves the thread ready for review, marked Can't
merge ([Chat](../chat/index.md#a-thread-whose-merge-conflicts-with-main-stays-ready-for-review-marked-cant-merge-until-its-agent-rebases-it-on-request)),
a failed production deploy leaves production and its database as they were
and spends its approval
([Hosting](../hosting/index.md#a-deploy-to-production-that-fails-leaves-production-on-the-version-it-ran-and-its-database-as-it-was-and-spends-its-approval)),
and a declined card adds nothing to the wallet
([Billing](../billing/index.md#a-declined-card-adds-nothing-to-the-wallet-and-a-declined-automatic-top-up-also-turns-automatic-top-up-off-and-alerts-the-owners-and-billing-members)).
When live updates drop, the top bar says
Reconnecting and live figures stop ticking until they return. Each screen
shows its layout with placeholder rows until its data arrives, and a failed
load shows the reason and Retry in place. An address for something deleted,
purged or unknown goes to Projects with a toast naming what was not found.

Behind them: **Project settings** (`#settings`: general, secrets, machines,
code, delete). Across projects: `#projects`, `#agents`, `#usage` (Billing),
`#team`, `#prefs` (Your account, from the avatar). Outside the app: `#home`,
`#pricing`, `#signin` (with the device-code confirm), `#connect`, `#start`,
`#closed` (Your organizations are closed, where a person lands whose
organizations are all closed). For
staff: `#admin`, the Staff console, from the avatar.

## Journeys

Each is specified by the requirements named and walked end to end in the
prototype by `node prototype/journeys.mjs`, at desktop and phone widths.

| # | Journey | Steps | Requirements |
|---|---|---|---|
| 1 | **First app from my agent** | Run one command in Claude Code → sign in by device code → say what to build → the agent creates the project; its first thread writes the PRD and first spec → preview link in the terminal | [Connect](#connect-your-agent), [Projects](#projects-and-repositories), [PRD and specs](#prd-and-specs) |
| 2 | **First app in the browser** | Type a prompt on the home page → sign up, the prompt is kept → review and refine the plan → approve the build → inspect the preview → check results → merge → approve publication | [Projects](#projects-and-repositories), [PRD and specs](#prd-and-specs), [Chat](#chat), [Agents](#agents-and-subscriptions) |
| 3 | **Start local, continue in the cloud** | Close the laptop mid-task → the thread offers "Continue in the cloud" → work moves as a branch and a note → resume from the browser or phone | [Handoff](#start-local-continue-in-the-cloud) |
| 4 | **Client review** | Share the prototype → the client opens the link, pins a comment and gives a name → the builder sends the comment to an agent → the client sees what changed and approves | [Review](#prototype-and-client-review) |
| 5 | **A limit hits** | The 5-hour window fills → the next thread opens on another vendor's agent, or on an API key under its monthly limit, or waits for the reset; a second account of the same vendor asks first | [Agents](#agents-and-subscriptions) |
| 6 | **Ship to the stores** | Add iOS → do Your part → build, try it on a simulator from Ship, upload to TestFlight → approve the submission | [App builds](#app-builds-and-stores) |
| 7 | **Out and about** | A push arrives: "Priya Raman asked to raise the Fieldnotes cap" → open, Face ID, raise the cap → reply to a question in Telegram | [Messaging](#messaging-and-approvals) |
| 8 | **The bill** | Open Billing → see each line's provider price, markup and hourly rounding → set a cap → builds pause at the cap, production stays up | [Billing](#billing) |
| 9 | **A deal key** | Apply a deal key at sign-up or in Billing → the markup changes on the next line, and the plan fee from next month | [Deal keys](#deal-keys) |
| 10 | **Leaving** | In Project settings: sync to GitHub, or export → deploy to my own Cloudflare account → delete the project | [Projects](#projects-and-repositories) |
| 11 | **Change the requirements** | Edit a PRD section → it shows its story out of date → send it to an agent → the story and rule are updated under that section → the rule is proved | [PRD and specs](#prd-and-specs), [Checks](#checks) |
| 12 | **Ship and take it back** | From a thread, deploy its checked change to production → approve → something is wrong → roll back in one step | [Hosting](#hosting) |
| 13 | **Staff** | Issue a deal key → see an organization whose cost outruns its revenue → suspend it | [Deal keys](#deal-keys), [Staff console](#staff-console) |

## Requirements

### Projects and repositories

Spec: [projects](../projects/). Prototype: `#projects`, `#settings`.

- Creating a project needs a name or a prompt and nothing else. The
  repository, cache namespace, preview environment and first container are
  provisioned without a question. A project can also start from an existing
  repository, pushed from the CLI ([`vibecloud push`](#connect-your-agent))
  or imported from a public GitHub repository. Checks run on the copied revision. A
  prompt typed on the home page before sign-up (together with any attached
  images, HTML, PDFs, Markdown, or plain text files) is kept through sign-up
  and never asked for again. Starting in the browser requires no desktop agent.
  The first thread drafts the PRD. A person can ask for changes or edit the
  section text, then approve the plan to begin building. Design changes
  carry the current requirements into the next revision. A draft never counts
  as proof. The Build view reads the results for the exact submitted revision.
- Before sign-in, the homepage presents a single brief with file attachments,
  a five-stage walkthrough, catalog prices and three read-only examples.
  Each example identifies its source and separates the captured application
  from its build evidence. No visitor can mutate the original project.
- The repository is managed and hidden. Every thread that changes code works on its own branch.
  A change is reviewed in VibeCloud, inside its thread: files, diff, checks,
  preview, merge.
- `git clone` works for every member at any time. Git over HTTPS signs in
  with the person's VibeCloud account through the `vibecloud` CLI's git
  credential helper (device-code sign-in, as in
  [Connect your agent](#connect-your-agent)). The credential works only while
  the person is a seated member who may clone, and ends when they are
  removed, leave, lose that role or delete their account.
- A project can mirror to the user's own GitHub ("Sync to GitHub") through a
  GitHub App; VibeCloud creates the repository under the account where the
  GitHub App is installed when it does not exist. It refuses an existing
  repository that is not empty or that the App cannot reach, saying e.g.
  "The GitHub App can't reach tidewater/x. Add it on GitHub." Once mirrored,
  pull requests there are the review surface and VibeCloud reports as a
  check.
- Export produces the repository; a production snapshot of every database
  (SQL dump) and file store (archive); the secrets by name only
  (`.env.example`), since their values are never shown again; and an
  `alchemy.run.ts` that creates those resources in the user's own Cloudflare
  account, loads the snapshot on the first deploy, keeps its state in that
  account, and stops until every listed secret is set. Postgres and
  long-running services, which VibeCloud hosts on Railway
  ([Architecture](#architecture)), are listed in the export as needing their
  own host.
- An Owner or an Admin deletes a project, after their passkey while
  Deletions is on their approval list, as it is by default. Deleting it
  stops everything it runs at once, keeps its data for 30 days, then deletes
  it. Restoring within 30 days brings it back whole.
- Clone, mirror, export and delete are in Project settings.

Stories: [Start a project from a prompt](../projects/index.md#story-start-a-project-from-a-prompt),
[Keep my work mine](../projects/index.md#story-keep-my-work-mine).

### Chat

Spec: [chat](../chat/). Prototype: `#chat`.

- One chat per project. It is the coordinator: it plans, starts a thread for
  each piece of work, and reports. A thread is a chat of its own that the
  project chat manages; the user can open and steer any of them.
- Threads are grouped by state: **Working**, **Waiting on you**, **Ready for
  review**, **Done**, and shown as **Needs you** (waiting on you and ready for
  review), **Working**, **Waiting on others** and **Done**. A thread waits only for a question it cannot answer,
  an approval it may not give itself, or a try again after its agent stopped twice.
- **What is running** is one tap from every project screen, on its **N
  running** button: each agent, the
  sub-agents it started, and each command, with where it runs, how long, and
  what it has cost. Any agent, sub-agent or command can be stopped; a check
  run cannot, since a newer push cancels it.
- The composer has **Plan** and **Build**. In Build every message is a goal:
  the chat splits it into tasks, runs every ready task in parallel, and keeps
  working until every task is merged or dropped and the checks pass. A project
  has one goal open at a time: a message sent while one runs is added to it,
  or starts a new goal after the person confirms stopping the open one. `/goal`
  and `/swarm` are accepted and change nothing. Plan only plans.
- Builders can attach images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`,
  `.svg`), HTML (`.html`, `.htm`), PDF (`.pdf`), Markdown (`.md`, `.markdown`),
  and plain text (`.txt`) files to the home prompt and chat composer (up to 10
  files, 10 MiB each, 25 MiB per message). Unsupported or oversized files are
  refused without losing the draft; accepted attachments are recorded on the
  thread's turn and passed to the coordinator and agent.
- A thread ready for review shows its summary, diff size, checks and preview.
  The notification bell opens the checked revision in Build. An older
  notification identifies when the build has changed.
  Merging it is the user's call unless the project is set to merge when checks
  pass, in project settings. Several ready threads whose checks passed can be
  merged in one action, one after another.

Stories: [Talk to one chat per project](../chat/index.md#story-talk-to-one-chat-per-project),
[See what is running](../chat/index.md#story-see-what-is-running),
[Decide what waits on me](../chat/index.md#story-decide-what-waits-on-me),
[Attach files to a prompt or message](../chat/index.md#story-attach-files-to-a-prompt-or-message).

### Goals and swarm

Spec: [swarm](../swarm/). Prototype: `#chat`, `#settings`.

- A goal is split into tasks with dependencies. Every task whose dependencies
  are done starts at once, up to the project's parallel limit: 1 to 16, 8 by
  default.
- Each task gets its own thread, branch and container. Two tasks never write
  the same branch.
- A task's container runs its commands and holds its branch. Each task
  starts on the first account or key in the person's order that has room
  ([Agents](../agents/index.md#story-keep-working-when-a-limit-hits)). A
  subscription runs on their computer or in their cloud box in that
  organization and is never
  copied into a task's container; a key runs in the task's container.
- A goal is done only when every task is merged or dropped by the user and
  the checks pass on the result. A failed task is retried once, then waits on
  the user. A task ready for review whose checks fail goes back to running
  when a place is free, and waits as ready for review until then.
- Stopping a goal stops its tasks and keeps their branches.

Stories: [Give a goal and let it run](../swarm/index.md#story-give-a-goal-and-let-it-run),
[Work in parallel, always](../swarm/index.md#story-work-in-parallel-always).

### PRD and specs

Spec: [prd](../prd/). Prototype: `#prd` (`#specs` opens it).

- Plan opens on the full PRD. Selecting a section focuses its text, linked
  stories and checks. Stories describe visible screens and components, data
  changes, permissions, background work, failure states and recovery.
  Follow a story into Design or Build to see it beside the active work.
  The return link opens the same section in Plan. Proposed behavior remains
  distinct from the evidence for a checked specification.
- A person can describe a change in Chat or edit a section in place. An
  unfinished edit blocks approval. If another person changes the document
  first, the editor keeps their draft. A plan drafted against an older main
  revision needs a fresh review before a build can proceed. Approving the
  plan submits the reviewed wording and starts the build in one operation.
- A generated plan identifies remaining work. Only linked spec stories have
  rule results. A successful build alone says nothing about an unimplemented
  requirement. Each linked story points back to its section.
- A link is **in step** when both ends were reconciled together. Editing the
  PRD marks the link **PRD ahead**, shown as "Story out of date"; a spec change
  marks it **spec ahead**, shown as "PRD out of date".
  Either is cleared by an agent or a person bringing the other side up to
  date, never by dismissing it.
- A section with no story says "No story yet", and offers "Write the story".
- Removing a story removes its links; removing a section leaves its stories
  marked as having no PRD section.
- Under each section the PRD shows its stories, their rules, the Quint behind
  a rule on demand, and one state per rule: proved, tested (held on simulated
  runs), failing, or not checked.

Stories: [Edit the PRD and keep the specs in step](../prd/index.md#story-edit-the-prd-and-keep-the-specs-in-step),
[Follow a link both ways](../prd/index.md#story-follow-a-link-both-ways),
[See whether each rule holds](../prd/index.md#story-see-whether-each-rule-holds).

### Prototype and client review

Spec: [review](../review/). Prototype: `#design`, `#review`.

- Every project has a clickable prototype, versioned. Agents publish a new
  version; nothing overwrites an old one.
- A client link opens the newest version to anyone who has it. The reviewer
  gives a name, no account, before their first comment, reply or verdict, and
  may add an email to be told of new versions.
  The link has no expiry unless a builder sets one, and can be turned off.
  It counts how often it was opened by people who are not signed-in members
  of the organization; a builder's Preview is not counted.
- A reviewer pins a comment to a spot, replies, and gives a verdict on a
  version: approved, or changes wanted. The builder is notified of each on
  their channels.
- The builder sends a comment to an agent as a thread. When that thread
  merges and a new version is published, the comment is resolved, and the
  link shows each reviewer what changed since their last visit. The builder
  can mark a comment as needing no change, which resolves it.
- A version is approved when at least one reviewer gave a verdict, every
  verdict on it is approved, and no comment is still open or with an agent.

Stories: [Share a prototype with a client](../review/index.md#story-share-a-prototype-with-a-client),
[Comment and approve as a client](../review/index.md#story-comment-and-approve-as-a-client).

### Containers

Spec: [containers](../containers/). Prototype: `#settings` (Machines).

- Work gets a container without anyone asking for one. It starts from a
  snapshot of the project with dependencies and caches in place: seconds, not
  an install.
- A container is billed by the second while awake. Idle time is billed up to
  the idle limit, then it sleeps for free; a sleeping container is deleted
  after the keep period. Seconds a container works after its project is paused
  are not charged.
- A warm spare means the next thread starts at once.
- Cleanup never interrupts a run.

| Default | Value |
|---|---|
| Size | 4 vCPU, 8 GB; 8 vCPU, 16 GB for checks and builds |
| Idle limit | 10 minutes |
| Kept asleep | 7 days |
| Warm spares | 1 per active project |

Stories: [Start working in seconds](../containers/index.md#story-start-working-in-seconds),
[Pay only for seconds that work](../containers/index.md#story-pay-only-for-seconds-that-work),
[Clean up after me](../containers/index.md#story-clean-up-after-me),
[Start the next thread on a warm spare](../containers/pool.md#story-start-the-next-thread-on-a-warm-spare),
[Let an unused spare sleep](../containers/pool.md#story-let-an-unused-spare-sleep).

### Cache

Spec: [cache](../cache/). Prototype: `#settings`, `#usage`.

- Everything generated is cached once and restored everywhere: installed
  packages, the package store, build outputs, Quint and Dafny results,
  browsers and mobile toolchains. Containers, checks and the user's own
  computer share it.
- An entry is addressed by the hash of what produced it. An entry whose
  content does not match its hash is refused.
- A project's cache is its own. Only public packages and toolchains fetched
  by VibeCloud itself are shared between organizations.
- Only a trusted run (a check on a merged change) may write proof and model
  results that other runs trust.
- Unused entries expire: 14 days for build outputs and installed packages,
  30 days for the rest. An organization holds at most 20 GB; the least
  recently used goes first.

Stories: [Never install twice](../cache/index.md#story-never-install-twice),
[Keep my cache mine](../cache/index.md#story-keep-my-cache-mine),
[Forget what nobody uses](../cache/index.md#story-forget-what-nobody-uses).

### Checks

Spec: [checks](../checks/). Prototype: `#build`.

- Build shows which revision ran, what changed, what passed, and what needs
  attention. A failed thread check starts up to three automatic repairs
  per instruction. A repeated failure asks the person for direction.
  Remaining requirements stay visible through release review.
- The built-in editor works on React views and sharing metadata in Slop
  starter projects. Imported repositories use Git for code changes. Their
  source and checks remain tied to the imported revision. The example
  workspaces distinguish local packaging, tested service behavior and
  hosted delivery.

- Every push to a thread's branch is checked: set up, generate, model,
  simulate, replay, types, proofs, tests, click-through, deploy preview.
- Merging a thread checks main with the merged change; that check is the
  trusted run, and only its proof and model results are trusted by later
  checks of main; a failing check of main opens in the project chat and on
  the merged thread
  ([checks](../checks/index.md#a-run-on-main-reuses-its-model-and-proof-results-only-when-a-trusted-run-wrote-them)).
- A stage runs only when every stage before it passed. A run passes only when
  every stage passed.
- A new push to the same branch cancels the run before it. A stage whose
  inputs have not changed is reused from the cache and costs nothing. A check
  is billed as the container seconds it runs and has no price of its own.
- A failing run opens in its thread, on its checks, with what failed (the
  trace, the rule or the failing test); the thread goes back to work once its
  project has a free place and is not paused, and until then waits as ready
  for review, marked Checks failed.

Stories: [Check every change](../checks/index.md#story-check-every-change),
[Stop paying for stale runs](../checks/index.md#story-stop-paying-for-stale-runs).

### Hosting

Spec: [hosting](../hosting/). Prototype: `#ship`, `#settings` (secrets).

- An app has a frontend, a backend, a database, a cache and file storage
  without the user choosing a product for any of them. The database is SQLite
  by default; Postgres is provisioned when an Owner, an Admin or a Developer
  asks for it and accepts its fee.
- A backend that needs a long-running process (a socket server, a worker, a
  binary) says so in its spec. VibeCloud runs it as a service, shows its
  monthly fee, starts it only once the fee is accepted, and lets it sleep when
  idle; sleeping does not change the fee.
- Every thread has a preview at its own address. A preview expires 7 days
  after its last deploy.
- Publish reviews the checked revision on main. The preview and release
  have separate checks. The person can inspect the page title, search
  description and social image and request a change in Chat. A follow-up
  edit uses the merged project files and requires new checks.
- Production takes only a version whose checks passed, and only with an
  approval from someone allowed to give it.
- Production can be rolled back to any earlier version in one step. The
  database is never rolled back by a code rollback.
- The production database can be restored to any point in the last 30 days,
  into a copy first, which replaces the production data only with an Owner's
  or Admin's approval. A restore point is taken before every
  migration.
- Link a custom domain with a TXT ownership check and a CNAME. Slop checks
  the certificate before routing traffic. Customers can also authorize Slop
  to register a domain on their behalf. The wallet pays for a confirmed
  registration or renewal once, separately from monthly hosting.
- Secrets are set by name, never shown again, and reach only the environment
  they were set for.
- Logs, requests, errors and cost per resource on one page are
  [Later](#later).

Stories: [Preview every change](../hosting/index.md#story-preview-every-change),
[Ship to production safely](../hosting/index.md#story-ship-to-production-safely),
[Take it back](../hosting/index.md#story-take-it-back),
[Run a long-lived backend](../hosting/index.md#story-run-a-long-lived-backend),
[Keep secrets in their environment](../hosting/index.md#story-keep-secrets-in-their-environment),
[Use my own domain](../hosting/index.md#story-use-my-own-domain).

### App builds and stores

Spec: [builds](../builds/). Prototype: `#ship`.

| Target | Shell | Built on | The user supplies | Delivered to |
|---|---|---|---|---|
| Web | none | Linux container | nothing | its URL |
| Installable web app | manifest and service worker | same build | nothing | the same URL |
| iOS | Capacitor | Mac runner | Apple Developer membership, App Store Connect API key, first app record, privacy answers | TestFlight, then the App Store |
| Android | Capacitor | Linux container | Play Console account, Play API access, first app record | Play testing, then Google Play |
| macOS | Tauri | Mac runner | Developer ID certificate | a notarized .dmg at a download link, and an update feed |
| Windows | Tauri | Windows runner | a signing identity, or ship unsigned | an .exe installer at a download link, and an update feed |

- Adding a target shows a checklist of what only the user can do, each item
  with the one link that does it. A store build cannot start until its
  checklist is complete.
- Signing keys are generated or uploaded once, encrypted for the
  organization, and released only to the build step that signs.
- The App Store Connect API key and Play API access are uploaded once,
  encrypted for the organization and released only to the step that uploads.
- Apple Developer membership, the App Store Connect API key, the Play Console
  account, Play API access and the Developer ID or Windows signing identity
  are held by the organization and reused by every project; only the app
  record and the privacy answers are per app.
- A store build is uploaded to a test track on success, and submitting it
  for review needs the user's approval every time. The store's approval
  releases it on the track chosen at submission with no second approval; a
  rejection shows on the target as Rejected with the store's reason and as a
  message in the thread that submitted it, in Waiting on you, and a new build
  can be submitted. A desktop build becomes the public download when a
  builder releases it, after their own passkey while their approval setting
  lists desktop releases (the default); installed apps update from the feed. The Mac App Store and the Microsoft Store come after the first
  release.
- Agents test on devices they do not own: an iOS Simulator, an Android
  emulator, a browser, a desktop. A session is billed by the second, ends
  when its run ends or after 10 idle minutes, and is shown on its target in
  Ship, with its recording.

Stories: [Build for every screen](../builds/index.md#story-build-for-every-screen),
[Reach the store](../builds/index.md#story-reach-the-store),
[Try it on a device I don't own](../builds/index.md#story-try-it-on-a-device-i-dont-own).

### Agents and subscriptions

Spec: [agents](../agents/). Prototype: `#agents`, `#start`, `#settings`.

An agent runs in one of these ways. Which are offered depends on what each
vendor permits, recorded in [Vendor terms](#vendor-terms).

| Way | Where the harness runs | Who is billed for inference | VibeCloud markup |
|---|---|---|---|
| **Your computer** | The vendor's app or CLI on a computer the user paired | The user's subscription | 0% |
| **Your cloud box** | The vendor's unmodified binary in a container that belongs to one user, who signed in there through the vendor's own flow | The user's subscription | 0% on inference; the box is a container |
| **Your API key** | A cloud container | The user's own API key | 0% |
| **Slop app generation** | Slop through Surplus | Slop | Included in the plan |
| **The vendor's cloud** | The vendor's own hosted agent, reached only by its handoff from the user's computer | The user's subscription | 0% |

- An account belongs to exactly one person and is never used for another
  member's work. When the person stops building in an organization (moved to
  Billing, leaves, is removed or deletes their account), the logins in their
  cloud box there, their API keys and their provider-managed keys there are deleted
  after the running turn ends.
- VibeCloud never holds a subscription login. On the user's computer it stays
  in the harness; in a cloud box it stays in that user's encrypted volume and
  is deleted with the box.
- Each account shows the vendor's own limits: how much of each window is used
  and when it resets, read from what the official harness reports. Where a
  vendor reports nothing, the page links to the vendor's usage page.
- A person may add several accounts of one vendor that are theirs, such as a
  personal plan and a work seat, and choose, per project, which of their
  accounts of one vendor new work uses.
- **When a limit hits**, new work follows this order unless the user set
  another. The order is the person's, the same in every project:
  1. another vendor's agent that has room;
  2. the same vendor through an API key, up to the monthly limit the user set on it (a
     plan's included API credits are spent through such a key);
  3. wait for the reset, which the thread shows as a countdown.

  Where the vendor's terms allow it ([Vendor terms](#vendor-terms)), moving
  to a second account of the same vendor asks first, on the user's channels
  like any other question; elsewhere work never moves to it by itself, and
  the person may choose it for a project. VibeCloud never rotates accounts
  silently.
- A running thread is never moved mid-turn. The switch applies to the next
  turn, and the thread says which agent is now working and why.
- VibeCloud never sends a prompt to hold or start a limit window.

Stories: [Bring my own subscriptions](../agents/index.md#story-bring-my-own-subscriptions),
[See my limits](../agents/index.md#story-see-my-limits),
[Keep working when a limit hits](../agents/index.md#story-keep-working-when-a-limit-hits).

### Connect your agent

Spec: [handoff](../handoff/). Prototype: `#connect`, `#start`, `#signin`.

One package serves every agent: a remote MCP server with OAuth, an agent
skill, an `AGENTS.md` block and the `vibecloud` CLI that writes each agent's
configuration.

| Agent | Install |
|---|---|
| Claude Code, Claude Desktop | Add the VibeCloud plugin, or the connector in settings |
| Codex CLI, ChatGPT | `vibecloud connect codex`, or add the app in ChatGPT |
| Antigravity | `vibecloud connect antigravity` |
| Grok Build | `vibecloud connect grok` |
| Muse | `vibecloud connect muse` |

On a computer without the CLI, each command runs with nothing installed
first by prefixing it with `npx` (`npx vibecloud connect codex`), which
fetches the CLI and runs it.

- `vibecloud push`, run in a repository folder, pushes that repository as a
  new project named after the folder, then prints the project's address and
  its preview. The checks run on it as on any push.
- Sign-in from a terminal is a device code: a short code, a link, and a
  confirm page that names the agent and the computer. Pairing a computer uses
  the same code. A device code expires after 15 minutes.
- From the agent the user can create a project, edit the PRD, start and stop
  threads, read checks, open a preview, ask for production and read usage;
  approvals, payments, keys, member changes and settings open the browser.
- Heavy commands the agent runs (`pnpm install`, `pnpm check`, builds, tests,
  dev servers) run in the project's container, as `vibestack-remote` does
  today, so a laptop is never the limit.

Stories: [Connect the agent I already use](../handoff/index.md#story-connect-the-agent-i-already-use).

### Start local, continue in the cloud

Spec: [handoff](../handoff/). Prototype: `#chat`.

- A thread has exactly one driver at a time: a harness on a paired computer,
  or a harness in the cloud.
- A computer is quiet after 2 minutes without a heartbeat from its harness,
  and the thread shows it as asleep.
  When the computer driving a thread goes quiet, the thread offers Continue
  in the cloud, above its composer and as a request on the person's channels,
  wherever a handoff is allowed.
- Handing off, either way, moves the work: the branch, the uncommitted changes and a note
  of what was being done. It never moves a login or a vendor session.
- Where a vendor has its own handoff to its own cloud, VibeCloud starts that;
  its branch and history come back to the thread.
- The thread's history is one history, whoever drove it.

Stories: [Start on my computer, continue in the browser](../handoff/index.md#story-start-on-my-computer-continue-in-the-browser).

### Messaging and approvals

Spec: [approvals](../approvals/). Prototype: `#prefs`.

- Channels: the installed web app with push, a Telegram bot, and email
  replies. A channel is paired once from a signed-in session.
- From any channel the user can read status and answer a question. Status
  lists what is running and what waits on the person, filtered as Waiting on
  you is, with dollars only for those who may see usage; it is answered only
  on the channel that asked and changes nothing.
  Starting and stopping a thread from a channel is [Later](#later).
- Production deploys, database restores and store submissions always need
  approval: production deploys and database restores from an Owner or Admin,
  a store submission from the user every time. The user's setting covers the
  rest: by default desktop releases, deletions, secret changes and any spend
  above $5. These, what is on the default list and any spend above $5 are
  approved only on an approval page with a passkey, never by a text reply.
  The user may also add "Everything else an agent does" (running a command,
  starting a sub-agent, handing a thread in for review): each such step then
  waits for an approval sent to the Owners and Admins, which a reply can give
  unless it spends more than the limit.
- A request goes to every person who may settle it, and the first answer
  settles it for all of them; the others see who settled it. A question from
  an agent goes to the person who started its thread. The bell and Waiting on
  you show a person only what they may answer.
- An approval is for one action. It expires after 24 hours, and once given or
  declined it cannot be used again.
- During quiet hours only what the user marked urgent is sent; the rest
  arrives together when they end.

Stories: [Answer from anywhere](../approvals/index.md#story-answer-from-anywhere),
[Step up for anything risky](../approvals/index.md#story-step-up-for-anything-risky).

### Identity and teams

Spec: [identity](../identity/). Prototype: `#signin`, `#team`, `#prefs`.

- Sign in with a passkey, GitHub, Google or an emailed link. The
  first sign-in by GitHub, Google or an emailed link makes the
  account; a passkey signs in only to an account that holds one. Signing up by GitHub,
  Google or email adds no passkey; a person without one adds it when a
  step asks for it, and the step goes on. An emailed link works once and
  expires after 15 minutes. A deleted account is never signed in to again: a
  sign-in by GitHub, Google or an emailed link whose identity belonged
  to a deleted account makes a new, empty account, and nothing of the deleted
  one carries over to it.
- Each device holds its own sign-in. Your account lists them, and signs out
  one device or every other device.
- An agent or a computer signs in by a device code the person confirms in
  the browser; the code expires after 15 minutes
  ([Connect your agent](#connect-your-agent)).
- Everything belongs to an organization: projects, secrets, the wallet. A
  person can belong to several.
- An organization is named after the person who makes their first one; a
  later one is named in the New organization dialog (prefilled
  "{first name}'s organization"); an Owner renames it from Team.

| Role | May | Opens |
|---|---|---|
| Owner | Everything, including closing the organization | Projects, Agents, Billing, Team |
| Admin | Everything a Developer may, plus members, secrets, domains, production approvals, deleting a project; sees usage and invoices | Projects, Agents, Billing, Team |
| Developer | Build, preview, ask for production | Projects, Agents, Team |
| Billing | Billing: usage, invoices, top-ups, cards, caps, deal keys; clone the repository | Projects, Billing |
| Reviewer | Comment on a shared prototype; no account | The client link only |

- A place a role may not open is hidden, not shown disabled. Team opens for a
  Developer to see who is in it; only Owners and Admins change it. A Billing
  member sees projects but cannot build in them or open their previews.
- Controls follow identity's permissions. The Meter and every money figure
  (project cards, Ship cost, Running cost per hour, Machines rates) need
  SeeUsage, with two exceptions: the monthly fee quoted before a builder
  accepts it, and a builder's own keys on Agents, where they see provider
  usage and manage personal key limits directly with the provider. A Developer sees N
  running and the bell, not the Meter. Raising a
  cap needs SetCaps, which only Owners and Billing members hold: on a thread
  paused at the cap an Admin or a Developer sees "Ask to raise the cap",
  which sends a request to every Owner and Billing member. The composer, Plan and Build, Stop, Sleep and
  Wake, Send to an agent and the project settings (Merge when checks pass,
  the parallel limit, the name) need Build, so a Billing member reads threads without
  acting in them and cannot change a project. An address a role may not open
  goes to Projects.

- Team shows the workspace's current members and pending invitations from
  its sign-in service. An invitation expires after seven days and holds
  no seat. Owners and Admins can cancel pending invitations and see how
  many days remain. Only an Owner can appoint or change another Owner.
- The invite link opens `/signin?invite=<id>`. The recipient signs in with
  the invited address before reviewing the invitation and choosing Join.
  Joining opens Projects in that organization. A paid workspace grants
  additional generation access only after an Owner or Billing member
  approves the prorated upgrade and payment succeeds. Accepting the invite
  alone never charges the card.
- Someone signed in with another address sees their own address and Sign
  out. The page hides the invited address and the Join button. While
  the organization is suspended the link reads "{org} can't take new members
  right now" with no Join. An expired or cancelled link, or one to an
  organization that is closed, shows "This invite has ended. Ask {inviter}
  for a new one."
- An open organization always has an owner; its last owner cannot leave or be
  demoted. Closing the organization releases them. Leaving takes a person to
  Projects in their next open organization, or signs them out when they have
  none.
- Removing a member stops their running turns first, then ends their
  sessions, containers and cloud boxes, deletes the logins in them and their
  API keys and provider-managed keys there, and ends their git credential; their threads
  wait for the remaining builders and their pending requests expire.
- Everything that changes who may act, what runs in production or what is
  paid is recorded with who, when and from which channel: members (invite,
  accept, cancel, role change, remove, leave, account deletion), approvals
  (given, declined, expired), deploys (production, rollback, failed),
  database restores, secrets, domains, store submissions, the store's answer
  and desktop releases, money (top-up, automatic top-up, card replaced, refund, cap
  change, deal key applied, trial started), organization (rename) and staff
  (support view opened,
  suspended, reinstated). Owners and Admins read the record on `#team`
  (Activity); it is kept 12 months. Exporting it is [Later](#later).
- A person can delete their account: they leave every organization, their
  sessions, containers and cloud boxes end, their passkeys, cloud-box logins,
  API keys and provider-managed keys are deleted, their git credential ends and
  their computers are unpaired (the vendor login on their own computer stays
  theirs); it is refused while they are the last owner of
  an open organization, and the last owner may delete their account once
  they have closed the organization, which Delete my account offers as one
  step when they are its only member; otherwise they appoint another owner
  first.
- Closing an organization stops everything it runs and keeps its data for 30
  days, in which an Owner can restore it from the organization switcher
  (Closed · N days left, Restore); then it is deleted, a final invoice is sent
  and its paid balance is refunded to its card with that invoice.

Stories: [Sign in and stay signed in](../identity/index.md#story-sign-in-and-stay-signed-in),
[Work as a team](../identity/index.md#story-work-as-a-team),
[Remove someone completely](../identity/index.md#story-remove-someone-completely),
[Close the organization](../identity/index.md#story-close-the-organization),
[Delete my account](../identity/index.md#story-delete-my-account).

### Billing

Spec: [billing](../billing/). Prototype: `#usage`, `#pricing`.

- **Usage** starts at the provider's list price plus 20%. For Boat machines
  and browser tests, round that hourly rate up to a whole cent once, then
  bill by the second while awake. Show the provider price, markup and any
  hourly rounding separately. Chat, PRD edits and swarm generation are
  covered by the subscription. Provider model costs never debit trial,
  included or paid funds. Personal keys and subscriptions are billed
  directly by their providers.
- **Builder** costs $25 a month for each Owner, Admin and Developer.
  Each paid builder adds $5 to the workspace’s shared monthly infrastructure
  credit. Billing members, reviewers and pending invitations are free.
  A team with three builders pays $75 and shares $15 in credit.
  Mid-month additions require approval by an Owner or Billing member
  for the prorated amount. Only a confirmed payment enables generation
  for the added builder. Removing a seat ends its renewal.
- **Wallet**: prepaid dollars that pay for usage past what the plan includes;
  the plan fee is charged to the card, which an Owner or a Billing member
  changes on Billing. Only an Owner or a Billing member moves money: tops
  up, turns on automatic top-up, replaces the card, asks for a refund, sets
  caps and applies a deal key. Top up from $10; automatic top-up of $25
  when the wallet, counting included usage and trial credit, holds under
  $5, if the user turns it on. A paid balance buys
  only VibeCloud services, cannot be transferred and does not expire; it is
  refunded in full whenever an Owner or a Billing member asks, or
  with the final invoice when an organization is purged.
  Trial and key credit has no cash value and ends on a stated date.
- **A failed plan charge** pauses builds and previews as at the cap until the
  plan is paid, and alerts the Owners and Billing members on their channels;
  production follows the wallet rules.
- **Trial**: $5 of usage for 30 days, no card, granted when the person's
  first organization is made (their email is verified at sign-up), once per
  person: a later organization the same person makes starts with no
  trial credit and needs a card before anything runs. It
  covers machine time separately from generation. Its containers reach only package
  registries, GitHub and the agent vendors. It stops at
  zero or at day 30.
- **Monthly fees** that run whether or not anyone uses the app (a custom
  domain, a long-running service, a Postgres database) are quoted apart and
  accepted before they start, then charged the quoted amount and its markup
  when accepted and again on the first day of each month, while production
  is up. Use does not change a fee; a new price
  is quoted and accepted again.
- **Caps**: per organization and per project, monthly, each starting at $50.
  Alerts at 50%, 80% and 100%. At the cap, or when the wallet is empty, builds
  and previews pause: nothing new starts, and each waiting thread shows one
  action, top up or raise the cap. A ready thread can still be merged by
  hand, since merging spends nothing; Merge when checks pass and Merge all
  ready wait until builds resume. How long a stage already running may finish is
  [Later](#later). Production stays up until the wallet is empty
  and for 72 hours after, with a warning each day. While
  production is stopping or stopped, every screen of the organization says
  so, with a top-up.
- **Stopped production** keeps its data, domains and secrets for 30 days and
  charges no monthly fees; a top-up brings it back. After that it is treated as
  a deleted project.
- Machine seconds accrue by project and rate across sandboxes. Other costs
  accrue in thousandths of a cent per reading. A GB-month row accrues
  once an hour: the gigabytes held × 1/720 of the GB-month price. Cache
  entries VibeCloud fetched or shares are billed to no organization; a
  project's Cache meter counts only entries charged to its organization's
  quota. A bill line is one meter
  for one day, rounded to whole cents when the day closes; the running month
  total shows unrounded to the cent.
- A charge is never larger than the usage it is for, and every line traces to
  a meter reading.
- The page is called Billing; a past month's invoice is that month's receipt.

Stories: [Know what everything costs](../billing/index.md#story-know-what-everything-costs),
[Never be surprised by a bill](../billing/index.md#story-never-be-surprised-by-a-bill),
[Try before paying](../billing/index.md#story-try-before-paying).

### Deal keys

Spec: [keys](../keys/). Prototype: `#usage`, `#signin`, `#pricing`, `#admin`.

- A **percent key** takes a percentage off the plan fee and off the markup.
  It leaves the provider charge and hourly rounding unchanged.
- A **free-usage key** waives the plan fee, markup and hourly rounding, and carries a
  monthly usage allowance paid by VibeCloud. Past the allowance, usage is
  charged at provider price.
- A key has a label, a number of uses, an end date, a state and a unique
  code `VC-<WORD>-<4 characters>`, matched ignoring case and surrounding
  spaces; the label defaults to the key's size ("50% off", "Free usage"). A
  refused Apply changes nothing and says one of: no such key, revoked, ended
  on {date}, no uses left. An organization holds at most one deal key at a
  time.
- An Owner or a Billing member applies a key, at sign-up or in Billing; an
  agent never does.
- Staff issue and revoke keys. Revoking takes effect on the next charge and
  never reaches back.

Stories: [Redeem a key](../keys/index.md#story-redeem-a-key),
[Issue and revoke keys](../keys/index.md#story-issue-and-revoke-keys).

### Cleanup

| Thing | Sleeps | Deleted | Rule |
|---|---|---|---|
| Container | 10 idle minutes | 7 days asleep | [containers](../containers/) |
| Project snapshot | never | 14 days unused | [Later](#later) |
| Device or browser session | never | 10 idle minutes, or when its run ends | [builds](../builds/) |
| Session recording | never | 30 days | [Later](#later) |
| Build that was not released | never | 30 days | [Later](#later) |
| Preview | never | 7 days after its last deploy | [hosting](../hosting/) |
| Logs | never | 7 days | [Later](#later) |
| Cache entry | never | 14 or 30 days unused, or over 20 GB | [cache](../cache/) |
| Cloud box login | with its box | with its box; when the member stops building there (moved to Billing, leaves, is removed or deletes their account), after the running turn ends; or when the organization is purged | [agents](../agents/), [identity](../identity/) |
| API key and provider-managed keys in an organization | never | when the member stops building there, after the running turn ends | [agents](../agents/) |
| Stopped production | 72 hours after the wallet empties | 30 days later, as a deleted project | [billing](../billing/) |
| Deleted project or closed organization | at once | 30 days | [projects](../projects/), [identity](../identity/index.md#story-close-the-organization) |

The user sees what cleanup did and what it saved: a machine cleanup put
to sleep or deleted shows under "Cleaned up" in Project settings › Machines,
with what cleanup saved this month for those who see usage, and the Running
list counts the machines cleaned up in the last day. A daily sweep stops
anything at a provider that no record owns and reports it in Staff console ›
Cleanup, with what it has cost so far, where staff delete it at the provider.

Story: [Clean up after me](../containers/index.md#story-clean-up-after-me).

### Staff console

Prototype: `#admin`, with tabs Organizations, Keys and Cleanup.

See each organization's revenue for the month against its provider cost,
lowest margin first, and what cleanup stopped. Issue and revoke deal keys;
suspend an organization. Suspending an organization stops its sessions,
containers and cloud boxes; production keeps serving and data is kept;
members can still sign in, read and pay; nothing new starts until staff reinstate
it. Open a read-only summary of an organization ("Open read-only" on its
row) to answer a question; the visit is recorded in its Activity, where its Owners and Admins
see it.

Stories: [Issue and revoke keys](../keys/index.md#story-issue-and-revoke-keys),
[Suspend an organization](../identity/index.md#story-suspend-an-organization),
[Answer a support question](../identity/index.md#story-answer-a-support-question).
What cleanup stopped belongs to
[Clean up after me](../containers/index.md#story-clean-up-after-me). Revenue
against provider cost belongs to [billing](../billing/); its story is still
to write ([Later](#later)).

## Architecture

Cloudflare for everything it can do; Railway for what it cannot.

| Need | Runs on | Why |
|---|---|---|
| Control plane API, web app, connector (MCP) | Cloudflare Workers, Static Assets | vibestack's own target |
| State per project, thread, container, wallet | SQLite Durable Objects | One writer per thing, no idle cost |
| Platform records and the usage journal | Cloudflare D1, Queues, Analytics Engine | Billing must survive any other provider's outage |
| Orchestration (checks, builds, sweeps) | Cloudflare Workflows, Queues, Cron | Durable steps with retries |
| Repositories | Cloudflare Artifacts; GitHub App for mirrors | Git without a GitHub organization we would be reselling |
| Cache, files, build artifacts, update feeds | Cloudflare R2 behind a signing gateway | $0.015 per GB-month, free egress |
| Tenant apps | Workers for Platforms, one Worker per app and environment | Isolation and per-tenant limits |
| Tenant database | SQLite Durable Objects; Postgres on Railway through Hyperdrive when asked for | Zero idle cost by default |
| Tenant cache | Cloudflare KV and Durable Objects | No Redis to run |
| Custom domains | Cloudflare for SaaS | $0.10 per hostname |
| Agent, check and build containers | boat.dev; Cloudflare Containers for small jobs | $0.036 per hour for 4 vCPU and 8 GB, per second, snapshots, a desktop |
| Mac builds and iOS Simulator | Rented Mac runners, later our own | Apple requires Apple hardware |
| Windows builds | Rented Windows runners | Installers and signing |
| Long-running tenant services, Postgres, Redis protocol | Railway | What Cloudflare cannot host |
| Sign-in | Better Auth on Workers | Organizations, passkeys, device code, OAuth server for MCP |
| Payments | Stripe Checkout and off-session charges; our own ledger | A real-time wallet with a hard stop |
| Messages | Web push, Telegram Bot API, Cloudflare Email | Push and Telegram are free; email is $0.35 per 1,000 |

```mermaid
flowchart TB
  subgraph Edge[Cloudflare]
    API[Control plane Worker] --- DO[(Durable Objects<br/>project · thread · container · wallet)]
    API --- Q[Queues + Workflows]
    API --- R2[(R2 cache and files)]
    API --- GIT[(Artifacts repositories)]
    DISP[Dispatch Worker] --> APP[Tenant Workers + SQLite]
  end
  Q --> BOAT[boat.dev containers]
  Q --> MAC[Mac and Windows runners]
  APP -. when asked .-> RW[(Railway Postgres)]
  BOAT --> R2
  BOAT --> GIT
  BRIDGE[Harness on your computer] -- MCP --> API
  BOX[Harness in your cloud box] -- MCP --> API
  API --> STRIPE[Stripe]
```

Tenancy: organization → project → environment. Every provider resource is
tagged with all three. A container holds no provider credential; it receives a
token scoped to one project that expires with its run, and reaches third
parties through an outbound proxy that adds credentials outside the box.

## Pricing

The page shows a signed-in trial ($5 of usage, 30 days, no card) and Builder
($25 per builder a month with $5 of shared credit for each paid builder).
Model calls are included. The calculator applies a 20% markup to hosting
and builds. Explain the hourly rounding for machines and browser tests beside
the markup. The estimate and full price list follow the [billing rules](../billing/prices.md).

| What | Unit | Provider | You pay | Average app |
|---|---|---|---|---|
| **Your agent** | | | | |
| Your subscription or API key | | yours | $0 | all of it |
| Slop app generation | subscription | Slop | Included | |
| **Building** | | | | |
| Machine, 4 vCPU and 8 GB | hour | $0.036 | $0.05 | 60 across the swarm, plus 40 checks of 8 minutes |
| Machine, 8 vCPU and 16 GB (when available) | hour | $0.072 | $0.09 | |
| Apple build | minute | $0.08 | $0.096 | 20 |
| Windows build | minute | $0.008 | $0.0096 | |
| Device test | minute | $0.10 | $0.12 | |
| Browser test | hour | $0.018 | $0.03 | |
| Cache | GB-month | $0.015 | $0.018 | 5 |
| Code storage | GB-month | $0.50 | $0.60 | |
| Code operations | thousand | $0.15 | $0.18 | |
| **Your live app, a month** | | | | |
| Requests | million | $0.30 | $0.36 | 1 |
| Compute | million CPU ms | $0.02 | $0.024 | 5 |
| Database requests | million | $0.15 | $0.18 | 1 |
| Database active time | thousand GB-seconds | $0.0125 | $0.015 | 2.56 |
| Database reads | million rows | $0.001 | $0.0012 | 20 |
| Database writes | million rows | $1.00 | $1.20 | 1 |
| Database storage | GB-month | $0.20 | $0.24 | 1 |
| Files | GB-month | $0.015 | $0.018 | 10 |
| File writes | million | $4.50 | $5.40 | 0.1 |
| File reads | million | $0.36 | $0.432 | 1 |
| Logs | GB ingested | $0.25 | $0.30 | 1.5 |
| Log storage | GB-month | $0.10 | $0.12 | 0.35 |
| App | month | $0.02 | $0.024 | 1 |
| Custom domain | month | $0.10 | $0.12 | 1 |
| **Servers and Postgres, once the fee is accepted** | | | | |
| CPU | vCPU-month | $20.00 | $24.00 | |
| Memory | GB-month | $10.00 | $12.00 | |
| Disk | GB-month | $0.15 | $0.18 | |
| Egress | GB | $0.05 | $0.06 | |

An empty cell is a meter the average app does not use, or uses for under a
cent. Checks use the default 4 vCPU machine. A custom domain, a service or
Postgres is charged a monthly fee quoted from these rows and accepted before
it starts.
Each request is taken as 5 ms of
compute, one database call that reads 20 rows and writes 1, a tenth of a file
write, one file read and 1.5 KB of logs: $2.82 per million at provider price,
itemized in the [research](./research/cloudflare.md#41-small-app-1m-requests-per-month).

| Scenario | Uses | Provider | You pay |
|---|---|---|---|
| First version, to build | the building rows | $4.02 | $5.26 |
| Small app, a month | the running rows | $3.28 | $3.91 |
| Busy app, a month | 50 million requests at the same use per request, an 8 GB database, 200 GB of files | $145.82 | $174.98 |

The estimate prices each meter separately, dropping fractions of a cent
after adding up its usage. The default hourly rate is $0.036 × 1.20,
rounded up from $0.0432 to $0.05. Sixty hours cost $3.00, made up of $2.16
for the provider, $0.43 of markup and $0.41 of hourly rounding. Forty
eight-minute checks in one project use 320 minutes and cost $0.26.
Whether the checks share or replace a sandbox, the project pays one cent
per 12 minutes and carries eight minutes into its next run. Apple builds
add $1.92 and cache adds $0.08. The first version therefore costs $4.02
in provider charges, $0.79 in markup and $0.45 in hourly rounding.

At 720 awake hours in a 30-day month, the default machine costs $36.00,
the larger machine $64.80 when available, and browser testing $21.60.
Sleeping machines cost nothing.

A solo builder who builds the first version and runs the small app pays
**$29.17 in the first month**. The $25 plan includes $5 of the $9.17 in
usage. Their existing agent subscription stays separate. With the plan,
the individual presets cost $25.26 to build the first version, $25.00 a
month for the small app and $194.98 a month for the busy app.

Why 20%: card fees take about 4.6% of a $25 top-up, and published markups run
from 0% (Vercel AI Gateway) through 5.5% (OpenRouter, on inference it does
not operate) to 10% (Zed). We operate the containers, the cache and the
hosting. At a 20% markup, about 12% remains after fees, before hourly rounding.

## Secrets

| Class | Examples | Where it lives |
|---|---|---|
| Platform | Cloudflare, Railway and boat.dev tokens; GitHub App key; Stripe keys; signing keys for sessions and cache manifests; push keys | Worker secrets, bound only to the Worker that uses each |
| Organization | App environment variables; App Store Connect and Play keys; upload and updater keys; custom-domain tokens | Encrypted under a key per organization; released to one run step |
| Personal | Agent subscription logins | Never in the control plane: in the harness on the user's computer, or in that user's cloud box volume |
| Never held | Apple ID and Google passwords, card numbers | With Apple, Google and Stripe |

The full inventory, with scopes, is in each [research](./research.md) track.

## Vendor terms

Read on 2026-12-02; sources: [Claude](./research/claude-and-pool.md), section
2.6, and [the other vendors](./research/agents-other-vendors.md), section 2.
Allowed ships. Grey ships only where the vendor confirms in writing.
Prohibited never ships.

| | Harness on my computer | Official binary in my cloud box, I sign in | Stored token or proxy | Silent rotation between my accounts | API key |
|---|---|---|---|---|---|
| Claude | Allowed | Allowed, under Anthropic's Commercial Terms, binary unmodified | Prohibited | Grey: ask first | Allowed |
| Codex | Allowed | Grey; apply to Sign in with ChatGPT | Prohibited | Grey, leaning prohibited | Allowed |
| Antigravity | Allowed | Grey | Prohibited | Grey; across people, prohibited as pooling | Allowed |
| Grok Build | Allowed | Grey | Prohibited | Grey | Allowed |
| Muse | Allowed | Grey | Prohibited (Meta's terms read second-hand) | Grey | Allowed |

Slop does not sell pay-as-you-go access to a vendor key. App generation
uses Surplus. Adding a personal agent account never changes that price.

Platform terms that need a written yes before launch: boat.dev (end-user
sandboxes are allowed, plain compute resale is not), Railway (its acceptable
use policy bans reselling compute), Cloudflare (self-serve terms on selling
access), the Mac and Windows runner provider, the simulator provider (Expo
Simulators), and Apple's macOS licence on leased Macs. Apple guideline 4.2.6
needs no yes: apps must be submitted by the developer who owns them, which is
why store accounts stay the user's.

## Risks and open questions

| Risk | Effect | What we do |
|---|---|---|
| boat.dev is a three-person company, EU regions only, with a daily cap on starts and fees of $0.03 to $0.07 per extra start and $1.68 a month per extra saved snapshot | Slow or refused starts; latency from the US; cost above the listed hour | Provider interface from day one; Cloudflare Containers and dedicated hosts as second sources; reuse running boxes; a volume agreement; the snapshot expiry in [Cleanup](#cleanup) |
| Cloudflare Artifacts is in beta | Repository limits or changes | GitHub mirror always available; repositories are plain Git |
| Vendor terms move, and several cells above are grey | A feature must be withdrawn | Each way of thinking is a switch per vendor; re-read terms before each release |
| A swarm on a subscription fills its limits in minutes, and vendors have acted against heavy automated use of consumer plans | Running many threads at once on a subscription stalls; the user's account is at risk | Cloud swarms default to a key; cross-vendor failover; honest countdowns |
| Android emulators need KVM, unverified on boat.dev | No Android device tests | Hosted device sessions as the fallback |
| Railway's terms and 100-project limit; Cloudflare's 100 Hyperdrive configs per account | Postgres cannot scale | Postgres is opt-in; Neon as second provider; ask both for higher limits |
| Prepaid balance may be treated as stored value | Regulatory work | The wallet rules in [Billing](#billing); adviser review before launch |
| Free trial abuse | Cost without revenue | The trial limits in [Billing](#billing) and [one trial per person](../billing/index.md#a-person-gets-one-trial-an-organization-made-by-someone-who-already-had-one-gets-no-trial-credit-and-needs-a-card-before-anything-runs) |
| No Mac or Windows runner provider is chosen: $0.08 a Mac minute is the rate of runners that work only inside GitHub Actions; providers with their own API list $0.04 to $0.114 a Mac minute, and Windows minutes run $0.008 to $0.010 | Both prices may move | Confirm a provider with its own API and its resale terms before the pricing page is printed; our own Mac minis later |
| Apple rejects a thin web wrapper (guideline 4.2); Windows blocks unsigned apps and offers a signing identity to few individuals | Store and install failures | A pre-flight checklist before every submission; the Microsoft Store, when it ships, as the path without an identity |
| Better Auth on D1 or Durable Objects, and Alchemy v2 deploying into a dispatch namespace, are unproven | Sign-in or deploys need another path | A spike on each before release 1; WorkOS AuthKit and the upload API as fallbacks |
| Every tenant shares one Cloudflare account: its limits, its API cap of 1,200 requests per 5 minutes, one suspension | An outage for everyone | Queue provisioning calls; ask Cloudflare for platform terms |
| Proof results in a shared cache could be poisoned | A false pass | Signed manifests; only trusted runs write trusted results |
| A Durable Object restores in place, not into a copy | The restore-into-a-copy-first promise | Restore a bookmark into a new object by replaying an export, or take the copy step out of the Hosting bullet; decide before release 2 |

Open: the name and address of the product; whether Builder's included usage
rolls over (assumed not); regions beyond the EU and US.

## Release order

1. **Connector**: sign-in, projects, managed repository, containers, cache,
   checks, previews, the chat and "what is running", trial, wallet and the
   usage meter. Agents on the user's computer and on API keys. Journeys 1, 2.
2. **Ship**: production hosting, domains, approvals, caps, deal keys and the
   Staff console (each organization's revenue against cost, keys, cleanup),
   PRD links, client review. Journeys 4, 8, 9, 11, 12.
3. **Everywhere**: cloud boxes where allowed, handoff to the cloud, limit
   failover, phone channels, iOS and Android builds and device sessions.
   Journeys 3, 5, 6, 7.
4. **Desktop and teams**: macOS and Windows builds, roles, Sync to GitHub,
   export, suspending an organization from the Staff console. Journeys 10, 13.

### Later

Wanted, but in no story or rule yet. Each gets its story and rules in its
spec before the release named here, and nothing ships for it until then; the
prototype may already show it.

| What | Spec it goes in | Release |
|---|---|---|
| Project snapshots deleted after 14 days unused | [containers](../containers/) | 1 |
| On a trial, a container's outbound traffic reaches only package registries, GitHub and the agent vendors' APIs; a refused request names the reason in the command's log | [containers](../containers/) | 1 |
| At a pause, a stage already running finishes within 10 minutes, and nothing new starts; its seconds are counted on the container and charged nothing ([containers](../containers/index.md#nothing-is-charged-for-a-container-while-its-project-is-stopped)) | [billing](../billing/index.md#a-charge-is-never-more-than-the-providers-price-plus-its-markup-and-is-taken-from-trial-credit-first-then-included-usage-then-the-balance), [checks](../checks/), [containers](../containers/index.md#nothing-starts-for-a-stopped-project) | 2 |
| Logs deleted after 7 days; logs, requests, errors and cost per resource on one page | [hosting](../hosting/) | 2 |
| The story for the Staff console's revenue against provider cost per organization, lowest margin first | [billing](../billing/) | 2 |
| Session recordings and unreleased builds deleted after 30 days | [builds](../builds/) | 3 |
| Invite and manage TestFlight and Play testers | [builds](../builds/) | 3 |
| Start and stop a thread from a channel | [approvals](../approvals/) | 3 |
| Export the activity record | [identity](../identity/) | 4 |
| Closing a dormant account after notice and refunding its paid balance | [billing](../billing/), [identity](../identity/) | 4 |

## Measures

- Time from first prompt to first preview: under 5 minutes.
- Container start from snapshot: under 5 seconds at the median.
- Cache hit rate on checks: above 90%.
- Share of changes that ship with every rule proved: above 95%.
- Spend left running by idle resources: under 2% of a bill.
- Gross margin after card fees: above 10%.
