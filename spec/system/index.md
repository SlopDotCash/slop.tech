# System: leases and charges

An organization's work is done by containers and paid for from its wallet.
The parts are the machines their own areas define, used here under names:
the wallet ([Billing](../billing/)), the organization
([Identity](../identity/)) and two containers of one project
([Containers](../containers/)). This spec says what none of them can say
alone: a container works only on a lease its organization granted, a lease
lasts one quantum, each reading of a container's work is charged once
however often it arrives, and once the organization may no longer work,
every lease ends within one quantum. Messages between the cells are
repeated and reordered, never lost.

The control plane hands two of these definitions to the cell runtime:
`quantum` is the length of a lease and `mayWork` decides each renewal,
reading the wallet as the box's project sees it. The containers host ends a
run and hibernates its box at the end of a lease that was not renewed, which
is why time never passes a lease a box is still awake on. Whether a box's
project is stopped reaches its container as news that may come late: it
hurries a stop, and a suspension puts the box to sleep at once, but it
decides nothing a lease does not. A box asks for a
lease only once it has sent a reading of all the work it has done, and its
organization grants one only once it has taken that reading, running one
quantum from the moment the box asked. Nothing here waits on how fast a
message travels: a late reading only delays a lease, so whatever a box did
that its organization has not yet charged was done within one lease.

## Story: Work runs only while the organization may pay for it

> As an organization's owner, I want every container to stop working soon
> after we run out of money, reach a cap or are suspended, even when the
> messages that would tell it are late, so that work never runs on unpaid.

### A box asks its organization for a lease, and the organization answers each ask

A box asks only when it has no work left unreported, and its ask names
the minute it asked and the number of its last reading. The organization's
cell answers an ask from what its wallet and its standing say at the moment
it reads the ask. It may work once it is made, while neither its builds nor
the box's project are paused, and while it is open and not suspended. While
the organization may work, it answers only once it
has taken the reading the ask names, and grants a lease of one quantum, ten
minutes, from the minute the box asked. After asking, the box waits for a
grant or refusal before asking again. The network may repeat any message.

Returning an answer to a request already authorized and settled needs no
new lease. The organization must still be active and its wallet open.
Spending the last trial credit can end the trial during this request.
The completed answer can still arrive, but a new request must pass the
usual trial or subscription and spending checks.

```quint
import billing as B from "../billing"
import identity as I from "../identity"
import containers as C from "../containers"
import prices as P from "../billing/prices"

type Kind = Ask | Grant | Refuse | Reading
type Msg = { kind: Kind, box: int, until: int, reading: int, at: int, work: int }
type Box = {
  worked: int, until: int, asking: bool, reported: int, readings: int, pending: int, absorbedThisStop: int
}
type System = {
  wallet: B::Wallet, org: I::Org, c0: C::Container, c1: C::Container, box0: Box, box1: Box, now: int, net: List[Msg],
  taken0: int, taken1: int, metered: int, charged: int, absorbed: int, carry: int,
  repeats: int, stoppedSince: int, stops: int
}

pure val quantum = 10
pure val minute = 60
pure val noBox: Box = { worked: 0, until: 0, asking: false, reported: 0, readings: 0, pending: 0, absorbedThisStop: 0 }
pure val noMsg: Msg = { kind: Reading, box: -1, until: 0, reading: 0, at: 0, work: 0 }
pure val initial: System = {
  wallet: B::initial, org: I::initial, c0: C::initial, c1: C::initial, box0: noBox, box1: noBox, now: 0, net: List(),
  taken0: 0, taken1: 0, metered: 0, charged: 0, absorbed: 0, carry: 0,
  repeats: 0, stoppedSince: 0, stops: 0
}
pure val iValues = Set(0, 1)
pure val jValues = Set(0, 1, 2, 3)

pure def boxAt(s: System, i: int): Box = if (i == 0) s.box0 else s.box1
pure def placed(i: int, s: System, b: Box): System = if (i == 0) { ...s, box0: b } else { ...s, box1: b }
pure def msgAt(s: System, j: int): Msg = s.net.nthOr(j, noMsg)
pure def inNet(s: System, j: int): bool = j >= 0 and j < s.net.length()
pure def isBox(i: int): bool = i == 0 or i == 1
pure def mayWork(w: B::Wallet, o: I::Org): bool =
  w.made and not(w.buildsPaused) and not(w.projectPaused) and not(o.suspended) and o.phase == I::Active

pure def mayDeliverReply(w: B::Wallet, o: I::Org): bool =
  w.made and not(w.dormantClosed) and o.phase == I::Active and not(o.suspended) and
    (B::generationIncluded(w) or (w.paidThroughMs == 0 and w.trialGranted and w.trialCredit == 0))

pure def takenOf(s: System, i: int): int = if (i == 0) s.taken0 else s.taken1
pure def unread(s: System, i: int): int = boxAt(s, i).worked - boxAt(s, i).reported

pure def canAsk(s: System, i: int): bool = and {
  isBox(i), (if (i == 0) s.c0.phase else s.c1.phase) != C::Destroyed, not(boxAt(s, i).asking), unread(s, i) == 0,
}
pure def ask(s: System, i: int): System =
  val b = boxAt(s, i)
  val m = { ...noMsg, kind: Ask, box: i, reading: b.readings, at: s.now, work: b.worked }
  placed(i, { ...s, net: s.net.append(m) }, { ...b, asking: true })

pure def canAnswer(s: System, j: int): bool = and {
  inNet(s, j), msgAt(s, j).kind == Ask,
  not(mayWork(s.wallet, s.org)) or takenOf(s, msgAt(s, j).box) >= msgAt(s, j).reading,
}
pure def answer(s: System, j: int): System =
  val m = msgAt(s, j)
  val reply = if (mayWork(s.wallet, s.org)) { ...m, kind: Grant, until: m.at + quantum } else { ...m, kind: Refuse }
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
while the container has heard that its project is stopped. Waking, putting
to sleep and destroying a box are steps of a member who may build; here a
Developer takes them, and the container's cell puts a box to sleep at the
end of its lease with the same step. Going to sleep when idle is the
containers spec's own business and leaves leases alone, so it is not
repeated here.

```quint
pure def live(b: Box, now: int): bool = b.until > now
pure val builder = C::Developer

pure def canProvision(s: System, i: int): bool = isBox(i) and live(boxAt(s, i), s.now) and (if (i == 0) C::canProvision(s.c0) else C::canProvision(s.c1))
pure def provision(s: System, i: int): System = if (i == 0) { ...s, c0: C::provision(s.c0) } else { ...s, c1: C::provision(s.c1) }
pure def canWake(s: System, i: int): bool =
  isBox(i) and live(boxAt(s, i), s.now) and (if (i == 0) C::canWake(s.c0, builder) else C::canWake(s.c1, builder))
pure def wake(s: System, i: int): System =
  if (i == 0) { ...s, c0: C::wake(s.c0, builder) } else { ...s, c1: C::wake(s.c1, builder) }
pure def canStartRun(s: System, i: int): bool = isBox(i) and live(boxAt(s, i), s.now) and (if (i == 0) C::canStartRun(s.c0) else C::canStartRun(s.c1))
pure def startRun(s: System, i: int): System = if (i == 0) { ...s, c0: C::startRun(s.c0) } else { ...s, c1: C::startRun(s.c1) }

pure def canRestore(s: System, i: int): bool = isBox(i) and (if (i == 0) C::canRestore(s.c0) else C::canRestore(s.c1))
pure def restore(s: System, i: int): System = if (i == 0) { ...s, c0: C::restore(s.c0) } else { ...s, c1: C::restore(s.c1) }
pure def canEndRun(s: System, i: int): bool = isBox(i) and (if (i == 0) C::canEndRun(s.c0) else C::canEndRun(s.c1))
pure def endRun(s: System, i: int): System = if (i == 0) { ...s, c0: C::endRun(s.c0) } else { ...s, c1: C::endRun(s.c1) }
pure def canHibernate(s: System, i: int): bool =
  isBox(i) and (if (i == 0) C::canHibernate(s.c0, builder) else C::canHibernate(s.c1, builder))
pure def hibernate(s: System, i: int): System =
  if (i == 0) { ...s, c0: C::hibernate(s.c0, builder) } else { ...s, c1: C::hibernate(s.c1, builder) }
pure def canDestroy(s: System, i: int): bool =
  isBox(i) and (if (i == 0) C::canDestroy(s.c0, builder) else C::canDestroy(s.c1, builder))
pure def destroy(s: System, i: int): System =
  if (i == 0) { ...s, c0: C::destroy(s.c0, builder) } else { ...s, c1: C::destroy(s.c1, builder) }
```

### A box's container hears late whether its project is stopped, and a suspension puts it to sleep at once

Its project is stopped while the wallet, as the project sees it, pauses its
builds, and at once while the organization is suspended: the news is the
platform's own step under the container's rule, and may arrive any time
after the change, or not before the lease ends. Hearing a stop at once ends
the box's run and puts it to sleep, or sends it back to cold if it was
still being provisioned; hearing a pause stops nothing already running.

```quint
pure def projectStopped(s: System): bool = s.wallet.projectPaused or s.org.suspended
pure def canHearStop(s: System, i: int): bool =
  isBox(i) and
    (if (i == 0) C::canSetStopped(s.c0, projectStopped(s), s.org.suspended)
     else C::canSetStopped(s.c1, projectStopped(s), s.org.suspended))
pure def hearStop(s: System, i: int): System =
  if (i == 0) { ...s, c0: C::setStopped(s.c0, projectStopped(s), s.org.suspended) }
  else { ...s, c1: C::setStopped(s.c1, projectStopped(s), s.org.suspended) }
```

### Time passes a minute at a time, never past a lease a box is still awake on

At the end of a lease that was not renewed, the container's cell ends the
run and puts the box to sleep before time moves on. Time never waits for a
message. Each minute a box is ready or busy counts as a minute worked: at
least what the container's own rule bills for it, so a bound on worked
minutes bounds the bill.

```quint
pure def awake(s: System, i: int): bool =
  if (i == 0) s.c0.phase == C::Provisioning or s.c0.phase == C::Ready or s.c0.phase == C::Busy
  else s.c1.phase == C::Provisioning or s.c1.phase == C::Ready or s.c1.phase == C::Busy

pure def canPassAMinute(s: System): bool = and {
  not(awake(s, 0)) or s.box0.until > s.now + 1,
  not(awake(s, 1)) or s.box1.until > s.now + 1,
}
pure def working(s: System, i: int): bool =
  if (i == 0) s.c0.phase == C::Ready or s.c0.phase == C::Busy else s.c1.phase == C::Ready or s.c1.phase == C::Busy
pure def workedFor(s: System, i: int): Box =
  val b = boxAt(s, i)
  if (working(s, i)) { ...b, worked: b.worked + minute } else b
pure def passAMinute(s: System): System = { ...s, now: s.now + 1, box0: workedFor(s, 0), box1: workedFor(s, 1) }
```

### The world: the organization made, a card added, a top-up, a cap changed, another project spending, the plan paid or declined, a suspension

Each is the part's own step under its own rule. Making the organization
grants the trial only to a maker who has had none, and nothing is charged
before it is made. A declined plan charge pauses builds until the plan is
paid. Reserving a domain order can also pause work by exhausting available
cash or cap room. Until the registrar confirms or rejects the order, usage
cannot spend the reserved cash or consume the reserved cap room. After each
change, the organization either may work or has stopped since a known minute.

```quint
pure def withParts(w: B::Wallet, o: I::Org, s: System): System =
  val parts = { ...s, wallet: w, org: o }
  if (mayWork(w, o)) {
    ...parts, stoppedSince: -1, box0: { ...s.box0, absorbedThisStop: 0 }, box1: { ...s.box1, absorbedThisStop: 0 },
  }
  else if (s.stoppedSince < 0) { ...parts, stoppedSince: s.now, stops: s.stops + 1 }
  else parts

pure val cardValues = Set(4242, 1881)
pure val hadTrialValues = Set(false, true)
pure val amountValues = Set(1000)
pure val capValues = Set(400, 5000)
pure val costValues = Set(50, 500)

pure def canMakeOrganization(s: System, hadTrial: bool): bool = B::canMakeOrganization(s.wallet, hadTrial)
pure def makeOrganization(s: System, hadTrial: bool): System =
  withParts(B::makeOrganization(s.wallet, hadTrial), s.org, s)
pure def canAddCard(s: System, card: int): bool = B::canReplaceCard(s.wallet, card, B::Owner)
pure def addCard(s: System, card: int): System = withParts(B::replaceCard(s.wallet, card, B::Owner), s.org, s)
pure def canTopUp(s: System, amount: int): bool = B::canTopUp(s.wallet, amount, B::Owner)
pure def topUp(s: System, amount: int): System = withParts(B::topUp(s.wallet, amount, B::Owner), s.org, s)
pure def canReserveDomain(s: System, amount: int): bool = B::canReserveDomain(s.wallet, amount, B::Owner)
pure def reserveDomain(s: System, amount: int): System =
  withParts(B::reserveDomain(s.wallet, amount, B::Owner), s.org, s)
pure def canSettleDomain(s: System): bool = B::canSettleDomain(s.wallet, B::Staff)
pure def settleDomain(s: System): System = withParts(B::settleDomain(s.wallet, B::Staff), s.org, s)
pure def canReleaseDomain(s: System): bool = B::canReleaseDomain(s.wallet, B::Staff)
pure def releaseDomain(s: System): System = withParts(B::releaseDomain(s.wallet, B::Staff), s.org, s)
pure def canChangeCap(s: System, cap: int): bool = B::canChangeCap(s.wallet, cap, B::Owner)
pure def changeCap(s: System, cap: int): System = withParts(B::changeCap(s.wallet, cap, B::Owner), s.org, s)
pure def canSpendElsewhere(s: System, cost: int): bool = B::canCharge(s.wallet, cost, P::Building, false)
pure def spendElsewhere(s: System, cost: int): System = withParts(B::charge(s.wallet, cost, P::Building, false), s.org, s)
pure def canPayPlan(s: System): bool =
  B::canPayPlan(s.wallet, s.wallet.builders, B::planFee(s.wallet.builders), 0, s.wallet.paidThroughMs + 1, B::Spendable, 0, B::Staff)
pure def payPlan(s: System): System =
  withParts(B::payPlan(s.wallet, s.wallet.builders, B::planFee(s.wallet.builders), 0, s.wallet.paidThroughMs + 1, B::Spendable, 0, B::Staff), s.org, s)
pure def canDeclinePlan(s: System): bool = B::canDeclinePlan(s.wallet)
pure def declinePlan(s: System): System = withParts(B::declinePlan(s.wallet), s.org, s)
pure def canSuspend(s: System): bool = I::canSuspend(s.org, I::Staff)
pure def suspend(s: System): System = withParts(s.wallet, I::suspend(s.org, I::Staff), s)
pure def canReinstate(s: System): bool = I::canReinstate(s.org, I::Staff)
pure def reinstate(s: System): System = withParts(s.wallet, I::reinstate(s.org, I::Staff), s)
```

### The network repeats any message and delivers in any order

```quint
pure def canRepeat(s: System, j: int): bool = inNet(s, j)
pure def repeat(s: System, j: int): System = { ...s, net: s.net.append(msgAt(s, j)) }
```

### Every awake box holds a live lease

```quint
pure def alwaysEveryAwakeBoxHoldsALiveLease(s: System): bool = and {
  not(awake(s, 0)) or s.box0.until > s.now,
  not(awake(s, 1)) or s.box1.until > s.now,
}
```

### No lease reaches more than one quantum past now

A grant in flight carries the end the organization gave it when it
answered, one quantum after a minute that had already come, and a box keeps
the latest end it took.

```quint
pure def alwaysNoLeaseReachesPastAQuantum(s: System): bool = and {
  s.box0.until <= s.now + quantum,
  s.box1.until <= s.now + quantum,
  s.net.every(m => m.kind != Grant or m.until <= s.now + quantum),
}
```

### The organization has stopped exactly when it may not work, since a minute that has passed

The clock starts at minute zero, so a stop is always at a minute that
has already come.

```quint
pure def alwaysStoppedExactlyWhenItMayNotWork(s: System): bool = and {
  (s.stoppedSince >= 0) iff not(mayWork(s.wallet, s.org)),
  0 <= s.now,
  s.stoppedSince <= s.now,
  s.stoppedSince >= 0 or (s.box0.absorbedThisStop == 0 and s.box1.absorbedThisStop == 0),
}
```

### Once the organization may not work, every lease and every grant in flight ends within one quantum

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

## Story: Pay once for what was used

> As an organization's owner, I want each second a container worked to be
> on the bill once, even when the message that reports it is repeated or
> late, and I want to know that what the platform forgives after we stop is
> small.

### A box reports its work since its last report under a new number, one report at a time

A reading reports seconds, and the box keeps it until the organization
has taken it. The wallet charges the [quoted hourly machine rate](../billing/prices.md)
for eligible time after free build seconds are deducted. The two boxes share this project's carry at the same
hourly rate. The work counters below are in seconds, including carried time.

```quint
pure def reporting(s: System, i: int): bool = takenOf(s, i) < boxAt(s, i).readings
pure def inFlight(s: System, i: int): int = if (reporting(s, i)) boxAt(s, i).pending else 0

pure def canMeter(s: System, i: int): bool = isBox(i) and unread(s, i) > 0 and not(reporting(s, i))
pure def meter(s: System, i: int): System =
  val b = boxAt(s, i)
  val work = unread(s, i)
  val reading = { ...noMsg, kind: Reading, box: i, reading: b.readings + 1 }
  placed(i, { ...s, net: s.net.append(reading), metered: s.metered + work },
    { ...b, reported: b.worked, readings: b.readings + 1, pending: work })
```

### A reading is taken once; a repeat changes nothing; a reading the wallet refuses is absorbed

The organization's cell takes a box's readings in order and keeps the
number of the last it took, so a repeat of a reading it took is ignored.
Billing refuses a building charge while builds are paused, yet the work
the reading reports ran on a lease granted before the pause: the platform
absorbs it without increasing the carry, and the next rules bound what that costs.

```quint
pure def tookOne(i: int, s: System): System = if (i == 0) { ...s, taken0: s.taken0 + 1 } else { ...s, taken1: s.taken1 + 1 }
pure def absorbing(i: int, seconds: int, s: System): System =
  placed(i, { ...s, absorbed: s.absorbed + seconds }, { ...boxAt(s, i), absorbedThisStop: boxAt(s, i).absorbedThisStop + seconds })
pure def chargedFor(seconds: int, s: System): System =
  val paid = B::chargeMachine(s.wallet, s.carry, seconds)
  withParts(paid, s.org, { ...s, charged: s.charged + seconds, carry: P::machineCarry(s.carry, B::billableSeconds(s.wallet, seconds)) })

pure def canChargeReading(s: System, j: int): bool = inNet(s, j) and msgAt(s, j).kind == Reading
pure def chargeReading(s: System, j: int): System =
  val m = msgAt(s, j)
  val rest = { ...s, net: s.net.removeAt(j) }
  val b = boxAt(s, m.box)
  if (not(reporting(s, m.box)) or m.reading != takenOf(s, m.box) + 1) { ...rest, repeats: s.repeats + 1 }
  else if (B::canChargeMachine(s.wallet, s.carry, b.pending)) chargedFor(b.pending, tookOne(m.box, rest))
  else absorbing(m.box, b.pending, tookOne(m.box, rest))
```

### Each reading is charged or absorbed once, and what was read is all charged, absorbed or still in flight

```quint
pure def alwaysEachReadingCountedOnce(s: System): bool = and {
  0 <= s.carry, s.carry < P::secondsPerCent,
  s.taken0 <= s.box0.readings, s.box0.readings <= s.taken0 + 1,
  s.taken1 <= s.box1.readings, s.box1.readings <= s.taken1 + 1,
  s.charged + s.absorbed + inFlight(s, 0) + inFlight(s, 1) == s.metered,
}
```

### A reading reports some work, and no box reports more than it did

```quint
pure def alwaysAReadingReportsSomeWork(s: System): bool = and {
  not(reporting(s, 0)) or s.box0.pending > 0,
  not(reporting(s, 1)) or s.box1.pending > 0,
  0 <= unread(s, 0), 0 <= s.box0.pending,
  0 <= unread(s, 1), 0 <= s.box1.pending,
}
```

### An ask names a minute that has come and a reading that covers all the box's work before it

The box's work since it asked is at most a minute's work a minute. The
reading an ask names covers all the work the box did before it asked, so
once its organization has taken that reading, everything before the ask is
charged or absorbed. The work the box had done when it asked rides with
the ask only for this rule; no cell reads it.

```quint
pure def askCovers(s: System, m: Msg): bool =
  val b = boxAt(s, m.box)
  and {
    m.at <= s.now,
    b.worked - m.work <= minute * (s.now - m.at),
    m.reading <= b.readings,
    m.reading < b.readings or m.work == b.reported,
    m.reading == b.readings or m.work + b.pending <= b.reported,
  }
pure def alwaysAnAskCoversTheWorkBeforeIt(s: System): bool = s.net.every(m => m.kind != Ask or askCovers(s, m))
```

### What a box may still cost during a stop is at most one quantum of work

What the platform absorbed of a box this stop, its work not yet charged or
absorbed, and the work any lease it holds or has in flight still lets it
do, come to at most one quantum of work. A grant runs one quantum from an
ask whose earlier work was all taken, and the box has worked at most a
minute a minute since it asked. Discovered by the proof: without this
budget the bound on what was absorbed is true but not inductive.

```quint
pure def atLeastZero(x: int): int = if (x > 0) x else 0
pure def accounted(s: System, i: int): int = boxAt(s, i).reported - inFlight(s, i)
pure def owed(s: System, i: int, until: int): int =
  boxAt(s, i).absorbedThisStop + boxAt(s, i).worked - accounted(s, i) + minute * atLeastZero(until - s.now)
pure def alwaysABoxOwesAtMostAQuantum(s: System): bool = and {
  owed(s, 0, s.box0.until) <= quantum * minute,
  owed(s, 1, s.box1.until) <= quantum * minute,
  s.net.every(m => m.kind != Grant or owed(s, m.box, m.until) <= quantum * minute),
}
```

### What the platform absorbs during one stop is at most one quantum of work a box

Billing absorbs a reading first taken while builds are paused, even for
work done before the pause. A reading first taken after work resumes
follows the usual charge rule. Each box's absorbed work is at most one
quantum. The platform took the earlier readings before granting the
last lease, and that lease allows at most one quantum of work.

```quint
pure def alwaysAbsorbedWithinAQuantumPerStop(s: System): bool = and {
  0 <= s.box0.absorbedThisStop, s.box0.absorbedThisStop <= quantum * minute,
  0 <= s.box1.absorbedThisStop, s.box1.absorbedThisStop <= quantum * minute,
}
```

### Each part keeps its own rules

The wallet, the organization and each container change here only by their
own steps, under their own guards, so what each part's spec promises of
itself holds here too: no balance, credit or spend is negative, included
usage stays within what was paid for, domain holds fit under both caps,
builds are paused exactly when the committed spend reaches the cap,
with no funds or after a declined plan charge, a declined plan is unpaid, a
busy box has a run, and a box stopped at once is neither awake nor being
provisioned.

```quint
pure def alwaysEachPartKeepsItsRules(s: System): bool = and {
  B::alwaysNothingIsNegative(s.wallet), B::alwaysPausedAtTheCap(s.wallet),
  B::alwaysDomainHoldIsPaid(s.wallet), B::alwaysProjectPausedAtItsCap(s.wallet),
  B::alwaysIncludedUsageWithinWhatWasPaidFor(s.wallet), B::alwaysADeclinedPlanIsUnpaid(s.wallet),
  C::alwaysBusyHasRun(s.c0), C::alwaysBusyHasRun(s.c1),
  C::alwaysHaltedRunsNothing(s.c0), C::alwaysHaltedRunsNothing(s.c1),
}
```

### Sometimes: work paused and slept, a repeated reading was ignored, a reading was absorbed, work resumed after a stop, an ask waited for its reading, a stop absorbed most of a quantum of one box's work, a declined plan stopped work, a suspension put a box that had worked to sleep at once

```quint
pure def sometimesPausedWorkSlept(s: System): bool =
  s.wallet.buildsPaused and s.stoppedSince >= 0 and s.c0.phase == C::Hibernated and s.box0.readings >= 1
pure def sometimesARepeatedReadingWasIgnored(s: System): bool = s.repeats >= 1
pure def sometimesAReadingWasAbsorbed(s: System): bool = s.absorbed > 0
pure def sometimesWorkResumedAfterAStop(s: System): bool = s.stops >= 2 and s.stoppedSince < 0 and s.c0.phase == C::Busy
pure def sometimesAnAskWaitedForItsReading(s: System): bool =
  mayWork(s.wallet, s.org) and msgAt(s, 1).kind == Ask and not(canAnswer(s, 1))
pure def sometimesAStopAbsorbedMostOfAQuantumOfOneBox(s: System): bool =
  s.box0.absorbedThisStop >= (quantum - 1) * minute
pure def sometimesADeclinedPlanStoppedWork(s: System): bool =
  s.wallet.planDeclined and s.stoppedSince >= 0 and s.box0.readings >= 1
pure def sometimesASuspensionSleptABoxAtOnce(s: System): bool =
  s.c0.halted and s.c0.phase == C::Hibernated and s.c0.runs >= 1

pure val eval_witness_sometimesAReadingWasAbsorbed = (("makeOrganization", false), ("ask", 0), ("answer", 0), ("take", 0),
  ("provision", 0), ("restore", 0), ("startRun", 0), "passAMinute", ("meter", 0), ("spendElsewhere", 500), ("chargeReading", 0))
pure val eval_witness_sometimesPausedWorkSlept = (("makeOrganization", false), ("ask", 0), ("answer", 0), ("take", 0),
  ("provision", 0), ("restore", 0), ("startRun", 0), "passAMinute", ("meter", 0), ("spendElsewhere", 500), ("chargeReading", 0),
  ("endRun", 0), ("hibernate", 0))
pure val eval_witness_sometimesWorkResumedAfterAStop = (("makeOrganization", false), ("ask", 0), ("answer", 0), ("take", 0),
  ("provision", 0), ("restore", 0), ("startRun", 0), "passAMinute", ("meter", 0), ("spendElsewhere", 500), ("chargeReading", 0),
  ("addCard", 4242), ("topUp", 1000))
pure val eval_witness_sometimesARepeatedReadingWasIgnored = (("makeOrganization", false), ("ask", 0), ("answer", 0), ("take", 0),
  ("provision", 0), ("restore", 0), ("startRun", 0), "passAMinute", ("meter", 0), ("repeat", 0), ("chargeReading", 0),
  ("chargeReading", 0))
pure val eval_witness_sometimesAnAskWaitedForItsReading = (("makeOrganization", false), ("ask", 0), ("answer", 0), ("take", 0),
  ("provision", 0), ("restore", 0), ("startRun", 0), "passAMinute", ("meter", 0), ("ask", 0))
pure val eval_witness_sometimesAStopAbsorbedMostOfAQuantumOfOneBox = (("makeOrganization", false), ("ask", 0), ("answer", 0), ("take", 0),
  ("provision", 0), ("restore", 0), ("startRun", 0), ("spendElsewhere", 500), "passAMinute", "passAMinute", "passAMinute",
  "passAMinute", "passAMinute", "passAMinute", "passAMinute", "passAMinute", "passAMinute", ("meter", 0), ("chargeReading", 0))
pure val eval_witness_sometimesADeclinedPlanStoppedWork = (("makeOrganization", false), ("ask", 0), ("answer", 0),
  ("take", 0), ("provision", 0), ("restore", 0), ("startRun", 0), "passAMinute", ("meter", 0), ("chargeReading", 0),
  ("addCard", 4242), "declinePlan")
pure val eval_witness_sometimesASuspensionSleptABoxAtOnce = (("makeOrganization", false), ("ask", 0), ("answer", 0),
  ("take", 0), ("provision", 0), ("restore", 0), ("startRun", 0), "suspend", ("hearStop", 0))
```
