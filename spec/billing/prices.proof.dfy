lemma lawReversalIsProportional_ensures(granted: int, paid: int, reversed: int)
  ensures (lawReversalIsProportional(granted, paid, reversed) == true)
{
  if granted > 0 && paid > 0 && 0 < reversed < paid {
    var whole := granted / paid;
    var rest := granted % paid;
    assert 0 <= whole && 0 <= rest < paid;
    assert whole * paid + rest == granted;
    assert rest * reversed >= 0;
    var part := (rest * reversed + paid - 1) / paid;
    RoundReversal(rest, reversed, paid);
    assert quotient_billing__prices(granted, paid) == whole;
    assert reversedGrant(granted, paid, reversed) == whole * reversed + part;
    ReversalBounds(whole, rest, paid, reversed, part);
  }
}

lemma ReversalBounds(whole: int, rest: int, paid: int, reversed: int, part: int)
  requires 0 <= whole && 0 < reversed < paid && part <= rest && part * paid >= rest * reversed
  ensures whole * reversed + part <= whole * paid + rest
  ensures (whole * reversed + part) * paid >= (whole * paid + rest) * reversed
{
  assert whole * reversed <= whole * paid;
  assert (whole * reversed + part) * paid == whole * paid * reversed + part * paid;
  assert (whole * paid + rest) * reversed == whole * paid * reversed + rest * reversed;
}

lemma RoundReversal(rest: int, reversed: int, paid: int)
  requires rest >= 0 && 0 < reversed < paid
  ensures (rest * reversed + paid - 1) / paid <= rest
  ensures ((rest * reversed + paid - 1) / paid) * paid >= rest * reversed
{
  var total := rest * reversed + paid - 1;
  var part := total / paid;
  assert total == part * paid + total % paid;
  assert 0 <= total % paid < paid;
  assert rest * reversed <= rest * paid;
  if part > rest {
    assert part * paid >= (rest + 1) * paid;
  }
}

lemma CombinedRemainder(browser: bool, carry: int, seconds: int)
  requires carry >= 0 && seconds >= 0
  ensures deviceCarry(browser, carry, seconds) == deviceCarry(browser, 0, carry + seconds)
{
  if browser {
    assert deviceCarry(browser, carry, seconds) == (carry + seconds) % 3600;
  } else {
    assert deviceCarry(browser, carry, seconds) == (carry + seconds) % 60;
  }
}

lemma lawDeviceReadingsAreAdditive_ensures(browser: bool, carry: int, seconds: int, later: int)
  ensures (lawDeviceReadingsAreAdditive(browser, carry, seconds, later) == true)
{
  if carry >= 0 && carry < devicePeriod(browser) && seconds >= 0 && later >= 0 {
    var whole := (carry + seconds) / devicePeriod(browser);
    var rest := deviceCarry(browser, carry, seconds);
    SplitDeviceTime(browser, carry, seconds);
    DeviceDelta(browser, whole, rest, later, carry + seconds);
    CombinedRemainder(browser, rest, later);
    CombinedRemainder(browser, carry, seconds + later);
  }
}

lemma DeviceDelta(browser: bool, whole: int, rest: int, later: int, elapsed: int)
  requires whole >= 0 && rest >= 0 && later >= 0
  requires elapsed == whole * devicePeriod(browser) + rest
  ensures deviceCents(browser, elapsed + later) - deviceCents(browser, elapsed) == deviceDue(browser, rest, later)
  ensures deviceProvider(browser, elapsed + later) - deviceProvider(browser, elapsed) == deviceProviderMilli(browser, rest, later)
  ensures deviceCarry(browser, 0, elapsed + later) == deviceCarry(browser, 0, rest + later)
{
  WholeDevicePeriods(browser, whole, rest);
  WholeDevicePeriods(browser, whole, rest + later);
  assert elapsed + later == whole * devicePeriod(browser) + (rest + later);
}

lemma SplitDeviceTime(browser: bool, carry: int, seconds: int)
  requires carry >= 0 && seconds >= 0
  ensures (carry + seconds) / devicePeriod(browser) >= 0
  ensures 0 <= deviceCarry(browser, carry, seconds) < devicePeriod(browser)
  ensures carry + seconds == (carry + seconds) / devicePeriod(browser) * devicePeriod(browser) + deviceCarry(browser, carry, seconds)
{
  if browser {
    assert deviceCarry(browser, carry, seconds) == (carry + seconds) % 3600;
  } else {
    assert deviceCarry(browser, carry, seconds) == (carry + seconds) % 60;
  }
}

lemma WholeDevicePeriods(browser: bool, whole: int, tail: int)
  requires whole >= 0 && tail >= 0
  ensures deviceCents(browser, whole * devicePeriod(browser) + tail) ==
    whole * deviceCents(browser, devicePeriod(browser)) + deviceCents(browser, tail)
  ensures deviceProvider(browser, whole * devicePeriod(browser) + tail) ==
    whole * deviceProvider(browser, devicePeriod(browser)) + deviceProvider(browser, tail)
  ensures deviceCarry(browser, 0, whole * devicePeriod(browser) + tail) == deviceCarry(browser, 0, tail)
{
  if browser {
    assert machineHourlyCents(smallHourlyMillicents) == 4;
    assert (whole * 3600 + tail) / 3600 == whole + tail / 3600;
    assert ((whole * 3600 + tail) * 4) / 3600 == whole * 4 + (tail * 4) / 3600;
    assert ((whole * 3600 + tail) * 1800) / 3600 == whole * 1800 + (tail * 1800) / 3600;
  } else {
    assert price(nativeMinuteCents, Building) == 18;
    assert (whole * 60 + tail) / 60 == whole + tail / 60;
    assert ((whole * 60 + tail) * 18) / 60 == whole * 18 + (tail * 18) / 60;
    assert ((whole * 60 + tail) * 10000) / 60 == whole * 10000 + (tail * 10000) / 60;
  }
}
