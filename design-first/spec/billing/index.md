# Billing

One person's account records the plan their Stripe subscription names, the term
it runs to, the credits granted, debited and reserved, and what happens to their
published apps after a paid plan lapses. A plan belongs to a person, never
to a team or a project, and nobody pays for another person's action. Credits
are kept in half-microcredit units; the numbers are in [Plans](./prices.md). Times are
milliseconds. Why: [PRD, Plans and payments](../product/prd.md#plans-and-payments).

## Story: Choose a plan

> As a person, I want to start on Free, take a paid plan on Stripe's
> Checkout, change or cancel it, and have my points
> follow what I pay for, so that I always know what I have.

Plan and billing shows the plan, available points to two decimal places,
the next renewal and the actions to change or cancel the plan. A paid
term follows the monthly or annual Stripe subscription. Free's month
starts the day the person signs up. Access follows Stripe's active or
trialing status. Only a confirmed payment grants paid points.

### An account holds its plan, Stripe subscription, credit ledger and reservations

The account records each billing period's number, start and end and the
anchor date for Free's months. It also holds the plan that takes effect
at renewal, whether the subscription ends then or its payment is past due,
when Stripe made the latest event taken about the subscription, and the
current tier and time of its last subscription notice separately from invoices,
the time of the last failed payment on that subscription,
the Stripe customer, the plan a Checkout was started for and the page the
person comes back to from it, the Checkout session still open and the
addresses of the last Checkout and portal opened, the subscriptions the
platform must still cancel at Stripe and whether each is also refunded, when a paid plan lapsed and how many reminders followed, whether
the person's published apps are paused and which apps were, the
subscriptions that have ended, the Stripe events it has taken, whether
the person deleted their account, the one-off orders it was asked to
pay for domains, the last domain renewal it was asked to remind the
person of with the page its link opens, and the project whose build's end was last told. Each entitlement reservation
names who holds it and the month it was made in. The person sends to their
own account; provider operations reserve and settle credits on the account
of the person who pressed the button; Hosting asks for a domain's
payments, refunds and reminders on its buyer's account, and an app asks
for its owner's plan on the owner's account; Stripe's events
arrive as Stripe's; and the passing of time is the platform's.

```quint
import prices.* from "./prices"
import sizes.* from "../models/sizes"

type Party = Person | Chat | Builds | Hosting | Stripe | Platform
type PlanPair = { plan: Plan, nextPlan: Plan }
type Hold = { id: str, units: int, period: int, by: Party }
type OrderStage = Opening | Open | Paid | Refunding | Refunded | Unrefunded | Ended
type Order = {
  id: str, about: str, name: str, back: str, amount: int, renewal: bool, stage: OrderStage,
  session: str, checkout: str, payment: str
}
type Reminder = { about: str, amount: int, renews: bool, ends: int, failed: bool, page: str }
type Usage = { id: str, source: str, kind: UsageKind, reserved: int, debited: int, buyerMicro: int, request: str, pending: bool, final: bool }
type Receipt = { payment: str, paid: int, reversed: int }
type Draw = { operation: str, units: int }
type Lot = {
  payment: str, start: int, expires: int, price: int, face: int,
  units: int, drawn: int, reserved: List[Draw], topUp: bool, pendingSub: str
}
type Owed = { sub: str, refund: bool }
type Account = {
  now: int, lots: List[Lot],
  receipts: List[Receipt], version: int, granted: int, trialRemaining: int, usages: List[Usage], reconcileAt: int,
  plan: Plan, next: Plan, reportedPlan: Plan, planAt: int, subscription: str, customer: str, ending: bool, pastDue: bool, failedAt: int, heardAt: int,
  period: int, periodStarts: int, periodEnds: int, freeFrom: int, used: int, held: int, holds: List[Hold],
  asked: Plan, back: str, session: str, checkout: str, portal: str, portalPlan: Plan, owed: List[Owed],
  lapsedAt: int, reminded: int, appsPaused: bool, paused: List[str],
  ended: Set[str], taken: Set[str], closed: bool, orders: List[Order], reminder: Reminder, told: str
}

pure val noHold: Hold = { id: "", units: 0, period: -1, by: Platform }
pure val noOrder: Order = {
  id: "", about: "", name: "", back: "", amount: 0, renewal: false, stage: Ended, session: "", checkout: "", payment: ""
}
pure val noReminder: Reminder = { about: "", amount: 0, renews: false, ends: 0, failed: false, page: "" }
pure val initial: Account = {
  now: 0, lots: List(), receipts: List(), version: 3, granted: allowanceOf(Free), trialRemaining: allowanceOf(Free), usages: List(), reconcileAt: 0,
  plan: Free, next: Free, reportedPlan: Free, planAt: 0, subscription: "", customer: "", ending: false, pastDue: false, failedAt: 0, heardAt: 0,
  period: 0, periodStarts: 0, periodEnds: 0, freeFrom: 0, used: 0, held: 0, holds: List(),
  asked: Free, back: "", session: "", checkout: "", portal: "", portalPlan: Free, owed: List(),
  lapsedAt: -1, reminded: 0, appsPaused: false, paused: List(),
  ended: Set(), taken: Set(), closed: false, orders: List(), reminder: noReminder, told: ""
}

pure val day = 86400000
pure val eventIdValues = Set("evt_1", "evt_2", "evt_3")
pure val subValues = Set("sub_1", "sub_2")
pure val customerValues = Set("cus_1")
pure val planValues = plans.indices().map(i => plans.nth(i)).union(Set(P20, Builder, P100, P200))
pure val nextPlanValues = planValues
pure val pairValues = planValues.map(p => nextPlanValues.map(n => { plan: p, nextPlan: n })).flatten()
pure val startsValues = Set(0, 5184000000)
pure val endsValues = Set(2592000000, 5184000000, 7776000000)
pure val nowValues = Set(0, 2592000000, 5184000000, 7776000000, 10368000000)
pure val atValues = Set(2592000000, 5184000000)
pure val madeValues = Set(0, 1000)
pure val urlValues = Set("https://checkout.stripe.com/c/pay/cs_1")
pure val sessionValues = Set("cs_1", "cs_2")
pure val replacingValues = Set("", "cs_1")
pure val appValues = Set("org_1/prj_1", "org_1/prj_2")
pure val holdValues = Set("call_1", "call_2", "build_1")
pure val orderValues = Set("ord_1", "ord_2")
pure val aboutValues = Set("www.shop.example")
pure val nameValues = Set("shop.example")
pure val backValues = Set("", "/p/prj_1/app/domain")
pure val amountValues = Set(1200)
pure val paymentValues = Set("pi_1")
pure val projectValues = Set("prj_1", "prj_2")

pure def positive(units: int): int = if (units > 0) units else 0
pure def availableIn(lot: Lot): int =
  positive(lot.units - lot.drawn - lot.reserved.foldl(0, (n, r) => n + r.units))
pure def spendable(a: Account, lot: Lot): bool = isPaid(a.plan) and lot.pendingSub == "" and lot.start <= a.now and a.now < lot.expires
pure def withheld(a: Account): int =
  positive(a.lots.foldl(0, (n, lot) => if (spendable(a, lot)) n else n + availableIn(lot)))
pure def left(a: Account): int = a.granted - withheld(a) - a.used - a.held
pure def holding(a: Account, hold: str): bool = a.holds.some(h => h.id == hold)
pure def holdAt(a: Account, hold: str): Hold = a.holds.select(h => h.id == hold).nthOr(0, noHold)
```

### A person starts their first paid plan on Stripe's Checkout

Only a person without a subscription starts one, and only for a paid plan
on the current price list. Existing P20, Builder, P100 and P200 subscriptions can still renew.
The person names the project they came from or leaves it blank. The
platform then opens a Checkout for that plan that returns to that page, or
to Plan and billing, and keeps its session and address for the person's
browser. Starting another first closes the one still open, and opens none if
that one was paid already. A Checkout is kept only in place of the one its
opening closed, and only for the plan last asked: of two opened at once from
the same one, only the first for that plan is ever shown, so one person never
pays for two subscriptions and a chosen plan never lands on another plan's
Checkout.

```quint
pure def canStartCheckout(a: Account, plan: Plan, back: str, by: Party): bool =
  by == Person and listedPlan(plan) and isPaid(plan) and a.subscription == "" and not(a.closed)
pure def startCheckout(a: Account, plan: Plan, back: str, by: Party): Account = { ...a, asked: plan, back: back, checkout: "" }

pure def canOpened(a: Account, session: str, url: str, replacing: str, plan: Plan, by: Party): bool =
  by == Platform and isPaid(a.asked) and plan == a.asked and session != "" and url != "" and not(a.closed) and
  a.session == replacing and session != replacing
pure def opened(a: Account, session: str, url: str, replacing: str, plan: Plan, by: Party): Account = { ...a, session: session, checkout: url }

pure def lawACheckoutShownIsForThePlanAsked(a: Account, session: str, url: str, replacing: str, plan: Plan): bool =
  canOpened(a, session, url, replacing, plan, Platform) implies plan == a.asked
```

### Changing the plan or the card, cancelling and reading receipts happen in Stripe's portal

Only a person who has been a Stripe customer opens it; the platform then
opens a portal session and keeps its address for the person's browser. A requested change opens only the selected listed plan. Free is the general portal for managing cards, invoices and cancellation.

```quint
pure def canOpenPortal(a: Account, plan: Plan, by: Party): bool =
  by == Person and a.customer != "" and (plan == Free or (listedPlan(plan) and a.subscription != "" and not(a.closed)))
pure def openPortal(a: Account, plan: Plan, by: Party): Account = { ...a, portalPlan: plan, portal: "" }

pure def canPortalOpened(a: Account, url: str, plan: Plan, by: Party): bool = by == Platform and a.customer != "" and url != "" and plan == a.portalPlan
pure def portalOpened(a: Account, url: str, plan: Plan, by: Party): Account = { ...a, portal: url }
```

### A person cancels their paid plan from Plan and billing, and Stripe ends it at the end of the paid term

Cancel plan and its one confirmation ask Stripe to end the subscription at
the end of the paid term, with no visit to Stripe's page. Only a running
subscription that is not already ending is cancelled, and asking changes neither the
plan nor its credits: the plan ends when Stripe's event says so, as every
other change does.

```quint
pure def canCancelPlan(a: Account, by: Party): bool =
  by == Person and a.subscription != "" and a.customer != "" and not(a.ending) and not(a.closed)
pure def cancelPlan(a: Account, by: Party): Account = a

pure def stepCancellingLeavesThePlanToStripe(before: Account, via: str, after: Account): bool =
  via == "cancelPlan" implies
    (after.plan == before.plan and after.next == before.next and after.ending == before.ending and
     after.subscription == before.subscription and after.used == before.used and after.held == before.held)
```

### A person's plan is whatever their Stripe subscription says, and an event that matches no subscription leaves the plan as it is

A new subscription is taken only while the account has none, never one
that has ended, and starts a paid term. The first active notice keeps the
current tier, scheduled tier and cancellation status together, even when
an update arrives before creation. Points arrive only from the verified
paid invoice. Every later event must name the account's
subscription; an ending that names another is only remembered, so that
subscription is never taken. The plan is read from the subscription Stripe sent, never
from what the person asked for, and a person has a paid plan exactly while
they have a subscription. Stripe does not keep its events in order and sends
a failed one again hours later, so the account keeps when Stripe made the
latest event it took about the subscription: a change or a failed payment
made before that changes nothing.

```quint
pure def fresh(a: Account, eventId: str): bool = eventId != "" and not(a.taken.contains(eventId))
pure def matches(a: Account, sub: str): bool = sub != "" and sub == a.subscription

pure def newMonth(plan: Plan, starts: int, ends: int, a: Account): Account =
  { ...a, plan: plan, next: plan, period: a.period + 1, periodStarts: starts, periodEnds: ends, granted: a.granted + (if (plan == Free) allowanceOf(Free) - a.trialRemaining else 0), trialRemaining: if (plan == Free) allowanceOf(Free) else a.trialRemaining }
pure def inOrder(a: Account, made: int): bool = made >= a.heardAt
pure def owes(a: Account, sub: str): bool = a.owed.some(o => o.sub == sub)
pure def owing(a: Account, sub: str, refund: bool): List[Owed] =
  if (sub == "" or owes(a, sub)) a.owed else a.owed.append({ sub: sub, refund: refund })

pure def canSubscribed(a: Account, eventId: str, sub: str, customer: str, pair: PlanPair, ending: bool, starts: int, ends: int, made: int, by: Party): bool =
  by == Stripe and fresh(a, eventId) and sub != "" and a.subscription == "" and not(a.ended.contains(sub)) and
  customer != "" and isPaid(pair.plan) and isPaid(pair.nextPlan) and starts < ends
pure def subscribed(a: Account, eventId: str, sub: str, customer: str, pair: PlanPair, ending: bool, starts: int, ends: int, made: int, by: Party): Account =
  val lots = a.lots.listMap(lot => if (lot.pendingSub == sub) { ...lot, pendingSub: "" } else lot)
  { ...newMonth(pair.plan, starts, ends, a), lots: lots, subscription: sub, customer: customer, ending: ending, pastDue: false, failedAt: 0, heardAt: made,
    reportedPlan: pair.plan, planAt: made, next: pair.nextPlan,
    asked: Free, session: "", checkout: "", lapsedAt: -1, reminded: 0, appsPaused: false, taken: a.taken.union(Set(eventId)),
    owed: if (a.closed) owing(a, sub, true) else a.owed }

pure def alwaysPaidExactlyWhileSubscribed(a: Account): bool = (a.subscription != "") iff isPaid(a.plan)

pure def lawAnUnmatchedEventLeavesThePlan(a: Account, eventId: str, sub: str, pair: PlanPair, starts: int, ends: int, at: int, made: int): bool =
  not(matches(a, sub)) implies
    not(canChanged(a, eventId, sub, pair, false, made, Stripe) or canRenewed(a, eventId, sub, pair.plan, starts, ends, made, Stripe) or
        canPastDue(a, eventId, sub, ends, made, Stripe) or canLapsed(a, eventId, sub, at, ends, Stripe))

pure def lawAnEarlierEventChangesNothing(a: Account, eventId: str, sub: str, pair: PlanPair, ending: bool, ends: int, made: int): bool =
  made < a.heardAt implies not(canChanged(a, eventId, sub, pair, ending, made, Stripe) or canPastDue(a, eventId, sub, ends, made, Stripe))
```

### A larger plan changes access at once, and credits arrive only after payment

An upgrade changes access when Stripe reports it as the current subscription.
A higher price for equal monthly points also counts as an upgrade. Credits
require a paid invoice. A scheduled plan takes effect at renewal, even if it
offers more points or storage. Moving down or back to the same plan sets the
plan for the next renewal. Stripe also says whether the subscription ends
at the end of the paid term.

```quint
pure def canChanged(a: Account, eventId: str, sub: str, pair: PlanPair, ending: bool, made: int, by: Party): bool =
  by == Stripe and fresh(a, eventId) and matches(a, sub) and isPaid(pair.plan) and isPaid(pair.nextPlan) and inOrder(a, made)
pure def higherPlan(existingPlan: Plan, proposed: Plan): bool =
  val existing = allowanceOf(existingPlan)
  val offered = allowanceOf(proposed)
  offered > existing or (offered == existing and priceOf(proposed) > priceOf(existingPlan))
pure def changed(a: Account, eventId: str, sub: str, pair: PlanPair, ending: bool, made: int, by: Party): Account =
  val upgrade = pair.plan != a.plan and higherPlan(a.plan, pair.plan)
  { ...a, plan: if (upgrade) pair.plan else a.plan, reportedPlan: pair.plan, planAt: made, next: pair.nextPlan,
    ending: ending, heardAt: made, taken: a.taken.union(Set(eventId)) }
pure def lawAScheduledPlanLeavesCurrentAccess(a: Account, eventId: str, sub: str, nextPlan: Plan, ending: bool, made: int): bool =
  val after = changed(a, eventId, sub, { plan: a.plan, nextPlan: nextPlan }, ending, made, Stripe)
  after.plan == a.plan and after.next == nextPlan and after.granted == a.granted
```

### Paid invoices add credits once and unused purchased credits carry over

Each paid term follows the dates and plan on the paid Stripe line. Switching to an annual invoice mid-month can reset the term before the previous one ends. Free's first month begins the day
the person signs up and keeps what was held before it began; after that,
Free's month begins again on its own once the last one ended, and a lapsed
plan's Free month when the subscription ended. Free's months end on the
same day of the month as the day they count from, at the same time of day,
or on the last day of a shorter month. For a January 31 signup the trial
refreshes on February 28 in a common year and again on March 31. A paid term
ends when Stripe says. Renewals are ordered by the period they pay for,
so a late renewal still applies. A late invoice advances the paid dates
without undoing a newer upgrade, scheduled plan, cancellation or failed
payment. If an invoice confirms the current tier reported by Stripe, it
can activate a downgrade while preserving a switch scheduled for the
following term. For events in the same second, a matching subscription
notice determines the next plan. A period begins before it
ends. The trial balance stays between zero and the Free allowance. Refreshing the monthly trial replaces unused trial credit. Usage consumes expiring paid points first, followed by the trial balance and grandfathered cash purchases. Legacy balances never expire. Outstanding reservations survive a period boundary and provider receipts settle against their original operations.

```quint
pure def canRenewed(a: Account, eventId: str, sub: str, plan: Plan, starts: int, ends: int, made: int, by: Party): bool =
  by == Stripe and fresh(a, eventId) and matches(a, sub) and isPaid(plan) and starts >= a.periodStarts and starts < ends and ends > a.periodEnds
pure def renewed(a: Account, eventId: str, sub: str, plan: Plan, starts: int, ends: int, made: int, by: Party): Account =
  val confirms = a.reportedPlan == plan
  val keepSchedule = made < a.planAt or (made == a.planAt and confirms)
  { ...newMonth(plan, starts, ends, a), plan: if (made < a.planAt and not(confirms)) a.plan else plan,
    next: if (keepSchedule) a.next else plan, pastDue: a.pastDue and made < a.failedAt,
    heardAt: if (made > a.heardAt) made else a.heardAt,
    taken: a.taken.union(Set(eventId)) }

pure def lawALateInvoiceKeepsNewerSubscriptionTerms(a: Account, eventId: str, sub: str, plan: Plan, starts: int, ends: int, made: int): bool =
  val paid = renewed(a, eventId, sub, plan, starts, ends, made, Stripe)
  (canRenewed(a, eventId, sub, plan, starts, ends, made, Stripe) and
    (made < a.planAt or (made == a.planAt and plan == a.reportedPlan))) implies and {
    paid.periodStarts == starts, paid.periodEnds == ends, paid.ending == a.ending, paid.next == a.next,
    paid.pastDue == (a.pastDue and made < a.failedAt),
    paid.plan == (if (plan == a.reportedPlan) plan else a.plan),
  }

pure def canNewPeriod(a: Account, now: int, ends: int, by: Party): bool =
  by == Platform and a.subscription == "" and now >= a.periodEnds and ends > now and not(a.closed)
pure def newPeriod(a: Account, now: int, ends: int, by: Party): Account =
  if (a.periodEnds == 0) { ...a, periodStarts: now, periodEnds: ends, freeFrom: now } else newMonth(Free, now, ends, a)

type Civil = { y: int, m: int, d: int }
pure def civilOf(days: int): Civil =
  val z = days + 719468
  val era = z / 146097
  val doe = z - era * 146097
  val yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365
  val doy = doe - (365 * yoe + yoe / 4 - yoe / 100)
  val mp = (5 * doy + 2) / 153
  val m = if (mp < 10) mp + 3 else mp - 9
  { y: yoe + era * 400 + (if (m <= 2) 1 else 0), m: m, d: doy - (153 * mp + 2) / 5 + 1 }
pure def daysOfCivil(c: Civil): int =
  val y = if (c.m <= 2) c.y - 1 else c.y
  val era = y / 400
  val yoe = y - era * 400
  val doy = (153 * (if (c.m > 2) c.m - 3 else c.m + 9) + 2) / 5 + c.d - 1
  era * 146097 + yoe * 365 + yoe / 4 - yoe / 100 + doy - 719468
pure def daysInMonth(year: int, month: int): int =
  if (month == 2) (if ((year % 4 == 0 and year % 100 != 0) or year % 400 == 0) 29 else 28)
  else if (month == 4 or month == 6 or month == 9 or month == 11) 30 else 31
pure def onDayOf(anchor: int, year: int, month: int): int =
  val wanted = civilOf(anchor / day).d
  val longest = daysInMonth(year, month)
  daysOfCivil({ y: year, m: month, d: if (wanted < longest) wanted else longest }) * day + anchor % day
pure def monthEnd(anchor: int, now: int): int =
  val c = civilOf(now / day)
  val here = onDayOf(anchor, c.y, c.m)
  if (here > now) here else onDayOf(anchor, if (c.m == 12) c.y + 1 else c.y, if (c.m == 12) 1 else c.m + 1)
pure def afterMonths(anchor: int, months: int): int =
  val c = civilOf(anchor / day)
  val m = c.m - 1 + months
  onDayOf(anchor, c.y + m / 12, m % 12 + 1)
pure def freeMonthEnd(a: Account, now: int): int = monthEnd(if (a.periodEnds == 0) now else a.freeFrom, now)

pure def alwaysAMonthBeginsBeforeItEnds(a: Account): bool = a.periodStarts <= a.periodEnds
pure def alwaysTrialWithinAllowance(a: Account): bool =
  a.trialRemaining >= 0 and a.trialRemaining <= allowanceOf(Free)

pure def stepFreesFirstMonthKeepsWhatWasHeld(before: Account, via: str, after: Account): bool =
  (via == "newPeriod" and before.periodEnds == 0) implies
    (after.used == before.used and after.held == before.held and after.holds == before.holds)

pure def sometimesFreesSecondMonth(a: Account): bool =
  a.plan == Free and a.lapsedAt == -1 and a.period == 1 and left(a) == allowanceOf(Free)

pure val eval_witness_sometimesFreesSecondMonth = (
  ("newPeriod", 0, 2592000000, Platform),
  ("reserve", "call_1", Send, Normal, Chat), ("commit", "call_1", Chat),
  ("newPeriod", 2592000000, 5184000000, Platform)
)
```

### A failed subscription payment keeps the plan while Stripe retries

The person is told in Plan and billing and by an email whose link opens
it, to update their card. A successful retry clears the failure even if
a later plan change arrives before the receipt. A receipt that predates
the failure cannot clear it. A failure notice must identify a renewal
that ends after the paid term. It cannot reopen a paid invoice, even
when both notices have the same timestamp. When Stripe gives up,
the subscription ends and the plan lapses as a cancelled one does.

```quint
pure def canPastDue(a: Account, eventId: str, sub: str, ends: int, made: int, by: Party): bool =
  by == Stripe and fresh(a, eventId) and matches(a, sub) and inOrder(a, made) and ends > a.periodEnds
pure def pastDue(a: Account, eventId: str, sub: str, ends: int, made: int, by: Party): Account =
  { ...a, pastDue: true, failedAt: made, heardAt: made, taken: a.taken.union(Set(eventId)) }
```

### When a subscription ends, the plan lapses to Free with Free's month

A cancelled plan lasts to the end of the paid term, when Stripe ends it.
An ended subscription is never taken again, even when Stripe says it ended
before saying it began. On a closed account the ending is only recorded:
the plan is Free, outstanding usage can still settle, no Free month begins and no
reminder follows.

```quint
pure def canLapsed(a: Account, eventId: str, sub: str, at: int, ends: int, by: Party): bool =
  by == Stripe and fresh(a, eventId) and matches(a, sub) and at >= 0 and ends > at
pure def lapsed(a: Account, eventId: str, sub: str, at: int, ends: int, by: Party): Account =
  val ended = { ...a, subscription: "", ending: false, pastDue: false, failedAt: 0,
    ended: a.ended.union(Set(sub)), taken: a.taken.union(Set(eventId)) }
  if (a.closed) { ...ended, plan: Free, next: Free }
  else { ...newMonth(Free, at, ends, ended), freeFrom: at, lapsedAt: at, reminded: 0 }

pure def stepAClosedAccountBeginsNoMonthWhenItsPlanEnds(before: Account, via: str, after: Account): bool =
  (before.closed and via == "lapsed") implies
    (after.period == before.period and after.periodEnds == before.periodEnds and after.lapsedAt == before.lapsedAt)

pure def canEndedFirst(a: Account, eventId: str, sub: str, by: Party): bool =
  by == Stripe and fresh(a, eventId) and sub != "" and not(matches(a, sub)) and not(a.ended.contains(sub))
pure def endedFirst(a: Account, eventId: str, sub: str, by: Party): Account =
  { ...a, ended: a.ended.union(Set(sub)), taken: a.taken.union(Set(eventId)) }

pure def lawAnEndedSubscriptionIsNeverTakenAgain(a: Account, eventId: str, sub: str, customer: str, pair: PlanPair, ending: bool, starts: int, ends: int, made: int): bool =
  a.ended.contains(sub) implies not(canSubscribed(a, eventId, sub, customer, pair, ending, starts, ends, made, Stripe))
```

### A second subscription Stripe starts beside the one the account holds is cancelled and refunded

Should two Checkouts both be paid, Stripe starts a second subscription. It is
never taken: it is remembered as ended, and the platform cancels it at once
and refunds what was paid for it, so the person pays for one plan only.

```quint
pure def canStrayed(a: Account, eventId: str, sub: str, by: Party): bool =
  by == Stripe and fresh(a, eventId) and sub != "" and a.subscription != "" and not(matches(a, sub)) and
  not(a.ended.contains(sub))
pure def strayed(a: Account, eventId: str, sub: str, by: Party): Account =
  { ...a, owed: owing(a, sub, true), ended: a.ended.union(Set(sub)), taken: a.taken.union(Set(eventId)) }

pure def stepAStrayOrAClosedAccountsNewSubscriptionIsRefunded(before: Account, via: str, after: Account): bool =
  (via == "strayed" or (via == "subscribed" and before.closed)) implies
    after.owed.some(o => o.refund and not(before.owed.includes(o)))

pure def lawAStrayIsNeverTheAccountsSubscription(a: Account, eventId: str, sub: str): bool =
  canStrayed(a, eventId, sub, Stripe) implies (a.subscription != sub and not(a.ended.contains(sub)))
```

### A Stripe event is taken once

Stripe delivers an event again until it is answered, and the same event
taken again changes nothing. Paid credit grants record the unique Stripe payment identifier as well.

```quint
pure def isStripes(via: str): bool =
  via == "subscribed" or via == "changed" or via == "renewed" or via == "pastDue" or via == "lapsed" or via == "endedFirst" or
  via == "strayed" or via == "orderPaid" or via == "orderEnded" or via == "grantCredits" or via == "creditInvoice" or via == "adjustCredits"

pure def lawATakenEventChangesNothing(a: Account, eventId: str, sub: str, customer: str, pair: PlanPair, ending: bool, starts: int, ends: int, at: int, made: int, order: str, payment: str): bool =
  a.taken.contains(eventId) implies
    not(canSubscribed(a, eventId, sub, customer, pair, ending, starts, ends, made, Stripe) or canChanged(a, eventId, sub, pair, ending, made, Stripe) or
        canRenewed(a, eventId, sub, pair.plan, starts, ends, made, Stripe) or canPastDue(a, eventId, sub, ends, made, Stripe) or
        canLapsed(a, eventId, sub, at, ends, Stripe) or canEndedFirst(a, eventId, sub, Stripe) or
        canStrayed(a, eventId, sub, Stripe) or canOrderPaid(a, eventId, order, payment, made, Stripe) or canOrderEnded(a, eventId, order, Stripe) or
        canGrantCredits(a, eventId, 1, Stripe) or canCreditInvoice(a, eventId, sub, pair.plan, 1, starts, ends, made, Stripe) or canAdjustCredits(a, eventId, payment, 1, Stripe))

pure def stepEachStripeEventIsKept(before: Account, via: str, after: Account): bool =
  before.taken.subseteq(after.taken) and (isStripes(via) or after.taken.subseteq(before.taken))
```

### Only Stripe changes the paid plan and confirmed payments carry forward until their expiry

```quint
pure def stepOnlyStripeChangesThePlan(before: Account, via: str, after: Account): bool =
  (after.plan != before.plan implies (isStripes(via) or via == "newPeriod")) and
  (after.period != before.period implies
    (via == "subscribed" or via == "renewed" or via == "lapsed" or via == "newPeriod"))

pure def sometimesOnAPaidPlan(a: Account): bool = isPaid(a.plan) and a.subscription != "" and a.used > 0
pure def sometimesMovedUp(a: Account): bool = a.plan == P200 and a.used > 0 and a.period == 1
pure def sometimesADowngradeWaits(a: Account): bool = isPaid(a.next) and allowanceOf(a.next) < allowanceOf(a.plan)
pure def sometimesPastDue(a: Account): bool = a.pastDue and isPaid(a.plan)

pure val eval_witness_sometimesOnAPaidPlan = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P20, nextPlan: P20 }, false, 0, 2592000000, 0, Stripe),
  ("authorizeUsage", "op_1", "project_1", SurplusChat, 2000000, Platform), ("settleUsage", "op_1", "project_1", 400000, "req_1", true, Platform)
)
pure val eval_witness_sometimesMovedUp = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P20, nextPlan: P20 }, false, 0, 2592000000, 0, Stripe),
  ("authorizeUsage", "op_1", "project_1", SurplusChat, 2000000, Platform), ("settleUsage", "op_1", "project_1", 400000, "req_1", true, Platform),
  ("changed", "evt_2", "sub_1", { plan: P200, nextPlan: P200 }, false, 0, Stripe)
)
pure val eval_witness_sometimesADowngradeWaits = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P100, nextPlan: P100 }, false, 0, 2592000000, 0, Stripe),
  ("changed", "evt_2", "sub_1", { plan: P100, nextPlan: P20 }, false, 0, Stripe)
)
pure val eval_witness_sometimesPastDue = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P20, nextPlan: P20 }, false, 0, 2592000000, 0, Stripe),
  ("renewed", "evt_2", "sub_1", P20, 0, 5184000000, 0, Stripe),
  ("pastDue", "evt_3", "sub_1", 7776000000, 1000, Stripe)
)
pure val eval_witness_canOpened = (
  ("startCheckout", Pro100, "", Person),
  ("opened", "cs_1", "https://checkout.stripe.com/c/pay/cs_1", "", Pro100, Platform)
)
pure val eval_witness_canPortalOpened = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: Pro100, nextPlan: Pro100 }, false, 0, 2592000000, 0, Stripe),
  ("openPortal", Business100, Person),
  ("portalOpened", "https://checkout.stripe.com/c/pay/cs_1", Business100, Platform)
)
```

### Deleting the account cancels its subscription at once, and nothing new is held, bought or begun

Deleting a person's account
([Identity](../identity/index.md#story-delete-my-account)) closes their
account here: the platform tells Stripe to cancel the subscription now and
to expire every open Checkout, including a domain purchase or point top-up
that finishes opening after deletion. Stripe's event that the subscription
ended lapses the plan as any ending does. A closed account authorizes no new spending, opens no
Checkout, begins no Free month and is sent no reminder about apps it no
longer has; a subscription Stripe starts for it anyway is cancelled at once
and what was paid for it refunded, since the person can never use it.

```quint
pure def canCloseAccount(a: Account, by: Party): bool = by == Platform and not(a.closed)
pure def closeAccount(a: Account, by: Party): Account = { ...a, closed: true, checkout: "", owed: owing(a, a.subscription, false) }

pure def stepClosingOwesTheSubscriptionsCancel(before: Account, via: str, after: Account): bool =
  (via == "closeAccount" and before.subscription != "") implies owes(after, before.subscription)

pure def stepAClosedAccountStaysClosed(before: Account, after: Account): bool = before.closed implies after.closed

pure def stepAClosedAccountHoldsNothingNew(before: Account, after: Account): bool =
  before.closed implies (after.held <= before.held and after.holds.length() <= before.holds.length())

pure def sometimesClosedOnAPaidPlan(a: Account): bool = a.closed and a.subscription != ""

pure val eval_witness_sometimesClosedOnAPaidPlan = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P20, nextPlan: P20 }, false, 0, 2592000000, 0, Stripe),
  ("closeAccount", Platform)
)
```

### Each cancel the platform owes Stripe is tried until Stripe takes it

A cancel, and the refund that goes with it, is asked of Stripe again and
again, never more than ten minutes apart, until Stripe answers that it is
done or that the subscription is already gone, so a deleted account is never
charged again and a subscription paid by mistake is never kept. Only that
answer lets the account stop owing it. What is owed is always the account's
own subscription or one that has ended.

```quint
pure def canUndone(a: Account, sub: str, by: Party): bool = by == Platform and owes(a, sub)
pure def undone(a: Account, sub: str, by: Party): Account = { ...a, owed: a.owed.select(o => o.sub != sub) }

pure def stepOnlyStripesAnswerEndsWhatIsOwed(before: Account, via: str, after: Account): bool =
  before.owed.every(o => after.owed.includes(o)) or via == "undone"

pure def alwaysWhatIsOwedIsTheSubscriptionOrHasEnded(a: Account): bool =
  a.owed.every(o => o.sub != "" and (o.sub == a.subscription or a.ended.contains(o.sub)))

pure def leadsToEveryOwedCancelIsMade(a: Account, later: Account): bool =
  a.owed.every(o => not(later.owed.includes(o)))
pure val fair_undone = "weak"

pure val eval_witness_canUndone = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P20, nextPlan: P20 }, false, 0, 2592000000, 0, Stripe),
  ("closeAccount", Platform),
  ("undone", "sub_1", Platform)
)
```

## Story: Use credits

> As a person, I want each provider request reserved before it starts and
> settled from actual cost, including failures, cancellations and repairs.

### A send or a build checks access before its individual paid operations reserve credits

Access requires a permitted tier, a positive available balance and no pending receipt. Each individual provider request then reserves its current conservative quote before execution. A closed account, a tier Free does not allow, or a build on Free is refused before work starts. There is no fixed one-credit or three-credit generation charge or admission threshold.

```quint
pure def grants(a: Account, work: Work, modelSize: Size): bool =
  not(a.closed) and not(a.usages.some(u => u.pending)) and allowed(a.plan, work, modelSize) and left(a) > 0

pure def canReserve(a: Account, hold: str, work: Work, modelSize: Size, by: Party): bool =
  (by == Chat or by == Builds) and hold != "" and not(holding(a, hold))
pure def reserve(a: Account, hold: str, work: Work, modelSize: Size, by: Party): Account =
  if (grants(a, work, modelSize))
    { ...a, held: a.held,
      holds: a.holds.append({ id: hold, units: 0, period: a.period, by: by }) }
  else a

pure def lawFreeSendsAtMediumOnlyAndBuildsNothing(a: Account, work: Work, modelSize: Size): bool =
  (a.plan == Free and (work != Send or modelSize != Normal)) implies not(grants(a, work, modelSize))
```

### Reservations cannot exceed available credits; an unexpected actual cost is recorded as debt

```quint
pure def alwaysNeverPastThePlan(a: Account): bool =
  a.held >= 0 and a.used >= 0 and a.granted >= 0 and a.usages.every(u => u.reserved >= 0 and u.debited >= 0)
```

### Finishing work releases its entitlement hold but never refunds provider usage

Only the party that created an entitlement hold can release it. Finishing or cancelling never changes provider debits. Legacy holds release their converted reservation even after a period boundary.

```quint
pure def settling(a: Account, hold: str): int =
  val h = holdAt(a, hold)
  if (h.units <= 0) 0 else if (h.units < a.held) h.units else a.held
pure def withoutHold(hold: str, a: Account): Account = { ...a, holds: a.holds.select(h => h.id != hold) }

pure def canCommit(a: Account, hold: str, by: Party): bool = (by == Chat or by == Builds) and holding(a, hold)
pure def commit(a: Account, hold: str, by: Party): Account =
  if (holdAt(a, hold).by != by) a
  else { ...withoutHold(hold, a), held: a.held - settling(a, hold), used: a.used }

pure def canRelease(a: Account, hold: str, by: Party): bool = (by == Chat or by == Builds) and holding(a, hold)
pure def release(a: Account, hold: str, by: Party): Account =
  if (holdAt(a, hold).by != by) a
  else { ...withoutHold(hold, a), held: a.held - settling(a, hold) }

pure def stepAReleaseCostsNothing(before: Account, via: str, after: Account): bool =
  via == "release" implies (after.used == before.used and after.held <= before.held)
pure def stepOnlyFinishedWorkUsesCalls(before: Account, via: str, after: Account): bool =
  after.used > before.used implies (via == "settleUsage")
```

### A build's end is told by email to the person who started it, at the address Stripe holds for them, with a link that opens its project's App tab

A build that reaches its preview or fails is told to the person who authorized
its spending, in an email whose link opens the App tab of the build's project,
where the preview or Try again is. Only someone who has paid builds, so
Stripe holds their address; an account with no Stripe customer, or a closed
one, is told nothing. Each notification keeps its own project. Accounts
stored before this field existed start with no last project and retain
their plan and credits. A notification already queued without a project
opens the person's projects list, even if another build has since ended.

```quint
pure def canTell(a: Account, ready: bool, project: str, by: Party): bool = by == Builds and a.customer != "" and not(a.closed)
pure def tell(a: Account, ready: bool, project: str, by: Party): Account = { ...a, told: project }
```

### At zero credits sending stops, and nothing made is hidden

Running out of credits changes nothing a person made, shared or published:
only a lapsed plan's grace ending pauses published apps.

```quint
pure def lawNothingIsSentAtZero(a: Account, modelSize: Size): bool =
  left(a) <= 0 implies not(grants(a, Send, modelSize))

pure def stepOnlyALapsedGracePausesApps(before: Account, via: str, after: Account): bool =
  (after.appsPaused and not(before.appsPaused)) implies via == "graceEnded"

pure def sometimesOutOfCalls(a: Account): bool = a.plan == Free and left(a) <= 0 and a.used >= allowanceOf(Free)

pure val eval_witness_sometimesOutOfCalls = (
  ("authorizeUsage", "op_1", "project_1", SurplusChat, 20000000, Platform),
  ("settleUsage", "op_1", "project_1", 4000000, "req_1", true, Platform)
)
```

## Story: Keep published apps up after cancelling

> As a person who stopped paying, I want my published apps to keep running
> for a while, to be reminded before they pause, and to have them back when
> I take a plan again, so that my users are not cut off by surprise.

### After a paid plan lapses, a reminder goes by email at once, at 14 days left and at 3 days left

Each reminder's link opens Plan and billing, where a plan is taken again.

```quint
pure val grace = 30 * day
pure def reminderDue(a: Account): int =
  a.lapsedAt + (if (a.reminded == 0) 0 else if (a.reminded == 1) 16 * day else 27 * day)

pure def canRemind(a: Account, now: int, by: Party): bool =
  by == Platform and a.lapsedAt >= 0 and not(a.appsPaused) and not(a.closed) and a.reminded < 3 and now >= reminderDue(a)
pure def remind(a: Account, now: int, by: Party): Account = { ...a, reminded: a.reminded + 1 }

pure def alwaysAtMostThreeReminders(a: Account): bool = 0 <= a.reminded and a.reminded <= 3
```

### Published apps are paused 30 days after the paid term ends, after the three reminders, and never while a paid plan runs

They are paused, not deleted.

```quint
pure def canGraceEnded(a: Account, now: int, by: Party): bool =
  by == Platform and a.lapsedAt >= 0 and not(a.appsPaused) and not(a.closed) and a.reminded == 3 and
  a.subscription == "" and now >= a.lapsedAt + grace
pure def graceEnded(a: Account, now: int, by: Party): Account = { ...a, appsPaused: true }

pure def alwaysPausedOnlyAfterALapse(a: Account): bool =
  a.appsPaused implies (a.subscription == "" and not(isPaid(a.plan)) and a.lapsedAt >= 0 and a.reminded == 3)

pure def sometimesAppsPaused(a: Account): bool = a.appsPaused and a.paused.length() > 0

pure val eval_witness_sometimesAppsPaused = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P20, nextPlan: P20 }, false, 0, 2592000000, 0, Stripe),
  ("lapsed", "evt_2", "sub_1", 2592000000, 5184000000, Stripe),
  ("remind", 2592000000, Platform), ("remind", 5184000000, Platform), ("remind", 5184000000, Platform),
  ("graceEnded", 5184000000, Platform), ("pauseApp", "org_1/prj_1", Platform)
)
```

### The apps paused are each of the person's own published apps, and a new plan resumes the same ones

The platform pauses each app the person owns once the grace has ended,
and remembers it; a new paid plan resumes each app it remembers, and no
other.

```quint
pure def canPauseApp(a: Account, app: str, by: Party): bool =
  by == Platform and a.appsPaused and app != "" and not(a.paused.includes(app))
pure def pauseApp(a: Account, app: str, by: Party): Account = { ...a, paused: a.paused.append(app) }

pure def canResumeApp(a: Account, app: str, by: Party): bool =
  by == Platform and not(a.appsPaused) and a.paused.includes(app)
pure def resumeApp(a: Account, app: str, by: Party): Account = { ...a, paused: a.paused.select(p => p != app) }

pure def stepAppsArePausedOnlyAfterTheGrace(before: Account, via: str, after: Account): bool =
  via == "pauseApp" implies before.appsPaused

pure def sometimesResumedOnANewPlan(a: Account): bool =
  isPaid(a.plan) and a.lapsedAt == -1 and a.period == 3 and a.paused.length() == 0

pure val eval_witness_sometimesResumedOnANewPlan = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P20, nextPlan: P20 }, false, 0, 2592000000, 0, Stripe),
  ("lapsed", "evt_2", "sub_1", 2592000000, 5184000000, Stripe),
  ("remind", 2592000000, Platform), ("remind", 5184000000, Platform), ("remind", 5184000000, Platform),
  ("graceEnded", 5184000000, Platform), ("pauseApp", "org_1/prj_1", Platform),
  ("subscribed", "evt_3", "sub_2", "cus_1", { plan: P20, nextPlan: P20 }, false, 5184000000, 7776000000, 0, Stripe), ("resumeApp", "org_1/prj_1", Platform)
)
```

### Each of the person's own apps is told the plan whenever it moves, and an app that asks is told it

How much a built app keeps follows its owner's plan
([Plans](./prices.md#a-built-app-keeps-100-mib-at-each-of-its-addresses-on-free-1-gib-on-20-and-25-5-gib-on-100-and-10-gib-on-200)).
Whenever a subscription, upgrade, renewal, new month or lapse changes the
plan, billing tells every app the person owns. A new or restored app asks
for the current plan and billing sends it again to all of them. Each
answer and change uses the sending event's position in the owner's billing history,
so each app can ignore older notices even if they arrive later. Asking
changes neither the plan nor any credit.

```quint
pure def canAskPlan(a: Account, app: str, by: Party): bool = by == Hosting and app != ""
pure def askPlan(a: Account, app: str, by: Party): Account = a

pure def stepAskingForThePlanChangesNothing(before: Account, via: str, after: Account): bool =
  via == "askPlan" implies
    (after.plan == before.plan and after.next == before.next and after.granted == before.granted and
     after.used == before.used and after.held == before.held and after.trialRemaining == before.trialRemaining)
```


## Story: Settle provider usage in credits

> As a wallet owner, I want each operation bound to its authenticated source,
> charged once at actual cost and stopped when its budget runs out.

### Only verified platform operations reserve and settle credits

The existing billing account remains the single wallet for its personal
organization. A caller cannot select another wallet or forge an operation:
the runtime binds the source cell and operation id to a platform principal.
The source includes the project and, for native work, the immutable build SHA. Background jobs without an acting person use the owner of the project's personal organization; the source organization is taken from the runtime cell, never a client request. Interactive sends retain this product's existing payer: the person who pressed the button.
Run tokens do not carry billing authority. A replay cannot change its owner,
kind or source. Operations keep their ledger entry after settlement.
Entitlement holds for chat and builds have no fixed fee; each provider
attempt independently reserves and settles. Releasing an entitlement cannot
undo a usage debit. Actual spend beyond a quote is retained as debt, stopping
new work. A settlement cannot release more than the account holds or reduce
a recorded debit. A missing price leaves the entire reservation pending.
Final entries never change, even if another entry has the same identifier.
Once a minute, the platform checks pending receipts and unfinished compute
reservations with no request identifier. A lost response or a failed lookup
cannot by itself establish that the provider did no work. Only audited staff
can manually associate a missing request identifier with a verified provider
receipt. The provider supplies the cost, and a receipt can settle only its
own operation.

Reserve from the soonest expiring spendable points first. At settlement,
use that operation's own reservations even if the plan has since lapsed or
their lots have expired. Only an overrun draws on other available funds.
Unused reservations return to their original lots with the same expiry.
Then spend the trial allowance and legacy balance, in that order.

```quint
pure val operationValues = Set("op_1", "op_2")
pure val sourceValues = Set("project_1", "project_2")
pure val reserveUnitsValues = Set(1, 2000000, 20000000)
pure val requestValues = Set("", "req_1")
pure val noUsage: Usage = { id: "", source: "", kind: SurplusChat, reserved: 0, debited: 0, buyerMicro: 0, request: "", pending: false, final: true }
pure def usageAt(a: Account, operation: str): Usage = a.usages.select(u => u.id == operation).nthOr(0, noUsage)
pure def canAuthorizeUsage(a: Account, operation: str, source: str, kind: UsageKind, reserveUnits: int, by: Party): bool =
  by == Platform and operation != "" and source != "" and reserveUnits > 0 and not(a.closed) and
  usageAt(a, operation).id == "" and not(a.usages.some(u => u.pending)) and reserveUnits <= left(a)
type DrawMode = Book | Partial | Finish | Excess
type Drawing = { lots: List[Lot], remaining: int }
pure def drawIn(acc: Drawing, lot: Lot, a: Account, operation: str, mode: DrawMode): Drawing =
  val own = lot.reserved.select(r => r.operation == operation).nthOr(0, { operation: operation, units: 0 }).units
  val settlingHeld = mode == Finish or mode == Partial
  val room = if (settlingHeld) positive(own) else if (spendable(a, lot)) availableIn(lot) else 0
  val take = if (room < acc.remaining) room else acc.remaining
  val held = if (mode == Book) take else if (mode == Finish) 0 else own - take
  val others = lot.reserved.select(r => r.operation != operation)
  val reserved = if (mode == Excess) lot.reserved else if (held > 0) others.append({ operation: operation, units: held }) else others
  val charged = if (mode == Book) lot.drawn else lot.drawn + take
  { lots: acc.lots.append({ ...lot, reserved: reserved, drawn: charged }), remaining: acc.remaining - take }
pure def draw(lots: List[Lot], a: Account, operation: str, units: int, mode: DrawMode): Drawing =
  val start: Drawing = { lots: List(), remaining: positive(units) }
  lots.foldl(start, (acc, lot) => drawIn(acc, lot, a, operation, mode))
pure def authorizeUsage(a: Account, operation: str, source: str, kind: UsageKind, reserveUnits: int, by: Party): Account =
  { ...a, lots: draw(a.lots, a, operation, reserveUnits, Book).lots, held: a.held + reserveUnits, usages: a.usages.append({ ...noUsage, id: operation, source: source, kind: kind, reserved: reserveUnits, final: false }) }
pure def matchesUsage(a: Account, operation: str, source: str, buyerMicro: int, request: str): bool =
  val u = usageAt(a, operation)
  u.id != "" and u.source == source and not(u.final) and
  u.reserved >= 0 and u.reserved <= a.held and u.debited >= 0 and
  (buyerMicro == -1 or (buyerMicro >= 0 and buyerMicro >= u.buyerMicro and debitOf(u.kind, buyerMicro) >= u.debited)) and
  (u.request == "" or request == u.request)
pure def canSettleUsage(a: Account, operation: str, source: str, buyerMicro: int, request: str, final: bool, by: Party): bool =
  by == Platform and matchesUsage(a, operation, source, buyerMicro, request)
pure def settleUsage(a: Account, operation: str, source: str, buyerMicro: int, request: str, final: bool, by: Party): Account =
  val u = usageAt(a, operation)
  val debit = if (buyerMicro < 0) u.debited else debitOf(u.kind, buyerMicro)
  val delta = debit - u.debited
  val remains = if (buyerMicro < 0) u.reserved else if (final or delta >= u.reserved) 0 else u.reserved - delta
  val nextUsage = { ...u, reserved: remains, debited: debit, buyerMicro: if (buyerMicro < 0) u.buyerMicro else buyerMicro,
    request: request, pending: buyerMicro < 0, final: final and buyerMicro >= 0 }
  val own = draw(a.lots, a, operation, delta, if (nextUsage.final) Finish else Partial)
  val charged = if (own.remaining > 0) draw(own.lots, a, operation, own.remaining, Excess) else own
  val trial = positive(charged.remaining)
  { ...a, lots: charged.lots, held: a.held - u.reserved + remains, used: a.used + delta,
    trialRemaining: if (trial < a.trialRemaining) a.trialRemaining - trial else 0,
    usages: a.usages.listMap(each => if (each == u) nextUsage else each) }
pure def awaitingReceipt(a: Account): bool =
  a.usages.some(u => u.pending or (u.kind == Compute and not(u.final) and u.request == ""))
pure def canRetryUsage(a: Account, now: int, by: Party): bool =
  by == Platform and awaitingReceipt(a) and now >= a.reconcileAt
pure def retryUsage(a: Account, now: int, by: Party): Account = { ...a, reconcileAt: now + 60000 }
pure def alwaysUsageDebitsAreNonnegative(a: Account): bool = a.usages.every(u => u.debited >= 0 and u.reserved >= 0)
pure def stepSettledUsageNeverReopens(before: Account, after: Account): bool =
  before.usages.every(u => u.final implies after.usages.includes(u))
pure def lawAnUnknownCostIsNotFree(a: Account, operation: str, source: str, request: str): bool =
  canSettleUsage(a, operation, source, -1, request, true, Platform) implies
    settleUsage(a, operation, source, -1, request, true, Platform).held == a.held
```

### A verified paid invoice grants its received dollars once, including proration and top-ups

No grant comes from an unpaid invoice, checkout redirect or subscription
update. The payment id is the deduplication key even if Stripe delivers
multiple event types. Domain purchases do not grant usage credits.
Stripe refunds and disputes are checked against the current payment.
The most that can be removed is the original grant including its bonus,
even if a refund overlaps a dispute. A won dispute restores only the
amount no longer reversed. A reversal can arrive before the payment.
It waits on that receipt without changing any other payment or usage.
If previously spent credits leave a shortfall, new paid work waits.
The platform accepts only nonnegative payment and reversal totals. A
replacement can remove only that receipt's share of the wallet's grants.
Only Stripe events can change this ledger.

```quint
pure val centsValues = Set(0, 1, 2500)
pure def receiptFor(a: Account, payment: str): Receipt =
  a.receipts.select(r => r.payment == payment).nthOr(0, { payment: payment, paid: 0, reversed: 0 })
pure def availableGrant(r: Receipt): int = purchased(r.paid - r.reversed)
pure def paidShare(face: int, price: int, net: int): int =
  if (price <= 0 or net <= 0 or face <= 0) 0
  else if (net >= price) face
  else (face / price) * net + (face % price) * net / price
pure def contribution(r: Receipt, lots: List[Lot]): int =
  val rows = lots.select(lot => lot.payment == r.payment)
  if (rows.length() == 0) availableGrant(r) else positive(rows.foldl(0, (n, lot) => n + lot.units))
pure def replaceable(a: Account, payment: str): bool =
  val prior = receiptFor(a, payment)
  prior.paid >= 0 and prior.reversed >= 0 and contribution(prior, a.lots) <= a.granted
pure def keepReceipt(r: Receipt, a: Account, schedule: List[Lot]): Account =
  val lots = schedule.listMap(lot => if (lot.payment != r.payment) lot
    else { ...lot, units: paidShare(lot.face, lot.price, r.paid - r.reversed) })
  val rows = if (a.receipts.some(old => old.payment == r.payment))
    a.receipts.listMap(old => if (old.payment == r.payment) r else old)
  else a.receipts.append(r)
  { ...a, lots: lots, granted: a.granted - contribution(receiptFor(a, r.payment), a.lots) + contribution(r, lots), receipts: rows }
pure def canAdjustCredits(a: Account, eventId: str, payment: str, cents: int, by: Party): bool =
  by == Stripe and fresh(a, eventId) and eventId != payment and payment != "" and cents >= 0 and replaceable(a, payment)
pure def adjustCredits(a: Account, eventId: str, payment: str, cents: int, by: Party): Account =
  { ...keepReceipt({ payment: payment, paid: receiptFor(a, payment).paid, reversed: cents }, a, a.lots), taken: a.taken.union(Set(eventId)) }
pure def alwaysReversalsAreBoundedByPayment(a: Account): bool =
  a.receipts.every(r => r.reversed >= 0 and r.paid >= 0 and availableGrant(r) <= purchased(r.paid))
pure def canGrantCredits(a: Account, payment: str, cents: int, by: Party): bool =
  by == Stripe and fresh(a, payment) and payment != "" and cents > 0 and not(a.closed) and replaceable(a, payment)
pure def grantCredits(a: Account, payment: str, cents: int, by: Party): Account =
  { ...keepReceipt({ payment: payment, paid: cents, reversed: receiptFor(a, payment).reversed }, a, a.lots), taken: a.taken.union(Set(payment)) }
```

### Paid points roll over until their original expiry and lock when the plan lapses

Only settled invoices fund a schedule. An invoice that beats its subscription webhook waits for that exact subscription. A stray subscription cannot fund another one. A monthly grant lasts through the
following month. An annual payment releases twelve allowances on the same
UTC day each month, clamped to that month's last day. They all expire one
calendar month after the annual term. A top-up expires after twelve months.
A prorated annual upgrade spreads its paid share across the remaining releases in that term. Partial payments, refunds and disputes scale the original allowance of each
affected lot by the net amount received, at most its full value.

The clock catches up on the first request or alarm past a release or expiry.
A Free account cannot spend paid points, but resubscribing unlocks unexpired
ones. Stored cash purchases never acquire an expiration date.

```quint
pure def canTickPoints(a: Account, now: int, by: Party): bool =
  by == Platform and now > a.now and a.lots.some(lot =>
    (a.now < lot.start and lot.start <= now) or (a.now < lot.expires and lot.expires <= now))
pure def tickPoints(a: Account, now: int, by: Party): Account = { ...a, now: now }

pure def dated(payment: str, cents: int, price: int, face: int, starts: int, expires: int, months: List[int], made: int, topUp: bool, pendingSub: str, a: Account): Account =
  val seed: Lot = { payment: payment, start: starts, expires: expires, price: price, face: face,
    units: 0, drawn: 0, reserved: List(), topUp: topUp, pendingSub: pendingSub }
  val added = months.listMap(m => { ...seed, start: afterMonths(starts, m) })
  val sorted = a.lots.select(lot => lot.expires <= expires).concat(added).concat(a.lots.select(lot => lot.expires > expires))
  val receipt = { payment: payment, paid: cents, reversed: receiptFor(a, payment).reversed }
  { ...keepReceipt(receipt, a, sorted), now: if (made > a.now) made else a.now, taken: a.taken.union(Set(payment)) }
pure def canCreditInvoice(a: Account, payment: str, sub: str, plan: Plan, cents: int, starts: int, ends: int, made: int, by: Party): bool =
  canGrantCredits(a, payment, cents, by) and sub != "" and (matches(a, sub) or (a.subscription == "" and not(a.ended.contains(sub)))) and
  listedPlan(plan) and isPaid(plan) and starts >= 0 and starts < ends and made >= 0
pure def creditInvoice(a: Account, payment: str, sub: str, plan: Plan, cents: int, starts: int, ends: int, made: int, by: Party): Account =
  val term = if (annualPlan(plan)) [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] else [0]
  val months = term.select(m => afterMonths(starts, m) < ends)
  val face = if (months.length() > 0) allowanceOf(plan) * term.length() / months.length() else 0
  val expires = if (annualPlan(plan)) afterMonths(ends, 1) else afterMonths(starts, 2)
  dated(payment, cents, priceOf(plan), face, starts, expires, months, made, false, if (matches(a, sub)) "" else sub, a)
pure def lawFreeNeverSpendsPaidLots(a: Account): bool =
  a.plan == Free implies a.lots.every(lot => not(spendable(a, lot)))
pure def lawOnlyCurrentReleasesCanBeUsed(a: Account): bool =
  a.lots.every(lot => spendable(a, lot) implies (lot.start <= a.now and a.now < lot.expires))
pure def lawAnInvoiceCannotBeReplayed(a: Account, payment: str, sub: str, plan: Plan, cents: int, starts: int, ends: int, made: int): bool =
  a.taken.contains(payment) implies not(canCreditInvoice(a, payment, sub, plan, cents, starts, ends, made, Stripe))
```

### Legacy balances migrate once at their remaining share of the old paid face value

An old quarter-call balance is not a number of dollars. Paid accounts retain
the unused fraction of their original monthly cash price, without a
retroactive bonus. Trial accounts retain ten credits less the fraction used.
Held legacy work retains the same proportional reservation. The version-two
marker prevents a second conversion. Version three adds a release schedule to the existing wallet without moving any legacy balances into it.

```quint
pure def legacyAllowance(p: Plan): int = if (p == P20) 1200 else if (p == P100) 8000 else if (p == P200) 20000 else 40
pure def legacyFace(p: Plan): int = if (p == Free) 10 * creditUnits else priceOf(p) * 20000
pure def legacyUnits(p: Plan, quarters: int): int = if (quarters <= 0) 0 else (quarters * legacyFace(p) + legacyAllowance(p) - 1) / legacyAllowance(p)
```

## Story: Pay for a domain

> As a person buying a domain, I want to pay for it once on Stripe's page,
> apart from my plan, have it renewed from my card at the registrar's price
> unless I switch that off, and have my money back without asking when it
> cannot be registered, so that a domain costs exactly what it says.

[Domains](../hosting/domains.md#story-buy-a-domain) asks for each payment,
refund and reminder; Billing only takes the money and says how it went.

### A domain is paid for on its own Checkout, apart from the plan

A purchase opens a one-off Checkout for the year's price, named after the
domain the person bought, which keeps the card for renewals, and collects
who registers it; a renewal is charged to that card under the same name. Only someone on a paid plan buys a domain, a renewal needs only
that they have paid Stripe before, and a closed account pays for nothing:
an order that cannot be paid ends at once and Domains is told. So does an
order Stripe could not be asked to pay, such as a renewal after the buyer
removed their card. A domain order never changes the plan, its month or its credits. A confirmed credit top-up grants its purchased balance separately.

```quint
pure def ordered(a: Account, order: str): bool = a.orders.some(o => o.id == order)
pure def orderAt(a: Account, order: str): Order = a.orders.select(o => o.id == order).nthOr(0, noOrder)
pure def withOrder(order: str, changed: Order, a: Account): Account =
  { ...a, orders: a.orders.listMap(o => if (o.id == order) changed else o) }
pure def mayOrder(a: Account, renewal: bool): bool = not(a.closed) and a.customer != "" and (renewal or isPaid(a.plan))

pure def canOpenOrder(a: Account, order: str, about: str, name: str, back: str, amount: int, renewal: bool, by: Party): bool =
  by == Hosting and order != "" and about != "" and name != "" and amount > 0 and not(ordered(a, order))
pure def openOrder(a: Account, order: str, about: str, name: str, back: str, amount: int, renewal: bool, by: Party): Account =
  { ...a, orders: a.orders.append({ id: order, about: about, name: name, back: back, amount: amount, renewal: renewal,
    stage: if (mayOrder(a, renewal)) Opening else Ended, session: "", checkout: "", payment: "" }) }

pure def canTopUp(a: Account, order: str, by: Party): bool = by == Person and not(a.closed) and order != "" and not(ordered(a, order)) and topUpCents(a.plan) > 0
pure def topUp(a: Account, order: str, by: Party): Account = { ...a, orders: a.orders.append({ ...noOrder, id: order, about: "credits", name: "50 usage points", back: "/billing", amount: topUpCents(a.plan), stage: Opening }) }

pure def canOrderOpened(a: Account, order: str, session: str, url: str, by: Party): bool =
  by == Platform and session != "" and url != "" and orderAt(a, order).stage == Opening and not(orderAt(a, order).renewal)
pure def orderOpened(a: Account, order: str, session: str, url: str, by: Party): Account =
  withOrder(order, { ...orderAt(a, order), stage: Open, session: session, checkout: url }, a)

pure def canOrderFailed(a: Account, order: str, by: Party): bool = by == Platform and orderAt(a, order).stage == Opening
pure def orderFailed(a: Account, order: str, by: Party): Account = withOrder(order, { ...orderAt(a, order), stage: Ended }, a)

pure def isOrders(via: str): bool =
  via == "openOrder" or via == "orderOpened" or via == "orderFailed" or via == "orderPaid" or via == "orderEnded" or
  via == "refund" or via == "refunded" or via == "refundRefused" or via == "remindRenewal"

pure def stepAnOrderLeavesThePlan(before: Account, via: str, after: Account): bool =
  isOrders(via) implies
    (after.plan == before.plan and after.next == before.next and after.subscription == before.subscription and
     after.period == before.period and after.used == before.used and after.held == before.held and after.holds == before.holds)
```

### Only Stripe says an order was paid or went unpaid, and a payment for an order that already ended is refunded in full

A Checkout left unpaid ends when Stripe expires it, and a renewal Stripe
cannot charge ends too; Domains is told either way. A Checkout is paid by
card only, so a completed Checkout is a cleared payment. A charge Stripe
makes after its order ended, such as one whose answer was lost while the
order gave up, goes back to the buyer without Domains being told.
If Stripe confirms payment for a pending order after the account closes,
Billing refunds it in full. A top-up grants no credits. For a domain,
Billing tells Domains the order was unsuccessful so it releases the name
or ends the renewal attempt without registering or renewing it.

```quint
pure def waitsForPayment(a: Account, order: str): bool =
  orderAt(a, order).stage == Opening or orderAt(a, order).stage == Open

pure def payable(a: Account, order: str): bool =
  waitsForPayment(a, order) and not(a.closed)
pure def creditsDue(a: Account, order: str, payment: str): bool =
  orderAt(a, order).about == "credits" and payable(a, order) and fresh(a, payment)
pure def canOrderPaid(a: Account, eventId: str, order: str, payment: str, made: int, by: Party): bool =
  by == Stripe and fresh(a, eventId) and payment != "" and ordered(a, order) and made >= 0 and
  (waitsForPayment(a, order) or orderAt(a, order).stage == Ended) and
  (creditsDue(a, order, payment) implies canGrantCredits(a, payment, orderAt(a, order).amount, Stripe))
pure def orderPaid(a: Account, eventId: str, order: str, payment: str, made: int, by: Party): Account =
  val amount = orderAt(a, order).amount
  val credited = if (not(creditsDue(a, order, payment))) a
    else if (amount == 2500) grantCredits(a, payment, amount, by)
    else dated(payment, amount, amount, topUpPoints * pointUnits, made, afterMonths(made, 12), [0], made, true, "", a)
  { ...withOrder(order, { ...orderAt(a, order), stage: if (payable(a, order)) Paid else Refunding, payment: payment }, credited),
    taken: a.taken.union(Set(eventId).union(Set(payment))) }

pure def canOrderEnded(a: Account, eventId: str, order: str, by: Party): bool =
  by == Stripe and fresh(a, eventId) and waitsForPayment(a, order)
pure def orderEnded(a: Account, eventId: str, order: str, by: Party): Account =
  { ...withOrder(order, { ...orderAt(a, order), stage: Ended }, a), taken: a.taken.union(Set(eventId)) }

pure def lawOnlyStripeSettlesAnOrder(a: Account, eventId: str, order: str, payment: str, made: int, by: Party): bool =
  (canOrderPaid(a, eventId, order, payment, made, by) or canOrderEnded(a, eventId, order, by)) implies by == Stripe
```

### A paid order is refunded in full when Domains asks, and only a paid order

The whole payment goes back; Stripe's answer that the refund was made, or
that it was made already, marks it refunded. Each order is refunded on its
own, so one Stripe refuses never holds back another; one Stripe refuses for
good is marked unrefunded, for staff to see and settle in Stripe.

```quint
pure def canRefund(a: Account, order: str, by: Party): bool = by == Hosting and orderAt(a, order).stage == Paid and orderAt(a, order).about != "credits"
pure def refund(a: Account, order: str, by: Party): Account = withOrder(order, { ...orderAt(a, order), stage: Refunding }, a)

pure def canRefunded(a: Account, order: str, by: Party): bool = by == Platform and orderAt(a, order).stage == Refunding
pure def refunded(a: Account, order: str, by: Party): Account = withOrder(order, { ...orderAt(a, order), stage: Refunded }, a)

pure def canRefundRefused(a: Account, order: str, by: Party): bool = by == Platform and orderAt(a, order).stage == Refunding
pure def refundRefused(a: Account, order: str, by: Party): Account = withOrder(order, { ...orderAt(a, order), stage: Unrefunded }, a)

pure def lawOnlyAPaidOrderIsRefunded(a: Account, order: str, by: Party): bool =
  canRefund(a, order, by) implies (by == Hosting and orderAt(a, order).stage == Paid and orderAt(a, order).about != "credits")

pure def sometimesARefundedOrder(a: Account): bool = a.orders.some(o => o.stage == Refunded) and a.used == 0

pure val eval_witness_sometimesARefundedOrder = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P20, nextPlan: P20 }, false, 0, 2592000000, 0, Stripe),
  ("openOrder", "ord_1", "www.shop.example", "shop.example", "/p/prj_1/app/domain", 1200, false, Hosting),
  ("orderOpened", "ord_1", "cs_1", "https://checkout.stripe.com/c/pay/cs_1", Platform),
  ("orderPaid", "evt_2", "ord_1", "pi_1", 0, Stripe),
  ("refund", "ord_1", Hosting),
  ("refunded", "ord_1", Platform)
)
```

### A domain's renewal reminder goes by email to its buyer, at the address Stripe holds for them, with the amount

Telling only notes the reminder as the last one asked for, and a closed
account is told nothing. A renewal that failed is told the same way: that
it did not go through, when the domain ends, and how to renew it again.
Each of the three emails, renews on, ends on and did not renew, links to
the page Hosting names: the Domain page of the project whose app the
domain is on, or, for a domain kept for its buyer on no app, their
projects, where Domain on any of their apps offers it
([Domains](../hosting/domains.md#a-bought-domain-stays-its-buyers-only-they-put-it-on-an-app-switch-its-renewal-or-move-it-out-and-taken-off-an-app-it-is-kept-for-them)).

```quint
pure def canRemindRenewal(a: Account, about: str, amount: int, renews: bool, ends: int, failed: bool, page: str, by: Party): bool =
  by == Hosting and a.customer != "" and not(a.closed)
pure def remindRenewal(a: Account, about: str, amount: int, renews: bool, ends: int, failed: bool, page: str, by: Party): Account =
  { ...a, reminder: { about: about, amount: amount, renews: renews, ends: ends, failed: failed, page: page } }

pure def sometimesAPaidOrder(a: Account): bool = a.orders.some(o => o.stage == Paid and o.renewal)

pure val eval_witness_sometimesAPaidOrder = (
  ("subscribed", "evt_1", "sub_1", "cus_1", { plan: P20, nextPlan: P20 }, false, 0, 2592000000, 0, Stripe),
  ("openOrder", "ord_2", "www.shop.example", "shop.example", "/p/prj_1/app/domain", 1200, true, Hosting),
  ("orderPaid", "evt_2", "ord_2", "pi_1", 0, Stripe)
)
```

## Story: Watch each person's margin

> As staff, I want each person's revenue for the month set against what
> their recorded calls cost, lowest margin first, so that I see a plan that
> loses money before it grows.

Why: [PRD, Staff](../product/prd.md#staff).

### Staff see each person's plan revenue against their calls' cost, lowest margin first

Revenue is the price of the plan the person paid for that month. A deleted
account adds no month to the list: the last month it paid for keeps that
plan when the plan ends, and a subscription refunded because the account was
deleted counts nothing. Cost is
every call recorded for the person that month, from when the month began
until the next one began or, for the latest, until it ends, priced by
[Plans](./prices.md#surplus-charges-25-times-actual-buyer-cost-and-infrastructure-180-times-actual-cost).
Only staff read the list.

```quint
type Margin = { revenue: int, cost: int }
pure def marginOf(m: Margin): int = m.revenue - m.cost
pure def lowestMarginFirst(a: Margin, b: Margin): bool = marginOf(a) <= marginOf(b)

pure val mValues = Set({ revenue: 0, cost: 100 }, { revenue: 2000, cost: 400 }, { revenue: 2000, cost: 2000 })
pure val m1Values = mValues
pure val m2Values = mValues

pure def lawLowestMarginFirstOrdersByMargin(m: Margin, m1: Margin, m2: Margin): bool =
  lowestMarginFirst(m, m) and
  (lowestMarginFirst(m, m1) or lowestMarginFirst(m1, m)) and
  ((lowestMarginFirst(m, m1) and lowestMarginFirst(m1, m2)) implies lowestMarginFirst(m, m2))
```

### Staff see what each app address keeps and what that costs a month, and are told what hosting cost is not measured

Each preview and published address records how much its saved data and
users take, measured by its own SQLite store, as
[Hosting](../hosting/index.md#an-address-records-how-much-it-keeps-when-that-moved-by-1-mib-a-minute-after-it-last-recorded-or-when-it-fills-or-stops-being-full-once-its-answer-has-gone-and-as-nothing-when-the-purge-empties-it)
says: when that moved by 1 MiB, a minute after it last recorded or when it
fills or stops being full, and as nothing when the purge empties it. An address
is measured first the next time something is saved there, and Cost says
so while none has been: it never says an app keeps nothing when it has
only not been measured. Cost lists those addresses, largest first, with
what each costs a month at the Durable Objects storage price of $0.20 a
GB-month, and the total of every address measured, not only those shown.
While control cannot read the record, Cost says it could not load it. It
says plainly what is not measured: the
requests, compute time and traffic built apps use, and what slop.tech's own
cells keep for each project. None of it is set against a person's margin,
which stays revenue against their calls' cost.

```quint
pure val roomCentsPerGigabyteMonth = 20
pure val gigabyte = 1000000000

pure def roomCentsAMonth(bytes: int): int = bytes * roomCentsPerGigabyteMonth / gigabyte

pure val bytesValues = Set(0, 1, 49999999, 50000000, 1000000000, 1073741824, 10000000000)
pure val moreValues = bytesValues

pure def lawMoreRoomNeverCostsLess(bytes: int, more: int): bool =
  bytes <= more implies roomCentsAMonth(bytes) <= roomCentsAMonth(more)
pure def lawEachGigabyteAMonthCosts20Cents(bytes: int): bool =
  bytes >= 0 implies roomCentsAMonth(bytes + gigabyte) == roomCentsAMonth(bytes) + roomCentsPerGigabyteMonth
```

## Story: Wire and tool bindings for billing

> As the control plane, I want billing's wires and tools declared beside
> the account, so that pausing apps, opening Checkout and the portal, cancelling
> the plan, paying for domains and reading the account are checked against the spec.

### Billing declares its cross-area wires and tools

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitBillingPauseHosting: W::Wire = {
  name: "billingPauseHosting", side: W::Emit, from: "billing",
  after: Set("pauseApp"), to: "hosting", does: "pausePublished", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val emitBillingResumeHosting: W::Wire = {
  name: "billingResumeHosting", side: W::Emit, from: "billing",
  after: Set("resumeApp"), to: "hosting", does: "resumePublished", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val emitBillingPlanHosting: W::Wire = {
  name: "billingPlanHosting", side: W::Emit, from: "billing",
  after: Set("subscribed", "changed", "renewed", "newPeriod", "lapsed", "askPlan"), to: "hosting", does: "hearPlan", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val acceptHostingAskBilling: W::Wire = {
  name: "hostingAskBilling", side: W::Accept, from: "hosting",
  after: Set("passMainChecks", "goLive", "setAudience", "publish", "goBack", "restoreRelease", "stopPublishing", "republish", "pausePublished", "resumePublished", "withdraw", "bringBack", "takeDown", "reinstate", "hearDomain"),
  to: "billing", does: "askPlan", as: "Hosting", onRefused: W::Drop, machine: reflected
}

pure val acceptChatReserveBilling: W::Wire = {
  name: "chatReserveBilling", side: W::Accept, from: "chat",
  after: Set("send", "prompt", "projectReady", "decide", "cancel", "stop", "askBack", "giveUp", "land"), to: "billing",
  does: "reserve", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val emitBillingDecideChat: W::Wire = {
  name: "billingDecideChat", side: W::Emit, from: "billing",
  after: Set("reserve"), to: "chat",
  does: "decide", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val acceptChatCommitBilling: W::Wire = {
  name: "chatCommitBilling", side: W::Accept, from: "chat",
  after: Set("land"), to: "billing",
  does: "commit", as: "Chat", onRefused: W::Drop, machine: reflected
}
pure val acceptChatReleaseBilling: W::Wire = {
  name: "chatReleaseBilling", side: W::Accept, from: "chat",
  after: Set("decide", "stop", "askBack", "giveUp", "land"), to: "billing",
  does: "release", as: "Chat", onRefused: W::Drop, machine: reflected
}

pure val acceptBuildsReserveBilling: W::Wire = {
  name: "buildsReserveBilling", side: W::Accept, from: "builds",
  after: Set("create", "update"), to: "billing",
  does: "reserve", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val emitBillingDecideBuilds: W::Wire = {
  name: "billingDecideBuilds", side: W::Emit, from: "billing",
  after: Set("reserve"), to: "builds",
  does: "decide", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val acceptBuildsCommitBilling: W::Wire = {
  name: "buildsCommitBilling", side: W::Accept, from: "builds",
  after: Set("ready", "finish"), to: "billing",
  does: "commit", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val acceptBuildsReleaseBilling: W::Wire = {
  name: "buildsReleaseBilling", side: W::Accept, from: "builds",
  after: Set("decide", "giveUp", "finish", "expire", "stop", "withdraw"), to: "billing",
  does: "release", as: "Builds", onRefused: W::Drop, machine: reflected
}
pure val acceptBuildsTellBilling: W::Wire = {
  name: "buildsTellBilling", side: W::Accept, from: "builds",
  after: Set("giveUp", "ready", "finish", "expire"), to: "billing",
  does: "tell", as: "Builds", onRefused: W::Drop, machine: reflected
}

pure val acceptHostingOrderBilling: W::Wire = {
  name: "hostingOrderBilling", side: W::Accept, from: "hosting__domains",
  after: Set("priced", "quoted"), to: "billing",
  does: "openOrder", as: "Hosting", onRefused: W::Drop, machine: reflected
}
pure val emitBillingPaidHosting: W::Wire = {
  name: "billingPaidHosting", side: W::Emit, from: "billing",
  after: Set("orderPaid"), to: "hosting__domains",
  does: "paid", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val emitBillingUnpaidHosting: W::Wire = {
  name: "billingUnpaidHosting", side: W::Emit, from: "billing",
  after: Set("openOrder", "orderEnded", "orderFailed", "orderPaid"), to: "hosting__domains",
  does: "unpaid", as: "Billing", onRefused: W::Drop, machine: reflected
}
pure val acceptHostingRefundBilling: W::Wire = {
  name: "hostingRefundBilling", side: W::Accept, from: "hosting__domains",
  after: Set("failRegistration", "failRenewal", "paid"), to: "billing",
  does: "refund", as: "Hosting", onRefused: W::Drop, machine: reflected
}
pure val acceptHostingRemindBilling: W::Wire = {
  name: "hostingRemindBilling", side: W::Accept, from: "hosting__domains",
  after: Set("quoted", "notQuoted", "unpaid", "failRenewal"), to: "billing",
  does: "remindRenewal", as: "Hosting", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentityClosedBilling: W::Wire = {
  name: "identityClosedBilling", side: W::Accept, from: "identity",
  after: Set("deleteAccount"), to: "billing",
  does: "closeAccount", as: "Platform", onRefused: W::Drop, machine: reflected
}

pure val toolReadAccount: T::Tool = {
  name: "readAccount", fullName: "billing_readAccount", does: T::Reads, as: Set(),
  needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolStartCheckout: T::Tool = {
  name: "startCheckout", fullName: "billing_startCheckout", does: T::Sends("startCheckout"),
  as: Set("Person"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolOpenPortal: T::Tool = {
  name: "openPortal", fullName: "billing_openPortal", does: T::Sends("openPortal"),
  as: Set("Person"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
pure val toolCancelPlan: T::Tool = {
  name: "cancelPlan", fullName: "billing_cancelPlan", does: T::Sends("cancelPlan"),
  as: Set("Person"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
```

### Internal billing tools accept only authenticated runtime operations

```quint
pure val toolAuthorizeUsage: T::Tool = {
  name: "authorizeUsage", fullName: "billing_authorizeUsage", does: T::Sends("authorizeUsage"),
  as: Set("Platform"), needs: "Nothing", surfaces: Set(T::Run), machine: reflected
}
pure val toolSettleUsage: T::Tool = {
  name: "settleUsage", fullName: "billing_settleUsage", does: T::Sends("settleUsage"),
  as: Set("Platform"), needs: "Nothing", surfaces: Set(T::Run), machine: reflected
}
```

### A paid plan adds 50 points through the existing Stripe checkout

Pro adds 50 points for $15 and Business adds 50 points for $30. Only
Stripe's confirmation of payment grants the points. A $25 checkout still
open from the previous catalogue retains its 37.5 permanent cash credits. The checkout belongs to that
person and order, collects no domain registration details and saves no
card for renewal. A top-up never provisions a domain.

```quint
pure val toolTopUp: T::Tool = {
  name: "topUp", fullName: "billing_topUp", does: T::Sends("topUp"),
  as: Set("Person"), needs: "Nothing", surfaces: Set(T::Web), machine: reflected
}
```
