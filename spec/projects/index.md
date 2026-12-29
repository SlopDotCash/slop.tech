# Projects and repositories

One project's life, from the prompt that starts it to the day its data is
gone. The repository, cache, preview and containers behind it are never the
user's to set up, and what the user makes is always theirs to take away.
Times are whole days.
Why: [PRD, Projects and repositories](../product/prd.md#projects-and-repositories).

## Story: Start a project from a prompt

> As a builder, I want to start a project by typing what I want and nothing
> else, so that I am working on my app before I have thought about a
> repository, a cache or a server.

Before signing in, a visitor can see Chat, Plan, Design, Build and Publish in
motion, see the trial and Pro and Business workspace prices, and explore The Feed, slop.cash and
Sloperator. The examples identify their source revision and separate captured
screens, stories, requirements and check results from live services. Opening
one never creates a project, calls a paid agent or publishes anything. If
the example viewer fails to load, I can reload the same address and return
to the same stage. Neither opening nor reloading an example needs a session
check. Chat searches the imported stories by title, model and file name,
including short terms like CI and AI regardless of case. Following a screen’s
Plan link and returning to Design opens that screen at the same section,
even when several screens share one model. A plan opened directly can show
the first screen for that model.

On a narrow phone, fit the captured app inside Design. In The Feed
the Markets wallet and Chats controls must remain reachable even at
320 pixels. I can switch to full size, scroll and fit the view again
without losing my place or restarting the example. Opening a preview
separately also fits its initial screen. Keep the captured sources intact.

Switching examples and choosing All projects stays in the same tab without
reloading it. The return link moves focus to the examples. A brief,
its selected model and attached files survive the trip even when browser
storage is full. I can return to the gallery while the viewer, its data or
a standalone preview is still loading. A late download never takes me
back into an example. If an example’s data fails to load, retry in place at the
same stage or return to the gallery. When the workspace or primary
preview cannot connect, allow one automatic retry before showing the
failure. A stalled response must finish or time out. Leaving cancels
the download and any retry. Keep manual retry for components and states.
If the viewer script itself cannot
load, offer both a page reload and a way back without a reload.

For release verification with a web build, the guest manifest must list
exactly the workspace, app, prototype and components packs for each
example and the states pack for slop.cash. Require regular, nonempty files
under the expected guest paths, each at most 25 MiB. Match the SHA-256
digest of each pack to the manifest and the size and digest of its
download to the build. Verify the scripts, preloaded modules and
stylesheets that start Studio at the same origin. Without a build,
require a nonempty response of the correct type. With a build,
compare the size and digest of every built script
and stylesheet, including the on-demand sign-in and example viewers.
A missing file or redirect fails the check. With a build, if a download
returns HTTP 200 but its bytes or required content type do not match,
recheck that URL once after a short delay. For a built script or
stylesheet, allow a few seconds for a new release to reach the edge
and ask the cache to revalidate the same URL on that retry. Make no
extra requests for files that matched. Keep the original expected
bytes and type. A second mismatch, including a substituted page, fails
the release. Count the retry in the receipt. Report
a failing Studio asset on the homepage and a failing example download
on its own example link.

In Build, separate the downloadable web preview from a full application
check. Show the latter only for a matching project, repository and source
commit. Include the run link and its receipt in the exported record.
Identify an adapted import, its private preview and simulated connections.
Open the count in Build to see which actions were checked. Group the
observed responses under their plan titles. Describe each checked
action in plain language. Name expected denials and
show the method, route and status. Keep repeat counts. Link each group
to a related story from the same imported revision. From that story,
return to just its checks or to the complete result. Do not mark the
whole story as proved. If several groups link to one story, name each
action separately. For slop.cash, distinguish the public directory,
wallet sign-in challenges, account access and sign-out. Show that a
private preview link alone cannot read account settings. Keep these
checks separate from the repository's own deployment result. Link an
isolated run to its recorded receipt. If a separate hosted attempt ran
out of time, identify it separately and never count it as a pass. An
example without a matching application run has no backend report.
Use the packer revision and verification time of that example. Never
carry a failure description from another commit into this one. List
a deployment that timed out separately from successful source checks.
Match the delivered bytes, component IDs and all archived model files
against the imported build before displaying its evidence.
A successful import does not verify creating the same app from a prompt
or running it in production.

Load the app preview when first requested. Opening Chat, Plan, Build or
Publish directly does not start a hidden app. While exploring a project,
returning to a preview keeps its place. Retrying a failed component
preview leaves the app and its selected screen in place. Switching
projects or leaving the viewer stops outstanding downloads and releases
its saved previews.

The home header has just the brand and the sign-in or workspace action. The
brief is usable immediately, even while the session check is pending or
unavailable. A confirmed session changes Sign in to Open workspace without
moving focus or replacing work in progress. Only the confirmed owner sees
a saved personal draft. Typing, clearing the brief or starting a file upload
before the check finishes leaves that earlier draft and its files intact.
When the same person returns, they can restore the most recent saved draft
or keep their current brief and discard the older drafts. Files stay with
the brief they were added to, even if they finish loading after sign-in.
I can open an example before a file finishes loading. On return, the file
joins my latest text and model choice, even if I edited them during the
read. A different account, a cleared brief or a restored earlier draft
cannot inherit an unfinished file. Start waits for a file still being read.
If a sign-in link or provider redirect could lose my draft, I can return
to edit it first. A passkey in the same page remains available.
If an email link opens in another tab, I can continue from the first tab
with my brief. Signing in from the header keeps the same option.
If the browser cannot save the draft under the confirmed owner, keep it
in the open tab, warn the person and remove the anonymous copy. Returning
to a failed first message with attachments restores it only for the same
owner, submitted prompt and ordered files. The current saved draft supplies
the model choice. Returning through browser history cannot override a later
choice, including a change made on the Start page. Older history entries without
a prompt still require the same owner and ordered files. Missing or changed
files never restore just the text of that message.
A brief keeps its exact indentation and trailing line breaks through sign-in,
the first message and retries. A whitespace-only prompt counts as empty.
Submitting a brief clears only the submitted work, including its model
choice. Even a change to indentation alone keeps the edited draft.
Switching between the first project form and agent setup keeps
the current organization, agent, prompt, files and model together. I can open
the form from either a saved brief or agent setup, even with no prompt.
I can remove and reattach a missing file before sending. Choosing an
agent, making an organization for that agent or returning from a
terminal decision never submits my brief. I can start with Slop without
connecting a personal agent. If I need to create another organization to
continue setup, my agent choice stays with the brief. A late reply cannot erase a change
of model. If I leave Start while a project is launching, confirmation
clears the submitted brief without taking me away from the page I chose.
That change is visible in any open Home, Start or Projects form. If I
already edited the brief, the new version stays in the form.
Signing out or confirming a different account removes the previous
account's drafts and files. A pending launch cannot send another request,
open a project or restore the previous person's brief after that change.
When another tab changes the signed-in account, project creation and the
first message each require the original person’s session. Neither request
can act on behalf of the new account, even in the same organization.
If I leave organization setup or change my saved brief before setup
finishes, my organization can still be created. My earlier brief must
not overwrite the new one or launch a project automatically.
Opening the workspace resolves the first active, unsuspended membership,
including Billing. Starting a project from Home or continuing after sign-in
uses the first such membership allowed to Build. A launch addressed to an
organization stays there. A closed or suspended organization offers
recovery. If I only have Billing access, I can open my workspace or create
an organization to build in. If the memberships cannot be checked, I can
retry before any project is created. Check a newly created organization
before starting from the saved brief. When the membership changes while
Start is open, update the available actions. An unreadable membership
never causes a brief to be submitted to a later workspace. Belonging to
many organizations cannot block a launch. Memberships are considered in
workspace order even when their checks return in a different order.
Close a failed connection before retrying, even if the server leaves
its error response open. When checks run in groups, each gets its full response time once
it starts. Waiting for an earlier group cannot use up that time.
If I leave to explore an example while Slop checks my memberships,
release those connections and keep my brief. Returning does not launch
it. Starting again checks my current access before sending anything.
If the first sign-in check fails, starting my draft checks again. If
sign-in succeeds but access is unavailable, keep the brief visible for retry.

Home, sign-in and Start restore the current person’s whole draft. An old
browser history entry cannot replace the text, attach newer files to an
older prompt or bring back a cleared brief. Returning from terminal
approval or sign-in keeps the organization I explicitly chose.

The Projects link in the sidebar takes me back to the directory. Projects
has one primary brief, including when I have no projects.
I can also start with a name or import a repository. A project card opens
its chat and has a separate settings action. Each inbox entry links to
its project and the decision that needs me.

Projects uses the same brief, model and files as Home. I can add files by
choosing, dropping or pasting them, remove any of them and start with a
file alone. While spending is paused I can still edit or restore the brief
and add or remove files locally. Start and Enter cannot create a project
until spending resumes. Resuming never submits my draft automatically.
Enter starts the project and Shift+Enter adds a line. An empty
submission focuses the brief. A failed submission keeps the brief editable
and shows the problem beside it. If I close the new project or import
dialog while waiting, the response cannot take me away from my current
page or close another dialog. If that request fails, Projects shows the
problem when I return to this organization in the same session. I can
review the original name, repository, prompt and model before retrying.
If the project was created but its first message was refused, I can open
the draft in that project's Chat without creating a second project.

With multiple projects I can filter their names in this organization.
Filtering leaves my brief, Waiting on you and Deleted in view. Clearing
the filter brings back the full list. Switching organizations starts with
the full list for that organization.

A prompt typed before sign-up stays ready to send without retyping it.
Starting in the browser or completing the agent’s project creation
opens the project in its chat with the prompt as the first message.

Owners, Admins, Developers and Billing members can read a project's current
phase by organization and project ID. The result includes those IDs and the
saved name, including a rename. An absent or purged project has no visible
name. Reading never creates a project or returns the prompt or credentials.
The CLI verifies that the exact project is active before changing a Git
remote, including when a previous attempt already created the project.
Opening the project URL while signed out returns the member to that
project's chat after sign-in. A valid linked thread stays selected. First
resolve supported prototype links to their canonical route. Reconstruct the
return path from the validated organization, project and optional thread.
Do not forward a raw query or fragment as a sign-in destination.

### A project is absent, provisioning, active, deleted or purged

A builder is a member whose role may Build in identity's table: an Owner, an
Admin or a Developer. A Billing member may clone but not build, and a
Reviewer, who only comments through a share link, may do neither
([Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else)).
The sweeper is VibeCloud's own and holds no role. A project also knows
whether it was made from a prompt, whether its PRD holds that prompt, how
many stories its first thread wrote there, the name a builder last gave
it, if any, whether its organization's wallet holds money, which it does
from the day the organization is made with its trial credit, whether a goal
is running in it, how many questions and approval requests in it wait for an
answer, and whether closing the organization deleted it.

```quint
import identity as I from "../identity"
type Phase = Absent | Provisioning | Active | Deleted | Purged
type Actor = Owner | Admin | Developer | Billing | Reviewer | Outsider | Sweeper
type Origin = Named | Prompted | Imported
type Export = { repository: bool, data: bool, deployFile: bool, secretNames: bool, otherHosts: bool, made: bool }
type Project = { name: str, phase: Phase, provisioned: int, running: int, goal: bool, waiting: int, mirrored: bool, deployed: bool, serving: bool, funded: bool, daysDeleted: int, byOrganization: bool, exported: Export, keptPrompt: bool, fromPrompt: bool, prdHoldsPrompt: bool, prdStories: int }

pure val initial: Project = {
  name: "", phase: Absent, provisioned: 0, running: 0, goal: false, waiting: 0, mirrored: false, deployed: false, serving: false, funded: true,
  daysDeleted: 0, byOrganization: false,
  exported: { repository: false, data: false, deployFile: false, secretNames: false, otherHosts: false, made: false }, keptPrompt: false,
  fromPrompt: false, prdHoldsPrompt: false, prdStories: 0
}

pure def builds(by: Actor): bool = by == Owner or by == Admin or by == Developer

pure def roleOf(by: Actor): I::Role =
  if (by == Owner) I::Owner else if (by == Admin) I::Admin else if (by == Developer) I::Developer
  else if (by == Billing) I::Billing else if (by == Reviewer) I::Reviewer else I::Outsider
```

### A prompt typed before sign-up is kept, and the person's first project can be made from it with nothing else asked

```quint
pure def canKeepPrompt(p: Project, by: Actor): bool = by == Outsider and p.phase == Absent
pure def keepPrompt(p: Project, by: Actor): Project = { ...p, keptPrompt: true }

pure def sometimesMadeFromKeptPrompt(p: Project): bool = p.phase == Active and p.keptPrompt

pure val eval_witness_sometimesMadeFromKeptPrompt =
  (("keepPrompt", Outsider), ("create", Prompted, Developer),
   ("provision", Developer), ("provision", Developer), ("provision", Developer), ("provision", Developer))
```

### A builder creates a project from a name, a prompt or an existing repository, and nothing else is asked

A public GitHub import takes an owner and repository name or their HTTPS
repository URL. Copy the repository into the project's own storage. Record
the source URL, the default branch and the commit read back from that copy.
Until the copy has a verified commit, show the import problem and next
attempt instead of opening an empty workspace. A local Git import without
a URL supplies its own first push. Once active, check an imported commit
as any push is checked. Retries and restarts keep the importing builder's
original membership. If that membership ended, rejoining cannot authorize
the old check. Keep the membership reference private. The project remembers
whether it was made from a prompt, and its PRD holds nothing yet.

An import can include one optional request for Chat. Without it, open
Build to follow the copy and its checks. Do not start a model turn.
With a request, open Chat and show the first message while the copy runs.
Trim surrounding spaces in a one-line import request. Preserve indentation
and line breaks in a multiline request.
Keep the request on that thread. Do not put it in the project metadata
or replace the repository's requirements. Wait for setup before using the
copied files to draft the plan. Use the verified default branch and commit
for that plan and its first change even if the copy includes a different
develop or main branch. Keep the import check separate from the
first change. A passed import cannot verify that change, or the reverse.
Show an import problem and the next retry in both Chat and Build.
Treat a repository mentioned in an ordinary brief as a reference unless
the builder explicitly chose to import it. Only a repository import
replaces thread progress with the steps for copying and setting up
that repository. Keep the current build steps available when starting
from an ordinary prompt.

```quint
pure def canCreate(p: Project, origin: Origin, by: Actor): bool = builds(by) and p.phase == Absent
pure def create(p: Project, origin: Origin, by: Actor): Project =
  { ...p, phase: Provisioning, fromPrompt: origin == Prompted, prdHoldsPrompt: false, prdStories: 0 }
```

### The repository, cache namespace, preview environment and first container are provisioned one after another, and the project is active once all four are there

The repository comes first, so it is there before anything that needs it.
For hosted projects, confirm the project repository, check the shared cache
gateway, verify access to the preview namespace and check that the Slop
Boat workspace can start a machine. Cache entries are created on demand.
The last step checks capacity without renting a machine before there is
work to do. A failed check holds progress at that step. Retry automatically
with increasing delays, at most a day apart, and show the next attempt in
chat while waiting. Name the step that is waiting. If the last check fails,
explain that Slop will recheck build capacity automatically. Do not ask
the builder to buy more usage or resubmit the project. Log which service held the step and why for the people
who run Slop: the HTTP status, the error code and, from Boat, whether it can
start a machine, needs a checkout or gives a reason it is blocked. Never log
the key or the rest of the answer.

On screen, while a project is provisioning, its card on the projects page and
the header of its chat read "Setting up · N of 4", N being the parts set up
so far. A project made from a prompt shows the prompt as its first message,
and the thread that prompt starts waits, queued, until the project is
active. The composer takes messages meanwhile, and each waits, queued, in the
same way, since no work starts before the project is active. The thread
keeps those messages when the browser disconnects. A later instruction
updates the queued conversation. Only the latest turn goes to the model.
Check the project's state and the organization's permission to work before
calling the model and again before pushing changes. A stopped thread never
resumes just because setup finished. After ten minutes of waiting, keep
the conversation and show the builder how to retry. Settings › Code
shows the clone command from the moment the repository is set up.

```quint
pure val partsNeeded = 4

pure def hasRepository(p: Project): bool = p.provisioned >= 1
pure def whole(p: Project): bool = p.provisioned == partsNeeded

pure def canProvision(p: Project): bool = p.phase == Provisioning
pure def provision(p: Project): Project =
  val made = p.provisioned + 1
  { ...p, provisioned: made, phase: if (made >= partsNeeded) Active else Provisioning }
```

### Provisioning never waits on the member

No provisioning step has a sender or takes an answer: once created, a
project becomes active on its own, and nothing else can become of it on the
way. Provisioning, the end of a piece of work, the passing of days and the
wallet emptying, filling and stopping production are the platform's own and
have no sender.

```quint
pure def leadsToActive(p: Project, later: Project): bool = p.phase == Provisioning implies later.phase == Active

pure val fair_provision = "weak"

pure def stepProvisioningEndsActive(before: Project, after: Project): bool =
  before.phase == Provisioning implies (after.phase == Provisioning or after.phase == Active)
```

### A project still provisioning has a part yet to set up, an active or deleted one has had all four set up, and an absent one has none

The count is of parts that have been set up for the project, not of
containers and previews alive now.

```quint
pure def alwaysPartsFollowPhase(p: Project): bool =
  0 <= p.provisioned and p.provisioned <= partsNeeded and
  (p.phase == Provisioning implies p.provisioned < partsNeeded) and
  ((p.phase == Active or p.phase == Deleted) implies whole(p)) and
  (p.phase == Absent implies p.provisioned == 0)
```

### Only a builder starts work, and only in an active project

```quint
pure def canStartWork(p: Project, by: Actor): bool = builds(by) and p.phase == Active
pure def startWork(p: Project, by: Actor): Project =
  val writesPrd = p.fromPrompt and p.prdStories == 0
  { ...p, running: p.running + 1, prdHoldsPrompt: p.prdHoldsPrompt or writesPrd,
    prdStories: if (writesPrd) 1 else p.prdStories }

pure def lawImportedRequestUsesCopiedSource(by: Actor): bool =
  val pending = create(initial, Imported, by)
  val copied = provision(pending)
  val ready = provision(provision(provision(copied)))
  val working = startWork(ready, by)
  canCreate(initial, Imported, by) implies (
    not(canStartWork(pending, by)) and not(canStartWork(copied, by)) and
    canStartWork(ready, by) and hasRepository(ready) and whole(ready) and
    working.running == 1 and not(working.fromPrompt) and
    not(working.prdHoldsPrompt) and working.prdStories == 0
  )

pure def canFinishWork(p: Project): bool = p.running > 0
pure def finishWork(p: Project): Project = { ...p, running: p.running - 1 }

pure def alwaysOnlyActiveRuns(p: Project): bool = p.running >= 0 and (p.phase != Active implies p.running == 0)
```

### Only a builder starts a goal or asks for an answer, and only in an active project

A goal runs in a project until a builder stops it. A question from an agent
at work for a builder, or a builder's request for an approval, waits in the
project until someone it was sent to answers it.

```quint
pure def canStartGoal(p: Project, by: Actor): bool = builds(by) and p.phase == Active and not(p.goal)
pure def startGoal(p: Project, by: Actor): Project = { ...p, goal: true }

pure def canStopGoal(p: Project, by: Actor): bool = builds(by) and p.goal
pure def stopGoal(p: Project, by: Actor): Project = { ...p, goal: false }

pure def canAsk(p: Project, by: Actor): bool = builds(by) and p.phase == Active
pure def ask(p: Project, by: Actor): Project = { ...p, waiting: p.waiting + 1 }

pure def canAnswer(p: Project): bool = p.waiting > 0
pure def answer(p: Project): Project = { ...p, waiting: p.waiting - 1 }

pure def alwaysOnlyActiveWaits(p: Project): bool =
  p.waiting >= 0 and (p.phase != Active implies (p.waiting == 0 and not(p.goal)))
```

### A project made from a prompt starts with a PRD section holding the prompt and one story, written by its first thread

The story comes with its rules. The first thread writes them as it starts; a
project made from a name or a repository has no such section.

```quint
pure def alwaysPromptedPrdHasOneStory(p: Project): bool =
  (p.prdHoldsPrompt implies p.fromPrompt) and p.prdStories == (if (p.prdHoldsPrompt) 1 else 0)

pure def stepFirstThreadWritesThePrd(before: Project, after: Project): bool =
  (before.fromPrompt and after.running > before.running) implies
    (after.prdHoldsPrompt and after.prdStories == 1)

pure def sometimesPrdFromThePrompt(p: Project): bool = p.prdHoldsPrompt and p.running > 0

pure val eval_witness_sometimesPrdFromThePrompt =
  (("create", Prompted, Developer), ("provision", Developer), ("provision", Developer), ("provision", Developer),
   ("provision", Developer), ("startWork", Developer))
```

### A builder renames an active project, and its addresses, repository and history stay as they were

A rename changes only the project's name. The name remains until the next
rename or the final purge, which clears it. A builder sees Rename beside
the name at the top of the project's settings.

```quint
pure val newNameValues = Set("Recipes", "Recipe box")

pure def canRename(p: Project, newName: str, by: Actor): bool = builds(by) and p.phase == Active and newName != ""
pure def rename(p: Project, newName: str, by: Actor): Project = { ...p, name: newName }

pure def stepRenameChangesOnlyTheName(before: Project, via: str, after: Project): bool =
  (via == "rename" implies after == { ...before, name: after.name }) and
  (after.name != before.name implies (via == "rename" or
    (via == "purge" and before.phase == Deleted and after.phase == Purged and after.name == "")))

pure def sometimesRenamed(p: Project): bool = p.phase == Active and p.name != ""

pure val eval_witness_sometimesRenamed =
  (("create", Named, Developer), ("provision", Developer), ("provision", Developer), ("provision", Developer),
   ("provision", Developer), ("rename", "Recipe box", Developer))
```

### Only an active project that a builder has deployed serves its site

A builder deploys an active project unless its production is stopped for an
empty wallet
([Hosting](../hosting/index.md#while-production-is-stopped-no-deploy-rollback-or-database-restore-runs-and-while-builds-are-paused-nothing-with-a-monthly-fee-starts)).

```quint
pure def productionStopped(p: Project): bool = p.phase == Active and p.deployed and not(p.serving)

pure def canDeploy(p: Project, by: Actor): bool = builds(by) and p.phase == Active and not(productionStopped(p))
pure def deploy(p: Project, by: Actor): Project = { ...p, deployed: true, serving: true }

pure def alwaysOnlyActiveServes(p: Project): bool = p.serving implies (p.phase == Active and p.deployed)
```

### The wallet empties and fills again in Billing, production stops after the wallet has been empty 72 hours, and a top-up brings it back

Whether the organization's wallet holds money is
[Billing](../billing/index.md#production-stays-up-until-the-wallet-is-empty-and-for-72-hours-after-then-stops)'s,
and so is the timing: production keeps serving through the 72 hours after
the wallet empties, then stops. When the wallet holds money again, an active
deployed project serves its site again.

```quint
pure def canEmptyWallet(p: Project): bool = p.funded and p.phase != Purged
pure def emptyWallet(p: Project): Project = { ...p, funded: false }

pure def canFillWallet(p: Project): bool = not(p.funded) and p.phase != Purged
pure def fillWallet(p: Project): Project = { ...p, funded: true, serving: p.phase == Active and p.deployed }

pure def canStopProduction(p: Project): bool = p.phase == Active and p.serving and not(p.funded)
pure def stopProduction(p: Project): Project = { ...p, serving: false }
```

### A project is deployed only once it has been active

Discovered by the proof: without it, a project still provisioning could
count as deployed, and become active with its production stopped while the
wallet holds money.

```quint
pure def alwaysDeployedOnlyOnceActive(p: Project): bool =
  (p.phase == Absent or p.phase == Provisioning) implies not(p.deployed)
```

### A deployed active project's production is stopped only while the wallet is empty

```quint
pure def alwaysStoppedOnlyForAnEmptyWallet(p: Project): bool = productionStopped(p) implies not(p.funded)
```

### Only a top-up brings an active project's stopped production back

A deploy does not, and a project restored with its wallet empty waits for the
top-up too.

```quint
pure def stepOnlyATopUpRestartsProduction(before: Project, via: str, after: Project): bool =
  (productionStopped(before) and after.serving) implies via == "fillWallet"
```

### A project created from a name or a prompt alone can be at work

```quint
pure def sometimesAtWork(p: Project): bool = p.phase == Active and p.running > 0
```

## Story: Keep my work mine

> As a builder, I want to clone, mirror and export my project whenever I
> choose, and an Owner or Admin to delete it when we are done with it, so
> that nothing I make is locked inside VibeCloud.

On screen, cloning, the mirror and the export are in the project's settings
under Code, where the mirror is labeled "Sync to GitHub", and deleting is
under Delete, which only an Owner or Admin sees. An Owner or Admin restores
a deleted project from the deleted projects listed on the projects page,
which only they see, whether a person deleted it or VibeCloud did because its
production stayed stopped for an empty wallet.

In **Code → History**, members with clone access can read a pushed branch,
the full revision IDs, the authors, dates and subjects, and compare an older
commit with the current tip. A builder can undo a commit or restore that
version in a [new review thread](../chat/). Undo reverses the chosen commit,
keeping independent later edits. For a merge, it reverses the change against
its first parent. Restore uses the entire selected tree. The comparison names
the branch, the exact tip, the selected commit and the resulting tree. If the
tip moved or Git cannot apply the inverse cleanly, compare again. Recovery
leaves the original branch and every intervening commit intact. A later
undo of the recovery commit redoes the change.

### A member can clone the repository from the moment it is set up until the project is purged

Nobody else can: a member is anyone whose role may Clone in
[Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else),
an Owner, an Admin, a Developer or a Billing member, and a Reviewer may not.
Git over HTTPS proves who the person is with their VibeCloud sign-in, through
the `slop` CLI's git credential helper, which signs in by a device code
as an agent's computer does
([Handoff](../handoff/index.md#sign-in-from-a-terminal-shows-a-device-code-and-only-the-person-confirms-it)).
No password or token is shown or typed. Git credentials are scoped to the
configured host and protocol. Outside a configured loopback development
origin, pushes and credential requests require HTTPS. The credential works only while its
person is a member whose role may clone, and ends when they are removed,
leave, lose that role or delete their account. A push from the CLI goes
through the same credential, and only a builder's is taken.
The Git gateway checks membership before revealing repository availability.
An authorized caller receives 404 until the repository is set up and again
after purge. During the retention period a deleted repository still accepts
clones. A push to a retained repository returns 409.

When Git needs a call to the repository provider, reserve the account,
organization and person allowances together. A person shares their
allowance with their agents across organizations. For the final slot in
a fixed window, only one concurrent call can proceed. A refusal consumes
no allowance. Return 503 and the seconds to wait until the last applicable
limit or provider hold expires, rounded up. The next window opens at
its exact boundary. A shorter hold cannot replace a longer one.

```quint
pure def mayClone(by: Actor): bool = by == Owner or by == Admin or by == Developer or by == Billing
pure def lawMayCloneMatchesIdentity(by: Actor): bool = mayClone(by) iff I::may(roleOf(by), I::Clone)
pure def canCloneRepository(p: Project, by: Actor): bool = mayClone(by) and hasRepository(p)
pure def cloneRepository(p: Project, by: Actor): Project = p

pure def alwaysCloneWindow(p: Project): bool =
  ((p.phase == Active or p.phase == Deleted or (p.phase == Provisioning and hasRepository(p))) implies
    canCloneRepository(p, Billing)) and
  ((p.phase == Absent or p.phase == Purged) implies not(canCloneRepository(p, Billing))) and
  not(canCloneRepository(p, Reviewer)) and not(canCloneRepository(p, Outsider))
```

### A builder turns the mirror to their own GitHub on and off, and a mirrored project is reviewed there

The default is Slop's private Git, checks, artifact hosting and releases.
After connection, an Owner or Admin can download the same checks and
native workflow files offered by the CLI from Code settings, commit the
selected files to .github/workflows on main and choose GitHub Actions for
subsequent revisions. The server verifies the installation, private
repository, active workflow, and current connection before recording
the runner selection against that connection. At selection and dispatch,
each selected workflow at the current main SHA must match the file
supplied by Slop. Native builds additionally
require a protected GitHub environment and a publisher verification key.
Missing native setup blocks those builds. Revocation, changed bindings and
unavailable workflows stop external runs without silently starting paid work.
Switching off synchronization clears the runner binding. A signed main push
brings the exact accepted commit back. Thread checks publish their branch
before dispatch. GitHub CI does not reserve a Slop runner or debit the wallet.
Hosting, model calls and explicitly requested Slop machines remain metered.

VibeCloud reports on the pull request there as a check; without a mirror a
change is reviewed in VibeCloud. A mirror needs a repository to mirror.

Turning on Sync to GitHub asks for a GitHub repository, as account/name. If
none of that name exists, VibeCloud creates it, private, under the account
where the GitHub App is installed. An existing repository is taken only if it
is empty. VibeCloud refuses one the GitHub App cannot reach, saying "The
GitHub App can't reach tidewater/x. Add it on GitHub.", and one that already
has history, saying "tidewater/x already has history. Choose an empty or new
repository.", and the mirror stays off. A branch or a tag counts as
history. Before reserving an existing destination for the first time,
check both under the builder's verified grant. If the repository has
history or either listing is unavailable, keep accepting internal pushes,
leave the source untouched and let the builder choose another repository
without canceling. Do not start a machine for this refusal. For a retry
of a reserved copy, verify the original repository and the expected refs
instead of treating the copy itself as unrelated history.

Code settings starts installation and repository selection through the GitHub
App. Configure the app ID (`GITHUB_APP_ID`), its PKCS#8 signing key
(`GITHUB_APP_PRIVATE_KEY`), separate App OAuth client credentials
(`GITHUB_APP_CLIENT_ID`, `GITHUB_APP_CLIENT_SECRET`) and canonical `VC_ORIGIN`.
The App setup URL and OAuth callback are `/api/v1/github/callback` on that
origin. Grant contents, workflows, pull requests, statuses, checks, Actions and repository
administration write permissions; administration is requested only for setup.
Self-service does not use a static per-project installation map.

The ten-minute one-use OAuth state binds the signed-in builder, project,
destination, connection epoch and uninterrupted membership. An earlier
authorization cannot restore a disconnected or revoked mirror, even if
an OAuth exchange finishes after the change. An installation callback alone does
not authorize anything: exchange the OAuth code server-side and enumerate that
user's installations of this App. Verify administration of the private repository
and its installation with GitHub. Never trust an installation ID, owner, repository
ID, access token or API endpoint supplied by a client. A new repository requires
an installation covering all repositories of the verified account; create it
private without generated history under the user's verified grant. Persist the
immutable repository ID, installation, connection epoch and builder proof in D1.
A repository cannot be active in two projects. Duplicate successful callbacks
return to settings without exchanging the code or copying refs twice. A failed
or concurrent callback cannot replay the OAuth code; retry an authorized copy
from Code settings. Canceling a pending connection invalidates unfinished OAuth callbacks,
clears its setup reservation and rotates any reserved gateway epoch,
without deleting either repository. Only a builder may cancel a live authorization
or an unfinished copy in an active project. Check for a pending or claimed OAuth
request, a selected connection or a setup reservation on the server. A client
claim is not evidence. With neither a mirror nor pending setup, refuse the
disconnect. Cancellation alone sends no mirror change.
Bind a disconnect request to the builder, project, current connection and
open authorization requests before changing the project. If the response
is lost, retrying the same request finishes only that cleanup and returns
the original success. It must leave any later authorization or replacement
connection alone. A new request checks the current state again.
API and emulator origins come only from trusted provider
configuration. Repository renames, deletion and recreation cannot substitute a
repository under an existing binding.

Public repository write credentials are encrypted, expire after ten minutes,
and point to Slop's Git gateway, where repository-token pushes allow up to
32 MiB (or the configured larger limit) and ordinary pushes retain the smaller
edge limit. They carry the project, source epoch and
membership tenure; the gateway reauthenticates the original credential and
rechecks membership on every request. On takeover, reject previously issued
credentials, stop admitting writes and wait for admitted writes to finish.
Slop retains the internal repository. Initialize main from the existing default
branch, or create an initial empty commit when no source exists, preserving all
other branches and tags. After takeover GitHub owns main: ordinary gateway
writes cannot change main. Only the verified inbound synchronization can update
it, using a compare-and-swap fast-forward. Internal thread writes remain available.

The control worker signs a fresh installation token request for each operation
and targets the immutable repository ID and required permissions. The internal
connection API resolves the active repo, installation and epoch, and issues
repository-scoped read, synchronization, checks or Actions tokens with GitHub's
expiry. Recheck the same epoch after token issuance; never return these tokens
to public clients. Connection resolution and checks/Actions token issuance
require active membership and source authority, without a Slop infrastructure
budget gate; the caller selects paid Slop execution or free external execution.
Boat synchronization checks infrastructure admission before starting its box.
Validate the request and reserve the destination
and a SHA-256 digest of all branch and tag names and object IDs in the
project cell before creating the repository or copying code. A competing
destination waits for the pending setup. If confirmation is lost, retry
the same destination. Accept an existing copy only when every remote ref
matches that reservation. Confirm every ref before showing the mirror as
enabled and open reviews for outstanding thread branches. Sync only the branch under check before running
project code, with a non-forcing atomic push. Open a pull request for a
changed thread against main when main exists and report check results on
the revision. Bind each confirmed connection to the builder who enabled it
and that uninterrupted period of membership. Keep the membership credential
private. Recheck the builder's access and the project's eligibility for work
before pushing or accepting changes. A missing grant, lost access, inaccessible
repository or diverged history stops synchronization. Independent local checks
still run.

Subscribe the GitHub App to pushes, pull requests, installation changes and
repository access changes at `/hooks/github`, with
`GITHUB_WEBHOOK_SECRET` shared by the App and the control worker. For a
signed push to main or merge of a mirrored thread into main, verify the immutable repository ID, installation,
unique project mapping and active mirror before accepting it into the
control queue. Record which connection accepted the merge. At delivery
recheck that same connection and verify the private repository, merged thread
head when applicable and current GitHub main using read access. Recheck access after
verification and after obtaining write access. Update local main only if
it still points at the exact commit used for verification. Ignore disconnected
projects and stale deliveries even if the mirror was reconnected or the
builder rejoined. Advance local main only by fast-forward and schedule the
same checks as a local push under the verified builder. A build also rechecks
its requester and project after mirror lookup and before checkout.
Close the corresponding chat review only if it
still points to the merged thread commit. A retry confirms the same commit without duplicating
work. Redeliver a failed webhook after restoring access or resolving a
divergence. A merge alone does not publish the app. Removed repositories and
suspended or deleted installations revoke the connection. Missing GitHub access
fails closed; it never silently makes Slop authoritative. Moving back to Slop
first reconciles all reachable GitHub branches and tags atomically, refusing
divergent branches or changed tags and preserving additional Slop refs, then rotates the connection epoch and
restores internal writes. If the original builder lost their membership or the
installation was revoked, a currently authorized builder can explicitly choose
the retained Slop copy; do not claim inaccessible GitHub changes were copied.

```quint
type Surface = InVibeCloud | OnGitHub
type Target = NewRepository | EmptyRepository | HasHistory | Unreachable

pure def takesMirror(target: Target): bool = target == NewRepository or target == EmptyRepository

pure def canStartMirror(p: Project, target: Target, by: Actor): bool =
  builds(by) and p.phase == Active and not(p.mirrored) and takesMirror(target)
pure def startMirror(p: Project, target: Target, by: Actor): Project = { ...p, mirrored: true }

pure def canChooseRunner(p: Project, by: Actor): bool =
  (by == Owner or by == Admin) and p.phase == Active and p.mirrored
pure def chooseRunner(p: Project, by: Actor): Project = p

pure def mayCancelSetup(p: Project, by: Actor, pending: bool): bool =
  builds(by) and p.phase == Active and not(p.mirrored) and pending

pure def canStopMirror(p: Project, by: Actor): bool = builds(by) and p.phase == Active and p.mirrored
pure def stopMirror(p: Project, by: Actor): Project = { ...p, mirrored: false }

pure def lawMirrorCancellationRequiresPending(p: Project, by: Actor, pending: bool): bool =
  (mayCancelSetup(p, by, pending) implies (pending and not(canStopMirror(p, by)))) and
  ((canStopMirror(p, by) or mayCancelSetup(p, by, pending)) iff
    (builds(by) and p.phase == Active and (p.mirrored or pending)))

pure def reviewSurface(p: Project): Surface = if (p.mirrored) OnGitHub else InVibeCloud

pure def alwaysMirrorNeedsRepository(p: Project): bool = p.mirrored implies hasRepository(p)
```

### A builder can export an active project whenever they ask

The default source archive includes every pushed branch and tag, the
selected files and the checksum manifest. It uses the repository's clone
operation and omits all hosted resources. This option remains available
if an expected data snapshot cannot be verified. Only the Owner can
request or download a complete project archive with production resources.
Only this complete archive records the export on the project.
Neither the mirror nor running work stands in the way.
Offer the live commit by default and otherwise the newest pushed main, or
the first pushed branch before main exists. Warn that the archive can
contain production data. Remind the builder to push pending device edits.
Bind each download to its requesting browser account or CLI grant.
Gate it again on the same person's current access, the active
project, the signed artifact identifier, its expiration and the verified
size and SHA-256 digest. Expire the link after ten minutes.

Reserve each export before starting a sandbox. The request belongs to one
project and browser account or CLI grant, and fixes the selected revision
and source or complete scope. Remember that choice for 24 hours. A retry
after a lost response uses the same request key. When the builder returns
to History or reloads in the same tab, offer to resume each unfinished
export or recover its download until expiration. Keep an explicitly
selected revision in the History URL until the builder chooses the default. Keep the request key,
revision and expiry in tab storage for this person, organization, project,
revision choice and scope. Never store a signed link there. A newer release
does not change the original choice. Show the saved revision when it differs
from the current choice. Reopening History never starts compute. Resume
requires the same account or CLI grant and request key as the original
request. Recheck permissions on every resume. If access is denied, keep
the pending request for its original account until expiry and withhold the
download. While preparation is running, a duplicate waits or reports that
work is in progress. Replay the
same verified receipt without another sandbox or a later expiration.
Reject a changed selection under the same key. After expiration or an
interrupted preparation with an unknown outcome, ask for a new export.

```quint
pure def canExportProject(p: Project, by: Actor): bool = by == Owner and p.phase == Active
pure def exportProject(p: Project, by: Actor): Project =
  { ...p, exported: { repository: true, data: true, deployFile: true, secretNames: true, otherHosts: true, made: true } }
```

### An export holds the repository, the data, the secrets' names, what needs another host and a deploy file, and leaves none of them out

The repository comes with every pushed branch and tag in a verified Git
bundle, plus the selected source tree and a manifest with the commit,
capture time, file sizes and SHA-256 digests. Mark unprovisioned resources
explicitly. A static site with no managed data needs no dump. Never invent
a dump for a provisioned resource. A shipped backend needs a verified
database snapshot and, if it uses object storage, a file snapshot as
well. A later version can stop using the data without deleting it. Keep
requiring those snapshots while that earlier release is retained.
If an expected snapshot, repository or
deployment file cannot be verified, identify what failed and withhold the
download until a successful retry. The data is a snapshot of
production taken when the export is made: each SQLite database as a SQL
dump, each Postgres database as a `pg_dump` file, and each file store as its
files under `data/`. The secrets come by name only, in `.env.example`, and
never with their values, which are never shown again. Postgres and the
long-running services, which VibeCloud runs on Railway and Cloudflare cannot
host, are listed in the export's README as needing a host of the person's
own, each with its Dockerfile or dump and the secret its address goes in.

The deploy file is an `alchemy.run.ts` that deploys to the member's own
Cloudflare account, with their own Cloudflare credentials and none of
VibeCloud's, and keeps its state in that account. It creates each database
and file store there and loads the snapshot into them on its first deploy.
It stops, naming what is missing, until every secret in `.env.example` is set,
the addresses of the other hosts included.

```quint
pure def alwaysExportWhole(p: Project): bool =
  p.exported.made implies
    (p.exported.repository and p.exported.data and p.exported.deployFile and p.exported.secretNames and p.exported.otherHosts)
```

### An Owner or Admin deletes an active project, which stops everything it runs at once and keeps its repository, its data and its mirror setting

A Developer cannot delete a project. Deleting is the Owner's or Admin's own
passkey step when deletions are on their approval list, as they are by
default, and nobody else approves it for them
([Approvals](../approvals/index.md#a-persons-own-risky-action-on-the-approval-list-goes-ahead-only-after-their-passkey-in-a-session)).

Everything it runs is its work, its goal and what waits on an answer.
Deleting closes each working thread as Close without merging does and keeps
its branch; the thread shows "Stopped: project deleted" in Done. The
project's goal stops, and its open questions and approval requests end
unanswered for everyone they were sent to. Deleting stops serving the site
and ends the charging of the project's monthly fees, for its domains, its
Postgres and its services, at once ([Billing](../billing/)); the delete
dialog says "Monthly fees stop." Its domains, data and secrets are kept,
unserved, until the purge ([Hosting](../hosting/)). Its client share link
stops opening and shows "This link has ended", letting nothing in
([Review](../review/)).

Deletion applies to every thread in this project, including those opened
from a plan or design review. A thread registered late still receives the
decision. A deleted project accepts no new work. Restoring the project does
not revive work queued before restoration, including delayed builds.
A delayed copy of that decision cannot stop work started after restoration.
The current mirror setting reaches both existing and newly opened threads.

```quint
pure def chargesMonthlyFees(p: Project): bool = p.phase == Active and not(productionStopped(p))

pure def canRemove(p: Project, by: Actor): bool = (by == Owner or by == Admin) and p.phase == Active
pure def remove(p: Project, by: Actor): Project =
  { ...p, phase: Deleted, running: 0, goal: false, waiting: 0, serving: false, daysDeleted: 0, byOrganization: false }

pure def stepDeletingStopsEverything(before: Project, after: Project): bool =
  (before.phase == Active and after.phase == Deleted) implies
    (after.running == 0 and not(after.goal) and after.waiting == 0 and not(after.serving) and whole(after) and
     after.mirrored == before.mirrored and after.daysDeleted == 0 and not(chargesMonthlyFees(after)))
```

### Closing the organization deletes each of its projects at once, and each is kept 30 days as any deleted project is

Only an Owner closes the organization. A project still provisioning
becomes active first, since provisioning never waits. The project remembers
that closing deleted it. A project registered late takes the latest decision
when it becomes active. A failed delivery to one project cannot prevent
delivery to the others. Ignore decisions older than the last one applied.
During retention a production address stopped by organization closure
returns 503. A project deleted independently stays unavailable with 404.
Neither permits a preview. When a new owner closure supersedes an
undelivered restore, restart retention at that new decision without
reactivating the project. A duplicate closure cannot restart retention.

```quint
pure val retentionDays = 30

pure def canRemoveWithOrganization(p: Project, by: Actor): bool =
  by == Owner and (p.phase == Active or (p.phase == Deleted and p.byOrganization and p.daysDeleted < retentionDays))
pure def removeWithOrganization(p: Project, by: Actor): Project = { ...remove(p, by), byOrganization: true }

pure def stepOrganizationOwnsDeletion(before: Project, via: str, after: Project): bool =
  (before.phase == Active and after.phase == Deleted) implies
    (after.byOrganization iff via == "removeWithOrganization")

pure val eval_witness_canRemoveWithOrganization =
  (("create", Named, Owner), ("provision", Owner), ("provision", Owner), ("provision", Owner), ("provision", Owner),
   ("removeWithOrganization", Owner))
```

### VibeCloud deletes a project whose production stayed stopped for an empty wallet for 30 days, and keeps it 30 days as any deleted project

Billing counts the 30 days from the day production stopped
([Billing](../billing/index.md#stopped-production-is-kept-for-30-days-a-top-up-in-that-time-brings-it-back-and-after-that-the-project-is-deleted)),
and the sweeper then deletes the project as a person's deletion would: it
stops everything the project runs and keeps its repository, its data and its
mirror setting. After that a top-up alone does not bring it back; an Owner
or Admin restores it.

```quint
pure def canDeleteStoppedProduction(p: Project, by: Actor): bool =
  by == Sweeper and productionStopped(p) and not(p.funded)
pure def deleteStoppedProduction(p: Project, by: Actor): Project = remove(p, by)

pure def sometimesDeletedForAnEmptyWallet(p: Project): bool = p.phase == Deleted and p.deployed and not(p.funded)

pure val eval_witness_sometimesDeletedForAnEmptyWallet =
  (("create", Named, Developer), ("provision", Developer), ("provision", Developer), ("provision", Developer),
   ("provision", Developer), ("deploy", Developer), ("emptyWallet", Sweeper), ("stopProduction", Sweeper),
   ("deleteStoppedProduction", Sweeper))
```

### A deleted project's repository, data and mirror setting are kept for 30 days, unchanged until the purge

Only the purge ever takes a part away. Count 30 full days from the recorded
deletion, or from the owner's decision when the organization closes.
A sweep can check the deadline but cannot add elapsed days. A delayed
delivery, retry or restart cannot reset the deadline. A project deleted
with its organization counts only the first 29 days locally. It keeps
the project recoverable until the workspace confirms its own purge.
A timely restore still applies if it arrives after day 30. Projects
deleted independently use the full 30-day local clock.

```quint
pure val daysValues = Set(1, 10, 30)

pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def localRetention(p: Project): int = if (p.byOrganization) retentionDays - 1 else retentionDays
pure def canElapse(p: Project, days: int): bool =
  days > 0 and p.phase == Deleted and (not(p.byOrganization) or p.daysDeleted < localRetention(p))
pure def elapse(p: Project, days: int): Project =
  { ...p, daysDeleted: atMost(p.daysDeleted + days, localRetention(p)) }

pure def alwaysDaysWithinRetention(p: Project): bool = 0 <= p.daysDeleted and p.daysDeleted <= retentionDays

pure def stepKeptUntilPurged(before: Project, after: Project): bool =
  (after.provisioned < before.provisioned implies after.phase == Purged) and
  ((before.phase == Deleted and after.phase != Purged) implies
    (after.provisioned == before.provisioned and after.mirrored == before.mirrored))
```

### An Owner or an Admin restores a deleted project within 30 days, and it comes back whole

A Developer cannot restore a project, as they cannot delete one. Whole is
every part set up and the mirror setting as it was. A deployed site is
served again at once if the organization's wallet holds money, else with the
next top-up
([Billing](../billing/index.md#stopped-production-is-kept-for-30-days-a-top-up-in-that-time-brings-it-back-and-after-that-the-project-is-deleted)).
A container that ended in the meantime is made again when work arrives.
Its monthly fees are charged again from the restore, as long as its
production is not stopped, and its client share link opens again if it is
on and has not expired.
Restoring starts nothing: the threads deleting closed come back in Done with
their branches, and no goal runs and nothing waits on an answer until a
builder starts it. A project that closing the organization deleted comes
back only with the organization.

```quint
pure def canRestore(p: Project, by: Actor): bool =
  (by == Owner or by == Admin) and p.phase == Deleted and p.daysDeleted < retentionDays and not(p.byOrganization)
pure def restore(p: Project, by: Actor): Project =
  { ...p, phase: Active, serving: p.deployed and p.funded, byOrganization: false }

pure def stepRestoredWhole(before: Project, after: Project): bool =
  (before.phase == Deleted and after.phase == Active) implies
    (before.daysDeleted < retentionDays and whole(after) and after.mirrored == before.mirrored and
     after.serving == (before.deployed and before.funded) and
     after.running == 0 and not(after.goal) and after.waiting == 0 and not(after.byOrganization) and
     chargesMonthlyFees(after) == not(productionStopped(after)))
```

### Restoring the organization restores each project its closing deleted, whole, and no other

Only an Owner restores the organization
([Identity](../identity/index.md#only-an-owner-closes-or-restores-the-organization)),
within the same 30 days. Each project comes back as an Owner's or Admin's
restore brings one back. A project a person or the sweeper deleted stays
deleted.

```quint
pure def canRestoreWithOrganization(p: Project, by: Actor): bool =
  by == Owner and p.phase == Deleted and p.byOrganization and p.daysDeleted < retentionDays
pure def restoreWithOrganization(p: Project, by: Actor): Project = restore(p, by)

pure def stepRestoresOnlyWhatClosingDeleted(before: Project, via: str, after: Project): bool =
  via == "restoreWithOrganization" implies (before.byOrganization and before.phase == Deleted)

pure def sometimesRestoredWithOrganization(p: Project): bool = p.phase == Active and p.daysDeleted > 0 and p.deployed

pure val eval_witness_sometimesRestoredWithOrganization =
  (("create", Named, Owner), ("provision", Owner), ("provision", Owner), ("provision", Owner), ("provision", Owner),
   ("deploy", Owner), ("removeWithOrganization", Owner), ("elapse", 10, Owner), ("restoreWithOrganization", Owner))
```

### After 30 days the sweeper purges a deleted project, and a purged project is gone for ever

Keep only the project's identity and final state so retries cannot recreate
it. Clear its name, prompt, plans, reviews, stored work, unsent instructions
and old responses. Billing and audit records remain. From the moment the
purge takes effect, a saved address, a live subscription or a replay of an
earlier command cannot return the work.

Erase every registered thread of this project, including one reported late.
Deliver the purge again to unavailable threads, even after a restart. Keep
trying to delete the repository and stored files until they are gone.
Once the project can no longer serve, release its custom hostnames. Retry
an interrupted release after a restart. A late verification cannot reclaim
the name. Releasing a hostname does not cancel the domain registration.
After permanent removal, wait for pending Worker uploads to finish or
expire. Remove each verified Worker, including unpublished previews, and
retry until the provider confirms it is gone. Match the dispatch account,
namespace, organization, project, script name, revision and any recorded
provider receipt. Leave older or conflicting Workers alone when ownership
cannot be verified. A shared commit alone never proves ownership.
Neither cleanup nor a duplicate delivery may affect another project.
A project purged by an earlier release without completing this cleanup
finishes erasure when it next opens, before any stored reply is served.
An export already saved by the owner stays with the owner. The project
clears its own export record.

```quint
pure def canConfirmOrganizationPurge(p: Project, by: Actor): bool =
  by == Sweeper and p.phase == Deleted and p.byOrganization and p.daysDeleted < retentionDays
pure def confirmOrganizationPurge(p: Project, by: Actor): Project =
  { ...p, daysDeleted: retentionDays }

pure def stepWorkspaceConfirmsDeadline(before: Project, via: str, after: Project): bool =
  (before.phase == Deleted and before.byOrganization and before.daysDeleted < retentionDays and
    after.daysDeleted >= retentionDays) implies via == "confirmOrganizationPurge"

pure val eval_witness_canConfirmOrganizationPurge =
  (("create", Named, Owner), ("provision", Owner), ("provision", Owner), ("provision", Owner), ("provision", Owner),
   ("removeWithOrganization", Owner), ("elapse", 30, Sweeper), ("confirmOrganizationPurge", Sweeper))

pure def canPurge(p: Project, by: Actor): bool =
  by == Sweeper and p.phase == Deleted and p.daysDeleted >= retentionDays
pure def purge(p: Project, by: Actor): Project =
  { ...initial, phase: Purged, funded: false, daysDeleted: retentionDays }

pure def alwaysPurgedAfterRetention(p: Project): bool =
  p.phase == Purged implies (p.daysDeleted >= retentionDays and p.provisioned == 0 and not(p.mirrored)
    and p.name == "" and not(p.keptPrompt) and not(p.fromPrompt) and not(p.prdHoldsPrompt)
    and p.prdStories == 0 and not(p.exported.made) and not(p.deployed))

pure def stepPurgedIsForEver(before: Project, after: Project): bool = before.phase == Purged implies after == before

pure def leadsToPurged(p: Project, later: Project): bool =
  (p.phase == Deleted and p.daysDeleted >= retentionDays) implies later.phase == Purged

pure val fair_purge = "weak"
```

### A deleted project can come back with its mirror, and one left alone after an export is purged

```quint
pure def sometimesRestored(p: Project): bool = p.phase == Active and p.daysDeleted > 0 and p.mirrored

pure def sometimesPurged(p: Project): bool =
  p.phase == Purged and p.daysDeleted == retentionDays and p.exported == initial.exported

pure val eval_witness_sometimesRestored =
  (("create", Prompted, Developer), ("provision", Developer), ("provision", Developer), ("provision", Developer), ("provision", Developer),
   ("startMirror", NewRepository, Developer), ("remove", Admin), ("elapse", 10, Developer), ("restore", Admin))

pure val eval_witness_sometimesPurged =
  (("create", Named, Developer), ("provision", Developer), ("provision", Developer), ("provision", Developer), ("provision", Developer),
   ("exportProject", Owner), ("remove", Admin), ("elapse", 30, Sweeper), ("purge", Sweeper))
```

### A project VibeCloud deleted for an empty wallet can be restored, and waits for a top-up to serve again

```quint
pure def sometimesRestoredAwaitingATopUp(p: Project): bool = productionStopped(p) and p.daysDeleted > 0

pure val eval_witness_sometimesRestoredAwaitingATopUp =
  (("create", Named, Developer), ("provision", Developer), ("provision", Developer), ("provision", Developer),
   ("provision", Developer), ("deploy", Developer), ("emptyWallet", Sweeper), ("stopProduction", Sweeper),
   ("deleteStoppedProduction", Sweeper), ("elapse", 10, Sweeper), ("restore", Owner))
```

## Story: Wire and tool bindings for projects

> As the control plane, I want projects' cross-area wires and external tools
> declared beside its machine, so that creation, mirroring, export, deletion
> and restoration coordinate cleanly across every area.

### Projects declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitProjectsStopContainers: W::Wire = {
  name: "projectsStopContainers", side: W::Emit, from: "projects",
  after: Set("remove", "removeWithOrganization", "deleteStoppedProduction", "restore", "restoreWithOrganization"),
  to: "containers", does: "setStopped", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsStopPool: W::Wire = {
  name: "projectsStopPool", side: W::Emit, from: "projects",
  after: Set("remove", "removeWithOrganization", "deleteStoppedProduction", "restore", "restoreWithOrganization"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsImportChecks: W::Wire = {
  name: "projectsImportChecks", side: W::Emit, from: "projects",
  after: Set("provision"), to: "checks",
  does: "arrive", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsStopChecks: W::Wire = {
  name: "projectsStopChecks", side: W::Emit, from: "projects",
  after: Set("remove", "removeWithOrganization", "deleteStoppedProduction"),
  to: "checks", does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsHaltChat: W::Wire = {
  name: "projectsHaltChat", side: W::Emit, from: "projects",
  after: Set("remove", "removeWithOrganization", "deleteStoppedProduction"),
  to: "chat", does: "halt", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsPurgeChat: W::Wire = {
  name: "projectsPurgeChat", side: W::Emit, from: "projects",
  after: Set("purge"), to: "chat",
  does: "halt", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsMirrorChat: W::Wire = {
  name: "projectsMirrorChat", side: W::Emit, from: "projects",
  after: Set("startMirror", "stopMirror"), to: "chat",
  does: "setMirrored", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsMirrorSwarm: W::Wire = {
  name: "projectsMirrorSwarm", side: W::Emit, from: "projects",
  after: Set("startMirror", "stopMirror"), to: "swarm",
  does: "setMirrored", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsMirrorHosting: W::Wire = {
  name: "projectsMirrorHosting", side: W::Emit, from: "projects",
  after: Set("startMirror", "stopMirror"), to: "hosting",
  does: "setMirrored", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitProjectsRestoreBilling: W::Wire = {
  name: "projectsRestoreBilling", side: W::Emit, from: "projects",
  after: Set("restore", "restoreWithOrganization"), to: "billing",
  does: "restoreProject", as: "Owner", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentityOrgClosedProjects: W::Wire = {
  name: "identityOrgClosedProjects", side: W::Accept, from: "identity",
  after: Set("closeOrganization", "closeDormant"), to: "projects",
  does: "removeWithOrganization", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityOrgRestoredProjects: W::Wire = {
  name: "identityOrgRestoredProjects", side: W::Accept, from: "identity",
  after: Set("restore"), to: "projects",
  does: "restoreWithOrganization", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityOrgPurgedProjects: W::Wire = {
  name: "identityOrgPurgedProjects", side: W::Accept, from: "identity",
  after: Set("purge"), to: "projects",
  does: "confirmOrganizationPurge", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingEmptyWalletProjects: W::Wire = {
  name: "billingEmptyWalletProjects", side: W::Accept, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "expirePlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "passDays", "refund", "closeDormantAndRefund"),
  to: "projects", does: "emptyWallet", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingFillWalletProjects: W::Wire = {
  name: "billingFillWalletProjects", side: W::Accept, from: "billing",
  after: Set("topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "makeOrganization"),
  to: "projects", does: "fillWallet", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingStopProdProjects: W::Wire = {
  name: "billingStopProdProjects", side: W::Accept, from: "billing",
  after: Set("passHours"), to: "projects",
  does: "stopProduction", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingDeleteStoppedProjects: W::Wire = {
  name: "billingDeleteStoppedProjects", side: W::Accept, from: "billing",
  after: Set("passHours"), to: "projects",
  does: "deleteStoppedProduction", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val acceptHostingPromoteProjects: W::Wire = {
  name: "hostingPromoteProjects", side: W::Accept, from: "hosting",
  after: Set("promote", "confirmPromotion"), to: "projects",
  does: "deploy", as: "Owner", onRefused: W::Drop, machine: reflected
}

pure val toolReadProject: T::Tool = {
  name: "readProject", fullName: "projects_readProject", does: T::Reads, as: Set(),
  needs: "Clone", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolCreateProject: T::Tool = {
  name: "create", fullName: "projects_create", does: T::Sends("create"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRenameProject: T::Tool = {
  name: "rename", fullName: "projects_rename", does: T::Sends("rename"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolCloneRepository: T::Tool = {
  name: "cloneRepository", fullName: "projects_cloneRepository", does: T::Sends("cloneRepository"),
  as: Set("Owner", "Admin", "Developer", "Billing"), needs: "Clone",
  surfaces: Set(T::Web, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStartMirror: T::Tool = {
  name: "startMirror", fullName: "projects_startMirror", does: T::Sends("startMirror"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolChooseRunner: T::Tool = {
  name: "chooseRunner", fullName: "projects_chooseRunner", does: T::Sends("chooseRunner"),
  as: Set("Owner", "Admin"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStopMirror: T::Tool = {
  name: "stopMirror", fullName: "projects_stopMirror", does: T::Sends("stopMirror"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolExportProject: T::Tool = {
  name: "exportProject", fullName: "projects_exportProject", does: T::Sends("exportProject"),
  as: Set("Owner"), needs: "Build",
  surfaces: Set(T::Web, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRemoveProject: T::Tool = {
  name: "remove", fullName: "projects_remove", does: T::Sends("remove"),
  as: Set("Owner", "Admin"), needs: "DeleteProject",
  surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolRestoreProject: T::Tool = {
  name: "restore", fullName: "projects_restore", does: T::Sends("restore"),
  as: Set("Owner", "Admin"), needs: "DeleteProject",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
