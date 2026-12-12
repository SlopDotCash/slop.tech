lemma lawDeviceReadingsAreAdditive_ensures(browser: bool, carry: int, seconds: int, later: int)
  ensures (lawDeviceReadingsAreAdditive(browser, carry, seconds, later) == true)
{
  if carry >= 0 && carry < devicePeriod(browser) && seconds >= 0 && later >= 0 {
    var period := devicePeriod(browser);
    var whole := (carry + seconds) / period;
    var rest := deviceCarry(browser, carry, seconds);
    SplitDeviceTime(browser, carry, seconds);
    WholeDevicePeriods(browser, whole, rest);
    WholeDevicePeriods(browser, whole, rest + later);
    assert carry + (seconds + later) == whole * period + (rest + later);
    assert deviceDue(browser, rest, later) ==
      deviceCents(browser, carry + (seconds + later)) - deviceCents(browser, carry + seconds);
    assert deviceProviderMilli(browser, rest, later) ==
      deviceProvider(browser, carry + (seconds + later)) - deviceProvider(browser, carry + seconds);
    assert deviceCarry(browser, rest, later) == deviceCarry(browser, 0, rest + later);
    assert deviceCarry(browser, carry, seconds + later) == deviceCarry(browser, 0, whole * period + (rest + later));
  }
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
    assert machineHourlyCents(smallHourlyMillicents) == 3;
    assert (whole * 3600 + tail) / 3600 == whole + tail / 3600;
    assert ((whole * 3600 + tail) * 3) / 3600 == whole * 3 + (tail * 3) / 3600;
    assert ((whole * 3600 + tail) * 1800) / 3600 == whole * 1800 + (tail * 1800) / 3600;
  } else {
    assert price(nativeMinuteCents, Building) == 12;
    assert (whole * 60 + tail) / 60 == whole + tail / 60;
    assert ((whole * 60 + tail) * 12) / 60 == whole * 12 + (tail * 12) / 60;
    assert ((whole * 60 + tail) * 10000) / 60 == whole * 10000 + (tail * 10000) / 60;
  }
}
