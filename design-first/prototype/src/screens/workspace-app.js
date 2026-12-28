/*
  The App tab. PRD: App builds and progress; Preview, publish and domains; Advanced mode 6.
    pane "app"       #project/app: before the first build, a build and its progress, a failed build, then design, preview and published side by side.
                     #project/app/domain: find and buy a domain, or connect one the person owns, and its state afterwards.
    part "buildNotice"   the banner over the other tabs when a preview is ready or a build could not be finished.
    dialogs "create-app", "update-app", "rename-app", "stop-build", "remove-domain", and "app-window", the prototype's stand-in for the app opening in a new tab.
    actions the project bar's primary button runs: "app-create", "app-update", "app-publish", "app-open".
    "app-unpublish" (Stop publishing; its toast's Undo runs "app-republish"). A bought domain's renewal and transfer show on the project's domain and on each one kept for later.
  This file's own view state is state.ui.app.
*/
(() => {
  const { ui, esc } = VC;
  const m = VC.model;

  const view = (s) => { s.ui.app = s.ui.app || { name: "", nameFor: null, q: "", qFor: null, way: "buy", own: "", ownWhy: "", screen: null }; return s.ui.app; };
  const draft = (s, p) => {
    const v = view(s);
    if (v.nameFor !== p.id) Object.assign(v, { name: p.app ? p.app.name : m.slug(p.name), nameFor: p.id });
    if (v.qFor !== p.id) Object.assign(v, { q: p.name, qFor: p.id, own: "", ownWhy: "" });
    return v;
  };
  const owns = (p) => m.access(p) === "owner";
  const canPay = (kind) => m.canAfford(m.buildQuote(VC.project()));
  const cost = (kind) => `${kind === "create" ? "Create app" : "Update app"} · ${m.costWords(m.buildQuote(VC.project()))}`;
  const short = (kind) => `Needs ${m.costWords(m.buildQuote(VC.project()))}. You have ${m.creditsLeft()}. They return on ${m.renewsOn()}.`;
  const shortNote = (kind) => `<p class="small quiet">${short(kind)} <a href="#pricing" data-go="pricing">See plans</a></p>`;
  const docAt = (p, ver) => { const r = ver && m.rev(p, ver.rev); return r ? r.doc : p.doc; };
  const stamp = (ver, word) => `Version ${ver.n} · ${word} ${ui.ago(ver.minutesAgo)}`;
  const wrap = (html) => `<div class="ap-pane"><div class="ap-in">${html}</div></div>`;
  const toApp = (s) => { s.ui.side = "canvas"; VC.go("project/app"); };
  const SORRY = {
    building: () => "The app is already being built",
    plan: () => "App builds come with the paid plans",
    credits: (out) => `Needs ${ui.credits(out.needs)}. You have ${out.has}.`,
    name: (out) => out.why,
    paused: () => m.blocked(),
  };
  const start = (s, p, name) => {
    const out = m.startBuild(p.id, name ? { name } : {});
    if (out.error) { VC.toast(SORRY[out.error](out)); return false; }
    toApp(s);
    return true;
  };

  /* Design, preview and published, left to right: where each one is, and the one press that brings the next in step. */
  const mark = (state) => `<span class="ap-mark">${state === "done" ? `<span class="tone-ok" role="img" aria-label="Done">${ui.icon("check", 14)}</span>` : state === "working" ? ui.dot("run", "Working") : state === "fixing" ? ui.dot("run", "Tidying up") : state === "failed" ? ui.dot("fail", "Stopped here") : ui.dot("off", "Waiting")}</span>`;
  const node = (name, shot, lines, acts = "", after = "") => `<li class="ap-node">${shot}<div class="stack ap-text"><div class="stack tight"><span class="small quiet">${name}</span>${lines}</div>${acts ? `<div class="row wrap">${acts}</div>` : ""}${after}</div></li>`;
  const arrow = (ahead) => `<li class="ap-link${ahead ? " ahead" : ""}" aria-hidden="true">${ui.icon("arrow", 18)}</li>`;
  const hole = (icon) => `<span class="ap-shot none" aria-hidden="true">${ui.icon(icon, 20)}</span>`;
  const shot = (p, which, ver, words) => `<button type="button" class="plain ap-shot" data-act="app-open" data-which="${which}" aria-label="${esc(words)}">${ui.thumb(p, null, docAt(p, ver))}</button>`;
  const address = (which, text) => `<button type="button" class="plain link ap-wrap" data-act="app-open" data-which="${which}">${esc(text)}</button>`;
  const designNode = (p) => node("Design",
    `<a class="ap-shot" href="#project/design" data-act="open-tab" data-tab="design" aria-label="Open the design">${ui.thumb(p)}</a>`,
    `<strong>${ui.plural(p.doc.screens.length, "screen")}, ${ui.plural(p.doc.stories.length, "story")}</strong><span class="small quiet">Changed ${ui.ago(p.changedMin)}</span>`);

  const track = (s, p, st) => {
    const a = p.app;
    const adr = m.addresses(p);
    if (!a) {
      return `<ol class="ap-track">${designNode(p)}${arrow()}
        ${node("Preview", hole("lock"), `<strong>A private place to try it</strong><span class="small quiet ap-wrap">${esc(adr.preview)}</span>`)}${arrow()}
        ${node("Published", hole("globe"), `<strong>Open to anyone, when you say so</strong><span class="small quiet ap-wrap">${esc(adr.published)}</span>`)}</ol>`;
    }
    const building = st.key === "building";
    const ahead = p.cursor !== a.builtRev;
    const behind = !a.published || a.published.n < a.preview.n;
    const who = m.shareWords(p, "app");
    const preview = node("Preview", shot(p, "preview", a.preview, "Open the preview"),
      `${address("preview", adr.preview)}<span class="small quiet">${stamp(a.preview, "built")}</span>
        <span class="row tight small quiet">${ui.icon(p.down.preview ? "lock" : who.icon, 14)}<span>${p.down.preview ? "Taken down. Only you can open it" : who.text}</span></span>
        ${building ? `<span class="normal">A newer one is being built.</span>` : ahead ? `<span class="normal">The design has changed since.</span>` : ""}`,
      `${ahead && !building ? ui.btn(cost("update"), "app-update", { size: "sm", kind: st.key === "update" ? "primary" : "", data: { now: 1 }, disabled: !canPay("update"), dot: st.key === "update" ? st.dot : "" }) : ""}
        ${ui.btn("Open", "app-open", { size: "sm", data: { which: "preview" }, label: "Open the preview" })}${ui.btn("Share", null, { size: "sm", go: "project/app?dialog=share", label: "Share the preview" })}`,
      ahead && !building && !canPay("update") ? shortNote("update") : "");
    const publish = (kind) => ui.btn("Publish", "app-publish", { size: "sm", kind, dot: st.key === "publish" ? st.dot : "" });
    const published = p.down.app
      ? node("Published", hole("lock"), `<strong>Taken down</strong><span class="small ap-wrap">${esc(m.downWords(p, "app"))}</span>`)
      : a.published
      ? node("Published", shot(p, "live", a.published, "Open the published app"),
        `${address("live", adr.live)}<span class="small quiet">${stamp(a.published, "published")}</span>
          <span class="row tight small quiet">${ui.icon("globe", 14)}<span>Open to anyone</span></span>${behind ? `<span class="normal">The preview is newer.</span>` : ""}`,
        `${behind ? publish(st.key === "publish" ? "primary" : "") : ""}${ui.btn("Open", "app-open", { size: "sm", kind: st.key === "open" ? "primary" : "", data: { which: "live" }, label: "Open the published app" })}${owns(p) ? ui.btn("Stop publishing", "app-unpublish", { size: "sm", kind: "ghost" }) : ""}`)
      : node("Published", hole("globe"), `<strong>${a.stopped ? "Not published" : "Not published yet"}</strong><span class="small quiet ap-wrap">Publishing opens it to anyone at ${esc(adr.live)}. Publishing uses no credits.</span>`, publish(st.key === "publish" ? "primary" : ""));
    return `<ol class="ap-track">${designNode(p)}${arrow(ahead)}${preview}${arrow(behind)}${published}</ol>`;
  };

  /* Before the first build: what Create app does, how long it tends to take and what it uses. */
  const intro = (s, p, st) => {
    if (!p.doc.screens.length) return ui.empty("Nothing to build yet. Describe your app in the chat, and come back when you like what you see.", ui.btn("Go to the design", "open-tab", { data: { tab: "design" } }));
    const ok = canPay("create");
    const action = st.locked
      ? `<div class="stack"><p>App builds come with the paid plans. Your design and stories stay yours to keep working on.</p><div class="row">${ui.btn("See plans", null, { go: "pricing", kind: "primary", size: "lg" })}</div></div>`
      : `<div class="stack"><div class="row">${ui.btn(cost("create"), "app-create", { kind: "primary", size: "lg", disabled: !ok })}</div>${ok ? "" : shortNote("create")}</div>`;
    return `<div class="stack ap-lede"><h2>Make it a real app</h2>
        <p class="quiet">Your design becomes a working app at its own address, in about ${ui.plural(m.buildMinutes(p), "minute")}. We email you when it is ready.</p></div>
      ${track(s, p, st)}${action}`;
  };

  /* A build: the four stages, what the helpers are doing under the current one, and never a log. */
  const stages = (p, v) => `<ol class="ap-stages">${v.stages.map((x, i) => {
    const steps = p.build.steps.filter((sp) => sp.stage === i);
    const done = x.state === "done" ? 1 : steps.length ? steps.reduce((n, sp) => n + (sp.state === "done" ? 1 : sp.state === "waiting" ? 0 : 0.4), 0) / steps.length : 0;
    return `<li data-state="${x.state}"${x.state === "working" || x.state === "failed" ? ' aria-current="step"' : ""}>${ui.meter(done, 1, x.state === "failed" ? "fail" : x.state === "working" ? "brand" : "", x.name, x.state === "done" ? "Done" : x.state === "failed" ? "Stopped here" : x.state === "working" ? "Working" : "Waiting")}<span>${x.name}</span></li>`;
  }).join("")}</ol>`;
  const progress = (s, p, v) => `<section class="card stack loose ap-build" aria-label="${v.kind === "create" ? "Creating your app" : "Updating your app"}">
      <div class="row between"><h2>${v.kind === "create" ? "Creating your app" : "Updating your app"}</h2>${ui.btn("Stop", "open-dialog", { kind: "ghost", size: "sm", icon: "stop", data: { name: "stop-build" } })}</div>
      ${stages(p, v)}
      <p class="ap-eta" data-tick="build-eta">About ${ui.plural(v.etaMin, "minute")} left</p>
      <ul class="ap-lines">${v.lines.map((l) => `<li data-state="${l.state}">${mark(l.state)}<span>${esc(l.text)}</span></li>`).join("")}</ul>
      <p class="small quiet">${m.creditWords(p.build.chargedUnits)} used · ${m.creditWords(p.build.units - p.build.chargedUnits)} reserved</p>
      <p class="small quiet">Keep designing, or close the tab. An email tells you when the preview is ready.</p>
    </section>`;
  const failure = (s, p, v) => `<section class="card stack loose ap-build" role="alert">
      ${stages(p, v)}
      ${p.build.why ? `<p>${esc(p.build.why)}</p>` : ""}
      <p class="small quiet">${m.creditWords(p.build.chargedUnits)} used; unused points released.</p>
      <div class="stack tight"><h2>Something went wrong.</h2><p class="quiet">Usage before the failure was charged${p.app ? ", and your preview and published app are as they were" : ""}. Our team has been told.</p></div>
      <div class="row">${ui.btn("Try again", "app-retry")}${ui.btn("Close", "app-dismiss", { kind: "ghost" })}</div>
    </section>`;

  /* After a build: the name, the domain, the way back, and what comes with every app. */
  const TONE = { paying: "wait", "setting-up": "run", active: "ok", attention: "wait", disconnecting: "off" };
  const details = (s, p) => {
    const a = p.app;
    const d = p.domain;
    const adr = m.addresses(p);
    const mine = owns(p);
    const down = !!p.down.app;
    const word = d && (down ? "Paused while the app is taken down" : m.DOMAIN_WORDS[d.state]);
    const row = (key, value, action = "") => `<li class="ap-row"><span class="ap-key small quiet">${key}</span><span class="grow stack tight">${value}</span>${action}</li>`;
    return `<ul class="card flush list">
      ${row("Address", `<strong class="ap-wrap">${esc(adr.published)}</strong>`, mine ? ui.btn("Change", "app-rename-open", { size: "sm", label: "Change the app's address" }) : "")}
      ${row("Domain", d ? `<span class="row tight">${ui.dot(down ? "off" : TONE[d.state], word)}<strong class="ap-wrap">${esc(d.name)}</strong></span><span class="small quiet">${word}</span>` : `<span class="quiet">An address of your own, like yourname.com</span>`,
        mine ? ui.btn(d ? "Manage" : "Add a domain", null, { size: "sm", go: "project/app/domain", label: d ? "Manage the domain" : "" }) : "")}
      ${!down && a.previous && a.published && a.previous.n < a.published.n ? row("Previous", `<span>${stamp(a.previous, "published")}</span><span class="small quiet">Going back changes the app, not what its users have saved.</span>`, ui.btn("Go back to the previous version", "app-goback", { size: "sm" })) : ""}
    </ul>`;
  };

  /* Advanced mode only: what each stage did, and the code. */
  const technical = (s, p) => {
    if (!m.advanced()) return "";
    const b = p.build;
    const rules = Object.values(p.rules).flat();
    const count = (state) => rules.filter((r) => r.state === state).length;
    const from = p.app && m.rev(p, p.app.builtRev);
    const rows = [
      p.app ? ["Version", `${p.app.n}${from ? `, built from "${esc(m.revText(from))}"` : ""}`] : null,
      b ? ["Trace", `<code>${esc(b.trace)}</code>`] : null,
      rules.length ? ["Rules", `${rules.length}: ${ui.list([["proved", "proved"], ["tested", "tested"], ["failing", "failing"], ["unchecked", "not checked yet"]].filter(([k]) => count(k)).map(([k, word]) => `${count(k)} ${word}`))}${rules.some((r) => r.state !== "unchecked") ? '<p class="small quiet">Results from build scripts</p>' : ""}`] : null,
      ["Models", "Chosen by each stage, through the slop.tech gateway. Every call is recorded under the trace."],
    ].filter(Boolean);
    const stage = (name, i) => {
      const steps = b.steps.filter((sp) => sp.stage === i);
      const done = steps.filter((sp) => sp.state === "done").length;
      return `<tr><td>${name}</td><td class="num">${done} of ${steps.length}</td><td>${steps.some((sp) => sp.state === "fixing") ? "repairing" : done === steps.length ? "done" : steps.some((sp) => sp.state === "working") ? "running" : b.state === "failed" && m.buildView(p).stage === i ? "failed" : "waiting"}</td></tr>`;
    };
    return ui.disclosure("app-technical", "Technical detail", `<dl class="ap-facts">${rows.map(([k, v]) => `<div><dt class="small quiet">${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
      ${b ? `<div class="scroll-x"><table class="table"><thead><tr><th>Stage</th><th>Steps done</th><th>State</th></tr></thead><tbody>${m.STAGES.slice(0, 3).map(stage).join("")}</tbody></table></div>` : ""}
      ${p.app ? `<div class="row">${ui.btn("Download app code", "app-download", { size: "sm", icon: "download" })}</div>` : ""}`);
  };

  const appPage = (s, p) => {
    const st = m.appState(p);
    const v = m.buildView(p);
    const top = v && v.state === "running" ? progress(s, p, v) : v && v.state === "failed" ? failure(s, p, v) : "";
    if (!p.app) return wrap(top ? top + technical(s, p) : intro(s, p, st));
    return wrap(`<h2 class="sr">Your app</h2>${top}${p.build?.state === "done" ? `<p class="small quiet">${m.creditWords(p.build.chargedUnits)} used for this build; unused points released.</p>` : ""}${track(s, p, st)}<p class="small quiet">Anything saved in the preview stays in the preview. Your published app keeps its own.</p>${details(s, p)}${technical(s, p)}`);
  };

  /* Domain: buy one here, or connect one the person owns; then its state in four plain words. */
  let transferFor = null;
  VC.on("app-domain-code", (el) => { transferFor = transferFor === el.dataset.name ? null : el.dataset.name; });
  const transferCode = (d) => `SLOP-${m.slug(d.name).replace(/-/g, "").toUpperCase().slice(0, 8)}-7K2M`;
  const COMPANIES = [["GoDaddy", "My Products, then DNS beside the domain, then Add New Record"], ["Namecheap", "Domain List, then Manage, then Advanced DNS, then Add New Record"], ["Squarespace Domains", "the domain, then DNS, then Add record"], ["Cloudflare", "the domain, then DNS, then Records, then Add record, with Proxy status set to DNS only"]];
  const steps = (d) => `To connect ${d.name} to my app, please add this record where the domain is managed:\nType: ${d.record.type}\nName (or Host): ${d.record.name}\nValue (or Points to): ${d.record.value}`;
  const record = (d) => `<div class="ap-record"><dl><div><dt class="small quiet">Type</dt><dd>${esc(d.record.type)}</dd></div><div><dt class="small quiet">Name, or Host</dt><dd>${esc(d.record.name)}</dd></div><div><dt class="small quiet">Value, or Points to</dt><dd class="ap-wrap">${esc(d.record.value)}</dd></div></dl><div class="row wrap"><button type="button" class="btn sm" data-act="copy" data-text="${esc(d.record.value)}">${ui.icon("copy", 14)}<span>Copy value</span></button><button type="button" class="btn ghost sm" data-act="copy" data-text="${esc(steps(d))}">${ui.icon("mail", 14)}<span>Copy the steps to send someone</span></button></div></div>
    ${ui.disclosure("app-domain-where", "Where do I add it?", `<ul class="stack tight small">${COMPANIES.map(([who, where]) => `<li><strong>${who}:</strong> ${esc(where)}.</li>`).join("")}<li>Somewhere else: look for the domain's settings and a list of records.</li></ul>`)}`;
  /* A bought domain stays the person's: its renewal and the way to move it out show wherever it is listed. */
  let renewalQuote = null;
  VC.on("app-domain-quote", (el) => {
    const name = el.dataset.name;
    renewalQuote = { name, cents: m.searchDomains(name).find((x) => x.name === name)?.renewalPrice };
  });
  const yearly = (d) => `<div class="stack ap-yearly">
      ${ui.toggle({ id: `app-domain-renew-${m.slug(d.name)}`, label: "Renew every year", note: d.autoRenew ? `Expires ${d.renews}. The registrar sets the price at renewal. We charge your card five days before expiry. A reminder comes 30 days and 7 days before.` : `It stops working after ${d.renews} unless you switch this back on.`, act: "app-domain-renew", data: { name: d.name }, on: d.autoRenew })}
      <div class="row wrap">${ui.btn(renewalQuote?.name === d.name ? "Recheck price" : "Check renewal price", "app-domain-quote", { size: "sm", data: { name: d.name } })}
        <span role="status" class="small">${renewalQuote?.name !== d.name ? "" : renewalQuote.cents > 0 ? `Estimated renewal ${ui.usd(renewalQuote.cents)} for one year` : "Renewal price unavailable."}</span></div>
      ${ui.disclosure(`app-domain-move-${m.slug(d.name)}`, "Move it to another company", `<p class="normal">It is registered in your name. You can transfer your domain with or without a plan once the registrar’s transfer lock expires. Requesting a code unlocks the domain. Only give this code to the company you’re moving to.</p>
        ${transferFor === d.name ? ui.copy(transferCode(d), "Copy code") : ""}
        ${ui.btn(transferFor === d.name ? "Hide code" : "Get the transfer code", "app-domain-code", { size: "sm", data: { name: d.name } })}`)}
    </div>`;
  const domainState = (s, p) => {
    const d = p.domain;
    const adr = m.addresses(p);
    const bought = d.how === "bought";
    const say = {
      "setting-up": bought ? "Being set up for you. There is nothing to add, and it takes a few minutes." : `Add this one record where you bought ${d.name}. We keep looking, and switch it on as soon as we see it.`,
      active: `${p.app.published ? "Your app answers here" : "Your app will answer here once you publish it"}, and ${adr.published} sends visitors here.`,
      attention: bought ? "The yearly payment didn't go through. Update your card, then try again." : "We can't see the record yet. Check that it matches exactly, then check again.",
      disconnecting: `Being disconnected. Your app stays at ${adr.published}.`,
    }[d.state];
    const showRecord = !bought && (d.state === "setting-up" || d.state === "attention");
    const fix = d.state !== "attention" ? "" : bought
      ? `<div class="row wrap">${ui.btn("Update card", null, { go: "portal", size: "sm" })}${ui.btn("Try again", "app-domain-check", { size: "sm" })}</div>`
      : `<div class="row">${ui.btn("Check again", "app-domain-check", { size: "sm" })}</div>`;
    const kept = bought && d.state !== "disconnecting" ? yearly(d) : "";
    return `<section class="card stack loose">
        <div class="stack tight"><span class="row tight small">${ui.dot(TONE[d.state], m.DOMAIN_WORDS[d.state])}<span>${m.DOMAIN_WORDS[d.state]}</span></span><p class="ap-domain ap-wrap">${esc(d.name)}</p></div>
        <p>${esc(say)}</p>${showRecord ? record(d) : ""}${fix}
        ${d.state === "active" && p.app.published ? `<div class="row">${ui.btn("Open", "app-open", { size: "sm", data: { which: "live" }, label: `Open ${d.name}` })}</div>` : ""}
        ${kept}
      </section>
      ${d.state === "disconnecting" ? "" : `<div class="row">${ui.btn("Stop using this domain", "open-dialog", { kind: "ghost danger", size: "sm", data: { name: "remove-domain" } })}</div>`}`;
  };
  VC.on("app-domain-buy", (el) => {
    const pending = m.startDomainCheckout(VC.project(), el.dataset.name);
    if (pending) VC.go(pending.checkout);
    else VC.toast("That domain checkout is unavailable.");
  });
  const finder = (s, p) => {
    const v = draft(s, p);
    const found = m.searchDomains(v.q);
    const kept = m.person(p.owner).domains;
    const buy = `<div class="stack">
        ${ui.input({ id: "app-domain-q", model: "ui.app.q", live: true, placeholder: "yourname", label: "Search for a domain" })}
        ${found.length ? `<ul class="card flush list">${found.map((x) => `<li class="ap-row"><strong class="grow ap-wrap">${esc(x.name)}</strong>${x.free
          ? `<span class="stack tight num"><span>${ui.usd(x.cents)} for the first year</span><span class="small quiet">${x.renewalPrice > 0 ? `Estimated renewal ${ui.usd(x.renewalPrice)} a year` : "Renewal price not quoted"}</span></span>${ui.btn("Buy", "app-domain-buy", { size: "sm", data: { name: x.name }, label: `Buy ${x.name} for ${ui.usd(x.cents)} the first year` })}`
          : `<span class="quiet">${kept.some((k) => k.name === x.name) ? "Yours already" : "Taken"}</span>`}</li>`).join("")}</ul>` : `<p class="small quiet">Type a name to see what is free.</p>`}
        <p class="small quiet">Unless you switch off renewal, it renews each year at cost, with a reminder first. Renewal prices can change. It is registered in your name, and you can move it elsewhere once the registrar’s transfer lock expires.</p>
      </div>`;
    const own = `<form class="stack" data-submit="app-domain-connect">
        <div class="row top">${ui.input({ id: "app-domain-own", model: "ui.app.own", placeholder: "yourname.com", label: "Your domain", invalid: !!v.ownWhy })}${ui.btn("Connect", null, { submit: true })}</div>
        ${v.ownWhy ? `<p class="small tone-fail" role="alert">${esc(v.ownWhy)}</p>` : ""}
        <p class="small quiet">Next you get one record to add where you bought it. That is all there is to do.</p>
      </form>`;
    const yours = kept.length ? `<section class="stack tight" aria-label="Domains you bought"><h3 class="small quiet">Yours already</h3><ul class="card flush list">${kept.map((x) => `<li class="stack ap-kept"><span class="row"><strong class="grow ap-wrap">${esc(x.name)}</strong>${ui.btn("Use it here", "app-domain-use", { size: "sm", data: { name: x.name }, label: `Use ${x.name} here` })}</span>${yearly(x)}</li>`).join("")}</ul></section>` : "";
    return `${yours}${ui.seg("ui.app.way", [["buy", "Find a new one"], ["own", "Use one I own"]], { label: "How to add a domain" })}${v.way === "own" ? own : buy}`;
  };
  const domainPage = (s, p) => {
    const head = `<div class="stack tight"><a class="row tight small ap-back" href="#project/app" data-go="project/app">${ui.icon("back", 14)}<span>App</span></a><h2>Domain</h2></div>`;
    draft(s, p);
    if (!p.app) return wrap(`${head}${ui.empty("A domain goes on an app. Create the app first, then give it an address of your own.", ui.btn("Go to App", null, { go: "project/app" }))}`);
    if (!owns(p)) return wrap(`${head}${ui.empty(`Only ${m.person(p.owner).name}, who owns this project, can change its domain.`)}`);
    if (p.domain?.state === "paying") {
      const pending = m.domainCheckout(p);
      return wrap(`${head}<section class="card stack"><h3 class="ap-wrap">${esc(p.domain.name)}</h3><p>Waiting for payment. Checkout stays open for 30 minutes. Registration starts once Stripe confirms payment.</p>
        ${pending ? ui.btn(`Continue checkout · ${ui.usd(pending.cents)}`, null, { kind: "primary", go: pending.checkout }) : ""}</section>`);
    }
    return wrap(`${head}${p.domain ? domainState(s, p) : finder(s, p)}`);
  };

  VC.pane("app", { title: "App", enter: () => { transferFor = null; renewalQuote = null; }, render: (s, p, r) => (r.segs[1] === "domain" ? domainPage(s, p) : appPage(s, p)) });

  VC.part("buildNotice", (s, p) => {
    if (!p || VC.tab() === "app") return "";
    if (p.build && p.build.state === "failed") return `<div class="banner" role="alert">${ui.dot("fail", "Failed")}<span class="grow">The app could not be ${p.build.kind === "create" ? "created" : "updated"}. Usage before the failure was charged.</span>${ui.btn("Try again", "app-retry", { size: "sm" })}${ui.btn("", "app-dismiss", { kind: "ghost icon", size: "sm", icon: "x", label: "Dismiss" })}</div>`;
    if (p.app && p.notice && !p.notice.seen) return `<div class="banner" role="status">${ui.dot("ok", "Ready")}<span class="grow">Your preview is ready.</span>${ui.btn("Open preview", "app-open", { size: "sm", data: { which: "preview" } })}${ui.btn("", "app-notice-seen", { kind: "ghost icon", size: "sm", icon: "x", label: "Dismiss" })}</div>`;
    return "";
  });
  VC.tick((s) => {
    const r = VC.route();
    const p = r.name === "project" && r.seg === "app" ? VC.project() : null;
    if (!p || !p.notice || p.notice.seen) return false;
    p.notice.seen = true;
    VC.toast("Your preview is ready", { act: "app-open", data: { which: "preview" }, label: "Open" });
    return false;
  });

  /* The app's name is its address: asked once before the first build, changeable afterwards. */
  const nameField = (v, bad) => `<div class="stack tight"><label class="field"><span>Address</span><span class="ap-address">${ui.input({ id: "app-name", model: "ui.app.name", live: true, invalid: !!bad })}<span class="quiet">.slop.tech</span></span></label>
      ${m.slug(v.name) === v.name.trim() ? "" : `<p class="small ap-wrap"><span class="quiet">It will be </span><strong>${esc(m.slug(v.name) || "name")}.slop.tech</strong></p>`}
      ${bad ? `<p class="small tone-fail" role="alert">${esc(bad.why)} <button type="button" class="plain link" data-act="app-name-use" data-name="${esc(bad.suggestion)}">Use ${esc(bad.suggestion)}</button></p>` : ""}</div>`;
  const closeRow = (button) => `<div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${button}</div>`;
  VC.dialog("create-app", {
    title: "Create app",
    render: (s) => {
      const p = VC.project();
      if (!p) return "";
      const st = m.appState(p);
      if (st.key !== "create") return `<div class="stack loose"><p>${st.key === "building" ? "This project's app is being built." : "This project already has an app."}</p>${closeRow(ui.btn("Go to App", null, { go: "project/app" }))}</div>`;
      if (st.locked) return `<div class="stack loose"><p>App builds come with the paid plans. Your design and stories stay yours to keep working on.</p>${closeRow(ui.btn("See plans", null, { go: "pricing", kind: "primary" }))}</div>`;
      if (!p.doc.screens.length) return `<div class="stack loose"><p>There is nothing to build yet. Describe your app in the chat first.</p>${closeRow(ui.btn("Go to the design", "open-tab", { data: { tab: "design" } }))}</div>`;
      const v = draft(s, p);
      const bad = m.nameProblem(v.name, p.id);
      const ok = canPay("create");
      return `<form class="stack loose" data-submit="app-start">
        ${nameField(v, bad)}
        <p class="small quiet">It is built from your design and stories as they are now. The estimate is reserved before work starts. Generation, compute and repairs use points as they run. Work stops at the estimate or an empty balance; unused points are released.</p>
        ${ok ? "" : shortNote("create")}
        ${closeRow(ui.btn(cost("create"), null, { kind: "primary", submit: true, disabled: !!bad || !ok }))}
      </form>`;
    },
  });
  const changes = (p) => {
    const list = [];
    let r = m.rev(p);
    for (; r && r.id !== p.app.builtRev; r = m.rev(p, r.parent)) list.push(r);
    return r ? list : null;
  };
  VC.dialog("update-app", {
    title: "Update app",
    render: (s) => {
      const p = VC.project();
      if (!p || !p.app) return "";
      if (m.appState(p).key !== "update") return `<div class="stack loose"><p>The app already matches the design.</p>${closeRow(ui.btn("Go to App", null, { go: "project/app" }))}</div>`;
      const list = changes(p);
      const ok = canPay("update");
      return `<div class="stack loose">
        <div class="stack tight"><p>${list ? "Since the app was built:" : "The design went back to an earlier version than the app was built from."}</p>
          ${list ? `<ul class="ap-changes">${list.slice(0, 5).map((r) => `<li>${esc(m.revText(r))}</li>`).join("")}${list.length > 5 ? `<li class="quiet">and ${list.length - 5} more</li>` : ""}</ul>` : ""}</div>
        <p class="small quiet">Helpers build only what changed, then check it. Your published app stays as it is until you publish.</p>
        ${ok ? "" : shortNote("update")}
        ${closeRow(ui.btn(cost("update"), "app-update", { kind: "primary", data: { now: 1 }, disabled: !ok }))}
      </div>`;
    },
  });
  VC.dialog("rename-app", {
    title: "Change the app's address",
    render: (s) => {
      const p = VC.project();
      if (!p || !p.app) return "";
      const v = draft(s, p);
      const same = m.slug(v.name) === p.app.name;
      const bad = same ? null : m.nameProblem(v.name, p.id);
      const adr = m.addresses(p);
      return `<form class="stack loose" data-submit="app-rename">
        ${nameField(v, bad)}
        <p class="small ap-wrap">${esc(adr.published)} and ${esc(adr.preview)} will stop working. Anyone who kept the old address will need the new one. People signed in to your app sign in again.</p>
        ${closeRow(ui.btn("Change address", null, { kind: "primary", submit: true, disabled: same || !!bad }))}
      </form>`;
    },
  });
  VC.dialog("stop-build", {
    title: "Stop building?",
    render: () => ui.confirm({ text: "Work already done uses points. Stopping releases the unused estimate and keeps your existing preview. You can start again whenever you like.", cancel: "Keep going", button: "Stop", act: "app-stop", kind: "danger" }),
  });
  VC.dialog("remove-domain", {
    title: "Stop using this domain?",
    render: () => {
      const p = VC.project();
      if (!p || !p.domain) return "";
      return ui.confirm({ text: `Your app stays at ${m.addresses(p).published}. ${p.domain.how === "bought" ? `${p.domain.name} stays yours, and waits under Domain for when you want it again.` : `You can remove the record for ${p.domain.name} afterwards.`}`, button: "Stop using it", act: "app-domain-remove", kind: "danger" });
    },
  });
  VC.dialog("app-window", {
    wide: true,
    title: (s, arg) => (arg === "live" ? "Your app" : "Preview"),
    render: (s, arg) => {
      const p = VC.project();
      if (!p || !p.app) return "";
      const live = arg === "live" && !!p.app.published;
      const ver = live ? p.app.published : p.app.preview;
      const doc = docAt(p, ver);
      const sc = doc.screens.find((x) => x.id === view(s).screen) || doc.screens[0];
      const adr = m.addresses(p);
      const where = live ? adr.live : adr.preview;
      return `<div class="ap-win"><div class="ap-win-bar">${ui.icon(live ? "globe" : "lock", 14)}<span class="clip grow">${esc(where)}</span><button type="button" class="btn sm" data-act="copy" data-text="https://${esc(where)}">${ui.icon("copy", 14)}<span>Copy address</span></button></div>
        <div class="ap-win-body" data-scroll="app-window-${sc ? esc(sc.id) : ""}">${ui.proto(p, sc && sc.id, doc)}</div></div>
        <p class="small quiet">${stamp(ver, live ? "published" : "built")}</p>`;
    },
  });
  document.addEventListener("click", (ev) => {
    const el = ev.target.closest && ev.target.closest(".ap-win [data-to]");
    if (!el) return;
    ev.preventDefault();
    view(VC.state).screen = el.dataset.to;
    VC.render();
  });

  VC.on("app-create", () => {
    const s = VC.state;
    const p = VC.project();
    if (!p) return;
    const st = m.appState(p);
    if (st.key !== "create" || st.locked || !p.doc.screens.length) { toApp(s); return; }
    Object.assign(view(s), { name: m.slug(p.name), nameFor: p.id });
    VC.openDialog("create-app");
  });
  VC.on("app-start", () => {
    const s = VC.state;
    const p = VC.project();
    if (p && !start(s, p, draft(s, p).name)) s.ui.focus = "app-name";
  });
  VC.on("app-name-use", (el) => { const s = VC.state; view(s).name = el.dataset.name; s.ui.focus = "app-name"; });
  VC.on("app-update", (el) => {
    const s = VC.state;
    const p = VC.project();
    if (!p || !p.app) { toApp(s); return; }
    if (el.dataset.now) start(s, p);
    else VC.openDialog("update-app");
  });
  VC.on("app-retry", () => { const p = VC.project(); if (p) start(VC.state, p, p.build && p.build.name); });
  VC.on("app-dismiss", () => { const p = VC.project(); if (p) m.dismissBuild(p.id); });
  VC.on("app-stop", () => {
    const p = VC.project();
    if (!p) return;
    const build = m.stopBuild(p.id);
    VC.closeDialog();
    VC.toast(`Stopped. ${m.creditWords(build ? build.chargedUnits : 0)} used; unused points released.`);
  });
  VC.on("app-notice-seen", () => { const p = VC.project(); if (p && p.notice) p.notice.seen = true; });
  const releaseActions = { "app-publish": m.publish, "app-unpublish": m.unpublish, "app-republish": m.republish, "app-goback": m.goBack };
  const releases = new Map();
  Object.keys(releaseActions).forEach((action) => VC.on(action, (el) => {
    const p = VC.project();
    if (!p?.app || releases.has(p) || !m.canEdit(p)) return;
    releases.set(p, { action, undo: el.dataset.undo, actor: VC.state.meId, preview: p.app.preview, live: p.app.published, address: m.addresses(p).live });
    VC.toast("Checking the published version…");
  }));
  VC.afterRender(() => {
    if (!releases.has(VC.project())) return;
    document.querySelectorAll('button[data-act]').forEach((button) => {
      if (!releaseActions[button.dataset.act]) return;
      button.disabled = true;
      button.setAttribute("aria-busy", "true");
    });
  });
  VC.tick((s) => {
    if (!releases.size) return false;
    for (const [p, request] of releases) {
      releases.delete(p);
      if (!s.signedIn || request.actor !== s.meId || !s.projects.includes(p)) continue;
      const { action, preview, live, address } = request;
      const current = VC.route().name === "project" && VC.project() === p;
      const valid = !s.ui.offline && p.deletedDays == null && m.canEdit(p) && p.app?.preview === preview && p.app.published === live && m.addresses(p).live === address;
      const out = valid && releaseActions[action](p.id);
      if (!current) continue;
      if (!out) VC.toast(m.blocked() || (p.down.app && m.downWords(p, "app")) || "Couldn’t confirm the change. Check the app and try again.");
      else if (action === "app-unpublish") VC.toast(out.text, { act: "app-republish" });
      else if (action === "app-goback" && !request.undo) VC.toast(out.text, { act: "app-goback", data: { undo: 1 }, label: `Put version ${p.app.previous.n} back` });
      else VC.toast(`${out.text} · Version ${p.app.published.n}`, { act: "app-open", data: { which: "live" }, label: "Open" });
    }
    return true;
  });
  VC.on("app-open", (el) => {
    const s = VC.state;
    const p = VC.project();
    if (!p || !p.app) { toApp(s); return; }
    if (p.notice) p.notice.seen = true;
    view(s).screen = null;
    VC.openDialog("app-window", (el.dataset.which || "live") === "live" && p.app.published && !p.down.app ? "live" : "preview");
  });
  VC.on("app-rename-open", () => {
    const s = VC.state;
    const p = VC.project();
    if (!p || !p.app) return;
    Object.assign(view(s), { name: p.app.name, nameFor: p.id });
    VC.openDialog("rename-app");
  });
  VC.on("app-rename", () => {
    const s = VC.state;
    const p = VC.project();
    if (!p || !p.app) return;
    const out = m.renameApp(p.id, draft(s, p).name);
    if (out.error) { s.ui.focus = "app-name"; return; }
    VC.closeDialog();
    VC.toast(`The app is now at ${out.address}`);
  });
  VC.on("app-download", () => { const p = VC.project(); if (p && p.app) VC.toast(`Downloading ${p.app.name}.zip`); });

  VC.on("app-domain-connect", () => {
    const s = VC.state;
    const p = VC.project();
    const v = view(s);
    const host = v.own.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/.test(host)) { Object.assign(v, { ownWhy: "That doesn't look like a domain. Try something like yourname.com." }); s.ui.focus = "app-domain-own"; return; }
    m.connectDomain(p.id, host);
    Object.assign(v, { own: "", ownWhy: "" });
  });
  VC.on("app-domain-check", () => {
    const p = VC.project();
    if (!p || !p.domain) return;
    m.checkDomain(p.id);
    VC.toast("Checking again");
  });
  VC.on("app-domain-renew", (el) => {
    const p = VC.project();
    const d = p && m.setAutoRenew(p.id, el.dataset.name, el.checked);
    if (d) VC.toast(d.autoRenew ? `${d.name} renews on ${d.renews}` : `${d.name} won't renew`);
  });
  VC.on("app-domain-use", (el) => { const p = VC.project(); if (p && m.useDomain(p.id, el.dataset.name)) VC.toast(`Setting up ${el.dataset.name}`); });
  VC.on("app-domain-remove", () => {
    const p = VC.project();
    if (!p || !p.domain) return;
    const { name } = p.domain;
    m.removeDomain(p.id);
    VC.closeDialog();
    VC.toast(`Disconnecting ${name}`);
  });

  VC.demo("domain-attention", () => "The domain needs attention", (s) => { const p = VC.route().name === "project" ? VC.project() : null; return !!p && !!p.domain && (p.domain.state === "active" || p.domain.state === "setting-up"); }, () => { m.flagDomain(VC.project().id); });
})();
