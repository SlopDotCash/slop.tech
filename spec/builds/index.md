# App builds and stores

One store or desktop target of one app, which asks something of the user:
the checklist only the user can finish, the signing key, the build, the test
track, the submission for store review and the store's answer or, for a
desktop target, the public download, and the device session the app is tried
in. The person is a member who may build, as identity sets the roles: an
Owner, an Admin or a Developer. Each step here that a person takes is such a
person's own step from Ship, never an agent's: adding a target, completing
the checklist, whose key item adds the signing key, choosing to ship Windows
unsigned or later adding a signing identity,
starting and stopping a build, submitting a build, always after their own
passkey, releasing a download, after their own passkey when their approval
setting lists desktop releases, and opening a device session. None of these
is among the asks handoff gives an agent. The store accounts, the API keys and
the signing keys belong to the organization: uploaded once and reused by
every project. A store or desktop build builds the latest checked version of
main and writes no branch. Each submission to a store, the store's answer and
each desktop release are recorded once in the organization's Activity. Builds
and device sessions are metered as billing prices them: neither has a quoted
cost, and neither asks an approval for what it spends. While billing pauses the project's builds, or while staff suspend
its organization, no build or device session starts here. Times are whole
seconds. Why: [PRD, App
builds and stores](../product/prd.md#app-builds-and-stores).

## Story: Build for every screen

> As a builder, I want my project built for the web, phones and desktops on
> machines I do not own, so that I ship everywhere without a Mac, a Windows
> PC or a build pipeline.

### An app is built for the web, as an installable web app, and for iOS, Android, macOS and Windows

VibeCloud operates the runner each one is built on: a Mac for the Apple
targets, Windows for Windows, a Linux container for the rest.

```quint
type Platform = Web | WebApp | Ios | Android | MacOs | Windows
type Runner = LinuxContainer | MacRunner | WindowsRunner

pure def builtOn(target: Platform): Runner =
  if (target == Ios or target == MacOs) MacRunner
  else if (target == Windows) WindowsRunner
  else LinuxContainer
```

### Only the web targets ask nothing of the user

iOS needs four items: the user's Apple Developer membership, an App Store
Connect API key, the app's first record in App Store Connect, and the
privacy answers. Android needs three: the user's Play Console account, Play
API access, and the app's first record in the Play Console. macOS needs a
Developer ID certificate, and Windows the user's choice of a signing
identity or of shipping unsigned. The organization holds the Apple Developer
membership, the App Store Connect API key, the Play Console account, Play API
access, the Developer ID certificate and the Windows signing identity, and
every project reuses them; only the app record and the privacy answers are
each app's own. The App Store Connect API key and the Play API access let
VibeCloud upload the build: each is uploaded once, kept encrypted for the
organization and released only to the step that uploads.

```quint
pure def itemsFor(target: Platform): int =
  if (target == Web or target == WebApp) 0
  else if (target == Ios) 4
  else if (target == Android) 3
  else 1

pure def orgItemsFor(target: Platform): int =
  if (target == Ios or target == Android) 2
  else if (target == MacOs or target == Windows) 1
  else 0

pure def lawTheOrganizationsItemsAreAmongATargetsItems(target: Platform): bool =
  0 <= orgItemsFor(target) and orgItemsFor(target) <= itemsFor(target)
```

### A target starts with only what its organization does not hold yet open on its checklist, and no build

A member who may build adds the target from Ship. Its checklist opens with
every item for the first app of an organization; for a later app, whose
organization already holds its store account, API key and signing key, only
the app's own items are open and the key is present. `tracked` is the number
of the build on the test track, `sent` the number of the build last sent for
store review, `released` the number of the build the store has put live, and
`download` the number of the build that is the public download, 0 for none.
`submission` is where the latest submission stands: sent and waiting for the
store, in the store's review, or the store's answer. On screen the steps are
the test track, "Apple review" or "Play review", and last the release track
chosen at submission, "App Store" or "Google Play" before any submission.

```quint
type Actor = Person | Agent | Staff
type Build = NotBuilt | Building | Signing | Built | Failed | Stopped
type Submission = NotSubmitted | Submitted | InReview | Rejected | Released
type Device = NoDevice | Live | Ended
type StoreTarget = {
  platform: Platform, added: bool,
  todo: int, hasKey: bool, unsigned: bool, build: Build, keyOut: bool, started: int, tracked: int,
  submission: Submission, submissions: int, sent: int, released: int,
  rejections: int, download: int, releases: int, listed: bool, approvals: int, recorded: int,
  device: Device, idle: int, billed: int, opened: int, recordings: int,
  paused: bool, waiting: bool, charged: int, suspended: bool, turns: int, posted: int
}

pure val initial: StoreTarget = {
  platform: Ios, added: false,
  todo: 0, hasKey: false, unsigned: false, build: NotBuilt, keyOut: false, started: 0, tracked: 0,
  submission: NotSubmitted, submissions: 0, sent: 0, released: 0,
  rejections: 0, download: 0, releases: 0, listed: false, approvals: 0, recorded: 0,
  device: NoDevice, idle: 0, billed: 0, opened: 0, recordings: 0,
  paused: false, waiting: false, charged: 0, suspended: false, turns: 0, posted: 0
}

pure def memberMay(t: StoreTarget, by: Actor): bool = by == Person and not(t.suspended)

pure def canAddTarget(t: StoreTarget, target: Platform, held: bool, by: Actor): bool =
  memberMay(t, by) and not(t.added) and itemsFor(target) > 0
pure def addTarget(t: StoreTarget, target: Platform, held: bool, by: Actor): StoreTarget =
  { ...t, platform: target, added: true, hasKey: held,
    todo: if (held) itemsFor(target) - orgItemsFor(target) else itemsFor(target) }

pure def alwaysATargetAsksNoMoreThanItsItems(t: StoreTarget): bool =
  t.todo <= itemsFor(t.platform) and
  (not(t.added) implies (t.todo == 0 and not(t.hasKey) and not(t.unsigned) and t.build == NotBuilt))

pure def stepANewTargetAsksOnlyWhatTheOrganizationLacks(before: StoreTarget, via: str, after: StoreTarget): bool =
  via == "addTarget" implies
    (after.build == NotBuilt and not(after.unsigned) and
      after.todo == itemsFor(after.platform) - (if (after.hasKey) orgItemsFor(after.platform) else 0))

pure def sometimesALaterAppStartsWithWhatTheOrganizationHolds(t: StoreTarget): bool =
  t.added and t.hasKey and t.build == NotBuilt and t.todo > 0 and
  t.todo == itemsFor(t.platform) - orgItemsFor(t.platform)

pure val eval_witness_sometimesALaterAppStartsWithWhatTheOrganizationHolds = ("addTarget", Ios, true, Person)
```

### Only a person, never the agent, ticks off a checklist item or adds the signing key

The person is a member who may build. On screen the checklist is "Your
part", and the key has no step of its own: it comes with one item of Your
part, and completing that item adds it. For iOS and Android that item is
uploading the store's API key (the App Store Connect API key, Play API
access), from which VibeCloud generates the signing key once; for macOS and
Windows it is uploading the certificate or signing identity. Either way it
is kept encrypted for the organization. So while a target lacks its key, its
key item is still open: the other items can all be done, never that one, and
a target whose checklist is complete has its key, unless it is a Windows
target that ships unsigned. The only key added outside Your part is a
signing identity for such a target, as the next rule says, and no key is
added while a build is underway. Once the target is added its checklist
only counts down, and never below zero.

```quint
pure def keyItemOpen(t: StoreTarget): bool = not(t.hasKey) and not(t.unsigned)

pure def canCompleteItem(t: StoreTarget, by: Actor): bool =
  memberMay(t, by) and t.todo > (if (keyItemOpen(t)) 1 else 0)
pure def completeItem(t: StoreTarget, by: Actor): StoreTarget = { ...t, todo: t.todo - 1 }

pure def canCompleteKeyItem(t: StoreTarget, by: Actor): bool =
  memberMay(t, by) and t.added and keyItemOpen(t) and t.todo > 0 and not(underway(t))
pure def completeKeyItem(t: StoreTarget, by: Actor): StoreTarget = { ...t, todo: t.todo - 1, hasKey: true }

pure def alwaysChecklistIsNotNegative(t: StoreTarget): bool = t.todo >= 0
pure def alwaysACompleteChecklistHasItsKey(t: StoreTarget): bool =
  (t.added and t.todo == 0 and not(t.unsigned)) implies t.hasKey
pure def stepChecklistOnlyCountsDown(before: StoreTarget, after: StoreTarget): bool =
  before.added implies after.todo <= before.todo

pure def sometimesAKeyCameWithItsItem(t: StoreTarget): bool =
  t.added and t.hasKey and t.todo > itemsFor(t.platform) - orgItemsFor(t.platform)

pure val eval_witness_sometimesAKeyCameWithItsItem = (
  ("addTarget", Ios, false, Person), ("completeKeyItem", Person))
```

### A Windows target may ship unsigned: choosing it completes its checklist and adds no key

Only a member who may build chooses it, in Your part, after a warning that
Windows will tell people the app is from an unknown publisher; it takes the
place of the signing identity item. Its builds then skip the signing step,
and the installer and the update feed carry no signature. Only such a
target has a key added outside Your part: a member who may build adds a
signing identity to it later, while no build is underway, and that signs
every build that starts after it.

```quint
pure def canShipUnsigned(t: StoreTarget, by: Actor): bool =
  memberMay(t, by) and t.added and t.platform == Windows and t.todo > 0 and not(t.hasKey) and not(t.unsigned)
pure def shipUnsigned(t: StoreTarget, by: Actor): StoreTarget = { ...t, todo: t.todo - 1, unsigned: true }

pure def canAddKey(t: StoreTarget, by: Actor): bool =
  memberMay(t, by) and t.added and t.unsigned and not(t.hasKey) and not(underway(t))
pure def addKey(t: StoreTarget, by: Actor): StoreTarget = { ...t, hasKey: true, unsigned: false }

pure val eval_witness_canAddKey = (("addTarget", Windows, false, Person), ("shipUnsigned", Person), ("addKey", Person))

pure def alwaysOnlyAWindowsTargetShipsUnsigned(t: StoreTarget): bool =
  t.unsigned implies (t.platform == Windows and not(t.hasKey) and t.todo == 0)

pure def sometimesAnUnsignedBuildFinished(t: StoreTarget): bool = t.unsigned and t.build == Built

pure val eval_witness_sometimesAnUnsignedBuildFinished = (
  ("addTarget", Windows, false, Person), ("shipUnsigned", Person), ("startBuild", Person), ("finishBuild", Person))
```

### A store build cannot start until the checklist is complete and a signing key is present

So a target that has ever built has both. A desktop build needs the same,
except that a Windows target that ships unsigned needs no key. A member who
may build starts it from Ship with Build; no agent does. One build runs at a
time, and builds are numbered from 1 as they start. No build starts while
builds are paused or the organization is suspended, as the rules below say.

```quint
pure def underway(t: StoreTarget): bool = t.build == Building or t.build == Signing
pure def hasWhatABuildNeeds(t: StoreTarget): bool = t.added and t.todo == 0 and (t.hasKey or t.unsigned)

pure def canStartBuild(t: StoreTarget, by: Actor): bool =
  memberMay(t, by) and hasWhatABuildNeeds(t) and not(underway(t)) and not(t.paused)
pure def startBuild(t: StoreTarget, by: Actor): StoreTarget =
  { ...t, build: Building, started: t.started + 1, waiting: false }

pure def alwaysBuildHadWhatItNeeds(t: StoreTarget): bool =
  t.build != NotBuilt implies hasWhatABuildNeeds(t)
```

### A build can start once the user has done their part

```quint
pure def sometimesBuildStarted(t: StoreTarget): bool = t.build == Building
```

### While builds are paused no store build, desktop build or device session starts

The project's builds are paused exactly when
[billing pauses them](../billing/index.md#a-projects-builds-and-previews-are-paused-exactly-when-its-own-spend-has-reached-its-own-cap-or-everyones-are):
at its own cap or the organization's, when the wallet is empty, or when the
plan charge was declined. Pausing and resuming are billing's step, never a
member's here, as
[nothing starts for a stopped project](../containers/index.md#nothing-starts-for-a-stopped-project).
While they stay paused no build starts and no device session opens: in place
of Try on iPhone, Try on Android, Try on Mac, Try on PC, Try in browser and
Try again, the
target offers billing's one action for the pause, raise the cap (Ask to
raise the cap to a member who may not), top up or Use another card; Build
asks for a build that waits, as the next rule says. A build or a session
already going when builds pause goes on; how long a stage may finish is
Later in the PRD, and the seconds it works after the pause are charged
nothing, as
[containers charge nothing while a project is stopped](../containers/index.md#nothing-is-charged-for-a-container-while-its-project-is-stopped).

```quint
pure def canSetPaused(t: StoreTarget, paused: bool): bool = paused != t.paused
pure def setPaused(t: StoreTarget, paused: bool): StoreTarget =
  if (not(paused) and t.waiting and not(t.suspended))
    { ...t, paused: false, waiting: false, build: Building, started: t.started + 1 }
  else { ...t, paused: paused }

pure def stepNothingStartsWhilePaused(before: StoreTarget, after: StoreTarget): bool =
  (before.paused and after.paused) implies
    (after.started == before.started and after.opened == before.opened)

pure def sometimesABuildWentOnWhilePaused(t: StoreTarget): bool = t.paused and underway(t)

pure val eval_witness_sometimesABuildWentOnWhilePaused = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("startBuild", Person), ("setPaused", true, Person))
```

### A build asked for while builds are paused waits on its target, and starts when they resume

A member who may build may still press Build on a target whose checklist is
complete, which has a signing key or ships unsigned, and has no build
underway. The build waits on the target as "Build N paused" with why, in
billing's words (the cap reached, the wallet empty, the trial credit used up
or the plan charge declined), beside billing's one action for it. One build
waits at a time, and only while builds are paused: the step that resumes
them starts it. Suspending the organization drops it, as the next rule
says.

```quint
pure def canAskToBuild(t: StoreTarget, by: Actor): bool =
  memberMay(t, by) and t.paused and not(t.waiting) and hasWhatABuildNeeds(t) and not(underway(t))
pure def askToBuild(t: StoreTarget, by: Actor): StoreTarget = { ...t, waiting: true }

pure def alwaysABuildWaitsOnlyWhilePaused(t: StoreTarget): bool =
  t.waiting implies (t.paused and hasWhatABuildNeeds(t) and not(underway(t)))

pure def stepAWaitingBuildStartsWhenBuildsResume(before: StoreTarget, after: StoreTarget): bool =
  (before.waiting and not(after.waiting) and not(after.suspended)) implies
    (not(after.paused) and after.build == Building and after.started == before.started + 1)

pure def sometimesABuildWaitsOnThePause(t: StoreTarget): bool = t.waiting

pure val eval_witness_sometimesABuildWaitsOnThePause = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("setPaused", true, Person), ("askToBuild", Person))
```

### Suspending the organization stops a build underway, ends a live session and drops a waiting build, and nothing here starts until it is reinstated

Staff suspend and reinstate the organization, as
[identity](../identity/index.md) says. Suspending stops a build underway,
which reads "Stopped" and gives its key back; ends a live device session,
which leaves its recording and is billed no more; and drops a build waiting
on the pause, which reads "Stopped: suspended". The test track, a build with
the store and the download stay as they were. While suspended, members only
read and pay: no target is added, nothing on Your part changes, no build
starts or is asked for, no session opens, nothing is submitted and no
download is released, and billing resuming builds starts nothing. A build
already with the store stays there and the store still answers. Reinstating
restarts nothing: a member builds or opens a session again.

```quint
pure def canSuspend(t: StoreTarget, by: Actor): bool = by == Staff and not(t.suspended)
pure def suspend(t: StoreTarget, by: Actor): StoreTarget =
  val ending = t.device == Live
  { ...t, suspended: true, waiting: false, keyOut: false,
    build: if (underway(t)) Stopped else t.build,
    device: if (ending) Ended else t.device,
    recordings: if (ending) t.recordings + 1 else t.recordings,
    posted: if (ending) t.posted + 1 else t.posted }

pure def canReinstate(t: StoreTarget, by: Actor): bool = by == Staff and t.suspended
pure def reinstate(t: StoreTarget, by: Actor): StoreTarget = { ...t, suspended: false }

pure def alwaysASuspendedTargetRunsNothing(t: StoreTarget): bool =
  t.suspended implies (not(underway(t)) and not(t.waiting) and t.device != Live)

pure def stepNothingStartsWhileSuspended(before: StoreTarget, after: StoreTarget): bool =
  (before.suspended or after.suspended) implies
    (after.started == before.started and after.opened == before.opened and
      after.tracked == before.tracked and after.sent == before.sent and after.download == before.download)

pure def stepWhileSuspendedMembersOnlyRead(before: StoreTarget, after: StoreTarget): bool =
  (before.suspended and after.suspended) implies
    (after.added == before.added and after.todo == before.todo and after.hasKey == before.hasKey and
      after.unsigned == before.unsigned and after.submissions == before.submissions and
      after.releases == before.releases and after.waiting == before.waiting)

pure def sometimesASessionEndedBySuspension(t: StoreTarget): bool =
  t.suspended and t.device == Ended and t.recordings > 0

pure val eval_witness_sometimesASessionEndedBySuspension = (("openDevice", Person), ("suspend", Staff))

pure def sometimesABuildStoppedBySuspension(t: StoreTarget): bool = t.suspended and t.build == Stopped

pure val eval_witness_sometimesABuildStoppedBySuspension = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("startBuild", Person), ("suspend", Staff))

pure val eval_witness_canReinstate = (("suspend", Staff), ("reinstate", Staff))
```

## Story: Reach the store

> As a builder, I want a signed build on a test track, and nothing sent for
> store review without my say, so that I reach the store without handing
> over my keys or my name.

### The signing key is released only to the step that signs, and taken back when that step ends

A build archives the app before it signs, a step shown on screen as
"packaging". A build can fail before or while it signs; either way the key
is back. A build that ships unsigned never signs, so its key is never out.

```quint
pure def canBeginSigning(t: StoreTarget): bool = t.build == Building and t.hasKey
pure def beginSigning(t: StoreTarget): StoreTarget = { ...t, build: Signing, keyOut: true }

pure def canFailBuild(t: StoreTarget): bool = underway(t)
pure def failBuild(t: StoreTarget): StoreTarget = { ...t, build: Failed, keyOut: false }

pure def alwaysKeyIsOutOnlyWhileSigning(t: StoreTarget): bool = t.keyOut iff (t.build == Signing)
```

### A member who may build can stop a build underway, and the key comes back

Stop is on the build in Ship and in N running. Closing the organization,
which staff do, stops it too, and so does suspending it, as the rule on
suspension says. The build
reads "Stopped" on screen, and the seconds it ran up to the stop are billed
as any build's are. As when a build fails, the test track, a build with the
store and the download stay as they were. No agent stops a build.

```quint
pure def canStopBuild(t: StoreTarget, by: Actor): bool = underway(t) and (by == Person or by == Staff)
pure def stopBuild(t: StoreTarget, by: Actor): StoreTarget = { ...t, build: Stopped, keyOut: false }

pure def stepStoppingABuildLeavesTheRestAsItWas(before: StoreTarget, via: str, after: StoreTarget): bool =
  via == "stopBuild" implies
    (after.build == Stopped and not(after.keyOut) and after.tracked == before.tracked and
      after.submission == before.submission and after.sent == before.sent and
      after.download == before.download)

pure def sometimesStoppedWithTheLastBuildStillThere(t: StoreTarget): bool = t.build == Stopped and t.tracked > 0

pure val eval_witness_sometimesStoppedWithTheLastBuildStillThere = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("startBuild", Person), ("beginSigning", Person), ("finishBuild", Person),
  ("startBuild", Person), ("beginSigning", Person), ("stopBuild", Person))
```

### A build that signs, or a Windows build that ships unsigned, goes to the test track, and no other build is there

It replaces the build that was there. A build that has not finished is never
on the track. A build already sent stays with the store.

```quint
pure def canFinishBuild(t: StoreTarget): bool = t.build == Signing or (t.build == Building and t.unsigned)
pure def finishBuild(t: StoreTarget): StoreTarget = { ...t, build: Built, keyOut: false, tracked: t.started }

pure def alwaysTheTrackHoldsTheLastBuildThatFinished(t: StoreTarget): bool =
  0 <= t.tracked and t.tracked <= t.started and ((t.build == NotBuilt) iff (t.started == 0)) and
  ((t.build == Built) iff (t.tracked == t.started and t.tracked > 0))
```

### A build that starts, fails or is stopped leaves the test track as it was

Only a build that finishes changes what is on the track.

```quint
pure def stepOnlyAFinishedBuildChangesTheTrack(before: StoreTarget, after: StoreTarget): bool =
  after.tracked != before.tracked implies
    ((before.build == Signing or (before.build == Building and before.unsigned)) and after.build == Built)

pure def sometimesFailedWithTheLastBuildStillThere(t: StoreTarget): bool =
  t.build == Failed and t.tracked > 0 and t.submission == Submitted

pure val eval_witness_sometimesFailedWithTheLastBuildStillThere = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("startBuild", Person), ("beginSigning", Person), ("finishBuild", Person), ("submitForReview", Person),
  ("startBuild", Person), ("failBuild", Person))
```

### A released key always comes back

This assumes the signing step is not put off for ever: it finishes, fails or
is stopped.

```quint
pure def leadsToKeyTakenBack(t: StoreTarget, later: StoreTarget): bool = t.keyOut implies not(later.keyOut)

pure val fair_finishBuild = "weak"
```

### Submitting for review waits for a person's approval

A member who may build submits the build on the test track from Ship while
no build is with the store; a build already released is not submitted
again. Their own passkey is the approval: the request and its approval are
one step, always taken in a session, and approvals records it as approved by
self. Cancelling the passkey sends nothing. No setting lets a submission go
without that approval, and no agent submits a build.

```quint
pure def isStore(target: Platform): bool = target == Ios or target == Android
pure def isDesktop(target: Platform): bool = target == MacOs or target == Windows

pure def canSubmitForReview(t: StoreTarget, by: Actor): bool =
  memberMay(t, by) and isStore(t.platform) and t.tracked > 0 and
  (t.submission == NotSubmitted or t.submission == Rejected or
    (t.submission == Released and t.tracked > t.sent))
pure def submitForReview(t: StoreTarget, by: Actor): StoreTarget =
  { ...t, submission: Submitted, submissions: t.submissions + 1, approvals: t.approvals + 1,
    sent: t.tracked, recorded: t.recorded + 1 }
```

### A build sent for store review stays with the store until the store answers

The store takes the build into its review, then approves or rejects it. No
newer build on the track, and nothing VibeCloud does, takes it back.

```quint
pure def withTheStore(s: Submission): bool = s == Submitted or s == InReview

pure def canBeginStoreReview(t: StoreTarget): bool = t.submission == Submitted
pure def beginStoreReview(t: StoreTarget): StoreTarget = { ...t, submission: InReview }

pure def stepASubmissionStaysWithTheStoreUntilItAnswers(before: StoreTarget, after: StoreTarget): bool =
  withTheStore(before.submission) implies
    (after.sent == before.sent and
      (withTheStore(after.submission) or after.submission == Released or after.submission == Rejected))
```

### A submission names one release track: App Store or TestFlight external testers for iOS, Google Play or Closed testing for Android

The person chooses the track when the build is sent, and only these are
offered. Each is reached through Apple's or Google's review, as the rules
below say. The test track every build that signs is uploaded to
(TestFlight internal testing, Play internal testing, shown simply as
TestFlight and Play testing) is not a release track, and no other target
has one.

```quint
type ReleaseTrack = AppStore | TestFlightExternal | GooglePlay | PlayClosedTesting

pure def releaseTracks(target: Platform): Set[ReleaseTrack] =
  if (target == Ios) Set(AppStore, TestFlightExternal)
  else if (target == Android) Set(GooglePlay, PlayClosedTesting)
  else Set()
```

### The store's approval puts the build live with no second approval

The person approved it when it was sent, so nothing more is asked of them:
the build goes live on the release track chosen when it was sent. Only the
store's approval changes the live build, and it is always the build that was
sent.

```quint
pure def canReleaseInStore(t: StoreTarget): bool = t.submission == InReview
pure def releaseInStore(t: StoreTarget): StoreTarget =
  { ...t, submission: Released, released: t.sent, recorded: t.recorded + 1 }

pure def alwaysTheReleaseWasSent(t: StoreTarget): bool =
  0 <= t.released and t.released <= t.sent and t.sent <= t.tracked and
  ((withTheStore(t.submission) or t.submission == Rejected) implies t.sent > 0)

pure def stepOnlyTheStoresApprovalReleases(before: StoreTarget, after: StoreTarget): bool =
  after.released != before.released implies
    (before.submission == InReview and after.submission == Released and after.released == before.sent)

pure def sometimesReleased(t: StoreTarget): bool = t.released > 0 and t.submission == Released
```

### The store's rejection shows on the target and in the thread that submitted it, and waits on the person

The target shows "Rejected" with the store's reason. A build is submitted
from Ship, which reports to the project chat, so the project chat is the
thread that submitted it and gets a message carrying that reason. The
rejection stands in Waiting on you of every member who may build until a
build is submitted again: the same build, once the store's request is met
outside the app, or a newer one. Nothing is sent again without a new
approval.

```quint
pure def waitsOnYou(t: StoreTarget): bool = t.submission == Rejected

pure def canRejectInStore(t: StoreTarget): bool = t.submission == InReview
pure def rejectInStore(t: StoreTarget): StoreTarget =
  { ...t, submission: Rejected, rejections: t.rejections + 1, recorded: t.recorded + 1 }

pure def stepARejectionWaitsOnYouUntilAskedAgain(before: StoreTarget, after: StoreTarget): bool =
  after.rejections >= before.rejections and
  (after.rejections != before.rejections implies
    (before.submission == InReview and after.submission == Rejected and after.rejections == before.rejections + 1)) and
  (before.submission == Rejected implies (after.submission == Rejected or after.submission == Submitted))

pure def sometimesReleasedAfterARejection(t: StoreTarget): bool = t.submission == Released and t.rejections >= 1

pure val eval_witness_sometimesReleasedAfterARejection = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("startBuild", Person), ("beginSigning", Person), ("finishBuild", Person), ("submitForReview", Person),
  ("beginStoreReview", Person), ("rejectInStore", Person), ("submitForReview", Person),
  ("beginStoreReview", Person), ("releaseInStore", Person))
```

### A desktop build becomes the public download only when a member who may build releases it, and installed apps update to it from the feed

The member releases the build on the test track from Ship. When their
approval setting lists desktop releases, as it does by default, the release
goes only after their own passkey, which is its approval; when it does not,
the release goes at once with no approval. No store reviews it: it becomes
the download at once. The update feed offers `download`, so installed apps
update to the released build and to no other. The download is always a
build that has been on the track, newer than the one before it. A Windows
target that ships unsigned offers an installer and a feed with no signature.

```quint
pure def canPublishDownload(t: StoreTarget, listed: bool, by: Actor): bool =
  memberMay(t, by) and isDesktop(t.platform) and t.tracked > t.download
pure def publishDownload(t: StoreTarget, listed: bool, by: Actor): StoreTarget =
  { ...t, download: t.tracked, releases: t.releases + 1, listed: listed,
    approvals: if (listed) t.approvals + 1 else t.approvals, recorded: t.recorded + 1 }

pure def alwaysTheDownloadWasOnTheTrack(t: StoreTarget): bool = 0 <= t.download and t.download <= t.tracked

pure def stepTheDownloadChangesOnlyOnAnApproval(before: StoreTarget, after: StoreTarget): bool =
  after.download != before.download implies
    (after.download == before.tracked and after.releases == before.releases + 1 and
      (if (after.listed) after.approvals == before.approvals + 1 else after.approvals == before.approvals))

pure def sometimesDownloadPublished(t: StoreTarget): bool = t.download > 0 and t.listed

pure val eval_witness_sometimesDownloadPublished = (
  ("addTarget", MacOs, true, Person), ("startBuild", Person), ("beginSigning", Person),
  ("finishBuild", Person), ("publishDownload", true, Person))

pure def sometimesReleasedWithNoApproval(t: StoreTarget): bool =
  t.download > 0 and not(t.listed) and t.approvals == 0

pure val eval_witness_sometimesReleasedWithNoApproval = (
  ("addTarget", Windows, false, Person), ("shipUnsigned", Person), ("startBuild", Person),
  ("finishBuild", Person), ("publishDownload", false, Person))
```

### Every submission uses up one approval

```quint
pure def stepSubmissionUsesAnApproval(before: StoreTarget, after: StoreTarget): bool =
  after.submissions == before.submissions or
  (after.submissions == before.submissions + 1 and after.approvals == before.approvals + 1)
```

### Each approval here is for one submission or one desktop release

Every store submission has its own, and a desktop release has one when the
releasing member's setting lists desktop releases. A submission is always of
a build that was on the test track.

```quint
pure def alwaysEachApprovalIsForOneSubmissionOrRelease(t: StoreTarget): bool =
  0 <= t.submissions and 0 <= t.releases and t.submissions <= t.approvals and
  t.approvals <= t.submissions + t.releases and
  (t.submission != NotSubmitted implies t.tracked > 0)
```

### A second build can be submitted, with a second approval

```quint
pure def sometimesSubmittedAgain(t: StoreTarget): bool =
  t.submission == Submitted and t.submissions >= 2 and t.approvals >= 2

pure val eval_witness_sometimesSubmittedAgain = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("startBuild", Person), ("beginSigning", Person), ("finishBuild", Person), ("submitForReview", Person),
  ("beginStoreReview", Person), ("releaseInStore", Person), ("startBuild", Person),
  ("beginSigning", Person), ("finishBuild", Person), ("submitForReview", Person))
```

### Every store submission, store answer and desktop release is recorded once

Each adds one entry to Team › Activity, saying who, when and from which
channel: a submission with the build and the store, the store's approval or
rejection with the build and, for a rejection, the store's reason, and a
desktop release with the build. The store taking a build into its review is
not recorded. The approval that let a submission or a release through is its
own entry, written by Approvals as approved by self, and not counted here.

```quint
pure def recordedHere(via: str): bool =
  via == "submitForReview" or via == "releaseInStore" or via == "rejectInStore" or via == "publishDownload"

pure def stepSubmissionsAnswersAndReleasesAreRecorded(before: StoreTarget, via: str, after: StoreTarget): bool =
  recordedHere(via) implies after.recorded == before.recorded + 1
```

### Nothing else in builds adds an entry to the record, and nothing takes one away

```quint
pure def stepOnlySubmissionsAnswersAndReleasesAddAnEntry(before: StoreTarget, via: str, after: StoreTarget): bool =
  not(recordedHere(via)) implies after.recorded == before.recorded
```

## Story: Try it on a device I don't own

> As a builder, I want my agent to try the app on a simulator, an emulator,
> a browser or a desktop I do not own, and to pay only for the seconds it is
> open, so that I see it work on a phone I never bought.

A member who may build opens a session from its target in Ship, with "Try
on iPhone", "Try on Android", "Try on Mac" or "Try on PC", or, for the web
app, from Ship › Web with "Try in browser", and it is shown where it was
opened. The web app needs no target: its browser session is kept for the
project, not on a store or desktop target, and follows the same rules as a
device session, which the rules below state of one session. An agent then
drives the session, as the next rule says; the person can only stop it, or
try again, which opens a new one. No agent opens a session.

### A session is driven by one new agent turn on the project chat, which gets its result and recording

Opening a session starts a new turn on the project chat, the root thread
Ship reports to, on the opener's new-work account as
[agents](../agents/index.md) routes it. Its brief is fixed: open the build
and walk its first screens. When the session ends, however it ends, its
result and its recording are posted on the project chat.

```quint
pure def alwaysEachSessionIsOneTurnReportedOnTheProjectChat(t: StoreTarget): bool =
  t.turns == t.opened and t.posted == t.recordings
```

### Each target is tried on its own kind of device

The iOS Simulator needs a Mac, the Android emulator and the browser run on
Linux, and a Windows build is tried on a desktop.

```quint
type DeviceKind = Simulator | Emulator | Browser | Desktop

pure def triedOn(target: Platform): DeviceKind =
  if (target == Ios) Simulator
  else if (target == Android) Emulator
  else if (target == Web or target == WebApp) Browser
  else Desktop

pure def lawADeviceRunsWhereItsTargetIsBuilt(target: Platform): bool =
  (triedOn(target) == Simulator implies builtOn(target) == MacRunner) and
  ((triedOn(target) == Emulator or triedOn(target) == Browser) implies builtOn(target) == LinuxContainer) and
  (builtOn(target) == WindowsRunner implies triedOn(target) == Desktop)
```

### A run opens a session, using it starts its idle time again, and it ends when the run ends

Only a member who may build opens one. No session opens while builds are
paused or the organization is suspended.

```quint
pure def canOpenDevice(t: StoreTarget, by: Actor): bool = memberMay(t, by) and t.device != Live and not(t.paused)
pure def openDevice(t: StoreTarget, by: Actor): StoreTarget =
  { ...t, device: Live, idle: 0, opened: t.opened + 1, turns: t.turns + 1 }

pure def canUseDevice(t: StoreTarget): bool = t.device == Live
pure def useDevice(t: StoreTarget): StoreTarget = { ...t, idle: 0 }

pure def canEndRun(t: StoreTarget): bool = t.device == Live
pure def endRun(t: StoreTarget): StoreTarget =
  { ...t, device: Ended, recordings: t.recordings + 1, posted: t.posted + 1 }
```

### Time passing bills a live session by the second, and closes it after 10 idle minutes

Seconds past the limit are not billed: the session was already gone. Each
billed second is charged, except while builds are paused.

```quint
pure val idleLimit = 600
pure val secondsValues = Set(1, 60, 599, 600, 3600)

pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def canElapse(t: StoreTarget, seconds: int): bool = seconds > 0 and t.device == Live
pure def elapse(t: StoreTarget, seconds: int): StoreTarget =
  val billable = atMost(seconds, idleLimit - t.idle)
  val total = t.idle + billable
  val owed = if (t.paused) t.charged else t.charged + billable
  if (total >= idleLimit)
    { ...t, device: Ended, idle: total, billed: t.billed + billable, charged: owed,
      recordings: t.recordings + 1, posted: t.posted + 1 }
  else { ...t, idle: total, billed: t.billed + billable, charged: owed }
```

### A live session has been idle for less than the limit

```quint
pure def alwaysLiveSessionIsUnderTheIdleLimit(t: StoreTarget): bool =
  0 <= t.idle and t.idle <= idleLimit and (t.device == Live implies t.idle < idleLimit) and t.billed >= 0
```

### Only a live session is billed, one second for each second it stayed open

```quint
pure def stepOnlyALiveSessionIsBilled(before: StoreTarget, after: StoreTarget): bool =
  after.billed >= before.billed and
  (before.device != Live implies after.billed == before.billed) and
  (after.billed > before.billed implies after.billed - before.billed == after.idle - before.idle)
```

### A session open when builds pause goes on, its seconds billed and charged nothing

Seconds billed while builds are not paused are charged, one for one; the
seconds of a session that goes on after the pause are billed on it and
charged nothing, and what is not charged then is not owed later.

```quint
pure def alwaysChargedNoMoreThanBilled(t: StoreTarget): bool = 0 <= t.charged and t.charged <= t.billed

pure def stepNothingIsChargedForASessionWhilePaused(before: StoreTarget, after: StoreTarget): bool =
  if (before.paused) after.charged == before.charged
  else after.charged - before.charged == after.billed - before.billed

pure def sometimesASessionWentOnWhilePaused(t: StoreTarget): bool =
  t.paused and t.device == Live and t.billed > t.charged

pure val eval_witness_sometimesASessionWentOnWhilePaused = (
  ("openDevice", Person), ("setPaused", true, Person), ("elapse", 60, Person))
```

### A session can end with its run, or be closed for idling

```quint
pure def sometimesEndedWithItsRun(t: StoreTarget): bool = t.device == Ended and t.idle < idleLimit and t.billed > 0
pure def sometimesClosedAtTheIdleLimit(t: StoreTarget): bool = t.device == Ended and t.idle >= idleLimit
```

### Every session that ends leaves a recording, kept 30 days

The agent drives the device, so the recording is how the builder sees the
app work: the target, or Ship › Web for the browser, shows it as "Watch
recording". It is kept 30 days; deleting it then is Later in the PRD, so
here a recording is made and never taken away. A session that ends makes
exactly one, and nothing else makes one.

```quint
pure def alwaysEveryEndedSessionIsRecorded(t: StoreTarget): bool =
  t.recordings >= 0 and t.recordings == (if (t.device == Live) t.opened - 1 else t.opened)

pure def stepEveryEndedSessionAddsARecording(before: StoreTarget, after: StoreTarget): bool =
  after.recordings == before.recordings + (if (before.device == Live and after.device != Live) 1 else 0)

pure def sometimesBothEndingsWereRecorded(t: StoreTarget): bool =
  t.device == Ended and t.idle >= idleLimit and t.recordings >= 2
```
