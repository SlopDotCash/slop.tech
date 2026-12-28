// spec/hosting/index.md, "A version is offered for production only while it can reach main"
lemma OpenRequestsKeepsTheAsked(a: App)
  ensures forall x :: x in openRequests(a) <==> (x in a.requests && stillAsked(a, x))
{
  forall x ensures x in ProofLib.Filter((r: Request) => stillAsked(a, r), a.requests) <==> (x in a.requests && stillAsked(a, x)) {
    ProofLib.FilterMember((r: Request) => stillAsked(a, r), a.requests, x);
  }
}

// spec/hosting/index.md, "An open request is for its branch's offered checked version, newer than production and passed, and a given one came from an Owner or Admin"
lemma SoundAfterOpenRequests(a: App, l: App)
  requires alwaysApprovalIsSound(a)
  requires l.requests == a.requests && l.passed == a.passed
  ensures forall x :: x in openRequests(l) ==> x in a.requests
  ensures alwaysApprovalIsSound(l.(requests := openRequests(l)))
{
  OpenRequestsKeepsTheAsked(l);
  var out := l.(requests := openRequests(l));
  forall x | x in out.requests
    ensures stillAsked(out, x) && x.version in out.passed && (!x.given || mayApprove(x.approver))
  {
    assert x in a.requests && stillAsked(l, x);
    assert checkedOf(x.branch, out) == checkedOf(x.branch, l);
    assert offered(out, x.branch) == offered(l, x.branch);
  }
}

// spec/hosting/index.md, "A pass closes only the request for the branch that passed"
lemma PassChecksRequests(a: App, thread: int)
  ensures forall x :: x in passChecks(a, thread).requests <==> (x in a.requests && x.branch != thread)
{
  forall x ensures x in ProofLib.Filter((r: Request) => (r.branch != thread), a.requests) <==> (x in a.requests && x.branch != thread) {
    ProofLib.FilterMember((r: Request) => (r.branch != thread), a.requests, x);
  }
}

// spec/hosting/index.md, "A verified update to main is checked, and main's checked version is its newest update whose run passed"
lemma PassMainChecksRequests(a: App)
  ensures forall x :: x in passMainChecks(a).requests <==> (x in a.requests && x.branch != 0)
{
  forall x ensures x in ProofLib.Filter((r: Request) => (r.branch != 0), a.requests) <==> (x in a.requests && x.branch != 0) {
    ProofLib.FilterMember((r: Request) => (r.branch != 0), a.requests, x);
  }
}

// spec/hosting/index.md, "An Owner or an Admin can decline a pending request, which can then be asked again"
lemma RefuseApprovalRequests(a: App, branch: int, by_: Role)
  ensures forall x :: x in refuseApproval(a, branch, by_).requests <==> (x in a.requests && x.branch != branch)
{
  forall x ensures x in ProofLib.Filter((r: Request) => (r.branch != branch), a.requests) <==> (x in a.requests && x.branch != branch) {
    ProofLib.FilterMember((r: Request) => (r.branch != branch), a.requests, x);
  }
}

// spec/hosting/index.md, "A deploy to production that fails leaves production on the version it ran and its database as it was, and spends its approval"
lemma FailPromoteRequests(a: App, branch: int)
  ensures forall x :: x in failPromote(a, branch).requests <==> (x in a.requests && x.branch != branch)
{
  forall x ensures x in ProofLib.Filter((r: Request) => (r.branch != branch), a.requests) <==> (x in a.requests && x.branch != branch) {
    ProofLib.FilterMember((r: Request) => (r.branch != branch), a.requests, x);
  }
}

// spec/hosting/index.md, "A rebase is a push, and only a rebase clears its thread's Can't merge mark"
lemma RebaseClearsItsThreadsMark(a: App, thread: int)
  ensures rebase(a, thread).cantMerge == ProofLib.Filter((t: int) => (t != thread), a.cantMerge)
  ensures forall x :: x in rebase(a, thread).cantMerge <==> (x in a.cantMerge && x != thread)
{
  forall x ensures x in ProofLib.Filter((t: int) => (t != thread), a.cantMerge) <==> (x in a.cantMerge && x != thread) {
    ProofLib.FilterMember((t: int) => (t != thread), a.cantMerge, x);
  }
}

// spec/hosting/index.md, "An Owner or an Admin removes a secret by name from the preview, from production or from both, as one secret change"
lemma RemoveSecretDropsItsName(a: App, name: string, place: Place, by_: Role)
  ensures forall x :: x in removeSecret(a, name, place, by_).previewSecrets <==> (x in a.previewSecrets && (fromPreview(place) ==> x != name))
  ensures forall x :: x in removeSecret(a, name, place, by_).productionSecrets <==> (x in a.productionSecrets && (fromProduction(place) ==> x != name))
{
  forall x ensures x in ProofLib.Filter((set_x: string) => !((set_x in [name])), a.previewSecrets) <==> (x in a.previewSecrets && x != name) {
    ProofLib.FilterMember((set_x: string) => !((set_x in [name])), a.previewSecrets, x);
  }
  forall x ensures x in ProofLib.Filter((set_x: string) => !((set_x in [name])), a.productionSecrets) <==> (x in a.productionSecrets && x != name) {
    ProofLib.FilterMember((set_x: string) => !((set_x in [name])), a.productionSecrets, x);
  }
}

// spec/hosting/index.md, "An Owner or an Admin removes a custom domain, which stops serving at once and ends its monthly fee"
lemma RemoveDomainDropsOnlyItsFee(a: App, by_: Role)
  ensures forall x :: x in removeDomain(a, by_).fees <==> (x in a.fees && x != DomainFee)
{
  forall x ensures x in ProofLib.Filter((set_x: FixedFee) => !((set_x in [DomainFee])), a.fees) <==> (x in a.fees && x != DomainFee) {
    ProofLib.FilterMember((set_x: FixedFee) => !((set_x in [DomainFee])), a.fees, x);
  }
}

// spec/hosting/index.md, "Every push is a new version from its thread, and the newest push is deployed to that thread's preview when its checks pass"
lemma passChecks_ensures(a: App, thread: int)
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysDeploysAreInThePast(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysEachThreadKeepsItsPreview(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysPublicationHasApproval(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysFailedDeploysAreCounted(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysCantMergeIsUnmerged(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysApprovalIsSound(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysVersionsAreOrdered(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysShippedPassedChecks(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysShippedBeforeData(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysFixedFeesAcceptedFirst(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysDomainHasItsName(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> alwaysLogsAndObservabilityAreSound(passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepAPassClosesOnlyItsOwnRequest(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepOnlyARebaseClearsCantMerge(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepPreviewExpiresOnlyWhenStale(a, passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepDeployRevives(a, passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepPreviewsStay(a, passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepADeployLeavesOtherThreadsAlone(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepPushKeepsCheckedPreview(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepApprovalLastsADay(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepPublicationUsesOneApproval(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepAConflictMarksItsThread(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepDeployMergesItsThread(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepProductionNeedsApproval(a, passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepVersionsOnlyGrow(a, passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepRestoresAndDomainsAreRecorded(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepOnlyRecordedChangesAddAnEntry(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepNothingStartsWhileStoppedOrPaused(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepShippedIsKept(a, passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepRestorePointBeforeEveryChange(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepOnlyASwapTakesTheDatabaseBack(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepRollbackKeepsTheDatabase(a, passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepPostgresOnlyWhenAsked(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepSecretsStayInTheirEnvironment(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepOnlyAServingDomainCostsMoney(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepARemovedDomainStopsAndEndsItsFee(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepOnlyARemovedDomainEndsItsFee(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepDomainServesAfterItsRecord(a, "passChecks", passChecks(a, thread)))
  ensures (inv(a) ==> canPassChecks(a, thread) ==> stepLogsKeptSevenDays(a, passChecks(a, thread)))
{
  if inv(a) && canPassChecks(a, thread) {
    PassChecksRequests(a, thread);
    var after := passChecks(a, thread);
    assert thread > 0;
    forall x | x in after.requests
      ensures stillAsked(after, x) && x.version in after.passed && (!x.given || mayApprove(x.approver))
    {
      assert x in a.requests && stillAsked(a, x);
      assert checkedOf(x.branch, after) == checkedOf(x.branch, a);
      assert offered(after, x.branch) == offered(a, x.branch);
    }
  }
}

// spec/hosting/index.md, "A verified update to main is checked, and main's checked version is its newest update whose run passed"
lemma passMainChecks_ensures(a: App)
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysDeploysAreInThePast(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysEachThreadKeepsItsPreview(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysPublicationHasApproval(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysFailedDeploysAreCounted(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysCantMergeIsUnmerged(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysApprovalIsSound(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysVersionsAreOrdered(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysShippedPassedChecks(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysShippedBeforeData(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysFixedFeesAcceptedFirst(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysDomainHasItsName(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> alwaysLogsAndObservabilityAreSound(passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepAPassClosesOnlyItsOwnRequest(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepOnlyARebaseClearsCantMerge(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepPreviewExpiresOnlyWhenStale(a, passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepDeployRevives(a, passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepPreviewsStay(a, passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepADeployLeavesOtherThreadsAlone(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepPushKeepsCheckedPreview(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepApprovalLastsADay(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepPublicationUsesOneApproval(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepAConflictMarksItsThread(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepDeployMergesItsThread(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepProductionNeedsApproval(a, passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepVersionsOnlyGrow(a, passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepRestoresAndDomainsAreRecorded(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepOnlyRecordedChangesAddAnEntry(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepNothingStartsWhileStoppedOrPaused(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepShippedIsKept(a, passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepRestorePointBeforeEveryChange(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepOnlyASwapTakesTheDatabaseBack(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepRollbackKeepsTheDatabase(a, passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepPostgresOnlyWhenAsked(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepSecretsStayInTheirEnvironment(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepOnlyAServingDomainCostsMoney(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepARemovedDomainStopsAndEndsItsFee(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepOnlyARemovedDomainEndsItsFee(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepDomainServesAfterItsRecord(a, "passMainChecks", passMainChecks(a)))
  ensures (inv(a) ==> canPassMainChecks(a) ==> stepLogsKeptSevenDays(a, passMainChecks(a)))
{
  if inv(a) && canPassMainChecks(a) {
    PassMainChecksRequests(a);
    var after := passMainChecks(a);
    forall x | x in after.requests
      ensures stillAsked(after, x) && x.version in after.passed && (!x.given || mayApprove(x.approver))
    {
      assert x in a.requests && stillAsked(a, x);
      assert checkedOf(x.branch, after) == checkedOf(x.branch, a);
      assert offered(after, x.branch) == offered(a, x.branch);
    }
  }
}

// spec/hosting/index.md, "A rebase is a push, and only a rebase clears its thread's Can't merge mark"
lemma rebase_ensures(a: App, thread: int)
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysDeploysAreInThePast(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysEachThreadKeepsItsPreview(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysPublicationHasApproval(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysFailedDeploysAreCounted(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysCantMergeIsUnmerged(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysApprovalIsSound(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysVersionsAreOrdered(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysShippedPassedChecks(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysShippedBeforeData(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysFixedFeesAcceptedFirst(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysDomainHasItsName(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> alwaysLogsAndObservabilityAreSound(rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepAPassClosesOnlyItsOwnRequest(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepOnlyARebaseClearsCantMerge(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepPreviewExpiresOnlyWhenStale(a, rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepDeployRevives(a, rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepPreviewsStay(a, rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepADeployLeavesOtherThreadsAlone(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepPushKeepsCheckedPreview(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepApprovalLastsADay(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepPublicationUsesOneApproval(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepAConflictMarksItsThread(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepDeployMergesItsThread(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepProductionNeedsApproval(a, rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepVersionsOnlyGrow(a, rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepRestoresAndDomainsAreRecorded(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepOnlyRecordedChangesAddAnEntry(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepNothingStartsWhileStoppedOrPaused(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepShippedIsKept(a, rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepRestorePointBeforeEveryChange(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepOnlyASwapTakesTheDatabaseBack(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepRollbackKeepsTheDatabase(a, rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepPostgresOnlyWhenAsked(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepSecretsStayInTheirEnvironment(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepOnlyAServingDomainCostsMoney(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepARemovedDomainStopsAndEndsItsFee(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepOnlyARemovedDomainEndsItsFee(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepDomainServesAfterItsRecord(a, "rebase", rebase(a, thread)))
  ensures (inv(a) ==> canRebase(a, thread) ==> stepLogsKeptSevenDays(a, rebase(a, thread)))
{
  if inv(a) && canRebase(a, thread) {
    RebaseClearsItsThreadsMark(a, thread);
    var after := rebase(a, thread);
    assert after.requests == a.requests;
    forall x | x in after.requests
      ensures stillAsked(after, x) && x.version in after.passed && (!x.given || mayApprove(x.approver))
    {
      assert stillAsked(a, x);
      assert x.branch != thread;
      assert checkedOf(x.branch, after) == checkedOf(x.branch, a);
      assert offered(after, x.branch) == offered(a, x.branch);
    }
    assert thread in a.cantMerge && !(thread in after.cantMerge) && newestOf(thread, after) == after.pushed;
  }
}

// spec/hosting/index.md, "An Owner or an Admin can decline a pending request, which can then be asked again"
lemma refuseApproval_ensures(a: App, branch: int, by_: Role)
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysDeploysAreInThePast(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysEachThreadKeepsItsPreview(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysPublicationHasApproval(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysFailedDeploysAreCounted(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysCantMergeIsUnmerged(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysApprovalIsSound(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysVersionsAreOrdered(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysShippedPassedChecks(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysShippedBeforeData(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysFixedFeesAcceptedFirst(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysDomainHasItsName(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> alwaysLogsAndObservabilityAreSound(refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepAPassClosesOnlyItsOwnRequest(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepOnlyARebaseClearsCantMerge(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepPreviewExpiresOnlyWhenStale(a, refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepDeployRevives(a, refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepPreviewsStay(a, refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepADeployLeavesOtherThreadsAlone(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepPushKeepsCheckedPreview(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepApprovalLastsADay(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepPublicationUsesOneApproval(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepAConflictMarksItsThread(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepDeployMergesItsThread(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepProductionNeedsApproval(a, refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepVersionsOnlyGrow(a, refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepRestoresAndDomainsAreRecorded(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepOnlyRecordedChangesAddAnEntry(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepNothingStartsWhileStoppedOrPaused(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepShippedIsKept(a, refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepRestorePointBeforeEveryChange(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepOnlyASwapTakesTheDatabaseBack(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepRollbackKeepsTheDatabase(a, refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepPostgresOnlyWhenAsked(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepSecretsStayInTheirEnvironment(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepOnlyAServingDomainCostsMoney(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepARemovedDomainStopsAndEndsItsFee(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepOnlyARemovedDomainEndsItsFee(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepDomainServesAfterItsRecord(a, "refuseApproval", refuseApproval(a, branch, by_)))
  ensures (inv(a) ==> canRefuseApproval(a, branch, by_) ==> stepLogsKeptSevenDays(a, refuseApproval(a, branch, by_)))
{
  if inv(a) && canRefuseApproval(a, branch, by_) {
    RefuseApprovalRequests(a, branch, by_);
    var after := refuseApproval(a, branch, by_);
    forall x | x in after.requests
      ensures stillAsked(after, x) && x.version in after.passed && (!x.given || mayApprove(x.approver))
    {
      assert x in a.requests && stillAsked(a, x);
      assert checkedOf(x.branch, after) == checkedOf(x.branch, a);
      assert offered(after, x.branch) == offered(a, x.branch);
    }
  }
}

// spec/hosting/index.md, "A deploy to production that fails leaves production on the version it ran and its database as it was, and spends its approval"
lemma failPromote_ensures(a: App, branch: int)
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysDeploysAreInThePast(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysEachThreadKeepsItsPreview(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysPublicationHasApproval(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysFailedDeploysAreCounted(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysCantMergeIsUnmerged(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysApprovalIsSound(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysVersionsAreOrdered(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysShippedPassedChecks(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysShippedBeforeData(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysFixedFeesAcceptedFirst(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysDomainHasItsName(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> alwaysLogsAndObservabilityAreSound(failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepAPassClosesOnlyItsOwnRequest(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepOnlyARebaseClearsCantMerge(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepPreviewExpiresOnlyWhenStale(a, failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepDeployRevives(a, failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepPreviewsStay(a, failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepADeployLeavesOtherThreadsAlone(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepPushKeepsCheckedPreview(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepApprovalLastsADay(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepPublicationUsesOneApproval(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepAConflictMarksItsThread(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepDeployMergesItsThread(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepProductionNeedsApproval(a, failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepVersionsOnlyGrow(a, failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepRestoresAndDomainsAreRecorded(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepOnlyRecordedChangesAddAnEntry(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepNothingStartsWhileStoppedOrPaused(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepShippedIsKept(a, failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepRestorePointBeforeEveryChange(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepOnlyASwapTakesTheDatabaseBack(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepRollbackKeepsTheDatabase(a, failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepPostgresOnlyWhenAsked(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepSecretsStayInTheirEnvironment(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepOnlyAServingDomainCostsMoney(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepARemovedDomainStopsAndEndsItsFee(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepOnlyARemovedDomainEndsItsFee(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepDomainServesAfterItsRecord(a, "failPromote", failPromote(a, branch)))
  ensures (inv(a) ==> canFailPromote(a, branch) ==> stepLogsKeptSevenDays(a, failPromote(a, branch)))
{
  if inv(a) && canFailPromote(a, branch) {
    FailPromoteRequests(a, branch);
    var after := failPromote(a, branch);
    forall x | x in after.requests
      ensures stillAsked(after, x) && x.version in after.passed && (!x.given || mayApprove(x.approver))
    {
      assert x in a.requests && stillAsked(a, x);
      assert checkedOf(x.branch, after) == checkedOf(x.branch, a);
      assert offered(after, x.branch) == offered(a, x.branch);
    }
    var g :| g in a.requests && g.branch == branch && g.given;
    assert !(g in after.requests);
  }
}

// spec/hosting/index.md, "Chat says when a thread becomes ready for review and when it stops being ready"
lemma setReady_ensures(a: App, thread: int, on: bool)
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysDeploysAreInThePast(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysEachThreadKeepsItsPreview(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysPublicationHasApproval(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysFailedDeploysAreCounted(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysCantMergeIsUnmerged(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysApprovalIsSound(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysVersionsAreOrdered(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysShippedPassedChecks(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysShippedBeforeData(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysFixedFeesAcceptedFirst(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysDomainHasItsName(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> alwaysLogsAndObservabilityAreSound(setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepAPassClosesOnlyItsOwnRequest(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepOnlyARebaseClearsCantMerge(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepPreviewExpiresOnlyWhenStale(a, setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepDeployRevives(a, setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepPreviewsStay(a, setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepADeployLeavesOtherThreadsAlone(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepPushKeepsCheckedPreview(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepApprovalLastsADay(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepPublicationUsesOneApproval(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepAConflictMarksItsThread(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepDeployMergesItsThread(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepProductionNeedsApproval(a, setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepVersionsOnlyGrow(a, setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepRestoresAndDomainsAreRecorded(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepOnlyRecordedChangesAddAnEntry(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepNothingStartsWhileStoppedOrPaused(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepShippedIsKept(a, setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepRestorePointBeforeEveryChange(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepOnlyASwapTakesTheDatabaseBack(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepRollbackKeepsTheDatabase(a, setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepPostgresOnlyWhenAsked(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepSecretsStayInTheirEnvironment(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepOnlyAServingDomainCostsMoney(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepARemovedDomainStopsAndEndsItsFee(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepOnlyARemovedDomainEndsItsFee(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepDomainServesAfterItsRecord(a, "setReady", setReady(a, thread, on)))
  ensures (inv(a) ==> canSetReady(a, thread, on) ==> stepLogsKeptSevenDays(a, setReady(a, thread, on)))
{
  if inv(a) && canSetReady(a, thread, on) {
    var l := a.(ready := a.ready[thread := on]);
    SoundAfterOpenRequests(a, l);
    OpenRequestsKeepsTheAsked(l);
    assert setReady(a, thread, on) == l.(requests := openRequests(l));
  }
}

// spec/hosting/index.md, "A builder turns the mirror to GitHub on and off, and turning it on closes an open approval for a thread that is not merged"
lemma setMirrored_ensures(a: App, on: bool, by_: Role)
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysDeploysAreInThePast(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysEachThreadKeepsItsPreview(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysPublicationHasApproval(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysFailedDeploysAreCounted(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysCantMergeIsUnmerged(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysApprovalIsSound(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysVersionsAreOrdered(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysShippedPassedChecks(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysShippedBeforeData(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysFixedFeesAcceptedFirst(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysDomainHasItsName(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> alwaysLogsAndObservabilityAreSound(setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepAPassClosesOnlyItsOwnRequest(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepOnlyARebaseClearsCantMerge(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepPreviewExpiresOnlyWhenStale(a, setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepDeployRevives(a, setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepPreviewsStay(a, setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepADeployLeavesOtherThreadsAlone(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepPushKeepsCheckedPreview(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepApprovalLastsADay(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepPublicationUsesOneApproval(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepAConflictMarksItsThread(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepDeployMergesItsThread(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepProductionNeedsApproval(a, setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepVersionsOnlyGrow(a, setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepRestoresAndDomainsAreRecorded(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepOnlyRecordedChangesAddAnEntry(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepNothingStartsWhileStoppedOrPaused(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepShippedIsKept(a, setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepRestorePointBeforeEveryChange(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepOnlyASwapTakesTheDatabaseBack(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepRollbackKeepsTheDatabase(a, setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepPostgresOnlyWhenAsked(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepSecretsStayInTheirEnvironment(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepOnlyAServingDomainCostsMoney(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepARemovedDomainStopsAndEndsItsFee(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepOnlyARemovedDomainEndsItsFee(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepDomainServesAfterItsRecord(a, "setMirrored", setMirrored(a, on, by_)))
  ensures (inv(a) ==> canSetMirrored(a, on, by_) ==> stepLogsKeptSevenDays(a, setMirrored(a, on, by_)))
{
  if inv(a) && canSetMirrored(a, on, by_) {
    var l := a.(mirrored := on);
    SoundAfterOpenRequests(a, l);
    OpenRequestsKeepsTheAsked(l);
    assert setMirrored(a, on, by_) == l.(requests := openRequests(l));
  }
}

// spec/hosting/index.md, "A thread is merged on its pull request in a project mirrored to GitHub, or in VibeCloud otherwise, and main then has a new version to check"
lemma merge_ensures(a: App, thread: int)
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysDeploysAreInThePast(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysEachThreadKeepsItsPreview(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysPublicationHasApproval(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysFailedDeploysAreCounted(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysCantMergeIsUnmerged(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysApprovalIsSound(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysVersionsAreOrdered(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysShippedPassedChecks(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysShippedBeforeData(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysFixedFeesAcceptedFirst(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysDomainHasItsName(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> alwaysLogsAndObservabilityAreSound(merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepAPassClosesOnlyItsOwnRequest(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepOnlyARebaseClearsCantMerge(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepPreviewExpiresOnlyWhenStale(a, merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepDeployRevives(a, merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepPreviewsStay(a, merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepADeployLeavesOtherThreadsAlone(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepPushKeepsCheckedPreview(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepApprovalLastsADay(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepPublicationUsesOneApproval(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepAConflictMarksItsThread(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepDeployMergesItsThread(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepProductionNeedsApproval(a, merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepVersionsOnlyGrow(a, merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepRestoresAndDomainsAreRecorded(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepOnlyRecordedChangesAddAnEntry(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepNothingStartsWhileStoppedOrPaused(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepShippedIsKept(a, merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepRestorePointBeforeEveryChange(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepOnlyASwapTakesTheDatabaseBack(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepRollbackKeepsTheDatabase(a, merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepPostgresOnlyWhenAsked(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepSecretsStayInTheirEnvironment(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepOnlyAServingDomainCostsMoney(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepARemovedDomainStopsAndEndsItsFee(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepOnlyARemovedDomainEndsItsFee(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepDomainServesAfterItsRecord(a, "merge", merge(a, thread)))
  ensures (inv(a) ==> canMerge(a, thread) ==> stepLogsKeptSevenDays(a, merge(a, thread)))
{
  if inv(a) && canMerge(a, thread) {
    var l := a.(merged := (a.merged + [thread]), pushed := (a.pushed + 1), newest := a.newest[0 := (a.pushed + 1)]);
    SoundAfterOpenRequests(a, l);
    OpenRequestsKeepsTheAsked(l);
    assert merge(a, thread) == l.(requests := openRequests(l));
  }
}

// spec/hosting/index.md, "A verified update to main is checked, and main's checked version is its newest update whose run passed"
lemma receiveMainPush_ensures(a: App)
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysDeploysAreInThePast(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysEachThreadKeepsItsPreview(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysPublicationHasApproval(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysFailedDeploysAreCounted(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysCantMergeIsUnmerged(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysApprovalIsSound(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysVersionsAreOrdered(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysShippedPassedChecks(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysShippedBeforeData(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysFixedFeesAcceptedFirst(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysDomainHasItsName(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> alwaysLogsAndObservabilityAreSound(receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepAPassClosesOnlyItsOwnRequest(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepOnlyARebaseClearsCantMerge(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepPreviewExpiresOnlyWhenStale(a, receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepDeployRevives(a, receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepPreviewsStay(a, receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepADeployLeavesOtherThreadsAlone(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepPushKeepsCheckedPreview(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepApprovalLastsADay(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepPublicationUsesOneApproval(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepAConflictMarksItsThread(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepDeployMergesItsThread(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepProductionNeedsApproval(a, receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepVersionsOnlyGrow(a, receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepRestoresAndDomainsAreRecorded(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepOnlyRecordedChangesAddAnEntry(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepNothingStartsWhileStoppedOrPaused(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepShippedIsKept(a, receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepRestorePointBeforeEveryChange(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepOnlyASwapTakesTheDatabaseBack(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepRollbackKeepsTheDatabase(a, receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepPostgresOnlyWhenAsked(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepSecretsStayInTheirEnvironment(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepOnlyAServingDomainCostsMoney(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepARemovedDomainStopsAndEndsItsFee(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepOnlyARemovedDomainEndsItsFee(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepDomainServesAfterItsRecord(a, "receiveMainPush", receiveMainPush(a)))
  ensures (inv(a) ==> canReceiveMainPush(a) ==> stepLogsKeptSevenDays(a, receiveMainPush(a)))
{
  if inv(a) && canReceiveMainPush(a) {
    var received := a.(pushed := (a.pushed + 1), newest := a.newest[0 := (a.pushed + 1)]);
    SoundAfterOpenRequests(a, received);
    assert receiveMainPush(a) == received.(requests := openRequests(received));
  }
}

// spec/hosting/index.md, "An Owner or an Admin puts production back on any other version it has run, in one step"
lemma rollBack_ensures(a: App, version: int, by_: Role)
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysDeploysAreInThePast(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysEachThreadKeepsItsPreview(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysPublicationHasApproval(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysFailedDeploysAreCounted(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysCantMergeIsUnmerged(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysApprovalIsSound(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysVersionsAreOrdered(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysShippedPassedChecks(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysShippedBeforeData(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysFixedFeesAcceptedFirst(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysDomainHasItsName(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> alwaysLogsAndObservabilityAreSound(rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepAPassClosesOnlyItsOwnRequest(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepOnlyARebaseClearsCantMerge(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepPreviewExpiresOnlyWhenStale(a, rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepDeployRevives(a, rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepPreviewsStay(a, rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepADeployLeavesOtherThreadsAlone(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepPushKeepsCheckedPreview(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepApprovalLastsADay(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepPublicationUsesOneApproval(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepAConflictMarksItsThread(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepDeployMergesItsThread(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepProductionNeedsApproval(a, rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepVersionsOnlyGrow(a, rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepRestoresAndDomainsAreRecorded(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepOnlyRecordedChangesAddAnEntry(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepNothingStartsWhileStoppedOrPaused(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepShippedIsKept(a, rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepRestorePointBeforeEveryChange(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepOnlyASwapTakesTheDatabaseBack(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepRollbackKeepsTheDatabase(a, rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepPostgresOnlyWhenAsked(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepSecretsStayInTheirEnvironment(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepOnlyAServingDomainCostsMoney(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepARemovedDomainStopsAndEndsItsFee(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepOnlyARemovedDomainEndsItsFee(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepDomainServesAfterItsRecord(a, "rollBack", rollBack(a, version, by_)))
  ensures (inv(a) ==> canRollBack(a, version, by_) ==> stepLogsKeptSevenDays(a, rollBack(a, version, by_)))
{
  if inv(a) && canRollBack(a, version, by_) {
    var l := a.(production := version, rollbacks := (a.rollbacks + 1), recorded := (a.recorded + 1));
    SoundAfterOpenRequests(a, l);
    OpenRequestsKeepsTheAsked(l);
    assert rollBack(a, version, by_) == l.(requests := openRequests(l));
  }
}

// spec/hosting/index.md, "Production takes the checked version once its approval is given"
lemma promote_ensures(a: App, branch: int)
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysDeploysAreInThePast(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysEachThreadKeepsItsPreview(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysPublicationHasApproval(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysFailedDeploysAreCounted(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysCantMergeIsUnmerged(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysApprovalIsSound(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysVersionsAreOrdered(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysShippedPassedChecks(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysShippedBeforeData(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysFixedFeesAcceptedFirst(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysDomainHasItsName(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> alwaysLogsAndObservabilityAreSound(promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepAPassClosesOnlyItsOwnRequest(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepOnlyARebaseClearsCantMerge(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepPreviewExpiresOnlyWhenStale(a, promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepDeployRevives(a, promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepPreviewsStay(a, promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepADeployLeavesOtherThreadsAlone(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepPushKeepsCheckedPreview(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepApprovalLastsADay(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepPublicationUsesOneApproval(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepAConflictMarksItsThread(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepDeployMergesItsThread(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepProductionNeedsApproval(a, promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepVersionsOnlyGrow(a, promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepRestoresAndDomainsAreRecorded(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepOnlyRecordedChangesAddAnEntry(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepNothingStartsWhileStoppedOrPaused(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepShippedIsKept(a, promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepRestorePointBeforeEveryChange(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepOnlyASwapTakesTheDatabaseBack(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepRollbackKeepsTheDatabase(a, promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepPostgresOnlyWhenAsked(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepSecretsStayInTheirEnvironment(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepOnlyAServingDomainCostsMoney(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepARemovedDomainStopsAndEndsItsFee(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepOnlyARemovedDomainEndsItsFee(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepDomainServesAfterItsRecord(a, "promote", promote(a, branch)))
  ensures (inv(a) ==> canPromote(a, branch) ==> stepLogsKeptSevenDays(a, promote(a, branch)))
{
  if inv(a) && canPromote(a, branch) {
    var l := released(branch, a).(publishing := []);
    SoundAfterOpenRequests(a, l);
    assert promote(a, branch) == l.(requests := openRequests(l));
    var g :| g in a.requests && g.branch == branch && g.given;
    assert g.version == checkedOf(branch, a) && mayApprove(g.approver);
    assert g in a.requests + a.publishing;
    assert givenFor(a, l.production);
  }
}

// spec/hosting/index.md, "Publishing a checked main revision waits for its route to be installed"
lemma queuePromotion_ensures(a: App, branch: int, by_: Role)
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysDeploysAreInThePast(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysEachThreadKeepsItsPreview(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysPublicationHasApproval(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysFailedDeploysAreCounted(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysCantMergeIsUnmerged(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysApprovalIsSound(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysVersionsAreOrdered(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysShippedPassedChecks(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysShippedBeforeData(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysFixedFeesAcceptedFirst(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysDomainHasItsName(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> alwaysLogsAndObservabilityAreSound(queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepAPassClosesOnlyItsOwnRequest(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepOnlyARebaseClearsCantMerge(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepPreviewExpiresOnlyWhenStale(a, queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepDeployRevives(a, queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepPreviewsStay(a, queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepADeployLeavesOtherThreadsAlone(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepPushKeepsCheckedPreview(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepApprovalLastsADay(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepPublicationUsesOneApproval(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepAConflictMarksItsThread(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepDeployMergesItsThread(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepProductionNeedsApproval(a, queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepVersionsOnlyGrow(a, queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepRestoresAndDomainsAreRecorded(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepOnlyRecordedChangesAddAnEntry(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepNothingStartsWhileStoppedOrPaused(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepShippedIsKept(a, queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepRestorePointBeforeEveryChange(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepOnlyASwapTakesTheDatabaseBack(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepRollbackKeepsTheDatabase(a, queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepPostgresOnlyWhenAsked(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepSecretsStayInTheirEnvironment(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepOnlyAServingDomainCostsMoney(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepARemovedDomainStopsAndEndsItsFee(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepOnlyARemovedDomainEndsItsFee(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepDomainServesAfterItsRecord(a, "queuePromotion", queuePromotion(a, branch, by_)))
  ensures (inv(a) ==> canQueuePromotion(a, branch, by_) ==> stepLogsKeptSevenDays(a, queuePromotion(a, branch, by_)))
{
  if inv(a) && canQueuePromotion(a, branch, by_) {
    var after := queuePromotion(a, branch, by_);
    assert |after.publishing| == 1;
    forall x | x in after.publishing
      ensures x in a.requests && x.branch == 0 && x.given && mayApprove(x.approver) &&
        stillAsked(after, x) && x.version in after.passed
    {
      ProofLib.FilterMember((r: Request) => (r.branch == branch && r.given), a.requests, x);
      assert x in a.requests && x.branch == branch && x.given;
      assert stillAsked(a, x) && mayApprove(x.approver);
      assert checkedOf(x.branch, after) == checkedOf(x.branch, a);
      assert offered(after, x.branch) == offered(a, x.branch);
    }
  }
}

// spec/hosting/index.md, "Publishing a checked main revision waits for its route to be installed"
lemma confirmPromotion_ensures(a: App, version: int)
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysDeploysAreInThePast(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysEachThreadKeepsItsPreview(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysPublicationHasApproval(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysFailedDeploysAreCounted(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysCantMergeIsUnmerged(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysApprovalIsSound(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysVersionsAreOrdered(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysShippedPassedChecks(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysShippedBeforeData(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysFixedFeesAcceptedFirst(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysDomainHasItsName(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> alwaysLogsAndObservabilityAreSound(confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepAPassClosesOnlyItsOwnRequest(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepOnlyARebaseClearsCantMerge(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepPreviewExpiresOnlyWhenStale(a, confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepDeployRevives(a, confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepPreviewsStay(a, confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepADeployLeavesOtherThreadsAlone(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepPushKeepsCheckedPreview(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepApprovalLastsADay(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepPublicationUsesOneApproval(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepAConflictMarksItsThread(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepDeployMergesItsThread(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepProductionNeedsApproval(a, confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepVersionsOnlyGrow(a, confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepRestoresAndDomainsAreRecorded(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepOnlyRecordedChangesAddAnEntry(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepNothingStartsWhileStoppedOrPaused(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepShippedIsKept(a, confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepRestorePointBeforeEveryChange(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepOnlyASwapTakesTheDatabaseBack(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepRollbackKeepsTheDatabase(a, confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepPostgresOnlyWhenAsked(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepSecretsStayInTheirEnvironment(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepOnlyAServingDomainCostsMoney(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepARemovedDomainStopsAndEndsItsFee(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepOnlyARemovedDomainEndsItsFee(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepDomainServesAfterItsRecord(a, "confirmPromotion", confirmPromotion(a, version)))
  ensures (inv(a) ==> canConfirmPromotion(a, version) ==> stepLogsKeptSevenDays(a, confirmPromotion(a, version)))
{
  if inv(a) && canConfirmPromotion(a, version) {
    var l := released(0, a).(publishing := []);
    SoundAfterOpenRequests(a, l);
    assert confirmPromotion(a, version) == l.(requests := openRequests(l));
    var g :| g in a.publishing && g.version == version && g.branch == 0 && g.given && mayApprove(g.approver);
    assert g in a.requests + a.publishing;
    assert givenFor(a, l.production);
  }
}

// spec/hosting/index.md, "A deploy whose merge conflicts with main fails, marks its thread Can't merge and spends its approval"
lemma failMerge_ensures(a: App, branch: int)
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysDeploysAreInThePast(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysEachThreadKeepsItsPreview(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysPublicationHasApproval(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysFailedDeploysAreCounted(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysCantMergeIsUnmerged(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysApprovalIsSound(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysVersionsAreOrdered(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysShippedPassedChecks(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysShippedBeforeData(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysFixedFeesAcceptedFirst(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysDomainHasItsName(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> alwaysLogsAndObservabilityAreSound(failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepAPassClosesOnlyItsOwnRequest(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepOnlyARebaseClearsCantMerge(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepPreviewExpiresOnlyWhenStale(a, failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepDeployRevives(a, failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepPreviewsStay(a, failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepADeployLeavesOtherThreadsAlone(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepPushKeepsCheckedPreview(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepApprovalLastsADay(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepPublicationUsesOneApproval(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepAConflictMarksItsThread(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepDeployMergesItsThread(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepProductionNeedsApproval(a, failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepVersionsOnlyGrow(a, failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepRestoresAndDomainsAreRecorded(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepOnlyRecordedChangesAddAnEntry(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepNothingStartsWhileStoppedOrPaused(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepShippedIsKept(a, failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepRestorePointBeforeEveryChange(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepOnlyASwapTakesTheDatabaseBack(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepRollbackKeepsTheDatabase(a, failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepPostgresOnlyWhenAsked(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepSecretsStayInTheirEnvironment(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepOnlyAServingDomainCostsMoney(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepARemovedDomainStopsAndEndsItsFee(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepOnlyARemovedDomainEndsItsFee(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepDomainServesAfterItsRecord(a, "failMerge", failMerge(a, branch)))
  ensures (inv(a) ==> canFailMerge(a, branch) ==> stepLogsKeptSevenDays(a, failMerge(a, branch)))
{
  if inv(a) && canFailMerge(a, branch) {
    var l := a.(failedDeploys := (a.failedDeploys + 1), recorded := (a.recorded + 1), cantMerge := (if (branch in a.cantMerge) then a.cantMerge else (a.cantMerge + [branch])));
    SoundAfterOpenRequests(a, l);
    OpenRequestsKeepsTheAsked(l);
    var after := failMerge(a, branch);
    assert after == l.(requests := openRequests(l));
    var g :| g in a.requests && g.branch == branch && g.given;
    assert branch in l.cantMerge;
    assert !offered(l, branch);
    assert !(g in after.requests);
  }
}

// spec/hosting/index.md, "An Owner or an Admin removes a secret by name from the preview, from production or from both, as one secret change"
lemma removeSecret_ensures(a: App, name: string, place: Place, by_: Role)
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysDeploysAreInThePast(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysEachThreadKeepsItsPreview(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysPublicationHasApproval(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysFailedDeploysAreCounted(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysCantMergeIsUnmerged(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysApprovalIsSound(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysVersionsAreOrdered(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysShippedPassedChecks(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysShippedBeforeData(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysFixedFeesAcceptedFirst(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysDomainHasItsName(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> alwaysLogsAndObservabilityAreSound(removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepAPassClosesOnlyItsOwnRequest(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepOnlyARebaseClearsCantMerge(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepPreviewExpiresOnlyWhenStale(a, removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepDeployRevives(a, removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepPreviewsStay(a, removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepADeployLeavesOtherThreadsAlone(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepPushKeepsCheckedPreview(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepApprovalLastsADay(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepPublicationUsesOneApproval(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepAConflictMarksItsThread(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepDeployMergesItsThread(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepProductionNeedsApproval(a, removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepVersionsOnlyGrow(a, removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepRestoresAndDomainsAreRecorded(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepOnlyRecordedChangesAddAnEntry(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepNothingStartsWhileStoppedOrPaused(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepShippedIsKept(a, removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepRestorePointBeforeEveryChange(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepOnlyASwapTakesTheDatabaseBack(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepRollbackKeepsTheDatabase(a, removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepPostgresOnlyWhenAsked(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepSecretsStayInTheirEnvironment(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepOnlyAServingDomainCostsMoney(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepARemovedDomainStopsAndEndsItsFee(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepOnlyARemovedDomainEndsItsFee(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepDomainServesAfterItsRecord(a, "removeSecret", removeSecret(a, name, place, by_)))
  ensures (inv(a) ==> canRemoveSecret(a, name, place, by_) ==> stepLogsKeptSevenDays(a, removeSecret(a, name, place, by_)))
{
  RemoveSecretDropsItsName(a, name, place, by_);
}

// spec/hosting/index.md, "An Owner or an Admin removes a custom domain, which stops serving at once and ends its monthly fee"
lemma removeDomain_ensures(a: App, by_: Role)
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysDeploysAreInThePast(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysEachThreadKeepsItsPreview(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysPublicationHasApproval(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysFailedDeploysAreCounted(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysCantMergeIsUnmerged(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysApprovalIsSound(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysVersionsAreOrdered(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysShippedPassedChecks(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysShippedBeforeData(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysFixedFeesAcceptedFirst(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysDomainHasItsName(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> alwaysLogsAndObservabilityAreSound(removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepAPassClosesOnlyItsOwnRequest(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepOnlyARebaseClearsCantMerge(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepPreviewExpiresOnlyWhenStale(a, removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepDeployRevives(a, removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepPreviewsStay(a, removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepADeployLeavesOtherThreadsAlone(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepPushKeepsCheckedPreview(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepApprovalLastsADay(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepPublicationUsesOneApproval(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepAConflictMarksItsThread(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepDeployMergesItsThread(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepProductionNeedsApproval(a, removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepVersionsOnlyGrow(a, removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepRestoresAndDomainsAreRecorded(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepOnlyRecordedChangesAddAnEntry(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepNothingStartsWhileStoppedOrPaused(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepShippedIsKept(a, removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepRestorePointBeforeEveryChange(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepOnlyASwapTakesTheDatabaseBack(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepRollbackKeepsTheDatabase(a, removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepPostgresOnlyWhenAsked(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepSecretsStayInTheirEnvironment(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepOnlyAServingDomainCostsMoney(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepARemovedDomainStopsAndEndsItsFee(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepOnlyARemovedDomainEndsItsFee(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepDomainServesAfterItsRecord(a, "removeDomain", removeDomain(a, by_)))
  ensures (inv(a) ==> canRemoveDomain(a, by_) ==> stepLogsKeptSevenDays(a, removeDomain(a, by_)))
{
  RemoveDomainDropsOnlyItsFee(a, by_);
}

// spec/hosting/index.md, "Logs are kept for 7 days and purged once older, while observability exposes requests, errors and cost under SeeUsage"
lemma purgeExpiredLogs_ensures(a: App)
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysDeploysAreInThePast(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysEachThreadKeepsItsPreview(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysPublicationHasApproval(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysFailedDeploysAreCounted(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysCantMergeIsUnmerged(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysApprovalIsSound(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysVersionsAreOrdered(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysShippedPassedChecks(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysStoppedProductionIsPausedWithNothingToApprove(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysShippedBeforeData(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysFixedFeesAcceptedFirst(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysDomainHasItsName(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> alwaysLogsAndObservabilityAreSound(purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepAPassClosesOnlyItsOwnRequest(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepOnlyARebaseClearsCantMerge(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepPreviewExpiresOnlyWhenStale(a, purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepDeployRevives(a, purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepPreviewsStay(a, purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepADeployLeavesOtherThreadsAlone(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepPushKeepsCheckedPreview(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepApprovalLastsADay(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepPublicationUsesOneApproval(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepAFailedDeployChangesNothingButSpendsItsApproval(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepAConflictMarksItsThread(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepDeployMergesItsThread(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepProductionNeedsApproval(a, purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepOnlyAReleaseJoinsTheVersionsRun(a, purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepVersionsOnlyGrow(a, purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepDeploysRollbacksAndSecretsAreRecorded(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepRestoresAndDomainsAreRecorded(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepOnlyRecordedChangesAddAnEntry(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepNothingStartsWhileStoppedOrPaused(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepShippedIsKept(a, purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepRestorePointBeforeEveryChange(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepOnlyASwapTakesTheDatabaseBack(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepRollbackKeepsTheDatabase(a, purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepPostgresOnlyWhenAsked(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepSecretsStayInTheirEnvironment(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepOnlyAServingDomainCostsMoney(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepARemovedDomainStopsAndEndsItsFee(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepOnlyARemovedDomainEndsItsFee(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepDomainServesAfterItsRecord(a, "purgeExpiredLogs", purgeExpiredLogs(a)))
  ensures (inv(a) ==> canPurgeExpiredLogs(a) ==> stepLogsKeptSevenDays(a, purgeExpiredLogs(a)))
{
  if inv(a) && canPurgeExpiredLogs(a) {
    forall d | d in a.logs {
      ProofLib.FilterMember((x: int) => ((a.day - x) < logRetentionDays), a.logs, d);
    }
    ProofLib.FilterSubset((x: int) => ((a.day - x) < logRetentionDays), a.logs);
    var after := purgeExpiredLogs(a);
    forall d | d in after.logs
      ensures d in a.logs
    {
      ProofLib.FilterMember((x: int) => ((a.day - x) < logRetentionDays), a.logs, d);
    }
  }
}
