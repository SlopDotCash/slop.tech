(() => {
  const { ui, esc } = VC;
  Object.assign(VC_SEED.ui, { connectStage: 1, connectFor: "claude", connectMade: null });

  VC.css(`
.public-body > .page.connect { max-width: 36rem; gap: 2rem; padding-top: clamp(1rem, 5vw, 3rem); }
.connect-term { display: flex; flex-direction: column; gap: 0.375rem; padding: 1rem; max-height: none; white-space: normal; overflow-wrap: anywhere; }
.connect-term > div { display: flex; align-items: baseline; gap: 0.5rem; min-width: 0; }
.connect-term a { color: inherit; text-decoration: underline; text-decoration-color: var(--input); text-underline-offset: 2px; }
.connect-term a:hover { color: var(--brand); }
.connect-term .sign { color: var(--muted-foreground); flex: none; }
`);

  const COMPUTER = "MacBook Air";
  const said = (s) => s.connect.says[0];
  const named = (s) => VC_NAME(said(s));
  const slug = (s) => named(s).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const vendorOf = (s) => (s.ui.connect.connect || { vendor: "claude" }).vendor;

  const terminal = (s) => {
    const id = vendorOf(s);
    const v = s.vendors[id];
    const stage = s.ui.connectStage;
    const line = (html) => `<div>${html}</div>`;
    const ok = (html) => line(`${ui.dot("ok", "done")}<span>${html}</span>`);
    const lines = [];
    if (stage === 1) return "";
    if (stage === 2) lines.push(line(`${ui.dot("run", "waiting")}<span class="quiet">${esc(v.harness)} is ready</span>`));
    if (stage === 3) {
      const made = VC.records(s.ui.connectMade);
      const p = s.projects.find((x) => x.id === s.ui.connectMade);
      const [prd, story] = VC_MADE(made);
      const section = (made.prd.find((x) => x.stories.length) || made.prd[0]).id;
      const to = (where, html) => `<a href="#" data-act="connect-open" data-to="${where}">${html}</a>`;
      lines.push(line(`<span class="sign">&gt;</span><span>${esc(said(s))}</span>`),
        ok(to("chat", `${esc(p.name)} created`)),
        ok(to("prd", esc(prd))),
        ok(to(`prd/${section}`, esc(story))),
        ok(`<a href="https://${esc(p.url.replace(".slop.tech", ".preview.slop.tech"))}" target="_blank" rel="noopener">Preview ${esc(p.url.replace(".slop.tech", ".preview.slop.tech"))} ↗</a>`));
    }
    if (stage === 4) lines.push(line(`<span class="sign">&gt;</span><span>${esc(said(s))}</span>`), line(`${ui.dot("fail", "refused")}<span>${esc(s.ui.connectRefused)}</span>`));
    return `<div class="log connect-term" role="group" aria-label="${esc(v.harness)} terminal">${lines.join("")}</div>`;
  };

  VC.screen("connect", {
    shell: "public", title: "Use your agent", ownPrimary: (s) => s.ui.connectStage === 3,
    enter: (s, r) => {
      const vendor = r.params.agent;
      if (!vendor || !s.vendors[vendor]) return;
      s.ui.connect.connect = { vendor: "claude", way: "local", step: 1, box: 0, apiKey: "", limit: 25, bridge: null, ...(s.ui.connect.connect || {}), vendor };
    },
    render: (s) => {
      const id = vendorOf(s);
      if (s.ui.connectFor !== id) Object.assign(s.ui, { connectFor: id, connectStage: 1, connectMade: null });
      const stage = s.ui.connectStage;
      const primary = stage === 3 ? ui.btn(`Open ${named(s)}`, "connect-open", { kind: "primary", icon: "arrow", data: { to: "chat" } }) : "";
      return `<div class="page connect">
        <h1>Use your agent</h1>
        ${ui.connectAgent(s, "connect", { ways: false, printed: true, done: stage >= 2 ? `Signed in as ${s.me.email}.${VC.may("build") ? ` Also runs threads on ${COMPUTER}` : ""}` : "" })}
        <span class="small quiet">Run <code>slop connect ${esc(id)} --url https://slop.tech</code> in your project folder to write the settings. Open the agent to authorize it.</span>
        ${terminal(s)}
        ${primary ? `<div class="row">${primary}</div>` : ""}
      </div>`;
    },
  });

  const signedIn = () => {
    const s = VC.state;
    if (s.ui.connectStage !== 1) return;
    s.me.signedIn = true;
    VC.harnessOn(s, vendorOf(s), COMPUTER);
    s.ui.connectStage = 2;
    VC.toast("Signed in by device code");
  };
  VC.on("connected-connect", signedIn);
  VC.on("connect-next", () => {
    const s = VC.state;
    if (s.ui.connectStage === 1) signedIn();
    else if (s.ui.connectStage === 2) {
      const before = new Set(s.projects.map((p) => p.id));
      s.ui.newProject = { name: named(s), prompt: said(s), start: "agent", from: "prompt", repo: null, stay: true, device: COMPUTER };
      VC.act("create-project");
      s.ui.connectMade = (s.projects.find((p) => !before.has(p.id)) || {}).id || null;
      s.ui.connectRefused = !VC.may("build") ? `Your role (${VC.role()}) cannot create projects` : VC.unfunded(s) ? VC.unfundedLine() : VC.stalled(s) ? `${VC.pauseWord(s, { spentCents: 0 })}. Nothing new starts` : "Nothing was made";
      s.ui.connectStage = s.ui.connectMade ? 3 : 4;
    }
  });
  VC.on("connect-open", (el) => {
    const s = VC.state;
    if (s.ui.connectMade) s.ui.project = s.ui.connectMade;
    VC.go(el.dataset.to || "chat");
  });
})();
