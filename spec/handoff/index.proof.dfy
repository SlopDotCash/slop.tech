lemma askFromAgent_ensures(w: Work, ask: Ask, role: identity_Role, answer: Answer, by_: Actor)
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysNothingBeforeSignIn(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysCloudLoginOnlyWhereOffered(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysOnTheKeyOnlyInTheCloud(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysLocalLoginOnlyOnAPairedComputer(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysMachineRunsAreContainerRuns(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysStartsAreAsks(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysVibeCloudKeepsTheLatestNote(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysATurnRunsOnlyUnderADriver(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysOfferNeedsMachineLogin(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysAHandoffWaitsOnlyForItsDriver(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysQuietOnlyWhilePairedAndIdle(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysNoMoveBackToASleepingComputer(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysOnlyTheCloudIsTheVendors(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysCountsAreNotNegative(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> alwaysDriverIsSignedIn(askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> stepACloudThreadKeepsWhatItRunsOn(w, askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> stepNothingStartsFromTheAgentWhilePaused(w, askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> stepTheAgentChangesNoLoginKeyOrDriver(w, askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> stepNoHandoffUnderARunningTurn(w, askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> stepPausedHandsOnlyToTheVendor(w, askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> stepVendorsOwnHandoffIsUsed(w, askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> stepHandoffCarriesWorkNotLogins(w, askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> stepHistoryOnlyGrows(w, askFromAgent(w, ask, role, answer, by_)))
  ensures (inv(w) ==> canAskFromAgent(w, ask, role, answer, by_) ==> stepDriverGoesOnlyWithItsLogin(w, askFromAgent(w, ask, role, answer, by_)))
{
  if inv(w) && canAskFromAgent(w, ask, role, answer, by_) {
    AskKeepsRulesA(w, ask, role, answer, by_);
    AskKeepsRulesB(w, ask, role, answer, by_);
    AskKeepsRulesC(w, ask, role, answer, by_);
    AskKeepsRulesD(w, ask, role, answer, by_);
    AskKeepsRulesE(w, ask, role, answer, by_);
    AskKeepsRulesF(w, ask, role, answer, by_);
    AskKeepsRulesG(w, ask, role, answer, by_);
    AskKeepsRulesH(w, ask, role, answer, by_);
  }
}

lemma AskKeepsRulesA(w: Work, ask: Ask, role: identity_Role, answer: Answer, by_: Actor)
  ensures alwaysNothingBeforeSignIn(w) ==> alwaysNothingBeforeSignIn(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysCloudLoginOnlyWhereOffered(w) ==> alwaysCloudLoginOnlyWhereOffered(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysOnTheKeyOnlyInTheCloud(w) ==> alwaysOnTheKeyOnlyInTheCloud(askFromAgent(w, ask, role, answer, by_))
{
  var after := askFromAgent(w, ask, role, answer, by_);
  if !fromTheAgent(ask) {
    assert after == w.(browserOpens := w.browserOpens + 1);
    AskOpensTheBrowserA(w);
    AskOpensTheBrowserB(w);
    AskOpensTheBrowserC(w);
  } else if !roleAllows(role, ask) {
    assert after == w.(roleRefusals := w.roleRefusals + 1);
    AskTheRoleCannotA(w);
    AskTheRoleCannotB(w);
    AskTheRoleCannotC(w);
  } else if !ownerDoes(w, ask, answer) {
    assert after == w.(ownerRefusals := w.ownerRefusals + 1);
    AskTheOwnerRefusesA(w);
    AskTheOwnerRefusesB(w);
    AskTheOwnerRefusesC(w);
  } else if startsSpending(ask) {
    assert !w.paused;
    assert after == w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1);
    AskStartsA(w);
    AskStartsB(w);
    AskStartsC(w);
  } else {
    assert after == w.(agentAsks := w.agentAsks + 1);
    AskIsDoneA(w);
    AskIsDoneB(w);
    AskIsDoneC(w);
  }
}

lemma AskKeepsRulesB(w: Work, ask: Ask, role: identity_Role, answer: Answer, by_: Actor)
  ensures alwaysLocalLoginOnlyOnAPairedComputer(w) ==> alwaysLocalLoginOnlyOnAPairedComputer(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysMachineRunsAreContainerRuns(w) ==> alwaysMachineRunsAreContainerRuns(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysStartsAreAsks(w) ==> alwaysStartsAreAsks(askFromAgent(w, ask, role, answer, by_))
{
  var after := askFromAgent(w, ask, role, answer, by_);
  if !fromTheAgent(ask) {
    assert after == w.(browserOpens := w.browserOpens + 1);
    AskOpensTheBrowserA(w);
    AskOpensTheBrowserB(w);
    AskOpensTheBrowserC(w);
  } else if !roleAllows(role, ask) {
    assert after == w.(roleRefusals := w.roleRefusals + 1);
    AskTheRoleCannotA(w);
    AskTheRoleCannotB(w);
    AskTheRoleCannotC(w);
  } else if !ownerDoes(w, ask, answer) {
    assert after == w.(ownerRefusals := w.ownerRefusals + 1);
    AskTheOwnerRefusesA(w);
    AskTheOwnerRefusesB(w);
    AskTheOwnerRefusesC(w);
  } else if startsSpending(ask) {
    assert !w.paused;
    assert after == w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1);
    AskStartsA(w);
    AskStartsB(w);
    AskStartsC(w);
  } else {
    assert after == w.(agentAsks := w.agentAsks + 1);
    AskIsDoneA(w);
    AskIsDoneB(w);
    AskIsDoneC(w);
  }
}

lemma AskKeepsRulesC(w: Work, ask: Ask, role: identity_Role, answer: Answer, by_: Actor)
  ensures alwaysVibeCloudKeepsTheLatestNote(w) ==> alwaysVibeCloudKeepsTheLatestNote(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysATurnRunsOnlyUnderADriver(w) ==> alwaysATurnRunsOnlyUnderADriver(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysOfferNeedsMachineLogin(w) ==> alwaysOfferNeedsMachineLogin(askFromAgent(w, ask, role, answer, by_))
{
  var after := askFromAgent(w, ask, role, answer, by_);
  if !fromTheAgent(ask) {
    assert after == w.(browserOpens := w.browserOpens + 1);
    AskOpensTheBrowserA(w);
    AskOpensTheBrowserB(w);
    AskOpensTheBrowserC(w);
  } else if !roleAllows(role, ask) {
    assert after == w.(roleRefusals := w.roleRefusals + 1);
    AskTheRoleCannotA(w);
    AskTheRoleCannotB(w);
    AskTheRoleCannotC(w);
  } else if !ownerDoes(w, ask, answer) {
    assert after == w.(ownerRefusals := w.ownerRefusals + 1);
    AskTheOwnerRefusesA(w);
    AskTheOwnerRefusesB(w);
    AskTheOwnerRefusesC(w);
  } else if startsSpending(ask) {
    assert !w.paused;
    assert after == w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1);
    AskStartsA(w);
    AskStartsB(w);
    AskStartsC(w);
  } else {
    assert after == w.(agentAsks := w.agentAsks + 1);
    AskIsDoneA(w);
    AskIsDoneB(w);
    AskIsDoneC(w);
  }
}

lemma AskKeepsRulesD(w: Work, ask: Ask, role: identity_Role, answer: Answer, by_: Actor)
  ensures alwaysAHandoffWaitsOnlyForItsDriver(w) ==> alwaysAHandoffWaitsOnlyForItsDriver(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysQuietOnlyWhilePairedAndIdle(w) ==> alwaysQuietOnlyWhilePairedAndIdle(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysNoMoveBackToASleepingComputer(w) ==> alwaysNoMoveBackToASleepingComputer(askFromAgent(w, ask, role, answer, by_))
{
  var after := askFromAgent(w, ask, role, answer, by_);
  if !fromTheAgent(ask) {
    assert after == w.(browserOpens := w.browserOpens + 1);
    AskOpensTheBrowserA(w);
    AskOpensTheBrowserB(w);
    AskOpensTheBrowserC(w);
  } else if !roleAllows(role, ask) {
    assert after == w.(roleRefusals := w.roleRefusals + 1);
    AskTheRoleCannotA(w);
    AskTheRoleCannotB(w);
    AskTheRoleCannotC(w);
  } else if !ownerDoes(w, ask, answer) {
    assert after == w.(ownerRefusals := w.ownerRefusals + 1);
    AskTheOwnerRefusesA(w);
    AskTheOwnerRefusesB(w);
    AskTheOwnerRefusesC(w);
  } else if startsSpending(ask) {
    assert !w.paused;
    assert after == w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1);
    AskStartsA(w);
    AskStartsB(w);
    AskStartsC(w);
  } else {
    assert after == w.(agentAsks := w.agentAsks + 1);
    AskIsDoneA(w);
    AskIsDoneB(w);
    AskIsDoneC(w);
  }
}

lemma AskKeepsRulesE(w: Work, ask: Ask, role: identity_Role, answer: Answer, by_: Actor)
  ensures alwaysOnlyTheCloudIsTheVendors(w) ==> alwaysOnlyTheCloudIsTheVendors(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysCountsAreNotNegative(w) ==> alwaysCountsAreNotNegative(askFromAgent(w, ask, role, answer, by_))
  ensures alwaysDriverIsSignedIn(w) ==> alwaysDriverIsSignedIn(askFromAgent(w, ask, role, answer, by_))
{
  var after := askFromAgent(w, ask, role, answer, by_);
  if !fromTheAgent(ask) {
    assert after == w.(browserOpens := w.browserOpens + 1);
    AskOpensTheBrowserA(w);
    AskOpensTheBrowserB(w);
    AskOpensTheBrowserC(w);
  } else if !roleAllows(role, ask) {
    assert after == w.(roleRefusals := w.roleRefusals + 1);
    AskTheRoleCannotA(w);
    AskTheRoleCannotB(w);
    AskTheRoleCannotC(w);
  } else if !ownerDoes(w, ask, answer) {
    assert after == w.(ownerRefusals := w.ownerRefusals + 1);
    AskTheOwnerRefusesA(w);
    AskTheOwnerRefusesB(w);
    AskTheOwnerRefusesC(w);
  } else if startsSpending(ask) {
    assert !w.paused;
    assert after == w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1);
    AskStartsA(w);
    AskStartsB(w);
    AskStartsC(w);
  } else {
    assert after == w.(agentAsks := w.agentAsks + 1);
    AskIsDoneA(w);
    AskIsDoneB(w);
    AskIsDoneC(w);
  }
}

lemma AskKeepsRulesF(w: Work, ask: Ask, role: identity_Role, answer: Answer, by_: Actor)
  ensures stepACloudThreadKeepsWhatItRunsOn(w, askFromAgent(w, ask, role, answer, by_))
  ensures stepNothingStartsFromTheAgentWhilePaused(w, askFromAgent(w, ask, role, answer, by_))
  ensures stepTheAgentChangesNoLoginKeyOrDriver(w, askFromAgent(w, ask, role, answer, by_))
{
  var after := askFromAgent(w, ask, role, answer, by_);
  if !fromTheAgent(ask) {
    assert after == w.(browserOpens := w.browserOpens + 1);
    AskOpensTheBrowserA(w);
    AskOpensTheBrowserB(w);
    AskOpensTheBrowserC(w);
  } else if !roleAllows(role, ask) {
    assert after == w.(roleRefusals := w.roleRefusals + 1);
    AskTheRoleCannotA(w);
    AskTheRoleCannotB(w);
    AskTheRoleCannotC(w);
  } else if !ownerDoes(w, ask, answer) {
    assert after == w.(ownerRefusals := w.ownerRefusals + 1);
    AskTheOwnerRefusesA(w);
    AskTheOwnerRefusesB(w);
    AskTheOwnerRefusesC(w);
  } else if startsSpending(ask) {
    assert !w.paused;
    assert after == w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1);
    AskStartsA(w);
    AskStartsB(w);
    AskStartsC(w);
  } else {
    assert after == w.(agentAsks := w.agentAsks + 1);
    AskIsDoneA(w);
    AskIsDoneB(w);
    AskIsDoneC(w);
  }
}

lemma AskKeepsRulesG(w: Work, ask: Ask, role: identity_Role, answer: Answer, by_: Actor)
  ensures stepNoHandoffUnderARunningTurn(w, askFromAgent(w, ask, role, answer, by_))
  ensures stepPausedHandsOnlyToTheVendor(w, askFromAgent(w, ask, role, answer, by_))
  ensures stepVendorsOwnHandoffIsUsed(w, askFromAgent(w, ask, role, answer, by_))
{
  var after := askFromAgent(w, ask, role, answer, by_);
  if !fromTheAgent(ask) {
    assert after == w.(browserOpens := w.browserOpens + 1);
    AskOpensTheBrowserA(w);
    AskOpensTheBrowserB(w);
    AskOpensTheBrowserC(w);
  } else if !roleAllows(role, ask) {
    assert after == w.(roleRefusals := w.roleRefusals + 1);
    AskTheRoleCannotA(w);
    AskTheRoleCannotB(w);
    AskTheRoleCannotC(w);
  } else if !ownerDoes(w, ask, answer) {
    assert after == w.(ownerRefusals := w.ownerRefusals + 1);
    AskTheOwnerRefusesA(w);
    AskTheOwnerRefusesB(w);
    AskTheOwnerRefusesC(w);
  } else if startsSpending(ask) {
    assert !w.paused;
    assert after == w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1);
    AskStartsA(w);
    AskStartsB(w);
    AskStartsC(w);
  } else {
    assert after == w.(agentAsks := w.agentAsks + 1);
    AskIsDoneA(w);
    AskIsDoneB(w);
    AskIsDoneC(w);
  }
}

lemma AskKeepsRulesH(w: Work, ask: Ask, role: identity_Role, answer: Answer, by_: Actor)
  ensures stepHandoffCarriesWorkNotLogins(w, askFromAgent(w, ask, role, answer, by_))
  ensures stepHistoryOnlyGrows(w, askFromAgent(w, ask, role, answer, by_))
  ensures stepDriverGoesOnlyWithItsLogin(w, askFromAgent(w, ask, role, answer, by_))
{
  var after := askFromAgent(w, ask, role, answer, by_);
  if !fromTheAgent(ask) {
    assert after == w.(browserOpens := w.browserOpens + 1);
    AskOpensTheBrowserA(w);
    AskOpensTheBrowserB(w);
    AskOpensTheBrowserC(w);
  } else if !roleAllows(role, ask) {
    assert after == w.(roleRefusals := w.roleRefusals + 1);
    AskTheRoleCannotA(w);
    AskTheRoleCannotB(w);
    AskTheRoleCannotC(w);
  } else if !ownerDoes(w, ask, answer) {
    assert after == w.(ownerRefusals := w.ownerRefusals + 1);
    AskTheOwnerRefusesA(w);
    AskTheOwnerRefusesB(w);
    AskTheOwnerRefusesC(w);
  } else if startsSpending(ask) {
    assert !w.paused;
    assert after == w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1);
    AskStartsA(w);
    AskStartsB(w);
    AskStartsC(w);
  } else {
    assert after == w.(agentAsks := w.agentAsks + 1);
    AskIsDoneA(w);
    AskIsDoneB(w);
    AskIsDoneC(w);
  }
}

lemma AskOpensTheBrowserA(w: Work)
  ensures alwaysNothingBeforeSignIn(w) ==> alwaysNothingBeforeSignIn(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysCloudLoginOnlyWhereOffered(w) ==> alwaysCloudLoginOnlyWhereOffered(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysOnTheKeyOnlyInTheCloud(w) ==> alwaysOnTheKeyOnlyInTheCloud(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysLocalLoginOnlyOnAPairedComputer(w) ==> alwaysLocalLoginOnlyOnAPairedComputer(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysMachineRunsAreContainerRuns(w) ==> alwaysMachineRunsAreContainerRuns(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysStartsAreAsks(w) ==> alwaysStartsAreAsks(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysVibeCloudKeepsTheLatestNote(w) ==> alwaysVibeCloudKeepsTheLatestNote(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysATurnRunsOnlyUnderADriver(w) ==> alwaysATurnRunsOnlyUnderADriver(w.(browserOpens := w.browserOpens + 1))
{
}

lemma AskOpensTheBrowserB(w: Work)
  ensures alwaysOfferNeedsMachineLogin(w) ==> alwaysOfferNeedsMachineLogin(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysAHandoffWaitsOnlyForItsDriver(w) ==> alwaysAHandoffWaitsOnlyForItsDriver(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysQuietOnlyWhilePairedAndIdle(w) ==> alwaysQuietOnlyWhilePairedAndIdle(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysNoMoveBackToASleepingComputer(w) ==> alwaysNoMoveBackToASleepingComputer(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysOnlyTheCloudIsTheVendors(w) ==> alwaysOnlyTheCloudIsTheVendors(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysCountsAreNotNegative(w) ==> alwaysCountsAreNotNegative(w.(browserOpens := w.browserOpens + 1))
  ensures alwaysDriverIsSignedIn(w) ==> alwaysDriverIsSignedIn(w.(browserOpens := w.browserOpens + 1))
  ensures stepACloudThreadKeepsWhatItRunsOn(w, w.(browserOpens := w.browserOpens + 1))
{
}

lemma AskOpensTheBrowserC(w: Work)
  ensures stepNothingStartsFromTheAgentWhilePaused(w, w.(browserOpens := w.browserOpens + 1))
  ensures stepTheAgentChangesNoLoginKeyOrDriver(w, w.(browserOpens := w.browserOpens + 1))
  ensures stepNoHandoffUnderARunningTurn(w, w.(browserOpens := w.browserOpens + 1))
  ensures stepPausedHandsOnlyToTheVendor(w, w.(browserOpens := w.browserOpens + 1))
  ensures stepVendorsOwnHandoffIsUsed(w, w.(browserOpens := w.browserOpens + 1))
  ensures stepHandoffCarriesWorkNotLogins(w, w.(browserOpens := w.browserOpens + 1))
  ensures stepHistoryOnlyGrows(w, w.(browserOpens := w.browserOpens + 1))
  ensures stepDriverGoesOnlyWithItsLogin(w, w.(browserOpens := w.browserOpens + 1))
{
}

lemma AskTheRoleCannotA(w: Work)
  ensures alwaysNothingBeforeSignIn(w) ==> alwaysNothingBeforeSignIn(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysCloudLoginOnlyWhereOffered(w) ==> alwaysCloudLoginOnlyWhereOffered(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysOnTheKeyOnlyInTheCloud(w) ==> alwaysOnTheKeyOnlyInTheCloud(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysLocalLoginOnlyOnAPairedComputer(w) ==> alwaysLocalLoginOnlyOnAPairedComputer(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysMachineRunsAreContainerRuns(w) ==> alwaysMachineRunsAreContainerRuns(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysStartsAreAsks(w) ==> alwaysStartsAreAsks(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysVibeCloudKeepsTheLatestNote(w) ==> alwaysVibeCloudKeepsTheLatestNote(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysATurnRunsOnlyUnderADriver(w) ==> alwaysATurnRunsOnlyUnderADriver(w.(roleRefusals := w.roleRefusals + 1))
{
}

lemma AskTheRoleCannotB(w: Work)
  ensures alwaysOfferNeedsMachineLogin(w) ==> alwaysOfferNeedsMachineLogin(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysAHandoffWaitsOnlyForItsDriver(w) ==> alwaysAHandoffWaitsOnlyForItsDriver(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysQuietOnlyWhilePairedAndIdle(w) ==> alwaysQuietOnlyWhilePairedAndIdle(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysNoMoveBackToASleepingComputer(w) ==> alwaysNoMoveBackToASleepingComputer(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysOnlyTheCloudIsTheVendors(w) ==> alwaysOnlyTheCloudIsTheVendors(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysCountsAreNotNegative(w) ==> alwaysCountsAreNotNegative(w.(roleRefusals := w.roleRefusals + 1))
  ensures alwaysDriverIsSignedIn(w) ==> alwaysDriverIsSignedIn(w.(roleRefusals := w.roleRefusals + 1))
  ensures stepACloudThreadKeepsWhatItRunsOn(w, w.(roleRefusals := w.roleRefusals + 1))
{
}

lemma AskTheRoleCannotC(w: Work)
  ensures stepNothingStartsFromTheAgentWhilePaused(w, w.(roleRefusals := w.roleRefusals + 1))
  ensures stepTheAgentChangesNoLoginKeyOrDriver(w, w.(roleRefusals := w.roleRefusals + 1))
  ensures stepNoHandoffUnderARunningTurn(w, w.(roleRefusals := w.roleRefusals + 1))
  ensures stepPausedHandsOnlyToTheVendor(w, w.(roleRefusals := w.roleRefusals + 1))
  ensures stepVendorsOwnHandoffIsUsed(w, w.(roleRefusals := w.roleRefusals + 1))
  ensures stepHandoffCarriesWorkNotLogins(w, w.(roleRefusals := w.roleRefusals + 1))
  ensures stepHistoryOnlyGrows(w, w.(roleRefusals := w.roleRefusals + 1))
  ensures stepDriverGoesOnlyWithItsLogin(w, w.(roleRefusals := w.roleRefusals + 1))
{
}

lemma AskTheOwnerRefusesA(w: Work)
  ensures alwaysNothingBeforeSignIn(w) ==> alwaysNothingBeforeSignIn(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysCloudLoginOnlyWhereOffered(w) ==> alwaysCloudLoginOnlyWhereOffered(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysOnTheKeyOnlyInTheCloud(w) ==> alwaysOnTheKeyOnlyInTheCloud(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysLocalLoginOnlyOnAPairedComputer(w) ==> alwaysLocalLoginOnlyOnAPairedComputer(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysMachineRunsAreContainerRuns(w) ==> alwaysMachineRunsAreContainerRuns(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysStartsAreAsks(w) ==> alwaysStartsAreAsks(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysVibeCloudKeepsTheLatestNote(w) ==> alwaysVibeCloudKeepsTheLatestNote(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysATurnRunsOnlyUnderADriver(w) ==> alwaysATurnRunsOnlyUnderADriver(w.(ownerRefusals := w.ownerRefusals + 1))
{
}

lemma AskTheOwnerRefusesB(w: Work)
  ensures alwaysOfferNeedsMachineLogin(w) ==> alwaysOfferNeedsMachineLogin(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysAHandoffWaitsOnlyForItsDriver(w) ==> alwaysAHandoffWaitsOnlyForItsDriver(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysQuietOnlyWhilePairedAndIdle(w) ==> alwaysQuietOnlyWhilePairedAndIdle(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysNoMoveBackToASleepingComputer(w) ==> alwaysNoMoveBackToASleepingComputer(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysOnlyTheCloudIsTheVendors(w) ==> alwaysOnlyTheCloudIsTheVendors(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysCountsAreNotNegative(w) ==> alwaysCountsAreNotNegative(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures alwaysDriverIsSignedIn(w) ==> alwaysDriverIsSignedIn(w.(ownerRefusals := w.ownerRefusals + 1))
  ensures stepACloudThreadKeepsWhatItRunsOn(w, w.(ownerRefusals := w.ownerRefusals + 1))
{
}

lemma AskTheOwnerRefusesC(w: Work)
  ensures stepNothingStartsFromTheAgentWhilePaused(w, w.(ownerRefusals := w.ownerRefusals + 1))
  ensures stepTheAgentChangesNoLoginKeyOrDriver(w, w.(ownerRefusals := w.ownerRefusals + 1))
  ensures stepNoHandoffUnderARunningTurn(w, w.(ownerRefusals := w.ownerRefusals + 1))
  ensures stepPausedHandsOnlyToTheVendor(w, w.(ownerRefusals := w.ownerRefusals + 1))
  ensures stepVendorsOwnHandoffIsUsed(w, w.(ownerRefusals := w.ownerRefusals + 1))
  ensures stepHandoffCarriesWorkNotLogins(w, w.(ownerRefusals := w.ownerRefusals + 1))
  ensures stepHistoryOnlyGrows(w, w.(ownerRefusals := w.ownerRefusals + 1))
  ensures stepDriverGoesOnlyWithItsLogin(w, w.(ownerRefusals := w.ownerRefusals + 1))
{
}

lemma AskStartsA(w: Work)
  ensures alwaysNothingBeforeSignIn(w) ==> alwaysNothingBeforeSignIn(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysCloudLoginOnlyWhereOffered(w) ==> alwaysCloudLoginOnlyWhereOffered(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysOnTheKeyOnlyInTheCloud(w) ==> alwaysOnTheKeyOnlyInTheCloud(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysLocalLoginOnlyOnAPairedComputer(w) ==> alwaysLocalLoginOnlyOnAPairedComputer(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysMachineRunsAreContainerRuns(w) ==> alwaysMachineRunsAreContainerRuns(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysStartsAreAsks(w) ==> alwaysStartsAreAsks(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysVibeCloudKeepsTheLatestNote(w) ==> alwaysVibeCloudKeepsTheLatestNote(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysATurnRunsOnlyUnderADriver(w) ==> alwaysATurnRunsOnlyUnderADriver(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
{
}

lemma AskStartsB(w: Work)
  ensures alwaysOfferNeedsMachineLogin(w) ==> alwaysOfferNeedsMachineLogin(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysAHandoffWaitsOnlyForItsDriver(w) ==> alwaysAHandoffWaitsOnlyForItsDriver(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysQuietOnlyWhilePairedAndIdle(w) ==> alwaysQuietOnlyWhilePairedAndIdle(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysNoMoveBackToASleepingComputer(w) ==> alwaysNoMoveBackToASleepingComputer(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysOnlyTheCloudIsTheVendors(w) ==> alwaysOnlyTheCloudIsTheVendors(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysCountsAreNotNegative(w) ==> alwaysCountsAreNotNegative(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures alwaysDriverIsSignedIn(w) ==> alwaysDriverIsSignedIn(w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures stepACloudThreadKeepsWhatItRunsOn(w, w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
{
}

lemma AskStartsC(w: Work)
  ensures !w.paused ==> stepNothingStartsFromTheAgentWhilePaused(w, w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures stepTheAgentChangesNoLoginKeyOrDriver(w, w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures stepNoHandoffUnderARunningTurn(w, w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures stepPausedHandsOnlyToTheVendor(w, w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures stepVendorsOwnHandoffIsUsed(w, w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures stepHandoffCarriesWorkNotLogins(w, w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures stepHistoryOnlyGrows(w, w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
  ensures stepDriverGoesOnlyWithItsLogin(w, w.(agentAsks := w.agentAsks + 1, agentStarts := w.agentStarts + 1))
{
}

lemma AskIsDoneA(w: Work)
  ensures alwaysNothingBeforeSignIn(w) ==> alwaysNothingBeforeSignIn(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysCloudLoginOnlyWhereOffered(w) ==> alwaysCloudLoginOnlyWhereOffered(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysOnTheKeyOnlyInTheCloud(w) ==> alwaysOnTheKeyOnlyInTheCloud(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysLocalLoginOnlyOnAPairedComputer(w) ==> alwaysLocalLoginOnlyOnAPairedComputer(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysMachineRunsAreContainerRuns(w) ==> alwaysMachineRunsAreContainerRuns(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysStartsAreAsks(w) ==> alwaysStartsAreAsks(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysVibeCloudKeepsTheLatestNote(w) ==> alwaysVibeCloudKeepsTheLatestNote(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysATurnRunsOnlyUnderADriver(w) ==> alwaysATurnRunsOnlyUnderADriver(w.(agentAsks := w.agentAsks + 1))
{
}

lemma AskIsDoneB(w: Work)
  ensures alwaysOfferNeedsMachineLogin(w) ==> alwaysOfferNeedsMachineLogin(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysAHandoffWaitsOnlyForItsDriver(w) ==> alwaysAHandoffWaitsOnlyForItsDriver(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysQuietOnlyWhilePairedAndIdle(w) ==> alwaysQuietOnlyWhilePairedAndIdle(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysNoMoveBackToASleepingComputer(w) ==> alwaysNoMoveBackToASleepingComputer(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysOnlyTheCloudIsTheVendors(w) ==> alwaysOnlyTheCloudIsTheVendors(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysCountsAreNotNegative(w) ==> alwaysCountsAreNotNegative(w.(agentAsks := w.agentAsks + 1))
  ensures alwaysDriverIsSignedIn(w) ==> alwaysDriverIsSignedIn(w.(agentAsks := w.agentAsks + 1))
  ensures stepACloudThreadKeepsWhatItRunsOn(w, w.(agentAsks := w.agentAsks + 1))
{
}

lemma AskIsDoneC(w: Work)
  ensures stepNothingStartsFromTheAgentWhilePaused(w, w.(agentAsks := w.agentAsks + 1))
  ensures stepTheAgentChangesNoLoginKeyOrDriver(w, w.(agentAsks := w.agentAsks + 1))
  ensures stepNoHandoffUnderARunningTurn(w, w.(agentAsks := w.agentAsks + 1))
  ensures stepPausedHandsOnlyToTheVendor(w, w.(agentAsks := w.agentAsks + 1))
  ensures stepVendorsOwnHandoffIsUsed(w, w.(agentAsks := w.agentAsks + 1))
  ensures stepHandoffCarriesWorkNotLogins(w, w.(agentAsks := w.agentAsks + 1))
  ensures stepHistoryOnlyGrows(w, w.(agentAsks := w.agentAsks + 1))
  ensures stepDriverGoesOnlyWithItsLogin(w, w.(agentAsks := w.agentAsks + 1))
{
}
