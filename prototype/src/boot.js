/* The clock, first of the tickers so the others see the cents it metered. It runs once a second for each project, with that project's records at the top:
   running agents and commands count up, a command ends when its check, its build or its time does, the next queued command starts,
   an agent whose commands have all passed hands its work in, a preview goes live when its thread's newest check passes,
   and awake containers are billed, to the project, the month and their thread. */
VC.tick((s) => {
  let changed = false;
  const follow = (x, detail) => { if (detail !== x.detail) { x.detail = detail; changed = true; } };
  const ended = (x) => {
    const run = s.runs.find((r) => r.id === x.run);
    const build = s.builds.find((b) => b.id === x.build);
    const stage = run && run.stages.find((st) => st[1] === "run");
    if (stage) follow(x, `${stage[0]} ${stage[3]}`.trim());
    if (build && build.state === "run") follow(x, build.step);
    const from = run || build;
    if (from) return from.state === "run" ? null : from.state === "ok" ? "ok" : "off";
    return x.ends != null && x.secs >= x.ends ? "ok" : null;
  };
  s.activity.forEach((x) => {
    if (x.state !== "run") return;
    x.secs += 1;
    VC.setText(`secs-${x.id}`, VC.ui.dur(x.secs));
    const end = x.parent && ended(x);
    if (!end) return;
    Object.assign(x, { state: end, detail: "" });
    changed = true;
  });
  s.activity.filter((x) => !x.parent && x.state === "run").forEach((x) => {
    const kids = s.activity.filter((k) => k.parent === x.id && k.kind === "command");
    const next = kids.find((k) => k.state === "wait");
    if (next && !kids.some((k) => k.state === "run")) { Object.assign(next, { state: "run", secs: 0, detail: "" }); changed = true; }
    if (!kids.length || kids.some((k) => k.state !== "ok")) return;
    const built = kids.map((k) => s.builds.find((b) => b.id === k.build)).filter(Boolean).pop();
    const before = s.threads.find((t) => t.id === x.thread).state;
    VC.act("hand-in", { project: s.here, id: x.thread, text: built ? `Build ${built.n}: ${built.step}.` : "Done." });
    changed = changed || s.threads.find((t) => t.id === x.thread).state !== before;
  });

  s.envs.filter((e) => e.state === "run").forEach((e) => {
    const run = s.runs.find((r) => `preview-${r.thread}` === e.id);
    if (run && run.state === "fail" && e.id === "preview-root") { e.state = "fail"; changed = true; return; }
    if (!run || run.state !== "ok") return;
    Object.assign(e, { state: "ok", deployedMin: 0 });
    changed = true;
  });

  s.containers.forEach((c) => {
    if (c.state !== "busy" && c.state !== "ready") return;
    c.billedSecs += 1;
    if (c.state === "ready") c.idleSecs += 1;
    const cents = VC.charge(c.rate / 3600, VC.lineOf(c), 1);
    const t = s.threads.find((x) => x.id === c.thread);
    if (t) t.costCents += cents;
    VC.setText(`idle-${c.id}`, VC.ui.dur(c.idleSecs));
  });
  if (changed) VC.render();
}, { first: true, each: true });

/* The month's figures in view follow what the clock metered. */
let shown = null;
VC.tick((s) => {
  const wallet = VC.wallet(s);
  if (s.billing.trial) VC.setText("free-seconds", VC.ui.dur(VC.free.seconds(s)));
  const now = `${s.billing.spentCents}/${wallet.balance}/${wallet.trialLeft}/${wallet.used}/${wallet.included}`;
  if (now === shown) return;
  shown = now;
  VC.refreshSpend();
  VC.setText("remaining", VC.ui.credits(wallet.funds));
  VC.setText("balance", VC.ui.credits(wallet.balance));
  VC.setText("trial-left", VC.ui.credits(wallet.trialLeft));
  VC.setText("included-left", VC.ui.credits(wallet.included - wallet.used));
});

if (!location.hash || /^#(?:signin|review)(?:[/?]|$)/.test(location.hash) || history.state?.signedOutPricing || new URLSearchParams(location.search).has("example")) VC_SEED.me.signedIn = false;
VC.boot(VC_SEED);
