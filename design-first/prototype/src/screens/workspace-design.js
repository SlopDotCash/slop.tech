/*
  The Design tab. PRD: Design canvas and comments.
    part "canvas" (state, project, { mode, viewer })   the whole design surface: the screen's name (with its menu: Rename, Move left, Move right,
        Delete), the Use | Comment switch (state.ui.mode), the live screen (VC.model.screenNow) and the strip of screens.
        Use: a click on [data-to] shows that screen, and until the person first switches (state.ui.commented) a hint says how to pick a part. Comment: hover outlines the nearest [data-el]; a click selects it (state.ui.sel)
        and opens the popover "element" beside it. Elements in state.ui.hl are lit until the next click on the design; one with a waiting comment carries a marker.
        viewer (or a person who cannot edit): no screen menu, and the popover is the comment line alone, asking a name first when signed out.
    pane "design"       the canvas part.
    popover "element"   Comment (a line of text, then a chip: VC.model.addComment), Edit text (typed on the design itself: Enter or Save keeps it,
        Escape or Cancel drops it, a click anywhere else keeps it), Delete (at once, with what else goes named under it, then a toast with Undo),
        and the story and step the element belongs to, or "Not part of a story yet".
    dialog "rename-screen"
  In the page: .canvas[data-mode], .canvas-stage[data-pid], .canvas .proto [data-el], #design-editing (the words being typed),
    #design-note (the comment line), #design-who (a viewer's name), .strip-item[data-id].
  View state: state.ui.design = { pid, viewer, view: "menu" | "note" | "text", note, askName, nameBad, editing, text, name, typed }.
*/
(() => {
  const { ui, model, esc } = VC;
  const WORDLESS = ["bar", "list", "picture"];
  let caret = null;
  let live = false;
  let fresh = false;

  const D = () => (VC.state.ui.design ||= { pid: null, viewer: false, view: "menu", note: "", askName: false, nameBad: false, editing: null, text: "", name: "", typed: {} });
  const { tpl, wordsIn } = model;
  const hasWords = (e) => !!e && !!e.words && !WORDLESS.includes(e.kind);
  const who = (s) => (s.signedIn ? model.me().name : s.ui.viewer.name.trim());
  const anchor = (id) => `.canvas [data-el="${id}"]`;
  const popped = (s) => (s.ui.popover && s.ui.popover.name === "element" ? s.ui.popover.arg : null);
  const editingId = (s) => { const d = D(); return d.editing && popped(s) === d.editing ? d.editing : null; };
  const waiting = (p, id, viewer) => model.commentsOn(p, id).filter((c) => !viewer || model.theirComment(p, c));
  const done = (out) => { if (out) VC.toast(out.text, { act: "undo" }); return out; };

  /* What an element sits inside and holds, and what a delete would take with it (Stories and links 8). */
  const family = (p, id) => {
    const sc = p.doc.screens.find((x) => x.html.includes(`data-el="${id}"`));
    const n = sc && tpl(sc.html).content.querySelector(`[data-el="${id}"]`);
    if (!n) return { down: [id], up: [] };
    const up = [];
    for (let a = n.parentElement; a; a = a.parentElement) if (a.dataset.el) up.push(a.dataset.el);
    return { down: [n, ...n.querySelectorAll("[data-el]")].map((x) => x.dataset.el), up };
  };
  const fallout = (p, ids) => {
    const steps = [];
    const stories = [];
    model.stories(p).forEach((st) => {
      const lost = st.steps.filter((sp) => sp.els.length && sp.els.every((e) => ids.includes(e)));
      if (lost.length && lost.length === st.steps.length) stories.push(`the story '${st.title}'`);
      else lost.forEach((sp) => steps.push(`the step '${sp.text}'`));
    });
    return steps.length || stories.length ? `Also removes ${ui.list([...steps, ...stories])}` : "";
  };
  const belongs = (p, id) => [id, ...family(p, id).up].map((x) => model.storiesOf(p, x)).find((list) => list.length) || [];

  /* Typing on the design. A render rewrites the page, so the words live in the state, and the caret is read before each render and put back after it. */
  const caretOf = (node) => {
    const sel = getSelection();
    if (!sel.rangeCount || !node.contains(sel.anchorNode) || !node.contains(sel.focusNode)) return null;
    const upTo = (n, at) => { const r = document.createRange(); r.selectNodeContents(node); r.setEnd(n, at); return r.toString().length; };
    return [upTo(sel.anchorNode, sel.anchorOffset), upTo(sel.focusNode, sel.focusOffset)];
  };

  /* The screen as it is drawn: the stored html, marked with what is selected, lit, commented on or being typed. */
  const draw = (s, p, sc, o) => {
    const d = D();
    const t = tpl(ui.proto(p, sc.id));
    const edit = o.viewer ? null : editingId(s);
    const sel = [].concat(s.ui.sel || []).filter((id) => id !== edit);
    const hl = (s.ui.hl || []).filter((id) => !sel.includes(id));
    const flash = s.ui.flash && !o.viewer ? s.ui.flash.ids : [];
    const order = model.commentsOn(p, null).filter((c) => !o.viewer || model.theirComment(p, c));
    t.content.querySelectorAll("[data-el]").forEach((n) => {
      const id = n.dataset.el;
      const notes = waiting(p, id, o.viewer);
      if (sel.includes(id)) n.classList.add("x-sel");
      if (hl.includes(id)) n.classList.add("x-hl");
      if (flash.includes(id)) n.classList.add("x-flash");
      if (notes.length) {
        n.classList.add("x-note");
        n.style.setProperty("--x-count", `"${notes.map((c) => order.indexOf(c) + 1).join(",")}"`);
        n.setAttribute("title", `${ui.plural(notes.length, "comment")} waiting to be sent`);
      }
      if (o.mode === "comment") n.setAttribute("tabindex", "0");
      else if (n.dataset.to && !n.matches("button")) { n.setAttribute("tabindex", "0"); n.setAttribute("role", "link"); }
    });
    t.content.querySelectorAll("input").forEach((n) => {
      const host = n.closest("[data-el]");
      if (!host) return;
      const typed = d.typed[`${p.id}:${host.dataset.el}`];
      n.id = `design-in-${host.dataset.el}`;
      if (typed != null) n.setAttribute("value", typed);
      if (o.mode === "comment") { n.setAttribute("tabindex", "-1"); n.setAttribute("readonly", ""); }
    });
    const host = edit && t.content.querySelector(`[data-el="${edit}"]`);
    const was = document.getElementById("design-editing");
    if (host && was && !fresh) {
      live = document.activeElement === was;
      caret = caretOf(was) || caret;
    }
    if (host) {
      let node = wordsIn(host);
      if (node.tagName === "BUTTON") {
        const span = document.createElement("span");
        [...node.attributes].forEach((a) => span.setAttribute(a.name, a.value));
        node.replaceWith(span);
        node = span;
      }
      node.textContent = d.text;
      Object.entries({ id: "design-editing", contenteditable: "plaintext-only", "data-editing": "", spellcheck: "false", role: "textbox", "aria-label": "Words", enterkeyhint: "done" }).forEach(([k, v]) => node.setAttribute(k, v));
    }
    return t.innerHTML;
  };

  const screenMenu = (p, sc) => {
    const list = model.screens(p);
    const at = list.indexOf(sc);
    const many = list.length > 1;
    const here = { pid: p.id, id: sc.id };
    return ui.menu("design-screen", {
      kind: "btn ghost sm canvas-name", align: "left", label: `${sc.name}, screen menu`, button: `<span class="clip">${esc(sc.name)}</span>${ui.icon("down", 14)}`,
      items: [
        { label: "Rename", act: "design-screen-rename", data: here },
        at > 0 && { label: "Move left", act: "design-screen-move", data: { ...here, dir: -1 } },
        at < list.length - 1 && { label: "Move right", act: "design-screen-move", data: { ...here, dir: 1 } },
        many && "sep",
        many && { label: "Delete", act: "design-screen-delete", data: here, danger: true, sub: fallout(p, model.elements(p).filter((e) => e.screen === sc.id).map((e) => e.id)) },
      ],
    });
  };

  const strip = (s, p, sc, viewer) => {
    const all = model.elements(p);
    const lit = (s.ui.hl || []).map((id) => (all.find((e) => e.id === id) || {}).screen);
    return `<nav class="strip" aria-label="Screens" data-story='spec/web/index.md, "Story: Work on the design on its canvas"' data-quint="showScreen" data-scroll="strip">${model.screens(p).map((x) => {
      const notes = all.filter((e) => e.screen === x.id).reduce((n, e) => n + waiting(p, e.id, viewer).length, 0);
      return `<button type="button" class="plain strip-item${lit.includes(x.id) ? " lit" : ""}" id="strip-${esc(x.id)}" data-act="design-screen" data-pid="${esc(p.id)}" data-id="${esc(x.id)}" aria-current="${x.id === sc.id}">${ui.thumb(p, x.id)}<span class="strip-name"><span class="clip">${esc(x.name)}</span>${notes ? `<span class="dot strip-dot" role="img" aria-label="${ui.plural(notes, "comment")} waiting"></span>` : ""}</span></button>`;
    }).join("")}</nav>`;
  };

  const blank = (s, p, viewer) => (model.sending(p)
    ? `<div class="canvas"><div class="canvas-stage"><div class="canvas-frame canvas-wait" role="status" aria-busy="true" aria-label="${model.setupText(p) || "Making your first screens"}">
        <div class="wait-bar"><span class="placeholder"></span></div>
        <div class="wait-hero"><div class="stack"><span class="placeholder tall"></span><span class="placeholder tall short"></span><span class="placeholder"></span><span class="placeholder pill"></span></div><div class="wait-photo"></div></div>
      </div></div></div>`
    : `<div class="canvas">${ui.empty(viewer ? "Nothing here yet" : "Say what you want to make in the chat. Your design appears here.", viewer ? "" : `<span class="only-phone">${ui.btn("Open chat", "design-chat", { icon: "chat" })}</span>`)}</div>`);

  /* A step opened from Stories: which story and step is lit, the way back to it, and the steps either side. */
  const linkedSteps = (st) => st.steps.filter((sp) => sp.els.some((id) => model.element(VC.project(), id)));
  const stepNow = (s, p) => {
    const at = s.ui.step;
    const st = at && model.story(p, at.story);
    const sp = st && st.steps.find((x) => x.id === at.step);
    return sp ? { st, sp } : null;
  };
  const stepBar = (p, { st, sp }) => {
    const list = linkedSteps(st);
    const at = list.indexOf(sp);
    const near = (dir, icon, word) => ui.btn("", "design-step", { kind: "ghost icon", size: "sm", icon, label: `${word} step`, disabled: !list[at + dir], data: { dir } });
    return `<p class="canvas-step canvas-hint"><a class="btn ghost icon sm" href="#project/stories" data-act="design-story" data-id="${esc(st.id)}" aria-label="Back to ${esc(st.title)}">${ui.icon("back", 14)}</a>
      <span class="clip"><strong>${esc(st.title)}</strong> · step ${st.steps.indexOf(sp) + 1} of ${st.steps.length}: ${esc(sp.text)}</span>${near(-1, "up", "Previous")}${near(1, "down", "Next")}</p>`;
  };
  const showStep = (p, st, sp) => {
    const els = sp.els.map((id) => model.element(p, id)).filter(Boolean);
    if (!els.length) return;
    Object.assign(VC.state.ui, { step: { story: st.id, step: sp.id }, screen: els[0].screen, sel: els[0].id, hl: els.map((e) => e.id), mode: "comment", side: "canvas" });
  };
  VC.on("design-step", (el) => {
    const p = VC.project();
    const now = stepNow(VC.state, p);
    if (!now) return;
    const list = linkedSteps(now.st);
    const to = list[list.indexOf(now.sp) + Number(el.dataset.dir)];
    if (to) showStep(p, now.st, to);
  });
  VC.part("showStep", showStep);

  VC.part("canvas", (s, p, o = {}) => {
    const viewer = !!o.viewer || !model.canEdit(p);
    const mode = o.mode || s.ui.mode || "use";
    const sc = model.screenNow(p);
    if (!sc) return blank(s, p, viewer);
    const step = !viewer && stepNow(s, p);
    const hint = step ? stepBar(p, step)
      : mode === "comment" ? `<p class="canvas-hint small quiet">${viewer ? "Pick any part of the design to comment on it" : "Pick any part of the design to comment on it or change it"}</p>`
      : s.ui.commented ? "" : `<p class="canvas-hint small quiet">To comment on a part${viewer ? "" : " or change it"}, switch to Comment</p>`;
    const busy = !viewer && !model.setupText(p) && model.sending(p) ? `<span class="row tight small quiet nowrap" role="status"><span class="dot run" aria-hidden="true"></span>Changing the design</span>` : "";
    return `<div class="canvas" data-mode="${mode}">
      <div class="canvas-bar">${viewer ? `<strong class="clip canvas-name">${esc(sc.name)}</strong>` : screenMenu(p, sc)}${busy}${hint}
        <span class="canvas-mode">${ui.seg("ui.mode", [["use", "Use"], ["comment", "Comment"]], { label: "What a click does", act: "design-mode" })}</span></div>
      <div class="canvas-stage" data-scroll="stage-${esc(sc.id)}" data-act="design-pick" data-pid="${esc(p.id)}"${viewer ? ' data-viewer="1"' : ""}><div class="canvas-frame">${draw(s, p, sc, { mode, viewer })}</div></div>
      ${strip(s, p, sc, viewer)}
    </div>`;
  });
  VC.pane("design", { title: "Design", render: (s, p) => VC.parts.canvas(s, p, { mode: s.ui.mode }) });

  /* The popover beside the selected element. */
  const notesOf = (s, p, id, d) => {
    const list = waiting(p, id, d.viewer);
    return list.length ? `<ul class="pick-notes">${list.map((c) => `<li>${ui.icon("comment", 14)}<span class="grow">${c.by === who(s) ? "" : `<span class="quiet">${esc(c.by)}</span> `}${esc(c.text)}</span>${c.state === "queued" ? `<button type="button" class="plain chip-x" data-act="design-uncomment" data-id="${esc(c.id)}" aria-label="Remove the comment ${esc(c.text)}">${ui.icon("x", 12)}</button>` : ""}</li>`).join("")}</ul>` : "";
  };
  const storyOf = (p, id, d) => {
    const own = belongs(p, id);
    const held = own.length ? [] : family(p, id).down.slice(1).flatMap((x) => model.storiesOf(p, x)).filter((x, i, all) => all.findIndex((y) => y.step === x.step) === i);
    if (!own.length && !held.length) return `<p class="pick-story quiet">Not part of a story yet</p>`;
    const title = (story) => (d.viewer ? `<span>${esc(story.title)}</span>` : `<a href="#project/stories" data-act="design-story" data-id="${esc(story.id)}">${esc(story.title)}</a>`);
    return [...own, ...held].map(({ story, step }) => `<p class="pick-story">${ui.icon("story", 14)}<span class="stack tight">${title(story)}<span class="quiet">${own.length ? "" : "Holds "}${own.length ? "Step" : "step"} ${story.steps.indexOf(step) + 1}: ${esc(step.text)}</span></span></p>`).join("");
  };
  const item = (label, icon, act, o = {}) => `<button type="button" role="menuitem"${o.id ? ` id="${o.id}"` : ""} data-act="${act}"${o.view ? ` data-view="${o.view}"` : ""}${o.danger ? ' class="danger"' : ""}>${ui.icon(icon)}<span class="stack tight grow"><span>${label}</span>${o.sub ? `<span class="tiny quiet">${esc(o.sub)}</span>` : ""}</span></button>`;
  VC.popover("element", {
    label: "This part of the design",
    render: (s, id) => {
      const d = D();
      const p = model.project(d.pid);
      const e = p && model.element(p, id);
      if (!e) return `<p class="pick-story quiet">This part was removed</p>`;
      const head = `<p class="pick-head"><strong class="clip">${esc(model.shortName(e))}</strong></p>`;
      if (d.view === "text") return `<div class="el-pick"><div class="row between pick-edit"><span class="small quiet">Type on the design</span><span class="row tight">${ui.btn("Cancel", "design-cancel", { kind: "ghost", size: "sm" })}${ui.btn("Save", "design-save", { kind: "primary", size: "sm" })}</span></div></div>`;
      if (d.view === "note") {
        return `<div class="el-pick">${head}${notesOf(s, p, id, d)}<form class="pick-form" data-submit="design-comment">
          ${d.askName ? ui.input({ id: "design-who", model: "ui.viewer.name", placeholder: "Your name", label: "Your name", invalid: d.nameBad, autocomplete: "name" }) : ""}
          ${ui.input({ id: "design-note", model: "ui.design.note", placeholder: "What should change?", label: `Comment on ${e.name}` })}
          <div class="row between">${d.viewer ? "<span></span>" : ui.btn("Back", "design-view", { kind: "ghost", size: "sm", data: { view: "menu" } })}${ui.btn("Add comment", null, { kind: "primary", size: "sm", submit: true })}</div></form>${d.viewer ? storyOf(p, id, d) : ""}</div>`;
      }
      return `<div class="el-pick">${head}${notesOf(s, p, id, d)}<div class="pick-menu" role="menu">${item("Comment", "comment", "design-view", { view: "note", id: "design-first" })}${hasWords(e) ? item("Edit text", "pencil", "design-edit") : ""}${item("Delete", "trash", "design-delete", { danger: true, sub: [fallout(p, family(p, id).down), model.strandedBy(p, id)].filter(Boolean).join(". ") })}</div>${storyOf(p, id, d)}</div>`;
    },
  });

  const select = (p, id, viewer) => {
    const s = VC.state;
    Object.assign(D(), { pid: p.id, viewer, view: viewer ? "note" : "menu", note: "", editing: null, nameBad: false, askName: viewer && !who(s) });
    s.ui.sel = id;
    VC.openPopover("element", anchor(id), id);
  };
  const show = (p, id) => {
    const s = VC.state;
    if (!model.screens(p).some((sc) => sc.id === id)) { VC.toast("That screen was removed"); return; }
    Object.assign(s.ui, { screen: id, sel: null, step: null, reveal: `strip-${id}` });
    VC.closePopover();
  };
  const edit = (id) => {
    const s = VC.state;
    const d = D();
    const e = model.element(model.project(d.pid), id);
    if (!e) return;
    Object.assign(d, { view: "text", editing: id, text: e.words });
    s.ui.focus = "design-editing";
    caret = null;
    live = true;
    fresh = true;
  };
  const keep = () => {
    const d = D();
    const id = d.editing;
    if (!id) return;
    const words = d.text.replace(/\s+/g, " ").trim();
    d.editing = null;
    live = false;
    VC.state.ui.sel = null;
    if (!words) VC.toast("Left as it was. To remove it, choose Delete.");
    else done(model.editText(d.pid, id, words));
  };

  VC.on("design-mode", (el) => { Object.assign(VC.state.ui, { mode: el.dataset.value, sel: null, step: null, hl: [], commented: VC.state.ui.commented || el.dataset.value === "comment" }); VC.closePopover(); });
  VC.on("design-chat", () => { VC.state.ui.side = "chat"; });
  VC.on("design-screen", (el) => { const p = model.project(el.dataset.pid); if (p) show(p, el.dataset.id); });
  VC.on("design-pick", (stage, ev) => {
    const s = VC.state;
    const p = model.project(stage.dataset.pid);
    if (!p || !ev) return;
    Object.assign(s.ui, { hl: [], step: null, flash: null });
    if (stage.closest(".canvas").dataset.mode !== "comment") {
      const to = ev.target.closest("[data-to]");
      if (to) show(p, to.dataset.to);
      return;
    }
    ev.preventDefault();
    const d = D();
    if (d.editing && ev.target.closest("[data-editing]")) { VC.openPopover("element", anchor(d.editing), d.editing); return; }
    const hit = ev.target.closest("[data-el]");
    if (!hit) { s.ui.sel = null; return; }
    select(p, hit.dataset.el, !!stage.dataset.viewer);
    if (ev.detail === 2 && !stage.dataset.viewer && hasWords(model.element(p, hit.dataset.el))) edit(hit.dataset.el);
  });
  VC.on("design-view", (el) => {
    const d = D();
    Object.assign(d, { view: el.dataset.view, nameBad: false });
    VC.state.ui.focus = d.view === "menu" ? "design-first" : d.askName ? "design-who" : "design-note";
  });
  VC.on("design-comment", () => {
    const s = VC.state;
    const d = D();
    const p = model.project(d.pid);
    const id = popped(s);
    const by = who(s);
    if (!p || !id) return;
    if (d.viewer && !by) { d.nameBad = true; s.ui.focus = "design-who"; return; }
    if (!d.note.trim()) { s.ui.focus = "design-note"; return; }
    if (!model.addComment(p.id, { el: id, text: d.note, by, viewer: d.viewer, viewerKey: d.viewer ? model.viewerKey(p) : undefined })) return;
    Object.assign(d, { note: "", nameBad: false });
    s.ui.sel = null;
    VC.closePopover();
    if (d.viewer) VC.toast(`Comment sent to ${model.person(p.owner).name.split(" ")[0]}`);
    else if (ui.phone()) VC.toast("Added to your next message", { act: "design-chat", label: "Open chat" });
  });
  VC.on("design-uncomment", (el) => { model.removeComment(D().pid, el.dataset.id); });
  VC.on("design-edit", () => { const id = popped(VC.state); if (id) edit(id); });
  VC.on("design-save", () => { keep(); VC.closePopover(); });
  VC.on("design-cancel", () => { Object.assign(D(), { editing: null, view: "menu" }); live = false; VC.state.ui.focus = "design-first"; });
  VC.on("design-delete", () => {
    const id = popped(VC.state);
    const out = id && model.deleteElement(D().pid, id);
    VC.closePopover();
    done(out);
  });
  VC.on("design-story", (el) => { VC.go(`project/stories?story=${el.dataset.id}`); });

  /* The screen in the strip: rename, move, delete. Each is a direct edit and one version. */
  VC.dialog("rename-screen", {
    title: "Rename screen",
    render: (s, id) => `<form class="stack loose" data-submit="design-screen-save" data-id="${esc(id)}">${ui.input({ id: "design-screen-name", model: "ui.design.name", label: "Screen name" })}
      <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Save", null, { kind: "primary", submit: true })}</div></form>`,
  });
  VC.on("design-screen-rename", (el) => {
    const p = model.project(el.dataset.pid);
    const sc = p && model.screens(p).find((x) => x.id === el.dataset.id);
    if (!sc) return;
    Object.assign(D(), { pid: p.id, name: sc.name });
    VC.openDialog("rename-screen", sc.id);
  });
  VC.on("design-screen-save", (el) => {
    const d = D();
    if (!d.name.trim()) { VC.state.ui.focus = "design-screen-name"; return; }
    done(model.renameScreen(d.pid, el.dataset.id, d.name));
    VC.closeDialog();
  });
  VC.on("design-screen-move", (el) => { if (done(model.moveScreen(el.dataset.pid, el.dataset.id, el.dataset.dir))) VC.state.ui.reveal = `strip-${el.dataset.id}`; });
  VC.on("design-screen-delete", (el) => { done(model.deleteScreen(el.dataset.pid, el.dataset.id)); });

  VC.afterRender((s) => {
    const lit = s.ui.flash && !s.ui.flash.shown && document.querySelector(".canvas .proto .x-flash");
    if (lit) {
      s.ui.flash.shown = true;
      const stage = lit.closest(".canvas-stage");
      const [r, box] = [lit.getBoundingClientRect(), stage.getBoundingClientRect()];
      stage.scrollTop += r.top - box.top - (stage.clientHeight - r.height) / 2;
    }
    const node = document.getElementById("design-editing");
    fresh = false;
    if (!node || !live) return;
    node.focus({ preventScroll: true });
    const text = node.firstChild;
    const size = node.textContent.length;
    const [from, to] = caret || [0, size];
    if (text) getSelection().setBaseAndExtent(text, Math.min(from, size), text, Math.min(to, size));
  });
  document.addEventListener("input", (ev) => {
    const t = ev.target;
    if (!t.closest) return;
    const node = t.closest("[data-editing]");
    if (node) { D().text = node.textContent; return; }
    const host = t.matches(".canvas .proto input") && t.closest("[data-el]");
    if (host) D().typed[`${t.closest("[data-pid]").dataset.pid}:${host.dataset.el}`] = t.value;
  });
  document.addEventListener("click", (ev) => {
    if (VC.state.ui && editingId(VC.state) && !ev.target.closest("[data-editing], .popover")) keep();
  }, true);
  document.addEventListener("keydown", (ev) => {
    const s = VC.state;
    const t = ev.target;
    if (!t.closest || ev.isComposing) return;
    if (t.closest("[data-editing]")) {
      if (ev.key === "Enter") { ev.preventDefault(); keep(); VC.closePopover(); VC.render(); }
      if (ev.key === "Escape") { D().editing = null; live = false; }
      return;
    }
    const stage = t.matches("[data-el]") && !t.matches("button") && t.closest(".canvas-stage");
    if (stage && (ev.key === "Enter" || ev.key === " ")) {
      ev.preventDefault();
      const p = model.project(stage.dataset.pid);
      if (stage.closest(".canvas").dataset.mode === "comment") select(p, t.dataset.el, !!stage.dataset.viewer);
      else if (t.dataset.to) show(p, t.dataset.to);
      VC.render();
      return;
    }
    if ((ev.key === "Delete" || ev.key === "Backspace") && popped(s) && D().view === "menu" && !D().viewer && t.closest(".popover") && !t.matches("input, textarea")) {
      ev.preventDefault();
      VC.act("design-delete");
      VC.render();
    }
  });
})();
