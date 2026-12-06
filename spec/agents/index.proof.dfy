// spec/agents/index.md, "At a limit new work goes to the first entry in my order with room: another vendor or the key up to its monthly limit, then the reset"
lemma RerouteMovesOnlyTheWork(x: Work, by_: Actor)
  ensures reroute(x, by_) == x.(account := reroute(x, by_).account, way := reroute(x, by_).way, reason := Reason.AtLimit)
  ensures reroute(x, by_).way.Waiting? ==> reroute(x, by_).account == x.account && !otherHasRoom(x) && !keyHasRoom(x)
  ensures onSubscription(reroute(x, by_)) ==> reroute(x, by_).account == other(x.account) && otherHasRoom(x)
  ensures reroute(x, by_).account == x.account || reroute(x, by_).account == other(x.account)
  ensures alwaysHarnessRunsWhereTheLoginIs(reroute(x, by_))
  ensures signedIn(x.account, x) ==> alwaysWorkIsOnASignedInAccount(reroute(x, by_))
{
}

// spec/agents/index.md, "The login goes when I sign out or when its box is deleted, and new work moves to my other vendor or the key"
lemma MovedOffMovesOnlyTheWork(w: Work, by_: Actor, account: Account)
  ensures var r := movedOff(account, w, by_);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
  ensures movedOff(account, w, by_).loginA == w.loginA || movedOff(account, w, by_).loginA.SignedOut?
  ensures movedOff(account, w, by_).loginB == w.loginB || movedOff(account, w, by_).loginB.SignedOut?
  ensures movedOff(account, w, by_).loginSecond == w.loginSecond || movedOff(account, w, by_).loginSecond.SignedOut?
  ensures loginOn(account, movedOff(account, w, by_)).SignedOut?
  ensures movedOff(account, w, by_).account != w.account ==> w.account == account
  ensures movedOff(account, w, by_).reason == w.reason || movedOff(account, w, by_).reason.LoginGone?
{
  if account.OnlyB? {
    MovedOffMovesOnlyTheWorkForB(w, by_, account);
  } else if account.SecondA? {
    MovedOffMovesOnlyTheWorkForSecond(w, by_, account);
  } else {
    MovedOffMovesOnlyTheWorkForFirst(w, by_, account);
  }
}

lemma MovedOffMovesOnlyTheWorkForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures var r := movedOff(account, w, by_);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
  ensures movedOff(account, w, by_).loginA == w.loginA || movedOff(account, w, by_).loginA.SignedOut?
  ensures movedOff(account, w, by_).loginB == w.loginB || movedOff(account, w, by_).loginB.SignedOut?
  ensures movedOff(account, w, by_).loginSecond == w.loginSecond || movedOff(account, w, by_).loginSecond.SignedOut?
  ensures loginOn(account, movedOff(account, w, by_)).SignedOut?
  ensures movedOff(account, w, by_).account != w.account ==> w.account == account
  ensures movedOff(account, w, by_).reason == w.reason || movedOff(account, w, by_).reason.LoginGone?
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffMovesOnlyTheWorkForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures var r := movedOff(account, w, by_);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
  ensures movedOff(account, w, by_).loginA == w.loginA || movedOff(account, w, by_).loginA.SignedOut?
  ensures movedOff(account, w, by_).loginB == w.loginB || movedOff(account, w, by_).loginB.SignedOut?
  ensures movedOff(account, w, by_).loginSecond == w.loginSecond || movedOff(account, w, by_).loginSecond.SignedOut?
  ensures loginOn(account, movedOff(account, w, by_)).SignedOut?
  ensures movedOff(account, w, by_).account != w.account ==> w.account == account
  ensures movedOff(account, w, by_).reason == w.reason || movedOff(account, w, by_).reason.LoginGone?
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffMovesOnlyTheWorkForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures var r := movedOff(account, w, by_);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
  ensures movedOff(account, w, by_).loginA == w.loginA || movedOff(account, w, by_).loginA.SignedOut?
  ensures movedOff(account, w, by_).loginB == w.loginB || movedOff(account, w, by_).loginB.SignedOut?
  ensures movedOff(account, w, by_).loginSecond == w.loginSecond || movedOff(account, w, by_).loginSecond.SignedOut?
  ensures loginOn(account, movedOff(account, w, by_)).SignedOut?
  ensures movedOff(account, w, by_).account != w.account ==> w.account == account
  ensures movedOff(account, w, by_).reason == w.reason || movedOff(account, w, by_).reason.LoginGone?
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffSaysWhy(w: Work, by_: Actor, account: Account)
  ensures movedOff(account, w, by_).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", movedOff(account, w, by_))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", movedOff(account, w, by_))
{
  if account.OnlyB? {
    MovedOffSaysWhyForB(w, by_, account);
  } else if account.SecondA? {
    MovedOffSaysWhyForSecond(w, by_, account);
  } else {
    MovedOffSaysWhyForFirst(w, by_, account);
  }
}

lemma MovedOffSaysWhyForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures movedOff(account, w, by_).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", movedOff(account, w, by_))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffSaysWhyForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures movedOff(account, w, by_).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", movedOff(account, w, by_))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffSaysWhyForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures movedOff(account, w, by_).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", movedOff(account, w, by_))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffKeepsTheHarnessWhereTheLoginIs(w: Work, by_: Actor, account: Account)
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(movedOff(account, w, by_))
{
  if account.OnlyB? {
    MovedOffKeepsTheHarnessWhereTheLoginIsForB(w, by_, account);
  } else if account.SecondA? {
    MovedOffKeepsTheHarnessWhereTheLoginIsForSecond(w, by_, account);
  } else {
    MovedOffKeepsTheHarnessWhereTheLoginIsForFirst(w, by_, account);
  }
}

lemma MovedOffKeepsTheHarnessWhereTheLoginIsForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffKeepsTheHarnessWhereTheLoginIsForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffKeepsTheHarnessWhereTheLoginIsForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffKeepsWorkOnASignedInAccount(w: Work, by_: Actor, account: Account)
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(movedOff(account, w, by_))
{
  if account.OnlyB? {
    MovedOffKeepsWorkOnASignedInAccountForB(w, by_, account);
  } else if account.SecondA? {
    MovedOffKeepsWorkOnASignedInAccountForSecond(w, by_, account);
  } else {
    MovedOffKeepsWorkOnASignedInAccountForFirst(w, by_, account);
  }
}

lemma MovedOffKeepsWorkOnASignedInAccountForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffKeepsWorkOnASignedInAccountForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffKeepsWorkOnASignedInAccountForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffKeepsTheQuestionAtTheLimit(w: Work, by_: Actor, account: Account)
  ensures alwaysQuestionIsOpenOnlyAtTheLimit(w) ==> alwaysQuestionIsOpenOnlyAtTheLimit(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffWaitsOnlyWithoutRoom(w: Work, by_: Actor, account: Account)
  ensures movedOff(account, w, by_).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(movedOff(account, w, by_)) && !otherHasRoom(movedOff(account, w, by_)) && !keyHasRoom(movedOff(account, w, by_))
{
  if account.OnlyB? {
    MovedOffWaitsOnlyWithoutRoomForB(w, by_, account);
  } else if account.SecondA? {
    MovedOffWaitsOnlyWithoutRoomForSecond(w, by_, account);
  } else {
    MovedOffWaitsOnlyWithoutRoomForFirst(w, by_, account);
  }
}

lemma MovedOffWaitsOnlyWithoutRoomForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures movedOff(account, w, by_).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(movedOff(account, w, by_)) && !otherHasRoom(movedOff(account, w, by_)) && !keyHasRoom(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffWaitsOnlyWithoutRoomForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures movedOff(account, w, by_).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(movedOff(account, w, by_)) && !otherHasRoom(movedOff(account, w, by_)) && !keyHasRoom(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffWaitsOnlyWithoutRoomForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures movedOff(account, w, by_).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(movedOff(account, w, by_)) && !otherHasRoom(movedOff(account, w, by_)) && !keyHasRoom(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffResumesOnlyWithRoom(w: Work, by_: Actor, account: Account)
  ensures onSubscription(movedOff(account, w, by_)) && !(onSubscription(w) && atLimit(w)) ==> !atLimit(movedOff(account, w, by_))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert movedOff(account, w, by_) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert movedOff(account, w, by_) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert movedOff(account, w, by_) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert movedOff(account, w, by_) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma MovedOffFacts(w: Work, by_: Actor, account: Account)
  ensures var r := movedOff(account, w, by_);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
  ensures movedOff(account, w, by_).loginA == w.loginA || movedOff(account, w, by_).loginA.SignedOut?
  ensures movedOff(account, w, by_).loginB == w.loginB || movedOff(account, w, by_).loginB.SignedOut?
  ensures movedOff(account, w, by_).loginSecond == w.loginSecond || movedOff(account, w, by_).loginSecond.SignedOut?
  ensures loginOn(account, movedOff(account, w, by_)).SignedOut?
  ensures movedOff(account, w, by_).account != w.account ==> w.account == account
  ensures movedOff(account, w, by_).reason == w.reason || movedOff(account, w, by_).reason.LoginGone?
  ensures movedOff(account, w, by_).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", movedOff(account, w, by_))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", movedOff(account, w, by_))
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(movedOff(account, w, by_))
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(movedOff(account, w, by_))
  ensures alwaysQuestionIsOpenOnlyAtTheLimit(w) ==> alwaysQuestionIsOpenOnlyAtTheLimit(movedOff(account, w, by_))
  ensures movedOff(account, w, by_).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(movedOff(account, w, by_)) && !otherHasRoom(movedOff(account, w, by_)) && !keyHasRoom(movedOff(account, w, by_))
  ensures onSubscription(movedOff(account, w, by_)) && !(onSubscription(w) && atLimit(w)) ==> !atLimit(movedOff(account, w, by_))
{
  MovedOffMovesOnlyTheWork(w, by_, account);
  MovedOffSaysWhy(w, by_, account);
  MovedOffKeepsTheHarnessWhereTheLoginIs(w, by_, account);
  MovedOffKeepsWorkOnASignedInAccount(w, by_, account);
  MovedOffKeepsTheQuestionAtTheLimit(w, by_, account);
  MovedOffWaitsOnlyWithoutRoom(w, by_, account);
  MovedOffResumesOnlyWithRoom(w, by_, account);
}

lemma RemoveLoginFacts(w: Work, by_: Actor, account: Account)
  ensures var r := removeLogin(w, by_, account);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason, turn := r.turn)
  ensures removeLogin(w, by_, account).turn ==>
    (w.turn && removeLogin(w, by_, account).account == w.account && removeLogin(w, by_, account).way == w.way)
  ensures removeLogin(w, by_, account).loginA == w.loginA || removeLogin(w, by_, account).loginA.SignedOut?
  ensures removeLogin(w, by_, account).loginB == w.loginB || removeLogin(w, by_, account).loginB.SignedOut?
  ensures removeLogin(w, by_, account).loginSecond == w.loginSecond || removeLogin(w, by_, account).loginSecond.SignedOut?
  ensures loginOn(account, removeLogin(w, by_, account)).SignedOut?
  ensures removeLogin(w, by_, account).account != w.account ==> w.account == account
  ensures removeLogin(w, by_, account).reason == w.reason || removeLogin(w, by_, account).reason.LoginGone?
  ensures removeLogin(w, by_, account).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", removeLogin(w, by_, account))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", removeLogin(w, by_, account))
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(removeLogin(w, by_, account))
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(removeLogin(w, by_, account))
  ensures alwaysQuestionIsOpenOnlyAtTheLimit(w) ==> alwaysQuestionIsOpenOnlyAtTheLimit(removeLogin(w, by_, account))
  ensures removeLogin(w, by_, account).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(removeLogin(w, by_, account)) && !otherHasRoom(removeLogin(w, by_, account)) && !keyHasRoom(removeLogin(w, by_, account))
  ensures onSubscription(removeLogin(w, by_, account)) && !(onSubscription(w) && atLimit(w)) ==> !atLimit(removeLogin(w, by_, account))
{
  MovedOffFacts(w, by_, account);
  var m := movedOff(account, w, by_);
  assert removeLogin(w, by_, account) == m.(turn := w.turn && m.account == w.account && m.way == w.way);
}

lemma removeLogin_ensures(w: Work, by_: Actor, account: Account)
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysWorkIsOnASignedInAccount(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysHarnessRunsWhereTheLoginIs(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysCloudBoxOnlyWhereOffered(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysABoxOnlyWhileIBuild(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysPayAsYouGoOnlyWhereOffered(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysKeySpendIsWithinItsCap(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysNoKeyOrCloudBoxLoginOnceIStopBuilding(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysEachWindowIsWithinItsBounds(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysWaitingWorkIsIdle(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> alwaysQuestionIsOpenOnlyAtTheLimit(removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepALoginIsNeverMoved(w, "removeLogin", removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepABoxIsMadeOnlyWhenISignInInIt(w, "removeLogin", removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepOnlyTheHarnessMovesTheReset(w, "removeLogin", removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepOnlyMyTurnsAddUsage(w, "removeLogin", removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepWaitsOnlyWhenNothingHasRoom(w, removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepEachMoveSaysWhy(w, "removeLogin", removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepRunningTurnIsNotMoved(w, "removeLogin", removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepSecondAccountOnlyAfterAYes(w, "removeLogin", removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepWaitingEndsOnlyWithRoom(w, removeLogin(w, by_, account)))
{
  if inv(w) && canRemoveLogin(w, by_, account) {
    RemoveLoginFacts(w, by_, account);
    var after := removeLogin(w, by_, account);
    assert after.turn ==> w.turn && after.way == w.way;
    assert hasBox(after) ==> hasBox(w);
  }
}

// spec/agents/index.md, "A cloud box holds a vendor's login only while VibeCloud offers it under that vendor's terms"
lemma offerBox_ensures(w: Work, by_: Actor, vendor: Vendor, offered: bool)
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysWorkIsOnASignedInAccount(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysHarnessRunsWhereTheLoginIs(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysCloudBoxOnlyWhereOffered(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysABoxOnlyWhileIBuild(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysPayAsYouGoOnlyWhereOffered(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysKeySpendIsWithinItsCap(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysNoKeyOrCloudBoxLoginOnceIStopBuilding(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysEachWindowIsWithinItsBounds(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysWaitingWorkIsIdle(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> alwaysQuestionIsOpenOnlyAtTheLimit(offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepALoginIsNeverMoved(w, "offerBox", offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepABoxIsMadeOnlyWhenISignInInIt(w, "offerBox", offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepOnlyTheHarnessMovesTheReset(w, "offerBox", offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepOnlyMyTurnsAddUsage(w, "offerBox", offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepWaitsOnlyWhenNothingHasRoom(w, offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepEachMoveSaysWhy(w, "offerBox", offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepRunningTurnIsNotMoved(w, "offerBox", offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepSecondAccountOnlyAfterAYes(w, "offerBox", offerBox(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepWaitingEndsOnlyWithRoom(w, offerBox(w, by_, vendor, offered)))
{
  if inv(w) && canOfferBox(w, by_, vendor, offered) {
    var first := if vendor.VendorB? then Account.OnlyB else Account.FirstA;
    var withoutFirst := if offered || !inBox(first, w) then w else removeLogin(w, by_, first);
    if !(offered || !inBox(first, w)) {
      RemoveLoginFacts(w, by_, first);
    }
    var kept := if offered || vendor.VendorB? || !inBox(Account.SecondA, withoutFirst) then withoutFirst
      else removeLogin(withoutFirst, by_, Account.SecondA);
    if !(offered || vendor.VendorB? || !inBox(Account.SecondA, withoutFirst)) {
      RemoveLoginFacts(withoutFirst, by_, Account.SecondA);
    }
    var after := offerBox(w, by_, vendor, offered);
    assert after == if vendor.VendorB? then kept.(boxB := offered) else kept.(boxA := offered);
    assert after.resetFirst == w.resetFirst && after.resetSecond == w.resetSecond && after.resetOther == w.resetOther;
    assert !offered ==> !inBox(first, after) && (vendor.VendorA? ==> !inBox(Account.SecondA, after));
  }
}

// spec/agents/index.md, "Pay as you go is offered for a vendor only while VibeCloud's switch for it is on"
lemma offerMetered_ensures(w: Work, by_: Actor, vendor: Vendor, offered: bool)
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysWorkIsOnASignedInAccount(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysHarnessRunsWhereTheLoginIs(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysCloudBoxOnlyWhereOffered(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysABoxOnlyWhileIBuild(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysPayAsYouGoOnlyWhereOffered(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysKeySpendIsWithinItsCap(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysNoKeyOrCloudBoxLoginOnceIStopBuilding(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysEachWindowIsWithinItsBounds(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysWaitingWorkIsIdle(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> alwaysQuestionIsOpenOnlyAtTheLimit(offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepALoginIsNeverMoved(w, "offerMetered", offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepABoxIsMadeOnlyWhenISignInInIt(w, "offerMetered", offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepOnlyTheHarnessMovesTheReset(w, "offerMetered", offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepOnlyMyTurnsAddUsage(w, "offerMetered", offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepWaitsOnlyWhenNothingHasRoom(w, offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepEachMoveSaysWhy(w, "offerMetered", offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepRunningTurnIsNotMoved(w, "offerMetered", offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepSecondAccountOnlyAfterAYes(w, "offerMetered", offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepWaitingEndsOnlyWithRoom(w, offerMetered(w, by_, vendor, offered)))
{
  if inv(w) && canOfferMetered(w, by_, vendor, offered) {
    var switched := if vendor.VendorB? then w.(meteredB := offered) else w.(meteredA := offered);
    if offered || !onPayAsYouGo(vendor, w) {
      assert offerMetered(w, by_, vendor, offered) == switched;
    } else if offRoute(switched) {
      RerouteMovesOnlyTheWork(switched, by_);
      assert offerMetered(w, by_, vendor, offered) == reroute(switched, by_).(reason := Reason.PayAsYouGoGone);
    } else if offSubscription(switched) && !atLimit(switched) {
      assert offerMetered(w, by_, vendor, offered) == resume(switched, by_).(reason := Reason.PayAsYouGoGone);
    } else {
      assert offerMetered(w, by_, vendor, offered) == switched;
    }
  }
}

// spec/agents/index.md, "When I forget my computer, its logins end here as when I sign out, never under a running turn"
lemma forgetComputer_ensures(w: Work, by_: Actor)
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysWorkIsOnASignedInAccount(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysHarnessRunsWhereTheLoginIs(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysCloudBoxOnlyWhereOffered(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysABoxOnlyWhileIBuild(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysPayAsYouGoOnlyWhereOffered(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysKeySpendIsWithinItsCap(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysNoKeyOrCloudBoxLoginOnceIStopBuilding(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysEachWindowIsWithinItsBounds(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysWaitingWorkIsIdle(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> alwaysQuestionIsOpenOnlyAtTheLimit(forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepALoginIsNeverMoved(w, "forgetComputer", forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepABoxIsMadeOnlyWhenISignInInIt(w, "forgetComputer", forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepOnlyTheHarnessMovesTheReset(w, "forgetComputer", forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepOnlyMyTurnsAddUsage(w, "forgetComputer", forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepWaitsOnlyWhenNothingHasRoom(w, forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepEachMoveSaysWhy(w, "forgetComputer", forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepRunningTurnIsNotMoved(w, "forgetComputer", forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepSecondAccountOnlyAfterAYes(w, "forgetComputer", forgetComputer(w, by_)))
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepWaitingEndsOnlyWithRoom(w, forgetComputer(w, by_)))
{
  if inv(w) && canForgetComputer(w, by_) {
    var second := if onComputer(Account.SecondA, w) then removeLogin(w, by_, Account.SecondA) else w;
    if onComputer(Account.SecondA, w) {
      RemoveLoginFacts(w, by_, Account.SecondA);
    }
    var first := if onComputer(Account.FirstA, second) then removeLogin(second, by_, Account.FirstA) else second;
    if onComputer(Account.FirstA, second) {
      RemoveLoginFacts(second, by_, Account.FirstA);
    }
    var after := if onComputer(Account.OnlyB, first) then removeLogin(first, by_, Account.OnlyB) else first;
    if onComputer(Account.OnlyB, first) {
      RemoveLoginFacts(first, by_, Account.OnlyB);
    }
    assert forgetComputer(w, by_) == after;
    assert !w.turn && !after.turn;
    assert after == w.(loginA := after.loginA, loginB := after.loginB, loginSecond := after.loginSecond,
      consent := after.consent, account := after.account, way := after.way, reason := after.reason);
    assert after.loginA == w.loginA || after.loginA.SignedOut?;
    assert after.loginB == w.loginB || after.loginB.SignedOut?;
    assert after.loginSecond == w.loginSecond || after.loginSecond.SignedOut?;
    assert (after.account != w.account || after.way != w.way) ==> after.reason.LoginGone?;
    assert after.account.SecondA? ==> w.account.SecondA?;
    assert w.account.SecondA? && !w.loginSecond.SignedOut? && !onComputer(Account.SecondA, w) ==> after.account.SecondA?;
  }
}
