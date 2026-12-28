// spec/billing/index.md, "Story: Settle provider usage in credits"; spec/billing/prices.md, "Paid dollars grant 1.5 credits and the trial does not receive a bonus"; spec/billing/prices.md, "Surplus charges 2.5 times actual buyer cost and infrastructure 1.80 times actual cost"
import { Effect } from "effect";
import { expect, it } from "vitest";
import type { Instant } from "@vc/kit";
import { billingClock, billingHost, senderOf, decodeAccount, initial, accountView } from "../src/billing.vibe";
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
  const { lots: _lots, now: _now, portalPlan: _portal, ...cash } = initial;
  const old = { ...cash, version: 2, granted: 95_000_000, used: 10_000_000, receipts: [{ payment: "legacy", paid: 2500, reversed: 0 }] };
  const reopened = await Effect.runPromise(decodeAccount(old));
  expect([accountView(reopened).credits, reopened.lots, reopened.receipts]).toEqual([42.5, [], old.receipts]);
  expect(await Effect.runPromise(decodeAccount(reopened))).toEqual(reopened);
});

it('locks paid top-ups until resubscription and keeps their expiry after reopening (spec/billing/index.md, "Story: Settle provider usage in credits"; spec/billing/index.md, "Story: Pay for a domain")', async () => {
  await driver.reset();
  const made = Date.UTC(2028, 0, 31);
  const ends = Date.UTC(2028, 1, 29);
  const next = Date.UTC(2028, 2, 31);
  const read = async () => accountView(await driver.observe("wallet"));
  expect(await driver.dispatch("wallet", { type: "topUp", order: "free" }, "Person")).toBe("refused");
  const plan = { type: "subscribed", eventId: "evt", customer: "cus", sub: "sub", pair: { plan: "Pro100", nextPlan: "Pro100" }, ending: false, starts: made, ends, made } as const;
  await driver.dispatch("wallet", plan, "Stripe");
  await driver.dispatch("wallet", { type: "topUp", order: "top_up" }, "Person");
  expect((await read()).account.orders.at(-1)?.amount).toBe(1500);
  const paid = { type: "orderPaid", eventId: "evt_paid", order: "top_up", payment: "pi_top_up", made } as const;
  expect(await driver.dispatch("wallet", paid, "Person")).toBe("refused");
  expect(await driver.dispatch("wallet", paid, "Stripe")).toBe("accepted");
  expect((await read()).credits).toBe(25);
  expect(await driver.dispatch("wallet", { ...paid, eventId: "evt_duplicate" }, "Stripe")).toBe("refused");
  await driver.dispatch("wallet", { type: "lapsed", eventId: "ended", sub: "sub", at: ends, ends: next }, "Stripe");
  expect((await read()).credits).toBe(10);
  await driver.dispatch("wallet", { type: "authorizeUsage", operation: "trial", source: "project", kind: "SurplusChat", reserveUnits: 2_000_000 }, "Platform");
  await driver.dispatch("wallet", { type: "settleUsage", operation: "trial", source: "project", buyerMicro: 400_000, request: "receipt", final: true }, "Platform");
  await driver.dispatch("wallet", { type: "newPeriod", now: next, ends: Date.UTC(2028, 3, 30) }, "Platform");
  expect((await read()).credits).toBe(10);
  await driver.dispatch("wallet", { ...plan, eventId: "again", sub: "second", starts: next, ends: Date.UTC(2028, 3, 30), made: next }, "Stripe");
  const resumed = await read();
  expect([resumed.credits, resumed.account.lots[0]?.expires]).toEqual([25, Date.UTC(2029, 0, 31)]);
  const pending = { type: "openOrder", about: "www.shop.example", name: "shop.example", back: "/p/shop/app/domain", amount: 1200 } as const;
  expect(await driver.dispatch("wallet", { ...pending, order: "domain", renewal: false }, "Hosting")).toBe("accepted");
  expect(await driver.dispatch("wallet", { ...pending, order: "renew", renewal: true }, "Hosting")).toBe("accepted");
  await driver.dispatch("wallet", { type: "topUp", order: "late" }, "Person");
  await driver.dispatch("wallet", { type: "closeAccount" }, "Platform");
  await driver.dispatch("wallet", { type: "orderPaid", eventId: "evt_late", order: "late", payment: "pi_late", made: next }, "Stripe");
  const closed = await driver.observe("wallet");
  expect([closed.granted, closed.orders.at(-1)?.stage]).toEqual([resumed.account.granted, "Refunding"]);
  for (const order of ["domain", "renew"]) {
    const payment = { type: "orderPaid", order, eventId: `evt_${order}`, payment: `pi_${order}`, made: next } as const;
    expect(await driver.dispatch("wallet", payment, "Person")).toBe("refused");
    expect(await driver.dispatch("wallet", payment, "Stripe")).toBe("accepted");
    expect(await driver.dispatch("wallet", { ...payment, eventId: `retry_${order}` }, "Stripe")).toBe("refused");
    const settled = await driver.observe("wallet");
    expect(settled.orders.find((item) => item.id === order)).toMatchObject({ stage: "Refunding", payment: payment.payment });
    expect(settled.granted).toBe(closed.granted);
  }
});

it('releases monthly on a leap-day boundary and reconciles an expired reservation against its original payment (spec/billing/index.md, "Paid points roll over until their original expiry and lock when the plan lapses")', async () => {
  await driver.reset();
  const starts = Date.UTC(2028, 0, 31);
  const ends = Date.UTC(2029, 0, 31);
  const subscription = { sub: "sub", starts, ends, made: starts } as const;
  const plan = "Business100Annual";
  const read = async () => accountView(await driver.observe("wallet"));
  const tick = async (now: number) => {
    const { account } = await read();
    const due = billingClock(account, account.now as Instant, now as Instant);
    for (const event of due.events) await driver.dispatch("wallet", event, "Platform");
    return { ...(await read()), next: due.next };
  };
  const invoice = { ...subscription, type: "creditInvoice", plan, payment: "invoice", cents: 50000 } as const;
  expect(await driver.dispatch("wallet", invoice, "Stripe")).toBe("accepted");
  expect((await read()).credits).toBe(10);
  await driver.dispatch("wallet", { ...subscription, type: "subscribed", pair: { plan, nextPlan: plan }, ending: false, eventId: "accepted", customer: "buyer" }, "Stripe");
  expect(await driver.dispatch("wallet", invoice, "Stripe")).toBe("refused");
  expect((await read()).credits).toBe(40);
  const february = await tick(Date.UTC(2028, 1, 29));
  expect([february.credits, february.next]).toEqual([70, Date.UTC(2028, 2, 31)]);
  await driver.dispatch("wallet", { type: "adjustCredits", eventId: "half", payment: invoice.payment, cents: 25000 }, "Stripe");
  expect((await read()).credits).toBe(40);
  await driver.dispatch("wallet", { type: "adjustCredits", eventId: "restored", payment: invoice.payment, cents: 0 }, "Stripe");
  expect((await tick(ends)).credits).toBe(370);
  await driver.dispatch("wallet", { type: "authorizeUsage", operation: "reserved", source: "project", kind: "SurplusChat", reserveUnits: 40_000_000 }, "Platform");
  expect((await tick(Date.UTC(2029, 1, 28))).credits).toBe(10);
  await driver.dispatch("wallet", { type: "settleUsage", operation: "reserved", source: "project", buyerMicro: 400_000, request: "receipt", final: true }, "Platform");
  const settled = await read();
  expect([settled.credits, settled.account.used, settled.account.held]).toEqual([10, 2_000_000, 0]);
});

it('spends the earliest monthly points before a top-up, with an extra month of rollover (spec/billing/index.md, "Paid points roll over until their original expiry and lock when the plan lapses")', async () => {
  await driver.reset();
  const starts = Date.UTC(2028, 0, 31, 12);
  const ends = Date.UTC(2028, 1, 29, 12);
  const expires = Date.UTC(2028, 2, 31, 12);
  const subscription = { sub: "sub", starts, ends, made: starts } as const;
  const plan = "Pro100";
  await driver.dispatch("wallet", { ...subscription, type: "subscribed", pair: { plan, nextPlan: plan }, ending: false, eventId: "started", customer: "buyer" }, "Stripe");
  await driver.dispatch("wallet", { type: "topUp", order: "extra" }, "Person");
  await driver.dispatch("wallet", { type: "orderPaid", eventId: "paid", payment: "pi", order: "extra", made: starts }, "Stripe");
  await driver.dispatch("wallet", { type: "creditInvoice", ...subscription, plan, payment: "month1", cents: 2500 }, "Stripe");
  await driver.dispatch("wallet", { type: "creditInvoice", ...subscription, plan, starts: ends, ends: expires, made: ends, payment: "month2", cents: 2500 }, "Stripe");
  const request = { operation: "run", source: "project" };
  await driver.dispatch("wallet", { type: "authorizeUsage", ...request, kind: "Compute", reserveUnits: 20_000_000 }, "Platform");
  await driver.dispatch("wallet", { type: "settleUsage", ...request, buyerMicro: 5_000_000, request: "meter", final: true }, "Platform");
  const before = await driver.observe("wallet");
  expect([accountView(before).credits, before.lots.map((row) => [row.payment, row.drawn])]).toEqual([76, [["month1", 18_000_000], ["month2", 0], ["pi", 0]]]);
  const due = billingClock(before, before.now as Instant, expires as Instant);
  for (const event of due.events) await driver.dispatch("wallet", event, "Platform");
  expect(accountView(await driver.observe("wallet")).credits).toBe(55);
});
