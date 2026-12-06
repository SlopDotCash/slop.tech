# Checks

One run of the checks on one push to a thread's branch or one version on
main (a merge, or the project's first version): ten stages in a fixed
order, each paid for by the second when it really runs. Each run's stages
execute in a container of 8 vCPU and 16 GB made for that run alone, which
the platform destroys when the run ends, is cancelled or is held by a
pause; it is never billed idle and never put to sleep, unlike an agent's workspace of 4 vCPU and 8 GB
([Containers](../containers/index.md#story-pay-only-for-seconds-that-work)).
Times are whole seconds.
Why: [PRD, Checks](../product/prd.md#checks).

## Story: Check every change

> As a builder, I want every push to my thread's branch, every merge to
> main and my project's first version checked from restore to preview
> deploy, stopping at the first failure, so that I know a change is sound
> before anyone sees it.

On screen the checks of a thread sit under its Checks, and the stages are
named Set up, Generate, Model, Simulate, Replay, Types, Proofs, Tests,
Click-through and Deploy preview: restore is shown as Set up, page
exploration as Click-through and preview deploy as Deploy preview. A run on
main is shown as "main · " and the merged thread's title, with the trigger
"merge"; the run of a project's first version is shown as "main · First
version", with the trigger "push". Every merge to main starts a run on main,
whether the person merged the thread or an approved Merge and deploy did. A
run on a thread's branch deploys that thread's preview; a run on main
deploys main's preview, at its own address
([Hosting](../hosting/index.md#story-preview-every-change)). Main's checked
version, which production takes once a thread is merged
([Hosting](../hosting/index.md#story-ship-to-production-safely)), is the
newest version on main whose run on main passed: a merge, or the project's
first version.

### A run takes a push or a merge through ten stages in order, and is running, passed, failed or cancelled

The stages are restore, generate, model, simulate, replay, types, proofs,
tests, page exploration and preview deploy. A run arrives once, from a push
to a thread's branch, from a merge to main, or from a project's first
version, which is pushed to main when the project is made from a prompt,
imported or pushed with `vibecloud push`. Every merge and the first version
are checked as a push to a thread's branch is, and both are runs on main. A
run then starts running, before the first stage. A run knows what started it, its position (how many stages have
passed), how many of those were reused from the cache, how many seconds
were billed, whether a cancel cut a stage off part way, whether it reused a
model or proof result that an ordinary run wrote, whether it is held by a
pause, and whether, where and with what it was opened. Nothing happens to a run before it arrives.

```quint
type Stage = Restore | Generate | Model | Simulate | Replay | Types | Proofs | Tests | Exploration | Preview
type Outcome = Running | Passed | Failed | Cancelled
type Trigger = NotArrived | Push | Merge | FirstVersion
type Evidence = NoEvidence | ErrorOutput | TraceAndBrokenRule | UnprovedRule | FailingTest
type Place = NotOpened | ItsThread | ProjectChatAndMergedThread | ProjectChat
type Run = {
  trigger: Trigger, position: int, result: Outcome, reused: int, billed: int, cutOff: bool,
  reusedUntrusted: bool, held: bool, opened: bool, shows: Evidence, openedIn: Place
}

pure val stageCount = 10
pure val initial: Run = {
  trigger: NotArrived, position: 0, result: Running, reused: 0, billed: 0, cutOff: false,
  reusedUntrusted: false, held: false, opened: false, shows: NoEvidence, openedIn: NotOpened
}
pure val secondsValues = Set(1, 30, 600)
pure val triggerValues = Set(Push, Merge, FirstVersion)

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

pure def upNext(r: Run): Stage = stageAt(r.position + 1)
pure def resultAt(place: int): Outcome = if (place >= stageCount) Passed else Running
pure def arrived(r: Run): bool = r.trigger != NotArrived
pure def onMain(t: Trigger): bool = t == Merge or t == FirstVersion

pure def canArrive(r: Run, trigger: Trigger): bool = r == initial and trigger != NotArrived
pure def arrive(r: Run, trigger: Trigger): Run = { ...r, trigger: trigger }

pure val fair_arrive = "weak"
```

### A stage runs only when every stage before it passed

The stage at the run's position runs for some seconds, which are billed,
unless the run is held by a pause. Passing it moves the run to the next
stage, and the tenth pass ends the run.

```quint
pure def canRunStage(r: Run, seconds: int): bool = arrived(r) and r.result == Running and not(r.held) and seconds > 0
pure def runStage(r: Run, seconds: int): Run =
  { ...r, position: r.position + 1, result: resultAt(r.position + 1), billed: r.billed + seconds }

pure val weight_runStage = 3
```

### A stage that fails ends the run where it stands

Its seconds are billed, and no later stage runs. A held run has no stage
running, so none fails.

```quint
pure def canFailStage(r: Run, seconds: int): bool = arrived(r) and r.result == Running and not(r.held) and seconds > 0
pure def failStage(r: Run, seconds: int): Run = { ...r, result: Failed, billed: r.billed + seconds }
```

### A run passes only when all ten stages passed

```quint
pure def alwaysPassedMeansAllTen(r: Run): bool = (r.result == Passed) iff (r.position == stageCount)
```

### The position only advances, one stage at a time, and never past the last stage

```quint
pure def alwaysPositionIsAStage(r: Run): bool = 0 <= r.position and r.position <= stageCount

pure def stepPositionOnlyAdvances(before: Run, after: Run): bool =
  after.position == before.position or after.position == before.position + 1
```

### Every run that is not held by a pause ends: it passes, fails or is cancelled

The runner does not leave a running run waiting. It ends, or is held by a
pause, within eleven events, because the first is its arrival and each one
after it passes a stage or ends the run. A pause may last until someone
tops up or raises the cap, so a held run waits for builds to resume or for
something to cancel it.

```quint
pure def leadsToEnded(r: Run, later: Run): bool = later.result != Running or later.held

pure val fair_runStage = "weak"
pure val within_leadsToEnded = 11
```

### A run holds before its next stage while its project is paused, and resumes there when builds resume

When its project is paused at a cap, by an empty wallet or by a declined
plan, the stage a run is in finishes first: its seconds are billed on the
run as any stage's and charged nothing
([Containers](../containers/index.md#nothing-is-charged-for-a-container-while-its-project-is-stopped)),
and how long it may take is Later in the PRD. The run is then held before
its next stage, and a run that arrives during the pause, such as the run on
main of a thread merged by hand, is held before Set up. A hold is neither an
end nor a cancel: the run keeps its position and what it reused and billed,
nothing starts in it, and when builds resume it goes on from the stage it
was held before. A held run keeps no container: the one it ran in is
destroyed at the hold, and the stage it resumes at runs in a new one that
restores what the run had from the cache, within that stage's seconds. A newer push, a newer merge to main, merging or closing its
thread, deleting its project or suspending its organization still cancels a
held run, billing nothing, as no stage is running.

```quint
pure def canHoldAtPause(r: Run): bool = arrived(r) and r.result == Running and not(r.held)
pure def holdAtPause(r: Run): Run = { ...r, held: true }

pure def canResumeAfterPause(r: Run): bool = r.result == Running and r.held
pure def resumeAfterPause(r: Run): Run = { ...r, held: false }

pure def alwaysOnlyARunningRunIsHeld(r: Run): bool = r.held implies (arrived(r) and r.result == Running)

pure def stepAHoldKeepsTheRunWhereItStands(before: Run, after: Run): bool =
  (before.held != after.held and after.result == Running) implies
    after == { ...before, held: after.held }
```

### A run can be held part way, and a run on main can be held before Set up

```quint
pure def sometimesHeldPartWay(r: Run): bool = r.held and r.position >= 3
pure def sometimesMainHeldBeforeSetUp(r: Run): bool = r.held and r.trigger == Merge and r.position == 0

pure val eval_witness_sometimesMainHeldBeforeSetUp = (("arrive", Merge), "holdAtPause")
```

### A run can pass all ten stages

```quint
pure def sometimesPassed(r: Run): bool = r.result == Passed and r.billed > 0

pure val eval_witness_sometimesPassed = (
  ("arrive", Push),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30)
)
```

### A run can fail at its proofs, with the six stages before them passed

```quint
pure def sometimesFailedAtProofs(r: Run): bool = r.result == Failed and upNext(r) == Proofs
```

### A failed run is opened once, at the stage that failed: a push's in its thread, a merge's in the project chat and on the merged thread

It is opened once and stays where it stopped, and its Checks open at the
stage that failed. A failed run on a thread's branch opens in that thread. A
failed run of a merge opens in the project chat and on the merged thread's
strip; a failed run of the project's first version, which has no thread,
opens in the project chat. Only a failed run is opened. The thread records it as failed checks,
and goes back to work once its project has a free place and is not paused;
until then it waits as ready for review, marked Checks failed
([Chat](../chat/index.md#a-thread-marked-checks-failed-stays-ready-for-review-until-its-project-has-a-free-place-then-goes-back-to-work)).
A failure on main inside a goal makes the chat add a task to fix it
([Goals and swarm](../swarm/index.md#the-checks-run-on-the-result-once-no-task-is-left-and-adding-a-task-discards-what-they-said));
outside a goal it waits for the person.

```quint
pure def placeFor(t: Trigger): Place =
  if (t == Merge) ProjectChatAndMergedThread else if (t == FirstVersion) ProjectChat else ItsThread

pure def canOpenInThread(r: Run): bool = r.result == Failed and not(r.opened)
pure def openInThread(r: Run): Run =
  { ...r, opened: true, shows: carries(upNext(r)), openedIn: placeFor(r.trigger) }

pure def alwaysOnlyAFailureIsOpened(r: Run): bool = r.opened implies r.result == Failed
```

### A failure carries what its stage found

A failure at model, simulate or replay carries a trace and the rule it
breaks; at proofs, the rule that was not proved; at tests or page
exploration, the failing test or journey; and at restore, generate, types
or preview deploy, the error output. An unopened run shows nothing and is
opened nowhere.

```quint
pure def carries(s: Stage): Evidence =
  if (s == Model or s == Simulate or s == Replay) TraceAndBrokenRule
  else if (s == Proofs) UnprovedRule
  else if (s == Tests or s == Exploration) FailingTest
  else ErrorOutput

pure def alwaysOpenedWithWhatItsStageFound(r: Run): bool =
  if (r.opened) r.shows == carries(upNext(r)) and r.openedIn == placeFor(r.trigger)
  else r.shows == NoEvidence and r.openedIn == NotOpened
```

### A run finds each rule broken, held on traces or held by proof, and a rule it did not reach keeps its last finished state

A run that passed or failed finds a rule broken when its model, simulate
or replay stage failed on a trace that breaks that rule; held by proof when
its proofs stage ran and proved the rule; and held on traces when its
simulate and replay stages passed but the rule was not proved: it has no
proof, the run stopped before its proofs, or its proofs failed on that rule.
A rule the run did not reach keeps its last finished state: the run
stopped before its replay passed, at an error or on a trace that broke
another rule. So does every rule of a run that was cancelled or is still
running, as a stage result that arrives after a cancel is not recorded. The
[PRD](../prd/index.md#story-see-whether-each-rule-holds) shows these as
failing, proved and tested.

```quint
type Finding = KeepsItsLastState | FoundBroken | FoundHeldOnTraces | FoundHeldByProof

pure def finished(r: Run): bool = r.result == Passed or r.result == Failed
pure def failedAt(r: Run, s: Stage): bool = r.result == Failed and upNext(r) == s
pure def breaksOnATrace(s: Stage): bool = s == Model or s == Simulate or s == Replay
pure def heldOnTraces(r: Run): bool = r.position >= 5
pure def proofsRan(r: Run): bool = r.position >= 7 or failedAt(r, Proofs)

pure def findingFor(r: Run, named: bool, hasProof: bool): Finding =
  if (not(finished(r))) KeepsItsLastState
  else if (named and r.result == Failed and breaksOnATrace(upNext(r))) FoundBroken
  else if (not(heldOnTraces(r))) KeepsItsLastState
  else if (hasProof and proofsRan(r) and not(named and failedAt(r, Proofs))) FoundHeldByProof
  else FoundHeldOnTraces

pure def lawOnlyATraceBreaksARule(r: Run, named: bool, hasProof: bool): bool =
  findingFor(r, named, hasProof) == FoundBroken iff (named and r.result == Failed and breaksOnATrace(upNext(r)))
pure def lawOnlyItsProofsProveARule(r: Run, named: bool, hasProof: bool): bool =
  findingFor(r, named, hasProof) == FoundHeldByProof implies
    (hasProof and proofsRan(r) and not(named and failedAt(r, Proofs)))
pure def lawARuleNotReachedKeepsItsLastState(r: Run, named: bool, hasProof: bool): bool =
  (not(finished(r)) or (r.position < 5 and not(named and r.result == Failed and breaksOnATrace(upNext(r))))) implies
    findingFor(r, named, hasProof) == KeepsItsLastState
```

### The PRD shows each rule as main's latest finished run found it, and a run on a thread's branch shows only in its thread

What a run on a thread's branch finds shows only in that thread's Checks
and Changes, beside the stories and rules the thread has not merged; it
never sets the state the PRD shows. The PRD shows each section's stories
and rules as they stand on main, each with what the latest run on main that
passed or failed found of it.

```quint
pure def setsThePrd(r: Run): bool = onMain(r.trigger) and finished(r)
pure def prdFindingFor(r: Run, named: bool, hasProof: bool): Finding =
  if (setsThePrd(r)) findingFor(r, named, hasProof) else KeepsItsLastState

pure def lawABranchRunLeavesThePrd(r: Run, named: bool, hasProof: bool): bool =
  r.trigger == Push implies prdFindingFor(r, named, hasProof) == KeepsItsLastState
```

### A run on main can prove a rule on the PRD, and can find one broken

```quint
pure def sometimesMainProvesARule(r: Run): bool = prdFindingFor(r, false, true) == FoundHeldByProof
pure def sometimesMainBreaksARule(r: Run): bool = prdFindingFor(r, true, false) == FoundBroken

pure val eval_witness_sometimesMainBreaksARule = (
  ("arrive", Merge), ("runStage", 30), ("runStage", 30), ("failStage", 30)
)
```

### Every failed run is opened

The runner does not leave a failure unreported: opening it is the next thing
that happens to it.

```quint
pure def leadsToFailureOpened(r: Run, later: Run): bool = r.result == Failed implies later.opened

pure val fair_openInThread = "weak"
pure val within_leadsToFailureOpened = 1
```

### A run that failed at its proofs can be opened there

```quint
pure def sometimesOpenedAtProofs(r: Run): bool = r.opened and upNext(r) == Proofs

pure val eval_witness_sometimesOpenedAtProofs = (
  ("arrive", Push),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30),
  ("runStage", 30), ("failStage", 30), "openInThread"
)
```

### A failed run on main can be opened in the project chat

```quint
pure def sometimesMainFailureOpened(r: Run): bool = r.trigger == Merge and r.opened

pure val eval_witness_sometimesMainFailureOpened = (
  ("arrive", Merge), ("runStage", 30), ("failStage", 30), "openInThread"
)
```

### A project's first version can pass its run on main

```quint
pure def sometimesFirstVersionPassed(r: Run): bool = r.trigger == FirstVersion and r.result == Passed

pure val eval_witness_sometimesFirstVersionPassed = (
  ("arrive", FirstVersion),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30),
  ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30), ("runStage", 30)
)
```

## Story: Stop paying for stale runs

> As the person paying, I want a run cancelled the moment a newer push
> replaces it, and unchanged stages reused instead of run again, so that I
> pay only for checks that still matter.

No person cancels or re-runs a run by hand; a newer push, a newer merge to
main, merging or closing its thread, deleting its project or suspending the
organization cancels it. What is running lists a run without a Stop, and
stopping the agent that pushed leaves it running
([Chat](../chat/index.md#anything-running-can-be-stopped-and-stopping-the-agent-stops-what-it-started)).

### A newer push to the same branch, or a newer merge to main, cancels a run that is still running

The stage the cancel cuts off is billed for the seconds it had run, as its
container was awake for them, and nothing after it is. A cancel that lands
before a stage has run for a second, or while the run is held by a pause,
bills nothing.

```quint
pure def canSupersede(r: Run, spent: int): bool =
  arrived(r) and r.result == Running and spent >= 0 and (r.held implies spent == 0)
pure def supersede(r: Run, spent: int): Run =
  { ...r, result: Cancelled, cutOff: spent > 0, billed: r.billed + spent, held: false }

pure val spentValues = Set(0, 1, 30)
```

### Merging or closing its thread, deleting its project or suspending its organization cancels a run that is still running

Each of them stops the containers the run's stages execute in. Merging a
thread cancels the run still running on its branch, as the merge starts a
run on main that checks the merged change; what the cancelled run would
have found is not recorded, and the thread's Checks show it cancelled.
Closing a thread stops everything under it
([Chat](../chat/index.md#the-person-can-close-a-thread-without-merging-it-and-everything-under-it-stops)),
deleting a project stops everything it runs
([Projects](../projects/index.md#an-owner-or-admin-deletes-an-active-project-which-stops-everything-it-runs-at-once-and-keeps-its-repository-its-data-and-its-mirror-setting)),
closing the organization deletes each of its projects, and suspending it
stops its containers
([Identity](../identity/index.md#suspending-an-organization-stops-its-sessions-containers-and-cloud-boxes-and-nothing-new-starts-until-it-is-reinstated)).
A run on main has no thread to merge or close. The run ends cancelled and is
billed as a run a newer push cancelled: the stage cut off is billed for the
seconds it had run, nothing after it is, and a cancel that lands before a
stage has run for a second, or while the run is held, bills nothing. A stage
result that arrives after the cancel is not recorded.

```quint
pure def canStopWithItsWork(r: Run, spent: int): bool =
  arrived(r) and r.result == Running and spent >= 0 and (r.held implies spent == 0)
pure def stopWithItsWork(r: Run, spent: int): Run =
  { ...r, result: Cancelled, cutOff: spent > 0, billed: r.billed + spent, held: false }
```

### Only a cancelled run has a stage cut off

```quint
pure def alwaysOnlyACancelCutsOff(r: Run): bool = r.cutOff implies r.result == Cancelled
```

### A stage whose inputs did not change is reused from the cache and bills nothing

It counts as passed, as if it had run, and is shown as reused, free. A held
run reuses nothing until builds resume. The cache says whether the result
it holds was written by a trusted run, a check on a merged change.

```quint
pure def trustSensitive(s: Stage): bool = s == Model or s == Proofs

pure def canReuseStage(r: Run, trustedResult: bool): bool =
  arrived(r) and r.result == Running and not(r.held) and
  ((onMain(r.trigger) and trustSensitive(upNext(r))) implies trustedResult)
pure def reuseStage(r: Run, trustedResult: bool): Run =
  { ...r, position: r.position + 1, result: resultAt(r.position + 1), reused: r.reused + 1,
    reusedUntrusted: r.reusedUntrusted or (trustSensitive(upNext(r)) and not(trustedResult)) }

pure def stepReuseIsFree(before: Run, after: Run): bool =
  after.reused > before.reused implies after.billed == before.billed

pure val weight_reuseStage = 3
```

### A run on main reuses its model and proof results only when a trusted run wrote them

A run on main, of a merge or of the project's first version, reuses its
model and proofs stages only when the cache lets a check on a merged change
restore them
([Cache](../cache/index.md#the-project-restores-its-own-entries-a-check-on-a-merged-change-only-trusted-ones-and-any-other-project-only-shared-ones));
otherwise it runs them again. A push to a thread's branch may reuse what an
ordinary run wrote, so an ordinary run cannot plant a pass that main is
then judged by.

```quint
pure def alwaysMainReliesOnlyOnTrustedResults(r: Run): bool =
  onMain(r.trigger) implies not(r.reusedUntrusted)
```

### Seconds are billed only for stages that really ran

The stages that ran are the passed ones that were not reused, the one that
failed and the one a cancel cut off. Each of them billed at least a second,
and nothing else billed anything: a step either runs no stage and bills
nothing, or runs one stage and bills its seconds, and nothing billed is
taken back.

```quint
pure def stagesRun(r: Run): int =
  r.position - r.reused + (if (r.result == Failed) 1 else 0) + (if (r.cutOff) 1 else 0)

pure def alwaysBilledOnlyForWork(r: Run): bool =
  0 <= r.reused and r.reused <= r.position and r.billed >= 0 and
  r.billed >= stagesRun(r) and (r.billed > 0 implies stagesRun(r) > 0)

pure def stepBilledExactlyWhenAStageRan(before: Run, after: Run): bool =
  (stagesRun(after) == stagesRun(before) and after.billed == before.billed) or
  (stagesRun(after) == stagesRun(before) + 1 and after.billed > before.billed)
```

### A finished run never changes, except that a failed one is opened

A passed, failed or cancelled run bills nothing more, and no later push,
merge, closed thread, deleted project, pause or suspension touches it. Opening a
failed run changes nothing about it but that it is opened, where and with
what.

```quint
pure def stepFinishedOnlyOpens(before: Run, after: Run): bool =
  before.result != Running implies
    (after == before or
      (before.result == Failed and
        after == { ...before, opened: true, shows: after.shows, openedIn: after.openedIn }))
```

### Nothing happens to a passed or cancelled run

No stage runs, fails or is reused in it, it does not arrive again, no push,
merge, closed thread, deleted project or suspension cancels it, no pause
holds it and it is not opened, whatever state it is in, so a stage result
that arrives late is not recorded.

```quint
pure def lawPassedOrCancelledTakesNoEvent(
  r: Run, trigger: Trigger, seconds: int, spent: int, trustedResult: bool
): bool =
  (r.result == Passed or r.result == Cancelled) implies
    not(canArrive(r, trigger) or canRunStage(r, seconds) or canFailStage(r, seconds) or
      canSupersede(r, spent) or canStopWithItsWork(r, spent) or canReuseStage(r, trustedResult) or
      canHoldAtPause(r) or canResumeAfterPause(r) or canOpenInThread(r))
```

### A run can be cancelled part way, with stages still to run

```quint
pure def sometimesCancelledPartWay(r: Run): bool = r.result == Cancelled and r.position >= 3
```

### A cancel can cut a stage off, and can land before anything was billed

```quint
pure def sometimesCutOffMidStage(r: Run): bool = r.cutOff and r.billed > 0
pure def sometimesCancelledForFree(r: Run): bool = r.result == Cancelled and r.billed == 0
```

### A run whose inputs did not change passes and bills nothing

```quint
pure def sometimesFreeRerun(r: Run): bool =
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
pure def sometimesPushReusedUntrusted(r: Run): bool = r.trigger == Push and r.reusedUntrusted
```

### A run on main can reuse every stage when trusted runs wrote its results

```quint
pure def sometimesMainFreeRerun(r: Run): bool =
  r.trigger == Merge and r.result == Passed and r.reused == stageCount

pure val eval_witness_sometimesMainFreeRerun = (
  ("arrive", Merge),
  ("reuseStage", true), ("reuseStage", true), ("reuseStage", true), ("reuseStage", true),
  ("reuseStage", true), ("reuseStage", true), ("reuseStage", true), ("reuseStage", true),
  ("reuseStage", true), ("reuseStage", true)
)
```
