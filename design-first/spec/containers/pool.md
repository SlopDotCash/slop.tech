# Container pool

A project's warm spare, the one container kept awake for a task that has
not started yet, and the containers its started tasks hold. The spare is a
container like any other, whose own life and idle limit are in
[Containers](./index.md), except that nothing puts it to sleep, wakes it or
deletes it: it leaves only as this spec says. Times are whole seconds. No
person sees the spare or a task's container, or sets how many spares a
project keeps. Why: [PRD, App builds and progress](../product/prd.md#app-builds-and-progress).

## Story: Start the next task on a warm spare

> As a person building an app, I want a container kept warm while my project
> is active, so that the build's next task starts at once.

Every spare and every task's container is made from slop.tech's helper
image: a Boat saved snapshot, named by the `BOAT_TASK_IMAGE` setting, that
holds the helper `vc-box` built from `apps/box` and is published with
`pnpm cli box image`. A task's helper is started there as `vc-box task`;
the checks' machines start from the same image and run an app's tests and
click-through under its `vc-box app-api`.
While no image is named, or Boat holds none by that name, no container is
made from anything else: the task's container could not be made, and it is
let go as
[A task's container is let go once its task is merged or ended](#a-tasks-container-is-let-go-once-its-task-is-merged-or-ended)
says, so the build fails in the open instead of waiting on a container that
cannot run its helper.

### A project is active while it started a task less than the idle limit ago

The pool knows how many spares it holds and which container the spare is,
how long the spare has waited, how long ago the project last started a task,
counted up to the idle limit, whether that task found a spare waiting, and
whether the project is stopped, as [Containers](./index.md#stopping-or-resuming-a-project-is-the-platforms-own-step)
says: while its team is suspended and once it is deleted. For each
container a started task holds, it knows the goal and the task that hold it
and the spare it was, if it was one. It counts the spares it has been given.
A project that has started no task yet is not active.

```quint
import index as C from "./index"

type Held = { container: str, goal: str, task: int, spare: str }
type Pool = {
  spares: int, spare: str, waited: int, quiet: int, startedWarm: bool, stopped: bool, held: List[Held], warmed: int
}

pure val initial: Pool = {
  spares: 0, spare: "", waited: 0, quiet: C::idleLimit, startedWarm: false, stopped: false, held: List(), warmed: 0
}

pure def holds(p: Pool, container: str): bool = p.held.some(h => h.container == container)

pure def active(p: Pool): bool = p.quiet < C::idleLimit
```

### A task that starts takes the spare when there is one

Starting a task makes the project active from that second, and the task's
container is the spare, when one waits, or a new one. A container is held
by one task at a time. Concurrent deliveries for a held container share
one reservation and one provider request key. Each start claims a provider
permit for its own task. A delayed timer cannot claim permits for tasks
that arrived later. Concurrent starts share one warm spare request and
permit for that generation. No task starts while the project is stopped.
The pool must have a complete list of machines in the requested scope before
it replaces or retires any of them. A missing page, repeated cursor, duplicate
machine or mismatched label means the pool must retry the inventory read.

```quint
pure val containerValues = Set("ctr_a", "ctr_b")
pure val spareValues = Set("bx_a", "bx_b")
pure val goalValues = Set("g1")
pure val taskValues = Set(0, 1)

pure def canStartTask(p: Pool, container: str, goal: str, task: int): bool =
  not(p.stopped) and container != "" and not(holds(p, container))
pure def startTask(p: Pool, container: str, goal: str, task: int): Pool =
  { ...p, spares: 0, spare: "", waited: 0, quiet: 0, startedWarm: p.spares > 0,
    held: p.held.append({ container: container, goal: goal, task: task, spare: if (p.spares > 0) p.spare else "" }) }
```

### Only an active project that is not stopped and has no spare is given one, and each spare it asks for is given once

The platform asks the machines' provider for the next spare under the
number of spares the pool has been given, so however many tasks start
before it arrives, the provider makes one container, and a spare that
arrives after a later one was given is refused.

```quint
pure val generationValues = Set(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10)

pure def canWarm(p: Pool, spare: str, generation: int): bool =
  active(p) and p.spares == 0 and not(p.stopped) and spare != "" and generation == p.warmed
pure def warm(p: Pool, spare: str, generation: int): Pool = { ...p, spares: 1, spare: spare, waited: 0, warmed: p.warmed + 1 }

pure def stepEachSpareIsGivenOnce(before: Pool, via: str, after: Pool): bool =
  after.warmed >= before.warmed and (after.warmed > before.warmed implies via == "warm")
```

### A project never keeps more than one spare

While it keeps one, it knows which container the spare is.

```quint
pure def alwaysAtMostOneSpare(p: Pool): bool =
  0 <= p.spares and p.spares <= 1 and (p.spares > 0 iff p.spare != "")
```

### A task's container is let go once its task is merged or ended

When the swarm merges or ends a task, the pool lets its container go and the
container is deleted. A container that could not be made, or that the
machines' provider lost, is let go the same way and its task is started
again in a new one, as [Goals and swarm](../swarm/index.md#a-task-that-fails-is-repaired-at-most-twice-and-a-third-failure-fails-the-goal)
says. Only release and loss can remove a held container. Filtering the
list is an internal operation shared by those two steps.

```quint
pure def without(container: str, p: Pool): Pool = { ...p, held: p.held.select(h => h.container != container) }

pure def canLetGo(p: Pool, container: str): bool = holds(p, container)
pure def letGo(p: Pool, container: str): Pool = without(container, p)

pure def canLoseTask(p: Pool, container: str): bool = holds(p, container)
pure def loseTask(p: Pool, container: str): Pool = without(container, p)
```

### Only a started task holds a container

```quint
pure def alwaysHeldContainersAreNamed(p: Pool): bool = p.held.every(h => h.container != "")
```

### A task's container can be let go

```quint
pure def sometimesLetGo(p: Pool): bool = p.startedWarm and p.held.length() == 0

pure val eval_witness_sometimesLetGo =
  (("startTask", "ctr_a", "g1", 0), ("warm", "bx_a", 0), ("startTask", "ctr_b", "g1", 1), ("letGo", "ctr_a"),
   ("loseTask", "ctr_b"))
```

### An active project with no spare gets one

Warming is the platform's own step: unless the project goes quiet or is
stopped first, a spare is there for the next task.

```quint
pure def leadsToSpare(p: Pool, later: Pool): bool =
  (active(p) and p.spares == 0 and not(p.stopped)) implies
    (later.spares > 0 or not(active(later)) or later.stopped)

pure val fair_warm = "weak"
```

### A task can start on the spare

```quint
pure def sometimesStartedWarm(p: Pool): bool = p.startedWarm
```

## Story: Let an unused spare sleep

> As the platform, I want the spare put to sleep once a project goes quiet,
> so that no container runs that nobody uses.

### Time passing counts how long the project has been quiet and the spare has waited

Both stop at the idle limit, and nothing waits when there is no spare.
Zero seconds is refused and leaves both clocks unchanged.

```quint
pure val secondsValues = Set(0, 1, 240, 600)

pure def canElapse(p: Pool, seconds: int): bool = seconds > 0

pure def elapse(p: Pool, seconds: int): Pool =
  { ...p,
    quiet: C::atMost(p.quiet + seconds, C::idleLimit),
    waited: if (p.spares > 0) C::atMost(p.waited + seconds, C::idleLimit) else 0 }
```

### The sweeper puts the spare to sleep only at the idle limit

```quint
pure def canSleepSpare(p: Pool): bool = p.spares > 0 and p.waited >= C::idleLimit
pure def sleepSpare(p: Pool): Pool = { ...p, spares: 0, spare: "", waited: 0 }
```

### A spare at its idle limit is put to sleep

The sweeper does not leave it awake: the next thing that happens to it is a
task or sleep.

```quint
pure def leadsToSpareReclaimed(p: Pool, later: Pool): bool =
  (p.spares > 0 and p.waited >= C::idleLimit) implies (later.spares == 0 or later.waited < C::idleLimit)

pure val fair_sleepSpare = "weak"
```

### The waits never pass the idle limit, and only a spare waits

```quint
pure def alwaysWaitsWithinLimits(p: Pool): bool =
  0 <= p.quiet and p.quiet <= C::idleLimit and 0 <= p.waited and p.waited <= C::idleLimit and
  (p.spares == 0 implies p.waited == 0)
```

### The spare has waited no longer than the project has been quiet

A spare is warmed only after the task that made the project active.

```quint
pure def alwaysSpareYoungerThanQuiet(p: Pool): bool = p.spares > 0 implies p.waited <= p.quiet
```

### The spare leaves only for a task, once the project is no longer active, or when it is stopped

```quint
pure def stepSpareIsNotTakenFromAnActiveProject(before: Pool, after: Pool): bool =
  (before.spares > 0 and after.spares == 0) implies (after.quiet == 0 or not(active(before)) or after.stopped)
```

### A project that went quiet can be left with nothing warm

```quint
pure def sometimesNothingWarm(p: Pool): bool = not(active(p)) and p.spares == 0 and p.startedWarm
```

### Stopping a project takes its spare at once

Stopping and resuming are the platform's own step, as in
[Containers](./index.md#stopping-or-resuming-a-project-is-the-platforms-own-step).
Resuming gives no spare back: the project is given a spare again only while
it is active. While the project is stopped the platform makes no container
for it, and deletes the containers its tasks hold; the tasks keep holding
them, and resuming makes them again.

```quint
pure def canSetStopped(p: Pool, stopped: bool): bool = stopped != p.stopped
pure def setStopped(p: Pool, stopped: bool): Pool =
  if (stopped) { ...p, stopped: true, spares: 0, spare: "", waited: 0 } else { ...p, stopped: false }
```

### A stopped project keeps no spare

```quint
pure def alwaysStoppedKeepsNoSpare(p: Pool): bool = p.stopped implies p.spares == 0
```

### A project can be stopped while it is still active

```quint
pure def sometimesStoppedWhileActive(p: Pool): bool = p.stopped and active(p) and p.startedWarm
```

## Story: Wire and tool bindings for the container pool

> As the control plane, I want the container pool's cross-area wires and read
> tool declared beside its machine, so that task starts, task ends and project
> stops keep the warm spare and the tasks' containers in step.

### Container pool declares its cross-area wires and read tool

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val acceptIdentityStopPool: W::Wire = {
  name: "identityStopPool", side: W::Accept, from: "identity",
  after: Set("suspend", "reinstate"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsStopPool: W::Wire = {
  name: "projectsStopPool", side: W::Accept, from: "projects",
  after: Set("remove", "removeWithOrganization", "restore"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmStartPool: W::Wire = {
  name: "swarmStartPool", side: W::Accept, from: "swarm",
  after: Set("start"), to: "containers__pool", does: "startTask", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptSwarmReleasePool: W::Wire = {
  name: "swarmReleasePool", side: W::Accept, from: "swarm",
  after: Set("merge", "stopTask", "failChecks", "conflict", "abandon"), to: "containers__pool", does: "letGo", as: "",
  onRefused: W::Drop, machine: reflected
}
pure val emitContainersLoseSwarm: W::Wire = {
  name: "containersLoseSwarm", side: W::Emit, from: "containers__pool",
  after: Set("loseTask"), to: "swarm", does: "loseTask", as: "Platform", onRefused: W::Drop, machine: reflected
}

pure val toolReadPool: T::Tool = {
  name: "readPool", fullName: "containers_readPool", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
```
