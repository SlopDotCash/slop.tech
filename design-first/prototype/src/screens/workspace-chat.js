/*
  The left side of every project tab, and Version history. PRD: Workspace and chat, Revisions and undo.
    pane "chat"     the one conversation and the composer: comment chips (reword, remove), the size picker, what a send costs, Stop, and the calm stop at zero calls.
    pane "history"  #project/history: every version, newest first; pick one to look at it, and restore it.
  A message that waits behind another can be taken back (Cancel); a failed story save points to Stories, where the words are kept.
  View state is state.ui.chat = { edit, text, removed, rev, screen }.
*/
(() => {
  const { ui, esc, model: m } = VC;
  const STARTERS = ["A booking page for my hair salon", "A small shop that sells house plants", "A page to book yoga classes"];
  const KIND = { start: "plus", send: "chat", edit: "pencil", story: "story", delete: "trash", restore: "restore" };

  const view = (s) => (s.ui.chat ||= { edit: null, text: "", removed: null, rev: null, screen: null });
  const { cap } = ui;
  const who = (s, id) => (id === s.meId ? "You" : m.person(id).name);
  const chipLabel = (s, c) => (c.by && c.by !== s.me.name ? `${c.by} on ${c.label}` : cap(c.label));
  const shown = (p) => {
    const ids = new Set();
    for (let r = m.rev(p); r; r = m.rev(p, r.parent)) ids.add(r.id);
    return ids;
  };

  const ideas = (list) => `<div class="chat-ideas">${list.map((t) => `<button type="button" class="btn sm" data-act="chat-suggest" data-text="${esc(t)}">${esc(t)}</button>`).join("")}</div>`;
  const touched = (p, msg) => {
    if (!msg.links) return "";
    const lit = (msg.changed || []).filter((id) => m.element(p, id));
    const screen = lit.length ? m.element(p, lit[0]).screen : msg.links.screens.find((id) => p.doc.screens.some((sc) => sc.id === id));
    const stories = msg.links.stories.map((id) => m.story(p, id)).filter(Boolean);
    return [
      screen ? `<a class="msg-link" href="#project/design" data-act="chat-open-screen" data-id="${esc(screen)}" data-msg="${esc(msg.id)}">${ui.icon("eye", 14)}<span>Show changes</span></a>` : "",
      ...stories.slice(0, 2).map((st) => `<a class="msg-link" href="#project/stories?story=${encodeURIComponent(st.id)}" data-go="project/stories?story=${encodeURIComponent(st.id)}">${ui.icon("story", 14)}<span class="clip">${esc(st.title)}</span></a>`),
      stories.length > 2 ? `<span class="tiny quiet">and ${ui.plural(stories.length - 2, "more story")}</span>` : "",
    ].join("");
  };

  const asked = (s, p, msg) => `<li class="msg ask">
      <span class="tiny quiet">${esc(who(s, msg.by))} · ${ui.ago(msg.minutesAgo)}</span>
      <div class="msg-bubble">${msg.chips.length ? `<ul class="msg-chips">${msg.chips.map((c) => `<li>${ui.chip({ label: chipLabel(s, c), text: c.text })}</li>`).join("")}</ul>` : ""}${msg.text ? `<p>${esc(msg.text)}</p>` : ""}</div>
      ${msg.state === "waiting" ? `<span class="row tight tiny quiet">${ui.dot("wait", "Waiting")}<span>${m.setupText(p) ? "Waiting for project setup" : "Runs after the current change"}</span><button type="button" class="plain link" data-act="chat-cancel" data-id="${esc(msg.id)}">Cancel</button></span>` : ""}
    </li>`;
  const replied = (s, p, msg, last, chain) => {
    const other = msg.billedTo && msg.billedTo !== s.meId;
    const receipt = other ? "Another editor’s usage" : msg.units == null ? "Receipt pending" : `${m.creditWords(msg.units)} used`;
    if (["failed", "stopped", "cancelled"].includes(msg.state)) {
      const failed = msg.state === "failed";
      const retry = msg.retry && !other && m.canEdit(p);
      const story = msg.kind === "story" && !other;
      const next = story ? " Your story is kept in Stories." : failed && retry && msg.retry === p.draft ? " Your message is back in the box below, ready to send again." : "";
      return `<li class="msg${failed ? " failed" : ""}"${last && failed ? ' role="alert"' : ""}><p>${esc(msg.text)}${next}</p>
        <span class="tiny quiet">${receipt}</span>
        ${story ? ui.btn("Open Stories", "open-tab", { size: "sm", data: { tab: "stories" } }) : ""}
        ${retry ? ui.btn("Use message again", "chat-reuse", { size: "sm", data: { id: msg.id } }) : ""}</li>`;
    }
    if (msg.state === "streaming") return `<li class="msg" aria-busy="true"><p class="msg-text">${esc(m.streamed(p, msg))} ${ui.dot("run", "Writing")}</p></li>`;
    const used = msg.units ? `${receipt}${msg.rev && !chain.has(msg.rev) ? " · undone" : ""}` : "";
    return `<li class="msg"><p class="msg-text">${esc(msg.text)}</p>
      <div class="msg-foot">${touched(p, msg)}${used ? `<span class="tiny quiet msg-used">${used}</span>` : ""}</div>
      ${last && msg.suggest.length ? ideas(msg.suggest) : ""}</li>`;
  };
  const thread = (s, p) => {
    const made = p.doc.screens.length > 0;
    if (!p.messages.length) return `<div class="chat-thread chat-start"><h2>${made ? "What should change?" : "What is this app for?"}</h2>${ideas(made ? m.SUGGESTIONS.slice(0, 4) : STARTERS)}</div>`;
    const chain = shown(p);
    const lastId = p.messages[p.messages.length - 1].id;
    return `<ol class="chat-thread" data-stick-bottom="chat-${esc(p.id)}" aria-label="Conversation">${p.messages.map((msg) => (msg.by === "slop" ? replied(s, p, msg, msg.id === lastId, chain) : asked(s, p, msg))).join("")}</ol>`;
  };

  const queued = (s, p) => {
    const v = view(s);
    const list = m.queue(p);
    if (!list.length) return "";
    return `<ul class="chat-chips" aria-label="Comments to send" data-scroll="chat-chips">${list.map((c) => {
      const label = chipLabel(s, c);
      if (v.edit === c.id) return `<li><form class="chip chat-reword" data-submit="chat-chip-save">${ui.icon("comment", 14)}${ui.input({ id: "chat-chip-input", model: "ui.chat.text", label: `Reword the comment on ${label}` })}<button type="submit" class="btn sm">Save</button><button type="button" class="plain chip-x" data-act="chat-chip-cancel" aria-label="Keep the comment as it was">${ui.icon("x", 12)}</button></form></li>`;
      const gone = m.commentGone(p, c);
      return `<li class="chip${gone ? " gone" : ""}" data-chip="${esc(c.id)}"><span class="chip-n num" aria-hidden="true">${list.indexOf(c) + 1}</span>
        <button type="button" class="plain chip-text grow" data-act="chat-chip-edit" data-id="${esc(c.id)}" title="Reword this comment">
          <span class="row"><strong class="clip">${esc(label)}</strong>${gone ? '<span class="tiny nowrap">This part was removed</span>' : ""}</span><span class="clip">${esc(c.text)}</span>
        </button>
        <button type="button" class="plain chip-x" data-act="chat-chip-remove" data-id="${esc(c.id)}" aria-label="Remove the comment on ${esc(label)}">${ui.icon("x", 12)}</button></li>`;
    }).join("")}</ul>`;
  };
  const composer = (s, p) => {
    const size = m.sizeNow();
    const busy = !m.setupText(p) && m.sending(p);
    const can = m.canAfford(size.units);
    const held = !can && (m.creditsLeft() + m.creditsHeld()) * m.POINT_UNITS >= size.units;
    const chips = m.queue(p).length;
    return `<div class="chat-compose">${can || held ? "" : VC.parts.outOfCredits(s)}
      <div class="composer">${queued(s, p)}
        <form data-submit="chat-send">
          <label class="sr" for="chat-input">Message</label>
          <textarea id="chat-input" data-model="projects.${s.projects.indexOf(p)}.draft" placeholder="${!p.doc.screens.length && !busy ? "Say what your app is for" : chips ? "Add anything else, or just send" : "Say what to change"}">${esc(p.draft)}</textarea>
          <div class="row between wrap">${VC.parts.sizePicker(s, { id: "chat" }) || "<span></span>"}<span class="row right">${busy ? ui.btn("Stop", "chat-stop", { kind: "ghost", icon: "stop" }) : ""}<span class="tiny quiet" id="send-estimate">${m.costWords(size.units)}</span>${ui.btn("Send", null, { submit: true, kind: "primary", icon: "arrow", disabled: !can, desc: "send-estimate" })}</span></div>
        </form>
      </div>
      ${held ? `<p class="tiny quiet chat-note">Your remaining points are reserved for work in progress</p>` : ""}
    </div>`;
  };

  VC.pane("chat", { title: "Chat", render: (s, p) => `<div class="chat">${m.setupText(p) ? `<div class="small quiet" role="status">${m.setupText(p)}</div>` : ""}${thread(s, p)}${composer(s, p)}</div>` });

  const show = (tab) => { VC.state.ui.side = "canvas"; VC.go(`project/${tab}`); };
  VC.on("chat-send", () => {
    const s = VC.state;
    const out = m.send(VC.project().id, { size: m.sizeNow().id });
    if (out.error === "paused") VC.toast(m.blocked());
    if (out.error !== "credits") s.ui.focus = "chat-input";
  });
  VC.on("chat-stop", () => { const item = m.stopSend(VC.project().id); if (item) VC.toast(`Stopped. ${m.creditWords(item.chargedUnits)} used; unused points released.`); });
  VC.on("chat-cancel", (el) => { const item = m.stopSend(VC.project().id, el.dataset.id); if (item) VC.toast(`Taken back. ${m.creditWords(item.chargedUnits)} used.`); });
  VC.on("chat-suggest", (el) => { VC.project().draft = el.dataset.text; VC.state.ui.focus = "chat-input"; });
  VC.on("chat-open-screen", (el) => {
    const s = VC.state;
    const msg = VC.project().messages.find((x) => x.id === el.dataset.msg);
    const ids = ((msg && msg.changed) || []).filter((id) => m.element(VC.project(), id));
    Object.assign(s.ui, { screen: el.dataset.id, sel: null, flash: ids.length ? { ids, secs: 4 } : null });
    show("design");
  });
  VC.on("chat-reuse", (el) => {
    const p = VC.project();
    const msg = p.messages.find((entry) => entry.id === el.dataset.id);
    if (p.draft || !m.canEdit(p) || !msg?.retry || msg.billedTo !== VC.state.meId) return;
    p.draft = msg.retry;
    VC.state.ui.focus = "chat-input";
  });
  VC.on("chat-chip-edit", (el) => {
    const c = VC.project().comments.find((x) => x.id === el.dataset.id);
    if (!c) return;
    Object.assign(view(VC.state), { edit: c.id, text: c.text });
    VC.state.ui.focus = "chat-chip-input";
  });
  VC.on("chat-chip-save", () => {
    const v = view(VC.state);
    m.updateComment(VC.project().id, v.edit, v.text);
    v.edit = null;
    VC.state.ui.focus = "chat-input";
  });
  VC.on("chat-chip-cancel", () => { view(VC.state).edit = null; });
  VC.on("chat-chip-remove", (el) => {
    const p = VC.project();
    const c = m.removeComment(p.id, el.dataset.id);
    if (!c) return;
    const back = !!m.element(p, c.el);
    view(VC.state).removed = back ? { pid: p.id, comment: c } : null;
    VC.toast("Comment removed", back ? { act: "chat-chip-back" } : undefined);
  });
  VC.on("chat-chip-back", () => {
    const v = view(VC.state);
    if (v.removed && m.restoreComment(v.removed.pid, v.removed.comment)) VC.toast("The comment is back");
    v.removed = null;
  });

  const changedScreen = (p, r) => {
    const before = m.rev(p, r.parent);
    return r.doc.screens.find((sc) => !before || (before.doc.screens.find((x) => x.id === sc.id) || {}).html !== sc.html) || r.doc.screens[0] || null;
  };
  const history = (s, p) => {
    const v = view(s);
    const chain = shown(p);
    const r = p.revisions.find((x) => x.id === v.rev) || m.rev(p);
    const screen = r.doc.screens.find((sc) => sc.id === v.screen) || changedScreen(p, r);
    const when = (x) => `${x.personal ? "" : `${esc(who(s, x.by).split(" ")[0])} · `}${ui.ago(x.minutesAgo)}`;
    const row = (x) => `<li><button type="button" class="hist-row${chain.has(x.id) ? "" : " undone"}" id="rev-${x.id}" data-act="history-pick" data-rev="${x.id}" aria-pressed="${x.id === r.id}">
        ${ui.icon(KIND[x.kind], 14)}
        <span class="stack tight grow"><span class="hist-text">${esc(m.revText(x))}</span><span class="tiny quiet">${when(x)}${chain.has(x.id) ? "" : " · undone"}</span></span>
        ${x.id === p.cursor ? ui.dot("ok", "Showing now") : ""}</button></li>`;
    return `<div class="hist">
      <div class="row between hist-head"><h2>Version history</h2>${ui.btn("Done", null, { go: `project/${s.ui.lastTab || "design"}`, size: "sm" })}</div>
      <section class="hist-look" aria-label="The version picked" data-scroll="hist-look">
        <div class="row between wrap">
          <p class="stack tight grow"><strong class="hist-text">${esc(m.revText(r))}</strong><span class="small quiet">${when(r)}</span></p>
          ${r.id === p.cursor ? `<span class="row small quiet nowrap">${ui.dot("ok", "Showing now")}<span>Showing now</span></span>` : ui.btn("Restore this version", "history-restore", { icon: "restore", data: { rev: r.id } })}
        </div>
        ${screen ? `${ui.thumb(p, screen.id, r.doc)}
          <div class="seg" role="group" aria-label="Screens in this version">${r.doc.screens.map((sc) => `<button type="button" data-act="history-screen" data-id="${esc(sc.id)}" aria-pressed="${sc.id === screen.id}">${esc(sc.name)}</button>`).join("")}</div>` : ui.empty("Nothing in the design yet")}
        ${r.doc.stories.length ? `<ul class="hist-stories small quiet" aria-label="Stories in this version">${r.doc.stories.map((st) => `<li class="row tight">${ui.icon("story", 14)}<span>${esc(st.title)} · ${ui.plural(st.steps.length, "step")}</span></li>`).join("")}</ul>` : ""}
      </section>
      <ol class="hist-list" aria-label="Versions, newest first" data-scroll="hist-list">${m.revisions(p).map(row).join("")}</ol>
    </div>`;
  };

  VC.pane("history", {
    title: "Version history",
    enter: (s) => { Object.assign(view(s), { rev: null, screen: null }); s.ui.side = "canvas"; },
    render: history,
  });
  VC.on("history-pick", (el) => { Object.assign(view(VC.state), { rev: el.dataset.rev, screen: null }); });
  VC.on("history-screen", (el) => { view(VC.state).screen = el.dataset.id; });
  VC.on("history-restore", (el) => {
    const out = m.restore(VC.project().id, el.dataset.rev);
    if (!out) return;
    Object.assign(view(VC.state), { rev: null, screen: null });
    VC.state.ui.reveal = `rev-${out.rev.id}`;
    VC.toast(out.text, { act: "undo" });
  });
})();
