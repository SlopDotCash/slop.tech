# Goals and swarm

The parallel work under one build: a goal is split into tasks, every task
that can start starts at once, each in its own container with its own check
run, and the result is merged and checked with nobody watching. Each build
gives its goal a name of its own, so a project's next build is a new goal
beside the finished ones. Nobody merges, steers, retries or drops a task by hand: a task
whose checks pass is merged, and a task that fails is repaired a fixed
number of times before the goal fails. Why:
[PRD, App builds and progress](../product/prd.md#app-builds-and-progress).

## Story: Give a goal and let it run

> As a person building an app, I want the build to split its goal into
> tasks, run them, repair what fails and finish only when the result passes
> its checks, so that I come back to a finished app without having to know
> what happened under it.

### A goal is a draft until it is planned, then runs until it is done, stopped or failed, and holds its tasks by number

A task waits, works, is being checked, is being merged, is merged, or was
ended when its goal stopped or failed. It knows the tasks it needs merged
before it starts, how many times it was repaired, what its helper is doing
and the container it works in. A goal knows how many tasks it has planned
or added, how many times the checks on its result sent it back for a fix,
whether those checks passed, and whether its organization is suspended.

The build plans and stops a goal; a task's helper, holding the run token
of its container, says what it is doing and hands its work in or gives the
task up; the
platform's checks judge each task and the result; and slop.tech itself
starts, merges and ends tasks. Nobody else acts on a goal.

```quint
type Phase = Draft | Running | Stopped | Done | Failed
type Stage = Waiting | Working | Checking | Merging | Merged | Ended
type Activity = Idle | Starting | Reading | Writing | Commanding | Testing
type Actor = Builds | Run | Checks | Platform
type Task = { stage: Stage, needs: Set[int], repairs: int, activity: Activity, container: str }
type Goal = {
  phase: Phase, tasks: int -> Task, numbers: Set[int], count: int, fixes: int, checked: bool,
  suspended: bool
}

pure val noTask: Task = { stage: Waiting, needs: Set(), repairs: 0, activity: Idle, container: "" }
pure val initial: Goal = {
  phase: Draft, tasks: Map(), numbers: Set(), count: 0, fixes: 0, checked: false, suspended: false
}

pure def holdsTask(g: Goal, task: int): bool = g.numbers.contains(task)
pure def taskAt(g: Goal, task: int): Task = if (g.tasks.keys().contains(task)) g.tasks.get(task) else noTask
pure def isActive(s: Stage): bool = s == Working or s == Checking or s == Merging
```

### The build plans a draft's tasks one by one, each needing only tasks planned before it, then sets the goal running

Tasks are numbered from 0 in the order they are planned, at most sixteen.
A task needs only tasks planned before it, so the tasks never wait on one
another in a circle and the first one needs nothing. A goal runs once it has
at least one task; a goal that has heard its organization is suspended is
not set running.

```quint
pure val maxTasks = 16
pure val needsValues = Set(Set(), Set(0), Set(1), Set(0, 1))

pure def canPlanTask(g: Goal, needs: Set[int], by: Actor): bool =
  by == Builds and g.phase == Draft and g.count < maxTasks and needs.forall(j => 0 <= j and j < g.count)
pure def planTask(g: Goal, needs: Set[int], by: Actor): Goal =
  { ...g, tasks: g.tasks.put(g.count, { ...noTask, needs: needs }), numbers: g.numbers.union(Set(g.count)),
    count: g.count + 1 }

pure def canPlanGoal(g: Goal, by: Actor): bool =
  by == Builds and g.phase == Draft and g.count >= 1 and not(g.suspended)
pure def planGoal(g: Goal, by: Actor): Goal = { ...g, phase: Running }
```

### A goal that is not running yet has started nothing

Every task of a draft waits, has not been repaired, is doing nothing and has
no container.

```quint
pure def fresh(t: Task): bool =
  t.stage == Waiting and t.repairs == 0 and t.activity == Idle and t.container == ""

pure def alwaysADraftStartedNothing(g: Goal): bool =
  g.phase == Draft implies (g.fixes == 0 and not(g.checked) and g.numbers.forall(k => fresh(taskAt(g, k))))
```

### Every task has a number below the count of tasks, and needs only tasks numbered before it

```quint
pure def alwaysTasksAreNumbered(g: Goal): bool =
  g.count >= 0 and g.numbers.forall(k => 0 <= k and k < g.count)

pure def alwaysANeedComesFirst(g: Goal): bool =
  g.numbers.forall(k => taskAt(g, k).needs.forall(j => 0 <= j and j < k))
```

### A task's helper says what it is doing in words of a fixed list, and only while the task works

A helper reports that it is reading, writing, running commands or testing,
never anything it or a model wrote, so what a person sees of the build is
read from the state of the work. A task that does not work is doing
nothing; one that has just started or gone back to work is starting.

```quint
pure def reported(a: Activity): bool = a == Reading or a == Writing or a == Commanding or a == Testing

pure def canReport(g: Goal, task: int, activity: Activity, by: Actor): bool =
  by == Run and g.phase == Running and holdsTask(g, task) and taskAt(g, task).stage == Working and
    reported(activity)
pure def report(g: Goal, task: int, activity: Activity, by: Actor): Goal =
  { ...g, tasks: g.tasks.put(task, { ...taskAt(g, task), activity: activity }) }

pure def alwaysOnlyAWorkingTaskIsBusy(g: Goal): bool =
  g.numbers.forall(k => taskAt(g, k).stage != Working implies taskAt(g, k).activity == Idle)
```

### A task whose work is finished is handed in by its helper, and its check run starts

```quint
pure def canHandIn(g: Goal, task: int, by: Actor): bool =
  by == Run and g.phase == Running and holdsTask(g, task) and taskAt(g, task).stage == Working
pure def handIn(g: Goal, task: int, by: Actor): Goal =
  { ...g, tasks: g.tasks.put(task, { ...taskAt(g, task), stage: Checking, activity: Idle }) }
```

### A task whose checks pass is merged with nobody asked

Only the platform's checks say a task passed, and only of one being
checked, for the attempt being checked: a result for an attempt before its
last repair changes nothing. slop.tech prepares the merge from the Git
commit that passed those checks. It checks the running goal and attempt
again before pushing, and pushes only if the task still names that commit
and main has not moved. A merge or conflict from an earlier attempt cannot
settle its replacement.

```quint
pure val attemptValues = Set(0, 1, 2)

pure def checking(g: Goal, task: int, attempt: int): bool =
  g.phase == Running and holdsTask(g, task) and taskAt(g, task).stage == Checking and taskAt(g, task).repairs == attempt

pure def canPassChecks(g: Goal, task: int, attempt: int, by: Actor): bool = by == Checks and checking(g, task, attempt)
pure def passChecks(g: Goal, task: int, attempt: int, by: Actor): Goal =
  { ...g, tasks: g.tasks.put(task, { ...taskAt(g, task), stage: Merging }) }

pure def merging(g: Goal, task: int, attempt: int): bool =
  g.phase == Running and holdsTask(g, task) and
  taskAt(g, task).stage == Merging and taskAt(g, task).repairs == attempt
pure def canMerge(g: Goal, task: int, attempt: int, by: Actor): bool =
  by == Platform and merging(g, task, attempt)
pure def merge(g: Goal, task: int, attempt: int, by: Actor): Goal =
  { ...g, tasks: g.tasks.put(task, { ...taskAt(g, task), stage: Merged }) }
```

### A task that fails is repaired at most twice, and a third failure fails the goal

A task fails when its checks fail or are cut off before they finish, when
its merge conflicts with main or still cannot be made once its retries run
out, or when its container is lost before its checks pass. A failed check
or a merge that failed
puts the helper back to work on the task in its container; a lost container
leaves the task waiting to start again in a new one, and a check run of the
work it handed in is discarded, so a task never goes back to work in a
container that is gone. A container lost while its task is being merged
fails nothing: the work passed its checks and the merge needs no container,
so the task only forgets the container and is merged as it would have been;
should that merge then fail, the task waits to start again in a new
container. Repairs start automatically. Each new model or compute operation
reserves funds before it starts and settles actual usage even on failure,
as described in [Billing](../billing/#story-use-credits). Replaying the same
operation does not charge it twice. A task that has been repaired twice and
fails again fails the goal, and the task ends there.

```quint
pure val repairLimit = 2

pure def repaired(task: int, g: Goal, back: Stage): Goal =
  val t = taskAt(g, task)
  if (t.repairs < repairLimit)
    { ...g, tasks: g.tasks.put(task, { ...t, stage: back, repairs: t.repairs + 1,
        activity: if (back == Working) Starting else Idle,
        container: if (back == Working) t.container else "" }) }
  else { ...g, phase: Failed, tasks: g.tasks.put(task, { ...t, stage: Ended, activity: Idle }) }

pure def canFailChecks(g: Goal, task: int, attempt: int, by: Actor): bool = by == Checks and checking(g, task, attempt)
pure def failChecks(g: Goal, task: int, attempt: int, by: Actor): Goal = repaired(task, g, Working)

pure def canConflict(g: Goal, task: int, attempt: int, by: Actor): bool =
  by == Platform and merging(g, task, attempt)
pure def conflict(g: Goal, task: int, attempt: int, by: Actor): Goal =
  repaired(task, g, if (taskAt(g, task).container == "") Waiting else Working)

pure def canLoseTask(g: Goal, task: int, by: Actor): bool =
  by == Platform and g.phase == Running and holdsTask(g, task) and isActive(taskAt(g, task).stage) and
    taskAt(g, task).container != ""
pure def loseTask(g: Goal, task: int, by: Actor): Goal =
  if (taskAt(g, task).stage == Merging) { ...g, tasks: g.tasks.put(task, { ...taskAt(g, task), container: "" }) }
  else repaired(task, g, Waiting)

pure def alwaysRepairsAreLimited(g: Goal): bool =
  0 <= g.fixes and g.fixes <= repairLimit and
  g.numbers.forall(k => 0 <= taskAt(g, k).repairs and taskAt(g, k).repairs <= repairLimit)
```

### A helper that cannot work at all gives its task up, and the goal fails at once

A helper whose model is refused to it, or whose task has no brief, can
never finish the task, in this container or another, so it gives the task
up while the task works: the task ends and the goal fails with no repair,
instead of being started again and repaired first.

```quint
pure def canAbandon(g: Goal, task: int, by: Actor): bool =
  by == Run and g.phase == Running and holdsTask(g, task) and taskAt(g, task).stage == Working
pure def abandon(g: Goal, task: int, by: Actor): Goal =
  { ...g, phase: Failed, tasks: g.tasks.put(task, { ...taskAt(g, task), stage: Ended, activity: Idle }) }

pure def sometimesGivenUp(g: Goal): bool =
  g.phase == Failed and g.numbers.exists(k => taskAt(g, k).stage == Ended and taskAt(g, k).repairs == 0)

pure val eval_witness_sometimesGivenUp =
  (("planTask", Set(), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("abandon", 0, Run))
```

### A goal is done only when every task is merged and the checks on the result pass

The checks on the result are those of main after the goal's last merge.
When they fail or are cut off, a task to fix what they found is added, needing nothing,
and the result is checked again once it is merged; a third failure of the
result fails the goal.

```quint
pure def allMerged(g: Goal): bool =
  g.count > 0 and g.numbers.forall(k => taskAt(g, k).stage == Merged)

pure def canRecordChecks(g: Goal, passed: bool, by: Actor): bool =
  by == Checks and g.phase == Running and allMerged(g)
pure def recordChecks(g: Goal, passed: bool, by: Actor): Goal =
  if (passed) { ...g, phase: Done, checked: true }
  else if (g.fixes < repairLimit)
    { ...g, tasks: g.tasks.put(g.count, noTask), numbers: g.numbers.union(Set(g.count)), count: g.count + 1,
      fixes: g.fixes + 1 }
  else { ...g, phase: Failed }

pure def alwaysDoneIsCheckedAndMerged(g: Goal): bool =
  (g.phase == Done iff g.checked) and (g.phase == Done implies allMerged(g))
```

### A task starts only after every task it needs is merged

```quint
pure def needsMerged(g: Goal, t: Task): bool = t.needs.forall(j => taskAt(g, j).stage == Merged)

pure def alwaysStartedAfterItsNeeds(g: Goal): bool =
  g.numbers.forall(k => taskAt(g, k).stage != Waiting implies needsMerged(g, taskAt(g, k)))
```

### A merged task stays merged, no task is lost and a repair is never taken back

```quint
pure def stepMergedStaysMerged(before: Goal, after: Goal): bool =
  before.numbers.forall(k =>
    after.numbers.contains(k) and
    (taskAt(before, k).stage == Merged implies taskAt(after, k).stage == Merged) and
    taskAt(after, k).repairs >= taskAt(before, k).repairs) and
  after.count >= before.count and after.fixes >= before.fixes
```

### The build stops a goal, and slop.tech ends each task that was still at work

A stopped goal runs nothing again. Each task that was working, being
checked or being merged is ended, its container let go and its check run
discarded; tasks already merged stay merged and the others keep waiting. A
merged task's container is let go as soon as it is merged. When every task
was merged, the checks on the result are discarded too, so a stopped goal
never makes a preview. A merge that was already being made when the goal
stopped may still reach main, as that work passed its checks; the task stays
ended and the stopped goal makes nothing of it.

```quint
pure def canStopGoal(g: Goal, by: Actor): bool = by == Builds and g.phase == Running
pure def stopGoal(g: Goal, by: Actor): Goal = { ...g, phase: Stopped }

pure def canStopTask(g: Goal, task: int, by: Actor): bool =
  by == Platform and (g.phase == Stopped or g.phase == Failed) and holdsTask(g, task) and
    isActive(taskAt(g, task).stage)
pure def stopTask(g: Goal, task: int, by: Actor): Goal =
  { ...g, tasks: g.tasks.put(task, { ...taskAt(g, task), stage: Ended, activity: Idle }) }

pure def alwaysOnlyAHaltedGoalEndsATask(g: Goal): bool =
  g.numbers.forall(k => taskAt(g, k).stage == Ended implies (g.phase == Stopped or g.phase == Failed))
```

### A goal that is done, stopped or failed never runs again

```quint
pure def stepHaltedStaysHalted(before: Goal, after: Goal): bool =
  (before.phase == Done or before.phase == Stopped or before.phase == Failed) implies after.phase == before.phase
```

### Every task still at work in a stopped or failed goal is ended

```quint
pure def anyActive(g: Goal): bool = g.numbers.exists(k => isActive(taskAt(g, k).stage))

pure def leadsToHaltedGoalEndsItsTasks(g: Goal, later: Goal): bool =
  (g.phase == Stopped or g.phase == Failed) implies not(anyActive(later))

pure val fair_stopTask = "weak"
```

### Suspending the organization stops its running goal, and reinstating it restarts nothing

When staff suspend the organization
([Identity](../identity/index.md#suspending-an-account-stops-its-work-and-nothing-new-starts-until-it-is-reinstated)),
slop.tech stops its running goal as the build's Stop does. A build that was
still planning when the account was suspended is ended by the build itself
([Builds](../builds/index.md#stopping-a-build-before-it-is-finishing-or-deleting-its-project-ends-it-and-uses-no-calls)),
so a goal it had not made yet is never set running. Reinstating it leaves
the goal stopped; the build starts a new one.

```quint
pure def canSetSuspended(g: Goal, on: bool, by: Actor): bool = by == Platform and on != g.suspended
pure def setSuspended(g: Goal, on: bool, by: Actor): Goal =
  if (on and g.phase == Running) { ...g, suspended: true, phase: Stopped } else { ...g, suspended: on }

pure def alwaysSuspendedIsNotRunning(g: Goal): bool = g.suspended implies g.phase != Running
```

### A goal can finish after a task was repaired

```quint
pure def sometimesDoneAfterARepair(g: Goal): bool =
  g.phase == Done and g.numbers.exists(k => taskAt(g, k).repairs > 0)

pure val eval_witness_sometimesDoneAfterARepair =
  (("planTask", Set(), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("handIn", 0, Run),
   ("failChecks", 0, 0, Checks), ("handIn", 0, Run), ("passChecks", 0, 1, Checks), ("merge", 0, 1, Platform),
   ("recordChecks", true, Checks))
```

### A goal can finish after the checks on its result sent it back for a fix

```quint
pure def sometimesDoneAfterAFix(g: Goal): bool = g.phase == Done and g.fixes > 0

pure val eval_witness_sometimesDoneAfterAFix =
  (("planTask", Set(), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("handIn", 0, Run),
   ("passChecks", 0, 0, Checks), ("merge", 0, 0, Platform), ("recordChecks", false, Checks),
   ("start", 1, "ctr_b", Platform), ("handIn", 1, Run), ("passChecks", 1, 0, Checks), ("merge", 1, 0, Platform),
   ("recordChecks", true, Checks))
```

### A goal can fail once a task has failed three times

```quint
pure def sometimesFailed(g: Goal): bool = g.phase == Failed

pure val eval_witness_sometimesFailed =
  (("planTask", Set(), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("handIn", 0, Run),
   ("failChecks", 0, 0, Checks), ("handIn", 0, Run), ("failChecks", 0, 1, Checks), ("handIn", 0, Run),
   ("failChecks", 0, 2, Checks))
```

### A task whose container was lost while it was merged is merged without a repair

```quint
pure def sometimesMergedAfterItsContainerWasLost(g: Goal): bool =
  g.numbers.exists(k => taskAt(g, k).stage == Merged and taskAt(g, k).repairs == 0 and taskAt(g, k).container == "")

pure val eval_witness_sometimesMergedAfterItsContainerWasLost =
  (("planTask", Set(), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("handIn", 0, Run),
   ("passChecks", 0, 0, Checks), ("loseTask", 0, Platform), ("merge", 0, 0, Platform))
```

### A task whose container was lost can start again in a new one

```quint
pure def sometimesStartedAgain(g: Goal): bool =
  g.numbers.exists(k => taskAt(g, k).stage == Working and taskAt(g, k).repairs > 0 and taskAt(g, k).container == "ctr_b")

pure val eval_witness_sometimesStartedAgain =
  (("planTask", Set(), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("loseTask", 0, Platform),
   ("start", 0, "ctr_b", Platform))
```

### A goal whose tasks depend on one another can finish

```quint
pure def sometimesAChainIsDone(g: Goal): bool =
  g.phase == Done and g.numbers.exists(k => taskAt(g, k).needs.size() > 0)

pure val eval_witness_sometimesAChainIsDone =
  (("planTask", Set(), Builds), ("planTask", Set(0), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("report", 0, Writing, Run),
   ("handIn", 0, Run), ("passChecks", 0, 0, Checks), ("merge", 0, 0, Platform), ("start", 1, "ctr_b", Platform),
   ("handIn", 1, Run), ("passChecks", 1, 0, Checks), ("merge", 1, 0, Platform), ("recordChecks", true, Checks))
```

### A stopped goal ends what was at work and keeps what was merged

```quint
pure def sometimesStoppedPartWay(g: Goal): bool =
  g.phase == Stopped and g.numbers.exists(k => taskAt(g, k).stage == Ended) and
    g.numbers.exists(k => taskAt(g, k).stage == Merged)

pure val eval_witness_sometimesStoppedPartWay =
  (("planTask", Set(), Builds), ("planTask", Set(), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("start", 1, "ctr_b", Platform),
   ("handIn", 0, Run), ("passChecks", 0, 0, Checks), ("merge", 0, 0, Platform), ("stopGoal", Builds),
   ("stopTask", 1, Platform))
```

### Suspending the organization can stop a goal while its tasks work

```quint
pure def sometimesSuspendedWhileWorking(g: Goal): bool =
  g.suspended and g.phase == Stopped and anyActive(g)

pure val eval_witness_sometimesSuspendedWhileWorking =
  (("planTask", Set(), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("setSuspended", true, Platform))
```

## Story: Work in parallel, always

> As a person building an app, I want every task that can start to start at
> once, each on its own branch and in its own container, so that a build
> takes as long as its longest chain of tasks and not the sum of them.

### slop.tech starts a task once every task it needs is merged, in a container of its own

Each task that starts is given a container of its own from the project's
[pool](../containers/pool.md), and each hand-in of it is checked in a check
run of its own. A task at work or being checked always has its container.

```quint
pure def startable(g: Goal, task: int): bool =
  holdsTask(g, task) and taskAt(g, task).stage == Waiting and needsMerged(g, taskAt(g, task))
pure val taskValues = Set(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18)
pure val containerValues = Set("", "ctr_a", "ctr_b")

pure def canStart(g: Goal, task: int, container: str, by: Actor): bool =
  by == Platform and g.phase == Running and container != "" and startable(g, task)
pure def start(g: Goal, task: int, container: str, by: Actor): Goal =
  { ...g, tasks: g.tasks.put(task, { ...taskAt(g, task), stage: Working, activity: Starting, container: container }) }

pure def alwaysAStartedTaskHasItsContainer(g: Goal): bool =
  g.numbers.forall(k => (taskAt(g, k).stage == Working or taskAt(g, k).stage == Checking) implies taskAt(g, k).container != "")
```

### A task that can start does not wait for another to finish

```quint
pure def anyStartable(g: Goal): bool =
  g.phase == Running and g.numbers.exists(k => startable(g, k))

pure def leadsToEveryReadyTaskStarts(g: Goal, later: Goal): bool =
  anyStartable(g) implies not(anyStartable(later))

pure val fair_start = "weak"
```

### Tasks that need nothing work at the same time

```quint
pure def sometimesInParallel(g: Goal): bool =
  g.numbers.filter(k => taskAt(g, k).stage == Working).size() >= 2

pure val eval_witness_sometimesInParallel =
  (("planTask", Set(), Builds), ("planTask", Set(), Builds), ("planGoal", Builds), ("start", 0, "ctr_a", Platform), ("start", 1, "ctr_b", Platform))
```

## Story: Wire and tool bindings for goals and swarm

> As the control plane, I want swarm's cross-area wires and external tools
> declared beside its goal machine, so that containers, check runs and
> suspension stay in step with the tasks.

### Swarm declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val acceptBuildsOpenSwarm: W::Wire = {
  name: "buildsOpenSwarm", side: W::Accept, from: "builds",
  after: Set("planStep"), to: "swarm",
  does: "planTask", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val acceptBuildsRunSwarm: W::Wire = {
  name: "buildsRunSwarm", side: W::Accept, from: "builds",
  after: Set("go"), to: "swarm",
  does: "planGoal", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val acceptBuildsStopSwarm: W::Wire = {
  name: "buildsStopSwarm", side: W::Accept, from: "builds",
  after: Set("stop", "withdraw"), to: "swarm",
  does: "stopGoal", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val emitSwarmStepBuilds: W::Wire = {
  name: "swarmStepBuilds", side: W::Emit, from: "swarm",
  after: Set("start", "report", "handIn", "passChecks", "merge", "failChecks", "conflict", "loseTask", "recordChecks"), to: "builds",
  does: "move", as: "Swarm", onRefused: W::Drop, machine: reflected
}
pure val emitSwarmFinishBuilds: W::Wire = {
  name: "swarmFinishBuilds", side: W::Emit, from: "swarm",
  after: Set("recordChecks", "failChecks", "conflict", "loseTask", "setSuspended", "abandon"), to: "builds",
  does: "finish", as: "Swarm", onRefused: W::Drop, machine: reflected
}
pure val emitSwarmStartPool: W::Wire = {
  name: "swarmStartPool", side: W::Emit, from: "swarm",
  after: Set("start"), to: "containers__pool",
  does: "startTask", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitSwarmHandInChecks: W::Wire = {
  name: "swarmHandInChecks", side: W::Emit, from: "swarm",
  after: Set("handIn", "merge"), to: "checks",
  does: "arrive", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitSwarmDiscardChecks: W::Wire = {
  name: "swarmDiscardChecks", side: W::Emit, from: "swarm",
  after: Set("stopTask", "stopGoal", "setSuspended", "loseTask"), to: "checks",
  does: "stopWithItsWork", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitSwarmReleasePool: W::Wire = {
  name: "swarmReleasePool", side: W::Emit, from: "swarm",
  after: Set("merge", "stopTask", "failChecks", "conflict", "abandon"), to: "containers__pool", does: "letGo", as: "",
  onRefused: W::Drop, machine: reflected
}
pure val acceptContainersLoseSwarm: W::Wire = {
  name: "containersLoseSwarm", side: W::Accept, from: "containers__pool",
  after: Set("loseTask"), to: "swarm", does: "loseTask", as: "Platform", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentitySuspendSwarm: W::Wire = {
  name: "identitySuspendSwarm", side: W::Accept, from: "identity",
  after: Set("suspend", "reinstate"), to: "swarm",
  does: "setSuspended", as: "Platform", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksPassSwarm: W::Wire = {
  name: "checksPassSwarm", side: W::Accept, from: "checks",
  after: Set("runStage", "reuseStage"), to: "swarm",
  does: "passChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksFailSwarm: W::Wire = {
  name: "checksFailSwarm", side: W::Accept, from: "checks",
  after: Set("openFailure", "supersede", "stopWithItsWork"), to: "swarm",
  does: "failChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksFinalSwarm: W::Wire = {
  name: "checksFinalSwarm", side: W::Accept, from: "checks",
  after: Set("runStage", "reuseStage", "failStage", "supersede", "stopWithItsWork"), to: "swarm",
  does: "recordChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}

pure val toolReadGoal: T::Tool = {
  name: "readGoal", fullName: "swarm_readGoal", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Run), machine: reflected
}
pure val toolReport: T::Tool = {
  name: "report", fullName: "swarm_report", does: T::Sends("report"),
  as: Set("Run"), needs: "Nothing", surfaces: Set(T::Run), machine: reflected
}
pure val toolHandIn: T::Tool = {
  name: "handIn", fullName: "swarm_handIn", does: T::Sends("handIn"),
  as: Set("Run"), needs: "Nothing", surfaces: Set(T::Run), machine: reflected
}
pure val toolAbandon: T::Tool = {
  name: "abandon", fullName: "swarm_abandon", does: T::Sends("abandon"),
  as: Set("Run"), needs: "Nothing", surfaces: Set(T::Run), machine: reflected
}
```
