(() => {
  const { ui, esc } = VC;
  VC.css(`
.ship-dest { display: flex; gap: 0.25rem; overflow-x: auto; scrollbar-width: none; border-bottom: 1px solid var(--border); }
.ship-dest a { display: inline-flex; align-items: center; gap: 0.5rem; padding: 0.5rem 0.75rem; margin-bottom: -1px; border-bottom: 2px solid transparent; color: var(--muted-foreground); white-space: nowrap; }
.ship-dest a:hover { color: var(--foreground); text-decoration: none; }
.ship-dest a[aria-current="page"] { color: var(--foreground); border-bottom-color: var(--foreground); font-weight: 500; }
@media (max-width: 479px) { .ship-dest { gap: 0; } .ship-dest a { padding-inline: 0.4375rem; gap: 0.375rem; } .ship-dest a > svg { display: none; } }
.ship-top { display: flex; align-items: center; gap: 0.75rem 1.5rem; flex-wrap: wrap; }
.ship-addr { font: 500 1.375rem/1.25 var(--mono); letter-spacing: -0.02em; color: var(--foreground); overflow-wrap: anywhere; }
.ship-addr:hover { text-decoration: underline; }
.ship-h { font-size: 0.8125rem; font-weight: 500; color: var(--muted-foreground); }
.ship-cols { display: grid; grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr); gap: 2.5rem; align-items: start; }
@media (max-width: 60rem) { .ship-cols { grid-template-columns: minmax(0, 1fr); gap: 2rem; } }
.ship-cols > div { display: flex; flex-direction: column; gap: 2rem; min-width: 0; }
.ship-sec { display: flex; flex-direction: column; gap: 0.75rem; min-width: 0; }
.list > .ship-group { padding: 0.625rem 1rem 0.125rem; font-size: 0.75rem; color: var(--muted-foreground); border-top: 0; }
.list > .ship-group + * { border-top: 0; }
.list > .ship-ver { flex-wrap: nowrap; }
.ship-ver > .mono:first-of-type { flex: none; }
@media (max-width: 479px) { .list > .ship-ver { align-items: flex-start; } .ship-ver > .grow.clip { white-space: normal; overflow: visible; text-overflow: clip; } }
@media (max-width: 767px) { .ship-check:not(.tone-fail) { display: none; } }
.ship-acts { margin-left: -0.5rem; }
.ship-chart { width: 100%; height: 5rem; color: var(--muted-foreground); }
.ship-chart .err { fill: var(--destructive); }
.ship-log { display: grid; grid-template-columns: auto auto minmax(0, 1fr) auto 3rem; gap: 0.125rem 0.75rem; align-items: center; font: 400 0.75rem/1.6 var(--mono); }
.ship-log > .r { text-align: right; }
.ship-dns { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.125rem 0.75rem; align-items: center; font: 400 0.8125rem/1.5 var(--mono); margin: 0; }
.ship-dns > dd { margin: 0; min-width: 0; }
.list > .ship-cost { align-items: flex-start; }
.ship-cost > svg { margin-top: 0.125rem; }
.ship-cost > .money { width: 3.5rem; text-align: right; }
.ship-line { position: relative; padding-top: 1.5rem; --thumb: 1rem; }
.ship-line > input { display: block; width: 100%; margin: 0; }
.ship-line > .mig { position: absolute; top: 0; left: calc(var(--thumb) / 2 + (100% - var(--thumb)) * var(--at)); display: flex; flex-direction: column; align-items: center; gap: 0.125rem; transform: translateX(-50%); pointer-events: none; }
.ship-line > .mig > b { width: 2px; height: 0.5rem; background: var(--foreground); }
.ship-tables { display: grid; grid-template-columns: auto minmax(4rem, 1fr) auto; gap: 0.5rem 0.75rem; align-items: center; }
.ship-head { display: flex; align-items: center; gap: 0.75rem 1rem; flex-wrap: wrap; }
.ship-head > h2 { font-size: 1.375rem; }
@media (max-width: 479px) { .ship-head > .right:not(:empty) { flex-basis: 100%; justify-content: flex-start; margin-left: 0; } .ship-top > .btn, .ship-head .btn { max-width: 100%; white-space: normal; text-align: left; } }
.ship-steps .step { flex: 1 1 0; min-width: 0; }
.ship-steps button.step { border: 0; background: none; text-align: left; font: inherit; color: inherit; cursor: pointer; }
.ship-steps button.step:hover strong { text-decoration: underline; }
.ship-steps .step.off strong { color: var(--muted-foreground); font-weight: 400; }
@media (max-width: 767px) { .ship-steps { flex-direction: column; } .ship-steps .step { flex: none; flex-direction: row; align-items: center; gap: 0.75rem; padding: 0.375rem 0; } .ship-steps .step::before { width: 3px; height: 1.25rem; margin: 0; flex: none; } .ship-steps .step > .clip { flex: 1; } }
.ship-need { display: flex; flex-direction: column; gap: 0.5rem; }
.list > .ship-todo { align-items: flex-start; }
.ship-todo-dot { width: 1rem; display: inline-flex; justify-content: center; flex: none; margin-top: 0.4375rem; }
.ship-file { display: block; cursor: pointer; color: var(--muted-foreground); }
.ship-file:hover { background: var(--muted); }
input.sr:focus-visible + .ship-file, input.sr:focus-visible + span .ship-file-change { outline: 2px solid var(--brand); outline-offset: 2px; }
.ship-need-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(10rem, 1fr)); gap: 0.5rem; align-items: end; }
.list > .ship-build { display: grid; grid-template-columns: auto 4.5rem minmax(0, 1fr) 4.5rem 3.75rem; }
.ship-build > .num, .ship-build > .money { text-align: right; }
@media (max-width: 40rem) { .list > .ship-build { grid-template-columns: auto 4rem minmax(0, 1fr) auto; } .ship-build > .ship-secs { display: none; } }
.ship-try { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 17rem); gap: 1.5rem; align-items: start; }
@media (max-width: 52rem) { .ship-try { grid-template-columns: minmax(0, 1fr); } }
.ship-stage { display: flex; align-items: center; justify-content: center; padding: 1.5rem 1rem; min-height: 22rem; }
.ship-tried > li { display: flex; align-items: center; gap: 0.5rem; padding: 0.25rem 0; }
.ship-tried .mark-slot { width: 1rem; display: inline-flex; justify-content: center; flex: none; }
.ship-phone { width: 15.5rem; border-radius: 2rem; font-size: 0.75rem; }
.ship-status { display: grid; grid-template-columns: 1fr auto 1fr; align-items: center; padding: 0.375rem 0.875rem 0.125rem; }
.ship-cam { height: 0.875rem; width: 3.5rem; border-radius: 1rem; background: var(--foreground); }
.ship-phone.android .ship-cam { width: 0.5rem; height: 0.5rem; }
.ship-homebar { width: 5rem; height: 0.25rem; border-radius: 1rem; background: var(--foreground); margin: 0.375rem auto; flex: none; }
.ship-app { flex: 1; display: flex; flex-direction: column; gap: 0.625rem; padding: 0.625rem 0.75rem; min-width: 0; font-size: 0.75rem; }
.ship-app .card, .ship-app .well { padding: 0.5rem 0.625rem; }
.ship-app .btn { font-size: 0.75rem; }
.ship-app .spark { width: 100%; height: auto; }
.ship-tap { outline: 2px solid var(--brand); outline-offset: 2px; border-radius: calc(var(--radius) - 2px); }
.ship-pick { border-color: var(--foreground); }
.ship-cal { display: grid; grid-template-columns: repeat(7, 1fr); row-gap: 0.25rem; text-align: center; font: 400 0.6875rem/1.5rem var(--mono); }
.ship-cal > .in { background: var(--primary); color: var(--primary-foreground); }
.ship-cal > .in.first { border-radius: 0.75rem 0 0 0.75rem; }
.ship-cal > .in.last { border-radius: 0 0.75rem 0.75rem 0; }
.ship-browser { width: 100%; max-width: 36rem; border: 1px solid var(--input); border-radius: var(--radius); background: var(--card); overflow: hidden; box-shadow: var(--shadow); display: flex; flex-direction: column; }
.ship-chrome { display: flex; align-items: center; gap: 0.375rem; padding: 0.375rem 0.625rem; border-bottom: 1px solid var(--border); background: var(--muted); }
.ship-url { flex: 1; min-width: 0; display: flex; align-items: center; gap: 0.375rem; margin-left: 0.375rem; padding: 0.125rem 0.5rem; border-radius: 1rem; background: var(--card); font: 400 0.6875rem/1.5 var(--mono); }
.ship-page { aspect-ratio: 16 / 10; display: flex; flex-direction: column; min-height: 0; overflow: hidden; background: var(--background); }
.ship-desk { width: 100%; max-width: 36rem; display: flex; flex-direction: column; align-items: center; }
.ship-screen { width: 100%; aspect-ratio: 16 / 10.5; border: 0.5rem solid var(--foreground); border-radius: 0.875rem; background: var(--accent); display: flex; flex-direction: column; overflow: hidden; }
.ship-menubar { display: flex; gap: 0.75rem; padding: 0.125rem 0.625rem; font-size: 0.6875rem; background: var(--card); }
.ship-window { flex: 1; min-height: 0; margin: 0.5rem 1.25rem 0.75rem; border: 1px solid var(--input); border-radius: 0.5rem; background: var(--card); overflow: hidden; display: flex; flex-direction: column; }
.ship-window .ship-page { aspect-ratio: auto; flex: 1; }
.ship-neck { width: 4.5rem; height: 1.25rem; background: var(--foreground); opacity: 0.6; }
.ship-foot { width: 9rem; height: 0.375rem; border-radius: 1rem; background: var(--foreground); }
.ship-gantt { display: grid; grid-template-columns: 2.25rem repeat(7, 1fr); gap: 0.25rem 2px; align-items: center; font-size: 0.6875rem; }
.ship-gantt > i { height: 0.75rem; border-radius: 3px; background: var(--foreground); }
.ship-gantt > i.soft { background: var(--input); }
@media (max-width: 44rem) { .ship-stage { min-height: 0; } .ship-screen { aspect-ratio: auto; } .ship-window { flex: none; margin-inline: 0.75rem; } .ship-window .ship-page { flex: none; padding-block: 0.75rem; } }
`);

  const DEST = [["web", "Web", "globe"], ["ios", "iOS", "apple"], ["android", "Android", "android"], ["macos", "macOS", "desktop"], ["windows", "Windows", "desktop"]];
  const STORE = {
    ios: { track: "TestFlight", review: "Apple review", store: "App Store", submit: "Submit to App Store", maker: "Apple", tracks: ["App Store", "TestFlight (external testers)"], reason: "Demo account missing (Guideline 2.1)", device: "ios", tryVerb: "Try on iPhone", where: "mac-1", phases: [["Archive", 5], ["Sign", 3], ["Upload", 3]], done: "In TestFlight", needs: ["Apple Developer membership", "App Store Connect API key", "App record created", "Privacy answers"] },
    android: { track: "Play testing", review: "Play review", store: "Google Play", submit: "Submit to Google Play", maker: "Google", tracks: ["Google Play", "Closed testing"], reason: "Screenshots show another app (metadata policy)", device: "android", tryVerb: "Try on Android", box: "Android build", phases: [["Bundle", 4], ["Sign", 2], ["Upload", 3]], done: "In Play testing", needs: ["Play Console account", "Play API access", "Play app record"] },
    macos: { file: "dmg", device: "desktop", tryVerb: "Try on Mac", where: "mac-1", phases: [["Compile", 4], ["Sign", 2], ["Notarize", 4]], done: "Notarized", needs: ["Developer ID certificate"] },
    windows: { file: "exe", device: "windows", tryVerb: "Try on PC", where: "win-1", phases: [["Compile", 4], ["Sign", 2], ["Package", 3]], done: "Installer ready", needs: ["Code signing certificate"] },
  };
  const NEEDS = {
    "Developer ID certificate": { verb: "Upload certificate", done: "Developer ID certificate uploaded", form: { file: ".p12", fields: ["Password"] }, link: "developer.apple.com/account/resources/certificates", note: "Stored encrypted" },
    "Code signing certificate": { verb: "Upload certificate", done: "Code signing certificate uploaded", form: { file: ".pfx", fields: ["Password"] }, link: "learn.microsoft.com/windows/apps/package-and-deploy/code-signing-options", linkText: "How to get one", note: "Stored encrypted" },
    "Apple Developer membership": { verb: "Join Apple Developer", done: "Apple Developer membership confirmed", link: "developer.apple.com/programs", note: "$99 a year, paid to Apple" },
    "App Store Connect API key": { verb: "Upload API key", done: "App Store Connect API key uploaded", form: { file: ".p8", fields: ["Key ID", "Issuer ID"] }, link: "appstoreconnect.apple.com/access/integrations/api", note: "Stored encrypted" },
    "App record created": { verb: "Create the app record", done: "App record created", link: "appstoreconnect.apple.com/apps" },
    "Privacy answers": { verb: "Answer privacy questions", done: "Privacy answers sent", link: "appstoreconnect.apple.com/apps" },
    "Play Console account": { verb: "Connect Play Console", done: "Play Console account connected", link: "play.google.com/console/signup", note: "$25 once, paid to Google" },
    "Play API access": { verb: "Upload service account key", done: "Play API access granted", form: { file: ".json", fields: [] }, link: "play.google.com/console/developers/api-access", note: "Stored encrypted" },
    "Play app record": { verb: "Create the app record", done: "Play app record created", link: "play.google.com/console" },
    "Ships unsigned": { verb: "", done: "" },
  };
  const WORD = { Archive: "packaging", Bundle: "packaging", Package: "packaging", Compile: "compiling", Sign: "signing", Upload: "uploading", Notarize: "notarizing" };
  const POSTGRES = [["CPU", 0.025], ["Memory", 0.5], ["Disk", 1], ["Egress", 1]];
  const SERVICE_IDLE_SECS = 20;
  const ORIGIN = "apps.slop.tech";
  const STEP_SECS = 4;
  const SPAN = 30 * 1440;
  const NOW = new Date(2026, 11, 2, 9, 41);
  const COPY_SECS = 4;
  const when = (minutesAgo) => new Date(NOW - minutesAgo * 60000).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(",", "");
  const listed = (item, fallback) => ((VC_SEED.prices || []).find((p) => p.item === item) || { provider: fallback }).provider * 100;
  const DEVICE = VC_RATE("Simulator or emulator session", 60) / 3600;
  const RATES = { ios: DEVICE, android: DEVICE, browser: VC_RATE("Browser session", 1) / 3600, desktop: VC_RATES["M4, 8 cores"] / 3600, windows: VC_RATES["Windows, 4 cores"] / 3600 };
  const FRESH_DEVICES = { windows: ["Windows PC", "Computer use"] };

  Object.assign(VC_SEED.ui, { shipTarget: "web", shipDomain: "", tryOpen: null, shipReplay: null, shipPart: null, shipNeed: {} });

  const approver = () => ["Owner", "Admin"].includes(VC.role()) && !VC.state.org.suspended;
  const held = () => !!VC.project().capPaused;
  const production = (s) => s.envs.find((e) => e.id === "production");
  const stoppedLive = (s) => { const live = production(s); return !!(live && live.state === "stopped") || !!(s.billing.stop && s.billing.stop.stopped); };
  VC.stoppedLive = stoppedLive;
  const vnum = (v) => parseInt(String(v || "v0").slice(1), 10) || 0;
  const nextVersion = (s) => `v${Math.max(0, ...s.deploys.map((d) => vnum(d.v))) + 1}`;
  const buildsOf = (s, id) => s.builds.filter((b) => b.target === id);
  const targetOf = (s, id) => s.targets.find((t) => t.id === id) || { id, name: (DEST.find((d) => d[0] === id) || [id, id])[1], state: "off", needs: (STORE[id] ? STORE[id].needs : []).map((n) => [n, false]) };
  const ensure = (s, id) => {
    let t = s.targets.find((x) => x.id === id);
    if (!t) { t = targetOf(s, id); s.targets.push(t); }
    return t;
  };
  const undone = (t) => t.needs.find((n) => !n[1]);
  const setUp = (s, id) => (id === "web" ? s.envs.length > 0 : !!s.targets.find((t) => t.id === id) && (targetOf(s, id).needs.some((n) => n[1]) || buildsOf(s, id).length > 0));
  const deviceOf = (s, id) => s.devices.find((d) => d.id === id) || { id, name: (FRESH_DEVICES[id] || [id])[0], kind: (FRESH_DEVICES[id] || [, ""])[1], state: "off", secs: 0, by: "", steps: [], step: 0, costCents: 0, idleSecs: 0 };

  const addressOf = (s) => {
    const url = VC.project().url;
    return url.endsWith(".slop.tech") ? url : `${s.repo.clone.replace(/^.*\/|\.git$/g, "")}.slop.tech`;
  };
  const customOf = (s) => s.ship.domains.find((d) => !d.name.endsWith(".slop.tech"));
  const domainCents = () => VC_PRICED(Math.round(listed("Custom domain", 0.1)));
  const raiseButton = (s) => VC.raiseAction(s, VC.project(), { kind: "primary" });

  /* A preview: its thread, that thread's newest check, and whether it is live already. */
  const promotion = (s, e) => {
    const tid = e.id.replace("preview-", "");
    const thread = s.threads.find((t) => t.id === tid) || { id: "root", title: e.holds || "First version", state: "done" };
    const run = s.runs.find((r) => r.thread === tid);
    const live = !!e.shipped || s.deploys.some((d) => d.v === e.version);
    const ask = s.inbox.find((i) => i.kind === "deploy" && !i.done && i.project === s.here && i.v === e.version && i.thread === tid);
    const stale = thread.id !== "root" && thread.state === "done";
    const ready = thread.id === "root" || (thread.state === "review" && !thread.blocked && !thread.checksFailed && !s.repo.mirror.on);
    return { thread, run, live, ask, stale, ready, checked: e.state === "ok" && !!run && !run.cancelled && run.state === "ok" };
  };
  const deployWhat = (s, e) => {
    const { thread } = promotion(s, e);
    return { v: e.version, what: thread.title, title: ui.deployTitle(e.version, true, VC.project().name), detail: ui.deployDetail(s, thread.title), verb: "Deploy" };
  };
  const merged = (s, e) => { const p = promotion(s, e); return p.stale && /^Merged/.test(p.thread.summary || ""); };
  const previews = (s) => s.envs.filter((e) => e.id !== "production" && !merged(s, e)).sort((a, b) => vnum(b.version) - vnum(a.version));
  const featured = (s) => {
    const live = production(s);
    const main = s.envs.find((e) => e.id === "preview-root");
    if (!main || (live && vnum(main.version) <= vnum(live.version))) return;
    const p = promotion(s, main);
    return p.checked && !p.live ? main : undefined;
  };
  const deployButton = (s, e) => {
    const version = VC.route().params.version;
    if (version && version !== e.version) return "";
    const p = promotion(s, e);
    const label = ui.deployTitle(e.version, true);
    if (!approver()) return p.ask ? `<span class="small quiet">Asked for production</span>` : VC.may("build") ? ui.btn("Ask for production", "ship-ask", { kind: "primary", data: { id: e.id, version: e.version } }) : "";
    const icon = VC.needs("production") ? "shield" : "";
    return p.ask ? ui.btn(label, "approve", { kind: "primary", icon, data: { id: p.ask.id } }) : ui.btn(label, "ship-deploy", { kind: "primary", icon, data: { id: e.id, version: e.version } });
  };

  const webState = (s) => {
    const live = production(s);
    const main = s.runs.find((r) => r.trigger === "merge");
    if (live && live.state === "stopped") return ["fail", "production stopped"];
    if (main && main.state === "fail") return ["fail", "a check failed on the merged version"];
    if (s.inbox.some((i) => !i.done && i.project === s.here && i.kind === "deploy")) return ["wait", approver() ? "deploy waiting on you" : "waiting for approval"];
    if (live) return ["ok", "live"];
    return previews(s).some((e) => e.state === "ok") ? ["ok", "preview live"] : previews(s).length ? ["run", "checking"] : null;
  };
  const storeState = (s, id) => {
    const m = STORE[id];
    const t = targetOf(s, id);
    const builds = buildsOf(s, id);
    const run = builds.find((b) => b.state === "run");
    const queued = builds.find((b) => b.state === "wait");
    const review = builds.find((b) => b.review);
    const released = builds.find((b) => b.released);
    const ok = builds.find((b) => b.state === "ok");
    const answered = builds.find((b) => b.live || b.rejected);
        if (run) return ["run", `Build ${run.n} ${WORD[run.step] || run.step}`];
    if (queued) return ["wait", `Build ${queued.n} ${VC.heldAs(s, VC.project())}`];
    if (review) return ["run", `Build ${review.n} in ${m.review}`];
    if (answered && answered === ok) return answered.rejected ? ["fail", `Rejected · ${answered.rejected}`] : ["ok", `Build ${answered.n} live on ${answered.live}`];
    if (released) return ["ok", `Build ${released.n} is the public download`];
    if (ok) return ["ok", m.track ? `Build ${ok.n} in ${m.track}` : `Build ${ok.n} ready`];
    if (undone(t)) return null;
    return ["off", "Ready to build"];
  };
  const stateOf = (s, id) => (id === "web" ? webState(s) : storeState(s, id));

  const destRow = (s, at) => `<nav class="ship-dest" aria-label="Destinations">${DEST.map(([id, name, icon]) => {
      const on = setUp(s, id);
      const st = on ? stateOf(s, id) : null;
      const dot = !on ? ui.dot("off", `${name}, not set up yet`) : st && st[0] !== "off" ? ui.dot(st[0], st[1]) : "";
      return `<a href="#ship/${id}" data-go="ship/${id}"${id === at ? ' aria-current="page"' : ""}>${ui.icon(icon)}<span>${name}</span>${dot}</a>`;
    }).join("")}</nav>`;

  /* Web: what waits on the person, then what is live and how it is doing, then what it costs and where it answers. */
  const topLine = (s) => {
    const live = production(s);
    const stopped = stoppedLive(s);
    const pwa = s.targets.find((t) => t.id === "pwa" && t.state === "ok");
    const next = featured(s);
    const storage = live && s.deploys.find((d) => d.v === live.version)?.storage;
    const pending = next && ui.releaseStorage(s);
    const main = s.envs.find((e) => e.id === "preview-root" && e.state === "run");
    const checking = !!main;
    if (!live && !next) return `<section class="stack" aria-label="Production">
      <h2>No release yet</h2><p class="small quiet">Once main passes its checks, you can request production approval here.</p>
      <div class="row wrap">${VC.may("build") ? ui.btn("Open project chat", null, { go: "chat" }) : ""}${s.runs.length ? ui.btn("View checks", null, { go: "build" }) : ""}</div>
    </section>`;
    const sv = s.ship.service;
    const own = customOf(s);
    const addr = own && own.state === "ok" ? own.name : addressOf(s);
    const facts = stopped
      ? `<span class="row small">${ui.dot("fail", "stopped")}<span>${s.billing.stop ? "Production stopped" : "Production stopped · data, domains and secrets kept 30 days"}</span></span>`
      : live
        ? `<span class="row small quiet"><span class="mono">${esc(live.version)} live</span>${ui.dot("ok", "healthy")}${pwa ? `<span class="row tight"><span class="tone-ok">${ui.icon("check", 14)}</span>Installable</span>` : ""}</span>`
        : `<span class="small quiet">Not live yet</span>`;
    return `<section class="stack" aria-label="Production">
      <div class="ship-top"><div class="stack tight grow"><a class="ship-addr" href="https://${esc(addr)}" target="_blank" rel="noopener">${esc(addr)}</a>${facts}</div>
        ${stopped ? "" : checking ? ui.btn(s.runs.some((r) => r.env === main.id && r.state === "run" && r.held) ? `${main.version} waits for builds to resume` : `Checking ${main.version}…`, null, { kind: "primary", disabled: true }) : next ? deployButton(s, next) : ""}</div>
      ${storage ? `<p class="small quiet">${esc(live.version)} uses ${Studio.storageNames[storage]}. Preview data stays separate from production.</p>` : ""}
      ${pending && !stopped && !checking ? `<p class="small quiet">${esc(next.version)} ships with ${Studio.storageNames[pending]}.${storage ? "" : " Preview data stays separate from production."}</p>` : ""}
      ${s.ship.failed && !stopped ? `<div class="well row wrap" role="alert">${ui.dot("fail", "deploy failed")}<span class="grow">${esc(s.ship.failed.v)} failed to deploy: the database migration timed out. Production stays on ${esc(s.ship.failed.on)}.</span></div>` : ""}
      ${sv && sv.state === "off" && !stopped ? `<div class="well row wrap">${ui.icon("cloud")}<span class="grow">${esc(sv.what)} needs starting</span>${VC.pauseWord(s, VC.project()) === "Wallet empty" ? `<span class="small quiet">Wallet empty</span>` : held() ? VC.raiseAction(s, VC.project(), { size: "sm" }) : VC.may("build") ? ui.btn(`Start · ${ui.usd(sv.monthCents)} a month`, "open-dialog", { size: "sm", data: { name: "ship-fee", arg: "service" } }) : ""}</div>` : ""}
    </section>`;
  };

  const previewRow = (s, e, top) => {
    const p = promotion(s, e);
    const days = Math.max(0, Math.ceil((7 * 1440 - e.deployedMin) / 1440));
    const runState = !p.run ? null : p.run.state;
    const paused = runState === "run" && p.run.held;
    const dot = p.stale || (p.run && p.run.cancelled) ? ["off", "not checked"] : paused ? ["wait", VC.pausedAs(s, VC.project())] : e.state === "run" || runState === "run" ? ["run", "checks running"] : runState === "fail" ? ["fail", "checks failed"] : p.checked ? ["ok", "checked"] : ["off", "not checked"];
    const act = p.live ? "" : p.stale ? `<span class="small quiet">Closed</span>` : p.checked ? (!p.ready ? `<span class="small quiet nowrap">Checks passed · still working</span>` : e === top || p.thread.id === "root" ? "" : ui.btn("Review in Chat", null, { size: "sm", go: `chat/${p.thread.id}` }))
      : p.thread.id !== "root" && runState ? `<a class="small ship-check${runState === "fail" ? " tone-fail" : ""}" href="#build?run=${encodeURIComponent(p.run.id)}" data-go="build?run=${encodeURIComponent(p.run.id)}">${runState === "fail" ? "Checks failed" : paused ? "Paused" : "Checking"}</a>` : "";
    return `<div class="ship-ver">${ui.dot(...dot)}<span class="mono small">${esc(e.version)}</span><span class="stack tight grow">${p.thread.id === "root" ? `<span class="clip">${esc(p.thread.title)}</span>` : `<a class="clip" href="#chat/${p.thread.id}" data-go="chat/${p.thread.id}">${esc(p.thread.title)}</a>`}
        ${VC.may("preview") ? `<a class="mono tiny quiet clip" href="https://${esc(e.url)}" target="_blank" rel="noopener">${esc(e.url)} ↗</a>` : `<span class="mono tiny quiet clip">${esc(e.url)}</span>`}</span>
      ${days <= 2 && !p.live ? `<span class="small tone-warn nowrap">expires in <span class="num">${days}d</span></span>` : ""}${act}</div>`;
  };

  const versions = (s) => {
    const liveAt = s.deploys.findIndex((d) => d.state === "live");
    const live = s.deploys[liveAt];
    const top = featured(s);
    const list = previews(s);
    const earlier = s.deploys.filter((d) => d !== live);
    const row = (d) => {
      const i = s.deploys.indexOf(d);
      const back = i > liveAt;
      return `<div class="ship-ver">${ui.dot("off", "earlier")}<span class="mono small">${d.v}</span><span class="stack tight grow"><span class="clip">${esc(d.what)}</span>${d.storage ? `<span class="small quiet">${Studio.storageNames[d.storage]}</span>` : ""}</span><span class="num small quiet">${ui.ago(d.minutesAgo)}</span>
        ${approver() && !stoppedLive(s) ? ui.btn(back ? "Roll back" : "Roll forward", "ship-rollback", { kind: "ghost", size: "sm", label: `${back ? "Roll back to" : "Roll forward to"} ${d.v}`, data: { v: d.v } }) : ""}</div>`;
    };
    if (!list.length && !live && !earlier.length) return `<section class="ship-sec" aria-labelledby="ship-versions"><h2 class="ship-h" id="ship-versions">Versions</h2><p class="small quiet">No versions yet. A merged thread's preview appears here.</p></section>`;
    return `<section class="ship-sec" aria-labelledby="ship-versions"><h2 class="ship-h" id="ship-versions">Versions</h2>
      <div class="card flush list">
        ${list.length ? `<div class="ship-group">Previews (${list.length})</div>${list.map((e) => previewRow(s, e, top)).join("")}` : ""}
        ${live ? `<div class="ship-group">${stoppedLive(s) ? "Stopped" : "Live"}</div><div class="ship-ver">${stoppedLive(s) ? ui.dot("fail", "stopped") : ui.dot("ok", "live")}<span class="mono small">${live.v}</span><span class="grow clip">${esc(live.what)}</span>${ui.avatar(live.by)}<span class="num small quiet">${ui.ago(live.minutesAgo)}</span></div>` : ""}
        ${earlier.length ? `<div class="ship-group">Earlier</div>${earlier.slice(0, 5).map(row).join("")}` : ""}
      </div>
      ${earlier.length > 5 ? ui.disclosure(`ship-all-${s.here}`, "Show all", `<div class="card flush list">${earlier.slice(5).map(row).join("")}</div>`) : ""}
    </section>`;
  };

  const health = (s) => {
    const total = s.traffic.reduce((n, v) => n + v, 0);
    const errors = s.ship.errors.reduce((n, v) => n + v, 0);
    const max = Math.max(1, ...s.traffic);
    const worst = Math.max(1, ...s.ship.errors);
    const count = total >= 1000 ? `${Math.round(total / 1000)}k` : String(total);
    return `<section class="ship-sec" aria-labelledby="ship-health"><h2 class="ship-h" id="ship-health">Health</h2>
      <div class="row base wrap"><span><span class="big">${count}</span> <span class="quiet">requests</span></span><span class="${errors ? "tone-fail" : "quiet"}"><span class="num">${errors}</span> errors</span><span class="small quiet right">last 30 days</span></div>
      <svg class="ship-chart" viewBox="0 0 ${s.traffic.length * 10} 88" preserveAspectRatio="none" role="img" aria-label="Requests a day over the last ${s.traffic.length} days, with ${errors} errors stacked on their day">${s.traffic.map((v, i) => {
        const h = (v / max) * 74;
        const e = s.ship.errors[i] ? Math.max(2, (s.ship.errors[i] / worst) * 12) : 0;
        return `<rect x="${i * 10 + 1.5}" y="${(88 - h).toFixed(1)}" width="7" height="${h.toFixed(1)}" rx="1" fill="currentColor" opacity="0.45"/>${e ? `<rect class="err" x="${i * 10 + 1.5}" y="${(88 - h - e).toFixed(1)}" width="7" height="${e.toFixed(1)}" rx="1"/>` : ""}`;
      }).join("")}</svg>
      ${s.ship.logs.length ? ui.disclosure(`ship-logs-${s.here}`, "Logs", `<div class="well ship-log" role="log" aria-label="Latest requests">${s.ship.logs.map(([at, verb, path, status, ms]) => `<span class="quiet">${at}</span><span>${verb}</span><span class="clip">${esc(path)}</span><span class="${status >= 400 ? "tone-fail" : ""}">${status}</span><span class="r quiet">${ms} ms</span>`).join("")}</div>`) : ""}
    </section>`;
  };

  const SERVICE = { off: "Not started", awake: "Awake", asleep: "Asleep" };
  const cost = (s) => {
    const find = (kind) => s.resources.filter((r) => r.kind === kind);
    const live = production(s);
    const app = live ? VC_PRICED(Math.round(listed("App", 0.02))) : 0;
    const sv = s.ship.service;
    const hasPg = s.resources.some((r) => r.what === "Postgres");
    const restorable = live && s.ship.db.tables.length;
    const size = (r) => (r.gb ? ui.bytes(r.gb * 1000) : r.detail);
    const rows = [
      ...find("Database").map((r) => ({ icon: "db", name: "Database", detail: [r.what, size(r)].filter(Boolean).join(" · "), cents: r.monthCents,
        acts: `${restorable && approver() && !stoppedLive(s) ? ui.btn("Restore database…", "open-dialog", { kind: "ghost", size: "sm", data: { name: "ship-restore" } }) : ""}${hasPg || !VC.may("build") || held() || stoppedLive(s) ? "" : ui.btn("Move to Postgres", "open-dialog", { kind: "ghost", size: "sm", data: { name: "ship-fee", arg: "postgres" } })}` })),
      ...find("Files").map((r) => ({ icon: "folder", name: "Files", detail: r.detail, cents: r.monthCents })),
      ...(sv ? [{ icon: "cloud", name: sv.what, detail: SERVICE[sv.state], cents: sv.state === "off" ? 0 : sv.monthCents, dot: sv.state === "awake" ? ui.dot("run", "awake") : "" }] : []),
      ...find("Frontend").map((r) => ({ icon: "globe", name: "Site", detail: r.detail, cents: r.monthCents + app })),
      ...find("Backend").map((r) => ({ icon: "bolt", name: "API", detail: "", cents: r.monthCents })),
    ];
    const total = rows.reduce((n, r) => n + r.cents, 0);
    const starter = VC_ESTIMATE(POSTGRES);
    const money = VC.may("usage");
    return `<section class="ship-sec" aria-labelledby="ship-cost"><h2 class="ship-h row between" id="ship-cost">${money ? `<span>Cost, last 30 days</span><span class="money">${ui.cents(total)}</span>` : "<span>Resources</span>"}</h2>
      <div class="card flush list">${rows.map((r) => `<div class="ship-cost">${ui.icon(r.icon)}<span class="stack tight grow"><span class="row">${esc(r.name)}${r.dot || ""}</span>${r.detail ? `<span class="tiny quiet clip">${esc(r.detail)}</span>` : ""}${r.acts ? `<span class="row wrap tight ship-acts">${r.acts}</span>` : ""}</span>${money ? `<span class="money small">${ui.cents(r.cents)}</span>` : ""}</div>`).join("")}</div>
      ${VC.may("build") ? ui.disclosure(`ship-fees-${s.here}`, "Database and service fees", `<div class="stack small" data-story='spec/hosting/index.md, "Story: Run a long-lived backend"'>
        <div class="stack tight"><h3>Database</h3><span>Railway Postgres · ${ui.credits(starter.total)} a month</span><span class="quiet">${ui.usd(starter.provider)} provider cost before markup · Monthly fee ${hasPg ? "" : "not "}accepted</span></div>
        <div class="stack tight"><h3>Long-running service</h3><span>Railway estimate · ${ui.credits(starter.total)} a month at the starter Postgres size</span>
          ${sv ? `<span>${esc(sv.what)} · ${ui.credits(sv.monthCents)} a month · Monthly fee ${sv.state === "off" ? "not " : ""}accepted</span>` : "<span>Not requested</span>"}</div>
        <p class="quiet">Your fee depends on the resources you request. Usage is extra. Viewing estimates accepts no fees and starts no services.</p>
      </div>`) : ""}
    </section>`;
  };

  const address = (s) => {
    const own = customOf(s);
    const fee = domainCents(s);
    const draft = s.ui.shipDomain.trim();
    return `<section class="ship-sec" aria-labelledby="ship-address"><h2 class="ship-h" id="ship-address">Address</h2>
      <div class="card flush list">
        <div>${stoppedLive(s) ? ui.dot("fail", "stopped") : production(s) ? ui.dot("ok", "live") : ui.dot("off", "not live yet")}<span class="mono small grow clip">${esc(addressOf(s))}</span></div>
        ${own ? `<div class="ship-ver">${stoppedLive(s) && own.state === "ok" ? ui.dot("fail", "stopped") : ui.dot(own.state, own.state === "ok" ? "live" : "waiting for DNS")}<span class="stack tight grow"><span class="mono small clip">${esc(own.name)}</span><span class="tiny quiet">${own.state === "ok" ? "Live" : `Waiting for DNS${own.checkedAt ? ` · Not seen yet · checked ${own.checkedAt}` : ""}`}</span>${VC.may("usage") ? `<span class="tiny quiet">${ui.usd(fee)} a month</span>` : ""}</span>
          ${own.state === "wait" ? ui.btn("Check now", "ship-domain-check", { size: "sm", data: { name: own.name } }) : ""}
          ${approver() ? ui.btn("", "open-dialog", { kind: "ghost icon sm", icon: "trash", label: `Remove ${own.name}`, data: { name: "ship-domain-remove", arg: own.name } }) : ""}</div>` : ""}
      </div>
      ${own && own.state === "wait" ? `<dl class="well ship-dns" aria-label="DNS record to add"><dt class="quiet">Type</dt><dd>CNAME</dd><dt class="quiet">Name</dt><dd class="clip">${esc(own.name)}</dd><dt class="quiet">Value</dt><dd class="row"><span class="clip grow">${ORIGIN}</span><button type="button" class="btn ghost icon sm" data-act="copy" data-text="${ORIGIN}" aria-label="Copy value">${ui.icon("copy", 14)}</button></dd></dl>` : ""}
      ${!own && approver() && held() ? `<div class="row wrap small"><span class="quiet grow">Custom domain · ${esc(VC.pauseWord(s, VC.project()))}</span>${VC.raiseAction(s, VC.project(), { size: "sm" })}</div>` : ""}
      ${!own && approver() && !held() && !stoppedLive(s) ? production(s) ? `<form class="field" data-submit="ship-domain-fee"><label class="field-label" for="ship-domain">Link a domain you own</label><span class="row wrap"><input class="input mono grow" id="ship-domain" data-model="ui.shipDomain" data-model-live value="${esc(s.ui.shipDomain)}" placeholder="www.example.com" autocomplete="off" spellcheck="false">
        ${draft ? `<button type="submit" class="btn">Add for ${ui.usd(fee)} a month</button>` : ""}</span>
        <span class="small quiet">Hosting starts when the domain goes live. Registration and renewal are separate.</span></form>` : '<p class="small quiet">Publish this project to production before linking a domain.</p>' : ""}
    </section>`;
  };

  const release = (s) => {
    const candidate = featured(s);
    const version = VC.route().params.version;
    if (version && version !== candidate?.version && version !== production(s)?.version) {
      return `<div class="well row wrap" role="status">This build is no longer current. ${ui.btn("Review latest build", null, { go: "build" })}</div>`;
    }
    if (!candidate || !s.design.versions.length) return "";
    const info = s.prd[0]?.body || candidate.holds;
    return `<section class="stack" aria-label="Review release">
      <div class="row wrap"><h2 class="grow">Review ${esc(candidate.version)}</h2>${ui.btn("View checks", null, { go: "build", size: "sm" })}</div>
      <div class="ship-cols">
        <div class="stack">${VC.mock(s, s.design.versions[0].n)}</div>
        <div class="stack"><h3>Search and sharing</h3><div class="stack tight card"><span class="quiet">${esc(addressOf(s))}</span><h2>${esc(VC.project().name)}</h2><p>${esc(info || "")}</p></div>
        <div>${ui.btn("Edit in Plan", null, { go: "prd", size: "sm" })}</div></div>
      </div>
    </section>`;
  };
  const web = (s) => `${topLine(s)}${release(s)}${trySection(s, "web")}
    <div class="ship-cols"><div>${versions(s)}${production(s) ? health(s) : ""}</div><div>${VC.may("usage") || VC.may("build") ? cost(s) : ""}${address(s)}</div></div>`;

  /* A store or desktop target: its one next step, where its newest build is, a try on a device, and its builds. */
  const primaryOf = (s, id) => {
    const m = STORE[id];
    const t = targetOf(s, id);
    const builds = buildsOf(s, id);
    if (builds.some((b) => b.state === "wait")) return raiseButton(s);
    if (!VC.may("build")) return ui.readOnly();
    const todo = undone(t);
    if (todo) {
      const n = NEEDS[todo[0]];
      const i = t.needs.indexOf(todo);
      const go = n.form ? "" : n.link ? `<a class="btn primary" href="https://${esc(n.link)}" target="_blank" rel="noopener"><span>${esc(n.verb)}</span>${ui.icon("out", 14)}</a>`
        : ui.btn(n.verb, "ship-need-focus", { kind: "primary", data: { id, i } });
      return `${id === "windows" ? ui.btn("Ship unsigned", "open-dialog", { kind: "ghost", data: { name: "ship-unsigned", arg: i } }) : ""}${go}`;
    }
    if (builds.some((b) => b.state === "run")) return "";
    if (held()) return raiseButton(s);
    const newest = builds.find((b) => b.state === "ok");
    if (m.file && newest && !newest.released) return ui.btn("Release download", "ship-release", { kind: "primary", icon: VC.needs("desktop") ? "shield" : "", data: { id: newest.id } });
    if (!m.file && newest && newest.rejected && !builds.some((b) => b.review)) return `${ui.btn("Build again", "ship-build", { icon: "play", data: { id } })}${ui.btn("Submit again", "open-dialog", { kind: "primary", data: { name: "ship-submit", arg: newest.id } })}`;
    if (!m.file && newest && !newest.live && !builds.some((b) => b.review)) return ui.btn(m.submit, "open-dialog", { kind: "primary", data: { name: "ship-submit", arg: newest.id } });
    return ui.btn("Build", "ship-build", { kind: "primary", icon: "play", data: { id } });
  };

  const stepper = (s, id) => {
    const m = STORE[id];
    const t = targetOf(s, id);
    const builds = buildsOf(s, id);
    const done = t.needs.filter((n) => n[1]).length;
    const run = builds.find((b) => b.state === "run");
    const queued = builds.find((b) => b.state === "wait");
    const ok = builds.find((b) => b.state === "ok");
    const review = builds.find((b) => b.review);
    const released = builds.find((b) => b.released);
    const lead = m.file ? released || ok : review || ok;
    const answered = !review && ok && (ok.live || ok.rejected) ? ok : null;
    const STATE = { ok: "done", run: "now", wait: "waiting", off: "not reached", fail: "failed", rejected: "rejected" };
    const step = (state, label, note, act, word) => {
      const inner = `<strong class="small">${esc(label)}<span class="sr">, ${STATE[word || state]}</span></strong><span class="tiny quiet clip">${esc(note || "")}&nbsp;</span>`;
      return act ? `<li style="display:contents"><button type="button" class="step ${state}" data-act="${act}" data-id="${id}" aria-expanded="${s.ui.shipPart === id}">${inner}</button></li>` : `<li class="step ${state}">${inner}</li>`;
    };
    const complete = t.needs.length && done === t.needs.length;
    const parts = [
      t.needs.length ? step(complete ? "ok" : "wait", "Your part", `${done} of ${t.needs.length} done`, complete ? "ship-part" : null) : "",
      lead ? step("ok", `Build ${lead.n}`, "")
        : run ? step("run", `Build ${run.n}`, WORD[run.step] || run.step)
        : queued ? step("wait", `Build ${queued.n}`, VC.pausedAs(s, VC.project())) : step("off", "Build", ""),
      ...(m.file
        ? [step(released ? "ok" : ok ? "wait" : "off", "Public download", released ? `Build ${released.n}` : "")]
        : [step(review || answered ? "ok" : lead ? "run" : "off", m.track, lead ? `Build ${lead.n}` : ""),
          step(review ? "run" : answered ? (answered.rejected ? "fail" : "ok") : "off", m.review, review ? `Build ${review.n}` : answered ? `Build ${answered.n}` : "", null, answered && answered.rejected ? "rejected" : null),
          step(answered && answered.live ? "ok" : "off", answered && answered.live ? answered.live : (review || answered || {}).track || m.store, answered && answered.live ? `Build ${answered.n}` : "")]),
    ];
    return `<ol class="steps ship-steps" aria-label="From your part to release">${parts.join("")}</ol>`;
  };

  const yourPart = (s, id) => {
    const t = targetOf(s, id);
    const open = undone(t) || s.ui.shipPart === id;
    if (!open || !t.needs.length) return "";
    const builder = VC.may("build");
    const todo = (text, i) => {
      const n = NEEDS[text] || {};
      const note = n.note ? `<span class="tiny quiet">${esc(n.note)}</span>` : "";
      if (!builder) return `<span class="stack tight grow"><span>${esc(text)}</span>${note}</span>`;
      if (n.form) {
        const f = (s.ui.shipNeed[`${id}-${i}`] ||= { file: "", fields: {} });
        const file = f.file && f.file.split(/[\\/]/).pop();
        const pick = `<input class="sr" type="file" accept="${esc(n.form.file)}" id="need-${id}-${i}" data-model="ui.shipNeed.${id}-${i}.file" data-model-live>${file
          ? `<span class="row"><span class="mono small clip grow">${esc(file)}</span><label class="link small ship-file-change" for="need-${id}-${i}">Change</label></span>`
          : `<label class="input ship-file" for="need-${id}-${i}">Choose ${esc(n.form.file)} file</label>`}`;
        return `<form class="stack tight grow ship-need" id="need-form-${id}-${i}" data-submit="ship-need" data-id="${id}" data-i="${i}"><span>${esc(text)}</span>${note}${n.link ? `<a class="small" href="https://${esc(n.link)}" target="_blank" rel="noopener">${esc(n.linkText || `Create it at ${n.link.split("/")[0]}`)} ↗</a>` : ""}
          <div class="ship-need-form"><div class="field"><span>${esc(n.form.file)} file</span>${pick}</div>
            ${n.form.fields.map((name) => `<label class="field"><span>${esc(name)}</span><input class="input mono" type="${name === "Password" ? "password" : "text"}" data-model="ui.shipNeed.${id}-${i}.fields.${name.replace(/\s/g, "")}" value="${esc(f.fields[name.replace(/\s/g, "")] || "")}" autocomplete="off"></label>`).join("")}</div>
          ${f.note ? `<span class="small tone-fail" role="alert">${esc(f.note)}</span>` : ""}<div class="row"><button type="submit" class="btn${(undone(t) || [])[0] === text ? " primary" : " sm"}">${esc(n.verb)}</button></div></form>`;
      }
      return `<span class="stack tight grow"><span>${esc(text)}</span>${note}${n.link && (undone(t) || [])[0] !== text ? `<a class="small" href="https://${esc(n.link)}" target="_blank" rel="noopener">${esc(n.link.split("/")[0])} ↗</a>` : ""}</span>${ui.btn("Mark done", "ship-need", { kind: "ghost", size: "sm", data: { id, i } })}`;
    };
    return `<ol class="card flush list" aria-label="Your part">${t.needs.map(([text, ok], i) => `<li class="ship-todo">${ok ? `<span class="tone-ok" role="img" aria-label="done">${ui.icon("check")}</span><span class="grow quiet">${esc(text)}</span>` : `<span class="ship-todo-dot">${ui.dot("off", "to do")}</span>${todo(text, i)}`}</li>`).join("")}</ol>`;
  };

  const download = (s, b) => `https://${(production(s) || VC.project()).url}/download/${VC.project().name.replace(/\s+/g, "")}-${b.n}.${STORE[b.target].file}`;
  const buildRow = (b) => {
    const dot = b.review ? ["run", "in review"] : b.rejected ? ["fail", "rejected"] : b.live ? ["ok", "live"] : { run: ["run", "building"], ok: ["ok", "built"], wait: ["wait", VC.pausedAs(VC.state, VC.project())] }[b.state] || ["off", "stopped"];
    const paused = VC.pauseWord(VC.state, VC.project());
    const step = b.review ? `In ${STORE[b.target].review}` : b.rejected ? `Rejected · ${b.rejected}` : b.live ? `Live on ${b.live}` : b.state === "run" ? WORD[b.step] || b.step : b.state === "wait" ? paused : b.step;
    return `<div class="ship-build">${ui.dot(...dot)}<span class="small nowrap">Build ${b.n}</span><span class="clip small">${esc(step.charAt(0).toUpperCase() + step.slice(1))}</span>
      <span class="num small quiet ship-secs" data-tick="build-secs-${b.id}">${b.state === "wait" ? "" : ui.dur(b.secs)}</span>${VC.may("usage") ? `<span class="money small" data-tick="build-cost-${b.id}">${b.state === "wait" ? "" : ui.cents(b.costCents)}</span>` : ""}</div>`;
  };
  const builds = (s, id) => {
    const list = buildsOf(s, id);
    if (!list.length) return "";
    return `<section class="ship-sec" aria-labelledby="ship-builds"><h2 class="ship-h" id="ship-builds">Builds</h2>
      <div class="card flush list">${list.slice(0, 3).map(buildRow).join("")}</div>
      ${list.length > 3 ? ui.disclosure(`ship-builds-${s.here}-${id}`, "All builds", `<div class="card flush list">${list.slice(3).map(buildRow).join("")}</div>`) : ""}
    </section>`;
  };

  const store = (s, id) => {
    const m = STORE[id];
    const name = DEST.find((d) => d[0] === id)[1];
    const st = storeState(s, id);
    const list = buildsOf(s, id);
    const newest = list.find((b) => b.state === "ok");
    const released = m.file && list.find((b) => b.released);
    const d = deviceOf(s, m.device);
    const canTry = newest && !held() && d.state !== "run" && VC.may("build");
    return `<section class="ship-head" aria-label="${esc(name)}"><h2>${esc(name)}</h2>${st && st[0] !== "off" ? `<span class="row small quiet">${ui.dot(st[0], st[1])}<span>${esc(st[1])}</span></span>` : ""}
        <span class="row wrap right">${canTry ? ui.btn(m.tryVerb, "ship-try", { icon: "play", data: { device: m.device, target: id } }) : ""}${primaryOf(s, id)}</span></section>
      ${stepper(s, id)}
      ${yourPart(s, id)}
      ${trySection(s, id)}
      ${released ? `<a class="row mono small" href="${esc(download(s, released))}" target="_blank" rel="noopener">${ui.icon("download", 14)}<span class="clip">${esc(download(s, released))}</span></a>` : ""}
      ${builds(s, id)}`;
  };

  /* Trying it on a device the person doesn't own: the agent drives the session; the person can stop it, try again or watch what was recorded. */
  const tap = (on) => (on ? " ship-tap" : "");
  const DAYS = Array.from({ length: 31 }, (_, i) => i + 1);
  const phoneScreens = [
    (live) => `<div class="row between"><strong>Port of Astoria</strong>${ui.icon("menu", 14)}</div>
      <div class="well stack tight"><div class="row between"><span class="quiet">Tide</span><span class="num">2.1 m</span></div>${ui.spark([8, 14, 19, 21, 18, 12, 6, 3, 5, 11, 17, 20, 16, 9], 200, 40)}</div>
      <div class="row between"><span class="quiet">Free tonight</span><span class="num">38 slips</span></div>
      <span class="btn primary${tap(live)}" style="margin-top:auto">Book a slip</span>`,
    (live) => `<div class="row">${ui.icon("back", 14)}<strong>December</strong></div>
      <div class="ship-cal${tap(live)}">${["M", "T", "W", "T", "F", "S", "S"].map((d) => `<span class="quiet">${d}</span>`).join("")}<span></span>${DAYS.map((d) => `<span class="${d >= 12 && d <= 14 ? `in${d === 12 ? " first" : d === 14 ? " last" : ""}` : ""}">${d}</span>`).join("")}</div>
      <div class="row between"><span class="quiet">12 to 14 Dec</span><span class="num">2 nights</span></div>
      <span class="btn primary" style="margin-top:auto">Find a slip</span>`,
    (live) => `<div class="row">${ui.icon("back", 14)}<strong>12 to 14 Dec</strong></div>
      ${[["C-12", "32 ft", 2400, false], ["C-14", "40 ft", 2400, true], ["D-03", "45 ft", 3000, false]].map(([n, len, cents, pick]) => `<div class="card row${pick ? ` ship-pick${tap(live)}` : ""}"><strong class="mono">${n}</strong><span class="quiet grow">${len}</span>${ui.money(cents)}</div>`).join("")}
      <span class="btn primary" style="margin-top:auto">Hold C-14</span>`,
    (live) => `<div class="row">${ui.icon("back", 14)}<strong>Deposit</strong><span class="num right">14:52</span></div>
      <div class="well stack tight"><div class="row between"><span class="mono">C-14</span><span>12 to 14 Dec</span></div><div class="row between"><span class="quiet">One night</span>${ui.money(2400)}</div></div>
      <div class="card row">${ui.icon("receipt", 14)}<span class="mono grow">4242 4242 4242 4242</span></div>
      <span class="btn primary${tap(live)}" style="margin-top:auto">Pay ${ui.money(2400)}</span>`,
    () => `<div class="stack" style="align-items:center;margin-block:auto;text-align:center"><span class="tone-ok">${ui.icon("check", 44)}</span><span class="big">C-14</span><span>12 to 14 Dec</span>
      <div class="well stack tight" style="align-self:stretch"><div class="row between"><span class="quiet">Deposit paid</span>${ui.money(2400)}</div><div class="row between"><span class="quiet">Tide at arrival</span><span class="num">2.1 m</span></div></div></div>`,
  ];
  const TODAY = new Date(`${VC_SEED.billing.month} ${VC_SEED.billing.day}, 2026`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  const webNav = (live) => `<div class="row loose" style="padding:0.375rem 0.75rem;border-bottom:1px solid var(--border);background:var(--card)"><strong>Harbor Booking</strong><span class="quiet">Calendar</span><span class="${live ? "ship-tap" : ""}" style="padding-inline:0.25rem">Daily report</span></div>`;
  const webScreens = [
    (live, filled) => `<div class="stack" style="margin:auto;width:min(15rem,80%)"><strong>Harbor Booking</strong><span class="input">${filled ? "harbormaster@portofastoria.example" : "&nbsp;"}</span><span class="btn primary${tap(live && filled)}">Sign in</span></div>`,
    (live) => webScreens[0](live, true),
    (live) => `${webNav(live)}<div class="ship-app"><div class="ship-gantt" aria-hidden="true"><span></span>${["M", "T", "W", "T", "F", "S", "S"].map((d) => `<span class="quiet">${d}</span>`).join("")}
      ${[["A-07", "3 / 6"], ["B-02", "2 / 4", "6 / 9"], ["C-12", "5 / 9"], ["C-14", "7 / 9", "3 / 5"], ["D-03", "2 / 7"]].map(([n, a, b], r) => `<span class="mono" style="grid-area:${r + 2} / 1">${n}</span><i style="grid-row:${r + 2};grid-column:${a}"></i>${b ? `<i class="soft" style="grid-row:${r + 2};grid-column:${b}"></i>` : ""}`).join("")}</div></div>`,
    (live) => `${webNav(false)}<div class="ship-app"><div class="row between"><strong>${TODAY}</strong><span class="btn sm${tap(live)}">Print</span></div>
      <div class="row loose">${[["Arrivals", 5], ["Departures", 3], ["Unpaid", 2]].map(([l, n]) => `<div class="stack tight grow"><span class="big">${n}</span><span class="quiet">${l}</span></div>`).join("")}</div>
      <div class="stack tight">${[["Sea Otter", "A-03", "wait"], ["Nordlys", "A-06", "wait"], ["Kittiwake", "C-14", "ok"]].map(([boat, slip, t]) => `<div class="row">${ui.dot(t, t === "wait" ? "unpaid" : "paid")}<span class="grow clip">${boat}</span><span class="mono">${slip}</span></div>`).join("")}</div></div>`,
  ];
  const sketch = (d, at, live) => {
    const panels = VC.state.design.screen.panels;
    const panel = panels[at % panels.length];
    return `<div class="row between"><strong class="clip">${esc(panel.title)}</strong>${ui.icon("menu", 14)}</div>
      ${panel.rows.map(([what, value]) => `<div class="card row"><span class="grow clip">${esc(what)}</span><span class="quiet nowrap">${esc(value)}</span></div>`).join("")}
      <span class="btn primary${tap(live)}" style="margin-top:auto">${esc(d.steps[at + 1] || d.steps[at] || "Open")}</span>`;
  };
  const frame = (s, d, at, live) => {
    const own = s.design.canvas === "harbor";
    const phone = own && phoneScreens[at] ? phoneScreens[at] : (x) => sketch(d, at, x);
    const web = own && webScreens[at] ? webScreens[at] : (x) => `<div class="ship-app">${sketch(d, at, x)}</div>`;
    const url = own ? `daily-report.harbor.preview.slop.tech${at > 2 ? "/report" : ""}` : (s.envs.find((e) => e.id !== "production") || s.envs[0] || { url: VC.project().url }).url;
    const label = `${d.name}: ${d.steps[at] || "off"}`;
    if (d.id === "ios" || d.id === "android") return `<div class="phone ship-phone ${d.id}" role="img" aria-label="${esc(label)}"><div class="ship-status"><span class="num">9:41</span><i class="ship-cam"></i><span></span></div><div class="phone-body"><div class="ship-app">${phone(live)}</div></div><i class="ship-homebar"></i></div>`;
    if (d.id === "browser") return `<div class="ship-browser" role="img" aria-label="${esc(label)}"><div class="ship-chrome">${ui.dot("off", "")}${ui.dot("off", "")}${ui.dot("off", "")}<span class="ship-url"><span class="clip">${esc(url)}</span></span></div><div class="ship-page small">${web(live)}</div></div>`;
    return `<div class="ship-desk" role="img" aria-label="${esc(label)}"><div class="ship-screen"><div class="ship-menubar"><strong>${esc(VC.project().name)}</strong><span>File</span><span>View</span><span class="num right">9:41</span></div>
      <div class="ship-window"><div class="ship-chrome">${ui.dot("off", "")}${ui.dot("off", "")}${ui.dot("off", "")}</div><div class="ship-page small">${web(live)}</div></div></div><i class="ship-neck"></i><i class="ship-foot"></i></div>`;
  };

  const trySection = (s, id) => {
    const devId = id === "web" ? "browser" : STORE[id].device;
    const session = deviceOf(s, devId);
    const live = session.state === "run";
    const replay = !live && session.recording && s.ui.shipReplay?.id === session.id ? s.ui.shipReplay : null;
    const d = replay ? session.recording : session;
    if (!live && s.ui.tryOpen !== d.id && !replay) return "";
    const last = Math.max(0, d.steps.length - 1);
    const at = replay ? Math.min(replay.at, last) : Math.min(d.step, last);
    const recorded = session.recording && session.recordingForLatest;
    const tone = live ? ["run", "running"] : replay || recorded ? ["ok", "recorded"] : ["off", session.started ? "ended" : "not started"];
    return `<section class="card ship-try" aria-label="Try on ${esc(d.name)}">
      <div class="canvas ship-stage">${d.steps.length ? frame(s, d, at, live || !!replay) : `<span class="quiet">${esc(d.name)}</span>`}</div>
      <div class="stack loose">
        <div class="row">${ui.dot(...tone)}<strong class="grow clip">${esc(d.name)}</strong>${d.build ? `<span class="small quiet nowrap">Build ${d.build}</span>` : ""}${live ? "" : ui.btn("", "ship-try-close", { kind: "ghost icon sm", icon: "x", label: "Close" })}</div>
        <div class="row base loose"><span class="big" data-tick="dev-secs-${d.id}">${ui.dur(d.secs)}</span>${VC.may("usage") ? `<span class="money quiet" data-tick="dev-cost-${d.id}">${ui.cents(d.costCents)}</span>` : ""}</div>
        ${d.steps.length ? `<ol class="ship-tried small" aria-label="What the agent does">${d.steps.map((text, i) => {
          const now = (live && i === d.step) || (replay && i === replay.at);
          const done = live ? i < d.step : replay ? i < replay.at : i < d.step;
          return `<li${now ? ' aria-current="step"' : ""}><span class="mark-slot">${done ? `<span class="tone-ok" role="img" aria-label="done">${ui.icon("check", 14)}</span>` : now ? ui.dot("run", "now") : ui.dot("off", "to do")}</span><span class="${done || now ? "" : "quiet"}">${esc(text)}</span></li>`;
        }).join("")}</ol>` : ""}
        ${!live && !replay && session.started && !recorded ? '<p class="small quiet">No recording confirmed for this session.</p>' : ""}
        <div class="row wrap">${live ? (!VC.may("build") || s.org.suspended ? "" : ui.stop("ship-try-stop", { size: "", data: { id: d.id }, label: `Stop the session on ${d.name}` }))
          : `${session.recording && !replay ? ui.btn(recorded ? "Watch latest recording" : "Watch saved recording", "ship-watch", { kind: "ghost", icon: "play", data: { id: d.id } }) : ""}${id !== "web" && !held() && VC.may("build") ? ui.btn("Try again", "ship-try", { data: { device: d.id, target: id } }) : ""}`}</div>
      </div>
    </section>`;
  };

  VC.screen("ship", {
    shell: "project", title: "Publish",
    enter: (s, r) => {
      s.ui.shipTarget = DEST.some((d) => d[0] === r.seg) ? r.seg : "web";
      if (r.params.session) Object.assign(s.ui, { tryOpen: r.params.session, shipReplay: null });
    },
    live: (s) => ({ "ship-db-at": when(SPAN - pickAt(s)) }),
    render: (s) => {
      const at = s.ui.shipTarget || "web";
      if (at === "web" && VC.pendingPlan?.(s)) return `<div class="page">${destRow(s, at)}<h1>Review your plan</h1><div>${ui.btn("Open plan", null, { go: "prd", kind: "primary" })}</div></div>`;
      return `<div class="page">${destRow(s, at)}${at === "web" ? web(s) : store(s, at)}</div>`;
    },
  });

  /* A version goes live in a project's records; its first deploy makes the production environment at the project's own address. */
  const goLive = (c, p, what, v = nextVersion(c), channel = "web") => {
    const me = VC.state.me.name;
    c.deploys.forEach((d) => { if (d.state === "live") d.state = "ok"; });
    const known = c.deploys.find((d) => d.v === v);
    if (known) known.state = "live"; else c.deploys.unshift({ v, what, channel, storage: ui.releaseStorage(c), minutesAgo: 0, ...VC.activityStamp(), by: me, state: "live" });
    if (!production(c)) {
      c.envs.unshift({ id: "production", name: "Production", url: p.url, state: "ok", version: v, deployedMin: 0, by: me });
      if (!c.ship.domains.length) c.ship.domains.push({ name: p.url, state: "ok" });
      if (!p.targets.includes("web")) p.targets.unshift("web");
    }
    Object.assign(production(c), { version: v, deployedMin: 0, by: me });
    VC.state.inbox.filter((i) => !i.done && i.kind === "deploy" && i.project === p.id && i.v === v).forEach((i) => { Object.assign(i, { done: true, settledBy: me, verdict: "Deployed" }); p.waiting = Math.max(0, p.waiting - 1); });
    if (what) {
      c.threads.filter((t) => t.state === "done" && /^Merged/.test(t.summary) && !t.deployed).forEach((t) => { t.deployed = v; });
      const main = c.envs.find((e) => e.id === "preview-root" && e.holds);
      if (main && (main.state === "ok" || main.holds === what)) main.shipped = true;
    }
    return v;
  };
  VC.goLive = goLive;
  VC.on("ship-rollback", (el) => {
    const s = VC.state;
    if (stoppedLive(s)) return;
    const was = production(s) && production(s).version;
    const back = s.deploys.findIndex((d) => d.v === el.dataset.v) > s.deploys.findIndex((d) => d.state === "live");
    goLive(s, VC.project(), null, el.dataset.v);
    s.audit.unshift({ icon: "undo", what: `${back ? "Rolled back" : "Rolled forward"} ${VC.project().name} to ${el.dataset.v}`, by: s.me.name, channel: "web", ...VC.activityStamp() });
    s.ui.dialog = null;
    if (back) VC.toast(`Rolled back to ${el.dataset.v}. Data kept.`, { act: "ship-rollback", data: { v: was } });
    else VC.toast(`Rolled forward to ${el.dataset.v}`);
  });
  VC.on("ship-deploy", (el) => {
    const s = VC.state;
    const e = s.envs.find((x) => x.id === el.dataset.id);
    if (!e || featured(s) !== e || e.version !== el.dataset.version) {
      s.ui.dialog = null;
      return VC.toast("Build changed. Review the latest checks.");
    }
    const { thread } = promotion(s, e);
    if (stoppedLive(s)) { VC.toast("Production stopped. Top up first"); return; }
    if (VC.ask("production", "ship-deploy", el.dataset, deployWhat(s, e))) return;
    s.ui.dialog = null;
    if (s.ship.failNext) {
      const live = production(s);
      s.ship.failNext = false;
      s.ship.failed = { v: e.version, env: e.id, on: live ? live.version : "" };
      s.audit.unshift({ icon: "ship", what: `Deploy of ${VC.project().name} ${e.version} failed; production stayed on ${s.ship.failed.on}`, by: s.me.name, channel: "web", ...VC.activityStamp() });
      VC.toast(`${e.version} failed to deploy. Production stays on ${s.ship.failed.on}`);
      return;
    }
    s.ship.failed = null;
    const v = goLive(s, VC.project(), thread.title, e.version);
    VC.toast(`Deployed ${v} to production`);
  });
  VC.on("ship-ask", (el) => {
    const s = VC.state;
    const e = s.envs.find((x) => x.id === el.dataset.id);
    if (!e || featured(s) !== e || e.version !== el.dataset.version) return VC.toast("Build changed. Review the latest checks.");
    const { thread, ask } = promotion(s, e);
    if (ask || !VC.may("build")) return;
    if (stoppedLive(s)) { VC.toast("Production stopped. Top up first"); return; }
    s.inbox.unshift({ id: `deploy-${s.here}-${thread.id}-${s.inbox.length}`, project: s.here, thread: thread.id, kind: "deploy", approve: "production", ...deployWhat(s, e), by: s.me.email, done: false, minutesAgo: 0 });
    VC.project().waiting += 1;
    VC.toast("Asked for production");
  });

  VC.on("ship-domain-fee", () => {
    const s = VC.state;
    if (!approver() || !production(s) || customOf(s)) return;
    if (held() || stoppedLive(s)) { VC.toast(`${held() ? VC.pauseWord(VC.state, VC.project()) : "Production stopped"}. Nothing new starts`); return; }
    const name = s.ui.shipDomain.trim().toLowerCase();
    if (name.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/.test(name)) { VC.toast("Type a name like www.example.com"); return; }
    if (s.projects.some((p) => p.id !== s.here && (VC.records(p.id)?.ship?.domains || []).some((d) => d.name === name))) { VC.toast(`${name} is already used by another app`); return; }
    Object.assign(s.ui, { dialog: "ship-fee", dialogArg: "domain" });
  });
  VC.on("ship-domain-add", (el) => {
    const s = VC.state;
    if (!approver() || !production(s) || customOf(s)) return;
    if (held() || stoppedLive(s)) { VC.toast(`${held() ? VC.pauseWord(VC.state, VC.project()) : "Production stopped"}. Nothing new starts`); return; }
    const name = s.ui.shipDomain.trim().toLowerCase();
    if (VC.ask("spend", "ship-domain-add", el.dataset, { title: `Add ${name} to ${VC.project().name}`, detail: `${ui.usd(domainCents(s))} a month`, cents: domainCents(s), verb: "Add" })) return;
    s.ship.domains.push({ name, state: "wait" });
    s.audit.unshift({ icon: "link", what: `Added the domain ${name} to ${VC.project().name}`, by: s.me.name, channel: "web", ...VC.activityStamp() });
    s.ui.shipDomain = "";
    s.ui.dialog = null;
    VC.toast(`${name} added. Add the DNS record`);
  });
  VC.on("ship-domain-check", (el) => {
    const d = VC.state.ship.domains.find((x) => x.name === el.dataset.name);
    if (!d || d.state !== "wait" || !production(VC.state) || stoppedLive(VC.state)) return;
    if (!d.checkedAt) { d.checkedAt = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }); return; }
    d.state = "ok";
    VC.state.billing.fixed.push({ what: `Custom domain, ${d.name}`, project: VC.project().id, cents: domainCents(), line: "Custom domains" });
    VC.project().url = d.name;
    if (production(VC.state)) production(VC.state).url = d.name;
    VC.toast(`${d.name} is live`);
  });
  VC.dialog("ship-domain-remove", {
    get title() { return `Remove ${VC.state.ui.dialogArg}`; },
    render: (s) => ui.consequence({ text: "The app stops answering at this name. Your registration stays with your registrar.", button: "Remove", act: "ship-domain-remove", data: { name: s.ui.dialogArg } }),
  });
  VC.on("ship-domain-remove", (el) => {
    const s = VC.state;
    s.ship.domains = s.ship.domains.filter((d) => d.name !== el.dataset.name);
    s.billing.fixed = s.billing.fixed.filter((item) => item.project !== s.here || item.what !== `Custom domain, ${el.dataset.name}`);
    const addr = addressOf(s);
    VC.project().url = addr;
    if (production(s)) production(s).url = addr;
    s.audit.unshift({ icon: "link", what: `Removed the domain ${el.dataset.name} from ${VC.project().name}`, by: s.me.name, channel: "web", ...VC.activityStamp() });
    s.ui.dialog = null;
    VC.toast(`Removed ${el.dataset.name}`);
  });

  /* A monthly fee is quoted once, from the price list, and accepted where the thing starts. */
  const FEES = {
    postgres: (s) => ({ title: "Postgres", cents: VC_ESTIMATE(POSTGRES).total, note: "", act: "ship-postgres", verb: "Move to Postgres", warn: "Your data is copied over. This cannot be undone." }),
    service: (s) => ({ title: s.ship.service.what, cents: s.ship.service.monthCents, note: "sleeps when idle", act: "ship-service", verb: "Start" }),
    domain: (s) => ({ title: s.ui.shipDomain.trim().toLowerCase(), cents: domainCents(s), note: "", act: "ship-domain-add", verb: "Add" }),
  };
  VC.dialog("ship-fee", {
    get title() { const f = FEES[VC.state.ui.dialogArg]; return f ? f(VC.state).title : ""; },
    render: (s) => {
      const f = FEES[s.ui.dialogArg](s);
      const verb = `${f.verb} for ${ui.usd(f.cents)} a month`;
      return `<div class="stack loose"><p><span class="big">${ui.usd(f.cents)}</span> <span class="quiet">a month · ${ui.credits(f.cents)}${f.note ? ` · ${f.note}` : ""}</span></p>${f.warn ? `<p>${esc(f.warn)}</p>` : ""}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${VC.needs("spend", f.cents) ? ui.passkey(f.act, {}, `${f.title}: ${verb}`, "", { label: verb }) : ui.btn(verb, f.act, { kind: "primary" })}</div></div>`;
    },
  });
  VC.on("ship-service", () => {
    const s = VC.state;
    if (held() || stoppedLive(s)) { VC.toast(`${held() ? VC.pauseWord(VC.state, VC.project()) : "Production stopped"}. Nothing new starts`); return; }
    const sv = s.ship.service;
    Object.assign(sv, { state: "awake", idleSecs: 0 });
    s.billing.fixed.push({ what: `${sv.what}, ${VC.project().name}`, project: VC.project().id, cents: sv.monthCents, line: "Hosting" });
    s.ui.dialog = null;
    VC.toast(`${sv.what} started`);
  });
  VC.on("ship-postgres", () => {
    const s = VC.state;
    if (held() || stoppedLive(s)) { VC.toast(`${held() ? VC.pauseWord(VC.state, VC.project()) : "Production stopped"}. Nothing new starts`); return; }
    const cents = VC_ESTIMATE(POSTGRES).total;
    const db = s.resources.find((r) => r.kind === "Database");
    if (db) Object.assign(db, { what: "Postgres", monthCents: cents });
    else s.resources.push({ kind: "Database", what: "Postgres", detail: "", state: "ok", monthCents: cents, icon: "db" });
    s.billing.fixed.push({ what: `Postgres, ${VC.project().name}`, project: VC.project().id, cents, line: "Hosting" });
    s.ui.dialog = null;
    VC.toast("Moved to Postgres");
  });

  /* The production database goes back to any minute of the last 30 days: into a copy first, compared, then it replaces production. */
  const points = (s) => [...s.ship.db.taken, ...s.deploys.filter((d) => d.migration).map((d) => ({ label: `Before ${d.v} went live`, mark: d.v, minutesAgo: d.minutesAgo + 2 }))].sort((a, b) => a.minutesAgo - b.minutesAgo);
  const pickAt = (s) => s.ship.db.at ?? (points(s).length ? SPAN - points(s)[0].minutesAgo : SPAN);
  const rowsAt = (table, minutesAgo) => {
    const [, now, perDay, since] = table;
    return since && minutesAgo >= since ? null : Math.max(0, now - Math.round((perDay * minutesAgo) / 1440));
  };
  const compare = (s, copy) => `<div class="ship-tables" role="group" aria-label="Rows now and in the copy">${s.ship.db.tables.map((t) => {
      const rows = rowsAt(t, copy.at);
      return `<span class="mono small">${esc(t[0])}</span>${rows === null ? `<span class="row small">${ui.dot("off", "not in the copy")}</span><span class="num small quiet">0 / ${t[1].toLocaleString("en-US")}</span>` : `${ui.meter(rows, t[1], rows < t[1] ? "warn" : "ok", `${t[0]}: ${rows} rows in the copy, ${t[1]} now`)}<span class="num small">${rows.toLocaleString("en-US")} <span class="quiet">/ ${t[1].toLocaleString("en-US")}</span></span>`}`;
    }).join("")}</div>`;
  VC.dialog("ship-restore", {
    title: "Restore database",
    wide: true,
    render: (s) => {
      const copy = s.ship.db.copy;
      const at = SPAN - pickAt(s);
      if (copy && copy.state === "ok") return `<div class="stack loose"><span>Copy from <strong class="num">${when(copy.at)}</strong></span>${compare(s, copy)}
          <div class="row end">${ui.btn("Discard", "ship-db-discard", { kind: "ghost" })}${ui.btn("Replace production data", "ship-db-swap", { kind: "primary", icon: VC.needs("restores") ? "shield" : "" })}</div></div>`;
      if (copy) return `<div class="row">${ui.dot("run", "copying")}<span>Making a copy from <span class="num">${when(copy.at)}</span></span></div>`;
      return `<div class="stack loose">
        <div class="stack tight"><div class="ship-line">${points(s).map((p) => `<span class="mig" style="--at:${(1 - p.minutesAgo / SPAN).toFixed(4)}" aria-hidden="true"><span class="tiny mono quiet">${esc(p.mark || "")}</span><b></b></span>`).join("")}
          <label class="sr" for="ship-db-pick">Point to restore, in the last 30 days</label><input type="range" id="ship-db-pick" min="0" max="${SPAN}" step="5" data-model="ship.db.at" data-model-live value="${pickAt(s)}"></div>
          <div class="row between tiny quiet num"><span>${when(SPAN).split(" ").slice(0, 2).join(" ")}</span><span>now</span></div></div>
        ${points(s).length ? `<div class="row wrap">${points(s).map((p) => `<button type="button" class="btn sm" data-act="set" data-path="ship.db.at" data-value="${SPAN - p.minutesAgo}" aria-pressed="${at === p.minutesAgo}">${esc(p.label)}</button>`).join("")}</div>` : ""}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}<button type="button" class="btn primary" data-act="ship-db-copy"><span>Make a copy from <span class="num" data-tick="ship-db-at">${when(at)}</span></span></button></div>
      </div>`;
    },
  });
  VC.on("ship-db-copy", () => {
    const s = VC.state;
    s.ship.db.copy = { at: SPAN - pickAt(s), state: "run", secs: 0 };
  });
  VC.on("ship-db-discard", () => {
    VC.state.ship.db.copy = null;
    VC.state.ui.dialog = null;
    VC.toast("Copy discarded");
  });
  VC.on("ship-db-swap", (el) => {
    const s = VC.state;
    const db = s.ship.db;
    const at = when(db.copy.at);
    if (VC.ask("restores", "ship-db-swap", el.dataset, { title: `Replace ${VC.project().name} production data with the copy from ${at}`, detail: production(s).url })) return;
    db.tables.forEach((t) => { const rows = rowsAt(t, db.copy.at); if (rows !== null) t[1] = rows; });
    db.taken.unshift({ label: "Before the restore", minutesAgo: 0 });
    db.copy = null;
    db.at = SPAN;
    s.audit.unshift({ icon: "db", what: `Restored the ${VC.project().name} database to ${at}`, by: s.me.name, channel: "web", ...VC.activityStamp() });
    s.ui.dialog = null;
    VC.toast(`Production data replaced with the copy from ${at}`);
  });

  VC.on("ship-part", (el) => { VC.state.ui.shipPart = VC.state.ui.shipPart === el.dataset.id ? null : el.dataset.id; });
  VC.on("ship-need-focus", (el) => { VC.state.ui.focus = `need-${el.dataset.id}-${el.dataset.i}`; });
  VC.dialog("ship-unsigned", {
    title: "Ship unsigned?",
    render: (s) => `<div class="stack loose"><p>Windows will warn people that the app is from an unknown publisher.</p><div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Ship unsigned", "ship-need", { kind: "primary", data: { id: "windows", i: s.ui.dialogArg, unsigned: 1 } })}</div></div>`,
  });
  VC.on("ship-need", (el) => {
    VC.state.ui.dialog = null;
    const t = ensure(VC.state, el.dataset.id);
    const need = t.needs[Number(el.dataset.i)];
    const n = NEEDS[need[0]] || {};
    const f = n.form && VC.state.ui.shipNeed[`${el.dataset.id}-${el.dataset.i}`];
    if (f && !el.dataset.unsigned) {
      const missing = [...(f.file ? [] : [`the ${n.form.file} file`]), ...n.form.fields.filter((name) => !String(f.fields[name.replace(/\s/g, "")] || "").trim())];
      f.note = missing.length ? `Add ${missing.join(" and ")}` : null;
      if (f.note) return;
    }
    need[1] = true;
    if (el.dataset.unsigned) { t.unsigned = true; need[0] = "Ships unsigned"; }
    if (!undone(t) && t.state === "off") t.status = "Ready to build";
    VC.toast(el.dataset.unsigned ? "Windows builds will ship unsigned" : NEEDS[need[0]].done);
  });
  const whereOf = (s, m) => m.where || (s.containers.find((c) => c.role === m.box) || s.containers[0] || { id: VC.boxId(s) }).id;
  VC.on("ship-build", (el) => {
    const s = VC.state;
    if (held()) { VC.toast(`${VC.pauseWord(VC.state, VC.project())}. Nothing new starts`); return; }
    const id = el.dataset.id;
    const t = ensure(s, id);
    const m = STORE[id];
    const n = Math.max(0, ...buildsOf(s, id).map((b) => b.n)) + 1;
    const phases = m.phases.filter(([name]) => !(t.unsigned && name === "Sign"));
    s.builds.unshift({ id: `b-${id}-${n}`, target: id, owner: id, n, state: "run", secs: 0, costCents: 0, where: whereOf(s, m), step: phases[0][0], phases, phase: 0, phaseSecs: 0, done: t.unsigned ? `${m.done}, unsigned` : m.done, day: s.billing.day });
    Object.assign(t, { state: "run", status: `Build ${n} building` });
    if (VC.syncChat) VC.syncChat(VC.project());
    VC.toast(`Build ${n} started`);
  });
  const the = (track) => (track === "App Store" ? "the App Store" : track === "Closed testing" ? "closed testing" : track);
  const canRelease = (s, b) => b && VC.may("build") && !held() && !b.live && !b.released &&
    buildsOf(s, b.target).find((x) => x.state === "ok") === b &&
    !buildsOf(s, b.target).some((x) => x.state === "wait" || x.state === "run" || x.review);
  VC.dialog("ship-submit", {
    get title() { const b = VC.state.builds.find((x) => x.id === VC.state.ui.dialogArg); return b ? `Submit build ${b.n}` : "Submit"; },
    render: (s) => {
      const b = s.builds.find((x) => x.id === s.ui.dialogArg);
      if (!canRelease(s, b)) return "<p role='alert'>This build changed. Review the current build before submitting.</p>";
      const m = STORE[b.target];
      if (!m.tracks.includes(s.ui.shipTrack)) s.ui.shipTrack = m.tracks[0];
      return `<div class="stack loose"><div class="stack tight"><span class="field-label">Goes live on</span>${ui.seg("ui.shipTrack", m.tracks.map((x) => [x, x]), { label: "Track" })}</div>
        <p class="small quiet">${esc(m.maker)} reviews it first. When ${esc(m.maker)} approves, it goes live on ${esc(the(s.ui.shipTrack))}.</p>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.confirm(`Submit to ${the(s.ui.shipTrack)}`, "ship-submit", { key: "stores", kind: "primary", data: { id: b.id }, what: `Submit ${VC.project().name} build ${b.n} to ${the(s.ui.shipTrack)}` })}</div></div>`;
    },
  });
  /* The store's answer: approval puts the build live on the track chosen at submission; a rejection names the store's reason where the build was submitted from. */
  VC.on("ship-store-answer", (el) => {
    const s = VC.state;
    const b = s.builds.find((x) => x.review && x.target === s.ui.shipTarget) || s.builds.find((x) => x.review);
    if (!b) return;
    const m = STORE[b.target];
    const p = VC.project();
    const t = ensure(s, b.target);
    b.review = false;
    if (el.dataset.ok) {
      b.live = b.track;
      Object.assign(t, { state: "ok", status: `Build ${b.n} live on ${b.track}` });
      s.audit.unshift({ icon: "ship", what: `${m.maker} approved ${p.name} build ${b.n} · live on ${b.track}`, by: m.store, channel: "store", ...VC.activityStamp() });
      VC.toast(`Build ${b.n} is live on ${b.track}`);
      return;
    }
    b.rejected = m.reason;
    Object.assign(t, { state: "fail", status: `Rejected · ${m.reason}` });
    s.audit.unshift({ icon: "ship", what: `${m.maker} rejected ${p.name} build ${b.n}: ${m.reason}`, by: m.store, channel: "store", ...VC.activityStamp() });
    const at = s.messages[b.thread] ? b.thread : "root";
    s.messages[at].push({ from: "agent", text: `${m.maker} rejected build ${b.n}: ${m.reason}`, card: { kind: "rejected", target: b.target, n: b.n, ask: `store-${p.id}-${b.id}` } });
    s.inbox.unshift({ id: `store-${p.id}-${b.id}`, project: p.id, thread: at === "root" ? null : at, kind: "store", title: `Build ${b.n} rejected`, detail: "", done: false, minutesAgo: 0,
      actions: [{ label: "Submit again", act: "ship-resubmit", data: { project: p.id, id: b.id } }, { label: "Build again", act: "ship-rebuild", icon: "play", data: { project: p.id, id: b.target, ask: `store-${p.id}-${b.id}` } }] });
    p.waiting += 1;
    VC.toast(`${m.maker} rejected build ${b.n}`);
  });
  VC.on("ship-rebuild", (el) => {
    const s = VC.state;
    const item = s.inbox.find((i) => i.id === el.dataset.ask);
    if (item && !item.done) { item.done = true; const p = s.projects.find((x) => x.id === item.project); if (p) p.waiting = Math.max(0, p.waiting - 1); }
    s.ui.project = el.dataset.project;
    VC.focus(el.dataset.project);
    VC.go(`ship/${el.dataset.id}`);
    VC.act("ship-build", { id: el.dataset.id });
  });
  VC.on("ship-resubmit", (el) => {
    const s = VC.state;
    s.ui.project = el.dataset.project;
    VC.focus(el.dataset.project);
    const b = s.builds.find((x) => x.id === el.dataset.id);
    if (!b) return;
    VC.go(`ship/${b.target}`);
    Object.assign(s.ui, { dialog: "ship-submit", dialogArg: b.id });
  });
  VC.on("ship-submit", (el) => {
    const s = VC.state;
    const b = s.builds.find((x) => x.id === el.dataset.id);
    if (!canRelease(s, b)) return VC.toast("Review the current build before submitting.");
    const m = STORE[b.target];
    const track = s.ui.shipTrack && m.tracks.includes(s.ui.shipTrack) ? s.ui.shipTrack : m.tracks[0];
    if (VC.ask("stores", "ship-submit", el.dataset, { title: `Submit ${VC.project().name} build ${b.n} to ${the(track)}`, detail: b.step })) return;
    const from = s.activity.find((x) => x.build === b.id);
    const p = VC.project();
    s.inbox.filter((i) => !i.done && i.id === `store-${p.id}-${b.id}`).forEach((i) => { i.done = true; p.waiting = Math.max(0, p.waiting - 1); });
    delete b.rejected;
    Object.assign(b, { review: true, track, thread: b.thread || (from ? from.thread : "root") });
    Object.assign(ensure(s, b.target), { state: "run", status: `Build ${b.n} in review` });
    s.audit.unshift({ icon: "ship", what: `Submitted ${VC.project().name} build ${b.n} to ${the(track)}`, by: s.me.name, channel: "web", ...VC.activityStamp() });
    s.ui.dialog = null;
    VC.toast(`Build ${b.n} submitted to ${the(track)}`);
  });
  VC.on("ship-release", (el) => {
    const s = VC.state;
    const b = s.builds.find((x) => x.id === el.dataset.id);
    if (!canRelease(s, b)) return VC.toast("Review the current build before publishing.");
    const t = ensure(s, b.target);
    if (VC.ask("desktop", "ship-release", el.dataset, { title: `Release ${VC.project().name} ${t.name} build ${b.n} as the public download`, detail: download(s, b) })) return;
    s.builds.filter((x) => x.target === b.target).forEach((x) => { x.released = x === b; });
    Object.assign(t, { state: "ok", status: `Build ${b.n} released` });
    s.audit.unshift({ icon: "ship", what: `Released ${VC.project().name} ${t.name} build ${b.n} as the public download`, by: s.me.name, channel: "web", ...VC.activityStamp() });
    s.ui.dialog = null;
    VC.toast(`${t.name} build ${b.n} is the public download`);
  });

  VC.on("ship-try", (el) => {
    const s = VC.state;
    if (!VC.may("build")) return;
    let d = s.devices.find((x) => x.id === el.dataset.device);
    if (!d) { d = deviceOf(s, el.dataset.device); s.devices.push(d); }
    const newest = buildsOf(s, el.dataset.target).find((b) => b.state === "ok");
    if (!d.steps.length) d.steps = (d.script || [`Open ${VC.project().name}`, "Go through the first screen", "Close it"]).slice();
    Object.assign(d, { state: "run", started: true, recordingForLatest: false, step: 0, stepSecs: 0, secs: 0, costCents: 0, idleSecs: 0, by: d.by || "Claude Code", build: newest ? newest.n : null, day: s.billing.day });
    Object.assign(s.ui, { tryOpen: d.id, shipReplay: null });
  });
  const tried = (s, d) => { if (d.thread && s.messages[d.thread]) s.messages[d.thread].push({ from: "system", card: { kind: "tried", device: d.id } }); };
  VC.on("ship-try-stop", (el) => {
    if (!VC.may("build")) return;
    const d = VC.state.devices.find((x) => x.id === el.dataset.id);
    d.state = "off";
    tried(VC.state, d);
    VC.toast("Session stopped.");
  });
  VC.on("ship-try-close", () => { Object.assign(VC.state.ui, { tryOpen: null, shipReplay: null }); });
  VC.on("ship-watch", (el) => {
    const d = deviceOf(VC.state, el.dataset.id);
    if (d.recording && d.state !== "run") VC.state.ui.shipReplay = { id: d.id, at: 0, secs: 0 };
  });

  /* Checks: a run on a machine of its own, through its stages to the plan's ends. The Change panel and the Running list read them. */
  const STAGES = { restore: "Set up", gen: "Generate", model: "Model", simulate: "Simulate", replay: "Replay", types: "Types", proof: "Proofs", tests: "Tests", explore: "Click-through", preview: "Deploy preview" };
  const QUICK = { restore: 3, gen: 2, model: 3, simulate: 6, replay: 3, types: 4, proof: 8, tests: 6, explore: 5, preview: 4 };
  VC.STAGES = STAGES;
  const free = (s, r) => { s.containers = s.containers.filter((c) => !(c.id === r.box && c.role === "Check")); };
  VC.startRun = (s, { title, thread, trigger, env, note = "", cacheHit = 0.95, plan = Object.keys(STAGES).map((name) => ({ secs: QUICK[name], end: "ok", note: name === "preview" ? note : "" })) }) => {
    const id = `r-${Math.max(0, ...s.runs.map((r) => Number(r.id.slice(2)))) + 1}`;
    const r = { id, title, thread, trigger, state: "run", secs: 0, costCents: 0, cacheHit, box: VC.checkBox(s, id, thread), env, cached: [], plan, day: s.billing.day, stages: Object.keys(STAGES).map((name, i) => [name, i ? "wait" : "run", 0, ""]) };
    s.runs.unshift(r);
    return r;
  };
  VC.on("runs-cancel", (el) => {
    const s = VC.state;
    const r = s.runs.find((x) => x.id === el.dataset.id);
    if (!r) return;
    free(s, r);
    Object.assign(r, { state: "off", cancelled: true, costCents: VC_RUN_CENTS(r.secs) });
    r.stages.forEach((x) => { if (x[1] === "run" || x[1] === "wait") x[1] = x[1] === "run" ? "cut" : "off"; });
  });

  VC.tick((s) => {
    let redraw = false;
    s.runs.forEach((r) => {
      if (r.state !== "run" || r.held) return;
      const i = r.stages.findIndex((x) => x[1] === "run");
      if (i < 0) return;
      const stage = r.stages[i];
      r.secs += 1;
      stage[2] += 1;
      if (!VC.project().capPaused) r.costCents += VC_RUN_CENTS(r.secs) - VC_RUN_CENTS(r.secs - 1);
      const p = r.plan && r.plan[i];
      if (!p || stage[2] < p.secs) return;
      stage[1] = p.end;
      stage[3] = p.note;
      if (p.cached) r.cached.push(stage[0]);
      if (p.end === "fail") { r.state = "fail"; r.stages.slice(i + 1).forEach((x) => { x[1] = "off"; }); }
      else if (r.stages[i + 1]) r.stages[i + 1][1] = "run";
      else r.state = "ok";
      if (r.state !== "run") {
        const failed = r.state === "fail";
        s.audit.unshift({ icon: "runs", eventKind: failed ? "build_failed" : "build_previewing", what: failed ? "Build failed" : "Checks passed", project: s.here, channel: "system", by: "Slop", ...VC.activityStamp() });
        free(s, r);
      }
      redraw = true;
    });
    s.devices.forEach((d) => {
      if (d.state !== "run") return;
      const cents = VC.charge(RATES[d.id] || DEVICE, "Devices", 1);
      d.secs += 1;
      d.costCents += cents;
      const t = s.threads.find((x) => x.id === d.thread);
      if (t) t.costCents += cents;
      VC.setText(`dev-secs-${d.id}`, ui.dur(d.secs));
      VC.setText(`dev-cost-${d.id}`, ui.cents(d.costCents));
      d.stepSecs = (d.stepSecs || 0) + 1;
      if (d.stepSecs < STEP_SECS) return;
      d.stepSecs = 0;
      d.step += 1;
      if (d.step >= d.steps.length) { d.state = "ok"; tried(s, d); }
      redraw = true;
    });
    const sv = s.ship.service;
    if (sv && sv.state === "awake" && (sv.idleSecs += 1) >= SERVICE_IDLE_SECS) { sv.state = "asleep"; redraw = true; }
    const p = VC.project();
    if (!p.capPaused) s.builds.filter((b) => b.state === "wait").forEach((b) => {
      Object.assign(b, { state: "run", step: b.phases[0][0] });
      Object.assign(ensure(s, b.owner), { state: "run", status: `Build ${b.n} building` });
      redraw = true;
    });
    const copy = s.ship.db.copy;
    if (copy && copy.state === "run" && (copy.secs += 1) >= COPY_SECS) { copy.state = "ok"; redraw = true; }
    s.builds.forEach((b) => {
      if (b.state !== "run") return;
      b.secs += 1;
      const rate = VC_BUILD_RATE(b.where, s.containers);
      const box = s.containers.find((c) => c.id === b.where);
      b.costCents += !box || (box.state !== "busy" && box.state !== "ready") ? VC.charge(rate, VC.lineOf(box || b.where), 1) : p.capPaused ? 0 : rate;
      VC.setText(`build-secs-${b.id}`, ui.dur(b.secs));
      VC.setText(`build-cost-${b.id}`, ui.cents(b.costCents));
      if (!b.phases) return;
      b.phaseSecs += 1;
      if (b.phaseSecs < b.phases[b.phase][1]) return;
      b.phase += 1;
      b.phaseSecs = 0;
      redraw = true;
      if (b.phase < b.phases.length) { b.step = b.phases[b.phase][0]; return; }
      const t = ensure(s, b.owner || b.target);
      s.builds.filter((x) => x.target === b.target && x !== b && x.state === "ok" && !/^Replaced/.test(x.step) && !x.released).forEach((x) => { x.step = `Replaced by ${b.n}`; });
      Object.assign(b, { state: "ok", step: b.done });
      Object.assign(t, { state: "ok", status: b.done });
    });
    if (redraw && VC.syncChat) VC.syncChat(p);
    if (redraw && (VC.current() === "ship" || VC.current() === "chat")) VC.render();
  }, { each: true });

  VC.tick((s) => {
    const r = s.ui.shipReplay;
    if (!r || VC.current() !== "ship") return;
    const d = s.devices.find((x) => x.id === r.id);
    if (!d || (r.secs += 1) < 2) return;
    r.secs = 0;
    r.at += 1;
    if (!d.recording || r.at >= d.recording.steps.length) s.ui.shipReplay = null;
    VC.render();
  });
})();
