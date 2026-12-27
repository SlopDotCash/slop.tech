/*
  The staff console: for staff only, outside the customer product; no customer menu leads here. PRD: Staff.
    #staff                    find a person, a project or a record by its trace id
    #staff/person?id=<id>     plan, calls used, cost against revenue, projects, records; suspend and reinstate
    #staff/project?id=<id>    whose it is, what is shared and published, builds and their outcome, records
    #staff/record?id=<trace>  the record and log of one send or one build; it opens only with a reason, and each opening is written to Activity
    #staff/cost               revenue against model and hosting cost, per plan and per person, lowest margin first
    #staff/builds             every build that ended in "Something went wrong", with its trace
    #staff/reports            what was reported: take down (the owner is told why), put back, or close
    #staff/names              the reserved app names
    #staff/log                what staff did: who, when, why
  Its own state is state.ui.staff (made on first use): the staff member, failed builds and the activity log. Suspensions, takedowns, reports and
  reserved names are the model's (VC.model.suspend, takeDown, state.reports, state.reserved), so the customer product obeys them.
  Records are read from what the model keeps: a send is a revision that used calls, a build is project.build and project.app.
  VC.parts.staffReads(state) draws, for Settings, who on staff opened the signed-in person's records, when and why.
  Staff never send a message, publish or spend calls as a customer, so nothing here does.
*/
(() => {
  const { ui, esc } = VC;
  const m = VC.model;

  const HOSTING = { published: 60, preview: 15 };
  const WHY = ["Help this person", "Check a failure", "Investigate abuse"];
  const RULES = [["pretend", "pretends to be another person or business"], ["trick", "tricks people into giving passwords or card details"], ["harm", "has harmful or illegal content"], ["spam", "is spam or a scam"]];
  const WHAT = { design: "Shared design", preview: "App preview", app: "Published app" };
  const BUILD = { create: "Create app", update: "Update app" };
  const STATE = { ok: ["ok", "Done"], running: ["run", "Building"], failed: ["fail", "Something went wrong"], stopped: ["off", "Stopped"] };
  const TABS = [["", "Find"], ["cost", "Cost"], ["builds", "Failed builds"], ["reports", "Reports"], ["names", "Reserved names"], ["log", "Activity"]];
  const DETAIL = ["person", "project", "record"];

  const { cap, first } = ui;
  const num = (n) => Number(n.toFixed(n % 1 ? 2 : 0)).toLocaleString("en-US");
  const money = (cents) => `${cents < -0.5 ? "−" : ""}${ui.usd(Math.abs(Math.round(cents)))}`;
  const small = (cents) => (cents > 0 && cents < 100 ? `${num(Number(cents.toFixed(1)))}¢` : money(cents));
  const tid = (p, tail) => `tr_${m.slug(p.id)}_${tail}`;
  const sizeOf = (id) => m.SIZES.find((size) => size.id === id) || m.SIZES[0];
  const people = () => VC.state.people;
  const projects = () => VC.state.projects;

  const planned = (p) => [
    [0, "Reading the stories"], ...p.doc.stories.map((x) => [0, `Writing the rules for '${x.title}'`]),
    ...p.doc.screens.map((sc) => [1, `Building the ${sc.name.toLowerCase()} screen`]),
    ...p.doc.stories.map((x) => [2, `Checking that every step of '${x.title}' works`]),
  ].map(([stage, text], i) => ({ id: `b${i}`, stage, text, state: "done" }));
  const stopped = (p) => planned(p).map((x) => (x.stage === 2 ? { ...x, state: "waiting" } : x));

  const fresh = () => {
    const at = (id) => projects().find((p) => p.id === id);
    const failed = [
      at("pr-linden") && { id: "tr_pr-linden_b0", project: "pr-linden", by: "u-mara", build: "create", minutesAgo: 260, secs: 1130, helpers: 4, steps: stopped(at("pr-linden")), why: "The check 'A booking cannot overlap another' still failed after 3 repairs: two clients could take the same stylist at the same time." },
      at("pr-trail") && { id: "tr_pr-trail_b1", project: "pr-trail", by: "u-jonas", build: "create", minutesAgo: 2890, secs: 1240, helpers: 4, steps: stopped(at("pr-trail")), why: "The check 'A booking cannot overlap another' still failed after 3 repairs: two people could book the last place in one class." },
    ].filter(Boolean);
    return {
      me: { name: "Ines Okoro", email: "ines@slop.tech" },
      q: "", open: null, why: { note: "" }, down: { rule: "pretend" }, pause: { note: "", bad: false }, name: "", nameError: "",
      failed,
      log: [
        { kind: "read", by: "Ines Okoro", staff: "ines@slop.tech", person: "u-mara", trace: "tr_pr-harbour_r3", minutesAgo: 2700, text: "Opened the record tr_pr-harbour_r3 of Mara Lind", why: "To help this person: she asked why the menu page changed", go: "staff/record?id=tr_pr-harbour_r3" },
        { kind: "read", by: "Dev Anand", person: "u-jonas", trace: "tr_pr-trail_b1", minutesAgo: 2880, text: "Opened the record tr_pr-trail_b1 of Jonas Weber", why: "To look into a failure", go: "staff/record?id=tr_pr-trail_b1" },
        { kind: "name", by: "Dev Anand", minutesAgo: 20160, text: "Reserved the name paypal", why: "" },
      ],
    };
  };
  const st = () => { const u = VC.state.ui; if (!u.staff) u.staff = fresh(); return u.staff; };
  const log = (o) => { const x = st(); x.log.unshift({ by: x.me.name, staff: x.me.email, at: Date.now(), minutesAgo: 0, why: "", ...o }); };
  const capture = () => {
    const x = st();
    projects().forEach((p) => {
      const b = p.build;
      if (!b || b.state !== "failed" || x.failed.some((f) => f.id === b.trace)) return;
      const stuck = b.steps.find((step) => step.state !== "done");
      x.failed.unshift({ id: b.trace, project: p.id, by: b.by, build: b.kind, minutesAgo: 0, secs: b.secs, helpers: 4, steps: structuredClone(b.steps), units: b.chargedUnits, buyerCostMicro: b.buyerCostMicro, computeCostMicro: b.computeCostMicro, why: b.why || `'${stuck ? stuck.text : "The last check"}' still failed after 3 repairs.` });
    });
  };
  VC.afterRender(capture);

  /* Records: one per send that landed and one per build, each under its trace id. */
  const sends = (p) => [...p.revisions.filter((r) => (r.kind === "send" || r.kind === "story") && r.units).map((r) => {
    const reply = p.messages.find((x) => x.rev === r.id) || null;
    const before = reply ? p.messages[p.messages.indexOf(reply) - 1] : null;
    return { id: tid(p, r.id), kind: "send", state: "ok", project: p.id, by: r.by, minutesAgo: r.minutesAgo, units: r.units, title: r.text, rev: r, reply, ask: before && before.by !== "slop" ? before : null };
  }), ...p.messages.filter((message) => message.by === "slop" && message.units && !message.rev).map((message) => ({
    id: tid(p, message.id), kind: "send", state: message.state === "failed" ? "failed" : "ok", project: p.id, by: message.billedTo || p.owner, minutesAgo: message.minutesAgo, units: message.units, title: message.text, rev: m.rev(p), reply: message, ask: null,
  }))];
  const builds = (p) => {
    const live = p.build;
    const out = (p.buildHistory || []).filter((build) => build.state === "stopped").map((build) => ({ ...build, id: build.trace, kind: "build", build: build.kind, project: p.id, minutesAgo: 0, units: build.chargedUnits }));
    if (live && live.state === "running") out.push({ id: live.trace, kind: "build", state: "running", project: p.id, by: live.by, minutesAgo: 0, units: live.chargedUnits, reservedUnits: live.units - live.chargedUnits, buyerCostMicro: live.buyerCostMicro, computeCostMicro: live.computeCostMicro, build: live.kind, steps: live.steps, secs: live.secs, helpers: live.helpers });
    for (let n = p.app ? p.app.n : 0; n >= 1; n -= 1) {
      const last = n === p.app.n;
      const mine = last && live && live.state === "done" ? live : (p.buildHistory || []).find((build) => build.state === "done" && build.version === n);
      const kind = n === 1 ? "create" : "update";
      const steps = mine ? mine.steps : planned(p);
      out.push({ id: mine ? mine.trace : tid(p, `b${n}`), kind: "build", state: "ok", project: p.id, by: mine ? mine.by : p.owner, minutesAgo: p.app.preview.minutesAgo + (p.app.n - n) * 4320, units: mine ? mine.chargedUnits : m.generationUnits(steps.length * 40000) + m.computeUnits(steps.length * 950), buyerCostMicro: mine ? mine.buyerCostMicro : steps.length * 40000, computeCostMicro: mine ? mine.computeCostMicro : steps.length * 950, build: kind, steps, secs: mine ? mine.secs : steps.length * 95, helpers: 4 });
    }
    return out;
  };
  const traces = () => {
    capture();
    return [...projects().flatMap((p) => [...sends(p), ...builds(p)]), ...st().failed.map((f) => ({ ...f, kind: "build", state: "failed", units: f.units ?? m.generationUnits(f.steps.filter((step) => step.state === "done").length * 40000) + m.computeUnits(f.secs * 10) }))].sort((a, b) => a.minutesAgo - b.minutesAgo);
  };
  const titleOf = (t) => t.title || BUILD[t.build];
  const stateOf = (t) => (t.kind === "build" && t.state === "ok" ? ["ok", "Preview ready"] : STATE[t.state]);
  const costOf = (t) => t.kind === "send" ? t.units / 50000 : ((t.buyerCostMicro ?? t.steps.filter((step) => step.state === "done").length * 40000) + (t.computeCostMicro ?? t.secs * 10)) / 10000;

  /* Money: what a person paid this month against what their calls and their apps cost. */
  const used = (who) => (who.plan.spentUnits || 0) / m.POINT_UNITS;
  const renews = (who) => { const now = new Date(); return new Date(now.getFullYear(), now.getMonth() + (now.getDate() >= who.plan.day ? 1 : 0), who.plan.day).toLocaleDateString("en-GB", { day: "numeric", month: "long" }); };
  const owned = (who) => projects().filter((p) => p.owner === who.id && p.deletedDays == null);
  const books = (who) => {
    const revenue = who.plan.receipts.filter((receipt) => ["Monthly plan", "Plan upgrade proration", "Credit top-up", "Monthly workspace plan", "Annual workspace plan", "Workspace plan renewal", "50-point top-up"].includes(receipt.what)).reduce((total, receipt) => total + receipt.cents, 0);
    const model = traces().filter((trace) => trace.by === who.id).reduce((total, trace) => total + costOf(trace), 0);
    const hosting = owned(who).reduce((n, p) => n + (p.app ? HOSTING.preview : 0) + (p.app && p.app.published ? HOSTING.published : 0), 0);
    return { revenue, model, hosting, margin: revenue - model - hosting };
  };
  const sum = (list) => list.reduce((a, b) => ({ revenue: a.revenue + b.revenue, model: a.model + b.model, hosting: a.hosting + b.hosting, margin: a.margin + b.margin }), { revenue: 0, model: 0, hosting: 0, margin: 0 });
  const against = (b) => {
    const cost = b.model + b.hosting;
    return ui.meter(cost, Math.max(b.revenue, cost) || 1, cost > b.revenue ? "fail" : cost > b.revenue * 0.6 ? "warn" : "", "Cost against revenue", `${money(cost)} of ${money(b.revenue)}`);
  };

  /* Reports: the address a report is about, and whether it is still up. */
  const subject = (rp) => {
    const p = m.project(rp.project);
    const a = m.addresses(p);
    const address = rp.what === "design" ? m.shareLink(p, "design").replace("https://", "") : rp.what === "preview" ? a.preview : a.live;
    const up = !p.down[rp.what] && (rp.what === "design" ? p.share.design.on : rp.what === "preview" ? !!p.app && p.share.app.on : !!p.app && !!p.app.published);
    return { p, owner: m.person(p.owner), address, up };
  };
  const openReports = () => VC.state.reports.filter((rp) => rp.state === "open");

  /* Pieces. */
  const link = (go, text) => `<a href="#${go}" data-go="${go}">${esc(text)}</a>`;
  const personLink = (id) => link(`staff/person?id=${id}`, m.person(id).name);
  const projectLink = (id) => link(`staff/project?id=${id}`, m.project(id).name);
  const label = (text) => `<h2 class="staff-label">${esc(text)}</h2>`;
  const none = (text) => `<p class="staff-none quiet">${esc(text)}</p>`;
  const rows = (list, empty) => (list.length ? `<div class="card flush list">${list.join("")}</div>` : none(empty));
  const tile = (name, value, sub = "") => `<div class="card stack tight"><span class="small quiet">${esc(name)}</span><span class="big">${value}</span>${sub ? `<span class="small quiet">${sub}</span>` : ""}</div>`;
  const callsOf = (who) => {
    const total = (m.planOf(who).credits / 0.3);
    return `<span class="staff-calls">${ui.meter(used(who), total, "", "Points used", `${num(used(who))} of ${num(total)}`)}<span class="small num nowrap">${num(used(who))} <span class="quiet">of ${num(total)}</span></span></span>`;
  };
  const personRow = (who) => `<a class="staff-row is-person" href="#staff/person?id=${who.id}" data-go="staff/person?id=${who.id}">${ui.avatar(who.name)}
      <span class="stack tight"><span class="clip">${esc(who.name)}</span><span class="tiny quiet clip">${esc(who.email)}</span></span>
      <span class="row tight small nowrap">${who.suspended ? `${ui.dot("wait", "Suspended")}<span>Suspended</span>` : `<span class="quiet">${esc(m.planOf(who).name)}</span>`}</span>${callsOf(who)}</a>`;
  const appWords = (p) => {
    if (p.deletedDays != null) return `<span class="quiet">Deleted ${ui.ago(p.deletedDays * 1440)}</span>`;
    const failedLast = st().failed.find((f) => f.project === p.id);
    if (p.build && p.build.state === "running") return `${ui.dot("run", "Building")}<span>Building</span>`;
    if (!p.app) return failedLast ? `${ui.dot("fail", "The last build failed")}<span>Build failed</span>` : '<span class="quiet">No app yet</span>';
    return p.app.published ? `${ui.dot("ok", "Published")}<span class="clip">${esc(m.addresses(p).live)}</span>` : `${ui.dot("off", "Preview only")}<span>Preview only</span>`;
  };
  const projectRow = (p, theirs = false) => `<a class="staff-row is-project" href="#staff/project?id=${p.id}" data-go="staff/project?id=${p.id}">
      <span class="stack tight"><span class="clip">${esc(p.name)}</span><span class="tiny quiet clip">${theirs ? `Changed ${ui.ago(p.changedMin)}` : esc(m.person(p.owner).name)}</span></span>
      <span class="row tight small staff-app">${appWords(p)}</span></a>`;
  const traceRow = (t, show = "project") => {
    const [tone, words] = stateOf(t);
    const project = m.project(t.project);
    const side = show === "project" ? project.name : show === "outcome" ? words : m.person(t.by).name;
    const usage = show === "person" ? t.by === project.owner ? m.creditWords(t.units) : "See record" : "";
    return `<a class="staff-row is-trace" href="#staff/record?id=${t.id}" data-go="staff/record?id=${t.id}">${ui.dot(tone, words)}
      <span class="stack tight"><span class="clip">${esc(t.kind === "send" ? "Message" : cap(titleOf(t)))}</span><span class="tiny quiet mono clip">${esc(t.id)}</span>${usage ? `<span class="tiny quiet">${esc(usage)}</span>` : ""}</span>
      <span class="small quiet clip staff-side">${esc(side)}</span><span class="small quiet nowrap">${ui.ago(t.minutesAgo)}</span></a>`;
  };

  /* Find. */
  const findPage = () => {
    const x = st();
    const q = x.q.trim().toLowerCase();
    const has = (...words) => !q || words.some((w) => String(w || "").toLowerCase().includes(q));
    const who = people().filter((p) => has(p.id, p.name, p.email));
    const what = projects().filter((p) => has(p.id, p.name, m.person(p.owner).name, p.app && m.addresses(p).preview, p.app && m.addresses(p).published, p.domain && p.domain.name));
    const records = q.startsWith("tr") ? traces().filter((t) => t.id.toLowerCase().includes(q))
      : /^build-\d+$/.test(q) ? traces().filter((t) => t.kind === "build" && t.id.endsWith(`_b${q.slice(6)}`)) : [];
    const nothing = !who.length && !what.length && !records.length;
    return `<form class="staff-find" data-submit="staff-find" role="search">${ui.input({ id: "staff-q", model: "ui.staff.q", live: true, type: "search", label: "Find a person, a project or a record", placeholder: "A name, an email, an app's address or a trace id" })}</form>
      ${VC.state.ui.offline ? '<p role="alert">Couldn’t load results. Check your connection and try again.</p>' : `
      ${nothing ? none(`Nothing matches "${x.q.trim()}".`) : ""}
      ${records.length ? `<section class="stack">${label("Records")}${rows(records.map((t) => traceRow(t)))}</section>` : ""}
      ${who.length ? `<section class="stack">${label("People")}${rows(who.map(personRow))}</section>` : ""}
      ${what.length ? `<section class="stack">${label("Projects")}${rows(what.map((p) => projectRow(p)))}</section>` : ""}`}`;
  };
  VC.on("staff-find", () => {
    const matches = document.querySelectorAll(".staff-row[data-go]");
    if (st().q.trim() && matches.length === 1) VC.go(matches[0].dataset.go);
  });

  /* A person. */
  const personPage = (s, r) => {
    const who = people().find((p) => p.id === r.params.id);
    if (!who) return ui.empty("No person has this id.", ui.btn("Back to Find", null, { go: "staff" }));
    const off = who.suspended;
    const b = books(who);
    const theirs = projects().filter((p) => p.owner === who.id);
    const records = traces().filter((t) => t.by === who.id);
    return `<header class="row wrap loose staff-head">${ui.avatar(who.name, "lg")}<div class="stack tight grow"><h1>${esc(who.name)}</h1><span class="quiet clip">${esc(who.email)}</span></div>
        ${off ? ui.btn("Reinstate", "staff-reinstate", { data: { id: who.id } }) : ui.btn("Suspend account", "open-dialog", { kind: "danger", data: { name: "staff-suspend", arg: who.id } })}</header>
      ${off ? `<div class="well row top staff-step" role="status">${ui.dot("wait", "Suspended")}<span class="grow">Suspended: ${esc(off.why)}</span></div>` : ""}
      <div class="grid four">
        ${tile("Plan", esc(m.planOf(who).name.replace(" a month", "")), m.planOf(who).price ? `${who.plan.next ? `until ${renews(who)}, then ${esc(m.PLANS.find((p) => p.id === who.plan.next).name)}` : `renews on ${renews(who)}`}` : "")}
        ${tile("Points used", num(used(who)), `of ${num((m.planOf(who).credits / 0.3))} this month`)}
        ${tile("Cost", small(b.model + b.hosting), `${small(b.model)} model, ${small(b.hosting)} hosting`)}
        ${tile("Margin", money(b.margin), `of ${money(b.revenue)} paid`)}
      </div>
      <section class="stack">${label("Projects")}${rows(theirs.map((p) => projectRow(p, true)), "No projects.")}</section>
      <section class="stack">${label("Records")}${rows(records.map((t) => traceRow(t)), "No sends or builds yet.")}</section>`;
  };
  VC.dialog("staff-suspend", {
    title: (s, id) => `Suspend ${m.person(id).name}`,
    render: (s, id) => `<form class="stack loose" data-submit="staff-suspend" data-id="${esc(id)}">
        <p>${esc(first(m.person(id).name))} can still sign in, read, download and pay. Nothing new starts until you reinstate them.</p>
        ${ui.field("Why", ui.input({ id: "staff-pause", model: "ui.staff.pause.note", invalid: st().pause.bad }), `${first(m.person(id).name)} is told this.`)}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Suspend", null, { kind: "destructive", submit: true })}</div></form>`,
  });
  VC.on("staff-suspend", (el) => {
    const x = st();
    const who = m.person(el.dataset.id);
    const why = x.pause.note.trim();
    if (!why) { x.pause.bad = true; VC.state.ui.focus = "staff-pause"; return; }
    m.suspend(who.id, why);
    x.pause = { note: "", bad: false };
    log({ kind: "suspend", person: who.id, text: `Suspended ${who.name}`, why, go: `staff/person?id=${who.id}` });
    VC.state.outbox.unshift({ to: who.email, subject: `Your slop.tech account is paused: ${why}`, go: "help" });
    VC.closeDialog();
    VC.toast(`Suspended. ${first(who.name)} has been told why.`, { act: "staff-reinstate", data: { id: who.id } });
  });
  VC.on("staff-reinstate", (el) => {
    const who = m.person(el.dataset.id);
    if (!who.suspended) return;
    m.reinstate(who.id);
    log({ kind: "reinstate", person: who.id, text: `Reinstated ${who.name}`, go: `staff/person?id=${who.id}` });
    VC.state.outbox.unshift({ to: who.email, subject: "Your slop.tech account is back to normal", go: "projects" });
    VC.toast(`${first(who.name)} is reinstated`);
  });

  /* A project. */
  const sharedRow = (name, on, address, words) => `<div class="staff-row is-share">${ui.dot(on ? "ok" : "off", on ? "On" : "Off")}<span class="stack tight"><span>${esc(name)}</span><span class="tiny quiet clip">${esc(on ? address : words)}</span></span><span class="small quiet nowrap">${on ? esc(words) : ""}</span></div>`;
  const projectPage = (s, r) => {
    const p = projects().find((x) => x.id === r.params.id);
    if (!p) return ui.empty("No project has this id.", ui.btn("Back to Find", null, { go: "staff" }));
    const a = m.addresses(p);
    const who = m.person(p.owner);
    const about = VC.state.reports.filter((rp) => rp.project === p.id && rp.state !== "closed");
    const records = traces().filter((t) => t.project === p.id);
    const mode = (part) => (part.mode === "link" ? "Anyone with the link" : "Only people invited");
    return `<header class="row wrap loose staff-head"><div class="stack tight grow"><h1>${esc(p.name)}</h1><span class="quiet">${personLink(p.owner)} · ${esc(m.planOf(who).name)} · ${num(used(who))} of ${num((m.planOf(who).credits / 0.3))} points used${p.deletedDays != null ? ` · deleted ${ui.ago(p.deletedDays * 1440)}` : ""}</span></div>
        ${about.some((rp) => rp.state === "open") ? ui.btn(ui.plural(about.filter((rp) => rp.state === "open").length, "open report"), null, { go: "staff/reports", dot: "Reported" }) : ""}</header>
      <section class="stack">${label("Shared and published")}<div class="card flush list">
        ${sharedRow("Design", p.share.design.on, m.shareLink(p, "design").replace("https://", ""), p.share.design.on ? mode(p.share.design) : "Private")}
        ${sharedRow("App preview", !!p.app && p.share.app.on, a.preview, !p.app ? "No app yet" : p.share.app.on ? mode(p.share.app) : "Private")}
        ${sharedRow("Published app", !!p.app && !!p.app.published, a.live, p.app && p.app.published ? `Version ${p.app.published.n}` : "Not published")}
      </div></section>
      <section class="stack">${label("Builds")}${rows(records.filter((t) => t.kind === "build").map((t) => traceRow(t, "outcome")), "No builds yet.")}</section>
      <section class="stack">${label("Sends")}${rows(records.filter((t) => t.kind === "send").map((t) => traceRow(t, "person")), "No sends yet.")}</section>`;
  };

  /* One record. Its content shows only after a reason is given, and every opening is written to Activity. */
  const html = (text) => `<pre class="code staff-pre">${esc(text)}</pre>`;
  const logTable = (lines) => `<div class="card flush"><div class="scroll-x"><table class="table staff-log"><tbody>${lines.map(([at, part, text]) => `<tr><td class="mono quiet r nowrap">+${at < 60 ? `${at.toFixed(2)}s` : ui.dur(at)}</td><td class="nowrap">${esc(part)}</td><td>${esc(text)}</td></tr>`).join("")}</tbody></table></div></div>`;
  const sendRecord = (t, p) => {
    const committed = !!t.reply?.rev;
    const before = (committed ? m.rev(p, t.rev.parent) || t.rev : t.rev).doc;
    const size = sizeOf(t.reply?.size || t.rev.size);
    const weight = (doc) => JSON.stringify(doc).length;
    const tokIn = 1800 + Math.ceil(weight(before) / 4) + Math.ceil((t.ask ? t.ask.text.length : 0) / 4);
    const tokOut = 120 + Math.ceil(Math.abs(weight(t.rev.doc) - weight(before)) / 4) + Math.ceil((t.reply ? t.reply.text.length : 0) / 4);
    const secs = 0.6 + tokOut / 90;
    const links = (t.reply && t.reply.links) || { screens: [], stories: [] };
    const changed = [...links.screens.map((id) => t.rev.doc.screens.find((sc) => sc.id === id)).filter(Boolean).map((sc) => `the ${sc.name} screen`), ...links.stories.map((id) => t.rev.doc.stories.find((x) => x.id === id)).filter(Boolean).map((x) => `the story '${x.title}'`)];
    const stories = before.stories.map((x) => `${x.title}\n  As a ${x.as}, I want ${x.want}, so that ${x.so}.\n${x.steps.map((sp, i) => `  ${i + 1}. ${sp.text}`).join("\n")}`).join("\n\n");
    const design = before.screens.map((sc) => `${sc.name}\n${sc.html.replace(/></g, ">\n<")}`).join("\n\n");
    return `<div class="grid four">
        ${tile("Size", size.name, `<span class="mono">${size.gateway}</span>`)}
        ${tile("Tokens", num(tokIn + tokOut), `${num(tokIn)} in, ${num(tokOut)} out`)}
        ${tile("Time", `${secs.toFixed(1)}s`, "first words after 0.6s")}
        ${tile("Cost", small(costOf(t)), `${m.creditWords(t.units)} used`)}
      </div>
      <section class="stack">${label("Input")}<div class="card stack">
        ${t.ask ? `<p>${esc(t.ask.text)}</p>${t.ask.chips.length ? `<div class="row wrap">${t.ask.chips.map((c) => ui.chip({ label: c.label, text: c.text })).join("")}</div>` : ""}` : `<p class="quiet">${esc(t.rev.kind === "story" ? "A story saved by hand, sent to update the design." : "The message is no longer in the conversation.")}</p>`}
        ${ui.disclosure(`staff-in-rules-${t.id}`, "Instructions · 1,800 tokens", html("You design apps for people who do not write code.\nChange the design and the stories together, as one version.\nKeep every step of a story linked to the parts of the screen that carry it out.\nReply in plain words: say what changed, never how."))}
        ${before.screens.length ? ui.disclosure(`staff-in-design-${t.id}`, `The design before · ${ui.plural(before.screens.length, "screen")}`, html(design)) : ""}
        ${before.stories.length ? ui.disclosure(`staff-in-stories-${t.id}`, `The stories before · ${before.stories.length} ${before.stories.length === 1 ? "story" : "stories"}`, html(stories)) : ""}
      </div></section>
      <section class="stack">${label("Output")}<div class="card stack">
        <p>${esc(t.reply ? t.reply.text : cap(t.title))}</p>
        ${changed.length ? `<p class="small quiet">Changed ${esc(ui.list(changed))}, as version ${esc(t.rev.id)}.</p>` : ""}
      </div></section>
      <section class="stack">${label("Log")}${logTable([
        [0, "chat", `Send accepted, ${m.costWords(t.units)} held`],
        [0.02, "gateway proxy", `Asked surplusintelligence.ai for ${size.gateway}`],
        [0.6, "gateway proxy", "First words"],
        [secs, "gateway proxy", t.state === "failed" ? "Attempt failed; provider usage recorded" : `Finished, ${num(tokIn)} tokens in and ${num(tokOut)} out`],
        [secs + 0.05, "projects", committed ? `Version ${t.rev.id} written, design and stories together` : "No new version written"],
        [secs + 0.06, "billing", `${m.creditWords(t.units)} used`],
        [secs + 0.21, "records", "Record stored"],
      ])}</section>`;
  };
  const buildRecord = (t, p) => {
    const secs = Math.max(t.secs, 1);
    const count = (stage) => t.steps.filter((x) => x.stage === stage).length;
    const stuck = t.steps.find((x) => x.state !== "done");
    const mark = (x) => (x.state === "done" ? ui.dot("ok", "Done") : t.state === "failed" ? (x === stuck ? ui.dot("fail", "Failed") : ui.dot("off", "Not reached")) : x.state === "waiting" ? ui.dot("off", "Waiting") : ui.dot(x.state === "fixing" ? "wait" : "run", x.state === "fixing" ? "Fixing a problem" : "Working"));
    const calls = t.buyerCostMicro != null ? t.buyerCostMicro / 40000 : t.steps.filter((step) => step.state !== "waiting").length;
    const reached = (stage) => t.state !== "running" || t.steps.some((x) => x.stage === stage && x.state !== "waiting");
    const end = t.state === "stopped" ? [[secs, "billing", `${m.creditWords(t.units)} used; unused points released`]] : t.state === "failed"
      ? [[secs * 0.82, "checks", `${stuck ? stuck.text : "A check"}: failed, repair 1 of 3`], [secs * 0.9, "checks", "Failed again, repair 2 of 3"], [secs * 0.97, "checks", "Failed again, repair 3 of 3"], [secs, "builds", "Ended with Something went wrong. Actual usage charged, the preview and the published app left as they were, staff told"]]
      : t.state === "running" ? [[secs, "swarm", `${ui.plural(t.helpers, "helper")} working`]]
      : [[secs * 0.96, "containers", `Preview is up at ${m.addresses(p).preview}`], [secs * 0.98, "billing", `${ui.credits(t.units / 2000000)} used`], [secs, "records", "Record stored"]];
    return `<div class="grid four">
        ${tile("Helpers", String(t.helpers || 4), t.state === "running" ? "working now" : "at most, at once")}
        ${tile("Model calls", num(calls), "all through the gateway proxy")}
        ${tile("Time", ui.dur(t.secs), t.state === "running" ? "so far" : "")}
        ${tile("Cost", small(costOf(t)), t.state === "running" ? `${m.creditWords(t.units)} used; ${m.creditWords(t.reservedUnits || 0)} reserved` : t.units ? `${ui.credits(t.units / 2000000)} used` : "actual usage charged")}
      </div>
      ${t.state === "failed" ? `<div class="well row top staff-step" role="status">${ui.dot("fail", "Failed")}<span class="grow">${esc(t.why)}</span></div>` : ""}
      <section class="stack">${label("Work")}<div class="staff-stages">${m.STAGES.slice(0, 3).map((name, stage) => `<div class="card stack"><h3>${name}</h3><ul class="stack tight">${t.steps.filter((x) => x.stage === stage).map((x) => `<li class="row top staff-step">${mark(x)}<span class="normal">${esc(x.state === "fixing" ? "Fixing a problem" : x.rules || x.text)}</span></li>`).join("")}</ul></div>`).join("")}</div></section>
      <section class="stack">${label("Log")}${logTable([
        [0, "builds", `${BUILD[t.build]} accepted for ${m.addresses(p).preview}`],
        [secs * 0.02, "swarm", `Planning started, ${ui.plural(count(0), "task")}`],
        reached(1) && [secs * 0.2, "swarm", `Building started, ${ui.plural(count(1), "task")}, 4 helpers`],
        reached(2) && [secs * 0.7, "checks", `Checking started, ${ui.plural(count(2), "check")}`],
        ...end,
      ].filter(Boolean))}</section>`;
  };
  const recordPage = (s, r) => {
    const t = traces().find((y) => y.id === r.params.id);
    if (!t) return ui.empty(`No record has the trace id ${r.params.id || ""}.`, ui.btn("Back to Find", null, { go: "staff" }));
    const p = m.project(t.project);
    const who = m.person(t.by);
    const [tone, words] = stateOf(t);
    const head = `<header class="stack staff-head"><h1>${esc(cap(titleOf(t)))}</h1>
        <div class="row wrap loose"><span class="row tight">${ui.dot(tone, words)}<span>${words}</span></span><span class="quiet">${personLink(who.id)} · ${projectLink(p.id)} · ${ui.ago(t.minutesAgo)}</span></div>
        <div class="staff-trace">${ui.copy(t.id, "Copy")}</div></header>`;
    return `${head}${t.kind === "send" ? sendRecord(t, p) : buildRecord(t, p)}`;
  };
  const target = (r) => {
    const id = r.params.id;
    if (r.seg === "person") {
      const who = people().find((person) => person.id === id);
      return who && { owner: who, name: who.name };
    }
    if (r.seg === "project") {
      const p = projects().find((project) => project.id === id);
      return p && { owner: m.person(p.owner), name: p.name };
    }
    const t = traces().find((trace) => trace.id === id);
    return t && { owner: m.person(t.by), name: t.id };
  };
  const detail = (s, r) => {
    const x = st();
    if (x.open?.page === r.hash && x.open.until > Date.now()) return PAGES[r.seg](s, r);
    const hit = target(r);
    if (!hit) return PAGES[r.seg](s, r);
    return `<h1>${esc(cap(r.seg))} · ${esc(hit.name)}</h1><form class="card stack staff-why" data-submit="staff-open">
        <h2>Why are you opening this?</h2>
        <div class="row wrap">${WHY.map((why) => ui.btn(why, "staff-reason", { size: "sm", data: { why } })).join("")}</div>
        ${ui.input({ id: "staff-why-note", model: "ui.staff.why.note", live: true, label: "Reason", placeholder: "A ticket or a few words" })}
        <div class="row between wrap"><span class="small quiet">${esc(first(hit.owner.name))} sees who opened it, when and why, in Settings.</span>${ui.btn(`Open the ${r.seg}`, null, { kind: "primary", submit: true, disabled: !x.why.note.trim() })}</div>
      </form>`;
  };
  VC.on("staff-reason", (el) => { st().why.note = el.dataset.why; VC.state.ui.focus = "staff-why-note"; });
  VC.on("staff-open", () => {
    const x = st();
    const r = VC.route();
    const hit = target(r);
    const why = x.why.note.trim();
    if (!why || !hit) return;
    x.open = { page: r.hash, until: Date.now() + 12 * 60 * 60 * 1000 };
    log({ kind: "read", person: hit.owner.id, view: r.seg, text: `Opened the ${r.seg} ${hit.name} · ${hit.owner.name}`, why, go: `staff/${r.seg}?id=${encodeURIComponent(r.params.id)}` });
    x.why.note = "";
  });
  VC.tick(() => {
    if (VC.route().name !== "staff" || !st().open || st().open.until > Date.now()) return false;
    st().open = null;
    return true;
  });

  /* Cost. */
  const costPage = () => {
    const each = people().map((who) => ({ who, ...books(who) })).sort((a, b) => a.margin - b.margin);
    const plans = m.PLANS.map((plan) => { const on = each.filter((e) => m.planOf(e.who).id === plan.id); return { plan, people: on.length, ...sum(on) }; }).sort((a, b) => a.margin - b.margin);
    const all = sum(each);
    const cells = (b) => `<td class="r num">${money(b.revenue)}</td><td class="r num staff-wide">${small(b.model)}</td><td class="r num staff-wide">${small(b.hosting)}</td><td class="r num">${money(b.margin)}</td><td class="staff-bar staff-wide">${against(b)}</td>`;
    const head = (name, extra) => `<thead><tr><th>${name}</th><th class="${extra === "People" ? "r " : ""}staff-wide">${extra}</th><th class="r">Revenue</th><th class="r staff-wide">Model</th><th class="r staff-wide">Hosting</th><th class="r">Margin</th><th class="staff-wide"><span class="sr">Cost against revenue</span></th></tr></thead>`;
    return `<div class="grid four">
        ${tile("Revenue this month", money(all.revenue))}
        ${tile("Generation and compute", small(all.model), `${num(people().reduce((n, who) => n + used(who), 0))} points`)}
        ${tile("Hosting cost", small(all.hosting))}
        ${tile("Margin", money(all.margin), all.revenue ? `${Math.round((all.margin / all.revenue) * 100)}% of revenue` : "")}
      </div>
      <section class="stack">${label("By plan, lowest margin first")}<div class="card flush"><div class="scroll-x"><table class="table">${head("Plan", "People")}<tbody>
        ${plans.map((b) => `<tr><td class="nowrap">${esc(b.plan.name)}</td><td class="r num staff-wide">${b.people}</td>${cells(b)}</tr>`).join("")}</tbody></table></div></div></section>
      <section class="stack">${label("By person, lowest margin first")}<div class="card flush"><div class="scroll-x"><table class="table">${head("Person", "Plan")}<tbody>
        ${each.map((b) => `<tr><td class="nowrap">${personLink(b.who.id)}</td><td class="quiet nowrap staff-wide">${esc(m.planOf(b.who).name)}</td>${cells(b)}</tr>`).join("")}</tbody></table></div></div></section>
      <p class="small quiet">Generation and compute use illustrative provider receipts. Hosting is estimated at ${HOSTING.published}¢ a published app and ${HOSTING.preview}¢ a preview each month. Credits are face value; cash receipts include the purchase bonus.</p>`;
  };

  /* Failed builds. */
  const buildsPage = () => {
    const failed = traces().filter((t) => t.kind === "build" && t.state === "failed");
    return rows(failed.map((t) => `<a class="staff-row is-failed" href="#staff/record?id=${t.id}" data-go="staff/record?id=${t.id}">${ui.dot("fail", "Something went wrong")}
        <span class="stack tight"><span class="clip">${esc(m.project(t.project).name)} · ${BUILD[t.build]}</span><span class="tiny quiet mono clip">${esc(t.id)}</span></span>
        <span class="small quiet staff-side">${esc(t.why)}</span>
        <span class="stack tight staff-when"><span class="small clip">${esc(m.person(t.by).name)}</span><span class="tiny quiet nowrap">${ui.ago(t.minutesAgo)}</span></span></a>`), "No build has ended in Something went wrong.");
  };

  /* Reports. */
  const reportCard = (rp) => {
    const { p, owner, address, up } = subject(rp);
    return `<article class="card staff-report">${ui.thumb(p)}
      <div class="stack">
        <div class="stack tight"><h3 class="clip">${esc(address)}</h3><span class="small quiet">${WHAT[rp.what]} · ${projectLink(p.id)} · ${personLink(owner.id)}</span></div>
        <blockquote class="staff-quote">${esc(rp.text)}</blockquote>
        <div class="row between wrap"><span class="small quiet">${esc(rp.by)}, ${ui.ago(rp.minutesAgo)}${up ? "" : " · no longer up"}</span>
          <span class="row">${ui.btn("Nothing wrong", "staff-close-report", { kind: "ghost", size: "sm", data: { id: rp.id } })}${up ? ui.btn("Take down", "open-dialog", { kind: "danger", size: "sm", data: { name: "staff-down", arg: rp.id } }) : ""}</span></div>
      </div></article>`;
  };
  const reportsPage = () => {
    const x = st();
    const open = openReports();
    const down = VC.state.reports.filter((rp) => rp.state === "down");
    return `${open.length ? `<div class="stack">${open.map(reportCard).join("")}</div>` : none("No open reports.")}
      ${down.length ? `<section class="stack">${label("Taken down")}${rows(down.map((rp) => {
        const { p, owner, address } = subject(rp);
        return `<div class="staff-row is-down">${ui.dot("fail", "Taken down")}<span class="stack tight"><span class="clip">${esc(address)}</span><span class="tiny quiet">${WHAT[rp.what]} · ${esc(p.name)} · ${esc(owner.name)} · it ${esc(rp.down.why)}</span></span>
          <span class="small quiet nowrap staff-side">${ui.ago(rp.down.minutesAgo)}</span>${ui.btn("Put back", "staff-back", { size: "sm", data: { id: rp.id } })}</div>`;
      }))}</section>` : ""}`;
  };
  VC.dialog("staff-down", {
    title: (s, id) => { const rp = VC.state.reports.find((y) => y.id === id); return rp ? `Take down ${subject(rp).address}` : "Take down"; },
    render: (s, id) => {
      const x = st();
      const rp = VC.state.reports.find((y) => y.id === id);
      if (!rp) return ui.empty("This report is closed.");
      const { owner, address } = subject(rp);
      const why = RULES.find(([key]) => key === x.down.rule)[1];
      return `<form class="stack loose" data-submit="staff-down" data-id="${esc(id)}">
        ${ui.field("Because it", `<select class="select" id="staff-rule" data-model="ui.staff.down.rule">${RULES.map(([key, text]) => `<option value="${key}"${key === x.down.rule ? " selected" : ""}>${esc(text)}</option>`).join("")}</select>`)}
        <div class="well stack tight"><span class="small quiet">${esc(first(owner.name))} is told</span><span>We took down ${esc(address)} because it ${esc(why)}. Reply to this email if we got it wrong.</span></div>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Take down", null, { kind: "destructive", submit: true })}</div></form>`;
    },
  });
  VC.on("staff-down", (el) => {
    const x = st();
    const rp = VC.state.reports.find((y) => y.id === el.dataset.id);
    if (!rp || rp.state !== "open") return;
    const { p, owner, address } = subject(rp);
    const why = RULES.find(([key]) => key === x.down.rule)[1];
    rp.down = { why, by: x.me.name, minutesAgo: 0 };
    m.takeDown(p.id, rp.what, why);
    rp.state = "down";
    log({ kind: "down", person: owner.id, text: `Took down ${address}`, why: `It ${why}`, go: `staff/project?id=${p.id}` });
    VC.state.outbox.unshift({ to: owner.email, subject: `We took down ${address} because it ${why}`, go: rp.what === "design" ? "project/design?dialog=share" : "project/app", project: p.id });
    VC.closeDialog();
    VC.toast(`Taken down. ${first(owner.name)} has been told why.`, { act: "staff-back", data: { id: rp.id }, label: "Put back" });
  });
  VC.on("staff-back", (el) => {
    const rp = VC.state.reports.find((y) => y.id === el.dataset.id);
    if (!rp || rp.state !== "down") return;
    const { p, owner, address } = subject(rp);
    m.putBack(p.id, rp.what);
    rp.state = "open";
    log({ kind: "back", person: owner.id, text: `Put back ${address}`, go: `staff/project?id=${p.id}` });
    VC.state.outbox.unshift({ to: owner.email, subject: `${address} is back up`, go: rp.what === "design" ? "project/design?dialog=share" : "project/app", project: p.id });
    VC.toast(`${address} is back up. ${first(owner.name)} has been told.`);
  });
  VC.on("staff-close-report", (el) => {
    const rp = VC.state.reports.find((y) => y.id === el.dataset.id);
    if (!rp || rp.state !== "open") return;
    rp.state = "closed";
    log({ kind: "close", text: `Closed a report on ${subject(rp).address}`, why: "Nothing wrong", go: `staff/project?id=${rp.project}` });
    VC.toast("Report closed", { act: "staff-reopen-report", data: { id: rp.id } });
  });
  VC.on("staff-reopen-report", (el) => {
    const rp = VC.state.reports.find((y) => y.id === el.dataset.id);
    if (!rp || rp.state !== "closed") return;
    rp.state = "open";
    log({ kind: "reopen", text: `Opened the report on ${subject(rp).address} again` });
  });

  /* Reserved names. */
  const namesPage = () => {
    const x = st();
    return `<form class="row top staff-add" data-submit="staff-add-name">
        <div class="stack tight grow">${ui.input({ id: "staff-name", model: "ui.staff.name", label: "A name to reserve", placeholder: "A name no app may take", invalid: !!x.nameError })}${x.nameError ? `<span class="small tone-fail" role="alert">${esc(x.nameError)}</span>` : ""}</div>
        ${ui.btn("Reserve", null, { kind: "primary", submit: true })}</form>
      <ul class="card staff-names">${[...VC.state.reserved].sort().map((name) => `<li class="row between"><span class="mono clip">${esc(name)}</span><button type="button" class="btn ghost icon" data-act="staff-free-name" data-name="${esc(name)}" aria-label="Free the name ${esc(name)}">${ui.icon("x", 14)}</button></li>`).join("")}</ul>`;
  };
  VC.on("staff-add-name", (el) => {
    const x = st();
    const name = m.slug(el.dataset.name || x.name);
    const holder = projects().find((p) => p.app && p.app.name === name);
    x.nameError = name.length < 3 ? "A name needs at least three letters." : VC.state.reserved.includes(name) ? `"${name}" is already reserved.` : "";
    VC.state.ui.focus = "staff-name";
    if (x.nameError) return;
    VC.state.reserved.push(name);
    x.name = "";
    log({ kind: "name", text: `Reserved the name ${name}` });
    VC.toast(holder ? `Reserved. ${holder.name} keeps ${name}; no new app can take it.` : `Reserved ${name}`, { act: "staff-free-name", data: { name } });
  });
  VC.on("staff-free-name", (el) => {
    const x = st();
    const { name } = el.dataset;
    if (!VC.state.reserved.includes(name)) return;
    VC.state.reserved = VC.state.reserved.filter((n) => n !== name);
    log({ kind: "name", text: `Freed the name ${name}` });
    VC.toast(`Freed ${name}`, { act: "staff-add-name", data: { name } });
  });

  /* Activity. */
  const logPage = () => rows(st().log.filter((e) => e.kind === "read" && e.staff === st().me.email).slice(0, 200).map((e) => {
    const when = new Date(e.at ?? Date.now() - e.minutesAgo * 60000).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
    const body = `${ui.avatar(e.by)}<span class="stack tight"><span>${esc(e.text)}</span><span class="tiny quiet">${esc(when)} · ${esc(e.why)}</span></span>`;
    return e.go ? `<a class="staff-row is-log" href="#${e.go}" data-go="${e.go}">${body}</a>` : `<div class="staff-row is-log">${body}</div>`;
  }), "You haven’t opened any support records.");

  VC.part("staffReads", (state) => {
    const mine = st().log.filter((e) => e.kind === "read" && e.person === state.meId);
    return mine.length ? `<ul class="card flush list">${mine.map((e) => `<li><span class="stack tight grow"><span>${esc(first(e.by))} from slop.tech opened your ${esc(e.view || "record")}</span><span class="tiny quiet">${esc(e.why.replace("this person", "you"))}</span></span><span class="small quiet nowrap">${ui.ago(e.minutesAgo)}</span></li>`).join("")}</ul>` : "";
  });

  /* The console's own frame: a bar, the six places, one page. */
  const PAGES = { person: personPage, project: projectPage, record: recordPage, cost: costPage, builds: buildsPage, reports: reportsPage, names: namesPage, log: logPage };
  const here = (r) => (DETAIL.includes(r.seg) || !r.seg ? "" : r.seg);
  const frame = (s, r) => {
    const x = st();
    const counts = { builds: traces().filter((t) => t.kind === "build" && t.state === "failed").length, reports: openReports().length };
    const at = here(r);
    return `<div class="shell staff">
      <header class="topbar"><a class="brand" href="#staff" data-go="staff" aria-label="slop.tech staff console">${ui.icon("cloud", 22)}<span class="wordmark">slop.tech</span></a><span class="staff-mark">Staff</span>
        <div class="row right topbar-right">${ui.menu("staff-me", { kind: "plain avatar-btn", button: ui.avatar(x.me.name), label: `${x.me.name}, staff`, items: [{ head: x.me.email }, { label: "Leave the console", go: s.signedIn ? "projects" : "home", icon: "out" }] })}</div></header>
      <main class="view" id="view"><div class="page">
        <nav class="tabs" aria-label="Staff console" data-scroll="staff-tabs">${TABS.map(([seg, text]) => `<a id="staff-tab-${seg || "find"}" href="#staff${seg ? `/${seg}` : ""}" data-go="staff${seg ? `/${seg}` : ""}"${seg === at ? ' aria-current="page"' : ""}>${text}${counts[seg] ? `<span class="num quiet">${counts[seg]}</span>` : ""}</a>`).join("")}</nav>
        ${DETAIL.includes(r.seg) ? "" : `<h1 class="sr">${TABS.find(([seg]) => seg === at)[1]}</h1>`}
        ${DETAIL.includes(r.seg) ? detail(s, r) : (PAGES[r.seg] || findPage)(s, r)}
      </div></main></div>`;
  };
  VC.screen("staff", {
    shell: "bare",
    segs: Object.keys(PAGES),
    title: (s, r) => `${DETAIL.includes(r.seg) ? cap(r.seg) : TABS.find(([seg]) => seg === here(r))[1]} · Staff`,
    enter: (s, r) => {
      const x = st();
      if (r.hash !== x.open?.page) { x.open = null; x.why.note = ""; }
      x.nameError = "";
      x.pause.bad = false;
      s.ui.reveal = `staff-tab-${here(r) || "find"}`;
    },
    render: frame,
  });
})();
