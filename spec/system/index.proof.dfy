lemma makeOrganization_ensures(s: System, hadTrial: bool)
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysEveryAwakeBoxHoldsALiveLease(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysNoLeaseReachesPastAQuantum(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysStoppedExactlyWhenItMayNotWork(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysLeasesEndWithinAQuantumOfAStop(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysNothingAwakeAQuantumAfterAStop(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysEachReadingCountedOnce(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysAReadingReportsSomeWork(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysAnAskCoversTheWorkBeforeIt(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysABoxOwesAtMostAQuantum(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysAbsorbedWithinAQuantumPerStop(makeOrganization(s, hadTrial)))
  ensures (inv(s) ==> canMakeOrganization(s, hadTrial) ==> alwaysEachPartKeepsItsRules(makeOrganization(s, hadTrial)))
{
  if inv(s) && canMakeOrganization(s, hadTrial) {
    OwedFollowsTheParts(billing_makeOrganization(s.wallet, hadTrial), s.org, s);
    StopFollowsTheParts(billing_makeOrganization(s.wallet, hadTrial), s.org, s);
  }
}

lemma addCard_ensures(s: System, card: int)
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysEveryAwakeBoxHoldsALiveLease(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysNoLeaseReachesPastAQuantum(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysStoppedExactlyWhenItMayNotWork(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysLeasesEndWithinAQuantumOfAStop(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysNothingAwakeAQuantumAfterAStop(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysEachReadingCountedOnce(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysAReadingReportsSomeWork(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysAnAskCoversTheWorkBeforeIt(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysABoxOwesAtMostAQuantum(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysAbsorbedWithinAQuantumPerStop(addCard(s, card)))
  ensures (inv(s) ==> canAddCard(s, card) ==> alwaysEachPartKeepsItsRules(addCard(s, card)))
{
  if inv(s) && canAddCard(s, card) {
    OwedFollowsTheParts(billing_replaceCard(s.wallet, card, billing_Role.Owner), s.org, s);
    StopFollowsTheParts(billing_replaceCard(s.wallet, card, billing_Role.Owner), s.org, s);
  }
}

lemma topUp_ensures(s: System, amount: int)
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysEveryAwakeBoxHoldsALiveLease(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysNoLeaseReachesPastAQuantum(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysStoppedExactlyWhenItMayNotWork(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysLeasesEndWithinAQuantumOfAStop(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysNothingAwakeAQuantumAfterAStop(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysEachReadingCountedOnce(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysAReadingReportsSomeWork(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysAnAskCoversTheWorkBeforeIt(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysABoxOwesAtMostAQuantum(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysAbsorbedWithinAQuantumPerStop(topUp(s, amount)))
  ensures (inv(s) ==> canTopUp(s, amount) ==> alwaysEachPartKeepsItsRules(topUp(s, amount)))
{
  if inv(s) && canTopUp(s, amount) {
    OwedFollowsTheParts(billing_topUp(s.wallet, amount, billing_Role.Owner), s.org, s);
    StopFollowsTheParts(billing_topUp(s.wallet, amount, billing_Role.Owner), s.org, s);
  }
}

lemma changeCap_ensures(s: System, cap: int)
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysEveryAwakeBoxHoldsALiveLease(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysNoLeaseReachesPastAQuantum(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysStoppedExactlyWhenItMayNotWork(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysLeasesEndWithinAQuantumOfAStop(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysNothingAwakeAQuantumAfterAStop(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysEachReadingCountedOnce(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysAReadingReportsSomeWork(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysAnAskCoversTheWorkBeforeIt(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysABoxOwesAtMostAQuantum(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysAbsorbedWithinAQuantumPerStop(changeCap(s, cap)))
  ensures (inv(s) ==> canChangeCap(s, cap) ==> alwaysEachPartKeepsItsRules(changeCap(s, cap)))
{
  if inv(s) && canChangeCap(s, cap) {
    OwedFollowsTheParts(billing_changeCap(s.wallet, cap, billing_Role.Owner), s.org, s);
    StopFollowsTheParts(billing_changeCap(s.wallet, cap, billing_Role.Owner), s.org, s);
  }
}

lemma spendElsewhere_ensures(s: System, cost: int)
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysEveryAwakeBoxHoldsALiveLease(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysNoLeaseReachesPastAQuantum(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysStoppedExactlyWhenItMayNotWork(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysLeasesEndWithinAQuantumOfAStop(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysNothingAwakeAQuantumAfterAStop(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysEachReadingCountedOnce(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysAReadingReportsSomeWork(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysAnAskCoversTheWorkBeforeIt(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysABoxOwesAtMostAQuantum(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysAbsorbedWithinAQuantumPerStop(spendElsewhere(s, cost)))
  ensures (inv(s) ==> canSpendElsewhere(s, cost) ==> alwaysEachPartKeepsItsRules(spendElsewhere(s, cost)))
{
  if inv(s) && canSpendElsewhere(s, cost) {
    ChargeKeepsTheWalletsRules(s.wallet, cost, false);
    OwedFollowsTheParts(billing_charge(s.wallet, cost, billing__prices_Meter.Building, false), s.org, s);
    StopFollowsTheParts(billing_charge(s.wallet, cost, billing__prices_Meter.Building, false), s.org, s);
  }
}

lemma payPlan_ensures(s: System)
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysEveryAwakeBoxHoldsALiveLease(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysNoLeaseReachesPastAQuantum(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysStoppedExactlyWhenItMayNotWork(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysLeasesEndWithinAQuantumOfAStop(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysNothingAwakeAQuantumAfterAStop(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysEachReadingCountedOnce(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysAReadingReportsSomeWork(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysAnAskCoversTheWorkBeforeIt(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysABoxOwesAtMostAQuantum(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysAbsorbedWithinAQuantumPerStop(payPlan(s)))
  ensures (inv(s) ==> canPayPlan(s) ==> alwaysEachPartKeepsItsRules(payPlan(s)))
{
  if inv(s) && canPayPlan(s) {
    OwedFollowsTheParts(billing_payPlan(s.wallet, s.wallet.builders, billing_planFee(s.wallet.builders), 0, s.wallet.paidThroughMs + 1, billing_CreditState.Spendable, 0, billing_Role.Staff), s.org, s);
    StopFollowsTheParts(billing_payPlan(s.wallet, s.wallet.builders, billing_planFee(s.wallet.builders), 0, s.wallet.paidThroughMs + 1, billing_CreditState.Spendable, 0, billing_Role.Staff), s.org, s);
  }
}

lemma declinePlan_ensures(s: System)
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysEveryAwakeBoxHoldsALiveLease(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysNoLeaseReachesPastAQuantum(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysStoppedExactlyWhenItMayNotWork(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysLeasesEndWithinAQuantumOfAStop(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysNothingAwakeAQuantumAfterAStop(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysEachReadingCountedOnce(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysAReadingReportsSomeWork(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysAnAskCoversTheWorkBeforeIt(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysABoxOwesAtMostAQuantum(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysAbsorbedWithinAQuantumPerStop(declinePlan(s)))
  ensures (inv(s) ==> canDeclinePlan(s) ==> alwaysEachPartKeepsItsRules(declinePlan(s)))
{
  if inv(s) && canDeclinePlan(s) {
    OwedFollowsTheParts(billing_declinePlan(s.wallet), s.org, s);
    StopFollowsTheParts(billing_declinePlan(s.wallet), s.org, s);
  }
}

lemma suspend_ensures(s: System)
  ensures (inv(s) ==> canSuspend(s) ==> alwaysEveryAwakeBoxHoldsALiveLease(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysNoLeaseReachesPastAQuantum(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysStoppedExactlyWhenItMayNotWork(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysLeasesEndWithinAQuantumOfAStop(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysNothingAwakeAQuantumAfterAStop(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysEachReadingCountedOnce(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysAReadingReportsSomeWork(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysAnAskCoversTheWorkBeforeIt(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysABoxOwesAtMostAQuantum(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysAbsorbedWithinAQuantumPerStop(suspend(s)))
  ensures (inv(s) ==> canSuspend(s) ==> alwaysEachPartKeepsItsRules(suspend(s)))
{
  if inv(s) && canSuspend(s) {
    OwedFollowsTheParts(s.wallet, identity_suspend(s.org, identity_Role.Staff), s);
    StopFollowsTheParts(s.wallet, identity_suspend(s.org, identity_Role.Staff), s);
  }
}

lemma reinstate_ensures(s: System)
  ensures (inv(s) ==> canReinstate(s) ==> alwaysEveryAwakeBoxHoldsALiveLease(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysNoLeaseReachesPastAQuantum(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysStoppedExactlyWhenItMayNotWork(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysLeasesEndWithinAQuantumOfAStop(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysNothingAwakeAQuantumAfterAStop(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysEachReadingCountedOnce(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysAReadingReportsSomeWork(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysAnAskCoversTheWorkBeforeIt(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysABoxOwesAtMostAQuantum(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysAbsorbedWithinAQuantumPerStop(reinstate(s)))
  ensures (inv(s) ==> canReinstate(s) ==> alwaysEachPartKeepsItsRules(reinstate(s)))
{
  if inv(s) && canReinstate(s) {
    OwedFollowsTheParts(s.wallet, identity_reinstate(s.org, identity_Role.Staff), s);
    StopFollowsTheParts(s.wallet, identity_reinstate(s.org, identity_Role.Staff), s);
  }
}

lemma chargeReading_ensures(s: System, j: int)
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysEveryAwakeBoxHoldsALiveLease(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysNoLeaseReachesPastAQuantum(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysStoppedExactlyWhenItMayNotWork(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysLeasesEndWithinAQuantumOfAStop(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysNothingAwakeAQuantumAfterAStop(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysEachReadingCountedOnce(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysAReadingReportsSomeWork(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysAnAskCoversTheWorkBeforeIt(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysABoxOwesAtMostAQuantum(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysAbsorbedWithinAQuantumPerStop(chargeReading(s, j)))
  ensures (inv(s) ==> canChargeReading(s, j) ==> alwaysEachPartKeepsItsRules(chargeReading(s, j)))
{
  if inv(s) && canChargeReading(s, j) {
    var m := msgAt(s, j);
    var rest := s.(net := removeAt0_system(s.net, j));
    var b := boxAt(s, m.box);
    var seconds := b.pending;
    if reporting(s, m.box) && m.reading == takenOf(s, m.box) + 1 {
      var t := tookOne(m.box, rest);
      if m.box != 0 {
        assert boxAt(s, m.box) == s.box1 && takenOf(s, m.box) == s.taken1;
      }
      assert seconds > 0;
      assert 0 <= s.carry < billing__prices_secondsPerCent;
      if billing_canChargeMachine(s.wallet, s.carry, seconds) {
        var carry := billing__prices_machineCarry(s.carry, billing_billableSeconds(s.wallet, seconds));
        assert 0 <= carry < billing__prices_secondsPerCent;
        var updated := t.(charged := t.charged + seconds, carry := carry);
        var paid := billing_chargeMachine(t.wallet, s.carry, seconds);
        MachineKeepsTheWalletsRules(t.wallet, s.carry, seconds);
        StopFollowsTheParts(paid, t.org, updated);
      } else {
        assert !s.wallet.made || s.wallet.projectPaused;
        assert !mayWork(s.wallet, s.org);
      }
    }
  }
}

lemma initialHolds_ensures()
  ensures inv(initialHolds())
{
  assert initialHolds() == initial;
  assert initial.wallet.buildsPaused;
  assert !mayWork(initial.wallet, initial.org);
  InitialLeasesHold();
  InitialReadingsHold();
  InitialStopHolds();
  InitialPartsHold();
}

lemma ChargeKeepsTheWalletsRules(w: billing_Wallet, cost: int, inProject: bool)
  requires cost > 0 && billing_alwaysNothingIsNegative(w) && billing_alwaysIncludedUsageWithinWhatWasPaidFor(w)
  requires billing_alwaysADeclinedPlanIsUnpaid(w)
  ensures billing_alwaysNothingIsNegative(billing_charge(w, cost, billing__prices_Meter.Building, inProject))
  ensures billing_alwaysADeclinedPlanIsUnpaid(billing_charge(w, cost, billing__prices_Meter.Building, inProject))
  ensures billing_alwaysPausedAtTheCap(billing_charge(w, cost, billing__prices_Meter.Building, inProject))
  ensures billing_alwaysIncludedUsageWithinWhatWasPaidFor(billing_charge(w, cost, billing__prices_Meter.Building, inProject))
{
  var held := billing_heldFor(w, billing__prices_Meter.Building, inProject);
  assert 0 <= held <= billing_funds(w);
  assert billing__prices_markup(cost, billing__prices_Meter.Building) >= 0;
  var line := billing__prices_billLine(cost, billing__prices_Meter.Building, held);
  var paid := line.provider + line.markup;
  assert 0 <= paid <= held || paid == 0;
  var fromTrial := billing__prices_atMost(paid, w.trialCredit);
  assert 0 <= fromTrial <= w.trialCredit;
  var fromIncluded := billing__prices_atMost(paid - fromTrial, w.included);
  assert 0 <= fromIncluded <= w.included;
  assert paid - fromTrial - fromIncluded <= w.balance;
}

lemma MachineKeepsTheWalletsRules(w: billing_Wallet, carry: int, seconds: int)
  requires billing_canChargeMachine(w, carry, seconds) && billing_alwaysNothingIsNegative(w)
  requires billing_alwaysIncludedUsageWithinWhatWasPaidFor(w) && billing_alwaysADeclinedPlanIsUnpaid(w)
  ensures billing_alwaysNothingIsNegative(billing_chargeMachine(w, carry, seconds))
  ensures billing_alwaysADeclinedPlanIsUnpaid(billing_chargeMachine(w, carry, seconds))
  ensures billing_alwaysPausedAtTheCap(billing_chargeMachine(w, carry, seconds))
  ensures billing_alwaysIncludedUsageWithinWhatWasPaidFor(billing_chargeMachine(w, carry, seconds))
{
  var due := billing__prices_atMost(billing__prices_machineDue(carry, billing_billableSeconds(w, seconds)), billing_machineBudget(w));
  var paid := billing__prices_atMost(due, billing_funds(w));
  assert 0 <= paid <= billing_funds(w);
  var trial := billing__prices_atMost(paid, w.trialCredit);
  assert 0 <= trial <= w.trialCredit;
  var included := billing__prices_atMost(paid - trial, w.included);
  assert 0 <= included <= w.included;
  assert paid - trial - included <= w.balance;
}

lemma InitialPartsHold()
  ensures alwaysEachPartKeepsItsRules(initial)
{
  assert initial.wallet == billing_initial;
  assert initial.c0 == containers_initial && initial.c1 == containers_initial;
}

lemma StopFollowsTheParts(w: billing_Wallet, o: identity_Org, s: System)
  requires 0 <= s.now && s.stoppedSince <= s.now
  ensures alwaysStoppedExactlyWhenItMayNotWork(withParts(w, o, s))
{
}

// spec/system/index.md, "What a box may still cost during a stop is at most one quantum of work"
lemma OwedFollowsTheParts(w: billing_Wallet, o: identity_Org, s: System)
  requires alwaysABoxOwesAtMostAQuantum(s) && alwaysAbsorbedWithinAQuantumPerStop(s)
  ensures alwaysABoxOwesAtMostAQuantum(withParts(w, o, s))
{
  var t := withParts(w, o, s);
  forall i: int, u: int
    ensures owed(t, i, u) <= owed(s, i, u)
  {
    assert boxAt(t, i).worked == boxAt(s, i).worked && boxAt(t, i).reported == boxAt(s, i).reported;
    assert inFlight(t, i) == inFlight(s, i);
  }
}

lemma InitialLeasesHold()
  ensures alwaysEveryAwakeBoxHoldsALiveLease(initial) && alwaysNoLeaseReachesPastAQuantum(initial)
  ensures alwaysLeasesEndWithinAQuantumOfAStop(initial) && alwaysNothingAwakeAQuantumAfterAStop(initial)
{
  assert !awake(initial, 0) && !awake(initial, 1);
}

lemma InitialReadingsHold()
  ensures alwaysEachReadingCountedOnce(initial) && alwaysAReadingReportsSomeWork(initial)
  ensures alwaysAnAskCoversTheWorkBeforeIt(initial)
{
  ReadingsHoldAtRest(initial);
}

lemma ReadingsHoldAtRest(s: System)
  requires s.box0 == noBox && s.box1 == noBox && s.taken0 == 0 && s.taken1 == 0 && s.net == []
  requires s.charged == 0 && s.absorbed == 0 && s.metered == 0 && s.carry == 0
  ensures alwaysEachReadingCountedOnce(s) && alwaysAReadingReportsSomeWork(s)
  ensures alwaysAnAskCoversTheWorkBeforeIt(s)
{
  assert !reporting(s, 0) && !reporting(s, 1);
}

lemma InitialStopHolds()
  ensures alwaysStoppedExactlyWhenItMayNotWork(initial)
  ensures alwaysABoxOwesAtMostAQuantum(initial) && alwaysAbsorbedWithinAQuantumPerStop(initial)
{
  assert initial.wallet == billing_initial;
  StopHoldsAtRest(initial);
}

lemma StopHoldsAtRest(s: System)
  requires s.wallet.buildsPaused && s.now == 0 && s.stoppedSince == 0 && s.net == []
  requires s.box0 == noBox && s.box1 == noBox && s.taken0 == 0 && s.taken1 == 0
  ensures alwaysStoppedExactlyWhenItMayNotWork(s)
  ensures alwaysABoxOwesAtMostAQuantum(s) && alwaysAbsorbedWithinAQuantumPerStop(s)
{
  assert !mayWork(s.wallet, s.org);
  assert !reporting(s, 0) && !reporting(s, 1);
  assert owed(s, 0, s.box0.until) == 0;
  assert owed(s, 1, s.box1.until) == 0;
}
