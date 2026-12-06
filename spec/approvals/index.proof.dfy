// spec/approvals/index.md, "The person unpairs a channel from a signed-in session, and a pending request is no longer sent to it or settled from it"
lemma UnpairChannelIs(a: Ask, by_: Actor, origin: Channel, channel: Channel)
  ensures unpairChannel(a, by_, origin, channel).paired == ProofLib.Filter((set_x: Channel) => !((set_x in [channel])), a.paired)
  ensures a.status.Pending? ==> unpairChannel(a, by_, origin, channel).delivered == ProofLib.Filter((set_x: Channel) => !((set_x in [channel])), a.delivered)
  ensures !a.status.Pending? ==> unpairChannel(a, by_, origin, channel).delivered == a.delivered
{
}

lemma UnpairChannelDropsOne(a: Ask, by_: Actor, origin: Channel, channel: Channel)
  ensures forall x :: x in unpairChannel(a, by_, origin, channel).paired <==> (x in a.paired && x != channel)
  ensures forall x :: x in unpairChannel(a, by_, origin, channel).delivered <==> (x in a.delivered && (a.status.Pending? ==> x != channel))
{
  UnpairChannelIs(a, by_, origin, channel);
  forall x ensures x in unpairChannel(a, by_, origin, channel).paired <==> (x in a.paired && x != channel) {
    ProofLib.FilterMember((set_x: Channel) => !((set_x in [channel])), a.paired, x);
  }
  forall x ensures x in unpairChannel(a, by_, origin, channel).delivered <==> (x in a.delivered && (a.status.Pending? ==> x != channel)) {
    ProofLib.FilterMember((set_x: Channel) => !((set_x in [channel])), a.delivered, x);
  }
}

lemma unpairChannel_ensures(a: Ask, by_: Actor, origin: Channel, channel: Channel)
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysAWaitingCodeIsFreshAndForAnUnpairedChannel(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysOnlyAnApprovalIsRisky(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysVibeCloudOnlyAsksAQuestion(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysAStoreSubmissionOrDesktopReleaseIsABuildersOwnStep(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysAMemberRaisesOnlyTheseApprovals(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysSentOnlyToAPairedChannel(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysSentAsSoonAsItMayBe(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysQuietHoursAreAWindowOfWholeHoursThatIsOn(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysRepliesComeFromWhereItWasSent(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysProductionDeploysRestoresAndStoreSubmissionsNeedApproval(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysApprovedBySelfIsTheOwnActionDoneWithAPasskey(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysEachSettledApprovalIsRecordedOnce(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysRiskyIsGivenOnlyWithAPasskey(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysEachKindIsSettledItsOwnWay(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysALiveApprovalIsUnderADayOld(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysAWithdrawnRequestWasNeverAnswered(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> alwaysOnlyAGivenApprovalIsSpent(unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepAChannelIsPairedOnlyByItsFreshCodeWhichIsThenUsedUp(a, unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepReadingStatusChangesNothing(a, "unpairChannel", unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepOnlyThePersonSetsTheQuietHoursWindow(a, "unpairChannel", unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepQuietHoursHoldBackWhatIsNotUrgent(a, unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepOnlyThePersonMarksWhatIsUrgent(a, "unpairChannel", unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepOnlyTheUsersSettingChangesWhatNeedsApproval(a, "unpairChannel", unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepOnlyVibeCloudWithdrawsAPendingRequest(a, "unpairChannel", unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepAWithdrawnRequestStaysWithdrawn(a, unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepSettledStaysSettled(a, unpairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canUnpairChannel(a, by_, origin, channel) ==> stepASpentApprovalStaysSpent(a, unpairChannel(a, by_, origin, channel)))
{
  UnpairChannelDropsOne(a, by_, origin, channel);
}

// spec/approvals/index.md, "What needs approval beyond production deploys, database restores and store submissions is the user's setting"
lemma RequireApprovalIs(a: Ask, by_: Actor, origin: Channel, change: Change, required: bool)
  ensures required ==> requireApproval(a, by_, origin, change, required).needing == a.needing + ProofLib.Filter((set_x: Change) => !((set_x in a.needing)), [change])
  ensures !required ==> requireApproval(a, by_, origin, change, required).needing == ProofLib.Filter((set_x: Change) => !((set_x in [change])), a.needing)
{
}

lemma requireApproval_ensures(a: Ask, by_: Actor, origin: Channel, change: Change, required: bool)
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysAWaitingCodeIsFreshAndForAnUnpairedChannel(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysOnlyAnApprovalIsRisky(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysVibeCloudOnlyAsksAQuestion(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysAStoreSubmissionOrDesktopReleaseIsABuildersOwnStep(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysAMemberRaisesOnlyTheseApprovals(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysSentOnlyToAPairedChannel(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysSentAsSoonAsItMayBe(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysQuietHoursAreAWindowOfWholeHoursThatIsOn(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysRepliesComeFromWhereItWasSent(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysProductionDeploysRestoresAndStoreSubmissionsNeedApproval(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysApprovedBySelfIsTheOwnActionDoneWithAPasskey(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysEachSettledApprovalIsRecordedOnce(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysRiskyIsGivenOnlyWithAPasskey(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysEachKindIsSettledItsOwnWay(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysALiveApprovalIsUnderADayOld(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysAWithdrawnRequestWasNeverAnswered(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> alwaysOnlyAGivenApprovalIsSpent(requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepAChannelIsPairedOnlyByItsFreshCodeWhichIsThenUsedUp(a, requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepReadingStatusChangesNothing(a, "requireApproval", requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepOnlyThePersonSetsTheQuietHoursWindow(a, "requireApproval", requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepQuietHoursHoldBackWhatIsNotUrgent(a, requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepOnlyThePersonMarksWhatIsUrgent(a, "requireApproval", requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepOnlyTheUsersSettingChangesWhatNeedsApproval(a, "requireApproval", requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepOnlyVibeCloudWithdrawsAPendingRequest(a, "requireApproval", requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepAWithdrawnRequestStaysWithdrawn(a, requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepSettledStaysSettled(a, requireApproval(a, by_, origin, change, required)))
  ensures (inv(a) ==> canRequireApproval(a, by_, origin, change, required) ==> stepASpentApprovalStaysSpent(a, requireApproval(a, by_, origin, change, required)))
{
  RequireApprovalIs(a, by_, origin, change, required);
  if !required {
    ProofLib.FilterMember((set_x: Change) => !((set_x in [change])), a.needing, Change.ProductionDeploy);
    ProofLib.FilterMember((set_x: Change) => !((set_x in [change])), a.needing, Change.DatabaseRestore);
    ProofLib.FilterMember((set_x: Change) => !((set_x in [change])), a.needing, Change.StoreSubmission);
  }
}

// spec/approvals/index.md, "A channel is paired once, by the person, from a signed-in session"
lemma PairChannelAddsOne(a: Ask, by_: Actor, origin: Channel, channel: Channel)
  ensures forall x :: x in pairChannel(a, by_, origin, channel).paired <==> (x in a.paired || x == channel)
{
  forall x ensures x in pairChannel(a, by_, origin, channel).paired <==> (x in a.paired || x == channel) {
    ProofLib.FilterMember((set_x: Channel) => !((set_x in a.paired)), [channel], x);
  }
}

lemma pairChannel_ensures(a: Ask, by_: Actor, origin: Channel, channel: Channel)
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysAWaitingCodeIsFreshAndForAnUnpairedChannel(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysOnlyAnApprovalIsRisky(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysVibeCloudOnlyAsksAQuestion(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysAStoreSubmissionOrDesktopReleaseIsABuildersOwnStep(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysAMemberRaisesOnlyTheseApprovals(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysSentOnlyToAPairedChannel(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysSentAsSoonAsItMayBe(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysQuietHoursAreAWindowOfWholeHoursThatIsOn(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysRepliesComeFromWhereItWasSent(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysProductionDeploysRestoresAndStoreSubmissionsNeedApproval(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysApprovedBySelfIsTheOwnActionDoneWithAPasskey(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysEachSettledApprovalIsRecordedOnce(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysRiskyIsGivenOnlyWithAPasskey(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysEachKindIsSettledItsOwnWay(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysALiveApprovalIsUnderADayOld(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysAWithdrawnRequestWasNeverAnswered(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> alwaysOnlyAGivenApprovalIsSpent(pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepAChannelIsPairedOnlyByItsFreshCodeWhichIsThenUsedUp(a, pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepReadingStatusChangesNothing(a, "pairChannel", pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepOnlyThePersonSetsTheQuietHoursWindow(a, "pairChannel", pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepQuietHoursHoldBackWhatIsNotUrgent(a, pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepOnlyThePersonMarksWhatIsUrgent(a, "pairChannel", pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepOnlyTheUsersSettingChangesWhatNeedsApproval(a, "pairChannel", pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepOnlyVibeCloudWithdrawsAPendingRequest(a, "pairChannel", pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepAWithdrawnRequestStaysWithdrawn(a, pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepSettledStaysSettled(a, pairChannel(a, by_, origin, channel)))
  ensures (inv(a) ==> canPairChannel(a, by_, origin, channel) ==> stepASpentApprovalStaysSpent(a, pairChannel(a, by_, origin, channel)))
{
  PairChannelAddsOne(a, by_, origin, channel);
}
