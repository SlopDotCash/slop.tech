// spec/web/index.md, "My projects lists the live projects and Deleted the deleted ones, each most recently changed first"; spec/web/index.md, "A part belongs to each story step linked to it or to a part it is inside"; spec/web/index.md, "The composer's chips are the open comments in the order they were made, and a chip whose part was deleted says so"; spec/web/index.md, "A delete says which steps and stories went with it"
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

lemma lawEveryMarkIsAChip_ensures(comments: seq<design_Comment>, element: int)
  ensures (lawEveryMarkIsAChip(comments, element) == true)
{
  MarksBounded((acc: Numbered, c: design_Comment) => Numbered((acc.n + 1), (if (c.element == element) then (acc.marks + [(acc.n + 1)]) else acc.marks)), element, Numbered(0, design_noIds), chips(comments));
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
