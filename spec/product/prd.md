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

## Web MVP

A builder can start a project in the browser, approve the plan, review
the design, try a checked preview and publish that version to the web.
They can return to the project, change it, roll back a release, stop
spending and take their work with them. The root Studio owns this path.
The rest of this document also describes later releases.

| Required outcome | Evidence before release |
|---|---|
| Start and return | Complete a new project on staging. Retry a failed sign-in or setup with the same brief and files, without a second project or charge. |
| Build and review | Run the generator and checks. Confirm the reviewed plan, preview and approved version agree. Keep a failed draft editable. A private review link must respect revocation. |
| Publish and recover | Publish the approved web build, interrupt a rollout and recover the last working version. Verify customer data survives, including writes during the switch. |
| Pay and leave | Verify trial limits, paid checkout and renewals, receipts, cancellation, spending limits, export and deletion. Reconcile a lost response before retrying a charge. |
| Work as a team | Verify invitations, roles, revocation during an active session, Business reports and the last owner's recovery path. |

Keep existing agent handoff, Git access, domains and supported integrations
usable. Honor paid entitlements and outstanding orders even when a new
feature is deferred. Keep authorization, account cleanup, billing accuracy,
data recovery and tenant isolation in the release checks.

Keep the first release focused on these outcomes. New native store targets,
external replies and push notifications, unattended agent handoff, custom
analytics dashboards, additional showcase apps and a detailed proof viewer
can follow. Plan still needs to show what was checked and what failed.
A builder with an existing domain can connect it without buying one.
Keep domain orders and refunds accessible. Track generated app examples,
delivery replays and provider isolation as tests of those outcomes.

## Goals

| Goal | Held by |
|---|---|
| From a prompt to a deployed, checked app with no vendor console | The user names what they want (a preview, a database, an iOS build); VibeCloud chooses and operates the provider. |
| Any agent: Claude, Codex, Antigravity, Grok Build and Muse, on the user's own subscription or key, through the vendor's own harness | [Agents](#agents-and-subscriptions), [Vendor terms](#vendor-terms) |
| Every change specified and simulated, and proved where a proof exists, before it ships, as vibestack already does, with a PRD a client can read | [PRD and specs](#prd-and-specs), [Checks](#checks) |
| Parallel by default: a goal becomes a swarm, each task in its own container, and the user can see every agent and command that is running | [Goals and swarm](#goals-and-swarm), [Chat](#chat) |
| Web, installable web app, iOS, Android, macOS, Windows and Linux from one project | [App builds and stores](#app-builds-and-stores) |
| One wallet for generation, compute and hosting | Show the provider price in dollars, the credit charge and any hourly rounding. Separate purchased credits from refundable cash. |
| Nothing left running: every resource has an owner, a last use and an end | [Cleanup](#cleanup) |
| Leaving is one click | `git clone` always works, and an export deploys to the user's own Cloudflare account. |

## Not goals

- Reselling bare model API access. Slop meters generation inside the product.
  Customers can also connect their own subscriptions or keys directly.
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
| Build | Progress, test results, repairs, same-code retries and preview. Open history for revision details. | `#build` |
| Publish | Release review, web hosting, domains, sharing metadata, stores and devices | `#ship` |

Always in view: the **Meter** (this month's spend against the cap, in the
project header or organization navigation, for a role that sees usage), **N running** (what is running now, in
every project's top bar while anything runs) and the **bell** (Waiting on you).
A link to an older project or thread works even when it falls on a later
page. The directory, trash, plan sections, running work and bell include all
authorized pages. Recent activity shows the latest 50 entries.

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
`#pricing`, `#pricing/usage`, `#signin` (with the device-code confirm), `#connect`, `#start`,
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
| 9 | **A deal key** (prototype only) | In the walkthrough, apply a deal key at sign-up or in Billing → the markup changes on the next line, and the plan fee from next month | [Deal keys](#deal-keys) |
| 10 | **Leaving** | In Project settings: sync to GitHub, or export → deploy to my own Cloudflare account → delete the project | [Projects](#projects-and-repositories) |
| 11 | **Change the requirements** | Edit a PRD section → it shows its story out of date → send it to an agent → the story and rule are updated under that section → the rule is proved | [PRD and specs](#prd-and-specs), [Checks](#checks) |
| 12 | **Ship and take it back** | From a thread, deploy its checked change to production → approve → something is wrong → roll back in one step | [Hosting](#hosting) |
| 13 | **Staff** | Preview a local deal key in the prototype → see an organization whose cost outruns its revenue → suspend it | [Deal keys](#deal-keys), [Staff console](#staff-console) |

## Requirements

### Projects and repositories

Spec: [projects](../projects/). Prototype: `#projects`, `#settings`.

- A member with clone access can check a project's saved name and phase.
  The CLI confirms the organization, project and active state before it
  changes a local remote or pushes, even when retrying an interrupted setup.
  Push failures show how to retry with that project ID. Keep unrelated
  remotes and existing branch tracking. A shared project link opens its
  chat or linked thread, including when the member must sign in first.
- Retrying a lost export response reuses its original request and verified
  download for up to ten minutes. Changing the revision or scope starts
  a different export. A download always requires current project access.
- Creating a project needs a name or a prompt and nothing else. The
  repository, cache namespace, preview environment and first container are
  provisioned without a question. A project can also start from an existing
  repository, pushed from the CLI ([`vibecloud push`](#connect-your-agent))
  or imported from a public GitHub repository. Checks run on the copied revision.
  On import I can describe a change and go straight to Chat. My message
  waits for the copy. I can see any delay and the next attempt. Chat uses
  the copied source to plan the change before writing code. Without a
  message I follow the import in Build and no agent starts. A prompt
  typed on the home page before sign-up (together with any attached
  images, HTML, PDFs, Markdown, or plain text files) is kept through sign-up
  and never asked for again. Starting in the browser requires no desktop agent.
  With a saved brief, show Start in browser first. Keep Edit brief and
  Connect your agent available without clearing the model or files.
  The first thread drafts the PRD. A person can ask for changes or edit the
  section text, then approve the plan to begin building. Design changes
  carry the current requirements into the next revision. A draft never counts
  as proof. The Build view reads the results for the exact submitted revision.
  For a backend plan, Build links the number of expected API outcomes to
  Plan. Each proposed story shows the responses it expects, including
  denied actions. Approval covers those outcomes and the proposed wording.
  Once the current review has verified every expected response, Plan and
  Build show that those backend checks passed. A new draft, a changed
  requirement or a different revision needs its own result. Keep test and
  publication status out of the model's pre-check summary.
  A missing outcome identifies the affected story in Chat. While the
  submission is failed, Build links to that story in Plan and the affected
  outcome says “Needs attention”. Show its method, path and expected
  status even when the full plan lists failures across several stories.
  If the story is missing or ambiguous,
  link to the full PRD. A new submission clears the warning. While a
  review retries the same commit, Build and Plan show the expected
  outcomes until the thread and the latest branch checks agree on a
  result. The agent repairs the implementation against the approved
  criteria. The app's
  generated request lifecycle and its tested product stories are separate.
  A server build opens the compiled app on a fresh private hostname in
  Chromium. It exercises the main action and checks what another reader
  can see. When the plan says changes are shared, a second browser must
  read the result after the first browser saves it. Both sessions and
  the API checks use the same disposable data. A broken
  page or a failed backend action stops the build before publication.
  Slop creates signing keys for the app separately in each environment.
  When an outside service needs approval, Build lists the missing
  connections together. An owner can arrange access and retry that
  revision without another generation.
  For a failed merge or import, Retry checks verifies the same Git commit.
  The new attempt uses the same runner and keeps the earlier receipt.
  Retrying never approves a release.
- The homepage opens immediately with a single brief, file attachments,
  desktop agent choices directly under the brief, a five-stage walkthrough,
  a link to pricing and three read-only examples. Each handoff identifies the
  application that opens. Only the text travels to the desktop agent.
  An orange wireframe assembles an app beside the brief and fades at the
  edges. Turning on reduced motion shows the assembled app and pauses
  the walkthrough immediately. Choosing a step plays it once. Turning
  reduced motion off resumes the walkthrough when visible. Sign in becomes Open
  workspace when the session is confirmed. The homepage never waits for
  sign-in or loads organizations in the background. A visitor can type
  and attach files while the check runs. If a private brief was saved before
  the check, only its verified owner can restore it or keep the new one.
  Recovering a failed first message checks the revision of the saved brief
  before returning its text and attachments. Starting a project or opening
  the workspace loads the organizations and checks access.
  Each example identifies its source and separates the captured application
  from its build evidence. Links in a plan open the referenced story.
  When a full build has been verified, follow the count in Build to
  the tested actions and back to the related stories in Plan. Keep
  request details on this separate page.
  Visitors can follow links and change scenarios inside a captured app.
  Links to a section of another screen open that section. A preview
  opened in its own tab stays there as visitors navigate between screens.
  Visitors can return to the gallery even while an example loads.
  No visitor can mutate the original project. Builders can switch between
  agent setup and editing the brief in Slop without sending it or changing
  organizations. They can replace missing attachments before starting.
- The repository is managed and hidden. Every thread that changes code works on its own branch.
  Chat reports the outcome. Design shows the preview. Build holds check
  results and release review. The project menu opens Workspace, Project
  Settings and Version History. Workspace returns to the current organization.
  Before the first chat, Plan is dimmed. Design waits for a preview.
  Build also opens while checks run or a retry is being prepared, even
  before the first preview. Publish waits for a checked build.
  A dimmed tab explains what is missing and offers the next step.
  Plan, Design and Build can still show earlier work at half opacity.
  When the Publish tab is waiting, show the reason and a way back to
  Chat or Build. Keep a link to hosting and device sessions even when
  the status is missing, so a builder can still stop a paid session.
  A build on another platform never blocks Stop. While Stop is pending,
  switching platforms and returning keeps that session's request in flight.
  If status fails, also offer a retry. Direct links still open for managing
  domains, answering approval requests and stopping paid sessions. Each
  destination checks its release, permissions and revision before publishing.
  When the current preview is rebuilding or fails, a valid previous
  preview keeps Design usable. If a checked preview fails or expires,
  Design still lets the builder remove a mark and keep the draft. Build
  still shows the checks and a way back to Chat. Only a current, live
  preview can be merged from Build. Local merge waits for an active
  project that explicitly reports it has no GitHub mirror.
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
- Builders can export the source and all pushed Git history. The Owner's
  complete export adds a production snapshot of every database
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
- A chat picker groups threads by state. A single expandable line shows
  progress. A checkmark means complete, a rotating cycle means running,
  an x means failed and an empty circle means queued. The person can stop
  or steer active work. A thread waits only for a question it cannot answer,
  an approval it may not give itself, or a retry after its agent stopped twice.
- **What is running** is one tap from every project screen, on its **N
  running** button: each agent, the
  sub-agents it started, and each command, with where it runs, how long, and
  what it has cost. Any agent, sub-agent or command can be stopped; a check
  run cannot, since a newer push cancels it.
- The person sends a message. The coordinator chooses Plan, Design or Build.
  A proposed plan waits for approval. Design and Build produce checked previews.
  For a build goal, chat splits it into tasks, runs ready tasks in parallel and keeps
  working until every task is merged or dropped and the checks pass. A project
  has one goal open at a time: a message sent while one runs is added to it,
  or starts a new goal after the person confirms stopping the open one. `/goal`
  and `/swarm` are accepted and change nothing.
- Builders can attach images (`.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`,
  `.svg`), HTML (`.html`, `.htm`), PDF (`.pdf`), Markdown (`.md`, `.markdown`),
  and plain text (`.txt`) files to the home prompt and chat composer (up to 10
  files, 10 MiB each, 25 MiB per message). Unsupported or oversized files are
  refused without losing the draft. Unsent files stay private to that
  builder on that thread. Sending shares the chosen attachments with the
  thread and passes them to the coordinator and agent. A marked request
  whose revision has moved in Git waits for a new instruction without
  carrying the old files into the new request.
- When work finishes, Chat offers relevant links to the plan, preview and
  build. Check details stay in Build. The notification bell opens the checked
  revision and identifies when the build has changed. After checks pass, local
  work integrates into develop automatically while the project is active,
  the starter has access and the revision is current and conflict-free.
  Build names the scope before a release merge. It moves the full checked
  version into main, including changes inherited from develop. The request
  identifies that revision and fails if it has changed.
  A release merge to main and publishing remain separate operations.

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
  first, the editor keeps their draft and can copy it in one action before
  reopening the saved version. Editing a proposal returns it to Plan. A
  proposal drafted against an older revision needs a fresh review before a
  build can proceed. Approval submits the reviewed wording and starts the
  build in one operation.
- A generated plan identifies remaining work. Only linked spec stories have
  rule results. A successful build alone says nothing about an unimplemented
  requirement. Each linked story points back to its section.
- A link is **in step** when both ends were reconciled together. Editing the
  PRD marks the link **PRD ahead**, shown as "Story out of date"; a spec change
  marks it **spec ahead**, shown as "PRD out of date".
  Either is cleared by an agent or a person bringing the other side up to
  date, never by dismissing it.
- A section with no story says "No story yet", and offers "Write the story".
  Builders can write and edit the title and text of each story. A newer
  story edit takes precedence over a pending agent request.
- Removing a story removes its links; removing a section leaves its stories
  marked as having no PRD section. “Write the section” brings all of those
  stories back together while preserving their wording and showing drift.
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
- In Design, choosing a preview keeps its thread and revision together.
  Edit with Chat opens that same thread and revision. Switching threads
  clears the previous thread’s section and story. A saved review link
  that no longer identifies one checked preview offers a fresh choice.
  When there is no preview to choose, the link returns to project Chat.
  Opening the stale link never substitutes another version or shares it.
- In Design, a builder can mark a spot in the checked preview while
  editing with Chat. The mark records the viewport and a position within
  it. It stays with the private draft until the builder removes it or
  sends the message. Placing a mark leaves the text and files in place
  and creates no client link or public comment. A different revision
  requires a new mark.
- A client link opens the shared, checked version to anyone who has it.
  Copy and Reply require confirmation that the link serves that version.
  If confirmation fails, the builder can check again or stop sharing.
  The reviewer
  gives a name, no account, before their first comment, reply or verdict, and
  may add an email to be told of new versions. They can stop those emails
  on the review page or confirm a private link in any version email, even
  after sharing ends. Their comments and verdict stay. A link from an old
  subscription cannot cancel a new one.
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
- The [trial network policy](../containers/index.md#on-a-trial-a-containers-outbound-traffic-reaches-only-package-registries-github-and-the-agent-vendors-apis-and-a-refused-request-logs-its-reason)
  allows only package registries, GitHub and agent vendors' APIs.
  The command log explains each refusal.
- A warm spare means the next thread starts at once.
- Cleanup never interrupts a run.
- Project settings shows Machines when the project reports inventory, cache
  hit rate or cleanup activity. An empty inventory means no machines. Without
  a report, a saved link says activity is unavailable and lets builders open
  project chat. Running links straight to each thread so builders can stop work.
  Only roles with SeeUsage see hourly rates, cleanup savings and Ship costs.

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
  attention. The agent tries up to three repairs before asking for help.
  When a verified run clears the previous failure and reaches a later
  stage, it can fix that stage automatically. Regressions and changed
  error messages cannot restart the count. The four repairable stages
  allow at most twelve repairs per instruction.
  The agent looks up the failing module at the checked revision.
  It investigates technical failures without asking the designer to
  debug them. A compiler location leads to the affected file. Other
  files remain available when the agent needs more context. Before
  checking a new backend, it reviews duplicate routes that could hide
  a read behind a write. A form keeps drafts separate from saved data
  and shows the server's version of a successful change.
  While checks run, Chat and Build show the current activity on the
  assigned machine. Ignore a late update from an earlier attempt.
  Build explains the type of failure without exposing private logs.
  Remaining requirements stay visible through release review.
  If the journey stops early, distinguish steps it did not reach from
  steps that failed. Keep the original actions and expected results.
  When the plan calls for shared data, finish the repair by checking
  what a second visitor can see. The agent can repeat a check for text
  the first visitor entered and then waited to see. For example, a
  visitor should see the saved message after opening the guestbook.
  If the second visitor needs to sign in or navigate, write those steps.
  A locator alone does not establish that the result appeared.
  For shared lists, the agent can describe how to submit two records.
  The builder turns that into reviewable tests using the planned API
  and actual form. Check visible order, rejection without data loss,
  persistence on reload and what a second visitor can see. Keep custom
  journeys for permissions, multiple screens and other behavior.
  To exercise this from an empty project, run
  `pnpm cli app-check --case discussion --json` on an isolated builder.
  Start a workspace with a verified owner, a paid builder seat through
  the test checkout and a new project. Confirm access through the same
  membership and usage rules as a hosted build. Approve a plan with
  eleven API outcomes and start with a partial response. The plan covers
  both the followed feed and the board that displays saved posts and
  approvals. Verify delivery to a subscribed reader and a fresh read
  from the board after reloading.
  When the model repeats its screen, guide it to the backend. Cut off a response
  between writing the schema and its migration. Keep named modules
  outstanding through a read or an interruption. Look for missing
  dependencies in both the interface and the backend, including the
  browser journey. If two people can act on the last available item,
  test that only one can claim it. Recover with a smaller
  batch without committing the partial answer or asking for approval again. Chat shows
  the part in progress, from checking how data is shared through writing
  the server, connecting the interface and checking the user journey.
  If the model repeats the same browser check in a loop, ask it once
  to cover the same steps concisely. Check that a successful save
  returns the intended record and that other readers can see it. When
  a write expects a row without returning one, have the agent review
  the query and the fields that the caller can see before submission.
  Check that each database statement receives its values together.
  If a new Worker chains parameter bindings, return the batch to the
  agent once. Keep the plan, previous work and browser checks intact.
  If a batch includes an absolute path, discard every file in the
  batch and request a corrected write within the same recovery limit.
  Review every module before the first server build. A draft larger
  than one prompt continues through successive reviews. Confirm each
  batch with a short summary. Keep its source unchanged until a correction
  is needed, then review the changed module again. The same approval
  covers this work.
  If the model stalls again before changing any files, stop the attempt.
  The first full commit must fail Types on a server-only module.
  Route its diagnostic through Containers, Checks and Chat.
  Identify a missing property from the checked source. When each
  record in a fixed list already provides that property, let the agent
  review a correction to the local declaration. Keep the data, user
  interface and tests unchanged.
  A repair can replace exact excerpts of submitted files. The compiler
  can identify a small group of missing closing characters. Let the agent
  review the one correction the verifier could parse. A single
  mismatch discards the entire edit. Check that the corrected child
  retains the other files and the approved API and browser assertions.
  Without another user message, check the repaired child
  commit against the same plan, including the browser and private Worker.
  Require Chat to reach review and Hosting to issue a private preview
  of that exact commit. Open it, join, post and read the saved post.
  A visitor without the preview grant cannot open the app.
  Report both commits and identify the scripted model replies, isolated
  executor and simulated providers. Never publish to production or
  print preview links, cookies, raw logs or tokens. Check replies from a
  second account. Register another member after deleting a contributor
  and verify their private evidence stays private. When a check stops
  unexpectedly, show the stage and safe diagnostic on either attempt.
- Chat requests one action at a time. A new empty project has no files
  to inspect. The coordinator can propose a plan, start work or ask
  a blocking question. For a new plan, each story and its expected server
  responses are drafted together so the designer can review them by action.
  On a long brief, or when a single reply cannot hold the whole product,
  work through a short outline automatically. Show the current section
  while writing. Recover an interrupted section without losing the rest.
  Offer one complete PRD for review before building anything.
  Before presenting a new shared app’s plan, Chat
  looks for stories missing from the server checks. It accounts for each
  one and adds missing actions and permissions in the same proposal.
  Use a single proposal when a long description fits the usual board
  actions. Check that successful actions and their errors belong to
  the same operation before offering the plan.
  Keep public actions and permissions consistent across sections.
  An unrelated successful change cannot stand in for a missing action,
  such as withdrawing a vote.
  Only the latest proposed plan can be approved.
  Ask before staging files. Once writing starts, the coordinator can
  reread staged paths even before the first commit and finish the build.
  When a story adds an action to a recognized session service, have
  the agent write the new handlers separately, then update the screen
  and extend the checks. Preserve the working features. Verify who may
  perform the action and that the intended record alone changes.
  For edits to existing projects, remember every file the agent still
  needs to write. Keep the same branch intact until all promised work
  is present and the agent has reviewed every staged module. Continue
  automatically across packages and across reviews. For a large backend,
  keep each group focused on the linked stories. Check that every route
  is still present before accepting the whole application.
  It accepts omitted and null optional arguments
  consistently with the JSON contract it sends, rejects unexpected
  fields and never treats an invalid call as permission to change files.
  On an empty project, Slop installs its own startup and request handling.
  If an approved generation tries to replace that setup, discard the
  batch and ask the model for the application files only. Leave imported
  projects free to use their existing setup.
- Chat reads the project's actual source, including imported workspaces.
  A copied repository can keep its web app in its own package. The
  builder finds the browser entry, builds the package and tests its
  backend there. If several packages could be the app, explain the
  choice instead of checking whichever directory appeared first.
  If the app lives outside the main package, run the browser check in
  the web package when needed. If no page can be tested, explain how
  to start one and hold the preview.
  It can look up the product brief, stories, models and proofs across
  packages and follow those requirements into the code. These references
  remain read-only. Chat can edit screens, server modules and their tests
  independently in one revision. The agent builds and exercises shared behavior against an
  isolated database and private file storage before a preview is ready.
  A plan must agree with the checks on who can read the data. If a
  public list would expose replies or scores described as private,
  correct the conflict first. Keep permission to read distinct from
  permission to post.
  For a new member-based service, the agent can use the approved routes
  directly to create the handlers, session storage and sign-in support.
  For simple membership by unique display name, show how long I keep
  access, how I leave and what other people cannot change. When only
  members can write, test a visitor separately from a different member
  or someone submitting invalid data. Test sign-out by ending the session.
  When an operation can finish without a response, give the agent that
  operation to correct and recheck the group before saving it.
  If one member takes a task, submits work and earns points when the
  original author approves it, I should see all three steps in Plan.
  The score needs its own calculation. A comment, vote or list of tasks
  cannot stand in for an approval, a submission or an earned score.
  The screen shows each person only the actions they can take at this
  point. Show a short status and clearly distinguish opening a task
  from submitting work. Read the submission before the approval button
  on a phone. Keep the note visible after approval. Two attempts
  to claim one job have one winner. Count each accepted job once for
  the contributor, even on retry. Check the result in another browser.
  If I ask for lists with totals, the agent can derive forms, storage,
  totals and tests together. It checks who owns each record, the exact
  limits I gave and how the totals change after a removal. I review the
  product behavior without having to name tables or write queries.
  Keep one reviewable plan for a large product, including its later
  stories and refusal cases. Support up to 128,000 characters and 1,024
  approved backend outcomes within a one MiB project record. Opening or
  revising it must retain the full plan and leave room to inspect code.
  For larger services, split the approved work into modules. Finish every
  endpoint and its storage before advancing. Keep the work under the
  same approval and show the current step without asking the designer
  to organize implementation files.
  People should be able to return to their own session without exposing
  their data or editing server settings.
  Connect each user action to the real API. For a shared collection,
  verify that a guest can read, join and publish, that a second member
  sees the contribution and that only the author can remove it. Keep
  this work in Chat without asking the designer to choose field names,
  edit test scripts or understand session cookies.
  When someone asks to change a working app, keep the request visible to
  the agent alongside the current plan. Let it extend a single story
  while retaining its original behavior and all approved checks. Show
  the full revision for approval. Do not present an unchanged plan as a
  requested update. A change to a field's limit must reach the form,
  its server and the checks for both. Keep text editable when it is over
  the limit. Show the characters remaining or how many to remove. Keep the previous preview until a new revision passes.
  The designer can sign in to an app, follow links and refresh a deep
  link in its private preview. Preview access and the app's own account
  are separate. A client review uses its own origin and stops working
  when revoked. Build identifies a missing service or failed API check.
  When a record changes hands, keep the person who created it separate
  from the person taking the work. Describe each step, its permissions
  and its next state in Plan. Let the agent connect the steps to the
  interface and storage. Test simultaneous claims and confirm the
  result as a different visitor after a refresh. Include denied actions
  and stale changes in the checks. No designer has to draw a state diagram.
  A standard display-name story includes the ability to join, return
  and sign out. Tell people that their public contributions stay visible
  and that a name alone cannot recover an expired session. Write these
  requirements from the same selected actions the service will check.
  Leave edited requirements intact. Exercise the feed at phone width.
  If another tab changes accounts, discard unfinished member drafts and
  private file previews. Never submit an old draft, upload or sign-out
  request on behalf of a new account. Explain a refused change.
  On a board where people can volunteer, show the state, author and
  person responsible alongside the conversation. Taking and finishing
  work each need a separate check. A successful post or list cannot
  stand in for either change. Race two volunteers and verify who can
  finish the work. Keep replies and votes through those changes.
  Assignment also works on its own. Never require a vote or a reply
  to take a request. Check who can finish it against the requested
  policy even when the agent supplies the route directly.
  Explain a lost race beside the updated item, with the name of the
  person who took it. Remove the unavailable action.
  Keep the product name, a compact post field, and each entry's
  controls readable on a phone. Show the total with the vote action.
  Use distinct labels for each action on an entry. Voting never takes
  or finishes the work. Respect an explicit list of actions to omit.
  In an app with public discussion and a private file for each member,
  show both in one plan. Personal storage never substitutes for posting,
  replying or voting. Check that a private draft stays with its member
  while others use the public discussion, including after a reload.
  Before showing the plan, check separately for each requested reply,
  vote and undo. Let the agent repair missing operations automatically.
  Continue while each correction closes gaps without losing prior work.
  When people reply or vote, keep each reply with its entry. Show the
  count and the current member’s choice. Confirm that double submission
  cannot create an extra vote and that one person cannot undo another
  person’s choice. Test both in the browser and against the service.
  When people ask for live updates, show new posts, replies and counts
  in another open browser without reloading. Keep unfinished messages
  under their author’s control. Show a short notice if updates pause
  and recover automatically. Test this with two independent readers.
  Apply a later request for automatic or manual refresh to the approved
  read story and the existing app. Keep its people, data and actions.
  Preserve public access when only the reading experience changes.
  Use the units the designer asked for. A number of points does not
  imply a character limit on a title.
  On shared tasks keep public replies with the right item and separate
  from the assignee’s submission. The discussion, assignment status and
  credit for accepted work should update together when requested.
  I can ask to change how this list refreshes. Show me the revised
  read story first. Apply it without resetting the discussion, roles,
  points or other checks. Keep unrelated stories as they were.
  When a browser check cannot send an action, explain the failed step
  and route it back to Chat for repair. Preserve the current preview.
  A working browser bundle alone cannot pass
  for a working application. Example workspaces distinguish local packaging,
  tested service behavior and hosted delivery. For The Feed and slop.cash
  require a private preview on the isolated dispatcher after checking
  the imported code. Verify its frontend and protected API on the same
  revision. Show which real services still need authorization. Confirm that
  a post arrives live in The Feed before reloading the preview. For
  slop.cash, verify that a preview visitor can read the project and
  people directories but still has to sign in to open private settings.
  Link the checked actions back to their source requirements.
  For a failed test, explain what went wrong in plain language. The
  browser distinguishes logged errors from a screen with no actions.
  Expected rejections need clear feedback and recovery. The
  agent can find the failing test in the submitted revision and repair
  the code it exercises. Keep private test data out of the report.
  If a completed test missed several required API results, show the
  affected checks in Plan and include them together in the same repair.
  When a control stays disabled, trace the step to its required inputs.
  Preserve the form's validation and the original acceptance checks.
  Before submitting a new shared app, have the agent revisit a check
  that forgot the other visitor. Keep the work in Chat. The running
  browser check still has to show the saved change across sessions.
  If only one person can reserve a place, test two people competing
  for it. Confirm that the app shows the same winner to both people
  after a refresh and that later attempts cannot replace that winner.
  Explain when a save failed because the database and the application
  disagree. Guide the agent to the query and migrations, preserving
  existing records. Keep private database details out of Build.
  An ordinary checkout also opens its own private preview. Repeat
  the same approved read that worked on empty storage. Distinguish a
  successful read, a protected route and a page verified without an
  API call. A later read can depend on data created by the test.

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
- Generated APIs use `env.DB` and can declare up to eight private object stores in
  `server/resources.json` with `{"buckets":["UPLOADS"]}`. Each name
  gets independent storage in each thread and in production. Source may
  declare names only. The platform assigns all backing resources.
  When the brief calls for private uploads, let the agent name the
  operations in Plan. Expand them to checks on each relevant story
  before approval. Keep any public directory separate from private
  files. Show saved, empty, failed and signed-out states in the app.
  For a personal file, verify that a second member cannot see or replace
  it, including when they choose the same filename. Confirm that the
  correct bytes are still there after a rejected update. Check sign-out,
  removal and the actual download before offering the preview.
- Builds exercise database setup and the project's API before preview.
  After upload, a backend preview must serve this revision's page.
  Where the journey established a signed-out API read on a clean database,
  verify its status on the uploaded preview too. Keep the previous preview
  and identify which response failed when these checks disagree. Never
  replay test writes or send preview probes to production.
  The slop.cash check runs its account and identity Workers together
  with synthetic sign-in data. Verify one-time use, account changes,
  separation between browsers and sign-out. Keep live GitHub access and
  payment authorization outside this check.
  Existing PostgreSQL, mail, Worker and secret bindings need a grant for
  the project and environment. Scheduled handlers run on the live release.
  A failed migration keeps the previous release active.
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
  registration or renewal once, separately from monthly hosting. Before
  approval, show the USD price and the paid credits it reserves. The order
  uses the original payments at their own conversion rates so the cash
  collected equals the registrar's price.
- Secrets are set by name, never shown again, and reach only the environment
  they were set for. Managed static sites currently support declaring
  names for preview and production only. They cannot consume secret values.
  When a server needs provider access, Build shows the environment and
  required names together. Download the setup request to give the Slop
  operator. It contains no values and gives no permission. Keep it out
  of the source repository. A configuration check can confirm that each
  grant matches before deployment.
- Hosting keeps logs for seven days and reports requests, errors and
  cost per resource. Only members with SeeUsage see the cost. Ship › Web ›
  Health still needs [live data](#later).

Stories: [Preview every change](../hosting/index.md#story-preview-every-change),
[Ship to production safely](../hosting/index.md#story-ship-to-production-safely),
[Take it back](../hosting/index.md#story-take-it-back),
[Run a long-lived backend](../hosting/index.md#story-run-a-long-lived-backend),
[Keep secrets in their environment](../hosting/index.md#story-keep-secrets-in-their-environment),
[Use my own domain](../hosting/index.md#story-use-my-own-domain),
[Watch logs, requests, errors and cost](../hosting/index.md#story-watch-logs-requests-errors-and-cost).

### App builds and stores

Spec: [builds](../builds/). Prototype: `#ship`.

| Target | Shell | Built on | The user supplies | Delivered to |
|---|---|---|---|---|
| Web | none | Linux container | nothing | its URL |
| Installable web app | manifest and service worker | same build | nothing | the same URL |
| iOS | Capacitor | Mac runner | Apple Developer membership, App Store Connect API key, first app record, privacy answers | TestFlight, then the App Store |
| Android | Capacitor | Linux container | Play Console account, Play API access, first app record | Play testing, then Google Play |
| macOS | Tauri | Mac runner | Developer ID certificate | notarized DMG, update feed or Mac App Store |
| Windows | Tauri | Windows runner | a signing identity, or ship unsigned | MSI, update feed or Microsoft Store |
| Linux | Tauri | Linux runner | registered snap name and Snap Store credentials | AppImage, update feed, Snap candidate or stable |

- Under Ship → PWA, a builder starts a new Build thread to add or check the
  web app manifest, icons and offline fallback. The builder reviews the
  changes in Chat, merges them and publishes to the existing web address.
  Starting the thread leaves the current release and other drafts alone.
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
- The builder chooses a test or public channel and approves the exact
  signed build with a passkey. A store submission and a direct desktop
  download have separate approvals. Each shows its own status and receipt.
- A preview opens the installed app on a dedicated test device. A session
  streams frames for up to ten minutes. The builder can end it early.

Stories: [Build for every screen](../builds/index.md#story-build-for-every-screen),
[Reach the store](../builds/index.md#story-reach-the-store),
[Try it on a device I don't own](../builds/index.md#story-try-it-on-a-device-i-dont-own).

### Agents and subscriptions

Spec: [agents](../agents/). Prototype: `#agents`, `#start`, `#settings`.

The Agents page shows the builder’s generation allowance for this workspace.
The coordinator checks service availability when work starts. If the
service is unavailable before a model request, keep the prompt for an
explicit retry without placing an order or using the allowance.
If Surplus reports a service outage with a request ID, check that order
before showing a billing warning. A verified zero price means the model
was unavailable and there was no provider charge. A verified nonzero
price stays visible in Billing even when no reply arrived. If the price
cannot be verified, keep the order for reconciliation. None of these
outcomes authorizes another order automatically.
Agents and Chat distinguish an active trial, a covered seat, a seat awaiting
approval and a workspace that needs a subscription. A pause or an unavailable
check cannot promise access. Refresh coverage on return to the page and
once a minute while visible. Show the selected model, current estimate and final credit charge.
Drafts, history and personal connections stay available independently.
The Agents page lists the signed-in person's
approved OAuth clients across workspaces. A client name comes from its
registration. Show the client ID, approval date and scopes so the person
can distinguish installations. An authorization says nothing about a
computer's availability, a vendor subscription or remaining usage.

Hosted Studio uses Surplus for generation, including requests from a
connected client. Connecting an agent does not make hosted generation
free. Explain the use of workspace prompts or points before approval.
The external provider
accounts separately for work that stays in its own harness.

Personal vendor accounts, usage windows, cloud boxes and failover below are
modeled in the prototype. Studio offers those controls only when the
harness supplies the corresponding data and can carry out the change.

An agent runs in one of these ways. Which are offered depends on what each
vendor permits, recorded in [Vendor terms](#vendor-terms).

| Way | Where the harness runs | Who is billed for inference | VibeCloud markup |
|---|---|---|---|
| **Your computer** | The vendor's app or CLI on a computer the user paired | The user's subscription | 0% |
| **Your cloud box** | The vendor's unmodified binary in a container that belongs to one user, who signed in there through the vendor's own flow | The user's subscription | 0% on inference; the box is a container |
| **Your API key** | A cloud container | The user's own API key | 0% |
| **Slop app generation** | Slop through Surplus | Workspace credits | 150% on actual cost |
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

Add `https://slop.tech/mcp` as the remote HTTP MCP server in a compatible
agent. Use `https://staging.slop.tech/mcp` for staging. Alternatively the
workspace CLI writes an agent skill, an `AGENTS.md` block and local MCP
settings in the project directory.

| Agent | Workspace CLI |
|---|---|
| Claude Code | `slop connect claude` |
| Codex CLI | `slop connect codex` |
| Antigravity | `slop connect antigravity` |
| Grok Build | `slop connect grok` |
| Muse | `slop connect muse` |

Run `slop login` to authorize the workspace CLI. A dry run
shows planned files. Writing the files configures a connection. The person
still needs to authorize the client in their browser. A configured default
organization is a preference. Control checks membership for each action.

Disconnecting a client in Studio removes that person's consent and rejects
the client's old access and refresh tokens, even after another approval.
Other clients and other people retain their own grants. Local configuration,
vendor logins and Slop's metered generation stay in place.

- `vibecloud push`, run in a repository folder, pushes that repository as a
  new project named after the folder, then prints the project's address and
  its preview. The checks run on it as on any push.
- Sign-in from a terminal is a device code: a short code, a link, and a
  confirmation page showing the registered client. A device code expires
  after 15 minutes. Signing in authorizes the CLI. Pairing and applying
  edits each require their own confirmation in Studio.
- From the agent the user can create a project, edit the PRD, start and stop
  threads, read checks, open a preview, ask for production and read usage;
  approvals, payments, keys, member changes and settings open the browser.
- The prototype runs heavy commands in the project's container. Hosted
  agents cannot request installs, checks, builds or dev servers directly.

Stories: [Connect the agent I already use](../handoff/index.md#story-connect-the-agent-i-already-use).

### Start local, continue in the cloud

Spec: [handoff](../handoff/). Prototype: `#chat`.

- In an active thread, a builder chooses Connect computer beside attachments, runs the
  thread's `slop pair` command, then enters the terminal code in Studio.
  The code lasts 15 minutes. The same person can forget the computer in
  Studio or run `slop unpair` on that installation. Hosted pairing grants
  no access to local files.
- From a project clone, `slop handoff --target local` opens a separate
  checkout of the checked thread. Edit tracked app views there, preview
  the changes with `slop handoff --note "What changed"`, then confirm
  the exact files in the terminal. The owner reviews the files in Connect
  computer before applying them to the same checked Build. Checks can
  use infrastructure credit. A new offer replaces the previous one.
  Automatic driver changes and remote commands remain prototype journeys.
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

- Hosted Studio shows personal requests in Waiting on you. Account
  settings open that inbox for the selected workspace. Deleted projects
  leave the inbox and active work lists even when a thread update arrives
  late. A deleted project rejects new work, including a prompt from an
  older tab. The workspace keeps its activity history. The local model
  also covers push, a Telegram bot and email replies. Hosted pairing,
  outbound notices and external replies stay unavailable until the
  recipient proves control of the destination and the service can
  associate it with that member across restarts.
- In the local walkthrough, a user can read status and answer a question
  from a paired channel. Status lists what is running and what waits on
  the person, with the same filters as Waiting on you. Only members with
  SeeUsage see costs. A status request changes nothing and gets a reply
  only on the channel that asked. A builder can also [start or stop a thread](../approvals/index.md#a-builder-can-start-or-stop-a-thread-from-a-paired-channel).
  [Hosted channel commands](#later) still require verified pairing.
- Production deploys, database restores and store submissions always need
  approval: production deploys and database restores from an Owner or Admin,
  a store submission from the user every time. The user's setting covers the
  rest: by default desktop releases, deletions, secret changes and any spend
  above $5. These, what is on the default list and any spend above $5 are
  approved only on an approval page with a passkey, never by a text reply.
  The user may also add "Everything else an agent does" (running a command,
  starting a sub-agent, handing a thread in for review): each such step then
  waits for an approval sent to the Owners and Admins, which a reply can give
  unless it spends more than the limit. The current hosted service stores
  these preferences per member. Automatic enforcement for agent work and
  quoted spending remains incomplete. Billing caps apply independently.
- A request goes to every person who may settle it, and the first answer
  settles it for all of them; the others see who settled it. A question from
  an agent goes to the person who started its thread, including the
  builder who sent a brief or a design review. Retrying the send or
  changing the mode preserves that recipient. The bell and Waiting on
  you show a person only what they may answer. In a deployed workspace,
  visible lists refresh after local changes, when the page resumes and once
  a minute while active. Open conversations and approvals stream updates.
- A workspace approval link identifies one organization and request. It
  shows the stored change, requester type and amount. The first eligible
  member to answer settles the request. A risky approval verifies the same
  change and amount with a passkey. A decision records consent only. Running
  a deployment or raising a cap requires its own action and authorization.
  Personal actions stay in their original screen for passkey confirmation.
- A request made in Publish opens the checked main release in that
  project's Publish screen. Only the workspace's Owners and Admins see
  this entry. Hosting keeps the decision tied to the original request,
  including when a builder requests the same version again. An inbox
  link cannot grant approval or start a deployment by itself.
- An approval is for one action. It expires after 24 hours, and once given or
  declined it cannot be used again.
- During quiet hours only what the user marked urgent is sent; the rest
  arrives together when they end.

Stories: [Answer from anywhere](../approvals/index.md#story-answer-from-anywhere),
[Step up for anything risky](../approvals/index.md#story-step-up-for-anything-risky).

### Identity and teams

Spec: [identity](../identity/). Prototype: `#signin`, `#team`, `#prefs`.

- On first sign-in, one skippable screen introduces the workspace and each
  project stage. Expand the details to learn how to connect a computer or
  find an earlier version. Finishing
  or dismissing the tour applies to that account across devices. If saving
  fails, the workspace stays usable and offers a retry.
- Keep the chosen workspace, setup step and agent when switching between
  registration and sign-in. Identify when creating the workspace will
  also start the first project. Keep drafts isolated by account and
  preserve them when the same person visits Billing and returns.
- Bind device sign-out to the signed-in person and session. Refresh the
  session list to confirm the result before reporting success.
- Sign in with a passkey, GitHub, Google or an emailed link. The
  first sign-in by GitHub, Google or an emailed link makes the
  account. Each provider sign-in confirms the same verified address, which
  may be private on GitHub. A passkey signs in only to an account that holds one. Signing up by GitHub,
  Google or email adds no passkey. A person with a verified address adds
  one when a step asks for it, and the step goes on. An emailed link works once and
  expires after 15 minutes. Requesting a replacement invalidates the
  earlier link. A deleted account is never signed in to again: a
  sign-in by GitHub, Google or an emailed link whose identity belonged
  to a deleted account makes a new, empty account, and nothing of the deleted
  one carries over to it.
- Each device holds its own sign-in. Your account lists them, and signs out
  one device or every other device.
- An agent or a computer signs in by a device code the person confirms in
  the browser. A code expires after 15 minutes. If the code is missing
  or rejected, let the person enter a fresh code in place. Keep only a
  return address on this site and review the new request before approval
  ([Connect your agent](#connect-your-agent)).
- Everything belongs to an organization: projects, secrets, the wallet. A
  person can belong to several.
- First setup suggests an editable workspace name based on the creator.
  Confirming it can start the first project in the same action. People with
  no workspace can also open Your account and return without losing their
  project brief or creating an organization. A later organization starts
  with "{first name}'s organization" in the New organization dialog.
  An Owner renames it from Team.
- Signing in for a plan shows the selected terms. Keep any separate
  project draft and files for the builder's return to Projects.

| Role | May | Opens |
|---|---|---|
| Owner | Everything, including closing the organization | Projects, Agents, Billing, Team |
| Admin | Everything a Developer may, plus members, secrets, domains, production approvals, deleting a project; sees usage and invoices | Projects, Agents, Billing, Team |
| Developer | Build, preview, ask for production | Projects, Agents, Team |
| Billing | Billing: usage, invoices, top-ups, cards, caps, recorded deal keys; clone the repository | Projects, Billing |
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
  which sends a request to every Owner and Billing member. The composer, Stop, Sleep and
  Wake, Send to an agent and the project settings (the parallel limit,
  the name) need Build, so a Billing member reads threads without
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
  (Activity). The view and support history cover the last 12 calendar
  months in UTC. Team shows the newest 50 events. Export includes all
  retained events matching the current filter, including older pages.
  The web app checks the organization, viewer, event count and server
  cutoff. If a page fails, the record exceeds 100,000 entries or the
  download preparation takes over a minute, it offers a retry and
  withholds the partial file. A store submission and its final decision appear
  separately, including when Slop learns of both at once.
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

- **Points** are shared by the whole workspace. One point covers 30 hundredths
  of an internal service credit. Round at settlement, keeping fractional usage
  across calls. Stripe collects dollars. Keep purchased balances, trial grants
  and legacy plans at their original rates. Spend trial first, then the points
  expiring soonest, then any remaining legacy wallet points. Domain
  deposits are separate. A refund only returns unused cash principal.
  Promotional, subscription and point-pack grants have no cash value.
- **Surplus** offers Normal (GPT-6.2 Sol) and High (GPT-6.3 Astra). Read
  offers per model from [the market](https://api.surplusintelligence.ai/api/markets).
  Use a trusted-only Surplus buyer key. Quote healthy, available, trusted
  offers at least 50% off. Request an 80% minimum discount when available,
  otherwise the best eligible whole percentage. Never switch tiers silently.
  Estimates follow offers. Settle 2.5 credits per dollar of actual
  `usage.buyer_cost_micro` including the 150% markup. A $0.004 receipt
  consumes 0.01 credit. Carry smaller fractions across calls for the same
  project. Show the model, token counts and charge, including paid partial
  attempts. Personal keys and subscriptions remain provider billed.
- **Infrastructure** costs 1.8 credits per provider dollar. For legacy deposits with a
  50% purchase bonus this recovers $1.20 per $1 of cost before hourly rounding. Round the
  hourly Boat and browser quotes up once, then bill by awake time. Account
  for standalone, pooled, source, chat, agent and internal CI sandboxes.
  Provider-confirmed seconds include failed jobs. Replays and older readings
  add nothing. GitHub Actions spends zero Slop credits on all platforms.
  Slop services used outside those runs retain their own charges.
- **Pro and Business** are offered publicly for $25 and $100 a month.
  In Billing, the 100-point tier costs $25 on Pro and $50 on Business.
  All authorized builders share the plan. Inviting, promoting or removing a
  member never changes the price. Additional tiers offer 200, 400, 800, 1200,
  2000, 3000, 4000, 5000, 7500 or 10000 monthly points. Show the actual
  charge for the selected tier. Annual checkout charges ten monthly payments
  up front and unlocks the allowance monthly on the UTC billing anniversary,
  using the last day of shorter months. Monthly grants last two billing
  cycles. Annual grants expire one month after the paid year. A paid workspace
  can add packs of 50 points for $15 on Pro or $30 on Business, valid for
  twelve months. Ending the subscription freezes unexpired subscription
  and pack points. Paying again restores the unexpired remainder. Legacy
  wallet points keep their original use and do not expire.
  An immediate upgrade costs the full difference for the current monthly
  allowance. Annual billing includes the current and all later monthly
  allowances in the term, each worth one twelfth of the annual price.
  Stripe rounds its credit and debit to cents separately. The payer must
  approve the exact charge before payment. Approval authorizes the upgrade
  charge. Release only the difference in points after payment. A quote cannot
  cross the next allowance boundary. For a new subscription, approval creates
  a Stripe Checkout session with its own deadline. Hide an expired
  link and wait for Stripe to confirm the outcome before offering another
  quote. Apply downgrades and cadence changes at renewal. Stopping renewal
  and undoing a scheduled change preserve the paid term. Legacy per-builder
  contracts keep their original $25 per builder and prorated additions
  until canceled.
- **Business billing reports** let Owners, Admins and Billing members review
  monthly metered spending by project and service and export that report and
  the month's subscription invoices. Keep ordinary invoice access on every
  plan. Use actual debits across the full UTC month and show when the
  report was generated.
  Production uses live card Checkout on slop.tech. Staging uses Stripe's
  sandbox. Checkout, invoices, payment records and their reversals must all
  match that environment. A test payment can never grant production access.
  Only successful refunds count toward a full reversal of a plan payment.
  Pending, failed or canceled refunds leave seats and credit intact. A partial
  refund flags the invoice for review. A dispute holds access and unused credit
  for the matched payment only. Slop records the amount Stripe reports even
  when it exceeds that payment. A win releases the hold and a loss makes the
  reversal final.
  The workspace can close once any outstanding checkout is
  resolved and its subscription has ended. Closing invalidates quotes.
  A replacement quote requires fresh approval. An earlier passkey request
  cannot authorize the replacement.
- **Wallet** separates points for service usage from refundable dollars
  available for registration. A new deposit starts at $10 and can only fund
  domains. It never adds points, starts a subscription or restores paused
  services. Show the refundable amount from the original Stripe payments,
  including unused legacy principal. A pending order reserves its full
  price against the spending caps and blocks refunds until resolved.
  The plan fee is charged to the card, which an Owner or a Billing member
  changes through Stripe after passkey approval. Only an Owner or a Billing
  member tops up, replaces the card, asks for a refund, sets
  caps and reviews any recorded deal key. The top-up amount stays fixed from the
  first request through passkey confirmation. If approval expires, the
  payer can edit the amount and start a fresh approval. A prepaid cash
  balance cannot be transferred and does not expire. Its unused
  principal is refunded when an Owner or a Billing member asks, or
  with the final invoice when an organization is purged.
  Trial and key credit has no cash value and ends on a stated date.
- **A failed plan charge** pauses builds and previews as at the cap until the
  plan is paid, and alerts the Owners and Billing members on their channels;
  production follows the wallet rules.
- **Free** includes 10 prompts and two hours of build time on machines.
  Retries for the same instruction do not consume another prompt. Replayed
  machine receipts do not consume more time. Billing shows what remains.
  At free sign-up, describe $5 of extra usage for up to 30 days with no card
  required. The trial ends when that allowance runs out or after 30 days.
  Grant 16.67 points (5 internal credits) once per person when their email
  is verified and their first organization is created. Later organizations
  start with no trial credit and need a card before anything runs.
  Trial containers reach only package
  registries, GitHub and the agent vendors.
- **Monthly fees** that run whether or not anyone uses the app (a custom
  domain, a long-running service, a Postgres database) are quoted apart and
  accepted before they start, then charged the quoted amount and its markup
  when accepted and again on the first day of each month, while production
  is up. Use does not change a fee; a new price
  is quoted and accepted again.
- **Caps**: per organization and per project, monthly, each starting at 50 credits.
  Alerts at 50%, 80% and 100%. At the cap, or when the wallet is empty, new paid
  builds and previews pause, and each waiting thread shows one
  action, add points or raise the cap. A ready thread can still be merged by
  hand, since merging spends nothing; Merge when checks pass and Merge all
  ready wait until builds resume. A running check stage on a Slop runner
  has [up to 10 minutes](../checks/index.md#at-a-pause-a-stage-already-running-finishes-within-10-minutes-and-nothing-new-starts)
  to finish. No new stage starts. The [container](../containers/index.md#a-stage-still-running-when-its-project-pauses-finishes-within-10-minutes-or-is-ended-charged-nothing)
  counts those seconds without charging for them. Without a stage report,
  Checks cancels the run immediately and records zero extra seconds.
  Production stays up until the wallet is empty
  and for 72 hours after, with a warning each day. While
  production is stopping or stopped, every screen of the organization says
  so, with a link to Billing.
- **Stopped production** keeps its data, domains and secrets for 30 days and
  charges no monthly fees. Restoring usable points brings it back. After that it is treated as
  a deleted project.
- Machine seconds accrue by project and rate across sandboxes. Other costs
  accrue in thousandths of a cent per reading. A GB-month row accrues
  once an hour at the gigabytes held × 1/720 of the GB-month price. Each
  project's Cache meter sums private bytes across keys once per UTC hour.
  Shared and unattributed entries never debit a project. Cache charges
  carry fractions forward before rounding and appear as a single line per
  project and UTC settlement day, with GB-hours and the reading count.
  Other daily lines close in whole cents. The running month total retains
  fractions.
- A charge is never larger than the usage it is for, and every line traces to
  a meter reading.
- The page is called Billing; a past month's invoice is that month's receipt.

Stories: [Know what everything costs](../billing/index.md#story-know-what-everything-costs),
[Never be surprised by a bill](../billing/index.md#story-never-be-surprised-by-a-bill),
[Try before paying](../billing/index.md#story-try-before-paying).

### Deal keys

Spec: [keys](../keys/). Prototype: `#usage`, `#signin`, `#admin`.

Staff issue subscription invite codes in Discounts for 1–100% off. Codes with
a month limit apply to monthly plans. Lifetime codes also work on annual
plans. Redeeming a code leaves the monthly allocation intact. An Owner or
Billing member enters a code before the first quote. The quote shows the
reduced charge, the duration, the regular price and the full included credit.
Approval binds those terms. Stripe must confirm the code again at checkout.
Revocation blocks new redemptions and preserves existing subscriptions.
The wallet grants credit only after verifying the invoice, even at 100% off.

The local deals below remain a separate design preview. Managed tools cannot
issue or apply them. Billing shows any existing local record to Owners and
Billing members with a warning to confirm the price before payment.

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

The worker registers only the minute usage check and hourly public cache
sweep. Project and organization clocks handle expiry and grace periods.
Targeted cleanup jobs can still be dispatched explicitly. Provider-wide
orphan detection needs a working inventory and reconciliation before the
daily sweep below can be counted as delivered. Staff cleanup reports an
unavailable inventory when it cannot verify the provider list. An empty
hosted list cannot justify a deletion or establish that nothing is running.
For a known machine, keep its final usage reading and retry cleanup until
the provider confirms the machine is gone.

| Thing | Sleeps | Deleted | Rule |
|---|---|---|---|
| Container | 10 idle minutes | 7 days asleep | [containers](../containers/) |
| Project snapshot | never | 14 days unused | [Snapshot expiry](../containers/index.md#a-project-snapshot-goes-away-after-14-days-unused-and-never-sooner) |
| Device or browser session | never | 10 idle minutes, or when its run ends | [builds](../builds/) |
| Session recording | never | Playback expires 30 days after the session ends | [Recording retention](../builds/index.md#session-recordings-and-unreleased-builds-are-deleted-after-30-days-and-released-builds-stay-kept), [provider deletion still pending](#later) |
| Unreleased test build | never | 30 days, except while under store review | [Build retention](../builds/index.md#session-recordings-and-unreleased-builds-are-deleted-after-30-days-and-released-builds-stay-kept) |
| Preview | never | 7 days after its last deploy | [hosting](../hosting/) |
| Hosting logs | never | 7 days | [Log retention](../hosting/index.md#story-watch-logs-requests-errors-and-cost) |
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

Prototype: `#admin`. Organizations, Discounts and Logs are the hosted views.
Cleanup and local deal keys remain design previews.

See each organization's revenue for the month against its provider cost,
lowest margin first. Issue and revoke subscription invite codes. Confirm the
organization before suspending or reinstating it. Suspension stops its sessions,
containers and cloud boxes; production keeps serving and data is kept;
members can still sign in, read and pay; nothing new starts until staff reinstate
it. Open a read-only summary of an organization ("Open read-only" on its
row) to answer a question; the visit is recorded in its Activity, where its Owners and Admins
see it.

The directory shows verified membership counts and
current suspension status. It says “Status unavailable” when the state is
unknown. Owners and Admins see one entry in Team › Activity for each
suspension and reinstatement, including in the exported record. The
entry identifies Slop staff without disclosing an individual staff login.
The support view shows the workspace plan separately from suspension.
It does not establish whether any particular builder has access. The
monthly total separates plan fees from usage paid out of the wallet.
The view lists current projects in pages of 200, most recently updated first.
View as customer shows the workspace project cards and remaining Free
allowance without signing in as the customer. The usage view shows active
machine leases, recorded prompt and model call counts, tokens, machine
time and credit spend by project. When there are no readings,
say so. Show the five most recent prior events first. Page through older
retained activity from the same cutoff, with safe descriptions and times.
Never disclose personal credentials, prompt contents or deployment details
in these logs. A support visit never authorizes changes as the customer.
Logs brings together retained activity from all workspaces and staff
actions. Filter by workspace, project, date range or category. Page back
from the last item so that new events do not shift older entries.

Stories: [Issue and revoke keys](../keys/index.md#story-issue-and-revoke-keys),
[Suspend an organization](../identity/index.md#story-suspend-an-organization),
[Answer a support question](../identity/index.md#story-answer-a-support-question),
[Watch each organization's margin](../billing/index.md#story-watch-each-organizations-margin).
What cleanup stopped belongs to
[Clean up after me](../containers/index.md#story-clean-up-after-me).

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

The homepage links to Pricing without showing a plan comparison. On
`/pricing`, show three cards with a short description of who each plan
suits. The free trial costs $0 with no card required. Monthly prices
per workspace are $25 for Pro and $100 for Business. Switching to annual
billing shows the full yearly payments of $250 and $1,000. Link to
`/pricing/usage` for the calculator and rate table. Let people select a
plan by its monthly or annual price and see how much of its allowance a
workload would use. For cache, apply markup before rounding the monthly
charge down to the completed cents. The remainder carries forward.
Neither public page shows points, credits or a subscription explainer.
Free sign-up shows the trial allowance in dollars and explains when it
ends. Paid sign-up shows the chosen plan, price and billing interval
without a competing offer.

The public cards select the existing 100-point Pro and 200-point Business
tiers. Other tiers and their prices remain available in Billing. Carry
the selected tier and cadence through sign-in into Billing for the
selected workspace. Offer only active, unsuspended workspaces where the
person is an Owner or Billing member. Open a single eligible workspace,
let the person choose among several, or offer to create one when none
qualify. Checking a price never starts a subscription. Only an Owner or
Billing member may approve a quote. In Billing, show Admins the current
subscription, payment status, scheduled changes and who can manage the plan.
Omit plan selectors and draft prices in this read-only view, even when a
link carries a different offer. Show variable model estimates separately
from the infrastructure calculator. All charges follow [billing](../billing/prices.md).

| What | Unit | Provider USD | Internal credits (divide by 0.30 for points) | Average app |
|---|---|---|---|---|
| **Your agent** | | | | |
| Your subscription or API key | | yours | 0 | all of it |
| Slop app generation | provider dollar | $1 | 2.5 | |
| GitHub Actions | run | GitHub account | 0 | |
| **Building** | | | | |
| Machine, 4 vCPU and 8 GB | hour | $0.036 | 0.07 | 60 across the swarm, plus 40 checks of 8 minutes |
| Machine, 8 vCPU and 16 GB (when available) | hour | $0.072 | 0.13 | |
| Apple build | minute | $0.08 | 0.144 | |
| Windows build | minute | $0.008 | 0.0144 | |
| Device test | minute | $0.10 | 0.18 | |
| Browser test | hour | $0.018 | 0.04 | |
| Cache | GB-month | $0.015 | 0.027 | 5 |
| Code storage | GB-month | $0.50 | 0.9 | |
| Code operations | thousand | $0.15 | 0.27 | |
| **Your live app, a month** | | | | |
| Requests | million | $0.30 | 0.54 | 1 |
| Compute | million CPU ms | $0.02 | 0.036 | 5 |
| Database requests | million | $0.15 | 0.27 | 1 |
| Database active time | thousand GB-seconds | $0.0125 | 0.0225 | 2.56 |
| Database reads | million rows | $0.001 | 0.0018 | 20 |
| Database writes | million rows | $1.00 | 1.8 | 1 |
| Database storage | GB-month | $0.20 | 0.36 | 1 |
| Files | GB-month | $0.015 | 0.027 | 10 |
| File writes | million | $4.50 | 8.1 | 0.1 |
| File reads | million | $0.36 | 0.648 | 1 |
| Logs | GB ingested | $0.25 | 0.45 | 1.5 |
| Log storage | GB-month | $0.10 | 0.18 | 0.35 |
| App | month | $0.02 | 0.036 | 1 |
| Custom domain | month | $0.10 | 0.18 | 1 |
| **Servers and Postgres, once the fee is accepted** | | | | |
| CPU | vCPU-month | $20.00 | 36 | |
| Memory | GB-month | $10.00 | 18 | |
| Disk | GB-month | $0.15 | 0.27 | |
| Egress | GB | $0.05 | 0.09 | |

An empty cell is a meter the average app does not use, or uses for under a
cent. Checks use the default 4 vCPU machine. A custom domain, a service or
Postgres is charged a monthly fee quoted from these rows and accepted before
it starts.
Each request is taken as 5 ms of
compute, one database call that reads 20 rows and writes 1, a tenth of a file
write, one file read and 1.5 KB of logs: $2.82 per million at provider price,
itemized in the [research](./research/cloudflare.md#41-small-app-1m-requests-per-month).

The first version preset estimates a web app. Native builds add time
only when selected. Label the Apple and Windows runner rates as estimates.
The calculator prices each preset from its meter quantities. At $0.036 per
hour, a default machine costs 0.0648 credits before hourly rounding and
0.07 credits after rounding. Sixty hours cost 4.20 credits. Forty eight-minute
checks on that machine use 320 minutes and add 0.37 credits plus a fraction
carried into the next reading. The same checks on GitHub Actions use zero
Slop credits. At 720 awake hours a month, default, large and browser
machines use 50.40, 93.60 and 28.80 credits respectively. Sleeping machines
consume no runtime credits.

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

Slop runs at slop.tech. Unused Builder credit expires at the end of the
paid term. Regions beyond the EU and US are still under consideration.

## Release order

1. **Web MVP.** Complete the [browser journey](#web-mvp) and verify
   its recovery paths. Include existing paid features, client review,
   [activity exports](../identity/), access management, operations and
   support. Verify hosted discount invitations, redemption, revocation
   and the price on each affected invoice. Use journeys 2, 4, 8, 11 and 12
   and the web parts of 1, 10 and 13. Journey 9 covers the separate local
   deal key preview.
2. **After MVP.** Expand unattended work, cloud handoff and failover,
   outbound push notifications, external replies, advanced logs and
   self-service database replacement once each can recover from interruption.
   Keep in-app approvals and data recovery available throughout.
   Journeys 3, 5 and 7 where applicable.
3. **Additional platforms.** Verify each installable app, native store,
   tester invitation, device session and desktop updater on its target
   before promoting it. Include journey 6 and the remaining platform
   cases. Existing sessions still need Stop and accurate metering.

The design-first workspace has separate release criteria. Its features
do not count toward the root browser MVP. Preserve its own checks and
data until a separate migration decision.

### Later

The remaining work keeps its original release numbers. A safeguard for a
live feature applies as soon as the feature is available. A prototype
alone does not establish that the corresponding service is ready.

| What remains | Spec | Release |
|---|---|---|
| When billing pauses a hosted build, pass the running stage's elapsed seconds and completion or timeout to Checks so it can apply the 10-minute grace period. | [Stage grace period](../checks/index.md#at-a-pause-a-stage-already-running-finishes-within-10-minutes-and-nothing-new-starts) | 2 |
| Connect Ship › Web › Health to live hosting logs, requests, errors and per-resource cost. The page is tested with sample data. | [Hosting](../hosting/index.md#story-watch-logs-requests-errors-and-cost) | 2 |
| Delete session recordings at the device provider after 30 days. Playback links already expire. | [Recording retention](../builds/index.md#session-recordings-and-unreleased-builds-are-deleted-after-30-days-and-released-builds-stay-kept) | 3 |
| Connect Ship's tester list to TestFlight and Play so builders can invite testers, cancel invitations, see acceptances and remove testers. | [Manage store testers](../builds/index.md#story-manage-store-testers) | 3 |
| Let builders start and stop threads from hosted channels. Verify control of each destination and keep its link to the member across restarts. | [Channel commands](../approvals/index.md#a-builder-can-start-or-stop-a-thread-from-a-paired-channel) | 3 |
| Before closing a dormant workspace automatically and refunding its paid balance, verify 365 days of workspace-wide inactivity, delivery of notice to an owner and 30 more inactive days. | [Dormancy](../identity/index.md#a-dormant-organization-is-closed-only-after-365-days-of-inactivity-and-30-days-of-prior-notice-then-purged-with-its-paid-balance-refunded), [Refund](../billing/index.md#closing-a-dormant-account-happens-only-after-prior-notice-and-refunds-the-full-paid-balance) | 4 |
| Extend private Sync to GitHub so an Owner or Admin can make the repository public and list it on [Slop Cash](https://slop.cash/go/slop-tech). While still private, check the whole history for secrets, add a missing license and require the person to type the repository name to confirm publication. Enable private vulnerability reporting, keep sync working and open the listing form with the repository filled in. Nothing becomes public by default. Promise no contributors or money. Depends on project setup (#166) and production sync. | [Projects](../projects/) | 4 |
| One sign-in across Slop Tech, Slop Cash and Sloperator. Not designed yet | [identity](../identity/) | Not set |

### Recovery, export and native releases

The default slop.tech Studio uses the Slop.cash-inspired **Chat → Plan →
Design → Build → Publish** flow. The root workspace owns that experience
and is the only application the repository deploys to slop.tech.
The [design-first workspace](../../design-first/spec/product/prd.md)
keeps the complete Design, Stories and App experience and its own data model.
Each workspace reads its own lockfile, checks its own specification and
uses a separate Alchemy stack. From the repository root, run
`pnpm --dir design-first install --frozen-lockfile` once, then
`pnpm --dir design-first check` or `pnpm --dir design-first dev`.

The same project can have a newer design, a tested preview and older
releases. Show which version each action affects, who made the change and
when. Every build, export and release names its source. Keep the data
snapshot time separate.

These controls extend Studio journeys 6, 10 and 12 and
[design-first journeys 5, 10, 11 and 14](../../design-first/spec/product/prd.md#journeys).
First verify recovery and export on a real project. Then test a signed
build on each platform before offering its public release action.

#### Project controls

| Intent | Studio (default) | Design-first workspace |
|---|---|---|
| Fix work in progress | **Chat → Undo** on the latest request, **Project menu → Version History** for a whole revision | **Undo** and **Redo** in the top bar for Design and Stories together. **Project menu → Version history** to inspect and restore older work. |
| Recover the live website | **Publish → Web** lists every version previously live | **App → Published versions** switches to a retained release. The previous release also has a shortcut. |
| Take the project elsewhere | **Project settings → Code** for clone and sync. **History** for export. | **Project menu → Download a copy** for design and stories. **App → Download app code** in Advanced mode for a built app. |
| Reach a store | **Publish** alongside Web | Offer **App → Publish to stores** after the first working preview. Keep **Publish** as the one-press web action. |

Keep Git and signing details out of the ordinary workspace. Show the owner
any cost and required account setup first. Reserve full exports with
customer data and store submissions for the project owner.
Editors keep design downloads and web publishing.

#### How do I undo a design or story edit in the design-first workspace?

Keep the shared history. Each successful change, even one that edits
several screens and stories, makes one version. **Undo** (⌘/Ctrl+Z) and
**Redo** (add Shift) are free, even with no calls left. Name the editor
whose change will be undone. Apply Undo, Redo or Restore only if both
the displayed version and the intended target still match at write time.
Someone can edit and undo back to the same screen while changing what
Redo would bring back. On a mismatch refresh history and ask again.
A new edit clears Redo but keeps the old versions.
**Restore this version** adds a version that Undo can reverse.

If Undo returns to the design already built, there is nothing to rebuild.
Otherwise **Update app** creates a new preview. Neither restoring the design
nor going back on the web changes installed apps or customer records.

#### Which change do I want back in Studio?

Save each completed edit or agent change as a checkpoint on its thread.
In [Chat](../chat/), group the commits from one change into one action.
Keep project files, design, requirements and specs together. For example,
if a coupon field broke checkout and someone fixed time zones afterwards,
**Undo** on the coupon field in Version History keeps the time zone fix.

| Action | Effect |
|---|---|
| **Undo** beside the last completed request | Confirm in Chat. Start a new chat that reverses just that change and runs checks. Keep the original conversation. |
| **Version History → Compare → Restore as a new change** | Show everything that would change, including later work. Start a review thread with the selected version's files. Keep the intervening history. |
| **Publish → Web → Roll back** | Switch traffic to the exact previously live release. Keep serving the current version if the requested artifact is missing. Show success only after the host confirms the selected release. |
| **Restore database** | Static deployments have no managed database. Block restoring or swapping copies without a provider that can verify a snapshot. |

[Projects](../projects/) applies source changes only for builders. For
merged work, start from current main in a new thread. If the branch moved
since comparison or the inverse conflicts, show the new diff or conflict
before writing. Run checks and refresh the preview through the ordinary
review path, including a pull request when mirrored. Reconcile requirements
against the revision that thread read. Keep [client verdicts](../review/)
with the version reviewed. A source change never publishes or rewinds
conversations, payments, data or credentials.

Retain each live release's code and assets independently of the build
cache. Verify rollback after cache eviction and verify that a missing
release leaves the current one live.

#### What can I take with me?

In Studio, a builder uses **Project settings → Code** to clone or
mirror a repository to GitHub. Both Code and Delete link to **History**
for export. Opening History does not prepare or charge for an export.
Select a revision there or use the default.
The default is the verified live revision, falling back to main when the
project has never shipped. **Export source** contains a Git bundle of all
pushed branches and tags, a source checkout and a manifest of sizes and
SHA-256 checksums. The Owner can choose **Export complete project** for
deployment files, an environment variable template with names only and
any managed production data. If the live revision, a required snapshot or
a service definition cannot be verified, only the source archive remains
available. Static sites report unprovisioned storage. The export machine
stops once it hands off the verified bytes. Keep one private copy per
request for ten minutes. Repeat downloads require the original member's
authorized session and incur no additional machine time. The minute
sweep deletes expired copies and retries failed deletions.
Secrets already committed by a project author remain part of Git history.

For hosted Studio, the deployment workflow reads `SLOP_CONTROL_CONFIG`
from the selected environment. It is a JSON object whose values are strings.
Encode each map (`SNAPSHOT_BINDINGS` and multi-host
`RUNNERS_URL`) as JSON text inside the matching string. Keep the existing
authentication and service entries when adding these settings.

For self-service GitHub source connections, configure Control with
`GITHUB_APP_ID`, a PKCS#8 `GITHUB_APP_PRIVATE_KEY`, `GITHUB_WEBHOOK_SECRET`,
`GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET` and canonical `VC_ORIGIN`.
These App OAuth credentials are distinct from the optional GitHub sign-in
provider. Set both the App setup URL and OAuth callback to
`<VC_ORIGIN>/api/v1/github/callback`; install and authorize from Code settings.
Give the App contents, workflows, pull requests, statuses, checks, Actions and repository
administration write permission. Subscribe pushes, pull requests, installations
and installation repository changes to `<VC_ORIGIN>/hooks/github`.
Store the App's five values as one JSON object in the environment's
`SLOP_GITHUB_APP` secret. A deployment takes all five or none, and they
replace the same entries in `SLOP_CONTROL_CONFIG`.

No per-project installation secret is required. The server verifies the user's
repository administration and App installation with GitHub, then binds the
immutable repository ID to one project and connection epoch in D1. Initial
copying verifies every branch and tag before switching authority. New
repositories are private with main as the default branch. A signed push to main
must match that active binding and fast-forward the retained internal main;
divergent history requires review. If confirmation is lost, retry authorized
synchronization in Code settings. Disconnecting rotates write authority and
reconciles all reachable GitHub branches and tags before returning to Slop. Removed installation
access stops sync. Existing provider configuration supplies trusted emulator API
endpoints; client requests never select a GitHub API host.

#### Selecting the CI provider

With no GitHub connection, the project uses its internal Git repository,
checks, retained artifacts, previews and releases. A connected project can
keep Slop CI. Download `slop-checks.yml` from **Settings → Code** and add
`slop-native.yml` for native delivery. Place them in `.github/workflows/`.
The Slop CLI writes the same files with
`pnpm cli github-actions --directory <checkout> --json` and the optional
`--native` argument. Review them, commit to the connected repository's
main branch and use `--check` to verify a checkout. Under Settings → Code, an Owner or Admin selects
GitHub Actions and verifies the active workflow against the connected
repository. A missing or revoked workflow never falls back to a paid runner.
On a large compatible project the workflow can run simulations in
parallel without a setup step for the designer. The final build fills
in any missing results and verifies the entire revision. A partial
result cannot publish an app.

For a local website check, run `pnpm install` and `pnpm start` in a trusted
[vibestack-emulators](https://github.com/SlopDotCash/vibestack-emulators)
checkout. Set `VIBESTACK_EMULATORS_DIR` to its absolute path in the Slop
shell. Use `pnpm cli twin websites cloudflare google gmail --run preview --json`
to get browser and API links for the same synthetic run. Omit the IDs to
list every site. Add `--browse` to check sign-in, demo verification, search
and reset in a separate Puppeteer run. Chrome can be selected with `CHROME`.
Set `VIBESTACK_TWINS_URL` to override the default loopback origin
`http://127.0.0.1:4319`. This check leaves Control, local API twins, preview
deployments and provider credentials untouched.

Run `pnpm cli twin parity github --json` to compare the local GitHub
emulator with [Vercel Emulate](https://github.com/vercel-labs/emulate).
`matchesContracts` checks the documented expectations, while `agrees`
reports whether both emulators returned the same statuses. The pinned
Vercel version returns 403 for an unselected private repository and lacks
installation repository discovery. It also uses legacy workflow dispatch.
The Slop journeys cover signed webhooks, smart Git, artifact downloads and
modern workflow dispatch. A live App installation and an Actions run on
the connected repository remain separate deployment checks.

Checks dispatch on trusted main with the requested branch and commit.
Match the workflow, run attempt, repository, requested SHA, artifact digest
and manifest before using a preview. A newer commit supersedes a pending run.
For native distribution use a release environment with required reviewers.
Keep provider credentials and the Ed25519 signing key in GitHub's protected
environment. Enter only the environment name and public verification key
in Slop. Restrict the protected environment to reviewed workflows on main.
Protect changes to the workflow and environment variables with publisher
review. Set `SLOP_NATIVE_CONTROL_ORIGIN` to Control’s HTTPS origin, exactly
matching `VC_ORIGIN` without a trailing slash. In the protected environment
pin a separate publisher-controlled repository as `SLOP_NATIVE_TOOLS_REPOSITORY`
and its full 40-character commit SHA as `SLOP_NATIVE_TOOLS_SHA`. That checkout
contains the Slop CLI and trusted native templates. For private tools, give
`SLOP_NATIVE_TOOLS_TOKEN` read-only contents access to just that repository.
The workflow checks out only the pinned tools and installs their locked
dependencies with lifecycle scripts disabled.

1. Keep an Ed25519 private key in PEM format in the protected environment's
   `SLOP_NATIVE_RECEIPT_KEY` secret. The public key in Settings is the raw
   32-byte Ed25519 public key in standard Base64. Keep the private key
   separate from the Apple, Google, Microsoft and Snap credentials.
2. Put the JSON array of [publisher profiles](#native-packaging-and-release-operations)
   in `SLOP_NATIVE_CONFIG`, one per org, project, application ID and target.
   Use a relative `template` path inside the publisher tools checkout.
   The workflow supplies a fresh host configuration and output directory.
   Only paid Slop device hosts need the preview device setting.
3. Commit `.slop/native/provision.sh` in the publisher tools repository.
   GitHub runs Bash from the tools root with one argument, the target.
   Stop on failure, load only the matching profile, restore locked
   dependencies and put its tools on `GITHUB_PATH`. Use private temporary
   files for keys and certificates. Keep credentials out of logs and
   artifacts. Review the pinned tools, workflow and project commit before
   granting environment approval.
4. Follow the [target table](#native-packaging-and-release-operations) for
   signing settings, shell files and store credentials. On Mac prepare the
   Keychain, Xcode and Fastlane for `ios`, and the Tauri signing, notarization
   and installer identities for `macos`. On Ubuntu install Android SDK,
   Java and the upload keystore for `android`, or Tauri, AppImage tools,
   Snapcraft and SquashFS for `linux`. On Windows provision Tauri, Windows
   SDK signing tools and authenticated Partner Center CLI for `windows`.
   The runner stages the verified client into the shell itself.
5. Keep `id-token: write` enabled on the GitHub-hosted job. It sends a fresh
   [GitHub OIDC token](https://docs.github.com/en/actions/reference/security/oidc)
   to `POST /api/v1/native/authorize` before provisioning and again before
   signing or submitting. Each permission works once for the approved run.
   Slop rechecks the project, membership, connection, environment and run
   each time. Review promptly. Both permissions expire 15 minutes after
   dispatch preparation. The checked-client link also lasts 15 minutes.
   If approval or queuing takes too long, verify any pending store status
   before requesting a fresh operation. A rerun cannot reuse an approval.

Approval covers the immutable artifact, source, app, version and store track.
Revoking access, changing the connection or receiving contradictory evidence
blocks submission. Review the run and reauthorize before retrying.

A store upload remains submitted until confirmed by the publisher. From
the signed GitHub receipt artifact, decode the `payload` JSON and preserve
the operation, run and attempt. Save `native-handoff.json` from the run’s
private `native-handoff-` artifact before GitHub removes it. If the job
finished after gaining permission to submit and its signed receipt is
missing or expired, use the saved handoff as the starting point for
`status.json`, even if GitHub reports success. The handoff file alone
never proves submission.
Confirm the exact package and track with the provider, then increase
`sequence` to at least 2, use the current Unix time in milliseconds for `issuedAt`, and
set `status` to `in_review`, `released` or `rejected`. Keep the numeric Snap
revision for promotion. With the receipt key available on the matching
publisher host, run `pnpm cli native --config host.json --reconcile status.json --json`
within five minutes. The command signs the new receipt and posts it back
to Slop. Verify the submission status in Ship.

#### Production snapshot setup

A static site needs no snapshot host. For a project with managed data,
run one private read-only snapshot host per project. Keep provider
credentials, database paths and files out of Control requests, application
repositories and export metadata. Provision one immutable resource ID per
hosting instance. Register that ID only after verifying the provider
account, project and exact production resources. Rebind both ends when
replacing a resource. Control checks for missing databases and services
before authorizing a complete export. A second live application needs
its own deployment export.

1. On the Linux or macOS machine with read-only production access, install
   Node 26, SQLite CLI 3.45 or newer for SQLite, and matching PostgreSQL
   client tools for Postgres. Set up a dedicated read-only PostgreSQL
   service with `PGSERVICEFILE` and `PGPASSFILE`. Use verified TLS for
   remote connections. Keep passwords out of command arguments.
2. In a private, writable directory, create a mode 0600 JSON file with
   `org`, `project` and a `resources` array. Each resource has a hosting
   `key` (empty string for the primary application) and an opaque `id`.
   Specify the resources actually in use. `postgres` is the service name,
   `sqlite` the database file, `service` the deployed Dockerfile, and
   `files` a dedicated, immutable snapshot directory of customer files.
   Use absolute, resolved paths without symlinks or hard links. Keep the
   configuration, databases and credentials outside the file store.
3. Check the inventory with `pnpm cli snapshots --config /path/to/config.json --json`.
   Set a unique random `SNAPSHOT_SECRET` of at least 32 characters. Run
   `pnpm cli snapshots --config /path/to/config.json --serve --port 8198`.
   Expose only `POST /v1/snapshot` over private HTTPS to the export
   sandbox. Keep the adjacent nonce database across restarts.
4. Set Control's private `SNAPSHOT_BINDINGS` secret to a JSON map keyed by
   `<orgId>/<projectId>`. Each value holds `origin` (the HTTPS origin),
   `secret` (the same signing key) and the matching `resources` array with
   `key` and `id` plus four required booleans for `sqlite`, `postgres`,
   `service` and `files`. The host requires the exact set and rejects expired
   or reused signatures. The sandbox checks the nonce, resource IDs,
   snapshot times and each file digest before it offers the archive.

Snapshot contents are limited to 20 MiB and the compressed archive to
32 MiB. Download links last ten minutes. Keep the downloaded data private.
Use the archive's deployment guide for D1 and R2. The exported stack keeps
restored storage private and separate from the static client. Restore
Postgres and services on dedicated hosts and connect the backend there.
Test the copy before deleting or switching any running service.

#### Export from the design-first workspace

In the design-first workspace, download the design and stories before the first build.
The owner can also obtain the project archive with retained app files
and source. Older previews without a source snapshot need a fresh build.
In Advanced mode, choose **Download app code** for the source alone.
For saved records and user data, open **See what your app keeps** on the
App tab and download the data from each address separately. The preview
and published app have independent stores. Publishing leaves the records
in place. Copying the preview’s Site replaces only the published Site.
Browser storage and data kept by outside services need their own backup.

#### Where can I test and publish?

Choose the platform and destination. Studio [Builds](../builds/) pins
the checked main commit when the build starts. In the design-first workspace select the
tested app preview and identify its design version. If the design has moved
on, show which changes need **Update app** first.

Package the checked client assets with [Capacitor on mobile and Tauri on
desktop](./research/builds-ci-repos.md#1-decision-table). Keep the backend
hosted. **Preview** runs on the matching OS against test data. The runner shows refreshed
device frames. Use a test distribution for hands-on testing. A browser
resize checks layout only. A simulator build and a store package can
share source while having different binaries. Give testers a link or
installation instructions for the distribution build on real hardware.
In both products keep a compatible API available to supported installed
versions across web deployments and rollbacks. If an older release lacks
an API those clients use, keep that API running when switching the site.

| Platform | Preview and test | Store route under the publisher's account | Separate direct download |
|---|---|---|---|
| iOS | [Simulator](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices) on a Mac, then [TestFlight](https://developer.apple.com/testflight/) | Signed device build through App Store Connect → App Store | — |
| Android | [Emulator](https://developer.android.com/studio/run/emulator) with an APK, then Play closed testing on the beta track | Upload a signed app bundle to [Play Console](https://support.google.com/googleplay/android-developer/answer/9859348) → Google Play production | — |
| Windows | Install in a clean Windows VM, then a [package flight](https://learn.microsoft.com/en-us/windows/apps/publish/package-flights) when available | [MSIX through Partner Center](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msix/upload-app-packages) → Microsoft Store | Signed installer |
| macOS | Isolated Mac session and signed DMG | Sandboxed build through App Store Connect → [Mac App Store](https://developer.apple.com/macos/distribution/) | Developer ID signed and notarized DMG |
| Linux | Linux desktop, then a Snap candidate channel | Register the name and [publish a snap](https://snapcraft.io/docs/releasing-your-app/) → Snap Store stable | [AppImage](https://v2.tauri.app/distribute/) |

Start Linux with Snap and AppImage. [Flathub's submission policy](https://docs.flathub.org/docs/for-app-authors/requirements#generative-ai-policy)
rules out AI-assisted manifests and automated submission pull requests.

**Your part** names missing accounts, app identifiers, signing setup,
permissions, privacy answers, screenshots and listing details. Check
[Apple's minimum functionality and app generation rules](https://developer.apple.com/app-store/review/guidelines/#minimum-functionality)
early. For generated Apple apps the content provider submits under its
own account. Link directly to setup or review steps the publisher must
complete. Keep signing and upload credentials confined to their own steps.

Studio requires a builder's passkey for each store submission. In the
design-first workspace the owner confirms it. Show the publisher, app, source version,
build number, destination and audience. At submission, recheck permission
and match all of these and the package checksum to the approval. If any
differ, send nothing and ask again. If the store already has the package,
promote that build by its store ID. After an interrupted submission,
check its status before retrying.

Keep test, public and direct releases independent. A beta can become public
with a fresh approval for the same build. A public Snap candidate
channel, for example, needs an explicit choice to share. A newer build
cannot replace the one under review. Track submission, review and actual
availability separately using the store's receipt. On rejection keep the
live build, show the reason and require fresh approval to resubmit.

**Recovery drill.** Start review of build 18, finish build 19 and verify
that approval of 18 cannot release 19. For a bad release, pause distribution
where supported. [Google Play can halt an eligible rollout](https://support.google.com/googleplay/android-developer/answer/16285429)
without downgrading existing installs. [Apple requires a new version](https://developer.apple.com/help/app-store-connect/update-your-app/create-a-new-version/).
Restore the known-good code, check compatibility with current data and
APIs, then test and submit a higher version through the same approval path.

## Measures

- Time from first prompt to first preview: under 5 minutes.
- Container start from snapshot: under 5 seconds at the median.
- Cache hit rate on checks: above 90%.
- Share of changes that ship with every rule proved: above 95%.
- Spend left running by idle resources: under 2% of a bill.
- Gross margin after card fees: above 10%.

## Native packaging and release operations

Use a dedicated runner per OS. Each runner accepts only the configured
organization, project, application ID and target. Before enrollment, test
the publisher's own shell with its normal signing tools. Keep the shell
outside the repository and the results directory. Only checked client
assets go into its fresh `dist` directory. An exported project cannot
choose a build command or supply its own signing shell.

1. Prepare a private JSON file with `origin` (the runner's HTTPS origin),
   an absolute, private `directory` for SQLite and artifacts, and a
   `profiles` array. Each entry needs `org`, `project`, `appId`, `target`,
   `template` (absolute shell directory), and a `device` to open previews.
   The `signing` map holds per-profile credentials and tool settings.
   Protect the file with the runner account's permissions and keep it out
   of source control. See [Preview device setup](#preview-device-setup).
2. Inspect the profile mapping with `pnpm cli native --config host.json --json`.
   Use `--verify` to list missing shell files, programs and device settings
   without building. A clean report still needs a signed installation test
   and confirmation of store access.
   Start with `pnpm cli native --config host.json --serve --port 8197`.
   Use a private `RUNNERS_API_TOKEN` of at least 32 characters on both
   sides. Put the loopback listener behind TLS. Route the authenticated
   `/v1/` API only to Control and the trusted publisher integration.
   Keep `/preview/` URLs private, short lived and out of access logs.
3. Bind `RUNNERS_URL` in Control to a JSON object mapping `macos`,
   `windows` and `linux` to those HTTPS origins. A single origin also works
   for an installation with one host. Use one writer per results directory.
   Store credentials, API tokens and build output never belong in the
   checked client bundle.

| Profile | Publisher setup and local tools | Files produced |
|---|---|---|
| `ios` on Mac | Installed Capacitor project using `dist`, Swift Package Manager, the App Xcode scheme, provisioning and `ExportOptions.plist`. Fastlane uses `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_PRIVATE_KEY`, plus `TESTFLIGHT_GROUP` and `RELEASE_NOTES` for external testers. | Simulator app ZIP and App Store IPA |
| `android` on Linux | Installed Capacitor project, Android SDK, JDK, Gradle wrapper, signed release configuration, `bundletool` and Fastlane with `PLAY_SERVICE_ACCOUNT_JSON`. | Debug APK and signed release AAB |
| `macos` on Mac | Tauri shell with Developer ID, notarization and stapling. Configure `src-tauri/tauri.store.conf.json` for App Store signing, `INSTALLER_IDENTITY` for productbuild and the App Store Connect credentials above. | DMG and Mac App Store PKG |
| `windows` on Windows | Tauri with a signing command, Windows SDK SignTool and MakeAppx. Supply `store.map` with the product manifest and release files, set `product` to the Partner Center product ID and authenticate `msstore` on this host. | MSI and Microsoft Store MSIX |
| `linux` on Linux | Tauri with AppImage dependencies, Snapcraft recipe for this app, `unsquashfs` and `SNAPCRAFT_STORE_CREDENTIALS`. Use the registered snap name for `appId`. | AppImage and Snap |

Install desktop dependencies and the Tauri CLI on the runner. Configure
the updater key for `cargo tauri signer sign` using `TAURI_PRIVATE_KEY` or
`TAURI_PRIVATE_KEY_PATH` and `TAURI_PRIVATE_KEY_PASSWORD`. The shell reads
`APP_ID`, `BUILD_NUMBER` and `APP_VERSION` for platform packaging. Check
the application ID, version, entitlements, signing identity and installation
on a clean test machine before enrolling a shell. Android verifies the
release manifest and JAR signature. Signed desktop downloads also require
a separate update signature. Keep the account's store listing, privacy
disclosures, pricing, countries and review details current.

### Release confirmation and recovery

After publisher approval the runner verifies the stored bytes and records
the attempt before contacting the store. A successful upload means
**Submitted**. The publisher integration must reconcile the provider's
response before reporting review, rejection or availability. An interrupted
upload stays **Unconfirmed**. Look up its receipt in the job's submissions
and compare it with the actual publisher account before making another
attempt. Never infer acceptance from elapsed time.

The trusted publisher integration posts a verified status to
`/v1/release-status` with runner authentication and the original receipt ID.
The JSON body contains `type` equal to `release.updated`, `job` with `id`
and `clientReference`, and `release` with `id`, package `sha256`, `status`
(`in_review`, `released` or `rejected`), and optional `reason` and HTTPS
`url`. For a Snap candidate whose upload response was lost, supply the
verified Snap Store `revision` as a decimal string. Promotion uses this
exact revision. Once recorded, it cannot change.
Use a distinct `RUNNERS_WEBHOOK_SECRET` of at least 32 characters.
Set `x-runners-signature` to `t=<Unix seconds>,v1=<hex HMAC-SHA256>`
over the timestamp, a dot and the exact JSON body. The timestamp must be
within five minutes. The runner saves the state for polling and forwards
the signed update to `RUNNERS_WEBHOOK_URL` if configured. Retry failed
delivery with the same receipt. Terminal outcomes cannot be reversed.
An operator can also use `pnpm cli native --config host.json --reconcile
receipt.json --json` on the running host. Use the same JSON body and
secrets. Compare the actual publisher record, build and destination before
recording its state. This command authenticates and records that observation.
It does not query the store or submit a package.

A new approval after rejection needs a new request ID. To replace an app
already installed, build a higher version from the restored source and
repeat verification and review.

For Studio also configure the private artifact bucket, `BUILDS_VAULT_KEY` (64 hexadecimal characters)
and the public `VC_ORIGIN` for desktop downloads. Point the runner's
`RUNNERS_WEBHOOK_URL` at Control's `/hooks/runners` and share the signing
secret for that hook. The feed lists the signed installer bytes. A native
client must support the installer format it consumes. A DMG signature
alone cannot install an in-app update that requires a Tauri app archive.
Vault credentials are
scoped to an organization and platform. Build the checked main revision
again if its client assets predate retention.

## Preview device setup

Use a dedicated packaging host and test accounts with no personal data.
Give each native profile a `device` value from the table. Keep the VM images
free of signing keys, host mounts and production access. Without a device,
the package can still be downloaded. Preview links show a new image every
second until the session ends or the ten-minute maximum expires. Keep the
link private. Anyone holding it can see the test device until it expires.

| Target | Example `device` | One-time setup |
|---|---|---|
| iOS | The simulator UDID | Install Xcode, its command-line tools and the iOS runtime. In Xcode create a simulator named `vc-preview-ios`, stop it and copy its UDID from `xcrun simctl list devices available`. Leave the template shut down. Each preview boots and deletes a clone. |
| Android | `system-images;android-35;google_apis;x86_64` | Use a dedicated Linux host with KVM and `setpriv` from util-linux. Set `ANDROID_HOME` and add its `cmdline-tools/latest/bin`, `emulator` and `platform-tools` to `PATH`. Install the matching image with `sdkmanager "platform-tools" "emulator" "system-images;android-35;google_apis;x86_64"`. Leave ports 5554 and 5555 free. The runner uses [avdmanager](https://developer.android.com/tools/avdmanager) to create a fresh virtual device for each preview and deletes it on close. The APK must expose `.MainActivity`. |
| macOS | `tart:vc-preview-mac` | On an Apple silicon Mac with macOS 14 or newer, install [Tart](https://tart.run/), create the `vc-preview-mac` guest from a macOS 14 or newer image, enable automatic login for a test user and install Tart Guest Agent. Grant the agent Screen Recording inside the guest. Leave this template stopped. The runner attaches the DMG read-only, opens its app and reads images from the disposable guest. |
| Windows | `vbox:vc-preview-windows` | Create the VirtualBox guest below with Windows, PowerShell, Task Scheduler and WebView2. Its interactive test account must be able to register a task. Use an MSI with a single application executable. |
| Linux | `vbox:vc-preview-linux` | Create the VirtualBox guest below with the matching CPU architecture, an X11 desktop on `:0`, `/home/preview/.Xauthority` and the WebKitGTK libraries required by the AppImage. |

For Windows or Linux, install [VirtualBox 7.2](https://docs.oracle.com/en/virtualization/virtualbox/7.2/user/vboxmanage.html)
and put `VBoxManage` on the runner's PATH. Create a VM named after the portion
following `vbox:`. Install matching Guest Additions, create a local user named
`preview` with automatic login and turn off shared folders, clipboard sharing
and drag and drop. Shut the guest down. In the runner's private `directory`,
write that user's password as a single line in `<VM name>.password`, readable
only by the runner account. The runner clones the VM, launches it headlessly
and deletes the clone on close.

To use a dedicated desktop farm instead, set `device` to `adapter:vc-preview-ci`
and put a trusted `preview` executable (`preview.exe` on Windows) in the profile's
template. The runner passes `launch`, `capture` or `close` followed by the
target OS, app ID, device name and verified package path. Have `capture` write
only PNG bytes to standard output. Run the app exclusively on the named
test device. Return a nonzero status if an operation fails.

Check configuration with `pnpm cli native --config /absolute/path/to/host.json --json`.
In the app, build the checked revision, open the device preview and end the
session. Confirm the browser link expires and the disposable guest is gone.
