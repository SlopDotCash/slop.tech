# Track 6: Competitors, UX patterns and pricing patterns

Read on 2026-12-02 from the pages listed under [Sources](#sources), and again
on 2026-12-06 for slop.tech (section 7). A figure no official page confirmed
is marked UNVERIFIED and must not reach the pricing page. "Secondary" means a
blog, review or news site rather than the vendor.

The product was renamed slop.tech and refocused on 2026-12-06: design,
prototype and user stories for non-programmers, built into a hosted app, on
plans of free, $20, $100 and $200 with models served by slop.tech. Sections 1
to 6 were written for VibeCloud, which let a user bring their own coding-agent
subscription and billed pass-through infrastructure plus a markup. They are
kept as market evidence. Anything in them that assumes a brought subscription,
a dollar wallet or a printed markup is historical; the decisions below say
which.

## Decisions for slop.tech (2026-12-06)

Evidence is in [section 7](#7-bolt-lovable-and-v0-re-read-for-sloptech-2026-12-06).

1. Prompt before sign-up: the visitor types what they want on the landing page, the account is asked for on submit, and the prompt is kept (Lovable). The first of the 10 free calls already produces a visible design and its stories.
2. One comment-to-chat mechanism, Bolt and Lovable combined: pin a comment on any design element, comments queue as chips above the chat box, several go out together as one call, sent comments resolve themselves, and the reply lands in chat. A queued item is labeled the way Lovable does ("Runs after the current task").
3. Direct edits are free: inline text edits and simple visual tweaks apply at once and are not a call. Only a message to the model counts.
4. Three plainly named states: Design (the prototype), Preview (a preview subdomain), Published. A dot on Publish says the live app is behind. The Publish or Update button itself is free.
5. The default subdomain is readable, derived from the project name and editable in the publish dialog (Lovable), not a random name to rename (Bolt).
6. Domains are bought in the app with automatic DNS and SSL and four human status labels (Setting up, Active, Needs attention, Disconnecting). The yearly price and renewal date show before purchase, a reminder precedes any renewal charge, and a connected domain keeps working after a downgrade. The registrar evidence is in [identity-billing-security](./identity-billing-security.md).
7. Audience is chosen in the publish and share dialog, on every plan: Public, or Only people I choose (emails, optionally an email domain). A restricted link shows "Request access". Anyone added views and comments free; only sending to the model needs a subscription.
8. One shared pool per workspace and no per-seat price (Lovable: unlimited members on all plans). Not Bolt Teams' or v0's per-member price, and not Bolt's rule that a collaborator's prompt drains the collaborator's own balance.
9. Version history a non-programmer can use: restore from any point in the chat, name and bookmark versions (Bolt), with undo and redo on top. A restore says plainly what it does and does not roll back.
10. Cost is shown before and after: each reply says how many calls it used, and a long build pauses for a check-in before it runs away (Lovable pauses at 20 credits).
11. The unit is one call, one message sent. The remaining count is always visible, and model size (tiny, small, medium, large) is the only thing that changes a call's weight, stated up front.
12. The product's own failures are free: a build or design update that fails, is stopped before changing anything, or is an automatic repair of the system's own error uses no call.
13. No daily caps and no expiring daily grants on the free plan. Free is 10 calls in total, shown as "7 of 10 left"; at zero the project stays viewable, shareable and exportable.
14. Running out stops new edits only. A published app is never paused or broken by an empty balance.
15. No short rollover windows, no forfeiture on cancel, no top-ups reserved for the highest tier, no blanket "non-refundable" terms. Simple proration on upgrade, cancel any time, and a stated refund path for a mistaken charge.
16. No product badge on a free user's published work.
17. Code is never the default surface and nothing sends the user to a second dashboard. Viewers see the design, stories and preview; domains, hosting and builds stay in the app; code, rules and models sit behind advanced mode.
18. No manual style panel as the main editing surface: select the element and say what you want, plus direct text editing (Lovable, not v0 Design Mode).
19. Build progress is an open gap, not a pattern to copy: a plain-language step list for the current swarm (what is being worked on, what is done, rough time left) with thinking hidden.
20. Stories are slop.tech's own ground: no competitor keeps user stories as a first-class artifact linked to design elements. Plan mode in Lovable and Bolt is a chat mode, not a kept document.

## Decisions

From the 2026-12-02 read, for VibeCloud. Each line carries its standing on 2026-12-06.

1. **Superseded.** slop.tech meters in calls, one per message sent (decision 11 above); the complaint about opaque units still stands as evidence. Price in dollars, never in credits: every app builder read today meters in a private unit (Lovable credits worth $0.25 or $0.50 by plan, Bolt tokens, Emergent and Rork credits) and that opacity is the top complaint about all of them.
2. **Historical.** slop.tech sells flat plans, with no pass-through line or printed markup. Charge one flat markup of 15% (defensible range 10 to 20%) on provider list price, printed on every line; Zed publishes "API list price + 10%", OpenRouter 5.5% on top-ups, and Vercel AI Gateway 0%, so 15% on compute we operate is explainable and anything above 20% is not.
3. **Historical: removed bring-your-own-agent direction.** slop.tech serves the models itself. Take 0% on inference the user's own subscription pays for, and say so; no builder lets a user bring a Claude, ChatGPT or Grok subscription, and the orchestration clouds that do (Tembo, boxes.dev, Cloudroom, Warp) charge only for compute.
4. **Holds**, without the Plan / Build switch. Lead with a prompt box plus a Plan / Build switch and keep the prompt through sign-up; Lovable and Bolt both do this and neither asks for a card.
5. **Holds**, and the link does not expire. Ship the client review link in v1: anonymous preview, comments pinned to elements, "send thread to the agent"; Lovable has it (links expire after 7 days below Business), Bolt needs an invited account, the coding agents have nothing for clients.
6. **Holds** as the shape of build progress (decision 19 above). Copy the coordinator shape from Claude Code Projects and Replit's task board: one project conversation, threads grouped by state (Working, Waiting on you, Ready for review, Done), each thread openable and steerable.
7. **Holds**, restated: user stories are the kept artifact (decision 20 above). Make the editable PRD the plan artifact: Lovable's plan is an editable versioned Markdown file and Replit's tasks carry a "done looks like" plan, but neither links back to specs or is checked; that link is VibeCloud's own ground.
8. **Superseded.** The free plan is 10 calls with Sonnet, no card and no time limit; the reasoning about bring-your-own inference is historical. Trial is a no-card dollar grant with a time limit ($10 or 14 days, whichever ends first) and a hard stop; a card doubles it. BYO inference removes the main abuse target (free tokens); container abuse is handled by caps, not by a card wall.
9. **Historical.** No dollar build line is published; the cost figures remain as evidence. Publish one honest "what an app costs" table with a build line and a run line, quoting competitors only from their own pages and labelled third-party tests; the best public numbers put a small MVP at roughly $20 to $65 in the first month on a $20 to $25 plan, with outliers far above.
10. **Holds.** Do not sell orchestration alone: Terragon (closed 2026-02-09) and Vibe Kanban (sunset announced 2026-04-10) both failed as agent-orchestration businesses once vendors shipped their own; hosting, builds and the spec pipeline are what VibeCloud bills for.

## Market state on 2026-12-02

Changes since most comparison posts were written, each of which alters a
column in the tables below.

| Change | Date | Source |
|---|---|---|
| Lovable merged build credits and the separate Cloud and AI dollar balance into one credit balance | announced 2026-06-13 | lovable.dev/blog/simplifying-billing |
| Cursor was bought by SpaceX; cursor.com/pricing now redirects to grok.com/pricing and its docs to docs.grok.com/build. New customers buy "The X Subscription" | deal closed 2026-08 (secondary); X Subscription since 2026-10-12 (secondary, UNVERIFIED date) | grok.com/pricing, docs.grok.com, engadget, thenextweb |
| Firebase Studio is closing: no new workspaces or sign-ups since 2026-06-22, shutdown and data deletion 2027-03-22; Google points users to Antigravity and AI Studio | announced 2026-03-19 | firebase.google.com/docs/studio/migrating-project |
| Windsurf became Devin Desktop; Devin's public plans no longer quote ACUs | 2026-06-02 (secondary) | devin.ai/pricing |
| Terragon shut down and open-sourced its code | announced 2026-01-16, ended 2026-02-09 (secondary) | terragon-labs/terragon-oss |
| Vibe Kanban (Bloop) is sunsetting; remote services ended about 30 days after 2026-04-10; "couldn't find a business model that we could get excited about" | 2026-04-10 | vibekanban.com/blog/shutdown |
| Claude Code Projects: one coordinating conversation that starts and tracks parallel cloud threads | public beta | code.claude.com/docs/en/claude-projects |
| Replit bills by effort, has Free / Power / Max modes and a task board with up to 10 (Pro) or 64 (Enterprise) parallel background tasks | current docs | docs.replit.com |

## 1. Feature matrix

Rows are VibeCloud's planned features. yes = shipped and documented; partial =
exists with the limit named; no = not offered or not found in the vendor's
docs. "Cursor" is Cursor / Grok Build cloud agents.

| VibeCloud feature | Lovable | Bolt | v0 | Replit | Cursor cloud agents | Claude Code web | Codex cloud |
|---|---|---|---|---|---|---|---|
| Hosted web GUI, prompt-first | yes | yes | yes | yes | yes | yes | yes |
| Drive the platform from the user's own agent (CLI or IDE harness) | partial: a Lovable MCP server exists (scope UNVERIFIED) | no | partial: MCP and API (scope UNVERIFIED) | partial: MCP (scope UNVERIFIED) | yes, its own harness only | yes, Claude only | yes, Codex only |
| Bring any vendor's agent subscription, with usage meters | no | no | no | no: third-party AI billed at provider API rate from credits | no: third-party models at API list price from prepaid credit | partial: Claude plan only | partial: ChatGPT plan only |
| One project chat that manages sub-chats and sub-agents | partial: subagents in Plan mode, goal runs | no | no | yes: task system, "team of agents" | partial: many agents, no coordinator found | yes: Projects (beta) | partial: parallel tasks, no coordinator |
| Visible running sub-agents and commands | partial | partial | partial: each step shown in chat | yes: board and thread view with live status | yes: agent list, recordings, logs | yes: Overview pane by state | partial: status per cloud chat |
| Editable PRD linked both ways to stories and specs | partial: editable, versioned `plan.md`; not linked to code | no: plan is a chat | no | partial: task plans with a done definition | no | no | no |
| Formally checked spec to generated code | no | no | no | no | no | no | no |
| Shareable prototype review page with client comments, no account | yes: preview links, guest comments; 7-day expiry on Free and Pro | partial: pinned comments, but commenters need project access | partial: chat sharing (comments UNVERIFIED) | partial: invites (guest comments UNVERIFIED) | no | partial: share a session; line comments on diffs, for developers | no |
| Automatic isolated containers for a swarm | partial | no | partial: one sandbox per chat | yes: an isolated copy per task | yes: a VM per agent | yes: a VM per session | yes: a workspace per task |
| Managed repository, no GitHub needed | yes (GitHub, GitLab, Bitbucket sync optional) | yes | yes | yes | no | partial: GitHub, or a local bundle under 100 MB that cannot push back | partial: GitHub or GitLab; a default environment needs no repo |
| Managed hosting and deploy | yes | yes | yes (Vercel) | yes | no | no | no |
| Managed database and auth | yes (Lovable Cloud) | yes (Bolt Cloud) | partial: Marketplace add-ons (Neon, Supabase, Upstash) | yes | no | no | no |
| CI and tests run for the user | partial: test and browser-test features | partial: "automatic testing" claim | partial: runs tests in its sandbox | partial: test results per task | partial: agent validates in its VM; Bugbot review | partial: auto-fix watches the user's own CI | partial |
| Security scan before publish | yes: free checks in the publish dialog | yes | partial (UNVERIFIED) | partial: checklist; scanner on Enterprise | partial: Bugbot | partial: ultrareview | partial: code review |
| iOS and Android builds and store delivery | no: web only; docs say wrap with Capacitor yourself | partial: Expo project, user runs EAS by hand | no (UNVERIFIED) | partial: Expo, cloud build to App Store Connect; Play not in the guide | no | no | no |
| macOS and Windows builds | no | no | no | no | no | no | no |
| Message the agent from a phone | yes: iOS and Android app, push, voice | no app found (UNVERIFIED) | yes: iOS app | partial: mobile app exists, not documented in the index read | yes: iOS app (beta), PWA, Slack, Teams | yes: Claude app, Remote Control | yes: ChatGPT app |
| Checkpoints and rollback | yes: version history, drafts | yes: version history, restore is free | partial (UNVERIFIED) | yes: checkpoints; database rollback to 28 days on Pro | partial: git | partial: rewind, git | partial: git |
| Pass-through pricing in dollars with a stated markup | no: credits whose dollar value differs by plan | no: tokens | partial: dollar credits and a per-token table for its own model names | partial: dollar credits; effort price known only after the work | partial: API list price for third-party models; own pool sold as "4x, 15x, 50x" | no: plan limits | no: credits per token |
| Free start without a card | yes | yes | yes | yes | yes, limited | no: Free has no Claude Code | yes, limited |
| Templates and remix | yes | yes: templates, team templates | yes: community | yes | no | no | no |
| Custom domains | yes, paid plans; can buy one in-product | yes, Pro; can buy one in-product | yes | yes; can buy one in-product | no | no | no |
| Export without lock-in | partial: code syncs out; Cloud data is on Lovable's backend | partial | partial | partial | yes: the user's repo | yes | yes |

Reading the matrix: the builders own hosting, review and non-developer UX but
lock the model and the meter; the coding agents own orchestration and BYO
plans but stop at a pull request. Nobody does desktop builds, formal specs, a
linked PRD or cross-vendor subscriptions.

## 2. Pricing comparison

### App builders

| Product | Plans (monthly list) | The unit and what it buys | Run costs | Free tier | Seats | Overage and expiry |
|---|---|---|---|---|---|---|
| **Lovable** | Free; Pro $25 (100 credits); Business $50 (100 credits); Enterprise | Credit. Build examples: recolor a button 0.50, remove a footer 0.90, add auth 1.20, landing page with images 2.00. Plan mode 1 credit per message plus subagent research. Credit value differs by plan: $0.25 on Pro, $0.50 on Business (conversion rate in docs) | Hosting of published apps free. Cloud (database size and uptime, storage, network, compute, realtime) and in-app AI drawn from the same balance after monthly grants of 20 Cloud, 4 AI and 1 connector credit. Per-unit Cloud rates are not published | 5 build credits a day, capped at 30 a month; invite-only publishing | None; unlimited members share the pool; per-member limits on paid | Top-ups and auto top-up on paid plans (price not in docs; about $0.30 a credit is UNVERIFIED secondary). Plan credits expire 2 months after issue; top-ups after 12 months. At zero: building stops and Cloud apps can pause |
| **Bolt** | Free; Pro $25 (from 10M tokens); Teams $30 a member; Enterprise | Model tokens, input and output. "Larger projects use more tokens per message." No dollar price per token on the page | Hosting included: Free 10 GB and 333K requests, Pro 30 GB and 1M requests, then pay-as-you-go to a spend cap (rate not published). "Unlimited databases" | 1M tokens a month, 300K a day; Bolt branding | Teams: tokens per member, not pooled | Unused paid tokens roll over 2 months. Reloads only on the top Pro tier and annual plans. Free site over its limit goes offline until reset; Pro site pauses at the cap |
| **v0** | Free; Plus $30 a user ($30 credits plus $2 a day on login); Business $100 a user; Enterprise | Dollar credits spent at per-token rates for v0 Mini ($0.10 in, $0.50 out per 1M), Pro ($2, $10), Max ($4, $20), Max Fast ($8, $40) | Deploys go to Vercel and are billed there (Pro $20 with $20 credit) | 7 messages a day; $5 one-time credit | Per user | Extra credits shared by the team |
| **Replit** | Starter free; Core $20 ($18 annual, $20 credits); Pro $100 ($90 annual, $100 credits; higher tiers shown at $215, $425, $825, $2,000, coverage UNVERIFIED); Enterprise | Dollars. Agent work is "effort-based": one checkpoint per request, price known when it completes. Third-party AI at the provider's public API rate. Free Mode within an allowance | Autoscale $2 a month base plus $0.60 per million compute units and $0.40 per million requests; Reserved VM $15 to $130 a month; static free plus $0.05 per GB. Production database billed by active hours and storage. Replit's own example: a small site at 75,000 requests is about $2.39 a month | Limited Free Mode; no background tasks | Pro: 15 collaborators | Monthly limits and budgets; top-ups expire after 6 months |
| **Base44** | Free; Starter $16; Builder $40; Pro $80; Elite $160 (annual billing; monthly is 20% more per the page) | Message credits (25, 100, 250, 500, 1,200) and integration credits (100 to 50,000); "exact usage varies based on the action and the selected AI model" | Hosting, database, auth, analytics included; custom domain free for a year on paid | 25 message credits, 5 apps | n/a | Not stated |
| **Emergent** | Free (10 credits); Standard $20 (100); Pro $200 (750); Business and Enterprise custom | Credit, undefined on the pricing page | Each deployed app reported at 50 credits a month and up (FAQ via secondary, UNVERIFIED) | 10 credits | Business | Extra credits purchasable |
| **Rork** | Free (35 credits in major markets, 5 a day); Rork Max $20, $200, $500, $900, $1,800 (100 to 10,000 credits) | Credit: about one request; also pays for in-app AI. Simulator, emulator and Xcode build time: 3 free minutes per $1 of plan, then credits per minute | Backend and AI Cloud drawn from credits | Design mode only | n/a | Top-ups $0.22 a credit; plan credits do not roll over |
| **a0** | UNVERIFIED: about $20 a month for 100 credits per secondary sources; the pricing page did not render | UNVERIFIED | UNVERIFIED | UNVERIFIED | | |
| **Firebase Studio** | Free; closing 2027-03-22 | Workspace quotas | Firebase App Hosting, Firestore and Auth on a Cloud Billing account | n/a | n/a | No new sign-ups |

### Coding agents and their clouds

| Product | Plans (monthly list) | What the cloud part costs | Bring your own |
|---|---|---|---|
| **Claude Code on the web** | Pro $20; Max $100; Ultra $200; Team $25 or $125 a seat | Cloud sessions count against the plan's 5-hour and weekly limits; "no separate charge for the cloud VM" | Its own subscription only; not available through third-party providers |
| **Codex cloud** | Free; Go $8; Plus $20; Pro $100, $200 or $500; Business $25 a user | Local and cloud share one allowance; cloud tasks "may use more"; a typical task "2-15 credits"; credits priced per 1M tokens by model | API key on any plan at API pricing |
| **Cursor / Grok Build** | The X Subscription: Free; Plus $8; Premium $30; Super $100; Ultra $200; Teams $30, $100 or $200 a seat. Legacy Cursor: Pro $20, Pro+ $60, Ultra $200, Teams $40 | Cloud agents, automations and Bugbot from Premium up. One weekly pool for first-party models. No separate VM charge per a staff forum reply of 2026-09 (UNVERIFIED) | Third-party models at API list price from prepaid credit |
| **Google Antigravity** | Free with a weekly quota; Google AI Pro and Ultra (prices not on the page); Business from $30 a seat or $0 seat pay-as-you-go | Quotas refresh every 5 hours on paid plans; AI credit overages | Claude models offered inside paid plans |
| **Devin** | Free; Pro $20; Max $200; Teams $80; Enterprise | Quotas, then "extra usage at API pricing"; 2 to 4 concurrent sessions | "Use your ChatGPT plan" on Pro |
| **Factory** | Free (bring your own inference); Pro $20; Plus $100; Max $200; Teams $60 plus $40 a person | Usage multiples of Pro (5x, 10x); not quantified | ChatGPT, Copilot, OpenRouter, Vercel AI Gateway sign-in or own keys |
| **Warp and Oz** | Free; Build $20 ($20 of usage "at API rates"); Max $200; Business $50 a user. Factories: Start $0 plus $3.50 an agent-hour; Scale $250 a team plus $3.00 an agent-hour, with inference and compute billed separately | Usage shown in dollars; up to 100 concurrent cloud agents; add-on usage valid 12 months | BYOK on every plan |
| **Tembo** | Pro $60 (includes $90 of usage); Max $200 (includes $400); 7-day trial needs a card and converts to Max | VMs per second: $0.0378 a vCPU-hour, $0.0130 a GiB-hour; a 4 vCPU, 8 GiB box is $0.2602 an hour. Gateway token rates listed (for example claude-opus-4-8 at $5.75 in, $28.75 out per 1M; the markup over list is not stated, about 15% is my inference and UNVERIFIED) | Claude, Codex or SuperGrok subscription; compute still billed |
| **boxes.dev** | Trial $0 (20 box-hours); Starter $19; Pro $99; Max $249 a user | Box-hour (4 vCPU, 8 GiB awake); extra $0.40; sleeping boxes free; prepaid discounts 5 to 10% | "Doesn't sell tokens": the real Claude Code and Codex harness on the user's subscription or key |
| **Cloudroom** | Local free; cloud free tier of 1,000 credits per 30 days; Pro $50; Super $150; Ultra $500 | Cloud credits; per-hour rate not published | "Does not replace your inference provider or bill you for its model calls"; Apache-2.0 |
| **Conductor** | Not on the pages read (free is UNVERIFIED) | Local Mac app; parallel Claude Code, Codex, Cursor, OpenCode in isolated workspaces | The user's own agent logins |
| **Sculptor (Imbue)** | Free and open source per secondary sources (UNVERIFIED) | Local containers | The user's Claude subscription or key |

### What is bundled

| | Hosting | Database | Auth | Payments | Git sync | Custom domain | Mobile build | Analytics | Security scan |
|---|---|---|---|---|---|---|---|---|---|
| Lovable | yes | own Cloud (Supabase-based per secondary) | yes | built-in and own Stripe | GitHub, GitLab, Bitbucket | paid; buy in-product | no | yes | yes, free to run |
| Bolt | yes | Bolt database, "unlimited" | yes | Stripe | GitHub | Pro; buy in-product | Expo, manual EAS | hosting analytics | yes |
| v0 | Vercel | Marketplace (Neon, Supabase, Upstash) | via integration | Stripe via Marketplace | GitHub | yes | no | Vercel | UNVERIFIED |
| Replit | yes | own Postgres, billed by use | yes (Clerk on mobile) | Stripe; RevenueCat on mobile | import and export | yes; buy in-product | Expo, cloud build to App Store | Enterprise dashboard | checklist |
| Base44 | yes | yes | yes | UNVERIFIED | Builder and up | paid, first year free | no | yes | UNVERIFIED |
| Rork | AI Cloud | Rork Backend | yes | RevenueCat (user review) | GitHub (user review) | n/a | native Swift and Kotlin; App Store help | n/a | AI App Store Reviewer |

### Complaints, in the users' words

| Product | Complaint | Source |
|---|---|---|
| Replit | Agent 3: about $1,000 in a week against $180 to $200 a month before; "$2 to $4 per action" on older projects; "one prompt cost $20 and ruined my UI". Replit itself said effort pricing "can end up being more expensive over the lifetime of a project" | The Register, 2025-09-18 |
| Bolt | Fix loops: "over 5 million tokens" on a calendar; about half of tokens spent fixing Bolt's own errors; 1.5 of 5 on Trustpilot from 202 reviews at 2026-09-01 | Trustpilot and review blogs (secondary, self-reported) |
| Lovable | A failed fix still costs credits; run costs share the build balance, so a busy app starves development; goal runs cost "noticeably more" | secondary, 2026 |
| Emergent | Hosting draws 50 or more credits a month per app from the build balance; untraceable spend; 2.8 of 5 on Trustpilot at 2026-10 | secondary |
| Cursor | Moving to The X Subscription costs former Pro users $10 more a month to keep cloud agents, and rival models bill at API rates from the first request | secondary, 2026-10 |
| All credit systems | The unit's value is unknowable before the action; the $20 to $25 plan "typically ends up at $40 to $65" | secondary roundups |

## 3. UX patterns

### Top 15 to adopt

1. **Prompt box as the landing page, prompt kept through sign-up.** Lovable ("Ask Lovable to create…"), Bolt ("What will you build today?").
2. **Plan / Build switch on the prompt box itself.** Bolt (Plan, Build now), Lovable (mode picker), Replit.
3. **The plan is an editable, versioned document; highlight a section to revise only that part; Approve starts the build.** Lovable Plan mode (`.lovable/plan.md`, dated on approval). VibeCloud's PRD is this, linked to specs.
4. **Tasks with a written "done looks like", shown on a four-column board.** Replit task system (Drafts, Active, Ready, Done).
5. **Coordinator conversation with an Overview pane grouping threads by state**, "Waiting on you" first. Claude Code Projects.
6. **Each background task works in an isolated copy and changes nothing until reviewed and applied.** Replit; Claude threads on their own branch.
7. **Select an element in the live preview and describe the change; edit text inline.** Lovable preview toolbar, Bolt Select tool, v0 Design Mode.
8. **Comments pinned to preview elements, sent to the agent as one thread.** Lovable (`@Lovable`, Send to chat), Bolt (Send to Bolt; several comments become one prompt).
9. **Anonymous preview link with guest comments, optional password and expiry.** Lovable shared preview links.
10. **Cost of each response shown on the response.** Lovable ("Credits used"), Replit (hover a checkpoint), Bolt ("Display token usage in chat"). VibeCloud shows dollars.
11. **Check-in before a long run goes on.** Lovable pauses a build at 20 credits by default and asks to continue; Replit confirms before paid work starts.
12. **Evidence, not only a diff: screenshots, recordings, walkthroughs, a verification report.** Cursor cloud agents, Antigravity artifacts, v0 browser use.
13. **Publish dialog that runs security checks and separates "preview" from "live" ("Publish changes").** Lovable.
14. **Phone as a first-class surface: push when a thread needs you, answer from the notification, voice and photo prompts.** Lovable app, Claude app and Remote Control, Cursor iOS and Slack.
15. **Restore any version for free; edits by hand cost nothing.** Bolt (restore and code edits use no tokens), Lovable version history.

Also worth having: spend caps with an automatic pause (Vercel's default $200
budget, Bolt's Cloud cap); buying a domain in-product (Lovable, Bolt, Replit);
teleporting a cloud session to a terminal (Claude `--teleport`); environments
with allowlisted network access (Claude, Codex).

### Top 10 anti-patterns to avoid

1. **A private unit with no fixed value.** Lovable's credit is worth twice as much on Business as on Pro; Emergent never defines its credit.
2. **Price known only after the work.** Replit's effort-based checkpoints.
3. **Build and run drawing on one balance, so a live app can stop development or be paused by it.** Lovable, Emergent.
4. **Charging for the agent's own failed fixes.** Bolt fix loops, Lovable retries.
5. **Production going dark at a limit.** Bolt Free sites go offline; Lovable Cloud apps can pause at zero. Pause builds first, production last.
6. **Expiring what was paid for.** Lovable plan credits (2 months), Replit top-ups (6 months), Rork (no rollover).
7. **Usage sold as multipliers of an undisclosed base.** "4x, 15x, 50x Plus" (X Subscription), "~5x Pro" (Factory).
8. **Review links that expire or need a seat.** Lovable's 7-day expiry below Business; Bolt requiring an invited account.
9. **Mobile left to the user's terminal.** Bolt hands over to the EAS CLI; Lovable says to wrap with Capacitor elsewhere.
10. **A repricing forced through a bundle.** Cursor users moved to The X Subscription; trust in the meter is the product.

## 4. Positioning

### Candidate one-line value propositions

1. "Describe the app to the agent you already pay for. VibeCloud ships it: web, iPhone, Android, Mac and Windows."
2. "Real apps from a spec that is checked, on a bill you can read: what we pay, plus 15%."
3. "One conversation runs the whole project: the PRD, the swarm, the review link, the release."

### Sharpest differentiators, in order of defensibility

| Differentiator | Why it holds today |
|---|---|
| Bring every agent subscription, 0% on its inference | No builder allows it. Vendor clouds accept only their own plan. The neutral clouds that do (Tembo, boxes.dev, Cloudroom) stop at a pull request and host nothing |
| Dollars and a published markup | Every builder uses a private unit. Only Zed (10%), OpenRouter (5.5%) and Vercel AI Gateway (0%) state a number, and none of them builds apps |
| Checked specs and a PRD linked to them | Nobody has it; the nearest are Lovable's editable plan and Replit's task plans, both unverified prose |
| Web, mobile and desktop from one project | Builders reach at most Expo with manual store steps; no one builds macOS or Windows |
| Client review without accounts or expiry | Lovable only, and time-limited below Business |
| No GitHub, yet no lock-in | Builders hide the repo but keep the data; agents need the user's GitHub |

### Where competitors are stronger, stated plainly

- Lovable and Bolt have a polished non-developer first five minutes, in-product domains, payments and analytics. VibeCloud's first run must match that before the differentiators matter.
- Claude Code Projects already gives one coordinating chat with parallel cloud threads at no VM charge. For a Claude-only developer with a GitHub repo, VibeCloud's orchestration alone adds little; the hosting, builds, review and specs are the reason to come.
- Replit already combines a task board, isolated parallel tasks, hosting, database and App Store upload in one product. It is the closest whole-product competitor; its weakness is the meter.

## 5. Pricing page for transparent pass-through pricing

### Comparables

| Who | What they publish | Lesson |
|---|---|---|
| OpenRouter | "We pass through the pricing of the underlying model providers without any markup"; 5.5% fee ($0.80 minimum) when buying credits; BYOK free up to $25,000 a month, then 5% | Put the fee on the top-up, keep unit prices identical to the provider's |
| Vercel AI Gateway | "No markup and no platform fee on tokens"; the user pays card processing fees; add-ons priced per 1,000 requests | 0% is possible when another product carries the margin |
| Zed | Pro $10 including $5 of tokens; beyond that "API list price + 10%"; spending cap; trial of 14 days or $5, no card | The clearest sentence in the market; copy its form |
| Cline | Inference "at cost or BYOK"; no seat fee for individuals | At-cost inference is the developer-tool norm |
| Warp | Included usage stated in dollars "at API rates"; platform fee per agent-hour with inference and compute as separate lines | Three separate lines: platform, inference, compute |
| Replit, Cursor | Third-party models at the provider's public or list API rate | Even credit vendors pass tokens through at list |
| Railway | Per-second rates with the monthly equivalent beside each (CPU about $20 a vCPU-month, memory about $10 a GB-month); plan fee equals included usage ($5, $20) | Show the small unit and the monthly figure together |
| Cloudflare Workers | Five worked examples with the arithmetic ("15M requests, 7 ms: $5.00 + $1.50 + $1.50 = $8.00") | Worked examples beat a calculator for trust |
| Modal | $30 a month of free credit; per-second table with an hour toggle; worked examples in the FAQ; sandboxes at 3x its base rate | State multipliers outright |
| Tembo, boxes.dev | A table of box sizes with a price per hour; stopped boxes cost nothing | The right shape for agent containers |
| Netlify | Credits, but each line shows the dollar equivalent | If a unit exists, print dollars beside it; better, have no unit |
| Vercel | $20 plan includes $20 credit; default $200 on-demand budget; optional hard pause at 100% | Default budget on, alerts, pause |

Infrastructure resale margins are much larger than token margins and rarely
stated: Modal sells sandboxes at 3x its own compute rate; Railway sandboxes
are about $50 a vCPU-month against $20 for services; third-party estimates
put Vercel bandwidth at about 6x CloudFront past the first terabyte
(UNVERIFIED, secondary). A stated 15% on compute is therefore far below what
the market silently charges, and that contrast belongs on the page.

### Suggested markup

- **15% flat on provider list price** for everything VibeCloud provisions and
  operates (containers, CI minutes, hosting, database, storage, builds),
  shown as its own line. Range 10 to 20%: below 10% card fees (track 8)
  consume the margin on small top-ups; above 20% the "fair" claim fails
  against Zed's 10%.
- **Metered inference** (no subscription): the same 15% keeps one rule, but
  10% matches Zed and sits nearer OpenRouter's 5.5%. One rule is worth more
  than the 5 points; recommend 15% and revisit if metered inference becomes a
  large share. Unit economics are track 8's to confirm.
- **Subscription inference**: 0%, not billed, shown as "$0.00, paid to
  Anthropic / OpenAI / Google / xAI by you" with the plan's own usage meter.
- **Fixed pass-through** (a database that never sleeps, a custom hostname, a
  store account): cost plus the same 15%, listed under "costs while idle".

### Page structure

1. **One sentence and one number.** "You pay what we pay, plus 15%. In dollars. No credits."
2. **Three-line receipt for a real project**, expandable to line items: Build (containers, CI, cache), Run (hosting, database, storage), Agents ($0.00 on your subscription, or metered tokens). Each line: provider, provider's price, our 15%, total.
3. **"What an app costs" table**: a small app and a busy app, per month, itemized, from tracks 1 to 3. Beside it, the comparison in the next section, with sources and dates.
4. **Worked examples with the arithmetic**, in Cloudflare's style: a weekend MVP; a live app with 500 visitors a day; an iOS release.
5. **Rate card**: every unit with the provider's list price, a link to the provider's page, the date checked, and our price. Per-second and per-month side by side, as Railway does.
6. **Costs while idle**: what keeps charging when nobody uses the app, and how to stop each.
7. **Spend safety**: default monthly cap, alerts at 50, 80 and 100%, and the order of pausing (builds, then previews, then production only if the owner chose a hard cap).
8. **Trial**: the dollar amount, the time limit, what happens at zero (hard stop, nothing deleted for a stated period).
9. **Subscriptions you bring**: which plans work, their limits as the vendor states them, and that VibeCloud neither bills nor marks them up.
10. **Deal keys**: a field for a promo or partner key and what it changed on the receipt.
11. **FAQ**: why no credits; do balances expire (no); refunds; who the subprocessors are; how to leave with repo, specs, data and a deploy script.

A slider calculator is optional. None of Railway, Modal, Cloudflare or Vercel
relies on one; all rely on unit tables and examples.

### Trial design

| Choice | Comparables | Recommendation |
|---|---|---|
| Credit or time | Railway: $5, 30 days, no card. Zed: $5 or 14 days, no card. Modal: $30 a month recurring. v0: $5 once. boxes.dev: 20 box-hours. Tembo: 7 days, card required, converts to $200 | Both: $10 of usage or 14 days, whichever ends first, in dollars on the same meter as paid use |
| Card | Lovable, Bolt, Railway, Zed: none. Tembo: required | None to start. Adding a card doubles the grant and lifts caps; it never auto-converts to a plan |
| At zero | Lovable and Bolt stop building; Bolt Free takes the site offline | Builds stop; the preview stays readable; nothing is deleted for 30 days |

Abuse context: Stripe measured 6.2 times more abusive free trials across its
network from November 2025 to February 2026, mostly at AI companies, and
GitHub paused new Copilot Pro trials on 2026-04-10. The target is free
inference. VibeCloud's trial contains none when the user brings a
subscription, so the exposure is compute.

Controls: sign-in through an identity provider with account-age signals; one
trial per person, device and payment instrument; trial containers capped in
vCPU, memory, concurrency (two) and lifetime, with allowlisted egress so they
cannot mine or relay; metered inference excluded from the trial unless a card
is on file; trial deploys on a VibeCloud subdomain only; idle hibernation;
velocity scoring on sign-ups and Stripe Radar at the first payment.

## What it really costs to build and run a small app

Public figures are thin and mostly self-reported. Only rows marked "official"
may be quoted without a caveat.

| Tool | Build | Run per month | Basis |
|---|---|---|---|
| Lovable | Median 184 credits per MVP, range 38 (lead-capture page) to 812 (multi-tenant invoicing); at Pro's $0.25 a credit that is about $46, range $9.50 to $203, on top of $25 a month. A written PRD first made builds 30 to 45% cheaper; fix attempts after the third succeeded 14% of the time | Small apps stay inside the 20 Cloud-credit grant (official statement, no measured bill found) | Ten builds logged by one engineer, published 2026-06-01 (secondary; its stated mean does not match its own table); dollar conversion is mine |
| Bolt | $18.25 of tokens, 73% of a $25 plan, for one small app with payments still broken | Included to 1M requests on Pro (official) | One creator's test, reported 2026-07-25 (secondary) |
| Replit | $31.23 for the same small app, $11.23 over the $20 plan | About $2.39 for a small site on Autoscale (official example) plus database hours | Same test (secondary); Replit docs |
| Lovable, Bolt, Replit | $40, $45 and $65 for a one-month SaaS MVP | n/a | One author with invoices (secondary; the page returned 404 today, UNVERIFIED) |
| Replit, heavy use | $50 to $150 a month typical; about $1,000 in a week at the Agent 3 launch | n/a | Secondary; The Register 2025-09-18 |
| Own agent plus own cloud | $20 (Claude Pro, ChatGPT Plus) to $100 to $200 a month, already paid | Cloudflare Workers Paid $5 a month covers 10M requests; 15M requests is $8.00 (official) | claude.com/pricing, Codex pricing, Cloudflare |

Honest summary for the pricing page: on a builder, a first small app costs
about $20 to $65 in its first month and the price is not known in advance; a
heavy month can be ten times that. With VibeCloud the build line is the
user's existing subscription plus container time at cost plus 15%, and the
run line starts near Cloudflare's $5 a month. VibeCloud's own two numbers
must come from tracks 1 to 3 before any comparison is published.

## 6. Onboarding, step by step

### Lovable (docs quick start; the landing page returned 403 today, so its hero copy is UNVERIFIED)

1. Type a prompt on the homepage. Submitting asks for sign-up (email, Google, GitHub or Apple) and keeps the prompt. No card.
2. A personal workspace and dashboard open with "Ask Lovable to create…" and a mode picker set to Build.
3. Lovable builds for a few minutes; the docs advise leaving logins and databases out of the first version.
4. The editor opens in two halves: project chat on the left, the running preview on the right. Every change is a restorable version.
5. Refine one change at a time in chat; or select an element in the preview and describe the change; or edit text inline.
6. Switch the preview to Mobile view and click through it.
7. Publish (top right): edit the suggested `lovable.app` address, choose who can visit, read the security result, publish. Later edits reach the live site only through "Publish changes".
8. Share the link or invite collaborators. Free allowance: five build credits a day, 30 a month.

By minute five the user has a running preview and has probably made one visual
edit; a public URL follows within ten. Backend, payments and a custom domain
come later, by prompt.

### Bolt (help-center quick start and landing page)

1. bolt.new shows "What will you build today?" with a prompt box, Plan and Build now buttons, tabs for Website, App, Prototype and Slides, and "start from" Figma, GitHub or a team template.
2. Paste a prompt and click Build now. Sign in with Google, GitHub or email. No card.
3. A short survey.
4. Wait about five minutes; longer when the app has sign-up or saved data, because Bolt creates the database.
5. The preview shows the running app. The quick start then points at the token balance and the "Display token usage in chat" setting.
6. Test the app's own sign-up, then open the database view and User Management to see the rows it wrote.
7. Use Select: click an element, describe the change, watch the tokens it used.
8. Version history: preview an older version, restore it (free).
9. Code view: edit by hand (free).
10. Publish, then Publish again to confirm; about a minute later a live link appears in chat.

By minute five the first build is finishing; Bolt's own guide spends the next
steps teaching the user to watch the token meter, which is the anxiety a
dollar meter and a default cap should remove.

### What VibeCloud should take from both

- Prompt first, account second, card never in the first session.
- A running preview inside five minutes, even if the swarm is still working on the rest.
- The first refinement is a click on the preview, not a paragraph.
- Publish is one button with checks inside it.
- Show the cost of the first build in dollars as soon as it finishes; it will be small, and it sets the expectation.

## 7. Bolt, Lovable and v0 re-read for slop.tech (2026-12-06)

Every item was fetched on 2026-12-06 from the URL given. Pages were read
through a summarizing fetcher: recheck exact wording and numbers against the
live page before quoting them in the PRD. The products were not used.

### Lovable

| Topic | Finding | Source |
|---|---|---|
| First run | A prompt can be typed on the homepage before signing up; sign-up is asked on submit and the prompt is kept. The first version "takes a few minutes" and the user watches it take shape. Chat on the left, live preview on the right. Publishing is one button, top right, free on every plan. The guide advises ending the first prompt by ruling out logins and databases | https://docs.lovable.dev/introduction/getting-started |
| Publish model | The editor preview is a working copy; the live site is a snapshot of the last publish and does not update itself. A dot on Publish signals unpublished changes; "Publish changes" pushes them. Audiences: Public, Workspace (Business and Enterprise), Organization (Enterprise), and Custom or "Invite only" (Free and Pro). Default address your-app.lovable.app, editable. Unpublish keeps the project | https://docs.lovable.dev/features/publish |
| Domains | The default your-app.lovable.app cannot be removed (it redirects to a primary custom domain). Custom domains are paid only, by three paths: buy through Lovable (it registers and sets up DNS and SSL), connect one from another provider, or transfer in. Entry points: project toolbar, Publish dialog, workspace settings, or the chat. Status labels: Setting up domain, Active, Needs attention, Disconnecting. On downgrade to Free, connected domains keep working | https://docs.lovable.dev/features/custom-domain |
| Element editing | A preview toolbar with four modes. Select elements (click, multi-select, or drag a box; the selection attaches to the next chat message). Edit text inline (type on the page, batch, Send). Draw annotation (sketch on the preview, sent as an annotated screenshot). Comments (pin a thread to an element, teammates reply, then "send the thread to Lovable"). No manual style controls: styling is described in plain language | https://docs.lovable.dev/features/preview-toolbar |
| Editing costs and queueing | Adding comments is free; sending a thread to the agent uses credits; select-element and annotation requests use credits; inline text edits are free up to 100 per 24 hours, then credits. Selection requests are folded in at the "next natural stopping point"; inline edits and comment threads run as their own request, marked "Runs after the current task". Viewers can use Comments only | https://docs.lovable.dev/features/preview-toolbar |
| Pricing | Free $0 (5 build credits a day, capped at 30 a month; 5 lovable.app domains; invite-only publishing for up to 10 people per project). Pro $25 a month with 100 credits. Business $50 a month with 100 credits plus team workspace, SSO and workspace publishing. Enterprise custom. Not per seat: "Workspaces support unlimited members on all plans". Custom domains and badge removal start at Pro. The page's own rollover statements conflict (one month, or expiry two months after issue) | https://lovable.dev/pricing |
| Credit mechanics | Build mode cost varies with the work (the doc's examples: make a button gray 0.50, remove a footer 0.90, add authentication 1.20, a landing page with images 2.00). Plan mode is a flat 1 credit plus research. Each reply's exact cost is under More options > Credits used. A build pauses for a check-in when it crosses 20 credits by default. A request stopped before any change is not charged. At zero: building stops, AI features in deployed apps stop, and apps using Cloud pause. Top-ups only on paid plans, valid 12 months; daily grants expire each day | https://docs.lovable.dev/introduction/plans-and-credits |
| Fixes and refunds | 10 free "Try to fix" uses per account, each returning 24 hours after use; after that fixes are billed as normal build usage. "Subscription fees and credits are non-refundable, except where the law requires a refund." On cancel, unused plan and rollover credits are frozen | https://docs.lovable.dev/introduction/faq |
| Collaboration | Roles Viewer, Editor, Admin, Owner at project and workspace level; invite by email through Share. All projects in a workspace share one credit pool, and admins can cap each member's monthly usage. Each collaborator can work in their own draft (separate chat and preview) that merges only when accepted | https://docs.lovable.dev/features/collaboration |
| Code exposure | Code is behind a Code tab; on Free it is read-only with an Upgrade prompt; "project viewers see the app preview only, not the code" | https://docs.lovable.dev/features/code-mode |

### Bolt

| Topic | Finding | Source |
|---|---|---|
| First run | Type the idea and click "Build now"; nothing to install; a database is created if needed. Can also start from a Figma design, a GitHub repository or a Lovable project. Code view is desktop only | https://support.bolt.new/building/intro-bolt.md |
| Publish model | Publish, top right; about a minute to deploy; the link appears in chat. The first publish creates a random bolt.host name, renamed with a pencil icon. The live site does not update itself; the user clicks Update. Clicking Publish or Update is free, but asking the chat to publish spends tokens. Public sites on all plans; Private sites (team plus invited emails or trusted email domains) on paid plans only; a site with a custom domain can only be public | https://support.bolt.new/cloud/hosting/publish.md |
| Domains | Bought inside project settings > Domains & Hosting (search, Buy, Purchase domain) and linked to the project at once. Paid plan and card required; prices appear only in search results; auto-renew is on by default and the card is charged "1 month and 5 days before" renewal; "Domain purchases through Bolt are final and non-refundable". Connecting an owned domain needs a published site and CNAME or ALIAS records to site-dns.bolt.host. On downgrade to Free the user can no longer publish to the custom domain | https://support.bolt.new/cloud/domains/purchase.md , https://support.bolt.new/cloud/domains |
| Visual edits | A Select tool; double-click text to edit it in the preview; a small toolbar offers font size, alignment, colors, opacity, links, image alt and fit. Edits show at once and are free; they collect in a batch above the chat box, and tokens are spent only on "Save changes", which sends the batch as one prompt, optionally with a note | https://support.bolt.new/building/visual-edits.md |
| Comments | Pins on the preview with avatar, reply count and unread dot. Anyone with access can comment; only Editors and Co-owners see "Send to Bolt". Several comments can be selected and sent as one prompt; if the agent is busy they join the queue; sent comments are marked resolved and the reply appears in chat. Sending costs tokens from the sender's own account | https://support.bolt.new/collaboration/comments.md |
| Sharing | Projects are private by default. Share > Copy link works only for invited people; others get a "Request access" page. Bolt removed "Anyone with the link" for projects: to show the public something it must be published. Roles: Viewer (view, duplicate, comment; sees preview and code), Editor, Co-owner. Collaborators can be on Free; Free-owned projects are limited to 3 collaborators; a collaborator's prompt spends the collaborator's tokens | https://support.bolt.new/collaboration/sharing.md |
| Pricing | Free: 1M tokens a month with a 300K a day cap, Bolt branding on sites, at most 3 collaborators. Pro from $25 a month for 10M tokens, rollover up to two months, custom domains, branding removed. Teams $30 per member a month, tokens not shared between members, free members view-only. Enterprise custom. The Pro ladder includes $50 and $100 a month (55M tokens) and a Pro 200 tier | https://bolt.new/pricing , https://support.bolt.new/account/billing.md |
| Token mechanics | Most usage is the agent reading and syncing project files, so "larger projects use more tokens per message". Token reloads only on the top monthly Pro tier or annual plans. On cancel, remaining tokens including rollover are lost at cycle end. "Bolt subscriptions are non-refundable". Annual downgrades take effect only at the next annual renewal | https://support.bolt.new/account/tokens.md , https://support.bolt.new/account/billing.md |
| History | Version history with preview, rename, bookmark and "Restore this version", plus restore from points in the chat. Restoring does not roll back the database | https://support.bolt.new/managing-projects/rollback-backup.md |

### v0 and Figma Make

| Topic | Finding | Source |
|---|---|---|
| v0 pricing | Free $0 with a "7 message/day limit" (includes Design Mode, deploy to Vercel, GitHub sync) and $5 of one-time credits for new users. Plus $30 per user a month with $30 of monthly credits plus $2 of daily credits on login. Business $100 per user a month with the same credits plus training opt-out by default. Enterprise custom. Credits are in dollars and per user | https://v0.app/pricing |
| v0 Design Mode | Click an element in the live preview for a design panel (typography, colors, margin and padding, borders, radius, shadows, text). Pending edits persist until "Apply", which bundles the edits, typed instructions and an automatic screenshot of the selected element into one chat message and produces a new version. Not available on mobile viewports | https://v0.app/docs/design-mode |
| v0 publish | The first publish uses a vercel.app domain. Previews have unique URLs per working branch and never change the production URL. "Publish Changes" promotes to production. Custom domains and DNS are handled in the Vercel dashboard, a separate surface the user must leave for | https://v0.app/docs/deployments |
| Figma Make | AI credits are tied to seat type (3,000 a month on a Professional Full seat, 500 for lower seats); only Full seats publish; published apps are public and cannot be access-restricted; custom domains are capped by plan. From search summaries of Figma pages, not fetched individually (UNVERIFIED) | https://www.figma.com/pricing-faq/ , https://help.figma.com/hc/en-us/articles/33459875669015 |

### What users call extractive

All of these are individual, unverified opinions; they say nothing about how
common a problem is.

- **Lovable.** Trustpilot shows 4.2 of 5 from 2,057 reviews, 16% one-star; the visible recent negatives are about credits running out fast and being unable to predict how many a project needs (https://www.trustpilot.com/review/lovable.dev). Third-party round-ups, which are vendor blogs with their own interest, name unpredictable credit burn and paying to fix bugs the AI introduced as the top complaint (https://www.zite.com/blog/lovable-reviews).
- **Bolt.** Trustpilot reviewers repeatedly describe the agent retrying the same failed fix and draining tokens, balances dropping with no alert or breakdown, and unanswered refund or cancellation requests; read as a search-result summary (https://www.trustpilot.com/review/bolt.new).
- **v0.** The move to credit pricing produced a 158-reply thread and others. Themes: credits gone in hours or days, being billed for the model's own errors and loops, a disputed "median message costs $0.08" claim, and no notice or opt-in for the change; mostly mid-2025 posts (https://community.vercel.com/t/updated-v0-pricing/10612 , https://community.vercel.com/t/v0s-new-pricing-is-horrible-30-recharge-vanished-within-2-days/11943).

Across all three: a manual publish step with a "you have unpublished changes"
signal; custom domains and badge removal behind the first paid tier; and
variable, hard-to-predict units (credits, tokens, dollars), which draw the
loudest complaints, together with charging to repair the tool's own mistakes.

## Not verified

- Lovable landing-page copy and controls (HTTP 403); Lovable top-up price; per-unit Cloud rates.
- Bolt token reload prices and Cloud overage rates; whether Bolt has a mobile app.
- a0 plans and prices (page did not render); Rork App Store and TestFlight inclusions by plan.
- Emergent's 50 credits a month per deployed app (from its FAQ through secondary sources).
- Replit Pro tier amounts above $100 and what each covers; Replit database unit rates.
- Cursor: no separate VM charge for cloud agents; the X Subscription start date; kanban view in the current product.
- Tembo's gateway markup; Conductor and Sculptor pricing.
- Scope of the Lovable, v0 and Replit MCP servers (whether an outside agent can drive a build).
- v0 version history, guest comments and security scanning; the meaning of the $90 figure beside Plus.
- Every third-party build-cost figure; the Vercel-over-AWS multiples.
- Absence claims ("no" in the matrix) rest on the vendor docs read today, not on exhaustive testing.

From the 2026-12-06 read (section 7), all UNVERIFIED:

- How each product shows progress during a build (step lists, "thinking" indicators, file lists). The official docs fetched for Lovable and Bolt do not describe it and the products were not used, so no description is given.
- Whether code view is hidden or shown by default in Bolt and Lovable. Docs say only that it is a tab (Lovable) and desktop-only (Bolt).
- Whether undo or restore costs credits or tokens in Lovable or Bolt. Neither docs page says; the Lovable versioning page returned 404.
- Whether v0 Design Mode edits use credits, how v0 chat sharing works, and v0 credit rollover and expiry (the pricing FAQ answers were not in the fetched page). The Plus price appeared as "$30$90" and could not be disambiguated.
- Lovable Business showing the same 100 credits as Pro at $50, and the exact rollover rule: from one fetch of the pricing page, which itself held two conflicting rollover statements.
- Bolt's full Pro ladder: $25, $50 and $100 were confirmed in the billing doc; the $200 tier is mentioned there without a price or token amount.
- Domain prices at Bolt and Lovable: neither docs page lists them.
- The Reddit complaints: no Reddit thread was fetched. Complaint evidence is from Trustpilot pages, the Vercel community forum and third-party review blogs, several of them competitor marketing.
- A blog claim that Lovable's 10 free fixes began on a specific date in August 2026. The allowance is confirmed in Lovable's FAQ; the start date is not.
- Figma Make details come from search-result summaries of Figma's pages, and Figma's own FAQ says its custom-domain limits were subject to change after 2025.
- Replit, Base44 and other builders were not re-read on 2026-12-06; their rows above date from 2026-12-02.

## Sources

All read 2026-12-02.

Builders
- https://lovable.dev/pricing
- https://docs.lovable.dev/introduction/plans-and-credits
- https://docs.lovable.dev/introduction/getting-started
- https://docs.lovable.dev/features/plan-mode
- https://docs.lovable.dev/features/project-comments.md
- https://docs.lovable.dev/features/share-project.md
- https://docs.lovable.dev/features/project-usage.md
- https://docs.lovable.dev/features/publish.md
- https://docs.lovable.dev/features/security-view.md
- https://docs.lovable.dev/integrations/lovable-mobile-app.md
- https://docs.lovable.dev/llms.txt
- https://lovable.dev/blog/simplifying-billing (2026-06-13)
- https://bolt.new/ and https://bolt.new/pricing
- https://support.bolt.new/building/quickstart
- https://support.bolt.new/account-and-subscription/tokens
- https://support.bolt.new/bolt-cloud/hosting/plans.md
- https://support.bolt.new/collaboration/comments.md
- https://support.bolt.new/prompting/plan-mode.md
- https://support.bolt.new/integrations/expo.md
- https://v0.app/pricing and https://v0.app/docs/agentic-features
- https://replit.com/pricing
- https://docs.replit.com/billing/ai-billing
- https://docs.replit.com/billing/about-usage-based-billing
- https://docs.replit.com/billing/deployment-pricing.md
- https://docs.replit.com/billing/managing-spend.md
- https://docs.replit.com/core-concepts/agent/task-system.md
- https://docs.replit.com/build/mobile-app.md
- https://base44.com/pricing
- https://emergent.sh/pricing
- https://docs.rork.com/introduction/subscriptions
- https://firebase.google.com/docs/studio and https://firebase.google.com/docs/studio/migrating-project

Agents and orchestration
- https://code.claude.com/docs/en/claude-code-on-the-web
- https://code.claude.com/docs/en/claude-projects.md
- https://code.claude.com/docs/en/remote-control.md
- https://claude.com/pricing
- https://learn.chatgpt.com/docs/pricing and https://learn.chatgpt.com/docs/cloud (redirected from developers.openai.com/codex)
- https://grok.com/pricing (redirected from cursor.com/pricing)
- https://docs.grok.com/build/agents-window/help/account-and-billing/pricing.md (redirected from cursor.com/help)
- https://www.cursor.com/cloud
- https://antigravity.google/pricing and https://antigravity.google/docs/overview
- https://devin.ai/pricing and https://docs.devin.ai/desktop/accounts/usage.md
- https://factory.com/pricing (redirected from factory.ai)
- https://www.warp.dev/pricing
- https://www.tembo.io/pricing
- https://boxes.dev/
- https://www.cloudroom.dev/
- https://www.conductor.build/ and https://www.conductor.build/docs/
- https://www.vibekanban.com/ and https://www.vibekanban.com/blog/shutdown (2026-04-10)

Pricing-page comparables
- https://openrouter.ai/pricing and https://openrouter.ai/docs/faq
- https://vercel.com/pricing and https://vercel.com/docs/ai-gateway/pricing (updated 2026-09-08)
- https://zed.dev/pricing
- https://cline.bot/pricing
- https://railway.com/pricing
- https://developers.cloudflare.com/workers/platform/pricing/
- https://modal.com/pricing
- https://www.netlify.com/pricing/

Secondary (costs, complaints, news)
- https://www.theregister.com/2025/09/18/replit_agent3_pricing/
- https://tessellatelabs.com/knowledge/real-lovable-token-costs-10-mvps-tracked (2026-06-01)
- https://www.13labs.au/guides/ai-app-builder-real-cost (2026-07-25)
- https://www.trustpilot.com/review/bolt.new and https://www.trustpilot.com/review/emergent.sh (through search summaries)
- https://stripe.com/blog/how-stripe-radar-helps-prevent-free-trial-abuse
- https://github.blog/changelog/2026-04-10-pausing-new-github-copilot-pro-trials/
- https://www.engadget.com/2237655/spacex-officially-acquired-ai-coding-startup-cursor/
- https://thenextweb.com/news/spacex-cursor-acquisition-official-60-billion
- https://thenewstack.io/x-subscription-cursor-pricing/ (HTTP 403; known through search summary only)
- https://github.com/terragon-labs/terragon-oss (through search summary)

Read 2026-12-06 (section 7)
- https://docs.lovable.dev/introduction/getting-started
- https://docs.lovable.dev/features/publish
- https://docs.lovable.dev/features/custom-domain
- https://docs.lovable.dev/features/preview-toolbar
- https://lovable.dev/pricing
- https://docs.lovable.dev/introduction/plans-and-credits
- https://docs.lovable.dev/introduction/faq
- https://docs.lovable.dev/features/collaboration
- https://docs.lovable.dev/features/code-mode
- https://support.bolt.new/building/intro-bolt.md
- https://support.bolt.new/cloud/hosting/publish.md
- https://support.bolt.new/cloud/domains/purchase.md and https://support.bolt.new/cloud/domains
- https://support.bolt.new/building/visual-edits.md
- https://support.bolt.new/collaboration/comments.md
- https://support.bolt.new/collaboration/sharing.md
- https://bolt.new/pricing and https://support.bolt.new/account/billing.md
- https://support.bolt.new/account/tokens.md
- https://support.bolt.new/managing-projects/rollback-backup.md
- https://v0.app/pricing
- https://v0.app/docs/design-mode
- https://v0.app/docs/deployments
- https://www.figma.com/pricing-faq/ and https://help.figma.com/hc/en-us/articles/33459875669015 (through search summaries)
- https://www.trustpilot.com/review/lovable.dev
- https://www.zite.com/blog/lovable-reviews (third-party)
- https://www.trustpilot.com/review/bolt.new (through a search summary)
- https://community.vercel.com/t/updated-v0-pricing/10612
- https://community.vercel.com/t/v0s-new-pricing-is-horrible-30-recharge-vanished-within-2-days/11943
