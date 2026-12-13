(() => {
  const { ui, esc } = VC;
  VC.css(`
.admin-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.admin-table td, .admin-table th { white-space: nowrap; }
.admin-table tr.revoked td { color: var(--muted-foreground); }
.admin-table tr.revoked code, .admin-table tr.revoked .admin-label { text-decoration: line-through; }
.admin-cards { display: none; }
@media (max-width: 479px) { .list > .admin-stale { flex-wrap: wrap; } .admin-stale > .grow { flex-basis: 100%; } .admin-stale > .num { flex: 1; } }
@media (max-width: 1179px) {
  .admin-table.cards { display: none; }
  .admin-cards { display: flex; flex-direction: column; }
  .admin-cards > div { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.25rem 1rem; align-items: center; padding: 0.875rem 1rem; border-top: 1px solid var(--border); }
  .admin-cards > div:first-child { border-top: 0; }
  .admin-cards > div > :nth-child(even) { justify-self: end; }
  .admin-cards > div > .admin-full { grid-column: 1 / -1; justify-self: start; }
}
`);

  Object.assign(VC_SEED.ui, { adminTab: "organizations", newKey: { kind: "percent", percent: 50, capCents: 5000, uses: 25, label: "", expires: "2027-06-02" } });
  Object.assign(VC_SEED.platform, {
    swept: [["Machines put to sleep", 61], ["Sessions ended", 12], ["Previews deleted", 9], ["Cache entries expired", 14]],
    stale: [
      { id: "boat-7f3a91", what: "Machine", via: "boat.dev", hours: 31, cents: 112 },
      { id: "mac-pool-4", what: "Mac runner", via: "hosted macOS", hours: 26, cents: 960 },
      { id: "pr-218.kite.preview", what: "Preview", via: "Cloudflare Workers", hours: 212, cents: 0 },
    ],
  });

  const TABS = [["organizations", "Organizations"], ["keys", "Keys"], ["cleanup", "Cleanup"]];
  const { planCents, planIncludedCents, markup } = VC_SEED.billing;
  const SAMPLE = { plan: planCents, provider: 25000, markup: Math.round(25000 * markup), included: planIncludedCents };
  const usd = ui.usd;
  const discount = (k) => (k.kind === "unlimited" ? `Free usage to ${ui.dollars(k.capCents)} a month` : `${k.percent}% off`);
  const later = (months) => new Date(Date.UTC(2026, 11 + months, 2)).toISOString().slice(0, 10);
  const ends = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  /* An organization's month as its own Billing would bill it: plan fees for each builder, usage at provider price plus markup, less the usage the plan includes, all under its deal key. A trial pays nothing. */
  const revenue = ({ plan, total }) => plan + Math.ceil((total - plan) / 1.5);
  const month = (s, t, workspace) => {
    if (workspace) { const b = VC.bill(workspace); return { revenue: revenue(b), cost: b.provider, plan: b.plan }; }
    if (t.settled) return t.settled;
    if (t.costCents == null) return null;
    if (t.plan === "Trial") return { revenue: 0, cost: t.costCents, plan: 0 };
    const key = s.keys.find((k) => k.code === t.key) || null;
    const bill = VC.applyKey(key, { plan: planCents * t.builders, provider: t.costCents, markup: Math.round(t.costCents * markup), included: planIncludedCents * t.builders });
    return { revenue: revenue(bill), cost: t.costCents, plan: bill.plan };
  };
  const organization = (s, t) => {
    const workspace = [s, ...s.orgs].find((o) => o.org.slug === t.slug);
    return { t, workspace, builders: workspace ? VC.builders(workspace).length : t.builders, bill: month(s, t, workspace) };
  };
  /* An organization's awake machines: this one's from its projects' records, any other's as reported; none while suspended. */
  const awake = (s, t) => (t.suspended ? 0 : t.slug === s.org.slug ? s.projects.reduce((n, p) => n + VC.records(p.id).containers.filter((c) => c.state !== "hibernated").length, 0) : t.containers);
  const amount = (cents) => cents == null ? "Unavailable" : ui.money(cents);
  const margin = (m) => !m ? "Unavailable" : `<span class="${m.revenue < m.cost ? "tone-fail" : ""}">${ui.money(m.revenue - m.cost)}</span>`;
  /* Open read-only is the support view: it changes nothing and adds one Staff entry to that organization's Activity. */
  const open = (t) => ui.btn("Open read-only", "admin-open", { kind: "ghost", size: "sm", label: `Open ${t.name} read-only`, data: { slug: t.slug } });
  const activityFor = (s, t) => t.slug === s.org.slug ? s.audit : s.orgs.find((o) => o.org.slug === t.slug)?.audit ?? (t.audit ??= []);
  const staffNote = (s, t, what, by = "Slop staff") => activityFor(s, t).unshift({ icon: "eye", what, by, channel: "staff", minutesAgo: 0 });
  const status = (t) => t.suspended === undefined ? "Status unavailable" : t.suspended ? "Suspended" : "Not suspended";
  const action = (t) => t.suspended === undefined ? "" : t.suspended ? ui.btn("Reinstate", "restore-org", { kind: "ghost", size: "sm", data: { slug: t.slug } }) : ui.btn("Suspend", "open-dialog", { kind: "ghost", size: "sm", label: `Suspend ${t.name}`, data: { name: "suspend-org", arg: t.slug } });

  const preview = (label, content) => ui.disclosure(`staff-${label}`, `Preview planned ${label}`, `<div class="stack loose">
      <p class="well small">Design preview · These actions change sample data only. They’re unavailable in the live staff console.</p>
      ${content}
    </div>`, { cls: "card" });

  const organizations = (s) => {
    const find = (s.ui.adminFind || "").trim().toLowerCase();
    const rows = s.tenants.filter((t) => !find || [t.name, t.slug].some((value) => value.toLowerCase().includes(find)))
      .map((t) => organization(s, t))
      .sort((a, b) => a.bill && b.bill ? (a.bill.revenue - a.bill.cost) - (b.bill.revenue - b.bill.cost) : Number(!!b.bill) - Number(!!a.bill));
    const none = find && !rows.length ? `<div class="row wrap"><p class="quiet grow">No matching organizations on this page</p>${ui.btn("Clear", "admin-find-clear", { kind: "ghost", size: "sm" })}</div>` : "";
    const identity = (t) => `<div class="stack tight"><strong>${esc(t.name)}</strong><span class="small quiet">${esc(t.slug)} · ${status(t)}</span></div>`;
    return `<div class="admin-head">
        <label class="grow" style="max-width:20rem"><span class="sr">Find an organization on this page</span><input class="input" type="search" id="admin-find" data-model="ui.adminFind" data-model-live value="${esc(s.ui.adminFind || "")}" placeholder="Search this page" autocomplete="off"></label>
        <span class="small quiet">This month · Lowest known margin first</span>
      </div>
      ${none || `<section class="card flush" aria-label="Organizations">
        <div class="scroll-x"><table class="table admin-table cards">
          <thead><tr><th>Organization</th><th class="r">Builders</th><th class="r">Revenue</th><th class="r">Provider cost</th><th class="r">Margin</th><th class="r">Support</th></tr></thead>
          <tbody>${rows.map(({ t, builders, bill }) => `<tr><td>${identity(t)}</td>
            <td class="r num">${builders}</td><td class="r">${amount(bill?.revenue)}</td><td class="r">${amount(bill?.cost)}</td><td class="r">${margin(bill)}</td><td class="r">${open(t)}</td></tr>`).join("")}</tbody>
        </table></div>
        <div class="admin-cards">${rows.map(({ t, builders, bill }) => `<div>${identity(t)}<span class="big nowrap"><small class="small quiet">Margin</small> ${margin(bill)}</span>
          <span class="small quiet admin-full">Revenue ${amount(bill?.revenue)} · Provider cost ${amount(bill?.cost)}</span><span class="small quiet">Builders ${builders}</span><span>${open(t)}</span></div>`).join("")}</div>
      </section>`}
      ${rows.length ? preview("suspension", `<div class="list">${rows.map(({t}) => `<div class="row wrap"><span class="grow">${esc(t.name)} · ${status(t)}</span>${action(t)}</div>`).join("")}</div>`) : ""}`;
  };

  const keys = (s) => `<div class="admin-head"><span class="small quiet">${ui.plural(s.keys.filter((k) => k.state === "active").length, "active deal key")}</span>${ui.btn("New deal key", "admin-new-key", { kind: "primary", icon: "plus" })}</div>
      <section class="card flush" aria-label="Keys"><div class="scroll-x"><table class="table admin-table cards">
        <thead><tr><th>Key</th><th>Discount</th><th class="r">Uses</th><th>Expires</th><th></th></tr></thead>
        <tbody>${s.keys.map((k) => `<tr class="${k.state === "revoked" ? "revoked" : ""}">
          <td><div class="stack tight"><span class="row tight"><code>${esc(k.code)}</code>${copy(k)}</span><span class="small quiet admin-label">${esc(k.label)}</span></div></td>
          <td class="small">${esc(discount(k))}</td>
          <td class="r num small">${k.uses} of ${k.limit}</td>
          <td class="small">${esc(ends(k.expires))}</td>
          <td class="r">${revoke(k)}</td></tr>`).join("")}</tbody>
      </table></div>
      <div class="admin-cards">${s.keys.map((k) => `<div class="${k.state === "revoked" ? "quiet" : ""}"><span class="row tight" style="min-width:0"><code class="clip">${k.state === "revoked" ? `<s>${esc(k.code)}</s>` : esc(k.code)}</code>${copy(k)}</span><span>${revoke(k)}</span>
        <span class="small quiet" style="grid-column:1/-1">${esc(k.label)} · ${esc(discount(k))} · ${k.uses} of ${k.limit} · ${esc(ends(k.expires))}</span></div>`).join("")}</div></section>`;
  const copy = (k) => (k.state === "active" ? `<button type="button" class="btn ghost icon sm" data-act="copy" data-text="${esc(k.code)}" aria-label="Copy ${esc(k.code)}">${ui.icon("copy", 14)}</button>` : "");
  const revoke = (k) => (k.state === "active" ? ui.btn("Revoke", "open-dialog", { kind: "ghost", size: "sm", label: `Revoke ${k.code}`, data: { name: "revoke-key", arg: k.code } }) : `<span class="small quiet">Revoked</span>`);

  const cleanup = (s) => {
    const p = s.platform;
    const spent = p.stale.reduce((n, x) => n + x.cents, 0);
    return `<section class="stack" aria-label="Unowned at providers">
        <p>${p.stale.length ? `${p.stale.length} unowned at providers · ${usd(spent)} spent so far` : "Nothing unowned at providers"}</p>
        ${p.stale.length ? `<div class="card flush list">${p.stale.map((x) => `<div class="admin-stale"><div class="stack tight grow"><span>${esc(x.what)} at ${esc(x.via)}</span><span class="tiny quiet mono clip">${esc(x.id)}</span></div>
          <span class="small quiet num nowrap">${ui.ago(x.hours * 60)} · ${ui.cents(x.cents)}</span>${ui.btn("Delete", "open-dialog", { kind: "ghost", size: "sm", label: `Delete ${x.id} at ${x.via}`, data: { name: "delete-stale", arg: x.id } })}</div>`).join("")}</div>` : ""}
      </section>
      <section class="stack" aria-label="Cleaned up today">
        <p>Cleaned up today · ${p.sweptToday}</p>
        <div class="card flush list">${p.swept.map(([label, n]) => `<div><span class="grow">${esc(label)}</span><span class="num">${n}</span></div>`).join("")}</div>
      </section>`;
  };

  const planOf = (workspace, t) => {
    if (!workspace) return t.plan;
    const { term, trial, planDeclined } = workspace.billing;
    if (planDeclined) return "No plan";
    if (term) return term.receipts.length ? "Builder" : "No plan";
    return trial?.daysLeft > 0 && VC.wallet(workspace).trialLeft > 0 ? "Trial" : "No plan";
  };
  const supportEntry = (t, entry) => {
    const staffEvents = ["Slop staff suspended the organization", "Slop staff reinstated the organization", `Slop support opened ${t.name} read-only`];
    const what = entry.channel === "staff" && staffEvents.includes(entry.what) ? entry.what : "Organization activity";
    return { what, minutesAgo: entry.minutesAgo };
  };
  const support = (s) => {
    const t = s.tenants.find((x) => x.slug === s.ui.adminOrg);
    if (!t) return `<p class="quiet">Organization not found</p>`;
    const { workspace, builders, bill } = organization(s, t);
    const projects = workspace?.projects;
    const facts = [["Workspace plan", esc(planOf(workspace, t))], ["Builders", builders], ["Machines awake", "Unavailable"],
      ["Plan charges", amount(bill?.plan)], ["Usage paid from wallet", amount(bill?.plan == null ? undefined : bill.revenue - bill.plan)], ["Paid this month", amount(bill?.revenue)]];
    const activity = s.ui.supportActivity ?? [];
    return `<div class="well row wrap">${ui.icon("eye", 14)}<span class="grow">Support view · read-only for ${esc(t.name)}</span><a href="#admin/organizations" data-go="admin/organizations">Close support view</a></div>
      <p class="small quiet">This visit is recorded in the organization’s Activity.</p>
      <h2>${esc(t.name)} · ${status(t)}</h2>
      <div class="card flush list">${facts.map(([k, v]) => `<div><span class="grow quiet">${k}</span>${v}</div>`).join("")}</div>
      <section class="stack tight" aria-label="Projects"><strong class="small">Projects</strong>
        ${!projects ? `<span class="small quiet">Unavailable</span>` : !projects.length ? `<span class="small quiet">No projects</span>` : `
          <p class="small quiet">${projects.length > 200 ? "Showing the 200 most recently updated projects. " : ""}Spend by project is unavailable.</p>
          <div class="card flush list">${projects.slice(0, 200).map((p) => `<div><span class="grow clip">${esc(p.name)}</span></div>`).join("")}</div>`}
      </section>
      <section class="stack tight" aria-label="Recent activity"><strong class="small">Recent activity</strong><div class="card flush list">${activity.map((r) => `<div><span class="grow clip small">${esc(r.what)}</span><span class="small quiet nowrap">${ui.ago(r.minutesAgo)}</span></div>`).join("") || '<div class="small quiet">No recent activity</div>'}</div></section>`;
  };

  const BODY = {
    organizations,
    keys: (s) => `<section class="card stack"><h2>Deal keys unavailable</h2><p class="quiet">Issuing and revoking keys is unavailable in the staff console.</p></section>${preview("key management", keys(s))}`,
    cleanup: (s) => `<section class="card stack"><h2>Provider inventory unavailable</h2><p class="quiet">Slop can’t confirm which resources are unowned. Scanning and deletion are unavailable.</p></section>${preview("cleanup", cleanup(s))}`,
    org: support,
  };
  VC.screen("admin", {
    shell: "app", title: "Staff console",
    enter: (s, r) => {
      s.ui.adminTab = BODY[r.seg] ? r.seg : "organizations";
      const slug = r.seg === "org" ? decodeURIComponent(r.segs[1] || "") : null;
      const t = slug && slug !== s.ui.adminOrg && s.tenants.find((x) => x.slug === slug);
      if (t) {
        s.ui.supportActivity = (t.slug === s.org.slug ? VC.record(s) : activityFor(s, t)).slice(0, 5).map((entry) => supportEntry(t, entry));
        staffNote(s, t, `Slop support opened ${t.name} read-only`, "Slop support");
      }
      s.ui.adminOrg = slug;
    },
    live: (s) => ({ "admin-sample": sample(s.ui.newKey), "admin-size": size(s.ui.newKey) }),
    render: (s) => {
      const tab = BODY[s.ui.adminTab] ? s.ui.adminTab : "organizations";
      return `<div class="page">
        ${tab === "org" ? "" : `<div><div class="seg" role="group" aria-label="Staff console">${TABS.map(([id, label]) => `<button type="button" data-go="admin/${id}" aria-pressed="${tab === id}">${label}</button>`).join("")}</div></div>`}
        ${BODY[tab](s)}
      </div>`;
    },
  });

  const size = (k) => (k.kind === "percent" ? `${k.percent}% off the plan and markup` : `${ui.dollars(k.capCents)} a month`);
  const sample = (k) => {
    const before = revenue(VC.applyKey(null, SAMPLE));
    const after = revenue(VC.applyKey(k, SAMPLE));
    return `Sample bill ${usd(before)} → ${usd(after)}`;
  };
  const onStaff = (name, run) => VC.on(name, (el) => {
    if (VC.may("admin")) return run(el);
  });
  onStaff("admin-new-key", () => {
    const k = VC.state.ui.newKey;
    k.label = "";
    VC.state.ui.dialog = "new-key";
  });
  VC.dialog("new-key", {
    title: "New deal key",
    render: (s) => {
      const k = s.ui.newKey;
      return `<form class="stack loose" data-submit="issue-key">
        <label class="field"><span>Label</span><input class="input" id="admin-label" data-model="ui.newKey.label" value="${esc(k.label)}" autocomplete="off"></label>
        <div class="stack">${ui.seg("ui.newKey.kind", [["percent", "Percent off"], ["unlimited", "Free usage"]], { label: "Kind of key" })}
          <label class="row between" for="admin-size"><span class="sr">Size</span><span class="big" data-tick="admin-size">${size(k)}</span></label>
          ${k.kind === "percent"
            ? `<div class="row"><input class="grow" type="range" id="admin-size" min="1" max="100" step="1" data-model="ui.newKey.percent" value="${k.percent}"><label class="field" style="flex:0 0 5rem"><span class="sr">Percent off</span><input class="input num" id="admin-percent" type="number" min="1" max="100" step="1" data-model="ui.newKey.percent" value="${k.percent}"></label></div>`
            : `<input type="range" id="admin-size" min="500" max="50000" step="500" data-model="ui.newKey.capCents" value="${k.capCents}">`}</div>
        <div class="row"><label class="field" style="flex:0 0 6rem"><span>Uses</span><input class="input num" id="admin-uses" type="number" min="1" data-model="ui.newKey.uses" value="${esc(k.uses)}"></label>
          <label class="field grow"><span>Expires</span><select class="select" id="admin-expires" data-model="ui.newKey.expires">${[3, 6, 12].map((n) => `<option value="${later(n)}"${later(n) === k.expires ? " selected" : ""}>In ${n} months · ${ends(later(n))}</option>`).join("")}</select></label></div>
        <p class="small quiet" data-tick="admin-sample">${sample(k)}</p>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}<button type="submit" class="btn primary">Issue deal key</button></div>
      </form>`;
    },
  });
  onStaff("issue-key", () => {
    const s = VC.state;
    const k = s.ui.newKey;
    if (!(k.uses >= 1)) { VC.toast("A deal key needs at least one use"); return; }
    const label = k.label.trim() || (k.kind === "unlimited" ? "Free usage" : `${k.percent}% off`);
    const word = label.toUpperCase().replace(/[^A-Z0-9]+/g, "").slice(0, 10) || "KEY";
    const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
    const tail = Array.from({ length: 4 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
    const code = `VC-${word}-${tail}`;
    s.keys.unshift({ code, kind: k.kind, percent: k.kind === "percent" ? k.percent : undefined, label, capCents: k.kind === "unlimited" ? k.capCents : 0, uses: 0, limit: Math.floor(k.uses), expires: k.expires, state: "active" });
    s.ui.dialog = null;
    VC.toast(`Issued ${code}`);
  });

  const holders = (s, code) => ({
    workspaces: [s, ...s.orgs].filter((o) => o.billing.key?.code === code),
    tenants: s.tenants.filter((t) => t.key === code),
  });
  VC.dialog("revoke-key", {
    get title() { return `Revoke ${VC.state.ui.dialogArg}`; },
    render: (s) => {
      const k = s.keys.find((x) => x.code === s.ui.dialogArg);
      if (!k) return "";
      const { workspaces, tenants } = holders(s, k.code);
      const held = new Set([...workspaces.map((o) => o.org.slug), ...tenants.map((t) => t.slug)]).size;
      return ui.consequence({ text: `Charges already made stay as they are. ${!held ? "No organization holds it." : held === 1 ? "The organization holding it pays list price from the next charge." : `The ${held} organizations holding it pay list price from the next charge.`}`, button: "Revoke", act: "revoke-key", data: { code: k.code } });
    },
  });
  onStaff("revoke-key", (el) => {
    const s = VC.state;
    const { code } = el.dataset;
    const { workspaces, tenants } = holders(s, code);
    for (const t of tenants) {
      t.settled = organization(s, t).bill;
      t.key = null;
    }
    for (const o of workspaces) o.billing.key = null;
    if (s.ui.joinKey?.code === code) s.ui.joinKey = null;
    s.keys.find((k) => k.code === code).state = "revoked";
    s.ui.dialog = null;
    VC.toast(`Revoked ${code}`);
  });

  VC.dialog("suspend-org", {
    get title() { const t = VC.state.tenants.find((x) => x.slug === VC.state.ui.dialogArg); return `Suspend ${t?.name ?? "organization"}`; },
    render: (s) => {
      const t = s.tenants.find((x) => x.slug === s.ui.dialogArg);
      if (!t) return "";
      const n = awake(s, t);
      const working = t.slug === s.org.slug ? s.projects.reduce((k, p) => k + VC.records(p.id).threads.filter((x) => x.state === "working" || x.state === "waiting").length, 0) : 0;
      const stops = [n && `${ui.plural(n, "machine")} stop`, working && `${ui.plural(working, "working thread")} close without merging (branches kept); their questions and approvals end`].filter(Boolean).join(" and ");
      return `<div class="stack loose"><p>${esc(`${stops ? `${stops}. ` : ""}Nothing new starts until it is reinstated. Production keeps serving and data is kept; members can still sign in, read and pay.`)}</p>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.passkey("suspend-org", { slug: t.slug }, `Suspend ${t.name}`, "", { label: "Suspend", kind: "destructive" })}</div></div>`;
    },
  });
  onStaff("suspend-org", (el) => {
    const s = VC.state;
    const t = s.tenants.find((x) => x.slug === el.dataset.slug);
    if (t?.suspended !== false) return;
    s.platform.activeContainers -= awake(s, t);
    t.suspended = true;
    t.containers = 0;
    if (t.slug === s.org.slug) { s.org.suspended = true; VC.halt(s); }
    staffNote(s, t, "Slop staff suspended the organization");
    s.ui.dialog = null;
    VC.toast(`Suspended ${t.name}`);
  });
  onStaff("restore-org", (el) => {
    const s = VC.state;
    const t = s.tenants.find((x) => x.slug === el.dataset.slug);
    if (!t?.suspended) return;
    t.suspended = false;
    if (t.slug === s.org.slug) delete s.org.suspended;
    staffNote(s, t, "Slop staff reinstated the organization");
    VC.toast(`Reinstated ${t.name}`);
  });

  onStaff("admin-find-clear", () => { VC.state.ui.adminFind = ""; VC.state.ui.focus = "admin-find"; });
  onStaff("admin-open", (el) => {
    const s = VC.state;
    const t = s.tenants.find((x) => x.slug === el.dataset.slug);
    VC.go(`admin/org/${encodeURIComponent(t.slug)}`);
    VC.toast(`Opened ${t.name} read-only · its Owners and Admins see the visit in Activity`);
  });

  VC.dialog("delete-stale", {
    get title() { const x = VC.state.platform.stale.find((y) => y.id === VC.state.ui.dialogArg); return x ? `Delete at ${x.via}` : "Delete at provider"; },
    render: (s) => {
      const x = s.platform.stale.find((y) => y.id === s.ui.dialogArg);
      if (!x) return "";
      return ui.consequence({ text: `${x.what} ${x.id} is deleted at ${x.via}. It has no owner at slop.tech.`, button: "Delete", act: "delete-stale", data: { id: x.id } });
    },
  });
  onStaff("delete-stale", (el) => {
    const p = VC.state.platform;
    const x = p.stale.find((y) => y.id === el.dataset.id);
    p.stale = p.stale.filter((y) => y !== x);
    VC.state.ui.dialog = null;
    VC.toast(`Deleted ${x.id} at ${x.via}`);
  });
})();
