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

On screen the share link is the client link.

### A prototype has a newest version, a share link, named reviewers, comments and verdicts

A verdict counts for the newest version, which is the one the link opens.

The builder is a member who may build in the project (an Owner, an Admin or
a Developer, [Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else));
a Billing member only reads; a Reviewer reaches only the share link. The
reviewer here is the client who opens the share link, who needs no account
and is no member. Anyone with the link opens it, a signed-in member too; only
an opening tells the two apart. VibeCloud tells the prototype whether its
project is live, and how a thread sent from a comment started.

```quint
type Actor = Builder | Reviewer | Platform
type Expiry = NoExpiry | ExpiresLater | Expired
type ThreadStart = Starts | WaitsForAPlace | Refused
type Feedback = Commented | Replied | Approved | ChangesWanted
type Review = { version: int, linkOn: bool, expiry: Expiry, projectLive: bool, reviewers: Set[int], subscribers: Set[int], seen: int -> int, openComments: int, sentComments: int, resolvedComments: int, replies: int, approvedBy: Set[int], changesBy: Set[int], views: int }
type Notice = TellReviewers({ resolved: int, version: int }) | TellBuilder({ what: Feedback, version: int })
type Outcome = { state: Review, out: List[Notice] }

pure val initial: Review = { version: 1, linkOn: false, expiry: NoExpiry, projectLive: true, reviewers: Set(), subscribers: Set(), seen: Map(), openComments: 0, sentComments: 0, resolvedComments: 0, replies: 0, approvedBy: Set(), changesBy: Set(), views: 0 }

pure val whoValues = Set(1, 2)
pure val onVersionValues = Set(1, 2, 3)
```

### VibeCloud publishes a new version each time a thread that changed the prototype merges, which resolves exactly the comment sent to that thread

Nobody publishes a version by hand, and an agent does not publish one by
itself: its change is published when its thread merges. Each comment sent to
an agent is its own thread, so a merged thread that started from a comment
resolves that one comment, and one that did not resolves none. A thread that
did not change the prototype publishes nothing.

```quint
pure def resolvedBy(fromComment: bool): int = if (fromComment) 1 else 0

pure def canPublish(r: Review, fromComment: bool, by: Actor): bool =
  by == Platform and (fromComment implies r.sentComments > 0)
pure def publish(r: Review, fromComment: bool, by: Actor): Outcome = {
  state: { ...r, version: r.version + 1, sentComments: r.sentComments - resolvedBy(fromComment), resolvedComments: r.resolvedComments + resolvedBy(fromComment), approvedBy: Set(), changesBy: Set() },
  out: if (r.subscribers.size() > 0) List(TellReviewers({ resolved: resolvedBy(fromComment), version: r.version + 1 })) else List()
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

### The link has no expiry unless the builder sets one, and opens only while it is on, has not expired and its project is live

Setting an expiry again replaces the old one, and renews a link that has
expired. Clearing it means the link no longer expires.

Its project is live while the project is active and its organization is open
and not suspended. Deleting the project
([Projects](../projects/index.md#an-owner-or-admin-deletes-an-active-project-which-stops-everything-it-runs-at-once-and-keeps-its-repository-its-data-and-its-mirror-setting)),
closing the organization or suspending it
([Identity](../identity/index.md#only-an-owner-closes-or-restores-the-organization))
ends the link at once: it reads "This link has ended" and lets nobody in, as
an expired link does. Restoring the project or the organization, or
reinstating the organization, makes the project live again, and the link
opens again if it is still on and has not expired.

```quint
pure def canSetExpiry(r: Review, by: Actor): bool = by == Builder
pure def setExpiry(r: Review, by: Actor): Review = { ...r, expiry: ExpiresLater }

pure def canClearExpiry(r: Review, by: Actor): bool = by == Builder and r.expiry != NoExpiry
pure def clearExpiry(r: Review, by: Actor): Review = { ...r, expiry: NoExpiry }

pure def canExpire(r: Review): bool = r.expiry == ExpiresLater
pure def expire(r: Review): Review = { ...r, expiry: Expired }

pure def canEndProject(r: Review, by: Actor): bool = by == Platform and r.projectLive
pure def endProject(r: Review, by: Actor): Review = { ...r, projectLive: false }

pure def canResumeProject(r: Review, by: Actor): bool = by == Platform and not(r.projectLive)
pure def resumeProject(r: Review, by: Actor): Review = { ...r, projectLive: true }

pure def linkOpens(r: Review): bool = r.linkOn and r.expiry != Expired and r.projectLive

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

The link opens to anyone while it is on, has not expired and its project is
live, and asks for nothing. A name is asked before a reviewer's first comment, reply or
verdict, and is all that is asked; an email is optional. From then on the
prototype knows that reviewer by their number, and only a reviewer it knows
comments, replies or gives a verdict. A reviewer is known by the browser that
gave the name; the same name typed in another browser is a new reviewer, and
Change name starts a new reviewer, so a reviewer gives a name once. A named
reviewer without an email may add one at any time while the link opens;
adding it is not a visit. Only a reviewer who gave a name has given an email.
A reviewer who gave one stops the emails at any time: with "Stop these emails"
in any version email, which needs no account and works whether or not the
link opens, or with "Stop emailing me" on the review page. They stay a named
reviewer, are told of no further version, and may add an email again while
the link opens.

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

pure def canStopEmail(r: Review, who: int, by: Actor): bool =
  by == Reviewer and r.subscribers.contains(who)
pure def stopEmail(r: Review, who: int, by: Actor): Review =
  { ...r, subscribers: r.subscribers.exclude(Set(who)) }

pure def alwaysSubscribersAreReviewers(r: Review): bool = r.subscribers.subseteq(r.reviewers)
```

### The first version is number one, and nothing is counted below zero

```quint
pure def alwaysCountsMakeSense(r: Review): bool =
  r.version >= 1 and r.openComments >= 0 and r.sentComments >= 0 and
  r.resolvedComments >= 0 and r.replies >= 0 and r.views >= 0
```

### A client can be in through the link, and a link a client used can expire or end with its project

```quint
pure def sometimesClientIsIn(r: Review): bool = linkOpens(r) and r.reviewers.size() > 0
pure def sometimesLinkExpired(r: Review): bool =
  r.linkOn and r.expiry == Expired and r.reviewers.size() > 0
pure def sometimesLinkEnded(r: Review): bool =
  r.linkOn and r.expiry != Expired and not(r.projectLive) and r.reviewers.size() > 0
```

## Story: Comment and approve as a client

> As a client, I want to pin comments on the prototype and say whether a
> version is approved, so that the builder knows exactly what to change and
> when I am happy.

On screen the verdicts read Approve and Ask for changes, a reviewer changes
theirs with Change my verdict, and the builder closes a comment without a
change with No change needed. The builder's Preview shows the client page
read-only.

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

### The builder sends an open comment to an agent as a thread, which starts exactly as any thread the person starts

Send to an agent starts a thread on the builder's own account under chat's
rules for starting one
([Chat](../chat/index.md#the-project-chat-or-the-person-starts-a-thread-never-an-agent-and-it-starts-working-with-one-agent)).
When chat refuses the start, because the project is paused at its cap or
for an empty wallet
([Chat](../chat/index.md#while-the-project-is-paused-nothing-new-starts-under-its-threads))
or the builder has no agent connected, no thread exists, the comment stays
open and the builder is shown the reason chat gives. When
chat starts it, or it waits for a free place under the project's parallel
limit
([Chat](../chat/index.md#a-thread-goes-to-work-only-while-its-project-has-a-free-place-under-its-parallel-limit)),
the comment is with an agent from then on.

```quint
pure def canSendToAgent(r: Review, start: ThreadStart, by: Actor): bool =
  by == Builder and r.openComments > 0 and start != Refused
pure def sendToAgent(r: Review, start: ThreadStart, by: Actor): Review =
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
  (("share", Builder), ("joinReview", 1, true, false, Reviewer), ("comment", 1, Reviewer), ("sendToAgent", Starts, Builder), ("returnToOpen", Platform), ("markNoChangeNeeded", Builder), ("approve", 1, 1, Reviewer))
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

pure def mayGiveVerdict(r: Review, who: int, onVersion: int, by: Actor): bool =
  by == Reviewer and linkOpens(r) and gaveName(r, who) and onVersion == r.version and
  not(gaveVerdict(r, who))

pure def canApprove(r: Review, who: int, onVersion: int, by: Actor): bool = mayGiveVerdict(r, who, onVersion, by)
pure def approve(r: Review, who: int, onVersion: int, by: Actor): Outcome =
  { state: { ...r, approvedBy: r.approvedBy.union(Set(who)) }, out: List(TellBuilder({ what: Approved, version: r.version })) }

pure def canWantChanges(r: Review, who: int, onVersion: int, by: Actor): bool = mayGiveVerdict(r, who, onVersion, by)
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

### Nobody opens, comes back, adds an email, comments, replies or gives a verdict through a link that is off, expired or ended

A reviewer may still stop their emails, which lets nobody in.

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

### A reviewer who gave an email and has not stopped the emails is told of every new version and how many comments it resolved, and nobody else is told

One notice goes to all of them; when nobody gave an email there is none.

```quint
pure def newVersionNotices(before: Review, after: Review): List[Notice] =
  if (after.version > before.version and before.subscribers.size() > 0)
    List(TellReviewers({ resolved: after.resolvedComments - before.resolvedComments, version: after.version }))
  else List()
```

### Each comment, reply and verdict tells the builder once, and nothing else does

The notice says what happened and on which version. It goes to every member
who may build in the project, on their paired channels and within their quiet
hours: one that falls in them arrives when they end. A step leaves no notice
but this one and the one for a new version.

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

```quint
pure def canOpenLink(r: Review, who: int, member: bool, by: Actor): bool =
  by == Reviewer and linkOpens(r)
pure def openLink(r: Review, who: int, member: bool, by: Actor): Review =
  { ...r, seen: r.seen.put(who, r.version), views: if (member) r.views else r.views + 1 }

pure def seenBy(r: Review, who: int): int = if (r.seen.keys().contains(who)) r.seen.get(who) else 0
pure def newSince(r: Review, who: int): int = r.version - seenBy(r, who)

pure def alwaysSeenIsNotAhead(r: Review): bool = r.reviewers.forall(w => seenBy(r, w) <= r.version)
```

### A version is approved when a verdict was given, none wants changes and no comment is unresolved

A comment marked as needing no change counts as resolved. A comment sent to
an agent stays unresolved until its thread merges and the version with its change is published, and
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
  (("share", Builder), ("joinReview", 1, true, true, Reviewer), ("comment", 1, Reviewer), ("sendToAgent", Starts, Builder), ("publish", true, Platform), ("approve", 1, 2, Reviewer))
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
