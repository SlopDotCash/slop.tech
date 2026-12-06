// spec/web/index.md, "My projects lists the live projects and Deleted the deleted ones, each most recently changed first"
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
