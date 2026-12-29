// spec/billing/index.md, "Story: Know what everything costs"; "Story: Try before paying"
(() => {
  const { ui, esc } = VC;
  const { offerPrice, standardPoints, workspaceTiers, pointUnits } = Studio;
  const initialOffer = () => ({ plan: "Pro", cadence: "month", points: standardPoints.Pro });
  const date = (instant) => new Date(instant).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const month = (instant, count) => {
    const d = new Date(instant);
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + count);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return d.getTime();
  };
  const now = (s) => s.billing.workspace?.clock ?? Date.now();
  const sum = (rows) => rows.reduce((n, row) => n + row.left, 0);
  const canPay = (s) => s.me.signedIn && VC.may("topUp") && !s.org.suspended && !s.org.deleted;
  const offerOf = ({ plan, points, cadence }) => ({ plan, points: Number(points), cadence });
  const valid = (offer) => ["Pro", "Business"].includes(offer.plan) && ["month", "year"].includes(offer.cadence) && workspaceTiers.includes(offer.points);
  const same = (a, b) => a?.plan === b?.plan && a?.cadence === b?.cadence && a?.points === b?.points;
  const label = (offer) => `${offer.plan} · ${offer.points.toLocaleString()} points/month · ${offer.cadence === "year" ? "annual" : "monthly"}`;
  const price = (offer, discount) => Math.round(offerPrice(offer) * (100 - (discount?.percent ?? 0)) / 100);
  const discountAt = (w, at) => w?.discount && (!w.discount.months || at < month(w.started, w.discount.months)) ? w.discount : undefined;
  const discountLabel = ({ percent, months }) => `${percent}% off ${months ? "for " + ui.plural(months, "month") : "each term"}`;
  const availableCode = (s, discount) => s.builderCodes?.some((item) => item.promotion === discount.promotion && item.percent === discount.percent && item.months === discount.months);
  const firstPurchase = (s) => !s.billing.term && !s.billing.workspace;
  VC_SEED.ui.workspaceOffer = initialOffer();

  document.addEventListener("input", ({ target }) => {
    if (target.dataset.model !== "ui.workspaceOffer.plan" || target.disabled) return;
    const s = VC.state;
    const selected = s.ui.workspaceOffer;
    if (firstPurchase(s) && !s.billing.workspaceCheckout && Number(selected.points) === standardPoints[selected.plan]) {
      selected.points = standardPoints[target.value];
    }
  }, true);

  VC.signinOffer = () => {
    if (!location.hash.startsWith("#signin?")) return;
    const params = new URLSearchParams(location.hash.slice("#signin?".length));
    if (params.size !== 4 || !["in", "join"].includes(params.get("mode"))) return;
    const offer = offerOf(Object.fromEntries(params));
    if (valid(offer) && String(offer.points) === params.get("points")) return offer;
  };
  VC.billingWorkspaces = () => VC.memberships().filter((o) => !o.org.deleted && !o.org.suspended && VC.MAY.topUp.includes(VC.role(o)));
  VC.openOffer = (choice, name) => {
    const offer = offerOf(choice);
    if (!valid(offer)) return;
    if (!VC.state.me.signedIn) return VC.go(VC.signinPath("join", offer));
    const eligible = VC.billingWorkspaces();
    const org = name ? eligible.find((o) => o.org.name === name) : eligible.length === 1 && eligible[0];
    if (!org) {
      Object.assign(VC.state.ui, { dialog: "orgs", dialogArg: { offer } });
      if (!eligible.length) VC.act("org-new");
      return;
    }
    if (org !== VC.state) VC.switchOrg(org.org.name);
    Object.assign(VC.state.ui, { workspaceOffer: offer, dialogArg: null });
    VC.go("usage");
  };

  VC.workspaceWallet = (s) => {
    const b = s.billing;
    const w = b.workspace;
    const trial = b.trial?.creditCents ?? b.trialCredit ?? 0;
    const credit = Math.min(trial, b.spentCents);
    const spent = Math.max(0, b.spentCents - w.spent - Math.max(0, credit - w.trialSpent));
    let left = spent;
    const usable = w.active && !b.planDeclined;
    const unexpired = w.buckets.filter((x) => x.expiresAt > now(s));
    const available = unexpired.filter((x) => usable || x.kind === "prior").sort((a, b) => a.expiresAt - b.expiresAt);
    for (const bucket of available) {
      const used = Math.min(bucket.left, left);
      bucket.left -= used;
      left -= used;
    }
    w.spent = b.spentCents;
    w.trialSpent = credit;
    const current = sum(available.filter((x) => x.kind === "plan" && x.issuedAt === w.issuedAt));
    const rollover = sum(available.filter((x) => x.kind === "plan" && x.issuedAt !== w.issuedAt));
    const balance = sum(available.filter((x) => x.kind !== "plan"));
    const legacy = sum(available.filter((x) => x.kind === "prior" && x.refundable));
    const paid = sum(available);
    const expiresAt = Math.min(...unexpired.filter((x) => x.left > 0 && x.kind !== "prior").map((x) => x.expiresAt));
    return { balance, legacy, funds: paid + trial - credit, rows: [], trialLeft: trial - credit, credit, included: current + rollover, used: 0, past: 0, current, rollover, frozen: sum(unexpired) - paid, expiresAt: Number.isFinite(expiresAt) ? expiresAt : null };
  };
  const expires = (w) => w.offer.cadence === "year" ? month(w.termEnd, 1) : month(w.started, w.offset + 2);
  const issue = (s, instant) => {
    const w = s.billing.workspace;
    w.issuedAt = instant;
    w.buckets.push({ kind: "plan", left: w.offer.points * pointUnits, issuedAt: instant, expiresAt: expires(w) });
    w.releasesAt = month(w.started, w.offset + ++w.issues);
  };
  const begin = (s, offer, instant, discount) => {
    const w = s.billing.workspace;
    if (!w.active) Object.assign(w, { started: instant, offset: 0 });
    else w.offset += w.issues;
    Object.assign(w, { offer: { ...offer }, discount, active: true, cancel: false, nextOffer: null, issues: 0, termEnd: month(w.started, w.offset + (offer.cadence === "year" ? 12 : 1)), paid: price(offer, discount), revision: w.revision + 1 });
    issue(s, instant);
    s.billing.term = { end: date(w.termEnd), receipts: [] };
    (w.invoices ??= []).push({ start: instant, end: w.termEnd, plan: offer.plan, amount: w.paid });
    s.billing.planCents = offerPrice(offer);
    s.billing.planIncludedCents = offer.points * pointUnits;
    s.org.plan = offer.plan;
  };
  const quote = (s, invite) => {
    const offer = offerOf(s.ui.workspaceOffer);
    if (!valid(offer)) return null;
    const w = s.billing.workspace;
    const change = !w ? "start" : !w.active ? "resume" : offer.cadence === w.offer.cadence && offer.points >= w.offer.points && offerPrice(offer) > offerPrice(w.offer) ? "upgrade" : "schedule";
    const effectiveAt = change === "schedule" ? w.termEnd : now(s);
    const discount = invite ?? (w?.active ? discountAt(w, effectiveAt) : undefined);
    const renewal = w?.active ? discountAt(w, w.termEnd) : discount?.months === 1 ? undefined : discount;
    const fraction = change === "upgrade" && offer.cadence === "year" ? (13 - w.issues) / 12 : 1;
    const amount = change === "schedule" ? 0 : change === "upgrade" ? Math.round(price(offer, discount) * fraction) - Math.round(price(w.offer, discount) * fraction) : price(offer, discount);
    const credit = change === "schedule" ? 0 : change === "upgrade" ? Math.max(0, offer.points - w.offer.points) * pointUnits : offer.points * pointUnits;
    return { offer, change, amount, credit, discount, effectiveAt, renewal: price(offer, renewal), revision: w?.revision ?? 0, roster: s.billing.rosterRevision ?? 0, org: s.org.slug };
  };
  const usableOrder = (s, order) => canPay(s) && !s.billing.planDeclined && order && order.actor === s.me.email && (order.expires === null || order.expires > Date.now()) &&
    order.quote.org === s.org.slug && order.quote.revision === (s.billing.workspace?.revision ?? 0) && order.quote.roster === (s.billing.rosterRevision ?? 0) &&
    (order.quote.change !== "start" || !order.quote.discount || (firstPurchase(s) && availableCode(s, order.quote.discount)));
  const reviewing = (s, order) => usableOrder(s, order) && same(order.quote.offer, offerOf(s.ui.workspaceOffer));
  const stale = () => { VC.state.ui.dialog = null; VC.toast("The quote expired or the plan changed. Review a fresh price."); };
  const details = (q) => `<div class="stack">
    <strong>${esc(label(q.offer))}</strong>
    ${q.discount ? `<div class="row between"><span>Invite discount</span><strong>${discountLabel(q.discount)}</strong></div>` : ""}
    <div class="row between"><span>Due now</span><strong>${ui.usd(q.amount)}</strong></div>
    <div class="row between"><span>Points added after payment</span><strong>${ui.credits(q.credit)}</strong></div>
    <div class="row between"><span>${q.change === "schedule" ? "Starts" : "Effective"}</span><span>${date(q.effectiveAt)}</span></div>
    <div class="row between"><span>Renewal</span><strong>${ui.usd(q.renewal)}/${q.offer.cadence === "year" ? "year" : "month"}</strong></div>
    ${q.discount?.months ? `<div class="row between"><span>After discount ends</span><strong>${ui.usd(offerPrice(q.offer))}/month</strong></div>` : ""}
    <p class="small">All builders included. ${q.offer.cadence === "year" ? "Pay once a year and receive points in 12 monthly installments. They expire one month after the annual term ends." : "Monthly points expire after two billing cycles."}</p>
    ${q.change === "upgrade" ? '<p class="small">The charge covers this full monthly allocation and any remaining months. The renewal date stays the same.</p>' : ""}
  </div>`;
  VC.workspaceCard = (s) => {
    const w = s.billing.workspace;
    const pending = s.billing.workspaceCheckout?.quote;
    const upgrade = pending?.change === "upgrade" ? s.billing.workspaceCheckout : null;
    s.ui.workspaceOffer ??= { ...(w?.offer ?? initialOffer()) };
    const offer = pending?.offer ?? offerOf(s.ui.workspaceOffer);
    const locked = pending ? " disabled" : "";
    const row = (name, value) => `<div class="row between wrap"><span>${name}</span><strong>${value}</strong></div>`;
    return `<section class="card stack" aria-label="Workspace plan"><h2>Workspace plan</h2>
      ${w ? `${row(label(w.offer), w.active ? `${ui.usd(w.paid)}/${w.offer.cadence === "year" ? "year" : "month"}` : "Ended")}
        ${w.active && w.discount ? row("Plan discount", discountLabel(w.discount)) : ""}
        ${w.active && !w.cancel ? row("Renewal", ui.usd(price(w.nextOffer ?? w.offer, discountAt(w, w.termEnd)))) : ""}
        ${row(w.cancel ? "Ends" : "Paid through", date(w.termEnd))}
        ${w.active && (!w.cancel || w.releasesAt < w.termEnd) ? row("Next monthly deposit", date(w.releasesAt)) : ""}
        ${w.nextOffer ? row("Scheduled for " + date(w.termEnd), esc(label(w.nextOffer))) : ""}` : s.billing.term ? '<p class="small">Your existing Builder subscription continues. Switching preserves your paid balance.</p>' : ""}
      <p class="small">All builders included. No added seat charges. Business includes spending reports and invoice exports.</p>
      ${canPay(s) ? `<div class="row wrap">
        <label>Plan<select class="input" data-model-live data-model="ui.workspaceOffer.plan"${locked}>${["Pro", "Business"].map((p) => `<option${p === offer.plan ? " selected" : ""}>${p}</option>`).join("")}</select></label>
        <label>Monthly points<select class="input" data-model-live data-model="ui.workspaceOffer.points"${locked}>${workspaceTiers.map((p) => `<option value="${p}"${p === offer.points ? " selected" : ""}>${p.toLocaleString()}</option>`).join("")}</select></label>
        <label>Billing<select class="input" data-model-live data-model="ui.workspaceOffer.cadence"${locked}><option value="month"${offer.cadence === "month" ? " selected" : ""}>Monthly</option><option value="year"${offer.cadence === "year" ? " selected" : ""}>Annual · pay for 10 months</option></select></label>
        <strong>${ui.usd(offerPrice(offer))}/${offer.cadence === "year" ? "year" : "month"}</strong></div>
        ${upgrade ? `<p role="status">Simulation only. Waiting for Stripe to confirm the ${ui.usd(pending.amount)} upgrade. No real card is charged.</p>`
          : pending ? `<p role="status">Checkout is pending for ${ui.usd(pending.amount)}. Open it to finish or cancel before changing plans.</p>` : ""}
        ${firstPurchase(s) && !s.billing.workspaceCheckout ? `<label class="field">Invite code (optional)<input class="input" id="workspace-code" data-model="ui.workspaceCode" value="${esc(s.ui.workspaceCode || "")}" maxlength="32"></label>
          <p class="small quiet">First subscription only. ${offer.cadence === "year" ? "Annual plans accept only codes with no time limit." : "Time-limited codes apply to monthly plans."} Discounts do not reduce points or apply to top-ups.</p>` : ""}
        <div class="row wrap">${upgrade ? ui.btn(`Simulate Stripe confirmation of ${ui.usd(pending.amount)}`, "workspace-pay", { kind: "primary", data: { id: upgrade.id } })
          : pending ? ui.btn("Open Stripe Checkout", "workspace-checkout", { kind: "primary" })
          : !w?.active || !same(offer, w.offer) ? ui.btn("Review workspace price", "workspace-quote", { kind: "primary" }) : ""}
          ${w?.active ? ui.btn(w.cancel ? "Keep subscription" : "Cancel renewal", "workspace-cancel", { kind: "ghost" }) : ""}
          ${w?.nextOffer ? ui.btn("Keep current plan", "workspace-unschedule", { kind: "ghost" }) : ""}</div>` : '<p class="small quiet">An Owner or Billing member manages the plan.</p>'}
    </section>`;
  };
  VC.workspaceTopUp = (s, size = "", kind = "") => canPay(s) && s.billing.workspace.active && !s.billing.planDeclined ? ui.btn("Buy 50 points", "workspace-top-up", { size, kind }) : "";
  VC.workspaceBalance = (s) => {
    const w = VC.wallet(s);
    const b = s.billing;
    return `<section class="card stack" aria-label="Wallet"><div class="row between"><strong>Available points</strong><span class="big" data-tick="remaining">${ui.credits(w.funds)}</span></div>
      ${[["Current monthly deposit", "current"], ["Rollover", "rollover"], ["Top-ups and prior paid balance", "balance"], ["Trial remaining", "trialLeft"], ["Suspended paid points", "frozen"]].map(([name, key]) => `<div class="row between"><span>${name}</span><span data-tick="workspace-${key}">${ui.credits(w[key])}</span></div>`).join("")}
      ${w.expiresAt ? `<div class="row between"><span>Next expiry</span><span>${date(w.expiresAt)}</span></div>` : ""}
      ${w.frozen ? '<p class="small">Resubscribe before expiry to reactivate suspended paid points. Expiry dates keep running.</p>' : ""}
      <p class="small">Points with the earliest expiry are used first. Top-ups last 12 months. Earlier wallet points remain available after cancellation.</p>
      <div class="row wrap">${VC.workspaceTopUp(s, "", "primary")}${canPay(s) && b.card ? ui.btn("Replace", "open-replace-card", { kind: "ghost" }) : ""}</div>
      ${b.card ? `<span class="small quiet">${esc(b.card)}</span>` : ""}
    </section>`;
  };
  VC.on("workspace-quote", () => {
    const s = VC.state;
    if (!canPay(s) || s.billing.planDeclined || s.billing.checkout) return;
    if (s.billing.workspaceCheckout) return VC.act("workspace-checkout");
    s.ui.workspaceOffer ??= initialOffer();
    const code = firstPurchase(s) && s.ui.workspaceCode?.trim().toUpperCase();
    const invite = code && s.builderCodes?.find((item) => item.code === code);
    if (code && !invite) return VC.toast("Check the invite code or remove it for the regular price.");
    const q = quote(s, invite ? { promotion: invite.promotion, percent: invite.percent, months: invite.months } : undefined);
    if (!q || s.billing.workspace?.active && same(q.offer, s.billing.workspace.offer)) return;
    if (q.offer.cadence === "year" && q.discount?.months) return VC.toast("Time-limited discounts require a monthly plan.");
    if (q.amount > 0 && q.amount < 50) return VC.toast("The discounted total must be $0 or at least $0.50.");
    s.ui.workspaceOrder = { id: crypto.randomUUID(), quote: q, actor: s.me.email, expires: Date.now() + 300000 };
    s.ui.dialog = "workspace-price";
  });
  VC.dialog("workspace-price", {
    title: "Review workspace price",
    render: (s) => {
      const order = s.ui.workspaceOrder;
      const { change, amount } = order.quote;
      const terms = change === "upgrade" ? `In the app, approval charges ${ui.usd(amount)} to your subscription card. This prototype simulates the payment.`
        : change === "schedule" ? "No charge today. The change starts at renewal." : "Complete payment in Stripe Checkout after approval.";
      return `<div class="stack loose">${details(order.quote)}<p class="small">Quote valid for five minutes. ${terms}</p>
        <div class="row end wrap">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${s.prefs.passkeys.length ? ui.passkey("workspace-approve", { id: order.id }, label(order.quote.offer), "", { label: `Approve ${ui.usd(order.quote.amount)} with passkey` }) : ui.btn("Add a passkey to approve this", "workspace-enroll", { data: { id: order.id }, kind: "primary" })}</div></div>`;
    },
  });
  VC.on("workspace-enroll", (el) => {
    const s = VC.state;
    if (!reviewing(s, s.ui.workspaceOrder) || s.ui.workspaceOrder.id !== el.dataset.id) return stale();
    s.ui.passkeyName = "This browser";
    VC.act("add-passkey", {});
    s.ui.dialog = "workspace-price";
  });
  VC.on("workspace-approve", (el) => {
    const s = VC.state;
    const order = s.ui.workspaceOrder;
    if (!el.dataset.confirmed || !order || order.id !== el.dataset.id) return;
    if (!reviewing(s, order)) return stale();
    s.ui.workspaceOrder = null;
    if (order.quote.change === "schedule") {
      s.billing.workspace.nextOffer = { ...order.quote.offer };
      s.billing.workspace.revision += 1;
      s.ui.dialog = null;
      VC.toast("Plan change scheduled. No charge today.");
      return;
    }
    const upgrade = order.quote.change === "upgrade";
    s.billing.workspaceCheckout = { ...order, expires: upgrade ? null : Date.now() + 86_400_000 };
    s.ui.dialog = upgrade ? null : "workspace-checkout";
  });
  VC.on("workspace-checkout", () => {
    const s = VC.state;
    const order = s.billing.workspaceCheckout;
    if (canPay(s) && order && order.quote.change !== "upgrade") s.ui.dialog = "workspace-checkout";
  });
  VC.dialog("workspace-checkout", {
    title: "Stripe Checkout · Simulation",
    render: (s) => {
      const order = s.billing.workspaceCheckout;
      if (!order || !canPay(s)) return "<p>Checkout unavailable.</p>";
      return `<div class="stack loose"><p>Prototype only. No real card is charged.</p>${details(order.quote)}
        ${!usableOrder(s, order) ? '<p role="alert">Checkout expired or the plan changed. Cancel and review a fresh price.</p>' : ""}
        <div class="row end wrap">${ui.btn("Cancel checkout", "workspace-abandon", { kind: "ghost" })}${usableOrder(s, order) ? ui.btn(`Simulate payment of ${ui.usd(order.quote.amount)}`, "workspace-pay", { kind: "primary", data: { id: order.id } }) : ""}</div></div>`;
    },
  });
  VC.on("workspace-abandon", () => {
    const s = VC.state;
    if (!canPay(s) || s.billing.workspaceCheckout?.quote.change === "upgrade") return;
    s.billing.workspaceCheckout = null;
    s.ui.dialog = null;
  });
  VC.on("workspace-pay", (el) => {
    const s = VC.state;
    const b = s.billing;
    const order = b.workspaceCheckout;
    if (!order || order.id !== el.dataset.id) return;
    const q = order.quote;
    if (q.change === "upgrade") b.workspaceCheckout = null;
    if (!usableOrder(s, order)) return stale();
    if (q.amount > 0 && b.declineNext) { b.declineNext = false; VC.toast("Payment declined. Your plan and points are unchanged."); return; }
    if (!b.workspace) {
      const old = VC.wallet(s);
      let prior = Math.max(0, old.funds - old.trialLeft);
      const buckets = b.ledger.filter((row) => row.cents > 0 && row.expiresAt > now(s)).map((row) => {
        const left = Math.min(prior, row.cents);
        prior -= left;
        return { kind: "topup", left, issuedAt: now(s), expiresAt: row.expiresAt };
      });
      const cash = Math.min(prior, Math.max(0, old.balance));
      buckets.push({ kind: "prior", left: prior - cash, issuedAt: now(s), expiresAt: 8640000000000000 },
        { kind: "prior", left: cash, refundable: true, issuedAt: now(s), expiresAt: 8640000000000000 });
      b.workspace = { buckets, spent: b.spentCents, trialSpent: old.credit, revision: 0 };
    }
    if (q.change === "upgrade") {
      const w = b.workspace;
      w.offer = { ...q.offer };
      w.paid += q.amount;
      (w.invoices ??= []).push({ start: now(s), end: w.termEnd, plan: q.offer.plan, amount: q.amount });
      w.revision += 1;
      w.nextOffer = null;
      b.planCents = offerPrice(q.offer);
      b.planIncludedCents = q.offer.points * pointUnits;
      w.buckets.push({ kind: "plan", left: q.credit, issuedAt: w.issuedAt, expiresAt: expires(w) });
      s.org.plan = q.offer.plan;
    } else {
      if (q.discount) s.builderCodes.find((item) => item.promotion === q.discount.promotion).redeemed++;
      begin(s, q.offer, now(s), q.discount);
      s.ui.workspaceCode = "";
    }
    b.card ??= "Card ending 4242";
    if (!b.capCents && q.change === "start") b.capCents = 5000;
    if (b.trial) Object.assign(b, { trialCredit: b.trial.creditCents, trialDaysLeft: b.trial.daysLeft, trial: null });
    b.workspaceCheckout = null;
    s.ui.dialog = null;
    VC.recordMoney(s, `Simulated ${ui.usd(q.amount)} payment · ${label(q.offer)}`);
    VC.reckon(s);
    VC.toast("Simulated payment confirmed. All workspace builders have access.");
  });
  VC.on("workspace-cancel", () => { if (canPay(VC.state)) VC.state.ui.dialog = "workspace-cancel"; });
  VC.dialog("workspace-cancel", {
    title: "Manage renewal",
    render: (s) => `<div class="stack"><p>${s.billing.workspace.cancel ? "Keep automatic renewal on the current plan." : `Paid access continues through ${date(s.billing.workspace.termEnd)}. Unexpired plan and pack points are then suspended until you resubscribe before their expiry.`}</p><div class="row end">${ui.btn("Back", "close-dialog", { kind: "ghost" })}${ui.passkey("workspace-confirm-cancel", {}, "Change subscription renewal", "", { label: s.billing.workspace.cancel ? "Keep subscription" : "Cancel renewal" })}</div></div>`,
  });
  VC.on("workspace-confirm-cancel", (el) => {
    const s = VC.state;
    if (!canPay(s) || !el.dataset.confirmed || !s.billing.workspace?.active) return;
    s.billing.workspace.cancel = !s.billing.workspace.cancel;
    s.billing.workspace.nextOffer = null;
    s.billing.workspace.revision += 1;
    s.ui.dialog = null;
  });
  VC.on("workspace-unschedule", () => {
    const s = VC.state;
    if (!canPay(s)) return;
    s.billing.workspace.nextOffer = null;
    s.billing.workspace.revision += 1;
  });
  VC.on("workspace-top-up", () => {
    const s = VC.state;
    if (canPay(s) && s.billing.workspace?.active && !s.billing.planDeclined) s.ui.dialog = "workspace-top-up";
  });
  VC.dialog("workspace-top-up", {
    title: "Buy 50 points",
    render: (s) => {
      const amount = s.billing.workspace.offer.plan === "Business" ? 3000 : 1500;
      return `<div class="stack"><div class="row between"><strong>50 points</strong><strong>${ui.usd(amount)}</strong></div><p>One-time card payment. Expires ${date(month(now(s), 12))}. Does not change your plan or spending cap.</p><div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.passkey("workspace-buy", { amount, revision: s.billing.workspace.revision }, `Buy 50 points for ${ui.usd(amount)}`, "", { label: `Pay ${ui.usd(amount)}` })}</div></div>`;
    },
  });
  VC.on("workspace-buy", (el) => {
    const s = VC.state;
    const w = s.billing.workspace;
    if (!canPay(s) || !w?.active || s.billing.planDeclined || !el.dataset.confirmed || Number(el.dataset.revision) !== w.revision) return;
    const amount = w.offer.plan === "Business" ? 3000 : 1500;
    if (Number(el.dataset.amount) !== amount) return;
    if (s.billing.declineNext) { s.billing.declineNext = false; VC.toast("Payment declined. No points added."); return; }
    w.buckets.push({ kind: "topup", left: 50 * pointUnits, issuedAt: now(s), expiresAt: month(now(s), 12) });
    w.revision += 1;
    s.billing.ledger.unshift({ cents: 50 * pointUnits, cashCents: amount, minutesAgo: 0, what: "50 points", expiresAt: month(now(s), 12) });
    s.ui.dialog = null;
    VC.reckon(s);
    VC.toast("50 points added");
  });
  VC.tick((s) => {
    if (!s.billing.workspace) return;
    const wallet = VC.wallet(s);
    for (const key of ["current", "rollover", "balance", "trialLeft", "frozen"]) VC.setText(`workspace-${key}`, ui.credits(wallet[key]));
  });
  VC.on("demo-workspace-cycle", () => {
    const s = VC.state;
    const w = s.billing.workspace;
    if (!w) return;
    VC.wallet(s);
    w.clock = w.active ? w.releasesAt : month(now(s), 1);
    if (w.active && w.clock >= w.termEnd) {
      if (w.cancel || s.billing.planDeclined) { w.active = false; w.revision += 1; s.org.plan = "Free"; }
      else begin(s, w.nextOffer ?? w.offer, w.clock, discountAt(w, w.clock));
    } else if (w.active) {
      issue(s, w.clock);
      w.revision += 1;
    }
    VC.reckon(s);
    VC.toast("Advanced one billing cycle · simulation");
  });
})();
