// spec/agents/index.md, "At a limit new work goes to the first entry in my order with room: another vendor or the key up to its cap, then the reset"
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
lemma RemoveLoginMovesOnlyTheWork(w: Work, by_: Actor, account: Account)
  ensures var r := removeLogin(w, by_, account);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
  ensures removeLogin(w, by_, account).loginA == w.loginA || removeLogin(w, by_, account).loginA.SignedOut?
  ensures removeLogin(w, by_, account).loginB == w.loginB || removeLogin(w, by_, account).loginB.SignedOut?
  ensures removeLogin(w, by_, account).loginSecond == w.loginSecond || removeLogin(w, by_, account).loginSecond.SignedOut?
  ensures loginOn(account, removeLogin(w, by_, account)).SignedOut?
  ensures removeLogin(w, by_, account).account != w.account ==> w.account == account
  ensures removeLogin(w, by_, account).reason == w.reason || removeLogin(w, by_, account).reason.LoginGone?
{
  if account.OnlyB? {
    RemoveLoginMovesOnlyTheWorkForB(w, by_, account);
  } else if account.SecondA? {
    RemoveLoginMovesOnlyTheWorkForSecond(w, by_, account);
  } else {
    RemoveLoginMovesOnlyTheWorkForFirst(w, by_, account);
  }
}

lemma RemoveLoginMovesOnlyTheWorkForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures var r := removeLogin(w, by_, account);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
  ensures removeLogin(w, by_, account).loginA == w.loginA || removeLogin(w, by_, account).loginA.SignedOut?
  ensures removeLogin(w, by_, account).loginB == w.loginB || removeLogin(w, by_, account).loginB.SignedOut?
  ensures removeLogin(w, by_, account).loginSecond == w.loginSecond || removeLogin(w, by_, account).loginSecond.SignedOut?
  ensures loginOn(account, removeLogin(w, by_, account)).SignedOut?
  ensures removeLogin(w, by_, account).account != w.account ==> w.account == account
  ensures removeLogin(w, by_, account).reason == w.reason || removeLogin(w, by_, account).reason.LoginGone?
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginMovesOnlyTheWorkForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures var r := removeLogin(w, by_, account);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
  ensures removeLogin(w, by_, account).loginA == w.loginA || removeLogin(w, by_, account).loginA.SignedOut?
  ensures removeLogin(w, by_, account).loginB == w.loginB || removeLogin(w, by_, account).loginB.SignedOut?
  ensures removeLogin(w, by_, account).loginSecond == w.loginSecond || removeLogin(w, by_, account).loginSecond.SignedOut?
  ensures loginOn(account, removeLogin(w, by_, account)).SignedOut?
  ensures removeLogin(w, by_, account).account != w.account ==> w.account == account
  ensures removeLogin(w, by_, account).reason == w.reason || removeLogin(w, by_, account).reason.LoginGone?
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginMovesOnlyTheWorkForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures var r := removeLogin(w, by_, account);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
  ensures removeLogin(w, by_, account).loginA == w.loginA || removeLogin(w, by_, account).loginA.SignedOut?
  ensures removeLogin(w, by_, account).loginB == w.loginB || removeLogin(w, by_, account).loginB.SignedOut?
  ensures removeLogin(w, by_, account).loginSecond == w.loginSecond || removeLogin(w, by_, account).loginSecond.SignedOut?
  ensures loginOn(account, removeLogin(w, by_, account)).SignedOut?
  ensures removeLogin(w, by_, account).account != w.account ==> w.account == account
  ensures removeLogin(w, by_, account).reason == w.reason || removeLogin(w, by_, account).reason.LoginGone?
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginSaysWhy(w: Work, by_: Actor, account: Account)
  ensures removeLogin(w, by_, account).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", removeLogin(w, by_, account))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", removeLogin(w, by_, account))
{
  if account.OnlyB? {
    RemoveLoginSaysWhyForB(w, by_, account);
  } else if account.SecondA? {
    RemoveLoginSaysWhyForSecond(w, by_, account);
  } else {
    RemoveLoginSaysWhyForFirst(w, by_, account);
  }
}

lemma RemoveLoginSaysWhyForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures removeLogin(w, by_, account).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", removeLogin(w, by_, account))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginSaysWhyForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures removeLogin(w, by_, account).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", removeLogin(w, by_, account))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginSaysWhyForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures removeLogin(w, by_, account).account.SecondA? ==> w.account.SecondA?
  ensures stepEachMoveSaysWhy(w, "removeLogin", removeLogin(w, by_, account))
  ensures stepSecondAccountOnlyAfterAYes(w, "removeLogin", removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginKeepsTheHarnessWhereTheLoginIs(w: Work, by_: Actor, account: Account)
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(removeLogin(w, by_, account))
{
  if account.OnlyB? {
    RemoveLoginKeepsTheHarnessWhereTheLoginIsForB(w, by_, account);
  } else if account.SecondA? {
    RemoveLoginKeepsTheHarnessWhereTheLoginIsForSecond(w, by_, account);
  } else {
    RemoveLoginKeepsTheHarnessWhereTheLoginIsForFirst(w, by_, account);
  }
}

lemma RemoveLoginKeepsTheHarnessWhereTheLoginIsForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginKeepsTheHarnessWhereTheLoginIsForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginKeepsTheHarnessWhereTheLoginIsForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures alwaysHarnessRunsWhereTheLoginIs(w) ==> alwaysHarnessRunsWhereTheLoginIs(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginKeepsWorkOnASignedInAccount(w: Work, by_: Actor, account: Account)
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(removeLogin(w, by_, account))
{
  if account.OnlyB? {
    RemoveLoginKeepsWorkOnASignedInAccountForB(w, by_, account);
  } else if account.SecondA? {
    RemoveLoginKeepsWorkOnASignedInAccountForSecond(w, by_, account);
  } else {
    RemoveLoginKeepsWorkOnASignedInAccountForFirst(w, by_, account);
  }
}

lemma RemoveLoginKeepsWorkOnASignedInAccountForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginKeepsWorkOnASignedInAccountForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginKeepsWorkOnASignedInAccountForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures alwaysWorkIsOnASignedInAccount(w) ==> alwaysWorkIsOnASignedInAccount(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginKeepsTheQuestionAtTheLimit(w: Work, by_: Actor, account: Account)
  ensures alwaysQuestionIsOpenOnlyAtTheLimit(w) ==> alwaysQuestionIsOpenOnlyAtTheLimit(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginWaitsOnlyWithoutRoom(w: Work, by_: Actor, account: Account)
  ensures removeLogin(w, by_, account).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(removeLogin(w, by_, account)) && !otherHasRoom(removeLogin(w, by_, account)) && !keyHasRoom(removeLogin(w, by_, account))
{
  if account.OnlyB? {
    RemoveLoginWaitsOnlyWithoutRoomForB(w, by_, account);
  } else if account.SecondA? {
    RemoveLoginWaitsOnlyWithoutRoomForSecond(w, by_, account);
  } else {
    RemoveLoginWaitsOnlyWithoutRoomForFirst(w, by_, account);
  }
}

lemma RemoveLoginWaitsOnlyWithoutRoomForB(w: Work, by_: Actor, account: Account)
  requires account.OnlyB?
  ensures removeLogin(w, by_, account).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(removeLogin(w, by_, account)) && !otherHasRoom(removeLogin(w, by_, account)) && !keyHasRoom(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginWaitsOnlyWithoutRoomForSecond(w: Work, by_: Actor, account: Account)
  requires account.SecondA?
  ensures removeLogin(w, by_, account).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(removeLogin(w, by_, account)) && !otherHasRoom(removeLogin(w, by_, account)) && !keyHasRoom(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginWaitsOnlyWithoutRoomForFirst(w: Work, by_: Actor, account: Account)
  requires account.FirstA?
  ensures removeLogin(w, by_, account).way.Waiting? && (w.way.Waiting? ==> atLimit(w) && !otherHasRoom(w) && !keyHasRoom(w)) ==>
    atLimit(removeLogin(w, by_, account)) && !otherHasRoom(removeLogin(w, by_, account)) && !keyHasRoom(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginResumesOnlyWithRoom(w: Work, by_: Actor, account: Account)
  ensures onSubscription(removeLogin(w, by_, account)) && !(onSubscription(w) && atLimit(w)) ==> !atLimit(removeLogin(w, by_, account))
{
  var gone := if account.OnlyB? then w.(loginB := Login.SignedOut)
    else if account.SecondA? then w.(loginSecond := Login.SignedOut, consent := Consent.NotAsked)
    else w.(loginA := Login.SignedOut, consent := Consent.NotAsked);
  var elsewhere := other(w.account);
  var there := gone.(account := elsewhere, way := wayOn(elsewhere, gone), reason := Reason.LoginGone);
  if w.account != account {
    assert removeLogin(w, by_, account) == gone;
  } else if !signedIn(elsewhere, gone) || (w.order.KeyFirst? && keyHasRoom(gone)) {
    assert removeLogin(w, by_, account) == gone.(way := Way.ByKey, reason := Reason.LoginGone);
  } else if usedOf(elsewhere, gone) < windowFull {
    assert removeLogin(w, by_, account) == there;
  } else {
    RerouteMovesOnlyTheWork(there, by_);
    assert removeLogin(w, by_, account) == reroute(there, by_).(reason := Reason.LoginGone);
  }
}

lemma RemoveLoginFacts(w: Work, by_: Actor, account: Account)
  ensures var r := removeLogin(w, by_, account);
    r == w.(loginA := r.loginA, loginB := r.loginB, loginSecond := r.loginSecond, consent := r.consent,
      account := r.account, way := r.way, reason := r.reason)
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
  RemoveLoginMovesOnlyTheWork(w, by_, account);
  RemoveLoginSaysWhy(w, by_, account);
  RemoveLoginKeepsTheHarnessWhereTheLoginIs(w, by_, account);
  RemoveLoginKeepsWorkOnASignedInAccount(w, by_, account);
  RemoveLoginKeepsTheQuestionAtTheLimit(w, by_, account);
  RemoveLoginWaitsOnlyWithoutRoom(w, by_, account);
  RemoveLoginResumesOnlyWithRoom(w, by_, account);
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
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepRunningTurnIsNotMoved(w, removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepSecondAccountOnlyAfterAYes(w, "removeLogin", removeLogin(w, by_, account)))
  ensures (inv(w) ==> canRemoveLogin(w, by_, account) ==> stepWaitingEndsOnlyWithRoom(w, removeLogin(w, by_, account)))
{
  RemoveLoginFacts(w, by_, account);
}

lemma clearBoxLogin_ensures(w: Work, by_: Actor, account: Account)
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysWorkIsOnASignedInAccount(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysHarnessRunsWhereTheLoginIs(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysCloudBoxOnlyWhereOffered(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysABoxOnlyWhileIBuild(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysPayAsYouGoOnlyWhereOffered(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysKeySpendIsWithinItsCap(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysNoKeyOrCloudBoxLoginOnceIStopBuilding(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysEachWindowIsWithinItsBounds(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysWaitingWorkIsIdle(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> alwaysQuestionIsOpenOnlyAtTheLimit(clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> stepALoginIsNeverMoved(w, "clearBoxLogin", clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> stepABoxIsMadeOnlyWhenISignInInIt(w, "clearBoxLogin", clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> stepOnlyTheHarnessMovesTheReset(w, "clearBoxLogin", clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> stepOnlyMyTurnsAddUsage(w, "clearBoxLogin", clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> stepWaitsOnlyWhenNothingHasRoom(w, clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> stepEachMoveSaysWhy(w, "clearBoxLogin", clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> stepRunningTurnIsNotMoved(w, clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> stepSecondAccountOnlyAfterAYes(w, "clearBoxLogin", clearBoxLogin(w, by_, account)))
  ensures (inv(w) ==> canClearBoxLogin(w, by_, account) ==> stepWaitingEndsOnlyWithRoom(w, clearBoxLogin(w, by_, account)))
{
  RemoveLoginFacts(w, by_, account);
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
  ensures (inv(w) ==> canOfferBox(w, by_, vendor, offered) ==> stepRunningTurnIsNotMoved(w, offerBox(w, by_, vendor, offered)))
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
    assert after.keySpend == w.keySpend && after.keyCap == w.keyCap && after.builds == w.builds;
    assert !hasBox(w) ==> !hasBox(after);
    assert !offered ==> !inBox(first, after) && (vendor.VendorA? ==> !inBox(Account.SecondA, after));
  }
}

// spec/agents/index.md, "Only an enabled vendor can use a provider-managed key"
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
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepRunningTurnIsNotMoved(w, offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepSecondAccountOnlyAfterAYes(w, "offerMetered", offerMetered(w, by_, vendor, offered)))
  ensures (inv(w) ==> canOfferMetered(w, by_, vendor, offered) ==> stepWaitingEndsOnlyWithRoom(w, offerMetered(w, by_, vendor, offered)))
{
  if inv(w) && canOfferMetered(w, by_, vendor, offered) {
    var switched := if vendor.VendorB? then w.(meteredB := offered) else w.(meteredA := offered);
    var after := offerMetered(w, by_, vendor, offered);
    if offered || !onPayAsYouGo(vendor, w) {
      assert after == switched;
    } else if offRoute(switched) {
      RerouteMovesOnlyTheWork(switched, by_);
      assert after == reroute(switched, by_).(reason := Reason.PayAsYouGoGone);
    } else if offSubscription(switched) && !atLimit(switched) {
      assert after == resume(switched, by_).(reason := Reason.PayAsYouGoGone);
    } else {
      assert after == switched;
    }
    assert after.loginA == w.loginA && after.loginB == w.loginB && after.loginSecond == w.loginSecond && after.builds == w.builds;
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
  ensures (inv(w) ==> canForgetComputer(w, by_) ==> stepRunningTurnIsNotMoved(w, forgetComputer(w, by_)))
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
    assert after == w.(loginA := after.loginA, loginB := after.loginB, loginSecond := after.loginSecond,
      consent := after.consent, account := after.account, way := after.way, reason := after.reason);
    assert !w.turn && !after.turn;
    assert after.loginA == w.loginA || after.loginA.SignedOut?;
    assert after.loginB == w.loginB || after.loginB.SignedOut?;
    assert after.loginSecond == w.loginSecond || after.loginSecond.SignedOut?;
    assert (after.account != w.account || after.way != w.way) ==> after.reason.LoginGone?;
    assert after.account.SecondA? ==> w.account.SecondA?;
    assert w.account.SecondA? && !w.loginSecond.SignedOut? && !onComputer(Account.SecondA, w) ==> after.account.SecondA?;
  }
}
