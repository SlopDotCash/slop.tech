/*
  slop.tech prototype core: the router, the render loop, the two top bars and the shared pieces every screen is built from.
  There is no sidebar. The data and every change to it are in data.js (VC.model).

  Screens
    VC.screen(name, { shell, title, render(state, route) -> html, enter?(state, route), segs?, ownPrimary?, signedIn? })
      shell: "public" (Home, Pricing, Sign in, Privacy), "app" (the slim top bar), "bare" (no chrome: the shared view, the payment pages).
      signedIn: the shell drawn instead while signed in (Pricing draws the slim top bar); addresses and the way back still follow shell.
      title: text, or (state) -> text, for the browser tab. A page draws its own h1.
      segs: the segments the address may carry (#projects/shared); any other goes to Projects with a notice naming the address (a bare screen draws its own).
    The workspace is one screen, "project", owned by this file. Its body is the chat beside one canvas:
      VC.pane(name, { title, render(state, project, route) -> html, enter?(state, route, project) })
      names: "chat" (always on the left), and the canvases "design", "stories", "app", "history" (#project/<name>).
    VC.part(name, fn) registers a piece another group draws inside its own screen; VC.parts.name(...) draws it ("" until registered).
      canvas(state, project, { mode, viewer })   workspace-design.js   also drawn by #shared/design
      storyList(state, project, { readOnly })    workspace-stories.js  also drawn by #shared/design
      buildNotice(state, project)                workspace-app.js      drawn by the workspace above every canvas
      sizePicker(state, { id })                  account.js            drawn by the composer and by Stories
      outOfCredits(state)                          account.js            drawn by the composer
      planCards(state, offers)                   account.js            drawn by #pricing and #billing
      staffReads(state)                          staff.js              drawn by #settings
  Routes: #name/segment/segment?key=value. VC.route() is { name, seg, segs, params, hash }. VC.go("project/app/domain").
    ?dialog=<name> on any address opens that dialog (the Share button goes to ?dialog=share); closing it removes the parameter.
    #project/... is the project in state.ui.project. Signed out, an "app" or "project" address goes to #signin.
  Markup talks back through data attributes, never inline handlers:
    data-go="name/segment?key=value"   navigate
    data-act="name" data-*="..."       run VC.on("name", (el, event, data) => ...); the view re-renders after it
                                       VC.act("name", data) runs the same action from code, with no render
    data-model="path.to.value"         two-way bind an input to VC.state without re-rendering; add data-model-live to re-render on every change
    <form data-submit="name">          run VC.on("name") on submit (Enter, or Cmd+Enter in a textarea)
    Every input a person types into carries data-model: a render rewrites the page, and only the state survives it.
  Overlays, one of each at a time:
    ui.menu(id, { button, label, items, kind, align })   items: { label, sub, icon, go | act, data, danger, current, disabled }, "sep", { head }
    VC.dialog(name, { title, wide?, render(state, arg) })  open: data-act="open-dialog" data-name data-arg, or VC.openDialog(name, arg); close: data-act="close-dialog"
    VC.popover(name, { label, render(state, arg) })        open: VC.openPopover(name, anchorSelector, arg); it sits beside the anchor and closes on Escape or a click outside
    VC.toast(text, { act, data, label }?)                  the second argument adds a button, "Undo" unless labelled, that runs act
    A dialog, popover or menu takes focus when it opens, and focus returns to what opened it. Arrow keys move through a menu.
  A render keeps focus (by id, else by the control's data attributes), the scroll of #view and of every [data-scroll="key"],
    and keeps a [data-stick-bottom="key"] list at its end unless the reader scrolled up.
    Set state.ui.focus to an element id to focus it after the next render, and state.ui.reveal to scroll one into view.
  The clock: VC.tick(fn) runs fn(state) once a second; return true to ask for a render. data-tick="key" regions are rewritten by VC.setText(key, html).
  The Demo tray (prototype only, outside #app): VC.demo(name, label(state), when(state, screen), run(state)).
  Per-screen CSS goes in src/screens/<file>.css, built on the tokens and classes in styles.css.
*/
const VC = (() => {
  const screens = {};
  const actions = {};
  const dialogs = {};
  const popovers = {};
  const panes = {};
  const registered = {};
  const parts = new Proxy(registered, { get: (all, name) => all[name] || (() => "") });
  const demos = [];
  const tickers = [];
  const painters = [];
  let state = {};
  let toastTimer = 0;
  let shown = { dialog: null, menu: null, popover: null };
  let opener = null;
  let rendering = false;
  let ticking = false;
  let dirty = false;
  let navigating = false;

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const get = (path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), state);
  const put = (path, value) => {
    const keys = path.split(".");
    const last = keys.pop();
    keys.reduce((o, k) => o[k], state)[last] = value;
  };
  const attrs = (data) => Object.entries(data || {}).filter(([, v]) => v != null).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("");

  const ICONS = {
    chat: "M4 5h16v11H9l-5 4z",
    comment: "M4 5h16v11H13l-5 4v-4H4z",
    design: "M4 5h16v12H4zM9 21h6M12 17v4",
    story: "M5 4h14v16H5zM9 9h6M9 13h6M9 17h3",
    app: "M12 3l7 7h-4v6H9v-6H5zM5 20h14",
    plus: "M12 5v14M5 12h14",
    up: "M6 15l6-6 6 6",
    down: "M6 9l6 6 6-6",
    x: "M6 6l12 12M18 6L6 18",
    check: "M5 12l5 5 9-10",
    arrow: "M5 12h14M13 6l6 6-6 6",
    back: "M19 12H5M11 6l-6 6 6 6",
    undo: "M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 010 11H11",
    redo: "M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 000 11H13",
    history: "M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4M12 8v4l3 2",
    link: "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1",
    out: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
    signout: "M10 4H5v16h5M15 8l4 4-4 4M19 12H9",
    key: "M7.5 15.5a3.5 3.5 0 110-7 3.5 3.5 0 010 7zM11 12h10M18 12v3M15 12v2",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
    more: "M4 12a2 2 0 104 0 2 2 0 00-4 0zM10 12a2 2 0 104 0 2 2 0 00-4 0zM16 12a2 2 0 104 0 2 2 0 00-4 0z",
    stop: "M6.5 6.5h11v11h-11z",
    pencil: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
    send: "M4 12l16-8-6 16-3-6z",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6z",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
    globe: "M12 3a9 9 0 110 18 9 9 0 010-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
    lock: "M6 11h12v9H6zM8 11V8a4 4 0 018 0v3",
    people: "M8 5a3 3 0 110 6 3 3 0 010-6zM2 20c0-3 2.7-5.5 6-5.5S14 17 14 20M17 6a2.5 2.5 0 110 5M16 14.6c3 .3 6 2.4 6 5.4",
    person: "M12 4a3 3 0 110 6 3 3 0 010-6zM5 20c0-3.3 3.1-6 7-6s7 2.7 7 6",
    gear: "M12 9a3 3 0 110 6 3 3 0 010-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
    card: "M3 6h18v12H3zM3 10h18M7 15h4",
    help: "M12 3a9 9 0 110 18 9 9 0 010-18zM9.5 9.5a2.5 2.5 0 114 2c-.9.6-1.5 1.1-1.5 2.2M12 17h.01",
    download: "M12 4v11M7 11l5 5 5-5M5 20h14",
    cloud: "M7 18a4 4 0 01-.6-7.96A6 6 0 0118 9.5 4.25 4.25 0 0117.5 18z",
    restore: "M4 12a8 8 0 108-8 8 8 0 00-6 2.7M4 4v4h4",
    mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  };
  const FILLED = new Set(["stop", "more"]);

  const ui = {
    esc,
    icon: (name, size = 16) => (FILLED.has(name)
      ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`
      : `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ICONS.app}"/></svg>`),
    usd: (cents) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`,
    plural: (n, word) => `${n.toLocaleString("en-US")} ${n === 1 ? word : word === "person" ? "people" : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`,
    cap: (t) => t.charAt(0).toUpperCase() + t.slice(1),
    first: (name) => name.split(" ")[0],
    isEmail: (t) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t),
    phone: () => matchMedia("(max-width: 767px)").matches,
    save: (name, text, type) => {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([text], { type }));
      a.download = name;
      a.click();
    },
    credits: (n) => `${(n / 0.3).toLocaleString("en-US", { maximumFractionDigits: 7 })} ${n === 0.3 ? "point" : "points"}`,
    list: (words) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`),
    ago: (minutes) => (minutes < 1 ? "just now" : minutes < 60 ? `${ui.plural(Math.round(minutes), "minute")} ago` : minutes < 1440 ? `${ui.plural(Math.round(minutes / 60), "hour")} ago` : `${ui.plural(Math.round(minutes / 1440), "day")} ago`),
    dur: (seconds) => (seconds < 60 ? `${Math.round(seconds)}s` : `${Math.floor(seconds / 60)}m ${String(Math.round(seconds % 60)).padStart(2, "0")}s`),
    dot: (tone, label) => `<span class="dot ${tone}" role="img" aria-label="${esc(label || tone)}" title="${esc(label || tone)}"></span>`,
    meter: (value, max, tone = "", label = "", text = "") =>
      `<div class="meter ${tone}" role="meter" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}" aria-label="${esc(label)}"${text ? ` aria-valuetext="${esc(text)}"` : ""}><i style="width:${Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0)).toFixed(1)}%"></i></div>`,
    avatar: (name, cls = "") => `<span class="avatar ${cls}" title="${esc(name)}">${esc(name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase())}</span>`,
    btn: (label, act, opts = {}) => {
      const hook = opts.go ? ` data-go="${esc(opts.go)}"` : act ? ` data-act="${act}"` : "";
      const words = opts.label || (opts.dot ? `${label}. ${opts.dot}` : "");
      return `<button type="${opts.submit ? "submit" : "button"}" class="btn ${opts.kind || ""} ${opts.size || ""}"${opts.id ? ` id="${opts.id}"` : ""}${opts.desc ? ` aria-describedby="${opts.desc}"` : ""}${hook}${attrs(opts.data)}${opts.disabled ? " disabled" : ""}${words ? ` aria-label="${esc(words)}"` : ""}${opts.title ? ` title="${esc(opts.title)}"` : ""}>${opts.icon ? ui.icon(opts.icon) : ""}${label ? `<span>${esc(label)}</span>` : ""}${opts.dot ? `<span class="dot wait" aria-hidden="true" title="${esc(opts.dot)}"></span>` : ""}</button>`;
    },
    seg: (model, options, opts = {}) => {
      const current = get(model);
      return `<div class="seg" role="group"${opts.label ? ` aria-label="${esc(opts.label)}"` : ""}>${options.map(([value, label, icon]) => `<button type="button" data-act="${opts.act || "set"}" data-path="${model}" data-value="${esc(value)}" aria-pressed="${String(current) === String(value)}">${icon ? ui.icon(icon, 14) : ""}${esc(label)}</button>`).join("")}</div>`;
    },
    field: (label, control, note = "") => `<label class="field"><span>${esc(label)}</span>${control}${note ? `<span class="field-note">${esc(note)}</span>` : ""}</label>`,
    input: (o) => `<input class="input${o.cls ? ` ${o.cls}` : ""}" id="${o.id}" type="${o.type || "text"}" data-model="${o.model}"${o.live ? " data-model-live" : ""} value="${esc(get(o.model) ?? "")}"${o.placeholder ? ` placeholder="${esc(o.placeholder)}"` : ""}${o.label ? ` aria-label="${esc(o.label)}"` : ""}${o.invalid ? ' aria-invalid="true"' : ""} autocomplete="${o.autocomplete || "off"}">`,
    toggle: (o) => `<label class="row between toggle"><span class="stack tight"><span>${esc(o.label)}</span>${o.note ? `<span class="small quiet">${esc(o.note)}</span>` : ""}</span><input type="checkbox" class="switch" role="switch"${o.id ? ` id="${o.id}"` : ""}${o.act ? ` data-act="${o.act}"${attrs(o.data)}` : ` data-model="${o.model}"`}${(o.act ? o.on : get(o.model)) ? " checked" : ""}></label>`,
    copy: (text, label = "Copy link") => `<div class="copyrow"><span class="clip grow">${esc(text)}</span><button type="button" class="btn sm" data-act="copy" data-text="${esc(text)}">${ui.icon("copy", 14)}<span>${esc(label)}</span></button></div>`,
    chip: (o) => `<span class="chip${o.gone ? " gone" : ""}"${o.id ? ` data-chip="${esc(o.id)}"` : ""}>${ui.icon("comment", 14)}<span class="chip-text"><strong class="clip">${esc(o.label)}</strong><span class="clip">${esc(o.text)}</span></span>${o.remove ? `<button type="button" class="plain chip-x" data-act="${o.remove}"${attrs(o.data)} aria-label="Remove the comment on ${esc(o.label)}">${ui.icon("x", 12)}</button>` : ""}</span>`,
    confirm: (o) => `<div class="stack loose"><p>${esc(o.text)}</p>${o.more || ""}<div class="row end">${ui.btn(o.cancel || "Cancel", "close-dialog", { kind: "ghost" })}${ui.btn(o.button, o.act, { kind: o.kind || "destructive", data: o.data })}</div></div>`,
    empty: (text, action = "") => `<div class="empty"><p class="quiet">${esc(text)}</p>${action}</div>`,
    disclosure: (id, summary, body, open = false) => `<details class="disclosure" data-disclosure="${esc(id)}"${open || state.ui.open[id] ? " open" : ""}><summary>${summary}</summary><div class="disclosure-body">${body}</div></details>`,
    composer: (o) => `<form class="composer" data-submit="${o.submit}"><label class="sr" for="${o.id}">${esc(o.label || o.placeholder)}</label><textarea id="${o.id}" data-model="${o.model}" placeholder="${esc(o.placeholder)}">${esc(get(o.model) ?? "")}</textarea>
        <div class="row between">${o.left || "<span></span>"}<button type="submit" class="btn primary">${ui.icon(o.icon || "arrow", 14)}<span>${esc(o.verb || "Send")}</span></button></div></form>`,
    menu: (id, opts) => {
      const open = state.ui.menu === id;
      const item = (x) => (x === "sep" ? "<hr>" : x.head ? `<span class="menu-head stack tight">${x.sub ? `<strong>${esc(x.head)}</strong><span class="tiny quiet">${esc(x.sub)}</span>` : esc(x.head)}</span>`
        : `<button type="button" role="${x.current == null ? "menuitem" : "menuitemradio"}"${x.go ? ` data-go="${esc(x.go)}"` : ` data-act="${x.act}"`}${attrs(x.data)}${x.danger ? ' class="danger"' : ""}${x.disabled ? " disabled" : ""}${x.current == null ? "" : ` aria-checked="${!!x.current}"`}>${x.icon ? ui.icon(x.icon) : ""}<span class="stack tight grow"><span>${esc(x.label)}</span>${x.sub ? `<span class="tiny quiet">${esc(x.sub)}</span>` : ""}</span>${x.current ? ui.icon("check", 14) : ""}</button>`);
      return `<div class="menu-wrap"><button type="button" class="${opts.kind ?? "btn ghost"}" data-act="menu" data-id="${esc(id)}" aria-haspopup="menu" aria-expanded="${open}"${opts.label ? ` aria-label="${esc(opts.label)}"` : ""}>${opts.button}</button>
        ${open ? `<div class="menu-pop${opts.align === "left" ? " left" : ""}" role="menu">${opts.items.filter(Boolean).map(item).join("")}</div>` : ""}</div>`;
    },
  };

  const api = {};
  const model = () => api.model;
  const project = () => state.projects.find((p) => p.id === state.ui.project) || null;

  const parse = (hash) => {
    const raw = String(hash || "").replace(/^#/, "");
    const q = raw.indexOf("?");
    const [name, ...segs] = (q < 0 ? raw : raw.slice(0, q)).split("/");
    const kept = segs.filter(Boolean);
    return { name, seg: kept[0] || null, segs: kept, params: Object.fromEntries(new URLSearchParams(q < 0 ? "" : raw.slice(q + 1))), hash: raw };
  };
  const route = () => parse(location.hash);
  const current = () => { const { name } = route(); return screens[name] ? name : "home"; };
  const TABS = [["design", "Design"], ["stories", "Stories"], ["app", "App"]];
  const ICON_OF = { design: "design", stories: "story", app: "app" };
  const tab = () => { const r = route(); return r.name === "project" && panes[r.seg] && r.seg !== "chat" ? r.seg : "design"; };

  /* The slim top bar of every signed-in page: the logo to Projects, the credits left, the account menu. */
  const reconnecting = () => (state.ui.offline ? `<span class="row tight small tone-warn nowrap" role="status">${ui.dot("wait", "Reconnecting")}<span>Reconnecting</span></span>` : "");
  const creditsLeft = () => {
    const n = model().creditsLeft();
    const held = model().creditsHeld();
    return `<a class="calls" href="#billing" data-go="billing"${held ? ` title="${esc(`${held} points set aside for what is running now`)}"` : ""}><span class="num" data-tick="calls">${n.toLocaleString("en-US")}</span> points left</a>`;
  };
  const accountMenu = () => {
    const me = state.me;
    return ui.menu("account", {
      kind: "plain avatar-btn", button: ui.avatar(me.name), label: `${me.name}, account`,
      items: [
        { head: me.name, sub: me.email },
        "sep",
        ...(model().teams().length ? [
          { head: "Show the projects of" },
          { label: "Just me", icon: "person", act: "set-team", data: { id: "" }, current: !state.ui.team },
          ...model().teams().map((t) => ({ label: t.name, icon: "people", act: "set-team", data: { id: t.id }, current: state.ui.team === t.id })),
          "sep",
        ] : []),
        { label: "Plan and billing", go: "billing", icon: "card" },
        { label: "People", go: "people", icon: "people" },
        { label: "Settings", go: "settings", icon: "gear" },
        { label: "Help", go: "help", icon: "help" },
        "sep",
        { label: "Sign out", act: "sign-out", icon: "signout" },
      ],
    });
  };
  const brand = (go, label) => `<a class="brand" href="#${go}" data-go="${go}" aria-label="${label}">${ui.icon("cloud", 22)}<span class="wordmark">slop.tech</span></a>`;
  const appBar = (name) => `<header class="topbar">${brand("projects", "slop.tech, your projects")}<div class="row right topbar-right">${reconnecting()}${name === "pricing" ? '<a href="#billing" data-go="billing">Plan and billing</a>' : creditsLeft()}${accountMenu()}</div></header>`;

  /* Inside a project: back, the project's name and menu, Undo and Redo, the three tabs, who is here, Share and the one primary button. */
  const PRIMARY = { create: "app-create", update: "app-update", publish: "app-publish", open: "app-open" };
  const projectBar = () => {
    const p = project();
    const m = model();
    const owner = m.access(p) === "owner";
    const undo = m.undoable(p);
    const redo = m.redoable(p);
    const st = m.appState(p);
    const here = tab();
    const side = panes[here]?.title || "";
    const lit = route().seg === "history" ? state.ui.lastTab || "design" : route().seg;
    const made = p.doc.screens.length > 0;
    const name = m.setupText(p) ? `<span class="clip">${esc(p.name)}</span>` : ui.menu("project-name", {
      kind: "plain pbar-name", align: "left", label: `${p.name}, project menu`,
      button: `<span class="clip">${esc(p.name)}</span>${ui.icon("down", 14)}`,
      items: [
        { label: "Rename", act: "open-dialog", data: { name: "rename-project", arg: p.id } },
        { label: "Duplicate", act: "project-duplicate", data: { id: p.id } },
        { label: "Version history", go: "project/history" },
        { label: "Download a copy", act: "project-download" },
        owner && "sep",
        owner && { label: "Delete", act: "open-dialog", data: { name: "delete-project", arg: p.id }, danger: true },
      ],
    });
    const step = (act, r, word) => `<button type="button" class="btn ghost icon" data-act="${act}" aria-label="${word}" title="${esc(r ? `${word}: ${m.revText(r)}` : word)}"${r ? "" : " disabled"}>${ui.icon(act)}</button>`;
    const short = st.credits && !m.canAfford(st.credits * 2000000);
    const primary = !made || here === "app" ? ""
      : st.locked ? ui.btn("See plans", null, { go: "pricing", size: "sm", title: "Creating the app comes with the paid plans" })
      : st.key === "building" ? ui.btn(st.label, null, { go: "project/app", size: "sm", kind: "primary" })
      : ui.btn(st.label, PRIMARY[st.key], { size: "sm", kind: short ? "" : "primary", dot: st.dot, title: st.credits ? `${st.label} · ${ui.credits(st.credits)}` : "" });
    return `<header class="topbar pbar"><h1 class="sr">${esc(p.name)}</h1>
      <div class="pbar-left"><a class="btn ghost icon" href="#projects" data-go="projects" aria-label="Back to Projects">${ui.icon("back")}</a>${name}<span class="row tight">${step("undo", undo, "Undo")}${step("redo", redo, "Redo")}</span></div>
      <nav class="pbar-tabs" aria-label="Project">${TABS.map(([id, label]) => `<a href="#project/${id}" data-act="open-tab" data-tab="${id}"${lit === id ? ' aria-current="page"' : ""}>${label}</a>`).join("")}</nav>
      <nav class="ws-switch" aria-label="Chat or ${esc(side)}" data-story='spec/web/index.md, "Story: Work on the design on its canvas"' data-quint="switchSide">${ui.seg("ui.side", [["chat", "Chat", "chat"], ["canvas", side, ICON_OF[here] || "history"]], { act: "ws-side" })}</nav>
      <div class="pbar-end">
        <div class="pbar-right"><span class="presence" aria-label="Here now">${p.present.filter((id) => id !== state.meId).slice(0, 3).map((id) => ui.avatar(m.person(id).name)).join("")}</span>${made ? ui.btn("Share", null, { go: `project/${lit}?dialog=share`, size: "sm" }) : ""}${primary}</div>
        <div class="pbar-meta">${reconnecting()}${creditsLeft()}${accountMenu()}</div>
      </div>
    </header>`;
  };

  const paused = () => (state.me.suspended ? `<div class="banner" role="status">${ui.dot("wait", "Paused")}<span class="grow">Your account is paused: ${esc(state.me.suspended.why)}. You can still open, share and download everything. Nothing new starts until it is back to normal.</span><a href="#help" data-go="help">Ask a person</a></div>` : "");
  const ownPrimary = (name) => { const own = screens[name].ownPrimary; return typeof own === "function" ? own(state) : !!own; };
  const publicNav = (name) => `<header class="public-nav">${brand("home", "slop.tech")}
      <nav class="links" aria-label="Site"><a href="#pricing" data-go="pricing"${name === "pricing" ? ' aria-current="page"' : ""}>Pricing</a>
        ${state.signedIn ? ui.btn("Projects", null, { go: "projects", kind: ownPrimary(name) ? "" : "primary", size: "sm" }) : name === "signin" ? "" : ui.btn("Sign in", null, { go: "signin", kind: ownPrimary(name) ? "" : "primary", size: "sm" })}
      </nav></header>`;

  const chrome = (name, screen, body) => {
    const shell = (state.signedIn && screen.signedIn) || screen.shell;
    if (shell === "bare") return body;
    if (shell === "public") return `<div class="public">${publicNav(name)}<main class="public-body">${body}</main><footer class="public-foot small"><a href="#privacy" data-go="privacy"${name === "privacy" ? ' aria-current="page"' : ""}>Privacy</a></footer></div>`;
    const flush = shell === "project";
    return `<div class="shell">${flush ? projectBar() : appBar(name)}${paused()}<main class="view${flush ? " flush" : ""}" id="view">${body}</main></div>`;
  };

  const overlays = () => {
    let out = "";
    const d = state.ui.dialog && dialogs[state.ui.dialog];
    if (d) {
      const title = typeof d.title === "function" ? d.title(state, state.ui.dialogArg) : d.title;
      out += `<div class="overlay" data-act="close-dialog" data-self="1"><div class="dialog ${d.wide ? "wide" : ""}" role="dialog" aria-modal="true" tabindex="-1" aria-label="${esc(title)}" data-scroll="dialog"><div class="row between"><h2>${esc(title)}</h2>${ui.btn("", "close-dialog", { kind: "ghost icon", icon: "x", label: "Close" })}</div>${d.render(state, state.ui.dialogArg)}</div></div>`;
    }
    const po = state.ui.popover;
    if (po && popovers[po.name]) out += `<div class="popover" role="dialog" tabindex="-1" aria-label="${esc(popovers[po.name].label || po.name)}" style="visibility:hidden">${popovers[po.name].render(state, po.arg)}</div>`;
    return out;
  };

  const placeMenu = () => {
    const menu = document.querySelector("#app .menu-pop");
    if (!menu) return;
    const { top, bottom } = menu.parentElement.getBoundingClientRect();
    const below = innerHeight - bottom;
    const up = below < menu.scrollHeight + 12 && top > below;
    menu.classList.toggle("up", up);
    menu.style.maxHeight = `${Math.max(0, (up ? top : below) - 12)}px`;
  };
  const placePopover = () => {
    const el = document.querySelector("#app > .popover");
    const po = state.ui.popover;
    if (!el || !po) return;
    const anchor = document.querySelector(po.anchor);
    if (!anchor) { state.ui.popover = null; el.remove(); return; }
    const r = anchor.getBoundingClientRect();
    const below = r.bottom + 8 + el.offsetHeight <= innerHeight || r.top - 8 - el.offsetHeight < 8;
    el.style.left = `${Math.max(8, Math.min(r.left, innerWidth - el.offsetWidth - 8))}px`;
    el.style.top = `${Math.max(8, below ? Math.min(r.bottom + 8, innerHeight - el.offsetHeight - 8) : r.top - 8 - el.offsetHeight)}px`;
    el.style.visibility = "visible";
  };
  const fitThumbs = () => document.querySelectorAll(".thumb").forEach((el) => { if (el.clientWidth) el.style.setProperty("--k", (el.clientWidth / 960).toFixed(4)); });

  const keyOf = (el) => {
    if (!el || !el.dataset) return null;
    if (el.id) return { id: el.id };
    return Object.keys(el.dataset).length ? { tag: el.tagName, data: JSON.stringify(el.dataset) } : null;
  };
  const byKey = (root, key) => {
    if (!key) return null;
    return key.id ? document.getElementById(key.id) : [...root.querySelectorAll(key.tag)].find((el) => JSON.stringify(el.dataset) === key.data);
  };

  const failedBody = () => `<div class="page narrow"><div class="well row wrap" role="alert">${ui.dot("fail", "failed")}<span class="grow">This page didn't load. Check your connection and try again.</span>${ui.btn("Retry", "load-retry", { size: "sm" })}</div></div>`;
  const loadingBody = () => `<div class="page narrow"><div class="card stack" aria-busy="true" aria-label="Loading">${[64, 42, 56].map((w) => `<span class="placeholder" style="width:${w}%"></span>`).join("")}</div></div>`;

  const render = () => {
    if (ticking || rendering) { dirty = true; return; }
    rendering = true;
    try { paint(); } finally { rendering = false; }
  };
  const paint = () => {
    const root = document.getElementById("app");
    const r = route();
    const name = current();
    const screen = screens[name];
    const same = root.dataset.screen === name;
    const active = document.activeElement;
    const held = keyOf(active);
    let sel = null;
    try { if (held && typeof active.selectionStart === "number") sel = [active.selectionStart, active.selectionEnd]; } catch (e) { sel = null; }
    const scrolls = same ? [...root.querySelectorAll("#view, [data-scroll]")].map((el) => [el.id || el.dataset.scroll, el.scrollLeft, el.scrollTop]) : [];
    const lists = same ? [...root.querySelectorAll("[data-stick-bottom]")].map((el) => ({ key: el.dataset.stickBottom, count: el.childElementCount, top: el.scrollTop, atEnd: el.scrollHeight - el.scrollTop - el.clientHeight < 8 })) : [];
    const body = state.ui.failed === name ? failedBody() : state.ui.loading === name ? loadingBody() : screen.render(state, r);
    root.innerHTML = chrome(name, screen, body) + overlays();
    root.dataset.screen = name;
    const title = typeof screen.title === "function" ? screen.title(state, r) : screen.title;
    document.title = title ? `${title} · slop.tech` : "slop.tech";
    scrolls.forEach(([key, left, top]) => { const el = key === "view" ? document.getElementById("view") : root.querySelector(`[data-scroll="${key}"]`); if (el) { el.scrollLeft = left; el.scrollTop = top; } });
    root.querySelectorAll("[data-stick-bottom]").forEach((el, i) => {
      const was = lists[i];
      el.scrollTop = was && !was.atEnd && was.key === el.dataset.stickBottom && was.count === el.childElementCount ? was.top : el.scrollHeight;
    });
    const reveal = state.ui.reveal && document.getElementById(state.ui.reveal);
    state.ui.reveal = null;
    if (reveal) reveal.scrollIntoView({ block: "nearest" });
    if (root.querySelector(".shell")) document.scrollingElement.scrollTop = 0;
    placeMenu();
    fitThumbs();
    painters.forEach((fn) => fn(state, name));
    placePopover();

    const { dialog, menu } = state.ui;
    const popover = state.ui.popover ? `${state.ui.popover.name} ${state.ui.popover.anchor}` : null;
    if (dialog) [...root.children].forEach((el) => { el.inert = !el.matches(".overlay, .popover"); });
    const opened = popover && popover !== shown.popover ? ".popover" : dialog && dialog !== shown.dialog ? ".dialog" : menu && menu !== shown.menu ? ".menu-pop" : null;
    if (opened && !shown.dialog && !shown.popover && !shown.menu) opener = held;
    const closed = (shown.dialog || shown.popover || shown.menu) && !dialog && !popover && !menu;
    shown = { dialog, menu, popover };
    const wanted = state.ui.focus && document.getElementById(state.ui.focus);
    state.ui.focus = null;
    const back = !wanted && !opened && byKey(root, held);
    const first = opened && (root.querySelector(`${opened} :is(input, textarea, select):not([type="checkbox"])`) || root.querySelector(opened === ".dialog" ? opened : `${opened} button:not([disabled])`) || root.querySelector(opened));
    const target = wanted || first || back || (closed && byKey(root, opener));
    if (closed) opener = null;
    if (!target) return;
    target.focus({ preventScroll: target === back });
    if (back && sel && target.setSelectionRange) try { target.setSelectionRange(sel[0], sel[1]); } catch (e) { sel = null; }
  };

  const clearToast = () => { clearTimeout(toastTimer); document.getElementById("toasts").innerHTML = ""; };
  const toast = (text, undo) => {
    const box = document.getElementById("toasts");
    if (!box) return;
    box.innerHTML = `<div class="toast"><span>${esc(text)}</span>${undo ? `<button type="button" class="plain toast-act" data-act="${undo.act}"${attrs(undo.data)}>${esc(undo.label || "Undo")}</button>` : ""}</div>`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(clearToast, undo ? 8000 : 2600);
  };

  /* Where an address that cannot be shown goes instead, and what the person is told. */
  const DEEPER = { app: ["domain"] };
  const redirect = (r) => {
    const screen = screens[r.name];
    const lost = ["projects", `There is no page at ${[r.name, ...r.segs].join("/")}`];
    if (!screen) return state.signedIn ? (r.name ? lost : ["projects", null]) : ["home", null];
    if ((screen.shell === "app" || screen.shell === "project") && !state.signedIn) return ["signin", null];
    if (r.name === "project") {
      const p = project();
      if (!p || p.deletedDays != null) return ["projects", p ? `${p.name} is not there any more` : "That project is not there any more"];
      if (!model().canEdit(p)) return ["shared/design", null];
      if (!r.seg) return ["project/design", null];
      if (!panes[r.seg] || r.seg === "chat" || r.segs.slice(1).some((x, i) => (DEEPER[r.seg] || [])[i] !== x)) return lost;
    }
    if (screen.segs && (r.segs.length > 1 || (r.seg && !screen.segs.includes(r.seg)))) return screen.shell === "bare" ? null : lost;
    return null;
  };
  const enter = () => {
    for (let i = 0; i < 3; i += 1) {
      const to = redirect(route());
      if (!to) break;
      history.replaceState(null, "", `#${to[0]}`);
      if (to[1]) toast(to[1]);
    }
    const r = route();
    const screen = screens[r.name];
    if (r.name === "project" && r.seg !== "history") state.ui.lastTab = r.seg;
    if (r.name === "project") state.ui.back = r.hash.replace(/\?.*$/, "");
    else if (screen.shell === "app") state.ui.back = null;
    if (state.ui.failed !== r.name) state.ui.failed = null;
    if (state.ui.failNext && screen.shell !== "public") Object.assign(state.ui, { failNext: false, failed: r.name });
    if (r.params.dialog && dialogs[r.params.dialog]) Object.assign(state.ui, { dialog: r.params.dialog, dialogArg: r.params.arg || null });
    if (screen.enter) screen.enter(state, r);
  };
  const go = (target) => {
    Object.assign(state.ui, { dialog: null, dialogArg: null, menu: null, popover: null });
    const was = location.href;
    location.hash = target;
    navigating = location.href !== was;
    if (!navigating) { enter(); render(); }
  };

  const on = (name, fn) => { actions[name] = fn; };
  const act = (name, data = {}) => actions[name] && actions[name]({ dataset: data }, null, data);
  const setText = (key, html) => { if (!state.ui.offline) document.querySelectorAll(`[data-tick="${key}"]`).forEach((el) => { el.innerHTML = html; }); };
  const setTheme = (mode) => {
    state.ui.theme = mode;
    if (mode === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = mode;
  };
  const openDialog = (name, arg = null) => { Object.assign(state.ui, { dialog: name, dialogArg: arg, menu: null, popover: null }); };
  const closeDialog = () => {
    Object.assign(state.ui, { dialog: null, dialogArg: null });
    const r = route();
    if (!r.params.dialog) return;
    const { dialog, arg, ...rest } = r.params;
    const q = new URLSearchParams(rest).toString();
    history.replaceState(null, "", `#${[r.name, ...r.segs].join("/")}${q ? `?${q}` : ""}`);
  };
  const openPopover = (name, anchor, arg = null) => { state.ui.popover = { name, anchor, arg }; state.ui.menu = null; };
  const closePopover = () => { state.ui.popover = null; };

  on("set", (el) => {
    const raw = el.dataset.value;
    put(el.dataset.path, raw === "true" ? true : raw === "false" ? false : /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw);
  });
  on("menu", (el) => { state.ui.menu = state.ui.menu === el.dataset.id ? null : el.dataset.id; });
  on("set-theme", (el) => setTheme(el.dataset.value));
  on("open-dialog", (el) => openDialog(el.dataset.name, el.dataset.arg || null));
  on("close-dialog", closeDialog);
  on("open-popover", (el) => openPopover(el.dataset.name, el.dataset.anchor, el.dataset.arg || null));
  on("close-popover", closePopover);
  on("copy", async (el) => {
    try {
      await navigator.clipboard.writeText(el.dataset.text);
      toast("Copied");
    } catch {
      toast("Copy failed. Select the text and copy it manually.");
    }
  });
  on("toast", (el) => toast(el.dataset.text));
  on("load-retry", () => { Object.assign(state.ui, { failed: null, loading: current() }); });
  on("open-project", (el) => {
    const p = model().openProject(el.dataset.id);
    if (p) go(model().canEdit(p) ? "project/design" : "shared/design");
  });
  on("open-tab", (el) => { state.ui.side = "canvas"; go(`project/${el.dataset.tab}`); });
  on("ws-side", (el) => {
    state.ui.side = el.dataset.value;
    if (state.ui.side === "chat" && document.querySelector('#toasts [data-act="design-chat"]')) clearToast();
  });
  on("set-team", (el) => { state.ui.team = el.dataset.id || null; go("projects"); });
  on("sign-out", () => { model().signOut(); toast("Signed out"); go("home"); });
  on("undo", () => {
    const p = project();
    const r = p && model().undo(p.id);
    if (r) toast(model().undoWords(r, false), { act: "redo", label: "Redo" });
  });
  on("redo", () => {
    const p = project();
    const r = p && model().redo(p.id);
    if (r) toast(model().undoWords(r, true), { act: "undo", label: "Undo" });
  });

  /* The workspace: the chat on the left, the chosen canvas on the right; on a phone the two are a switch. */
  screens.project = {
    shell: "project",
    title: () => { const p = project(); return p ? `${p.name} · ${(panes[tab()] || {}).title || ""}` : "Project"; },
    enter: (s, r) => {
      const p = project();
      if (panes.chat && panes.chat.enter) panes.chat.enter(s, r, p);
      if (panes[r.seg] && panes[r.seg].enter) panes[r.seg].enter(s, r, p);
    },
    render: (s, r) => {
      const p = project();
      const here = panes[tab()];
      return `<div class="ws" data-side="${s.ui.side}">
        <section class="ws-chat" aria-label="Chat">${panes.chat ? panes.chat.render(s, p, r) : ""}</section>
        <section class="ws-canvas" aria-label="${esc(here ? here.title : "")}" data-scroll="canvas-${tab()}">${parts.buildNotice(s, p)}${here ? here.render(s, p, r) : ""}</section>
      </div>`;
    },
  };

  const pulse = () => {
    ticking = true;
    let again = false;
    tickers.forEach((fn) => { if (fn(state)) again = true; });
    ticking = false;
    if (state.ui.loading) { state.ui.loading = null; again = true; }
    if (again || dirty) { dirty = false; render(); }
  };

  const typing = (el) => !!el && (el.tagName === "TEXTAREA" || el.isContentEditable || (el.tagName === "INPUT" && !["checkbox", "radio", "range", "button", "submit"].includes(el.type)));
  const boot = (seed) => {
    state = seed;
    document.body.insertAdjacentHTML("beforeend", '<div class="toasts" id="toasts" role="status"></div>');
    if (state.ui.theme !== "system") setTheme(state.ui.theme);
    document.addEventListener("click", (ev) => {
      if (!ev.target.closest("#app, #toasts")) return;
      const goEl = ev.target.closest("[data-go]");
      let actEl = ev.target.closest("[data-act]");
      if (actEl && actEl.dataset.self && ev.target !== actEl) actEl = null;
      const { menu, popover } = state.ui;
      if (menu && !(actEl && actEl.dataset.act === "menu")) state.ui.menu = null;
      if (popover && !ev.target.closest(".popover")) state.ui.popover = null;
      if (ev.target.closest(".toast-act")) clearToast();
      if (actEl && (!goEl || !actEl.contains(goEl) || actEl === goEl)) {
        const fn = actions[actEl.dataset.act];
        if (fn) {
          if (actEl.tagName === "A") ev.preventDefault();
          fn(actEl, ev, actEl.dataset);
          if (!navigating) render();
          return;
        }
      }
      if (goEl) { ev.preventDefault(); go(goEl.dataset.go); return; }
      if (menu || (popover && !state.ui.popover)) render();
    });
    document.addEventListener("toggle", (ev) => {
      const d = ev.target;
      if (d.dataset && d.dataset.disclosure) state.ui.open[d.dataset.disclosure] = d.open;
    }, true);
    const bind = (ev) => {
      const el = ev.target.closest("[data-model]");
      if (!el) return;
      const text = typing(el);
      if (text && ev.type === "change") return;
      put(el.dataset.model, el.type === "checkbox" ? el.checked : el.type === "range" || el.type === "number" ? Number(el.value) : el.value);
      if (el.hasAttribute("data-model-live") || (!text && ev.type === "change")) render();
    };
    document.addEventListener("input", bind);
    document.addEventListener("change", bind);
    document.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const fn = actions[ev.target.dataset.submit];
      if (!fn) return;
      fn(ev.target, ev, ev.target.dataset);
      if (!navigating) render();
    });
    document.addEventListener("keydown", (ev) => {
      const u = state.ui;
      if (ev.key === "Escape" && (u.popover || u.menu || u.dialog)) {
        if (u.popover) u.popover = null;
        else if (u.menu) u.menu = null;
        else closeDialog();
        render();
        return;
      }
      if ((ev.metaKey || ev.ctrlKey) && ev.key.toLowerCase() === "z" && route().name === "project" && !u.dialog && !typing(ev.target)) {
        ev.preventDefault();
        act(ev.shiftKey ? "redo" : "undo");
        render();
        return;
      }
      if (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey)) {
        const form = ev.target.closest && ev.target.closest("form[data-submit]");
        if (form) form.requestSubmit();
        return;
      }
      const list = ev.target.closest && ev.target.closest(".menu-wrap, .popover");
      if (!list || !["ArrowDown", "ArrowUp", "Home", "End"].includes(ev.key) || typing(ev.target)) return;
      const items = [...list.querySelectorAll('.menu-pop button:not([disabled]), [role="menuitem"]:not([disabled])')];
      if (!items.length) return;
      ev.preventDefault();
      const at = items.indexOf(document.activeElement);
      const next = ev.key === "Home" ? 0 : ev.key === "End" ? items.length - 1 : (at + (ev.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      items[at < 0 && ev.key === "ArrowUp" ? items.length - 1 : next].focus();
    });
    document.addEventListener("scroll", placePopover, true);
    window.addEventListener("resize", () => { fitThumbs(); placeMenu(); placePopover(); });
    window.addEventListener("hashchange", () => {
      if (!navigating) Object.assign(state.ui, { dialog: null, dialogArg: null, popover: null });
      navigating = false;
      state.ui.menu = null;
      enter();
      render();
    });
    setInterval(pulse, 1000);
    enter();
    render();
  };

  Object.defineProperty(api, "state", { get: () => state });
  return Object.assign(api, {
    ui, esc, on, act, go, toast, render, boot, route, current, tab, project, setText, publicNav,
    openDialog, closeDialog, openPopover, closePopover, parts, demos,
    afterRender: (fn) => painters.push(fn),
    screen: (name, def) => { screens[name] = def; },
    pane: (name, def) => { panes[name] = def; },
    part: (name, fn) => { registered[name] = fn; },
    dialog: (name, def) => { dialogs[name] = def; },
    popover: (name, def) => { popovers[name] = def; },
    tick: (fn) => tickers.push(fn),
    demo: (name, label, when, run) => demos.push({ name, label, when, run }),
  });
})();
