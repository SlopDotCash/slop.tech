(() => {
  const { ui, esc } = VC;
  VC.css(`
.prefs > section { display: flex; flex-direction: column; gap: 0.75rem; scroll-margin-top: 1rem; }
.prefs > section + section { margin-top: 1.5rem; }
.prefs .list > div { min-height: 3.25rem; }
.prefs .list > .prefs-sub { min-height: 2.75rem; }
.prefs .list > .prefs-label { min-height: 0; padding-block: 0.75rem 0.25rem; }
.prefs-group { display: flex; flex-direction: column; gap: 0.375rem; }
.prefs-sub { padding-left: 2.5rem !important; }
.prefs-add { margin-left: -0.5rem; }
.prefs-qr { width: 9.5rem; height: 9.5rem; flex: none; color: #000; background: #fff; border-radius: 0.5rem; }
.prefs-always { flex: none; }
.prefs-code { font: 500 1.75rem/1.1 var(--mono); letter-spacing: 0.08em; }
.prefs-spend { width: 4.5rem; }
.prefs > .prefs-leave { margin-top: 1rem; }
.prefs-goes { display: flex; flex-direction: column; gap: 0.25rem; padding-left: 1rem; list-style: disc; }
`);

  Object.assign(VC_SEED.ui, { spendDraft: String(VC_SEED.prefs.approve.spendCents / 100), passkeyName: "", deleteDraft: "" });
  Object.assign(VC_SEED.prefs, {
    pairCode: "K7M-4QD",
    urgent: { wallet: true, cap: true, approval: true, question: false },
    sessions: [
      { id: "s1", device: "MacBook Pro", app: "Chrome", lastMin: 0, here: true },
      { id: "s2", device: "iPhone", app: "slop.tech", lastMin: 38 },
      { id: "s4", device: "iPad", app: "Safari", lastMin: 5200 },
    ],
  });

  const SECTIONS = [["notifications", "Notifications"], ["approvals", "Approvals"], ["sign-in", "Sign-in"], ["appearance", "Appearance"]];
  const HOURS = Array.from({ length: 24 }, (_, h) => `${String(h).padStart(2, "0")}:00`);
  const URGENT = [["cap", "Spending alerts"], ["wallet", "Wallet warnings"], ["approval", "An approval is waiting"], ["question", "A question is waiting"]];
  const ASK = [["desktop", "Desktop releases"], ["deletes", "Deletions"], ["secrets", "Secret changes"]];
  const NEXT_PHONES = ["Pixel 9", "iPad", "Galaxy S25"];

  const funds = (s) => [{ org: s.org, team: s.team }, ...(s.orgs || [])].some((o) => !o.org.deleted && (o.team || []).some((m) => m.email === s.me.email && !m.pending && ["Owner", "Billing"].includes(m.role)));
  const channel = (s, id) => s.prefs.channels.find((c) => c.id === id);
  const linked = (s, c) => (c.id === "push" ? s.prefs.phones.length > 0 : c.id === "telegram" ? !!s.prefs.telegram : true);
  /* The organizations the person is the last owner of: their own open one and any they keep. */
  const owned = (s) => [{ org: s.org, team: s.team }, ...(s.orgs || [])].filter((o) => !o.org.deleted).filter((o) => {
    const owners = (o.team || []).filter((m) => m.role === "Owner" && !m.pending);
    return owners.length === 1 && owners[0].email === s.me.email;
  }).map((o) => ({ name: o.org.name, solo: (o.team || []).filter((m) => !m.pending).length === 1 }));

  const leavable = (s) => {
    const seated = s.team.filter((m) => !m.pending);
    const me = seated.find((m) => m.email === s.me.email);
    return !!me && !(me.role === "Owner" && seated.filter((m) => m.role === "Owner").length === 1);
  };

  const qr = (text) => {
    const n = 21;
    let seed = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
    const next = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
    const corners = [[0, 0], [n - 7, 0], [0, n - 7]];
    const inCorner = (x, y) => corners.some(([cx, cy]) => x >= cx - 1 && x <= cx + 7 && y >= cy - 1 && y <= cy + 7);
    let cells = "";
    for (let y = 0; y < n; y += 1) for (let x = 0; x < n; x += 1) if (next() < 0.48 && !inCorner(x, y)) cells += `M${x} ${y}h1v1h-1z`;
    const finders = corners.map(([x, y]) => `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5zM${x + 2} ${y + 2}h3v3h-3z`).join("");
    return `<svg class="prefs-qr" viewBox="-4 -4 ${n + 8} ${n + 8}" role="img" aria-label="Pairing code ${esc(text)} to scan"><path fill="currentColor" fill-rule="evenodd" d="${finders}${cells}"/></svg>`;
  };

  const toggle = (path, on, label, extra = "") => `<input type="checkbox" class="switch" data-model="${path}" aria-label="${esc(label)}"${on ? " checked" : ""}${extra}>`;
  const hour = (id, path, value, label) => `<label><span class="sr">${label}</span><select class="select num" id="${id}" data-model="${path}" style="width:auto">${HOURS.map((h) => `<option${h === value ? " selected" : ""}>${h}</option>`).join("")}</select></label>`;

  const notifications = (s) => {
    const q = s.prefs.quiet;
    const rows = s.prefs.channels.map((c, i) => {
      const ok = linked(s, c);
      const detail = c.id === "telegram" ? s.prefs.telegram : c.id === "email" ? s.me.email : "";
      const control = ok ? toggle(`prefs.channels.${i}.on`, c.on, `Send to ${c.name}`) : ui.btn(c.id === "push" ? "Add a phone" : "Connect", "open-dialog", { size: "sm", data: { name: c.id === "push" ? "pair-phone" : "connect-telegram" } });
      const phones = c.id === "push" ? s.prefs.phones.map((p, n) => `<div class="prefs-sub small"><span class="grow clip">${esc(p.name)}</span>${ui.btn("", "unpair-phone", { kind: "ghost icon sm", icon: "x", label: `Remove ${p.name}`, data: { i: n } })}</div>`).join("") : "";
      const more = c.id === "push" && ok ? `<div class="prefs-sub small">${ui.btn("Add a phone", "open-dialog", { kind: "ghost prefs-add", size: "sm", icon: "plus", data: { name: "pair-phone" } })}</div>` : "";
      return `<div><div class="stack tight grow"><span>${esc(c.name)}</span>${detail ? `<span class="small quiet clip">${esc(detail)}</span>` : ""}</div>${control}</div>${phones}${more}`;
    }).join("");
    return `<div class="card flush list" aria-label="Channels">${rows}</div>
      <div class="card flush list" aria-label="Quiet hours">
        <div class="wrap"><label class="row grow" for="prefs-quiet">Quiet hours</label>
          ${q.on ? `<span class="row tight">${hour("prefs-quiet-from", "prefs.quiet.from", q.from, "Quiet from")}<span class="quiet">to</span>${hour("prefs-quiet-to", "prefs.quiet.to", q.to, "Quiet until")}</span>` : ""}
          ${toggle("prefs.quiet.on", q.on, "Quiet hours", ' id="prefs-quiet"')}</div>
        ${q.on ? `<div class="small quiet prefs-label">Send during quiet hours</div>${URGENT.filter(([id]) => funds(s) || !["cap", "wallet"].includes(id)).map(([id, label]) => `<div class="prefs-sub"><span class="grow">${label}</span>${toggle(`prefs.urgent.${id}`, s.prefs.urgent[id], `${label}, send during quiet hours`)}</div>`).join("")}` : ""}
      </div>`;
  };

  const locked = (id) => ["deletes", "secrets"].includes(id) && !["Owner", "Admin"].includes(VC.role());
  const approvals = (s) => {
    const a = s.prefs.approve;
    const choices = `<div class="card flush list" aria-label="Prototype preferences">
      ${ASK.map(([id, label]) => `<div><span class="grow">${label}</span>${locked(id) ? `<span class="row tight small quiet nowrap prefs-always">${ui.icon("lock", 14)}Always</span>` : `<input type="checkbox" class="switch" data-story='spec/approvals/index.md, "Story: Step up for anything risky"' data-quint="requireApproval" data-act="prefs-ask" data-id="${id}" aria-label="Ask first for ${label.toLowerCase()}"${a[id] === "auto" ? "" : " checked"}>`}</div>`).join("")}
      <form data-submit="save-spend" data-story='spec/approvals/index.md, "Story: Step up for anything risky"' data-quint="setSpendLimit"><label class="grow" for="prefs-spend">Preferred approval threshold (USD)</label><span class="row tight"><span class="quiet">$</span><input class="input num prefs-spend" id="prefs-spend" inputmode="decimal" data-model="ui.spendDraft" value="${esc(s.ui.spendDraft)}"></span></form>
    </div>`;
    return `<p class="small">Production deploys, database restores and store submissions always need approval.</p>
      ${!s.org.deleted && VC.may("caps") ? `<a class="link small" href="#usage" data-go="usage">Manage spending caps in Billing</a>` : ""}
      ${ui.disclosure("prefs-advisory", "Personal preferences · demo only", choices)}`;
  };

  const signInStory = 'spec/identity/index.md, "Story: Sign in and stay signed in"';
  const thisSession = (s) => s.prefs.sessions.find((x) => x.here)?.id;
  const needsProof = (s) => {
    const proof = s.ui.passkeyProof;
    return s.prefs.passkeys.length > 0 && (!proof || proof.person !== s.me.email || proof.session !== thisSession(s) || Date.now() > proof.until);
  };
  VC.accountSignIn = (s) => `<p class="small quiet">Signed in as ${esc(s.me.email)}</p>
    <div class="prefs-group"><span class="field-label">Passkeys</span><div class="card flush list" aria-label="Passkeys">
      ${s.prefs.passkeys.map((p, i) => `<div><span class="grow clip">${esc(p.name)}</span>${s.prefs.passkeys.length > 1 ? ui.btn("Remove", "ask-remove-passkey", { kind: "ghost", size: "sm", label: `Remove passkey ${p.name}`, disabled: needsProof(s), data: { i, story: signInStory, quint: "removePasskey" } }) : ""}</div>`).join("")}
      <div>${needsProof(s) ? ui.btn("Verify with a passkey", "verify-passkey", { kind: "ghost prefs-add", size: "sm", icon: "key" }) : ui.btn("Add a passkey", "open-passkey", { kind: "ghost prefs-add", size: "sm", icon: "plus", data: { story: signInStory, quint: "addPasskey" } })}</div>
    </div></div>
    <div class="prefs-group"><span class="field-label">Signed in</span><div class="card flush list" aria-label="Signed in">
      ${s.prefs.sessions.map((x) => `<div><div class="stack tight grow"><span class="clip">${esc(x.device)}</span><span class="small quiet clip">${esc(x.app)}${x.here ? " · This device" : ` · ${ui.ago(x.lastMin)}`}</span></div>${ui.btn("Sign out", "sign-out", { kind: "ghost", size: "sm", label: `Sign out ${x.app} on ${x.device}`, data: { id: x.id } })}</div>`).join("")}
    </div></div>
    ${s.prefs.sessions.length > 1 ? `<div>${ui.btn("Sign out other devices", "sign-out-others")}</div>` : ""}`;

  const appearance = (s) => {
    const theme = s.prefs.theme || "system";
    return `<div class="card flush list"><div><span class="grow">Theme</span><div class="seg" role="group" aria-label="Theme">${[["system", "System"], ["light", "Light"], ["dark", "Dark"]].map(([v, l]) => `<button type="button" data-act="set-theme" data-value="${v}" aria-pressed="${theme === v}">${l}</button>`).join("")}</div></div></div>`;
  };

  const BODY = { notifications, approvals, "sign-in": VC.accountSignIn, appearance };
  VC.screen("prefs", {
    shell: "app", title: "Your account",
    enter: (s, r) => { s.ui.reveal = BODY[r.seg] ? `prefs-${r.seg}` : null; },
    render: (s) => `<div class="page narrow prefs">
        ${SECTIONS.map(([id, label]) => `<section id="prefs-${id}" aria-labelledby="prefs-${id}-h"><h2 id="prefs-${id}-h">${label}</h2>${BODY[id](s)}</section>`).join("")}
        <section class="prefs-leave" aria-label="Leave or delete"><div class="row wrap">${leavable(s) ? ui.btn(`Leave ${s.org.name}`, "ask-remove", { kind: "ghost danger", data: { email: s.me.email } }) : ""}${ui.btn("Preview account deletion", "open-delete", { kind: "ghost danger", icon: "trash" })}</div><p class="small quiet">Account deletion is unavailable. You can sign out of other devices, revoke agent access and transfer sole ownership before leaving a workspace.</p></section>
      </div>`,
  });

  VC.on("prefs-ask", (el) => {
    if (locked(el.dataset.id)) return;
    const a = VC.state.prefs.approve;
    a[el.dataset.id] = a[el.dataset.id] === "auto" ? "ask" : "auto";
  });

  VC.dialog("pair-phone", {
    title: "Add a phone",
    render: (s) => `<div class="row loose wrap" style="justify-content:center">${qr(s.prefs.pairCode)}
        <div class="stack grow" style="flex-basis:15rem"><span class="small quiet">Scan it, or open</span>${ui.cmd("slop.tech/pair", "Copy link")}<span class="prefs-code">${esc(s.prefs.pairCode)}</span>
          <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("I scanned it", "pair-phone", { kind: "primary" })}</div></div>
      </div>`,
  });
  VC.on("pair-phone", () => {
    const s = VC.state;
    const name = NEXT_PHONES[(s.prefs.phones.length + 2) % 3];
    s.prefs.phones.push({ name, pairedDays: 0 });
    channel(s, "push").on = true;
    s.ui.dialog = null;
    VC.toast(`${name} added`);
  });
  VC.on("unpair-phone", (el) => {
    const s = VC.state;
    const [gone] = s.prefs.phones.splice(Number(el.dataset.i), 1);
    if (!s.prefs.phones.length) channel(s, "push").on = false;
    VC.toast(`${gone.name} removed`);
  });

  VC.dialog("connect-telegram", {
    title: "Connect Telegram",
    render: () => `<div class="stack loose"><span>Send this to @SlopTechBot</span>${ui.cmd("/start 4821-KQ")}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("I sent it", "connect-telegram", { kind: "primary" })}</div></div>`,
  });
  VC.on("connect-telegram", () => {
    const s = VC.state;
    s.prefs.telegram = `@${s.me.name.toLowerCase().replace(/\s+/g, "_")}`;
    channel(s, "telegram").on = true;
    s.ui.dialog = null;
    VC.toast(`Telegram connected as ${s.prefs.telegram}`);
  });

  VC.on("save-spend", () => {
    const s = VC.state;
    const amount = Math.round(parseFloat(s.ui.spendDraft) * 100);
    if (!(amount >= 0)) { s.ui.spendDraft = String(s.prefs.approve.spendCents / 100); VC.toast("Enter an amount in dollars"); return; }
    s.ui.spendDraft = String(amount / 100);
    if (amount === s.prefs.approve.spendCents) return;
    s.prefs.approve.spendCents = amount;
    VC.toast(`Spend over ${ui.usd(amount, amount % 100 ? 2 : 0)} asks first`);
  });
  document.addEventListener("change", (ev) => {
    if (ev.target.id !== "prefs-spend") return;
    VC.act("save-spend");
    VC.render();
  });

  VC.on("verify-passkey", () => {
    const s = VC.state;
    const session = thisSession(s);
    if (!s.me.signedIn || !session || !s.prefs.passkeys.length) return;
    s.ui.passkeyProof = { person: s.me.email, session, until: Date.now() + 5 * 60_000 };
    VC.toast("Passkey verified");
  });
  VC.tick((s) => {
    if (!s.ui.passkeyProof || !needsProof(s)) return;
    s.ui.passkeyProof = null;
    if (["add-passkey", "remove-passkey"].includes(s.ui.dialog)) s.ui.dialog = null;
    if (VC.current() === "prefs") VC.render();
  });
  VC.on("open-passkey", () => { VC.state.ui.passkeyName = ""; VC.state.ui.dialog = "add-passkey"; });
  VC.dialog("add-passkey", {
    title: "Add a passkey",
    render: (s) => `<form class="stack loose" data-submit="add-passkey">
        <label class="field"><span>Name</span><input class="input" id="prefs-passkey-name" data-model="ui.passkeyName" value="${esc(s.ui.passkeyName)}" placeholder="Chrome on MacBook Pro"></label>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}<button type="submit" class="btn primary" data-story='${signInStory}' data-quint="addPasskey">${ui.icon("key")}<span>Create passkey</span></button></div>
      </form>`,
  });
  VC.on("add-passkey", () => {
    const s = VC.state;
    if (!s.me.signedIn || needsProof(s)) return;
    const name = s.ui.passkeyName.trim() || "Chrome on MacBook Pro";
    s.prefs.passkeys.push({ name, addedDays: 0 });
    s.ui.dialog = null;
    VC.toast(`Passkey added: ${name}`);
  });
  VC.on("ask-remove-passkey", (el) => {
    const s = VC.state;
    const key = s.prefs.passkeys[Number(el.dataset.i)];
    if (!key || needsProof(s) || s.prefs.passkeys.length < 2) return;
    s.ui.dialog = "remove-passkey";
    s.ui.dialogArg = key;
  });
  VC.dialog("remove-passkey", {
    get title() { return `Remove ${VC.state.ui.dialogArg.name}?`; },
    render: () => ui.consequence({ text: "It can no longer sign in or approve.", button: "Remove passkey", act: "remove-passkey", data: { story: signInStory, quint: "removePasskey" } }),
  });
  VC.on("remove-passkey", () => {
    const s = VC.state;
    const key = s.ui.dialogArg;
    s.ui.dialog = null;
    if (!s.me.signedIn || needsProof(s) || s.prefs.passkeys.length < 2 || !s.prefs.passkeys.includes(key)) return;
    s.prefs.passkeys = s.prefs.passkeys.filter((p) => p !== key);
    VC.toast(`Removed ${key.name}`);
  });

  VC.on("sign-out", (el) => {
    const s = VC.state;
    const x = s.prefs.sessions.find((y) => y.id === el.dataset.id);
    if (x.here) { VC.toast("Signed out"); VC.signOut(); return; }
    s.prefs.sessions = s.prefs.sessions.filter((y) => y !== x);
    VC.toast(`Signed out ${x.app} on ${x.device}`);
  });
  VC.on("sign-out-others", () => {
    const s = VC.state;
    const n = s.prefs.sessions.length - 1;
    s.prefs.sessions = s.prefs.sessions.filter((x) => x.here);
    VC.toast(`Signed out ${ui.plural(n, "other device")}`);
  });

  VC.on("open-delete", () => { VC.state.ui.deleteDraft = ""; VC.state.ui.dialog = "delete-account"; });
  VC.dialog("delete-account", {
    title: "Delete my account · prototype only",
    render: (s) => {
      const blocked = owned(s).filter((o) => !o.solo);
      const closes = owned(s).filter((o) => o.solo).map((o) => o.name);
      if (blocked.length) {
        return `<div class="stack loose"><p>${blocked.length === 1 ? `${esc(blocked[0].name)} needs another owner first.` : "These organizations need another owner first."}</p>
          <div class="card flush list">${owned(s).map((o) => `<div><span class="stack tight grow"><strong class="clip">${esc(o.name)}</strong><span class="small quiet">${o.solo ? "Only you · closes with your account" : "You are the only owner"}</span></span>${o.solo ? "" : ui.btn("Make someone else an owner", "prefs-owner-fix", { size: "sm", data: { name: o.name } })}</div>`).join("")}</div>
          <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}</div></div>`;
      }
      const ok = s.ui.deleteDraft.trim().toLowerCase() === s.me.email.toLowerCase();
      const paired = s.bridges.filter((b) => b.owner === s.me.email).length;
      return `<form class="stack loose" data-submit="delete-account">
        <ul class="prefs-goes"><li>${ui.plural(s.prefs.passkeys.length, "passkey")}</li><li>${ui.plural(s.prefs.sessions.length, "signed-in device")}</li>${VC.loginList(s, s.me) ? `<li>${VC.loginList(s, s.me)}</li>` : ""}<li>${ui.plural(paired, "paired computer")}</li><li>${ui.plural(1 + (s.orgs || []).length, "membership")}</li>${closes.map((name) => `<li>${esc(name)}, closed; deleted for good in 30 days</li>`).join("")}</ul>
        ${paired ? `<p class="small quiet">Logins on your own computers stay there for you to remove.</p>` : ""}
        <label class="field"><span>Type ${esc(s.me.email)}</span><input class="input" id="prefs-delete" data-model="ui.deleteDraft" data-model-live value="${esc(s.ui.deleteDraft)}" autocomplete="off" spellcheck="false"></label>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ok ? `<button type="submit" class="btn destructive" data-story='spec/identity/index.md, "Story: Delete my account"' data-quint="deleteAccount">${closes.length ? `Close ${closes.map(esc).join(" and ")} and delete my account` : "Delete my account"}</button>` : ""}</div>
      </form>`;
    },
  });
  VC.on("prefs-owner-fix", (el) => {
    const s = VC.state;
    if (el.dataset.name !== s.org.name) VC.switchOrg(el.dataset.name);
    VC.go("team/members");
  });
  VC.on("delete-account", (el) => {
    const s = VC.state;
    if (s.ui.deleteDraft.trim().toLowerCase() !== s.me.email.toLowerCase() || owned(s).some((o) => !o.solo)) return;
    const closes = owned(s).map((o) => o.name);
    const title = closes.length ? `Close ${closes.join(" and ")} and delete your account` : "Delete your account";
    if (VC.ask("deletes", "delete-account", el.dataset, { title, verb: "Delete my account" })) return;
    if (closes.includes(s.org.name)) VC.halt(s, "Stopped: organization closed");
    [s, ...(s.orgs || [])].filter((o) => closes.includes(o.org.name)).forEach((o) => {
      o.inbox.forEach((i) => { i.done = true; });
      o.deleted.push(...o.projects.map((p) => ({ ...p, running: 0, waiting: 0, daysLeft: 30 })));
      o.projects = [];
      o.org.deleted = { daysLeft: 30 };
    });
    [s, ...(s.orgs || [])].filter((o) => (o.team || []).some((m) => m.email === s.me.email)).forEach((o) => {
      (o.audit ||= []).unshift({ icon: "team", what: `Deleted the account ${s.me.email}`, by: s.me.name, channel: "web", ...VC.activityStamp() });
      o.team = o.team.filter((m) => m.email !== s.me.email);
    });
    s.ui.dialog = null;
    VC.toast("Prototype account deleted");
    VC.signOut();
  });
})();
