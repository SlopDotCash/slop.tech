import { Schema } from "effect";
import { expect, test } from "vitest";
import { PaymentPortalUrl } from "../src/plan.ts";

const isPortal = Schema.is(PaymentPortalUrl);

test("ordinary Stripe portal URLs still pass", () => {
  expect(isPortal("https://billing.stripe.com/p/session/abc123")).toBe(true);
  expect(isPortal("https://billing.stripe.com/p/session?secret=xyz")).toBe(true);
});

test("extra path segments, fragments and duplicated secrets are rejected", () => {
  expect(isPortal("https://billing.stripe.com/p/session/abc123/evil")).toBe(false);
  expect(isPortal("https://billing.stripe.com/p/session/abc123#frag")).toBe(false);
  expect(isPortal("https://billing.stripe.com/p/session?secret=a&secret=b")).toBe(false);
});
