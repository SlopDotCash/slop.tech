// spec/billing/index.md, "Only verified platform operations reserve and settle credits"
lemma settleUsage_ensures(a: Account, operation: string, source: string, buyerMicro: int, request: string, final: bool, by_: Party)
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysPaidExactlyWhileSubscribed(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysAMonthBeginsBeforeItEnds(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysTrialWithinAllowance(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysNeverPastThePlan(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysAtMostThreeReminders(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysPausedOnlyAfterALapse(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysUsageDebitsAreNonnegative(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysReversalsAreBoundedByPayment(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepCancellingLeavesThePlanToStripe(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepFreesFirstMonthKeepsWhatWasHeld(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAClosedAccountBeginsNoMonthWhenItsPlanEnds(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAStrayOrAClosedAccountsNewSubscriptionIsRefunded(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepEachStripeEventIsKept(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepOnlyStripeChangesThePlan(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepClosingOwesTheSubscriptionsCancel(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAClosedAccountStaysClosed(a, settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAClosedAccountHoldsNothingNew(a, settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepOnlyStripesAnswerEndsWhatIsOwed(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAReleaseCostsNothing(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepOnlyFinishedWorkUsesCalls(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepOnlyALapsedGracePausesApps(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAppsArePausedOnlyAfterTheGrace(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAskingForThePlanChangesNothing(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepSettledUsageNeverReopens(a, settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAnOrderLeavesThePlan(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
{
  if inv(a) && canSettleUsage(a, operation, source, buyerMicro, request, final, by_) {
    var after := settleUsage(a, operation, source, buyerMicro, request, final, by_);
    assert |after.usages| == |a.usages|;
    forall u | u in a.usages && u.final
      ensures u in after.usages
    {
      var i :| 0 <= i < |a.usages| && a.usages[i] == u;
      assert u != usageAt(a, operation);
      assert after.usages[i] == u;
    }
  }
}

// spec/billing/index.md, "Each cancel the platform owes Stripe is tried until Stripe takes it"
lemma lapsed_ensures(a: Account, eventId: string, sub: string, at: int, ends: int, by_: Party)
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysPaidExactlyWhileSubscribed(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysAMonthBeginsBeforeItEnds(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysTrialWithinAllowance(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysNeverPastThePlan(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysAtMostThreeReminders(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysPausedOnlyAfterALapse(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysUsageDebitsAreNonnegative(lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> alwaysReversalsAreBoundedByPayment(lapsed(a, eventId, sub, at, ends, by_)))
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
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepAskingForThePlanChangesNothing(a, "lapsed", lapsed(a, eventId, sub, at, ends, by_)))
  ensures (inv(a) ==> canLapsed(a, eventId, sub, at, ends, by_) ==> stepSettledUsageNeverReopens(a, lapsed(a, eventId, sub, at, ends, by_)))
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
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysTrialWithinAllowance(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysNeverPastThePlan(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysAtMostThreeReminders(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysPausedOnlyAfterALapse(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysUsageDebitsAreNonnegative(strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> alwaysReversalsAreBoundedByPayment(strayed(a, eventId, sub, by_)))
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
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepAskingForThePlanChangesNothing(a, "strayed", strayed(a, eventId, sub, by_)))
  ensures (inv(a) ==> canStrayed(a, eventId, sub, by_) ==> stepSettledUsageNeverReopens(a, strayed(a, eventId, sub, by_)))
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
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysTrialWithinAllowance(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysNeverPastThePlan(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysAtMostThreeReminders(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysPausedOnlyAfterALapse(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysUsageDebitsAreNonnegative(undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> alwaysReversalsAreBoundedByPayment(undone(a, sub, by_)))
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
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepAskingForThePlanChangesNothing(a, "undone", undone(a, sub, by_)))
  ensures (inv(a) ==> canUndone(a, sub, by_) ==> stepSettledUsageNeverReopens(a, undone(a, sub, by_)))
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

// spec/billing/index.md, "Staff see what each app address keeps and what that costs a month, and are told what hosting cost is not measured"
lemma lawEachGigabyteAMonthCosts20Cents_ensures(bytes: int)
  ensures (lawEachGigabyteAMonthCosts20Cents(bytes) == true)
{
  if bytes >= 0 {
    var g := 1000000000;
    var a := bytes * 20;
    var q := a / g;
    var r := a % g;
    assert a == q * g + r && 0 <= r < g;
    assert (bytes + g) * 20 == (q + 20) * g + r;
    DivOfMultiplePlusRest(q + 20, g, r);
    DivOfMultiplePlusRest(q, g, r);
  }
}

lemma DivOfMultiplePlusRest(q: int, g: int, r: int)
  requires g > 0 && 0 <= r < g
  ensures (q * g + r) / g == q
{
  var n := q * g + r;
  var d := n / g;
  var m := n % g;
  assert n == d * g + m && 0 <= m < g;
  assert (d - q) * g == r - m;
  if d > q {
    AtLeastOnce(d - q, g);
  } else if d < q {
    AtLeastOnce(q - d, g);
  }
}

lemma AtLeastOnce(k: int, g: int)
  requires k >= 1 && g > 0
  ensures k * g >= g
{
  assert k * g == (k - 1) * g + g;
  assert (k - 1) * g >= 0;
}
