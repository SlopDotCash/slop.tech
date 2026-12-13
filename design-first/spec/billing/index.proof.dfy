// spec/billing/index.md, "Only verified platform operations reserve and settle credits"
lemma settleUsage_ensures(a: Account, operation: string, source: string, buyerMicro: int, request: string, final: bool, by_: Party)
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysPaidExactlyWhileSubscribed(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysAMonthBeginsBeforeItEnds(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysTrialWithinAllowance(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysNeverPastThePlan(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysAtMostThreeReminders(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysPausedOnlyAfterALapse(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysUsageDebitsAreNonnegative(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> alwaysReversalsAreBoundedByPayment(settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepCancellingLeavesThePlanToStripe(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepFreesFirstMonthKeepsWhatWasHeld(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepEachStripeEventIsKept(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepOnlyStripeChangesThePlan(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAClosedAccountStaysClosed(a, settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAClosedAccountHoldsNothingNew(a, settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAReleaseCostsNothing(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepOnlyFinishedWorkUsesCalls(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepOnlyALapsedGracePausesApps(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
  ensures (inv(a) ==> canSettleUsage(a, operation, source, buyerMicro, request, final, by_) ==> stepAppsArePausedOnlyAfterTheGrace(a, "settleUsage", settleUsage(a, operation, source, buyerMicro, request, final, by_)))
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
