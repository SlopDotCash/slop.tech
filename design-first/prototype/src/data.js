/*
  The prototype's data and every change to it: VC.model. State lives in memory for the session; VC_SEED (at the end) is where it starts.

  state = { signedIn, meId, me (the signed-in person), people, teams, invites, projects, outbox, reserved, reports, ui }
    person  { id, name, email, plan: { id, units, day, next, receipts, card, payFailed }, prefs: { advanced }, passkey, domains, suspended: { why } | null }
            credits are kept in half-microcredits: 2,000,000 units = 1 credit; passkey is true once one is added on this device; domains are the bought ones no project uses,
            each { name, cents, renews, autoRenew }; receipts [{ when, cents, what }], what is "Monthly plan" or the domain's name
    reserved  the app names nobody may take; reports [{ id, project, what: "design" | "preview" | "app", by, text, minutesAgo, state: "open" | "down" | "closed", down }]
    team    { id, name, owner, members: [{ email, pending? }] }
    project { id, name, owner, changedMin, deletedDays, doc, revisions, cursor, redo, messages, comments, draft, sends, share, app, build, domain, rules, present, notice, down }
      down      { design, preview, app }, each null or { why }: what staff took down, and the reason the owner is told
      doc       { theme, screens: [{ id, name, html }], stories: [{ id, title, as, want, so, stale, steps: [{ id, text, screen, els: [elementId] }] }] }
                Every meaningful element in a screen's html carries data-el="<id>"; data-to="<screenId>" is where a click leads in Use mode.
      revision  { id, parent, by, kind: "start" | "send" | "edit" | "story" | "delete" | "restore", text, personal, units, minutesAgo, doc }
                cursor is the id of the revision the project shows; redo is the stack Redo walks.
      message   { id, by: personId | "slop", text, minutesAgo, chips, state: "done" | "waiting" | "streaming" | "question" | "failed", units, rev, links: { screens, stories }, suggest }
      comment   { id, el, screen, label, text, by, viewer, state: "queued" | "sending" | "done", rev }       the queued ones are the chips in the composer
      share     { design, app }, each { on, mode: "invite" | "link", token, people: [{ email, role: "view" | "edit" }], teams: [{ team, role }] }
      app       { name, n, builtRev, preview: { n, rev, minutesAgo }, published, previous, stopped }         null before the first build; stopped is what was live before Stop publishing
      build     { kind: "create" | "update", state: "running" | "done" | "failed", name, steps: [{ id, stage, text, state: "waiting" | "working" | "fixing" | "done" }], helpers, secs }
      domain    { name, how: "bought" | "connected", state: "setting-up" | "active" | "attention" | "disconnecting", record, cents, renews, autoRenew }
      rules     { [storyId]: [{ id, text, state: "proved" | "tested" | "failing" | "unchecked", quint }] }   written by a build's planning stage
    ui      { project, side: "chat" | "canvas", size, mode: "use" | "comment", commented (switched to Comment at least once), screen, sel, hl, prompt, wantPlan, team, viewer: { name }, theme, menu, dialog, dialogArg, popover, focus, reveal, open }
            A screen file keeps its own view state under ui.<its own key>.

  Every mutator that changes the design or the stories makes exactly one revision, so one Undo takes back both sides.
  Mutators return what happened ({ rev, text } with words for a toast, or { error }) and draw nothing: the caller toasts and the click re-renders.
*/
VC.model = (() => {
  const { ui, esc } = VC;
  const S = () => VC.state;
  const clone = (x) => structuredClone(x);
  const { cap } = ui;
  const low = (t) => t.charAt(0).toLowerCase() + t.slice(1);
  const slug = (t) => String(t).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const quote = (t) => `'${t}'`;

  const ALL = ["normal", "high"];
  const LEGACY_PLANS = [
    { id: "free", name: "Free", price: 0, credits: 10, sizes: ["normal"], builds: false },
    { id: "builder", name: "Builder", price: 25, credits: 37.5, sizes: ALL, builds: true },
    { id: "p100", name: "$100 a month", price: 100, credits: 150, sizes: ALL, builds: true },
    { id: "p200", name: "$200 a month", price: 200, credits: 300, sizes: ALL, builds: true },
  ];
  const TIERS = [[100, 25, 50], [200, 50, 100], [400, 100, 200], [800, 200, 400], [1200, 294, 588], [2000, 480, 960], [3000, 705, 1410], [4000, 920, 1840], [5000, 1125, 2250], [7500, 1688, 3300], [10000, 2250, 4300]];
  const OFFERS = TIERS.flatMap(([points, pro, business]) => ["month", "year"].flatMap((cadence) => ["Pro", "Business"].map((name) => ({
    id: `${name.toLowerCase()}-${points}-${cadence}`, name, cadence, points,
    price: (name === "Pro" ? pro : business) * (cadence === "year" ? 10 : 1),
    credits: points * 0.3, sizes: ALL, builds: true,
  }))));
  const PLANS = [...LEGACY_PLANS, ...OFFERS];
  const POINT_UNITS = 600000;
  const addMonths = (at, count) => {
    const date = new Date(at);
    const day = date.getUTCDate();
    date.setUTCMonth(date.getUTCMonth() + count, 1);
    const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
    date.setUTCDate(Math.min(day, last));
    return date.getTime();
  };
  const SIZES = [
    { id: "normal", name: "Normal", hint: "GPT-6.2 Sol for everyday work.", units: 200000, model: "Surplus Normal", gateway: "gpt-6.2-sol" },
    { id: "high", name: "High", hint: "GPT-6.3 Astra for difficult work.", units: 600000, model: "Surplus High", gateway: "gpt-6.3-astra" },
  ];
  const CREDIT_UNITS = 2000000;
  const BUYER_COST_MICRO = 40000;
  const generationUnits = (buyerCostMicro) => buyerCostMicro * 5;
  const computeUnits = (costMicro) => Math.ceil(costMicro * 18 / 5);
  const STAGES = ["Planning", "Building", "Checking", "Preview ready"];
  const DOMAIN_WORDS = { paying: "Waiting for payment", "setting-up": "Setting up", active: "Active", attention: "Needs attention", disconnecting: "Disconnecting" };
  const BUILD_SECS = 20;
  const HELPERS = 4;

  /* People, plans and calls. */
  const me = () => S().people.find((x) => x.id === S().meId);
  const person = (id) => S().people.find((x) => x.id === id) || { id, name: "Someone", email: "" };
  const byEmail = (email) => S().people.find((x) => x.email === email);
  const planOf = (who = me()) => PLANS.find((x) => x.id === who.plan.id);
  const paid = (who = me()) => planOf(who).price > 0;
  const size = (id) => SIZES.find((x) => x.id === id) || SIZES[0];
  const sizeAllowed = (id) => planOf().sizes.includes(id);
  const sizeNow = () => size(sizeAllowed(S().ui.size) ? S().ui.size : "normal");
  const blocked = () => (me().suspended ? "Your account is paused, so nothing new starts for now." : "");
  const partsNeeded = 4;
  const settingUp = (p) => p.provisioned < partsNeeded;
  const setupText = (p) => settingUp(p) ? `Setting up · ${p.provisioned} of ${partsNeeded}` : "";
  const held = () => S().projects.reduce((n, p) => n + p.sends.filter((x) => !settingUp(p) && x.by === S().meId).reduce((m, x) => m + x.units, 0) + (p.build && p.build.state === "running" && p.build.by === S().meId ? (p.build.units - p.build.chargedUnits) : 0), 0);
  const billingNow = () => me().plan.now || Date.now();
  const pointLots = (who = me()) => (who.plan.lots || []).filter((lot) => lot.units > 0 && lot.expiresAt > billingNow());
  const spendableLots = (who = me()) => paid(who) ? pointLots(who).filter((lot) => lot.releasesAt <= billingNow()).sort((a, b) => a.expiresAt - b.expiresAt) : [];
  const available = (who = me()) => who.plan.units + spendableLots(who).reduce((n, lot) => n + lot.units, 0);
  const free = () => Math.max(0, available() - held());
  const creditsLeft = () => Math.floor(free() / 6000) / 100;
  const creditsHeld = () => Math.ceil(held() / 6000) / 100;
  const canAfford = (units) => free() >= units;
  const creditWords = (units) => ui.credits(units / CREDIT_UNITS);
  const costWords = (units) => `Est. ${creditWords(units)}`;
  const spendCredits = (units, who, project, build) => {
    if (available(who) < units) return false;
    const total = units;
    for (const lot of spendableLots(who)) {
      const used = Math.min(units, lot.units);
      lot.units -= used;
      units -= used;
    }
    who.plan.units -= units;
    who.plan.spentUnits = (who.plan.spentUnits || 0) + total;
    if (total > 0) {
      const usage = who.usage ||= [];
      const row = build && usage.find((entry) => entry.build === build);
      if (row) row.units += total;
      else usage.unshift({ at: billingNow(), project: project.name, build, units: total });
    }
    return true;
  };
  const periodEnd = () => {
    if (me().plan.endsAt) return me().plan.endsAt;
    const now = new Date(billingNow());
    const day = me().plan.day;
    return new Date(now.getFullYear(), now.getMonth() + (now.getDate() >= day ? 1 : 0), day).getTime();
  };
  const renewsOn = () => new Date(periodEnd()).toLocaleDateString("en-GB", { day: "numeric", month: "long" });
  const topUpPrice = () => planOf().name === "Business" ? 3000 : 1500;
  const topUp = () => {
    if (!paid()) return null;
    const plan = me().plan;
    const cents = topUpPrice();
    (plan.lots ||= []).push({ kind: "Top-up", units: 50 * POINT_UNITS, releasesAt: billingNow(), expiresAt: addMonths(billingNow(), 12) });
    plan.receipts.unshift({ when: "Today", cents, what: "50-point top-up" });
    return { units: 50 * POINT_UNITS, cents };
  };
  // spec/billing/index.md, "Paid points roll over until their original expiry and lock when the plan lapses"
  const paidShare = (face, price, cents) => {
    if (price <= 0 || cents <= 0) return 0;
    if (cents >= price) return face;
    return Math.floor(face / price) * cents + Math.floor((face % price) * cents / price);
  };
  const planQuote = (id) => {
    const to = PLANS.find((plan) => plan.id === id);
    const from = planOf();
    const now = billingNow();
    const end = periodEnd();
    const start = me().plan.startsAt || addMonths(end, -1);
    const fraction = from.price ? Math.max(0, Math.min(1, (end - now) / (end - start))) : 1;
    const sameInterval = (from.cadence || "month") === (to.cadence || "month");
    const schedule = to.price < from.price || (sameInterval ? to.credits < from.credits : from.cadence === "year");
    const prorate = !schedule && from.price > 0 && sameInterval;
    const resume = !from.price && (me().plan.frozenUnits || pointLots().length);
    const change = schedule ? "schedule" : prorate ? "upgrade" : resume ? "resume" : "start";
    const cents = schedule ? 0 : Math.round((prorate ? (to.price - from.price) * fraction : to.price) * 100);
    const months = to.cadence === "year" ? 12 : 1;
    const releases = prorate ? Array.from({ length: months }, (_, i) => addMonths(now, i)).filter((at) => at < end) : [];
    const monthly = Math.round(to.credits * CREDIT_UNITS);
    const face = releases.length ? Math.floor(monthly * months / releases.length) : monthly;
    const units = schedule ? 0 : prorate ? paidShare(face, to.price * 100, cents) : monthly;
    return { id, from: from.id, change, cents, units, releases, at: now, startsAt: schedule ? end : now, offer: to.cadence ? { plan: to.name, cadence: to.cadence, points: to.points } : null };
  };
  const releasePlan = (to, at, units = to.credits * CREDIT_UNITS) => {
    const plan = me().plan;
    const months = to.cadence === "year" ? 12 : 1;
    plan.startsAt = at;
    plan.endsAt = addMonths(at, months);
    const expiresAt = months === 12 ? addMonths(plan.endsAt, 1) : addMonths(at, 2);
    for (let i = 0; i < months; i += 1) (plan.lots ||= []).push({ kind: "Plan", units, releasesAt: addMonths(at, i), expiresAt });
  };
  const choosePlan = (id, quote = planQuote(id)) => {
    const plan = me().plan;
    const to = PLANS.find((x) => x.id === id);
    if (!to || quote.id !== id || quote.from !== plan.id || id === plan.id) return plan;
    if (quote.change === "schedule") { plan.next = id; return plan; }
    const prorate = quote.change === "upgrade";
    const endsAt = periodEnd();
    Object.assign(plan, { id, next: null, day: prorate ? plan.day : new Date(quote.startsAt).getDate() });
    if (!prorate) {
      plan.units += plan.frozenUnits || 0;
      plan.frozenUnits = 0;
      releasePlan(to, quote.startsAt, quote.units);
    } else {
      plan.endsAt ||= endsAt;
      const expiresAt = to.cadence === "year" ? addMonths(endsAt, 1) : addMonths(quote.startsAt, 2);
      for (const releasesAt of quote.releases) (plan.lots ||= []).push({ kind: "Upgrade", units: quote.units, releasesAt, expiresAt });
    }
    plan.receipts.unshift({ when: "Today", cents: quote.cents, what: prorate ? "Plan upgrade proration" : to.cadence === "year" ? "Annual workspace plan" : "Monthly workspace plan" });
    return plan;
  };
  const renewPlan = (failed = false) => {
    const plan = me().plan;
    const next = PLANS.find((p) => p.id === (plan.next || plan.id));
    plan.now = periodEnd();
    plan.payFailed = failed && next.price > 0;
    if (plan.payFailed) {
      plan.endsAt = plan.now;
      return;
    }
    if (!next.price) {
      plan.frozenUnits = (plan.frozenUnits || 0) + (paid() ? plan.units : 0);
      plan.units = PLANS[0].credits * CREDIT_UNITS;
      Object.assign(plan, { id: "free", next: null, endsAt: addMonths(plan.now, 1) });
    } else {
      Object.assign(plan, { id: next.id, next: null });
      releasePlan(next, plan.now);
      plan.receipts.unshift({ when: new Date(plan.now).toLocaleDateString("en-GB"), cents: next.price * 100, what: "Workspace plan renewal" });
    }
  };
  const nextCycle = () => {
    const plan = me().plan;
    if (plan.payFailed) return false;
    const future = pointLots().filter((lot) => lot.releasesAt > billingNow()).sort((a, b) => a.releasesAt - b.releasesAt)[0];
    if (future && future.releasesAt < periodEnd()) plan.now = future.releasesAt;
    else renewPlan();
    return true;
  };
  const planRoute = (id) => (paid() ? `portal?plan=${id}` : `checkout?for=plan&plan=${id}`);
  const cancelPlan = () => {
    const plan = me().plan;
    plan.next = "free";
    if (plan.payFailed) renewPlan();
  };
  const keepPlan = () => { me().plan.next = null; };
  const advanced = () => !!(S().signedIn && me().prefs.advanced);
  const setAdvanced = (on) => { me().prefs.advanced = !!on; };
  const setPasskey = (on) => { me().passkey = !!on; };
  const passkeys = () => S().people.filter((x) => x.passkey);
  const CARDS = ["Visa ending 4242", "Mastercard ending 4444"];
  const freePlan = () => ({ id: "free", units: PLANS[0].credits * 2000000, day: new Date().getDate(), next: null, receipts: [], card: CARDS[0], payFailed: false });
  const newPersonId = () => `u-${crypto.randomUUID()}`;
  const newPerson = (name, email, id = newPersonId()) => ({ id, name, email, plan: freePlan(), prefs: { advanced: false }, passkey: false, domains: [], suspended: null });
  const swapCard = () => {
    const plan = me().plan;
    plan.card = CARDS[(CARDS.indexOf(plan.card) + 1) % CARDS.length];
    if (plan.payFailed) renewPlan();
    return plan.card;
  };
  const suspend = (id, why) => { person(id).suspended = { why }; };
  const reinstate = (id) => { person(id).suspended = null; };
  const signIn = (email) => {
    const s = S();
    Object.assign(s, { signedIn: true, meId: (byEmail(email) || person("u-mara")).id });
    Object.assign(s.ui, { team: null, size: sizeAllowed(s.ui.size) ? s.ui.size : "normal" });
    return me();
  };
  const signUp = ({ name, email }) => {
    const s = S();
    if (!byEmail(email)) s.people.push(newPerson(name || email.split("@")[0], email));
    signIn(email);
    const prompt = s.ui.prompt.trim();
    s.ui.prompt = "";
    return prompt ? createProject({ prompt }) : null;
  };
  const signOut = () => {
    S().signedIn = false;
    Object.assign(S().ui, { prompt: "", homeDraft: "" });
    if (S().ui.account) Object.assign(S().ui.account, { help: "", request: null, helpError: false, helpSent: false, queueHelp: false });
  };
  /* Deleting an account takes its projects, its teams and its place in other people's; signing in again starts empty. */
  const deleteAccount = () => {
    const s = S();
    const who = me();
    s.teams.filter((t) => t.owner === who.id).forEach((t) => purgeTeam(s, t.id));
    s.teams.filter((t) => t.members.some((x) => x.email === who.email)).forEach((t) => dropMember(t, who.email, "Account deleted"));
    s.projects = s.projects.filter((p) => p.owner !== who.id);
    s.projects.forEach((p) => ["design", "app"].forEach((k) => { p.share[k].people = p.share[k].people.filter((x) => x.email !== who.email); }));
    Object.assign(who, { plan: freePlan(), prefs: { advanced: false }, passkey: false, domains: [], suspended: null });
    Object.assign(s.ui, { project: null, team: null, size: "normal" });
    signOut();
  };

  /* Teams: a named list of people, with no seats and no bill. */
  const mine = (t) => t.owner === S().meId || t.members.some((m) => m.email === me().email && !m.pending);
  const dayMs = 86400000;
  const daysLeft = (t) => Math.ceil((t.purgeAt - Date.now()) / dayMs);
  const distinguish = (items) => {
    const choices = items.map((item) => {
      const name = item.name.trim().replace(/\s+/g, " ");
      return { item, name, brief: `${name} · ${item.id.slice(-6)}`, full: `${name} · ${item.id}` };
    });
    return choices.map(({ item, name, brief, full }) => {
      const others = choices.filter((choice) => choice.item.id !== item.id);
      if (!others.some((x) => x.name === name || x.full === name)) return item;
      return { ...item, name: others.some((x) => x.brief === brief || x.name === brief) ? full : brief };
    });
  };
  const teams = () => S().teams.filter((t) => !t.purgeAt && mine(t));
  const deletedTeams = () => S().teams.filter((t) => S().signedIn && t.owner === S().meId && daysLeft(t) > 0);
  const team = (id) => S().teams.find((t) => t.id === id && !t.purgeAt);
  const record = (t, what, about) => (t.record ??= []).unshift({ at: Date.now(), who: me().name, what, about });
  const teamPeople = (t) => [{ ...person(t.owner), owner: true }, ...t.members.map((m) => ({ ...(byEmail(m.email) || { name: m.email.split("@")[0], email: m.email }), pending: !!m.pending }))];
  const createTeam = (name) => {
    let id = `t-${slug(name) || "team"}`;
    for (let n = 2; S().teams.some((t) => t.id === id); n += 1) id = `t-${slug(name) || "team"}-${n}`;
    const t = { id, name, owner: S().meId, members: [] };
    S().teams.push(t);
    return t;
  };
  const renameTeam = (id, name) => {
    const t = team(id);
    if (!t || t.owner !== S().meId || t.name === name) return;
    record(t, "Renamed", name);
    t.name = name;
  };
  const deleteTeam = (id, name) => {
    const t = team(id);
    if (!t || !S().signedIn || t.owner !== S().meId || me().suspended || name !== t.name) return false;
    t.members = t.members.filter((m) => !m.pending);
    t.purgeAt = Date.now() + 30 * dayMs;
    if (S().ui.team === id) S().ui.team = null;
    return true;
  };
  const restoreTeam = (id) => {
    const t = deletedTeams().find((entry) => entry.id === id);
    if (!t || me().suspended) return null;
    delete t.purgeAt;
    return t;
  };
  const purgeTeam = (s, id) => {
    s.teams = s.teams.filter((t) => t.id !== id);
    s.projects.forEach((p) => ["design", "app"].forEach((k) => { p.share[k].teams = p.share[k].teams.filter((x) => x.team !== id); }));
    if (s.ui.team === id) s.ui.team = null;
  };
  const expireTeams = (s) => {
    const expired = s.teams.filter((t) => daysLeft(t) <= 0);
    expired.forEach((t) => purgeTeam(s, t.id));
    return expired.length > 0;
  };
  const addMember = (id, email) => {
    const t = team(id);
    if (!t || t.owner !== S().meId || t.members.some((m) => m.email === email) || person(t.owner).email === email) return t;
    const pending = !byEmail(email);
    t.members.push({ email, pending });
    record(t, pending ? "Invited" : "Added", email);
    return t;
  };
  const dropMember = (t, email, what) => {
    t.members = t.members.filter((m) => m.email !== email);
    record(t, what, email);
    return t;
  };
  const removeMember = (id, email) => {
    const t = team(id);
    const member = t?.members.find((m) => m.email === email);
    if (!member || (t.owner !== S().meId && email !== me().email)) return t;
    return dropMember(t, email, member.pending ? "Cancelled invitation" : email === me().email ? "Left" : "Removed");
  };
  const leaveTeam = (id) => removeMember(id, me().email);
  const transferTeam = (id, email) => {
    const t = team(id);
    const to = byEmail(email);
    if (!t || t.owner !== S().meId || !to || !t.members.some((m) => m.email === email && !m.pending)) return null;
    record(t, "Made owner", email);
    t.members = [...t.members.filter((x) => x.email !== email), { email: person(t.owner).email }];
    t.owner = to.id;
    return to;
  };

  /* The design: screens of html whose elements carry ids, read through an index. */
  const tpl = (html) => { const t = document.createElement("template"); t.innerHTML = html; return t; };
  const kindOf = (n) => n.dataset.kind || (n.matches("button, .a-btn") ? "button" : n.matches("h1, h2, h3") ? "heading" : n.matches(".a-field") ? "field" : n.matches("a") ? "link" : "text");
  const wordsIn = (n) => (n.matches(".a-field") ? n.querySelector("span") : n.childElementCount ? [...n.querySelectorAll("*")].find((x) => !x.childElementCount && x.textContent.trim()) || n : n);
  const describe = (n) => {
    const kind = kindOf(n);
    const full = (n.dataset.label || (n.matches(".a-field") ? n.querySelector("span").textContent : n.textContent)).replace(/\s+/g, " ").trim();
    const label = full.length > 44 ? `${full.slice(0, 40).trim()}…` : full;
    return { id: n.dataset.el, kind, label, name: kind === "heading" || kind === "text" ? `the ${kind} "${label}"` : `the ${label} ${kind}`, words: wordsIn(n).textContent.replace(/\s+/g, " ").trim(), to: n.dataset.to || null };
  };
  const indexed = new Map();
  const indexOf = (screen) => {
    if (!indexed.has(screen.html)) indexed.set(screen.html, [...tpl(screen.html).content.querySelectorAll("[data-el]")].map(describe));
    return indexed.get(screen.html).map((e) => ({ ...e, screen: screen.id }));
  };
  const elementsIn = (doc) => doc.screens.flatMap(indexOf);
  const NOUNS = { bar: "Top bar", picture: "Photo" };
  const shortName = (e) => NOUNS[e.kind] || e.label;
  const withEl = (doc, id, fn) => {
    const screen = doc.screens.find((sc) => sc.html.includes(`data-el="${id}"`));
    if (!screen) return false;
    const t = tpl(screen.html);
    const node = t.content.querySelector(`[data-el="${id}"]`);
    if (!node) return false;
    fn(node, screen, t.content);
    screen.html = t.innerHTML;
    return true;
  };
  /* Linking rule 3: a removed element takes its links; a step that lost its last element goes; a story that lost its last step goes. */
  const unlink = (doc, ids) => {
    const gone = { steps: [], stories: [] };
    doc.stories = doc.stories.filter((st) => {
      const before = st.steps.length;
      st.steps = st.steps.filter((sp) => {
        const had = sp.els.length;
        sp.els = sp.els.filter((e) => !ids.includes(e));
        if (!had || sp.els.length) return true;
        gone.steps.push({ story: st.title, text: sp.text });
        return false;
      });
      if (st.steps.length || !before) return true;
      gone.stories.push(st.title);
      return false;
    });
    return gone;
  };
  const dropEl = (doc, id) => {
    let ids = [];
    return withEl(doc, id, (n) => { ids = [n, ...n.querySelectorAll("[data-el]")].map((x) => x.dataset.el); n.remove(); }) ? unlink(doc, ids) : null;
  };
  const dropScreen = (doc, id) => {
    const screen = doc.screens.find((sc) => sc.id === id);
    const ids = indexOf(screen).map((e) => e.id);
    doc.screens = doc.screens.filter((sc) => sc.id !== id);
    return unlink(doc, ids);
  };
  /* The screens a person can reach by clicking from the first one. */
  const reached = (doc) => {
    const seen = new Set(doc.screens.length ? [doc.screens[0].id] : []);
    const todo = [...seen];
    while (todo.length) {
      const id = todo.pop();
      const sc = doc.screens.find((x) => x.id === id);
      [...(sc ? sc.html.matchAll(/data-to="([^"]+)"/g) : [])].map((m) => m[1]).filter((id) => !seen.has(id)).forEach((id) => { seen.add(id); todo.push(id); });
    }
    return seen;
  };
  const cutOff = (before, after) => after.screens.filter((sc) => reached(before).has(sc.id) && !reached(after).has(sc.id));
  const goneWords = (gone) =>[...gone.steps.filter((s) => !gone.stories.includes(s.story)).map((s) => `the step ${quote(s.text)}`), ...gone.stories.map((t) => `the story ${quote(t)}`)];

  /* The designed app's building blocks. */
  const bar = (id, brandId, name, to, extra = "") => `<header class="a-bar" data-el="${id}" data-kind="bar" data-label="Top"><a class="a-brand" data-el="${brandId}" data-kind="name"${to ? ` data-to="${to}"` : ""}>${esc(name)}</a>${extra ? `<nav>${extra}</nav>` : ""}</header>`;
  const field = (id, label, value, hint = "") => `<label class="a-field" data-el="${id}"><span>${esc(label)}</span><input value="${esc(value)}" placeholder="${esc(hint)}"></label>`;
  const pills = (id, label, options, on = 1) => `<div class="a-field" data-el="${id}" data-kind="choice" data-label="${esc(label)}"><span>${esc(label)}</span><div class="a-pills">${options.map((o, i) => `<span${i === on ? ' class="on"' : ""}>${esc(o)}</span>`).join("")}</div></div>`;
  const photo = (id, label) => `<div class="a-photo" data-el="${id}" data-kind="picture" data-label="${esc(label)}" role="img" aria-label="${esc(label)}"></div>`;
  const card = (id, name, sub) => `<article class="a-card" data-el="${id}" data-kind="card" data-label="${esc(name)}"><div class="a-photo sm"></div><strong>${esc(name)}</strong><span>${esc(sub)}</span></article>`;

  const FLAVOURS = [
    { id: "table", match: /restaurant|table|caf[eé]|bistro|dinner|food|kitchen/i, theme: "olive", form: "Booking", hero: "A table with your name on it", lede: "Pick a day, tell us how many, and we'll keep your place.", verb: "Book a table", pick: "Date", value: "Friday 12 December", choice: "How many people", options: ["2", "4", "6"], done: "You're booked", sum: "We'll hold your table for 15 minutes.", items: ["Tasting menu", "Chef's table", "Sunday lunch"], steps: ["Open the booking page", "Pick a date", "Say how many people"], who: "diner", want: "book a table", so: "I know there is a place for me" },
    { id: "salon", match: /salon|hair|barber|nail|spa|beauty|massage/i, theme: "rose", form: "Booking", hero: "Fresh cut, no waiting", lede: "Choose a stylist and a time that suits you.", verb: "Book an appointment", pick: "Day", value: "Saturday 13 December", choice: "Stylist", options: ["Ana", "Jo", "Anyone"], done: "You're booked", sum: "We'll send a reminder the day before.", items: ["Cut and finish", "Colour", "Blow-dry"], steps: ["Open the booking page", "Pick a day", "Choose a stylist"], who: "client", want: "book an appointment", so: "I don't have to phone" },
    { id: "class", match: /yoga|class|studio|gym|lesson|course|workshop|pilates/i, theme: "sky", form: "Booking", hero: "Find your class", lede: "See the week, pick a class and keep your place.", verb: "Book a class", pick: "Day", value: "Monday 15 December", choice: "Pass", options: ["Single", "5 classes", "Monthly"], done: "You're in", sum: "Bring a mat. Doors open ten minutes before.", items: ["Morning flow", "Lunch stretch", "Evening calm"], steps: ["Open the class list", "Pick a day", "Choose a pass"], who: "member", want: "book a class", so: "my place is kept" },
    { id: "shop", match: /shop|store|sell|plant|product|order|buy/i, theme: "plum", form: "Order", hero: "Small things, sent with care", lede: "Choose what you like and we'll bring it to your door.", verb: "Place an order", pick: "Delivery day", value: "Tuesday 16 December", choice: "Size", options: ["Small", "Medium", "Large"], done: "Order placed", sum: "It leaves tomorrow morning.", items: ["Monstera", "Fern", "String of pearls"], steps: ["Open the order page", "Pick a delivery day", "Choose a size"], who: "customer", want: "order something", so: "it arrives at my door" },
    { id: "plain", match: /./, theme: "ink", form: "Request", hero: "Tell us what you need", lede: "Leave a few details and we'll come back to you.", verb: "Send a request", pick: "When", value: "This week", choice: "About", options: ["A question", "A quote", "Something else"], done: "Thanks, we got it", sum: "We'll reply within a day.", items: ["How it works", "Who it's for", "Get in touch"], steps: ["Open the request form", "Say when", "Say what it's about"], who: "visitor", want: "ask for what I need", so: "someone gets back to me" },
  ];
  const FILLER = /^(?:a|an|the|my|our|page|app|site|website|place|simple|small|little|where|that|to|for|with|and|of|help|me|us|i|we|people|lets?|can)$/i;
  const VERBS = /^(?:picks?|swaps?|shares?|sells?|finds?|meets?|plans?|keeps?|tracks?|asks?|shows?|lends?|trades?|borrows?|votes?|chooses?|gets?|makes?)$/i;
  const words = (t) => t.replace(/[^A-Za-z0-9' &-]+/g, " ").trim().split(/\s+/).filter(Boolean);
  const titled = (list) => list.slice(0, 3).map(cap).join(" ");
  const titleOf = (prompt) => {
    const proper = /,\s*(?:called\s+)?((?:[A-Z][\w']*)(?:\s+[A-Z][\w']*)*)\s*\.?\s*$/.exec(prompt) || /\bcalled\s+((?:[A-Z][\w']*)(?:\s+[A-Z][\w']*)*)/.exec(prompt);
    if (proper) return proper[1];
    const forWhom = /\bfor (?:my |our |a |an |the )?([a-z0-9' &-]+?)(?: with| that| where| so|[,.]|$)/i.exec(prompt);
    if (forWhom) return titled(words(forWhom[1]));
    const swap = /\b(swap|share|lend|trade|borrow)\w*\s+(?:their |our |my )?(?:[a-z]+\s+)?([a-z]+?)s?\b(?:\s|[,.]|$)/i.exec(prompt);
    if (swap) return titled([swap[2], swap[1]]);
    const sells = /\b(?:sells?|selling)\s+([a-z ]+?)(?:\s+and\b|[,.]|$)/i.exec(prompt);
    if (sells) return titled(words(sells[1]).slice(0, 2));
    const owned = /\b(?:my|our)\s+(.+)$/i.exec(prompt);
    if (owned) {
      const head = [];
      for (const w of words(owned[1])) { if (VERBS.test(w) || FILLER.test(w) || head.length === 2) break; head.push(w); }
      if (head.length) return titled(head);
    }
    return titled(words(prompt).filter((w) => !FILLER.test(w))) || "Untitled";
  };
  const echo = (prompt) => {
    const core = prompt.trim().replace(/[.!?]+$/, "").replace(/^(?:(?:a|an|the)\s+)?(?:(?:simple|small|little)\s+)?(?:page|app|site|website|place)\s+(?:where|that|to|for)\s+/i, "").replace(/^help\s+(?:me\s+)?/i, "").replace(/^(?:my|our)\s+/i, "our ");
    return cap(core.split(/\s+/).slice(0, 8).join(" "));
  };
  const flavourOf = (text) => {
    const fl = FLAVOURS.find((f) => f.match.test(text));
    return fl.id === "plain" ? { ...fl, hero: echo(text) || fl.hero } : fl;
  };
  const starter = (name, fl, ids) => {
    const next = (k) => `${k}${ids.nextId++}`;
    const [home, form, done] = [next("sc"), next("sc"), next("sc")];
    const e = Object.fromEntries(["bar", "brand", "title", "lede", "go", "photo", "items", "i0", "i1", "i2", "fbar", "fbrand", "ftitle", "pick", "choice", "who", "send", "dtitle", "dsum", "dhome"].map((k) => [k, next("e")]));
    return {
      theme: fl.theme,
      screens: [
        { id: home, name: "Home", html: `${bar(e.bar, e.brand, name, null)}<section class="a-hero"><div class="a-col"><h1 data-el="${e.title}">${esc(fl.hero)}</h1><p data-el="${e.lede}">${esc(fl.lede)}</p><div class="a-row"><button class="a-btn" data-el="${e.go}" data-to="${form}">${esc(fl.verb)}</button></div></div>${photo(e.photo, name)}</section><section class="a-grid" data-el="${e.items}" data-kind="list" data-label="On offer">${fl.items.map((x, i) => card(e[`i${i}`], x, "Find out more")).join("")}</section>` },
        { id: form, name: fl.form, html: `${bar(e.fbar, e.fbrand, name, home)}<section class="a-page narrow"><h1 data-el="${e.ftitle}">${esc(fl.verb)}</h1>${field(e.pick, fl.pick, fl.value)}${pills(e.choice, fl.choice, fl.options)}${field(e.who, "Your name", "", "Name")}<button class="a-btn" data-el="${e.send}" data-to="${done}">${esc(fl.verb)}</button></section>` },
        { id: done, name: "Done", html: `<section class="a-page narrow center"><div class="a-tick" role="img" aria-label="Done"></div><h1 data-el="${e.dtitle}">${esc(fl.done)}</h1><p data-el="${e.dsum}">${esc(fl.sum)}</p><button class="a-btn ghost" data-el="${e.dhome}" data-to="${home}">Back to the start</button></section>` },
      ],
      stories: [
        { id: next("st"), title: fl.verb, as: fl.who, want: fl.want, so: fl.so, stale: false, steps: [
          { id: next("sp"), text: fl.steps[0], screen: home, els: [e.go] },
          { id: next("sp"), text: fl.steps[1], screen: form, els: [e.pick] },
          { id: next("sp"), text: fl.steps[2], screen: form, els: [e.choice] },
          { id: next("sp"), text: "Give my name", screen: form, els: [e.who] },
          { id: next("sp"), text: "Send it", screen: form, els: [e.send] },
          { id: next("sp"), text: "See that it worked", screen: done, els: [e.dtitle, e.dsum] },
        ] },
        { id: next("st"), title: "See what's on offer", as: fl.who, want: "look at what is on offer", so: "I can decide", stale: false, steps: [{ id: next("sp"), text: "Look through what's on offer", screen: home, els: [e.items] }] },
      ],
    };
  };

  /* Projects. */
  const project = (id = S().ui.project) => S().projects.find((p) => p.id === id) || null;
  const rev = (p, id = p.cursor) => p.revisions.find((r) => r.id === id) || null;
  const commit = (p, o) => {
    const r = { id: `r${p.nextRev++}`, parent: p.cursor, by: o.by || S().meId, kind: o.kind, text: o.text, personal: !!o.personal, units: o.units || 0, size: o.size || "normal", minutesAgo: o.minutesAgo || 0, doc: clone(p.doc) };
    p.revisions.push(r);
    Object.assign(p, { cursor: r.id, redo: [], changedMin: r.minutesAgo });
    return r;
  };
  const sharePart = (token) => ({ on: false, mode: "invite", token, people: [], teams: [] });
  const blank = (id, name, owner, doc, nextId = 1) => ({
    id, name, owner, changedMin: 0, deletedDays: null, doc, nextId, nextRev: 1, revisions: [], cursor: null, redo: [],
    messages: [], comments: [], draft: "", sends: [], share: { design: sharePart(`d-${slug(id)}`), app: sharePart(`a-${slug(id)}`) },
    app: null, build: null, domain: null, rules: {}, present: [], notice: null, down: { design: null, preview: null, app: null },
  });
  const invitedAs = (p, which, who = me()) => {
    const part = p.share[which];
    if (!part.on) return [];
    return [...part.people.filter((x) => x.email === who.email).map((x) => x.role),
      ...part.teams.filter((x) => { const t = team(x.team); return t && (t.owner === who.id || t.members.some((m) => m.email === who.email && !m.pending)); }).map((x) => x.role)];
  };
  const access = (p) => {
    if (!S().signedIn) return null;
    if (p.owner === S().meId) return "owner";
    const roles = invitedAs(p, "design");
    return roles.includes("edit") ? "edit" : roles.length ? "view" : null;
  };
  const canEdit = (p) => access(p) === "owner" || (access(p) === "edit" && paid());
  const mayView = (p, which) => {
    if (!p || p.deletedDays != null) return false;
    if (S().signedIn && p.owner === S().meId) return true;
    if (p.down[which === "app" ? "preview" : "design"]) return false;
    if (S().signedIn && invitedAs(p, which).length) return true;
    return p.share[which].on && p.share[which].mode === "link";
  };
  const projects = (scope = "mine") => {
    const s = S();
    const live = s.projects.filter((p) => p.deletedDays == null);
    const list = scope === "deleted" ? s.projects.filter((p) => p.deletedDays != null && p.owner === s.meId)
      : scope === "mine" ? live.filter((p) => p.owner === s.meId)
      : scope === "shared" ? live.filter((p) => p.owner !== s.meId && access(p))
      : teams().some((t) => t.id === scope) ? live.filter((p) => p.share.design.on && p.share.design.teams.some((x) => x.team === scope)) : [];
    return [...list].sort((a, b) => a.changedMin - b.changedMin);
  };
  const openProject = (id) => {
    const p = project(id);
    if (!p || p.deletedDays != null) return null;
    Object.assign(S().ui, { project: id, screen: null, sel: null, hl: [], mode: "use", side: "canvas" });
    if (p.notice && p.owner === S().meId) p.notice.seen = true;
    return p;
  };
  const uniqueId = (name) => { let id = `pr-${slug(name) || "project"}`; for (let n = 2; S().projects.some((p) => p.id === id); n += 1) id = `pr-${slug(name)}-${n}`; return id; };
  const createProject = ({ name, prompt } = {}) => {
    if (blocked()) return null;
    const called = (name || "").trim() || (prompt ? titleOf(prompt) : "Untitled");
    const p = blank(uniqueId(called), called, S().meId, { theme: "olive", screens: [], stories: [] });
    commit(p, { kind: "start", text: "started the project", personal: true });
    S().projects.unshift(p);
    openProject(p.id);
    if (prompt && prompt.trim()) {
      p.provisioned = 0;
      send(p.id, { text: prompt.trim(), size: sizeAllowed(S().ui.size) ? S().ui.size : "normal" });
    }
    return p;
  };
  const renameProject = (id, name) => { const p = project(id); if (name.trim()) p.name = name.trim(); return p; };
  const duplicateProject = (id) => {
    const from = project(id);
    if (blocked()) return null;
    const p = blank(uniqueId(`Copy of ${from.name}`), `Copy of ${from.name}`, S().meId, clone(from.doc), from.nextId);
    commit(p, { kind: "start", text: `copied ${from.name}`, personal: true });
    S().projects.unshift(p);
    return p;
  };
  const deleteProject = (id) => { const p = project(id); p.deletedDays = 0; return p; };
  const restoreProject = (id) => { const p = project(id); p.deletedDays = null; return p; };

  /* Reading a project. */
  const screens = (p) => p.doc.screens;
  const screenNow = (p) => p.doc.screens.find((sc) => sc.id === S().ui.screen) || p.doc.screens[0] || null;
  const elements = (p) => elementsIn(p.doc);
  const element = (p, id) => elements(p).find((e) => e.id === id) || null;
  const stories = (p) => p.doc.stories;
  const story = (p, id) => p.doc.stories.find((st) => st.id === id) || null;
  const storiesOf = (p, elId) => p.doc.stories.flatMap((st) => st.steps.filter((sp) => sp.els.includes(elId)).map((sp) => ({ story: st, step: sp })));
  const rules = (p, storyId) => p.rules[storyId] || [];
  const newId = (p, k) => `${k}${p.nextId++}`;

  /* Revisions: one per change, covering design and stories; Undo and Redo move the cursor and cost nothing. */
  const undoable = (p) => { const r = rev(p); return r && r.parent ? r : null; };
  const redoable = (p) => (p.redo.length ? rev(p, p.redo[p.redo.length - 1]) : null);
  const show = (p, id) => { Object.assign(p, { cursor: id, doc: clone(rev(p, id).doc), changedMin: 0 }); };
  const undo = (pid) => {
    const p = project(pid);
    const r = undoable(p);
    if (!r) return null;
    p.redo.push(r.id);
    show(p, r.parent);
    return r;
  };
  const redo = (pid) => {
    const p = project(pid);
    const r = redoable(p);
    if (!r) return null;
    p.redo.pop();
    show(p, r.id);
    return r;
  };
  const revText = (r) => (r.personal ? `${r.by === S().meId ? "You" : person(r.by).name.split(" ")[0]} ${r.text}` : r.text);
  /* What Undo and Redo did, as the person would say it. */
  const AGAIN = [
    [/^deleted (.+)$/, (x) => [`Brought back ${x[1]}`, `Removed ${x[1]} again`]],
    [/^changed "(.+)" to "(.+)"$/, (x) => [`Changed "${x[2]}" back to "${x[1]}"`, `Changed "${x[1]}" to "${x[2]}" again`]],
    [/^added (.+)$/, (x) => [`Took away ${x[1]}`, `Added ${x[1]} again`]],
    [/^restored (.+)$/, (x) => [`Took back the restore of ${x[1]}`, `Restored ${x[1]} again`]],
  ];
  const undoWords = (r, redoing) => {
    const whose = r.by === S().meId ? "" : ` ${person(r.by).name.split(" ")[0]}'s change:`;
    const hit = r.personal && AGAIN.map(([re, fn]) => [re.exec(r.text), fn]).find(([x]) => x);
    if (hit) return `${hit[1](hit[0])[redoing ? 1 : 0]}${whose ? ` (${whose.trim().replace(/:$/, "")})` : ""}`;
    return `${redoing ? "Put back" : "Took back"}${whose} "${r.personal ? revText(r) : r.text}"`;
  };
  const revisions = (p) => [...p.revisions].reverse();
  const restore = (pid, revId) => {
    const p = project(pid);
    const from = rev(p, revId);
    if (!from) return null;
    p.doc = clone(from.doc);
    const r = commit(p, { kind: "restore", text: `restored "${revText(from)}"`, personal: true });
    return { rev: r, text: `Restored "${revText(from)}"` };
  };

  /* Direct edits: instant, free, no model call. */
  const editText = (pid, elId, text) => {
    const p = project(pid);
    const was = element(p, elId);
    const words = String(text).trim();
    if (!was || !words || words === was.words) return null;
    withEl(p.doc, elId, (n) => { wordsIn(n).textContent = words; });
    return { rev: commit(p, { kind: "edit", personal: true, text: `changed "${was.words}" to "${words}"` }), text: `Changed "${was.words}" to "${words}"` };
  };
  const deleteElement = (pid, elId) => {
    const p = project(pid);
    const was = element(p, elId);
    if (!was) return null;
    const before = clone(p.doc);
    const gone = dropEl(p.doc, elId);
    const r = commit(p, { kind: "delete", personal: true, text: `deleted ${was.name}` });
    if (S().ui.sel === elId) S().ui.sel = null;
    return { rev: r, gone, text: `Removed ${ui.list([was.name, ...goneWords(gone)])}${strandedWords(cutOff(before, p.doc))}` };
  };
  const strandedWords = (list) => (list.length ? `. Nothing leads to ${ui.list(list.map((sc) => `the ${sc.name} screen`))} now` : "");
  const strandedBy = (p, elId) => { const after = clone(p.doc); dropEl(after, elId); return strandedWords(cutOff(p.doc, after)).replace(/^\. /, ""); };
  const unreached = (p) => { const ok = reached(p.doc); return p.doc.screens.filter((sc) => !ok.has(sc.id)).map((sc) => sc.id); };
  const renameScreen = (pid, id, name) => {
    const p = project(pid);
    const sc = p.doc.screens.find((x) => x.id === id);
    if (!sc || !name.trim() || name.trim() === sc.name) return null;
    const was = sc.name;
    sc.name = name.trim();
    return { rev: commit(p, { kind: "edit", personal: true, text: `renamed the ${was} screen to ${sc.name}` }), text: `Renamed the ${was} screen to ${sc.name}` };
  };
  const shift = (list, id, dir) => {
    const at = list.findIndex((x) => x.id === id);
    const to = at + Number(dir);
    if (at < 0 || to < 0 || to >= list.length) return false;
    list.splice(to, 0, list.splice(at, 1)[0]);
    return true;
  };
  const moveScreen = (pid, id, dir) => {
    const p = project(pid);
    if (!shift(p.doc.screens, id, dir)) return null;
    const sc = p.doc.screens.find((x) => x.id === id);
    return { rev: commit(p, { kind: "edit", personal: true, text: `moved the ${sc.name} screen` }), text: `Moved the ${sc.name} screen` };
  };
  const deleteScreen = (pid, id) => {
    const p = project(pid);
    const sc = p.doc.screens.find((x) => x.id === id);
    if (!sc || p.doc.screens.length < 2) return null;
    const gone = dropScreen(p.doc, id);
    if (S().ui.screen === id) S().ui.screen = null;
    return { rev: commit(p, { kind: "delete", personal: true, text: `deleted the ${sc.name} screen` }), gone, text: `Removed ${ui.list([`the ${sc.name} screen`, ...goneWords(gone)])}` };
  };

  /* Stories by hand. A draft is { id?, title, as, want, so, steps: [{ id?, text }] }: the whole story as the person left it. */
  const shaped = (p, draft) => {
    const old = draft.id ? story(p, draft.id) : null;
    const steps = draft.steps.filter((sp) => sp.text.trim()).map((sp) => {
      const was = old && old.steps.find((x) => x.id === sp.id);
      return was ? { ...was, text: sp.text.trim() } : { id: newId(p, "sp"), text: sp.text.trim(), screen: null, els: [] };
    });
    return { id: old ? old.id : newId(p, "st"), title: draft.title.trim() || "Untitled story", as: draft.as.trim(), want: draft.want.trim(), so: draft.so.trim(), stale: false, steps };
  };
  const place = (doc, st) => {
    const at = doc.stories.findIndex((x) => x.id === st.id);
    if (at < 0) doc.stories.push(st); else doc.stories[at] = st;
  };
  const behind = (st) => st.steps.some((sp) => !sp.els.length);
  const sentence = (st) => {
    const [as, want, so] = [st.as, st.want, st.so].map((t) => t.trim());
    const parts = [as && `as ${/^[aeiou]/i.test(as) ? "an" : "a"} ${as}`, want && `I want ${/^(to|an?|the|my|some|every|all)\b/i.test(want) ? "" : "to "}${want}`, so && `so that ${so}`].filter(Boolean);
    return parts.length ? `${cap(parts.join(", "))}.` : "";
  };
  const saveStory = (pid, draft, opts = {}) => {
    const p = project(pid);
    const st = shaped(p, draft);
    if (opts.update) return send(pid, { kind: "story", story: st, text: `Save the story ${quote(st.title)} and update the design` });
    st.stale = behind(st);
    const isNew = !story(p, st.id);
    place(p.doc, st);
    return { rev: commit(p, { kind: "story", personal: true, text: `${isNew ? "added" : "edited"} the story ${quote(st.title)}` }), story: st, text: `Saved ${quote(st.title)}` };
  };
  const updateDesign = (pid, storyId) => { const st = story(project(pid), storyId); return st ? send(pid, { kind: "story", story: clone(st), text: `Update the design for ${quote(st.title)}` }) : { error: "gone" }; };
  const deleteStory = (pid, id) => {
    const p = project(pid);
    const st = story(p, id);
    if (!st) return null;
    p.doc.stories = p.doc.stories.filter((x) => x.id !== id);
    return { rev: commit(p, { kind: "story", personal: true, text: `deleted the story ${quote(st.title)}` }), text: `Removed the story ${quote(st.title)}` };
  };
  const moveStory = (pid, id, dir) => {
    const p = project(pid);
    if (!shift(p.doc.stories, id, dir)) return null;
    const st = story(p, id);
    return { rev: commit(p, { kind: "story", personal: true, text: `moved the story ${quote(st.title)}` }), text: `Moved ${quote(st.title)}` };
  };

  /* Comments: a comment on an element is a chip in the composer until it is sent or removed. */
  const queue = (p) => p.comments.filter((c) => c.state === "queued");
  const commentsOn = (p, elId) => p.comments.filter((c) => (elId == null || c.el === elId) && c.state !== "done");
  const commentGone = (p, c) => !element(p, c.el);
  const viewerKey = (p) => {
    const s = S();
    if (s.signedIn) return `person:${s.meId}`;
    const keys = (s.ui.viewer.keys ||= {});
    return (keys[p.share.design.token] ||= crypto.randomUUID());
  };
  const theirComment = (p, c) => c.viewer && c.viewerKey === viewerKey(p);
  const addComment = (pid, o) => {
    const p = project(pid);
    const e = element(p, o.el);
    if (!e || !o.text.trim()) return null;
    const c = { id: `c${p.nextId++}`, el: e.id, screen: e.screen, label: shortName(e), text: o.text.trim(), by: o.by || me().name, viewer: !!o.viewer, viewerKey: o.viewer ? o.viewerKey : undefined, state: "queued", rev: null };
    p.comments.push(c);
    return c;
  };
  const updateComment = (pid, id, text) => { const c = project(pid).comments.find((x) => x.id === id); if (c && text.trim()) c.text = text.trim(); return c; };
  const removeComment = (pid, id) => { const p = project(pid); const c = p.comments.find((x) => x.id === id) || null; p.comments = p.comments.filter((x) => x.id !== id); return c; };
  const restoreComment = (pid, c) => { const p = project(pid); if (!p || !element(p, c.el) || p.comments.some((x) => x.id === c.id)) return null; p.comments.push(c); p.comments.sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1))); return c; };

  /* The scripted assistant. A turn becomes effects, each { say, rev, screens, stories, run(doc) }; say and rev are known before it lands. */
  const screenWords = (sc) => `the ${sc.name.toLowerCase()} screen`;
  const TIME = (id) => pills(id, "Time", ["18:00", "19:30", "21:00"]);
  const stepFor = (doc, elId) => doc.stories.flatMap((st) => st.steps.map((sp) => ({ st, sp }))).find((x) => x.sp.els.includes(elId));
  const timeFx = (p) => {
    const all = elements(p);
    const date = all.find((e) => e.kind === "field" && /date|day|when/i.test(e.label));
    if (!date) return null;
    const sc = p.doc.screens.find((x) => x.id === date.screen);
    if (all.some((e) => e.screen === sc.id && /^time$/i.test(e.label))) return { ask: `${cap(screenWords(sc))} already has a time picker.` };
    const owner = stepFor(p.doc, date.id);
    const id = newId(p, "e");
    const sp = newId(p, "sp");
    return {
      say: `Added a time picker to ${screenWords(sc)}${owner ? ` and the step 'Pick a time' to ${quote(owner.st.title)}` : ""}`, screens: [sc.id], stories: owner ? [owner.st.id] : [],
      run: (doc) => {
        if (!withEl(doc, date.id, (n) => n.insertAdjacentHTML("afterend", TIME(id)))) return;
        const hit = stepFor(doc, date.id);
        if (!hit) return;
        const waiting = hit.st.steps.find((x) => !x.els.length && /time/i.test(x.text));
        if (waiting) Object.assign(waiting, { screen: sc.id, els: [id] });
        else hit.st.steps.splice(hit.st.steps.indexOf(hit.sp) + 1, 0, { id: sp, text: "Pick a time", screen: sc.id, els: [id] });
        hit.st.stale = behind(hit.st);
      },
    };
  };
  const THEMES = [["ink", /\b(dark|night|black)\b/i, "dark"], ["rose", /\b(pink|rose|red|warm)\b/i, "rose"], ["sky", /\b(blue|sky|calm|fresh)\b/i, "blue"], ["plum", /\b(purple|plum|violet)\b/i, "plum"], ["olive", /\b(green|olive|natural)\b/i, "green"]];
  const themeFx = (p, text) => {
    const hit = THEMES.find(([, re]) => re.test(text));
    if (!hit) return null;
    if (p.doc.theme === hit[0]) return { ask: `It is already ${hit[2]}.` };
    return { say: `Changed the colours to ${hit[2]} on every screen`, screens: p.doc.screens.map((sc) => sc.id), stories: [], run: (doc) => { doc.theme = hit[0]; } };
  };
  const quotesFx = (p) => {
    const home = p.doc.screens[0];
    if (elements(p).some((e) => e.label === "What people say")) return { ask: "What people say is already on the first screen." };
    const [id, st, sp] = [newId(p, "e"), newId(p, "st"), newId(p, "sp")];
    return {
      say: `Added what people say to ${screenWords(home)} and the story 'Trust the place'`, screens: [home.id], stories: [st],
      run: (doc) => {
        const sc = doc.screens.find((x) => x.id === home.id);
        if (!sc) return;
        sc.html += `<section class="a-quotes" data-el="${id}" data-kind="section" data-label="What people say"><blockquote>"So easy, and so kind. We'll be back."<cite>Noor</cite></blockquote><blockquote>"Done in a minute, and they remembered us next time."<cite>Felix</cite></blockquote></section>`;
        doc.stories.push({ id: st, title: "Trust the place", as: "new visitor", want: "read what other people say", so: "I can trust it", stale: false, steps: [{ id: sp, text: "Read what other people say", screen: sc.id, els: [id] }] });
      },
    };
  };
  const pageFx = (p, name) => {
    const called = name.trim().split(/\s+/).slice(0, 3).map(cap).join(" ");
    if (p.doc.screens.some((sc) => sc.name.toLowerCase() === called.toLowerCase())) return { ask: `There is already a ${called} screen.` };
    const first = p.doc.screens[0];
    const brand = elements(p).find((e) => e.kind === "name");
    const [sc, linkId, titleId, textId, backId, st, s1, s2, barId, brandId] = [newId(p, "sc"), ...["e", "e", "e", "e"].map((k) => newId(p, k)), newId(p, "st"), newId(p, "sp"), newId(p, "sp"), newId(p, "e"), newId(p, "e")];
    return {
      say: `Added the ${called} screen, a way to it from ${screenWords(first)}, and the story ${quote(`Open ${called}`)}`, screens: [sc, first.id], stories: [st],
      run: (doc) => {
        const home = doc.screens.find((x) => x.id === first.id) || doc.screens[0];
        const t = tpl(home.html);
        const link = `<button class="a-btn ghost" data-el="${linkId}" data-to="${sc}">${esc(called)}</button>`;
        const row = t.content.querySelector(".a-row");
        if (row) row.insertAdjacentHTML("beforeend", link); else t.content.append(tpl(`<div class="a-row a-pad">${link}</div>`).content);
        home.html = t.innerHTML;
        doc.screens.push({ id: sc, name: called, html: `${bar(barId, brandId, brand ? brand.label : p.name, home.id)}<section class="a-page narrow"><h1 data-el="${titleId}">${esc(called)}</h1><p data-el="${textId}">Say what belongs here and it will be filled in.</p><button class="a-btn ghost" data-el="${backId}" data-to="${home.id}">Back to the start</button></section>` });
        doc.stories.push({ id: st, title: `Open ${called}`, as: "visitor", want: `see ${low(called)}`, so: "I find what I came for", stale: false, steps: [{ id: s1, text: `Go to ${called}`, screen: home.id, els: [linkId] }, { id: s2, text: `Read ${called}`, screen: sc, els: [titleId, textId] }] });
      },
    };
  };
  const removeFx = (p, e) => {
    const gone = dropEl(clone(p.doc), e.id);
    return { say: `Removed ${ui.list([e.name, ...goneWords(gone)])}`, screens: [e.screen], stories: [], run: (doc) => { dropEl(doc, e.id); } };
  };
  const wordFx = (p, e, words) => ({ say: `Changed ${e.name} to say "${words}"`, screens: [e.screen], stories: [], run: (doc) => { withEl(doc, e.id, (n) => { wordsIn(n).textContent = words; }); } });
  const RESTYLES = { "a-loud": (e) => `Made ${e.name} stand out`, "a-quiet": (e) => `Made ${e.name} quieter`, "a-alt": (e) => `Reworked ${e.name}` };
  const classFx = (p, e, cls) => ({
    say: RESTYLES[cls](e), screens: [e.screen], stories: [],
    run: (doc) => { withEl(doc, e.id, (n) => { const on = cls !== "a-alt" || !n.classList.contains("a-alt"); n.classList.remove("a-loud", "a-quiet"); n.classList.toggle(cls, on); }); },
  });
  const found = (p, words) => {
    const want = words.toLowerCase().replace(/\b(button|link|field|heading|picture|section|the)\b/g, "").trim();
    const all = elements(p);
    return want ? all.find((e) => e.label.toLowerCase() === want) || all.find((e) => e.label.toLowerCase().includes(want)) : null;
  };
  const SAYS = /(?:say|read|rename (?:it|this) to|change (?:it|this|the text|the words) to|call (?:it|this))\s+["'“]?(.+?)["'”]?\s*$/i;
  const chipFx = (p, c) => {
    const e = element(p, c.el);
    if (!e) return { note: `${cap(c.label)} was removed, so its comment changed nothing` };
    const said = SAYS.exec(c.text);
    if (/\b(remove|delete|get rid|drop|don'?t need)\b/i.test(c.text)) return removeFx(p, e);
    if (said) return wordFx(p, e, said[1].replace(/[\s,]+(?:instead|please)\W*$/i, ""));
    if (/stand out|bigger|bolder|prominent|louder|highlight|pop\b|more visible|larger/i.test(c.text)) return classFx(p, e, "a-loud");
    if (/smaller|quieter|subtle|less|tone down|lighter/i.test(c.text)) return classFx(p, e, "a-quiet");
    return classFx(p, e, "a-alt");
  };
  const textFx = (p, text) => {
    const page = /\badd (?:an? |the )?(.+?) (?:page|screen)\b/i.exec(text);
    const drop = /^\s*(?:please )?(?:remove|delete|get rid of|drop) (?:the )?(.+?)\.?\s*$/i.exec(text);
    const name = /\b(?:rename|call) (?:it|this|the app|my app)(?: to)? ["'“]?(.+?)["'”]?\.?\s*$/i.exec(text);
    if (/\btime\b/i.test(text) && /\b(pick|picker|choose|slot|add|let)\b/i.test(text)) return timeFx(p);
    if (/review|testimonial|what (?:people|others|diners|customers|clients) say/i.test(text)) return quotesFx(p);
    if (page) return pageFx(p, page[1]);
    if (drop) { const e = found(p, drop[1]); return e ? removeFx(p, e) : { ask: `I couldn't find "${drop[1]}" in the design.` }; }
    if (name) return { say: `Renamed the app to ${name[1]} on every screen`, screens: p.doc.screens.map((sc) => sc.id), stories: [], run: (doc) => { doc.screens.forEach((sc) => { const t = tpl(sc.html); t.content.querySelectorAll(".a-brand").forEach((n) => { n.textContent = name[1]; }); sc.html = t.innerHTML; }); } };
    return themeFx(p, text);
  };
  const madeWords = (doc) => `Made ${ui.list(doc.screens.map((sc) => `the ${sc.name.toLowerCase()} screen`))}, with the stories ${ui.list(doc.stories.map((st) => quote(st.title)))}`;
  const firstFx = (p, text) => {
    const fl = flavourOf(text);
    const doc = starter(p.name, fl, p);
    return { say: madeWords(doc), screens: doc.screens.map((sc) => sc.id), stories: doc.stories.map((st) => st.id), run: (live) => { Object.assign(live, doc); } };
  };
  /* A step that is not in the design yet gets the plainest element that carries it out, after the element of the step before it. */
  const madeFor = (text, id) => {
    const pick = /^(?:pick|choose|select)\s+(?:an? |the |my )?(.+)/i.exec(text);
    const give = /^(?:enter|type|give|add|write|say)\s+(?:an? |the |my )?(.+)/i.exec(text);
    const see = /^(?:see|read|view|check|look at)\s+(.+)/i.exec(text);
    if (/\btime\b/i.test(text)) return [TIME(id), "a time picker"];
    if (pick) return /date|day/i.test(pick[1]) ? [field(id, cap(pick[1]), "Friday 12 December"), `a ${low(pick[1])} field`] : [pills(id, cap(pick[1]), ["First", "Second", "Third"]), `a choice of ${low(pick[1])}`];
    if (give) return [field(id, cap(give[1]), "", cap(give[1])), `a field for ${low(give[1])}`];
    if (see) return [`<p class="a-note" data-el="${id}" data-kind="section" data-label="${esc(cap(see[1]))}">${esc(cap(see[1]))}</p>`, `a place to see ${low(see[1])}`];
    return [`<button class="a-btn ghost" data-el="${id}">${esc(text)}</button>`, `a button for ${quote(text)}`];
  };
  const storyFx = (p, st) => {
    const isNew = !story(p, st.id);
    const missing = st.steps.filter((sp) => !sp.els.length);
    const fallback = (st.steps.find((sp) => sp.screen) || {}).screen || (p.doc.screens[0] || {}).id;
    const plan = missing.map((sp) => {
      const at = st.steps.indexOf(sp);
      const before = st.steps.slice(0, at).reverse().find((x) => x.els.length);
      const id = newId(p, "e");
      const [html, what] = madeFor(sp.text, id);
      const date = /\btime\b/i.test(sp.text) ? elements(p).find((e) => e.kind === "field" && /date|day/i.test(e.label)) : null;
      const screen = p.doc.screens.find((x) => x.id === (date ? date.screen : before ? before.screen : fallback));
      return { sp, id, html, what, screen, after: date ? date.id : before ? before.els[before.els.length - 1] : null };
    }).filter((x) => x.screen);
    const where = [...new Set(plan.map((x) => x.screen))];
    return {
      say: `${isNew ? "Added" : "Saved"} the story ${quote(st.title)}${plan.length ? ` and added ${ui.list(plan.map((x) => `${x.what} to ${screenWords(x.screen)}`))}` : ""}`,
      screens: where.map((sc) => sc.id), stories: [st.id],
      run: (doc) => {
        const live = clone(st);
        plan.forEach((x) => {
          const sc = doc.screens.find((s) => s.id === x.screen.id);
          if (!sc) return;
          if (!x.after || !withEl(doc, x.after, (n) => n.insertAdjacentHTML("afterend", x.html))) {
            const t = tpl(sc.html);
            const host = t.content.querySelector(".a-page, .a-col") || t.content;
            const last = [...host.children].reverse().find((n) => n.matches(".a-btn"));
            if (last) last.insertAdjacentHTML("beforebegin", x.html); else host.append(tpl(x.html).content);
            sc.html = t.innerHTML;
          }
          Object.assign(live.steps.find((sp) => sp.id === x.sp.id), { screen: sc.id, els: [x.id] });
        });
        live.stale = behind(live);
        place(doc, live);
      },
    };
  };
  const unsure = (text) => {
    const thing = /\badd(?:ing)? (?:an? |the |some )?([a-z' ]+?)[.?!]*\s*$/i.exec(text || "");
    return thing ? `What should the ${thing[1].trim()} hold? Tell me a little more, or pick one of these.` : "Which part should change, and how? Tell me a little more, comment on a part of the design, or pick one of these.";
  };
  const FAILED = "slop.tech couldn't reach the design helper, so nothing changed and nothing was used.";
  const SUGGESTIONS = ["Let people pick a time", "Add a gift cards page", "Show what people say about us", "Make it dark", "Remove the opening hours"];
  const script = (p, turn) => {
    const made = turn.kind === "story" ? [storyFx(p, turn.story)]
      : !p.doc.screens.length ? [firstFx(p, turn.text)]
      : [...turn.chips.map((id) => chipFx(p, p.comments.find((c) => c.id === id))), turn.text ? textFx(p, turn.text) : null].filter(Boolean);
    const fx = made.filter((f) => f.run);
    const notes = made.filter((f) => f.note).map((f) => f.note);
    const ask = made.find((f) => f.ask);
    if (!fx.length) return { question: true, reply: ask ? ask.ask : notes.length ? `${notes.join(". ")}.` : unsure(turn.text), suggest: ask || notes.length ? [] : SUGGESTIONS };
    return {
      reply: `${[...fx.map((f) => f.say), ...notes].join(". ")}.`, rev: fx[0].say + (fx.length > 1 ? ` and ${ui.plural(fx.length - 1, "more change")}` : ""),
      links: { screens: [...new Set(fx.flatMap((f) => f.screens))], stories: [...new Set(fx.flatMap((f) => f.stories))] },
      run: (doc) => fx.forEach((f) => f.run(doc)),
    };
  };

  const note = (p, o) => { const m = { id: `m${p.nextId++}`, minutesAgo: 0, chips: [], state: "done", units: 0, rev: null, links: null, suggest: [], ...o }; p.messages.push(m); return m; };
  const begin = (p) => {
    const item = p.sends[0];
    if (!item || item.plan || settingUp(p)) return;
    item.plan = script(p, item);
    p.messages.find((m) => m.id === item.ask).state = "done";
    item.reply = note(p, { by: "slop", text: item.plan.reply, state: "streaming" }).id;
  };
  const send = (pid, opts = {}) => {
    const p = project(pid);
    const s = S();
    const kind = opts.kind || "chat";
    const text = (opts.text ?? p.draft).trim();
    const chips = kind === "chat" ? queue(p) : [];
    const sizeId = sizeAllowed(opts.size || s.ui.size) ? opts.size || s.ui.size : "normal";
    const units = size(sizeId).units;
    if (!canEdit(p)) return { error: "view" };
    if (blocked()) return { error: "paused" };
    if (!text && !chips.length) return { error: "empty" };
    if (!canAfford(units)) return { error: "credits", needs: costWords(units), has: creditsLeft() };
    chips.forEach((c) => { c.state = "sending"; });
    const ask = note(p, { by: s.meId, text, chips: chips.map((c) => ({ label: c.label, text: c.text, by: c.by })), state: settingUp(p) || p.sends.length ? "waiting" : "done" });
    const item = { id: `s${p.nextId++}`, by: s.meId, kind, text, story: opts.story || null, chips: chips.map((c) => c.id), size: sizeId, units, secs: 0, of: 3 + Math.min(3, chips.length), draft: opts.text == null, ask: ask.id, reply: null, plan: null };
    if (opts.text == null) p.draft = "";
    p.sends.push(item);
    begin(p);
    return { send: item };
  };
  /* What a send changed: each element that is new or whose markup moved, innermost first, so the canvas can show it. */
  const parts = (doc) => new Map(doc.screens.flatMap((sc) => [...tpl(sc.html).content.querySelectorAll("[data-el]")].map((n) => [n.dataset.el, { html: n.outerHTML, inside: [...n.querySelectorAll("[data-el]")].map((x) => x.dataset.el) }])));
  const changedIn = (before, after) => {
    const moved = [...after].filter(([id, x]) => !before.has(id) || before.get(id).html !== x.html).map(([id]) => id);
    return moved.filter((id) => !after.get(id).inside.some((x) => moved.includes(x)));
  };
  const sending = (p) => p.sends[0] || null;
  const streamed = (p, m) => {
    const item = p.sends[0];
    if (m.state !== "streaming" || !item) return m.text;
    const words = m.text.split(" ");
    return words.slice(0, Math.max(1, Math.ceil((words.length * item.secs) / item.of))).join(" ");
  };
  const back = (p, item) => {
    p.comments.forEach((c) => { if (item.chips.includes(c.id)) c.state = "queued"; });
    p.messages = p.messages.filter((m) => m.id !== item.ask && m.id !== item.reply);
    if (item.draft && item.by === S().meId && !p.draft) p.draft = item.text;
  };
  const stopSend = (pid, askId) => {
    const p = project(pid);
    const at = askId ? p.sends.findIndex((x) => x.ask === askId) : 0;
    const [item] = at < 0 ? [] : p.sends.splice(at, 1);
    if (!item) return null;
    item.chargedUnits = item.reply ? generationUnits(BUYER_COST_MICRO / 2) : 0;
    spendCredits(item.chargedUnits, person(item.by), p);
    back(p, item);
    note(p, { by: "slop", text: item.reply ? "Generation stopped. Your message is kept." : "Queued message cancelled.", state: item.reply ? "stopped" : "cancelled", units: item.chargedUnits, size: item.size, billedTo: item.by, retry: item.draft && item.text });
    begin(p);
    return item;
  };
  const land = (p) => {
    const item = p.sends.shift();
    const reply = p.messages.find((m) => m.id === item.reply);
    const units = generationUnits(BUYER_COST_MICRO);
    if (!spendCredits(units, person(item.by), p)) {
      back(p, item);
      note(p, { by: "slop", text: "Not enough points. Your message is kept; no new work started.", state: "failed", kind: item.kind, billedTo: item.by, retry: item.draft && item.text });
      begin(p);
      return;
    }
    if (S().ui.failSend) {
      S().ui.failSend = false;
      back(p, item);
      note(p, { by: "slop", text: FAILED, state: "failed", kind: item.kind, units, size: item.size, billedTo: item.by, retry: item.draft && item.text });
    } else if (item.plan.question) {
      Object.assign(reply, { state: "question", units, size: item.size, billedTo: item.by, suggest: item.plan.suggest });
      p.comments.forEach((c) => { if (item.chips.includes(c.id)) c.state = commentGone(p, c) ? "done" : "queued"; });
    } else {
      const before = parts(p.doc);
      item.plan.run(p.doc);
      const r = commit(p, { kind: item.kind === "story" ? "story" : "send", text: item.plan.rev, by: item.by, units, size: item.size });

      const changed = before.size ? changedIn(before, parts(p.doc)) : [];
      Object.assign(reply, { state: "done", units, size: item.size, billedTo: item.by, rev: r.id, links: item.plan.links, changed });
      if (p.id === S().ui.project && changed.length) Object.assign(S().ui, { screen: element(p, changed[0]).screen, flash: { ids: changed, secs: 4 } });
      p.comments.forEach((c) => { if (item.chips.includes(c.id)) Object.assign(c, { state: "done", rev: r.id }); });
    }
    begin(p);
  };

  /* Sharing: two parts, the design and the app preview, each set on its own. */
  const setShare = (pid, which, patch) => Object.assign(project(pid).share[which], patch);
  const ACCESS_WORDS = { off: ["lock", "Only you"], invite: ["people", "Only people you invite"], link: ["globe", "Anyone with the link"] };
  const accessOf = (p, which) => (p.share[which].on ? p.share[which].mode : "off");
  const shareWords = (p, which) => { const [icon, text] = ACCESS_WORDS[accessOf(p, which)]; return { icon, text }; };
  const shareLink = (p, which) => `https://slop.tech/s/${p.share[which].token}`;
  const invite = (pid, which, email, role = "view") => {
    const p = project(pid);
    const part = p.share[which];
    const as = which === "app" ? "view" : role;
    const was = part.people.find((x) => x.email === email);
    if (was) was.role = as; else part.people.push({ email, role: as });
    part.on = true;
    const inv = { id: `inv-${S().invites.length + 1}`, from: S().meId, project: pid, part: which, role: as, email };
    S().invites.push(inv);
    S().outbox.unshift({ to: email, subject: `${me().name} shared ${p.name} with you`, go: `signin?invite=${inv.id}` });
    return inv;
  };
  const shareTeam = (pid, which, teamId, role = "view") => {
    const part = project(pid).share[which];
    const was = part.teams.find((x) => x.team === teamId);
    if (was) was.role = which === "app" ? "view" : role; else part.teams.push({ team: teamId, role: which === "app" ? "view" : role });
    part.on = true;
  };
  const setRole = (pid, which, key, role) => { const part = project(pid).share[which]; const row = part.people.find((x) => x.email === key) || part.teams.find((x) => x.team === key); if (row) row.role = role; };
  const unshare = (pid, which, key) => { const part = project(pid).share[which]; part.people = part.people.filter((x) => x.email !== key); part.teams = part.teams.filter((x) => x.team !== key); };
  const sharedWith = (p, which) => [
    ...p.share[which].teams.filter((x) => team(x.team)).map((x) => ({ key: x.team, kind: "team", name: team(x.team).name, role: x.role, count: teamPeople(team(x.team)).length })),
    ...p.share[which].people.map((x) => { const who = byEmail(x.email); return { key: x.email, kind: "person", name: who ? who.name : x.email, email: x.email, role: x.role, pending: !who, needsPlan: x.role === "edit" && !!who && !paid(who) }; }),
  ];
  const invitation = (id) => { const inv = S().invites.find((x) => x.id === id); return inv ? { ...inv, from: person(inv.from), project: project(inv.project) } : null; };

  /* The app: one build at a time, a preview, a published version and the one before it. */
  const appState = (p) => {
    const building = p.build && p.build.state === "running";
    if (building) return { key: "building", label: "Building" };
    if (!p.app) return { key: "create", label: "Create app", credits: buildQuote(p) / CREDIT_UNITS, locked: !planOf().builds };
    if (p.cursor !== p.app.builtRev) return { key: "update", label: "Update app", credits: buildQuote(p) / CREDIT_UNITS, dot: "The design has changed since the app was built" };
    if (!p.app.published || p.app.published.n < p.app.preview.n) return { key: "publish", label: "Publish", dot: p.app.published ? "The preview is newer than the published app" : "Not published yet" };
    return { key: "open", label: "Open app" };
  };
  const BRANDS = ["google", "apple", "paypal", "stripe", "amazon", "microsoft", "facebook", "instagram", "netflix"];
  const LOOKS = { 0: "o", 1: "l", 3: "e", 4: "a", 5: "s", 7: "t" };
  const lookalike = (n) => {
    const reads = [n.replace(/-/g, ""), ...n.split("-")].flatMap((w) => [w.replace(/\d/g, (d) => LOOKS[d] || d), w.replace(/\d/g, (d) => (d === "1" ? "i" : LOOKS[d] || d))]);
    return BRANDS.find((b) => reads.some((r) => r.startsWith(b))) || null;
  };
  const nameTrouble = (n, pid) => {
    const brand = lookalike(n);
    return n.length < 3 ? "An app's name needs at least three letters."
      : S().reserved.includes(n) ? `"${n}" is kept back and can't be used.`
      : brand ? `"${n}" looks like ${cap(brand)}'s name, so it can't be used.`
      : S().projects.some((p) => p.id !== pid && p.app && p.app.name === n) || ["booking", "bakery", "salon"].includes(n) ? `"${n}" is already taken.` : null;
  };
  const nameProblem = (name, pid) => {
    const n = slug(name);
    const why = nameTrouble(n, pid);
    if (!why) return null;
    const own = slug((project(pid) || { name: "" }).name);
    const suggestion = [`${n}-app`, own, `${own}-app`, "my-app"].find((x) => x && x !== n && !nameTrouble(x, pid)) || "my-app";
    return { why, suggestion };
  };
  const addresses = (p) => {
    const name = p.app ? p.app.name : slug(p.name);
    const domain = p.domain && p.domain.state === "active" ? p.domain.name : null;
    return { preview: `${name}--preview.slop.tech`, published: `${name}.slop.tech`, domain, live: domain || `${name}.slop.tech` };
  };
  const QUINT = (st) => `module ${st.title.replace(/[^A-Za-z0-9]+(.)?/g, (_, c) => (c ? c.toUpperCase() : ""))} {\n  var step: int\n\n  action init = step' = 0\n  action next = all {\n    step < ${st.steps.length},\n    step' = step + 1,\n  }\n\n  val inOrder = step >= 0 and step <= ${st.steps.length}\n  temporal finishes = eventually(step == ${st.steps.length})\n}`;
  const writeRules = (p, state = "unchecked") => {
    p.doc.stories.forEach((st) => {
      if (p.rules[st.id]) return;
      const texts = [`Every step of ${quote(st.title)} can be reached in order`, st.steps.length > 1 ? `${quote(st.steps[st.steps.length - 1].text)} happens only after ${quote(st.steps[0].text)}` : null, /book/i.test(st.title) ? "A booking cannot overlap another" : null].filter(Boolean);
      p.rules[st.id] = texts.map((text, i) => ({ id: `${st.id}-r${i + 1}`, text, state, quint: QUINT(st) }));
    });
  };
  const checkRules = (p) => Object.values(p.rules).flat().forEach((r, i) => { r.state = i % 3 === 1 ? "tested" : "proved"; });
  /* What a build of the project as it is now would do, step by step; and about how long that takes, the same before and during the build. */
  const buildSteps = (p) => {
    const kind = p.app ? "update" : "create";
    const from = p.app && rev(p, p.app.builtRev) ? rev(p, p.app.builtRev).doc : null;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const changed = { screens: p.doc.screens.filter((sc) => !from || !from.screens.some((x) => same(x, sc))), stories: p.doc.stories.filter((st) => !from || !from.stories.some((x) => same(x, st))) };
    const scope = changed.screens.length || changed.stories.length ? changed : { screens: p.doc.screens, stories: [] };
    const plan = [["Reading your stories"], ...scope.stories.map((st) => [`Planning ${quote(st.title)}`, `Writing the rules for ${quote(st.title)}`])];
    const make = [...scope.screens.map((sc) => `Building ${screenWords(sc)}`), ...(kind === "create" ? ["Setting up sign-in for your app's users", "Setting up where your app keeps things"] : [])];
    const touched = p.doc.stories.filter((st) => scope.stories.includes(st) || st.steps.some((sp) => scope.screens.some((sc) => sc.id === sp.screen)));
    const stale = touched.length ? touched : p.doc.stories;
    const check = stale.flatMap((st) => [`Checking that every step of ${quote(st.title)} works`, ...(/book/i.test(st.title) ? ["Checking that a booking cannot overlap"] : [])]);
    return [plan, make.length ? make : ["Building what changed"], check].flatMap((list, stage) => list.map((words, i) => ({ id: `b${stage}-${i}`, stage, text: [].concat(words)[0], rules: [].concat(words)[1] || null, state: "waiting", left: 2 + stage + (i % 3), fix: stage === 1 && i === 1 ? 2 : 0 })));
  };
  const minutesFor = (steps) => Math.max(1, Math.ceil((steps.filter((x) => x.state !== "done").reduce((n, x) => n + x.left + x.fix, 0) / HELPERS) * BUILD_SECS / 60));
  const buildMinutes = (p) => minutesFor(buildSteps(p));
  const buildQuote = (p) => {
    const steps = buildSteps(p);
    const attempts = steps.length + steps.filter((step) => step.fix).length;
    const seconds = steps.reduce((total, step) => total + step.left + step.fix + 1, 0) * BUILD_SECS;
    return Math.ceil((generationUnits(attempts * BUYER_COST_MICRO) + computeUnits(seconds * 10)) / 20000) * 20000;
  };
  const startBuild = (pid, opts = {}) => {
    const p = project(pid);
    const kind = p.app ? "update" : "create";
    const units = buildQuote(p);
    if (p.build && p.build.state === "running") return { error: "building" };
    if (!planOf().builds) return { error: "plan" };
    if (blocked()) return { error: "paused" };
    if (!canAfford(units)) return { error: "credits", needs: units / CREDIT_UNITS, has: creditsLeft() };
    const name = p.app ? p.app.name : slug(opts.name || p.name);
    const bad = !p.app && nameProblem(name, pid);
    if (bad) return { error: "name", ...bad };
    p.build = { kind, state: "running", name, by: S().meId, fromRev: p.cursor, units, chargedUnits: 0, buyerCostMicro: 0, computeCostMicro: 0, steps: buildSteps(p), helpers: 0, secs: 0, trace: `tr_${slug(p.id)}_${p.nextId++}` };
    return { build: p.build };
  };
  const stageOf = (b) => { const open = b.steps.find((s) => s.state !== "done"); return open ? open.stage : 3; };
  const buildView = (p) => {
    const b = p.build;
    if (!b) return null;
    const stage = b.state === "done" ? 3 : stageOf(b);
    return {
      kind: b.kind, state: b.state, stage, etaMin: minutesFor(b.steps), trace: b.trace,
      stages: STAGES.map((name, i) => ({ name, state: i < stage || b.state === "done" ? "done" : i === stage ? (b.state === "failed" ? "failed" : "working") : "waiting" })),
      lines: b.steps.filter((s) => s.stage === Math.min(stage, 2)).map((s) => ({ id: s.id, text: s.state === "fixing" ? `Tidying up ${s.text.replace(/^(?:Building|Setting up|Checking that) /, "")}. Nothing for you to do` : (advanced() && s.rules) || s.text, state: s.state })),
    };
  };
  const archiveBuild = (p) => {
    const history = p.buildHistory ||= [];
    if (!history.some((build) => build.trace === p.build.trace)) history.push(clone(p.build));
  };
  const finish = (p) => {
    const b = p.build;
    b.steps.forEach((s) => { Object.assign(s, { state: "done", left: 0, fix: 0 }); });
    Object.assign(b, { state: "done", helpers: 0 });
    writeRules(p);
    checkRules(p);
    const n = p.app ? p.app.n + 1 : 1;
    b.version = n;
    archiveBuild(p);
    p.app = { name: b.name, published: null, previous: null, ...p.app, n, builtRev: b.fromRev, preview: { n, rev: b.fromRev, minutesAgo: 0 } };
    p.notice = { kind: "preview-ready", seen: false };
    S().outbox.unshift({ to: person(b.by).email, subject: `${p.name}: your preview is ready`, go: "project/app", project: p.id });
  };
  const advance = (p) => {
    const b = p.build;
    if (!b || b.state !== "running") return false;
    const before = b.steps.map((step) => step.state).join();
    const stage = stageOf(b);
    const steps = clone(b.steps);
    const live = steps.filter((step) => step.stage === stage);
    let attempts = 0;
    live.filter((step) => step.state === "working" || step.state === "fixing").forEach((step) => {
      step.left -= 1;
      if (step.left > 0) return;
      if (step.fix) { Object.assign(step, { state: "fixing", left: step.fix, fix: 0 }); attempts += 1; }
      else step.state = "done";
    });
    live.filter((step) => step.state === "waiting").slice(0, Math.max(0, HELPERS - live.filter((step) => step.state === "working" || step.state === "fixing").length)).forEach((step) => { step.state = "working"; attempts += 1; });
    const buyerCostMicro = b.buyerCostMicro + attempts * BUYER_COST_MICRO;
    const computeCostMicro = b.computeCostMicro + BUILD_SECS * 10;
    const chargedUnits = generationUnits(buyerCostMicro) + computeUnits(computeCostMicro);
    if (chargedUnits > b.units || !spendCredits(chargedUnits - b.chargedUnits, person(b.by), p, b.trace)) {
      Object.assign(b, { state: "failed", helpers: 0, why: "Paid work stopped at the point balance or build estimate. Add points before trying again." });
      archiveBuild(p);
      return true;
    }
    Object.assign(b, { buyerCostMicro, computeCostMicro, chargedUnits, steps, secs: b.secs + BUILD_SECS });
    if (stage === 2 && S().ui.failBuild) { S().ui.failBuild = false; Object.assign(b, { state: "failed", helpers: 0 }); archiveBuild(p); return true; }
    b.helpers = live.filter((step) => step.state === "working" || step.state === "fixing").length;
    if (stage === 0 && live.every((s) => s.state === "done")) writeRules(p);
    if (stageOf(b) === 3) finish(p);
    return before !== b.steps.map((s) => s.state).join() || b.state !== "running";
  };
  const finishBuild = (pid) => { const p = project(pid); for (let i = 0; i < 500 && p.build && p.build.state === "running"; i += 1) advance(p); return p.build; };
  const stopBuild = (pid) => { const p = project(pid); if (p.build && p.build.state === "running") { const build = p.build; build.state = "stopped"; archiveBuild(p); p.build = null; return build; } return null; };
  const dismissBuild = (pid) => { const p = project(pid); if (p.build && p.build.state !== "running") p.build = null; };
  const publish = (pid) => {
    const p = project(pid);
    if (!p.app || p.down.app || blocked()) return null;
    Object.assign(p.app, { previous: p.app.published || p.app.previous, published: { ...p.app.preview, minutesAgo: 0 }, stopped: null });
    return { address: addresses(p).live, text: `Published at ${addresses(p).live}` };
  };
  /* Stop publishing: the app is private again and the preview stays; publishing again brings back the same version. */
  const unpublish = (pid) => {
    const p = project(pid);
    if (!p.app || !p.app.published) return null;
    Object.assign(p.app, { stopped: p.app.published, published: null });
    return { text: `${addresses(p).live} is offline. The preview stays` };
  };
  const republish = (pid) => {
    const p = project(pid);
    if (!p.app || !p.app.stopped || p.app.published || p.down.app || blocked()) return null;
    Object.assign(p.app, { published: { ...p.app.stopped, minutesAgo: 0 }, stopped: null });
    return { text: `Published at ${addresses(p).live} again` };
  };
  const goBack = (pid) => {
    const p = project(pid);
    if (!p.app || !p.app.previous) return null;
    Object.assign(p.app, { published: { ...p.app.previous, minutesAgo: 0 }, previous: p.app.published });
    return { address: addresses(p).live, text: "The previous version is live again" };
  };
  const renameApp = (pid, name) => {
    const p = project(pid);
    const bad = nameProblem(name, pid);
    if (bad) return { error: "name", ...bad };
    p.app.name = slug(name);
    return { address: addresses(p).published };
  };

  /* What staff do to a project or a person: take a shared design, a preview or a published app down with the reason, and put it back; and reports that ask them to. */
  const takeDown = (pid, what, why) => { project(pid).down[what] = { why }; };
  const putBack = (pid, what) => { project(pid).down[what] = null; };
  const downWords = (p, what) => (p.down[what] ? `slop.tech took this down because it ${p.down[what].why}. Reply to the email we sent if we got it wrong.` : "");
  const report = (o) => { const s = S(); const rp = { id: `rp-${s.reports.length + 1}`, minutesAgo: 0, state: "open", down: null, ...o }; s.reports.unshift(rp); return rp; };

  /* Domains: connect one you own, or search and buy one. Prices are per year, in cents. A bought domain is the person's: taken off a project, it waits with them. */
  const ENDINGS = [[".com", 1200, 1450], [".app", 1600, 0], [".studio", 2400, 2400], [".co", 2800, 2800]];
  const searchDomains = (query) => {
    const base = slug(String(query).replace(/\.[a-z.]+$/i, "")).replace(/-/g, "");
    const held = new Set([...S().projects.map((p) => p.domain && p.domain.name), ...S().people.flatMap((x) => x.domains.map((d) => d.name))]);
    return base ? ENDINGS.map(([end, cents, renewalPrice], i) => ({ name: `${base}${end}`, cents, renewalPrice, free: !(i === 0 && base.length < 9) && !held.has(`${base}${end}`) })) : [];
  };
  const nextYear = () => { const d = new Date(); return new Date(d.getFullYear() + 1, d.getMonth(), d.getDate()).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }); };
  const expireDomainOrder = (p) => {
    if (p.domain?.state !== "paying" || p.domain.expiresAt > Date.now()) return false;
    p.domain = null;
    return true;
  };
  const canPayDomain = (p) => S().signedIn && p?.app && p.deletedDays == null && p.owner === S().meId && paid() && !me().suspended;
  const domainCheckout = (p) => canPayDomain(p) && p.domain?.state === "paying" && p.domain.expiresAt > Date.now() && p.domain.owner === p.owner && p.domain.project === p.id ? p.domain : null;
  const startDomainCheckout = (p, name) => {
    if (!canPayDomain(p) || p.domain) return null;
    const hit = searchDomains(name).find((x) => x.name === name && x.free);
    if (!hit) return null;
    p.domain = { state: "paying", name, owner: p.owner, project: p.id, expiresAt: Date.now() + 30 * 60000, cents: hit.cents, renewalPrice: hit.renewalPrice, checkout: `checkout?for=domain&name=${encodeURIComponent(name)}` };
    return p.domain;
  };
  const buyDomain = (pid, name) => {
    const p = project(pid);
    const hit = domainCheckout(p);
    if (!hit || hit.name !== name) return null;
    p.domain = { name, how: "bought", state: "setting-up", record: null, cents: hit.cents, renews: nextYear(), autoRenew: true, left: 4 };
    me().plan.receipts.unshift({ when: "Today", cents: hit.cents, what: name });
    return p.domain;
  };
  const connectDomain = (pid, name) => {
    const p = project(pid);
    const host = name.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    p.domain = { name: host, how: "connected", state: "setting-up", record: { type: "CNAME", name: host.split(".").length > 2 ? host.split(".")[0] : "www", value: addresses(p).published }, cents: 0, renews: null, autoRenew: false, left: 8 };
    return p.domain;
  };
  const removeDomain = (pid) => { const p = project(pid); if (p.domain) Object.assign(p.domain, { state: "disconnecting", left: 3 }); };
  const checkDomain = (pid) => { const d = project(pid).domain; if (d) Object.assign(d, { state: "setting-up", left: d.how === "bought" ? 3 : 8 }); };
  const flagDomain = (pid) => { const d = project(pid).domain; if (d) Object.assign(d, { state: "attention", left: null }); };
  const useDomain = (pid, name) => {
    const p = project(pid);
    const who = person(p.owner);
    const kept = who.domains.find((x) => x.name === name);
    if (!kept) return null;
    who.domains = who.domains.filter((x) => x !== kept);
    p.domain = { ...kept, how: "bought", state: "setting-up", record: null, left: 3 };
    return p.domain;
  };
  /* A bought domain by name: the one on the project, or one its owner keeps for later. */
  const domainOf = (pid, name) => { const p = project(pid); return p.domain && p.domain.name === name ? p.domain : person(p.owner).domains.find((x) => x.name === name) || null; };
  const setAutoRenew = (pid, name, on) => { const d = domainOf(pid, name); if (d) d.autoRenew = !!on; return d; };
  const settleDomain = (p) => {
    if (expireDomainOrder(p)) return true;
    const d = p.domain;
    if (!d || d.left == null) return false;
    d.left -= 1;
    if (d.left > 0) return false;
    if (d.state === "disconnecting") {
      if (d.how === "bought") person(p.owner).domains.push({ name: d.name, cents: d.cents, renews: d.renews, autoRenew: d.autoRenew });
      p.domain = null;
    }
    else Object.assign(d, { state: "active", left: null });
    return true;
  };

  /* One second: sends stream and land, builds move, domains settle. True when the page should be drawn again. */
  const tick = (s) => {
    let changed = expireTeams(s);
    if (s.ui.flash && (s.ui.flash.secs -= 1) <= 0) { s.ui.flash = null; changed = true; }
    s.projects.forEach((p) => {
      if (settingUp(p)) {
        p.provisioned += 1;
        if (!settingUp(p)) begin(p);
        changed = true;
        return;
      }
      const item = p.sends[0];
      if (item) { item.secs += 1; if (item.secs >= item.of) land(p); changed = changed || p.id === s.ui.project; }
      const open = p.id === s.ui.project;
      if (advance(p)) changed = true;
      if (open && p.build && p.build.state === "running") {
        const v = buildView(p);
        VC.setText("build-eta", `About ${ui.plural(v.etaMin, "minute")} left`);
      }
      if (settleDomain(p)) changed = true;
    });
    return changed;
  };

  /* A reload keeps the session: the state is put away when the page goes and taken back when it loads. */
  const KEPT = "slop-prototype";
  const keep = (s) => { try { sessionStorage.setItem(KEPT, JSON.stringify({ ...s, ui: { ...s.ui, menu: null, popover: null, flash: null } })); } catch (e) { return; } };
  const revive = () => {
    let s = null;
    try { s = JSON.parse(sessionStorage.getItem(KEPT) || "null"); } catch (e) { s = null; }
    if (!s) return null;
    const legacySize = (id) => id === "large" || id === "high" ? "high" : "normal";
    s.projects.forEach(expireDomainOrder);
    expireTeams(s);
    const knownIds = new Set();
    for (const who of s.people) {
      if (knownIds.has(who.id)) {
        if (s.signedIn && s.meId === who.id) {
          s.signedIn = false;
          s.ui = freshUI(null, s.ui.theme);
        }
        who.id = newPersonId();
      }
      knownIds.add(who.id);
      const oldId = who.plan.id;
      if (oldId === "p20") who.plan.id = "builder";
      if (who.plan.next === "p20") who.plan.next = "builder";
      if (who.plan.quarters !== undefined) {
        const oldTotal = oldId === "free" ? 40 : oldId === "p20" ? 1200 : oldId === "p100" ? 8000 : 20000;
        who.plan.units = Math.ceil(who.plan.quarters * PLANS.find((plan) => plan.id === who.plan.id).credits * CREDIT_UNITS / oldTotal);
        delete who.plan.quarters;
      }
    }
    if (s.creditVersion !== 2) {
      for (const p of s.projects) {
        for (const item of [...p.sends, ...p.messages, ...p.revisions]) {
          if (item.quarters !== undefined) { item.units = item.quarters ? generationUnits(BUYER_COST_MICRO) : 0; delete item.quarters; }
          else if (item.units) item.units = generationUnits(BUYER_COST_MICRO);
          item.size = legacySize(item.size);
        }
        p.sends.forEach((item) => { item.units = size(item.size).units; });
        if (p.build) {
          p.build.units = buildQuote(p);
          p.build.chargedUnits ??= 0;
          p.build.buyerCostMicro ??= 0;
          p.build.computeCostMicro ??= 0;
          delete p.build.quarters;
        }
      }
    }
    s.creditVersion = 2;
    s.ui.size = legacySize(s.ui.size);
    if (s.ui.wantPlan === "p20") s.ui.wantPlan = "builder";
    Object.defineProperty(s, "me", { get() { return this.people.find((x) => x.id === this.meId); }, enumerable: true, configurable: true });
    s.projects.forEach((p) => p.sends.forEach((item) => { if (item.plan) item.plan = script(p, item); }));
    return s;
  };

  ui.proto = (p, screenId, doc = p.doc) => {
    const sc = doc.screens.find((x) => x.id === screenId) || doc.screens[0];
    return sc ? `<div class="proto t-${doc.theme}" data-proto="${sc.id}">${sc.html}</div>` : "";
  };
  const still = (html) => html.replace(/<(\/?)(?:button|a|label)\b/g, "<$1span").replace(/ data-(?:el|to)="[^"]*"/g, "");
  ui.thumb = (p, screenId, doc) => `<span class="thumb" aria-hidden="true" inert>${still(ui.proto(p, screenId, doc))}</span>`;

  const freshUI = (project, theme = "system") => ({ project, side: "canvas", size: "normal", mode: "use", screen: null, sel: null, hl: [], prompt: "", wantPlan: null, team: null, viewer: { name: "" }, theme, menu: null, dialog: null, dialogArg: null, popover: null, focus: null, reveal: null, open: {}, offline: false, loading: null, failed: null, failNext: false, failSend: false, failBuild: false });
  const seed = () => {
    const paidPlan = (id, units, day) => ({ ...freePlan(), id, units, day, receipts: [{ when: "18 November", cents: PLANS.find((x) => x.id === id).price * 100, what: "Monthly plan" }] });
    const people = [
      { ...newPerson("Mara Lind", "mara@harbourtable.example", "u-mara"), plan: paidPlan("builder", 75000000, 18) },
      { ...newPerson("Jonas Weber", "jonas@studiofriday.example", "u-jonas"), plan: paidPlan("p100", 300000000, 3) },
      newPerson("Priya Raman", "priya@studiofriday.example", "u-priya"),
      newPerson("Tom Okafor", "tom@harbourtable.example", "u-tom"),
    ];
    const mail = (id) => people.find((x) => x.id === id).email;

    const brandBar = (k) => bar(`${k}-bar`, `${k}-brand`, "Harbour Table", "home");
    const now = {
      theme: "olive",
      screens: [
        { id: "home", name: "Home", html: `${bar("h-bar", "h-brand", "Harbour Table", null, `<a data-el="h-menu" data-to="menu">Menu</a><button class="a-btn ghost" data-el="signup" data-to="signup">Sign up</button>`)}<section class="a-hero"><div class="a-col"><h1 data-el="h-title">Dinner by the harbour</h1><p data-el="h-lede">Fresh fish, a wood fire, and a table with your name on it.</p><div class="a-row"><button class="a-btn" data-el="book" data-to="booking">Book a table</button><button class="a-btn ghost" data-el="see-menu" data-to="menu">See the menu</button></div></div>${photo("h-photo", "Harbour at dusk")}</section><section class="a-note" data-el="hours" data-kind="section" data-label="Opening hours"><strong>Open Tuesday to Sunday, 17:00 to 23:00</strong><span>Quay 4, Old Harbour</span></section>` },
        { id: "menu", name: "Menu", html: `${brandBar("m")}<section class="a-page"><h1 data-el="m-title">Tonight's menu</h1><div class="a-grid" data-el="m-list" data-kind="list" data-label="Dishes">${card("m-1", "Grilled sea bream", "Lemon, capers, charred leek")}${card("m-2", "Mussels in cider", "Shallots, thyme, sourdough")}${card("m-3", "Fire-roasted squash", "Whipped feta, hazelnut")}</div><div class="a-row"><button class="a-btn" data-el="m-book" data-to="booking">Book a table</button></div></section>` },
        { id: "booking", name: "Booking", html: `${brandBar("b")}<section class="a-page narrow"><h1 data-el="b-title">Book a table</h1>${field("b-date", "Date", "Friday 12 December")}${pills("b-people", "How many people", ["2", "4", "6", "8"])}${field("b-name", "Your name", "", "Name")}<button class="a-btn" data-el="b-confirm" data-to="done">Confirm booking</button></section>` },
        { id: "done", name: "Confirmation", html: `<section class="a-page narrow center"><div class="a-tick" role="img" aria-label="Booked"></div><h1 data-el="d-title">You're booked</h1><p data-el="d-summary">Friday 12 December, a table for 4. We'll hold it for 15 minutes.</p><button class="a-btn ghost" data-el="d-home" data-to="home">Back to the start</button></section>` },
        { id: "signup", name: "Sign up", html: `${brandBar("s")}<section class="a-page narrow"><h1 data-el="s-title">Become a regular</h1><p data-el="s-lede">Regulars hear about new menus first.</p>${field("s-email", "Email", "", "you@example.com")}<button class="a-btn" data-el="s-send" data-to="home">Send me a link</button></section>` },
      ],
      stories: [
        { id: "st-book", title: "Book a table", as: "diner", want: "book a table for tonight", so: "I know there is a place for me", stale: false, steps: [
          { id: "sp-open", text: "Open the booking page", screen: "home", els: ["book"] },
          { id: "sp-date", text: "Pick a date", screen: "booking", els: ["b-date"] },
          { id: "sp-people", text: "Say how many people", screen: "booking", els: ["b-people"] },
          { id: "sp-name", text: "Give my name", screen: "booking", els: ["b-name"] },
          { id: "sp-confirm", text: "Confirm the booking", screen: "booking", els: ["b-confirm"] },
          { id: "sp-done", text: "See that I'm booked", screen: "done", els: ["d-title", "d-summary"] },
        ] },
        { id: "st-menu", title: "See the menu", as: "diner", want: "see what is on tonight", so: "I can decide to come", stale: false, steps: [
          { id: "sp-menu", text: "Open the menu", screen: "home", els: ["see-menu", "h-menu"] },
          { id: "sp-dishes", text: "Read the dishes", screen: "menu", els: ["m-list"] },
        ] },
        { id: "st-regular", title: "Become a regular", as: "regular", want: "sign up with my email", so: "I hear about new menus first", stale: false, steps: [
          { id: "sp-account", text: "Create an account", screen: "home", els: ["signup"] },
          { id: "sp-email", text: "Give my email", screen: "signup", els: ["s-email"] },
          { id: "sp-link", text: "Get a link to sign in", screen: "signup", els: ["s-send"] },
        ] },
        { id: "st-find", title: "Find the restaurant", as: "visitor", want: "find the address and the opening hours", so: "I can turn up", stale: false, steps: [
          { id: "sp-hours", text: "See the address and opening hours", screen: "home", els: ["hours"] },
        ] },
      ],
    };
    const earlier = (doc, fn) => { const d = clone(doc); fn(d); return d; };
    const say = (doc, id, words) => withEl(doc, id, (n) => { wordsIn(n).textContent = words; });
    const d4 = earlier(now, (d) => say(d, "h-title", "Welcome to Harbour Table"));
    const d3 = earlier(d4, (d) => say(d, "book", "Reserve"));
    const d2 = earlier(d3, (d) => dropEl(d, "b-people"));
    const d1 = earlier(d2, (d) => { dropScreen(d, "menu"); dropEl(d, "see-menu"); dropEl(d, "h-menu"); });
    const harbour = blank("pr-harbour", "Harbour Table", "u-mara", { theme: "olive", screens: [], stories: [] }, 100);
    const at = (doc, o) => { harbour.doc = doc; return commit(harbour, o); };
    commit(harbour, { kind: "start", by: "u-mara", personal: true, text: "started the project", minutesAgo: 4330 });
    const r1 = at(d1, { kind: "send", by: "u-mara", text: "Made the home screen, the booking screen, the confirmation screen and the sign up screen, with the stories 'Book a table', 'Become a regular' and 'Find the restaurant'", units: 200000, minutesAgo: 4320 });
    const r2 = at(d2, { kind: "send", by: "u-mara", text: "Added the Menu screen, two ways to it from the home screen, and the story 'See the menu'", units: 200000, minutesAgo: 2900 });
    const r3 = at(d3, { kind: "send", by: "u-jonas", text: "Added a choice of how many people to the booking screen and the step 'Say how many people' to 'Book a table'", units: 200000, minutesAgo: 1460 });
    at(d4, { kind: "edit", by: "u-jonas", personal: true, text: 'changed "Reserve" to "Book a table"', minutesAgo: 1450 });
    at(now, { kind: "edit", by: "u-mara", personal: true, text: 'changed "Welcome to Harbour Table" to "Dinner by the harbour"', minutesAgo: 35 });
    [
      { by: "u-mara", text: "A booking app for my restaurant, Harbour Table. People pick a date and book a table, and regulars can sign up.", minutesAgo: 4321 },
      { by: "slop", text: "Made the home screen, the booking screen, the confirmation screen and the sign up screen, with the stories 'Book a table', 'Become a regular' and 'Find the restaurant'.", minutesAgo: 4320, units: 200000, rev: r1.id, links: { screens: ["home", "booking", "done", "signup"], stories: ["st-book", "st-regular", "st-find"] } },
      { by: "u-mara", text: "Add a menu page people can open from the first screen.", minutesAgo: 2901 },
      { by: "slop", text: "Added the Menu screen, two ways to it from the home screen, and the story 'See the menu'.", minutesAgo: 2900, units: 200000, rev: r2.id, links: { screens: ["menu", "home"], stories: ["st-menu"] } },
      { by: "u-jonas", text: "Ask how many people are coming when they book.", minutesAgo: 1461 },
      { by: "slop", text: "Added a choice of how many people to the booking screen and the step 'Say how many people' to 'Book a table'.", minutesAgo: 1460, units: 200000, rev: r3.id, links: { screens: ["booking"], stories: ["st-book"] } },
    ].forEach((m) => note(harbour, m));
    Object.assign(harbour.share.design, { on: true, people: [{ email: mail("u-jonas"), role: "edit" }, { email: mail("u-tom"), role: "view" }] });
    Object.assign(harbour, { changedMin: 35, present: ["u-mara", "u-jonas"] });

    const made = (id, name, owner, flavour, minutes, text, own = {}) => {
      const ids = { nextId: 1 };
      const p = blank(id, name, owner, starter(name, { ...FLAVOURS.find((f) => f.id === flavour), ...own }, ids), ids.nextId);
      commit(p, { kind: "send", by: owner, text: madeWords(p.doc), units: 200000, minutesAgo: minutes });
      note(p, { by: owner, text, minutesAgo: minutes + 1 });
      note(p, { by: "slop", text: `${madeWords(p.doc)}.`, minutesAgo: minutes, units: 200000, rev: p.cursor, links: { screens: p.doc.screens.map((sc) => sc.id), stories: p.doc.stories.map((st) => st.id) } });
      p.changedMin = minutes;
      return p;
    };
    const built = (p, name, n, published) => {
      writeRules(p);
      checkRules(p);
      p.app = { name, n, builtRev: p.cursor, preview: { n, rev: p.cursor, minutesAgo: p.changedMin }, published: published ? { n, rev: p.cursor, minutesAgo: p.changedMin } : null, previous: published && n > 1 ? { n: n - 1, rev: p.cursor, minutesAgo: 7200 } : null };
      return p;
    };
    const linden = built(made("pr-linden", "Linden Hair", "u-mara", "salon", 190, "A booking page for my hair salon, Linden Hair."), "linden-hair", 1, false);
    linden.notice = { kind: "preview-ready", seen: false };
    const plants = built(made("pr-plants", "Pocket Plants", "u-mara", "shop", 2880, "A small shop that sells house plants."), "pocket-plants", 3, true);
    plants.domain = { name: "pocketplants.example", how: "bought", state: "active", record: null, cents: 1600, renews: "9 October 2027", autoRenew: true, left: null };
    Object.assign(plants.share.app, { on: true, mode: "link" });
    const old = made("pr-portfolio", "Old Portfolio", "u-mara", "plain", 30240, "A page that shows my work.", { hero: "Things I have made", lede: "Posters, books and the odd website.", items: ["Posters", "Books", "Websites"], verb: "Ask about a project", steps: ["Open the project form", "Say when", "Say what it's about"] });
    old.deletedDays = 12;
    const trail = made("pr-trail", "Trail Notes", "u-jonas", "class", 600, "A booking page for guided walks.", { theme: "olive", hero: "Walks worth getting up for", lede: "Normal groups, good boots, a guide who knows the way.", verb: "Book a walk", choice: "Walk", options: ["Coast path", "Forest loop", "Night walk"], items: ["Coast path", "Forest loop", "Night walk"], want: "book a walk", steps: ["Open the walks", "Pick a day", "Choose a walk"] });
    Object.assign(trail.share.design, { on: true, people: [{ email: mail("u-mara"), role: "edit" }] });
    const rota = made("pr-rota", "Studio Rota", "u-priya", "plain", 9000, "A page where the studio asks for time off.", { theme: "sky", hero: "Ask for time off", lede: "Pick the days, and the rota shows who is in.", verb: "Ask for days off", pick: "Days", value: "22 to 24 December", items: ["This week", "Next week", "Holidays"], steps: ["Open the request form", "Pick the days", "Say what it's about"] });
    Object.assign(rota.share.design, { on: true, teams: [{ team: "t-friday", role: "view" }] });

    return {
      creditVersion: 2,
      signedIn: true,
      meId: "u-mara",
      get me() { return this.people.find((x) => x.id === this.meId); },
      people,
      teams: [
        { id: "t-harbour", name: "Harbour crew", owner: "u-mara", members: [{ email: mail("u-jonas") }, { email: mail("u-tom") }, { email: "sam@harbourtable.example", pending: true }] },
        { id: "t-friday", name: "Studio Friday", owner: "u-jonas", members: [{ email: mail("u-mara") }, { email: mail("u-priya") }] },
      ],
      invites: [{ id: "inv-tom", from: "u-mara", project: "pr-harbour", part: "design", role: "view", email: mail("u-tom") }],
      projects: [harbour, linden, plants, trail, rota, old],
      outbox: [],
      reserved: ["www", "app", "api", "admin", "staff", "slop", "preview", "help", "billing", "stripe", "google", "apple", "paypal"],
      reports: [
        { id: "rp-2", project: "pr-plants", what: "app", by: "A visitor", text: "This uses our shop's name and photos. We are Pocket Plants Ltd and we did not make it.", minutesAgo: 95, state: "open", down: null },
        { id: "rp-1", project: "pr-plants", what: "preview", by: "A visitor", text: "I think this link was sent to me by mistake.", minutesAgo: 1500, state: "open", down: null },
      ],
      ui: freshUI("pr-harbour"),
    };
  };

  return {
    PLANS, OFFERS, TIERS, POINT_UNITS, pointLots, billingNow, periodEnd, nextCycle, renewPlan, topUpPrice, SIZES, CREDIT_UNITS, generationUnits, computeUnits, buildQuote, STAGES, DOMAIN_WORDS, SUGGESTIONS, FAILED, slug, seed, freshUI, tick, keep, revive,
    me, person, planOf, paid, sizeAllowed, sizeNow, blocked, creditsLeft, creditsHeld, canAfford, creditWords, costWords, renewsOn, topUp, planQuote, choosePlan, planRoute, cancelPlan, keepPlan, swapCard, advanced, setAdvanced, setPasskey, passkeys, signIn, signUp, signOut, deleteAccount,
    suspend, reinstate, takeDown, putBack, downWords, report,
    teams, distinguish, deletedTeams, daysLeft, team, teamPeople, createTeam, renameTeam, deleteTeam, restoreTeam, addMember, removeMember, leaveTeam, transferTeam,
    project, projects, access, canEdit, mayView, setupText, openProject, createProject, renameProject, duplicateProject, deleteProject, restoreProject,
    tpl, wordsIn, screens, screenNow, elements, element, shortName, stories, story, storiesOf, sentence, rules, unreached, strandedBy,
    rev, undoable, redoable, undo, redo, revText, undoWords, revisions, restore,
    editText, deleteElement, renameScreen, moveScreen, deleteScreen, saveStory, updateDesign, deleteStory, moveStory,
    queue, commentsOn, commentGone, viewerKey, theirComment, addComment, updateComment, removeComment, restoreComment, send, sending, streamed, stopSend, applyTurn: (pid, turn = {}) => { const out = send(pid, turn); if (out.send) { const p = project(pid); while (p.sends.length) land(p); } return out; },
    setShare, shareWords, shareLink, invite, shareTeam, setRole, unshare, sharedWith, invitation,
    appState, nameProblem, addresses, startBuild, buildView, finishBuild, stopBuild, dismissBuild, buildMinutes, publish, unpublish, republish, goBack, renameApp,
    searchDomains, startDomainCheckout, domainCheckout, buyDomain, connectDomain, removeDomain, checkDomain, flagDomain, useDomain, setAutoRenew,
  };
})();
const VC_SEED = VC.model.seed();
