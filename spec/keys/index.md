# Deal keys

One deal key and what it does to one organization's prices: a percent key or
a free-usage key, issued by staff and redeemed by the organization. Money is
whole cents and time is whole days. These prices describe the local model.
Hosted [Billing](../billing/index.md) has separate workspace subscription
invitations with terms confirmed by Stripe. See [PRD, Deal keys](../product/prd.md#deal-keys).

## Story: Redeem a key

> As the Owner or Billing member of an organization with a deal key, I want
> to redeem it and see exactly what it takes off, so that I know what we will
> pay before we use anything.

Staff can issue a Pro or Business workspace discount of 1–100 percent.
Time-limited discounts apply to monthly subscriptions only. An indefinite
discount can apply to a monthly or annual subscription. Staff see active codes and redemption
counts. Revoking a code blocks new redemptions without taking a discount
away from a subscriber. Only an Owner or Billing member applies an
invitation, when requesting the first subscription quote. Check the code
against the service's own active promotions and repeat that check before
checkout. Show the discount, duration, billing interval, regular fee and actual
amount for approval. An invalid or revoked code never falls back to a
full-price checkout. Never apply these terms to top-ups or domain purchases.

Hosted Studio cannot issue, redeem, surrender or revoke local deals. Keep any existing
record. An Owner or Billing member with a recorded key sees that a discount
is unconfirmed and should check the quoted price before paying. Neither the
label nor the key alone proves a saving. Without a record, omit the offer.
The warning follows the held offer in this organization, including a named
offer whose last use was just taken. It clears on surrender, revocation or
expiry. Checking for it discloses no other offer or code.

In the walkthrough, redeeming is **Apply**, behind a "Have a deal key?" link at
sign-up and in Billing, where the person types the key's code, and a
free-usage key is shown as Free usage. It is a person's step: an agent never
applies a key. In the local harness the issuer saves a digest of the
normalized code with the offer. Only the issuer's record for this
organization and offer can establish a match. Caller-supplied claims of a
match have no authority. An invalid attempt consumes no uses.
Applying a code without an offer identifier finds the matching issue in
this organization. An explicit identifier must agree with the code.
Applying the held code again returns its current terms without using
another redemption or recording another change. Giving up the deal
without an identifier releases the held offer.

### A key is a percent key or a free-usage key, with a state, uses left and days left to its end date

The key also has the label staff gave it. The organization either holds
this key, holds some other key, or holds none. For it the model keeps how
many builders it has, what it used of the allowance and paid past it
this month, and what it has been charged while holding this key or none and
the key has taken off so far, the entries applying this key added to the
organization's record, whether staff have suspended it, and whether its
Billing shows that this key was revoked while it held it. A code typed into
Apply is this key's code as issued, the same code in other capitals or with
spaces around it, or a code that is not this key's. Staff and the
organization's members act on the key, each as their role in
[identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else)
allows. The model names a free-usage key's kind `Unlimited`.

```quint
import identity as I from "../identity"
type Role = Owner | Admin | Developer | Billing | Reviewer | Outsider | Staff
type Kind = Percent | Unlimited
pure def roleOf(by: Role): I::Role =
  if (by == Owner) I::Owner else if (by == Admin) I::Admin else if (by == Developer) I::Developer
  else if (by == Billing) I::Billing else if (by == Reviewer) I::Reviewer else if (by == Outsider) I::Outsider
  else I::Staff
type Status = Unissued | Active | Exhausted | Expired | Revoked
type Terms = ListPrice | PercentOff | Waived
type Typed = AsIssued | OtherCaseOrSpaces | NotThisCode
type Answer = Applies | NoSuchKey | WasRevoked | EndedOn | NoUsesLeft
type Deal = {
  kind: Kind, percent: int, allowance: int, status: Status, usesLeft: int, daysLeft: int, label: str,
  held: bool, holdsOther: bool, builders: int, used: int, pastAllowance: int, charged: int, saved: int,
  recorded: int, suspended: bool, shownRevoked: bool
}

pure val initial: Deal = {
  kind: Percent, percent: 0, allowance: 0, status: Unissued, usesLeft: 0, daysLeft: 0, label: "",
  held: false, holdsOther: false, builders: 1, used: 0, pastAllowance: 0, charged: 0, saved: 0,
  recorded: 0, suspended: false, shownRevoked: false
}
```

### Without a key the workspace pays the monthly price per builder and a markup on infrastructure

Infrastructure charges are rounded down to hundredths of a credit, so $1.00 of provider cost consumes 1.80 credits.
Each builder costs $25 a month. A member who may manage members can change
the builder count, which is never negative. Model calls never consume the allowance.

```quint
import prices as P from "../billing/prices"
pure val planPrice = P::subscriptionCents
pure val buildersValues = Set(0, 1, 3)
pure val costValues = Set(0, 100, 500, 2400)
pure val percentValues = Set(0, 1, 25, 50, 100, 101)
pure val roomValues = Set(0, 100, 500, 5000)

pure def atMost(a: int, b: int): int = if (a < b) a else b
pure def atLeast(a: int, b: int): int = if (a > b) a else b
pure def markupOn(cost: int): int = P::markup(cost, P::Building)
pure def share(amount: int, percent: int): int = atLeast(0, atMost(amount, amount * percent / 100))
pure def covered(cost: int, room: int): int = atLeast(0, atMost(cost, room))

pure def planFee(terms: Terms, percent: int): int =
  if (terms == Waived) 0 else if (terms == PercentOff) planPrice - share(planPrice, percent) else planPrice
pure def usagePrice(cost: int, terms: Terms, percent: int, room: int): int =
  if (cost <= 0) 0
  else if (terms == Waived) cost - covered(cost, room)
  else if (terms == PercentOff) cost + markupOn(cost) - share(markupOn(cost), percent)
  else cost + markupOn(cost)

pure def lawListPriceAddsInfrastructureMarkup(cost: int, percent: int, room: int): bool =
  val paid = usagePrice(cost, ListPrice, percent, room)
  (cost > 0 implies (paid == cost + markupOn(cost) and paid * 100 <= cost * 180 and paid * 100 > cost * 180 - 100)) and
  usagePrice(100, ListPrice, percent, room) == 180 and planFee(ListPrice, percent) == 2500
pure def managesMembers(by: Role): bool = by == Owner or by == Admin
pure def managesCards(by: Role): bool = by == Owner or by == Billing

pure def lawRoleHelpersMatchIdentity(by: Role): bool =
  (managesMembers(by) iff I::may(roleOf(by), I::ManageMembers)) and
  (managesCards(by) iff I::may(roleOf(by), I::ManageCards))

pure def canChangeBuilders(d: Deal, builders: int, by: Role): bool =
  managesMembers(by) and builders >= 0 and builders != d.builders
pure def changeBuilders(d: Deal, builders: int, by: Role): Deal = { ...d, builders: builders }
pure def alwaysBuildersAreNeverNegative(d: Deal): bool = d.builders >= 0
```

### A percent key takes its percentage off the plan fee and the markup, and never off what the provider charged

The price with a percent key is never below the provider's and never above
list price. What the key takes off usage is its percentage of the markup,
rounded down to a whole cent.

```quint
pure def lawPercentKeyNeverDiscountsTheProvider(cost: int, percent: int, room: int): bool =
  val paid = usagePrice(cost, PercentOff, percent, room)
  cost > 0 implies (cost <= paid and paid <= cost + markupOn(cost))
pure def lawPercentKeyTakesItsPercentOffTheMarkup(cost: int, percent: int, room: int): bool =
  val off = cost + markupOn(cost) - usagePrice(cost, PercentOff, percent, room)
  (cost > 0 and 1 <= percent and percent <= 100) implies
    (off * 100 <= markupOn(cost) * percent and markupOn(cost) * percent < off * 100 + 100)
pure def lawPercentKeyTakesItsPercentOffThePlan(percent: int): bool =
  (1 <= percent and percent <= 100) implies planFee(PercentOff, percent) * 100 == planPrice * (100 - percent)
```

### A free-usage key waives the plan fee and the markup and pays usage up to its allowance, and past it usage costs the provider's price exactly

What the organization pays and what the allowance covers always add up to
the provider's price: no markup is ever charged under this key. It pays for
usage under the key only once this month's allowance is used up.

```quint
pure def lawUnlimitedKeyWaivesFeeAndMarkup(cost: int, percent: int, room: int): bool =
  val paid = usagePrice(cost, Waived, percent, room)
  cost > 0 implies
    (planFee(Waived, percent) == 0 and paid + covered(cost, room) == cost and 0 <= paid and
     (room >= cost implies paid == 0) and (room <= 0 implies paid == cost))
pure def alwaysPaysOnlyPastTheAllowance(d: Deal): bool =
  d.pastAllowance >= 0 and (d.pastAllowance > 0 implies (d.used == d.allowance and d.allowance > 0))
```

### Under a percent key each paid builder still includes 37.5 shared credits, and under a free-usage key the allowance takes the place of included usage

With no key held, or a percent key, each paid builder adds 37.5 credits to the workspace's
shared infrastructure credit. Usage spends this credit before the balance
([Billing](../billing/index.md#each-paid-builder-includes-generation-and-shared-infrastructure-credit)).
Under a free-usage key the plan brings no included usage: the key's monthly
allowance pays for usage instead.

```quint
pure val includedPerBuilder = P::infrastructureCredit
pure def includedUsage(terms: Terms): int = if (terms == Waived) 0 else includedPerBuilder

pure def lawTheAllowanceTakesThePlaceOfIncludedUsage(terms: Terms): bool =
  includedUsage(ListPrice) == 3750 and includedUsage(PercentOff) == includedUsage(ListPrice) and
  includedUsage(Waived) == 0 and includedUsage(terms) >= 0
```

### A free-usage key's allowance pays for usage first, before trial credit, included usage and the balance

Under a free-usage key held now, the allowance pays all of a charge it has
room for; only what it leaves is paid, from trial credit, then included
usage, then the balance, in the order [Billing](../billing/index.md) takes
them. Under any other terms the allowance pays nothing. So in the month a
free-usage key is applied, included usage the plan already brought is spent
only once the allowance is used up.

```quint
pure def fromAllowance(cost: int, terms: Terms, room: int): int =
  if (terms == Waived and cost > 0) covered(cost, room) else 0

pure def lawTheAllowancePaysFirst(cost: int, terms: Terms, percent: int, room: int): bool =
  val left = usagePrice(cost, terms, percent, room)
  val fromIt = fromAllowance(cost, terms, room)
  val waivedPaysFirst = (terms == Waived and cost > 0) implies
    (left + fromIt == cost and (left > 0 implies fromIt == atLeast(0, room)))
  fromIt >= 0 and (terms != Waived implies fromIt == 0) and waivedPaysFirst
```

### Redeeming needs an active key with uses left and an organization that holds no other key

Redeeming takes one use, and the code typed must be the key's. An
organization holds at most one key at a time: to take another it gives up
the one it has, and the use it took is not returned. Redeeming, taking
another key and giving one up are each done by a member who may move money,
as a later rule says, and never while the organization is suspended.

```quint
pure def canRedeem(d: Deal, typed: Typed, by: Role): bool =
  managesCards(by) and not(d.suspended) and matches(typed) and d.status == Active and d.usesLeft > 0 and
  not(d.held) and not(d.holdsOther)
pure def redeem(d: Deal, typed: Typed, by: Role): Deal =
  { ...d, held: true, usesLeft: d.usesLeft - 1, status: if (d.usesLeft == 1) Exhausted else Active,
    recorded: d.recorded + 1 }
pure def canTakeOther(d: Deal, by: Role): bool =
  managesCards(by) and not(d.suspended) and not(d.held) and not(d.holdsOther)
pure def takeOther(d: Deal, by: Role): Deal = { ...d, holdsOther: true }
pure def canGiveUp(d: Deal, by: Role): bool =
  managesCards(by) and not(d.suspended) and (d.held or d.holdsOther)
pure def giveUp(d: Deal, by: Role): Deal = { ...d, held: false, holdsOther: false }

pure def alwaysOneKeyAtATime(d: Deal): bool = not(d.held and d.holdsOther)
```

### A refused Apply changes nothing and says why: no such key, revoked, ended on its end date, or no uses left

Apply answers from the code typed and the state of the key it names. A code
that names no issued key says "No deal key <code>"; a revoked key says
"<code> was revoked"; an expired key says "<code> ended on <date>", its end
date; a key with no uses left says "<code> has no uses left". Typing the
code in other capitals or with spaces around it gets the same answer as
typing it as issued. Applying the key the organization already holds is not
refused. A refused Apply changes nothing: no use is taken, no price changes
and nothing is recorded.

```quint
pure def answer(d: Deal, typed: Typed): Answer =
  if (not(matches(typed)) or d.status == Unissued) NoSuchKey
  else if (d.status == Revoked) WasRevoked
  else if (d.status == Expired) EndedOn
  else if (d.status != Active or d.usesLeft <= 0) NoUsesLeft
  else Applies
pure def canRefuseApply(d: Deal, typed: Typed, by: Role): bool =
  managesCards(by) and not(d.suspended) and answer(d, typed) != Applies and not(d.held and matches(typed))
pure def refuseApply(d: Deal, typed: Typed, by: Role): Deal = d

pure def lawApplyAnswersFromTheKeysState(d: Deal, typed: Typed): bool =
  val a = answer(d, typed)
  ((a == Applies) == (matches(typed) and d.status == Active and d.usesLeft > 0)) and
  (a == WasRevoked implies d.status == Revoked) and (a == EndedOn implies d.status == Expired) and
  (a == NoUsesLeft implies (d.status == Active or d.status == Exhausted)) and
  answer(d, OtherCaseOrSpaces) == answer(d, AsIssued)
pure def lawOnlyAnAnswerableKeyIsRedeemed(d: Deal, typed: Typed, by: Role): bool =
  canRedeem(d, typed, by) implies answer(d, typed) == Applies
pure def stepARefusedApplyChangesNothing(before: Deal, via: str, after: Deal): bool =
  via == "refuseApply" implies after == before
```

### Only an Owner or a Billing member applies a key or gives one up

Applying a key, taking another and giving one up need ManageCards, as every
step that moves money does: an Admin, a Developer, a Reviewer and staff do
none of them, and are not answered by Apply.

```quint
pure def lawOnlyOwnersAndBillingMembersApplyKeys(d: Deal, typed: Typed, by: Role): bool =
  (canRedeem(d, typed, by) or canTakeOther(d, by) or canGiveUp(d, by) or canRefuseApply(d, typed, by)) implies
    (by == Owner or by == Billing)
```

### While the organization is suspended, nobody applies, takes or gives up a key

Staff suspend and reinstate the organization as
[identity](../identity/index.md#only-staff-suspend-or-reinstate-an-organization)
says, and while it is suspended applying, taking and giving up a key are
refused with the rest of what changes it
([While suspended, members only read and pay](../identity/index.md#while-suspended-members-only-read-and-pay)):
Billing hides Apply and Give up. Its production stays up, so its charges and
the month's plan fee go on at the price of the key it holds, and staff may
still revoke the key, or it may reach its end date.

```quint
pure def canSuspend(d: Deal, by: Role): bool = by == Staff and not(d.suspended)
pure def suspend(d: Deal, by: Role): Deal = { ...d, suspended: true }
pure def canReinstate(d: Deal, by: Role): bool = by == Staff and d.suspended
pure def reinstate(d: Deal, by: Role): Deal = { ...d, suspended: false }

pure def lawNoKeyMovesWhileSuspended(d: Deal, typed: Typed, by: Role): bool =
  d.suspended implies
    not(canRedeem(d, typed, by) or canTakeOther(d, by) or canGiveUp(d, by) or canRefuseApply(d, typed, by))
pure def stepSuspensionKeepsTheKeyHeld(before: Deal, via: str, after: Deal): bool =
  (before.suspended and before.held and after.suspended) implies
    (after.held or via == "revoke" or via == "elapse")
pure def sometimesSuspendedHoldingAKey(d: Deal): bool = d.suspended and d.held and d.saved > 0
pure val eval_witness_sometimesSuspendedHoldingAKey =
  (("issuePercent", 50, 1, 30, "", Staff), ("redeem", AsIssued, Owner), ("suspend", Staff),
   ("charge", 500, Owner))
```

### Applying a key is recorded once

Each time the organization applies this key, one entry, a deal key applied,
is added to Team › Activity under Money, saying who, when, whether at sign-up
or in Billing, and what the key takes off
([Identity](../identity/index.md#every-membership-change-rename-and-staff-action-is-recorded-once-and-only-an-owner-or-an-admin-reads-the-record)).
Applying another key is that key's entry. Nothing else done with this key
adds an entry, and nothing takes one away.

```quint
pure def stepApplyingAKeyIsRecorded(before: Deal, via: str, after: Deal): bool =
  after.recorded == before.recorded + (if (via == "redeem") 1 else 0)
```

### A charge is priced by the key the organization holds, and its allowance is never overspent

A key that is not held changes no price: it takes nothing off a charge or
the plan fee, and spends no allowance. With no key held, a charge adds the
provider's price plus the markup. While the organization holds another key,
its charges are that key's business and are not counted here.

In the local walkthrough, preview each positive infrastructure charge on
the held offer, or at list price on the default record if none is held.
The input is the original provider quote. Apply the markup once. This
preview compares full prices before wallet limits, never authorizes a
debit and never consumes an allowance for inference. Each offer keeps
its usage until the monthly reset, even if given up and later reclaimed.

```quint
pure def termsOf(d: Deal): Terms = if (not(d.held)) ListPrice else if (d.kind == Percent) PercentOff else Waived
pure def canCharge(d: Deal, cost: int): bool = cost > 0
pure def charge(d: Deal, cost: int): Deal =
  val room = d.allowance - d.used
  val terms = termsOf(d)
  val paid = usagePrice(cost, terms, d.percent, room)
  if (d.holdsOther) d
  else { ...d, used: d.used + (if (terms == Waived) covered(cost, room) else 0),
         pastAllowance: d.pastAllowance + (if (terms == Waived) paid else 0),
         charged: d.charged + paid, saved: d.saved + cost + markupOn(cost) - paid }

pure def alwaysAllowanceIsNeverOverspent(d: Deal): bool =
  0 <= d.used and d.used <= d.allowance and d.charged >= 0 and d.saved >= 0
pure def stepOnlyAHeldKeyChangesAPrice(before: Deal, via: str, after: Deal): bool =
  (after.saved != before.saved implies (before.held and (via == "charge" or via == "newMonth"))) and
  (after.used > before.used implies (via == "charge" and before.held and before.kind == Unlimited))
pure def lawAKeyNotHeldChangesNoPrice(d: Deal, cost: int): bool =
  val after = charge(d, cost)
  (cost > 0 and not(d.held) and not(d.holdsOther)) implies
    (after.charged == d.charged + cost + markupOn(cost) and after.used == d.used and after.saved == d.saved)
```

### A new month charges the plan fee at the held key's price and refills the allowance, and nothing else refills it

The workspace pays $25 per builder with no key held, nothing
under a free-usage key, and the discounted fee under a percent key. While the
organization holds another key, its fee is not counted here. Giving a key up
and redeeming it again refills nothing.
The monthly billing notice supplies the wallet's current builder count
and charges one fee on the held record, or the default record if none is
held. On every other record with prior usage
the same notice clears the allowance counters without counting another
fee. Only the monthly service may send that reset.

```quint
pure def canNewMonth(d: Deal, builders: int, by: Role): bool =
  by == Staff and builders >= 0
pure def newMonth(d: Deal, builders: int, by: Role): Deal =
  val counted = if (d.holdsOther) 0 else P::planUnits(builders)
  val fee = counted * planFee(termsOf(d), d.percent)
  { ...d, builders: builders, used: 0, pastAllowance: 0, charged: d.charged + fee, saved: d.saved + counted * planPrice - fee }
pure def canResetAllowance(d: Deal, by: Role): bool =
  by == Staff and not(d.held) and (d.used > 0 or d.pastAllowance > 0)
pure def resetAllowance(d: Deal, by: Role): Deal =
  { ...d, used: 0, pastAllowance: 0 }
pure def stepAllowanceRefillsOnlyMonthly(before: Deal, via: str, after: Deal): bool =
  (after.used < before.used or after.pastAllowance < before.pastAllowance) implies
    (via == "newMonth" or (via == "resetAllowance" and not(before.held)))
pure def stepResetLeavesTheFeeAlone(before: Deal, via: str, after: Deal): bool =
  via == "resetAllowance" implies
    (not(before.held) and after == { ...before, used: 0, pastAllowance: 0 })
pure def stepAMonthChargesThePlanFee(before: Deal, via: str, after: Deal): bool =
  val each = if (not(before.held)) planPrice else if (before.kind == Unlimited) 0 else planFee(PercentOff, before.percent)
  val counted = if (before.holdsOther) 0 else after.builders
  val fee = counted * each
  via == "newMonth" implies (after.charged == before.charged + fee and after.used == 0 and
    after.pastAllowance == 0 and after.saved == before.saved + counted * planPrice - fee)
```

### An organization can use up a free-usage key's allowance and go on at the provider's price

```quint
pure def sometimesPastTheAllowance(d: Deal): bool =
  d.held and d.kind == Unlimited and d.used == d.allowance and d.pastAllowance > 0
pure val eval_witness_sometimesPastTheAllowance =
  (("issueUnlimited", 500, 1, 30, "", Staff), ("redeem", AsIssued, Owner), ("charge", 2400, Owner))
```

### An organization can redeem a percent key and be charged less under it

```quint
pure def sometimesPercentKeyInUse(d: Deal): bool = d.held and d.kind == Percent and d.saved > 0
pure val eval_witness_sometimesPercentKeyInUse =
  (("issuePercent", 50, 1, 30, "", Staff), ("redeem", AsIssued, Owner), ("charge", 500, Owner))
```

## Story: Issue and revoke keys

> As VibeCloud staff, I want to issue a key with a clear size and number of
> uses and to revoke it later, so that a deal can end without touching
> anything already billed.

### Only staff issue a key: a percentage from 1 to 100 or a monthly allowance, with at least one use and an end date at least a day away

A percent key carries no allowance, and neither does a key not yet issued.

```quint
pure val allowanceValues = Set(0, 500, 5000)
pure val usesValues = Set(0, 1, 2, 3)
pure val daysValues = Set(0, 1, 7, 30)
pure val labelValues = Set("", "Launch week")

pure def canIssuePercent(d: Deal, percent: int, uses: int, days: int, label: str, by: Role): bool =
  by == Staff and d.status == Unissued and 1 <= percent and percent <= 100 and uses > 0 and days > 0
pure def issuePercent(d: Deal, percent: int, uses: int, days: int, label: str, by: Role): Deal =
  { ...d, kind: Percent, percent: percent, allowance: 0, status: Active, usesLeft: uses, daysLeft: days, label: label }
pure def canIssueUnlimited(d: Deal, allowance: int, uses: int, days: int, label: str, by: Role): bool =
  by == Staff and d.status == Unissued and allowance > 0 and uses > 0 and days > 0
pure def issueUnlimited(d: Deal, allowance: int, uses: int, days: int, label: str, by: Role): Deal =
  { ...d, kind: Unlimited, percent: 0, allowance: allowance, status: Active, usesLeft: uses, daysLeft: days,
    label: label }
pure def alwaysIssuedKeyIsWellFormed(d: Deal): bool =
  if (d.status == Unissued) d.allowance == 0
  else if (d.kind == Percent) (1 <= d.percent and d.percent <= 100 and d.allowance == 0)
  else d.allowance > 0
```

### Each key has its own code, matched ignoring capitals and surrounding spaces, and a label that defaults to its size

Issuing a key gives it a code of the form VC-<WORD>-<4 characters>, such as
VC-LAUNCH-7Q2K, that no other key has, so a typed code names at most one
key. Apply reads a typed code without its surrounding spaces and without
regard to capitals. Staff give the key a label, shown with it in Billing and
the Staff console. Trim surrounding spaces. A missing or blank label on a
local key shows its exact size,
such as "50% off", "$5 free usage" or "$0.99 free usage". Preserve all
cents in a fractional dollar amount. A key's code and label never change once it
is issued.

```quint
pure def matches(typed: Typed): bool = typed == AsIssued or typed == OtherCaseOrSpaces
pure def labelledBySize(d: Deal): bool = d.status != Unissued and d.label == ""

pure def lawCapitalsAndSpacesDoNotMatter(typed: Typed): bool =
  matches(OtherCaseOrSpaces) == matches(AsIssued) and matches(AsIssued) and not(matches(NotThisCode))
pure def stepALabelNeverChanges(before: Deal, after: Deal): bool =
  before.status != Unissued implies after.label == before.label
```

### A key with no uses left is exhausted and cannot be redeemed

Other organizations redeem the same key, each taking one use.

```quint
pure def canRedeemElsewhere(d: Deal): bool = d.status == Active and d.usesLeft > 0
pure def redeemElsewhere(d: Deal): Deal =
  { ...d, usesLeft: d.usesLeft - 1, status: if (d.usesLeft == 1) Exhausted else Active }
pure def alwaysUsesMatchState(d: Deal): bool =
  d.usesLeft >= 0 and (d.status == Active implies d.usesLeft > 0) and (d.status == Exhausted implies d.usesLeft == 0)
pure def sometimesExhaustedElsewhere(d: Deal): bool = d.status == Exhausted and not(d.held)
```

### Only staff revoke a key, and nobody holds a revoked or expired key

```quint
pure def live(d: Deal): bool = d.status == Active or d.status == Exhausted
pure def canRevoke(d: Deal, by: Role): bool = by == Staff and live(d)
pure def revoke(d: Deal, by: Role): Deal = { ...d, status: Revoked, held: false, shownRevoked: d.held }
pure def alwaysOnlyALiveKeyIsHeld(d: Deal): bool = d.held implies live(d)
```

### A key expires when its days run out and never sooner, and its end date never moves later

Days passing bring the end date nearer. The day it arrives the key expires
in the same step. Time does not pass for a key that is not live. No key is
live past its end date, so none can be redeemed past it. Days short of the
end date leave the key as it was with that many fewer left.

```quint
pure def canElapse(d: Deal, days: int): bool = days > 0 and live(d)
pure def elapse(d: Deal, days: int): Deal =
  val left = d.daysLeft - atMost(days, d.daysLeft)
  if (left > 0) { ...d, daysLeft: left } else { ...d, daysLeft: 0, status: Expired, held: false }
pure def alwaysALiveKeyHasDaysLeft(d: Deal): bool =
  d.daysLeft >= 0 and (live(d) implies d.daysLeft > 0) and (d.status == Expired implies d.daysLeft == 0)
pure def stepExpiresOnlyAtItsEndDate(before: Deal, via: str, after: Deal): bool =
  ((after.status == Expired and before.status != Expired) implies via == "elapse") and
  (before.status != Unissued implies after.daysLeft <= before.daysLeft)

pure def lawDaysPassingExpireAKeyOnItsEndDate(d: Deal, days: int): bool =
  val after = elapse(d, days)
  (live(d) and d.daysLeft > 0 and days > 0) implies
    (if (days < d.daysLeft) (after.status == d.status and after.held == d.held and after.daysLeft == d.daysLeft - days)
     else (after.status == Expired and after.daysLeft == 0))
pure def sometimesExpiredAfterUse(d: Deal): bool = d.status == Expired and d.saved > 0
pure val eval_witness_sometimesExpiredAfterUse =
  (("issuePercent", 50, 1, 7, "", Staff), ("redeem", AsIssued, Owner), ("charge", 500, Owner), ("elapse", 7, Owner))
```

### Revoking takes effect on the next charge, which is at list price

The organization that held the key sees, in Billing, that the key was
revoked and that its charges are at list price from the next one.

```quint
pure def alwaysDeadKeyChargesListPrice(d: Deal): bool =
  (d.status == Revoked or d.status == Expired) implies termsOf(d) == ListPrice
pure def alwaysARevokeShownIsTrue(d: Deal): bool =
  d.shownRevoked implies (d.status == Revoked and not(d.held) and termsOf(d) == ListPrice)
pure def stepTheHolderSeesARevoke(before: Deal, via: str, after: Deal): bool =
  (via == "revoke" and before.held) implies after.shownRevoked
```

### Revoking never reaches back: what was charged stays charged

Only a usage charge or a month's plan fee changes what the organization has
been charged, and only upwards. What a key took off is never added back.

```quint
pure def stepRevokingNeverReachesBack(before: Deal, via: str, after: Deal): bool =
  after.charged >= before.charged and after.saved >= before.saved and
  ((via != "charge" and via != "newMonth") implies after.charged == before.charged)
```

### A revoked or expired key stays that way, and uses never come back

```quint
pure def stepDeadKeysStayDead(before: Deal, after: Deal): bool =
  (before.status == Revoked implies after.status == Revoked) and
  (before.status == Expired implies after.status == Expired) and
  (before.status != Unissued implies after.usesLeft <= before.usesLeft)
```

### A key can be revoked after an organization used it

```quint
pure def sometimesRevokedAfterUse(d: Deal): bool = d.status == Revoked and d.used > 0 and not(d.held)
pure val eval_witness_sometimesRevokedAfterUse =
  (("issueUnlimited", 500, 1, 30, "", Staff), ("redeem", AsIssued, Owner), ("charge", 100, Owner), ("revoke", Staff))
```

## Story: Wire and tool bindings for deal keys

> As the control plane, I want deal keys' cross-area wires and external tools
> declared beside its machine, so that staff issuance, revocation and
> organization redemption are checked against the spec.

### Deal keys declares its cross-area wires and external tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val acceptIdentitySuspendKeys: W::Wire = {
  name: "identitySuspendKeys", side: W::Accept, from: "identity",
  after: Set("suspend"), to: "keys",
  does: "suspend", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityReinstateKeys: W::Wire = {
  name: "identityReinstateKeys", side: W::Accept, from: "identity",
  after: Set("reinstate"), to: "keys",
  does: "reinstate", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingChargeKeys: W::Wire = {
  name: "billingChargeKeys", side: W::Accept, from: "billing",
  after: Set("charge"), to: "keys",
  does: "charge", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val acceptBillingNewMonthKeys: W::Wire = {
  name: "billingNewMonthKeys", side: W::Accept, from: "billing",
  after: Set("newMonth"), to: "keys",
  does: "newMonth", as: "Staff", onRefused: W::Drop, machine: reflected
}

pure val toolReadKey: T::Tool = {
  name: "readKey", fullName: "keys_readKey", does: T::Reads, as: Set(),
  needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRedeemKey: T::Tool = {
  name: "redeem", fullName: "keys_redeem", does: T::Sends("redeem"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolGiveUpKey: T::Tool = {
  name: "giveUp", fullName: "keys_giveUp", does: T::Sends("giveUp"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolIssuePercent: T::Tool = {
  name: "issuePercent", fullName: "keys_issuePercent", does: T::Sends("issuePercent"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolIssueUnlimited: T::Tool = {
  name: "issueUnlimited", fullName: "keys_issueUnlimited", does: T::Sends("issueUnlimited"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRevokeKey: T::Tool = {
  name: "revoke", fullName: "keys_revoke", does: T::Sends("revoke"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
