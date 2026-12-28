# Design

One design document per project: its screens and the elements on them, the
stories that say what the app is for and the steps of each, the links between
a step and the elements that carry it out, the comments waiting on an
element, and the versions that Undo, Redo and Restore move through.
Why: [PRD, Design canvas and comments](../product/prd.md#design-canvas-and-comments),
[Stories and links](../product/prd.md#stories-and-links) and
[Revisions and undo](../product/prd.md#revisions-and-undo).

## Story: Change the design and its stories together

> As a person designing an app, I want one send to change the screens and the
> stories together, so that what the app looks like and what it is for never
> drift apart.

A send is a turn of the project's conversation. When the
model's answer comes back, the turn hands the design a change: the screens as
they should now be, each with its page and its elements in page order, the
stories with their steps and links, the ids it removes on purpose, and the
comments it carried. The design either takes the whole change as one version
or refuses all of it.

### The design is its versions, the version it shows, what Redo would bring back, its comments and an id counter

A version records why it was made (a send, a direct edit, a story edit, a
delete, a restore, a copy, or the start) and the version it was made from.
The design holds one document, the one shown: the screens in strip order,
every element with the screen it is on and the elements it is inside, and
the stories in order, each step with the elements it is linked to. Each
version's document is kept beside it, as it was when the version was made,
with who made it, when, and the line of plain words Version history shows
for it, all written in the same transaction; a send's line is the first
sentence of its summary, with "and N more changes" when the summary says
more; the design never holds the
documents of the other versions, so a step reads one document however many
versions there are. Undo, Redo and Restore are given the
kept document of the version they bring back. A screen's page is the address
of its stored content, so two versions that share a page share its bytes.
Each comment is kept apart from the rest of the design, so however many
comments a project gathers, a step rewrites only the comments it changed. A
new project starts with one version, an empty document nobody can undo.

```quint
type Sender = Person | Visitor | Chat | Projects
type Why = Started | Sent | Edited | StoryEdited | Deleted | Restored | Copied
type Element = { id: int, screen: int, inside: List[int] }
type Screen = { id: int, name: str, page: str }
type Step = { id: int, text: str, links: List[int] }
type Story = { id: int, title: str, purpose: str, behind: bool, steps: List[Step] }
type Doc = { screens: List[Screen], elements: List[Element], stories: List[Story] }
type Revision = { why: Why, parent: int }
type CommentState = Open | Done | Dismissed
type Comment = { id: int, element: int, text: str, author: str, visitor: bool, state: CommentState, turn: int }
type Design = { revisions: List[Revision], cursor: int, doc: Doc, redo: List[int], comments: List[Comment], nextId: int, turns: List[int] }

pure val emptyDoc: Doc = { screens: List(), elements: List(), stories: List() }
pure val started: Revision = { why: Started, parent: -1 }
pure val copied: Revision = { why: Copied, parent: -1 }
pure val initial: Design = { revisions: List(started), cursor: 0, doc: emptyDoc, redo: List(), comments: List(), nextId: 1, turns: List() }

pure def shown(d: Design): Revision = d.revisions.nthOr(d.cursor, started)
pure def shownDoc(d: Design): Doc = d.doc

pure def hasScreen(doc: Doc, id: int): bool = doc.screens.some(s => s.id == id)
pure def hasElement(doc: Doc, id: int): bool = doc.elements.some(e => e.id == id)
pure def hasStory(doc: Doc, id: int): bool = doc.stories.some(s => s.id == id)
pure def hasStep(doc: Doc, id: int): bool = doc.stories.some(s => s.steps.some(p => p.id == id))

pure def withVersion(why: Why, doc: Doc, d: Design): Design =
  { ...d, revisions: d.revisions.append({ why: why, parent: d.cursor }), cursor: d.revisions.length(), doc: doc, redo: List() }

pure val pageValues = Set("p1", "p2")
```

### The cursor always points at a version, and the id counter starts at 1

```quint
pure def alwaysTheCursorIsAVersion(d: Design): bool =
  0 <= d.cursor and d.cursor < d.revisions.length() and d.nextId >= 1
```

### Every change is exactly one version, and no version is ever lost

A send, a direct edit, a story edit, a delete and a restore each add one
version after every other and make it the one shown; a new change also
empties Redo. Undo and Redo only move the cursor, and comments and a refused
turn add no version. No step removes or rewrites a version, so the versions
Redo would have brought back stay in Version history. Seeding a copy is the
one exception: it takes the place of the empty version the copy began with,
which nobody changed, so a copy's history begins at the copy ([Start a copy
of a design](#story-start-a-copy-of-a-design)).

```quint
pure val changes: Set[str] = Set(
  "applyTurn", "editText", "renameScreen", "moveScreen", "deleteScreen", "deleteElement",
  "saveStory", "deleteStory", "moveStory", "restore"
)

pure def addedOneVersion(before: Design, after: Design): bool =
  after.revisions.length() == before.revisions.length() + 1 and
  after.revisions == before.revisions.append(after.revisions.nthOr(before.revisions.length(), started)) and
  after.cursor == before.revisions.length() and after.redo.length() == 0

pure def stepEveryChangeIsExactlyOneVersion(before: Design, via: str, after: Design): bool =
  if (changes.contains(via)) addedOneVersion(before, after)
  else if (via == "seedFrom") before.revisions == List(started) and after.revisions == List(copied) and after.cursor == 0
  else after.revisions == before.revisions
```

### A link has both its ends, and every element is on a screen of its document

A link joins a step to an element; a step exists only inside its story, so
a link has both ends when its element is in the same document. This holds of
the document shown, so it held of every version's document when it was kept,
and Undo, Redo and Restore check it again of the document they bring back, so
they never show a broken link.

```quint
pure def whole(doc: Doc): bool =
  doc.elements.every(e => hasScreen(doc, e.screen)) and
  doc.stories.every(s => s.steps.every(p => p.links.every(e => hasElement(doc, e))))

pure def alwaysALinkHasBothEnds(d: Design): bool = whole(d.doc)
```

### Ids come only from the counter, which never goes back, so an id never changes and is never used again

Every screen, element, story and step has an id the design made, above 0 and
below the counter, in the document shown, and so in every version's document
when it was kept. Only a change that adds something moves the counter on, and
nothing moves it back, not Undo either. So a screen, element, story or step
in the document shown is one that was shown just before, or new, or, after
Undo, Redo or Restore, one whose id the counter had already given.

```quint
pure def idsBelow(doc: Doc, n: int): bool =
  doc.screens.every(s => 0 < s.id and s.id < n) and doc.elements.every(e => 0 < e.id and e.id < n) and
  doc.stories.every(s => 0 < s.id and s.id < n and s.steps.every(p => 0 < p.id and p.id < n))

pure def alwaysIdsComeFromTheCounter(d: Design): bool = idsBelow(d.doc, d.nextId)

pure val bringsBack: Set[str] = Set("undo", "redo", "restore")

pure def oldOrNew(before: Doc, after: Doc, n: int): bool =
  after.screens.every(s => s.id >= n or hasScreen(before, s.id)) and
  after.elements.every(e => e.id >= n or hasElement(before, e.id)) and
  after.stories.every(s => (s.id >= n or hasStory(before, s.id)) and s.steps.every(p => p.id >= n or hasStep(before, p.id)))

pure def stepIdsAreNeverUsedAgain(before: Design, via: str, after: Design): bool =
  after.nextId >= before.nextId and
  (if (bringsBack.contains(via)) idsBelow(after.doc, before.nextId)
   else oldOrNew(before.doc, after.doc, before.nextId))
```

### A change names what it keeps by id and gives what is new a placeholder, which the design turns into the next ids

A placeholder is a negative number: -1 becomes the counter's value, -2 the
one after it, and so on for as many new ids as the change says it has. An
element keeps its place in its screen's page, so the stored page and the ids
stay in step.

```quint
type Change = { doc: Doc, removed: Set[int], fresh: int, comments: Set[int], base: int }

pure def placeholder(id: int, fresh: int): bool = id < 0 and 0 - id <= fresh
pure def idOf(id: int, start: int): int = if (id < 0) start - id - 1 else id

pure def landed(doc: Doc, start: int): Doc = {
  screens: doc.screens.listMap(s => { ...s, id: idOf(s.id, start) }),
  elements: doc.elements.listMap(e => { id: idOf(e.id, start), screen: idOf(e.screen, start), inside: e.inside.listMap(w => idOf(w, start)) }),
  stories: doc.stories.listMap(s => { ...s, id: idOf(s.id, start),
    steps: s.steps.listMap(p => { ...p, id: idOf(p.id, start), links: p.links.listMap(e => idOf(e, start)) }) })
}

pure def idList(doc: Doc): List[int] =
  doc.screens.listMap(s => s.id).concat(doc.elements.listMap(e => e.id)).concat(doc.stories.listMap(s => s.id))
    .concat(doc.stories.foldl(noIds, (ids, s) => ids.concat(s.steps.listMap(p => p.id))))

pure val noIds: List[int] = List()
pure val noneSeen: Set[int] = Set()

pure def distinct(ids: List[int]): bool = ids.foldl(noneSeen, (seen, x) => seen.union(Set(x))).size() == ids.length()
```

### A turn lands only once, on the version it was made from, keeps every id it does not name as removed, and invents no id

A change names the version of the design it was made from. The design
refuses the whole change when that is no longer the version shown, because
someone edited, undid, redid or restored meanwhile, so a turn never replaces
work it did not see. It refuses it too when it drops an id it did not name as
removed, names an id the document does not have, links a step to an element
it does not have, puts an element on a screen it does not have, or uses an id
twice. Each turn lands or is refused at most once, so a turn delivered twice
changes the design once.

```quint
pure def knows(cur: Doc, c: Change): bool =
  c.doc.screens.every(s => placeholder(s.id, c.fresh) or hasScreen(cur, s.id)) and
  c.doc.elements.every(e => placeholder(e.id, c.fresh) or hasElement(cur, e.id)) and
  c.doc.stories.every(s => (placeholder(s.id, c.fresh) or hasStory(cur, s.id)) and
    s.steps.every(p => placeholder(p.id, c.fresh) or hasStep(cur, p.id)))

pure def keepsOrRemoves(cur: Doc, c: Change): bool =
  cur.screens.every(s => hasScreen(c.doc, s.id) or c.removed.contains(s.id)) and
  cur.elements.every(e => hasElement(c.doc, e.id) or c.removed.contains(e.id)) and
  cur.stories.every(s => (hasStory(c.doc, s.id) or c.removed.contains(s.id)) and
    s.steps.every(p => hasStep(c.doc, p.id) or c.removed.contains(p.id)))

pure def validChange(cur: Doc, c: Change): bool =
  c.fresh >= 0 and knows(cur, c) and keepsOrRemoves(cur, c) and whole(c.doc) and distinct(idList(c.doc))

pure def canApplyTurn(d: Design, turn: int, change: Change, by: Sender): bool =
  by == Chat and not(d.turns.includes(turn)) and change.base == d.cursor and validChange(shownDoc(d), change)

pure def applyTurn(d: Design, turn: int, change: Change, by: Sender): Design =
  { ...withVersion(Sent, landed(change.doc, d.nextId), d),
    nextId: d.nextId + change.fresh, turns: d.turns.append(turn),
    comments: d.comments.listMap(c => if (c.state == Open and change.comments.contains(c.id)) { ...c, state: Done, turn: turn } else c) }

pure def canRejectTurn(d: Design, turn: int, by: Sender): bool = by == Chat and not(d.turns.includes(turn))
pure def rejectTurn(d: Design, turn: int, by: Sender): Design = { ...d, turns: d.turns.append(turn) }

pure def sometimesTwoTurnsLanded(d: Design): bool = d.revisions.length() >= 3 and d.revisions.every(r => r.why == Started or r.why == Sent)
pure def sometimesATurnWasRefused(d: Design): bool = d.turns.length() > 0 and d.revisions.length() == 1

pure val turnValues = Set(1, 2)
pure val changeValues = Set(
  { doc: { screens: List({ id: -1, name: "Home", page: "p1" }),
      elements: List({ id: -2, screen: -1, inside: noIds }, { id: -3, screen: -1, inside: List(-2) }),
      stories: List({ id: -4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
        steps: List({ id: -5, text: "Choose a time", links: List(-3) }) }) },
    removed: Set(), fresh: 5, comments: Set(1), base: 0 },
  { doc: { screens: List({ id: 1, name: "Home", page: "p1" }, { id: -1, name: "Done", page: "p2" }),
      elements: List({ id: 2, screen: 1, inside: noIds }, { id: 3, screen: 1, inside: List(2) }, { id: -2, screen: -1, inside: noIds }),
      stories: List({ id: 4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
        steps: List({ id: 5, text: "Choose a time", links: List(3) }, { id: -3, text: "See it worked", links: List(-2) }) }) },
    removed: Set(), fresh: 3, comments: Set(1, 2), base: 1 },
  { doc: { screens: List({ id: 1, name: "Home", page: "p2" }), elements: List({ id: 2, screen: 1, inside: noIds }), stories: List() },
    removed: Set(3, 4, 5), fresh: 0, comments: Set(), base: 1 },
  { doc: { screens: List({ id: 1, name: "Home", page: "p2" }), elements: List({ id: 2, screen: 1, inside: noIds }), stories: List() },
    removed: Set(4, 5), fresh: 0, comments: Set(), base: 1 }
)
```

### A comment can ride a turn and be marked done when it lands

When a turn lands, each open comment its change names is marked done with
that turn; [A comment leaves the queue only when the turn that lands carries it or someone dismissed it](#a-comment-leaves-the-queue-only-when-the-turn-that-lands-carries-it-or-someone-dismissed-it)
says no other step does.

```quint
pure def sometimesACommentWasSentAndDone(d: Design): bool = d.comments.some(c => c.state == Done and c.turn > 0)

pure val eval_witness_sometimesACommentWasSentAndDone = (
  ("applyTurn", 1, { doc: { screens: List({ id: -1, name: "Home", page: "p1" }),
      elements: List({ id: -2, screen: -1, inside: noIds }, { id: -3, screen: -1, inside: List(-2) }),
      stories: List({ id: -4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
        steps: List({ id: -5, text: "Choose a time", links: List(-3) }) }) },
    removed: Set(), fresh: 5, comments: Set(1), base: 0 }, Chat),
  ("comment", 3, "Bigger", "ana", Person),
  ("applyTurn", 2, { doc: { screens: List({ id: 1, name: "Home", page: "p1" }, { id: -1, name: "Done", page: "p2" }),
      elements: List({ id: 2, screen: 1, inside: noIds }, { id: 3, screen: 1, inside: List(2) }, { id: -2, screen: -1, inside: noIds }),
      stories: List({ id: 4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
        steps: List({ id: 5, text: "Choose a time", links: List(3) }, { id: -3, text: "See it worked", links: List(-2) }) }) },
    removed: Set(), fresh: 3, comments: Set(1, 2), base: 1 }, Chat)
)
```

## Story: Edit the design by hand

> As a person designing an app, I want to change words, rename, move and
> delete screens myself, instantly and for free, so that small fixes never
> wait for a model.

Each direct edit is one version made without a model call. The page a screen
shows after an edit is worked out from the page before it; the design keeps
which page each screen shows.

### Edit text gives an element's screen its new page, keeping every element and link

```quint
pure def onScreenOf(doc: Doc, element: int, s: Screen): bool = doc.elements.some(e => e.id == element and e.screen == s.id)

pure def canEditText(d: Design, element: int, page: str, by: Sender): bool =
  by == Person and hasElement(shownDoc(d), element) and page != ""
pure def editText(d: Design, element: int, page: str, by: Sender): Design =
  val doc = shownDoc(d)
  withVersion(Edited, { ...doc, screens: doc.screens.listMap(s => if (onScreenOf(doc, element, s)) { ...s, page: page } else s) }, d)

pure val elementValues = Set(2, 3, 7)
```

### A screen can be renamed to a new name, and moved one place along the strip

A rename to the name the screen already has changes nothing and makes no
version.

```quint
pure def canRenameScreen(d: Design, screen: int, name: str, by: Sender): bool =
  by == Person and shownDoc(d).screens.some(s => s.id == screen and s.name != name) and name != ""
pure def renameScreen(d: Design, screen: int, name: str, by: Sender): Design =
  val doc = shownDoc(d)
  withVersion(Edited, { ...doc, screens: doc.screens.listMap(s => if (s.id == screen) { ...s, name: name } else s) }, d)

pure def neighbours(at: int, target: int, count: int): bool =
  0 <= at and at < count and 0 <= target and target < count and (target == at + 1 or target == at - 1)

pure val noScreen: Screen = { id: 0, name: "", page: "" }

pure def canMoveScreen(d: Design, at: int, target: int, by: Sender): bool =
  by == Person and neighbours(at, target, shownDoc(d).screens.length())
pure def moveScreen(d: Design, at: int, target: int, by: Sender): Design =
  val doc = shownDoc(d)
  val a = doc.screens.nthOr(at, noScreen)
  val b = doc.screens.nthOr(target, noScreen)
  withVersion(Edited, { ...doc, screens: doc.screens.listMap(s => if (s == a) b else if (s == b) a else s) }, d)

pure val screenValues = Set(1, 6)
pure val nameValues = Set("Start", "Home")
pure val atValues = Set(0, 1)
pure val targetValues = Set(0, 1)
```

### The person can move the second screen of a copied design to the front

```quint
pure def sometimesSecondScreenFirst(d: Design): bool =
  shown(d).why == Edited and d.doc.screens.length() == 2 and
  d.doc.screens.nthOr(0, noScreen).id == 2 and d.doc.screens.nthOr(1, noScreen).id == 1

pure val eval_witness_sometimesSecondScreenFirst = (
  ("seedFrom", { ...emptyDoc, screens: List({ id: 1, name: "Home", page: "p1" }, { id: 2, name: "Done", page: "p2" }) }, 5, Projects),
  ("moveScreen", 0, 1, Person)
)
```

## Story: Delete an element and its story follows

> As a person designing an app, I want deleting an element or a screen to take
> with it every link to it, any step left with no element and any story left
> with no step, so that my stories never point at something that is gone.

### What a delete empties goes in the same version: its links, a step whose every element is gone, and a story with no step left

A step that never had an element, after Save only, and a story that never had
a step, stay. Comments waiting on a deleted element stay in the queue, marked
in the composer as about a part that was removed.

```quint
pure def survives(doc: Doc, p: Step): bool = p.links.length() == 0 or p.links.some(e => hasElement(doc, e))
pure def tidyStory(doc: Doc, s: Story): Story =
  { ...s, steps: s.steps.select(p => survives(doc, p)).listMap(p => { ...p, links: p.links.select(e => hasElement(doc, e)) }) }
pure def tidied(doc: Doc): Doc =
  { ...doc, stories: doc.stories.select(s => s.steps.length() == 0 or s.steps.some(p => survives(doc, p))).listMap(s => tidyStory(doc, s)) }
```

### Deleting an element removes it and every element inside it, and its screen gets the page without them

```quint
pure def gone(e: Element, element: int): bool = e.id == element or e.inside.includes(element)

pure def canDeleteElement(d: Design, element: int, page: str, by: Sender): bool =
  by == Person and hasElement(shownDoc(d), element) and page != ""
pure def deleteElement(d: Design, element: int, page: str, by: Sender): Design =
  val doc = shownDoc(d)
  val left = { screens: doc.screens.listMap(s => if (onScreenOf(doc, element, s)) { ...s, page: page } else s),
    elements: doc.elements.select(e => not(gone(e, element))), stories: doc.stories }
  withVersion(Deleted, tidied(left), d)
```

### Deleting a screen removes it and every element on it

```quint
pure def canDeleteScreen(d: Design, screen: int, by: Sender): bool =
  by == Person and hasScreen(shownDoc(d), screen)
pure def deleteScreen(d: Design, screen: int, by: Sender): Design =
  val doc = shownDoc(d)
  val left = { screens: doc.screens.select(s => s.id != screen), elements: doc.elements.select(e => e.screen != screen), stories: doc.stories }
  withVersion(Deleted, tidied(left), d)

pure def sometimesADeleteTookAStoryWithIt(d: Design): bool =
  shown(d).why == Deleted and shownDoc(d).stories.length() == 0 and d.revisions.nthOr(shown(d).parent, started).why == Sent

pure val eval_witness_sometimesADeleteTookAStoryWithIt = (
  ("applyTurn", 1, { doc: { screens: List({ id: -1, name: "Home", page: "p1" }),
      elements: List({ id: -2, screen: -1, inside: noIds }, { id: -3, screen: -1, inside: List(-2) }),
      stories: List({ id: -4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
        steps: List({ id: -5, text: "Choose a time", links: List(-3) }) }) },
    removed: Set(), fresh: 5, comments: Set(1), base: 0 }, Chat),
  ("deleteElement", 2, "p2", Person)
)
```

## Story: Write a story by hand

> As a person designing an app, I want to add, edit, reorder and delete
> stories and their steps myself, and save a story without updating the
> design, so that I can say what the app is for even with no calls left.

Saving by hand keeps the story's steps' links as the person left them and
gives a new story or step its id from the counter. A story whose every step is
in the design is saved with a plain Save. A step is new until a send has put
it in the design, whatever elements the person linked it to, and a step with
no element is not in the design yet; when a step is either, Save only marks
the story "Design not updated yet", and a step with no element shows "Not in
the design yet". The mark stays through later saves by hand until a send
brings the story up to date: "Save and update design" is a send ([Change the design and its stories together](#story-change-the-design-and-its-stories-together)),
and a send's change says which stories it brought up to date.

### Saving a story by hand is one version, and marks it as ahead of the design while a step is new or not in the design yet

```quint
type StoryEdit = { story: Story, fresh: int }

pure def ownStep(cur: Doc, storyId: int, stepId: int): bool = cur.stories.some(s => s.id == storyId and s.steps.some(p => p.id == stepId))

pure def validStoryEdit(cur: Doc, edit: StoryEdit): bool =
  val st = edit.story
  edit.fresh >= 0 and st.title != "" and
  (placeholder(st.id, edit.fresh) or hasStory(cur, st.id)) and
  st.steps.every(p => (placeholder(p.id, edit.fresh) or ownStep(cur, st.id, p.id)) and p.links.every(e => hasElement(cur, e))) and
  distinct(List(st.id).concat(st.steps.listMap(p => p.id)))

pure def aheadOfTheDesign(cur: Doc, edit: StoryEdit): bool =
  cur.stories.some(s => s.id == edit.story.id and s.behind) or
  edit.story.steps.some(p => placeholder(p.id, edit.fresh) or p.links.length() == 0)

pure def landedStory(cur: Doc, edit: StoryEdit, start: int): Story =
  val st = edit.story
  { ...st, id: idOf(st.id, start), behind: aheadOfTheDesign(cur, edit), steps: st.steps.listMap(p => { ...p, id: idOf(p.id, start) }) }

pure def canSaveStory(d: Design, edit: StoryEdit, by: Sender): bool =
  by == Person and validStoryEdit(shownDoc(d), edit)
pure def saveStory(d: Design, edit: StoryEdit, by: Sender): Design =
  val doc = shownDoc(d)
  val st = landedStory(doc, edit, d.nextId)
  val stories = if (hasStory(doc, st.id)) doc.stories.listMap(s => if (s.id == st.id) st else s) else doc.stories.append(st)
  { ...withVersion(StoryEdited, { ...doc, stories: stories }, d), nextId: d.nextId + edit.fresh }

pure val editValues = Set(
  { story: { id: -1, title: "Pay", purpose: "As a diner I want to pay so that I can leave", behind: false,
      steps: List({ id: -2, text: "Pay", links: List(2) }) }, fresh: 2 },
  { story: { id: 4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
      steps: List({ id: 5, text: "Pick a time", links: List(3) }) }, fresh: 0 },
  { story: { id: 4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
      steps: List({ id: 5, text: "Pick a time", links: List(3) }, { id: -1, text: "Confirm", links: noIds }) }, fresh: 1 }
)

pure def sometimesAStoryIsAheadOfTheDesign(d: Design): bool =
  shownDoc(d).stories.some(s => s.behind and s.steps.some(p => p.links.length() == 0))

pure def sometimesALinkedNewStepIsAheadOfTheDesign(d: Design): bool =
  shown(d).why == StoryEdited and shownDoc(d).stories.some(s => s.behind and s.steps.length() > 0 and s.steps.every(p => p.links.length() > 0))

pure val eval_witness_sometimesALinkedNewStepIsAheadOfTheDesign = (
  ("applyTurn", 1, { doc: { screens: List({ id: -1, name: "Home", page: "p1" }),
      elements: List({ id: -2, screen: -1, inside: noIds }, { id: -3, screen: -1, inside: List(-2) }),
      stories: List({ id: -4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
        steps: List({ id: -5, text: "Choose a time", links: List(-3) }) }) },
    removed: Set(), fresh: 5, comments: Set(1), base: 0 }, Chat),
  ("saveStory", { story: { id: -1, title: "Pay", purpose: "As a diner I want to pay so that I can leave", behind: false,
      steps: List({ id: -2, text: "Pay", links: List(2) }) }, fresh: 2 }, Person)
)
```

### A story can be deleted, and moved one place in the list

```quint
pure val noStory: Story = { id: 0, title: "", purpose: "", behind: false, steps: List() }

pure def canDeleteStory(d: Design, story: int, by: Sender): bool = by == Person and hasStory(shownDoc(d), story)
pure def deleteStory(d: Design, story: int, by: Sender): Design =
  val doc = shownDoc(d)
  withVersion(StoryEdited, { ...doc, stories: doc.stories.select(s => s.id != story) }, d)

pure def canMoveStory(d: Design, at: int, target: int, by: Sender): bool =
  by == Person and neighbours(at, target, shownDoc(d).stories.length())
pure def moveStory(d: Design, at: int, target: int, by: Sender): Design =
  val doc = shownDoc(d)
  val a = doc.stories.nthOr(at, noStory)
  val b = doc.stories.nthOr(target, noStory)
  withVersion(StoryEdited, { ...doc, stories: doc.stories.listMap(s => if (s == a) b else if (s == b) a else s) }, d)

pure val storyValues = Set(4, 9)
```

## Story: Comment on an element

> As anyone who can see a project, I want to leave a comment on an element
> that waits in the composer until it is sent or removed, so that a change I
> ask for points at exactly the part I mean.

A comment names the element, its words, and who wrote it: the person, or the
name a visitor gave. It waits, open, through reloads and closed tabs. A
comment, and a comment reworded, says at most 2,000 characters, and the name
a visitor gives at most 60; longer words are refused where they come in.

### A comment is made on an element the document shows, with words and the name of who wrote it

A visitor who came by a link gives a name before their first comment, and
needs no account. At most 100 comments wait at once: while that many wait,
a new comment is refused until an editor sends or dismisses some, so no one
holding a link can make the design grow without end.

```quint
pure val mostWaiting = 100
pure def waitingComments(d: Design): int = d.comments.select(c => c.state == Open).length()

pure def canComment(d: Design, element: int, text: str, author: str, by: Sender): bool =
  (by == Person or by == Visitor) and hasElement(shownDoc(d), element) and text != "" and author != "" and
  waitingComments(d) < mostWaiting
pure def comment(d: Design, element: int, text: str, author: str, by: Sender): Design =
  { ...d, comments: d.comments.append({ id: d.comments.length() + 1, element: element, text: text, author: author,
    visitor: by == Visitor, state: Open, turn: 0 }) }

pure val textValues = Set("Bigger")
pure val authorValues = Set("ana", "Sam")
```

### An open comment can be reworded or dismissed

```quint
pure def waiting(d: Design, id: int): bool = d.comments.some(c => c.id == id and c.state == Open)

pure def canRewordComment(d: Design, id: int, text: str, by: Sender): bool = by == Person and waiting(d, id) and text != ""
pure def rewordComment(d: Design, id: int, text: str, by: Sender): Design =
  { ...d, comments: d.comments.listMap(c => if (c.id == id and c.state == Open) { ...c, text: text } else c) }

pure def canDismissComment(d: Design, id: int, by: Sender): bool = by == Person and waiting(d, id)
pure def dismissComment(d: Design, id: int, by: Sender): Design =
  { ...d, comments: d.comments.listMap(c => if (c.id == id and c.state == Open) { ...c, state: Dismissed } else c) }

pure val idValues = Set(1, 2)

pure def sometimesACommentWasDismissed(d: Design): bool = d.comments.some(c => c.state == Dismissed)
```

### A comment leaves the queue only when the turn that lands carries it or someone dismissed it

A comment marked done records the turn that landed with it. No comment is
ever removed, a deleted element leaves its comments waiting, and a done or
dismissed comment never changes again.

```quint
pure def lastTurn(d: Design): int = d.turns.nthOr(d.turns.length() - 1, 0)

pure def leftFairly(c: Comment, after: Design, via: str): bool =
  after.comments.some(a => a.id == c.id and
    (a.state == Open or (via == "applyTurn" and a.state == Done and a.turn == lastTurn(after)) or (via == "dismissComment" and a.state == Dismissed)))

pure def stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(before: Design, via: str, after: Design): bool =
  before.comments.every(c => if (c.state == Open) leftFairly(c, after, via) else after.comments.some(a => a == c))
```

## Story: Undo, redo and restore

> As a person designing an app, I want to take back the latest version, bring
> it back, and go back to any version, design and stories together, so that
> nothing I or another editor did is ever lost.

Undo is the project's, shared by its editors: it takes back the version
shown whoever made it, and Version history names who that was. Undo, Redo and
Restore never call a model and never cost a call. Each is given the document
kept for the version it brings back, and shows it only when its links have
both ends and its ids came from the counter. The workspace sends the
revision and count it showed. If another editor has changed either since,
the server refuses the stale action before moving the cursor.

### Undo shows the version the shown one was made from, and Redo brings back the one undone last

```quint
pure def parentOf(d: Design): int = shown(d).parent
pure def topOfRedo(d: Design): int = d.redo.nthOr(d.redo.length() - 1, -1)

pure def showable(d: Design, doc: Doc): bool = whole(doc) and idsBelow(doc, d.nextId)

pure def canUndo(d: Design, doc: Doc, by: Sender): bool =
  by == Person and 0 <= parentOf(d) and parentOf(d) < d.revisions.length() and showable(d, doc)
pure def undo(d: Design, doc: Doc, by: Sender): Design = { ...d, cursor: parentOf(d), doc: doc, redo: d.redo.append(d.cursor) }

pure def canRedo(d: Design, doc: Doc, by: Sender): bool =
  by == Person and d.redo.length() > 0 and 0 <= topOfRedo(d) and topOfRedo(d) < d.revisions.length() and showable(d, doc)
pure def redo(d: Design, doc: Doc, by: Sender): Design = { ...d, cursor: topOfRedo(d), doc: doc, redo: d.redo.removeAt(d.redo.length() - 1) }

pure val docValues = Set(
  emptyDoc,
  { screens: List({ id: 1, name: "Home", page: "p1" }),
    elements: List({ id: 2, screen: 1, inside: noIds }, { id: 3, screen: 1, inside: List(2) }),
    stories: List({ id: 4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
      steps: List({ id: 5, text: "Choose a time", links: List(3) }) }) },
  { screens: List(), elements: List(),
    stories: List({ id: 4, title: "Book a table", purpose: "As a diner I want a table so that I can eat", behind: false,
      steps: List({ id: 5, text: "Choose a time", links: List(3) }) }) }
)

pure def sometimesUndoneAndRedoable(d: Design): bool = d.redo.length() > 0 and d.revisions.length() >= 3
```

### Undoing and then redoing a version gives back exactly the design there was

Given the document it showed, Redo after Undo gives back the design as it was
before the Undo.

```quint
pure def lawUndoThenRedoGivesBackTheSameDesign(d: Design, doc: Doc): bool =
  (canUndo(d, doc, Person) and showable(d, d.doc)) implies
    (canRedo(undo(d, doc, Person), d.doc, Person) and redo(undo(d, doc, Person), d.doc, Person) == d)
```

### A restore is a new version holding an earlier version's document, so it loses nothing and Undo takes it back

A restore of a version whose document is the one shown changes nothing and
makes no version. Its line names the version it brought back by that
version's own line ("went back to the version that made the shop"), never
by a number Version history does not show.

```quint
pure def canRestore(d: Design, revision: int, doc: Doc, by: Sender): bool =
  by == Person and 0 <= revision and revision < d.revisions.length() and revision != d.cursor and
  doc != d.doc and showable(d, doc)
pure def restore(d: Design, revision: int, doc: Doc, by: Sender): Design = withVersion(Restored, doc, d)

pure val revisionValues = Set(0, 1)

pure def sometimesRestored(d: Design): bool = shown(d).why == Restored and d.revisions.length() >= 3
```

## Story: Start a copy of a design

> As a person duplicating a project, I want the copy to start from the design
> and stories as they are now, with no earlier versions, so that the copy is
> mine to change without touching the original.

### A copy is seeded once, into a design nobody has changed, as a version Undo cannot take back

The copy's history holds the copy and nothing before it. The copy keeps the
ids it was given, and its counter starts past all of
them, so the copy's own new ids are never ones it already has.

```quint
pure def canSeedFrom(d: Design, copy: Doc, counter: int, by: Sender): bool =
  by == Projects and d.revisions == List(started) and d.nextId == 1 and counter >= 1 and idsBelow(copy, counter) and whole(copy) and
  distinct(idList(copy))
pure def seedFrom(d: Design, copy: Doc, counter: int, by: Sender): Design =
  { ...d, revisions: List(copied), cursor: 0, doc: copy, redo: List(), nextId: counter }

pure val copyValues = Set(
  { screens: List({ id: 1, name: "Home", page: "p1" }), elements: List({ id: 2, screen: 1, inside: noIds }),
    stories: List({ id: 3, title: "Look around", purpose: "", behind: false, steps: List({ id: 4, text: "See the start", links: List(2) }) }) },
  { screens: List({ id: 1, name: "Home", page: "p1" }), elements: List({ id: 2, screen: 1, inside: noIds }, { id: 2, screen: 1, inside: noIds }),
    stories: List() }
)
pure val counterValues = Set(5)

pure def sometimesCopied(d: Design): bool = shown(d).why == Copied
```

## Story: Reach the design from the web

> As the web app, I want the design's reads and edits as tools, so that every
> screen of a project reads and changes the one document through the same
> checks.

### The design offers its reads and direct edits as tools

Reading the document shown and its screens needs only access to the
project, and a comment needs Comment, which everyone who can see the
project holds, a visitor with the link included; a visitor sees only the
comments tied to their private browser key for this link, and no one's
account. Their name is for display. A missing key grants no comment history
and cannot authorize a comment. Older comments without a key remain available
to the project owner but cannot be claimed by giving the same name.
Version history, an earlier version's screens and a download of the design
need Build, as every change to the document does. A download can name a
specific revision. It includes that document and its rendered screens
without moving the cursor. A chat turn's change
comes from the chat as one change, or as the turn's refusal when that
change was refused, and the design tells the chat the version it landed as.

```quint
import tool as T from "../kinds/tool"
import wire as W from "../kinds/wire"

pure def visitorComments(comments: List[Comment], owned: List[int]): List[Comment] =
  comments.select(c => c.visitor and owned.includes(c.id))

pure val acceptProjectsDuplicateDesign: W::Wire = {
  name: "projectsDuplicateDesign", side: W::Accept, from: "projects",
  after: Set("duplicate"), to: "design",
  does: "seedFrom", as: "Projects", onRefused: W::Drop, machine: reflected
}

pure val acceptChatApplyDesign: W::Wire = {
  name: "chatApplyDesign", side: W::Accept, from: "chat",
  after: Set("answer"), to: "design",
  does: "applyTurn", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val acceptChatRejectDesign: W::Wire = {
  name: "chatRejectDesign", side: W::Accept, from: "chat",
  after: Set("answer"), to: "design",
  does: "rejectTurn", as: "Chat", onRefused: W::Absorb, machine: reflected
}
pure val emitDesignSettleChat: W::Wire = {
  name: "designSettleChat", side: W::Emit, from: "design",
  after: Set("applyTurn", "rejectTurn"), to: "chat",
  does: "land", as: "Design", onRefused: W::Drop, machine: reflected
}

pure val toolReadDocument: T::Tool = {
  name: "readDocument", fullName: "design_readDocument", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolReadScreen: T::Tool = {
  name: "readScreen", fullName: "design_readScreen", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolReadVersion: T::Tool = {
  name: "readVersion", fullName: "design_readVersion", does: T::Reads, as: Set(),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolReadHistory: T::Tool = {
  name: "readHistory", fullName: "design_readHistory", does: T::Reads, as: Set(),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolDownload: T::Tool = {
  name: "download", fullName: "design_download", does: T::Reads, as: Set(),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolEditText: T::Tool = {
  name: "editText", fullName: "design_editText", does: T::Sends("editText"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolRenameScreen: T::Tool = {
  name: "renameScreen", fullName: "design_renameScreen", does: T::Sends("renameScreen"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolMoveScreen: T::Tool = {
  name: "moveScreen", fullName: "design_moveScreen", does: T::Sends("moveScreen"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolDeleteScreen: T::Tool = {
  name: "deleteScreen", fullName: "design_deleteScreen", does: T::Sends("deleteScreen"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolDeleteElement: T::Tool = {
  name: "deleteElement", fullName: "design_deleteElement", does: T::Sends("deleteElement"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolSaveStory: T::Tool = {
  name: "saveStory", fullName: "design_saveStory", does: T::Sends("saveStory"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolDeleteStory: T::Tool = {
  name: "deleteStory", fullName: "design_deleteStory", does: T::Sends("deleteStory"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolMoveStory: T::Tool = {
  name: "moveStory", fullName: "design_moveStory", does: T::Sends("moveStory"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolComment: T::Tool = {
  name: "comment", fullName: "design_comment", does: T::Sends("comment"), as: Set("Person", "Visitor"),
  needs: "Comment", surfaces: Set(T::Web), machine: reflected
}
pure val toolRewordComment: T::Tool = {
  name: "rewordComment", fullName: "design_rewordComment", does: T::Sends("rewordComment"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolDismissComment: T::Tool = {
  name: "dismissComment", fullName: "design_dismissComment", does: T::Sends("dismissComment"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolUndo: T::Tool = {
  name: "undo", fullName: "design_undo", does: T::Sends("undo"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolRedo: T::Tool = {
  name: "redo", fullName: "design_redo", does: T::Sends("redo"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
pure val toolRestore: T::Tool = {
  name: "restore", fullName: "design_restore", does: T::Sends("restore"), as: Set("Person"),
  needs: "Build", surfaces: Set(T::Web), machine: reflected
}
```
