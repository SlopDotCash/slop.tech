# Plans

The table the [billing](./index.md) account reads: what each plan costs a
month, how many calls it gives, which sizes it sends at, whether it builds
apps, and what a send, Create app and Update app use. A send at Medium is
one call. Calls are kept in quarters, so a send at Tiny or Small is a whole
number too, and shown as whole calls, rounded down. Money is whole cents.
The numbers are defaults until real cost is measured.
Why: [PRD, Plans](../product/prd.md#plans).

## Story: Know what a plan gives

> As a person choosing a plan, I want each plan to be one monthly price and
> one number of calls, so that I know before I pay what I can do with it.

### There are four plans: Free, and $20, $100 and $200 a month

A plan has no other name than its price.

```quint
import sizes.* from "../models/sizes"
type Plan = Free | P20 | P100 | P200
pure val plans: List[Plan] = [Free, P20, P100, P200]

pure def priceOf(p: Plan): int = if (p == P20) 2000 else if (p == P100) 10000 else if (p == P200) 20000 else 0
pure def isPaid(p: Plan): bool = p != Free

pure def lawOnlyFreeCostsNothing(p: Plan): bool = (priceOf(p) == 0) iff not(isPaid(p))
```

### A plan gives 10, 300, 2,000 or 5,000 calls a month, kept in quarters and shown as whole calls rounded down

A plan that costs more gives more calls.

```quint
pure val quarters = 4
pure def callsOf(p: Plan): int = if (p == P20) 300 else if (p == P100) 2000 else if (p == P200) 5000 else 10
pure def allowanceOf(p: Plan): int = callsOf(p) * quarters
pure def shownCalls(q: int): int = if (q <= 0) 0 else q / quarters

pure val qValues = Set(-1, 0, 1, 3, 4, 7, 40, 1200)

pure def lawALargerPlanGivesMore(a: Plan, b: Plan): bool =
  priceOf(a) < priceOf(b) implies allowanceOf(a) < allowanceOf(b)
pure def lawShownCallsAreWholeAndRoundedDown(q: int): bool =
  q >= 0 implies (shownCalls(q) * quarters <= q and q < (shownCalls(q) + 1) * quarters)
```

### One send uses a quarter of a call at Tiny or Small, one call at Medium and three at Large

```quint
pure def weightOf(s: Size): int = if (s == Medium) quarters else if (s == Large) 3 * quarters else 1

pure def lawSizesWeighWhatThePlanTableSays(s: Size): bool =
  weightOf(s) >= 1 and weightOf(Large) == 3 * weightOf(Medium) and weightOf(Medium) == quarters and
  weightOf(Tiny) == weightOf(Small) and weightOf(Small) * quarters == weightOf(Medium)
```

### Free sends at Medium only and builds no app; a paid plan sends at every size and builds

```quint
pure def sizeAllowed(p: Plan, s: Size): bool = isPaid(p) or s == Medium
pure def buildsApps(p: Plan): bool = isPaid(p)
```

### Create app uses 25 calls and Update app 5, on any plan that builds

What a piece of work uses is fixed before it starts, and shown on its
button. A plan's month always holds at least one Create app.

```quint
type Work = Send | CreateApp | UpdateApp
pure def costOf(work: Work, s: Size): int =
  if (work == CreateApp) 25 * quarters else if (work == UpdateApp) 5 * quarters else weightOf(s)
pure def allowed(p: Plan, work: Work, s: Size): bool = if (work == Send) sizeAllowed(p, s) else buildsApps(p)

pure def lawEveryPieceOfWorkUsesSomething(work: Work, s: Size): bool = costOf(work, s) >= 1
pure def lawAPlanThatBuildsHoldsACreateApp(p: Plan, s: Size): bool =
  buildsApps(p) implies costOf(CreateApp, s) <= allowanceOf(p)
```

## Story: Count what the models cost

> As staff, I want each recorded call priced from its tokens at its size's
> rate, so that what a person pays can be set against what their calls
> cost.

### A call costs its input, output and cached tokens at its size's rate, in millionths of a cent

The rates are cents per million tokens, the gateway's list prices as
defaults until measured cost replaces them. The cached tokens are part of
the input the gateway counts, so they are priced once, at the cached rate,
and only the rest of the input at the input rate.

```quint
type Rate = { input: int, output: int, cached: int }
pure def rateOf(s: Size): Rate =
  if (s == Tiny) { input: 30, output: 120, cached: 3 }
  else if (s == Small) { input: 100, output: 500, cached: 10 }
  else if (s == Medium) { input: 300, output: 1500, cached: 30 }
  else { input: 500, output: 2500, cached: 50 }
pure def cachedPart(input: int, cached: int): int = if (cached < input) cached else input
pure def costOfTokens(s: Size, input: int, output: int, cached: int): int =
  (input - cachedPart(input, cached)) * rateOf(s).input + output * rateOf(s).output + cachedPart(input, cached) * rateOf(s).cached

pure val inputValues = Set(0, 1, 1000)
pure val outputValues = Set(0, 1, 500)
pure val cachedValues = Set(0, 900, 2000)

pure def lawACallCostsNothingNegative(s: Size, input: int, output: int, cached: int): bool =
  (input >= 0 and output >= 0 and cached >= 0) implies costOfTokens(s, input, output, cached) >= 0

pure def lawCachedTokensCostNoMoreThanInput(s: Size, input: int, output: int, cached: int): bool =
  (output >= 0 and 0 <= cached and cached <= input) implies
    (costOfTokens(s, input, output, cached) <= costOfTokens(s, input, output, 0) and
     costOfTokens(s, input, output, cached) == (input - cached) * rateOf(s).input + output * rateOf(s).output + cached * rateOf(s).cached)
```
