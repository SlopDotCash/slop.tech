# Handoff

One thread's work, and the one harness that drives it: the agent the person
already uses, on their computer, in their cloud box, on their key in the cloud
or in its vendor's own cloud. Turns, commits, changes and heavy commands are
counted, not kept. Why:
[PRD, Connect your agent](../product/prd.md#connect-your-agent) and
[PRD, Start local, continue in the cloud](../product/prd.md#start-local-continue-in-the-cloud).

## Story: Connect the agent I already use

> As a builder, I want to connect the agent I already pay for with one
> command and a short code, so that I build on VibeCloud from where I
> already work and my vendor login never leaves its harness.

When opening an installed agent from Home, show which application will
receive the text of the brief. Keep file attachments in the browser.
When the application needs a pasted prompt, confirm the clipboard write
before reporting success. If it fails, keep the text selectable and offer
a retry without discarding the draft.

Before granting terminal or agent access, explain that a request to
generate in Studio uses the workspace's free prompts or points. The
external agent's own work is billed by its provider.

Writing connector settings only prepares the client. Browser approval grants
access for one person and client. Studio lists those grants from the sign-in
service, separately from the paired computer that can drive a thread. Only
the same person signed in through the browser can disconnect their client.
Each request and renewal checks the grant. A new approval after disconnect
has a new identity, so an earlier credential cannot regain access.
An MCP session and its retries belong to that authorization. A token refresh
keeps them. A different client or a fresh approval starts a separate session
and cannot replay earlier results. Git limits follow the person across clients.
Clients registered through public device sign-in receive the agent tool set,
including project lookup. Naming a client after the CLI gives it no extra
access. Use Studio for archive exports from these accounts.

`slop status --org <id> --project <id>` reads the project's latest
[checks](../checks/) and shows each stage. Pass `--run <key>` to look up
a specific check run. A saved computer pairing can supply the project in
its own organization. Distinguish the latest project run from a selected
run, show the trigger and identify the checked revision by its resolved
key, including the Git ref and commit. If an older server lacks that
identity, say the revision is unavailable. Never infer it from the
request. A run that has not arrived shows no checks yet.
A failed or unrecognized response is an error. The CLI never infers
container activity from check results.

Hosted Control returns check summaries. Only servers that stream logs
support `slop logs`. When the server returns a summary, explain that logs
are unavailable and point to `slop status`. A run key always selects
checks. It cannot select a container.

The sign-in service owns these credentials and the browser's authorization
directory. The terminal model below describes the additional computer
pairing flow. Its code is for pairing a harness to a thread. An OAuth
client signing in to the MCP endpoint alone has no such pairing.

### The person's terminal is signed out, showing a code or signed in, and a thread is driven by nobody, my computer or the cloud

It also knows whether the person has ever paired a computer, where the
person has signed a harness in to its vendor, whether VibeCloud offers a
cloud box for that vendor, whether the person has a key for work in the
cloud, whether that vendor has its own handoff to its own cloud, whether the
cloud that drives is the vendor's, whether the computer that drives has gone
quiet, whether a turn is running, where a handoff asked for during that turn
will go, and whether the project is paused. It counts its commits, its
uncommitted changes and how many of those the driver was handed, its
history's entries, its ended turns, the turn whose note VibeCloud keeps and
the one whose note the driver was handed, its handoffs, the heavy commands
run in the project's container, with how many my computer asked for, and
what the person's agent asked VibeCloud for, with how many of those started
a thread or a preview, how many opened the browser instead, how many the
person's role could not make and how many the spec that owns them refused or
left waiting. The person, the two harnesses and VibeCloud act
on it. The person is a member who may build in the project (an Owner, an
Admin or a Developer,
[Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else));
a Billing member only reads; a Reviewer reaches only the share link
([Review](../review/)).

```quint
import identity as I from "../identity"
type Access = SignedOut | CodeShown | SignedIn
type Driver = Nobody | Local | Cloud
type Actor = Person | LocalHarness | CloudHarness | VibeCloud
type Work = {
  access: Access, everPaired: bool, driver: Driver, localLogin: bool, cloudLogin: bool,
  boxOffered: bool, cloudKey: bool, vendorHandsOff: bool, vendorCloud: bool, machineAway: bool,
  turn: bool, pending: Driver, paused: bool,
  commits: int, uncommitted: int, carried: int,
  entries: int, turns: int, note: int, handedNote: int,
  handoffs: int, containerRuns: int, machineRuns: int,
  agentAsks: int, agentStarts: int, browserOpens: int, roleRefusals: int, ownerRefusals: int
}

pure val initial: Work = {
  access: SignedOut, everPaired: false, driver: Nobody, localLogin: false, cloudLogin: false,
  boxOffered: false, cloudKey: false, vendorHandsOff: false, vendorCloud: false, machineAway: false,
  turn: false, pending: Nobody, paused: false,
  commits: 0, uncommitted: 0, carried: 0,
  entries: 0, turns: 0, note: 0, handedNote: 0,
  handoffs: 0, containerRuns: 0, machineRuns: 0,
  agentAsks: 0, agentStarts: 0, browserOpens: 0, roleRefusals: 0, ownerRefusals: 0
}
```

### Sign-in from a terminal shows a device code, and only the person confirms it

The person confirms the code on a VibeCloud page, after signing in there;
the page names the agent, the computer and the person. Confirming it pairs
that computer with the person. When a decision finishes, return to the
original setup page only if the person is still on that confirmation.
Leaving while approval or denial is in progress keeps the new page open.

In Studio, open the thread menu and choose Connect computer. Run
`slop pair --org <org> --project <project> --thread <thread>` in the terminal.
Refresh the dialog, check the computer name, account and thread, then enter
the code from that terminal. Only a builder of this active project may
request a code for an existing thread. Reading the thread's computer status
also requires Build permission. Approval requires the same membership
and a browser session for that person. The thread has one pairing, separate
from its driver. Pairing reads no project files and moves no work.

The thread cell keeps the computer ID, name, person, membership tenure, agent
grant and digests of the code and installation secret private. The signed-in
owner can inspect and remove this pairing. Only the same grant with the
installation secret can poll it or release its own computer with
`slop unpair`. The command signs that terminal out. Removing a computer
in Studio clears its authority to act on the thread. A disconnected client or
a later membership cannot use the pairing. Studio lets the person clear
a disconnected pairing. Neither a public client name nor a computer ID
proves possession of the computer. The CLI saves the installation secret
only with its private session and omits it from command output.

```quint
pure def canRequestCode(w: Work): bool = w.access == SignedOut
pure def requestCode(w: Work): Work = { ...w, access: CodeShown }

pure def canConfirmCode(w: Work, by: Actor): bool = w.access == CodeShown and by == Person
pure def confirmCode(w: Work, by: Actor): Work = { ...w, access: SignedIn, everPaired: true }
```

### A code that is not confirmed expires and signs nobody in

A device code expires 15 minutes after it is shown, unless the person has
confirmed it by then.

```quint
pure def canExpireCode(w: Work): bool = w.access == CodeShown
pure def expireCode(w: Work): Work = { ...w, access: SignedOut }
```

### Nothing happens to a thread before sign-in

No harness is signed in to its vendor and no key is added before the person
first signs in from a terminal, and a terminal that is signed in has paired
its computer.

```quint
pure def alwaysNothingBeforeSignIn(w: Work): bool =
  (w.access == SignedIn implies w.everPaired) and
  (not(w.everPaired) implies
    (w.driver == Nobody and not(w.localLogin) and not(w.cloudLogin) and not(w.cloudKey) and
     not(w.turn) and w.commits == 0 and w.uncommitted == 0 and w.entries == 0 and
     w.turns == 0 and w.handoffs == 0 and w.containerRuns == 0))
```

### Only the person signs a harness in to its vendor, on their computer or in their cloud box where VibeCloud offers one for that vendor

VibeCloud holds no login: it only knows where one is. A harness on the
person's computer is signed in there only while that computer is paired. A
login in the cloud box needs the person to have signed in once; it does not
need a paired computer. VibeCloud offers a cloud box for the vendor where
the vendor's terms allow it, so a login in the cloud box is always in one
VibeCloud offers; taking the offer back is the agents spec's.

```quint
pure def signedInAt(place: Driver, w: Work): bool =
  (place == Local and w.localLogin) or (place == Cloud and w.cloudLogin)

pure def canOfferBox(w: Work, by: Actor): bool = by == VibeCloud and not(w.boxOffered)
pure def offerBox(w: Work, by: Actor): Work = { ...w, boxOffered: true }

pure def canSignInVendor(w: Work, place: Driver, by: Actor): bool =
  w.everPaired and by == Person and place != Nobody and
  (place == Local implies w.access == SignedIn) and (place == Cloud implies w.boxOffered)
pure def signInVendor(w: Work, place: Driver, by: Actor): Work =
  if (place == Local) { ...w, localLogin: true } else { ...w, cloudLogin: true }

pure def alwaysCloudLoginOnlyWhereOffered(w: Work): bool = w.cloudLogin implies w.boxOffered
```

### Only the person adds a key, on which a harness in the cloud can drive their threads

A harness on a key runs in the project's container; the key's cap is the
agents spec's. A harness can drive where the person signed it in, and in the
cloud also on their key.

```quint
pure def canAddCloudKey(w: Work, by: Actor): bool =
  w.everPaired and by == Person and not(w.cloudKey)
pure def addCloudKey(w: Work, by: Actor): Work = { ...w, cloudKey: true }

pure def mayDriveAt(place: Driver, w: Work): bool = signedInAt(place, w) or (place == Cloud and w.cloudKey)
```

### VibeCloud pauses the project and resumes it as billing says, and while it is paused nothing new starts for a thread

VibeCloud pauses the project when its spend reaches its cap, when the wallet
is empty or after a declined plan charge, and resumes it when billing says
([Billing](../billing/index.md#a-projects-builds-and-previews-are-paused-exactly-when-its-own-spend-has-reached-its-own-cap-or-everyones-are)).
While it is paused no harness is put in charge of a thread, no heavy command
runs in the project's container
([Containers](../containers/index.md#nothing-starts-for-a-stopped-project))
and no handoff goes but a vendor's own
([below](#while-the-project-is-paused-no-handoff-starts-but-a-vendors-own-handoff-to-its-own-cloud)).
What already runs may go on.

```quint
pure def canSetPaused(w: Work, paused: bool, by: Actor): bool = by == VibeCloud and paused != w.paused
pure def setPaused(w: Work, paused: bool, by: Actor): Work = { ...w, paused: paused }
```

### The person puts a harness that can drive in charge of a thread that nobody drives

It takes up the work the thread has; nothing was handed to it. Not while the
project is paused.

```quint
pure def canStartDriving(w: Work, place: Driver, by: Actor): bool =
  w.everPaired and by == Person and w.driver == Nobody and mayDriveAt(place, w) and
  not(w.paused)
pure def startDriving(w: Work, place: Driver, by: Actor): Work =
  { ...w, driver: place, carried: 0, machineAway: false, turn: false, pending: Nobody }
```

### A login goes when the person signs out or VibeCloud deletes the cloud box, and a thread it was driving waits for a driver unless the person's key carries it in the cloud

The person removes either login. VibeCloud removes only the cloud box's,
with the box, or when the person stops building in the organization (moved
to Billing, leaves, is removed or deletes their account), after the running
turn ends, never during one; neither harness removes one. A login on the
person's computer is theirs: VibeCloud only forgets the computer's pairing
([below](#the-person-forgets-their-own-computer-only-when-no-turn-runs-on-it-and-its-harness-stops-driving-there)).
What the harness on my computer said of its vendor goes with its login. A
thread in the vendor's own cloud runs on neither login and stays there, and a
thread in the cloud whose box login goes falls back to the person's key when
they have one. A thread that waits has no computer to go quiet, no turn
running and no handoff waiting; a turn the person's own sign-out cuts short
sends nothing, so the thread keeps its changes as of its last turn.

```quint
pure def canRemoveVendorLogin(w: Work, place: Driver, by: Actor): bool =
  by == Person and signedInAt(place, w)
pure def leftWith(left: Driver, w: Work): Work =
  { ...w, driver: left, machineAway: w.machineAway and left == Local,
    turn: w.turn and left != Nobody, pending: if (left == Nobody) Nobody else w.pending }
pure def removeVendorLogin(w: Work, place: Driver, by: Actor): Work =
  val removed = if (place == Local) { ...w, localLogin: false, vendorHandsOff: false }
                else { ...w, cloudLogin: false }
  val left = if (w.driver == place and not(w.vendorCloud) and not(mayDriveAt(place, removed))) Nobody
             else w.driver
  leftWith(left, removed)
pure def canClearCloudLogin(w: Work, by: Actor): bool =
  by == VibeCloud and w.cloudLogin and not(w.turn)
pure def clearCloudLogin(w: Work, by: Actor): Work = removeVendorLogin(w, Cloud, by)
```

### The person forgets their own computer only when no turn runs on it, and its harness stops driving there

The person can forget their own computer. Losing the account, Build
membership or connected agent revokes that computer's access. When a new
computer requests the thread, VibeCloud checks the exact previous pairing
and forgets a revoked computer before issuing the code. No removal runs
during a local turn. Vendor logins stay on the computer, but here
they end as when the person signs out, so its terminal is signed out and its
harness drives nothing. A thread it drove waits with its branch, its
uncommitted changes as of its last turn and its history until the person puts
a harness that can drive in charge, which may be in their cloud box or on
their key. A thread in the cloud goes on. Its accounts get no new work and
no limit sends work to it until the person pairs it and signs in on it again
([Agents](../agents/index.md#story-bring-my-own-subscriptions)).

```quint
pure def canForgetComputer(w: Work, by: Actor): bool =
  (by == Person or by == VibeCloud) and w.access == SignedIn and not(w.turn and w.driver == Local)
pure def forgetComputer(w: Work, by: Actor): Work =
  val forgotten = { ...w, access: SignedOut, localLogin: false, vendorHandsOff: false }
  leftWith(if (w.driver == Local) Nobody else w.driver, forgotten)

pure def alwaysLocalLoginOnlyOnAPairedComputer(w: Work): bool = w.localLogin implies w.access == SignedIn

pure def sometimesForgottenWithWorkWaiting(w: Work): bool =
  w.everPaired and w.access == SignedOut and w.driver == Nobody and w.uncommitted > 0

pure val eval_witness_sometimesForgottenWithWorkWaiting =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("startDriving", Local, Person), ("startTurn", LocalHarness), ("endTurn", 2, LocalHarness),
   ("forgetComputer", Person))
```

### The agent on my computer can drive a thread

```quint
pure def sometimesMyAgentDrives(w: Work): bool = w.driver == Local

pure val eval_witness_sometimesMyAgentDrives =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("startDriving", Local, Person))
```

### A heavy command the driving agent asks for runs in the project's container, wherever the agent is

An install, a check, a build, a test run or a dev server. Only the harness
that drives the thread asks, and not while its computer has gone quiet or
the project is paused. Each
is one more run of the container, also when my computer asked for it: a
laptop is never the limit.

```quint
pure def seatOf(who: Actor): Driver =
  if (who == LocalHarness) Local else if (who == CloudHarness) Cloud else Nobody

pure def canRunHeavyCommand(w: Work, by: Actor): bool =
  by == LocalHarness and w.driver == Local and not(w.machineAway) and not(w.paused)
pure def runHeavyCommand(w: Work, by: Actor): Work =
  { ...w, containerRuns: w.containerRuns + 1,
    machineRuns: if (w.driver == Local) w.machineRuns + 1 else w.machineRuns }
pure def canRunCloudHeavyCommand(w: Work, by: Actor): bool =
  by == CloudHarness and w.driver == Cloud and not(w.machineAway) and not(w.paused)
pure def runCloudHeavyCommand(w: Work, by: Actor): Work = runHeavyCommand(w, by)

pure def alwaysMachineRunsAreContainerRuns(w: Work): bool =
  0 <= w.machineRuns and w.machineRuns <= w.containerRuns

pure def sometimesHeavyFromMyMachine(w: Work): bool = w.machineRuns > 0

pure val eval_witness_sometimesHeavyFromMyMachine =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("startDriving", Local, Person), ("runHeavyCommand", LocalHarness))
```

### From the agent the person may create a project, edit the PRD, start and stop threads, read checks, open a preview, ask for production and read usage, and nothing else

The agent asks through the VibeCloud connector: the harness on a paired
computer, or one in the cloud once the person has signed in. What the asks do
is owned by the projects, PRD, chat, checks, preview, deploy and billing
specs. A thread started or stopped this way is started or stopped by the
person, since the agent asks for them; the agent on a thread never starts
one. Each ask is done only as the person's role allows: creating a project,
editing the PRD, starting or stopping a thread and asking for production need
Build, which an Owner, an Admin and a Developer hold. The agent reads usage
as the person may: running and cap state for every member with a seat,
dollars only with SeeUsage. Nothing else is on the list: a store build, a
submission for store review and a device session are a builder's own steps
from Ship ([Builds](../builds/)), and asked for from the agent they open the
browser
([below](#an-approval-a-payment-a-key-a-member-change-a-setting-or-a-step-from-ship-asked-for-from-the-agent-opens-the-browser-and-the-agent-changes-none-of-them)).

```quint
type Ask = CreateProject | EditPrd | StartThread | StopThread | ReadChecks | OpenPreview
         | AskForProduction | ReadUsage | Approve | Pay | ChangeKey | ChangeMember | ChangeSetting
         | StoreBuild | SubmitForReview | DeviceSession
type Answer = Done | NotNow

pure def fromTheAgent(ask: Ask): bool =
  ask == CreateProject or ask == EditPrd or ask == StartThread or ask == StopThread or
  ask == ReadChecks or ask == OpenPreview or ask == AskForProduction or ask == ReadUsage

pure def isHarness(by: Actor): bool = by == LocalHarness or by == CloudHarness

pure def needsBuild(ask: Ask): bool =
  ask == CreateProject or ask == EditPrd or ask == StartThread or ask == StopThread or
  ask == AskForProduction

pure def roleAllows(role: I::Role, ask: Ask): bool =
  if (needsBuild(ask)) I::may(role, I::Build)
  else if (ask == OpenPreview) I::may(role, I::Preview)
  else I::seated(role)

pure def startsSpending(ask: Ask): bool = ask == StartThread or ask == OpenPreview

pure def ownerDoes(w: Work, ask: Ask, answer: Answer): bool =
  answer == Done and not(w.paused and startsSpending(ask))

pure def canAskFromAgent(w: Work, ask: Ask, role: I::Role, answer: Answer, by: Actor): bool =
  by == LocalHarness and w.access == SignedIn
pure def askFromAgent(w: Work, ask: Ask, role: I::Role, answer: Answer, by: Actor): Work =
  if (not(fromTheAgent(ask))) { ...w, browserOpens: w.browserOpens + 1 }
  else if (not(roleAllows(role, ask))) { ...w, roleRefusals: w.roleRefusals + 1 }
  else if (not(ownerDoes(w, ask, answer))) { ...w, ownerRefusals: w.ownerRefusals + 1 }
  else { ...w, agentAsks: w.agentAsks + 1,
         agentStarts: if (startsSpending(ask)) w.agentStarts + 1 else w.agentStarts }
pure def canAskFromCloudAgent(w: Work, ask: Ask, role: I::Role, answer: Answer, by: Actor): bool =
  by == CloudHarness and w.everPaired
pure def askFromCloudAgent(w: Work, ask: Ask, role: I::Role, answer: Answer, by: Actor): Work =
  askFromAgent(w, ask, role, answer, by)

pure def sometimesTheAgentAsks(w: Work): bool = w.agentAsks > 0

pure val eval_witness_sometimesTheAgentAsks =
  (("requestCode", Person), ("confirmCode", Person),
   ("askFromAgent", CreateProject, I::Developer, Done, LocalHarness))
```

### An ask the person's role cannot make is not done, and the agent is told the role cannot

Creating a project, editing the PRD, starting or stopping a thread and asking
for production need Build, and opening a preview needs Preview; an Owner, an
Admin and a Developer hold both, so a Billing member's agent starts no thread
and asks for nothing to ship. Reading checks and usage from
the agent needs a seat in the organization, which a Reviewer, who reads and
comments only in the review, does not have. The agent is told the person's
role cannot, and nothing else changes.

```quint
pure def lawWhatBuildsNeedsBuild(role: I::Role, ask: Ask): bool =
  (needsBuild(ask) and roleAllows(role, ask)) implies I::may(role, I::Build)

pure def lawABillingMembersAgentBuildsNothing(ask: Ask): bool =
  needsBuild(ask) implies not(roleAllows(I::Billing, ask))

pure def sometimesTheRoleCannot(w: Work): bool = w.roleRefusals > 0

pure val eval_witness_sometimesTheRoleCannot =
  (("requestCode", Person), ("confirmCode", Person),
   ("askFromAgent", StartThread, I::Billing, Done, LocalHarness))
```

### An ask the person's role allows goes to the spec that owns it, which may refuse it or make it wait, and the agent is told the reason the web app shows

Each ask the role allows is done exactly as the same ask made in the web app
would be: the spec that owns it may refuse it or leave it waiting, as chat
does a thread while the project is paused or every place under its parallel
limit is taken, or billing does work while the wallet is empty
([Chat](../chat/index.md#the-project-chat-or-the-person-starts-a-thread-never-an-agent-and-it-starts-working-with-one-agent)).
While the project is paused no thread or preview starts from the agent. The
agent is told the same reason the web app shows, such as "Builds are paused:
…" or "Waiting for a free place", and nothing else changes.

```quint
pure def stepNothingStartsFromTheAgentWhilePaused(before: Work, after: Work): bool =
  before.paused implies after.agentStarts == before.agentStarts

pure def alwaysStartsAreAsks(w: Work): bool = 0 <= w.agentStarts and w.agentStarts <= w.agentAsks

pure def sometimesTheOwnerSaysNotNow(w: Work): bool = w.ownerRefusals > 0

pure val eval_witness_sometimesTheOwnerSaysNotNow =
  (("requestCode", Person), ("confirmCode", Person), ("setPaused", true, VibeCloud),
   ("askFromAgent", StartThread, I::Developer, Done, LocalHarness))
```

### An approval, a payment, a key, a member change, a setting or a step from Ship asked for from the agent opens the browser, and the agent changes none of them

The person makes it there, signed in, as the approvals, billing, keys,
identity and builds specs say; a step from Ship is a store build, a
submission for store review or a device session. The ask itself signs no
harness in or out, adds no key, changes no driver and starts no turn.

```quint
pure def inTheBrowser(ask: Ask): bool =
  ask == Approve or ask == Pay or ask == ChangeKey or ask == ChangeMember or ask == ChangeSetting or
  ask == StoreBuild or ask == SubmitForReview or ask == DeviceSession

pure def lawAnAskIsTheAgentsOrTheBrowsers(ask: Ask): bool = fromTheAgent(ask) iff not(inTheBrowser(ask))

pure def stepTheAgentChangesNoLoginKeyOrDriver(before: Work, after: Work): bool =
  (after.agentAsks != before.agentAsks or after.browserOpens != before.browserOpens or
   after.roleRefusals != before.roleRefusals or after.ownerRefusals != before.ownerRefusals) implies
    (after.access == before.access and after.localLogin == before.localLogin and
     after.cloudLogin == before.cloudLogin and after.cloudKey == before.cloudKey and
     after.driver == before.driver and after.turn == before.turn)

pure def sometimesTheBrowserOpens(w: Work): bool = w.browserOpens > 0

pure val eval_witness_sometimesTheBrowserOpens =
  (("requestCode", Person), ("confirmCode", Person), ("askFromAgent", Approve, I::Owner, Done, LocalHarness))
```

## Story: Start on my computer, continue in the browser

> As a builder, I want to hand a thread from the harness on my computer to
> one in the cloud and back, with its branch, its uncommitted changes and a
> note of what was being done, so that closing my laptop never stops the
> work and my logins stay where I signed in.

When the computer that drives a thread goes quiet, the offer to continue in
the cloud is the thread's pinned strip and an item in Waiting on you. Its
confirm lists what moves, the branch, "Uncommitted changes as of" the time of
the last turn, and that turn's note of where it stopped, and never a login.
A handoff asked for while a turn runs says it goes when the turn ends. While the project is paused the
strip is the pause strip instead, with Billing's one action, unless the
vendor's own handoff takes the thread. The thread's ⋯ menu offers the
move back to my computer.

### Only the paired computer can offer edits for its owner to review

For a manual transfer, the paired terminal uses `slop handoff --target local`
to get the checked thread revision in a separate checkout. The original
checkout stays intact. After editing tracked app views, the builder previews
the paths with `slop handoff --note "What changed"`. A second invocation
confirms that exact selection and note. Unsupported changes stay local. The changed files and note must fit in
128 KiB and the full editor snapshot including project metadata must fit
in 192 KiB.
The terminal never sends a raw patch, Git configuration or login.

Only a signed-in, idle installation with no driver can offer a checkpoint.
The history counts each offer. The private record holds the revision, note
and replacement text for the changed views. Only the same browser owner
with the original membership and a live client grant can review and apply
it. A replacement invalidates the earlier confirmation. Disconnecting
discards the offer. Offering work never changes the branch or starts a job.

```quint
pure def canOfferCheckpoint(w: Work, by: Actor): bool =
  by == LocalHarness and w.access == SignedIn and w.driver == Nobody and not(w.turn) and not(w.paused)
pure def offerCheckpoint(w: Work, by: Actor): Work = { ...w, entries: w.entries + 1 }
```

### Only the thread's one driver takes a turn or commits

A turn starts, runs and ends; one turn runs at a time, and none starts while
a handoff waits. An ended turn adds an entry to the history and may leave
changes uncommitted, never a negative number of them. At the end of each
turn the harness sends VibeCloud the thread's uncommitted changes and a note
of where it stopped, and VibeCloud keeps the latest note, so a handoff from a
computer that has gone quiet carries its changes and its note as of its last
turn. A commit needs something uncommitted and leaves nothing uncommitted;
it adds a commit to the branch, not an entry to the history. A computer that
has gone quiet does neither until it is back: a turn running on it when it
went quiet ends there and sends nothing.
After reconnecting I can finish and commit a change on my computer,
hand the thread to the cloud for a second commit and come back with the
latest note and no uncommitted changes.

```quint
pure def canStartTurn(w: Work, by: Actor): bool =
  by == LocalHarness and w.driver == Local and not(w.machineAway) and not(w.turn) and w.pending == Nobody
pure def startTurn(w: Work, by: Actor): Work = { ...w, turn: true }
pure def canStartCloudTurn(w: Work, by: Actor): bool =
  by == CloudHarness and w.driver == Cloud and not(w.machineAway) and not(w.turn) and w.pending == Nobody
pure def startCloudTurn(w: Work, by: Actor): Work = { ...w, turn: true }

pure def canEndTurn(w: Work, edits: int, by: Actor): bool =
  by == LocalHarness and w.turn and w.driver == Local and edits >= 0 and not(w.machineAway)
pure def endTurn(w: Work, edits: int, by: Actor): Work =
  { ...w, turn: false, uncommitted: w.uncommitted + edits, entries: w.entries + 1,
    turns: w.turns + 1, note: w.turns + 1 }
pure def canEndCloudTurn(w: Work, edits: int, by: Actor): bool =
  by == CloudHarness and w.turn and w.driver == Cloud and edits >= 0 and not(w.machineAway)
pure def endCloudTurn(w: Work, edits: int, by: Actor): Work = endTurn(w, edits, by)

pure def alwaysVibeCloudKeepsTheLatestNote(w: Work): bool =
  w.note == w.turns and 0 <= w.handedNote and w.handedNote <= w.note

pure def alwaysATurnRunsOnlyUnderADriver(w: Work): bool = w.turn implies w.driver != Nobody

pure def canCommitChanges(w: Work, by: Actor): bool =
  by == LocalHarness and w.driver == Local and w.uncommitted > 0 and not(w.machineAway)
pure def commitChanges(w: Work, by: Actor): Work =
  { ...w, commits: w.commits + 1, uncommitted: 0, carried: 0 }
pure def canCommitCloudChanges(w: Work, by: Actor): bool =
  by == CloudHarness and w.driver == Cloud and w.uncommitted > 0 and not(w.machineAway)
pure def commitCloudChanges(w: Work, by: Actor): Work = commitChanges(w, by)

pure def sometimesBothDriversCommitted(w: Work): bool =
  w.driver == Local and w.handoffs == 2 and w.turns == 2 and w.commits == 2 and
  w.handedNote == w.note and w.carried == 0 and w.uncommitted == 0

pure val eval_witness_sometimesBothDriversCommitted =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("offerBox", VibeCloud), ("signInVendor", Cloud, Person), ("startDriving", Local, Person),
   ("leaveMachine", VibeCloud), ("machineBack", LocalHarness),
   ("startTurn", LocalHarness), ("endTurn", 1, LocalHarness), ("commitChanges", LocalHarness),
   ("handOff", Cloud, Person), ("startCloudTurn", CloudHarness), ("endCloudTurn", 1, CloudHarness),
   ("commitCloudChanges", CloudHarness), ("handOff", Local, Person))
```

### The harness on my computer, while signed in, says when its vendor has its own handoff to its own cloud

```quint
pure def canOfferVendorHandoff(w: Work, by: Actor): bool =
  by == LocalHarness and w.localLogin and not(w.vendorHandsOff)
pure def offerVendorHandoff(w: Work, by: Actor): Work = { ...w, vendorHandsOff: true }

pure def alwaysOfferNeedsMachineLogin(w: Work): bool = w.vendorHandsOff implies w.localLogin
```

### The person hands a thread to the other place, where they have already signed in, onto their key in the cloud, or where the vendor's own handoff takes it

The handoff is one more entry in the history, and the new driver is handed
every uncommitted change and the latest turn's note of where it stopped. A
vendor's own handoff goes from my computer to its cloud and needs no login in
my cloud box. While the project is paused only a vendor's own handoff goes
([below](#while-the-project-is-paused-no-handoff-starts-but-a-vendors-own-handoff-to-its-own-cloud)).
Asked for while a turn runs, it waits for that turn to end
([below](#a-handoff-asked-for-while-a-turn-runs-goes-when-that-turn-ends-with-the-changes-it-sent)).

A dispatch uses only the repository and branch saved on that thread.
Keep the destination and command inputs with the job through restart.
Without an explicit destination, credentials where required or an accepted
provider response, report failure. Never assume a command ran.

```quint
pure def vendorTakes(target: Driver, w: Work): bool =
  w.driver == Local and target == Cloud and w.vendorHandsOff

pure def mayHandTo(w: Work, target: Driver): bool =
  w.driver != Nobody and target != Nobody and target != w.driver and
  (mayDriveAt(target, w) or vendorTakes(target, w)) and
  (not(w.paused) or vendorTakes(target, w))

pure def moveTo(target: Driver, w: Work): Work =
  { ...w, driver: target, vendorCloud: vendorTakes(target, w), carried: w.uncommitted,
    handedNote: w.note, entries: w.entries + 1, handoffs: w.handoffs + 1, machineAway: false,
    pending: Nobody }

pure def canHandOff(w: Work, target: Driver, by: Actor): bool =
  by == Person and w.pending == Nobody and mayHandTo(w, target)
pure def handOff(w: Work, target: Driver, by: Actor): Work =
  if (w.turn) { ...w, pending: target } else moveTo(target, w)
```

### A handoff asked for while a turn runs goes when that turn ends, with the changes it sent

The running turn's driver stays in charge until the turn ends; then the
handoff goes with the changes and the note that turn sent. A computer that
has gone quiet runs no turn, so a handoff from it goes at once with its last
turn's changes and note. If by the time the turn ends the handoff may no
longer go, because the project paused or the login it was going to went, it
does not go and the thread stays where it is.

```quint
pure def canFinishHandOff(w: Work, by: Actor): bool =
  by == VibeCloud and w.pending != Nobody and not(w.turn)
pure def finishHandOff(w: Work, by: Actor): Work =
  if (mayHandTo(w, w.pending)) moveTo(w.pending, w) else { ...w, pending: Nobody }

pure def stepNoHandoffUnderARunningTurn(before: Work, after: Work): bool =
  (before.driver != Nobody and after.driver != Nobody and after.driver != before.driver) implies
    not(before.turn)

pure def alwaysAHandoffWaitsOnlyForItsDriver(w: Work): bool =
  w.pending != Nobody implies (w.driver != Nobody and w.pending != w.driver)

pure def sometimesAHandoffWaitsForTheTurn(w: Work): bool = w.turn and w.pending != Nobody

pure val eval_witness_sometimesAHandoffWaitsForTheTurn =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("addCloudKey", Person), ("startDriving", Local, Person), ("startTurn", LocalHarness),
   ("handOff", Cloud, Person))
```

### While the project is paused, no handoff starts but a vendor's own handoff to its own cloud

A handoff to the person's cloud box or onto their key in the cloud would
start an agent in VibeCloud's cloud, and one back to my computer would start
an agent there, so neither goes until the project resumes. A vendor's own
handoff takes the thread to the vendor's cloud, which spends nothing at
VibeCloud, so it still goes. A login going is not a handoff.

```quint
pure def stepPausedHandsOnlyToTheVendor(before: Work, after: Work): bool =
  (before.paused and before.driver != Nobody and after.driver != Nobody and
   after.driver != before.driver) implies
    (after.vendorCloud and not(before.vendorCloud))

pure def sometimesHandedToTheVendorWhilePaused(w: Work): bool = w.paused and w.vendorCloud

pure val eval_witness_sometimesHandedToTheVendorWhilePaused =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("offerVendorHandoff", LocalHarness), ("startDriving", Local, Person),
   ("setPaused", true, VibeCloud), ("handOff", Cloud, Person))
```

### When the computer that drives a thread goes quiet, the thread offers to continue in the cloud wherever a handoff to the cloud is allowed

VibeCloud notices when the computer that drives a thread goes quiet: 2 minutes
pass without a heartbeat from its harness, as when its laptop closes. A turn
running on it ends there and sends nothing. The harness on it clears that
when it is back. Only a thread my computer drives
can have its computer go quiet. On screen a computer that has gone quiet
shows as asleep. While the project is paused the thread offers the cloud only
where the vendor's own handoff takes it; otherwise its strip is the pause
strip instead, even when the person has a cloud box or a key.

```quint
pure def canLeaveMachine(w: Work, by: Actor): bool =
  by == VibeCloud and w.driver == Local and not(w.machineAway)
pure def leaveMachine(w: Work, by: Actor): Work = { ...w, machineAway: true, turn: false }

pure def canMachineBack(w: Work, by: Actor): bool = by == LocalHarness and w.machineAway
pure def machineBack(w: Work, by: Actor): Work = { ...w, machineAway: false }

pure def offersTheCloud(w: Work): bool =
  w.driver == Local and w.machineAway and canHandOff(w, Cloud, Person)

pure def alwaysAwayOnlyWhileMyMachineDrives(w: Work): bool =
  w.machineAway implies (w.driver == Local and not(w.turn))

pure def sometimesOffersTheCloudWhenTheLaptopCloses(w: Work): bool = offersTheCloud(w)

pure def sometimesQuietWhilePausedWithNoOffer(w: Work): bool =
  w.paused and w.machineAway and w.cloudKey and not(offersTheCloud(w))

pure val eval_witness_sometimesQuietWhilePausedWithNoOffer =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("addCloudKey", Person), ("startDriving", Local, Person), ("leaveMachine", VibeCloud),
   ("setPaused", true, VibeCloud))

pure val eval_witness_sometimesOffersTheCloudWhenTheLaptopCloses =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("offerVendorHandoff", LocalHarness), ("startDriving", Local, Person), ("leaveMachine", VibeCloud))
```

### Where the vendor has its own handoff to its own cloud, a handoff from my computer to the cloud is the vendor's, and no other is

VibeCloud starts the vendor's handoff whenever there is one, even when the
person is also signed in in their cloud box. Only a thread the cloud drives
is in a vendor's cloud, and it can be there with no login in my cloud box.

```quint
pure def stepVendorsOwnHandoffIsUsed(before: Work, after: Work): bool =
  ((before.driver == Local and after.driver == Cloud) implies
    after.vendorCloud == before.vendorHandsOff) and
  ((after.vendorCloud and not(before.vendorCloud)) implies
    (before.driver == Local and before.vendorHandsOff))

pure def alwaysOnlyTheCloudIsTheVendors(w: Work): bool = w.vendorCloud implies w.driver == Cloud

pure def sometimesInTheVendorsCloud(w: Work): bool = w.vendorCloud and not(w.cloudLogin)

pure val eval_witness_sometimesInTheVendorsCloud =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("offerVendorHandoff", LocalHarness), ("startDriving", Local, Person), ("handOff", Cloud, Person))
```

### A handoff carries the branch, the uncommitted changes and a note, and never a login

A handoff is the driver changing from one place to the other. The note is
the latest one VibeCloud keeps, from the last turn that ended.

```quint
pure def stepHandoffCarriesWorkNotLogins(before: Work, after: Work): bool =
  (before.driver != Nobody and after.driver != Nobody and after.driver != before.driver) implies
    (after.commits == before.commits and after.uncommitted == before.uncommitted and
     after.carried == before.uncommitted and after.handedNote == before.note and
     after.entries == before.entries + 1 and
     after.localLogin == before.localLogin and after.cloudLogin == before.cloudLogin)
```

### A thread has one history, which only grows, whoever drives it

Its entries, commits and handoffs are never taken back, and no count is
ever negative. What the driver was handed is part of what is uncommitted.

```quint
pure def stepHistoryOnlyGrows(before: Work, after: Work): bool =
  after.entries >= before.entries and after.commits >= before.commits and
  after.handoffs >= before.handoffs and after.turns >= before.turns

pure def alwaysCountsAreNotNegative(w: Work): bool =
  w.commits >= 0 and w.uncommitted >= 0 and w.entries >= 0 and w.handoffs >= 0 and
  w.turns >= 0 and 0 <= w.carried and w.carried <= w.uncommitted
```

### The driver is a harness the person signed in where it runs, one on their key in the cloud, or one in the vendor's own cloud

```quint
pure def alwaysDriverIsSignedIn(w: Work): bool =
  w.driver == Nobody or mayDriveAt(w.driver, w) or w.vendorCloud
```

### A thread that has a driver is left without one only when the login it runs on goes

No turn, commit, command or handoff leaves it without one, and a thread in
the cloud keeps its driver while the person's key carries it. Forgetting the
computer ends the login on it here. When the login goes, the thread keeps
its branch, its uncommitted changes and its history until the person puts a
harness that can drive in charge again.

```quint
pure def stepDriverGoesOnlyWithItsLogin(before: Work, after: Work): bool =
  (before.driver != Nobody and after.driver == Nobody) implies
    (signedInAt(before.driver, before) and not(mayDriveAt(before.driver, after)) and
     after.commits == before.commits and after.uncommitted == before.uncommitted and
     after.entries == before.entries)

pure def sometimesWaitingWithItsWork(w: Work): bool = w.driver == Nobody and w.uncommitted > 0

pure val eval_witness_sometimesWaitingWithItsWork =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("startDriving", Local, Person), ("startTurn", LocalHarness), ("endTurn", 2, LocalHarness),
   ("removeVendorLogin", Local, Person))
```

### Work started on my computer continues in the cloud with its uncommitted changes

```quint
pure def sometimesContinuedInTheCloud(w: Work): bool = w.driver == Cloud and w.carried > 0

pure val eval_witness_sometimesContinuedInTheCloud =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("offerBox", VibeCloud), ("signInVendor", Cloud, Person), ("startDriving", Local, Person),
   ("startTurn", LocalHarness), ("handOff", Cloud, Person), ("endTurn", 2, LocalHarness),
   ("finishHandOff", VibeCloud))
```

### Work started on my computer continues in the cloud on my key

```quint
pure def sometimesContinuedOnMyKey(w: Work): bool =
  w.driver == Cloud and w.carried > 0 and not(w.cloudLogin) and not(w.vendorCloud)

pure val eval_witness_sometimesContinuedOnMyKey =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("addCloudKey", Person), ("startDriving", Local, Person),
   ("startTurn", LocalHarness), ("endTurn", 2, LocalHarness), ("leaveMachine", VibeCloud),
   ("handOff", Cloud, Person))
```

### Work continued in the cloud comes back to my computer with its uncommitted changes

```quint
pure def sometimesBackOnMyMachine(w: Work): bool = w.driver == Local and w.carried > 0 and w.handoffs >= 2

pure val eval_witness_sometimesBackOnMyMachine =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("offerBox", VibeCloud), ("signInVendor", Cloud, Person), ("startDriving", Local, Person),
   ("startTurn", LocalHarness), ("endTurn", 2, LocalHarness), ("handOff", Cloud, Person),
   ("handOff", Local, Person))
```

## Story: Wire and tool bindings for handoff

> As the control plane, I want handoff's cross-area wires and external tools
> declared beside its work machine, so that device pairing, computer unpairing,
> local-to-cloud handoff and heavy container runs stay synchronized.

### Handoff declares its cross-area wires and external tools

A CLI or agent with Build permission can request a pairing or release
its own installation. Only a signed-in builder on the web can confirm the
code. The person can forget a paired computer there. Both ways to unpair
send the same removal event to identity and agents.

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitHandoffPairIdentity: W::Wire = {
  name: "handoffPairIdentity", side: W::Emit, from: "handoff",
  after: Set("confirmCode"), to: "identity",
  does: "pairComputer", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitHandoffForgetIdentity: W::Wire = {
  name: "handoffForgetIdentity", side: W::Emit, from: "handoff",
  after: Set("forgetComputer"), to: "identity",
  does: "forgetComputer", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitHandoffForgetAgents: W::Wire = {
  name: "handoffForgetAgents", side: W::Emit, from: "handoff",
  after: Set("forgetComputer"), to: "agents",
  does: "forgetComputer", as: "Me", onRefused: W::Drop, machine: reflected
}
pure val emitHandoffQuietApprovals: W::Wire = {
  name: "handoffQuietApprovals", side: W::Emit, from: "handoff",
  after: Set("leaveMachine"), to: "approvals",
  does: "raiseQuestion", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentityClearCloudLoginHandoff: W::Wire = {
  name: "identityClearCloudLoginHandoff", side: W::Accept, from: "identity",
  after: Set("remove", "adminRemove", "leave", "dismiss", "adminDismiss", "changeRole", "adminChangeRole", "deleteAccount"),
  to: "handoff", does: "clearCloudLogin", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityForgetComputerHandoff: W::Wire = {
  name: "identityForgetComputerHandoff", side: W::Accept, from: "identity",
  after: Set("forgetComputer", "deleteAccount"), to: "handoff",
  does: "forgetComputer", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingPauseHandoff: W::Wire = {
  name: "billingPauseHandoff", side: W::Accept, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "handoff", does: "setPaused", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}

pure val toolReadHandoff: T::Tool = {
  name: "readHandoff", fullName: "handoff_readHandoff", does: T::Reads, as: Set(),
  needs: "Build", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRequestCode: T::Tool = {
  name: "requestCode", fullName: "handoff_requestCode", does: T::Sends("requestCode"),
  as: Set("LocalHarness"), needs: "Build", surfaces: Set(T::Cli, T::Agent), stepUp: T::NoStepUp, machine: reflected
}
pure val toolConfirmCode: T::Tool = {
  name: "confirmCode", fullName: "handoff_confirmCode", does: T::Sends("confirmCode"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSignInVendor: T::Tool = {
  name: "signInVendor", fullName: "handoff_signInVendor", does: T::Sends("signInVendor"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAddCloudKey: T::Tool = {
  name: "addCloudKey", fullName: "handoff_addCloudKey", does: T::Sends("addCloudKey"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStartDriving: T::Tool = {
  name: "startDriving", fullName: "handoff_startDriving", does: T::Sends("startDriving"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRemoveVendorLogin: T::Tool = {
  name: "removeVendorLogin", fullName: "handoff_removeVendorLogin", does: T::Sends("removeVendorLogin"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolForgetComputerHandoff: T::Tool = {
  name: "forgetComputer", fullName: "handoff_forgetComputer", does: T::Sends("forgetComputer"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolReleaseComputer: T::Tool = {
  name: "releaseComputer", fullName: "handoff_releaseComputer", does: T::Sends("forgetComputer"),
  as: Set("VibeCloud"), needs: "Build", surfaces: Set(T::Cli, T::Agent), stepUp: T::NoStepUp, machine: reflected
}
pure val toolOfferCheckpoint: T::Tool = {
  name: "offerCheckpoint", fullName: "handoff_offerCheckpoint", does: T::Sends("offerCheckpoint"),
  as: Set("LocalHarness"), needs: "Build", surfaces: Set(T::Cli, T::Agent), stepUp: T::NoStepUp, machine: reflected
}
pure val toolHandOff: T::Tool = {
  name: "handOff", fullName: "handoff_handOff", does: T::Sends("handOff"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web, T::Reply), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRunHeavyCommand: T::Tool = {
  name: "runHeavyCommand", fullName: "handoff_runHeavyCommand", does: T::Sends("runHeavyCommand"),
  as: Set("LocalHarness"), needs: "Build", surfaces: Set(T::Cli), stepUp: T::NoStepUp, machine: reflected
}
```
