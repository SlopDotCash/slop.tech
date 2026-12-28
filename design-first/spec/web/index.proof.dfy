// spec/web/index.md, "My projects lists the live projects and Deleted the deleted ones, each most recently changed first"; spec/web/index.md, "A part belongs to each story step linked to it or to a part it is inside"; spec/web/index.md, "The composer's chips are the open comments in the order they were made, and a chip whose part was deleted says so"; spec/web/index.md, "A delete says which steps and stories went with it"; spec/web/index.md, "A plan's button asks a signed-out person to sign in, takes a person with no subscription to Stripe's Checkout and one with a subscription to Stripe's portal"; spec/web/index.md, "Plan and billing offers the card and receipts to a Stripe customer, Cancel plan only while a paid plan runs and is not already ending, and Keep my plan while it ends or moves"; spec/web/index.md, "The account menu offers Just me and each team the person is in, and only when they have a team"; spec/web/index.md, "An invitation lets the intended person join or tells them they already belong, the team is gone or the invitation is for someone else"; spec/web/index.md, "A deleted team leaves People and the account menu, and its invitation says it was deleted"; spec/web/index.md, "A search offers only names no one holds, each at its price for a year, and buying one needs a paid plan"; spec/web/index.md, "Update app lists the versions of the design made since the one the app was built from, leaving out those undone"
lemma lawShelvedNewestFirst_ensures(cards: seq<Card>, shelf: Shelf)
  ensures (lawShelvedNewestFirst(cards, shelf) == true)
{
  NewestFirstKeepsOrder();
  ScanSeesOrder(Scan(true, false, 0), shelved(cards, shelf));
}

lemma ScanSeesOrder(acc: Scan, xs: seq<Card>)
  requires acc.ok
  requires !acc.seen || |xs| == 0 || acc.last >= xs[0].changedAt
  requires forall i, j :: 0 <= i < j < |xs| ==> xs[i].changedAt >= xs[j].changedAt
  ensures Std.Collections.Seq.FoldLeft(scanned, acc, xs).ok
  decreases |xs|
{
  if |xs| > 0 {
    var rest := xs[1..];
    forall i, j | 0 <= i < j < |rest| ensures rest[i].changedAt >= rest[j].changedAt {
      assert rest[i] == xs[i + 1] && rest[j] == xs[j + 1];
    }
    if |rest| > 0 {
      assert rest[0] == xs[1];
    }
    ScanSeesOrder(scanned(acc, xs[0]), rest);
  }
}

lemma FilterKeepsOrder(p: Card -> bool, xs: seq<Card>)
  requires forall i, j :: 0 <= i < j < |xs| ==> xs[i].changedAt >= xs[j].changedAt
  ensures forall i, j :: 0 <= i < j < |ProofLib.Filter(p, xs)| ==> ProofLib.Filter(p, xs)[i].changedAt >= ProofLib.Filter(p, xs)[j].changedAt
  decreases |xs|
{
  if |xs| == 0 {
    ProofLib.FilterNil(p, xs);
  } else {
    var rest := xs[1..];
    forall i, j | 0 <= i < j < |rest| ensures rest[i].changedAt >= rest[j].changedAt {
      assert rest[i] == xs[i + 1] && rest[j] == xs[j + 1];
    }
    FilterKeepsOrder(p, rest);
    ProofLib.FilterCons(p, xs);
    var tail := ProofLib.Filter(p, rest);
    forall x | x in tail ensures x.changedAt <= xs[0].changedAt {
      ProofLib.FilterMember(p, rest, x);
      var k :| 0 <= k < |rest| && rest[k] == x;
      assert xs[k + 1] == x;
    }
    var head: seq<Card> := if p(xs[0]) then [xs[0]] else [];
    var all := head + tail;
    assert ProofLib.Filter(p, xs) == all;
    forall i, j | 0 <= i < j < |all| ensures all[i].changedAt >= all[j].changedAt {
      if i < |head| {
        assert all[i] == xs[0];
        assert all[j] == tail[j - |head|] && tail[j - |head|] in tail;
      } else {
        assert all[i] == tail[i - |head|] && all[j] == tail[j - |head|];
      }
    }
  }
}

lemma PlacedIsFiltered(sorted: seq<Card>, c: Card)
  ensures placed(sorted, c) == ProofLib.Filter((s: Card) => (s.changedAt >= c.changedAt), sorted) + [c] + ProofLib.Filter((s: Card) => (s.changedAt < c.changedAt), sorted)
{
}

lemma PlacedKeepsOrder(sorted: seq<Card>, c: Card)
  requires forall i, j :: 0 <= i < j < |sorted| ==> sorted[i].changedAt >= sorted[j].changedAt
  ensures forall i, j :: 0 <= i < j < |placed(sorted, c)| ==> placed(sorted, c)[i].changedAt >= placed(sorted, c)[j].changedAt
{
  var a := ProofLib.Filter((s: Card) => (s.changedAt >= c.changedAt), sorted);
  var b := ProofLib.Filter((s: Card) => (s.changedAt < c.changedAt), sorted);
  FilterKeepsOrder((s: Card) => (s.changedAt >= c.changedAt), sorted);
  FilterKeepsOrder((s: Card) => (s.changedAt < c.changedAt), sorted);
  forall x | x in a ensures x.changedAt >= c.changedAt {
    ProofLib.FilterMember((s: Card) => (s.changedAt >= c.changedAt), sorted, x);
  }
  forall x | x in b ensures x.changedAt < c.changedAt {
    ProofLib.FilterMember((s: Card) => (s.changedAt < c.changedAt), sorted, x);
  }
  PlacedIsFiltered(sorted, c);
  var all := a + [c] + b;
  assert placed(sorted, c) == all;
  forall i, j | 0 <= i < j < |all| ensures all[i].changedAt >= all[j].changedAt {
    if j < |a| {
      assert all[i] == a[i] && all[j] == a[j];
    } else if j == |a| {
      assert all[i] == a[i] && a[i] in a;
    } else if i < |a| {
      assert all[i] == a[i] && a[i] in a;
      assert all[j] == b[j - |a| - 1] && b[j - |a| - 1] in b;
    } else if i == |a| {
      assert all[j] == b[j - |a| - 1] && b[j - |a| - 1] in b;
    } else {
      assert all[i] == b[i - |a| - 1] && all[j] == b[j - |a| - 1];
    }
  }
}

lemma FoldPlacedKeepsOrder(acc: seq<Card>, xs: seq<Card>)
  requires forall i, j :: 0 <= i < j < |acc| ==> acc[i].changedAt >= acc[j].changedAt
  ensures forall i, j :: 0 <= i < j < |Std.Collections.Seq.FoldLeft(placed, acc, xs)| ==> Std.Collections.Seq.FoldLeft(placed, acc, xs)[i].changedAt >= Std.Collections.Seq.FoldLeft(placed, acc, xs)[j].changedAt
  decreases |xs|
{
  if |xs| > 0 {
    PlacedKeepsOrder(acc, xs[0]);
    FoldPlacedKeepsOrder(placed(acc, xs[0]), xs[1..]);
  }
}

lemma NewestFirstKeepsOrder()
  ensures forall cards: seq<Card> :: forall i, j :: 0 <= i < j < |newestFirst(cards)| ==> newestFirst(cards)[i].changedAt >= newestFirst(cards)[j].changedAt
{
  forall cards: seq<Card> ensures forall i, j :: 0 <= i < j < |newestFirst(cards)| ==> newestFirst(cards)[i].changedAt >= newestFirst(cards)[j].changedAt {
    FoldPlacedKeepsOrder([], cards);
  }
}

lemma MarksBounded(f: (Numbered, design_Comment) -> Numbered, element: int, acc: Numbered, xs: seq<design_Comment>)
  requires forall a, c :: f(a, c) == Numbered((a.n + 1), (if (c.element == element) then (a.marks + [(a.n + 1)]) else a.marks))
  requires acc.n >= 0
  requires forall m :: m in acc.marks ==> 1 <= m <= acc.n
  ensures Std.Collections.Seq.FoldLeft(f, acc, xs).n == acc.n + |xs|
  ensures forall m :: m in Std.Collections.Seq.FoldLeft(f, acc, xs).marks ==> 1 <= m <= acc.n + |xs|
  decreases |xs|
{
  if |xs| > 0 {
    MarksBounded(f, element, f(acc, xs[0]), xs[1..]);
  }
}

lemma lawEveryMarkIsAChip_ensures(comments: seq<design_Comment>, talk: chat_Conversation, element: int)
  ensures (lawEveryMarkIsAChip(comments, talk, element) == true)
{
  MarksBounded((acc: Numbered, x: design_Comment) => Numbered((acc.n + 1), (if (x.element == element) then (acc.marks + [(acc.n + 1)]) else acc.marks)), element, Numbered(0, design_noIds), chips(comments, talk));
}

lemma PlacesBounded(f: (Counted, design_Step) -> Counted, doc: design_Doc, element: int, s: design_Story, acc: Counted, xs: seq<design_Step>)
  requires forall a, p :: f(a, p) == Counted((a.at + 1), (if carries(doc, element, p) then (a.places + [Place(s.id, s.title, p.id, (a.at + 1), |s.steps|, p.text)]) else a.places))
  requires 0 <= acc.at && acc.at + |xs| <= |s.steps|
  requires forall x :: x in xs ==> x in s.steps
  requires forall pl :: pl in acc.places ==> 1 <= pl.at <= pl.of && exists p :: p in s.steps && p.id == pl.step
  ensures forall pl :: pl in Std.Collections.Seq.FoldLeft(f, acc, xs).places ==> 1 <= pl.at <= pl.of && exists p :: p in s.steps && p.id == pl.step
  decreases |xs|
{
  if |xs| > 0 {
    assert xs[0] in s.steps;
    forall x | x in xs[1..] ensures x in s.steps {
      assert x in xs;
    }
    PlacesBounded(f, doc, element, s, f(acc, xs[0]), xs[1..]);
  }
}

lemma lawAPlaceIsAStepOfItsStory_ensures(doc: design_Doc, element: int)
  ensures (lawAPlaceIsAStepOfItsStory(doc, element) == true)
{
  forall pl | pl in placesOf(doc, element) ensures 1 <= pl.at && pl.at <= pl.of && design_hasStep(doc, pl.step) {
    ProofLib.FoldLeftConcatMember((found: seq<Place>, s: design_Story) => (found + placesIn(doc, element, s)), (s: design_Story) => placesIn(doc, element, s), noPlaces, doc.stories, pl);
    var i :| 0 <= i < |doc.stories| && pl in placesIn(doc, element, doc.stories[i]);
    var s := doc.stories[i];
    PlacesBounded((acc: Counted, p: design_Step) => Counted((acc.at + 1), (if carries(doc, element, p) then (acc.places + [Place(s.id, s.title, p.id, (acc.at + 1), |s.steps|, p.text)]) else acc.places)), doc, element, s, Counted(0, noPlaces), s.steps);
    var p :| p in s.steps && p.id == pl.step;
    assert s in doc.stories;
  }
}

lemma GoneIs(before: design_Doc, after: design_Doc)
  ensures goneStories(before, after) == (var s_map := ProofLib.Filter((s: design_Story) => !(design_hasStory(after, s.id)), before.stories); seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; s.title))
  ensures goneSteps(before, after) == Std.Collections.Seq.FoldLeft((gone: seq<string>, s: design_Story) => (gone + goneIn(after, s)), noWords, ProofLib.Filter((s: design_Story) => design_hasStory(after, s.id), before.stories))
{
}

lemma GoneInIs(after: design_Doc, s: design_Story)
  ensures goneIn(after, s) == (var s_map := ProofLib.Filter((p: design_Step) => !(design_hasStep(after, p.id)), s.steps); seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var p := s_map[i_map]; p.text))
{
}

lemma NothingGone(before: design_Doc, after: design_Doc)
  requires forall s :: s in before.stories ==> design_hasStory(after, s.id) && forall p :: p in s.steps ==> design_hasStep(after, p.id)
  ensures |goneSteps(before, after)| == 0 && |goneStories(before, after)| == 0
{
  forall i | 0 <= i < |before.stories| ensures design_hasStory(after, before.stories[i].id) {
    assert before.stories[i] in before.stories;
  }
  ProofLib.FilterNone((s: design_Story) => !(design_hasStory(after, s.id)), before.stories);
  var kept := ProofLib.Filter((s: design_Story) => design_hasStory(after, s.id), before.stories);
  ProofLib.FilterSubset((s: design_Story) => design_hasStory(after, s.id), before.stories);
  forall i | 0 <= i < |kept| ensures |goneIn(after, kept[i])| == 0 {
    var st := kept[i];
    assert st in before.stories;
    GoneInIs(after, st);
    forall j | 0 <= j < |st.steps| ensures design_hasStep(after, st.steps[j].id) {
      assert st.steps[j] in st.steps;
    }
    ProofLib.FilterNone((p: design_Step) => !(design_hasStep(after, p.id)), st.steps);
  }
  GoneIs(before, after);
  ProofLib.FoldLeftConcatEmpty((gone: seq<string>, s: design_Story) => (gone + goneIn(after, s)), (s: design_Story) => goneIn(after, s), noWords, kept);
}

lemma lawNothingGoesWhenNothingChanged_ensures(doc: design_Doc)
  ensures (lawNothingGoesWhenNothingChanged(doc) == true)
{
  forall s | s in doc.stories ensures design_hasStory(doc, s.id) && forall p :: p in s.steps ==> design_hasStep(doc, p.id) {
  }
  NothingGone(doc, doc);
}

// spec/web/index.md, "One story at a time is written as a draft of its title, sentence and steps, and a draft with changes is not set aside for another"; spec/web/index.md, "Every edit makes the draft one with changes"
lemma AfterStepHolds(f: (seq<design_Step>, design_Step) -> seq<design_Step>, prior: int, nw: design_Step, acc: seq<design_Step>, xs: seq<design_Step>)
  requires forall a, p :: f(a, p) == (if (p.id == prior) then (a + [p, nw]) else (a + [p]))
  ensures forall q :: q in Std.Collections.Seq.FoldLeft(f, acc, xs) ==> q in acc || q in xs || q == nw
  decreases |xs|
{
  if |xs| > 0 {
    AfterStepHolds(f, prior, nw, f(acc, xs[0]), xs[1..]);
    forall q | q in xs[1..] ensures q in xs {
    }
  }
}

lemma addStep_ensures(w: Web, prior: int)
  ensures (inv(w) ==> canAddStep(w, prior) ==> alwaysMakingHasItsPrompt(addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> alwaysAPositionOfTheLog(addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> alwaysOnlyCommentPicks(addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> alwaysAWaitIsForTheProjectShown(addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> alwaysADraftOnlyWhileWriting(addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> alwaysNewStepsComeFromTheCounter(addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> alwaysASendingDraftIsWritten(addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> alwaysOneStoryOutAtATime(addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> alwaysAskingOnlyOnAProject(addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepKeptUntilMadeOrDropped(w, "addStep", addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepOneProjectPerPrompt(w, "addStep", addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepTheDesignNeverGoesBack(w, addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepLookingStartsNoChange(w, "addStep", addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepSwitchedOnce(w, addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepAStoryWaitingForTheServerStaysAsTyped(w, addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepAnEditLeavesChanges(w, "addStep", addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepADraftWithChangesLeavesOnlyBySaveOrDiscard(w, "addStep", addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepWordsWaitingForTheServerStayAsTyped(w, "addStep", addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepOnlySendStartsASend(w, "addStep", addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepOnlyGivingANameNamesTheVisitor(w, "addStep", addStep(w, prior)))
  ensures (inv(w) ==> canAddStep(w, prior) ==> stepOnlyTheAccountMovesTheGate(w, "addStep", addStep(w, prior)))
{
  if inv(w) && canAddStep(w, prior) {
    var n := w.draft.fresh_ + 1;
    var nw := design_Step((0 - n), "", design_noIds);
    if prior != 0 {
      AfterStepHolds((acc: seq<design_Step>, p: design_Step) => (if (p.id == prior) then (acc + [p, nw]) else (acc + [p])), prior, nw, noSteps, w.draft.steps);
    }
  }
}

lemma RemovedIs(w: Web, stepId: int)
  ensures removeStep(w, stepId).draft.steps == ProofLib.Filter((p: design_Step) => (p.id != stepId), w.draft.steps)
{
}

lemma removeStep_ensures(w: Web, stepId: int)
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> alwaysMakingHasItsPrompt(removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> alwaysAPositionOfTheLog(removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> alwaysOnlyCommentPicks(removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> alwaysAWaitIsForTheProjectShown(removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> alwaysADraftOnlyWhileWriting(removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> alwaysNewStepsComeFromTheCounter(removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> alwaysASendingDraftIsWritten(removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> alwaysOneStoryOutAtATime(removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> alwaysAskingOnlyOnAProject(removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepKeptUntilMadeOrDropped(w, "removeStep", removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepOneProjectPerPrompt(w, "removeStep", removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepTheDesignNeverGoesBack(w, removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepLookingStartsNoChange(w, "removeStep", removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepSwitchedOnce(w, removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepAStoryWaitingForTheServerStaysAsTyped(w, removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepAnEditLeavesChanges(w, "removeStep", removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepADraftWithChangesLeavesOnlyBySaveOrDiscard(w, "removeStep", removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepWordsWaitingForTheServerStayAsTyped(w, "removeStep", removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepOnlySendStartsASend(w, "removeStep", removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepOnlyGivingANameNamesTheVisitor(w, "removeStep", removeStep(w, stepId)))
  ensures (inv(w) ==> canRemoveStep(w, stepId) ==> stepOnlyTheAccountMovesTheGate(w, "removeStep", removeStep(w, stepId)))
{
  if inv(w) && canRemoveStep(w, stepId) {
    RemovedIs(w, stepId);
    var kept := ProofLib.Filter((p: design_Step) => (p.id != stepId), w.draft.steps);
    forall q | q in kept ensures q in w.draft.steps {
      ProofLib.FilterMember((p: design_Step) => (p.id != stepId), w.draft.steps, q);
    }
  }
}

// spec/web/index.md, "A step of the draft is linked by picking parts in Design, each pick adding the part or taking it away"
lemma FilterKeepsAll(element: int, xs: seq<int>)
  requires !(element in xs)
  ensures ProofLib.Filter((e: int) => (e != element), xs) == xs
  decreases |xs|
{
  if |xs| == 0 {
    ProofLib.FilterNil((e: int) => (e != element), xs);
  } else {
    ProofLib.FilterCons((e: int) => (e != element), xs);
    FilterKeepsAll(element, xs[1..]);
    assert xs == [xs[0]] + xs[1..];
  }
}

lemma lawPickingTwiceUnlinks_ensures(links: seq<int>, element: int)
  ensures (lawPickingTwiceUnlinks(links, element) == true)
{
  if !(element in links) {
    assert toggled(links, element) == links + [element];
    ProofLib.FilterAppend((e: int) => (e != element), links, element);
    FilterKeepsAll(element, links);
  }
}

// spec/web/index.md, "A step lights the parts linked to it, and each part it lights names that step when picked"
lemma PlacesHaveStep(f: (Counted, design_Step) -> Counted, doc: design_Doc, element: int, s: design_Story, stepId: int, acc: Counted, xs: seq<design_Step>)
  requires forall a, p :: f(a, p) == Counted((a.at + 1), (if carries(doc, element, p) then (a.places + [Place(s.id, s.title, p.id, (a.at + 1), |s.steps|, p.text)]) else a.places))
  requires (exists pl :: pl in acc.places && pl.step == stepId) || (exists p :: p in xs && p.id == stepId && carries(doc, element, p))
  ensures exists pl :: pl in Std.Collections.Seq.FoldLeft(f, acc, xs).places && pl.step == stepId
  decreases |xs|
{
  if |xs| > 0 {
    var next := f(acc, xs[0]);
    if exists pl :: pl in acc.places && pl.step == stepId {
      var pl :| pl in acc.places && pl.step == stepId;
      assert pl in next.places;
    } else if xs[0].id == stepId && carries(doc, element, xs[0]) {
      assert next.places[|next.places| - 1].step == stepId;
    } else {
      var p :| p in xs && p.id == stepId && carries(doc, element, p);
      assert p != xs[0];
      assert p in xs[1..];
    }
    PlacesHaveStep(f, doc, element, s, stepId, next, xs[1..]);
  }
}

lemma lawALitPartNamesItsStep_ensures(doc: design_Doc, stepId: int)
  ensures (lawALitPartNamesItsStep(doc, stepId) == true)
{
  forall e | e in litBy(doc, stepId) ensures exists pl :: pl in placesOf(doc, e) && pl.step == stepId {
    ProofLib.FilterMember((x: int) => design_hasElement(doc, x), linksOfStep(doc, stepId), e);
    var inner := (s: design_Story) => Std.Collections.Seq.FoldLeft((acc: seq<int>, p: design_Step) => (if (p.id == stepId) then (acc + p.links) else acc), design_noIds, s.steps);
    ProofLib.FoldLeftConcatMember((found: seq<int>, s: design_Story) => (found + Std.Collections.Seq.FoldLeft((acc: seq<int>, p: design_Step) => (if (p.id == stepId) then (acc + p.links) else acc), design_noIds, s.steps)), inner, design_noIds, doc.stories, e);
    var i :| 0 <= i < |doc.stories| && e in inner(doc.stories[i]);
    var s := doc.stories[i];
    var piece := (p: design_Step) => (if (p.id == stepId) then p.links else []);
    forall a: seq<int>, p: design_Step ensures (if (p.id == stepId) then (a + p.links) else a) == a + piece(p) {
      if p.id != stepId {
        assert a + [] == a;
      }
    }
    ProofLib.FoldLeftConcatMember((acc: seq<int>, p: design_Step) => (if (p.id == stepId) then (acc + p.links) else acc), piece, design_noIds, s.steps, e);
    var j :| 0 <= j < |s.steps| && e in piece(s.steps[j]);
    var p := s.steps[j];
    assert p.id == stepId && e in p.links;
    assert carries(doc, e, p);
    assert p in s.steps;
    PlacesHaveStep((acc: Counted, q: design_Step) => Counted((acc.at + 1), (if carries(doc, e, q) then (acc.places + [Place(s.id, s.title, q.id, (acc.at + 1), |s.steps|, q.text)]) else acc.places)), doc, e, s, stepId, Counted(0, noPlaces), s.steps);
    var pl :| pl in placesIn(doc, e, s) && pl.step == stepId;
    ProofLib.FoldLeftConcatMember((found: seq<Place>, t: design_Story) => (found + placesIn(doc, e, t)), (t: design_Story) => placesIn(doc, e, t), noPlaces, doc.stories, pl);
  }
}

// spec/web/index.md, "A screen is reached when a chain of clicks from the first screen leads to it, and Stories flags a story with a part on a screen nothing leads to"
lemma SpreadKeeps(h: (seq<int>, Lead) -> seq<int>, doc: design_Doc, r: seq<int>, ls: seq<Lead>, x: int)
  requires forall a, l :: h(a, l) == (if (((l.from in a) && !((l.to in a))) && design_hasScreen(doc, l.to)) then (a + [l.to]) else a)
  requires x in r
  ensures x in Std.Collections.Seq.FoldLeft(h, r, ls)
  decreases |ls|
{
  if |ls| > 0 {
    SpreadKeeps(h, doc, h(r, ls[0]), ls[1..], x);
  }
}

lemma ReachKeeps(g: (seq<int>, design_Screen) -> seq<int>, doc: design_Doc, leads: seq<Lead>, r: seq<int>, ss: seq<design_Screen>, x: int)
  requires forall a, s :: g(a, s) == spread(doc, leads, a)
  requires x in r
  ensures x in Std.Collections.Seq.FoldLeft(g, r, ss)
  decreases |ss|
{
  if |ss| > 0 {
    SpreadKeeps((a: seq<int>, l: Lead) => (if (((l.from in a) && !((l.to in a))) && design_hasScreen(doc, l.to)) then (a + [l.to]) else a), doc, r, leads, x);
    ReachKeeps(g, doc, leads, g(r, ss[0]), ss[1..], x);
  }
}

lemma lawTheFirstScreenIsReached_ensures(doc: design_Doc, leads: seq<Lead>)
  ensures (lawTheFirstScreenIsReached(doc, leads) == true)
{
  if |doc.screens| > 0 {
    var first := nthOr0_web(doc.screens, 0, design_noScreen).id;
    var reached := reachedIn(doc, leads);
    ReachKeeps((r: seq<int>, s: design_Screen) => spread(doc, leads, r), doc, leads, [first], doc.screens, first);
    assert first in reached;
    var kept := Std.Collections.Seq.Filter((s: design_Screen) => !((s.id in reached)), doc.screens);
    forall i | 0 <= i < |kept| ensures kept[i].id != first {
      ProofLib.FilterMember((s: design_Screen) => !((s.id in reached)), doc.screens, kept[i]);
    }
  }
}

lemma OffersHold(account: billing_Account, x: BillingAction)
  ensures x in billingOffers(account) <==> offered(account, x)
{
  ProofLib.FilterMember((offer: BillingAction) => offered(account, offer), [SeePlans, CardAndReceipts, CancelPlan, KeepPlan], x);
}

lemma lawCancelOnlyWhileAPaidPlanRuns_ensures(account: billing_Account)
  ensures (lawCancelOnlyWhileAPaidPlanRuns(account) == true)
{
  OffersHold(account, CancelPlan);
}

lemma lawCancelPlanIsOneBillingTakes_ensures(account: billing_Account)
  ensures (lawCancelPlanIsOneBillingTakes(account) == true)
{
  OffersHold(account, CancelPlan);
}

lemma lawKeepOnlyWhatIsChanging_ensures(account: billing_Account)
  ensures (lawKeepOnlyWhatIsChanging(account) == true)
{
  OffersHold(account, KeepPlan);
}

lemma lawFreeEndsThePlanAsPlanAndBillingDoes_ensures(account: billing_Account, plan: billing__prices_Plan)
  ensures (lawFreeEndsThePlanAsPlanAndBillingDoes(account, plan) == true)
{
  OffersHold(account, CancelPlan);
}

lemma lawOnlyAnOwnerRunsATeam_ensures(t: TeamView)
  ensures (lawOnlyAnOwnerRunsATeam(t) == true)
{
  var o := asOrg(t);
  var runs := (if (identity_may(t.role, ManageMembers) && identity_runsTheTeam(o)) then [RenameTeam, AddPerson, DeleteTeam] else []);
  var leaves := (if identity_canLeave(o) then [LeaveTeam] else []);
  var joins := (if t.role.Invited? then [JoinTeam] else []);
  forall x: TeamAction | x == RenameTeam || x == AddPerson || x == DeleteTeam
    ensures x in teamActions(t) ==> x in runs
  {
    ProofLib.FilterMember((set_x: TeamAction) => !((set_x in runs)), leaves, x);
    ProofLib.FilterMember((set_x: TeamAction) => !((set_x in (runs + Std.Collections.Seq.Filter((set_x: TeamAction) => !((set_x in runs)), leaves)))), joins, x);
  }
}

lemma OpenTeamsAreOpen(ms: seq<Membership>, m: Membership)
  requires m in openTeams(ms)
  ensures m in ms && m.team && m.phase.Active?
{
  ProofLib.FilterMember((m: Membership) => (m.team && m.phase.Active?), ms, m);
}

lemma TeamsAreOpen(ms: seq<Membership>, m: Membership)
  requires m in teamsOf(ms)
  ensures m in ms && m.team && m.phase.Active?
{
  ProofLib.FilterMember((m: Membership) => identity_belongs(m.watched), openTeams(ms), m);
  OpenTeamsAreOpen(ms, m);
}

lemma lawPeopleListsOnlyOpenTeams_ensures(ms: seq<Membership>)
  ensures (lawPeopleListsOnlyOpenTeams(ms) == true)
{
  forall m | m in openTeams(ms) ensures m.phase.Active? {
    OpenTeamsAreOpen(ms, m);
  }
  forall m | m in teamsOf(ms) ensures m.phase.Active? {
    TeamsAreOpen(ms, m);
  }
}

lemma lawJoinOnlyAWaitingInvite_ensures(ms: seq<Membership>, org: string)
  ensures (lawJoinOnlyAWaitingInvite(ms, org) == true)
{
  if inviteSeen(ms, org).JoinIt? {
    var m :| m in openTeams(ms) && m.org == org && m.watched.Invited?;
    OpenTeamsAreOpen(ms, m);
  }
}

lemma lawADeletedTeamIsNeitherJoinedNorIn_ensures(ms: seq<Membership>, org: string)
  ensures (lawADeletedTeamIsNeitherJoinedNorIn(ms, org) == true)
{
  if inviteSeen(ms, org).JoinIt? {
    var m :| m in openTeams(ms) && m.org == org && m.watched.Invited?;
    OpenTeamsAreOpen(ms, m);
  } else if inviteSeen(ms, org).AlreadyIn? {
    var m :| m in openTeams(ms) && m.org == org && identity_belongs(m.watched);
    OpenTeamsAreOpen(ms, m);
  }
}

// spec/web/index.md, "The composer's chips are the open comments no send has taken, in the order they were made, and a chip whose part was deleted says so"
lemma ChipsAre(comments: seq<design_Comment>, talk: chat_Conversation)
  ensures chips(comments, talk) == ProofLib.Filter((x: design_Comment) => (x.state.Open? && !((x.id in taken(talk)))), comments)
{
}

lemma lawAnOpenCommentIsAChipOrTaken_ensures(comments: seq<design_Comment>, talk: chat_Conversation)
  ensures (lawAnOpenCommentIsAChipOrTaken(comments, talk) == true)
{
  ChipsAre(comments, talk);
  forall x | x in comments && x.state.Open? && !(x.id in taken(talk)) ensures x in chips(comments, talk) {
    ProofLib.FilterMember((x: design_Comment) => (x.state.Open? && !((x.id in taken(talk)))), comments, x);
  }
}

lemma lawOnlyARunningOrWaitingSendHoldsChips_ensures(comments: seq<design_Comment>, talk: chat_Conversation)
  ensures (lawOnlyARunningOrWaitingSendHoldsChips(comments, talk) == true)
{
  ChipsAre(comments, talk);
  forall x | x in comments && x.state.Open? && !(x in chips(comments, talk)) ensures (talk.busy && (x.id in talk.current.comments)) || (exists t :: t in talk.queue && (x.id in t.comments)) {
    ProofLib.FilterMember((x: design_Comment) => (x.state.Open? && !((x.id in taken(talk)))), comments, x);
    ProofLib.FoldLeftConcatMember((ids: seq<int>, t: chat_Turn) => (ids + t.comments), (t: chat_Turn) => t.comments, (if talk.busy then talk.current.comments else design_noIds), talk.queue, x.id);
    if !(x.id in (if talk.busy then talk.current.comments else design_noIds)) {
      var i :| 0 <= i < |talk.queue| && x.id in talk.queue[i].comments;
      assert talk.queue[i] in talk.queue;
    }
  }
}

// spec/web/index.md, "A send of this page that fails, is stopped or is cancelled gives its words back to an empty composer"
lemma SentAfterIs(w: Web, project: string, turn: int, finish: chat_Phase, text: string)
  ensures (turn in w.sent) ==> sendEnded(w, project, turn, finish, text).sent == ProofLib.Filter((t: int) => (t != turn), w.sent)
{
}

lemma sendEnded_ensures(w: Web, project: string, turn: int, finish: chat_Phase, text: string)
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> alwaysMakingHasItsPrompt(sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> alwaysAPositionOfTheLog(sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> alwaysOnlyCommentPicks(sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> alwaysAWaitIsForTheProjectShown(sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> alwaysADraftOnlyWhileWriting(sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> alwaysNewStepsComeFromTheCounter(sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> alwaysASendingDraftIsWritten(sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> alwaysOneStoryOutAtATime(sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> alwaysAskingOnlyOnAProject(sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepKeptUntilMadeOrDropped(w, "sendEnded", sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepOneProjectPerPrompt(w, "sendEnded", sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepTheDesignNeverGoesBack(w, sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepLookingStartsNoChange(w, "sendEnded", sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepSwitchedOnce(w, sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepAStoryWaitingForTheServerStaysAsTyped(w, sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepAnEditLeavesChanges(w, "sendEnded", sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepADraftWithChangesLeavesOnlyBySaveOrDiscard(w, "sendEnded", sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepWordsWaitingForTheServerStayAsTyped(w, "sendEnded", sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepOnlySendStartsASend(w, "sendEnded", sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepOnlyGivingANameNamesTheVisitor(w, "sendEnded", sendEnded(w, project, turn, finish, text)))
  ensures (inv(w) ==> canSendEnded(w, project, turn, finish, text) ==> stepOnlyTheAccountMovesTheGate(w, "sendEnded", sendEnded(w, project, turn, finish, text)))
{
  if inv(w) && canSendEnded(w, project, turn, finish, text) {
    SentAfterIs(w, project, turn, finish, text);
    if turn in w.sent {
      var kept := ProofLib.Filter((t: int) => (t != turn), w.sent);
      forall t | t in kept ensures t >= 1 {
        ProofLib.FilterMember((t: int) => (t != turn), w.sent, t);
      }
    }
  }
}

lemma lawALineIsTidiedUpExactlyWhileItIsFixed_ensures(b: builds_Build)
  ensures (lawALineIsTidiedUpExactlyWhileItIsFixed(b) == true)
{
  forall l | l in linesOf(b) ensures l.doing.TidyingUp? == l.state.Repairing? {
    LineIsKnown(b, l);
  }
}

lemma lawALineSaysTheStageItIsIn_ensures(b: builds_Build)
  ensures (lawALineSaysTheStageItIsIn(b) == true)
{
  forall l | l in linesOf(b) ensures l.doing.TidyingUp? || ((l.doing.PlanningIt? == (stageAt(b) == 0)) && (!(l.doing.CheckingIt?) || (stageAt(b) == 2))) {
    LineIsKnown(b, l);
  }
}

lemma LinesWhenChecking(b: builds_Build)
  requires stageAt(b) == 2
  ensures linesOf(b) == (var s_map := b.asked; seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; checkingLine(b, s))) + ProofLib.Filter((p: Line) => (!p.state.Done?), buildSteps(b))
{
}

lemma StepIsKnown(b: builds_Build, l: Line)
  requires l in buildSteps(b)
  ensures l.doing == doingAs(l.state, BuildingStory)
{
  var k :| 0 <= k < |buildSteps(b)| && buildSteps(b)[k] == l;
}

lemma LineIsKnown(b: builds_Build, l: Line)
  requires l in linesOf(b)
  ensures (l.doing.PlanningIt? && !l.state.Repairing? && stageAt(b) == 0)
    || (l.doing == doingAs(l.state, BuildingStory) && (stageAt(b) == 1 || stageAt(b) == 2))
    || (l.doing == doingAs(l.state, CheckingIt) && stageAt(b) == 2)
{
  var at := stageAt(b);
  if at == 0 {
    var lines := seq(|b.asked|, i requires 0 <= i < |b.asked| => planningLine(b, b.asked[i]));
    assert linesOf(b) == lines;
    var k :| 0 <= k < |lines| && lines[k] == l;
  } else if at == 1 {
    StepIsKnown(b, l);
  } else if at == 2 {
    LinesWhenChecking(b);
    if l in ProofLib.Filter((p: Line) => (!p.state.Done?), buildSteps(b)) {
      ProofLib.FilterMember((p: Line) => (!p.state.Done?), buildSteps(b), l);
      StepIsKnown(b, l);
    } else {
      var k :| 0 <= k < |b.asked| && l == checkingLine(b, b.asked[k]);
    }
  } else {
    assert linesOf(b) == [];
  }
}

lemma lawOnlyAnOpenOrderIsPaid_ensures(account: billing_Account, order: string)
  ensures (lawOnlyAnOpenOrderIsPaid(account, order) == true)
{
  AnOpenOrderIsOrdered(account, order);
}

lemma AnOpenOrderIsOrdered(a: billing_Account, order: string)
  ensures billing_orderAt(a, order).stage.Open? ==> billing_ordered(a, order)
  decreases |a.orders|
{
  reveal Std.Collections.Seq.Filter();
  if |a.orders| > 0 {
    var b := a.(orders := a.orders[1..]);
    AnOpenOrderIsOrdered(b, order);
    if a.orders[0].id == order {
      assert a.orders[0] in a.orders;
    } else {
      assert billing_orderAt(a, order) == billing_orderAt(b, order);
      assert forall o :: o in b.orders ==> o in a.orders;
    }
  }
}

// spec/web/index.md, "A search offers only names no one holds, each at its price for a year, and buying one needs a paid plan"
lemma lawEveryOfferIsFreeAndPriced_ensures(offers: seq<DomainOffer>)
  ensures (lawEveryOfferIsFreeAndPriced(offers) == true)
{
  forall o | o in offers || o in domainsOffered(offers) ensures (o in domainsOffered(offers)) == (o in offers && o.available && o.price > 0) {
    ProofLib.FilterMember((o: DomainOffer) => (o.available && (o.price > 0)), offers, o);
  }
}

// spec/web/index.md, "A project's sends are the turns of its conversation that asked the model, each listed with a way to its record"
lemma lawEverySendThatAskedIsListed_ensures(conversation: chat_Conversation)
  ensures (lawEverySendThatAskedIsListed(conversation) == true)
{
  var xs := if (conversation.current.id > 0) then (conversation.done + [conversation.current]) else conversation.done;
  var sends := ProofLib.Filter((t: chat_Turn) => (|t.calls| > 0), xs);
  assert sendsOf(conversation) == sends;
  forall i | 0 <= i < |sends| ensures !(|sends[i].calls| == 0) {
    ProofLib.FilterMember((t: chat_Turn) => (|t.calls| > 0), xs, sends[i]);
  }
  ProofLib.FilterNone((t: chat_Turn) => (|t.calls| == 0), sends);
  if conversation.current.id > 0 {
    ProofLib.FilterAppend((t: chat_Turn) => (|t.calls| > 0), conversation.done, conversation.current);
  }
}

lemma lawAnUndoneChangeIsNotListed_ensures(made: seq<Made>, cursor: int, built: int)
  ensures (lawAnUndoneChangeIsNotListed(made, cursor, built) == true)
{
  if forall m :: m in made ==> m.parent < m.version {
    var line := lineOf(made, cursor);
    WalkKeepsChain(made, cursor, walkFrom(cursor), made, (walk: Walk, m: Made) => walkOn(made, walk));
    var listed := changesSince(made, cursor, built);
    forall v | v in listed && v != cursor
      ensures exists w :: w in listed && w != v && parentIn(made, w) == v
    {
      ProofLib.FilterMember((v: int) => (v > built), line, v);
      var j :| 0 <= j < |line| && line[j] == v;
      assert j > 0;
      var w := line[j - 1];
      assert parentIn(made, w) == v;
      ParentBelow(made, w);
      ProofLib.FilterMember((v: int) => (v > built), line, w);
      assert w in listed;
    }
  }
}

lemma WalkKeepsChain(made: seq<Made>, cursor: int, w: Walk, xs: seq<Made>, f: (Walk, Made) -> Walk)
  requires forall a: Walk, m: Made :: f(a, m) == walkOn(made, a)
  requires |w.line| == 0 ==> w.at == cursor
  requires |w.line| > 0 ==> w.line[0] == cursor && w.at == parentIn(made, w.line[|w.line| - 1])
  requires forall i :: 0 <= i < |w.line| ==> w.line[i] >= 0
  requires forall i :: 0 < i < |w.line| ==> parentIn(made, w.line[i - 1]) == w.line[i]
  ensures var r := Std.Collections.Seq.FoldLeft(f, w, xs);
    (|r.line| > 0 ==> r.line[0] == cursor)
    && (forall i :: 0 <= i < |r.line| ==> r.line[i] >= 0)
    && (forall i :: 0 < i < |r.line| ==> parentIn(made, r.line[i - 1]) == r.line[i])
  decreases |xs|
{
  if |xs| > 0 {
    var next := f(w, xs[0]);
    assert next == walkOn(made, w);
    if w.at >= 0 {
      assert next.line == w.line + [w.at];
      forall i | 0 < i < |next.line| ensures parentIn(made, next.line[i - 1]) == next.line[i] {
        if i < |w.line| {
          assert next.line[i - 1] == w.line[i - 1] && next.line[i] == w.line[i];
        }
      }
    }
    WalkKeepsChain(made, cursor, next, xs[1..], f);
  }
}

lemma ParentBelow(made: seq<Made>, x: int)
  requires forall m :: m in made ==> m.parent < m.version
  ensures parentIn(made, x) == -1 || parentIn(made, x) < x
{
  FoldParentBelow(made, x, -1, (found: int, m: Made) => (if (m.version == x) then m.parent else found));
}

lemma FoldParentBelow(xs: seq<Made>, x: int, init: int, f: (int, Made) -> int)
  requires forall found: int, m: Made :: f(found, m) == (if m.version == x then m.parent else found)
  requires forall m :: m in xs ==> m.parent < m.version
  requires init == -1 || init < x
  ensures Std.Collections.Seq.FoldLeft(f, init, xs) == -1 || Std.Collections.Seq.FoldLeft(f, init, xs) < x
  decreases |xs|
{
  if |xs| > 0 {
    FoldParentBelow(xs[1..], x, f(init, xs[0]), f);
  }
}

// spec/web/index.md, "A draft saves what the design still holds, and as new what went while it was open"
lemma lawADraftSavesOnlyWhatTheDesignHolds_ensures(doc: design_Doc, d: Draft)
  ensures (lawADraftSavesOnlyWhatTheDesignHolds(doc, d) == true)
{
  forall p, e | p in d.steps && e in keptLinks(doc, p)
    ensures exists x :: x in doc.elements && x.id == e
  {
    ProofLib.FilterMember((e: int) => design_hasElement(doc, e), p.links, e);
  }
}

lemma VisitorCommentsFilter(comments: seq<design_Comment>, owned: seq<int>)
  ensures design_visitorComments(comments, owned) == ProofLib.Filter((c: design_Comment) => (c.visitor && (c.id in owned)), comments)
{
}

lemma lawAVisitorSeesOnlyTheirOwnComments_ensures(comments: seq<design_Comment>, owned: seq<int>)
  ensures (lawAVisitorSeesOnlyTheirOwnComments(comments, owned) == true)
{
  VisitorCommentsFilter(comments, owned);
  var visible := design_visitorComments(comments, owned);
  forall c | c in visible ensures c.visitor && c.id in owned {
    ProofLib.FilterMember((c: design_Comment) => (c.visitor && (c.id in owned)), comments, c);
  }
  forall c | c in comments && c.visitor && c.id in owned ensures c in visible {
    ProofLib.FilterMember((c: design_Comment) => (c.visitor && (c.id in owned)), comments, c);
  }
}
