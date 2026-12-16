# Chat

One conversation per project, kept for the project's life: every message,
who sent it, what the reply said and what it used. A send is a turn: it
checks access, reserves each helper attempt, and either lands as one
version of the design or changes nothing and retains actual provider charges.
Why: [PRD, Workspace and chat](../product/prd.md#workspace-and-chat).

## Story: Design by chatting

> As a person designing an app, I want to say what I want, with any comments
> I left on elements, and have the design and its stories change together as
> one version, so that I never have to edit code or keep the two in step.

A send carries its words, the comments it takes from the composer, the size
it was sent at and why it was sent: a message, a story saved as a send
("Save and update design"), or a story saved earlier that the design has not
caught up with ("Update design"). Billing checks the sender's plan, available
credits and unsettled receipts before the helper is asked. The helper's answer is
a change the [design](../design/) takes whole as one version or refuses
whole. The helper names a screen it keeps unchanged by its id and name
alone, and the chat gives the design that screen's page as it was shown, so
what a send costs to write grows with what it changes, not with the size of
the design. The reply streams while the helper writes, and ends as a plain
summary that links the screens and stories it touched; it never shows code
or the helper's thinking. Every call the helper makes is recorded by
[models](../models/).

### A conversation is its finished turns, the turn running now, the turns waiting, and the next turn's number

A turn knows who sent it, its words, its size, why it was sent and the story
it was sent for, the comments it carries and the screens those comments are
on, where it is, the version it landed as, whether its answer was repaired,
the calls it opened, the reply so far, the screens and stories it touched,
and why it failed. The conversation also knows whether the project is
still being set up and which calls were opened and are not recorded yet.
Nothing runs at first. The person sends; projects sends the prompt a project
was made from; billing answers whether the sender has access; the design says
which version a turn landed as; and the helper is the chat's own work that
asks the model.

```quint
import sizes.* from "../models/sizes"

type Sender = Person | Projects | Billing | Design | Helper
type Cause = Message | StoryEdit | StoryUpdate
type Phase = Queued | Reserving | Asked | Applying | Applied | AskedBack | Failed | Stopped | Cancelled
type Why = NoReason | OutOfCalls | NotOnPlan | Closed | Unreachable | Busy | Malformed | DroppedIds | OutOfScope | NotAsWritten | Overtaken
type Turn = {
  id: int, who: str, text: str, modelSize: Size, cause: Cause, story: int, comments: List[int], scope: List[int],
  phase: Phase, revision: int, repairs: int, calls: List[str], reply: str, screens: List[int], stories: List[int], why: Why
}
type Conversation = { done: List[Turn], current: Turn, busy: bool, queue: List[Turn], next: int, prompted: bool, provisioning: bool, unrecorded: Set[str] }

pure val noIds: List[int] = List()
pure val noCalls: List[str] = List()
pure val noTurn: Turn = {
  id: 0, who: "", text: "", modelSize: Normal, cause: Message, story: 0, comments: noIds, scope: noIds,
  phase: Queued, revision: -1, repairs: 0, calls: noCalls, reply: "", screens: noIds, stories: noIds, why: NoReason
}
pure val initial: Conversation = { done: List(), current: noTurn, busy: false, queue: List(), next: 1, prompted: false, provisioning: false, unrecorded: Set() }

pure def isRunning(p: Phase): bool = p == Reserving or p == Asked or p == Applying
pure def started(t: Turn): Turn = { ...t, phase: Reserving }
pure def runs(c: Conversation, turn: int, p: Phase): bool = c.busy and c.current.id == turn and c.current.phase == p

pure def startNext(done: List[Turn], c: Conversation): Conversation =
  if (c.queue.length() > 0) { ...c, done: done, current: started(c.queue.nthOr(0, noTurn)), queue: c.queue.removeAt(0), busy: true }
  else { ...c, done: done, current: noTurn, busy: false }

pure def movedOn(finished: Turn, c: Conversation): Conversation =
  startNext(c.done.append(finished), c)

pure val whoValues = Set("person_1")
pure val textValues = Set("", "Add a booking screen")
pure val modelSizeValues = Set(Normal, High)
pure val storyValues = Set(0, 2)
pure val commentsValues = Set(noIds, List(3, 4))
pure val scopeValues = Set(noIds, List(1))
pure val turnValues = Set(1, 2)
```

### One send runs at a time, and the rest wait in order

A send made while another runs waits, labelled "Runs after the current
change"; when the running one ends, the oldest waiting send starts.
Projects marks a new conversation as setting up before its first message.
During setup the prompt and later messages wait in order, visible and
cancellable, without asking billing or the helper. When Projects reports
that all four parts are ready, the oldest remaining send starts. Outside
setup, a send starts at once when nothing runs.

```quint
pure def alwaysOneSendRunsAtATime(c: Conversation): bool =
  (c.busy iff isRunning(c.current.phase)) and c.next >= 1 and
  (if (c.provisioning) not(c.busy) else (not(c.busy) implies c.queue.length() == 0))

pure def canProjectReady(c: Conversation, active: bool, by: Sender): bool =
  by == Projects and not(c.busy) and active == c.provisioning and (active or c.next == 1)
pure def projectReady(c: Conversation, active: bool, by: Sender): Conversation =
  if (active) startNext(c.done, { ...c, provisioning: false }) else { ...c, provisioning: true }

pure def stepTheOldestWaitingSendStartsNext(before: Conversation, via: str, after: Conversation): bool =
  (after.busy and after.current.id != before.current.id) implies
    (if (via == "send" or via == "prompt") not(before.busy) else after.current.id == before.queue.nthOr(0, noTurn).id)
```

### A send is a message, a story edit or a story update, and says something

A message has words or comments and names no story; a story update names
the story the design has not caught up with; a story edit names the story it
saves, or none when the story is new and the design has not given it an id
yet.

```quint
pure def sendable(text: str, cause: Cause, story: int, comments: List[int]): bool =
  story >= 0 and (cause == Message implies story == 0) and (cause == StoryUpdate implies story >= 1) and
  (cause != Message or text != "" or comments.length() > 0)

pure def queued(t: Turn, c: Conversation): Conversation =
  val counted = { ...c, next: c.next + 1 }
  if (c.provisioning or c.busy) { ...counted, queue: c.queue.append(t) } else { ...counted, current: started(t), busy: true }

pure def canSend(c: Conversation, who: str, text: str, modelSize: Size, cause: Cause, story: int, comments: List[int], scope: List[int], by: Sender): bool =
  by == Person and who != "" and sendable(text, cause, story, comments)
pure def send(c: Conversation, who: str, text: str, modelSize: Size, cause: Cause, story: int, comments: List[int], scope: List[int], by: Sender): Conversation =
  queued({ ...noTurn, id: c.next, who: who, text: text, modelSize: modelSize, cause: cause, story: story, comments: comments, scope: scope }, c)
```

### The prompt a project was made from is sent once, and waits behind any send made before it

It enters the queue at Normal, sent by the person who made the project
as soon as the project is made, so it is usually the first message. It is sent only once; a
send someone makes before the prompt arrives is not lost, and the prompt
waits behind it like any other send.

```quint
pure def canPrompt(c: Conversation, who: str, text: str, by: Sender): bool =
  by == Projects and not(c.prompted) and who != "" and text != ""
pure def prompt(c: Conversation, who: str, text: str, by: Sender): Conversation =
  { ...queued({ ...noTurn, id: c.next, who: who, text: text }, c), prompted: true }

pure def stepThePromptIsSentOnce(before: Conversation, via: str, after: Conversation): bool =
  (before.prompted implies after.prompted) and (via == "prompt" implies not(before.prompted))
```

### The conversation keeps every turn for the project's life

A turn is added, and a finished turn is kept as it finished; nothing is
taken out or changed afterwards.

```quint
pure def stepTheConversationIsKept(before: Conversation, after: Conversation): bool =
  after.next >= before.next and
  (after.done == before.done or after.done == before.done.append(after.done.nthOr(before.done.length(), noTurn)))
```

### Billing checks the sender’s access before the helper is asked

A plan that excludes the chosen model, a closed account, exhausted credits
or a pending receipt ends the turn with the reason before any model is
asked. The next send can then start. A late approval for a stopped turn
releases its access hold without sending a provider request.

```quint
pure def canDecide(c: Conversation, turn: int, granted: bool, refusal: Why, by: Sender): bool =
  by == Billing and turn >= 1 and turn < c.next and (granted or refusal == OutOfCalls or refusal == NotOnPlan or refusal == Closed)
pure def decide(c: Conversation, turn: int, granted: bool, refusal: Why, by: Sender): Conversation =
  if (not(runs(c, turn, Reserving))) c
  else if (granted) { ...c, current: { ...c.current, phase: Asked } }
  else movedOn({ ...c.current, phase: Failed, why: refusal }, c)

pure val refusalValues = Set(OutOfCalls, NotOnPlan, Closed, NoReason)
```

### While the helper writes, the reply so far is shown

```quint
pure def canProgress(c: Conversation, turn: int, reply: str, by: Sender): bool = by == Helper and runs(c, turn, Asked)
pure def progress(c: Conversation, turn: int, reply: str, by: Sender): Conversation = { ...c, current: { ...c.current, reply: reply } }

pure val replyValues = Set("", "Added a booking screen")
```

### The helper opens each call before it asks, and a send opens its first call and at most its one repair

A call is opened, with what it asks, before the gateway is asked, and only
while its send waits on the helper: the first call, and a second only once
the send's one repair is under way. A call is new: no turn opened it before.
A waiting send has opened no call.

```quint
pure def canOpen(c: Conversation, turn: int, call: str, request: str, began: int, by: Sender): bool =
  by == Helper and runs(c, turn, Asked) and call != "" and not(c.current.calls.includes(call)) and
  c.current.calls.length() == c.current.repairs and not(c.unrecorded.contains(call)) and
  not(c.done.some(t => t.calls.includes(call)))
pure def open(c: Conversation, turn: int, call: str, request: str, began: int, by: Sender): Conversation =
  { ...c, current: { ...c.current, calls: c.current.calls.append(call) }, unrecorded: c.unrecorded.union(Set(call)) }

pure def alwaysASendOpensItsCallAndRepairAtMost(c: Conversation): bool =
  c.current.calls.length() <= c.current.repairs + 1 and c.queue.every(t => t.calls.length() == 0)

pure val callValues = Set("call_1", "call_2")
pure val requestValues = Set("{}")
pure val beganValues = Set(0)
```

### Every call the helper opened is recorded once, whatever became of its turn

A call is recorded with what was answered, its usage and how it ended, even
when its turn was stopped meanwhile; a call is recorded only while it waits
to be, so never twice.

```quint
pure def callsOf(c: Conversation, turn: int): List[str] =
  if (c.current.id == turn) c.current.calls else c.done.select(t => t.id == turn).nthOr(0, noTurn).calls

pure def canRecord(c: Conversation, turn: int, call: str, ending: str, response: str, input: int, output: int, cached: int, began: int, ended: int, by: Sender): bool =
  by == Helper and turn >= 1 and callsOf(c, turn).includes(call) and c.unrecorded.contains(call) and
  Set("Answered", "Failed", "Stopped").contains(ending) and input >= 0 and output >= 0 and cached >= 0 and cached <= input and began <= ended
pure def record(c: Conversation, turn: int, call: str, ending: str, response: str, input: int, output: int, cached: int, began: int, ended: int, by: Sender): Conversation =
  { ...c, unrecorded: c.unrecorded.exclude(Set(call)) }

pure val endingValues = Set("Answered", "Failed", "Stopped")
pure val responseValues = Set("{}")
pure val inputValues = Set(0, 120)
pure val outputValues = Set(0, 40)
pure val cachedValues = Set(0)
pure val endedValues = Set(1000)

pure def sometimesACallWasRecorded(c: Conversation): bool =
  c.current.calls.some(x => not(c.unrecorded.contains(x))) or c.done.some(t => t.calls.some(x => not(c.unrecorded.contains(x))))

pure val eval_witness_sometimesACallWasRecorded = (
  ("send", "person_1", "Add a booking screen", Normal, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Helper),
  ("record", 1, "call_1", "Answered", "{}", 120, 40, 0, 0, 1000, Helper)
)
```

### An answer the chat refuses is asked again once with a new paid reservation, and a second refused answer fails the turn

The chat checks each answer before it goes to the design, and names why it
refused one. An answer with neither a change nor a question, or with a
change that is not whole, is malformed. The design refuses a change that
drops an id it did not name as removed, so the chat checks the change
against the design the helper was shown: every id the change keeps is one
that design has, every id that design has is kept or named as removed, and
no id is kept twice; otherwise it drops ids. A change that goes past the
send's scope is out of scope, and a story edit whose story is not saved as
the person wrote it, or a story edit or update whose change still marks
its story behind the design, is not as written. For a refused answer the
helper reserves credits for one repair and asks again, saying what went
wrong. If that answer is refused too, the turn fails with an explanation
and retains actual provider charges. A send is repaired
only once its first call was opened, and a waiting send has not been asked
yet, so it has had no repair.

```quint
pure val noIdSeen: Set[int] = Set()
pure def fitsShown(shown: List[int], kept: List[int], removed: List[int]): bool =
  kept.every(i => shown.includes(i)) and shown.every(i => kept.includes(i) or removed.includes(i)) and
  kept.foldl(noIdSeen, (seen, x) => seen.union(Set(x))).size() == kept.length()

pure def canRepair(c: Conversation, turn: int, by: Sender): bool =
  by == Helper and runs(c, turn, Asked) and c.current.repairs == 0 and c.current.calls.length() == 1
pure def repair(c: Conversation, turn: int, by: Sender): Conversation = { ...c, current: { ...c.current, repairs: 1 } }

pure def alwaysOneFreeRepairAtMost(c: Conversation): bool =
  c.current.repairs >= 0 and c.current.repairs <= 1 and c.queue.every(t => t.repairs == 0)
```

### A comment-only send changes only the screens its comments are on and the stories linked there, and a story send touches its story

A send of comments and no words is about those elements. Its scope is
the screens its comments are on and the stories with a step linked to an
element on one of them; the design gives screens and stories ids from one
counter, so one list holds both. What a comment-only send changes is
screens and stories the design already has, in its scope: it adds none. A
story edit or update brings its own story into the design, and a story edit
of a new story adds it. A screen or story the change adds has no id yet, and
the shell names it by a number below one until the design gives it one.

```quint
pure def commentOnly(t: Turn): bool = t.cause == Message and t.text == "" and t.comments.length() > 0
pure def within(t: Turn, screens: List[int], stories: List[int]): bool =
  (commentOnly(t) implies (screens.every(s => s >= 1 and t.scope.includes(s)) and stories.every(s => s >= 1 and t.scope.includes(s)))) and
  (t.cause != Message implies (if (t.story >= 1) stories.includes(t.story) else stories.some(s => s < 1)))

pure def alwaysALandingTurnStaysInItsScope(c: Conversation): bool =
  c.current.phase == Applying implies within(c.current, c.current.screens, c.current.stories)
```

### The helper's change goes to the design as the turn's one change, carrying exactly the turn's comments

The change names the version of the design the helper was shown and
touches at least one screen or story, and the comments it carries are the
ones the send took from the composer, whatever the helper named, so landing
marks those done and no other.

```quint
pure def canAnswer(c: Conversation, turn: int, change: str, base: int, reply: str, screens: List[int], stories: List[int], comments: List[int], by: Sender): bool =
  by == Helper and runs(c, turn, Asked) and base >= 0 and reply != "" and within(c.current, screens, stories) and
  changesSomething(screens, stories) and comments == c.current.comments
pure def answer(c: Conversation, turn: int, change: str, base: int, reply: str, screens: List[int], stories: List[int], comments: List[int], by: Sender): Conversation =
  { ...c, current: { ...c.current, phase: Applying, reply: reply, screens: screens, stories: stories } }

pure val changeValues = Set("{}")
pure val baseValues = Set(0)
pure val screensValues = Set(noIds, List(1), List(1, 5), List(-1), List(6))
pure val storiesValues = Set(noIds, List(2), List(-1), List(7))
```

### An applied turn names exactly one version and its provider attempts settle independently

The design answers with the version the change landed as and the ids it
gave the screens and stories the change added, which the turn then names
in place of the numbers it held for them; or it answers that it refused the
change, because the version shown is no longer the one the helper was shown
(someone edited, undid, redid or restored the design meanwhile) or the change
breaks a rule of the design's that the chat's check does not see; then the
turn fails as overtaken and retains actual provider charges, and the design keeps what was
done meanwhile. Only a turn that landed names a version: neither the running
turn nor a waiting one names any.

```quint
pure def withLanded(was: List[int], added: List[int]): List[int] =
  if (was.some(i => i < 1)) was.select(i => i >= 1).concat(added) else was

pure def canLand(c: Conversation, turn: int, revision: int, screens: List[int], stories: List[int], by: Sender): bool =
  by == Design and runs(c, turn, Applying)
pure def land(c: Conversation, turn: int, revision: int, screens: List[int], stories: List[int], by: Sender): Conversation =
  if (revision >= 0)
    movedOn({ ...c.current, phase: Applied, revision: revision,
      screens: withLanded(c.current.screens, screens), stories: withLanded(c.current.stories, stories) }, c)
  else movedOn({ ...c.current, phase: Failed, why: Overtaken }, c)

pure val revisionValues = Set(-1, 1)

pure def finishedNow(before: Conversation, after: Conversation): Turn = after.done.nthOr(before.done.length(), noTurn)

pure def alwaysOnlyAFinishedTurnNamesAVersion(c: Conversation): bool =
  c.current.revision == -1 and c.queue.every(t => t.revision == -1)

pure def stepAnAppliedTurnNamesOneVersion(before: Conversation, via: str, after: Conversation): bool =
  after.done.length() > before.done.length() implies
    (if (finishedNow(before, after).phase == Applied)
      via == "land" and before.current.phase == Applying and finishedNow(before, after).revision >= 0 and
      within(before.current, before.current.screens, before.current.stories)
     else finishedNow(before, after).revision == -1)

pure def sometimesTwoSendsLanded(c: Conversation): bool =
  c.done.length() >= 2 and c.done.nthOr(0, noTurn).phase == Applied and c.done.nthOr(1, noTurn).phase == Applied

pure val eval_witness_sometimesTwoSendsLanded = (
  ("send", "person_1", "Add a booking screen", Normal, Message, 0, noIds, noIds, Person),
  ("send", "person_1", "Add a booking screen", Normal, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", 0, "Added a booking screen", List(1), noIds, noIds, Helper),
  ("land", 1, 1, noIds, noIds, Design),
  ("decide", 2, true, NoReason, Billing),
  ("answer", 2, "{}", 0, "Added a booking screen", List(1), noIds, noIds, Helper),
  ("land", 2, 1, noIds, noIds, Design)
)

pure def sometimesASendWaits(c: Conversation): bool = c.queue.length() > 0

pure def sometimesStartedFromThePrompt(c: Conversation): bool = c.prompted and c.done.nthOr(0, noTurn).phase == Applied

pure val eval_witness_sometimesStartedFromThePrompt = (
  ("projectReady", false, Projects),
  ("prompt", "person_1", "Add a booking screen", Projects),
  ("projectReady", true, Projects),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", 0, "Added a booking screen", List(-1), List(-1), noIds, Helper),
  ("land", 1, 1, List(6), List(7), Design)
)

pure def sometimesACommentOnlySendLanded(c: Conversation): bool =
  c.done.some(t => t.phase == Applied and commentOnly(t))

pure val eval_witness_sometimesACommentOnlySendLanded = (
  ("send", "person_1", "", Normal, Message, 0, List(3, 4), List(1), Person),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", 0, "Added a booking screen", List(1), noIds, List(3, 4), Helper),
  ("land", 1, 1, noIds, noIds, Design)
)

pure def sometimesAStoryEditLanded(c: Conversation): bool =
  c.done.some(t => t.phase == Applied and t.cause == StoryEdit)

pure val eval_witness_sometimesAStoryEditLanded = (
  ("send", "person_1", "", Normal, StoryEdit, 2, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", 0, "Added a booking screen", List(1), List(2), noIds, Helper),
  ("land", 1, 1, noIds, noIds, Design)
)

pure def sometimesANewStoryLanded(c: Conversation): bool =
  c.done.some(t => t.phase == Applied and t.cause == StoryEdit and t.story == 0 and t.stories.length() > 0 and t.stories.every(s => s >= 1))

pure val eval_witness_sometimesANewStoryLanded = (
  ("send", "person_1", "", Normal, StoryEdit, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", 0, "Added a booking screen", List(1), List(-1), noIds, Helper),
  ("land", 1, 1, noIds, List(7), Design)
)

pure def sometimesRepairedThenLanded(c: Conversation): bool = c.done.some(t => t.phase == Applied and t.repairs == 1)

pure val eval_witness_sometimesRepairedThenLanded = (
  ("send", "person_1", "Add a booking screen", Normal, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Helper),
  ("repair", 1, Helper),
  ("answer", 1, "{}", 0, "Added a booking screen", List(1), noIds, noIds, Helper),
  ("land", 1, 1, noIds, noIds, Design)
)

pure def sometimesOvertaken(c: Conversation): bool = c.done.some(t => t.phase == Failed and t.why == Overtaken)

pure val eval_witness_sometimesOvertaken = (
  ("send", "person_1", "Add a booking screen", Normal, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", 0, "Added a booking screen", List(1), noIds, noIds, Helper),
  ("land", 1, -1, noIds, noIds, Design)
)
```

## Story: Stop or cancel a send

> As a person designing an app, I want to stop a send that is running and
> cancel one that is waiting, so that a change I no longer want never lands
> and I pay only for work already performed.

### A waiting send can be cancelled until it starts

```quint
pure def waitingTurn(c: Conversation, turn: int): Turn = c.queue.select(t => t.id == turn).nthOr(0, noTurn)

pure def canCancel(c: Conversation, turn: int, by: Sender): bool = by == Person and c.queue.some(t => t.id == turn)
pure def cancel(c: Conversation, turn: int, by: Sender): Conversation =
  { ...c, done: c.done.append({ ...waitingTurn(c, turn), phase: Cancelled }), queue: c.queue.select(t => t.id != turn) }

pure def sometimesCancelled(c: Conversation): bool = c.done.some(t => t.phase == Cancelled)

pure val eval_witness_sometimesCancelled = (
  ("send", "person_1", "Add a booking screen", Normal, Message, 0, noIds, noIds, Person),
  ("send", "person_1", "Add a booking screen", Normal, Message, 0, noIds, noIds, Person),
  ("cancel", 2, Person)
)
```

### Stopping a send before its change lands leaves the project as it was and settles actual provider usage

A send can be stopped during approval or while the helper writes.
Once the design receives the change, it lands or fails on its own.

```quint
pure def canStop(c: Conversation, turn: int, by: Sender): bool =
  by == Person and (runs(c, turn, Reserving) or runs(c, turn, Asked))
pure def stop(c: Conversation, turn: int, by: Sender): Conversation = movedOn({ ...c.current, phase: Stopped }, c)

pure def sometimesStoppedWhileWriting(c: Conversation): bool =
  c.done.some(t => t.phase == Stopped and t.reply != "")

pure val eval_witness_sometimesStoppedWhileWriting = (
  ("send", "person_1", "Add a booking screen", Normal, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("progress", 1, "Added a booking screen", Helper),
  ("stop", 1, Person)
)
```

## Story: Every attempted generation settles its usage

> As a person designing an app, I want a failed send, a question back or
> a reply that changes nothing to leave the design alone and settle only
> actual provider usage.

A failure says why in plain words, and the message and its chips stay in
the composer; the composer's own Send tries again.

### A reply that only asks a question changes nothing and settles actual provider usage

```quint
pure def canAskBack(c: Conversation, turn: int, reply: str, by: Sender): bool = by == Helper and runs(c, turn, Asked) and reply != ""
pure def askBack(c: Conversation, turn: int, reply: str, by: Sender): Conversation = movedOn({ ...c.current, phase: AskedBack, reply: reply }, c)

pure def sometimesAskedBack(c: Conversation): bool = c.done.some(t => t.phase == AskedBack)
```

### A change that leaves the design as it was goes back as a reply without creating a version

The helper may answer with a change that touches no screen and no story:
it repeats the design as it was, or the send asked about parts that are
gone. Such a change never goes to the design: the turn ends as a reply,
like a question back, so it makes no version, releases unused reservations and
leaves its comments waiting. A comment on a part that was removed is shown
to the helper as one, which it cannot carry out.

```quint
pure def changesSomething(screens: List[int], stories: List[int]): bool = screens.length() > 0 or stories.length() > 0

pure def alwaysALandingTurnChangesSomething(c: Conversation): bool =
  c.current.phase == Applying implies changesSomething(c.current.screens, c.current.stories)
```

### A failed send releases unused reservations and retains actual provider charges

A refused answer says why: malformed, dropped ids, out of scope, or a story
not saved as written. A helper that stops before it answers fails its send
as unreachable, so the sends waiting behind it go on, and each call it left
open is recorded as stopped.

After the initial access check, billing prices each attempt separately.
If the available points cannot cover the quote for the first attempt or
its repair, the helper records that attempt as failed with zero usage
without requesting a completion. The turn ends with OutOfCalls. A repair
refusal leaves the first attempt's charge in place.

```quint
pure def refusedAnswer(why: Why): bool = why == Malformed or why == DroppedIds or why == OutOfScope or why == NotAsWritten
pure def failsFor(why: Why, repairs: int): bool =
  why == Unreachable or why == Busy or (refusedAnswer(why) and repairs == 1)

pure def canGiveUp(c: Conversation, turn: int, why: Why, by: Sender): bool =
  by == Helper and runs(c, turn, Asked) and
  (failsFor(why, c.current.repairs) or
    (why == OutOfCalls and c.current.calls.length() == c.current.repairs + 1 and
      not(c.current.calls.some(call => c.unrecorded.contains(call)))))
pure def giveUp(c: Conversation, turn: int, why: Why, by: Sender): Conversation = movedOn({ ...c.current, phase: Failed, why: why }, c)

pure val whyValues = Set(Unreachable, OutOfCalls, DroppedIds, OutOfScope, NoReason)

pure def sometimesFailedAfterARepair(c: Conversation): bool = c.done.some(t => t.phase == Failed and t.why == DroppedIds)

pure val eval_witness_sometimesFailedAfterARepair = (
  ("send", "person_1", "Add a booking screen", Normal, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("open", 1, "call_1", "{}", 0, Helper),
  ("repair", 1, Helper),
  ("giveUp", 1, DroppedIds, Helper)
)

pure def sometimesOutOfCalls(c: Conversation): bool = c.done.some(t => t.phase == Failed and t.why == OutOfCalls)
```

## Story: Wire and tool bindings for chat

> As the control plane, I want the chat's wires and tools declared beside the
> conversation, so that holding and settling calls, recording each call,
> landing a change and reaching the chat from the web are checked against
> the spec.

### Chat declares its cross-area wires and tools

A turn acquires access on the sender's plan when it starts. Completion
or cancellation releases that hold, including a late approval. Each paid
attempt settles independently against the provider's usage receipt. Each call the helper makes is opened in models
before the gateway is asked, and settled there once it is recorded. An answer goes to the design as the turn's change, and the
same turn is then marked refused there, which the design ignores when the
change landed; the design answers with the version either way. Sending,
stopping and cancelling need the right to build in the project, and so does
reading the conversation: it is shared by everyone who can edit, and a
person who can only view the project, or a visitor on a review link, sees
none of it. A reader that already holds the first finished turns says how
many, and gets only the turns finished after them beside the turns running
and waiting, so following a long conversation costs what changed in it.

```quint
import tool as T from "../kinds/tool"
import wire as W from "../kinds/wire"

pure val acceptProjectsReadyChat: W::Wire = {
  name: "projectsReadyChat", side: W::Accept, from: "projects",
  after: Set("create", "provision"), to: "chat",
  does: "projectReady", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val acceptProjectsPromptChat: W::Wire = {
  name: "projectsPromptChat", side: W::Accept, from: "projects",
  after: Set("create"), to: "chat",
  does: "prompt", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitChatReserveBilling: W::Wire = {
  name: "chatReserveBilling", side: W::Emit, from: "chat",
  after: Set("send", "prompt", "projectReady", "decide", "cancel", "stop", "askBack", "giveUp", "land"), to: "billing",
  does: "reserve", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingDecideChat: W::Wire = {
  name: "billingDecideChat", side: W::Accept, from: "billing",
  after: Set("reserve"), to: "chat",
  does: "decide", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val emitChatCommitBilling: W::Wire = {
  name: "chatCommitBilling", side: W::Emit, from: "chat",
  after: Set("land"), to: "billing",
  does: "commit", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val emitChatReleaseBilling: W::Wire = {
  name: "chatReleaseBilling", side: W::Emit, from: "chat",
  after: Set("decide", "stop", "askBack", "giveUp", "land"), to: "billing",
  does: "release", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val emitChatAskModels: W::Wire = {
  name: "chatAskModels", side: W::Emit, from: "chat",
  after: Set("open"), to: "models",
  does: "openAsked", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val emitChatSettleModels: W::Wire = {
  name: "chatSettleModels", side: W::Emit, from: "chat",
  after: Set("record"), to: "models",
  does: "finishAsked", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val emitChatApplyDesign: W::Wire = {
  name: "chatApplyDesign", side: W::Emit, from: "chat",
  after: Set("answer"), to: "design",
  does: "applyTurn", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val emitChatRejectDesign: W::Wire = {
  name: "chatRejectDesign", side: W::Emit, from: "chat",
  after: Set("answer"), to: "design",
  does: "rejectTurn", as: "Chat", onRefused: W::Absorb, machine: reflected
}
pure val acceptDesignSettleChat: W::Wire = {
  name: "designSettleChat", side: W::Accept, from: "design",
  after: Set("applyTurn", "rejectTurn"), to: "chat",
  does: "land", as: "Design", onRefused: W::Drop, machine: reflected
}

pure val toolSend: T::Tool = {
  name: "send", fullName: "chat_send", does: T::Sends("send"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolStop: T::Tool = {
  name: "stop", fullName: "chat_stop", does: T::Sends("stop"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolCancel: T::Tool = {
  name: "cancel", fullName: "chat_cancel", does: T::Sends("cancel"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolReadConversation: T::Tool = {
  name: "readConversation", fullName: "chat_readConversation", does: T::Reads, as: Set(),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
```
