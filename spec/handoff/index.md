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

### The person's terminal is signed out, showing a code or signed in, and a thread is driven by nobody, my computer or the cloud

It also knows whether the person has ever signed in to VibeCloud, by any
door, where the person has signed a harness in to its vendor, whether
VibeCloud offers a cloud box for that vendor, whether the person has a key
for work in the cloud, which of that key and the box's login comes first in
the person's order and whether each has room, whether a thread in the cloud
runs on the key, whether that vendor has its own handoff to its own cloud,
whether the cloud that drives is the vendor's, whether the paired computer
has gone quiet, whether a turn is running, where a handoff asked for during that turn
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
  access: Access, signedUp: bool, driver: Driver, localLogin: bool, cloudLogin: bool,
  boxOffered: bool, cloudKey: bool, keyFirst: bool, boxFull: bool, keyFull: bool, onKey: bool,
  vendorHandsOff: bool, vendorCloud: bool, machineAway: bool,
  turn: bool, pending: Driver, paused: bool,
  commits: int, uncommitted: int, carried: int,
  entries: int, turns: int, note: int, handedNote: int,
  handoffs: int, containerRuns: int, machineRuns: int,
  agentAsks: int, agentStarts: int, browserOpens: int, roleRefusals: int, ownerRefusals: int
}

pure val initial: Work = {
  access: SignedOut, signedUp: false, driver: Nobody, localLogin: false, cloudLogin: false,
  boxOffered: false, cloudKey: false, keyFirst: false, boxFull: false, keyFull: false, onKey: false,
  vendorHandsOff: false, vendorCloud: false, machineAway: false,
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
that computer with the person, and signs the person in to VibeCloud if they
had not signed in before.

```quint
pure def canRequestCode(w: Work): bool = w.access == SignedOut
pure def requestCode(w: Work): Work = { ...w, access: CodeShown }

pure def canConfirmCode(w: Work, by: Actor): bool = w.access == CodeShown and by == Person
pure def confirmCode(w: Work, by: Actor): Work = { ...w, access: SignedIn, signedUp: true }
```

### A code that is not confirmed expires and signs nobody in

A device code expires 15 minutes after it is shown, unless the person has
confirmed it by then.

```quint
pure def canExpireCode(w: Work): bool = w.access == CodeShown
pure def expireCode(w: Work): Work = { ...w, access: SignedOut }
```

### The person may cancel a code on the confirm page, and it signs nobody in

Cancel on the confirm page ends the code: it pairs nothing, it cannot be
confirmed after, and the terminal says "Sign-in cancelled. Run the command
again."

```quint
pure def canDeclineCode(w: Work, by: Actor): bool = w.access == CodeShown and by == Person
pure def declineCode(w: Work, by: Actor): Work = { ...w, access: SignedOut }
```

### The person may sign in to VibeCloud in the browser, with no terminal at all

Signing up or signing in on the web is a door of its own: it pairs no
computer, and from then on the person may sign a harness in in their cloud
box, add a key and put a harness in the cloud in charge of a thread.

```quint
pure def canSignUp(w: Work, by: Actor): bool = by == Person and not(w.signedUp)
pure def signUp(w: Work, by: Actor): Work = { ...w, signedUp: true }

pure def sometimesInTheCloudWithNoComputer(w: Work): bool =
  w.driver == Cloud and w.access == SignedOut and w.handoffs == 0

pure val eval_witness_sometimesInTheCloudWithNoComputer =
  (("signUp", Person), ("offerBox", VibeCloud), ("signInVendor", Cloud, Person),
   ("startDriving", Cloud, Person))
```

### Nothing happens to a thread before sign-in

No harness is signed in to its vendor and no key is added before the person
first signs in to VibeCloud, in the browser or by confirming a terminal's
code, and a terminal that is signed in has signed the person in.

```quint
pure def alwaysNothingBeforeSignIn(w: Work): bool =
  (w.access == SignedIn implies w.signedUp) and
  (not(w.signedUp) implies
    (w.driver == Nobody and not(w.localLogin) and not(w.cloudLogin) and not(w.cloudKey) and
     not(w.turn) and w.commits == 0 and w.uncommitted == 0 and w.entries == 0 and
     w.turns == 0 and w.handoffs == 0 and w.containerRuns == 0))
```

### Only the person signs a harness in to its vendor, on their computer or in their cloud box where VibeCloud offers one for that vendor

VibeCloud holds no login: it only knows where one is. A harness on the
person's computer is signed in there only while that computer is paired. A
login in the cloud box needs the person to have signed in to VibeCloud once,
by any door; it does not need a paired computer. VibeCloud offers a cloud box for the vendor where
the vendor's terms allow it, so a login in the cloud box is always in one
VibeCloud offers; taking the offer back is the agents spec's.

```quint
pure def signedInAt(place: Driver, w: Work): bool =
  (place == Local and w.localLogin) or (place == Cloud and w.cloudLogin)

pure def canOfferBox(w: Work, by: Actor): bool = by == VibeCloud and not(w.boxOffered)
pure def offerBox(w: Work, by: Actor): Work = { ...w, boxOffered: true }

pure def canSignInVendor(w: Work, place: Driver, by: Actor): bool =
  w.signedUp and by == Person and place != Nobody and
  (place == Local implies w.access == SignedIn) and (place == Cloud implies w.boxOffered)
pure def signInVendor(w: Work, place: Driver, by: Actor): Work =
  if (place == Local) { ...w, localLogin: true } else { ...w, cloudLogin: true }

pure def alwaysCloudLoginOnlyWhereOffered(w: Work): bool = w.cloudLogin implies w.boxOffered
```

### Only the person adds a key, on which a harness in the cloud can drive their threads

A key is the person's own API key or pay as you go, and adding one needs the
person to have signed in to VibeCloud once, not a paired computer. A harness
on a key runs in the project's container; the key's cap is the agents
spec's. A harness can drive where the person signed it in, and in the cloud
also on their key.

```quint
pure def canAddCloudKey(w: Work, by: Actor): bool =
  w.signedUp and by == Person and not(w.cloudKey)
pure def addCloudKey(w: Work, by: Actor): Work = { ...w, cloudKey: true }

pure def mayDriveAt(place: Driver, w: Work): bool = signedInAt(place, w) or (place == Cloud and w.cloudKey)
```

### In the cloud a thread runs on the first of the person's box login and key, in their order, that has room

The order is the person's one list for the thread's vendor, with the account
they chose in the project counting where they chose one; only the person
rearranges it, and whether a login's window or a key's monthly limit has
room is the agents spec's
([Agents](../agents/index.md#story-keep-working-when-a-limit-hits)). A
thread the person puts in charge in the cloud, or hands to it, runs on the
first of the two in that order that has room, or on the first in the order
that is there when neither has room. The confirm of a handoff names that
account. Confirming it is the person's own choice for that thread, so no
question about a second account is asked and the project's new-work account
does not change; the thread then follows that account's windows. A thread in
the cloud stays on what it runs on until that goes.

```quint
pure def canSetOrder(w: Work, keyFirst: bool, by: Actor): bool = by == Person and keyFirst != w.keyFirst
pure def setOrder(w: Work, keyFirst: bool, by: Actor): Work = { ...w, keyFirst: keyFirst }

pure def canSetFull(w: Work, key: bool, full: bool, by: Actor): bool =
  by == VibeCloud and full != (if (key) w.keyFull else w.boxFull)
pure def setFull(w: Work, key: bool, full: bool, by: Actor): Work =
  if (key) { ...w, keyFull: full } else { ...w, boxFull: full }

pure def boxHasRoom(w: Work): bool = w.cloudLogin and not(w.boxFull)
pure def keyHasRoom(w: Work): bool = w.cloudKey and not(w.keyFull)
pure def cloudHasRoom(w: Work): bool = boxHasRoom(w) or keyHasRoom(w)

pure def cloudOnKey(w: Work): bool =
  if (boxHasRoom(w) and keyHasRoom(w)) w.keyFirst
  else if (keyHasRoom(w)) true
  else if (boxHasRoom(w)) false
  else w.cloudKey and (w.keyFirst or not(w.cloudLogin))

pure def alwaysOnTheKeyOnlyInTheCloud(w: Work): bool =
  w.onKey implies (w.driver == Cloud and not(w.vendorCloud) and w.cloudKey)

pure def stepACloudThreadKeepsWhatItRunsOn(before: Work, after: Work): bool =
  (before.driver == Cloud and after.driver == Cloud and after.onKey != before.onKey) implies
    ((before.onKey and not(after.cloudKey)) or (not(before.onKey) and not(after.cloudLogin)))

pure def sometimesOnTheKeyWhileTheBoxIsFull(w: Work): bool =
  w.driver == Cloud and w.onKey and w.cloudLogin and w.carried > 0

pure val eval_witness_sometimesOnTheKeyWhileTheBoxIsFull =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("offerBox", VibeCloud), ("signInVendor", Cloud, Person), ("addCloudKey", Person),
   ("startDriving", Local, Person), ("startTurn", LocalHarness), ("endTurn", 2, LocalHarness),
   ("setFull", false, true, VibeCloud), ("handOff", Cloud, Person))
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
project is paused, and not on my computer while it has gone quiet. In the
cloud it runs on the first of the person's box login and key in their order
that has room (above).

```quint
pure def canStartDriving(w: Work, place: Driver, by: Actor): bool =
  w.signedUp and by == Person and w.driver == Nobody and mayDriveAt(place, w) and
  not(w.paused) and not(place == Local and w.machineAway)
pure def startDriving(w: Work, place: Driver, by: Actor): Work =
  { ...w, driver: place, onKey: place == Cloud and cloudOnKey(w), carried: 0, turn: false,
    pending: Nobody }
```

### A login goes when the person signs out or VibeCloud deletes the cloud box, and a thread it was driving waits for a driver unless the person's key carries it in the cloud

The person removes either login at any time, also while a turn runs on it.
VibeCloud removes only the cloud box's, and only with the box or its offer:
when the person stops building in the organization (moved to Billing,
leaves, is removed or deletes their account), when VibeCloud withdraws the
box for that vendor, or when the organization is purged; always after the
running turn ends, never during one. A cloud box that sleeps keeps its
logins, and the sweeper never deletes a box that holds one
([Containers](../containers/index.md),
[Agents](../agents/index.md#story-bring-my-own-subscriptions)). Neither
harness removes a login. A login on the person's computer is theirs:
VibeCloud only forgets the computer's pairing
([below](#the-person-forgets-their-own-computer-only-when-no-turn-runs-on-it-and-its-harness-stops-driving-there)).
What the harness on my computer said of its vendor goes with its login. A
thread in the vendor's own cloud runs on neither login and stays there, a
thread in the cloud on the person's key is not touched, and a thread in the
cloud whose box login goes falls back to the person's key when they have one.
A turn the person's own sign-out cuts short ends there and sends nothing, so
the thread keeps its changes as of its last turn. A thread that waits has no
turn running and no handoff waiting.

```quint
pure def canRemoveVendorLogin(w: Work, place: Driver, by: Actor): bool =
  signedInAt(place, w) and (by == Person or (by == VibeCloud and place == Cloud and not(w.turn)))
pure def leftWith(left: Driver, w: Work): Work =
  { ...w, driver: left, onKey: w.onKey and left == Cloud,
    turn: w.turn and left != Nobody, pending: if (left == Nobody) Nobody else w.pending }
pure def ranOn(place: Driver, w: Work): bool =
  w.driver == place and not(w.vendorCloud) and not(place == Cloud and w.onKey)
pure def removeVendorLogin(w: Work, place: Driver, by: Actor): Work =
  val removed = if (place == Local) { ...w, localLogin: false, vendorHandsOff: false }
                else { ...w, cloudLogin: false }
  val onIt = ranOn(place, w)
  val left = if (onIt and not(place == Cloud and w.cloudKey)) Nobody else w.driver
  val cut = if (onIt) { ...removed, turn: false, onKey: place == Cloud and w.cloudKey } else removed
  leftWith(left, cut)
```

### A key goes when the person removes it or stops building, never under a running turn, and a thread in the cloud on it falls back to the box's login or waits for a driver

Only the person removes their key, and VibeCloud removes it when they stop
building in the organization (moved to Billing, leave, are removed or delete
their account); neither does it while a turn runs. A thread in the cloud on
the key goes on with the harness in the person's cloud box where they are
signed in there; otherwise it waits for a driver with its branch, its
uncommitted changes as of its last turn and its history. A thread on a login
or in the vendor's own cloud is not touched.

```quint
pure def canRemoveCloudKey(w: Work, by: Actor): bool =
  w.cloudKey and (by == Person or by == VibeCloud) and not(w.turn)
pure def removeCloudKey(w: Work, by: Actor): Work =
  val removed = { ...w, cloudKey: false, onKey: false }
  leftWith(if (w.driver == Cloud and w.onKey and not(w.cloudLogin)) Nobody else w.driver, removed)

pure def sometimesWaitingAfterTheKeyWent(w: Work): bool =
  w.driver == Nobody and not(w.cloudKey) and w.handoffs > 0 and w.uncommitted > 0

pure val eval_witness_sometimesWaitingAfterTheKeyWent =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("addCloudKey", Person), ("startDriving", Local, Person), ("startTurn", LocalHarness),
   ("endTurn", 2, LocalHarness), ("handOff", Cloud, Person), ("removeCloudKey", Person))
```

### The person forgets their own computer only when no turn runs on it, and its harness stops driving there

Only the person forgets a computer they paired, and VibeCloud forgets it when
their account is deleted, once no turn runs on it; never while a turn runs on
it. Forgetting the pairing is
all VibeCloud does to the computer: its vendor logins stay on it, but here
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
  val forgotten = { ...w, access: SignedOut, localLogin: false, vendorHandsOff: false, machineAway: false }
  leftWith(if (w.driver == Local) Nobody else w.driver, forgotten)

pure def alwaysLocalLoginOnlyOnAPairedComputer(w: Work): bool = w.localLogin implies w.access == SignedIn

pure def sometimesForgottenWithWorkWaiting(w: Work): bool =
  w.signedUp and w.access == SignedOut and w.driver == Nobody and w.uncommitted > 0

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

pure def driverQuiet(w: Work): bool = w.driver == Local and w.machineAway

pure def canRunHeavyCommand(w: Work, by: Actor): bool =
  w.driver != Nobody and seatOf(by) == w.driver and not(driverQuiet(w)) and not(w.paused)
pure def runHeavyCommand(w: Work, by: Actor): Work =
  { ...w, containerRuns: w.containerRuns + 1,
    machineRuns: if (w.driver == Local) w.machineRuns + 1 else w.machineRuns }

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
  (by == LocalHarness and w.access == SignedIn) or (by == CloudHarness and w.signedUp)
pure def askFromAgent(w: Work, ask: Ask, role: I::Role, answer: Answer, by: Actor): Work =
  if (not(fromTheAgent(ask))) { ...w, browserOpens: w.browserOpens + 1 }
  else if (not(roleAllows(role, ask))) { ...w, roleRefusals: w.roleRefusals + 1 }
  else if (not(ownerDoes(w, ask, answer))) { ...w, ownerRefusals: w.ownerRefusals + 1 }
  else { ...w, agentAsks: w.agentAsks + 1,
         agentStarts: if (startsSpending(ask)) w.agentStarts + 1 else w.agentStarts }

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
([Chat](../chat/index.md#the-project-chat-or-the-person-starts-a-thread-never-an-agent-and-it-starts-working-with-one-agent)),
or as projects refuses a new project while the organization's builds are
paused, its wallet is empty or it is suspended
([Projects](../projects/index.md)). While the project is paused no thread or
preview starts from the agent. The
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
move back to my computer only while that computer is awake.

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

```quint
pure def canStartTurn(w: Work, by: Actor): bool =
  w.driver != Nobody and seatOf(by) == w.driver and not(driverQuiet(w)) and not(w.turn) and
  w.pending == Nobody
pure def startTurn(w: Work, by: Actor): Work = { ...w, turn: true }

pure def canEndTurn(w: Work, edits: int, by: Actor): bool =
  w.turn and seatOf(by) == w.driver and edits >= 0 and not(driverQuiet(w))
pure def endTurn(w: Work, edits: int, by: Actor): Work =
  { ...w, turn: false, uncommitted: w.uncommitted + edits, entries: w.entries + 1,
    turns: w.turns + 1, note: w.turns + 1 }

pure def alwaysVibeCloudKeepsTheLatestNote(w: Work): bool =
  w.note == w.turns and 0 <= w.handedNote and w.handedNote <= w.note

pure def alwaysATurnRunsOnlyUnderADriver(w: Work): bool = w.turn implies w.driver != Nobody

pure def canCommitChanges(w: Work, by: Actor): bool =
  w.driver != Nobody and seatOf(by) == w.driver and w.uncommitted > 0 and not(driverQuiet(w))
pure def commitChanges(w: Work, by: Actor): Work =
  { ...w, commits: w.commits + 1, uncommitted: 0, carried: 0 }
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
my cloud box. Any other handoff to the cloud goes only while the box's login
or the key has room, onto the one the person's order picks
([above](#in-the-cloud-a-thread-runs-on-the-first-of-the-persons-box-login-and-key-in-their-order-that-has-room)),
and one back to my computer only while it is awake. While the project is paused only a vendor's own handoff goes
([below](#while-the-project-is-paused-no-handoff-starts-but-a-vendors-own-handoff-to-its-own-cloud)).
Asked for while a turn runs, it waits for that turn to end
([below](#a-handoff-asked-for-while-a-turn-runs-goes-when-that-turn-ends-with-the-changes-it-sent)).

```quint
pure def vendorTakes(target: Driver, w: Work): bool =
  w.driver == Local and target == Cloud and w.vendorHandsOff

pure def mayHandTo(w: Work, target: Driver): bool =
  w.driver != Nobody and target != Nobody and target != w.driver and
  (vendorTakes(target, w) or (target == Local and w.localLogin and not(w.machineAway)) or
   (target == Cloud and cloudHasRoom(w))) and
  (not(w.paused) or vendorTakes(target, w))

pure def moveTo(target: Driver, w: Work): Work =
  { ...w, driver: target, vendorCloud: vendorTakes(target, w),
    onKey: target == Cloud and not(vendorTakes(target, w)) and cloudOnKey(w), carried: w.uncommitted,
    handedNote: w.note, entries: w.entries + 1, handoffs: w.handoffs + 1, pending: Nobody }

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
longer go, because the project paused, the login or key it was going to went
or has no room, or the computer it was going back to went quiet, it does not
go and the thread stays where it is.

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

VibeCloud notices when the paired computer goes quiet, whether or not it
drives a thread: 2 minutes pass without a heartbeat from its harness, as when
its laptop closes. A turn running on it ends there and sends nothing. The
harness on it clears that when it is back. On screen a computer that has gone
quiet shows as asleep. While the project is paused the thread offers the
cloud only where the vendor's own handoff takes it; otherwise its strip is
the pause strip instead, even when the person has a cloud box or a key.

```quint
pure def canLeaveMachine(w: Work, by: Actor): bool =
  by == VibeCloud and w.access == SignedIn and not(w.machineAway)
pure def leaveMachine(w: Work, by: Actor): Work =
  { ...w, machineAway: true, turn: w.turn and w.driver != Local }

pure def canMachineBack(w: Work, by: Actor): bool = by == LocalHarness and w.machineAway
pure def machineBack(w: Work, by: Actor): Work = { ...w, machineAway: false }

pure def offersTheCloud(w: Work): bool =
  w.driver == Local and w.machineAway and canHandOff(w, Cloud, Person)

pure def alwaysQuietOnlyWhilePairedAndIdle(w: Work): bool =
  (w.machineAway implies w.access == SignedIn) and (driverQuiet(w) implies not(w.turn))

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

### The move back to my computer is offered only while that computer is awake

A handoff back that waits for a turn in the cloud does not go if the
computer has gone quiet by then.

```quint
pure def alwaysNoMoveBackToASleepingComputer(w: Work): bool = w.machineAway implies not(mayHandTo(w, Local))

pure def sometimesInTheCloudWhileMyComputerSleeps(w: Work): bool =
  w.driver == Cloud and w.machineAway and w.localLogin

pure val eval_witness_sometimesInTheCloudWhileMyComputerSleeps =
  (("requestCode", Person), ("confirmCode", Person), ("signInVendor", Local, Person),
   ("addCloudKey", Person), ("startDriving", Local, Person), ("leaveMachine", VibeCloud),
   ("handOff", Cloud, Person))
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

In the cloud it runs on the box's login or the key it went there on.

```quint
pure def alwaysDriverIsSignedIn(w: Work): bool =
  w.driver == Nobody or w.vendorCloud or (w.driver == Local and w.localLogin) or
  (w.driver == Cloud and (if (w.onKey) w.cloudKey else w.cloudLogin))
```

### A thread that has a driver is left without one only when the login or key it runs on goes

No turn, commit, command or handoff leaves it without one, a thread in the
vendor's own cloud never is, and a thread in the cloud keeps its driver while
the person's box login or key carries it. Forgetting the computer ends the
login on it here. When the login or key goes, the thread keeps its branch,
its uncommitted changes and its history until the person puts a harness
that can drive in charge again.

```quint
pure def stepDriverGoesOnlyWithItsLogin(before: Work, after: Work): bool =
  (before.driver != Nobody and after.driver == Nobody) implies
    (not(before.vendorCloud) and mayDriveAt(before.driver, before) and
     not(mayDriveAt(before.driver, after)) and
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
