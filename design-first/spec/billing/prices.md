# Plans

A point spends 0.30 internal credits. Each internal credit has a dollar
of face value and 2,000,000 units so fractional charges stay exact.
Existing cash purchases and grandfathered subscriptions retain their
1.5 credits per dollar. Free retains ten internal credits per month.

## Story: Know what a plan gives

> As a person choosing a plan, I want to compare what I can do and
> see the full charge before paying. In Plan and billing I can review
> the exact monthly allowance.

### Pro and Business have eleven monthly allowances and two billing intervals

Annual plans charge ten monthly prices up front and release twelve monthly
allowances. Pro and Business at a given point level deliver the same
allowance. Only the current offerings can start a new subscription.
P20, Builder, P100 and P200 retain their previous renewal prices.
Public Pricing features Free, Pro100 and Business200. Yearly uses
Pro100Annual and Business200Annual. This presentation leaves all other
tiers available through Plan and billing and keeps existing renewals intact.

```quint
import sizes.* from "../models/sizes"
type Plan = Free | P20 | Builder | P100 | P200
  | Pro100 | Pro200 | Pro400 | Pro800 | Pro1200 | Pro2000 | Pro3000 | Pro4000 | Pro5000 | Pro7500 | Pro10000
  | Pro100Annual | Pro200Annual | Pro400Annual | Pro800Annual | Pro1200Annual | Pro2000Annual | Pro3000Annual | Pro4000Annual | Pro5000Annual | Pro7500Annual | Pro10000Annual
  | Business100 | Business200 | Business400 | Business800 | Business1200 | Business2000 | Business3000 | Business4000 | Business5000 | Business7500 | Business10000
  | Business100Annual | Business200Annual | Business400Annual | Business800Annual | Business1200Annual | Business2000Annual | Business3000Annual | Business4000Annual | Business5000Annual | Business7500Annual | Business10000Annual
pure val plans: List[Plan] = [Free,
  Pro100, Pro200, Pro400, Pro800, Pro1200, Pro2000, Pro3000, Pro4000, Pro5000, Pro7500, Pro10000,
  Pro100Annual, Pro200Annual, Pro400Annual, Pro800Annual, Pro1200Annual, Pro2000Annual, Pro3000Annual, Pro4000Annual, Pro5000Annual, Pro7500Annual, Pro10000Annual,
  Business100, Business200, Business400, Business800, Business1200, Business2000, Business3000, Business4000, Business5000, Business7500, Business10000,
  Business100Annual, Business200Annual, Business400Annual, Business800Annual, Business1200Annual, Business2000Annual, Business3000Annual, Business4000Annual, Business5000Annual, Business7500Annual, Business10000Annual
]
type Tier = { points: int, monthly: int, annual: bool, business: bool }
pure def tier(points: int, monthly: int, annual: bool, business: bool): Tier =
  { points: points, monthly: monthly, annual: annual, business: business }
pure def tierOf(p: Plan): Tier =
  match p {
    | Free => tier(0, 0, false, false)
    | P20 => tier(0, 2000, false, false)
    | Builder => tier(0, 2500, false, false)
    | P100 => tier(0, 10000, false, false)
    | P200 => tier(0, 20000, false, false)
    | Pro100 => tier(100, 2500, false, false)
    | Pro200 => tier(200, 5000, false, false)
    | Pro400 => tier(400, 10000, false, false)
    | Pro800 => tier(800, 20000, false, false)
    | Pro1200 => tier(1200, 29400, false, false)
    | Pro2000 => tier(2000, 48000, false, false)
    | Pro3000 => tier(3000, 70500, false, false)
    | Pro4000 => tier(4000, 92000, false, false)
    | Pro5000 => tier(5000, 112500, false, false)
    | Pro7500 => tier(7500, 168800, false, false)
    | Pro10000 => tier(10000, 225000, false, false)
    | Pro100Annual => tier(100, 2500, true, false)
    | Pro200Annual => tier(200, 5000, true, false)
    | Pro400Annual => tier(400, 10000, true, false)
    | Pro800Annual => tier(800, 20000, true, false)
    | Pro1200Annual => tier(1200, 29400, true, false)
    | Pro2000Annual => tier(2000, 48000, true, false)
    | Pro3000Annual => tier(3000, 70500, true, false)
    | Pro4000Annual => tier(4000, 92000, true, false)
    | Pro5000Annual => tier(5000, 112500, true, false)
    | Pro7500Annual => tier(7500, 168800, true, false)
    | Pro10000Annual => tier(10000, 225000, true, false)
    | Business100 => tier(100, 5000, false, true)
    | Business200 => tier(200, 10000, false, true)
    | Business400 => tier(400, 20000, false, true)
    | Business800 => tier(800, 40000, false, true)
    | Business1200 => tier(1200, 58800, false, true)
    | Business2000 => tier(2000, 96000, false, true)
    | Business3000 => tier(3000, 141000, false, true)
    | Business4000 => tier(4000, 184000, false, true)
    | Business5000 => tier(5000, 225000, false, true)
    | Business7500 => tier(7500, 330000, false, true)
    | Business10000 => tier(10000, 430000, false, true)
    | Business100Annual => tier(100, 5000, true, true)
    | Business200Annual => tier(200, 10000, true, true)
    | Business400Annual => tier(400, 20000, true, true)
    | Business800Annual => tier(800, 40000, true, true)
    | Business1200Annual => tier(1200, 58800, true, true)
    | Business2000Annual => tier(2000, 96000, true, true)
    | Business3000Annual => tier(3000, 141000, true, true)
    | Business4000Annual => tier(4000, 184000, true, true)
    | Business5000Annual => tier(5000, 225000, true, true)
    | Business7500Annual => tier(7500, 330000, true, true)
    | Business10000Annual => tier(10000, 430000, true, true)
  }
pure def listedPlan(p: Plan): bool = p == Free or tierOf(p).points > 0
pure def annualPlan(p: Plan): bool = tierOf(p).annual
pure def businessPlan(p: Plan): bool = tierOf(p).business
pure def priceOf(p: Plan): int =
  val offer = tierOf(p)
  offer.monthly * (if (offer.annual) 10 else 1)
pure def isPaid(p: Plan): bool = p != Free
pure val topUpPoints = 50
pure def topUpCents(p: Plan): int = if (tierOf(p).points == 0) 0 else if (businessPlan(p)) 3000 else 1500
pure def lawOnlyFreeCostsNothing(p: Plan): bool = (priceOf(p) == 0) iff not(isPaid(p))
```

### Paid dollars grant 1.5 credits and the trial does not receive a bonus

This cash conversion is preserved for all legacy purchases. New plans
issue their listed points instead. A larger price within the same
family and billing interval buys a larger monthly allowance. Prices
for legacy subscriptions are compared only with each other and Free.

```quint
pure val creditUnits = 2000000
pure val pointUnits = 600000
pure def purchased(cents: int): int = if (cents > 0) cents * 30000 else 0
pure def allowanceOf(p: Plan): int =
  val offer = tierOf(p)
  if (p == Free) 10 * creditUnits else if (offer.points > 0) offer.points * pointUnits else purchased(priceOf(p))
pure def includedCreditCents(p: Plan): int = allowanceOf(p) / 20000
pure def creditCents(units: int): int = if (units <= 0) 0 else units / 20000
pure def pointCents(units: int): int = if (units <= 0) 0 else units / (pointUnits / 100)
pure val qValues = Set(-1, 0, 1, 3, 4, 7, 40, 1200, 20000)
pure def lawALargerPlanGivesMore(a: Plan, b: Plan): bool =
  (priceOf(a) < priceOf(b) and (a == Free or (listedPlan(a) == listedPlan(b) and
    annualPlan(a) == annualPlan(b) and businessPlan(a) == businessPlan(b)))) implies allowanceOf(a) < allowanceOf(b)
pure def lawPointsRoundDown(q: int): bool =
  q >= 0 implies (pointCents(q) * pointUnits <= q * 100 and q * 100 < (pointCents(q) + 1) * pointUnits)
pure def lawShownCallsAreWholeAndRoundedDown(q: int): bool =
  q >= 0 implies (creditCents(q) * 20000 <= q and q < (creditCents(q) + 1) * 20000)
```

### A built app keeps 100 MiB at each of its addresses on Free, 1 GiB on $20 and $25, 5 GiB on $100 and 10 GiB on $200

Each address has its own limit on record contents under the owner's plan.
The cap uses the monthly list price even for yearly plans. Every paid plan
starts at 1 GiB, rises to 5 GiB at $100 and reaches 10 GiB at $200.
The limit is a ceiling. The [database limit](https://developers.cloudflare.com/durable-objects/platform/limits/)
also counts indexes, accounts and temporary copies of Site data. A write
can therefore run out of space before it reaches the plan limit.
A larger monthly price never reduces the limit on record contents. Free builds no
app, so a Free app is one whose owner's paid plan ended: it keeps running
in the smaller room.

```quint
pure val mebibyte = 1048576
pure def addressBytesOf(p: Plan): int =
  val price = tierOf(p).monthly
  if (price == 0) 100 * mebibyte else if (price < 10000) 1024 * mebibyte else if (price < 20000) 5120 * mebibyte else 10240 * mebibyte
pure def largerRoomAvailable(p: Plan): bool = addressBytesOf(p) < addressBytesOf(P200)
pure def lawALargerPlanNeverKeepsLess(a: Plan, b: Plan): bool =
  tierOf(a).monthly <= tierOf(b).monthly implies addressBytesOf(a) <= addressBytesOf(b)
pure def lawEveryPlanKeepsAtLeast100MiB(p: Plan): bool = addressBytesOf(p) >= 100 * mebibyte
```

### Reservations are estimates; the provider receipt determines the charge

Generation reserves its full current model catalog quote for the bounded request, and the picker estimates current market rates from `GET /api/markets`. The historical one/three-credit weights are illustrative prototype fixtures, never production charges or admission thresholds. Build buttons show an estimate rather than a fixed charge. Each repair, retry and helper request reserves separately. No paid request starts with no available
credits, an unresolved prior charge or a reached spending cap.

```quint
pure def weightOf(s: Size): int = if (s == Normal) creditUnits else 3 * creditUnits
pure def lawSizesWeighWhatThePlanTableSays(s: Size): bool =
  weightOf(s) >= 1 and weightOf(High) == 3 * weightOf(Normal)
pure def sizeAllowed(p: Plan, s: Size): bool = isPaid(p) or s == Normal
pure def buildsApps(p: Plan): bool = isPaid(p)
type Work = Send | CreateApp | UpdateApp
pure def costOf(work: Work, s: Size): int =
  if (work == CreateApp) 25 * creditUnits else if (work == UpdateApp) 5 * creditUnits else weightOf(s)
pure def allowed(p: Plan, work: Work, s: Size): bool = if (work == Send) sizeAllowed(p, s) else buildsApps(p)
pure def lawEveryPieceOfWorkUsesSomething(work: Work, s: Size): bool = costOf(work, s) >= 1
pure def lawAPlanThatBuildsHoldsACreateApp(p: Plan, s: Size): bool =
  buildsApps(p) implies costOf(CreateApp, s) <= allowanceOf(p)
```

## Story: Count what the models cost

> As staff, I want authoritative provider costs and exact accumulated
> debits, including failed and cancelled requests.

### Surplus charges 2.5 times actual buyer cost and infrastructure 1.80 times actual cost

`usage.buyer_cost_micro` is microdollars. Missing cost is unknown, never zero.
Reconcile from `GET /v1/requests/{id}` using a key with `requestlog.read`.
An unresolved receipt retains its reservation and prevents new paid work.
User-owned keys and external GitHub Actions have no Slop charge. All Slop
Boat and native runners on Linux, macOS and Windows are infrastructure.
The 1.80 quote offsets the 1.5 purchase bonus, retaining the existing 20
percent cost markup equivalent; compute cost is rounded up only once.

```quint
type UsageKind = SurplusChat | SurplusBuild | Compute
pure def debitOf(kind: UsageKind, buyerMicro: int): int =
  if (buyerMicro < 0) 0 else if (kind == Compute) (buyerMicro * 18 + 4) / 5 else buyerMicro * 5
pure val buyerMicroValues = Set(-1, 0, 1, 4000, 1000000, 4000000)
pure val kindValues = Set(SurplusChat, SurplusBuild, Compute)
pure def lawACallCostsNothingNegative(kind: UsageKind, buyerMicro: int): bool = debitOf(kind, buyerMicro) >= 0
pure def lawGenerationMarkupIsExact(buyerMicro: int): bool =
  buyerMicro >= 0 implies debitOf(SurplusChat, buyerMicro) == buyerMicro * 5
```

### Cached input is priced once in token estimates

The cached count belongs to the input count. The quote uses a cached rate
only for that part of the input. Settlement uses the provider receipt.

```quint
type Rate = { input: int, output: int, cached: int }
pure def cachedPart(input: int, cached: int): int = if (cached < input) cached else input
pure def costOfTokens(rate: Rate, input: int, output: int, cached: int): int =
  (input - cachedPart(input, cached)) * rate.input + output * rate.output + cachedPart(input, cached) * rate.cached
pure val rateValues = Set({ input: 2, output: 10, cached: 1 }, { input: 1, output: 2, cached: 1 })
pure val inputValues = Set(0, 1, 1000)
pure val outputValues = Set(0, 1, 500)
pure val cachedValues = Set(0, 900, 2000)
pure def lawCachedTokensCostNoMoreThanInput(rate: Rate, input: int, output: int, cached: int): bool =
  (output >= 0 and 0 <= cached and cached <= input and 0 <= rate.cached and rate.cached <= rate.input and rate.output >= 0) implies
    (costOfTokens(rate, input, output, cached) <= costOfTokens(rate, input, output, 0) and
     costOfTokens(rate, input, output, cached) == (input - cached) * rate.input + output * rate.output + cached * rate.cached)
```
