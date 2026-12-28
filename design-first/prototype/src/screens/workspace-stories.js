/*
  The Stories tab. PRD: Stories and links, Advanced mode.
    part "storyList" (state, project, { readOnly })   every story: its title, "As a ... I want ... so that ...", and its ordered steps.
        A step is a button: pointing at it (or focusing it) sets state.ui.hl to its elements; pressing it sets state.ui.screen and state.ui.hl,
        and inside a project also state.ui.sel (its first element), Comment mode, and opens #project/design. Elsewhere (#shared/design)
        it stays on the page, so the canvas beside it shows the screen. A step with no element reads "Not in the design yet"; a story
        with story.stale reads "Design not updated yet"; one whose step's screen nothing leads to says so, except read-only. Without readOnly a story also has Edit, a menu (Move up, Move down, Delete),
        "Update design · 1 call", and the list ends in "New story".
    pane "stories"    the list, and beside it, when there is room, the screen of the step last pointed at with that step's elements outlined.
        #project/stories?story=<id> scrolls to that story.
    Editing is in place: the story's card becomes a form, and the screen beside the list follows the step being typed.
        When a step is new or not in the design, "Save and update design · 1 call" is the primary and runs as a send (the cost follows the
        size chosen in the composer, VC.parts.sizePicker), and "Save only" is the quiet choice, free and one version; otherwise the one button is Save. While the send runs the card shows what was saved and "Updating the design"; a send that
        fails or is stopped opens the form again with what was typed. With no points left only "Save only" is offered.
    With VC.model.advanced(): each story's rules, each rule's state and, on request, its formal model.
  View state: state.ui.stories = { draft: { pid, id, title, as, want, so, steps: [{ id?, key, text }], n }, peek: { story, step }, sent: [{ pid, send, draft }], bad }.
*/
(() => {
  const { ui, esc } = VC;
  const m = VC.model;
  let pointed = null;
  const aim = { mouse: null, keys: null };

  const view = (s) => (s.ui.stories ||= { draft: null, peek: null, sent: [], bad: false });
  const cost = () => m.costWords(m.sizeNow().units);
  const affordable = () => m.canAfford(m.sizeNow().units);
  const short = () => `<span class="small quiet">Needs ${cost()}. You have ${m.creditsLeft()}. <a href="#pricing" data-go="pricing">See plans</a></span>`;
  const linked = (p, sp) => sp.els.map((id) => m.element(p, id)).filter(Boolean);
  const screenOf = (p, id) => p.doc.screens.find((sc) => sc.id === id);
  const waiting = (p) => p.sends.filter((x) => x.kind === "story" && x.story);

  /* A send made from here is followed until it lands, fails or is stopped. */
  const settle = (s) => {
    const v = view(s);
    const before = v.sent.length;
    v.sent = v.sent.filter((x) => {
      const p = m.project(x.pid);
      if (p && p.sends.includes(x.send)) return true;
      const reply = p && p.messages.find((msg) => msg.id === x.send.reply);
      const here = p && p.id === s.ui.project && VC.route().name === "project";
      if (reply && reply.state === "done") {
        if (here && ui.phone() && p.cursor === reply.rev) VC.toast(reply.text, { act: "undo" });
        const hit = p && p.doc.stories.flatMap((st) => st.steps.map((sp) => ({ st, sp }))).find((x) => x.sp.els.some((id) => (reply.changed || []).includes(id)));
        if (hit) { v.peek = { story: hit.st.id, step: hit.sp.id }; pointed = null; }
        return false;
      }
      if (x.draft && !v.draft) v.draft = x.draft;
      const last = p && p.messages[p.messages.length - 1];
      if (here && ui.phone() && last && last.state === "failed") VC.toast(m.FAILED);
      return false;
    });
    return v.sent.length !== before;
  };
  VC.tick(settle);

  const blank = (p) => ({ pid: p.id, id: null, title: "", as: "", want: "", so: "", steps: [{ key: "n1", text: "" }], n: 1 });
  const draftOf = (p, st) => ({ pid: p.id, id: st.id, title: st.title, as: st.as, want: st.want, so: st.so, steps: st.steps.map((sp) => ({ id: sp.id, key: sp.id, text: sp.text })), n: 0 });
  const shape = (d) => JSON.stringify([d.title, d.as, d.want, d.so].map((t) => t.trim()).concat([d.steps.filter((sp) => sp.text.trim()).map((sp) => [sp.id || null, sp.text.trim()])]));
  const dirty = (p, d) => { const st = d.id && m.story(p, d.id); return shape(d) !== shape(st ? draftOf(p, st) : blank(p)); };
  const draftNow = (s, p) => { const d = view(s).draft; return d && d.pid === p.id ? d : null; };

  const stepRow = (p, st, sp, i, o) => {
    const els = linked(p, sp);
    const n = `<span class="st-n num" aria-hidden="true">${i + 1}</span>`;
    if (!els.length) return `<li><span class="st-step">${n}<span class="grow">${esc(sp.text)}</span>${o.pending ? "" : `<span class="st-where tone-warn">Not in the design yet</span>`}</span></li>`;
    const sc = screenOf(p, els[0].screen);
    return `<li><button type="button" class="plain st-step" data-act="story-open" data-story="${esc(st.id)}" data-step="${esc(sp.id)}" data-els="${esc(els.map((e) => e.id).join(" "))}"${o.peek && o.peek.sp.id === sp.id ? ' aria-current="true"' : ""} title="${esc(`On the ${sc.name} screen: ${ui.list(els.map((e) => e.name))}`)}">${n}<span class="grow">${esc(sp.text)}</span><span class="st-where quiet"><span class="sr">, on the screen </span>${esc(sc.name)}${ui.icon("arrow", 14)}</span></button></li>`;
  };

  const MARKS = { proved: ["tone-ok", "check", "Proved"], tested: ["tone-ok", "", "Tested"], failing: ["tone-fail", "", "Failing"], unchecked: ["quiet", "", "Not checked yet"] };
  const rulesOf = (p, st) => {
    const list = m.rules(p, st.id);
    const row = (r) => {
      const [tone, icon, word] = MARKS[r.state] || MARKS.unchecked;
      const mark = `<span class="st-mark ${tone}" aria-hidden="true">${icon ? ui.icon(icon, 14) : `<span class="dot ${r.state === "tested" ? "ok" : r.state === "failing" ? "fail" : "off"}"></span>`}</span>`;
      return `<li>${ui.disclosure(`rule-${p.id}-${r.id}`, `${mark}<span class="grow">${esc(r.text)}</span><span class="small nowrap ${tone}">${word}</span>`, `<pre class="code" tabindex="0" aria-label="Formal model, in Quint">${esc(r.quint)}</pre>`)}</li>`;
    };
    return `<section class="st-rules" aria-label="Rules of ${esc(st.title)}"><h3 class="small quiet">Rules${list.some((r) => r.state !== "unchecked") ? " · Status inferred from build scripts" : ""}</h3>${list.length ? `<ul>${list.map(row).join("")}</ul>` : `<p class="small quiet">No rules yet. They are written when the app is ${p.app ? "updated" : "created"}.</p>`}</section>`;
  };

  const card = (s, p, st, o) => {
    const edit = o.edit && !o.pending;
    const line = m.sentence(st);
    const tools = edit ? `<div class="row tight st-tools">${ui.btn("Edit", "story-edit", { kind: "ghost", size: "sm", icon: "pencil", data: { id: st.id }, label: `Edit ${st.title}` })}${ui.menu(`story-${st.id}`, {
      kind: "btn ghost icon", button: ui.icon("more"), label: `${st.title}, more`,
      items: [
        { label: "Move up", icon: "up", act: "story-move", data: { id: st.id, dir: -1 }, disabled: o.at === 0 },
        { label: "Move down", icon: "down", act: "story-move", data: { id: st.id, dir: 1 }, disabled: o.at === o.of - 1 },
        "sep",
        { label: "Delete", icon: "trash", act: "story-delete", data: { id: st.id }, danger: true },
      ],
    })}</div>` : "";
    const flag = o.pending ? `<p class="st-flag" role="status">${ui.dot("run", "Working")}<span>${p.sends[0] === o.pending ? "Updating the design" : "Runs after the current change"}</span></p>`
      : st.stale ? `<p class="st-flag wrap">${ui.dot("wait", "Waiting")}<span class="grow">Design not updated yet</span>${edit ? ui.btn(`Update design · ${cost(s)}`, "story-update", { size: "sm", data: { id: st.id }, disabled: !affordable(s) }) : ""}${edit && !affordable(s) ? short() : ""}</p>`
      : o.lost ? `<p class="st-flag">${ui.dot("wait", "Can't be reached")}<span class="grow">Nothing in the design leads to this story yet</span></p>` : "";
    return `<article class="card st-card${o.pending ? " pending" : ""}" id="story-${esc(st.id)}" tabindex="-1"${o.pending ? ' aria-busy="true"' : ""}>
      <header class="row top between"><div class="stack tight grow"><h2>${edit ? `<a href="#project/stories?story=${encodeURIComponent(st.id)}" data-go="project/stories?story=${encodeURIComponent(st.id)}">${esc(st.title)}</a>` : esc(st.title)}</h2>${line ? `<p class="quiet">${esc(line)}</p>` : ""}</div>${tools}</header>
      ${st.steps.length ? `<ol class="st-steps">${st.steps.map((sp, i) => stepRow(p, st, sp, i, o)).join("")}</ol>` : `<p class="small quiet">No steps yet</p>`}
      ${flag}
      ${m.advanced() ? rulesOf(p, st) : ""}
    </article>`;
  };

  const editor = (s, p, d) => {
    const base = "ui.stories.draft";
    const bad = view(s).bad && !d.title.trim();
    const last = d.steps.length - 1;
    const tool = (icon, act, sp, label, data = {}, off = false) => ui.btn("", act, { kind: "ghost icon", icon, id: `st-${icon}-${sp.key}`, label, data: { key: sp.key, ...data }, disabled: off });
    const old = d.id && m.story(p, d.id);
    const toDesign = d.steps.some((sp) => { const was = old && old.steps.find((x) => x.id === sp.id); return !was || !linked(p, was).length; });
    const can = affordable(s);
    const saves = toDesign
      ? `${ui.btn("Save only", "story-save", { kind: can ? "ghost" : "primary" })}${ui.btn(`Save and update design · ${cost(s)}`, "story-save", { kind: can ? "primary" : "", data: { update: 1 }, disabled: !can })}`
      : ui.btn("Save", "story-save", { kind: "primary" });
    return `<article class="card st-card st-editor" id="st-editor" aria-label="${d.id ? "Edit story" : "New story"}">
      <div class="stack tight">${ui.input({ id: "st-title", model: `${base}.title`, placeholder: "What does someone come to do?", label: "Story name", cls: "st-title", invalid: bad })}${bad ? `<span class="small tone-fail" role="alert">Give the story a name first</span>` : ""}</div>
      <div class="st-sentence">
        ${ui.field("As a", ui.input({ id: "st-as", model: `${base}.as`, placeholder: "diner" }))}
        ${ui.field("I want", ui.input({ id: "st-want", model: `${base}.want`, placeholder: "to book a table" }))}
        ${ui.field("so that", ui.input({ id: "st-so", model: `${base}.so`, placeholder: "I know there is a place for me" }))}
      </div>
      <ol class="st-steps editing" aria-label="Steps">
        ${d.steps.map((sp, i) => `<li class="st-edit-step"><span class="st-n num" aria-hidden="true">${i + 1}</span>${ui.input({ id: `st-step-${sp.key}`, model: `${base}.steps.${i}.text`, placeholder: "What happens next?", label: `Step ${i + 1}` })}<span class="row tight st-edit-tools">${tool("up", "story-step-move", sp, `Move step ${i + 1} up`, { dir: -1 }, i === 0)}${tool("down", "story-step-move", sp, `Move step ${i + 1} down`, { dir: 1 }, i === last)}${tool("x", "story-step-del", sp, `Remove step ${i + 1}`)}</span></li>`).join("")}
        <li>${ui.btn("Add a step", "story-step-add", { kind: "ghost", size: "sm", icon: "plus", id: "st-add" })}</li>
      </ol>
      <footer class="st-foot">${can || !toDesign ? "" : short()}<span class="st-foot-end">${ui.btn("Cancel", "story-cancel", { kind: "ghost" })}${saves}</span></footer>
    </article>`;
  };

  const peekOf = (s, p) => {
    const v = view(s);
    const all = p.doc.stories.flatMap((st) => st.steps.map((sp) => ({ st, sp }))).filter((x) => linked(p, x.sp).length);
    return all.find((x) => v.peek && x.st.id === v.peek.story && x.sp.id === v.peek.step) || all[0] || null;
  };
  const peek = (p, hit) => {
    const els = linked(p, hit.sp);
    const sc = screenOf(p, els[0].screen);
    const ids = els.map((e) => e.id);
    const html = sc.html.replace(/ data-el="([^"]*)"/g, (all, id) => (ids.includes(id) ? `${all} data-lit` : all));
    return `<aside class="st-peek" aria-label="Where the step is in the design">
      <button type="button" class="plain st-peek-shot" data-act="story-open" data-story="${esc(hit.st.id)}" data-step="${esc(hit.sp.id)}" aria-label="Open the ${esc(sc.name)} screen in Design">${ui.thumb(p, sc.id, { theme: p.doc.theme, screens: [{ ...sc, html }] })}</button>
      <p class="small quiet">${esc(sc.name)}</p>
    </aside>`;
  };

  VC.part("storyList", (s, p, opts = {}) => {
    const edit = !opts.readOnly;
    const d = edit ? draftNow(s, p) : null;
    const runs = edit ? waiting(p) : [];
    const stories = m.stories(p);
    const lost = m.unreached(p);
    const cards = stories.map((st, at) => {
      if (d && d.id === st.id) return editor(s, p, d);
      const pending = runs.find((x) => x.story.id === st.id);
      return card(s, p, pending ? pending.story : st, { edit, pending, at, of: stories.length, peek: opts.peek && opts.peek.st.id === st.id ? opts.peek : null, lost: edit && st.steps.some((sp) => lost.includes(sp.screen) && linked(p, sp).length) });
    });
    runs.filter((x) => !m.story(p, x.story.id)).forEach((x) => cards.push(card(s, p, x.story, { edit, pending: x })));
    if (d && !m.story(p, d.id)) cards.push(editor(s, p, d));
    if (!cards.length) {
      if (!edit) return ui.empty("No stories yet");
      return p.sends.length ? `<div class="empty" aria-busy="true"><p class="quiet row">${ui.dot("run", "Working")}<span>Writing your stories</span></p></div>`
        : ui.empty("No stories yet. Say what your app is for in the chat, or write the first one here.", ui.btn("New story", "story-new", { icon: "plus" }));
    }
    return `<div class="st-list">${cards.join("")}${edit && !(d && !m.story(p, d.id)) ? `<button type="button" class="plain st-new" data-act="story-new" id="st-new">${ui.icon("plus")}<span>New story</span></button>` : ""}</div>`;
  });

  VC.pane("stories", {
    title: "Stories",
    enter: (s, r, p) => {
      const v = view(s);
      if (v.draft && v.draft.pid !== p.id) Object.assign(v, { draft: null, bad: false });
      if (r.params.story && m.story(p, r.params.story)) {
        s.ui.side = "canvas";
        s.ui.focus = s.ui.reveal = `story-${r.params.story}`;
      }
    },
    render: (s, p) => {
      settle(s);
      const hit = peekOf(s, p);
      return `<div class="st-wrap"><div class="st${hit ? " has-peek" : ""}">${VC.parts.storyList(s, p, { peek: hit })}${hit ? peek(p, hit) : ""}</div></div>`;
    },
  });

  /* Pointing at a step, with a mouse or the keyboard, lights its elements; pressing it goes to them. A touch only presses.
     Nothing is drawn again between a press and its release: the click would be lost with the element it began on. */
  const peeking = () => { const el = document.querySelector(".st-peek"); return !!el && el.offsetWidth > 0; };
  const aimed = (el) => {
    const step = el && el.closest ? el.closest("[data-els]") : null;
    if (step) return { story: step.dataset.story, step: step.dataset.step };
    const d = view(VC.state).draft;
    return d && d.id && el && (el.id || "").startsWith("st-step-") && peeking() ? { story: d.id, step: el.id.slice(8) } : null;
  };
  const light = (draw) => {
    const s = VC.state;
    const p = VC.project();
    const at = aim.mouse || aim.keys;
    const st = at && p && m.story(p, at.story);
    const sp = st && st.steps.find((x) => x.id === at.step);
    const els = sp ? linked(p, sp) : [];
    const key = els.length ? `${at.story}/${at.step}` : null;
    if (key === pointed) return;
    pointed = key;
    s.ui.hl = els.map((e) => e.id);
    if (key) view(s).peek = at;
    if (draw) VC.render();
  };
  document.addEventListener("pointerover", (ev) => {
    if (ev.pointerType !== "mouse" || ev.buttons) return;
    Object.assign(aim, { mouse: aimed(ev.target), keys: null });
    light(true);
  });
  document.addEventListener("pointerdown", (ev) => {
    Object.assign(aim, { mouse: ev.pointerType === "mouse" ? aimed(ev.target) : null, keys: null });
    light(false);
  }, true);
  document.addEventListener("focusin", (ev) => {
    aim.keys = ev.target.matches && ev.target.matches(":focus-visible") ? aimed(ev.target) : null;
    light(true);
  });
  document.addEventListener("keydown", (ev) => {
    const id = ev.target.id || "";
    if (ev.key !== "Enter" || ev.metaKey || ev.ctrlKey || ev.isComposing || !id.startsWith("st-step-")) return;
    ev.preventDefault();
    VC.act("story-step-add", { after: id.slice(8) });
    VC.render();
  });

  VC.on("story-open", (el) => {
    const s = VC.state;
    const p = VC.project();
    const st = p && m.story(p, el.dataset.story);
    const sp = st && st.steps.find((x) => x.id === el.dataset.step);
    const els = sp ? linked(p, sp) : [];
    if (!els.length) return;
    pointed = null;
    view(s).peek = { story: st.id, step: sp.id };
    if (VC.route().name !== "project") { Object.assign(s.ui, { screen: els[0].screen, hl: els.map((e) => e.id) }); return; }
    VC.parts.showStep(p, st, sp);
    VC.go("project/design");
  });

  const busy = (s, p) => {
    const d = draftNow(s, p);
    if (!d || !dirty(p, d)) return false;
    VC.toast("Save or cancel the story you are editing first");
    s.ui.reveal = "st-editor";
    return true;
  };
  const open = (s, d) => { Object.assign(view(s), { draft: d, bad: false }); s.ui.focus = "st-title"; };
  VC.on("story-new", () => { const s = VC.state; const p = VC.project(); if (!busy(s, p)) open(s, blank(p)); });
  VC.on("story-edit", (el) => {
    const s = VC.state;
    const p = VC.project();
    const st = m.story(p, el.dataset.id);
    if (st && !busy(s, p)) open(s, draftOf(p, st));
  });
  VC.on("story-cancel", () => { Object.assign(view(VC.state), { draft: null, bad: false }); });

  VC.on("story-step-add", (el) => {
    const s = VC.state;
    const d = view(s).draft;
    const key = `n${(d.n += 1)}`;
    const after = d.steps.findIndex((sp) => sp.key === el.dataset.after);
    d.steps.splice(after < 0 ? d.steps.length : after + 1, 0, { key, text: "" });
    s.ui.focus = `st-step-${key}`;
  });
  VC.on("story-step-del", (el) => {
    const s = VC.state;
    const d = view(s).draft;
    const at = d.steps.findIndex((sp) => sp.key === el.dataset.key);
    d.steps.splice(at, 1);
    const next = d.steps[at] || d.steps[at - 1];
    s.ui.focus = next ? `st-x-${next.key}` : "st-add";
  });
  VC.on("story-step-move", (el) => {
    const s = VC.state;
    const d = view(s).draft;
    const at = d.steps.findIndex((sp) => sp.key === el.dataset.key);
    const to = at + Number(el.dataset.dir);
    if (at < 0 || to < 0 || to >= d.steps.length) return;
    d.steps.splice(to, 0, d.steps.splice(at, 1)[0]);
    if (to === 0) s.ui.focus = `st-down-${el.dataset.key}`;
    if (to === d.steps.length - 1) s.ui.focus = `st-up-${el.dataset.key}`;
  });

  const refused = (out) => VC.toast(out && out.error === "credits" ? "You have no points left. Saving the story alone is free." : out && out.error === "paused" ? m.blocked() : m.FAILED);
  VC.on("story-save", (el) => {
    const s = VC.state;
    const p = VC.project();
    const v = view(s);
    const d = draftNow(s, p);
    if (!d) return;
    if (!d.title.trim()) { v.bad = true; s.ui.focus = "st-title"; return; }
    const update = !!el.dataset.update;
    const was = d.id && m.story(p, d.id);
    if (!dirty(p, d) && !(update && was && was.stale)) { Object.assign(v, { draft: null, bad: false }); return; }
    const out = m.saveStory(p.id, d, update ? { update: true } : {});
    if (!out || out.error) { refused(out); return; }
    Object.assign(v, { draft: null, bad: false });
    if (out.send) v.sent.push({ pid: p.id, send: out.send, draft: d });
    else VC.toast(out.text, { act: "undo" });
    s.ui.reveal = `story-${(out.story || out.send.story).id}`;
  });
  VC.on("story-update", (el) => {
    const s = VC.state;
    const p = VC.project();
    const out = m.updateDesign(p.id, el.dataset.id);
    if (out.send) view(s).sent.push({ pid: p.id, send: out.send, draft: null });
    else refused(out);
  });
  VC.on("story-move", (el) => {
    const p = VC.project();
    const out = m.moveStory(p.id, el.dataset.id, Number(el.dataset.dir));
    if (!out) return;
    VC.toast(out.text, { act: "undo" });
    VC.state.ui.reveal = `story-${el.dataset.id}`;
  });
  VC.on("story-delete", (el) => {
    const out = m.deleteStory(VC.project().id, el.dataset.id);
    if (out) VC.toast(out.text, { act: "undo" });
  });
})();
