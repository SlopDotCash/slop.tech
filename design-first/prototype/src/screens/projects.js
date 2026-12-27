/*
  Projects: the first page after sign-in. PRD: Projects, Sharing and teams 18, App builds and progress 8.
    #projects           the person's own projects, most recent first; or, when the account menu chose a team, what is shared with that team
    #projects/shared    what others shared with the person: each card names its owner and says "Can view" or "Can edit"
    #projects/deleted   deleted projects, kept 30 days, each with Restore
    dialogs  "new-project" (what to make; the name comes from it), "rename-project" and "delete-project" (arg: project id); the project bar's name menu opens the last two
    actions  "project-create", "project-rename", "project-delete", "project-restore", "project-duplicate" (data-id), and "project-download" (the open project's design and stories as one page)
    View state: state.ui.projects = { prompt, rename, renaming, problem, select }
*/
(() => {
  const { ui, esc, model } = VC;
  const EXAMPLE = "For example, a booking page for my yoga studio";
  const KEEP_DAYS = 30;
  const view = () => (VC.state.ui.projects ||= { prompt: "", rename: "", renaming: null, problem: false, select: false });
  const live = (id) => { const p = model.project(id || null); return p && p.deletedDays == null ? p : null; };
  const mine = (p) => p.owner === VC.state.meId;

  const role = (p) => {
    const access = model.access(p);
    return access === "view" ? "Can view" : access === "edit" ? (model.canEdit(p) ? "Can edit" : "Can edit on a paid plan") : "";
  };
  const mark = (p) => {
    if (model.setupText(p)) return model.setupText(p);
    if (p.build && p.build.state === "running") return `<span class="pcard-mark"><span class="dot run" aria-hidden="true"></span>Building</span> · about ${ui.plural(model.buildView(p).etaMin, "minute")} left`;
    if (p.notice && !p.notice.seen && mine(p)) return `<span class="pcard-mark"><span class="dot ok" aria-hidden="true"></span>Preview ready</span>`;
    if (p.app && p.app.published && !p.down.app) return `<span class="pcard-mark"><span class="dot ok" aria-hidden="true"></span>Live</span> · ${esc(model.addresses(p).live)}`;
    return "";
  };
  const building = (p) => !!p.build && p.build.state === "running";
  const meta = (p) => [mark(p), ...[mine(p) ? "" : model.person(p.owner).name, role(p), building(p) ? "" : ui.ago(p.changedMin)].filter(Boolean).map(esc)].filter(Boolean).join(" · ");

  const thumb = (p) => (p.doc.screens.length ? ui.thumb(p) : `<span class="thumb pcard-blank" aria-hidden="true">${ui.icon("design", 28)}</span>`);
  const cardMenu = (p) => ui.menu(`card-${p.id}`, {
    kind: "btn ghost icon", button: ui.icon("more"), label: `${p.name}, project menu`,
    items: [
      { label: "Rename", icon: "pencil", act: "open-dialog", data: { name: "rename-project", arg: p.id } },
      { label: "Duplicate", icon: "copy", act: "project-duplicate", data: { id: p.id } },
      mine(p) && "sep",
      mine(p) && { label: "Delete", icon: "trash", act: "open-dialog", data: { name: "delete-project", arg: p.id }, danger: true },
    ],
  });
  const card = (p) => {
    const menu = model.canEdit(p) && !model.setupText(p) ? cardMenu(p) : "";
    return `<li class="pcard">
      <button type="button" class="plain pcard-open" data-act="open-project" data-id="${esc(p.id)}" aria-labelledby="pn-${esc(p.id)}" aria-describedby="pm-${esc(p.id)}">${thumb(p)}
        <span class="pcard-text${menu ? " has-menu" : ""}"><strong class="clip" id="pn-${esc(p.id)}">${esc(p.name)}</strong><span class="small quiet clip" id="pm-${esc(p.id)}">${meta(p)}</span></span>
      </button>${menu ? `<div class="pcard-menu">${menu}</div>` : ""}
    </li>`;
  };
  const goneCard = (p) => `<li class="pcard gone">${thumb(p)}
      <div class="pcard-text row">
        <span class="stack tight grow"><strong class="clip">${esc(p.name)}</strong><span class="small quiet clip">Gone for good in ${ui.plural(Math.max(1, KEEP_DAYS - p.deletedDays), "day")}</span></span>
        ${ui.btn("Restore", "project-restore", { size: "sm", icon: "restore", data: { id: p.id } })}
      </div>
    </li>`;

  const start = (v) => `<form class="pstart" data-submit="project-create" data-from="page">
      <label for="start-prompt">What do you want to make?</label>
      <div class="composer"><textarea id="start-prompt" data-model="ui.projects.prompt" placeholder="${esc(EXAMPLE)}">${esc(v.prompt)}</textarea>
        <div class="row end"><button type="submit" class="btn primary">${ui.icon("arrow", 14)}<span>Start</span></button></div></div>
    </form>`;
  const empty = (scope, team, v) => (scope === "mine" ? start(v)
    : scope === "shared" ? ui.empty("Nothing has been shared with you yet.")
    : scope === "deleted" ? ui.empty(`Nothing deleted. A deleted project stays here for ${KEEP_DAYS} days.`)
    : ui.empty(`Nothing is shared with ${team.name} yet.`, `<p class="small quiet">To share a project with everyone in it, open the project and press Share.</p>`));

  const tabs = (seg, team) => {
    const tab = (on, attrs, body, cls = "") => `<a ${attrs}${cls ? ` class="${cls}"` : ""}${on ? ' aria-current="page"' : ""}>${body}</a>`;
    return `<nav class="tabs ptabs${team ? " tight" : ""}" aria-label="Projects">
      ${tab(!seg && !team, 'href="#projects" data-act="set-team" data-id=""', "My projects")}
      ${tab(seg === "shared", 'href="#projects/shared" data-go="projects/shared"', "Shared with me")}
      ${team ? tab(true, 'href="#projects" data-go="projects"', `${ui.icon("people", 14)}${esc(team.name)}`) : ""}
      ${tab(seg === "deleted", 'href="#projects/deleted" data-go="projects/deleted"', `${ui.icon("trash", 14)}<span>Deleted</span>`, "right")}
    </nav>`;
  };

  VC.screen("projects", {
    shell: "app", title: "Projects", segs: ["shared", "deleted"],
    enter: (s, r) => { if (r.seg) s.ui.team = null; view().query = ""; },
    render: (s, r) => {
      const v = view();
      const team = r.seg ? null : model.teams().find((t) => t.id === s.ui.team) || null;
      const scope = r.seg || (team ? team.id : "mine");
      const list = model.projects(scope);
      if (v.scope !== scope) Object.assign(v, { scope, query: "" });
      const name = v.query.trim().toLocaleLowerCase();
      const matches = list.filter((p) => p.name.toLocaleLowerCase().includes(name));
      const starting = scope === "mine" && !list.length;
      return `<div class="page projects">
        <div class="row between"><h1>Projects</h1>${ui.btn("New project", "open-dialog", { kind: starting ? "" : "primary", icon: "plus", data: { name: "new-project" } })}</div>
        ${tabs(r.seg, team)}
        ${list.length && (list.length > 1 || v.query) ? `<div class="row">${ui.input({ id: "find-project", type: "search", model: "ui.projects.query", label: "Find a project by name", placeholder: "Find a project by name", live: true })}${v.query ? ui.btn("Clear", "project-clear", { kind: "ghost" }) : ""}</div>` : ""}
        ${!list.length ? empty(scope, team, v) : !matches.length ? '<p class="small quiet" role="status">No projects match this name.</p>' : `<ul class="grid pgrid">${matches.map(scope === "deleted" ? goneCard : card).join("")}</ul>`}
      </div>`;
    },
  });

  VC.on("project-clear", () => { view().query = ""; VC.state.ui.focus = "find-project"; });

  VC.afterRender((s) => {
    const v = view();
    if (!s.ui.dialog) Object.assign(v, { renaming: null, problem: false });
    if (!v.select) return;
    v.select = false;
    const input = document.getElementById("rename-name");
    if (input) input.select();
  });

  const notHere = (text) => `<div class="stack loose"><p>${esc(text)}</p><div class="row end">${ui.btn("Close", "close-dialog")}</div></div>`;
  const buttons = (label, kind = "primary") => `<div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn(label, null, { kind, submit: true })}</div>`;

  VC.dialog("new-project", {
    title: "New project",
    render: () => {
      const v = view();
      return `<form class="stack loose" data-submit="project-create" data-from="dialog">
        <div class="stack">
          ${ui.field("What do you want to make?", `<textarea class="textarea" id="new-prompt" data-model="ui.projects.prompt" placeholder="${esc(EXAMPLE)}">${esc(v.prompt)}</textarea>`)}
          ${v.problem ? `<p class="small tone-fail" role="alert">Say what you want to make. A few words are enough.</p>` : ""}
        </div>
        ${buttons("Create project")}
      </form>`;
    },
  });
  VC.on("project-create", (el) => {
    const s = VC.state;
    const v = view();
    const inDialog = el.dataset.from === "dialog";
    const prompt = v.prompt.trim();
    if (!prompt) {
      v.problem = inDialog;
      s.ui.focus = inDialog ? "new-prompt" : "start-prompt";
      return;
    }
    const p = model.createProject({ prompt });
    if (!p) { VC.toast(model.blocked()); return; }
    const kept = !!prompt && !model.sending(p);
    if (kept) p.draft = prompt;
    Object.assign(v, { prompt: "", problem: false });
    VC.go("project/design");
    if (kept) VC.toast("You have no points left, so nothing was sent. Your words are kept in the chat.");
  });

  VC.dialog("rename-project", {
    title: "Rename project",
    render: (s, id) => {
      const p = live(id);
      const v = view();
      if (!p || !model.canEdit(p)) return notHere("This project is not here any more.");
      if (v.renaming !== p.id) Object.assign(v, { renaming: p.id, rename: p.name, problem: false, select: true });
      return `<form class="stack loose" data-submit="project-rename" data-id="${esc(p.id)}">
        ${ui.input({ id: "rename-name", model: "ui.projects.rename", label: "Name", invalid: v.problem })}
        ${buttons("Rename")}
      </form>`;
    },
  });
  VC.on("project-rename", (el) => {
    const v = view();
    const p = live(el.dataset.id);
    const name = v.rename.trim();
    if (!p || !model.canEdit(p)) { VC.closeDialog(); return; }
    if (!name) {
      v.problem = true;
      VC.state.ui.focus = "rename-name";
      return;
    }
    const was = p.name;
    model.renameProject(p.id, name);
    VC.closeDialog();
    if (name !== was) VC.toast(`Renamed to ${name}`);
  });

  const stopping = (p) => {
    const a = model.addresses(p);
    const names = model.sharedWith(p, "design").map((x) => x.name);
    const who = !p.share.design.on ? "" : p.share.design.mode === "link" ? "Anyone with the link" : names.length > 2 ? `${names[0]} and ${names.length - 1} others` : ui.list(names);
    return [
      who && ["The shared design", who],
      p.app && ["The preview", a.preview],
      p.app && p.app.published && ["The published app", a.live],
    ].filter(Boolean);
  };
  VC.dialog("delete-project", {
    title: (s, id) => { const p = live(id); return p ? `Delete ${p.name}?` : "Delete project"; },
    render: (s, id) => {
      const p = live(id);
      if (!p) return notHere("This project is not here any more.");
      if (!mine(p)) return notHere("Only the owner can delete this project.");
      const stops = stopping(p);
      const kept = `You can bring it back from Deleted for ${KEEP_DAYS} days. What your app's users saved is deleted with it after ${KEEP_DAYS} days.${p.domain ? `<br>${esc(p.domain.name)} stays yours.` : ""}`;
      return `<div class="stack loose">
        ${stops.length ? `<div class="stack"><p>These stop working straight away:</p>
          <ul class="card flush list pstops">${stops.map(([what, where]) => `<li><span class="nowrap">${what}</span><span class="grow clip quiet">${esc(where)}</span></li>`).join("")}</ul>
          <p class="small quiet">${kept}</p></div>` : `<p>${kept}</p>`}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Delete", "project-delete", { kind: "destructive", data: { id: p.id } })}</div>
      </div>`;
    },
  });
  VC.on("project-delete", (el) => {
    const p = live(el.dataset.id);
    VC.closeDialog();
    if (!p || !mine(p)) return;
    model.deleteProject(p.id);
    if (VC.route().name === "project" && VC.state.ui.project === p.id) VC.go("projects");
    VC.toast(`Deleted ${p.name}`, { act: "project-restore", label: "Restore", data: { id: p.id } });
  });
  VC.on("project-restore", (el) => {
    const p = model.project(el.dataset.id || null);
    if (!p || p.deletedDays == null || !mine(p)) return;
    model.restoreProject(p.id);
    VC.toast(`Restored ${p.name}`, { act: "open-project", data: { id: p.id }, label: "Open" });
  });
  VC.on("project-download", () => {
    const p = VC.project();
    if (!p) return;
    const css = [...document.querySelectorAll("style")].map((x) => x.textContent).join("\n");
    const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(p.name)}</title><style>${css}\nbody{overflow:auto}</style></head>
<body><main class="share-copy"><h1>${esc(p.name)}</h1>${model.screens(p).map((sc) => `<section><h2>${esc(sc.name)}</h2>${ui.proto(p, sc.id)}</section>`).join("")}<section><h2>Stories</h2>${VC.parts.storyList(VC.state, p, { readOnly: true })}</section></main></body></html>`;
    ui.save(`${model.slug(p.name) || "project"}.html`, page, "text/html");
    VC.toast(`Downloaded a copy of ${p.name}`);
  });
  VC.on("project-duplicate", (el) => {
    const from = live(el.dataset.id);
    if (!from || !model.canEdit(from)) return;
    const p = model.duplicateProject(from.id);
    if (!p) { VC.toast(model.blocked()); return; }
    VC.toast(`${p.name} is in My projects`, { act: "open-project", data: { id: p.id }, label: "Open" });
  });
})();
