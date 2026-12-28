# Delivery

What every message between two cells can rely on, proved once for every
wire: the emitting cell writes the message to its outbox in the same commit
as the step that caused it, the network repeats and reorders what is in
flight, the receiving cell remembers in its inbox every message it applied
or refuses one it cannot apply yet, and either cell can crash, alone or
with the other, between its commit and its next send. Nothing here knows an
area: a message is its number, the emitting cell's outbox sequence.

The receiving cell forgets an inbox row 30 days after it applied it. That
is outside this model, and safe only while no copy of a message is still in
flight, and no outbox still holds it, 30 days after the receiver applied it.

## Story: A message between cells is applied once

> As an area that sends another area a message, I want it applied exactly
> once, whatever the network and the cells do, so that a charge is never
> lost and never taken twice.

### Delivery is the outbox, the network, the inbox and the replies in flight

`emitted` counts the steps the emitting cell committed, each with one
outbox row numbered after it. The outbox holds the rows not yet
acknowledged; the network the copies in flight, oldest first; the inbox the
numbers the receiving cell applied; `applied` how many times it applied
one; the replies in flight the acknowledgements on their way back. Each
cell is up or down on its own. A cell that is down neither commits, sends,
applies nor reads a reply until it restarts; the other cell and the network
go on. `made`, `repeats`, `refusals` and `crashedWithPending` only record
what happened, for the rules below: the numbers emitted, the repeats the
inbox dropped, the copies the receiver refused, and whether a cell ever
crashed with a message unacknowledged.

```quint
type Delivery = {
  emitted: int,
  made: Set[int],
  outbox: Set[int],
  net: List[int],
  inbox: Set[int],
  applied: int,
  acks: List[int],
  senderDown: bool,
  receiverDown: bool,
  repeats: int,
  refusals: int,
  crashedWithPending: bool,
}

pure val initial: Delivery = {
  emitted: 0, made: Set(), outbox: Set(), net: List(), inbox: Set(), applied: 0, acks: List(),
  senderDown: false, receiverDown: false, repeats: 0, refusals: 0, crashedWithPending: false,
}

pure val idValues = Set(1, 2, 3, 4)
pure val jValues = Set(0, 1, 2, 3)
```

### A step commits with its outbox row

The emitting cell's step and the row that carries its message are one
commit: there is no moment at which the step happened and the message does
not exist.

```quint
pure def canCommitStep(d: Delivery): bool = not(d.senderDown)
pure def commitStep(d: Delivery): Delivery =
  { ...d, emitted: d.emitted + 1, made: d.made.union(Set(d.emitted + 1)), outbox: d.outbox.union(Set(d.emitted + 1)) }
```

### An outbox row is sent again until it is acknowledged

The emitting cell's pump puts a copy of any row still in its outbox on the
network, as often as it runs.

```quint
pure def canPumpRow(d: Delivery, id: int): bool = not(d.senderDown) and d.outbox.contains(id)
pure def pumpRow(d: Delivery, id: int): Delivery = { ...d, net: d.net.append(id) }
```

### A message is applied only if the inbox has not seen it, and is always acknowledged

The receiving cell checks its inbox first. A number it has seen is only
acknowledged; a new one is applied, remembered and acknowledged in one
commit.

```quint
pure def canDeliver(d: Delivery, j: int): bool = not(d.receiverDown) and 0 <= j and j < d.net.length()
pure def deliver(d: Delivery, j: int): Delivery =
  val id = d.net.nthOr(j, 0)
  val rest = { ...d, net: d.net.removeAt(j), acks: d.acks.append(id) }
  if (d.inbox.contains(id)) { ...rest, repeats: d.repeats + 1 }
  else { ...rest, inbox: d.inbox.union(Set(id)), applied: d.applied + 1 }
```

### A message the receiver cannot apply yet is refused, and stays in the outbox

A receiving cell that has no lease for the step a message causes refuses
it: it applies nothing, remembers nothing and acknowledges nothing, so the
sender's row stays and the pump sends it again. A number the inbox has seen
is acknowledged before anything else is asked of it.

```quint
pure def canRefuse(d: Delivery, j: int): bool =
  not(d.receiverDown) and 0 <= j and j < d.net.length() and not(d.inbox.contains(d.net.nthOr(j, 0)))
pure def refuse(d: Delivery, j: int): Delivery = { ...d, net: d.net.removeAt(j), refusals: d.refusals + 1 }
```

### An acknowledgement removes the outbox row

```quint
pure def canTakeAck(d: Delivery, j: int): bool = not(d.senderDown) and 0 <= j and j < d.acks.length()
pure def takeAck(d: Delivery, j: int): Delivery =
  { ...d, acks: d.acks.removeAt(j), outbox: d.outbox.exclude(Set(d.acks.nthOr(j, 0))) }
```

### The network repeats any message in flight

```quint
pure def canRepeat(d: Delivery, j: int): bool = 0 <= j and j < d.net.length()
pure def repeat(d: Delivery, j: int): Delivery = { ...d, net: d.net.append(d.net.nthOr(j, 0)) }
```

### A crash loses what a cell held in memory, never its tables

Either cell can crash while the other runs. The sender loses the replies it
had not yet read, the receiver those it had not yet sent; the outbox and the
inbox are rows, kept.

```quint
pure def canCrashSender(d: Delivery): bool = not(d.senderDown)
pure def crashSender(d: Delivery): Delivery =
  { ...d, senderDown: true, acks: List(), crashedWithPending: d.crashedWithPending or d.outbox.size() > 0 }

pure def canRestartSender(d: Delivery): bool = d.senderDown
pure def restartSender(d: Delivery): Delivery = { ...d, senderDown: false }

pure def canCrashReceiver(d: Delivery): bool = not(d.receiverDown)
pure def crashReceiver(d: Delivery): Delivery =
  { ...d, receiverDown: true, acks: List(), crashedWithPending: d.crashedWithPending or d.outbox.size() > 0 }

pure def canRestartReceiver(d: Delivery): bool = d.receiverDown
pure def restartReceiver(d: Delivery): Delivery = { ...d, receiverDown: false }
```

## Story: Nothing is lost and nothing is taken twice

> As an area that receives messages, I want each one once, so that my
> rules see every message and no message twice.

### A message is applied at most once, however often it arrives

```quint
pure def alwaysAppliedOnce(d: Delivery): bool = d.applied == d.inbox.size()
```

### Only messages that were emitted are kept, sent, applied or acknowledged

```quint
pure def emittedId(d: Delivery, id: int): bool = 1 <= id and id <= d.emitted
pure def alwaysOnlyEmitted(d: Delivery): bool = and {
  d.emitted >= 0,
  d.made.forall(id => emittedId(d, id)),
  d.outbox.forall(id => d.made.contains(id)),
  d.inbox.forall(id => d.made.contains(id)),
  d.net.every(id => d.outbox.contains(id) or d.inbox.contains(id)),
  d.acks.every(id => d.inbox.contains(id)),
}
```

### An outbox row goes only after the receiver applied it

Every message emitted is still in the outbox or already applied. That holds
across a crash between a commit and its send, since a crash keeps both
tables.

```quint
pure def alwaysKeptUntilApplied(d: Delivery): bool = d.made.forall(id => d.outbox.contains(id) or d.inbox.contains(id))
```

### Sometimes a repeated message is dropped by the inbox

```quint
pure def sometimesRepeatDropped(d: Delivery): bool = d.repeats > 0 and d.applied > 0
```

### Sometimes a cell crashes with a message unsent, and the message is still applied once

```quint
pure def sometimesCrashLosesNothing(d: Delivery): bool =
  d.crashedWithPending and not(d.senderDown) and not(d.receiverDown) and d.emitted > 0 and d.outbox.size() == 0 and d.applied == d.emitted

pure val eval_witness_sometimesCrashLosesNothing = (
  "commitStep", "crashSender", "restartSender", ("pumpRow", 1), ("deliver", 0), ("takeAck", 0),
)
```

### Sometimes the receiver applies a message while the sender is down

```quint
pure def sometimesAppliedWhileSenderDown(d: Delivery): bool = d.senderDown and not(d.receiverDown) and d.applied > 0

pure val eval_witness_sometimesAppliedWhileSenderDown = (
  "commitStep", ("pumpRow", 1), "crashSender", ("deliver", 0),
)
```

### Sometimes a refused message is sent again and applied once

```quint
pure def sometimesRefusedThenApplied(d: Delivery): bool =
  d.refusals > 0 and d.emitted > 0 and d.outbox.size() == 0 and d.applied == d.emitted

pure val eval_witness_sometimesRefusedThenApplied = (
  "commitStep", ("pumpRow", 1), ("refuse", 0), ("pumpRow", 1), ("deliver", 0), ("takeAck", 0),
)
```

## Story: Budget paid compute before opening a machine

> As a wallet owner, I want a bounded machine lease reserved before it opens.

### A default Boat lease reserves its $0.036 hourly provider price at 1.80 credits per dollar

A task reserves a six-hour lease before taking a fresh machine or a warm
spare. At this price the reservation is 777,600 wallet units. Stopping the
task releases the unused portion after the provider confirms usage.
The lease has a fixed provider TTL. Renewing requires a new reservation;
a running machine is never extended for free. The provider's cumulative
usage receipt, read after stopping, settles the operation. Missing receipts
keep the reservation and are reconciled before more paid work. A failed create is recovered by its billing labels when the provider lists it; otherwise the unknown reservation remains pending.

Native builds, previews and submissions use the [native runner budget](../builds/#native-work-requires-authoritative-pricing-and-an-enforceable-credit-budget-on-every-operating-system).
A Slop host must confirm the fixed tariff and enforce the deadline. A GitHub
workflow pays its own execution costs. A separate Slop device preview still
reserves credits. History, refresh, stopping and downloads remain free.

```quint
pure def boatReserveUnits(seconds: int): int = if (seconds <= 0) 0 else (seconds * 36000 * 18 + 17999) / 18000
```

### Generation reservations use the current catalog price and bounded output

The gateway reads `/v1/models` prices and `/api/markets` trusted-offer discounts before each paid attempt. Prices are estimates, never settlement costs. An unavailable catalog blocks paid work. A market with no published trusted discount shows no estimate. Input bytes plus framing overhead conservatively budget text input; the output limit is sent to the provider. The provider receipt still determines actual cost and any unexpected excess remains payable.

```quint
pure def generationReserveUnits(inputBytes: int, outputTokens: int, inputNano: int, outputNano: int): int =
  if (inputBytes < 0 or outputTokens <= 0 or inputNano <= 0 or outputNano <= 0) 0
  else ((inputBytes + 512) * inputNano + outputTokens * outputNano + 199) / 200
```
