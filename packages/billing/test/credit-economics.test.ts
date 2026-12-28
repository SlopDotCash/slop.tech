// spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Story: Never be surprised by a bill"; spec/billing/index.md, "Story: Watch each organization's margin"
import { it } from "@effect/vitest";
import assert from "node:assert/strict";
import { Effect, Schema } from "effect";
import { CellStore, CurrentArea, ids, type InstanceKey, type Instant, type JobPlan } from "@vc/kit";
import { openDatabase } from "@vc/harness";
import { billingHost, initial, type Event, type Role, type Wallet } from "../src/billing.vibe";
import { senderOf } from "../src/sender.auth.ts";
import { checkoutAdjustmentEvents, checkoutEvents, walletRefund, walletRefundRows } from "../src/refunds.vibe";
import { builderPlan, invoiceEvents, adjustmentEvents } from "../src/builder-plans.vibe";
import { PaidInvoice, WorkspacePlan, PlanAdjustment } from "../src/plan.ts";
import { DeviceReading, decodeWallet, machineCharge } from "../src/wallet.vibe";
import { usageEvents } from "../src/usage.vibe";
import { cacheLine } from "../gen/billing__prices.ts";
import { alwaysDomainHoldIsPaid, alwaysProjectPausedAtItsCap, budgetFor, projectBudgetView, projectLedger } from "../gen/billing.ts";
import { projectBudgetRows, walletState } from "../src/project-budget.vibe";
import { creditGrant, machineCarry, machineDue, machineHourlyCents, price, reversedGrant } from "../src/index.ts";

async function deposit(account: ReturnType<typeof ledger>, paymentIntent: string, amount: number, domainOnly = false) {
  const [payment] = await account.run(checkoutEvents({ paymentIntent, amount, ...(domainOnly ? { domainOnly } : {}) }));
  assert.ok(payment);
  await account.dispatch(payment.event, payment.detail);
}

function ledger() {
  const db = openDatabase(":memory:");
  db.run("create table row (area text, kind text, id text, body text, primary key (area, kind, id))");
  db.run("create table machine (area text, key text, state text)");
  const cell = { kind: "org" as const, org: ids.make("OrgId") };
  const key = "" as InstanceKey;
  let wallet: Wallet = initial;
  const run = <A, E>(operation: Effect.Effect<A, E, CellStore>) => Effect.runPromise(Effect.provideService(operation, CellStore, db));
  return {
    db, cell, key, run,
    wallet: () => wallet,
    restore: (value: Wallet) => { wallet = value; },
    async dispatch(event: Event, detail?: unknown, role: Role = "Owner"): Promise<JobPlan> {
      const accepted = await Effect.runPromise(billingHost.apply(wallet, event, senderOf(role)));
      const prepare = walletRefund.prepare;
      assert.ok(prepare);
      const job = walletRefund.when(accepted, event) ? await run(prepare({
        cell, key, before: wallet, accepted, event, detail, now: 1000 as Instant,
      })) : { kind: "skip" as const };
      if (builderPlan.when(accepted, event) && builderPlan.prepare && event.type !== "changeSeats") {
        await run(builderPlan.prepare({ cell, key, before: wallet, accepted, event, detail, now: 1000 as Instant }));
      }
      wallet = accepted;
      return job;
    },
  };
}

it('Credits preserve USD payments, caps and refundable original cash through SQLite (spec/billing/index.md, "Story: Never be surprised by a bill"; spec/billing/index.md, "A verified Stripe reversal changes only the unused credits of that Checkout payment")', async () => {
  const account = ledger();
  try {
    await account.dispatch({ type: "makeOrganization", hadTrial: true });
    await deposit(account, "pi_bonus", 1000);
    assert.equal(account.wallet().balance, 1500);
    assert.equal(creditGrant(2500), 3750);
    assert.equal(price(100, "MeteredInference"), 250);
    assert.equal(price(100, "Building"), 180);
    assert.equal(price(100, "Production"), 180);
    assert.equal(price(100, "OwnInference"), 0);
    const before = account.wallet();
    await account.dispatch({ type: "charge", cost: 100, meter: "OwnInference", inProject: true }, undefined, "Staff");
    assert.deepEqual(account.wallet(), before);
    await account.dispatch({ type: "changeProjectCap", cap: 500 });
    await account.dispatch({ type: "charge", cost: 300, meter: "MeteredInference", inProject: true }, undefined, "Staff");
    assert.equal(account.wallet().balance, 1000);
    assert.equal(account.wallet().spent, 500);
    assert.equal(account.wallet().projectPaused, true);
    await assert.rejects(account.dispatch({ type: "charge", cost: 100, meter: "MeteredInference", inProject: true }, undefined, "Staff"));
    const cashBonus = (await account.run(walletRefundRows(account.key)))[0]?.cashBonusSpent ?? 0;
    assert.equal(account.wallet().cashSpent - cashBonus, 334);
    assert.equal((await account.run(walletRefundRows(account.key)))[0]?.refundableCents, 666);
    await assert.rejects(account.dispatch({ type: "refund" }, { kind: "requestedRefund", amount: 1000 }));
    assert.equal(account.wallet().balance, 1000);
    const refund = await account.dispatch({ type: "refund" }, { kind: "requestedRefund", amount: 666 });
    assert.equal(account.wallet().balance, 0);
    assert.equal(refund.kind, "run");
    if (refund.kind === "run") assert.deepEqual((refund.input as { legs: unknown }).legs, [{ paymentIntent: "pi_bonus", amount: 666 }]);
    assert.equal((await account.run(walletRefundRows(account.key)))[0]?.refundableCents, 0);
    assert.equal((account.wallet().cashSpent - ((await account.run(walletRefundRows(account.key)))[0]?.cashBonusSpent ?? 0)), 334);
    await account.dispatch({ type: "newMonth" }, undefined, "Staff");
    assert.equal((account.wallet().cashSpent - ((await account.run(walletRefundRows(account.key)))[0]?.cashBonusSpent ?? 0)), 0);
    await deposit(account, "pi_next", 1000);
    const reconcile = async (paymentIntent: string, reference: string, status: "refunded" | "paused" | "lost" | "won", affectedAmount: number) => {
      const [adjustment] = await account.run(checkoutAdjustmentEvents({
        kind: "checkout", orgId: account.cell.org, paymentIntent, reference, status, amount: 1000, affectedAmount,
      }));
      assert.ok(adjustment);
      await account.dispatch(adjustment.event, adjustment.detail, "Staff");
      const wallet = account.wallet();
      const [receipt] = await account.run(walletRefundRows(account.key));
      return [wallet.balance, wallet.spent, receipt?.refundableCents, wallet.buildsPaused, wallet.projectPaused];
    };
    assert.deepEqual(await reconcile("pi_bonus", "ch_bonus", "refunded", 666), [1500, 0, 1000, false, false]);
    await account.dispatch({ type: "changeProjectCap", cap: 1500 });
    const all = { orderId: ids.make("IdemKey"), registrationCents: 1000, holdCredits: 1500 };
    await account.dispatch({ type: "reserveDomain", amount: all.holdCredits }, all);
    await assert.rejects(reconcile("pi_next", "dp_held", "paused", 1000));
    await account.dispatch({ type: "releaseDomain" }, all, "Staff");
    assert.equal((await account.run(walletRefundRows(account.key)))[0]?.refundableCents, 1000);
    await account.dispatch({ type: "changeProjectCap", cap: 500 });
    const order = { orderId: ids.make("IdemKey"), registrationCents: 200, holdCredits: 300 };
    await account.dispatch({ type: "reserveDomain", amount: 300 }, order);
    account.db.run("insert into machine values ('billing', '', ?)", JSON.stringify(account.wallet()));
    await assert.rejects(reconcile("pi_next", "ch_next", "refunded", 101));
    assert.equal(account.wallet().balance, 1200);
    assert.equal((await account.run(walletRefundRows(account.key)))[0]?.refundableCents, 0);
    await account.dispatch({ type: "releaseDomain" }, order, "Staff");
    account.db.run("update machine set state = ?", JSON.stringify(account.wallet()));
    await account.dispatch({ type: "charge", cost: 100, meter: "MeteredInference", inProject: true }, undefined, "Staff");
    assert.deepEqual(await reconcile("pi_next", "ch_next", "refunded", 101), [1098, 250, 732, false, false]);
    assert.deepEqual(await reconcile("pi_next", "ch_next", "refunded", 101), [1098, 250, 732, false, false]);
    assert.deepEqual(await reconcile("pi_next", "dp_next", "paused", 899), [0, 250, 0, true, true]);
    assert.deepEqual(await reconcile("pi_next", "dp_next", "lost", 899), [0, 250, 0, true, true]);
    assert.deepEqual(await reconcile("pi_next", "dp_next", "paused", 899), [0, 250, 0, true, true]);
    await account.dispatch({ type: "newMonth" }, undefined, "Staff");
    await deposit(account, "pi_legacy", 1000);
    await deposit(account, "pi_domain", 1000, true);
    const reserved = { ...order, orderId: ids.make("IdemKey") };
    await account.dispatch({ type: "reserveDomain", amount: reserved.holdCredits }, reserved);
    account.db.run("update machine set state = ?", JSON.stringify(account.wallet()));
    const reverseLegacy = () => reconcile("pi_legacy", "ch_legacy", "refunded", 1000);
    account.db.run("savepoint missing_history");
    account.db.run("delete from row where area = 'billing' and kind = 'domainReservation'");
    await assert.rejects(reverseLegacy());
    account.db.run("rollback to missing_history");
    account.db.run("delete from billing_checkout_payment where payment_intent = 'pi_domain'");
    await assert.rejects(reverseLegacy());
    account.db.run("rollback to missing_history");
    account.db.run("release missing_history");
    await assert.rejects(reconcile("pi_domain", "ch_domain", "refunded", 100));
    assert.deepEqual(await reverseLegacy(), [0, 0, 0, true, true]);
    const { domainCash, domainHold, domainCashHeld } = account.wallet();
    assert.deepEqual({ domainCash, domainHold, domainCashHeld }, { domainCash: 1200, domainHold: 300, domainCashHeld: 300 });
    await account.dispatch({ type: "releaseDomain" }, reserved, "Staff");
    account.db.run("update machine set state = ?", JSON.stringify(account.wallet()));
    assert.deepEqual(await reverseLegacy(), [0, 0, 1000, true, true]);
    assert.equal(account.wallet().domainCash, 1500);
  } finally {
    account.db.close();
  }
});

it('Domain approval binds the USD price and the paid credits taken from each Checkout (spec/billing/index.md, "A domain order reserves the entire price from paid balance and settles or releases once")', async () => {
  const account = ledger();
  try {
    await account.dispatch({ type: "makeOrganization", hadTrial: true });
    await deposit(account, "pi_domain", 1000);
    const order = { orderId: ids.make("IdemKey"), registrationCents: 820, holdCredits: 1230 };
    await assert.rejects(account.dispatch({ type: "reserveDomain", amount: 820 }, { ...order, holdCredits: 820 }));
    await account.dispatch({ type: "reserveDomain", amount: order.holdCredits }, order);
    const aggregate = projectLedger(1000, account.wallet());
    const holder = projectBudgetView(0, order.holdCredits, order.holdCredits, false, aggregate);
    const neighbor = projectBudgetView(0, 1000, 0, false, aggregate);
    const exhausted = projectBudgetView(0, 0, order.holdCredits, false, aggregate);
    assert.equal(budgetFor(exhausted, true), 0);
    for (const view of [aggregate, holder, neighbor, exhausted]) {
      assert.ok(alwaysDomainHoldIsPaid(view));
      assert.ok(alwaysProjectPausedAtItsCap(view));
    }
    assert.deepEqual([budgetFor(holder, true), budgetFor(neighbor, true), neighbor.domainHold], [0, 1000, order.holdCredits]);
    const funds = () => account.db.rows("select available, credits from billing_checkout_payment order by rowid");
    assert.deepEqual(funds(), [{ available: 180, credits: 270 }]);
    await account.dispatch({ type: "newMonth" }, undefined, "Staff");
    await account.dispatch({ type: "settleDomain" }, order, "Staff");
    assert.deepEqual(funds(), [{ available: 180, credits: 270 }]);
    assert.equal(account.wallet().balance, 270);
    const refund = await account.dispatch({ type: "refund" }, { kind: "requestedRefund", amount: 180 });
    assert.equal(refund.kind, "run");
    if (refund.kind === "run") assert.deepEqual((refund.input as { legs: unknown }).legs, [{ paymentIntent: "pi_domain", amount: 180 }]);
    await deposit(account, "pi_odd", 1001);
    const pending = { orderId: ids.make("IdemKey"), registrationCents: 820, holdCredits: 1229 };
    await account.dispatch({ type: "reserveDomain", amount: pending.holdCredits }, pending);
    assert.deepEqual(funds().at(-1), { available: 181, credits: 272 });
    await account.dispatch({ type: "charge", cost: 40, meter: "MeteredInference", inProject: true }, undefined, "Staff");
    assert.deepEqual(funds().at(-1), { available: 114, credits: 172 });
    await account.dispatch({ type: "releaseDomain" }, pending, "Staff");
    assert.deepEqual(funds().at(-1), { available: 934, credits: 1401 });
    const retry = { orderId: ids.make("IdemKey"), registrationCents: 821, holdCredits: 1231 };
    await account.dispatch({ type: "reserveDomain", amount: retry.holdCredits }, retry);
    await account.dispatch({ type: "charge", cost: 1, meter: "MeteredInference", inProject: true }, undefined, "Staff");
    assert.deepEqual(funds().at(-1), { available: 112, credits: 168 });
    await account.dispatch({ type: "releaseDomain" }, retry, "Staff");
    const [summary] = await account.run(walletRefundRows(account.key));
    assert.equal(summary?.refundableCents, 932);
    assert.equal(account.wallet().cashSpent - (summary?.cashBonusSpent ?? 0), 820 + 1001 - 932);
    await account.dispatch({ type: "newMonth" }, undefined, "Staff");
    await deposit(account, "pi_restricted", 1000, true);
    const cash = () => {
      const { balance, domainCash, domainHold, domainCashHeld } = account.wallet();
      return { balance, domainCash, domainHold, domainCashHeld };
    };
    const before = cash();
    const mixed = { orderId: ids.make("IdemKey"), registrationCents: 1932, holdCredits: 1500 + before.balance };
    await account.dispatch({ type: "reserveDomain", amount: mixed.holdCredits }, mixed);
    assert.deepEqual(cash(), { balance: 0, domainCash: 0, domainHold: mixed.holdCredits, domainCashHeld: 1500 });
    await account.dispatch({ type: "releaseDomain" }, mixed, "Staff");
    assert.deepEqual(cash(), before);
    const domain = { ...order, orderId: ids.make("IdemKey") };
    await account.dispatch({ type: "reserveDomain", amount: domain.holdCredits }, domain);
    assert.deepEqual(cash(), { balance: before.balance, domainCash: 270, domainHold: 1230, domainCashHeld: 1230 });
    await account.dispatch({ type: "settleDomain" }, domain, "Staff");
    await account.dispatch({ type: "charge", cost: 600, meter: "MeteredInference", inProject: true }, undefined, "Staff");
    assert.deepEqual(cash(), { balance: 0, domainCash: 270, domainHold: 0, domainCashHeld: 0 });
    assert.equal(account.wallet().buildsPaused, true);
    assert.deepEqual(funds().at(-1), { available: 180, credits: 270 });
    await deposit(account, "pi_legacy_delayed", 1000);
    await account.dispatch({ type: "charge", cost: 600, meter: "MeteredInference", inProject: true }, undefined, "Staff");
    assert.deepEqual(funds().slice(-2), [{ available: 180, credits: 270 }, { available: 0, credits: 0 }]);
    const residual = await account.dispatch({ type: "refund" }, { kind: "requestedRefund", amount: 180 });
    assert.equal(residual.kind, "run");
    if (residual.kind === "run") assert.deepEqual((residual.input as { legs: unknown }).legs, [{ paymentIntent: "pi_restricted", amount: 180 }]);
    assert.equal(account.wallet().domainCash, 0);
  } finally {
    account.db.close();
  }
});

it('Cache settles byte-hours across keys and preserves paid fractions during a cap pause (spec/billing/index.md, "Story: Know what everything costs"; spec/billing/index.md, "Internal usage receipts debit only the new work once"; spec/billing/prices.md, "Cache keeps fractional byte-hour charges for each project")', async () => {
  const bytes = 20 * 1024 ** 3;
  let accrued = cacheLine(0, 0, 0);
  let provider = 0;
  let debit = 0;
  for (let hour = 0; hour < 720; hour++) {
    accrued = cacheLine(bytes, accrued.creditCarry, accrued.costCarry);
    provider += accrued.providerMilli;
    debit += accrued.due;
  }
  assert.deepEqual([provider, debit, accrued.creditCarry, accrued.costCarry], [30_000, 54, 0, 0]);
  const account = ledger();
  try {
    await account.dispatch({ type: "makeOrganization", hadTrial: false });
    const project = ids.make("ProjectId");
    const settle = async (hour: number) => {
      const [reading] = await account.run(usageEvents({ kind: "cache", org: account.cell.org, project, bytes, hour, receipt: String(hour) }, account.wallet()));
      assert.ok(reading);
      await account.dispatch(reading.event, reading.detail, "Staff");
    };
    await account.dispatch({ type: "changeProjectCap", cap: 1 });
    for (let hour = 0; hour < 14; hour++) await settle(hour);
    assert.deepEqual([account.wallet().spent, account.wallet().projectPaused], [1, true]);
    for (let hour = 14; hour < 28; hour++) await settle(hour);
    assert.deepEqual([account.wallet().spent, account.wallet().machineProviderMilli], [1, 1166]);
    await account.dispatch({ type: "changeProjectCap", cap: 2 });
    for (let hour = 28; hour < 40; hour++) await settle(hour);
    assert.equal(account.wallet().spent, 1);
    await settle(40);
    assert.deepEqual([account.wallet().spent, account.wallet().machineProviderMilli, account.wallet().freeSecondsUsed], [2, 1708, 0]);
    assert.equal(account.db.rows("select id from row where area='billing' and kind='usageReceipt'").length, 0);
    const totals = account.db.rows<{ readings: number }>("select sum(json_extract(body,'$.readings')) as readings from row where area='billing' and kind='cacheReceipt'");
    assert.equal(totals[0]?.readings, 41);
  } finally {
    account.db.close();
  }
});

it("Legacy paid balances retain cash value beside new grants and meter carry migrates once (spec/billing/index.md, \"Story: Know what everything costs\")", async () => {
  const account = ledger();
  try {
    await account.dispatch({ type: "makeOrganization", hadTrial: true });
    const legacy = Object.fromEntries(Object.entries(account.wallet()).filter(([field]) => field !== "domainCash" && field !== "domainCashHeld"));
    account.restore(await Effect.runPromise(decodeWallet({ ...legacy, balance: 500, buildsPaused: false, projectPaused: false })));
    assert.deepEqual([account.wallet().domainCash, account.wallet().domainCashHeld], [0, 0]);
    account.db.run("create table billing_checkout_payment (payment_intent text primary key, wallet text not null, available integer not null)");
    account.db.run("insert into billing_checkout_payment values ('pi_legacy', '', 500)");
    await deposit(account, "pi_new", 1000);
    assert.equal(account.wallet().balance, 2000);
    const order = { orderId: ids.make("IdemKey"), registrationCents: 820, holdCredits: 980 };
    await account.dispatch({ type: "reserveDomain", amount: order.holdCredits }, order);
    assert.deepEqual(account.db.rows("select available, credits from billing_checkout_payment order by rowid"), [
      { available: 0, credits: 0 }, { available: 680, credits: 1020 },
    ]);
    await account.dispatch({ type: "releaseDomain" }, order, "Staff");
    assert.equal((await account.run(walletRefundRows(account.key)))[0]?.refundableCents, 1500);
    await account.dispatch({ type: "charge", cost: 240, meter: "MeteredInference", inProject: true }, undefined, "Staff");
    assert.equal(account.wallet().balance, 1400);
    assert.deepEqual(account.db.rows("select payment_intent, available, credits from billing_checkout_payment order by rowid"), [
      { payment_intent: "pi_legacy", available: 0, credits: 0 },
      { payment_intent: "pi_new", available: 933, credits: 1400 },
    ]);
    assert.equal((account.wallet().cashSpent - ((await account.run(walletRefundRows(account.key)))[0]?.cashBonusSpent ?? 0)), 567);
    const project = ids.make("ProjectId");
    const source = { kind: "container" as const, org: account.cell.org, project, container: ids.make("ContainerId") };
    account.db.run("insert into row values ('billing', 'defaultMachineSeconds', ?, '719')", project);
    const cause = { cell: source, area: "containers", key: account.key, seq: 1 };
    const first = await account.run(machineCharge({ seconds: 1 }, cause));
    assert.equal(first.event.carry, 3595);
    await account.dispatch(first.event, first.detail, "Staff");
    const next = await account.run(machineCharge({ seconds: 3600 }, { ...cause, seq: 2 }));
    assert.equal(next.event.carry, 2);
    assert.equal(machineDue(next.event.carry, next.event.seconds), 7);
    await account.dispatch(next.event, next.detail, "Staff");
    assert.deepEqual(account.db.rows("select body from row where kind = 'defaultMachineCreditCarry'"), [{ body: "2" }]);
    assert.equal(machineHourlyCents(3600), 7);
    assert.deepEqual(Schema.decodeUnknownSync(DeviceReading)({ seconds: 60, platform: "Linux" }), { seconds: 60, platform: "Linux" });
    for (const seconds of [0, 1, 514, 515, 3600, 86400]) {
      const carry = machineCarry(3595, seconds);
      assert.equal(machineDue(3595, seconds) + machineDue(carry, 9876), machineDue(3595, seconds + 9876));
      assert.equal(machineCarry(carry, 9876), machineCarry(3595, seconds + 9876));
    }
    const prior = account.wallet();
    const exhausted = { ...prior, projectCap: prior.projectSpent, projectPaused: true };
    account.db.run("insert into machine values ('billing','',?), ('billing',?,?)", JSON.stringify(prior), project, JSON.stringify(exhausted));
    const rows = await account.run(Effect.provideService(projectBudgetRows(account.key), CurrentArea, "billing"));
    assert.deepEqual(rows.map((row) => [row.project, row.spent, row.cap]), [
      ["", prior.projectSpent, prior.projectCap], [project, prior.projectSpent, 0],
    ]);
    const projected = await account.run(Effect.provideService(walletState.load(project as unknown as InstanceKey), CurrentArea, "billing"));
    assert.equal(projected.projectPaused, true);
    assert.equal(budgetFor(projected, true), 0);
    assert.equal(reversedGrant(3750, 2500, 100), 150);
    assert.equal(reversedGrant(751, 501, 1), 2);
    for (const reversed of [1, 49_999_999, 99_999_998, 99_999_999]) {
      assert.equal(reversedGrant(149_999_998, 99_999_999, reversed), Number((149_999_998n * BigInt(reversed) + 99_999_998n) / 99_999_999n));
    }
  } finally {
    account.db.close();
  }
});

it("Partial subscription reversals consume only proportional unused grants, including notices before payment (spec/billing/index.md, \"Story: Know what everything costs\")", async () => {
  const account = ledger();
  try {
    await account.dispatch({ type: "makeOrganization", hadTrial: true });
    await account.dispatch({ type: "changeSeats", builders: 1, billers: 0 }, undefined, "Staff");
    const attempt = ids.make("IdemKey");
    const seats = [{ person: "person", tenure: "membership", name: "Builder" }];
    const plan = Schema.decodeUnknownSync(WorkspacePlan)({
      roster: { revision: 1, seats, billers: 0 },
      action: {
        phase: "checkout", quoteId: attempt, revision: 1, at: 1, seats, approver: "person",
        checkout: "cs_paid", url: "https://checkout.stripe.com/c/pay/test", expiresAt: 300001,
        quote: { quoteId: attempt, amount: 2500, credit: 3750, builders: 1, added: 1, periodEnd: 0, expiresAt: 300001 },
      },
    });
    account.db.run("insert into row values ('billing', 'subscription', '', ?)", JSON.stringify(plan));
    const refund = Schema.decodeUnknownSync(PlanAdjustment)({
      orgId: account.cell.org, attempt, subscription: "sub_paid", invoice: "in_paid", paymentIntent: "pi_plan",
      reference: "ch_paid", amount: 2500, affectedAmount: 100, kind: "refund", status: "partial",
    });
    const invoice = Schema.decodeUnknownSync(PaidInvoice)({
      checkout: "cs_paid", subscription: "sub_paid", customer: "cus_paid", item: "si_paid", price: "price_paid", attempt,
      orgId: account.cell.org, invoice: "in_paid", paymentIntent: "pi_plan", paid: true, reason: "subscription_create",
      builders: 1, previousBuilders: 0, amount: 2500, periodStart: 1, periodEnd: 1000, adjustments: [refund],
    });
    const applyEvents = async (events: ReadonlyArray<{ event: Event; detail: unknown }>) => {
      for (const item of events) {
        await account.dispatch(item.event, item.detail, "Staff");
        account.db.run("delete from machine");
        account.db.run("insert into machine values ('billing', '', ?)", JSON.stringify(account.wallet()));
      }
    };
    account.db.run("insert into machine values ('billing', '', ?)", JSON.stringify(account.wallet()));
    await applyEvents(await account.run(invoiceEvents(invoice, account.key, 1000)));
    assert.equal(account.wallet().included, 3600);
    assert.equal(account.wallet().planCharged, 2500);
    await account.dispatch({ type: "charge", cost: 100, meter: "MeteredInference", inProject: true }, undefined, "Staff");
    account.db.run("update machine set state = ?", JSON.stringify(account.wallet()));
    const more = { ...refund, affectedAmount: 200 };
    await applyEvents(await account.run(adjustmentEvents(more)));
    assert.equal(account.wallet().included, 3200);
    await applyEvents(await account.run(adjustmentEvents(more)));
    assert.equal(account.wallet().included, 3200);
    await applyEvents(await account.run(adjustmentEvents({ ...refund, affectedAmount: 2500, kind: "refund", status: "refunded" })));
    assert.equal(account.wallet().included, 0);
    assert.equal(account.wallet().balance, 0);
    assert.equal(account.wallet().planCharged, 2500);
  } finally {
    account.db.close();
  }
});
