lemma ApproveAddsOnlyTheReviewer(r: Review, who: int, onVersion: int, by_: Actor)
  ensures forall x :: x in approve(r, who, onVersion, by_).state.approvedBy <==> (x in r.approvedBy || x == who)
{
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in r.approvedBy)), [who]) <==> (x in [who] && !((x in r.approvedBy))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in r.approvedBy)), [who], x);
  }
  assert approve(r, who, onVersion, by_).state.approvedBy == r.approvedBy + ProofLib.Filter((set_x: int) => !((set_x in r.approvedBy)), [who]);
}

lemma WantChangesAddsOnlyTheReviewer(r: Review, who: int, onVersion: int, by_: Actor)
  ensures forall x :: x in wantChanges(r, who, onVersion, by_).state.changesBy <==> (x in r.changesBy || x == who)
{
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in r.changesBy)), [who]) <==> (x in [who] && !((x in r.changesBy))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in r.changesBy)), [who], x);
  }
  assert wantChanges(r, who, onVersion, by_).state.changesBy == r.changesBy + ProofLib.Filter((set_x: int) => !((set_x in r.changesBy)), [who]);
}

lemma JoinAddsOnlyTheReviewer(r: Review, who: int, withName: bool, withEmail: bool, by_: Actor)
  ensures forall x :: x in joinReview(r, who, withName, withEmail, by_).reviewers <==> (x in r.reviewers || x == who)
  ensures forall x :: x in joinReview(r, who, withName, withEmail, by_).subscribers <==> (x in r.subscribers || (withEmail && x == who))
{
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in r.reviewers)), [who]) <==> (x in [who] && !((x in r.reviewers))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in r.reviewers)), [who], x);
  }
  assert joinReview(r, who, withName, withEmail, by_).reviewers == r.reviewers + ProofLib.Filter((set_x: int) => !((set_x in r.reviewers)), [who]);
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in r.subscribers)), [who]) <==> (x in [who] && !((x in r.subscribers))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in r.subscribers)), [who], x);
  }
  if withEmail {
    assert joinReview(r, who, withName, withEmail, by_).subscribers == r.subscribers + ProofLib.Filter((set_x: int) => !((set_x in r.subscribers)), [who]);
  }
}

lemma joinReview_ensures(r: Review, who: int, withName: bool, withEmail: bool, by_: Actor)
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> alwaysSubscribersAreReviewers(joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> alwaysCountsMakeSense(joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> alwaysRepliesAnswerComments(joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> alwaysOneVerdictEach(joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> alwaysSeenIsNotAhead(joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> stepVersionsAreKept(r, joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> stepNoExpiryNeverExpires(r, joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> stepViewsCountOutsideOpenings(r, joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> stepClosedLinkLetsNothingIn(r, joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> stepNewVersionHasNoVerdicts(r, joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> stepVerdictsStandUntilNewVersion(r, joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> stepResolvedByVersionOrNoChange(r, joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> stepCommentsAreKept(r, joinReview(r, who, withName, withEmail, by_)))
  ensures (inv(r) ==> canJoinReview(r, who, withName, by_) ==> stepNoticesAreExactly(r, joinReview(r, who, withName, withEmail, by_), []))
{
  if inv(r) && canJoinReview(r, who, withName, by_) {
    var after := joinReview(r, who, withName, withEmail, by_);
    JoinAddsOnlyTheReviewer(r, who, withName, withEmail, by_);
    forall w | w in after.reviewers ensures seenBy(after, w) <= after.version {
      if w != who {
        assert w in r.reviewers;
        assert seenBy(after, w) == seenBy(r, w);
      }
    }
  }
}

lemma AddEmailAddsOnlyTheReviewer(r: Review, who: int, by_: Actor)
  ensures forall x :: x in addEmail(r, who, by_).subscribers <==> (x in r.subscribers || x == who)
{
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in r.subscribers)), [who]) <==> (x in [who] && !((x in r.subscribers))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in r.subscribers)), [who], x);
  }
  assert addEmail(r, who, by_).subscribers == r.subscribers + ProofLib.Filter((set_x: int) => !((set_x in r.subscribers)), [who]);
}

lemma addEmail_ensures(r: Review, who: int, by_: Actor)
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> alwaysSubscribersAreReviewers(addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> alwaysCountsMakeSense(addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> alwaysRepliesAnswerComments(addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> alwaysOneVerdictEach(addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> alwaysSeenIsNotAhead(addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> stepVersionsAreKept(r, addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> stepNoExpiryNeverExpires(r, addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> stepViewsCountOutsideOpenings(r, addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> stepClosedLinkLetsNothingIn(r, addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> stepNewVersionHasNoVerdicts(r, addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> stepVerdictsStandUntilNewVersion(r, addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> stepResolvedByVersionOrNoChange(r, addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> stepCommentsAreKept(r, addEmail(r, who, by_)))
  ensures (inv(r) ==> canAddEmail(r, who, by_) ==> stepNoticesAreExactly(r, addEmail(r, who, by_), []))
{
  if inv(r) && canAddEmail(r, who, by_) {
    AddEmailAddsOnlyTheReviewer(r, who, by_);
  }
}

lemma approve_ensures(r: Review, who: int, onVersion: int, by_: Actor)
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> alwaysSubscribersAreReviewers(approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> alwaysCountsMakeSense(approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> alwaysRepliesAnswerComments(approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> alwaysOneVerdictEach(approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> alwaysSeenIsNotAhead(approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> stepVersionsAreKept(r, approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> stepNoExpiryNeverExpires(r, approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> stepViewsCountOutsideOpenings(r, approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> stepClosedLinkLetsNothingIn(r, approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> stepNewVersionHasNoVerdicts(r, approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> stepVerdictsStandUntilNewVersion(r, approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> stepResolvedByVersionOrNoChange(r, approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> stepCommentsAreKept(r, approve(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canApprove(r, who, onVersion, by_) ==> stepNoticesAreExactly(r, approve(r, who, onVersion, by_).state, approve(r, who, onVersion, by_).out))
{
  if inv(r) && canApprove(r, who, onVersion, by_) {
    var after := approve(r, who, onVersion, by_).state;
    ApproveAddsOnlyTheReviewer(r, who, onVersion, by_);
    assert !((who in r.changesBy));
    assert who in after.approvedBy && !(who in r.approvedBy);
    assert newVersionNotices(r, after) == [];
    assert feedbackNotices(r, after) == [TellBuilder(Feedback.Approved, after.version)];
  }
}

lemma wantChanges_ensures(r: Review, who: int, onVersion: int, by_: Actor)
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> alwaysSubscribersAreReviewers(wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> alwaysCountsMakeSense(wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> alwaysRepliesAnswerComments(wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> alwaysOneVerdictEach(wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> alwaysSeenIsNotAhead(wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> stepVersionsAreKept(r, wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> stepNoExpiryNeverExpires(r, wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> stepViewsCountOutsideOpenings(r, wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> stepClosedLinkLetsNothingIn(r, wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> stepNewVersionHasNoVerdicts(r, wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> stepVerdictsStandUntilNewVersion(r, wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> stepResolvedByVersionOrNoChange(r, wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> stepCommentsAreKept(r, wantChanges(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canWantChanges(r, who, onVersion, by_) ==> stepNoticesAreExactly(r, wantChanges(r, who, onVersion, by_).state, wantChanges(r, who, onVersion, by_).out))
{
  if inv(r) && canWantChanges(r, who, onVersion, by_) {
    var after := wantChanges(r, who, onVersion, by_).state;
    WantChangesAddsOnlyTheReviewer(r, who, onVersion, by_);
    assert !((who in r.approvedBy));
    assert who in after.changesBy && !(who in r.changesBy);
    assert after.approvedBy == r.approvedBy;
    assert newVersionNotices(r, after) == [];
    assert feedbackNotices(r, after) == [TellBuilder(Feedback.ChangesWanted, after.version)];
  }
}

lemma ChangeVerdictMovesOnlyTheReviewer(r: Review, who: int, onVersion: int, by_: Actor)
  ensures (who in r.approvedBy) ==> forall x :: (x in changeVerdict(r, who, onVersion, by_).state.approvedBy <==> (x in r.approvedBy && x != who)) && (x in changeVerdict(r, who, onVersion, by_).state.changesBy <==> (x in r.changesBy || x == who))
  ensures !(who in r.approvedBy) ==> forall x :: (x in changeVerdict(r, who, onVersion, by_).state.changesBy <==> (x in r.changesBy && x != who)) && (x in changeVerdict(r, who, onVersion, by_).state.approvedBy <==> (x in r.approvedBy || x == who))
{
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in [who])), r.approvedBy) <==> (x in r.approvedBy && !((x in [who]))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in [who])), r.approvedBy, x);
  }
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in [who])), r.changesBy) <==> (x in r.changesBy && !((x in [who]))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in [who])), r.changesBy, x);
  }
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in r.changesBy)), [who]) <==> (x in [who] && !((x in r.changesBy))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in r.changesBy)), [who], x);
  }
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in r.approvedBy)), [who]) <==> (x in [who] && !((x in r.approvedBy))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in r.approvedBy)), [who], x);
  }
  if who in r.approvedBy {
    assert changeVerdict(r, who, onVersion, by_).state.approvedBy == ProofLib.Filter((set_x: int) => !((set_x in [who])), r.approvedBy);
    assert changeVerdict(r, who, onVersion, by_).state.changesBy == r.changesBy + ProofLib.Filter((set_x: int) => !((set_x in r.changesBy)), [who]);
  } else {
    assert changeVerdict(r, who, onVersion, by_).state.approvedBy == r.approvedBy + ProofLib.Filter((set_x: int) => !((set_x in r.approvedBy)), [who]);
    assert changeVerdict(r, who, onVersion, by_).state.changesBy == ProofLib.Filter((set_x: int) => !((set_x in [who])), r.changesBy);
  }
}

lemma changeVerdict_ensures(r: Review, who: int, onVersion: int, by_: Actor)
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> alwaysSubscribersAreReviewers(changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> alwaysCountsMakeSense(changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> alwaysRepliesAnswerComments(changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> alwaysOneVerdictEach(changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> alwaysSeenIsNotAhead(changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> stepVersionsAreKept(r, changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> stepNoExpiryNeverExpires(r, changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> stepViewsCountOutsideOpenings(r, changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> stepClosedLinkLetsNothingIn(r, changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> stepNewVersionHasNoVerdicts(r, changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> stepVerdictsStandUntilNewVersion(r, changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> stepResolvedByVersionOrNoChange(r, changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> stepCommentsAreKept(r, changeVerdict(r, who, onVersion, by_).state))
  ensures (inv(r) ==> canChangeVerdict(r, who, onVersion, by_) ==> stepNoticesAreExactly(r, changeVerdict(r, who, onVersion, by_).state, changeVerdict(r, who, onVersion, by_).out))
{
  if inv(r) && canChangeVerdict(r, who, onVersion, by_) {
    var after := changeVerdict(r, who, onVersion, by_).state;
    ChangeVerdictMovesOnlyTheReviewer(r, who, onVersion, by_);
    assert who in r.reviewers;
    assert sameBut(r.approvedBy, after.approvedBy, who);
    assert sameBut(r.changesBy, after.changesBy, who);
    if who in r.approvedBy {
      assert !(who in r.changesBy);
      assert !(who in after.approvedBy) && who in after.changesBy;
      assert movedVerdict(r, after, who);
      assert !(exists x :: x in after.approvedBy && !(x in r.approvedBy));
      assert who in after.changesBy && !(who in r.changesBy);
      assert newVersionNotices(r, after) == [];
      assert feedbackNotices(r, after) == [TellBuilder(Feedback.ChangesWanted, after.version)];
    } else {
      assert who in r.changesBy;
      assert !(who in after.changesBy) && who in after.approvedBy;
      assert movedVerdict(r, after, who);
      assert who in after.approvedBy && !(who in r.approvedBy);
      assert newVersionNotices(r, after) == [];
      assert feedbackNotices(r, after) == [TellBuilder(Feedback.Approved, after.version)];
    }
    assert alwaysOneVerdictEach(after);
  }
}

lemma StopEmailRemovesOnlyTheReviewer(r: Review, who: int, by_: Actor)
  ensures forall x :: x in stopEmail(r, who, by_).subscribers <==> (x in r.subscribers && x != who)
{
  forall x ensures x in ProofLib.Filter((set_x: int) => !((set_x in [who])), r.subscribers) <==> (x in r.subscribers && !((x in [who]))) {
    ProofLib.FilterMember((set_x: int) => !((set_x in [who])), r.subscribers, x);
  }
  assert stopEmail(r, who, by_).subscribers == ProofLib.Filter((set_x: int) => !((set_x in [who])), r.subscribers);
}

lemma stopEmail_ensures(r: Review, who: int, by_: Actor)
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> alwaysSubscribersAreReviewers(stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> alwaysCountsMakeSense(stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> alwaysRepliesAnswerComments(stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> alwaysOneVerdictEach(stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> alwaysSeenIsNotAhead(stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> stepVersionsAreKept(r, stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> stepNoExpiryNeverExpires(r, stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> stepViewsCountOutsideOpenings(r, stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> stepClosedLinkLetsNothingIn(r, stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> stepNewVersionHasNoVerdicts(r, stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> stepVerdictsStandUntilNewVersion(r, stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> stepResolvedByVersionOrNoChange(r, stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> stepCommentsAreKept(r, stopEmail(r, who, by_)))
  ensures (inv(r) ==> canStopEmail(r, who, by_) ==> stepNoticesAreExactly(r, stopEmail(r, who, by_), []))
{
  if inv(r) && canStopEmail(r, who, by_) {
    var after := stopEmail(r, who, by_);
    StopEmailRemovesOnlyTheReviewer(r, who, by_);
    assert forall x :: x in after.subscribers ==> x in r.subscribers;
  }
}
