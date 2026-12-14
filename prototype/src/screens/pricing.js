(() => {
  const { ui, esc } = VC;
  const paidPlans = ["Pro", "Business"];
  /* What the estimate asks, and what one of each uses: [price-list item, quantity in that item's unit, once].
     A million requests is the PRD's small app: 5 ms of compute, one database call that reads 20 rows and writes 1, a tenth of a file write,
     one file read and 1.5 KB of logs; an app that serves any requests is hosted once. Monthly lines run whether or not anyone uses the app. */
  const UNITS = [
    { key: "containerHours", label: "Machine hours", max: 500, step: 5, of: [["Container, 4 vCPU and 8 GB", 1]] },
    { key: "ciRuns", label: "Check runs (8 min each)", max: 500, step: 10, of: [["Container, 4 vCPU and 8 GB", 8 / 60]] },
    { key: "macMinutes", label: "Apple build minutes", max: 300, step: 5, of: [["Mac runner", 1]] },
    { key: "requestsM", label: "Visits (millions of requests)", max: 100, step: 1, of: [["Requests", 1], ["Compute", 5], ["Database requests", 1], ["Database active time", 2.56], ["Database reads", 20], ["Database writes", 1], ["File writes", 0.1], ["File reads", 1], ["Logs", 1.5], ["Log storage", 0.35], ["App", 1, true]] },
    { key: "dbGb", label: "GB of database", max: 50, step: 1, of: [["Database storage", 1]] },
    { key: "cacheGb", label: "GB of cache", max: 20, step: 1, of: [["Cache", 1]] },
    { key: "storageGb", label: "GB of files", max: 500, step: 5, of: [["Files", 1]] },
    { key: "domains", label: "Custom domains", max: 10, step: 1, of: [["Custom domain", 1]] },
    { key: "postgres", label: "Postgres", of: [["CPU", 0.025], ["Memory", 0.5], ["Disk", 1], ["Egress", 1]] },
  ];
  const RECEIPT = { containerHours: "Machines", macMinutes: "Apple and Windows builds", ciRuns: "Checks", requestsM: "Hosting", dbGb: "Hosting", storageGb: "Hosting", postgres: "Hosting", cacheGb: "Cache", domains: "Custom domains" };
  const ZERO = Object.fromEntries(UNITS.map((u) => [u.key, u.max ? 0 : false]));
  const PRESETS = [
    ["First version", "to build", { containerHours: 60, ciRuns: 40, macMinutes: 20, cacheGb: 5 }],
    ["Small app", "a month", { requestsM: 1, dbGb: 1, storageGb: 10, domains: 1 }],
    ["Busy app", "a month", { requestsM: 50, dbGb: 8, storageGb: 200, domains: 1 }],
  ];
  VC_SEED.ui.calc = { ...ZERO, ...PRESETS[1][2] };

  const GROUPS = [["Think", "Your agent"], ["Build", "Building"], ["Run", "Your live app"], ["Service or Postgres", "Servers and Postgres"]];
  const NAMES = {
    "Container, 4 vCPU and 8 GB": "Machine, 4 vCPU and 8 GB", "Container, 8 vCPU and 16 GB": "Machine, 8 vCPU and 16 GB (when available)",
    "Mac runner": "Apple build", "Windows runner": "Windows build", "Simulator or emulator session": "Device test", "Browser session": "Browser test",
    Repository: "Code storage", "Repository operations": "Code operations",
    "Inference, your subscription or key": "Your subscription or API key",
  };
  const UNIT_WORDS = { hour: "an hour", minute: "a minute", month: "a month", "GB-month": "per GB a month", "vCPU-month": "per vCPU a month" };
  const nameOf = (item) => NAMES[item] || item;
  const unitOf = (unit) => UNIT_WORDS[unit] || `per ${unit}`;

  VC.css(`
.public-body > .page.pricing { gap: 4rem; padding-top: clamp(0.5rem, 4vw, 2.5rem); }
.pricing-plans { display: grid; gap: 1rem; grid-template-columns: repeat(auto-fit, minmax(min(20rem, 100%), 1fr)); }
.pricing-plans > .card { display: flex; flex-direction: column; gap: 1.25rem; padding: 1.5rem; }
.pricing-plans ul { display: flex; flex-direction: column; gap: 0.5rem; }
.pricing-plans .push { margin-top: auto; }
.pricing-est { display: grid; gap: 1.5rem 2rem; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); align-items: start; }
.pricing-presets { display: grid; gap: 0.5rem; grid-template-columns: repeat(3, minmax(0, 1fr)); }
.pricing-presets > .card { padding: 0.875rem; display: flex; flex-direction: column; gap: 0.25rem; }
.pricing-sliders { display: grid; gap: 1rem 1.5rem; grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr)); }
.pricing-receipt { padding: 1.25rem; gap: 1rem; }
.pricing-receipt .line { display: flex; align-items: center; gap: 0.5rem; min-width: 0; }
.pricing-receipt .line > :last-child { margin-left: auto; white-space: nowrap; }
.pricing-receipt .line > .pricing-provider { margin-left: auto; white-space: nowrap; }
.pricing-receipt .line > .pricing-provider + * { margin-left: 0; min-width: 4rem; text-align: right; }
.pricing-free { background: var(--card); box-shadow: inset 0 0 0 1.5px var(--input); }
.pricing-table th[colspan] { padding-top: 1.25rem; color: var(--foreground); font-weight: 600; }
@media (max-width: 60rem) { .pricing-est { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 40rem) {
  .public-body > .page.pricing { gap: 3rem; }
  .pricing-presets > .card { padding: 0.5rem; }
  .pricing-presets .big { font-size: 1.125rem; }
  .pricing-table { font-size: 0.75rem; }
  .pricing-table .unit { display: block; }
  .pricing-table th, .pricing-table td { padding-inline: 0.375rem; }
  .pricing-table th:first-child, .pricing-table td:first-child { padding-left: 0.75rem; }
  .pricing-table th:last-child, .pricing-table td:last-child { padding-right: 0.75rem; }
}
`);

  const price = (cents) => ui.credits(cents, 5);
  const pct = (rate) => `${+(rate * 100).toFixed(1)}%`;
  const pays = (row, t) => {
    const cents = row.provider * 100;
    if (t.key?.kind === "unlimited") return cents;
    return row.via === "boat.dev" ? VC_HOURLY(row) - cents * (VC_MARKUP - t.rate) : cents * (1 + t.rate);
  };
  const fee = (cents) => ui.usd(cents, cents % 100 ? 2 : 0);

  const keyOf = (s) => (s.me.signedIn ? s.billing.key : s.ui.joinKey || null);
  const terms = (s) => {
    const { off, plan } = VC.applyKey(keyOf(s), { plan: s.billing.planCents || s.plans.find((p) => p.id === "builder").price * 100, provider: 0, markup: 0 });
    return { key: keyOf(s), rate: s.billing.markup * (1 - off), planCents: plan };
  };
  const was = (before, now) => (before === now ? now : `<s class="quiet">${before}</s> ${now}`);

  const quote = (s, calc) => {
    const key = keyOf(s);
    const offer = { ...s.ui.pricingOffer, points: Number(s.ui.pricingOffer.points) };
    const costs = { plan: Studio.offerPrice(offer), provider: 0, markup: 0, rounding: 0, included: offer.points * Studio.pointUnits };
    const rows = new Map();
    let bill = VC.applyKey(key, costs);
    UNITS.forEach((u) => u.of.forEach(([item, each, once]) => {
      const n = Number(calc[u.key]);
      const qty = once ? Math.min(n, 1) * each : n * each;
      if (!qty) return;
      const name = RECEIPT[u.key];
      const line = rows.get(name) || { name, total: 0, pay: 0 };
      const { provider, markup, rounding } = VC_METER(s.prices.find((p) => p.item === item), qty);
      costs.provider += provider;
      costs.markup += markup;
      costs.rounding += rounding;
      const next = VC.applyKey(key, costs);
      line.total += provider;
      line.pay += provider + next.markup - bill.markup + next.rounding - bill.rounding;
      if (line.pay) rows.set(name, line);
      bill = next;
    }));
    return { rows: [...rows.values()], provider: costs.provider, markup: bill.markup, rounding: bill.rounding, usage: bill.spend + bill.allowance, free: bill.allowance + bill.included, planCents: bill.plan, total: bill.spend + bill.allowance };
  };

  const applied = (s) => {
    const key = keyOf(s);
    return `<div class="row small">${ui.dot("ok", "example deal key applied")}<span class="grow">Example · <strong class="mono">${esc(key.code || key.label)}</strong> <span class="quiet">${key.kind === "unlimited" ? `no plan fee, no markup, ${ui.credits(key.capCents)} of usage a month` : `${key.percent}% off the plan and the markup`}</span></span>${ui.btn("", "remove-key", { kind: "ghost icon sm", icon: "x", label: "Remove the deal key" })}</div>`;
  };

  ui.deal = {
    terms, pct,
    pays: (s, item) => pays(s.prices.find((p) => p.item === item), terms(s)),
    field: (s, id) => (keyOf(s) ? applied(s)
      : `<div class="stack tight">${ui.dealKey({ id, model: "ui.keyDraft", act: "redeem-key" })}${s.ui.keyNote && s.ui.dealOpen === id ? `<span class="small tone-fail" role="alert">${esc(s.ui.keyNote)}</span>` : ""}</div>`),
  };

  const plans = (s) => {
    const { cadence } = s.ui.pricingOffer;
    const points = Number(s.ui.pricingOffer.points);
    const start = s.me.signedIn ? ui.btn("Manage plan", null, { go: "usage" }) : ui.btn("Start free", "signin-mode", { data: { mode: "join" } });
    const choose = (plan) => ui.btn(s.me.signedIn ? "Manage plan" : "Get started", "pricing-plan", { data: { plan } });
    return `<section class="stack" aria-label="Plans"><div class="row wrap between">
      ${ui.seg("ui.pricingOffer.cadence", [["month", "Monthly"], ["year", "Annual · 2 months free"]], { label: "Billing cadence" })}
      <label>Monthly points <select class="input" data-model="ui.pricingOffer.points" data-model-live>${Studio.workspaceTiers.map((p) => `<option value="${p}"${p === points ? " selected" : ""}>${p.toLocaleString()}</option>`).join("")}</select></label></div>
      <div class="pricing-plans"><div class="card"><strong>Free</strong>
        <div class="row base wrap"><span class="huge">${Studio.freePromptLimit} prompts</span><span>+ ${Studio.freeBuildSeconds / Studio.hourSeconds} hours of machine builds</span></div>
        <ul><li>One allowance for your first workspace. No card required.</li><li>${ui.credits(Studio.trialGrant)} for other usage and extra build time. Free ends after ${Studio.trialLength} days or when those points run out.</li><li>Automatic repairs and retries use the original prompt. Choose a paid plan for more prompts.</li></ul><div class="push">${start}</div></div>
      ${paidPlans.map((plan) => `<div class="card" aria-label="${plan} plan"><strong>${plan}</strong>
        <div class="row base wrap"><span class="huge">${fee(Studio.offerPrice({ plan, cadence, points }))}</span><span class="quiet">per workspace, ${cadence === "year" ? "paid annually" : "a month"}</span></div>
        <ul><li>${points.toLocaleString()} points deposited monthly${cadence === "year" ? ", 12 times per annual term" : ""}.</li><li>All builders included at no added cost.</li>
          <li>${cadence === "year" ? "Points expire one month after the annual term ends." : "Monthly points expire after two billing cycles."}</li>
          ${plan === "Business" ? "<li>Monthly project spending reports and invoice exports.</li>" : ""}
          <li>50-point top-ups · ${plan === "Pro" ? "$15" : "$30"} · valid 12 months.</li>
          <li>Unexpired subscription and pack points are suspended after your plan ends. Resubscribe before expiry to reactivate them.</li></ul><div class="push">${choose(plan)}</div></div>`).join("")}</div>
      <p class="small quiet">Invite codes apply to the first subscription. Time-limited codes require monthly billing. Existing Builder subscriptions and prior paid balances are honored. New cash deposits only pay for domain registration. Usage is shown in points. Payments are in dollars.</p>
    </section>`;
  };

  const slider = (s, u) => `<label class="stack tight" for="pricing-${u.key}"><span class="row between"><span>${u.label}</span><span class="num" data-tick="pricing-${u.key}">${s.ui.calc[u.key]}</span></span>
      <input type="range" id="pricing-${u.key}" min="0" max="${u.max}" step="${u.step}" value="${s.ui.calc[u.key]}" data-model="ui.calc.${u.key}"></label>`;

  const presets = (s) => PRESETS.map(([name, per, set], i) => {
    const full = { ...ZERO, ...set };
    const on = Object.keys(ZERO).every((k) => s.ui.calc[k] === full[k]);
    return `<button type="button" class="card pick" data-act="pricing-preset" data-n="${i}" aria-pressed="${on}"><span class="small">${name}</span><span class="big">${ui.credits(quote(s, full).total)}</span><span class="tiny quiet">${per}</span></button>`;
  }).join("");

  const headline = (s) => {
    const q = quote(s, s.ui.calc);
    const t = terms(s);
    const paid = q.usage ? (q.usage - q.free) / q.usage : 0;
    const first = Object.keys(ZERO).every((k) => s.ui.calc[k] === { ...ZERO, ...PRESETS[0][2] }[k]);
    return `<div class="row between base"><span class="quiet">${first ? "Points to build" : "Monthly usage"}</span><span class="huge">${ui.credits(q.total)}</span></div>
      ${ui.bar([{ value: q.provider * paid, tone: "s1", label: "Base points" }, { value: q.markup * paid, tone: "s2", label: "Markup" }, { value: q.rounding * paid, tone: "s3", label: "Hourly rate rounding" }, { value: q.free, tone: "pricing-free", label: "Included usage" }], "Monthly costs with included usage outlined")}
      <div class="stack tight">
        <div class="line"><span class="swatch s1"></span><span>Base points</span>${ui.credits(q.provider)}</div>
        <div class="line"><span class="swatch s2"></span><span>Markup ${was(pct(s.billing.markup), pct(t.rate))}</span>${ui.credits(q.markup)}</div>
        ${q.rounding ? `<div class="line"><span class="swatch s3"></span><span>Hourly rate rounding</span>${ui.credits(q.rounding)}</div>` : ""}
        <div class="line"><span class="swatch pricing-free"></span><span>${t.key && t.key.kind === "unlimited" ? "Free usage" : "Included usage"}</span>${ui.credits(-q.free)}</div>
        <div class="line"><span>Additional points needed</span>${ui.credits(Math.max(0, q.total - q.free))}</div>
        <div class="line"><span class="swatch s5"></span><span>${esc(s.ui.pricingOffer.plan)} workspace plan</span><span>${ui.money(q.planCents)}${s.ui.pricingOffer.cadence === "year" ? "/year" : "/month"}</span></div>
      </div>`;
  };

  const lines = (s) => {
    const q = quote(s, s.ui.calc);
    if (!q.rows.length) return `<span class="small quiet">Nothing yet</span>`;
    const line = (l) => `<div class="line small"><span class="clip">${esc(l.name)}</span><span class="quiet pricing-provider">${ui.credits(l.total)}</span>${ui.credits(l.pay)}</div>`;
    return `<div class="line tiny quiet"><span class="pricing-provider">Base points</span><span>Points used</span></div>
      ${q.rows.map(line).join("")}<p class="tiny quiet">We round the hourly rate up once and bill by the second. Other items use whole cents of markup per item.</p>`;
  };

  const estimate = (s) => `<section class="pricing-est" aria-label="Estimate">
      <div class="stack loose">
        <label class="row between">Estimate for <select class="input" data-model="ui.pricingOffer.plan" data-model-live>${paidPlans.map((plan) => `<option value="${plan}"${plan === s.ui.pricingOffer.plan ? " selected" : ""}>${plan} workspace</option>`).join("")}</select></label>
        <div class="pricing-presets" data-tick="pricing-presets" role="group" aria-label="Examples">${presets(s)}</div>
        ${ui.disclosure("pricing-adjust", "Adjust", `<p class="small quiet">Machines and checks use 4 vCPU and 8 GB at ${price(ui.deal.pays(s, "Container, 4 vCPU and 8 GB"))} an hour, billed by the second. We add up time across machines in the same project. Fractional usage carries toward your next run. Generation is additional and varies with actual Surplus cost.</p><div class="pricing-sliders">${UNITS.filter((u) => u.max).map((u) => slider(s, u)).join("")}
          <label class="row between" for="pricing-postgres"><span>Postgres</span><input type="checkbox" class="switch" id="pricing-postgres" data-model="ui.calc.postgres"${s.ui.calc.postgres ? " checked" : ""}></label></div>`)}
      </div>
      <div class="card stack pricing-receipt" aria-label="Receipt">
        <div class="stack" data-tick="pricing-headline">${headline(s)}</div>
        ${ui.disclosure("pricing-lines", "Every line", `<div class="stack tight" data-tick="pricing-lines">${lines(s)}</div>`)}
        ${!s.me.signedIn || VC.may("caps") ? ui.deal.field(s, "pricing-key") : ""}
      </div>
    </section>`;

  const list = (s) => {
    const t = terms(s);
    const row = (p) => {
      const cents = p.provider === null ? null : p.provider * 100;
      const cells = p.own ? [`<span class="quiet">yours</span>`, `<strong>0 points to Slop</strong>`]
        : cents === null ? [`<span class="quiet">Varies by model and request</span>`, `<strong>2.5× actual Surplus cost in points</strong>`]
        : [price(cents), `<strong>${price(pays(p, t))}</strong>`];
      return `<tr><td><span>${esc(nameOf(p.item))}</span> ${cents !== null && !p.own ? `<span class="small quiet unit nowrap">${esc(unitOf(p.unit))}</span>` : ""}</td>${cells.map((c) => `<td class="r nowrap">${c}</td>`).join("")}</tr>`;
    };
    const table = `<div class="stack"><span class="small quiet">We add ${pct(VC_MARKUP)} to the provider price. For machines and browser tests, we round the hourly rate up to a whole cent once before discounts and bill by the second.</span>
      <div class="card flush scroll-x"><table class="table pricing-table"><thead><tr><th>Item</th><th class="r">Base points</th><th class="r">Points used</th></tr></thead>
      ${GROUPS.map(([g, label]) => `<tbody><tr><th colspan="3" scope="rowgroup">${label}</th></tr>${s.prices.filter((p) => p.group === g).map(row).join("")}</tbody>`).join("")}</table></div></div>`;
    return ui.disclosure("pricing-list", "Full price list", table);
  };

  VC.screen("pricing", {
    shell: "public", title: "Pricing",
    render: (s) => `<div class="page pricing">
        <h1 class="sr">Pricing</h1>
        ${plans(s)}
        ${estimate(s)}
        ${list(s)}
      </div>`,
    live: (s) => ({ ...Object.fromEntries(UNITS.filter((u) => u.max).map((u) => [`pricing-${u.key}`, s.ui.calc[u.key]])), "pricing-presets": presets(s), "pricing-headline": headline(s), "pricing-lines": lines(s) }),
  });

  VC.on("pricing-preset", (el) => { Object.assign(VC.state.ui.calc, ZERO, PRESETS[Number(el.dataset.n)][2]); });
  VC.on("pricing-plan", (el) => VC.openOffer({ ...VC.state.ui.pricingOffer, plan: el.dataset.plan }));
})();
