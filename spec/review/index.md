# Prototype and client review

One prototype under review: its versions, the share link a client opens, the
comments reviewers leave and the verdicts they give. Reviewers are told
apart by a number; comments and replies are counted, not listed, and the
spot a comment is pinned to is left to the page.
Why: [PRD, Prototype and client review](../product/prd.md#prototype-and-client-review).

## Story: Share a prototype with a client

> As a builder, I want to send a client one link to the newest version of my
> prototype, with no account to create, so that their feedback starts the
> moment they open it.

On screen the share link is the client link. The builder shares a checked
prototype from this project. The server binds the link to its published
thread, revision and review version. A private preview URL never goes to
the client. The isolated tenant host serves the checked files only while
the publication is current, the link is open and the project and organization
allow previews. Stopping sharing ends access to both feedback and files.
Turning sharing on again creates a new link.

The builder can set a password before creating the link. The invitation
never includes the password. A protected link admits a visitor only after
the server checks the password, including for returning visitors and signed-in
members. Before then it reveals no project or discussion, issues no file
grant, accepts no feedback and counts no visit. A short-lived permission
belongs to the visitor's browser and that one publication. The isolated
tenant host validates signed, short-lived grants for protected files on
every request. Changing the expiry keeps the password. Replacing the link
requires choosing its protection again. The password never enters the
project, notifications, URLs or browser storage. Limit guesses per link.

If permission expires while posting feedback, hide the preview and ask
for the password again in place. Keep unsent comments, replies and pins
in this tab only for the same visitor, link and version. Compare an opaque
visitor key scoped to this link after unlocking. Never replay feedback
or a verdict after the visitor unlocks the review.

If the review cannot load, offer another attempt on the same page. Keep a
closed or expired link distinct from a temporary failure.

When a builder opens a saved Design review, its thread and revision select
one checked preview. Every supplied selector must match. An unqualified
review opens the active share or, when sharing is off, the newest preview.
An old, ambiguous or malformed selection cannot open or share a different
version. Offer a link to the current review or, if no preview exists, to
the editor. A shared version stays pinned until the builder stops sharing.
Confirm a sharing change only after the server returns its receipt.
Before offering Copy or Reply, verify the current board against the public
route, including its project, link, thread, revision and expiry. Checking
does not count as a visit. If publication is incomplete, keep Stop available
and let the builder check again. A late result for a previous link cannot
authorize the new link.

Selecting a different checked revision for sharing publishes a fresh
version even before it reaches the main branch. It starts with no verdicts.
Sharing the same revision again keeps the existing version and verdicts.
An unrelated merge never replaces the prototype that a client is reviewing.
For a comment sent to an agent, the merge receipt must match both the
thread and the checked revision before that fix appears as resolved.

### A prototype has a newest version, a share link, named reviewers, comments and verdicts

A verdict counts for the newest version, which is the one the link opens.

The builder is a member who may build in the project (an Owner, an Admin or
a Developer, [Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else));
a Billing member only reads; a Reviewer reaches only the share link. The
reviewer here is the client who opens the share link, who needs no account
and is no member. Anyone admitted to the link opens it, a signed-in member too; only
an opening tells the two apart.

```quint
type Actor = Builder | Agent | Reviewer | Platform
type Expiry = NoExpiry | ExpiresLater | Expired
type Feedback = Commented | Replied | Approved | ChangesWanted
type Review = { version: int, linkOn: bool, expiry: Expiry, reviewers: Set[int], subscribers: Set[int], seen: int -> int, openComments: int, sentComments: int, resolvedComments: int, replies: int, approvedBy: Set[int], changesBy: Set[int], views: int }
type Notice = TellReviewers({ resolved: int, version: int }) | TellBuilder({ what: Feedback, version: int })
type Outcome = { state: Review, out: List[Notice] }

pure val initial: Review = { version: 1, linkOn: false, expiry: NoExpiry, reviewers: Set(), subscribers: Set(), seen: Map(), openComments: 0, sentComments: 0, resolvedComments: 0, replies: 0, approvedBy: Set(), changesBy: Set(), views: 0 }

pure val whoValues = Set(1, 2)
pure val onVersionValues = Set(1, 2, 3)
```

### An agent publishes a new version, which resolves the comments whose threads merged into it

```quint
pure def canPublish(r: Review, merged: int, by: Actor): bool =
  by == Agent and 0 <= merged and merged <= r.sentComments
pure def publish(r: Review, merged: int, by: Actor): Outcome = {
  state: { ...r, version: r.version + 1, sentComments: r.sentComments - merged, resolvedComments: r.resolvedComments + merged, approvedBy: Set(), changesBy: Set() },
  out: if (r.subscribers.size() > 0) List(TellReviewers({ resolved: merged, version: r.version + 1 })) else List()
}
```

### No version is overwritten: the version number goes up one at a time and never back

```quint
pure def stepVersionsAreKept(before: Review, after: Review): bool =
  after.version == before.version or after.version == before.version + 1
```

### The builder turns the share link on and off

```quint
pure def canShare(r: Review, by: Actor): bool = by == Builder and not(r.linkOn)
pure def share(r: Review, by: Actor): Review = { ...r, linkOn: true }

pure def canStopSharing(r: Review, by: Actor): bool = by == Builder and r.linkOn
pure def stopSharing(r: Review, by: Actor): Review = { ...r, linkOn: false }
```

### The link has no expiry unless the builder sets one, and opens only while it is on and has not expired

Setting an expiry again replaces the old one, and renews a link that has
expired. Clearing it means the link no longer expires.

```quint
pure def canSetExpiry(r: Review, by: Actor): bool = by == Builder
pure def setExpiry(r: Review, by: Actor): Review = { ...r, expiry: ExpiresLater }

pure def canClearExpiry(r: Review, by: Actor): bool = by == Builder and r.expiry != NoExpiry
pure def clearExpiry(r: Review, by: Actor): Review = { ...r, expiry: NoExpiry }

pure def canExpire(r: Review): bool = r.expiry == ExpiresLater
pure def expire(r: Review): Review = { ...r, expiry: Expired }

pure def linkOpens(r: Review): bool = r.linkOn and r.expiry != Expired

pure def stepNoExpiryNeverExpires(before: Review, after: Review): bool =
  before.expiry == NoExpiry implies after.expiry != Expired
```

### The link counts how often it was opened by people who are not signed-in members of the organization; a builder's Preview is not counted

On screen this count is the views in the link settings. Each opening of the
link while it opens adds one, unless the person opening it is signed in as a
member of the organization, whatever their role. A builder's Preview does not
open the link and is not counted. Giving a name, adding an email, a comment, a
reply or a verdict is no new opening. The count never goes down: turning the
link off, setting or clearing an expiry and a new version keep it.

```quint
pure def stepViewsCountOutsideOpenings(before: Review, after: Review): bool =
  after.views == before.views or (after.views == before.views + 1 and linkOpens(before))

pure def sometimesLinkViewed(r: Review): bool = r.views > 0
```

### A reviewer comments, replies or gives a verdict only after giving a name, with no account

An unprotected link opens to anyone while it is on and has not expired.
A protected link requires its password before opening. A name is asked before a reviewer's first comment, reply or
verdict, and is all that is asked; an email is optional. From then on the
prototype knows that reviewer by their number, and only a reviewer it knows
comments, replies or gives a verdict. A reviewer is known by the browser that
gave the name. The same name typed in another browser is a new reviewer.
Each browser gives a name once for the project. A named
reviewer without an email may add one at any time while the link opens;
adding it is not a visit. Only a reviewer who gave a name has given an email.
The server identifies each browser through a host-only, HTTP-only cookie.
An opening or submission cannot select a reviewer number, a member role or
another project. The page receives the prototype, comment pins and replies,
and that browser's own name, verdict and email preference. Contact addresses
stay private.
Each shared project accepts up to 512 named reviewers and 256 KiB of
UTF-8 encoded discussion data. At capacity it refuses additions without
losing earlier feedback. Retrying a request reuses its receipt and
reads the current discussion only while that publication is still open.

```quint
pure def canJoinReview(r: Review, who: int, withName: bool, by: Actor): bool =
  by == Reviewer and linkOpens(r) and withName and not(r.reviewers.contains(who))
pure def joinReview(r: Review, who: int, withName: bool, withEmail: bool, by: Actor): Review =
  { ...r, reviewers: r.reviewers.union(Set(who)),
    subscribers: if (withEmail) r.subscribers.union(Set(who)) else r.subscribers,
    seen: r.seen.put(who, r.version) }

pure def gaveName(r: Review, who: int): bool = r.reviewers.contains(who)

pure def canAddEmail(r: Review, who: int, by: Actor): bool =
  by == Reviewer and linkOpens(r) and gaveName(r, who) and not(r.subscribers.contains(who))
pure def addEmail(r: Review, who: int, by: Actor): Review =
  { ...r, subscribers: r.subscribers.union(Set(who)) }

pure def alwaysSubscribersAreReviewers(r: Review): bool = r.subscribers.subseteq(r.reviewers)
```

### A reviewer can stop version emails even after the client link closes

A named reviewer can stop their own emails on the review page. Each version
email also has a private link that asks for confirmation. Opening that link
changes nothing and reveals no project or reviewer details. Confirming works
without an account, even after sharing stops or expires. It removes only that
subscription and its address. The reviewer's name, comments and verdict stay.
While the client link opens, the reviewer may subscribe again. An old email
cannot stop a later subscription.

```quint
pure def canStopEmail(r: Review, who: int, by: Actor): bool =
  by == Reviewer and r.subscribers.contains(who)
pure def stopEmail(r: Review, who: int, by: Actor): Review =
  { ...r, subscribers: r.subscribers.exclude(Set(who)) }

pure val eval_witness_canStopEmail = (
  ("share", Builder), ("joinReview", 1, true, true, Reviewer),
  ("stopSharing", Builder), ("stopEmail", 1, Reviewer))
```

### The first version is number one, and nothing is counted below zero

```quint
pure def alwaysCountsMakeSense(r: Review): bool =
  r.version >= 1 and r.openComments >= 0 and r.sentComments >= 0 and
  r.resolvedComments >= 0 and r.replies >= 0 and r.views >= 0
```

### A client can be in through the link, and a link a client used can expire

```quint
pure def sometimesClientIsIn(r: Review): bool = linkOpens(r) and r.reviewers.size() > 0
pure def sometimesLinkExpired(r: Review): bool =
  r.linkOn and r.expiry == Expired and r.reviewers.size() > 0
```

## Story: Comment and approve as a client

> As a client, I want to pin comments on the prototype and say whether a
> version is approved, so that the builder knows exactly what to change and
> when I am happy.

On screen the verdicts read Looks good and Needs changes. A reviewer changes
theirs with Change my verdict, and the builder closes a comment without a
change with No change needed. Design shows the shared prototype with
builder controls. Reply as a reviewer opens the client link.

Clients can leave a general comment or pin it to a spot. Show a pin only
on the version where it was placed. Earlier feedback stays in the discussion
with its original version, without covering the current preview.

Starting a pin focuses the preview. Click a spot, or use the arrow keys
to move by five percent of the preview and Shift with an arrow to move
by one percent. Announce the position. Enter or Space places the pin and
Escape cancels. Either returns to the unsent comment. Selecting another
version cancels placement without moving the draft onto that version.
Only Post sends a comment. Keep the draft and pin when a submission fails.
If the review refuses feedback, offer to check the current review in a
new tab so the reviewer keeps their draft. If delivery is uncertain, offer
to retry. The same comment on the same version and spot, or the same
reply to the same thread, reuses its request identifier until confirmed.
Changing the displayed version does not change which thread a reply answers.
A later, intentional repeat gets its own identifier.

When a builder sends a comment on a shared preview to an agent, verify
the selected preview's source thread, commit and version against the
current binding before starting work. Confirm only a valid new thread
with the matching review version. If the reply is lost or invalid, the
same builder can retry that comment on the same project and reviewed
revision with the original request identifier, even after leaving and
returning in the same session. Stay on the current page if the builder
has left or the selected comment or preview has changed.
On reopening Design, the builder can open a sent
comment's saved thread without sending it again or resolving the comment.
The public review never includes that thread identifier or a link to Chat.

### Only a reviewer who gave a name comments

```quint
pure def canComment(r: Review, who: int, by: Actor): bool =
  by == Reviewer and linkOpens(r) and gaveName(r, who)
pure def comment(r: Review, who: int, by: Actor): Outcome =
  { state: { ...r, openComments: r.openComments + 1 }, out: List(TellBuilder({ what: Commented, version: r.version })) }

pure def commentsMade(r: Review): int = r.openComments + r.sentComments + r.resolvedComments
```

### A named reviewer replies to a comment

```quint
pure def canReply(r: Review, who: int, by: Actor): bool =
  by == Reviewer and linkOpens(r) and gaveName(r, who) and commentsMade(r) > 0
pure def reply(r: Review, who: int, by: Actor): Outcome =
  { state: { ...r, replies: r.replies + 1 }, out: List(TellBuilder({ what: Replied, version: r.version })) }

pure def alwaysRepliesAnswerComments(r: Review): bool = r.replies > 0 implies commentsMade(r) > 0
```

### The builder sends an open comment to an agent as a thread

The builder can send feedback on the reviewed version. The new thread
starts from that exact checked commit, even if the preview has not reached
main. Chat checks the source branch before ordering work and checks the
commit again before writing on its own new branch. If the reviewed branch
is gone or has moved, ask for a new review. Never substitute an unrelated
version. Earlier comments stay available to read and resolve.

```quint
pure def canSendToAgent(r: Review, by: Actor): bool = by == Builder and r.openComments > 0
pure def sendToAgent(r: Review, by: Actor): Review =
  { ...r, openComments: r.openComments - 1, sentComments: r.sentComments + 1 }
```

### A comment whose agent thread closes without merging is open again

A thread closes without merging when the person closes it
([Chat](../chat/index.md#the-person-can-close-a-thread-without-merging-it-and-everything-under-it-stops))
or drops it from its goal ([Swarm](../swarm/index.md#story-give-a-goal-and-let-it-run)),
whether it was working, retrying, waiting on them or ready for review. Steering
the thread back to work does not close it, and the comment stays with the
agent. VibeCloud takes it back from the agent when the thread closes, with no
new version and no notice. The builder can then send it to an agent again or mark
it as needing no change, and the version can be approved.

```quint
pure def canReturnToOpen(r: Review, by: Actor): bool = by == Platform and r.sentComments > 0
pure def returnToOpen(r: Review, by: Actor): Review =
  { ...r, sentComments: r.sentComments - 1, openComments: r.openComments + 1 }

pure val eval_witness_canApprove =
  (("share", Builder), ("joinReview", 1, true, false, Reviewer), ("comment", 1, Reviewer), ("sendToAgent", Builder), ("returnToOpen", Platform), ("markNoChangeNeeded", Builder), ("approve", 1, 1, Reviewer))
```

### Each named reviewer holds at most one verdict on the newest version, approved or changes wanted, and may change it

A verdict names the version it is for, and is refused once a newer one is
out: a reviewer still looking at the old version cannot approve the new one
unseen. Nobody is counted under both verdicts, and everyone counted gave a
name. A reviewer who already gave a verdict on the newest version does not
give a second one; they change theirs to the other, which moves them from
one to the other and tells the builder once, as a new verdict does. Nobody
changes another reviewer's verdict.

```quint
pure def gaveVerdict(r: Review, who: int): bool = r.approvedBy.contains(who) or r.changesBy.contains(who)

pure def mayGiveVerdict(r: Review, who: int, onVersion: int): bool =
  linkOpens(r) and gaveName(r, who) and onVersion == r.version and
  not(gaveVerdict(r, who))

pure def canApprove(r: Review, who: int, onVersion: int, by: Actor): bool =
  by == Reviewer and mayGiveVerdict(r, who, onVersion)
pure def approve(r: Review, who: int, onVersion: int, by: Actor): Outcome =
  { state: { ...r, approvedBy: r.approvedBy.union(Set(who)) }, out: List(TellBuilder({ what: Approved, version: r.version })) }

pure def canWantChanges(r: Review, who: int, onVersion: int, by: Actor): bool =
  by == Reviewer and mayGiveVerdict(r, who, onVersion)
pure def wantChanges(r: Review, who: int, onVersion: int, by: Actor): Outcome =
  { state: { ...r, changesBy: r.changesBy.union(Set(who)) }, out: List(TellBuilder({ what: ChangesWanted, version: r.version })) }

pure def canChangeVerdict(r: Review, who: int, onVersion: int, by: Actor): bool =
  by == Reviewer and linkOpens(r) and onVersion == r.version and gaveVerdict(r, who)
pure def changeVerdict(r: Review, who: int, onVersion: int, by: Actor): Outcome =
  if (r.approvedBy.contains(who))
    { state: { ...r, approvedBy: r.approvedBy.exclude(Set(who)), changesBy: r.changesBy.union(Set(who)) }, out: List(TellBuilder({ what: ChangesWanted, version: r.version })) }
  else
    { state: { ...r, approvedBy: r.approvedBy.union(Set(who)), changesBy: r.changesBy.exclude(Set(who)) }, out: List(TellBuilder({ what: Approved, version: r.version })) }

pure val eval_witness_canChangeVerdict =
  (("share", Builder), ("joinReview", 1, true, false, Reviewer), ("comment", 1, Reviewer), ("wantChanges", 1, 1, Reviewer), ("markNoChangeNeeded", Builder), ("changeVerdict", 1, 1, Reviewer))

pure def alwaysOneVerdictEach(r: Review): bool =
  r.approvedBy.subseteq(r.reviewers) and r.changesBy.subseteq(r.reviewers) and
  r.approvedBy.forall(w => not(r.changesBy.contains(w)))
```

### Nobody opens, comes back, adds an email, comments, replies or gives a verdict through a link that is off or expired

```quint
pure def stepClosedLinkLetsNothingIn(before: Review, after: Review): bool =
  not(linkOpens(before)) implies
    (after.reviewers.subseteq(before.reviewers) and after.subscribers.subseteq(before.subscribers) and
     after.seen == before.seen and commentsMade(after) == commentsMade(before) and
     after.replies == before.replies and after.views == before.views and
     after.approvedBy.subseteq(before.approvedBy) and after.changesBy.subseteq(before.changesBy))
```

### Verdicts belong to a version: a new version starts with none, and otherwise a verdict is taken back only by its reviewer changing it to the other

When one reviewer changes their verdict, theirs moves to the other and every
other verdict stands.

```quint
pure def stepNewVersionHasNoVerdicts(before: Review, after: Review): bool =
  after.version > before.version implies (after.approvedBy.size() == 0 and after.changesBy.size() == 0)

pure def sameBut(a: Set[int], b: Set[int], w: int): bool =
  a.forall(x => x == w or b.contains(x)) and b.forall(x => x == w or a.contains(x))

pure def movedVerdict(before: Review, after: Review, w: int): bool =
  sameBut(before.approvedBy, after.approvedBy, w) and sameBut(before.changesBy, after.changesBy, w) and
  ((before.approvedBy.contains(w) and not(after.approvedBy.contains(w)) and after.changesBy.contains(w)) or
   (before.changesBy.contains(w) and not(after.changesBy.contains(w)) and after.approvedBy.contains(w)))

pure def stepVerdictsStandUntilNewVersion(before: Review, after: Review): bool =
  (not(before.approvedBy.subseteq(after.approvedBy)) or not(before.changesBy.subseteq(after.changesBy))) implies
    (after.version > before.version or before.reviewers.exists(w => movedVerdict(before, after, w)))
```

### A comment is resolved by a new version after it was sent to an agent, or by the builder marking it as needing no change, and no comment is ever lost

The builder marks an open comment, one not with an agent, as needing no
change, and it is resolved at once, with no new version and no notice.
There is no other way to resolve one. Comments are counted for the
prototype, not for each version, so one left on an older version is still
unresolved on the newest.

```quint
pure def canMarkNoChangeNeeded(r: Review, by: Actor): bool = by == Builder and r.openComments > 0
pure def markNoChangeNeeded(r: Review, by: Actor): Review =
  { ...r, openComments: r.openComments - 1, resolvedComments: r.resolvedComments + 1 }

pure def stepResolvedByVersionOrNoChange(before: Review, after: Review): bool =
  after.resolvedComments > before.resolvedComments implies
    ((after.version > before.version and after.resolvedComments - before.resolvedComments <= before.sentComments) or
     (after.version == before.version and after.resolvedComments == before.resolvedComments + 1 and
      after.openComments == before.openComments - 1))

pure def stepCommentsAreKept(before: Review, after: Review): bool =
  commentsMade(after) >= commentsMade(before) and after.resolvedComments >= before.resolvedComments
```

### A reviewer who gave an email is told of every new version and how many comments it resolved, and nobody else is told

One notice goes to current subscribers. When nobody subscribes there is
none. Before sending a queued notice or retrying delivery, check that its
original subscription is still active.

```quint
pure def newVersionNotices(before: Review, after: Review): List[Notice] =
  if (after.version > before.version and before.subscribers.size() > 0)
    List(TellReviewers({ resolved: after.resolvedComments - before.resolvedComments, version: after.version }))
  else List()
```

### Each comment, reply and verdict tells the builder once, and nothing else does

The notice says what happened and on which version. It goes to every member
who may build in the project, on their paired channels and within their quiet
hours. A notice that falls in quiet hours arrives when they end. For email,
keep a private reference to each eligible membership and its verified address
when feedback arrives. Before each send or retry, confirm that the same
membership still belongs to that person, still has permission to build and
still has that verified address. Skip an unconfirmed recipient without
adding new recipients. A step leaves no notice but this one and the one for
a new version.

```quint
pure def feedbackNotices(before: Review, after: Review): List[Notice] =
  if (commentsMade(after) > commentsMade(before)) List(TellBuilder({ what: Commented, version: after.version }))
  else if (after.replies > before.replies) List(TellBuilder({ what: Replied, version: after.version }))
  else if (not(after.approvedBy.subseteq(before.approvedBy))) List(TellBuilder({ what: Approved, version: after.version }))
  else if (not(after.changesBy.subseteq(before.changesBy))) List(TellBuilder({ what: ChangesWanted, version: after.version }))
  else List()

pure def stepNoticesAreExactly(before: Review, after: Review, out: List[Notice]): bool =
  out == newVersionNotices(before, after).concat(feedbackNotices(before, after))
```

### The link shows each reviewer the versions published since they last opened it

A visit is when someone opens the link, which needs no name, or when a
reviewer gives their name; what is new for them is every version after the
one they saw then. An opening by someone not signed in as a member of the
organization adds one to the link's views; a member's does not.
The project remembers the most recent visit of each named reviewer.
To limit anonymous browser identities, only the first 512 outside openings
can add a new anonymous visitor. Returning visitors keep their history.
All outside openings still count.

```quint
pure val rememberedVisitors = 512
pure def canOpenLink(r: Review, who: int, member: bool, by: Actor): bool =
  by == Reviewer and linkOpens(r)
pure def openLink(r: Review, who: int, member: bool, by: Actor): Review =
  val remember = r.seen.keys().contains(who) or (not(member) and r.views < rememberedVisitors)
  { ...r, seen: if (remember) r.seen.put(who, r.version) else r.seen,
    views: if (member) r.views else r.views + 1 }

pure def seenBy(r: Review, who: int): int = if (r.seen.keys().contains(who)) r.seen.get(who) else 0
pure def newSince(r: Review, who: int): int = r.version - seenBy(r, who)

pure def alwaysSeenIsNotAhead(r: Review): bool = r.reviewers.forall(w => seenBy(r, w) <= r.version)
```

### A version is approved when a verdict was given, none wants changes and no comment is unresolved

A comment marked as needing no change counts as resolved. A comment sent to
an agent stays unresolved until a version with its change is published, and
that version waits for verdicts of its own; if its thread closes without
merging, it is open again. A reviewer who asked for changes approves the same
version by changing their verdict, so a builder who answers every comment with
no change needed publishes nothing new to be approved.

```quint
pure def approved(r: Review): bool =
  r.approvedBy.size() > 0 and r.changesBy.size() == 0 and r.openComments == 0 and r.sentComments == 0
```

### A client can ask for changes, and can approve the version that answers their comment

```quint
pure def sometimesChangesWanted(r: Review): bool = r.changesBy.size() > 0 and r.openComments > 0

pure def sometimesApprovedAfterChanges(r: Review): bool =
  approved(r) and r.version >= 2 and r.resolvedComments > 0

pure val eval_witness_sometimesApprovedAfterChanges =
  (("share", Builder), ("joinReview", 1, true, true, Reviewer), ("comment", 1, Reviewer), ("sendToAgent", Builder), ("publish", 1, Agent), ("approve", 1, 2, Reviewer))
```

### A version can be approved once the builder marks the client's comment as needing no change

```quint
pure def sometimesApprovedWithNoChange(r: Review): bool =
  approved(r) and r.version == 1 and r.resolvedComments > 0

pure val eval_witness_sometimesApprovedWithNoChange =
  (("share", Builder), ("joinReview", 1, true, false, Reviewer), ("comment", 1, Reviewer), ("markNoChangeNeeded", Builder), ("approve", 1, 1, Reviewer))
```

### A client who gave an email can come back to versions they have not seen

```quint
pure def sometimesSubscriberHasNewVersions(r: Review): bool =
  r.subscribers.exists(w => newSince(r, w) > 0)
```

## Story: Wire and tool bindings for prototype and client review

> As the control plane, I want review's cross-area wires and external tools
> declared beside its machine, so that share links, client comments, verdicts
> and agent threads are checked against the spec.

### Review declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitReviewSendChat: W::Wire = {
  name: "reviewSendChat", side: W::Emit, from: "review",
  after: Set("sendToAgent"), to: "chat",
  does: "startThread", as: "Person", onRefused: W::Drop, machine: reflected
}

pure val acceptChatDiscardReview: W::Wire = {
  name: "chatDiscardReview", side: W::Accept, from: "chat",
  after: Set("discard", "halt"), to: "review",
  does: "returnToOpen", as: "Platform", onRefused: W::Drop, machine: reflected
}
pure val acceptChatMergeReview: W::Wire = {
  name: "chatMergeReview", side: W::Accept, from: "chat",
  after: Set("mergeThread", "autoMergeThread", "mergeReady"), to: "review",
  does: "publish", as: "Agent", onRefused: W::Drop, machine: reflected
}

pure val toolReadReview: T::Tool = {
  name: "readReview", fullName: "review_readReview", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolShareReview: T::Tool = {
  name: "share", fullName: "review_share", does: T::Sends("share"),
  as: Set("Builder"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStopSharingReview: T::Tool = {
  name: "stopSharing", fullName: "review_stopSharing", does: T::Sends("stopSharing"),
  as: Set("Builder"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSetReviewExpiry: T::Tool = {
  name: "setExpiry", fullName: "review_setExpiry", does: T::Sends("setExpiry"),
  as: Set("Builder"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolClearReviewExpiry: T::Tool = {
  name: "clearExpiry", fullName: "review_clearExpiry", does: T::Sends("clearExpiry"),
  as: Set("Builder"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSendCommentToAgent: T::Tool = {
  name: "sendToAgent", fullName: "review_sendToAgent", does: T::Sends("sendToAgent"),
  as: Set("Builder"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolMarkNoChangeNeeded: T::Tool = {
  name: "markNoChangeNeeded", fullName: "review_markNoChangeNeeded", does: T::Sends("markNoChangeNeeded"),
  as: Set("Builder"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolOpenReviewLink: T::Tool = {
  name: "openLink", fullName: "review_openLink", does: T::Sends("openLink"),
  as: Set("Reviewer"), needs: "Comment", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolJoinReview: T::Tool = {
  name: "joinReview", fullName: "review_joinReview", does: T::Sends("joinReview"),
  as: Set("Reviewer"), needs: "Comment", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAddReviewEmail: T::Tool = {
  name: "addEmail", fullName: "review_addEmail", does: T::Sends("addEmail"),
  as: Set("Reviewer"), needs: "Comment", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolStopReviewEmail: T::Tool = {
  name: "stopEmail", fullName: "review_stopEmail", does: T::Sends("stopEmail"),
  as: Set("Reviewer"), needs: "Comment", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolCommentReview: T::Tool = {
  name: "comment", fullName: "review_comment", does: T::Sends("comment"),
  as: Set("Reviewer"), needs: "Comment", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolReplyReview: T::Tool = {
  name: "reply", fullName: "review_reply", does: T::Sends("reply"),
  as: Set("Reviewer"), needs: "Comment", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolApproveReview: T::Tool = {
  name: "approve", fullName: "review_approve", does: T::Sends("approve"),
  as: Set("Reviewer"), needs: "Comment", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolWantChangesReview: T::Tool = {
  name: "wantChanges", fullName: "review_wantChanges", does: T::Sends("wantChanges"),
  as: Set("Reviewer"), needs: "Comment", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolChangeVerdictReview: T::Tool = {
  name: "changeVerdict", fullName: "review_changeVerdict", does: T::Sends("changeVerdict"),
  as: Set("Reviewer"), needs: "Comment", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
