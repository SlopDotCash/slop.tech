# Messaging and approvals

One request that waits on a person: a question an agent or VibeCloud asks,
or an approval for one change, which an agent raises or a member asks for. A person's own
risky action is an approval too, raised and given in one passkey step. It
is sent to everyone who may settle it, on the channels each paired and within
each one's quiet hours; the first answer settles it for all. When the change
is risky, it is given only with a passkey. Production
deploys, database restores and store submissions always need approval; what
is urgent and what else needs approval are the user's settings. A store
submission and a desktop release are a builder's own steps, never an agent's. Billing's spending alerts and its
daily wallet warnings, sent to the Owners and Billing members, are kinds a
person may mark urgent; marked, they are sent during quiet hours too
([Billing](../billing/index.md#alerts-go-out-at-50-80-and-100-of-the-cap-and-never-go-quiet-as-spend-grows)).
Times are whole hours, and a pairing code's life is whole minutes. Why: [PRD, Messaging and approvals](../product/prd.md#messaging-and-approvals).

## Story: Answer from anywhere

> As a builder, I want my agents' questions to reach me by push, Telegram or
> email, and to answer with a reply, so that work does not wait until I am
> back at my desk.

### A request is a question or an approval, and waits until it is settled

It also knows the change an approval is for and its spend in cents, the
channel it was settled on, the channels paired and those it was sent to,
whether a passkey was presented, the hours waited, whether quiet hours are
under way, whether its action was done, who raised it, whether it was the
person's own action approved by themselves, whether VibeCloud withdrew it,
the entries it added to the record, the channel a pairing code was last sent
to and how many minutes old that code is, and the user's settings: the kinds
marked urgent, the changes that need approval, the spend limit, and the
quiet-hours window and whether it is on.

```quint
import identity as I from "../identity"
type Actor = Person | Agent | VibeCloud
type Kind = Question | Approval
type Status = Unasked | Pending | Answered | Approved | Refused | Expired | Withdrawn
type Channel = NoChannel | Push | Telegram | Email | Session
type Change = ProductionDeploy | StoreSubmission | DesktopRelease | Deletion | DatabaseRestore | EditSecrets | CapRaise | Routine
type Ask = {
  kind: Kind, change: Change, cents: int, status: Status, answeredOn: Channel, paired: Set[Channel],
  delivered: Set[Channel], passkey: bool, waited: int, quiet: bool, spent: bool,
  raisedBy: Actor, bySelf: bool, withdrawn: bool, recorded: int, pairing: Channel, codeMinutes: int,
  urgentKinds: Set[Kind], needing: Set[Change], limit: int, quietOn: bool, quietStart: int, quietEnd: int
}

pure val spendLimit = 500

pure val initial: Ask = {
  kind: Question, change: Routine, cents: 0, status: Unasked, answeredOn: NoChannel, paired: Set(),
  delivered: Set(), passkey: false, waited: 0, quiet: false, spent: false,
  raisedBy: Agent, bySelf: false, withdrawn: false, recorded: 0, pairing: NoChannel, codeMinutes: 0,
  urgentKinds: Set(), limit: spendLimit, quietOn: false, quietStart: 22, quietEnd: 7,
  needing: Set(ProductionDeploy, StoreSubmission, DesktopRelease, Deletion, DatabaseRestore, EditSecrets)
}
```

### A channel is paired once, by the person, from a signed-in session

Telegram, email and each installed device that takes push are paired on
their own, so a request can reach several of them. A device takes push once
the person signs in on its installed web app and allows notifications there,
which registers it with VibeCloud; until then nothing can be pushed to it, so
it cannot be paired. The person pairs a channel by entering, in the session,
the code VibeCloud sent to it (below). A request already pending is sent to
the new channel, unless quiet hours hold it back. In the model, Push stands
for any one such device: every other device is paired, sent to and unpaired
the same way, each on its own.

```quint
pure def remote(channel: Channel): bool = channel == Push or channel == Telegram or channel == Email
pure def maySend(a: Ask): bool = not(a.quiet) or a.urgentKinds.contains(a.kind)
pure def sent(a: Ask): Set[Channel] = if (a.status == Pending and maySend(a)) a.paired else a.delivered

pure val codeLife = 10
pure def freshCodeFor(a: Ask, channel: Channel): bool = a.pairing == channel and a.codeMinutes < codeLife

pure def canPairChannel(a: Ask, by: Actor, origin: Channel, channel: Channel): bool =
  by == Person and origin == Session and remote(channel) and not(a.paired.contains(channel)) and
  freshCodeFor(a, channel)
pure def pairChannel(a: Ask, by: Actor, origin: Channel, channel: Channel): Ask =
  val joined = { ...a, paired: a.paired.union(Set(channel)), pairing: NoChannel, codeMinutes: 0 }
  { ...joined, delivered: sent(joined) }

pure def sometimesSentToTwoChannels(a: Ask): bool = a.delivered.contains(Push) and a.delivered.contains(Email)
pure val eval_witness_sometimesSentToTwoChannels = (
  ("sendPairingCode", Person, Session, Push), ("pairChannel", Person, Session, Push), ("raiseQuestion", Agent),
  ("sendPairingCode", Person, Session, Email), ("pairChannel", Person, Session, Email))
```

### A pairing code works once, for 10 minutes, and only for the channel it was sent to

The person asks for a code in a signed-in session, and VibeCloud sends one
to the channel: by email to the address, as a push to the device's
installed web app, registered as above, or as a message from the Telegram
bot, which the session links to. The
person enters it in the session. There is one code per pairing: asking again
replaces the earlier code, and pairing uses the code up. A code that is
older than 10 minutes, already used, replaced or sent for another channel
pairs nothing, and the session says the code is wrong or has expired and
offers to send a new one.

```quint
pure val minutesValues = Set(1, 5, 9, 10, 15)

pure def canSendPairingCode(a: Ask, by: Actor, origin: Channel, channel: Channel): bool =
  by == Person and origin == Session and remote(channel) and not(a.paired.contains(channel))
pure def sendPairingCode(a: Ask, by: Actor, origin: Channel, channel: Channel): Ask =
  { ...a, pairing: channel, codeMinutes: 0 }
pure def canWaitMinutes(a: Ask, minutes: int): bool = minutes > 0 and a.pairing != NoChannel
pure def waitMinutes(a: Ask, minutes: int): Ask =
  if (a.codeMinutes + minutes < codeLife) { ...a, codeMinutes: a.codeMinutes + minutes }
  else { ...a, pairing: NoChannel, codeMinutes: 0 }

pure def alwaysAWaitingCodeIsFreshAndForAnUnpairedChannel(a: Ask): bool =
  (a.pairing == NoChannel implies a.codeMinutes == 0) and
  (a.pairing != NoChannel implies
    (remote(a.pairing) and not(a.paired.contains(a.pairing)) and 0 <= a.codeMinutes and a.codeMinutes < codeLife))
pure def stepAChannelIsPairedOnlyByItsFreshCodeWhichIsThenUsedUp(before: Ask, after: Ask): bool =
  after.paired.forall(c => before.paired.contains(c) or (freshCodeFor(before, c) and after.pairing == NoChannel))

pure def sometimesACodeWaits(a: Ask): bool = a.pairing == Telegram and a.codeMinutes > 0
pure val eval_witness_sometimesACodeWaits =
  (("sendPairingCode", Person, Session, Telegram), ("waitMinutes", 5, Person))
```

### A paired channel can ask for status, and the reply changes nothing

The person asks for status from push, Telegram or email once that channel is
paired, and the reply comes back on that channel only: what is running and
what waits on the person, filtered as Waiting on you is, so it lists only
what they may answer, with dollars only when their role may see usage
([Identity](../identity/)). Asking settles nothing, sends nothing anywhere
else and changes no setting.

```quint
pure def canReadStatus(a: Ask, by: Actor, channel: Channel): bool =
  by == Person and remote(channel) and a.paired.contains(channel)
pure def readStatus(a: Ask, by: Actor, channel: Channel): Ask = a

pure def stepReadingStatusChangesNothing(before: Ask, via: str, after: Ask): bool =
  via == "readStatus" implies
    (after.status == before.status and after.answeredOn == before.answeredOn and
      after.delivered.subseteq(before.delivered) and before.delivered.subseteq(after.delivered) and
      after.paired.subseteq(before.paired) and before.paired.subseteq(after.paired) and
      after.needing.subseteq(before.needing) and before.needing.subseteq(after.needing) and
      after.urgentKinds.subseteq(before.urgentKinds) and before.urgentKinds.subseteq(after.urgentKinds) and
      after.limit == before.limit and after.quiet == before.quiet and after.pairing == before.pairing)
pure val eval_witness_canReadStatus = (
  ("sendPairingCode", Person, Session, Telegram), ("pairChannel", Person, Session, Telegram),
  ("readStatus", Person, Telegram))
```

### Only an approval can be risky, by its change or by what it spends

An approval names its change and what that spends; a question names neither.
Whether it is risky follows from those two, never from what was said about
it: a change other than routine work or a cap raise, or a spend above $5. A
cap raise counts as spend: what it spends is how much it raises the cap, so a
raise of $5 or less is not risky.

```quint
pure val centsValues = Set(-1, 0, 499, 500, 501, 10000)
pure def spendOnly(change: Change): bool = change == Routine or change == CapRaise
pure def risky(change: Change, cents: int): bool = not(spendOnly(change)) or cents > spendLimit
pure def isRisky(a: Ask): bool = risky(a.change, a.cents)

pure def alwaysOnlyAnApprovalIsRisky(a: Ask): bool = isRisky(a) implies a.kind == Approval
```

### An agent raises a question or an approval, VibeCloud only a question

VibeCloud asks a question about its own moves, such as moving work to the
person's second account of the same vendor or continuing a thread in the
cloud, and raises no approval. An agent raises no store submission and no
desktop release: each is a builder's own step from Ship
([Builds](../builds/)).

```quint
pure val buildersOwn = Set(StoreSubmission, DesktopRelease)

pure def canRaiseQuestion(a: Ask, by: Actor): bool = (by == Agent or by == VibeCloud) and a.status == Unasked
pure def raiseQuestion(a: Ask, by: Actor): Ask =
  val asked = { ...a, kind: Question, change: Routine, cents: 0, status: Pending, waited: 0, raisedBy: by }
  { ...asked, delivered: sent(asked) }
pure def canRaiseApproval(a: Ask, by: Actor, change: Change, cents: int): bool =
  ((by == Agent and not(buildersOwn.contains(change))) or (by == Person and memberAsks.contains(change))) and
  a.status == Unasked and cents >= 0
pure def raiseApproval(a: Ask, by: Actor, change: Change, cents: int): Ask =
  val asked = { ...a, kind: Approval, change: change, cents: cents, status: Pending, waited: 0, raisedBy: by }
  { ...asked, delivered: sent(asked) }

pure def alwaysVibeCloudOnlyAsksAQuestion(a: Ask): bool =
  (a.status != Unasked and a.raisedBy == VibeCloud) implies a.kind == Question
pure def alwaysAStoreSubmissionOrDesktopReleaseIsABuildersOwnStep(a: Ask): bool =
  (a.status != Unasked and a.kind == Approval and buildersOwn.contains(a.change)) implies a.bySelf
pure def sometimesVibeCloudAsks(a: Ask): bool = a.status == Pending and a.raisedBy == VibeCloud and a.kind == Question
pure val eval_witness_sometimesVibeCloudAsks = (
  ("sendPairingCode", Person, Session, Push), ("pairChannel", Person, Session, Push), ("raiseQuestion", VibeCloud))
```

### A member raises an approval only for production or a higher cap

A member asks for a change they may not make themselves: a production
deploy, as a Developer asks for production on Ship, or a higher cap, as a
Developer on a thread paused at the cap asks an Owner or a Billing member to
raise it. A database restore is an Owner's or Admin's own step, or an
agent's request; no member asks for one. A store submission or a desktop
release is a builder's own step
([below](#a-persons-own-risky-action-on-the-approval-list-goes-ahead-only-after-their-passkey-in-a-session)).
A member raises no question.

```quint
pure val memberAsks = Set(ProductionDeploy, CapRaise)

pure def alwaysAMemberRaisesOnlyTheseApprovals(a: Ask): bool =
  (a.status != Unasked and a.raisedBy == Person and not(a.bySelf)) implies
    (a.kind == Approval and memberAsks.contains(a.change))
pure def sometimesAMemberAsksForProduction(a: Ask): bool =
  a.status == Pending and a.raisedBy == Person and a.change == ProductionDeploy
pure val eval_witness_sometimesAMemberAsksForProduction = (
  ("sendPairingCode", Person, Session, Push), ("pairChannel", Person, Session, Push),
  ("raiseApproval", Person, ProductionDeploy, 0))
pure def sometimesAMemberIsGivenAHigherCap(a: Ask): bool =
  a.status == Approved and a.raisedBy == Person and not(a.bySelf) and a.change == CapRaise
pure val eval_witness_sometimesAMemberIsGivenAHigherCap = (
  ("sendPairingCode", Person, Session, Push), ("pairChannel", Person, Session, Push),
  ("raiseApproval", Person, CapRaise, 1000), ("presentPasskey", Person, Session), ("approve", Person, Session))
```

### Nothing is sent to a channel that is not paired, and a pending request is sent as soon as it may be

A settled request keeps the record of where it was sent, even after a channel
is unpaired.

```quint
pure def alwaysSentOnlyToAPairedChannel(a: Ask): bool =
  a.delivered.forall(c => a.status != Unasked and (a.status == Pending implies a.paired.contains(c)))
pure def alwaysSentAsSoonAsItMayBe(a: Ask): bool =
  (a.status == Pending and maySend(a)) implies a.paired.subseteq(a.delivered)
```

### During quiet hours only an urgent request is sent, and the rest arrive when they end

Quiet hours are a daily window of whole hours in the person's time zone,
such as 22:00 to 07:00. Only the person, from a signed-in session, sets the
window, turns it on or off and marks what is urgent; it starts off, set to
22:00 to 07:00. While the window is on, VibeCloud starts quiet hours when it
opens and ends them when it closes, by the clock, and sends what was held
the moment they end; turning the window off ends any quiet hours under way
the same way. Urgent is the user's mark on a kind of request, never the
request's own claim, and a request held back is sent the moment its kind is
marked.

```quint
pure def canMarkUrgent(a: Ask, by: Actor, origin: Channel): bool = by == Person and origin == Session
pure def markUrgent(a: Ask, by: Actor, origin: Channel, kind: Kind, urgent: bool): Ask =
  val marked = { ...a, urgentKinds: if (urgent) a.urgentKinds.union(Set(kind)) else a.urgentKinds.exclude(Set(kind)) }
  { ...marked, delivered: sent(marked) }

pure val startHourValues = Set(-1, 0, 7, 22, 24)
pure val endHourValues = Set(-1, 0, 7, 22, 24)
pure def wholeHour(h: int): bool = 0 <= h and h < 24
pure def canSetQuietHours(a: Ask, by: Actor, origin: Channel, startHour: int, endHour: int, on: bool): bool =
  by == Person and origin == Session and wholeHour(startHour) and wholeHour(endHour) and startHour != endHour
pure def setQuietHours(a: Ask, by: Actor, origin: Channel, startHour: int, endHour: int, on: bool): Ask =
  val windowed = { ...a, quietOn: on, quietStart: startHour, quietEnd: endHour, quiet: a.quiet and on }
  { ...windowed, delivered: sent(windowed) }
pure def canStartQuietHours(a: Ask, by: Actor): bool = by == VibeCloud and a.quietOn and not(a.quiet)
pure def startQuietHours(a: Ask, by: Actor): Ask = { ...a, quiet: true }
pure def canEndQuietHours(a: Ask, by: Actor): bool = by == VibeCloud and a.quiet
pure def endQuietHours(a: Ask, by: Actor): Ask =
  val woken = { ...a, quiet: false }
  { ...woken, delivered: sent(woken) }

pure def alwaysQuietHoursAreAWindowOfWholeHoursThatIsOn(a: Ask): bool =
  wholeHour(a.quietStart) and wholeHour(a.quietEnd) and a.quietStart != a.quietEnd and (a.quiet implies a.quietOn)
pure def stepOnlyThePersonSetsTheQuietHoursWindow(before: Ask, via: str, after: Ask): bool =
  via == "setQuietHours" or
  (after.quietOn == before.quietOn and after.quietStart == before.quietStart and after.quietEnd == before.quietEnd)

pure def stepQuietHoursHoldBackWhatIsNotUrgent(before: Ask, after: Ask): bool =
  (after.quiet and not(after.delivered.subseteq(before.delivered))) implies after.urgentKinds.contains(after.kind)
pure def stepOnlyThePersonMarksWhatIsUrgent(before: Ask, via: str, after: Ask): bool =
  via == "markUrgent" or
  (after.urgentKinds.subseteq(before.urgentKinds) and before.urgentKinds.subseteq(after.urgentKinds))
```

### A question is answered by the person's reply on a channel it was sent to, or in a session

Only a request the person settled names a channel, and a given approval that
later expired still names where it was given. A reply by push, Telegram or
email came from that very channel, which the request had been sent to.

```quint
pure def reachedOn(channel: Channel, a: Ask): bool =
  channel == Session or (remote(channel) and a.delivered.contains(channel))
pure def canAnswer(a: Ask, by: Actor, channel: Channel): bool =
  by == Person and a.status == Pending and a.kind == Question and reachedOn(channel, a)
pure def answer(a: Ask, by: Actor, channel: Channel): Ask = { ...a, status: Answered, answeredOn: channel }
pure def settledByPerson(a: Ask): bool = a.status == Answered or a.status == Approved or a.status == Refused

pure def alwaysRepliesComeFromWhereItWasSent(a: Ask): bool =
  (settledByPerson(a) implies a.answeredOn != NoChannel) and
  (a.answeredOn != NoChannel implies (settledByPerson(a) or a.status == Expired)) and
  (a.answeredOn == NoChannel or reachedOn(a.answeredOn, a))
```

### A question can be answered from Telegram, and quiet hours can hold a request back

```quint
pure def sometimesAnsweredByAReply(a: Ask): bool = a.status == Answered and a.answeredOn == Telegram
pure def sometimesHeldBackByQuietHours(a: Ask): bool =
  a.status == Pending and a.quiet and a.paired.exists(c => not(a.delivered.contains(c)))
pure val eval_witness_sometimesAnsweredByAReply = (
  ("sendPairingCode", Person, Session, Telegram), ("pairChannel", Person, Session, Telegram),
  ("raiseQuestion", Agent), ("answer", Person, Telegram))
pure val eval_witness_sometimesHeldBackByQuietHours = (
  ("setQuietHours", Person, Session, 22, 7, true), ("startQuietHours", VibeCloud),
  ("sendPairingCode", Person, Session, Push), ("pairChannel", Person, Session, Push), ("raiseQuestion", Agent))
```

## Story: Step up for anything risky

> As a builder, I want anything risky to wait for my passkey, for one action
> and for one day only, so that a stolen phone or a forged reply cannot
> deploy, delete or spend.

### Production deploys, database restores and store submissions always need approval

They stay on the list whatever the user's setting says, so no agent deploys to
production or restores a database without asking, and no builder submits a
build to a store without their passkey.

```quint
pure val alwaysNeeded = Set(ProductionDeploy, DatabaseRestore, StoreSubmission)

pure def alwaysProductionDeploysRestoresAndStoreSubmissionsNeedApproval(a: Ask): bool = alwaysNeeded.subseteq(a.needing)
```

### The rest is the user's setting, by default desktop releases, deletions, secret changes and any spend above $5

Routine work under the spend limit needs none; a cap raise and a deletion
are never an agent's own step. A cap raise is a raise of a project's or the
organization's cap ([Billing](../billing/)). A key's monthly limit is not a
cap: only the person whose key it is sets it, signed in
([Agents](../agents/)); no agent sets it or asks anyone to raise it, and no
approval exists for it. An agent asks for them whatever the setting
says: a cap raise of the Owners and Billing members, a deletion of the Owners
and Admins. It changes secrets without asking only when the person who
started its thread is an Owner or an Admin, who may change them, and that
person's setting does not list secret changes; otherwise it asks the Owners
and Admins. It takes no store submission or desktop release at all. Any
other work of an agent goes ahead without asking only when the setting of
the person who started its thread says it needs no approval.

Routine work, shown as "Everything else an agent does", is every other step
an agent takes on its thread: running a command, starting a sub-agent and
handing the thread in for review
([Chat](../chat/index.md#only-the-agent-on-a-working-thread-starts-sub-agents-and-commands)).
When the person puts it on the list, each such step waits for an approval
sent to the Owners and Admins, which a reply can give unless it spends more
than $5.

What an action spends is its quoted price, such as a new monthly fee's
monthly amount; metered work (checks, machine time,
inference) never counts against the limit, which the caps govern. A deletion
is deleting a project, closing the organization or deleting one's own account.
Removing a member, leaving a team, deleting a machine, removing an agent account,
removing a PRD section or story and removing a domain are not deletions: each
needs only a plain confirmation and adds no approval to the record.

```quint
pure def needsApproval(needing: Set[Change], limit: int, change: Change, cents: int): bool =
  needing.contains(change) or cents > limit
pure def neededByDefault(change: Change, cents: int): bool = needsApproval(initial.needing, initial.limit, change, cents)

pure def lawTheDefaultIsTheListAndAnySpendAboveFiveDollars(cents: int): bool =
  neededByDefault(ProductionDeploy, cents) and neededByDefault(StoreSubmission, cents) and
  neededByDefault(DesktopRelease, cents) and neededByDefault(Deletion, cents) and
  neededByDefault(DatabaseRestore, cents) and neededByDefault(EditSecrets, cents) and
  (neededByDefault(Routine, cents) iff cents > 500) and (neededByDefault(CapRaise, cents) iff cents > 500)

pure def agentMayProceed(needing: Set[Change], limit: int, change: Change, cents: int, starter: I::Role): bool =
  cents >= 0 and not(needsApproval(needing, limit, change, cents)) and
  change != CapRaise and change != Deletion and not(buildersOwn.contains(change)) and
  (change == EditSecrets implies I::may(starter, I::ManageSecrets))
pure def canProceed(a: Ask, by: Actor, change: Change, cents: int, starter: I::Role): bool =
  by == Agent and agentMayProceed(a.needing, a.limit, change, cents, starter)
pure def proceed(a: Ask, by: Actor, change: Change, cents: int, starter: I::Role): Ask = a

pure def lawAnAgentGoesAheadAloneOnlyWithRoutineWorkOrAnOwnersOrAdminsSecrets(
  change: Change, cents: int, limit: int, starter: I::Role): bool =
  agentMayProceed(alwaysNeeded, limit, change, cents, starter) implies
    (change == Routine or (change == EditSecrets and (starter == I::Owner or starter == I::Admin)))
```

### What needs approval beyond production deploys, database restores and store submissions is the user's setting

Only the person, from a signed-in session, puts a change on the list, takes
it off or sets the spend limit, so an agent cannot excuse its own work. A
production deploy, a database restore or a store submission is never taken off.

```quint
pure def canRequireApproval(a: Ask, by: Actor, origin: Channel, change: Change, required: bool): bool =
  by == Person and origin == Session and (required or not(alwaysNeeded.contains(change)))
pure def requireApproval(a: Ask, by: Actor, origin: Channel, change: Change, required: bool): Ask =
  { ...a, needing: if (required) a.needing.union(Set(change)) else a.needing.exclude(Set(change)) }
pure def canSetSpendLimit(a: Ask, by: Actor, origin: Channel, cents: int): bool =
  by == Person and origin == Session and cents >= 0
pure def setSpendLimit(a: Ask, by: Actor, origin: Channel, cents: int): Ask = { ...a, limit: cents }

pure def stepOnlyTheUsersSettingChangesWhatNeedsApproval(before: Ask, via: str, after: Ask): bool =
  via == "requireApproval" or via == "setSpendLimit" or (after.limit == before.limit and
    after.needing.subseteq(before.needing) and before.needing.subseteq(after.needing))

pure def sometimesRoutineWorkNeedsApprovalAndDeletionsDoNot(a: Ask): bool =
  a.needing.contains(Routine) and not(a.needing.contains(Deletion)) and a.limit < spendLimit
pure val eval_witness_sometimesRoutineWorkNeedsApprovalAndDeletionsDoNot = (("setSpendLimit", Person, Session, 0),
  ("requireApproval", Person, Session, Routine, true), ("requireApproval", Person, Session, Deletion, false))
```

### Only the person presents a passkey, on the approval page of a pending risky approval

The page is opened in a session; a reply cannot present a passkey. For the
person's own action that needs approval, the passkey is presented in that
action's dialog, and for a cap set to settle a raise of more than $5, in the
cap's dialog, each also in a session (below).

```quint
pure def canPresentPasskey(a: Ask, by: Actor, origin: Channel): bool =
  by == Person and origin == Session and a.status == Pending and isRisky(a) and not(a.passkey)
pure def presentPasskey(a: Ask, by: Actor, origin: Channel): Ask = { ...a, passkey: true }
```

### Only the person asked gives or declines an approval, and gives a risky one only in a session, after the passkey

Declining is always safe, so a reply is enough to decline; in the model,
declining is `refuse` and a declined request is `Refused`. Who is asked
follows the organization's roles
([PRD, Identity and teams](../product/prd.md#identity-and-teams)): a higher
cap goes to the Owners and Billing members, who may set caps; a production
deploy, a database restore, a deletion, a secret change, spend above the
limit or routine work the user puts on the list to the Owners and Admins. A
store submission or a desktop release is never sent to anyone: the builder
who takes it gives its approval with their own passkey (below). A question,
from an agent or from VibeCloud, goes to the
person who started its thread. Each of them is sent the request, and the
first answer settles it for all
([below](#the-first-answer-settles-a-request-for-everyone-it-was-sent-to-and-nothing-settles-it-again));
the bell and Waiting on you show a person only what they may settle. What an
agent must ask follows the Ask me first list and spend limit of the person
who started its thread, and a person's own action follows their own. Giving or declining adds one entry to the record.

```quint
pure def canApprove(a: Ask, by: Actor, channel: Channel): bool =
  by == Person and a.status == Pending and a.kind == Approval and reachedOn(channel, a) and
  (isRisky(a) implies (channel == Session and a.passkey))
pure def approve(a: Ask, by: Actor, channel: Channel): Ask =
  { ...a, status: Approved, answeredOn: channel, recorded: a.recorded + 1 }

pure def canRefuse(a: Ask, by: Actor, channel: Channel): bool =
  by == Person and a.status == Pending and a.kind == Approval and reachedOn(channel, a)
pure def refuse(a: Ask, by: Actor, channel: Channel): Ask =
  { ...a, status: Refused, answeredOn: channel, recorded: a.recorded + 1 }
```

### A person's own risky action on the approval list goes ahead only after their passkey, in a session

A person's own change that their approval list names, or that spends more
than their spend limit, is one approval, raised by the person and given by
their passkey in the same step, and its action is done at once. Such changes
are an Owner's or Admin's production deploy, database restore, secret change
or deletion of a project, an Owner's closing of the organization, deleting
one's own account, a builder's store submission or desktop release, a
builder's acceptance of a monthly fee, and an Owner's or Billing member's
top-up, cap raise or refund, each of these last three spending more than the
limit, which is $5 unless the person changed it. This holds whether or not
the change is risky: a person who lowered their limit to $2 gives a $3
top-up with their passkey too. A builder is an Owner, Admin or Developer.
Its approval is its own entry in Team › Activity, approved by self. A
Developer asks for production instead, and deletes no project. The passkey
dialog offers Cancel: cancelling raises nothing, declines nothing and
leaves no record. A person's own action that their list does not name and
that spends no more than their limit, such as a desktop release once
desktop releases are switched off, needs no approval: it goes ahead with no
passkey and adds no approval to the record ([Builds](../builds/)).

```quint
pure def canActOwn(a: Ask, by: Actor, origin: Channel, change: Change, cents: int): bool =
  by == Person and origin == Session and a.status == Unasked and cents >= 0 and
  needsApproval(a.needing, a.limit, change, cents)
pure def actOwn(a: Ask, by: Actor, origin: Channel, change: Change, cents: int): Ask =
  { ...a, kind: Approval, change: change, cents: cents, status: Approved, answeredOn: Session, passkey: true,
    waited: 0, spent: true, raisedBy: Person, bySelf: true, recorded: a.recorded + 1 }

pure def alwaysApprovedBySelfIsTheOwnActionDoneWithAPasskey(a: Ask): bool =
  a.bySelf implies (a.raisedBy == Person and a.kind == Approval and a.status == Approved and a.passkey and
    a.answeredOn == Session and a.spent)
pure def sometimesOwnDeployApprovedBySelf(a: Ask): bool = a.bySelf and a.change == ProductionDeploy and a.recorded == 1
pure val eval_witness_sometimesOwnDeployApprovedBySelf = (
  ("sendPairingCode", Person, Session, Push), ("pairChannel", Person, Session, Push),
  ("actOwn", Person, Session, ProductionDeploy, 0))
pure def sometimesOwnSpendOverALoweredLimitApprovedBySelf(a: Ask): bool = a.bySelf and not(isRisky(a))
pure val eval_witness_sometimesOwnSpendOverALoweredLimitApprovedBySelf =
  (("setSpendLimit", Person, Session, 200), ("actOwn", Person, Session, Routine, 300))
```

### Every approval given, declined or expired is recorded once, a person's own as approved by self

The entry says who, when and from which channel, and Owners and Admins read
it in Team › Activity, under Approvals
([Identity](../identity/index.md#every-membership-change-rename-and-staff-action-is-recorded-once-and-only-an-owner-or-an-admin-reads-the-record)).
An approval that expires unanswered or is withdrawn is recorded once too, as
expired. A person's own approval is its own entry, approved by self. A
question, a request still pending and a cancelled passkey dialog add none,
and neither doing the approved action nor a given approval expiring unused
adds a second approval entry. The action itself is its own entry, written
by the spec that does it: a deploy or a secret change by
[Hosting](../hosting/index.md#every-production-deploy-rollback-and-secret-change-is-recorded-once),
an account deletion by Identity.

```quint
pure def alwaysEachSettledApprovalIsRecordedOnce(a: Ask): bool =
  a.recorded == (if (a.kind == Approval and (a.answeredOn != NoChannel or a.status == Expired)) 1 else 0)
```

### The person unpairs a channel from a signed-in session, and a pending request is no longer sent to it or settled from it

Each device is unpaired on its own: a lost phone is unpaired from a session
while the person's other devices stay paired, and a reply from it can no
longer answer or decline. Deleting the person's account unpairs every
channel and device of theirs at once and drops any pairing code waiting
([Identity](../identity/)), so nothing is sent to them again.

```quint
pure def canUnpairChannel(a: Ask, by: Actor, origin: Channel, channel: Channel): bool =
  by == Person and origin == Session and a.paired.contains(channel)
pure def unpairChannel(a: Ask, by: Actor, origin: Channel, channel: Channel): Ask =
  { ...a, paired: a.paired.exclude(Set(channel)),
    delivered: if (a.status == Pending) a.delivered.exclude(Set(channel)) else a.delivered }

pure def canUnpairEveryChannel(a: Ask, by: Actor): bool = by == VibeCloud
pure def unpairEveryChannel(a: Ask, by: Actor): Ask =
  { ...a, paired: Set(), delivered: if (a.status == Pending) Set() else a.delivered, pairing: NoChannel, codeMinutes: 0 }

pure def sometimesUnpairedWhilePending(a: Ask): bool =
  a.status == Pending and not(a.paired.contains(Telegram)) and a.answeredOn == NoChannel
pure val eval_witness_sometimesUnpairedWhilePending = (
  ("sendPairingCode", Person, Session, Telegram), ("pairChannel", Person, Session, Telegram),
  ("raiseQuestion", Agent), ("unpairChannel", Person, Session, Telegram))
```

### A risky approval is never given by a text reply

What is risky is what needs approval by default, whatever the user's
setting says now. Only an approval is given, declined or expired; only a
question is answered or ends unanswered when withdrawn; and a passkey is
presented only for a risky approval or a person's own action.

```quint
pure def lawRiskyIsWhatNeedsApprovalByDefault(change: Change, cents: int): bool =
  risky(change, cents) iff neededByDefault(change, cents)

pure def alwaysRiskyIsGivenOnlyWithAPasskey(a: Ask): bool =
  ((a.status == Approved and isRisky(a)) implies (a.passkey and a.answeredOn == Session)) and
  (a.passkey implies ((isRisky(a) or a.bySelf) and a.status != Unasked))
pure def alwaysEachKindIsSettledItsOwnWay(a: Ask): bool =
  ((a.status == Answered or a.status == Withdrawn) implies a.kind == Question) and
  ((a.status == Approved or a.status == Refused or a.status == Expired) implies a.kind == Approval)
```

### An approval expires after 24 hours, and a question waits as long as it takes

The day runs from the moment the approval is raised and does not stop when
it is given: a given approval that is not used within the day expires too.
A question waits until it is answered; a pending approval or question that
VibeCloud withdraws ends sooner
([below](#vibecloud-withdraws-a-pending-request-when-its-raiser-or-its-place-is-gone)).
Each approval keeps its own clock, 24 hours from when it was raised; none is
closed with the others when a calendar day ends
([Hosting](../hosting/)). An approval that expires unanswered adds one entry
to the record. For the thread an agent's approval came from, an approval
that expires unanswered counts as declined, and the agent may ask again
([Chat](../chat/)).

```quint
pure val expiry = 24
pure val hoursValues = Set(1, 12, 23, 24, 48)
pure def atMost(n: int, cap: int): int = if (n < cap) n else cap

pure def canElapse(a: Ask, hours: int): bool =
  hours > 0 and a.kind == Approval and (a.status == Pending or (a.status == Approved and not(a.spent)))
pure def elapse(a: Ask, hours: int): Ask =
  val total = atMost(a.waited + hours, expiry)
  if (total < expiry) { ...a, waited: total }
  else if (a.status == Pending) { ...a, waited: total, status: Expired, recorded: a.recorded + 1 }
  else { ...a, waited: total, status: Expired }

pure def alwaysALiveApprovalIsUnderADayOld(a: Ask): bool =
  0 <= a.waited and a.waited <= expiry and (a.status == Expired implies (a.waited >= expiry or a.withdrawn)) and
  ((a.status == Pending or a.status == Approved) implies a.waited < expiry)

pure def sometimesGivenButExpiredUnused(a: Ask): bool = a.status == Expired and a.answeredOn == Session
pure val eval_witness_sometimesGivenButExpiredUnused = (("raiseApproval", Agent, Deletion, 0),
  ("presentPasskey", Person, Session), ("approve", Person, Session), ("elapse", 24, Person))
```

### VibeCloud withdraws a pending request when its raiser or its place is gone

VibeCloud withdraws a pending request a member raised when that member stops
being a member (removed, leaving or deleting their account) or moves to a
role that does not build ([Identity](../identity/)), and any pending request
when the organization is suspended, its project is deleted or the thread it
came from is closed ([Chat](../chat/)). A withdrawn approval expires at once, is
recorded once, as expired, and shows as expired to all; a withdrawn question
ends unanswered and adds nothing to the record. Only a pending request is
withdrawn, and only VibeCloud withdraws one.

```quint
pure def canWithdraw(a: Ask, by: Actor): bool = by == VibeCloud and a.status == Pending
pure def withdraw(a: Ask, by: Actor): Ask =
  if (a.kind == Approval) { ...a, status: Expired, withdrawn: true, recorded: a.recorded + 1 }
  else { ...a, status: Withdrawn, withdrawn: true }

pure def alwaysAWithdrawnRequestWasNeverAnswered(a: Ask): bool =
  (a.withdrawn implies (a.answeredOn == NoChannel and not(a.spent) and
    ((a.kind == Approval and a.status == Expired) or (a.kind == Question and a.status == Withdrawn)))) and
  (a.status == Withdrawn implies a.withdrawn)
pure def stepOnlyVibeCloudWithdrawsAPendingRequest(before: Ask, via: str, after: Ask): bool =
  (after.withdrawn and not(before.withdrawn)) implies (via == "withdraw" and before.status == Pending)
pure def stepAWithdrawnRequestStaysWithdrawn(before: Ask, after: Ask): bool = before.withdrawn implies after.withdrawn

pure def sometimesAnApprovalWithdrawnWithinTheDay(a: Ask): bool =
  a.status == Expired and a.withdrawn and a.waited < expiry
pure val eval_witness_sometimesAnApprovalWithdrawnWithinTheDay =
  (("raiseApproval", Person, ProductionDeploy, 0), ("withdraw", VibeCloud))
pure def sometimesAQuestionWithdrawn(a: Ask): bool = a.status == Withdrawn
pure val eval_witness_sometimesAQuestionWithdrawn = (("raiseQuestion", Agent), ("withdraw", VibeCloud))
```

### The first answer settles a request for everyone it was sent to, and nothing settles it again

A request is sent to every person who may settle it, each on their own
channels and within their own quiet hours. Once one of them answers, gives or
declines it, the others see it as "Settled by" and the name of who
answered, and a later reply from any of them settles nothing; an expired
request shows as expired to all. The one move left is that a given approval
not yet used can expire. When the request came from an agent's thread,
settling it is the thread's answer: given or declined, it sends the thread
back to work, or, while builds are paused or the person who started the
thread has left, the thread keeps the answer and goes back to work when
builds resume or a builder continues it ([Chat](../chat/)).

```quint
pure def stepSettledStaysSettled(before: Ask, after: Ask): bool =
  (before.status != Unasked and before.status != Pending) implies
    (after.answeredOn == before.answeredOn and (after.status == before.status or
      (before.status == Approved and not(before.spent) and after.status == Expired)))
```

### Setting a cap at least as high as a pending raise asks settles that ask as approved

While an ask to raise a cap is pending, from a member or an agent, an Owner
or a Billing member, who may set caps, may set that cap directly, in a
session. If they raise it
by at least what the ask asked, the ask is settled as approved by them from
the session, its action is done, and it is recorded once as approved; a raise
of more than $5 is made with their passkey, as giving the ask would be. The
others it was sent to see "Settled by" their name and "Approved". The cap
change itself is recorded by [Billing](../billing/). Setting the cap lower
than asked, or a new month, leaves the ask pending until it is answered or
expires.

```quint
pure def canRaiseCapDirectly(a: Ask, by: Actor, origin: Channel, role: I::Role, cents: int): bool =
  by == Person and origin == Session and I::may(role, I::SetCaps) and
  a.status == Pending and a.kind == Approval and a.change == CapRaise and cents >= a.cents
pure def raiseCapDirectly(a: Ask, by: Actor, origin: Channel, role: I::Role, cents: int): Ask =
  { ...a, status: Approved, answeredOn: Session, passkey: isRisky(a), spent: true, recorded: a.recorded + 1 }

pure def sometimesAnAskSettledBySettingTheCap(a: Ask): bool =
  a.status == Approved and a.change == CapRaise and a.raisedBy == Person and not(a.bySelf) and a.spent
pure val eval_witness_sometimesAnAskSettledBySettingTheCap =
  (("raiseApproval", Person, CapRaise, 1000), ("raiseCapDirectly", Person, Session, I::Billing, 1000))
```

### An approval is for one action

Only a given approval that has not expired lets its action go ahead, once.

```quint
pure def canPerform(a: Ask): bool = a.status == Approved and not(a.spent)
pure def perform(a: Ask): Ask = { ...a, spent: true }
pure def alwaysOnlyAGivenApprovalIsSpent(a: Ask): bool = a.spent implies a.status == Approved
pure def stepASpentApprovalStaysSpent(before: Ask, after: Ask): bool = before.spent implies after.spent
```

### A risky action can be done after a passkey, a plain approval given by a reply, and an unanswered one expires

```quint
pure def sometimesRiskyActionDone(a: Ask): bool = isRisky(a) and a.spent
pure def sometimesApprovedByAReply(a: Ask): bool = a.status == Approved and a.answeredOn == Email
pure def sometimesExpiredUnanswered(a: Ask): bool = a.status == Expired and a.answeredOn == NoChannel
pure val eval_witness_sometimesRiskyActionDone = (("raiseApproval", Agent, ProductionDeploy, 0),
  ("presentPasskey", Person, Session), ("approve", Person, Session), ("perform", Agent))
pure val eval_witness_sometimesApprovedByAReply = (
  ("sendPairingCode", Person, Session, Email), ("pairChannel", Person, Session, Email),
  ("raiseApproval", Agent, Routine, 499), ("approve", Person, Email))
```
