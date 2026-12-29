(() => {
  const { ui, esc } = VC;
  VC.css(`
.team-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 0.75rem; padding: 0.75rem 1rem; border-top: 1px solid var(--border); }
.team-row:first-child { border-top: 0; }
.team-role { display: inline-flex; align-items: center; gap: 0.25rem; }
.team-entry { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 0.125rem 1rem; padding: 0.75rem 1rem; border-top: 1px solid var(--border); overflow-wrap: anywhere; }
.team-entry:first-child { border-top: 0; }
.team-roles .way { align-items: flex-start; flex-wrap: nowrap; }
.team-roles .way > .stack { flex: 1 1 auto; min-width: 0; }
.team-members { padding: 0; }
`);

  Object.assign(VC_SEED.ui, { invite: { email: "", role: "Developer" }, auditKind: "all", teamTab: "members", orgDraft: "" });

  const CHANNELS = { web: "Browser", push: "Push notification", email: "Email", telegram: "Telegram", agent: "Agent", cli: "CLI", guest: "Guest", staff: "Staff", system: "System", store: "Store" };
  const channelOf = (value) => value === "phone" ? "push" : Object.hasOwn(CHANNELS, value) ? value : undefined;
  const MANAGERS = ["Owner", "Admin"];
  const KINDS = [["all", "All activity"], ["members", "Members"], ["accountDeleted", "Deleted their account"], ["organization", "Organization"], ["projects_create", "Created a project"], ["chat_startThread", "Started a thread"], ["approvals", "Approvals"], ["shipping", "Shipping"], ["money", "Money"], ["staff", "Staff"]];
  const ACTIVITY_LIMIT = 50;
  const INVITE_MIN = 7 * 1440;
  const MEMBERS = /^(Invited |Cancelled the invite |Changed .+'s role |Removed [A-Z][a-z]+ [A-Z]|Left |Deleted the account )/;
  const kindOf = (r) => r.eventKind ?? (r.channel === "staff" ? "staff"
    : /^Renamed the organization /.test(r.what) ? "organization"
    : r.icon === "receipt" ? "money"
      : r.icon === "team" || MEMBERS.test(r.what) ? "members"
        : ["ship", "undo", "db", "link"].includes(r.icon) || /^(Set|Removed) [A-Z0-9_]+ (for|from|in) /.test(r.what) ? "shipping"
          : r.icon === "shield" ? "approvals" : "other");
  VC.activityStamp = (minutesAgo = 0) => ({ eventId: crypto.randomUUID(), occurredAt: Date.now() - minutesAgo * 60_000 });
  for (const workspace of [VC_SEED, ...VC_SEED.orgs]) {
    const deployments = workspace.projects.flatMap((p) => VC.records(p.id, workspace).deploys);
    for (const row of [...workspace.audit, ...deployments]) Object.assign(row, VC.activityStamp(row.minutesAgo));
  }
  const record = (s, now = Date.now(), limit = ACTIVITY_LIMIT) => {
    const since = new Date(now);
    if (since.getUTCMonth() === 1 && since.getUTCDate() === 29) since.setUTCHours(0, 0, 0, 0);
    since.setUTCFullYear(since.getUTCFullYear() - 1);
    const deploys = (s.projects ?? []).flatMap((p) => VC.records(p.id, s).deploys.map((d) => ({
      icon: "ship", what: `Deployed ${d.v} of ${p.name}: ${d.what}`, by: d.by, channel: d.channel, eventId: d.eventId, occurredAt: d.occurredAt, project: p.id,
    })));
    return [...(s.audit ?? []), ...deploys].filter((r) => r.occurredAt >= since.getTime() && r.occurredAt <= now)
      .sort((a, b) => b.occurredAt - a.occurredAt).slice(0, limit)
      .map((r) => ({ ...r, channel: channelOf(r.channel), minutesAgo: Math.floor((now - r.occurredAt) / 60_000) }));
  };
  VC.record = record;
  const note = (s, icon, what) => s.audit.unshift({ icon, what, by: s.me.name, channel: "web", ...VC.activityStamp() });

  const BUILDERS = ["Owner", "Admin", "Developer"];
  const seatPrice = (s) => ui.dollars(s.plans.find((p) => p.id === "builder").price * 100);
  const memberRoles = (s) => s.roles.filter(([r]) => r !== "Reviewer" && (r !== "Owner" || mine(s) === "Owner"));
  const outranks = (s, role) => role === "Owner" && mine(s) !== "Owner";
  const member = (s, email) => s.team.find((m) => m.email === email);
  const mine = (s) => (member(s, s.me.email) || {}).role;
  const manages = (s) => MANAGERS.includes(mine(s)) && !s.org.suspended;
  const owns = (s) => mine(s) === "Owner" && !s.org.suspended;
  const lastOwner = (s, m) => m.role === "Owner" && !m.pending && s.team.filter((x) => x.role === "Owner" && !x.pending).length === 1;
  VC.rosterChanged = (s) => { s.billing.rosterRevision = (s.billing.rosterRevision || 0) + 1; };
  const needsOwner = (s) => `${s.org.name} needs another owner first`;
  const RANK = { Owner: 0, Admin: 1, Developer: 2, Billing: 3 };
  const sorted = (s) => [...s.team].sort((a, b) => (a.pending ? 1 : 0) - (b.pending ? 1 : 0) || RANK[a.role] - RANK[b.role]);
  /* What removing a member ends: their running agent sessions, the awake machines of threads on their own agent logins, and their cloud boxes. */
  const ends = (s, m) => {
    const theirs = (id) => (VC.account(id) || {}).owner === m.email;
    const machines = s.projects.flatMap((p) => {
      const r = VC.records(p.id);
      return r.containers.filter((c) => c.state !== "hibernated" && r.threads.some((t) => t.id === c.thread && theirs(t.account)));
    }).length;
    const sessions = s.projects.flatMap((p) => VC.records(p.id).threads.filter((t) => t.by === m.email && t.state === "working")).length;
    return { sessions, machines, boxes: s.accounts.filter((a) => a.where === "box" && a.owner === m.email).length };
  };
  const LOGINS = [["box", "cloud-box login"], ["key", "API key"], ["metered", "pay as you go"]];
  const loginsOf = (s, m) => s.accounts.filter((a) => a.owner === m.email && LOGINS.some(([where]) => where === a.where));
  const loginList = (s, m, only = LOGINS.map(([where]) => where)) => {
    const words = LOGINS.filter(([where]) => only.includes(where)).map(([where, word]) => [loginsOf(s, m).filter((a) => a.where === where).length, word]).filter(([n]) => n)
      .map(([n, word]) => (word === "pay as you go" ? word : ui.plural(n, word)));
    return words.length ? `${words.slice(0, -1).join(", ")}${words.length > 1 ? " and " : ""}${words[words.length - 1]}` : "";
  };
  const loginWords = (s, m, only = LOGINS.map(([where]) => where)) => {
    const n = loginsOf(s, m).filter((a) => only.includes(a.where)).length;
    return n ? `${loginList(s, m, only)} ${n === 1 ? "is" : "are"} deleted` : "";
  };
  const dropLogins = (s, m) => {
    const gone = loginsOf(s, m).map((a) => a.id);
    s.accounts = s.accounts.filter((a) => !gone.includes(a.id));
    s.failover.order = s.failover.order.filter((id) => s.accounts.some((a) => a.id === id));
    s.inbox.filter((i) => !i.done && i.kind === "switch" && (gone.includes(i.from) || gone.includes(i.to))).forEach((i) => {
      i.done = true;
      const p = s.projects.find((x) => x.id === i.project);
      if (p) p.waiting = Math.max(0, p.waiting - 1);
    });
  };
  const purgeDay = (s) => new Date(2026, 11, s.billing.day + 30).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

  const roleAction = (s) => ({ story: 'spec/identity/index.md, "Story: Work as a team"', quint: owns(s) ? "changeRole" : "adminChangeRole" });
  const roleMenu = (s, m) => {
    const me = m.email === s.me.email;
    const manage = manages(s) && !outranks(s, m.role);
    const leave = me && !lastOwner(s, m);
    if (!manage && !leave) return `<span class="small quiet">${esc(m.role)}</span>`;
    const out = m.pending ? manage && "Cancel invite" : me ? leave && "Leave team" : manage && !lastOwner(s, m) && "Remove from team";
    const items = [
      ...(manage && !m.pending ? memberRoles(s).map(([r, what]) => ({ label: r, sub: what, act: "set-role", data: { ...roleAction(s), email: m.email, role: r }, current: m.role === r })) : []),
      manage && !m.pending && out && "sep",
      out && { label: out, act: "ask-remove", data: { email: m.email }, danger: true },
    ];
    return ui.menu(`role-${m.email}`, { kind: "btn ghost sm team-role", label: `${m.name}, ${m.role}`, button: `<span>${esc(m.role)}</span>${ui.icon("down", 14)}`, items });
  };

  const memberRow = (s, m) => `<div class="team-row">${ui.avatar(m.pending ? m.email : m.name, "lg")}
      <div class="stack tight"><strong class="clip">${esc(m.pending ? m.email : m.name)}</strong><span class="small quiet clip">${m.pending ? `Invited · expires in ${ui.plural(Math.max(1, Math.ceil((INVITE_MIN - (m.invitedMin || 0)) / 1440)), "day")}` : esc(m.email)}</span></div>
      ${roleMenu(s, m)}</div>`;

  const members = (s) => {
    const people = s.team.filter((m) => !m.pending).length;
    return `<div class="row"><h2 class="grow clip">${esc(s.org.name)}</h2>${owns(s) ? ui.btn("Rename", "open-rename-org", { kind: "ghost", size: "sm", icon: "pencil" }) : ""}</div>
      <div class="row between"><span>${ui.plural(people, "member")}</span>${manages(s) ? ui.btn("Invite", "open-invite", { kind: "primary", icon: "plus" }) : s.org.suspended ? ui.readOnly() : ""}</div>
      ${ui.generation(s)}
      <section class="card team-members" aria-label="Members">${sorted(s).map((m) => memberRow(s, m)).join("")}</section>
      ${owns(s) ? `<div style="margin-top:1.5rem">${ui.btn("Close organization", "open-delete-org", { kind: "ghost danger", icon: "trash" })}</div>` : ""}`;
  };

  const activity = (s) => {
    const now = Date.now();
    const retained = record(s, now, Infinity);
    const matches = (r) => s.ui.auditKind === "all" || kindOf(r) === s.ui.auditKind;
    const shown = retained.slice(0, ACTIVITY_LIMIT).filter(matches);
    const rows = retained.filter(matches).map((r) => ({
      event_id: r.eventId, event_kind: kindOf(r), actor: r.channel === "staff" ? "Slop staff" : r.by, project_id: r.project ?? "",
      channel: r.channel, summary: r.what, occurred_at: new Date(r.occurredAt).toISOString(),
    }));
    const download = rows.length
      ? `<a class="btn sm" download="${esc(s.org.slug)}-activity.json" href="data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(rows, null, 2))}">Export activity</a>`
      : ui.btn("Export activity", null, { size: "sm", disabled: true });
    return `<div class="row between wrap"><label><span class="sr">Show</span><select class="select" id="team-kind" data-model="ui.auditKind" data-model-live style="width:auto">${KINDS.map(([k, label]) => `<option value="${k}"${k === s.ui.auditKind ? " selected" : ""}>${label}</option>`).join("")}</select></label>${download}</div>
      <p class="small quiet">Showing the ${ACTIVITY_LIMIT} most recent events. Export includes all matching events from the past 12 months.</p>
      <section class="card flush" aria-label="Activity">${rows.slice(0, shown.length).map((r, index) => {
        const by = r.channel === "staff" ? r.actor : `${r.actor} · ${CHANNELS[r.channel] ?? "Channel unavailable"}`;
        return `<div class="team-entry"><span>${esc(r.summary)}</span><span class="num small quiet">${ui.ago(shown[index].minutesAgo)}</span><span class="small quiet">${esc(by)}${r.project_id ? ` · ${esc(r.project_id)}` : ""}</span></div>`;
      }).join("") || `<div class="team-entry quiet">Nothing yet</div>`}</section>`;
  };

  VC.screen("team", {
    shell: "app", title: "Team",
    enter: (s, r) => { s.ui.teamTab = r.seg === "activity" ? "activity" : "members"; },
    render: (s) => {
      const audit = s.me.signedIn && MANAGERS.includes(VC.role());
      const tab = audit && s.ui.teamTab === "activity" ? "activity" : "members";
      return `<div class="page narrow">
        ${audit ? `<div><div class="seg" role="group" aria-label="Team">${[["members", "Members"], ["activity", "Activity"]].map(([id, label]) => `<button type="button" data-go="team/${id}" aria-pressed="${tab === id}">${label}</button>`).join("")}</div></div>` : ""}
        <div class="stack loose">${tab === "activity" ? activity(s) : members(s)}</div>
      </div>`;
    },
  });

  VC.on("set-role", (el) => {
    const s = VC.state;
    const m = member(s, el.dataset.email);
    const role = el.dataset.role;
    if (!m || m.role === role || !manages(s) || outranks(s, m.role) || outranks(s, role)) return;
    if (lastOwner(s, m)) { VC.toast(needsOwner(s)); return; }
    const stops = !m.pending && BUILDERS.includes(m.role) && !BUILDERS.includes(role);
    if (stops && !el.dataset.confirmed) { Object.assign(s.ui, { dialog: "change-role", dialogArg: m.email, roleTo: role }); return; }
    if (!BUILDERS.includes(m.role) && BUILDERS.includes(role)) m.seat = crypto.randomUUID();
    if (stops) delete m.seat;
    m.role = role;
    VC.rosterChanged(s);
    if (stops) {
      if (VC.orphan) VC.orphan(s, m, "role");
      dropLogins(s, m);
      s.ui.dialog = null;
    }
    note(s, "team", `Changed ${m.pending ? m.email : m.name}'s role to ${role}`);
    VC.toast(`${m.pending ? m.email : m.name} is now ${role}`);
  });

  VC.dialog("change-role", {
    get title() { const s = VC.state; const m = member(s, s.ui.dialogArg); return m ? `Make ${m.name} ${s.ui.roleTo}` : "Change role"; },
    render: (s) => {
      const m = member(s, s.ui.dialogArg);
      if (!m) return "";
      const threads = s.projects.flatMap((p) => VC.records(p.id).threads.filter((t) => t.by === m.email && ["working", "waiting"].includes(t.state))).length;
      const parts = [threads && `${ui.plural(threads, "thread")} ${threads === 1 ? "waits" : "wait"} for a builder`, loginWords(s, m)].filter(Boolean);
      const text = `${m.name} no longer builds in ${s.org.name}.${parts.length ? ` ${parts.join("; ").replace(/^./, (x) => x.toUpperCase())}.` : ""} Their work so far is kept.`;
      return ui.consequence({ text, button: `Make ${s.ui.roleTo}`, act: "set-role", data: { ...roleAction(s), email: m.email, role: s.ui.roleTo, confirmed: "1" } });
    },
  });

  VC.on("ask-remove", (el) => {
    const s = VC.state;
    const m = member(s, el.dataset.email);
    if (!m || (m.email !== s.me.email && (!manages(s) || outranks(s, m.role)))) return;
    if (lastOwner(s, m)) { VC.toast(needsOwner(s)); return; }
    if (m.pending) {
      s.team = s.team.filter((x) => x !== m);
      note(s, "team", `Cancelled the invite to ${m.email}`);
      VC.toast(`Invite to ${m.email} cancelled`);
      return;
    }
    s.ui.dialog = "remove-member";
    s.ui.dialogArg = m.email;
  });

  VC.dialog("remove-member", {
    get title() { const s = VC.state; const m = member(s, s.ui.dialogArg); return !m ? "Remove" : m.email === s.me.email ? `Leave ${s.org.name}` : `Remove ${m.name}`; },
    render: (s) => {
      const m = member(s, s.ui.dialogArg);
      if (!m) return "";
      const e = ends(s, m);
      const me = m.email === s.me.email;
      const ended = [[e.sessions, "agent session"], [e.machines, "machine"], [e.boxes, "cloud box"]].filter(([n]) => n).map(([n, word]) => ui.plural(n, word));
      const seat = VC.covered(s, m) && VC.may("usage") ? " This paid seat stops renewing at the next billing date." : "";
      const keys = loginWords(s, m, ["key", "metered"]);
      const text = `${me ? "You lose" : `${m.name} loses`} access to ${s.org.name} now.${ended.length ? ` ${ended.join(", ")} end${ended.length === 1 && !/s$/.test(ended[0]) ? "s" : ""}.` : ""}${keys ? ` ${keys.replace(/^./, (x) => x.toUpperCase())}.` : ""}${seat}`;
      return ui.consequence({ text, button: me ? "Leave" : "Remove", act: "remove-member", data: { email: m.email } });
    },
  });

  VC.removeSeat = (s, m) => {
    s.team = s.team.filter((x) => x !== m);
    VC.rosterChanged(s);
    if (VC.orphan) VC.orphan(s, m);
    dropLogins(s, m);
    s.inbox.filter((i) => !i.done && i.approve && i.by === m.email).forEach((i) => {
      Object.assign(i, { done: true, expired: true });
      s.audit.unshift({ icon: "shield", what: `Expired: ${i.title}`, by: "slop.tech", channel: "system", ...VC.activityStamp() });
    });
  };
  VC.on("remove-member", (el) => {
    const s = VC.state;
    const m = member(s, el.dataset.email);
    if (!m) return;
    const me = m.email === s.me.email;
    VC.removeSeat(s, m);
    note(s, "team", me ? `Left ${s.org.name}` : `Removed ${m.name}`);
    s.ui.dialog = null;
    VC.toast(me ? `You left ${s.org.name}` : `Removed ${m.name}`);
    if (!me) return;
    const left = s.org.name;
    const next = (s.orgs || []).find((o) => !o.org.deleted && o.team.some((x) => x.email === s.me.email && !x.pending));
    if (!next) return VC.signOut();
    VC.switchOrg(next.org.name);
    s.orgs = s.orgs.filter((o) => o.org.name !== left);
    VC.go("projects");
  });

  VC.on("open-invite", () => { VC.state.ui.invite = { email: "", role: "Developer" }; VC.state.ui.dialog = "invite"; });
  VC.dialog("invite", {
    get title() { return `Invite to ${VC.state.org.name}`; },
    render: (s) => `<form class="stack loose" data-submit="invite" novalidate>
        <label class="field"><span>Email</span><input class="input" id="team-invite-email" type="email" data-model="ui.invite.email" value="${esc(s.ui.invite.email)}" autocomplete="off"></label>
        <div class="ways team-roles" role="radiogroup" aria-label="Role">${memberRoles(s).map(([r, what]) => `<button type="button" role="radio" class="way" aria-checked="${s.ui.invite.role === r}" data-act="set" data-path="ui.invite.role" data-value="${r}"><span class="way-radio" aria-hidden="true"></span><span class="stack tight"><strong>${r}</strong><span class="small quiet">${esc(what)}</span></span></button>`).join("")}</div>
        <div class="row end"><span class="num small quiet grow">${!BUILDERS.includes(s.ui.invite.role) ? "Free" : s.billing.workspace || !s.billing.term ? "All builders included in the workspace plan. No added seat charge." : `${seatPrice(s)} a month after joining. Generation starts after an Owner or Billing member approves the price and Stripe confirms payment.`}</span>${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}<button type="submit" class="btn primary">${ui.icon("send")}<span>Send invite</span></button></div>
      </form>`,
  });
  VC.on("invite", () => {
    const s = VC.state;
    const email = s.ui.invite.email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) { VC.toast("Enter an email address"); return; }
    if (!manages(s) || outranks(s, s.ui.invite.role)) return;
    if (member(s, email)) { VC.toast(`${email} is already on the team`); return; }
    s.team.push({ name: email, email, role: s.ui.invite.role, lastMin: 0, pending: true, invitedMin: 0, by: s.me.name, invite: `i-${s.team.length + 1}-${email.split("@")[0]}` });
    s.ui.dialog = null;
    note(s, "team", `Invited ${email} as ${s.ui.invite.role}`);
    VC.toast(`Invited ${email} as ${s.ui.invite.role}`);
  });

  VC.on("open-delete-org", () => { VC.state.ui.orgDraft = ""; VC.state.ui.dialog = "delete-org"; });
  VC.dialog("delete-org", {
    get title() { return `Close ${VC.state.org.name}`; },
    render: (s) => {
      const machines = s.projects.flatMap((p) => VC.records(p.id).containers).filter((c) => c.state === "busy" || c.state === "ready").length;
      const live = s.projects.filter((p) => VC.records(p.id).envs.some((e) => e.id === "production")).length;
      const text = `${ui.plural(s.projects.length, "project")} and ${ui.plural(machines, "machine")} stop now, and ${ui.plural(live, "app")} go${live === 1 ? "es" : ""} offline. Everything is kept 30 days, then deleted on ${purgeDay(s)}.`;
      const { amount, held } = VC.refundable(s);
      const back = held ? "Refunds are on hold until the domain order is settled." : "The final invoice shows the refund status after deletion.";
      const ok = s.ui.orgDraft.trim() === s.org.name;
      return `<form class="stack loose" data-submit="delete-org" data-story='spec/identity/index.md, "Story: Close the organization"'>
        <p>${esc(text)}</p>
        <p data-story='spec/billing/index.md, "Story: Never be surprised by a bill"'>Refundable cash now <strong data-tick="refundable">${ui.usd(amount)}</strong>. ${back}</p>
        <label class="field"><span>Type ${esc(s.org.name)}</span><input class="input" id="team-delete-org" data-model="ui.orgDraft" data-model-live value="${esc(s.ui.orgDraft)}" autocomplete="off" spellcheck="false"></label>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ok ? `<button type="submit" class="btn destructive" data-story='spec/identity/index.md, "Story: Close the organization"' data-quint="closeOrganization">Close organization</button>` : ""}</div>
      </form>`;
    },
  });
  VC.on("delete-org", (el) => {
    const s = VC.state;
    if (!owns(s)) return;
    if (s.ui.orgDraft.trim() !== s.org.name) { VC.toast(`Type ${s.org.name} to close it`); return; }
    const name = s.org.name;
    if (VC.ask("deletes", "delete-org", el.dataset, { title: `Close ${name}`, verb: "Close organization" })) return;
    s.ui.orgDraft = "";
    VC.halt(s, "Stopped: organization closed");
    s.inbox.forEach((i) => { i.done = true; });
    s.deleted.push(...s.projects.map((p) => ({ ...p, running: 0, waiting: 0, daysLeft: 30 })));
    s.org.deleted = { daysLeft: 30, projects: s.projects.map((p) => p.id) };
    s.projects = [];
    s.ui.dialog = null;
    const next = s.orgs.find((o) => !o.org.deleted);
    VC.toast(`${name} closed. Restore it within 30 days`);
    if (!next) return VC.signOut();
    VC.switchOrg(next.org.name);
    VC.go("projects");
  });

  VC.on("open-rename-org", () => { VC.state.ui.orgName = VC.state.org.name; VC.state.ui.dialog = "rename-org"; });
  VC.dialog("rename-org", {
    title: "Rename organization",
    render: (s) => `<form class="stack loose" data-submit="rename-org"><label class="field"><span>Name</span><input class="input" id="team-org-name" data-model="ui.orgName" value="${esc(s.ui.orgName)}" autocomplete="off"></label>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}<button type="submit" class="btn primary">Save</button></div></form>`,
  });
  VC.on("rename-org", () => {
    const s = VC.state;
    const name = s.ui.orgName.trim();
    if (!owns(s)) return;
    if (!name) { VC.toast("Name the organization"); return; }
    if (name === s.org.name) { s.ui.dialog = null; return; }
    if (s.orgs.some((o) => o.org.name === name)) { VC.toast(`${name} is taken`); return; }
    s.org.name = name;
    s.ui.dialog = null;
    note(s, "team", `Renamed the organization to ${name}`);
    VC.toast(`Renamed to ${name}`);
  });
})();
