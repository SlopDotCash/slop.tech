/*
  Public pages, signed out or in: Home, Pricing, Sign in, Privacy. The public shell (core.js) draws the Privacy link under each. PRD: Product map, Identity, Sharing and teams 8 and 9, Plans, Privacy and records.
    #home     one prompt box. Start keeps the prompt in state.ui.prompt through sign-in; an example fills the box.
    #pricing  the plans (VC.parts.planCards from account.js).
              Signed in it has the slim top bar, and a way back to the project the person came from (state.ui.back).
    #signin   GitHub, Google or a link by email. Once a passkey was added in Settings on this device, "Sign in with a passkey" comes first. ?with=github|google stands in for the provider's own account page;
              ?step=sent is "Check your email" (the email is in state.outbox, opened from the Demo tray); ?link=<id> is that link, good once for 15 minutes;
              ?invite=<id> says who invited the person and to what, and opens it once they are signed in with the invited address.
    #privacy  what is recorded, where it travels, who can read it, how to delete it.
  View state: state.ui.public = { email, problem, sent, links: [{ id, email, invite, state: "sent" | "used" | "expired", at }], bad }.
*/
(() => {
  const { ui, esc } = VC;
  const m = VC.model;
  const LINK_MINUTES = 15;
  const view = () => (VC.state.ui.public ||= { email: "", problem: "", sent: null, links: [], bad: null, filled: null });

  const sample = (theme, name, title, lede, verb, items) => ({
    theme, stories: [],
    screens: [{ id: "home", name: "Home", html: `<header class="a-bar"><span class="a-brand">${esc(name)}</span></header><section class="a-hero"><div class="a-col"><h1>${esc(title)}</h1><p>${esc(lede)}</p><div class="a-row"><span class="a-btn">${esc(verb)}</span></div></div><div class="a-photo"></div></section><section class="a-grid">${items.map((x) => `<article class="a-card"><div class="a-photo sm"></div><strong>${esc(x)}</strong><span>Find out more</span></article>`).join("")}</section>` }],
  });
  const EXAMPLES = [
    { prompt: "A booking page for my yoga studio, with class passes", doc: sample("sky", "Still Water Yoga", "Find your class", "See the week, pick a class and keep your place.", "Book a class", ["Morning flow", "Lunch stretch", "Evening calm"]) },
    { prompt: "A small shop that sells house plants and delivers them", doc: sample("plum", "Pocket Plants", "Small things, sent with care", "Choose what you like and we'll bring it to your door.", "Place an order", ["Monstera", "Fern", "String of pearls"]) },
    { prompt: "A page where people book a table at my restaurant", doc: sample("olive", "Harbour Table", "Dinner by the harbour", "Fresh fish, a wood fire, and a table with your name on it.", "Book a table", ["Tasting menu", "Chef's table", "Sunday lunch"]) },
  ];

  VC.screen("home", {
    shell: "public", title: "", ownPrimary: true,
    enter: (s) => { s.ui.homeDraft ??= s.ui.prompt; s.ui.prompt = ""; s.ui.wantPlan = null; },
    render: (s) => `<div class="page home">
        <section class="home-hero">
          <h1 class="display">What do you want to make?</h1>
          ${ui.composer({ id: "home-prompt", model: "ui.homeDraft", label: "What do you want to make?", placeholder: "Describe it in a sentence or two", verb: "Start", submit: "home-start", left: s.signedIn ? "" : '<span class="small quiet">Free trial. No card.</span>' })}
        </section>
        <ul class="home-examples" aria-label="Examples to start from">
          ${EXAMPLES.map((x, i) => `<li><button type="button" class="plain home-example" data-act="home-example" data-n="${i}">${ui.thumb(null, null, x.doc)}<span>${esc(x.prompt)}</span></button></li>`).join("")}
        </ul>
      </div>`,
  });
  VC.on("home-example", (el) => { Object.assign(VC.state.ui, { homeDraft: EXAMPLES[Number(el.dataset.n)].prompt, focus: "home-prompt" }); });
  VC.on("home-start", () => {
    const s = VC.state;
    if (!s.ui.homeDraft.trim()) { s.ui.focus = "home-prompt"; VC.toast("Describe what you want to make or choose an example."); return; }
    if (!s.signedIn) { s.ui.prompt = s.ui.homeDraft; VC.go("signin"); return; }
    if (!m.createProject({ prompt: s.ui.homeDraft })) { VC.toast(m.blocked()); return; }
    s.ui.homeDraft = "";
    VC.go("project/design");
  });

  const backTo = (s) => {
    const p = s.signedIn && s.ui.back && VC.project();
    return p ? `<a class="row tight small price-back" href="#${esc(s.ui.back)}" data-go="${esc(s.ui.back)}">${ui.icon("back", 14)}<span>Back to ${esc(p.name)}</span></a>` : "";
  };
  const offers = m.OFFERS.filter((p) => p.points === (p.name === "Pro" ? 100 : 200));
  const offerText = (plan) => `${plan.name} · ${ui.usd(plan.price * 100)} a ${plan.cadence}`;
  VC.on("price-cadence", (el) => {
    const cadence = el.dataset.value;
    if (VC.state.ui.priceCadence === cadence) return;
    VC.state.ui.priceCadence = cadence;
    if (VC.route().params.plan) history.replaceState(null, "", "#pricing");
  });
  const pendingOffer = (s, id) => {
    const plan = s.signedIn && offers.find((p) => p.id === id && p.cadence === s.ui.priceCadence);
    if (!plan || plan.id === m.planOf().id || plan.id === s.me.plan.next) return "";
    return `<div class="card row wrap" role="status"><span class="grow">${esc(offerText(plan))}</span>${ui.btn("Continue to Stripe", null, { go: m.planRoute(id) })}</div>`;
  };
  VC.screen("pricing", {
    shell: "public", signedIn: "app", title: "Pricing", ownPrimary: (s) => s.signedIn,
    enter: (s, r) => {
      const chosen = offers.find((p) => p.id === (r.params.plan || s.ui.wantPlan));
      s.ui.priceCadence = chosen?.cadence || (s.signedIn && m.planOf().cadence) || "month";
      s.ui.wantPlan = null;
    },
    render: (s, r) => `<div class="page pricing" data-story='spec/web/index.md, "Story: Choose a plan and know what is left"' data-quint="choiceOn">
        <div class="stack tight">${backTo(s)}<div class="row between wrap">
          <h1 class="display">Pricing</h1>
          ${ui.seg("ui.priceCadence", [["month", "Monthly"], ["year", "Yearly"]], { label: "Billing interval", act: "price-cadence" })}
        </div></div>
        ${pendingOffer(s, r.params.plan)}
        ${VC.parts.planCards(s, offers.filter((p) => p.cadence === s.ui.priceCadence))}
      </div>`,
  });

  /* Privacy, in the PRD's words. */
  const HOPS = [["You", "write a message"], ["slop.tech", "keeps the record"], ["surplusintelligence.ai", "picks a trusted provider"], ["A model provider", "writes the answer"]];
  const privacy = (s) => [
    ["What we keep", "Every message you send to the model, the design and stories that went to the model with it, and everything the model sent back, with how long it took and what it used. The same for every call made while your app is being built. A record of each build and of how our own systems ran."],
    ["Why", "To explain a result when you ask why it came out as it did, to repair failures, to measure what a plan really costs, and to make slop.tech better."],
    ["Where it travels", "Each model request passes through surplusintelligence.ai, a marketplace that sends it on to a model provider. We use its trusted providers only, and ask for your content to be kept from whoever sells the capacity. We do not promise that no provider keeps anything: the marketplace does not offer that promise today.",
      `<ol class="privacy-hops" aria-label="Where a message travels">${HOPS.map(([who, what]) => `<li><strong>${esc(who)}</strong><span class="small quiet">${esc(what)}</span></li>`).join("")}</ol>`],
    ["When you ask for help", "Help emails your question and account address to help@slop.tech through Cloudflare. To prevent duplicate sends, a receipt keeps the submission ID, fingerprint and delivery state for 24 hours. Leave passwords and payment details out of your message."],
    ["Who can read it", "You read your own conversation and versions. Our staff read records only to help you, or to look into a failure or abuse. Each reading is itself recorded, and you can see the list in Settings. Records are never sold."],
    ["What is masked", "Anything that looks like a card number or a secret key is masked in the copy we store."],
    ["How long we keep it", "Records are kept while their project exists. Our own system records are kept for 30 days."],
    ["How to delete it", "Delete a project and its records go when its 30 days in Deleted end. Delete your account, in Settings, and all of them go.",
      s.signedIn ? `<p class="row wrap">${ui.btn("Projects", null, { go: "projects", size: "sm" })}${ui.btn("Settings", null, { go: "settings", size: "sm" })}</p>` : ""],
    ["What we never hold", "Card numbers stay with Stripe. There is no password: you sign in with GitHub, Google, a passkey or a link by email."],
  ];
  VC.screen("privacy", {
    shell: "public", title: "Privacy",
    render: (s) => `<div class="page narrow privacy">
        <h1 class="display">Privacy</h1>
        ${privacy(s).map(([head, text, extra]) => `<section class="stack"><h2>${esc(head)}</h2><p>${esc(text)}</p>${extra || ""}</section>`).join("")}
      </div>`,
  });

  /* Sign in. The first sign-in makes the account; a kept prompt becomes the first project; an invitation opens what was shared. */
  const PROVIDERS = {
    github: { name: "GitHub", size: 14, path: "M7 0C3.132 0 0 3.132 0 7a6.996 6.996 0 004.786 6.641c.35.062.482-.149.482-.332 0-.166-.01-.718-.01-1.304-1.758.324-2.213-.429-2.353-.823-.079-.2-.42-.822-.717-.988-.246-.132-.596-.455-.01-.464.552-.009.946.508 1.077.717.63 1.06 1.636.762 2.039.578.061-.455.245-.761.446-.936-1.558-.175-3.185-.779-3.185-3.457 0-.76.271-1.39.717-1.88-.07-.176-.314-.893.07-1.856 0 0 .587-.183 1.925.718a6.495 6.495 0 011.75-.236c.595 0 1.19.078 1.75.236 1.34-.91 1.926-.718 1.926-.718.385.963.14 1.68.07 1.855.446.49.717 1.111.717 1.881 0 2.687-1.636 3.282-3.194 3.457.254.218.473.638.473 1.295 0 .936-.009 1.688-.009 1.925 0 .184.131.402.481.332A7.012 7.012 0 0014 7c0-3.868-3.133-7-7-7z" },
    google: { name: "Google", size: 24, path: "M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81z" },
  };
  const mark = (name, size = 18) => {
    const icon = PROVIDERS[name];
    return `<svg width="${size}" height="${size}" viewBox="0 0 ${icon.size} ${icon.size}" fill="currentColor" aria-hidden="true"><path d="${icon.path}"/></svg>`;
  };
  const nameFrom = (email) => email.split("@")[0].split(/[._-]+/).filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ") || email;
  const here = (r, extra = {}) => { const q = new URLSearchParams({ ...(r.params.invite ? { invite: r.params.invite } : {}), ...extra }).toString(); return `signin${q ? `?${q}` : ""}`; };
  const works = (inv) => !!inv && !!inv.project && inv.project.deletedDays == null && inv.project.share[inv.part].on && inv.project.share[inv.part].people.some((x) => x.email === inv.email);
  const asked = (inv) => (inv.part === "app" ? `see the preview of ${inv.project.name}` : `${inv.role === "edit" ? "edit" : "view"} ${inv.project.name}`);
  const linkState = (l) => (l.state === "sent" && Date.now() - l.at > LINK_MINUTES * 60000 ? "expired" : l.state);

  const openInvite = (inv) => {
    const p = m.openProject(inv.project.id);
    VC.go(inv.part === "app" ? "shared/app" : p && m.canEdit(p) ? "project/design" : "shared/design");
  };
  const arrive = (email, name, inviteId) => {
    const s = VC.state;
    let first = null;
    if (s.people.some((x) => x.email === email)) {
      m.signIn(email);
      const prompt = s.ui.prompt.trim();
      s.ui.prompt = "";
      if (prompt) first = m.createProject({ prompt });
    } else first = m.signUp({ name: name || nameFrom(email), email });
    if (first) s.ui.homeDraft = "";
    Object.assign(view(), { email: "", problem: "", challengeFailed: false, sent: null, bad: null, filled: null });
    VC.toast(`Signed in as ${email}`);
    const inv = inviteId && m.invitation(inviteId);
    const want = offers.find((x) => x.id === s.ui.wantPlan);
    s.ui.wantPlan = null;
    if (inv && works(inv) && inv.email === email) openInvite(inv);
    else if (inv) VC.go(`signin?invite=${inviteId}`);
    else if (first) VC.go("project/design");
    else if (want) VC.go(`pricing?plan=${want.id}`);
    else VC.go("projects");
  };
  const sendLink = (email, invite) => {
    const v = view();
    const link = { id: `l${v.links.length + 1}`, email, invite: invite || null, state: "sent", at: Date.now() };
    v.links.push(link);
    v.sent = email;
    VC.state.outbox.unshift({ to: email, subject: "Your link to sign in to slop.tech", go: `signin?link=${link.id}` });
  };

  const card = (body) => `<div class="page signin">${body}</div>`;
  const inviteHead = (inv) => `<div class="stack signin-head">${ui.thumb(inv.project)}<h1>${esc(inv.from.name)} invited you to ${esc(asked(inv))}</h1></div>`;
  const doors = (s, r, inv) => {
    const v = view();
    const kept = s.ui.prompt.trim();
    const want = offers.find((x) => x.id === s.ui.wantPlan);
    const head = inv ? `${inviteHead(inv)}<p class="quiet">Sign in as ${esc(inv.email)} to open it. ${inv.role === "edit" ? "Looking and commenting are free; editing needs a plan of your own." : "Looking and commenting are free."}</p>`
      : kept ? `<div class="stack signin-head"><h1>Sign in to make it</h1><blockquote class="well signin-kept">${esc(kept)}</blockquote></div>`
      : want ? `<h1>Sign in</h1><p class="quiet">${esc(offerText(want))}</p><a href="#pricing" data-go="pricing">Back to Pricing</a>`
      : "<h1>Sign in</h1>";
    const keys = m.passkeys();
    return card(`${head}
      <div class="stack">
        ${!keys.length ? ui.btn("Sign in with a passkey", "signin-passkey", { size: "lg", icon: "key" }) : ""}
        ${keys.map((x) => `<button type="button" class="btn lg primary" data-act="signin-passkey" data-email="${esc(x.email)}">${ui.icon("key", 18)}<span>${keys.length > 1 ? `Sign in as ${esc(x.name)} with a passkey` : "Sign in with a passkey"}</span></button>`).join("")}
        ${Object.entries(PROVIDERS).map(([id, provider], index) => {
          const target = esc(here(r, { with: id }));
          return `<a class="btn lg${!keys.length && index === 0 ? " primary" : ""}" href="#${target}" data-go="${target}">${mark(id)}<span>Continue with ${provider.name}</span></a>`;
        }).join("")}
      </div>
      <form class="stack" data-submit="signin-email" novalidate>
        ${ui.field("Or get a link by email", ui.input({ id: "signin-email", model: "ui.public.email", type: "email", placeholder: "you@example.com", autocomplete: "email", invalid: !!v.problem }))}
        ${v.problem ? `<p class="small tone-fail" role="alert">${esc(v.problem)}</p>` : ""}
        ${v.challengeFailed ? `<p role="alert" class="small tone-fail">The sign-in check failed. Try again to get your link.</p>${ui.btn("Retry check", "signin-retry")}` : ""}
        <button type="submit" class="btn lg"${v.challengeFailed ? " disabled" : ""}>${ui.icon("mail")}<span>Email me a link</span></button>
      </form>
      <p class="small quiet">New here? Signing in makes your account. There is no password.</p>`);
  };
  const chooser = (s, r, inv) => {
    const mara = m.person("u-mara");
    const invited = inv && (s.people.find((x) => x.email === inv.email) || { name: nameFrom(inv.email), email: inv.email });
    const list = (inv ? [invited, mara] : [mara, s.people.find((x) => x.email === "ada@example.com") || { name: "Ada Brandt", email: "ada@example.com" }]).filter((x, i, all) => all.findIndex((y) => y.email === x.email) === i);
    const provider = PROVIDERS[r.params.with].name;
    return card(`<div class="stack signin-head"><span class="row quiet">${mark(r.params.with, 20)}<span>${provider}</span></span><h1>Choose an account</h1><p class="quiet">to continue to slop.tech</p></div>
      <div class="card flush"><div class="list">${list.map((x) => `<button type="button" data-act="signin-as" data-email="${esc(x.email)}" data-name="${esc(x.name)}">${ui.avatar(x.name, "lg")}<span class="stack tight grow"><span>${esc(x.name)}</span><span class="small quiet clip">${esc(x.email)}</span></span></button>`).join("")}</div></div>
      <div>${ui.btn("Back", null, { go: here(r), kind: "ghost", icon: "back" })}</div>`);
  };
  const sent = (r) => card(`<div class="stack signin-head"><span class="signin-badge">${ui.icon("mail", 22)}</span><h1>Check your email</h1>
        <p>We sent a link to <strong>${esc(view().sent)}</strong>. It signs you in once and lasts ${LINK_MINUTES} minutes.</p></div>
      <div class="row wrap">${ui.btn("Send it again", "signin-resend")}${ui.btn("Use another way", null, { go: here(r), kind: "ghost" })}</div>`);
  const BAD = { used: "This link has already been used", expired: "This link has run out", missing: "This link does not work" };
  const badLink = (bad) => card(`<div class="stack signin-head"><h1>${BAD[bad.why]}</h1><p class="quiet">A link signs you in once and lasts ${LINK_MINUTES} minutes.</p></div>
      <div class="row wrap">${bad.email ? ui.btn("Email me a new link", "signin-relink", { kind: "primary", icon: "mail" }) : ui.btn("Back to sign in", null, { go: "signin", kind: "primary" })}</div>`);
  const gone = (s, inv) => card(`<div class="stack signin-head"><h1>This invitation no longer works</h1><p class="quiet">Ask ${inv ? esc(inv.from.name) : "the person who sent it"} to share it with you again.</p></div>
      <div class="row wrap">${s.signedIn ? ui.btn("Go to your projects", null, { go: "projects", kind: "primary" }) : ui.btn("Sign in", null, { go: "signin", kind: "primary" })}</div>`);
  const signedIn = (s, r) => {
    const inv = r.params.invite ? m.invitation(r.params.invite) : null;
    if (r.params.invite && !works(inv)) return gone(s, inv);
    if (!inv) return card(`<div class="stack signin-head"><h1>You are signed in</h1><p class="quiet">${esc(s.me.email)}</p></div>
      <div class="row wrap">${ui.btn("Go to your projects", null, { go: "projects", kind: "primary" })}${ui.btn("Sign out", "signin-sign-out", { kind: "ghost" })}</div>`);
    if (inv.email !== s.me.email) return card(`<div class="stack signin-head"><h1>This invitation is for ${esc(inv.email)}</h1><p class="quiet">You are signed in as ${esc(s.me.email)}. Sign out, then sign in with the invited address to open ${esc(inv.project.name)}.</p></div>
      <div class="row wrap">${ui.btn("Sign out", "signin-sign-out", { kind: "primary" })}${ui.btn("Go to your projects", null, { go: "projects", kind: "ghost" })}</div>`);
    return card(`${inviteHead(inv)}<div class="row wrap">${ui.btn(`Open ${inv.project.name}`, "signin-open-invite", { kind: "primary", data: { id: inv.id } })}</div>`);
  };

  VC.screen("signin", {
    shell: "public", title: "Sign in", ownPrimary: true,
    enter: (s, r) => {
      const v = view();
      Object.assign(v, { problem: "", bad: null });
      const inv = r.params.invite ? m.invitation(r.params.invite) : null;
      if (inv && !s.signedIn && v.filled !== inv.id) Object.assign(v, { email: inv.email, filled: inv.id });
      if (!r.params.link) return;
      const link = v.links.find((l) => l.id === r.params.link);
      const state = link ? linkState(link) : "missing";
      if (state !== "sent") { v.bad = { why: state, email: link ? link.email : null, invite: link ? link.invite : null }; return; }
      link.state = "used";
      arrive(link.email, null, link.invite);
    },
    render: (s, r) => {
      const v = view();
      if (v.bad) return badLink(v.bad);
      if (s.signedIn) return signedIn(s, r);
      const inv = r.params.invite ? m.invitation(r.params.invite) : null;
      if (r.params.invite && !works(inv)) return gone(s, inv);
      if (Object.hasOwn(PROVIDERS, r.params.with)) return chooser(s, r, inv);
      if (r.params.step === "sent" && v.sent) return sent(r);
      return doors(s, r, inv);
    },
  });
  VC.on("signin-passkey", (el) => { const who = m.passkeys().find((x) => x.email === el.dataset.email); if (view().cancelPasskey) { view().cancelPasskey = false; view().problem = "Passkey sign-in was cancelled. Try again or use another sign-in method."; return; } if (who) arrive(who.email, who.name, VC.route().params.invite); else view().problem = "No passkey is saved in this prototype. Sign in by email or a provider, then add one in Settings."; });
  VC.demo("cancel-passkey", () => "Cancel the next passkey sign-in", (s, at) => !s.signedIn && at === "signin", () => { view().cancelPasskey = true; });
  VC.on("signin-as", (el) => arrive(el.dataset.email, el.dataset.name, VC.route().params.invite));
  VC.demo("challenge", () => "Sign-in check fails", (s, at) => !s.signedIn && at === "signin", () => { view().challengeFailed = true; });
  VC.on("signin-retry", () => { view().challengeFailed = false; VC.state.ui.focus = "signin-email"; });
  VC.on("signin-email", () => {
    if (view().challengeFailed) return;
    const v = view();
    const r = VC.route();
    const email = v.email.trim().toLowerCase();
    if (!ui.isEmail(email)) {
      v.problem = email ? "That does not look like an email address." : "Type your email address first.";
      VC.state.ui.focus = "signin-email";
      return;
    }
    v.problem = "";
    sendLink(email, r.params.invite);
    VC.go(here(r, { step: "sent" }));
  });
  VC.on("signin-resend", () => { sendLink(view().sent, VC.route().params.invite); VC.toast("Sent again"); });
  VC.on("signin-relink", () => {
    const { email, invite } = view().bad;
    sendLink(email, invite);
    VC.go(`signin?${new URLSearchParams({ ...(invite ? { invite } : {}), step: "sent" })}`);
  });
  VC.on("signin-sign-out", () => {
    m.signOut();
    const inv = VC.route().params.invite && m.invitation(VC.route().params.invite);
    Object.assign(view(), inv ? { email: inv.email, filled: inv.id } : { email: "" });
    VC.toast("Signed out");
  });
  VC.on("signin-open-invite", (el) => { const inv = m.invitation(el.dataset.id); if (works(inv)) openInvite(inv); });

  const waiting = (s) => ((s.ui.public || {}).links || []).filter((l) => linkState(l) === "sent");
  VC.demo("expire-link", () => "The sign-in link runs out", (s) => !!waiting(s).length, (s) => {
    waiting(s).forEach((l) => { l.state = "expired"; });
    VC.toast("The link in the email has run out");
  });
})();
