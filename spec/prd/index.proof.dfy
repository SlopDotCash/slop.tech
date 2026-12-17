// spec/prd/index.md, "A section with no story says so and offers to write one"; spec/prd/index.md, "Removing a story removes its link and no other, and leaves its section as it was"
lemma WriteStoryIs(s: Section, id: int)
  ensures writeStory(s, id).stories == s.stories + ProofLib.Filter((set_x: int) => !((set_x in s.stories)), [id])
  ensures writeStory(s, id).toStories == s.toStories + ProofLib.Filter((set_x: int) => !((set_x in s.toStories)), [id])
  ensures writeStory(s, id).toSection == s.toSection + ProofLib.Filter((set_x: int) => !((set_x in s.toSection)), [id])
{
}

lemma WriteStoryAddsOne(s: Section, id: int)
  ensures forall x :: x in writeStory(s, id).stories <==> (x in s.stories || x == id)
  ensures forall x :: x in writeStory(s, id).toStories <==> (x in s.toStories || x == id)
  ensures forall x :: x in writeStory(s, id).toSection <==> (x in s.toSection || x == id)
{
  WriteStoryIs(s, id);
  forall x ensures x in writeStory(s, id).stories <==> (x in s.stories || x == id) {
    ProofLib.FilterMember((set_x: int) => !((set_x in s.stories)), [id], x);
  }
  forall x ensures x in writeStory(s, id).toStories <==> (x in s.toStories || x == id) {
    ProofLib.FilterMember((set_x: int) => !((set_x in s.toStories)), [id], x);
  }
  forall x ensures x in writeStory(s, id).toSection <==> (x in s.toSection || x == id) {
    ProofLib.FilterMember((set_x: int) => !((set_x in s.toSection)), [id], x);
  }
}

lemma RemoveStoryIs(s: Section, id: int)
  ensures removeStory(s, id).stories == ProofLib.Filter((set_x: int) => !((set_x in [id])), s.stories)
  ensures removeStory(s, id).toStories == ProofLib.Filter((set_x: int) => !((set_x in [id])), s.toStories)
  ensures removeStory(s, id).toSection == ProofLib.Filter((set_x: int) => !((set_x in [id])), s.toSection)
{
}

lemma RemoveStoryTakesOne(s: Section, id: int)
  ensures forall x :: x in removeStory(s, id).stories <==> (x in s.stories && x != id)
  ensures forall x :: x in removeStory(s, id).toStories <==> (x in s.toStories && x != id)
  ensures forall x :: x in removeStory(s, id).toSection <==> (x in s.toSection && x != id)
{
  RemoveStoryIs(s, id);
  forall x ensures x in removeStory(s, id).stories <==> (x in s.stories && x != id) {
    ProofLib.FilterMember((set_x: int) => !((set_x in [id])), s.stories, x);
  }
  forall x ensures x in removeStory(s, id).toStories <==> (x in s.toStories && x != id) {
    ProofLib.FilterMember((set_x: int) => !((set_x in [id])), s.toStories, x);
  }
  forall x ensures x in removeStory(s, id).toSection <==> (x in s.toSection && x != id) {
    ProofLib.FilterMember((set_x: int) => !((set_x in [id])), s.toSection, x);
  }
}

lemma writeStory_ensures(s: Section, id: int)
  ensures (inv(s) ==> canWriteStory(s, id) ==> alwaysPrdHasAVersion(writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> alwaysReconciledVersionsWereReached(writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> alwaysThreadsReadAReachedVersion(writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> alwaysLinkGoesBothWays(writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> alwaysLinkHasBothEnds(writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> alwaysWrittenSectionLinksItsStories(writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepVersionsOnlyGrow(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepPrdEditMarksPrdAhead(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepSpecChangeMarksSpecAhead(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepPrdAheadWaitsForARewrite(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepSpecAheadWaitsForARewrite(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepReconciledTogether(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepNewPrdVersionReachesEveryStory(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepOneLinkIsReconciledAtATime(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepMergeReconcilesTheVersionItRead(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepWrittenStoryStartsInStep(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepRemovedStoryTakesOnlyItsLink(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepRemovedSectionLeavesItsStories(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepWrittenSectionLinksTheWaitingStories(s, writeStory(s, id)))
  ensures (inv(s) ==> canWriteStory(s, id) ==> stepNoReasonWaitsForTheSection(s, writeStory(s, id)))
{
  if inv(s) && canWriteStory(s, id) {
    var after := writeStory(s, id);
    WriteStoryAddsOne(s, id);
  }
}

lemma removeStory_ensures(s: Section, id: int)
  ensures (inv(s) ==> canRemoveStory(s, id) ==> alwaysPrdHasAVersion(removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> alwaysReconciledVersionsWereReached(removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> alwaysThreadsReadAReachedVersion(removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> alwaysLinkGoesBothWays(removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> alwaysLinkHasBothEnds(removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> alwaysWrittenSectionLinksItsStories(removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepVersionsOnlyGrow(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepPrdEditMarksPrdAhead(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepSpecChangeMarksSpecAhead(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepPrdAheadWaitsForARewrite(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepSpecAheadWaitsForARewrite(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepReconciledTogether(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepNewPrdVersionReachesEveryStory(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepOneLinkIsReconciledAtATime(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepMergeReconcilesTheVersionItRead(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepWrittenStoryStartsInStep(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepRemovedStoryTakesOnlyItsLink(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepRemovedSectionLeavesItsStories(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepWrittenSectionLinksTheWaitingStories(s, removeStory(s, id)))
  ensures (inv(s) ==> canRemoveStory(s, id) ==> stepNoReasonWaitsForTheSection(s, removeStory(s, id)))
{
  if inv(s) && canRemoveStory(s, id) {
    var after := removeStory(s, id);
    RemoveStoryTakesOne(s, id);
    if |after.stories| > 0 {
      var kept := after.stories[0];
      assert kept in after.stories;
      assert s.written ==> kept in after.toStories;
    }
  }
}

// spec/prd/index.md, "A section with no story says so and offers to write one"
lemma lawNextStoryNumberFollowsPriorNumbers_ensures(used: seq<int>, id: int)
  ensures (lawNextStoryNumberFollowsPriorNumbers(used, id) == true)
{
  ProofLib.FoldLeftAppend((candidate: int, n: int) => (if candidate <= n then n + 1 else candidate), 1, used, id);
}

// spec/prd/index.md, "A section counts its story's rules failing and proved out of all of them, leads with the failing when any fail, and reads Checking while any is being checked"
lemma ProvedCountBounds(a: int, rules: seq<Shown>)
  ensures a <= Std.Collections.Seq.FoldLeft((n: int, r: Shown) => (if ruleState(r.rule).Proved? then (n + 1) else n), a, rules) <= a + |rules|
  decreases |rules|
{
  if |rules| > 0 {
    ProvedCountBounds(if ruleState(rules[0].rule).Proved? then a + 1 else a, rules[1..]);
  }
}

lemma lawCountIsProvedOutOfAll_ensures(rules: seq<Shown>)
  ensures (lawCountIsProvedOutOfAll(rules) == true)
{
  ProvedCountBounds(0, rules);
}

lemma FailingAndProvedBounds(f: int, p: int, rules: seq<Shown>)
  ensures f <= Std.Collections.Seq.FoldLeft((n: int, r: Shown) => (if ruleState(r.rule).Failing? then (n + 1) else n), f, rules)
  ensures Std.Collections.Seq.FoldLeft((n: int, r: Shown) => (if ruleState(r.rule).Failing? then (n + 1) else n), f, rules)
    + Std.Collections.Seq.FoldLeft((n: int, r: Shown) => (if ruleState(r.rule).Proved? then (n + 1) else n), p, rules) <= f + p + |rules|
  ensures (Std.Collections.Seq.FoldLeft((n: int, r: Shown) => (if ruleState(r.rule).Failing? then (n + 1) else n), f, rules) > f)
    == (exists r :: r in rules && ruleState(r.rule).Failing?)
  decreases |rules|
{
  if |rules| > 0 {
    var r0 := rules[0];
    FailingAndProvedBounds(if ruleState(r0.rule).Failing? then f + 1 else f, if ruleState(r0.rule).Proved? then p + 1 else p, rules[1..]);
    assert forall r :: r in rules <==> (r == r0 || r in rules[1..]);
  }
}

lemma lawCountLeadsWithTheFailing_ensures(rules: seq<Shown>)
  ensures (lawCountLeadsWithTheFailing(rules) == true)
{
  FailingAndProvedBounds(0, 0, rules);
}
