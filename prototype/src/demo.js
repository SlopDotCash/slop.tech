/* The Demo tray: prototype-only drivers outside #app, never specified or built. Each item is a [data-demo] control that runs the VC action "demo-<name>". */
(() => {
  const { ui, esc } = VC;
  VC.css(`
.demo { position: fixed; z-index: 70; left: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px)); display: flex; flex-direction: column-reverse; align-items: flex-start; gap: 0.5rem; font: 400 0.8125rem/1.4 var(--sans); }
.demo > button { border: 1px dashed var(--input); background: var(--card); color: var(--muted-foreground); border-radius: 2rem; padding: 0.25rem 0.75rem; font-weight: 500; box-shadow: var(--shadow); }
.demo > button[aria-expanded="true"] { color: var(--foreground); }
.demo-items { display: flex; flex-direction: column; min-width: 14rem; padding: 0.25rem; border: 1px dashed var(--input); border-radius: var(--radius); background: var(--card); box-shadow: var(--shadow); }
.demo-items > button { border: 0; background: none; text-align: left; padding: 0.4375rem 0.625rem; border-radius: calc(var(--radius) - 2px); color: var(--foreground); }
.demo-items > button:hover { background: var(--muted); }
.demo-phone { display: flex; justify-content: center; }
.demo-phone .phone { margin: 0; }
.demo-phone .composer { flex-direction: row; align-items: center; padding: 0.375rem; }
.demo-phone .composer input { flex: 1; min-width: 0; border: 0; outline: 0; background: none; padding-left: 0.375rem; }
@media (min-width: 1024px) { body:has(#app .rail) .demo { left: calc(var(--rail) + 12px); } }
@media (max-width: 767px) {
  .demo { left: 0; bottom: auto; top: 38%; flex-direction: row; align-items: flex-start; }
  .demo > button { writing-mode: vertical-rl; border-left: 0; border-radius: 0 0.375rem 0.375rem 0; padding: 0.5rem 0; width: 0.875rem; font-size: 0.5625rem; line-height: 1; box-shadow: none; }
}
`);

  let open = false;
  const waitingOn = () => document.querySelector("#app [data-connect-wait]");
  const macbook = (s) => s.bridges.find((b) => b.name === "MacBook Pro");
  const VIEWS = ["Owner", "Developer", "Billing"];
  const nextView = (s) => {
    const members = VIEWS.flatMap((role) => s.team.filter((m) => m.role === role && !m.pending));
    const next = members.findIndex((m) => m.email === s.me.email) + 1;
    return members[next % members.length];
  };

  const ITEMS = [
    ["workspace-cycle", () => "Advance a billing cycle", (s) => !!s.billing.workspace],
    ["phone", () => "Phone view", () => true],
    ["push", () => "Simulate the push", () => true],
    ["limit", () => "Simulate a limit", () => true],
    ["sleep", (s) => (macbook(s).online ? "MacBook Pro goes quiet" : "Wake MacBook Pro"), (s) => !!macbook(s)],
    ["run-out", () => "Simulate running out", (s) => !s.billing.stop && !s.billing.trial],
    ["legacy-receipt", () => "Settle an earlier wallet payment", (s) => !s.billing.workspace && s.billing.stop?.stopped && !s.billing.ledger.some((r) => r.legacyReceipt)],
    ["skip-stop", () => "Skip to the stop", (s) => !!s.billing.stop && !s.billing.stop.stopped],
    ["email-link", () => "Open the emailed link", () => !!document.querySelector("#app [data-email-act]")],
    ["confirm-code", () => "Confirm the code", (s, at) => (waitingOn() && waitingOn().dataset.connectWait !== "add") || (at === "connect" && s.ui.connectStage === 1)],
    ["say-build", () => "Say what to build", (s, at) => at === "connect" && s.ui.connectStage === 2],
    ["finish-pairing", () => "Finish pairing", () => waitingOn() && waitingOn().dataset.connectWait === "add"],
    ["builder", () => "Open as builder", (s, at) => at === "review"],
    ["review-expire", () => "Expire the session on next submission", (s, at) => at === "review" && !!document.querySelector("#review-new") && VC.review.protected(s.design.share)],
    ["review-visitor", () => "Switch to another visitor", (s, at) => at === "review"],
    ["block-merge", () => "Block the next merge", (s, at) => at === "chat" && !s.repo.blockNext],
    ["mail-access", (s) => s.repo.pendingMail ? "Connect the mail sender" : "Simulate a merge without email access",
      (s, at) => at === "build" && VC.may("build") && !s.repo.mirror.on && !s.runs.some((r) => r.thread === "root" && r.state === "run")],
    ["github-app", () => "Finish the GitHub install", (s) => !!s.github.pending && !s.github.installed],
    ["decline-card", () => "Decline the next card charge", (s) => !!s.billing.card && !s.billing.declineNext],
    ["decline-plan", () => "Decline the plan charge", (s) => !!s.billing.term && !s.billing.checkout && !s.billing.planDeclined],
    ["end-trial", () => "Let the trial expire", (s) => !!s.billing.trial && s.me.signedIn],
    ["store-approve", () => "Store approves", (s, at) => at === "ship" && s.builds.some((b) => b.review)],
    ["store-reject", () => "Store rejects the build", (s, at) => at === "ship" && s.builds.some((b) => b.review)],
    ["link-expire", () => "Let the client link expire", (s, at) => at === "design" && s.design.share.on && !!s.design.share.endsDay && !s.design.share.expired],
    ["fail-deploy", () => "Fail the next deploy", (s, at) => at === "ship" && !s.ship.failNext],
    ["view-as", (s) => `View as ${nextView(s).name} · ${nextView(s).role}`, (s) => s.me.signedIn && nextView(s) && nextView(s).email !== s.me.email],
    ["invite", () => "Open an invite link", (s) => s.me.signedIn],
    ["expire", () => "Let an approval expire", (s) => s.inbox.some((i) => !i.done && i.approve)],
    ["offline", (s) => (s.ui.offline ? "Restore live updates" : "Drop live updates"), (s) => s.me.signedIn],
    ["fail-load", () => "Fail the next load", (s) => s.me.signedIn && !s.ui.failNext],
  ];

  const paint = (s, at) => {
    let tray = document.getElementById("demo");
    if (!tray) {
      document.body.insertAdjacentHTML("beforeend", '<div class="demo" id="demo" aria-label="Demo"></div>');
      tray = document.getElementById("demo");
    }
    const items = ITEMS.filter(([, , when]) => when(s, at));
    tray.innerHTML = `<button type="button" data-demo-toggle aria-expanded="${open}">Demo</button>
      ${open ? `<div class="demo-items" role="menu">${items.map(([name, label]) => `<button type="button" role="menuitem" data-demo="${name}">${esc(label(s))}</button>`).join("")}</div>` : ""}`;
  };
  VC.afterRender(paint);

  document.addEventListener("click", (ev) => {
    if (ev.target.closest("[data-demo-toggle]")) { open = !open; paint(VC.state, VC.current()); return; }
    const item = ev.target.closest("[data-demo]");
    if (!item) return;
    open = false;
    const before = location.hash;
    VC.act(`demo-${item.dataset.demo}`);
    if (location.hash === before) VC.render();
  });

  const finish = (key) => {
    const c = VC.state.ui.connect[key];
    VC.act(`connected-${key}`, { vendor: c.vendor, way: c.way });
  };

  VC.on("demo-phone", () => { VC.state.ui.dialog = "demo-phone"; });
  VC.on("demo-push", () => {
    VC.state.ui.newProject.from = "push";
    VC.act("create-project");
  });
  VC.on("demo-link-expire", () => {
    Object.assign(VC.state.design.share, { expired: true, endsDay: VC.state.billing.day });
    VC.toast("The client link expired");
  });
  VC.on("demo-limit", () => VC.act("agents-simulate"));
  VC.on("demo-sleep", () => VC.act("agents-sleep", { id: macbook(VC.state).id, quiet: "1" }));
  VC.on("demo-run-out", () => VC.act("usage-run-out"));
  VC.on("demo-legacy-receipt", () => VC.act("usage-legacy-receipt"));
  VC.on("demo-skip-stop", () => VC.act("usage-skip-stop"));
  VC.on("demo-confirm-code", () => {
    const wait = waitingOn();
    if (wait && wait.dataset.connectWait !== "add") finish(wait.dataset.connectWait);
    else if (VC.current() === "connect") VC.act("connect-next");
  });
  VC.on("demo-say-build", () => VC.act("connect-next"));
  VC.on("demo-email-link", () => {
    const el = document.querySelector("#app [data-email-act]");
    if (el) VC.act(el.dataset.emailAct, { how: "the emailed link" });
  });
  VC.on("demo-finish-pairing", () => finish("add"));
  VC.on("demo-builder", () => { if (VC.state.me.deleted) return; VC.state.me.signedIn = true; VC.state.ui.previewing = false; VC.go("design"); });
  VC.on("demo-review-expire", () => { VC.state.ui.reviewAccess.expireOnSubmit = true; });
  VC.on("demo-review-visitor", () => VC.act("review-leave"));
  VC.on("demo-block-merge", () => { VC.state.repo.blockNext = true; VC.toast("The next merge will conflict with main"); });
  VC.on("demo-github-app", () => {
    const gh = VC.state.github;
    Object.assign(gh, { installed: true, pending: false });
    VC.toast(`GitHub connected on ${gh.account}`);
  });
  VC.on("demo-decline-plan", () => {
    const s = VC.state;
    s.billing.planDeclined = { id: crypto.randomUUID(), amount: VC.bill(s).plan, used: VC.wallet(s).used };
    VC.reckon(s);
    VC.toast(`The ${s.billing.month} plan charge was declined. Builds paused`);
  });
  VC.on("demo-decline-card", () => { VC.state.billing.declineNext = true; VC.toast("The next card charge will be declined"); });
  VC.on("demo-end-trial", () => {
    const s = VC.state;
    if (!s.billing.trial) return;
    Object.assign(s.billing, { trialCredit: VC.wallet(s).credit, trialDaysLeft: 0, trial: null });
    s.org.plan = "No plan yet";
    VC.reckon(s);
  });
  VC.on("demo-view-as", () => {
    const s = VC.state;
    const m = nextView(s);
    if (!m || !s.me.signedIn) return;
    VC.clearViewer();
    Object.assign(s.me, { name: m.name, email: m.email, staff: m.staff === true });
    if (VC.route().name === "admin" && !VC.may("admin")) VC.go("projects");
    VC.toast(`Viewing as ${m.name}, ${m.role}`);
  });
  VC.on("demo-invite", () => {
    const s = VC.state;
    const m = s.team.find((x) => x.pending && x.invite);
    VC.signOut(`signin?invite=${m ? m.invite : "i1"}`);
  });
  VC.on("demo-expire", () => {
    const s = VC.state;
    const i = s.inbox.filter((x) => !x.done && x.approve).sort((a, b) => b.minutesAgo - a.minutesAgo)[0];
    if (!i) return;
    Object.assign(i, { done: true, expired: true });
    const p = s.projects.find((x) => x.id === i.project);
    if (p) p.waiting = Math.max(0, p.waiting - 1);
    s.audit.unshift({ icon: "shield", what: `Expired: ${i.title}`, by: "slop.tech", channel: "system", ...VC.activityStamp() });
    VC.toast(`Expired: ${i.title}`);
  });
  VC.on("demo-store-approve", () => VC.act("ship-store-answer", { ok: "1" }));
  VC.on("demo-store-reject", () => VC.act("ship-store-answer", {}));
  VC.on("demo-offline", () => { VC.state.ui.offline = !VC.state.ui.offline; });
  VC.on("demo-fail-load", () => { VC.state.ui.failNext = true; VC.toast("The next page you open will fail to load"); });
  VC.on("demo-fail-deploy", () => { VC.state.ship.failNext = true; VC.toast("The next deploy will fail"); });

  /* The phone: what reached it, newest first, each opening what it asks for, and a message to the conversation in view. */
  VC.dialog("demo-phone", {
    title: "Phone",
    render: (s) => {
      const p = VC.project();
      const composer = () => {
        if (!VC.may("build") || VC.current() === "review" || !VC.chatDraft) return "";
        const { id, draft, fields, spot } = VC.chatDraft(s);
        const name = esc(s.threads.find((t) => t.id === id)?.title || p.name);
        return `${spot}${ui.composerAttachments(fields.attachments, fields.attachmentError)}
          <form class="composer" data-submit="send"><label class="sr" for="phone-input">Message ${name}</label><input id="phone-input" data-model="${fields.model}" value="${esc(draft.text)}" placeholder="Message ${name}" autocomplete="off">
            <button type="submit" class="btn primary icon sm" aria-label="Send">${ui.icon("send", 12)}</button></form>`;
      };
      const telegram = s.prefs.telegram && s.prefs.channels.some((x) => x.id === "telegram" && x.on);
      const where = (i) => esc((s.projects.find((x) => x.id === i.project) || s.org).name);
      const options = (i) => {
        const r = i.project && VC.records(i.project);
        const m = r && (r.messages[i.thread] || []).find((x) => x.card && x.card.kind === "question");
        return m ? m.card.options : [];
      };
      const item = (i) => (i.kind === "question" && telegram
        ? `<div class="card stack tight" style="padding:0.625rem"><span class="row tiny quiet">${ui.icon("send", 12)}<span>Telegram · ${where(i)}</span><span class="right">${ui.ago(i.minutesAgo)}</span></span><strong class="small">${esc(i.title)}</strong><span class="small">${esc(VC.questionOf(i))}</span>
            <div class="row wrap">${options(i).map((o) => ui.btn(o, "answer", { size: "sm", data: { project: i.project, thread: i.thread, text: o } })).join("")}</div></div>`
        : `<button type="button" class="card pick stack tight" style="padding:0.625rem" data-act="${{ question: "inbox-answer", handoff: "inbox-answer", retry: "inbox-answer", wallet: "open-top-up" }[i.kind] || "approve"}" data-id="${i.id}" data-channel="phone"><span class="row tiny quiet">${ui.icon(VC.risky(i.approve, i.cents) ? "shield" : "cloud", 12)}<span>${where(i)}</span><span class="right">${ui.ago(i.minutesAgo)}</span></span><strong class="small">${esc(i.title)}</strong></button>`);
      const notice = (n) => `<button type="button" class="card pick stack tight" style="padding:0.625rem" data-act="open-pin" data-project="${n.project}" data-pin="${n.pin}"><span class="row tiny quiet">${ui.icon("comment", 12)}<span>${where(n)}</span><span class="right">${ui.ago(n.minutesAgo)}</span></span><span class="small">${esc(n.title)}</span></button>`;
      const feed = [...VC.waiting(s).map((i) => [i.minutesAgo, item(i)]), ...s.notices.slice(0, 3).map((n) => [n.minutesAgo, notice(n)])].sort((a, b) => a[0] - b[0]).map(([, html]) => html);
      return `<div class="demo-phone"><div class="phone"><div class="phone-body" style="padding:0.75rem;gap:0.5rem">
          <div class="row between tiny quiet"><span class="num">9:41</span><span>slop.tech</span></div>
          ${feed.join("") || `<p class="small quiet">Nothing waits on you</p>`}
          <div class="well small row push">${ui.dot(p.running ? "run" : "off", p.running ? "working" : "idle")}<span class="clip grow">${esc(p.name)} · ${p.running ? `${p.running} working` : "idle"}</span></div>
          ${composer()}
        </div></div></div>`;
    },
  });
})();
