// spec/chat/index.md, "A waiting send can be cancelled until it starts"; spec/chat/index.md, "An answer that drops an id is asked again once, for free, and a second such answer fails the turn"; spec/chat/index.md, "An applied turn uses its calls and names exactly one version"
lemma cancel_ensures(c: Conversation, turn: int, by_: Sender)
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysOneSendRunsAtATime(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysOneFreeRepairAtMost(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysALandingTurnStaysInItsScope(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> alwaysOnlyAFinishedTurnNamesAVersion(cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> stepTheOldestWaitingSendStartsNext(c, "cancel", cancel(c, turn, by_)))
  ensures (inv(c) ==> canCancel(c, turn, by_) ==> stepThePromptComesFirst(c, cancel(c, turn, by_)))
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
