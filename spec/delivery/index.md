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

For a tool request, the cell remembers a successful write for 24 hours
under the caller, tool and idempotency key. Only a matching input may
replay that result. A different input with the same key is refused before
any list or wallet update. Another caller has a separate key space.
Read requests always see current state.

When a caller supplies a thread for a PRD request, check the destination
in the same project before accepting new work. A thread with recorded Chat
activity cannot take a new request. A matching retry still returns the
original receipt after the thread starts. The caller cannot override this
check through the request body.

Project creation and changes to shared chat appear in Activity once per
accepted action. Private attachment drafts stay out of Activity. Retrying
a recorded action can fill in a missing entry after a list write failed.
The entry keeps its original time, actor, channel and description, even
after a rename. When Activity is unavailable, the caller can retry the
same request without starting a second project or turn. A delayed project
list update does not delay its Activity entry. A chat action belongs to
its organization, project and thread.
Two projects can start a thread with the same name at the same time.
Each start has its own entry. Repairing history never rolls back the
current project or thread.

A provider callback can arrive before the work that caused it finishes.
The receiver acknowledges a verified callback after committing its events.
If the local runner is already sending work, that sender picks up any new
outbox rows on its next pass. The callback must not wait on the sender
that is waiting for its acknowledgement.

A terminal purge wins over replay. A thread keeps only the fact of its
erasure. A purged project still answers the project status read, delivers
its remaining charges and finishes cleanup. Other tools cannot recover a
stored reply, old messages are acknowledged without applying them, and
a late result cannot restore work removed from the outbox. Existing
subscriptions to erased content end and new ones are refused. These
restrictions survive a restart.

Each saved cell records its own name. Opening it for a different cell
fails. An operator can list named snapshots or check one with
`cells verify-log --sqlite`. A filename cannot establish identity.
The check is read-only and requires one matching cell. Each selected
machine needs a log numbered from one through its saved sequence, and
each stream needs its machine. A starting sequence narrows the events
checked while the sequence check still covers the whole stream. Each
checked event identifies a valid source cell. Tool calls start here,
while a delivered message can originate in another cell. Empty,
erased and partially retained logs cannot establish a complete history.
The check never reconstructs state, replays work or exports team activity.
The old `cells replay` command refuses before reading or writing anything.

Staff can list the cell records reported to Control. Pages show the most
recent updates first, breaking ties by cell name. A filter matches literal
text. Inspection requires the exact name. The CLI follows every page and
reports a malformed or repeated page instead of showing an incomplete list.
Each record shows when that cell last reported a change. It includes the
number of machines, pending outbox entries and whether the cell is erased.
It excludes the contents of a machine or message. A missing report leaves
the counts unknown. An empty listing cannot establish that no cells exist.

After commands and message delivery, report changed counts to Control
without delaying the result. Opening a view does not create a report.
If reporting fails, try again after the next command or delivery, even
after restart. A late report cannot replace a newer observation, including
two changes in the same millisecond. Erasure supersedes all older reports.
While delivery is slow, keep one report in flight and remember only the
latest update. A stalled write cannot block reporting indefinitely.

When one step starts several tasks, save one outgoing job per task in
that step. Each job has its own delivery key and retry schedule. A
failure delivering one job does not replay its accepted siblings.
An event affecting several threads sends a separate message on the
declared wire for each affected thread. Each has its own outbox ID and
carries the same committed event position for ordering at its target.

For a complete membership or billing roster snapshot from the sign-in
service, the cell remembers the latest committed revision for that listener
and key. An older or repeated snapshot is acknowledged without overwriting
the current one. The revision advances only when the cell commits the
corresponding transition. This ordering applies only to complete snapshots.
Payments and other individual events each still require their own receipt.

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
network, as often as it runs. While a row is being sent, that cell can
start another delivery and wake its timers without starting a second
attempt on the same row. A separate wake within fifteen minutes lets a
restarted cell find unfinished work. Its alarm can return while work runs.
After delivery, the cell projects the resulting state and schedules its
next wake, including work queued during delivery.

When an area's view includes other records, settle its due timers before
a command or incoming message selects a record and before opening that
view. A late alarm must not leave an expired offer active on the default
view. An unrelated area's timers need not run to open it.

A message attempt lasts at most two minutes. A provider job gets up to
one hour per attempt so the longest build, including checks and deployment,
can finish. A timeout follows the same backoff and idempotency rules as a
temporary failure. An ordinary job stops after eight unsuccessful attempts.
Cleanup that must finish continues to retry temporary failures at the
capped backoff.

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
