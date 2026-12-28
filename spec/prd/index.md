# PRD and specs

One section of the PRD and the stories that implement it. The PRD says why
and a story says what; each link shows whether the two still agree, and
which side has to catch up when they do not. A story is known by its number.
Why: [PRD, PRD and specs](../product/prd.md#prd-and-specs).

## Story: Edit the PRD and keep the specs in step

> As a builder, I want to edit the PRD in place and see which stories it has
> left behind, so that the specs never quietly disagree with the reason they
> exist.

The person who edits the PRD, sends a section to an agent, or writes or
removes a story is a member who may build in the project (an Owner, an Admin
or a Developer,
[Identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else));
a Billing member only reads; a Reviewer reaches only the share link
([Review](../review/)).
The saved document and its live updates use the same seated membership
check as reading the project source. Reading the plan never grants
access to a thread, preview or an editing action.

Only an active project or one still being provisioned accepts changes to
its PRD and stories. Drop a merge sent before removal even when it
arrives after restoration. Deleting a project preserves its plan unchanged
through the restore window. Restoring it allows edits again. A purged
project cannot receive new sections or stories.

A text edit saves the wording and its version together. The editor sends
the version it opened. If someone saved a newer version first, the older
draft stays with its editor for review and leaves the saved wording intact.
The full plan lists every written section and the standing of its linked
stories, including after reopening the project. Removing a section removes
its wording from the plan. A reconciliation uses the selected story and the
wording at the version the agent read.

Each story has its own update action and thread. Choosing a story shows
its rules and the wording it implements, without actions for other stories.
When a person writes a story, keep its title and text together with its
version. Trim both and require a nonempty single-line title of at most 160 characters
and text of at most 12,000 characters. A saved story is a requirement.
Writing it never starts a build or invents rule results. Agents that only
register a numbered link may omit wording. A link without wording shows
its number and can be filled in later. Once a story has wording, an edit
must supply the complete replacement. Check both the section and story
versions before replacing it. Keep a stale draft with its editor.
If a story changes first, the builder reviews the section against it, then
saves revised wording or explicitly confirms that the existing wording
still describes the story. Save the wording and the new agreement together,
only if neither version changed during review. A stale draft stays open.
An edit to a conversation plan never sends unsent files from Chat.

Sending a section starts one Chat thread with the saved wording, the
selected story and the requesting builder. If the request omits the thread
ID, the service assigns one. A malformed ID leaves the story untouched and
sends nothing to Chat. Only Chat generates the change.
It checks that the builder still has access and the trial or subscription
still includes generation when the request runs. If access has expired,
the saved section and story stay available for review without another
model request.
An update request names the story and includes its current wording.
If the story changes before the agent returns, the old request cannot
reconcile that edit. An intervening section edit still permits the
original request to reconcile the older version it read.
For a story with saved wording, use only the body under its matching
third-level heading in the merged requirements. Ignore headings inside
code. If no single matching story with usable wording exists, keep the
original story out of date and allow another request. Numbered links
without wording can still reconcile by their request and version.
While a story is out of date, a builder can open its thread or replace the
request. Only the most recent request can change the story.
Confirm a request only when the reply includes a valid new thread, the
section version and the matching story and spec version. If a reply is
lost or incomplete, retry the unchanged request with its original
identifier, even after leaving the page and returning in the same session.
A different builder, workspace, project, story, version or replacement
request needs a new identifier. Open the confirmed thread with the
section and story still selected. Leaving the page or a change to the
target story or section before confirmation cancels the jump to Chat.

On screen, a section whose text is ahead of a story says "Story out of date"
("2 stories out of date", with the count, for several), and "Send to an agent" starts the work
that rewrites the story; a section a story has moved ahead of says "PRD out
of date", and "Add to the PRD" brings the incoming rules into its text. A
section where both moved shows both notes with both actions, and either one
brings that link back in step, since the side it rewrites then agrees with the
other. These are the PRD ahead, the spec ahead and both moved of the model,
which they leave unchanged.

### A section links to each story that implements it, and each link remembers the versions at which its two ends last agreed

The section is written or not, and has a version that counts its edits; so
has each story. The section keeps the stories it links to, the stories that
link back, and for each story the two versions, its own and the story's, at
which they last agreed, and the version of the section that the story's
latest agent thread read (0 before any). A PRD starts with a section that has
no story yet.

```quint
type Story = { specVersion: int, prdAt: int, specAt: int, readAt: int }
type Section = { written: bool, prdVersion: int, stories: Set[int], toStories: Set[int], toSection: Set[int], versions: int -> Story }

pure val initial: Section = { written: true, prdVersion: 1, stories: Set(), toStories: Set(), toSection: Set(), versions: Map() }
pure val unwritten: Story = { specVersion: 0, prdAt: 0, specAt: 0, readAt: 0 }
pure val idValues = Set(1, 2)

pure def storyOf(id: int, s: Section): Story = s.versions.getOr(id, unwritten)
```

### A link is in step when both ends are at the versions they were reconciled at; otherwise the PRD is ahead, the spec is ahead, or both moved

```quint
type Standing = InStep | PrdAhead | SpecAhead | BothMoved

pure def linked(s: Section, id: int): bool = s.toStories.contains(id) and s.toSection.contains(id)
pure def prdMoved(s: Section, id: int): bool = s.prdVersion > storyOf(id, s).prdAt
pure def specMoved(s: Section, id: int): bool = storyOf(id, s).specVersion > storyOf(id, s).specAt

pure def standing(s: Section, id: int): Standing =
  if (prdMoved(s, id) and specMoved(s, id)) BothMoved
  else if (prdMoved(s, id)) PrdAhead
  else if (specMoved(s, id)) SpecAhead
  else InStep
```

### Editing a section or a story makes a new version of it, and versions only grow

```quint
pure def canEditPrd(s: Section): bool = s.written
pure def editPrd(s: Section): Section = { ...s, prdVersion: s.prdVersion + 1 }

pure def canEditSpec(s: Section, id: int): bool = s.stories.contains(id)
pure def editSpec(s: Section, id: int): Section =
  { ...s, versions: s.versions.put(id, { ...storyOf(id, s), specVersion: storyOf(id, s).specVersion + 1, readAt: 0 }) }

pure def specGrew(before: Section, after: Section, id: int): bool = storyOf(id, after).specVersion > storyOf(id, before).specVersion

pure def stepVersionsOnlyGrow(before: Section, after: Section): bool =
  after.prdVersion >= before.prdVersion and before.stories.forall(id => storyOf(id, after).specVersion >= storyOf(id, before).specVersion)
```

### The PRD's version starts at 1 and is never less

A new PRD section is at version 1, so a story written from it is reconciled at
version 1 or above.

```quint
pure def alwaysPrdHasAVersion(s: Section): bool = s.prdVersion >= 1
```

### Editing the PRD marks every link in step PRD ahead, and a spec change marks its link spec ahead

```quint
pure def stayedLinked(before: Section, after: Section, id: int): bool = linked(before, id) and linked(after, id)

pure def stepPrdEditMarksPrdAhead(before: Section, after: Section): bool =
  before.stories.forall(id => (stayedLinked(before, after, id) and standing(before, id) == InStep and after.prdVersion > before.prdVersion) implies
    standing(after, id) == PrdAhead)

pure def stepSpecChangeMarksSpecAhead(before: Section, after: Section): bool =
  before.stories.forall(id => (stayedLinked(before, after, id) and standing(before, id) == InStep and specGrew(before, after, id)) implies
    standing(after, id) == SpecAhead)
```

### A mark is cleared by bringing the other side up to date

Send to an agent starts a thread that reads the section as it stands while
the story is PRD ahead. A new request uses a new thread. Reserve its
identifier for the project, even across restarts, replacement requests and
section removal. A different story or section cannot reuse that identifier.
Retrying the same command returns the first receipt and sends no second
message. Keep only the identifier after a request is superseded. Carry
forward the identifiers in older saved links before changing those links.
The link records the thread and version it read. Only a merge from that thread returning
that version reconciles the story. A superseded request or a section removed
and rewritten cannot claim the result. Merging that thread, whether the
agent or a person in the thread wrote the change, rewrites the story, a new
version of it, and records the link as reconciled at the story's
new version and at the version of the section the thread read, which is
newer than the one the link last agreed at; a merge of a thread that read no
newer text reconciles nothing. Add to the PRD rewrites the section to agree
with the story, a new version of the PRD, and both ends are recorded where
they stand. When both moved, either side may be the one rewritten.

```quint
pure def canSendToAgent(s: Section, id: int): bool = linked(s, id) and prdMoved(s, id)
pure def sendToAgent(s: Section, id: int): Section = { ...s, versions: s.versions.put(id, { ...storyOf(id, s), readAt: s.prdVersion }) }

pure def canCatchUpStory(s: Section, id: int): bool = linked(s, id) and storyOf(id, s).readAt > storyOf(id, s).prdAt
pure def lawStoryEditRetiresRequest(s: Section, id: int): bool =
  (canEditSpec(s, id) and storyOf(id, s).prdAt >= 0) implies not(canCatchUpStory(editSpec(s, id), id))
pure def catchUpStory(s: Section, id: int): Section =
  val rewritten = storyOf(id, s).specVersion + 1
  { ...s, versions: s.versions.put(id, { ...storyOf(id, s), specVersion: rewritten, prdAt: storyOf(id, s).readAt, specAt: rewritten }) }

pure def canCatchUpPrd(s: Section, id: int): bool = linked(s, id) and specMoved(s, id)
pure def catchUpPrd(s: Section, id: int): Section =
  val agreed = { ...storyOf(id, s), prdAt: s.prdVersion + 1, specAt: storyOf(id, s).specVersion }
  { ...s, prdVersion: s.prdVersion + 1, versions: s.versions.put(id, agreed) }
```

### A mark is never dismissed: it goes only when a side that was behind is rewritten

The PRD stops being ahead of a story only when the story is rewritten or,
when both moved, when the PRD is rewritten to agree with it; and the same
the other way round. This holds whether or not the link is there through the
step, so removing a section and writing it again dismisses nothing.

```quint
pure def stepPrdAheadWaitsForARewrite(before: Section, after: Section): bool =
  before.stories.forall(id => (prdMoved(before, id) and not(prdMoved(after, id))) implies
    (specGrew(before, after, id) or (specMoved(before, id) and after.prdVersion > before.prdVersion)))

pure def stepSpecAheadWaitsForARewrite(before: Section, after: Section): bool =
  before.stories.forall(id => (specMoved(before, id) and not(specMoved(after, id))) implies
    (after.prdVersion > before.prdVersion or (prdMoved(before, id) and specGrew(before, after, id))))
```

### Both ends are reconciled together, at versions they have reached

The story's end is reconciled at its version as it stands; the section's end
at the section's version as it stands or, for a merged agent thread, at the
version that thread read. A thread reads only a version the section has
reached.

```quint
pure def reconciledIn(before: Section, after: Section, id: int): bool =
  storyOf(id, after).prdAt != storyOf(id, before).prdAt or storyOf(id, after).specAt != storyOf(id, before).specAt

pure def alwaysReconciledVersionsWereReached(s: Section): bool =
  s.stories.forall(id => 0 <= storyOf(id, s).prdAt and storyOf(id, s).prdAt <= s.prdVersion and
    0 <= storyOf(id, s).specAt and storyOf(id, s).specAt <= storyOf(id, s).specVersion)

pure def alwaysThreadsReadAReachedVersion(s: Section): bool =
  s.stories.forall(id => 0 <= storyOf(id, s).readAt and storyOf(id, s).readAt <= s.prdVersion)

pure def stepReconciledTogether(before: Section, after: Section): bool =
  after.stories.forall(id => reconciledIn(before, after, id) implies
    ((storyOf(id, after).prdAt == after.prdVersion or storyOf(id, after).prdAt == storyOf(id, before).readAt) and
      storyOf(id, after).specAt == storyOf(id, after).specVersion))
```

### A new version of the PRD is ahead of every story but one it was rewritten to agree with

The stories of a section share its text, so none stays quietly in step when
that text changes for another. One step reconciles at most one link.

```quint
pure def stepNewPrdVersionReachesEveryStory(before: Section, after: Section): bool =
  after.prdVersion > before.prdVersion implies
    after.stories.forall(id => (linked(after, id) and not(prdMoved(after, id))) implies (linked(before, id) and specMoved(before, id)))

pure def stepOneLinkIsReconciledAtATime(before: Section, after: Section): bool =
  after.stories.forall(a => after.stories.forall(b => (reconciledIn(before, after, a) and reconciledIn(before, after, b)) implies a == b))
```

### A merged agent thread reconciles the link at the version of the section it read, so an edit saved after it read leaves the story PRD ahead

Editing a section while its story is being rewritten is not lost: the merge
clears the mark only for the text the agent read, and the later edit shows
"Story out of date" again until a thread that read it is merged.

```quint
pure def stepMergeReconcilesTheVersionItRead(before: Section, after: Section): bool =
  before.stories.forall(id => (reconciledIn(before, after, id) and after.prdVersion == before.prdVersion) implies
    storyOf(id, after).prdAt == storyOf(id, before).readAt)

pure def sometimesEditSavedDuringAThread(s: Section): bool =
  s.stories.exists(id => linked(s, id) and standing(s, id) == PrdAhead and storyOf(id, s).specVersion >= 2 and storyOf(id, s).prdAt >= 2)
```

### Both sides can move before anyone reconciles them, an edited link can come back in step, and one story can be left behind while another is in step

```quint
pure def sometimesBothMoved(s: Section): bool = s.stories.exists(id => linked(s, id) and standing(s, id) == BothMoved)
pure def sometimesBackInStep(s: Section): bool = s.stories.exists(id => linked(s, id) and standing(s, id) == InStep and s.prdVersion >= 2 and storyOf(id, s).specVersion >= 2)
pure def sometimesOneStoryLeftBehind(s: Section): bool =
  s.stories.exists(a => s.stories.exists(b => linked(s, a) and linked(s, b) and standing(s, a) == InStep and standing(s, b) == PrdAhead))
```

## Story: Follow a link both ways

> As anyone reading a project, I want to go from a PRD section to the story
> that implements it and from a story back to its reason, so that I can see
> why every rule exists and what every section has become.

The PRD shows each story under the section it implements, so following a
link from a section opens its stories, and following one from a story opens
its section. Show a story’s specification path only when the story names
its source. A section identifier alone cannot locate a file.

A proposed plan has an editable source in the conversation. The full PRD
shows that text, including each screen, service, state transition, permission,
failure path and acceptance check. Each story heading belongs to the section
above it. Selecting a story carries the thread and a link to that section
into Design and Build. Returning opens the same story. Reordering unrelated
headings does not change the link. If the story has gone, show the current
plan and say that the selection changed. Never substitute another story
based on its position.

Show expected backend checks under the proposed story they belong to.
Describe the intended result and show the request and expected status
when opening its section. If a story heading is absent or ambiguous,
keep those checks visible with their original name in the full PRD.
Label these “Expected backend checks” until the current review has a
successful result for the same submitted revision, requirements and
ordered checks. Check the latest thread branch in both views. A new
push, pending run or missing report hides the previous success. A waiting
repair also needs the latest failed run for that exact branch revision.
After a merge, use the latest completed check on main for the merged
revision. The receipt must cover that revision, the displayed requirements
and the same ordered checks. A passing thread cannot supply this receipt.
Then show “Backend checks passed” and link the count from
Build. A new draft, an older submission or a report without those results
shows expectations again. This status says which API calls were observed.
It does not prove the whole story.
When the current build stops on an expected backend result, put “Needs
attention” beside that result. Use the submitted check's place in the
approved plan, even if several checks use the same route. In Build, let the
person open the exact story directly. Match a single story heading using
the same names as Plan. Fall back to the entire PRD for absent or repeated
headings. Mark every missing result from the same completed journey.
When they span multiple stories, open the full PRD with their count
on the Build link. When all belong to one unambiguous story, open that
story. Keep the link and warning while the failed build waits for an
available worker or the agent asks for direction after a failed repair.
Keep unrelated results unmarked and drop all warnings with the failed
revision.

A proposed story is a requirement. Only a linked specification with a result
can show a rule as proved or tested. A build checks a revision as a whole.
If the person follows a link for an older revision, show that the build
changed before offering a decision about the new one.

### A section links to a story exactly when the story links back, and a link has both its ends

```quint
pure def alwaysLinkGoesBothWays(s: Section): bool = s.toStories.subseteq(s.toSection) and s.toSection.subseteq(s.toStories)
pure def alwaysLinkHasBothEnds(s: Section): bool = s.toStories.forall(id => s.written and s.stories.contains(id))
```

### A section with no story says so and offers to write one

A section says it has no story when it links to none. While a section is
written every story of it is linked. Any story not yet written can be written
from its section, at its first version, which links the two. On screen the
section says "No story yet" and offers "Write the story".
The editor assigns a new number after all numbers used in this section,
including removed stories. A numbered link cannot reuse a saved number,
even after removal. This keeps old drafts from targeting a new story.
The same section can have several stories.
Saving a new story checks the version of the section the writer read.

```quint
pure def hasNoStory(s: Section): bool = s.written and s.toStories.size() == 0
pure def nextStoryNumber(used: List[int]): int =
  used.foldl(1, (candidate, id) => if (candidate <= id) id + 1 else candidate)
pure def lawNextStoryNumberFollowsPriorNumbers(used: List[int], id: int): bool =
  nextStoryNumber(used.append(id)) > id and nextStoryNumber(used.append(id)) >= nextStoryNumber(used)
pure def canWriteStory(s: Section, id: int): bool =
  s.written and not(s.stories.contains(id)) and storyOf(id, s).specVersion == 0
pure def lawSavedNumberStaysReserved(s: Section, id: int): bool =
  storyOf(id, s).specVersion > 0 implies not(canWriteStory(s, id))
pure def writeStory(s: Section, id: int): Section =
  { ...s, stories: s.stories.union(Set(id)), toStories: s.toStories.union(Set(id)), toSection: s.toSection.union(Set(id)),
    versions: s.versions.put(id, { specVersion: 1, prdAt: s.prdVersion, specAt: 1, readAt: 0 }) }

pure def alwaysWrittenSectionLinksItsStories(s: Section): bool = s.written implies s.stories.subseteq(s.toStories)
```

### A story written from its section starts linked and in step

```quint
pure def stepWrittenStoryStartsInStep(before: Section, after: Section): bool =
  after.stories.forall(id => not(before.stories.contains(id)) implies (linked(after, id) and standing(after, id) == InStep))
```

### Removing a story removes its link and no other, and leaves its section as it was

Every other story keeps its link and its versions, so the section says again
that it has no story only when the one removed was its last.

```quint
pure def canRemoveStory(s: Section, id: int): bool = s.stories.contains(id)
pure def removeStory(s: Section, id: int): Section =
  { ...s, stories: s.stories.exclude(Set(id)), toStories: s.toStories.exclude(Set(id)), toSection: s.toSection.exclude(Set(id)) }

pure def untouched(before: Section, after: Section, id: int): bool =
  after.stories.contains(id) and after.toStories.contains(id) == before.toStories.contains(id) and storyOf(id, after) == storyOf(id, before)

pure def stepRemovedStoryTakesOnlyItsLink(before: Section, after: Section): bool =
  before.stories.forall(id => not(after.stories.contains(id)) implies
    (not(after.toStories.contains(id)) and after.written == before.written and after.prdVersion == before.prdVersion and
      before.stories.forall(other => other == id or untouched(before, after, other))))
```

### Removing a section leaves its stories, each marked as having no PRD section

Each keeps its versions: removing a section reconciles nothing. The model
calls such a story one with no reason; the PRD lists these stories together
under "Stories with no PRD section".
Keep each story's title and text with it. “Write the section” saves the
new section only at the removed version the writer saw. It restores all
the links in one operation. A second writer cannot replace that work.

```quint
pure def hasNoReason(s: Section, id: int): bool = s.stories.contains(id) and not(s.toSection.contains(id))

pure def canRemoveSection(s: Section): bool = s.written
pure def removeSection(s: Section): Section = { ...s, written: false, toStories: Set(), toSection: Set() }

pure def stepRemovedSectionLeavesItsStories(before: Section, after: Section): bool =
  (before.written and not(after.written)) implies before.stories.forall(id => hasNoReason(after, id) and storyOf(id, after) == storyOf(id, before))
```

### A story with no PRD section gets one when its section is written

Writing a section that is missing makes a new version of the PRD. Every
story waiting for it is linked again, PRD ahead: the section is new text no
story has been brought up to, so a link comes back in step only when its
story is caught up. Short of removing the story, nothing else gives it a PRD
section.

```quint
pure def canWriteSection(s: Section): bool = not(s.written)
pure def writeSection(s: Section): Section = { ...s, written: true, prdVersion: s.prdVersion + 1, toStories: s.stories, toSection: s.stories }

pure def stepWrittenSectionLinksTheWaitingStories(before: Section, after: Section): bool =
  before.stories.forall(id => (hasNoReason(before, id) and after.written and after.stories.contains(id)) implies (linked(after, id) and prdMoved(after, id)))

pure def stepNoReasonWaitsForTheSection(before: Section, after: Section): bool =
  before.stories.forall(id => (hasNoReason(before, id) and not(hasNoReason(after, id))) implies
    (not(after.stories.contains(id)) or (not(before.written) and after.written and after.prdVersion > before.prdVersion)))
```

### A story can outlive its section, a section can lose its story, and one story can go while another stays

```quint
pure def sometimesStoryWithoutReason(s: Section): bool = s.stories.exists(id => hasNoReason(s, id))
pure def sometimesSectionLostItsStory(s: Section): bool = hasNoStory(s) and storyOf(1, s).specVersion >= 1
pure def sometimesOneStoryGoneAnotherKept(s: Section): bool = linked(s, 2) and not(s.stories.contains(1)) and storyOf(1, s).specVersion >= 1
```

## Story: See whether each rule holds

> As anyone reading a project's specs, I want one state beside each rule
> (proved, tested, failing or not checked), so that I know how far to trust a
> rule without reading the log of a check.

Rules are checked on every push; there is no action to check them by hand.
The PRD shows each section's stories and rules as they stand on main, each
with the state from main's latest check
([Checks](../checks/)). A thread's unwritten or unmerged story or rule, and
its branch check, show only in that thread (Changes and Checks) until it is
merged.

If a story has no individual rule results, show “No rule results” and
leave it out of the count. An empty list provides no evidence that any
rule passed or that a check is running. Keep the story and any recorded
request checks visible.

### Each rule shows one state: proved, tested, failing or not checked

A rule counts its edits and remembers which edit its last check read and
what it found: the rule broken, holding on simulated traces, or holding by
proof. A new rule is at its first edit, unchecked, so it is not checked.
Tested means held on simulated runs, not proved; the model names that state
Simulated, and the state of a rule not checked NotYetChecked.

A run finds a rule broken when model, simulate or replay found a trace
breaking it; held by proof when proofs proved it; held on traces when it held
on traces but was not proved, including the rule a proofs failure names. A
rule the run did not reach, because it stopped earlier, keeps its last
finished state.

```quint
type RuleState = Proved | Simulated | Failing | NotYetChecked
type Found = Broken | HeldOnTraces | HeldByProof
type Rule = { edits: int, checkedAt: int, found: Found }
type RunFinding = BrokenOnATrace | HeldNotProved | ProvedByProofs | NotReached

pure def afterRun(rule: Rule, finding: RunFinding): Rule =
  if (finding == NotReached) rule
  else { ...rule, checkedAt: rule.edits,
    found: if (finding == BrokenOnATrace) Broken else if (finding == ProvedByProofs) HeldByProof else HeldOnTraces }

pure def lawARuleTheRunDidNotReachKeepsItsState(rule: Rule): bool = afterRun(rule, NotReached) == rule
pure def lawARunShowsWhatItFoundOfTheRule(rule: Rule, finding: RunFinding): bool =
  finding != NotReached implies
    ruleState(afterRun(rule, finding)) == (if (finding == BrokenOnATrace) Failing else if (finding == ProvedByProofs) Proved else Simulated)

pure val ruleValues = Set({ edits: 1, checkedAt: 0, found: HeldByProof }, { edits: 1, checkedAt: 1, found: HeldByProof },
  { edits: 2, checkedAt: 2, found: Broken }, { edits: 3, checkedAt: 3, found: HeldOnTraces })

pure def ruleState(rule: Rule): RuleState =
  if (rule.checkedAt < rule.edits) NotYetChecked
  else if (rule.found == Broken) Failing
  else if (rule.found == HeldByProof) Proved
  else Simulated
```

### A new or edited rule is not yet checked, and a check shows what it found of the rule as it now reads

Whatever the last check found, it found it of the old text. Only a proof of
the rule as it now reads shows it proved.

```quint
pure def editRule(rule: Rule): Rule = { ...rule, edits: rule.edits + 1 }
pure def checkRule(rule: Rule, found: Found): Rule = { ...rule, checkedAt: rule.edits, found: found }

pure def lawNewRuleIsNotYetChecked(found: Found): bool = ruleState({ edits: 1, checkedAt: 0, found: found }) == NotYetChecked
pure def lawEditedRuleIsNotYetChecked(rule: Rule): bool = rule.checkedAt <= rule.edits implies ruleState(editRule(rule)) == NotYetChecked
pure def lawCheckShowsWhatItFound(rule: Rule, found: Found): bool =
  ruleState(checkRule(rule, found)) == (if (found == Broken) Failing else if (found == HeldByProof) Proved else Simulated)
pure def lawProvedTakesAProofOfTheRuleAsItReads(rule: Rule): bool = ruleState(rule) == Proved implies (rule.found == HeldByProof and rule.checkedAt >= rule.edits)
```

### While a check runs, a rule keeps its last finished state with a running dot labelled Checking, and a rule not yet checked shows Checking in place of not checked

A check takes a while. Starting one leaves the rule's state as its last
finished check gave it, still one of the four, and marks it Checking; only
the check finishing shows what it found and clears the mark. A rule whose
state is not checked shows the word Checking alone while a check of it runs.

```quint
type Shown = { rule: Rule, checking: bool }

pure val shownValues = Set({ rule: { edits: 1, checkedAt: 0, found: HeldByProof }, checking: true },
  { rule: { edits: 1, checkedAt: 0, found: Broken }, checking: false }, { rule: { edits: 1, checkedAt: 1, found: HeldByProof }, checking: true },
  { rule: { edits: 2, checkedAt: 2, found: Broken }, checking: false }, { rule: { edits: 3, checkedAt: 3, found: HeldOnTraces }, checking: true })

pure def startCheck(shown: Shown): Shown = { ...shown, checking: true }
pure def finishCheck(shown: Shown, found: Found): Shown = { rule: checkRule(shown.rule, found), checking: false }
pure def showsItsState(shown: Shown): bool = not(shown.checking and ruleState(shown.rule) == NotYetChecked)

pure def lawStartingACheckKeepsTheLastFinishedState(shown: Shown): bool =
  startCheck(shown).checking and ruleState(startCheck(shown).rule) == ruleState(shown.rule)
pure def lawFinishingACheckShowsWhatItFound(shown: Shown, found: Found): bool =
  not(finishCheck(shown, found).checking) and ruleState(finishCheck(shown, found).rule) == ruleState(checkRule(shown.rule, found))
pure def lawNotYetCheckedShowsCheckingInItsPlace(shown: Shown): bool =
  not(showsItsState(shown)) iff (shown.checking and ruleState(shown.rule) == NotYetChecked)
```

### A section counts its story's rules failing and proved out of all of them, leads with the failing when any fail, and reads Checking while any is being checked

The count reads 1 of 2 proved; when a rule fails it leads with them, as in
1 failing · 1 of 2 proved; while a check of any of the rules runs it reads
Checking · 1 of 2 proved, after the failing lead when there is one. No rule is
counted both failing and proved.

```quint
type Count = { checking: bool, failing: int, proved: int, of: int }

pure val rulesValues = Set(List(), List({ rule: { edits: 1, checkedAt: 0, found: HeldByProof }, checking: true }),
  List({ rule: { edits: 1, checkedAt: 1, found: HeldByProof }, checking: false }, { rule: { edits: 2, checkedAt: 2, found: Broken }, checking: false }),
  List({ rule: { edits: 1, checkedAt: 1, found: HeldByProof }, checking: true }, { rule: { edits: 1, checkedAt: 0, found: HeldOnTraces }, checking: true }))

pure def countOf(rules: List[Shown]): Count =
  { checking: rules.some(r => r.checking), failing: rules.foldl(0, (n, r) => if (ruleState(r.rule) == Failing) n + 1 else n),
    proved: rules.foldl(0, (n, r) => if (ruleState(r.rule) == Proved) n + 1 else n), of: rules.length() }

pure def lawCountReadsCheckingWhileAnyRuleIsChecked(rules: List[Shown]): bool = countOf(rules).checking iff rules.some(r => r.checking)
pure def lawCountIsProvedOutOfAll(rules: List[Shown]): bool = 0 <= countOf(rules).proved and countOf(rules).proved <= countOf(rules).of and countOf(rules).of == rules.length()
pure def lawCountLeadsWithTheFailing(rules: List[Shown]): bool =
  0 <= countOf(rules).failing and countOf(rules).failing + countOf(rules).proved <= countOf(rules).of and
    (countOf(rules).failing > 0 iff rules.some(r => ruleState(r.rule) == Failing))
pure def lawStartingACheckMakesTheCountReadChecking(rules: List[Shown], at: int): bool =
  (0 <= at and at < rules.length()) implies countOf(rules.removeAt(at).append(startCheck(rules.nth(at)))).checking
```

## Story: Wire and tool bindings for PRD and specs

> As the control plane, I want PRD's cross-area wires and external tools
> declared beside its section machine, so that PRD edits, story updates and
> agent reconciliation threads stay in sync.

### PRD declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitPrdSendChat: W::Wire = {
  name: "prdSendChat", side: W::Emit, from: "prd",
  after: Set("sendToAgent"), to: "chat",
  does: "startThread", as: "Person", onRefused: W::Drop, machine: reflected
}

pure val acceptChatMergePrd: W::Wire = {
  name: "chatMergePrd", side: W::Accept, from: "chat",
  after: Set("mergeThread", "autoMergeThread", "mergeReady"), to: "prd",
  does: "catchUpStory", as: "", onRefused: W::Drop, machine: reflected
}

pure val toolReadPrd: T::Tool = {
  name: "readPrd", fullName: "prd_readPrd", does: T::Reads, as: Set(),
  needs: "Clone", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolEditPrd: T::Tool = {
  name: "editPrd", fullName: "prd_editPrd", does: T::Sends("editPrd"), as: Set(),
  needs: "Build", surfaces: Set(T::Web, T::Agent), stepUp: T::NoStepUp, machine: reflected
}
pure val toolEditSpec: T::Tool = {
  name: "editSpec", fullName: "prd_editSpec", does: T::Sends("editSpec"), as: Set(),
  needs: "Build", surfaces: Set(T::Web, T::Agent), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSendToAgentPrd: T::Tool = {
  name: "sendToAgent", fullName: "prd_sendToAgent", does: T::Sends("sendToAgent"), as: Set(),
  needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolCatchUpPrd: T::Tool = {
  name: "catchUpPrd", fullName: "prd_catchUpPrd", does: T::Sends("catchUpPrd"), as: Set(),
  needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolWriteStory: T::Tool = {
  name: "writeStory", fullName: "prd_writeStory", does: T::Sends("writeStory"), as: Set(),
  needs: "Build", surfaces: Set(T::Web, T::Agent), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRemoveStory: T::Tool = {
  name: "removeStory", fullName: "prd_removeStory", does: T::Sends("removeStory"), as: Set(),
  needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRemoveSection: T::Tool = {
  name: "removeSection", fullName: "prd_removeSection", does: T::Sends("removeSection"), as: Set(),
  needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolWriteSection: T::Tool = {
  name: "writeSection", fullName: "prd_writeSection", does: T::Sends("writeSection"), as: Set(),
  needs: "Build", surfaces: Set(T::Web, T::Agent), stepUp: T::NoStepUp, machine: reflected
}
```
