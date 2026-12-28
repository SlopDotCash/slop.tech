(() => {
  const { ui, esc } = VC;
  VC.css(`
.settings { display: grid; grid-template-columns: 10rem minmax(0, 48rem); gap: 3rem; justify-content: center; align-items: start; }
.settings-index { position: sticky; top: 0; display: flex; flex-direction: column; gap: 1px; }
.settings-index a { padding: 0.375rem 0.625rem; border-radius: calc(var(--radius) - 2px); color: var(--muted-foreground); }
.settings-index a:hover { background: var(--muted); color: var(--foreground); text-decoration: none; }
.settings-index a[aria-current="true"] { color: var(--foreground); background: var(--accent); font-weight: 500; }
.settings-body { display: flex; flex-direction: column; gap: 3rem; min-width: 0; }
.settings-body > section { scroll-margin-top: 1rem; display: flex; flex-direction: column; gap: 0.875rem; }
.settings-body > section > h2 { font-size: 1rem; }
.set-label .clip { display: block; }
@media (max-width: 1023px) { .settings { grid-template-columns: minmax(0, 48rem); } .settings-index { display: none; } }
.set-rows > .set-row { display: flex; align-items: center; gap: 0.75rem; flex-wrap: wrap; min-height: 3.25rem; }
.set-row > .set-label { flex: 1 1 12rem; min-width: 0; }
.set-row > .set-ctl { display: flex; align-items: center; gap: 0.5rem; flex-wrap: wrap; justify-content: flex-end; min-width: 0; }
.set-row .select { width: auto; max-width: 100%; }
.set-rows > .set-sec { flex-wrap: nowrap; }
.set-sec-what { flex: 1 1 0; min-width: 0; display: flex; align-items: center; gap: 0.75rem; }
.set-sec-what > .mono { flex: 1 1 0; min-width: 0; }
@media (max-width: 479px) { .set-sec-what { flex-direction: column; align-items: flex-start; gap: 0.125rem; } .set-sec-what > .mono { flex: none; max-width: 100%; } }
.set-name { display: inline-flex; align-items: center; gap: 0.375rem; font-weight: 500; }
.list > .set-export { flex-direction: column; align-items: stretch; }
.set-secret { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0.75rem; padding: 1rem; }
.set-secret > .full { grid-column: 1 / -1; }
@media (max-width: 479px) { .set-secret { grid-template-columns: minmax(0, 1fr); } }
.set-mach { display: grid; grid-template-columns: minmax(0, 1.1fr) minmax(0, 1.2fr) 8.5rem 4.5rem 7rem; gap: 0.75rem; align-items: center; }
.set-mach.head { font-size: 0.75rem; color: var(--muted-foreground); padding-block: 0.5rem; }
.set-mach > * { min-width: 0; }
.set-mach > .set-cost { text-align: right; }
.set-mach > .set-acts { display: flex; justify-content: flex-end; gap: 0.25rem; }
.set-idle { display: flex; align-items: center; gap: 0.5rem; }
.set-idle > .meter { flex: 1; min-width: 2rem; }
.set-asleep { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 0.75rem; align-items: center; }
.set-machs { container-type: inline-size; }
@container (max-width: 47.9rem) {
  .set-mach.head { display: none; }
  .set-mach { grid-template-columns: auto minmax(0, 1fr) auto; grid-template-areas: "what thread cost" "state state acts"; row-gap: 0.375rem; }
  .set-mach > .set-what { grid-area: what; } .set-mach > .set-thread { grid-area: thread; } .set-mach > .set-state { grid-area: state; } .set-mach > .set-cost { grid-area: cost; } .set-mach > .set-acts { grid-area: acts; }
}
@media (max-width: 40rem) {
  .set-asleep { grid-template-columns: minmax(0, 1fr) auto; }
  .set-asleep > .set-when { grid-column: 1; grid-row: 2; }
  .set-asleep > .set-acts { grid-row: 1 / 3; grid-column: 2; }
  .set-id { display: none; }
}
.set-files .kids { margin-left: 0.5rem; }
.set-commit { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 0.75rem; align-items: center; }
@media (max-width: 40rem) { .set-commit { grid-template-columns: minmax(0, 1fr) auto; } .set-commit > .mono { display: none; } }
`);

  const NAMES = { "Warm spare": "Spare for the next thread" };
  const awake = (c) => c.state === "busy" || c.state === "ready";
  const approver = () => ["Owner", "Admin"].includes(VC.role()) && !VC.state.org.suspended;
  const idx = (s) => s.projects.findIndex((p) => p.id === s.here);
  const nameOf = (c) => NAMES[c.role] || c.role;

  Object.assign(VC_SEED.ui, { settingsSection: "general", settingsName: null, secret: null });

  const row = (label, ctl, opts = {}) => `<div class="set-row"${opts.id ? ` id="${opts.id}"` : ""}><div class="set-label stack tight">${label}${opts.sub ? `<span class="small quiet">${opts.sub}</span>` : ""}</div><div class="set-ctl">${ctl}</div></div>`;

  const general = (s) => {
    const p = VC.project();
    const at = idx(s);
    const editing = s.ui.settingsName != null;
    const builds = VC.may("build");
    const name = editing
      ? `<form class="row wrap" data-submit="settings-name-save"><label class="sr" for="settings-name">Name</label><input class="input" id="settings-name" data-model="ui.settingsName" value="${esc(s.ui.settingsName)}" autocomplete="off">${ui.btn("Cancel", "settings-name-cancel", { kind: "ghost", size: "sm" })}<button type="submit" class="btn primary sm">Save</button></form>`
      : `<span class="set-name">${esc(p.name)}</span>${builds ? ui.btn("Rename", "settings-name-edit", { kind: "ghost", size: "sm", label: `Rename ${p.name}` }) : ""}`;
    const n = p.maxParallel || 8;
    const parallel = !builds ? `<span class="small quiet">At most <span class="num">${n}</span></span>` : ui.stepper("settings-parallel", `<span class="nowrap" style="min-width:4.5rem;text-align:center">At most <span class="num">${n}</span></span>`, "the number of threads at once", { downDisabled: !builds || n <= 1, upDisabled: !builds || n >= 16 });
    const mine = VC.personal(s).accounts;
    const vendors = builds ? Object.keys(s.vendors).filter((v) => mine.filter((a) => a.vendor === v).length > 1) : [];
    const who = VC.who();
    const choice = (v) => {
      const list = s.failover.order.map((id) => mine.find((a) => a.id === id)).filter((a) => a && a.vendor === v);
      const picks = ((p.accounts ||= {})[who] ||= {});
      const current = picks[v] || (list.find((a) => !VC.isFull(a)) || list[0]).id;
      const full = (a) => { const w = a.windows.filter((x) => x.used >= 1).map((x) => x.resetsMin); return VC.isFull(a) ? ` · full${w.length ? `, resets in ${ui.until(Math.max(...w))}` : ""}` : ""; };
      return row(`<label for="settings-uses-${v}">Your ${esc(s.vendors[v].name)} account for new work</label>`, `<select class="select" id="settings-uses-${v}" data-model="projects.${at}.accounts.${who}.${v}">${list.map((a) => `<option value="${a.id}"${a.id === current ? " selected" : ""}${full(a) ? " disabled" : ""}>${esc(a.label + full(a))}</option>`).join("")}</select>`, { sub: "Only you see this" });
    };
    return `<div class="card flush list set-rows">
      ${row("<span>Name</span>", name)}
      ${row(builds ? `<label for="settings-merge">Merge when checks pass</label>` : "<span>Merge when checks pass</span>", !builds ? `<span class="small quiet">${p.autoMerge && !s.repo.mirror.on ? "On" : "Off"}</span>` : `<input type="checkbox" class="switch" id="settings-merge" data-act="settings-auto-merge"${p.autoMerge && !s.repo.mirror.on ? " checked" : ""}${s.repo.mirror.on ? " disabled" : ""}>`, { sub: s.repo.mirror.on ? "Off while synced to GitHub. Merge on each pull request." : "" })}
      ${row(`<span>Threads at once</span>`, parallel)}
      ${vendors.map(choice).join("")}
    </div>`;
  };

  const secrets = (s) => {
    const d = s.ui.secret;
    const may = approver();
    return `${s.secrets.length ? `<div class="card flush list set-rows">${s.secrets.map((x) => `<div class="set-row set-sec"><span class="set-sec-what"><span class="mono small clip">${esc(x.name)}</span><span class="small quiet nowrap">${esc(x.env)} · set <span class="num">${ui.ago(x.setMin)}</span> ago</span></span>
        ${may ? ui.btn("", "open-dialog", { kind: "ghost icon sm", icon: "trash", label: `Remove ${x.name}`, data: { name: "settings-secret-remove", arg: `${x.name}|${x.env}` } }) : ""}</div>`).join("")}</div>` : `<p class="quiet">No secrets yet.${may ? "" : " Owners and Admins set them."}</p>`}
      ${!may ? (s.org.suspended ? ui.readOnly() : "") : d ? `<form class="card set-secret" data-submit="settings-secret-save" data-story='spec/hosting/index.md, "Story: Keep secrets in their environment"'>
          <label class="field"><span>Name</span><input class="input mono" id="settings-secret-name" data-model="ui.secret.name" value="${esc(d.name)}" placeholder="STRIPE_SECRET_KEY" autocomplete="off" spellcheck="false"></label>
          <label class="field"><span>Value</span><input class="input mono" type="password" data-model="ui.secret.value" value="${esc(d.value)}" autocomplete="off"></label>
          <div class="full row between wrap">${ui.seg("ui.secret.env", [["Production", "Production"], ["Previews", "Previews"], ["Both", "Both"]], { label: "Environment" })}
            <span class="row">${ui.btn("Cancel", "settings-secret-cancel", { kind: "ghost" })}<button type="submit" class="btn primary">${VC.needs("secrets") ? ui.icon("shield") : ""}<span>Save</span></button></span></div>
        </form>` : `<div>${ui.btn("Add secret", "settings-secret-add", { kind: "ghost", icon: "plus" })}</div>`}`;
  };

  const idleLine = (s, c) => {
    const limit = s.containerPolicy.idleMin * 60;
    return `${ui.meter(c.idleSecs, limit, c.idleSecs > limit * 0.8 ? "warn" : "", `Idle ${ui.dur(c.idleSecs)} of ${s.containerPolicy.idleMin} minutes`)}<span class="small nowrap">Idle ${Math.floor(c.idleSecs / 60)}m <span class="quiet">of ${s.containerPolicy.idleMin}m</span></span>`;
  };
  const machineRow = (s, c) => {
    const t = s.threads.find((x) => x.id === c.thread);
    const halt = s.org.suspended || VC.project().capPaused;
    const state = c.state === "busy" ? `<span class="row small">${ui.dot("run", "busy")}<span>Busy</span></span>`
      : `<span class="set-idle" data-tick="mach-idle-${c.id}">${idleLine(s, c)}</span>`;
    return `<div class="set-mach">
      <span class="set-what stack tight" title="${esc(c.id)}, ${esc(c.size)}"><span class="clip">${esc(nameOf(c))}</span><span class="mono tiny quiet set-id">${esc(c.id)}</span></span>
      <span class="set-thread small clip">${t ? `<a href="#chat/${t.id}" data-go="chat/${t.id}">${esc(t.title)}</a>` : ""}</span>
      <span class="set-state stack tight">${state}${c.start === "cold" ? `<span class="row tiny tone-warn">${ui.dot("wait", "cold start")}Cold start, ${c.startSecs}s</span>` : ""}</span>
      <span class="set-cost money small${halt ? " quiet" : ""}">${VC.may("usage") ? ui.credits(c.rate) : ""}</span>
      <span class="set-acts">${!VC.may("build") || c.role === "Warm spare" ? "" : c.state === "ready" ? ui.btn("Sleep now", "settings-sleep", { kind: "ghost", size: "sm", data: { id: c.id } }) : ""}${c.state === "busy" || c.role === "Warm spare" || !VC.may("build") ? "" : ui.btn("", "open-dialog", { kind: "ghost icon sm", icon: "trash", label: `Delete ${nameOf(c)} ${c.id}`, data: { name: "settings-machine-delete", arg: c.id } })}</span>
    </div>`;
  };
  const machines = (s) => {
    const pol = s.containerPolicy;
    const up = s.containers.filter(awake).sort((a, b) => b.rate - a.rate);
    const asleep = s.containers.filter((c) => c.state === "hibernated");
    const halt = s.org.suspended ? "Suspended by slop.tech" : VC.project().capPaused ? VC.pauseWord(s, VC.project()) : "";
    const perHour = VC.hourly(s);
    const snaps = s.containers.filter((c) => c.start === "snapshot").map((c) => c.startSecs).sort((a, b) => a - b);
    const start = snaps.length ? snaps[Math.floor(snaps.length / 2)] : 3;
    const spares = s.containers.filter((c) => c.role === "Warm spare" && c.state === "ready").length;
    const saved = s.sweeps.reduce((n, x) => n + (x.savedCents || 0), 0);
    const sweep = (x) => `<div><span class="num small quiet" style="width:2.5rem;flex:none">${ui.ago(x.minutesAgo)}</span><span class="grow small">${esc(x.what)}${x.box ? ` <span class="mono tiny quiet nowrap">${esc(x.box)}</span>` : ""}</span>${x.savedCents && VC.may("usage") ? `<span class="money small tone-ok">${ui.credits(x.savedCents)}</span>` : ""}</div>`;
    return `<div class="row base wrap" style="gap:0.25rem 1.25rem"><span><span class="big">${up.length}</span> <span class="quiet">awake</span></span>${!VC.may("usage") ? "" : halt ? `<span class="quiet">${esc(halt)} · not charged</span>` : `<span><span class="big money">${ui.credits(perHour)}</span> <span class="quiet">an hour</span></span>`}
        <span class="small quiet" title="${ui.dur(s.cache.savedMin * 60)} not spent installing">New machines start in about ${start}s (${Math.round(s.cache.hitRate * 100)}% from cache)</span></div>
      ${up.length ? `<div class="card flush list set-machs"><div class="set-mach head" aria-hidden="true"><span>What</span><span>Thread</span><span>State</span><span class="set-cost">${VC.may("usage") ? "Per hour" : ""}</span><span></span></div>${up.map((c) => machineRow(s, c)).join("")}</div>` : ""}
      ${asleep.length ? ui.disclosure(`settings-asleep-${s.here}`, `Asleep, free (${asleep.length})`, `${halt ? `<div class="row small wrap">${ui.dot("wait", "nothing starts")}<span class="grow">${esc(halt)}${VC.may("build") ? ". You can wake them once builds resume" : ""}</span>${s.org.suspended ? "" : VC.raiseAction(s, VC.project(), { kind: "ghost", size: "sm" })}</div>` : ""}<div class="card flush list">${asleep.map((c) => `<div class="set-asleep"><span class="stack tight" title="${esc(c.id)}, ${esc(c.size)}"><span class="clip">${esc(nameOf(c))}</span><span class="mono tiny quiet set-id">${esc(c.id)}</span></span>
          <span class="set-when small quiet nowrap">Asleep ${ui.ago(c.asleepMin || 0)} · deleted in ${ui.until(Math.max(0, pol.keepDays * 1440 - (c.asleepMin || 0)))}</span>
          <span class="set-acts row tight">${!VC.may("build") || halt ? "" : ui.btn("Wake", "settings-wake", { kind: "ghost", size: "sm", data: { id: c.id } })}${!VC.may("build") ? "" : ui.btn("", "open-dialog", { kind: "ghost icon sm", icon: "trash", label: `Delete ${nameOf(c)} ${c.id}`, data: { name: "settings-machine-delete", arg: c.id } })}</span></div>`).join("")}</div>`) : ""}
      <p class="small quiet">Idle machines sleep after ${pol.idleMin} minutes and are deleted after ${ui.plural(pol.keepDays, "day")} asleep; ${halt ? "no spare is kept while nothing can start" : spares ? `${ui.plural(spares, "spare")} kept ready` : "a spare is kept while threads are starting"}.</p>
      ${s.sweeps.length ? `<div class="stack tight"><div class="row between"><strong class="small">Cleaned up</strong>${VC.may("usage") ? `<span class="small quiet">Saved <span class="money">${ui.credits(saved)}</span> this month</span>` : ""}</div>
        <div class="card flush list">${s.sweeps.slice(0, 3).map(sweep).join("")}</div>
        ${s.sweeps.length > 3 ? ui.disclosure(`settings-swept-${s.here}`, "Show more", `<div class="card flush list">${s.sweeps.slice(3).map(sweep).join("")}</div>`) : ""}</div>` : ""}`;
  };

  const LINKS = { "spec/": "prd", "prototype/": "design", "alchemy.run.ts": "ship" };
  const exportKey = (s, scope) => `${s.me.email}/${scope}`;
  const mayExport = (scope) => VC.may("build") && (scope === "source" || (scope === "complete" && VC.role() === "Owner"));
  const exportRow = (s, scope) => {
    if (!mayExport(scope)) return "";
    const name = scope === "source" ? "Source" : "Complete project";
    const copy = s.repo.exports?.[exportKey(s, scope)];
    if (!copy) return row(name, ui.btn(`Export ${name.toLowerCase()}`, "settings-export", { size: "sm", icon: "download", data: { scope } }), { sub: scope === "source" ? "Every pushed branch and tag." : "Includes production data and secret names. Keep this private." });
    if (copy.remaining > 600) return row(name, `<span class="row small">${ui.dot("run", "packing")}<span>Packing…</span></span>`);
    return row(`${name} · ${ui.bytes(copy.mb)}`, ui.btn("Download", "settings-download", { size: "sm", icon: "download", data: { scope } }), { sub: `<code class="clip">${esc(copy.file)}</code>Download again within 10 minutes at no extra cost.` })
      + (scope === "complete" ? `<div class="set-export">${ui.cmd("pnpm cli deploy")}</div>` : "");
  };
  const code = (s) => {
    const r = s.repo;
    const files = r.files.map(([path, note]) => {
      const dir = path.endsWith("/");
      const label = `<code>${esc(path)}</code>`;
      return `<div class="row">${ui.icon(dir ? "folder" : "doc", 14)}${LINKS[path] ? `<a href="#${LINKS[path]}" data-go="${LINKS[path]}">${label}</a>` : label}<span class="small quiet clip grow">${esc(note)}</span></div>`;
    }).join("");
    const commits = r.commits.slice(0, 10).map((c) => {
      const t = s.threads.find((x) => x.id === c.thread);
      return `<div class="set-commit"><span class="stack tight"><span class="clip">${esc(c.what)}</span>${t ? `<a class="small clip" href="#chat/${t.id}" data-go="chat/${t.id}">${esc(t.title)}</a>` : ""}</span><span class="small quiet num">${ui.ago(c.minutesAgo)}</span><span class="mono tiny quiet">${esc(c.id)}</span></div>`;
    }).join("");
    const sync = r.mirror.on
      ? `<input type="checkbox" class="switch" id="settings-sync" data-act="settings-sync" checked>`
      : s.github.installed ? `<input type="checkbox" class="switch" id="settings-sync" data-act="settings-sync">` : ui.btn("Connect GitHub", "settings-sync", { size: "sm" });
    const builds = VC.may("build");
    return `<div class="row">${ui.cmd(`git clone ${r.clone}`).replace('class="cmd"', 'class="cmd grow"')}<span class="small quiet num nowrap">${ui.bytes(r.sizeMb)}</span></div>
      <div class="stack tight">${ui.disclosure(`settings-files-${s.here}`, "Files", `<div class="tree set-files">${files}</div>`)}${ui.disclosure(`settings-history-${s.here}`, "History", `<div class="card flush list">${commits}</div>`)}</div>
      <div class="card flush list set-rows">
        ${row(`<label${r.mirror.on || s.github.installed ? ' for="settings-sync"' : ""}>Sync to GitHub</label>`, builds ? sync : `<span class="small quiet">${r.mirror.on ? "On" : "Off"}</span>`, { sub: r.mirror.on ? `<span class="mono clip">${esc(r.mirror.target)}</span><br>Pull requests on GitHub are where changes are reviewed.` : "" })}
        ${exportRow(s, "source")}${exportRow(s, "complete")}
      </div>`;
  };

  const del = (s) => (approver() ? `<div>${ui.btn(`Delete ${VC.project().name}`, "open-dialog", { kind: "ghost danger", icon: "trash", data: { name: "delete-project" } })}</div>` : "");

  const SECTIONS = { general, secrets, machines, code, delete: del };

  VC.screen("settings", {
    shell: "app", title: "Project settings",
    enter: (s, r) => {
      if (r.seg === "code" && r.params.history === "open") VC.remember(`settings-history-${s.here}`, true);
      s.ui.settingsSection = SECTIONS[r.seg] ? r.seg : "general";
      s.ui.reveal = r.seg && SECTIONS[r.seg] ? `settings-${r.seg}` : null;
    },
    render: (s) => {
      const at = s.ui.settingsSection || "general";
      const shown = VC.SETTINGS.filter(([id]) => id !== "delete" || approver());
      return `<div class="settings">
        <nav class="settings-index" aria-label="Sections">${shown.map(([id, label]) => `<a href="#settings/${id}" data-go="settings/${id}" aria-current="${id === at}">${esc(label)}</a>`).join("")}</nav>
        <div class="settings-body">${shown.map(([id, label]) => `<section id="settings-${id}" aria-labelledby="settings-${id}-h"><h2 id="settings-${id}-h"${id === "delete" ? ' class="sr"' : ""}>${esc(label)}</h2>${SECTIONS[id](s)}</section>`).join("")}</div>
      </div>`;
    },
  });

  VC.on("settings-name-edit", () => { VC.state.ui.settingsName = VC.project().name; VC.state.ui.focus = "settings-name"; });
  VC.on("settings-name-cancel", () => { VC.state.ui.settingsName = null; });
  VC.on("settings-name-save", () => {
    const s = VC.state;
    const name = (s.ui.settingsName || "").trim();
    s.ui.settingsName = null;
    if (!name || name === VC.project().name) return;
    VC.project().name = name;
    VC.toast(`Renamed to ${name}`);
  });
  VC.on("settings-auto-merge", () => {
    const p = VC.project();
    p.autoMerge = !p.autoMerge;
    VC.toast(p.autoMerge ? "Changes merge when their checks pass" : "Merging waits for you");
  });
  VC.on("settings-parallel", (el) => {
    const p = VC.project();
    p.maxParallel = Math.max(1, Math.min(16, (p.maxParallel || 8) + Number(el.dataset.dir)));
  });

  VC.on("settings-secret-add", () => { Object.assign(VC.state.ui, { secret: { name: "", value: "", env: "Production" }, focus: "settings-secret-name" }); });
  VC.on("settings-secret-cancel", () => { VC.state.ui.secret = null; });
  VC.on("settings-secret-save", (el) => {
    const s = VC.state;
    const d = s.ui.secret;
    if (!d || !approver()) return;
    const name = d.name.trim().toUpperCase().replace(/[^A-Z0-9]+/g, "_");
    if (!name || !d.value) { VC.toast("A secret needs a name and a value"); return; }
    const where = d.env === "Both" ? "for both environments" : `for ${d.env}`;
    const p = VC.project().name;
    if (VC.ask("secrets", "settings-secret-save", el.dataset, { title: `Set ${name} in ${p} ${where}` })) return;
    s.secrets = s.secrets.filter((x) => x.name !== name || (d.env !== "Both" && x.env !== d.env && x.env !== "Both")).concat({ name, env: d.env, setMin: 0 });
    s.audit.unshift({ icon: "key", what: `Set ${name} in ${p} ${where}`, by: s.me.name, channel: "web", ...VC.activityStamp() });
    Object.assign(s.ui, { secret: null, dialog: null });
    VC.toast(`${name} set ${where}`);
  });
  VC.dialog("settings-secret-remove", {
    get title() { return `Remove ${(VC.state.ui.dialogArg || "").split("|")[0]}`; },
    render: (s) => {
      const [name, env] = s.ui.dialogArg.split("|");
      return ui.consequence({ text: "The next deploy runs without it.", button: "Remove", act: "settings-secret-remove", data: { name, env }, key: "secrets", what: `Remove ${name} from ${VC.project().name}` });
    },
  });
  VC.on("settings-secret-remove", (el) => {
    const s = VC.state;
    const { name, env } = el.dataset;
    s.secrets = s.secrets.filter((x) => !(x.name === name && x.env === env));
    s.audit.unshift({ icon: "trash", what: `Removed ${name} from ${VC.project().name} ${env === "Both" ? "for both environments" : `for ${env}`}`, by: s.me.name, channel: "web", ...VC.activityStamp() });
    s.ui.dialog = null;
    VC.toast(`Removed ${name}`);
  });

  const find = (s, id) => s.containers.find((c) => c.id === id);
  const sleep = (c) => Object.assign(c, { state: "hibernated", rate: 0, idleSecs: 0, asleepMin: 0 }, c.role === "Warm spare" ? { role: "Agent workspace" } : {});
  const remove = (s, c) => {
    s.containers = s.containers.filter((x) => x.id !== c.id);
    s.threads.filter((t) => t.container === c.id).forEach((t) => { t.container = null; });
    s.containersDeleted = (s.containersDeleted || 0) + 1;
  };
  VC.on("settings-sleep", (el) => {
    const c = find(VC.state, el.dataset.id);
    sleep(c);
    VC.toast(`${nameOf(c)} is asleep`);
  });
  VC.on("settings-wake", (el) => {
    const s = VC.state;
    const c = find(s, el.dataset.id);
    if (!c || s.org.suspended || VC.project().capPaused) return;
    Object.assign(c, { state: "ready", rate: s.rates[c.size], idleSecs: 0, asleepMin: 0, start: "snapshot", startSecs: 3 });
    VC.toast(`${nameOf(c)} is awake`);
  });
  VC.dialog("settings-machine-delete", {
    get title() { const c = find(VC.state, VC.state.ui.dialogArg); return c ? `Delete ${nameOf(c).toLowerCase()} ${c.id}` : "Delete"; },
    render: (s) => {
      const c = find(s, s.ui.dialogArg);
      if (!c) return "";
      const t = s.threads.find((x) => x.id === c.thread);
      return ui.consequence({ text: t ? `${t.title} keeps its branch; its next turn starts a new machine.` : "Nothing is working in it.", button: "Delete", act: "settings-machine-delete", data: { id: c.id } });
    },
  });
  VC.on("settings-machine-delete", (el) => {
    const s = VC.state;
    const c = find(s, el.dataset.id);
    s.ui.dialog = null;
    if (!c || c.state === "busy") return;
    remove(s, c);
    VC.toast(`Deleted ${nameOf(c)}`);
  });

  VC.on("settings-sync", () => {
    const s = VC.state;
    const m = s.repo.mirror;
    if (!m.on && !s.ui.syncConfirmed) { Object.assign(s.ui, { syncRepo: m.target.replace("github.com/", ""), syncNote: null, dialog: "settings-sync" }); return; }
    s.ui.syncConfirmed = false;
    if (!m.on) {
      const repo = (s.ui.syncRepo || "").trim();
      s.ui.syncNote = /^[\w.-]+\/[\w.-]+$/.test(repo) ? null : "Name it as account/repository";
      if (s.ui.syncNote) return;
      m.target = `github.com/${repo}`;
    }
    s.ui.dialog = null;
    m.on = !m.on;
    if (m.on) s.inbox.filter((i) => !i.done && i.kind === "deploy" && i.project === s.here && (s.threads.find((t) => t.id === i.thread) || {}).state === "review").forEach((i) => {
      Object.assign(i, { done: true, verdict: "Closed: synced to GitHub" });
      VC.project().waiting = Math.max(0, VC.project().waiting - 1);
    });
    VC.toast(m.on ? `Syncing to ${m.target}` : "Sync to GitHub stopped");
  });
  VC.dialog("settings-sync", {
    title: "Sync to GitHub",
    render: (s) => {
      const gh = s.github;
      const lead = `<p>Changes are then reviewed and merged in GitHub pull requests; Merge in slop.tech turns off.</p>`;
      if (gh.installed) {
        return `<form class="stack loose" data-submit="settings-sync-yes">${lead}
          <label class="field"><span>Repository</span><input class="input mono" id="settings-sync-repo" data-model="ui.syncRepo" value="${esc(s.ui.syncRepo || "")}" autocomplete="off" spellcheck="false"${s.ui.syncNote ? ' aria-invalid="true"' : ""}></label>
          ${s.ui.syncNote ? `<span class="small tone-fail" role="alert">${esc(s.ui.syncNote)}</span>` : ""}
          <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}<button type="submit" class="btn primary">Turn on sync</button></div></form>`;
      }
      return `<div class="stack loose">${lead}
        ${gh.pending ? `<div class="row wrap small">${ui.dot("run", "waiting")}<span class="grow">Waiting for GitHub…</span>${ui.btn("Open GitHub again", "settings-github", { kind: "ghost", size: "sm", icon: "out" })}</div>` : ""}
        <div class="row end">${ui.btn("Cancel", "github-cancel", { kind: "ghost" })}${gh.pending ? "" : ui.btn("Connect GitHub", "settings-github", { kind: "primary", icon: "out" })}</div></div>`;
    },
  });
  VC.on("settings-github", () => { VC.state.github.pending = true; });
  VC.on("github-cancel", () => { VC.state.github.pending = false; VC.state.ui.dialog = null; });
  const follow = (view) => {
    let queued = false;
    view.addEventListener("scroll", () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        const top = view.getBoundingClientRect().top;
        const secs = [...view.querySelectorAll(".settings-body > section")];
        const end = view.scrollTop + view.clientHeight >= view.scrollHeight - 2;
        const off = (x) => x.getBoundingClientRect().top - top;
        const picked = secs.find((x) => x.id === `settings-${VC.state.ui.settingsSection}`);
        const nearest = () => secs.reduce((a, b) => (Math.abs(off(b)) < Math.abs(off(a)) ? b : a), secs[0]);
        const at = end ? (picked && off(picked) >= -24 && off(picked) < view.clientHeight ? picked : nearest()) : secs.filter((x) => off(x) <= 24).pop() || secs[0];
        if (!at) return;
        const id = at.id.replace("settings-", "");
        VC.state.ui.settingsSection = id;
        view.querySelectorAll(".settings-index a").forEach((a) => a.setAttribute("aria-current", String(a.getAttribute("href") === `#settings/${id}`)));
      });
    }, { passive: true });
  };
  VC.afterRender((s, name) => { const view = name === "settings" && document.getElementById("view"); if (view) follow(view); });
  VC.on("settings-sync-yes", () => {
    VC.state.ui.syncConfirmed = true;
    VC.act("settings-sync");
  });
  VC.on("settings-export", (el) => {
    const { scope } = el.dataset;
    if (!mayExport(scope)) return;
    const s = VC.state;
    const db = scope === "complete" && s.resources.find((x) => x.kind === "Database");
    s.repo.exports ??= {};
    s.repo.exports[exportKey(s, scope)] ??= { remaining: 605, file: `${s.repo.clone.replace(/^.*\/|\.git$/g, "")}-${scope}.tar.gz`, mb: s.repo.sizeMb + (db && db.gb ? Math.round(db.gb * 1000) : 0) };
  });
  VC.on("settings-download", (el) => {
    const { scope } = el.dataset;
    const s = VC.state;
    const copy = s.repo.exports?.[exportKey(s, scope)];
    if (mayExport(scope) && copy && copy.remaining <= 600) VC.toast(`Downloading ${copy.file}`);
  });

  /* With Sync to GitHub on, pull requests on GitHub are where a change is reviewed and merged; slop.tech's checks report to them. */
  ui.mergeOrPull = (s, t, icon = "") => {
    if (!s.repo.mirror.on) return ui.btn("Merge", "merge-thread", { kind: "primary", size: "sm", icon, data: { id: t.id } });
    const n = 30 + (Number(String(t.id).replace(/\D/g, "")) || 0);
    return `<a class="btn primary sm" href="https://github.com/${esc(s.repo.mirror.target.replace("github.com/", ""))}/pull/${n}" target="_blank" rel="noopener">${ui.icon("branch")}<span>Open pull request #${n}</span></a>`;
  };

  /* Idle machines sleep, machines asleep long enough are deleted, and an export is packed for a few seconds. */
  VC.tick((s) => {
    const pol = s.containerPolicy;
    const done = [];
    s.containers.slice().forEach((c) => {
      if (c.state === "ready" && c.idleSecs >= pol.idleMin * 60) {
        sleep(c);
        done.push({ what: `Put ${/^[aeiou]/i.test(nameOf(c)) ? "an" : "a"} ${nameOf(c).toLowerCase()} to sleep after ${ui.plural(pol.idleMin, "idle minute")}`, box: c.id });
      } else if (c.state === "hibernated" && (c.asleepMin || 0) >= pol.keepDays * 1440) {
        remove(s, c);
        done.push({ what: `Deleted ${/^[aeiou]/i.test(nameOf(c)) ? "an" : "a"} ${nameOf(c).toLowerCase()}, asleep for ${ui.plural(pol.keepDays, "day")}`, box: c.id });
      } else if (c.state === "ready") VC.setText(`mach-idle-${c.id}`, idleLine(s, c));
    });
    done.forEach((x) => s.sweeps.unshift({ minutesAgo: 0, ...x, savedCents: 0 }));
    let redraw = done.length > 0;
    for (const [key, copy] of Object.entries(s.repo.exports || {})) {
      copy.remaining -= 1;
      if (copy.remaining === 600 && key.startsWith(s.me.email + "/")) VC.toast("Export ready");
      if (copy.remaining <= 0) delete s.repo.exports[key];
      if (copy.remaining === 600 || copy.remaining <= 0) redraw = true;
    }
    if (redraw && VC.current() === "settings") VC.render();
  }, { each: true });
})();
