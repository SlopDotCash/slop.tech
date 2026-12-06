/*
  Sharing. PRD: Sharing and teams; Preview, publish and domains 2 and 3.
    dialog "share"   ?dialog=share on any #project/... address (arg "design" or "app" picks the part; the App tab opens on "App preview").
                     Per part: who can open it (Only me | Only people I invite | Anyone with the link), the link, invite by email,
                     the people and teams with their role, the person's other teams to add, Download a copy, See what they see.
    #shared/design   bare. The design to click through and comment on (VC.parts.canvas with viewer: it asks a signed-out viewer's name and
                     adds the comment), beside the stories to read (VC.parts.storyList, read-only) and the viewer's own comments, each
                     "Sent to <owner>" until the change it asked for lands, then "Done". On a phone the two sides are a switch.
    #shared/app      bare. The app preview at its address for whoever may open it; otherwise the same plain "private" page.
    Both carry "Report this page" (VC.model.report: the staff console reads it). Something staff took down says why and stays closed to others.
    View state is state.ui.share. Demo tray: open-link, open-preview-link, open-invited, back-as-owner.
*/
(() => {
  const { ui, esc } = VC;
  const m = VC.model;
  const view = () => {
    const u = VC.state.ui;
    u.share = u.share || { key: "", part: "design", email: "", role: "view", error: "", from: "project/design", side: "design", jump: false, appScreen: null, report: "" };
    return u.share;
  };
  const { first, cap } = ui;
  const WHAT = { design: "the design", app: "the app preview" };

  /* The Share dialog. */
  const ACCESS = [
    ["invite", "people", "Only people I invite", "They sign in with a free account."],
    ["link", "globe", "Anyone with the link", "No account needed."],
  ];
  const accessPick = (p, part, which, mine) => {
    if (!mine) { const w = m.shareWords(p, which); return `<p class="row">${ui.icon(w.icon)}<span>${w.text}</span></p>`; }
    const sw = ui.toggle({ id: "share-on", label: which === "app" ? "Share the app preview" : "Share the design", note: part.on ? "" : "Only you can open it. Switch it on to choose who else can.", act: "share-on", on: part.on });
    return `${sw}${part.on ? `<div class="share-access" role="group" aria-label="Who can open ${WHAT[which]}">${ACCESS.map(([value, icon, label, hint]) => `<button type="button" class="card pick" data-act="share-access" data-value="${value}" aria-pressed="${part.mode === value}" aria-label="${label}" aria-describedby="share-hint-${value}">${ui.icon(icon)}<span class="stack tight"><strong>${label}</strong><span class="tiny quiet" id="share-hint-${value}">${hint}</span></span></button>`).join("")}</div>` : ""}`;
  };
  const inviteForm = (v, which, mine) => `<form class="share-invite" data-submit="share-invite" novalidate>
      <label class="sr" for="share-email">Email address</label>
      <input class="input" id="share-email" type="email" data-model="ui.share.email" value="${esc(v.email)}" placeholder="Email address" autocomplete="off"${v.error ? ' aria-invalid="true" aria-describedby="share-error"' : ""}>
      ${which === "design" && mine ? ui.seg("ui.share.role", [["view", "Can view"], ["edit", "Can edit"]], { label: "What they can do" }) : ""}
      ${ui.btn("Invite", null, { kind: "primary", submit: true })}
    </form>
    ${v.error ? `<p class="small tone-fail" id="share-error" role="alert">${esc(v.error)}</p>` : ""}
    ${which === "design" ? '<p class="small quiet">Viewing and commenting are free. Editing needs their own paid plan.</p>' : ""}`;
  const roleControl = (row, which, mine) => {
    if (!mine && row.role !== "view") return '<span class="small quiet nowrap">Can edit</span>';
    const options = [["view", "Can view"], ...(which === "design" && mine ? [["edit", "Can edit"]] : [])];
    return `<select class="select share-role" data-share-role="${esc(row.key)}" aria-label="What ${esc(row.name)} can do">${options.map(([value, label]) => `<option value="${value}"${row.role === value ? " selected" : ""}>${label}</option>`).join("")}<hr><option value="remove">Remove</option></select>`;
  };
  const people = (n) => ui.plural(n, "person");
  const line = (mark, name, sub, end, cls = "") => `<li${cls ? ` class="${cls}"` : ""}>${mark}<span class="stack tight grow"><span class="clip">${esc(name)}</span><span class="tiny quiet${sub.includes("@") ? " clip" : ""}">${esc(sub)}</span></span>${end}</li>`;
  const teamMark = `<span class="avatar">${ui.icon("people", 14)}</span>`;
  const accessList = (s, p, which, mine) => {
    const part = p.share[which];
    const owner = m.person(p.owner);
    const you = (email) => (email === s.me.email ? " (you)" : "");
    const rows = m.sharedWith(p, which).map((row) => (row.kind === "team"
      ? line(teamMark, row.name, people(row.count), roleControl(row, which, mine))
      : line(ui.avatar(row.pending ? row.email : row.name), `${row.name}${you(row.email)}`, row.pending ? "Invited. No account yet" : row.needsPlan ? "Views and comments until they choose a paid plan" : row.email, roleControl(row, which, mine))));
    const more = m.teams().filter((t) => !part.teams.some((x) => x.team === t.id)).map((t) => line(teamMark, t.name, people(m.teamPeople(t).length), ui.btn("Add", "share-team", { size: "sm", data: { id: t.id }, label: `Add ${t.name}` }), "share-more"));
    return `<ul class="list share-list${part.on ? "" : " off"}">${line(ui.avatar(owner.name), `${owner.name}${you(owner.email)}`, owner.email, '<span class="small quiet nowrap">Owner</span>', "share-owner")}${rows.join("")}${more.join("")}</ul>`;
  };
  const partBody = (s, p, which) => {
    const v = view();
    const part = p.share[which];
    const mine = m.access(p) === "owner";
    if (which === "app" && !p.app) return `<div class="empty"><p class="quiet">There is no app yet. Once it is created, its preview is shared here.</p>${ui.btn("Open the App tab", null, { go: "project/app" })}</div>`;
    const down = m.downWords(p, which === "app" ? "preview" : "design");
    const open = part.on && !down;
    return `${down ? `<p class="well row top" role="status">${ui.dot("fail", "Taken down")}<span class="grow">${esc(down)}</span></p>` : accessPick(p, part, which, mine)}
      ${open ? `${ui.copy(which === "app" ? `https://${m.addresses(p).preview}` : m.shareLink(p, which))}
      <div class="stack tight">${inviteForm(v, which, mine)}</div>
      ${accessList(s, p, which, mine)}` : ""}
      <div class="row wrap between"><span class="row wrap tight">${ui.btn("Download a copy", "share-download", { kind: "ghost", size: "sm", icon: "download" })}${part.on ? ui.btn("See what they see", "share-peek", { kind: "ghost", size: "sm", icon: "eye" }) : ""}</span>${ui.btn("Done", "close-dialog")}</div>`;
  };
  VC.dialog("share", {
    title: () => { const p = VC.project(); return p ? `Share ${p.name}` : "Share"; },
    wide: true,
    render: (s, arg) => {
      const p = VC.project();
      if (!p || !m.canEdit(p)) return '<p class="quiet">Only the people who can edit a project can share it.</p>';
      const v = view();
      const r = VC.route();
      const key = `${p.id}/${r.seg}/${arg || ""}`;
      if (v.key !== key) Object.assign(v, { key, part: arg === "app" || (arg !== "design" && r.seg === "app") ? "app" : "design", email: "", error: "", role: "view" });
      return `<div class="share stack">${ui.seg("ui.share.part", [["design", "Design", "design"], ["app", "App preview", "app"]], { label: "What to share", act: "share-part" })}${partBody(s, p, v.part)}</div>`;
    },
  });

  const named = (p, which, key) => { const row = m.sharedWith(p, which).find((x) => x.key === key); return row ? row.name : key; };
  VC.on("share-part", (el) => { Object.assign(view(), { part: el.dataset.value, error: "" }); });
  VC.on("share-access", (el) => {
    const p = VC.project();
    const value = el.dataset.value;
    m.setShare(p.id, view().part, { on: true, mode: value });
  });
  VC.on("share-on", () => {
    const p = VC.project();
    const which = view().part;
    m.setShare(p.id, which, { on: !p.share[which].on });
    VC.toast(p.share[which].on ? `${cap(WHAT[which])} is shared` : `Only you can open ${WHAT[which]} now`);
  });
  VC.on("share-invite", () => {
    const s = VC.state;
    const p = VC.project();
    const v = view();
    const email = v.email.trim().toLowerCase();
    const role = v.part === "design" && m.access(p) === "owner" ? v.role : "view";
    const was = p.share[v.part].people.find((x) => x.email === email);
    const fail = (text) => { v.error = text; s.ui.focus = "share-email"; };
    if (!ui.isEmail(email)) return fail("Enter an email address, like sam@example.com.");
    if (email === m.person(p.owner).email) return fail(p.owner === s.meId ? "That is your own address." : `${m.person(p.owner).name} owns this project.`);
    if (was && p.share[v.part].on && (was.role === role || role === "view")) return fail(`${named(p, v.part, email)} is already invited.`);
    m.invite(p.id, v.part, email, role);
    Object.assign(v, { email: "", error: "", role: "view" });
    s.ui.focus = "share-email";
    VC.toast(`Invited ${named(p, v.part, email)}`);
  });
  VC.on("share-team", (el) => {
    const p = VC.project();
    m.shareTeam(p.id, view().part, el.dataset.id, "view");
    VC.toast(`Shared with ${m.team(el.dataset.id).name}`);
  });
  document.addEventListener("change", (ev) => {
    const el = ev.target.closest && ev.target.closest("[data-share-role]");
    const p = VC.project();
    if (!el || !p) return;
    const which = view().part;
    const key = el.dataset.shareRole;
    const name = named(p, which, key);
    if (el.value === "remove") { m.unshare(p.id, which, key); VC.state.ui.focus = "share-email"; VC.toast(`${name} can no longer open ${WHAT[which]}`); }
    else { m.setRole(p.id, which, key, el.value); VC.toast(`${name} ${el.value === "edit" ? "can now edit" : "can now view"}`); }
    VC.render();
  });
  VC.on("share-peek", () => {
    const v = view();
    const r = VC.route();
    v.from = [r.name, ...r.segs].join("/");
    VC.go(`shared/${v.part}`);
  });

  VC.on("share-download", () => {
    const p = VC.project();
    const css = [...document.querySelectorAll("style")].map((x) => x.textContent).join("\n");
    const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(p.name)}</title><style>${css}\nbody{overflow:auto}</style></head>
<body><main class="share-copy"><h1>${esc(p.name)}</h1>${m.screens(p).map((sc) => `<section><h2>${esc(sc.name)}</h2>${ui.proto(p, sc.id)}</section>`).join("")}<section><h2>Stories</h2>${VC.parts.storyList(VC.state, p, { readOnly: true })}</section></main></body></html>`;
    ui.save(`${m.slug(p.name) || "project"}.html`, page, "text/html");
    VC.toast(`Downloaded a copy of ${p.name}`);
  });

  /* The shared view. */
  const who = (s) => (s.signedIn ? s.me.name : s.ui.viewer.name.trim());
  const mineOf = (s, p) => s.signedIn && p.owner === s.meId;
  const foot = (s, p) => `<footer class="shared-foot small quiet"><a href="#home" data-go="home">Made with slop.tech</a>${m.canEdit(p) ? "" : '<button type="button" class="plain" data-act="open-dialog" data-name="report-shared">Report this page</button>'}</footer>`;
  const bar = (s, p, which, middle = "") => {
    const peek = mineOf(s, p);
    const v = view();
    const lead = peek ? `<a class="btn ghost icon" href="#${v.from}" data-go="${v.from}" aria-label="Back to the project">${ui.icon("back")}</a>`
      : s.signedIn ? `<a class="btn ghost icon" href="#projects" data-go="projects" aria-label="Back to Projects">${ui.icon("back")}</a>`
      : `<a class="brand" href="#home" data-go="home" aria-label="slop.tech">${ui.icon("cloud", 22)}</a>`;
    const name = who(s);
    const me = name ? `<span class="row tight small shared-me">${ui.avatar(name)}${s.signedIn ? "" : `<span class="clip">${esc(name)}</span>`}</span>` : ui.btn("Sign in", null, { go: "signin", size: "sm", kind: "ghost" });
    return `<header class="topbar shared-bar">${lead}
      <div class="shared-title"><h1 class="clip">${esc(p.name)}</h1><span class="tiny quiet clip">${peek ? "This is what people you share with see" : which === "live" ? `Made by ${esc(m.person(p.owner).name)}` : `${which === "app" ? "App preview" : "Design"} shared by ${esc(m.person(p.owner).name)}`}</span></div>
      ${middle}${me}</header>`;
  };
  const closed = (s, which) => `${VC.publicNav("shared")}<main class="shared-closed"><div class="stack">
      <span class="quiet">${ui.icon("lock", 28)}</span>
      <h1>${which === "live" ? "This app is not here" : `This ${which === "app" ? "app preview" : "design"} is private`}</h1>
      <p class="quiet">${s.signedIn ? `It is not shared with ${esc(s.me.email)} right now. If you were invited at another address, sign in with that one.` : "The person who shared it may have switched the link off. If you were invited by email, sign in with that address."}</p>
      <div class="row wrap">${s.signedIn ? `${ui.btn("Sign out", "shared-sign-out")}${ui.btn("Projects", null, { go: "projects", kind: "ghost" })}` : ui.btn("Sign in", null, { go: "signin", kind: "primary" })}</div>
    </div></main>`;

  const myComments = (s, p) => { const name = who(s); return name ? p.comments.filter((c) => c.viewer && c.by === name) : []; };
  const commentList = (s, p) => {
    const list = myComments(s, p);
    const owner = first(m.person(p.owner).name);
    if (!list.length) return "";
    return `<section class="stack tight"><h2>Your comments</h2><ul class="list shared-comments">${list.map((c) => {
      const gone = m.commentGone(p, c);
      const state = c.state === "done" ? `<span class="row tight small tone-ok nowrap">${ui.icon("check", 14)}<span>Done</span></span>` : `<span class="small quiet nowrap">Sent to ${esc(owner)}</span>`;
      const words = `<strong class="clip">${esc(cap(c.label))}</strong><span>${esc(c.text)}</span>${gone ? '<span class="tiny quiet">This part was removed</span>' : ""}`;
      return `<li>${gone ? `<span class="stack tight grow">${words}</span>` : `<button type="button" class="plain stack tight grow" data-act="shared-show" data-id="${c.id}">${words}</button>`}${state}${c.state === "queued" ? `<button type="button" class="btn ghost icon" data-act="shared-uncomment" data-id="${c.id}" aria-label="Remove your comment on ${esc(c.label)}">${ui.icon("x", 14)}</button>` : ""}</li>`;
    }).join("")}</ul></section>`;
  };
  const designView = (s, p) => {
    const v = view();
    const n = myComments(s, p).length;
    const plan = s.signedIn && m.access(p) === "edit" && !m.paid() ? `<p class="banner small"><span class="grow">You can view and comment. With a paid plan you can edit this design too.</span><a href="#pricing" data-go="pricing">See plans</a></p>` : "";
    return `<div class="shared" data-side="${v.side}">${bar(s, p, "design")}${plan}
      <div class="shared-main">
        <section class="shared-design" aria-label="Design">${VC.parts.canvas(s, p, { mode: s.ui.mode, viewer: true })}</section>
        <aside class="shared-side" aria-label="Stories and your comments" data-scroll="shared-side">
          ${commentList(s, p)}
          <section class="stack tight"><h2>Stories</h2>${VC.parts.storyList(s, p, { readOnly: true })}</section>
          ${foot(s, p)}
        </aside>
      </div>
      <nav class="ws-switch" aria-label="Design or stories">${ui.seg("ui.share.side", [["design", "Design", "design"], ["stories", n ? `Stories and ${ui.plural(n, "comment")}` : "Stories", "story"]])}</nav>
    </div>`;
  };
  const appView = (s, p, live) => {
    const v = view();
    const at = m.rev(p, (live ? p.app.published : p.app.preview).rev);
    const doc = at ? at.doc : p.doc;
    const sc = doc.screens.find((x) => x.id === v.appScreen) || doc.screens[0];
    const w = live ? { icon: "globe", text: "Open to anyone" } : m.shareWords(p, "app");
    const address = `<span class="shared-address small" title="${esc(w.text)}">${ui.icon(w.icon, 14)}<span class="sr">${esc(w.text)}.</span><span class="clip">${esc(live ? m.addresses(p).live : m.addresses(p).preview)}</span></span>`;
    return `<div class="shared">${bar(s, p, live ? "live" : "app", address)}
      <div class="shared-app" data-scroll="shared-app">${sc ? ui.proto(p, sc.id, doc) : ""}</div>
      ${foot(s, p)}</div>`;
  };

  const published = (p) => !!p && p.deletedDays == null && !!p.app && !!p.app.published && !p.down.app;
  VC.screen("shared", {
    shell: "bare", segs: ["design", "app"], ownPrimary: true,
    title: (s, r) => { const p = VC.project(); return p && (r.params.live ? published(p) : m.mayView(p, r.seg === "app" ? "app" : "design")) ? p.name : "Private"; },
    enter: (s) => {
      Object.assign(view(), { side: "design", appScreen: null });
      Object.assign(s.ui, { mode: "use", sel: null, hl: [] });
    },
    render: (s, r) => {
      const p = VC.project();
      const which = r.seg === "app" ? "app" : "design";
      if (r.seg === "app" && r.params.live) return published(p) ? appView(s, p, true) : closed(s, "live");
      if (!["design", "app"].includes(r.seg) || !p || !m.mayView(p, which)) return closed(s, which);
      if (which === "design") return designView(s, p);
      if (p.app) return appView(s, p);
      return mineOf(s, p) ? `<main class="shared-closed"><div class="stack"><h1>No app preview yet</h1><p class="quiet">Create the app, and its preview opens here.</p><div class="row">${ui.btn("Open the App tab", null, { go: "project/app", kind: "primary" })}</div></div></main>` : closed(s, which);
    },
  });

  VC.on("shared-sign-out", () => { m.signOut(); VC.go("signin"); });
  VC.on("shared-show", (el) => {
    const s = VC.state;
    const c = VC.project().comments.find((x) => x.id === el.dataset.id);
    if (!c) return;
    VC.closePopover();
    Object.assign(s.ui, { screen: c.screen, sel: null, hl: [c.el] });
    Object.assign(view(), { side: "design", jump: true });
  });
  VC.on("shared-uncomment", (el) => { m.removeComment(VC.project().id, el.dataset.id); VC.toast("Removed your comment"); });

  VC.dialog("report-shared", {
    title: "Report this page",
    render: () => `<form class="stack" data-submit="shared-report">
        <label class="sr" for="shared-report">What is wrong with this page?</label>
        <textarea class="textarea" id="shared-report" data-model="ui.share.report" placeholder="What is wrong with this page?">${esc(view().report)}</textarea>
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Send report", null, { kind: "primary", submit: true })}</div>
      </form>`,
  });
  VC.on("shared-report", () => {
    const s = VC.state;
    const v = view();
    const p = VC.project();
    if (!v.report.trim()) { s.ui.focus = "shared-report"; return; }
    if (p) m.report({ project: p.id, what: VC.route().params.live ? "app" : VC.route().seg === "app" ? "preview" : "design", by: who(s) || "A visitor", text: v.report.trim() });
    v.report = "";
    VC.closeDialog();
    VC.toast("Thank you. Our staff will look at it.");
  });

  /* A step pressed in the stories shows its screen: on a phone that means the Design side. The shared app is clicked through here. */
  const visit = (stage, to) => { view().appScreen = to; stage.scrollTop = 0; VC.render(); };
  document.addEventListener("click", (ev) => {
    if (!ev.target.closest) return;
    if (ev.target.closest('.shared-side [data-act="story-open"]')) view().side = "design";
    const to = ev.target.closest(".shared-app [data-to]");
    if (to) visit(to.closest(".shared-app"), to.dataset.to);
  }, true);
  document.addEventListener("keydown", (ev) => {
    const to = (ev.key === "Enter" || ev.key === " ") && ev.target.matches && ev.target.matches(".shared-app [data-to]:not(button)") && ev.target;
    if (!to) return;
    ev.preventDefault();
    visit(to.closest(".shared-app"), to.dataset.to);
  });
  VC.afterRender((s, name) => {
    const v = view();
    if (s.ui.dialog !== "share") v.key = "";
    if (name !== "shared") return;
    document.querySelectorAll(".shared-app [data-to]:not(button)").forEach((el) => { el.tabIndex = 0; el.setAttribute("role", "link"); });
    const lit = v.jump && document.querySelector(".shared-design .x-hl");
    if (lit) lit.scrollIntoView({ block: "nearest" });
    v.jump = false;
  });

  /* Demo tray: the other people in a share. */
  const at = (s, screen) => ((screen === "project" || screen === "shared") ? VC.project() : null);
  const linked = (p, which) => !!p && p.share[which].on && p.share[which].mode === "link" && (which === "design" || !!p.app);
  const asStranger = (s, which) => { m.signOut(); s.ui.viewer.name = ""; VC.go(`shared/${which}`); };
  const invitee = (s, p) => (p ? [...p.share.design.people].reverse().map((x) => s.people.find((y) => y.email === x.email)).find((x) => x && x.id !== s.meId) : null);
  VC.demo("open-link", () => "Open the design link as a stakeholder", (s, screen) => s.signedIn && linked(at(s, screen), "design"), (s) => asStranger(s, "design"));
  VC.demo("open-published", () => "Open the published app as a visitor", (s, screen) => s.signedIn && published(at(s, screen)), (s) => { m.signOut(); s.ui.viewer.name = ""; VC.go("shared/app?live=1"); });
  VC.demo("open-preview-link", () => "Open the app preview link as a stakeholder", (s, screen) => s.signedIn && linked(at(s, screen), "app"), (s) => asStranger(s, "app"));
  VC.demo("open-invited", (s) => { const x = invitee(s, VC.project()); return x ? `Open it as ${first(x.name)}, who was invited` : ""; }, (s, screen) => screen === "project" && s.signedIn && !!invitee(s, VC.project()) && VC.project().share.design.on, (s) => {
    const p = VC.project();
    m.signIn(invitee(s, p).email);
    VC.go(m.canEdit(p) ? "project/design" : "shared/design");
  });
  VC.demo("back-as-owner", (s) => { const p = VC.project(); return p ? `Come back as ${first(m.person(p.owner).name)}, the owner` : ""; }, (s, screen) => screen === "shared" && !!VC.project() && !mineOf(s, VC.project()), (s) => {
    const p = VC.project();
    m.signIn(m.person(p.owner).email);
    VC.go("project/design");
  });
})();
