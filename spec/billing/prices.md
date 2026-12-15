# Prices

The arithmetic of a bill, used by the wallet in [billing](./index.md): how a
meter turns what was used into a day's line, what a line costs, how it
splits, and which alert a spend has reached.
Stripe money is whole USD cents. Wallet amounts are hundredths of a credit; one credit has a $1 face value. Why: [PRD, Pricing](../product/prd.md#pricing).

## Arithmetic of a bill

### Every workspace point covers thirty hundredths of a service credit

Workspace subscriptions and extra point bundles state an allowance in
points. The wallet uses integer hundredths of a service credit. One point
funds 30 of these units. A 50-point pack therefore funds 15 credits and a
100-point monthly release funds 30 credits. The number of eligible members
never changes either amount. No points are issued for a missing allowance.

```quint
pure val pointUnits = 30
pure val pointsValues = Set(-1, 0, 50, 100, 10000)
pure def bundleCredits(points: int): int = if (points > 0) points * pointUnits else 0
pure def lawEveryPointFundsThirtyWalletUnits(points: int): bool =
  if (points > 0) bundleCredits(points) == points * 30 and bundleCredits(points) / pointUnits == points
  else bundleCredits(points) == 0
```

### Each builder adds one monthly seat and one share of infrastructure credit

Under an existing per-builder contract, each paid builder costs $25 a
month and grants 37.5 shared credits. Legacy subscriptions, their
prorations and earlier prepaid wallet top-ups grant 1.5 credits per dollar.
Domain deposits use the same rate for cap and refund accounting. A $10
deposit records 15 restricted credits and buys no workspace points.
Billing members and reviewers are free.
Three builders cost $75 a month and share 112.5 credits. Existing balances
retain their units and value. Trial grants are unchanged.

```quint
pure val subscriptionCents = 2500
pure val infrastructureCredit = 3750
pure def creditGrant(cents: int): int = if (cents <= 0) 0 else cents * 3 / 2
pure def refundableCash(remaining: int, granted: int, paid: int): int =
  if (remaining <= 0 or granted <= 0 or paid <= 0) 0
  else if (remaining >= granted) paid else remaining * paid / granted
pure def reversedGrant(granted: int, paid: int, reversed: int): int =
  if (granted <= 0 or paid <= 0 or reversed <= 0) 0
  else if (reversed >= paid) granted
  else (granted / paid) * reversed + ((granted - (granted / paid) * paid) * reversed + paid - 1) / paid
pure def lawCreditBonusCannotBeCashedOut(cents: int): bool =
  cents > 0 implies creditGrant(cents) >= cents and refundableCash(creditGrant(cents), creditGrant(cents), cents) == cents
pure def lawReversalIsProportional(granted: int, paid: int, reversed: int): bool =
  (granted >= 0 and paid > 0 and reversed >= 0 and reversed <= paid) implies
    reversedGrant(granted, paid, reversed) <= granted and
    reversedGrant(granted, paid, reversed) * paid >= granted * reversed
pure def planUnits(builders: int): int = if (builders > 0) builders else 0

pure def lawEveryBuilderAddsOneSeat(builders: int): bool =
  if (builders > 0) planUnits(builders) == builders else planUnits(builders) == 0
```

### Usage charges infrastructure at 1.8 times cost and metered inference at 2.5 times cost

Infrastructure debits 1.8 credits per dollar of provider cost. With 1.5 credits
per paid dollar this retains the prior 20% equivalent markup on cash cost.
Free prompt reservations never debit the wallet. Metered Surplus
generation (`MeteredInference`) debits its actual `buyer_cost_micro`
with 150% markup, or cost times 5/2. The usage receiver accumulates fractional
amounts before debiting hundredths of a credit. User-key or subscription
inference (`OwnInference`) is free. GitHub Actions billed by GitHub incurs
no Slop debit; internal runners on every OS use the infrastructure rate.
A $20.00 infrastructure line debits 36 credits. Machines have a separate
hourly quote that already includes this multiplier.

```quint
type Meter = Building | Production | MeteredInference | OwnInference
pure val markupPercent = 80
pure val inferenceMarkupPercent = 150
pure def meterMarkupPercent(meter: Meter): int = if (meter == MeteredInference) inferenceMarkupPercent else markupPercent
pure val costValues = Set(0, 3, 100, 480, 2000)

pure def modelCall(meter: Meter): bool = meter == MeteredInference or meter == OwnInference
pure def markup(cost: int, meter: Meter): int =
  if (meter == OwnInference or cost <= 0) 0 else cost * meterMarkupPercent(meter) / 100
pure def price(cost: int, meter: Meter): int =
  if (meter == OwnInference or cost <= 0) 0 else cost + markup(cost, meter)

pure def lawPriceAppliesTheMetersMarkup(cost: int, meter: Meter): bool =
  val paid = price(cost, meter)
  if (meter == OwnInference or cost <= 0) paid == 0 and markup(cost, meter) == 0
  else
    (paid == cost + markup(cost, meter) and paid >= cost and
     paid * 100 <= cost * (100 + meterMarkupPercent(meter)) and paid * 100 > cost * (100 + meterMarkupPercent(meter)) - 100)
```

### A machine's hourly quote rounds up once and splitting a reading never changes the bill

[Boat sandbox rates](https://docs.boat.dev/pricing) are $0.018, $0.036 and
$0.072 per hour for small, default and large machines. Multiply the
exact hourly amount by 1.80, then round up to the nearest whole cent. The resulting
hourly quotes are 0.04, 0.07 and 0.13 credits. This tariff covers sandbox time.
CI runners, snapshots and extra starts have different provider prices.

The container fleet requests the default size. Its 0.07 credit hourly quote
is $0.036 of provider cost times 1.80, or 0.0648 credits, rounded up once.
Each project carries a numerator in 1/3600 of a hundredth of a credit
across readings, machines and days. Add seven units per eligible second
and debit each completed 3600 units. Legacy carry in seconds at the old
0.05 credit hourly rate migrates by multiplying by five, preserving the
accrued value without repricing past seconds. No minimum applies per report.
Discard the last fraction when the project ends. A rejected reading adds
no seconds. A retry never adds seconds twice.

```quint
pure val milliPerCent = 1000
pure val smallHourlyMillicents = 1800
pure val defaultHourlyMillicents = 3600
pure val largeHourlyMillicents = 7200
pure val hourSeconds = 3600
pure val providerMillicentsValues = Set(0, 1800, 3600, 7200, 20000)
pure val carryValues = Set(0, 3595, 3599)
pure val secondsValues = Set(1, 720, 3600)
pure val laterValues = Set(0, 1, 719, 3600)

pure def machineHourlyCents(providerMillicents: int): int =
  if (providerMillicents <= 0) 0 else (providerMillicents * (100 + markupPercent) + 99999) / 100000
pure val secondsPerCent = hourSeconds
pure def migrateMachineCarry(seconds: int): int = seconds * 5
pure def machineDue(carry: int, seconds: int): int =
  if (carry + seconds * machineHourlyCents(defaultHourlyMillicents) <= 0) 0
  else (carry + seconds * machineHourlyCents(defaultHourlyMillicents)) / secondsPerCent
pure def machineCarry(carry: int, seconds: int): int =
  carry + seconds * machineHourlyCents(defaultHourlyMillicents) - machineDue(carry, seconds) * secondsPerCent

pure def lawHourlyQuoteIsTheSmallestWholeCent(providerMillicents: int): bool =
  val quoted = machineHourlyCents(providerMillicents) * 100000
  val exact = providerMillicents * (100 + markupPercent)
  providerMillicents >= 0 implies (exact <= quoted and quoted < exact + 100000)
pure def lawMachineReadingsAreAdditive(carry: int, seconds: int, later: int): bool =
  val rest = machineCarry(carry, seconds)
  (carry >= 0 and carry < secondsPerCent and seconds >= 0 and later >= 0) implies and {
    secondsPerCent == hourSeconds,
    0 <= rest, rest < secondsPerCent,
    machineDue(carry, seconds) + machineDue(rest, later) == machineDue(carry, seconds + later),
    machineCarry(rest, later) == machineCarry(carry, seconds + later),
  }
```

### Runtime and model charges keep fractions across receipts

A credit is 180,000,000 ticks, so all quoted rates are exact integers.
An Apple runner costs $0.08 per minute and a Windows runner $0.008.
Linux and Android use the default sandbox quote. A model unit is one
microdollar of actual Surplus buyer cost. Carry the remainder after each
whole hundredth of a credit and each provider millicent. For signed inputs,
round the whole amount down and keep a nonnegative remainder.

```quint
type UsageRate = SurplusCost | BoatRuntime | AppleRuntime | WindowsRuntime
type UsageLine = { due: int, providerMilli: int, creditCarry: int, costCarry: int }
pure val ticksPerHundredth = 1800000
pure val ticksPerMillicent = 1800
pure def providerTicks(rate: UsageRate): int =
  if (rate == SurplusCost) 180 else if (rate == AppleRuntime) 240000
  else if (rate == WindowsRuntime) 24000 else ticksPerMillicent * defaultHourlyMillicents / hourSeconds
pure def retailTicks(rate: UsageRate): int =
  if (rate == BoatRuntime) machineHourlyCents(defaultHourlyMillicents) * ticksPerHundredth / hourSeconds
  else providerTicks(rate) * (100 + (if (rate == SurplusCost) inferenceMarkupPercent else markupPercent)) / 100
pure def usageLine(rate: UsageRate, units: int, creditCarry: int, costCarry: int): UsageLine =
  val retail = units * retailTicks(rate) + creditCarry
  val cost = units * providerTicks(rate) + costCarry
  val creditLeft = ((retail % ticksPerHundredth) + ticksPerHundredth) % ticksPerHundredth
  val costLeft = ((cost % ticksPerMillicent) + ticksPerMillicent) % ticksPerMillicent
  { due: (retail - creditLeft) / ticksPerHundredth, providerMilli: (cost - costLeft) / ticksPerMillicent,
    creditCarry: creditLeft, costCarry: costLeft }
pure def lawSettlementConservesFractions(rate: UsageRate, units: int, creditCarry: int, costCarry: int): bool =
  val reading = usageLine(rate, units, creditCarry, costCarry)
  and {
    reading.due * ticksPerHundredth + reading.creditCarry == units * retailTicks(rate) + creditCarry,
    reading.providerMilli * ticksPerMillicent + reading.costCarry == units * providerTicks(rate) + costCarry,
    0 <= reading.creditCarry, reading.creditCarry < ticksPerHundredth,
    0 <= reading.costCarry, reading.costCarry < ticksPerMillicent,
  }
```

### Cache keeps fractional byte-hour charges for each project

The gateway counts 1,073,741,824 bytes per GB, up to 20 GB per organization.
A GB-month is 720 GB-hours at $0.015 of provider cost. The infrastructure
markup makes that 0.027 credits or 0.09 points. Each GB-hour therefore costs
3,750 provider ticks and 6,750 retail ticks. Multiply by the project's
verified bytes before dividing by the bytes per GB. Carry both remainders
separately across keys, hours and days, independently of runtime and models.
Each hourly reading settles only completed provider millicents and wallet
hundredths. A daily line sums those readings with no further rounding or markup.

```quint
pure val cacheGbBytes = 1073741824
pure val cacheQuotaBytes = 20 * cacheGbBytes
pure val cacheProviderTicks = 1500 * ticksPerMillicent / 720
pure val cacheRetailTicks = cacheProviderTicks * (100 + markupPercent) / 100
pure val cacheCreditScale = ticksPerHundredth * cacheGbBytes
pure val cacheCostScale = ticksPerMillicent * cacheGbBytes
pure def cacheLine(bytes: int, creditCarry: int, costCarry: int): UsageLine =
  val retail = bytes * cacheRetailTicks + creditCarry
  val cost = bytes * cacheProviderTicks + costCarry
  val creditLeft = ((retail % cacheCreditScale) + cacheCreditScale) % cacheCreditScale
  val costLeft = ((cost % cacheCostScale) + cacheCostScale) % cacheCostScale
  { due: (retail - creditLeft) / cacheCreditScale, providerMilli: (cost - costLeft) / cacheCostScale,
    creditCarry: creditLeft, costCarry: costLeft }
pure def lawCacheSettlementConservesByteHours(bytes: int, creditCarry: int, costCarry: int): bool =
  val line = cacheLine(bytes, creditCarry, costCarry)
  and {
    line.due * cacheCreditScale + line.creditCarry == bytes * cacheRetailTicks + creditCarry,
    line.providerMilli * cacheCostScale + line.costCarry == bytes * cacheProviderTicks + costCarry,
    0 <= line.creditCarry, line.creditCarry < cacheCreditScale,
    0 <= line.costCarry, line.costCarry < cacheCostScale,
  }
```

### Device sessions pay by the second without rounding each reading

Browser testing uses the small machine at 0.04 credits per hour, with a provider
cost of $0.018. Other device tests on iOS, Android, macOS, Windows and Linux cost
0.18 credits per minute, including the multiplier on $0.10. Each project carries browser seconds and other device
seconds separately across sessions. Count the new whole cents and the new
whole thousandths of a cent of provider cost since the last reading.
One complete hour or minute leaves no fraction of either.

```quint
pure val nativeMinuteCents = 10
pure val minuteSeconds = 60
pure def devicePeriod(browser: bool): int = if (browser) hourSeconds else minuteSeconds
pure def deviceCarry(browser: bool, carry: int, seconds: int): int =
  val period = devicePeriod(browser)
  carry + seconds - (carry + seconds) / period * period
pure def deviceCents(browser: bool, elapsed: int): int =
  if (browser) elapsed * machineHourlyCents(smallHourlyMillicents) / hourSeconds
  else elapsed * price(nativeMinuteCents, Building) / minuteSeconds
pure def deviceProvider(browser: bool, elapsed: int): int =
  if (browser) elapsed * smallHourlyMillicents / hourSeconds
  else elapsed * nativeMinuteCents * milliPerCent / minuteSeconds
pure def deviceDue(browser: bool, carry: int, seconds: int): int =
  deviceCents(browser, carry + seconds) - deviceCents(browser, carry)
pure def deviceProviderMilli(browser: bool, carry: int, seconds: int): int =
  deviceProvider(browser, carry + seconds) - deviceProvider(browser, carry)

pure def lawDeviceReadingsAreAdditive(browser: bool, carry: int, seconds: int, later: int): bool =
  val rest = deviceCarry(browser, carry, seconds)
  (carry >= 0 and carry < devicePeriod(browser) and seconds >= 0 and later >= 0) implies and {
    0 <= rest, rest < devicePeriod(browser),
    deviceDue(browser, carry, seconds) + deviceDue(browser, rest, later) == deviceDue(browser, carry, seconds + later),
    deviceProviderMilli(browser, carry, seconds) + deviceProviderMilli(browser, rest, later) == deviceProviderMilli(browser, carry, seconds + later),
    deviceCarry(browser, rest, later) == deviceCarry(browser, carry, seconds + later),
  }
```

### A meter's line for a day is what it accrued, rounded down to whole cents, with the fraction carried to its next day

A variable-price meter accrues what the provider charges in thousandths of a cent, one
reading at a time, such as a request or a minute. When a day closes, each meter that
accrued anything gets one line for that day: its provider price is what it
accrued, with the fraction of a cent it carried in from the day before,
rounded down to whole cents, and the fraction left is carried into its next
day. When the resource ends, the fraction left is never charged. So the
lines of a meter add up to what it accrued, rounded down to the cent, and a
line's markup follows its meter's rate on its own provider price, rounded down. Until the day
closes, Billing shows the month's running total from what has accrued so
far, to the cent.

A default machine running all day costs 1.68 credits at the quoted rate. Over
30 days its provider cost is $25.92 and the wallet pays 50.40 credits. It never passes through the variable-price calculation a second time.

```quint
pure val accruedValues = Set(0, 999, 86400, 86800, 2592000)
pure val carriedInValues = Set(0, 400, 999)
pure val nextDayValues = Set(0, 600, 86400)

pure def dayLine(accrued: int): int = if (accrued <= 0) 0 else accrued / milliPerCent
pure def carriedOver(accrued: int): int = if (accrued <= 0) 0 else accrued - dayLine(accrued) * milliPerCent

pure def lawADaysLineIsWhatItAccruedRoundedDown(accrued: int): bool =
  accrued >= 0 implies
    (dayLine(accrued) * milliPerCent + carriedOver(accrued) == accrued and
     0 <= carriedOver(accrued) and carriedOver(accrued) < milliPerCent)
pure def lawAMetersLinesAddUpToWhatItAccrued(carriedIn: int, accrued: int, nextDay: int): bool =
  val first = carriedIn + accrued
  val second = nextDay + carriedOver(first)
  (carriedIn >= 0 and accrued >= 0 and nextDay >= 0) implies
    dayLine(first) + dayLine(second) == (carriedIn + accrued + nextDay) / milliPerCent
```

### A line of the bill is the provider's price and the markup apart, and never more than the wallet held

A line is one meter's day and what was taken for it. A charge cut short by
an emptying wallet pays the provider's price first, so the markup is what is
given up, and a line's markup never exceeds its meter's rate.

```quint
type Line = { provider: int, markup: int }
pure val heldValues = Set(0, 50, 550, 5000)

pure def atMost(a: int, b: int): int = if (a < b) a else b
pure def billLine(cost: int, meter: Meter, held: int): Line =
  val taken = if (held > 0) atMost(price(cost, meter), held) else 0
  val toProvider = atMost(taken, price(cost, meter) - markup(cost, meter))
  { provider: toProvider, markup: taken - toProvider }

pure def lawALineIsTheProvidersPriceThenTheMarkup(cost: int, meter: Meter, held: int): bool =
  val shown = billLine(cost, meter, held)
  0 <= shown.provider and (shown.provider > 0 implies shown.provider <= cost) and
  0 <= shown.markup and shown.markup <= markup(cost, meter) and
  (shown.markup > 0 implies shown.provider == cost) and shown.markup * 100 <= shown.provider * meterMarkupPercent(meter) and
  (held >= 0 implies shown.provider + shown.markup == atMost(price(cost, meter), held))
```

### An alert is due at 50%, 80% and 100% of a cap, and its level never falls as spend grows

```quint
pure val spentValues = Set(0, 250, 400, 500, 2600)
pure val moreValues = Set(0, 1, 150, 2000)
pure val capValues = Set(0, 100, 500, 2000, 5000)

pure def alertLevel(spent: int, cap: int): int =
  if (spent >= cap) 100 else if (spent * 5 >= cap * 4) 80 else if (spent * 2 >= cap) 50 else 0

pure def lawAlertsFollowSpend(spent: int, more: int, cap: int): bool =
  ((alertLevel(spent, cap) == 100) iff (spent >= cap)) and
  (more >= 0 implies alertLevel(spent + more, cap) >= alertLevel(spent, cap))
```
