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
    if hadTrial {
      MakeOrgTrueA(w);
      MakeOrgTrueB(w);
      MakeOrgTrueWarnedAlways(w);
      MakeOrgTrueWarnedStep(w);
    } else {
      MakeOrgFalseA(w);
      MakeOrgFalseB(w);
    }
  }
}

lemma MakeOrgTrueWarnedAlways(w: Wallet)
  requires w.balance == 0 && w.trialCredit == 0 && w.included == 0 && w.emptyHours == 0 && !w.productionDeleted
  ensures alwaysWarnedEachDayOfGrace(makeOrganization(w, true))
{
  var after := makeOrganization(w, true);
  assert funds(after) == 0 && after.emptyHours == 0 && after.productionUp;
  MadeWarnedWithoutTrialFor(w, after);
}

lemma MakeOrgTrueWarnedStep(w: Wallet)
  requires w.balance == 0 && w.trialCredit == 0 && w.included == 0 && w.emptyHours == 0 && !w.productionDeleted
  ensures stepWarningsAddUpWhileEmpty(w, makeOrganization(w, true))
{
  var after := makeOrganization(w, true);
  assert funds(w) == 0 && w.emptyHours == 0 && funds(after) == 0 && after.emptyHours == 0 && after.productionUp;
  MadeWarnedWithoutTrialFor(w, after);
}

lemma MakeOrgTrueA(w: Wallet)
  requires w == initial
  ensures alwaysMachineUsageIsAccountedFor(makeOrganization(w, true))
  ensures alwaysDomainHoldIsPaid(makeOrganization(w, true))
  ensures alwaysNothingIsNegative(makeOrganization(w, true))
  ensures alwaysMarkupColumnWithinTwentyPercent(makeOrganization(w, true))
  ensures alwaysAFeeKeepsItsQuotedPrice(makeOrganization(w, true))
  ensures alwaysIncludedUsageWithinWhatWasPaidFor(makeOrganization(w, true))
  ensures alwaysACardIsOnFileForWhatUsesIt(makeOrganization(w, true))
  ensures alwaysDeclinesAreCounted(makeOrganization(w, true))
  ensures alwaysADeclinedPlanIsUnpaid(makeOrganization(w, true))
  ensures alwaysPausedAtTheCap(makeOrganization(w, true))
  ensures alwaysProjectPausedAtItsCap(makeOrganization(w, true))
  ensures alwaysProductionUpThroughGrace(makeOrganization(w, true))
  ensures alwaysDeletedProductionStaysDown(makeOrganization(w, true))
  ensures alwaysUnmadeWalletIsAsItStarts(makeOrganization(w, true))
  ensures alwaysTrialRunsWhileCreditAndDaysLast(makeOrganization(w, true))
  ensures alwaysTrialWithinItsGrant(makeOrganization(w, true))
  ensures alwaysCashSpentWithinSpent(makeOrganization(w, true))
  ensures alwaysDormantCloseNeedsNotice(makeOrganization(w, true))
{
  MadeWithoutTrial(w);
  var after := initial.(made := true);
  assert makeOrganization(w, true) == after;
  MadeHoldsA(after);
  MadeHoldsB(after);
  MadeHoldsC(after);
  MadeHoldsD1(after);
  MadeHoldsH(w, after);
}

lemma MakeOrgTrueB(w: Wallet)
  requires w == initial
  ensures stepSpendIsWhatChargesTook(w, "makeOrganization", makeOrganization(w, true))
  ensures stepFeesAreAcceptedFirst(w, "makeOrganization", makeOrganization(w, true))
  ensures stepThePlanIsFifteenDollarsABuilder(w, "makeOrganization", makeOrganization(w, true))
  ensures stepThePlanIsChargedOnlyAtThreeMoments(w, "makeOrganization", makeOrganization(w, true))
  ensures stepTheNextChargeUsesTheCardOnFile(w, "makeOrganization", makeOrganization(w, true))
  ensures stepADeclinedCardAddsNothing(w, "makeOrganization", makeOrganization(w, true))
  ensures stepADeclinedPlanPausesUntilPaid(w, "makeOrganization", makeOrganization(w, true))
  ensures stepRefundKeepsCredit(w, "makeOrganization", makeOrganization(w, true))
  ensures stepDomainCashIsConserved(w, "makeOrganization", makeOrganization(w, true))
  ensures stepBalanceMovesOnlyByChargeOrTopUp(w, "makeOrganization", makeOrganization(w, true))
  ensures stepMoneyChangesAreRecorded(w, "makeOrganization", makeOrganization(w, true))
  ensures stepDeletedStaysDeletedUntilRestored(w, "makeOrganization", makeOrganization(w, true))
  ensures stepOnlyThesePaymentsAndANewMonthResumeBuilds(w, "makeOrganization", makeOrganization(w, true))
  ensures stepAProjectResumesAsEveryoneDoesOrByItsOwnCap(w, "makeOrganization", makeOrganization(w, true))
  ensures stepOnlyPayingRestartsProduction(w, "makeOrganization", makeOrganization(w, true))
  ensures stepAlertsNeverGoQuietWithinAMonth(w, "makeOrganization", makeOrganization(w, true))
  ensures stepTrialOnlyRunsDown(w, "makeOrganization", makeOrganization(w, true))
  ensures stepDormantCloseRefundsOnlyAfterNotice(w, "makeOrganization", makeOrganization(w, true))
{
  MadeWithoutTrial(w);
  var after := initial.(made := true);
  assert makeOrganization(w, true) == after;
  MadeHoldsD2(w, after);
  MadeHoldsD3(w, after);
  MadeHoldsE(w, after);
  MadeHoldsF(w, after);
  MadeHoldsG(w, after);
  MadeHoldsH(w, after);
}

lemma MakeOrgFalseA(w: Wallet)
  requires w == initial
  ensures alwaysMachineUsageIsAccountedFor(makeOrganization(w, false))
  ensures alwaysDomainHoldIsPaid(makeOrganization(w, false))
  ensures alwaysNothingIsNegative(makeOrganization(w, false))
  ensures alwaysMarkupColumnWithinTwentyPercent(makeOrganization(w, false))
  ensures alwaysAFeeKeepsItsQuotedPrice(makeOrganization(w, false))
  ensures alwaysIncludedUsageWithinWhatWasPaidFor(makeOrganization(w, false))
  ensures alwaysACardIsOnFileForWhatUsesIt(makeOrganization(w, false))
  ensures alwaysDeclinesAreCounted(makeOrganization(w, false))
  ensures alwaysADeclinedPlanIsUnpaid(makeOrganization(w, false))
  ensures alwaysPausedAtTheCap(makeOrganization(w, false))
  ensures alwaysProjectPausedAtItsCap(makeOrganization(w, false))
  ensures alwaysProductionUpThroughGrace(makeOrganization(w, false))
  ensures alwaysDeletedProductionStaysDown(makeOrganization(w, false))
  ensures alwaysWarnedEachDayOfGrace(makeOrganization(w, false))
  ensures alwaysUnmadeWalletIsAsItStarts(makeOrganization(w, false))
  ensures alwaysTrialRunsWhileCreditAndDaysLast(makeOrganization(w, false))
  ensures alwaysTrialWithinItsGrant(makeOrganization(w, false))
  ensures alwaysCashSpentWithinSpent(makeOrganization(w, false))
  ensures alwaysDormantCloseNeedsNotice(makeOrganization(w, false))
{
  MadeWithTrial(w);
  var after := initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false);
  assert makeOrganization(w, false) == after;
  MadeHoldsA(after);
  MadeHoldsB(after);
  MadeHoldsC(after);
  MadeHoldsD1(after);
  MadeHoldsH(w, after);
  MadeWarnedWithTrialFor(w, after);
}

lemma MakeOrgFalseB(w: Wallet)
  requires w == initial
  ensures stepSpendIsWhatChargesTook(w, "makeOrganization", makeOrganization(w, false))
  ensures stepFeesAreAcceptedFirst(w, "makeOrganization", makeOrganization(w, false))
  ensures stepThePlanIsFifteenDollarsABuilder(w, "makeOrganization", makeOrganization(w, false))
  ensures stepThePlanIsChargedOnlyAtThreeMoments(w, "makeOrganization", makeOrganization(w, false))
  ensures stepTheNextChargeUsesTheCardOnFile(w, "makeOrganization", makeOrganization(w, false))
  ensures stepADeclinedCardAddsNothing(w, "makeOrganization", makeOrganization(w, false))
  ensures stepADeclinedPlanPausesUntilPaid(w, "makeOrganization", makeOrganization(w, false))
  ensures stepRefundKeepsCredit(w, "makeOrganization", makeOrganization(w, false))
  ensures stepDomainCashIsConserved(w, "makeOrganization", makeOrganization(w, false))
  ensures stepBalanceMovesOnlyByChargeOrTopUp(w, "makeOrganization", makeOrganization(w, false))
  ensures stepMoneyChangesAreRecorded(w, "makeOrganization", makeOrganization(w, false))
  ensures stepDeletedStaysDeletedUntilRestored(w, "makeOrganization", makeOrganization(w, false))
  ensures stepWarningsAddUpWhileEmpty(w, makeOrganization(w, false))
  ensures stepOnlyThesePaymentsAndANewMonthResumeBuilds(w, "makeOrganization", makeOrganization(w, false))
  ensures stepAProjectResumesAsEveryoneDoesOrByItsOwnCap(w, "makeOrganization", makeOrganization(w, false))
  ensures stepOnlyPayingRestartsProduction(w, "makeOrganization", makeOrganization(w, false))
  ensures stepAlertsNeverGoQuietWithinAMonth(w, "makeOrganization", makeOrganization(w, false))
  ensures stepTrialOnlyRunsDown(w, "makeOrganization", makeOrganization(w, false))
  ensures stepDormantCloseRefundsOnlyAfterNotice(w, "makeOrganization", makeOrganization(w, false))
{
  MadeWithTrial(w);
  var after := initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false);
  assert makeOrganization(w, false) == after;
  MadeHoldsD2(w, after);
  MadeHoldsD3(w, after);
  MadeHoldsE(w, after);
  MadeHoldsF(w, after);
  MadeHoldsG(w, after);
  MadeHoldsH(w, after);
  MadeWarnedWithTrialFor(w, after);
}

lemma MadeWithoutTrial(w: Wallet)
  requires alwaysUnmadeWalletIsAsItStarts(w) && !w.made
  ensures w == initial
  ensures makeOrganization(w, true) == initial.(made := true)
{
  assert w == initial;
}

lemma MadeWithTrial(w: Wallet)
  requires alwaysUnmadeWalletIsAsItStarts(w) && !w.made
  ensures w == initial
  ensures makeOrganization(w, false) == initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false)
{
  assert w == initial;
}

lemma MadeHoldsA(after: Wallet)
  requires after == initial.(made := true) || after == initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false)
  ensures alwaysMachineUsageIsAccountedFor(after)
  ensures alwaysDomainHoldIsPaid(after)
  ensures alwaysNothingIsNegative(after)
  ensures alwaysMarkupColumnWithinTwentyPercent(after)
  ensures alwaysAFeeKeepsItsQuotedPrice(after)
  ensures alwaysIncludedUsageWithinWhatWasPaidFor(after)
{
}

lemma MadeHoldsB(after: Wallet)
  requires after == initial.(made := true) || after == initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false)
  ensures alwaysACardIsOnFileForWhatUsesIt(after)
  ensures alwaysDeclinesAreCounted(after)
  ensures alwaysADeclinedPlanIsUnpaid(after)
  ensures alwaysPausedAtTheCap(after)
{
}

lemma MadeHoldsC(after: Wallet)
  requires after == initial.(made := true) || after == initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false)
  ensures alwaysProjectPausedAtItsCap(after)
  ensures alwaysProductionUpThroughGrace(after)
  ensures alwaysDeletedProductionStaysDown(after)
  ensures alwaysUnmadeWalletIsAsItStarts(after)
{
}

lemma MadeHoldsD1(after: Wallet)
  requires after == initial.(made := true) || after == initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false)
  ensures alwaysTrialRunsWhileCreditAndDaysLast(after)
  ensures alwaysTrialWithinItsGrant(after)
{
}

lemma MadeHoldsD2(w: Wallet, after: Wallet)
  requires w.spent == 0 && after.spent == 0
  ensures stepSpendIsWhatChargesTook(w, "makeOrganization", after)
{
}

lemma MadeHoldsD3(w: Wallet, after: Wallet)
  requires w.fee == Unquoted && after.fee == Unquoted && w.feeCost == 0 && after.feeCost == 0
  ensures stepFeesAreAcceptedFirst(w, "makeOrganization", after)
{
}

lemma MadeHoldsE(w: Wallet, after: Wallet)
  requires w == initial
  requires after == initial.(made := true) || after == initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false)
  ensures stepThePlanIsFifteenDollarsABuilder(w, "makeOrganization", after)
  ensures stepThePlanIsChargedOnlyAtThreeMoments(w, "makeOrganization", after)
  ensures stepTheNextChargeUsesTheCardOnFile(w, "makeOrganization", after)
  ensures stepADeclinedCardAddsNothing(w, "makeOrganization", after)
  ensures stepADeclinedPlanPausesUntilPaid(w, "makeOrganization", after)
{
}

lemma MadeHoldsF(w: Wallet, after: Wallet)
  requires w == initial
  requires after == initial.(made := true) || after == initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false)
  ensures stepRefundKeepsCredit(w, "makeOrganization", after)
  ensures stepDomainCashIsConserved(w, "makeOrganization", after)
  ensures stepBalanceMovesOnlyByChargeOrTopUp(w, "makeOrganization", after)
  ensures stepMoneyChangesAreRecorded(w, "makeOrganization", after)
  ensures stepDeletedStaysDeletedUntilRestored(w, "makeOrganization", after)
{
}

lemma MadeHoldsG(w: Wallet, after: Wallet)
  requires w == initial
  requires after == initial.(made := true) || after == initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false)
  ensures stepOnlyThesePaymentsAndANewMonthResumeBuilds(w, "makeOrganization", after)
  ensures stepAProjectResumesAsEveryoneDoesOrByItsOwnCap(w, "makeOrganization", after)
  ensures stepOnlyPayingRestartsProduction(w, "makeOrganization", after)
  ensures stepAlertsNeverGoQuietWithinAMonth(w, "makeOrganization", after)
{
}

lemma MadeHoldsH(w: Wallet, after: Wallet)
  requires w == initial
  requires after == initial.(made := true) || after == initial.(made := true, trialGranted := true, trialCredit := trialGrant, trialDays := trialLength, recorded := 1, buildsPaused := false, projectPaused := false)
  ensures stepTrialOnlyRunsDown(w, "makeOrganization", after)
  ensures alwaysCashSpentWithinSpent(after)
  ensures alwaysDormantCloseNeedsNotice(after)
  ensures stepDormantCloseRefundsOnlyAfterNotice(w, "makeOrganization", after)
{
}

lemma MadeWarnedWithoutTrialFor(w: Wallet, after: Wallet)
  requires funds(w) == 0 && w.emptyHours == 0 && funds(after) == 0 && after.emptyHours == 0 && after.productionUp
  ensures alwaysWarnedEachDayOfGrace(after)
  ensures stepWarningsAddUpWhileEmpty(w, after)
{
  WarnedOnceWhenFreshlyEmpty(w);
  WarnedOnceWhenFreshlyEmpty(after);
  WarningsKeptWhenNotFewer(w, after);
  WarnedWhileUp(after);
}

lemma MadeWarnedWithTrialFor(w: Wallet, after: Wallet)
  requires funds(after) > 0 && after.productionUp
  ensures alwaysWarnedEachDayOfGrace(after)
  ensures stepWarningsAddUpWhileEmpty(w, after)
{
  WarningsKeptWhenFunded(w, after);
  WarnedWhileUp(after);
}

lemma WarnedOnceWhenFreshlyEmpty(x: Wallet)
  requires funds(x) == 0 && x.emptyHours == 0
  ensures warningsDue(x) == 1
{
}

lemma WarningsKeptWhenNotFewer(before: Wallet, after: Wallet)
  requires warningsDue(after) >= warningsDue(before)
  ensures stepWarningsAddUpWhileEmpty(before, after)
{
}

lemma WarningsKeptWhenFunded(before: Wallet, after: Wallet)
  requires funds(after) > 0
  ensures stepWarningsAddUpWhileEmpty(before, after)
{
}

lemma WarnedWhileUp(x: Wallet)
  requires x.productionUp && (funds(x) > 0 || warningsDue(x) >= 1)
  ensures alwaysWarnedEachDayOfGrace(x)
{
}
