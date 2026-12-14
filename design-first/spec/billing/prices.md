# Plans

A credit has one dollar of face value. Paid subscriptions, paid proration
and top-ups grant 1.5 credits per dollar received. Trial value is unchanged:
the legacy ten-call trial becomes ten credits, with no purchase bonus.
Balances use half-microcredits (2,000,000 units per credit), so every
2.5-times Surplus microdollar charge is exact, including sub-cent remainders.

## Story: Know what a plan gives

> As a person choosing a plan, I want to see its included credits and the
> actual usage prices before paying.

### Free and paid plans include credits; Builder costs $25 for 37.5 credits

P20 remains a legacy Stripe plan. New customers choose Builder, P100 or
P200; legacy subscribers keep their price and receive the same 1.5 bonus
on subsequent paid invoices. A paid plan is not itself proof of payment.

```quint
import sizes.* from "../models/sizes"
type Plan = Free | P20 | Builder | P100 | P200
pure val plans: List[Plan] = [Free, Builder, P100, P200]
pure def listedPlan(p: Plan): bool = plans.some(offered => offered == p)
pure def priceOf(p: Plan): int = if (p == P20) 2000 else if (p == Builder) 2500 else if (p == P100) 10000 else if (p == P200) 20000 else 0
pure def isPaid(p: Plan): bool = p != Free
pure def lawOnlyFreeCostsNothing(p: Plan): bool = (priceOf(p) == 0) iff not(isPaid(p))
```

### Paid dollars grant 1.5 credits and the trial does not receive a bonus

```quint
pure val creditUnits = 2000000
pure def purchased(cents: int): int = if (cents > 0) cents * 30000 else 0
pure def allowanceOf(p: Plan): int = if (p == Free) 10 * creditUnits else purchased(priceOf(p))
pure def includedCreditCents(p: Plan): int = allowanceOf(p) / 20000
pure def creditCents(units: int): int = if (units <= 0) 0 else units / 20000
pure val qValues = Set(-1, 0, 1, 3, 4, 7, 40, 1200, 20000)
pure def lawALargerPlanGivesMore(a: Plan, b: Plan): bool =
  priceOf(a) < priceOf(b) implies allowanceOf(a) < allowanceOf(b)
pure def lawShownCallsAreWholeAndRoundedDown(q: int): bool =
  q >= 0 implies (creditCents(q) * 20000 <= q and q < (creditCents(q) + 1) * 20000)
```

### A built app keeps 100 MiB at each of its addresses on Free, 1 GiB on $20 and $25, 5 GiB on $100 and 10 GiB on $200

Each address has its own limit on record contents under the owner's plan.
The limit is a ceiling. The [database limit](https://developers.cloudflare.com/durable-objects/platform/limits/)
also counts indexes, accounts and temporary copies of Site data. A write
can therefore run out of space before it reaches the plan limit.
A larger plan never reduces the limit on record contents. Free builds no
app, so a Free app is one whose owner's paid plan ended: it keeps running
in the smaller room.

```quint
pure val mebibyte = 1048576
pure def addressBytesOf(p: Plan): int =
  if (p == Free) 100 * mebibyte else if (p == P100) 5120 * mebibyte else if (p == P200) 10240 * mebibyte else 1024 * mebibyte
pure def lawALargerPlanNeverKeepsLess(a: Plan, b: Plan): bool =
  priceOf(a) <= priceOf(b) implies addressBytesOf(a) <= addressBytesOf(b)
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
