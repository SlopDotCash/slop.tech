(() => {
  const { ui, esc } = VC;

  Object.assign(VC_SEED.ui, { prdDraft: null, prdEdit: null, prdRule: null });
  VC.css(`
.view > .page.prd-page { max-width: 72rem; gap: 2rem; display: grid; grid-template-columns: 13rem minmax(0, 1fr); align-items: start; }
.prd-paper { container-type: inline-size; min-width: 0; }
.prd-index { display: grid; gap: 0.25rem; max-height: 70dvh; overflow-y: auto; position: sticky; top: 0; }
.prd-index a { color: var(--muted-foreground); padding: 0.5rem; overflow-wrap: anywhere; }
.prd-index a[aria-current] { color: var(--primary); font-weight: 700; }
.prd-stage { font-weight: 750; font-size: clamp(1.5rem, 3vw, 2rem); }
@media (max-width: 54rem) {
  .view > .page.prd-page { grid-template-columns: minmax(0, 1fr); gap: 1rem; }
  .prd-index { position: static; grid-template-columns: repeat(auto-fit, minmax(min(8.5rem, 100%), 1fr)); max-height: 10rem; font-size: 0.8125rem; }
}
.prd-row { display: grid; grid-template-columns: minmax(0, 48rem); justify-content: center; column-gap: 2rem; }
.prd-head { padding-bottom: 1.5rem; }
.prd-head > div { display: flex; justify-content: flex-end; align-items: center; gap: 1rem; }
.prd-head .prd-jump { margin-right: auto; }
.prd-sec { grid-template-areas: "head" "note" "text" "stories"; padding-block: 1.5rem; scroll-margin-top: 1rem; }
.prd-sec:first-of-type { padding-top: 0.5rem; }
.prd-sec > .prd-title { grid-area: head; display: flex; align-items: center; gap: 0.5rem; min-width: 0; }
.prd-sec > .prd-text { grid-area: text; font-size: 0.9375rem; line-height: 1.7; margin-top: 0.5rem; cursor: text; }
.prd-sec > .prd-text.empty { color: var(--muted-foreground); }
.prd-sec > .prd-note { grid-area: note; margin-top: 0.75rem; }
.prd-sec > .prd-stories { grid-area: stories; margin-top: 1.25rem; }
.prd-story-body > p, .prd-sec > .prd-text { white-space: pre-wrap; overflow-wrap: anywhere; }
.prd-story-title h3 { overflow-wrap: anywhere; }
.prd-sec > form { grid-area: head; }
.prd-sec[aria-current="true"] { box-shadow: inset 2px 0 0 var(--brand); padding-left: 1rem; margin-left: -1rem; }
.prd-pencil { opacity: 0; color: var(--muted-foreground); }
.prd-sec:hover .prd-pencil, .prd-pencil:focus-visible { opacity: 1; }
@media (hover: none) { .prd-pencil { opacity: 1; } }
.prd-note { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 0.75rem; font-size: 0.8125rem; }
.prd-note ul { flex-basis: 100%; display: flex; flex-direction: column; gap: 0.25rem; color: var(--muted-foreground); }
.prd-note li { display: flex; gap: 0.375rem; align-items: flex-start; }
.prd-note li svg { margin-top: 0.1875rem; color: var(--ok); }
.prd-note a { color: var(--foreground); }
@container (min-width: 62rem) {
  .prd-row { grid-template-columns: minmax(0, 48rem) 14rem; }
  .prd-sec { grid-template-areas: "head note" "text note" "stories note"; grid-template-rows: auto auto 1fr; }
  .prd-sec > form { grid-area: auto; grid-column: 1; grid-row: 1 / 3; }
  .prd-sec > .prd-note { flex-direction: column; flex-wrap: nowrap; align-items: flex-start; margin-top: 0.25rem; padding-left: 1rem; border-left: 1px solid var(--border); align-self: start; }
}
.prd-stories { border: 1px solid var(--border); border-radius: var(--radius); background: var(--card); }
.prd-story { border-top: 1px solid var(--border); }
.prd-story:first-child { border-top: 0; }
.prd-story-head { display: flex; align-items: center; gap: 0.75rem; padding: 0.25rem 0.5rem 0.25rem 1rem; min-height: 2.75rem; }
.prd-story-title { display: flex; flex-wrap: wrap; align-items: center; gap: 0.625rem; flex: 1; }
.prd-count { display: inline-flex; align-items: center; gap: 0.25rem; font-size: 0.8125rem; white-space: nowrap; }
.prd-story-body { display: flex; flex-direction: column; gap: 1rem; padding: 0 1rem 1rem 2rem; }
.prd-rules > li > button, .prd-rules > li > div { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem; width: 100%; padding: 0.4375rem 0; border: 0; background: none; text-align: left; color: inherit; }
.prd-rules .grow { flex-basis: 12rem; }
.prd-rules > li > button:hover > .grow { text-decoration: underline; text-decoration-color: var(--border); }
.prd-rules pre { margin: 0.25rem 0 0.5rem 1.25rem; }
.prd-loose { padding-top: 2.5rem; }
.prd-loose .prd-story-head { flex-wrap: wrap; row-gap: 0; padding-right: 1rem; }
.prd-loose .prd-story-head > span.grow { flex: 1 1 8rem; padding: 0.5rem 0; }
.prd-loose .prd-acts { display: flex; align-items: center; gap: 0.5rem; margin-left: auto; padding-bottom: 0.25rem; }
.dot.sim { background: linear-gradient(90deg, var(--ok) 50%, transparent 50%); box-shadow: inset 0 0 0 1.5px var(--ok); }
.prd-diagram { display: block; width: 100%; height: auto; }
.prd-diagram.wide { min-width: 40rem; }
.prd-diagram.tall { display: none; max-width: 24rem; margin-inline: auto; }
.prd-diagram text { font-family: var(--sans); }
.prd-diagram .halo { paint-order: stroke; stroke: var(--card); stroke-width: 4px; stroke-linejoin: round; }
@media (max-width: 60rem) { .prd-diagram.wide { display: none; } .prd-diagram.tall { display: block; } }
@media (max-width: 767px) {
  .prd-head { padding-bottom: 0.5rem; }
  .prd-sec { padding-block: 1.5rem; }
  .prd-story-body { padding-left: 1rem; }
  .prd-sec[aria-current="true"] { padding-left: 0.75rem; margin-left: -0.75rem; }
}
`);

  const RULE = { ok: "proved", sim: "tested on simulated runs, not proved", fail: "failing", off: "not checked", wait: "not checked" };
  const THREAD = { working: ["run", "Working"], waiting: ["wait", "Waiting on you"], review: ["wait", "Ready for review"] };
  const PRD_AHEAD = ["prd", "both"];
  const SPEC_AHEAD = ["spec", "both"];
  const markOf = (l) => l[2] || "ok";
  const prdAhead = (sec) => sec.stories.filter((l) => PRD_AHEAD.includes(markOf(l)));
  const specAhead = (sec) => sec.stories.filter((l) => SPEC_AHEAD.includes(markOf(l)));
  const behind = (sec) => prdAhead(sec).length + specAhead(sec).length > 0;

  const linked = (s, sec) => sec.stories.map((link) => {
    const spec = s.specs.find((f) => f.id === link[0]);
    const at = spec ? spec.stories.findIndex((x) => x.title === link[1]) : -1;
    return at >= 0 && { spec, story: spec.stories[at], at, link };
  }).filter(Boolean);
  const loose = (s) => s.specs.flatMap((spec) => spec.stories.map((story, at) => ({ spec, story, at })))
    .filter(({ spec, story }) => !s.prd.some((p) => p.stories.some(([id, title]) => id === spec.id && title === story.title)));
  const merged = (t) => t.state === "done" && /^Merged/.test(t.summary);
  const threadOf = (s, sec, key) => s.threads.find((t) => t.prd === sec.id && THREAD[t.state] && (!key || !t.prdTarget || t.prdTarget === key));
  const retire = (s, sec, thread) => {
    if (!thread) return;
    delete thread.prd;
    for (const { spec, story } of linked(s, sec)) {
      if (spec.thread === thread.id) delete spec.thread;
      if (story.thread === thread.id) delete story.thread;
      story.rules = story.rules.filter((r) => r.thread !== thread.id);
    }
  };
  const incoming = (s, sec) => linked(s, sec).filter(onMain).filter(({ link }) => SPEC_AHEAD.includes(markOf(link))).flatMap(({ story }) => story.manual ? [story.as] : mainRules(story).map((r) => r.title)).filter((title) => !sec.body.includes(title));
  const keyOf = (spec, story) => `${spec.id}:${story.title}`;

  const onMain = ({ spec, story }) => !spec.thread && !story.thread;
  const mainRules = (story) => story.rules.filter((rule) => !rule.thread);
  const checks = (s, r) => !!r.checking && s.runs.some((run) => run.thread === "root" && run.id === r.checking && run.state === "run");
  const count = (s, rules) => {
    if (!rules.length) return '<span class="prd-count quiet">No rule results</span>';
    const ok = rules.filter((r) => r.state === "ok").length;
    const fail = rules.filter((r) => r.state === "fail").length;
    const checking = rules.some((r) => checks(s, r));
    const lead = fail ? `<span class="tone-fail nowrap">${fail} failing ·</span>` : checking ? ui.dot("run", "Checking") : ok === rules.length ? `<span class="tone-ok">${ui.icon("check", 14)}</span>` : "";
    return `<span class="prd-count quiet">${lead}${checking ? `<span class="nowrap">Checking ·</span>` : ""}<span class="num">${ok} of ${rules.length}</span> proved</span>`;
  };

  const COLOR = { ok: "var(--ok)", run: "var(--brand)", fail: "var(--destructive)" };
  const n = (v) => v.toFixed(1);
  const head = (x, y, a, c) => {
    const bx = x - 8 * Math.cos(a), by = y - 8 * Math.sin(a), nx = -4 * Math.sin(a), ny = 4 * Math.cos(a);
    return `<polygon points="${n(x)},${n(y)} ${n(bx + nx)},${n(by + ny)} ${n(bx - nx)},${n(by - ny)}" fill="${c}"/>`;
  };
  const line = (path, c) => `<path d="${path}" stroke="${c}" stroke-width="1.5"/>`;
  const box = (x, y, w, h, name) => `<rect x="${n(x)}" y="${n(y)}" width="${w}" height="${h}" rx="8" fill="var(--card)" stroke="var(--input)" stroke-width="1.25"/><text x="${n(x + w / 2)}" y="${n(y + h / 2 + 4.5)}" text-anchor="middle" font-size="13" font-weight="500" fill="currentColor">${esc(name)}</text>`;
  const words = (x, y, e, anchor = "middle", stacked = false, cls = "") => {
    const guard = e.guard ? `[${esc(e.guard)}]` : "";
    const name = `<tspan font-weight="500">${esc(e.label)}</tspan>`;
    if (stacked) return `<text class="${cls}" x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" font-size="12" fill="currentColor">${name}${guard ? `<tspan x="${n(x)}" dy="14" fill="var(--muted-foreground)">${guard}</tspan>` : ""}</text>`;
    return `<text class="${cls}" x="${n(x)}" y="${n(y)}" text-anchor="${anchor}" font-size="12" fill="currentColor">${name}${guard ? `<tspan fill="var(--muted-foreground)"> ${guard}</tspan>` : ""}</text>`;
  };

  const wide = (d, colorOf, label) => {
    const W = 760, NW = 104, NH = 40, GAP = 100, TOP = 100, CY = TOP + NH / 2, BOT = TOP + NH;
    const x0 = (W - d.states.length * NW - (d.states.length - 1) * GAP) / 2;
    const left = (i) => x0 + i * (NW + GAP);
    const cx = (i) => left(i) + NW / 2;
    const curved = (e) => e.below || Math.abs(e.to - e.from) > 1 || (e.to < e.from && d.edges.some((o) => o.from === e.to && o.to === e.from));
    const edge = (e) => {
      const c = colorOf(e);
      if (e.from === e.to) {
        const x = cx(e.from);
        return `${line(`M${n(x - 16)} ${TOP}C${n(x - 36)} ${TOP - 52} ${n(x + 36)} ${TOP - 52} ${n(x + 17)} ${TOP - 5}`, c)}${head(x + 16, TOP, Math.atan2(52, -20), c)}${words(x, TOP - 48, e)}`;
      }
      const dir = e.to > e.from ? 1 : -1;
      if (!curved(e)) {
        const x1 = dir > 0 ? left(e.from) + NW : left(e.from), x2 = dir > 0 ? left(e.to) : left(e.to) + NW;
        return `${line(`M${n(x1)} ${CY}H${n(x2 - dir * 6)}`, c)}${head(x2, CY, dir > 0 ? 0 : Math.PI, c)}${words((x1 + x2) / 2, CY - 9, { label: e.label })}${e.guard ? words((x1 + x2) / 2, CY + 19, { label: "", guard: e.guard }) : ""}`;
      }
      const side = e.below ? 1 : -1, y = e.below ? BOT : TOP;
      const x1 = cx(e.from) + dir * 20, x2 = cx(e.to) - dir * 20, mx = (x1 + x2) / 2, a = Math.atan2(-side * 64, x2 - mx);
      return `${line(`M${n(x1)} ${y}Q${n(mx)} ${y + side * 64} ${n(x2 - 5 * Math.cos(a))} ${n(y - 5 * Math.sin(a))}`, c)}${head(x2, y, a, c)}${words(mx, y + side * 32 + (e.below ? 18 : -8), e)}`;
    };
    const above = d.edges.some((e) => e.from === e.to || (curved(e) && !e.below));
    const below = d.edges.some((e) => e.below);
    const yMin = above ? 34 : d.start ? TOP - 32 : TOP - 12, yMax = below ? BOT + 62 : BOT + 12;
    const sx = cx(d.start), sl = left(0);
    const start = d.start ? `<circle cx="${n(sx)}" cy="${TOP - 24}" r="4" fill="currentColor"/>${line(`M${n(sx)} ${TOP - 20}V${TOP - 6}`, "currentColor")}${head(sx, TOP, Math.PI / 2, "currentColor")}`
      : `<circle cx="${n(sl - 17)}" cy="${CY}" r="4" fill="currentColor"/>${line(`M${n(sl - 13)} ${CY}H${n(sl - 6)}`, "currentColor")}${head(sl, CY, 0, "currentColor")}`;
    return `<svg class="prd-diagram wide" viewBox="0 ${yMin} ${W} ${yMax - yMin}" fill="none" stroke-linecap="round" role="img" aria-label="${esc(label)}">
      ${d.edges.map(edge).join("")}${start}${d.states.map((name, i) => box(left(i), TOP, NW, NH, name)).join("")}</svg>`;
  };

  const plate = (x, y, e) => {
    const w = Math.max(e.label.length, e.guard ? e.guard.length + 2 : 0) * 6.5 + 8, h = e.guard ? 34 : 20;
    return `<rect x="${n(x - w / 2)}" y="${n(y - 15)}" width="${n(w)}" height="${h}" rx="4" fill="var(--card)"/>`;
  };
  const tall = (d, colorOf, label) => {
    const W = 372, L = 116, NW = 108, NH = 40, GAP = 76, TOP = 30, R = L + NW, X = L + NW / 2;
    const top = (i) => TOP + i * (NH + GAP);
    const cy = (i) => top(i) + NH / 2;
    const edge = (e) => {
      const c = colorOf(e);
      if (e.from === e.to) {
        const y = cy(e.from);
        return [`${line(`M${R} ${y - 10}C${R + 40} ${y - 26} ${R + 40} ${y + 26} ${R + 6} ${y + 11.5}`, c)}${head(R, y + 10, Math.atan2(-15, -36), c)}`, words(R + 40, y - 3, e, "start", true)];
      }
      if (e.to === e.from + 1) {
        const y1 = top(e.from) + NH, y2 = top(e.to);
        return [`${line(`M${X} ${y1}V${y2 - 6}`, c)}${head(X, y2, Math.PI / 2, c)}`, words(X + 10, (y1 + y2) / 2 - 3, e, "start", true)];
      }
      const span = Math.abs(e.to - e.from), k = span > 1 ? 10 : -10, bulge = span > 1 ? 76 : 48;
      const y1 = cy(e.from) + k, y2 = cy(e.to) + k, mid = (y1 + y2) / 2, a = Math.atan2(y2 - mid, 2 * bulge);
      return [`${line(`M${L} ${y1}Q${L - 2 * bulge} ${n(mid)} ${n(L - 5 * Math.cos(a))} ${n(y2 - 5 * Math.sin(a))}`, c)}${head(L, y2, a, c)}`, `${plate(L - bulge, mid - 3, e)}${words(L - bulge, mid - 3, e, "middle", true, "halo")}`];
    };
    const start = d.start ? `<circle cx="${R + 22}" cy="${cy(d.start)}" r="4" fill="currentColor"/>${line(`M${R + 18} ${cy(d.start)}H${R + 6}`, "currentColor")}${head(R, cy(d.start), Math.PI, "currentColor")}`
      : `<circle cx="${X}" cy="${TOP - 22}" r="4" fill="currentColor"/>${line(`M${X} ${TOP - 18}V${TOP - 6}`, "currentColor")}${head(X, TOP, Math.PI / 2, "currentColor")}`;
    const H = top(d.states.length - 1) + NH + 12;
    const drawn = d.edges.map(edge);
    return `<svg class="prd-diagram tall" viewBox="0 0 ${W} ${H}" fill="none" stroke-linecap="round" role="img" aria-label="${esc(label)}">
      ${drawn.map(([path]) => path).join("")}${drawn.map(([, text]) => text).join("")}${start}${d.states.map((name, i) => box(L, top(i), NW, NH, name)).join("")}</svg>`;
  };

  const diagram = (spec) => {
    const d = spec.diagram || { states: [spec.title], start: 0, edges: [] };
    const ruleOf = (e) => e.rule && spec.stories[e.rule[0]] && spec.stories[e.rule[0]].rules[e.rule[1]];
    const colorOf = (e) => (ruleOf(e) && COLOR[ruleOf(e).state]) || "var(--input)";
    const label = `${spec.title} states: ${d.states.join(", ")}. ${d.edges.map((e) => `${d.states[e.from]} to ${d.states[e.to]}: ${e.label}${e.guard ? ` when ${e.guard}` : ""}${ruleOf(e) ? `, ${RULE[ruleOf(e).state]}` : ""}`).join("; ")}`;
    return `<div class="scroll-x">${wide(d, colorOf, label)}${tall(d, colorOf, label)}</div>`;
  };

  const rules = (s, spec, story, at, shown = mainRules(story)) => `<ul class="prd-rules" aria-label="Rules of ${esc(story.title)}" data-story='spec/prd/index.md, "Story: See whether each rule holds"' data-quint="ruleState">${shown.map((r, i) => {
    const key = `${spec.id}:${at}:${i}`;
    const open = s.ui.prdRule === key || s.ui.prdRule === r.title;
    const checking = checks(s, r);
    const label = { ok: "Proved", sim: "Tested", fail: "Failing" }[r.state] || "Not checked";
    const verdict = checking && label === "Not checked" ? "" : `<span class="row tight small">${ui.dot(r.state, RULE[r.state])}${label}</span>`;
    const line = `${verdict}${checking ? `<span class="row tight small">${ui.dot("run", "Checking")}Checking</span>` : ""}<span class="grow">${esc(r.title)}</span>`;
    if (!r.quint) return `<li><div>${line}</div></li>`;
    return `<li><button type="button" data-act="prd-rule" data-key="${esc(key)}" aria-expanded="${open}">${line}<span class="small quiet">Quint</span></button>${open ? `<pre class="code">${esc(r.quint)}</pre>` : ""}</li>`;
  }).join("")}</ul>`;

  const storyMenu = (key, title, extra = []) => ui.menu(`prd-story-${key}`, {
    kind: "btn ghost icon sm", button: ui.icon("more"), label: `More for ${title}`,
    items: [...extra, { label: "Remove story", act: "open-dialog", data: { name: "prd-remove-story", arg: key }, danger: true }],
  });

  const plannedChecks = (t, run) => (t?.apiChecks || []).map(([result, request, story = t.checkStory], i) => ({
    verified: run?.state === "ok" && run.trigger === "push" && t.state === "review",
    story, result, request, failed: run?.state === "fail" && (run.failedExpectation === i + 1 || run.alsoMissing?.includes(i + 1)),
  }));
  const resolveStory = (s) => {
    const links = s.prd.flatMap((sec) => linked(s, sec).filter(onMain).map(({ story }) => ({ section: sec.id, story })));
    const titles = Map.groupBy(links, ({ story }) => Studio.cleanStoryTitle(story.title).trim());
    return ({ story }) => {
      const matches = titles.get(Studio.cleanStoryTitle(story || "").trim());
      return matches?.length === 1 && !matches[0].story.manual ? matches[0] : undefined;
    };
  };
  VC.failedCheckLink = (s, t, run) => {
    const missed = plannedChecks(t, run).filter((check) => check.failed);
    if (!missed.length) return;
    const targets = missed.map(resolveStory(s));
    const first = targets[0];
    const scope = "run=" + encodeURIComponent(run.id);
    const go = first && targets.every((target) => target === first)
      ? "prd/" + first.section + "?story=" + encodeURIComponent(first.story.title) + "&" + scope : "prd?" + scope;
    return { count: missed.length, go };
  };
  const latestRun = (s, thread) => s.runs.find((run) => !run.cancelled && run.thread === thread);
  const checksByStory = (s, selected) => {
    const lookup = resolveStory(s);
    const threads = selected ? s.threads.filter((t) => t.id === selected.thread) : s.threads;
    const expected = threads.flatMap((t) => plannedChecks(t, latestRun(s, t.id)));
    return Map.groupBy(expected, (check) => lookup(check)?.story);
  };
  const backendChecks = (expected, unassigned = false) => {
    if (!expected) return "";
    const detail = unassigned || VC.route().seg;
    const outcomes = Map.groupBy(expected, ({ story, request }) => JSON.stringify([story, request]));
    return `<div class="small"><b>${expected.every((item) => item.verified) ? "Backend checks passed" : "Expected backend checks"}</b><ul class="quiet">
      ${Array.from(outcomes.values(), (rows) => {
        const [{ story, result, request }] = rows;
        const missed = rows.filter((row) => row.failed).length;
        return `<li class="row wrap">${unassigned ? `<span>${esc(story)}</span>` : ""}${esc(result)}${rows.length > 1 ? ` ×${rows.length}` : ""}${detail || missed ? `<code>${esc(request)}</code>` : ""}${missed ? `<b>Needs attention${rows.length > 1 ? ` (${missed} of ${rows.length})` : ""}</b>` : ""}</li>`;
      }).join("")}
    </ul></div>`;
  };
  const story = (s, sec, { spec, story: st, at, link }, checks, scope) => {
    const key = keyOf(spec, st);
    const data = { key, id: sec.id };
    const editable = VC.may("build") && !s.ui.prdEdit;
    const thread = threadOf(s, sec, key);
    const request = 'spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"';
    const active = s.ui.prdStory === st.title;
    const selected = s.ui.prdDiagram === key;
    return `<li class="prd-story"${active ? ' aria-current="true"' : ""}>
      <div class="prd-story-head"><div class="prd-story-title"><h3 class="grow">${esc(st.title)}</h3>${count(s, mainRules(st))}</div>${editable ? storyMenu(key, st.title) : ""}</div>
      <div class="prd-story-body">${st.as ? `<p class="quiet">${esc(st.as)}</p>` : ""}${rules(s, spec, st, at)}
        ${backendChecks(checks.get(st))}
        <div class="row wrap">
          ${editable ? ui.btn("Edit story", "prd-story-edit", { kind: "ghost", size: "sm", data }) : ""}
          ${editable && PRD_AHEAD.includes(markOf(link)) ? (thread ? ui.btn("Open thread", null, { go: "chat/" + thread.id, size: "sm", data: { story: request } }) : "") +
            ui.btn(thread ? "Replace request" : "Update story", "prd-start", { title: thread ? "Only the new request will be able to update this story" : "Send to an agent", size: "sm", data: { ...data, story: request, quint: "sendToAgent" } }) : ""}
          ${editable && SPEC_AHEAD.includes(markOf(link)) ? ui.btn("Add to PRD", "prd-edit", { size: "sm", data }) : ""}
          ${spec.diagram ? ui.btn(selected ? "Hide states" : "View states", "prd-diagram", { kind: "ghost", size: "sm", data: { key } }) : ""}${ui.btn("View design", null, { go: "design", kind: "ghost", size: "sm" })}${ui.btn("View checks", null, { go: "build" + scope, kind: "ghost", size: "sm" })}</div>
        ${selected ? diagram(spec) : ""}
      </div>
    </li>`;
  };

  const staleOf = (n) => `${n === 1 ? "Story" : `${n} stories`} out of date`;
  const note = (s, sec) => {
    const t = threadOf(s, sec);
    const act = (html) => (VC.may("build") && !s.ui.prdEdit ? html : "");
    const n = prdAhead(sec).length;
    const stale = staleOf(n);
    if (t) {
      const [tone, word] = t.state === "waiting" && t.by !== s.me.email ? ["wait", `Waiting for ${(s.team.find((m) => m.email === t.by) || { name: "whoever started it" }).name}`] : THREAD[t.state];
      const late = n && (sec.version || 0) > (t.prdVersion || 0);
      const ready = t.state === "review" && (s.runs.find((r) => r.thread === t.id) || {}).state !== "run";
      const draft = linked(s, sec).find(({ spec, story }) => (story.thread || spec.thread) === t.id);
      return `<div class="prd-note"><a class="row" href="#chat/${t.id}" data-go="chat/${t.id}">${ui.dot(tone, word)}<span>${draft ? `Draft · ${esc(draft.story.title)}` : esc(t.title)}</span></a>
        ${late ? `<span class="row">${ui.dot("wait", stale)}<span>${stale}</span></span>` : ""}
        ${ready && VC.may("build") ? (s.repo.mirror.on ? VC.mergeButton(s, t, "primary", "sm") : ui.btn("Merge", "prd-merge", { kind: "primary", size: "sm", data: { id: t.id } })) : ""}</div>`;
    }
    if (n && !specAhead(sec).length) return `<div class="prd-note"><span class="row">${ui.dot("wait", stale)}<span>${stale}</span></span>${act(ui.btn("Send to an agent", "prd-start", { size: "sm", data: { id: sec.id } }))}</div>`;
    if (specAhead(sec).length) {
      const adds = incoming(s, sec);
      const both = n > 0;
      return `<div class="prd-note">${both ? `<span class="row">${ui.dot("wait", stale)}<span>${stale}</span></span>` : ""}<span class="row">${ui.dot("wait", "PRD out of date")}<span>PRD out of date</span></span>
        ${adds.length ? `<ul aria-label="In the stories, not in the PRD">${adds.map((x) => `<li>${ui.icon("plus", 12)}<span>${esc(x)}</span></li>`).join("")}</ul>` : ""}
        ${both ? act(ui.btn("Send to an agent", "prd-start", { size: "sm", data: { id: sec.id } })) : ""}</div>`;
    }
    if (VC.pendingPlan?.(s)) return "";
    if (!linked(s, sec).length && !sec.fresh) return `<div class="prd-note"><span class="row">${ui.dot("off", "no story")}<span>No story yet</span></span>${act(ui.btn("Write the story", "prd-story-edit", { size: "sm", data: { id: sec.id } }) + ui.btn("Send to an agent", "prd-start", { kind: "ghost", size: "sm", data: { id: sec.id } }))}</div>`;
    return "";
  };

  const sameWording = (d, sec) => d.title.trim() === sec.title.trim() && d.body.trim() === sec.body.trim();
  const editor = (s, sec) => {
    const d = s.ui.prdDraft || sec;
    const changed = stale(s, d, sec);
    const same = sameWording(d, sec);
    return `<form class="stack" data-submit="prd-save" data-id="${sec.id}">
      ${d.key ? `<p>Revise this section for “${esc(d.story)}” or confirm it already describes the story.</p>` : ""}
      ${changed ? staleMessage(d) : ""}
      <label class="sr" for="prd-title">Section title</label><input class="input" id="prd-title" data-model="ui.prdDraft.title" data-model-live value="${esc(d.title)}" placeholder="Title" style="font-weight:600;font-size:1rem">
      <label class="sr" for="prd-body">Section text</label><textarea class="textarea" id="prd-body" rows="5" data-model="ui.prdDraft.body" data-model-live>${esc(d.body)}</textarea>
      <div class="row wrap"><button type="submit" class="btn primary sm" data-story='spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"' data-quint="${d.key ? "catchUpPrd" : "editPrd"}"${changed || (!d.key && same) ? " disabled" : ""}><span>${d.key && same ? "Confirm wording" : "Save"}</span></button>${ui.btn("Cancel", "prd-cancel", { kind: "ghost", size: "sm" })}
        ${sec.fresh ? "" : `<span class="right">${ui.btn("Remove section", "open-dialog", { kind: "ghost danger", size: "sm", data: { name: "prd-remove", arg: sec.id } })}</span>`}</div>
    </form>`;
  };

  const section = (s, sec, routed, checks, scope) => {
    const editing = s.ui.prdEdit === sec.id;
    const stories = linked(s, sec).filter(onMain);
    return `<section class="prd-row prd-sec" id="prd-${sec.id}" aria-labelledby="prd-h-${sec.id}"${routed === sec.id ? ' aria-current="true"' : ""}>
      ${editing ? editor(s, sec) : `<div class="prd-title wrap"><h2 id="prd-h-${sec.id}">${esc(sec.title)}</h2>${VC.may("build") ? ui.btn("", "prd-edit", { kind: "ghost icon sm prd-pencil", icon: "pencil", label: `Edit ${sec.title}`, data: { id: sec.id } }) : ""}${stories.length && VC.may("build") && !s.ui.prdEdit ? ui.btn("Add story", "prd-story-edit", { kind: "ghost", size: "sm", data: { id: sec.id } }) : ""}</div>
        <p class="prd-text${sec.body ? "" : " empty"}"${VC.may("build") ? ` data-act="prd-edit" data-id="${sec.id}"` : ' style="cursor:auto"'}>${esc(sec.body)}</p>`}
      ${editing ? "" : note(s, sec)}
      ${stories.length ? `<ul class="prd-stories" aria-label="Stories">${stories.map((x) => story(s, sec, x, checks, scope)).join("")}</ul>` : ""}
    </section>`;
  };

  const evidence = (s, rows, key) => rows.map(({ spec, story, at }) =>
    `<div class="stack tight"><div class="row wrap"><strong class="grow">${esc(story.title)}</strong>${count(s, story.rules)}</div>${rules(s, spec, story, `${key}-${at}`, story.rules)}</div>`).join("");
  VC.threadRules = (s, run) => {
    if (!run.ruleResults?.length || run.cancelled || run.thread === "root") return "";
    const fails = run.ruleResults.some(({ story }) => story.rules.some((r) => r.state === "fail"));
    return ui.disclosure(`build-rules-${run.id}`, "Rules in this thread", evidence(s, run.ruleResults, run.id), { open: fails || undefined });
  };

  const unlinked = (s) => {
    const rows = loose(s).filter(onMain).map((entry) => ({
      ...entry, gone: s.prdRemoved?.find((p) => p.stories.some(([id, title]) => id === entry.spec.id && title === entry.story.title)),
    }));
    const checked = rows.filter(({ gone, story }) => !gone && !story.manual && mainRules(story).length)
      .map((row) => ({ ...row, story: { ...row.story, rules: mainRules(row.story) } }));
    const list = rows.filter(({ gone, story }) => gone || story.manual || !mainRules(story).length);
    const other = checked.length ? `<section class="prd-row stack"><h2>Other specs on main</h2>
      <p class="small quiet">These stories don’t match a saved Plan story.</p>${evidence(s, checked, "main")}</section>` : "";
    if (!list.length) return other;
    return `${other}<section class="prd-row prd-loose" aria-labelledby="prd-loose"><div class="stack">
      <h2 id="prd-loose">Stories with no PRD section</h2>
      <ul class="prd-stories">${list.map(({ spec, story: st, gone }) => {
        const key = keyOf(spec, st);
        return `<li class="prd-story"><div class="prd-story-head"><span class="clip grow">${esc(st.title)}</span>${count(s, mainRules(st))}
          ${VC.may("build") && !s.ui.prdEdit ? `<span class="prd-acts">${ui.btn("Write the section", "prd-restore", { kind: "", size: "sm", data: { id: gone?.id || "", key } })}
          ${ui.btn("Remove", "open-dialog", { kind: "ghost danger", size: "sm", data: { name: "prd-remove-story", arg: key } })}</span>` : ""}</div></li>`;
      }).join("")}</ul></div></section>`;
  };

  VC.screen("prd", {
    shell: "project", title: "Plan",
    enter: (s, r) => {
      Object.assign(s.ui, { prdRule: r.params.rule || null });
      if (!r.seg) { s.ui.prdStory = null; return; }
      s.ui.prdSection = r.seg;
      if (r.params.story || r.params.run) s.ui.prdStory = r.params.story || null;
      s.ui.reveal = null;
    },
    render: (s) => {
      const { seg: routed, params } = VC.route();
      const selected = s.runs.find((run) => run.id === params.run);
      const current = selected && latestRun(s, selected.thread);
      const scope = current ? "?run=" + encodeURIComponent(current.id) : "";
      const late = s.prd.filter(behind);
      const jump = late.length && !routed ? `<button type="button" class="plain link small prd-jump" data-act="prd-jump" data-id="${late[0].id}">${ui.plural(late.length, "section")} out of date ↓</button>` : "";
      const index = [["prd", "Full PRD"], ...s.prd.map((sec) => ["prd/" + sec.id, sec.title || "New section"])];
      const list = routed ? s.prd.filter((sec) => sec.id === routed || sec.fresh) : s.prd;
      const checks = checksByStory(s, selected);
      const approve = VC.pendingPlan?.(s) && VC.may("build") && !s.ui.prdEdit;
      return `<div class="page prd-page">
        <nav class="prd-index" aria-label="PRD sections">${index.map(([go, text]) => `<a href="#${go}${scope}" data-go="${go}${scope}"${go === (routed ? "prd/" + routed : "prd") ? ' aria-current="page"' : ""}>${esc(text)}</a>`).join("")}</nav>
        <article class="prd-paper"><div class="row wrap prd-head"><h1 class="grow prd-stage">Product requirements</h1>${approve ? ui.modelPicker(VC.chatDraft(s, "root").fields.tier, "bottom") + ui.btn("Approve plan & build", "approve-plan", { kind: "primary" }) : ui.btn("View design", null, { go: "design", size: "sm" })}</div>
        ${s.prd.length ? "" : `<p class="prd-row quiet">No PRD yet. Add a section, or describe the app in Chat and the agent drafts it.</p>`}
      <div class="prd-row prd-head"><div>${jump}${VC.may("build") ? ui.btn("Add section", "prd-add", { kind: "ghost", size: "sm", icon: "plus" }) : ui.readOnly()}</div></div>
        ${list.map((sec) => section(s, sec, routed, checks, scope)).join("")}
        ${!routed && checks.has(undefined) ? `<section class="prd-row">${backendChecks(checks.get(undefined), true)}</section>` : ""}
        ${routed ? "" : unlinked(s)}</article>
      </div>`;
    },
  });

  const sectionOf = (s, id) => s.prd.find((x) => x.id === id);
  const staleMessage = (d) => `<div class="row wrap small tone-wait" role="alert">The saved version changed or is unavailable. ${ui.btn("Copy your draft", "copy", { kind: "ghost", size: "sm", icon: "copy", data: { text: d.title + "\n\n" + d.body } })}</div>`;
  const stale = (s, d, sec) => {
    if (d.project !== s.here || !sec || d.version !== (sec.version || 0)) return true;
    if (!d.key) return false;
    return !linked(s, sec).some(({ spec, story }) => keyOf(spec, story) === d.key && (story.version || 1) === d.specVersion);
  };
  const draft = (s, sec, key) => {
    const story = key && storyOf(s, key)?.story;
    return { id: sec.id, project: s.here, version: sec.version || 0, key, story: story?.title, specVersion: story?.version || 1 };
  };

  VC.on("prd-jump", (el) => { VC.state.ui.reveal = `prd-${el.dataset.id}`; });
  VC.on("prd-diagram", (el) => { const ui = VC.state.ui; ui.prdDiagram = ui.prdDiagram === el.dataset.key ? null : el.dataset.key; });
  VC.on("prd-rule", (el) => {
    const u = VC.state.ui;
    u.prdRule = u.prdRule === el.dataset.key ? null : el.dataset.key;
  });
  VC.on("prd-edit", (el) => {
    const u = VC.state.ui;
    if (!VC.may("build")) return;
    if (u.prdEdit === el.dataset.id) return;
    if (u.prdEdit) close(VC.state);
    const sec = sectionOf(VC.state, el.dataset.id);
    Object.assign(u, { prdEdit: sec.id, prdDraft: { ...draft(VC.state, sec, el.dataset.key), title: sec.title, body: sec.body }, focus: el.tagName === "P" ? "prd-body" : "prd-title" });
  });
  const close = (s) => {
    s.prd = s.prd.filter((x) => !(x.fresh && x.id === s.ui.prdEdit));
    Object.assign(s.ui, { prdEdit: null, prdDraft: null });
  };
  VC.on("prd-cancel", () => close(VC.state));
  let added = 0;
  VC.on("prd-add", () => {
    const s = VC.state;
    if (!VC.may("build")) return;
    if (s.ui.prdEdit) close(s);
    const sec = { id: `added-${++added}`, title: "", stories: [], body: "", fresh: true };
    s.prd.push(sec);
    Object.assign(s.ui, { prdEdit: sec.id, prdDraft: { ...draft(s, sec), title: "", body: "" }, focus: "prd-title" });
  });
  VC.on("prd-save", (el) => {
    const s = VC.state;
    const sec = sectionOf(s, el.dataset.id);
    const d = s.ui.prdDraft;
    if (!VC.may("build") || stale(s, d, sec)) return;
    const title = d.title.trim();
    if (!title) { VC.toast("Give the section a title"); s.ui.focus = "prd-title"; return; }
    const body = d.body.trim();
    if (sameWording(d, sec)) {
      if (!d.key) return;
    } else {
      sec.was ??= sec.body;
      sec.version = (sec.version || 0) + 1;
      sec.stories.forEach((l) => { l[2] = SPEC_AHEAD.includes(markOf(l)) ? "both" : "prd"; });
    }
    if (d.key) linked(s, sec).find(({ spec, story }) => keyOf(spec, story) === d.key).link[2] = "ok";
    Object.assign(sec, { title, body });
    if (s.design.screen && sec.id === "overview" && s.design.versions.length) s.design.screen.panels[0].rows[0][0] = body || title;
    delete sec.fresh;
    Object.assign(s.ui, { prdEdit: null, prdDraft: null });
    VC.toast(prdAhead(sec).length ? `Saved. ${staleOf(prdAhead(sec).length)}` : "Saved");
  });

  VC.on("prd-start", (el) => {
    const s = VC.state;
    const sec = sectionOf(s, el.dataset.id);
    if (!VC.may("build")) return;
    if (VC.project().capPaused) { VC.toast(`${VC.pauseWord(VC.state, VC.project())}. Nothing new starts`); return; }
    const target = el.dataset.key;
    const prior = threadOf(s, sec, target);
    const title = target ? `Update ${storyOf(s, target).story.title}` : sec.stories.length ? `Update the story: ${sec.title}` : `Write the story: ${sec.title}`;
    const opening = sec.stories.length ? `Reading "${sec.title}" in the PRD and rewriting the rules it changes.` : `Writing a story and its rules from "${sec.title}" in the PRD.`;
    const t = VC.startThread(s, { title, branch: target ? undefined : `prd-${sec.id}`, summary: opening, messages: [{ from: "agent", text: opening }], prd: sec.id, prdTarget: target, prdVersion: sec.version || 0 });
    if (!t) return;
    retire(s, sec, prior);
    if (target) VC.go("chat/" + t.id);
    VC.toast("Sent to an agent");
  });

  const sentences = (text) => (text.match(/[^.?!]+[.?!]?/g) || []).map((x) => x.trim().replace(/[.?!]$/, "")).filter(Boolean);
  const STOP = new Set(["a", "an", "the", "and", "or", "of", "to", "by", "it", "is", "be", "can", "when", "its", "on", "in", "at", "for", "with", "as", "i", "so", "that", "my", "want"]);
  const wordsOf = (text) => new Set((text.toLowerCase().match(/[a-z]+/g) || []).filter((w) => !STOP.has(w)));
  const shared = (a, text) => [...wordsOf(text)].filter((w) => a.has(w)).length;
  const camel = (list) => list.map((w) => w[0].toUpperCase() + w.slice(1)).join("");
  const kindOf = (title) => (/\bcan\b/i.test(title) ? "sometimes" : "always");
  const quintOf = (st, title, kind) => {
    const [, v = "m", type = "Marina"] = ((st.rules.find((r) => r.kind === "always" && r.quint) || st.rules.find((r) => r.quint) || {}).quint || "").match(/\((\w+): (\w+)/) || [];
    const name = camel([...wordsOf(title)].slice(0, 3)) || "Rule";
    return `pure def ${kind}${name}(${v}: ${type}): bool =\n  ${name[0].toLowerCase()}${name.slice(1)}(${v})`;
  };
  const write = (s, sec, t) => {
    const first = sentences(sec.body)[0] || sec.title;
    const all = { rules: s.specs.flatMap((f) => f.stories.flatMap((x) => x.rules)) };
    const { diagram: drawn, ...st } = structuredClone(s.storyDrafts[sec.id] || { title: sec.title, as: "", rules: [{ title: first, kind: kindOf(first), state: "off", quint: quintOf(all, first, kindOf(first)) }] });
    st.rules.forEach((r) => Object.assign(r, { state: "off", thread: t.id }));
    st.thread = t.id;
    let spec = s.specs.find((f) => f.id === sec.id);
    if (!spec) { spec = { id: sec.id, path: `spec/${sec.id}/index.md`, title: sec.title, prd: [sec.id], stories: [], diagram: drawn }; s.specs.push(spec); }
    spec.stories.push(st);
    sec.stories.push([spec.id, st.title, "ok"]);
    return `Story written: ${st.title}, ${ui.plural(st.rules.length, "rule")}.`;
  };
  const rewrite = (s, sec, t) => {
    const said = sentences(sec.was || "");
    const fresh = sentences(sec.body).find((x) => !said.includes(x)) || sentences(sec.body).pop() || sec.title;
    const draft = (sec.drafts || []).find((d) => shared(wordsOf(d.title), fresh) * 2 > wordsOf(d.title).size);
    const { title, kind } = draft || { title: fresh, kind: kindOf(fresh) };
    const mine = wordsOf(fresh);
    const score = ({ story: st }) => shared(mine, [st.title, st.as, ...st.rules.map((r) => r.title)].join(" ")) + shared(mine, st.title);
    const ahead = linked(s, sec).filter(({ link, spec, story }) => PRD_AHEAD.includes(markOf(link)) && (!t.prdTarget || keyOf(spec, story) === t.prdTarget));
    if (t.prdTarget && !ahead.length) return "The story changed. Review the current version.";
    const best = (ahead.length ? ahead : linked(s, sec)).reduce((b, x) => (!b || score(x) > score(b) ? x : b), null);
    t.rewrote = ahead.map(({ link }) => link[1]);
    if (!best) return "Rules rewritten to match the PRD.";
    if (best.story.manual) return `Review the wording for ${best.story.title} against the updated section.`;
    if (!best.story.rules.some((r) => r.title === title)) best.story.rules.push({ title, kind, state: "off", thread: t.id, quint: quintOf(best.story, title, kind) });
    const others = ahead.filter((x) => x !== best).map(({ story: st }) => st.title);
    return `Rule added to ${best.story.title}: ${title}.${others.length ? ` Rewrote ${others.join(", ")}.` : ""}`;
  };
  VC.prdHandIn = (s, t) => {
    const sec = t.prd && sectionOf(s, t.prd);
    if (!sec || t.prdWritten) return;
    t.prdWritten = true;
    t.summary = sec.stories.length ? rewrite(s, sec, t) : write(s, sec, t);
    t.diff = [24, 6];
  };
  const allRules = (s) => s.specs.flatMap((f) => f.stories.flatMap((x) => x.rules));
  const mainRun = (s) => s.runs.find((r) => r.thread === "root" && r.state === "run");
  const reconcile = (s) => {
    const done = s.threads.filter((t) => t.prd && t.state === "done");
    done.forEach((t) => {
      const sec = sectionOf(s, t.prd);
      if (merged(t)) {
        if (sec && (sec.version || 0) <= (t.prdVersion || 0)) sec.stories.filter((l) => (t.rewrote || []).includes(l[1])).forEach((l) => { l[2] = markOf(l) === "both" ? "spec" : "ok"; });
        if (sec && !prdAhead(sec).length) delete sec.was;
        const run = mainRun(s);
        allRules(s).filter((r) => r.thread === t.id).forEach((r) => { delete r.thread; Object.assign(r, { state: "off", checking: run?.id ?? false }); });
        s.specs.forEach((f) => f.stories.forEach((st) => { if (st.thread === t.id) delete st.thread; }));
      } else {
        s.specs.forEach((f) => {
          f.stories.forEach((st) => { st.rules = st.rules.filter((r) => r.thread !== t.id); });
          const gone = f.stories.filter((st) => st.thread === t.id).map((st) => st.title);
          f.stories = f.stories.filter((st) => st.thread !== t.id);
          s.prd.forEach((p) => { p.stories = p.stories.filter(([id, title]) => id !== f.id || !gone.includes(title)); });
        });
        s.specs = s.specs.filter((f) => f.stories.length);
      }
      delete t.prd;
    });
    return done.length > 0;
  };
  const revision = (spec, story, r) => JSON.stringify([spec.id, story.title, story.version, r.title, r.quint]);
  VC.trackRules = (s, run, source) => {
    for (const spec of s.specs) for (const story of spec.stories) for (const r of story.rules) {
      if ((r.thread || story.thread || spec.thread) === source) (run.checkedRules ??= []).push(revision(spec, story, r));
    }
  };
  VC.finishRuleChecks = (s, run) => {
    if (!run.checkedRules?.length) return;
    const passed = (stage) => run.stages.some(([name, state]) => name === stage && state === "ok");
    const trace = s.runTraces[run.id];
    const broken = trace && run.stages.some(([name, state]) => ["model", "simulate", "replay"].includes(name) && state === "fail");
    const tested = passed("simulate");
    const proved = tested && passed("proof");
    const main = run.thread === "root";
    for (const spec of s.specs) spec.stories.forEach((story, at) => {
      const findings = [];
      for (const r of story.rules) {
        const thread = r.thread || story.thread || spec.thread;
        if (main ? thread || r.checking !== run.id : thread !== run.thread) continue;
        if (!run.checkedRules.includes(revision(spec, story, r))) continue;
        const held = proved && ["always", "step", "law"].includes(r.kind) ? "ok" : tested ? "sim" : null;
        const state = broken && trace.spec === spec.id && trace.rule === r.title ? "fail" : held;
        if (main) {
          r.checking = false;
          if (state) r.state = state;
        } else if (state) findings.push({ title: r.title, state, quint: r.quint });
      }
      if (findings.length) (run.ruleResults ??= []).push({ spec: { id: spec.id }, at, story: { title: story.title, rules: findings } });
    });
  };
  VC.tick((s) => {
    if (reconcile(s)) VC.render();
  }, { each: true });
  VC.on("prd-merge", (el) => {
    if (VC.state.repo.mirror.on) return;
    VC.act("merge-thread", { id: el.dataset.id });
    reconcile(VC.state);
  });

  const storyOf = (s, key) => {
    const [id, title] = String(key).split(/:(.*)/s);
    const spec = s.specs.find((f) => f.id === id);
    const st = spec && spec.stories.find((x) => x.title === title);
    return st && { spec, story: st };
  };
  const removed = (s, id) => s.prdRemoved?.find((sec) => sec.id === id);
  const orphans = (s, d) => loose(s).filter(({ spec, story }) => d.id
    ? removed(s, d.id)?.stories.some(([file, title]) => file === spec.id && title === story.title)
    : keyOf(spec, story) === d.key);
  const outdated = (s, d) => d.kind === "Story" ? stale(s, d, sectionOf(s, d.id))
    : d.project !== s.here || !!sectionOf(s, d.id) || d.version !== removed(s, d.id)?.version ||
      !orphans(s, d).some(({ spec, story }) => keyOf(spec, story) === d.key);
  const begin = (s, entry) => {
    if (!VC.may("build") || s.ui.prdEdit) return;
    Object.assign(s.ui, { prdEntry: entry, dialog: "prd-entry", focus: "prd-entry-title" });
  };
  VC.on("prd-story-edit", ({ dataset: { id, key } }) => {
    const s = VC.state;
    const sec = sectionOf(s, id);
    const st = key && storyOf(s, key)?.story;
    begin(s, { ...draft(s, sec, key), kind: "Story", section: sec.title, title: st?.title || "", body: st?.as || "" });
  });
  VC.on("prd-restore", ({ dataset: { id, key } }) => {
    const s = VC.state;
    begin(s, { id, key, project: s.here, version: removed(s, id)?.version, kind: "Section", title: "", body: "" });
  });
  const canSave = (s, d) => {
    if (!VC.may("build") || outdated(s, d) || !d.title.trim() || !d.body.trim()) return false;
    const st = d.kind === "Story" && d.key && storyOf(s, d.key)?.story;
    return !st || st.title !== d.title.trim() || st.as !== d.body.trim();
  };
  VC.dialog("prd-entry", {
    get title() {
      const d = VC.state.ui.prdEntry;
      return d.kind === "Section" ? "Write the section" : `${d.key ? "Edit" : "Write"} a story for “${d.section}”`;
    },
    render: (s) => {
      const d = s.ui.prdEntry;
      return `<form class="stack" data-submit="prd-entry-save">
        <label for="prd-entry-title">${d.kind} title</label>
        <input required maxlength="160" id="prd-entry-title" class="input" data-model="ui.prdEntry.title" data-model-live value="${esc(d.title)}">
        <label for="prd-entry-body">${d.kind} text</label>
        <textarea required maxlength="12000" id="prd-entry-body" class="textarea" rows="6" data-model="ui.prdEntry.body" data-model-live>${esc(d.body)}</textarea>
        ${outdated(s, d) ? staleMessage(d) : d.kind === "Story" && d.key && threadOf(s, sectionOf(s, d.id), d.key) ? '<p role="status">Saving this edit will prevent the open Chat thread from updating this story.</p>' : ""}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}
          <button type="submit" class="btn primary"${canSave(s, d) ? "" : " disabled"}>Save ${d.kind.toLowerCase()}</button>
        </div>
      </form>`;
    },
  });
  VC.on("prd-entry-save", () => {
    const s = VC.state;
    const d = s.ui.prdEntry;
    if (!canSave(s, d)) return;
    const title = d.title.trim(), body = d.body.trim();
    if (d.kind === "Section") {
      const id = d.id || `added-${++added}`;
      const stories = orphans(s, d).map(({ spec, story }) => {
        if (!spec.prd.includes(id)) spec.prd.push(id);
        return [spec.id, story.title, "prd"];
      });
      s.prdRemoved = (s.prdRemoved || []).filter((p) => p.id !== id);
      s.prd.push({ id, title, body, version: (d.version || 0) + 1, stories });
      s.ui.reveal = `prd-${id}`;
    } else {
      const sec = sectionOf(s, d.id);
      const current = d.key && storyOf(s, d.key);
      let spec = current?.spec || s.specs.find((f) => f.id === sec.id);
      if (!spec) {
        spec = { id: sec.id, title: sec.title, prd: [sec.id], stories: [] };
        s.specs.push(spec);
      }
      if (spec.stories.some((st) => st !== current?.story && st.title === title)) { VC.toast("Choose a different story title"); return; }
      if (current) {
        retire(s, sec, threadOf(s, sec, d.key));
        for (const p of [...s.prd, ...(s.prdRemoved || [])]) {
          for (const link of p.stories) if (link[0] === spec.id && link[1] === current.story.title) {
            link[1] = title;
            link[2] = PRD_AHEAD.includes(markOf(link)) ? "both" : "spec";
          }
        }
        Object.assign(current.story, { title, as: body, version: d.specVersion + 1, manual: true });
        current.story.rules.forEach((r) => Object.assign(r, { state: "off", checking: false }));
      } else {
        spec.stories.push({ title, as: body, version: 1, manual: true, rules: [] });
        sec.stories.push([spec.id, title, "ok"]);
      }
      s.ui.prdStory = title;
    }
    Object.assign(s.ui, { dialog: null, prdEntry: null });
    VC.toast(`Saved ${title}`);
  });
  const confirmRow = (button, act, data, what) => `<div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn(button, act, { kind: "destructive", data })}</div>`;
  const names = (list) => `<ul class="stack tight">${list.map((x) => `<li class="row">${ui.dot("off", "")}<span class="clip">${esc(x)}</span></li>`).join("")}</ul>`;

  VC.dialog("prd-remove-story", {
    get title() { const x = storyOf(VC.state, VC.state.ui.dialogArg); return x ? x.story.title : "Story"; },
    render: (s) => {
      const x = storyOf(s, s.ui.dialogArg);
      if (!x) return "";
      const sections = s.prd.filter((p) => p.stories.some(([id, title]) => id === x.spec.id && title === x.story.title));
      return `<div class="stack loose">${sections.length ? `<div class="stack"><p>Also removed from these PRD sections</p>${names(sections.map((p) => p.title))}</div>` : `<p>The story and its rules are removed.</p>`}
        ${confirmRow("Remove story", "prd-remove-story", { key: s.ui.dialogArg }, `Remove ${x.story.title}`)}</div>`;
    },
  });
  VC.on("prd-remove-story", (el) => {
    const s = VC.state;
    const x = storyOf(s, el.dataset.key);
    if (!x) return;
    x.spec.stories.splice(x.spec.stories.indexOf(x.story), 1);
    [...s.prd, ...(s.prdRemoved || [])].forEach((p) => {
      p.stories = p.stories.filter(([id, title]) => id !== x.spec.id || title !== x.story.title);
    });
    if (!x.spec.stories.length) s.specs.splice(s.specs.indexOf(x.spec), 1);
    s.ui.dialog = null;
    VC.toast(`Removed ${x.story.title}`);
  });

  VC.dialog("prd-remove", {
    get title() { const sec = sectionOf(VC.state, VC.state.ui.dialogArg); return sec ? sec.title || "New section" : "Section"; },
    render: (s) => {
      const sec = sectionOf(s, s.ui.dialogArg);
      if (!sec) return "";
      const left = linked(s, sec);
      return `<div class="stack loose">${left.length ? `<div class="stack"><p>These stories will have no PRD section</p>${names(left.map(({ story: st }) => st.title))}</div>` : "<p>The section is removed from the PRD.</p>"}
        <div class="row end">${ui.btn("Cancel", "close-dialog", { kind: "ghost" })}${ui.btn("Remove section", "prd-remove", { kind: "destructive", data: { id: sec.id } })}</div></div>`;
    },
  });
  VC.on("prd-remove", (el) => {
    const s = VC.state;
    const sec = sectionOf(s, el.dataset.id);
    s.prd.splice(s.prd.indexOf(sec), 1);
    if (sec.stories.length) (s.prdRemoved ||= []).push(sec);
    s.specs.forEach((f) => { f.prd = f.prd.filter((id) => id !== sec.id); });
    Object.assign(s.ui, { prdEdit: null, prdDraft: null, dialog: null });
    VC.toast(`Removed ${sec.title || "section"}`);
  });
})();
