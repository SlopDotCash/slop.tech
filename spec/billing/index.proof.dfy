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
  requires w.balance == 0 && w.trialCredit == 0 && w.spent == 0 && w.markupSpent == 0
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
  requires w.domainHold == 0 && w.spent == 0 && w.projectSpent == 0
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
    ChargeNeverAddsTrial(w, cost, meter, inProject);
  }
}

lemma ChargeNeverAddsTrial(w: Wallet, cost: int, meter: billing__prices_Meter, inProject: bool)
  requires w.trialCredit >= 0 && w.trialDays >= 0
  ensures stepTrialOnlyRunsDown(w, "charge", charge(w, cost, meter, inProject))
{
  if billing__prices_modelCall(meter) && billing__prices_price(1, meter) == 0 {
    assert charge(w, cost, meter, inProject) == w;
  } else {
    var held := heldFor(w, meter, inProject);
    billing__prices_lawALineIsTheProvidersPriceThenTheMarkup_ensures(cost, meter, held);
    var line := billing__prices_billLine(cost, meter, held);
    var taken := line.provider + line.markup;
    assert taken >= 0;
    var used := billing__prices_atMost(taken, w.trialCredit);
    assert 0 <= used <= w.trialCredit;
    var after := charge(w, cost, meter, inProject);
    assert after == takeUsage(taken, line.markup, inProject, w);
    assert after.trialCredit == w.trialCredit - used;
    assert after.trialDays == (if w.trialCredit == used then 0 else w.trialDays);
  }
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
