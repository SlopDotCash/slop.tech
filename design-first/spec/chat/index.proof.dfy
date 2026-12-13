// spec/chat/index.md, "A waiting send can be cancelled until it starts"; spec/chat/index.md, "The helper opens each call before it asks, and a send opens its first call and at most its one repair"; spec/chat/index.md, "An answer the chat refuses is asked again once with a new paid reservation, and a second refused answer fails the turn"; spec/chat/index.md, "An applied turn names exactly one version and its provider attempts settle independently"
lemma land_ensures(c: Conversation, turn: int, revision: int, screens: seq<int>, stories: seq<int>, by_: Sender)
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> alwaysOneSendRunsAtATime(land(c, turn, revision, screens, stories, by_)))
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> alwaysASendOpensItsCallAndRepairAtMost(land(c, turn, revision, screens, stories, by_)))
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> alwaysOneFreeRepairAtMost(land(c, turn, revision, screens, stories, by_)))
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> alwaysALandingTurnStaysInItsScope(land(c, turn, revision, screens, stories, by_)))
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> alwaysOnlyAFinishedTurnNamesAVersion(land(c, turn, revision, screens, stories, by_)))
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> alwaysALandingTurnChangesSomething(land(c, turn, revision, screens, stories, by_)))
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> stepTheOldestWaitingSendStartsNext(c, "land", land(c, turn, revision, screens, stories, by_)))
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> stepThePromptIsSentOnce(c, "land", land(c, turn, revision, screens, stories, by_)))
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> stepTheConversationIsKept(c, land(c, turn, revision, screens, stories, by_)))
  ensures (inv(c) ==> canLand(c, turn, revision, screens, stories, by_) ==> stepAnAppliedTurnNamesOneVersion(c, "land", land(c, turn, revision, screens, stories, by_)))
{
  if inv(c) && canLand(c, turn, revision, screens, stories, by_) {
    var after := land(c, turn, revision, screens, stories, by_);
    if |c.queue| > 0 {
      assert c.queue[0] in c.queue;
      assert forall t :: t in removeAt0_chat(c.queue, 0) ==> t in c.queue;
    }
    assert within(c.current, c.current.screens, c.current.stories);
    if revision >= 0 {
      var t := c.current;
      assert finishedNow(c, after) == t.(phase := Applied, revision := revision, screens := withLanded(t.screens, screens), stories := withLanded(t.stories, stories));
    } else {
      assert finishedNow(c, after) == c.current.(phase := Failed, why := Overtaken);
    }
  }
}

lemma cancel_ensures(c: Conversation, turn: int, by_: Sender)
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysOneSendRunsAtATime(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysASendOpensItsCallAndRepairAtMost(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysOneFreeRepairAtMost(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysALandingTurnStaysInItsScope(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysOnlyAFinishedTurnNamesAVersion(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysALandingTurnChangesSomething(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> stepTheOldestWaitingSendStartsNext(c, "cancel", cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> stepThePromptIsSentOnce(c, "cancel", cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> stepTheConversationIsKept(c, cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> stepAnAppliedTurnNamesOneVersion(c, "cancel", cancel(c, turn, by_)))
{
  if inv(c) && canCancel(c, turn, by_) {
    var after := cancel(c, turn, by_);
    assert after.queue == ProofLib.Filter((t: Turn) => (t.id != turn), c.queue);
    forall t | t in after.queue ensures t in c.queue {
      ProofLib.FilterMember((t: Turn) => (t.id != turn), c.queue, t);
    }
    var waiting := ProofLib.Filter((t: Turn) => (t.id == turn), c.queue);
    if |waiting| > 0 {
      ProofLib.FilterMember((t: Turn) => (t.id == turn), c.queue, waiting[0]);
    }
    assert waitingTurn(c, turn).revision == -1;
    assert finishedNow(c, after) == waitingTurn(c, turn).(phase := Cancelled);
  }
}
