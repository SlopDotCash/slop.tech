# Goals and swarm

One goal, as the chat works it: the goal is split into tasks, and the tasks
are counted by where they stand, never listed. A task that is running holds
one thread, one branch and one container. Which account or key a task's
thread runs on is set by the person's order, as for any new thread
([Agents](../agents/index.md#story-keep-working-when-a-limit-hits)). Why:
[PRD, Goals and swarm](../product/prd.md#goals-and-swarm).

## Story: Give a goal and let it run

Splitting a goal uses the same Normal or High model, live price limits
and receipt-based workspace credits as [chat](../chat/index.md#story-talk-to-one-chat-per-project).
The scheduler saves the builder's instruction, one paid plan and its
selected tier with the goal. It also saves when the goal was submitted.
Before planning or starting a worker, including a retry or a later
assignment, it checks that the project is active and has not been deleted
since that submission. [Restoring the project](../projects/index.md#an-owner-or-an-admin-restores-a-deleted-project-within-30-days-and-it-comes-back-whole)
never restarts the old goal. The planner receives the instruction on
every attempt. Neither the goal identifier nor the project identifier alone authorizes paid work.
A saved plan missing the original instruction or the individual assignments
for a parallel goal cannot launch replacement workers. Stop that goal and
start a new one with the intended work.
Workers use that plan when dispatched, including after a rejected handoff.
For a goal with several tasks the planner supplies a shared summary and
one distinct instruction for each task. Tasks are numbered from one in
the planner's order. When some must wait, ask for a list of prerequisite
numbers per task. The first startable tasks must be independent. Every
later task names at least one earlier task, without repeating a number.
A forward reference, a cycle or a partial list invalidates the plan. Reject a missing, blank or duplicate
assignment before sending work. A malformed paid response still has a
receipt and needs an explicit retry. Workers receive the summary and only
their own assignment. A retry keeps the same assignment and appends any
new instruction from the builder. A single task can use the whole plan.
Scheduling a worker again leaves the existing plan and its debit unchanged.
If planning itself failed, the person can request another attempt using
the goal's selected model.
Planning and dispatch require a configured worker service and its
credential. Hosted services use HTTPS. Local test credentials work only
with their loopback services. A test worker cannot trigger live planning.

The scheduler reserves a separate branch, thread identifier and delivery
for each task it starts. A retry after a lost response uses the same
delivery key. Settling a plan queues only reservations still waiting for
that plan. A delayed refusal from a failed plan stays a refusal even if
another task gets a new plan first. Every worker gets the canonical repository name of the organization and
project. The worker service must confirm that repository and the requested
branch. Naming a repository does not grant write access.
A receipt already associated with a task cannot identify a new attempt.
Once a receipt is recorded, the scheduler ignores further deliveries for
that attempt. When several tasks share a state, a command that does not
identify a thread cannot choose between them.
A worker that has already accepted that key returns its
original receipt for the same branch and instructions and rejects a
different request using that key. A refused start releases only that
task's place. Trying it again keeps its branch and thread, even when
another task has started in the meantime. Sending work back after review
keeps the same task, branch and thread. Worker results must name that
thread, the current attempt and its accepted receipt. An old result
cannot advance a sibling or a replacement worker on the same thread.
Dropping one task never abandons a pending plan for the remaining tasks.
Only the planner settles its own request. Tasks waiting for a plan are
released together once the planner reports success or failure. They never
time out a planner that might still return a paid result.

Each task uses the ordinary thread branch. A worker handing in a change
identifies its project, branch and revision. Only a check for that exact
revision can advance its review. Progress reports use the goal's event
order and reach each affected thread, even when a stop affects several.
Only the confirmed merge of the reviewed revision into main counts as
merged. Final checks must identify that main commit.

In a task thread, show the current goal's phase and its available counts.
Show merged and dropped tasks separately. Count every task once, including
blocked and stopped tasks. If any count is missing, omit the total.
Finishing the last task does not confirm the goal's final checks.

> As a builder, I want to state a goal once and have the chat split it into
> tasks, run them, retry what fails and finish only when the result passes
> its checks, so that I come back to finished work or a short list of
> decisions.

### A goal counts its tasks as blocked, ready, running, retrying, ready for review, waiting on me, stopped, merged or dropped

A blocked task depends on one that is neither merged nor dropped yet. A goal
is a draft until it is planned, then runs until it is done or stopped. It
knows its project's parallel limit, how many places the rest of the project
holds, whether the project allows auto-merge, whether it is mirrored to
GitHub, whether it is paused and whether its organization is suspended, how
many of its tasks ready for review passed their checks, how many are marked
Checks failed and how many are marked Can't merge, and whether its result
passed the checks, and it counts the branches its tasks were given.

I, a member who may build in the project (an Owner, an Admin or a
Developer, [Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else)),
the chat, the platform's checks and VibeCloud act on it. A Billing member
only reads it; a Reviewer reaches only the share link
([Review](../review/index.md)). None of what I do here is theirs to do.

```quint
type Phase = Draft | Running | Stopped | Done
type Attempt = First | Second
type Actor = Person | Onlooker | Chat | Checks | VibeCloud
type Goal = {
  phase: Phase, limit: int, elsewhere: int, autoMerge: bool, mirrored: bool, paused: bool,
  suspended: bool, blocked: int, ready: int, running: int, retrying: int, review: int,
  reviewPassed: int, reviewFailed: int, cantMerge: int, waiting: int, stopped: int, merged: int, dropped: int,
  branches: int, checked: bool
}

pure val initial: Goal = {
  phase: Draft, limit: defaultLimit, elsewhere: 0, autoMerge: false, mirrored: false,
  paused: false, suspended: false, blocked: 0, ready: 0, running: 0, retrying: 0, review: 0,
  reviewPassed: 0, reviewFailed: 0, cantMerge: 0, waiting: 0, stopped: 0, merged: 0, dropped: 0, branches: 0,
  checked: false
}

pure def active(g: Goal): int = g.running + g.retrying
pure def ahead(g: Goal): int = g.ready + active(g) + g.review + g.waiting
pure def unfinished(g: Goal): int = g.blocked + ahead(g)
pure def total(g: Goal): int = unfinished(g) + g.stopped + g.merged + g.dropped
```

### Planning splits a goal that had no tasks into tasks, at least one of which can start at once

Planning gives the goal its project's parallel limit, from 1 to 16, and a
later change to the limit reaches it too
([below](#a-member-who-may-build-changes-the-parallel-limit-at-any-time-and-it-applies-to-the-tasks-that-start-from-then-on)).
Until then it has no task and no branch, and holds no place. Nothing is
planned while the project is paused or its organization is suspended; the
composer's Plan, which starts nothing, still answers
([Chat](../chat/index.md#in-plan-the-project-chat-starts-no-thread)).

```quint
pure val tasksValues = Set(0, 1, 2, 3, 12)
pure val startableValues = Set(0, 1, 2, 12)
pure val limitValues = Set(0, 1, 2, 8, 16, 17)

pure def canPlanGoal(g: Goal, tasks: int, startable: int, limit: int): bool =
  g.phase == Draft and not(g.paused) and not(g.suspended) and 0 < startable and
    startable <= tasks and 1 <= limit and limit <= maxLimit
pure def planGoal(g: Goal, tasks: int, startable: int, limit: int): Goal =
  { ...g, phase: Running, limit: limit, blocked: tasks - startable, ready: startable }

pure def canSettlePlan(g: Goal, by: Actor): bool = by == Chat and g.phase == Running
pure def settlePlan(g: Goal, by: Actor): Goal = g

pure def alwaysUnplannedIsEmpty(g: Goal): bool =
  g.phase == Draft implies (total(g) == 0 and g.branches == 0 and g.elsewhere == 0)
```

### A failed task is retried once, then waits on me until I send it back for another try

A task fails when its agent ends without handing it in. The retry keeps the
task's place among those running. After its second failure it waits on me,
shown as Stopped twice · Try again. Sending it back needs a free place under
the parallel limit, a project that is not paused and a goal that still runs;
once the goal is stopped I try it again as any thread
([below](#i-stop-a-goal-and-its-running-tasks-stop-and-keep-their-branches)).

```quint
pure def attempting(attempt: Attempt, g: Goal): int =
  if (attempt == First) g.running else g.retrying

pure def canFailTask(g: Goal, attempt: Attempt): bool =
  g.phase == Running and attempting(attempt, g) > 0
pure def failTask(g: Goal, attempt: Attempt): Goal =
  if (attempt == First) { ...g, running: g.running - 1, retrying: g.retrying + 1 }
  else { ...g, retrying: g.retrying - 1, waiting: g.waiting + 1 }

pure def canRetryTask(g: Goal, by: Actor): bool =
  g.phase == Running and g.waiting > 0 and by == Person and room(g) > 0 and not(g.paused)
pure def retryTask(g: Goal, by: Actor): Goal =
  { ...g, waiting: g.waiting - 1, retrying: g.retrying + 1 }

pure val eval_witness_canRetryTask =
  (("planGoal", 1, 1, 8, Chat), ("dispatch", Chat), ("failTask", First, Chat),
   ("failTask", Second, Chat), ("retryTask", Person))
```

### A task whose work is finished is handed in for review and gives up its place

```quint
pure def canHandIn(g: Goal, attempt: Attempt): bool =
  g.phase == Running and attempting(attempt, g) > 0
pure def handIn(g: Goal, attempt: Attempt): Goal =
  if (attempt == First) { ...g, running: g.running - 1, review: g.review + 1 }
  else { ...g, retrying: g.retrying - 1, review: g.review + 1 }
```

### Failing checks send a task ready for review back to running when a place is free, and are not a failure

Only the platform's checks say that a task ready for review failed them,
only of one they have not yet judged, and never while the project is paused
or its organization is suspended. Nobody has to act: the task takes a place
under the parallel limit again, as a running task on its first attempt, so a
failure after it is still retried once. While no place is free it stays
ready for review, marked Checks failed, and the checks say nothing more of
it until a place is free; then they send it back, unless a suspension has
stopped the goal
([below](#suspending-the-organization-stops-its-running-goal-and-reinstating-it-restarts-nothing)).
When capacity returns, ask Checks for the existing failure on the same
branch and revision before assigning new tasks. Reopen that branch only
if the failed result is still current and the slot is still free. After
a pause, request any results missed while the goal could not receive them.
Until then I may still merge or drop it, but the chat does not merge it. A task marked Can't merge is set aside from its
checks until it is rebased, since the rebase discards what they said
([below](#a-task-whose-merge-conflicts-with-main-stays-ready-for-review-marked-cant-merge-until-i-have-it-rebased)).

```quint
pure def unjudged(g: Goal): int = g.review - g.reviewPassed - g.reviewFailed - g.cantMerge

pure def canFailChecks(g: Goal, by: Actor): bool =
  g.phase == Running and unjudged(g) > 0 and by == Checks and not(g.paused) and not(g.suspended)
pure def failChecks(g: Goal, by: Actor): Goal =
  if (room(g) > 0) { ...g, review: g.review - 1, running: g.running + 1 }
  else { ...g, reviewFailed: g.reviewFailed + 1 }

pure def canReopen(g: Goal, by: Actor): bool =
  g.phase == Running and g.reviewFailed > 0 and room(g) > 0 and by == Checks and not(g.paused) and
    not(g.suspended)
pure def reopen(g: Goal, by: Actor): Goal =
  { ...g, review: g.review - 1, reviewFailed: g.reviewFailed - 1, running: g.running + 1 }

pure def alwaysChecksFailedAreReadyForReview(g: Goal): bool =
  0 <= g.reviewFailed and g.reviewPassed + g.reviewFailed <= g.review

pure def sometimesChecksFailedWaitingForAPlace(g: Goal): bool =
  g.phase == Running and g.reviewFailed > 0 and room(g) == 0

pure val eval_witness_sometimesChecksFailedWaitingForAPlace =
  (("planGoal", 2, 2, 1, Chat), ("dispatch", Chat), ("handIn", First, Chat), ("dispatch", Chat),
   ("failChecks", Checks))
pure val eval_witness_canReopen =
  (("planGoal", 2, 2, 1, Chat), ("dispatch", Chat), ("handIn", First, Chat), ("dispatch", Chat),
   ("failChecks", Checks), ("handIn", First, Chat), ("reopen", Checks))
```

### I merge a task that is ready for review; the chat only with auto-merge on, the task's checks passed and no mirror to GitHub

A task is a thread of the project, and its merge follows the thread's rules
in [Chat](../chat/index.md#the-person-merges-a-thread-that-is-ready-for-review-the-project-chat-only-with-auto-merge-on-and-checks-passed).
Only I turn auto-merge on or off, in the project's settings, where it is
called Merge when checks pass, and not while the organization is suspended. Only the platform's checks say that a task
ready for review passed them, only of one they have not yet judged, never
while the project is paused, and no more tasks passed than are
ready for review. I merge a task whether its checks passed, failed or have
not reported, also while the project is paused, since merging
spends nothing, but not while the organization is suspended; the chat merges only one that passed, and waits while the
project is paused. While the project is mirrored to GitHub I merge on the
task's pull request there and the chat merges nothing. Nobody merges a task
marked Can't merge. I can still merge after stopping the goal; the chat
cannot.

```quint
pure def canSetAutoMerge(g: Goal, by: Actor): bool = by == Person and not(g.suspended)
pure def setAutoMerge(g: Goal, allowed: bool, by: Actor): Goal = { ...g, autoMerge: allowed }

pure def canPassTask(g: Goal, by: Actor): bool =
  g.phase == Running and unjudged(g) > 0 and by == Checks and not(g.paused)
pure def passTask(g: Goal, by: Actor): Goal = { ...g, reviewPassed: g.reviewPassed + 1 }

pure def mayPersonMerge(g: Goal, which: Mine): bool =
  (g.phase == Running or g.phase == Stopped) and not(g.suspended) and
  readyForReview(which) and which != Conflicted and mineOf(which, g) > 0

pure def mayChatMerge(g: Goal, which: Mine): bool =
  g.phase == Running and not(g.suspended) and g.autoMerge and which == Passed and
  not(g.paused) and not(g.mirrored) and mineOf(which, g) > 0

pure def canMergeTask(g: Goal, unblocks: int, which: Mine, by: Actor): bool =
  by == Person and mayPersonMerge(g, which) and releases(unblocks, g)
pure def mergeTask(g: Goal, unblocks: int, which: Mine, by: Actor): Goal =
  val taken = takeOne(which, g)
  { ...taken, merged: g.merged + 1, blocked: g.blocked - unblocks, ready: g.ready + unblocks }

pure def canAutoMergeTask(g: Goal, unblocks: int, which: Mine, by: Actor): bool =
  by == Chat and mayChatMerge(g, which) and releases(unblocks, g)
pure def autoMergeTask(g: Goal, unblocks: int, which: Mine, by: Actor): Goal =
  mergeTask(g, unblocks, which, by)

pure def alwaysPassedAreReadyForReview(g: Goal): bool =
  0 <= g.reviewPassed and g.reviewPassed <= g.review
```

### Only I turn the project's mirror to GitHub on or off

On screen it is Sync to GitHub in the project's settings, as for every
thread of the project
([Chat](../chat/index.md#only-the-person-turns-the-projects-mirror-to-github-on-or-off)).
Nobody changes it while the organization is suspended.

```quint
pure def canSetMirrored(g: Goal, on: bool, by: Actor): bool =
  by == Person and on != g.mirrored and not(g.suspended)
pure def setMirrored(g: Goal, on: bool, by: Actor): Goal = { ...g, mirrored: on }
```

### In a project mirrored to GitHub I merge a task on its pull request there, and the chat merges nothing

The pull request on GitHub is where a mirrored project is reviewed
([Chat](../chat/index.md#in-a-project-mirrored-to-github-the-person-merges-on-the-threads-pull-request-there-and-auto-merge-and-merge-all-ready-are-off-while-the-mirror-is-on)).
Turning the mirror off brings auto-merge back as the project had it.

```quint
pure def sometimesMergedOnThePullRequest(g: Goal): bool =
  g.mirrored and g.autoMerge and g.merged > 0

pure val eval_witness_sometimesMergedOnThePullRequest =
  (("setAutoMerge", true, Person), ("setMirrored", true, Person), ("planGoal", 1, 1, 8, Chat),
   ("dispatch", Chat), ("handIn", First, Chat), ("passTask", Checks),
   ("mergeTask", 0, Passed, Person))
```

### A task whose merge conflicts with main stays ready for review, marked Can't merge, until I have it rebased

A merge does not go through when main changed the same lines since the
task's branch started, as for any thread
([Chat](../chat/index.md#a-thread-whose-merge-conflicts-with-main-stays-ready-for-review-marked-cant-merge-until-its-agent-rebases-it-on-request)).
The task is not merged and stays ready for review, marked Can't merge, and
neither I nor the chat can merge it while it is marked; I may still drop it.
An automatic merge can conflict after checks pass. A task in conflict
still counts toward review, and can no longer merge as a passed task.
When I ask, its agent rebases it on main: the task takes a place under the
parallel limit again, as a running task on its first attempt, the mark is
cleared, and it is handed in and checked again like any other. The rebase
puts an agent to work, so it needs a free place, a project that is not
paused and a goal that still runs; once the goal is stopped I have it rebased
as any thread
([below](#i-stop-a-goal-and-its-running-tasks-stop-and-keep-their-branches)).
Only the rebase clears the mark.

```quint
pure def canConflictWithMain(g: Goal, which: Mine, by: Actor): bool = by == Person and mayPersonMerge(g, which)
pure def conflictWithMain(g: Goal, which: Mine, by: Actor): Goal =
  { ...takeOne(which, g), review: g.review, cantMerge: g.cantMerge + 1 }
pure def canAutoConflictWithMain(g: Goal, which: Mine, by: Actor): bool = by == Chat and mayChatMerge(g, which)
pure def autoConflictWithMain(g: Goal, which: Mine, by: Actor): Goal = conflictWithMain(g, which, by)

pure def canRebase(g: Goal, by: Actor): bool =
  g.phase == Running and g.cantMerge > 0 and by == Person and room(g) > 0 and not(g.paused)
pure def rebase(g: Goal, by: Actor): Goal =
  { ...g, review: g.review - 1, cantMerge: g.cantMerge - 1, running: g.running + 1 }

pure def alwaysCantMergeAreReadyForReview(g: Goal): bool =
  0 <= g.cantMerge and g.reviewPassed + g.reviewFailed + g.cantMerge <= g.review

pure def sometimesCantMerge(g: Goal): bool = g.phase == Running and g.cantMerge > 0

pure val eval_witness_sometimesCantMerge =
  (("planGoal", 1, 1, 8, Chat), ("dispatch", Chat), ("handIn", First, Chat),
   ("conflictWithMain", Unchecked, Person))

pure def sometimesCheckedTaskConflicts(g: Goal): bool =
  sometimesCantMerge(g) and g.autoMerge and g.review == 1 and g.reviewPassed == 0 and g.merged == 0

pure val eval_witness_sometimesCheckedTaskConflicts =
  (("planGoal", 1, 1, 8, Chat), ("setAutoMerge", true, Person), ("dispatch", Chat),
   ("handIn", First, Chat), ("passTask", Checks), ("autoConflictWithMain", Passed, Chat))

pure val eval_witness_canRebase =
  (("planGoal", 1, 1, 8, Chat), ("dispatch", Chat), ("handIn", First, Chat),
   ("conflictWithMain", Unchecked, Person), ("rebase", Person))
```

### Merging a task, or my dropping one that has started and is not stopped, releases the tasks that depended on it

Dropping a task is my decision that the goal goes on without it, as Close
without merging is for any thread
([Chat](../chat/index.md#the-person-can-close-a-thread-without-merging-it-and-everything-under-it-stops)),
so the tasks that depended on it stop waiting for it. I drop a task that is
running, retrying, waits on me or is ready for review, also while the
project is paused but not while the organization is suspended. A running or
retrying task stops at once, everything under it stops, its place is free
for a ready task and its branch is kept; a pending retry goes with it. A
task that asks me a question or waits for an approval is running here,
since it keeps its place. When the task was the last one ahead of those
blocked, it releases at least one of them: dependencies never form a
circle. For a plan with prerequisite numbers, the scheduler records the
remaining dependencies and releases each waiting task only when its
last prerequisite is merged or dropped. A worker or a drop command
cannot override these links with a count. Ready tasks join the queue in
the order they become ready, with the planner's order breaking ties.
Retrying a task leaves its dependents blocked. An added task has no
place in the planner's numbering and cannot release a planner dependency.

Older plans without numbered prerequisites use the count reported at
hand-in or on drop. Other tasks may have finished in the meantime.
Release at most the number still blocked and at least one if this was
the last remaining dependency. A stopped goal never dispatches work.

A task that is running is Working and one retrying is Retrying; one that
waits on me is Stuck; one ready for review is Conflicted when it is marked
Can't merge, else Unchecked, Passed or ChecksFailed, as its checks said.

```quint
type Mine = Working | Retrying | Stuck | Unchecked | Passed | ChecksFailed | Conflicted
pure def readyForReview(which: Mine): bool =
  which == Unchecked or which == Passed or which == ChecksFailed or which == Conflicted
pure def validPrerequisites(task: int, startable: int, needs: List[int]): bool =
  (task <= startable iff needs.length() == 0) and
    not(needs.some(id => id <= 0 or id >= task or needs.select(n => n == id).length() > 1))

pure def remainingPrerequisites(needs: List[int], completedId: int): List[int] =
  needs.select(id => id != completedId)

pure def releases(unblocks: int, g: Goal): bool =
  0 <= unblocks and unblocks <= g.blocked and
  ((g.blocked > 0 and ahead(g) == 1) implies unblocks > 0)
pure def currentRelease(hint: int, g: Goal): int =
  if (hint > g.blocked) g.blocked
  else if (releases(hint, g)) hint
  else if (releases(0, g)) 0 else 1
pure def lawCurrentReleaseMatchesRemainingDependencies(hint: int, g: Goal): bool =
  g.blocked >= 0 implies releases(currentRelease(hint, g), g)
pure def mineOf(which: Mine, g: Goal): int =
  if (which == Working) g.running
  else if (which == Retrying) g.retrying
  else if (which == Stuck) g.waiting
  else if (which == Passed) g.reviewPassed
  else if (which == ChecksFailed) g.reviewFailed
  else if (which == Conflicted) g.cantMerge
  else unjudged(g)
pure def takeOne(which: Mine, g: Goal): Goal =
  if (which == Working) { ...g, running: g.running - 1 }
  else if (which == Retrying) { ...g, retrying: g.retrying - 1 }
  else if (which == Stuck) { ...g, waiting: g.waiting - 1 }
  else if (which == Passed) { ...g, review: g.review - 1, reviewPassed: g.reviewPassed - 1 }
  else if (which == ChecksFailed) { ...g, review: g.review - 1, reviewFailed: g.reviewFailed - 1 }
  else if (which == Conflicted) { ...g, review: g.review - 1, cantMerge: g.cantMerge - 1 }
  else { ...g, review: g.review - 1 }

pure def canDropTask(g: Goal, which: Mine, unblocks: int, by: Actor): bool =
  (g.phase == Running or g.phase == Stopped) and not(g.suspended) and mineOf(which, g) > 0 and
    by == Person and releases(unblocks, g)
pure def dropTask(g: Goal, which: Mine, unblocks: int, by: Actor): Goal =
  val taken = takeOne(which, g)
  { ...taken, dropped: g.dropped + 1, blocked: g.blocked - unblocks, ready: g.ready + unblocks }
```

### A place freed by dropping a running task goes to a ready one

```quint
pure def sometimesDroppedWhileRunning(g: Goal): bool =
  g.phase == Running and g.dropped > 0 and active(g) == g.limit and g.waiting == 0 and
    g.review == 0 and g.merged == 0

pure val eval_witness_sometimesDroppedWhileRunning =
  (("planGoal", 2, 2, 1, Chat), ("dispatch", Chat), ("dropTask", Working, 0, Person),
   ("dispatch", Chat))
```

### I can steer a task that is ready for review back to running when a place is free

A task is a thread, and I steer it as any thread
([Chat](../chat/index.md#the-person-can-steer-a-thread-that-is-working-or-ready-for-review-and-it-goes-back-to-work)).
Steering a task that is ready for review, whatever its checks said, puts an
agent on it again: it takes a place under the parallel limit, as a running
task on its first attempt, and what its checks said no longer counts. It
needs a free place, a project that is not paused and a goal that still runs.
A task marked Can't merge keeps the mark until its agent rebases it, as any
thread does, so while the goal runs I steer it only by asking for that rebase
([above](#a-task-whose-merge-conflicts-with-main-stays-ready-for-review-marked-cant-merge-until-i-have-it-rebased)),
with what I tell its agent. Steering a task that is already running changes
none of the counts, and a task that waits on me is steered by sending it back
for another try. Once the goal is stopped I steer its tasks as any thread
([below](#i-stop-a-goal-and-its-running-tasks-stop-and-keep-their-branches)).

```quint
pure def canSteerTask(g: Goal, which: Mine, by: Actor): bool =
  g.phase == Running and by == Person and readyForReview(which) and which != Conflicted and
    mineOf(which, g) > 0 and room(g) > 0 and not(g.paused)
pure def steerTask(g: Goal, which: Mine, by: Actor): Goal =
  { ...takeOne(which, g), running: g.running + 1 }

pure val eval_witness_canSteerTask =
  (("planGoal", 1, 1, 8, Chat), ("dispatch", Chat), ("handIn", First, Chat),
   ("passTask", Checks), ("steerTask", Passed, Person))
```

### A goal is done only when no task is left and the checks pass on the result

Once every task is merged or dropped, the project chat finishes the goal
automatically when checks pass on its last merge to main. Repeated results
close the goal only once. A goal that cannot accept the result leaves
other goals waiting on the same commit free to accept it.

```quint
pure def canFinishGoal(g: Goal): bool =
  g.phase == Running and unfinished(g) == 0 and g.checked
pure def finishGoal(g: Goal): Goal = { ...g, phase: Done }

pure def alwaysDoneIsCheckedAndEmpty(g: Goal): bool =
  g.phase == Done implies (g.checked and unfinished(g) == 0)
```

### The checks run on the result once no task is left, and adding a task discards what they said

The checks on the result are those of main after the goal's last merge:
every merge to main is checked as a push to a branch is, and a newer merge
cancels a run on main that is still running
([Checks](../checks/index.md)). When they fail, the failed run opens in the
project chat and on the merged task's thread at the stage that failed, and
the goal runs on: the chat adds a task to fix what they found, and the
checks run again on the new result once it is merged. Only the chat adds a
task, at any time while the goal runs and the project is not paused, and
the task is ready at once. Only the platform's checks say what they found,
and they report nothing while the project is paused.

A new task follows the tasks that already have branches and those ready
to start. It goes before the tasks still blocked. The chat supplies its own
instruction. Omitting the instruction requests a repair of failed checks on
main. A blank instruction is refused. Adding a task preserves every other
assignment and never orders another plan. If planning is still under way
or needs a retry, the planner still splits only the original tasks.

```quint
pure def addedTaskNumber(g: Goal): int = g.branches + g.ready + 1
pure def plannedTasks(g: Goal, additions: int): int = total(g) - additions
pure def assignmentIndex(number: int, additions: List[int]): int =
  number - 1 - additions.select(n => n < number).length()

pure def canRecordChecks(g: Goal, by: Actor): bool =
  g.phase == Running and unfinished(g) == 0 and by == Checks and not(g.paused)
pure def recordChecks(g: Goal, passed: bool, by: Actor): Goal = { ...g, checked: passed }

pure def canAddTask(g: Goal, by: Actor): bool = g.phase == Running and by == Chat and not(g.paused)
pure def addTask(g: Goal, by: Actor): Goal = { ...g, ready: g.ready + 1, checked: false }

pure def alwaysChecksAreOfTheFinalResult(g: Goal): bool =
  g.checked implies (g.phase != Draft and unfinished(g) == 0)
```

### While a goal runs, a blocked task has another ahead of it that is ready, running, ready for review or waiting on me

```quint
pure def alwaysNeverStuck(g: Goal): bool =
  (g.phase == Running and g.blocked > 0) implies ahead(g) > 0
```

### No task is lost: a merged or dropped task stays so, and no count is negative

```quint
pure def stepTasksAreKept(before: Goal, after: Goal): bool =
  total(after) >= total(before) and after.merged >= before.merged and after.dropped >= before.dropped

pure def alwaysCountsAreNotNegative(g: Goal): bool =
  g.blocked >= 0 and g.ready >= 0 and g.running >= 0 and g.retrying >= 0 and
  g.review >= 0 and g.cantMerge >= 0 and g.waiting >= 0 and g.stopped >= 0 and
  g.merged >= 0 and g.dropped >= 0 and g.branches >= 0 and g.elsewhere >= 0
```

### A goal can finish with one task merged and another dropped

```quint
pure def sometimesDoneWithADrop(g: Goal): bool =
  g.phase == Done and g.merged > 0 and g.dropped > 0

pure val eval_witness_sometimesDoneWithADrop =
  (("planGoal", 2, 2, 8, Chat), ("dispatch", Chat), ("failTask", First, Chat),
   ("failTask", Second, Chat), ("dropTask", Stuck, 0, Person), ("handIn", First, Chat),
   ("mergeTask", 0, Unchecked, Person), ("recordChecks", true, Checks), ("finishGoal", Chat))
```

### A goal whose tasks depend on one another can finish, the chat merging what auto-merge allows

```quint
pure def sometimesChainFinished(g: Goal): bool =
  g.phase == Done and g.merged == 3 and g.dropped == 0 and g.branches == 3 and g.autoMerge

pure val eval_witness_sometimesChainFinished =
  (("planGoal", 3, 1, 8, Chat), ("setAutoMerge", true, Person),
   ("dispatch", Chat), ("handIn", First, Chat), ("passTask", Checks), ("autoMergeTask", 1, Passed, Chat),
   ("dispatch", Chat), ("handIn", First, Chat), ("passTask", Checks), ("autoMergeTask", 1, Passed, Chat),
   ("dispatch", Chat), ("handIn", First, Chat), ("mergeTask", 0, Unchecked, Person),
   ("recordChecks", true, Checks), ("finishGoal", Chat))
```

## Story: Work in parallel, always

> As a builder, I want every task that can start to start at once, each on
> its own branch and in its own container, so that a goal takes as long as
> its longest chain of tasks and not the sum of them.

### A project starts a task only while it runs fewer than its parallel limit, 8 unless the project sets another

The limit is the project's, not the goal's: the tasks the rest of the
project runs, under its other goals and threads, hold places too. A task
that is ready for review holds none. A task starts, is retried by hand, is
sent back by its checks, is steered or is rebased only while a place is
free, so the project never runs more than its limit, except for the tasks
that already ran when it was lowered.

```quint
pure val defaultLimit = 8
pure val maxLimit = 16
pure def room(g: Goal): int = g.limit - active(g) - g.elsewhere

pure def stepStartsOnlyWithinTheLimit(before: Goal, after: Goal): bool =
  active(after) > active(before) implies active(after) + after.elsewhere <= after.limit
```

### A member who may build changes the parallel limit at any time, and it applies to the tasks that start from then on

The limit is 1 to 16, 8 by default; on screen it is Threads at once, in the
project's settings, which only a member who may build changes, also while a
goal runs, and nobody changes while the organization is suspended. VibeCloud
tells each running goal the new limit. A lowered limit stops no task that
already runs: those over it go on until they are handed in, fail, stop or
are dropped, and no task starts until a place is free under the new limit.
A raised limit lets ready tasks start at once.

```quint
pure def canSetLimit(g: Goal, limit: int, by: Actor): bool =
  g.phase == Running and by == VibeCloud and 1 <= limit and limit <= maxLimit and limit != g.limit
pure def setLimit(g: Goal, limit: int, by: Actor): Goal = { ...g, limit: limit }

pure def alwaysLimitIsOneToSixteen(g: Goal): bool = 1 <= g.limit and g.limit <= maxLimit
```

### Tasks that already run go on when the limit is lowered below them

```quint
pure def sometimesOverALoweredLimit(g: Goal): bool = g.phase == Running and room(g) < 0

pure val eval_witness_sometimesOverALoweredLimit =
  (("planGoal", 2, 2, 8, Chat), ("dispatch", Chat), ("setLimit", 1, VibeCloud))
```

### VibeCloud tells a running goal how many places the rest of its project holds, which grows only into places that are free

```quint
pure def canProjectRuns(g: Goal, elsewhere: int, by: Actor): bool =
  g.phase == Running and by == VibeCloud and 0 <= elsewhere and
    (elsewhere <= g.elsewhere or active(g) + elsewhere <= g.limit)
pure def projectRuns(g: Goal, elsewhere: int, by: Actor): Goal = { ...g, elsewhere: elsewhere }
```

### Every ready task starts at once, up to the places that are free

Each task that starts is given a branch. While the project is paused nothing
starts.

When the first plan for a goal settles, the scheduler keeps the tasks
already reserved and fills the remaining free places automatically. Each
new reservation uses the builder and model from the original request.
If planning fails, those tasks wait for a retry without calling a worker.
Retrying the plan for one task preserves the other tasks' reservations
and never starts a sibling under the person who asked for the retry.

When a place opens, a dependency clears or work resumes, the scheduler
checks the goal and the free places again. It starts only ready tasks
from the saved plan, using the original builder and their membership
tenure for admission. A plan without a recorded builder cannot start
more workers. A refused task stays waiting. Filling its place with
another task neither retries it nor pays for another plan.

If the first plan fails during a pause before any task gets a branch,
resuming reserves places for the ready tasks up to the limit and leaves
them waiting for an explicit retry. Resuming alone never orders another
plan. If the plan succeeded during the pause, use that result when
work resumes.

```quint
pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def canDispatch(g: Goal): bool = g.phase == Running and g.ready > 0 and room(g) > 0 and not(g.paused)
pure def dispatchAfterPlan(g: Goal, initialPlan: bool): bool = initialPlan and canDispatch(g)
pure def dispatch(g: Goal): Goal =
  val starting = atMost(g.ready, room(g))
  { ...g, ready: g.ready - starting, running: g.running + starting, branches: g.branches + starting }
```

### The project chat reports a worker handoff for an active task

Dispatch reserves the place. The first accepted worker receipt opens the
task's thread, without using a second place or launching another worker.
If no worker accepted the reserved task, I see the thread waiting for a
retry. A later acceptance updates the same thread.
The scheduler records the receipt for the current attempt only. A late
reply after the task or goal stopped cannot open a thread.

```quint
pure def canConfirmHandoff(g: Goal, by: Actor): bool =
  g.phase == Running and active(g) > 0 and by == Chat
pure def confirmHandoff(g: Goal, by: Actor): Goal = g
```

### A queued start that loses generation access waits for the person

The worker checks the trial or subscription again when it starts. If
access has expired, the affected tasks keep their branches and release
their running slots. The person can retry after restoring access.

```quint
pure def canDeferDispatch(g: Goal, tasks: int, by: Actor): bool =
  g.phase == Running and by == Chat and tasks > 0 and tasks <= g.running
pure def deferDispatch(g: Goal, tasks: int, by: Actor): Goal =
  { ...g, running: g.running - tasks, waiting: g.waiting + tasks }
```

### A ready task does not wait while there is room for it

```quint
pure def leadsToStartedWhileRoom(g: Goal, later: Goal): bool =
  canDispatch(g) implies not(canDispatch(later))

pure val fair_dispatch = "weak"
```

### Every task that has started has a branch of its own

```quint
pure def alwaysOneBranchPerStartedTask(g: Goal): bool =
  g.branches == active(g) + g.review + g.waiting + g.stopped + g.merged + g.dropped
```

### VibeCloud pauses and resumes a project, and what runs goes on

The platform pauses the project when its spend reaches its cap, when the
wallet is empty or after a declined plan charge
([Billing](../billing/index.md#builds-and-previews-are-paused-exactly-when-the-months-spend-has-reached-the-cap-the-wallet-is-empty-or-the-plan-charge-was-declined),
[a project's own cap](../billing/index.md#a-projects-builds-and-previews-are-paused-exactly-when-its-own-spend-has-reached-its-own-cap-or-everyones-are)),
and resumes it when the cap is raised, the wallet is funded, the plan is
paid or a new month clears its spend
([Billing](../billing/index.md#a-cap-change-a-payment-a-released-hold-organization-creation-or-a-new-month-can-resume-builds)).
While it is paused no goal is planned or added to, no task starts, is sent
back, is steered or is rebased, the checks report nothing and the chat
merges nothing; the composer's Plan still plans, since it starts nothing. A
task that already runs may still be handed in or fail, and I may still
merge, drop or stop.
When work resumes, a running goal with every task merged or dropped
and no passing result asks Checks for the result of its last merge.
Only the exact commit still current on main can finish the goal.

```quint
pure def canPauseProject(g: Goal, paused: bool, by: Actor): bool = by == VibeCloud and paused != g.paused
pure def pauseProject(g: Goal, paused: bool, by: Actor): Goal = { ...g, paused: paused }
```

### I can merge a task while the project is paused at its cap

```quint
pure def sometimesMergedWhilePaused(g: Goal): bool = g.paused and g.merged > 0

pure val eval_witness_sometimesMergedWhilePaused =
  (("planGoal", 2, 2, 8, Chat), ("dispatch", Chat), ("handIn", First, Chat),
   ("pauseProject", true, VibeCloud), ("mergeTask", 0, Unchecked, Person))
```

### I stop a goal, and its running tasks stop and keep their branches

Only I press Stop the goal; a suspension of the organization stops it too
([below](#suspending-the-organization-stops-its-running-goal-and-reinstating-it-restarts-nothing)).
Its running and retrying tasks stop as Close without merging stops a thread
([Chat](../chat/index.md#the-person-can-close-a-thread-without-merging-it-and-everything-under-it-stops)),
and keep their branches; a task that asks me a question or waits for an
approval is running here, so it stops too. A stopped goal starts, retries or
sends back nothing again, and only a stopped goal has stopped
tasks. Slop stops scheduling and ignores late results for stopped or
dropped tasks. Until a provider confirms cancellation, tell me before
I stop a goal or drop an active task that an external worker may still
be running. Its other tasks, ready for review or waiting on me, stay where they
stood and are ordinary threads of the project from then on: I steer,
try again, rebase, merge or close each as any thread
([Chat](../chat/index.md#a-project-has-one-goal-open-at-most)). The rules
here on steering, trying again and rebasing a task hold only while its goal
runs; of what I do to those threads, only merging or dropping one still
counts in the goal.
The thread can acquire a new revision and resolve a conflict after
release. Chat reports the completed merge on main for that thread. The
goal records it once, even if the old revision was still waiting on me
or needed a rebase when I stopped the goal.

```quint
pure def canRecordReleasedMerge(g: Goal, which: Mine, unblocks: int, by: Actor): bool =
  by == Chat and g.phase == Stopped and not(g.suspended) and
    (readyForReview(which) or which == Stuck) and mineOf(which, g) > 0 and releases(unblocks, g)
pure def recordReleasedMerge(g: Goal, which: Mine, unblocks: int, by: Actor): Goal =
  mergeTask(g, unblocks, which, by)

pure def canStopGoal(g: Goal, by: Actor): bool = g.phase == Running and by == Person
pure def stopGoal(g: Goal, by: Actor): Goal =
  { ...g, phase: Stopped, stopped: g.stopped + active(g), running: 0, retrying: 0 }

pure def alwaysStoppedRunsNothing(g: Goal): bool =
  if (g.phase == Stopped) active(g) == 0 else g.stopped == 0
```

### Suspending the organization stops its running goal, and reinstating it restarts nothing

When staff suspend the organization
([Identity](../identity/index.md#suspending-an-organization-stops-its-sessions-containers-and-cloud-boxes-and-nothing-new-starts-until-it-is-reinstated)),
VibeCloud stops its running goal as Stop the goal does, shown as Stopped:
suspended: its running and retrying tasks stop and keep their branches, and
pending retries and queued starts are dropped. A task marked Checks failed
stays ready for review and is not sent back, a ready task does not start,
and a task that waits on me is not sent back. While the organization is
suspended no goal is planned, and I merge, drop, stop or change nothing here.
Reinstating it restarts nothing: the goal stays stopped, I may merge or drop
what is ready for review, and a member who may build starts the rest again
as a new goal.

```quint
pure def canSetSuspended(g: Goal, on: bool, by: Actor): bool = by == VibeCloud and on != g.suspended
pure def setSuspended(g: Goal, on: bool, by: Actor): Goal =
  if (on and g.phase == Running)
    { ...g, suspended: true, phase: Stopped, stopped: g.stopped + active(g), running: 0, retrying: 0 }
  else { ...g, suspended: on }

pure def alwaysSuspendedRunsNothing(g: Goal): bool =
  g.suspended implies (g.phase != Running and active(g) == 0)

pure def stepReinstatingRestartsNothing(before: Goal, after: Goal): bool =
  (before.suspended and not(after.suspended)) implies
    (after.phase == before.phase and active(after) == 0 and after.ready == before.ready and
      after.reviewFailed == before.reviewFailed)
```

### A task marked Checks failed stays ready for review after a suspension is lifted

```quint
pure def sometimesChecksFailedKeptAfterReinstating(g: Goal): bool =
  not(g.suspended) and g.phase == Stopped and g.reviewFailed > 0 and g.stopped > 0

pure val eval_witness_sometimesChecksFailedKeptAfterReinstating =
  (("planGoal", 2, 2, 1, Chat), ("dispatch", Chat), ("handIn", First, Chat), ("dispatch", Chat),
   ("failChecks", Checks), ("setSuspended", true, VibeCloud), ("setSuspended", false, VibeCloud))
```

### No branch is deleted, whether the goal runs, is stopped or finishes

```quint
pure def stepBranchesAreKept(before: Goal, after: Goal): bool = after.branches >= before.branches
```

### Tasks can wait for a place when eight are already running

```quint
pure def sometimesAtTheLimit(g: Goal): bool =
  g.limit == defaultLimit and active(g) == g.limit and g.ready > 0

pure val eval_witness_sometimesAtTheLimit = (("planGoal", 12, 12, 8, Chat), ("dispatch", Chat))
```

### Under a lower limit, tasks can wait while the goal and the rest of the project hold every place

```quint
pure def sometimesProjectIsFull(g: Goal): bool =
  g.limit < defaultLimit and g.elsewhere > 0 and active(g) > 0 and room(g) == 0 and g.ready > 0

pure val eval_witness_sometimesProjectIsFull =
  (("planGoal", 3, 3, 2, Chat), ("projectRuns", 1, VibeCloud), ("dispatch", Chat))
```

### A stopped goal keeps the branches of the tasks it stopped

```quint
pure def sometimesStoppedWithBranches(g: Goal): bool =
  g.phase == Stopped and g.branches > 0 and g.stopped == g.branches

pure val eval_witness_sometimesStoppedWithBranches =
  (("planGoal", 2, 2, 8, Chat), ("dispatch", Chat), ("stopGoal", Person))
```

### I can still merge a finished task after stopping its goal

```quint
pure def sometimesMergedAfterStop(g: Goal): bool = g.phase == Stopped and g.merged > 0

pure val eval_witness_sometimesMergedAfterStop =
  (("planGoal", 2, 2, 8, Chat), ("dispatch", Chat), ("handIn", First, Chat),
   ("stopGoal", Person), ("mergeTask", 0, Unchecked, Person))
```

## Story: Wire and tool bindings for goals and swarm

> As the control plane, I want swarm's cross-area wires and external tools
> declared beside its goal machine, so that dispatching, task merges, retries,
> pauses and suspension stay synchronized with chat and checks.

### Swarm declares its cross-area wires and external tools

Reading a goal through a tool or following its live updates requires Build.
Owners, Admins and Developers have this permission. The Billing role does
not. Goal commands also require Build and a project that is active or
provisioning. After deletion, the control plane refuses goal commands
even when the user opened the task before the project was removed.

The hosted tools manage existing goals. They have no command to submit a
new goal. The local journey supplies `swarm.plan` and worker reports such
as `swarm.handIn` directly. A hosted launch needs a trusted producer of
those messages and a configured worker service.

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitSwarmDispatchChat: W::Wire = {
  name: "swarmDispatchChat", side: W::Emit, from: "swarm",
  after: Set("confirmHandoff"), to: "chat",
  does: "chatStartThread", as: "ProjectChat", onRefused: W::Drop, machine: reflected
}
pure val emitSwarmTaskChat: W::Wire = {
  name: "swarmTaskChat", side: W::Emit, from: "swarm",
  after: Set("confirmHandoff", "handIn", "failTask", "retryTask", "dropTask", "mergeTask", "autoMergeTask",
    "steerTask", "rebase", "reopen", "passTask", "failChecks", "conflictWithMain", "autoConflictWithMain",
    "deferDispatch", "stopGoal", "setSuspended"), to: "chat",
  does: "syncWorker", as: "ProjectChat", onRefused: W::Drop, machine: reflected
}
pure val emitSwarmFinishChat: W::Wire = {
  name: "swarmFinishChat", side: W::Emit, from: "swarm",
  after: Set("finishGoal"), to: "chat",
  does: "finishGoal", as: "ProjectChat", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentitySuspendSwarm: W::Wire = {
  name: "identitySuspendSwarm", side: W::Accept, from: "identity",
  after: Set("suspend", "reinstate"), to: "swarm",
  does: "setSuspended", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingPauseSwarm: W::Wire = {
  name: "billingPauseSwarm", side: W::Accept, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "swarm", does: "pauseProject", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsMirrorSwarm: W::Wire = {
  name: "projectsMirrorSwarm", side: W::Accept, from: "projects",
  after: Set("startMirror", "stopMirror"), to: "swarm",
  does: "setMirrored", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val emitSwarmReviewChecks: W::Wire = {
  name: "swarmReviewChecks", side: W::Emit, from: "swarm",
  after: Set("handIn", "mergeTask", "autoMergeTask", "dropTask", "pauseProject",
    "failTask", "deferDispatch", "setLimit", "projectRuns"), to: "checks",
  does: "replayTaskChecks", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptChatConflictSwarm: W::Wire = {
  name: "chatConflictSwarm", side: W::Accept, from: "chat",
  after: Set("conflictWithMain"), to: "swarm",
  does: "conflictWithMain", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptChatDiscardSwarm: W::Wire = {
  name: "chatDiscardSwarm", side: W::Accept, from: "chat",
  after: Set("discard"), to: "swarm",
  does: "dropTask", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptChatReleasedMergeSwarm: W::Wire = {
  name: "chatReleasedMergeSwarm", side: W::Accept, from: "chat",
  after: Set("mergeThread", "autoMergeThread", "mergeReady"), to: "swarm",
  does: "recordReleasedMerge", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val acceptChatMergeSwarm: W::Wire = {
  name: "chatMergeSwarm", side: W::Accept, from: "chat",
  after: Set("mergeThread"), to: "swarm",
  does: "mergeTask", as: "Person", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksPassSwarm: W::Wire = {
  name: "checksPassSwarm", side: W::Accept, from: "checks",
  after: Set("runStage", "reuseStage", "replayTaskChecks"), to: "swarm",
  does: "passTask", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksFailSwarm: W::Wire = {
  name: "checksFailSwarm", side: W::Accept, from: "checks",
  after: Set("failStage", "openInThread", "replayTaskChecks"), to: "swarm",
  does: "failChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksReopenSwarm: W::Wire = {
  name: "checksReopenSwarm", side: W::Accept, from: "checks",
  after: Set("replayTaskChecks"), to: "swarm",
  does: "reopen", as: "Checks", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksFinalSwarm: W::Wire = {
  name: "checksFinalSwarm", side: W::Accept, from: "checks",
  after: Set("runStage", "reuseStage", "failStage", "openInThread", "replayTaskChecks"), to: "swarm",
  does: "recordChecks", as: "Checks", onRefused: W::Drop, machine: reflected
}

pure val toolReadGoal: T::Tool = {
  name: "readGoal", fullName: "swarm_readGoal", does: T::Reads, as: Set(),
  needs: "Build", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRetryTask: T::Tool = {
  name: "retryTask", fullName: "swarm_retryTask", does: T::Sends("retryTask"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolMergeTask: T::Tool = {
  name: "mergeTask", fullName: "swarm_mergeTask", does: T::Sends("mergeTask"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolDropTask: T::Tool = {
  name: "dropTask", fullName: "swarm_dropTask", does: T::Sends("dropTask"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSteerTask: T::Tool = {
  name: "steerTask", fullName: "swarm_steerTask", does: T::Sends("steerTask"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRebaseTask: T::Tool = {
  name: "rebase", fullName: "swarm_rebase", does: T::Sends("rebase"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStopSwarmGoal: T::Tool = {
  name: "stopGoal", fullName: "swarm_stopGoal", does: T::Sends("stopGoal"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSetSwarmAutoMerge: T::Tool = {
  name: "setAutoMerge", fullName: "swarm_setAutoMerge", does: T::Sends("setAutoMerge"),
  as: Set("Person"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
