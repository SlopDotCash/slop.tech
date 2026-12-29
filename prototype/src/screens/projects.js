(() => {
  const { ui, esc } = VC;
  VC.css(`
.projects-start { display: flex; flex-direction: column; gap: 0.625rem; max-width: 40rem; border: 0; padding: 0; margin: 0; min-width: 0; }
.projects-model, .projects-from { border: 0; padding: 0; margin: 0; min-width: 0; }
.projects-start textarea { min-height: 4rem; }
.projects-from { display: flex; flex-wrap: wrap; gap: 0.5rem 1rem; padding-left: 0.25rem; }
.projects-from button { color: var(--muted-foreground); font-size: 0.8125rem; }
.projects-from button:hover { color: var(--foreground); text-decoration: underline; }
.projects-find { max-width: 24rem; }
.projects-card { position: relative; display: flex; flex-direction: column; gap: 0.5rem; padding: 1.25rem; transition: border-color var(--fast); }
.projects-card:hover { border-color: var(--input); }
.projects-card .name { font-size: 1rem; letter-spacing: -0.01em; }
.projects-card .name::after { content: ""; position: absolute; inset: 0; border-radius: inherit; }
.projects-card a { position: relative; z-index: 1; align-self: flex-start; max-width: 100%; }
.projects-card .foot { margin-top: auto; padding-top: 0.5rem; display: flex; flex-direction: column; gap: 0.25rem; }
.projects-deleted > div { display: flex; align-items: center; gap: 0.75rem; }
.projects-deleted > div > :not(.clip) { flex: none; }
`);

  /* A project's one line, from its most urgent state: what waits on the person, what is paused, what works, what is live. */
  const status = (s, p) => {
    const r = VC.records(p.id);
    const asks = VC.waiting(s).filter((i) => i.project === p.id);
    const prod = r && r.envs.find((e) => e.id === "production");
    if (prod && (prod.state === "stopped" || (s.billing.stop && s.billing.stop.stopped))) return ["fail", asks.length ? `Production stopped · ${asks.length} waiting on you` : "Production stopped"];
    if (asks.length === 1 && asks[0].kind === "deploy") return ["wait", "Deploy waiting on you"];
    const paused = (VC.limit(s, p) || {}).act === "open-replace-card" ? "Builds paused" : VC.pauseWord(s, p, "Builds paused at the cap");
    if (asks.length === 1 && asks[0].kind === "spend") return ["wait", paused];
    if (asks.length) return ["wait", p.capPaused ? `${paused} · ${asks.length} waiting` : `${asks.length} waiting on you`];
    if (p.capPaused) return ["wait", paused];
    if (p.running) return ["run", `${p.running} running`];
    if (prod) return ["ok", "Live"];
    return ["off", "Not live yet"];
  };
  const rank = (s, p) => {
    const [tone] = status(s, p);
    return tone === "wait" || tone === "fail" ? 0 : tone === "run" ? 1 : 2;
  };
  const order = (s) => {
    const recent = s.ui.recent || [];
    const seen = (p) => (recent.includes(p.id) ? recent.indexOf(p.id) : recent.length + s.projects.indexOf(p));
    return [...s.projects].sort((a, b) => rank(s, a) - rank(s, b) || seen(a) - seen(b));
  };

  const card = (s, p) => {
    const r = VC.records(p.id);
    const prod = r && r.envs.find((e) => e.id === "production");
    const [tone, words] = status(s, p);
    return `<article class="card projects-card">
      <button type="button" class="plain name" data-act="open-project" data-id="${p.id}"><strong class="clip">${esc(p.name)}</strong></button>
      ${p.client && !s.org.name.startsWith(p.client) ? `<span class="small quiet clip">${esc(p.client)}</span>` : ""}
      <div class="row between wrap small"><span class="row${tone === "wait" ? " tone-warn" : tone === "fail" ? " tone-fail" : ""}">${ui.dot(tone, words)}<span class="clip">${esc(words)}</span></span>
        <a href="#settings" data-act="project-settings" data-id="${p.id}" aria-label="Settings for ${esc(p.name)}">Settings</a>
      </div>
      <span class="small foot">${prod ? `<a class="clip mono" href="https://${esc(prod.url)}" target="_blank" rel="noopener">${esc(prod.url)}</a>` : ""}${VC.may("usage") ? `<span class="quiet nowrap"><span class="money">${ui.credits(p.spentCents)}</span> this month</span>` : ""}</span>
    </article>`;
  };

  const deleted = (s) => (s.deleted.length && ["Owner", "Admin"].includes(VC.role()) && !s.org.suspended ? ui.disclosure("projects-deleted", `Deleted (${s.deleted.length})`, `<div class="stack projects-deleted">${s.deleted.map((p) => `<div><span class="clip">${esc(p.name)}</span><span class="quiet">·</span><button type="button" class="plain link" data-act="restore-project" data-id="${p.id}">Restore</button><span class="quiet">·</span><span class="small quiet nowrap">${ui.plural(p.daysLeft, "day")} left</span></div>`).join("")}</div>`) : "");

  VC.screen("projects", {
    shell: "app", title: "Projects",
    enter: (s) => { s.ui.projectQuery = ""; },
    render: (s) => {
      const waits = VC.waiting(s, null);
      const blocked = VC.unfunded(s) || VC.stalled(s);
      if (s.ui.projectSearchOrg !== s.org.slug) Object.assign(s.ui, { projectSearchOrg: s.org.slug, projectQuery: "" });
      const query = s.ui.projectQuery || "";
      const name = query.trim().toLowerCase();
      const matches = order(s).filter((p) => p.name.toLowerCase().includes(name));
      const search = s.projects.length > 1 || query ? `<div class="row projects-find">
        <label class="grow"><span class="sr">Find a project by name</span><input type="search" id="find-project" class="input" data-model="ui.projectQuery" data-model-live placeholder="Find a project by name" autocomplete="off" value="${esc(query)}"></label>
        ${query ? ui.btn("Clear", "project-clear", { kind: "ghost" }) : ""}
      </div>` : "";
      return `<div class="page">
        ${!VC.canGenerate(s) && !blocked ? ui.generation(s) : ""}
        ${VC.unfunded(s) ? `<div class="well row wrap" role="status">${ui.dot("wait", "builds blocked")}<span class="grow">${esc(VC.unfundedLine())}</span>${VC.may("topUp") ? ui.btn("Add a card", null, { kind: "primary", go: "usage" }) : ""}</div>` : ""}
        ${blocked && !VC.unfunded(s) && VC.may("build") ? `<div class="well row wrap" role="status">${ui.dot("wait", "builds paused")}<span class="grow">${esc(VC.pauseWord(s, { spentCents: 0 }))}. You can edit your draft and start it when builds resume.</span></div>` : ""}
        ${VC.may("build") ? `<section class="projects-start" data-story='spec/projects/index.md, "Story: Start a project from a prompt"' data-quint="create">
          ${s.projects.length ? "" : "<h2>Start your first project</h2>"}
          ${ui.composer({ id: "projects-prompt", model: "ui.newProject.prompt", tier: "ui.newProject.tier", placeholder: "What do you want to build?", verb: "Start", submit: "projects-start", attachments: "ui.newProject.attachments", attachmentError: "ui.newProject.attachmentError", paused: blocked })}
          <fieldset class="projects-from"${blocked ? " disabled" : ""}><button type="button" class="plain" data-act="new-project" data-from="prompt">Start with a name</button><button type="button" class="plain" data-act="new-project" data-from="github">Import from GitHub</button></fieldset>
        </section>` : ""}
        ${waits.length || VC.settled(s, null).length ? `<section class="stack" aria-labelledby="projects-waiting"><h2 id="projects-waiting">Waiting on you</h2>${ui.waitList(s, waits, null)}</section>` : ""}
        ${s.projects.length ? `<div class="stack">${search}${matches.length ? `<section class="grid" aria-label="Project list">${matches.map((p) => card(s, p)).join("")}</section>` : `<p role="status" class="small quiet">No projects match this name.</p>`}</div>` : VC.may("build") ? "" : `<p class="quiet">No projects yet. Owners, Admins and Developers start them.${VC.may("usage") ? ` <a href="#usage" data-go="usage">Billing</a>` : ""}</p>`}
        ${deleted(s)}
      </div>`;
    },
  });

  VC.on("project-settings", (el) => { VC.state.ui.project = el.dataset.id; VC.go("settings"); });
  VC.on("project-clear", () => { VC.state.ui.projectQuery = ""; VC.state.ui.focus = "find-project"; });
  VC.on("projects-start", () => {
    if (VC.unfunded(VC.state) || VC.stalled(VC.state)) return;
    const np = VC.state.ui.newProject;
    if (!np.prompt.trim() && !np.attachments?.length) { VC.state.ui.focus = "projects-prompt"; return; }
    Object.assign(np, { from: "prompt", name: "", start: "browser" });
    VC.act("create-project");
  });
})();
