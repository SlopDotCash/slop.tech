# Deal keys

One deal key and what it does to one organization's prices: a percent key or
a free-usage key, issued by staff and redeemed by the organization. Money is
whole cents and time is whole days. [Billing](../billing/index.md) charges
the plan and usage at the prices this spec sets. Why: [PRD, Deal keys](../product/prd.md#deal-keys).

## Story: Redeem a key

> As the Owner or Billing member of an organization with a deal key, I want
> to redeem it and see exactly what it takes off, so that I know what we will
> pay before we use anything.

On screen, redeeming is **Apply**, behind a "Have a deal key?" link at
sign-up and in Billing, where the person types the key's code, and a
free-usage key is shown as Free usage. It is a person's step: an agent never
applies a key.

### A key is a percent key or a free-usage key, with a state, uses left and days left to its end date

The key also has the label staff gave it. The organization either holds
this key, holds some other key, or holds none, and which of these it did
when the month began. For it the model keeps how many builders it pays for,
whether this month's plan is paid and the included usage it brought, what it
used of the allowance and paid past it this month, and what it has been
charged, for usage while holding this key or none and for the plans of months
it began holding this key or none, and the key has taken off so far, the
entries applying this key added to the
organization's record, whether staff have suspended it, and whether its
Billing shows that this key was revoked while it held it. A code typed into
Apply is this key's code as issued, the same code in other capitals or with
spaces around it, or a code that is not this key's. Staff and the
organization's members act on the key, each as their role in
[identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else)
allows. The model names a free-usage key's kind `Unlimited`.

```quint
import identity as I from "../identity"
type Kind = Percent | Unlimited
type Status = Unissued | Active | Exhausted | Expired | Revoked
type Terms = ListPrice | PercentOff | Waived
type Typed = AsIssued | OtherCaseOrSpaces | NotThisCode
type Answer = Applies | NoSuchKey | WasRevoked | EndedOn | NoUsesLeft
type Began = NoKey | ThisKey | OtherKey
type Deal = {
  kind: Kind, percent: int, allowance: int, status: Status, usesLeft: int, daysLeft: int, label: str,
  held: bool, holdsOther: bool, began: Began, builders: int, planPaid: bool, included: int, used: int,
  pastAllowance: int, charged: int, saved: int, recorded: int, suspended: bool, shownRevoked: bool
}

pure val initial: Deal = {
  kind: Percent, percent: 0, allowance: 0, status: Unissued, usesLeft: 0, daysLeft: 0, label: "",
  held: false, holdsOther: false, began: NoKey, builders: 1, planPaid: false, included: 0, used: 0,
  pastAllowance: 0, charged: 0, saved: 0, recorded: 0, suspended: false, shownRevoked: false
}
```

### Without a key the plan is $15 a builder and usage is the provider's price plus 20%

The markup is rounded down to a whole cent, so $1.00 of usage costs $1.20.
A member who may manage members changes how many builders the organization
pays for, which is never fewer than none.

```quint
import prices as P from "../billing/prices"
pure val planPrice = 1500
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

pure def lawListPriceIsCostPlusTwentyPercent(cost: int, percent: int, room: int): bool =
  val paid = usagePrice(cost, ListPrice, percent, room)
  (cost > 0 implies (paid == cost + markupOn(cost) and paid * 100 <= cost * 120 and paid * 100 > cost * 120 - 100)) and
  usagePrice(100, ListPrice, percent, room) == 120 and planFee(ListPrice, percent) == 1500
pure def canChangeBuilders(d: Deal, builders: int, by: I::Role): bool =
  I::may(by, I::ManageMembers) and builders >= 0 and builders != d.builders
pure def changeBuilders(d: Deal, builders: int, by: I::Role): Deal = { ...d, builders: builders }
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

### Under a percent key the plan still includes $5 of usage a builder, and under a free-usage key the allowance takes the place of included usage

With no key held, or a percent key, each builder the plan is paid for brings
$5 of included usage, which usage spends before the balance
([Billing](../billing/index.md)). Under a free-usage key the plan brings no
included usage: the key's monthly allowance pays for usage instead. Which of
these a month's plan is priced by is the key held when the month began, as a
later rule says.

```quint
pure val includedPerBuilder = 500
pure def includedUsage(terms: Terms): int = if (terms == Waived) 0 else includedPerBuilder

pure def lawTheAllowanceTakesThePlaceOfIncludedUsage(terms: Terms): bool =
  includedUsage(ListPrice) == 500 and includedUsage(PercentOff) == includedUsage(ListPrice) and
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
pure def canRedeem(d: Deal, typed: Typed, by: I::Role): bool =
  I::may(by, I::ManageCards) and not(d.suspended) and matches(typed) and d.status == Active and d.usesLeft > 0 and
  not(d.held) and not(d.holdsOther)
pure def redeem(d: Deal, typed: Typed, by: I::Role): Deal =
  { ...d, held: true, usesLeft: d.usesLeft - 1, status: if (d.usesLeft == 1) Exhausted else Active,
    recorded: d.recorded + 1 }
pure def canTakeOther(d: Deal, by: I::Role): bool =
  I::may(by, I::ManageCards) and not(d.suspended) and not(d.held) and not(d.holdsOther)
pure def takeOther(d: Deal, by: I::Role): Deal = { ...d, holdsOther: true }
pure def canGiveUp(d: Deal, by: I::Role): bool =
  I::may(by, I::ManageCards) and not(d.suspended) and (d.held or d.holdsOther)
pure def giveUp(d: Deal, by: I::Role): Deal = { ...d, held: false, holdsOther: false }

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
pure def canRefuseApply(d: Deal, typed: Typed, by: I::Role): bool =
  I::may(by, I::ManageCards) and not(d.suspended) and answer(d, typed) != Applies and not(d.held and matches(typed))
pure def refuseApply(d: Deal, typed: Typed, by: I::Role): Deal = d

pure def lawApplyAnswersFromTheKeysState(d: Deal, typed: Typed): bool =
  val a = answer(d, typed)
  ((a == Applies) == (matches(typed) and d.status == Active and d.usesLeft > 0)) and
  (a == WasRevoked implies d.status == Revoked) and (a == EndedOn implies d.status == Expired) and
  (a == NoUsesLeft implies (d.status == Active or d.status == Exhausted)) and
  answer(d, OtherCaseOrSpaces) == answer(d, AsIssued)
pure def lawOnlyAnAnswerableKeyIsRedeemed(d: Deal, typed: Typed, by: I::Role): bool =
  canRedeem(d, typed, by) implies answer(d, typed) == Applies
pure def stepARefusedApplyChangesNothing(before: Deal, via: str, after: Deal): bool =
  via == "refuseApply" implies after == before
```

### Only an Owner or a Billing member applies a key or gives one up

Applying a key, taking another and giving one up need ManageCards, as every
step that moves money does: an Admin, a Developer, a Reviewer and staff do
none of them, and are not answered by Apply.

```quint
pure def lawOnlyOwnersAndBillingMembersApplyKeys(d: Deal, typed: Typed, by: I::Role): bool =
  (canRedeem(d, typed, by) or canTakeOther(d, by) or canGiveUp(d, by) or canRefuseApply(d, typed, by)) implies
    (by == I::Owner or by == I::Billing)
```

### While the organization is suspended, nobody applies, takes or gives up a key

Staff suspend and reinstate the organization as
[identity](../identity/index.md#only-staff-suspend-or-reinstate-an-organization)
says, and while it is suspended applying, taking and giving up a key are
refused with the rest of what changes it
([While suspended, members only read and pay](../identity/index.md#while-suspended-members-only-read-and-pay)):
Billing hides Apply and Give up. Its production stays up, so its charges go
on at the price of the key it holds and the month's plan fee at the price of
the key it held when the month began, and staff may still revoke the key, or
it may reach its end date.

```quint
pure def canSuspend(d: Deal, by: I::Role): bool = by == I::Staff and not(d.suspended)
pure def suspend(d: Deal, by: I::Role): Deal = { ...d, suspended: true }
pure def canReinstate(d: Deal, by: I::Role): bool = by == I::Staff and d.suspended
pure def reinstate(d: Deal, by: I::Role): Deal = { ...d, suspended: false }

pure def lawNoKeyMovesWhileSuspended(d: Deal, typed: Typed, by: I::Role): bool =
  d.suspended implies
    not(canRedeem(d, typed, by) or canTakeOther(d, by) or canGiveUp(d, by) or canRefuseApply(d, typed, by))
pure def stepSuspensionKeepsTheKeyHeld(before: Deal, via: str, after: Deal): bool =
  (before.suspended and before.held and after.suspended) implies
    (after.held or via == "revoke" or via == "elapse")
pure def sometimesSuspendedHoldingAKey(d: Deal): bool = d.suspended and d.held and d.saved > 0
pure val eval_witness_sometimesSuspendedHoldingAKey =
  (("issuePercent", 50, 1, 30, "", I::Staff), ("redeem", AsIssued, I::Owner), ("suspend", I::Staff),
   ("charge", 500, I::Owner))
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

A key that is not held takes nothing off a usage charge and spends no
allowance, nor anything off the plan of a month that began without it. With no key
held, a charge adds the provider's price plus the markup. While the
organization holds another key, its charges are that key's business and are
not counted here. Only a usage charge under a held key, or a plan priced by
a key held when its month began, takes anything off.

```quint
pure def keyTerms(d: Deal): Terms = if (d.kind == Percent) PercentOff else Waived
pure def termsOf(d: Deal): Terms = if (not(d.held)) ListPrice else keyTerms(d)
pure def canCharge(d: Deal, cost: int): bool = cost > 0
pure def charge(d: Deal, cost: int): Deal =
  val room = d.allowance - d.used
  val terms = termsOf(d)
  val paid = usagePrice(cost, terms, d.percent, room)
  if (d.holdsOther) d
  else { ...d, used: d.used + fromAllowance(cost, terms, room),
         pastAllowance: d.pastAllowance + (if (terms == Waived) paid else 0),
         charged: d.charged + paid, saved: d.saved + cost + markupOn(cost) - paid }

pure def alwaysAllowanceIsNeverOverspent(d: Deal): bool =
  0 <= d.used and d.used <= d.allowance and d.charged >= 0 and d.saved >= 0
pure def stepOnlyAHeldKeyChangesAPrice(before: Deal, via: str, after: Deal): bool =
  (after.saved != before.saved implies
    ((via == "charge" and before.held) or (via == "payPlan" and before.began == ThisKey and live(before)))) and
  (after.used > before.used implies (via == "charge" and before.held and before.kind == Unlimited))
pure def lawAKeyNotHeldChangesNoPrice(d: Deal, cost: int): bool =
  val after = charge(d, cost)
  (cost > 0 and not(d.held) and not(d.holdsOther)) implies
    (after.charged == d.charged + cost + markupOn(cost) and after.used == d.used and after.saved == d.saved)
```

### A month's plan is charged once, at the price of the key held when the month began, and only a new month refills the allowance

A new month refills the allowance, leaves the month's plan unpaid with no
included usage, and notes which key the organization holds as it begins.
The month's plan is charged once in the month, whenever Billing charges it:
on its first day, or when a card is added, during the trial too. It is
charged for each builder at the price of the key held when the month began:
$15 a builder with none, nothing under a free-usage key, and the discounted
fee under a percent key; and each builder brings that key's included usage.
So a key applied during a month prices the plan from the next month: a plan
charged later in that month, such as when a card is added after a sign-up
key, is still at the price the month began with, and included usage the plan
brought stays until the month ends. A key revoked or ended since the month
began no longer prices it, and the plan is then at list price, as every
charge after a revoke is. While the month began with another key held, its
plan is not counted here. Giving a key up and redeeming it again refills
nothing.

```quint
pure def planTerms(d: Deal): Terms = if (d.began == ThisKey and live(d)) keyTerms(d) else ListPrice
pure def newMonth(d: Deal): Deal =
  { ...d, used: 0, pastAllowance: 0, planPaid: false, included: 0,
    began: if (d.held) ThisKey else if (d.holdsOther) OtherKey else NoKey }
pure def canPayPlan(d: Deal): bool = not(d.planPaid) and d.builders > 0
pure def payPlan(d: Deal): Deal =
  val terms = planTerms(d)
  val counted = if (d.began == OtherKey) 0 else d.builders
  val fee = counted * planFee(terms, d.percent)
  { ...d, planPaid: true, included: counted * includedUsage(terms), charged: d.charged + fee,
    saved: d.saved + counted * planPrice - fee }

pure def alwaysIncludedUsageComesWithThePlan(d: Deal): bool =
  d.included >= 0 and (not(d.planPaid) implies d.included == 0)
pure def stepAllowanceRefillsOnlyMonthly(before: Deal, via: str, after: Deal): bool =
  after.used < before.used implies via == "newMonth"
pure def stepIncludedUsageLastsTheMonth(before: Deal, via: str, after: Deal): bool =
  after.included != before.included implies (via == "payPlan" or via == "newMonth")
pure def stepThePlanIsPricedByTheKeyHeldWhenTheMonthBegan(before: Deal, via: str, after: Deal): bool =
  val keyed = before.began == ThisKey and (before.status == Active or before.status == Exhausted)
  val each = if (not(keyed)) planPrice else if (before.kind == Unlimited) 0 else planFee(PercentOff, before.percent)
  val counted = if (before.began == OtherKey) 0 else before.builders
  val paidAtThatPrice = via == "payPlan" implies
    (not(before.planPaid) and after.planPaid and after.charged == before.charged + counted * each and
     after.included == counted * (if (keyed and before.kind == Unlimited) 0 else includedPerBuilder))
  val aMonthStartsUnpaid = via == "newMonth" implies
    (after.charged == before.charged and after.used == 0 and not(after.planPaid))
  val paidOnlyByPayingIt = (after.planPaid and not(before.planPaid)) implies via == "payPlan"
  paidAtThatPrice and aMonthStartsUnpaid and paidOnlyByPayingIt

pure def sometimesAllowanceBesideIncludedUsage(d: Deal): bool =
  d.held and d.kind == Unlimited and d.included > 0 and d.used > 0
pure val eval_witness_sometimesAllowanceBesideIncludedUsage =
  (("issueUnlimited", 500, 1, 30, "", I::Staff), ("payPlan", I::Owner), ("redeem", AsIssued, I::Owner),
   ("charge", 100, I::Owner))
pure def sometimesPlanAtAKeysPrice(d: Deal): bool =
  d.began == ThisKey and d.planPaid and d.kind == Percent and d.saved > 0
pure val eval_witness_sometimesPlanAtAKeysPrice =
  (("issuePercent", 50, 1, 30, "", I::Staff), ("redeem", AsIssued, I::Owner), ("newMonth", I::Owner),
   ("payPlan", I::Owner))
```

### An organization can use up a free-usage key's allowance and go on at the provider's price

```quint
pure def sometimesPastTheAllowance(d: Deal): bool =
  d.held and d.kind == Unlimited and d.used == d.allowance and d.pastAllowance > 0
pure val eval_witness_sometimesPastTheAllowance =
  (("issueUnlimited", 500, 1, 30, "", I::Staff), ("redeem", AsIssued, I::Owner), ("charge", 2400, I::Owner))
```

### An organization can redeem a percent key and be charged less under it

```quint
pure def sometimesPercentKeyInUse(d: Deal): bool = d.held and d.kind == Percent and d.saved > 0
pure val eval_witness_sometimesPercentKeyInUse =
  (("issuePercent", 50, 1, 30, "", I::Staff), ("redeem", AsIssued, I::Owner), ("charge", 500, I::Owner))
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

pure def canIssuePercent(d: Deal, percent: int, uses: int, days: int, label: str, by: I::Role): bool =
  by == I::Staff and d.status == Unissued and 1 <= percent and percent <= 100 and uses > 0 and days > 0
pure def issuePercent(d: Deal, percent: int, uses: int, days: int, label: str, by: I::Role): Deal =
  { ...d, kind: Percent, percent: percent, allowance: 0, status: Active, usesLeft: uses, daysLeft: days, label: label }
pure def canIssueUnlimited(d: Deal, allowance: int, uses: int, days: int, label: str, by: I::Role): bool =
  by == I::Staff and d.status == Unissued and allowance > 0 and uses > 0 and days > 0
pure def issueUnlimited(d: Deal, allowance: int, uses: int, days: int, label: str, by: I::Role): Deal =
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
the Staff console; a key issued with no label is labelled by its size, such
as "50% off" or "Free usage". A key's code and label never change once it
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
pure def canRevoke(d: Deal, by: I::Role): bool = by == I::Staff and live(d)
pure def revoke(d: Deal, by: I::Role): Deal = { ...d, status: Revoked, held: false, shownRevoked: d.held }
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
  (("issuePercent", 50, 1, 7, "", I::Staff), ("redeem", AsIssued, I::Owner), ("charge", 500, I::Owner), ("elapse", 7, I::Owner))
```

### Revoking takes effect on the next charge, which is at list price

The organization that held the key sees, in Billing, that the key was
revoked and that its charges are at list price from the next one, the
month's plan too if it is charged after the revoke.

```quint
pure def alwaysDeadKeyChargesListPrice(d: Deal): bool =
  (d.status == Revoked or d.status == Expired) implies (termsOf(d) == ListPrice and planTerms(d) == ListPrice)
pure def alwaysARevokeShownIsTrue(d: Deal): bool =
  d.shownRevoked implies
    (d.status == Revoked and not(d.held) and termsOf(d) == ListPrice and planTerms(d) == ListPrice)
pure def stepTheHolderSeesARevoke(before: Deal, via: str, after: Deal): bool =
  (via == "revoke" and before.held) implies after.shownRevoked
```

### Revoking never reaches back: what was charged stays charged

Only a usage charge or a month's plan fee changes what the organization has
been charged, and only upwards. What a key took off is never added back.

```quint
pure def stepRevokingNeverReachesBack(before: Deal, via: str, after: Deal): bool =
  after.charged >= before.charged and after.saved >= before.saved and
  ((via != "charge" and via != "payPlan") implies after.charged == before.charged)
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
  (("issueUnlimited", 500, 1, 30, "", I::Staff), ("redeem", AsIssued, I::Owner), ("charge", 100, I::Owner), ("revoke", I::Staff))
```
