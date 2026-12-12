# Prices

The arithmetic of a bill, used by the wallet in [billing](./index.md): how a
meter turns what was used into a day's line, what a line costs, how it
splits, and which alert a spend has reached.
Money is whole cents. Why: [PRD, Pricing](../product/prd.md#pricing).

## Arithmetic of a bill

### Each builder adds one monthly seat and one share of infrastructure credit

Each paid builder costs $25 a month and adds $5 to the workspace's
shared infrastructure credit. Billing members and reviewers are free.
Three builders cost $75 a month and share $15 in credit.

```quint
pure val subscriptionCents = 2500
pure val infrastructureCredit = 500
pure def planUnits(builders: int): int = if (builders > 0) builders else 0

pure def lawEveryBuilderAddsOneSeat(builders: int): bool =
  if (builders > 0) planUnits(builders) == builders else planUnits(builders) == 0
```

### Usage costs what the provider charged plus 20%, rounded down to the cent

Variable-price usage covers builds, previews and production. Slop includes
app generation in the subscription. A provider reading for a model call
(`MeteredInference`) and a call on the user's key or subscription
(`OwnInference`) both cost the customer zero through Slop. Neither earns
markup. A $20.00 Postgres line shows $20.00 and $4.00. Machines have a separate
hourly quote that already includes this markup.

```quint
type Meter = Building | Production | MeteredInference | OwnInference
pure val markupPercent = 20
pure val costValues = Set(0, 3, 100, 480, 2000)

pure def modelCall(meter: Meter): bool = meter == MeteredInference or meter == OwnInference
pure def markup(cost: int, meter: Meter): int =
  if (modelCall(meter) or cost <= 0) 0 else cost * markupPercent / 100
pure def price(cost: int, meter: Meter): int =
  if (modelCall(meter) or cost <= 0) 0 else cost + markup(cost, meter)

pure def lawPriceIsCostPlusTwentyPercent(cost: int, meter: Meter): bool =
  val paid = price(cost, meter)
  if (modelCall(meter) or cost <= 0) paid == 0 and markup(cost, meter) == 0
  else
    (paid == cost + markup(cost, meter) and paid >= cost and
     paid * 100 <= cost * (100 + markupPercent) and paid * 100 > cost * (100 + markupPercent) - 100)
```

### A machine's hourly quote rounds up once and splitting a reading never changes the bill

[Boat sandbox rates](https://docs.boat.dev/pricing) are $0.018, $0.036 and
$0.072 per hour for small, default and large machines. Apply 20% to the
exact hourly amount, then round up to the nearest whole cent. The resulting
hourly quotes are $0.03, $0.05 and $0.09. This tariff covers sandbox time.
CI runners, snapshots and extra starts have different provider prices.

The container fleet requests the default size. Its $0.05 hourly quote
includes $0.036 of provider cost, $0.0072 of markup and $0.0068 of rounding.
Each project carries eligible seconds at this rate across readings, machines and days.
Debit a cent for each completed 720 seconds. No minimum applies per report.
Discard the last fraction when the project ends. A rejected reading adds
no seconds. A retry never adds seconds twice.

```quint
pure val milliPerCent = 1000
pure val smallHourlyMillicents = 1800
pure val defaultHourlyMillicents = 3600
pure val largeHourlyMillicents = 7200
pure val hourSeconds = 3600
pure val providerMillicentsValues = Set(0, 1800, 3600, 7200, 20000)
pure val carryValues = Set(0, 719)
pure val secondsValues = Set(1, 720, 3600)
pure val laterValues = Set(0, 1, 719, 3600)

pure def machineHourlyCents(providerMillicents: int): int =
  if (providerMillicents <= 0) 0 else (providerMillicents * (100 + markupPercent) + 99999) / 100000
pure val secondsPerCent = hourSeconds / machineHourlyCents(defaultHourlyMillicents)
pure def machineDue(carry: int, seconds: int): int =
  if (carry + seconds <= 0) 0 else (carry + seconds) / secondsPerCent
pure def machineCarry(carry: int, seconds: int): int =
  carry + seconds - machineDue(carry, seconds) * secondsPerCent

pure def lawHourlyQuoteIsTheSmallestWholeCent(providerMillicents: int): bool =
  val quoted = machineHourlyCents(providerMillicents) * 100000
  val exact = providerMillicents * (100 + markupPercent)
  providerMillicents >= 0 implies (exact <= quoted and quoted < exact + 100000)
pure def lawMachineReadingsAreAdditive(carry: int, seconds: int, later: int): bool =
  val rest = machineCarry(carry, seconds)
  (carry >= 0 and carry < secondsPerCent and seconds >= 0 and later >= 0) implies and {
    secondsPerCent * machineHourlyCents(defaultHourlyMillicents) == hourSeconds,
    0 <= rest, rest < secondsPerCent,
    machineDue(carry, seconds) + machineDue(rest, later) == machineDue(carry, seconds + later),
    machineCarry(rest, later) == machineCarry(carry, seconds + later),
  }
```

### Device sessions pay by the second without rounding each reading

Browser testing uses the small machine at $0.03 per hour, with a provider
cost of $0.018. Other device tests cost $0.12 per minute, including the
markup on $0.10. Each project carries browser seconds and other device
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
line's markup is 20% of its own provider price, rounded down. Until the day
closes, Billing shows the month's running total from what has accrued so
far, to the cent.

A default machine running all day costs $1.20 at the quoted rate. Over
30 days its provider cost is $25.92 and the customer pays $36.00 before
credits. It never passes through the variable-price calculation a second time.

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
given up, and a line's markup is never more than 20% of its provider's price.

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
  (shown.markup > 0 implies shown.provider == cost) and shown.markup * 100 <= shown.provider * markupPercent and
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
