# Agents and subscriptions

What one person's new work in one project runs on: their own subscription, in
the vendor's harness on their computer or in their own cloud box, or a key; and
where it goes when a limit hits. The logins, windows, keys and the order when a
limit hits are the person's. Logins on their computer, windows and the order
are the same in each of their projects; a cloud-box login and a key are added in
one organization and serve only their work there, so they sit in their order
only in that organization's projects. A cloud box's container time is billed
to that organization. Slop covers model calls under the subscription.
Only the choice among the person's accounts of one
vendor, which of them new work uses, is kept for each project, and it is still
the person's own. Two vendors stand for all of them, and the person may hold a
second account with the first; one key stands for their keys. Usage is a
percent of a window; key spend is in cents. A cloud box is one person's in one
organization and billed there, and its logins are that person's agent logins
there; it lasts from their first sign-in in it until its last login ends
([below](#my-cloud-box-is-made-when-i-first-sign-in-in-it-and-goes-with-its-last-login)).
When they stop building in an
organization (moved to Billing, removed, leaving, or deleting their account),
VibeCloud deletes their agent logins and their keys there, after the running
turn ends. A login on their computer stays theirs: VibeCloud never removes it,
and only forgets the computer's pairing, when the person forgets the computer
or deletes their account ([Handoff](../handoff/index.md#story-connect-the-agent-i-already-use),
[Identity](../identity/index.md#story-delete-my-account)). In the record, Me is
that person, a member who may build (an Owner, an Admin or a Developer; a
Billing member holds no account here, Identity) until they stop building in
the organization; Teammate is any other member. Their agents act for Me only by
running turns: an agent signs no login in or out, forgets no computer, adds or
removes no key, and sets no limit, order or account choice, which the person
does signed in
([Handoff](../handoff/index.md#story-connect-the-agent-i-already-use)). Why: [PRD, Agents and subscriptions](../product/prd.md#agents-and-subscriptions).

## Story: Bring my own subscriptions

> As a builder, I want my agents to think on the subscriptions I already pay
> for, signed in by me through the vendor's own flow, so that I pay nothing
> twice and my logins stay mine.

Outside a free prompt reservation, hosted generation uses the workspace's credits at the
[chat model rate](../chat/index.md#story-talk-to-one-chat-per-project).
Adding a personal account offers my computer, my cloud box or my own
API key where supported. Vendor subscriptions and personal keys stay
separate from Slop's Surplus account.
The setup link names only the provider. It guides me through connecting
my agent. I enter my own key and set its spending limits at the provider.
Slop never asks for the secret in this setup. The connector prepares
settings in this project only. It stops before changing any file if a
configuration path would lead through a link. I can see my own usage
when the provider reports it. A usage reading must come from that vendor's
harness. An unsupported, unavailable or malformed report is unknown.
Show the time left only when the provider supplies a reset, never the
length of the window in its place. The organization's usage needs SeeUsage.

Preparing an isolated account volume is a setup step. The box must say
whether it can run a prompt. If there is no connected vendor runner,
a prompt request returns an unavailable result before creating a session
or writing a volume. My prompt stays with me. Setup cannot replace the
account's home or configuration directories with caller settings.

On my computer, I can check my current Claude Code or Codex sign-in
before opening a project. Check from the same folder where the agent
will run, including a separate checkout. Only a verified Claude or
ChatGPT account can open through this subscription option. A key, another sign-in type or an
unavailable check leaves the work with me. The vendor handles sign-in and
usage limits. Slop neither collects the credential nor retries with a paid
key. I can launch my agent in a separate checkout of a paired thread,
review the edits and explicitly confirm them before they go to Studio
([Handoff](../handoff/index.md#only-the-paired-computer-can-offer-edits-for-its-owner-to-review)).

The model's `payAsYouGo` identifies a key metered by the provider.
I pay that provider directly. A key that goes, which I remove or
VibeCloud deletes when I stop building there, takes only new work off it: a
thread already open on it goes on as
[Handoff](../handoff/index.md#story-connect-the-agent-i-already-use) says.
Pairing a computer is the your-computer
path: the computer shows a device code, good for 15 minutes, and I confirm it
on the same VibeCloud page that confirms an agent's sign-in.

### New work runs on my computer, in my cloud box or by a key, or it waits

```quint
type Actor = Me | Teammate | VibeCloud
type Way = OnMyMachine | InMyCloudBox | ByKey | Waiting
type Login = SignedOut | OnDevice | InBoxVolume
type Vendor = VendorA | VendorB
type Account = FirstA | SecondA | OnlyB
type Consent = NotAsked | Asked | Agreed | Declined
type Order = VendorFirst | KeyFirst
type Reason = Started | Chosen | SignedIn | LoginGone | PayAsYouGoGone | AtLimit | SecondAccount | Resumed
type Work = { way: Way, account: Account, reason: Reason, loginA: Login, loginB: Login, loginSecond: Login,
  consent: Consent, order: Order, boxA: bool, boxB: bool, meteredA: bool, meteredB: bool, payAsYouGo: bool,
  rotation: bool, usedFirst: int, usedSecond: int, usedOther: int, resetFirst: int, resetSecond: int,
  resetOther: int, keySpend: int, keyCap: int, turn: bool, builds: bool }
pure val initial: Work = { way: ByKey, account: FirstA, reason: Started, loginA: SignedOut, loginB: SignedOut,
  loginSecond: SignedOut, consent: NotAsked, order: VendorFirst, boxA: false, boxB: false, meteredA: false,
  meteredB: false, payAsYouGo: false, rotation: false,
  usedFirst: 0, usedSecond: 0, usedOther: 0, resetFirst: 0, resetSecond: 0, resetOther: 0, keySpend: 0,
  keyCap: 0, turn: false, builds: true }
```

### Only I sign in, on my computer or in my cloud box, and only I add a second account of the same vendor

I sign in with each vendor separately, and in a cloud box only where VibeCloud
offers it for that vendor and only while I build in the organization. An
account is signed in in one place at a time, on my computer or in my cloud
box: to have one vendor in both, I sign in my second account of it in the
other place. If the
account new work uses is signed out, new work moves to the vendor I just signed
in with. My second account of a vendor has a login of its own, added only while
my first is signed in, and it may be on my computer or in my cloud box whichever
way my first runs.

```quint
pure def wayFor(login: Login): Way =
  if (login == OnDevice) OnMyMachine else if (login == InBoxVolume) InMyCloudBox else ByKey
pure def vendorOf(account: Account): Vendor = if (account == OnlyB) VendorB else VendorA
pure def loginOf(vendor: Vendor, w: Work): Login = if (vendor == VendorB) w.loginB else w.loginA
pure def loginOn(account: Account, w: Work): Login =
  if (account == SecondA) w.loginSecond else loginOf(vendorOf(account), w)
pure def hasSecond(w: Work): bool = w.loginSecond != SignedOut
pure def boxOffered(vendor: Vendor, w: Work): bool = if (vendor == VendorB) w.boxB else w.boxA
pure def wayOn(account: Account, w: Work): Way = wayFor(loginOn(account, w))
pure def signedIn(account: Account, w: Work): bool = loginOn(account, w) != SignedOut
pure def canSignIn(w: Work, by: Actor, vendor: Vendor, home: Login): bool =
  by == Me and home != SignedOut and loginOf(vendor, w) == SignedOut and not(w.turn) and
  (home == InBoxVolume implies (boxOffered(vendor, w) and w.builds))
pure def signIn(w: Work, by: Actor, vendor: Vendor, home: Login): Work =
  val signed = if (vendor == VendorB) { ...w, loginB: home } else { ...w, loginA: home }
  val target = if (vendor == VendorB) OnlyB else FirstA
  if (not(signedIn(w.account, w)) or (w.way == Waiting and vendor != vendorOf(w.account) and usedOf(target, signed) < windowFull))
    { ...signed, account: target, way: wayFor(home), reason: SignedIn }
  else signed
pure def canAddSecondAccount(w: Work, by: Actor, home: Login): bool =
  by == Me and home != SignedOut and w.loginA != SignedOut and not(hasSecond(w)) and not(w.turn) and
  (home == InBoxVolume implies (w.boxA and w.builds))
pure def addSecondAccount(w: Work, by: Actor, home: Login): Work = { ...w, loginSecond: home }
```

### New work is on an account I am signed in to, or by the key

```quint
pure def alwaysWorkIsOnASignedInAccount(w: Work): bool = w.way != ByKey implies signedIn(w.account, w)
```

### VibeCloud never holds a subscription login

A login is on my device or in my box's volume: the record has no place for
one that VibeCloud holds. It is never copied or moved from where I signed in,
it only ends, and the harness runs beside it.

```quint
pure def stepALoginIsNeverMoved(before: Work, via: str, after: Work): bool =
  (after.loginA == before.loginA or after.loginA == SignedOut or (before.loginA == SignedOut and via == "signIn")) and
  (after.loginB == before.loginB or after.loginB == SignedOut or (before.loginB == SignedOut and via == "signIn")) and
  (after.loginSecond == before.loginSecond or after.loginSecond == SignedOut or
    (before.loginSecond == SignedOut and via == "addSecondAccount"))
pure def alwaysHarnessRunsWhereTheLoginIs(w: Work): bool =
  (w.way == OnMyMachine or w.way == InMyCloudBox) implies w.way == wayOn(w.account, w)
```

### The login goes when I sign out or when its box is deleted, and new work moves to my other vendor or the key

VibeCloud deletes a box's login with the box, or when I stop building in the
organization (below): I am moved to Billing, leave, am removed or
delete my account; a login on my computer is mine alone to remove. A teammate
cannot remove either, and nobody removes one under a running turn. Each account's login ends on its
own, my second account's too, and any question about my second account goes
when either of that vendor's logins ends. Work on another account is not
touched; work on this one moves to the next entry in my order that has room, or
waits. With the key above my other vendor and room under its cap, it goes by
the key on the same account. Otherwise it moves to my other vendor if I am
signed in with it, and if that vendor's window is full, it goes on from there
as my order sends work at a limit: to the key, or waiting for that window's
reset. Signed in with no other vendor, it goes by the key on the same account,
which starts no turn while the key has no room.

```quint
pure def canRemoveLogin(w: Work, by: Actor, account: Account): bool =
  by == Me and loginOn(account, w) != SignedOut and not(w.turn)
pure def removeLogin(w: Work, by: Actor, account: Account): Work =
  val gone = if (account == OnlyB) { ...w, loginB: SignedOut }
    else if (account == SecondA) { ...w, loginSecond: SignedOut, consent: NotAsked }
    else { ...w, loginA: SignedOut, consent: NotAsked }
  val elsewhere = other(w.account)
  val there = { ...gone, account: elsewhere, way: wayOn(elsewhere, gone), reason: LoginGone }
  if (w.account != account) gone
  else if (not(signedIn(elsewhere, gone)) or (w.order == KeyFirst and keyHasRoom(gone))) {
    ...gone, way: ByKey, reason: LoginGone }
  else if (usedOf(elsewhere, gone) < windowFull) there
  else { ...reroute(there, by), reason: LoginGone }
pure def canClearBoxLogin(w: Work, by: Actor, account: Account): bool =
  by == VibeCloud and loginOn(account, w) == InBoxVolume and not(w.turn)
pure def clearBoxLogin(w: Work, by: Actor, account: Account): Work = removeLogin(w, by, account)
```

### When I forget my computer, its logins end here as when I sign out, never under a running turn

Only I forget a computer I paired, and not under a running turn; forgetting
the pairing is all VibeCloud does to it
([Identity](../identity/index.md#story-sign-in-and-stay-signed-in)).
Each thread its harness drove waits, with its branch, its changes as of its last
turn and its history, until I put a harness that can drive in charge, which may
be in the cloud ([Handoff](../handoff/index.md#story-connect-the-agent-i-already-use)). The
logins stay on the computer, but here each one on it, my second account's
too, ends as when I sign out, and new work on one moves as above: no new work
and no limit sends work to that computer until I pair it and sign in on it
again. Logins in my cloud box are not touched.

```quint
pure def onComputer(account: Account, w: Work): bool = loginOn(account, w) == OnDevice
pure def canForgetComputer(w: Work, by: Actor): bool =
  by == Me and not(w.turn) and (onComputer(FirstA, w) or onComputer(SecondA, w) or onComputer(OnlyB, w))
pure def forgetComputer(w: Work, by: Actor): Work =
  val second = if (onComputer(SecondA, w)) removeLogin(w, by, SecondA) else w
  val first = if (onComputer(FirstA, second)) removeLogin(second, by, FirstA) else second
  if (onComputer(OnlyB, first)) removeLogin(first, by, OnlyB) else first
```

### A cloud box holds a vendor's login only while VibeCloud offers it under that vendor's terms

Each vendor has a switch that only VibeCloud turns, off until the vendor permits
it ([PRD, Vendor terms](../product/prd.md#vendor-terms)). Withdrawing one deletes
that vendor's logins from my box, my second account's too, as deleting the box
would, but not under a running turn.

```quint
pure def inBox(account: Account, w: Work): bool = loginOn(account, w) == InBoxVolume
pure def boxHoldsLogin(vendor: Vendor, w: Work): bool =
  if (vendor == VendorB) inBox(OnlyB, w) else inBox(FirstA, w) or inBox(SecondA, w)
pure def canOfferBox(w: Work, by: Actor, vendor: Vendor, offered: bool): bool =
  by == VibeCloud and (offered or not(boxHoldsLogin(vendor, w)) or not(w.turn))
pure def offerBox(w: Work, by: Actor, vendor: Vendor, offered: bool): Work =
  val first = if (vendor == VendorB) OnlyB else FirstA
  val withoutFirst = if (offered or not(inBox(first, w))) w else removeLogin(w, by, first)
  val kept = if (offered or vendor == VendorB or not(inBox(SecondA, withoutFirst))) withoutFirst
    else removeLogin(withoutFirst, by, SecondA)
  if (vendor == VendorB) { ...kept, boxB: offered } else { ...kept, boxA: offered }
pure def alwaysCloudBoxOnlyWhereOffered(w: Work): bool =
  (w.loginA == InBoxVolume implies w.boxA) and (w.loginB == InBoxVolume implies w.boxB) and
  (w.loginSecond == InBoxVolume implies w.boxA)
```

### My cloud box is made when I first sign in in it, and goes with its last login

I choose the project that pays for my cloud box when I first sign in.
The organization must allow me to build there. A sleeping box retains its
volume and resumes only after another credit and membership check.
The box is a container that only I sign in to. VibeCloud makes my box in an
organization when I sign in in it there and have none, and deletes it, with
its volume, when its last login ends: when I sign out of it, VibeCloud
withdraws that vendor's box, I stop building there or the organization is
purged. It holds no login of anyone else and is never swept while it holds
one of mine: it sleeps after the idle limit and wakes for my work like any
container ([Containers](../containers/index.md)), and its awake seconds are
billed to the organization and count toward its cap. Agents lists it with its
logins.

```quint
pure def hasBox(w: Work): bool = boxHoldsLogin(VendorA, w) or boxHoldsLogin(VendorB, w)
pure def stepABoxIsMadeOnlyWhenISignInInIt(before: Work, via: str, after: Work): bool =
  (hasBox(after) and not(hasBox(before))) implies (via == "signIn" or via == "addSecondAccount")
pure def alwaysABoxOnlyWhileIBuild(w: Work): bool = hasBox(w) implies w.builds
```

### Only an enabled vendor can use a provider-managed key

The vendor switch starts off. The model permits a provider-managed
key only after the vendor is enabled. The builder chooses a key for
the current vendor only between turns. A provider-managed turn can
start only while the switch is on. Slop cannot turn off a vendor
during such a turn. When it turns the switch off, new work returns
to a signed-in subscription with room. If the subscription is full
the configured order applies. Without an alternative, the key stays
selected and no turn starts. The monthly key limit tracks provider
usage and never debits the customer's wallet.

```quint
pure def meteredOffered(vendor: Vendor, w: Work): bool = if (vendor == VendorB) w.meteredB else w.meteredA
pure def keyUsable(w: Work): bool = not(w.payAsYouGo) or meteredOffered(vendorOf(w.account), w)
pure def onPayAsYouGo(vendor: Vendor, w: Work): bool =
  w.way == ByKey and w.payAsYouGo and vendorOf(w.account) == vendor
pure def canChooseKey(w: Work, by: Actor, payAsYouGo: bool): bool =
  by == Me and w.builds and not(w.turn) and payAsYouGo != w.payAsYouGo and
  (payAsYouGo implies meteredOffered(vendorOf(w.account), w))
pure def chooseKey(w: Work, by: Actor, payAsYouGo: bool): Work = { ...w, payAsYouGo: payAsYouGo }
pure def canOfferMetered(w: Work, by: Actor, vendor: Vendor, offered: bool): bool =
  by == VibeCloud and (offered or not(w.turn) or not(onPayAsYouGo(vendor, w)))
pure def offerMetered(w: Work, by: Actor, vendor: Vendor, offered: bool): Work =
  val switched = if (vendor == VendorB) { ...w, meteredB: offered } else { ...w, meteredA: offered }
  if (offered or not(onPayAsYouGo(vendor, w))) switched
  else if (offRoute(switched)) { ...reroute(switched, by), reason: PayAsYouGoGone }
  else if (offSubscription(switched) and not(atLimit(switched))) { ...resume(switched, by), reason: PayAsYouGoGone }
  else switched
pure def alwaysPayAsYouGoOnlyWhereOffered(w: Work): bool =
  (w.way == ByKey and w.turn and w.payAsYouGo) implies meteredOffered(vendorOf(w.account), w)
pure def sometimesWorkingPayAsYouGo(w: Work): bool = w.way == ByKey and w.turn and w.payAsYouGo
pure val eval_witness_sometimesWorkingPayAsYouGo = (
  ("offerMetered", VibeCloud, VendorA, true), ("chooseKey", Me, true), ("setKeyCap", Me, 500),
  ("startKeyTurn", Me, 50))
```

### Work by a key spends up to a cap that only I set, and never past it

I set a cap, and work by the key starts, only while I build in the organization.
I set it myself, signed in; an agent of mine never does: raising a limit is a
cap raise, never an agent's own step
([Approvals](../approvals/index.md#story-step-up-for-anything-risky)).
Once my signed-in subscription has room again, no new turn can spend
from the key while work switches back. When the other vendor regains room
first and I put that vendor ahead of the key, new work switches to that
vendor before another turn can spend. A turn already running finishes where
it started.

```quint
pure val centsValues = Set(0, 50, 500, 2000)
pure def canSetKeyCap(w: Work, by: Actor, cents: int): bool = by == Me and w.builds and cents >= w.keySpend
pure def setKeyCap(w: Work, by: Actor, cents: int): Work = { ...w, keyCap: cents }
pure def canStartKeyTurn(w: Work, by: Actor, cents: int): bool =
  by == Me and w.builds and w.way == ByKey and not(w.turn) and cents > 0 and w.keySpend + cents <= w.keyCap and
  keyUsable(w) and not(canResume(w, VibeCloud)) and not(canReroute(w, VibeCloud))
pure def startKeyTurn(w: Work, by: Actor, cents: int): Work = { ...w, turn: true, keySpend: w.keySpend + cents }
pure def alwaysKeySpendIsWithinItsCap(w: Work): bool = 0 <= w.keySpend and w.keySpend <= w.keyCap
```

### I can work in my cloud box on my subscription, or by my key

```quint
pure def sometimesWorkingInMyCloudBox(w: Work): bool = w.way == InMyCloudBox and w.turn
pure def sometimesWorkingByMyKey(w: Work): bool = w.way == ByKey and w.turn and w.keySpend > 0
```

### When I stop building in an organization, VibeCloud deletes my keys and cloud-box logins there, never under a running turn

I stop building in an organization when I am moved to Billing, am
removed or leave it, or delete my account ([Identity, role
change](../identity/index.md#a-members-role-can-be-changed-by-someone-who-may-give-the-new-role-and-take-the-old-one),
[removal](../identity/index.md#story-remove-someone-completely), [account
deletion](../identity/index.md#story-delete-my-account)). Only VibeCloud records
it, once the running turn has ended and after it has deleted the logins in my
cloud box there, as above. It deletes my keys there with it, my own API key and
my provider-managed key, so their limits and this month's spend on them go, and any
question about my second account is withdrawn. From then on I hold no key and
no cloud-box login there, add none, choose no account there and start no turn
there. My logins on my computer and my order stay mine, for my other
organizations. Someone can stop building here.

```quint
pure def canStopBuilding(w: Work, by: Actor): bool =
  by == VibeCloud and w.builds and not(w.turn) and not(boxHoldsLogin(VendorA, w)) and
  not(boxHoldsLogin(VendorB, w))
pure def stopBuilding(w: Work, by: Actor): Work =
  { ...w, builds: false, keyCap: 0, keySpend: 0, payAsYouGo: false, consent: NotAsked }
pure def alwaysNoKeyOrCloudBoxLoginOnceIStopBuilding(w: Work): bool =
  not(w.builds) implies (w.keyCap == 0 and w.keySpend == 0 and not(w.payAsYouGo) and not(w.turn) and
    not(boxHoldsLogin(VendorA, w)) and not(boxHoldsLogin(VendorB, w)))
pure def sometimesStoppedBuildingHere(w: Work): bool = not(w.builds)
pure val eval_witness_sometimesStoppedBuildingHere = (
  ("offerMetered", VibeCloud, VendorA, true), ("chooseKey", Me, true), ("setKeyCap", Me, 500),
  ("stopBuilding", VibeCloud))
```

## Story: See my limits

> As a builder, I want to see how much of each vendor's window I have used,
> so that a limit never surprises me.

### Each account shows the percent of its window that is used, from 0 to 100

The percent is what the vendor's own harness reports. Where a vendor reports
nothing, the page links to its usage page and this record does not cover it.

```quint
pure val windowFull = 100
pure val percentValues = Set(1, 40, 60, 100)
pure def usedOf(account: Account, w: Work): int =
  if (account == FirstA) w.usedFirst else if (account == SecondA) w.usedSecond else w.usedOther
pure def alwaysEachWindowIsWithinItsBounds(w: Work): bool =
  0 <= w.usedFirst and w.usedFirst <= windowFull and 0 <= w.usedSecond and w.usedSecond <= windowFull and
  0 <= w.usedOther and w.usedOther <= windowFull
```

### Each account shows when its window resets, as its harness reports it

Only VibeCloud records it, from what the vendor's harness reports, as minutes
until the reset; 0 means not known. Only that report and the reset itself change it.

```quint
pure val minutesValues = Set(0, 30, 300)
pure def resetOf(account: Account, w: Work): int =
  if (account == FirstA) w.resetFirst else if (account == SecondA) w.resetSecond else w.resetOther
pure def canReportReset(w: Work, by: Actor, minutes: int): bool = by == VibeCloud and minutes >= 0
pure def reportReset(w: Work, by: Actor, account: Account, minutes: int): Work =
  if (account == FirstA) { ...w, resetFirst: minutes }
  else if (account == SecondA) { ...w, resetSecond: minutes } else { ...w, resetOther: minutes }
pure def stepOnlyTheHarnessMovesTheReset(before: Work, via: str, after: Work): bool =
  (after.resetFirst == before.resetFirst and after.resetSecond == before.resetSecond and
    after.resetOther == before.resetOther) or via == "reportReset" or via == "resetWindow"
```

### Only its owner starts a turn on an account, and only while its window has room

An account is never used for a teammate's work, nor once I stop building in
the organization, and VibeCloud starts no turn of its own. My own work can
fill a window to its limit. Each subscription turn reports 1 to 100 whole
percentage points. The total stops at 100. One turn runs at a time.
It ends on its own, as VibeCloud records, or I stop it.

```quint
pure def atMost(a: int, b: int): int = if (a < b) a else b
pure def onSubscription(w: Work): bool = w.way == OnMyMachine or w.way == InMyCloudBox
pure def atLimit(w: Work): bool = usedOf(w.account, w) >= windowFull
pure def canStartTurn(w: Work, by: Actor, percent: int): bool =
  by == Me and w.builds and onSubscription(w) and not(w.turn) and percent > 0 and percent <= windowFull and not(atLimit(w))
pure def startTurn(w: Work, by: Actor, percent: int): Work =
  val total = atMost(usedOf(w.account, w) + percent, windowFull)
  if (w.account == FirstA) { ...w, turn: true, usedFirst: total }
  else if (w.account == SecondA) { ...w, turn: true, usedSecond: total }
  else { ...w, turn: true, usedOther: total }
pure def canEndTurn(w: Work, by: Actor): bool = w.turn and by != Teammate
pure def endTurn(w: Work, by: Actor): Work = { ...w, turn: false }
pure def sometimesAtALimit(w: Work): bool = onSubscription(w) and atLimit(w)
```

### VibeCloud never sends a prompt to hold or start a window

```quint
pure def stepOnlyMyTurnsAddUsage(before: Work, via: str, after: Work): bool =
  (after.keySpend > before.keySpend implies via == "startKeyTurn") and
  (via == "startTurn" or (after.usedFirst <= before.usedFirst and after.usedSecond <= before.usedSecond and
    after.usedOther <= before.usedOther))
```

### A reset empties the window

Only VibeCloud records a reset, when the vendor's harness reports it, and it
clears the time to the reset until the harness reports the next. A reset
of the first account's window also withdraws the question about the second
account, whatever its answer: the limit it was asked for is gone.

```quint
pure def canResetWindow(w: Work, by: Actor, account: Account): bool = by == VibeCloud and usedOf(account, w) > 0
pure def resetWindow(w: Work, by: Actor, account: Account): Work =
  if (account == FirstA) { ...w, usedFirst: 0, resetFirst: 0, consent: NotAsked }
  else if (account == SecondA) { ...w, usedSecond: 0, resetSecond: 0 } else { ...w, usedOther: 0, resetOther: 0 }
```

## Story: Keep working when a limit hits

> As a builder, I want new work to go where I said when a limit hits, and
> never to another of my accounts without asking me, so that I keep working
> and stay inside each vendor's terms.

My order is one list of my accounts and keys, which only I rearrange; a key may
sit above a subscription. At a limit, new work goes to the first entry in the
list that has room, that I am signed in to, and whose computer has not gone
quiet; a computer with no heartbeat for 2 minutes has gone quiet (Handoff) and
is skipped like a full window, and going quiet is outside this record. Of two subscriptions of one vendor,
the lower in the list is my second account: work moves to it only after I say yes, and VibeCloud
never moves work from it up to the higher while it is signed in. Each key, my
own API key or a provider-managed key, spends up to its own monthly limit. In the rules
below the key stands for the first key in the list that has room, its kind says
whether it is provider-managed, and the order
says only whether a key sits above my other vendor (KeyFirst) or below it
(VendorFirst); moving entries changes it only when a key passes that vendor.
Each new thread starts on the first entry in my order that has room, using the
account I chose in that project for each vendor; a thread already moved stays where it
moved.

### I choose, for each project, which of my accounts of one vendor new work uses, among those I am signed in to that have room

The choice is between accounts of the vendor new work is on, never another
vendor's: my order decides when work goes to another vendor. Only I choose,
only while I build in the organization, and not under a running turn. My
choice settles any question
about my second account. It is kept for each person in each project: a member
sees only their own accounts and choice, and changing it changes nothing for
anyone else. On screen it is "Your <vendor> account for new work", in the
project's settings.

```quint
pure def canChooseAccount(w: Work, by: Actor, account: Account): bool =
  by == Me and w.builds and not(w.turn) and account != w.account and vendorOf(account) == vendorOf(w.account) and
  signedIn(account, w) and usedOf(account, w) < windowFull
pure def chooseAccount(w: Work, by: Actor, account: Account): Work =
  { ...w, account: account, way: wayOn(account, w), consent: NotAsked, reason: Chosen }
```

### At a limit new work goes to the first entry in my order with room: another vendor or the key up to its cap, then the reset

Another vendor comes first unless I put a key above it, and only I set the
order. Another vendor has room only if I am
signed in with it and its window is not full, and its account is never my
second with the same vendor. The key has room only below its cap, and pay as you
go only while the vendor of the account new work uses offers it. Only VibeCloud sends work on, it never passes an
entry with room for a later one, and work at a limit never stays anywhere but
where my order puts it: last of all, waiting.

```quint
pure def other(account: Account): Account = if (account == OnlyB) FirstA else OnlyB
pure def otherHasRoom(w: Work): bool = signedIn(other(w.account), w) and usedOf(other(w.account), w) < windowFull
pure def keyHasRoom(w: Work): bool = w.keySpend < w.keyCap and keyUsable(w)
pure def toVendor(w: Work): bool = otherHasRoom(w) and not(w.order == KeyFirst and keyHasRoom(w))
pure def fallback(w: Work): Way = if (keyHasRoom(w)) ByKey else Waiting
pure def offRoute(w: Work): bool =
  signedIn(w.account, w) and not(w.turn) and atLimit(w) and (toVendor(w) or w.way != fallback(w))
pure def canSetOrder(w: Work, by: Actor, order: Order): bool = by == Me and order != w.order
pure def setOrder(w: Work, by: Actor, order: Order): Work = { ...w, order: order }
pure def canReroute(w: Work, by: Actor): bool = by == VibeCloud and offRoute(w)
pure def reroute(w: Work, by: Actor): Work =
  if (toVendor(w)) { ...w, account: other(w.account), way: wayOn(other(w.account), w), reason: AtLimit }
  else { ...w, way: fallback(w), reason: AtLimit }
pure def lawTheOtherAccountIsAnotherVendors(account: Account): bool =
  vendorOf(other(account)) != vendorOf(account) and other(account) != SecondA
pure def lawRerouteNeverSkipsAnEntryWithRoom(w: Work): bool =
  val sent = reroute(w, VibeCloud)
  (otherHasRoom(w) and (w.order == VendorFirst or not(keyHasRoom(w))) implies sent.account == other(w.account)) and
  (keyHasRoom(w) and (w.order == KeyFirst or not(otherHasRoom(w))) implies sent.way == ByKey) and
  (sent.way == Waiting implies not(otherHasRoom(w)) and not(keyHasRoom(w)))
pure def leadsToWorkAtALimitFollowsMyOrder(w: Work, later: Work): bool = offRoute(w) implies not(offRoute(later))
pure val fair_reroute = "strong"
```

### Work waits only when no other vendor and no key has room

Waiting work has no turn running, and shows the countdown to its window's
reset. It stops waiting once another vendor or the key has room again.

```quint
pure def stepWaitsOnlyWhenNothingHasRoom(before: Work, after: Work): bool =
  (after.way == Waiting and before.way != Waiting) implies
    (atLimit(after) and not(otherHasRoom(after)) and not(keyHasRoom(after)))
pure def alwaysWaitingWorkIsIdle(w: Work): bool = w.way == Waiting implies not(w.turn)
pure def sometimesWaitingWithACountdown(w: Work): bool = w.way == Waiting and resetOf(w.account, w) > 0
pure def leadsToWaitingEndsWhenAnythingHasRoom(w: Work, later: Work): bool =
  (w.way == Waiting and (otherHasRoom(w) or keyHasRoom(w))) implies later.way != Waiting
```

### Whenever new work moves, it says to which account and why

The reason is the account I chose, a sign-in, a login that ended, a provider-managed key
withdrawn, a limit, the move to my second account, or the window's room again.

```quint
pure def reasonFor(via: str): Reason =
  if (via == "chooseAccount") Chosen else if (via == "signIn") SignedIn
  else if (via == "removeLogin" or via == "clearBoxLogin" or via == "offerBox" or via == "forgetComputer") LoginGone else if (via == "offerMetered") PayAsYouGoGone
  else if (via == "reroute") AtLimit
  else if (via == "moveToSecond") SecondAccount else if (via == "resume") Resumed else Started
pure def stepEachMoveSaysWhy(before: Work, via: str, after: Work): bool =
  (after.account != before.account or after.way != before.way) implies after.reason == reasonFor(via)
```

### A running turn is never moved

Its account, its way and my logins stay as they are until it ends. A handoff
asked for during it waits for it to end and carries what it changed
([Handoff](../handoff/index.md#story-start-on-my-computer-continue-in-the-browser)).

```quint
pure def stepRunningTurnIsNotMoved(before: Work, after: Work): bool =
  before.turn implies (after.way == before.way and after.account == before.account and
    after.loginA == before.loginA and after.loginB == before.loginB and after.loginSecond == before.loginSecond)
```

### Moving to my second account of the same vendor asks first, and each move uses up one yes

Only VibeCloud asks and moves, only I answer, and only while VibeCloud's switch
for the vendor's terms is on; it asks only while I build in the organization.
It asks, and later moves, only while new work is at a limit, whichever account
it last used; the question stays open only while my first account is at its
limit and my second has room. A no stands until the
first window resets, either account's login ends, or I choose an account. An
account I choose myself needs no question, and VibeCloud never moves work from
my second account back to my first while my second is signed in.

```quint
pure def canOfferRotation(w: Work, by: Actor, offered: bool): bool = by == VibeCloud and offered != w.rotation
pure def offerRotation(w: Work, by: Actor, offered: bool): Work = { ...w, rotation: offered, consent: NotAsked }
pure def canAskForSecond(w: Work, by: Actor): bool =
  by == VibeCloud and w.builds and w.rotation and hasSecond(w) and w.account != SecondA and atLimit(w) and
  w.usedFirst >= windowFull and w.usedSecond < windowFull and w.consent == NotAsked
pure def askForSecond(w: Work, by: Actor): Work = { ...w, consent: Asked }
pure def canAnswer(w: Work, by: Actor): bool = by == Me and w.consent == Asked
pure def answer(w: Work, by: Actor, yes: bool): Work = { ...w, consent: if (yes) Agreed else Declined }
pure def canMoveToSecond(w: Work, by: Actor): bool =
  by == VibeCloud and w.consent == Agreed and not(w.turn) and atLimit(w)
pure def moveToSecond(w: Work, by: Actor): Work =
  { ...w, account: SecondA, way: wayOn(SecondA, w), consent: NotAsked, reason: SecondAccount }
pure def stepSecondAccountOnlyAfterAYes(before: Work, via: str, after: Work): bool =
  via == "chooseAccount" or (
    ((after.account == SecondA and before.account != SecondA) implies
      (before.consent == Agreed and after.consent == NotAsked)) and
    ((before.account == SecondA and after.account == FirstA) implies after.loginSecond == SignedOut))
pure def alwaysQuestionIsOpenOnlyAtTheLimit(w: Work): bool =
  w.consent != NotAsked implies (w.rotation and hasSecond(w) and w.account != SecondA and
    w.usedFirst >= windowFull and w.usedSecond < windowFull)
```

### Waiting work resumes on my subscription once its window has room, and not before

Signed-in work that fell back to the key goes back to the subscription the
same way. If the window resets during a key turn, that turn finishes on
the key and the next uses my subscription. Only VibeCloud resumes it.

```quint
pure def offSubscription(w: Work): bool = (w.way == Waiting or w.way == ByKey) and signedIn(w.account, w)
pure def canResume(w: Work, by: Actor): bool =
  by == VibeCloud and offSubscription(w) and not(w.turn) and not(atLimit(w))
pure def resume(w: Work, by: Actor): Work = { ...w, way: wayOn(w.account, w), reason: Resumed }
pure def stepWaitingEndsOnlyWithRoom(before: Work, after: Work): bool =
  (offSubscription(before) and onSubscription(after)) implies not(atLimit(after))
pure def leadsToWaitingWorkResumes(w: Work, later: Work): bool =
  (w.way == Waiting and not(atLimit(w))) implies later.way != Waiting
pure def leadsToKeyWorkGoesBack(w: Work, later: Work): bool =
  (w.way == ByKey and signedIn(w.account, w) and not(w.turn) and not(atLimit(w))) implies
    not(later.way == ByKey and signedIn(later.account, later) and not(later.turn))
pure val fair_resume = "weak"
pure def sometimesResumed(w: Work): bool = w.reason == Resumed and onSubscription(w) and w.keySpend > 0
pure val eval_witness_sometimesResumed = (
  ("signIn", Me, VendorA, OnDevice), ("setKeyCap", Me, 500), ("startTurn", Me, 100),
  ("endTurn", VibeCloud), ("reportReset", VibeCloud, FirstA, 30), ("reroute", VibeCloud),
  ("startKeyTurn", Me, 50), ("resetWindow", VibeCloud, FirstA), ("endTurn", VibeCloud), ("resume", VibeCloud))
```

### Work can move to the other vendor, fall back to the key, wait, or move to my second account

With one vendor only, work at a limit goes to the key or waits. My second
account is reached after both vendors' first accounts filled. With the key
first, work goes by the key while another vendor has room. A no can stand. My
second account can be signed in another way than my first. Work can move off pay
as you go when VibeCloud withdraws it.

```quint
pure def sometimesOnTheOtherVendor(w: Work): bool = w.account == OnlyB and onSubscription(w)
pure def sometimesOnTheKeyAtALimit(w: Work): bool =
  w.way == ByKey and w.loginA != SignedOut and w.loginB == SignedOut and atLimit(w)
pure def sometimesWaitingForTheReset(w: Work): bool = w.way == Waiting and w.loginB == SignedOut
pure def sometimesOnMySecondAccount(w: Work): bool =
  w.account == SecondA and w.turn and w.usedFirst >= windowFull and w.usedOther >= windowFull
pure def sometimesByTheKeyFirst(w: Work): bool = w.order == KeyFirst and w.way == ByKey and w.turn and otherHasRoom(w)
pure def sometimesANoStands(w: Work): bool = w.consent == Declined
pure def sometimesMovedOffPayAsYouGo(w: Work): bool = w.reason == PayAsYouGoGone
pure val eval_witness_sometimesMovedOffPayAsYouGo = (
  ("offerMetered", VibeCloud, VendorA, true), ("signIn", Me, VendorA, OnDevice), ("chooseKey", Me, true),
  ("setKeyCap", Me, 500), ("startTurn", Me, 100), ("endTurn", VibeCloud), ("reroute", VibeCloud),
  ("offerMetered", VibeCloud, VendorA, false))
pure def sometimesMySecondAccountRunsAnotherWay(w: Work): bool =
  w.account == SecondA and w.turn and w.loginA != SignedOut and wayOn(SecondA, w) != wayOn(FirstA, w)
pure val eval_witness_sometimesOnMySecondAccount = (
  ("offerRotation", VibeCloud, true), ("offerBox", VibeCloud, VendorA, true), ("signIn", Me, VendorA, OnDevice),
  ("signIn", Me, VendorB, OnDevice), ("addSecondAccount", Me, InBoxVolume), ("startTurn", Me, 100), ("endTurn", VibeCloud), ("reroute", VibeCloud),
  ("startTurn", Me, 100), ("endTurn", VibeCloud), ("reroute", VibeCloud), ("askForSecond", VibeCloud),
  ("answer", Me, true), ("moveToSecond", VibeCloud), ("startTurn", Me, 40))
```

## Story: Wire and tool bindings for agents and subscriptions

> As the control plane, I want agents' cross-area wires and external tools
> declared beside its work machine, so that vendor logins, key caps, fallback
> ordering and second-account prompts are checked against the spec.

### Agents declares its cross-area wires and external tools

The local harness exercises these vendor sessions and usage windows.
Only `agents.turn` starts a turn. It carries the owner's reported usage in
whole percentage points for a subscription or positive whole cents for a
key. Only `agents.platform` reports offers, ends a turn, routes work,
requests second-account approval or updates account windows and logins.
An offer names its vendor and whether it is available, except that rotation
applies across vendors. A reset or cleared login identifies its account.
Reset estimates specify whole minutes, including zero when unknown.
An approval request identifies the organization to ask. A message on the
wrong channel or missing required data leaves usage and logins unchanged.

Hosted Slop exposes only real authorizations and computer pairing. It
does not offer the model's vendor sessions or dispatch their events.
A signed-in builder needs a trial or paid seat and available workspace
credits to use Surplus, independent of any connected personal agent.

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitAgentsSecondApprovals: W::Wire = {
  name: "agentsSecondApprovals", side: W::Emit, from: "agents",
  after: Set("askForSecond"), to: "approvals",
  does: "raiseQuestion", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentityStopBuildingAgents: W::Wire = {
  name: "identityStopBuildingAgents", side: W::Accept, from: "identity",
  after: Set("remove", "adminRemove", "leave", "dismiss", "adminDismiss", "changeRole", "adminChangeRole", "deleteAccount"),
  to: "agents", does: "stopBuilding", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val acceptHandoffForgetAgents: W::Wire = {
  name: "handoffForgetAgents", side: W::Accept, from: "handoff",
  after: Set("forgetComputer"), to: "agents",
  does: "forgetComputer", as: "Me", onRefused: W::Drop, machine: reflected
}

pure val toolReadAgents: T::Tool = {
  name: "readAgents", fullName: "agents_readAgents", does: T::Reads, as: Set(),
  needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSignInAgent: T::Tool = {
  name: "signIn", fullName: "agents_signIn", does: T::Sends("signIn"),
  as: Set("Me"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAddSecondAccount: T::Tool = {
  name: "addSecondAccount", fullName: "agents_addSecondAccount", does: T::Sends("addSecondAccount"),
  as: Set("Me"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRemoveLogin: T::Tool = {
  name: "removeLogin", fullName: "agents_removeLogin", does: T::Sends("removeLogin"),
  as: Set("Me"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolForgetComputerAgents: T::Tool = {
  name: "forgetComputer", fullName: "agents_forgetComputer", does: T::Sends("forgetComputer"),
  as: Set("Me"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolChooseKey: T::Tool = {
  name: "chooseKey", fullName: "agents_chooseKey", does: T::Sends("chooseKey"),
  as: Set("Me"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSetKeyCap: T::Tool = {
  name: "setKeyCap", fullName: "agents_setKeyCap", does: T::Sends("setKeyCap"),
  as: Set("Me"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolChooseAccount: T::Tool = {
  name: "chooseAccount", fullName: "agents_chooseAccount", does: T::Sends("chooseAccount"),
  as: Set("Me"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolSetOrder: T::Tool = {
  name: "setOrder", fullName: "agents_setOrder", does: T::Sends("setOrder"),
  as: Set("Me"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAnswerSecondAccount: T::Tool = {
  name: "answer", fullName: "agents_answer", does: T::Sends("answer"),
  as: Set("Me"), needs: "Build", surfaces: Set(T::Web, T::Reply), stepUp: T::NoStepUp, machine: reflected
}
```
