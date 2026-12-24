# System: leases

A team's work is done by containers, each working only on a lease its team
granted. The parts are the machines their own areas define, used here under
names: the team, which is the space that owns the project, a person's own
space that staff may suspend ([Identity](../identity/)), and two containers
of one project ([Containers](../containers/)). This spec says what neither can say alone: a
container works only on a lease its team granted, a lease lasts one
quantum, and once the team may no longer work, every lease ends within one
quantum. Messages between the cells are repeated and reordered, never lost.
What work costs a person is counted in calls on their own account, in
[Billing](../billing/), and never stops a container.

The control plane hands two of these definitions to the cell runtime:
`quantum` is the length of a lease and `mayWork` decides each renewal,
reading the team's standing. The containers host ends a run and hibernates
its box at the end of a lease that was not renewed, which is why time never
passes a lease a box is still awake on. Whether a box's project is stopped
reaches its container as news that may come late: a suspension puts the box
to sleep at once when it arrives, but it decides nothing a lease does not.
A team grants a lease of one quantum from the moment the box asked, so
nothing here waits on how fast a message travels.

## Story: Work runs only while the team may work

> As a team's owner, I want every container to stop working soon after the
> team is suspended, even when the messages that would tell it are late, so
> that no work runs for a team that may not work.

### A box asks its team for a lease, and the team answers each ask

An ask names the minute it was sent. The team's cell answers an ask from
what its standing says at the moment it reads the ask: it may work while it
is open and not suspended. While the team may work, it grants a lease of
one quantum, ten minutes, from the minute the box asked; otherwise it
refuses. A box keeps one ask in flight at a time; the network may still
repeat it.

```quint
import identity as I from "../identity"
import containers as C from "../containers"

type Kind = Ask | Grant | Refuse
type Msg = { kind: Kind, box: int, until: int, at: int }
type Box = { until: int, asking: bool }
type System = {
  org: I::Org, c0: C::Container, c1: C::Container, box0: Box, box1: Box, now: int, net: List[Msg],
  stoppedSince: int, stops: int
}

pure val quantum = 10
pure val noBox: Box = { until: 0, asking: false }
pure val noMsg: Msg = { kind: Refuse, box: -1, until: 0, at: 0 }
pure val initial: System = {
  org: I::makeSpace(I::initial, I::Own, "", I::Outsider), c0: C::initial, c1: C::initial, box0: noBox, box1: noBox, now: 0, net: List(),
  stoppedSince: -1, stops: 0
}
pure val iValues = Set(0, 1)
pure val jValues = Set(0, 1, 2, 3)

pure def boxAt(s: System, i: int): Box = if (i == 0) s.box0 else s.box1
pure def placed(i: int, s: System, b: Box): System = if (i == 0) { ...s, box0: b } else { ...s, box1: b }
pure def msgAt(s: System, j: int): Msg = s.net.nthOr(j, noMsg)
pure def inNet(s: System, j: int): bool = j >= 0 and j < s.net.length()
pure def isBox(i: int): bool = i == 0 or i == 1
pure def mayWork(o: I::Org): bool = not(o.suspended) and o.phase == I::Active

pure def canAsk(s: System, i: int): bool = and {
  isBox(i), (if (i == 0) s.c0.phase else s.c1.phase) != C::Destroyed, not(boxAt(s, i).asking),
}
pure def ask(s: System, i: int): System =
  placed(i, { ...s, net: s.net.append({ ...noMsg, kind: Ask, box: i, at: s.now }) }, { ...boxAt(s, i), asking: true })

pure def canAnswer(s: System, j: int): bool = inNet(s, j) and msgAt(s, j).kind == Ask
pure def answer(s: System, j: int): System =
  val m = msgAt(s, j)
  val reply = if (mayWork(s.org)) { ...m, kind: Grant, until: m.at + quantum } else { ...m, kind: Refuse }
  { ...s, net: s.net.removeAt(j).append(reply) }
```

### A grant only ever extends a lease, and a refusal leaves it to run out

```quint
pure def canTake(s: System, j: int): bool = inNet(s, j) and (msgAt(s, j).kind == Grant or msgAt(s, j).kind == Refuse)
pure def take(s: System, j: int): System =
  val m = msgAt(s, j)
  val b = boxAt(s, m.box)
  val until = if (m.kind == Grant and m.until > b.until) m.until else b.until
  placed(m.box, { ...s, net: s.net.removeAt(j) }, { ...b, until: until, asking: false })
```

### A box starts, wakes or takes a run only on a live lease

Restoring, ending a run, hibernating and being destroyed need no lease:
each is under its own container rule and nothing more. Starting, waking and
taking a run keep the container's own guards too, so none of them happens
while the container has heard that its project is stopped. The container's
cell puts a box to sleep at the end of its lease with the same step as
hibernating. Going to sleep when idle is the containers spec's own business
and leaves leases alone, so it is not repeated here.

```quint
pure def live(b: Box, now: int): bool = b.until > now

pure def canProvision(s: System, i: int): bool = isBox(i) and live(boxAt(s, i), s.now) and (if (i == 0) C::canProvision(s.c0) else C::canProvision(s.c1))
pure def provision(s: System, i: int): System = if (i == 0) { ...s, c0: C::provision(s.c0) } else { ...s, c1: C::provision(s.c1) }
pure def canWake(s: System, i: int): bool = isBox(i) and live(boxAt(s, i), s.now) and (if (i == 0) C::canWake(s.c0) else C::canWake(s.c1))
pure def wake(s: System, i: int): System = if (i == 0) { ...s, c0: C::wake(s.c0) } else { ...s, c1: C::wake(s.c1) }
pure def canStartRun(s: System, i: int): bool = isBox(i) and live(boxAt(s, i), s.now) and (if (i == 0) C::canStartRun(s.c0) else C::canStartRun(s.c1))
pure def startRun(s: System, i: int): System = if (i == 0) { ...s, c0: C::startRun(s.c0) } else { ...s, c1: C::startRun(s.c1) }

pure def canRestore(s: System, i: int): bool = isBox(i) and (if (i == 0) C::canRestore(s.c0) else C::canRestore(s.c1))
pure def restore(s: System, i: int): System = if (i == 0) { ...s, c0: C::restore(s.c0) } else { ...s, c1: C::restore(s.c1) }
pure def canEndRun(s: System, i: int): bool = isBox(i) and (if (i == 0) C::canEndRun(s.c0) else C::canEndRun(s.c1))
pure def endRun(s: System, i: int): System = if (i == 0) { ...s, c0: C::endRun(s.c0) } else { ...s, c1: C::endRun(s.c1) }
pure def canHibernate(s: System, i: int): bool = isBox(i) and (if (i == 0) C::canHibernate(s.c0) else C::canHibernate(s.c1))
pure def hibernate(s: System, i: int): System = if (i == 0) { ...s, c0: C::hibernate(s.c0) } else { ...s, c1: C::hibernate(s.c1) }
pure def canDestroy(s: System, i: int): bool = isBox(i) and (if (i == 0) C::canDestroy(s.c0) else C::canDestroy(s.c1))
pure def destroy(s: System, i: int): System = if (i == 0) { ...s, c0: C::destroy(s.c0) } else { ...s, c1: C::destroy(s.c1) }
```

### A box's container hears late whether its project is stopped, and a suspension puts it to sleep at once

Its project is stopped at once while the team is suspended: the news is the
platform's own step under the container's rule, and may arrive any time
after the change, or not before the lease ends. Hearing it ends the box's
run and puts it to sleep, or sends it back to cold if it was still being
provisioned.

```quint
pure def canHearStop(s: System, i: int): bool =
  isBox(i) and
    (if (i == 0) C::canSetStopped(s.c0, s.org.suspended, s.org.suspended)
     else C::canSetStopped(s.c1, s.org.suspended, s.org.suspended))
pure def hearStop(s: System, i: int): System =
  if (i == 0) { ...s, c0: C::setStopped(s.c0, s.org.suspended, s.org.suspended) }
  else { ...s, c1: C::setStopped(s.c1, s.org.suspended, s.org.suspended) }
```

### Time passes a minute at a time, never past a lease a box is still awake on

At the end of a lease that was not renewed, the container's cell ends the
run and puts the box to sleep before time moves on. Time never waits for a
message.

```quint
pure def awake(s: System, i: int): bool =
  if (i == 0) s.c0.phase == C::Provisioning or s.c0.phase == C::Ready or s.c0.phase == C::Busy
  else s.c1.phase == C::Provisioning or s.c1.phase == C::Ready or s.c1.phase == C::Busy

pure def canPassAMinute(s: System): bool = and {
  not(awake(s, 0)) or s.box0.until > s.now + 1,
  not(awake(s, 1)) or s.box1.until > s.now + 1,
}
pure def passAMinute(s: System): System = { ...s, now: s.now + 1 }
```

### The world: the team suspended or reinstated

Each is the team's own step under its own rule. After each, the team either
may work or has stopped since a known minute.

```quint
pure def withOrg(o: I::Org, s: System): System =
  val parts = { ...s, org: o }
  if (mayWork(o)) { ...parts, stoppedSince: -1 }
  else if (s.stoppedSince < 0) { ...parts, stoppedSince: s.now, stops: s.stops + 1 }
  else parts

pure def canSuspend(s: System): bool = I::canSuspend(s.org, "it sends spam", I::Staff)
pure def suspend(s: System): System = withOrg(I::suspend(s.org, "it sends spam", I::Staff), s)
pure def canReinstate(s: System): bool = I::canReinstate(s.org, I::Staff)
pure def reinstate(s: System): System = withOrg(I::reinstate(s.org, I::Staff), s)
```

### The network repeats any message and delivers in any order

```quint
pure def canRepeat(s: System, j: int): bool = inNet(s, j)
pure def repeat(s: System, j: int): System = { ...s, net: s.net.append(msgAt(s, j)) }
```

### An ask names a minute that has come

```quint
pure def alwaysAnAskNamesAMinuteThatHasCome(s: System): bool =
  s.net.every(m => m.kind != Ask or (0 <= m.at and m.at <= s.now))
```

### Every awake box holds a live lease

```quint
pure def alwaysEveryAwakeBoxHoldsALiveLease(s: System): bool = and {
  not(awake(s, 0)) or s.box0.until > s.now,
  not(awake(s, 1)) or s.box1.until > s.now,
}
```

### No lease reaches more than one quantum past now

A grant in flight carries the end the team gave it when it answered, one
quantum after a minute that had already come, and a box keeps the latest
end it took.

```quint
pure def alwaysNoLeaseReachesPastAQuantum(s: System): bool = and {
  s.box0.until <= s.now + quantum,
  s.box1.until <= s.now + quantum,
  s.net.every(m => m.kind != Grant or m.until <= s.now + quantum),
}
```

### The team has stopped exactly when it may not work, since a minute that has passed

The clock starts at minute zero, so a stop is always at a minute that
has already come.

```quint
pure def alwaysStoppedExactlyWhenItMayNotWork(s: System): bool = and {
  (s.stoppedSince >= 0) iff not(mayWork(s.org)),
  0 <= s.now,
  s.stoppedSince <= s.now,
}
```

### Once the team may not work, every lease and every grant in flight ends within one quantum

```quint
pure def alwaysLeasesEndWithinAQuantumOfAStop(s: System): bool =
  s.stoppedSince < 0 or and {
    s.box0.until <= s.stoppedSince + quantum,
    s.box1.until <= s.stoppedSince + quantum,
    s.net.every(m => m.kind != Grant or m.until <= s.stoppedSince + quantum),
  }
```

### A quantum after a stop, no box is awake

```quint
pure def alwaysNothingAwakeAQuantumAfterAStop(s: System): bool =
  s.stoppedSince < 0 or s.now < s.stoppedSince + quantum or (not(awake(s, 0)) and not(awake(s, 1)))
```

### Each part keeps its own rules

The team and each container change here only by their own steps, under
their own guards, so what each part's spec promises of itself holds here
too: a busy box has a run, and a box stopped at once is neither awake nor
being provisioned.

```quint
pure def alwaysEachPartKeepsItsRules(s: System): bool = and {
  C::alwaysBusyHasRun(s.c0), C::alwaysBusyHasRun(s.c1),
  C::alwaysHaltedRunsNothing(s.c0), C::alwaysHaltedRunsNothing(s.c1),
}
```

### Sometimes: work slept at the end of its lease, work resumed after a stop, a suspension put a box that had worked to sleep at once

```quint
pure def sometimesWorkSleptAtTheEndOfItsLease(s: System): bool =
  s.c0.phase == C::Hibernated and not(s.c0.halted) and s.c0.runs >= 1 and s.box0.until <= s.now
pure def sometimesWorkResumedAfterAStop(s: System): bool = s.stops >= 2 and s.stoppedSince < 0 and s.c0.phase == C::Busy
pure def sometimesASuspensionSleptABoxAtOnce(s: System): bool =
  s.c0.halted and s.c0.phase == C::Hibernated and s.c0.runs >= 1

pure val eval_witness_sometimesWorkSleptAtTheEndOfItsLease = (("ask", 0), ("answer", 0), ("take", 0),
  ("provision", 0), ("restore", 0), ("startRun", 0), "passAMinute", "passAMinute", "passAMinute", "passAMinute",
  "passAMinute", "passAMinute", "passAMinute", "passAMinute", "passAMinute", ("endRun", 0), ("hibernate", 0), "passAMinute")
pure val eval_witness_sometimesWorkResumedAfterAStop = (("ask", 0), ("answer", 0), ("take", 0),
  ("provision", 0), ("restore", 0), ("startRun", 0), "suspend", ("hearStop", 0), "reinstate", "suspend", "reinstate",
  ("hearStop", 0), ("wake", 0), ("startRun", 0))
pure val eval_witness_sometimesASuspensionSleptABoxAtOnce = (("ask", 0), ("answer", 0),
  ("take", 0), ("provision", 0), ("restore", 0), ("startRun", 0), "suspend", ("hearStop", 0))
```
