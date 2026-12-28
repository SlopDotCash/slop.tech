# Checks

One internal run of the checks on one hand-in of a task's branch or one merge to
main, in ten stages in a fixed order. Each stage runs what the app
declares for it. A stage the app declares nothing for is skipped.
The run records whole seconds for stages that ran. The first uncached
stage reserves a shared Boat machine against the project's credit budget.
The run keeps the payer and reservation with the checked commit across
stages and restarts. The provider's cumulative receipt settles that machine
once, including setup and cleanup. A run served entirely from cache
starts no machine and reserves no credits. When a project binds a GitHub workflow,
the [source service](../projects/index.md#external-workflow-evidence-belongs-to-the-bound-repository-workflow-and-exact-sha)
handles repository pushes before this runner. A GitHub result cannot pass an
internal stage or trigger internal preview or release approval.
Why: [PRD, App builds and progress](../product/prd.md#app-builds-and-progress).

## Story: Check every change

> As a person building an app, I want every hand-in of a task's branch, and every merge to
> main, checked from restore to preview deploy, stopping at the first
> failure, so that I know a change is sound before anyone sees it.

In Advanced mode the checks of a task sit under its step, and the stages are
named Set up, Generate, Model, Simulate, Replay, Types, Proofs, Tests,
Click-through and Deploy preview: restore is shown as Set up, page
exploration as Click-through and preview deploy as Deploy preview. A run on
main is shown as "main · " and the merged task's step, with the trigger
"merge". A stage the app declares nothing for is shown as skipped. Main's
checked version, which becomes the app's preview
([Hosting](../hosting/index.md#every-version-that-passed-its-checks-becomes-the-preview)), is
a merge whose run on main passed. A run on main deploys its preview by
building the app from main as it checked it out, every time and never from
the cache, and keeps what it built for hosting to put up, and the app's
code as it checked it out, for [Download app code](../builds/index.md#story-download-the-apps-code). Every run's
preview deploy, a hand-in's too, makes sure the build left an app to serve:
with a `package.json`, the folder its `build` script writes, `dist` unless
`slop.dist` names another. So an app that builds nothing fails on its task,
where its helper repairs it, and not first on main. Each successful main
run keeps its checked Git commit and the files at that commit alongside
its built preview for recovery. Git metadata, dependencies, local
environment files and common credential and signing files are excluded.
Private source and published output are each limited to 25 MiB, and every
run's preview deploy, a hand-in's too, measures both: an app whose built
files or whose code at the checked commit are over 25 MiB fails its preview
deploy with "The built app could not be collected" or "The app's code could
not be kept" and the size it found, so its helper trims it on its task and
the merge never meets the limit first on main. A Git
archive exclusion does not remove an ordinary file from the checked source.
Only a preview accepted by Hosting can replace the source offered for download.
Every check machine starts from the helper image a task's machine starts
from ([Container pool](../containers/pool.md#story-start-the-next-task-on-a-warm-spare)),
so a run checks the app where its helper did, and while no image is named
no check machine is made. So that no stage, the preview deploy included,
ever waits on a missing or stale image, slop.tech is deployed only against
one: wherever Boat is wired, `pnpm cli deploy` first probes the named image,
and refuses to deploy unless it is the image that commit builds and a new
machine made from it runs the helper, its `vc-box app-api` answering. The tests and the click-through each run beside
a local stand-in for the app's `/_slop/` storage and sign-in
([Hosting](../hosting/index.md#story-keep-what-my-apps-users-save)), empty
for each stage, so an app that saves or signs people in does so in its
checks before its preview does.

### A run takes a push or a merge through ten stages in order, and is running, passed, failed or cancelled

The stages are restore, generate, model, simulate, replay, types, proofs,
tests, page exploration and preview deploy. Each runs the script the app's
`package.json` declares for it: restore installs its packages, then
`generate`, `model`, `simulate`, `replay`, `typecheck`, `proofs`, `test`,
`explore` and, for the preview deploy, `build`; an app with no
`package.json` is served as its files are. A run checks the one commit its
first stage found on its branch, in one machine that installs the app's
packages once. A run arrives once, from a push
to a task's branch or from a merge to main, and every merge is checked as
a push to a task's branch is. It then starts running, before the first
stage. A run knows what started it, its position (how many stages have
passed), how many of those were reused from the cache, how many seconds
were billed, which stages were skipped, whether a cancel cut a stage off
part way, whether it reused a
model or proof result that an ordinary run wrote, and whether, where and
with what it was opened. Nothing happens to a run before it arrives.

```quint
type Stage = Restore | Generate | Model | Simulate | Replay | Types | Proofs | Tests | Exploration | Preview
type Outcome = Running | Passed | Failed | Cancelled
type Trigger = NotArrived | Push | Merge
type Evidence = NoEvidence | ErrorOutput | TraceAndBrokenRule | UnprovedRule | FailingTest
type Place = NotOpened | ItsTask | Main
type CheckRun = {
  trigger: Trigger, position: int, result: Outcome, reused: int, skipped: List[Stage], billed: int,
  cutOff: bool, reusedUntrusted: bool, opened: bool, shows: Evidence, openedIn: Place
}

pure val stageCount = 10
pure val initial: CheckRun = {
  trigger: NotArrived, position: 0, result: Running, reused: 0, skipped: List(), billed: 0,
  cutOff: false, reusedUntrusted: false, opened: false, shows: NoEvidence, openedIn: NotOpened
}
pure val secondsValues = Set(1, 30, 600)
pure val triggerValues = Set(Push, Merge)

pure def stageAt(place: int): Stage =
  if (place <= 1) Restore
  else if (place == 2) Generate
  else if (place == 3) Model
  else if (place == 4) Simulate
  else if (place == 5) Replay
  else if (place == 6) Types
  else if (place == 7) Proofs
  else if (place == 8) Tests
  else if (place == 9) Exploration
  else Preview

pure def upNext(r: CheckRun): Stage = stageAt(r.position + 1)
pure def resultAt(place: int): Outcome = if (place >= stageCount) Passed else Running
pure def arrived(r: CheckRun): bool = r.trigger != NotArrived

pure def canArrive(r: CheckRun, trigger: Trigger): bool = r == initial and trigger != NotArrived
pure def arrive(r: CheckRun, trigger: Trigger): CheckRun = { ...r, trigger: trigger }

pure val fair_arrive = "weak"
```

### A stage runs only when every stage before it passed

The stage at the run's position runs for some seconds, which are billed.
Passing it moves the run to the next stage, and the tenth pass ends the run.

```quint
pure def canRunStage(r: CheckRun, seconds: int): bool = arrived(r) and r.result == Running and seconds > 0
pure def runStage(r: CheckRun, seconds: int): CheckRun =
  { ...r, position: r.position + 1, result: resultAt(r.position + 1), billed: r.billed + seconds }

pure val weight_runStage = 3
```

### A stage that fails ends the run where it stands

Its seconds are billed, and no later stage runs.

```quint
pure def canFailStage(r: CheckRun, seconds: int): bool = arrived(r) and r.result == Running and seconds > 0
pure def failStage(r: CheckRun, seconds: int): CheckRun = { ...r, result: Failed, billed: r.billed + seconds }
```

### A stage the app declares nothing for is skipped: it passes without running, bills nothing and checks no rule

An app with no `package.json` declares nothing but its files, and one
with a `package.json` declares the scripts it has. The preview deploy is
never skipped: it builds the app, or, with no `package.json`, takes its
files as they are.

Exiting successfully passes a script. To report coverage the app writes
one line beginning with `SLOP_RULES ` followed by a JSON object with
`commit` equal to the runner's `SLOP_CHECK_COMMIT`, `stage` equal to
`Proofs` or `Tests`, and `rules` listing the story number, exact text
and Quint definition of each rule that passed. The helper receives those
identities in the brief. A missing, malformed, duplicate or truncated
report, one for another commit or stage, or a report over 32,768
characters or 128 rules gives no rule credit. A script can report only
what it checked. An app's own report is not independent proof.

```quint
pure def canSkipStage(r: CheckRun): bool = arrived(r) and r.result == Running and upNext(r) != Preview
pure def skipStage(r: CheckRun): CheckRun =
  { ...r, position: r.position + 1, result: resultAt(r.position + 1), skipped: r.skipped.append(upNext(r)) }

pure def alwaysSkippedStagesArePassedAndNotThePreview(r: CheckRun): bool =
  r.skipped.every(s => s != Preview and r.position >= placeOf(s))

pure def placeOf(s: Stage): int =
  if (s == Restore) 1 else if (s == Generate) 2 else if (s == Model) 3 else if (s == Simulate) 4
  else if (s == Replay) 5 else if (s == Types) 6 else if (s == Proofs) 7 else if (s == Tests) 8
  else if (s == Exploration) 9 else 10
```

### A run can skip what its app does not declare and still pass

```quint
pure def sometimesPassedWithSkips(r: CheckRun): bool = r.result == Passed and r.skipped.length() == stageCount - 1

pure val eval_witness_sometimesPassedWithSkips = (
  ("arrive", Merge),
  "skipStage", "skipStage", "skipStage", "skipStage", "skipStage",
  "skipStage", "skipStage", "skipStage", "skipStage", ("runStage", 1)
)
```

### A run passes only when all ten stages passed

A version number cannot prove that a check ran. Only Control records
the stages for the repository and commit it pinned. The Box daemon
offers no route to turn a version number into a passing result.

```quint
pure def alwaysPassedMeansAllTen(r: CheckRun): bool = (r.result == Passed) iff (r.position == stageCount)
```

### The position only advances, one stage at a time, and never past the last stage

```quint
pure def alwaysPositionIsAStage(r: CheckRun): bool = 0 <= r.position and r.position <= stageCount

pure def stepPositionOnlyAdvances(before: CheckRun, after: CheckRun): bool =
  after.position == before.position or after.position == before.position + 1
```

### Every run ends: it passes, fails or is cancelled

The runner does not leave a running run waiting. It ends within eleven
events, because the first is its arrival and each one after it passes a
stage or ends the run. A stage the runner still cannot start once its
retries run out, because no machine or copy of the work can be had, ends
the run cancelled, as if its work were stopped, and bills nothing for it.

```quint
pure def leadsToEnded(r: CheckRun, later: CheckRun): bool = later.result != Running

pure val fair_runStage = "weak"
pure val within_leadsToEnded = 11
```

### A run can pass all ten stages

```quint
pure def sometimesPassed(r: CheckRun): bool = r.result == Passed and r.billed > 0

pure val eval_witness_sometimesPassed = (
  ("arrive", Push),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30)
)
```

### A run can fail at its proofs, with the six stages before them passed

```quint
pure def sometimesFailedAtProofs(r: CheckRun): bool = r.result == Failed and upNext(r) == Proofs
```

### A failed run is opened once, at the stage that failed: a push's on its task, a merge's on main

It is opened once and stays where it stopped, and its checks open at the
stage that failed. A failed run on a task's branch opens on that task, which
is repaired
([Goals and swarm](../swarm/index.md#a-task-that-fails-is-repaired-at-most-twice-and-a-third-failure-fails-the-goal)).
A failed run on main opens on main; inside a goal a task is added to fix it
([Goals and swarm](../swarm/index.md#a-goal-is-done-only-when-every-task-is-merged-and-the-checks-on-the-result-pass)).
Only a failed run is opened.

```quint
pure def placeFor(t: Trigger): Place = if (t == Merge) Main else ItsTask

pure def canOpenFailure(r: CheckRun): bool = r.result == Failed and not(r.opened)
pure def openFailure(r: CheckRun): CheckRun =
  { ...r, opened: true, shows: carries(upNext(r)), openedIn: placeFor(r.trigger) }

pure def alwaysOnlyAFailureIsOpened(r: CheckRun): bool = r.opened implies r.result == Failed
```

### A failure carries what its stage found

A failure at model, simulate or replay carries a trace and the rule it
breaks; at proofs, the rule that was not proved; at tests or page
exploration, the failing test or journey; and at restore, generate, types
or preview deploy, the error output. An unopened run shows nothing and is
opened nowhere. What the stage wrote is kept with the run, its last 8,000
characters, and given to the helper that repairs the task, or to the one
that fixes main.

```quint
pure def carries(s: Stage): Evidence =
  if (s == Model or s == Simulate or s == Replay) TraceAndBrokenRule
  else if (s == Proofs) UnprovedRule
  else if (s == Tests or s == Exploration) FailingTest
  else ErrorOutput

pure def alwaysOpenedWithWhatItsStageFound(r: CheckRun): bool =
  if (r.opened) r.shows == carries(upNext(r)) and r.openedIn == placeFor(r.trigger)
  else r.shows == NoEvidence and r.openedIn == NotOpened
```

### Every failed run is opened

The runner does not leave a failure unreported: opening it is the next thing
that happens to it.

```quint
pure def leadsToFailureOpened(r: CheckRun, later: CheckRun): bool = r.result == Failed implies later.opened

pure val fair_openFailure = "weak"
pure val within_leadsToFailureOpened = 1
```

### A run that failed at its proofs can be opened there

```quint
pure def sometimesOpenedAtProofs(r: CheckRun): bool = r.opened and upNext(r) == Proofs

pure val eval_witness_sometimesOpenedAtProofs = (
  ("arrive", Push),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30),
  ("runStage", 30), ("failStage", 30), "openFailure"
)
```

### A failed run on main can be opened on main

```quint
pure def sometimesMainFailureOpened(r: CheckRun): bool = r.trigger == Merge and r.opened

pure val eval_witness_sometimesMainFailureOpened = (
  ("arrive", Merge), ("runStage", 30), ("failStage", 30), "openFailure"
)
```

## Story: Stop paying for stale runs

> As slop.tech, which pays for every second a check machine runs, I want no
> stale run kept running and unchanged stages reused instead of run again,
> so that machines run only for checks that still matter.

The service cancels a run when its task ends, its project is deleted or
its organization is suspended. A task handed in again on the same commit
can reuse its previous results. If a newer push or merge moves the branch
before publishing the checked files, the newer branch wins.

### A newer push to the same branch, or a newer merge to main, cancels a run that is still running

The stage the cancel cuts off is billed for the seconds it had run, as its
container was awake for them, and nothing after it is. A cancel that lands
before a stage has run for a second bills nothing.

```quint
pure def canSupersede(r: CheckRun, spent: int): bool = arrived(r) and r.result == Running and spent >= 0
pure def supersede(r: CheckRun, spent: int): CheckRun =
  { ...r, result: Cancelled, cutOff: spent > 0, billed: r.billed + spent }
```

### Ending its task, deleting its project or suspending its organization cancels a run that is still running

Each of them stops the containers the run's stages execute in: a task is
ended when its goal stops or fails
([Goals and swarm](../swarm/index.md#the-build-stops-a-goal-and-sloptech-ends-each-task-that-was-still-at-work)),
deleting a project stops everything it runs
([Projects](../projects/index.md#only-the-owner-deletes-an-active-project-which-stops-everything-it-runs-and-takes-its-app-offline-at-once)),
closing the organization deletes each of its projects, and suspending it
stops its containers
([Identity](../identity/index.md#suspending-an-account-stops-its-work-and-nothing-new-starts-until-it-is-reinstated)).
A run on main that checks a goal's result is cancelled when that goal
stops. The run ends cancelled: the stage cut off bills the seconds its
canceller says it had run, nothing after it does, and a cancel that names no
seconds bills nothing. slop.tech's own cancels, for an ended task, a deleted
project or a suspension, name none. A stage result that arrives after the
cancel is not recorded, and a machine made for a stage the cancel overtook
is let go at once.

```quint
pure def canStopWithItsWork(r: CheckRun, spent: int): bool = arrived(r) and r.result == Running and spent >= 0
pure def stopWithItsWork(r: CheckRun, spent: int): CheckRun =
  { ...r, result: Cancelled, cutOff: spent > 0, billed: r.billed + spent }

pure val spentValues = Set(0, 1, 30)
```

### Only a cancelled run has a stage cut off

```quint
pure def alwaysOnlyACancelCutsOff(r: CheckRun): bool = r.cutOff implies r.result == Cancelled
```

### A stage whose inputs did not change is reused from the cache and bills nothing

It counts as passed, as if it had run, and is shown as reused, free. The
cache says whether the result it holds was written by a trusted run, a
check on a merged change. A run on main never reuses its preview deploy: it
builds the app from main every time, since that build is what hosting puts
up. A cached check records its result. When a later stage must run on a
fresh machine, its setup installs missing dependencies and recreates any
required generated files once in that checkout. A completely cached
hand-in starts no machine.

Only a successful stage accepted for the current run can publish a
receipt. The project records the digest of the receipt together with
that acceptance. Reuse checks the complete stored bytes against that
digest and binds the result to the organization, project, commit, stage,
command, task image and trust level. Metadata alone cannot satisfy a
stage. A missing, unreadable or mismatched receipt requires fresh work.
Proof and test receipts use a separate format version from those written
before per-rule reports. The project keeps any accepted coverage beside
the receipt digest, never in shared storage. Reusing the stage replays
only that report, subject to the same matching checks as a fresh run.
If a fresh stage fails or cannot save a new receipt, the project forgets
the earlier receipt for those inputs even if shared storage recovers.
The run and its task image must still be current when paid work
begins and when the result is accepted. A receipt expires on the
same schedule as its cache entry even if deleting the bytes failed.
Only an accepted restore refreshes the receipt's lifetime. Restore
records installed packages. Model and Proofs record proof results.
Other stages record build outputs. Each saved receipt sends its verified
size in bytes to the cache, where only the organization's total is rounded.

```quint
import cache as C from "../cache"
pure def trustSensitive(s: Stage): bool = s == Model or s == Proofs
pure def receiptKind(s: Stage): C::Kind =
  if (trustSensitive(s)) C::ProofResults else if (s == Restore) C::InstalledPackages else C::BuildOutput
pure def receiptLifetimeDays(s: Stage): int = C::limitOf(receiptKind(s))

pure def canReuseStage(r: CheckRun, trustedResult: bool): bool =
  arrived(r) and r.result == Running and
  ((r.trigger == Merge and trustSensitive(upNext(r))) implies trustedResult) and
  not(r.trigger == Merge and upNext(r) == Preview)
pure def reuseStage(r: CheckRun, trustedResult: bool): CheckRun =
  { ...r, position: r.position + 1, result: resultAt(r.position + 1), reused: r.reused + 1,
    reusedUntrusted: r.reusedUntrusted or (trustSensitive(upNext(r)) and not(trustedResult)) }

pure def stepReuseIsFree(before: CheckRun, after: CheckRun): bool =
  after.reused > before.reused implies after.billed == before.billed

pure val weight_reuseStage = 3
```

### A run on main reuses its model and proof results only when a trusted run wrote them

A run on main reuses its model and proofs stages only when the cache lets a
check on a merged change restore them
([Cache](../cache/index.md#the-project-restores-its-own-entries-a-check-on-a-merged-change-only-trusted-ones-and-any-other-project-only-shared-ones));
otherwise it runs them again, and keeps its own result under a name of its
own beside the ordinary one, which it never writes over. A push to a task's
branch may reuse what an ordinary run wrote, so an ordinary run cannot plant
a pass that main is then judged by.

```quint
pure def alwaysMainReliesOnlyOnTrustedResults(r: CheckRun): bool =
  r.trigger == Merge implies not(r.reusedUntrusted)
```

### Seconds are billed only for stages that really ran

The stages that ran are the passed ones that were neither reused nor
skipped, the one that failed and the one a cancel cut off. Each of them billed at least a second,
and nothing else billed anything: a step either runs no stage and bills
nothing, or runs one stage and bills its seconds, and nothing billed is
taken back.

```quint
pure def stagesRun(r: CheckRun): int =
  r.position - r.reused - r.skipped.length() + (if (r.result == Failed) 1 else 0) + (if (r.cutOff) 1 else 0)

pure def alwaysBilledOnlyForWork(r: CheckRun): bool =
  0 <= r.reused and r.reused + r.skipped.length() <= r.position and r.billed >= 0 and
  r.billed >= stagesRun(r) and (r.billed > 0 implies stagesRun(r) > 0)

pure def stepBilledExactlyWhenAStageRan(before: CheckRun, after: CheckRun): bool =
  (stagesRun(after) == stagesRun(before) and after.billed == before.billed) or
  (stagesRun(after) == stagesRun(before) + 1 and after.billed > before.billed)
```

### A finished run never changes, except that a failed one is opened

A passed, failed or cancelled run bills nothing more, and no later ended
task, deleted project or suspension touches it. Opening a
failed run changes nothing about it but that it is opened, where and with
what.

```quint
pure def stepFinishedOnlyOpens(before: CheckRun, after: CheckRun): bool =
  before.result != Running implies
    (after == before or
      (before.result == Failed and
        after == { ...before, opened: true, shows: after.shows, openedIn: after.openedIn }))
```

### Nothing happens to a passed or cancelled run

No stage runs, fails, is skipped or is reused in it, it does not arrive
again, no ended task, deleted project or suspension cancels it and it is
not opened, whatever state it is in, so a stage result that arrives late is
not recorded.

```quint
pure def lawPassedOrCancelledTakesNoEvent(
  r: CheckRun, trigger: Trigger, seconds: int, spent: int, trustedResult: bool
): bool =
  (r.result == Passed or r.result == Cancelled) implies
    not(canArrive(r, trigger) or canRunStage(r, seconds) or canFailStage(r, seconds) or
      canSkipStage(r) or canSupersede(r, spent) or canStopWithItsWork(r, spent) or
      canReuseStage(r, trustedResult) or canOpenFailure(r))
```

### A run can be cancelled part way, with stages still to run

```quint
pure def sometimesCancelledPartWay(r: CheckRun): bool = r.result == Cancelled and r.position >= 3
```

### A cancel can cut a stage off, and can land before anything was billed

```quint
pure def sometimesCutOffMidStage(r: CheckRun): bool = r.cutOff and r.billed > 0
pure def sometimesCancelledForFree(r: CheckRun): bool = r.result == Cancelled and r.billed == 0
```

### A run whose inputs did not change passes and bills nothing

```quint
pure def sometimesFreeRerun(r: CheckRun): bool =
  r.result == Passed and r.reused == stageCount and r.billed == 0

pure val eval_witness_sometimesFreeRerun = (
  ("arrive", Push),
  ("reuseStage", false), ("reuseStage", false), ("reuseStage", false), ("reuseStage", false),
  ("reuseStage", false), ("reuseStage", false), ("reuseStage", false), ("reuseStage", false),
  ("reuseStage", false), ("reuseStage", false)
)
```

### A push may reuse a model or proof result an ordinary run wrote

```quint
pure def sometimesPushReusedUntrusted(r: CheckRun): bool = r.trigger == Push and r.reusedUntrusted
```

### A run on main can reuse every stage but its preview deploy when trusted runs wrote their results

```quint
pure def sometimesMainRebuildsOnlyItsPreview(r: CheckRun): bool =
  r.trigger == Merge and r.result == Passed and r.reused == stageCount - 1

pure val eval_witness_sometimesMainRebuildsOnlyItsPreview = (
  ("arrive", Merge),
  ("reuseStage", true), ("reuseStage", true), ("reuseStage", true), ("reuseStage", true),
  ("reuseStage", true), ("reuseStage", true), ("reuseStage", true), ("reuseStage", true),
  ("reuseStage", true), ("runStage", 1)
)
```

### A run on main always builds its preview

```quint
pure def alwaysMainBuildsItsPreview(r: CheckRun): bool =
  (r.trigger == Merge and r.position == stageCount) implies r.reused < stageCount
```

## Story: Wire and tool bindings for checks

> As the control plane, I want checks' cross-area wires and read tool declared
> beside its machine, so that pushes, merges and stage outcomes reach
> hosting, swarm and cache reliably.

### Checks declares its cross-area wires and read tool

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitChecksPassMainHosting: W::Wire = {
  name: "checksPassMainHosting", side: W::Emit, from: "checks",
  after: Set("runStage", "reuseStage"), to: "hosting",
  does: "passMainChecks", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitChecksPassSwarm: W::Wire = {
  name: "checksPassSwarm", side: W::Emit, from: "checks",
  after: Set("runStage", "reuseStage"), to: "swarm",
  does: "passChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val emitChecksFailSwarm: W::Wire = {
  name: "checksFailSwarm", side: W::Emit, from: "checks",
  after: Set("openFailure", "supersede", "stopWithItsWork"), to: "swarm",
  does: "failChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val emitChecksFinalSwarm: W::Wire = {
  name: "checksFinalSwarm", side: W::Emit, from: "checks",
  after: Set("runStage", "reuseStage", "failStage", "supersede", "stopWithItsWork"), to: "swarm",
  does: "recordChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val emitChecksRulesBuilds: W::Wire = {
  name: "checksRulesBuilds", side: W::Emit, from: "checks",
  after: Set("runStage", "reuseStage", "skipStage", "openFailure"), to: "builds",
  does: "check", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val emitChecksStoreCache: W::Wire = {
  name: "checksStoreCache", side: W::Emit, from: "checks",
  after: Set("runStage"), to: "cache",
  does: "store", as: "Run", onRefused: W::Drop, machine: reflected
}
pure val emitChecksStoreTrustedCache: W::Wire = {
  name: "checksStoreTrustedCache", side: W::Emit, from: "checks",
  after: Set("runStage"), to: "cache",
  does: "store", as: "TrustedRun", onRefused: W::Drop, machine: reflected
}
pure val emitChecksHitCache: W::Wire = {
  name: "checksHitCache", side: W::Emit, from: "checks",
  after: Set("reuseStage"), to: "cache",
  does: "hit", as: "Run", onRefused: W::Drop, machine: reflected
}
pure val emitChecksHitTrustedCache: W::Wire = {
  name: "checksHitTrustedCache", side: W::Emit, from: "checks",
  after: Set("reuseStage"), to: "cache",
  does: "hitTrusted", as: "TrustedRun", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentityStopChecks: W::Wire = {
  name: "identityStopChecks", side: W::Accept, from: "identity",
  after: Set("suspend"), to: "checks",
  does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsStopChecks: W::Wire = {
  name: "projectsStopChecks", side: W::Accept, from: "projects",
  after: Set("remove", "removeWithOrganization"),
  to: "checks", does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmDiscardChecks: W::Wire = {
  name: "swarmDiscardChecks", side: W::Accept, from: "swarm",
  after: Set("stopTask", "stopGoal", "setSuspended", "loseTask"), to: "checks",
  does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmHandInChecks: W::Wire = {
  name: "swarmHandInChecks", side: W::Accept, from: "swarm",
  after: Set("handIn", "merge"), to: "checks",
  does: "arrive", as: "", onRefused: W::Drop, machine: reflected
}

pure val toolReadChecks: T::Tool = {
  name: "readChecks", fullName: "checks_readChecks", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Run), machine: reflected
}
```
