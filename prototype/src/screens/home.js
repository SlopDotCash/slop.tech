(() => {
  const { ui, esc } = VC;

  const AGENT_PROMPT = "Read https://slop.tech/SKILL.md and follow it.";
  const encode = (text) => encodeURIComponent(text.replace(/[\ud800-\udfff]/gu, "\ufffd"));
  const enc = encode(AGENT_PROMPT);
  const enc2 = encodeURIComponent(enc);

  const AGENT_MARKS = {
    claude: `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M4.709 15.955l4.72-2.647.08-.23-.08-.128H9.2l-.79-.048-2.698-.073-2.339-.097-2.266-.122-.571-.121L0 11.784l.055-.352.48-.321.686.06 1.52.103 2.278.158 1.652.097 2.449.255h.389l.055-.157-.134-.098-.103-.097-2.358-1.596-2.552-1.688-1.336-.972-.724-.491-.364-.462-.158-1.008.656-.722.881.06.225.061.893.686 1.908 1.476 2.491 1.833.365.304.145-.103.019-.073-.164-.274-1.355-2.446-1.446-2.49-.644-1.032-.17-.619a2.97 2.97 0 01-.104-.729L6.283.134 6.696 0l.996.134.42.364.62 1.414 1.002 2.229 1.555 3.03.456.898.243.832.091.255h.158V9.01l.128-1.706.237-2.095.23-2.695.08-.76.376-.91.747-.492.584.28.48.685-.067.444-.286 1.851-.559 2.903-.364 1.942h.212l.243-.242.985-1.306 1.652-2.064.73-.82.85-.904.547-.431h1.033l.76 1.129-.34 1.166-1.064 1.347-.881 1.142-1.264 1.7-.79 1.36.073.11.188-.02 2.856-.606 1.543-.28 1.841-.315.833.388.091.395-.328.807-1.969.486-2.309.462-3.439.813-.042.03.049.061 1.549.146.662.036h1.622l3.02.225.79.522.474.638-.079.485-1.215.62-1.64-.389-3.829-.91-1.312-.329h-.182v.11l1.093 1.068 2.006 1.81 2.509 2.33.127.578-.322.455-.34-.049-2.205-1.657-.851-.747-1.926-1.62h-.128v.17l.444.649 2.345 3.521.122 1.08-.17.353-.608.213-.668-.122-1.374-1.925-1.415-2.167-1.143-1.943-.14.08-.674 7.254-.316.37-.729.28-.607-.461-.322-.747.322-1.476.389-1.924.315-1.53.286-1.9.17-.632-.012-.042-.14.018-1.434 1.967-2.18 2.945-1.726 1.845-.414.164-.717-.37.067-.662.401-.589 2.388-3.036 1.44-1.882.93-1.086-.006-.158h-.055L4.132 18.56l-1.13.146-.487-.456.061-.746.231-.243 1.908-1.312-.006.006z"/></svg>`,
    antigravity: `<svg width="16" height="16" viewBox="0 0 180 180" fill="currentColor" aria-hidden="true"><path d="M144.248 149.062C151.748 154.688 162.998 150.938 152.685 140.625C121.748 110.625 128.31 28.125 89.8727 28.125C51.4352 28.125 57.9977 110.625 27.0602 140.625C15.8102 151.875 27.9977 154.688 35.4977 149.062C64.5602 129.375 62.6852 94.6875 89.8727 94.6875C117.06 94.6875 115.185 129.375 144.248 149.062Z"/></svg>`,
    grokBuild: `<svg width="16" height="16" viewBox="0 0 466.73 532.09" fill="currentColor" aria-hidden="true"><path d="M457.43,125.94L244.42,2.96c-6.84-3.95-15.28-3.95-22.12,0L9.3,125.94c-5.75,3.32-9.3,9.46-9.3,16.11v247.99c0,6.65,3.55,12.79,9.3,16.11l213.01,122.98c6.84,3.95,15.28,3.95,22.12,0l213.01-122.98c5.75-3.32,9.3-9.46,9.3-16.11v-247.99c0-6.65-3.55-12.79-9.3-16.11h-.01ZM444.05,151.99l-205.63,356.16c-1.39,2.4-5.06,1.42-5.06-1.36v-233.21c0-4.66-2.49-8.97-6.53-11.31L24.87,145.67c-2.4-1.39-1.42-5.06,1.36-5.06h411.26c5.84,0,9.49,6.33,6.57,11.39h-.01Z"/></svg>`,
    chatgpt: `<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" fill-rule="evenodd" aria-hidden="true"><path d="M9.205 8.658v-2.26c0-.19.072-.333.238-.428l4.543-2.616c.619-.357 1.356-.523 2.117-.523 2.854 0 4.662 2.212 4.662 4.566 0 .167 0 .357-.024.547l-4.71-2.759a.797.797 0 00-.856 0l-5.97 3.473zm10.609 8.8V12.06c0-.333-.143-.57-.429-.737l-5.97-3.473 1.95-1.118a.433.433 0 01.476 0l4.543 2.617c1.309.76 2.189 2.378 2.189 3.948 0 1.808-1.07 3.473-2.76 4.163zM7.802 12.703l-1.95-1.142c-.167-.095-.239-.238-.239-.428V5.899c0-2.545 1.95-4.472 4.591-4.472 1 0 1.927.333 2.712.928L8.23 5.067c-.285.166-.428.404-.428.737v6.898zM12 15.128l-2.795-1.57v-3.33L12 8.658l2.795 1.57v3.33L12 15.128zm1.796 7.23c-1 0-1.927-.332-2.712-.927l4.686-2.712c.285-.166.428-.404.428-.737v-6.898l1.974 1.142c.167.095.238.238.238.428v5.233c0 2.545-1.974 4.472-4.614 4.472zm-5.637-5.303l-4.544-2.617c-1.308-.761-2.188-2.378-2.188-3.948A4.482 4.482 0 014.21 6.327v5.423c0 .333.143.571.428.738l5.947 3.449-1.95 1.118a.432.432 0 01-.476 0zm-.262 3.9c-2.688 0-4.662-2.021-4.662-4.519 0-.19.024-.38.047-.57l4.686 2.71c.286.167.571.167.856 0l5.97-3.448v2.26c0 .19-.07.333-.237.428l-4.543 2.616c-.619.357-1.356.523-2.117.523zm5.899 2.83a5.947 5.947 0 005.827-4.756C22.287 18.339 24 15.84 24 13.296c0-1.665-.713-3.282-1.998-4.448.119-.5.19-.999.19-1.498 0-3.401-2.759-5.947-5.946-5.947-.642 0-1.26.095-1.88.31A5.962 5.962 0 0010.205 0a5.947 5.947 0 00-5.827 4.757C1.713 5.447 0 7.945 0 10.49c0 1.666.713 3.283 1.998 4.448-.119.5-.19 1-.19 1.499 0 3.401 2.759 5.946 5.946 5.946.642 0 1.26-.095 1.88-.309a5.96 5.96 0 004.162 1.713z"/></svg>`,
  };

  /* Desktop deeplinks aligned with deeplinks.fun (agent-deeplinks). */
  const AGENT_LINKS = [
    { id: "claude", name: "Claude Desktop", href: `claude://claude.ai/new?q=${enc}` },
    { id: "antigravity", name: "Antigravity Desktop", href: `antigravity://open?prompt=${enc}` },
    { id: "grokBuild", name: "Grok Build", href: `cursor://anysphere.cursor-deeplink/prompt?text=${enc2}` },
    { id: "chatgpt", name: "ChatGPT Desktop", href: `codex://threads/new?prompt=${enc}&mode=chat` },
  ];

  VC.css(`
.public-body > .page.home { max-width: 73.75rem; gap: clamp(3rem, 7vw, 6rem); padding-top: clamp(1.25rem, 3vw, 2.5rem); }
.public-body:has(.home) { overflow-x: clip; }
.home-hero { position: relative; isolation: isolate; }
.home-hero slop-studio[view="orbit"] { position: absolute; inset: -2.5rem 0 0; pointer-events: none; z-index: -1; }
slop-studio[view="showcase"] { position: relative; }
.home-hero .composer { width: 100%; padding: 1rem; border-radius: calc(var(--radius) + 0.25rem); }
.home-hero .composer-foot .btn { min-height: 2.75rem; font-weight: 700; }
@media (min-width: 48rem) { .home-hero .composer { max-width: min(61%, 45rem); } }
.home-hero { width: 100%; display: flex; flex-direction: column; gap: 2.25rem; }
.home-hero h1 { font-size: clamp(2.5rem, 15vw, 7rem); line-height: 0.88; letter-spacing: -0.053em; font-weight: 800; text-transform: uppercase; }
@media (min-width: 48rem) { .home-hero h1 { font-size: clamp(4rem, 8.78vw, 7.875rem); } }
.home-hero textarea { min-height: 5rem; font-size: 1.125rem; }
.home-agents { display: flex; flex-direction: column; align-items: center; gap: 0.625rem; }
.home-agents-label { font-weight: 500; }
.home-agent-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 0.5rem; width: 100%; }
.home-agent {
  display: inline-flex; align-items: center; justify-content: center; gap: 0.5rem;
  padding: 0.5rem 0.875rem; border-radius: var(--radius);
  border: 1px solid var(--border); background: var(--card); color: var(--foreground);
  font-size: 0.875rem; font-weight: 500; line-height: 1.25; white-space: nowrap;
  transition: border-color var(--fast), background var(--fast), color var(--fast);
}
.home-agent:hover { border-color: var(--input); background: var(--muted); text-decoration: none; }
.home-recent { width: 100%; max-width: 44rem; margin-inline: auto; display: flex; flex-direction: column; gap: 0.75rem; }
.home-recent-grid { display: grid; gap: 0.75rem; grid-template-columns: repeat(auto-fill, minmax(min(13rem, 100%), 1fr)); }
.home-project { display: flex; flex-direction: column; gap: 0.375rem; padding: 1rem; min-width: 0; }
.home-project-head { display: flex; align-items: center; justify-content: space-between; gap: 0.5rem; min-width: 0; }
.home-project-head svg { color: var(--muted-foreground); opacity: 0.7; transition: transform var(--fast), opacity var(--fast); }
.home-project:hover .home-project-head svg { opacity: 1; transform: translateX(2px); }
@media (max-width: 36rem) {
  .home-agent-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .home-agent { width: 100%; padding: 0.5rem 0.625rem; font-size: 0.8125rem; }
  .home-agent span { overflow: hidden; text-overflow: ellipsis; }
}
`);

  const projectStatus = (s, p) => {
    const r = VC.records(p.id);
    const asks = VC.waiting(s).filter((i) => i.project === p.id);
    const prod = r && r.envs.find((e) => e.id === "production");
    if (prod && (prod.state === "stopped" || (s.billing.stop && s.billing.stop.stopped))) return ["fail", "Production stopped"];
    if (asks.length) return ["wait", `${asks.length} waiting on you`];
    if (p.capPaused) return ["wait", "Builds paused"];
    if (p.running) return ["run", `${p.running} running`];
    if (prod) return ["ok", "Live"];
    return ["off", "Not live yet"];
  };

  const recentProjects = (s) => {
    if (!s.me.signedIn || !s.projects.length) return "";
    const recent = s.ui.recent || [];
    const seen = (p) => (recent.includes(p.id) ? recent.indexOf(p.id) : recent.length + s.projects.indexOf(p));
    const items = [...s.projects].sort((a, b) => seen(a) - seen(b)).slice(0, 6);
    const card = (p) => {
      const r = VC.records(p.id);
      const prod = r && r.envs.find((e) => e.id === "production");
      const [tone, words] = projectStatus(s, p);
      const url = prod ? prod.url : p.url;
      return `<button type="button" class="card pick home-project" data-act="open-project" data-id="${p.id}">
        <span class="home-project-head"><strong class="clip">${esc(p.name)}</strong>${ui.icon("arrow", 14)}</span>
        <span class="row tight small${tone === "wait" ? " tone-warn" : tone === "fail" ? " tone-fail" : " quiet"}">${ui.dot(tone, words)}<span class="clip">${esc(words)}</span></span>
        ${url ? `<span class="tiny mono quiet clip">${esc(url)}</span>` : ""}
      </button>`;
    };
    return `<section class="home-recent" aria-labelledby="home-recent-title">
      <div class="row between"><h2 id="home-recent-title">Recent projects</h2><a class="small quiet" href="#projects" data-go="projects">All projects</a></div>
      <div class="home-recent-grid">${items.map(card).join("")}</div>
    </section>`;
  };

  const agentDeeplinks = () => `<section class="home-agents" aria-labelledby="home-agents-label">
      <span id="home-agents-label" class="small quiet home-agents-label">Open in your agent</span>
      <ul class="home-agent-list">${AGENT_LINKS.map((a) => `<li><a class="home-agent" href="${esc(a.href)}" data-agent-deeplink="${a.id}">${AGENT_MARKS[a.id]}<span>${esc(a.name)}</span></a></li>`).join("")}</ul>
    </section>`;

  document.addEventListener("click", (ev) => {
    const link = ev.target.closest("[data-agent-deeplink]");
    if (!link) return;
    try { navigator.clipboard.writeText(AGENT_PROMPT).catch(() => {}); } catch (e) { /* no clipboard in this frame */ }
  });

  VC.screen("home", {
    shell: "public", title: "", ownPrimary: true,
    render: (s) => `<div class="page home">
        <section class="home-hero">
          <slop-studio view="orbit"></slop-studio><h1 class="display">What will<br>you <span class="tone-brand">build?</span></h1>
          ${ui.composer({ id: "home-prompt", model: "ui.prompt", attachments: "ui.promptAttachments", attachmentError: "ui.promptAttachmentError", label: "What do you want to build?", placeholder: "Describe the app you want to build…", verb: "Start", submit: "home-start" })}
        </section>
        ${recentProjects(s)}
        <slop-studio view="showcase"></slop-studio>
        ${agentDeeplinks()}
      </div>`,
  });

  VC.on("home-start", () => {
    const s = VC.state;
    const atts = s.ui.promptAttachments || [];
    if (!s.ui.prompt.trim() && !atts.length) { VC.state.ui.focus = "home-prompt"; return; }
    if (!s.me.signedIn) { VC.go("signin?mode=join"); return; }
    if (!VC.canGenerate(s)) return VC.toast(VC.generationMessage(s));
    Object.assign(s.ui, { newProject: { name: "", prompt: s.ui.prompt, attachments: [...atts], attachmentError: "", start: "browser", from: "prompt", repo: null }, prompt: "", promptAttachments: [], promptAttachmentError: "", buildMode: "build" });
    VC.act("create-project");
  });
})();
