# slop.tech PRD

slop.tech is where a person who cannot program designs an app by talking,
sees the design change as they talk, and then turns that design into a real,
published app. Three things stay in step the whole way: the conversation, a
clickable design, and the stories that say what the app is for. It is for
anyone who can use Claude artifacts or Claude design, and first for UX and UI
designers who want to build a complete app. Everything happens in the cloud,
in a browser.

It was called VibeCloud, and it was a hosted platform for programmers who
brought their own coding agent. That product is gone;
[What was removed and why](#what-was-removed-and-why) lists what went.

Each requirement area below names the spec area that will hold its rules.
The evidence is in the [research](./research.md): the
[model gateway](./research/model-gateway.md), the
[design tools](./research/design-tools.md) this product borrows from, the
[competitors](./research/competitors.md) and
[Cloudflare](./research/cloudflare.md). The
[prototype](../../prototype/index.html) shows every place named here, at the
hash route given beside it.

## Problem

A designer can draw an app in Figma, and can prompt one into existence in
Lovable or Bolt. Neither gets them to a finished app they understand.

- **Prompt-to-app tools are built around code and credits.** The thing on
  screen is a code project. A message costs an amount nobody can predict, and
  the loudest complaint against Bolt, Lovable and v0 is paying for the tool to
  repair its own mistakes.
- **The reasons are not kept.** None of them keeps the user journeys as a
  document linked to the design. The only record of why a screen exists is a
  chat scroll.
- **A bad change sticks.** Claude design, the best way yet to comment on a
  part of a design, has no version history, and its own help page says a
  comment may not reach the model.
- **The design stops at the design.** Claude design ends at a picture or a
  handoff to a programmer's tool. Building, hosting, an address and a domain
  are each a console a designer has never opened.
- **Sharing is taxed.** Figma bills the owner when someone else clicks, caps
  free files at three, and reserves prototype links for paid plans.

## Goals

| Goal | Held by |
|---|---|
| So simple that someone who has never built software makes a first design from one sentence | [Workspace and chat](#workspace-and-chat), [Measures](#measures) |
| Chat changes the design and the stories together, and the person sees both change | [Workspace and chat](#workspace-and-chat), [Stories and links](#stories-and-links) |
| Point at a part of the design and say what is wrong with it; the comments ride the next message | [Design canvas and comments](#design-canvas-and-comments) |
| Design and stories never drift: editing a story changes the design, and deleting a part of the design changes its story | [Stories and links](#stories-and-links) |
| Nothing is ever lost: one Undo takes back any change, on both sides, at once and for free | [Revisions and undo](#revisions-and-undo) |
| The design becomes a real app at its own address, with the person watching roughly what is happening and operating nothing | [App builds and progress](#app-builds-and-progress), [Preview, publish and domains](#preview-publish-and-domains) |
| Sharing costs nothing: anyone added can look and comment, with no seats and no limits | [Sharing and teams](#sharing-and-teams) |
| A visible point balance, current provider estimates and exact charges for every paid attempt | [Plans and payments](#plans-and-payments) |
| Rules, states and formal models exist for every app and are seen by nobody who did not ask | [Advanced mode](#advanced-mode) |
| Every model call is recorded whole, so any result can be explained and any cost measured | [Models and records](#models-and-records) |
| Leaving is easy: a download of the design, the stories and the app code, and a domain that stays the person's | [Plans and payments](#plans-and-payments), [Preview, publish and domains](#preview-publish-and-domains) |

## Not goals

- **A tool for programmers.** There is no code editor, no terminal, nothing to
  connect or install, and no word on screen that needs a programmer to
  explain it.
- **Bring your own model.** slop.tech supplies the models. Nobody connects a
  subscription or pastes a key.
- **A drawing tool.** There are no vector tools, layers or style panels. A
  person changes the design by saying what they want, by commenting on a
  part, or by retyping its text.
- **A general host.** slop.tech hosts the apps it builds and nothing else.
- **Charging for people.** No seats, no charge per member, no limit on viewers
  or team members, and no feature whose purpose is to make someone upgrade a
  colleague.
- **Holding work hostage.** Nothing a person made is ever hidden, locked or
  deleted because a plan ended or points ran out.

## People

| Who | Wants | Uses |
|---|---|---|
| **Designer** | To take a design all the way to a working app without handing it to anyone | The chat, comments on elements, Stories, Version history, Create app |
| **Maker** with no technical background | To describe an idea in their own words and get something real, without learning a new vocabulary | The Home prompt, the chat, Undo, Publish |
| **Stakeholder** | To see the thing and say what is wrong with it, without paying and often without an account | The shared view and its comments |
| **Team** | To work on the same projects, and to share a project with everyone at once | People, the Share dialog, "Shared with me" |
| **Staff** | To help a person who is stuck, watch cost against revenue and stop abuse | The Staff console, outside the customer product |

## Product map

There is no sidebar anywhere. Signed out, a person sees Home, Pricing, Sign
in, and whatever has been shared with them. Signed in, they see a list of
projects; clicking one opens it. Plan, people and settings are in one menu at
the top right.

```mermaid
flowchart LR
  subgraph Public
    HOME["Home<br/>#home"]
    PRICE["Pricing<br/>#pricing"]
    SIGN["Sign in<br/>#signin"]
    PRIV["Privacy<br/>#privacy"]
    SHARED["Shared view<br/>#shared/design · #shared/app"]
  end
  PAY["Stripe's pages<br/>#checkout · #portal"]
  subgraph SIGNED["Signed in"]
    PROJ["Projects<br/>#projects · #projects/shared · #projects/deleted"]
    subgraph Project
      CHAT["Chat<br/>left side of every tab"]
      DESIGN["Design<br/>#project/design"]
      STORIES["Stories<br/>#project/stories"]
      APP["App<br/>#project/app"]
      DOMAIN["Domain<br/>#project/app/domain"]
      HIST["Version history<br/>#project/history"]
      SHARE["Share dialog<br/>?dialog=share"]
    end
    MENU["Account menu"]
    BILL["Plan and billing<br/>#billing"]
    PEOPLE["People<br/>#people"]
    SET["Settings<br/>#settings"]
    HELP["Help<br/>#help"]
  end
  STAFF["Staff console<br/>#staff"]
  HOME -- the prompt is kept --> SIGN --> PROJ
  HOME --> PRICE
  PROJ -- open a project --> DESIGN
  CHAT --- DESIGN
  DESIGN --- STORIES --- APP
  APP --> DOMAIN
  DESIGN --> HIST
  DESIGN --> SHARE --> SHARED
  PROJ --> MENU
  MENU --> BILL
  MENU --> PEOPLE
  MENU --> SET
  MENU --> HELP
  PRICE --> BILL
  BILL --> PAY
  DOMAIN --> PAY
```

| Place | Shows | Prototype |
|---|---|---|
| Home | One prompt box: "What do you want to make?" Examples fill the box for editing. Home links to Pricing and keeps the draft during a visit. Plan comparisons stay on Pricing. Start carries it through sign-up. | `#home` |
| Pricing | Three cards describe usage and features. Free costs $0, Pro $25 a month and Business $100 a month. Yearly shows $250 and $1,000. No point balances, allowance picker, usage rates or billing explanations appear here. Signed-in visitors can return to their project. | `#pricing` |
| Sign in | The sign-in doors; with an invitation, who invited the person and to what | `#signin`, `#signin?invite=<id>`; the provider's account page `#signin?with=google` or `github`; "Check your email" `#signin?step=sent`; the emailed link `#signin?link=<id>` |
| Privacy | What is recorded, who can read it and how to delete it | `#privacy` |
| Shared view | A shared design, to click through and comment on; or the way in to a shared app preview | `#shared/design`, `#shared/app` |
| Report a page | Reached from "Report this page" in the bar at the foot of every app preview and published app: its address and what is wrong with it. Public pages need no sign-in. Private previews require access before showing the app and maker | `/report?page=<address>`; in the prototype, the Report this page dialog of `#shared/app?live=1` |
| Projects | A grid of live thumbnails with a name filter, New project, tabs "My projects" and "Shared with me"; Deleted | `#projects`, `#projects/shared`, `#projects/deleted` |
| Project: Design | The chat beside the live clickable design | `#project/design` |
| Project: Stories | The chat beside the stories and their steps | `#project/stories` |
| Project: App | The chat beside the app: its build, preview, published address | `#project/app` |
| Project: Domain | Connect a domain or buy one, inside the App tab | `#project/app/domain` |
| Project: Version history | Every change in plain words, each restorable | `#project/history` |
| Share dialog | Who can see the design and the app preview; opens over any project tab | `?dialog=share` on a `#project/…` route; it opens on App preview from the App tab |
| Plan and billing | The plan, points used, reserved and left, receipts (date, what it was for, amount, download), change or cancel. Change plan opens the full private allowance picker. | `#billing`, `#billing?change=1` |
| People | Teams and the people in them | `#people` |
| Settings | Theme, Advanced mode, signed-in devices, download, delete account | `#settings` |
| Help | Short answers and a support form that keeps a failed request for retry and gives the support email address | `#help` |
| Stripe's pages | The hosted payment page for a first plan or a domain, and the billing page for the card, receipts and a move between paid plans. The prototype draws stand-ins. | `#checkout?for=plan&plan=<id>`, `#checkout?for=domain&name=<name>`, `#portal`, `#portal?plan=<id>` |
| Staff console | Staff can find people, projects, records, costs, failed builds, reports and reserved names. Activity shows their own approved support openings with the time, target and reason. The person whose record was opened can see it in Settings. | `#staff`, `#staff/person?id=<id>`, `#staff/project?id=<id>`, `#staff/record?id=<trace>`, `#staff/cost`, `#staff/builds`, `#staff/reports`, `#staff/names`, `#staff/log` |

In the prototype `#project/…` is the project last opened from Projects; a
seeded one is open on first load. `node prototype/check.mjs` opens every
route above, in each of its states, at desktop and phone widths in light and
dark. The prototype's Demo tab in the bottom-left corner plays the people and events
a single browser cannot: a stakeholder opening a link, an email arriving, a
payment declined.

**The top bar** is on every signed-in page: the logo, which goes to Projects,
and on the right "N points left" and the account menu. On Pricing, a
Plan and billing link replaces the balance. The account menu holds
the person's name and email, "Show the projects of" with Just me and each of
their teams (only when they have a team), Plan and billing, People, Settings,
Help and Sign out.

**Inside a project** the top bar is, from the left: back to Projects; the
project name with a small menu (Rename, Duplicate, Version history, Delete);
Undo and Redo; in the centre the tabs Design, Stories and App; then the
avatars of the other people in the project now, Share, and one primary button.
Share and the primary button wait until the project has a design. The App
tab holds its own action, so the primary button is hidden there. On Free the
primary button is an outlined See plans, and it is outlined, not filled,
whenever the person has insufficient points for it.

| The project's state | Primary button | Dot |
|---|---|---|
| The app is being built | Building, which opens the App tab | |
| No app yet | Create app | |
| The design has changed since the app was built | Update app | yes |
| The preview is newer than the published app, or nothing is published yet | Publish | yes |
| Design, preview and published app are in step | Open app | |

The first row that is true, reading down, decides the button.

**On every screen:**

- An action shows its button busy until the server answers. A failure keeps
  the person where they were, with the reason in plain words and a way to try
  again.
- A screen shows its layout with placeholder shapes until its content
  arrives. A failed load shows the reason and Retry in place.
- An address for something deleted for good, or never there, goes to Projects
  with a notice naming what was not found.
- When live updates drop, the top bar says Reconnecting until they return.
- Words are the ones a non-technical person uses: app, preview, publish,
  version, story, step, helper, message, call, address. Outside Advanced mode
  the product never says deploy, repository, branch, merge, commit,
  container, sandbox, build pipeline, token, API, environment, spec or Quint.
- No screen shows code, a log or a stack trace outside Advanced mode.

## Journeys

Each journey is carried by the requirements named and is walked end to end in
the prototype by `node prototype/journeys.mjs`, at desktop and phone widths.

| # | Journey | Steps | Prototype | Requirements |
|---|---|---|---|---|
| 1 | **First design from the home prompt** | On Home, type what the app is for and press Start → sign up; the prompt is kept and never asked for again → the project opens on Design with its first screens and their stories, made as one version → the top bar shows the remaining points after the provider receipt settles | `#home`, `#signin`, `#project/design` | [Projects](#projects), [Workspace and chat](#workspace-and-chat), [Identity](#identity) |
| 2 | **Comment on elements and send** | In Design, switch to Comment → click the Book button, choose Comment and type "Make this stand out" → it becomes a chip in the composer → comment on a second element → press Send once: both chips go as one call and come back as one version, and both comments are marked done | `#project/design` | [Design canvas and comments](#design-canvas-and-comments) |
| 3 | **Direct edit and delete, and the story follows** | Click a heading, choose Edit text and retype it: instant, no call → click the Sign up button and choose Delete → a toast says "Removed the Sign up button and the step 'Create an account'", with Undo → Stories shows the step gone | `#project/design`, `#project/stories` | [Design canvas and comments](#design-canvas-and-comments), [Stories and links](#stories-and-links) |
| 4 | **Edit a story and the design follows** | In Stories, add the step "Pick a time" to "Book a table" → press "Save and update design · 1 call" → the booking screen gains a time picker linked to the new step; or press "Save only", see "Design not updated yet" on the story, and press "Update design · 1 call" later | `#project/stories`, `#project/design` | [Stories and links](#stories-and-links) |
| 5 | **Undo, redo and version history** | Press Undo: the last change leaves the design and the stories together → press Redo: it returns → open Version history from the project name → read the changes in plain words → restore "Changed the booking screen" → the restore is itself a version, and Undo takes it back | `#project/design`, `#project/history` | [Revisions and undo](#revisions-and-undo) |
| 6 | **Keep my projects in order** | On Projects press New project and say what to make; the name comes from it → from a card's menu Rename it, Duplicate it, Delete it → open Deleted, press Restore, and it is back with its versions | `#projects`, `#projects/deleted` | [Projects](#projects) |
| 7 | **Share the design with a stakeholder who comments** | Press Share → under Design choose "Anyone with the link" and copy the link that appears → the stakeholder opens it with no account, clicks through, gives a name and comments on an element → the owner finds the comment as a chip in the composer and presses Send | `#project/design?dialog=share`, `#shared/design`, `#project/design` | [Sharing and teams](#sharing-and-teams), [Design canvas and comments](#design-canvas-and-comments) |
| 8 | **Run out of free credits and choose a plan** | Use up the free trial shown as 33.33 points → the composer offers See plans; everything stays open, shareable and downloadable → choose Pro for $25 → pay on Stripe's page → return with 100 points and both tiers | `#project/design`, `#pricing`, `#checkout`, `#billing` | [Plans and payments](#plans-and-payments) |
| 9 | **Create the app and watch it build** | Open App and read what Create app does → press "Create app · Est. 83.33 points" and confirm the app's address → Planning, Building and Checking pass, with lines such as "Building the booking screen" and the same rough time left the App tab gave before → leave the project: its card on Projects reads Building, then Preview ready → an email says the preview is ready and opens App, which shows the preview at its address | `#project/app`, `#projects` | [App builds and progress](#app-builds-and-progress) |
| 10 | **Preview, publish and go back** | Open the preview at its address → in Share, under App preview, invite a stakeholder, who opens it → sign in and save on the preview → press Publish: the app is live at its own address and starts empty → later press "Go back to the previous version", and the earlier version is live again | `#project/app`, `#project/app?dialog=share`, `#shared/app` | [Preview, publish and domains](#preview-publish-and-domains), [Sharing and teams](#sharing-and-teams) |
| 11 | **Update the app after a design change** | Change the design by chat → the primary button turns to Update app, with a dot → press "Update app · Est. 16.67 points" → the build names only what changed → the preview is new and Publish shows a dot → press Publish | `#project/design`, `#project/app` | [App builds and progress](#app-builds-and-progress), [Preview, publish and domains](#preview-publish-and-domains) |
| 12 | **Connect or buy a domain** | On App open Domain → search a name, see its price per year, pay on Stripe's page → the domain reads Setting up, then Active, and the published app answers on it; or choose "Use one I own", add the one record shown, and wait for Active | `#project/app/domain`, `#checkout` | [Preview, publish and domains](#preview-publish-and-domains), [Plans and payments](#plans-and-payments) |
| 13 | **Work with a team** | Open People from the account menu → make a team and add people by email → in a project's Share dialog add the team as "Can view" → each member finds the project under "Shared with me" → a member invited as "Can edit" who has no paid plan views and comments, and sees what a plan adds | `#people`, `#project/design?dialog=share`, `#projects/shared` | [Sharing and teams](#sharing-and-teams), [Identity](#identity) |
| 14 | **Turn on Advanced mode** | In Settings switch on Advanced mode → Stories shows each story's rules, each rule's state and its formal model → App shows technical build detail and "Download app code" → switch it off and all of it is gone | `#settings`, `#project/stories`, `#project/app` | [Advanced mode](#advanced-mode) |
| 15 | **Reserve messages, cancel queued work and settle stopped usage** | Send two messages so the second waits behind the first → cancel the queued message with 0 points used → stop the running message. Only actual usage is charged. The queued message stays in the box across reload → clear the box and restore the stopped message without sending | `#project/design` | [Workspace and chat](#workspace-and-chat), [Plans and payments](#plans-and-payments) |
| 16 | **High estimates release the difference from actual provider usage** | Switch the size picker to High (`Est. 1 point`) → 1 point is reserved while running, then settles to actual provider cost (`0.3333333 points used`) and releases the unused reservation | `#project/design`, `#billing` | [Workspace and chat](#workspace-and-chat), [Plans and payments](#plans-and-payments) |
| 17 | **Stopped and failed builds keep actual charges and release reservations** | Start Create app and stop mid-build → confirm charges for work already done and release of unused points → trigger a failed build → verify each charge appears once | `#project/app` | [App builds and progress](#app-builds-and-progress), [Plans and payments](#plans-and-payments) |
| 18 | **Paid work stops at an empty wallet or the build estimate** | With insufficient points (`0.33 points left`), Create app is disabled → if a build runs out of points or hits its reserved estimate, paid work stops without overdrawing the wallet | `#project/app` | [App builds and progress](#app-builds-and-progress), [Plans and payments](#plans-and-payments) |
| 19 | **Approve a workspace upgrade and schedule a smaller plan** | From Billing choose Pro 200 → dismiss "Approve workspace plan" with Not now. Nothing changes → confirm with "Add passkey and approve". It upgrades immediately, preserving the quote and prior balance → choose Pro 100 and "Approve with passkey". The downgrade waits for renewal → press "Keep my plan" to clear the scheduled change | `#billing`, `#billing?change=1`, `#portal` | [Plans and payments](#plans-and-payments) |
| 20 | **Old call sessions migrate once without changing the design** | Load a legacy quarter-call `p20` session with `large` size → it migrates once to retained points (`88.33 points left`), Builder renewal and High size without changing the design or migrating twice on reload | `#project/design` | [Plans and payments](#plans-and-payments) |
| 21 | **Top up points without changing the subscription** | Press "Add 50 points · $15" → a declined card grants 0 points → a confirmed payment adds a 50-point top-up lot valid for 12 months without changing the active subscription or retained balance | `#billing`, `#checkout` | [Plans and payments](#plans-and-payments) |
| 22 | **Annual workspace approval, monthly releases, suspension and resume** | A new person opens Change plan in Billing and chooses Business annual ($500) → dismissing "Approve workspace plan" charges nothing → "Add passkey and approve" creates 12 monthly releases expiring one month after the annual term → advance cycle releases next 100 points → buy 50-point top-up ($30) → cancel plan. Unexpired paid points are suspended at term end while Free shows 33.33 points → resume on Pro monthly with "Approve with passkey". Suspended points resume with original expiry and expire on schedule | `#billing`, `#billing?change=1`, `#checkout` | [Plans and payments](#plans-and-payments), [Identity](#identity) |
| 23 | **Chosen offer survives cancelled passkey sign-in** | Add a passkey, sign out and choose Business on Pricing → cancel passkey sign-in. The person stays signed out and keeps the chosen offer → sign in with the passkey. Pricing restores the chosen Business offer. Continue to Stripe opens the portal and leaves the plan unchanged pending approval | `#pricing`, `#signin`, `#portal` | [Identity](#identity), [Plans and payments](#plans-and-payments) |
| 24 | **Keep a support question through a failed send** | Type a question → lose the connection → see the alternative email address and keep the question → reconnect and retry → one message with a reply address reaches the demo outbox | `#help` | [Identity](#identity) |
| 25 | **Check support access** | Open Activity → choose a support record and edit the reason for access → recover from a failed search → open a person and a project with separate reasons → verify that Activity shows only the signed-in staff member’s own openings | `#staff/log`, `#staff/record`, `#staff/person`, `#staff/project` | [Staff](#staff) |

## Requirements

Every requirement is one sentence that can be checked. Its rules are
written in the spec area named at the top of its section.

### Projects

Spec area: `projects`; the grid is `web`. Prototype: `#projects`,
`#projects/shared`, `#projects/deleted`.

1. Projects is the first page after sign-in: a grid of cards, each with a
   live thumbnail of the project's first screen as it is now, its name, and
   when it last changed, most recent first.
2. New project asks only what to make. The name comes from the prompt ("A
   page for my book club" makes Book Club) and can be renamed later.
3. The person can edit a Home example and visit Pricing without losing the
   draft. Only Start submits it. A submitted prompt survives sign-up and
   makes the first project without asking for it again.
4. A card's menu offers Rename, Duplicate and Delete. The project name menu
   inside a project offers the same three and Version history.
5. Duplicate makes a private copy of the design and stories as they are now,
   named "Copy of" and the name, owned by the person who duplicated it. The
   copy has no sharing, no app, no domain and no earlier versions. Open in
   the confirmation takes the person to the new copy.
6. Delete asks once and says what will stop: the project's links, its preview
   and its published app stop answering at once. The confirmation offers
   Restore immediately.
7. A deleted project is listed under Deleted for 30 days with Restore, and
   Restore brings it back whole: design, stories, versions, conversation,
   sharing, app and addresses.
8. After 30 days a deleted project is removed for good, with its records
   ([Privacy and records](#privacy-and-records)). A domain bought for it
   stays the person's.
9. "My projects" lists the projects the person owns. "Shared with me" lists
   the projects others shared with them, each showing its owner and whether
   the person can view or edit.
10. Only the owner deletes or restores a project. A person who can edit may
    rename and duplicate it. A person who can only view has no card menu.
11. No plan limits how many projects a person has.

### Workspace and chat

Spec areas: `chat`, `web`. Prototype: `#project/design`,
`#project/stories`, `#project/app`.

1. A project is one screen: the chat on the left and, on the right, the
   canvas of the tab chosen. On a phone the two are a two-way switch: Chat and
   the tab's name (Design, Stories or App).
2. A project has one conversation, shared by everyone who can edit it and
   kept for the life of the project. Each message shows who sent it.
3. The composer holds the text, any comment chips, the size picker and Send.
   The estimated points appear next to Send before the person commits.
   Nothing is sent until the person presses Send.
4. A send may change the design and the stories together, and what it changes
   lands as one version.
5. The reply says in plain words what changed ("Added a booking screen and two
   steps to 'Book a table'") and links to the screens and stories it touched.
   It never shows code or the model's thinking. "Show changes" opens the
   changed screen with what changed briefly highlighted. A story link opens
   the Stories tab and focuses that story.
6. While a send runs the reply streams, and the composer shows Stop. Stopping
   before the change lands leaves the project as it was and settles actual provider usage.
7. One send runs in a project at a time. A send made meanwhile waits, labelled
   "Runs after the current change", and can be cancelled until it starts.
8. A failed send leaves the design unchanged and preserves its message and
   chips. Charges cover actual provider usage on failed and cancelled
   attempts too. With an empty composer the sender can reuse a failed, stopped or
   cancelled message of their own. This restores the text and focuses the composer.
   Send starts a new paid attempt.
9. A reply that only asks a question still pays its provider receipt.
10. Billing shows how many points each attempt used or marks its receipt as pending.
11. The size picker offers Surplus Normal and Surplus High with model names and current trusted-market input/output estimates per million tokens. If a trusted market price cannot be verified the picker says so and the request waits.
12. Free permits Normal. High requires a paid plan.
13. The top bar excludes reservations and rounds the available points down to two decimal places. The wallet keeps the remainder and the ledger shows finer precision.
14. Send has no fixed per-message price. The server reserves a conservative quote before each provider request and settles actual cost.
15. Another editor's change appears without a reload, and the top bar shows
    the avatars of the other people in the project now, at most three and
    how many more.
16. The primary button follows the table in [Product map](#product-map).

### Design canvas and comments

Spec areas: `design`, `web`; a viewer's comments are `review`.
Prototype: `#project/design`, `#shared/design`.

1. The Design tab shows the live clickable prototype of the person's app. Its
   screens are a strip of thumbnails; clicking one shows that screen.
2. The canvas has two modes, "Use" and "Comment". In Use, clicks work as they
   would in the app, and until the person first switches, one line says to
   switch to Comment to comment on a part or change it. In Comment, hovering
   outlines an element and clicking selects it; its popover holds Comment,
   Edit text and Delete.
3. Switching mode, screen or tab never sends anything.
4. Selecting an element opens a small popover with Comment, Edit text and
   Delete, and the story and step the element belongs to, or "Not part of a
   story yet". Clicking the story's name opens it in Stories.
5. Comment takes a line of text and makes a chip in the composer that names
   the element. The element carries a small marker while its comment waits,
   numbered as its chip is.
6. A chip can be reworded or removed before it is sent, and survives a reload
   and a closed tab. Chips leave the composer only on Send or when removed.
7. Any number of chips ride one send, with or without typed text, and cost
   what that one send costs.
8. A send that carries only comments changes only the elements commented on
   and what their steps need. When text is typed too, the text decides how
   far the change goes.
9. When the change lands, each comment it carried is marked done. When the
   send fails or is stopped, the chips are back in the composer.
10. Edit text changes an element's words in place: instant, free, no model
    call, one version.
11. Delete removes an element: instant, free, no model call, one version,
    with its story following as [Stories and links](#stories-and-links)
    requires.
12. A screen can be renamed, moved in the strip or deleted from the strip.
    Each is a direct edit, and deleting a screen deletes its elements under
    the same rule.
13. Every element has an id that never changes and is never used again. A
    send keeps the id of every element it does not remove, so links and
    waiting comments survive a restyle.
14. A chip whose element has since been deleted stays in the composer, marked
    "This part was removed", and can still be sent or removed.
15. A viewer's comment arrives in the project as a chip carrying the viewer's
    name, ready for a person who can edit to send or remove.
16. Changing screen or tab, Undo and Redo show stored content at once and make
    no model call.

### Stories and links

Spec area: `design`. Prototype: `#project/stories`.

1. A story is a user journey in plain words: a title, one sentence of the
   form "As a … I want … so that …", and an ordered list of steps.
2. Each step is linked to the screen and the elements that carry it out.
   Hovering a step highlights its elements; clicking it opens its screen in
   Design with them selected, under a label naming the story and the step
   ("step 2 of 6") with Previous and Next step.
3. A person can add, edit, reorder and delete stories and steps by hand.
4. A story whose steps are all in the design is saved with one free Save. When
   a step is new or not in the design yet, "Save and update design · 1 call"
   is the primary button and runs as a send: the story edit and the design
   change it causes are one version, and the button shows the cost at the
   size chosen in the composer. The editor has no size picker of its own.
5. Beside it, the quiet "Save only" saves the story for free as one version,
   marks it "Design not updated yet", and leaves "Update design · 1 call" on
   the story until the design has caught up.
6. With no points left, "Save only" still works.
7. A chat send may add, change or remove stories and steps along with the
   design, as one version.
8. Deleting an element removes its links. A step whose every element is gone
   is removed. A story with no steps left is removed. All of it is the same
   version as the delete.
9. A delete that changes a story says so in a toast that names what went and
   offers Undo. When it leaves a screen that nothing leads to, the toast says
   so, and Stories flags each story on that screen. A screen counts as reached
   when any chain of clicks from the first screen leads to it, through other
   screens included. The flag is the owner's to act on and never shows in the
   shared view.
10. A link exists only while both its ends exist.
11. A step with no element yet, after "Save only", is marked "Not in the
    design yet". An element with no story is allowed.
12. No rule, state or formal model appears on Stories unless the person has
    Advanced mode on.

### Revisions and undo

Spec area: `design`. Prototype: Undo and Redo on every `#project/…`
route, `#project/history`.

1. Every change is exactly one version covering design and stories: a send, a
   direct edit, a story edit, a delete, a restore.
2. Undo takes back the latest version, design and stories together. Redo
   brings it back.
3. Undo and Redo are instant, free, make no model call and work with no points
   left.
4. Undo is per project and shared by its editors: it takes back the project's
   latest change whoever made it, and names whose change it was.
5. A new change made after an Undo empties Redo. The versions Redo would have
   brought back stay in Version history.
6. Undoing a send does not return its call, and redoing it costs nothing.
7. Version history lists every version, newest first, in plain words, with
   who and when: "You deleted the Sign up button", "Changed the booking
   screen". A send's version reads as its reply's first sentence, with "and
   N more changes" when it made more.
8. Any version can be looked at and restored. A restore is a new version, so
   it loses nothing and Undo takes it back. A person can open its story
   steps and save that design and its stories without restoring them. Undo,
   Redo and Restore refuse a stale version if another editor got there first.
9. Versions are kept for the life of the project on every plan.
10. Undoing and then redoing a version returns exactly the design and stories
    that were there before.
11. Undo covers the design and the stories only. It never unshares,
    unpublishes or changes the app; the app has its own "Go back to the
    previous version".
12. Cmd or Ctrl with Z is Undo, and with Shift it is Redo.
13. Undo and Redo say what they did in the same words: "Brought back the Sign
    up button", "Removed the Sign up button again".

### Sharing and teams

Spec areas: `review` (sharing), `identity`. Prototype: `?dialog=share`,
`#shared/design`, `#shared/app`, `#people`, `#projects/shared`.

1. A project is private until its owner shares it.
2. One Share dialog has two parts, "Design" and "App preview", each set on its
   own.
3. Each part asks one question, who can open it: "Only me" (at first),
   "People I invite" or "Anyone with the link".
4. A person is invited by email as "Can view" or, under Design, "Can edit".
5. "Can view" is free forever and includes commenting.
6. "Can edit" needs the invited person's own paid plan. Without one they view
   and comment, and see one line saying what a plan adds. Sending an
   invitation is free. Editors pay for their own sends.
7. "Anyone with the link" shows the link to copy; the other two show none.
   Choosing "Only me" stops the link, and choosing "Anyone with the link"
   again makes the same link work.
8. A viewer of "Anyone with the link" needs no account and gives a name before
   their first comment. A person invited by email needs a free account with
   that address.
9. An invitation opened while signed in with another address says which
   address it is for and offers Sign out.
10. The shared design is the clickable prototype with its stories to read. A
    viewer clicks through it and comments on elements; they cannot edit, send
    or see the conversation.
11. A viewer's comment reaches the project as a chip, and the viewer sees it
    marked done once the change it asked for has landed.
12. Viewing and commenting are free. A send uses the points of the person
    who pressed Send.
13. A person who can edit can do everything in the project except delete it,
    change who can edit it, or connect or buy its domain.
14. A team is a named group of people. Sharing a project with a team gives
    every member the access chosen, and adding someone to the team later
    gives it to them too.
15. A team has no seats, no charge per member and no limit on members.
    Projects have no limit on viewers.
16. People lists the person's teams and their members. A team's owner renames
    it, adds people by email, removes them and deletes it; a member can leave.
17. Deleting a team, or removing someone from it, ends the access that came
    through the team and nothing else.
18. The team switcher in the account menu chooses whose projects the Projects
    page lists: the person's own view, or the projects shared with one of
    their teams. A new project is private wherever it is made.
19. The project's menu offers "Download a copy" of the design and the stories
    to the owner and to anyone who can edit; Settings downloads every project
    the person owns. Once a build exists, this menu and Export project in
    App open the export dialog, which offers a ZIP of the source for the
    preview or a chosen published version only while Advanced mode is on.
    Only the owner can download the full project ZIP. It adds the
    current design, stories, rendered screens and built website. Its manifest
    identifies the design revision, app version and Git commit separately.
    What the app's users saved and their sign-ins stay on slop.tech, at the
    preview's and the published app's address, and are not in the archive;
    the dialog and the manifest say so. External services, data saved in browsers,
    account credentials and environment files stay out of the archive.
20. A link, a preview address and a published app each carry a way to report
    it to staff. A visitor of a published app sees a slim bar naming the app,
    its maker and its address, with "Report this page" at the foot, and
    nothing that asks them to sign in to slop.tech.

### Plans and payments

Spec area: `billing`. Prototype: `#pricing`, `#billing`, `#checkout`,
`#portal`. The numbers are in
[Plans](#plans).

1. The existing personal organization billing wallet pays for its operations; project membership does not permit spending another person's wallet.
2. Free includes Normal access and ten internal credits each month, shown as 33.33 points.
3. Pricing offers Pro at $25 for the 100-point tier and Business at $100 for the 200-point tier. Other allowances remain available in Plan and billing. Annual terms charge ten monthly prices for twelve monthly releases. Paid plans include Normal and High, app builds, publishing and domains.
4. One point spends 0.30 internal credits, or 600,000 half-microcredit units. Only confirmed payments release points. Prorated charges and partial refunds scale the original allocation.
5. Surplus settles each attempted generation at 2.5 times actual `usage.buyer_cost_micro`. Half-microcredit precision carries sub-cent remainders. Market estimates never determine settlement.
6. Reserve before work; refuse work on insufficient points or unresolved receipts. Boat quotes cost times 1.80, with finite leases and cumulative receipts.
7. Direct edits, Undo, Redo, viewing, commenting and external GitHub Actions have no Slop usage charge. Failed, stopped and retried provider attempts still settle their actual cost.
8. Paid points retain their original expiry even across a cancellation and resubscription. A reservation continues to cover its operation across a release or expiry. Legacy balances migrate once at their remaining proportion of the old paid face value.
9. Paid work stops when the balance runs out; saved work remains readable, shareable and downloadable. Top-ups use confirmed Stripe payments.
10. The first subscription is paid on Stripe's hosted Checkout. Changing the
    plan, the card and reading receipts happen in Stripe's Customer Portal,
    opened from Plan and billing. Usage starts with the latest 20 entries.
    Show older usage adds the next 20 without replacing the current entries.
11. Moving to a larger plan changes access at once. The verified paid
    proration invoice grants points. Moving to a smaller plan takes effect
    at the end of the paid term.
12. Cancelling takes two clicks from Plan and billing and no conversation.
13. After cancelling, the paid plan lasts to the end of the paid term.
    Published apps keep running for 30 more days, with a reminder by email at
    the start, at 14 days and at 3 days. Then they are paused, not deleted,
    and return when the person takes a plan again.
14. A person's plan is whatever their Stripe subscription says it is. An
    event from Stripe that cannot be matched to a subscription changes
    nothing.
15. A failed subscription payment keeps the plan while Stripe retries, tells the
    person by email and in Plan and billing, and then counts as a
    cancellation.
16. A domain is paid for on a one-off Stripe Checkout, apart from the plan.
17. A download of the design and the stories is always available. A download
    of the app's code is available in Advanced mode. Neither depends on the
    owner's plan: the owner downloads both on Free. Someone invited to edit
    downloads them while they are an editor, which takes a paid plan of their
    own.
18. The product shows points and estimates before work, never charges another person's wallet, and never hides charges until after the
    button is pressed.
19. When a provider disconnects, the reservation stays open. Billing checks the original request again without repeating the work.
    A missing Boat ID is recovered from the payer and operation labels. Only a unique match and a stopped meter can settle it.
    For a missing Surplus ID, staff check the provider log against the operation and name their reason.
    `pnpm cli staff reconcile <person> --reason <reason> --json` lists unresolved charges.
    Adding `--operation <operation> --request <provider-id>` verifies that receipt with the provider.
    Staff cannot enter a price. Surplus must confirm the original payer and operation through the idempotency key.
    An absent, conflicting, unlinked or unpriced receipt leaves the reservation in place.

### Models and records

Spec area: `models`. No screen of its own; the size picker is in the
composer, and what is recorded is told on `#privacy`.

1. Every model call goes through one gateway, surplusintelligence.ai, over
   its OpenAI-compatible interface, and only to providers the gateway marks
   trusted.
2. One table maps Normal to `gpt-6.2-sol` and High to `gpt-6.3-astra`. No fallback crosses tiers.
3. A deploy stops when a model in the table is missing from the gateway's
   list.
4. slop.tech itself records every call: the full input, the output, the usage
   the gateway reports, timing, status, the size and model, and whose call it
   was.
5. A call that fails, is stopped or is retried is recorded too. A retry of
   the same call is one record.
6. Every record carries a trace id. One trace id follows a send, or a build,
   through every part of the system that works on it.
7. Build helpers reach models only through slop.tech's own gateway proxy, so
   their calls are recorded as chat sends are. A build helper cannot reach a
   model any other way.
8. Builds and platform components write structured logs carrying the same
   trace id.
9. Recording never delays a reply: a call does not wait for its record to be
   stored, and a record that could not be stored is retried until it is.
10. Anything in a recorded input or output that has the form of a card number
    or a secret key is masked in the stored copy.
11. Records are deleted with their project, and a person's own projects with
    their account; what a person sent in a project another owns, a team's or
    one shared with them to edit, stays with that project until it is
    deleted.
12. Only staff read records, each reading is itself recorded with who, when
    and why, and the person can see that list in Settings.
13. When the gateway cannot serve a tier, the send fails without changing the design. Actual usage remains billable; an absent receipt is pending, never assumed free.
14. Chat and builds use separate gateway keys, each with a spending ceiling,
    so a build cannot starve the chat.

### App builds and progress

Spec areas: `builds` (the build a person sees), `swarm` (the parallel work
under it), `checks`, `containers`, `cache`. Prototype: `#project/app`.

1. Before the first build the App tab explains in plain words what Create app
   does, about how long it will take ("about 6 minutes", worked out from
   what this project's build will do) and what it uses, and offers "Create
   app · Est. 83.33 points". On Free it offers See plans instead.
2. Create app asks for one thing, the app's name, which becomes its address,
   and builds from the design and stories as they are at that moment.
3. A build shows four stages: Planning, Building, Checking, Preview ready.
4. Under the current stage is a short live list of what the helpers are
   doing, in plain words named after the stories: "Planning 'Book a
   table'", "Building the booking screen", "Checking that a booking cannot
   overlap". Each line is waiting,
   working or done.
5. The build shows a rough time left ("About 6 minutes left"), worked out the
   same way as the estimate before it started, and no counters of helpers or
   time so far.
6. A build never shows thinking text, logs or code. Progress is read from the
   state of the work, never from what a model wrote.
7. A build keeps going when the tab or the browser closes. Opening the
   project again shows it where it now is.
8. When a build finishes, the person gets an email and a notice in the app: a
   banner in the project and a dot on its card in Projects.
9. A step that fails is repaired by the system with no action from the
   person. Each repair pays its actual provider and compute usage. The list says so calmly, as work in progress:
   "Tidying up the booking screen. Nothing for you to do".
10. When repair does not succeed, the build ends with "Something went wrong.
    Try again", retains actual provider charges, leaves the preview and the published app as
    they were, and tells staff. It never shows a stack trace.
11. A project has one build at a time. The person can stop it; a stopped
    build stops future work, retains usage already incurred and leaves the
    preview and published app as they were.
12. The design stays open for changes while a build runs. Changes made
    meanwhile show afterwards as Update app.
13. Update app builds what has changed in the design and stories since the
    last build, and its list names only that.
14. Each build records the version of the design it was made from and what
    that design held. The app is out of date exactly when the design's
    content differs from what was built: any change after the build makes it
    out of date, and an Undo back to what was built does not.
15. The planning stage writes the rules and formal models for each story, and
    Checking proves or tests them. Nobody writes them by hand, and they are
    seen only in Advanced mode.
16. The work runs in machines the person never sees, started from a stored
    copy with everything already in place. Nothing a build fetched or made
    once is fetched or made again.
17. A helper's machine reaches only slop.tech's gateway proxy and the package
    sources a build needs.
18. Builds choose their own model sizes. The size picker does not apply to
    them.

### Preview, publish and domains

Spec area: `hosting`. Prototype: `#project/app`, `#project/app/domain`,
`#shared/app`.

1. A finished build is the preview, at `<name>--preview.slop.tech`, with Open
   and Share beside the address.
2. The preview is seen by whoever the App preview part of the Share dialog
   allows: only people invited, or anyone with the link.
3. A person invited to a restricted preview signs in to slop.tech once and is
   taken to the preview. Anyone else sees a plain page saying it is private.
4. Publish makes the preview the published app, at `<name>.slop.tech`, open
   to anyone. It is one press, has no separate publication charge and needs
   no second person. A change to the published version blocks repeat clicks
   until it is confirmed or a failure offers a retry.
5. A dot shows whenever the published app is behind the preview, and Update
   app shows whenever the design is ahead of the app.
6. "Go back to the previous version" makes the last published version live
   again in one press. It changes the app, not what the app's users have
   saved, and says so. Published versions lets an editor go back to any
   older retained version, or publish a newer one again, in the same words,
   without repeating the previous version. It checks that the live version
   is still the one shown before switching.
7. An app's name is unique across slop.tech. A name that is taken, reserved
   or imitates a known brand, digits for letters included ("paypa1",
   "g00gle"), is refused with the reason and a suggestion that is itself
   free. The field is labelled Address and shows ".slop.tech" after it.
8. The name can be changed from the App tab. The change says, before it is
   made, that the old address will stop working.
9. A built app has storage, and sign-in for its own users, without the person
   choosing or setting up either. No database or hosting choice is shown.
   The preview keeps its own data and users, and publishing copies nothing,
   so the published app starts empty. The app's users sign in with a link
   emailed by slop.tech. The person and their editors see and tidy
   everything the app keeps on slop.tech's own page at each address, which
   "See what your app keeps" on the App tab opens: they read records, remove
   the ones they tick, a whole collection or a person with what they saved,
   download everything as one file, and copy what they put up on the
   preview's Site to the published app. Going back or downloading the
   project leaves what the app's users saved where it is. How much each
   address keeps follows the owner's plan (see [Plans](#plans)), and a new
   plan changes it at once. When an address is full, the App tab says so
   beside it, with how much the plan keeps, and what to do: remove what it
   no longer needs in See what your app keeps, or move to a larger plan.
10. Domain offers two ways: connect a domain the person owns, or search for
    one and buy it.
11. Connecting shows the one record to add at the person's domain company and
    waits. Its fields carry the names domain companies use ("Name, or Host",
    "Value, or Points to"), with where to add it at the common companies and
    a way to copy the steps to send someone. No certificate, zone or DNS
    vocabulary beyond that record appears.
12. Buying shows each name's price per year before anything is paid. After
    payment the domain is set up with no record for the person to add.
13. A domain is in one of four states, in these words: Setting up, Active,
    Needs attention, Disconnecting. Needs attention says what to do.
14. The person is the registrant of a domain they buy and can transfer it out
    once any registrar lock ends, plan or no plan. Get the transfer code
    shows the code and Hide code conceals it again.
    Taken off an app, it stays theirs and is
    offered again under Domain on any of their apps, with its renewal switch
    and the way to move it out beside it. A search never offers to sell a
    domain someone already holds.
15. A bought domain renews at cost price. A reminder with the amount is sent
    30 days and 7 days before, and renewal can be switched off.
16. A payment that succeeds for a domain that then cannot be registered is
    refunded in full without being asked.
17. With a domain Active, the published app answers on it, and
    `<name>.slop.tech` sends visitors there. Every place that names where the
    app answers, published or not yet, names the domain.
18. A published app keeps running when points run out, and after a
    cancellation for as long as [Plans and payments](#plans-and-payments)
    says.
19. "Stop publishing" takes the published app offline in one press: the app
    is private again, the preview stays, and the toast offers Undo. Publishing
    again later brings back the same version.
20. A published app staff took down shows the takedown as its one status: its
    domain reads "Paused while the app is taken down" and "Go back to the
    previous version" is not offered.

### Publish to stores

Open **App → Publish to stores** as the project owner. Choose a platform and
application ID. Build from the current checked preview. If it has changed,
refresh before approving. A failed build may be retried. Open the test
device or download a desktop installer, then review the app ID, build,
source commit, destination and package checksum. Approve each submission
separately. Returning to the project recovers past builds and receipts.

| Platform | Test route | Public destination |
|---|---|---|
| iOS | Simulator, then external TestFlight | App Store |
| Android | Emulator, then Play closed testing | Google Play |
| macOS | Mac VM or DMG | Mac App Store |
| Windows | Windows VM or MSI | Microsoft Store |
| Linux | Linux VM, AppImage or Snap candidate | Snap Store stable |

The web Publish button still publishes only the website. Restore and
rebuild a design to ship a correction to installed apps. A website rollback
leaves installed versions alone.

### Identity

Spec area: `identity`. Prototype: `#signin`, `#settings`.

1. A person signs in with GitHub, Google or a link sent to their email.
   A provider confirms the email before an invitation is claimed.
   There is no password.
2. The first sign-in makes the account. An emailed link works once and
   expires after 15 minutes. Retry check keeps the entered address after a
   verification failure. After a request, Send it again and Use another way let
   people recover without losing a selected plan.
3. A passkey can be added in Settings. On that device Sign in then offers
   "Sign in with a passkey" first, and it signs in to that account.
4. Each device holds its own sign-in. Settings lists them and signs out one,
   or all the others.
5. A person has one account and one Free allowance, however many addresses
   they hold.
6. Access is three words: owner, can edit, can view. The plan, not the role,
   decides whether a person can send.
7. Advanced mode is a switch per person, off by default, kept across devices.
8. A person can delete their account. Their projects, versions, conversations
   and records are deleted, their published apps stop, their plan is
   cancelled, and a domain they bought stays theirs to transfer.
9. A deleted account is never signed in to again: the same sign-in later
   makes a new, empty account.
10. A team that still has other members cannot lose its last owner: the
    owner names another before they leave or delete their account.
11. Changes to who may see or edit a project, to a plan, and to what is
    published are recorded with who and when.
12. Help accepts a question of up to 4,000 characters. Replies go to the
    signed-in address. The form distinguishes queued and accepted mail.
    On failure it keeps the question for retry and offers an email link.

### Advanced mode

Spec areas: `identity` (the switch), `design` (what it shows on a
story), `checks` (a rule's state), `web` (the gate). Prototype:
`#settings`, `#project/stories`, `#project/app`.

1. Advanced mode is off for every new person and is switched on in Settings.
   It changes only what that person sees.
2. With it on, each story shows the rules derived from it.
3. Each rule shows one state: proved, tested, failing or not checked yet.
4. Each rule shows its formal model, in Quint, on request.
5. Before a project's first build a story says "No rules yet. They are
   written when the app is created."
6. With it on, the App tab shows technical detail of each build stage and
   offers a shortcut to “Download app code” in the project export dialog.
7. Rules and models are written by a build's planning stage and by checks,
   never by a person. Advanced mode shows them and edits nothing.
8. With it off, none of this is reachable: not from a menu, and not from an
   address typed by hand.
9. Nothing else programmer-facing exists in the product, with the switch on
   or off.

### Staff

Spec areas: `identity` (who is staff, and the record of what they did),
`billing` (cost against revenue), `models` (reading records). Prototype:
`#staff` and the routes under it in [Product map](#product-map). The console
is outside the customer product and no customer menu leads to it.

1. Staff find a person or a project and see its plan, points used, builds and
   their outcome.
2. Staff open the records and logs of one send or one build by its trace id.
   Before opening a person, project or record, staff enter a reason or edit
   a suggestion. Each opening is recorded with who, when and why, and the person
   can see it in Settings. Activity shows each staff member their own
   200 latest approved openings with the date, target, view and reason.
3. Staff see revenue against model cost, per plan and per person, lowest
   margin first. Cost also lists what each app address keeps and what that
   storage costs a month; the requests, compute time and traffic of built
   apps are not measured yet, and Cost says so.
4. Staff see every build that ended in "Something went wrong", with its trace.
5. Staff take down a shared link, a preview or a published app that was
   reported and breaks the rules, and the owner is told why: by email, and
   in the Share dialog or the App tab where it was. The owner cannot put it
   back; staff can.
6. Staff suspend an account. A suspended person can sign in, read, download
   and pay; nothing new starts until staff reinstate them, and every
   signed-in page says the account is paused and why.
7. Staff keep the list of reserved app names.
8. Staff never send a message, publish or spend points as a customer.

## Plans

The workspace prototype shows the shared Pro and Business plans used by
the production Studio. One subscription covers the workspace's builders.
This separate Design Studio implementation still keeps an individual
wallet for each person under [Billing](../billing/index.md). Its
[prices](../billing/prices.md) use the same point allowances. A workspace
checkout in the prototype is illustrative. Slop supplies the models through
Surplus. Neither checkout offers a discount for bringing a model key.

Pricing features Pro100 and Business200, with the corresponding annual
offers when Yearly is selected. Plan and billing retains the full catalog.

| Monthly points | Pro monthly | Business monthly |
|---:|---:|---:|
| 100 | $25 | $50 |
| 200 | $50 | $100 |
| 400 | $100 | $200 |
| 800 | $200 | $400 |
| 1,200 | $294 | $588 |
| 2,000 | $480 | $960 |
| 3,000 | $705 | $1,410 |
| 4,000 | $920 | $1,840 |
| 5,000 | $1,125 | $2,250 |
| 7,500 | $1,688 | $3,300 |
| 10,000 | $2,250 | $4,300 |

Free retains ten internal credits of monthly usage, displayed as 33.33 points. Annual invoices cost ten times the monthly price and release points monthly. The monthly allocation lasts two months from issue. All annual allocations expire one month after the term. Top-ups buy 50 points for $15 on Pro and $30 on Business and expire after twelve months. Paid points lock at cancellation's effective date and unlock when a plan resumes if still unexpired. Existing cash balances, grandfathered subscriptions and previously opened $25 top-ups retain the original permanent 1.5 credits per dollar.

Sign-in preserves the exact chosen offer. Sign-in and Pricing show its name, full charge and billing interval for review before continuing to Stripe. A change scheduled for renewal keeps the current plan and storage until then, even when the future plan offers more points.

The owner's monthly list price determines storage at each address, including on yearly plans. Free keeps 100 MiB, paid plans under $100 keep 1 GiB, plans from $100 up to $200 keep 5 GiB and plans at $200 or more keep 10 GiB. Grandfathered $20 and $25 subscriptions retain 1 GiB, $100 retains 5 GiB and $200 retains 10 GiB. Free supports Normal generation. Paid plans also support High.

Indexes, user accounts and in-progress Site copies also occupy the address's database. Its storage limit can stop a write before the record limit is reached.

| Choice | Model | Gateway id |
|---|---|---|
| Surplus Normal | GPT-6.2 Sol | `gpt-6.2-sol` |
| Surplus High | GPT-6.3 Astra | `gpt-6.3-astra` |

Both tiers use the trusted provider route and a minimum 50 percent discount. They never fall back to each other. Market prices are estimates; actual buyer microdollars determine the charge. Missing receipts are visibly pending and block more paid work until reconciliation. Failed work and system retries are paid attempts. Direct edits and external GitHub Actions are free of Slop usage charges.

Slop native runners use the authenticated host's `native-fixed-v1` contract
on every platform. Builds cost 6 points (1.8 internal credits) for up to 30
minutes. A device preview costs 1.5 points (0.45 internal credits) for up to
ten minutes including startup. A store submission costs the same for up to
five minutes. The prices apply a 1.8 multiplier to host costs of $1, $0.25
and $0.25. Control reserves
the price displayed before dispatch. It charges once when the host accepts
the attempt, including attempts that later fail or stop early. A refusal
before work releases the hold. If the response is lost, retry the same
request to recover its outcome. The operation binds the checked SHA,
application, project, platform and attempt. A deliberate retry after a
confirmed failure starts a new paid operation. Charges stop at each
operation's fixed price and the host enforces its deadline. Empty and fully
reserved wallets prevent new paid work. GitHub Actions builds and store
uploads remain available without Slop points. A hosted device preview
still costs points on either runner.

## Privacy and records

The privacy page says this in the same plain words.

- **What is kept.** Every message sent to the model, the design and stories that
  went to the model with it, everything the model sent back, how long it took
  and what it used. The same for every call a build makes. Logs of each build
  and of the platform's own parts.
- **Why.** To explain a result when a person asks why it came out as it did,
  to repair failures, to measure what a plan really costs, and to make the
  product better.
- **Where it travels.** Each call passes through surplusintelligence.ai, a
  marketplace that routes it to a model provider. slop.tech uses its trusted
  providers only and asks for content to be kept from the seller of the
  capacity. slop.tech does not promise that no provider keeps anything; the
  marketplace does not offer that promise today.
- **Support requests.** Help emails the question and account reply address to
  help@slop.tech through Cloudflare. To prevent duplicate sends, a receipt
  keeps the submission ID, fingerprint and delivery state for 24 hours.
  The receipt contains no question text.
  Keep passwords and payment details out of support requests.
- **Who can read it.** The person reads their own conversation and versions.
  Staff read records only to help that person or to investigate a failure or
  abuse; each opening is recorded once with its reason, and the person can see the list in
  Settings. Records are not sold.
- **What is masked.** Anything with the form of a card number or a secret key
  is masked in the stored copy.
- **How long.** Records are kept while their project exists. Deleting a
  project deletes them when the 30 days in Deleted end; deleting an account
  deletes its own projects with all their records, while what the person
  sent in a project another owns stays with that project until it is
  deleted. Platform logs are kept 30 days.
- **An app's own users.** The emails and data of the people who use an app
  someone built live only in that app's two stores, one for the preview and
  one for the published app, are deleted with the project, and a user of
  the app can delete themselves and everything they saved in it. The app's
  makers see, download and remove them. To limit sign-in mail, slop.tech
  keeps a keyed digest of each email and network that asked, never the
  email or address itself, for two days.
- **Your name on your app.** The bar at the foot of every public page of an
  app names its maker by the name on their account, as Google or GitHub gave
  it, so anyone who opens the app sees it. Someone with no name on their
  account is left off the bar, and no part of their email is shown.
- **What is never held.** Card numbers stay with Stripe. slop.tech holds no
  password.

## Architecture

Everything runs on Cloudflare, with sandboxes for build work and Stripe for
money. The table says what each need runs on and where it stands today.

| Need | Runs on | Today |
|---|---|---|
| The web app and its API | The control Worker with static assets (`apps/control`, `apps/web`) | Built: one workspace per project, and the web app's own small spec-backed machine (`web`) for selection, the comment queue, a pending send and the undo cursor |
| A project's document: screens, elements, stories, links, versions, conversation | One SQLite Durable Object cell per project | Built: the `design` package keeps the document and its versions, and `chat` the conversation |
| Screen HTML, version snapshots, thumbnails, call-record bodies, build output | R2, addressed by the hash of the content | Bound: call-record bodies are kept there; screens and versions stay in the project's cell, and a card's thumbnail is drawn from its first screen |
| Lists and indexes: projects, shares, plans, the call-record index | D1 | Exists |
| Work that must not delay a reply: writing records, starting builds, email | The control Queue, with a dead-letter queue | Exists: a control message that fails 100 times is kept as a dead letter in control's D1 with why it last failed, which kind of message it is and the space it names; only staff list and resend them, with `pnpm cli queue dead` (`GET /api/v1/queue/dead`, `POST /api/v1/queue/dead/redrive`); the list leaves out what a letter carries, and a staff member reads that only by opening one letter with a reason (`pnpm cli queue dead <id> --why <reason>`, `POST /api/v1/queue/dead/open`), recorded as a staff opening of its space; a resent letter that goes through is forgotten, one that fails again stays, with its new reason, and one whose space was purged is forgotten without running; the purge of a space forgets its letters, and a letter is forgotten a year after it died |
| Model calls | One gateway client in the `models` package, to surplusintelligence.ai's `/v1/chat/completions`, always streamed | Built: every call is recorded with its trace, usage, input and output |
| A build | A build record in `builds`, over the existing `swarm` and `checks` machines | Built: one planner call per build, then helpers in sandboxes, then the checks |
| Build machines | Sandboxes from Boat, each made from the helper image (a Boat saved snapshot named by `BOAT_TASK_IMAGE`, published with `pnpm cli box image`) and running the helper `vc-box task` from `apps/box`; warm spares from `containers`; one machine per check run, made from the same image, whose tests and click-through run under `vc-box app-api`, a local `/_slop/` | Exists; egress narrows to the gateway proxy and package sources, a check machine's to package sources and the repository; no task or check machine is made without the image |
| Build cache | Checks verify each R2 receipt against a successful stage recorded by the project. The Box daemon uses the signed cache gateway when configured. The task image runs checks through Control. | Exists, unseen |
| The apps people build | Workers for Platforms, one script per app and per preview or published; the dispatch Worker routes by address (`apps/dispatch`) | Built: hosting writes each app's routes, dispatch lets an invite-only preview open only with a pass from slop.tech, and it ends every page of a preview or published app with its address and "Report this page". Public pages can also name the app and maker |
| An app's storage and its users' sign-in | A SQLite Durable Object of the dispatch Worker per app address (`AppStore`), at `/_slop/` on the app's own address | Built: four shelves (mine, shared, site, inbox), sign-in by emailed link asked for with a browser-worked puzzle instead of a captcha (an app built before the puzzle keeps tighter limits without one until a version that works it answers, and App guides builders at an unprotected address that answers, suggesting Publish when that would enable protection or Update app when it is the primary action), makers through slop.tech's preview pass, each pass and puzzle taken once, erased by the purge; Postgres and long-running services on Railway are removed |
| Connected domains | Cloudflare for SaaS custom hostnames, with the dispatch Worker as origin | Built |
| Bought domains | A registrar reseller's API, behind one interface | Built: search, buy, renew and move out, paid through Stripe |
| Sign-in | Better Auth on Workers | Exists; device codes and agent sign-in are removed |
| Payments | Stripe Checkout, Customer Portal and signed webhooks | Built: plans and domain orders |
| Email | Cloudflare Email through `@vc/kit` | Sign-in links, invitations, build notices, reminders and Help questions with the signed-in reply address |

```mermaid
flowchart TB
  B[Browser] --> API[Control Worker<br/>web app and API]
  subgraph Cloudflare
    API --- CELL[(Project cell<br/>document · versions · conversation)]
    API --- R2[(R2<br/>screens · snapshots · records · build output)]
    API --- D1[(D1<br/>lists · shares · plans · record index)]
    API --- Q[Queue]
    PROXY[Gateway proxy<br/>inside the control Worker]
    DISP[Dispatch Worker] --> APPS[Apps<br/>preview and published]
  end
  API --> PROXY --> GW[surplusintelligence.ai]
  Q --> BOX[Boat sandboxes<br/>build helpers]
  BOX --> PROXY
  BOX --> R2
  Q --> APPS
  V[Visitor] --> DISP
  API --> STRIPE[Stripe]
  API --> REG[Domain registrar]
```

**The element-id model.** A design is HTML, one document per screen, kept in
R2 by content hash. Every meaningful node carries a stable id. The server
parses each screen into an index of elements (id, screen, kind, label) and is
the only thing that makes ids: a model must keep the id of every element it
does not remove, and the server gives ids to what is new. A story has an id,
its steps have ids, and a link is a pair of a step and an element that exists
only while both ends exist. Comments, links and the "belongs to" line in the
popover all hang off the same ids, which is why a restyle does not lose them.
The canvas is a sandboxed frame; a small script inside it reports the nearest
element id for a hover or click.

**The revision log.** Each project has one append-only log. A revision
records who made it, when, why (a send, a direct edit, a story edit, a
delete, a restore), the changes to design, stories and links, and the hash of
the resulting snapshot. A cursor points at the current revision: Undo and
Redo move the cursor, and a new change after an Undo starts from the cursor.
Because one revision holds both sides, one Undo takes back both. Snapshots
are content-addressed, and that is the cache: Undo, Redo, restore,
thumbnails and the shared view read stored bytes and never call a model.

**One path for model calls.** The `models` package is the only code that
calls a model and the only place a call is recorded. A chat send reserves funds for
each attempt, streams through the gateway and applies one revision on success.
Each attempt settles actual usage even on failure. Missing receipts keep
the reservation open. Build helpers hold no gateway key: their
machines can reach only the proxy, which adds the key, attaches the build's
trace id and records the call.

**Tenancy.** Person → project → preview or published. A restricted preview is
at a different address from the product, so a visitor proves who they are by
signing in to slop.tech and arriving with a one-time pass that dispatch
checks.

## What was removed and why

Removed entirely, not hidden. Advanced mode reveals rules, states, formal
models and technical build detail; it does not bring any of this back.

| Removed | Why |
|---|---|
| Bring your own agent subscriptions and keys; connect your agent | The audience does not have a coding agent. slop.tech supplies the models, through one gateway. |
| The user CLI and the connector | Nothing is installed; everything is in the browser. |
| Start local, continue in the cloud; paired computers | There is no local. |
| Threads, merges, rebases and "what is running" | A person sends a message and sees a change. Builds merge and repair by themselves. |
| The GitHub mirror, clone and repository export | Export gives the person a portable source ZIP. Advanced mode includes a shortcut to it. |
| Deal keys | Plans are four flat prices. A promotion, if wanted, is a Stripe code. |
| Telegram and passkey approvals; the publish approval gate | One person owns a project; nobody is there to be the second approver. Publish is one press with a way back. |
| Secrets and machines settings | A built app gets what it needs without the person naming it. |
| A preview per thread | A project has one preview and one published app. |
| Hidden or fixed per-call billing | Points, top-ups, spending limits and actual provider charges are part of the product. |
| The roles Developer, Billing and Reviewer; organizations with seats | Access is owner, can edit, can view. A team is a list of people and carries no bill. |
| Postgres and long-running services on Railway | They were a hosting choice with a monthly fee. A built app has storage by default. |
| The PRD screen with sections linked to stories | Stories linked to elements replace it, in the same place as the design. |

A staff console remains, for staff, outside the customer product.

Removing these removes their rules from the specs of `chat`, `billing`,
`hosting`, `identity`, `review`, `swarm`, `checks`, `builds` and `projects`,
and removes the areas for agents, handoff, deal keys, approvals and the old
PRD screen. Each area's rewrite names every rule it removes or changes and
proposes the tests that go with them.

## Risks and open questions

| Risk | Effect | What we do |
|---|---|---|
| The model gateway is a marketplace and does not guarantee that a request is served by the model named | A person on High may not be getting GPT-6.3 Astra | Trusted providers only; identify the marketplace alongside model selection; spot-check answers against a direct provider before launch |
| The gateway has no uptime promise, is prepaid, and may drop a model without notice | Sends and builds stop for everyone | Automatic top-up and a low-balance alarm; retain the draft and show any charge confirmed by the provider |
| Margins are unmeasured: trusted-route prices move daily and no real send or build has been costed | A plan may lose money, especially the legacy $20 plan with High | The plan numbers are defaults; measure real sends and builds before the pricing page is final; separate spending ceilings on the chat and build keys |
| Streaming, tool use and prompt caching on the two models are documented by the gateway and untested by us, from Workers in particular | The chat or the build may need another interface | Authenticated test calls on both tier ids before release 1 |
| The planner and helpers have been exercised with service emulators. The full paid build path still needs verification against the live gateway | The App tab has nothing real behind it | A spike that builds a one-story app end to end before release 3 is planned in detail |
| Builds are slow and can fail in ways only a programmer can read | A person waits and then cannot act | Progress, the email, paid repair attempts, "Try again" with a new reservation, and a staff alert on every failed build |
| A model drops or renames element ids | Links and waiting comments break | The server checks every change: an id that vanished without being named as removed triggers one separately paid repair, and otherwise the change is refused as a failed send |
| Undo is shared, so one editor's Undo takes back another's change | Surprise between collaborators | Undo names whose change it took back; Redo and Version history lose nothing |
| Saving a story spends points | A person spends points without meaning to | The button states the cost; "Save only" sits beside it |
| Every prompt and output is stored | The product's largest privacy liability | Masking, deletion with the project or account, recorded staff reads, a plain privacy page approved before launch |
| Each call passes through the marketplace and a provider that slop.tech does not control | A provider could keep content | Trusted providers; the gateway's seller-private setting; no promise of zero retention; ask for a data processing agreement |
| Apps are served under slop.tech, the same registrable domain as the product | A built app could try to read or set the product's cookies, and a page's own script can set a cookie for slop.tech that every other app receives | Host-only session cookies on the product's own host; dispatch strips cookies and sign-in headers and keeps the cookies an app sets in its replies to its own address; before launch slop.tech goes on the Public Suffix List (private section), or apps move to a separate apps domain |
| App names are one global space | Squatting and impersonation | Reserved names, refusal of look-alikes, report and takedown |
| Anyone-with-the-link previews and published apps are open to the internet | Phishing pages on slop.tech addresses; traffic cost with no usage price | Report links, staff takedown, a fair-use ceiling per app watched by staff |
| A restricted preview must know who the visitor is, at an address the product's sign-in cookie does not reach | Restricted previews leak or lock everyone out | The one-time pass in [Architecture](#architecture), specified and tested before previews can be restricted |
| A connected domain without "www" needs a Cloudflare feature sold only on its largest plan | "example.com" cannot be connected | Connect "www.example.com" and forward the bare name; a bought domain works bare |
| Cloudflare's own registrar API is in beta, is not a reseller product, and cannot renew or transfer | Buying a domain cannot ship on it | A registrar with a reseller API (Name.com is the candidate); connect ships first |
| All built apps share one Cloudflare account and its limit of 1,200 API requests in 5 minutes | Many builds at once queue or fail | Queue provisioning calls; ask Cloudflare for platform terms |
| The Stripe twin used in tests is unverified against Stripe, and subscriptions have never run in product code | Billing bugs at launch | Test-mode runs of journeys 8 and 12 against real Stripe before release 2 |
| "So simple my mom could use it" is untested | The product is simple only to its makers | A moderated test of journeys 1 to 3 with five people from the audience before each release; the words rule checked by a lint |

### The owner's calls

Each is written above as fact, with this default, and is the owner's to
change.

| Question | Default in this document |
|---|---|
| Who holds a plan: each person, or a team as one shared pool? | Each person. A team carries no bill. |
| Does the trial value change? | The trial still provides ten internal credits a month, shown as 33.33 points. The number of messages depends on actual usage. |
| May Free build an app? | No. Free covers design, stories, sharing and the prototype. |
| How many points does a payment grant? | The selected plan releases its monthly allocation and each top-up adds 50 points. |
| What does generation cost? | 2.5 times actual Surplus buyer microdollars; no fixed per-tier debit. |
| What do builds use? | Each generation receipt at 2.5x and compute receipt at 1.80x; buttons show estimates. |
| What happens to published apps after a cancellation? | They run to the end of the paid term and then for 30 days with reminders, and are then paused, not deleted. |
| How much does a built app keep for its users? | Preview and published addresses each get 100 MiB on Free. On paid plans, the owner's monthly list price sets each limit even for yearly billing. Each address gets 1 GiB below $100, 5 GiB from $100 to under $200, and 10 GiB at $200 or more. See [Plans](#plans) for grandfathered limits. |

### Defaults this document chose

Not settled by the owner; chosen so the requirements are complete.

| Question | Default |
|---|---|
| Which tiers are offered? | Surplus Normal and Surplus High. |
| Do unused points carry over? | Through their expiry dates. Unused trial points expire when the trial refreshes. |
| Does a reply that only asks a question use points? | Yes, according to its actual provider receipt. |
| Does a stopped build use points? | All provider and machine usage already incurred is paid. |
| How can I sign in? | GitHub, Google, an emailed link or a passkey I already added. |
| What sign-in does a built app give its own users? | A link sent to their email. |
| May a viewer of a shared design read its stories? | Yes. |
| Do stakeholders give a verdict ("Looks good", "Needs changes"), which the code has today? | No: commenting is enough. |
| May staff read the content of records, or only their size and timing? | The content, each reading recorded and shown to the person. |
| How long are platform logs kept? | 30 days. |
| Is there a limit on a published app's traffic? | None shown; a fair-use ceiling watched by staff. |
| Do the plans have names? | Their prices. |
| Is there a direct-provider fallback when the gateway has no trusted provider for a model? | Not at launch. |
| Who can release an app to a store? | The owner confirms a checked package under their publisher account in App → Publish to stores. |

### Unverified about the model gateway

Read from surplusintelligence.ai's documents and public catalog on
2026-12-06; no authenticated call has been made
([research](./research/model-gateway.md)).

- **Model authenticity is not guaranteed.** The marketplace's own terms say
  it cannot guarantee that a request is served by the exact model a seller
  lists, and it has no proof of it.
- **There is no service level.** No uptime commitment, models and providers
  may be removed without notice, and liability is capped at a small sum.
- **Margins are unmeasured.** Prices are a list price times each seller's
  discount, they move constantly, and the large discounts advertised come
  from providers it does not mark trusted.
- Streaming, tool use, usage reporting and prompt caching on these four ids
  are as documented, not as observed.
- Its limits are stated per minute and per key. Nothing is documented about
  concurrency, long requests or use from Cloudflare Workers.
- Reselling needs an agreement its documents mention and do not show. Whether
  a data processing agreement is offered is unclear.
- Sellers and buyers must verify the provider terms for model resale.

### What needs the owner's accounts

| Account | Needed for | Until then |
|---|---|---|
| surplusintelligence.ai: an account, a chat key and a build key with ceilings, a funded balance with automatic top-up, the reseller agreement | Every real model call | Sends and builds run against the model twin; nothing about the real gateway is verified |
| Stripe: live and test keys, the webhook secret, permission to create or read the selected plan’s product, recurring price and scoped Customer Portal configuration | Plans and domain payments | Billing is built and tested against the Stripe twin only |
| Cloudflare: Workers for Platforms and Cloudflare for SaaS on the account, an API token, the slop.tech zone with its wildcard addresses | Previews, published apps, connected domains, deploying the product itself | Hosting is verified offline only |
| Cloudflare R2 with an S3 endpoint in `VC_ENDPOINTS.r2`, the existing bucket in `R2_CACHE_BUCKET` and bucket credentials in `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` | Keeping build results, app bundles and source downloads | Before upgrading, set the previous bucket name explicitly (formerly `vibecloud-cache` by default). The previous `R2_TOKEN` alone cannot sign S3 requests. |
| A domain registrar reseller account with an API and confirmed resale terms | Buying a domain | Connecting a domain ships; buying stops at its tested twin |
| Boat: an API key and webhook secret | Real builds | Builds run against the sandbox twin |
| A sending address for email on slop.tech | Sign-in links, build notices, reminders | Email is tested against its twin |
| Approved privacy and terms text | Opening to the public | Recording is built; the product stays closed |

## Release order

Before release 1: authenticated calls to the gateway on both tiers with
streaming and tool use, and the spike that builds a one-story app through it.
Either can change the plan numbers and the shape of release 3.

1. **Design.** Home, sign-in, Projects, the workspace and chat, the design
   canvas, comments, direct edits, stories and links, versions and Undo, the
   model gateway with records, and the Free allowance. Journeys 1 to 6.
2. **Share and pay.** The Share dialog and shared view for the design, teams
   and People, the paid plans on Stripe, the staff console's person and
   record views. Journeys 7, 8 and 13.
3. **App.** Create app, progress, preview and its sharing, Publish, Go back,
   Update app, Advanced mode, the staff console's cost view. Journeys 9, 10,
   11 and 14.
4. **Domains.** Connect a domain first, then buy one. Journey 12.

### Later

Wanted, in no requirement above, and promised by nothing here.

| What | Area |
|---|---|
| Attach a picture or a file to a message | `chat` |
| See the design at phone and desktop widths side by side | `design` |
| "Make a copy" of a shared design, when its owner allows it | `review` |
| Name a version so it is easy to find again | `design` |
| A promotion code at checkout | `billing` |
| A second model supplier for when the gateway cannot serve | `models` |

## Measures

Targets, to be confirmed against the first measured weeks.

- From pressing Send on a first prompt to a first design on screen: under 60
  seconds at the median.
- A send at Normal returns its change in under 45 seconds at the median.
- Undo, Redo and a direct edit show in under 200 milliseconds.
- In a moderated test, 4 of 5 people from the audience complete journeys 1 to
  3 without help.
- Sends that fail: under 2%. Calls charged for a failed send: none.
- Builds that reach Preview ready with no action from the person: above 90%.
- A first build finishes in under 20 minutes at the median.
- Model calls with a complete record: all of them, checked daily against the
  gateway's own usage list.
- Links with a missing end: none, ever.
- Charges for something the person did not press a priced button for: none.
- Margin on each paid plan after model, hosting and card costs: above 30%,
  once costs are measured.

## Design-first worker configuration

For an independent deployment set the stage's `SLOP_CONTROL_CONFIG` to a JSON
object of strings. Use this worker's own `AUTH_SECRET`, HTTPS `VC_ORIGIN`
and an independent random `PREVIEW_PASS_SECRET`. Keep the main Studio's keys
and databases separate. Add the GitHub App settings in the projects spec to
enable GitHub. Set `ARTIFACTS_API_TOKEN` and a distinct `ARTIFACTS_NAMESPACE`
for internal Git. Use the same Cloudflare account as the deployment.
The stage can provide
`BOAT_API_KEY`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` and a Surplus
buyer key, `SURPLUS_API_KEY`, separately. Use `GATEWAY_CHAT_KEY` or
`GATEWAY_BUILD_KEY` for an independent buyer key on that workload.
Use `VC_ENDPOINTS` as an encoded JSON object for the remaining services.
The deploy step redacts the values and pins keyed services to their
production endpoints.

Set the stage's separate `SLOP_CACHE_CONFIG` JSON object for CacheGateway.
Give it an independent `AUTH_SECRET` for cache tokens, an Ed25519 private
key as `TRUSTED_SIGNING_KEY` and its public key as `TRUSTED_VERIFY_KEY`
using PEM strings or encoded JWK strings. The deploy validates the pair
before creating resources. Keep the cache credentials out of Control,
Dispatch and task containers. A Box daemon needs only its scoped cache
token and the public verification key to restore a trusted proof.

Set `PREVIEW_DOMAIN` to a dedicated domain for tenant apps, such as
`apps.example.net`. Use a different host for Control, such as
`studio.example.net`. Set `CLOUDFLARE_ZONE_ID` to the zone containing the
tenant domain. Configure proxied wildcard DNS and TLS for
`*.apps.example.net` in that zone. Supply a scoped runtime
`CLOUDFLARE_API_TOKEN` for tenant script and asset uploads and route KV
writes. The deployment binds the tenant wildcard route to Dispatch and the
custom Control hostname to Control. It passes the Control origin and the
same preview secret to Dispatch, and, when `CF_EMAIL_TOKEN` is set, the mail
settings Dispatch needs to send an app's sign-in links: the email endpoint,
`CF_EMAIL_TOKEN`, `CF_ACCOUNT_ID` and `EMAIL_FROM`. Dispatch also gains the
`AppStore` Durable Object class, which keeps each app address's saved records
and users, and a sweep every 15 minutes. Never rename or remove the Dispatch
Worker or that class: either erases every app's saved data. The Cloudflare account, dispatch namespace
and route KV namespace come from the resources created for this stage.

Control uses its private R2 binding for checked output, source, call records,
helper logs and cache objects. Each has its own key prefix. Only checked
site files go to the tenant Worker. No R2 access key or HTTP object gateway
is needed. Before sharing a release, open the invite-only preview as an
invited person and as a signed-out visitor, then verify the served version
and a rollback at the published hostname.

## Native packaging and release operations

Use a dedicated runner per OS. Each runner accepts only the configured
organization, project, application ID and target. Before enrollment, test
the publisher's own shell with its normal signing tools. Keep the shell
outside the repository and the results directory. Only checked client
assets go into its fresh `dist` directory. A shell serves them from its own
origin, where an app's `/_slop/` calls cannot reach its address, so control
refuses a native release of a version whose client files call `/_slop/` and
says to share the app's address instead. An exported project cannot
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
   Control verifies `/v1/pricing` before authorizing paid work. Builds,
   previews and submissions require the matching fixed-price budget;
   the host rejects missing, mismatched and over-duration budgets. Each
   request and its fixed-price metering record are committed to SQLite before
   execution, with a whole-operation deadline.
   Preview startup consumes the same ten-minute allowance as viewing.
   A lost response is recovered using the same request identity; never
   replace an uncertain submission with a new identity.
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

### GitHub Actions native publishing

Connect a private repository with an enabled Actions workflow for project
checks. In a checkout of the project, use
`pnpm cli github-actions --directory <project> --json` from this Studio to
install `.github/workflows/slop-native.yml`. Add `--check` to verify its
contents. Commit it on main alongside `.slop/native/publisher.json`, a JSON
object with `environment` (the protected environment name) and `publisherKey`
(the public verification key). Enable required reviewers in that environment
and set its `SLOP_NATIVE_TOOLS_REPOSITORY` variable to a separate trusted
publisher repository containing the pinned Studio CLI. Set
`SLOP_NATIVE_TOOLS_SHA` to its reviewed 40-character commit and
`SLOP_NATIVE_CONTROL_ORIGIN` to the HTTPS origin of Control without a trailing
slash. Allow the workflow to request GitHub identity tokens. Open
**Publish to stores** and confirm that **GitHub Actions** is shown. An unavailable GitHub
workflow cannot fall back to a paid build.

For private tools, put a read-only token scoped to the publisher repository in
the environment secret `SLOP_NATIVE_TOOLS_TOKEN`. The signing job checks out
only these tools. It never runs scripts from the app repository.

1. Keep an Ed25519 private key in PEM format in the protected environment's
   `SLOP_NATIVE_RECEIPT_KEY` secret. The public key in `publisher.json` is the raw
   32-byte Ed25519 public key in standard Base64. Keep the private key
   separate from the Apple, Google, Microsoft and Snap credentials.
2. Put the JSON array of [publisher profiles](#native-packaging-and-release-operations)
   in `SLOP_NATIVE_CONFIG`, one per org, project, application ID and target.
   Each `template` must be a relative path within the publisher checkout.
   The workflow supplies a fresh host configuration and output directory.
   Only paid Slop device hosts need the preview device setting.
3. Commit `.slop/native/provision.sh` in the publisher repository. GitHub runs Bash
   from the publisher checkout with one argument, the target. Have the script stop
   on failures, load only the matching profile, fetch its trusted shell at
   a pinned revision, restore locked dependencies and put its tools on
   `GITHUB_PATH`. Use temporary files with private permissions for keys and
   certificates. Keep credentials out of logs and artifacts. Review the
   provisioner and project commit before granting environment approval.
4. Follow the [target table](#native-packaging-and-release-operations) for
   signing settings, shell files and store credentials. On Mac prepare the
   Keychain, Xcode and Fastlane for `ios`, and the Tauri signing, notarization
   and installer identities for `macos`. On Ubuntu install Android SDK,
   Java and the upload keystore for `android`, or Tauri, AppImage tools,
   Snapcraft and SquashFS for `linux`. On Windows provision Tauri, Windows
   SDK signing tools and authenticated Partner Center CLI for `windows`.
   The runner stages the verified client into the shell itself.
5. Review promptly. The private checked-client link expires 15 minutes
   after issuance. Slop verifies the owner, the active project, the checked
   build, the GitHub connection and the protected environment before
   preparation and again immediately before signing or submitting. Each
   step requires its own GitHub OIDC token and can be approved only once
   on the original GitHub-hosted run.
   If approval, queuing or preparation takes too long,
   start a fresh build. A rerun cannot sign an earlier approval.

Approval covers the immutable artifact, source, app, version and store track.
Revoking access, changing the connection or receiving contradictory evidence
blocks submission. Review the run and reauthorize before retrying.

A store upload remains submitted until confirmed by the publisher. From
the signed GitHub receipt artifact, decode the `payload` JSON and preserve
the operation, run and attempt. Save `native-handoff.json` from the run’s
private `native-handoff-` artifact before GitHub removes it. If the run
ended after authorization and the receipt is missing or expired, use
the saved handoff to prepare `status.json`, even if GitHub reports success.
Verify the outcome in the publisher account before signing any update.
A handoff file alone cannot prove submission. Increase `sequence` to at
least 2, use the current Unix time in milliseconds for `issuedAt`, and
set `status` to `in_review`, `released` or `rejected`. Keep the numeric Snap
revision for promotion. With the receipt key available on the matching
publisher host, run `pnpm cli native --config host.json --reconcile status.json --json`
within five minutes. The command signs the new receipt and posts it back
to Slop. Verify the submission status in Publish to stores.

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
