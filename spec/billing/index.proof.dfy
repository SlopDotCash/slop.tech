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
  ensures alwaysNothingIsNegative(initial) && alwaysMarkupColumnWithinTwentyPercent(initial)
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
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> alwaysMarkupColumnWithinTwentyPercent(makeOrganization(w, hadTrial)))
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
  ensures (inv(w) ==> canMakeOrganization(w, hadTrial) ==> stepThePlanIsFifteenDollarsABuilder(w, "makeOrganization", makeOrganization(w, hadTrial)))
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
  requires w.builders >= 0 && w.billers == 0 && w.paidFor == 0 && w.included == 0
  ensures alwaysMachineUsageIsAccountedFor(makeOrganization(w, hadTrial))
  ensures alwaysNothingIsNegative(makeOrganization(w, hadTrial))
  ensures alwaysMarkupColumnWithinTwentyPercent(makeOrganization(w, hadTrial))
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
  requires !w.trialGranted && w.trialDays == 0 && w.trialCredit == 0
  requires w.spent == 0 && w.cashSpent == 0 && w.planCharged == 0 && !w.dormantClosed
  ensures alwaysTrialRunsWhileCreditAndDaysLast(makeOrganization(w, hadTrial))
  ensures alwaysTrialWithinItsGrant(makeOrganization(w, hadTrial))
  ensures alwaysCashSpentWithinSpent(makeOrganization(w, hadTrial))
  ensures alwaysDormantCloseNeedsNotice(makeOrganization(w, hadTrial))
{
}

lemma InitialDebits(w: Wallet, hadTrial: bool)
  ensures stepSpendIsWhatChargesTook(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepFeesAreAcceptedFirst(w, "makeOrganization", makeOrganization(w, hadTrial))
  ensures stepThePlanIsFifteenDollarsABuilder(w, "makeOrganization", makeOrganization(w, hadTrial))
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
