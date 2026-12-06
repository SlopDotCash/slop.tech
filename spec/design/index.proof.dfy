// spec/design/index.md, "A link has both its ends, and every element is on a screen of its document"; spec/design/index.md, "Ids come only from the counter, which never goes back, so an id never changes and is never used again"; spec/design/index.md, "A comment leaves the queue only when a landed turn sent it or someone dismissed it"
lemma ShownFacts(d: Design)
  requires inv(d)
  ensures shown(d) == d.revisions[d.cursor] && shown(d) in d.revisions
  ensures whole(shownDoc(d)) && idsBelow(shownDoc(d), d.nextId)
{
  assert d.revisions[d.cursor] in d.revisions;
}

lemma WholeLike(doc: Doc, nd: Doc)
  requires whole(doc)
  requires nd.elements == doc.elements && nd.stories == doc.stories
  requires forall s :: s in doc.screens ==> exists t :: t in nd.screens && t.id == s.id
  ensures whole(nd)
{
  forall el | el in nd.elements ensures hasScreen(nd, el.screen) {
    assert hasScreen(doc, el.screen);
    var s :| s in doc.screens && s.id == el.screen;
    var t :| t in nd.screens && t.id == s.id;
  }
  forall st | st in nd.stories ensures forall p :: p in st.steps ==> forall x :: x in p.links ==> hasElement(nd, x) {
    forall p | p in st.steps ensures forall x :: x in p.links ==> hasElement(nd, x) {
      forall x | x in p.links ensures hasElement(nd, x) {
        assert hasElement(doc, x);
      }
    }
  }
}

lemma WholeFewerStories(doc: Doc, nd: Doc)
  requires whole(doc)
  requires nd.screens == doc.screens && nd.elements == doc.elements
  requires forall st :: st in nd.stories ==> st in doc.stories
  ensures whole(nd)
{
  forall el | el in nd.elements ensures hasScreen(nd, el.screen) {
    assert hasScreen(doc, el.screen);
  }
  forall st | st in nd.stories ensures forall p :: p in st.steps ==> forall x :: x in p.links ==> hasElement(nd, x) {
    assert st in doc.stories;
    forall p | p in st.steps ensures forall x :: x in p.links ==> hasElement(nd, x) {
      forall x | x in p.links ensures hasElement(nd, x) {
        assert hasElement(doc, x);
      }
    }
  }
}

lemma IdsSub(doc: Doc, nd: Doc, n: int)
  requires idsBelow(doc, n)
  requires forall s :: s in nd.screens ==> exists t :: t in doc.screens && t.id == s.id
  requires forall el :: el in nd.elements ==> el in doc.elements
  requires forall st :: st in nd.stories ==> st in doc.stories
  ensures idsBelow(nd, n)
{
  forall s | s in nd.screens ensures 0 < s.id && s.id < n {
    var t :| t in doc.screens && t.id == s.id;
  }
  forall el | el in nd.elements ensures 0 < el.id && el.id < n {
    assert el in doc.elements;
  }
  forall st | st in nd.stories ensures 0 < st.id && st.id < n && forall p :: p in st.steps ==> 0 < p.id && p.id < n {
    assert st in doc.stories;
  }
}

lemma LinksAppend(d: Design, v: Revision)
  requires alwaysALinkHasBothEnds(d) && whole(v.doc)
  ensures alwaysALinkHasBothEnds(withVersion(v, d))
{
  forall r | r in withVersion(v, d).revisions ensures whole(r.doc) {
    if r != v {
      assert r in d.revisions;
    }
  }
}

lemma IdsAppend(d: Design, v: Revision)
  requires alwaysIdsComeFromTheCounter(d) && idsBelow(v.doc, d.nextId)
  ensures alwaysIdsComeFromTheCounter(withVersion(v, d))
{
  forall r | r in withVersion(v, d).revisions ensures idsBelow(r.doc, d.nextId) {
    if r != v {
      assert r in d.revisions;
    }
  }
}

lemma SameIdsCover(xs: seq<Screen>, ys: seq<Screen>)
  requires |ys| == |xs|
  requires forall i :: 0 <= i < |xs| ==> ys[i].id == xs[i].id
  ensures forall s :: s in xs ==> exists t :: t in ys && t.id == s.id
  ensures forall s :: s in ys ==> exists t :: t in xs && t.id == s.id
{
  forall s | s in xs ensures exists t :: t in ys && t.id == s.id {
    var i :| 0 <= i < |xs| && xs[i] == s;
    assert ys[i] in ys;
  }
  forall s | s in ys ensures exists t :: t in xs && t.id == s.id {
    var i :| 0 <= i < |ys| && ys[i] == s;
    assert xs[i] in xs;
  }
}

lemma SwapCovers(xs: seq<Screen>, ys: seq<Screen>, a: Screen, b: Screen)
  requires a in xs && b in xs && |ys| == |xs|
  requires forall i :: 0 <= i < |xs| ==> ys[i] == (if xs[i] == a then b else if xs[i] == b then a else xs[i])
  ensures forall s :: s in xs ==> exists t :: t in ys && t.id == s.id
  ensures forall s :: s in ys ==> exists t :: t in xs && t.id == s.id
{
  var ia :| 0 <= ia < |xs| && xs[ia] == a;
  var ib :| 0 <= ib < |xs| && xs[ib] == b;
  forall s | s in xs ensures exists t :: t in ys && t.id == s.id {
    var i :| 0 <= i < |xs| && xs[i] == s;
    if s == a {
      assert ys[ib] == s;
      assert ys[ib] in ys;
    } else if s == b {
      assert ys[ia] == s;
      assert ys[ia] in ys;
    } else {
      assert ys[i] == s;
      assert ys[i] in ys;
    }
  }
  forall s | s in ys ensures exists t :: t in xs && t.id == s.id {
    var i :| 0 <= i < |ys| && ys[i] == s;
    assert s == a || s == b || s == xs[i];
  }
}

lemma ScreensLinks(d: Design, why: Why, nd: Doc)
  requires alwaysALinkHasBothEnds(d) && whole(shownDoc(d))
  requires nd.elements == shownDoc(d).elements && nd.stories == shownDoc(d).stories
  requires forall s :: s in shownDoc(d).screens ==> exists t :: t in nd.screens && t.id == s.id
  ensures alwaysALinkHasBothEnds(withVersion(Revision(why, d.cursor, nd), d))
{
  WholeLike(shownDoc(d), nd);
  LinksAppend(d, Revision(why, d.cursor, nd));
}

lemma ScreensIds(d: Design, why: Why, nd: Doc)
  requires alwaysIdsComeFromTheCounter(d) && idsBelow(shownDoc(d), d.nextId)
  requires nd.elements == shownDoc(d).elements && nd.stories == shownDoc(d).stories
  requires forall s :: s in nd.screens ==> exists t :: t in shownDoc(d).screens && t.id == s.id
  ensures alwaysIdsComeFromTheCounter(withVersion(Revision(why, d.cursor, nd), d))
{
  IdsSub(shownDoc(d), nd, d.nextId);
  IdsAppend(d, Revision(why, d.cursor, nd));
}

lemma EditTextLinks(d: Design, element: int, page: string, by_: Sender)
  requires inv(d) && canEditText(d, element, page, by_)
  ensures alwaysALinkHasBothEnds(editText(d, element, page, by_))
{
  var nd := shownDoc(d).(screens := (var s_map := shownDoc(d).screens; seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; (if onScreenOf(shownDoc(d), element, s) then s.(page := page) else s))));
  SameIdsCover(shownDoc(d).screens, nd.screens);
  ShownFacts(d);
  ScreensLinks(d, Edited, nd);
}

lemma EditTextIds(d: Design, element: int, page: string, by_: Sender)
  requires inv(d) && canEditText(d, element, page, by_)
  ensures alwaysIdsComeFromTheCounter(editText(d, element, page, by_))
{
  var nd := shownDoc(d).(screens := (var s_map := shownDoc(d).screens; seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; (if onScreenOf(shownDoc(d), element, s) then s.(page := page) else s))));
  SameIdsCover(shownDoc(d).screens, nd.screens);
  ShownFacts(d);
  ScreensIds(d, Edited, nd);
}

lemma RenameScreenLinks(d: Design, screen: int, name: string, by_: Sender)
  requires inv(d) && canRenameScreen(d, screen, name, by_)
  ensures alwaysALinkHasBothEnds(renameScreen(d, screen, name, by_))
{
  var nd := shownDoc(d).(screens := (var s_map := shownDoc(d).screens; seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; (if (s.id == screen) then s.(name := name) else s))));
  SameIdsCover(shownDoc(d).screens, nd.screens);
  ShownFacts(d);
  ScreensLinks(d, Edited, nd);
}

lemma RenameScreenIds(d: Design, screen: int, name: string, by_: Sender)
  requires inv(d) && canRenameScreen(d, screen, name, by_)
  ensures alwaysIdsComeFromTheCounter(renameScreen(d, screen, name, by_))
{
  var nd := shownDoc(d).(screens := (var s_map := shownDoc(d).screens; seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; (if (s.id == screen) then s.(name := name) else s))));
  SameIdsCover(shownDoc(d).screens, nd.screens);
  ShownFacts(d);
  ScreensIds(d, Edited, nd);
}

lemma MoveScreenLinks(d: Design, at: int, target: int, by_: Sender)
  requires inv(d) && canMoveScreen(d, at, target, by_)
  ensures alwaysALinkHasBothEnds(moveScreen(d, at, target, by_))
{
  var nd := shownDoc(d).(screens := (var s_map := shownDoc(d).screens; seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; (if (s == nthOr1_design(shownDoc(d).screens, at, noScreen)) then nthOr1_design(shownDoc(d).screens, target, noScreen) else (if (s == nthOr1_design(shownDoc(d).screens, target, noScreen)) then nthOr1_design(shownDoc(d).screens, at, noScreen) else s)))));
  var xs := shownDoc(d).screens;
  assert nthOr1_design(xs, at, noScreen) == xs[at] && nthOr1_design(xs, target, noScreen) == xs[target];
  assert xs[at] in xs && xs[target] in xs;
  SwapCovers(xs, nd.screens, xs[at], xs[target]);
  ShownFacts(d);
  ScreensLinks(d, Edited, nd);
}

lemma MoveScreenIds(d: Design, at: int, target: int, by_: Sender)
  requires inv(d) && canMoveScreen(d, at, target, by_)
  ensures alwaysIdsComeFromTheCounter(moveScreen(d, at, target, by_))
{
  var nd := shownDoc(d).(screens := (var s_map := shownDoc(d).screens; seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; (if (s == nthOr1_design(shownDoc(d).screens, at, noScreen)) then nthOr1_design(shownDoc(d).screens, target, noScreen) else (if (s == nthOr1_design(shownDoc(d).screens, target, noScreen)) then nthOr1_design(shownDoc(d).screens, at, noScreen) else s)))));
  var xs := shownDoc(d).screens;
  assert nthOr1_design(xs, at, noScreen) == xs[at] && nthOr1_design(xs, target, noScreen) == xs[target];
  assert xs[at] in xs && xs[target] in xs;
  SwapCovers(xs, nd.screens, xs[at], xs[target]);
  ShownFacts(d);
  ScreensIds(d, Edited, nd);
}

lemma TidiedIs(doc: Doc)
  ensures tidied(doc) == doc.(stories := (var s_map := ProofLib.Filter((s: Story) => ((|s.steps| == 0) || (exists p :: p in s.steps && survives(doc, p))), doc.stories); seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; tidyStory(doc, s))))
{
}

lemma TidyStoryIs(doc: Doc, s: Story)
  ensures tidyStory(doc, s) == s.(steps := (var s_map := ProofLib.Filter((p: Step) => survives(doc, p), s.steps); seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var p := s_map[i_map]; p.(links := ProofLib.Filter((e: int) => hasElement(doc, e), p.links)))))
{
}

lemma TidyStoryFacts(doc: Doc, s: Story)
  ensures tidyStory(doc, s).id == s.id
  ensures forall q :: q in tidyStory(doc, s).steps ==> (exists p :: p in s.steps && p.id == q.id) && (forall x :: x in q.links ==> hasElement(doc, x))
{
  TidyStoryIs(doc, s);
  var kept := ProofLib.Filter((p: Step) => survives(doc, p), s.steps);
  var steps := tidyStory(doc, s).steps;
  assert |steps| == |kept|;
  forall q | q in steps ensures (exists p :: p in s.steps && p.id == q.id) && (forall x :: x in q.links ==> hasElement(doc, x)) {
    var i :| 0 <= i < |steps| && steps[i] == q;
    var orig := kept[i];
    assert orig in kept;
    ProofLib.FilterMember((p: Step) => survives(doc, p), s.steps, orig);
    assert q.id == orig.id;
    assert q.links == ProofLib.Filter((e: int) => hasElement(doc, e), orig.links);
    forall x | x in q.links ensures hasElement(doc, x) {
      ProofLib.FilterMember((e: int) => hasElement(doc, e), orig.links, x);
    }
  }
}

lemma TidiedFacts(doc: Doc)
  ensures tidied(doc).screens == doc.screens && tidied(doc).elements == doc.elements
  ensures forall t :: t in tidied(doc).stories ==> exists s :: s in doc.stories && t.id == s.id && (forall q :: q in t.steps ==> (exists p :: p in s.steps && p.id == q.id) && (forall x :: x in q.links ==> hasElement(doc, x)))
{
  TidiedIs(doc);
  var kept := ProofLib.Filter((s: Story) => ((|s.steps| == 0) || (exists p :: p in s.steps && survives(doc, p))), doc.stories);
  var stories := tidied(doc).stories;
  assert |stories| == |kept|;
  forall t | t in stories ensures exists s :: s in doc.stories && t.id == s.id && (forall q :: q in t.steps ==> (exists p :: p in s.steps && p.id == q.id) && (forall x :: x in q.links ==> hasElement(doc, x))) {
    var i :| 0 <= i < |stories| && stories[i] == t;
    var orig := kept[i];
    assert orig in kept;
    ProofLib.FilterMember((s: Story) => ((|s.steps| == 0) || (exists p :: p in s.steps && survives(doc, p))), doc.stories, orig);
    assert t == tidyStory(doc, orig);
    TidyStoryFacts(doc, orig);
  }
}

lemma WholeTidied(doc: Doc)
  requires forall el :: el in doc.elements ==> hasScreen(doc, el.screen)
  ensures whole(tidied(doc))
{
  TidiedFacts(doc);
  var y := tidied(doc);
  forall el | el in y.elements ensures hasScreen(y, el.screen) {
    assert hasScreen(doc, el.screen);
    var s :| s in doc.screens && s.id == el.screen;
    assert s in y.screens;
  }
  forall t | t in y.stories ensures forall q :: q in t.steps ==> forall x :: x in q.links ==> hasElement(y, x) {
    var s :| s in doc.stories && t.id == s.id && (forall q :: q in t.steps ==> (exists p :: p in s.steps && p.id == q.id) && (forall x :: x in q.links ==> hasElement(doc, x)));
    forall q | q in t.steps ensures forall x :: x in q.links ==> hasElement(y, x) {
      forall x | x in q.links ensures hasElement(y, x) {
        assert hasElement(doc, x);
        var w :| w in doc.elements && w.id == x;
        assert w in y.elements;
      }
    }
  }
}

lemma IdsTidied(doc: Doc, n: int)
  requires idsBelow(doc, n)
  ensures idsBelow(tidied(doc), n)
{
  TidiedFacts(doc);
  var y := tidied(doc);
  forall t | t in y.stories ensures 0 < t.id && t.id < n && forall q :: q in t.steps ==> 0 < q.id && q.id < n {
    var s :| s in doc.stories && t.id == s.id && (forall q :: q in t.steps ==> (exists p :: p in s.steps && p.id == q.id) && (forall x :: x in q.links ==> hasElement(doc, x)));
    forall q | q in t.steps ensures 0 < q.id && q.id < n {
      var p :| p in s.steps && p.id == q.id;
    }
  }
}

lemma WholeLanded(c: Doc, start: int)
  requires whole(c)
  ensures whole(landed(c, start))
{
  var l := landed(c, start);
  forall el | el in l.elements ensures hasScreen(l, el.screen) {
    var i :| 0 <= i < |l.elements| && l.elements[i] == el;
    var o := c.elements[i];
    assert o in c.elements;
    assert el.screen == idOf(o.screen, start);
    assert hasScreen(c, o.screen);
    var s :| s in c.screens && s.id == o.screen;
    var j :| 0 <= j < |c.screens| && c.screens[j] == s;
    assert l.screens[j].id == idOf(s.id, start);
    assert l.screens[j] in l.screens;
  }
  forall t | t in l.stories ensures forall q :: q in t.steps ==> forall x :: x in q.links ==> hasElement(l, x) {
    var i :| 0 <= i < |l.stories| && l.stories[i] == t;
    var os := c.stories[i];
    assert os in c.stories;
    forall q | q in t.steps ensures forall x :: x in q.links ==> hasElement(l, x) {
      var k :| 0 <= k < |t.steps| && t.steps[k] == q;
      var op := os.steps[k];
      assert op in os.steps;
      forall x | x in q.links ensures hasElement(l, x) {
        var m :| 0 <= m < |q.links| && q.links[m] == x;
        var ox := op.links[m];
        assert ox in op.links;
        assert x == idOf(ox, start);
        assert hasElement(c, ox);
        var oe :| oe in c.elements && oe.id == ox;
        var j :| 0 <= j < |c.elements| && c.elements[j] == oe;
        assert l.elements[j].id == x;
        assert l.elements[j] in l.elements;
      }
    }
  }
}

lemma DeleteElementIs(d: Design, element: int, page: string, by_: Sender)
  ensures deleteElement(d, element, page, by_) == withVersion(Revision(Deleted, d.cursor, tidied(Doc((var s_map := shownDoc(d).screens; seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; (if onScreenOf(shownDoc(d), element, s) then s.(page := page) else s))), ProofLib.Filter((e: Element) => !(gone(e, element)), shownDoc(d).elements), shownDoc(d).stories))), d)
{
}

lemma DeleteScreenIs(d: Design, screen: int, by_: Sender)
  ensures deleteScreen(d, screen, by_) == withVersion(Revision(Deleted, d.cursor, tidied(Doc(ProofLib.Filter((s: Screen) => (s.id != screen), shownDoc(d).screens), ProofLib.Filter((e: Element) => (e.screen != screen), shownDoc(d).elements), shownDoc(d).stories))), d)
{
}

lemma DeleteStoryIs(d: Design, story: int, by_: Sender)
  ensures deleteStory(d, story, by_) == withVersion(Revision(StoryEdited, d.cursor, shownDoc(d).(stories := ProofLib.Filter((s: Story) => (s.id != story), shownDoc(d).stories))), d)
{
}

lemma ElementsKept(d: Design, after: Design)
  requires inv(d)
  requires after.cursor == |d.revisions| && |after.revisions| == |d.revisions| + 1 && after.nextId == d.nextId
  requires shownDoc(after) == after.revisions[|d.revisions|].doc
  requires forall el :: el in shownDoc(after).elements ==> el in shownDoc(d).elements
  ensures stepIdsAreNeverUsedAgain(d, after)
{
  ShownFacts(d);
  forall el | el in shownDoc(after).elements ensures el.id >= d.nextId || exists r :: r in d.revisions && hasElement(r.doc, el.id) {
    assert el in shown(d).doc.elements;
    assert hasElement(shown(d).doc, el.id);
  }
}

lemma applyTurn_ensures(d: Design, turn: int, change: Change, by_: Sender)
  ensures (inv(d) ==> canApplyTurn(d, turn, change, by_) ==> alwaysTheCursorIsAVersion(applyTurn(d, turn, change, by_)))
  ensures (inv(d) ==> canApplyTurn(d, turn, change, by_) ==> alwaysALinkHasBothEnds(applyTurn(d, turn, change, by_)))
  ensures (inv(d) ==> canApplyTurn(d, turn, change, by_) ==> alwaysIdsComeFromTheCounter(applyTurn(d, turn, change, by_)))
  ensures (inv(d) ==> canApplyTurn(d, turn, change, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "applyTurn", applyTurn(d, turn, change, by_)))
  ensures (inv(d) ==> canApplyTurn(d, turn, change, by_) ==> stepIdsAreNeverUsedAgain(d, applyTurn(d, turn, change, by_)))
  ensures (inv(d) ==> canApplyTurn(d, turn, change, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "applyTurn", applyTurn(d, turn, change, by_)))
{
  if inv(d) && canApplyTurn(d, turn, change, by_) {
    var after := applyTurn(d, turn, change, by_);
    WholeLanded(change.doc, d.nextId);
    LinksAppend(d, Revision(Sent, d.cursor, landed(change.doc, d.nextId)));
    forall c | c in d.comments ensures (if c.state.Open? then leftFairly(c, after, "applyTurn") else (exists a :: a in after.comments && (a == c))) {
      var i :| 0 <= i < |d.comments| && d.comments[i] == c;
      assert after.comments[i] in after.comments;
    }
  }
}

lemma editText_ensures(d: Design, element: int, page: string, by_: Sender)
  ensures (inv(d) ==> canEditText(d, element, page, by_) ==> alwaysTheCursorIsAVersion(editText(d, element, page, by_)))
  ensures (inv(d) ==> canEditText(d, element, page, by_) ==> alwaysALinkHasBothEnds(editText(d, element, page, by_)))
  ensures (inv(d) ==> canEditText(d, element, page, by_) ==> alwaysIdsComeFromTheCounter(editText(d, element, page, by_)))
  ensures (inv(d) ==> canEditText(d, element, page, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "editText", editText(d, element, page, by_)))
  ensures (inv(d) ==> canEditText(d, element, page, by_) ==> stepIdsAreNeverUsedAgain(d, editText(d, element, page, by_)))
  ensures (inv(d) ==> canEditText(d, element, page, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "editText", editText(d, element, page, by_)))
{
  if inv(d) && canEditText(d, element, page, by_) {
    EditTextLinks(d, element, page, by_);
    EditTextIds(d, element, page, by_);
  }
}

lemma renameScreen_ensures(d: Design, screen: int, name: string, by_: Sender)
  ensures (inv(d) ==> canRenameScreen(d, screen, name, by_) ==> alwaysTheCursorIsAVersion(renameScreen(d, screen, name, by_)))
  ensures (inv(d) ==> canRenameScreen(d, screen, name, by_) ==> alwaysALinkHasBothEnds(renameScreen(d, screen, name, by_)))
  ensures (inv(d) ==> canRenameScreen(d, screen, name, by_) ==> alwaysIdsComeFromTheCounter(renameScreen(d, screen, name, by_)))
  ensures (inv(d) ==> canRenameScreen(d, screen, name, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "renameScreen", renameScreen(d, screen, name, by_)))
  ensures (inv(d) ==> canRenameScreen(d, screen, name, by_) ==> stepIdsAreNeverUsedAgain(d, renameScreen(d, screen, name, by_)))
  ensures (inv(d) ==> canRenameScreen(d, screen, name, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "renameScreen", renameScreen(d, screen, name, by_)))
{
  if inv(d) && canRenameScreen(d, screen, name, by_) {
    RenameScreenLinks(d, screen, name, by_);
    RenameScreenIds(d, screen, name, by_);
  }
}

lemma moveScreen_ensures(d: Design, at: int, target: int, by_: Sender)
  ensures (inv(d) ==> canMoveScreen(d, at, target, by_) ==> alwaysTheCursorIsAVersion(moveScreen(d, at, target, by_)))
  ensures (inv(d) ==> canMoveScreen(d, at, target, by_) ==> alwaysALinkHasBothEnds(moveScreen(d, at, target, by_)))
  ensures (inv(d) ==> canMoveScreen(d, at, target, by_) ==> alwaysIdsComeFromTheCounter(moveScreen(d, at, target, by_)))
  ensures (inv(d) ==> canMoveScreen(d, at, target, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "moveScreen", moveScreen(d, at, target, by_)))
  ensures (inv(d) ==> canMoveScreen(d, at, target, by_) ==> stepIdsAreNeverUsedAgain(d, moveScreen(d, at, target, by_)))
  ensures (inv(d) ==> canMoveScreen(d, at, target, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "moveScreen", moveScreen(d, at, target, by_)))
{
  if inv(d) && canMoveScreen(d, at, target, by_) {
    MoveScreenLinks(d, at, target, by_);
    MoveScreenIds(d, at, target, by_);
  }
}

lemma deleteElement_ensures(d: Design, element: int, page: string, by_: Sender)
  ensures (inv(d) ==> canDeleteElement(d, element, page, by_) ==> alwaysTheCursorIsAVersion(deleteElement(d, element, page, by_)))
  ensures (inv(d) ==> canDeleteElement(d, element, page, by_) ==> alwaysALinkHasBothEnds(deleteElement(d, element, page, by_)))
  ensures (inv(d) ==> canDeleteElement(d, element, page, by_) ==> alwaysIdsComeFromTheCounter(deleteElement(d, element, page, by_)))
  ensures (inv(d) ==> canDeleteElement(d, element, page, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "deleteElement", deleteElement(d, element, page, by_)))
  ensures (inv(d) ==> canDeleteElement(d, element, page, by_) ==> stepIdsAreNeverUsedAgain(d, deleteElement(d, element, page, by_)))
  ensures (inv(d) ==> canDeleteElement(d, element, page, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "deleteElement", deleteElement(d, element, page, by_)))
{
  if inv(d) && canDeleteElement(d, element, page, by_) {
    var after := deleteElement(d, element, page, by_);
    var doc := shownDoc(d);
    ShownFacts(d);
    DeleteElementIs(d, element, page, by_);
    var x := Doc((var s_map := shownDoc(d).screens; seq(|s_map|, i_map requires 0 <= i_map < |s_map| => var s := s_map[i_map]; (if onScreenOf(shownDoc(d), element, s) then s.(page := page) else s))), ProofLib.Filter((e: Element) => !(gone(e, element)), shownDoc(d).elements), shownDoc(d).stories);
    assert after == withVersion(Revision(Deleted, d.cursor, tidied(x)), d);
    assert |x.screens| == |doc.screens|;
    forall el | el in x.elements ensures el in doc.elements && hasScreen(x, el.screen) {
      ProofLib.FilterMember((e: Element) => !(gone(e, element)), shownDoc(d).elements, el);
      assert hasScreen(doc, el.screen);
      var s :| s in doc.screens && s.id == el.screen;
      var i :| 0 <= i < |doc.screens| && doc.screens[i] == s;
      assert x.screens[i].id == s.id;
      assert x.screens[i] in x.screens;
    }
    forall s | s in x.screens ensures exists t :: t in doc.screens && t.id == s.id {
      var i :| 0 <= i < |x.screens| && x.screens[i] == s;
      assert doc.screens[i] in doc.screens;
    }
    IdsSub(doc, x, d.nextId);
    WholeTidied(x);
    IdsTidied(x, d.nextId);
    TidiedFacts(x);
    LinksAppend(d, Revision(Deleted, d.cursor, tidied(x)));
    IdsAppend(d, Revision(Deleted, d.cursor, tidied(x)));
    ElementsKept(d, after);
  }
}

lemma deleteScreen_ensures(d: Design, screen: int, by_: Sender)
  ensures (inv(d) ==> canDeleteScreen(d, screen, by_) ==> alwaysTheCursorIsAVersion(deleteScreen(d, screen, by_)))
  ensures (inv(d) ==> canDeleteScreen(d, screen, by_) ==> alwaysALinkHasBothEnds(deleteScreen(d, screen, by_)))
  ensures (inv(d) ==> canDeleteScreen(d, screen, by_) ==> alwaysIdsComeFromTheCounter(deleteScreen(d, screen, by_)))
  ensures (inv(d) ==> canDeleteScreen(d, screen, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "deleteScreen", deleteScreen(d, screen, by_)))
  ensures (inv(d) ==> canDeleteScreen(d, screen, by_) ==> stepIdsAreNeverUsedAgain(d, deleteScreen(d, screen, by_)))
  ensures (inv(d) ==> canDeleteScreen(d, screen, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "deleteScreen", deleteScreen(d, screen, by_)))
{
  if inv(d) && canDeleteScreen(d, screen, by_) {
    var after := deleteScreen(d, screen, by_);
    var doc := shownDoc(d);
    ShownFacts(d);
    DeleteScreenIs(d, screen, by_);
    var x := Doc(ProofLib.Filter((s: Screen) => (s.id != screen), shownDoc(d).screens), ProofLib.Filter((e: Element) => (e.screen != screen), shownDoc(d).elements), shownDoc(d).stories);
    assert after == withVersion(Revision(Deleted, d.cursor, tidied(x)), d);
    forall el | el in x.elements ensures el in doc.elements && hasScreen(x, el.screen) {
      ProofLib.FilterMember((e: Element) => (e.screen != screen), shownDoc(d).elements, el);
      assert hasScreen(doc, el.screen);
      var s :| s in doc.screens && s.id == el.screen;
      ProofLib.FilterMember((s: Screen) => (s.id != screen), shownDoc(d).screens, s);
      assert s in x.screens;
    }
    forall s | s in x.screens ensures exists t :: t in doc.screens && t.id == s.id {
      ProofLib.FilterMember((s: Screen) => (s.id != screen), shownDoc(d).screens, s);
    }
    IdsSub(doc, x, d.nextId);
    WholeTidied(x);
    IdsTidied(x, d.nextId);
    TidiedFacts(x);
    LinksAppend(d, Revision(Deleted, d.cursor, tidied(x)));
    IdsAppend(d, Revision(Deleted, d.cursor, tidied(x)));
    ElementsKept(d, after);
  }
}

lemma deleteStory_ensures(d: Design, story: int, by_: Sender)
  ensures (inv(d) ==> canDeleteStory(d, story, by_) ==> alwaysTheCursorIsAVersion(deleteStory(d, story, by_)))
  ensures (inv(d) ==> canDeleteStory(d, story, by_) ==> alwaysALinkHasBothEnds(deleteStory(d, story, by_)))
  ensures (inv(d) ==> canDeleteStory(d, story, by_) ==> alwaysIdsComeFromTheCounter(deleteStory(d, story, by_)))
  ensures (inv(d) ==> canDeleteStory(d, story, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "deleteStory", deleteStory(d, story, by_)))
  ensures (inv(d) ==> canDeleteStory(d, story, by_) ==> stepIdsAreNeverUsedAgain(d, deleteStory(d, story, by_)))
  ensures (inv(d) ==> canDeleteStory(d, story, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "deleteStory", deleteStory(d, story, by_)))
{
  if inv(d) && canDeleteStory(d, story, by_) {
    var after := deleteStory(d, story, by_);
    var doc := shownDoc(d);
    ShownFacts(d);
    DeleteStoryIs(d, story, by_);
    var x := shownDoc(d).(stories := ProofLib.Filter((s: Story) => (s.id != story), shownDoc(d).stories));
    assert after == withVersion(Revision(StoryEdited, d.cursor, x), d);
    forall st | st in x.stories ensures st in doc.stories {
      ProofLib.FilterMember((s: Story) => (s.id != story), shownDoc(d).stories, st);
    }
    forall s | s in x.screens ensures exists t :: t in doc.screens && t.id == s.id {
      assert s in doc.screens;
    }
    WholeFewerStories(doc, x);
    IdsSub(doc, x, d.nextId);
    LinksAppend(d, Revision(StoryEdited, d.cursor, x));
    IdsAppend(d, Revision(StoryEdited, d.cursor, x));
  }
}

lemma comment_ensures(d: Design, element: int, text: string, author: string, by_: Sender)
  ensures (inv(d) ==> canComment(d, element, text, author, by_) ==> alwaysTheCursorIsAVersion(comment(d, element, text, author, by_)))
  ensures (inv(d) ==> canComment(d, element, text, author, by_) ==> alwaysALinkHasBothEnds(comment(d, element, text, author, by_)))
  ensures (inv(d) ==> canComment(d, element, text, author, by_) ==> alwaysIdsComeFromTheCounter(comment(d, element, text, author, by_)))
  ensures (inv(d) ==> canComment(d, element, text, author, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "comment", comment(d, element, text, author, by_)))
  ensures (inv(d) ==> canComment(d, element, text, author, by_) ==> stepIdsAreNeverUsedAgain(d, comment(d, element, text, author, by_)))
  ensures (inv(d) ==> canComment(d, element, text, author, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "comment", comment(d, element, text, author, by_)))
{
  if inv(d) && canComment(d, element, text, author, by_) {
    var after := comment(d, element, text, author, by_);
    forall c | c in d.comments ensures (if c.state.Open? then leftFairly(c, after, "comment") else (exists a :: a in after.comments && (a == c))) {
      var i :| 0 <= i < |d.comments| && d.comments[i] == c;
      assert after.comments[i] == c;
      assert after.comments[i] in after.comments;
    }
  }
}

lemma rewordComment_ensures(d: Design, id: int, text: string, by_: Sender)
  ensures (inv(d) ==> canRewordComment(d, id, text, by_) ==> alwaysTheCursorIsAVersion(rewordComment(d, id, text, by_)))
  ensures (inv(d) ==> canRewordComment(d, id, text, by_) ==> alwaysALinkHasBothEnds(rewordComment(d, id, text, by_)))
  ensures (inv(d) ==> canRewordComment(d, id, text, by_) ==> alwaysIdsComeFromTheCounter(rewordComment(d, id, text, by_)))
  ensures (inv(d) ==> canRewordComment(d, id, text, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "rewordComment", rewordComment(d, id, text, by_)))
  ensures (inv(d) ==> canRewordComment(d, id, text, by_) ==> stepIdsAreNeverUsedAgain(d, rewordComment(d, id, text, by_)))
  ensures (inv(d) ==> canRewordComment(d, id, text, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "rewordComment", rewordComment(d, id, text, by_)))
{
  if inv(d) && canRewordComment(d, id, text, by_) {
    var after := rewordComment(d, id, text, by_);
    forall c | c in d.comments ensures (if c.state.Open? then leftFairly(c, after, "rewordComment") else (exists a :: a in after.comments && (a == c))) {
      var i :| 0 <= i < |d.comments| && d.comments[i] == c;
      assert after.comments[i] in after.comments;
    }
  }
}

lemma dismissComment_ensures(d: Design, id: int, by_: Sender)
  ensures (inv(d) ==> canDismissComment(d, id, by_) ==> alwaysTheCursorIsAVersion(dismissComment(d, id, by_)))
  ensures (inv(d) ==> canDismissComment(d, id, by_) ==> alwaysALinkHasBothEnds(dismissComment(d, id, by_)))
  ensures (inv(d) ==> canDismissComment(d, id, by_) ==> alwaysIdsComeFromTheCounter(dismissComment(d, id, by_)))
  ensures (inv(d) ==> canDismissComment(d, id, by_) ==> stepEveryChangeIsExactlyOneVersion(d, "dismissComment", dismissComment(d, id, by_)))
  ensures (inv(d) ==> canDismissComment(d, id, by_) ==> stepIdsAreNeverUsedAgain(d, dismissComment(d, id, by_)))
  ensures (inv(d) ==> canDismissComment(d, id, by_) ==> stepACommentLeavesTheQueueOnlyWhenSentOrDismissed(d, "dismissComment", dismissComment(d, id, by_)))
{
  if inv(d) && canDismissComment(d, id, by_) {
    var after := dismissComment(d, id, by_);
    forall c | c in d.comments ensures (if c.state.Open? then leftFairly(c, after, "dismissComment") else (exists a :: a in after.comments && (a == c))) {
      var i :| 0 <= i < |d.comments| && d.comments[i] == c;
      assert after.comments[i] in after.comments;
    }
  }
}
