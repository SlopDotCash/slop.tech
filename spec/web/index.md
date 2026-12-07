# Web

What a person sees in the browser: Home with its one prompt box, Sign in,
the grid of projects, and a project with its Design, Stories and App tabs.
There is no sidebar: one top bar on every signed-in page, with the logo back
to Projects and the account menu. The rules of the projects themselves are in
[Projects](../projects/), those of the design and its stories in
[Design](../design/); who may do what is in [Identity](../identity/).
Why: [PRD, Product map](../product/prd.md#product-map),
[Projects](../product/prd.md#projects) and
[Design canvas and comments](../product/prd.md#design-canvas-and-comments).

## Story: Find and manage my projects

> As a person who designs apps, I want my projects in one grid, newest
> first, with what I may do to each in its menu, so that I find my work at a
> glance and keep it in order.

Projects is the first page after sign-in. New project asks only what to
make, and the name comes from it; a card's menu renames or deletes its project;
Delete asks once; Deleted lists what was deleted, each with Restore. A prompt
typed on Home before sign-in is kept through sign-in and makes the person's
first project, with nothing asked again.

### A card shows its project's name, when it last changed and where it is in its life

A card is one row of the person's list of projects, read from the server.
Who the person is to the project is one of three words: owner, can edit, can
view.

```quint
import projects as P from "../projects"

type Access = Owner | Editor | Viewer
type CardAction = Rename | Delete | Restore
type Shelf = MyProjects | DeletedProjects
type Card = { org: str, project: str, name: str, changedAt: int, phase: P::Phase, access: Access }
```

### My projects lists the live projects and Deleted the deleted ones, each most recently changed first

A project being set up is live; one deleted for good is on neither.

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

### The owner may rename or delete a live project and restore a deleted one, someone who can edit may rename it, and someone who can view has no card menu

A project still being set up offers nothing yet. A deleted project offers
only Restore.

```quint
pure def actionsOn(access: Access, phase: P::Phase): Set[CardAction] =
  if (phase == P::Active) (if (access == Owner) Set(Rename, Delete) else if (access == Editor) Set(Rename) else Set())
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

The name comes from the prompt and can be renamed later.

```quint
pure def enoughToStart(prompt: str): bool = prompt != ""

pure def originOf(prompt: str): P::Origin = if (prompt == "") P::Named else P::Prompted

pure def lawANewProjectIsPrompted(prompt: str): bool = enoughToStart(prompt) implies originOf(prompt) == P::Prompted
```

### A prompt typed on Home is kept until it makes a project or the person lets it go

Typing another prompt before it starts a project replaces it.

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
server says so. The design's own rules are in [Design](../design/).

### The page keeps the prompt it is making into a project and, for the project open, the mode, the screen and part picked, the last position of the design's log it shows, and whether a change waits for the server

Only the kept prompt and whether the person ever switched to Comment outlast
the tab; the rest belongs to the tab it is open in. A screen or part of 0 is
none.

```quint
import design as D from "../design"

type Mode = Use | Comment
type Web = {
  kept: str, making: str, switched: bool,
  project: str, seq: int, mode: Mode, screen: int, picked: int, waiting: bool
}

pure val initial: Web = {
  kept: "", making: "", switched: false,
  project: "", seq: 0, mode: Use, screen: 0, picked: 0, waiting: false
}

pure def alwaysAPositionOfTheLog(w: Web): bool = w.seq >= 0 and w.screen >= 0 and w.picked >= 0
```

### The page never shows a project's design at an earlier position of its log than the one it shows, so the design never goes back

The first design of another project replaces the one shown, and starts on
its first screen with nothing picked and nothing waiting.

```quint
pure val seqValues = Set(0, 1, 2)

pure def canShowDesign(w: Web, project: str, seq: int): bool =
  project != "" and seq >= 0 and (project != w.project or seq >= w.seq)
pure def showDesign(w: Web, project: str, seq: int): Web =
  if (project == w.project) { ...w, seq: seq }
  else { ...w, project: project, seq: seq, screen: 0, picked: 0, waiting: false }

pure def stepTheDesignNeverGoesBack(before: Web, after: Web): bool =
  before.project == after.project implies after.seq >= before.seq

pure def sometimesALaterDesign(w: Web): bool = w.project != "" and w.seq >= 2
```

### Switching mode or screen, or picking a part, starts no change

```quint
pure val looking: Set[str] = Set("switchMode", "showScreen", "pick", "letGo")

pure def stepLookingStartsNoChange(before: Web, via: str, after: Web): bool =
  looking.contains(via) implies (after.waiting == before.waiting and after.seq == before.seq and after.project == before.project)
```

### Only Comment picks a part

Switching mode or screen lets go of the part picked. Once the person has
switched to Comment, the line that tells them to stops showing. That a part
picked is on the screen shown is the law under "The canvas shows the screen
picked, or the first screen when that one is gone, and a picked part only
while that screen has it".

```quint
pure val modeValues = Set(Use, Comment)
pure val screenValues = Set(0, 1, 6)
pure val elementValues = Set(0, 2, 3)

pure def canSwitchMode(w: Web, mode: Mode): bool = mode != w.mode
pure def switchMode(w: Web, mode: Mode): Web = { ...w, mode: mode, picked: 0, switched: w.switched or mode == Comment }

pure def canShowScreen(w: Web, screen: int): bool = screen > 0 and screen != w.screen
pure def showScreen(w: Web, screen: int): Web = { ...w, screen: screen, picked: 0 }

pure def canPick(w: Web, element: int): bool = w.mode == Comment and element > 0 and element != w.picked
pure def pick(w: Web, element: int): Web = { ...w, picked: element }

pure def canLetGo(w: Web): bool = w.picked != 0
pure def letGo(w: Web): Web = { ...w, picked: 0 }

pure def alwaysOnlyCommentPicks(w: Web): bool = (w.mode == Use implies w.picked == 0) and (w.mode == Comment implies w.switched)

pure def stepSwitchedOnce(before: Web, after: Web): bool = before.switched implies after.switched

pure def sometimesAPartPicked(w: Web): bool = w.picked != 0
```

### One change at a time: a change starts only on the project shown, while no other waits, and its answer ends the wait

A failed change ends the wait too, and leaves the design as the server
shows it.

```quint
pure def canStartChange(w: Web, project: str): bool = project != "" and project == w.project and not(w.waiting)
pure def startChange(w: Web, project: str): Web = { ...w, waiting: true }

pure def canChangeAnswered(w: Web, project: str): bool = w.waiting and project == w.project
pure def changeAnswered(w: Web, project: str): Web = { ...w, waiting: false }

pure def alwaysAWaitIsForTheProjectShown(w: Web): bool = w.waiting implies w.project != ""

pure def sometimesAChangeWaits(w: Web): bool = w.waiting and w.picked != 0
```

### The canvas shows the screen picked, or the first screen when that one is gone, and a picked part only while that screen has it

```quint
pure def screenShown(doc: D::Doc, w: Web): int =
  if (D::hasScreen(doc, w.screen)) w.screen else doc.screens.nthOr(0, D::noScreen).id

pure def pickedIn(doc: D::Doc, w: Web): int =
  if (doc.elements.some(e => e.id == w.picked and e.screen == screenShown(doc, w))) w.picked else 0

pure val wValues = Set(initial, { ...initial, screen: 6, mode: Comment, switched: true, picked: 3 })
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

### The composer's chips are the open comments in the order they were made, and a chip whose part was deleted says so

An element carries the numbers of the chips waiting on it.

```quint
pure def chips(comments: List[D::Comment]): List[D::Comment] = comments.select(c => c.state == D::Open)

pure def partGone(doc: D::Doc, c: D::Comment): bool = not(D::hasElement(doc, c.element))

type Numbered = { n: int, marks: List[int] }

pure def marksOn(comments: List[D::Comment], element: int): List[int] =
  chips(comments).foldl({ n: 0, marks: D::noIds }, (acc, c) => {
    n: acc.n + 1,
    marks: if (c.element == element) acc.marks.append(acc.n + 1) else acc.marks
  }).marks

pure val commentsValues = Set(List(), List(
  { id: 1, element: 3, text: "Bigger", author: "ana", visitor: false, state: D::Done, turn: 1 },
  { id: 2, element: 3, text: "Blue", author: "ana", visitor: false, state: D::Open, turn: 0 },
  { id: 3, element: 9, text: "Gone", author: "Sam", visitor: true, state: D::Open, turn: 0 }
))

pure def lawEveryMarkIsAChip(comments: List[D::Comment], element: int): bool =
  marksOn(comments, element).every(m => 1 <= m and m <= chips(comments).length())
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
