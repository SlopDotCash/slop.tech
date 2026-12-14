/*
  The account menu's pages and the pieces other screens borrow. PRD: Plans and payments, Plans, Sharing and teams 14 to 18, Identity, Advanced mode.
    #billing    the plan, the credits left and when they return, a change that is waiting (cancelled, or moving to a smaller plan) with Keep my plan,
                Change plan (to #pricing), receipts (date, what, amount, download), and Cancel plan: one press here and one in the dialog.
    #people     the person's teams and their members: make, rename, delete, add by email, remove, make owner, leave.
    #settings   theme, Advanced mode, the passkey, signed-in devices, who has opened the person's records, Download a copy, Sign out, Delete account.
    #help       short answers in plain words, and a message to a person.
    #checkout   bare: the stand-in for Stripe's payment page. ?for=plan&plan=<id> ends in VC.model.choosePlan and returns to the project the person came from (state.ui.back), else #billing;
                ?for=domain&name=<name> ends in VC.model.buyDomain for the open project and returns to #project/app/domain.
    #portal     bare: the stand-in for Stripe's billing page: the card, receipts to download, and a move between paid plans (#portal?plan=<id>).
    part "planCards" (state, { current })   the four plans. It marks the signed-in person's plan; every other plan has the same plain button, Free's opening Cancel plan.
                Signed out, a card's button goes to #signin and a paid choice is kept (state.ui.wantPlan) for the payment page after sign-in.
    part "sizePicker" (state, { id })       Normal and High as a small menu: the size and its hint first, then what one message at it uses
                in calls, and the model's name. Sets state.ui.size. On Free the other sizes read "On paid plans". Two pickers on one page get menus of their own.
    part "outOfCredits" (state)               the one calm prompt for the composer: when the calls return, and See plans.
  View state is state.ui.account. The card and a failed payment are the person's (person.plan); who on staff opened their records is VC.parts.staffReads.
*/
(() => {
  const { ui, esc, model } = VC;
  const { PLANS, SIZES } = model;
  const DEVICES = [{ id: "here", name: "This device", app: "Chrome", seen: "now", here: true }, { id: "phone", name: "iPhone", app: "Safari", seen: "2 days ago" }, { id: "tablet", name: "iPad", app: "Safari", seen: "3 weeks ago" }];

  const view = () => {
    const u = VC.state.ui;
    if (!u.account) u.account = { teamName: "", teamError: "", add: {}, addError: {}, help: "", helpError: false, helpSent: false, decline: false, declined: false, devices: {} };
    return u.account;
  };
  const devices = (s) => { const a = view(); if (!a.devices[s.meId]) a.devices[s.meId] = s.meId === "u-mara" ? structuredClone(DEVICES) : [DEVICES[0]]; return a.devices[s.meId]; };

  const day = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  const periodEnd = () => { const now = new Date(); const on = VC.state.me.plan.day; return new Date(now.getFullYear(), now.getMonth() + (now.getDate() >= on ? 1 : 0), on); };
  const pausesOn = () => { const d = periodEnd(); d.setDate(d.getDate() + 30); return day(d); };
  const inAMonth = () => { const now = new Date(); return day(new Date(now.getFullYear(), now.getMonth() + 1, now.getDate())); };
  const planBy = (id) => PLANS.find((x) => x.id === id) || null;
  const price = (p) => (p.price ? `$${p.price}` : "Free");
  const called = (p) => (p.price ? `the ${price(p)} plan` : "Free");
  const count = (n) => n.toLocaleString("en-US");
  const published = (s) => s.projects.filter((p) => p.owner === s.meId && p.deletedDays == null && p.app && p.app.published);
  const mark = (icon, text) => `<span class="row tight plan-mark">${ui.icon(icon, 14)}<span>${esc(text)}</span></span>`;
  const notice = (tone, label, text, action = "") => `<div class="well row top wrap notice" role="status">${ui.dot(tone, label)}<span class="grow">${esc(text)}</span>${action}</div>`;
  const problem = (text) => `<p class="small tone-fail" role="alert">${esc(text)}</p>`;
  const folk = (n) => ui.plural(n, "person");
  const { save } = ui;
  const copyOf = (s) => {
    const mine = model.projects("mine");
    const story = (st) => `<h3>${esc(st.title)}</h3><p>${esc(model.sentence(st))}</p><ol>${st.steps.map((sp) => `<li>${esc(sp.text)}</li>`).join("")}</ol>`;
    return `<!doctype html><meta charset="utf-8"><title>A copy of your work on slop.tech</title>${mine.map((p) => `<h1>${esc(p.name)}</h1><h2>Stories</h2>${p.doc.stories.map(story).join("")}<h2>Design</h2>${p.doc.screens.map((sc) => `<section><h3>${esc(sc.name)}</h3>${sc.html}</section>`).join("")}`).join("<hr>")}`;
  };
  VC.on("copy-download", () => {
    const n = model.projects("mine").length;
    save("slop-tech-copy.html", copyOf(VC.state), "text/html");
    VC.toast(n ? `Downloaded the design and stories of ${ui.plural(n, "project")}` : "There is nothing to download yet");
  });
  VC.on("receipt-download", (el) => {
    const s = VC.state;
    const r = s.me.plan.receipts[Number(el.dataset.i)];
    if (!r) return;
    save(`slop-tech-receipt-${r.when.toLowerCase().replace(/\s+/g, "-")}.txt`, `slop.tech\nReceipt for ${s.me.name} <${s.me.email}>\n\n${r.when}\n${r.what}\n${ui.usd(r.cents)} paid with ${s.me.plan.card}\n`, "text/plain");
    VC.toast(`Downloaded the receipt of ${r.when}`);
  });

  /* A receipt is its date, what it was for, the amount, and its download. */
  const receipts = (sub) => `<ul class="card flush list receipts">${sub.receipts.map((x, i) => `<li><span class="stack tight grow"><span>${esc(x.when)}</span><span class="small quiet clip">${esc(x.what)}</span></span><span class="num">${ui.usd(x.cents)}</span>${ui.btn("", "receipt-download", { kind: "ghost icon", icon: "download", label: `Download the receipt of ${x.when}, ${x.what}`, data: { i } })}</li>`).join("")}</ul>`;

  /* The four plans. Their names are their prices. */
  const GIVES = {
    free: ["Normal size", "Design, stories and version history", "Share with anyone"],
    builder: ["Normal and High", "Create and publish your app", "Your own domain"],
    p100: ["Everything in Builder"],
    p200: ["Everything in Builder"],
  };
  VC.part("planCards", (s, opts = {}) => {
    const at = s.signedIn ? model.planOf() : null;
    const current = opts.current || (at && at.id);
    const next = s.signedIn ? s.me.plan.next : null;
    const foot = (p) => {
      if (!s.signedIn) return ui.btn(p.price ? `Choose ${price(p)}` : "Start free", "plan-want", { data: { plan: p.id } });
      if (p.id === current) return mark("check", next ? `Yours until ${model.renewsOn()}` : "Your plan");
      if (p.id === next) return `<span class="small quiet">Starts ${model.renewsOn()}</span>`;
      if (!p.price) return ui.btn("Move to Free", "open-dialog", { data: { name: "cancel-plan" } });
      return ui.btn(`${at.price ? "Move to" : "Choose"} ${price(p)}`, null, { go: model.planRoute(p.id) });
    };
    return `<div class="plans"><ul class="plans-grid">${PLANS.map((p) => `<li class="card plan${p.id === current ? " is-current" : ""}"${p.id === current ? ' aria-current="true"' : ""}>
        <h2 class="plan-price"><span class="big">${price(p)}</span>${p.price ? '<span class="small quiet">a month</span>' : ""}</h2>
        <p><strong class="num">${count(p.credits)}</strong> credits a month</p>
        <ul class="plan-gives small">${GIVES[p.id].map((g) => `<li>${esc(g)}</li>`).join("")}</ul>
        <div class="plan-foot">${foot(p)}</div>
      </li>`).join("")}</ul>
      <p class="small quiet">On every plan: as many projects, viewers and team members as you like. Editing text, Undo, sharing and publishing never use credits.</p></div>`;
  });
  VC.on("plan-want", (el) => {
    VC.state.ui.wantPlan = planBy(el.dataset.plan).price ? el.dataset.plan : null;
    VC.go("signin");
  });

  /* Sizes as a person meets them: a plain size and what it is good for. The model's name comes last. */
  let drawn = 0;
  VC.part("sizePicker", (s, opts = {}) => {
    drawn += 1;
    const id = opts.id ? `size-${opts.id}` : drawn > 1 ? `size-${drawn}` : "size";
    const now = model.sizeNow();
    const open = s.ui.menu === id;
    const item = (z) => {
      const ok = model.sizeAllowed(z.id);
      return `<button type="button" role="menuitemradio" aria-checked="${z.id === now.id}" data-act="set" data-path="ui.size" data-value="${z.id}"${ok ? "" : " disabled"}>
        <span class="stack tight grow"><span class="row between"><span class="row tight size-name">${z.name}${z.id === now.id ? ui.icon("check", 14) : ""}</span><span class="tiny quiet nowrap">${ok ? ui.cap(model.costWords(z.units)) : "On paid plans"}</span></span>
          <span class="normal">${esc(z.hint)}</span><span class="tiny quiet">${esc(z.model)}</span></span></button>`;
    };
    return `<div class="menu-wrap size-pick"><button type="button" class="btn ghost sm" data-act="menu" data-id="${id}" aria-haspopup="menu" aria-expanded="${open}" aria-label="Size: ${now.name}. ${esc(now.hint)}"><span>${now.name}</span>${ui.icon("down", 14)}</button>
      ${open ? `<div class="menu-pop left size-menu" role="menu" aria-label="Size">${SIZES.map(item).join("")}${model.paid() ? "" : `<hr><button type="button" role="menuitem" data-go="pricing">${ui.icon("arrow")}<span>See plans</span></button>`}</div>` : ""}</div>`;
  });

  VC.part("outOfCredits", (s) => {
    const now = model.sizeNow();
    if (model.canAfford(now.units)) return "";
    const smaller = SIZES.filter((z) => model.sizeAllowed(z.id) && z.units < now.units && model.canAfford(z.units)).map((z) => z.name);
    const title = model.creditsLeft() > 0 ? `Not enough credits left for ${now.name}` : `You have no credits left`;
    const more = smaller.length ? `${ui.list(smaller)} still ${smaller.length === 1 ? "works" : "work"}. Your credits renew on ${model.renewsOn()}.` : `They come back on ${model.renewsOn()}. Everything you made stays open and shareable, and editing text is still free.`;
    return `<div class="out-of-calls" role="status"><div class="stack tight grow"><strong>${esc(title)}</strong><span class="small quiet">${esc(more)}</span></div>${ui.btn("See plans", null, { go: "pricing", size: "sm" })}</div>`;
  });

  /* Plan and billing. */
  VC.screen("billing", {
    shell: "app", title: "Plan and billing",
    render: (s) => {
      const { plan: sub } = s.me;
      const plan = model.planOf();
      const next = sub.next && planBy(sub.next);
      const left = model.creditsLeft();
      const on = model.renewsOn();
      const low = left <= plan.credits / 10;
      const notices = [
        sub.payFailed && plan.price ? notice("fail", "Payment failed", `Your last payment of ${price(plan)} didn't go through. Your plan stays as it is while we try again over the next few days.`, ui.btn("Update card", null, { go: "portal", size: "sm" })) : "",
        next ? notice("wait", "Scheduled change", next.price ? `Changing to ${called(next)} on ${on}. Until then nothing changes.` : `Your plan ends on ${on}. After that you're on Free, with ${count(planBy("free").credits)} credits a month.`, ui.btn("Keep my plan", "plan-keep", { size: "sm" })) : "",
      ].join("");
      return `<div class="page narrow billing"><h1>Plan and billing</h1>
        <section class="card stack plan-now" aria-label="Your plan">
          <div class="stack tight"><span class="quiet">${esc(plan.name)}</span>
            <p class="row base"><span class="huge">${count(left)}</span><span class="quiet">credits left</span></p></div>
          ${ui.meter(left, plan.credits, low ? "warn" : "", "Credits left", `${left} of ${plan.credits}`)}
          ${next && !next.price ? "" : `<p class="small quiet">Next renewal: ${count(plan.credits)} credits on ${on}.</p>`}
          ${notices}
        </section>
        <div class="row wrap">${ui.btn("Change plan", null, { go: "pricing", icon: "card" })}${ui.btn("Add credits", null, { go: "checkout?for=credits", icon: "plus" })}</div>
        ${sub.receipts.length ? `<section class="stack" aria-label="Receipts"><div class="row between"><h2>Receipts</h2>${plan.price ? ui.btn("Card and receipts", null, { go: "portal", size: "sm", icon: "card" }) : ""}</div>
          ${receipts(sub)}</section>` : ""}
        ${plan.price && sub.next !== "free" ? `<div class="row wrap">${ui.btn("Cancel plan", "open-dialog", { kind: "ghost", data: { name: "cancel-plan" } })}</div>` : ""}
      </div>`;
    },
  });
  VC.dialog("cancel-plan", {
    title: "Cancel your plan?",
    render: (s) => {
      const live = published(s);
      const facts = [
        `You keep ${called(model.planOf())} until ${model.renewsOn()}. After that you're on Free, with ${count(planBy("free").credits)} credits a month.`,
        "Your projects, designs, stories and versions all stay.",
        live.length ? `${ui.list(live.map((p) => p.name))} ${live.length === 1 ? "keeps" : "keep"} running until ${pausesOn()}, with reminders before. Then ${live.length === 1 ? "it is" : "they are"} paused, not deleted.` : "",
      ].filter(Boolean);
      return `<div class="stack loose"><ul class="facts">${facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
        <div class="row end">${ui.btn("Keep my plan", "close-dialog", { kind: "ghost" })}${ui.btn("Cancel plan", "plan-cancel", { kind: "destructive" })}</div></div>`;
    },
  });
  VC.on("plan-cancel", () => {
    model.cancelPlan();
    VC.closeDialog();
    VC.toast(`Cancelled. Your plan ends on ${model.renewsOn()}`, { act: "plan-keep", label: "Keep my plan" });
  });
  VC.on("plan-keep", () => {
    model.keepPlan();
    VC.toast(`You're keeping ${called(model.planOf())}`);
  });

  /* People: teams are lists of people, with no seats and no bill. */
  const memberRow = (s, t, m, own) => {
    const you = m.email === s.me.email;
    const role = m.owner ? "Owner" : m.pending ? "Invited" : "";
    const data = { team: t.id, email: m.email };
    const control = !own || m.owner ? ""
      : m.pending ? ui.btn("", "team-remove", { kind: "ghost icon", icon: "x", label: `Remove ${m.email}`, data })
      : ui.menu(`member-${t.id}-${m.email}`, { kind: "btn ghost icon", button: ui.icon("more"), label: `${m.name}, in ${t.name}`, items: [
        { label: "Make owner", icon: "person", act: "open-dialog", data: { name: "team-owner", arg: `${t.id}|${m.email}` } },
        { label: "Remove from team", icon: "x", act: "team-remove", data, danger: true },
      ] });
    return `<li>${ui.avatar(m.pending ? m.email : m.name)}<span class="stack tight grow"><span class="clip">${esc(m.pending ? m.email : m.name)}${you ? " (you)" : ""}</span>${m.pending ? "" : `<span class="small quiet clip">${esc(m.email)}</span>`}</span>${role ? `<span class="small quiet nowrap">${role}</span>` : ""}${control}</li>`;
  };
  const teamCard = (s, t) => {
    const a = view();
    const own = t.owner === s.meId;
    const people = model.teamPeople(t);
    const shared = model.projects(t.id).length;
    const menu = own ? ui.menu(`team-${t.id}`, { kind: "btn ghost icon", button: ui.icon("more"), label: `${t.name}, team menu`, items: [
      { label: "Rename", icon: "pencil", act: "team-rename-open", data: { id: t.id } },
      { label: "Delete team", icon: "trash", act: "open-dialog", data: { name: "delete-team", arg: t.id }, danger: true },
    ] }) : ui.btn("Leave", "open-dialog", { size: "sm", label: `Leave ${t.name}`, data: { name: "leave-team", arg: t.id } });
    return `<section class="card team" aria-label="${esc(t.name)}">
      <div class="row between team-head"><div class="stack tight"><h2 class="clip">${esc(t.name)}</h2>
        <span class="small quiet">${folk(people.length)}${shared ? ` · <button type="button" class="plain link" data-act="set-team" data-id="${t.id}">${ui.plural(shared, "project")} shared</button>` : ""}</span></div>${menu}</div>
      <ul class="list">${people.map((m) => memberRow(s, t, m, own)).join("")}</ul>
      ${own ? `<form class="team-add stack tight" data-submit="team-add" data-team="${t.id}" novalidate><div class="row">${ui.input({ id: `add-${t.id}`, model: `ui.account.add.${t.id}`, type: "email", placeholder: "name@example.com", label: `Add someone to ${t.name} by email`, invalid: !!a.addError[t.id], autocomplete: "email" })}${ui.btn("Add", null, { submit: true, label: `Add to ${t.name}` })}</div>${a.addError[t.id] ? problem(a.addError[t.id]) : ""}</form>` : ""}
    </section>`;
  };
  VC.screen("people", {
    shell: "app", title: "People",
    render: (s) => {
      view();
      const teams = [...model.teams()].sort((x, y) => (y.owner === s.meId) - (x.owner === s.meId));
      const add = ui.btn("New team", "team-new", { kind: "primary", icon: "plus" });
      return `<div class="page narrow"><div class="stack"><div class="row between"><h1>People</h1>${teams.length ? add : ""}</div>
          <p class="quiet">A team is a group of people you share a project with all at once. Adding people is always free.</p></div>
        ${teams.length ? teams.map((t) => teamCard(s, t)).join("") : ui.empty("No teams yet.", add)}
      </div>`;
    },
  });
  const teamForm = (submit, button, id) => {
    const a = view();
    return `<form class="stack loose" data-submit="${submit}"${id ? ` data-id="${esc(id)}"` : ""} novalidate><div class="stack tight">${ui.field("Team name", ui.input({ id: "team-name", model: "ui.account.teamName", placeholder: "Studio friends", invalid: !!a.teamError }))}${a.teamError ? problem(a.teamError) : ""}</div>
      <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn(button, null, { kind: "primary", submit: true })}</div></form>`;
  };
  const teamName = (but) => {
    const a = view();
    const name = a.teamName.trim();
    a.teamError = !name ? "Give the team a name." : model.teams().some((t) => t.id !== but && t.name.toLowerCase() === name.toLowerCase()) ? `You already have a team called ${name}.` : "";
    if (a.teamError) VC.state.ui.focus = "team-name";
    return a.teamError ? null : name;
  };
  VC.dialog("new-team", { title: "New team", render: () => teamForm("team-create", "Make team") });
  VC.dialog("rename-team", { title: "Rename team", render: (s, id) => teamForm("team-rename", "Save", id) });
  VC.on("team-new", () => { Object.assign(view(), { teamName: "", teamError: "" }); VC.openDialog("new-team"); });
  VC.on("team-create", () => {
    const name = teamName(null);
    if (!name) return;
    const t = model.createTeam(name);
    VC.closeDialog();
    VC.state.ui.focus = `add-${t.id}`;
    VC.toast(`Made ${t.name}. Add people by email`);
  });
  VC.on("team-rename-open", (el) => { Object.assign(view(), { teamName: model.team(el.dataset.id).name, teamError: "" }); VC.openDialog("rename-team", el.dataset.id); });
  VC.on("team-rename", (form) => {
    const name = teamName(form.dataset.id);
    if (!name) return;
    model.renameTeam(form.dataset.id, name);
    VC.closeDialog();
    VC.toast(`Renamed to ${name}`);
  });
  VC.on("team-add", (form) => {
    const a = view();
    const id = form.dataset.team;
    const t = model.team(id);
    const email = (a.add[id] || "").trim().toLowerCase();
    a.addError[id] = !ui.isEmail(email) ? "That doesn't look like an email address." : model.teamPeople(t).some((p) => p.email === email) ? `${email} is already in this team.` : "";
    VC.state.ui.focus = `add-${id}`;
    if (a.addError[id]) return;
    model.addMember(id, email);
    a.add[id] = "";
    const who = model.teamPeople(t).find((p) => p.email === email);
    VC.toast(who.pending ? `Invited ${email} to ${t.name}` : `Added ${who.name} to ${t.name}`);
  });
  VC.on("team-remove", (el) => {
    const t = model.team(el.dataset.team);
    const who = model.teamPeople(t).find((p) => p.email === el.dataset.email);
    model.removeMember(t.id, el.dataset.email);
    VC.toast(`Removed ${who && !who.pending ? who.name : el.dataset.email} from ${t.name}`, { act: "team-add-back", data: { team: t.id, email: el.dataset.email } });
  });
  VC.on("team-add-back", (el) => { if (model.team(el.dataset.team)) model.addMember(el.dataset.team, el.dataset.email); });
  VC.dialog("delete-team", {
    title: (s, id) => `Delete ${(model.team(id) || { name: "this team" }).name}?`,
    render: (s, id) => {
      const t = model.team(id);
      if (!t) return ui.empty("This team is gone.");
      const others = model.teamPeople(t).length - 1;
      const shared = model.projects(t.id).length;
      return ui.confirm({ text: `${others ? `${folk(others)} ${others === 1 ? "loses" : "lose"}` : "Nobody loses"} the access they had through this team${shared ? ` to ${ui.plural(shared, "project")}` : ""}. Your projects, and anyone you invited by email, stay as they are.`, button: "Delete team", act: "team-delete", data: { id } });
    },
  });
  VC.on("team-delete", (el) => {
    const t = model.team(el.dataset.id);
    if (!t) return;
    model.deleteTeam(t.id);
    VC.closeDialog();
    VC.toast(`Deleted ${t.name}`);
  });
  VC.dialog("leave-team", {
    title: (s, id) => `Leave ${(model.team(id) || { name: "this team" }).name}?`,
    render: (s, id) => {
      const t = model.team(id);
      if (!t) return ui.empty("This team is gone.");
      const shared = model.projects(t.id).length;
      return ui.confirm({ text: `You lose ${shared ? `the ${ui.plural(shared, "project")}` : "anything"} shared with you through this team. Projects shared with you by email stay. ${model.person(t.owner).name} can add you again.`, button: "Leave team", act: "team-leave", data: { id } });
    },
  });
  VC.on("team-leave", (el) => {
    const t = model.team(el.dataset.id);
    if (!t) return;
    model.leaveTeam(t.id);
    if (VC.state.ui.team === t.id) VC.state.ui.team = null;
    VC.closeDialog();
    VC.toast(`You left ${t.name}`);
  });
  const handOver = (arg) => {
    const [id, email] = String(arg || "").split("|");
    const t = model.team(id);
    const to = t && VC.state.people.find((p) => p.email === email);
    return t && to ? { t, to } : null;
  };
  VC.dialog("team-owner", {
    title: "Make owner",
    render: (s, arg) => {
      const hit = handOver(arg);
      if (!hit) return ui.empty("This person is no longer in the team.");
      return ui.confirm({ text: `${hit.to.name} becomes the owner of ${hit.t.name} and can rename it, add and remove people, and delete it. You stay in the team.`, button: `Make ${hit.to.name.split(" ")[0]} the owner`, kind: "primary", act: "team-owner", data: { arg } });
    },
  });
  VC.on("team-owner", (el) => {
    const hit = handOver(el.dataset.arg);
    if (!hit) return;
    model.transferTeam(hit.t.id, hit.to.email);
    VC.closeDialog();
    VC.toast(`${hit.to.name} now owns ${hit.t.name}`);
  });

  /* Settings. */
  const setting = (label, note, control) => `<li class="setting"><span class="stack tight grow"><span>${esc(label)}</span>${note ? `<span class="small quiet">${esc(note)}</span>` : ""}</span>${control}</li>`;
  VC.screen("settings", {
    shell: "app", title: "Settings",
    render: (s) => {
      const a = view();
      const here = devices(s);
      const others = here.filter((d) => !d.here);
      const reads = VC.parts.staffReads(s);
      const key = s.me.passkey;
      return `<div class="page narrow"><h1>Settings</h1>
        <ul class="card flush list">
          ${setting("Theme", "", ui.seg("ui.theme", [["system", "System"], ["light", "Light"], ["dark", "Dark"]], { act: "set-theme", label: "Theme" }))}
          <li>${ui.toggle({ id: "advanced-switch", label: "Advanced mode", note: "Shows the rules behind each story and technical detail of your app. Most people never need it.", act: "advanced-set", on: model.advanced() })}</li>
        </ul>
        <section class="stack" aria-label="Signing in"><h2>Signing in</h2>
          <ul class="card flush list">
            ${setting(s.me.email, "You sign in with GitHub, Google, a passkey or a link sent to this address.", "")}
            ${setting("Passkey", key ? "Added on this device." : "Sign in with your fingerprint or face instead of a link.", key ? ui.btn("Remove", "passkey-remove", { size: "sm", label: "Remove the passkey" }) : ui.btn("Add a passkey", "passkey-add", { size: "sm" }))}
            ${here.map((d) => setting(d.name, `${d.app} · ${d.here ? "signed in now" : `last used ${d.seen}`}`, d.here ? "" : ui.btn("Sign out", "device-out", { size: "sm", label: `Sign out on ${d.name}`, data: { id: d.id } }))).join("")}
            ${others.length > 1 ? `<li>${ui.btn("Sign out everywhere else", "devices-out", { size: "sm" })}</li>` : ""}
          </ul></section>
        <section class="stack" aria-label="Your work"><h2>Your work</h2>
          <ul class="card flush list">
            ${setting("Download a copy", "The design and stories of every project you own.", ui.btn("Download", "copy-download", { size: "sm", icon: "download", label: "Download a copy" }))}
            ${setting("Who has opened your records", reads ? "Each time, with who, when and why." : "Nobody at slop.tech has.", `<a class="normal" href="#privacy" data-go="privacy">What we keep</a>`)}
          </ul>${reads}</section>
        <div class="row wrap">${ui.btn("Sign out", "sign-out", { icon: "signout" })}${ui.btn("Delete account", "open-dialog", { kind: "ghost danger", data: { name: "delete-account" } })}</div>
      </div>`;
    },
  });
  VC.on("advanced-set", (el) => {
    model.setAdvanced(el.checked);
    VC.toast(el.checked ? "Advanced mode is on. Stories and App now show more" : "Advanced mode is off");
  });
  VC.on("passkey-add", () => { model.setPasskey(true); VC.toast("Passkey added. You can sign in with it on this device"); });
  VC.on("passkey-remove", () => { model.setPasskey(false); VC.toast("Passkey removed"); });
  VC.on("device-out", (el) => {
    const s = VC.state;
    const d = devices(s).find((x) => x.id === el.dataset.id);
    view().devices[s.meId] = devices(s).filter((x) => x.id !== el.dataset.id);
    if (d) VC.toast(`Signed out on ${d.name}`);
  });
  VC.on("devices-out", () => {
    const s = VC.state;
    view().devices[s.meId] = devices(s).filter((x) => x.here);
    VC.toast("Signed out everywhere else");
  });
  VC.dialog("delete-account", {
    title: "Delete your account?",
    render: (s) => {
      const stuck = s.teams.filter((t) => t.owner === s.meId && t.members.some((m) => !m.pending));
      if (stuck.length) {
        return `<div class="stack loose"><p>${esc(ui.list(stuck.map((t) => t.name)))} ${stuck.length === 1 ? "needs" : "need"} a new owner first, because other people are in ${stuck.length === 1 ? "it" : "them"}. In People, open a member's menu and choose Make owner, or delete the team.</p>
          <div class="row end">${ui.btn("Not now", "close-dialog", { kind: "ghost" })}${ui.btn("Open People", null, { go: "people", kind: "primary" })}</div></div>`;
      }
      const mine = s.projects.filter((p) => p.owner === s.meId);
      const live = published(s);
      const bought = mine.filter((p) => p.domain && p.domain.how === "bought").map((p) => p.domain.name);
      const facts = [
        `${mine.length ? `Your ${ui.plural(mine.length, "project")}, with every version and conversation,` : "Your account"} and everything we recorded ${mine.length ? "are" : "is"} deleted.`,
        live.length ? `${ui.list(live.map((p) => p.name))} ${live.length === 1 ? "stops" : "stop"} working.` : "",
        model.paid() ? "Your plan is cancelled." : "",
        bought.length ? `${ui.list(bought)} ${bought.length === 1 ? "stays" : "stay"} yours to move to another company.` : "",
        "This cannot be undone. Signing in again later starts a new, empty account.",
      ].filter(Boolean);
      return `<div class="stack loose"><ul class="facts">${facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
        <div class="row end wrap">${ui.btn("Keep my account", "close-dialog", { kind: "ghost" })}${mine.length ? ui.btn("Download a copy", "copy-download", { icon: "download" }) : ""}${ui.btn("Delete my account", "account-delete", { kind: "destructive" })}</div></div>`;
    },
  });
  VC.on("account-delete", () => {
    const s = VC.state;
    const a = view();
    a.devices[s.meId] = [DEVICES[0]];
    s.ui.wantPlan = null;
    model.deleteAccount();
    VC.toast("Your account is deleted");
    VC.go("home");
  });

  /* Help. */
  const ANSWERS = [
    ["call", "What is a credit?", () => "$1 is one credit of face value. Paid subscriptions, proration and top-ups include 1.5 credits per dollar. Generation uses actual Surplus buyer cost × 2.5, including failed and stopped attempts. Compute uses provider cost × 1.80 on every operating system. External GitHub Actions and generation with your own key have no Slop charge. This prototype shows illustrative usage receipts."],
    ["out", "What happens when my credits run out?", () => `Paid work stops until credits renew on ${model.renewsOn()}. Everything you made stays open, shareable and downloadable, and existing artifacts remain available. Purchased credits carry over.`],
    ["change", "How do I change one part of my design?", () => "On Design, switch to Comment, click the part and say what you want. Your comments wait in the chat until you press Send. To fix a word or remove something, choose Edit text or Delete: both are instant and free."],
    ["story", "What is a story?", () => "A story is one thing a person does in your app, written as steps. Change a story and the design follows. Delete something from the design and the step that needed it goes too."],
    ["undo", "Can I get back something I changed?", () => "Yes. Undo at the top of a project takes back the last change, to the design and its stories together. Version history, in the project's menu, lists every change and can bring any of them back."],
    ["see", "Who can see my project?", () => "Only you, until you press Share. People you invite can look and comment for free, for as long as you like. To change the design themselves they need their own paid plan."],
    ["app", "How does my design become a real app?", () => "On a paid plan, open App and press Create app. Building takes a while, so you can close the tab: we email you when the preview is ready. Publish puts it at its own address."],
    ["domain", "Can my app have its own domain?", () => "Yes, on a paid plan. On App, open Domain and connect one you own or buy one there. A domain you buy is yours, and you can move it to another company at any time."],
    ["cancel", "How do I cancel?", () => "In Plan and billing, press Cancel plan and confirm. Your plan runs to the end of the month you paid for, and nothing you made is deleted."],
  ];
  VC.screen("help", {
    shell: "app", title: "Help",
    render: (s) => {
      const a = view();
      return `<div class="page narrow"><h1>Help</h1>
        <div class="card flush faq">${ANSWERS.map(([id, q, answer]) => ui.disclosure(`help-${id}`, esc(q), `<p>${esc(answer())}</p>`)).join("")}</div>
        <section class="card stack" aria-label="Ask a person"><h2>Ask a person</h2>
          ${a.helpSent ? `<p role="status">Thanks. A person will reply to ${esc(s.me.email)} within one working day.</p><div class="row">${ui.btn("Write another", "help-again")}</div>`
    : `<form class="stack" data-submit="help-send" novalidate><label class="sr" for="help-text">Your question</label><textarea class="textarea" id="help-text" data-model="ui.account.help" placeholder="What are you trying to do?"${a.helpError ? ' aria-invalid="true"' : ""}>${esc(a.help)}</textarea>
            ${a.helpError ? problem("Write a few words first.") : ""}
            <div class="row between wrap"><span class="small quiet">We reply to ${esc(s.me.email)} within one working day.</span>${ui.btn("Send", null, { submit: true, icon: "send" })}</div></form>`}
        </section>
        <p class="small quiet"><a href="#privacy" data-go="privacy">What we keep about your work</a></p>
      </div>`;
    },
  });
  VC.on("help-send", () => {
    const a = view();
    a.helpError = !a.help.trim();
    if (a.helpError) { VC.state.ui.focus = "help-text"; return; }
    Object.assign(a, { help: "", helpSent: true });
  });
  VC.on("help-again", () => { view().helpSent = false; VC.state.ui.focus = "help-text"; });

  /* The stand-ins for Stripe's two pages. Nothing is typed into them and nothing is charged. */
  const payPage = (back, backLabel, body, wide) => `<main class="pay"><div class="pay-box${wide ? " wide" : ""}">
      <a class="row tight small pay-back" href="#${back}" data-go="${back}">${ui.icon("back", 14)}<span>${esc(backLabel)}</span></a>
      ${body}
      <p class="tiny quiet pay-note">This page stands in for Stripe's. Nothing is charged in the prototype.</p></div></main>`;
  const nothing = (title, text, action) => `<div class="card stack"><h1>${esc(title)}</h1><p class="quiet">${esc(text)}</p><div class="row">${action}</div></div>`;
  const order = (s, r) => {
    if (r.params.for === "credits") return { kind: "credits", back: "billing", name: "30 credits", cents: 2000, per: "one time", what: "30 credits for $20, including the 50% purchase bonus. Added to your existing balance.", after: "Purchased credits carry over. Your plan and renewal date stay the same.", data: { for: "credits" } };
    if (r.params.for === "domain") {
      const p = VC.project();
      const hit = model.searchDomains(r.params.name || "").find((x) => x.name === r.params.name && x.free);
      return p && hit ? { kind: "domain", back: "project/app/domain", name: hit.name, cents: hit.cents, per: "a year", what: `A domain for ${p.name}. It is yours, and you can move it to another company at any time.`, after: `Renews at cost price on this day each year. We remind you 30 days and 7 days before, and you can switch renewal off.`, data: { for: "domain", name: hit.name } } : null;
    }
    const plan = planBy(r.params.plan);
    return plan && plan.price ? { kind: "plan", back: s.ui.back || "billing", plan, name: plan.name, cents: plan.price * 100, per: "a month", what: `${count(plan.credits)} credits each month, Normal and High, app builds, publishing and your own domain.`, after: `Next payment on ${inAMonth()}, then each month until you cancel. Cancelling takes two clicks in Plan and billing.`, data: { for: "plan", plan: plan.id } } : null;
  };
  VC.screen("checkout", {
    shell: "bare", title: "Payment",
    enter: () => { view().declined = false; },
    render: (s, r) => {
      const a = view();
      const o = order(s, r);
      if (!s.signedIn) return payPage("home", "Back to slop.tech", nothing("Sign in first", "Sign in, then choose your plan.", ui.btn("Sign in", null, { go: "signin", kind: "primary" })));
      if (!o) return payPage(r.params.for === "domain" ? "project/app/domain" : "billing", "Back", nothing("Nothing to pay for", r.params.for === "domain" ? "That domain can't be bought. Search for another." : "Choose a plan first.", ui.btn(r.params.for === "domain" ? "Back to Domain" : "See plans", null, { go: r.params.for === "domain" ? "project/app/domain" : "billing", kind: "primary" })));
      if (o.kind === "plan" && model.paid()) return payPage("billing", "Back", nothing("You already have a plan", `You're on ${called(model.planOf())}. A move to another plan happens on the billing page.`, ui.btn("Open the billing page", null, { go: `portal?plan=${o.plan.id}`, kind: "primary" })));
      return payPage(o.back, "Back", `<div class="card stack loose">
          <div class="stack tight"><span class="row tight small quiet">${ui.icon("cloud", 16)}<span>Pay slop.tech</span></span>
            <h1 class="${o.kind === "plan" ? "sr" : "pay-name"}">${esc(o.kind === "plan" ? `The ${price(o.plan)} plan` : o.name)}</h1>
            <p class="row base"><span class="huge">${ui.usd(o.cents)}</span><span class="quiet">${o.per}</span></p>
            <p class="quiet">${esc(o.what)}</p></div>
          <dl class="pay-rows"><div><dt>Email</dt><dd class="clip">${esc(s.me.email)}</dd></div><div><dt>Card</dt><dd>${esc(s.me.plan.card)}</dd></div></dl>
          ${a.declined ? `<div class="well row top notice" role="alert">${ui.dot("fail", "Declined")}<span class="grow">Your card was declined, and nothing was charged. Try again, or go back and nothing changes.</span></div>` : ""}
          <div class="stack tight">${ui.btn(`Pay ${ui.usd(o.cents)}`, "checkout-pay", { kind: "primary", size: "lg", data: o.data })}
            <p class="small quiet">${esc(o.after)}</p></div>
        </div>`);
    },
  });
  VC.on("checkout-pay", (el) => {
    const s = VC.state;
    const a = view();
    const o = order(s, { params: el.dataset });
    if (!o) return;
    if (a.decline) { Object.assign(a, { decline: false, declined: true }); return; }
    a.declined = false;
    if (o.kind === "credits") {
      model.topUp();
      VC.toast("Added 30 credits");
    } else if (o.kind === "domain") {
      model.buyDomain(VC.project().id, o.name);
      VC.toast(`${o.name} is yours. Setting it up now`);
    } else {
      model.choosePlan(o.plan.id);
      if (!model.sizeAllowed(s.ui.size)) s.ui.size = "normal";
      VC.toast(`You're on ${called(o.plan)}, with ${model.creditsLeft()} credits`);
    }
    VC.go(o.back);
  });

  VC.screen("portal", {
    shell: "bare", title: "Card and receipts",
    render: (s, r) => {
      if (!s.signedIn) return payPage("home", "Back to slop.tech", nothing("Sign in first", "Sign in to see your card and receipts.", ui.btn("Sign in", null, { go: "signin", kind: "primary" })));
      const { plan: sub } = s.me;
      const plan = model.planOf();
      if (!plan.price) return payPage("billing", "Back to slop.tech", nothing("Nothing to pay yet", "You're on Free, so there is no card and there are no receipts.", ui.btn("See plans", null, { go: "billing", kind: "primary" })));
      const on = model.renewsOn();
      const next = sub.next && planBy(sub.next);
      const to = planBy(r.params.plan);
      const move = to && to.price && to.id !== plan.id && to.id !== sub.next ? to : null;
      const up = move && move.price > plan.price;
      const moving = move ? `<section class="card stack" aria-label="Change plan"><h2>Move to ${esc(called(move))}?</h2>
          <p>${up ? `It starts today: ${model.creditWords(model.planQuote(move.id).units)} added, and ${ui.usd(model.planQuote(move.id).cents)} charged to your ${esc(sub.card)} for the rest of this billing period. Your remaining credits stay available.` : `It starts on ${on}, when the month you paid for ends. Until then you keep ${called(plan)} and its credits. From then it is ${ui.usd(move.price * 100)} and ${count(move.credits)} credits a month.`}</p>
          <div class="row end">${ui.btn("Not now", null, { go: "portal", kind: "ghost" })}${ui.btn(`Move to ${price(move)}`, "portal-move", { kind: "primary", data: { plan: move.id } })}</div></section>`
        : "";
      const others = PLANS.filter((p) => p.price && p.id !== plan.id);
      return payPage("billing", "Back to slop.tech", `<h1>Card and receipts</h1>${moving}
        <section class="stack" aria-label="Plan"><h2>Plan</h2><ul class="card flush list">
          <li><span class="stack tight grow"><span>${esc(plan.name)}</span><span class="small quiet">${next ? (next.price ? `Moves to ${called(next)} on ${on}` : `Ends on ${on}`) : `Next payment ${ui.usd(plan.price * 100)} on ${on}`}</span></span>${mark("check", "Your plan")}</li>
          ${move ? "" : others.map((p) => `<li><span class="stack tight grow"><span>${esc(p.name)}</span><span class="small quiet">${count(p.credits)} credits a month</span></span>${p.id === sub.next ? `<span class="small quiet nowrap">Starts ${on}</span>` : ui.btn(`Move to ${price(p)}`, null, { go: `portal?plan=${p.id}`, size: "sm" })}</li>`).join("")}
        </ul></section>
        <section class="stack" aria-label="Card"><h2>Card</h2><ul class="card flush list">
          <li><span class="stack tight grow"><span>${esc(sub.card)}</span>${sub.payFailed ? `<span class="small tone-fail">The last payment didn't go through.</span>` : ""}</span>${ui.btn("Use another card", "portal-card", { size: "sm" })}</li>
        </ul></section>
        <section class="stack" aria-label="Receipts"><h2>Receipts</h2>
          ${sub.receipts.length ? receipts(sub) : `<p class="quiet">No payments yet.</p>`}
        </section>`, true);
    },
  });
  VC.on("portal-move", (el) => {
    const to = planBy(el.dataset.plan);
    const up = to.price > model.planOf().price;
    model.choosePlan(to.id);
    if (up) VC.toast(`You're on ${called(to)}, with ${model.creditsLeft()} credits left`);
    else VC.toast(`You move to ${called(to)} on ${model.renewsOn()}`, { act: "plan-keep", label: "Keep my plan" });
    VC.go("billing");
  });
  VC.on("portal-card", () => {
    const failed = VC.state.me.plan.payFailed;
    const card = model.swapCard();
    VC.toast(failed ? `Now paying with ${card}. The payment went through` : `Now paying with ${card}`);
  });

  VC.afterRender(() => { drawn = 0; });

  VC.demo("no-calls", () => "Use up all my credits", (s) => s.signedIn && model.creditsLeft() > 0, (s) => { s.me.plan.units = 0; VC.toast("No credits left"); });
  VC.demo("pay-decline", () => "The next payment is declined", (s, at) => at === "checkout" && !view().decline, () => { view().decline = true; VC.toast("The next payment will be declined"); });
  VC.demo("pay-fail", (s) => (s.me.plan.payFailed ? "The monthly payment goes through" : "The monthly payment fails"), (s, at) => s.signedIn && model.paid() && (at === "billing" || at === "portal"), (s) => { s.me.plan.payFailed = !s.me.plan.payFailed; });
})();
