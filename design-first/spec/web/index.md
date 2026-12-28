# Web

What a person sees in the browser: Home with its one prompt box, Pricing,
Sign in, Privacy, the grid of projects, a project with its Design, Stories and
App tabs, its Domain and its Version history, the places of the account menu:
Plan and billing, People, Settings and Help, and, apart from all of them, the
staff console.
There is no sidebar: one top bar on every signed-in page, with the logo back
to Projects, the points left and the account menu. On Pricing, Plan and
billing replaces the balance. The rules of the projects
themselves are in [Projects](../projects/), those of the design and its
stories in [Design](../design/); who may do what, teams and the Advanced
switch are in [Identity](../identity/), and plans and points in
[Billing](../billing/).
Why: [PRD, Product map](../product/prd.md#product-map),
[Projects](../product/prd.md#projects),
[Workspace and chat](../product/prd.md#workspace-and-chat),
[Design canvas and comments](../product/prd.md#design-canvas-and-comments),
[Stories and links](../product/prd.md#stories-and-links),
[Revisions and undo](../product/prd.md#revisions-and-undo),
[Sharing and teams](../product/prd.md#sharing-and-teams),
[App builds and progress](../product/prd.md#app-builds-and-progress),
[Preview, publish and domains](../product/prd.md#preview-publish-and-domains),
[Plans and payments](../product/prd.md#plans-and-payments),
[Identity](../product/prd.md#identity),
[Advanced mode](../product/prd.md#advanced-mode) and
[Staff](../product/prd.md#staff).

## Story: Find and manage my projects

> As a person who designs apps, I want my projects in one grid, newest
> first, with what I may do to each in its menu, so that I find my work at a
> glance and keep it in order.

Sign-in opens Projects by default. A link to a project returns the person
to the same tab after sign-in, with access checked for the account they
used. If the sign-in check fails, Retry check keeps the address in place.
After asking for an email link, the person can resend it or choose another
way to sign in. New project asks only what to
make, and the name comes from it: who or what the project is for, so "A page
for my book club" or "A booking page for my restaurant so guests can book" is
named Book Club or Restaurant, or else the prompt's first words, or Untitled
when it has none; a
card's menu renames, duplicates or deletes
its project, and a copy is a new private project of the person who made it;
Delete asks once; Deleted lists what was deleted, each with Restore; Shared
with me lists the projects others shared with the person, each with its
owner. A shelf with more than one project offers a name filter.
The copy confirmation links to the copy and the deletion confirmation
offers Restore. Home links to Pricing and leaves the plan comparison there.
Drafting on Home and visiting Pricing keeps the draft in
this tab. An example fills the prompt for editing. Only Start submits it.
A prompt submitted on Home before sign-in is kept through sign-in and
makes the person's first project, with nothing asked again. One note at a
time says what just happened, with its Undo where there is one: the next note
replaces it, and it goes once the person has moved on from the page it
led to. Copying a link confirms success only when the clipboard accepts it.
If access fails, the link stays available to select and copy by hand.

### A card shows its project's name, when it last changed and where it is in its life

A card is one row of the person's list of projects, read from the server,
under a thumbnail of the project's first screen as it is now.
Who the person is to the project is one of three words: owner, can edit, can
view.

```quint
import projects as P from "../projects"

type Access = Owner | Editor | Viewer
type CardAction = Rename | Duplicate | Delete | Restore
type Shelf = MyProjects | SharedWithMe | DeletedProjects
type Card = { org: str, project: str, name: str, changedAt: int, phase: P::Phase, access: Access }
```

### My projects lists the live projects and Deleted the deleted ones, each most recently changed first

A project being set up is live; one deleted for good is on neither. Shared
with me lists live projects too, the ones others shared with the person,
with the same order.

```quint
pure def onShelf(c: Card, shelf: Shelf): bool =
  if (shelf == DeletedProjects) c.phase == P::Deleted
  else c.phase == P::Active or c.phase == P::Provisioning

pure def placed(sorted: List[Card], c: Card): List[Card] =
  sorted.select(s => s.changedAt >= c.changedAt).append(c).concat(sorted.select(s => s.changedAt < c.changedAt))

pure def newestFirst(cards: List[Card]): List[Card] = cards.foldl(List(), placed)

pure def shelved(cards: List[Card], shelf: Shelf): List[Card] = newestFirst(cards.select(c => onShelf(c, shelf)))

type Scan = { ok: bool, seen: bool, last: int }

pure def scanned(acc: Scan, c: Card): Scan =
  { ok: acc.ok and (not(acc.seen) or acc.last >= c.changedAt), seen: true, last: c.changedAt }

pure def orderedNewestFirst(cards: List[Card]): bool =
  cards.foldl({ ok: true, seen: false, last: 0 }, scanned).ok

pure def lawShelvedNewestFirst(cards: List[Card], shelf: Shelf): bool = orderedNewestFirst(shelved(cards, shelf))

pure val yoga: Card = { org: "org_1", project: "prj_1", name: "Yoga", changedAt: 3, phase: P::Active, access: Owner }
pure val shop: Card = { org: "org_1", project: "prj_2", name: "Shop", changedAt: 5, phase: P::Deleted, access: Owner }
pure val cafe: Card = { org: "org_1", project: "prj_3", name: "Cafe", changedAt: 3, phase: P::Provisioning, access: Viewer }
pure val menu: Card = { org: "org_1", project: "prj_4", name: "Menu", changedAt: 9, phase: P::Active, access: Editor }
pure val cardsValues = Set(List(), List(yoga), List(yoga, menu), List(menu, shop, yoga, cafe), List(cafe, yoga, shop, menu))
```

### The owner may rename, duplicate or delete a live project and restore a deleted one, someone who can edit may rename or duplicate it, and someone who can view has no card menu

A project still being set up has no card menu. A deleted project offers
only Restore. The project name's menu offers the same.

```quint
pure def actionsOn(access: Access, phase: P::Phase): Set[CardAction] =
  if (phase == P::Active) (if (access == Owner) Set(Rename, Duplicate, Delete) else if (access == Editor) Set(Rename, Duplicate) else Set())
  else if (phase == P::Deleted) (if (access == Owner) Set(Restore) else Set())
  else Set()

pure def lawOnlyTheOwnerDeletesOrRestores(access: Access, phase: P::Phase): bool =
  access != Owner implies (not(actionsOn(access, phase).contains(Delete)) and not(actionsOn(access, phase).contains(Restore)))

pure def lawAViewerHasNoCardMenu(phase: P::Phase): bool = actionsOn(Viewer, phase).size() == 0

pure def lawADeletedProjectIsOnlyRestored(access: Access): bool = actionsOn(access, P::Deleted).subseteq(Set(Restore))
```

### A deleted project says how many of its 30 days are left, from 30 down to 1

```quint
pure val dayMs = 86400000

pure def daysLeft(deletedAt: int, now: int): int =
  val gone = if (now > deletedAt) (now - deletedAt) / dayMs else 0
  if (gone >= P::retentionDays) 1 else P::retentionDays - gone

pure val deletedAtValues = Set(0, 86400000, 2592000000)
pure val nowValues = Set(0, 43200000, 86400000, 2592000000, 5184000000)

pure def lawDaysLeftWithinRetention(deletedAt: int, now: int): bool =
  1 <= daysLeft(deletedAt, now) and daysLeft(deletedAt, now) <= P::retentionDays
```

### New project asks only what to make, so every new project is made from a prompt

The name comes from the prompt, Untitled when the prompt has no words, and
can be renamed later.

```quint
pure def enoughToStart(prompt: str): bool = prompt != ""

pure def originOf(prompt: str): P::Origin = if (prompt == "") P::Named else P::Prompted

pure def lawANewProjectIsPrompted(prompt: str): bool = enoughToStart(prompt) implies originOf(prompt) == P::Prompted
```

### A prompt typed on Home is kept until it makes a project or the person lets it go

Typing another prompt before it starts a project replaces it. Sign-in moves
a submitted prompt to that account. If an earlier project is still starting,
Projects shows both prompts. Retry keeps the earlier project’s address and
saves the new prompt for the next visit to Projects. Discarding the earlier
prompt starts the new one immediately. Neither appears for another account.

```quint
pure val promptValues = Set("", "A booking page for my yoga studio")
pure val projectValues = Set("", "prj_1", "prj_2")

pure def canKeepPrompt(w: Web, prompt: str): bool = prompt != "" and w.making == ""
pure def keepPrompt(w: Web, prompt: str): Web = { ...w, kept: prompt }

pure def canDropKept(w: Web): bool = w.kept != ""
pure def dropKept(w: Web): Web = { ...w, kept: "", making: "" }

pure def stepKeptUntilMadeOrDropped(before: Web, via: str, after: Web): bool =
  (before.kept != "" and after.kept == "") implies (via == "madeFromKept" or via == "dropKept")
```

### A kept prompt makes one project, under the address chosen for it before it is asked for

Asking again after a failure or a reload asks for the same project, so it is
never made twice.

```quint
pure def canMakeFromKept(w: Web, project: str): bool = w.kept != "" and w.making == "" and project != ""
pure def makeFromKept(w: Web, project: str): Web = { ...w, making: project }

pure def canMadeFromKept(w: Web): bool = w.making != ""
pure def madeFromKept(w: Web): Web = { ...w, kept: "", making: "" }

pure def alwaysMakingHasItsPrompt(w: Web): bool = w.making != "" implies w.kept != ""

pure def stepOneProjectPerPrompt(before: Web, via: str, after: Web): bool =
  (before.making != "" and after.making != before.making) implies (via == "madeFromKept" or via == "dropKept")

pure def sometimesMakingFromKept(w: Web): bool = w.making != ""

pure val eval_witness_sometimesMakingFromKept = (
  ("keepPrompt", "A booking page for my yoga studio"), ("makeFromKept", "prj_1"), "madeFromKept",
  ("keepPrompt", "A booking page for my yoga studio"), ("makeFromKept", "prj_2")
)
```

## Story: Work on the design on its canvas

> As a person designing an app, I want to click through my design, pick any
> part of it to comment on, retype or delete, and take back what I did, so
> that small changes are instant, free and never wait for a model.

The Design tab shows one screen of the design at a time, with the strip of
screens under it. In Use a click works as it would in the app; in Comment a
click picks the part under it and opens its popover: Comment, Edit text,
Delete, and the story and step it belongs to. A comment waits in the
composer as a chip until it is sent or removed. Edit text, Delete, a screen's
Rename, Move and Delete, Undo and Redo each go to the server at once, and the
page shows the design as the server answers it; nothing is shown before the
server says so. While entering text, Undo and Redo edit the words locally.
Choosing an input method candidate with Enter does not save, cancel or pick a
part. A separate Enter or Save confirms the words. The design's own rules are in [Design](../design/).

### The page keeps the prompt it is making into a project and, for the project open, the mode, the screen and part picked, the last position of the design's log it shows, and whether a change waits for the server

It also keeps the story step whose parts the canvas lights, whether a phone
shows the chat or the canvas, the story being written, its draft number and
revision and the send it went
out as
([Write the stories and link them to the design](#story-write-the-stories-and-link-them-to-the-design)),
the words typed in the composer, the size chosen, which kind of send waits
for the server to take it and the sends this page made that have not ended
([Send from the workspace](#story-send-from-the-workspace)),
whether the person's Advanced switch is known to be on or off
([Choose what I see](#story-choose-what-i-see)), and the name a visitor of a
link gave
([Share a project and open what is shared](#story-share-a-project-and-open-what-is-shared)).
Only the kept prompt, whether the person ever switched to Comment and the
name a visitor gave outlast the tab; the rest belongs to the tab it is open
in. A screen, part, step or
send of 0 is none.

```quint
import design as D from "../design"
import chat as C from "../chat"
import sizes as Sz from "../models/sizes"

type Mode = Use | Comment
type Side = Chat | Canvas
type Gate = Unread | Off | On
type Asking = NotAsking | AskingMessage | AskingStory | AskingUpdate
type Draft = { revision: int, story: int, title: str, purpose: str, steps: List[D::Step], fresh: int, dirty: bool, linking: int, sending: int, replyTurn: int }
type Web = {
  kept: str, making: str, switched: bool,
  project: str, seq: int, mode: Mode, screen: int, picked: int, waiting: bool,
  lit: int, side: Side, drafting: bool, draftNumber: int, draft: Draft, gate: Gate,
  typed: str, modelSize: Sz::Size, asking: Asking, sent: List[int], visitor: str
}

pure val noDraft: Draft = { revision: 0, story: 0, title: "", purpose: "", steps: List(), fresh: 0, dirty: false, linking: 0, sending: 0, replyTurn: 0 }

pure val initial: Web = {
  kept: "", making: "", switched: false,
  project: "", seq: 0, mode: Use, screen: 0, picked: 0, waiting: false,
  lit: 0, side: Canvas, drafting: false, draftNumber: 0, draft: noDraft, gate: Unread,
  typed: "", modelSize: Sz::Normal, asking: NotAsking, sent: List(), visitor: ""
}

pure def alwaysAPositionOfTheLog(w: Web): bool = w.seq >= 0 and w.screen >= 0 and w.picked >= 0 and w.draft.sending >= 0 and w.sent.every(t => t >= 1)
```

### The page never shows a project's design at an earlier position of its log than the one it shows, so the design never goes back

The first design of another project replaces the one shown, and starts on
its first screen with nothing picked, nothing waiting, no step lit, no story
being written, its canvas in view, an empty composer and no send of its own.

```quint
pure val seqValues = Set(0, 1, 2)

pure def canShowDesign(w: Web, project: str, seq: int): bool =
  project != "" and seq >= 0 and (project != w.project or seq >= w.seq)
pure def showDesign(w: Web, project: str, seq: int): Web =
  if (project == w.project) { ...w, seq: seq }
  else { ...w, project: project, seq: seq, screen: 0, picked: 0, waiting: false, lit: 0, side: Canvas, drafting: false, draft: noDraft,
    typed: "", asking: NotAsking, sent: List() }

pure def stepTheDesignNeverGoesBack(before: Web, after: Web): bool =
  before.project == after.project implies after.seq >= before.seq

pure def sometimesALaterDesign(w: Web): bool = w.project != "" and w.seq >= 2

pure val eval_witness_sometimesALaterDesign = (
  ("keepPrompt", "A booking page for my yoga studio"), ("makeFromKept", "prj_1"), "madeFromKept",
  ("showDesign", "prj_1", 1), ("switchMode", Comment), ("pick", 2), "letGo",
  "newStory", ("rewordPurpose", "Let visitors book a class"),
  ("startSend", "prj_1", AskingStory, 0), ("sendRefused", "prj_1"), "discardDraft",
  ("showDesign", "prj_1", 2)
)
```

### Switching mode or screen, or picking a part, starts no change

Nor does lighting a step, switching between the chat and the canvas,
anything done to a story before it is saved, typing in the composer or
choosing a size.

```quint
pure val looking: Set[str] = Set(
  "switchMode", "showScreen", "pick", "letGo", "showStep", "switchSide",
  "newStory", "editStory", "retitle", "rewordPurpose", "editStep", "addStep", "moveStep", "removeStep",
  "startLinking", "toggleLink", "stopLinking", "discardDraft", "typeMessage", "chooseSize"
)

pure def stepLookingStartsNoChange(before: Web, via: str, after: Web): bool =
  looking.contains(via) implies (after.waiting == before.waiting and after.seq == before.seq and after.project == before.project)
```

### Only Comment picks a part

Switching mode or screen lets go of the part picked and of the step lit.
While a step of the story being written is being linked, a click links the
part instead of picking it. Once the person has switched to Comment, the line
that tells them to stops showing. That a part picked is on the screen shown is
the law under "The canvas shows the screen picked, or the first screen when
that one is gone, and a picked part only while that screen has it".

```quint
pure val modeValues = Set(Use, Comment)
pure val screenValues = Set(0, 1, 6)
pure val elementValues = Set(0, 2, 3)

pure def canSwitchMode(w: Web, mode: Mode): bool = mode != w.mode
pure def switchMode(w: Web, mode: Mode): Web = { ...w, mode: mode, picked: 0, lit: 0, switched: w.switched or mode == Comment }

pure def canShowScreen(w: Web, screen: int): bool = screen > 0 and screen != w.screen
pure def showScreen(w: Web, screen: int): Web = { ...w, screen: screen, picked: 0, lit: 0 }

pure def canPick(w: Web, element: int): bool = w.mode == Comment and element > 0 and element != w.picked and w.draft.linking == 0
pure def pick(w: Web, element: int): Web = { ...w, picked: element }

pure def canLetGo(w: Web): bool = w.picked != 0
pure def letGo(w: Web): Web = { ...w, picked: 0 }

pure def alwaysOnlyCommentPicks(w: Web): bool = (w.mode == Use implies w.picked == 0) and (w.mode == Comment implies w.switched)

pure def stepSwitchedOnce(before: Web, after: Web): bool = before.switched implies after.switched

pure def sometimesAPartPicked(w: Web): bool = w.picked != 0

pure val eval_witness_sometimesAPartPicked = (("switchMode", Comment), ("pick", 2), "letGo", ("pick", 3))
```

### One change at a time: a change starts only on the project shown, while no other waits, and its answer ends the wait

A failed change ends the wait too, and leaves the design as the server
shows it.

```quint
pure def canStartChange(w: Web, project: str): bool = project != "" and project == w.project and not(w.waiting)
pure def startChange(w: Web, project: str): Web = { ...w, waiting: true }

pure def canChangeAnswered(w: Web, project: str): bool = w.waiting and project == w.project
pure def changeAnswered(w: Web, project: str): Web = { ...w, waiting: false }

pure val eval_witness_canChangeAnswered = (("showDesign", "prj_1", 0), ("startChange", "prj_1"), ("changeAnswered", "prj_1"))

pure def alwaysAWaitIsForTheProjectShown(w: Web): bool = w.waiting implies w.project != ""

pure def sometimesAChangeWaits(w: Web): bool = w.waiting and w.picked != 0
```

### On a phone the project shows the chat or the tab's canvas, one at a time

The person switches between the two, Chat and the tab's name (Design,
Stories, App or Version history); lighting a step brings the canvas into view.
Each fits the phone's width: the top bar's buttons wrap rather than push the
account menu off the screen, and a long label is cut short rather than
pushing Send off it.

```quint
pure def canSwitchSide(w: Web, side: Side): bool = side != w.side
pure def switchSide(w: Web, side: Side): Web = { ...w, side: side }

pure def sometimesTheChatInView(w: Web): bool = w.side == Chat and w.project != ""
```

### The canvas shows the screen picked, or the first screen when that one is gone, and a picked part only while that screen has it

```quint
pure def screenShown(doc: D::Doc, w: Web): int =
  if (D::hasScreen(doc, w.screen)) w.screen else doc.screens.nthOr(0, D::noScreen).id

pure def pickedIn(doc: D::Doc, w: Web): int =
  if (doc.elements.some(e => e.id == w.picked and e.screen == screenShown(doc, w))) w.picked else 0

pure val wValues = Set(
  initial,
  { ...initial, screen: 6, mode: Comment, switched: true, picked: 3, gate: On },
  { ...initial, project: "prj_1", sent: List(1), drafting: true, draft: { ...noDraft, story: 4, sending: 2 } }
)
pure val joinDoc: D::Doc = {
  screens: List({ id: 1, name: "Home", page: "p1" }, { id: 6, name: "Sign up", page: "p2" }),
  elements: List({ id: 2, screen: 1, inside: List() }, { id: 3, screen: 1, inside: List(2) }, { id: 7, screen: 6, inside: List() }),
  stories: List({ id: 4, title: "Join", purpose: "", behind: false, steps: List({ id: 5, text: "Open sign up", links: List(3) }, { id: 8, text: "Join", links: List(7) }) })
}
pure val docValues = Set(D::emptyDoc, joinDoc)

pure def lawTheCanvasShowsAScreenOfTheDesign(doc: D::Doc, w: Web): bool =
  doc.screens.length() > 0 implies D::hasScreen(doc, screenShown(doc, w))

pure def lawAPickedPartIsOnTheScreenShown(doc: D::Doc, w: Web): bool =
  pickedIn(doc, w) == 0 or doc.elements.some(e => e.id == pickedIn(doc, w) and e.screen == screenShown(doc, w))
```

### A part belongs to each story step linked to it or to a part it is inside

The popover names each such story and the step's place in it, or says the
part is not part of a story yet.

```quint
type Place = { story: int, title: str, step: int, at: int, of: int, text: str }
type Counted = { at: int, places: List[Place] }

pure val noPlaces: List[Place] = List()

pure def carries(doc: D::Doc, element: int, p: D::Step): bool =
  p.links.some(e => e == element or doc.elements.some(x => x.id == element and x.inside.includes(e)))

pure def placesIn(doc: D::Doc, element: int, s: D::Story): List[Place] =
  s.steps.foldl({ at: 0, places: noPlaces }, (acc, p) => {
    at: acc.at + 1,
    places: if (carries(doc, element, p)) acc.places.append({ story: s.id, title: s.title, step: p.id, at: acc.at + 1, of: s.steps.length(), text: p.text }) else acc.places
  }).places

pure def placesOf(doc: D::Doc, element: int): List[Place] = doc.stories.foldl(noPlaces, (found, s) => found.concat(placesIn(doc, element, s)))

pure def lawAPlaceIsAStepOfItsStory(doc: D::Doc, element: int): bool =
  placesOf(doc, element).every(pl => 1 <= pl.at and pl.at <= pl.of and D::hasStep(doc, pl.step))
```

### The composer's chips are the open comments no send has taken, in the order they were made, and a chip whose part was deleted says so

A send from the composer takes every chip in it. A chip leaves the composer
only when a running or waiting send takes it or it is removed; a send that
lands marks its comments done, and one that fails, is stopped or is
cancelled gives them back. An element carries the numbers of the chips
waiting on it.

```quint
pure def taken(talk: C::Conversation): List[int] =
  talk.queue.foldl(if (talk.busy) talk.current.comments else D::noIds, (ids, t) => ids.concat(t.comments))

pure def chips(comments: List[D::Comment], talk: C::Conversation): List[D::Comment] =
  comments.select(x => x.state == D::Open and not(taken(talk).includes(x.id)))

pure def partGone(doc: D::Doc, x: D::Comment): bool = not(D::hasElement(doc, x.element))

type Numbered = { n: int, marks: List[int] }

pure def marksOn(comments: List[D::Comment], talk: C::Conversation, element: int): List[int] =
  chips(comments, talk).foldl({ n: 0, marks: D::noIds }, (acc, x) => {
    n: acc.n + 1,
    marks: if (x.element == element) acc.marks.append(acc.n + 1) else acc.marks
  }).marks

pure val commentsValues = Set(List(), List(
  { id: 1, element: 3, text: "Bigger", author: "ana", visitor: false, state: D::Done, turn: 1 },
  { id: 2, element: 3, text: "Blue", author: "ana", visitor: false, state: D::Open, turn: 0 },
  { id: 3, element: 9, text: "Gone", author: "Sam", visitor: true, state: D::Open, turn: 0 },
  { id: 4, element: 3, text: "More", author: "Sam", visitor: true, state: D::Open, turn: 0 }
))

pure val riding: C::Turn = { ...C::noTurn, id: 1, who: "person_1", comments: List(2), phase: C::Asked }
pure val talkValues = Set(
  C::initial,
  { ...C::initial, current: riding, busy: true, next: 2 },
  { ...C::initial, current: riding, busy: true, queue: List({ ...C::noTurn, id: 2, comments: List(3) }), next: 3 },
  { ...C::initial, done: List({ ...riding, phase: C::Failed, why: C::Unreachable }), next: 2 }
)

pure def lawEveryMarkIsAChip(comments: List[D::Comment], talk: C::Conversation, element: int): bool =
  marksOn(comments, talk, element).every(m => 1 <= m and m <= chips(comments, talk).length())

pure def lawAnOpenCommentIsAChipOrTaken(comments: List[D::Comment], talk: C::Conversation): bool =
  comments.every(x => x.state != D::Open or chips(comments, talk).includes(x) or taken(talk).includes(x.id))

pure def lawOnlyARunningOrWaitingSendHoldsChips(comments: List[D::Comment], talk: C::Conversation): bool =
  comments.every(x => (x.state == D::Open and not(chips(comments, talk).includes(x))) implies
    ((talk.busy and talk.current.comments.includes(x.id)) or talk.queue.some(t => t.comments.includes(x.id))))
```

### A delete says which steps and stories went with it

A step went when its story stayed and it did not; a story went when it is no
longer in the design.

```quint
pure val noWords: List[str] = List()

pure def goneIn(after: D::Doc, s: D::Story): List[str] =
  s.steps.select(p => not(D::hasStep(after, p.id))).listMap(p => p.text)

pure def goneSteps(before: D::Doc, after: D::Doc): List[str] =
  before.stories.select(s => D::hasStory(after, s.id)).foldl(noWords, (gone, s) => gone.concat(goneIn(after, s)))

pure def goneStories(before: D::Doc, after: D::Doc): List[str] =
  before.stories.select(s => not(D::hasStory(after, s.id))).listMap(s => s.title)

pure def lawNothingGoesWhenNothingChanged(doc: D::Doc): bool =
  goneSteps(doc, doc).length() == 0 and goneStories(doc, doc).length() == 0
```

## Story: Write the stories and link them to the design

> As a person designing an app, I want to write each story's title, sentence
> and steps beside the design, link each step to the parts that carry it out
> by picking them, and see from either side what the other holds, so that
> what the app looks like and what it is for stay joined.

Following a story link opens Stories with that story in view and focused,
including on a phone. The Stories tab lists the design's stories in order, each with its sentence
and its numbered steps. A step names the screen its parts are on, or says
"Not in the design yet" when it has none; a story saved ahead of the design
says "Design not updated yet". Pointing at a step lights its parts on its
screen; pressing it opens that screen in Design with them lit, under a label
naming the story and the step, with the step before and after. Picking a part
in Design names each story step it belongs to. A story is written in place:
its title, its sentence, and steps added, retyped, moved and removed, each
step linked by picking parts in Design. Save only keeps the story without a
model call; the design's rules decide whether it is marked ahead of the design
([Write a story by hand](../design/#story-write-a-story-by-hand)). Save and
update design sends the story with the design change it needs as one
version, and a story ahead of the design offers Update design; both are sends
([Send from the workspace](#story-send-from-the-workspace)). Version
history lists every version newest first in plain words with who made it and
when; any one can be looked at and restored
([Undo, redo and restore](../design/#story-undo-redo-and-restore)).

### One story at a time is written as a draft of its title, sentence and steps, and a draft with changes is not set aside for another

Opening a draft gives it the next number in the tab, even when reopening the
same story. A new story starts with one empty step. A step the draft adds has an id below
0 from the draft's own counter until the design gives it one; a step it took
from the design keeps the design's. A draft that went out as a send, or waits
for the server to take it, is not set aside for another.

```quint
pure val noSteps: List[D::Step] = List()

pure def outAsASend(w: Web): bool = w.draft.sending != 0 or w.asking == AskingStory

pure def canNewStory(w: Web): bool = w.project != "" and not(w.draft.dirty) and not(outAsASend(w))
pure def newStory(w: Web): Web =
  { ...w, drafting: true, draftNumber: w.draftNumber + 1, draft: { ...noDraft, steps: List({ id: -1, text: "", links: D::noIds }), fresh: 1 } }

pure def canEditStory(w: Web, story: D::Story): bool =
  w.project != "" and story.id > 0 and story.steps.every(p => p.id > 0) and not(w.draft.dirty) and not(outAsASend(w))
pure def editStory(w: Web, story: D::Story): Web =
  { ...w, drafting: true, draftNumber: w.draftNumber + 1, draft: { ...noDraft, story: story.id, title: story.title, purpose: story.purpose, steps: story.steps } }

pure def alwaysADraftOnlyWhileWriting(w: Web): bool = not(w.drafting) implies w.draft == noDraft

pure def alwaysNewStepsComeFromTheCounter(w: Web): bool =
  w.draft.fresh >= 0 and w.draft.steps.every(p => p.id != 0 and (p.id < 0 implies 0 - p.id <= w.draft.fresh))

pure val minnow: D::Story = { id: 4, title: "Join", purpose: "", behind: false, steps: List({ id: 5, text: "Open sign up", links: List(3) }) }
pure val storyValues = Set(minnow, { ...minnow, id: 9, steps: noSteps }, { ...minnow, id: 0 })
```

### Every edit makes the draft one with changes

Retitling, rewording the sentence, retyping, adding, moving or removing a step,
and linking or unlinking a part each advance the draft revision. A draft is
edited only while it is neither
out as a send nor waiting for the server to take it, so what lands is what the
person sees.

```quint
pure val edits: Set[str] = Set("retitle", "rewordPurpose", "editStep", "addStep", "moveStep", "removeStep", "toggleLink")

pure def changed(d: Draft, w: Web): Web = { ...w, draft: { ...d, revision: d.revision + 1, dirty: true } }
pure def writing(w: Web): bool = w.drafting and not(outAsASend(w))
pure def hasDraftStep(d: Draft, stepId: int): bool = d.steps.some(p => p.id == stepId)

pure def stepAStoryWaitingForTheServerStaysAsTyped(before: Web, after: Web): bool =
  (before.asking == AskingStory and after.asking == AskingStory) implies
    (after.draft.title == before.draft.title and after.draft.purpose == before.draft.purpose and after.draft.steps == before.draft.steps)

pure def canRetitle(w: Web, text: str): bool = writing(w)
pure def retitle(w: Web, text: str): Web = changed({ ...w.draft, title: text }, w)

pure def canRewordPurpose(w: Web, text: str): bool = writing(w)
pure def rewordPurpose(w: Web, text: str): Web = changed({ ...w.draft, purpose: text }, w)

pure def canEditStep(w: Web, stepId: int, text: str): bool = writing(w) and hasDraftStep(w.draft, stepId)
pure def editStep(w: Web, stepId: int, text: str): Web =
  changed({ ...w.draft, steps: w.draft.steps.listMap(p => if (p.id == stepId) { ...p, text: text } else p) }, w)

pure val eval_witness_canEditStep = (("showDesign", "prj_1", 0), "newStory", ("editStep", -1, "Open sign up"))

pure def afterStep(steps: List[D::Step], prior: int, fresh: D::Step): List[D::Step] =
  if (prior == 0) steps.append(fresh)
  else steps.foldl(noSteps, (acc, p) => if (p.id == prior) acc.append(p).append(fresh) else acc.append(p))

pure def canAddStep(w: Web, prior: int): bool = writing(w) and (prior == 0 or hasDraftStep(w.draft, prior))
pure def addStep(w: Web, prior: int): Web =
  val n = w.draft.fresh + 1
  changed({ ...w.draft, fresh: n, steps: afterStep(w.draft.steps, prior, { id: 0 - n, text: "", links: D::noIds }) }, w)

pure val noStep: D::Step = { id: 0, text: "", links: D::noIds }

pure def canMoveStep(w: Web, at: int, target: int): bool = writing(w) and D::neighbours(at, target, w.draft.steps.length())
pure def moveStep(w: Web, at: int, target: int): Web =
  val a = w.draft.steps.nthOr(at, noStep)
  val b = w.draft.steps.nthOr(target, noStep)
  changed({ ...w.draft, steps: w.draft.steps.listMap(p => if (p == a) b else if (p == b) a else p) }, w)

pure def canRemoveStep(w: Web, stepId: int): bool = writing(w) and hasDraftStep(w.draft, stepId)
pure def removeStep(w: Web, stepId: int): Web =
  changed({ ...w.draft, steps: w.draft.steps.select(p => p.id != stepId), linking: if (w.draft.linking == stepId) 0 else w.draft.linking }, w)

pure def stepAnEditLeavesChanges(before: Web, via: str, after: Web): bool = edits.contains(via) implies
  (after.draft.dirty and after.draft.revision == before.draft.revision + 1)

pure val stepIdValues = Set(-1, 5)
pure val priorValues = Set(0, -1, 5)
pure val atValues = Set(0, 1, 2)
pure val targetValues = Set(0, 1, 2)

pure val eval_witness_canMoveStep = (("showDesign", "prj_1", 0), "newStory", ("addStep", 0), ("moveStep", 0, 1))
```

### A draft with changes is left only by Save only, by Save and update design once its change lands, by setting it aside, or by opening another project

A draft with no changes may be set aside for another story. Save only first
goes to the design and waits for its answer. Success closes only the draft
number and revision submitted. A later edit stays open with the story and
step ids assigned by that save, so another save updates the same story.
A failure leaves the draft untouched. Cancelling and opening another draft
keeps the new draft independent of the first save.
Save and update design goes out as a send, and the draft is done only once
that send lands; one that fails, is stopped, is cancelled or is answered with
a question leaves the draft open as it was typed. On a phone the draft shows
the answer to its own send, even after switching tabs or another story edit.
While its send runs, or the server has not yet taken it, the draft is neither
saved nor set aside.

```quint
pure val leaving: Set[str] = Set("draftSaved", "sendEnded", "discardDraft", "showDesign")

pure def canDiscardDraft(w: Web): bool = w.drafting and not(outAsASend(w))
pure def discardDraft(w: Web): Web = { ...w, drafting: false, draft: noDraft }

type StoredStep = { local: int, stored: int }
type SavedDraft = { number: int, revision: int, story: int, steps: List[StoredStep] }

pure def storedStep(saved: SavedDraft, id: int): int =
  val stored = saved.steps.foldl(0, (found, p) => if (id != 0 and p.local == id) p.stored else found)
  if (stored > 0) stored else id

pure def canDraftSaved(w: Web, project: str, saved: SavedDraft): bool =
  w.drafting and project == w.project and not(w.waiting) and not(outAsASend(w)) and
  saved.number == w.draftNumber and saved.revision <= w.draft.revision and saved.story > 0
pure def draftSaved(w: Web, project: str, saved: SavedDraft): Web =
  if (saved.revision == w.draft.revision and w.draft.linking == 0) discardDraft(w)
  else { ...w, draft: { ...w.draft, story: saved.story, linking: storedStep(saved, w.draft.linking),
    steps: w.draft.steps.listMap(p => { ...p, id: storedStep(saved, p.id) }) } }

pure val joined: SavedDraft = { number: 1, revision: 1, story: 4, steps: List() }
pure val savedValues = Set(joined, { ...joined, number: 2 }, { ...joined, steps: List({ local: -1, stored: 5 }) })
pure val eval_witness_canDraftSaved = (("showDesign", "prj_1", 0), "newStory", ("retitle", "Join"), ("draftSaved", "prj_1", joined))

pure def stepADraftWithChangesLeavesOnlyBySaveOrDiscard(before: Web, via: str, after: Web): bool =
  (before.drafting and before.draft.dirty and not(after.drafting and after.draft.story == before.draft.story)) implies leaving.contains(via)

pure def alwaysASendingDraftIsWritten(w: Web): bool = w.draft.sending != 0 implies w.drafting

pure def sometimesADraftWithChanges(w: Web): bool = w.drafting and w.draft.dirty and w.draft.steps.some(p => p.links.length() > 0)

pure val eval_witness_sometimesADraftWithChanges = (
  ("showDesign", "prj_1", 0), "newStory", ("addStep", 0), ("removeStep", -2), ("startLinking", -1), ("toggleLink", 2)
)
```

### A step of the draft is linked by picking parts in Design, each pick adding the part or taking it away

Linking puts the canvas in Comment, where a click links the part instead of
picking it.

```quint
pure def canStartLinking(w: Web, stepId: int): bool = writing(w) and hasDraftStep(w.draft, stepId)
pure def startLinking(w: Web, stepId: int): Web =
  { ...w, mode: Comment, switched: true, picked: 0, lit: 0, draft: { ...w.draft, linking: stepId } }

pure def toggled(links: List[int], element: int): List[int] =
  if (links.includes(element)) links.select(e => e != element) else links.append(element)

pure def canToggleLink(w: Web, element: int): bool = writing(w) and element > 0 and hasDraftStep(w.draft, w.draft.linking)
pure def toggleLink(w: Web, element: int): Web =
  changed({ ...w.draft, steps: w.draft.steps.listMap(p => if (p.id == w.draft.linking) { ...p, links: toggled(p.links, element) } else p) }, w)

pure def canStopLinking(w: Web): bool = w.draft.linking != 0
pure def stopLinking(w: Web): Web = { ...w, draft: { ...w.draft, linking: 0 } }

pure val eval_witness_canStopLinking = (("showDesign", "prj_1", 0), "newStory", ("startLinking", -1), "stopLinking")

pure def lawPickingTwiceUnlinks(links: List[int], element: int): bool =
  not(links.includes(element)) implies toggled(toggled(links, element), element) == links

pure val linksValues = Set(List(), List(3), List(2, 3))

pure def sometimesLinking(w: Web): bool = w.draft.linking != 0 and w.mode == Comment
```

### A step lights the parts linked to it, and each part it lights names that step when picked

A step lights only its parts still in the design, and its screen is the one
the first of them is on; a step with no part lights nothing and opens no
screen. Pressing a step shows its screen with them lit.

```quint
pure def linksOfStep(doc: D::Doc, stepId: int): List[int] =
  doc.stories.foldl(D::noIds, (found, s) => found.concat(s.steps.foldl(D::noIds, (inner, p) => if (p.id == stepId) inner.concat(p.links) else inner)))

pure def litBy(doc: D::Doc, stepId: int): List[int] = linksOfStep(doc, stepId).select(e => D::hasElement(doc, e))

pure def screenOfStep(doc: D::Doc, stepId: int): int =
  val first = litBy(doc, stepId).nthOr(0, 0)
  doc.elements.foldl(0, (on, e) => if (on == 0 and e.id == first) e.screen else on)

pure def canShowStep(w: Web, stepId: int, screen: int): bool = w.project != "" and stepId > 0 and screen > 0
pure def showStep(w: Web, stepId: int, screen: int): Web = { ...w, lit: stepId, screen: screen, picked: 0, side: Canvas }

pure def lawALitPartIsInTheDesign(doc: D::Doc, stepId: int): bool = litBy(doc, stepId).every(e => D::hasElement(doc, e))

pure def lawALitPartNamesItsStep(doc: D::Doc, stepId: int): bool =
  litBy(doc, stepId).every(e => placesOf(doc, e).some(pl => pl.step == stepId))

pure def sometimesAStepLit(w: Web): bool = w.lit != 0 and w.side == Canvas

pure val eval_witness_sometimesAStepLit = (("showDesign", "prj_1", 0), ("showStep", 5, 1))
```

### Save and update design, with Save only beside it, is what a draft offers when a step it keeps is new or has no part, or its story is already ahead of the design

Save and update design is a send that uses what the size chosen in the
composer uses, and says so. Only activating that button starts the send.
Enter in the title or sentence never starts it. Save only is free. Otherwise
the draft offers a
plain Save, which is free. A step left with no words is not kept; the
editor keeps a step's words without the spaces around them, so a step of only
spaces has none. A step is new, or has no part, as the design now stands.

```quint
pure def keptStep(p: D::Step): bool = p.text != ""

pure def savesAhead(doc: D::Doc, d: Draft): bool =
  doc.stories.some(s => s.id == d.story and s.behind) or
  d.steps.some(p => keptStep(p) and (not(oldStep(doc, d, p)) or keptLinks(doc, p).length() == 0))

pure def lawANewStepSavesAhead(doc: D::Doc, d: Draft): bool =
  d.steps.some(p => keptStep(p) and p.id < 0) implies savesAhead(doc, d)

pure val dValues = Set(noDraft, { ...noDraft, story: 4, title: "Join", steps: List({ id: 5, text: "Open sign up", links: List(3) }, { id: -1, text: "Join", links: D::noIds }), fresh: 1 },
  { ...noDraft, story: 4, title: "Join", steps: List({ id: 5, text: "Open sign up", links: List(3, 9) }, { id: 12, text: "Pay", links: List(7) }) })
```

### A draft saves what the design still holds, and as new what went while it was open

A story deleted or undone away while its draft is open is saved as a new
story, and the editor says it went. A step its story no longer holds is saved
as a new step, and a step keeps only its links to parts still in the design.

```quint
pure def keptStory(doc: D::Doc, d: Draft): int = if (D::hasStory(doc, d.story)) d.story else 0

pure def oldStep(doc: D::Doc, d: Draft, p: D::Step): bool = p.id > 0 and D::ownStep(doc, d.story, p.id)

pure def keptLinks(doc: D::Doc, p: D::Step): List[int] = p.links.select(e => D::hasElement(doc, e))

pure def lawADraftSavesOnlyWhatTheDesignHolds(doc: D::Doc, d: Draft): bool =
  d.steps.every(p =>
    (oldStep(doc, d, p) implies doc.stories.some(s => s.id == d.story and s.steps.some(q => q.id == p.id))) and
    keptLinks(doc, p).every(e => doc.elements.some(x => x.id == e)))
```

### A screen is reached when a chain of clicks from the first screen leads to it, and Stories flags a story with a part on a screen nothing leads to

A lead is a part on one screen that opens another. Only someone who can edit
sees the flag, and a delete that leaves a screen nothing leads to says so.

```quint
type Lead = { from: int, to: int }

pure def spread(doc: D::Doc, leads: List[Lead], reached: List[int]): List[int] =
  leads.foldl(reached, (r, l) => if (r.includes(l.from) and not(r.includes(l.to)) and D::hasScreen(doc, l.to)) r.append(l.to) else r)

pure def reachedIn(doc: D::Doc, leads: List[Lead]): List[int] =
  if (doc.screens.length() == 0) D::noIds
  else doc.screens.foldl(List(doc.screens.nthOr(0, D::noScreen).id), (r, s) => spread(doc, leads, r))

pure def unreached(doc: D::Doc, leads: List[Lead]): List[int] =
  val reached = reachedIn(doc, leads)
  doc.screens.select(s => not(reached.includes(s.id))).listMap(s => s.id)

pure def offTrack(doc: D::Doc, leads: List[Lead], s: D::Story): bool =
  val lost = unreached(doc, leads)
  s.steps.some(p => p.links.some(e => doc.elements.some(x => x.id == e and lost.includes(x.screen))))

pure def lawTheFirstScreenIsReached(doc: D::Doc, leads: List[Lead]): bool =
  doc.screens.length() > 0 implies not(unreached(doc, leads).includes(doc.screens.nthOr(0, D::noScreen).id))

pure val leadsValues = Set(List(), List({ from: 1, to: 6 }), List({ from: 6, to: 1 }))
```

## Story: Choose a plan and know what is left

> As a person, I want to see my remaining points, compare Free, Pro and
> Business, and see the full charge before paying on Stripe's page.

Pricing shows three cards. Free costs $0. Pro costs $25 a month and
Business costs $100 a month. Choosing Yearly changes the charges to $250
and $1,000 a year. Each card describes usage and features in plain language.
Pricing omits points, the allowance picker, provider rates, estimates and
billing explanations, including for a signed-in person. Its top bar links
to Plan and billing. Elsewhere in the signed-in workspace this link shows
available points to two decimal places. Payment failure emails and reminders
about a plan that ended open Plan and billing, even after sign-in. The
composer shows current provider rates for each tier and the estimated
points beside Send before a person commits to a change.

Plan and billing shows available points, usage, pending reservations, the
next renewal and any scheduled change. It shows the newest 20 usage entries
first. Show older usage reveals the next 20 without losing the ones already
shown. It lists released points and their
expiry dates, locked points, the next monthly release on an annual plan
and the price of a 50-point top-up. It shows any failed payment. Keep my
plan appears beside a plan set to change or end. Change plan opens a
private comparison with all eleven monthly allowances for Pro and Business,
both billing intervals and the recurring price for each choice. Stripe
shows any amount due now before confirmation. The renewal estimate uses
the next plan's price and billing interval. The prototype simulates this
approval for a workspace. Its preview and balance use the paid share of the
invoice and the remaining release dates, including upgrades between plans
with the same monthly allowance.
Card and receipts and Keep my plan open Stripe's portal. Cancel plan opens
a confirmation dialog that explains what stays. Confirming schedules
cancellation at the end of the paid term without a visit to Stripe.

Choosing a first paid plan opens its Stripe Checkout. After checkout the
person returns to the project they came from or to Plan and billing. New
points appear only after confirmed payment. Pricing reached
from a project offers a way back to it by name. A signed-out person choosing a paid plan
signs in and comes back to Pricing with the same plan and billing
interval selected. Sign-in and Pricing show its name and full charge.
Continuing opens Checkout for a new subscriber or Stripe's
portal for a change. Selecting other terms clears the pending offer and
its retry button. Choosing the same offer again can reuse its blocked
page until a different Checkout or portal replaces it. Choosing the old
offer after that opens a fresh page in one step.
If Stripe's page has not opened after half a minute, the person is
told it did not open. If the browser blocks an available Stripe page,
Retry Stripe opens that same page without requesting another checkout,
top-up, domain order or portal. The page stays only in this tab's memory.
Retry holds the selected terms steady while it checks the signed-in
person and reads the account again. A changed
account, closed order or replaced link cannot open the old page.
A top-up opens only when the order amount, the price on the button
and the current plan's top-up price agree. If the price changes, the
person can start a new checkout at the new price in one step.
If the account cannot be read, Pricing and Plan and
billing say so and offer to try again. The account's rules are in
[Billing](../billing/).

### Available points are shown to two decimal places, never below zero or above total grants

```quint
import billing as B from "../billing"
import prices as Pr from "../billing/prices"

pure def creditsLeft(account: B::Account): int = Pr::pointCents(B::left(account))

pure def lawCallsLeftAreWithinThePlan(account: B::Account): bool =
  (account.used >= 0 and account.held >= 0) implies (0 <= creditsLeft(account) and creditsLeft(account) <= Pr::pointCents(account.granted))

pure val accountValues = Set(
  B::initial,
  { ...B::initial, used: 7, held: 4 },
  { ...B::initial, used: 50 },
  { ...B::initial, plan: Pr::P20, subscription: "sub_1", customer: "cus_1", used: 3 },
  { ...B::initial, plan: Pr::P100, subscription: "sub_1", customer: "cus_1", ending: true },
  { ...B::initial, plan: Pr::P200, next: Pr::P20, subscription: "sub_1", customer: "cus_1" },
  { ...B::initial, customer: "cus_1" },
  { ...B::initial, closed: true },
  { ...B::initial, plan: Pr::P20, subscription: "sub_1", customer: "cus_1",
    orders: List({ ...B::noOrder, id: "ord_1", about: "www.shop.example", name: "shop.example", amount: 1200, stage: B::Open, checkout: "https://checkout.stripe.com/c/pay/cs_1" }) },
  { ...B::initial, plan: Pr::P100, next: Pr::P20, subscription: "sub_1", customer: "cus_1", periodEnds: 40, used: 9 },
  { ...B::initial, plan: Pr::P20, subscription: "sub_1", customer: "cus_1", periodEnds: 40, pastDue: true }
)
```

### The next renewal shows the next plan’s included points only while it renews

Amounts are shown in points. The renewal estimate is one monthly allocation even for an annual invoice. A past-due payment or ending plan replaces the renewal estimate with an
alert. The estimate does not add to the available balance.

```quint
pure def renewalCreditCents(account: B::Account): int =
  if (account.periodEnds > 0 and not(account.ending) and not(account.pastDue) and Pr::isPaid(account.next))
    Pr::pointCents(Pr::allowanceOf(account.next))
  else 0

pure def lawTheCallsBackAreWhatTheNextMonthGives(account: B::Account): bool =
  renewalCreditCents(account) > 0 implies
    renewalCreditCents(account) == Pr::pointCents(Pr::allowanceOf(account.next))
```

### A plan's button asks a signed-out person to sign in, takes a person with no subscription to Stripe's Checkout and one with a subscription to Stripe's portal

Only plans on the current price list are available for selection.
The card of the person's own plan says so and offers nothing. A chosen plan
goes to the Checkout opened for it, never to an earlier one. Free's card, for
a person whose paid plan runs and is not already ending, opens the same
cancellation confirmation as Plan and billing. On Pricing it describes
the change in access without showing point amounts.

```quint
type PlanChoice = SignInFirst | Yours | Checkout | Portal | EndPlan | NoChoice

pure def choiceOn(account: B::Account, signedIn: bool, plan: Pr::Plan): PlanChoice =
  if (not(signedIn)) SignInFirst
  else if (account.closed) NoChoice
  else if (plan == account.plan) Yours
  else if (not(Pr::listedPlan(plan))) NoChoice
  else if (account.subscription == "") (if (Pr::isPaid(plan)) Checkout else NoChoice)
  else if (account.customer == "") NoChoice
  else if (Pr::isPaid(plan)) Portal
  else if (account.ending) NoChoice
  else EndPlan

pure def checkoutFor(account: B::Account, plan: Pr::Plan): str =
  if (account.asked == plan and account.checkout != "") account.checkout else ""

pure def lawCheckoutOnlyWhereBillingStartsOne(account: B::Account, plan: Pr::Plan): bool =
  choiceOn(account, true, plan) == Checkout implies B::canStartCheckout(account, plan, "", B::Person)

pure def lawThePortalOnlyForACustomer(account: B::Account, plan: Pr::Plan): bool =
  choiceOn(account, true, plan) == Portal implies B::canOpenPortal(account, plan, B::Person)

pure def lawACheckoutIsForThePlanChosen(account: B::Account, plan: Pr::Plan): bool =
  checkoutFor(account, plan) != "" implies account.asked == plan

pure def lawFreeEndsThePlanAsPlanAndBillingDoes(account: B::Account, plan: Pr::Plan): bool =
  choiceOn(account, true, plan) == EndPlan implies billingOffers(account).contains(CancelPlan)

pure val planValues = Set(Pr::Free, Pr::P20, Pr::Builder, Pr::P100, Pr::P200, Pr::Pro100, Pr::Business400Annual)
```

### Plan and billing offers the card and receipts to a Stripe customer, Cancel plan only while a paid plan runs and is not already ending, and Keep my plan while it ends or moves

Card and receipts and Keep my plan open Stripe's portal; Cancel plan is one
Billing takes from the page itself.

```quint
type BillingAction = SeePlans | CardAndReceipts | CancelPlan | KeepPlan

pure def offered(account: B::Account, offer: BillingAction): bool =
  val runs = account.subscription != "" and account.customer != ""
  match offer {
    | SeePlans => true
    | CardAndReceipts => account.customer != ""
    | CancelPlan => runs and not(account.ending) and not(account.closed)
    | KeepPlan => runs and (account.ending or account.next != account.plan)
  }

pure def billingOffers(account: B::Account): Set[BillingAction] =
  Set(SeePlans, CardAndReceipts, CancelPlan, KeepPlan).filter(offer => offered(account, offer))

pure def lawEveryPortalActionHasThePortal(account: B::Account): bool =
  (billingOffers(account).contains(CardAndReceipts) or billingOffers(account).contains(KeepPlan)) implies B::canOpenPortal(account, Pr::Free, B::Person)

pure def lawCancelPlanIsOneBillingTakes(account: B::Account): bool =
  billingOffers(account).contains(CancelPlan) implies B::canCancelPlan(account, B::Person)

pure def lawKeepOnlyWhatIsChanging(account: B::Account): bool =
  billingOffers(account).contains(KeepPlan) implies (account.ending or account.next != account.plan)

pure def lawCancelOnlyWhileAPaidPlanRuns(account: B::Account): bool =
  billingOffers(account).contains(CancelPlan) implies (account.subscription != "" and not(account.ending))
```

## Story: Send from the workspace

> As a person designing an app, I want to say what to change in the chat with
> the comments waiting in the composer, see the reply as it is written and
> what it used, stop it, and know what a send uses before I press Send, so
> that I am never charged by surprise and never lose what I typed.

The chat beside every tab is the project's one conversation: each message
says who sent it, the reply streams while it is written and ends saying what
changed with links to the screens and stories it touched, and each reply
says what it used. A send that waits behind another says "Runs after the
current change" and can be cancelled; the running one can be stopped. A send
that fails, is stopped or is cancelled retains actual provider charges and says why in plain
words. Its chips and message return to an empty composer. With an empty
composer an editor can also choose Use message again on their own failed,
stopped or cancelled message. This restores the text and focuses the composer
without sending it or replacing a new draft. Only Send tries again. The
composer holds the words, the chips, the size picker and
Send; Enter sends, Shift with Enter starts a new line, and the words box
keeps the focus after a send. Until the design and the conversation have
loaded, the chat shows that they are loading, never the first project's
question. The size picker offers the sizes the plan sends at, each with its hint
and what one message at it uses; on Free the others say "On paid plans".
Send shows an estimate in points. Actual cost settles even when work fails. With too few points left
for the size, one calm prompt that says when the points renew and offers See
plans takes Send's place. The prompt a project was made from is its first
message. On Stories, Save and update design and Update design are sends at
the size chosen in the composer; when billing would not hold one, it is off
and says what it uses and how many points are left. A person who cannot edit
sees neither the conversation nor the composer, and one line says why. The
conversation's own rules are in
[Chat](../chat/), and what a send holds and uses in [Billing](../billing/).

### The owner can queue messages while a project is being set up

The project card and chat show "Setting up · 0 of 4" and count each part as
it is ready. The owner sees the original prompt, can send more messages and
can cancel a waiting message. Each says "Waiting for project setup". No
points are held until the project is active. The project menu stays closed.

```quint
pure def chatAvailable(access: Access, phase: P::Phase): bool =
  (phase == P::Provisioning and access == Owner) or actionsOn(access, phase).contains(Rename)

pure def lawSetupChatKeepsTheMenuClosed(access: Access): bool =
  (chatAvailable(access, P::Provisioning) == (access == Owner)) and actionsOn(access, P::Provisioning).size() == 0
```

### Nothing is sent until Send, and only one send at a time waits for the server to take it

Typing and choosing a size send nothing. Send in the composer needs words or
a chip; Save and update design needs the story being written, and not out
as a send already, and only one story at a time is out as a send. While a
message waits for the server to take it, its words cannot be typed over, so
the words the server takes are the ones the person sees. Once the server has
taken a send, the words it took leave the composer and the page follows that
send until it ends; words an ended send gave back meanwhile stay. A send the
server refuses keeps the words where they were.

```quint
pure def canTypeMessage(w: Web, text: str): bool = w.project != "" and w.asking != AskingMessage
pure def typeMessage(w: Web, text: str): Web = { ...w, typed: text }

pure def canChooseSize(w: Web, modelSize: Sz::Size): bool = modelSize != w.modelSize
pure def chooseSize(w: Web, modelSize: Sz::Size): Web = { ...w, modelSize: modelSize }

pure def ready(w: Web, asking: Asking, chipCount: int): bool =
  match asking {
    | NotAsking => false
    | AskingMessage => w.typed != "" or chipCount > 0
    | AskingStory => writing(w)
    | AskingUpdate => true
  }

pure def canStartSend(w: Web, project: str, asking: Asking, chipCount: int): bool =
  project != "" and project == w.project and w.asking == NotAsking and ready(w, asking, chipCount)
pure def startSend(w: Web, project: str, asking: Asking, chipCount: int): Web = { ...w, asking: asking }

pure def canSendTaken(w: Web, project: str, turn: int, text: str): bool =
  w.asking != NotAsking and project == w.project and turn >= 1 and not(w.sent.includes(turn)) and w.draft.sending != turn and
  (w.asking == AskingStory implies (w.drafting and w.draft.sending == 0))
pure def sendTaken(w: Web, project: str, turn: int, text: str): Web =
  if (w.asking == AskingMessage) { ...w, asking: NotAsking, typed: if (w.typed == text) "" else w.typed, sent: w.sent.append(turn) }
  else if (w.asking == AskingStory) { ...w, asking: NotAsking, draft: { ...w.draft, sending: turn, linking: 0 } }
  else { ...w, asking: NotAsking }

pure def canSendRefused(w: Web, project: str): bool = w.asking != NotAsking and project == w.project
pure def sendRefused(w: Web, project: str): Web = { ...w, asking: NotAsking }

pure def stepWordsWaitingForTheServerStayAsTyped(before: Web, via: str, after: Web): bool =
  (before.asking == AskingMessage and after.asking == AskingMessage and via != "sendEnded") implies after.typed == before.typed

pure def lawATakenSendClearsOnlyTheWordsItTook(w: Web, turn: int, text: str): bool =
  (canSendTaken(w, w.project, turn, text) and w.asking == AskingMessage and w.typed != text) implies sendTaken(w, w.project, turn, text).typed == w.typed

pure def alwaysOneStoryOutAtATime(w: Web): bool = w.asking == AskingStory implies w.draft.sending == 0

pure def stepOnlySendStartsASend(before: Web, via: str, after: Web): bool =
  (after.asking != NotAsking and before.asking == NotAsking) implies via == "startSend"

pure def alwaysAskingOnlyOnAProject(w: Web): bool = w.asking != NotAsking implies w.project != ""

pure val askingValues = Set(AskingMessage, AskingStory, AskingUpdate)
pure val chipCountValues = Set(0, 2)

pure def sometimesTwoSendsFollowed(w: Web): bool = w.sent.length() >= 2

pure val eval_witness_sometimesTwoSendsFollowed = (
  ("showDesign", "prj_1", 1),
  ("typeMessage", "Add a booking screen"), ("startSend", "prj_1", AskingMessage, 0),
  ("sendTaken", "prj_1", 1, "Add a booking screen"),
  ("typeMessage", "Add a calendar"), ("startSend", "prj_1", AskingMessage, 0),
  ("sendTaken", "prj_1", 2, "Add a calendar")
)

pure def sometimesADraftOutAsASend(w: Web): bool = w.drafting and w.draft.sending > 0

pure val eval_witness_sometimesADraftOutAsASend = (
  ("showDesign", "prj_1", 0), "newStory", ("startSend", "prj_1", AskingStory, 0), ("sendTaken", "prj_1", 1, "")
)
```

### A send of this page that fails, is stopped or is cancelled gives its words back to an empty composer

Its chips come back with it, as the composer's chips say. A story sent with
Save and update design closes its draft only when it lands; otherwise the
draft is open again as it was typed. Words typed since are kept, and the
words that came back are the send's own.

```quint
pure def ended(finish: C::Phase): bool =
  finish == C::Applied or finish == C::AskedBack or finish == C::Failed or finish == C::Stopped or finish == C::Cancelled

pure def givesBack(finish: C::Phase): bool = finish == C::Failed or finish == C::Stopped or finish == C::Cancelled

pure def canSendEnded(w: Web, project: str, turn: int, finish: C::Phase, text: str): bool =
  project == w.project and turn >= 1 and ended(finish) and (w.sent.includes(turn) or (w.drafting and w.draft.sending == turn))
pure def sendEnded(w: Web, project: str, turn: int, finish: C::Phase, text: str): Web =
  if (w.sent.includes(turn)) { ...w, sent: w.sent.select(t => t != turn), typed: if (givesBack(finish) and w.typed == "") text else w.typed }
  else if (finish == C::Applied) { ...w, drafting: false, draft: noDraft }
  else { ...w, draft: { ...w.draft, sending: 0, replyTurn: turn } }

pure def lawAnEndedSendGivesBackItsWords(w: Web, turn: int, finish: C::Phase, text: str): bool =
  (canSendEnded(w, w.project, turn, finish, text) and w.sent.includes(turn) and givesBack(finish) and w.typed == "")
    implies sendEnded(w, w.project, turn, finish, text).typed == text

pure def lawALandedStoryClosesItsDraft(w: Web, turn: int, text: str): bool =
  (canSendEnded(w, w.project, turn, C::Applied, text) and not(w.sent.includes(turn))) implies not(sendEnded(w, w.project, turn, C::Applied, text).drafting)

pure val finishValues = Set(C::Applied, C::AskedBack, C::Failed, C::Stopped, C::Cancelled, C::Asked)

pure def sometimesWordsGivenBack(w: Web): bool = w.typed != "" and w.sent.length() == 0 and w.project != "" and w.asking == NotAsking and w.seq >= 1

pure val eval_witness_canSendEnded = (
  ("showDesign", "prj_1", 0), "newStory", ("startSend", "prj_1", AskingStory, 0), ("sendTaken", "prj_1", 1, ""),
  ("sendEnded", "prj_1", 1, C::Applied, "")
)

pure val eval_witness_sometimesWordsGivenBack = (
  ("showDesign", "prj_1", 1), ("typeMessage", "Add a booking screen"), ("startSend", "prj_1", AskingMessage, 0),
  ("sendTaken", "prj_1", 1, "Add a booking screen"), ("sendEnded", "prj_1", 1, C::Failed, "Add a booking screen")
)
```

### The size picker offers the sizes the plan sends at, and a size the plan does not allow is sent at Normal

The picker opens above the composer, so every size it offers is on screen,
on a phone as on a desktop, and moves with the arrow keys.

```quint
pure def sizeFor(plan: Pr::Plan, chosen: Sz::Size): Sz::Size = if (Pr::sizeAllowed(plan, chosen)) chosen else Sz::Normal

pure def lawTheSizeSentIsOneThePlanAllows(plan: Pr::Plan, chosen: Sz::Size): bool = Pr::sizeAllowed(plan, sizeFor(plan, chosen))
```

### Send is offered only when billing would hold what it uses, and otherwise the composer says why

Reserved credits are unavailable until settlement. Pending receipts block new paid operations. The picker shows current market estimates in points per million input and output tokens, or explicitly labels the catalog ceiling when the market is unavailable. No fixed per-send price is shown. The server re-quotes each attempt and refuses a quote exceeding the available balance.

```quint
type Offer = SendIt | CallsInUse | TooFewAtThisSize | NoCallsLeft | AccountClosed

pure def offerOf(account: B::Account, chosenSize: Sz::Size): Offer =
  if (account.closed) AccountClosed
  else if (B::grants(account, Pr::Send, chosenSize)) SendIt
  else if (Pr::sizeAllowed(account.plan, chosenSize) and (B::left(account) + account.held > 0 or account.usages.some(u => u.pending))) CallsInUse
  else if (Sz::sizes.some(z => B::grants(account, Pr::Send, z))) TooFewAtThisSize
  else NoCallsLeft

pure def lawSendOnlyWhenBillingHoldsIt(account: B::Account, chosenSize: Sz::Size): bool =
  offerOf(account, chosenSize) == SendIt implies B::grants(account, Pr::Send, chosenSize)

pure def lawNoSendAtZero(account: B::Account, chosenSize: Sz::Size): bool =
  B::left(account) <= 0 implies offerOf(account, chosenSize) != SendIt

pure def lawASmallerSizeIsOfferedOnlyWhenOneWorks(account: B::Account, chosenSize: Sz::Size): bool =
  offerOf(account, chosenSize) == TooFewAtThisSize implies Sz::sizes.some(z => B::grants(account, Pr::Send, z))

pure val chosenSizeValues = Set(Sz::Normal, Sz::High)
```

## Story: Work with my teams

> As a person who works with others, I want People to list my teams and who
> is in each, make a team, add people by email, remove them, leave a team and
> delete one, and choose in the account menu whose projects Projects lists,
> so that sharing with a group is one step and costs nothing.

People lists the person's teams, each with its owners, members and the
addresses invited, and New team. A team has no seats and adding a person is
free. An invite is mailed to the address typed; its link carries that
address and opens Sign in with the invitation, which asks a signed-out person
to sign in with it, offers a signed-in one Join while the invite waits for
them, and, signed in with another address, names the address it is for and
offers Sign out. Shared with me shows each invitation not yet answered, with
Join, above what is shared, so what a team shares is found there. The account
menu's "Show the projects of" lists Just me and each team, only when the
person has a team; choosing a team opens Projects for it, which lists the
projects shared with the team ([Sharing](../review/)), the person's own
included, or says nothing is shared with it yet. A team's actions are
offered once its people have loaded, so Leave is never offered to the last
owner of others. The owner confirms deletion by typing the team name. A
deleted team leaves the active list and account menu for everyone at once,
and its invitation says it was deleted. In a separate Deleted teams section
of People, only its owners see the team and how many days they have to
restore it. Restoring returns members to the team without reviving pending
invitations. A new
project is private wherever it is made. Who may change a team is
in [Identity](../identity/#story-work-as-a-team).

### A team offers its owner Rename, Add and Delete, offers Leave to anyone in it but the last owner of others, and offers Join to someone invited

```quint
import identity as I from "../identity"

type TeamAction = RenameTeam | AddPerson | DeleteTeam | LeaveTeam | JoinTeam
type TeamView = { role: I::Role, owners: int, members: int }

pure def asOrg(t: TeamView): I::Org = { ...I::initial, space: I::Team, owners: t.owners, members: t.members, watched: t.role }

pure def teamActions(t: TeamView): Set[TeamAction] =
  val o = asOrg(t)
  val runs = if (I::may(t.role, I::ManageMembers) and I::runsTheTeam(o)) Set(RenameTeam, AddPerson, DeleteTeam) else Set()
  val leaves = if (I::canLeave(o)) Set(LeaveTeam) else Set()
  val joins = if (t.role == I::Invited) Set(JoinTeam) else Set()
  runs.union(leaves).union(joins)

pure def lawOnlyAnOwnerRunsATeam(t: TeamView): bool =
  (teamActions(t).contains(RenameTeam) or teamActions(t).contains(AddPerson) or teamActions(t).contains(DeleteTeam)) implies t.role == I::Owner

pure def lawTheLastOwnerOfOthersIsNotOfferedLeave(t: TeamView): bool =
  I::lastOwnerOfOthers(asOrg(t)) implies not(teamActions(t).contains(LeaveTeam))

pure val tValues = Set(
  { role: I::Owner, owners: 1, members: 0 },
  { role: I::Owner, owners: 1, members: 2 },
  { role: I::Owner, owners: 2, members: 1 },
  { role: I::Member, owners: 1, members: 1 },
  { role: I::Invited, owners: 1, members: 0 }
)
```

### An owner removes a member or makes them an owner, removes another owner while one stays, and cancels an invite

```quint
type MemberAction = RemoveMember | MakeOwner | CancelInvite

pure def memberActions(me: I::Role, them: I::Role, owners: int): Set[MemberAction] =
  if (not(I::may(me, I::ManageMembers))) Set()
  else if (them == I::Member) Set(RemoveMember, MakeOwner)
  else if (them == I::Owner and owners > 1) Set(RemoveMember)
  else if (them == I::Invited) Set(CancelInvite)
  else Set()

pure def lawOnlyAnOwnerChangesSomeoneElse(me: I::Role, them: I::Role, owners: int): bool =
  memberActions(me, them, owners).size() > 0 implies me == I::Owner

pure def lawTheLastOwnerIsNeverRemoved(me: I::Role, owners: int): bool =
  owners <= 1 implies not(memberActions(me, I::Owner, owners).contains(RemoveMember))

pure val ownersValues = Set(0, 1, 2)
```

### The account menu offers Just me and each team the person is in, and only when they have a team

A space is the person's own or a team, with their place in it and whether it
is open. Nobody is in a team that was deleted.

```quint
type Membership = { org: str, team: bool, name: str, watched: I::Role, phase: I::Phase }

pure def openTeams(ms: List[Membership]): List[Membership] = ms.select(m => m.team and m.phase == I::Active)

pure def teamsOf(ms: List[Membership]): List[Membership] = openTeams(ms).select(m => I::belongs(m.watched))

pure def switcherOf(ms: List[Membership]): List[str] =
  if (teamsOf(ms).length() == 0) List() else List("").concat(teamsOf(ms).listMap(m => m.org))

pure def lawTheSwitcherListsOnlyMyTeams(ms: List[Membership]): bool =
  switcherOf(ms).every(org => org == "" or teamsOf(ms).some(m => m.org == org))

pure val own: Membership = { org: "org_1", team: false, name: "", watched: I::Owner, phase: I::Active }
pure val studio: Membership = { org: "org_2", team: true, name: "Studio", watched: I::Member, phase: I::Active }
pure val shopInvite: Membership = { org: "org_3", team: true, name: "Shop", watched: I::Invited, phase: I::Active }
pure val oldTeam: Membership = { org: "org_4", team: true, name: "Old", watched: I::Owner, phase: I::Deleted }
pure val oldInvite: Membership = { org: "org_4", team: true, name: "Old", watched: I::Invited, phase: I::Deleted }
pure val msValues = Set(List(), List(own), List(own, studio), List(own, studio, shopInvite), List(own, shopInvite), List(own, oldTeam), List(own, studio, oldTeam), List(own, oldInvite))
```

### An invitation lets the intended person join or tells them they already belong, the team is gone or the invitation is for someone else

```quint
type InviteSeen = JoinIt | AlreadyIn | TeamDeleted | NotForThisAddress

pure def inviteSeen(ms: List[Membership], org: str): InviteSeen =
  if (openTeams(ms).some(m => m.org == org and m.watched == I::Invited)) JoinIt
  else if (openTeams(ms).some(m => m.org == org and I::belongs(m.watched))) AlreadyIn
  else if (ms.some(m => m.org == org and m.team)) TeamDeleted
  else NotForThisAddress

pure def lawJoinOnlyAWaitingInvite(ms: List[Membership], org: str): bool =
  inviteSeen(ms, org) == JoinIt implies ms.some(m => m.org == org and m.watched == I::Invited)

pure val orgValues = Set("org_1", "org_2", "org_3", "org_4")
```

### A deleted team leaves People and the account menu, and its invitation says it was deleted

The active team list offers no Rename, Add, Delete, Leave or Join for a
deleted team. The recovery section uses the owner's current Identity state
to show the remaining days. Restore is unavailable once the window ends
or the owner loses access, and during an account suspension.

The recovery and activity menus compare the text people see, including
the personal account label and any deletion marker. When two choices
read the same, show the last six characters of each space ID. Use the
whole ID if the shorter label would still be ambiguous.

```quint
type SpaceLabel = { org: str, caption: str, brief: str, fullLabel: str }

pure def spaceMenuLabel(labels: List[SpaceLabel], chosen: SpaceLabel): str =
  if (not(labels.some(row => row.org != chosen.org and (row.caption == chosen.caption or row.fullLabel == chosen.caption)))) chosen.caption
  else if (labels.some(row => row.org != chosen.org and (row.brief == chosen.brief or row.caption == chosen.brief))) chosen.fullLabel
  else chosen.brief

pure def recoveryTeams(ms: List[Membership]): List[Membership] =
  ms.select(m => m.team and m.phase == I::Deleted and m.watched == I::Owner)

pure def restoreDays(place: I::Org): int =
  if (I::canRestore(place, place.watched) and not(place.accountDeleted))
    I::retentionDays - place.daysDeleted
  else 0

pure def lawPeopleListsOnlyOpenTeams(ms: List[Membership]): bool =
  openTeams(ms).every(m => m.phase == I::Active) and teamsOf(ms).every(m => m.phase == I::Active)

pure def lawADeletedTeamIsNeitherJoinedNorIn(ms: List[Membership], org: str): bool =
  (inviteSeen(ms, org) == JoinIt or inviteSeen(ms, org) == AlreadyIn) implies ms.some(m => m.org == org and m.phase == I::Active)
```

## Story: Share a project and open what is shared

> As the owner of a project, or someone who can edit it, I want one Share
> dialog over every tab that says who may open the design and who may open
> the app preview, with the link to copy and the people and teams invited;
> and as someone it is shared with, I want to find it under Shared with me
> or open its link, click through the design, read its stories and comment,
> so that the people I choose see the work and comment on it, and nobody
> pays for looking.

Share sits in the project's top bar beside the avatars of the other people
who have the project open now, at most three and how many more, and opens one dialog with two parts, Design and
App preview. Each part says who may open it: Only me, People I invite or
Anyone with the link; the owner chooses, and someone who can edit sees the
choice. Anyone with the link shows the link to copy. Under it are the owner,
then each person and team invited with what they can do, a person who has no
account yet as invited, and someone invited to edit who has no paid plan as
viewing and commenting until they choose one; the person's own teams can be
added with one press. An invitation takes an email address and, from the
owner on the design, Can view or Can edit. The email inviting someone to a
project carries their address and opens Sign in with it, then Shared with
me; signed in with another address, it names the address it is for and
offers Sign out. Shared with me on Projects lists
what others shared with the person, each with its owner and whether they
can view or edit; a project opened from it shows what the person may do,
and someone invited to edit without a paid plan sees one line saying what a
plan adds. The project name's menu offers Download a copy of the design and
its stories to the owner and to anyone who can edit. Version history lets
them read a story and its steps and download any saved design without
restoring it. After a build, the same menu and Export project on App open
the export dialog, which offers the checked source ZIP only while Advanced
mode is on. Only the owner can export the project ZIP,
which adds the design, stories, rendered screens and built website. Its
manifest names the app version, the source commit and the separate design
revision; for a version built before slop.tech kept app code it holds no
source and its manifest says so. What the app's users saved stays on
slop.tech and is in no project download: the dialog and manifest say so,
and the dialog points to See what your app keeps, where the makers download
it. Advanced mode's Download app code opens the same dialog.
They can pick a published release or the uploaded preview. The link opens the
shared view without an account: the design to click through and comment
on, beside its stories to read and the visitor's own comments, each sent to
the owner until the change it asked for lands and then done, with no
editing, no Send and no conversation, and Report this page at its foot. A
comment from someone who can view reaches the composer of those who can
edit as a chip with their name. Another editor's change appears without a
reload. The app preview's own address is the way in to it, shared the same
way. Who may open what is in [Sharing](../review/).

The report form names the page from the current card. Submit the reason
with that card's receipt. A network failure leaves the reason ready for
retry. Lost access, a removed page or a changed target closes the form and
discards the stale card. The visitor can reopen it from the page.

### The Share dialog lets the owner choose who may open each part, invite to view either part or to edit the design, and remove anyone; someone who can edit invites and removes only viewers; someone who can view shares nothing

What the dialog offers is what sharing takes from the one who asks.

```quint
import review as R from "../review"

type ShareOffer = ChooseWho | InviteToView | InviteToEdit | RemoveViewer | RemoveEditor

pure def sharerOf(access: Access): R::Sender = if (access == Owner) R::Owner else if (access == Editor) R::Editor else R::Viewer

pure def shareOffers(access: Access, part: R::Part): Set[ShareOffer] =
  if (access == Owner and part == R::Design) Set(ChooseWho, InviteToView, InviteToEdit, RemoveViewer, RemoveEditor)
  else if (access == Owner) Set(ChooseWho, InviteToView, RemoveViewer)
  else if (access == Editor) Set(InviteToView, RemoveViewer)
  else Set()

pure def lawOnlyTheOwnerChoosesOrMakesEditors(access: Access, part: R::Part): bool =
  (shareOffers(access, part).contains(ChooseWho) or shareOffers(access, part).contains(InviteToEdit) or shareOffers(access, part).contains(RemoveEditor))
    implies access == Owner

pure def lawNobodyIsInvitedToEditTheAppPreview(access: Access): bool = not(shareOffers(access, R::AppPreview).contains(InviteToEdit))

pure def lawSomeoneWhoViewsSharesNothing(part: R::Part): bool = shareOffers(Viewer, part).size() == 0

pure def lawAnInviteOfferedIsOneSharingTakes(sharing: R::Sharing, access: Access, part: R::Part, grantee: str, link: str): bool =
  (shareOffers(access, part).contains(InviteToView) and R::grantable(R::shareOf(sharing, part), part, grantee, R::CanView, link) and
    not(R::shareOf(sharing, part).editors.contains(grantee)))
    implies (R::canInvite(sharing, part, grantee, R::CanView, link, sharerOf(access)) or R::canInviteViewer(sharing, part, grantee, link, sharerOf(access)))

pure val opened: R::Share = { ...R::unshared, audience: R::Anyone, link: "l1", viewers: Set("per_bo"), editors: Set("per_ana") }
pure val sharingValues = Set(R::initial, { ...R::initial, design: opened }, { ...R::initial, design: { ...opened, takenDown: "it copies a shop" } })
pure val granteeValues = Set("", "per_ana", "per_bo", "org_crew")
pure val linkValues = Set("", "l1")
```

### A part shows its link to copy only while anyone with the link may open it, and the app preview's link is its address once the app has one

The app preview has an address once the app has a name: the name claimed by Create app, or one claimed for the project before it.

```quint
import builds as Bu from "../builds"

pure def linkShown(share: R::Share): bool = R::opensByLink(share, share.link)

pure def appOf(bs: Bu::Builds): str = bs.app

pure def previewLinkShown(share: R::Share, app: str): bool = linkShown(share) and app != ""

pure def lawALinkIsShownOnlyWhileAnyoneMayOpen(share: R::Share): bool =
  linkShown(share) implies (share.audience == R::Anyone and share.takenDown == "")

pure def lawThePreviewLinkIsTheAppsAddress(share: R::Share, app: str): bool = previewLinkShown(share, app) implies app != ""

pure val shareValues = Set(R::unshared, opened, { ...opened, audience: R::Invited }, { ...opened, takenDown: "it copies a shop" })
pure val appValues = Set("", "yoga")
```

### Shared with me lists the live projects others shared with the person, and someone invited to edit acts as a viewer until they have a paid plan

Each card names the project's owner and whether the person can view or
edit, above when it last changed; while someone invited to edit has no paid
plan, the card has no menu, the project opens to view and comment, and one
line says what a plan adds. Only someone the app preview is open to sees
where the app is on the card and a way to open the preview on App, and
only someone who can edit sees a way to manage the domain there.

```quint
pure def sharedAccess(can: R::Can, plan: Pr::Plan): Access = if (can == R::CanEdit and Pr::isPaid(plan)) Editor else Viewer

pure def planLine(can: R::Can, plan: Pr::Plan): bool = can == R::CanEdit and not(Pr::isPaid(plan))

pure def lawAnEditorWithoutAPlanViewsAndIsToldWhatAPlanAdds(can: R::Can, plan: Pr::Plan): bool =
  planLine(can, plan) implies (sharedAccess(can, plan) == Viewer and actionsOn(sharedAccess(can, plan), P::Active).size() == 0)

pure def lawACardEditsOnlyWhereSharingLetsItEdit(sharing: R::Sharing, who: Set[str], plan: Pr::Plan): bool =
  R::invitedAs(sharing.design, who) == R::Edits implies
    ((sharedAccess(R::CanEdit, plan) == Editor) == (R::accessTo(sharing, R::Design, who, plan) == R::Edits))

pure val canValues = Set(R::CanView, R::CanEdit)
pure val whoValues = Set(Set("per_ana"), Set("per_bo"), Set("per_cy"))
```

### The owner and anyone who can edit download a copy of the design and its stories; someone who can view does not

```quint
pure def downloads(access: Access): bool = access == Owner or access == Editor

pure def lawSomeoneWhoViewsDownloadsNothing(access: Access): bool = downloads(access) implies actionsOn(access, P::Active).contains(Duplicate)
```

### A visitor of a link gives a name before their first comment, and the page keeps it

The name belongs to that link. Reopening it in the same browser restores
the name. A different link starts anonymous, including in Here now, until
the visitor gives a name there. A name saved without a link is never used.

```quint
pure val nameValues = Set("", "Sam")

pure def canGiveName(w: Web, name: str): bool = name != "" and name != w.visitor
pure def giveName(w: Web, name: str): Web = { ...w, visitor: name }

pure def stepOnlyGivingANameNamesTheVisitor(before: Web, via: str, after: Web): bool =
  after.visitor != before.visitor implies via == "giveName"

pure def sometimesAVisitorNamed(w: Web): bool = w.visitor != ""
```

### A visitor sees only their own comments, each waiting on the owner until the change it asked for lands, then done

The browser keeps a private key per link across reloads. The server uses it
to look up the ids of that visitor's comments before returning the design.
People who give the same name have independent comment histories and appear
separately while present. A comment someone who can edit removed says it was
set aside.

```quint
type Seen = WaitsOnTheOwner | Landed | SetAside

pure def seenAs(comment: D::Comment): Seen =
  if (comment.state == D::Done) Landed else if (comment.state == D::Dismissed) SetAside else WaitsOnTheOwner

pure val ownedValues = Set(List(), List(1, 3), List(4), List(3, 4))

pure def lawAVisitorSeesOnlyTheirOwnComments(comments: List[D::Comment], owned: List[int]): bool =
  val visible = D::visitorComments(comments, owned)
  visible.every(c => c.visitor and owned.includes(c.id)) and
    comments.every(c => (c.visitor and owned.includes(c.id)) implies visible.includes(c))

pure def lawDoneOnlyOnceItLanded(comment: D::Comment): bool = (seenAs(comment) == Landed) == (comment.state == D::Done)

pure val commentValues = Set(
  { id: 1, element: 3, text: "Bigger", author: "Sam", visitor: true, state: D::Open, turn: 0 },
  { id: 2, element: 3, text: "Blue", author: "Sam", visitor: true, state: D::Done, turn: 1 },
  { id: 3, element: 3, text: "Red", author: "per_ana", visitor: false, state: D::Dismissed, turn: 0 }
)
```

### The owner can connect source and inspect external CI from Export

Export retains its design, checked app version and source ZIP actions. Its
Source and CI section shows only while Advanced mode is on, and starts with
an explicit connection read. It offers the
GitHub App OAuth connection for a repository the owner administers, a branch,
and an optional existing Actions workflow filename. It shows the bound
repository and synchronized SHA, sync, sync-and-return-to-internal, and revoke.
A conflict explains that both copies are preserved and asks for reconciliation.
An Actions dispatch and refresh use only the external source endpoint. Empty,
pending, failed and cancelled runs are never shown as success. Each run links
to GitHub and shows its SHA and verified artifact metadata. The interface says
that Slop charges no credits for this path and that external CI does not grant
publication or native release approval.

```quint
pure def manageSource(access: Access, phase: P::Phase): bool =
  downloads(access) and access == Owner and phase == P::Active
pure def sourceShown(access: Access, phase: P::Phase, gate: Gate): bool =
  manageSource(access, phase) and buildDetailOn(gate, AppPage)
pure def sourceRunLabel(bindingSha: str, runSha: str, runStatus: str, conclusion: str): str =
  val matches = bindingSha != "" and bindingSha == runSha
  if (P::sourcePassed(matches, runStatus == "completed", conclusion == "success")) "success"
  else if (not(matches)) "Unverified"
  else if (runStatus == "completed" and conclusion != "") conclusion
  else if (runStatus == "" or runStatus == "completed" or runStatus == "success") "Unknown"
  else runStatus
pure def lawSourceRequiresAnActiveOwner(access: Access, phase: P::Phase): bool =
  manageSource(access, phase) implies (access == Owner and phase == P::Active)
pure def lawSourceShowsOnlyWithAdvancedOn(access: Access, phase: P::Phase, gate: Gate): bool =
  sourceShown(access, phase, gate) implies (gate == On and manageSource(access, phase))
pure def lawSourceSuccessNeedsACompletedRun(bindingSha: str, runSha: str, runStatus: str, conclusion: str): bool =
  sourceRunLabel(bindingSha, runSha, runStatus, conclusion) == "success" implies
    (bindingSha != "" and bindingSha == runSha and runStatus == "completed" and conclusion == "success" and P::externalActionsCredits == 0)
```

## Story: Create the app, follow its build and publish it

> As a person who designed an app, I want one button that says what my app
> needs next, a build I can follow in plain words from any device, and the
> preview and the published app side by side with Publish and Go back, so
> that I make a real app and put it out without knowing how it is built.

Inside a project, once it has a design, the top bar holds one primary button
on every tab but App, which holds its own actions. Before the first build
the App tab says what Create app does, about how long it takes and what it
uses. Create app asks for the app's name, labelled Address with ".slop.tech"
after it; a name that cannot be had is refused with the reason and a free
name to use instead, and the build starts from the design and stories as
they are. A build shows its four stages and, under the current one, a line
for each story it works on, waiting, working, being tidied up ("Nothing for
you to do") or done, with a rough time left. Stop ends further work.
The app settles usage already incurred and releases the unused estimate.
Once the work is merged and checked it says "Almost done" and offers
no Stop. Only someone who may build sees Stop, Try again or Close.
Leaving and coming back, on any device, shows it where it is. The email
about a ready or failed build opens that project's App tab, asking the
person to sign in first if needed. A finished build shows a banner in
the project until it is dismissed, and the project's
card says so at once, on a Projects page already open too; a failed one says "Something went wrong. Try again" and used
nothing. Update app lists what changed since the app was built, and its
build names only the stories that changed. The preview shows its address
with Open and Share; someone invited to it who is signed out signs in and is
then taken on to it. The published app shows its address, Publish while the
preview is newer, "Go back to the previous version", which changes the app
and not what its users saved, and Stop publishing, whose Undo publishes it
again. While a change to the published version is pending, the controls
cannot submit a second change. Success waits for confirmation of the version
and address, or that publishing has stopped. A failure explains how to retry.
Once stopped, it offers to publish that version again and, while the
preview is newer, to publish the preview instead. A preview or published app staff took down says so, with the reason
they gave, and offers nothing that opens it: a preview taken down answers
nobody, its owner included. Under the preview and the published app the App
tab says "Anything saved in the preview stays in the preview, and your
published app keeps its own. What you put up on the preview's Site can be
copied to it from See what your app keeps." Beside each address that
answers, someone who may build sees "See what your app keeps", which opens
slop.tech's own page of what that address keeps
([Hosting](../hosting/index.md#makers-see-download-and-tidy-everything-an-address-keeps-on-sloptechs-own-page)). The app's name can be changed, after a warning that its old
addresses stop working and "People signed in to your app sign in again."
Deleting a project says "What your app's users saved is deleted with it after
30 days". The build's own rules are in [Builds](../builds/),
what is published in [Hosting](../hosting/) and names in
[Names](../hosting/names.md). Published versions lets an editor "Go back to
version N" for an older retained version, or "Publish version N again" for
a newer one after going back, and does not list the version the Previous
row already offers. It says "Going back changes the published app. Your
design, preview and what your app's users saved stay as they are."

An owner can open Publish to stores on App, choose iOS, Android, macOS,
Windows or Linux, and enter the application ID from their publisher account.
The signing host packages the checked preview. A failed or cancelled build
offers Retry. The owner can open a device preview and stop it, or download
a verified desktop installer. A separate confirmation shows the destination,
app ID, build number, source revision and package checksum before submitting.
Build history keeps each platform’s attempts and submission receipts,
including earlier builds after the web preview changes. An unconfirmed
submission asks the owner to check their publisher account. Publication
is shown only when the store reports it.

### The project's one button is Building while a build runs, then Create app before the app was first built, Update app while the design differs from what was built, Publish while hosting would publish the preview, Open app while the published app answers, and otherwise none

Update app and Publish carry a dot. The first that holds, in that order,
decides. A published app that billing paused or staff took down answers
nobody, so the top bar offers no button for it. A preview staff took down is
never published, from the top bar or the App tab: hosting refuses it, so
neither Publish nor publishing again offers it while its version is the one
that would go online.

```quint
import hosting as H from "../hosting"

type Primary = CreateTheApp | BuildingIt | UpdateTheApp | PublishIt | OpenTheApp | NoAction

pure def bringsBackATakedown(a: H::App): bool = H::isDown(a, H::ThePreview) and a.published == a.preview

pure def primaryOf(bs: Bu::Builds, outOfDate: bool, a: H::App): Primary =
  if (Bu::running(bs.current)) BuildingIt
  else if (bs.built < 0) CreateTheApp
  else if (outOfDate) UpdateTheApp
  else if (H::canPublish(a, H::Owner)) PublishIt
  else if (H::publishedAnswers(a)) OpenTheApp
  else NoAction

pure def dotOn(primary: Primary): bool = primary == UpdateTheApp or primary == PublishIt

pure def lawARunningBuildIsShown(bs: Bu::Builds, outOfDate: bool, a: H::App): bool =
  Bu::running(bs.current) iff primaryOf(bs, outOfDate, a) == BuildingIt

pure def lawCreateOnlyBeforeTheFirstBuild(bs: Bu::Builds, outOfDate: bool, a: H::App): bool =
  primaryOf(bs, outOfDate, a) == CreateTheApp implies (bs.built < 0 and not(Bu::running(bs.current)))

pure def lawUpdateOnlyWhileOutOfDate(bs: Bu::Builds, outOfDate: bool, a: H::App): bool =
  primaryOf(bs, outOfDate, a) == UpdateTheApp implies (outOfDate and bs.built >= 0)

pure def lawPublishOnlyWhatHostingTakes(bs: Bu::Builds, outOfDate: bool, a: H::App): bool =
  primaryOf(bs, outOfDate, a) == PublishIt implies H::canPublish(a, H::Owner)

pure def lawADotOnlyWhenSomethingIsBehind(bs: Bu::Builds, outOfDate: bool, a: H::App): bool =
  dotOn(primaryOf(bs, outOfDate, a)) implies (outOfDate or H::canPublish(a, H::Owner))

pure def lawOpenAppOnlyWhileItAnswers(bs: Bu::Builds, outOfDate: bool, a: H::App): bool =
  primaryOf(bs, outOfDate, a) == OpenTheApp implies H::publishedAnswers(a)

pure def lawATakenDownPreviewIsNeverPublished(bs: Bu::Builds, outOfDate: bool, a: H::App): bool =
  H::isDown(a, H::ThePreview) implies (primaryOf(bs, outOfDate, a) != PublishIt and not(H::canPublish(a, H::Owner)) and not(H::canRepublish(a, H::Owner) and a.published == a.preview))

pure val unbuilt = { current: { ...planned, stage: Bu::NotStarted, number: 0, count: 0, held: false }, built: -1, marks: planned.marks, whole: "", rules: Bu::noRules, carried: Bu::noRules, app: "", next: 1, notice: false }
pure val bsValues = Set(
  unbuilt,
  { ...unbuilt, app: "yoga" },
  { ...unbuilt, app: "yoga", built: 3, whole: "w1", next: 2, notice: true, current: { ...planned, stage: Bu::PreviewReady, merged: true } },
  { ...unbuilt, app: "yoga", next: 2, current: planned },
  { ...unbuilt, app: "yoga", next: 2, notice: true, current: { ...planned, stage: Bu::Failed, why: Bu::Broken } }
)
pure val outOfDateValues = Set(false, true)
pure val aValues = Set(
  H::initial,
  { ...H::initial, preview: 1, live: 1 },
  { ...H::initial, preview: 2, live: 2, published: 1, online: true },
  { ...H::initial, preview: 1, live: 1, published: 1, online: true },
  { ...H::initial, preview: 1, live: 1, published: 1, online: true, publishedDown: "it copies a shop" },
  { ...H::initial, preview: 1, live: 1, published: 1, online: true, paused: true },
  { ...H::initial, preview: 1, live: 1, previewDown: "it copies a shop" },
  { ...H::initial, preview: 2, live: 2, published: 1, online: true, previewDown: "it copies a shop" },
  { ...H::initial, preview: 1, live: 1, published: 1, online: false, previewDown: "it copies a shop" },
  { ...H::initial, preview: 1, live: 1, published: 1, online: true, plan: Pr::P100, planHeard: true },
  { ...H::initial, preview: 1, live: 1, published: 1, online: true, plan: Pr::P200, planHeard: true },
  { ...H::initial, preview: 2, live: 2, published: 1, online: true, puzzleOnly: List(2) },
  { ...H::initial, preview: 2, live: 2, published: 2, online: true, puzzleOnly: List(2) },
  { ...H::initial, preview: 2, live: 1, published: 1, online: true, puzzleOnly: List(2) }
)
```

### On a plan that builds no app, Create app and Update app are See plans, and a build's button is filled only while billing would hold what it uses

Builds choose their own model sizes, so what a build uses does not depend on
the size chosen in the composer.

```quint
pure def buildsOn(primary: Primary): bool = primary == CreateTheApp or primary == UpdateTheApp

pure def workFor(primary: Primary): Pr::Work = if (primary == CreateTheApp) Pr::CreateApp else Pr::UpdateApp

pure def seePlansFor(account: B::Account, primary: Primary): bool = buildsOn(primary) and not(Pr::buildsApps(account.plan))

pure def heldFor(account: B::Account, primary: Primary): bool = buildsOn(primary) and B::grants(account, workFor(primary), Sz::Normal)

pure def lawFreeSeesPlans(account: B::Account, primary: Primary): bool =
  (account.plan == Pr::Free and buildsOn(primary)) implies seePlansFor(account, primary)

pure def lawAFilledBuildButtonIsOneBillingHolds(account: B::Account, primary: Primary): bool =
  heldFor(account, primary) implies (not(seePlansFor(account, primary)) and B::grants(account, workFor(primary), Sz::Normal))

pure val primaryValues = Set(CreateTheApp, UpdateTheApp, PublishIt)
```

### A build shows four stages, Planning, Building, Checking and Preview ready: those before the current one done, the current one working or, for a build that failed, was stopped or was refused, where it stopped, and those after waiting

```quint
type StageSeen = StageWaiting | StageWorking | StageDone | StoppedHere

pure def stageAt(b: Bu::Build): int =
  if (b.stage == Bu::NotStarted) -1
  else if (b.stage == Bu::Planning) 0
  else if (b.stage == Bu::Building) 1
  else if (b.stage == Bu::Checking) 2
  else if (b.stage == Bu::PreviewReady) 3
  else if (b.count == 0) 0
  else if (b.merged) 2
  else 1

pure def stageSeen(b: Bu::Build, stage: int): StageSeen =
  if (b.stage == Bu::PreviewReady or stage < stageAt(b)) StageDone
  else if (stage > stageAt(b)) StageWaiting
  else if (Bu::running(b)) StageWorking
  else StoppedHere

pure def lawAReadyBuildIsDoneAtEveryStage(b: Bu::Build, stage: int): bool =
  (b.stage == Bu::PreviewReady and stage <= 3) implies stageSeen(b, stage) == StageDone

pure def lawOnlyARunningBuildIsWorking(b: Bu::Build, stage: int): bool =
  stageSeen(b, stage) == StageWorking implies Bu::running(b)

pure def lawAnEndedBuildStopsAtOneStage(b: Bu::Build, stage: int): bool =
  stageSeen(b, stage) == StoppedHere implies (stage == stageAt(b) and not(Bu::running(b)) and b.stage != Bu::PreviewReady)

pure val booking = { story: 2, text: "Two bookings never overlap", quint: "pure def alwaysNoOverlap(s: State): bool = true", proves: true, state: Bu::NotChecked }
pure val planned = {
  number: 1, kind: Bu::Create, who: "person_1", revision: 3, whole: "w1", began: 0, stage: Bu::Building, held: true,
  marks: List({ story: 2, title: "Book a table", mark: "m1" }, { story: 4, title: "Cancel a booking", mark: "m1" }), asked: List(2, 4),
  call: "call_1", recorded: true,
  steps: Map(0 -> { story: 2, title: "Book a table", state: Bu::Done, activity: Bu::Idle }, 1 -> { story: 4, title: "Cancel a booking", state: Bu::Repairing, activity: Bu::Writing }),
  count: 2, rules: List(booking), merged: false, previewed: false, waited: 0, repaired: true, why: Bu::NoReason
}
pure val bValues = Set(
  { ...planned, stage: Bu::NotStarted, number: 0, count: 0, held: false },
  { ...planned, stage: Bu::Planning, count: 0, rules: List() },
  planned,
  { ...planned, stage: Bu::Checking, merged: true, rules: List({ ...booking, state: Bu::Proved }) },
  { ...planned, stage: Bu::PreviewReady, merged: true },
  { ...planned, stage: Bu::Failed, why: Bu::Broken },
  { ...planned, stage: Bu::Refused, why: Bu::NotOnPlan, count: 0, rules: List() }
)
pure val stageValues = Set(0, 1, 2, 3)
pure val storyIdValues = Set(0, 2, 4)
```

### Under the current stage the build lists what its helpers are doing, each line named after a story or after none, and waiting, working, being tidied up or done

While planning, each story the build was asked to build is a line, done once
its rules are written. While building, each step is a line. While checking,
each story is a line, done once every rule of it is checked and being tidied
up while one fails, followed by any step still being fixed. Each line says
what is being done to its story, in plain words: planning it, building it,
checking it, or tidying it up while it is being fixed. A line names only a
story the build was made from, as the design titled it, or none, so nothing
a model wrote is shown.

```quint
pure val taskNumbers: List[int] = List(0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31)

type Doing = PlanningIt | BuildingStory | CheckingIt | TidyingUp

type Line = { story: int, title: str, state: Bu::StepState, doing: Doing }

pure def doingAs(progress: Bu::StepState, doing: Doing): Doing = if (progress == Bu::Repairing) TidyingUp else doing

pure def buildSteps(b: Bu::Build): List[Line] =
  taskNumbers.select(i => i < b.count).listMap(i =>
    { story: Bu::taskOf(b, i).story, title: Bu::taskOf(b, i).title, state: Bu::taskOf(b, i).state, doing: doingAs(Bu::taskOf(b, i).state, BuildingStory) })

pure def rulesFor(b: Bu::Build, storyId: int): List[Bu::Rule] = b.rules.select(r => r.story == storyId)

pure def ruled(b: Bu::Build, storyId: int): bool = rulesFor(b, storyId).length() > 0

pure def allChecked(b: Bu::Build, storyId: int): bool = ruled(b, storyId) and rulesFor(b, storyId).every(r => r.state != Bu::NotChecked)

pure def planningLine(b: Bu::Build, storyId: int): Line =
  { story: storyId, title: Bu::markOf(b.marks, storyId).title, state: if (ruled(b, storyId)) Bu::Done else Bu::Working, doing: PlanningIt }

pure def checkedState(b: Bu::Build, storyId: int): Bu::StepState =
  if (rulesFor(b, storyId).some(r => r.state == Bu::Failing)) Bu::Repairing else if (allChecked(b, storyId)) Bu::Done else Bu::Working

pure def checkingLine(b: Bu::Build, storyId: int): Line =
  { story: storyId, title: Bu::markOf(b.marks, storyId).title, state: checkedState(b, storyId), doing: doingAs(checkedState(b, storyId), CheckingIt) }

pure def linesOf(b: Bu::Build): List[Line] =
  val at = stageAt(b)
  if (at == 0) b.asked.listMap(s => planningLine(b, s))
  else if (at == 1) buildSteps(b)
  else if (at == 2) b.asked.listMap(s => checkingLine(b, s)).concat(buildSteps(b).select(p => p.state != Bu::Done))
  else List()

pure def lawAPlanningLineIsTitledAsItsStory(b: Bu::Build, storyId: int): bool =
  planningLine(b, storyId).title == Bu::markOf(b.marks, storyId).title and checkingLine(b, storyId).title == Bu::markOf(b.marks, storyId).title

pure def lawALineIsTidiedUpExactlyWhileItIsFixed(b: Bu::Build): bool =
  linesOf(b).every(l => (l.doing == TidyingUp) iff (l.state == Bu::Repairing))

pure def lawALineSaysTheStageItIsIn(b: Bu::Build): bool =
  linesOf(b).every(l => (l.doing == TidyingUp) or (((l.doing == PlanningIt) iff (stageAt(b) == 0)) and ((l.doing == CheckingIt) implies (stageAt(b) == 2))))
```

### The time left is worked out from the work still to do, the same way before a build starts and while it runs

Each story a build is asked for is four parts of work: writing its rules,
building it, which counts twice, and checking it; a step still to do counts
twice. Two parts take about a minute, and it is never less than one. Before
Create app the estimate counts every story of the design.

```quint
pure val partsPerStory = 4

pure def minutesFor(parts: int): int = if (parts <= 2) 1 else (parts + 1) / 2

pure def estimate(stories: int): int = minutesFor(partsPerStory * stories)

pure def partsLeftOf(b: Bu::Build, storyId: int): int =
  (if (ruled(b, storyId)) 0 else 1) + (if (buildSteps(b).some(p => p.story == storyId)) 0 else 2) + (if (allChecked(b, storyId)) 0 else 1)

pure def minutesLeft(b: Bu::Build): int =
  minutesFor(b.asked.foldl(0, (n, s) => n + partsLeftOf(b, s)) + 2 * buildSteps(b).select(p => p.state != Bu::Done).length())

pure def lawNeverLessThanAMinute(parts: int): bool = minutesFor(parts) >= 1

pure val partsValues = Set(-1, 0, 3, 12)
```

### A finished build is told in the project until the person dismisses it, and the project's card says whether its app is building or its preview is ready

```quint
type Told = NothingTold | PreviewIsReady | BuildFailed

pure def toldOf(bs: Bu::Builds): Told =
  if (not(bs.notice)) NothingTold
  else if (bs.current.stage == Bu::PreviewReady) PreviewIsReady
  else if (bs.current.stage == Bu::Failed) BuildFailed
  else NothingTold

pure def lawOnlyAFinishIsTold(bs: Bu::Builds): bool =
  toldOf(bs) != NothingTold implies (bs.notice and not(Bu::running(bs.current)))
```

Otherwise the card says what the app needs next, as the project's button
does, or whether its published app is up or paused. A preview or published
app staff took down shows that as its one status.

```quint
type CardSaid = SaysNothing | SaysBuilding | SaysFailed | SaysPreviewReady | SaysDesignChanged | SaysPublished | SaysPaused | SaysTakenDown

pure def cardSaid(bs: Bu::Builds, outOfDate: bool, a: H::App): CardSaid =
  if (H::isDown(a, H::ThePublished) or H::isDown(a, H::ThePreview)) SaysTakenDown
  else if (primaryOf(bs, outOfDate, a) == BuildingIt) SaysBuilding
  else if (toldOf(bs) == BuildFailed) SaysFailed
  else if (primaryOf(bs, outOfDate, a) == PublishIt) SaysPreviewReady
  else if (primaryOf(bs, outOfDate, a) == UpdateTheApp) SaysDesignChanged
  else if (H::publishedAnswers(a)) SaysPublished
  else if (a.online and a.paused) SaysPaused
  else SaysNothing

pure def lawATakedownIsTheCardsOneStatus(bs: Bu::Builds, outOfDate: bool, a: H::App): bool =
  (H::isDown(a, H::ThePublished) or H::isDown(a, H::ThePreview)) iff cardSaid(bs, outOfDate, a) == SaysTakenDown

pure def lawPublishedOnlyWhileItAnswers(bs: Bu::Builds, outOfDate: bool, a: H::App): bool =
  cardSaid(bs, outOfDate, a) == SaysPublished implies H::publishedAnswers(a)
```

### Update app lists the versions of the design made since the one the app was built from, leaving out those undone

A version is listed when it is the one the design shows now or one it was
made from, newer than the version the app was built from. A version that was
undone, and so is no longer on the way to what the design shows, is not
listed, even when it is newer: each version listed but the one shown is the
one another listed version was made from.

```quint
type Made = { version: int, parent: int }

pure def parentIn(made: List[Made], version: int): int = made.foldl(-1, (found, m) => if (m.version == version) m.parent else found)

type Walk = { at: int, line: List[int] }

pure def walkFrom(cursor: int): Walk = { at: cursor, line: List() }

pure def walkOn(made: List[Made], walk: Walk): Walk = if (walk.at < 0) walk else { at: parentIn(made, walk.at), line: walk.line.append(walk.at) }

pure def lineOf(made: List[Made], cursor: int): List[int] = made.foldl(walkFrom(cursor), (walk, m) => walkOn(made, walk)).line

pure def changesSince(made: List[Made], cursor: int, built: int): List[int] = lineOf(made, cursor).select(v => v > built)

pure def lawAChangeListedIsLater(made: List[Made], cursor: int, built: int): bool = changesSince(made, cursor, built).every(v => v > built)

pure def lawAnUndoneChangeIsNotListed(made: List[Made], cursor: int, built: int): bool =
  made.every(m => m.parent < m.version) implies
    changesSince(made, cursor, built).every(v => v == cursor or changesSince(made, cursor, built).some(w => w != v and parentIn(made, w) == v))

pure val madeValues = Set(
  List(),
  List({ version: 3, parent: 2 }, { version: 2, parent: 1 }, { version: 1, parent: 0 }),
  List({ version: 4, parent: 2 }, { version: 3, parent: 2 }, { version: 2, parent: 1 }, { version: 1, parent: 0 })
)
pure val cursorValues = Set(-1, 2, 4)
pure val builtValues = Set(-1, 1, 3)
```

### Create app and a change of name take a name Names finds free, and a name refused comes with its reason and a free name to use instead

```quint
pure def nameToUse(free: bool, asked: str, suggestion: str): str = if (free) asked else suggestion

pure def lawAFreeNameIsTheOneAsked(free: bool, asked: str, suggestion: str): bool =
  free implies nameToUse(free, asked, suggestion) == asked

pure val askedValues = Set("yoga", "paypa1")
pure val suggestionValues = Set("yoga-app")
pure val freeValues = Set(true, false)
```

### A takedown explains why the affected address cannot open, and a published takedown also prevents Go back

The preview's Open and Share, and the finished build's Open preview, are
offered only while the preview answers, and only to someone who may open it:
the owner, an editor of the design, someone invited to the preview, or
anyone while it is open to anyone with the link. Anyone else sees its
address and that they can ask the owner to invite them. The published app's
Open is offered only while it answers.

```quint
pure def downSaid(a: H::App, part: H::Part): str = if (part == H::ThePreview) a.previewDown else a.publishedDown

pure def previewOffered(a: H::App, invited: bool): bool = H::mayOpenPreview(a, invited)

pure def publishedOffered(a: H::App): bool = H::publishedAnswers(a)

pure def lawATakenDownPartIsNotOffered(a: H::App, part: H::Part, invited: bool): bool =
  H::isDown(a, part) implies (downSaid(a, part) != "" and not(if (part == H::ThePreview) previewOffered(a, invited) else publishedOffered(a)))

pure def lawAPreviewForThePeopleInvitedIsOfferedOnlyToThem(a: H::App): bool =
  a.audience == H::Invited implies not(previewOffered(a, false))

pure def lawNoGoingBackFromATakedown(a: H::App): bool = H::isDown(a, H::ThePublished) implies not(H::canGoBack(a, H::Owner))
```

### An address that is full says so on App, with the room its owner's plan gives and what to do: remove what it no longer needs or, below the largest plan, move to a larger one

An address is full once what it keeps leaves no room for one more record
of the largest size
([Hosting](../hosting/index.md#a-record-holds-at-most-64-kib-an-address-keeps-what-its-owners-plan-gives-and-is-full-once-one-more-such-record-would-not-fit-and-an-inbox-takes-at-most-30-records-a-minute-and-200-a-day-from-one-place-300-a-minute-in-all-and-a-quarter-of-the-addresss-room)).
Beside a full address, someone who may build reads that it is full and
what its users save next may be refused, how much the owner's plan keeps
at each address, and what to do: remove what it no longer needs in See
what your app keeps, or, below the largest storage cap, move to a plan
with more room, which the owner is offered with See plans and anyone else is told to
ask the owner for. A larger plan lifts it as soon as the app hears the
plan, without anything removed. Until the app has heard its owner's plan,
as when it is new, just restored or older than plans, App says nothing of
its room, for it would name a plan the owner may not have. What an address
keeps is read from the record of its room when App opens and again whenever
the app changes, so App can be behind what was saved since.

```quint
pure def fullAt(kept: int, a: H::App): bool = a.planHeard and H::roomFull(kept, a.plan)

pure def largerPlanOffered(a: H::App): bool = Pr::largerRoomAvailable(a.plan)

pure val keptValues = Set(0, 104792064, 104792065, 1073676288, 1073676289, 5368643584, 5368643585, 10737352704, 10737352705)

pure def lawFullOnlyPastWhatThePlanKeeps(kept: int, a: H::App): bool =
  fullAt(kept, a) implies kept + H::recordBytes > Pr::addressBytesOf(a.plan)

pure def lawTheLargestPlanOffersNoLarger(a: H::App): bool =
  Pr::addressBytesOf(a.plan) >= Pr::addressBytesOf(Pr::P200) implies not(largerPlanOffered(a))

pure def lawEveryOtherPlanOffersALargerOne(a: H::App): bool =
  Pr::addressBytesOf(a.plan) < Pr::addressBytesOf(Pr::P200) implies largerPlanOffered(a)

pure def lawAnUnheardPlanIsNeverSaidFull(kept: int, a: H::App): bool =
  not(a.planHeard) implies not(fullAt(kept, a))
```

### An address whose version may ask for sign-in mail without a puzzle tells its makers on App how to turn on the newest sign-in protection

Beside an address that answers and whose version Hosting has not noted as
asking for sign-in mail only with a puzzle
([Hosting](../hosting/index.md#an-address-whose-version-asks-for-sign-in-mail-only-with-a-worked-puzzle-takes-no-ask-without-one-and-hosting-notes-such-a-version-from-its-pages-as-it-puts-it-up)),
someone who may build reads one line saying how to turn on the newest
sign-in protection: Publish, beside the published app while publishing
would put up a version that asks only with a puzzle, and otherwise Update
app while the project's button is Update app, adding that Update app comes
with the paid plans for someone whose plan builds no app. An address whose
version asks only with a puzzle says nothing of it, and nor does one where
neither would be offered, so a maker is never told to press a button that
is not there.

```quint
type Protection = Protected | PublishToProtect | UpdateToProtect | NothingToPress

pure def protectionAt(a: H::App, part: H::Part, primary: Primary): Protection =
  if (H::puzzleOnlyAt(a, part)) Protected
  else if (part == H::ThePublished and H::canPublish(a, H::Owner) and a.puzzleOnly.includes(a.preview)) PublishToProtect
  else if (primary == UpdateTheApp) UpdateToProtect
  else NothingToPress

pure def updateIsPaidFor(account: B::Account): bool = seePlansFor(account, UpdateTheApp)

pure def lawSaidOnlyWhereAnAskMayCarryNoPuzzle(a: H::App, part: H::Part, primary: Primary): bool =
  (protectionAt(a, part, primary) == Protected) iff H::puzzleOnlyAt(a, part)

pure def lawPublishIsSaidOnlyWhenPublishingTurnsItOn(a: H::App, part: H::Part, primary: Primary): bool =
  protectionAt(a, part, primary) == PublishToProtect implies
    (part == H::ThePublished and H::canPublish(a, H::Owner) and H::puzzleOnlyAt(H::publish(a, H::Owner), H::ThePublished))

pure def lawUpdateIsSaidOnlyWhileUpdateAppIsOffered(a: H::App, part: H::Part, primary: Primary): bool =
  protectionAt(a, part, primary) == UpdateToProtect implies primary == UpdateTheApp

pure def lawUpdateIsPaidOnlyOnAPlanThatBuildsNoApp(account: B::Account): bool =
  updateIsPaidFor(account) iff not(Pr::buildsApps(account.plan))
```

## Story: Give the app a domain

> As a person with a published app, I want to connect a domain I already own
> or buy one here and see where it stands in plain words, so that my app
> answers at an address that is mine without my learning how domains work.

App's details have a Domain row that names the app's domain and where it
stands, with Add a domain while it has none and Manage once it has one;
both open Domain, at `/p/<project>/app/domain`. The person's other domains
come first. A domain comes with the paid plans, so on Free Domain offers
See plans; and a domain goes on an app, so before the app is first created
Domain says to create the app first and offers Go to App. While the app
holds no domain, an owner on a paid plan is offered two ways: "I already
own one", which asks for the domain, says under the field what is wrong
with one it cannot take, and then shows the one record to add where the
domain is managed, named as domain companies name its fields ("Name, or
Host", "Value, or Points to"), with where to add it at the common domain
companies, a way to copy the steps to send someone, how to send the
name without `www.` to the app, and that slop.tech keeps looking for the
record and switches the domain on as soon as it sees it;
and a search, which shows each available name with its first-year price and
the registrar's current renewal estimate, or says no renewal price was
quoted. The person pays on Stripe's page. Until registration succeeds,
Domain distinguishes checking the price, waiting for payment and registering
the name. A buyer returning after closing Stripe or reloading can continue
the same open checkout at the original price. Only the owner who placed
that order can continue it, while the project is active. An expired order
cannot be resumed. Restoring a project does not reopen an expired order.
The domain sets itself up with
nothing to add. A domain reads Setting up, Active, Needs attention, which
says what to do, or Disconnecting. A connected domain reads "Paused while
the app is taken down" during a published takedown, unless it is already
disconnecting. Disconnecting stays visible until removal. While the domain is Active,
every place that names where the app answers, published or not yet, names
the domain: the published app's address and its Open, what Publishing
opens it to, and Open app; its slop.tech address then sends visitors there.
Domain says where the app answers only while that is true: for an Active
domain, that the app answers there, or will once it is published, and that
its slop.tech address sends visitors there; for a domain the person
connected that is Setting up, to add the one record; for one bought here,
that it sets itself up; and otherwise nothing of where the app answers. A
name that was not bought says why. Disconnect asks first, and says the app stays at its slop.tech
address and a bought domain stays the person's. A domain the person bought
is theirs: on the app, and taken off it under Domain on any of their apps,
it shows its renewal switch, explains that the registrar sets the price at
renewal, and says when the reminders come. Only the buyer with access to
the renewal switch can request a fresh one-year estimate for that domain.
It comes from the registrar's renewal quote for the owned name, never from
the registration price. A missing quote says so and can be retried. Looking
up a price never changes renewal or charges the card. It offers
Renew again after a renewal failed, and "Move it to another company", which
explains the registrar’s transfer lock, offers to request a code and lets
the owner hide it again. Taken off an app it is offered again with Use on
this app while the app holds no domain. Someone who can edit or
view sees where the domain stands and nothing to change. What a domain is,
and what each step does, is in [Domains](../hosting/domains.md).

### Domain says where the app's domain stands in one of four words, and while staff took the published app down, that it is paused

```quint
import domains as Dm from "../hosting/domains"

type DomainSaid = NoDomainYet | SaysSettingUp | SaysActive | SaysNeedsAttention | SaysDisconnecting | SaysPausedWhileTakenDown

pure def domainSaid(dom: Dm::Domain, a: H::App): DomainSaid =
  if (dom.standing == Dm::NoDomain) NoDomainYet
  else if (dom.standing == Dm::Disconnecting) SaysDisconnecting
  else if (H::isDown(a, H::ThePublished)) SaysPausedWhileTakenDown
  else if (dom.standing == Dm::SettingUp) SaysSettingUp
  else if (dom.standing == Dm::Active) SaysActive
  else SaysNeedsAttention

pure def lawPausedOnlyWhileTheAppIsTakenDown(dom: Dm::Domain, a: H::App): bool =
  (domainSaid(dom, a) == SaysPausedWhileTakenDown) iff
    (H::isDown(a, H::ThePublished) and dom.standing != Dm::NoDomain and dom.standing != Dm::Disconnecting)

pure def lawActiveOnlyWhileItAnswers(dom: Dm::Domain, a: H::App): bool =
  domainSaid(dom, a) == SaysActive implies (dom.standing == Dm::Active and not(H::isDown(a, H::ThePublished)))

pure val connected: Dm::Domain = { ...Dm::initial, host: "www.shop.example", bare: "shop.example", app: "o1/p1", standing: Dm::SettingUp }
pure val domValues = Set(
  Dm::initial,
  connected,
  { ...connected, standing: Dm::Active },
  { ...connected, standing: Dm::NeedsAttention, problem: Dm::RecordMissing },
  { ...connected, standing: Dm::Disconnecting },
  { ...connected, standing: Dm::Active, purchase: Dm::Registered, owner: "per_1", price: 1200, renews: true, expires: 31536000000 },
  { ...Dm::initial, host: "www.shop.example", bare: "shop.example", purchase: Dm::Registered, owner: "per_1", price: 1200, renews: false, expires: 31536000000, renewalFailed: true }
)
```

### While its domain is Active, the app is named at its domain wherever the page says where it answers, and Domain says the app answers there only while it does

The app is on its domain while the domain is Active and staff have not
taken the published app down; it is named at the domain then and at its
slop.tech address otherwise. Domain says the app answers there only when it
is on its domain and published, and that it will once published only when
it is on its domain and nothing is up at its published address by the
person's choice: it was never published, or publishing was stopped.

```quint
type DomainTold = AnswersHere | WillAnswerHere | AddTheRecord | CheckingPrice | WaitingForPayment | RegisteringName | SetsItselfUp | ToldNothing

pure def onItsDomain(dom: Dm::Domain, a: H::App): bool =
  Dm::answersOn(dom, dom.host) and not(H::isDown(a, H::ThePublished))

pure def answersAt(published: str, dom: Dm::Domain, a: H::App): str =
  if (onItsDomain(dom, a)) dom.host else published

pure def domainTold(dom: Dm::Domain, a: H::App): DomainTold =
  if (onItsDomain(dom, a))
    (if (H::publishedAnswers(a)) AnswersHere else if (a.published > 0 and a.online) ToldNothing else WillAnswerHere)
  else if (domainSaid(dom, a) != SaysSettingUp) ToldNothing
  else if (dom.purchase == Dm::NotBought) AddTheRecord
  else if (dom.purchase == Dm::Checking) CheckingPrice
  else if (dom.purchase == Dm::Paying) WaitingForPayment
  else if (dom.purchase == Dm::Registering) RegisteringName
  else SetsItselfUp

pure def lawTheAppIsNamedAtItsDomainWhileItAnswersThere(published: str, dom: Dm::Domain, a: H::App): bool = and {
  (Dm::answersOn(dom, dom.host) and not(H::isDown(a, H::ThePublished))) implies answersAt(published, dom, a) == dom.host,
  answersAt(published, dom, a) != published implies Dm::answersOn(dom, answersAt(published, dom, a)),
}

pure def lawDomainSaysTheAppAnswersThereOnlyWhileItDoes(dom: Dm::Domain, a: H::App): bool = and {
  domainTold(dom, a) == AnswersHere implies (Dm::answersOn(dom, dom.host) and H::publishedAnswers(a)),
  domainTold(dom, a) == WillAnswerHere implies (Dm::answersOn(dom, dom.host) and not(a.published > 0 and a.online)),
}

pure val publishedValues = Set("plantshop.slop.tech")
```

### Only the project's owner is offered a way to connect or buy a domain, only on a paid plan, only once the app exists, and only while the app holds none

On Free the owner is told that a domain comes with the paid plans; on a
paid plan before the app is first created, to create it first. While staff
have paused the owner's account nothing new starts, so no way is offered
and no kept domain is offered for the app; the page says why on its own.

```quint
type DomainStart = OffersWays | AppFirst | PlanFirst | NothingToOffer

pure def domainSenderOf(access: Access): Dm::Sender =
  if (access == Owner) Dm::Owner else if (access == Editor) Dm::Editor else Dm::Viewer

pure def domainStart(dom: Dm::Domain, access: Access, account: B::Account, a: H::App, paused: bool): DomainStart =
  if (paused or not(Dm::mayManage(domainSenderOf(access))) or dom.standing != Dm::NoDomain or dom.purchase != Dm::NotBought) NothingToOffer
  else if (not(Pr::isPaid(account.plan))) PlanFirst
  else if (a.preview <= 0) AppFirst
  else OffersWays

pure def waysOffered(dom: Dm::Domain, access: Access, account: B::Account, a: H::App, paused: bool): bool =
  domainStart(dom, access, account, a, paused) == OffersWays

pure def lawAWayOfferedIsOneDomainsTakes(dom: Dm::Domain, access: Access, account: B::Account, a: H::App, paused: bool): bool =
  waysOffered(dom, access, account, a, paused) implies
    (Dm::canConnect(dom, "www.shop.example", "shop.example", "o1/p1", "t1", domainSenderOf(access)) and
     Dm::canBuy(dom, "www.shop.example", "shop.example", "o1/p1", "per_1", "ord_1", 1200, domainSenderOf(access)) and
     a.preview > 0 and Pr::isPaid(account.plan) and not(paused))

pure def lawOnlyTheOwnerManagesADomain(access: Access): bool = Dm::mayManage(domainSenderOf(access)) iff access == Owner
```

### The one record to add is shown only for a domain the person connected themselves, until it is disconnecting

```quint
pure def recordShown(dom: Dm::Domain): bool =
  dom.purchase == Dm::NotBought and
  (dom.standing == Dm::SettingUp or dom.standing == Dm::Active or dom.standing == Dm::NeedsAttention)

pure def lawABoughtDomainAsksForNoRecord(dom: Dm::Domain): bool = Dm::owned(dom) implies not(recordShown(dom))
```

### A search offers only names no one holds, each at its price for a year, and buying one needs a paid plan

A person on Free sees the prices and is offered See plans instead of Buy.
Buy takes the person to Stripe's page for that order once Billing has
opened it, and Stripe brings them back to Domain. Continue checkout appears
only for the signed-in project owner who started the purchase, while the
domain and the open order agree on the name and price. Retry Stripe and
Continue checkout both read the current account, project role and domain
again. A changed owner, order, amount or project prevents reopening.
Neither action creates a new order. Continue checkout disappears as soon
as payment completes or the order closes.

```quint
type DomainOffer = { name: str, price: int, available: bool }

pure def domainsOffered(offers: List[DomainOffer]): List[DomainOffer] = offers.select(o => o.available and o.price > 0)

pure def buysOn(account: B::Account): bool = B::mayOrder(account, false)

pure def lawEveryOfferIsFreeAndPriced(offers: List[DomainOffer]): bool =
  offers.every(o => domainsOffered(offers).includes(o) iff (o.available and o.price > 0)) and
  domainsOffered(offers).every(o => offers.includes(o))

pure def lawBuyingNeedsAPaidPlan(account: B::Account): bool = buysOn(account) implies Pr::isPaid(account.plan)

pure def orderCheckout(account: B::Account, order: str): str =
  if (order != "" and B::orderAt(account, order).stage == B::Open) B::orderAt(account, order).checkout else ""

pure def topUpMatches(account: B::Account, order: str, price: int): bool =
  val topUpOrder = B::orderAt(account, order)
  not(account.closed) and price > 0 and Pr::topUpCents(account.plan) == price and
    topUpOrder.about == "credits" and not(topUpOrder.renewal) and topUpOrder.amount == price

pure def domainCheckout(dom: Dm::Domain, account: B::Account, person: str, access: Access, app: str): str =
  val order = B::orderAt(account, dom.order)
  if (access == Owner and person != "" and dom.owner == person and dom.app == app and
      dom.purchase == Dm::Paying and buysOn(account) and not(order.renewal) and
      order.about == dom.host and order.name == dom.bare and order.amount == dom.price)
    orderCheckout(account, dom.order)
  else ""

pure def lawOnlyAnOpenOrderIsPaid(account: B::Account, order: str): bool =
  orderCheckout(account, order) != "" implies
    (B::waitsForPayment(account, order) and not(B::canOrderFailed(account, order, B::Platform)))

pure val orderValues = Set("", "ord_1")

pure val offersValues = Set(
  List(),
  List({ name: "shopfront.com", price: 1200, available: true }, { name: "shopfront.net", price: 1400, available: false })
)
```

### Disconnect, the renewal switch, Renew again and Move out are offered exactly when Domains would take them from the person, and Use on this app also only while the app holds no domain

```quint
pure def disconnectOffered(dom: Dm::Domain, access: Access): bool = Dm::canDisconnect(dom, dom.app, domainSenderOf(access))

pure def useOffered(dom: Dm::Domain, app: str, person: str, access: Access, here: Dm::Domain, paused: bool): bool =
  not(paused) and here.standing == Dm::NoDomain and Dm::canUse(dom, app, person, domainSenderOf(access))

pure def renewalOffered(dom: Dm::Domain, person: str, access: Access): bool =
  Dm::canSetRenews(dom, not(dom.renews), person, domainSenderOf(access))

pure def renewAgainOffered(dom: Dm::Domain, person: str, access: Access): bool =
  Dm::canRenewAgain(dom, "next", person, domainSenderOf(access))

pure def moveOutOffered(dom: Dm::Domain, person: str, access: Access): bool =
  Dm::mayManage(domainSenderOf(access)) and Dm::mayMoveOut(dom, person)

pure def lawOnlyItsBuyerKeepsABoughtDomain(dom: Dm::Domain, person: str, access: Access): bool =
  (renewalOffered(dom, person, access) or renewAgainOffered(dom, person, access) or moveOutOffered(dom, person, access)) implies
    (access == Owner and person != "" and dom.owner == person)

pure def lawUseOnlyOnAnAppWithoutADomain(dom: Dm::Domain, app: str, person: str, access: Access, here: Dm::Domain, paused: bool): bool =
  useOffered(dom, app, person, access, here, paused) implies
    (not(paused) and here.standing == Dm::NoDomain and access == Owner and not(Dm::heldElsewhere(dom, app)) and
     Dm::use(dom, app, person, domainSenderOf(access)).standing == Dm::SettingUp)

pure def lawDisconnectOnlyAnAppsDomain(dom: Dm::Domain, access: Access): bool =
  disconnectOffered(dom, access) implies (access == Owner and dom.standing != Dm::NoDomain and dom.standing != Dm::Disconnecting)

pure val hereValues = domValues
pure val personValues = Set("", "per_1", "per_2")
pure val pausedValues = Set(true, false)
```

## Story: Choose what I see

> As a person, I want Settings to hold my theme, my Advanced switch, the
> devices I am signed in on, a download of everything I own, the times staff
> read my records and the way to delete my account, so that the product
> shows me only what I asked for and I stay in charge of my account.

Settings has the theme (System, Light or Dark, kept on the device), the
Advanced switch, the passkey (Add a passkey on this device, or Remove one
added), each device signed in with Sign out on every one but this
and "Sign out everywhere else", Download a copy of the design and stories of
every project the person owns, each time slop.tech support opened their
records with when and what they read, newest first and read a page at a
time, and Delete account, which says what goes and asks once. Help
answers in plain words and lets a signed-in person send a question of up to
4,000 characters to support. The reply goes to the account email. Help
distinguishes queued mail from a send the service has accepted. On failure the
question stays ready to retry with the same submission ID, and Help gives
the support address. A changed question gets its own ID. For 24 hours a
receipt for the account and submission ID holds a fingerprint and a
delivery state, without storing the question. Repeating a confirmed send
returns that receipt without taking another permit or sending again.
While delivery is uncertain, a retry checks the receipt. A known refusal
allows another attempt. A different question cannot reuse that ID.
When the account reaches its sending limit, Help says when to try again.
Privacy says what is kept, why, where it travels, who reads it and how to
delete it.

### Download the activity record of a space I own

Settings offers Download activity alongside the project copy. With just a
personal account, it downloads immediately. Otherwise the owner chooses
their account or one team. A deleted team is marked as such until purge.
Suspension does not hide the record.

The JSON file includes the space ID and every retained entry, newest first,
across all six areas of the [record](../identity/). Each page is authorized
for the same owner and space. The first page sets the time limit and count.
A changed session, failed page, repeated entry or incomplete count stops
the download. Confirm the export with Identity before saving any file.
Each request saves at most one file. Refreshing or retrying the list of
spaces never downloads a previous record again.

```quint
pure def recordSpaces(ms: List[Membership]): List[Membership] =
  ms.select(m => I::may(m.watched, I::ReadRecord) and m.phase != I::Purged)
```

### The page learns whether the person's Advanced switch is on from their account, and forgets it when they sign out

Until it has learned it, the switch is unread. The page forgets it whenever
the person signed in on it changes, however their session ended. When the
account cannot be read, Settings says so and offers to try again.

```quint
pure def gateOf(on: bool): Gate = if (on) On else Off

pure def canKnowAdvanced(w: Web, on: bool): bool = w.gate != gateOf(on)
pure def knowAdvanced(w: Web, on: bool): Web = { ...w, gate: gateOf(on) }

pure def canForgetAdvanced(w: Web): bool = w.gate != Unread
pure def forgetAdvanced(w: Web): Web = { ...w, gate: Unread }

pure def stepOnlyTheAccountMovesTheGate(before: Web, via: str, after: Web): bool =
  after.gate != before.gate implies (via == "knowAdvanced" or via == "forgetAdvanced")

pure def sometimesTheGateOpen(w: Web): bool = w.gate == On

pure val eval_witness_sometimesTheGateOpen = ("knowAdvanced", true)
```

### With Advanced mode off, no advanced detail is shown, from a menu or from an address typed by hand

Each story's rules show inside the story on Stories, and each build's
technical detail and Download app code on App and in Export project, and
Export project's Source and CI section, and only while the switch is on; while it is unread
they wait. No page, address or menu item of their own holds them, so neither
a menu nor an address typed by hand reaches them.

```quint
type Page = DesignPage | StoriesPage | AppPage | HistoryPage

pure def storyRulesOn(gate: Gate, p: Page): bool = gate == On and p == StoriesPage

pure def buildDetailOn(gate: Gate, p: Page): bool = gate == On and p == AppPage

pure def lawNoAdvancedDetailWithTheSwitchOff(gate: Gate, p: Page): bool =
  gate != On implies not(storyRulesOn(gate, p) or buildDetailOn(gate, p))

pure def lawEachStoryShowsItsRulesWithTheSwitchOn(p: Page): bool =
  p == StoriesPage implies storyRulesOn(On, p)
```

### With Advanced mode on, each story shows the rules its app's build wrote for it, each with its state and, on request, its formal model, and before any are written says so

Stories and Technical detail identify the build scripts as the source
of rule status. A new successful check must report the individual rule
for the checked commit and stage. The rule stays marked as not checked yet
if its script supplies no matching result. A failed check marks the affected
rules as failing. Earlier builds retain the results they recorded.
After an update, Technical detail counts all rules on the new preview,
including rules carried forward from earlier stories. Planning counts
only the rules written for this build. The local development app labels
simulated results in both places.
Advanced mode shows them and changes none. While a build runs, a story it
has written rules for shows those as they are checked; otherwise each story
shows the rules the app was last built with. An update keeps the definitions
of unchanged stories and checks them afresh on main. A failed or stopped
build leaves the last version's rules and results unchanged. Before
the app was first built a story says its rules are written when the app is
created; after, a story without rules says the last build wrote none for
it, never that they wait for Create app. If the build data cannot be read,
Advanced mode shows one Retry action above the stories. Retrying reads
the existing build again. The stories remain available throughout.

```quint
type RulesSaid = RulesShown | WrittenWhenCreated | NoneInTheLastBuild

pure def storyRules(bs: Bu::Builds, storyId: int): List[Bu::Rule] =
  if (Bu::running(bs.current) and ruled(bs.current, storyId)) rulesFor(bs.current, storyId)
  else bs.rules.select(r => r.story == storyId)

pure def rulesSaid(bs: Bu::Builds, storyId: int): RulesSaid =
  if (storyRules(bs, storyId).length() > 0) RulesShown
  else if (bs.built < 0) WrittenWhenCreated
  else NoneInTheLastBuild

pure def lawAStoryShowsOnlyItsOwnRules(bs: Bu::Builds, storyId: int): bool = storyRules(bs, storyId).every(r => r.story == storyId)

pure def lawCreateAppIsNamedOnlyBeforeTheFirstBuild(bs: Bu::Builds, storyId: int): bool =
  rulesSaid(bs, storyId) == WrittenWhenCreated implies bs.built < 0

```

## Story: Look after slop.tech as staff

> As slop.tech staff, I want one console, apart from the product people use,
> where I find a person or a project, see their plan, credits used and builds,
> open the records of one send or build for a reason they will see, watch
> revenue against cost, follow the builds that failed, act on what was
> reported, pause an account and keep the reserved names, so that I help
> people and keep the service safe and paying for itself.

The console is at `/staff` and the pages under it: Find, Cost, Failed
builds, Reports, Reserved names and Activity, and a person, a project and a
record. Activity shows the signed-in staff member their last 200 support
openings, newest first, with the time, space, view and reason. It never
returns an opening token, another staff member's openings or the space's
record.
No customer page, menu or link leads there, and someone who is not staff who
opens it is told it is for staff, with a way back to Projects. Its tabs
scroll sideways on a phone, and so do its tables. Find takes what a support
question arrives with: a person's email or name, a project's name, an app's
address (`name.slop.tech` or `name--preview.slop.tech`), a domain, or an
id, place or trace, a build's trace such as `build-3` alone included; one
match opens at once, and several are listed; a search that did not load
says so rather than that nothing matched. A person, a project and a record
each ask why before they open, naming whom or what they open, once. Staff
may choose an editable reason or write one. Nothing is selected for them.
The person whose space it is reads that opening, and its reason, in
Settings; an opening lasts 12 hours, and a page whose opening has ended asks
why again. Only an opening of a record reads what calls were asked and
answered: the control plane refuses it to an opening of an account or a
project. Which builds ended how, and what was reported, are slop.tech's
own lists, which staff read across every project without an opening, as
Failed builds does; a build's calls are not. A person shows their name and email, whether their account is
paused and why, their plan, credits used, revenue against cost,
their projects and each build with its project and outcome, with Suspend
account, which asks why, tells the person, and says what it does: nothing
new starts for them, no send, build or publishing, while their published
apps stay up until staff take one down from its project; or Reinstate. A
project shows its name, its owner, its preview and published addresses and
its domain, as its owner sees it and, when it needs attention, what to do,
each build with its outcome and a way to its record, each send with who
sent it, its size, its outcome and the credits it used, and a way to its
record, what of it is shared, and what was reported about it, with Take
down, which asks first, and Put back. A record lists the build's outcome
and, when it failed, why, and the calls of the send or build with their
size, usage and outcome; each opens to what it was asked and answered. Cost totals each plan's month, people,
revenue, model cost and margin, lowest margin first, then lists each
person's month by name and email, then what each app's preview and
published address keeps, largest first, with what that costs a month and
the total of every address measured, or, before any has been, that each is
measured the next time it saves something; it says plainly that the requests, compute time and traffic
built apps use, and what slop.tech keeps for each project, are not
measured, and that none of it is in the margins. Failed builds lists each build that ended in "Something
went wrong", newest first, with its trace, its project and whose build it
was. Reports lists each report, newest first, with its project, whether it
was about the design, the preview or the published app, and why. The report
page at `/report?page=<address>`, which the bar at the foot of every app
preview and published app opens, names the app, its maker when they have
a name and its address, asks what is wrong and sends it, and asks no one to
sign in. It tells the app's own owner that it is their app and offers no
form, and a refused report keeps what was typed. Staff never send a message,
publish or spend credits as a customer. Who reads a record is in
[Models](../models/index.md#story-read-a-calls-record), suspending in
[Identity](../identity/index.md#story-suspend-an-account), cost in
[Billing](../billing/index.md#story-watch-each-persons-margin), takedowns in
[Sharing](../review/index.md#story-take-down-what-breaks-the-rules) and
[Hosting](../hosting/), and reserved names in [Names](../hosting/names.md).

### Staff open a person, a project or the records of a send or a build only once they name a reason, and each opening is recorded once

A reason is trimmed first, so a reason of only spaces is no reason. The
control plane refuses an opening without one and records each one it
allows once, the way
[Models](../models/index.md#only-staff-read-a-record-and-each-opening-of-one-is-recorded-once)
records a reading: the readings the page makes while it is open add nothing.

```quint
type Opening = { staff: str, reason: str, openedAt: int }

pure def recordOpens(reason: str): bool = reason != ""

pure def openingsAfter(openings: List[Opening], o: Opening): List[Opening] =
  if (recordOpens(o.reason) and not(openings.includes(o))) openings.append(o) else openings

pure def lawAnOpeningIsOneReading(openings: List[Opening], o: Opening): bool = and {
  recordOpens(o.reason) implies openingsAfter(openings, o).includes(o),
  openingsAfter(openingsAfter(openings, o), o) == openingsAfter(openings, o),
  not(recordOpens(o.reason)) implies openingsAfter(openings, o) == openings,
}

pure val openingsValues = Set(List(), List({ staff: "staff_1", reason: "a ticket", openedAt: 0 }))
pure val oValues = Set({ staff: "staff_1", reason: "a ticket", openedAt: 0 }, { staff: "staff_1", reason: "a ticket", openedAt: 1 }, { staff: "staff_1", reason: "", openedAt: 0 })
```

### A project's sends are the turns of its conversation that asked the model, each listed with a way to its record

A turn that never asked the model has no record to open, so it is not
listed; every turn that did is, the one still running included.

```quint
pure def sendsOf(c: C::Conversation): List[C::Turn] =
  (if (c.current.id > 0) c.done.append(c.current) else c.done).select(t => t.calls.length() > 0)

pure def lawEverySendThatAskedIsListed(conversation: C::Conversation): bool = and {
  sendsOf(conversation).select(t => t.calls.length() == 0).length() == 0,
  sendsOf(conversation).length() ==
    conversation.done.select(t => t.calls.length() > 0).length() +
    (if (conversation.current.id > 0 and conversation.current.calls.length() > 0) 1 else 0),
}

pure val conversationValues = Set(
  C::initial,
  { ...C::initial, done: List({ ...C::noTurn, id: 1, phase: C::Applied, calls: List("call_1") }, { ...C::noTurn, id: 2, phase: C::Failed }), next: 3 },
  { ...C::initial, done: List({ ...C::noTurn, id: 1, phase: C::Applied, calls: List("call_1") }), current: { ...C::noTurn, id: 2, phase: C::Asked, calls: List("call_2") }, busy: true, next: 3 }
)
```

### Cost says of each plan's month and each person's month whether what they used cost more than they paid, more than three fifths of it, or less

```quint
type MarginTone = InTheBlack | CloseToCost | LosingMoney

pure def toneOf(margin: B::Margin): MarginTone =
  if (margin.cost > margin.revenue) LosingMoney
  else if (5 * margin.cost > 3 * margin.revenue) CloseToCost
  else InTheBlack

pure def lawLosingMoneyIsANegativeMargin(margin: B::Margin): bool = (toneOf(margin) == LosingMoney) iff B::marginOf(margin) < 0

pure val marginValues = Set({ revenue: 0, cost: 100 }, { revenue: 2000, cost: 400 }, { revenue: 2000, cost: 1500 }, { revenue: 2000, cost: 2000 })
```

### Suspend account is offered while the person's own space is not suspended, and asks why; Reinstate is offered while it is

Suspending asks why, and the person is told that reason.

```quint
type AccountAct = SuspendIt | ReinstateIt | NoAccountAct

pure def accountAct(own: I::Org): AccountAct =
  if (I::maySuspend(own, I::Staff)) SuspendIt
  else if (I::canReinstate(own, I::Staff)) ReinstateIt
  else NoAccountAct

pure def lawEachAccountActIsOneIdentityTakes(own: I::Org, pausedFor: str): bool =
  ((accountAct(own) == SuspendIt and pausedFor != "") implies I::canSuspend(own, pausedFor, I::Staff)) and
  (accountAct(own) == ReinstateIt implies I::canReinstate(own, I::Staff))

pure val ownValues = Set(I::initial, { ...I::initial, space: I::Own }, { ...I::initial, space: I::Own, suspended: true, pausedFor: "it sends spam" })
pure val pausedForValues = Set("", "it sends spam")
```

### Every signed-in page of a paused account says it is paused and why

While staff have suspended the person's own space, each page they see
while signed in says "Your account is paused" with the reason staff gave,
and offers Contact support.

```quint
pure def pausedSaid(own: I::Org): str = if (own.suspended) own.pausedFor else ""

pure def lawAPausedAccountIsToldWhy(own: I::Org): bool =
  I::alwaysASuspensionSaysWhy(own) implies (own.suspended iff pausedSaid(own) != "")
```

### Staff take down a reported link, preview or published app only with the reason its owner is told, and put back only what is down

A shared link taken down closes to everyone but its owner; a preview or a
published app taken down answers nobody. Something not up offers nothing.

```quint
type PartAct = TakeItDown | PutItBack | NothingUp

pure def hostedAct(a: H::App, hostedPart: H::Part): PartAct =
  if (H::isDown(a, hostedPart)) PutItBack
  else if (if (hostedPart == H::ThePreview) a.preview > 0 else (a.published > 0 and a.online)) TakeItDown
  else NothingUp

pure def linkAct(sharing: R::Sharing, part: R::Part): PartAct =
  if (R::shareOf(sharing, part).takenDown != "") PutItBack
  else if (R::shareOf(sharing, part).audience != R::OnlyMe) TakeItDown
  else NothingUp

pure def lawAHostedActIsOneHostingTakes(a: H::App, hostedPart: H::Part, why: str): bool =
  ((hostedAct(a, hostedPart) == TakeItDown and why != "") implies H::canTakeDown(a, hostedPart, why, H::Staff)) and
  (hostedAct(a, hostedPart) == PutItBack implies H::canReinstate(a, hostedPart, H::Staff))

pure def lawALinkActIsOneSharingTakes(sharing: R::Sharing, part: R::Part, why: str): bool =
  ((linkAct(sharing, part) == TakeItDown and why != "") implies R::canTakeDown(sharing, part, why, R::Staff)) and
  (linkAct(sharing, part) == PutItBack implies R::canPutBack(sharing, part, R::Staff))

pure val hostedPartValues = Set(H::ThePreview, H::ThePublished)
pure val whyValues = Set("", "it copies a shop")
```

### Staff reserve a name that could be an app's address, is not an app's and is not reserved yet, and free a reserved one

A name is an address when [Names](../hosting/names.md#a-name-is-refused-when-it-is-not-an-address-is-reserved-is-another-apps-or-imitates-a-known-brand)
would not refuse it as malformed: letters, digits and single hyphens, as in
an address. The names an app holds and the names reserved are the Platform's, in
[Names](../hosting/names.md#staff-reserve-a-name-nobody-holds-and-let-a-reserved-name-go),
which refuses the rest.

```quint
type ReserveSaid = MayReserve | AlreadyReserved | AnAppHoldsIt | NotAName

pure def reserveSaid(reserved: List[str], held: List[str], name: str, anAddress: bool): ReserveSaid =
  if (name == "" or not(anAddress)) NotAName
  else if (reserved.includes(name)) AlreadyReserved
  else if (held.includes(name)) AnAppHoldsIt
  else MayReserve

pure def lawReserveOnlyANameNobodyHas(reserved: List[str], held: List[str], name: str, anAddress: bool): bool =
  reserveSaid(reserved, held, name, anAddress) == MayReserve implies
    (name != "" and anAddress and not(reserved.includes(name)) and not(held.includes(name)))

pure val reservedValues = Set(List(), List("admin"))
pure val heldValues = Set(List(), List("yoga"))
pure val anAddressValues = Set(true, false)
```
