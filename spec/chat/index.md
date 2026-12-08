# Chat

One conversation per project, kept for the project's life: every message,
who sent it, what the reply said and what it used. A send is a turn: it
holds its calls, asks the design helper once, and either lands as one
version of the design or changes nothing and uses nothing.
Why: [PRD, Workspace and chat](../product/prd.md#workspace-and-chat).

## Story: Design by chatting

> As a person designing an app, I want to say what I want, with any comments
> I left on elements, and have the design and its stories change together as
> one version, so that I never have to edit code or keep the two in step.

A send carries its words, the comments it takes from the composer, the size
it was sent at and why it was sent: a message, a story saved as a send
("Save and update design"), or a story saved earlier that the design has not
caught up with ("Update design"). The sender's calls are held on their own
plan before the helper is asked; billing answers yes, or no because the plan
does not send at that size or too few calls are left. The helper's answer is
a change the [design](../design/) takes whole as one version or refuses
whole. The reply streams while the helper writes, and ends as a plain
summary that links the screens and stories it touched; it never shows code
or the helper's thinking. Every call the helper makes is recorded by
[models](../models/).

### A conversation is its finished turns, the turn running now, the turns waiting, and the next turn's number

A turn knows who sent it, its words, its size, why it was sent and the story
it was sent for, the comments it carries and the screens those comments are
on, where it is, the version it landed as, whether its answer was repaired,
the reply so far, the screens and stories it touched, and why it failed.
Nothing runs at first. The person sends; projects sends the prompt a project
was made from; billing answers whether the calls are held; the design says
which version a turn landed as; and the helper is the chat's own work that
asks the model.

```quint
import sizes.* from "../models/sizes"

type Sender = Person | Projects | Billing | Design | Helper
type Cause = Message | StoryEdit | StoryUpdate
type Phase = Queued | Reserving | Asked | Applying | Applied | AskedBack | Failed | Stopped | Cancelled
type Why = NoReason | OutOfCalls | NotOnPlan | Unreachable | Busy | DroppedIds | Overtaken
type Turn = {
  id: int, who: str, text: str, modelSize: Size, cause: Cause, story: int, comments: List[int], scope: List[int],
  phase: Phase, revision: int, repairs: int, reply: str, screens: List[int], stories: List[int], why: Why
}
type Conversation = { done: List[Turn], current: Turn, busy: bool, queue: List[Turn], next: int, prompted: bool, recorded: Set[str] }

pure val noIds: List[int] = List()
pure val noTurn: Turn = {
  id: 0, who: "", text: "", modelSize: Medium, cause: Message, story: 0, comments: noIds, scope: noIds,
  phase: Queued, revision: -1, repairs: 0, reply: "", screens: noIds, stories: noIds, why: NoReason
}
pure val initial: Conversation = { done: List(), current: noTurn, busy: false, queue: List(), next: 1, prompted: false, recorded: Set() }

pure def isRunning(p: Phase): bool = p == Reserving or p == Asked or p == Applying
pure def started(t: Turn): Turn = { ...t, phase: Reserving }
pure def runs(c: Conversation, turn: int, p: Phase): bool = c.busy and c.current.id == turn and c.current.phase == p

pure def movedOn(finished: Turn, c: Conversation): Conversation =
  if (c.queue.length() > 0) { ...c, done: c.done.append(finished), current: started(c.queue.nthOr(0, noTurn)), queue: c.queue.removeAt(0) }
  else { ...c, done: c.done.append(finished), current: noTurn, busy: false }

pure val whoValues = Set("person_1")
pure val textValues = Set("", "Add a booking screen")
pure val modelSizeValues = Set(Medium, Large)
pure val storyValues = Set(0, 2)
pure val commentsValues = Set(noIds, List(3, 4))
pure val scopeValues = Set(noIds, List(1))
pure val turnValues = Set(1, 2)
```

### One send runs at a time, and the rest wait in order

A send made while another runs waits, labelled "Runs after the current
change"; when the running one ends, the oldest waiting send starts. A new
send, the prompt a project was made from among them, starts at once only
when nothing runs, and nothing waits while nothing runs.

```quint
pure def alwaysOneSendRunsAtATime(c: Conversation): bool =
  (c.busy iff isRunning(c.current.phase)) and (not(c.busy) implies c.queue.length() == 0) and c.next >= 1

pure def stepTheOldestWaitingSendStartsNext(before: Conversation, via: str, after: Conversation): bool =
  (after.busy and after.current.id != before.current.id) implies
    (if (via == "send" or via == "prompt") not(before.busy) else after.current.id == before.queue.nthOr(0, noTurn).id)
```

### A send is a message, a story edit or a story update, and says something

A message has words or comments; a story edit or update names its story, and
a message names none.

```quint
pure def sendable(text: str, cause: Cause, story: int, comments: List[int]): bool =
  (cause == Message iff story == 0) and story >= 0 and (cause != Message or text != "" or comments.length() > 0)

pure def queued(t: Turn, c: Conversation): Conversation =
  val counted = { ...c, next: c.next + 1 }
  if (c.busy) { ...counted, queue: c.queue.append(t) } else { ...counted, current: started(t), busy: true }

pure def canSend(c: Conversation, who: str, text: str, modelSize: Size, cause: Cause, story: int, comments: List[int], scope: List[int], by: Sender): bool =
  by == Person and who != "" and sendable(text, cause, story, comments)
pure def send(c: Conversation, who: str, text: str, modelSize: Size, cause: Cause, story: int, comments: List[int], scope: List[int], by: Sender): Conversation =
  queued({ ...noTurn, id: c.next, who: who, text: text, modelSize: modelSize, cause: cause, story: story, comments: comments, scope: scope }, c)
```

### The prompt a project was made from is its first message

It is sent at Medium, by the person who made the project, before anyone
else can send.

```quint
pure def canPrompt(c: Conversation, who: str, text: str, by: Sender): bool =
  by == Projects and c.next == 1 and who != "" and text != ""
pure def prompt(c: Conversation, who: str, text: str, by: Sender): Conversation =
  { ...queued({ ...noTurn, id: c.next, who: who, text: text }, c), prompted: true }

pure def stepThePromptComesFirst(before: Conversation, after: Conversation): bool =
  (after.prompted and not(before.prompted)) implies before.next == 1
```

### The conversation keeps every turn for the project's life

A turn is added, and a finished turn is kept as it finished; nothing is
taken out or changed afterwards.

```quint
pure def stepTheConversationIsKept(before: Conversation, after: Conversation): bool =
  after.next >= before.next and before.recorded.subseteq(after.recorded) and
  (after.done == before.done or after.done == before.done.append(after.done.nthOr(before.done.length(), noTurn)))
```

### A send holds its calls before the helper is asked, and is refused at once when billing says no

The helper is asked only once billing has held the calls. A no, because the
plan does not send at that size or too few calls are left, ends the turn
before any model is asked; the next send starts. A yes that comes for a
turn that is no longer waiting for it, because it was stopped, changes
nothing here, and the calls it held are given back.

```quint
pure def canDecide(c: Conversation, turn: int, granted: bool, refusal: Why, by: Sender): bool =
  by == Billing and turn >= 1 and turn < c.next and (granted or refusal == OutOfCalls or refusal == NotOnPlan)
pure def decide(c: Conversation, turn: int, granted: bool, refusal: Why, by: Sender): Conversation =
  if (not(runs(c, turn, Reserving))) c
  else if (granted) { ...c, current: { ...c.current, phase: Asked } }
  else movedOn({ ...c.current, phase: Failed, why: refusal }, c)

pure val refusalValues = Set(OutOfCalls, NotOnPlan, NoReason)
```

### While the helper writes, the reply so far is shown

```quint
pure def canProgress(c: Conversation, turn: int, reply: str, by: Sender): bool = by == Helper and runs(c, turn, Asked)
pure def progress(c: Conversation, turn: int, reply: str, by: Sender): Conversation = { ...c, current: { ...c.current, reply: reply } }

pure val replyValues = Set("", "Added a booking screen")
```

### Every call the helper makes is recorded once, whatever became of its turn

A call is recorded with what was asked and answered, its usage and how it
ended, even when its turn was stopped meanwhile.

```quint
pure def canRecord(c: Conversation, turn: int, call: str, ending: str, request: str, response: str, input: int, output: int, cached: int, began: int, ended: int, by: Sender): bool =
  by == Helper and turn >= 1 and turn < c.next and call != "" and not(c.recorded.contains(call)) and
  Set("Answered", "Failed", "Stopped").contains(ending) and input >= 0 and output >= 0 and cached >= 0 and cached <= input and began <= ended
pure def record(c: Conversation, turn: int, call: str, ending: str, request: str, response: str, input: int, output: int, cached: int, began: int, ended: int, by: Sender): Conversation =
  { ...c, recorded: c.recorded.union(Set(call)) }

pure val callValues = Set("turn-1-1", "turn-1-2")
pure val endingValues = Set("Answered", "Failed")
pure val requestValues = Set("{}")
pure val responseValues = Set("{}")
pure val inputValues = Set(0, 120)
pure val outputValues = Set(0, 40)
pure val cachedValues = Set(0)
pure val beganValues = Set(0)
pure val endedValues = Set(1000)
```

### An answer that drops an id is asked again once, for free, and a second such answer fails the turn

The design refuses a change that drops an id it did not name as removed, so
the chat checks each answer against the design the helper was shown: every
id the change keeps is one that design has, every id that design has is
kept or named as removed, and no id is kept twice. For an answer that fails
the check, or carries no change, the helper asks once more, saying what was
wrong, at no further cost; if that answer is refused too, the turn fails and
uses nothing. A waiting send has not been asked yet, so it has had no
repair.

```quint
pure val noIdSeen: Set[int] = Set()
pure def fitsShown(shown: List[int], kept: List[int], removed: List[int]): bool =
  kept.every(i => shown.includes(i)) and shown.every(i => kept.includes(i) or removed.includes(i)) and
  kept.foldl(noIdSeen, (seen, x) => seen.union(Set(x))).size() == kept.length()

pure def canRepair(c: Conversation, turn: int, by: Sender): bool = by == Helper and runs(c, turn, Asked) and c.current.repairs == 0
pure def repair(c: Conversation, turn: int, by: Sender): Conversation = { ...c, current: { ...c.current, repairs: 1 } }

pure def alwaysOneFreeRepairAtMost(c: Conversation): bool =
  c.current.repairs >= 0 and c.current.repairs <= 1 and c.queue.every(t => t.repairs == 0)
```

### A comment-only send changes only the screens its comments are on, and a story send touches its story

A send of comments and no words is about those elements: what it changes
is on their screens, with the steps that need it. A story edit or update
brings its own story into the design.

```quint
pure def commentOnly(t: Turn): bool = t.cause == Message and t.text == "" and t.comments.length() > 0
pure def within(t: Turn, screens: List[int], stories: List[int]): bool =
  (commentOnly(t) implies screens.every(s => t.scope.includes(s))) and (t.cause != Message implies stories.includes(t.story))

pure def alwaysALandingTurnStaysInItsScope(c: Conversation): bool =
  c.current.phase == Applying implies within(c.current, c.current.screens, c.current.stories)
```

### The helper's change goes to the design as the turn's one change

```quint
pure def canAnswer(c: Conversation, turn: int, change: str, reply: str, screens: List[int], stories: List[int], by: Sender): bool =
  by == Helper and runs(c, turn, Asked) and reply != "" and within(c.current, screens, stories)
pure def answer(c: Conversation, turn: int, change: str, reply: str, screens: List[int], stories: List[int], by: Sender): Conversation =
  { ...c, current: { ...c.current, phase: Applying, reply: reply, screens: screens, stories: stories } }

pure val changeValues = Set("{}")
pure val screensValues = Set(noIds, List(1), List(1, 5))
pure val storiesValues = Set(noIds, List(2))
```

### An applied turn uses its calls and names exactly one version

The design answers with the version the change landed as, or that it
refused it, because the design changed under it or the change breaks a rule
of the design's that the chat's check does not see; then the turn fails and
uses nothing. Only a turn that landed names a version: neither the running
turn nor a waiting one names any.

```quint
pure def canLand(c: Conversation, turn: int, revision: int, by: Sender): bool = by == Design and runs(c, turn, Applying)
pure def land(c: Conversation, turn: int, revision: int, by: Sender): Conversation =
  if (revision >= 0) movedOn({ ...c.current, phase: Applied, revision: revision }, c)
  else movedOn({ ...c.current, phase: Failed, why: Overtaken }, c)

pure val revisionValues = Set(-1, 1)

pure def finishedNow(before: Conversation, after: Conversation): Turn = after.done.nthOr(before.done.length(), noTurn)

pure def alwaysOnlyAFinishedTurnNamesAVersion(c: Conversation): bool =
  c.current.revision == -1 and c.queue.every(t => t.revision == -1)

pure def stepAnAppliedTurnNamesOneVersion(before: Conversation, via: str, after: Conversation): bool =
  after.done.length() > before.done.length() implies
    (if (finishedNow(before, after).phase == Applied)
      via == "land" and before.current.phase == Applying and finishedNow(before, after).revision >= 0 and
      within(finishedNow(before, after), finishedNow(before, after).screens, finishedNow(before, after).stories)
     else finishedNow(before, after).revision == -1)

pure def sometimesTwoSendsLanded(c: Conversation): bool =
  c.done.length() >= 2 and c.done.nthOr(0, noTurn).phase == Applied and c.done.nthOr(1, noTurn).phase == Applied

pure val eval_witness_sometimesTwoSendsLanded = (
  ("send", "person_1", "Add a booking screen", Medium, Message, 0, noIds, noIds, Person),
  ("send", "person_1", "Add a booking screen", Medium, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", "Added a booking screen", List(1), noIds, Helper),
  ("land", 1, 1, Design),
  ("decide", 2, true, NoReason, Billing),
  ("answer", 2, "{}", "Added a booking screen", List(1), noIds, Helper),
  ("land", 2, 1, Design)
)

pure def sometimesASendWaits(c: Conversation): bool = c.queue.length() > 0

pure def sometimesStartedFromThePrompt(c: Conversation): bool = c.prompted and c.done.nthOr(0, noTurn).phase == Applied

pure val eval_witness_sometimesStartedFromThePrompt = (
  ("prompt", "person_1", "Add a booking screen", Projects),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", "Added a booking screen", List(1), noIds, Helper),
  ("land", 1, 1, Design)
)

pure def sometimesACommentOnlySendLanded(c: Conversation): bool =
  c.done.some(t => t.phase == Applied and commentOnly(t))

pure val eval_witness_sometimesACommentOnlySendLanded = (
  ("send", "person_1", "", Medium, Message, 0, List(3, 4), List(1), Person),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", "Added a booking screen", List(1), noIds, Helper),
  ("land", 1, 1, Design)
)

pure def sometimesAStoryEditLanded(c: Conversation): bool =
  c.done.some(t => t.phase == Applied and t.cause == StoryEdit)

pure val eval_witness_sometimesAStoryEditLanded = (
  ("send", "person_1", "", Medium, StoryEdit, 2, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", "Added a booking screen", List(1), List(2), Helper),
  ("land", 1, 1, Design)
)

pure def sometimesRepairedThenLanded(c: Conversation): bool = c.done.some(t => t.phase == Applied and t.repairs == 1)

pure val eval_witness_sometimesRepairedThenLanded = (
  ("send", "person_1", "Add a booking screen", Medium, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("repair", 1, Helper),
  ("answer", 1, "{}", "Added a booking screen", List(1), noIds, Helper),
  ("land", 1, 1, Design)
)

pure def sometimesOvertaken(c: Conversation): bool = c.done.some(t => t.phase == Failed and t.why == Overtaken)

pure val eval_witness_sometimesOvertaken = (
  ("send", "person_1", "Add a booking screen", Medium, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("answer", 1, "{}", "Added a booking screen", List(1), noIds, Helper),
  ("land", 1, -1, Design)
)
```

## Story: Stop or cancel a send

> As a person designing an app, I want to stop a send that is running and
> cancel one that is waiting, so that a change I no longer want never lands
> and costs me nothing.

### A waiting send can be cancelled until it starts

```quint
pure def waitingTurn(c: Conversation, turn: int): Turn = c.queue.select(t => t.id == turn).nthOr(0, noTurn)

pure def canCancel(c: Conversation, turn: int, by: Sender): bool = by == Person and c.queue.some(t => t.id == turn)
pure def cancel(c: Conversation, turn: int, by: Sender): Conversation =
  { ...c, done: c.done.append({ ...waitingTurn(c, turn), phase: Cancelled }), queue: c.queue.select(t => t.id != turn) }

pure def sometimesCancelled(c: Conversation): bool = c.done.some(t => t.phase == Cancelled)

pure val eval_witness_sometimesCancelled = (
  ("send", "person_1", "Add a booking screen", Medium, Message, 0, noIds, noIds, Person),
  ("send", "person_1", "Add a booking screen", Medium, Message, 0, noIds, noIds, Person),
  ("cancel", 2, Person)
)
```

### Stopping a send before its change lands leaves the project as it was and uses no call

A send can be stopped while its calls are being held or while the helper
writes; once the change has gone to the design it lands or fails on its own.

```quint
pure def canStop(c: Conversation, turn: int, by: Sender): bool =
  by == Person and (runs(c, turn, Reserving) or runs(c, turn, Asked))
pure def stop(c: Conversation, turn: int, by: Sender): Conversation = movedOn({ ...c.current, phase: Stopped }, c)

pure def sometimesStoppedWhileWriting(c: Conversation): bool =
  c.done.some(t => t.phase == Stopped and t.reply != "")

pure val eval_witness_sometimesStoppedWhileWriting = (
  ("send", "person_1", "Add a booking screen", Medium, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
  ("progress", 1, "Added a booking screen", Helper),
  ("stop", 1, Person)
)
```

## Story: A send that changes nothing uses nothing

> As a person designing an app, I want a send that fails, or whose reply only
> asks me a question, to change nothing and use no call, so that I only pay
> for changes that landed.

A failure says why in plain words, and the message and its chips stay in
the composer; the composer's own Send tries again.

### A reply that only asks a question changes nothing and gives its calls back

```quint
pure def canAskBack(c: Conversation, turn: int, reply: str, by: Sender): bool = by == Helper and runs(c, turn, Asked) and reply != ""
pure def askBack(c: Conversation, turn: int, reply: str, by: Sender): Conversation = movedOn({ ...c.current, phase: AskedBack, reply: reply }, c)

pure def sometimesAskedBack(c: Conversation): bool = c.done.some(t => t.phase == AskedBack)
```

### A send fails when the helper cannot be reached or is busy, or its repaired answer is refused again, and then it gives its calls back

```quint
pure def failsFor(why: Why, repairs: int): bool =
  why == Unreachable or why == Busy or (why == DroppedIds and repairs == 1)

pure def canGiveUp(c: Conversation, turn: int, why: Why, by: Sender): bool = by == Helper and runs(c, turn, Asked) and failsFor(why, c.current.repairs)
pure def giveUp(c: Conversation, turn: int, why: Why, by: Sender): Conversation = movedOn({ ...c.current, phase: Failed, why: why }, c)

pure val whyValues = Set(Unreachable, DroppedIds, NoReason)

pure def sometimesFailedAfterARepair(c: Conversation): bool = c.done.some(t => t.phase == Failed and t.why == DroppedIds)

pure val eval_witness_sometimesFailedAfterARepair = (
  ("send", "person_1", "Add a booking screen", Medium, Message, 0, noIds, noIds, Person),
  ("decide", 1, true, NoReason, Billing),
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

A turn holds its calls on the sender's plan when it starts, and once it has
ended uses them if it landed, or gives them back; a late yes for a stopped
turn is given back too. Each call the helper makes is opened and settled in
models in one go. An answer goes to the design as the turn's change, and the
same turn is then marked refused there, which the design ignores when the
change landed; the design answers with the version either way. Sending,
stopping and cancelling need the right to build in the project; reading the
conversation needs access to it.

```quint
import tool as T from "../kinds/tool"
import wire as W from "../kinds/wire"

pure val acceptProjectsPromptChat: W::Wire = {
  name: "projectsPromptChat", side: W::Accept, from: "projects",
  after: Set("create"), to: "chat",
  does: "prompt", as: "Projects", onRefused: W::Drop, machine: reflected
}
pure val emitChatReserveBilling: W::Wire = {
  name: "chatReserveBilling", side: W::Emit, from: "chat",
  after: Set("send", "prompt", "decide", "cancel", "stop", "askBack", "giveUp", "land"), to: "billing",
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
  after: Set("record"), to: "models",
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
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
```
