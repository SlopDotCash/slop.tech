(() => {
  const { ui, esc } = VC;

  const launchers = (draft = VC.state.ui.prompt) => Studio.agentLaunchers(draft, location.origin);

  VC.css(`
.public-body > .page.home { max-width: 73.75rem; gap: clamp(3rem, 7vw, 6rem); padding-top: clamp(1.25rem, 3vw, 2.5rem); }
.public-body:has(.home) { overflow-x: clip; }
.home-hero { position: relative; isolation: isolate; }
.home-hero slop-studio[view="assembly"] { position: absolute; inset: -2.5rem 0 0; pointer-events: none; z-index: -1; }
slop-studio[view="showcase"] { position: relative; }
.home-hero .composer { width: 100%; padding: 1rem; border-radius: calc(var(--radius) + 0.25rem); }
.home-hero .composer-foot .btn { min-height: 2.75rem; font-weight: 700; }
@media (min-width: 48rem) { .home-hero .composer { max-width: min(61%, 45rem); } }
.home-hero { width: 100%; display: flex; flex-direction: column; gap: 2.25rem; }
.home-hero h1 { font-size: 11.35vw; line-height: 0.88; letter-spacing: -0.053em; font-weight: 800; text-transform: uppercase; }
@media (max-width: 47.999rem) { .home-hero slop-studio[view="assembly"] { top: -1.25rem; } }
@media (min-width: 48rem) { .home-hero h1 { font-size: clamp(4rem, 8.78vw, 7.875rem); } }
.home-hero textarea { min-height: 5rem; font-size: 1.125rem; }
.home-agents { display: flex; flex-direction: column; align-items: center; gap: 0.625rem; }
.home-agents-label { font-weight: 500; }
.home-agents p, #agent-copy { text-align: center; max-width: 40rem; }
#agent-copy { font-size: 0.875rem; width: 100%; }
#agent-copy textarea { display: block; width: 100%; margin-top: 0.5rem; min-height: 5rem; }
.home-agent-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.5rem; width: 100%; }
.home-agent {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem; min-height: 2.75rem;
  padding: 0.5rem 0.875rem; border-radius: var(--radius);
  border: 1px solid var(--border); background: var(--card); color: var(--foreground);
  font-size: 0.875rem; font-weight: 500; line-height: 1.25; white-space: nowrap;
  transition: border-color var(--fast), background var(--fast), color var(--fast);
}
.home-agent slop-studio { flex: none; width: 1rem; height: 1rem; }
.home-agent:hover { border-color: var(--input); background: var(--muted); text-decoration: none; }
@media (max-width: 36rem) {
  .home-agent-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .home-agent { width: 100%; padding: 0.5rem 0.625rem; font-size: 0.8125rem; }
  .home-agent span { overflow: hidden; text-overflow: ellipsis; }
}
`);

  const agentDeeplinks = () => `<section class="home-agents" aria-labelledby="home-agents-label" data-story='spec/handoff/index.md, "Story: Connect the agent I already use"'>
      <h2 id="home-agents-label" class="small quiet home-agents-label">Open in your agent</h2>
      <ul class="home-agent-list">${launchers().links.map((a) => `<li><a class="home-agent" href="${esc(a.href)}" data-agent-deeplink="${a.id}" aria-describedby="agent-handoff"><slop-studio view="agent-mark" data-agent="${a.id}"></slop-studio><span>${esc(a.label)}</span></a></li>`).join("")}</ul>
      <p id="agent-handoff" class="small quiet">Grok Build opens Cursor. ChatGPT Desktop opens Codex. We’ll try to copy your prompt.${VC.state.ui.promptAttachments?.length ? " Only text goes to your agent. Attach your files again there." : ""}</p>
      <div id="agent-copy" role="status"></div>
    </section>`;

  document.addEventListener("input", (ev) => {
    if (ev.target.id !== "home-prompt") return;
    document.getElementById("agent-copy").replaceChildren();
    for (const { id, href } of launchers(ev.target.value).links) {
      document.querySelector(`[data-agent-deeplink="${id}"]`).href = href;
    }
  });

  document.addEventListener("click", (ev) => {
    const link = ev.target.closest("[data-agent-deeplink]");
    if (!link) return;
    const { prompt } = launchers();
    const status = document.getElementById("agent-copy");
    const pending = document.createTextNode("");
    status.replaceChildren(pending);
    Studio.writeClipboard(prompt).then((ok) => {
      if (!pending.isConnected || prompt !== launchers().prompt) return;
      status.textContent = ok ? "Prompt copied. If your agent didn’t open, paste it there." : "Couldn’t copy automatically. Select this prompt and paste it in your agent.";
      if (ok) return;
      const field = document.createElement("textarea");
      field.readOnly = true;
      field.setAttribute("aria-label", "Prompt for your agent");
      field.value = prompt;
      field.addEventListener("focus", () => field.select());
      status.append(field);
      field.focus();
    });
  });

  VC.screen("home", {
    shell: "public", title: "", ownPrimary: true,
    render: () => `<div class="page home">
        <section class="home-hero">
          <slop-studio view="assembly"></slop-studio><h1 class="display">What will<br>you <span class="tone-brand">build?</span></h1>
          ${ui.composer({ id: "home-prompt", model: "ui.prompt", tier: "ui.promptTier", attachments: "ui.promptAttachments", attachmentError: "ui.promptAttachmentError", label: "What do you want to build?", placeholder: "Describe the app you want to build…", verb: "Start", submit: "home-start" })}
        </section>
        ${agentDeeplinks()}
        <slop-studio view="showcase"></slop-studio>
      </div>`,
  });

  VC.on("home-start", () => {
    const s = VC.state;
    const atts = s.ui.promptAttachments || [];
    if (!s.ui.prompt.trim() && !atts.length) { VC.state.ui.focus = "home-prompt"; return; }
    if (!s.me.signedIn) { VC.go("signin?mode=join"); return; }
    if (!VC.chooseWorkspace("build")) return;
    if (!VC.canGenerate(s)) return VC.toast(VC.generationMessage(s));
    VC.keepHomeDraft();
    VC.act("create-project");
  });
})();
