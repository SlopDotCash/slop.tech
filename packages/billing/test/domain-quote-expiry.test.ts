import { Schema } from "effect";
import { expect, test } from "vitest";
import { QuoteResult } from "../src/domain-order.ts";

const isQuote = Schema.is(QuoteResult);
const quote = { registrationCents: 100, renewalCents: 100 };

test("a live quote expiry still passes", () => {
  expect(isQuote({ ...quote, expiresAt: 1_800_000_000 })).toBe(true);
});

test("zero and negative expiries are rejected", () => {
  expect(isQuote({ ...quote, expiresAt: 0 })).toBe(false);
  expect(isQuote({ ...quote, expiresAt: -1 })).toBe(false);
});
