import { expect, test } from "vitest";
import { agoText, dollars, untilText, usd } from "../src/money.ts";

test("ordinary values format as before", () => {
  expect(usd(123456)).toBe("$1,234.56");
  expect(dollars(123456)).toBe("$1,235");
  expect(untilText(1500)).toBe("1d 1h");
  expect(untilText(65)).toBe("1h 05m");
  expect(agoText(30)).toBe("30m");
});

test("negative and non-finite values stay sane", () => {
  expect(dollars(-250)).toBe("−$3");
  expect(untilText(-90)).toBe("0h 00m");
  expect(untilText(90.7)).toBe("1h 30m");
  expect(agoText(Number.NaN)).toBe("now");
  expect(usd(Number.POSITIVE_INFINITY)).toBe("$0.00");
});
