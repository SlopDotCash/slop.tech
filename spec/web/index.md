# Web

What a person sees in the browser: Home with its one prompt box, Sign in,
the grid of projects, and a project with its Design, Stories and App tabs.
There is no sidebar: one top bar on every signed-in page, with the logo back
to Projects and the account menu. The rules of the projects themselves are in
[Projects](../projects/); who may do what is in [Identity](../identity/).
Why: [PRD, Product map](../product/prd.md#product-map) and
[Projects](../product/prd.md#projects).

## Story: Find and manage my projects

> As a person who designs apps, I want my projects in one grid, newest
> first, with what I may do to each in its menu, so that I find my work at a
> glance and keep it in order.

Projects is the first page after sign-in. New project needs a name or a
prompt and nothing else; a card's menu renames or deletes its project;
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
type Web = { kept: str, making: str }

pure val initial: Web = { kept: "", making: "" }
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

### New project needs a name or a prompt, and a project made from a prompt says so

```quint
pure def enoughToStart(name: str, prompt: str): bool = name != "" or prompt != ""

pure def originOf(prompt: str): P::Origin = if (prompt == "") P::Named else P::Prompted
```

### A prompt typed on Home is kept until it makes a project or the person lets it go

Typing another prompt before it starts a project replaces it.

```quint
pure val promptValues = Set("", "A booking page for my yoga studio")
pure val projectValues = Set("", "prj_1")

pure def canKeepPrompt(w: Web, prompt: str): bool = prompt != "" and w.making == ""
pure def keepPrompt(w: Web, prompt: str): Web = { ...w, kept: prompt }

pure def canDropKept(w: Web): bool = w.kept != ""
pure def dropKept(w: Web): Web = { kept: "", making: "" }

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
pure def madeFromKept(w: Web): Web = { kept: "", making: "" }

pure def alwaysMakingHasItsPrompt(w: Web): bool = w.making != "" implies w.kept != ""

pure def stepOneProjectPerPrompt(before: Web, via: str, after: Web): bool =
  (before.making != "" and after.making != before.making) implies (via == "madeFromKept" or via == "dropKept")

pure def sometimesMakingFromKept(w: Web): bool = w.making != ""
```
