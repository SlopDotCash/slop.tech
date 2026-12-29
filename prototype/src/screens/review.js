(() => {
  const { ui, esc } = VC;
  const R = VC.review;
  VC.css(`
.review-page { max-width: 72rem; min-height: 100%; margin-inline: auto; display: flex; flex-direction: column; gap: 1.5rem; padding-block: 1.25rem 2.5rem; padding-left: max(16px, env(safe-area-inset-left, 0px)); padding-right: max(16px, env(safe-area-inset-right, 0px)); }
.review-builder { display: flex; align-items: center; gap: 1rem; padding: 0.5rem max(16px, env(safe-area-inset-left, 0px)); background: var(--muted); border-bottom: 1px solid var(--border); }
.review-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0.75rem 1rem; }
.review-page .seg { align-self: flex-start; }
.review-head h1 { font-size: 1.125rem; }
.review-ended { margin: auto; display: flex; flex-direction: column; align-items: center; gap: 0.75rem; color: var(--muted-foreground); }
.review-ended h1 { color: var(--foreground); }
.review-drop { position: absolute; inset: 0; border: 0; background: none; cursor: crosshair; }
.review-drop:focus-visible { outline-offset: -4px; }
.review-new { outline: 2px solid var(--foreground); outline-offset: 2px; pointer-events: none; z-index: 1; }
.review-since { display: flex; flex-wrap: wrap; align-items: center; gap: 0.25rem 0.5rem; font-size: 0.8125rem; }
.review-since .pin { position: static; margin: 0; width: 1.25rem; height: 1.25rem; line-height: 1.25rem; font-size: 0.625rem; box-shadow: none; }
.review-name .input { max-width: 12rem; }
.review-reply { display: flex; flex-wrap: wrap; gap: 0.5rem; }
.review-reply .input { flex: 1 1 8rem; }
@media (max-width: 479px) { .review-head > div:last-child { width: 100%; } .review-name .input { max-width: none; flex: 1 1 8rem; } }
`);

  const me = (s) => (s.ui.reviewerId ? s.design.reviewers.find((r) => r.id === s.ui.reviewerId) : null);
  const notify = (s, title, pin = 0) => s.notices.unshift({ project: s.here, title, pin, minutesAgo: 0 });
  const newest = (s) => s.design.versions[0];
  const locks = new WeakMap();
  R.protected = (share) => locks.has(share);
  R.toggle = (share, password) => {
    share.on = !share.on;
    locks.delete(share);
    if (!share.on) return;
    share.url = `review.slop.tech/r/${crypto.randomUUID()}`;
    if (password) locks.set(share, { matches: (value) => password === value, attempts: 0, retryAt: 0 });
  };
  const linkOpens = (s) => {
    const { share } = s.design;
    const { name, segs } = VC.route();
    return name === "review" && share.on && !share.expired && !!newest(s) &&
      (!segs.length || (segs.length === 1 && share.url === `review.slop.tech/r/${segs[0]}`));
  };
  const scopeOf = (s) => [s.org.slug, s.here, s.design.share.url, newest(s).n, s.ui.reviewVisitor].join(":");
  const admitted = (s) => !R.protected(s.design.share) ||
    (s.ui.reviewAccess?.scope === scopeOf(s) && s.ui.reviewAccess.until > Date.now());
  const writable = (s) => {
    if (s.ui.reviewAccess?.expireOnSubmit) s.ui.reviewAccess.until = 0;
    return linkOpens(s) && admitted(s) && !previewing(s);
  };
  const visit = (s) => {
    if (previewing(s)) return;
    s.design.share.views += 1;
    s.ui.pin = null;
    s.ui.reviewPinning = false;
    const who = me(s);
    s.ui.reviewSince = who ? R.seen(s, who) : null;
    if (who) Object.assign(who, { seenV: newest(s).n, lastSeenMin: 0 });
  };
  let passwordField;
  VC.afterRender(() => {
    const next = document.querySelector("#share-password, #review-password");
    if (next && next.id === passwordField?.id && next.dataset.scope === passwordField.dataset.scope) {
      next.value = passwordField.value;
      if (next.id === "share-password") next.dispatchEvent(new Event("input", { bubbles: true }));
    }
    passwordField = next;
  });
  const unlock = (s) => {
    const expired = s.ui.reviewAccess?.scope === scopeOf(s);
    return `<div class="review-page"><form class="review-ended" data-submit="review-unlock">
      <h1>${expired ? "Your session expired" : "Password required"}</h1>
      <label class="field"><span>Review password</span><input class="input" type="password" id="review-password" autocomplete="off" maxlength="128" data-scope="${esc(scopeOf(s))}" required></label>
      ${s.ui.reviewError ? `<p role="alert">${esc(s.ui.reviewError)}</p>` : ""}
      <button class="btn primary" type="submit" data-story='spec/review/index.md, "Story: Comment and approve as a client"' data-quint="openLink">Open review</button>
    </form></div>`;
  };
  VC.on("review-unlock", () => {
    const s = VC.state;
    const lock = locks.get(s.design.share);
    if (!lock || !linkOpens(s)) return;
    const now = Date.now();
    if (lock.retryAt > now) { s.ui.reviewError = "Too many attempts. Try again in a minute."; return; }
    const password = passwordField.value;
    passwordField.value = "";
    if (!lock.matches(password)) {
      if (++lock.attempts >= 5) { lock.retryAt = now + 60000; lock.attempts = 0; }
      s.ui.reviewError = "Incorrect password. Try again.";
      s.ui.focus = "review-password";
      return;
    }
    lock.attempts = 0;
    const scope = scopeOf(s);
    if (s.ui.reviewAccess?.scope !== scope) visit(s);
    Object.assign(s.ui, { reviewError: "", reviewAsk: null, reviewAccess: { scope, until: now + 15 * 60000 } });
  });
  const nameField = (s, id = "review-name") => (s.ui.reviewName ? "" : `<label class="sr" for="${id}">Your name</label><input class="input" id="${id}" data-model="ui.reviewNameDraft" value="${esc(s.ui.reviewNameDraft)}" placeholder="Your name" autocomplete="name"${s.ui.reviewNameNote === id ? ` aria-invalid="true" aria-describedby="${id}-note"` : ""}>${s.ui.reviewNameNote === id ? `<span class="small tone-fail" id="${id}-note" role="alert">Add your name first</span>` : ""}`);

  const named = (s, field = "review-name") => {
    if (me(s)) return me(s);
    const typed = s.ui.reviewNameDraft.trim();
    if (!typed) { s.ui.reviewNameNote = field; s.ui.focus = field; return null; }
    s.ui.reviewNameNote = null;
    const who = { id: `${VC.project().id}-r${s.design.reviewers.length + 1}`, name: typed, org: VC.project().client, lastSeenMin: 0, verdict: null, seenV: newest(s).n };
    s.design.reviewers.push(who);
    Object.assign(s.ui, { reviewerId: who.id, reviewName: who.name, reviewNameDraft: "", reviewEmailAsk: true });
    return who;
  };

  const previewing = (s) => !!(s.ui.previewing && s.me.signedIn);
  const verdict = (s, v) => {
    if (previewing(s)) return `<span class="small quiet">Clients comment and approve from the link</span>`;
    const mine = me(s) && me(s).verdict;
    if (mine) return `<div class="row small"><span class="row tight">${ui.dot(...R.MINE[mine])}<span>${mine === "approved" ? `You approved v${v.n}` : "You asked for changes"}</span></span>${ui.btn("Change my verdict", "review-change", { kind: "ghost", size: "sm" })}</div>`;
    const ask = s.ui.reviewAsk;
    if (ask && !me(s)) {
      return `<form class="row review-name" data-submit="review-verdict" data-value="${ask}">${nameField(s, "review-verdict-name")}
        <button type="submit" class="btn primary">${ask === "approved" ? `Approve v${v.n}` : "Ask for changes"}</button>${ui.btn("Cancel", "set", { kind: "ghost", data: { path: "ui.reviewAsk", value: "" } })}</form>`;
    }
    return `<div class="row" role="group" aria-label="Your verdict on version ${v.n}">${ui.btn(`Approve v${v.n}`, "review-verdict", { kind: "primary", icon: "check", data: { value: "approved" } })}${ui.btn("Ask for changes", "review-verdict", { data: { value: "changes" } })}</div>`;
  };

  const since = (s) => {
    const from = s.ui.reviewSince;
    if (from == null) return "";
    const versions = s.design.versions.filter((v) => v.n > from).reverse();
    if (!versions.length) return "";
    const fixed = s.design.comments.filter((c) => c.fixedIn > from);
    return `<div class="review-since" role="status"><span class="quiet">New since your last visit:</span><span class="num">${versions.map((v) => `v${v.n}`).join(", ")}</span>
      ${fixed.length ? `<span class="quiet">·</span>${fixed.map((c) => `<button type="button" class="plain link row tight" data-act="design-pin" data-n="${c.n}"><span>fixed comment</span><span class="pin done" aria-hidden="true">${c.n}</span><span class="sr">${c.n}</span></button>`).join("")}` : ""}</div>`;
  };

  const composer = (s, n) => `<form class="composer" data-submit="review-post">
      <div class="row top"><span class="pin design-n" aria-hidden="true">${n}</span><label class="sr" for="review-new">Comment ${n}</label>
        <textarea id="review-new" maxlength="4000" data-model="ui.reviewDraft" placeholder="What should change here?">${esc(s.ui.reviewDraft)}</textarea></div>
      ${s.ui.reviewName ? "" : `<div class="row">${nameField(s)}</div>`}
      <div class="row wrap end">${ui.btn(s.ui.reviewDrop ? "Remove pin" : s.ui.reviewPinning ? "Cancel pin" : "Pin on preview", "review-pin", { size: "sm" })}<button type="submit" class="btn primary sm" data-story='spec/review/index.md, "Story: Comment and approve as a client"' data-quint="comment"${s.ui.reviewPinning ? " disabled" : ""}>${ui.icon("send", 14)}<span>Post</span></button></div>
    </form>`;

  const email = (s) => {
    const who = me(s);
    if (!who) return "";
    if (who.email) return `<div class="stack small">
      <div class="row"><span>Version emails on</span>${ui.btn("Stop emailing me", "review-stop-email", { kind: "ghost", size: "sm" })}</div>
      ${who.versionEmail ? `<div class="card stack"><span>Example email · v${who.versionEmail.version} is ready</span><span>${ui.plural(who.versionEmail.resolved, "comment")} resolved</span><a href="#review-stop/${who.stopToken}">Stop version emails</a></div>` : ""}
    </div>`;
    return s.ui.reviewEmailAsk ? `<form class="card stack" data-submit="review-email">
      <label class="field"><span>Email me new versions (optional)</span><input class="input" type="email" id="review-email" data-model="ui.reviewEmailDraft" value="${esc(s.ui.reviewEmailDraft)}" autocomplete="email"></label>
      <div class="row end">${ui.btn("Not now", "set", { kind: "ghost", size: "sm", data: { path: "ui.reviewEmailAsk", value: "false" } })}<button type="submit" class="btn sm">Save</button></div></form>`
    : `<div><button type="button" class="plain link small" data-act="set" data-path="ui.reviewEmailAsk" data-value="true">Email me new versions</button></div>`;
  };

  const reply = (s) => `<form class="review-reply" data-submit="review-reply">${nameField(s, "review-reply-name")}<label class="sr" for="review-reply">Reply</label>
      <input class="input" id="review-reply" data-model="ui.reviewReply" value="${esc(s.ui.reviewReply)}" placeholder="Reply"><button type="submit" class="btn sm">Reply</button></form>`;

  VC.screen("review", {
    shell: "bare", title: "Review",
    enter: (s) => {
      s.ui.reviewVisitor ??= crypto.randomUUID();
      s.ui.reviewError = "";
      if (linkOpens(s) && admitted(s)) visit(s);
    },
    render: (s) => {
      const d = s.design;
      const p = VC.project();
      const v = newest(s);
      if (!linkOpens(s)) return `<div class="review-page"><div class="review-ended">${ui.icon("link", 28)}<h1>This link has ended</h1></div></div>`;
      if (!admitted(s)) return unlock(s);
      const list = R.commentsOn(s, v.n);
      const commenting = s.ui.reviewMode !== "try" && !previewing(s);
      const scope = scopeOf(s);
      if (s.ui.reviewScope !== scope) {
        const drafts = s.ui.reviewDrafts ||= {};
        if (s.ui.reviewScope) drafts[s.ui.reviewScope] = { reviewDraft: s.ui.reviewDraft, reviewDrop: s.ui.reviewDrop, reviewReply: s.ui.reviewReply };
        Object.assign(s.ui, { reviewScope: scope, reviewPinning: false, reviewDraft: "", reviewDrop: null, reviewReply: "" }, drafts[scope]);
      }
      if (!commenting) s.ui.reviewPinning = false;
      const drop = commenting ? s.ui.reviewDrop : null;
      const next = Math.max(0, ...d.comments.map((c) => c.n)) + 1;
      const who = me(s);
      const overlay = !commenting ? "" : s.ui.reviewPinning
        ? `<slop-studio class="review-drop" view="review-picker" data-inspection="${esc(scope)}"></slop-studio>`
        : `<button type="button" class="review-drop" data-act="review-drop" aria-label="Pin a comment on the prototype"></button>`;
      const put = (panel) => (commenting ? `${R.pins(s, v.n, panel)}${drop && drop.panel === panel ? `<span class="pin review-new" style="left:${drop.x}%;top:${drop.y}%">${next}</span>` : ""}` : "");
      const foot = (c) => (c.state === "resolved" || previewing(s) ? "" : reply(s));
      const builder = previewing(s);
      return `${builder ? `<div class="review-builder small"><span class="grow">You're previewing as a client</span><a href="#design" data-act="review-back">Back to Design</a></div>` : ""}<div class="review-page">
        <header class="review-head"><div class="row"><h1 class="clip">${esc(p.name)}</h1><span class="num quiet">v${v.n}</span></div>
          <div class="row wrap">${verdict(s, v)}${who ? `<button type="button" class="btn ghost icon" data-act="review-leave" title="Not ${esc(who.name.split(" ")[0])}? Change name" aria-label="${esc(who.name)}. Change name">${ui.avatar(who.name)}</button>` : ""}</div></header>
        ${since(s)}
        <div class="design-grid">
          <div class="stack">${ui.seg("ui.reviewMode", [["comment", "Comment"], ["try", "Try it"]], { label: "Mode" })}${VC.mock(s, v.n, overlay, put)}</div>
          <div class="design-side">
            ${commenting ? composer(s, next) : ""}
            ${previewing(s) ? "" : email(s)}
            ${R.groups(s, list, foot, { agent: false })}
          </div></div>
      </div>`;
    },
  });

  VC.on("review-back", () => { VC.state.ui.previewing = false; VC.go("design"); });
  VC.on("review-leave", () => { Object.assign(VC.state.ui, { reviewVisitor: crypto.randomUUID(), reviewAccess: null, reviewScope: null, reviewerId: null, reviewName: "", reviewNameDraft: "", reviewDrafts: {}, reviewDraft: "", reviewReply: "", reviewPinning: false, reviewDrop: null, reviewSince: null, reviewAsk: null, reviewEmailAsk: false, reviewEmailDraft: "" }); });

  VC.on("review-pin", () => {
    const u = VC.state.ui;
    if (u.reviewDrop || u.reviewPinning) Object.assign(u, { reviewDrop: null, reviewPinning: false, focus: "review-new" });
    else u.reviewPinning = true;
  });
  VC.on("review-drop", (el, ev) => {
    if (previewing(VC.state)) return;
    if (ev && !ev.detail) { VC.state.ui.reviewPinning = true; return; }
    const frame = document.querySelector(".review-drop");
    if (!frame) return;
    const box = frame.getBoundingClientRect();
    const [x, y] = ev ? [ev.clientX, ev.clientY] : [box.left + box.width * Number(el.dataset.x) / 100, box.top + box.height * Number(el.dataset.y) / 100];
    const drop = VC.pinAt(frame.parentElement, x, y);
    if (drop) Object.assign(VC.state.ui, { reviewDrop: drop, reviewPinning: false, pin: null, focus: "review-new" });
  });

  VC.on("review-post", () => {
    const s = VC.state;
    if (!writable(s)) return;
    const text = s.ui.reviewDraft.trim();
    const drop = s.ui.reviewDrop;
    if (!text || s.ui.reviewPinning) { s.ui.focus = "review-new"; return; }
    if (s.ui.offline) {
      s.ui.focus = "review-new";
      return VC.toast("Comment not sent. Reconnect and post again.");
    }
    const who = named(s);
    if (!who) return;
    const n = Math.max(0, ...s.design.comments.map((c) => c.n)) + 1;
    s.design.comments.push({ n, ...drop, by: who.name, text, state: "open", thread: null, minutesAgo: 0, v: newest(s).n, replies: [] });
    Object.assign(s.ui, { reviewDrop: null, reviewDraft: "", pin: n });
    R.spine(s);
    notify(s, `${who.name} commented on version ${newest(s).n}`, n);
    VC.toast(`Comment ${n} posted`);
  });

  VC.on("review-reply", () => {
    const s = VC.state;
    if (!writable(s)) return;
    const text = s.ui.reviewReply.trim();
    const c = s.design.comments.find((x) => x.n === s.ui.pin);
    if (!text || !c || c.v !== newest(s).n) return;
    const who = named(s, "review-reply-name");
    if (!who) return;
    c.replies.push({ by: who.name, text });
    notify(s, `${who.name} replied to comment ${c.n}`, c.n);
    s.ui.reviewReply = "";
    VC.toast("Reply posted");
  });

  VC.on("review-verdict", (el) => {
    const s = VC.state;
    if (!writable(s)) return;
    const value = el.dataset.value;
    if (!me(s) && !s.ui.reviewNameDraft.trim() && s.ui.reviewAsk !== value) { Object.assign(s.ui, { reviewAsk: value, focus: "review-verdict-name" }); return; }
    const who = named(s, "review-verdict-name");
    if (!who) return;
    const n = newest(s).n;
    Object.assign(who, { verdict: value, lastSeenMin: 0 });
    s.ui.reviewAsk = null;
    R.spine(s);
    notify(s, `${who.name} ${value === "approved" ? "approved" : "asked for changes to"} version ${n}`);
    VC.toast(value === "approved" ? `Approved v${n}` : `Asked for changes to v${n}`);
  });

  VC.on("review-change", () => {
    const s = VC.state;
    const who = me(s);
    if (!writable(s) || !who || !who.verdict) return;
    const value = who.verdict === "approved" ? "changes" : "approved";
    const n = newest(s).n;
    Object.assign(who, { verdict: value, lastSeenMin: 0 });
    R.spine(s);
    notify(s, `${who.name} ${value === "approved" ? "approved" : "asked for changes to"} version ${n}`);
    VC.toast(value === "approved" ? `Approved v${n}` : `Asked for changes to v${n}`);
  });

  VC.on("review-email", () => {
    const s = VC.state;
    const email = s.ui.reviewEmailDraft.trim();
    const who = me(s);
    if (!writable(s) || !email || !who || who.email) return;
    Object.assign(who, { email, stopToken: crypto.randomUUID() });
    Object.assign(s.ui, { reviewEmailDraft: "", reviewEmailAsk: false });
    VC.toast(`New versions will be sent to ${email}`);
  });

  const stopEmail = (who) => {
    delete who.email;
    delete who.versionEmail;
  };
  VC.on("review-stop-email", () => {
    const who = me(VC.state);
    if (!writable(VC.state) || !who?.email) return;
    stopEmail(who);
    VC.toast("Version emails stopped");
  });

  VC.screen("review-stop", {
    shell: "bare", title: "Version emails",
    enter: (s) => { s.ui.stopEmailResult = ""; },
    render: (s) => `<div class="review-page"><div class="review-ended">
      ${s.ui.stopEmailResult ? `<h1>${esc(s.ui.stopEmailResult)}</h1>` : `<h1>Stop version emails?</h1>${ui.btn("Stop emailing me", "review-confirm-stop", { kind: "primary" })}`}
    </div></div>`,
  });
  VC.on("review-confirm-stop", () => {
    const token = VC.route().seg;
    const who = token && VC.state.design.reviewers.find((r) => r.stopToken === token);
    if (who) stopEmail(who);
    VC.state.ui.stopEmailResult = who ? "Version emails stopped" : "This link is no longer valid.";
  });
})();
