lemma expireRecording_ensures(t: StoreTarget)
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysATargetAsksNoMoreThanItsItems(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysChecklistIsNotNegative(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysOnlyAWindowsTargetShipsUnsigned(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysBuildHadWhatItNeeds(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysABuildWaitsOnlyWhilePaused(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysKeyIsOutOnlyWhileSigning(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysTheTrackHoldsTheLastBuildThatFinished(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysTheReleaseWasSent(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysTheDownloadWasOnTheTrack(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysEachApprovalIsForOneSubmissionOrRelease(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysLiveSessionIsUnderTheIdleLimit(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysChargedNoMoreThanBilled(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysEveryEndedSessionIsRecorded(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysArtifactRetentionWithinBounds(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> alwaysOnlyStoreTargetsHaveTesters(expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepANewTargetAsksOnlyWhatTheOrganizationLacks(t, "expireRecording", expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepChecklistOnlyCountsDown(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepEngineChangesOnlyBetweenOperations(t, "expireRecording", expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepNothingStartsWhilePaused(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepAWaitingBuildStartsWhenBuildsResume(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepStoppingABuildLeavesTheRestAsItWas(t, "expireRecording", expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepOnlyAFinishedBuildChangesTheTrack(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepOnlyTheChosenSignedBuildIsSent(t, "expireRecording", expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepASubmissionStaysWithTheStoreUntilItAnswers(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepOnlyTheStoresApprovalReleases(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepARejectionWaitsOnYouUntilAskedAgain(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepTheDownloadChangesOnlyOnAnApproval(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepSubmissionUsesAnApproval(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepSubmissionsAnswersAndReleasesAreRecorded(t, "expireRecording", expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepOnlySubmissionsAnswersAndReleasesAddAnEntry(t, "expireRecording", expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepOnlyConfirmedDevicesOpen(t, "expireRecording", expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepOnlyOneReceiptEndsASession(t, "expireRecording", expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepOnlyALiveSessionIsBilled(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepNothingIsChargedForASessionWhilePaused(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepARecordingIsNeverLost(t, expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepArtifactsExpireOnlyAfterThirtyDays(t, "expireRecording", expireRecording(t)))
  ensures (inv(t) ==> canExpireRecording(t) ==> stepTestersJoinOnlyFromAnInvite(t, "expireRecording", expireRecording(t)))
{
  if inv(t) && canExpireRecording(t) {
    var after := expireRecording(t);
    var remaining := after.recordingDays;
    if t.keptRecordings == |t.recordingDays| {
      assert remaining == t.recordingDays[1..];
    } else {
      assert remaining == t.recordingDays;
    }
    assert |remaining| <= after.keptRecordings;
    forall d | d in remaining
      ensures 0 <= d <= after.recordingDay
    {
      assert d in t.recordingDays;
      assert after.keptRecordings > 0;
    }
    if after.keptRecordings == 0 {
      assert remaining == [];
      assert after.recordingAgeDays == 0;
    } else if |remaining| == after.keptRecordings {
      assert remaining[0] in remaining;
      assert 0 <= remaining[0] <= t.recordingDay;
    }
    assert alwaysArtifactRetentionWithinBounds(after);
  }
}
