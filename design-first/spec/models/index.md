# Models

Every model call: the one gateway it goes through, the table that gives each
size its model, and the record kept of each call's input, output, usage and
outcome.
Why: [PRD, Models and records](../product/prd.md#models-and-records).

Every call goes to one gateway, surplusintelligence.ai, over its
OpenAI-compatible interface, streamed, and only to providers the gateway
marks trusted. A caller names a size from [Sizes](./sizes.md), never a
model. A chat send is asked with the chat's key; a build plan, and a build
helper's call that comes through slop.tech's own proxy, are asked with the
builds' key, so a build cannot spend what the chat needs.

## Story: Record every model call

> As slop.tech, I want every model call recorded whole, once, with its usage
> and how it ended, so that any result can be explained and any cost
> measured.

### A call is one record on its project, opened by the part that makes it

A record lives on its project, keyed by the call's id. It says where the call
came from (a chat `Turn`, a `BuildPlan`, or a build helper's `Run`), whose
call it was, the trace id that follows the send or the build it belongs to,
and the size asked for. It holds the input, the output, the usage the gateway
reported (tokens in, out, and in of them read from its cache), when the call
was first opened, when its latest attempt began and when it ended, how many
attempts it took, whether the stored copy is written, when storing it was
last tried and how long it waits before the next try. Five parties reach
it: `Chat` and `Builds` open and settle their own calls, `Box` is a build
helper's call through the proxy, which opens and settles it, `Gateway` is
the models area itself, which stores the record and loses a call nobody
settles, and `Projects` forgets a deleted project's calls.

```quint
import sizes.* from "./sizes"

type Origin = Turn | BuildPlan | Run
type Party = Chat | Builds | Box | Gateway | Projects
type Phase = Unopened | Open | Answered | Failed | Stopped | Lost | Forgotten
type Call = {
  phase: Phase, origin: Origin, size: Size, whose: str, trace: str,
  request: str, response: str, input: int, output: int, cached: int,
  opened: int, began: int, ended: int, attempts: int, kept: bool, triedAt: int, retryIn: int
}

pure val initial: Call = {
  phase: Unopened, origin: Turn, size: Normal, whose: "", trace: "",
  request: "", response: "", input: 0, output: 0, cached: 0,
  opened: 0, began: 0, ended: 0, attempts: 0, kept: false, triedAt: 0, retryIn: 0
}

pure def isEnded(p: Phase): bool = p == Answered or p == Failed or p == Stopped or p == Lost
pure def isRetryable(p: Phase): bool = p == Failed or p == Stopped or p == Lost

pure val whoseValues = Set("run_1", "person_1")
pure val traceValues = Set("trace_1", "trace_2")
pure val atValues = Set(0, 1000)
pure val nowValues = Set(1000, 700000, 1400000)
pure val inputValues = Set(0, 120)
pure val outputValues = Set(0, 40)
pure val cachedValues = Set(0, 100, 200)
```

### Only what masking leaves alone is kept

Anything in an input or output that has the form of a card number or a
secret key is masked before it is kept, in every text and number the body
holds, wherever it is kept. A card number is found among other digits too,
whatever comes before or after it. An output is kept as the reply put back
together from the pieces it streamed in, so a card number split across
pieces is masked too. The whole input and the whole output, masked and never
cut, are handed to the project by the part that asked the gateway, the input
as the call opens and the output as it ends; the project holds them until
they are stored beside the record, then lets them go. The record on the
project holds each body only up to 256 KiB:
past that its longest texts are cut, each saying how much. `clean` says a
text has nothing left to mask; how a text is masked is the shell's, and it
is never kept unmasked.

```quint
const clean: (str) => bool
pure val requestValues = Set("", "hi", "card 4242 4242 4242 4242")
pure val responseValues = Set("", "hello", "key sk-live-1")
pure def keepable(text: str): bool = text == "" or clean(text)
pure def alwaysOnlyMaskedTextIsKept(c: Call): bool = keepable(c.request) and keepable(c.response)
```

### Each origin's calls are opened by the part that makes them

A chat turn is the chat's, a build plan the builds', and a build helper's
call is opened by the proxy it came through: who opens a call says where it
came from.

```quint
pure def originOf(by: Party): Origin =
  if (by == Chat) Turn else if (by == Builds) BuildPlan else Run
```

### Opening a call starts its record, and opening it again is a retry of the same record

The proxy opens a build helper's call (`open`), the chat its turns and the
builds their plans (`openAsked`). A new id starts a record. The same id
opened again by the same part, with the same size, whose and trace, after it
failed, was stopped or was lost is a retry: the same record, one more
attempt, its outcome and usage cleared for the attempt that follows; the
same id opened by another part changes nothing. A call
that is still open, or was answered, is not opened again, so two attempts
never run at once.

```quint
pure def sameCall(c: Call, asked: Size, whose: str, trace: str): bool =
  c.size == asked and c.whose == whose and c.trace == trace
pure def opens(c: Call, asked: Size, whose: str, trace: str, request: str, at: int, origin: Origin): bool = and {
  whose != "", trace != "", at >= 0, keepable(request),
  c.phase == Unopened or (isRetryable(c.phase) and c.origin == origin and sameCall(c, asked, whose, trace) and at >= c.began),
}
pure def openedAs(asked: Size, whose: str, trace: str, request: str, at: int, origin: Origin, c: Call): Call =
  if (c.phase == Unopened)
    { ...initial, phase: Open, origin: origin, size: asked, whose: whose, trace: trace,
      request: request, opened: at, began: at, attempts: 1 }
  else
    { ...c, phase: Open, request: request, response: "", input: 0, output: 0, cached: 0,
      began: at, ended: 0, attempts: c.attempts + 1, kept: false }
pure def canOpen(c: Call, asked: Size, whose: str, trace: str, request: str, at: int, by: Party): bool =
  by == Box and opens(c, asked, whose, trace, request, at, Run)
pure def open(c: Call, asked: Size, whose: str, trace: str, request: str, at: int, by: Party): Call =
  openedAs(asked, whose, trace, request, at, Run, c)
pure def canOpenAsked(c: Call, asked: Size, whose: str, trace: str, request: str, at: int, by: Party): bool = and {
  by == Chat or by == Builds,
  opens(c, asked, whose, trace, request, at, Turn) or opens(c, asked, whose, trace, request, at, BuildPlan),
}
pure def openAsked(c: Call, asked: Size, whose: str, trace: str, request: str, at: int, by: Party): Call =
  if (opens(c, asked, whose, trace, request, at, originOf(by))) openedAs(asked, whose, trace, request, at, originOf(by), c) else c
```

### A call is settled answered, failed or stopped, with the usage the gateway reported

Only the part that asked the gateway settles, the one that opened the call,
and another part's settling changes nothing:
the proxy a build helper's call (`finish`), and the chat its turns and the
builds their plans (`finishAsked`). It holds the whole request it sent, so
what is kept is never what is sent. The usage is never negative, and what
was read from the gateway's cache is part of what went in.

```quint
pure val endingValues = Set(Answered, Failed, Stopped, Open)
pure def settles(c: Call, ending: Phase, response: str, input: int, output: int, cached: int, at: int): bool = and {
  c.phase == Open,
  ending == Answered or ending == Failed or ending == Stopped,
  keepable(response),
  input >= 0, output >= 0, cached >= 0, cached <= input, at >= c.began,
}
pure def closedWith(ending: Phase, response: str, input: int, output: int, cached: int, at: int, c: Call): Call =
  { ...c, phase: ending, response: response, input: input, output: output, cached: cached, ended: at, triedAt: at, retryIn: retryAfter }
pure def canFinish(c: Call, ending: Phase, response: str, input: int, output: int, cached: int, at: int, by: Party): bool =
  by == Box and c.origin == Run and settles(c, ending, response, input, output, cached, at)
pure def finish(c: Call, ending: Phase, response: str, input: int, output: int, cached: int, at: int, by: Party): Call =
  closedWith(ending, response, input, output, cached, at, c)
pure def canFinishAsked(c: Call, ending: Phase, response: str, input: int, output: int, cached: int, at: int, by: Party): bool = and {
  by == Chat or by == Builds,
  c.origin != Run,
  settles(c, ending, response, input, output, cached, at),
}
pure def finishAsked(c: Call, ending: Phase, response: str, input: int, output: int, cached: int, at: int, by: Party): Call =
  if (c.origin == originOf(by)) closedWith(ending, response, input, output, cached, at, c) else c
```

### A call nobody settles in ten minutes is lost

```quint
pure val lostAfter = 600000
pure def canLose(c: Call, now: int, by: Party): bool =
  by == Gateway and c.phase == Open and now >= c.began + lostAfter
pure def lose(c: Call, now: int, by: Party): Call = { ...c, phase: Lost, ended: now, triedAt: now, retryIn: retryAfter }
```

### Every opened call ends answered, failed, stopped or lost

```quint
pure def leadsToEnded(c: Call, later: Call): bool =
  c.phase == Open implies later.phase != Open
pure val fair_lose = "weak"
```

### A record is stored after its call ended, so the reply never waits for it

The reply goes to the caller as it arrives; storing the record, with the
whole input and output beside it, is a step of its own once the call has
ended, so the caller never waits on the store. Each attempt of a retried
call stores its own copy beside the others, and they stay one record of one
call until the call is forgotten; a reading shows the latest attempt whose
copy is whole and says which attempt that is. The record counts as stored
only once all three of the latest attempt are: a store of an earlier attempt
that lands after a retry keeps that attempt's copy but does not count the
record as stored. A record whose project forgot its calls while it was being
stored changes nothing on the call when it lands, and is deleted again.

```quint
pure val attemptValues = Set(1, 2, 3, 4, 5, 6, 7, 8, 9, 10)
pure def canKeep(c: Call, attempt: int, by: Party): bool =
  by == Gateway and ((isEnded(c.phase) and not(c.kept) and attempt == c.attempts) or c.phase == Forgotten)
pure def keep(c: Call, attempt: int, by: Party): Call = if (c.phase == Forgotten) c else { ...c, kept: true }
pure def alwaysKeptOnlyOnceEnded(c: Call): bool = c.kept implies isEnded(c.phase)
```

### A record that could not be stored is tried again until it is

The models area tries again a minute after the call ended, and after each
try waits twice as long as before, an hour at most, so a store that stays
down is not asked without end.

```quint
pure val retryAfter = 60000
pure val retryAtMost = 3600000
pure def canRemind(c: Call, now: int, by: Party): bool =
  by == Gateway and isEnded(c.phase) and not(c.kept) and now >= c.triedAt + c.retryIn
pure def remind(c: Call, now: int, by: Party): Call =
  { ...c, triedAt: now, retryIn: if (c.retryIn * 2 > retryAtMost) retryAtMost else c.retryIn * 2 }
pure def alwaysAnEndedCallWaitsBeforeItsNextTry(c: Call): bool =
  isEnded(c.phase) implies (c.retryIn >= retryAfter and c.retryIn <= retryAtMost)
pure def leadsToStored(c: Call, later: Call): bool =
  (isEnded(c.phase) and not(c.kept)) implies
    (later.kept or later.phase == Forgotten or later.attempts > c.attempts)
pure val fair_keep = "weak"
```

### A deleted project's calls are forgotten

Records are deleted with their project, and only then: a person's calls in a
project another owns, a team's or one shared with them, stay with that
project when the person deletes their account. A forgotten call keeps nothing of
what it was, its input, output, usage, whose it was and its trace included,
only that it was forgotten. What it cost stays only in staff's margins, as
an amount spent by the person who paid at the time of the call, with no
project, trace or call to tie it to.

```quint
pure def canForget(c: Call, by: Party): bool = by == Projects and c.phase != Unopened and c.phase != Forgotten
pure def forget(c: Call, by: Party): Call = { ...initial, phase: Forgotten }
pure def stepForgottenIsFinal(before: Call, after: Call): bool =
  before.phase == Forgotten implies after == before
```

### One record per call: what a call is never changes once it is opened

Until it is forgotten.

```quint
pure def stepOneRecordPerCall(before: Call, after: Call): bool =
  (before.phase != Unopened and after.phase != Forgotten) implies and {
    after.origin == before.origin, after.size == before.size, after.whose == before.whose,
    after.trace == before.trace, after.opened == before.opened, after.attempts >= before.attempts,
  }
```

### A failed, stopped or lost call keeps its record until it is retried or forgotten

An answered call stays answered.

```quint
pure def stepEndedCallsKeepTheirRecord(before: Call, via: str, after: Call): bool = and {
  before.phase == Answered implies (after.phase == Answered or after.phase == Forgotten),
  (before.phase == Failed or before.phase == Stopped or before.phase == Lost) implies
    (after.phase == before.phase or after.phase == Forgotten or ((via == "open" or via == "openAsked") and after.attempts == before.attempts + 1)),
}
```

### Usage is never negative and times run forward

A forgotten call has no usage and no times left to tell.

```quint
pure def alwaysUsageIsSound(c: Call): bool = and {
  c.input >= 0, c.output >= 0, c.cached >= 0, c.cached <= c.input, c.attempts >= 0,
  (c.phase != Unopened and c.phase != Forgotten) implies (c.attempts >= 1 and c.opened <= c.began),
  isEnded(c.phase) implies c.began <= c.ended,
}
```

### Sometimes a retried call is answered and stored as one record

```quint
pure def sometimesRetriedThenAnswered(c: Call): bool = c.phase == Answered and c.attempts >= 2 and c.kept
pure val eval_witness_sometimesRetriedThenAnswered = (
  ("open", Normal, "run_1", "trace_1", "hi", 0, Box),
  ("finish", Failed, "", 0, 0, 0, 1000, Box),
  ("open", Normal, "run_1", "trace_1", "hi", 1000, Box),
  ("finish", Answered, "hello", 120, 40, 100, 1000, Box),
  ("keep", 2, Gateway),
)
```

### Sometimes a failed call is stored

```quint
pure def sometimesFailedIsStored(c: Call): bool = c.phase == Failed and c.kept
```

### Sometimes a stopped call is stored

```quint
pure def sometimesStoppedIsStored(c: Call): bool = c.phase == Stopped and c.kept
```

### Sometimes a call is lost

```quint
pure def sometimesLost(c: Call): bool = c.phase == Lost
```

### Sometimes a record is stored only on a later try

```quint
pure def sometimesStoredOnALaterTry(c: Call): bool = c.kept and c.triedAt > c.ended
pure val eval_witness_sometimesStoredOnALaterTry = (
  ("openAsked", High, "person_1", "trace_1", "hi", 0, Chat),
  ("finishAsked", Answered, "hello", 120, 40, 0, 1000, Chat),
  ("remind", 700000, Gateway),
  ("keep", 1, Gateway),
)
```

### Sometimes a project's calls are forgotten

```quint
pure def sometimesForgotten(c: Call): bool = c.phase == Forgotten
```

## Story: Read a call's record

> As slop.tech support, I want to read what a call was asked and answered,
> so that I can explain a result; and as its owner, I want every such
> reading recorded.

Why: [PRD, Staff](../product/prd.md#staff) and
[Privacy and records](../product/prd.md#privacy-and-records).

The records of a build are its calls and its log: each step with how far
it got, the last check that failed, and what each helper ran and which
addresses it reached, kept beside the calls under the build's trace.

### Only staff read a record, and each opening of one is recorded once

A record is read by staff alone, and only for a reason they name; a reason
of only spaces is no reason. A list of calls shows whose each call was, its
trace and its usage, so reading the list is a reading too. Staff name the
reason once, as they open the records of one send or build, and that
opening is added to the readings, with who opened them, why and when,
through the support access of
[identity](../identity/index.md#story-answer-a-support-question); the
person sees that list in Settings. Reading the list and each call under
the same opening adds nothing more, so one opening is one entry and the
same opening is never listed twice. Nobody else, the project's owner
included, reads a record, and a reading with no reason is refused and adds
nothing.

```quint
type Reader = Staff | Owner | Member | Helper
type Reading = { who: str, reason: str, at: int }

pure val reasonValues = Set("", "a ticket")
pure val readingsValues = Set(List(), List({ who: "staff_1", reason: "a ticket", at: 0 }))
pure def mayReadRecord(r: Reader, reason: str): bool = r == Staff and reason != ""
pure def readingsAfter(readings: List[Reading], r: Reader, who: str, reason: str, at: int): List[Reading] =
  if (mayReadRecord(r, reason) and not(readings.includes({ who: who, reason: reason, at: at }))) readings.append({ who: who, reason: reason, at: at }) else readings

pure def lawOnlyStaffReadARecord(r: Reader, reason: str): bool =
  mayReadRecord(r, reason) implies (r == Staff and reason != "")
pure def lawEachOpeningIsRecordedOnce(readings: List[Reading], r: Reader, who: str, reason: str, at: int): bool = and {
  mayReadRecord(r, reason) implies readingsAfter(readings, r, who, reason, at).includes({ who: who, reason: reason, at: at }),
  readingsAfter(readingsAfter(readings, r, who, reason, at), r, who, reason, at) == readingsAfter(readings, r, who, reason, at),
  not(mayReadRecord(r, reason)) implies readingsAfter(readings, r, who, reason, at) == readings,
}
```

## Story: Tools for models

> As the control plane, I want the models area's tools declared beside its
> machine, so that what the proxy may do is checked against the spec.

### Models declares its tools

The proxy opens and settles a build helper's call; nothing else may. The
chat opens each call a turn's helper makes before the gateway is asked, and
settles it once the call has ended, so a call whose answer never comes is
lost after ten minutes. A project's purge forgets each of its calls.

```quint
import tool as T from "../kinds/tool"
import wire as W from "../kinds/wire"

pure val acceptProjectsPurgeModels: W::Wire = {
  name: "projectsPurgeModels", side: W::Accept, from: "projects",
  after: Set("purge"), to: "models",
  does: "forget", as: "Projects", onRefused: W::Drop, machine: reflected
}

pure val acceptChatAskModels: W::Wire = {
  name: "chatAskModels", side: W::Accept, from: "chat",
  after: Set("open"), to: "models",
  does: "openAsked", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val acceptChatSettleModels: W::Wire = {
  name: "chatSettleModels", side: W::Accept, from: "chat",
  after: Set("record"), to: "models",
  does: "finishAsked", as: "Chat", onRefused: W::Drop, machine: reflected
}

pure val acceptBuildsAskModels: W::Wire = {
  name: "buildsAskModels", side: W::Accept, from: "builds",
  after: Set("open"), to: "models",
  does: "openAsked", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val acceptBuildsSettleModels: W::Wire = {
  name: "buildsSettleModels", side: W::Accept, from: "builds",
  after: Set("record"), to: "models",
  does: "finishAsked", as: "Builds", onRefused: W::Drop, machine: reflected
}

pure val toolOpenModels: T::Tool = {
  name: "open", fullName: "models_open", does: T::Sends("open"), as: Set("Box"),
  needs: "Nothing", surfaces: Set(T::Run), machine: reflected
}
pure val toolSettleModels: T::Tool = {
  name: "settle", fullName: "models_settle", does: T::Sends("finish"), as: Set("Box"),
  needs: "Nothing", surfaces: Set(T::Run), machine: reflected
}
```
