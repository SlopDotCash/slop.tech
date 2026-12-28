# Container pool

A project's warm spare: the one agent's workspace kept awake for a thread
that has not started yet. The spare is a container like any other, whose own life,
billing and idle limit are in [Containers](./index.md), except that no member
puts it to sleep, wakes it or deletes it: it leaves only as this spec says. Times are whole
seconds. On screen the spare is the machine "Spare for the next thread", and
no member sets how many spares a project keeps.
Why: [PRD, Containers](../product/prd.md#containers).

## Story: Start the next thread on a warm spare

> As a builder, I want a container kept warm while my project is active, so
> that my next thread starts at once.

### A project is active while it started a thread less than the idle limit ago

The pool knows how many spares it holds, how long the spare has waited, how
long ago the project last started a thread, counted up to the idle limit,
whether that thread found a spare waiting, and whether the project is
stopped, as [Containers](./index.md#stopping-or-resuming-a-project-is-the-platforms-own-step)
says: while its organization is suspended, while it is paused at a cap, by
an empty wallet or by a declined plan, and once it is deleted. A project that
has started no thread yet is not active.

```quint
import index as C from "./index"

type Pool = { spares: int, waited: int, quiet: int, startedWarm: bool, stopped: bool }

pure val initial: Pool = { spares: 0, waited: 0, quiet: C::idleLimit, startedWarm: false, stopped: false }

pure def active(p: Pool): bool = p.quiet < C::idleLimit
```

### A thread that starts takes the spare when there is one

Starting a thread makes the project active from that second. No thread
starts while the project is stopped.

Hand the waiting machine to that thread's first authorized editor, including
an editor reading a snapshot. Start it without inherited environment variables.
The handoff stays within the same organization and project. The editor must
match the original machine's name and allocation marker. Claiming the machine
and removing its offer are one transaction. Retries use the same reservation,
and the machine keeps one cumulative usage receipt from warming until deletion.
If the machine was created before its local receipt was recorded, look up the
reserved name and match its project, spare role, allocation marker and creation
operation. A local pool also checks its organization. Read the matching
machine by ID before adopting it. If several machines match or the readback
conflicts with the listing, retry without creating or stopping a machine.
An unclaimed offer expires at the original idle limit. A delayed stop or
replacement may release only its own spare, never the editor or a later spare.
A local pool without a metering handoff deletes only its own empty spare.
It derives the expected creation operation from its own allocation marker
and checks the machine's current role, organization, project, marker and
operation again before deletion. Ambiguous matches and temporary provider
failures retry the release.

```quint
pure def canStartThread(p: Pool): bool = not(p.stopped)
pure def startThread(p: Pool): Pool = { ...p, spares: 0, waited: 0, quiet: 0, startedWarm: p.spares > 0 }
```

### Only an active project that is not stopped and has no spare is given one

```quint
pure def canWarm(p: Pool): bool = active(p) and p.spares == 0 and not(p.stopped)
pure def warm(p: Pool): Pool = { ...p, spares: 1, waited: 0 }
```

### A project never keeps more than one spare

```quint
pure def alwaysAtMostOneSpare(p: Pool): bool = 0 <= p.spares and p.spares <= 1
```

### An active project with no spare gets one

Warming is the platform's own step: unless the project goes quiet or is
stopped first, a spare is there for the next thread.

```quint
pure def leadsToSpare(p: Pool, later: Pool): bool =
  (active(p) and p.spares == 0 and not(p.stopped)) implies
    (later.spares > 0 or not(active(later)) or later.stopped)

pure val fair_warm = "weak"
```

### A thread can start on the spare

```quint
pure def sometimesStartedWarm(p: Pool): bool = p.startedWarm
```

## Story: Let an unused spare sleep

> As the person paying, I want the spare put to sleep once my project goes
> quiet, so that I never pay for a container nobody uses.

### Time passing counts how long the project has been quiet and the spare has waited

Both stop at the idle limit, and nothing waits when there is no spare.
An interval of zero seconds is refused and leaves both clocks unchanged.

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
pure def sleepSpare(p: Pool): Pool = { ...p, spares: 0, waited: 0 }
```

### A spare at its idle limit is put to sleep

The sweeper does not leave it awake: the next thing that happens to it is a
thread or sleep.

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

A spare is warmed only after the thread that made the project active.

```quint
pure def alwaysSpareYoungerThanQuiet(p: Pool): bool = p.spares > 0 implies p.waited <= p.quiet
```

### The spare leaves only for a thread, once the project is no longer active, or when it is stopped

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
Resuming gives nothing back: the project is given a spare again only while
it is active.

```quint
pure def canSetStopped(p: Pool, stopped: bool): bool = stopped != p.stopped
pure def setStopped(p: Pool, stopped: bool): Pool =
  if (stopped) { ...p, stopped: true, spares: 0, waited: 0 } else { ...p, stopped: false }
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
> tool declared beside its machine, so that thread starts and project stops
> keep the warm spare in step.

### Container pool declares its cross-area wires and read tool

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val acceptIdentityStopPool: W::Wire = {
  name: "identityStopPool", side: W::Accept, from: "identity",
  after: Set("suspend", "reinstate", "closeOrganization", "closeDormant", "restore"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingStopPool: W::Wire = {
  name: "billingStopPool", side: W::Accept, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsStopPool: W::Wire = {
  name: "projectsStopPool", side: W::Accept, from: "projects",
  after: Set("remove", "removeWithOrganization", "deleteStoppedProduction", "restore", "restoreWithOrganization"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val acceptChatStartThreadPool: W::Wire = {
  name: "chatStartThreadPool", side: W::Accept, from: "chat",
  after: Set("startThread", "chatStartThread"),
  to: "containers__pool", does: "startThread", as: "", onRefused: W::Drop, machine: reflected
}

pure val toolReadPool: T::Tool = {
  name: "readPool", fullName: "containers_readPool", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
