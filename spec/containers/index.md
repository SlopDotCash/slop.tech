# Containers

One cloud container's life: the box an agent, a check or a build works in.
No member ever provisions one; a project gets them when work arrives and
loses them when it stops. The spare a project keeps warm for its next thread
is in [Pool](./pool.md). Times are whole seconds. On screen a container is
a machine, listed in Project settings › Machines.
Why: [PRD, Containers](../product/prd.md#containers).

For a managed workspace each queued build carries its requester's current
builder membership. A person who leaves and rejoins receives a different
membership. Neither a fresh login nor a new membership can resume their
old operation. Losing builder access revokes the operation and stops its
own sandbox. Provisioning, running a command, reading a build and publishing
its result all require the original membership. Cleanup remains possible
without a lease. A retry may recover a sandbox only from its recorded
provider ID or a matching reservation with the same private creation marker.

An editor, a source operation (including an export), a standalone check, a
personal cloud box and a spare each have a Boat sandbox ID. Before starting
one, Slop verifies that the workspace and project may pay for it. Slop keeps
the sandbox ID, paying project and lifetime across restarts. Each minute the
scheduler takes a bounded batch of overdue meters and a separate batch of
routine readings at the same cutoff. Overdue work goes first. In each batch
the least recently checked meters go first, so one failed stop or receipt
does not keep other machines waiting. Closing the sandbox stops it, saves Boat's
cumulative usage before deletion and retries any missing acknowledgement.
The [wallet](../billing/index.md#internal-usage-receipts-debit-only-the-new-work-once)
takes only the increase since the last reading. A leased revision uses its
existing container meter throughout.

Long checks renew the same lease across deliveries. Save only the completed
durations and the provider's process number with the original revision.
When a start acknowledgement is lost, find the command in this sandbox by
its revision, stage and command digest before attempting another start.
An active process is still running. A missing, mismatched or lost process
is never a pass. Confirm the final exit status before using its output.
Recheck the original membership before and after every delivery and close
the sandbox on cancellation, failure or completion.
For a revision, publish only its run key and current step as progress.
Show checkout while preparing the source and collection after the command
ends. During a command, derive the step from its preceding durations.
The verifier runs the model through exploration together. During this
command only, refine the step from its latest recognized activity.
Show one active phase while checks overlap. If the activity is missing
or unknown, keep the general verification step. Activity cannot skip a
stage, publish a result or supply a duration. Packaging starts only
after all nine earlier stages. Keep provider identifiers,
commands and output out of the revision progress feed.
If a lease expires or the project halts while a check is in progress,
send one interrupted result for the pending revision and remove its
machine. Late results cannot replace the interruption. A restart while
the lease is still active continues observing the existing command.

## Story: Start working in seconds

> As a builder, I want the container my agent works in to be ready in
> seconds, with my project's dependencies and caches already restored, so
> that I never wait for an install.

A sandbox can accept commands when Boat reports ready, idle or running.
Checks, source operations and editor jobs recognize those states both at
creation and when polling the reserved machine. A provisioning machine
must wait. A stopped machine cannot serve a command. This provider status
does not replace membership, lease or billing checks.

### A container is cold, provisioning, ready, busy, hibernated or destroyed

It also knows whether its cache was restored, how long it has sat ready with
nothing to do, how long it has slept, how many seconds were billed for it
and how many of those were charged, how many runs it has taken, whether the
sweeper put it to sleep or deleted it, how many seconds of sleep the sweeper
has saved, whether its
project is stopped, whether it was stopped at once, and whether it is its
project's [spare for the next thread](./pool.md). A project is stopped
while it is
[paused](../billing/index.md#a-projects-builds-and-previews-are-paused-exactly-when-its-own-spend-has-reached-its-own-cap-or-everyones-are)
at its own cap or the organization's, by an empty wallet or by a declined
plan; it is stopped at once
while its organization is
[suspended](../identity/index.md#suspending-an-organization-stops-its-sessions-containers-and-cloud-boxes-and-nothing-new-starts-until-it-is-reinstated)
and once it is
[deleted](../projects/index.md#an-owner-or-admin-deletes-an-active-project-which-stops-everything-it-runs-at-once-and-keeps-its-repository-its-data-and-its-mirror-setting). A member who may build and the sweeper act on it through
events of their own; provisioning, restoring, stopping and the passing of
time are the platform's own, and runs start and end with the work. A member may build when their role may
Build in
[identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else):
an Owner, an Admin or a Developer, and not a Billing member or a Reviewer.

```quint
type Role = Owner | Admin | Developer | Billing | Reviewer
type Phase = Cold | Provisioning | Ready | Busy | Hibernated | Destroyed
type Destination = PackageRegistry | GitHub | AgentVendor | OtherHost
type RevisionStep = Install | Generate | Verify | Package | Models | Simulation | Types | Proofs | Tests | Stories | Browser | Review | Replay
pure def revisionStep(completed: int): RevisionStep =
  if (completed == 0) Install
  else if (completed == 1) Generate
  else if (completed == 9) Package
  else Verify

pure def activeRevisionStep(completed: int, observed: RevisionStep): RevisionStep =
  if (completed == 2 and observed != Install and observed != Generate and observed != Package) observed
  else revisionStep(completed)

pure def lawActivityCannotAdvanceBuild(completed: int, observed: RevisionStep): bool =
  ((activeRevisionStep(completed, observed) == Package) == (completed == 9)) and
  (activeRevisionStep(completed, observed) != revisionStep(completed) implies completed == 2)

pure def lawPackageAfterVerification(completed: int): bool =
  (revisionStep(completed) == Package) == (completed == 9)

type Container = {
  phase: Phase, restored: bool, idle: int, asleep: int, billed: int, charged: int, runs: int,
  sleptBySweeper: bool, swept: bool, saved: int, stopped: bool, halted: bool, spare: bool,
  pausedBusy: int, pauseCutOffs: int,
  snapshotLive: bool, snapshotUnused: int, snapshotsSwept: int,
  onTrial: bool, outboundAllowed: int, outboundRefused: int, refusalLogged: bool
}

pure val initial: Container = {
  phase: Cold, restored: false, idle: 0, asleep: 0, billed: 0, charged: 0, runs: 0,
  sleptBySweeper: false, swept: false, saved: 0, stopped: false, halted: false, spare: false,
  pausedBusy: 0, pauseCutOffs: 0,
  snapshotLive: false, snapshotUnused: 0, snapshotsSwept: 0,
  onTrial: false, outboundAllowed: 0, outboundRefused: 0, refusalLogged: false
}

pure def mayBuild(who: Role): bool = who == Owner or who == Admin or who == Developer
```

### A cold container is provisioned while its project is not stopped, and is ready once its cache is restored

Boat accepts commands when its sandbox reports `ready`, `idle` or `running`.
The editor, verifier and repository tools use those same states to start
setup. A successful machine start alone never counts as a passed check.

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
pure def endRun(c: Container): Container = { ...c, phase: Ready, idle: 0, pausedBusy: 0 }
```

### A container that is cold or being provisioned has never been ready

It has taken no run, idled and saved nothing, so it starts new.

```quint
pure def alwaysNotYetReadyIsNew(c: Container): bool =
  (c.phase == Cold or c.phase == Provisioning) implies
    (not(c.restored) and c.runs == 0 and c.idle == 0 and c.saved == 0)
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
still being provisioned back to cold; a pause changes no container by itself.
Stopping the project in any way takes its spare, as
[Pool](./pool.md#stopping-a-project-takes-its-spare-at-once) says: the
container is then an ordinary one of a stopped project.

```quint
pure def canSetStopped(c: Container, stopped: bool, halted: bool): bool =
  (stopped != c.stopped or halted != c.halted) and (halted implies stopped)
pure def setStopped(c: Container, stopped: bool, halted: bool): Container =
  val spare = if (stopped) false else c.spare
  if (halted and (c.phase == Busy or c.phase == Ready))
    { ...c, stopped: stopped, halted: halted, phase: Hibernated, asleep: 0, sleptBySweeper: false, spare: spare, pausedBusy: 0 }
  else if (halted and c.phase == Provisioning)
    { ...c, stopped: stopped, halted: halted, phase: Cold, spare: spare, pausedBusy: 0 }
  else { ...c, stopped: stopped, halted: halted, spare: spare, pausedBusy: if (stopped) c.pausedBusy else 0 }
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
run. A pause at a cap, by an empty wallet or by a declined plan does not cut
off a stage already running; how long such a stage may finish is Later in
the PRD. The seconds such a stage works on after the pause are billed on its
container but charged nothing, as
[billing charges no building while builds are paused](../billing/index.md#a-charge-is-never-more-than-the-providers-price-plus-its-markup-and-is-taken-from-trial-credit-first-then-included-usage-then-the-balance)
and what is not charged then is not owed later. Suspension and deletion stop
a run at once, as above.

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

### An idle container is billed for at most ten minutes, a paused run finishes within ten minutes, a sleeping container is kept for seven days, and an unused snapshot for fourteen days

```quint
pure val idleLimit = 600
pure val pauseGrace = 600
pure val retention = 604800
pure val snapshotRetention = 1209600
pure val secondsValues = Set(1, 240, 600, 604800, 1209600)
```

### Time passing bills a busy container in full, a paused busy container up to ten minutes of finishing grace, and an idle one up to the idle limit

The seconds billed are also charged while the container's project is not
stopped, and are charged nothing while it is. When a project pauses while a
container is busy, the running stage has up to ten minutes to finish; its
seconds in that grace period are counted on the container and charged nothing.
A sleeping container counts how long it has slept, up to the retention, and is
billed nothing; one the sweeper put to sleep also adds every second to what the
sweeper has saved. Time does not pass for a container that is cold,
provisioning or destroyed.

```quint
pure def atMost(a: int, b: int): int = if (a < b) a else b

pure def chargedFor(c: Container, seconds: int): int = if (c.stopped) 0 else seconds

pure def canElapse(c: Container, seconds: int): bool =
  seconds > 0 and (c.phase == Ready or c.phase == Busy or c.phase == Hibernated)

pure def elapse(c: Container, seconds: int): Container =
  val counted = atMost(seconds, idleLimit - c.idle)
  val grace = atMost(seconds, pauseGrace - c.pausedBusy)
  if (c.phase == Busy and c.stopped)
    { ...c, pausedBusy: c.pausedBusy + grace, billed: c.billed + grace }
  else if (c.phase == Busy) { ...c, billed: c.billed + seconds, charged: c.charged + seconds }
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

## Story: Clean up after me

> As a builder, I want idle containers put to sleep and forgotten ones
> deleted without my asking, so that I never manage infrastructure.

On screen a member who may build puts a ready machine to sleep with "Sleep
now", wakes a sleeping one with "Wake" and destroys one with "Delete", all on
its row in Project settings › Machines; "Delete" is not shown on a busy
machine, and none of the three is shown to a member who may not build, such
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
console › Cleanup.

### A member who may build can put a ready container other than the spare to sleep at any time, and wake it while its project is not stopped; the sweeper only at the idle limit

`hibernate` and `wake` are a member's events and `sleepIdle` the sweeper's,
which records that the sweeper put the container to sleep. The sweeper puts
the spare to sleep at the idle limit like any other container, and it is
then no longer the spare. Waking brings the container back ready, with its
cache, and starts its idle time and its sleep again. Waking starts billing,
so it waits while the project is stopped.

```quint
pure def canHibernate(c: Container, by: Role): bool = mayBuild(by) and c.phase == Ready and not(c.spare)
pure def hibernate(c: Container, by: Role): Container =
  { ...c, phase: Hibernated, asleep: 0, sleptBySweeper: false }

pure def canSleepIdle(c: Container): bool = c.phase == Ready and c.idle >= idleLimit
pure def sleepIdle(c: Container): Container =
  { ...c, phase: Hibernated, asleep: 0, sleptBySweeper: true, spare: false }

pure def canWake(c: Container, by: Role): bool = mayBuild(by) and c.phase == Hibernated and not(c.stopped)
pure def wake(c: Container, by: Role): Container =
  { ...c, phase: Ready, idle: 0, asleep: 0, sleptBySweeper: false }
```

### A member who may build can destroy a container that is not busy and not the spare, unless the organization is suspended or the project deleted; the sweeper only one left asleep seven days

`destroy` is a member's event and `sweep` the sweeper's, which records that
the sweeper deleted the container.

```quint
pure def canDestroy(c: Container, by: Role): bool =
  mayBuild(by) and c.phase != Destroyed and c.phase != Busy and not(c.spare) and not(c.halted)
pure def destroy(c: Container, by: Role): Container = { ...c, phase: Destroyed }

pure def canSweep(c: Container): bool = c.phase == Hibernated and c.asleep >= retention
pure def sweep(c: Container): Container = { ...c, phase: Destroyed, swept: true }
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

The sweeper does not leave it asleep: unless a member who may build wakes it
or destroys it first, the sweeper deletes it.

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

### Cleanup can save a member the cost of a container nobody came back to

```quint
pure def sometimesCleanupSaved(c: Container): bool = c.phase == Hibernated and c.sleptBySweeper and c.saved > 0
```

### A stage still running when its project pauses finishes within 10 minutes or is ended, charged nothing

While a project is paused, a busy container accrues at most ten minutes of
finishing grace (`pauseGrace`), billed on the container and charged nothing.
Once ten minutes pass without the run finishing on its own, the platform ends
the run so the container becomes ready and is then put to sleep.

```quint
pure def canCutOffPausedRun(c: Container): bool =
  c.phase == Busy and c.stopped and c.pausedBusy >= pauseGrace
pure def cutOffPausedRun(c: Container): Container =
  { ...c, phase: Ready, idle: 0, pausedBusy: 0, pauseCutOffs: c.pauseCutOffs + 1 }

pure def alwaysPauseGraceWithinTenMinutes(c: Container): bool =
  0 <= c.pausedBusy and c.pausedBusy <= pauseGrace and c.pauseCutOffs >= 0 and
  ((c.phase != Busy or not(c.stopped)) implies c.pausedBusy == 0)

pure def stepPausedBusyBilledWithinGrace(before: Container, after: Container): bool =
  (before.phase == Busy and before.stopped) implies
    (after.billed - before.billed <= pauseGrace - before.pausedBusy and after.charged == before.charged)

pure def leadsToPausedRunEnds(c: Container, later: Container): bool =
  (c.phase == Busy and c.stopped and c.pausedBusy >= pauseGrace) implies
    (later.phase != Busy or not(later.stopped))

pure val fair_cutOffPausedRun = "weak"

pure def sometimesPausedRunCutOffAtTenMinutes(c: Container): bool = c.pauseCutOffs > 0

pure val eval_witness_sometimesPausedRunCutOffAtTenMinutes = (
  ("provision", Developer), ("restore", Developer), ("startRun", Developer),
  ("setStopped", true, false, Developer), ("elapse", 600, Developer), ("cutOffPausedRun", Developer)
)
```

### A project snapshot goes away after 14 days unused, and never sooner

The platform requests a project snapshot from a restored container so future
containers start in seconds. Only a provider confirmation that the named
snapshot is ready and came from the requested machine makes it live. A missing
machine or failed save leaves the request open to a new attempt. Provisioning
or restoring resets the unused timer. Once a live snapshot sits unused for 14
days (`snapshotRetention`), the sweeper deletes it. Check the snapshot name
and source machine against the reservation before deleting. A different
source owns its snapshot even if it reused the name. Confirm the provider
reports the snapshot missing after deletion. An ambiguous response retries
the check without assuming the name is free.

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
  ("provision", Developer), ("restore", Developer), ("saveSnapshot", Developer),
  ("snapshotSaved", Owner), ("ageSnapshot", 1209600, Developer), ("sweepSnapshot", Developer)
)
```

### On a trial, a container's outbound traffic reaches only package registries, GitHub and the agent vendors' APIs, and a refused request logs its reason

While an organization is on a trial, its containers reach only package
registries, GitHub and the agent vendors' APIs; any other outbound host is
refused and its reason is written to the command's log. Once off trial,
outbound requests are allowed.

```quint
pure def trialAllowed(dest: Destination): bool =
  dest == PackageRegistry or dest == GitHub or dest == AgentVendor

pure def outboundPermitted(onTrial: bool, dest: Destination): bool =
  not(onTrial) or trialAllowed(dest)

pure def canSetTrial(c: Container, onTrial: bool): bool = onTrial != c.onTrial
pure def setTrial(c: Container, onTrial: bool): Container = { ...c, onTrial: onTrial }

pure def canRequestOutbound(c: Container, dest: Destination): bool = awake(c)
pure def requestOutbound(c: Container, dest: Destination): Container =
  if (outboundPermitted(c.onTrial, dest)) { ...c, outboundAllowed: c.outboundAllowed + 1 }
  else { ...c, outboundRefused: c.outboundRefused + 1, refusalLogged: true }

pure def lawTrialOutboundAllowlist(dest: Destination): bool =
  outboundPermitted(true, dest) iff (dest == PackageRegistry or dest == GitHub or dest == AgentVendor)

pure def alwaysOutboundCountsSound(c: Container): bool =
  c.outboundAllowed >= 0 and c.outboundRefused >= 0 and (c.outboundRefused > 0 implies c.refusalLogged)

pure def stepRefusedOutboundAlwaysLogsReason(before: Container, after: Container): bool =
  (after.outboundRefused > before.outboundRefused implies (before.onTrial and after.refusalLogged)) and
  (before.refusalLogged implies after.refusalLogged)

pure def sometimesTrialOutboundRefused(c: Container): bool =
  c.onTrial and c.outboundRefused > 0 and c.refusalLogged

pure def sometimesTrialOutboundAllowed(c: Container): bool =
  c.onTrial and c.outboundAllowed > 0

pure val eval_witness_sometimesTrialOutboundRefused = (
  ("setTrial", true, Developer), ("provision", Developer), ("restore", Developer),
  ("requestOutbound", OtherHost, Developer)
)
pure val eval_witness_sometimesTrialOutboundAllowed = (
  ("setTrial", true, Developer), ("provision", Developer), ("restore", Developer),
  ("requestOutbound", PackageRegistry, Developer)
)
```

## Story: Wire and tool bindings for containers

> As the control plane, I want containers' cross-area wires and external tools
> declared beside its machine, so that billing stops, usage charges and machine
> controls are checked against the spec.

A signed Boat notice can update only the ordinary container that still owns
that sandbox. Its organization, project and container labels select the
destination. When Boat sends only a sandbox ID and container name, Slop
checks the labels on that same live sandbox. Conflicting identities, late
notices from a replaced sandbox and duplicate deliveries have no effect.
Leased checks manage their own lifecycle. A notice cannot complete a check,
start a second meter or count a blocked request as allowed.
A cancelled check stops only its assigned container. A stop that arrives
before dispatch prevents startup. If setup is already in flight, dispose of
any machine that returns without starting verification. Stop polling and
release an active machine as soon as its cancellation arrives.

### Containers declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitContainersChargeBilling: W::Wire = {
  name: "containersChargeBilling", side: W::Emit, from: "containers",
  after: Set("elapse"), to: "billing",
  does: "chargeMachine", as: "Staff", onRefused: W::Absorb, machine: reflected
}

pure val acceptChecksBuildRevision: W::Wire = {
  name: "checksBuildRevision", side: W::Accept, from: "checks",
  after: Set("arrive"), to: "containers",
  does: "provision", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptChecksStopRevision: W::Wire = {
  name: "checksStopRevision", side: W::Accept, from: "checks",
  after: Set("supersede", "stopWithItsWork", "pauseRun"), to: "containers",
  does: "setStopped", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitContainersReportRevisionChecks: W::Wire = {
  name: "containersReportRevisionChecks", side: W::Emit, from: "containers",
  after: Set("endRun", "destroy", "setStopped", "sleepStopped"), to: "checks",
  does: "reportRevisionChecks", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityStopContainers: W::Wire = {
  name: "identityStopContainers", side: W::Accept, from: "identity",
  after: Set("suspend", "reinstate", "closeOrganization", "closeDormant", "restore"),
  to: "containers", does: "setStopped", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingStopContainers: W::Wire = {
  name: "billingStopContainers", side: W::Accept, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "containers", does: "setStopped", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingTrialContainers: W::Wire = {
  name: "billingTrialContainers", side: W::Accept, from: "billing",
  after: Set("makeOrganization", "passDays", "charge", "chargeMachine", "chargeDevice", "settleUsage", "topUp", "creditCheckout", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "expirePlan"),
  to: "containers", does: "setTrial", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsStopContainers: W::Wire = {
  name: "projectsStopContainers", side: W::Accept, from: "projects",
  after: Set("remove", "removeWithOrganization", "deleteStoppedProduction", "restore", "restoreWithOrganization"),
  to: "containers", does: "setStopped", as: "Owner", onRefused: W::Drop, machine: reflected
}

pure val toolReadContainer: T::Tool = {
  name: "readContainer", fullName: "containers_readContainer", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolHibernateContainer: T::Tool = {
  name: "hibernate", fullName: "containers_hibernate", does: T::Sends("hibernate"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolWakeContainer: T::Tool = {
  name: "wake", fullName: "containers_wake", does: T::Sends("wake"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolDestroyContainer: T::Tool = {
  name: "destroy", fullName: "containers_destroy", does: T::Sends("destroy"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSaveSnapshot: T::Tool = {
  name: "saveSnapshot", fullName: "containers_saveSnapshot", does: T::Sends("saveSnapshot"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build",
  surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
