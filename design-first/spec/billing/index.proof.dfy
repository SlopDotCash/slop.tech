// spec/billing/index.md, "Each cancel the platform owes Stripe is tried until Stripe takes it"
lemma lapsed_ensures(a: Account, eventId: string, sub: string, at: int, ends: int, by_: Party)
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysPaidExactlyWhileSubscribed(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysAMonthBeginsBeforeItEnds(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysNeverPastThePlan(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysAtMostThreeReminders(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysPausedOnlyAfterALapse(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepCancellingLeavesThePlanToStripe(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepFreesFirstMonthKeepsWhatWasHeld(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepAClosedAccountBeginsNoMonthWhenItsPlanEnds(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepAStrayOrAClosedAccountsNewSubscriptionIsRefunded(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepEachStripeEventIsKept(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepOnlyStripeChangesThePlan(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepClosingOwesTheSubscriptionsCancel(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepAClosedAccountStaysClosed(a, lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepAClosedAccountHoldsNothingNew(a, lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepOnlyStripesAnswerEndsWhatIsOwed(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepAReleaseCostsNothing(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepOnlyFinishedWorkUsesCalls(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepOnlyALapsedGracePausesApps(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepAppsArePausedOnlyAfterTheGrace(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepAnOrderLeavesThePlan(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
{
  if inv(a) && canLapsed(a, eventId, sub, at, ends, by_) {
    var after := lapsed(a, eventId, sub, at, ends, by_);
    ProofLib.FilterMember((set_x: string) => !((set_x in a.ended)), [sub], sub);
    assert after.ended == a.ended + ProofLib.Filter((set_x: string) => !((set_x in a.ended)), [sub]);
    assert sub in after.ended;
    assert forall x :: x in a.ended ==> x in after.ended;
    assert after.owed == a.owed;
    assert sub == a.subscription;
    forall o | o in after.owed
      ensures o.sub != "" && (o.sub == after.subscription || o.sub in after.ended)
    {
      assert alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(a);
      assert o.sub != "" && (o.sub == a.subscription || o.sub in a.ended);
    }
  }
}

// spec/billing/index.md, "Each cancel the platform owes Stripe is tried until Stripe takes it"
lemma strayed_ensures(a: Account, eventId: string, sub: string, by_: Party)
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysPaidExactlyWhileSubscribed(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysAMonthBeginsBeforeItEnds(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysNeverPastThePlan(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysAtMostThreeReminders(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysPausedOnlyAfterALapse(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepCancellingLeavesThePlanToStripe(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepFreesFirstMonthKeepsWhatWasHeld(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepAClosedAccountBeginsNoMonthWhenItsPlanEnds(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepAStrayOrAClosedAccountsNewSubscriptionIsRefunded(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepEachStripeEventIsKept(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepOnlyStripeChangesThePlan(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepClosingOwesTheSubscriptionsCancel(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepAClosedAccountStaysClosed(a, strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepAClosedAccountHoldsNothingNew(a, strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepOnlyStripesAnswerEndsWhatIsOwed(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepAReleaseCostsNothing(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepOnlyFinishedWorkUsesCalls(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepOnlyALapsedGracePausesApps(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepAppsArePausedOnlyAfterTheGrace(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepAnOrderLeavesThePlan(a, "strayed", strayed(a, eventId, sub, by_)))
{
  if inv(a) && canStrayed(a, eventId, sub, by_) {
    var after := strayed(a, eventId, sub, by_);
    ProofLib.FilterMember((set_x: string) => !((set_x in a.ended)), [sub], sub);
    assert after.ended == a.ended + ProofLib.Filter((set_x: string) => !((set_x in a.ended)), [sub]);
    assert sub in after.ended;
    assert forall x :: x in a.ended ==> x in after.ended;
    assert after.subscription == a.subscription;
    forall o | o in after.owed
      ensures o.sub != "" && (o.sub == after.subscription || o.sub in after.ended)
    {
      assert alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(a);
      if o in a.owed {
        assert o.sub != "" && (o.sub == a.subscription || o.sub in a.ended);
      } else {
        assert o.sub == sub;
      }
    }
  }
}

// spec/billing/index.md, "Each cancel the platform owes Stripe is tried until Stripe takes it"
lemma undone_ensures(a: Account, sub: string, by_: Party)
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysPaidExactlyWhileSubscribed(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysAMonthBeginsBeforeItEnds(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysNeverPastThePlan(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysAtMostThreeReminders(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysPausedOnlyAfterALapse(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepCancellingLeavesThePlanToStripe(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepFreesFirstMonthKeepsWhatWasHeld(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepAClosedAccountBeginsNoMonthWhenItsPlanEnds(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepAStrayOrAClosedAccountsNewSubscriptionIsRefunded(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepEachStripeEventIsKept(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepOnlyStripeChangesThePlan(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepClosingOwesTheSubscriptionsCancel(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepAClosedAccountStaysClosed(a, undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepAClosedAccountHoldsNothingNew(a, undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepOnlyStripesAnswerEndsWhatIsOwed(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepAReleaseCostsNothing(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepOnlyFinishedWorkUsesCalls(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepOnlyALapsedGracePausesApps(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepAppsArePausedOnlyAfterTheGrace(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepAnOrderLeavesThePlan(a, "undone", undone(a, sub, by_)))
{
  if inv(a) && canUndone(a, sub, by_) {
    var after := undone(a, sub, by_);
    assert after.owed == ProofLib.Filter((o: Owed) => (o.sub != sub), a.owed);
    forall o | o in after.owed
      ensures o.sub != "" && (o.sub == after.subscription || o.sub in after.ended)
    {
      ProofLib.FilterMember((o: Owed) => (o.sub != sub), a.owed, o);
      assert alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(a);
      assert o in a.owed;
    }
  }
}
