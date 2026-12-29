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
    inventory: { complete: true, orphans: [
      { id: "boat-7f3a91", provider: "boat", kind: "sandbox", org: "kite", project: "preview", hours: 31, costCents: 112, owned: false, running: false, listed: true },
    ] },
  });

  const TABS = [["organizations", "Organizations"], ["keys", "Discounts"], ["logs", "Logs"], ["cleanup", "Cleanup"]];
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
  const workspaceFor = (s, t) => [s, ...s.orgs].find((o) => o.org.slug === t.slug);
  const organization = (s, t) => {
    const workspace = workspaceFor(s, t);
    return { t, workspace, builders: workspace ? VC.builders(workspace).length : t.builders, bill: month(s, t, workspace) };
  };
  /* An organization's awake machines: this one's from its projects' records, any other's as reported; none while suspended. */
  const awake = (s, t) => {
    const workspace = workspaceFor(s, t);
    return t.suspended ? 0 : workspace ? workspace.projects.reduce((n, p) => n + VC.records(p.id, workspace).containers.filter((c) => c.state !== "hibernated").length, 0) : t.containers;
  };
  const amount = (cents) => cents == null ? "Unavailable" : ui.money(cents);
  const margin = (m) => !m ? "Unavailable" : `<span class="${m.revenue < m.cost ? "tone-fail" : ""}">${ui.money(m.revenue - m.cost)}</span>`;
  /* Open read-only is the support view: it changes nothing and adds one Staff entry to that organization's Activity. */
  const open = (t) => ui.btn("Open read-only", "admin-open", { kind: "ghost", size: "sm", label: `Open ${t.name} read-only`, data: { slug: t.slug } });
  const activityFor = (s, t) => workspaceFor(s, t)?.audit ?? (t.audit ??= []);
  const staffNote = (s, t, what, by = "Slop staff") => activityFor(s, t).unshift({ icon: "eye", what, by, channel: "staff", ...VC.activityStamp() });
  const status = (t) => t.suspended === undefined ? "Status unavailable" : t.suspended ? "Suspended" : "Not suspended";
  const action = (t) => t.suspended === undefined ? "" : ui.btn("Manage access", "manage-access", { size: "sm", label: `Manage access for ${t.name}`, data: { slug: t.slug } });

  const manage = ({ manageAccess: target, accessName }) => {
    const title = target.suspended ? "Reinstate organization" : "Suspend organization";
    return `<section class="card stack loose" style="max-width:32rem">
      <h2>${title}</h2>
      <p>${target.suspended ? "Members can start work again. Stopped builds stay stopped." : "Running work stops and new builds are blocked. Members can still read and pay. Production stays live."}</p>
      <label class="field"><span>Type <strong><bdi>${esc(target.name)}</bdi></strong> to confirm</span>
        <input class="input" id="access-name" autocomplete="off" data-model="ui.accessName" data-model-live value="${esc(accessName)}">
      </label>
      <div class="row wrap">${ui.btn(title, "change-access", { kind: target.suspended ? "primary" : "destructive", disabled: accessName !== target.name || !accessName.trim() })}${ui.btn("Cancel", "cancel-access", { kind: "ghost" })}</div>
    </section>`;
  };

  const preview = (label, content) => ui.disclosure(`staff-${label}`, `Preview planned ${label}`, `<div class="stack loose">
      <p class="well small">Design preview · These actions change sample data only. They’re unavailable in the live staff console.</p>
      ${content}
    </div>`, { cls: "card" });

  const organizations = (s) => {
    if (s.ui.manageAccess) return manage(s.ui);
    const find = (s.ui.adminFind || "").trim().toLowerCase();
    const rows = s.tenants.filter((t) => !find || [t.name, t.slug, t.id].some((value) => value?.toLowerCase().includes(find)))
      .map((t) => organization(s, t))
      .sort((a, b) => a.bill && b.bill ? (a.bill.revenue - a.bill.cost) - (b.bill.revenue - b.bill.cost) : Number(!!b.bill) - Number(!!a.bill));
    const none = find && !rows.length ? `<div class="row wrap"><p class="quiet grow">No matching organizations</p></div>` : "";
    const identity = (t) => `<div class="stack tight"><strong>${esc(t.name)}</strong><span class="small quiet">${esc(t.slug)} · ${esc(t.id)} · ${status(t)}</span></div>`;
    return `<div class="admin-head">
        <label class="grow" style="max-width:20rem"><span class="sr">Find an organization</span><input class="input" type="search" id="admin-find" data-model="ui.adminFind" data-model-live value="${esc(s.ui.adminFind || "")}" placeholder="Name, slug or organization ID" maxlength="200" autocomplete="off"></label>
        ${s.ui.adminFind ? ui.btn("Clear search", "admin-find-clear", { kind: "ghost", size: "sm" }) : ""}
        <span class="small quiet">This month · Lowest known margin first</span>
      </div>
      ${none || `<section class="card flush" aria-label="Organizations">
        <div class="scroll-x"><table class="table admin-table cards">
          <thead><tr><th>Organization</th><th class="r">Builders</th><th class="r">Revenue</th><th class="r">Provider cost</th><th class="r">Margin</th><th class="r">Support</th></tr></thead>
          <tbody>${rows.map(({ t, builders, bill }) => `<tr><td>${identity(t)}</td>
            <td class="r num">${builders}</td><td class="r">${amount(bill?.revenue)}</td><td class="r">${amount(bill?.cost)}</td><td class="r">${margin(bill)}</td><td class="r">${open(t)}${action(t)}</td></tr>`).join("")}</tbody>
        </table></div>
        <div class="admin-cards">${rows.map(({ t, builders, bill }) => `<div>${identity(t)}<span class="big nowrap"><small class="small quiet">Margin</small> ${margin(bill)}</span>
          <span class="small quiet admin-full">Revenue ${amount(bill?.revenue)} · Provider cost ${amount(bill?.cost)}</span><span class="small quiet">Builders ${builders}</span><span class="admin-full row wrap">${open(t)}${action(t)}</span></div>`).join("")}</div>
      </section>`}`;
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

  const scope = (x) => JSON.stringify([x.provider, x.org, x.project, x.id]);
  const stopped = (s) => {
    const inventory = s.platform.inventory;
    if (inventory?.complete !== true || !Array.isArray(inventory.orphans) || new Set(inventory.orphans.map((x) => x?.id)).size !== inventory.orphans.length) return null;
    return inventory.orphans.every((x) => x?.provider === "boat" && x.kind === "sandbox" && [x.id, x.org, x.project].every((v) => typeof v === "string" && v.trim()) &&
      x.owned === false && x.running === false && x.listed === true && Number.isInteger(x.hours) && x.hours >= 24 &&
      Number.isInteger(x.costCents) && x.costCents >= 0) ? inventory.orphans : null;
  };
  const cleanup = (s) => {
    const rows = stopped(s);
    if (!rows) return `<section class="card stack"><h2>Could not verify provider inventory</h2>${ui.btn("Refresh", "review-stale")}</section>`;
    return `<section class="stack" data-story='spec/containers/index.md, "Story: Clean up after me"' data-quint="sweepProvider">
      <div class="row"><h2 class="grow">Stopped sandboxes</h2>${ui.btn("Refresh", "review-stale", { size: "sm" })}</div>
      <p class="small quiet">Unowned for at least 24 hours.</p>
      ${rows.length ? `<div class="card flush list">${rows.map((x) => `<div class="admin-stale">
        <div class="stack tight grow"><strong class="clip">${esc(x.provider)} · ${esc(x.id)}</strong><span class="quiet small clip">${esc(x.org)} / ${esc(x.project)}</span></div>
        <span class="small quiet num">Unowned for ${x.hours} hours · ${usd(x.costCents)} spent</span>
        ${s.ui.orphanScope === scope(x)
          ? `<div class="stack tight"><span class="small">This permanently deletes the sandbox and its files.</span><div class="row wrap">${ui.btn("Cancel", "review-stale", { kind: "ghost", size: "sm" })}${ui.btn("Delete at provider", "delete-stale", { kind: "destructive", size: "sm", data: { scope: scope(x), story: 'spec/containers/index.md, "Story: Clean up after me"', quint: "sweepProvider" } })}</div></div>`
          : ui.btn("Delete…", "review-stale", { kind: "ghost danger", size: "sm", data: { scope: scope(x) } })}</div>`).join("")}</div>` : '<p class="quiet">No sandboxes to clean up</p>'}
    </section>`;
  };

  const planOf = (workspace, t) => {
    if (!workspace) return t.plan;
    const { term, trial, planDeclined } = workspace.billing;
    if (planDeclined) return "No plan";
    if (workspace.billing.workspace) return workspace.billing.workspace.active ? workspace.billing.workspace.offer.plan : "No plan";
    if (term) return term.receipts.length ? "Builder" : "No plan";
    return trial?.daysLeft > 0 && VC.wallet(workspace).trialLeft > 0 ? "Trial" : "No plan";
  };
  const supportEntry = (t, entry) => {
    const staffEvents = ["Slop staff suspended the organization", "Slop staff reinstated the organization", `Slop support opened ${t.name} read-only`];
    const what = entry.channel === "staff" && staffEvents.includes(entry.what) ? entry.what : "Organization activity";
    return { what, minutesAgo: entry.minutesAgo };
  };
  const projectUsage = (workspace, p) => {
    const { lines, readings, liveSecs } = workspace.billing;
    const prompts = Object.values(VC.records(p.id, workspace).messages).flat().filter((message) => message.from === "me").length;
    const seconds = lines.reduce((total, line) => {
      const unit = VC_UNIT_SECS[line.unit];
      if (!unit || line.cat === "Devices") return total;
      const recorded = readings.filter((r) => r.line === line.cat && r.project === p.id).reduce((n, r) => n + r.qty * unit, 0);
      return total + recorded + (liveSecs?.[line.cat]?.[p.id] || 0);
    }, p.freeBuildSeconds || 0);
    return `<div class="row wrap"><span class="grow">${esc(p.name)}</span><span class="small quiet">${ui.plural(prompts, "prompt")} · ${ui.dur(Math.round(seconds))} compute · ${ui.credits(p.spentCents)}</span></div>`;
  };
  const readOnlyProject = (p) => {
    const [tone, label] = p.waiting ? ["wait", `${p.waiting} waiting on you`] : p.running ? ["run", `${p.running} running`] : ["ok", "Ready"];
    return `<article class="card projects-card"><strong class="name clip">${esc(p.name)}</strong>
      <span class="row small">${ui.dot(tone, label)}${label}</span></article>`;
  };
  const support = (s) => {
    const t = s.tenants.find((x) => x.slug === s.ui.adminOrg);
    if (!t) return `<p class="quiet">Organization not found</p>`;
    const { workspace, builders, bill } = organization(s, t);
    const projects = workspace?.projects;
    const facts = [["Workspace plan", esc(planOf(workspace, t))], ["Builders", builders],
      ["Plan charges", amount(bill?.plan)], ["Usage paid from wallet", amount(bill?.plan == null ? undefined : bill.revenue - bill.plan)], ["Paid this month", amount(bill?.revenue)]];
    const activity = s.ui.supportActivity ?? [];
    const shown = s.ui.supportCount || 5;
    const header = `<div class="well row wrap">${ui.icon("eye", 14)}<span class="grow">Support view · read-only for ${esc(t.name)}</span>
        ${ui.btn(s.ui.customerView ? "Back to usage" : "View as customer", "support-customer", { size: "sm" })}
        <a href="#admin/organizations" data-go="admin/organizations">Close support view</a></div>
      <p class="small quiet">This visit is recorded in the organization’s Activity.</p>
      <h2>${esc(t.name)} · ${status(t)}</h2>`;
    const limit = projects?.length > 200 ? '<p class="small quiet">Showing the 200 most recently updated projects.</p>' : "";
    const empty = !projects ? '<span class="small quiet">Unavailable</span>' : !projects.length ? '<span class="small quiet">No projects</span>' : "";
    if (s.ui.customerView) return `${header}<section class="stack tight" aria-label="Customer workspace"><h2>Projects</h2>${limit}
      ${empty || `<div class="grid">${projects.slice(0, 200).map(readOnlyProject).join("")}</div>`}</section>`;
    return `${header}<div class="card flush list">${facts.map(([k, v]) => `<div><span class="grow quiet">${k}</span>${v}</div>`).join("")}</div>
      <section class="stack tight" aria-label="Projects"><strong class="small">Projects</strong>
        ${limit}${empty || `<div class="card flush list">${projects.slice(0, 200).map((p) => projectUsage(workspace, p)).join("")}</div>`}
      </section>
      <section class="stack tight" aria-label="Recent activity"><strong class="small">Recent activity</strong><div class="card flush list">${activity.slice(0, shown).map((r) => `<div><span class="grow clip small">${esc(r.what)}</span><span class="small quiet nowrap">${ui.ago(r.minutesAgo)}</span></div>`).join("") || '<div class="small quiet">No recent activity</div>'}</div>
        ${activity.length > shown ? ui.btn("Older activity", "support-older", { kind: "ghost" }) : ""}</section>`;
  };

  const logLabel = (event) => {
    if (event.eventKind === "discount_issue") return ["discount", "Issued a discount code"];
    if (event.eventKind === "discount_revoke") return ["discount", "Revoked a discount code"];
    if (event.eventKind === "build_failed") return ["build", "Build failed"];
    if (event.eventKind === "build_previewing") return ["build", "Checks passed"];
    if (event.eventKind === "projects_create") return ["project", "Created a project"];
    if (event.eventKind === "chat_startThread") return ["chat", "Started a thread"];
    if (event.channel === "staff") {
      if (event.what === "Slop staff suspended the organization") return ["access", "Slop staff suspended the organization"];
      if (event.what === "Slop staff reinstated the organization") return ["access", "Slop staff reinstated the organization"];
      return ["support", "Opened a read-only support view"];
    }
    if (event.icon === "shield") return ["approval", "Answered a request"];
    if (event.icon === "ship" || event.icon === "undo") return ["publish", "Updated a release"];
    return ["other", "Organization activity"];
  };
  const logRows = (s) => {
    const now = Date.now();
    const sources = [s, ...s.orgs, ...s.tenants.filter((t) => !workspaceFor(s, t)), { audit: s.discountEvents }];
    return sources.flatMap((source) => VC.record(source, now, Infinity).map((event) => {
      const [category, summary] = logLabel(event);
      const project = source.projects?.find((p) => p.id === event.project && !p.nameFromPrompt);
      return { id: event.eventId, at: event.occurredAt, category, summary, org: source.org ?? (source.slug && source), project };
    })).sort((a, b) => b.at - a.at);
  };
  const clearLogs = () => Object.assign(VC.state.ui, { logFilter: { category: "all", from: "", through: "" }, logPage: null });
  const categories = ["support", "access", "discount", "project", "chat", "approval", "build", "publish", "other"];
  const logs = (s) => {
    const { logFilter: f, logPage } = s.ui;
    const events = logRows(s).filter((e) => {
      const day = new Date(e.at).toISOString().slice(0, 10);
      return (!f.from || day >= f.from) && (!f.through || day <= f.through) && (f.category === "all" || e.category === f.category) &&
        (!f.org || e.org?.slug === f.org) && (!f.project || e.project?.id === f.project);
    });
    const first = logPage?.filter === JSON.stringify(f) ? events.findIndex((e) => e.id === logPage.before) + 1 : 0;
    const page = events.slice(first, first + 50);
    const scope = (org, project) => ui.btn(project?.name || org.name, "log-filter", { size: "sm", kind: "ghost", data: { org: org.slug, project: project?.id || "", label: project?.name || org.name } });
    return `<section aria-label="Logs" class="stack">
      <div class="row wrap small">
        <label class="field">Category<select class="select" id="log-category" data-model="ui.logFilter.category" data-model-live>
          <option value="all">All events</option>${categories.map((c) => `<option value="${c}"${c === f.category ? " selected" : ""}>${c[0].toUpperCase() + c.slice(1)}</option>`).join("")}
        </select></label>
        <label class="field">From (UTC)<input type="date" class="input" id="log-from" data-model="ui.logFilter.from" data-model-live min="1970-01-01" max="${esc(f.through || "9999-12-31")}" value="${esc(f.from)}"></label>
        <label class="field">Through (UTC)<input type="date" class="input" id="log-through" data-model="ui.logFilter.through" data-model-live min="${esc(f.from || "1970-01-01")}" max="9999-12-31" value="${esc(f.through)}"></label>
        ${ui.btn("Reset", "log-reset", { kind: "ghost" })}
      </div>
      ${f.org ? `<div>${ui.btn(f.label + " ×", "log-filter", { size: "sm" })}</div>` : ""}
      ${page.length ? `<div class="card flush list small">${page.map((e) => `<div class="row wrap">
        <time class="quiet" datetime="${new Date(e.at).toISOString()}">${new Date(e.at).toUTCString()}</time>
        <span class="quiet">${e.category}</span><span class="grow">${e.summary}</span>
        ${e.org ? scope(e.org) : ""}${e.project ? scope(e.org, e.project) : ""}
      </div>`).join("")}</div>` : '<p class="quiet">No matching events</p>'}
      <div class="row wrap">${first ? ui.btn("Newest events", "log-page") : ""}
        ${events.length > first + 50 ? ui.btn("Older events", "log-page", { data: { before: page.at(-1).id } }) : ""}</div>
    </section>`;
  };
  const BODY = {
    organizations,
    logs,
    keys: (s) => `<section class="card stack"><h2>Workspace discounts</h2>
      <p class="small">Apply a code to a first subscription. Leave Months blank for monthly or annual plans with no time limit. A fixed duration applies to monthly plans only. Buyers receive every point in their plan. Top-ups stay at full price.</p>
      <form class="row wrap" data-submit="issue-builder-code">
        <label class="field grow">Invite code<input class="input" id="invite-code" required pattern="[A-Za-z0-9]{3,32}" data-model="ui.inviteCode" value="${esc(s.ui.inviteCode || "")}"></label>
        <label class="field">Percent off<input class="input" type="number" min="1" max="100" required id="invite-percent" data-model="ui.invitePercent" value="${esc(s.ui.invitePercent || "")}"></label>
        <label class="field">Months<input class="input" type="number" min="1" placeholder="Unlimited" id="invite-months" data-model="ui.inviteMonths" value="${esc(s.ui.inviteMonths || "")}"></label>
        <button class="btn primary" type="submit">Create code</button>
      </form>
      ${(s.builderCodes || []).map(({ code, percent, months, redeemed }) => `<div class="row wrap">
        <strong class="grow">${esc(code)}</strong><span>${percent}% off · ${months ? ui.plural(months, "month") : "Unlimited"}</span>
        <span class="small quiet">${redeemed} redeemed</span>
        ${s.ui.revoking === code ? ui.btn("Cancel", "keep-builder-code", { kind: "ghost" }) + ui.btn("Stop new redemptions", "revoke-builder-code", { kind: "destructive", data: { code } }) : ui.btn("Revoke", "revoke-builder-code", { kind: "ghost", data: { code } })}
      </div>`).join("") || '<p class="quiet">No active codes</p>'}
    </section>${preview("key management", keys(s))}`,
    cleanup,
    org: support,
  };
  VC.screen("admin", {
    shell: "app", title: "Staff console",
    enter: (s, r) => {
      Object.assign(s.ui, { manageAccess: null, accessName: "", revoking: null, customerView: false, orphanScope: null });
      s.ui.adminTab = BODY[r.seg] ? r.seg : "organizations";
      if (s.ui.adminTab === "logs") clearLogs();
      const slug = r.seg === "org" ? decodeURIComponent(r.segs[1] || "") : null;
      const t = slug && slug !== s.ui.adminOrg && s.tenants.find((x) => x.slug === slug);
      if (t) {
        s.ui.supportCount = 5;
        s.ui.supportActivity = VC.record(workspaceFor(s, t) ?? t).map((entry) => supportEntry(t, entry));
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
  onStaff("log-reset", clearLogs);
  onStaff("log-filter", ({ dataset: { org, project, label } }) => {
    Object.assign(VC.state.ui.logFilter, { org, project, label });
    VC.state.ui.logPage = null;
  });
  onStaff("log-page", ({ dataset: { before } }) => {
    VC.state.ui.logPage = before ? { filter: JSON.stringify(VC.state.ui.logFilter), before } : null;
  });
  onStaff("support-customer", () => { VC.state.ui.customerView = !VC.state.ui.customerView; });
  onStaff("support-older", () => {
    const s = VC.state;
    const t = s.tenants.find((row) => row.slug === s.ui.adminOrg);
    if (!t || s.ui.supportCount >= s.ui.supportActivity.length) return;
    s.ui.supportCount += 25;
    staffNote(s, t, `Slop support opened ${t.name} read-only`, "Slop support");
  });
  onStaff("issue-builder-code", () => {
    const s = VC.state;
    const code = (s.ui.inviteCode || "").trim().toUpperCase();
    const percent = Number(s.ui.invitePercent);
    const months = Number(s.ui.inviteMonths || 0);
    const codes = s.builderCodes ??= [];
    if (!/^[A-Z0-9]{3,32}$/.test(code) || codes.some((item) => item.code === code) ||
        !Number.isSafeInteger(percent) || percent < 1 || percent > 100 || !Number.isSafeInteger(months) || months < 0) return VC.toast("Check the code and discount.");
    codes.unshift({ code, percent, months, promotion: crypto.randomUUID(), redeemed: 0 });
    (s.discountEvents ??= []).unshift({ eventKind: "discount_issue", ...VC.activityStamp() });
    s.ui.inviteCode = s.ui.invitePercent = s.ui.inviteMonths = "";
  });
  onStaff("keep-builder-code", () => { VC.state.ui.revoking = null; });
  onStaff("revoke-builder-code", (el) => {
    const s = VC.state;
    const code = el.dataset.code;
    if (s.ui.revoking === code) {
      s.builderCodes = s.builderCodes.filter((item) => item.code !== code);
      (s.discountEvents ??= []).unshift({ eventKind: "discount_revoke", ...VC.activityStamp() });
      s.ui.revoking = null;
    } else s.ui.revoking = code;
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
    const label = k.label.trim() || (k.kind === "unlimited" ? `${ui.dollars(k.capCents)} free usage` : `${k.percent}% off`);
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

  onStaff("manage-access", (el) => {
    const s = VC.state;
    const t = s.tenants.find((row) => row.slug === el.dataset.slug);
    if (t?.suspended === undefined || s.ui.adminTab !== "organizations") return;
    s.ui.manageAccess = { slug: t.slug, name: t.name, suspended: t.suspended };
    s.ui.accessName = "";
  });
  const cancelAccess = () => Object.assign(VC.state.ui, { manageAccess: null, accessName: "" });
  onStaff("cancel-access", cancelAccess);
  onStaff("change-access", () => {
    const s = VC.state;
    const action = s.ui.manageAccess;
    if (s.ui.adminTab !== "organizations" || !action || !s.ui.accessName.trim() || s.ui.accessName !== action.name) return;
    cancelAccess();
    const t = s.tenants.find((row) => row.slug === action.slug);
    if (!t || t.name !== action.name || t.suspended !== action.suspended) return VC.toast("Organization details changed. Review the current status.");
    if (!t.suspended) {
      s.platform.activeContainers -= awake(s, t) || 0;
      t.containers = 0;
    }
    t.suspended = !t.suspended;
    const workspace = workspaceFor(s, t);
    if (workspace) {
      workspace.org.suspended = t.suspended;
      if (t.suspended) {
        const home = s.org.name;
        if (workspace !== s) VC.switchOrg(t.name);
        VC.halt(s);
        if (workspace !== s) VC.switchOrg(home);
      }
    }
    staffNote(s, t, t.suspended ? "Slop staff suspended the organization" : "Slop staff reinstated the organization");
    VC.toast(`${t.suspended ? "Suspended" : "Reinstated"} ${t.name}`);
  });

  onStaff("admin-find-clear", () => { VC.state.ui.adminFind = ""; VC.state.ui.focus = "admin-find"; });
  onStaff("admin-open", (el) => {
    const s = VC.state;
    const t = s.tenants.find((x) => x.slug === el.dataset.slug);
    VC.go(`admin/org/${encodeURIComponent(t.slug)}`);
    VC.toast(`Opened ${t.name} read-only · its Owners and Admins see the visit in Activity`);
  });

  onStaff("review-stale", (el) => { VC.state.ui.orphanScope = el.dataset.scope || null; });
  onStaff("delete-stale", (el) => {
    const s = VC.state;
    if (!s.ui.orphanScope || s.ui.orphanScope !== el.dataset.scope) return;
    s.ui.orphanScope = null;
    const rows = stopped(s);
    const x = rows?.find((y) => scope(y) === el.dataset.scope);
    if (!x) return VC.toast("Inventory changed. Review the list again.");
    s.platform.inventory.orphans = rows.filter((y) => y !== x);
    VC.toast(`Deleted ${x.id} at ${x.provider}`);
  });
})();
