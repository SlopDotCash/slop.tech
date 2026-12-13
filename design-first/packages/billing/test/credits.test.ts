// spec/billing/index.md, "Story: Settle provider usage in credits"; spec/billing/prices.md, "Paid dollars grant 1.5 credits and the trial does not receive a bonus"; spec/billing/prices.md, "Surplus charges 2.5 times actual buyer cost and infrastructure 1.80 times actual cost"
import { Effect } from "effect";
import { expect, it } from "vitest";
import { billingHost, senderOf, decodeAccount, initial } from "../src/billing.vibe";
import { driver } from "./drivers/billing.ts";

it('grants paid dollars once and settles provider costs independently of work outcomes (spec/billing/index.md, "Story: Settle provider usage in credits"; spec/billing/prices.md, "Paid dollars grant 1.5 credits and the trial does not receive a bonus"; spec/billing/prices.md, "Surplus charges 2.5 times actual buyer cost and infrastructure 1.80 times actual cost")', async () => {
  await driver.reset();
  expect(await driver.dispatch("wallet", { type: "grantCredits", payment: "invoice_1", cents: 2500 }, "Stripe")).toBe("accepted");
  expect((await driver.observe("wallet")).granted).toBe(initial.granted + 75_000_000);
  expect(await driver.dispatch("wallet", { type: "grantCredits", payment: "invoice_1", cents: 2500 }, "Stripe")).toBe("refused");
  for (const [operation, buyerMicro] of [["one", 1], ["two", 3]] as const) {
    expect(await driver.dispatch("wallet", { type: "authorizeUsage", operation, source: "project", kind: "SurplusChat", reserveUnits: 2_000_000 }, "Platform")).toBe("accepted");
    expect(await driver.dispatch("wallet", { type: "settleUsage", operation, source: "other-project", buyerMicro, request: operation, final: true }, "Platform")).toBe("refused");
    expect(await driver.dispatch("wallet", { type: "settleUsage", operation, source: "project", buyerMicro, request: operation, final: true }, "Person")).toBe("refused");
    expect(await driver.dispatch("wallet", { type: "settleUsage", operation, source: "project", buyerMicro, request: operation, final: true }, "Platform")).toBe("accepted");
    expect(await driver.dispatch("wallet", { type: "settleUsage", operation, source: "project", buyerMicro, request: operation, final: true }, "Platform")).toBe("refused");
  }
  const account = await driver.observe("wallet");
  expect(await driver.dispatch("wallet", { type: "adjustCredits", eventId: "refund_1", payment: "invoice_1", cents: 1000 }, "Stripe")).toBe("accepted");
  expect((await driver.observe("wallet")).granted).toBe(initial.granted + 45_000_000);
  expect(await driver.dispatch("wallet", { type: "adjustCredits", eventId: "refund_1", payment: "invoice_1", cents: 1000 }, "Stripe")).toBe("refused");
  await driver.dispatch("wallet", { type: "adjustCredits", eventId: "early", payment: "invoice_2", cents: 2500 }, "Stripe");
  await driver.dispatch("wallet", { type: "grantCredits", payment: "invoice_2", cents: 2500 }, "Stripe");
  expect((await driver.observe("wallet")).granted).toBe(initial.granted + 45_000_000);
  await driver.dispatch("wallet", { type: "adjustCredits", eventId: "won", payment: "invoice_2", cents: 0 }, "Stripe");
  const restored = await driver.observe("wallet");
  expect(restored.granted).toBe(initial.granted + 120_000_000);
  expect(restored.used).toBe(account.used);
  expect(account.used).toBe(20);
  expect(account.held).toBe(0);
});

it('retains unknown costs, stops new work, and reconciles without a free retry (spec/billing/index.md, "Story: Settle provider usage in credits"; spec/billing/prices.md, "Surplus charges 2.5 times actual buyer cost and infrastructure 1.80 times actual cost")', async () => {
  await driver.reset();
  await driver.dispatch("wallet", { type: "authorizeUsage", operation: "one", source: "project", kind: "SurplusBuild", reserveUnits: 2_000_000 }, "Platform");
  await driver.dispatch("wallet", { type: "settleUsage", operation: "one", source: "project", buyerMicro: -1, request: "req_1", final: true }, "Platform");
  expect((await driver.observe("wallet")).held).toBe(2_000_000);
  expect(await driver.dispatch("wallet", { type: "authorizeUsage", operation: "retry", source: "project", kind: "SurplusBuild", reserveUnits: 2_000_000 }, "Platform")).toBe("refused");
  await driver.dispatch("wallet", { type: "settleUsage", operation: "one", source: "project", buyerMicro: 4_000_000, request: "req_1", final: true }, "Platform");
  const account = await driver.observe("wallet");
  expect(account.used).toBe(20_000_000);
  expect(account.held).toBe(0);
  expect(await driver.dispatch("wallet", { type: "authorizeUsage", operation: "retry", source: "project", kind: "SurplusBuild", reserveUnits: 1 }, "Platform")).toBe("refused");
});

it('settles cumulative compute receipts without charging the same seconds twice (spec/billing/index.md, "Story: Settle provider usage in credits"; spec/billing/prices.md, "Surplus charges 2.5 times actual buyer cost and infrastructure 1.80 times actual cost")', async () => {
  await driver.reset();
  await driver.dispatch("wallet", { type: "authorizeUsage", operation: "boat", source: "project/sha", kind: "Compute", reserveUnits: 2_000_000 }, "Platform");
  for (const [buyerMicro, final] of [[1, false], [2, false], [2, true]] as const) {
    await driver.dispatch("wallet", { type: "settleUsage", operation: "boat", source: "project/sha", buyerMicro, request: "sandbox", final }, "Platform");
  }
  const account = await driver.observe("wallet");
  expect(account.used).toBe(8);
  expect(account.held).toBe(0);
});

it('converts old quarter balances at their paid face value exactly once (spec/billing/index.md, "Story: Settle provider usage in credits")', async () => {
  const { version: _version, granted: _granted, trialRemaining: _trial, usages: _usages, reconcileAt: _at, ...legacy } = initial;
  const migrated = await Effect.runPromise(decodeAccount({ ...legacy, plan: "P20", next: "P20", subscription: "sub_legacy", customer: "cus_legacy", used: 300, held: 60,
    holds: [{ id: "old", quarters: 60, period: 0, by: "Chat" }],
  }));
  expect(migrated.granted).toBe(40_000_000);
  expect(migrated.used).toBe(10_000_000);
  expect(migrated.held).toBe(2_000_000);
  expect(await Effect.runPromise(decodeAccount(migrated))).toEqual(migrated);
  const released = await Effect.runPromise(billingHost.apply({ ...migrated, period: 1 }, { type: "release", hold: "old" }, senderOf("Chat")));
  expect(released.held).toBe(0);
  expect(released.used).toBe(migrated.used);
  const trial = await Effect.runPromise(decodeAccount({ ...legacy, used: 4, held: 0 }));
  expect(trial.granted).toBe(20_000_000);
  expect(trial.used).toBe(2_000_000);
});

it('grants only paid top-ups and preserves purchased credits across trial renewal (spec/billing/index.md, "Story: Settle provider usage in credits"; spec/billing/index.md, "Story: Pay for a domain"; spec/billing/prices.md, "Paid dollars grant 1.5 credits and the trial does not receive a bonus")', async () => {
  await driver.reset();
  await driver.dispatch("wallet", { type: "newPeriod", now: 0, ends: 100 }, "Platform");
  await driver.dispatch("wallet", { type: "topUp", order: "top_up" }, "Person");
  expect((await driver.observe("wallet")).granted).toBe(20_000_000);
  expect(await driver.dispatch("wallet", { type: "orderPaid", eventId: "evt_paid", order: "top_up", payment: "pi_top_up" }, "Person")).toBe("refused");
  await driver.dispatch("wallet", { type: "orderPaid", eventId: "evt_paid", order: "top_up", payment: "pi_top_up" }, "Stripe");
  expect((await driver.observe("wallet")).granted).toBe(95_000_000);
  expect(await driver.dispatch("wallet", { type: "orderPaid", eventId: "evt_duplicate", order: "top_up", payment: "pi_top_up" }, "Stripe")).toBe("refused");
  await driver.dispatch("wallet", { type: "authorizeUsage", operation: "trial", source: "project", kind: "SurplusChat", reserveUnits: 2_000_000 }, "Platform");
  await driver.dispatch("wallet", { type: "settleUsage", operation: "trial", source: "project", buyerMicro: 400_000, request: "receipt", final: true }, "Platform");
  await driver.dispatch("wallet", { type: "newPeriod", now: 100, ends: 200 }, "Platform");
  const account = await driver.observe("wallet");
  expect(account.trialRemaining).toBe(20_000_000);
  expect(account.granted - account.used - account.held).toBe(95_000_000);
  await driver.dispatch("wallet", { type: "topUp", order: "late" }, "Person");
  await driver.dispatch("wallet", { type: "closeAccount" }, "Platform");
  await driver.dispatch("wallet", { type: "orderPaid", eventId: "evt_late", order: "late", payment: "pi_late" }, "Stripe");
  const closed = await driver.observe("wallet");
  expect([closed.granted, closed.orders.at(-1)?.stage]).toEqual([account.granted, "Refunding"]);
});
