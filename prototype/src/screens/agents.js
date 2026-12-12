(() => {
  const { ui, esc } = VC;
  VC.css(`
.agents-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
.agents-list { padding: 0.5rem 0; }
.agents-row { display: grid; grid-template-columns: auto minmax(0, 1fr) 16rem 5.5rem; grid-template-areas: "mark name use acts"; align-items: center; gap: 0.25rem 1rem; padding: 0.75rem 1rem; }
.agents-row > .mark { grid-area: mark; }
.agents-name { grid-area: name; }
.agents-where { display: block; }
.agents-where > .dot { vertical-align: 0.0625rem; margin-right: 0.125rem; }
.agents-use { grid-area: use; }
.agents-acts { grid-area: acts; display: flex; align-items: center; justify-content: flex-end; gap: 0.125rem; }
.agents-use { display: flex; flex-direction: column; gap: 0.25rem; min-width: 0; }
.agents-use > span { display: flex; justify-content: space-between; gap: 0.5rem; white-space: nowrap; }
.agents-moves { display: flex; gap: 0.125rem; opacity: 0; transition: opacity var(--fast); }
.agents-row:hover .agents-moves, .agents-row:focus-within .agents-moves { opacity: 1; }
.agents-moves [hidden] { display: inline-flex !important; visibility: hidden; }
.agents-hop { display: flex; align-items: center; gap: 1rem; padding: 0 1rem; min-height: 1.5rem; color: var(--muted-foreground); }
.agents-line { width: 2.25rem; align-self: stretch; flex: none; background: linear-gradient(var(--input), var(--input)) center / 1.5px 100% no-repeat; }
.agents-end { display: flex; align-items: center; gap: 1rem; padding: 0.75rem 1rem; }
.agents-end > .mark { width: 2.25rem; height: 2.25rem; border-radius: 8px; color: var(--muted-foreground); }
@media (hover: none) { .agents-moves { opacity: 1; } }
.agents-gap { width: 1.75rem; flex: none; }
@media (max-width: 767px) {
  .agents-row { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: "mark name acts" "mark where where" "mark use use"; row-gap: 0.25rem; column-gap: 0.75rem; align-items: start; }
  .agents-row > .mark { align-self: center; }
  .agents-name { display: contents; }
  .agents-name > .row:first-child { grid-area: name; align-self: center; }
  .agents-name > :last-child { grid-area: where; }
  .agents-use { flex-direction: row; align-items: center; gap: 0.75rem; }
  .agents-use > .meter { flex: 1 1 auto; height: 0.25rem; }
  .agents-use > span { flex: none; }
  .agents-use .agents-more, .agents-use .agents-wname, .agents-use .agents-in, .agents-n, .agents-moves { display: none; }
}
`);

  const PLAN = { claude: "Claude Pro", codex: "ChatGPT Plus", antigravity: "AI Pro", grok: "SuperGrok", muse: "Muse Plus" };
  const LENGTH = { "5 hours": 300, Week: 10080 };
  const ASKED = "waiting on you";
  const COMPUTERS = [["ThinkPad X1", "Linux"], ["Mac Studio", "macOS"], ["Surface Laptop", "Windows"]];

  const account = (s, id) => s.accounts.find((a) => a.id === id);
  const mine = (s, a) => !!a && a.owner === s.me.email;
  const ordered = (s) => [...s.failover.order.map((id) => account(s, id)), ...s.accounts.filter((a) => !s.failover.order.includes(a.id))].filter((a) => mine(s, a));
  const subscription = (a) => a.where === "local" || a.where === "box";
  const full = (a) => a.limitHit || (a.windows.length ? a.windows.some((w) => w.used >= 1) : a.capCents != null && a.spentCents >= a.capCents);
  VC.isFull = full;
  const QUIET_MIN = 2;
  const asleep = (s, a) => a.where === "local" && s.bridges.some((b) => b.name === a.device && !b.online && b.lastSeenMin >= QUIET_MIN);
  const asksFirst = (s, a) => {
    const list = ordered(s);
    return subscription(a) && list.slice(0, list.indexOf(a)).some((x) => subscription(x) && x.vendor === a.vendor);
  };
  const soonest = (s) => ordered(s).filter((a) => a.windows.length)
    .map((a) => ({ a, i: a.windows.reduce((best, w, i) => (w.used >= 1 && w.resetsMin > a.windows[best].resetsMin ? i : best), 0) }))
    .sort((x, y) => x.a.windows[x.i].resetsMin - y.a.windows[y.i].resetsMin)[0];

  const threads = (s, is) => s.projects.flatMap((p) => {
    const c = VC.records(p.id);
    return c ? c.threads.filter(is).map((t) => ({ p, c, t })) : [];
  });
  const open = (s, a) => threads(s, (t) => t.account === a.id && t.state !== "done").length;
  const working = (s, a) => threads(s, (t) => t.account === a.id && t.state === "working" && !t.stopped);
  const sign = (c, t, vendor) => (c.messages[t.id] ||= []).forEach((m) => { if (m.from === "agent" && !m.vendor) m.vendor = vendor; });
  const first = (email) => (email || "").split("@")[0].replace(/^./, (x) => x.toUpperCase());
  const name = (s, a) => (s.accounts.filter((x) => x.label === a.label).length > 1 && a.owner ? `${a.label} · ${first(a.owner)}` : a.label);

  const where = (s, a) => {
    if (a.where === "local") {
      const b = s.bridges.find((x) => x.name === a.device);
      return `${ui.dot(b && b.online ? "ok" : "off", b ? (b.online ? "online" : `asleep ${ui.ago(b.lastSeenMin)}`) : "not paired")} ${esc(a.device)}`;
    }
    if (a.where === "box") return "Your cloud box";
    if (a.where === "key") return `Your API key <span class="mono">••••${esc(a.last4 || "")}</span>`;
    return "Pay as you go";
  };

  const windowName = (w) => (w.name === "5 hours" ? "5-hour window" : "Weekly");
  const usage = (s, a) => {
    if (a.windows.length) {
      const at = a.windows.reduce((best, w, i) => (w.used > a.windows[best].used ? i : best), 0);
      const w = a.windows[at];
      const rest = a.windows.filter((_, i) => i !== at);
      return `${ui.meter(w.used, 1, w.used >= 1 ? "fail" : w.used >= 0.75 ? "warn" : "", `${a.label}, ${w.name === "5 hours" ? "5-hour" : "weekly"} window, ${Math.round(w.used * 100)}% used`)}
        <span class="tiny"><span><span class="quiet agents-wname">${windowName(w)} </span><span class="num${w.used >= 1 ? " tone-fail" : w.used >= 0.75 ? " tone-warn" : ""}">${Math.round(w.used * 100)}%</span><span class="quiet"> · resets<span class="agents-in"> in</span> </span><span class="num quiet" data-tick="reset-${a.id}-${at}">${ui.until(w.resetsMin)}</span></span>${rest.map((x) => `<span class="quiet agents-more">${windowName(x)} <span class="num">${Math.round(x.used * 100)}%</span></span>`).join("")}</span>`;
    }
    if (a.capCents != null) {
      return `${ui.meter(a.spentCents, a.capCents, a.spentCents >= a.capCents ? "fail" : a.spentCents / a.capCents >= 0.75 ? "warn" : "", `${a.label}, ${ui.usd(a.spentCents)} of the ${ui.dollars(a.capCents)} monthly limit used`, `${ui.usd(a.spentCents)} of ${ui.dollars(a.capCents)}`)}
        <span class="tiny"><span><span class="num">${ui.usd(a.spentCents)}</span><span class="quiet"> of ${ui.dollars(a.capCents)} this month</span></span></span>`;
    }
    const maker = s.vendors[a.vendor].maker;
    return `<a href="#" class="row tight small" data-act="toast" data-text="Opens ${esc(maker)}'s usage page">Usage at ${esc(maker)}${ui.icon("out", 14)}</a>`;
  };

  const row = (s, a, i, last) => {
    const n = open(s, a);
    const halted = s.org.suspended;
    const items = [
      i > 0 && !halted && { label: "Move up", act: "agents-move", data: { id: a.id, dir: -1 } },
      !last && !halted && { label: "Move down", act: "agents-move", data: { id: a.id, dir: 1 } },
      !working(s, a).length && !halted && { label: "Remove", act: "open-dialog", data: { name: "agents-remove", arg: a.id } },
      a.where === "local" && s.bridges.some((b) => b.name === a.device) && { label: "Forget this computer", act: "open-dialog", data: { name: "agents-forget", arg: s.bridges.find((b) => b.name === a.device).id } },
    ].filter(Boolean);
    const move = (dir, icon, word, hide) => `<button type="button" class="btn ghost icon sm" data-act="agents-move" data-id="${a.id}" data-dir="${dir}" aria-label="Move ${esc(a.label)} ${word}"${hide ? " hidden" : ""}>${ui.icon(icon, 14)}</button>`;
    return `<li class="agents-row">${ui.mark(a.vendor, "lg")}
      <div class="stack tight agents-name"><span class="row"><strong class="clip">${esc(name(s, a))}</strong></span>
        <span class="small quiet clip agents-where">${where(s, a)}${n ? `<span class="agents-n"> · ${ui.plural(n, "thread")}</span>` : ""}</span></div>
      <div class="agents-use">${usage(s, a)}</div>
      <div class="agents-acts"><span class="agents-moves">${move(-1, "up", "up", halted || i === 0)}${move(1, "down", "down", halted || last)}</span>
        ${items.length ? ui.menu(`agents-${a.id}`, { kind: "btn ghost icon sm", button: ui.icon("more", 16), label: `${a.label} options`, items }) : `<span class="agents-gap"></span>`}</div>
    </li>`;
  };

  const hop = (s, a) => {
    const label = asksFirst(s, a) ? "Asks first" : "";
    return `<li class="agents-hop" aria-hidden="${label ? "false" : "true"}"><span class="agents-line"></span>${label ? `<span class="tiny">${label}</span>` : ""}</li>`;
  };

  const lastSwitch = (s) => {
    const x = s.failover.lastSwitch;
    const from = x && account(s, x.from);
    const to = x && account(s, x.to);
    if (!mine(s, from) || !mine(s, to) || x.minutesAgo > 1440) return "<span></span>";
    const what = x.thread || (x.count ? ui.plural(x.count, "thread") : "New work");
    return `<span class="small quiet">${x.minutesAgo < 1 ? "Just now" : `${ui.ago(x.minutesAgo)} ago`} · ${esc(what)} moved from ${esc(from.label)} to ${esc(to.label)}</span>`;
  };

  const computers = (s) => {
    const idle = s.bridges.filter((b) => b.owner === s.me.email && !s.accounts.some((a) => a.where === "local" && a.device === b.name));
    if (!idle.length) return "";
    return `<section class="stack" aria-label="Computers"><span class="field-label">Computers</span><div class="card flush list">${idle.map((b) => `<div>${ui.dot(b.online ? "ok" : "off", b.online ? "online" : `asleep ${ui.ago(b.lastSeenMin)}`)}<span class="grow clip">${esc(b.name)}</span>${ui.btn("Forget this computer", "open-dialog", { kind: "ghost", size: "sm", data: { name: "agents-forget", arg: b.id } })}</div>`).join("")}</div></section>`;
  };

  VC.screen("agents", {
    shell: "app", title: "Agents",
    render: (s) => {
      const list = ordered(s);
      const wait = soonest(s);
      return `<div class="page narrow">
        <section class="stack" aria-label="Slop generation">
          <strong>Slop generation</strong>
          ${ui.generation(s)}
          <p class="quiet small">There’s no charge per model call.</p>
          <strong>Authorized agents</strong>
          ${s.ui.disconnectedAgent ? '<p class="quiet">No authorized agents</p>' : `<div class="card stack"><span>Slop CLI on MacBook</span><span class="quiet small">Example client slop-cli-demo · Approved Dec 8, 2026 · openid, profile, email, mcp</span><div>${ui.btn("Disconnect", "disconnect-agent")}</div></div>`}
          <p class="quiet small">Access applies across your workspaces. Disconnecting leaves your local files and vendor login in place.</p>
        </section>
        <h2>Vendor accounts preview</h2>
        <p class="quiet small">These controls illustrate vendor connections and account switching. They don’t change how Slop generates apps.</p>
        <div class="agents-head">${lastSwitch(s)}${s.org.suspended ? ui.readOnly() : ui.btn("Add an account", "agents-add", { kind: "primary", icon: "plus" })}</div>
        ${!list.length ? `<p class="card quiet">No accounts yet</p>` : ""}
        ${list.length ? `<ol class="card agents-list" aria-label="Order when a limit hits">${list.map((a, i) => `${i ? hop(s, a) : ""}${row(s, a, i, i === list.length - 1)}`).join("")}
          <li class="agents-hop" aria-hidden="true"><span class="agents-line"></span></li>
          <li class="agents-end"><span class="mark">${ui.icon("pause", 14)}</span><span class="grow">Then wait${wait ? `<span class="quiet"> · resets in <span class="num" data-tick="reset-${wait.a.id}-${wait.i}">${ui.until(wait.a.windows[wait.i].resetsMin)}</span></span>` : ""}</span></li>
        </ol>` : ""}
        ${computers(s)}
      </div>`;
    },
  });

  VC.on("disconnect-agent", () => { VC.state.ui.disconnectedAgent = true; });
  VC.on("agents-add", (el) => {
    const s = VC.state;
    delete s.ui.connect.add;
    if (el.dataset.vendor) s.ui.connect.add = { vendor: el.dataset.vendor, way: "box", step: 1, box: 0, apiKey: "", limit: 25, bridge: null };
    s.ui.dialog = "add-account";
  });
  VC.dialog("add-account", {
    title: "Add an account",
    render: (s) => ui.connectAgent(s, "add", { steps: true, paired: true, verb: "Add" }),
  });

  const pair = (s) => {
    const [pc, os] = COMPUTERS.find(([n]) => !s.bridges.some((b) => b.name === n)) || [`Computer ${s.bridges.length + 1}`, "Linux"];
    const b = { id: `b${Math.max(0, ...s.bridges.map((x) => Number(x.id.slice(1)) || 0)) + 1}`, name: pc, os, owner: s.me.email, online: true, lastSeenMin: 0 };
    s.bridges.push(b);
    return b;
  };
  const windows = (v) => (v.usageSource === "vendor page" ? [] : Object.entries(LENGTH).filter(([n]) => v.windows.includes(n === "Week" ? "weekly" : "5-hour")).map(([n, resetsMin], i) => ({ name: n, used: i ? 0.03 : 0.08, resetsMin })));
  VC.on("connected-add", (el, ev, d) => {
    const s = VC.state;
    const v = s.vendors[d.vendor];
    const limit = Number(d.limitCents) || 2500;
    const made = {
      local: () => ({ label: PLAN[d.vendor], where: "local", device: (s.bridges.find((b) => b.id === d.bridge && b.owner === s.me.email) || pair(s)).name, owner: s.me.email, windows: windows(v) }),
      box: () => ({ label: PLAN[d.vendor], where: "box", device: "Cloud box", owner: s.me.email, windows: windows(v) }),
      key: () => ({ label: `${v.maker} API key`, where: "key", device: "Cloud containers", owner: s.me.email, last4: String(d.key || "").slice(-4), spentCents: 0, capCents: limit, windows: [] }),
      metered: () => ({ label: `${v.name} pay as you go`, where: "metered", device: "Cloud containers", owner: s.me.email, spentCents: 0, capCents: limit, windows: [] }),
    }[d.way]();
    const id = `a${Math.max(0, ...s.accounts.map((a) => Number(a.id.slice(1)) || 0)) + 1}`;
    s.accounts.push({ id, vendor: d.vendor, ...made });
    const spend = s.failover.order.findIndex((x) => !subscription(account(s, x)));
    if (subscription(made) && spend >= 0) s.failover.order.splice(spend, 0, id);
    else s.failover.order.push(id);
    delete s.ui.connect.add;
    s.ui.dialog = null;
    VC.toast(`Added ${made.label}`);
    const next = s.ui.afterAdd;
    s.ui.afterAdd = null;
    if (next) VC.act(next);
  });
  VC.afterRender((s) => { if (s.ui.dialog !== "add-account") s.ui.afterAdd = null; });

  VC.dialog("agents-remove", {
    get title() { const a = account(VC.state, VC.state.ui.dialogArg); return a ? `Remove ${a.label}` : "Remove"; },
    render: (s) => {
      const a = account(s, s.ui.dialogArg);
      if (!a) return "";
      const v = s.vendors[a.vendor];
      const n = open(s, a);
      const after = { local: `The login stays in ${v.harness} on ${a.device}.`, box: "The login is deleted from your cloud box.", key: "The API key is deleted.", metered: "Nothing more is bought on it." }[a.where];
      return ui.consequence({ text: `${after}${n ? ` Its ${ui.plural(n, "open thread")} take their next turn on the next account in your order.` : ""}`, button: "Remove", act: "agents-remove", data: { id: a.id } });
    },
  });
  VC.on("agents-remove", (el) => {
    const s = VC.state;
    const a = account(s, el.dataset.id);
    s.ui.dialog = null;
    if (!a || working(s, a).length) return;
    s.accounts = s.accounts.filter((x) => x.id !== a.id);
    s.failover.order = s.failover.order.filter((id) => id !== a.id);
    s.inbox.filter((i) => !i.done && i.kind === "switch" && (i.from === a.id || i.to === a.id)).forEach((i) => settleAsk(s, i));
    const heir = ordered(s).find((x) => !full(x)) || ordered(s)[0];
    threads(s, (t) => t.account === a.id).forEach(({ c, t }) => { sign(c, t, a.vendor); if (heir) t.account = heir.id; });
    VC.toast(`Removed ${a.label}`);
  });

  VC.dialog("agents-forget", {
    get title() { const b = VC.state.bridges.find((x) => x.id === VC.state.ui.dialogArg); return b ? `Forget ${b.name}` : "Forget this computer"; },
    render: (s) => {
      const b = s.bridges.find((x) => x.id === s.ui.dialogArg);
      if (!b) return "";
      const here = s.accounts.filter((a) => a.where === "local" && a.device === b.name);
      return ui.consequence({ text: here.length ? `${here.map((a) => a.label).join(" and ")} cannot work until it is paired again. The logins stay on it.` : "It is paired again with its device code.", button: "Forget", act: "agents-forget", data: { id: b.id } });
    },
  });
  VC.on("agents-forget", (el) => {
    const s = VC.state;
    const b = s.bridges.find((x) => x.id === el.dataset.id);
    s.bridges = s.bridges.filter((x) => x !== b);
    s.ui.dialog = null;
    VC.toast(`Forgot ${b.name}`);
  });

  VC.on("agents-move", (el) => {
    const s = VC.state;
    const list = ordered(s).map((a) => a.id);
    const i = list.indexOf(el.dataset.id);
    const j = i + Number(el.dataset.dir);
    if (i < 0 || j < 0 || j >= list.length) return;
    const order = s.failover.order;
    const [from, to] = [order.indexOf(list[i]), order.indexOf(list[j])];
    [order[from], order[to]] = [order[to], order[from]];
  });

  /* The turn in flight finishes where it is; every thread working on the full account takes its next turn on the new one, and says why. */
  const move = (s, from, to) => {
    const v = s.vendors[to.vendor];
    const list = working(s, from);
    list.forEach(({ c, t }) => {
      sign(c, t, from.vendor);
      c.messages[t.id].push({ from: "system", text: `${from.label} hit its limit. That turn finished there; ${to.label} takes the next one.` });
      t.account = to.id;
      delete t.waitFor;
      c.activity.filter((x) => x.thread === t.id && x.kind === "agent").forEach((x) => Object.assign(x, { label: v.harness, where: subscription(to) || !t.container ? to.device : t.container }, x.detail === ASKED ? { state: "run", detail: "" } : {}));
    });
    if (VC.syncChat) s.projects.forEach((p) => VC.syncChat(p));
    s.failover.lastSwitch = { from: from.id, to: to.id, thread: list.length === 1 ? list[0].t.title : null, count: list.length, minutesAgo: 0 };
    VC.toast(`${from.label} is full. ${list.length === 1 ? `“${list[0].t.title}” moves to ${to.label}` : list.length ? `${list.length} threads move to ${to.label}` : `New threads start on ${to.label}`}`);
  };

  /* A move to a second account of one vendor is asked where every ask waits: Waiting on you, the person's channels, and the thread's strip. */
  const askSwitch = (s, from, to) => {
    const list = working(s, from);
    const at = list[0];
    const id = `switch-${to.id}`;
    s.inbox.unshift({ id, project: at ? at.p.id : null, thread: at ? at.t.id : null, kind: "switch", from: from.id, to: to.id, title: `${at ? `${at.t.title}: ` : ""}${from.label} is full. Switch to ${to.label}?`, detail: `${from.label} hit its limit`, done: false, minutesAgo: 0,
      actions: [{ label: "Switch", act: "agents-ask-yes", data: { id } }, { label: "Skip", act: "agents-ask-skip", data: { id } }] });
    list.forEach(({ c, t }) => c.activity.filter((x) => x.thread === t.id && x.kind === "agent").forEach((x) => Object.assign(x, { state: "wait", detail: ASKED })));
    if (at) at.p.waiting += 1;
    if (VC.syncChat) s.projects.forEach((p) => VC.syncChat(p));
    const next = VC.nextAccount && VC.nextAccount(s);
    VC.toast(`${from.label} is full. Switch to ${to.label}? It's in Waiting on you${list.length ? "" : next ? `; new work goes to ${next.label} meanwhile` : "; new work waits meanwhile"}`);
  };
  const settleAsk = (s, item) => {
    item.done = true;
    const p = s.projects.find((x) => x.id === item.project);
    if (p) p.waiting = Math.max(0, p.waiting - 1);
  };

  const hopFrom = (s, from, start) => {
    const order = s.failover.order;
    const at = order.findIndex((id, i) => i >= start && account(s, id).owner === from.owner && !full(account(s, id)) && !asleep(s, account(s, id)));
    const to = at >= 0 && account(s, order[at]);
    if (to && asksFirst(s, to)) { askSwitch(s, from, to); return; }
    if (to) { move(s, from, to); return; }
    const wait = soonest(s);
    const list = working(s, from);
    list.forEach(({ c, t }) => {
      (c.messages[t.id] ||= []).push(wait ? { from: "agent", text: "Every account is at its limit.", card: { kind: "limit", account: wait.a.id } } : { from: "agent", text: "Every account is at its limit. This thread waits for a reset." });
      c.activity.filter((x) => x.thread === t.id && x.kind === "agent").forEach((x) => Object.assign(x, { state: "wait", detail: "waiting for a reset" }));
      if (wait) t.waitFor = wait.a.id;
    });
    if (VC.syncChat) s.projects.forEach((p) => VC.syncChat(p));
    s.failover.lastSwitch = null;
    VC.toast(`Nothing has room${list.length === 1 ? `. “${list[0].t.title}” waits` : list.length ? `. ${list.length} threads wait` : ": new work waits"}${wait ? ` ${ui.until(wait.a.windows[wait.i].resetsMin)}` : ""} for the reset`);
  };

  VC.on("agents-simulate", () => {
    const s = VC.state;
    if (s.inbox.some((i) => !i.done && i.kind === "switch")) { s.ui.drawer = "inbox"; return; }
    const from = ordered(s).find((a) => !full(a));
    if (!from) { VC.toast("Every account is already at its limit"); return; }
    if (from.windows.length) from.windows[0].used = 1;
    else if (from.capCents != null) from.spentCents = from.capCents;
    else from.limitHit = true;
    hopFrom(s, from, s.failover.order.indexOf(from.id) + 1);
  });

  const answer = (el, yes) => {
    const s = VC.state;
    const item = s.inbox.find((i) => i.id === el.dataset.id && !i.done);
    if (!item) return;
    settleAsk(s, item);
    const from = account(s, item.from);
    const to = account(s, item.to);
    if (!from || !to) return;
    if (yes) move(s, from, to);
    else hopFrom(s, from, s.failover.order.indexOf(to.id) + 1);
  };
  VC.skipTo = (s, item) => {
    const to = account(s, item.to);
    const order = s.failover.order;
    const at = to ? order.findIndex((id, i) => i > order.indexOf(to.id) && account(s, id).owner === to.owner && !full(account(s, id))) : -1;
    const wait = soonest(s);
    return at >= 0 ? { next: account(s, order[at]) } : { wait: wait && wait.a.windows[wait.i].resetsMin };
  };
  VC.on("agents-ask-yes", (el) => answer(el, true));
  VC.on("agents-ask-skip", (el) => answer(el, false));

  /* A computer that sleeps takes its agents with it: each thread it drives stalls until it wakes or the work continues in the cloud. */
  VC.on("agents-sleep", (el) => {
    const s = VC.state;
    const b = s.bridges.find((x) => x.id === el.dataset.id);
    if (!b) return;
    Object.assign(b, { lastSeenMin: b.online && el.dataset.quiet ? QUIET_MIN : 0, online: !b.online });
    stall(s, b);
    VC.toast(b.online ? `${b.name} is awake` : b.lastSeenMin >= QUIET_MIN ? `${b.name} went quiet` : `${b.name} is not responding`);
  });
  const stall = (s, b) => {
    const quiet = !b.online && b.lastSeenMin >= QUIET_MIN;
    s.projects.map((p) => VC.records(p.id)).forEach((c) => c.activity.filter((x) => !x.parent && x.where === b.name).forEach((x) => {
      if (quiet && x.state === "run") Object.assign(x, { state: "wait", detail: `${b.name} asleep`, stalled: true });
      if (!quiet && x.stalled) { Object.assign(x, { state: "run", detail: "" }); delete x.stalled; }
    }));
    if (VC.syncChat) s.projects.forEach((p) => VC.syncChat(p));
  };

  VC.tick((s) => {
    s.bridges.filter((b) => !b.online).forEach((b) => {
      const was = b.lastSeenMin;
      b.lastSeenMin += 1 / 60;
      if (was < QUIET_MIN && b.lastSeenMin >= QUIET_MIN) { stall(s, b); VC.render(); }
    });
    s.accounts.forEach((a) => a.windows.forEach((w, i) => {
      w.resetsMin -= 1 / 60;
      if (w.resetsMin <= 0) { w.used = 0; w.resetsMin = LENGTH[w.name] || 300; }
      VC.setText(`reset-${a.id}-${i}`, ui.until(w.resetsMin));
    }));
    if (s.failover.lastSwitch) s.failover.lastSwitch.minutesAgo += 1 / 60;
  });
})();
