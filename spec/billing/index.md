# Billing

One organization's wallet and one of its projects, month by month: prepaid
credits, trial credit, the plan and its included usage, the month's spend and
its caps. Stripe money is USD cents; wallet units are hundredths of a credit. A markup is rounded down to that unit; the
arithmetic is in [prices](./prices.md). Why: [PRD, Billing](../product/prd.md#billing).

## Story: Know what everything costs

> As the person paying, I want to see the provider price, markup and any
> hourly rounding so that I can check every line of my bill myself.

The page that shows this is Billing. Each line of the month's receipt shows
the provider's price, the markup, any machine rate rounding and what I pay, and a past month's invoice
is that month's receipt. Billing and the invoice reader show each verified
subscription invoice once, newest service period first. The invoice ID, service
dates, gross USD payment, refunded USD, original credit grant after reversals
and dispute status are visible to Owners, Admins, Billing members and staff.
Each later verified adjustment updates that invoice. The grant is distinct
from unspent credit. No invoice summary contains Stripe payment, subscription,
checkout or customer identifiers.

Billing shows the number of paid seats and per-builder prices only for a
confirmed legacy contract. A workspace subscription covers the team even
when the viewer cannot see checkout details. If the contract type is
unknown, show the charge without a seat count or a per-builder estimate.
A reversed payment removes its unused points. A reversal alone does not
tell the viewer whether the workspace still has paid access.

During an active Business term, an Owner, Admin or Billing member can
request a workspace report for the current or an earlier UTC calendar
month. Turning off renewal keeps reports available through the paid term.
Suspended workspaces cannot generate reports. The report groups all
metered receipts in that month by project ID and service, counting receipts
and summing actual debits, including those outside the recent list.
Reports cover model calls, runner and cloud runtime, machine time, device
time and cache storage. Each accepted reading counts once, at the time of settlement,
for the project that incurred it. The debit is the actual change in spend
after included seconds, rounding and caps. Lifetime totals without dated
readings cannot be attributed to a month. Reports do not assign costs to
people or include domain orders and other fixed fees. The invoice section uses
the service start date and reflects all verified adjustments. The member
can download both sections as spreadsheets with the same data. Switching
workspaces or losing access clears the report. On returning to the page,
the session must still match before a report can be used or downloaded.
The original invoice and the payment that first granted Business access
in the active term must both be valid. A dispute suspends access until
resolved. A reversal of a Pro to Business upgrade removes reporting,
including when the points allowance was unchanged. A reversal of a later
increase to a Business points allowance preserves the original paid
Business access.

### A wallet holds prepaid money, trial credit, the month's spend and its cap

It also holds whether the organization has been made, whether the trial was
granted, the days remaining and the free prompts and build seconds used,
the usage left in the current plan, its builders and Billing members, the paid term and the points issued
against its invoices, what it charged to the card, whether the plan is due to
be charged, whether the plan charge was
declined, variable-price markup, machine payments and machine provider
cost in thousandths of a cent, cash restricted to domain purchases,
the combined amount reserved for a domain and the restricted part of that hold,
one project's spend and cap,
whether builds are paused for everyone and for that project, whether production is up, how long it has been empty,
whether its production was deleted, whether it tops itself up, how many
automatic top-ups the card declined, a fixed fee with its quoted price, the
card on file, if any, the card the last charge to a card was made on, and how
many of its money changes were recorded in Team › Activity.

```quint
import prices.* from "./prices"
import identity as I from "../identity"
type Role = Owner | Admin | Developer | Billing | Reviewer | Outsider | Staff
type Fee = Unquoted | Quoted | Accepted | Paid
type CreditState = Spendable | Held | Forfeited
type OrgMargin = { revenue: int, providerCost: int }
pure def roleOf(by: Role): I::Role =
  if (by == Owner) I::Owner else if (by == Admin) I::Admin else if (by == Developer) I::Developer
  else if (by == Billing) I::Billing else if (by == Reviewer) I::Reviewer else if (by == Outsider) I::Outsider
  else I::Staff
type Wallet = {
  balance: int, made: bool, trialGranted: bool, trialCredit: int, trialDays: int, included: int, heldIncluded: int, builders: int, billers: int,
  freePromptsUsed: int, freeSecondsUsed: int,
  paidFor: int, paidThroughMs: int, subscriptionIssued: int, planCharged: int, planDiscount: int, planDue: bool, planDeclined: bool, spent: int, cashSpent: int, markupSpent: int, cap: int, projectSpent: int, projectCap: int,
  machinePaid: int, machineProviderMilli: int, domainCash: int, domainHold: int, domainCashHeld: int,
  buildsPaused: bool, projectPaused: bool, productionUp: bool, emptyHours: int, productionDeleted: bool,
  autoTopUp: bool, declinedTopUps: int, fee: Fee, feeCost: int, card: int, chargedCard: int, recorded: int,
  dormantNoticeSent: bool, dormantClosed: bool
}
```

### A charge is never more than the provider's price plus its markup, and is taken from trial credit first, then included usage, then the balance

Building is charged only while builds are not paused,
for the project too when the usage is its own; production only while it is
up. What an empty wallet cannot pay is not owed later. A stage already
running when its project pauses may finish
([containers](../containers/index.md#nothing-starts-for-a-stopped-project)):
the seconds its container stays busy after the pause are counted on the
container but charged nothing, here or later. Calls on the user's key
or subscription and prompts reserved as free have no usage charge.
Metered inference costs 2.5 credits per dollar of actual provider cost.
Only legacy prepaid funds can cover usage after trial and included credits.
Domain deposits never increase the service budget. While a domain order
is pending, a charge can use only the room left under the organization's
cap after reserving the price. A charge to that project also respects its
remaining project cap.

For a Building or Production charge that takes funds, send the original
provider cost to the deal preview once. The preview compares the full
quote before caps. Inference and zero debits send no preview. The wallet
and refund ledger use the actual amounts paid, independently of that
comparison.

```quint
pure def paidBalance(w: Wallet): int = w.balance + w.domainCash
pure def funds(w: Wallet): int = w.balance + w.trialCredit + w.included
pure def committed(w: Wallet): int = w.spent + w.domainHold
pure def projectCommitted(w: Wallet): int = w.projectSpent + w.domainHold
pure def budgetFor(w: Wallet, inProject: bool): int =
  val orgRoom = w.cap - committed(w)
  val room = if (inProject) atMost(orgRoom, w.projectCap - projectCommitted(w)) else orgRoom
  if (room <= 0) 0 else room
pure def heldFor(w: Wallet, meter: Meter, inProject: bool): int =
  val available = if (meter == OwnInference) 0 else funds(w)
  atMost(available, budgetFor(w, inProject))

pure def canCharge(w: Wallet, cost: int, meter: Meter, inProject: bool): bool =
  w.made and cost > 0 and (if (meter == Production) w.productionUp
                else if (inProject) not(w.projectPaused) else not(w.buildsPaused))
pure def takeUsage(taken: int, extra: int, inProject: bool, w: Wallet): Wallet =
  val fromTrial = atMost(taken, w.trialCredit)
  val fromPlan = atMost(taken - fromTrial, w.included)
  val fromBalance = taken - fromTrial - fromPlan
  val creditLeft = w.trialCredit - fromTrial
  reckoned(w.emptyHours, { ...w, trialCredit: creditLeft, trialDays: if (creditLeft == 0) 0 else w.trialDays,
    included: w.included - fromPlan, balance: w.balance - fromBalance,
    spent: w.spent + taken, cashSpent: w.cashSpent + fromBalance, markupSpent: w.markupSpent + extra,
    projectSpent: w.projectSpent + (if (inProject) taken else 0) })
pure def charge(w: Wallet, cost: int, meter: Meter, inProject: bool): Wallet =
  val shown = billLine(cost, meter, heldFor(w, meter, inProject))
  if (meter == OwnInference) w else takeUsage(shown.provider + shown.markup, shown.markup, inProject, w)

pure val pauseGraceSeconds = 600

pure def lawPausedGraceCostsNothing(w: Wallet, cost: int, inProject: bool): bool =
  ((if (inProject) w.projectPaused else w.buildsPaused) implies not(canCharge(w, cost, Building, inProject)))

pure def lawAChargeIsNeverMoreThanItsPrice(w: Wallet, cost: int, meter: Meter, inProject: bool): bool =
  funds(w) - funds(charge(w, cost, meter, inProject)) <= price(cost, meter)
pure def lawCreditAndIncludedUsageGoFirst(w: Wallet, cost: int, meter: Meter, inProject: bool): bool =
  val after = charge(w, cost, meter, inProject)
  (w.trialCredit >= 0 and w.included >= 0 and after.balance < w.balance) implies
    (after.included == 0 and after.trialCredit == 0)
```

### A machine pays its quoted hourly rate once, taking only the funds available

Each default machine reports seconds. Free build time is applied before
adding billable seconds to that project's machine meter. Its price already includes markup, so the
wallet pays in hundredths of a credit, using the same funding order as builds.
If the wallet runs out or either spending cap is reached, the rest
of that debit is forgiven. A default
machine costs one thousandth of a cent per accepted second before markup.
Provider cost includes every accepted second even when credit runs out.

```quint
pure def machineBudget(w: Wallet): int = budgetFor(w, true)
pure def payQuotedUsage(due: int, providerMilli: int, w: Wallet): Wallet =
  val paid = atMost(atMost(due, machineBudget(w)), funds(w))
  val after = takeUsage(paid, 0, true, w)
  { ...after, machinePaid: w.machinePaid + paid,
    machineProviderMilli: w.machineProviderMilli + providerMilli }
pure def canChargeMachine(w: Wallet, carry: int, seconds: int): bool =
  carry >= 0 and carry < secondsPerCent and canCharge(w, seconds, Building, true)
pure def chargeMachine(w: Wallet, carry: int, seconds: int): Wallet =
  val due = machineDue(carry, billableSeconds(w, seconds))
  val paid = payQuotedUsage(due, seconds * defaultHourlyMillicents / hourSeconds, w)
  { ...paid, freeSecondsUsed: w.freeSecondsUsed + coveredSeconds(w, seconds) }

pure def lawMachineChargeMatchesQuote(w: Wallet, carry: int, seconds: int): bool =
  val after = chargeMachine(w, carry, seconds)
  val paid = atMost(atMost(machineDue(carry, billableSeconds(w, seconds)), machineBudget(w)), funds(w))
  canChargeMachine(w, carry, seconds) implies and {
    funds(w) - funds(after) == paid,
    after.spent - w.spent <= machineBudget(w),
    after.machinePaid - w.machinePaid == paid,
    after.machineProviderMilli - w.machineProviderMilli == seconds,
    after.markupSpent == w.markupSpent,
    (w.trialCredit >= 0 and w.included >= 0 and after.balance < w.balance) implies
      (after.included == 0 and after.trialCredit == 0),
  }
pure def alwaysMachineUsageIsAccountedFor(w: Wallet): bool =
  w.machineProviderMilli >= 0 and w.machinePaid >= 0 and
  w.markupSpent * 100 <= (w.spent - w.machinePaid - w.markupSpent) * inferenceMarkupPercent
```

### Internal usage receipts debit only the new work once

Only the platform can settle paid model calls, standalone sandboxes, internal
runner work and cache storage. An immutable model receipt identifies one provider charge. Runtime
receipts report cumulative seconds for one resource. Replaying a receipt or
receiving an older reading adds nothing. Changes to its project, rate or
model usage are refused. GitHub Actions never submits a wallet receipt.
The cache gateway reports the sum of verified private bytes across all
keys for one organization, project and UTC hour. Only the first reading
for that hour counts. A retry with the same bytes has no effect even with
a new receipt ID. A different byte count for that hour is refused. Cache
uses no free build seconds. It settles at the [byte-hour rate](./prices.md#cache-keeps-fractional-byte-hour-charges-for-each-project)
within the same project and organization limits as other infrastructure.
Billing combines a project's cache receipts for each UTC settlement day
into one line showing its GB-hours, provider cost, quote and actual debit.
The monthly report counts the individual hourly readings. Cache summaries
use a separate record kind so a previous wallet reader can still decode
the original receipts after a rollback.

Each project carries fractional credit and provider cost between readings.
All accepted seconds and model calls count toward provider cost. Only time
beyond the remaining free allowance and generation without a free prompt
reservation enter the charge or its fractional carry. Retries, repairs and
recovered receipts keep the original free reservation even if a plan has
since started.
A paused or empty wallet records provider cost without debiting any funds. Unpayable usage stays forgiven after a refill. Provider costs remain
visible when only part of the quote was payable. Billing shows the monthly
totals separately from the latest 100 receipts. Each receipt retains its
date, project, model and token counts or platform and elapsed seconds,
provider cost, pre-rounding credit value and actual debit. Later price
changes leave those measurements intact. Before sending a paid generation,
record its operation key. Persist the provider identifiers, model and token
counts before looking up a missing charge. A minute sweep retries price lookup
and wallet delivery independently of Boat until acknowledgement. Once the
wallet confirms a charge, a temporary failure to clear its retry marker cannot
hide the completed reply. The sweep can replay that receipt and clear the
marker without a second debit. An ambiguous response never triggers a second
generation. Without a provider identifier,
retain the attempt for investigation and do not guess a charge.

```quint
pure val dueValues = Set(0, 1, 144)
pure val providerMilliValues = Set(0, 1, 80000)
pure def canSettleUsage(w: Wallet, due: int, providerMilli: int, seconds: int, by: Role): bool =
  w.made and by == Staff and due >= 0 and providerMilli >= 0 and seconds >= 0
pure def settleUsage(w: Wallet, due: int, providerMilli: int, seconds: int, by: Role): Wallet =
  if (w.projectPaused or w.buildsPaused or funds(w) <= 0)
    { ...w, machineProviderMilli: w.machineProviderMilli + providerMilli }
  else { ...payQuotedUsage(due, providerMilli, w), freeSecondsUsed: w.freeSecondsUsed + coveredSeconds(w, seconds) }
pure def lawSettlementStaysWithinBothCaps(w: Wallet, due: int, providerMilli: int, seconds: int, by: Role): bool =
  val after = settleUsage(w, due, providerMilli, seconds, by)
  val paid = after.spent - w.spent
  canSettleUsage(w, due, providerMilli, seconds, by) implies and {
    paid == funds(w) - funds(after),
    0 <= paid, paid <= machineBudget(w),
    paid <= due,
    (w.projectPaused or w.buildsPaused or funds(w) <= 0) implies paid == 0,
    after.machineProviderMilli == w.machineProviderMilli + providerMilli,
  }
```

### A device reading debits only its quoted price and records its provider cost

Browser and native device sessions add only eligible seconds confirmed
by the provider. Both use the same funding order as a machine and debit
at most the unused portion of the organization and project caps.
The quoted rate already includes markup. No debt or extra seconds accrue
on a refused reading.

```quint
pure def canChargeDevice(w: Wallet, browser: bool, carry: int, seconds: int): bool =
  carry >= 0 and carry < devicePeriod(browser) and canCharge(w, seconds, Building, true)
pure def chargeDevice(w: Wallet, browser: bool, carry: int, seconds: int): Wallet =
  payQuotedUsage(deviceDue(browser, carry, seconds), deviceProviderMilli(browser, carry, seconds), w)

pure def lawDeviceChargeMatchesQuote(w: Wallet, browser: bool, carry: int, seconds: int): bool =
  val after = chargeDevice(w, browser, carry, seconds)
  val paid = atMost(atMost(deviceDue(browser, carry, seconds), machineBudget(w)), funds(w))
  canChargeDevice(w, browser, carry, seconds) implies and {
    funds(w) - funds(after) == paid,
    after.spent - w.spent <= machineBudget(w),
    after.machinePaid - w.machinePaid == paid,
    after.machineProviderMilli - w.machineProviderMilli == deviceProviderMilli(browser, carry, seconds),
    after.markupSpent == w.markupSpent,
  }
```

### Inference on the user's own subscription or key is charged nothing

Only OwnInference leaves the entire wallet unchanged. A free prompt records
its provider cost without a debit. Other Surplus generation uses
MeteredInference and debits provider cost plus 150%, consuming trial credit,
included credit and paid credit in that order and respecting both caps.
Machine time and hosting remain separate.

Hosted Studio generation always uses Surplus, including requests made
through a connected CLI or agent. Connecting a client does not substitute
a personal model key or transfer an external subscription to Studio.
Work performed entirely by the external agent does not consume Slop
generation points. Show the distinction in the usage estimator and in Billing.

```quint
pure def lawOwnInferenceIsFree(w: Wallet, cost: int, inProject: bool): bool =
  charge(w, cost, OwnInference, inProject) == w
```

### The balance, the trial credit and the month's spend are never negative

```quint
pure def alwaysNothingIsNegative(w: Wallet): bool =
  w.balance >= 0 and w.domainCash >= 0 and w.trialCredit >= 0 and w.spent >= 0
```

### The month's spend grows by exactly what charges took from the wallet

Only a new month starts it again, at zero. A reservation counts as spend
in the month its registration is confirmed. Releasing it adds no spend.

```quint
pure def stepSpendIsWhatChargesTook(before: Wallet, via: str, after: Wallet): bool =
  if (via == "charge" or via == "chargeMachine" or via == "chargeDevice" or via == "settleUsage" or via == "chargeFee") after.spent - before.spent == funds(before) - funds(after)
  else if (via == "settleDomain") after.spent - before.spent == before.domainHold
  else if (via == "newMonth") after.spent == 0
  else after.spent == before.spent
```

### Each charge adds its line to the month's spend, and the month's markup is never more than 150% of the provider's price

The markup column covers variable-price lines. Machine payments are
recorded separately at the quoted rate, including hourly rounding.

```quint
pure def lawAChargeAddsItsLineToTheBill(w: Wallet, cost: int, meter: Meter, inProject: bool): bool =
  val shown = billLine(cost, meter, heldFor(w, meter, inProject))
  val after = charge(w, cost, meter, inProject)
  after.spent - w.spent == shown.provider + shown.markup and after.markupSpent - w.markupSpent == shown.markup
pure def alwaysMarkupWithinHighestMeterRate(w: Wallet): bool =
  0 <= w.markupSpent and w.markupSpent * 100 <= (w.spent - w.markupSpent) * inferenceMarkupPercent
```

### A fixed fee is charged only after its price was shown and accepted

A fee that runs whether or not anyone uses the app, such as a Postgres
database or a custom domain, is quoted apart from usage before it starts:
the quote is the provider's price for a month, and the wallet keeps it. An
accepted fee is charged that price and its markup, to the project, once a
month and only while production is up. Dropping it ends it: it must be
quoted and accepted again before it is charged again. On screen a fixed fee
is a monthly fee: it is accepted only where it starts, in Ship, and listed
in the drawer of its line of the receipt. An accepted fee waits if paying
it in full would use funds or cap space reserved for a domain.

```quint
pure def canQuoteFee(w: Wallet, cost: int): bool = w.made and w.fee == Unquoted and cost > 0
pure def quoteFee(w: Wallet, cost: int): Wallet = { ...w, fee: Quoted, feeCost: cost }
pure def canAcceptFee(w: Wallet): bool = w.fee == Quoted
pure def acceptFee(w: Wallet): Wallet = { ...w, fee: Accepted }
pure def canDropFee(w: Wallet): bool = w.fee != Unquoted
pure def dropFee(w: Wallet): Wallet = { ...w, fee: Unquoted, feeCost: 0 }
pure def canChargeFee(w: Wallet): bool =
  w.fee == Accepted and w.productionUp and
  (w.domainHold == 0 or price(w.feeCost, Production) <= heldFor(w, Production, true))
pure def chargeFee(w: Wallet): Wallet = { ...charge(w, w.feeCost, Production, true), fee: Paid }

pure def alwaysAFeeKeepsItsQuotedPrice(w: Wallet): bool = w.feeCost >= 0 and ((w.fee == Unquoted) iff (w.feeCost == 0))
pure def stepFeesAreAcceptedFirst(before: Wallet, via: str, after: Wallet): bool =
  (via == "chargeFee" implies (before.fee == Accepted and after.fee == Paid and
    after.spent - before.spent <= price(before.feeCost, Production))) and
  ((after.fee == Paid and before.fee != Paid) implies via == "chargeFee") and
  ((after.fee == Accepted and before.fee != Accepted) implies
    (before.fee == Quoted or (before.fee == Paid and via == "newMonth"))) and
  (after.feeCost != before.feeCost implies (via == "quoteFee" or via == "dropFee"))

pure def sometimesPayingAnAcceptedFee(w: Wallet): bool = w.fee == Paid and w.projectSpent > 0
```

### Each paid builder includes generation and shared infrastructure credit

A workspace subscription covers all eligible members of that workspace.
Its points come from paid invoices, scheduled monthly releases and verified
point bundles. Buying a bundle alone never activates a subscription. The
wallet holds the spendable and disputed totals separately. Each grant in
the invoice ledger has its own original amount, outstanding amount,
release date and expiration date. The wallet counts only points released
and still valid at the time of reconciliation. The issued total bounds
the sum of held and available points. A value of minus one identifies a
wallet outside this subscription schedule, including wallets created
before this schedule existed.

The home page links to Pricing without displaying a pricing section.
The public comparison offers Free trial, Pro at $25 per month and Business
at $100 per month. Annual prices are $250 and $1,000. The chosen plan and
billing interval carry through sign-in to the workspace quote. Keep the
selected interval on the estimator and on return. Open each page at the
top when following a link. For paid plans show the plan, amount and billing
period during sign-in before asking anyone to confirm payment. The public
page omits the point system, tier picker and subscription disclosures.
The separate usage estimator shows dollar-equivalent resource costs, with
the subscription payment identified separately. Comparisons of included
usage apply only to paid plans. The trial has separate limits for prompts
and build hours.
The public offers use the existing Pro 100 and Business 200 allowances.
Before the first subscription, switching between the standard plans in
Billing selects those same allowances. Keep a custom allowance when
switching plans. A newly selected offer takes precedence over an unapproved
first quote. Only a request to review the new price replaces that quote.
Billing retains the full catalog, including the $50 Business 100 tier.
Existing subscriptions and granted usage keep their original terms.
Each point funds thirty hundredths of an internal service credit. Each
workspace pays for its selected tier once, regardless of member count.
An annual term costs ten monthly payments. It releases points each month
on the UTC billing anniversary, falling on the last day of shorter months.
A same-cadence upgrade adds only the difference in monthly points.
Stripe calculates the charge from the start of the current allowance.
Monthly upgrades cost the full price difference. Annual upgrades cover
that allowance and the rest of the paid year in equal monthly shares.
For each price, Stripe rounds the amount for the remaining shares to
cents before subtracting the original price from the new one. The
proration timestamp divides the year into twelve equal intervals for
pricing only. Invoice history and point releases use the actual calendar
anniversary, including in short months. The payer must
approve Stripe's exact charge before the next allowance starts or obtain
a new quote. Downgrades and cadence changes take effect at renewal.

Monthly points expire after two billing cycles. Annual points expire one
calendar month after the paid year. Extra bundles provide 50 points for
$15 on Pro or $30 on Business and last twelve months. Spend uses trial
credit first, then the unspent grants expiring soonest, then any legacy
prepaid balance. A dispute preserves the original expiry of each affected grant.
The same invoice and release cannot fund two grants. A reversal never
restores previously spent points.

At the paid deadline, access and the wallet's included totals expire.
The ledger retains each grant's unspent remainder. Only a verified paid
term can make surviving rollover available again. Renewal, an approved
increase, a scheduled release and an expiration all reconcile the same
totals. The shell validates them against that workspace's invoice ledger
and the current deadline. Only verified payments increase the card total.
An unlock within an active term cannot start a term or extend it. A
delayed release also excludes any grants that have already expired.

Only an Owner or Billing member who confirms with a passkey can open
Stripe's hosted payment-method page for this workspace. Each approval
has one payment settings request ID. Retries within fifteen minutes
reuse that ID and Stripe session, even when the caller's own request
key includes their account identity. After that, a fresh approval is
required. Opening the page leaves the local wallet, plan, payment method
and grants unchanged.

An Owner or Billing member can include a staff-issued code on the first
quote. A discount of 1–100 percent applies for the approved number of
calendar months from the first term or indefinitely. A checkout requires
the same valid promotion, percentage and duration as the approval. An
invalid code fails the quote. An active contract retains those terms
even after the code is withdrawn from new sales. Each renewal must
match the expected promotion and exact discounted amount, returning
to the full fee when the offer expires. An invoice without an approved
promotion must match the full fee. Time-limited codes apply to monthly
subscriptions only. A workspace receives the full points of its offer
on each verified invoice. An upgrade charges the full difference between
the two prices after any applicable discount, and grants only the extra
points. A fully discounted invoice must show zero due, zero paid and no
payment intent. A revoked invitation with no matching checkout releases
the quote for replacement. Initial quotes and positive prorations below
50 cents cannot proceed. Only verified renewal receipts can post smaller
positive amounts.

Existing per-builder agreements keep the following legacy rules.
The plan costs $25 per builder per month before any approved promotion.
Included usage for a full month
always reflects the full seat price. Only the actual charge is revenue.
A verified fully discounted subscription invoice grants its seats with
no payment intent and no money available for refund. Any other payment
requires a real payment intent. A seat addition requires separate
approval of the exact Stripe proration and renewal price. Credits for a
partial term follow the actual prorated charge. Only a current 100%
offer can cover a zero-dollar addition. Both the preview and paid invoice
must confirm the same old and new seat counts, price, subscription and
term on two zero-dollar proration lines. This adds no credit midterm.
A missing line or unverified invoice never unlocks a seat. A seat reduction still removes the departed
members from renewal. If that puts the next charge below the minimum,
show the potential balance carry and keep the paid term intact. A deferred
charge without a payment receipt needs review and cannot grant access.

Owners, Admins and Developers
are builders. Billing members, reviewers and pending invitations are free.
Each paid builder adds 37.5 shared credits for generation and infrastructure. The workspace pays for the builders covered
by its invoice. A membership change alone leaves the paid seats and
remaining credit unchanged. Current builder and Billing counts come from
the latest verified organization roster. Its revision can advance even if
the counts stay the same. A delayed older roster cannot replace it.
Before an additional builder can generate,
an Owner or Billing member must approve the prorated price and Stripe
must confirm payment. Existing builders keep access while approval is
pending. Removing a builder stops renewal for that seat. A workspace
with no builders starts no plan.
The approval records the names, current membership identifiers, exact
charge and renewal quantity. Leaving, rejoining or moving from Billing
to a builder role requires a new grant. A paid term runs up to its
Stripe period end. At that instant its remaining included usage expires.
The next receipt starts a fresh term. A prorated addition keeps the
current deadline and grants 1.5 credits per paid dollar, rounded down to hundredths of a credit. No invoice adds credit twice.
If a refund arrived first, a new invoice adds only the unreversed part of
its grant, either available or held. The increase plus the verified reversal
equals the full grant. A fully reversed invoice adds nothing.
If a Stripe notice does not arrive, the workspace checks the original
checkout or invoice and checks its subscription at renewal. A verified
response uses the same receipt as the notice. Retrying a check never
creates a second checkout, changes the subscription or charges a card.
A delayed renewal keeps paid access paused until Stripe confirms payment.
If a later month is paid after a missed month, only that current term
receives credit. The charge and builder count must match the renewal.
If a verified payment first arrives after its term ends, record the
approved seats for matching the next renewal and the elapsed deadline.
Only staff processing that receipt can record an elapsed term. It cannot
grant access, add credit, change spending or restart the trial.
Spending uses the oldest available invoice credit first. A verified
dispute pauses just the seats on that invoice and holds its unused
credit. Winning releases the hold only before the original term ends and
only for seats whose membership is still current. A lost dispute or a
full subscription refund removes those seats' access and the remaining
credit for this term. A partial refund needs seat review, and removes the proportional portion of
the original credit grant, capped at its unused credit. It does not identify
a seat to remove. A reversal cannot debit wallet deposits or trial funds,
return spent credit, extend a term or reinstate a removed member.
Stripe can report a reversal before it reports the original payment. Slop
keeps verified reversals by invoice and payment, and checks the captured
charge again when it receives payment. The first receipt records the gross
charge and its credit disposition together. A disputed invoice puts its
entire unused credit on hold. A lost dispute or full refund forfeits that
credit. Neither makes its seats or credit available, even briefly. A partial
refund removes proportional unused credit while leaving seats for review. Later notices for the same
invoice do not post another payment.
Slop requests removal from renewal for the seats on a disputed, lost
or fully refunded invoice, without changing the price of other seats.
A dispute win restores only the rest of the paid term. It never restarts
automatic billing. These seats stay out of further quotes for the same
membership and term. The renewal count changes only after Stripe confirms
the reduction. If a seat change is already pending, Slop reconciles the
renewal as soon as Stripe confirms or voids that change.
Only an Owner or Billing member can request a quote or approve it.
Approval requires a passkey. A quote expires after five minutes or a
roster change. Neither action spends wallet funds or grants access.
When Stripe confirms that a checkout expired or a pending invoice was
voided, the same workspace can request a fresh price. Only the matching
attempt is released. Existing paid terms and credits are unchanged.
An Owner or Billing member can turn off renewal for the entire plan with
a passkey. The confirmation names the paid term and the renewal count.
If no covered builders remain, renewal stops. A canceled subscription
keeps its remaining paid term. After both the deadline and Stripe's
confirmation of cancellation, the workspace can start a new plan.
Payment comes from the card, separately from the wallet.
Only a verified payment can activate
a paid month. A wallet top-up, an unrelated invoice, a calendar change or
a visit to a checkout return page never activates a subscription.

```quint
pure val planPrice = subscriptionCents
pure val includedPerBuilder = infrastructureCredit
pure val buildersValues = Set(0, 1, 3)
pure val billersValues = Set(0, 2)

pure def planFee(builders: int): int = planPrice * planUnits(builders)
pure def belowStripeMinimum(cents: int): bool = cents > 0 and cents < 50
pure def discountedPlanFee(builders: int, percent: int): int =
  if (percent == 0) planFee(builders) else planFee(builders) * (100 - percent) / 100
pure def invoiceBase(previousBuilders: int, paidSeats: int, amount: int): int =
  if (previousBuilders == 0) planFee(paidSeats) else amount
pure def canChangeSeats(w: Wallet, builders: int, billers: int): bool =
  w.made and builders >= 0 and billers >= 0
pure def changeSeats(w: Wallet, builders: int, billers: int): Wallet =
  { ...w, builders: builders, billers: billers }
pure val paidSeatsValues = Set(1, 2)
pure val termEndValues = Set(1, 2)
pure def planCredit(amount: int): int = amount * includedPerBuilder / planPrice
pure def planAvailable(w: Wallet): bool =
  w.made and w.builders > 0 and not(w.dormantClosed) and not(w.dormantNoticeSent)
pure def canQuotePlan(w: Wallet, by: Role): bool = movesMoney(by) and planAvailable(w)
pure def quotePlan(w: Wallet, by: Role): Wallet = w
pure def canApprovePlan(w: Wallet, by: Role): bool = movesMoney(by) and planAvailable(w)
pure def approvePlan(w: Wallet, by: Role): Wallet = w
pure def canStopRenewal(w: Wallet, by: Role): bool = movesMoney(by) and w.paidFor > 0
pure def stopRenewal(w: Wallet, by: Role): Wallet = w
pure def canReleasePlanAttempt(w: Wallet, by: Role): bool = by == Staff and w.made
pure def releasePlanAttempt(w: Wallet, by: Role): Wallet = w
pure def stepPlanApprovalAloneNeverGrantsAccess(before: Wallet, via: str, after: Wallet): bool =
  (via == "quotePlan" or via == "approvePlan" or via == "releasePlanAttempt" or via == "stopRenewal") implies after == before
pure val reversedCreditValues = Set(0, 150, 3750)
pure val discountPercentValues = Set(0, 60, 100)
pure def canPayPlan(w: Wallet, paidSeats: int, amount: int, discountPercent: int, termEnd: int, creditState: CreditState, reversedCredit: int, by: Role): bool =
  by == Staff and w.made and not(w.dormantClosed) and w.subscriptionIssued == -1 and paidSeats > 0 and
    0 <= amount and amount <= planFee(paidSeats) and 0 <= discountPercent and discountPercent <= 100 and
    (belowStripeMinimum(amount) implies w.paidFor == 0 and w.paidThroughMs > 0) and
    reversedCredit >= 0 and reversedCredit <= planCredit(invoiceBase(w.paidFor, paidSeats, amount)) and
    (amount == 0 implies discountPercent == 100 and creditState == Spendable and reversedCredit == 0) and
    (if (w.paidFor == 0) termEnd > w.paidThroughMs and amount == discountedPlanFee(paidSeats, discountPercent)
     else termEnd == w.paidThroughMs and (if (amount == 0) discountPercent == 100 else discountPercent == 0))
pure def payPlan(w: Wallet, paidSeats: int, amount: int, discountPercent: int, termEnd: int, creditState: CreditState, reversedCredit: int, by: Role): Wallet =
  val base = invoiceBase(w.paidFor, paidSeats, amount)
  val credit = planCredit(base) - reversedCredit
  reckoned(w.emptyHours, { ...w,
    included: w.included + (if (creditState == Spendable) credit else 0),
    heldIncluded: w.heldIncluded + (if (creditState == Held) credit else 0),
    paidFor: w.paidFor + paidSeats, paidThroughMs: termEnd, planCharged: w.planCharged + amount,
    planDiscount: w.planDiscount + base - amount, planDue: false, planDeclined: false })
pure def lawTheFirstReceiptPostsItsCreditExactlyOnce(w: Wallet, paidSeats: int, amount: int, discountPercent: int, termEnd: int, creditState: CreditState, reversedCredit: int, by: Role): bool = {
  val paid = payPlan(w, paidSeats, amount, discountPercent, termEnd, creditState, reversedCredit, by)
  val available = paid.included - w.included
  val held = paid.heldIncluded - w.heldIncluded
  val credit = planCredit(invoiceBase(w.paidFor, paidSeats, amount)) - reversedCredit
  canPayPlan(w, paidSeats, amount, discountPercent, termEnd, creditState, reversedCredit, by) implies
    paid.balance == w.balance and paid.trialCredit == w.trialCredit and paid.spent == w.spent and
    paid.planCharged == w.planCharged + amount and paid.paidFor == w.paidFor + paidSeats and
    (w.paidFor > 0 and amount == 0 implies discountPercent == 100 and available == 0 and held == 0) and
    (w.paidFor == 0 implies amount == discountedPlanFee(paidSeats, discountPercent) and
      (discountPercent == 0 implies amount == planPrice * paidSeats) and
      (creditState == Spendable implies available + reversedCredit == includedPerBuilder * paidSeats)) and
    (if (creditState == Spendable) available == credit and held == 0
     else if (creditState == Held) available == 0 and held == credit
     else available == 0 and held == 0)
}
pure def invoiceGross(before: Wallet, after: Wallet): int =
  after.planCharged - before.planCharged + after.planDiscount - before.planDiscount
pure val discountCentsValues = Set(0, 2500)
pure val availableValues = Set(0, 100)
pure val heldCreditValues = Set(0, 100)
pure val issuedValues = Set(0, 200)
pure def canReconcilePlan(w: Wallet, amount: int, discountCents: int, termEnd: int, available: int, heldCredit: int, issued: int, by: Role): bool =
  by == Staff and w.made and not(w.dormantClosed) and amount >= 0 and discountCents >= 0 and termEnd > 0 and
  available >= 0 and heldCredit >= 0 and available + heldCredit <= issued and
  (if (w.paidFor == 0) amount + discountCents > 0 and termEnd > w.paidThroughMs
   else w.paidFor == 1 and w.subscriptionIssued >= 0 and termEnd == w.paidThroughMs)
pure def reconcilePlan(w: Wallet, amount: int, discountCents: int, termEnd: int, available: int, heldCredit: int, issued: int, by: Role): Wallet =
  reckoned(w.emptyHours, { ...w, paidFor: 1, paidThroughMs: termEnd, subscriptionIssued: issued,
    included: available, heldIncluded: heldCredit, planCharged: w.planCharged + amount, planDiscount: w.planDiscount + discountCents, planDue: false, planDeclined: false })
pure def lawReconciliationUsesOnlyIssuedPoints(w: Wallet, amount: int, discountCents: int, termEnd: int, available: int, heldCredit: int, issued: int, by: Role): bool =
  val paid = reconcilePlan(w, amount, discountCents, termEnd, available, heldCredit, issued, by)
  canReconcilePlan(w, amount, discountCents, termEnd, available, heldCredit, issued, by) implies
    by == Staff and paid.included == available and paid.heldIncluded == heldCredit and
    paid.included + paid.heldIncluded <= paid.subscriptionIssued and paid.subscriptionIssued == issued and
    paid.planCharged == w.planCharged + amount and paid.planDiscount == w.planDiscount + discountCents and paid.paidThroughMs == termEnd and
    paid.balance == w.balance and paid.trialCredit == w.trialCredit and paid.domainHold == w.domainHold and
    paid.spent == w.spent and paid.cashSpent == w.cashSpent and paid.projectSpent == w.projectSpent and
    (amount + discountCents == 0 implies w.paidFor == 1 and paid.paidThroughMs == w.paidThroughMs and paid.planCharged == w.planCharged)
pure def canExpirePlan(w: Wallet, termEnd: int, by: Role): bool =
  by == Staff and w.paidFor > 0 and termEnd == w.paidThroughMs
pure def expirePlan(w: Wallet, termEnd: int, by: Role): Wallet =
  reckoned(w.emptyHours, { ...w, paidFor: 0, subscriptionIssued: -1, included: 0, heldIncluded: 0, planDue: true })
pure def canArchivePlan(w: Wallet, termEnd: int, by: Role): bool =
  by == Staff and w.made and not(w.dormantClosed) and w.paidFor == 0 and termEnd > 0 and termEnd >= w.paidThroughMs
pure def archivePlan(w: Wallet, termEnd: int, by: Role): Wallet =
  { ...w, paidThroughMs: termEnd, planDue: true }

pure val availableChangeValues = Set(-100, 0, 100)
pure val heldChangeValues = Set(-100, 0, 100)
pure def canAdjustPlan(w: Wallet, availableChange: int, heldChange: int, by: Role): bool =
  by == Staff and w.made and availableChange + heldChange <= 0 and
    w.included + availableChange >= 0 and w.heldIncluded + heldChange >= 0 and
    (availableChange > 0 implies availableChange + heldChange == 0)
pure def adjustPlan(w: Wallet, availableChange: int, heldChange: int, by: Role): Wallet =
  reckoned(w.emptyHours, { ...w, included: w.included + availableChange, heldIncluded: w.heldIncluded + heldChange })
pure def stepOnlyUnspentInvoiceCreditCanReturn(before: Wallet, via: str, after: Wallet): bool =
  (via == "adjustPlan" implies
    (after.included + after.heldIncluded <= before.included + before.heldIncluded and
     after.paidThroughMs == before.paidThroughMs and after.paidFor == before.paidFor and
     after.balance == before.balance and after.trialCredit == before.trialCredit and
     after.spent == before.spent and after.planCharged == before.planCharged and after.planDiscount == before.planDiscount)) and
  (after.heldIncluded > before.heldIncluded implies (via == "adjustPlan" or
    (via == "reconcilePlan" and after.included + after.heldIncluded <= after.subscriptionIssued) or
    (via == "payPlan" and after.included == before.included and
      after.heldIncluded - before.heldIncluded <= planCredit(invoiceGross(before, after)))))

pure def alwaysIncludedUsageWithinWhatWasPaidFor(w: Wallet): bool =
  w.builders >= 0 and w.billers >= 0 and w.paidFor >= 0 and w.paidThroughMs >= 0 and
  (w.paidFor > 0 implies w.paidThroughMs > 0 and not(w.planDue)) and
  0 <= w.included and 0 <= w.heldIncluded and
  (if (w.subscriptionIssued == -1) w.included + w.heldIncluded <= includedPerBuilder * w.paidFor
   else w.paidFor == 1 and w.included + w.heldIncluded <= w.subscriptionIssued)
pure def stepThePlanIsPricedPerBuilder(before: Wallet, via: str, after: Wallet): bool =
  (via == "payPlan" implies (after.balance == before.balance and after.paidFor > before.paidFor and
    after.included >= before.included and after.heldIncluded >= before.heldIncluded and
    (after.included == before.included or after.heldIncluded == before.heldIncluded) and
    after.included + after.heldIncluded - before.included - before.heldIncluded <= planCredit(invoiceGross(before, after)) and
    after.planDiscount >= before.planDiscount and after.planCharged >= before.planCharged and
    (if (before.paidFor == 0) invoiceGross(before, after) == planPrice * after.paidFor and
       after.included + after.heldIncluded <= includedPerBuilder * after.paidFor and
       after.paidThroughMs > before.paidThroughMs
     else after.paidThroughMs == before.paidThroughMs and after.planDiscount == before.planDiscount and
       (after.planCharged == before.planCharged implies after.included == before.included and after.heldIncluded == before.heldIncluded) and
       after.planCharged - before.planCharged <= planPrice * (after.paidFor - before.paidFor)))) and
  (via == "reconcilePlan" implies
    (after.paidFor == 1 and after.subscriptionIssued >= after.included + after.heldIncluded and
     after.balance == before.balance and after.spent == before.spent and
     (if (before.paidFor == 0) after.paidThroughMs > before.paidThroughMs and invoiceGross(before, after) > 0
      else after.paidThroughMs == before.paidThroughMs and after.planCharged >= before.planCharged))) and
  (via == "archivePlan" implies (after.paidThroughMs >= before.paidThroughMs and after.paidFor == 0 and
    after == { ...before, paidThroughMs: after.paidThroughMs, planDue: true })) and
  (after.paidThroughMs != before.paidThroughMs implies (via == "payPlan" or via == "reconcilePlan" or via == "archivePlan")) and
  ((after.included + after.heldIncluded > before.included + before.heldIncluded or
    after.paidFor > before.paidFor) implies (via == "payPlan" or via == "reconcilePlan")) and
  (after.paidFor < before.paidFor implies via == "expirePlan" and after.included == 0 and after.heldIncluded == 0 and after.paidFor == 0)
pure def stepThePlanIsChargedOnlyAtThreeMoments(before: Wallet, via: str, after: Wallet): bool =
  ((after.planDue and not(before.planDue)) implies
    (via == "expirePlan" or via == "archivePlan" or (via == "replaceCard" and (before.card == 0 or before.planDeclined)))) and
  ((via == "payPlan" or via == "reconcilePlan" or via == "declinePlan") implies not(after.planDue))

pure def sometimesIncludedUsageSpent(w: Wallet): bool = w.paidFor > 0 and w.included < includedPerBuilder * w.paidFor
pure def sometimesPlanPaidWithBillingMembers(w: Wallet): bool = w.paidFor > 0 and w.billers > 0
```

## Story: Never be surprised by a bill

> As the person paying, I want a monthly cap, alerts on the way to it and a
> wallet that only I or my own setting can refill, so that no bill is ever a
> surprise.

The spending meter names the month and distinguishes usage from the
monthly spending cap. During a trial its label also gives the days left
and any reported remaining trial points. The cap is never the balance.

The cap counts metered usage and settled domain registrations. Show
pending domain holds separately. A registration paid from domain deposits
uses cap space without spending any usable points. A mixed payment can
also draw on legacy wallet points. Show the wallet's share of cap spend
in points and its cash value in dollars only when the payment ledger
confirms the bonus portion. Never infer cash from a fixed conversion or
assign a registration to a month based on its approval date.

A Billing member can set a cap before the first charge or after a monthly
reset by pasting a known project ID. Show IDs for existing project budgets
without exposing project names or the project directory. Check that the
project is active or provisioning in this organization before saving.
Apply the same approval threshold to the inherited cap as to a custom one.

An Owner or Billing member can open the pending order from Billing without
leaving the wallet or starting a new purchase. Show the same receipt as
in Publish, with its current status and a copyable order ID for support.
Show the project name only with build access. Otherwise use its ID. Hide
the receipt if access ends, the hold clears or the current organization’s
orders and project holds cannot identify a single matching reservation.

When builds pause, each waiting thread shows how to resume them. An Owner
or Billing member can raise the cap, buy points or, after a declined plan
charge, use another card. Other members can send a cap increase request
to the Owners and Billing members or see who can add points or replace
the card.

While production is stopping or stopped, every screen of the organization
says so and directs the payer to replenish usage. Billing opens Stripe
Checkout for point packs and domain deposits. It shows whether a requested
refund is pending, paid or needs support review. Checkout does not save the
card. New saved-card and automatic top-ups are unavailable.

### Only an Owner or a Billing member tops up, refunds or changes a cap

Topping up, turning automatic top-up on or off and refunding need the power
to manage cards, and changing the organization's or a project's cap needs
the power to set caps; an Owner and a Billing member hold both, as
[identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else)
says, and an Admin or a Developer neither. Automatic top-ups themselves, and
the refund when an organization is purged, need no one.

```quint
pure def movesMoney(by: Role): bool = by == Owner or by == Billing
pure def setsCaps(by: Role): bool = by == Owner or by == Billing
pure def restoresProject(by: Role): bool = by == Owner or by == Admin

pure def lawRoleHelpersMatchIdentity(by: Role): bool =
  (movesMoney(by) iff I::may(roleOf(by), I::ManageCards)) and
  (setsCaps(by) iff I::may(roleOf(by), I::SetCaps)) and
  (restoresProject(by) iff I::may(roleOf(by), I::DeleteProject))

pure def lawOnlyOwnersAndBillingMembersTopUpRefundOrChangeACap(w: Wallet, amount: int, wanted: bool, cap: int, by: Role): bool =
  (canTopUp(w, amount, by) or canCreditCheckout(w, amount, 0, wanted, by) or canChooseAutoTopUp(w, wanted, by) or canRefund(w, by) or
   canChangeCap(w, cap, by) or canChangeProjectCap(w, cap, by) or canQuoteDomain(w, by) or
   canReserveDomain(w, amount, by)) implies (by == Owner or by == Billing)
```

### A top-up is at least $10

An Owner or Billing member approves a domain deposit, then pays by card
through Stripe Checkout. New cash deposits can only pay for registrations
or be refunded. They never restart production or replenish usage. To buy
more workspace points, choose a pack at the current plan's price.

The request and its passkey approval must both specify either domain
funds or a point pack with a plan and point count. If an older tab or
pending approval lists only an amount, refresh Billing and choose again
before opening Stripe Checkout.

Checkout records the purpose when Slop creates the session. An earlier
prepaid session keeps its original terms even if Stripe confirms it later.
Existing prepaid balances can still pay for usage or domains. The wallet
credits a payment once without saving the card, or returns the payment if
the wallet closed before it could be credited.

```quint
pure val minimumTopUp = 1000
pure val amountValues = Set(0, 500, 1000, 2500)
pure def addPaidBalance(amount: int, w: Wallet): Wallet =
  reckoned(0, { ...w, balance: w.balance + creditGrant(amount), recorded: w.recorded + 1 })
pure def paidIn(amount: int, w: Wallet): Wallet =
  addPaidBalance(amount, { ...w, chargedCard: w.card })
pure def canTopUp(w: Wallet, amount: int, by: Role): bool =
  movesMoney(by) and not(w.dormantClosed) and amount >= minimumTopUp and w.card > 0
pure def topUp(w: Wallet, amount: int, by: Role): Wallet = paidIn(amount, w)
pure val domainOnlyValues = Set(false, true)
pure def applyPayment(change: int, w: Wallet, domainOnly: bool): Wallet =
  reckoned(w.emptyHours, { ...w, balance: w.balance + (if (domainOnly) 0 else change),
    domainCash: w.domainCash + (if (domainOnly) change else 0), recorded: w.recorded + 1 })
pure def canCreditCheckout(w: Wallet, amount: int, reversedCredit: int, domainOnly: bool, by: Role): bool =
  movesMoney(by) and w.made and not(w.dormantClosed) and amount >= minimumTopUp and
    reversedCredit >= 0 and reversedCredit <= creditGrant(amount)
pure def creditCheckout(w: Wallet, amount: int, reversedCredit: int, domainOnly: bool, by: Role): Wallet =
  applyPayment(creditGrant(amount) - reversedCredit, w, domainOnly)
pure def lawCheckoutCreditsTheAmountPaidWithoutChangingSavedCard(w: Wallet, amount: int, reversedCredit: int, domainOnly: bool, by: Role): bool = {
  val after = creditCheckout(w, amount, reversedCredit, domainOnly, by)
  canCreditCheckout(w, amount, reversedCredit, domainOnly, by) implies
    (paidBalance(after) == paidBalance(w) + creditGrant(amount) - reversedCredit and after.card == w.card and
     (if (domainOnly) funds(after) == funds(w) and after.balance == w.balance else after.domainCash == w.domainCash) and
     after.chargedCard == w.chargedCard and movesMoney(by))
}
```

### Automatic top-up charges $25 and grants 37.5 credits below five credits, only if turned on

For legacy automatic top-ups, trial credit and included usage count toward
the threshold. The portion of a domain reservation drawn from a legacy
balance still counts until it settles. Restricted domain deposits never
count. Placing a hold alone cannot trigger a charge. Automatic top-up
requires a card on file.

```quint
pure val autoTopUpAmount = 2500
pure val autoTopUpBelow = 500
pure def canChooseAutoTopUp(w: Wallet, wanted: bool, by: Role): bool =
  movesMoney(by) and not(w.dormantClosed) and w.autoTopUp != wanted and (wanted implies w.card > 0)
pure def chooseAutoTopUp(w: Wallet, wanted: bool, by: Role): Wallet = { ...w, autoTopUp: wanted }
pure def refillBalance(w: Wallet): int = funds(w) + w.domainHold - w.domainCashHeld
pure def canTopUpAutomatically(w: Wallet): bool = w.autoTopUp and not(w.dormantClosed) and refillBalance(w) < autoTopUpBelow
pure def topUpAutomatically(w: Wallet): Wallet = paidIn(autoTopUpAmount, w)
pure def leadsToRefilled(w: Wallet, later: Wallet): bool =
  (w.autoTopUp and refillBalance(w) < autoTopUpBelow) implies (refillBalance(later) >= autoTopUpBelow or not(later.autoTopUp))
pure val fair_topUpAutomatically = "weak"
```

### Only a member who may manage cards adds or replaces the card, and the next charge uses it

That is an Owner or a Billing member, as
[identity](../identity/index.md#each-role-may-do-what-its-row-of-the-permission-table-says-and-nothing-else)
says. A card on file is only ever replaced, never removed. A top-up and
an automatic top-up use the current card. Stripe handles the subscription
payment method separately. Receiving a paid invoice never charges the card again.
When there is no active paid term, adding the first card or replacing one
after a declined plan charge makes the plan due.

```quint
pure val cardValues = Set(4242, 1881)
pure def canReplaceCard(w: Wallet, card: int, by: Role): bool =
  w.made and movesMoney(by) and card > 0 and card != w.card
pure def replaceCard(w: Wallet, card: int, by: Role): Wallet =
  { ...w, card: card, recorded: w.recorded + 1, planDue: w.paidFor == 0 and (w.planDue or w.card == 0 or w.planDeclined) }
pure def chargesTheCard(via: str): bool = via == "topUp" or via == "topUpAutomatically"

pure def lawOnlyOwnersAndBillingMembersReplaceTheCard(w: Wallet, card: int, by: Role): bool =
  canReplaceCard(w, card, by) implies (by == Owner or by == Billing)
pure def alwaysACardIsOnFileForWhatUsesIt(w: Wallet): bool =
  w.card >= 0 and w.chargedCard >= 0 and ((w.autoTopUp or w.chargedCard > 0) implies w.card > 0)
pure def stepTheNextChargeUsesTheCardOnFile(before: Wallet, via: str, after: Wallet): bool =
  (after.card != before.card implies (via == "replaceCard" and after.card > 0)) and
  (chargesTheCard(via) implies (before.card > 0 and after.chargedCard == before.card)) and
  (after.chargedCard != before.chargedCard implies chargesTheCard(via))

pure def sometimesCardReplacedBeforeTheNextCharge(w: Wallet): bool =
  w.chargedCard > 0 and w.card != w.chargedCard
```

### A declined card adds nothing to the wallet, and a declined automatic top-up also turns automatic top-up off and alerts the Owners and Billing members

Nothing is charged and the wallet stays as it was: its balance, credit,
spend, pauses, production and the card last charged. A declined top-up keeps
its dialog open with the reason and offers Use another card, to try again
with another. A declined automatic top-up turns automatic top-up off, so it is not
tried again on every charge, and alerts the Owners and Billing members, who
may replace the card, on their channels; turning it back on is a person's
choice.

```quint
pure def canDeclineTopUp(w: Wallet, amount: int, by: Role): bool = canTopUp(w, amount, by)
pure def declineTopUp(w: Wallet, amount: int, by: Role): Wallet = w
pure def canDeclineAutomaticTopUp(w: Wallet): bool = canTopUpAutomatically(w)
pure def declineAutomaticTopUp(w: Wallet): Wallet =
  { ...w, autoTopUp: false, declinedTopUps: w.declinedTopUps + 1 }

pure def stepADeclinedCardAddsNothing(before: Wallet, via: str, after: Wallet): bool =
  (via == "declineTopUp" implies after == before) and
  (via == "declineAutomaticTopUp" implies
    after == { ...before, autoTopUp: false, declinedTopUps: before.declinedTopUps + 1 }) and
  (after.declinedTopUps != before.declinedTopUps implies via == "declineAutomaticTopUp")

pure def alwaysDeclinesAreCounted(w: Wallet): bool = w.declinedTopUps >= 0

pure def sometimesAutomaticTopUpOffAfterADecline(w: Wallet): bool = w.declinedTopUps >= 1 and not(w.autoTopUp)
```

### A declined plan charge pauses builds and previews until the plan is paid, and alerts the Owners and Billing members

Nothing is charged: the plan stays unpaid, with no included usage, and the
balance, credit, spend, production and the card last charged stay as they
were; production follows the wallet as always. Builds and previews pause as
at the cap, for everyone and every project. Billing shows "The <month> plan
charge was declined" with Use another card, and the alert goes to the Owners
and Billing members on their channels. When Stripe confirms payment of the
current renewal invoice, builds and previews resume unless a cap or an empty
wallet still blocks them. Calendar rollover alone leaves the pause in place. Like a
declined top-up, it adds no entry to Team › Activity.
If another renewal fails during the pause, Billing replaces the old
invoice with the current one. Paying the latest confirmed invoice
resumes access for its own term. Unexpired points from previous payments
can roll over. Missed payments do not issue points.

```quint
pure def canDeclinePlan(w: Wallet): bool = w.made and (w.planDue or w.planDeclined) and w.builders > 0 and w.paidFor == 0
pure def declinePlan(w: Wallet): Wallet = reckoned(w.emptyHours, { ...w, planDue: false, planDeclined: true })

pure def alwaysADeclinedPlanIsUnpaid(w: Wallet): bool = w.planDeclined implies w.paidFor == 0
pure def stepADeclinedPlanPausesUntilPaid(before: Wallet, via: str, after: Wallet): bool =
  (via == "declinePlan" implies
    (after.planDeclined and after.buildsPaused and after.projectPaused and after.paidFor == 0 and
     after.included == before.included and after.planCharged == before.planCharged and
     after.balance == before.balance and after.trialCredit == before.trialCredit and
     after.spent == before.spent and after.productionUp == before.productionUp and
     after.chargedCard == before.chargedCard)) and
  ((after.planDeclined and not(before.planDeclined)) implies via == "declinePlan") and
  ((before.planDeclined and not(after.planDeclined)) implies (via == "payPlan" or (via == "reconcilePlan" and invoiceGross(before, after) > 0)))

pure def sometimesPausedByADeclinedPlan(w: Wallet): bool =
  w.planDeclined and w.buildsPaused and funds(w) > 0 and w.spent < w.cap
```

### A refund pays back only the paid balance, never trial credit or included usage

An Owner or a Billing member approves the amount of the paid balance using
a passkey. The wallet reserves that balance as a single request. It returns
each unspent amount to the Stripe payment that funded it. Purging an organization
reserves its remaining paid balance for return to the original payments
([Identity](../identity/index.md#a-closed-organization-is-purged-after-30-days-with-a-final-invoice-and-its-paid-balance-refunded)),
without anyone asking. The final invoice charges no new plan month: it lists
the month to date, already paid, and the status of the paid-balance refund.
Trial credit and the plan's included usage have no
cash value and stay as they were. A refund turns automatic top-up off, so the
wallet does not refill straight away.

The wallet records each paid Checkout PaymentIntent with its original USD
cents, purpose, credit grant and remaining credits. Usage draws from legacy
payments in their original order. A refund covers both the remaining legacy
balance and unused domain deposits. Unused cash is the original payment times remaining credits divided
by granted credits, rounded down to USD cents. Refunding removes all remaining
credits including their bonus; Stripe receives only the unused original cash.
Legacy payment allocations migrate one to one, preserving existing balances
and refundable value. Bonus credits can never be cashed out. Only unspent
amounts from those records can go to Stripe. Balances from older payments
without a recorded PaymentIntent require support review. A refund reserves
both the cash and its payment allocations in one transaction. Retries pass
the same request key to Stripe and never create a new request after the
provider's idempotency window. A signed Stripe refund notice updates the
matching request without changing wallet credit. Refunds with an ambiguous
or failed provider result keep the reservation for review. A deleted or
purged organization cannot start Checkout or receive a wallet credit. If
Stripe completes a Checkout after the organization closes, the wallet
records a full return to that PaymentIntent rather than adding spendable
credit. A later restore opens new Checkout sessions and leaves the earlier
payment's return intact.

An unresolved domain order blocks a refund, including the automatic refund
at purge or dormant closure. If Identity purges the organization before the
registrar answers, Billing settles a confirmed registration or releases a
definite failure first. In the same transaction it then reserves any remaining
paid balance for refund. For a dormant organization with prior notice it also
closes the wallet, even if settlement used the last cent. An uncertain order
continues to hold its funds until reconciliation.

```quint
pure def canReturnCheckoutPayment(w: Wallet, by: Role): bool = by == Owner
pure def returnCheckoutPayment(w: Wallet, by: Role): Wallet = w
pure def canRecordRefundReceipt(w: Wallet, by: Role): bool = by == Staff
pure def recordRefundReceipt(w: Wallet, by: Role): Wallet = w
pure def canRefund(w: Wallet, by: Role): bool = movesMoney(by) and w.domainHold == 0 and paidBalance(w) > 0
pure def refund(w: Wallet, by: Role): Wallet =
  reckoned(w.emptyHours, { ...w, balance: 0, domainCash: 0, autoTopUp: false, recorded: w.recorded + 1 })
pure def canRefundAtPurge(w: Wallet): bool = w.domainHold == 0 and paidBalance(w) > 0
pure def refundAtPurge(w: Wallet): Wallet = reckoned(w.emptyHours, { ...w, balance: 0, domainCash: 0, autoTopUp: false })
pure def refunds(via: str): bool = via == "refund" or via == "refundAtPurge" or via == "closeDormantAndRefund"
pure def stepRefundKeepsCredit(before: Wallet, via: str, after: Wallet): bool =
  refunds(via) implies
    (after.balance == 0 and after.domainCash == 0 and not(after.autoTopUp) and after.trialCredit == before.trialCredit and
     after.included == before.included and after.spent == before.spent)
```

### A verified Stripe reversal changes only the unused credits of that Checkout payment

A refund made in Stripe removes the corresponding unused credits, including
the purchase bonus. A dispute puts that share on hold until a win restores
it or a loss removes it. Each notice identifies its original completed USD
Checkout session. A reversal delivered before Checkout completion reduces
the initial grant. The same refund or dispute cannot apply twice. A refund
requested in Slop already removed those credits when it reserved the cash.
The wallet has already deducted any pending domain hold from available
funds. Before applying an adjustment, verify the reservation against the
original payments and both held totals. An adjustment to a payment funding
the order waits for release or settlement, even if some of that payment is
unused. Adjustments to other payments proceed immediately. If the reservation
or its backing records are missing or inconsistent, adjustments wait for
reconciliation. Each reversal or restored payment changes only its original
balance. Trial and subscription credits and recorded spend stay intact.

```quint
pure def canAdjustCheckout(w: Wallet, amount: int, availableChange: int, domainOnly: bool, by: Role): bool =
  by == Staff and w.made and amount >= minimumTopUp and
    availableChange >= -creditGrant(amount) and availableChange <= creditGrant(amount) and
    (if (domainOnly) w.domainCash else w.balance) + availableChange >= 0 and
    (not(w.dormantClosed) or availableChange == 0)
pure def adjustCheckout(w: Wallet, amount: int, availableChange: int, domainOnly: bool, by: Role): Wallet =
  applyPayment(availableChange, w, domainOnly)
pure def lawCheckoutAdjustmentsOnlyAffectPaidCredits(w: Wallet, amount: int, availableChange: int, domainOnly: bool, by: Role): bool = {
  val changed = adjustCheckout(w, amount, availableChange, domainOnly, by)
  canAdjustCheckout(w, amount, availableChange, domainOnly, by) implies
    paidBalance(changed) == paidBalance(w) + availableChange and
    (if (domainOnly) changed.balance == w.balance and changed.domainCash >= 0
     else changed.domainCash == w.domainCash and changed.balance >= 0) and
    changed.domainHold == w.domainHold and changed.domainCashHeld == w.domainCashHeld and
    changed.included == w.included and changed.heldIncluded == w.heldIncluded and
    changed.trialCredit == w.trialCredit and changed.spent == w.spent
}
```

### A domain order reserves the entire price from paid balance and settles or releases once

The registrar checks the complete domain name, including any compound
extension, against Cloudflare's current API availability and pricing.
Slop accepts lowercase DNS names, including ASCII punycode, without a
fixed list of extensions. A standard one-year registration needs a
price, a renewal quote, contact details the registry accepts and support
for the selected privacy settings. An unavailable name, a premium price
or a registry requirement the offer cannot meet produces no payable quote.
Slop shows the reason when the registrar supplies one.

Slop quotes registration and renewal separately from hosting. Registration costs exactly the
quoted provider price in USD, with no markup. A quote lasts ten minutes
and identifies one organization, project,
hostname and term. Only an Owner or Billing member may approve the same quote
and the registration terms with a passkey.

Staging simulates purchases with the registrar sandbox and a fictitious
contact. A successful simulation does not consume a live registration.
The production pilot permits one successful registration across all projects
of the one approved organization. It requires live Stripe billing, a live
registrar account and a configured registrant. The first year may cost
at most $25. Eliza Labs Inc holds the registration and licenses the name
to the buyer, who explicitly accepts the applicable Cloudflare registration
agreement including section 1.3. Approval binds the offer to the same account,
contact and terms. The registration runs for one year without automatic
renewal. Show that confirmed registrations are nonrefundable before approval.
Before opening Stripe for a domain deposit, check the wallet and
registration eligibility again. Only the approved organization with
a live registrar can deposit real money for domains. Each live deposit
is capped at the $25 first-year limit. Simulated payments carry no value.
After confirmation, the wallet refuses further live deposits, quotes
and orders, including quotes obtained earlier for another project.
An outstanding order blocks new deposits until it settles or is released.
Losing access to registration never prevents refunds of unused cash.

One order at a time can hold this wallet's money. New quotes wait while
an order holds funds. The full amount has to fit the paid balance and
both caps. Before asking for a top-up or a passkey, check that the original
Stripe payments cover the paid balance and that the price fits both caps.
Registration and renewal quotes use USD cents. The wallet balance, hold
and caps use hundredths of a credit. Show the buyer both amounts and
bind approval to both. Recompute the hold before reserving any money.
Use restricted domain deposits first, then legacy payments. Within each
group use the oldest payments first, at each payment's original grant rate.
For each payment, leave the smallest credit balance that preserves its
remaining refundable cash after reversals, using the same rounding as
`reversedGrant`. The decrease in refundable cash must equal the quote.
For example, a $10 deposit that granted 15 credits pays $8.20 for a name
by reserving 12.30 credits. That leaves 2.70 credits worth $1.80 in cash.

Reserve each payment's share with the wallet. Usage may spend only the
legacy remainder. Stripe adjustments against a reserved payment wait until its
release or settlement, even when no free credit remains on that payment.
Release returns credits to the same payments. If usage continued during
the hold, recompute refundable cents from the reunited credits and book
any rounding difference in the release month. Settlement never takes the
reserved credits a second time.
Adding funds cannot repair a missing payment record or raise a cap.
Trial credit, included usage and automatic
top-ups cannot fund the order. Only the provider's confirmed registration
settles it. A definitive failure restores exactly the hold. An unknown result
keeps it reserved for reconciliation. Replaying an order never buys another
domain. A renewal needs another quote and approval. Closing the wallet and
refunding it wait for a held order to resolve. The hold reserves cap space
across month boundaries until settlement or release. Neither cap may be
lowered below its spend plus the hold. Expiry of the original quote does
not release an approved hold.

```quint
pure def canQuoteDomain(w: Wallet, by: Role): bool =
  w.made and movesMoney(by) and w.domainHold == 0 and not(w.dormantClosed) and not(w.dormantNoticeSent)
pure def quoteDomain(w: Wallet, by: Role): Wallet = w
pure def canReserveDomain(w: Wallet, amount: int, by: Role): bool =
  w.made and movesMoney(by) and w.domainHold == 0 and not(w.dormantClosed) and not(w.dormantNoticeSent) and amount > 0 and
  w.domainCashHeld == 0 and w.domainCash >= 0 and w.balance >= 0 and paidBalance(w) >= amount and amount <= budgetFor(w, true)
pure def reserveDomain(w: Wallet, amount: int, by: Role): Wallet =
  val restricted = atMost(amount, w.domainCash)
  reckoned(w.emptyHours, { ...w, balance: w.balance - (amount - restricted), domainCash: w.domainCash - restricted,
    domainHold: amount, domainCashHeld: restricted, recorded: w.recorded + 1 })
pure def canSettleDomain(w: Wallet, by: Role): bool = by == Staff and w.domainHold > 0
pure def settleDomain(w: Wallet, by: Role): Wallet =
  reckoned(w.emptyHours, { ...w, domainHold: 0, domainCashHeld: 0, spent: w.spent + w.domainHold,
    projectSpent: w.projectSpent + w.domainHold, cashSpent: w.cashSpent + w.domainHold, recorded: w.recorded + 1 })
pure def canReleaseDomain(w: Wallet, by: Role): bool = by == Staff and w.domainHold > 0
pure def releaseDomain(w: Wallet, by: Role): Wallet =
  reckoned(w.emptyHours, { ...w, balance: w.balance + w.domainHold - w.domainCashHeld,
    domainCash: w.domainCash + w.domainCashHeld, domainHold: 0, domainCashHeld: 0, recorded: w.recorded + 1 })
pure def alwaysDomainHoldIsPaid(w: Wallet): bool =
  w.domainCashHeld >= 0 and w.domainCashHeld <= w.domainHold and (w.domainHold > 0 implies and {
    w.made, not(w.dormantClosed), committed(w) <= w.cap, projectCommitted(w) <= w.projectCap,
  })
pure def domainMoney(via: str): bool =
  via == "reserveDomain" or via == "settleDomain" or via == "releaseDomain"
pure def stepDomainCashIsConserved(before: Wallet, via: str, after: Wallet): bool =
  if (domainMoney(via))
    paidBalance(before) + before.domainHold + before.cashSpent == paidBalance(after) + after.domainHold + after.cashSpent and
    before.trialCredit == after.trialCredit and before.included == after.included and
    (if (via == "reserveDomain") before.domainHold == 0 and after.domainHold > 0
     else before.domainHold > 0 and after.domainHold == 0)
  else before.domainHold == after.domainHold and before.domainCashHeld == after.domainCashHeld
pure def lawDomainOrderUsesOnlyAvailablePaidCash(w: Wallet, amount: int, by: Role): bool =
  val held = reserveDomain(w, amount, by)
  canReserveDomain(w, amount, by) implies and {
    held.domainHold == amount, held.domainCashHeld == atMost(amount, w.domainCash),
    paidBalance(held) == paidBalance(w) - amount, held.balance >= 0, held.domainCash >= 0,
    held.balance == w.balance - amount + held.domainCashHeld,
    held.trialCredit == w.trialCredit, held.included == w.included,
    held.spent == w.spent, held.cashSpent == w.cashSpent, held.projectSpent == w.projectSpent,
    refillBalance(held) == refillBalance(w), committed(held) <= w.cap, projectCommitted(held) <= w.projectCap,
    not(canQuoteDomain(held, by)), not(canReserveDomain(held, amount, by)),
    not(canRefund(held, by)), not(canRefundAtPurge(held)),
    not(canCloseDormantAndRefund(held)),
  }
pure def lawDomainResolutionIsFinalAndAtCost(w: Wallet, by: Role): bool =
  val paid = settleDomain(w, by)
  val released = releaseDomain(w, by)
  (canSettleDomain(w, by) or canReleaseDomain(w, by)) implies and {
    by == Staff, w.domainHold > 0, paid.domainHold == 0, released.domainHold == 0,
    paid.domainCashHeld == 0, released.domainCashHeld == 0,
    paid.balance == w.balance, paid.domainCash == w.domainCash, paid.cashSpent == w.cashSpent + w.domainHold,
    paid.spent == committed(w), paid.projectSpent == projectCommitted(w),
    paid.markupSpent == w.markupSpent, providerCostOf(paid) == providerCostOf(w) + w.domainHold,
    marginOf(paid) == marginOf(w),
    released.balance == w.balance + w.domainHold - w.domainCashHeld,
    released.domainCash == w.domainCash + w.domainCashHeld, released.cashSpent == w.cashSpent,
    released.spent == w.spent, released.projectSpent == w.projectSpent, marginOf(released) == marginOf(w),
    not(canSettleDomain(paid, by)), not(canReleaseDomain(paid, by)),
    not(canSettleDomain(released, by)), not(canReleaseDomain(released, by)),
  }
pure def sometimesDomainHold(w: Wallet): bool = w.domainHold > 0
pure val eval_witness_sometimesDomainHold = (
  ("makeOrganization", false, Owner), ("creditCheckout", 1000, 0, true, Owner), ("reserveDomain", 1000, Billing)
)
```

### Paid balance moves through charges, refunds, top-ups and domain reservations

```quint
pure def refills(via: str): bool = via == "topUp" or via == "creditCheckout" or via == "topUpAutomatically"
pure def stepBalanceMovesOnlyByChargeOrTopUp(before: Wallet, via: str, after: Wallet): bool =
  (after.balance < before.balance implies
    (via == "charge" or via == "chargeMachine" or via == "chargeDevice" or via == "settleUsage" or via == "chargeFee" or via == "reserveDomain" or via == "adjustCheckout" or refunds(via))) and
  (after.balance > before.balance implies (refills(via) or via == "adjustCheckout" or via == "releaseDomain")) and
  (after.domainCash != before.domainCash implies
    (via == "creditCheckout" or via == "adjustCheckout" or via == "reserveDomain" or via == "releaseDomain" or refunds(via)))
```

### Every top-up, automatic top-up, card replaced, refund, cap change and trial started is recorded once

Each reservation, settlement, release and verified Checkout adjustment also gets one entry.

Each adds one entry to Team › Activity, under Money
([Identity](../identity/index.md#every-membership-change-rename-and-staff-action-is-recorded-once-and-only-an-owner-or-an-admin-reads-the-record)):
a top-up, an automatic top-up, a card replaced, a refund someone asked for,
a change to the organization's cap or to a project's, and the trial started
when the organization is made. A declined top-up, automatic top-up or plan
charge adds no entry, nor does making an organization for a person who already had a trial, and nothing else done with the wallet adds one or takes one away: the
refund at a purge is on the final invoice, since the record is purged with
the organization. An approval the change
needed first is recorded by [Approvals](../approvals/) as an approval entry;
the change itself is this one.

```quint
pure def recordedMoney(via: str): bool =
  domainMoney(via) or refills(via) or via == "adjustCheckout" or via == "replaceCard" or via == "refund" or via == "changeCap" or
  via == "changeProjectCap"
pure def startsTheTrial(before: Wallet, via: str, after: Wallet): bool =
  via == "makeOrganization" and after.trialGranted and not(before.trialGranted)
pure def stepMoneyChangesAreRecorded(before: Wallet, via: str, after: Wallet): bool =
  after.recorded == before.recorded + (if (recordedMoney(via) or startsTheTrial(before, via, after)) 1 else 0)
```

### Builds and previews are paused exactly when the month's spend has reached the cap, the wallet is empty or the plan charge was declined

For the cap, the month's spend includes pending commitments. The cap
starts at 50 credits. Raising it above the month's spend plus any hold resumes builds, if
the wallet holds anything and no plan charge is declined. Reaching it leaves
production up.

An owner or Billing member can lower a limit or raise it by up to $5
without a passkey. Larger raises require a passkey in the browser.
The $5 threshold is 500 hundredths of a credit at face value, as in
[the approval rules](../approvals/index.md#only-an-approval-can-be-risky-by-its-change-or-by-what-it-spends).
The approval names the organization, the organization limit or the
project limit, the project if any, and the previous and proposed limits.
A change to the current limit invalidates that approval. The project
default follows the same rule.

```quint
pure def capRaiseNeedsApproval(previousCap: int, cap: int): bool = cap - previousCap > 500
pure val startingCap = 5000
pure def canChangeCap(w: Wallet, cap: int, by: Role): bool =
  w.made and setsCaps(by) and cap > 0 and cap != w.cap and (w.domainHold == 0 or cap >= committed(w))
pure def changeCap(w: Wallet, cap: int, by: Role): Wallet =
  reckoned(w.emptyHours, { ...w, cap: cap, recorded: w.recorded + 1 })
pure def alwaysPausedAtTheCap(w: Wallet): bool =
  w.buildsPaused iff (committed(w) >= w.cap or funds(w) == 0 or w.planDeclined)
pure def sometimesPausedAtCapWithProductionUp(w: Wallet): bool =
  w.buildsPaused and w.productionUp and w.spent >= w.cap and funds(w) > 0
```

### A project's builds and previews are paused exactly when its own spend has reached its own cap, or everyone's are

A project's cap is monthly too and starts at 50 credits. Its spend is part of the
organization's. A pending domain hold reserves room under both caps.
Its production stays up as the organization's does.

The organization keeps one wallet. Each billed project has a row for its
own monthly debit, its part of the domain hold and any cap set for that
project. A cap change naming a project affects that project alone. A change
without one sets the default for projects without an override. The wallet
and the row change in one transaction. The full hold reduces organization
room, but only the project that placed it loses project room. The projected
cap offsets any other project's hold when the shared charge rules run.
A project already over its cap still has no room. Editing a cap checks
only its own hold. The project view never creates funds. During a hold
the aggregate counter can exceed the default for a single project.
Its accounting ceiling then equals that commitment, preserving the real
default separately and leaving no extra room for unassigned charges.

A receipt, machine reading, paid prompt or domain order identifies the
project before checking the limit. A replay cannot reassign a charge.
Until every debit can be attributed, keep the previous aggregate ceiling
for all projects. Any earlier project wallet contributes at most its remaining
room until an administrator sets that project's cap. A fresh month clears
the debit amounts, keeps custom caps
and carries forward any unexpired domain hold.

```quint
pure def projectBudgetView(spent: int, cap: int, held: int, editing: bool, w: Wallet): Wallet =
  val other = w.domainHold - held
  val local = if (editing) { ...w, cap: w.cap - other, domainHold: held,
    domainCashHeld: if (held == 0) 0 else w.domainCashHeld } else w
  val limit = if (local.domainHold > 0 and spent + held > cap) spent + held else cap
  { ...local, projectSpent: spent, projectCap: if (editing) limit else limit + other,
    projectPaused: w.buildsPaused or spent + held >= cap }

pure def projectLedger(defaultCap: int, w: Wallet): Wallet =
  val cap = if (w.domainHold > 0 and projectCommitted(w) > defaultCap) projectCommitted(w) else defaultCap
  reckoned(w.emptyHours, { ...w, projectCap: cap })

pure def collectProjectCharge(defaultCap: int, editing: bool, w: Wallet, after: Wallet): Wallet =
  val collected = { ...after, cap: w.cap,
    domainHold: if (editing) w.domainHold else after.domainHold,
    domainCashHeld: if (editing) w.domainCashHeld else after.domainCashHeld,
    projectSpent: w.projectSpent + (after.spent - w.spent) }
  projectLedger(defaultCap, collected)

pure def canChangeProjectCap(w: Wallet, cap: int, by: Role): bool =
  w.made and setsCaps(by) and cap > 0 and cap != w.projectCap and (w.domainHold == 0 or cap >= projectCommitted(w))
pure def changeProjectCap(w: Wallet, cap: int, by: Role): Wallet =
  reckoned(w.emptyHours, { ...w, projectCap: cap, recorded: w.recorded + 1 })
pure def alwaysProjectPausedAtItsCap(w: Wallet): bool =
  0 <= w.projectSpent and w.projectSpent <= w.spent and
  (w.projectPaused iff (w.buildsPaused or projectCommitted(w) >= w.projectCap))
pure def sometimesProjectPausedWhileOthersBuild(w: Wallet): bool = w.projectPaused and not(w.buildsPaused)
```

### Production stays up until the wallet is empty and for 72 hours after, then stops

Every change to funding sets pauses, production and the hours empty
from the funds available for usage. Domain deposits do not reset this clock.
Until production is deleted, it is up exactly while the wallet has usage
funds or has been out of them for less than 72 hours.

```quint
pure val graceHours = 72
pure val hoursValues = Set(0, 1, 24, 72, 720)
pure def reckoned(hours: int, w: Wallet): Wallet =
  val waited = if (funds(w) > 0) 0 else atMost(hours, graceHours + keptHours)
  val deleted = w.productionDeleted or waited >= graceHours + keptHours
  val everyone = committed(w) >= w.cap or funds(w) == 0 or w.planDeclined
  { ...w, emptyHours: waited, productionDeleted: deleted,
    productionUp: not(deleted) and (funds(w) > 0 or waited < graceHours),
    buildsPaused: everyone, projectPaused: everyone or projectCommitted(w) >= w.projectCap }
pure def canPassHours(w: Wallet, hours: int): bool = w.made and hours > 0 and funds(w) == 0
pure def passHours(w: Wallet, hours: int): Wallet = reckoned(w.emptyHours + hours, w)
pure def alwaysProductionUpThroughGrace(w: Wallet): bool =
  0 <= w.emptyHours and w.emptyHours <= graceHours + keptHours and
  (funds(w) > 0 implies w.emptyHours == 0) and
  (not(w.productionDeleted) implies (w.productionUp iff (funds(w) > 0 or w.emptyHours < graceHours)))
pure def sometimesProductionStopped(w: Wallet): bool = not(w.productionUp) and not(w.productionDeleted)
```

### Stopped production is kept for 30 days, a top-up in that time brings it back, and after that the project is deleted

Here a top-up means a release of usable points or a legacy prepaid payment.
Its data, domains and secrets are kept, and it is charged no fixed fee.
Thirty days after it stopped, VibeCloud deletes the project, and
[Projects](../projects/) keeps it 30 more days before the purge, as it keeps
any deleted project ([PRD, Cleanup](../product/prd.md#cleanup)). After that
a top-up alone does not bring production back; an Owner or Admin restores
the project within its 30 days, and production returns once the wallet holds
money: at once if it already does, else with the next top-up, while the
stopped project is kept 30 days again. Restoring it is no money change.

```quint
pure val keptHours = 720
pure def canRestoreProject(w: Wallet, by: Role): bool = w.productionDeleted and restoresProject(by)
pure def restoreProject(w: Wallet, by: Role): Wallet =
  reckoned(graceHours, { ...w, productionDeleted: false })

pure def alwaysDeletedProductionStaysDown(w: Wallet): bool =
  (w.emptyHours == graceHours + keptHours implies w.productionDeleted) and
  (w.productionDeleted implies not(w.productionUp))
pure def lawOnlyOwnersAndAdminsRestoreAProject(w: Wallet, by: Role): bool =
  canRestoreProject(w, by) implies (by == Owner or by == Admin)
pure def stepDeletedStaysDeletedUntilRestored(before: Wallet, via: str, after: Wallet): bool =
  (before.productionDeleted and not(after.productionDeleted)) implies
    (via == "restoreProject" and after.productionUp == (funds(after) > 0))
pure def sometimesProductionDeleted(w: Wallet): bool = w.productionDeleted
```

### A warning is due when the wallet empties and each day after: three before production stops

Warnings accumulate while funds for usage are empty. Owners and Billing
members receive them on their channels and see a reminder with an option
to add points in Waiting on you until usage funds return. In quiet hours
these reminders belong to Wallet warnings, which a person may mark urgent.

```quint
pure def warningsDue(w: Wallet): int = if (funds(w) > 0) 0 else atMost(w.emptyHours / 24 + 1, 3)
pure def alwaysWarnedEachDayOfGrace(w: Wallet): bool =
  (funds(w) == 0 implies warningsDue(w) >= 1) and
  ((not(w.productionUp) and not(w.productionDeleted)) implies warningsDue(w) == 3)
pure def stepWarningsAddUpWhileEmpty(before: Wallet, after: Wallet): bool =
  (funds(before) == 0 and funds(after) == 0) implies warningsDue(after) >= warningsDue(before)
pure def sometimesLastWarning(w: Wallet): bool = w.productionUp and warningsDue(w) == 3
```

### A new calendar month resets organization and project spend and makes a paid fee due again

It resumes builds paused at a cap if the wallet still has funds for usage,
no plan charge is declined and a pending domain hold leaves room under
the cap. The hold is carried intact until the order is resolved.
The wallet clock crosses the first of the month at midnight UTC. If it
was asleep, it catches up before the next read or command. Crossing the
boundary keeps paid seats, the term deadline and remaining credit intact.
It never buys a plan or gives a new trial.

```quint
pure def canNewMonth(w: Wallet): bool = w.made
pure def newMonth(w: Wallet): Wallet =
  reckoned(w.emptyHours, { ...w, spent: 0, cashSpent: 0, markupSpent: 0, machinePaid: 0, machineProviderMilli: 0, projectSpent: 0, planCharged: 0, planDiscount: 0,
    fee: if (w.fee == Paid) Accepted else w.fee })
pure def lawANewMonthResumesBuildsPausedAtACap(w: Wallet): bool =
  val fresh = newMonth(w)
  (w.cap > 0 and w.projectCap > 0 and funds(w) > 0 and not(w.planDeclined)) implies
    (fresh.spent == 0 and fresh.projectSpent == 0 and fresh.domainHold == w.domainHold and
     (fresh.buildsPaused iff w.domainHold >= w.cap) and
     (fresh.projectPaused iff (fresh.buildsPaused or w.domainHold >= w.projectCap)))
```

### A cap change, a payment, a released hold, organization creation or a new month can resume builds

Paying the plan adds its included usage to what the wallet holds.
Releasing a disputed invoice's hold or unlocking the next installment of a paid annual plan can also restore available points.

```quint
pure def resumesBuilds(via: str): bool =
  via == "changeCap" or refills(via) or via == "adjustCheckout" or via == "payPlan" or via == "reconcilePlan" or via == "adjustPlan" or via == "makeOrganization" or via == "newMonth" or via == "releaseDomain"
pure def stepOnlyThesePaymentsAndANewMonthResumeBuilds(before: Wallet, via: str, after: Wallet): bool =
  (before.buildsPaused and not(after.buildsPaused)) implies resumesBuilds(via)
```

### A project's builds resume only as everyone's do, or when its own cap changes

```quint
pure def stepAProjectResumesAsEveryoneDoesOrByItsOwnCap(before: Wallet, via: str, after: Wallet): bool =
  (before.projectPaused and not(after.projectPaused)) implies (resumesBuilds(via) or via == "changeProjectCap")
```

### A payment, a released hold or restoring a deleted project can restart production

A scheduled release can restart production using points from a verified payment.
A restored project's production restarts only if the wallet already holds
money.

```quint
pure def stepOnlyPayingRestartsProduction(before: Wallet, via: str, after: Wallet): bool =
  (not(before.productionUp) and after.productionUp) implies
    (refills(via) or via == "adjustCheckout" or via == "releaseDomain" or via == "payPlan" or via == "reconcilePlan" or via == "adjustPlan" or (via == "restoreProject" and funds(after) > 0))
```

### Alerts go out at 50%, 80% and 100% of the cap, and never go quiet as spend grows

For the organization's cap and for the project's. Only a new month or a
changed cap sets a level back. Each alert reads "<project or organization>
has used 80% of its 50-credit cap", with its own level and cap, and is sent to the
Owners and Billing members on their channels; it is not in Waiting on you,
since nothing waits for an answer. In a person's quiet hours the three are
one kind, Spending alerts, which they may mark urgent.

```quint
pure def stepAlertsNeverGoQuietWithinAMonth(before: Wallet, via: str, after: Wallet): bool =
  via == "newMonth" or via == "changeCap" or via == "changeProjectCap" or
  (alertLevel(after.spent, after.cap) >= alertLevel(before.spent, before.cap) and
   alertLevel(after.projectSpent, after.projectCap) >= alertLevel(before.projectSpent, before.projectCap))
```

## Story: Try before paying

> As a new builder, I want 10 prompts, two hours of machine builds and $5 of
> additional usage for 30 days without giving a card, so
> that I can see the product work before I pay for it.

### A new organization has nothing paid in, and gets $5 of trial credit for 30 days when it is made

Visitors can draft a prompt locally. Sign-in is required before project
creation or generation, including trial generation. A draft survives sign-in.
The Free plan includes 10 prompts and two hours of build time on machines.
The original trial credit remains for other usage. Chat, product briefs and parallel agents check for a
current trial or paid plan before generating, including on retries. Queued
work carries the builder who requested it through each handoff. At execution
the builder must still be an Owner, Admin or Developer in that organization.
A missing requester, a removed member or a Billing member cannot generate.
Adding money to the wallet does not extend a trial or activate a plan.
Once the first paid term begins, unused trial credit still pays for usage
until it expires. Trial access never resumes. A workspace subscription
covers current eligible members while it is active. Under a legacy seat
agreement each generation must match a paid seat for the current membership.

Access checks show only the signed-in builder's own coverage for this
workspace. They reveal no other seats or wallet details. Leaving and
rejoining requires a new access check. A builder cannot rely on a result from a
previous membership, another workspace or an expired term. If a current
member lacks a matching grant, generation remains paused for that person.
Ask for seat approval only when a paid legacy agreement can add the
uncovered seat for that exact membership. A stale roster, a disputed or
reversed payment, and a term with renewal turned off cannot justify a
new seat request. The list of memberships eligible for approval stays
inside the service. A Pro or Business member can retry after the roster
or a disputed payment is resolved. An unavailable check can be retried.
Sending work still checks eligibility and project limits at the time it runs.

No card is asked for: none is on file, the balance is zero and automatic
top-up is off. It has one builder, the person who made it, and no plan paid
yet. Its maker always has a verified email, from the door that made their
account ([Identity](../identity/index.md#the-first-sign-in-by-github-google-or-an-emailed-link-makes-the-account-and-every-later-one-signs-in-to-it)),
so there is no step to verify it: making the organization grants the trial,
once, to a person who has had no trial before. Until it is made, its wallet
stays exactly as it starts: nothing is charged, set or paid in.

```quint
pure val trialGrant = 500
pure val trialLength = 30
pure def legacyPaidSeats(w: Wallet): bool = w.paidFor > 0 and w.subscriptionIssued == -1
pure def generationIncluded(w: Wallet): bool =
  w.made and not(w.dormantClosed) and
    ((w.paidThroughMs == 0 and w.trialGranted and w.trialDays > 0 and w.trialCredit > 0) or
     (w.paidFor > 0 and not(w.planDeclined) and not(w.planDue)))
pure val initial: Wallet = {
  freePromptsUsed: 0, freeSecondsUsed: 0,
  balance: 0, domainCash: 0, domainHold: 0, domainCashHeld: 0, made: false, trialGranted: false, trialCredit: 0, trialDays: 0, included: 0, heldIncluded: 0, builders: 1, billers: 0, paidFor: 0, paidThroughMs: 0, subscriptionIssued: -1,
  planCharged: 0, planDiscount: 0, planDue: false, planDeclined: false, spent: 0, cashSpent: 0, markupSpent: 0, machinePaid: 0, machineProviderMilli: 0, cap: startingCap, projectSpent: 0, projectCap: startingCap,
  buildsPaused: true, projectPaused: true, productionUp: true, emptyHours: 0, productionDeleted: false,
  autoTopUp: false, declinedTopUps: 0, fee: Unquoted, feeCost: 0, card: 0, chargedCard: 0, recorded: 0,
  dormantNoticeSent: false, dormantClosed: false
}
pure val hadTrialValues = Set(false, true)
pure def canMakeOrganization(w: Wallet, hadTrial: bool): bool = not(w.made)
pure def makeOrganization(w: Wallet, hadTrial: bool): Wallet =
  if (hadTrial) reckoned(w.emptyHours, { ...w, made: true })
  else reckoned(w.emptyHours, { ...w, made: true, trialGranted: true, trialCredit: trialGrant,
    trialDays: trialLength, recorded: w.recorded + 1 })
pure def alwaysUnmadeWalletIsAsItStarts(w: Wallet): bool = not(w.made) implies w == initial
```

### Free includes ten prompts and two hours of machine builds once

The organization reserves each new instruction before provider dispatch.
The original user turn identifies a prompt across automatic repair, retry and
replayed jobs. A new prompt after the tenth requires a paid subscription.
One allowance covers the workspace across projects. Compute for containers,
Boat and internal runners draws from a single pool of 7,200 seconds. Only the
excess enters normal metering. Browser and device sessions are separate.
Billing shows the remaining allowance during the trial. A new month, top-up
or additional organization never replenishes it.

```quint
pure val freePromptLimit = 10
pure val freeBuildSeconds = 7200
pure def freePlan(w: Wallet): bool =
  w.paidThroughMs == 0 and w.trialGranted and w.trialDays > 0 and w.trialCredit > 0 and not(w.dormantClosed)
pure def coveredSeconds(w: Wallet, seconds: int): int =
  if (freePlan(w) and not(w.projectPaused) and not(w.buildsPaused) and seconds > 0)
    atMost(seconds, freeBuildSeconds - w.freeSecondsUsed)
  else 0
pure def billableSeconds(w: Wallet, seconds: int): int = seconds - coveredSeconds(w, seconds)
pure def canReservePrompt(w: Wallet, repeated: bool, by: Role): bool =
  by == Staff and generationIncluded(w) and not(w.projectPaused) and not(w.buildsPaused) and
  (not(freePlan(w)) or repeated or w.freePromptsUsed < freePromptLimit)
pure def reservePrompt(w: Wallet, repeated: bool, by: Role): Wallet =
  if (freePlan(w) and not(repeated)) { ...w, freePromptsUsed: w.freePromptsUsed + 1 } else w
pure def lawFreePromptsOnlyCountNewInstructions(w: Wallet, repeated: bool, by: Role): bool =
  canReservePrompt(w, repeated, by) implies
    (if (repeated or not(freePlan(w))) reservePrompt(w, repeated, by) == w
     else reservePrompt(w, repeated, by).freePromptsUsed == w.freePromptsUsed + 1 and
       reservePrompt(w, repeated, by).freePromptsUsed <= freePromptLimit)
pure def lawOnlyExcessSecondsAreBillable(w: Wallet, seconds: int): bool =
  (seconds >= 0 and 0 <= w.freeSecondsUsed and w.freeSecondsUsed <= freeBuildSeconds) implies and {
    coveredSeconds(w, seconds) + billableSeconds(w, seconds) == seconds,
    0 <= billableSeconds(w, seconds), billableSeconds(w, seconds) <= seconds,
    w.freeSecondsUsed + coveredSeconds(w, seconds) <= freeBuildSeconds,
  }
pure def sometimesUsedFreeTime(w: Wallet): bool = w.freeSecondsUsed > 0
pure def sometimesUsedFreePrompt(w: Wallet): bool = w.freePromptsUsed > 0
```

### The trial stops when its credit reaches zero or on day 30, whichever comes first

With nothing paid in, builds pause then and production gets its 72 hours.

```quint
pure val daysValues = Set(0, 1, 7, 30)
pure def canPassDays(w: Wallet, days: int): bool = days > 0 and w.trialDays > 0
pure def passDays(w: Wallet, days: int): Wallet =
  val daysLeft = w.trialDays - atMost(days, w.trialDays)
  reckoned(w.emptyHours, { ...w, trialDays: daysLeft, trialCredit: if (daysLeft == 0) 0 else w.trialCredit })
pure def alwaysTrialRunsWhileCreditAndDaysLast(w: Wallet): bool = (w.trialCredit > 0) iff (w.trialDays > 0)
pure def sometimesTrialEndedUnpaid(w: Wallet): bool =
  w.trialGranted and w.trialDays == 0 and w.balance == 0 and w.buildsPaused and w.productionUp
```

### The trial is granted once, never holds more than $5 or lasts more than 30 days, and otherwise only runs down

It is granted only as the organization is made, and only once for it.

```quint
pure def alwaysTrialWithinItsGrant(w: Wallet): bool =
  0 <= w.freePromptsUsed and w.freePromptsUsed <= freePromptLimit and
  0 <= w.freeSecondsUsed and w.freeSecondsUsed <= freeBuildSeconds and
  w.trialCredit <= trialGrant and 0 <= w.trialDays and w.trialDays <= trialLength and
  (not(w.trialGranted) implies w.trialDays == 0) and (w.trialGranted implies w.made)
pure def stepTrialOnlyRunsDown(before: Wallet, via: str, after: Wallet): bool =
  if (via == "makeOrganization") not(before.made) and after.made and not(before.trialGranted)
  else after.made == before.made and after.trialGranted == before.trialGranted and
    after.trialCredit <= before.trialCredit and after.trialDays <= before.trialDays and
    after.freePromptsUsed >= before.freePromptsUsed and after.freeSecondsUsed >= before.freeSecondsUsed
```

### A person gets one trial: an organization made by someone who already had one gets no trial credit, and needs a card before anything runs

The trial belongs to the person, by the verified email their account was
made with, not to each organization they make. A later organization they
make grants no second trial and adds no Trial started entry to Team ›
Activity. It starts with no trial credit and nothing paid in, so its builds
stay paused until an Owner or a Billing member adds a card and pays the plan
or tops up.

```quint
pure def lawAPersonGetsOneTrial(w: Wallet, hadTrial: bool): bool =
  val after = makeOrganization(w, hadTrial)
  hadTrial implies
    (funds(after) == funds(w) and after.trialGranted == w.trialGranted and after.trialCredit == w.trialCredit and
     after.recorded == w.recorded)
pure def sometimesLaterOrganizationWaitsForACard(w: Wallet): bool =
  w.made and not(w.trialGranted) and w.card == 0 and w.buildsPaused
pure def sometimesLaterOrganizationBuildsOnPaidMoney(w: Wallet): bool =
  w.made and not(w.trialGranted) and w.spent > 0
```

### A builder can use the product on trial credit alone

```quint
pure def sometimesBuiltOnTrialAlone(w: Wallet): bool =
  w.spent > 0 and w.trialCredit > 0 and w.balance == 0 and not(w.autoTopUp)
```

## Story: Watch each organization's margin

> As staff, I want to see each organization's revenue for the month against its
> provider cost, lowest margin first, so that I catch an organization whose cost
> outruns its revenue before it grows.

### Staff compare each organization's cash revenue against its provider cost, sorted lowest margin first

Cash revenue for the month includes the plan fee charged, usage paid out
of the prepaid balance and net cash from point packs. Each pack contributes
its verified principal once to the UTC month of the signed payment. Successful
refunds and open or lost disputes reduce that principal, never below zero.
A dispute win removes its hold. Staff reports add this separate amount to
the wallet's cash revenue. The payment record survives point expiration,
and spending pack points never adds the same revenue again. Trial credit,
included usage and top-up bonuses add no cash revenue.
The wallet's compatible `cashSpent` field counts paid credit units. The
payment ledger separately accumulates the bonus portion consumed this month;
Staff margin subtracts that portion before evaluating `cashRevenueOf`.
For registrations it also subtracts the domain's bonus portion from
spend before evaluating provider cost. Registration at cost has zero margin.
A calendar month clears both counters. Legacy allocations have no bonus.
Provider cost is variable-price spend minus its markup, plus the total
provider cost of accepted machine seconds rounded down to cents and the
full cost of settled domain registrations. A registration records its actual provider cost and the cash basis of the credits spent. Staff console
lists organizations in non-decreasing order of `revenue - providerCost`, so an
organization spending trial credit with no cash paid appears first with a
negative margin. Only staff read the margin table.

`pnpm cli staff margins` reports every recorded organization and month,
lowest margin first across all pages. With `--org` it reports only that
organization. Each row shows the month, revenue, provider cost and signed
margin. JSON reports whole cents. If any page is missing amounts, repeats a month for the
same organization, falls outside the requested scope or gives a margin
different from revenue minus cost, the command fails without printing a
partial report.

```quint
pure def cashRevenueOf(w: Wallet): int = w.planCharged + w.cashSpent
pure def providerCostOf(w: Wallet): int = w.spent - w.markupSpent - w.machinePaid + dayLine(w.machineProviderMilli)
pure def marginOf(w: Wallet): int = cashRevenueOf(w) - providerCostOf(w)
pure def orgMargin(w: Wallet): OrgMargin = { revenue: cashRevenueOf(w), providerCost: providerCostOf(w) }
pure def lowestMarginFirst(a: OrgMargin, b: OrgMargin): bool =
  (a.revenue - a.providerCost) <= (b.revenue - b.providerCost)

pure def canReadStaffMargin(w: Wallet, by: Role): bool = by == Staff and w.made
pure def readStaffMargin(w: Wallet, by: Role): Wallet = w

pure def alwaysCashSpentWithinSpent(w: Wallet): bool =
  0 <= w.cashSpent and w.cashSpent <= w.spent and w.planCharged >= 0 and w.planDiscount >= 0

pure val aValues = Set({ revenue: 0, providerCost: 100 }, { revenue: 1500, providerCost: 400 }, { revenue: 2000, providerCost: 2000 })
pure val bValues = aValues
pure val cValues = aValues

pure def lawLowestMarginFirstOrdersByMargin(a: OrgMargin, b: OrgMargin, c: OrgMargin): bool =
  lowestMarginFirst(a, a) and
  (lowestMarginFirst(a, b) or lowestMarginFirst(b, a)) and
  ((lowestMarginFirst(a, b) and lowestMarginFirst(b, c)) implies lowestMarginFirst(a, c))

pure def sometimesNegativeMarginOnTrial(w: Wallet): bool = w.made and marginOf(w) < 0
pure def sometimesPositiveMarginOnPaidPlan(w: Wallet): bool = w.made and marginOf(w) > 0

pure val eval_witness_sometimesNegativeMarginOnTrial = (
  ("makeOrganization", false, Owner), ("charge", 100, Building, true, Owner)
)
pure val eval_witness_sometimesPositiveMarginOnPaidPlan = (
  ("makeOrganization", true, Owner), ("payPlan", 1, 2500, 0, 1, Spendable, 0, Staff)
)
```

### Closing a dormant account happens only after prior notice and refunds the full paid balance

When [Identity](../identity/index.md) sends dormancy notice and later closes a
dormant organization after the notice period, Billing refunds any remaining
paid balance against the original payments and turns automatic top-up off, leaving trial
credit and included usage untouched, never before notice was sent.
A delayed domain order checks only the workspace's own purge record
before releasing a refund. A member's state or an unverified automatic
closure is insufficient.

```quint
pure def canNoticeDormant(w: Wallet): bool = w.made and not(w.dormantNoticeSent) and not(w.dormantClosed)
pure def noticeDormant(w: Wallet): Wallet = { ...w, dormantNoticeSent: true }

pure def canCloseDormantAndRefund(w: Wallet): bool = w.made and w.domainHold == 0 and w.dormantNoticeSent and not(w.dormantClosed)
pure def closeDormantAndRefund(w: Wallet): Wallet =
  reckoned(w.emptyHours, { ...w, balance: 0, domainCash: 0, autoTopUp: false, dormantClosed: true })

pure def alwaysDormantCloseNeedsNotice(w: Wallet): bool =
  w.dormantClosed implies (w.dormantNoticeSent and w.balance == 0 and w.domainCash == 0 and not(w.autoTopUp))

pure def stepDormantCloseRefundsOnlyAfterNotice(before: Wallet, via: str, after: Wallet): bool =
  (via == "closeDormantAndRefund" implies (before.dormantNoticeSent and after.balance == 0 and after.domainCash == 0 and not(after.autoTopUp))) and
  (before.dormantClosed implies after.dormantClosed)

pure def sometimesDormantClosedAndRefunded(w: Wallet): bool = w.dormantClosed and w.balance == 0 and w.domainCash == 0

pure val eval_witness_sometimesDormantClosedAndRefunded = (
  ("makeOrganization", false, Owner), ("replaceCard", 4242, Owner), ("topUp", 1000, Owner),
  ("noticeDormant", Owner), ("closeDormantAndRefund", Owner)
)
```

## Story: Wire and tool bindings for billing

> As the control plane, I want billing's cross-area wires and external tools
> declared beside its wallet machine, so that usage charges, pause signals,
> top-ups, caps and staff margins are checked against the spec.

### Billing declares its cross-area wires and external tools

If a term expiry or a payment adjustment empties the wallet, Billing
tells Projects and asks Checks and Hosting to pause builds. Releasing
a hold can fund the project again.

```quint
import wire as W from "../kinds/wire"
import tool as T from "../kinds/tool"

pure val emitBillingStopContainers: W::Wire = {
  name: "billingStopContainers", side: W::Emit, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "containers", does: "setStopped", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitBillingTrialContainers: W::Wire = {
  name: "billingTrialContainers", side: W::Emit, from: "billing",
  after: Set("makeOrganization", "passDays", "charge", "chargeMachine", "chargeDevice", "settleUsage", "topUp", "creditCheckout", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "expirePlan"),
  to: "containers", does: "setTrial", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitBillingStopPool: W::Wire = {
  name: "billingStopPool", side: W::Emit, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "containers__pool", does: "setStopped", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitBillingPauseChecks: W::Wire = {
  name: "billingPauseChecks", side: W::Emit, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "passDays", "refund", "closeDormantAndRefund"),
  to: "checks", does: "pauseRun", as: "", onRefused: W::Drop, machine: reflected
}
pure val emitBillingPauseHostingBuilds: W::Wire = {
  name: "billingPauseHostingBuilds", side: W::Emit, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "passDays", "refund", "closeDormantAndRefund"),
  to: "hosting", does: "pauseBuilds", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitBillingResumeHostingBuilds: W::Wire = {
  name: "billingResumeHostingBuilds", side: W::Emit, from: "billing",
  after: Set("topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "makeOrganization"),
  to: "hosting", does: "resumeBuilds", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitBillingStopHostingProd: W::Wire = {
  name: "billingStopHostingProd", side: W::Emit, from: "billing",
  after: Set("passHours"), to: "hosting",
  does: "stopProduction", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitBillingRestartHostingProd: W::Wire = {
  name: "billingRestartHostingProd", side: W::Emit, from: "billing",
  after: Set("topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "restoreProject"), to: "hosting",
  does: "restartProduction", as: "Owner", onRefused: W::Drop, machine: reflected
}
pure val emitBillingEmptyWalletProjects: W::Wire = {
  name: "billingEmptyWalletProjects", side: W::Emit, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "expirePlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "passDays", "refund", "closeDormantAndRefund"),
  to: "projects", does: "emptyWallet", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val emitBillingFillWalletProjects: W::Wire = {
  name: "billingFillWalletProjects", side: W::Emit, from: "billing",
  after: Set("topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "makeOrganization"),
  to: "projects", does: "fillWallet", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val emitBillingStopProdProjects: W::Wire = {
  name: "billingStopProdProjects", side: W::Emit, from: "billing",
  after: Set("passHours"), to: "projects",
  does: "stopProduction", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val emitBillingDeleteStoppedProjects: W::Wire = {
  name: "billingDeleteStoppedProjects", side: W::Emit, from: "billing",
  after: Set("passHours"), to: "projects",
  does: "deleteStoppedProduction", as: "Sweeper", onRefused: W::Drop, machine: reflected
}
pure val emitBillingPauseChat: W::Wire = {
  name: "billingPauseChat", side: W::Emit, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "chat", does: "setPaused", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitBillingPauseSwarm: W::Wire = {
  name: "billingPauseSwarm", side: W::Emit, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "swarm", does: "pauseProject", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitBillingPauseHandoff: W::Wire = {
  name: "billingPauseHandoff", side: W::Emit, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "handoff", does: "setPaused", as: "VibeCloud", onRefused: W::Drop, machine: reflected
}
pure val emitBillingPauseBuilds: W::Wire = {
  name: "billingPauseBuilds", side: W::Emit, from: "billing",
  after: Set("charge", "chargeMachine", "chargeDevice", "settleUsage", "chargeFee", "reserveDomain", "settleDomain", "declinePlan", "expirePlan", "topUp", "creditCheckout", "topUpAutomatically", "releaseDomain", "payPlan", "adjustPlan", "reconcilePlan", "adjustCheckout", "changeCap", "changeProjectCap", "newMonth", "passDays", "refund", "closeDormantAndRefund"),
  to: "builds", does: "setPaused", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val emitBillingChargeKeys: W::Wire = {
  name: "billingChargeKeys", side: W::Emit, from: "billing",
  after: Set("charge"), to: "keys",
  does: "charge", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val emitBillingNewMonthKeys: W::Wire = {
  name: "billingNewMonthKeys", side: W::Emit, from: "billing",
  after: Set("newMonth"), to: "keys",
  does: "newMonth", as: "Staff", onRefused: W::Drop, machine: reflected
}

pure val acceptIdentityPurgeRefundsBilling: W::Wire = {
  name: "identityPurgeRefundsBilling", side: W::Accept, from: "identity",
  after: Set("purge"), to: "billing",
  does: "refundAtPurge", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityDormancyNoticeBilling: W::Wire = {
  name: "identityDormancyNoticeBilling", side: W::Accept, from: "identity",
  after: Set("sendDormancyNotice"), to: "billing",
  does: "noticeDormant", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val acceptIdentityDormantCloseBilling: W::Wire = {
  name: "identityDormantCloseBilling", side: W::Accept, from: "identity",
  after: Set("closeDormant"), to: "billing",
  does: "closeDormantAndRefund", as: "Staff", onRefused: W::Drop, machine: reflected
}
pure val acceptContainersChargeBilling: W::Wire = {
  name: "containersChargeBilling", side: W::Accept, from: "containers",
  after: Set("elapse"), to: "billing",
  does: "chargeMachine", as: "Staff", onRefused: W::Absorb, machine: reflected
}
pure val acceptBuildsChargeBilling: W::Wire = {
  name: "buildsChargeBilling", side: W::Accept, from: "builds",
  after: Set("deviceClosed"), to: "billing",
  does: "chargeDevice", as: "Staff", onRefused: W::Absorb, machine: reflected
}
pure val acceptHostingChargeBilling: W::Wire = {
  name: "hostingChargeBilling", side: W::Accept, from: "hosting",
  after: Set("recordTraffic", "billDomain"), to: "billing",
  does: "charge", as: "Staff", onRefused: W::Absorb, machine: reflected
}
pure val acceptProjectsRestoreBilling: W::Wire = {
  name: "projectsRestoreBilling", side: W::Accept, from: "projects",
  after: Set("restore", "restoreWithOrganization"), to: "billing",
  does: "restoreProject", as: "Owner", onRefused: W::Drop, machine: reflected
}

pure val toolReadWallet: T::Tool = {
  name: "readWallet", fullName: "billing_readWallet", does: T::Reads, as: Set(),
  needs: "SeeUsage", surfaces: Set(T::Web, T::Agent, T::Cli), stepUp: T::NoStepUp, machine: reflected
}
pure val toolReadInvoices: T::Tool = {
  name: "readInvoices", fullName: "billing_readInvoices", does: T::Reads, as: Set(),
  needs: "SeeInvoices", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolManagePlan: T::Tool = {
  name: "managePlan", fullName: "billing_managePlan", does: T::Unmodeled("Open Stripe for payment method management"), as: Set("Owner", "Billing"),
  needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolReadStaffMargin: T::Tool = {
  name: "readStaffMargin", fullName: "billing_readStaffMargin", does: T::Sends("readStaffMargin"),
  as: Set("Staff"), needs: "Nothing", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolQuotePlan: T::Tool = {
  name: "quotePlan", fullName: "billing_quotePlan", does: T::Sends("quotePlan"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolApprovePlan: T::Tool = {
  name: "approvePlan", fullName: "billing_approvePlan", does: T::Sends("approvePlan"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolStopRenewal: T::Tool = {
  name: "stopRenewal", fullName: "billing_stopRenewal", does: T::Sends("stopRenewal"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolTopUp: T::Tool = {
  name: "topUp", fullName: "billing_topUp", does: T::Unmodeled("Start Stripe Checkout for a wallet top-up"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolChooseAutoTopUp: T::Tool = {
  name: "chooseAutoTopUp", fullName: "billing_chooseAutoTopUp", does: T::Sends("chooseAutoTopUp"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolReplaceCard: T::Tool = {
  name: "replaceCard", fullName: "billing_replaceCard", does: T::Sends("replaceCard"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolQuoteDomain: T::Tool = {
  name: "quoteDomain", fullName: "billing_quoteDomain", does: T::Sends("quoteDomain"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolReserveDomain: T::Tool = {
  name: "reserveDomain", fullName: "billing_reserveDomain", does: T::Sends("reserveDomain"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolRefund: T::Tool = {
  name: "refund", fullName: "billing_refund", does: T::Sends("refund"),
  as: Set("Owner", "Billing"), needs: "ManageCards", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolChangeCap: T::Tool = {
  name: "changeCap", fullName: "billing_changeCap", does: T::Sends("changeCap"),
  as: Set("Owner", "Billing"), needs: "SetCaps", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolChangeProjectCap: T::Tool = {
  name: "changeProjectCap", fullName: "billing_changeProjectCap", does: T::Sends("changeProjectCap"),
  as: Set("Owner", "Billing"), needs: "SetCaps", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolApproveCapRaise: T::Tool = {
  name: "approveCapRaise", fullName: "billing_approveCapRaise", does: T::Sends("changeCap"),
  as: Set("Owner", "Billing"), needs: "SetCaps", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolApproveProjectCapRaise: T::Tool = {
  name: "approveProjectCapRaise", fullName: "billing_approveProjectCapRaise", does: T::Sends("changeProjectCap"),
  as: Set("Owner", "Billing"), needs: "SetCaps", surfaces: Set(T::Web), stepUp: T::Passkey, machine: reflected
}
pure val toolQuoteFee: T::Tool = {
  name: "quoteFee", fullName: "billing_quoteFee", does: T::Sends("quoteFee"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolAcceptFee: T::Tool = {
  name: "acceptFee", fullName: "billing_acceptFee", does: T::Sends("acceptFee"),
  as: Set("Owner", "Admin", "Developer"), needs: "Build", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolDropFee: T::Tool = {
  name: "dropFee", fullName: "billing_dropFee", does: T::Sends("dropFee"),
  as: Set("Owner", "Admin"), needs: "ManageDomains", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
pure val toolRestoreProjectBilling: T::Tool = {
  name: "restoreProject", fullName: "billing_restoreProject", does: T::Sends("restoreProject"),
  as: Set("Owner", "Admin"), needs: "DeleteProject", surfaces: Set(T::Web), stepUp: T::NoStepUp, machine: reflected
}
```
