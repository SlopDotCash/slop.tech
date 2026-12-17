# App builds and stores

One store or desktop target of one app, which asks something of the user:
the checklist only the user can finish, the signing key, the build, the test
track, the submission for store review and the store's answer or, for a
desktop target, the public download, and the device session the app is tried
in. The person is a member who may build, as identity sets the roles: an
Owner, an Admin or a Developer. Each step here that a person takes is such a
person's own step from Ship, never an agent's: adding a target, completing
the checklist, adding the signing key, choosing to ship Windows unsigned,
starting and stopping a build, submitting a build, always after their own
passkey, releasing a download, after their own passkey when their approval
setting lists desktop releases, and opening a device session. None of these
is among the asks handoff gives an agent. The store accounts, the API keys and
the signing keys belong to the organization: uploaded once and reused by
every project. A store or desktop build builds the latest checked version of
main and writes no branch. Each submission to a store, the store's answer and
each desktop release are recorded once in the organization's Activity. While
billing pauses the project's builds, no build or device session starts here.
Times are whole seconds. Why: [PRD, App
builds and stores](../product/prd.md#app-builds-and-stores).

## Story: Build for every screen

> As a builder, I want my project built for the web, phones and desktops on
> machines I do not own, so that I ship everywhere without a Mac, a Windows
> PC or a build pipeline.

### An app is built for the web, as an installable web app, and for iOS, Android, macOS, Windows and Linux

By default Slop operates the runner each target is built on: a Mac for the
Apple targets, Windows for Windows, a Linux container for the rest. An
explicit immutable project GitHub App binding can instead authorize GitHub
Actions for all five native targets, using the same platform mapping.

```quint
type Platform = Web | WebApp | Ios | Android | MacOs | Windows | Linux
type Runner = LinuxContainer | MacRunner | WindowsRunner

pure def builtOn(target: Platform): Runner =
  if (target == Ios or target == MacOs) MacRunner
  else if (target == Windows) WindowsRunner
  else LinuxContainer
```

### GitHub native execution keeps its authority and costs no Slop credits

The project database, never a tool argument, supplies `githubRepo`,
`githubCI: true`, the mirror authority epoch, installation ID, repository ID
and `nativeWorkflowId`. Server-authorized installation access expires within
one hour. The binding also pins the protected signing environment and its
publisher receipt public key. Each operation records this binding, the exact
checked main SHA, app, version, build number, target and platform before
workflow dispatch. An explicit GitHub refusal releases only the unchanged
dispatch reservation, allowing a retry. Reconcile an uncertain response by
the unique operation name without another dispatch or paid fallback. Changing
an authority epoch, repository, installation, workflow, environment or publisher
key invalidates prior authority. A re-run attempt is not the approved run.

The protected workflow checks out only a separate publisher tools repository
at its pinned commit. Provisioning and packaging use the trusted scripts and
templates there. The project supplies only the verified client. Before
provisioning and again before signing or submitting, a fresh GitHub OIDC
token proves the exact private repository, workflow, protected environment,
run and stage. Each stage consumes one permission in order, within fifteen
minutes of creating the operation. The project must still be active, the
original builder’s membership current and the run in progress. A canceled,
replayed or changed operation cannot obtain permission. The server requires
execution authorization before accepting the first signed receipt.
A verified failed or canceled run that never received execution permission
releases the destination for a fresh approval. Its original operation ID
remains spent. Failure after permission leaves the submission unconfirmed
until publisher evidence resolves it. For a completed but interrupted run,
the protected publisher can reconcile an independently verified store status
using the saved handoff, exact operation and run, and a fresh signed receipt
with sequence greater than one. The handoff alone proves no store outcome.
This also covers a successful submission run whose first receipt Slop never
saved. Only a complete GitHub artifact list from the approved run can show
that the receipt is missing or expired. An incomplete response, duplicate
artifact, wrong origin or invalid signature blocks recovery. Until the
publisher confirms the outcome, keep the submission unconfirmed and
refuse another upload.

The default runner retains its existing organization signing vault. GitHub
runs receive only the checked client download and digest; Slop vault secrets
are never leased to them. Publisher-controlled profiles provision native
packaging and signing tools in GitHub's protected environment. The workflow
uses the existing packageClient and store submit tools. The checked client is
reverified while packaging. Signed desktop downloads retain their updater
signature, and all targets produce an Ed25519 publisher receipt binding their
artifact names, lengths and SHA-256 digests to the operation and GitHub run.
A signed HTTPS link for the checked client lasts fifteen minutes. The server
rechecks the private repository, installation, connection and signing settings
on download. The client digest must still match the stored package.
GitHub repository ID, workflow ID, source SHA and run attempt are independently
queried before accepting that receipt. A green workflow without signed native
artifacts does not finish the build. Artifact bytes are hashed during download.

Store approval fixes the artifact job, source SHA, target, app, version, track
and digest. The release records the workflow SHA separately from the approved
artifact source SHA. A later main commit cannot change the package selected
by the publisher. Submission downloads that artifact from its original run,
checks its digest again and calls the existing store tools; it never rebuilds.
The protected environment approves the execution, and the Slop passkey approves
the exact submission. A successful upload means submitted, not released.
Publisher-signed store status receipts bind the same operation and run, increase
their sequence monotonically and cannot reverse a terminal outcome. Replaying
the identical receipt is idempotent; an old or conflicting receipt fails closed.
Test-track promotion requires the confirmed test receipt when one exists, and
Snap promotion uses that receipt's store revision. Slop retains submitted
artifacts. If GitHub removes or expires a package, Slop still checks store
status against the approved run and its saved signed build receipt. Downloads,
previews and new submissions require the original packages to remain available.
At preparation and execution Slop checks the package ID against the
original successful build run, its signed receipt and the approved file.
An expired or replaced upload cannot be used for a new store handoff.
GitHub execution reports zero Slop billed seconds and costs no Slop
credits. Paid Slop device sessions remain a separate operation. For a device
preview, Slop verifies the signed GitHub artifact against the selected target
and streams it to the authenticated device host. The host checks the size,
digest, app and platform, then discards the file with the session. It never
receives the GitHub installation token or a store signing key.

Slop runners report cumulative execution seconds under the same job ID while
running, after signing and on success, failure or cancellation. Each reading
names its project and target platform. The wallet charges only new seconds,
so a status poll and a signed webhook can both confirm the same work.

```quint
type NativeEngine = InternalNative | GitHubNative
pure def nativeSlopSeconds(engine: NativeEngine, seconds: int): int =
  if (engine == GitHubNative) 0 else seconds
pure def lawGitHubNativeIsFree(seconds: int): bool =
  nativeSlopSeconds(GitHubNative, seconds) == 0
pure def lawInternalNativeKeepsItsMeter(seconds: int): bool =
  nativeSlopSeconds(InternalNative, seconds) == seconds

type NativeApproval = { job: str, source: str, target: Platform, app: str, version: str, track: str, digest: str }
pure val approvedValues = Set(
  { job: "a", source: "v1", target: Ios, app: "team.app", version: "1", track: "TestFlightExternal", digest: "hash" },
  { job: "b", source: "v2", target: Linux, app: "team.snap", version: "2", track: "SnapStore", digest: "other" })
pure val executedValues = approvedValues.union(Set(
  { job: "a", source: "v1", target: Ios, app: "team.app", version: "1", track: "AppStore", digest: "hash" }))
pure def sameNativeApproval(approved: NativeApproval, executed: NativeApproval): bool = approved == executed
pure def lawNativeApprovalCannotChangeTheArtifact(approved: NativeApproval, executed: NativeApproval): bool =
  sameNativeApproval(approved, executed) implies and {
    approved.job == executed.job, approved.source == executed.source,
    approved.target == executed.target, approved.app == executed.app,
    approved.version == executed.version, approved.track == executed.track,
    approved.digest == executed.digest,
  }
pure def nativeReceiptAdvances(previous: int, subsequent: int, identical: bool, terminal: bool): bool =
  (subsequent == previous and identical) or (not(terminal) and subsequent > previous)
pure def lawNativeReceiptRejectsReplay(previous: int, subsequent: int, identical: bool, terminal: bool): bool =
  nativeReceiptAdvances(previous, subsequent, identical, terminal) implies
    (subsequent >= previous and (subsequent == previous implies identical) and (terminal implies identical))
```

### Only the web targets ask nothing of the user

iOS needs four items: the user's Apple Developer membership, an App Store
Connect API key, the app's first record in App Store Connect, and the
privacy answers. Android needs three: the user's Play Console account, Play
API access, and the app's first record in the Play Console. macOS needs a
Developer ID certificate, and Windows the user's choice of a signing
identity or of shipping unsigned. Linux uses a Snap Store credential and a
runner that signs its direct downloads. The organization holds the Apple Developer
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
  else if (target == MacOs or target == Windows or target == Linux) 1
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
type ReleaseTrack = AppStore | TestFlightExternal | GooglePlay | PlayClosedTesting | MacAppStore | MicrosoftStore | SnapCandidate | SnapStore
type Submission = NotSubmitted | Submitted | InReview | Rejected | Released
type Device = NoDevice | Starting | Unavailable | Live | Closing | Ended
type StoreTarget = {
  platform: Platform, added: bool, engine: NativeEngine,
  todo: int, hasKey: bool, unsigned: bool, build: Build, keyOut: bool, started: int, tracked: int,
  trackedSigned: bool, sending: bool, requestedTrack: ReleaseTrack, track: ReleaseTrack, submission: Submission, submissions: int, sent: int, released: int,
  rejections: int, download: int, publishing: bool, requestedListed: bool,
  releases: int, listed: bool, approvals: int, recorded: int,
  device: Device, idle: int, billed: int, opened: int, recordings: int,
  keptRecordings: int, recordingAgeDays: int, recordingDay: int, recordingDays: List[int],
  unreleasedKept: bool, unreleasedAgeDays: int, expiredArtifacts: int,
  testers: int, invitedTesters: int,
  paused: bool, waiting: bool, charged: int
}

pure val initial: StoreTarget = {
  platform: Ios, added: false, engine: InternalNative,
  todo: 0, hasKey: false, unsigned: false, build: NotBuilt, keyOut: false, started: 0, tracked: 0,
  trackedSigned: false, sending: false, requestedTrack: AppStore, track: AppStore, submission: NotSubmitted, submissions: 0, sent: 0, released: 0,
  rejections: 0, download: 0, publishing: false, requestedListed: false,
  releases: 0, listed: false, approvals: 0, recorded: 0,
  device: NoDevice, idle: 0, billed: 0, opened: 0, recordings: 0,
  keptRecordings: 0, recordingAgeDays: 0, recordingDay: 0, recordingDays: [],
  unreleasedKept: false, unreleasedAgeDays: 0, expiredArtifacts: 0,
  testers: 0, invitedTesters: 0,
  paused: false, waiting: false, charged: 0
}

pure def canAddTarget(t: StoreTarget, target: Platform, held: bool, by: Actor): bool =
  by == Person and not(t.added) and itemsFor(target) > 0 and t.device != Starting and t.device != Live and t.device != Closing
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

The person is a member who may build. In Ship they add the organization's
App Store Connect key for iOS or macOS, Play service account for Android,
Azure signing identity for Windows or Snap Store credential for Linux.
VibeCloud encrypts each credential for that organization and platform.
The publisher's trusted runner holds the signing profile for each app,
including the Apple certificates or Android keystore. A store upload uses
its own credential only when the person submits the package.

The "Your part" checklist records the person's setup confirmations.
Ship identifies the selected runner and its credit policy. A protected
GitHub environment can supply the signing identity without copying a secret
to Slop. A person switching back to Slop can supply the missing Slop key
when the GitHub target has no active operation. Device sessions continue
to show their separate Slop credit rate for either runner.
No key is added while a build is underway. Once the target is added its
checklist only counts down, and never below zero.

```quint
pure def canCompleteItem(t: StoreTarget, by: Actor): bool = by == Person and t.todo > 0
pure def completeItem(t: StoreTarget, by: Actor): StoreTarget = { ...t, todo: t.todo - 1 }

pure def canAddKey(t: StoreTarget, by: Actor): bool =
  by == Person and t.added and not(underway(t)) and
    (not(t.hasKey) or (t.engine == GitHubNative and not(t.sending) and not(t.publishing) and not(t.waiting)))
pure def addKey(t: StoreTarget, by: Actor): StoreTarget = { ...t, hasKey: true, unsigned: false }

pure def alwaysChecklistIsNotNegative(t: StoreTarget): bool = t.todo >= 0
pure def stepChecklistOnlyCountsDown(before: StoreTarget, after: StoreTarget): bool =
  before.added implies after.todo <= before.todo
```

### A Windows target may ship unsigned: choosing it completes its checklist and adds no key

Only a member who may build chooses it, in Your part, after a warning that
Windows will tell people the app is from an unknown publisher. Its builds
then skip the signing step, and the installer and the update feed carry no
signature. Adding a signing identity later signs every build that starts
after it.

```quint
pure def canShipUnsigned(t: StoreTarget, by: Actor): bool =
  by == Person and t.added and t.platform == Windows and t.todo > 0 and not(t.hasKey) and not(t.unsigned)
pure def shipUnsigned(t: StoreTarget, by: Actor): StoreTarget = { ...t, todo: t.todo - 1, unsigned: true }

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
time, and builds are numbered from 1 as they start. The server selects the
engine from the immutable project binding before a build starts. It can change
only between operations, never while a build, submission, download publication
or queued build is active. A GitHub build can start while the paid Slop wallet
is paused. The protected publisher environment still controls its signing.

```quint
pure def underway(t: StoreTarget): bool = t.build == Building or t.build == Signing
pure def hasWhatABuildNeeds(t: StoreTarget): bool = t.added and t.todo == 0 and (t.hasKey or t.unsigned)

pure def canUseNativeEngine(t: StoreTarget, engine: NativeEngine, by: Actor): bool =
  by == Staff and t.engine != engine and not(underway(t)) and not(t.sending) and not(t.publishing) and not(t.waiting)
pure def useNativeEngine(t: StoreTarget, engine: NativeEngine, by: Actor): StoreTarget = { ...t, engine: engine }
pure def stepEngineChangesOnlyBetweenOperations(before: StoreTarget, via: str, after: StoreTarget): bool =
  before.engine != after.engine implies (via == "useNativeEngine" and not(underway(before)) and not(before.sending) and not(before.publishing) and not(before.waiting))

pure def canStartBuild(t: StoreTarget, by: Actor): bool =
  by == Person and hasWhatABuildNeeds(t) and not(underway(t)) and (not(t.paused) or t.engine == GitHubNative) and not(t.publishing) and not(t.sending)
pure def startBuild(t: StoreTarget, by: Actor): StoreTarget =
  { ...t, build: Building, started: t.started + 1, waiting: false }

pure def alwaysBuildHadWhatItNeeds(t: StoreTarget): bool =
  t.build != NotBuilt implies hasWhatABuildNeeds(t)
```

### A build can start once the user has done their part

```quint
pure def sometimesBuildStarted(t: StoreTarget): bool = t.build == Building

pure val eval_witness_sometimesBuildStarted = (("addTarget", Linux, true, Person), ("startBuild", Person))
```

### While builds are paused only a free GitHub build can start

The project's builds are paused exactly when
[billing pauses them](../billing/index.md#a-projects-builds-and-previews-are-paused-exactly-when-its-own-spend-has-reached-its-own-cap-or-everyones-are):
at its own cap or the organization's, when the wallet is empty, or when the
plan charge was declined. Pausing and resuming are billing's step, never a
member's here, as
[nothing starts for a stopped project](../containers/index.md#nothing-starts-for-a-stopped-project).
While they stay paused no paid Slop build starts and no device session opens.
Every queued build, device session, desktop publication and store submission
keeps its original request time and the builder's membership at approval.
Resuming a paused build cannot renew its authority. Removing the project or
ending the builder's membership invalidates earlier approvals even if the
project is restored or the same person joins again. A late receipt can
settle prior work but cannot authorize a new operation.
An authorized GitHub build costs no Slop credits and can start independently
of that pause. For paid operations, in place
of Try on iPhone, Try on Android, Try on Mac, Try on PC and Try again, the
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
  if (not(paused) and t.waiting)
    { ...t, paused: false, waiting: false, build: Building, started: t.started + 1 }
  else { ...t, paused: paused }

pure def stepNothingStartsWhilePaused(before: StoreTarget, after: StoreTarget): bool =
  (before.paused and after.paused) implies
    (after.opened == before.opened and
      (after.started == before.started or (before.engine == GitHubNative and after.engine == GitHubNative)))

pure def sometimesABuildWentOnWhilePaused(t: StoreTarget): bool = t.paused and underway(t)

pure def sometimesGitHubBuildStartsWhilePaused(t: StoreTarget): bool =
  t.engine == GitHubNative and t.paused and t.build == Building
pure val eval_witness_sometimesGitHubBuildStartsWhilePaused = (
  ("addTarget", Linux, true, Person), ("useNativeEngine", GitHubNative, Staff),
  ("setPaused", true, Staff), ("startBuild", Person))

pure val eval_witness_sometimesABuildWentOnWhilePaused = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("startBuild", Person), ("setPaused", true, Person))
```

### A build asked for while builds are paused waits on its target, and starts when they resume

A member who may build may still press Build on a target whose checklist is
complete, which has a signing key or ships unsigned, and has no build
underway. A GitHub target starts immediately. A paid Slop build waits on the target as "Build N paused" with why, in
billing's words (the cap reached, the wallet empty, the trial credit used up
or the plan charge declined), beside billing's one action for it. One build
waits at a time, and only while builds are paused: the step that resumes
them starts it.

```quint
pure def canAskToBuild(t: StoreTarget, by: Actor): bool =
  by == Person and t.engine == InternalNative and t.paused and not(t.waiting) and hasWhatABuildNeeds(t) and not(underway(t)) and not(t.publishing) and not(t.sending)
pure def askToBuild(t: StoreTarget, by: Actor): StoreTarget = { ...t, waiting: true }

pure def alwaysABuildWaitsOnlyWhilePaused(t: StoreTarget): bool =
  t.waiting implies (t.engine == InternalNative and t.paused and hasWhatABuildNeeds(t) and not(underway(t)))

pure def stepAWaitingBuildStartsWhenBuildsResume(before: StoreTarget, after: StoreTarget): bool =
  (before.waiting and not(after.waiting)) implies
    (not(after.paused) and after.build == Building and after.started == before.started + 1)

pure def sometimesABuildWaitsOnThePause(t: StoreTarget): bool = t.waiting

pure val eval_witness_sometimesABuildWaitsOnThePause = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("setPaused", true, Person), ("askToBuild", Person))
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

Stop is on the build in Ship and in N running. Suspending the organization,
which staff do, stops it too, as closing the organization does. The build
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
pure def finishBuild(t: StoreTarget): StoreTarget =
  { ...t, build: Built, keyOut: false, tracked: t.started, trackedSigned: t.build == Signing,
    unreleasedKept: true, unreleasedAgeDays: 0 }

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
  ("startBuild", Person), ("beginSigning", Person), ("finishBuild", Person), ("requestSubmission", AppStore, 1, Person), ("submitForReview", AppStore, 1, Person),
  ("startBuild", Person), ("failBuild", Person))
```

### A released key always comes back

This assumes the signing step is not put off for ever: it finishes, fails or
is stopped.

```quint
pure def leadsToKeyTakenBack(t: StoreTarget, later: StoreTarget): bool = t.keyOut implies not(later.keyOut)

pure val fair_finishBuild = "weak"
```

### Each native platform offers its own store channels

Choose a signed build of the checked revision. A preview uses the simulator
app, APK or desktop installer from that build. A store receives the IPA,
AAB, Mac App Store package, MSIX or snap with its own recorded digest.
The first release to testers and promotion to the public each need a
separate approval, even when the files are identical.

If the project, target, file, version or destination changes while a
passkey is open, review the current package again. Keep a failed device
lookup separate from a failed build. Rechecking availability cannot
start a billable session or submit an app.

```quint
pure def releaseTracks(target: Platform): Set[ReleaseTrack] =
  if (target == Ios) Set(AppStore, TestFlightExternal)
  else if (target == Android) Set(GooglePlay, PlayClosedTesting)
  else if (target == MacOs) Set(MacAppStore)
  else if (target == Windows) Set(MicrosoftStore)
  else if (target == Linux) Set(SnapCandidate, SnapStore)
  else Set()

pure def promotes(previous: ReleaseTrack, track: ReleaseTrack): bool =
  (previous == TestFlightExternal and track == AppStore) or
  (previous == PlayClosedTesting and track == GooglePlay) or
  (previous == SnapCandidate and track == SnapStore)
```

### Submitting for review waits for a person's approval

A member who may build submits the build on the test track from Ship while
no build is with the store. A build already released may only be promoted
from testing to public distribution. If that promotion is rejected, the same
build may retry only the rejected destination. The passkey names the project,
platform, build, source revision, file digest, version and destination.
The request and its approval are one step, always taken in a session, and
Approvals records it as approved by self. Cancelling the passkey sends
nothing. No setting lets a submission go without that approval, and no
agent submits a build.

During handoff the chosen package stays pinned. A confirmed receipt counts
the submission only when its job, package digest, destination and request
identity all match. If the runner confirms it stopped before handing off
the package, Ship removes only that attempt's provisional receipt, shows
the failure and allows a new approval. Earlier store receipts stay visible.
An uncertain receipt stays visible until the runner confirms the outcome.
Checking a receipt never sends another copy.

```quint
pure def isStore(target: Platform): bool = target == Ios or target == Android
pure def isDesktop(target: Platform): bool = target == MacOs or target == Windows or target == Linux
pure def retained(t: StoreTarget): bool =
  t.tracked > 0 and (t.unreleasedKept or t.tracked == t.released or t.tracked == t.download)

pure def maySubmit(t: StoreTarget, track: ReleaseTrack, number: int): bool =
  retained(t) and t.trackedSigned and number == t.tracked and releaseTracks(t.platform).contains(track) and
  (t.submission == NotSubmitted or
    (t.submission == Rejected and (t.tracked > t.released or track == t.track)) or
    (t.submission == Released and (t.tracked > t.sent or promotes(t.track, track))))
pure def canRequestSubmission(t: StoreTarget, track: ReleaseTrack, number: int, by: Actor): bool =
  by == Person and not(t.sending) and not(underway(t)) and not(t.waiting) and maySubmit(t, track, number)
pure def requestSubmission(t: StoreTarget, track: ReleaseTrack, number: int, by: Actor): StoreTarget =
  { ...t, sending: true, requestedTrack: track }

pure def canFailSubmission(t: StoreTarget, by: Actor): bool = by == Staff and t.sending
pure def failSubmission(t: StoreTarget, by: Actor): StoreTarget = { ...t, sending: false }

pure def canSubmitForReview(t: StoreTarget, track: ReleaseTrack, number: int, by: Actor): bool =
  by == Person and t.sending and track == t.requestedTrack and maySubmit(t, track, number)
pure def submitForReview(t: StoreTarget, track: ReleaseTrack, number: int, by: Actor): StoreTarget =
  { ...t, sending: false, submission: Submitted, submissions: t.submissions + 1, approvals: t.approvals + 1,
    track: track, sent: number, recorded: t.recorded + 1 }

pure def stepOnlyTheChosenSignedBuildIsSent(before: StoreTarget, via: str, after: StoreTarget): bool =
  via == "submitForReview" implies
    (before.sending and before.requestedTrack == after.track and before.trackedSigned and retained(before) and after.sent == before.tracked and
      releaseTracks(before.platform).contains(after.track) and
      ((before.submission == Rejected and before.tracked == before.released) implies after.track == before.track))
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
    (after.sent == before.sent and after.track == before.track and
      (withTheStore(after.submission) or after.submission == Released or after.submission == Rejected))
```

### The store's approval puts the build live with no second approval

The person approved it when it was sent, so nothing more is asked of them:
the build goes live on the release track chosen when it was sent. Only the
store's approval changes the live build, and it is always the build that was
sent.

```quint
pure def canReleaseInStore(t: StoreTarget): bool = t.submission == InReview
pure def releaseInStore(t: StoreTarget): StoreTarget =
  val stillUnreleased = t.tracked > t.sent and t.unreleasedKept
  { ...t, submission: Released, released: t.sent, recorded: t.recorded + 1,
    unreleasedKept: stillUnreleased, unreleasedAgeDays: if (stillUnreleased) t.unreleasedAgeDays else 0 }

pure def alwaysTheReleaseWasSent(t: StoreTarget): bool =
  0 <= t.released and t.released <= t.sent and t.sent <= t.tracked and
  ((withTheStore(t.submission) or t.submission == Rejected) implies t.sent > 0)

pure def stepOnlyTheStoresApprovalReleases(before: StoreTarget, after: StoreTarget): bool =
  after.released != before.released implies
    (before.submission == InReview and after.submission == Released and after.released == before.sent)

pure def sometimesReleased(t: StoreTarget): bool = t.released > 0 and t.submission == Released

pure val eval_witness_sometimesReleased = (
  ("addTarget", Linux, true, Person), ("startBuild", Person), ("beginSigning", Person),
  ("finishBuild", Person), ("requestSubmission", SnapCandidate, 1, Person), ("submitForReview", SnapCandidate, 1, Person), ("beginStoreReview", Person),
  ("releaseInStore", Person), ("requestSubmission", SnapStore, 1, Person), ("submitForReview", SnapStore, 1, Person), ("beginStoreReview", Person),
  ("releaseInStore", Person))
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
  ("startBuild", Person), ("beginSigning", Person), ("finishBuild", Person), ("requestSubmission", AppStore, 1, Person), ("submitForReview", AppStore, 1, Person),
  ("beginStoreReview", Person), ("rejectInStore", Person), ("requestSubmission", AppStore, 1, Person), ("submitForReview", AppStore, 1, Person),
  ("beginStoreReview", Person), ("releaseInStore", Person))
```

### A desktop build becomes the public download only when a member who may build releases it, and installed apps update to it from the feed

The member releases the build on the test track from Ship. When their
approval setting lists desktop releases, as it does by default, the release
goes only after their own passkey, which is its approval; when it does not,
the release goes at once with no approval. Ship currently requires a passkey
for every desktop release. It cannot accept an opt-out from the request
without a verified account setting. The operation pins the tracked
build until storage confirms both the installer and its update feed. A
failed upload leaves the previous download in place and permits a retry.
The update feed offers `download`, so installed apps
update to the released build and to no other. The download is always a
build that has been on the track, newer than the one before it. A Windows
target that ships unsigned offers an installer and a feed with no signature.

```quint
pure def canSendDownload(t: StoreTarget, listed: bool, number: int, by: Actor): bool =
  by == Person and isDesktop(t.platform) and retained(t) and number == t.tracked and t.tracked > t.download and
  not(t.publishing) and not(underway(t)) and not(t.waiting)
pure def sendDownload(t: StoreTarget, listed: bool, number: int, by: Actor): StoreTarget =
  { ...t, publishing: true, requestedListed: listed }

pure def canFailDownload(t: StoreTarget, by: Actor): bool = by == Staff and t.publishing
pure def failDownload(t: StoreTarget, by: Actor): StoreTarget = { ...t, publishing: false }

pure def canPublishDownload(t: StoreTarget, listed: bool, number: int, by: Actor): bool =
  by == Person and t.publishing and t.requestedListed == listed and number == t.tracked and t.tracked > t.download
pure def publishDownload(t: StoreTarget, listed: bool, number: int, by: Actor): StoreTarget =
  { ...t, publishing: false, download: t.tracked, releases: t.releases + 1, listed: listed,
    approvals: if (listed) t.approvals + 1 else t.approvals, recorded: t.recorded + 1,
    unreleasedKept: false, unreleasedAgeDays: 0 }

pure def alwaysTheDownloadWasOnTheTrack(t: StoreTarget): bool = 0 <= t.download and t.download <= t.tracked

pure def stepTheDownloadChangesOnlyOnAnApproval(before: StoreTarget, after: StoreTarget): bool =
  after.download != before.download implies
    (after.download == before.tracked and after.releases == before.releases + 1 and
      (if (after.listed) after.approvals == before.approvals + 1 else after.approvals == before.approvals))

pure def sometimesDownloadPublished(t: StoreTarget): bool = t.download > 0 and t.listed

pure val eval_witness_sometimesDownloadPublished = (
  ("addTarget", MacOs, true, Person), ("startBuild", Person), ("beginSigning", Person),
  ("finishBuild", Person), ("sendDownload", true, 1, Person), ("publishDownload", true, 1, Person))

pure def sometimesReleasedWithNoApproval(t: StoreTarget): bool =
  t.download > 0 and not(t.listed) and t.approvals == 0

pure val eval_witness_sometimesReleasedWithNoApproval = (
  ("addTarget", Windows, false, Person), ("shipUnsigned", Person), ("startBuild", Person),
  ("finishBuild", Person), ("sendDownload", false, 1, Person), ("publishDownload", false, 1, Person))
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
  ("startBuild", Person), ("beginSigning", Person), ("finishBuild", Person), ("requestSubmission", AppStore, 1, Person), ("submitForReview", AppStore, 1, Person),
  ("beginStoreReview", Person), ("releaseInStore", Person), ("startBuild", Person),
  ("beginSigning", Person), ("finishBuild", Person), ("requestSubmission", AppStore, 2, Person), ("submitForReview", AppStore, 2, Person))
```

### Every store submission, store answer and desktop release is recorded once

Each adds one entry to Team › Activity with the project, build, time,
actor and channel. A submission names its store track. A desktop release
names its platform. Both identify the member who requested the action.
The entry includes “approved by self” when the member approved it.

Store decisions identify the store as the actor, refer to the submitted
build even if a newer build exists, and include the reason for a rejection
when the store provides one. Entering review adds no entry. If a single
receipt confirms both submission and the final decision, both appear.
A canceled request before handoff adds neither. Retrying delivery of
an entry never creates a copy. Submitting again after a rejection
creates a new entry.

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
on iPhone", "Try on Android", "Try on Mac" or "Try on PC", and it is shown
on that target. An agent then drives the device through the app; the person
can only stop the session, or try again, which opens a new one. No agent
opens a session.

### Each target is tried on its own kind of device

The iOS Simulator needs a Mac, the Android emulator and the browser run on
Linux, and desktop builds are tried on their matching desktop operating system.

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

Only a member who may build requests a session. A browser needs no store
checklist. An existing target must match the requested platform, and a
target cannot change while a session is starting or live. The clock starts
only once the provider confirms a live session of the right kind. A failed
request costs nothing and leaves no recording. No session opens while
builds are paused, including one whose confirmation arrives during a pause.
The browser loads the project's current live release. The other devices
require a matching artifact from the successful build of that target.

Ship offers remote testing only when Control has a valid device host URL
for that platform and a nonempty runner token. Browsers need a dedicated
device endpoint. Other devices can use the platform's build runner when
no device host is set. Without this configuration Ship explains why
remote testing is unavailable and Control refuses to start a session.
Members can still open a live release in their own browser.

```quint
pure def canOpenDevice(t: StoreTarget, target: Platform, by: Actor): bool =
  by == Person and t.device != Live and t.device != Starting and t.device != Closing and not(t.paused) and
    (not(t.added) or t.platform == target)
pure def openDevice(t: StoreTarget, target: Platform, by: Actor): StoreTarget =
  { ...t, device: Starting, platform: target }

pure def canDeviceReady(t: StoreTarget, ready: bool, by: Actor): bool = by == Staff and t.device == Starting
pure def deviceReady(t: StoreTarget, ready: bool, by: Actor): StoreTarget =
  if (ready and not(t.paused)) { ...t, device: Live, idle: 0, opened: t.opened + 1 }
  else { ...t, device: Unavailable }

pure def stepOnlyConfirmedDevicesOpen(before: StoreTarget, via: str, after: StoreTarget): bool =
  (before.device != Live and after.device == Live) implies
    (via == "deviceReady" and before.device == Starting and not(before.paused) and after.opened == before.opened + 1)

pure def canUseDevice(t: StoreTarget): bool = t.device == Live
pure def useDevice(t: StoreTarget): StoreTarget = { ...t, idle: 0 }

pure def canEndRun(t: StoreTarget): bool = t.device == Live
pure def endRun(t: StoreTarget): StoreTarget =
  { ...t, device: Closing, recordings: t.recordings + 1, keptRecordings: t.keptRecordings + 1,
    recordingDays: t.recordingDays.append(t.recordingDay) }
```

### Time passing bills a live session by the second, and closes it after 10 idle minutes

Seconds past the limit are not billed: the session was already gone.
The session clock counts elapsed seconds and those eligible for payment.
After it stops, the target waits for a matching provider report before
it can start another session.
When the signed report arrives at the idle deadline before the alarm,
use that same session's report for the idle close. Never request a
second settlement or lose the recording in the race.

```quint
pure val idleLimit = 600
pure val secondsValues = Set(0, 1, 60, 599, 600, 3600)

pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def canElapse(t: StoreTarget, seconds: int): bool = seconds > 0 and t.device == Live
pure def elapse(t: StoreTarget, seconds: int): StoreTarget =
  val billable = atMost(seconds, idleLimit - t.idle)
  val total = t.idle + billable
  val owed = if (t.paused) t.charged else t.charged + billable
  if (total >= idleLimit)
    { ...endRun(t), idle: total, billed: t.billed + billable, charged: owed }
  else { ...t, idle: total, billed: t.billed + billable, charged: owed }
```

### A session pays only for eligible seconds the provider confirms

Each unpaused interval contributes only its overlap with the provider's
confirmed runtime. A late report cannot add seconds. Closing sends this
sum once to [the device meter](../billing/prices.md#device-sessions-pay-by-the-second-without-rounding-each-reading).
An unavailable report sends nothing.

```quint
pure def confirmedSeconds(start: int, duration: int, reported: int): int =
  if (start < 0 or duration <= 0 or reported <= start) 0 else atMost(duration, reported - start)
pure def lawConfirmedSecondsAreWithinTheInterval(start: int, duration: int, reported: int): bool =
  val count = confirmedSeconds(start, duration, reported)
  (start >= 0 and duration >= 0 and reported >= 0) implies and {
    0 <= count, count <= duration, count <= reported,
    reported <= start implies count == 0,
    reported >= start + duration implies count == duration,
    (reported > start and reported < start + duration) implies start + count == reported,
  }
pure def canDeviceClosed(t: StoreTarget, confirmed: bool, seconds: int, by: Actor): bool =
  t.device == Closing and by == Staff and seconds >= 0 and seconds <= t.charged and (confirmed or seconds == 0)
pure def deviceClosed(t: StoreTarget, confirmed: bool, seconds: int, by: Actor): StoreTarget =
  { ...t, device: if (confirmed) Ended else Unavailable }
pure def stepOnlyOneReceiptEndsASession(before: StoreTarget, via: str, after: StoreTarget): bool =
  (before.device != Ended and after.device == Ended) implies (before.device == Closing and via == "deviceClosed")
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
  ("openDevice", Ios, Person), ("deviceReady", true, Staff), ("setPaused", true, Person), ("elapse", 60, Person))
```

### A session can end with its run, or be closed for idling

```quint
pure def sometimesEndedWithItsRun(t: StoreTarget): bool = t.device == Ended and t.idle < idleLimit and t.billed > 0
pure def sometimesClosedAtTheIdleLimit(t: StoreTarget): bool = t.device == Ended and t.idle >= idleLimit

pure val eval_witness_sometimesEndedWithItsRun = (
  ("openDevice", WebApp, Person), ("deviceReady", true, Staff), ("elapse", 60, Person), ("endRun", Person), ("deviceClosed", true, 60, Staff))
pure val eval_witness_sometimesClosedAtTheIdleLimit = (
  ("openDevice", Android, Person), ("deviceReady", true, Staff), ("elapse", 600, Person), ("deviceClosed", true, 600, Staff))
```

### Every session that ends leaves a recording

Every session that ends leaves a recording for the builder. Never lose a
recording during retention. Count each ended session exactly once, even
while its recording is pending. Elapsed time, an idle
timeout or a successful close alone cannot establish that a video exists.

Ship offers the latest recording only for a retained, ended session when
the provider supplies a usable recording link for its exact session ID.
A previously saved link stays available as a saved recording while retained,
including a legacy link with no session ID. Never label it as the latest
without matching evidence. With no confirmed link for the ended session,
say so and let the builder check again. Keep a matching signed link that
arrives during close pending until that close is confirmed. Never offer it
after an unconfirmed close. A signed update for that same
session may supply the missing link until another session starts or the
retention window closes. It neither settles usage again nor replaces a
confirmed link. Never restore an expired link for a later session.

```quint
pure def latestRecording(device: Device, kept: int, endedSession: str, recordingSession: str, hasRecording: bool): bool =
  device == Ended and kept > 0 and endedSession != "" and endedSession == recordingSession and hasRecording

pure def lawOnlyOfferConfirmedPlayback(device: Device, kept: int, endedSession: str, recordingSession: str, hasRecording: bool): bool =
  (latestRecording(device, kept, endedSession, recordingSession, hasRecording) implies
    (device == Ended and kept > 0 and endedSession != "" and endedSession == recordingSession and hasRecording)) and
  latestRecording(Ended, 1, "run", "run", true) and
  not(latestRecording(Ended, 2, "run", "prior", true)) and
  not(latestRecording(Ended, 1, "", "", true)) and
  not(latestRecording(Closing, 1, "run", "run", true)) and
  not(latestRecording(Ended, 0, "run", "run", true)) and
  not(latestRecording(Ended, 1, "run", "run", false))

pure def alwaysEveryEndedSessionIsRecorded(t: StoreTarget): bool =
  t.recordings >= 0 and t.recordings == (if (t.device == Live) t.opened - 1 else t.opened)

pure def stepARecordingIsNeverLost(before: StoreTarget, after: StoreTarget): bool =
  after.recordings >= before.recordings

pure def sometimesBothEndingsWereRecorded(t: StoreTarget): bool =
  t.device == Ended and t.idle >= idleLimit and t.recordings >= 2

pure val eval_witness_sometimesBothEndingsWereRecorded = (
  ("openDevice", Windows, Person), ("deviceReady", true, Staff), ("endRun", Person), ("deviceClosed", true, 0, Staff),
  ("openDevice", Windows, Person), ("deviceReady", true, Staff), ("elapse", 600, Person), ("deviceClosed", true, 600, Staff))
```

### Session recordings and unreleased builds are deleted after 30 days, and released builds stay kept

Session recordings and builds on the test track that have not been released
expire 30 days after they were produced (`artifactRetentionDays`). A build
that has been released or is currently with a store for review is never expired.

Keep the day each session ended in order, including sessions awaiting a
recording. The oldest retained session sets the age shown for the target.
Each session also has its own 30-day timer starting at the instant it ends.
The deadline applies to both incoming links and playback, even if an alarm
has not yet run. A saved link keeps its own deadline when the next session
starts. Older links without an individual deadline use the retained count.
Removing an older recording never removes a newer link or stops the newer
session from receiving its link. A late link does not extend retention.
Sessions saved before individual dates were available keep their previous
shared deadline. They expire ahead of all individually dated sessions.

```quint
pure val artifactRetentionDays = 30
pure val daysValues = Set(1, 15, 30)

pure def recordingRetained(kept: int, deadline: int, now: int): bool =
  kept > 0 and (deadline == 0 or now < deadline)

pure def lawRecordingDeadlineDoesNotWaitForCleanup(deadline: int): bool =
  deadline > 0 implies
    (recordingRetained(1, deadline, deadline - 1) and
      not(recordingRetained(1, deadline, deadline)) and not(recordingRetained(0, 0, deadline)))

pure def canAgeArtifacts(t: StoreTarget, days: int): bool =
  days > 0 and (t.keptRecordings > 0 or t.unreleasedKept)
pure def ageArtifacts(t: StoreTarget, days: int): StoreTarget = {
  ...t,
  recordingDay: if (t.keptRecordings > 0) t.recordingDay + days else 0,
  recordingAgeDays: if (t.keptRecordings > 0) atMost(t.recordingAgeDays + days, artifactRetentionDays) else 0,
  unreleasedAgeDays: if (t.unreleasedKept) atMost(t.unreleasedAgeDays + days, artifactRetentionDays) else 0
}

pure def canExpireRecording(t: StoreTarget): bool =
  t.keptRecordings > 0 and t.recordingAgeDays >= artifactRetentionDays
pure def expireRecording(t: StoreTarget): StoreTarget =
  val left = t.keptRecordings - 1
  val dates = if (t.keptRecordings == t.recordingDays.length()) t.recordingDays.removeAt(0) else t.recordingDays
  val age = if (left > dates.length()) t.recordingAgeDays
    else atMost(t.recordingDay - dates.nthOr(0, t.recordingDay), artifactRetentionDays)
  { ...t, keptRecordings: left, recordingAgeDays: age, recordingDays: dates,
    recordingDay: if (left == 0) 0 else t.recordingDay,
    expiredArtifacts: t.expiredArtifacts + 1 }

pure def canExpireUnreleasedBuild(t: StoreTarget): bool =
  t.unreleasedKept and t.unreleasedAgeDays >= artifactRetentionDays and
  t.tracked > t.released and t.tracked > t.download and not(withTheStore(t.submission)) and not(t.publishing) and not(t.sending)
pure def expireUnreleasedBuild(t: StoreTarget): StoreTarget =
  { ...t, unreleasedKept: false, unreleasedAgeDays: 0, expiredArtifacts: t.expiredArtifacts + 1 }

pure def alwaysArtifactRetentionWithinBounds(t: StoreTarget): bool =
  0 <= t.keptRecordings and t.keptRecordings <= t.recordings and
  t.recordingDay >= 0 and t.recordingDays.length() <= t.keptRecordings and
  t.recordingDays.every(d => 0 <= d and d <= t.recordingDay) and
  0 <= t.recordingAgeDays and t.recordingAgeDays <= artifactRetentionDays and
  (t.keptRecordings == 0 implies t.recordingAgeDays == 0) and
  0 <= t.unreleasedAgeDays and t.unreleasedAgeDays <= artifactRetentionDays and
  (not(t.unreleasedKept) implies t.unreleasedAgeDays == 0) and
  (t.unreleasedKept implies t.tracked > 0) and
  t.expiredArtifacts >= 0

pure def stepArtifactsExpireOnlyAfterThirtyDays(before: StoreTarget, via: str, after: StoreTarget): bool =
  (via == "expireRecording" implies (before.keptRecordings > 0 and before.recordingAgeDays >= artifactRetentionDays)) and
  (via == "expireUnreleasedBuild" implies
    (before.unreleasedKept and before.unreleasedAgeDays >= artifactRetentionDays and
      before.tracked > before.released and before.tracked > before.download and not(withTheStore(before.submission))))

pure def sometimesRecordingExpiredAfterThirtyDays(t: StoreTarget): bool =
  t.recordings > 0 and t.keptRecordings == 0 and t.expiredArtifacts > 0

pure def sometimesUnreleasedBuildExpiredAfterThirtyDays(t: StoreTarget): bool =
  t.tracked > 0 and not(t.unreleasedKept) and t.released == 0 and t.download == 0 and t.expiredArtifacts > 0

pure val eval_witness_sometimesRecordingExpiredAfterThirtyDays = (
  ("openDevice", Web, Person), ("deviceReady", true, Staff), ("endRun", Person), ("deviceClosed", true, 0, Staff),
  ("ageArtifacts", 30, Person), ("expireRecording", Person)
)
pure val eval_witness_sometimesUnreleasedBuildExpiredAfterThirtyDays = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("startBuild", Person), ("beginSigning", Person), ("finishBuild", Person),
  ("ageArtifacts", 30, Person), ("expireUnreleasedBuild", Person)
)
```

## Story: Manage store testers

> As a builder, I want to invite and remove TestFlight and Play testing testers
> from Ship, so that clients and teammates can install test builds without my
> opening App Store Connect or Play Console.

### Only a builder invites, cancels or removes testers, and only on a store target whose checklist is complete

TestFlight (iOS) and Play testing (Android) hold invited and active testers;
desktop targets have no store testers. No agent invites or removes testers.

```quint
pure def canInviteTester(t: StoreTarget, by: Actor): bool =
  by == Person and t.added and isStore(t.platform) and t.todo == 0
pure def inviteTester(t: StoreTarget, by: Actor): StoreTarget =
  { ...t, invitedTesters: t.invitedTesters + 1 }

pure def canAcceptTesterInvite(t: StoreTarget): bool = t.invitedTesters > 0
pure def acceptTesterInvite(t: StoreTarget): StoreTarget =
  { ...t, invitedTesters: t.invitedTesters - 1, testers: t.testers + 1 }

pure def canCancelTesterInvite(t: StoreTarget, by: Actor): bool =
  by == Person and isStore(t.platform) and t.invitedTesters > 0
pure def cancelTesterInvite(t: StoreTarget, by: Actor): StoreTarget =
  { ...t, invitedTesters: t.invitedTesters - 1 }

pure def canRemoveTester(t: StoreTarget, by: Actor): bool =
  by == Person and isStore(t.platform) and t.testers > 0
pure def removeTester(t: StoreTarget, by: Actor): StoreTarget =
  { ...t, testers: t.testers - 1 }

pure def alwaysOnlyStoreTargetsHaveTesters(t: StoreTarget): bool =
  t.testers >= 0 and t.invitedTesters >= 0 and
  (not(t.added and isStore(t.platform)) implies (t.testers == 0 and t.invitedTesters == 0))

pure def stepTestersJoinOnlyFromAnInvite(before: StoreTarget, via: str, after: StoreTarget): bool =
  after.testers > before.testers implies (via == "acceptTesterInvite" and before.invitedTesters > 0)

pure def sometimesTesterActive(t: StoreTarget): bool = isStore(t.platform) and t.testers > 0

pure val eval_witness_sometimesTesterActive = (
  ("addTarget", Ios, true, Person), ("completeItem", Person), ("completeItem", Person),
  ("inviteTester", Person), ("acceptTesterInvite", Person)
)
```

## Story: Wire and tool bindings for app builds and stores

> As the control plane, I want builds' cross-area wires and external tools
> declared beside its store-target machine, so that runner builds, signing,
> submissions, desktop releases, device sessions and tester management are
> checked against the spec.

### Builds declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitBuildsChargeBilling: W::Wire = {
  name: "buildsChargeBilling", side: W::Emit, from: "builds",
  after: Set("deviceClosed"), to: "billing",
  does: "chargeDevice", as: "Staff", onRefused: W::Absorb, machine: reflected
}

pure val acceptIdentityStopBuilds: W::Wire = {
  name: "identityStopBuilds", side: W::Accept, from: "identity",
  after: Set("suspend", "closeOrganization", "closeDormant"),
  to: "builds", does: "stopBuild", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingPauseBuilds: W::Wire = {
  name: "billingPauseBuilds", side: W::Accept, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "builds", does: "setPaused", as: "Staff", onRefused: W::Drop, machine: reflected
}

pure val toolReadTarget: T::Tool = {
  name: "readTarget", fullName: "builds_readTarget", does: T::Reads, as: Set(),
  needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAddTarget: T::Tool = {
  name: "addTarget", fullName: "builds_addTarget", does: T::Sends("addTarget"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolCompleteItem: T::Tool = {
  name: "completeItem", fullName: "builds_completeItem", does: T::Sends("completeItem"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAddKey: T::Tool = {
  name: "addKey", fullName: "builds_addKey", does: T::Sends("addKey"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolShipUnsigned: T::Tool = {
  name: "shipUnsigned", fullName: "builds_shipUnsigned", does: T::Sends("shipUnsigned"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStartBuild: T::Tool = {
  name: "startBuild", fullName: "builds_startBuild", does: T::Sends("startBuild"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAskToBuild: T::Tool = {
  name: "askToBuild", fullName: "builds_askToBuild", does: T::Sends("askToBuild"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStopBuild: T::Tool = {
  name: "stopBuild", fullName: "builds_stopBuild", does: T::Sends("stopBuild"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSubmitForReview: T::Tool = {
  name: "submitForReview", fullName: "builds_submitForReview", does: T::Sends("requestSubmission"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolPublishDownload: T::Tool = {
  name: "publishDownload", fullName: "builds_publishDownload", does: T::Sends("sendDownload"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolOpenDevice: T::Tool = {
  name: "openDevice", fullName: "builds_openDevice", does: T::Sends("openDevice"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolEndDeviceRun: T::Tool = {
  name: "endRun", fullName: "builds_endRun", does: T::Sends("endRun"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolInviteTester: T::Tool = {
  name: "inviteTester", fullName: "builds_inviteTester", does: T::Sends("inviteTester"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolCancelTesterInvite: T::Tool = {
  name: "cancelTesterInvite", fullName: "builds_cancelTesterInvite", does: T::Sends("cancelTesterInvite"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRemoveTester: T::Tool = {
  name: "removeTester", fullName: "builds_removeTester", does: T::Sends("removeTester"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
