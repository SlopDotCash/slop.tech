(() => {
  const { ui, esc } = VC;
  const usd = ui.usd;
  const price = (cents) => (cents % 100 ? usd(cents) : ui.dollars(cents));
  VC.css(`
.usage-top { display: grid; gap: 1rem; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); align-items: stretch; }
.usage-two { display: grid; gap: 1rem; grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); align-items: start; }
.usage-cap { position: relative; flex: 1 1 auto; min-width: 0; }
.usage-cap .meter { height: 0.625rem; }
.usage-tick { position: absolute; top: -0.1875rem; bottom: -0.1875rem; width: 1px; background: var(--muted-foreground); }
.usage-days { display: flex; align-items: flex-end; gap: 2px; height: 4rem; border-bottom: 1px solid var(--border); }
.usage-days > i { flex: 1 1 0; min-width: 0; border-radius: 2px 2px 0 0; }
.usage-days > i.month { background: var(--muted-foreground); }
.usage-days > i.today { background: var(--brand); }
.usage-today { position: relative; height: 1.25rem; }
.usage-today > span { position: absolute; top: 0; white-space: nowrap; }
.usage-note { padding: 0.5rem 1rem 0; }
.usage-receipt td, .usage-receipt th { white-space: nowrap; }
.usage-receipt td:first-child { white-space: normal; }
.usage-receipt tr.grand td { font-size: 1rem; }
.usage-line { display: block; text-decoration: underline dotted var(--muted-foreground); text-underline-offset: 0.25em; }
.usage-receipt tr:has(.usage-line:hover) td, .usage-receipt tr:has(.usage-line:focus-visible) td { background: var(--muted); }
.usage-sub { display: flex; font-size: 0.75rem; color: var(--muted-foreground); }
.usage-own-sub { display: none; }
.usage-line:hover { text-decoration-style: solid; }
.usage-receipt .meter { width: 6rem; }
.usage-month .menu-wrap > button { font: 600 1rem/1.35 var(--sans); display: inline-flex; align-items: center; gap: 0.25rem; }
.usage-foot { padding: 0.75rem 1rem 1rem; border-top: 1px solid var(--border); }
.usage-projects > button { display: grid; grid-template-columns: minmax(0, 1fr) 5rem auto; align-items: center; gap: 0.75rem; }
.usage-projects > div { display: grid; grid-template-columns: minmax(0, 1fr) 5rem auto; align-items: center; gap: 0.75rem; }
@media (max-width: 75rem) {
  .usage-top, .usage-two { grid-template-columns: minmax(0, 1fr); }
  .usage-two > .usage-projects { order: -1; }
}
@media (max-width: 767px) {
  .usage-receipt td, .usage-receipt th { padding-inline: 0.375rem; }
  .usage-receipt td:last-child, .usage-receipt th:last-child { padding-right: 1rem; }
  .usage-receipt .usage-own, .usage-receipt .usage-sub .meter { display: none; }
  .usage-own-sub { display: flex; }
  .usage-receipt td:first-child, .usage-receipt th:first-child { padding-left: 1rem; }
  .usage-receipt .meter { width: 4rem; }
}
`);

  Object.assign(VC_SEED.ui, { capDraft: VC_SEED.billing.capCents / Studio.pointUnits, capNote: null, topUp: { amount: String(Studio.minimumTopUp / 100), note: null }, keyNote: null, usageMonth: null });

  const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const PROJECT_CAP = 5000;
  const PRESETS = { org: [5000, 10000, 25000, 50000], project: [1000, 2000, 5000, 10000] };
  /* The receipt's lines, each over the bill lines it adds up. */
  const LINES = [
    ["Machines", ["Containers"]],
    ["Apple and Windows builds", ["Mac runners", "Windows runners"]],
    ["Device tests", ["Devices"]],
    ["Checks", ["Checks"]],
    ["Hosting", ["Hosting"]],
    ["Cache", ["Cache"]],
    ["Custom domains", ["Custom domains"]],
    ["Your agent", ["Inference"]],
  ];
  const record = (s, what, by = s.me.name, channel = by === "slop.tech" ? "system" : "web") => s.audit.unshift({ icon: "receipt", what, by, channel, ...VC.activityStamp() });
  VC.recordMoney = record;
  const cents = (text) => {
    const amount = /^(\d+)(?:[.,](\d{0,2}))?$/.exec(String(text).trim());
    return amount ? Number(amount[1]) * 100 + Number((amount[2] ?? "").padEnd(2, "0")) : 0;
  };
  const total = (list) => list.reduce((n, x) => n + x, 0);
  const tone = (ratio) => (ratio >= 1 ? "fail" : ratio >= 0.8 ? "warn" : "");
  const capOf = (p) => p.capCents ?? PROJECT_CAP;
  VC.capOf = capOf;
  const chatOf = (s, id) => VC.records(id);
  const cardName = (s) => (s.billing.card || "").replace(/^Card ending /, "card ");
  /* What the month's usage metered at list price plus the full markup: what was charged and what keys took off. */
  const gross = (b) => b.spentCents + b.keyOff.provider + b.keyOff.markup;

  /* A key prices only what is metered after it was redeemed: each second this takes the key's share off the cents the clock just charged, and never touches an earlier charge.
     What it takes off comes off the project spending most, so the projects still add up to the month. */
  const settle = (s) => {
    const b = s.billing;
    const k = b.key;
    let delta = 0;
    if (k) {
      k.sinceCents ??= gross(b);
      k.off ??= { provider: 0, markup: 0 };
      const fresh = gross(b) - k.sinceCents;
      const provider = Math.ceil(fresh / (1 + b.markup));
      const terms = VC.applyKey(k, { plan: 0, provider, markup: fresh - provider });
      const off = { provider: terms.allowance, markup: fresh - provider - terms.markup };
      delta = off.provider + off.markup - k.off.provider - k.off.markup;
      b.keyOff.provider += off.provider - k.off.provider;
      b.keyOff.markup += off.markup - k.off.markup;
      k.off = off;
      b.spentCents -= delta;
      const most = s.projects.reduce((a, p) => (!a || p.spentCents > a.spentCents ? p : a), null);
      if (most) most.spentCents -= delta;
    }
    return delta;
  };

  /* At a pause nothing new starts: no check, build, preview, thread, steer or wake, and production stays up. What already runs goes on to its end, its metered time not charged.
     A check asked for while paused waits on a sleeping box and starts when builds resume. */
  const release = (x) => { Object.assign(x, x.capPaused); delete x.capPaused; };
  const SPARE = "Warm spare";
  const pause = (s, p) => {
    p.capPaused = {};
    const c = chatOf(s, p.id);
    if (!c) return;
    c.containers = c.containers.filter((b) => b.role !== SPARE || b.state === "busy");
    c.containers.filter((b) => b.state === "ready").forEach((b) => Object.assign(b, { state: "hibernated", rate: 0, asleepMin: 0, capPaused: {} }));
  };
  const resume = (s, p) => {
    const c = chatOf(s, p.id);
    const size = "4 vCPU, 8 GB";
    if (c.threads.some((t) => t.state === "working" || t.state === "waiting") && !c.containers.some((b) => b.role === SPARE)) {
      c.containers.push({ id: `${p.short}-${Math.max(0, ...c.containers.map((b) => Number(b.id.split("-")[1]) || 0)) + 1}`, role: SPARE, size, state: "ready", thread: null, idleSecs: 0, billedSecs: 0, rate: s.rates[size], start: "warm pool", startSecs: 1 });
    }
    c.containers.filter((b) => b.capPaused).forEach(release);
    c.runs.filter((r) => r.held).forEach((r) => {
      r.stages[r.heldAt][1] = "run";
      ["held", "heldAt"].forEach((key) => delete r[key]);
    });
    delete p.capPaused;
    VC.syncChat(p);
  };
  /* What stops a paused project, and its one action: a card when the trial ran out, a top-up when the wallet is empty, else the cap that was reached. */
  const raiseTo = (spent, cap) => Math.max(Math.ceil((spent * 1.5) / 500) * 500, Math.floor(cap / 500) * 500 + 500);
  VC.limit = (s, p) => {
    const b = s.billing;
    if (b.planDeclined) return { spent: b.spentCents, cap: b.capCents, label: "Pay plan on Stripe", act: "builder-invoice", data: {} };
    if (b.trial && !b.card && b.spentCents >= b.trial.creditCents) return { spent: b.spentCents, cap: b.capCents, label: "Add a card", act: "builder-quote", data: {} };
    if (VC.wallet(s).funds <= 0) return { spent: b.spentCents, cap: b.capCents, label: "Open billing", act: "banner-top-up", data: {} };
    if (b.spentCents >= b.capCents) return { spent: b.spentCents, cap: b.capCents, label: `Raise to ${ui.credits(raiseTo(b.spentCents, b.capCents))}`, act: "raise-cap", data: { cents: raiseTo(b.spentCents, b.capCents) } };
    if (p.spentCents < capOf(p)) return null;
    return { spent: p.spentCents, cap: capOf(p), label: `Raise to ${ui.credits(raiseTo(p.spentCents, capOf(p)))}`, act: "raise-cap", data: { id: p.id, cents: raiseTo(p.spentCents, capOf(p)) } };
  };
  VC.pauseWord = (s, p, cap = "Paused at the cap") => ({ "builder-quote": "Trial points used up", "banner-top-up": "Wallet empty", "builder-invoice": `The ${s.billing.month} plan charge was declined` })[(VC.limit(s, p) || {}).act] || cap;
  VC.pausedAs = (s, p) => VC.pauseWord(s, p).replace(/^./, (c) => c.toLowerCase());
  VC.heldAs = (s, p) => (VC.pauseWord(s, p, "") ? `paused · ${VC.pauseWord(s, p)}` : "paused at the cap");
  VC.raiseAction = (s, p, opts = {}) => {
    const ask = s.inbox.find((i) => !i.done && i.kind === "spend" && (i.project === p.id || i.org));
    const l = VC.limit(s, p);
    const wallet = !!l && l.act === "banner-top-up";
    if (wallet && s.billing.stop) return "";
    if (wallet) return ui.topUp(s, opts.size, opts.kind) || `<span class="small quiet">An Owner or Billing member tops up</span>`;
    if (l && l.act === "builder-invoice") return canPay(s) ? ui.btn(l.label, l.act, opts) : `<span class="small quiet">An Owner or Billing member can pay the invoice</span>`;
    if (!VC.may("caps")) return ask ? `<span class="small quiet">${ask.by === s.me.email ? "You" : esc((s.team.find((m) => m.email === ask.by) || { name: "A member" }).name)} asked the Owners and Billing members to raise the cap</span>` : l ? ui.btn("Ask to raise the cap", "ask-raise-cap", { ...opts, data: { id: p.id } }) : "";
    if (ask) return ui.btn(`Raise to ${ui.credits(ask.capCents)}`, "approve", { ...opts, icon: VC.risky(ask.approve, ask.cents) ? "shield" : "", data: { id: ask.id } });
    return l ? ui.btn(l.label, l.act, { ...opts, data: l.data }) : "";
  };
  VC.on("ask-raise-cap", (el) => {
    const s = VC.state;
    const p = s.projects.find((x) => x.id === el.dataset.id);
    if (!p) return;
    const l = VC.limit(s, p);
    const org = !!l && l.act === "raise-cap" && !l.data.id;
    const [spent, cap] = org ? [s.billing.spentCents, s.billing.capCents] : [p.spentCents, capOf(p)];
    if (!s.inbox.some((i) => !i.done && i.kind === "spend" && (org ? i.org : i.project === p.id && !i.org))) {
      const next = raiseTo(spent, cap);
      s.inbox.unshift({ id: `cap-${p.id}-${s.inbox.length}`, project: p.id, org, thread: null, kind: "spend", approve: "spend", capCents: next, cents: next - cap, title: `${s.me.name} asked to raise the ${org ? "organization" : p.name} cap`, by: s.me.email, detail: `${ui.credits(spent)} of ${ui.credits(cap)}`, done: false, minutesAgo: 0 });
      p.waiting += 1;
    }
    VC.toast("Asked the Owners and Billing members to raise the cap");
  });
  VC.on("raise-cap", (el) => {
    Object.assign(VC.state.ui, { capFor: el.dataset.id || null, capDraft: Number(el.dataset.cents) / Studio.pointUnits, capNote: null });
    VC.act("save-cap", {});
  });
  const settleAsks = (s, p, own) => {
    if (own === !!p.capAsked) return;
    p.capAsked = own;
    if (!own) s.inbox.filter((i) => !i.done && i.kind === "spend" && i.project === p.id).forEach((i) => { i.done = true; p.waiting = Math.max(0, p.waiting - 1); });
  };
  VC.stalled = (s) => s.billing.planDeclined || s.billing.spentCents >= s.billing.capCents || VC.wallet(s).funds <= 0;
  const reckon = VC.reckon = (s) => {
    const b = s.billing;
    const everyone = VC.stalled(s);
    let moved = null;
    s.projects.forEach((p) => {
      const own = p.spentCents >= capOf(p);
      if ((everyone || own) !== !!p.capPaused) {
        (p.capPaused ? resume : pause)(s, p);
        moved = p.capPaused ? "paused" : "resumed";
      }
      settleAsks(s, p, own);
    });
    return moved;
  };

  const capBar = (spent, cap) => `<div class="row" role="img" aria-label="${ui.credits(spent)} of the ${ui.credits(cap)} cap, alerts at 50% and 80%">
      <div class="usage-cap">${ui.meter(spent, cap, tone(spent / cap), "Spend against the cap")}<i class="usage-tick" style="left:50%"></i><i class="usage-tick" style="left:80%"></i></div>
      <span class="num small quiet">${ui.credits(cap)}</span></div>`;

  const capSteps = (cap, now) => `<div class="steps" role="img" aria-label="At the cap builds pause; production stays up until the wallet is empty, and stops 72 hours after">
      <div class="step wait"><strong>Builds pause</strong><span class="small quiet">${now ? "now" : `at ${ui.credits(cap)}`}</span></div>
      <div class="step ok"><strong>Production stays up</strong><span class="small quiet">while the wallet pays</span></div>
      <div class="step fail"><strong>Production stops</strong><span class="small quiet">72 hours after it is empty</span></div>
    </div>`;

  const days = (s) => {
    const b = s.billing;
    const values = [...b.daily.slice(-b.day, -1), b.spentCents - total(b.daily.slice(-b.day, -1))];
    const last = values.length - 1;
    const peak = Math.max(...values, 1);
    const slots = new Date(2026, MONTHS.indexOf(b.month) + 1, 0).getDate();
    return `<div class="stack tight"><div class="usage-days" role="img" aria-label="Spend each day of ${b.month} so far, today ${ui.credits(values[last])}">${Array.from({ length: slots }, (_, i) => (i < values.length ? `<i class="${i === last ? "today" : "month"}" style="height:${Math.max(2, (values[i] / peak) * 100).toFixed(1)}%"></i>` : "<i></i>")).join("")}</div>
      <div class="usage-today small"><span class="row tight" style="left:min(${((last / slots) * 100).toFixed(2)}%, calc(100% - 6.5rem))"><span class="tone-brand">Today</span><span class="num">${ui.credits(values[last])}</span></span></div></div>`;
  };

  /* The receipt's lines: this month's from the bill, a past month's as its invoice. */
  const cacheMeter = (s) => {
    const used = total(s.projects.map((p) => VC.records(p.id).cache.sizeMb || 0));
    const quota = (s.cache && s.cache.capMb) || 20000;
    return `<span class="row tiny quiet usage-sub">${ui.meter(used, quota, tone(used / quota), "Cache used of the quota")}<span class="num nowrap">${(used / 1000).toFixed(1)} of ${quota / 1000} GB</span></span>`;
  };
  const linesOf = (b) => LINES.map(([name, cats]) => {
    const rows = b.rows.filter((r) => cats.includes(r.cat));
    return { name, cats, own: rows.find((r) => r.own), provider: total(rows.map((r) => r.provider)), markup: total(rows.map((r) => r.markup)), rounding: total(rows.map((r) => r.roundingCents || 0)) };
  }).filter((l) => l.provider + l.markup || (l.own && l.own.qty));

  const markupNote = (bl) => {
    const pct = Math.round(bl.markup * 100);
    const k = bl.key;
    const hourly = "Machine and browser rates round once before discounts and bill by the second.";
    if (!k) return `Internal compute and hosting use points at 1.80× provider cost. Surplus generation uses 2.5× actual cost. Prices vary by model and request. ${hourly}`;
    const from = new Date(2026, 11, k.day || bl.day).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    const now = k.kind === "unlimited" ? 0 : Math.round(pct * (1 - k.percent / 100));
    return `Markup is ${now}% from ${from} with ${esc(k.label)}, ${pct}% before. ${hourly}`;
  };
  const receipt = (s, month) => {
    const bl = s.billing;
    const k = bl.key;
    const seats = bl.term?.receipts.map((r) => `${r.seats.length} × ${usd(r.amount / r.seats.length)}`).join(" + ");
    const tr = (cells, cls = "") => `<tr${cls ? ` class="${cls}"` : ""}>${cells.map((c, i) => `<td${i ? ' class="r"' : ""}>${c}</td>`).join("")}</tr>`;
    const head = `<thead><tr><th>Line</th><th class="r">Base points</th><th class="r">Markup + rounding</th><th class="r">Points used / cash paid</th></tr></thead>`;
    if (month !== bl.month) {
      const invoice = bl.invoices.find(([m]) => m === month);
      if (!invoice) return "Invoice unavailable";
      const [, paid, , provider, fee, included] = invoice;
      const used = paid - fee + included;
      return `<div class="scroll-x"><table class="table usage-receipt">${head}<tbody>
        ${tr(["Subtotal", ui.credits(provider), ui.credits(used - provider), ui.credits(used)], "sum")}
        ${tr(["Builder plan", "", "", ui.money(fee)])}
        ${tr(["Included usage", "", "", ui.credits(-included)])}
        ${tr(["Total", "", "", ui.money(paid)], "sum grand")}</tbody></table></div>`;
    }
    const b = VC.bill(s);
    const off = bl.keyOff;
    const next = MONTHS[(MONTHS.indexOf(bl.month) + 1) % 12];
    const plan = k ? VC.applyKey(k, { plan: bl.planCents, provider: 0, markup: 0 }).plan : bl.planCents;
    const costs = linesOf(b);
    const fees = (markup, rounding) => rounding ? `${ui.credits(markup - rounding)}<span class="usage-sub">+${ui.credits(rounding)} hourly rounding</span>` : ui.credits(markup);
    const lines = costs.map((l) => {
      const label = `<button type="button" class="plain usage-line" data-act="usage-line" data-line="${esc(l.name)}">${esc(l.name)}</button>${l.name === "Cache" ? cacheMeter(s) : ""}${l.own ? `<span class="usage-sub usage-own-sub">${esc(l.own.qty)}</span>` : ""}`;
      return l.own ? tr([label, `<span class="small usage-own">${esc(l.own.qty)}</span>`, "—", `<span class="money">0 points</span>`]) : tr([label, ui.credits(l.provider), fees(l.markup, l.rounding), ui.credits(l.provider + l.markup)]);
    }).join("");
    return `<div class="scroll-x"><table class="table usage-receipt">${head}<tbody>${lines}
      ${tr(["Subtotal", ui.credits(b.provider), fees(b.markup, total(costs.map((l) => l.rounding))), ui.credits(b.provider + b.markup)], "sum")}
      ${k || off.provider + off.markup ? tr([k ? esc(k.label) : "Deal key", ui.credits(-off.provider), ui.credits(-off.markup), ui.credits(-off.provider - off.markup)]) : ""}
      ${!bl.planCents ? "" : tr([`${bl.workspace ? bl.workspace.offer.plan + " workspace" : "Builder plan"}<span class="usage-sub">${bl.workspace ? "All builders included" : seats}${bl.planDeclined ? " · declined" : plan !== bl.planCents ? ` · ${price(plan)} from ${next}` : ""}</span>`, "", "", bl.planDeclined ? `<span class="tone-fail">Unpaid</span>` : ui.money(b.plan)])}
      ${b.included ? tr(["Included usage", "", "", ui.credits(-b.included)]) : ""}
      ${b.credit ? tr(["Trial points", "", "", ui.credits(-b.credit)]) : ""}
      ${tr([bl.workspace ? "Paid points used" : "Top-up points used", "", "", ui.credits(b.total - b.plan)], "sum grand")}</tbody></table></div>
      <p class="small quiet usage-note">${markupNote(bl)}</p>`;
  };

  const keyTerms = (s, k) => `${k.percent}% off the markup from today and the plan from ${MONTHS[(MONTHS.indexOf(s.billing.month) + 1) % 12]}`;
  VC.keyTerms = (s, k) => (k.kind === "unlimited" ? `free usage up to ${ui.credits(k.capCents)} a month` : keyTerms(s, k));
  const dealRow = (s) => {
    const k = s.billing.key;
    if (k) return `<div class="row wrap small"><span class="grow">Example · ${esc(k.label)} · ${VC.keyTerms(s, k)}</span>${ui.btn("Remove", "remove-key", { kind: "ghost", size: "sm" })}</div>`;
    return `<div class="stack tight">${ui.dealKey({ id: "usage-key", model: "ui.keyDraft", act: "redeem-key" })}${s.ui.keyNote && s.ui.dealOpen === "usage-key" ? `<span class="small tone-fail" role="alert">${esc(s.ui.keyNote)}</span>` : ""}</div>`;
  };

  const businessDownloads = (s) => {
    const w = s.billing.workspace;
    if (!w?.active || w.offer.plan !== "Business" || s.billing.planDeclined || s.org.suspended || s.org.deleted || !VC.may("usage")) return "";
    const csv = (name, text, rows) => {
      const data = rows.map((row) => row.join(",")).join("\r\n");
      return `<a class="btn sm" href="data:text/csv;charset=utf-8,${encodeURIComponent(data)}" download="${name}.csv">${text}</a>`;
    };
    const costs = s.projects.map((p) => [s.billing.month, JSON.stringify(p.id.replace(/[^a-zA-Z0-9_-]/g, "").replace(/^-/, "_")), (p.spentCents / Studio.pointUnits).toFixed(2)]);
    const invoices = (w.invoices ?? []).map((row) => [new Date(row.start).toISOString(), new Date(row.end).toISOString(), row.plan, (row.amount / 100).toFixed(2)]);
    return `<div class="row wrap usage-foot">
      ${csv("monthly-spending", "Download project spending", [["Month", "Project", "Points"], ...costs])}
      ${csv("subscription-invoices", "Download subscription invoices", [["Start UTC", "End UTC", "Plan", "Paid USD"], ...invoices])}
    </div>`;
  };

  const receiptCard = (s) => {
    const bl = s.billing;
    const at = s.ui.usageMonth || bl.month;
    const months = [bl.month, ...bl.invoices.map(([m]) => m)];
    const pick = months.length > 1 ? ui.menu("usage-month", { kind: "plain", align: "left", label: `${at}, choose the month`, button: `<span>${esc(at)}</span>${ui.icon("down", 14)}`, items: months.map((m) => ({ label: m, act: "usage-month", data: { month: m }, current: m === at })) }) : `<span>${esc(at)}</span>`;
    return `<section class="card flush usage-receipt-card" aria-label="${esc(at)} receipt">
      <h2 class="usage-month" style="padding:1rem 1rem 0.25rem">${pick}</h2>
      <div data-tick="usage-receipt">${receipt(s, at)}</div>
      ${at === bl.month ? businessDownloads(s) : ""}
      <div class="usage-foot">${at === bl.month ? (VC.may("caps") ? dealRow(s) : s.org.suspended ? ui.readOnly() : "") : ui.btn("Email invoice", "toast", { size: "sm", data: { text: `${at} invoice sent to ${s.me.email}` } })}</div>
    </section>`;
  };

  const projects = (s) => s.projects.map((p) => {
      const cap = capOf(p);
      const inner = `<span class="row clip">${p.capPaused ? ui.dot("wait", VC.pausedAs(s, p)) : `<span class="dot" style="visibility:hidden" aria-hidden="true"></span>`}<span class="clip">${esc(p.name)}</span></span>${ui.meter(p.spentCents, cap, tone(p.spentCents / cap), `${p.name} spend against its cap`)}<span class="num small nowrap">${ui.credits(p.spentCents)} <span class="quiet">of ${ui.credits(cap)} cap</span></span>`;
      return !VC.may("caps") ? `<div>${inner}</div>` : `<button type="button" data-story='spec/billing/index.md, "Story: Never be surprised by a bill"' data-quint="changeProjectCap" data-act="open-cap" data-id="${p.id}" aria-label="${esc(p.name)}, ${ui.credits(p.spentCents)} of the ${ui.credits(cap)} cap, change the cap">${inner}</button>`;
    }).join("");

  const urgent = (s) => !!s.billing.stop || VC.wallet(s).funds <= 0;
  const spendCard = (s) => {
    const b = s.billing;
    return `<section class="card stack loose" aria-label="Spend this month">
      <div class="row between top wrap"><div class="stack tight"><span class="small quiet">${esc(b.month)} usage</span><span class="huge" data-tick="spend">${ui.credits(b.spentCents)}</span></div>
        ${VC.may("caps") ? ui.btn(`Cap ${ui.credits(b.capCents)}`, "open-cap", { kind: urgent(s) || b.planDeclined || b.trial ? "" : "primary", label: `Cap ${ui.credits(b.capCents)}, change it` }) : `<span class="small quiet">Cap ${ui.credits(b.capCents)}</span>`}</div>
      <div data-tick="usage-cap">${capBar(b.spentCents, b.capCents)}</div>
      ${b.spentCents >= b.capCents ? `<div class="row wrap"><span class="tone-warn row">${ui.icon("pause", 14)}</span><span class="grow">Paused at the cap: builds and previews wait; production stays up</span>${VC.raiseAction(s, { id: null, spentCents: 0 }, { size: "sm" })}</div>` : ""}
      <div data-tick="usage-days">${days(s)}</div>
    </section>`;
  };

  const ledgerName = (r) => (r.refund ? "Refund" : r.month ? `${r.month} usage` : r.cents < 0 ? "Usage" : r.what === "Automatic" ? "Auto top-up" : "Top-up");
  const walletCard = (s) => {
    if (s.billing.workspace) return VC.workspaceBalance(s);
    const bl = s.billing;
    const w = VC.wallet(s);
    return `<section class="card stack" aria-label="Wallet">
      <div class="stack tight"><span class="small quiet">Legacy wallet points</span><span class="big${w.funds <= 0 ? " tone-fail" : ""}" data-tick="balance">${ui.credits(w.balance)}</span></div>
      ${w.trialLeft ? `<div class="row small"><span class="grow">Trial points · ${ui.plural(bl.trialDaysLeft, "day")} left</span><span class="num" data-tick="trial-left">${ui.credits(w.trialLeft)}</span></div>` : ""}
      <div class="row small"><span class="grow">Included points remaining</span><span class="num" data-tick="included-left">${ui.credits(w.included - w.used)}</span></div>
      <div class="row small"><span class="grow">Total points remaining</span><span class="num" data-tick="remaining">${ui.credits(w.funds)}</span></div>
      <p class="small quiet">Generation, internal compute and hosting use trial points first, then included points, then legacy wallet points. Paid work pauses at zero points or the cap. GitHub Actions costs 0 points to Slop.</p>
      ${bl.card && VC.may("topUp") ? `<div class="row small"><span class="grow clip">${esc(bl.card)}${bl.declined ? ` <span class="tone-fail">· declined</span>` : ""}</span>${ui.btn(bl.declined ? "Use another card" : "Replace", "open-replace-card", { kind: "ghost", size: "sm" })}</div>` : ""}
      <div class="stack tight">${w.rows.slice(0, 3).map((r, i) => `<button type="button" class="plain row small" data-act="usage-wallet-row" data-i="${i}">
        <span class="grow clip">${esc(ledgerName(r))}</span><span class="num quiet">${r.live ? "now" : ui.ago(r.minutesAgo)}</span><span class="num nowrap${r.cents < 0 ? "" : " tone-ok"}">${r.cents < 0 ? "" : "+"}${ui.credits(r.cents)}</span></button>`).join("")}</div>
    </section>`;
  };

  const pendingDomain = (order) => ["reserved", "checking", "review"].includes(order.status);
  const heldOrder = (s) => {
    if (!VC.may("topUp")) return;
    const pending = s.org.domainPilotOrders?.filter(pendingDomain);
    const order = pending?.length === 1 ? pending[0] : undefined;
    if (order?.org === s.org.slug && order?.orderId && order.project && order.hostname) return order;
  };
  const domainStatus = (s) => {
    const orders = s.org.domainPilotOrders;
    if (!orders) return "unavailable";
    if (orders.some(pendingDomain)) return "held";
    return Studio.liveRegistrationUsed(orders) ? "used" : "ready";
  };
  VC.refundable = (s) => {
    if (domainStatus(s) === "held") return { legacy: 0, amount: 0, held: true };
    const wallet = VC.wallet(s);
    const legacy = Math.max(0, wallet.legacy ?? wallet.balance);
    let remaining = legacy;
    let amount = 0;
    for (const payment of s.billing.ledger) {
      if (payment.domain) amount += payment.cashCents;
      if (remaining && payment.cents > 0 && !payment.expiresAt) {
        const unspent = Math.min(remaining, payment.cents);
        amount += Math.floor(unspent * payment.cashCents / payment.cents);
        remaining -= unspent;
      }
    }
    return { legacy, amount, held: false };
  };
  VC.dialog("domain-order", {
    title: "Pending domain order",
    render: (s) => {
      const order = heldOrder(s);
      if (!order || order.orderId !== s.ui.dialogArg) return "<p>This order is no longer available.</p>";
      const project = VC.may("build") && s.projects.find((p) => p.id === order.project);
      const state = { reserved: "Wallet hold placed", checking: "Awaiting registrar confirmation. Funds remain reserved.", review: "Support review needed. Funds remain reserved." };
      return `<div class="stack">
        <p>Project ${esc(project?.name || order.project)}</p>
        <div class="row wrap"><strong class="grow">${esc(order.hostname)}</strong>Simulation ${order.registrationCents ? usd(order.registrationCents) : ""}</div>
        <p role="status">${state[order.status]}</p>
        <div class="row wrap"><span class="small quiet">Order ${esc(order.orderId)}</span>${ui.btn("Copy domain order ID", "copy", { size: "sm", kind: "ghost", data: { text: order.orderId } })}</div>
      </div>`;
    },
  });
  const domainCard = (s) => {
    const order = heldOrder(s);
    const { amount } = VC.refundable(s);
    const status = domainStatus(s);
    const detail = {
      ready: `Pilot simulation · One domain per organization. Deposits of ${usd(Studio.minimumTopUp)} to ${usd(Studio.liveRegistrationLimitCents)} only pay for registration. No real charges.`,
      held: "Funds are reserved for a domain order. Deposits and refunds resume when the hold is released. A successful registration ends the pilot.",
      used: "This organization has used its one pilot registration. Unused deposits are refundable.",
      unavailable: "Domain registration is unavailable for this organization.",
    };
    return `<section class="card stack" aria-label="Domain funds">
      <div class="row between wrap"><strong>Refundable cash</strong><span class="big" data-tick="refundable">${usd(amount)}</span></div>
      <p class="small quiet">${detail[status]}</p>
      ${order ? ui.btn("View domain order", "open-dialog", { size: "sm", data: { name: "domain-order", arg: order.orderId } }) : ""}
      ${canPay(s) && (status === "ready" || amount) ? `<div class="row wrap">${status === "ready" ? ui.btn("Add domain funds", "open-top-up") : ""}${amount ? ui.btn("Request refund", "open-dialog", { kind: "ghost", data: { name: "refund" } }) : ""}</div>` : ""}
    </section>`;
  };
  const startCard = (s) => `<section class="card row between wrap" aria-label="Plan"><span class="row">${ui.dot("wait", "paused")}<strong>Add a card to start building</strong></span>
      ${VC.may("topUp") ? ui.btn("Add a card", "builder-quote", { kind: "primary" }) : `<span class="small quiet">An Owner or Billing member adds it</span>`}</section>`;
  const trialCard = (s) => {
    const bl = s.billing;
    const days = bl.trial.daysLeft;
    return `<section class="card stack loose" aria-label="Trial">
      <div class="row between top wrap"><div class="stack tight"><span class="small quiet">Trial points</span><span class="huge" data-tick="trial-left">${ui.credits(VC.wallet(s).trialLeft)}</span></div>
        ${VC.may("topUp") ? ui.btn("Add a card", "builder-quote", { kind: "primary" }) : ""}</div>
      <div class="stack">
        <div class="row between small"><span>Free prompts left</span><span class="num">${VC.free.prompts(s)} of ${Studio.freePromptLimit}</span></div>
        <div class="row between small"><span>Free build time left</span><span class="num" data-tick="free-seconds">${ui.dur(VC.free.seconds(s))}</span></div>
        <div class="stack tight">${ui.meter(bl.spentCents, bl.trial.creditCents, tone(bl.spentCents / bl.trial.creditCents), "Trial points used")}<span class="row between small"><span class="quiet">Used</span><span class="num">${ui.credits(bl.spentCents)} <span class="quiet">of ${ui.credits(bl.trial.creditCents)}</span></span></span></div>
        <div class="stack tight">${ui.meter(Studio.trialLength - days, Studio.trialLength, days <= 3 ? "warn" : "", "Trial days used")}<span class="row between small"><span class="quiet">Days</span><span class="num">${Studio.trialLength - days} <span class="quiet">of ${Studio.trialLength}</span></span></span></div>
      </div>
    </section>`;
  };

  const live = (s) => {
    const bl = s.billing;
    return {
      "usage-cap": capBar(bl.spentCents, bl.capCents),
      refundable: usd(VC.refundable(s).amount),
      "usage-days": days(s),
      "usage-receipt": receipt(s, s.ui.usageMonth || bl.month),
      "usage-projects": projects(s),
    };
  };

  VC.screen("usage", {
    shell: "app", title: "Billing",
    render: (s) => {
      settle(s);
      const bl = s.billing;
      return `<div class="page">
        ${bl.planDeclined ? `<section class="card row between wrap" aria-label="Plan charge" role="alert"><span class="row">${ui.dot("fail", "declined")}<strong>The ${esc(bl.month)} plan charge was declined</strong></span>
          ${canPay(s) ? ui.btn("Pay plan on Stripe", "builder-invoice", { kind: "primary" }) : `<span class="small quiet">An Owner or Billing member can pay the invoice</span>`}</section>` : ""}
        ${!bl.term || bl.workspace ? VC.workspaceCard(s) : builderCard(s) + VC.workspaceCard(s)}
        <div class="usage-top">${bl.trial && !bl.card ? `${spendCard(s)}${trialCard(s)}` : !bl.card ? startCard(s) : `${spendCard(s)}${walletCard(s)}`}</div>
        ${domainCard(s)}
        <div class="usage-two">
          ${receiptCard(s)}
          ${s.projects.length ? `<section class="card flush list usage-projects" aria-label="Projects" data-tick="usage-projects">${projects(s)}</section>` : ""}
        </div>
      </div>`;
    },
  });
  VC.on("usage-month", (el) => { VC.state.ui.usageMonth = el.dataset.month; });

  let painted = null;
  VC.tick((s) => {
    if (!s.me.signedIn) return;
    const b = s.billing;
    settle(s);
    const back = walletCheck(s);
    if (back) { VC.toast(back); VC.render(); }
    const moved = reckon(s);
    if (moved) {
      VC.toast(moved === "paused" ? `${VC.pauseWord(s, { spentCents: 0 })}. Nothing new starts` : "Builds resumed");
      VC.render();
    }
    if (VC.current() !== "usage" || painted === gross(b)) return;
    painted = gross(b);
    Object.entries(live(s)).forEach(([key, html]) => VC.setText(key, html));
  });

  /* The cap in the dialog: a project's when it was opened from that project's row, the organization's otherwise. */
  const capped = (s) => {
    const p = s.projects.find((x) => x.id === s.ui.capFor);
    if (s.ui.capFor && !p) return null;
    return p
      ? { picks: PRESETS.project, name: p.name, spent: p.spentCents, cap: capOf(p), set: (c) => { p.capCents = c; } }
      : { picks: PRESETS.org, name: s.org.name, spent: s.billing.spentCents, cap: s.billing.capCents, set: (c) => { s.billing.capCents = c; } };
  };
  const raising = (name, from, to) => `Raise the ${name} cap from ${ui.credits(from)} to ${ui.credits(to)}`;
  const capQuote = (s, from, to) => JSON.stringify([s.me.email, s.org.slug, s.ui.capFor, from, to]);
  const draftCap = (s, current) => {
    const value = s.ui.capDraft;
    if (typeof value === "number") return Math.round(value * Studio.pointUnits);
    const text = value.trim().replace(",", ".");
    if (!/^\d+(?:\.\d{0,2})?$/.test(text)) return NaN;
    const entered = Math.round(Number(text) * 100);
    return entered === Math.round(current / Studio.pointUnits * 100) ? current : Math.floor(entered * Studio.pointUnits / 100);
  };
  VC.capRaise = raising;
  VC.on("open-cap", (el) => {
    const s = VC.state;
    if (!VC.may("caps")) return;
    s.ui.capFor = el.dataset.id || null;
    const of = capped(s);
    if (!of) return VC.toast("This project is no longer available.");
    s.ui.capDraft = (of.cap / Studio.pointUnits).toFixed(2);
    s.ui.capNote = null;
    s.ui.dialog = "cap";
  });
  VC.on("save-cap", (el) => {
    const s = VC.state;
    if (!VC.may("caps")) return;
    const of = capped(s);
    if (!of) {
      s.ui.dialog = null;
      return VC.toast("This project is no longer available.");
    }
    const cap = draftCap(s, of.cap);
    s.ui.capNote = !Number.isSafeInteger(cap) || cap <= 0 ? "Enter a positive amount with up to two decimal places." : null;
    if (s.ui.capNote) return;
    const quote = capQuote(s, of.cap, cap);
    if (el.dataset.confirmed && el.dataset.quote !== quote) return VC.toast("The cap changed. Review the new limit before approving.");
    if (cap === of.cap) { s.ui.dialog = null; return; }
    if (cap > of.cap && VC.ask("spend", "save-cap", { quote, confirmed: el.dataset.confirmed }, { title: raising(of.name, of.cap, cap), detail: `${ui.credits(of.spent)} spent`, cents: cap - of.cap, verb: `Raise to ${ui.credits(cap)}` }, VC.risky)) return;
    of.set(cap);
    record(s, `Set the ${of.name} cap to ${ui.credits(cap)}`);
    s.ui.dialog = null;
    const moved = reckon(s);
    VC.toast(`${of.name} cap ${ui.credits(cap)}${moved ? `. Builds ${moved}` : ""}`);
  });
  VC.dialog("cap", {
    get title() { const of = capped(VC.state); return of ? `${of.name} cap` : "Project unavailable"; },
    render: (s) => {
      const of = capped(s);
      if (!of) return `<p>This project is no longer available.</p>${ui.btn("Close", "close-dialog")}`;
      const cap = draftCap(s, of.cap);
      const needsApproval = Number.isSafeInteger(cap) && VC.risky("spend", cap - of.cap);
      const save = needsApproval
        ? ui.passkey("save-cap", { quote: capQuote(s, of.cap, cap) }, raising(of.name, of.cap, cap))
        : `<button type="submit" class="btn primary">Save</button>`;
      return `<form class="stack loose" data-submit="save-cap">
        ${ui.seg("ui.capDraft", of.picks.map((c) => [c / Studio.pointUnits, ui.credits(c)]), { label: "Common caps" })}<label>Cap in points<input class="input num" id="usage-cap-input" inputmode="decimal" data-model="ui.capDraft" data-model-live value="${esc(s.ui.capDraft)}"${s.ui.capNote ? ' aria-invalid="true"' : ""}></label>
        ${s.ui.capNote ? `<span class="small tone-fail" role="alert">${esc(s.ui.capNote)}</span>` : ""}
        ${needsApproval ? `<p class="small" role="status">Raising the cap from ${ui.credits(of.cap)} to ${ui.credits(cap)} requires a passkey.</p>` : ""}
        ${!Number.isSafeInteger(cap) || cap <= 0 ? "" : cap <= of.spent ? capSteps(cap, true) : `<p class="small">At ${ui.credits(cap)} new builds and previews pause. Production stays up.</p>`}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${save}</div>
      </form>`;
    },
  });

  const canPay = (s) => s.me.signedIn && VC.may("topUp") && !s.org.suspended && !s.org.deleted;
  const belowMinimum = (amount) => amount > 0 && amount < 50;
  const terms = (s) => {
    const b = s.billing;
    const plan = s.plans.find((p) => p.id === "builder");
    const roster = VC.builders(s).map((m) => ({ name: m.name, seat: m.seat, covered: VC.covered(s, m) }));
    const seats = roster.filter((m) => !m.covered).map((m) => m.seat);
    const price = plan.price * 100;
    const discount = b.term.discount;
    const amount = Math.round(seats.length * price * (100 - (discount?.percent ?? 0)) / 200);
    const renewal = (n) => Math.round(n * price * (100 - (discount?.months === 1 ? 0 : discount?.percent ?? 0)) / 100);
    return {
      org: s.org.slug, revision: b.rosterRevision || 0, roster, seats, price, included: plan.includedCents, discount,
      end: b.term.end, amount, credit: ui.purchasedCredits(amount), renewal: renewal(roster.length), current: renewal(roster.length - seats.length),
    };
  };
  const members = (q, quoted) => q.roster.map((m) => `<div class="row small"><span class="grow clip">${esc(m.name)}</span><span class="quiet">${m.covered ? "Active" : quoted ? "After payment" : "No paid seat"}</span></div>`).join("");
  const builderCard = (s) => {
    const q = terms(s);
    const renewing = q.roster.length - q.seats.length;
    const renewal = q.current;
    const checkout = s.billing.checkout;
    const action = checkout ? ui.btn("Open Stripe Checkout", "builder-resume", { kind: "primary" }) : ui.btn("Review prorated price", "builder-quote", { kind: "primary" });
    return `<section class="card stack" aria-label="Builder plan">
      <h2>Builder plan</h2>
      <p class="small">${usd(q.price)} per builder each month adds ${ui.credits(q.included)} for generation, internal compute and hosting.</p>
      ${members(q, !!checkout)}
      ${s.billing.planDeclined ? `<div class="row small"><span class="grow">Unpaid invoice</span><strong>${usd(s.billing.planDeclined.amount)}</strong></div>` : renewing ? `<div class="row small"><span class="grow">Currently renewing · ${renewing}</span><strong>${usd(renewal)}/mo</strong></div>` : ""}
      ${belowMinimum(renewal) ? '<p role="status" class="tone-warn">Your renewal is below the $0.50 minimum. Contact support before your paid term ends.</p>' : ""}
      ${!s.billing.planDeclined ? `<p class="small quiet">Paid through ${esc(q.end)} · ${ui.credits(VC.wallet(s).included)} shared this term</p>` : ""}
      ${checkout ? '<p role="status">Waiting for Stripe to confirm payment. Paid access hasn’t changed.</p>' : ""}
      ${s.billing.planDeclined ? "<p>Generation and included points resume when Stripe confirms payment.</p>" : !q.roster.length ? "<p>A workspace needs a builder to start a plan.</p>" : checkout || q.seats.length ? canPay(s) ? `<div>${action}</div>` : '<p class="quiet small">An Owner or Billing member can approve payment in an active workspace.</p>' : ""}
    </section>`;
  };
  const details = (q) => `<div class="stack tight">
    ${members(q, true)}
    ${q.discount ? `<div class="row"><span class="grow">Builder discount</span><strong>${q.discount.percent}% off · ${q.discount.months ? ui.plural(q.discount.months, "month") : "Unlimited"}</strong></div>` : ""}
    <div class="row"><span class="grow">Prorated charge · ${q.seats.length} new</span><strong>${usd(q.amount)}</strong></div>
    <div class="row"><span class="grow">Shared points added</span><strong>${ui.credits(q.credit)}</strong></div>
    <p class="quiet small">This example adds seats halfway through the term. It keeps the ${esc(q.end)} renewal date.</p>
    <div class="row"><span class="grow">Renewal after payment · ${q.roster.length}</span><strong>${usd(q.renewal)}/mo</strong></div>
    ${q.discount?.months ? `<div class="row"><span class="grow">After discount ends</span><strong>${usd(q.roster.length * q.price)}/mo</strong></div>` : ""}
    <div class="row"><span class="grow">Shared points at renewal</span><strong>${ui.credits(q.roster.length * q.included)}</strong></div>
  </div>`;
  const matches = (s, order) => canPay(s) && s.billing.term && !s.billing.workspace && !s.billing.planDeclined && order && JSON.stringify(order.quote) === JSON.stringify(terms(s));
  const stale = () => {
    VC.state.ui.dialog = null;
    VC.toast("The plan changed or the quote expired. Request a fresh price.");
  };
  VC.on("builder-quote", () => {
    const s = VC.state;
    if (!s.billing.term || s.billing.workspace) return VC.act("workspace-quote");
    if (!canPay(s) || s.billing.planDeclined) return;
    if (s.billing.checkout) { s.ui.dialog = "builder-checkout"; return; }
    const quote = terms(s);
    if (belowMinimum(quote.amount)) return VC.toast("Check the code and builder count. The discounted total must be $0 or at least $0.50.");
    if (!quote.seats.length) return;
    s.ui.builderOrder = { id: crypto.randomUUID(), quote, actor: s.me.email, expires: Date.now() + 300000 };
    s.ui.dialog = "builder-price";
  });
  VC.dialog("builder-price", {
    title: "Review Builder price",
    render: (s) => {
      const { id, quote: q } = s.ui.builderOrder;
      const what = `${s.org.name} · ${usd(q.amount)} for ${q.roster.filter((m) => !m.covered).map((m) => m.name).join(", ")} · ${q.roster.length} renewing`;
      const approve = s.prefs.passkeys.length
        ? ui.passkey("builder-approve", { id }, what, "", { label: `Approve ${usd(q.amount)} with passkey` })
        : ui.btn("Add a passkey to approve this", "builder-enroll", { kind: "primary", data: { id } });
      return `<div class="stack loose">${details(q)}
        <p class="small">Price valid for five minutes with this team. Approve with a passkey, then pay by card in Stripe. Your wallet stays separate.</p>
        <div class="row end wrap">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${approve}</div>
      </div>`;
    },
  });
  VC.on("builder-enroll", (el) => {
    const s = VC.state;
    const order = s.ui.builderOrder;
    if (!order || order.id !== el.dataset.id || s.prefs.passkeys.length) return;
    if (order.actor !== s.me.email || Date.now() >= order.expires || !matches(s, order)) return stale();
    s.ui.passkeyName = "This browser";
    VC.act("add-passkey", {});
    s.ui.dialog = "builder-price";
  });
  VC.on("builder-approve", (el) => {
    const s = VC.state;
    const order = s.ui.builderOrder;
    if (!el.dataset.confirmed || !order || order.id !== el.dataset.id || s.billing.checkout) return;
    s.ui.builderOrder = null;
    if (order.actor !== s.me.email || Date.now() >= order.expires || !matches(s, order)) return stale();
    s.billing.checkout = order;
    s.ui.dialog = "builder-checkout";
  });
  VC.on("builder-resume", () => {
    const s = VC.state;
    if (canPay(s) && s.billing.checkout) s.ui.dialog = "builder-checkout";
  });
  VC.dialog("builder-checkout", {
    title: "Stripe Checkout · Simulation",
    render: (s) => {
      const order = s.billing.checkout;
      if (!order || !canPay(s)) return "<p>Checkout unavailable.</p>";
      const cancel = ui.btn("Cancel checkout", "builder-cancel", { kind: "ghost", data: { id: order.id } });
      if (!matches(s, order)) return `<div class="stack"><p>The team changed. Cancel this checkout to request a fresh price.</p>${cancel}</div>`;
      return `<div class="stack loose">
        <p>Prototype only. No real card will be charged. New seats and shared points activate when Stripe confirms payment.</p>
        ${details(order.quote)}
        <div class="row end wrap">${cancel}${ui.btn(`Simulate payment of ${usd(order.quote.amount)}`, "builder-pay", { kind: "primary", data: { id: order.id } })}</div>
      </div>`;
    },
  });
  VC.on("builder-cancel", (el) => {
    const s = VC.state;
    if (!canPay(s) || s.billing.checkout?.id !== el.dataset.id) return;
    s.billing.checkout = null;
    s.ui.dialog = null;
    VC.toast("Checkout canceled. Your plan is unchanged.");
  });
  VC.on("builder-pay", (el) => {
    const s = VC.state;
    const b = s.billing;
    const order = b.checkout;
    if (!order || order.id !== el.dataset.id) return;
    if (!matches(s, order)) return stale();
    const q = order.quote;
    const alreadyPaid = VC.wallet(s).past;
    b.checkout = null;
    b.term.alreadyPaid = alreadyPaid;
    b.term.receipts.push({ id: order.id, seats: q.seats, amount: q.amount, credit: q.credit });
    b.card ??= "Card ending 4242";
    b.planCents = q.price;
    b.planIncludedCents = q.included;
    s.org.plan = "Builder";
    record(s, `Stripe confirmed ${usd(q.amount)} for ${ui.plural(q.seats.length, "builder")} · ${ui.credits(q.credit)} added`);
    s.ui.dialog = null;
    reckon(s);
    VC.toast("Simulated payment confirmed. Generation is active.");
  });

  VC.on("builder-invoice", () => {
    const s = VC.state;
    if (canPay(s) && s.billing.planDeclined) s.ui.dialog = "builder-invoice";
  });
  VC.dialog("builder-invoice", {
    title: "Stripe invoice · Simulation",
    render: (s) => {
      const due = s.billing.planDeclined;
      if (!due || !canPay(s)) return "<p>Invoice unavailable.</p>";
      return `<div class="stack"><p>Pay the original subscription invoice using ${esc(cardName(s))}. This is a simulation. No real card will be charged.</p>
        <div class="row end wrap">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn(`Simulate payment of ${usd(due.amount)}`, "builder-retry", { kind: "primary", data: { id: due.id } })}</div></div>`;
    },
  });
  VC.on("builder-retry", (el) => {
    const s = VC.state;
    const due = s.billing.planDeclined;
    if (!canPay(s) || !due || due.id !== el.dataset.id) return;
    s.billing.planDeclined = false;
    s.ui.dialog = null;
    record(s, `Stripe confirmed the outstanding ${usd(due.amount)} subscription invoice`);
    reckon(s);
    VC.toast("Simulated payment confirmed. Generation is active.");
  });
  VC.on("open-replace-card", (el) => { Object.assign(VC.state.ui, { replaceThen: el.dataset.then || null, dialog: "replace-card" }); });
  VC.dialog("replace-card", {
    title: "Replace the card",
    render: (s) => `<div class="stack loose"><p>The next plan charge and every top-up use the new card. ${esc(s.billing.card)} is removed once it is added.</p>
      <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Add the new card", "replace-card", { kind: "primary" })}</div></div>`,
  });
  VC.on("replace-card", () => {
    const s = VC.state;
    const b = s.billing;
    if (!VC.may("topUp")) return;
    const was = cardName(s);
    Object.assign(b, { card: "Card ending 1881", declined: false });
    record(s, `Replaced ${was} with card 1881`);
    s.ui.dialog = null;
    const moved = reckon(s);
    if (s.ui.replaceThen === "top-up") { s.ui.replaceThen = null; VC.act("top-up", {}); if (!s.ui.dialog) return; }
    VC.toast(`Card 1881 replaces ${was}${moved ? `. Builds ${moved}` : ""}`);
  });

  VC.on("open-top-up", () => {
    if (!canPay(VC.state) || domainStatus(VC.state) !== "ready") return;
    VC.state.ui.topUp = { amount: String(Studio.minimumTopUp / 100), note: null };
    VC.state.ui.dialog = "top-up";
  });
  VC.on("top-up", (el) => {
    const s = VC.state;
    if (!canPay(s) || domainStatus(s) !== "ready") return;
    const amount = cents(s.ui.topUp.amount);
    if (amount < Studio.minimumTopUp || amount > Studio.liveRegistrationLimitCents) {
      s.ui.topUp.note = `Enter ${usd(Studio.minimumTopUp)} to ${usd(Studio.liveRegistrationLimitCents)}`;
      return;
    }
    const title = `Add ${usd(amount)} for domains`;
    if (VC.ask("spend", "top-up", { ...el.dataset, amount, org: s.org.slug, purpose: "domain" }, { title, detail: "Simulated payment. No points will be added.", verb: "Approve with passkey" }, () => true)) return;
    if (amount !== Number(el.dataset.amount) || el.dataset.org !== s.org.slug || el.dataset.purpose !== "domain") return;
    if (s.billing.declineNext) {
      s.billing.declineNext = false;
      Object.assign(s.ui.topUp, { note: "Payment declined. Nothing was charged.", declined: true });
      s.ui.dialog = "top-up";
      return;
    }
    s.billing.ledger.unshift({ minutesAgo: 0, cents: 0, cashCents: amount, domain: true, what: title });
    record(s, title);
    s.ui.dialog = null;
    VC.toast(`Added ${usd(amount)} for domains`);
  });
  VC.dialog("top-up", {
    title: "Add domain funds",
    render: (s) => {
      const t = s.ui.topUp;
      return `<form class="stack loose" data-submit="top-up">
        <div class="stack tight">${ui.amount({ model: "ui.topUp.amount", presets: [Studio.minimumTopUp / 100, 15, Studio.liveRegistrationLimitCents / 100], id: "usage-top-up", label: "Amount in dollars", live: true, invalid: !!t.note })}
          ${t.note ? `<span class="small tone-fail" role="alert">${esc(t.note)}</span>` : ""}</div>
        <p role="status">This simulates the one-domain pilot. Enter ${usd(Studio.minimumTopUp)} to ${usd(Studio.liveRegistrationLimitCents)} for registration only. No money will be charged. Unused dollars are refundable and never expire. You approve each purchase separately.</p>
        ${t.declined ? `<div>${ui.btn("Use another card", "open-replace-card", { kind: "ghost", size: "sm", data: { then: "top-up" } })}</div>` : ""}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}<button type="submit" class="btn primary">Simulate payment of ${esc(usd(cents(t.amount)))}</button></div>
      </form>`;
    },
  });

  /* A line opens the meter readings it adds up from, and its monthly fees; what the clock metered since they were read is one more, on top. */
  const span = (mins) => (mins < 60 ? `${Math.max(1, mins)}m` : `${Math.floor(mins / 60)}h${mins % 60 ? ` ${String(mins % 60).padStart(2, "0")}m` : ""}`);
  const QTY = { hours: (q) => span(Math.round(q * 60)), minutes: (q) => span(Math.round(q)), GB: (q) => `${q.toFixed(1)} GB` };
  VC.on("usage-line", (el) => { VC.state.ui.usageLine = el.dataset.line; VC.state.ui.drawer = "usage-line"; });
  VC.drawer("usage-line", {
    get title() { return VC.state.ui.usageLine; },
    render: (s) => {
      const [name, cats] = LINES.find(([n]) => n === s.ui.usageLine) || LINES[0];
      const rows = VC.bill(s).rows.filter((r) => cats.includes(r.cat));
      const own = rows.find((r) => r.own);
      const provider = total(rows.map((r) => r.provider));
      const markup = total(rows.map((r) => r.markup));
      const rounding = total(rows.map((r) => r.roundingCents || 0));
      const unit = (cat) => (s.billing.lines.find((x) => x.cat === cat) || {}).unit;
      const list = s.billing.readings.filter((r) => cats.includes(r.line)).map((r) => ({ ...r, unit: unit(r.line) })).sort((a, b) => b.costCents - a.costCents);
      cats.forEach((cat) => Object.entries((s.billing.live || {})[cat] || {}).forEach(([project, c]) => {
        const secs = ((s.billing.liveSecs || {})[cat] || {})[project];
        list.unshift({ what: "Running", project, qty: secs && VC_UNIT_SECS[unit(cat)] ? secs / VC_UNIT_SECS[unit(cat)] : null, unit: unit(cat), costCents: c, markupCents: 0, live: true });
      }));
      const clock = provider + markup - total(list.map((r) => r.costCents + r.markupCents));
      if (clock > 0) list.unshift({ what: "Running", project: (s.projects.find((p) => p.running) || VC.project() || {}).id, qty: null, costCents: clock, markupCents: 0, live: true });
      const projectName = (id) => (s.projects.find((p) => p.id === id) || s.deleted.find((p) => p.id === id) || { name: id }).name;
      const thread = (r) => {
        const rec = r.line === "Containers" && VC.records(r.project);
        const box = rec && rec.containers.find((c) => c.id === r.what);
        const t = box && rec.threads.find((x) => x.id === box.thread);
        const named = t ? t.title : box && (box.role === "Warm spare" ? "Spare for the next thread" : box.role);
        const sub = named ? r.what : r.ids;
        return `<span class="clip">${esc(named || r.what)}</span>${sub ? `<span class="tiny quiet mono clip">${esc(sub)}</span>` : ""}`;
      };
      const fees = s.billing.fixed.filter((f) => f.line === name && f.cents > 0);
      return `<div class="stack loose">
        <div class="stack tight"><span class="huge">${ui.credits(provider + markup)}</span><span class="small quiet">${own ? esc(own.qty) : `${ui.credits(provider)} provider + ${ui.credits(markup - rounding)} markup${rounding ? ` + ${ui.credits(rounding)} hourly rounding` : ""}`}</span></div>
        ${list.length ? `<div class="card flush list" aria-label="Readings">${list.map((r) => `<div>${r.live ? ui.dot("run", "metering now") : ""}<div class="stack tight grow"><span class="row">${thread(r)}</span><span class="tiny quiet">${esc(projectName(r.project))}${r.qty != null && QTY[r.unit] ? ` · ${QTY[r.unit](r.qty)}` : ""}</span></div>
          ${own ? "" : `<span class="money">${ui.credits(r.costCents + r.markupCents)}</span>`}</div>`).join("")}</div>` : ""}
        ${fees.length ? `<div class="stack tight"><span class="field-label">Monthly fees</span><div class="card flush list">${fees.map((f) => `<div><span class="grow clip">${esc(f.what)}</span>${ui.credits(f.cents)}</div>`).join("")}</div></div>` : ""}
      </div>`;
    },
  });

  const STOP_SECS = 72 * 3600;
  const productions = (s) => s.projects.map((p) => [p, VC.records(p.id).envs.find((e) => e.id === "production")]).filter(([, e]) => e);
  const warning = (b) => `Production stops in ${Math.ceil(b.stop.leftSecs / 3600)}h`;
  const walletCheck = (s) => {
    const b = s.billing;
    const empty = VC.wallet(s).funds <= 0;
    const item = s.inbox.find((i) => i.id === "wallet" && !i.done);
    if (empty && !b.stop && !productions(s).length) return "";
    if (empty && !b.stop) {
      b.stop = { leftSecs: STOP_SECS, stopped: false };
      s.inbox.unshift({ id: "wallet", project: null, thread: null, kind: "wallet", title: warning(b), detail: "The wallet is empty. Builds are paused", done: false, minutesAgo: 0 });
      VC.render();
      return "";
    }
    if (empty && !b.stop.stopped) {
      b.stop.leftSecs = Math.max(0, b.stop.leftSecs - 1);
      if (item) item.title = warning(b);
      VC.setText("stop", VC.stopsIn(b));
      VC.setText("stop-short", VC.stopsIn(b, true));
      if (b.stop.leftSecs > 0) return "";
      b.stop.stopped = true;
      productions(s).forEach(([, e]) => { e.state = "stopped"; });
      s.inbox.filter((i) => !i.done && i.kind === "deploy").forEach((i) => {
        Object.assign(i, { done: true, verdict: "Closed: production stopped" });
        const p = s.projects.find((x) => x.id === i.project);
        if (p) p.waiting = Math.max(0, p.waiting - 1);
      });
      if (item) Object.assign(item, { title: "Production stopped", detail: "Data, domains and secrets kept 30 days" });
      VC.render();
      return "";
    }
    if (empty || !b.stop) return "";
    const was = b.stop.stopped;
    b.stop = null;
    productions(s).forEach(([, e]) => { e.state = "ok"; });
    if (item) item.done = true;
    VC.render();
    return was ? "Production is back" : "Production keeps running";
  };
  VC.on("usage-legacy-receipt", () => {
    const s = VC.state;
    const b = s.billing;
    if (b.workspace || !b.stop?.stopped || b.ledger.some((r) => r.legacyReceipt)) return;
    b.ledger.unshift({ cents: ui.purchasedCredits(2500), cashCents: 2500, what: b.card, minutesAgo: 0, legacyReceipt: true });
    const back = walletCheck(s);
    reckon(s);
    VC.toast(back);
  });
  VC.on("usage-run-out", () => {
    const s = VC.state;
    const w = VC.wallet(s);
    const more = Math.max(0, w.funds);
    const active = VC.project();
    if (active && active.spentCents + more >= capOf(active)) active.capCents = raiseTo(active.spentCents + more, capOf(active));
    if (s.billing.spentCents + more >= s.billing.capCents) s.billing.capCents = raiseTo(s.billing.spentCents + more, s.billing.capCents);
    VC.charge(more, "Containers");
    walletCheck(s);
    reckon(s);
    VC.toast("Wallet empty. Production stops in 72h");
  });
  VC.on("usage-skip-stop", () => {
    const s = VC.state;
    if (!s.billing.stop) return;
    s.billing.stop.leftSecs = 1;
    walletCheck(s);
    VC.toast("Production stopped. Data, domains and secrets kept 30 days");
  });

  VC.dialog("refund", {
    title: "Refund wallet balance",
    render: (s) => {
      const { legacy, amount } = VC.refundable(s);
      return `<div class="stack loose"><p>${usd(amount)} returns to the original payment methods.${legacy ? ` This removes ${ui.credits(legacy)} from the legacy wallet.` : ""}</p>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.passkey("wallet-refund", { amount }, `Refund ${usd(amount)}`, "", { label: `Refund ${usd(amount)}` })}</div></div>`;
    },
  });
  VC.on("wallet-refund", (el) => {
    const s = VC.state;
    const b = s.billing;
    const { legacy, amount } = VC.refundable(s);
    if (!amount || !canPay(s) || !el.dataset.confirmed || amount !== Number(el.dataset.amount)) return;
    for (const bucket of b.workspace?.buckets ?? []) if (bucket.refundable) bucket.left = 0;
    const domains = total(b.ledger.filter((r) => r.domain).map((r) => r.cashCents));
    if (domains) b.ledger.unshift({ cents: 0, cashCents: -domains, domain: true, refund: true, minutesAgo: 0 });
    if (legacy) b.ledger.unshift({ cents: -legacy, cashCents: domains - amount, what: "Refund", refund: true, minutesAgo: 0 });
    record(s, `Refunded ${usd(amount)} from the wallet`);
    s.ui.dialog = null;
    walletCheck(s);
    reckon(s);
    VC.toast(`Refunded ${usd(amount)}`);
  });

  /* A wallet row opens what it paid for: a top-up its card payment; a month its bill. */
  VC.on("usage-wallet-row", (el) => { VC.state.ui.dialogArg = el.dataset.i; VC.state.ui.dialog = "wallet-row"; });
  VC.dialog("wallet-row", {
    get title() { const r = VC.wallet(VC.state).rows[Number(VC.state.ui.dialogArg)]; return r ? ledgerName(r) : "Wallet"; },
    render: (s) => {
      const w = VC.wallet(s);
      const r = w.rows[Number(s.ui.dialogArg)];
      if (!r) return "";
      const head = `<div class="row between base"><span class="huge${r.cents > 0 ? " tone-ok" : ""}">${r.cents < 0 ? "" : "+"}${ui.credits(r.cents)}</span><span class="small quiet">${r.live ? r.month : `${ui.ago(r.minutesAgo)} ago`}</span></div>`;
      if (r.refund || (r.cents < 0 && !r.month)) return `<div class="stack">${head}<span>${esc(r.what)}</span></div>`;
      if (r.cents > 0) return `<div class="stack">${head}<span>Paid ${usd(r.cashCents ?? Math.floor(r.cents / 1.5))}${r.expiresAt ? " · expires " + new Date(r.expiresAt).toLocaleDateString() : " · prior paid balance"}</span><span>${esc(r.what === "Automatic" ? `Auto top-up from ${r.card || cardName(s)}` : `From ${(r.what || "").replace(/^Card ending /, "card ")}`)}</span></div>`;
      const invoice = s.billing.invoices.find(([m]) => m === r.month);
      const plan = invoice ? invoice[1] + r.cents : VC.bill(s).plan;
      return `<div class="stack">${head}
        <table class="table"><tbody>
          <tr><td>Builder plan, on the card</td><td class="r">${ui.money(plan)}</td></tr>
          <tr><td>Usage past what is included</td><td class="r">${ui.credits(-r.cents)}</td></tr>
</tbody></table></div>`;
    },
  });

  VC.dealOffer = (s, code, { redeem }) => {
    const key = s.keys.find((k) => k.code === code);
    const today = new Date(Date.UTC(2026, 11, s.billing.day)).toISOString().slice(0, 10);
    if (!key) return { reason: `No deal key ${code}` };
    if (key.state === "revoked") return { reason: `${code} was revoked` };
    if (key.expires < today) return { reason: `${code} ended on ${key.expires}` };
    if (key.uses >= key.limit) return { reason: `${code} has no uses left` };
    if (redeem) key.uses += 1;
    return { terms: { code, kind: key.kind, percent: key.percent || 0, capCents: key.capCents, label: key.label } };
  };
  VC.on("redeem-key", () => {
    const s = VC.state;
    const code = s.ui.keyDraft.trim().toUpperCase();
    if (!code || (s.me.signedIn && (!VC.may("caps") || s.billing.key))) return;
    const { terms, reason } = VC.dealOffer(s, code, { redeem: s.me.signedIn });
    s.ui.keyNote = reason;
    if (reason) return;
    s.ui.keyDraft = "";
    s.ui.dealOpen = null;
    if (!s.me.signedIn) { s.ui.joinKey = terms; VC.toast(`Example · ${code} applies when you start`); return; }
    s.billing.key = { ...terms, day: s.billing.day };
    record(s, `Applied the deal key ${code} in Billing: ${VC.keyTerms(s, terms)}`);
    VC.toast(`Example · ${code}: ${VC.keyTerms(s, terms)}`);
  });
  VC.on("remove-key", () => {
    const s = VC.state;
    if (!s.me.signedIn) { s.ui.joinKey = null; return; }
    if (!VC.may("topUp")) return;
    VC.toast(`Removed ${s.billing.key.code}`);
    s.billing.key = null;
  });
})();
