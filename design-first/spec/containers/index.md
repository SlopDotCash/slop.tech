# Containers

One cloud container's life: the box an agent, a check or a build works in.
No member ever provisions one; a project gets them when work arrives and
loses them when it stops. The spare a project keeps warm for its next thread
is in [Pool](./pool.md). Times are whole seconds. On screen a container is
a machine, listed in Project settings › Machines.
Why: [PRD, Containers](../product/prd.md#containers).

## Story: Start working in seconds

> As a builder, I want the container my agent works in to be ready in
> seconds, with my project's dependencies and caches already restored, so
> that I never wait for an install.

### A container is cold, provisioning, ready, busy, hibernated or destroyed

It also knows whether its cache was restored, how long it has sat ready with
nothing to do, how long it has slept, how many runs it has taken, whether the
sweeper put it to sleep or deleted it, how many seconds of sleep the sweeper
has saved, whether its project is stopped, whether it was stopped at once,
whether it is its project's [spare for the next thread](./pool.md), and how
many of its outbound requests were let through or refused. Nobody pays by the
second for a container: what work costs a person is counted in calls, in
[billing](../billing/index.md). A project is stopped at once while its team is
[suspended](../identity/index.md#suspending-an-account-stops-its-work-and-nothing-new-starts-until-it-is-reinstated)
and once it is
[deleted](../projects/index.md#only-the-owner-deletes-an-active-project-which-stops-everything-it-runs-and-takes-its-app-offline-at-once).
Every step is the platform's own: provisioning, restoring, stopping, the
passing of time, the sweeper, and putting a container to sleep at the end of
its lease; runs start and end with the work.

```quint
type Phase = Cold | Provisioning | Ready | Busy | Hibernated | Destroyed
type Destination = PackageSource | GatewayProxy | OtherHost
type Container = {
  phase: Phase, restored: bool, idle: int, asleep: int, runs: int,
  sleptBySweeper: bool, swept: bool, saved: int, stopped: bool, halted: bool, spare: bool,
  snapshotLive: bool, snapshotUnused: int, snapshotsSwept: int,
  outboundAllowed: int, outboundRefused: int, refusalLogged: bool
}

pure val initial: Container = {
  phase: Cold, restored: false, idle: 0, asleep: 0, runs: 0,
  sleptBySweeper: false, swept: false, saved: 0, stopped: false, halted: false, spare: false,
  snapshotLive: false, snapshotUnused: 0, snapshotsSwept: 0,
  outboundAllowed: 0, outboundRefused: 0, refusalLogged: false
}
```

### A cold container is provisioned while its project is not stopped, and is ready once its cache is restored

```quint
pure def canProvision(c: Container): bool = c.phase == Cold and not(c.stopped)
pure def provision(c: Container): Container = { ...c, phase: Provisioning, snapshotUnused: 0 }

pure def canRestore(c: Container): bool = c.phase == Provisioning
pure def restore(c: Container): Container = { ...c, phase: Ready, restored: true, snapshotUnused: 0 }
```

### Only a ready container of a project that is not stopped takes a run, and gives it back when the run ends

A run that takes the project's spare makes it the thread's own container, so
it is no longer the spare.

```quint
pure def canStartRun(c: Container): bool = c.phase == Ready and not(c.stopped)
pure def startRun(c: Container): Container = { ...c, phase: Busy, idle: 0, runs: c.runs + 1, spare: false }

pure def canEndRun(c: Container): bool = c.phase == Busy
pure def endRun(c: Container): Container = { ...c, phase: Ready, idle: 0 }
```

### A container that can work has its cache restored

```quint
pure def alwaysWorkingIsRestored(c: Container): bool =
  (c.phase == Ready or c.phase == Busy or c.phase == Hibernated) implies c.restored
```

### A container that work asks for is provisioned without anyone asking

Provisioning is the platform's own step: unless the platform destroys it
first, or its project is stopped, a cold container does not stay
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

Suspending or reinstating the team, and deleting or restoring the project
set it; nobody sets it by hand. Both stop it at once, so a project stopped
at once is stopped. Stopping it at once puts its busy and ready container to
sleep in the same step, ending any run on it, and sends one still being
provisioned back to cold; a stop that is not at once changes no container by
itself.
Stopping the project in any way takes its spare, as
[Pool](./pool.md#stopping-a-project-takes-its-spare-at-once) says: the
container is then an ordinary one of a stopped project.

```quint
pure def canSetStopped(c: Container, stopped: bool, halted: bool): bool =
  (stopped != c.stopped or halted != c.halted) and (halted implies stopped)
pure def setStopped(c: Container, stopped: bool, halted: bool): Container =
  val spare = if (stopped) false else c.spare
  if (halted and (c.phase == Busy or c.phase == Ready))
    { ...c, stopped: stopped, halted: halted, phase: Hibernated, asleep: 0, sleptBySweeper: false, spare: spare }
  else if (halted and c.phase == Provisioning)
    { ...c, stopped: stopped, halted: halted, phase: Cold, spare: spare }
  else { ...c, stopped: stopped, halted: halted, spare: spare }
```

### Suspending the organization or deleting the project stops its containers at once

While its team is suspended or once it is deleted, none of its containers is
awake or being provisioned.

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
run. Suspension and deletion stop a run at once, as above.

```quint
pure def stepNothingStartsWhileStopped(before: Container, after: Container): bool =
  before.stopped implies
    not((before.phase == Cold and after.phase == Provisioning) or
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

## Story: Clean up after me

> As a builder, I want idle containers put to sleep and forgotten ones
> deleted without my asking, so that I never manage infrastructure.

Nobody manages a machine by hand: the platform puts a container to sleep at
the end of its lease, wakes one when work arrives and deletes one it no
longer needs, and the sweeper does the rest. The spare leaves only when a
thread takes it, when the sweeper puts it to sleep at the idle limit, or
when its project is stopped, as [Pool](./pool.md) says. What the daily sweep
finds at a provider that no record owns is shown only to staff, in Staff
console › Cleanup.

### A container idles for at most ten minutes, sleeps for at most seven days, and an unused snapshot is kept for fourteen days

```quint
pure val idleLimit = 600
pure val retention = 604800
pure val snapshotRetention = 1209600
pure val secondsValues = Set(1, 240, 600, 604800, 1209600)
```

### Time passing counts a ready container's idle time up to the idle limit and a sleeping one's sleep up to the retention

A container the sweeper put to sleep also adds every second it sleeps to
what the sweeper has saved. Time does not pass for a container that is
cold, provisioning or destroyed, and a busy one counts nothing.

```quint
pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def canElapse(c: Container, seconds: int): bool =
  seconds > 0 and (c.phase == Ready or c.phase == Busy or c.phase == Hibernated)

pure def elapse(c: Container, seconds: int): Container =
  if (c.phase == Busy) c
  else if (c.phase == Ready) { ...c, idle: c.idle + atMost(seconds, idleLimit - c.idle) }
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

### A ready container other than the spare can be put to sleep at any time, and woken while its project is not stopped; the sweeper only at the idle limit

`hibernate` and `wake` are the platform's events and `sleepIdle` the
sweeper's, which records that the sweeper put the container to sleep. The sweeper puts
the spare to sleep at the idle limit like any other container, and it is
then no longer the spare. Waking brings the container back ready, with its
cache, and starts its idle time and its sleep again. Waking waits while the
project is stopped.

```quint
pure def canHibernate(c: Container): bool = c.phase == Ready and not(c.spare)
pure def hibernate(c: Container): Container =
  { ...c, phase: Hibernated, asleep: 0, sleptBySweeper: false }

pure def canSleepIdle(c: Container): bool = c.phase == Ready and c.idle >= idleLimit
pure def sleepIdle(c: Container): Container =
  { ...c, phase: Hibernated, asleep: 0, sleptBySweeper: true, spare: false }

pure def canWake(c: Container): bool = c.phase == Hibernated and not(c.stopped)
pure def wake(c: Container): Container =
  { ...c, phase: Ready, idle: 0, asleep: 0, sleptBySweeper: false }
```

### A container that is not busy and not the spare can be destroyed, unless the team is suspended or the project deleted; the sweeper only one left asleep seven days

`destroy` is the platform's event and `sweep` the sweeper's, which records
that the sweeper deleted the container.

```quint
pure def canDestroy(c: Container): bool =
  c.phase != Destroyed and c.phase != Busy and not(c.spare) and not(c.halted)
pure def destroy(c: Container): Container = { ...c, phase: Destroyed }

pure def canSweep(c: Container): bool = c.phase == Hibernated and c.asleep >= retention
pure def sweep(c: Container): Container = { ...c, phase: Destroyed, swept: true }
```

### The platform makes a cold container the spare only while its project is not stopped

Warming the spare is the platform's own step, as
[Pool](./pool.md#an-active-project-with-no-spare-gets-one) says; no member
makes one.

```quint
pure def canMakeSpare(c: Container): bool = c.phase == Cold and not(c.stopped) and not(c.spare)
pure def makeSpare(c: Container): Container = { ...c, spare: true }
```

### The spare is never asleep, and its project is not stopped

So "Wake" never applies to it.

```quint
pure def alwaysSpareIsAwakeOrComing(c: Container): bool =
  c.spare implies
    (not(c.stopped) and (c.phase == Cold or c.phase == Provisioning or c.phase == Ready))
```

### No member puts the spare to sleep or deletes it

```quint
pure def lawMembersLeaveTheSpareAlone(c: Container): bool =
  c.spare implies not(canHibernate(c) or canDestroy(c))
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
pure def lawNothingDeletedWhileHalted(c: Container): bool =
  c.halted implies not(canDestroy(c))
```

### A run is never hibernated or destroyed under the agent doing it, unless the organization is suspended or the project deleted

Neither cleanup nor any other step puts a busy container to sleep or deletes it:
it leaves Busy only when its run ends, or when suspending the organization
or deleting the project stops it at once.

```quint
pure def stepBusyIsNotInterrupted(before: Container, after: Container): bool =
  (before.phase == Busy and not(after.halted)) implies (after.phase == Busy or after.phase == Ready)
```

### A container at its idle limit is put to sleep

The sweeper does not leave it ready: the next thing that happens to it is a
run, sleep or its end. A member need do nothing.

```quint
pure def leadsToReclaimed(c: Container, later: Container): bool =
  (c.phase == Ready and c.idle >= idleLimit) implies (later.phase != Ready or later.idle < idleLimit)

pure val fair_sleepIdle = "weak"
```

### A container that has slept through the retention is deleted

The sweeper does not leave it asleep: unless the platform wakes it or
destroys it first, the sweeper deletes it.

```quint
pure def leadsToSwept(c: Container, later: Container): bool =
  (c.phase == Hibernated and c.asleep >= retention) implies later.phase != Hibernated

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
after the sweeper, not the platform's other steps, put it to sleep: waking it ends the saving
and keeps what was saved, so only a sleeping or deleted container is marked
as put to sleep by the sweeper. Deleting a sleeping container saves nothing
more. Staff see these seconds summed over the month as what cleanup saved.

```quint
pure def stepSavedOnlyWhileSleptBySweeper(before: Container, after: Container): bool =
  after.saved >= before.saved and
    (after.saved > before.saved implies (before.phase == Hibernated and before.sleptBySweeper))

pure def alwaysSleptBySweeperIsAsleepOrGone(c: Container): bool =
  c.saved >= 0 and (c.sleptBySweeper implies (c.phase == Hibernated or c.phase == Destroyed))
```

### Each day a sweep stops what no record has owned for 24 hours at a provider and lists it for staff with its cost so far

A provider resource that no slop.tech record owns, such as a machine left
running at a provider after its project was deleted, is stopped by the daily
sweep once it has gone unowned 24 hours, and listed in Staff console ›
Cleanup with its provider, its age in hours and what it has cost so far, for
staff to delete at the provider. Its age counts the hours since a record
last owned it, or since it was made if none ever did, so a resource whose
record is not yet written is left alone. The sweep never stops or lists a
resource a record owns or one unowned for less than 24 hours, and changes no
resource's provider, age or cost.

```quint
type AtProvider = { provider: str, owned: bool, running: bool, hours: int, cents: int, listed: bool }

pure val unownedSweepHours = 24

pure def sweepProvider(r: AtProvider): AtProvider =
  if (r.owned or r.hours < unownedSweepHours) r else { ...r, running: false, listed: true }

pure def lawSweepStopsOnlyTheUnowned(provider: str, owned: bool, running: bool, hours: int, cents: int): bool =
  val after = sweepProvider({ provider: provider, owned: owned, running: running, hours: hours, cents: cents, listed: false })
  val kept = owned or hours < unownedSweepHours
  after.running == (running and kept) and after.listed == not(kept) and
    after.provider == provider and after.hours == hours and after.cents == cents
```

### The sweeper can delete a container nobody came back to

```quint
pure def sometimesSweptAway(c: Container): bool = c.phase == Destroyed and c.swept
```

### Cleanup can save the cost of a container nobody came back to

```quint
pure def sometimesCleanupSaved(c: Container): bool = c.phase == Hibernated and c.sleptBySweeper and c.saved > 0
```

### A project snapshot goes away after 14 days unused, and never sooner

The platform requests a project snapshot from a restored container so future
containers start in seconds. Only a provider confirmation that the named
snapshot is ready and came from the requested machine makes it live. A missing
machine or failed save leaves the request open to a new attempt. Provisioning
or restoring resets the unused timer. Once a live snapshot sits unused for 14
days (`snapshotRetention`), the sweeper deletes it.

```quint
pure def canSaveSnapshot(c: Container): bool =
  c.restored and not(c.snapshotLive) and (c.phase == Ready or c.phase == Hibernated)
pure def saveSnapshot(c: Container): Container = c

pure def canSnapshotSaved(c: Container): bool = c.restored and not(c.snapshotLive)
pure def snapshotSaved(c: Container): Container = { ...c, snapshotLive: true, snapshotUnused: 0 }

pure def stepOnlyConfirmedSnapshotBecomesLive(before: Container, via: str, after: Container): bool =
  (not(before.snapshotLive) and after.snapshotLive) implies via == "snapshotSaved"

pure def canAgeSnapshot(c: Container, seconds: int): bool = c.snapshotLive and seconds > 0
pure def ageSnapshot(c: Container, seconds: int): Container =
  { ...c, snapshotUnused: atMost(c.snapshotUnused + seconds, snapshotRetention) }

pure def canSweepSnapshot(c: Container): bool = c.snapshotLive and c.snapshotUnused >= snapshotRetention
pure def sweepSnapshot(c: Container): Container =
  { ...c, snapshotLive: false, snapshotUnused: 0, snapshotsSwept: c.snapshotsSwept + 1 }

pure def alwaysSnapshotWithinRetention(c: Container): bool =
  0 <= c.snapshotUnused and c.snapshotUnused <= snapshotRetention and c.snapshotsSwept >= 0 and
  (not(c.snapshotLive) implies c.snapshotUnused == 0)

pure def stepSnapshotDeletedOnlyAfterFourteenDays(before: Container, via: str, after: Container): bool =
  (before.snapshotLive and not(after.snapshotLive)) implies
    (via == "sweepSnapshot" and before.snapshotUnused >= snapshotRetention)

pure def leadsToSnapshotSwept(c: Container, later: Container): bool =
  (c.snapshotLive and c.snapshotUnused >= snapshotRetention) implies
    (not(later.snapshotLive) or later.snapshotUnused < snapshotRetention)

pure val fair_sweepSnapshot = "weak"

pure def sometimesSnapshotSwept(c: Container): bool = not(c.snapshotLive) and c.snapshotsSwept > 0

pure val eval_witness_sometimesSnapshotSwept = (
  "provision", "restore", "saveSnapshot", "snapshotSaved", ("ageSnapshot", 1209600), "sweepSnapshot"
)
```

### A machine reaches only package sources and the gateway proxy, and a refused request logs its reason

Package sources are the registries a build installs from. The gateway proxy
is the one way a machine reaches a model, so every call is recorded. Any
other host is refused, and the reason is written to the command's log.

```quint
pure def outboundPermitted(dest: Destination): bool = dest == PackageSource or dest == GatewayProxy

pure def canRequestOutbound(c: Container, dest: Destination): bool = c.phase == Ready or c.phase == Busy
pure def requestOutbound(c: Container, dest: Destination): Container =
  if (outboundPermitted(dest)) { ...c, outboundAllowed: c.outboundAllowed + 1 }
  else { ...c, outboundRefused: c.outboundRefused + 1, refusalLogged: true }

pure def lawAMachineReachesOnlyPackageSourcesAndTheGateway(dest: Destination): bool =
  outboundPermitted(dest) iff (dest == PackageSource or dest == GatewayProxy)

pure def alwaysOutboundCountsSound(c: Container): bool =
  c.outboundAllowed >= 0 and c.outboundRefused >= 0 and (c.outboundRefused > 0 implies c.refusalLogged)

pure def stepRefusedOutboundAlwaysLogsReason(before: Container, after: Container): bool =
  (after.outboundRefused > before.outboundRefused implies after.refusalLogged) and
  (before.refusalLogged implies after.refusalLogged)

pure def sometimesOutboundRefused(c: Container): bool = c.outboundRefused > 0 and c.refusalLogged
pure def sometimesOutboundAllowed(c: Container): bool = c.outboundAllowed > 0

pure val eval_witness_sometimesOutboundRefused = ("provision", "restore", ("requestOutbound", OtherHost))
pure val eval_witness_sometimesOutboundAllowed = ("provision", "restore", ("requestOutbound", GatewayProxy))
```

## Story: Wire and tool bindings for containers

> As the control plane, I want containers' cross-area wires and external tools
> declared beside its machine, so that stops and machine controls are checked
> against the spec.

### Containers declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val acceptIdentityStopContainers: W::Wire = {
  name: "identityStopContainers", side: W::Accept, from: "identity",
  after: Set("suspend", "reinstate"),
  to: "containers", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsStopContainers: W::Wire = {
  name: "projectsStopContainers", side: W::Accept, from: "projects",
  after: Set("remove", "removeWithOrganization", "restore"),
  to: "containers", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}

pure val toolReadContainer: T::Tool = {
  name: "readContainer", fullName: "containers_readContainer", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Run), machine: reflected
}
pure val toolSaveSnapshot: T::Tool = {
  name: "saveSnapshot", fullName: "containers_saveSnapshot", does: T::Sends("saveSnapshot"),
  as: Set(), needs: "Build",
  surfaces: Set(T::Web), machine: reflected
}
```
