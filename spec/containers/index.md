# Containers

One cloud container's life. A container is an agent's workspace for a
thread (4 vCPU, 8 GB), a check container made for one check run (8 vCPU,
16 GB), a build container for an app build (8 vCPU, 16 GB), or a person's
cloud box (4 vCPU, 8 GB), the container their own vendor login runs in
([Agents](../agents/)). No member ever provisions one; a project gets them
when work arrives and loses them when it stops. The spare a project keeps
warm for its next thread is in [Pool](./pool.md). Times are whole seconds.
On screen a project's containers are machines, listed in Project settings ›
Machines; a cloud box is one person's in one organization, not a project's,
and shows with its logins in [Agents](../agents/).
Why: [PRD, Containers](../product/prd.md#containers).

## Story: Start working in seconds

> As a builder, I want the container my agent works in to be ready in
> seconds, with my project's dependencies and caches already restored, so
> that I never wait for an install.

### A container is cold, provisioning, ready, busy, hibernated or destroyed

It is one kind, chosen when it is provisioned. It also knows whether its
cache was restored, how long it has sat ready with
nothing to do, how long it has slept, how many seconds were billed for it
and how many of those were charged, how many runs it has taken, whether the
sweeper put it to sleep or deleted it, how many seconds of sleep the sweeper
has saved, whether its
project is stopped, whether it was stopped at once, whether it is its
project's [spare for the next thread](./pool.md), and whether the person who
started its thread has stopped building. A project is stopped
while it is
[paused](../billing/index.md#a-projects-builds-and-previews-are-paused-exactly-when-its-own-spend-has-reached-its-own-cap-or-everyones-are)
at its own cap or the organization's, by an empty wallet or by a declined
plan; it is stopped at once
while its organization is
[suspended](../identity/index.md#suspending-an-organization-stops-its-sessions-containers-and-cloud-boxes-and-nothing-new-starts-until-it-is-reinstated)
and once it is
[deleted](../projects/index.md#an-owner-or-admin-deletes-an-active-project-which-stops-everything-it-runs-at-once-and-keeps-its-repository-its-data-and-its-mirror-setting).
A cloud box belongs to no project, so what stops it is its organization's:
the organization's cap, an empty wallet or a declined plan, and at once its
suspension. A member who may build and the sweeper act on it through
events of their own; provisioning, restoring, stopping and the passing of
time are the platform's own, and runs start and end with the work. A member may build when their role may
Build in
[identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else):
an Owner, an Admin or a Developer, and not a Billing member or a Reviewer.

```quint
type Role = Owner | Admin | Developer | Billing | Reviewer
type Kind = AgentWorkspace | CheckContainer | BuildContainer | CloudBox
type Phase = Cold | Provisioning | Ready | Busy | Hibernated | Destroyed
type Container = {
  kind: Kind, phase: Phase, restored: bool, idle: int, asleep: int, billed: int, charged: int, runs: int,
  sleptBySweeper: bool, swept: bool, saved: int, stopped: bool, halted: bool, spare: bool, starterLeft: bool
}

pure val initial: Container = {
  kind: AgentWorkspace, phase: Cold, restored: false, idle: 0, asleep: 0, billed: 0, charged: 0, runs: 0,
  sleptBySweeper: false, swept: false, saved: 0, stopped: false, halted: false, spare: false, starterLeft: false
}

pure def mayBuild(who: Role): bool = who == Owner or who == Admin or who == Developer
```

### An agent's workspace and a cloud box have 4 vCPU and 8 GB; a check container and a build container have 8 vCPU and 16 GB

A machine's hourly rate is its size's on the
[price list](../billing/prices.md).

```quint
pure def vcpus(k: Kind): int = if (k == AgentWorkspace or k == CloudBox) 4 else 8
pure def memoryGb(k: Kind): int = 2 * vcpus(k)
```

### A cold container is provisioned as one kind while its project is not stopped, and is ready once its cache is restored

The spare is provisioned as an agent's workspace. A check container is made
for one check run and is never left ready: the run starts on it in the step
its cache is restored, and if its project was paused meanwhile the platform
deletes it instead, and the run waits before its first stage for builds to
resume ([Checks](../checks/)).

```quint
pure def canProvision(c: Container, kind: Kind): bool =
  c.phase == Cold and not(c.stopped) and (c.spare implies kind == AgentWorkspace)
pure def provision(c: Container, kind: Kind): Container = { ...c, phase: Provisioning, kind: kind }

pure def canRestore(c: Container): bool = c.phase == Provisioning
pure def restore(c: Container): Container =
  if (c.kind != CheckContainer) { ...c, phase: Ready, restored: true }
  else if (c.stopped) { ...c, phase: Destroyed, restored: true }
  else { ...c, phase: Busy, restored: true, idle: 0, runs: c.runs + 1 }
```

### A ready container of a project that is not stopped takes a run and is ready again when it ends; a check container is deleted when its run ends

A run that takes the project's spare makes it the thread's own container, so
it is no longer the spare. No run starts on a thread's container while its
starter has stopped building and no builder has continued the thread. A
check run that is cancelled, by a newer push or otherwise, ends its run too,
and the platform deletes its container in the same step.

```quint
pure def canStartRun(c: Container): bool = c.phase == Ready and not(c.stopped) and not(c.starterLeft)
pure def startRun(c: Container): Container = { ...c, phase: Busy, idle: 0, runs: c.runs + 1, spare: false }

pure def canEndRun(c: Container): bool = c.phase == Busy
pure def endRun(c: Container): Container =
  if (c.kind == CheckContainer) { ...c, phase: Destroyed } else { ...c, phase: Ready, idle: 0 }
```

### A container that is cold or being provisioned has never been ready

It has taken no run, idled and saved nothing, and has no thread whose
starter left, so whichever kind it is provisioned as starts new.

```quint
pure def alwaysNotYetReadyIsNew(c: Container): bool =
  (c.phase == Cold or c.phase == Provisioning) implies
    (not(c.restored) and c.runs == 0 and c.idle == 0 and c.saved == 0 and not(c.starterLeft))
```

### A container that can work has its cache restored

```quint
pure def alwaysWorkingIsRestored(c: Container): bool =
  (c.phase == Ready or c.phase == Busy or c.phase == Hibernated) implies c.restored
```

### A container that work asks for is provisioned without anyone asking

Provisioning is the platform's own step: unless a member who may build
destroys it first, or its project is stopped, a cold container does not stay
cold.

```quint
pure def leadsToProvisioned(c: Container, later: Container): bool =
  (c.phase == Cold and not(c.stopped)) implies (later.phase != Cold or later.stopped)

pure val fair_provision = "weak"
```

### A container being provisioned becomes ready

Restoring is the platform's own step: it does not leave a container
provisioning for ever.

```quint
pure def leadsToReady(c: Container, later: Container): bool =
  c.phase == Provisioning implies later.phase != Provisioning

pure val fair_restore = "weak"
```

### A busy container has taken a run

The number of runs a container has taken is never negative.

```quint
pure def alwaysBusyHasRun(c: Container): bool = c.runs >= 0 and (c.phase == Busy implies c.runs > 0)
```

### Stopping or resuming a project is the platform's own step

The project's pause at a cap, by an empty wallet or by a declined plan
starting or ending, suspending or reinstating the organization, and deleting
or restoring the project set it; no member sets it from Machines. Suspending
the organization or deleting the project stops it at once, so a project
stopped at once is stopped. Stopping it at once puts its busy and ready
container to sleep in the same step, ending any run on it, and sends one
still being provisioned back to cold; a check container busy or being
provisioned is deleted instead, as its run is cancelled
([Checks](../checks/)). A pause changes no container by itself.
Stopping the project in any way takes its spare, as
[Pool](./pool.md#stopping-a-project-takes-its-spare-at-once) says: the
container is then an ordinary one of a stopped project.

```quint
pure def canSetStopped(c: Container, stopped: bool, halted: bool): bool =
  (stopped != c.stopped or halted != c.halted) and (halted implies stopped)
pure def setStopped(c: Container, stopped: bool, halted: bool): Container =
  val spare = if (stopped) false else c.spare
  if (halted and c.kind == CheckContainer and (c.phase == Busy or c.phase == Provisioning))
    { ...c, stopped: stopped, halted: halted, phase: Destroyed, spare: spare }
  else if (halted and (c.phase == Busy or c.phase == Ready))
    { ...c, stopped: stopped, halted: halted, phase: Hibernated, asleep: 0, sleptBySweeper: false, spare: spare }
  else if (halted and c.phase == Provisioning)
    { ...c, stopped: stopped, halted: halted, phase: Cold, spare: spare }
  else { ...c, stopped: stopped, halted: halted, spare: spare }
```

### Suspending the organization or deleting the project stops its containers at once

While its organization is suspended or once it is deleted, none of its
containers is awake or being provisioned, so none is billed.

```quint
pure def alwaysHaltedRunsNothing(c: Container): bool =
  c.halted implies (c.stopped and (c.phase == Cold or c.phase == Hibernated or c.phase == Destroyed))
```

### A container that has taken a run can be asleep because its organization was suspended or its project deleted

```quint
pure def sometimesRunHalted(c: Container): bool = c.halted and c.phase == Hibernated and c.runs > 0
```

### Nothing starts for a stopped project

While its project is stopped no container is provisioned, woken or given a
run, so a check run that arrives during a pause gets no container and waits
before its first stage until builds resume. A pause at a cap, by an empty
wallet or by a declined plan does not cut off a stage already running; how
long such a stage may finish is Later in the PRD. The seconds such a stage
works on after the pause are billed on its
container but charged nothing, as
[billing charges no building while builds are paused](../billing/index.md#a-charge-is-never-more-than-the-providers-price-plus-its-markup-and-is-taken-from-trial-credit-first-then-included-usage-then-the-balance)
and what is not charged then is not owed later. A check run's container is
deleted once that stage finishes, as "A check container whose project pauses
finishes its stage and is deleted" says. Suspension and deletion stop
a run at once, as above.

```quint
pure def stepNothingStartsWhileStopped(before: Container, after: Container): bool =
  before.stopped implies
    not((before.phase == Cold and after.phase == Provisioning) or
        (before.phase == Provisioning and after.phase == Busy) or
        (before.phase == Hibernated and after.phase == Ready) or
        (before.phase == Ready and after.phase == Busy))
```

### A stopped project's ready container is put to sleep

The platform puts it to sleep without waiting for the idle limit, and not as
the sweeper, so cleanup counts no saving for it. The next thing that happens
to it is sleep, its end, or its project resuming.

```quint
pure def canSleepStopped(c: Container): bool = c.stopped and c.phase == Ready
pure def sleepStopped(c: Container): Container =
  { ...c, phase: Hibernated, asleep: 0, sleptBySweeper: false }

pure def leadsToStoppedAsleep(c: Container, later: Container): bool =
  (c.stopped and c.phase == Ready) implies (later.phase != Ready or not(later.stopped))

pure val fair_sleepStopped = "weak"
```

### A stopped project's container can be asleep

```quint
pure def sometimesAsleepWhileStopped(c: Container): bool = c.stopped and c.phase == Hibernated and c.restored
```

### A container can take a second run without being provisioned again

```quint
pure def sometimesReused(c: Container): bool = c.phase == Busy and c.runs >= 2
```

## Story: Pay only for seconds that work

> As the person paying, I want a container billed by the second while it is
> awake, never while it sleeps, and never for idling past a limit I can see,
> so that a forgotten container costs nothing.

The idle limit and the retention are fixed: no member sets them, and the
screen states them as facts. A container's billed seconds are what its meter
counts; its charged seconds are the ones the wallet pays for, at the
machine's hourly rate. They are the same while its project is not stopped. A
container that stays busy after its project is paused at a cap, by an empty
wallet or by a declined plan is billed for those seconds and charged
nothing, as
[billing charges no building while builds are paused](../billing/index.md#a-charge-is-never-more-than-the-providers-price-plus-its-markup-and-is-taken-from-trial-credit-first-then-included-usage-then-the-balance).
Machines shows each awake machine's state and hourly rate; what its seconds
were charged shows on its thread and in Billing, so the thread's cost and the
month's spend agree.

### An idle container is billed for at most ten minutes, and a sleeping one is kept for seven days

```quint
pure val idleLimit = 600
pure val retention = 604800
pure val secondsValues = Set(1, 240, 600, 604800)
```

### Time passing bills a busy container in full and an idle one up to the idle limit

The seconds billed are also charged while the container's project is not
stopped, and are charged nothing while it is. A sleeping container counts how
long it has slept, up to the retention, and is billed nothing; one the
sweeper put to sleep also adds every second to what the sweeper has saved.
Time does not pass for a container that is cold, provisioning or destroyed.

```quint
pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def chargedFor(c: Container, seconds: int): int = if (c.stopped) 0 else seconds

pure def canElapse(c: Container, seconds: int): bool =
  seconds > 0 and (c.phase == Ready or c.phase == Busy or c.phase == Hibernated)

pure def elapse(c: Container, seconds: int): Container =
  val counted = atMost(seconds, idleLimit - c.idle)
  if (c.phase == Busy) { ...c, billed: c.billed + seconds, charged: c.charged + chargedFor(c, seconds) }
  else if (c.phase == Ready)
    { ...c, idle: c.idle + counted, billed: c.billed + counted, charged: c.charged + chargedFor(c, counted) }
  else {
    ...c,
    asleep: atMost(c.asleep + seconds, retention),
    saved: if (c.sleptBySweeper) c.saved + seconds else c.saved
  }
```

### Idle time never passes the idle limit, and sleep never passes the retention

```quint
pure def alwaysWithinLimits(c: Container): bool =
  0 <= c.idle and c.idle <= idleLimit and 0 <= c.asleep and c.asleep <= retention
```

### An idle container is never billed past the idle limit

Whatever happens to a ready container, the seconds billed for it grow by no
more than what is left of its idle limit.

```quint
pure def stepIdleBilledToTheLimit(before: Container, after: Container): bool =
  before.phase == Ready implies after.billed - before.billed <= idleLimit - before.idle
```

### Nothing is billed for a container that is not awake

```quint
pure def awake(c: Container): bool = c.phase == Ready or c.phase == Busy

pure def stepOnlyAwakeIsBilled(before: Container, after: Container): bool =
  not(awake(before)) implies after.billed == before.billed
```

### What was billed is never taken back, and never negative

```quint
pure def stepBilledOnlyGrows(before: Container, after: Container): bool = after.billed >= before.billed
pure def alwaysBilledIsNotNegative(c: Container): bool = c.billed >= 0
```

### A container is never charged for more seconds than were billed for it

What was charged is never negative, never taken back, and grows by no more
than what was billed in the same step, so every limit on billed seconds
holds for charged ones too.

```quint
pure def alwaysChargedWithinBilled(c: Container): bool = 0 <= c.charged and c.charged <= c.billed

pure def stepChargedOnlyAsBilled(before: Container, after: Container): bool =
  after.charged >= before.charged and after.charged - before.charged <= after.billed - before.billed
```

### Nothing is charged for a container while its project is stopped

A stage that goes on after its project is paused at a cap, by an empty wallet
or by a declined plan is billed on the container and charged nothing, as
[billing charges no building while builds are paused](../billing/index.md#a-charge-is-never-more-than-the-providers-price-plus-its-markup-and-is-taken-from-trial-credit-first-then-included-usage-then-the-balance).

```quint
pure def stepNothingChargedWhileStopped(before: Container, after: Container): bool =
  before.stopped implies after.charged == before.charged
```

### A stage can go on after its project is paused, charged nothing for those seconds

```quint
pure def sometimesWorkedUnchargedWhilePaused(c: Container): bool =
  c.stopped and not(c.halted) and c.phase == Busy and c.billed > c.charged
```

### A check container is never idle, asleep or cleaned up

A check is billed only as the seconds its run works
([Checks](../checks/)). Its container is busy from the step it is ready
until its run ends, is cancelled or holds at a pause, and the platform then
deletes it: it is never billed an idle second, never put to sleep, never
the spare, never swept and never shown under "Cleaned up". Machines lists it
while its run lasts, with no "Sleep now", "Wake" or "Delete".

```quint
pure def alwaysCheckContainerNeverIdles(c: Container): bool =
  c.kind == CheckContainer implies
    (c.phase != Ready and c.phase != Hibernated and c.idle == 0 and c.asleep == 0 and
     not(c.sleptBySweeper) and not(c.swept) and c.saved == 0 and not(c.spare) and not(c.starterLeft))
```

### A check container whose project pauses finishes its stage and is deleted

At a pause, the stage running on a check container finishes, its seconds
billed on the container and charged nothing as above; the run then holds
before its next stage ([Checks](../checks/)) and the platform deletes the
container. When builds resume, the held run gets a new check container,
provisioned as any other. How long the stage may take to finish is Later in
the PRD. Suspending the organization or deleting the project deletes the
container at once instead, as above.

```quint
pure def canHoldRun(c: Container): bool = c.kind == CheckContainer and c.phase == Busy and c.stopped
pure def holdRun(c: Container): Container = { ...c, phase: Destroyed }

pure def leadsToCheckReleasedAtPause(c: Container, later: Container): bool =
  (c.kind == CheckContainer and c.phase == Busy and c.stopped) implies
    (later.phase != Busy or not(later.stopped))

pure val fair_holdRun = "weak"
```

### A check container can finish its run and be deleted

```quint
pure def sometimesCheckRunDone(c: Container): bool =
  c.kind == CheckContainer and c.phase == Destroyed and not(c.stopped) and c.runs == 1 and c.billed > 0
```

### A check container can be deleted when its project pauses, its last stage charged nothing

```quint
pure def sometimesCheckHeldAtPause(c: Container): bool =
  c.kind == CheckContainer and c.phase == Destroyed and c.stopped and not(c.halted) and c.billed > c.charged
```

## Story: Clean up after me

> As a builder, I want idle containers put to sleep and forgotten ones
> deleted without my asking, so that I never manage infrastructure.

On screen a member who may build puts a ready machine to sleep with "Sleep
now", wakes a sleeping one with "Wake" and destroys one with "Delete", all on
its row in Project settings › Machines; "Delete" is not shown on a busy
machine, none of the three is shown on a check container, and none is shown
to a member who may not build, such
as a Billing member. The row "Spare for the next thread" offers none of
"Sleep now", "Wake" or "Delete": the spare leaves only when a thread takes
it, when the sweeper puts it to sleep at the idle limit, or when its project
is stopped, as [Pool](./pool.md) says. "Wake" is not shown while the project
is stopped: in its place the row says why, with the words every other start
shows, such as "Paused at the cap" with its top-up or raise-the-cap action.
While the organization is suspended or once the project is deleted, none of
"Sleep now", "Wake" or "Delete" is shown on any machine; while it is
suspended each row says "Suspended by VibeCloud". What the sweeper did is shown as "Cleaned up", with
what cleanup saved this month for a member who sees usage, and the Running
list counts the machines cleaned up in the last day. What the daily sweep
finds at a provider that no record owns is shown only to staff, in Staff
console › Cleanup, where only staff delete it.

### A member who may build can put a ready container other than the spare to sleep at any time, and wake it while its project is not stopped; the sweeper only at the idle limit

`hibernate` and `wake` are a member's events and `sleepIdle` the sweeper's,
which records that the sweeper put the container to sleep. The sweeper puts
the spare to sleep at the idle limit like any other container, and it is
then no longer the spare. Waking brings the container back ready, with its
cache, and starts its idle time and its sleep again. Waking starts billing,
so it waits while the project is stopped. A cloud box is woken by its
person's work in it. A thread's container whose starter stopped building is
not woken, and "Wake" is not shown on it, until a builder continues the
thread.

```quint
pure def canHibernate(c: Container, by: Role): bool = mayBuild(by) and c.phase == Ready and not(c.spare)
pure def hibernate(c: Container, by: Role): Container =
  { ...c, phase: Hibernated, asleep: 0, sleptBySweeper: false }

pure def canSleepIdle(c: Container): bool = c.phase == Ready and c.idle >= idleLimit
pure def sleepIdle(c: Container): Container =
  { ...c, phase: Hibernated, asleep: 0, sleptBySweeper: true, spare: false }

pure def canWake(c: Container, by: Role): bool =
  mayBuild(by) and c.phase == Hibernated and not(c.stopped) and not(c.starterLeft)
pure def wake(c: Container, by: Role): Container =
  { ...c, phase: Ready, idle: 0, asleep: 0, sleptBySweeper: false }
```

### A member who may build can destroy a container that is not busy, not the spare, not a check container and not a cloud box, unless the organization is suspended or the project deleted; the sweeper only one other than a cloud box left asleep seven days

`destroy` is a member's event and `sweep` the sweeper's, which records that
the sweeper deleted the container. A check container goes when its run
does, and a cloud box only as "A cloud box is made at its person's first
sign-in there, sleeps when idle, and is deleted only when its last login
goes" says.

```quint
pure def canDestroy(c: Container, by: Role): bool =
  mayBuild(by) and c.phase != Destroyed and c.phase != Busy and not(c.spare) and not(c.halted) and
  c.kind != CheckContainer and c.kind != CloudBox
pure def destroy(c: Container, by: Role): Container = { ...c, phase: Destroyed }

pure def canSweep(c: Container): bool = c.phase == Hibernated and c.asleep >= retention and c.kind != CloudBox
pure def sweep(c: Container): Container = { ...c, phase: Destroyed, swept: true }
```

### When a thread's starter stops building, its container is put to sleep as soon as its run ends

When the person who started a thread is removed, leaves, is moved to
Billing or deletes their account,
[Identity](../identity/index.md#removing-a-member-ends-their-sessions-containers-cloud-boxes-and-cloud-box-logins-at-once)
stops their running turns and the thread waits for a builder
([Chat](../chat/)). The platform puts the thread's container to sleep as
soon as its run ends, never under a run, and not as the sweeper: it is not
shown under "Cleaned up" and cleanup counts no saving for it. A builder who
continues the thread on their own account takes the container over.
`loseStarter` is the platform's step and `continueThread` a builder's.

```quint
pure def canLoseStarter(c: Container): bool =
  c.kind == AgentWorkspace and not(c.spare) and c.runs > 0 and c.phase != Destroyed and not(c.starterLeft)
pure def loseStarter(c: Container): Container = { ...c, starterLeft: true }

pure def canContinueThread(c: Container, by: Role): bool = mayBuild(by) and c.starterLeft
pure def continueThread(c: Container, by: Role): Container = { ...c, starterLeft: false }

pure def canSleepLeft(c: Container): bool = c.starterLeft and c.phase == Ready
pure def sleepLeft(c: Container): Container =
  { ...c, phase: Hibernated, asleep: 0, sleptBySweeper: false }

pure def leadsToLeftAsleep(c: Container, later: Container): bool =
  (c.starterLeft and c.phase == Ready) implies (later.phase != Ready or not(later.starterLeft))

pure val fair_sleepLeft = "weak"
```

### Only a thread's own agent workspace is marked as left by its starter

```quint
pure def alwaysLeftOnlyOnAThreadsWorkspace(c: Container): bool =
  c.starterLeft implies (c.kind == AgentWorkspace and not(c.spare) and c.runs > 0)
```

### A thread's container can be asleep because its starter stopped building

```quint
pure def sometimesLeftAsleep(c: Container): bool =
  c.starterLeft and c.phase == Hibernated and not(c.sleptBySweeper) and c.runs > 0
```

### A cloud box is made at its person's first sign-in there, sleeps when idle, and is deleted only when its last login goes

VibeCloud provisions a person's cloud box in an organization when they
first sign an agent in there ([Agents](../agents/)); the box keeps their
logins in its volume. Like any container it is billed by the second while
awake and up to the idle limit while idle, to its organization, and its
seconds count against the organization's cap, not a project's. The sweeper
puts it to sleep at the idle limit, and its person's work wakes it. While it
holds a login the sweeper never deletes it, however long it sleeps, and no
member deletes it from Machines, where it is not listed. VibeCloud deletes
it, never under a running turn, when its last login ends: its person signs
out of it, its vendor's box is no longer offered, its person stops building
in the organization ([Agents](../agents/)), or the organization is purged
([Identity](../identity/)). `deleteBox` is that platform step.

```quint
pure def canDeleteBox(c: Container): bool = c.kind == CloudBox and c.phase != Busy and c.phase != Destroyed
pure def deleteBox(c: Container): Container = { ...c, phase: Destroyed }
```

### The sweeper never deletes a cloud box

```quint
pure def alwaysBoxNeverSwept(c: Container): bool = c.kind == CloudBox implies not(c.swept)
```

### A cloud box can sleep past the retention and be kept

```quint
pure def sometimesBoxKeptAsleep(c: Container): bool =
  c.kind == CloudBox and c.phase == Hibernated and c.asleep >= retention
```

### A cloud box can be deleted once its last login goes

```quint
pure def sometimesBoxDeleted(c: Container): bool = c.kind == CloudBox and c.phase == Destroyed and c.runs > 0
```

### Only an Owner, an Admin or a Developer sleeps, wakes or deletes a machine

Sleep now, Wake and Delete need Build: a Billing member and a Reviewer do
none of them.

```quint
pure def lawOnlyBuildersActOnMachines(c: Container, by: Role): bool =
  (canHibernate(c, by) or canWake(c, by) or canDestroy(c, by)) implies
    (by == Owner or by == Admin or by == Developer)
```

### The platform makes a cold container the spare only while its project is not stopped

Warming the spare is the platform's own step, as
[Pool](./pool.md#an-active-project-with-no-spare-gets-one) says; no member
makes one.

```quint
pure def canMakeSpare(c: Container): bool = c.phase == Cold and not(c.stopped) and not(c.spare)
pure def makeSpare(c: Container): Container = { ...c, spare: true, kind: AgentWorkspace }
```

### The spare is never asleep, and its project is not stopped

So "Wake" never applies to it.

```quint
pure def alwaysSpareIsAwakeOrComing(c: Container): bool =
  c.spare implies
    (not(c.stopped) and (c.phase == Cold or c.phase == Provisioning or c.phase == Ready))
```

### The spare is an agent's workspace

A thread starts on it, so it is never a check container, a build container
or a cloud box, and no starter has left it.

```quint
pure def alwaysSpareIsAWorkspace(c: Container): bool =
  c.spare implies (c.kind == AgentWorkspace and not(c.starterLeft))
```

### No member puts the spare to sleep or deletes it

```quint
pure def lawMembersLeaveTheSpareAlone(c: Container, by: Role): bool =
  c.spare implies not(canHibernate(c, by) or canDestroy(c, by))
```

### The spare stops being the spare only when a run takes it, the sweeper puts it to sleep, or its project is stopped

```quint
pure def stepSpareLeavesOnlyForARunSleepOrStop(before: Container, after: Container): bool =
  (before.spare and not(after.spare)) implies
    (after.phase == Busy or (after.phase == Hibernated and after.sleptBySweeper) or after.stopped)
```

### The spare can be ready for the next thread

```quint
pure def sometimesSpareReady(c: Container): bool = c.spare and c.phase == Ready and c.restored
```

### No member deletes a machine while the organization is suspended or the project deleted

Nothing is awake then, so there is nothing to put to sleep, and nothing
wakes while the project is stopped.

```quint
pure def lawNothingDeletedWhileHalted(c: Container, by: Role): bool =
  c.halted implies not(canDestroy(c, by))
```

### A run is never hibernated or destroyed under the agent doing it, unless the organization is suspended or the project deleted

Neither cleanup nor a member puts a busy container to sleep or deletes it:
it leaves Busy only when its run ends, or when suspending the organization
or deleting the project stops it at once. A check container is deleted
instead of made ready when its run ends, and when its stage finishes at a
pause, both after the work on it is done.

```quint
pure def stepBusyIsNotInterrupted(before: Container, via: str, after: Container): bool =
  (before.phase == Busy and not(after.halted)) implies
    (after.phase == Busy or after.phase == Ready or
     (after.phase == Destroyed and before.kind == CheckContainer and (via == "endRun" or via == "holdRun")))
```

### A container at its idle limit is put to sleep

The sweeper does not leave it ready: the next thing that happens to it is a
run, sleep or its end. A member need do nothing.

```quint
pure def leadsToReclaimed(c: Container, later: Container): bool =
  (c.phase == Ready and c.idle >= idleLimit) implies (later.phase != Ready or later.idle < idleLimit)

pure val fair_sleepIdle = "weak"
```

### A container other than a cloud box that has slept through the retention is deleted

The sweeper does not leave it asleep: unless a member who may build wakes it
or destroys it first, the sweeper deletes it. A cloud box is kept while it
holds a login, as above.

```quint
pure def leadsToSwept(c: Container, later: Container): bool =
  (c.phase == Hibernated and c.asleep >= retention and c.kind != CloudBox) implies later.phase != Hibernated

pure val fair_sweep = "weak"
```

### Only a container that has slept through the retention is swept

A container the sweeper deleted is destroyed, and had slept the whole
retention when it was.

```quint
pure def alwaysSweptSleptThrough(c: Container): bool =
  c.swept implies (c.phase == Destroyed and c.asleep >= retention)
```

### A container that is not asleep or destroyed carries no past sleep

So the retention counts one unbroken sleep: a container that was woken
starts from nothing the next time it sleeps.

```quint
pure def alwaysOnlySleepersHaveSlept(c: Container): bool =
  (c.phase != Hibernated and c.phase != Destroyed) implies c.asleep == 0
```

### Cleanup saves each second a container sleeps because the sweeper put it to sleep

What cleanup saved only grows, and grows only while the container sleeps
after the sweeper, not a member, put it to sleep: waking it ends the saving
and keeps what was saved, so only a sleeping or deleted container is marked
as put to sleep by the sweeper. Deleting a sleeping container saves nothing
more, as sleep is already free. Machines shows these seconds at the machine's
hourly rate, summed over this month, as what cleanup saved.

```quint
pure def stepSavedOnlyWhileSleptBySweeper(before: Container, after: Container): bool =
  after.saved >= before.saved and
    (after.saved > before.saved implies (before.phase == Hibernated and before.sleptBySweeper))

pure def alwaysSleptBySweeperIsAsleepOrGone(c: Container): bool =
  c.saved >= 0 and (c.sleptBySweeper implies (c.phase == Hibernated or c.phase == Destroyed))
```

### Only an Owner, an Admin or a Billing member sees what cleanup saved

They are the members who may see usage in
[identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else);
anyone else is shown no saving.

```quint
pure def maySeeUsage(who: Role): bool = who == Owner or who == Admin or who == Billing

pure def savingShown(saved: int, who: Role): int = if (maySeeUsage(who)) saved else 0

pure def lawOnlyUsageSeesTheSaving(saved: int, who: Role): bool =
  savingShown(saved, who) == (if (who == Owner or who == Admin or who == Billing) saved else 0)
```

### Each day a sweep stops what no record has owned for 24 hours at a provider and lists it for staff with its cost so far

A provider resource that no VibeCloud record owns, such as a machine left
running at a provider after its project was deleted, is stopped by the daily
sweep once it has gone unowned 24 hours, and listed in Staff console ›
Cleanup with its provider, its age in hours and what it has cost so far, for
staff to delete at the provider. Its age counts the hours since a record
last owned it, or since it was made if none ever did, so a resource whose
record is not yet written is left alone. The sweep never stops or lists a
resource a record owns or one unowned for less than 24 hours, and changes no
resource's provider, age or cost. A resource a record owns again leaves the
list at the next sweep, and one deleted at its provider is gone: no sweep
finds it again.

```quint
type AtProvider = { provider: str, owned: bool, running: bool, hours: int, cents: int, listed: bool, gone: bool }

pure val unownedSweepHours = 24

pure def sweepProvider(r: AtProvider): AtProvider =
  if (r.gone) r
  else if (r.owned) { ...r, listed: false }
  else if (r.hours < unownedSweepHours) r
  else { ...r, running: false, listed: true }

pure def lawSweepStopsOnlyTheUnowned(provider: str, owned: bool, running: bool, hours: int, cents: int): bool =
  val after = sweepProvider({ provider: provider, owned: owned, running: running, hours: hours, cents: cents, listed: false, gone: false })
  val kept = owned or hours < unownedSweepHours
  after.running == (running and kept) and after.listed == not(kept) and
    after.provider == provider and after.hours == hours and after.cents == cents
```

### Only staff delete a listed resource at its provider, and never one a record owns again

Staff press "Delete" on a row of Staff console › Cleanup: the resource is
deleted at its provider, stops running and leaves the list, and its
provider, age and cost stay as they were for the record. "Delete" is
refused for a resource a record owns again, which the next sweep takes off
the list. No member deletes anything at a provider.

```quint
pure def staffMayDelete(r: AtProvider, byStaff: bool): bool =
  byStaff and r.listed and not(r.owned) and not(r.gone)
pure def deletedAtProvider(r: AtProvider): AtProvider = { ...r, gone: true, running: false, listed: false }

pure def lawOnlyStaffDeleteWhatIsListedAndUnowned(owned: bool, listed: bool, gone: bool, byStaff: bool, hours: int): bool =
  val r = { provider: "boat.dev", owned: owned, running: true, hours: hours, cents: 120, listed: listed, gone: gone }
  val after = deletedAtProvider(r)
  (staffMayDelete(r, byStaff) iff (byStaff and listed and not(owned) and not(gone))) and
    after.gone and not(after.running) and not(after.listed) and
    after.provider == r.provider and after.hours == r.hours and after.cents == r.cents and
    sweepProvider(after) == after and ((owned and not(gone)) implies not(sweepProvider(r).listed))
```

### The sweeper can delete a container nobody came back to

```quint
pure def sometimesSweptAway(c: Container): bool = c.phase == Destroyed and c.swept
```

### Cleanup can save a member the cost of a container nobody came back to

```quint
pure def sometimesCleanupSaved(c: Container): bool = c.phase == Hibernated and c.sleptBySweeper and c.saved > 0
```
