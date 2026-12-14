lemma initialHolds_ensures()
  ensures inv(initialHolds())
{
  InitialWarned();
  InitialMoneyHolds();
  InitialPausesHold();
  InitialProductionHolds();
  InitialTrialHolds();
  assert initialHolds() == initial;
}

lemma InitialWarned()
  ensures alwaysWarnedEachDayOfGrace(initial)
{
  assert warningsDue(initial) == 1;
  assert initial.productionUp;
}

lemma InitialMoneyHolds()
  ensures alwaysMachineUsageIsAccountedFor(initial)
  ensures alwaysDomainHoldIsPaid(initial)
  ensures alwaysNothingIsNegative(initial) && alwaysMarkupWithinHighestMeterRate(initial)
  ensures alwaysAFeeKeepsItsQuotedPrice(initial) && alwaysIncludedUsageWithinWhatWasPaidFor(initial)
{
}

lemma InitialPausesHold()
  ensures alwaysPausedAtTheCap(initial) && alwaysProjectPausedAtItsCap(initial)
{
}

lemma InitialProductionHolds()
  ensures alwaysProductionUpThroughGrace(initial)
{
}

lemma InitialTrialHolds()
  ensures alwaysTrialWithinItsGrant(initial) && alwaysTrialRunsWhileCreditAndDaysLast(initial)
  ensures alwaysDeletedProductionStaysDown(initial)
  ensures alwaysCashSpentWithinSpent(initial) && alwaysDormantCloseNeedsNotice(initial)
{
}

lemma makeOrganization_ensures(w: Wallet, hadTrial: bool)
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysMachineUsageIsAccountedFor(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysNothingIsNegative(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysMarkupWithinHighestMeterRate(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysAFeeKeepsItsQuotedPrice(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysIncludedUsageWithinWhatWasPaidFor(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysACardIsOnFileForWhatUsesIt(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysDeclinesAreCounted(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysADeclinedPlanIsUnpaid(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysDomainHoldIsPaid(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysPausedAtTheCap(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysProjectPausedAtItsCap(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysProductionUpThroughGrace(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysDeletedProductionStaysDown(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysWarnedEachDayOfGrace(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysUnmadeWalletIsAsItStarts(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysTrialRunsWhileCreditAndDaysLast(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysTrialWithinItsGrant(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysCashSpentWithinSpent(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysDormantCloseNeedsNotice(makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepSpendIsWhatChargesTook(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepFeesAreAcceptedFirst(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepPlanApprovalAloneNeverGrantsAccess(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepOnlyUnspentInvoiceCreditCanReturn(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepThePlanIsPricedPerBuilder(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepThePlanIsChargedOnlyAtThreeMoments(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepTheNextChargeUsesTheCardOnFile(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepADeclinedCardAddsNothing(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepADeclinedPlanPausesUntilPaid(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepRefundKeepsCredit(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepDomainCashIsConserved(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepBalanceMovesOnlyByChargeOrTopUp(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepMoneyChangesAreRecorded(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepDeletedStaysDeletedUntilRestored(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepWarningsAddUpWhileEmpty(w, makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepOnlyThesePaymentsAndANewMonthResumeBuilds(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepAProjectResumesAsEveryoneDoesOrByItsOwnCap(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepOnlyPayingRestartsProduction(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepAlertsNeverGoQuietWithinAMonth(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepTrialOnlyRunsDown(w, "makeOrganization", makeOrganization(w, hadTrial)))
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepDormantCloseRefundsOnlyAfterNotice(w, "makeOrganization", makeOrganization(w, hadTrial)))
{
  if inv(w) && canMakeOrganization(w, hadTrial) {
    assert alwaysUnmadeWalletIsAsItStarts(w);
    assert w == initial;
    InitialUsage(w, hadTrial);
    InitialPlan(w, hadTrial);
    InitialCapAndCash(w, hadTrial);
    InitialActivity(w, hadTrial);
    InitialTrial(w, hadTrial);
    InitialDebits(w, hadTrial);
    InitialCards(w, hadTrial);
    InitialRefunds(w, hadTrial);
    InitialGrace(w, hadTrial);
    InitialResumptions(w, hadTrial);
    InitialAlerts(w, hadTrial);
  }
}

lemma InitialUsage(w: Wallet, hadTrial: bool)
  requires w.balance == 0 && w.domainCash == 0 && w.trialCredit == 0 && w.spent == 0 && w.markupSpent == 0
  requires w.machinePaid == 0 && w.machineProviderMilli == 0 && w.fee == Unquoted && w.feeCost == 0
  requires w.builders >= 0 && w.billers == 0 && w.paidFor == 0 && w.paidThroughMs == 0 && w.subscriptionIssued == -1 && w.included == 0 && w.heldIncluded == 0
  ensures alwaysMachineUsageIsAccountedFor(makeOrganization(w, hadTrial))
  ensures alwaysNothingIsNegative(makeOrganization(w, hadTrial))
  ensures alwaysMarkupWithinHighestMeterRate(makeOrganization(w, hadTrial))
  ensures alwaysAFeeKeepsItsQuotedPrice(makeOrganization(w, hadTrial))
  ensures alwaysIncludedUsageWithinWhatWasPaidFor(makeOrganization(w, hadTrial))
{
}

lemma InitialPlan(w: Wallet, hadTrial: bool)
  requires w.card == 0 && w.chargedCard == 0 && !w.autoTopUp && w.declinedTopUps == 0 && !w.planDeclined
  ensures alwaysACardIsOnFileForWhatUsesIt(makeOrganization(w, hadTrial))
  ensures alwaysDeclinesAreCounted(makeOrganization(w, hadTrial))
  ensures alwaysADeclinedPlanIsUnpaid(makeOrganization(w, hadTrial))
{
}

lemma InitialCapAndCash(w: Wallet, hadTrial: bool)
  requires w.domainHold == 0 && w.domainCashHeld == 0 && w.spent == 0 && w.projectSpent == 0
  ensures alwaysDomainHoldIsPaid(makeOrganization(w, hadTrial))
  ensures alwaysPausedAtTheCap(makeOrganization(w, hadTrial))
  ensures alwaysProjectPausedAtItsCap(makeOrganization(w, hadTrial))
{
}

lemma InitialActivity(w: Wallet, hadTrial: bool)
  requires !w.productionDeleted && w.emptyHours == 0
  ensures alwaysProductionUpThroughGrace(makeOrganization(w, hadTrial))
  ensures alwaysDeletedProductionStaysDown(makeOrganization(w, hadTrial))
  ensures alwaysWarnedEachDayOfGrace(makeOrganization(w, hadTrial))
  ensures alwaysUnmadeWalletIsAsItStarts(makeOrganization(w, hadTrial))
{
}

lemma InitialTrial(w: Wallet, hadTrial: bool)
  requires w.freePromptsUsed == 0 && w.freeSecondsUsed == 0
  requires !w.trialGranted && w.trialDays == 0 && w.trialCredit == 0
  requires w.spent == 0 && w.cashSpent == 0 && w.planCharged == 0 && w.planDiscount == 0 && !w.dormantClosed
  ensures alwaysTrialRunsWhileCreditAndDaysLast(makeOrganization(w, hadTrial))
  ensures alwaysTrialWithinItsGrant(makeOrganization(w, hadTrial))
  ensures alwaysCashSpentWithinSpent(makeOrganization(w, hadTrial))
  ensures alwaysDormantCloseNeedsNotice(makeOrganization(w, hadTrial))
{
}

lemma InitialDebits(w: Wallet, hadTrial: bool)
  ensures stepSpendIsWhatChargesTook(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepFeesAreAcceptedFirst(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepPlanApprovalAloneNeverGrantsAccess(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepOnlyUnspentInvoiceCreditCanReturn(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepThePlanIsPricedPerBuilder(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepThePlanIsChargedOnlyAtThreeMoments(w, "makeOrganization", makeOrganization(w, hadTrial))
{
}

lemma InitialCards(w: Wallet, hadTrial: bool)
  ensures stepTheNextChargeUsesTheCardOnFile(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepADeclinedCardAddsNothing(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepADeclinedPlanPausesUntilPaid(w, "makeOrganization", makeOrganization(w, hadTrial))
{
}

lemma InitialRefunds(w: Wallet, hadTrial: bool)
  requires !w.trialGranted && !w.productionDeleted
  ensures stepRefundKeepsCredit(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepDomainCashIsConserved(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepBalanceMovesOnlyByChargeOrTopUp(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepMoneyChangesAreRecorded(w, "makeOrganization", makeOrganization(w, hadTrial))
{
}

lemma InitialGrace(w: Wallet, hadTrial: bool)
  requires !w.productionDeleted && w.emptyHours == 0 && w.trialCredit == 0 && w.balance == 0 && w.included == 0
  ensures stepDeletedStaysDeletedUntilRestored(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepWarningsAddUpWhileEmpty(w, makeOrganization(w, hadTrial))
{
}

lemma InitialResumptions(w: Wallet, hadTrial: bool)
  requires w.productionUp
  ensures stepOnlyThesePaymentsAndANewMonthResumeBuilds(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepAProjectResumesAsEveryoneDoesOrByItsOwnCap(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepOnlyPayingRestartsProduction(w, "makeOrganization", makeOrganization(w, hadTrial))
{
}

lemma InitialAlerts(w: Wallet, hadTrial: bool)
  requires !w.made && !w.trialGranted && !w.dormantClosed
  ensures stepAlertsNeverGoQuietWithinAMonth(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepTrialOnlyRunsDown(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepDormantCloseRefundsOnlyAfterNotice(w, "makeOrganization", makeOrganization(w, hadTrial))
{
}

lemma charge_ensures(w: Wallet, cost: int, meter: billing__prices_Meter, inProject: bool)
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysMachineUsageIsAccountedFor(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysNothingIsNegative(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysMarkupWithinHighestMeterRate(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysAFeeKeepsItsQuotedPrice(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysIncludedUsageWithinWhatWasPaidFor(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysACardIsOnFileForWhatUsesIt(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysDeclinesAreCounted(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysADeclinedPlanIsUnpaid(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysDomainHoldIsPaid(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysPausedAtTheCap(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysProjectPausedAtItsCap(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysProductionUpThroughGrace(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysDeletedProductionStaysDown(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysWarnedEachDayOfGrace(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysUnmadeWalletIsAsItStarts(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysTrialRunsWhileCreditAndDaysLast(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysTrialWithinItsGrant(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysCashSpentWithinSpent(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> alwaysDormantCloseNeedsNotice(charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepSpendIsWhatChargesTook(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepFeesAreAcceptedFirst(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepPlanApprovalAloneNeverGrantsAccess(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepOnlyUnspentInvoiceCreditCanReturn(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepThePlanIsPricedPerBuilder(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepThePlanIsChargedOnlyAtThreeMoments(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepTheNextChargeUsesTheCardOnFile(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepADeclinedCardAddsNothing(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepADeclinedPlanPausesUntilPaid(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepRefundKeepsCredit(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepDomainCashIsConserved(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepBalanceMovesOnlyByChargeOrTopUp(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepMoneyChangesAreRecorded(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepDeletedStaysDeletedUntilRestored(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepWarningsAddUpWhileEmpty(w, charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepOnlyThesePaymentsAndANewMonthResumeBuilds(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepAProjectResumesAsEveryoneDoesOrByItsOwnCap(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepOnlyPayingRestartsProduction(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepAlertsNeverGoQuietWithinAMonth(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepTrialOnlyRunsDown(w, "charge", charge(w, cost, meter, inProject)))
  ensures (inv(w) ==> canCharge(w, cost, meter, inProject) ==> stepDormantCloseRefundsOnlyAfterNotice(w, "charge", charge(w, cost, meter, inProject)))
{
  if inv(w) && canCharge(w, cost, meter, inProject) {
    if meter == OwnInference {
      assert charge(w, cost, meter, inProject) == w;
    } else {
      var held := heldFor(w, meter, inProject);
      var line := billing__prices_billLine(cost, meter, held);
      assert 0 <= held <= funds(w);
      assert held <= budgetFor(w, inProject);
      BoundedChargeLine(cost, meter, held, line);
      SettledCharge(w, line.provider + line.markup, line.markup, inProject, charge(w, cost, meter, inProject));
    }
  }
}

lemma BoundedChargeLine(cost: int, meter: billing__prices_Meter, held: int, line: billing__prices_Line)
  requires held >= 0 && line == billing__prices_billLine(cost, meter, held)
  ensures line.provider >= 0 && line.markup >= 0 && line.provider + line.markup <= held
  ensures line.markup * 100 <= line.provider * billing__prices_inferenceMarkupPercent
{
  billing__prices_lawALineIsTheProvidersPriceThenTheMarkup_ensures(cost, meter, held);
  if billing__prices_meterMarkupPercent(meter) != billing__prices_inferenceMarkupPercent {
    assert billing__prices_meterMarkupPercent(meter) == billing__prices_markupPercent;
  }
}

lemma SettledCharge(w: Wallet, taken: int, extra: int, inProject: bool, after: Wallet)
  requires inv(w) && w.made && 0 <= extra <= taken <= funds(w)
  requires taken <= budgetFor(w, inProject)
  requires extra * 100 <= (taken - extra) * billing__prices_inferenceMarkupPercent
  requires after == takeUsage(taken, extra, inProject, w)
  ensures inv(after)
  ensures stepTrialOnlyRunsDown(w, "charge", after)
  ensures stepSpendIsWhatChargesTook(w, "charge", after)
  ensures stepBalanceMovesOnlyByChargeOrTopUp(w, "charge", after)
  ensures stepWarningsAddUpWhileEmpty(w, after)
  ensures stepOnlyThesePaymentsAndANewMonthResumeBuilds(w, "charge", after)
  ensures stepAProjectResumesAsEveryoneDoesOrByItsOwnCap(w, "charge", after)
  ensures stepOnlyPayingRestartsProduction(w, "charge", after)
  ensures stepAlertsNeverGoQuietWithinAMonth(w, "charge", after)
  ensures stepDeletedStaysDeletedUntilRestored(w, "charge", after)
{
  var trial := billing__prices_atMost(taken, w.trialCredit);
  var plan := billing__prices_atMost(taken - trial, w.included);
  var cash := taken - trial - plan;
  assert 0 <= trial <= w.trialCredit;
  assert 0 <= plan <= w.included;
  assert 0 <= cash <= w.balance;
  assert after.trialCredit == w.trialCredit - trial;
  assert after.included == w.included - plan;
  assert after.balance == w.balance - cash;
  assert funds(after) == funds(w) - taken;
  assert committed(after) == committed(w) + taken;
  assert projectCommitted(after) == projectCommitted(w) + (if inProject then taken else 0);
  assert after.spent == w.spent + taken;
  assert after.markupSpent == w.markupSpent + extra;
}

lemma lawSettlementStaysWithinBothCaps_ensures(w: Wallet, due: int, providerMilli: int, seconds: int, by_: Role)
  ensures (lawSettlementStaysWithinBothCaps(w, due, providerMilli, seconds, by_) == true)
{
  if canSettleUsage(w, due, providerMilli, seconds, by_) {
    var after := settleUsage(w, due, providerMilli, seconds, by_);
    assert machineBudget(w) >= 0;
    if w.projectPaused || w.buildsPaused || funds(w) <= 0 {
      assert after.spent == w.spent && funds(after) == funds(w);
    } else {
      var paid := billing__prices_atMost(billing__prices_atMost(due, machineBudget(w)), funds(w));
      assert 0 <= paid <= due && paid <= machineBudget(w);
      assert after == payQuotedUsage(due, providerMilli, w).(freeSecondsUsed := w.freeSecondsUsed + coveredSeconds(w, seconds));
      assert after.spent == w.spent + paid;
      assert funds(after) == funds(w) - paid;
    }
    assert after.machineProviderMilli == w.machineProviderMilli + providerMilli;
  }
}

lemma step_ensures(current: Wallet, event: Event, by_: Role)
  requires inv(current)
  ensures inv(step(current, event, by_))
{
  if event.charge? || event.chargeMachine? || event.settleUsage? || event.chargeDevice? || event.quoteFee? || event.acceptFee? || event.dropFee? || event.chargeFee? {
    StepUsage(current, event, by_);
  } else if event.changeSeats? || event.quotePlan? || event.approvePlan? || event.stopRenewal? || event.releasePlanAttempt? || event.payPlan? || event.reconcilePlan? || event.expirePlan? || event.archivePlan? || event.adjustPlan? {
    StepPlan(current, event, by_);
  } else if event.topUp? || event.creditCheckout? || event.chooseAutoTopUp? || event.topUpAutomatically? || event.replaceCard? || event.declineTopUp? || event.declineAutomaticTopUp? || event.declinePlan? || event.returnCheckoutPayment? || event.recordRefundReceipt? || event.refund? || event.refundAtPurge? || event.adjustCheckout? {
    StepPayment(current, event, by_);
  } else if event.quoteDomain? || event.reserveDomain? || event.settleDomain? || event.releaseDomain? || event.changeCap? || event.changeProjectCap? || event.passHours? || event.restoreProject? || event.newMonth? {
    StepProject(current, event, by_);
  } else if event.makeOrganization? || event.reservePrompt? || event.passDays? || event.readStaffMargin? || event.noticeDormant? || event.closeDormantAndRefund? {
    StepAccount(current, event, by_);
  } else {
    assert false;
  }
}

lemma StepUsage(current: Wallet, event: Event, by_: Role)
  requires inv(current)
  requires event.charge? || event.chargeMachine? || event.settleUsage? || event.chargeDevice? || event.quoteFee? || event.acceptFee? || event.dropFee? || event.chargeFee?
  ensures inv(step(current, event, by_))
{
  hide *;
  reveal step, inv;
  match event {
    case charge(i_cost, i_meter, i_inProject) => charge_ensures(current, i_cost, i_meter, i_inProject);
    case chargeMachine(i_carry, i_seconds) => chargeMachine_ensures(current, i_carry, i_seconds);
    case settleUsage(i_due, i_providerMilli, i_seconds) => settleUsage_ensures(current, i_due, i_providerMilli, i_seconds, by_);
    case chargeDevice(i_browser, i_carry, i_seconds) => chargeDevice_ensures(current, i_browser, i_carry, i_seconds);
    case quoteFee(i_cost) => quoteFee_ensures(current, i_cost);
    case acceptFee => acceptFee_ensures(current);
    case dropFee => dropFee_ensures(current);
    case chargeFee => chargeFee_ensures(current);
    case _ => assert false;
  }
}

lemma StepPlan(current: Wallet, event: Event, by_: Role)
  requires inv(current)
  requires event.changeSeats? || event.quotePlan? || event.approvePlan? || event.stopRenewal? || event.releasePlanAttempt? || event.payPlan? || event.reconcilePlan? || event.expirePlan? || event.archivePlan? || event.adjustPlan?
  ensures inv(step(current, event, by_))
{
  hide *;
  reveal step, inv;
  match event {
    case changeSeats(i_builders, i_billers) => changeSeats_ensures(current, i_builders, i_billers);
    case quotePlan => quotePlan_ensures(current, by_);
    case approvePlan => approvePlan_ensures(current, by_);
    case stopRenewal => stopRenewal_ensures(current, by_);
    case releasePlanAttempt => releasePlanAttempt_ensures(current, by_);
    case payPlan(i_paidSeats, i_amount, i_discountPercent, i_termEnd, i_creditState, i_reversedCredit) => payPlan_ensures(current, i_paidSeats, i_amount, i_discountPercent, i_termEnd, i_creditState, i_reversedCredit, by_);
    case reconcilePlan(i_amount, i_discountCents, i_termEnd, i_available, i_heldCredit, i_issued) => reconcilePlan_ensures(current, i_amount, i_discountCents, i_termEnd, i_available, i_heldCredit, i_issued, by_);
    case expirePlan(i_termEnd) => expirePlan_ensures(current, i_termEnd, by_);
    case archivePlan(i_termEnd) => archivePlan_ensures(current, i_termEnd, by_);
    case adjustPlan(i_availableChange, i_heldChange) => adjustPlan_ensures(current, i_availableChange, i_heldChange, by_);
    case _ => assert false;
  }
}

lemma StepPayment(current: Wallet, event: Event, by_: Role)
  requires inv(current)
  requires event.topUp? || event.creditCheckout? || event.chooseAutoTopUp? || event.topUpAutomatically? || event.replaceCard? || event.declineTopUp? || event.declineAutomaticTopUp? || event.declinePlan? || event.returnCheckoutPayment? || event.recordRefundReceipt? || event.refund? || event.refundAtPurge? || event.adjustCheckout?
  ensures inv(step(current, event, by_))
{
  hide *;
  reveal step, inv;
  match event {
    case topUp(i_amount) => topUp_ensures(current, i_amount, by_);
    case creditCheckout(i_amount, i_reversedCredit, i_domainOnly) => creditCheckout_ensures(current, i_amount, i_reversedCredit, i_domainOnly, by_);
    case chooseAutoTopUp(i_wanted) => chooseAutoTopUp_ensures(current, i_wanted, by_);
    case topUpAutomatically => topUpAutomatically_ensures(current);
    case replaceCard(i_card) => replaceCard_ensures(current, i_card, by_);
    case declineTopUp(i_amount) => declineTopUp_ensures(current, i_amount, by_);
    case declineAutomaticTopUp => declineAutomaticTopUp_ensures(current);
    case declinePlan => declinePlan_ensures(current);
    case returnCheckoutPayment => returnCheckoutPayment_ensures(current, by_);
    case recordRefundReceipt => recordRefundReceipt_ensures(current, by_);
    case refund => refund_ensures(current, by_);
    case refundAtPurge => refundAtPurge_ensures(current);
    case adjustCheckout(i_amount, i_availableChange, i_domainOnly) => adjustCheckout_ensures(current, i_amount, i_availableChange, i_domainOnly, by_);
    case _ => assert false;
  }
}

lemma StepProject(current: Wallet, event: Event, by_: Role)
  requires inv(current)
  requires event.quoteDomain? || event.reserveDomain? || event.settleDomain? || event.releaseDomain? || event.changeCap? || event.changeProjectCap? || event.passHours? || event.restoreProject? || event.newMonth?
  ensures inv(step(current, event, by_))
{
  hide *;
  reveal step, inv;
  match event {
    case quoteDomain => quoteDomain_ensures(current, by_);
    case reserveDomain(i_amount) => reserveDomain_ensures(current, i_amount, by_);
    case settleDomain => settleDomain_ensures(current, by_);
    case releaseDomain => releaseDomain_ensures(current, by_);
    case changeCap(i_cap) => changeCap_ensures(current, i_cap, by_);
    case changeProjectCap(i_cap) => changeProjectCap_ensures(current, i_cap, by_);
    case passHours(i_hours) => passHours_ensures(current, i_hours);
    case restoreProject => restoreProject_ensures(current, by_);
    case newMonth => newMonth_ensures(current);
    case _ => assert false;
  }
}

lemma StepAccount(current: Wallet, event: Event, by_: Role)
  requires inv(current)
  requires event.makeOrganization? || event.reservePrompt? || event.passDays? || event.readStaffMargin? || event.noticeDormant? || event.closeDormantAndRefund?
  ensures inv(step(current, event, by_))
{
  hide *;
  reveal step, inv;
  match event {
    case makeOrganization(i_hadTrial) => makeOrganization_ensures(current, i_hadTrial);
    case reservePrompt(i_repeated) => reservePrompt_ensures(current, i_repeated, by_);
    case passDays(i_days) => passDays_ensures(current, i_days);
    case readStaffMargin => readStaffMargin_ensures(current, by_);
    case noticeDormant => noticeDormant_ensures(current);
    case closeDormantAndRefund => closeDormantAndRefund_ensures(current);
    case _ => assert false;
  }
}
