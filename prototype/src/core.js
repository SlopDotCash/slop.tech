/*
  slop.tech prototype core.

  A screen is VC.screen(name, { shell, title, render(state) -> html, flush?, live?, enter?, sheet? }).
    shell: "public" (marketing nav), "app" (rail and the organization top bar), "project" (rail, the project top bar and, on phones, the bottom tab bar),
           "bare" (no chrome: the client review page).
    title: the page's name; the organization top bar shows it as the h1 (#projects shows the organization's name), a project top bar hides "<Project> · <title>".
    live(state) -> { key: html } repaints its data-tick regions while a slider is dragged, where a full render would end the drag.
    enter(state, route) runs when the address changes to this screen (and on VC.go to it), so a screen maps its segments and parameters into state.ui.
    sheet(state) -> true while the screen shows an open thread, sheet or panel: the phone's bottom tab bar hides and the screen's own back arrow takes its place.
  Routes: #name/segment/segment?key=value. VC.route() is { name, seg, segs, params, hash } after aliases. VC.go("settings/machines") or VC.go("build/t4").
    Aliases redirect: #specs/<spec> to #prd/<its section> (ui.prdSection, ui.prdStory), #runs to the newest running or failed thread's checks,
    #runs?device=<id> to #ship/<target>?session=<id>, #containers and #cache to #settings/machines, #repo to #settings/code, a signed-in #signin with no ?code, ?device or ?invite to #projects.
  Records: every project keeps its own records under the keys in VC.PLACE (threads, prd, specs, design, runs, envs, containers, cache, repo, ship...).
    The open project's sit at the top level of the state, where every screen reads them; every other project's wait in state.records under its id,
    and state.here names the project whose records are at the top. A render brings ui.project's records to the top. VC.records(id) is a project's records wherever they are.
    VC.tick(fn, { each: true }) runs fn once per project, with that project's records at the top and VC.project() that project; it draws nothing and toasts nothing for a project not in view.
  Organizations: a person belongs to several. The open one's records (VC.ORG, the project records included) sit at the top; the others wait in state.orgs. VC.switchOrg(name).
    Every account belongs to one person (owner). Subscriptions on the person's own computers and their order follow the person into every organization (VC.switchOrg carries them); a cloud box login, an API key or pay-as-you-go account stays in the organization it was added to. VC.personal(state) is the first kind.
  Markup talks back through data attributes, never inline handlers:
    data-go="screen/segment?key=value"  navigate
    data-act="name" data-*="..."     run VC.on("name", (el, event, data) => ...); the view re-renders after it
                                     VC.act("name", data) runs the same action from code, with no render; VC.can(name) says whether one is registered
    data-model="path.to.value"       two-way bind an input to VC.state without re-rendering
    data-model-live                  add to re-render on every change (a slider re-renders when it is let go)
    <form data-submit="name">        run VC.on("name") on submit (Enter, or Cmd+Enter in a textarea)
  A screen's own CSS goes through VC.css(`...`) once, at the top of its file, built on the tokens in styles.css.
  VC.drawer(name, { title, render }) and VC.dialog(name, { title, wide?, render }) open with
    data-act="open-drawer" data-name="..." and data-act="open-dialog" data-name="..." data-arg="...".
  Approvals: what needs a passkey is the person's setting, prefs.approve ("ask" or "auto" per kind, "always" for production, restores and store submissions; spend asks above spendCents).
    VC.needs(key, cents) says whether an action needs one. VC.ask(key, act, data, { title, detail, cents, verb }) opens the step-up dialog
    for an action that needs one and returns true; its passkey button, named by verb (or the key's own verb), runs act again with data.confirmed.
    ui.confirm(label, act, { key, cents, data, kind, icon }) is a dialog's confirm button that asks for the passkey when its key needs one.
  Live numbers: give an element data-tick="key" and update it from VC.tick with VC.setText(key, html).
    VC.tick(fn, { first: true }) runs fn before the tickers already registered. VC.afterRender(fn) runs fn after every render.
  A render keeps focus (by id, else by the control's data attributes), the scroll of #view, .scroll-x, .drawer-body, .dialog and .rail-scroll,
    and a [data-stick-bottom="key"] list at its end unless the reader scrolled up. A dialog takes focus when it opens and the page behind it is inert.
    Set state.ui.focus to an element id to focus it after the next render, and state.ui.reveal to an element id to scroll it into view.
  VC.toast(text, { act, data, label }?) shows at once and needs no render; the second argument adds an Undo that runs act.
  Shared components (ui.*), one each, used wherever the pattern appears:
    ui.btn(label, act, { kind: "primary" | "ghost" | "danger" | "destructive", size, icon, data, go, label }); one "primary" per view, "destructive" only on a dialog's last button.
    ui.stop(act, { data, label, word }) the filled-square Stop; ui.menu(id, { button, label, items, kind, align }) a menu under a button (items: { label, sub, go, act, data, danger, current } or "sep").
    ui.disclosure(id, summary, body, { open }) closed by default, its open state remembered per viewer; ui.strip({ label, lead, text, meta, actions, body, tone }) the pinned next action.
    ui.waitRow(state, item, here) and ui.waitList(state, items, here) over VC.waiting(state, here), the sorted asks; ui.composer({ id, model, placeholder, verb, submit, mode });
    ui.dealKey({ id, model, act }); ui.consequence({ text, button, act, data, key, cents }) the body of a remove or delete dialog;
    ui.vendorRow(state, key, { compact }), ui.connectAgent(state, key, { ways, steps, verb, paired }) and VC.waysFor(state, vendor), whose finished connection runs VC.on("connected-<key>").
  Helpers: ui.usd(cents) is the text of ui.money; ui.until(minutes) a countdown ("2h 08m", "3d 1h"); ui.plural(n, "day"); ui.stepper(act, valueHtml, label, { downDisabled, upDisabled, data })
    sends data-dir -1 or 1; VC.account(id); VC.vendorOf(harness); VC.SPINE; VC.tabStatus(project); VC.role(); VC.may(place); VC.setTheme(mode).
  VC.applyKey(key, { plan, provider, markup, included? }) prices a bill under a deal key: { off, plan, markup, allowance, included, spend, total }.
  VC.bill(state) is this month's bill as #usage shows it: { rows, provider, markup, plan, included, credit, total }, where credit is what a trial pays; staff revenue and the final invoice read it too.
  VC.wallet(state) is the wallet: { balance, funds, rows }. It pays only usage past what the plan includes (the plan fee goes on the card), so its balance is its top-ups
    less the months it paid and this month's usage past the included amount; funds adds the included usage left, and the wallet is empty only when funds reach 0. VC.charge(cents, line) meters cents to the open project, the month and a bill line (Containers unless named).
  State is one mutable object, VC.state, seeded in data.js. Money is integer cents; VC.ui.money formats it.
*/
const VC = (() => {
  const screens = {};
  const actions = {};
  const tickers = [];
  const painters = [];
  const sheets = [];
  let state = {};
  let toastTimer = 0;
  let shown = { dialog: null, drawer: null };
  let opener = null;
  let ticking = null;
  let dirty = false;

  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const get = (path) => path.split(".").reduce((o, k) => (o == null ? o : o[k]), state);
  const put = (path, value) => {
    const keys = path.split(".");
    const last = keys.pop();
    const target = keys.reduce((o, k) => o[k], state);
    target[last] = value;
  };

  const ICONS = {
    chat: "M4 5h16v11H9l-5 4z",
    doc: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
    spec: "M5 4h14v16H5zM9 9l2 2 4-4M9 15h6",
    design: "M4 5h16v12H4zM9 21h6M12 17v4",
    runs: "M5 5l14 7-14 7z",
    ship: "M12 3l7 7h-4v6H9v-6H5zM5 20h14",
    box: "M4 8l8-4 8 4v8l-8 4-8-4zM4 8l8 4 8-4M12 12v8",
    cache: "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3v12c0 1.7-3.1 3-7 3s-7-1.3-7-3zM5 6c0 1.7 3.1 3 7 3s7-1.3 7-3M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
    agents: "M12 4a3 3 0 110 6 3 3 0 010-6zM5 20c0-3.3 3.1-6 7-6s7 2.7 7 6",
    meter: "M4 18a8 8 0 1116 0M12 18l4-6",
    team: "M8 5a3 3 0 110 6 3 3 0 010-6zM2 20c0-3 2.7-5.5 6-5.5S14 17 14 20M17 6a2.5 2.5 0 110 5M16 14.6c3 .3 6 2.4 6 5.4",
    gear: "M12 9a3 3 0 110 6 3 3 0 010-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
    plus: "M12 5v14M5 12h14",
    minus: "M5 12h14",
    up: "M6 15l6-6 6 6",
    down: "M6 9l6 6 6-6",
    x: "M6 6l12 12M18 6L6 18",
    check: "M5 12l5 5 9-10",
    arrow: "M5 12h14M13 6l6 6-6 6",
    back: "M19 12H5M11 6l-6 6 6 6",
    link: "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1",
    out: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
    menu: "M4 7h16M4 12h16M4 17h16",
    phone: "M8 3h8v18H8zM11 18h2",
    desktop: "M3 5h18v11H3zM8 20h8M12 16v4",
    globe: "M12 3a9 9 0 110 18 9 9 0 010-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
    key: "M14 4a6 6 0 11-5.2 9H7v3H4v-3l5-5A6 6 0 0114 4zM16 9h.01",
    bell: "M6 16V11a6 6 0 1112 0v5l2 2H4zM10 21h4",
    pause: "M8 5v14M16 5v14",
    stop: "M6.5 6.5h11v11h-11z",
    play: "M7 5l12 7-12 7z",
    more: "M4 12a2 2 0 104 0 2 2 0 00-4 0zM10 12a2 2 0 104 0 2 2 0 00-4 0zM16 12a2 2 0 104 0 2 2 0 00-4 0z",
    undo: "M9 7L4 12l5 5M4 12h10a6 6 0 010 12",
    branch: "M7 4v16M17 4v4a4 4 0 01-4 4H7M7 4a1.5 1.5 0 110 .01M17 4a1.5 1.5 0 110 .01M7 20a1.5 1.5 0 110 .01",
    shield: "M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z",
    lock: "M6 11h12v9H6zM8 11V8a4 4 0 018 0v3",
    folder: "M3 6h6l2 2h10v11H3z",
    pencil: "M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4",
    send: "M4 12l16-8-6 16-3-6z",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9a3 3 0 110 6 3 3 0 010-6z",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
    db: "M5 6c0-1.7 3.1-3 7-3s7 1.3 7 3-3.1 3-7 3-7-1.3-7-3zM5 6v12c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12c0 1.7 3.1 3 7 3s7-1.3 7-3",
    bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
    swarm: "M12 3v6M12 9l-7 6M12 9l7 6M5 15v4M19 15v4M12 15v6",
    comment: "M4 5h16v11H13l-5 4v-4H4z",
    download: "M12 4v11M7 11l5 5 5-5M5 20h14",
    sun: "M12 8a4 4 0 110 8 4 4 0 010-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5",
    receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
    cloud: "M7 18a4 4 0 01-.6-7.96A6 6 0 0118 9.5 4.25 4.25 0 0117.5 18z",
    apple: "M12 7.5c-2.2-1.6-6.5-.9-6.5 4 0 4 2.6 8 4.6 8 .9 0 1.2-.5 1.9-.5s1 .5 1.9.5c2 0 4.6-4 4.6-8 0-4.9-4.3-5.6-6.5-4zM12 7.5c0-2 1-3.5 3-4",
    android: "M5 17a7 7 0 0114 0zM8.5 5.5l2 3.5M15.5 5.5l-2 3.5M9.5 13.5h.01M14.5 13.5h.01",
    paperclip: "M21.44 11.05l-8.49 8.49a5.5 5.5 0 01-7.78-7.78l9.19-9.19a3.5 3.5 0 014.95 4.95l-9.2 9.19a1.5 1.5 0 01-2.12-2.12l8.49-8.48",
  };
  const FILLED = new Set(["stop", "more"]);

  /* Prompt and chat file attachments: five allowed kinds, 10 files / 10 MiB each / 25 MiB total per turn. */
  const ATT_ACCEPT = ".png,.jpg,.jpeg,.webp,.gif,.svg,.html,.htm,.pdf,.md,.markdown,.txt,image/*,text/html,application/pdf,text/markdown,text/plain";
  const ATT_SUMMARY = "Images, HTML, PDF, Markdown, or text files";
  const ATT_MAX_FILES = 10;
  const ATT_MAX_BYTES = 10485760;
  const ATT_MAX_TOTAL_BYTES = 26214400;
  const ATT_EXT_KIND = {
    ".png": "Image", ".jpg": "Image", ".jpeg": "Image", ".webp": "Image", ".gif": "Image", ".svg": "Image",
    ".html": "Html", ".htm": "Html", ".pdf": "Pdf", ".md": "Markdown", ".markdown": "Markdown", ".txt": "Text",
  };
  const ATT_EXT_MIME = {
    ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif", ".svg": "image/svg+xml",
    ".html": "text/html", ".htm": "text/html", ".pdf": "application/pdf", ".md": "text/markdown", ".markdown": "text/markdown", ".txt": "text/plain",
  };
  const ATT_DEFAULT_MIME = { Image: "image/png", Html: "text/html", Pdf: "application/pdf", Markdown: "text/markdown", Text: "text/plain" };
  const ATT_KIND_LABEL = { Image: "Image", Html: "HTML", Pdf: "PDF", Markdown: "Markdown", Text: "Text" };
  let attSeq = 0;

  const attExt = (name) => {
    const trimmed = String(name || "").trim().toLowerCase();
    const dot = trimmed.lastIndexOf(".");
    return dot > 0 && dot < trimmed.length - 1 ? trimmed.slice(dot) : "";
  };
  const attNormalizeMime = (mime) => String(mime || "").split(";")[0].trim().toLowerCase();
  const attClassifyMime = (mime) => {
    if (!mime || mime === "application/octet-stream") return null;
    if (mime.startsWith("image/")) return "Image";
    if (mime === "text/html") return "Html";
    if (mime === "application/pdf") return "Pdf";
    if (mime === "text/markdown" || mime === "text/x-markdown") return "Markdown";
    if (mime === "text/plain") return "Text";
    return "unsupported";
  };
  const attClassify = (name, mimeType) => {
    const extKind = ATT_EXT_KIND[attExt(name)] || null;
    const mimeKind = attClassifyMime(attNormalizeMime(mimeType));
    if (mimeKind === "unsupported") return null;
    if (!mimeKind) return extKind;
    if (!extKind) return mimeKind;
    if (extKind === mimeKind) return extKind;
    if (mimeKind === "Text" && (extKind === "Markdown" || extKind === "Html")) return extKind;
    return null;
  };
  const attCanonicalMime = (name, kind, mimeType) => {
    const mime = attNormalizeMime(mimeType);
    if (mime && mime !== "application/octet-stream") {
      if (kind === "Markdown" && mime === "text/plain") return "text/markdown";
      if (kind === "Html" && mime === "text/plain") return "text/html";
      return mime;
    }
    return ATT_EXT_MIME[attExt(name)] || ATT_DEFAULT_MIME[kind];
  };
  const attFormatBytes = (bytes) => (bytes < 1024 ? `${bytes} B` : bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(1)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`);
  const attValidate = (incoming, existing = []) => {
    let count = existing.length;
    let totalBytes = existing.reduce((sum, item) => sum + item.bytes, 0);
    const accepted = [];
    for (const raw of incoming) {
      if (!raw) continue;
      const name = String(raw.name || "").trim() || "unnamed file";
      const bytes = typeof raw.bytes === "number" ? raw.bytes : raw.size;
      const mimeType = typeof raw.mimeType === "string" ? raw.mimeType : raw.type;
      const kind = attClassify(name, mimeType);
      if (!kind) return { ok: false, message: `${name} is not a supported file type. Allowed: ${ATT_SUMMARY}.` };
      if (!Number.isSafeInteger(bytes) || bytes < 0) return { ok: false, message: `${name} has an invalid file size.` };
      if (bytes > ATT_MAX_BYTES) return { ok: false, message: `${name} is larger than the ${attFormatBytes(ATT_MAX_BYTES)} per-file limit.` };
      if (count + 1 > ATT_MAX_FILES) return { ok: false, message: `At most ${ATT_MAX_FILES} files can be attached per message.` };
      if (totalBytes + bytes > ATT_MAX_TOTAL_BYTES) return { ok: false, message: `Attachments exceed the ${attFormatBytes(ATT_MAX_TOTAL_BYTES)} total per-message limit.` };
      attSeq += 1;
      accepted.push({
        id: `att_${attSeq}_${name.replace(/[^A-Za-z0-9._-]/g, "_")}`,
        name,
        mimeType: attCanonicalMime(name, kind, mimeType),
        kind,
        bytes,
        previewUrl: null,
        _file: raw,
      });
      count += 1;
      totalBytes += bytes;
    }
    return { ok: true, attachments: accepted, totalBytes };
  };
  const attAdd = (path, errPath, fileList) => {
    const incoming = Array.from(fileList || []);
    if (!incoming.length) return false;
    const existing = get(path) || [];
    const res = attValidate(incoming, existing);
    if (!res.ok) {
      if (errPath) put(errPath, res.message);
      return false;
    }
    if (errPath) put(errPath, "");
    const added = res.attachments.map(({ _file, ...att }) => {
      if (att.kind === "Image" && typeof FileReader !== "undefined" && _file instanceof Blob && _file.size > 0) {
        const reader = new FileReader();
        reader.onload = () => {
          const url = typeof reader.result === "string" ? reader.result : "";
          if (!url) return;
          const img = new Image();
          img.onload = () => { att.previewUrl = url; render(); };
          img.src = url;
        };
        try { reader.readAsDataURL(_file); } catch (e) { /* ignore unreadable preview */ }
      }
      return att;
    });
    put(path, [...existing, ...added]);
    return true;
  };
  const attRemove = (path, errPath, id) => {
    const existing = get(path) || [];
    put(path, existing.filter((x) => x.id !== id));
    if (errPath) put(errPath, "");
  };
  const attachments = { accept: ATT_ACCEPT, maxFiles: ATT_MAX_FILES, maxBytes: ATT_MAX_BYTES, maxTotalBytes: ATT_MAX_TOTAL_BYTES, kindLabel: ATT_KIND_LABEL, classify: attClassify, formatBytes: attFormatBytes, validate: attValidate, add: attAdd, remove: attRemove };

  const ALWAYS = ["production", "restores", "stores"];
  const needs = (key, cents = 0) => !!key && (key === "spend" ? cents > state.prefs.approve.spendCents : ALWAYS.includes(key) || state.prefs.approve[key] !== "auto");
  const risky = (key, cents = 0) => !!key && (key === "spend" ? cents > 500 : [...ALWAYS, "desktop", "deletes", "secrets"].includes(key));

  const attrs = (data) => Object.entries(data || {}).map(([k, v]) => ` data-${k}="${esc(v)}"`).join("");

  /* A disclosure's open state, per viewer: kept in memory and, where the browser allows it, in localStorage. */
  const remembered = {};
  const disclosed = (id) => {
    if (id in remembered) return remembered[id];
    try { return localStorage.getItem(`vc-open-${id}`) === "1"; } catch (e) { return false; }
  };
  const remember = (id, open) => {
    remembered[id] = open;
    try { localStorage.setItem(`vc-open-${id}`, open ? "1" : "0"); } catch (e) { remembered[id] = open; }
  };

  const ui = {
    esc,
    icon: (name, size = 16) => (FILLED.has(name)
      ? `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${ICONS[name]}"/></svg>`
      : `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICONS[name] || ICONS.box}"/></svg>`),
    usd: (cents, digits = 2) => `${cents < 0 ? "−" : ""}$${(Math.abs(cents) / 100).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`,
    money: (cents, opts = {}) => `<span class="money">${ui.usd(cents, opts.precise ? 4 : 2)}</span>`,
    credits: (cents, digits = 2) => `${cents < 0 ? "−" : ""}${(Math.abs(cents) / Studio.pointUnits).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })} points`,
    purchasedCredits: Studio.creditGrant,
    dollars: (cents) => `$${Math.round(cents / 100).toLocaleString("en-US")}`,
    cents: (cents) => (cents > 0 && cents < 1 ? "<$0.01" : ui.usd(cents)),
    plural: (n, word) => `${n} ${word}${n === 1 ? "" : /(x|s|ch)$/.test(word) ? "es" : "s"}`,
    dot: (tone, label) => `<span class="dot ${tone}" role="img" aria-label="${esc(label || tone)}" title="${esc(label || tone)}"></span>`,
    meter: (value, max, tone = "", label = "", text = "") =>
      `<div class="meter ${tone}" role="meter" aria-valuemin="0" aria-valuemax="${max}" aria-valuenow="${value}" aria-label="${esc(label)}"${text ? ` aria-valuetext="${esc(text)}"` : ""}><i style="width:${Math.max(0, Math.min(100, max > 0 ? (value / max) * 100 : 0)).toFixed(1)}%"></i></div>`,
    bar: (parts, label = "") => {
      const total = parts.reduce((n, p) => n + p.value, 0) || 1;
      return `<div class="bar" role="img" aria-label="${esc(label)}">${parts.map((p, i) => `<i class="${p.tone || "s" + ((i % 5) + 1)}" style="width:${((p.value / total) * 100).toFixed(2)}%" title="${esc(p.label || "")}"></i>`).join("")}</div>`;
    },
    spark: (values, w = 96, h = 28) => {
      const max = Math.max(...values, 1);
      const step = w / (values.length - 1 || 1);
      const pts = values.map((v, i) => `${(i * step).toFixed(1)},${(h - 2 - (v / max) * (h - 4)).toFixed(1)}`);
      return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polygon points="0,${h} ${pts.join(" ")} ${w},${h}" fill="currentColor" opacity="0.12"/><polyline points="${pts.join(" ")}" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>`;
    },
    avatar: (name, cls = "") => `<span class="avatar ${cls}" title="${esc(name)}">${esc(name.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase())}</span>`,
    mark: (vendorId, cls = "") => {
      const v = (state.vendors || {})[vendorId] || { short: "?", name: vendorId };
      return `<span class="mark ${cls}" role="img" aria-label="${esc(v.name)}" title="${esc(v.name)}">${esc(v.short)}</span>`;
    },
    btn: (label, act, opts = {}) => {
      const data = attrs(opts.data);
      const hook = opts.go ? ` data-go="${opts.go}"` : act ? ` data-act="${act}"` : "";
      return `<button type="button" class="btn ${opts.kind || ""} ${opts.size || ""}"${hook}${data}${opts.disabled ? " disabled" : ""}${opts.label ? ` aria-label="${esc(opts.label)}"` : ""}${opts.title ? ` title="${esc(opts.title)}"` : ""}>${opts.icon ? ui.icon(opts.icon) : ""}${label ? `<span>${esc(label)}</span>` : ""}</button>`;
    },
    stop: (act, opts = {}) => `<button type="button" class="btn stop ${opts.size || "sm"}${opts.word === false ? " icon" : ""}" data-act="${act}"${attrs(opts.data)} aria-label="${esc(opts.label || "Stop")}" title="Stop">${ui.icon("stop", 14)}${opts.word === false ? "" : "<span>Stop</span>"}</button>`,
    seg: (model, options, opts = {}) => {
      const current = get(model);
      return `<div class="seg" role="group"${opts.label ? ` aria-label="${esc(opts.label)}"` : ""}>${options.map(([value, label, icon]) => `<button type="button" data-act="set" data-path="${model}" data-value="${esc(value)}" aria-pressed="${String(current) === String(value)}">${icon ? ui.icon(icon, 14) : ""}${esc(label)}</button>`).join("")}</div>`;
    },
    stepper: (act, value, label, opts = {}) => {
      const step = (dir, icon, word, off) => `<button type="button" class="btn icon sm" data-act="${act}" data-dir="${dir}"${attrs(opts.data)} aria-label="${word} ${esc(label)}"${off ? " disabled" : ""}>${ui.icon(icon, 14)}</button>`;
      return `<span class="row tight">${step(-1, "minus", "Lower", opts.downDisabled)}${value}${step(1, "plus", "Raise", opts.upDisabled)}</span>`;
    },
    passkey: (act, data, what, size = "", opts = {}) => `<button type="button" class="btn ${opts.kind || "primary"} ${size}" data-act="passkey" data-run="${act}" data-what="${esc(what)}"${attrs(data)}>${ui.icon("shield")}<span>${esc(state.prefs.passkeys.length ? opts.label || "Approve with passkey" : "Add a passkey to approve this")}</span></button>`,
    confirm: (label, act, opts = {}) => (needs(opts.key, opts.cents) ? ui.passkey(act, opts.data, opts.what || label, "", { label, kind: opts.kind === "destructive" ? "destructive" : undefined }) : ui.btn(label, act, { kind: opts.kind ?? "danger", icon: opts.icon, data: opts.data })),
    amount: (o) => `<div class="row wrap amount">${ui.seg(o.model, o.presets.map((d) => [d, `$${d}`]), { label: o.presetsLabel || "Common amounts" })}<label class="money-field"><span aria-hidden="true">$</span><span class="sr">${esc(o.label)}</span><input class="input num" id="${o.id}" inputmode="numeric" autocomplete="off" data-model="${o.model}"${o.live ? " data-model-live" : ""} value="${esc(get(o.model) ?? "")}"${o.invalid ? ' aria-invalid="true"' : ""}></label></div>`,
    cmd: (text, label = "Copy command") => `<div class="cmd"><code>${esc(text)}</code><button type="button" class="btn ghost icon sm" data-act="copy" data-text="${esc(text)}" aria-label="${esc(label)}">${ui.icon("copy", 14)}</button></div>`,
    ago: (minutes) => (minutes < 1 ? "now" : minutes < 60 ? `${Math.round(minutes)}m` : minutes < 1440 ? `${Math.round(minutes / 60)}h` : `${Math.round(minutes / 1440)}d`),
    until: (minutes) => (minutes >= 1440 ? `${Math.floor(minutes / 1440)}d ${Math.floor((minutes % 1440) / 60)}h` : ui.dur(Math.max(0, minutes) * 60)),
    dur: (seconds) => (seconds < 60 ? `${Math.round(seconds)}s` : seconds < 3600 ? `${Math.floor(seconds / 60)}m ${String(Math.round(seconds % 60)).padStart(2, "0")}s` : `${Math.floor(seconds / 3600)}h ${String(Math.floor((seconds % 3600) / 60)).padStart(2, "0")}m`),
    bytes: (mb) => (mb >= 1000 ? `${(mb / 1000).toFixed(1)} GB` : `${Math.round(mb)} MB`),

    menu: (id, opts) => {
      const open = state.ui.menu === id;
      const item = (x) => (x === "sep" ? "<hr>" : `<button type="button" role="${x.current == null ? "menuitem" : "menuitemradio"}"${x.go ? ` data-go="${x.go}"` : ` data-act="${x.act}"`}${attrs(x.data)}${x.danger ? ' class="danger"' : ""}${x.current == null ? "" : ` aria-checked="${!!x.current}"`}><span class="stack tight grow"><span>${esc(x.label)}</span>${x.sub ? `<span class="tiny quiet">${esc(x.sub)}</span>` : ""}</span>${x.current ? ui.icon("check", 14) : ""}</button>`);
      return `<div class="menu-wrap"><button type="button" class="${opts.kind ?? "btn ghost"}" data-act="menu" data-id="${esc(id)}" aria-haspopup="menu" aria-expanded="${open}"${opts.label ? ` aria-label="${esc(opts.label)}"` : ""}>${opts.button}</button>
        ${open ? `<div class="menu-pop${opts.align === "left" ? " left" : ""}" role="menu">${opts.items.filter(Boolean).map(item).join("")}</div>` : ""}</div>`;
    },

    disclosure: (id, summary, body, opts = {}) => {
      const open = opts.open ?? disclosed(id);
      return `<details class="disclosure${opts.cls ? ` ${opts.cls}` : ""}" data-disclosure="${esc(id)}" data-was="${open ? 1 : 0}"${open ? " open" : ""}><summary>${summary}</summary><div class="disclosure-body">${body}</div></details>`;
    },

    strip: ({ label, lead = "", text, meta = "", actions = [], body = "", tone = "" }) =>
      `<section class="strip${tone ? ` ${tone}` : ""}" aria-label="${esc(label || "")}"><div class="strip-row">${lead}<div class="stack tight grow"><strong>${text}</strong>${meta ? `<span class="small quiet">${meta}</span>` : ""}</div><div class="row wrap strip-acts">${actions.join("")}</div></div>${body}</section>`,

    readOnly: () => `<span class="small quiet">Read only ${state.org.suspended ? "while suspended" : `for the ${esc(role())} role`}</span>`,
    attachmentsList: (items) => {
      if (!items || !items.length) return "";
      const chip = (a) => `<span class="msg-att" role="listitem" data-att-kind="${esc(a.kind)}">${a.previewUrl ? `<img class="msg-att-thumb" src="${esc(a.previewUrl)}" alt="${esc(a.name)}">` : ""}<span class="att-kind">${esc(ATT_KIND_LABEL[a.kind] || a.kind)}</span><span class="att-name" title="${esc(a.name)}">${esc(a.name)}</span><span class="att-size num quiet">${esc(attFormatBytes(a.bytes))}</span></span>`;
      return `<div class="msg-attachments" role="list" aria-label="Attached files">${items.map(chip).join("")}</div>`;
    },
    composerAttachments: (path, errPath) => {
      const items = path ? (get(path) || []) : [];
      const error = errPath ? (get(errPath) || "") : "";
      const chips = items.length
        ? `<div class="composer-attachments" role="list" aria-label="Attached files">${items.map((a) => `<span class="att-chip" role="listitem" data-att-kind="${esc(a.kind)}">${a.previewUrl ? `<img class="att-thumb" src="${esc(a.previewUrl)}" alt="">` : ""}<span class="att-kind">${esc(ATT_KIND_LABEL[a.kind] || a.kind)}</span><span class="att-name" title="${esc(a.name)}">${esc(a.name)}</span><span class="att-size num quiet">${esc(attFormatBytes(a.bytes))}</span><button type="button" class="att-remove" data-act="att-remove" data-path="${esc(path)}" data-err="${esc(errPath || "")}" data-id="${esc(a.id)}" aria-label="Remove ${esc(a.name)}" title="Remove ${esc(a.name)}">×</button></span>`).join("")}</div>`
        : "";
      const notice = error
        ? `<div class="composer-att-error small tone-fail" role="alert"><span class="grow">${esc(error)}</span><button type="button" class="plain quiet att-error-dismiss" data-act="att-clear-error" data-err="${esc(errPath || "")}" aria-label="Dismiss error">×</button></div>`
        : "";
      return chips + notice;
    },
    modelName: Studio.modelName,
    modelPicker: (path, side = "top") => {
      const scope = [current(), state.me.signedIn && state.me.email, state.org.slug, state.ui.dialog, state.ui.drawer];
      return `<slop-studio view="model" side="${side}" data-scope="${esc(JSON.stringify(scope))}" data-model="${esc(path)}" value="${esc(get(path) ?? "Normal")}"></slop-studio>`;
    },
    composer: (o) => {
      const picker = !o.tier ? "" : o.paused ? `<fieldset disabled class="projects-model">${ui.modelPicker(o.tier)}</fieldset>` : ui.modelPicker(o.tier);
      const value = esc(get(o.model) ?? "");
      const verb = `<button type="submit"${o.paused ? " disabled" : ""} class="btn ${o.primary === false ? "" : "primary"}">${o.icon === false ? "" : ui.icon(o.icon || "arrow", 14)}<span>${esc(o.verb || "Send")}</span></button>`;
      const label = `<label class="sr" for="${o.id}">${esc(o.label || o.placeholder)}</label>`;
      const attach = o.attachments
        ? `<input type="file" id="${o.id}-files" class="sr" multiple accept="${ATT_ACCEPT}" data-att-input="${esc(o.attachments)}" data-att-err="${esc(o.attachmentError || "")}"><button type="button" class="btn ghost sm composer-attach" data-att-pick="${o.id}-files">${ui.icon("paperclip", 14)}<span>Add files</span></button>`
        : "";
      const dropAttrs = o.attachments ? ` data-drop-attachments="${esc(o.attachments)}" data-drop-error="${esc(o.attachmentError || "")}"` : "";
      const left = attach || picker
        ? `<div class="row composer-tools">${picker}${attach}</div>`
        : "<span></span>";
      return `<form class="composer" data-submit="${o.submit}"${dropAttrs}>${label}<textarea id="${o.id}" data-model="${o.model}" placeholder="${esc(o.placeholder)}">${value}</textarea>${o.attachments ? ui.composerAttachments(o.attachments, o.attachmentError) : ""}
        <div class="row between wrap composer-foot">${left}${verb}</div></form>`;
    },

    dealKey: (o) => (state.ui.dealOpen === o.id
      ? `<p class="small quiet">Example only. This code won’t change your Slop bill.</p><form class="row deal-key" data-submit="${o.act}"><label class="sr" for="${o.id}">Deal key</label><input class="input mono" id="${o.id}" data-model="${o.model}" value="${esc(get(o.model) ?? "")}" placeholder="VC-WORD-XXXX" autocomplete="off"><button type="submit" class="btn">Apply</button></form>`
      : `<button type="button" class="plain link deal-link" data-act="deal-open" data-id="${o.id}">Have a deal key?</button>`),

    consequence: (o) => `<div class="stack loose"><p>${esc(o.text)}</p>${o.more || ""}<div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${needs(o.key, o.cents)
      ? ui.passkey(o.act, o.data, o.what || o.button, "", { label: o.button, kind: "destructive" })
      : ui.btn(o.button, o.act, { kind: "destructive", data: o.data })}</div></div>`,
  };

  const project = () => state.projects.find((p) => p.id === (ticking ? state.here : state.ui.project)) || state.projects[0];

  /* A project's records and an organization's: the open one's at the top level, the rest put away. */
  const PLACE = ["goal", "threads", "activity", "messages", "prd", "prdRemoved", "specs", "storyDrafts", "design", "runs", "runTraces", "devices", "envs", "resources", "traffic", "deploys", "secrets", "targets", "builds", "containers", "containersDeleted", "sweeps", "cache", "repo", "ship"];
  const ORG = ["org", "projects", "deleted", "here", "records", "inbox", "billing", "team", "notices", "audit", "accounts", "failover", ...PLACE];
  const take = (from, keys) => Object.fromEntries(keys.map((k) => [k, from[k]]));
  const records = (id, workspace = state) => (id === workspace.here ? workspace : workspace.records[id]);
  const focus = (id) => {
    if (!id || id === state.here || !state.records[id]) return;
    if (state.here) state.records[state.here] = take(state, PLACE);
    Object.assign(state, state.records[id]);
    delete state.records[id];
    state.here = id;
  };
  const switchOrg = (name) => {
    const at = state.orgs.findIndex((o) => o.org === name || o.org.name === name);
    if (at < 0) return;
    const [next] = state.orgs.splice(at, 1);
    const own = personal(state);
    state.orgs.push(take(state, ORG));
    Object.assign(state, next);
    const theirs = (id) => { const a = state.accounts.find((x) => x.id === id); return !a || (a.owner === state.me.email && a.where === "local"); };
    let k = 0;
    const order = state.failover.order.map((id) => (theirs(id) ? own.failover.order[k++] : id)).filter(Boolean);
    state.accounts = [...state.accounts.filter((a) => !theirs(a.id)), ...own.accounts];
    state.failover.order = [...order, ...own.failover.order.slice(k)];
    Object.assign(state.ui, { project: state.here, workspaceOffer: null, workspaceCode: "", workspaceOrder: null });
  };
  const slop = { id: "slop", vendor: "slop", where: "slop", label: "Surplus Intelligence", windows: [] };
  const account = (id) => id === slop.id ? slop : state.accounts.find((a) => a.id === id) || state.accounts[0];
  const harness = (a) => a === slop ? "Slop" : state.vendors[a.vendor].harness;
  const personal = (s) => {
    const accounts = s.accounts.filter((a) => a.where === "local" && a.owner === s.me.email);
    return { accounts, failover: { order: s.failover.order.filter((id) => accounts.some((a) => a.id === id)), lastSwitch: null } };
  };
  const vendorOf = (harness) => Object.keys(state.vendors).find((id) => state.vendors[id].harness === harness) || "claude";

  /* The person's role in the open organization, and the organization places each role may open. */
  const role = (workspace = state) => workspace.team.find((m) => m.email === state.me.email && !m.pending)?.role ?? null;
  const memberships = () => [state, ...state.orgs].filter((o) => role(o));
  const keepHomeDraft = () => {
    const { prompt, promptAttachments = [], promptTier } = state.ui;
    if (!prompt.trim() && !promptAttachments.length) return false;
    Object.assign(state.ui, { newProject: VC_PROJECT_DRAFT(prompt, promptAttachments, promptTier), prompt: "", promptTier: "Normal", promptAttachments: [], promptAttachmentError: "" });
    return true;
  };
  const chooseWorkspace = (purpose) => {
    const available = memberships().filter((o) => !o.org.deleted);
    const eligible = available.find((o) => !o.org.suspended && (purpose === "open" || MAY.build.includes(role(o))));
    if (!eligible) {
      if (purpose === "open" && state.org.deleted && !available.length) go("closed");
      else {
        Object.assign(state.ui, { dialog: "orgs", dialogArg: purpose === "build" ? "home-draft" : null });
        toast(purpose === "build" ? "Choose an organization where you can build, or create one." : "Choose an active organization.");
      }
      return false;
    }
    if (eligible !== state) switchOrg(eligible.org.name);
    return true;
  };
  const MAY = { agents: ["Owner", "Admin", "Developer"], usage: ["Owner", "Admin", "Billing"], team: ["Owner", "Admin", "Developer"], topUp: ["Owner", "Billing"], caps: ["Owner", "Billing"], build: ["Owner", "Admin", "Developer"], preview: ["Owner", "Admin", "Developer"], deleteProject: ["Owner", "Admin"] };
  const may = (place) => (place === "admin" ? state.me.signedIn && state.me.staff === true : !(state.org.suspended && ["build", "caps", "deleteProject"].includes(place)) && (!MAY[place] || MAY[place].includes(role())) && (place !== "build" || state.me.signedIn));

  const SPINE = Studio.spine;
  const ORG_NAV = [
    ["agents", "Agents", "agents"],
    ["usage", "Billing", "receipt"],
    ["team", "Team", "team"],
  ];
  const SETTINGS = [["general", "General"], ["secrets", "Secrets"], ["machines", "Machines"], ["code", "Code"], ["delete", "Delete"]];

  /* What each project tab carries to its dot: warn when something there waits on the person, fail when something failed; a place that is fine carries nothing. */
  const worst = (...marks) => marks.filter(Boolean).sort((a, b) => (a[0] === "fail" ? -1 : 0) - (b[0] === "fail" ? -1 : 0))[0] || null;
  const tabDot = (st) => (st ? ui.dot(st[0] === "fail" ? "fail" : "wait", st[1]) : "");
  const tabStatus = (p) => {
    const r = records(p.id);
    if (!r) return {};
    const theirs = (t) => { const items = state.inbox.filter((i) => !i.done && i.project === p.id && i.thread === t.id); return items.length > 0 && !items.some(settles); };
    const waiting = r.threads.filter((t) => t.state === "waiting" && t.retry !== "queued" && !theirs(t)).length;
    const paused = p.capPaused;
    const rules = r.specs.flatMap((sp) => sp.stories.flatMap((st) => st.rules));
    const failing = rules.filter((x) => x.state === "fail").length;
    const behind = r.prd.filter((x) => x.stories.some((l) => l[2] && l[2] !== "ok")).length;
    const main = r.runs.find((x) => x.trigger === "merge");
    const live = r.envs.find((e) => e.id === "production");
    const deploy = state.inbox.some((i) => !i.done && i.project === p.id && i.kind === "deploy");
    const held = r.builds.some((b) => b.state === "wait");
    const rejected = r.builds.some((b) => b.rejected && r.builds.find((x) => x.target === b.target) === b);
    return {
      chat: worst(waiting && ["warn", `${ui.plural(waiting, "thread")} waiting on you`], paused && ["warn", VC.pauseWord(state, p).replace(/^./, (c) => c.toLowerCase())]),
      prd: worst(failing && ["fail", `${ui.plural(failing, "rule")} failing`], behind && ["warn", `${ui.plural(behind, "section")} out of date`]),
      design: p.spine && p.spine.design && p.spine.design[0] === "wait" ? ["warn", p.spine.design[1]] : null,
      build: worst(r.runs.some((x) => x.state === "run") && ["run", "checks running"], main?.state === "fail" && ["fail", "checks failed"], main?.state === "ok" && !live && ["ok", "ready to review"]),
      ship: worst(live && live.state === "stopped" && ["fail", "production stopped"], main && main.state === "fail" && ["fail", "a check failed on the merged version"], rejected && ["fail", "a store rejected a build"], deploy && ["warn", "deploy waiting on you"], held && ["warn", `store builds ${VC.heldAs(state, p)}`]),
    };
  };

  /* The meter that is always in view: this month's spend against the cap. */
  const spend = () => {
    const b = state.billing;
    const cap = b.capCents;
    const empty = unfunded(state) || cap <= 0;
    const ratio = empty ? 0 : b.spentCents / cap;
    const paused = ratio >= 1 || VC.stalled(state);
    const why = paused ? VC.pausedAs(state, { id: null, spentCents: 0 }) : "";
    const trial = b.trial ? `, ${ui.credits(wallet(state).trialLeft)} left in trial, ${b.trial.daysLeft} trial days left` : "";
    return {
      when: empty ? unfundedLine() : b.trial ? `Trial, ${b.trial.daysLeft}d left` : `${b.month} usage`,
      label: empty ? `${ui.credits(b.spentCents)} spent. ${unfundedLine()}` : `${ui.credits(b.spentCents)} spent in ${b.month}, monthly cap ${ui.credits(b.capCents)}${trial}${paused ? `, ${why}` : ""}`,
      bar: empty ? "" : ui.meter(b.spentCents, cap, paused ? "fail" : ratio >= 0.8 ? "warn" : "", "Spend against the cap"),
      paused,
      icon: b.stop ? `<span class="tone-fail" role="img" aria-label="${stopsIn(b)}" title="${stopsIn(b)}">${ui.icon("stop", 14)}</span>`
        : paused ? `<span class="tone-fail" role="img" aria-label="${why}" title="${why}">${ui.icon("pause", 14)}</span>` : "",
    };
  };

  /* Once the wallet is empty, production's countdown, then its stop. */
  const stopsIn = (b, short) => (b.stop.stopped ? (short ? "Stopped" : "Production stopped") : `${short ? "Stops" : "Production stops"} in ${Math.floor(b.stop.leftSecs / 3600)}h ${String(Math.floor((b.stop.leftSecs % 3600) / 60)).padStart(2, "0")}m`);

  const accountItems = () => [
    { label: "Your account", go: "prefs" },
    may("admin") && { label: "Staff console", go: "admin" },
    { label: "Sign out", act: "account-sign-out" },
  ].filter(Boolean);

  const inProject = (name) => screens[name] && (screens[name].shell === "project" || name === "settings");

  const rail = (name) => {
    const p = project();
    const m = spend();
    const here = inProject(name) && p;
    const row = (x) => {
      const n = waiting(state).filter((i) => i.project === x.id).length;
      const tone = x.running ? ["run", "running"] : n ? ["wait", "waiting"] : ["off", "idle"];
      const current = here && x.id === p.id && name !== "settings";
      return `<a href="#chat" data-act="open-project" data-id="${x.id}"${current ? ' aria-current="page"' : ""}>${ui.dot(...tone)}<span class="clip grow">${esc(x.name)}</span>${n ? `<span class="num tiny tone-warn" role="img" aria-label="${n} waiting on you" title="${n} waiting on you">${n}</span>` : ""}</a>
        ${here && x.id === p.id ? `<a class="nav-child" href="#settings/code?history=open" data-go="settings/code?history=open">Version History</a><a class="nav-child" href="#settings" data-go="settings"${name === "settings" ? ' aria-current="page"' : ""}><span class="clip grow">Project settings</span></a>` : ""}`;
    };
    return `<aside class="rail" aria-label="Navigation">
      <button type="button" class="rail-org" data-act="open-dialog" data-name="orgs" aria-label="${esc(state.org.name)}, switch organization"><span class="clip grow">${esc(state.org.name)}</span>${ui.icon("down", 14)}</button>
      <div class="rail-scroll">
        <nav class="nav" aria-label="Projects">
          <div class="nav-head"><a class="nav-label" href="#projects" data-go="projects"${name === "projects" ? ' aria-current="page"' : ""}>Projects</a>${!may("build") || name === "projects" ? "" : `<button type="button" class="btn ghost icon sm" data-act="new-project" aria-label="New project">${ui.icon("plus", 14)}</button>`}</div>
          ${state.projects.map(row).join("")}
        </nav>
        <nav class="nav" aria-label="Organization">${ORG_NAV.filter(([n]) => may(n)).map(([n, l, i]) => `<a href="#${n}" data-go="${n}"${name === n ? ' aria-current="page"' : ""}>${ui.icon(i)}<span class="clip grow">${l}</span></a>`).join("")}</nav>
      </div>
      ${name === "usage" || !may("usage") ? "" : `<button type="button" class="card pick rail-meter" data-go="usage" aria-label="${esc(m.label)}" title="${esc(m.label)}">
        <span class="row between small"><span class="quiet">${esc(m.when)}</span>${m.icon}</span>
        <span class="big" data-tick="spend">${ui.credits(state.billing.spentCents)}</span>
        ${m.bar}
      </button>`}
      <nav class="nav rail-foot" aria-label="Your account">${accountItems().map((x) => (x.go ? `<a href="#${x.go}" data-go="${x.go}">${esc(x.label)}</a>` : `<button type="button" data-act="${x.act}">${esc(x.label)}</button>`)).join("")}</nav>
    </aside>`;
  };

  const bell = () => {
    const n = waiting(state).length;
    const words = `${n} waiting on you`;
    return `<button type="button" class="btn ghost icon bell" data-act="open-drawer" data-name="inbox" aria-label="${words}" title="${words}">${ui.icon("bell")}${n ? `<span class="num tiny tone-warn">${n}</span>` : ""}</button>`;
  };
  const refreshSpend = () => {
    if (state.ui.offline || (ticking && state.here !== ticking.home)) return;
    const m = spend();
    setText("spend", ui.credits(state.billing.spentCents));
    document.querySelectorAll(".rail-meter, .topbar-meter").forEach((el) => {
      el.setAttribute("aria-label", m.label);
      el.title = m.label;
      const bar = el.querySelector('[role="meter"]');
      if (bar) bar.outerHTML = m.bar;
    });
  };
  const meterAmount = () => {
    const m = spend();
    const b = state.billing;
    return `<a class="topbar-meter" href="#usage" data-go="usage" aria-label="${esc(m.label)}" title="${esc(m.label)}">${m.icon}<span data-tick="spend">${ui.credits(b.spentCents)}</span></a>`;
  };
  const avatarMenu = () => `<div class="avatar-menu">${ui.menu("account", { kind: "plain avatar-btn", button: ui.avatar(state.me.name), label: `${state.me.name}, your account`, items: accountItems() })}</div>`;
  const railButton = `<button type="button" class="btn ghost icon rail-btn" data-act="toggle-rail" aria-label="Menu">${ui.icon("menu")}</button>`;

  const topbar = (name, screen) => {
    const p = project();
    const offline = state.ui.offline ? `<span class="row tight small tone-warn nowrap reconnect" role="status" title="Reconnecting">${ui.dot("wait", "reconnecting")}<span class="reconnect-word">Reconnecting…</span></span>` : "";
    const right = (extra) => `<div class="row right topbar-right">${offline}${extra}${may("usage") ? meterAmount() : ""}${bell()}${avatarMenu()}</div>`;
    const running = p && p.running ? `<button type="button" class="btn sm running" data-act="open-drawer" data-name="activity" aria-label="${p.running} running" title="${p.running} running">${ui.dot("run", "running")}<span class="num">${p.running}</span><span class="running-word">running</span></button>` : "";
    if (screen.shell !== "project") {
      const title = name === "projects" ? state.org.name : name === "settings" && p ? `${p.name} settings` : screen.title || "";
      return `<header class="topbar">${railButton}<h1 class="clip grow">${esc(title)}</h1>${right(name === "settings" ? running : "")}</header>`;
    }
    const status = tabStatus(p);
    const tab = ([n, l, i]) => `<a href="#${n}" data-go="${n}"${n === name ? ' aria-current="page"' : ""}>${ui.icon(i)}<span>${l}</span>${tabDot(status[n])}</a>`;
    const others = state.projects.filter((x) => x.id !== p.id);
    const switcher = ui.menu("project", {
      kind: "plain project-switch", align: "left", label: `${p.name}, switch project`,
      button: `<span class="clip">${esc(p.name)}</span>${ui.icon("down", 14)}`,
      items: [...others.map((x) => ({ label: x.name, act: "open-project", data: { id: x.id } })), others.length && "sep", { label: "Workspace", go: "projects" }, { label: "Version History", go: "settings/code?history=open" }, { label: "Project settings", go: "settings" }, may("build") && { label: "New project", act: "new-project" }],
    });
    return `<header class="topbar">${railButton}<h1 class="sr">${esc(p.name)} · ${esc(screen.title || "")}</h1>
      <div class="phone-project">${switcher}</div>
      <nav class="spine" aria-label="Project">${SPINE.map(tab).join("")}</nav>
      ${right(running)}
    </header>`;
  };

  const SUPPORT = "support@slop.tech";
  const banner = (name) => {
    const b = state.billing;
    const offline = state.ui.offline ? `<div class="banner reconnect-banner">${ui.dot("wait", "reconnecting")}<span class="grow">Reconnecting… live numbers hold until it is back</span></div>` : "";
    return offline + alerts(name, b);
  };
  const alerts = (name, b) => {
    if (state.org.suspended) return `<div class="banner" role="status">${ui.dot("fail", "suspended")}<span class="grow">Suspended by slop.tech. <a href="mailto:${SUPPORT}">Contact support</a></span></div>`;
    if (!b.stop) return "";
    const text = b.stop.stopped ? "Production stopped · data, domains and secrets kept 30 days" : stopsIn(b);
    return `<div class="banner" role="status">${ui.dot("fail", "production")}<span class="grow">${!b.stop.stopped && wallet(state).funds <= 0 ? "Builds paused · " : ""}<span data-tick="${b.stop.stopped ? "stop-banner-done" : "stop"}">${esc(text)}</span></span>${!may("topUp") ? `<span class="small">An Owner or Billing member tops up</span>` : name === "usage" || name === "projects" ? "" : ui.topUp(state, "sm", "danger")}</div>`;
  };

  const tabbar = (name, screen) => {
    const hide = !!(state.ui.dialog || state.ui.drawer || (screen.sheet && screen.sheet(state)));
    const status = tabStatus(project());
    return `<nav class="tabbar" aria-label="Project tabs"${hide ? " hidden" : ""}>${SPINE.map(([n, l, i]) => `<a href="#${n}" data-go="${n}"${n === name ? ' aria-current="page"' : ""}>${ui.icon(i, 20)}<span>${l}</span>${tabDot(status[n])}</a>`).join("")}</nav>`;
  };

  const ownPrimary = (name) => { const own = screens[name].ownPrimary; return typeof own === "function" ? own(state) : !!own; };
  const publicNav = (name) => `<header class="public-nav">
      <a class="brand" href="#home" data-go="home" aria-label="slop.tech"><slop-studio view="brand"></slop-studio><span class="wordmark">slop<span class="tone-brand">.</span>tech</span></a>
      <nav class="links" aria-label="Site">
        ${state.me.signedIn && !memberships().length ? ui.btn("Sign out", "account-sign-out", { kind: "ghost", size: "sm" })
          : state.me.signedIn
          ? ui.btn("Open workspace", null, { go: "projects", kind: ownPrimary(name) ? "" : "primary", size: "sm" })
          : name === "signin" && state.ui.signinMode !== "join" ? ""
          : ui.btn("Sign in", "signin-mode", { kind: ownPrimary(name) ? "" : "primary", size: "sm", data: { mode: "in", story: 'spec/identity/index.md, "Story: Sign in and stay signed in"', quint: "signIn" } })}
      </nav>
    </header>`;

  const drawers = {};
  const dialogs = {};

  const chrome = (name, screen, body) => {
    if (screen.shell === "bare") return body;
    if (screen.shell === "public") return `<div class="public">${publicNav(name)}<main class="public-body">${body}</main></div>`;
    return `<div class="shell${state.ui.rail ? " rail-open" : ""}">${rail(name)}<div class="main">${topbar(name, screen)}${banner(name)}<main class="view${screen.flush ? " flush" : ""}" id="view">${body}</main>${screen.shell === "project" ? tabbar(name, screen) : ""}</div></div>`;
  };

  const overlays = () => {
    let out = "";
    if (state.ui.drawer && drawers[state.ui.drawer]) {
      const d = drawers[state.ui.drawer];
      out += `<aside class="drawer" tabindex="-1" aria-label="${esc(d.title)}"><div class="drawer-head"><h2 class="grow">${esc(d.title)}</h2>${ui.btn("", "close-drawer", { kind: "ghost icon", icon: "x", label: "Close" })}</div><div class="drawer-body">${d.render(state)}</div></aside>`;
    }
    if (state.ui.dialog && dialogs[state.ui.dialog]) {
      const d = dialogs[state.ui.dialog];
      out += `<div class="overlay" data-act="close-dialog" data-self="1"><div class="dialog ${d.wide ? "wide" : ""}" role="dialog" aria-modal="true" tabindex="-1" aria-label="${esc(d.title)}"><div class="row between"><h2>${esc(d.title)}</h2>${ui.btn("", "close-dialog", { kind: "ghost icon", icon: "x", label: d.closeLabel || "Close" })}</div>${d.render(state)}</div></div>`;
    }
    return out;
  };

  /* The address: a name, then segments after "/", then parameters after "?". Removed places keep their names as aliases that redirect. */
  const parse = (hash) => {
    const raw = String(hash || "").replace(/^#/, "");
    const q = raw.indexOf("?");
    const [name, ...segs] = (q < 0 ? raw : raw.slice(0, q)).split("/");
    const query = new URLSearchParams(q < 0 ? "" : raw.slice(q + 1));
    const kept = segs.filter(Boolean);
    return { name, seg: kept[0] || null, segs: kept, query, params: Object.fromEntries(query), hash: raw };
  };
  const DEVICE_TARGET = new Map([["ios", "ios"], ["android", "android"], ["browser", "web"], ["desktop", "macos"]]);
  const sectionOf = (spec) => {
    const linked = state.prd.find((x) => x.stories.some(([id]) => id === spec));
    const sp = state.specs.find((x) => x.id === spec);
    return (linked && linked.id) || (sp && sp.prd && sp.prd[0]) || null;
  };
  const ALIASES = {
    made: () => "home?at=made",
    specs: (r) => {
      const section = r.seg && sectionOf(r.seg);
      if (!section) return "prd";
      Object.assign(state.ui, { prdSection: section, prdStory: r.params.story || r.seg });
      return `prd/${section}`;
    },
    runs: (r) => {
      const { device } = r.params;
      if (device) return `ship/${DEVICE_TARGET.get(device) || "web"}?${new URLSearchParams({ session: device })}`;
      const thread = project() && VC.newestRunning(state);
      return thread ? `chat/${thread.id}?panel=checks` : "chat";
    },
    containers: () => "settings/machines",
    cache: () => "settings/machines",
    repo: () => "settings/code",
    admin: () => state.me.signedIn ? null : "signin?mode=in",
    signin: (r) => (state.me.signedIn && !r.params.code && !r.params.device && !r.params.invite ? "projects" : null),
  };
  const route = () => {
    let r = parse(location.hash);
    for (let i = 0; i < 3 && ALIASES[r.name]; i += 1) {
      const to = ALIASES[r.name](r);
      if (!to || to === r.hash) break;
      history.replaceState(null, "", `#${to}`);
      r = parse(to);
    }
    return r;
  };

  const barred = (r) => (!state.me.signedIn || !screens[r.name] ? null : !may(r.name) ? screens[r.name].title : r.name === "settings" && r.seg === "delete" && !may("deleteProject") ? "Deleting a project" : null);
  const current = () => {
    const r = route();
    const name = screens[r.name] ? r.name : screens.home ? "home" : Object.keys(screens)[0];
    const needsProject = screens[name].shell === "project" || name === "review" || name === "settings";
    if (state.me.signedIn && screens.closed && screens[name].shell !== "public" && screens[name].shell !== "bare" && (state.org.deleted || !memberships().length)) return "closed";
    if (name === "closed" && !(state.me.signedIn && state.org.deleted)) return state.me.signedIn ? "projects" : "signin";
    return (needsProject && !state.projects.length) || barred({ ...r, name }) ? (screens.projects ? "projects" : name) : name;
  };

  const keyOf = (el) => {
    if (!el || !el.dataset) return null;
    if (el.id) return { id: el.id };
    return Object.keys(el.dataset).length ? { tag: el.tagName, data: JSON.stringify(el.dataset) } : null;
  };
  const byKey = (root, key) => {
    if (!key) return null;
    return key.id ? document.getElementById(key.id) : [...root.querySelectorAll(key.tag)].find((el) => JSON.stringify(el.dataset) === key.data);
  };

  const SCROLLERS = ["#view", ".scroll-x", ".drawer-body", ".dialog", ".rail-scroll"];

  let rendering = false;
  const failedBody = (screen) => `<div class="page"><div class="well row wrap" role="alert">${ui.dot("fail", "failed")}<span class="grow">Couldn't load ${esc(screen.title || "this page")}. The server didn't answer in time.</span>${ui.btn("Retry", "load-retry", { size: "sm" })}</div></div>`;
  const loadingBody = (screen) => `<div class="page"><div class="card flush list" aria-busy="true" aria-label="Loading ${esc(screen.title || "")}">${[64, 42, 56].map((w) => `<div><span class="placeholder" style="width:${w}%"></span></div>`).join("")}</div></div>`;
  const render = () => {
    if (Studio.viewingExample()) return;
    if (ticking || rendering) { dirty = true; return; }
    rendering = true;
    try { paint(); } finally { rendering = false; }
  };
  const paint = () => {
    const root = document.getElementById("app");
    focus(state.ui.project);
    const name = current();
    const screen = screens[name];
    const same = root.dataset.screen === name;
    const active = document.activeElement;
    const held = keyOf(active);
    let sel = null;
    try { if (held && typeof active.selectionStart === "number") sel = [active.selectionStart, active.selectionEnd]; } catch (e) { sel = null; }
    const scrolls = same ? SCROLLERS.map((q) => [...root.querySelectorAll(q)].map((el) => [el.scrollLeft, el.scrollTop])) : [];
    const lists = same ? [...root.querySelectorAll("[data-stick-bottom]")].map((el) => ({ key: el.dataset.stickBottom, count: el.childElementCount, top: el.scrollTop, atEnd: el.scrollHeight - el.scrollTop - el.clientHeight < 8 })) : [];
    Studio.paint(root, chrome(name, screen, state.ui.failed === name ? failedBody(screen) : state.ui.loading === name ? loadingBody(screen) : screen.render(state)) + overlays());
    root.dataset.screen = name;
    document.title = screen.title ? `${screen.title} · slop.tech` : "slop.tech";
    scrolls.forEach((was, i) => root.querySelectorAll(SCROLLERS[i]).forEach((el, j) => { if (was[j]) [el.scrollLeft, el.scrollTop] = was[j]; }));
    root.querySelectorAll("[data-stick-bottom]").forEach((el, i) => {
      const was = lists[i];
      el.scrollTop = was && !was.atEnd && was.key === el.dataset.stickBottom && was.count === el.childElementCount ? was.top : el.scrollHeight;
    });
    const spine = root.querySelector(".spine");
    const here = spine && spine.querySelector('[aria-current="page"]');
    if (here) spine.scrollLeft = here.offsetLeft - (spine.clientWidth - here.offsetWidth) / 2;
    const measure = (sel, prop) => {
      const el = root.querySelector(sel);
      if (el && el.offsetHeight) document.documentElement.style.setProperty(prop, `${el.offsetHeight}px`);
      else document.documentElement.style.removeProperty(prop);
    };
    measure(".chat-foot", "--composer-h");
    measure(".tabbar:not([hidden])", "--tabbar-h");
    const reveal = state.ui.reveal && document.getElementById(state.ui.reveal);
    state.ui.reveal = null;
    if (reveal) {
      const pane = reveal.closest("#view, .drawer-body, .dialog") || document.scrollingElement;
      pane.scrollTo({ top: pane.scrollTop + reveal.getBoundingClientRect().top - pane.getBoundingClientRect().top - 16 });
    }
    if (root.querySelector(".shell")) document.scrollingElement.scrollTop = 0;
    const pop = root.querySelector(".menu-pop");
    if (pop) {
      const pane = (pop.closest("#view, .drawer-body, .dialog") || document.documentElement).getBoundingClientRect();
      const button = pop.parentElement.getBoundingClientRect();
      if (pop.getBoundingClientRect().bottom > Math.min(pane.bottom, innerHeight) && button.top - Math.max(pane.top, 0) > pop.offsetHeight) pop.classList.add("up");
    }
    painters.forEach((fn) => fn(state, name));

    const { dialog, drawer } = state.ui;
    if (dialog) [...root.children].forEach((el) => { el.inert = !el.classList.contains("overlay"); });
    const opened = dialog && dialog !== shown.dialog ? ".dialog" : drawer && drawer !== shown.drawer ? ".drawer" : null;
    if (opened && !shown.dialog && !shown.drawer) opener = held;
    const closed = (shown.dialog || shown.drawer) && !dialog && !drawer;
    shown = { dialog, drawer };
    const wanted = state.ui.focus && document.getElementById(state.ui.focus);
    state.ui.focus = null;
    const back = !wanted && !opened && byKey(root, held);
    const target = wanted || (opened ? root.querySelector(`${opened} :is(input, textarea, select)`) || root.querySelector(opened) : back || (closed && byKey(root, opener)));
    if (closed) opener = null;
    if (!target) return;
    target.focus({ preventScroll: target === back });
    if (back && sel && target.setSelectionRange) try { target.setSelectionRange(sel[0], sel[1]); } catch (e) { sel = null; }
  };

  /* An address naming something that is not there goes to Projects and says what was not found. */
  const TARGETS = ["web", "ios", "android", "macos", "windows"];
  const SEGS = { team: ["members", "activity"], prefs: ["notifications", "approvals", "sign-in", "appearance"], admin: ["organizations", "keys", "logs", "cleanup"], usage: [], agents: [], design: [], projects: [], closed: [] };
  const missing = (r) => {
    const rec = state.ui.project && records(state.ui.project);
    if (!state.me.signedIn || !r.name) return null;
    if (!screens[r.name]) return "Page";
    if (!r.seg) return null;
    if ((r.name === "chat" || r.name === "build") && rec && !rec.threads.some((t) => t.id === r.seg)) return "Thread";
    if (r.name === "prd" && rec && !rec.prd.some((x) => x.id === r.seg)) return "PRD section";
    if (r.name === "ship" && !TARGETS.includes(r.seg)) return "Ship target";
    if (r.name === "settings" && !SETTINGS.some(([id]) => id === r.seg)) return "Setting";
    if (r.name === "admin" && r.seg === "org") return state.tenants.some((t) => t.slug === decodeURIComponent(r.segs[1] || "")) ? null : "Organization";
    if (SEGS[r.name] && !SEGS[r.name].includes(r.seg)) return "Page";
    return null;
  };
  const enter = () => {
    const shut = barred(route());
    const lost = !shut && missing(route());
    if (lost) { history.replaceState(null, "", "#projects"); toast(`${lost} not found`); }
    else if (shut) { history.replaceState(null, "", "#projects"); toast(`${shut} is not open to your role`); }
    else if (route().name === "closed" && state.me.signedIn && !state.org.deleted) history.replaceState(null, "", "#projects");
    const r = route();
    const screen = screens[r.name];
    if (r.name !== "settings") state.ui.secret = null;
    if (r.name !== "admin" && state.ui.adminOrg) Object.assign(state.ui, { adminOrg: null, supportActivity: [] });
    if (state.ui.failed !== r.name) state.ui.failed = null;
    if (state.ui.failNext && screen && screen.shell !== "public" && (screen.shell !== "bare" || r.name === "review")) Object.assign(state.ui, { failNext: false, failed: r.name });
    if (screen && screen.enter && state.ui.failed !== r.name) screen.enter(state, r);
  };

  let navigating = false;
  const go = (target) => {
    Object.assign(state.ui, { rail: false, drawer: null, dialog: null, menu: null });
    if (location.hash.slice(1) === target) { enter(); render(); }
    else { navigating = true; location.hash = target; }
  };

  const toast = (text, undo) => {
    if (ticking && state.here !== ticking.home) return;
    const box = document.getElementById("toasts");
    box.innerHTML = `<div class="toast">${esc(text)}${undo ? `<button type="button" class="plain toast-undo" data-act="${undo.act}"${attrs(undo.data)}>${esc(undo.label || "Undo")}</button>` : ""}</div>`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { box.innerHTML = ""; }, undo ? 6000 : 2200);
  };

  const HALTED = new Set(["ship-rollback", "ship-deploy", "ship-ask", "ship-domain-fee", "ship-domain-add", "ship-domain-remove", "ship-service", "ship-postgres", "ship-db-copy", "ship-db-swap", "ship-build", "ship-rebuild", "ship-resubmit", "ship-submit", "ship-release",
    "ask-raise-cap", "raise-cap", "save-cap", "redeem-key", "remove-key", "settings-name-save", "settings-auto-merge", "settings-parallel", "settings-secret-save", "settings-secret-remove", "settings-sync", "settings-sync-yes", "settings-sleep", "settings-wake", "settings-machine-delete",
    "set-role", "invite", "rename-org", "new-project", "agents-add", "connected-add", "agents-move", "agents-remove", "projects-start", "delete-org", "create-project", "delete-project", "restore-project", "approve", "refuse"]);
  const GENERATES = new Set(["send", "answer", "approve-plan", "build-plan", "goal-choose", "goal-stop-ask", "thread-retry", "thread-adopt", "thread-unblock", "handoff", "prd-start", "design-first", "design-send"]);
  const on = (name, fn) => {
    actions[name] = (...args) => {
      if (HALTED.has(name) && state.org.suspended) return toast("Read only while suspended");
      if (GENERATES.has(name) && !canGenerate(state) && !(name === "thread-retry" && generation(state) === "promptLimit")) return toast(generationMessage(state));
      return fn(...args);
    };
  };
  const act = (name, data = {}) => actions[name] && actions[name]({ dataset: data }, null, data);
  const setText = (key, html) => state.ui.offline || (ticking && state.here !== ticking.home) || document.querySelectorAll(`[data-tick="${key}"]`).forEach((el) => { el.innerHTML = html; });

  const setTheme = (mode) => {
    state.prefs.theme = mode;
    document.documentElement.classList.toggle("dark", mode === "dark");
    document.documentElement.classList.toggle("light", mode === "light");
  };

  on("set", (el) => {
    const raw = el.dataset.value;
    put(el.dataset.path, raw === "true" ? true : raw === "false" ? false : /^-?\d+(\.\d+)?$/.test(raw) ? Number(raw) : raw);
  });
  on("toggle-rail", () => { state.ui.rail = !state.ui.rail; });
  on("menu", (el) => { state.ui.menu = state.ui.menu === el.dataset.id ? null : el.dataset.id; });
  on("set-theme", (el) => setTheme(el.dataset.value));
  on("open-drawer", (el) => { state.ui.drawer = el.dataset.name; });
  on("close-drawer", () => { state.ui.drawer = null; });
  on("open-dialog", (el) => { state.ui.rail = false; state.ui.dialog = el.dataset.name; state.ui.dialogArg = el.dataset.arg || null; });
  on("close-dialog", () => { state.ui.dialog = null; });
  on("open-project", (el) => { state.ui.project = el.dataset.id; go(VC.projectChat(state, state.ui.project)); });
  on("new-project", (el) => {
    state.ui.rail = false;
    if (!may("build")) return;
    if (current() === "projects" && !el.dataset.from) { state.ui.focus = "projects-prompt"; return; }
    state.ui.newProject.from = el.dataset.from || "prompt";
    if (el.dataset.from === "prompt") state.ui.focus = "np-name";
    state.ui.dialog = "new-project";
  });
  const clearViewer = () => Object.assign(state.ui, {
    prompt: "", promptTier: "Normal", promptAttachments: [], promptAttachmentError: "",
    secret: null, connect: {}, orgDraft: "", signinEmail: "", signinStep: "choose",
    newProject: VC_PROJECT_DRAFT(), chatDrafts: {}, reviewDrafts: {}, reviewDraft: "", reviewReply: "", reviewPinning: false, reviewDrop: null,
    reviewAccess: null, reviewVisitor: null, reviewScope: null, reviewerId: null, reviewName: "", reviewNameDraft: "", reviewEmailDraft: "", reviewAsk: null, previewing: false,
    menu: null, rail: false, drawer: null, pending: null, dialog: null, dialogArg: null, passkeyProof: null, deleteDraft: "", orphanScope: null,
    adminOrg: null, adminFind: "", supportActivity: null, workspaceOrder: null, workspaceOffer: null, manageAccess: null, accessName: "", revoking: null,
    workspaceCode: "", inviteCode: "", inviteMonths: "", invitePercent: "",
  });
  const signOut = (to = "signin?mode=in") => {
    clearViewer();
    Object.assign(state.ui, { signinMode: "in", joinKey: null, keyDraft: "" });
    state.me.signedIn = false;
    go(to);
  };
  on("account-sign-out", () => {
    toast("Signed out");
    signOut();
  });
  on("deal-open", (el) => { state.ui.dealOpen = el.dataset.id; state.ui.focus = el.dataset.id; });
  on("banner-top-up", () => go("usage"));
  on("copy", (el) => {
    Studio.writeClipboard(el.dataset.text).then((ok) => toast(ok ? "Copied" : "Couldn’t copy. Select the text and copy it."));
  });
  on("toast", (el) => toast(el.dataset.text));
  on("load-retry", () => {
    Object.assign(state.ui, { failed: null, loading: current() });
    enter();
  });
  on("att-remove", (el) => attRemove(el.dataset.path, el.dataset.err, el.dataset.id));
  on("att-clear-error", (el) => { if (el.dataset.err) put(el.dataset.err, ""); });

  const verdict = (verb, title) => `${verb}: ${title}`;
  const VERBS = { production: "Deploy", restores: "Replace", stores: "Submit", desktop: "Release", secrets: "Save", deletes: "Delete" };
  const ask = (key, act, data, what, test = needs) => {
    if (data.confirmed || !test(key, what.cents)) return false;
    const plain = Object.fromEntries(Object.entries(data).filter(([k, v]) => k !== "act" && k !== "confirmed" && v != null));
    state.ui.pending = { act, data: plain, title: what.title, detail: what.detail || "", verb: what.verb || VERBS[key] || "Approve" };
    state.ui.dialog = "stepup";
    return true;
  };
  /* A passkey approves one action: it is recorded, then the action runs once, confirmed. An inbox approval records itself. */
  on("passkey", (el) => {
    const { run, what, act, ...data } = { ...el.dataset };
    state.ui.dialog = null;
    state.ui.pending = null;
    if (!state.prefs.passkeys.length) state.prefs.passkeys.push({ name: "This browser", addedDays: 0 });
    if (run !== "approve" && run !== "device-approve" && route().name !== "admin") state.audit.unshift({ icon: "shield", what: verdict("Approved with passkey", what), by: state.me.name, channel: data.channel || "web", ...VC.activityStamp() });
    const confirmed = { ...data, confirmed: "1" };
    actions[run]({ dataset: confirmed }, null, confirmed);
  });
  dialogs.stepup = {
    title: "Confirm it's you",
    render: (s) => {
      const p = s.ui.pending;
      if (!p) return "";
      return `<div class="stack loose"><div class="stack tight"><strong>${esc(p.title)}</strong>${p.detail ? `<p class="small quiet">${esc(p.detail)}</p>` : ""}</div>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.passkey(p.act, p.data, p.title, "", { label: p.verb })}</div></div>`;
    },
  };

  /* What waits on the person, most urgent first: production and the wallet, then questions and approvals, then spend raises, oldest first within each.
     On a project's screens its own asks come first. */
  const RANK = { wallet: 0, production: 0, question: 1, deploy: 1, approval: 1, handoff: 1, switch: 1, spend: 2 };
  const starter = (i) => {
    const r = i.project && records(i.project);
    const t = r && r.threads.find((x) => x.id === i.thread);
    return t ? t.by : i.kind === "switch" ? account(i.from).owner : null;
  };
  const settles = (i) => (state.org.suspended && i.kind !== "wallet" ? false : ["deploy", "production", "restore"].includes(i.kind) ? ["Owner", "Admin"].includes(role())
    : i.kind === "spend" ? may("caps") : i.kind === "wallet" ? may("topUp")
    : ["question", "handoff", "switch", "retry"].includes(i.kind) ? may("build") && [state.me.email, null].includes(present(starter(i))) : may("build"));
  const present = (email) => (email && state.team.some((m) => m.email === email && !m.pending && MAY.build.includes(m.role)) ? email : null);
  const waiting = (s, here) => s.inbox.filter((i) => !i.done && settles(i))
    .map((i, at) => ({ i, at }))
    .sort((a, b) => (here ? (b.i.project === here) - (a.i.project === here) : 0) || (RANK[a.i.kind] ?? 1) - (RANK[b.i.kind] ?? 1) || b.i.minutesAgo - a.i.minutesAgo || a.at - b.at)
    .map(({ i }) => i);
  const questionCard = (i) => {
    const r = i.project && records(i.project);
    return r && (r.messages[i.thread] || []).find((x) => x.card && x.card.kind === "question");
  };
  const optionsOf = (s, i) => (questionCard(i) || { card: { options: [] } }).card.options;
  const left = (i) => { const r = i.project && records(i.project); return !!(r && (r.threads.find((x) => x.id === i.thread) || {}).left); };
  const questionOf = (i) => (i.kind === "question" ? (questionCard(i) || {}).text || i.detail || "" : "");
  ui.waitActions = (s, i) => {
    if (i.actions) return i.actions.map((a) => ui.btn(a.label, a.act, { size: "sm", icon: a.icon, data: a.data })).join("");
    if (i.kind === "wallet") return ui.topUp(s, "sm", s.billing.stop ? "danger" : "");
    const paused = i.project && (s.projects.find((p) => p.id === i.project) || {}).capPaused;
    if (paused && (i.kind === "question" || i.kind === "retry")) return `${VC.raiseAction(s, s.projects.find((p) => p.id === i.project), { size: "sm" })}${ui.btn("Open thread", "inbox-answer", { kind: "ghost", size: "sm", data: { id: i.id } })}`;
    if (i.kind === "question" && left(i)) return `${ui.btn("Continue on my account", "thread-adopt", { size: "sm", data: { project: i.project, id: i.thread } })}${ui.btn("Open thread", "inbox-answer", { kind: "ghost", size: "sm", data: { id: i.id } })}`;
    if (i.kind === "question") return `${optionsOf(s, i).map((o) => ui.btn(o, "answer", { size: "sm", data: { project: i.project, thread: i.thread, text: o } })).join("")}${ui.btn("Open thread", "inbox-answer", { kind: "ghost", size: "sm", data: { id: i.id } })}`;
    const verb = i.kind === "spend" ? `Raise to ${ui.credits(i.capCents)}` : "Approve";
    return `${ui.btn(verb, "approve", { size: "sm", icon: VC.risky(i.approve, i.cents) ? "shield" : "", data: { id: i.id } })}${ui.btn("Decline", "refuse", { kind: "ghost", size: "sm", data: { id: i.id } })}`;
  };
  const EXPIRY_MIN = 1440;
  const where = (s, i, here) => (i.project && i.project === here ? "" : `${esc((s.projects.find((x) => x.id === i.project) || s.org).name)} · `);
  ui.waitRow = (s, i, here) => `<div class="wait-row"${i.kind === "wallet" ? ` data-tone="fail" data-story='spec/billing/index.md, "Story: Never be surprised by a bill"' data-quint="warningsDue"` : ""}>
      <span class="tiny quiet">${where(s, i, here)}${ui.ago(i.minutesAgo)}${i.approve ? ` · expires in ${Math.max(1, Math.ceil((EXPIRY_MIN - i.minutesAgo) / 60))}h` : ""}</span>
      <strong>${esc(i.title)}</strong>${questionOf(i) ? `<span class="small">${esc(questionOf(i))}</span>` : ""}${i.kind === "wallet" && s.billing.stop ? `<span class="small quiet">${s.billing.stop.stopped ? "Data kept 30 days" : "Builds paused"}</span>` : ""}
      <div class="row wrap wait-acts">${ui.waitActions(s, i)}</div></div>`;
  const settled = (s, here) => s.inbox.filter((i) => i.done && i.approve && (i.expired || (i.settledBy && i.settledBy !== s.me.name)) && settles(i)).sort((a, b) => (here ? (b.project === here) - (a.project === here) : 0));
  const settledRow = (s, i, here) => `<div class="wait-row"><span class="tiny quiet">${where(s, i, here)}${ui.ago(i.minutesAgo)}</span><strong class="quiet">${esc(i.title)}</strong>
      <span class="small quiet">${i.expired ? "Expired" : `Settled by ${esc(i.settledBy)} · ${esc(i.verdict || "Approved")}`}</span></div>`;
  ui.topUp = (s, size = "", kind = "") => s.billing.workspace?.active ? VC.workspaceTopUp(s, size, kind) : may("topUp") ? ui.btn("Open billing", null, { kind, size, go: "usage" }) : "";
  ui.deployTitle = (v, merged, name) => `${merged ? "Deploy" : "Merge and deploy"} ${name ? `${name} ` : ""}${v} to production`;
  ui.releaseStorage = (s) => {
    const database = s.resources.find((r) => r.kind === "Database");
    if (!database) return;
    const engine = database.what === "Postgres" ? "postgres" : "database";
    return s.resources.some((r) => r.kind === "Files") ? engine + "AndFiles" : engine;
  };
  ui.deployDetail = (s, title) => {
    const storage = ui.releaseStorage(s);
    return `${title}, checks passed.${storage ? ` The app and API ship together with ${Studio.storageNames[storage]}. Preview data stays separate from production.` : ""}`;
  };
  ui.waitList = (s, items, here) => `<div class="card flush waits">${items.map((i) => ui.waitRow(s, i, here)).join("")}${settled(s, here).map((i) => settledRow(s, i, here)).join("")}</div>`;

  /* Connecting an agent: a vendor, then where it runs (only the ways that vendor permits, pay as you go never on a trial), then that way's panel.
     Its state sits in ui.connect[key]; a finished connection runs the host's "connected-<key>" action with { vendor, way, key?, limitCents?, bridge? }. */
  const waysFor = (s, vendor) => s.ways.filter((w) => w.open.includes(vendor) && !(w.id === "metered" && s.billing.trial));
  const slot = (key) => {
    const all = (state.ui.connect ||= {});
    const was = (all[key] ||= { vendor: "claude", way: "local", step: 1, box: 0, apiKey: "", limit: 25, bridge: null });
    if (!waysFor(state, was.vendor).some((w) => w.id === was.way)) was.way = (waysFor(state, was.vendor)[0] || {}).id;
    return was;
  };
  ui.vendorRow = (s, key, opts = {}) => {
    const c = slot(key);
    return `<div class="vendors${opts.compact ? " compact" : ""}" role="radiogroup" aria-label="Agent">${Object.entries(s.vendors).map(([id, v]) => `<button type="button" role="radio" aria-checked="${c.vendor === id}" data-act="connect-vendor" data-key="${key}" data-id="${id}">${ui.mark(id, opts.compact ? "" : "lg")}<span class="small clip">${esc(v.name)}</span></button>`).join("")}</div>`;
  };
  const wayRows = (s, key, c, steps) => (steps
    ? `<div class="ways" role="group" aria-label="Runs on">${waysFor(s, c.vendor).map((w) => `<button type="button" class="way" data-act="connect-way" data-key="${key}" data-id="${w.id}"><strong>${esc(w.name)}</strong><span class="small quiet clip">${esc(w.line)}</span><span class="way-go">${ui.icon("arrow", 14)}</span></button>`).join("")}</div>`
    : `<div class="ways" role="radiogroup" aria-label="Runs on">${waysFor(s, c.vendor).map((w) => `<button type="button" role="radio" class="way" aria-checked="${c.way === w.id}" data-act="connect-way" data-key="${key}" data-id="${w.id}"><span class="way-radio" aria-hidden="true"></span><strong>${esc(w.name)}</strong><span class="small quiet clip">${esc(w.line)}</span></button>`).join("")}</div>`);
  const limitField = (key) => `<div class="field"><span>Monthly limit</span>${ui.amount({ model: `ui.connect.${key}.limit`, presets: [10, 25, 50, 100], id: `connect-${key}-limit`, label: "Monthly limit in dollars", presetsLabel: "Common limits" })}</div>`;
  const connectPanel = (s, key, c, opts) => {
    const v = s.vendors[c.vendor];
    const verb = opts.verb || "Connect";
    const done = (label, extra = {}) => `<button type="button" class="btn primary" data-act="connected-${key}" data-vendor="${c.vendor}" data-way="${c.way}"${attrs(extra)}>${esc(label)}</button>`;
    if (c.way === "local") {
      const online = opts.paired ? s.bridges.filter((b) => b.online && b.owner === s.me.email) : [];
      if (online.length) {
        const pick = c.bridge && online.some((b) => b.id === c.bridge) ? c.bridge : online[0].id;
        return `<div class="stack connect-panel"><div class="ways" role="radiogroup" aria-label="Computer">${online.map((b) => `<button type="button" role="radio" class="way" aria-checked="${b.id === pick}" data-act="set" data-path="ui.connect.${key}.bridge" data-value="${b.id}"><span class="way-radio" aria-hidden="true"></span><strong>${esc(b.name)}</strong>${ui.dot("ok", "online")}</button>`).join("")}</div>
          <div class="row end">${done(verb === "Connect" ? "Add" : verb, { bridge: pick })}</div></div>`;
      }
      const native = c.vendor === "codex" || c.vendor === "claude";
      const start = native ? `Open ${esc(v.harness)} with your ${c.vendor === "codex" ? "ChatGPT" : "Claude"} account` : `Configure ${esc(v.harness)}`;
      const setup = `<strong>${start}</strong><p class="small quiet">Run this in your project folder. Approve Slop access in your browser.</p>
        ${ui.cmd(`slop connect ${c.vendor} --url https://slop.tech${native ? " --open" : ""}`)}
        <span>Or add <code>https://slop.tech/mcp</code> to ${esc(v.harness)}.</span>
        <span>For the Slop CLI itself, sign in separately.</span>${ui.cmd(s.connect.login, "Copy login command")}`;
      if (opts.printed) return `<div class="stack connect-panel">${setup}
        ${opts.done ? `<div class="row base">${ui.dot("ok", "done")}<span class="grow" style="min-width:0">${esc(opts.done)}</span></div>` : `<div class="row between wrap base"><span class="quiet">Your terminal shows a link and a code</span><span class="mono quiet">${esc(s.connect.link)} · ${esc(s.connect.code)}</span></div>`}</div>`;
      const link = `signin?device=1&back=${current()}&key=${key}`;
      return `<div class="stack connect-panel"${opts.done ? "" : ` data-connect-wait="${key}"`}>${setup}
        <span class="quiet">Run this in your terminal. It shows a link and a code; <a href="#${link}" data-go="${link}">open the link</a> and confirm.</span>
        <div class="row base">${opts.done ? `${ui.dot("ok", "done")}<span class="grow" style="min-width:0">${esc(opts.done)}</span>` : `${ui.dot("run", "waiting")}<span class="grow" style="min-width:0">Waiting for your computer</span>`}</div></div>`;
    }
    if (c.way === "box") {
      if (!c.box) return `<div class="stack connect-panel"><div class="row wrap small quiet">${ui.icon("shield", 14)}<span>Login stays in your box</span><span class="right">${esc(s.ways.find((w) => w.id === "box").rate)}</span></div>
        <div class="row end">${ui.btn(`Sign in to ${v.name}`, "connect-box", { kind: "primary", data: { key } })}</div></div>`;
      return `<div class="stack connect-panel" data-connect-wait="${key}">
        <div class="row between wrap base"><a href="#" data-act="toast" data-text="Opens ${esc(v.name)} sign-in">${ui.icon("out", 14)}Open ${esc(v.name)} sign-in</a><span class="big mono">${esc(s.connect.boxCode)}</span></div>
        <div class="row wrap small quiet">${ui.icon("shield", 14)}<span>Login stays in your box</span><span class="right">${esc(s.ways.find((w) => w.id === "box").rate)}</span></div>
        <div class="row between wrap"><span class="row">${ui.dot("run", "waiting")}<span>Waiting for ${esc(v.name)}</span></span>${ui.btn("I entered the code", `connected-${key}`, { kind: "ghost", size: "sm", data: { vendor: c.vendor, way: "box" } })}</div></div>`;
    }
    if (c.way === "key") return `<form class="stack connect-panel" data-submit="connect-submit" data-key="${key}">
        <label class="field"><span>${esc(v.maker)} API key</span><input class="input mono" type="password" id="connect-${key}-key" data-model="ui.connect.${key}.apiKey" value="${esc(c.apiKey)}" autocomplete="off"></label>
        ${limitField(key)}<div class="row end"><button type="submit" class="btn primary">${esc(verb)}</button></div></form>`;
    return `<form class="stack connect-panel" data-submit="connect-submit" data-key="${key}"><span class="quiet">${esc(s.ways.find((w) => w.id === "metered").line)}</span>
        ${limitField(key)}<div class="row end"><button type="submit" class="btn primary">${esc(verb)}</button></div></form>`;
  };
  const CODE_SECS = 15 * 60;
  const codeLapsed = () => (state.connect.ageSecs || 0) >= CODE_SECS;
  tickers.push({ fn: (s) => { s.connect.ageSecs = (s.connect.ageSecs || 0) + 1; } });
  ui.connectAgent = (s, key, opts = {}) => {
    const c = slot(key);
    if (opts.ways === false) c.way = "local";
    const label = (text) => `<span class="field-label">${text}</span>`;
    if (opts.steps && c.step === 2) return `<div class="stack loose connect-agent" data-connect="${key}"><div class="row">${ui.mark(c.vendor)}<strong class="grow clip">${esc(s.vendors[c.vendor].name)} · ${esc((s.ways.find((w) => w.id === c.way) || {}).name || "")}</strong>${ui.btn("Change", "connect-back", { kind: "ghost", size: "sm", data: { key } })}</div>${connectPanel(s, key, c, opts)}</div>`;
    return `<div class="stack loose connect-agent" data-connect="${key}">
      <div class="stack tight">${opts.steps ? label("Agent") : ""}${ui.vendorRow(s, key, { compact: opts.steps })}</div>
      ${opts.ways === false ? "" : `<div class="stack tight">${label("Runs on")}${wayRows(s, key, c, opts.steps)}</div>`}
      ${opts.steps ? "" : connectPanel(s, key, c, opts)}
    </div>`;
  };
  on("connect-vendor", (el) => {
    const c = slot(el.dataset.key);
    Object.assign(c, { vendor: el.dataset.id, box: 0, step: 1 });
    slot(el.dataset.key);
  });
  on("connect-way", (el) => {
    const c = slot(el.dataset.key);
    Object.assign(c, { way: el.dataset.id, box: 0, step: 2 });
  });
  on("connect-back", (el) => { Object.assign(slot(el.dataset.key), { step: 1, box: 0 }); });
  on("connect-box", (el) => { slot(el.dataset.key).box = 1; });
  on("connect-submit", (el) => {
    const key = el.dataset.key;
    const c = slot(key);
    if (c.way === "key" && !c.apiKey.trim()) { toast(`Paste the ${state.vendors[c.vendor].maker} API key first`); return; }
    const limitCents = Math.max(100, Math.round(Number(c.limit) || 0) * 100);
    act(`connected-${key}`, { vendor: c.vendor, way: c.way, key: c.way === "key" ? c.apiKey.trim() : "", limitCents });
    c.apiKey = "";
  });

  /* One second: every ticker once, a project's once per project with its records at the top; what they asked to redraw is drawn after. */
  const pulse = () => {
    if (Studio.viewingExample()) return;
    ticking = { home: state.here };
    tickers.forEach(({ fn, each }) => {
      if (!each) { fn(state); return; }
      const home = state.here;
      state.projects.map((p) => p.id).forEach((id) => { focus(id); fn(state); });
      focus(home);
    });
    ticking = null;
    if (state.ui.loading) { state.ui.loading = null; dirty = true; }
    if (dirty) { dirty = false; render(); }
  };

  const boot = (seed) => {
    state = seed;
    const sheet = document.createElement("style");
    sheet.id = "screens";
    sheet.textContent = sheets.join("\n");
    document.head.appendChild(sheet);
    document.body.insertAdjacentHTML("beforeend", '<div class="toasts" id="toasts" role="status"></div>');
    if (state.prefs.theme && state.prefs.theme !== "system") setTheme(state.prefs.theme);
    document.addEventListener("click", (ev) => {
      if (!ev.target.closest("#app, #toasts")) return;
      const pick = ev.target.closest("[data-att-pick]");
      if (pick) {
        const input = document.getElementById(pick.dataset.attPick);
        if (input) input.click();
        return;
      }
      if (state.ui.rail && !ev.target.closest(".rail")) { state.ui.rail = false; render(); return; }
      const goEl = ev.target.closest("[data-go]");
      let actEl = ev.target.closest("[data-act]");
      if (actEl && actEl.dataset.self && ev.target !== actEl) actEl = null;
      const menu = state.ui.menu;
      if (menu && !(actEl && actEl.dataset.act === "menu")) state.ui.menu = null;
      if (actEl && (!goEl || actEl.contains(goEl) === false || actEl === goEl)) {
        const fn = actions[actEl.dataset.act];
        if (fn) {
          if (actEl.tagName === "A") ev.preventDefault();
          const before = location.hash;
          fn(actEl, ev, actEl.dataset);
          if (location.hash === before) render();
          return;
        }
      }
      if (goEl) {
        ev.preventDefault();
        if (goEl.dataset.go === "projects" && goEl.closest(".public-nav") && !chooseWorkspace("open")) render();
        else go(goEl.dataset.go);
        return;
      }
      if (menu) render();
    });
    document.addEventListener("toggle", (ev) => {
      const d = ev.target;
      if (!d.dataset || !d.dataset.disclosure || String(d.open ? 1 : 0) === d.dataset.was) return;
      d.dataset.was = d.open ? "1" : "0";
      remember(d.dataset.disclosure, d.open);
    }, true);
    const bind = (ev) => {
      const el = ev.target.closest("[data-model]");
      if (!el) return;
      const typing = el.tagName === "TEXTAREA" || (el.tagName === "INPUT" && !["checkbox", "radio", "range", "file"].includes(el.type));
      if (typing && ev.type === "change" && el.hasAttribute("data-model-live")) return;
      const value = el.type === "checkbox" ? el.checked : el.type === "range" || el.type === "number" ? Number(el.value) : el.value;
      put(el.dataset.model, value);
      if (el.type === "range" && ev.type === "input") Object.entries((screens[current()].live || (() => ({})))(state)).forEach(([key, html]) => setText(key, html));
      else if (el.hasAttribute("data-model-live") || el.type === "checkbox") render();
    };
    document.addEventListener("input", bind);
    document.addEventListener("change", (ev) => {
      const attInput = ev.target.closest("[data-att-input]");
      if (attInput) {
        if (attInput.files && attInput.files.length) {
          attAdd(attInput.dataset.attInput, attInput.dataset.attErr, attInput.files);
          attInput.value = "";
          render();
        }
        return;
      }
      bind(ev);
    });
    document.addEventListener("dragover", (ev) => {
      const drop = ev.target.closest("[data-drop-attachments]");
      if (!drop) return;
      ev.preventDefault();
      drop.classList.add("drag-over");
    });
    document.addEventListener("dragleave", (ev) => {
      const drop = ev.target.closest("[data-drop-attachments]");
      if (!drop || drop.contains(ev.relatedTarget)) return;
      drop.classList.remove("drag-over");
    });
    document.addEventListener("drop", (ev) => {
      const drop = ev.target.closest("[data-drop-attachments]");
      if (!drop) return;
      ev.preventDefault();
      drop.classList.remove("drag-over");
      const files = ev.dataTransfer && ev.dataTransfer.files;
      if (files && files.length) {
        attAdd(drop.dataset.dropAttachments, drop.dataset.dropError, files);
        render();
      }
    });
    document.addEventListener("paste", (ev) => {
      const drop = ev.target.closest("[data-drop-attachments]");
      if (!drop) return;
      const files = ev.clipboardData && ev.clipboardData.files;
      if (files && files.length) {
        ev.preventDefault();
        attAdd(drop.dataset.dropAttachments, drop.dataset.dropError, files);
        render();
      }
    });
    document.addEventListener("submit", (ev) => {
      ev.preventDefault();
      const fn = actions[ev.target.dataset.submit];
      if (fn) { fn(ev.target, ev, ev.target.dataset); render(); }
    });
    document.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape" && (state.ui.dialog || state.ui.drawer || state.ui.rail || state.ui.menu)) { Object.assign(state.ui, { dialog: null, drawer: null, rail: false, menu: null }); render(); }
      if (ev.key === "Enter" && !ev.isComposing && (ev.target.id === "projects-prompt" ? !ev.shiftKey : ev.metaKey || ev.ctrlKey)) {
        const form = ev.target.closest("form[data-submit]");
        if (form) { ev.preventDefault(); form.requestSubmit(); }
      }
    });
    window.addEventListener("hashchange", () => {
      if (Studio.viewingExample()) return;
      if (!navigating) Object.assign(state.ui, { dialog: null, pending: null, drawer: null, rail: false });
      navigating = false;
      state.ui.menu = null;
      enter();
      render();
    });
    setInterval(pulse, 1000);
    if (!Studio.openExample()) {
      enter();
      render();
    }
  };


  /* What a bill comes to under a deal key: a percent key takes its share off the plan fee and the markup; an unlimited key waives both and pays provider cost up to its allowance. */
  const applyKey = (key, bill) => {
    const unlimited = !!key && key.kind === "unlimited";
    const off = !key ? 0 : unlimited ? 1 : key.percent / 100;
    const plan = Math.round(bill.plan * (1 - off));
    const markup = unlimited ? 0 : bill.markup - Math.floor((bill.markup * off * 100) / 100);
    const allowance = unlimited ? Math.min(key.capCents, bill.provider) : 0;
    const rounding = unlimited ? 0 : bill.rounding || 0;
    const spend = bill.provider + markup + rounding - allowance;
    const included = unlimited ? 0 : Math.min(bill.included || 0, spend);
    return { off, plan, markup, rounding, allowance, included, spend, total: plan + spend - included };
  };

  const builders = (s) => s.team.filter((m) => !m.pending && MAY.build.includes(m.role));
  const covered = (s, m) => !s.billing.planDeclined && (s.billing.workspace ? s.billing.workspace.active && builders(s).includes(m) : !!m.seat && !!s.billing.term?.receipts.some((r) => r.seats.includes(m.seat)));
  const free = {
    terms: `Free includes ${Studio.freePromptLimit} prompts and ${Studio.freeBuildSeconds / Studio.hourSeconds} hours of machine builds.`,
    prompts: (s) => Math.max(0, Studio.freePromptLimit - (s.billing.trial?.promptsUsed || 0)),
    seconds: (s) => Math.max(0, Studio.freeBuildSeconds - (s.billing.trial?.secondsUsed || 0)),
    accept: (s) => {
      const trial = s.billing.trial;
      if (trial && !s.billing.term && free.prompts(s)) trial.promptsUsed = (trial.promptsUsed || 0) + 1;
    },
  };
  const generation = (s) => {
    if (s.ui.offline) return "offline";
    const me = builders(s).find((m) => m.email === s.me.email);
    if (!me || !s.me.signedIn || s.org.suspended || s.org.deleted) return "paused";
    const { term, trial, planDeclined } = s.billing;
    if ((s.billing.workspace && !s.billing.workspace.active) || planDeclined || (!term && !(trial?.daysLeft > 0 && wallet(s).trialLeft > 0))) return "subscriptionRequired";
    if (term && !covered(s, me)) return "approvalRequired";
    if (VC.stalled(s)) return "paused";
    return term ? "included" : free.prompts(s) ? "trial" : "promptLimit";
  };
  const eligible = (kind) => kind === "trial" || kind === "included";
  const canGenerate = (s) => eligible(generation(s));
  const generationCopy = {
    offline: "Reconnect to check your generation allowance.",
    trial: free.terms,
    promptLimit: `All ${Studio.freePromptLimit} free prompts used. Choose a paid plan for new prompts.`,
    included: "Generation uses your workspace allowance.",
    approvalRequired: "Ask an Owner or Billing member to approve your builder seat.",
    subscriptionRequired: "A paid workspace subscription is required to generate apps.",
    paused: "Generation is paused for this workspace.",
  };
  const generationMessage = (s) => generationCopy[generation(s)];
  ui.generation = (s) => {
    if (!s.me.signedIn || !may("agents")) return "";
    if (s.ui.offline) return `<p class="small quiet" role="status">${generationCopy.offline}</p>`;
    const kind = generation(s);
    const manage = !eligible(kind) && may("topUp") && !s.org.suspended;
    return `<div class="small quiet row wrap" role="status"><span>${generationCopy[kind]}</span>${manage ? ui.btn("Open billing", null, { kind: "ghost", size: "sm", go: "usage" }) : ""}</div>`;
  };
  const subscription = (b) => {
    if (b.workspace) return { plan: b.workspace.paid, included: 0 };
    if (b.planDeclined) return { plan: 0, included: b.planDeclined.used };
    const paid = b.term?.receipts || [];
    return { plan: paid.reduce((n, r) => n + r.amount, 0), included: paid.reduce((n, r) => n + r.credit, 0) };
  };
  /* What the month's usage metered at list price plus the full markup, before what a key took off; the live part the clock adds lands on the line it was charged to. */
  const bill = (s) => {
    const b = s.billing;
    const sum = (list) => list.reduce((n, x) => n + x, 0);
    const metered = (l) => (VC_UNIT_SECS[l.unit] ? sum(Object.values((b.liveSecs || {})[l.cat] || {})) / VC_UNIT_SECS[l.unit] : 0);
    const rows = b.lines.map((l) => ({ ...l, qty: l.own ? l.qty : VC_QTY(l.unit, (l.amount || 0) + metered(l)), provider: l.costCents, markup: l.markupCents }));
    const live = b.spentCents + b.keyOff.provider + b.keyOff.markup - sum(rows.map((r) => r.provider + r.markup));
    const own = Object.fromEntries(rows.map((r) => [r.cat, sum(Object.values((b.live || {})[r.cat] || {}))]));
    const add = (r, cents) => { const provider = Math.ceil(cents / (1 + b.markup)); r.provider += provider; r.markup += cents - provider; };
    rows.forEach((r) => add(r, own[r.cat]));
    add(rows[0], live - sum(Object.values(own)));
    const { plan } = subscription(b);
    const { credit, used: included } = wallet(s);
    return { rows, provider: sum(rows.map((r) => r.provider)), markup: sum(rows.map((r) => r.markup)), plan, included, credit, total: plan + b.spentCents - included - credit };
  };

  /* The wallet pays usage past what the plan includes: its top-ups, less what it paid for earlier months, less this month's usage past the included amount.
     A trial's wallet is its trial credit; once a card is added, the credit is spent first, then the included usage. */
  const wallet = (s) => {
    if (s.billing.workspace) return VC.workspaceWallet(s);
    const b = s.billing;
    const trial = b.trial?.creditCents ?? b.trialCredit ?? 0;
    const credit = Math.min(trial, b.spentCents);
    const { included } = subscription(b);
    const used = Math.min(included, Math.max(0, b.spentCents - credit - (b.term?.alreadyPaid || 0)));
    const past = b.spentCents - credit - used;
    const rows = [...(past ? [{ cents: -past, what: `${b.month} past ${ui.credits(included)} included`, month: b.month, live: true, minutesAgo: 0 }] : []), ...b.ledger.filter((r) => r.cents && (!r.expiresAt || r.expiresAt > Date.now()))];
    const balance = rows.reduce((n, r) => n + r.cents, 0);
    return { balance, funds: balance + trial - credit + included - used, rows, trialLeft: trial - credit, credit, included, used, past };
  };
  const unfunded = (s) => !s.billing.card && !s.billing.trial && wallet(s).funds <= 0;
  const unfundedLine = () => (may("topUp") ? "Add a card to start building" : "An Owner or a Billing member adds a card");
  /* A new container's name: the project's prefix and the next number. */
  const boxId = (s) => `${project().short}-${Math.max(0, ...s.containers.map((c) => Number(c.id.split("-")[1]) || 0)) + 1}`;
  /* A check runs on a box of its own, made for it and gone when it ends. */
  const checkBox = (s, run, thread) => {
    const id = `${project().short}-c${run.slice(2)}`;
    s.containers.push({ id, role: "Check", size: "4 vCPU, 8 GB", state: "busy", thread, idleSecs: 0, billedSecs: 0, rate: s.rates["4 vCPU, 8 GB"], start: "snapshot", startSecs: 3 });
    return id;
  };
  /* The bill line a box's time lands on. */
  const lineOf = (box) => (box.role === "Check" ? "Checks" : /^mac-/.test(box.id || box) ? "Mac runners" : /^win-/.test(box.id || box) ? "Windows runners" : "Containers");
  /* Metered cents land on the open project, on the month and on the bill's line, whole cents at a time, never more than the wallet holds and no metered time while the project is paused; the metered seconds land on the line's quantity. */
  const charge = (cents, line = "Containers", secs = 0) => {
    const p = project();
    if (!p || (secs && p.capPaused)) return 0;
    const trial = state.billing.trial;
    if (secs > 0 && trial && !state.billing.term && line !== "Devices") {
      const included = Math.min(secs, free.seconds(state));
      trial.secondsUsed = (trial.secondsUsed || 0) + included;
      p.freeBuildSeconds = (p.freeBuildSeconds || 0) + included;
      cents *= (secs - included) / secs;
      secs -= included;
      if (!secs) return 0;
    }
    const time = ((state.billing.liveSecs ||= {})[line] ||= {});
    time[p.id] = (time[p.id] || 0) + secs;
    p.fraction = (p.fraction || 0) + cents;
    if (p.fraction < 1) return cents;
    const due = Math.floor(p.fraction);
    p.fraction -= due;
    const room = Math.min(wallet(state).funds, state.billing.capCents - state.billing.spentCents, VC.capOf(p) - p.spentCents);
    const whole = Math.min(due, Math.max(0, room));
    if (!whole) return cents;
    p.spentCents += whole;
    state.billing.spentCents += whole;
    const lane = ((state.billing.live ||= {})[line] ||= {});
    lane[p.id] = (lane[p.id] || 0) + whole;
    return cents;
  };

  return {
    get state() { return state; },
    free,
    applyKey, bill, builders, covered, generation, canGenerate, generationMessage, chooseWorkspace, unfunded, unfundedLine, needs, risky, ask, lineOf, codeLapsed, verdict, questionOf, attachments,
    ui, esc, put, on, act, go, toast, render, remember, clearViewer, signOut, project, account, harness, personal, vendorOf, boot, current, setText, refreshSpend, SPINE, PLACE, ORG, records, focus, switchOrg, wallet, charge, boxId, checkBox, stopsIn,
    route, tabStatus, role, memberships, keepHomeDraft, may, MAY, who: () => state.me.email.replace(/\W/g, "_"), waiting, settles, settled, hourly: (s) => Math.round(s.containers.filter((b) => b.state === "busy" || b.state === "ready").reduce((n, b) => n + b.rate, 0)), waysFor, setTheme, SETTINGS, ORG_NAV,
    can: (name) => !!actions[name],
    afterRender: (fn) => painters.push(fn),
    screen: (name, def) => { screens[name] = def; },
    drawer: (name, def) => { drawers[name] = def; },
    dialog: (name, def) => { dialogs[name] = def; },
    tick: (fn, opts = {}) => (opts.first ? tickers.unshift({ fn, ...opts }) : tickers.push({ fn, ...opts })),
    css: (text) => sheets.push(text),
  };
})();
