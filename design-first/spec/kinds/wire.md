# Wire

A durable cross-area message route between two cells: the emitting machine
declares the `Emit` side beside the steps that cause it, and the receiving
machine declares the `Accept` side beside the step and sender it delivers into.
Every wire is checked on both sides and matched across the whole project before
any code is generated (SPEC.md, "Kinds and instances").

## A wire between two machines

### A wire names itself, its side, the emitting machine and steps, the receiving machine, step and sender, and what happens if refused

`name` uniquely identifies the wire across the project. `side` is `Emit` in the
emitting spec and `Accept` in the receiving spec. `from` and `to` name the
generated modules (`reflected.spec`). `after` lists the transitions on `from`
after which the emitting cell may send a message on this wire. `does` names the
transition on `to` that handles delivery, and `as` the sender it delivers as
(empty when `to` has no sender). `onRefused` says how the receiving cell
records a rejected delivery (`Drop`, `Absorb`, or `Alert`).

```quint
import machine.* from "../machine"

type Side = Emit | Accept
type OnRefused = Drop | Absorb | Alert
type Wire = {
  name: str,
  side: Side,
  from: str,
  after: Set[str],
  to: str,
  does: str,
  as: str,
  onRefused: OnRefused,
  machine: MachineRef,
}
```

### Every wire has a non-empty name, endpoints, target step, and at least one triggering step

```quint
pure def wfWireFieldsNonEmpty(w: Wire): Set[str] =
  Set(
    if (w.name == "") "name" else "",
    if (w.from == "") "from" else "",
    if (w.to == "") "to" else "",
    if (w.does == "") "does" else "",
    if (w.after.size() == 0) "after" else ""
  ).filter(s => s != "")
```

### Each side of a wire belongs to the spec that declares it

An `Emit` wire lives in its `from` spec; an `Accept` wire lives in its `to`
spec.

```quint
pure def wfOwnsItsSide(w: Wire): Set[(str, str)] =
  if (w.side == Emit) (if (w.from == w.machine.spec) Set() else Set((w.from, w.machine.spec)))
  else (if (w.to == w.machine.spec) Set() else Set((w.to, w.machine.spec)))
```

### Every triggering step of an Emit wire exists on the emitting machine

```quint
pure def wfEmitStepsExist(w: Wire): Set[str] =
  if (w.side == Emit) w.after.filter(s => not(w.machine.steps.contains(s)))
  else Set()
```

### The target step of an Accept wire exists on the receiving machine

```quint
pure def wfAcceptStepExists(w: Wire): Set[str] =
  if (w.side == Accept) (if (w.machine.steps.contains(w.does)) Set() else Set(w.does))
  else Set()
```

### The sender of an Accept wire is admitted by the target step's guard, or empty where the receiving machine names no sender

```quint
pure def wfAcceptSenderAdmitted(w: Wire): Set[(str, str)] =
  if (w.side == Emit) Set()
  else if (w.machine.senders.size() == 0) (if (w.as == "") Set() else Set((w.does, w.as)))
  else if (w.machine.admits.contains((w.does, w.as))) Set()
  else Set((w.does, w.as))
```

### No two wires on the same side share a name

```quint
pure def wfAllDistinctPerSide(ws: List[Wire]): Set[(str, Side)] =
  ws.indices()
    .filter(i => ws.indices().exists(j => i != j and ws.nth(i).name == ws.nth(j).name and ws.nth(i).side == ws.nth(j).side))
    .map(i => (ws.nth(i).name, ws.nth(i).side))
```

### Every Emit wire has a matching Accept wire with the same contract, and every Accept wire has a matching Emit wire

Both sides must agree on `name`, `from`, `after`, `to`, `does`, `as`, and
`onRefused`.

```quint
pure def sameWireContract(a: Wire, b: Wire): bool =
  a.name == b.name and a.from == b.from and a.after == b.after and
  a.to == b.to and a.does == b.does and a.as == b.as and a.onRefused == b.onRefused

pure def wfAllSidesMatch(ws: List[Wire]): Set[str] =
  ws.indices()
    .filter(i => not(ws.indices().exists(j =>
      ws.nth(j).side != ws.nth(i).side and sameWireContract(ws.nth(i), ws.nth(j)))))
    .map(i => ws.nth(i).name)
```
