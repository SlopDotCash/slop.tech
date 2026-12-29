(() => {
  const { ui, esc } = VC;
  Object.assign(VC_SEED.ui, { inviteDoor: null, signinEmail: "", signinMode: "in", startDone: null, deviceDone: null, deviceCode: "", deviceNote: null });
  const PROVIDERS = ["GitHub", "Google"];
  const VOUCHED = "theo.park@example.com";
  /* Invite links (#signin?invite=<id>): i1 is live; any other id has been cancelled or has expired. */
  const INVITES = { i1: { by: "Mara Okafor", org: "Tidewater Studio", role: "Developer", name: "Theo Park", email: VOUCHED } };
  const ENDED = { by: "Mara Okafor", org: "Tidewater Studio" };

  VC.css(`
.public-body > .page.signin { max-width: 24rem; gap: 2rem; padding-top: clamp(1rem, 6vw, 4rem); }
.public-body > .page.signin.device { max-width: 28rem; }
.public-body > .page.start { max-width: 36rem; gap: 2rem; padding-top: clamp(1rem, 5vw, 3rem); }
.signin-providers { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(0, 1fr); gap: 0.5rem; }
.signin-ids { display: flex; flex-direction: column; gap: 1rem; }
.signin-ids .btn.lg { width: 100%; justify-content: center; }
.signin-email { display: flex; gap: 0.5rem; }
.signin-email .input { flex: 1; min-width: 0; }
.device-card { display: flex; flex-direction: column; gap: 1.5rem; padding: 1.5rem; }
.device-code { font: 500 clamp(1.75rem, 8vw, 2.5rem)/1 var(--mono); letter-spacing: 0.04em; text-align: center; }
.start-done { display: flex; align-items: center; gap: 0.5rem; }
.start textarea { min-height: 5.5rem; font-size: 1rem; }
`);

  const route = () => VC.route();
  VC.signinPath = (mode, offer = VC.signinOffer?.()) => `signin?${new URLSearchParams({ mode, ...offer })}`;

  const ids = (s, act, passkey) => `<div class="signin-ids">
      ${passkey ? `<button type="button" class="btn primary lg" data-act="${passkey === true ? act : passkey}" data-how="a passkey">${ui.icon("key")}<span>Sign in with passkey</span></button>` : ""}
      <div class="signin-providers">${PROVIDERS.map((p) => ui.btn(p, act, { data: { how: p } })).join("")}</div>
      <form class="signin-email" data-submit="signin-email"><label class="sr" for="signin-email">Email</label><input class="input" type="email" id="signin-email" data-model="ui.signinEmail" value="${esc(s.ui.signinEmail)}" placeholder="you@example.com" autocomplete="email"><button type="submit" class="btn">Email me a link</button></form>
    </div>`;
  const sent = (s, act) => `<div class="stack" data-email-act="${act}"><strong>Check your email</strong><span class="small quiet clip">${esc(s.ui.signinEmail)}</span>
      <span class="small quiet">Only the latest link works. Use it once within 15 minutes.</span>
      <div class="row">${ui.btn("Back", "set", { kind: "ghost", data: { path: "ui.signinStep", value: "choose" } })}</div></div>`;
  const doors = (s, act, passkey) => (s.ui.signinStep === "sent" ? sent(s, act) : ids(s, act, passkey));

  const lapsed = (s, p) => !p.pair && p.code === s.connect.code && VC.codeLapsed();
  const device = (s, r) => {
    const p = r.params;
    const slot = s.ui.connect[p.key || "connect"] || {};
    const harness = s.vendors[p.agent || slot.vendor || "claude"].harness;
    const computer = p.device || (s.bridges.find((b) => b.id === slot.bridge) || { name: "MacBook Air" }).name;
    if (s.ui.deviceDone !== p.code && lapsed(s, p)) return `<div class="page signin device"><h1>Confirm sign-in</h1><div class="row">${ui.dot("off", "expired")}<span>This code expired. Run the command in your terminal again</span></div></div>`;
    if (!s.me.signedIn) {
      return `<div class="page signin device"><h1>Confirm sign-in</h1>
        <div class="card device-card"><p><strong>${esc(harness)} on ${esc(computer)}</strong> wants to sign in</p><div class="device-code">${esc(p.code)}</div></div>
        ${doors(s, "signin-device-join", "signin-back")}
        <p class="small quiet">New here? Continuing creates your account. ${VC.free.terms}</p></div>`;
    }
    if (s.ui.deviceDone === p.code) return `<div class="page signin device"><h1>Confirm sign-in</h1><div class="row">${ui.dot("ok", "approved")}<span>You can go back to your terminal.</span></div></div>`;
    const asks = p.pair ? `<strong>${esc(p.pair)}</strong> wants to run ${esc(harness)} for <strong class="nowrap">${esc(s.me.name)}</strong>`
      : `<strong>${esc(harness)} on ${esc(computer)}</strong> wants to sign in as <strong class="nowrap">${esc(s.me.name)}</strong>`;
    const vendor = Object.keys(s.vendors).find((id) => s.vendors[id].harness === harness);
    const data = { code: p.code, back: p.back, pair: p.pair, key: p.key, vendor, computer };
    return `<div class="page signin device"><h1>Confirm sign-in</h1>
      <div class="card device-card"><div class="stack tight"><p>${asks}</p>${p.pair || p.key ? "" : `<span class="small quiet">Also runs threads on ${esc(computer)}</span>`}</div><div class="device-code">${esc(p.code)}</div>
        <div class="row end">${ui.btn("Cancel", "device-cancel", { kind: "ghost", data: { back: p.back } })}${ui.btn(p.pair ? `Pair ${p.pair}` : `Sign in ${harness}`, "device-approve", { kind: "primary", data })}</div></div>
    </div>`;
  };

  const typed = (s) => {
    const note = s.ui.deviceNote;
    return `<div class="page signin device"><h1>Enter the code</h1>
      <form class="card device-card" data-submit="device-enter"><label class="field"><span>The code your terminal shows</span><input class="input mono" id="device-code" data-model="ui.deviceCode" value="${esc(s.ui.deviceCode || "")}" placeholder="XXXX-XXXX" maxlength="9" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false"${note ? ' aria-invalid="true" aria-describedby="device-note"' : ""}></label>
        ${note ? `<span class="small tone-fail" id="device-note" role="alert">${esc(note)}</span>` : ""}
        <div class="row end"><button type="submit" class="btn primary">Continue</button></div></form></div>`;
  };
  VC.on("device-enter", () => {
    const s = VC.state;
    const raw = (s.ui.deviceCode || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
    const code = `${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
    s.ui.deviceCode = raw.length > 4 ? code : raw;
    s.ui.deviceNote = (code === s.connect.code && !VC.codeLapsed()) || code === s.connect.boxCode ? null : "That code is wrong or expired. Run the command again.";
    if (s.ui.deviceNote) { s.ui.focus = "device-code"; return; }
    s.ui.deviceCode = "";
    const { back, key } = route().params;
    VC.go(`signin?code=${code}${back ? `&back=${back}` : ""}${key ? `&key=${key}` : ""}`);
  });

  /* The invitee signs in with any door, then joins in the invited role. */
  const pendingInvite = (s, id) => {
    const org = [s, ...s.orgs].find((o) => o.team.some((m) => m.pending && m.invite === id));
    const m = org && org.team.find((x) => x.pending && x.invite === id);
    return m && { by: m.by || "An owner", org: org.org.name, role: m.role, name: m.email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()), email: m.email };
  };
  VC.inviteOf = (s, id) => {
    const invite = INVITES[id] || pendingInvite(s, id);
    return s.me.deleted && invite?.email === s.me.email ? null : invite;
  };
  const invite = (s, id) => {
    const inv = VC.inviteOf(s, id);
    if (!inv) {
      return `<div class="page signin"><h1>Join ${esc(ENDED.org)}</h1><p>This invite has ended. Ask ${esc(ENDED.by)} for a new one.</p></div>`;
    }
    const how = !s.me.signedIn && s.ui.inviteDoor && s.ui.inviteDoor.id === id ? s.ui.inviteDoor.how : null;
    const door = s.me.signedIn ? `Signed in as ${esc(s.me.email)}` : how ? `Signed in as ${esc(inv.email)} with ${esc(how)} · <button type="button" class="plain link" data-act="set" data-path="ui.inviteDoor" data-value="">Not you?</button>` : null;
    const member = s.me.signedIn && [s, ...s.orgs].some((o) => o.org.name === inv.org && !o.org.deleted && o.team.some((m) => m.email === s.me.email && !m.pending));
    if (member) return `<div class="page signin"><h1>You're already in ${esc(inv.org)}</h1>${ui.btn(`Open ${inv.org}`, "org-open", { kind: "primary", data: { name: inv.org } })}</div>`;
    if (s.me.signedIn && inv.email.toLowerCase() !== s.me.email.toLowerCase()) return `<div class="page signin"><h1>Sign in with the invited email</h1>${ui.btn("Sign out", "account-sign-out")}</div>`;
    return `<div class="page signin"><h1>Join ${esc(inv.org)}</h1>
      <p>${esc(inv.by)} invited you to <strong>${esc(inv.org)}</strong> as ${esc(inv.role)}</p>
      ${door ? `<div class="stack"><div class="row">${ui.dot("ok", "signed in")}<span class="small">${door}</span></div>${ui.btn("Join", "invite-join", { kind: "primary", data: { id } })}</div>` : doors(s, "invite-door", true)}
    </div>`;
  };
  VC.on("invite-door", (el) => {
    const s = VC.state;
    s.ui.signinStep = "choose";
    s.ui.inviteDoor = { id: route().params.invite, how: el.dataset.how };
  });
  VC.on("invite-join", (el) => {
    const s = VC.state;
    const inv = VC.inviteOf(s, el.dataset.id);
    if (!inv || (s.me.signedIn && inv.email.toLowerCase() !== s.me.email.toLowerCase())) return;
    const who = s.me.signedIn ? { name: s.me.name, email: s.me.email } : { name: inv.name, email: inv.email };
    if (!s.me.signedIn) s.me = { ...who, signedIn: true, staff: false };
    if (s.org.name !== inv.org && s.orgs.some((o) => o.org.name === inv.org)) VC.switchOrg(inv.org);
    s.team = s.team.filter((m) => !(m.pending && m.email === inv.email));
    if (!s.team.some((m) => m.email === who.email)) {
      s.team.push({ name: who.name, email: who.email, role: inv.role, seat: crypto.randomUUID(), lastMin: 0 });
      VC.rosterChanged(s);
      s.audit.unshift({ icon: "team", what: `Accepted the invite as ${inv.role}`, by: who.name, channel: "web", ...VC.activityStamp() });
    }
    s.ui.inviteDoor = null;
    VC.toast(`Joined ${inv.org} as ${inv.role}`);
    VC.go("projects");
  });

  const joinDeal = (s) => {
    const key = s.ui.joinKey;
    if (!key) return `<div class="stack tight">${ui.dealKey({ id: "signin-key", model: "ui.keyDraft", act: "redeem-key" })}${s.ui.keyNote && s.ui.dealOpen === "signin-key" ? `<span class="small tone-fail" role="alert">${esc(s.ui.keyNote)}</span>` : ""}</div>`;
    return `<div class="row small">${ui.dot("ok", "example deal key applied")}<span class="grow">Example · <strong class="mono">${esc(key.code || key.label)}</strong> <span class="quiet">${key.kind === "unlimited" ? `no plan fee, no markup, ${ui.usd(key.capCents)} of usage a month` : `${key.percent}% off the plan and the markup`}</span></span>${ui.btn("", "remove-key", { kind: "ghost icon sm", icon: "x", label: "Remove the deal key" })}</div>`;
  };

  VC.screen("signin", {
    shell: "public", title: "Sign in", ownPrimary: true,
    enter: (s, r) => {
      const mode = r.params.mode === "join" ? "join" : "in";
      if (mode !== s.ui.signinMode) s.ui.signinStep = "choose";
      s.ui.signinMode = mode;
      if (r.params.key && !s.me.signedIn && !s.ui.joinKey) Object.assign(s.ui, { keyDraft: r.params.key, dealOpen: "signin-key" });
    },
    render: (s) => {
      const r = route();
      if (r.params.code) return device(s, r);
      if (r.params.device) return typed(s);
      if (r.params.invite) return invite(s, r.params.invite);
      const join = s.ui.signinMode === "join";
      const prompt = s.ui.prompt.trim() ? s.ui.prompt : "";
      const atts = s.ui.promptAttachments || [];
      const offer = VC.signinOffer?.();
      return `<div class="page signin"><h1>${offer ? "Continue with " + esc(offer.plan) : join ? "Start free" : "Sign in"}</h1>
        ${offer ? `<div class="stack tight"><strong>${ui.usd(Studio.offerPrice(offer), 0)} / ${offer.cadence}</strong><p class="quiet">Review your plan before any payment.</p></div>` : ""}
        ${!offer && (prompt || atts.length) ? `<div class="msg me"><div class="body">${prompt ? `<span>${esc(prompt)}</span>` : ""}${ui.attachmentsList(atts)}</div></div>` : ""}
        ${join && !offer ? `<div class="stack tight small"><strong>${VC.free.terms}</strong><p class="quiet">Your first workspace includes ${ui.usd(TRIAL.cents, 0)} of extra usage. The trial ends after ${TRIAL.days} days or when that runs out. No card required.</p></div>` : ""}
        ${s.me.deleted && !join ? '<p role="status">Your account was deleted. All devices are signed out.</p>' : doors(s, join ? "signin-join" : "signin-back", !join)}
        ${join ? joinDeal(s) : s.ui.signinStep === "sent" ? "" : `<p class="small quiet">New here? <a href="#${VC.signinPath("join")}" data-go="${VC.signinPath("join")}" data-story='spec/identity/index.md, "Story: Sign in and stay signed in"' data-quint="signIn">Sign up</a></p>`}
      </div>`;
    },
  });

  const TRIAL = { cents: Studio.trialGrant, days: Studio.trialLength };
  const newOrg = (s, name, me, trial, k = null) => {
    const b = s.billing;
    const entry = (what) => ({ icon: "receipt", what, by: me.name, channel: "web", ...VC.activityStamp() });
    return {
      org: { name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), plan: trial ? "Trial" : "No plan yet" }, projects: [], deleted: [], here: null, records: {}, inbox: [], notices: [], ...VC.personal(s),
      team: [{ name: me.name, email: me.email, role: "Owner", seat: crypto.randomUUID(), lastMin: 0 }],
      audit: trial ? [...(k ? [entry(`Applied the deal key ${k.code} at sign-up: ${VC.keyTerms({ ...s, billing: b }, k)}`)] : []), entry("Started the trial")] : [],
      billing: { ...b, spentCents: 0, live: {}, liveSecs: {}, capCents: trial ? 5000 : 0, card: null, trial: trial ? { daysLeft: TRIAL.days, creditCents: TRIAL.cents } : null, stop: null, ledger: [],
        planCents: 0, planIncludedCents: 0, term: null, checkout: null, workspace: null, workspaceCheckout: null, planDeclined: false, trialCredit: 0, trialDaysLeft: 0, rosterRevision: 0,
        keyOff: { provider: 0, markup: 0 }, key: k,
        lines: b.lines.map((l) => ({ ...l, costCents: 0, markupCents: 0, roundingCents: 0, amount: 0, qty: l.own ? "" : `0 ${l.unit}` })), readings: [], earlier: [], daily: b.daily.map(() => 0), invoices: [], fixed: [] },
    };
  };
  /* A new person: whoever the confirmed address belongs to, with one organization of their own. */
  const join = (s, email) => {
    const staged = s.ui.joinKey;
    const offer = staged && VC.dealOffer(s, staged.code, { redeem: true });
    s.ui.joinKey = null;
    if (offer?.reason) {
      Object.assign(s.ui, { keyDraft: staged.code, dealOpen: "signin-key", keyNote: offer.reason });
      VC.toast(offer.reason);
      return false;
    }
    const name = email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    const me = { name, email, signedIn: true, staff: false };
    Object.assign(s, {
      me, orgs: [], bridges: [], github: { ...s.github, account: email.split("@")[0].replace(/[._]+/g, "-"), installed: false },
      prefs: { ...s.prefs, quiet: { on: false, from: "22:00", to: "07:00" }, urgent: { wallet: false, cap: false, approval: false, question: false }, phones: [], telegram: "", passkeys: [], sessions: [{ id: "s1", device: "This computer", app: "Chrome", icon: "desktop", lastMin: 0, here: true }] },
      ...newOrg(s, name, me, true, offer?.terms),
      accounts: [], failover: { order: [], lastSwitch: null },
    });
    s.prefs.channels.forEach((c) => { c.on = c.id === "email"; });
    s.ui.disconnectedAgent = true;
    s.ui.project = null;
    return true;
  };

  const resume = (el, purpose) => {
    const s = VC.state;
    if (s.me.deleted) return;
    const code = route().params.code;
    const offer = VC.signinOffer?.();
    s.me.signedIn = true;
    s.ui.signinStep = "choose";
    s.ui.joinKey = null;
    VC.toast(`Signed in with ${el.dataset.how}`);
    if (offer) return VC.openOffer(offer);
    if (code || !VC.chooseWorkspace(purpose)) return;
    const prompt = VC.may("build") && VC.keepHomeDraft();
    VC.go("projects");
    if (purpose === "build" && prompt) s.ui.dialog = "new-project";
  };
  VC.on("signin-back", (el) => resume(el, "open"));
  VC.on("signin-device-join", () => {
    const s = VC.state;
    if (!join(s, s.ui.signinStep === "sent" ? s.ui.signinEmail.trim() : VOUCHED)) return;
    s.ui.signinStep = "choose";
    VC.toast("Trial started");
  });
  VC.on("signin-join", (el) => {
    const s = VC.state;
    const email = s.ui.signinStep === "sent" ? s.ui.signinEmail.trim() : VOUCHED;
    if (!s.me.deleted && email.toLowerCase() === s.me.email.toLowerCase()) return resume(el, "build");
    const offer = VC.signinOffer?.();
    if (!join(s, email)) return;
    s.ui.signinStep = "choose";
    VC.keepHomeDraft();
    s.ui.startDone = null;
    VC.toast(`${email} confirmed. Trial started`);
    if (offer) return VC.openOffer(offer);
    VC.go("start");
    s.ui.dialog = "workspace-tour";
  });
  VC.dialog("workspace-tour", {
    title: "Your workspace", closeLabel: "Skip tour",
    render: () => `<div class="stack" data-story='spec/identity/index.md, "Story: Sign in and stay signed in"'>
      <p class="small quiet">Start with a brief or open a team project. To get back to your projects, open the project menu and choose Workspace.</p>
      <slop-studio class="stack" view="tour"></slop-studio>
      <div class="row end">${ui.btn("Done", "close-dialog", { kind: "primary" })}</div>
    </div>`,
  });
  VC.on("signin-email", () => {
    const s = VC.state;
    if (!/^\S+@\S+\.\S+$/.test(s.ui.signinEmail.trim())) { VC.toast("Type your email first"); return; }
    s.ui.signinStep = "sent";
  });
  VC.on("signin-mode", (el) => VC.go(VC.signinPath(el.dataset.mode === "join" ? "join" : "in")));

  /* One confirm for every device code: an agent signing in from a terminal, or a computer being paired to run an agent. */
  VC.on("device-approve", (el) => {
    const s = VC.state;
    const { code, back, pair, key, vendor, computer } = el.dataset;
    if (lapsed(s, { code, pair })) return;
    const slot = key && s.ui.connect[key];
    const before = location.hash;
    if (slot && VC.can(`connected-${key}`)) VC.act(`connected-${key}`, { vendor: slot.vendor, way: "local", device: computer });
    else if (!pair) {
      VC.harnessOn(s, vendor || "claude", computer);
      if (s.ui.connectStage === 1) s.ui.connectStage = 2;
    }
    if (!slot) VC.toast(pair ? `${pair} paired` : "Signed in. You can go back to your terminal");
    if (location.hash !== before) return;
    if (back) VC.go(back);
    else s.ui.deviceDone = code;
  });
  VC.on("device-cancel", (el) => {
    VC.toast("Sign-in cancelled");
    VC.go(el.dataset.back || "projects");
  });

  const SLOT = { vendor: "claude", way: "local", step: 1, box: 0, apiKey: "", limit: 25, bridge: null };
  const vendorIn = (s, text) => Object.keys(s.vendors).find((id) => new RegExp(`\\b(${s.vendors[id].name}|${s.vendors[id].harness})\\b`, "i").test(text));
  const pickVendor = (s, key, vendor) => {
    if (!vendor || !s.vendors[vendor]) return;
    s.ui.connect[key] = { ...SLOT, ...(s.ui.connect[key] || {}), vendor, step: 1, box: 0 };
  };

  const LABEL = { local: (v) => `${v.name} subscription`, box: (v) => `${v.name} subscription`, key: (v) => `${v.maker} API key`, metered: (v) => `${v.name} pay as you go` };
  const DEVICE = { box: "Cloud box", key: "Cloud machines", metered: "Cloud machines" };
  const addAccount = (s, d) => {
    const v = s.vendors[d.vendor];
    let device = DEVICE[d.way];
    if (d.way === "local") {
      s.ui.disconnectedAgent = false;
      const own = s.bridges.filter((b) => b.owner === s.me.email);
      const bridge = own.find((b) => b.id === d.bridge || (d.device && b.name === d.device)) || (!d.device && own.find((b) => b.online)) || s.bridges[s.bridges.push({ id: `b${s.bridges.length + 1}`, name: d.device || "MacBook Air", os: "macOS", owner: s.me.email, online: true, lastSeenMin: 0 }) - 1];
      device = bridge.name;
    }
    const metered = d.way === "key" || d.way === "metered";
    const found = s.accounts.find((a) => a.owner === s.me.email && a.vendor === d.vendor && a.where === d.way && a.device === device);
    const a = found || s.accounts[s.accounts.push({ id: `a${Math.max(0, ...s.accounts.map((x) => Number(x.id.slice(1)) || 0)) + 1}`, vendor: d.vendor, label: LABEL[d.way](v), where: d.way, device, owner: s.me.email,
      ...(metered ? { spentCents: 0, capCents: Number(d.limitCents) || 2500, windows: [], ...(d.key ? { last4: String(d.key).slice(-4) } : {}) } : { windows: [{ name: "Week", used: 0.05, resetsMin: 10080 }] }) }) - 1];
    if (!s.failover.order.includes(a.id)) s.failover.order.push(a.id);
    return a;
  };
  VC.harnessOn = (s, vendor, computer) => addAccount(s, { vendor, way: "local", device: computer || "MacBook Air" });

  VC.on("connected-start", (el, ev, d) => {
    const s = VC.state;
    const a = addAccount(s, d || el.dataset);
    VC.toast(`${s.vendors[a.vendor].harness} connected`);
    s.ui.connect.start = { ...s.ui.connect.start, step: 1, box: 0, apiKey: "" };
    s.ui.startDone = { vendor: a.vendor, where: a.device };
    VC.go("start");
  });
  VC.on("start-create", () => {
    const s = VC.state;
    const before = s.projects.length;
    Object.assign(s.ui.newProject, { start: "browser", from: "prompt", repo: null });
    VC.act("create-project");
    if (s.projects.length > before) s.ui.startDone = null;
  });

  const composer = () => ui.composer({ id: "start-prompt", model: "ui.newProject.prompt", tier: "ui.newProject.tier", attachments: "ui.newProject.attachments", attachmentError: "ui.newProject.attachmentError", label: "What do you want to build?", placeholder: "A booking page for my yoga studio with class passes", verb: "Start", submit: "start-create" });

  VC.screen("start", {
    shell: "public", title: "Start a project",
    ownPrimary: true,
    enter: (s, r) => {
      if (!s.me.signedIn) { s.ui.signinMode = "join"; history.replaceState(null, "", "#signin?mode=join"); return; }
      pickVendor(s, "start", r.params.agent || vendorIn(s, s.ui.newProject.prompt || ""));
    },
    render: (s) => {
      const done = s.ui.startDone;
      const prompt = s.ui.newProject.prompt.trim() ? s.ui.newProject.prompt : "";
      const atts = s.ui.newProject.attachments || [];
      const agentPath = `start?agent=${s.ui.connect.start?.vendor || "claude"}`;
      if (route().params.step === "project") {
        return `<div class="page start"><h1>What do you want to build?</h1>
          ${composer()}
          <button type="button" class="plain link" data-go="${agentPath}">Connect your coding agent instead</button>
        </div>`;
      }
      if (done) {
        return `<div class="page start"><h1>What do you want to build?</h1>
          <div class="start-done small">${ui.dot("ok", "connected")}<span>${esc(s.vendors[done.vendor].harness)}${done.where ? ` · ${esc(done.where)}` : ""}</span></div>
          ${ui.projectFrom ? ui.projectFrom(s, composer()) : composer()}
        </div>`;
      }
      const ready = Boolean(prompt || atts.length);
      const connect = !ready || route().params.agent;
      return `<div class="page start" data-story='spec/projects/index.md, "Story: Start a project from a prompt"' data-quint="create">
        <h1>${connect ? "Connect your agent" : `Start in ${esc(s.org.name)}`}</h1>
        ${ready ? `<div class="msg me"><div class="body">${prompt ? `<span>${esc(prompt)}</span>` : ""}${ui.attachmentsList(atts)}</div></div>` : ""}
        ${connect ? ui.connectAgent(s, "start") : ""}
        <div class="row wrap">
          ${ready ? `${ui.modelPicker("ui.newProject.tier")}<button type="button" class="btn primary" data-act="start-create">Start in browser</button>` : ""}
          <button type="button" class="btn" data-go="start?step=project">${ready ? "Edit brief" : "Start a project here"}</button>
          ${connect ? "" : `<button type="button" class="plain link" data-go="${agentPath}">Connect your agent</button>`}
        </div>
      </div>`;
    },
  });

  /* A person in several organizations moves between them; projects, the meter, Billing and Team follow. */
  const accountLink = () => VC.accountSignIn ? '<a class="link" href="#prefs/sign-in" data-go="prefs/sign-in">Your account</a>' : "";
  VC.dialog("orgs", {
    title: "Organizations",
    render: (s) => {
      const offer = s.ui.dialogArg?.offer;
      const memberships = offer ? VC.billingWorkspaces() : VC.memberships();
      const orgs = memberships.filter((o) => !o.org.deleted).map((o) => ({
        ...o.org, here: o === s, projects: o.projects.length, spent: VC.MAY.usage.includes(VC.role(o)) && o.billing.spentCents,
      }));
      const closed = memberships.filter((o) => o.org.deleted && VC.role(o) === "Owner");
      return `<div class="stack">${offer ? `<p>Choose a workspace for ${esc(offer.plan)}.</p>` : ""}<div class="card flush list">${orgs.map((o) => `<button type="button" data-act="org-open" data-name="${esc(o.name)}" aria-label="${esc(o.name)}"${o.here ? ' aria-current="true"' : ""}>
          ${ui.dot(o.here ? "ok" : "off", o.here ? "open" : "")}<span class="stack tight grow"><strong class="clip">${esc(o.name)}</strong><span class="small quiet">${esc(o.plan)}, ${ui.plural(o.projects, "project")}</span></span>${o.spent === false ? "" : ui.money(o.spent)}</button>`).join("")}
          ${closed.map((o) => `<div>${ui.dot("off", "closed")}<span class="stack tight grow"><strong class="clip">${esc(o.org.name)}</strong><span class="small quiet">Closed · ${ui.plural(o.org.deleted.daysLeft, "day")} left</span></span>${ui.btn("Restore", "org-restore", { size: "sm", data: { name: o.org.name } })}</div>`).join("")}</div>
        ${ui.btn("New organization", "org-new", { kind: "ghost", icon: "plus" })}${s.me.signedIn && !VC.memberships().length ? accountLink() : ""}</div>`;
    },
  });
  VC.on("org-open", (el) => {
    const s = VC.state;
    if (s.ui.dialog === "orgs" && s.ui.dialogArg?.offer) return VC.openOffer(s.ui.dialogArg.offer, el.dataset.name);
    const o = VC.memberships().find((x) => !x.org.deleted && x.org.name === el.dataset.name);
    if (!o) return;
    s.ui.dialog = null;
    if (o !== s) { VC.switchOrg(o.org.name); VC.toast(`Now in ${s.org.name}`); }
    VC.go("projects");
  });
  VC.on("org-restore", (el) => {
    const s = VC.state;
    const o = VC.memberships().find((x) => x.org.name === el.dataset.name && x.org.deleted);
    if (!o || VC.role(o) !== "Owner") return;
    const ids = o.org.deleted.projects || [];
    o.projects = o.deleted.filter((p) => ids.includes(p.id)).map(({ daysLeft, ...p }) => p);
    o.deleted = o.deleted.filter((p) => !ids.includes(p.id));
    delete o.org.deleted;
    if (o !== s) VC.switchOrg(o.org.name);
    else s.ui.project = s.projects.length ? s.projects[0].id : null;
    s.ui.dialog = null;
    VC.toast(`${s.org.name} restored`);
    VC.go("projects");
  });
  VC.screen("closed", {
    shell: "public", title: "Organizations closed",
    render: (s) => {
      const memberships = VC.memberships();
      const create = ui.btn("New organization", "org-new", { kind: "ghost", icon: "plus" });
      if ((!memberships.length || VC.route().name === "prefs") && VC.accountSignIn) return `<div class="page narrow prefs"><h1>Your account</h1><section>${VC.accountSignIn(s)}${memberships.length ? '<a class="link" href="#closed" data-go="closed">Closed · Review</a>' : create}</section></div>`;
      const list = memberships.filter((o) => o.org.deleted);
      return `<div class="page signin"><h1>Your organizations are closed</h1>
        <div class="card flush list">${list.map((o) => `<div>${ui.dot("off", "closed")}<span class="stack tight grow"><strong class="clip">${esc(o.org.name)}</strong><span class="small quiet">Closed · ${ui.plural(o.org.deleted.daysLeft, "day")} left</span></span>${VC.role(o) === "Owner" ? ui.btn("Restore", "org-restore", { size: "sm", data: { name: o.org.name } }) : ""}</div>`).join("")}</div>
        <div class="row wrap">${create}${accountLink()}${ui.btn("Sign out", "account-sign-out", { kind: "ghost" })}</div></div>`;
    },
  });
  const taken = (s, n) => n === s.org.name || s.orgs.some((o) => o.org.name === n);
  VC.on("org-new", () => {
    const s = VC.state;
    let name = `${s.me.name.split(" ")[0]}'s organization`;
    for (let i = 2; taken(s, name); i += 1) name = `${s.me.name.split(" ")[0]}'s organization ${i}`;
    const dialogArg = s.ui.dialog === "orgs" || !VC.memberships().length ? s.ui.dialogArg : null;
    Object.assign(s.ui, { orgName: name, dialog: "new-org", dialogArg, focus: "org-new-name" });
  });
  VC.dialog("new-org", {
    title: "New organization",
    render: (s) => `<form class="stack loose" data-submit="org-create">
        ${s.ui.dialogArg?.offer ? `<p>Create a workspace to review ${esc(s.ui.dialogArg.offer.plan)} pricing.</p>` : ""}
        <label class="field"><span>Name</span><input class="input" id="org-new-name" data-model="ui.orgName" value="${esc(s.ui.orgName || "")}" autocomplete="off"></label>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}<button type="submit" class="btn primary">Create</button></div></form>`,
  });
  VC.on("org-create", () => {
    const s = VC.state;
    const name = (s.ui.orgName || "").trim();
    if (!name) { VC.toast("Name the organization"); return; }
    if (taken(s, name)) { VC.toast(`${name} is taken`); return; }
    s.orgs.push(newOrg(s, name, s.me, false));
    VC.switchOrg(name);
    if (s.ui.dialogArg?.offer) return VC.openOffer(s.ui.dialogArg.offer, name);
    if (s.ui.dialogArg === "home-draft") VC.keepHomeDraft();
    s.ui.dialogArg = null;
    VC.toast(`${name} created. Add a card to start building`);
    VC.go("projects");
  });
})();
