(() => {
  const { ui, esc } = VC;
  VC.css(`
.chat-grid { display: grid; grid-template-columns: clamp(17rem, 24vw, 21rem) minmax(0, 1fr); width: 100%; min-height: 0; }
.chat-grid.paneled { grid-template-columns: 3rem minmax(0, 1fr) minmax(28rem, 36%); }
.chat-list { border-right: 1px solid var(--border); padding: 1.25rem 0.75rem; overflow-y: auto; display: flex; flex-direction: column; gap: 1.5rem; }
.chat-list .nav button { gap: 0.625rem; }
.chat-list .nav button[aria-current="page"] { background: var(--accent); }
.chat-mark { flex: none; width: 1rem; display: inline-flex; justify-content: center; }
.chat-verb { flex: none; font-size: 0.8125rem; color: var(--muted-foreground); }
.chat-list .disclosure > summary { padding-left: 0.5rem; font-size: 0.75rem; }
.chat-list .disclosure-body { padding-top: 0.25rem; gap: 1px; }
.chat-list .chat-needs-flash { outline: 2px solid var(--warn); outline-offset: 2px; border-radius: var(--radius); }
.paneled .chat-list { padding: 1rem 0.375rem; gap: 0.75rem; align-items: center; }
.paneled .chat-list .nav-label, .paneled .chat-list .clip, .paneled .chat-list .chat-verb, .paneled .chat-list .disclosure { display: none; }
.paneled .chat-list .nav button { justify-content: center; padding: 0.5rem; }
.goal-choice .btn { white-space: normal; text-align: start; height: auto; padding-block: 0.375rem; }
.chat-main { display: flex; flex-direction: column; min-height: 0; min-width: 0; container-type: inline-size; }
.chat-head { padding: 1rem 1.5rem; border-bottom: 1px solid var(--border); display: flex; flex-direction: column; gap: 0.25rem; }
.chat-head h2 { font-size: 1rem; }
.chat-head h2.clip { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.chat-head.bare { display: none; }
.chat-goal { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; }
.chat-goal > .meter { width: 8rem; flex: none; }
.chat-msgs { flex: 1; min-height: 0; overflow-y: auto; padding: 1.75rem 1.5rem; display: flex; flex-direction: column; gap: 1.5rem; }
.chat-msgs > * { max-width: 44rem; width: 100%; margin-inline: auto; }
.chat-foot { padding: 0 1.5rem calc(1rem + env(safe-area-inset-bottom, 0px)); display: flex; flex-direction: column; gap: 0.75rem; }
.chat-foot > * { max-width: 44rem; width: 100%; margin-inline: auto; }
.chat-foot .strip-acts .btn { white-space: nowrap; }
.chat-foot .strip-row > .grow { flex: 1 1 14rem; }
.mark.vc { color: var(--brand); }
@container (max-width: 26rem) {
  .chat-foot .strip-row { align-items: flex-start; }
  .chat-foot .strip-row > .grow { flex: 1 1 0; }
  .chat-foot .strip-row > .dot { margin-top: 0.375rem; }
  .chat-foot .strip-acts { flex-basis: 100%; justify-content: flex-start; }
  .chat-sep { display: none; }
}
@media (min-width: 768px) {
  @container (max-width: 40rem) {
    .chat-goal { flex-wrap: nowrap; }
    .chat-goal > .meter { display: none; }
  }
}
.chat-line { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; font-size: 0.875rem; }
.chat-system { justify-content: center; text-align: center; }
.chat-fail { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 0.5rem; row-gap: 0.125rem; align-items: center; font-size: 0.875rem; }
.chat-fail > .row { grid-column: 2; }
.chat-back { display: none; }
.chat-panel { border-left: 1px solid var(--border); background: var(--card); display: flex; flex-direction: column; min-height: 0; min-width: 0; }
.chat-panel-head { display: flex; align-items: center; gap: 0.5rem; padding: 0.75rem 1rem; border-bottom: 1px solid var(--border); }
.chat-panel-body { flex: 1; min-height: 0; overflow-y: auto; padding: 1.5rem 1.25rem; display: flex; flex-direction: column; gap: 1.5rem; }
.chat-panel-foot { display: flex; justify-content: flex-end; gap: 0.5rem; padding: 0.75rem 1rem calc(0.75rem + env(safe-area-inset-bottom, 0px)); border-top: 1px solid var(--border); }
.chat-files > div { display: flex; align-items: center; gap: 0.75rem; }
.chat-path { display: flex; min-width: 0; flex: 1; }
.chat-diff { display: grid; margin: 0; padding: 0.5rem 0; font-size: 0.75rem; line-height: 1.6; overflow-x: auto; background: var(--muted); border-radius: 0 0 var(--radius) var(--radius); }
.chat-diff > span { padding-inline: 0.875rem; white-space: pre; }
.chat-diff > .add { background: color-mix(in oklch, var(--ok) 14%, transparent); }
.chat-diff > .del { background: color-mix(in oklch, var(--destructive) 14%, transparent); }
.chat-diff i { display: inline-block; width: 2.25rem; font-style: normal; color: var(--muted-foreground); user-select: none; }
.chat-bar { display: flex; gap: 2px; height: 0.625rem; }
.chat-bar > i { border-radius: 2px; background: var(--muted); min-width: 0.375rem; }
.chat-bar > .ok { background: var(--ok); }
.chat-bar > .run { background: var(--brand); }
.chat-bar > .fail { background: var(--destructive); }
.chat-bar > .cut { background: var(--muted-foreground); }
.chat-bar > .reused { background: none; box-shadow: inset 0 0 0 1.5px var(--ok); }
.chat-runs > div { display: flex; align-items: center; gap: 0.75rem; }
.chat-moves { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 0.5rem; }
.chat-moves > li { display: flex; align-items: center; gap: 0.5rem; }
.running-card { display: flex; flex-direction: column; gap: 0.625rem; }
.running-card[aria-current="true"] { border-color: var(--brand); box-shadow: 0 0 0 1px var(--brand); }
.running-kids { display: flex; flex-direction: column; gap: 0.5rem; padding-left: 0.25rem; }
.running-kid { display: grid; grid-template-columns: auto minmax(0, 1fr) auto 1.75rem; align-items: center; gap: 0.625rem; }
.running-kid code { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.chat-run-narrow { display: none; }
@media (max-width: 1199px) {
  .paneled .chat-run-wide { display: none; }
  .paneled .chat-run-narrow { display: inline-flex; margin-left: auto; }
}
@media (max-width: 767px) {
  .chat-run-wide { display: none; }
  .chat-run-narrow { display: inline-flex; margin-left: auto; }
  .chat-grid, .chat-grid.paneled { grid-template-columns: minmax(0, 1fr); }
  .chat-list { display: none; border: 0; padding: 1rem; }
  .chat-grid.show-list .chat-list { display: flex; }
  .chat-grid.show-list .chat-main { display: none; }
  .chat-back { display: inline-flex; }
  .chat-close { display: none; }
  .chat-head { padding: 0.75rem 1rem; }
  .chat-head.bare { display: flex; align-items: flex-start; border-bottom: 0; padding-bottom: 0; }
  .chat-msgs { padding: 1.25rem 1rem; gap: 1.25rem; }
  .chat-foot { padding-inline: 0.75rem; }
  .chat-goal { gap: 0.5rem 1rem; }
  .chat-goal > .grow { flex: 1 1 calc(100% - 4rem); }
  .chat-goal > .meter { flex: 1; width: auto; }
  .chat-panel { position: fixed; inset: 0; z-index: 35; border: 0; padding-top: env(safe-area-inset-top, 0px); }
}
`);

  const SPARE = /spare/i;
  const STAGE = { restore: "Set up", gen: "Generate", model: "Model", simulate: "Simulate", replay: "Replay", types: "Types", proof: "Proofs", tests: "Tests", explore: "Click-through", preview: "Deploy preview" };
  const QUICK = { restore: 3, gen: 2, model: 3, simulate: 6, replay: 3, types: 4, proof: 8, tests: 6, explore: 5, preview: 4 };
  const WORD = { ok: "passed", run: "running", fail: "failed", wait: "queued", off: "not run", cut: "cut off" };
  const runDot = (r) => (r.cancelled ? ui.dot("off", "cancelled") : ui.dot(r.state, WORD[r.state]));
  const TARGET = { ios: "iOS", android: "Android", web: "Web", macos: "macOS", windows: "Windows" };
  const DEVICE_TARGET = { ios: "ios", android: "android", browser: "web", desktop: "macos" };
  const GOAL_PIECES = ["Stories and rules", "Screens", "Checks and preview"];
  const STARTED = "Just started.";
  const SPLIT_WORDS = 9;
  const FIRST_PIECES = ["PRD and first spec", "First screen"];
  const FIRST_SUMMARY = { [FIRST_PIECES[0]]: "Drafted the PRD from your prompt and a first story with its rules.", [FIRST_PIECES[1]]: "Built the first screen from the PRD." };

  const chatOf = (s, id) => VC.records(id);
  const chat = (s) => chatOf(s, VC.project().id);
  const thread = (s, id) => chat(s).threads.find((t) => t.id === id);
  const open = (t) => t.state === "working" || t.state === "waiting";
  const merged = (t) => t.state === "done" && /^Merged/.test(t.summary);
  const planned = (c, t) => c.goal?.threads.includes(t.id);
  const externalWorkers = "External workers may still be running.";
  const schedulingStopped = `Scheduling stopped. ${externalWorkers}`;
  const activeWorker = (c, t) => planned(c, t) && t.state === "working" && !t.stopped && !t.retry;
  const workerNotice = (c, t) => VC.may("build") && activeWorker(c, t)
    ? '<span class="small quiet">External workers may keep running after you stop or close this task.</span>' : "";
  const stamp = (c, id, m) => {
    const t = m.from === "agent" && !m.vendor && c.threads.find((x) => x.id === id);
    return t ? { ...m, vendor: VC.account(t.account).vendor } : m;
  };
  const say = (c, id, m) => { (c.messages[id] ||= []).push(stamp(c, id, typeof m === "string" ? { from: "agent", text: m } : m)); };
  const userTurn = (c, id, text, tier, attachments = [], at) => {
    VC.free.accept(VC.state);
    const t = c.threads.find((x) => x.id === id);
    if (t) t.tier = tier;
    const messages = c.messages[id] ||= [];
    messages.splice(at ?? messages.length, 0, { from: "me", text, tier, ...(attachments.length ? { attachments } : {}) });
  };
  const runOf = (s, t) => s.runs.find((r) => r.thread === t.id);
  const passed = (s, t) => (runOf(s, t) || {}).state === "ok";
  const checking = (s, t) => t.state === "review" && (runOf(s, t) || {}).state === "run";
  const previewOf = (s, t) => s.envs.find((e) => e.id === `preview-${t.id}`);
  const counts = (add, del) => `<span class="num small nowrap"><span class="tone-ok">+${add}</span> <span class="tone-fail">−${del}</span></span>`;
  const mins = (secs) => (secs < 60 ? `${Math.round(secs)}s` : secs < 3600 ? `${Math.floor(secs / 60)}m` : `${Math.floor(secs / 3600)}h ${String(Math.floor((secs % 3600) / 60)).padStart(2, "0")}m`);
  const coordinator = `<span class="mark vc" role="img" aria-label="slop.tech" title="slop.tech">${ui.icon("cloud", 14)}</span>`;
  const outLink = (url, label = "Open preview", cls = "btn sm") => `<a class="${cls}" href="https://${esc(url)}" target="_blank" rel="noopener">${/\bclip\b/.test(cls) ? `<span class="clip">${esc(label)}</span>` : esc(label)}${ui.icon("out", 14)}</a>`;
  const previewLink = (...args) => (VC.may("preview") ? outLink(...args) : "");
  const slept = (b) => (b.lastSeenMin >= 1 ? ui.ago(b.lastSeenMin) : "");
  const narrow = () => { try { return matchMedia("(max-width: 767px)").matches; } catch (e) { return false; } };

  /* New work goes to the first account in the fallback order that is not full; a vendor with several subscriptions uses the one the project chose. */
  const inCloud = (a) => a.where === "key" || a.where === "metered" || a.where === "slop";
  const full = (a) => a.limitHit || (a.windows.length ? a.windows.some((w) => w.used >= 1) : a.capCents != null && a.spentCents >= a.capCents);
  const mine = (s) => s.accounts.filter((a) => a.owner === s.me.email);
  const chosen = (s, ids) => {
    const project = VC.project();
    const accounts = mine(s);
    if (!accounts.length) return [VC.account("slop")];
    const picks = project?.accounts?.[VC.who()] || {};
    return ids.map((id) => accounts.find((a) => a.id === id)).filter((a) => a && (!picks[a.vendor] || picks[a.vendor] === a.id || inCloud(a) || !s.accounts.some((x) => x.id === picks[a.vendor])));
  };
  const subscribed = (a) => a.where === "local" || a.where === "box";
  const machineOf = (s, a) => a.where === "local" && s.bridges.find((b) => b.name === a.device);
  const asleep = (s, a) => !!a && a.where === "local" && s.bridges.some((b) => b.name === a.device && !b.online && b.lastSeenMin >= 2);
  const order = (s) => [...s.failover.order, ...mine(s).map((a) => a.id).filter((id) => !s.failover.order.includes(id))];
  const roomy = (s, ids = order(s)) => {
    const all = chosen(s, order(s));
    const asks = (a) => subscribed(a) && (s.failover.lastSwitch || {}).to !== a.id && all.slice(0, all.indexOf(a)).some((x) => subscribed(x) && x.vendor === a.vendor);
    return chosen(s, ids).find((a) => !full(a) && !asks(a) && !asleep(s, a));
  };
  VC.nextAccount = (s) => roomy(s);
  const placeOf = (s, a) => (a.where === "local" ? a.device : a.where !== "box" ? a.label : a.owner === s.me.email ? "Your cloud box" : `${(s.team.find((m) => m.email === a.owner) || { name: a.owner.split("@")[0] }).name.split(" ")[0]}'s cloud box`);
  const driver = (s, t) => {
    const a = VC.account(t.account);
    return { thread: t.id, kind: "agent", label: VC.harness(a), where: inCloud(a) && t.container ? t.container : a.device };
  };
  const cloudFor = (s, from) => {
    const ok = (a) => a.vendor === from.vendor && !full(a);
    return mine(s).find((a) => ok(a) && a.where === "box") || mine(s).find((a) => ok(a) && inCloud(a));
  };
  const cloudOffer = (s, t) => !VC.project().capPaused && movable(t) && !!cloudFor(s, VC.account(t.account));

  /* A thread whose computer went to sleep waits on the person with one offer: continue in the cloud. It leaves once the thread moves or the computer wakes. */
  const offers = (s, p, c) => c.threads.forEach((t) => {
    const id = `handoff-${p.id}-${t.id}`;
    const item = s.inbox.find((i) => i.id === id);
    const a = VC.account(t.account);
    const stalled = t.state === "working" && !t.stopped && asleep(s, a) && !p.capPaused && !!cloudFor(s, a);
    if (stalled && !(item && !item.done)) {
      const fresh = { id, project: p.id, thread: t.id, kind: "handoff", title: `${t.title}: ${a.device} asleep`, detail: "", done: false, minutesAgo: 0,
        actions: [{ label: "Continue in the cloud", act: "handoff-ask", icon: "cloud", data: { project: p.id, id: t.id } }] };
      if (item) Object.assign(item, fresh); else s.inbox.unshift(fresh);
      p.waiting += 1;
    } else if (!stalled && item && !item.done) {
      item.done = true;
      p.waiting = Math.max(0, p.waiting - 1);
    }
  });
  const loose = (c) => c.builds.filter((b) => b.state === "run" && !c.activity.some((x) => x.build === b.id));
  const mains = (c) => c.runs.filter((r) => r.state === "run" && !r.held);
  const held = (s, p, t) => t.stopped || asleep(s, VC.account(t.account)) || full(VC.account(t.account)) || s.inbox.some((i) => !i.done && i.kind === "switch" && i.project === p.id && i.thread === t.id);
  const runningThreads = (s, p, c) => c.threads.filter((t) => t.state === "working" && !held(s, p, t));
  const sync = (p) => {
    const s = VC.state;
    const c = VC.records(p.id);
    p.running = runningThreads(s, p, c).length + loose(c).length + mains(c).length;
    offers(s, p, c);
    c.threads.filter((t) => t.replyOnWake && !asleep(s, VC.account(t.account))).forEach((t) => {
      say(c, t.id, t.replyOnWake);
      delete t.replyOnWake;
    });
  };

  /* A project's containers: a thread's are freed when it stops being driven and taken again when it resumes. */
  const boxes = (s, c, t) => c.containers.filter((b) => b.thread === t.id);
  const warmSpare = (s, p) => {
    if (p.capPaused || s.org.suspended || s.containers.some((b) => SPARE.test(b.role) && b.state === "ready")) return;
    const size = "4 vCPU, 8 GB";
    s.containers.push({ id: VC.boxId(s), role: "Warm spare", size, state: "ready", thread: null, idleSecs: 0, billedSecs: 0, rate: s.rates[size], start: "warm pool", startSecs: 1 });
  };
  const spare = (s) => {
    const warm = s.containers.find((b) => SPARE.test(b.role) && b.state === "ready" && !b.thread);
    if (warm) return Object.assign(warm, { role: "Agent workspace", state: "busy", idleSecs: 0 });
    const size = "4 vCPU, 8 GB";
    const made = { id: VC.boxId(s), role: "Agent workspace", size, state: "busy", thread: null, idleSecs: 0, billedSecs: 0, rate: s.rates[size], start: "snapshot", startSecs: 4 };
    s.containers.push(made);
    return made;
  };

  const settle = (s, c, p, t, state) => {
    if (t.state === "working") p.running = Math.max(0, p.running - 1);
    t.state = state;
    t.endedMin ??= 0;
    c.activity = c.activity.filter((x) => x.thread !== t.id);
    boxes(s, c, t).filter((b) => b.state === "busy").forEach((b) => Object.assign(b, b.role === "Mac runner" ? { state: "hibernated", rate: 0, asleepMin: 0 } : p.capPaused ? { state: "hibernated", rate: 0, asleepMin: 0, capPaused: {} } : { state: "ready", idleSecs: 0 }));
    sync(p);
  };

  const answered = (s, p, t, kinds) => s.inbox.filter((i) => !i.done && i.project === p.id && i.thread === t.id && kinds.includes(i.kind)).forEach((i) => { i.done = true; p.waiting = Math.max(0, p.waiting - 1); });
  const placed = (t) => t.state === "working" || (t.state === "waiting" && !t.retry && !t.left);
  const room = (c, p) => c.threads.filter(placed).length < (p.maxParallel || 8);
  const TURN_SECS = 8;
  let turns = 0;
  const turn = (c, t) => {
    const lead = c.activity.find((x) => x.thread === t.id && !x.parent);
    if (lead) c.activity.push({ id: `${lead.id}-w${(turns += 1)}`, thread: t.id, kind: "command", label: "pnpm exec vitest run --changed", where: t.container || lead.where, state: "wait", secs: 0, parent: lead.id, detail: "queued", ends: TURN_SECS });
  };
  const resume = (s, c, p, t) => {
    if (t.state === "working" && !t.stopped) return;
    delete t.stopped;
    answered(s, p, t, ["question", "retry"]);
    t.state = "working";
    delete t.endedMin;
    p.running += 1;
    boxes(s, c, t).filter((b) => b.role !== "Mac runner").forEach((b) => Object.assign(b, { state: "busy", rate: s.rates[b.size], idleSecs: 0 }));
    const a = VC.account(t.account);
    const run = asleep(s, a) ? { state: "wait", stalled: true, detail: `${a.device} asleep` } : { state: "run", detail: "" };
    const row = c.activity.find((x) => x.thread === t.id && !x.parent);
    if (row) Object.assign(row, run);
    else c.activity.push({ id: `x-${t.id}`, ...driver(s, t), ...run, secs: 0 });
    turn(c, t);
    sync(p);
  };
  const away = (s, t) => {
    const a = VC.account(t.account);
    if (!asleep(s, a)) return false;
    Object.assign(s.ui, { dialog: "handoff", dialogArg: t.id, drawer: null });
    VC.toast(`${a.device} asleep. Continue in the cloud to go on`);
    return true;
  };

  /* An agent goes back to a thread: a steer, a rebase, failed checks once a place is free, or a try again. It hands in again, and its checks start over on that push. */
  const work = (s, c, p, t, text) => {
    ["blocked", "checksFailed", "retry", "fresh", "waitsForMember"].forEach((k) => delete t[k]);
    if (!t.container) { const b = spare(s); b.thread = t.id; t.container = b.id; warmSpare(s, p); }
    resume(s, c, p, t);
    if (text) say(c, t.id, text);
  };
  const hold = (c, p, r) => {
    if (!p.capPaused) return;
    Object.assign(r, { held: true, heldAt: 0 });
    r.stages[0][1] = "wait";
    const box = c.containers.find((b) => b.id === r.box);
    if (box) { box.capPaused = { state: box.state, rate: box.rate, asleepMin: box.asleepMin }; Object.assign(box, { state: "hibernated", rate: 0, asleepMin: 0 }); }
  };
  const push = (s, c, p, t) => {
    c.runs.filter((x) => x.thread === t.id && x.state === "run").forEach((x) => VC.act("runs-cancel", { id: x.id }));
    const url = `${t.branch}.${p.id}.preview.slop.tech`;
    const run = VC.startRun(c, { title: t.title, thread: t.id, trigger: "push", env: `preview-${t.id}`, note: url.replace(".slop.tech", "") });
    run.handIn = true;
    const e = c.envs.find((x) => x.id === `preview-${t.id}`);
    if (e) e.state = "run";
    else c.envs.push({ id: `preview-${t.id}`, name: `Preview: ${t.title}`, url, state: "run", version: nextVersion(c), deployedMin: 0, by: VC.harness(VC.account(t.account)) });
    hold(c, p, run);
    return run;
  };

  const stopBuild = (s, id) => {
    const b = s.builds.find((x) => x.id === id);
    if (!b || b.state !== "run") return;
    Object.assign(b, { state: "off", step: "Stopped" });
    const target = s.targets.find((x) => x.id === b.owner);
    if (target) Object.assign(target, { state: s.builds.some((x) => x.target === b.target && x.state === "ok") ? "ok" : "off", status: `Build ${b.n} stopped` });
  };

  const stopThread = (s, c, p, t, word = "Stopped") => {
    s.inbox.filter((i) => !i.done && i.project === p.id && i.thread === t.id).forEach((i) => { i.done = true; p.waiting = Math.max(0, p.waiting - 1); });
    if (c === s) {
      s.runs.filter((r) => r.thread === t.id && r.state === "run").forEach((r) => VC.act("runs-cancel", { id: r.id }));
      c.activity.filter((x) => x.thread === t.id && x.build).forEach((x) => stopBuild(s, x.build));
    }
    settle(s, c, p, t, "done");
    c.specs.filter((sp) => sp.thread === t.id).forEach((sp) => {
      c.prd.forEach((sec) => { sec.stories = sec.stories.filter(([id]) => id !== sp.id); });
      c.specs.splice(c.specs.indexOf(sp), 1);
    });
    c.design.comments.filter((x) => x.thread === t.id && x.state === "sent").forEach((x) => Object.assign(x, { state: "open", thread: null }));
    if (c === s && VC.review) VC.review.spine(s);
    t.summary = `${word}. Its work is kept.`;
    say(c, t.id, `${word}. Its work is kept.`);
  };

  const stopAgent = (s, c, p, t) => {
    const message = activeWorker(c, t) ? schedulingStopped : `Stopped the agent on ${t.title}`;
    const waits = t.state === "waiting";
    if (!waits) answered(s, p, t, ["question", "switch", "handoff"]);
    c.activity.filter((x) => x.thread === t.id && x.build).forEach((x) => stopBuild(s, x.build));
    c.activity = c.activity.filter((x) => x.thread !== t.id);
    boxes(s, c, t).filter((b) => b.state === "busy" && b.role !== "Check").forEach((b) => Object.assign(b, b.role === "Mac runner" ? { state: "hibernated", rate: 0, asleepMin: 0 } : { state: "ready", idleSecs: 0 }));
    Object.assign(t, { state: waits ? "waiting" : "working", stopped: true, stoppedBy: s.me.email });
    say(c, t.id, { from: "system", stoppedBy: s.me.email });
    sync(p);
    VC.toast(message);
  };

  const mainEnv = (s, c, p) => {
    let e = c.envs.find((x) => x.id === "preview-root");
    if (!e) c.envs.push(e = { id: "preview-root", name: "Preview", url: `main.${p.id}.preview.slop.tech`, version: "v0", by: s.me.name });
    return e;
  };
  const merge = (s, c, p, t, how = "Merged.", deployed = null) => {
    settle(s, c, p, t, "done");
    t.summary = "Merged.";
    boxes(s, c, t).filter((b) => b.role === "Agent workspace" && b.state === "ready").forEach((b) => Object.assign(b, { thread: null }, c.containers.some((x) => SPARE.test(x.role) && x.state === "ready") ? {} : { role: "Warm spare" }));
    t.container = null;
    const drafted = c.specs.filter((sp) => sp.thread === t.id);
    const proveOn = (run) => drafted.forEach((sp) => { delete sp.thread; sp.stories.forEach((st) => st.rules.forEach((x) => Object.assign(x, run ? { state: "off", checking: run.id } : { state: "ok" }))); });
    if (deployed) {
      proveOn(null);
      Object.assign(mainEnv(s, c, p), { state: "ok", version: deployed, deployedMin: 0, holds: t.title, shipped: true });
      say(c, t.id, how);
      progress(s, c, p, t, null);
      sync(p);
      return;
    }
    const deploy = s.inbox.some((i) => !i.done && i.kind === "deploy" && i.project === p.id && i.thread === t.id);
    const r = checkMain(s, c, p, t.title, t.checksFailed ? failing(c, t) : null, (previewOf(c, t) || {}).version);
    proveOn(r);
    say(c, t.id, deploy ? `${how} Production deploy is waiting for approval.` : { from: "agent", text: `${how} ${p.capPaused ? "Checks start when builds resume." : `Checking ${mainEnv(s, c, p).version}.`}`, card: { kind: "run", run: r.id } });
    progress(s, c, p, t, r);
    sync(p);
  };
  const failing = (c, t) => {
    const r = c.runs.find((x) => x.thread === t.id);
    const at = r && r.stages.find((x) => x[1] === "fail");
    const trace = r && c.runTraces[r.id];
    return at ? { stage: at[0], note: at[3] || "", trace } : null;
  };

  const checkMain = (s, c, p, holds, fail = null, version = null) => {
    const e = mainEnv(s, c, p);
    const num = (v) => parseInt(String(v || "v0").slice(1), 10) || 0;
    const live = c.envs.find((x) => x.id === "production");
    const titles = e.holds && !e.shipped && !(live && num(live.version) >= num(e.version)) ? [...(e.titles || [e.holds]), holds] : [holds];
    Object.assign(e, { state: "run", version: version && num(version) > num(e.version) ? version : nextVersion(c), deployedMin: 0, holds: titles.length > 2 ? `${holds} +${titles.length - 1}` : titles.join(", "), titles, shipped: false });
    const names = Object.keys(STAGE);
    const stop = fail ? names.indexOf(fail.stage) : -1;
    const plan = stop < 0 ? undefined : names.slice(0, stop + 1).map((name, i) => ({ secs: QUICK[name], end: i === stop ? "fail" : "ok", note: i === stop ? fail.note : "" }));
    c.runs.filter((x) => x.thread === "root" && x.state === "run").forEach((x) => VC.act("runs-cancel", { id: x.id }));
    const r = VC.startRun(c, { title: `main · ${holds}`, thread: "root", trigger: "merge", env: e.id, note: e.url.replace(".slop.tech", ""), ...(plan ? { plan } : {}) });
    if (fail && fail.trace) c.runTraces[r.id] = { ...fail.trace };
    hold(c, p, r);
    return r;
  };

  /* A planned thread that is merged or dropped moves its goal on; once nothing is left the goal waits on the checks of its result, and is done when they pass. */
  const progress = (s, c, p, t, r) => {
    const g = c.goal;
    if (!g || g.done >= g.total || !planned(c, t)) return;
    g.done += 1;
    if (g.done < g.total) return;
    const run = r === undefined ? c.runs.find((x) => x.thread === "root" && x.trigger === "merge") : r;
    if (!run || run.state === "ok") { finish(c, g); return; }
    g.checking = run.id;
    say(c, "root", { from: "agent", text: `All ${g.total} done. Checking ${mainEnv(s, c, p).version}.`, card: { kind: "run", run: run.id } });
  };
  const finish = (c, g) => { g.passed = true; delete g.checking; say(c, "root", "Goal done."); };
  const fixGoal = (s, c, p, g, run) => {
    const at = run.stages.find((x) => x[1] === "fail");
    const v = mainEnv(s, c, p).version;
    delete g.checking;
    const t = (room(c, p) ? startThread : queueThread)(s, { tier: g.tier ?? "Normal", title: `Fix ${at ? STAGE[at[0]].toLowerCase() : "the check"} on ${v}`, messages: [{ from: "agent", text: `Started. ${at ? `${STAGE[at[0]]} failed on ${v}${at[3] ? `: ${at[3]}` : ""}.` : ""}` }] });
    if (!t) return;
    g.threads = [...g.threads, t.id];
    g.total = g.threads.length;
    say(c, "root", { from: "agent", text: `A check failed on ${v}. Added a fix to the goal.`, plan: [t.id] });
  };

  const nextVersion = (c) => `v${Math.max(0, ...c.envs.map((e) => parseInt(String(e.version).slice(1), 10) || 0)) + 1}`;
  const slug = (c, title, n) => {
    const words = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
    const name = (words.length > 24 ? words.slice(0, 25).replace(/-[^-]*$/, "") : words) || `thread-${n}`;
    return c.threads.some((t) => t.branch === name) ? `${name}-${n}` : name;
  };
  const startThread = (s, { title, branch, summary = STARTED, messages, via, ...more }) => {
    if (VC.unfunded(s)) { VC.toast(VC.unfundedLine()); return null; }
    const c = chat(s);
    const p = VC.project();
    const a = (via && VC.account(via)) || roomy(s) || chosen(s, order(s)).find((x) => x.windows.length && !asleep(s, x));
    if (!a) { VC.toast("Connect your agent first"); return null; }
    const n = c.threads.length + 11;
    const t = { id: `t${n}`, title, by: s.me.email, state: "working", account: a.id, container: null, branch: branch || slug(c, title, n), costCents: 0, startedMin: 0, summary, diff: [96 + 23 * (n % 5), 4 + (n % 7)], ...more };
    const b = spare(s);
    b.thread = t.id;
    t.container = b.id;
    warmSpare(s, p);
    c.threads.unshift(t);
    c.messages[t.id] = (full(a) ? [{ from: "agent", text: "Every account is at its limit. This starts when one resets.", card: { kind: "limit", account: a.id } }] : messages).map((m) => stamp(c, t.id, m));
    c.activity.push({ id: `x-${t.id}`, ...driver(s, t), state: full(a) ? "wait" : "run", secs: 0, detail: full(a) ? "waiting for a reset" : "" });
    turn(c, t);
    p.running += 1;
    sync(p);
    return t;
  };
  const queueThread = (s, { title, messages, ...more }) => {
    const c = chat(s);
    const a = roomy(s) || chosen(s, order(s))[0];
    if (!a) return null;
    const n = c.threads.length + 11;
    const t = { id: `t${n}`, title, by: s.me.email, state: "waiting", retry: "queued", fresh: true, account: a.id, container: null, branch: slug(c, title, n), costCents: 0, startedMin: 0, summary: "Starts when a place is free.", diff: [0, 0], ...more };
    c.threads.unshift(t);
    c.messages[t.id] = [stamp(c, t.id, { from: "agent", text: "Waiting for a free place. Starts when a thread ends." })];
    return t;
  };
  VC.startThread = (s, input) => {
    const thread = startThread(s, input);
    if (thread) VC.free.accept(s);
    return thread;
  };
  VC.orphan = (s, m, why) => s.projects.forEach((p) => {
    const c = chatOf(s, p.id);
    c.threads.filter((t) => t.by === m.email && open(t)).forEach((t) => {
      const vendor = VC.account(t.account).vendor;
      (c.messages[t.id] || []).forEach((x) => { if (x.from === "agent" && !x.vendor) x.vendor = vendor; });
      const was = t.state;
      settle(s, c, p, t, "waiting");
      if (was !== "working") delete t.endedMin;
      boxes(s, c, t).filter((b) => b.state !== "hibernated").forEach((b) => Object.assign(b, { state: "hibernated", rate: 0, asleepMin: 0 }));
      Object.assign(t, { left: m.name, leftWhy: why === "role" ? "role" : null });
      say(c, t.id, { from: "system", text: `${m.name} ${why === "role" ? "no longer builds here" : "left the team"}. Their work so far is kept.` });
    });
    sync(p);
  });
  const adopt = (s, c, p, t) => {
    const a = roomy(s) || mine(s)[0];
    if (!a) { VC.toast("Connect your agent first"); return false; }
    Object.assign(t, { by: s.me.email, account: a.id });
    delete t.left;
    delete t.leftWhy;
    say(c, t.id, { from: "system", text: `${s.me.name} continues it on ${a.label}.` });
    return true;
  };
  VC.on("thread-adopt", (el) => {
    const s = VC.state;
    if (el.dataset.project) { s.ui.project = el.dataset.project; VC.focus(s.ui.project); }
    const p = VC.project();
    const c = chat(s);
    const t = thread(s, el.dataset.id);
    if (!t || !t.left || !VC.may("build") || !adopt(s, c, p, t)) return;
    if (asks(s, t).some((i) => i.kind === "question")) { VC.toast(`${t.title} is yours. Answer its question to go on`); return; }
    if (p.capPaused) { VC.toast(`${t.title} is yours. ${VC.pauseWord(s, p)}`); return; }
    if (!room(c, p)) { t.retry = "queued"; t.fresh = true; VC.toast(`${t.title} is yours. It starts when a place is free`); return; }
    work(s, c, p, t, "Continuing where it stopped.");
    VC.toast(`${t.title} is yours`);
  });
  VC.syncChat = sync;
  VC.halt = (s, word = "Stopped: suspended") => {
    const home = s.ui.project;
    s.projects.forEach((p) => {
      s.ui.project = p.id;
      VC.focus(p.id);
      s.threads.filter(open).forEach((t) => stopThread(s, s, p, t, word));
      s.threads.filter((t) => t.checksFailed).forEach((t) => { t.waitsForMember = true; });
      s.runs.filter((r) => r.state === "run").forEach((r) => VC.act("runs-cancel", { id: r.id }));
      s.builds.filter((b) => b.state === "run").forEach((b) => stopBuild(s, b.id));
      s.containers.filter((b) => b.state === "busy" || b.state === "ready").forEach((b) => Object.assign(b, { state: "hibernated", rate: 0, asleepMin: 0 }, SPARE.test(b.role) ? { role: "Agent workspace" } : {}));
      sync(p);
    });
    s.inbox.filter((i) => !i.done && i.kind !== "wallet").forEach((i) => { i.done = true; });
    s.projects.forEach((p) => { p.waiting = 0; });
    s.ui.project = home;
    VC.focus(home);
  };

  /* In Build every message in the project chat is a goal: a project's first is two pieces, a long one three, a short one a single thread. */
  const goalText = (text) => text.replace(/^\/(goal|swarm)\s+/, "");
  const piecesOf = (c, text) => (!c.threads.length ? FIRST_PIECES : text.split(/\s+/).length >= SPLIT_WORDS ? GOAL_PIECES : [text.slice(0, 48)]);
  const goalOpen = (c) => !!c.goal && (c.goal.done < c.goal.total || !c.goal.passed);
  const buildOrAsk = (s, said, tier) => {
    const c = chat(s);
    if (!goalOpen(c)) return build(s, said, { tier });
    say(c, "root", { from: "agent", text: "A goal is open. Add this to it, or stop it and start this?", choose: said, tier });
    return true;
  };
  const build = (s, said, { tier = "Normal", add, via }) => {
    const c = chat(s);
    const text = goalText(said);
    const titles = piecesOf(c, text);
    const first = chosen(s, order(s))[0];
    if (!first) { VC.toast("Connect your agent first"); return; }
    const a = roomy(s);
    const why = asleep(s, first) ? `${first.device} is asleep` : full(first) ? `${first.label} is full` : `${first.label} asks first`;
    const p = VC.project();
    const made = titles.map((title) => (room(c, p) ? startThread : queueThread)(s, { title, via, tier, screen: title === FIRST_PIECES[1] || undefined, messages: [{ from: "agent", text: "Started. Reading the PRD and the specs this touches." }] })).filter(Boolean);
    const waits = made.filter((t) => t.fresh).length;
    if (!made.length) return;
    if (titles === FIRST_PIECES && c.prd[0] && !c.specs.length) {
      VC_FIRST(c, p, made[0].id);
      Object.assign(made[0], { prd: c.prd[0].id, prdWritten: true });
    }
    const plan = made.map((t) => t.id);
    const adding = add && goalOpen(c);
    if (adding) {
      c.goal.threads = [...c.goal.threads, ...plan];
      c.goal.total = c.goal.threads.length;
      delete c.goal.checking;
    } else c.goal = { text, tier, done: 0, total: plan.length, threads: plan };
    const on = a ? `on ${a.label}${a.id === first.id ? "" : `, because ${why}`}` : "";
    const pieces = waits === made.length && made.length === 1 ? `Waits for a free place${on ? `, then starts ${on}` : ""}` : waits === made.length ? `${made.length} pieces of work wait for a free place` : waits ? `${made.length - waits} started, ${waits} wait${waits === 1 ? "s" : ""} for a free place` : made.length > 1 ? `${made.length} pieces of work, all started` : !a ? "Every account is at its limit. That starts when one resets" : `Started ${on}`;
    say(c, "root", { from: "agent", text: `${adding ? "Added to the goal. " : ""}${pieces}.`, plan });
    VC.toast(waits === made.length && made.length === 1 ? "Waits for a free place" : waits === made.length ? `${made.length} pieces of work wait for a free place` : waits ? `${made.length - waits} started, ${waits} wait${waits === 1 ? "s" : ""} for a free place` : !a ? "Waiting for an account to reset" : made.length > 1 ? `${made.length} threads started` : "Thread started");
    return true;
  };

  /* Who may send a merged change to production: an Owner or Admin deploys it, a Developer asks for it. */
  const deployer = () => ["Owner", "Admin"].includes(VC.role());
  const pull = (s, t) => {
    const n = 30 + Number(t.id.slice(1));
    return { n, url: `https://github.com/${s.repo.mirror.target.replace("github.com/", "")}/pull/${n}` };
  };
  const mergeButton = (s, t, kind = "primary", size = "") => {
    if (!s.repo.mirror.on) return ui.btn("Merge", "merge-thread", { kind, size, data: { id: t.id } });
    const pr = pull(s, t);
    return `<a class="btn ${kind} ${size}" href="${pr.url}" target="_blank" rel="noopener"><span>Open pull request #${pr.n}</span>${ui.icon("out", 14)}</a>`;
  };
  VC.mergeButton = mergeButton;
  const mainOf = (s) => s.envs.find((e) => e.id === "preview-root");
  const deployWhat = (s, t) => {
    const e = merged(t) ? mainOf(s) : previewOf(s, t);
    const v = e && e.state === "ok" && !s.deploys.some((d) => d.v === e.version) ? e.version : `v${Math.max(0, ...s.deploys.map((d) => parseInt(String(d.v).slice(1), 10) || 0)) + 1}`;
    return { v, title: ui.deployTitle(v, merged(t), VC.project().name), detail: `${t.title}, checks passed`, verb: merged(t) ? "Deploy" : "Merge and deploy" };
  };
  const deployAsk = (s, t) => s.inbox.find((i) => !i.done && i.kind === "deploy" && i.project === VC.project().id && (i.thread === t.id || i.v === deployWhat(s, t).v));
  const shipping = (s, t) => merged(t) && !t.deployed && !s.deploys.some((d) => d.what === t.title);
  const deployable = (s, t) => shipping(s, t) && !VC.stoppedLive(s) && (mainOf(s) ? mainOf(s).state === "ok" : !!s.envs.find((e) => e.id === "production"));
  const stopRefused = (s) => { if (!VC.stoppedLive(s)) return false; VC.toast("Production stopped. Top up first"); return true; };
  const deployButton = (s, t, kind = "primary", size = "") => (deployer()
    ? ui.btn("Deploy to production", "thread-deploy", { kind, size, icon: VC.needs("production") ? "shield" : "", data: { id: t.id } })
    : ui.btn("Ask for production", "thread-ask-production", { kind, size, data: { id: t.id } }));
  /* The one action at the foot of a change: merge it while it is ready, then send it to production. */
  const nextStep = (s, t, kind = "primary") => {
    if (!VC.may("build")) return "";
    const ask = deployAsk(s, t);
    if (ask) return deployer() ? ui.btn("Approve", "approve", { kind, icon: VC.risky(ask.approve, ask.cents) ? "shield" : "", data: { id: ask.id } }) : "";
    return t.state === "review" ? (t.blocked || checking(s, t) ? "" : mergeButton(s, t, t.checksFailed ? "" : kind)) : deployable(s, t) ? deployButton(s, t, kind) : "";
  };

  const card = (s, c, t) => {
    if (c.kind === "review") {
      const of = thread(s, c.thread);
      if (!of || (t && t.id === of.id)) return "";
      if (merged(of)) return `<div class="chat-line quiet">${ui.dot("off", "merged")}<span class="clip">${esc(of.title)}</span><span>· Merged</span></div>`;
      if (of.state !== "review") return "";
      const flag = flagOf(of);
      const word = of.blocked ? "Can't merge" : of.checksFailed ? "Checks failed" : checking(s, of) ? "Checking" : "Ready for review";
      return `<div class="card row">${flag ? ui.dot(flag[0], flag[1]) : checking(s, of) ? ui.dot("run", "checking") : ui.dot("wait", "ready for review")}<span class="stack tight grow"><strong class="clip">${esc(of.title)}</strong><span class="small quiet">${word}</span></span>${ui.btn(flag ? "Open" : "Review", "open-thread", { size: "sm", data: { id: of.id } })}</div>`;
    }
    if (c.kind === "limit") {
      const a = VC.account(c.account);
      if (a.owner !== s.me.email) return "";
      const i = Math.max(0, a.windows.findIndex((x) => x.used >= 1));
      const w = a.windows[i];
      if (!w) return "";
      const ids = order(s);
      const next = roomy(s, ids.slice(ids.indexOf(a.id) + 1));
      const moved = t && t.account !== a.id && t.waitFor !== a.id && VC.account(t.account);
      const ask = !t && s.inbox.find((x) => !x.done && x.kind === "switch" && x.project === VC.project().id && x.thread);
      const onward = moved || (!t && w.used >= 1 && (ask || next));
      const then = next ? `next ${esc(next.label)}` : "then wait";
      const after = moved ? `Moved to ${esc(moved.label)}` : ask ? `Waiting for your answer: switch to ${esc(VC.account(ask.to).label)}?` : !t && w.used >= 1 && next ? `Next turn on ${esc(next.label)}`
        : asleep(s, a) ? `${esc(a.device)} asleep · ${then}` : `resets in <span class="num" data-tick="reset-${a.id}-${i}">${ui.until(w.resetsMin)}</span> · ${then}`;
      const go = ask ? `chat/${ask.thread}` : "agents";
      return `<a class="stack tight" href="#${go}" data-go="${go}" style="color:inherit"><span class="chat-line"><span>${esc(a.label)}</span><span class="num">${Math.round(w.used * 100)}%</span></span>${ui.meter(w.used, 1, w.used >= 1 && !onward ? "fail" : w.used > 0.75 ? "warn" : "", `${w.name === "5 hours" ? "5-hour" : "Weekly"} window, ${Math.round(w.used * 100)}% used`)}<span class="small quiet">${after}</span></a>`;
    }
    if (c.kind === "run") {
      const r = s.runs.find((x) => x.id === c.run);
      if (!r) return "";
      const e = r.state === "ok" && s.envs.find((x) => x.id === r.env && x.state === "ok");
      return `<div class="chat-line">${r.held ? ui.dot("wait", VC.pausedAs(s, VC.project())) : runDot(r)}<span>${{ run: r.held ? `Checks ${VC.heldAs(s, VC.project())}` : "Checking", ok: "Checks passed", fail: "A check failed" }[r.state] || (r.cancelled ? "Checks cancelled" : "Checks stopped")}</span><span class="num quiet" data-tick="run-secs-${r.id}">${ui.dur(r.secs)}</span>${e ? previewLink(e.url, "Open preview", "link small") : ""}</div>`;
    }
    if (c.kind === "env") {
      const e = s.envs.find((x) => x.id === c.env);
      return e && VC.may("preview") ? `<div class="chat-line">${outLink(e.url, e.url, "link mono small clip")}</div>` : "";
    }
    if (c.kind === "made") {
      const [prd, spec] = VC_MADE(s);
      const section = (s.prd.find((x) => x.stories.length) || s.prd[0]).id;
      const e = s.envs.find((x) => x.id === c.env);
      return `<div class="stack tight"><a href="#prd" data-go="prd">${esc(prd)}</a><a href="#prd/${section}" data-go="prd/${section}">${esc(spec)}</a>${e && VC.may("preview") ? `<span>${outLink(e.url, "Open preview", "link")}</span>` : ""}</div>`;
    }
    if (c.kind === "deployed") {
      const live = s.envs.find((e) => e.id === "production");
      const latest = s.deploys.find((d) => d.state === "live");
      const now = latest && latest.v === c.v;
      const back = deployer() && c.back && now && live && live.state !== "stopped";
      if (live && live.state === "stopped") return `<div class="row wrap">${ui.dot("fail", "stopped")}<span class="mono small">${esc(c.v)} stopped</span></div>`;
      if (!now) return `<div class="row wrap">${ui.dot("off", "replaced")}<span class="mono small">${esc(c.v)} deployed</span><span class="small quiet">${latest ? `${esc(latest.v)} is live now` : ""}</span></div>`;
      return `<div class="row wrap">${ui.dot("ok", "live")}<span class="mono small">${esc(c.v)} live</span>${live ? outLink(live.url, live.url, "link small clip") : ""}${back ? ui.btn(`Roll back to ${c.back}`, "ship-rollback", { kind: "ghost", size: "sm", data: { v: c.back } }) : ""}</div>`;
    }
    if (c.kind === "rejected") {
      const b = s.builds.find((x) => x.target === c.target && x.n === c.n);
      return VC.may("build") && b && b.rejected && !VC.state.inbox.some((i) => i.id === c.ask && !i.done) && !s.builds.some((x) => x.target === c.target && x.n > c.n)
        ? `<div class="row">${ui.btn("Submit again", "ship-resubmit", { size: "sm", data: { project: VC.project().id, id: b.id } })}${ui.btn("Build again", "ship-rebuild", { kind: "ghost", size: "sm", icon: "play", data: { project: VC.project().id, id: c.target, ask: c.ask } })}</div>` : "";
    }
    if (c.kind === "tried") {
      const d = s.devices.find((x) => x.id === c.device);
      if (!d) return "";
      const go = `ship/${DEVICE_TARGET[d.id] || "web"}?session=${d.id}`;
      return `<span>Tried on ${esc(d.name)}</span><span class="chat-sep">·</span><a href="#${go}" data-go="${go}">Watch recording</a>`;
    }
    if (c.kind === "handoff") {
      const to = VC.account(c.to);
      return `${ui.icon(to.where === "local" ? "desktop" : "cloud", 14)}<span>Continuing on ${esc(to.label)}${inCloud(to) ? "" : ` · ${esc(placeOf(s, to))}`}${c.note && to.where !== "local" ? `<br><span class="quiet">Was doing: ${esc(c.note)}</span>` : ""}</span>`;
    }
    return "";
  };

  VC.pendingPlan = (s) => !s.threads.length && s.messages.root.some((m) => m.brief);
  VC.on("approve-plan", () => {
    const s = VC.state;
    if (!VC.pendingPlan(s) || !VC.may("build") || s.ui.prdEdit) return;
    if (VC.project().capPaused) return VC.toast(VC.pauseWord(s, VC.project()));
    const overview = s.prd[0];
    if (!overview) return VC.toast("Add a requirement first");
    const { tier } = VC.chatDraft(s, "root").draft;
    if (!build(s, s.prd.map((part) => part.body || part.title).join("\n"), { tier })) return;
    VC.free.accept(s);
    s.ui.buildMode = "build";
    s.design.screen.panels[0].rows[0][0] = overview.body || overview.title;
    s.design.versions.unshift({ n: 1, minutesAgo: 0, by: s.me.name, note: "First screen", fixes: [] });
    s.ui.designVersion = 1;
    VC.go("design");
  });

  const message = (s, m, t, at) => {
    if (m.from === "me") {
      const atts = ui.attachmentsList(m.attachments);
      const model = m.tier ? `<span class="tiny quiet">${esc(m.tier)} · ${esc(ui.modelName(m.tier))}</span>` : "";
      return `<div class="msg me"><div class="body">${m.text ? `<span>${esc(m.text)}</span>` : ""}${atts}${model}</div></div>`;
    }
    if (m.needs) {
      const n = needing(s).length;
      return n ? `<div class="msg">${coordinator}<div class="body grow"><button type="button" class="plain link" data-act="chat-needs">${ui.plural(n, "thread")} need${n === 1 ? "s" : ""} you</button></div></div>` : "";
    }
    if (m.stoppedBy) m = { ...m, text: `${stopper(s, m.stoppedBy)}. Its work is kept.` };
    if (m.from === "system") return `<div class="chat-line quiet chat-system">${m.text ? `<span>${esc(m.text)}</span>` : ""}${m.card ? card(s, m.card, t) : ""}</div>`;
    const vendor = t && (m.vendor || VC.account(t.account).vendor);
    const inner = `${m.text ? `<p>${esc(m.text)}</p>` : ""}${m.card ? card(s, m.card, t) : ""}${m.brief && VC.pendingPlan(s) ? ui.btn("Review plan", null, { go: "prd", kind: "primary", size: "sm" }) : ""}${m.build ? `<div class="row">${ui.btn("Build this", "build-plan", { size: "sm", icon: "play", data: { at } })}</div>` : ""}${m.choose && goalOpen(chat(s)) ? `<div class="row wrap goal-choice">${ui.btn(`Add to ${chat(s).goal.text}`, "goal-choose", { size: "sm", data: { at, add: "1" } })}${ui.btn(`Stop ${chat(s).goal.text} and start this`, "goal-stop-ask", { size: "sm", data: { at } })}</div>` : ""}`;
    if (!inner.trim()) return "";
    return `<div class="msg">${vendor && vendor !== "slop" ? ui.mark(vendor) : coordinator}<div class="body grow">${inner}</div></div>`;
  };

  /* What a thread adds to its stream from elsewhere: a failed check the agent is fixing, and a device it is trying the change on. */
  const extras = (s, t) => {
    const r = runOf(s, t);
    const at = r && r.state === "fail" && r.stages.find((x) => x[1] === "fail");
    const trace = r && s.runTraces[r.id];
    const rule = at && esc(trace ? trace.rule : `${STAGE[at[0]]} failed`);
    const see = `<a href="#chat/${t.id}?panel=checks" data-go="chat/${t.id}?panel=checks">See the failure</a>`;
    const failed = !at || merged(t) || t.state === "done" ? "" : asks(s, t).length || t.state === "waiting"
      ? `<div class="chat-fail">${ui.dot("fail", "failed")}<span class="clip">${rule}</span><span class="row wrap small"><span class="quiet">${t.by === s.me.email ? "Fixing after your answer" : `Fixing after ${esc(starterName(s, t))}'s answer`}</span><span class="quiet">·</span>${see}</span></div>`
      : `<div class="card stack tight" style="border-color:var(--destructive)"><strong>${rule}</strong>
        <span class="row wrap small"><span class="quiet grow">${t.checksFailed ? esc(at[3] || "Waits for a free place") : t.stopped ? "Waits until you send a message" : asleep(s, VC.account(t.account)) ? `Waits for ${esc(VC.account(t.account).device)}` : "Agent is fixing it"}</span>${see}</span></div>`;
    const tries = s.devices.filter((d) => d.thread === t.id && d.state === "run").map((d) => {
      const go = `ship/${DEVICE_TARGET[d.id] || "web"}?session=${d.id}`;
      return `<div class="chat-line quiet">${ui.dot("run", "trying now")}<span>Trying on ${esc(d.name)}</span><span>·</span><a href="#${go}" data-go="${go}">Watch</a></div>`;
    }).join("");
    return failed + tries;
  };

  /* Threads that need the person, then those working, then the done ones put away. */
  const asks = (s, t) => s.inbox.filter((i) => !i.done && i.project === VC.project().id && i.thread === t.id && i.kind !== "handoff" && i.kind !== "retry");
  const stalled = (s, t) => t.state === "working" && asleep(s, VC.account(t.account));
  const pausedAsk = (s, t) => { const ask = asks(s, t)[0]; return !!VC.project().capPaused && open(t) && !t.left && (ask ? !["spend", "deploy", "production", "restore"].includes(ask.kind) : !!t.retry); };
  const resetting = (s, t) => t.state === "working" && !t.stopped && full(VC.account(t.account));
  const movable = (t) => VC.settles({ kind: "handoff", project: VC.project().id, thread: t.id });
  const theirs = (s, t) => { const items = s.inbox.filter((i) => !i.done && i.project === VC.project().id && i.thread === t.id); return open(t) && items.length > 0 && !items.some(VC.settles); };
  const stopper = (s, email) => `Stopped by ${email === s.me.email ? "you" : (s.team.find((m) => m.email === email) || { name: "a builder" }).name}`;
  const starterName = (s, t) => (s.team.find((m) => m.email === t.by) || { name: "whoever started it" }).name;
  const rejectedOf = (s, t) => ((chat(s).messages[t.id] || []).filter((m) => m.card && m.card.kind === "rejected").map((m) => m.card)
    .find((c) => s.builds.some((b) => b.target === c.target && b.n === c.n && b.rejected) && !s.builds.some((b) => b.target === c.target && b.n > c.n)));
  const needing = (s) => (VC.may("build") ? chat(s).threads.filter((t) => !theirs(s, t) && ((t.state === "waiting" && t.retry !== "queued") || t.state === "review" || (open(t) && asks(s, t).length) || stalled(s, t) || rejectedOf(s, t))) : []);
  const VERB = { question: "Answer", switch: "Switch" };
  const leftWords = (t) => (t.leftWhy === "role" ? `${t.left} no longer builds here` : `${t.left} left the team`);
  const flagOf = (t) => (t.left ? ["wait", leftWords(t), "Continue"] : t.state === "done" && rejectedOf(VC.state, t) ? ["fail", "rejected", "Rejected"] : t.retry ? ["wait", "stopped twice", "Try again"] : t.blocked && t.state === "review" ? ["fail", "can't merge", "Can't merge"] : t.checksFailed && t.state === "review" ? ["fail", "checks failed · waits for a free place", "Review"] : null);
  const verbOf = (s, t) => {
    if (pausedAsk(s, t)) return esc(VC.pauseWord(s, VC.project()));
    const i = open(t) && !t.left && asks(s, t)[0];
    return i ? VERB[i.kind] || "Approve" : flagOf(t) ? flagOf(t)[2] : stalled(s, t) ? "Continue" : t.state === "review" ? "Review" : "";
  };
  const row = (s, t, at, dot, verb = "") => `<button type="button" data-act="open-thread" data-id="${t.id}"${at === t.id ? ' aria-current="page"' : ""} title="${esc(t.title)}"><span class="chat-mark">${dot}</span><span class="clip grow">${esc(t.title)}</span>${verb ? `<span class="chat-verb">${verb}</span>` : ""}</button>`;
  const list = (s, at) => {
    const threads = chat(s).threads;
    const p = VC.project();
    const need = needing(s);
    const working = threads.filter((t) => t.state === "working" && !need.includes(t) && !theirs(s, t) && !resetting(s, t));
    const others = threads.filter((t) => (open(t) || t.state === "review") && !need.includes(t) && !working.includes(t));
    const done = threads.filter((t) => t.state === "done" && !need.includes(t));
    const otherDot = (t) => (theirs(s, t) ? ui.dot("wait", `waiting for ${starterName(s, t)}`) : t.retry === "queued" ? ui.dot("off", "starts when a place is free") : resetting(s, t) ? ui.dot("wait", "waiting for a reset")
      : flagOf(t) ? ui.dot(flagOf(t)[0], flagOf(t)[1]) : stalled(s, t) ? ui.dot("wait", `${VC.account(t.account).device} asleep`) : ui.dot("wait", t.state === "review" ? "ready for review" : "waiting"));
    const needDot = (t) => (flagOf(t) && !asks(s, t).length ? ui.dot(flagOf(t)[0], flagOf(t)[1]) : ui.dot("wait", stalled(s, t) ? `${VC.account(t.account).device} asleep` : t.state === "review" ? "ready for review" : "waiting on you"));
    return `<nav class="nav" aria-label="Project chat"><button type="button" data-act="open-thread" data-id="root"${at === "root" ? ' aria-current="page"' : ""} title="Project chat">${ui.icon("chat")}<span class="clip grow">Project chat</span></button></nav>
      ${need.length ? `<nav class="nav" id="chat-needs" aria-label="Needs you">${mergeAll(s) ? `<div class="nav-head"><span class="nav-label">Needs you</span>${mergeAll(s)}</div>` : `<span class="nav-label">Needs you</span>`}${need.map((t) => row(s, t, at, needDot(t), verbOf(s, t))).join("")}</nav>` : ""}
      ${working.length ? `<nav class="nav" aria-label="Working"><span class="nav-label">Working</span>${working.map((t) => row(s, t, at, t.stopped ? ui.dot("off", "stopped") : ui.dot("run", "working"))).join("")}</nav>` : ""}
      ${others.length ? `<nav class="nav" aria-label="Waiting on others"><span class="nav-label">Waiting on others</span>${others.map((t) => row(s, t, at, otherDot(t))).join("")}</nav>` : ""}
      ${done.length ? `<nav class="nav" aria-label="Done">${ui.disclosure(`chat-done-${p.id}`, `Done (${done.length})`, done.map((t) => row(s, t, at, ui.dot("off", merged(t) ? "merged" : "stopped"))).join(""), { open: done.some((t) => t.id === at) || undefined })}</nav>` : ""}`;
  };

  const backTo = (label) => `<button type="button" class="btn ghost icon chat-back" data-act="chat-list" aria-label="${label}">${ui.icon("back")}</button>`;

  /* Several ready threads whose checks passed merge in one action. */
  const ready = (s) => chat(s).threads.filter((t) => t.state === "review" && passed(s, t) && !t.blocked && !t.checksFailed).sort((a, b) => (b.endedMin || 0) - (a.endedMin || 0));
  const mergeAll = (s) => {
    const all = !goalOpen(chat(s)) && VC.may("build") && !s.repo.mirror.on && !VC.project().capPaused ? ready(s) : [];
    return all.length >= 2 ? ui.btn(`Merge all ready (${all.length})`, "merge-ready", { kind: "primary", size: "sm" }) : "";
  };
  const goalHead = (s) => {
    const g = chat(s).goal;
    const back = backTo("Threads");
    if (!g) return back;
    const all = VC.may("build") && goalOpen(chat(s)) ? ready(s) : [];
    const end = !goalOpen(chat(s)) || !VC.may("build");
    return `<div class="chat-goal">${back}<span class="grow clip">${esc(g.text)}</span>${ui.meter(g.done, g.total, "ok", "Goal progress")}<span class="small nowrap">${g.done} of ${g.total} done</span>
      ${all.length >= 2 && !s.repo.mirror.on && !VC.project().capPaused ? ui.btn(`Merge all ready (${all.length})`, "merge-ready", { kind: "primary", size: "sm" }) : ""}
      ${!end ? `<button type="button" class="plain small quiet" data-act="open-dialog" data-name="stop-goal" aria-label="Stop the goal">Stop</button>` : ""}</div>`;
  };

  const threadHead = (s, t) => {
    const a = VC.account(t.account);
    const machine = machineOf(s, a);
    const away = machine && !machine.online;
    const busy = chat(s).activity.some((x) => x.thread === t.id && x.state === "run") && t.state === "working" && !held(s, VC.project(), t);
    const cloud = !away && a.where === "local" && !t.moveAfterTurn && cloudOffer(s, t);
    const home = t.handedFrom && VC.account(t.handedFrom);
    const homeOnline = home && machineOf(s, home) && machineOf(s, home).online;
    const e = previewOf(s, t);
    const items = [
      VC.may("build") && { label: "Connect computer", act: "thread-computer", data: { id: t.id } },
      t.state === "working" && cloud && { label: "Continue in the cloud", act: "handoff-ask", data: { id: t.id } },
      open(t) && a.where !== "local" && homeOnline && movable(t) && !VC.project().capPaused && { label: `Continue on ${home.device}`, act: "handoff-back", data: { id: t.id } },
      e && e.state === "ok" && VC.may("preview") && { label: "Open preview ↗", act: "open-preview", data: { url: e.url } },
      { label: "Changes", go: `chat/${t.id}?panel=changes` },
      (open(t) || t.state === "review") && VC.may("build") && "sep",
      (open(t) || t.state === "review") && VC.may("build") && { label: "Close without merging", act: "close-thread", data: { id: t.id }, danger: true },
    ];
    return `<div class="row">${backTo("All threads")}<h2 class="clip grow" title="${esc(t.title)}">${esc(t.title)}</h2>
        ${busy ? `<button type="button" class="btn ghost sm chat-run-wide" data-act="running-open" data-id="${t.id}" aria-label="Running, open details">${ui.dot("run", "running")}<span>Running</span></button>` : ""}
        ${open(t) && !t.left && !t.stopped && !t.retry && !resetting(s, t) && VC.may("build") ? ui.stop("stop-thread", { data: { id: t.id }, label: `Stop ${t.title}` }) : ""}
        ${ui.menu(`thread-${t.id}`, { kind: "btn ghost icon", button: ui.icon("more"), label: "More", items })}</div>
      ${workerNotice(chat(s), t)}
      <div class="row small quiet"><span>${t.left ? "No agent · waiting for a builder" : `${esc(VC.harness(a))} · ${esc(placeOf(s, a))}`}</span>${away && !t.left ? asleep(s, a) ? `<span class="row tight tone-warn">${ui.dot("wait", "asleep")}<span>asleep <span class="num" data-tick="asleep-${machine.id}">${slept(machine)}</span></span></span>` : `<span class="row tight quiet">${ui.dot("wait", "not responding")}<span>not responding</span></span>` : ""}${busy ? `<button type="button" class="btn ghost sm chat-run-narrow" data-act="running-open" data-id="${t.id}" aria-label="Running, open details">${ui.dot("run", "running")}<span>Running</span></button>` : ""}</div>`;
  };

  /* The one next action of a thread, above its composer, by priority: what waits on the person, a driver asleep, no agent with room, a pause, a review or a deploy. */
  const pauseStrip = (s, p, t, note = "") => {
    const ask = s.inbox.find((i) => !i.done && i.kind === "spend" && (i.project === p.id || i.org));
    const l = VC.limit ? VC.limit(s, p) : { label: "Raise the cap", act: "open-cap", data: { id: p.id } };
    if (!l && !ask) return "";
    return ui.strip({ label: "Paused", tone: "warn", lead: `<span class="tone-warn row">${ui.icon("pause")}</span>`, text: VC.pauseWord(s, p), meta: note ? esc(note) : t && t.state === "working" && !t.stopped ? "This turn finishes; nothing new starts" : "", actions: [VC.raiseAction(s, p, { kind: "primary", size: "sm" })] });
  };
  const waitStrip = (s, a) => {
    const i = a.windows.findIndex((w) => w.used >= 1);
    const w = a.windows[i];
    return ui.strip({ label: "Waiting for an agent", lead: ui.dot("wait", "waiting"), text: `Waiting for ${esc(a.label)}${w ? ` · resets in <span class="num" data-tick="reset-${a.id}-${i}">${ui.until(w.resetsMin)}</span>` : ""}`, actions: [ui.btn("Add an account", "chat-add-account", { size: "sm", data: { vendor: a.vendor } })] });
  };
  /* What a change carries in its strip: its size, its checks and a way to its preview and files. */
  const changeMeta = (s, t) => {
    const r = runOf(s, t);
    const files = filesOf(s, t, r);
    const [add, del] = r?.checkpoint ? files.reduce(([a, d], [, added, removed]) => [a + added, d + removed], [0, 0]) : t.diff;
    const check = r ? `<button type="button" class="plain link small row tight nowrap" data-go="chat/${t.id}?panel=checks">${r.state === "ok" ? `${ui.icon("check", 12)} Checks passed` : r.state === "run" ? "Checking" : "A check failed"}</button>` : "";
    return `<span class="row wrap">${counts(add, del)}<span>· ${ui.plural(files.length, "file")}</span>${check}</span>`;
  };
  const changeLinks = (s, t, paneled) => {
    const e = previewOf(s, t);
    return [e && e.state === "ok" ? previewLink(e.url) : "", paneled === "changes" ? "" : ui.btn("Changes", null, { size: "sm", go: `chat/${t.id}?panel=changes` })];
  };
  const skipText = (s, ask) => {
    const to = VC.skipTo ? VC.skipTo(s, ask) : {};
    return to.next ? `Skip: next ${esc(to.next.label)}` : to.wait != null ? `Skip: it waits for the next reset, ${ui.until(to.wait)}` : "Skip: it waits for the next reset";
  };
  const strip = (s, t, paneled) => {
    const p = VC.project();
    const lead = paneled ? "" : "primary";
    if (!t) {
      if (p.capPaused) return pauseStrip(s, p, null);
      const own = s.inbox.find((i) => !i.done && i.project === p.id && !i.thread);
      if (!own) return "";
      const verb = own.kind === "spend" ? `Raise to ${ui.credits(own.capCents)}` : "Approve";
      return ui.strip({ label: "Waiting on you", tone: "warn", lead: ui.dot("wait", "waiting on you"), text: esc(own.title),
        actions: own.actions ? own.actions.map((x) => ui.btn(x.label, x.act, { kind: "primary", size: "sm", icon: x.icon, data: x.data })) : own.kind === "wallet" ? (s.billing.stop ? [] : [ui.topUp(s, "sm", "primary")]) : [ui.btn("Decline", "refuse", { kind: "ghost", size: "sm", data: { id: own.id } }), ui.btn(verb, "approve", { kind: "primary", size: "sm", icon: VC.risky(own.approve, own.cents) ? "shield" : "", data: { id: own.id } })] });
    }
    const a = VC.account(t.account);
    const ask = asks(s, t)[0];
    const sized = t.diff[0] + t.diff[1] > 0;
    if (t.left) {
      const q = ask && ask.kind === "question" && VC.questionOf(ask);
      return ui.strip({ label: "Starter left", tone: "warn", lead: ui.dot("wait", "starter left"), text: esc(leftWords(t).replace(/^./, (x) => x.toUpperCase())), meta: q ? `It asked: ${esc(q)}` : "Any builder can continue it on their own account",
        actions: VC.may("build") ? [ui.btn("Continue on my account", "thread-adopt", { kind: lead, size: "sm", data: { id: t.id } })] : [] });
    }
    if (ask && !VC.settles(ask)) {
      if (["deploy", "production", "restore"].includes(ask.kind)) return ui.strip({ label: "Asked for production", lead: ui.dot("wait", "waiting"), text: ask.kind === "restore" ? esc(ask.title) : "Asked for production", meta: "An Owner or Admin approves it" });
      if (ask.kind === "spend") return ui.strip({ label: "Waiting", lead: ui.dot("wait", "waiting"), text: esc(ask.title), meta: "An Owner or Billing member approves it" });
      return ui.strip({ label: "Waiting", lead: ui.dot("wait", "waiting"), text: `Waiting for ${esc(starterName(s, t))}`, meta: ask.kind === "question" ? "The agent asked the person who started this thread" : "" });
    }
    if (pausedAsk(s, t)) return pauseStrip(s, p, t, ask ? VC.questionOf(ask) || ask.title : "Stopped twice");
    if (ask) {
      const opts = ask.kind === "question" ? (((chat(s).messages[t.id] || []).find((m) => m.card && m.card.kind === "question") || {}).card || { options: [] }).options : null;
      const approve = [ui.btn("Decline", "refuse", { kind: "ghost", size: "sm", data: { id: ask.id } }), ui.btn("Approve", "approve", { kind: lead, size: "sm", icon: VC.risky(ask.approve, ask.cents) ? "shield" : "", data: { id: ask.id } })];
      const actions = opts
        ? [...opts.map((o) => ui.btn(o, "answer", { size: "sm", data: { text: o } })), ui.btn("Other…", "chat-other", { kind: "ghost", size: "sm" })]
        : ask.actions ? ask.actions.map((x) => ui.btn(x.label, x.act, { size: "sm", icon: x.icon, data: x.data }))
        : ask.kind === "deploy" && sized ? [...changeLinks(s, t, paneled), ...approve] : approve;
      const meta = ask.kind === "deploy" && sized ? changeMeta(s, t) : ask.kind === "switch" ? `This thread waits for your answer. ${skipText(s, ask)}` : "";
      return ui.strip({ label: "Waiting on you", tone: "warn", lead: ui.dot("wait", "waiting on you"), text: opts ? "Answer" : esc(ask.title), meta, actions });
    }
    if (t.fresh) return ui.strip({ label: "Starts soon", lead: ui.dot("off", "starts when a place is free"), text: "Starts when a place is free", meta: `${p.name} runs ${ui.plural(p.maxParallel || 8, "thread")} at once` });
    if (t.retry) {
      const other = theirs(s, t);
      const free = room(chat(s), p);
      return ui.strip({ label: "Stopped twice", tone: "warn", lead: ui.dot("wait", "stopped twice"), text: "Stopped twice", meta: other ? `Waiting for ${esc(starterName(s, t))} to try again` : free ? "The agent stopped on its own twice" : "The agent stopped on its own twice · Waits for a free place",
        actions: other || !VC.may("build") ? [] : [ui.btn("Try again", "thread-retry", { kind: lead, size: "sm", disabled: !free, data: { id: t.id } })] });
    }
    if (t.moveAfterTurn && t.state === "working") return ui.strip({ label: "Moving", lead: ui.dot("run", "working"), text: "Continues in the cloud after this turn", meta: "" });
    if (t.stopped && !p.capPaused) return ui.strip({ label: "Stopped", lead: ui.dot("off", "stopped"), text: stopper(s, t.stoppedBy), meta: "Send a message to continue" });
    const machine = machineOf(s, a);
    if (p.capPaused && open(t)) return pauseStrip(s, p, t);
    if (t.state === "working" && machine && !machine.online && !asleep(s, a)) return ui.strip({ label: "Driver not responding", lead: ui.dot("wait", "not responding"), text: `${esc(machine.name)} not responding`, meta: "The thread waits a moment for it" });
    if (t.state === "working" && machine && !machine.online) {
      const mayMove = cloudOffer(s, t);
      return ui.strip({ label: "Driver asleep", tone: "warn", lead: ui.dot("wait", "asleep"), text: `${esc(machine.name)} asleep <span class="num" data-tick="asleep-${machine.id}">${slept(machine)}</span>`, meta: mayMove ? "" : movable(t) ? "Waits for it to wake" : `Waiting for ${esc(starterName(s, t))}`,
        actions: mayMove ? [ui.btn("Continue in the cloud", "handoff-ask", { kind: "primary", size: "sm", icon: "cloud", data: { id: t.id } })] : [] });
    }
    if (t.state === "working" && full(a)) return waitStrip(s, t.waitFor ? VC.account(t.waitFor) : a);
    if (p.capPaused && open(t)) return pauseStrip(s, p, t);
    if (t.state === "review" && t.checksFailed) {
      const quiet = asleep(s, a);
      return ui.strip({ label: "Checks failed", lead: ui.dot("fail", "checks failed"), text: "Checks failed", meta: quiet ? `${esc(a.device)} asleep. Goes back to work when it is back` : p.capPaused ? "Goes back to work when builds resume" : "Goes back to work when a place is free",
        actions: [...changeLinks(s, t, paneled), quiet && cloudOffer(s, t) ? ui.btn("Continue in the cloud", "handoff-ask", { size: "sm", icon: "cloud", data: { id: t.id } }) : "", paneled ? "" : mergeButton(s, t, "", "sm")] });
    }
    if (t.state === "review" && t.blocked) {
      if (p.capPaused) return pauseStrip(s, p, t);
      const free = room(chat(s), p);
      return ui.strip({ label: "Can't merge", tone: "warn", lead: ui.dot("fail", "conflicts with merged work"), text: "Can't merge", meta: `Conflicts with merged work in ${esc(t.blocked)}${free ? "" : " · Waits for a free place"}`,
        actions: [ui.btn("Ask the agent to fix it", "thread-unblock", { kind: lead, size: "sm", disabled: !free, data: { id: t.id } })] });
    }
    if (checking(s, t)) return ui.strip({ label: "Checking", lead: ui.dot("run", "checking"), text: "Checking what it handed in", meta: changeMeta(s, t), actions: changeLinks(s, t, paneled) });
    if (t.state === "review") {
      const both = !paneled && passed(s, t) && !s.repo.mirror.on && !VC.stoppedLive(s) && !deployAsk(s, t)
        ? deployer() ? ui.btn(`Merge and deploy ${deployWhat(s, t).v}`, "thread-deploy", { kind: "ghost", size: "sm", icon: VC.needs("production") ? "shield" : "", data: { id: t.id } }) : ui.btn("Ask for production", "thread-ask-production", { kind: "ghost", size: "sm", data: { id: t.id } })
        : "";
      return ui.strip({ label: "Ready for review", lead: ui.dot("wait", "ready for review"), text: esc(t.summary || "Ready for review"), meta: `${changeMeta(s, t)}${p.capPaused ? `<span>${VC.pauseWord(s, p)}</span>` : ""}`,
        actions: [...changeLinks(s, t, paneled), both, paneled ? "" : mergeButton(s, t, lead, "sm")] });
    }
    if (shipping(s, t) && VC.stoppedLive(s)) return ui.strip({ label: "Merged", lead: ui.dot("fail", "production stopped"), text: "Merged", meta: "Production stopped", actions: [ui.topUp(s, "sm", "primary")] });
    if (shipping(s, t)) {
      const main = mainOf(s);
      const live = s.envs.some((e) => e.id === "production");
      if (main && main.state === "fail") return ui.strip({ label: "Merged", lead: ui.dot("fail", "a check failed on the merged version"), text: "Merged", meta: `A check failed on ${esc(main.version)}`, actions: [`<a class="small" href="#chat" data-act="open-thread" data-id="root">See the failure</a>`] });
      if (main && main.state !== "ok") {
        const held = s.runs.some((r) => r.env === main.id && r.state === "run" && r.held);
        return ui.strip({ label: "Merged", lead: ui.dot(held ? "wait" : "run", held ? VC.pausedAs(s, p) : "checking the merged version"), text: "Merged", meta: held ? `${esc(main.version)}'s checks wait until builds resume` : `Checking ${esc(main.version)}`, actions: held && p.capPaused ? [VC.raiseAction(s, p, { kind: lead, size: "sm" })] : [] });
      }
      return ui.strip({ label: "Merged", lead: ui.dot("ok", "merged"), text: "Merged", meta: live ? "Production is behind" : "Not live yet",
        actions: [main ? previewLink(main.url) : "", deployAsk(s, t) ? `<span class="small quiet">Asked for production</span>` : paneled || !VC.may("build") ? "" : deployButton(s, t, lead, "sm")] });
    }
    return "";
  };

  /* A thread's change: its files and diff, and its checks. */
  const spread = (total, weights) => {
    const sum = weights.reduce((x, y) => x + y, 0) || 1;
    const parts = weights.map((w) => Math.floor((total * w) / sum));
    parts[weights.indexOf(Math.max(...weights))] += total - parts.reduce((x, y) => x + y, 0);
    return parts;
  };
  const filesOf = (s, t, run = runOf(s, t)) => {
    if (run?.checkpoint) return run.checkpoint.files.map(({ path, content }) => {
      const added = content.split("\n");
      return [path, added.length, 0, { path, start: 1, kept: [], removed: [], added }];
    });
    if (s.repo.changeFiles[t.id]) return s.repo.changeFiles[t.id];
    const shape = s.repo.shapes[t.id] || s.repo.shapes[t.title] || s.repo.shapes["*"];
    const add = spread(t.diff[0], shape.map((f) => f[1]));
    const del = spread(t.diff[1], shape.map((f) => f[2]));
    return shape.map((f, i) => [f[0], add[i], del[i]]);
  };
  const sourceOf = (s, t, run) => {
    if (run?.checkpoint) return null;
    const at = s.repo.rules[t.id];
    if (at) {
      const spec = s.specs.find((x) => x.id === at[0]);
      const story = spec && spec.stories.find((st) => st.rules.some((r) => r.title === at[1]));
      if (!story) return null;
      const rule = story.rules.find((r) => r.title === at[1]);
      return { path: spec.path, kept: [`## Story: ${story.title}`, "", `> ${story.as}`, ""], removed: [], added: [`### ${rule.title}`, "", "```quint", ...rule.quint.split("\n"), "```", ""] };
    }
    if (t.comment == null) return s.repo.lines[t.id];
    const c = s.design.comments.find((x) => x.n === t.comment);
    const to = c.fixedIn || c.v + 1;
    return { path: s.repo.shapes["*"][0][0], ...(s.repo.fixes[c.n] || { kept: ["<body>"], removed: [`  <main data-version="${to - 1}">`], added: [`  <main data-version="${to}">`] }) };
  };
  const excerpt = (src) => {
    const start = src.start ?? 21;
    const first = start + src.kept.length;
    const lines = (rows, from, kind, sign) => rows.map((text, i) => `<span${kind ? ` class="${kind}"` : ""}><i>${from + i}</i>${sign} ${esc(text)}</span>`).join("");
    return `<pre class="chat-diff" aria-label="Lines changed in ${esc(src.path)}">${lines(src.kept, start, "", " ")}${lines(src.removed, first, "del", "−")}${lines(src.added, first, "add", "+")}</pre>`;
  };
  const changesTab = (s, t) => {
    const r = runOf(s, t);
    const src = sourceOf(s, t, r);
    const file = ([path, add, del, source = src]) => {
      const cut = path.lastIndexOf("/") + 1;
      const head = `<div class="row" style="padding:0.625rem 0.875rem"><code class="chat-path small"><span class="quiet clip">${esc(path.slice(0, cut))}</span><span class="nowrap">${esc(path.slice(cut))}</span></code>${counts(add, del)}</div>`;
      return `<div class="card flush">${head}${source?.path === path ? excerpt(source) : ""}</div>`;
    };
    const files = filesOf(s, t, r);
    const extra = src && !files.some(([path]) => path === src.path) ? `<div class="card flush"><div class="row" style="padding:0.625rem 0.875rem"><code class="small clip">${esc(src.path)}</code></div>${excerpt(src)}</div>` : "";
    const details = `<div class="stack tight tiny mono quiet"><span>${esc(t.branch)} → main</span>${r ? `<span>${esc(r.id)}</span>` : ""}${t.container ? `<span>${esc(t.container)}</span>` : ""}</div>`;
    if (!r?.checkpoint && !src && !(t.diff[0] + t.diff[1])) return `<p class="quiet">${t.fresh ? "Starts when a place is free" : "No changes yet"}</p>`;
    return `<div class="stack">${files.map(file).join("")}${extra}</div>${ui.disclosure(`chat-details-${t.id}`, "Details", details)}`;
  };
  const ruleLink = (s, trace) => {
    const spec = s.specs.find((x) => x.id === trace.spec);
    const story = spec && spec.stories.find((st) => st.rules.some((x) => x.title === trace.rule));
    const section = s.prd.find((x) => x.stories.some(([id]) => id === trace.spec)) || { id: (spec && spec.prd && spec.prd[0]) || "" };
    return `prd/${section.id}?${new URLSearchParams({ ...(story && { story: story.title }), rule: trace.rule })}`;
  };
  const checksTab = (s, t) => {
    const runs = s.runs.filter((r) => r.thread === t.id);
    const r = runs[0];
    if (!r) return `<p class="quiet">No checks yet</p>`;
    const seg = ([name, state, secs], i) => {
      const reused = r.cached.includes(name) && state === "ok";
      const grow = Math.max(secs, (r.plan && r.plan[i] && r.plan[i].secs) || QUICK[name], 1);
      const word = reused ? "reused, free" : WORD[state] || state;
      return `<i class="${reused ? "reused" : state}" style="flex:${grow}" title="${STAGE[name]}, ${word}" aria-label="${STAGE[name]}, ${word}" role="img"></i>`;
    };
    const at = r.stages.find((x) => x[1] === "fail" || x[1] === "run");
    const trace = s.runTraces[r.id];
    const named = at ? `<p class="${at[1] === "fail" ? "tone-fail" : ""}"><strong>${STAGE[at[0]]}</strong>${at[3] ? `${at[1] === "fail" ? ":" : " ·"} ${esc(at[3])}` : ""}</p>` : "";
    const rule = r.state === "fail" && trace ? `<a class="row" href="#${esc(ruleLink(s, trace))}" data-go="${esc(ruleLink(s, trace))}">${ui.dot("fail", "broken rule")}<span>${esc(trace.rule)}</span></a>` : "";
    const sum = `<div class="row small">${r.held ? ui.dot("wait", VC.pausedAs(s, VC.project())) : runDot(r)}<span class="grow">${{ ok: "Checks passed", run: r.held ? `Checks ${VC.heldAs(s, VC.project())}` : "Checking", fail: `Failed at ${at ? STAGE[at[0]] : "a check"}` }[r.state] || (r.cancelled ? "Checks cancelled" : "Checks stopped")}</span><span class="num quiet" data-tick="run-secs-${r.id}">${ui.dur(r.secs)}</span>${VC.may("usage") ? `<span class="money quiet">${ui.cents(r.costCents)}</span>` : ""}</div>`;
    const earlier = runs.slice(1);
    const past = (x) => {
      const fail = x.stages.find((st) => st[1] === "fail");
      return `<div class="small">${runDot(x)}<span class="grow">${x.state === "ok" ? "Checks passed" : fail ? `Failed at ${STAGE[fail[0]]}` : x.cancelled ? "Cancelled" : "Stopped"}</span><span class="num quiet">${ui.dur(x.secs)}</span></div>`;
    };
    return `<div class="stack">${sum}<div class="chat-bar" role="group" aria-label="Check stages">${r.stages.map(seg).join("")}</div>${named}${rule}</div>
      ${earlier.length ? ui.disclosure(`chat-earlier-${t.id}`, "Earlier runs", `<div class="stack tight chat-runs">${earlier.map(past).join("")}</div>`) : ""}`;
  };
  const panel = (s, t, tab) => {
    const step = nextStep(s, t);
    const tabs = [["changes", "Changes"], ["checks", "Checks"]].map(([id, label]) => `<button type="button" data-go="chat/${t.id}?panel=${id}" aria-pressed="${tab === id}">${label}</button>`).join("");
    return `<aside class="chat-panel" aria-label="Change">
      <div class="chat-panel-head"><button type="button" class="btn ghost icon chat-back" data-go="chat/${t.id}" aria-label="Back to the thread">${ui.icon("back")}</button><div class="seg" role="group" aria-label="Change">${tabs}</div><span class="grow"></span>${ui.btn("", null, { kind: "ghost icon chat-close", icon: "x", label: "Close", go: `chat/${t.id}` })}</div>
      <div class="chat-panel-body">${tab === "checks" ? checksTab(s, t) : changesTab(s, t)}</div>
      ${step ? `<div class="chat-panel-foot">${step}</div>` : ""}
    </aside>`;
  };

  /* The conversation in view: null is the thread list (phones), "root" the project chat, anything else a thread of this project. */
  const viewing = (s) => (s.ui.thread === null ? null : thread(s, s.ui.thread) ? s.ui.thread : "root");

  VC.css(`
.build-work { display: grid; gap: 2rem; grid-template-columns: minmax(0, 2fr) minmax(0, 3fr); }
.build-work h1 { font-size: 2rem; line-height: 1.1; font-weight: 750; }
.build-work slop-studio { min-width: 0; }
.build-work .build-run { display: flex; justify-content: space-between; align-items: center; gap: 1rem; padding-block: 0.875rem; border-bottom: 1px solid var(--border); color: var(--foreground); }
.build-work .build-run[aria-current] { color: var(--primary); font-weight: 600; }
@media (max-width: 52rem) { .build-work { grid-template-columns: minmax(0, 1fr); } }
`);

  VC.chatDraft = (s, id = viewing(s) || "root", project = VC.project().id) => {
    const key = encodeURIComponent(JSON.stringify([s.me.email, s.org.slug, project, id])).replaceAll(".", "%2E");
    const draft = s.ui.chatDrafts[key] ||= { text: "", attachments: [], error: "" };
    const c = chatOf(s, project);
    draft.tier ??= c.messages[id]?.findLast((m) => m.from === "me")?.tier ?? c.threads.find((t) => t.id === id)?.tier ?? "Normal";
    const path = `ui.chatDrafts.${key}`;
    const fields = { model: path + ".text", tier: path + ".tier", attachments: path + ".attachments", attachmentError: path + ".error" };
    const spot = draft.mark ? `<div class="row wrap small"><span>${esc(draft.mark.label)}</span>${ui.btn("Remove mark", "remove-mark", { kind: "plain" })}</div>` : "";
    return { key, id, draft, fields, spot };
  };
  const buildRun = (s) => {
    const choice = VC.route().params.run;
    const chosen = s.runs.find((r) => r.id === choice);
    const selected = thread(s, VC.route().seg || s.ui.thread);
    return chosen || (selected && !merged(selected) && runOf(s, selected)) || s.runs.find((r) => r.state === "run") || s.runs.find((r) => !r.cancelled);
  };
  VC.screen("build", {
    shell: "project", title: "Build",
    render: (s) => {
      const plan = VC.pendingPlan(s);
      const r = buildRun(s);
      if (!r) return `<div class="page narrow"><h1>${plan ? "Review your plan" : s.threads.length ? "Preparing the build" : "No build yet"}</h1><div>${ui.btn(plan ? "Open plan" : "Open chat", null, { go: plan ? "prd" : "chat", kind: "primary" })}</div></div>`;
      const t = thread(s, r.thread);
      const trace = s.runTraces[r.id];
      const issue = r.stages.find((stage) => stage[1] === "fail");
      const checked = ready(s);
      const latest = s.runs.find((other) => !other.cancelled && other.thread === r.thread) === r;
      const publish = latest && r.trigger === "merge" && r.state === "ok" && !r.cancelled;
      const merge = VC.may("build") && !VC.project().capPaused && !s.repo.mirror.on && latest && checked.includes(t);
      const selected = s.runs.filter((item) => !item.cancelled && s.runs.find((now) => now.thread === item.thread && !now.cancelled) === item);
      const title = r.cancelled ? "Build cancelled" : issue ? "Checks failed" : publish ? "Ready to review" : r.state === "ok" ? "Checks passed" : "Running checks";
      const label = r.trigger === "merge" ? "Main" : r.title;
      return `<div class="page"><div class="build-work">
        <section class="stack loose">
          <div class="stack tight"><span class="quiet">${esc(label)}</span><h1 role="status">${title}</h1></div>
          ${issue ? `<div class="well stack" role="alert">${esc(trace?.rule || issue[3] || STAGE[issue[0]])}${t?.checksFailed ? "<span>Waiting to retry this change.</span>" : ""}</div>` : ""}
          <div class="row wrap">
            ${publish ? ui.btn("Review release", null, { go: "ship?version=" + encodeURIComponent(s.envs.find((e) => e.id === r.env)?.version || ""), kind: "primary" }) : ""}
            ${merge ? checked.length > 1 ? ui.btn(`Merge all ready (${checked.length})`, "merge-ready", { kind: "primary" }) : VC.mergeButton(s, t, "primary", "sm") : ""}
            ${ui.btn(trace ? "Review requirement" : "View plan", null, { go: trace ? ruleLink(s, trace) : "prd", size: "sm" })}
            ${ui.btn(issue ? "Discuss in Chat" : "Open chat", null, { go: t ? "chat/" + t.id : "chat", kind: "ghost", size: "sm" })}
          </div>
          <div><h2>Latest checks</h2>${selected.map((item) => `<a class="build-run" href="#build?run=${item.id}" data-go="build?run=${item.id}"${item === r ? ' aria-current="page"' : ""}><span>${esc(item.title)}</span><span class="row small">${runDot(item)}${WORD[item.state]}</span></a>`).join("")}</div>
        </section>
        <slop-studio view="build" data-inspection="${esc(JSON.stringify([s.me.email, s.org.slug, s.here, r.thread, r.id, VC.may("preview"), VC.may("build")]))}"></slop-studio>
      </div></div>`;
    },
  });
  VC.afterRender((s, name) => {
    const view = name === "build" && document.querySelector('slop-studio[view="build"]');
    if (!view) return;
    const run = buildRun(s);
    const t = thread(s, run.thread);
    const env = s.envs.find((e) => e.id === run.env);
    const latest = s.runs.find((r) => !r.cancelled && r.thread === run.thread) === run;
    const src = t && sourceOf(s, t, run);
    const files = t ? filesOf(s, t, run).map(([path, additions, deletions, source = src]) => ({
      path, additions, deletions,
      patch: source?.path === path ? [...source.kept.map((line) => " " + line), ...source.removed.map((line) => "-" + line), ...source.added.map((line) => "+" + line)].join("\n") : "",
    })) : [];
    const stages = run.stages.map(([id, state, secs, log]) => [STAGE[id] || id, state === "cut" ? "off" : state, secs, state === "fail" ? log : undefined]);
    const preview = latest && env?.state === "ok" && run.state === "ok" && VC.may("preview") && s.design.versions.length
      ? { state: "Live", sha: run.id, displayUrl: env.url, url: view.preview(VC.mock(s, s.design.versions[0].n)) }
      : { state: run.state === "run" ? "Building" : run.state === "fail" ? "Failed" : "None" };
    const mark = t && ready(s).includes(t) && VC.may("build") && preview.state === "Live" ? (label) => {
      if (!view.isConnected || buildRun(s) !== run || !ready(s).includes(t) || !VC.may("build") || !VC.may("preview")) return;
      VC.chatDraft(s, t.id).draft.mark = { run: run.id, label };
      VC.go(`chat/${t.id}`);
    } : undefined;
    view.inspection = Studio.inspect({ ...run, stages }, preview, files, mark);
  });

  VC.screen("chat", {
    shell: "project", title: "Chat", flush: true,
    enter: (s, r) => {
      s.ui.panel = r.params.panel === "changes" || r.params.panel === "checks" ? r.params.panel : null;
      if (r.seg) s.ui.thread = r.seg;
      else if (s.ui.thread !== null) s.ui.thread = "root";
      const id = (VC.project() || {}).id;
      if (id) s.ui.recent = [id, ...(s.ui.recent || []).filter((x) => x !== id)];
    },
    sheet: (s) => { const at = viewing(s); return !!(at && at !== "root"); },
    render: (s) => {
      const at = viewing(s);
      const t = at && at !== "root" ? thread(s, at) : null;
      const tab = t && s.ui.panel;
      const msgs = chat(s).messages[t ? t.id : "root"] || [];
      const pinned = VC.may("build") || VC.project().capPaused ? strip(s, t, tab) : "";
      const primary = !tab && !/class="btn primary/.test(pinned) && !(!t && goalOpen(chat(s)) && ready(s).length >= 2 && !s.repo.mirror.on && !VC.project().capPaused);
      const { fields, spot } = VC.chatDraft(s);
      const composer = !VC.may("build") ? `<p class="chat-read">${ui.readOnly()}</p>` : t && t.state === "done" ? `<p class="chat-read">${merged(t) ? "Merged" : "Closed"}</p>` : t && (VC.project().capPaused || t.left || theirs(s, t)) ? "" : ui.composer({
        ...fields, id: "chat-input", placeholder: t ? "Message this thread" : "Say what to build",
        verb: "Send", icon: "send", submit: "send", mode: t ? undefined : "ui.buildMode", primary,
      });
      return `<div class="chat-grid${at ? "" : " show-list"}${tab ? " paneled" : ""}">
        <div class="chat-list">${list(s, at || "root")}</div>
        <section class="chat-main" aria-label="${t ? esc(t.title) : "Project chat"}">
          <div class="chat-head${t || chat(s).goal ? "" : " bare"}">${t ? threadHead(s, t) : goalHead(s)}</div>
          <div class="chat-msgs" data-stick-bottom="${esc(`${VC.project().id}/${at}`)}">${msgs.map((m, i) => message(s, m, t, i)).join("")}${t ? extras(s, t) : ""}</div>
          <div class="chat-foot">${pinned}${VC.canGenerate(s) ? "" : ui.generation(s)}${spot}${composer}</div>
        </section>
        ${tab ? panel(s, t, tab) : ""}
      </div>`;
    },
  });

  VC.on("open-thread", (el) => {
    const id = el.dataset.id;
    VC.state.ui.thread = id ? "root" : null;
    VC.go(id && id !== "root" ? `chat/${id}` : "chat");
  });
  VC.on("chat-list", () => { VC.state.ui.thread = null; VC.go("chat"); });
  VC.on("chat-needs", () => {
    VC.state.ui.reveal = "chat-needs";
    if (narrow()) VC.state.ui.thread = null;
  });
  VC.on("chat-other", () => { VC.state.ui.focus = "chat-input"; });
  VC.on("chat-add-account", (el) => (VC.can("agents-add") ? VC.act("agents-add", el.dataset.vendor ? { vendor: el.dataset.vendor } : {}) : VC.go("agents")));
  VC.on("open-preview", (el) => { if (!VC.may("preview")) return; try { window.open(`https://${el.dataset.url}`, "_blank", "noopener"); } catch (e) { VC.toast(el.dataset.url); } });
  VC.on("running-open", (el) => Object.assign(VC.state.ui, { drawer: "activity", runningFor: el.dataset.id, reveal: `running-${el.dataset.id}` }));
  VC.afterRender((s) => { if (s.ui.drawer !== "activity") s.ui.runningFor = null; });

  const steer = (s, c, p, t, text, tier, attachments) => {
    const ask = asks(s, t)[0];
    const why = t.state === "done" ? (merged(t) ? "Merged" : "Closed") : t.left ? "Continue it on your account first" : theirs(s, t) ? `${starterName(s, t)} answers this question` : t.fresh ? "It starts when a place is free" : t.state === "waiting" && ask && ask.kind !== "question" ? `It waits on: ${ask.title}` : t.state !== "working" && !room(c, p) ? "It goes back to work when a place is free" : "";
    if (why) { VC.toast(why); return false; }
    if (ask && ask.kind === "question") return VC.act("answer", { thread: t.id, text, tier, attachments });
    userTurn(c, t.id, text, tier, attachments);
    const a = VC.account(t.account);
    if (t.state === "working") resume(s, c, p, t); else work(s, c, p, t);
    if (asleep(s, a)) {
      t.replyOnWake = "On it.";
      say(c, t.id, { from: "system", text: `${a.device} is asleep. The agent picks this up when it is back${cloudOffer(s, t) ? ", or Continue in the cloud" : ""}.` });
    } else say(c, t.id, "On it.");
    return true;
  };
  VC.on("remove-mark", () => { delete VC.chatDraft(VC.state).draft.mark; });
  VC.on("send", () => {
    const s = VC.state;
    const c = chat(s);
    const { key, id, draft } = VC.chatDraft(s);
    const text = draft.text.trim();
    const { mark, tier, attachments } = draft;
    if (!text && !attachments.length) return;
    if (/^\/(goal|swarm)$/.test(text)) { VC.toast("Say what to build"); return; }
    const plan = id === "root" && s.ui.buildMode === "plan";
    if (VC.project().capPaused && !plan) { VC.toast(`${VC.pauseWord(VC.state, VC.project())}. Nothing new starts`); return; }
    if (id === "root" && !plan && !chosen(s, order(s)).length) { VC.toast("Connect your agent first"); return; }
    s.ui.dialog = null;
    if (id !== "root") {
      const t = thread(s, id);
      if (mark && (runOf(s, t)?.id !== mark.run || !ready(s).includes(t))) {
        VC.toast("The preview changed. Remove the mark or choose a new spot.");
        return;
      }
      if (steer(s, c, VC.project(), t, mark ? `${mark.label}\n${text}` : text, tier, attachments)) {
        delete s.ui.chatDrafts[key];
      }
      return;
    }
    const beforeReply = c.messages.root.length;
    const promptForWork = text || attachments.map((a) => a.name).join(", ");
    if (VC.pendingPlan(s) && c.prd.length) {
      c.prd[0].body += "\n" + promptForWork;
      c.messages.root.filter((m) => m.brief).forEach((m) => { m.brief = false; });
      say(c, id, { from: "agent", text: "Added to the plan.", brief: true });
    } else if (plan) {
      const pieces = piecesOf(c, goalText(promptForWork));
      say(c, id, { from: "agent", text: pieces.length > 1 ? `${pieces.length} pieces: ${pieces.join(", ").toLowerCase()}.` : "One thread, about ten minutes.", build: promptForWork, tier });
    } else if (!buildOrAsk(s, promptForWork, tier)) return;
    userTurn(c, id, text, tier, attachments, beforeReply);
    delete s.ui.chatDrafts[key];
  });

  VC.on("build-plan", (el) => {
    const m = chat(VC.state).messages.root[Number(el.dataset.at)];
    if (VC.project().capPaused) { VC.toast(`${VC.pauseWord(VC.state, VC.project())}. Nothing new starts`); return; }
    if (!m?.build || !buildOrAsk(VC.state, m.build, m.tier)) return;
    VC.free.accept(VC.state);
    m.build = null;
    VC.state.ui.buildMode = "build";
  });
  VC.on("goal-stop-ask", (el) => {
    if (VC.project().capPaused) { VC.toast(`${VC.pauseWord(VC.state, VC.project())}. Nothing new starts`); return; }
    Object.assign(VC.state.ui, { dialog: "stop-goal", dialogArg: el.dataset.at });
  });
  VC.on("goal-choose", (el) => {
    const m = chat(VC.state).messages.root[Number(el.dataset.at)];
    if (VC.project().capPaused) { VC.toast(`${VC.pauseWord(VC.state, VC.project())}. Nothing new starts`); return; }
    if (m?.choose && build(VC.state, m.choose, { tier: m.tier, add: !!el.dataset.add })) m.choose = null;
  });

  VC.on("answer", (el, ev, data) => {
    const s = VC.state;
    const p = el.dataset.project ? s.projects.find((x) => x.id === el.dataset.project) : VC.project();
    const c = chatOf(s, p.id);
    const t = c.threads.find((x) => x.id === (el.dataset.thread || viewing(s)));
    const item = t && s.inbox.find((i) => !i.done && i.kind === "question" && i.project === p.id && i.thread === t.id);
    if (!t || t.state !== "waiting" || !VC.may("build") || (item && !VC.settles(item))) return;
    if (p.capPaused) { VC.toast(`${VC.pauseWord(VC.state, p)}. Nothing new starts`); return; }
    if (t.left) { VC.toast("Continue it on your account first"); return; }
    const attachments = Array.isArray(data && data.attachments) ? data.attachments : [];
    userTurn(c, t.id, el.dataset.text, data?.tier ?? VC.chatDraft(s, t.id, p.id).draft.tier, attachments);
    const a = VC.account(t.account);
    const reply = "Thanks. Writing the rule and its proof now; the PRD section will follow.";
    if (asleep(s, a)) {
      t.replyOnWake = reply;
      say(c, t.id, { from: "system", text: `${a.device} is asleep. The agent picks this up when it is back${cloudOffer(s, t) ? ", or Continue in the cloud" : ""}.` });
    } else say(c, t.id, reply);
    resume(s, c, p, t);
    VC.toast(el.dataset.thread ? `Sent to ${t.title}` : "Answered");
    return true;
  });

  const blocked = (s, t) => {
    if (!s.repo.blockNext) return false;
    s.repo.blockNext = false;
    t.blocked = (filesOf(s, t)[0] || ["main"])[0];
    say(s, t.id, `Can't merge: merged work changed ${t.blocked} since this thread started.`);
    VC.toast("Can't merge. It conflicts with merged work");
    return true;
  };
  VC.on("merge-thread", (el) => {
    if (!VC.may("build")) return;
    const s = VC.state;
    const t = thread(s, el.dataset.id);
    if (!t || t.state !== "review" || s.repo.mirror.on) return;
    if (checking(s, t)) { VC.toast("Its checks are still running"); return; }
    if (t.checksFailed && !el.dataset.force) { Object.assign(s.ui, { dialog: "merge-failing", dialogArg: t.id }); return; }
    if (blocked(s, t)) return;
    s.ui.dialog = null;
    merge(s, chat(s), VC.project(), t, "Merged.", el.dataset.deployed || null);
    VC.toast(`Merged ${t.title}`);
  });
  VC.dialog("merge-failing", {
    title: "Merge with a failing check",
    render: (s) => {
      const t = thread(s, s.ui.dialogArg);
      const f = t && failing(s, t);
      if (!t) return "";
      return ui.consequence({ text: `${f && f.trace ? f.trace.rule : f && f.note ? `${STAGE[f.stage]} failed: ${f.note}` : "A check failed"}. Merge anyway?`, button: "Merge anyway", act: "merge-thread", data: { id: t.id, force: 1 } });
    },
  });
  VC.on("thread-unblock", (el) => {
    const s = VC.state;
    const p = VC.project();
    const t = thread(s, el.dataset.id);
    if (!t || !t.blocked || !VC.may("build")) return;
    if (p.capPaused) { VC.toast(`${VC.pauseWord(VC.state, p)}. Nothing new starts`); return; }
    if (away(s, t)) return;
    if (!room(s, p)) { VC.toast("Waits for a free place"); return; }
    userTurn(s, t.id, "Fix the conflict", VC.chatDraft(s, t.id).draft.tier);
    work(s, s, p, t, `Fixing the conflict and keeping both changes to ${t.blocked}. Checks start over.`);
    VC.toast("Fixing the conflict");
  });
  VC.on("thread-retry", (el) => {
    const s = VC.state;
    if (el.dataset.project) s.ui.project = el.dataset.project;
    VC.focus(s.ui.project);
    const p = VC.project();
    const t = thread(s, el.dataset.id);
    if (!t || !t.retry || !VC.may("build") || theirs(s, t)) return;
    if (p.capPaused) { VC.toast(`${VC.pauseWord(VC.state, p)}. Nothing new starts`); return; }
    if (away(s, t)) return;
    if (!room(s, p)) { VC.toast("Waits for a free place"); return; }
    s.ui.drawer = null;
    work(s, s, p, t, "Trying again.");
    VC.toast(`Trying ${t.title} again`);
  });

  /* Merging all ready threads merges them one after another and stops at the first that cannot merge. */
  VC.on("merge-ready", () => {
    const s = VC.state;
    const c = chat(s);
    const p = VC.project();
    let n = 0;
    for (const t of ready(s)) {
      if (s.repo.mirror.on || p.capPaused) break;
      if (t.state !== "review" || !passed(s, t) || t.blocked) continue;
      if (blocked(s, t)) break;
      merge(s, c, p, t);
      n += 1;
    }
    if (n) VC.toast(`Merged ${n}`);
  });

  VC.tick((s) => {
    const p = VC.project();
    const due = p.autoMerge && !s.repo.mirror.on && !p.capPaused && !s.org.suspended ? s.threads.filter((t) => t.state === "review" && passed(s, t) && !t.blocked && !t.checksFailed) : [];
    if (!due.length) return;
    due.forEach((t) => { if (!blocked(s, t)) merge(s, s, p, t, "Merged: checks passed."); });
    VC.render();
  }, { each: true });

  VC.tick((s) => {
    const p = VC.project();
    const t = !p.capPaused && !s.org.suspended && room(s, p) && s.threads.find((x) => !asleep(s, VC.account(x.account)) && ((x.state === "review" && x.checksFailed && !x.waitsForMember && !checking(s, x)) || x.retry === "queued"));
    if (!t) return;
    work(s, s, p, t, t.fresh ? "A place is free. Started." : t.retry ? "A place is free. Trying again." : "A place is free. Fixing the failed check.");
    VC.render();
  }, { each: true });

  VC.tick((s) => {
    s.activity.filter((x) => x.state === "run").forEach((x) => VC.setText(`running-${x.id}`, mins(x.secs)));
    s.runs.filter((r) => r.state === "run").forEach((r) => VC.setText(`run-secs-${r.id}`, ui.dur(r.secs)));
    s.bridges.filter((b) => !b.online).forEach((b) => VC.setText(`asleep-${b.id}`, slept(b)));
  }, { each: true });

  VC.tick((s) => {
    let changed = false;
    s.threads.filter((t) => t.state === "review").forEach((t) => {
      const r = runOf(s, t);
      if (!r || !r.handIn || r.state === "run" || r.cancelled || t.checked === r.id) return;
      t.checked = r.id;
      changed = true;
      if (r.state === "ok") { say(s, t.id, "Checks passed."); return; }
      const at = r.stages.find((x) => x[1] === "fail");
      t.checksFailed = true;
      say(s, t.id, `${at ? STAGE[at[0]] : "A check"} failed${at && at[3] ? `: ${at[3]}` : ""}.`);
    });
    s.runs.filter((x) => x.thread === "root" && x.trigger === "merge" && x.state === "fail" && !x.told).forEach((x) => {
      x.told = true;
      if (s.goal && s.goal.checking === x.id) return;
      const at = x.stages.find((st) => st[1] === "fail");
      say(s, "root", { from: "agent", text: `${at ? STAGE[at[0]] : "A check"} failed on ${(s.envs.find((e) => e.id === x.env) || { version: "main" }).version}${at && at[3] ? `: ${at[3]}` : ""}.`, card: { kind: "run", run: x.id } });
      changed = true;
    });
    const g = s.goal;
    const r = g && g.checking && s.runs.find((x) => x.id === g.checking);
    if (r && r.state !== "run") {
      const next = r.cancelled && s.runs.find((x) => x.thread === "root" && x.state === "run");
      if (next) g.checking = next.id;
      else if (r.state === "ok") finish(s, g);
      else if (r.cancelled) delete g.checking;
      else fixGoal(s, s, VC.project(), g, r);
      changed = true;
    }
    if (changed) VC.render();
  }, { each: true });

  /* The agent hands its work in: a change waits for review, work with nothing to merge is done. boot.js calls this when a thread's commands end. */
  VC.on("hand-in", (el) => {
    const s = VC.state;
    const p = s.projects.find((x) => x.id === el.dataset.project);
    const c = p && chatOf(s, p.id);
    const t = c && c.threads.find((x) => x.id === el.dataset.id);
    if (!t || t.state !== "working" || asleep(s, VC.account(t.account))) return;
    t.lastTurnAt = Date.now();
    if (VC.prdHandIn) VC.prdHandIn(s, t);
    const to = t.moveAfterTurn && cloudFor(s, VC.account(t.account));
    if (to) move(s, t, to, VC.account(t.account));
    if (t.diff[0] + t.diff[1]) {
      if (t.summary === STARTED) t.summary = FIRST_SUMMARY[t.title] || "";
      settle(s, c, p, t, "review");
      const run = push(s, c, p, t);
      say(c, t.id, { from: "agent", text: "Handed in. Checking it now.", card: { kind: "run", run: run.id } });
      if (planned(c, t) && !t.handedIn) say(c, "root", { from: "agent", card: { kind: "review", thread: t.id } });
      t.handedIn = true;
      return;
    }
    settle(s, c, p, t, "done");
    t.summary = el.dataset.text;
    say(c, t.id, t.summary);
    progress(s, c, p, t);
  });

  VC.on("stop-thread", (el) => {
    const s = VC.state;
    const t = thread(s, el.dataset.id);
    if (!t || !VC.may("build") || !open(t) || t.left || t.stopped || t.retry) return;
    stopAgent(s, chat(s), VC.project(), t);
  });
  VC.on("close-thread", (el) => {
    if (!VC.may("build")) return;
    const s = VC.state;
    const t = thread(s, el.dataset.id);
    const message = activeWorker(chat(s), t) ? `Task dropped. ${externalWorkers}` : `Closed ${t.title}`;
    stopThread(s, chat(s), VC.project(), t, "Closed without merging");
    progress(s, chat(s), VC.project(), t);
    VC.toast(message);
  });

  VC.dialog("stop-goal", {
    title: "Stop the goal",
    render: (s) => {
      const c = chat(s);
      if (!c.goal) return "";
      const names = c.threads.filter((t) => open(t) && planned(c, t)).map((t) => t.title);
      const next = s.ui.dialogArg != null && (c.messages.root[Number(s.ui.dialogArg)] || {}).choose;
      const text = `${!names.length ? "Nothing in this goal is running. Its ready threads stay ready." : names.length === 1 ? `Stops ${names[0]}. Its work is kept.` : `Stops ${names.length} threads: ${names.join(", ")}. Their work is kept.`}${next ? ` Then this starts: ${goalText(next)}.` : ""}`;
      return ui.consequence({ text: `${text} External workers may keep running after you stop scheduling.`, button: "Stop the goal", act: "stop-goal", data: next ? { at: s.ui.dialogArg } : {} });
    },
  });
  VC.on("stop-goal", (el) => {
    const s = VC.state;
    const c = chat(s);
    const m = el.dataset.at != null && c.messages.root[Number(el.dataset.at)];
    if (m?.choose && !VC.canGenerate(s)) return VC.toast(VC.generationMessage(s));
    const stopped = c.threads.filter((t) => open(t) && planned(c, t));
    stopped.forEach((t) => stopThread(s, c, VC.project(), t));
    c.goal = null;
    s.ui.dialog = null;
    say(c, "root", `Goal stopped scheduling new tasks. All branches kept. ${externalWorkers}`);
    VC.toast(schedulingStopped);
    if (m?.choose && build(s, m.choose, { tier: m.tier })) m.choose = null;
  });

  const pairable = (t) => open(t) || t.state === "review";
  const checkedRevision = (s, t) => {
    const p = VC.project();
    if (!t || t.pairedBy !== s.me.email || !VC.may("build") || !ready(s).includes(t) || t.left || p.autoMerge || p.capPaused || s.org.suspended) return;
    const { draft } = VC.chatDraft(s, t.id);
    if (!draft.text && !draft.mark && !draft.attachments.length) return runOf(s, t).id;
  };
  VC.on("thread-computer", (el) => {
    Object.assign(VC.state.ui, { dialog: "thread-computer", dialogArg: el.dataset.id, removePair: null, pairingCode: "", localAgent: "codex" });
  });
  VC.dialog("thread-computer", {
    title: "Connect computer",
    render: (s) => {
      const t = thread(s, s.ui.dialogArg);
      if (!t || !VC.may("build")) return "";
      const p = VC.project();
      const paired = t.pairedBy === s.me.email;
      const detaching = paired && s.ui.removePair === t.id;
      const revision = paired && !detaching && checkedRevision(s, t);
      const pending = pairable(t) && !paired && t.pendingPair === s.me.email;
      const target = `slop pair --org ${s.org.slug} --project ${p.id} --thread ${t.id} --url https://slop.tech`;
      return `<div class="stack loose">
        <div class="stack tight"><strong>${esc(p.name)} / ${esc(t.title)}</strong><span class="small quiet">${esc(s.org.name)} · ${esc(s.me.email)}</span></div>
        ${paired ? `<div class="row">${ui.icon("check")}<strong>Studio laptop</strong><span>Paired</span></div>`
          : pending ? `<p>Studio laptop</p><span class="small quiet">Requested by Slop CLI (example)</span><span class="small quiet">Example terminal code <code>AE721-DB894</code></span><label class="field"><span>Pairing code</span><input class="input mono" id="thread-pair-code" data-model="ui.pairingCode" value="${esc(s.ui.pairingCode)}" placeholder="XXXXX-XXXXX" autocomplete="off"></label>`
          : !pairable(t) ? "<p>Pair a computer on an open thread in an active project.</p>"
          : t.pairedBy || t.pendingPair ? "<p>Another computer is paired or awaiting approval on this thread.</p>"
          : `<p>Example Slop CLI command. Pairing shares no files.</p>${ui.cmd(target)}<span class="small quiet">In this prototype, Refresh opens a sample request.</span>`}
        ${revision ? t.offeredRun === revision
          ? `<p class="small quiet">Example edits from Studio laptop</p><slop-studio view="checkpoint" data-thread="${esc(t.id)}" data-revision="${esc(revision)}" data-branch="${esc(t.branch)}"></slop-studio>`
          : `${ui.seg("ui.localAgent", [["codex", "Codex"], ["claude", "Claude Code"], ["none", "Files only"]], { label: "Open locally" })}
            <p>Run in your project folder to open a separate copy of this thread.${s.ui.localAgent !== "none" ? " Sign in with your provider and describe the change in your agent." : ""}</p>
            ${ui.cmd(`slop handoff --target local${s.ui.localAgent === "none" ? "" : ` --agent ${s.ui.localAgent}`}`)}
            <p>Preview edits to tracked app views from the new folder.</p>${ui.cmd('slop handoff --note "Describe the changes"', "Copy preview command")}
            <span class="small quiet">Review the files, then repeat with <code>--confirm</code> and the code from the preview to send them. Refresh to review example edits.</span>` : ""}
        ${detaching ? "<p>Disconnect Studio laptop from this thread?</p>" : ""}
        <div class="row end">${detaching ? ui.btn("Cancel", "thread-pair-cancel") : ui.btn("Refresh", "thread-pair-refresh")}
          ${paired ? ui.btn(detaching ? "Confirm disconnect" : "Disconnect computer", "thread-pair-remove", { kind: detaching ? "destructive" : "ghost" }) : pending ? ui.btn("Approve pairing", "thread-pair-approve", { kind: "primary" }) : ""}</div>
      </div>`;
    },
  });
  VC.on("thread-pair-refresh", () => {
    const s = VC.state;
    const t = thread(s, s.ui.dialogArg);
    const revision = checkedRevision(s, t);
    if (revision) t.offeredRun = revision;
    if (t && VC.may("build") && pairable(t) && !t.pairedBy && !t.pendingPair) t.pendingPair = s.me.email;
  });
  VC.on("thread-apply-edits", ({ dataset }) => {
    const s = VC.state;
    const t = thread(s, s.ui.dialogArg);
    if (!t || t.id !== dataset.thread || !t.offeredRun || t.offeredRun !== dataset.revision || t.offeredRun !== checkedRevision(s, t)) return;
    delete t.offeredRun;
    const c = chat(s);
    const run = push(s, c, VC.project(), t);
    run.checkpoint = structuredClone(Studio.sampleEdits);
    say(c, t.id, { from: "me", text: run.checkpoint.note });
    say(c, t.id, { from: "system", text: "Checking the example edits from Studio laptop.", card: { kind: "run", run: run.id } });
    s.ui.dialog = null;
  });
  VC.on("thread-pair-approve", () => {
    const s = VC.state;
    const t = thread(s, s.ui.dialogArg);
    if (!t || !VC.may("build") || !pairable(t) || t.pendingPair !== s.me.email) return;
    if (!/^AE721-?DB894$/i.test(s.ui.pairingCode.trim())) return VC.toast("Check the code in your terminal");
    s.ui.pairingCode = "";
    t.pairedBy = s.me.email;
    delete t.pendingPair;
  });
  VC.on("thread-pair-cancel", () => { VC.state.ui.removePair = null; });
  VC.on("thread-pair-remove", () => {
    const s = VC.state;
    const t = thread(s, s.ui.dialogArg);
    if (!t || !VC.may("build") || t.pairedBy !== s.me.email) return;
    if (s.ui.removePair !== t.id) { s.ui.removePair = t.id; return; }
    delete t.pairedBy;
    delete t.offeredRun;
    s.ui.removePair = null;
    delete t.pendingPair;
  });

  /* Continuing in the cloud moves the branch, the uncommitted changes and a note; the login stays on the computer. */
  VC.on("handoff-ask", (el) => {
    const s = VC.state;
    if (el.dataset.project) { s.ui.project = el.dataset.project; VC.focus(s.ui.project); }
    const t = thread(s, el.dataset.id);
    if (!t || !movable(t)) return;
    Object.assign(s.ui, { dialog: "handoff", dialogArg: el.dataset.id, drawer: null });
  });
  VC.dialog("handoff", {
    title: "Continue in the cloud",
    render: (s) => {
      const t = thread(s, s.ui.dialogArg);
      if (!t) return "";
      const from = VC.account(t.account);
      const to = cloudFor(s, from);
      if (!to) return `<div class="stack loose"><p>No cloud account for ${esc(s.vendors[from.vendor].name)} yet.</p><div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Add an account", "chat-add-account", { kind: "primary", data: { vendor: from.vendor } })}</div></div>`;
      const awake = !asleep(s, from);
      const last = new Date(t.lastTurnAt || Date.now() - ((machineOf(s, from) || {}).lastSeenMin || 0) * 60000).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
      return `<div class="stack loose">
        <div class="row">${ui.mark(to.vendor)}<strong class="grow clip">${esc(to.label)}${inCloud(to) ? "" : ` · ${esc(placeOf(s, to))}`}</strong></div>
        <ul class="chat-moves"><li>${ui.icon("branch", 14)}<span>Branch <code>${esc(t.branch)}</code></span></li><li>${ui.icon("doc", 14)}<span>${awake ? "Uncommitted changes when this turn ends" : `Uncommitted changes as of ${last}`}</span></li><li>${ui.icon("comment", 14)}<span>A note of where it stopped</span></li></ul>
        <div class="row small quiet">${ui.icon("lock", 14)}<span>The login stays on ${esc(from.device)}</span></div>
        ${awake && t.state === "working" ? `<p class="small quiet">Moves when this turn ends</p>` : ""}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Continue", "handoff", { kind: "primary", data: { id: t.id } })}</div></div>`;
    },
  });
  const move = (s, t, to, from) => {
    const c = chat(s);
    t.account = to.id;
    delete t.moveAfterTurn;
    const row = c.activity.find((x) => x.thread === t.id && !x.parent);
    if (row) { Object.assign(row, driver(s, t), row.stalled ? { state: "run", detail: "" } : {}); delete row.stalled; }
    const note = [...(c.messages[t.id] || [])].reverse().find((m) => m.from === "agent" && m.text);
    say(c, t.id, { from: "system", card: { kind: "handoff", from: from.id, to: to.id, note: note ? note.text : t.summary } });
    sync(VC.project());
    s.ui.dialog = null;
    VC.toast(`Continuing on ${to.label}`);
  };
  VC.on("handoff", (el) => {
    const s = VC.state;
    const t = thread(s, el.dataset.id);
    if (!t || !movable(t)) return;
    const from = VC.account(t.account);
    const to = cloudFor(s, from);
    if (!to) { VC.toast(`Add an account for ${s.vendors[from.vendor].name} to continue in the cloud`); VC.go("agents"); return; }
    t.handedFrom = from.id;
    if (!asleep(s, from) && t.state === "working") {
      t.moveAfterTurn = true;
      s.ui.dialog = null;
      say(chat(s), t.id, { from: "system", text: "Continues in the cloud after this turn." });
      VC.toast("Moves when this turn ends");
      return;
    }
    move(s, t, to, from);
  });
  VC.on("handoff-back", (el) => {
    const s = VC.state;
    const t = thread(s, el.dataset.id);
    const home = t && t.handedFrom && VC.account(t.handedFrom);
    const machine = home && machineOf(s, home);
    if (!home || !movable(t) || !machine || !machine.online || VC.project().capPaused) return;
    const from = VC.account(t.account);
    delete t.handedFrom;
    move(s, t, home, from);
  });

  VC.on("stop-build", (el) => {
    if (!VC.may("build")) return;
    const s = VC.state;
    const b = s.builds.find((x) => x.id === el.dataset.id);
    stopBuild(s, el.dataset.id);
    sync(VC.project());
    if (b) VC.toast(`Stopped ${TARGET[b.target] || b.target} build ${b.n}`);
  });
  VC.on("stop-activity", (el) => {
    if (!VC.may("build")) return;
    const s = VC.state;
    const c = chat(s);
    const x = c.activity.find((k) => k.id === el.dataset.id);
    if (!x) return;
    if (!x.parent) {
      const t = thread(s, x.thread);
      stopAgent(s, c, VC.project(), t);
      return;
    }
    if (x.run) VC.act("runs-cancel", { id: x.run });
    if (x.build) stopBuild(s, x.build);
    Object.assign(x, { state: "off", detail: "stopped" });
    VC.toast(`Stopped ${x.label}`);
  });

  /* Sending a merged change to production: an Owner or Admin deploys it with a passkey, a Developer asks for it. */
  VC.on("thread-deploy", (el) => {
    if (!VC.may("build")) return;
    const s = VC.state;
    const t = thread(s, el.dataset.id);
    const p = VC.project();
    if (!t || stopRefused(s) || (t.state === "review" && (s.repo.mirror.on || t.blocked || !passed(s, t)))) return;
    const what = deployWhat(s, t);
    if (VC.ask("production", "thread-deploy", el.dataset, what)) return;
    const was = (s.envs.find((e) => e.id === "production") || {}).version;
    if (t.state === "review") merge(s, s, p, t, "Merged.", what.v);
    const v = VC.goLive ? VC.goLive(s, p, t.title, what.v) : what.v;
    t.deployed = v;
    s.inbox.filter((i) => !i.done && i.kind === "deploy" && i.project === p.id && i.thread === t.id).forEach((i) => { i.done = true; p.waiting = Math.max(0, p.waiting - 1); });
    s.ui.dialog = null;
    VC.sayDeployed(s, t.id, v, was);
    VC.toast(`Deployed ${v} to production`);
  });
  VC.sayDeployed = (c, id, v, back) => say(c, id, { from: "agent", card: { kind: "deployed", v, back } });
  VC.on("thread-ask-production", (el) => {
    if (!VC.may("build")) return;
    const s = VC.state;
    const t = thread(s, el.dataset.id);
    const p = VC.project();
    if (!t || deployAsk(s, t) || stopRefused(s)) return;
    const { v, title, detail } = deployWhat(s, t);
    s.inbox.unshift({ id: `deploy-${p.id}-${t.id}`, project: p.id, thread: t.id, v, what: t.title, kind: "deploy", approve: "production", title, detail, by: s.me.email, done: false, minutesAgo: 0 });
    p.waiting += 1;
    VC.toast("Asked for production");
  });

  /* An approval is for one action; its outcome is written where the work is. */
  const close = (s, item, verb = "Approved", channel = "web", title = item.title) => {
    const p = s.projects.find((x) => x.id === item.project);
    Object.assign(item, { done: true, settledBy: s.me.name, verdict: verb });
    s.audit.unshift({ icon: "shield", what: VC.verdict(verb, title), by: s.me.name, channel, ...VC.activityStamp() });
    s.ui.dialog = null;
    if (!p) return null;
    p.waiting = Math.max(0, p.waiting - 1);
    sync(p);
    return p;
  };

  VC.on("approve", (el) => {
    const s = VC.state;
    const item = s.inbox.find((i) => i.id === el.dataset.id);
    if (!item || item.done || !VC.settles(item)) return;
    const capped = item.kind === "spend" && s.projects.find((x) => x.id === item.project);
    const b = s.billing;
    const what = capped && item.org ? { title: VC.capRaise(s.org.name, b.capCents, item.capCents), detail: `${ui.credits(b.spentCents)} spent`, cents: item.capCents - b.capCents }
      : capped ? { title: VC.capRaise(capped.name, VC.capOf(capped), item.capCents), detail: `${ui.credits(capped.spentCents)} spent`, cents: item.capCents - VC.capOf(capped) } : item;
    if (item.kind === "deploy" && !item.v && !chatOf(s, item.project).threads.some((x) => x.id === item.thread)) { VC.toast("That version is no longer there to deploy"); return; }
    if (item.kind === "deploy" && stopRefused(s)) return;
    if (item.kind === "deploy" && chatOf(s, item.project).repo.mirror.on && (chatOf(s, item.project).threads.find((x) => x.id === item.thread) || {}).state === "review") { VC.toast("Merge its pull request on GitHub first"); return; }
    if (VC.ask(item.approve, "approve", { id: item.id, confirmed: el.dataset.confirmed, channel: el.dataset.channel }, { ...what, verb: item.kind === "spend" ? `Raise to ${ui.credits(item.capCents)}` : "Approve" }, item.by && item.by !== s.me.email ? VC.risky : VC.needs)) return;
    const p = close(s, item, "Approved", el.dataset.channel, what.title);
    if (!p) { VC.toast(`Approved: ${item.title}`); return; }
    VC.focus(p.id);
    const c = chatOf(s, p.id);
    if (item.kind === "deploy") {
      const t = c.threads.find((x) => x.id === item.thread);
      const at = t ? deployWhat(s, t).v : item.v;
      const was = (c.envs.find((e) => e.id === "production") || {}).version;
      if (t && !merged(t)) merge(s, c, p, t, "Merged.", at);
      const v = VC.goLive(c, p, t ? t.title : item.what, at, el.dataset.channel);
      if (t) { t.deployed = v; VC.sayDeployed(c, t.id, v, was); }
      VC.toast(`Deployed ${v} to production`);
    } else if (item.kind === "spend") {
      const name = item.org ? s.org.name : p.name;
      if (item.org) b.capCents = item.capCents; else p.capCents = item.capCents;
      VC.recordMoney(s, `Set the ${name} cap to ${ui.credits(item.capCents)}`, s.me.name, el.dataset.channel || "web");
      const text = `${name} cap raised to ${ui.credits(item.capCents)}`;
      say(c, "root", `${text}.`);
      VC.toast(VC.reckon && VC.reckon(s) === "resumed" ? `${name} cap ${ui.credits(item.capCents)}. Builds resumed` : text);
    } else VC.toast(`Approved: ${item.title}`);
  });

  VC.on("refuse", (el) => {
    const s = VC.state;
    const item = s.inbox.find((i) => i.id === el.dataset.id);
    if (!item || item.done || !VC.settles(item)) return;
    const p = close(s, item, "Declined", el.dataset.channel);
    const text = `Declined: ${item.title}`;
    if (p) {
      const c = chatOf(s, p.id);
      say(c, c.messages[item.thread] ? item.thread : "root", `${text}.`);
    }
    VC.toast(text);
  });

  /* What runs now in this project: one card per working thread, its steps under it, and what everything awake costs an hour. */
  const stepOf = (s, k) => {
    if (k.run) {
      const r = s.runs.find((x) => x.id === k.run);
      const st = r && r.stages.find((x) => x[1] === "run");
      return st && st[3] ? `Checking · ${st[3]}` : "Checking";
    }
    if (k.build) {
      const b = s.builds.find((x) => x.id === k.build);
      return b ? `${TARGET[b.target] || b.target} build · packaging` : "Build";
    }
    if (k.kind === "subagent") return `Sub-agent · ${k.label.replace(/^[^:]*:\s*/, "")}`;
    if (/playwright/.test(k.label)) return "Browser tests";
    return k.label;
  };
  VC.drawer("activity", {
    title: "Running",
    render: (s) => {
      const p = VC.project();
      const c = chat(s);
      const live = runningThreads(s, p, c);
      const tops = c.activity.filter((x) => !x.parent && live.some((t) => t.id === x.thread));
      const rate = VC.hourly(c);
      const money = VC.may("usage");
      const today = (s.sweeps || []).filter((x) => x.minutesAgo < 1440).length;
      const foot = `<div class="row wrap small quiet push"><span class="grow">${today ? `Cleaned up ${ui.plural(today, "machine")} in the last day` : ""}</span><a href="#settings/machines" data-go="settings/machines">Machines</a></div>`;
      const solo = [...loose(c).map((b) => ({ name: `${TARGET[b.target] || b.target} build ${b.n}`, go: `ship/${b.target}`, where: b.where, secs: `build-secs-${b.id}`, dur: b.secs, cents: b.costCents, stop: VC.may("build") ? ui.stop("stop-build", { data: { id: b.id }, label: `Stop ${TARGET[b.target] || b.target} build ${b.n}` }) : "" })),
        ...mains(c).map((r) => ({ name: `Checks on ${(c.envs.find((e) => e.id === r.env) || { version: "the merged version" }).version} · ${r.title.replace(/^main · /, "")}`, go: r.thread === "root" ? "ship" : `chat/${r.thread}?panel=checks`, where: r.box, secs: `run-secs-${r.id}`, dur: r.secs, cents: r.costCents, stop: "" }))]
        .map((x) => `<section class="card running-card" aria-label="${esc(x.name)}"><div class="row"><button type="button" class="plain grow clip" data-go="${x.go}"><strong>${esc(x.name)}</strong></button>${x.stop}</div>
          <span class="small quiet">${esc(x.where)} · <span class="num" data-tick="${x.secs}">${ui.dur(x.dur)}</span>${money && x.cents >= 0.5 ? ` · ${ui.cents(x.cents)}` : ""}</span></section>`).join("");
      if (!tops.length && !solo) return `<p class="quiet">Nothing is running in ${esc(p.name)}</p>${foot}`;
      const cost = (k) => ((c.containers.find((b) => b.id === k.where) || { rate: 0 }).rate * k.secs) / 3600;
      const kid = (t, k) => {
        const checks = !!k.run;
        const step = esc(stepOf(s, k));
        return `<div class="running-kid">${ui.dot(k.state === "wait" ? "off" : k.state, WORD[k.state] || k.state)}
          <span class="stack tight">${checks ? `<button type="button" class="plain link small" data-go="chat/${t.id}?panel=checks">${step}</button>` : `<span class="small">${step}</span>`}${k.kind === "command" ? `<span class="tiny quiet clip"><code title="${esc(k.label)}">${esc(k.label)}</code> · ${esc(k.where)}${money && cost(k) >= 0.5 ? ` · ${ui.cents(cost(k))}` : ""}</span>` : ""}</span>
          <span class="num small quiet nowrap" data-tick="running-${k.id}">${k.state === "run" ? mins(k.secs) : k.state === "wait" ? "queued" : ""}</span>
          <span>${k.state === "run" && !k.run && VC.may("build") ? ui.stop("stop-activity", { word: false, data: { id: k.id }, label: `Stop ${stepOf(s, k)}` }) : ""}</span></div>`;
      };
      const tries = (t) => s.devices.filter((d) => d.thread === t.id && d.state === "run").map((d) => {
        const go = `ship/${DEVICE_TARGET[d.id] || "web"}?session=${d.id}`;
        return `<div class="running-kid">${ui.dot("run", "running")}<span class="stack tight"><button type="button" class="plain link small" data-go="${go}">Trying on ${esc(d.name)}</button></span><span class="num small quiet nowrap">${mins(d.secs)}</span><span></span></div>`;
      }).join("");
      const block = (x) => {
        const t = thread(s, x.thread);
        const a = VC.account(t.account);
        const kids = c.activity.filter((k) => k.parent === x.id && (k.state === "run" || k.state === "wait"));
        return `<section class="card running-card" id="running-${t.id}"${s.ui.runningFor === t.id ? ' aria-current="true"' : ""} aria-label="${esc(t.title)}">
          <div class="row"><button type="button" class="plain grow clip" data-act="open-thread" data-id="${t.id}"><strong>${esc(t.title)}</strong></button>${VC.may("build") ? ui.stop("stop-activity", { data: { id: x.id }, label: `Stop ${t.title}` }) : ""}</div>
          ${workerNotice(c, t)}
          <span class="small quiet">${esc(VC.harness(a))} · ${esc(placeOf(s, a))} · <span class="num" data-tick="running-${x.id}">${mins(x.secs)}</span>${money && t.costCents >= 0.5 ? ` · ${ui.cents(t.costCents)}` : ""}</span>
          ${kids.length || tries(t) ? `<div class="running-kids">${kids.map((k) => kid(t, k)).join("")}${tries(t)}</div>` : ""}</section>`;
      };
      return `${money ? `<div class="row base">${p.capPaused ? `<span class="quiet">${esc(VC.pauseWord(s, p))} · not charged</span>` : `<span class="big">${ui.usd(rate)}</span><span class="quiet">an hour</span>`}</div>` : ""}${tops.map(block).join("")}${solo}${foot}`;
    },
  });

  VC.drawer("inbox", {
    title: "Waiting on you",
    render: (s) => {
      const here = ["chat", "prd", "design", "ship", "settings"].includes(VC.current()) ? VC.project().id : null;
      const items = VC.waiting(s, here);
      return items.length || VC.settled(s, here).length ? ui.waitList(s, items, here) : `<p class="quiet">Nothing waits on you</p>`;
    },
  });
  VC.on("open-pin", (el) => {
    const s = VC.state;
    s.ui.project = el.dataset.project;
    s.ui.designVersion = VC.records(el.dataset.project).design.versions[0].n;
    s.ui.pin = Number(el.dataset.pin);
    VC.go("design");
  });
  VC.on("inbox-answer", (el) => {
    const item = VC.state.inbox.find((i) => i.id === el.dataset.id);
    VC.state.ui.project = item.project;
    VC.go(item.thread ? `chat/${item.thread}` : "chat");
  });

  /* Where a new project starts from: what to build, a GitHub repository, or a push from the terminal. */
  const FROM = [["prompt", "Describe it"], ["github", "Import from GitHub"], ["push", "From your terminal"]];
  ui.projectFrom = (s, prompted) => {
    const np = s.ui.newProject;
    const gh = s.github;
    const github = gh.installed
      ? `<div class="card flush list" role="group" aria-label="Repositories on github.com/${esc(gh.account)}">${gh.repos.map((r) => `<button type="button" data-act="np-import" data-repo="${esc(r.name)}">${ui.icon("branch")}<span class="stack tight grow"><strong class="mono clip">${esc(r.name)}</strong><span class="small quiet clip">${esc(r.what)}</span></span><span class="num small quiet">${ui.ago(r.updatedMin)}</span></button>`).join("")}</div>`
      : gh.pending ? `<div class="row wrap small">${ui.dot("run", "waiting")}<span class="grow">Waiting for GitHub…</span>${ui.btn("Open GitHub again", "np-github", { kind: "ghost", size: "sm", icon: "out" })}</div>`
      : `<div class="row between wrap"><code class="quiet">github.com/${esc(gh.account)}</code>${ui.btn("Connect GitHub", "np-github", { kind: "primary", icon: "out" })}</div>`;
    const push = `<div class="stack">${ui.cmd("slop push")}<div class="row small quiet">${ui.dot("run", "waiting")}<span>Waiting for the push</span></div></div>`;
    return `<div class="stack loose"><div class="seg-full">${ui.seg("ui.newProject.from", FROM, { label: "Start from" })}</div>${{ github, push }[np.from] || prompted}</div>`;
  };

  VC.dialog("new-project", {
    title: "New project", wide: true,
    render: (s) => ui.projectFrom(s, `<form class="stack loose" data-submit="create-project">
        <div class="composer" data-drop-attachments="ui.newProject.attachments" data-drop-error="ui.newProject.attachmentError"><label class="sr" for="np-prompt">What do you want to build?</label><textarea id="np-prompt" data-model="ui.newProject.prompt" placeholder="What do you want to build?">${esc(s.ui.newProject.prompt)}</textarea>${ui.composerAttachments("ui.newProject.attachments", "ui.newProject.attachmentError")}<div class="row between wrap composer-foot"><div class="row composer-tools">${ui.modelPicker("ui.newProject.tier")}<input type="file" id="np-prompt-files" class="sr" multiple accept="${VC.attachments.accept}" data-att-input="ui.newProject.attachments" data-att-err="ui.newProject.attachmentError"><button type="button" class="btn ghost sm composer-attach" data-att-pick="np-prompt-files">${ui.icon("paperclip", 14)}<span>Add files</span></button></div></div></div>
        <label class="field"><span>Name (optional)</span><input class="input" id="np-name" data-model="ui.newProject.name" value="${esc(s.ui.newProject.name)}" autocomplete="off"></label>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}<button type="submit" class="btn primary">${ui.icon("arrow", 14)}<span>Start</span></button></div>
      </form>`),
  });
  VC.on("np-github", () => { VC.state.github.pending = true; });
  VC.on("np-import", (el) => {
    Object.assign(VC.state.ui.newProject, { from: "github", repo: el.dataset.repo });
    VC.act("create-project");
  });

  const imported = (s, rec, p, repo, from) => {
    const r = rec.runs[0];
    const source = from === "github" ? `github.com/${s.github.account}/${repo.name}` : (s.bridges.find((b) => b.owner === s.me.email) || { name: "your computer" }).name;
    Object.assign(r, { title: from === "github" ? "Imported from GitHub" : "Pushed", trigger: "push", state: "run", secs: 0, costCents: 0,
      plan: r.stages.map(([, , secs, note]) => ({ secs, end: "ok", note })), stages: r.stages.map(([name], i) => [name, i ? "wait" : "run", 0, ""]) });
    rec.envs[0].state = "run";
    Object.assign(rec.repo, { files: repo.tree, sizes: repo.sizes, commits: [{ id: "4e1b9c2", what: from === "github" ? `Imported from ${source}` : `Pushed from ${source}`, by: s.me.name, thread: null, minutesAgo: 0 }] });
    if (from === "github") rec.repo.mirror.target = source;
    say(rec, "root", { from: "agent", text: `${from === "github" ? `Imported ${source}` : `Pushed from ${source}`}, ${repo.files} files.`, card: { kind: "run", run: r.id } });
  };

  /* A project needs a name or a prompt. A prompt becomes its first message and its first goal; an agent that already built it from its terminal reports what it made. */
  VC.on("create-project", () => {
    const s = VC.state;
    if (!VC.may("build")) return;
    if (VC.unfunded(s)) { VC.toast(VC.unfundedLine()); return; }
    if (VC.stalled(s)) { VC.toast(`${VC.pauseWord(s, { spentCents: 0 })}. Nothing new starts`); return; }
    const draft = s.ui.newProject;
    const tier = draft.tier ?? "Normal";
    const from = draft.from || "prompt";
    const repo = from === "github" ? s.github.repos.find((r) => r.name === draft.repo) : from === "push" ? s.github.pushed : null;
    if (from === "github" && !repo) { VC.toast("Pick a repository first"); return; }
    if (from === "push" && !repo) { VC.toast("Waiting for the push"); return; }
    const prompt = repo ? "" : draft.prompt.trim();
    const attachments = repo ? [] : [...(draft.attachments || [])];
    const typed = draft.name.trim();
    if (!repo && !prompt && !typed && !attachments.length) { VC.toast("Say what to build first"); return; }
    const promptForWork = prompt || attachments.map((a) => a.name).join(", ");
    if (promptForWork && !VC.canGenerate(s)) return VC.toast(VC.generationMessage(s));
    const agent = draft.start === "agent";
    const stay = !!draft.stay;
    const name = typed || (repo ? repo.name.replace(/-/g, " ").replace(/^\w/, (c) => c.toUpperCase()) : VC_NAME(prompt || (attachments[0] ? attachments[0].name.replace(/\.[^.]+$/, "") : "")));
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
    const taken = (x) => [...s.projects, ...s.deleted].some((p) => p.id === x);
    const id = taken(base) ? `${base}-${s.projects.length + s.deleted.length + 1}` : base;
    const p = { id, short: name.split(/\s+/).map((w) => w[0]).join("").toLowerCase().slice(0, 2).padEnd(2, "x"), name, client: s.org.name, org: s.org.slug,
      nameFromPrompt: !typed && !repo,
      running: 0, waiting: 0, spentCents: 0, url: `${id}.slop.tech`, targets: ["web"], autoMerge: false, maxParallel: 8, accounts: {},
      spine: { design: ["off", "no prototype"] } };
    s.projects.unshift(p);
    s.records[id] = VC_FRESH(p, promptForWork, s.me.name, false);
    s.records[id].repo.mirror.target = `github.com/${s.github.account}/${id}`;
    if (repo) imported(s, s.records[id], p, repo, from);
    VC.focus(id);
    if (promptForWork && !agent) {
      s.runs = [];
      s.envs = [];
    } else if (!repo) VC.charge(s.runs[0].costCents, "Checks", s.runs[0].secs);
    Object.assign(s.ui, { newProject: VC_PROJECT_DRAFT(), project: id, thread: "root", dialog: null });
    const c = chat(s);
    const channel = agent ? "agent" : from === "push" ? "cli" : "web";
    const record = (eventKind, what) => s.audit.unshift({ eventKind, what, project: id, by: s.me.name, channel, ...VC.activityStamp() });
    record("projects_create", `Created project ${name}`);
    if (promptForWork) {
      userTurn(c, "root", prompt, tier, attachments);
      record("chat_startThread", `Started a thread in ${name}`);
    }
    if ((prompt || attachments.length) && agent) {
      const by = mine(s).find((a) => a.where === "local" && a.device === draft.device) || mine(s).find((a) => a.where === "local");
      build(s, promptForWork, { tier, via: by?.id });
      say(c, "root", { from: "agent", card: { kind: "made", env: s.envs[0].id } });
    } else if (promptForWork) {
      s.ui.buildMode = "plan";
      say(c, "root", { from: "agent", text: "Your first plan is ready.", brief: true });
    }
    if (!agent) VC.toast(repo ? `${name} created. Checking` : `${name} created`);
    if (!stay) VC.go("chat");
  });

  VC.dialog("delete-project", {
    get title() { return `Delete ${VC.project().name}`; },
    render: () => {
      const p = VC.project();
      const s = VC.state;
      const live = s.envs.find((e) => e.id === "production" && e.state !== "stopped");
      const machines = s.containers.filter((b) => b.state === "busy" || b.state === "ready").length;
      const builds = s.builds.some((b) => b.state === "run" || b.state === "wait");
      const threads = s.threads.filter(open).length;
      const asked = s.inbox.filter((i) => !i.done && i.project === p.id && i.kind === "question" && (s.threads.find((t) => t.id === i.thread) || {}).by === s.me.email).length;
      const stops = [machines && ui.plural(machines, "machine"), threads && ui.plural(threads, "thread"), builds && "store builds"].filter(Boolean);
      const list = stops.length > 1 ? `${stops.slice(0, -1).join(", ")} and ${stops[stops.length - 1]}` : stops.join("");
      const text = `${live ? `${live.url} goes offline now. ` : ""}${stops.length ? `${list} ${stops.length === 1 && /^1 /.test(list) ? "stops" : "stop"}${live ? "" : " now"}. ` : ""}${asked ? `${asked === 1 ? "A question" : `${asked} questions`} to you ${asked === 1 ? "is" : "are"} dropped. ` : ""}Everything is kept 30 days.`;
      return ui.consequence({ text, button: `Delete ${p.name}`, act: "delete-project", key: "deletes", what: `Delete ${p.name}`, more: `<a class="small" href="#settings/code" data-go="settings/code">Export first</a>` });
    },
  });

  /* Deleting stops everything the project runs at once and keeps it for 30 days. */
  VC.on("delete-project", () => {
    const s = VC.state;
    const p = VC.project();
    if (!VC.may("deleteProject")) return;
    const c = chat(s);
    const stopped = c.threads.filter(open);
    stopped.forEach((t) => stopThread(s, c, p, t, "Stopped: project deleted"));
    c.runs.filter((r) => r.state === "run").forEach((r) => VC.act("runs-cancel", { id: r.id }));
    c.builds.filter((b) => b.state === "run").forEach((b) => stopBuild(s, b.id));
    p.stoppedThreads = stopped.length;
    c.goal = null;
    s.inbox.forEach((i) => { if (i.project === p.id) i.done = true; });
    p.waiting = 0;
    sync(p);
    c.containers.forEach((b) => { if (b.state !== "hibernated") Object.assign(b, { state: "hibernated", rate: 0, asleepMin: 0 }); });
    s.deleted.push({ ...p, daysLeft: 30 });
    s.projects = s.projects.filter((x) => x.id !== p.id);
    Object.assign(s.ui, { project: s.projects.length ? s.projects[0].id : null, thread: "root", dialog: null });
    VC.toast(`${p.name} deleted. Restore it within 30 days`);
    VC.go("projects");
  });

  VC.on("restore-project", (el) => {
    const s = VC.state;
    if (!deployer()) return;
    const p = { ...s.deleted.find((x) => x.id === el.dataset.id) };
    const stopped = p.stoppedThreads || 0;
    delete p.daysLeft;
    delete p.stoppedThreads;
    s.deleted = s.deleted.filter((x) => x.id !== p.id);
    s.projects.unshift(p);
    if (!s.ui.project) s.ui.project = p.id;
    VC.toast(`${p.name} restored.${stopped ? ` ${ui.plural(stopped, "thread")} ${stopped === 1 ? "was" : "were"} stopped; ${stopped === 1 ? "its branch is" : "their branches are"} kept` : ""}`);
  });
})();
