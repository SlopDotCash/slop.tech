(() => {
  const { ui, esc } = VC;

  Object.assign(VC_SEED.ui, { reviewDrop: null, reviewReply: "", reviewNameDraft: "", reviewEmailDraft: "", reviewAsk: null, reviewSince: null, reviewEmailAsk: false });

  VC.css(`
.design-grid { display: grid; gap: 2rem; grid-template-columns: minmax(0, 1fr) 21rem; align-items: start; }
@media (max-width: 64rem) { .design-grid { grid-template-columns: minmax(0, 1fr); gap: 1.5rem; } }
.design-frame { container-type: inline-size; aspect-ratio: 16 / 10; border: 1px solid var(--border); }
.design-frame .pin { padding: 0; cursor: pointer; z-index: 1; }
.design-frame .pin[aria-current="true"] { outline: 2px solid var(--foreground); outline-offset: 2px; }
.design-changed { outline: 0.15em dashed var(--ok); outline-offset: 0.25em; background: color-mix(in oklch, var(--ok) 10%, var(--card)); }
.design-n { position: static; margin: 0; box-shadow: none; flex: none; display: inline-block; }
.design-side { display: flex; flex-direction: column; gap: 1.5rem; min-width: 0; }
.design-review { display: flex; flex-direction: column; gap: 1rem; }
.design-review hr { border: 0; border-top: 1px solid var(--border); margin: 0; }
.design-vmenu { display: inline-flex; align-items: center; gap: 0.25rem; padding: 0.25rem 0.375rem; margin-left: -0.375rem; border-radius: calc(var(--radius) - 2px); font: 600 1rem/1.2 var(--mono); }
.design-vmenu:hover { background: var(--muted); }
.design-url { font-size: 0.75rem; color: var(--muted-foreground); }
.design-c { display: flex; flex-direction: column; gap: 0.5rem; }
.design-c[aria-current="true"] { border-color: var(--brand); box-shadow: 0 0 0 1px var(--brand); }
.design-c-head { display: flex; align-items: center; gap: 0.5rem; width: 100%; min-width: 0; padding: 0; border: 0; background: none; text-align: left; color: inherit; }
.design-c .reply { display: flex; gap: 0.5rem; align-items: flex-start; font-size: 0.8125rem; }
.design-c-acts { display: flex; flex-wrap: wrap; gap: 0.5rem; padding-top: 0.25rem; }
.design-group { display: flex; flex-direction: column; gap: 0.75rem; }
.design-viewing { display: flex; align-items: center; gap: 0.5rem; font-size: 0.8125rem; }
.design-empty { display: grid; place-items: center; border-style: dashed; background: none; }
.design-hm { position: absolute; inset: 0; display: flex; flex-direction: column; overflow: hidden; background: var(--background); font-size: 1.6cqw; line-height: 1.3; }
.design-hm * { min-width: 0; }
.design-hm b { font-weight: 600; }
.design-hm .q { color: var(--muted-foreground); }
.design-hm .n { font-family: var(--mono); font-variant-numeric: tabular-nums; }
.design-hm .g { flex: 1 1 0; min-height: 0; }
.design-hm-bar { flex: none; display: flex; align-items: center; gap: 1.4em; height: 3.4em; padding: 0 1.6em; background: var(--card); border-bottom: 1px solid var(--border); }
.design-hm-body { flex: 1; min-height: 0; display: flex; flex-direction: column; gap: 1em; padding: 1.2em 1.6em 1.6em; }
.design-hm-head { flex: none; display: flex; align-items: center; gap: 2em; height: 2.4em; }
.design-hm-head .h { font-size: 1.5em; letter-spacing: -0.01em; }
.design-hm-stat { display: flex; align-items: baseline; gap: 0.4em; }
.design-hm-stat b { font: 500 1.7em/1 var(--mono); }
.design-hm-btn { margin-left: auto; display: flex; align-items: center; gap: 0.4em; padding: 0.4em 0.9em; border: 1px solid var(--input); border-radius: 0.4em; background: var(--card); font-weight: 500; }
.design-hm-cols { flex: 1; min-height: 0; display: grid; gap: 1.2em; }
.design-hm-col { display: flex; flex-direction: column; gap: 1.2em; min-height: 0; }
.design-hm-row { flex: none; display: flex; gap: 1.2em; height: 12.8em; }
.design-hm-panel { position: relative; display: flex; flex-direction: column; gap: 0.5em; min-height: 0; padding: 0.8em 1em; background: var(--card); border: 1px solid var(--border); border-radius: 0.5em; overflow: hidden; }
.design-hm-list > div { display: flex; align-items: center; gap: 0.8em; padding: 0.42em 0; border-top: 1px solid var(--border); white-space: nowrap; }
.design-hm-dep { width: 0.6em; height: 0.6em; border-radius: 50%; background: var(--ok); flex: none; }
.design-hm-dep.due { background: var(--warn); }
.design-hm-cal { flex: 1; min-height: 0; display: grid; font-size: 0.85em; }
.design-hm-cal > * { overflow: hidden; white-space: nowrap; }
.design-hm-cal .day { padding: 0.1em 0.3em 0.3em; color: var(--muted-foreground); }
.design-hm-cal .today { background: var(--accent); border-radius: 0.3em; }
.design-hm-cal .line { grid-column: 1 / -1; align-self: start; border-top: 1px solid var(--border); }
.design-hm-cal .berth { grid-column: 1; align-self: center; font-family: var(--mono); color: var(--muted-foreground); }
.design-hm-cal .stay { align-self: center; margin: 0 0.15em; padding: 0.2em 0.5em; border-radius: 0.3em; background: color-mix(in oklch, var(--foreground) 13%, var(--card)); text-overflow: ellipsis; }
.design-hm-cal .stay.due { box-shadow: inset 0 0 0 0.12em var(--warn); }
.design-hm-tide { color: var(--brand); width: 100%; flex: 1; min-height: 0; }
.design-hm-paper { flex: 1; min-height: 0; margin-inline: auto; fill: var(--background); stroke: var(--input); }
.design-hm-list .g { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.design-hm-meter { flex: none; height: 0.7em; border-radius: 1em; background: var(--muted); overflow: hidden; }
.design-hm-meter > i { display: block; height: 100%; background: var(--ok); }
.design-sk-phones { flex: 1; min-height: 0; display: flex; justify-content: center; gap: 3em; padding: 2.4em 2em; }
.design-sk-phone { flex: 0 1 16em; display: flex; flex-direction: column; gap: 0.8em; padding: 1.4em 1.1em; background: var(--card); border: 1px solid var(--border); border-radius: 2.2em; overflow: hidden; }
@media (max-width: 767px) {
  .design-frame { aspect-ratio: auto; container-type: normal; }
  .design-frame .pin { width: 1.75rem; height: 1.75rem; margin: -1.75rem 0 0 0; line-height: 1.75rem; font-size: 0.75rem; }
  .design-hm { position: relative; inset: auto; font-size: 0.8125rem; }
  .design-hm-bar { height: 3em; gap: 1em; padding: 0 1em; }
  .design-hm-bar > .q { display: none; }
  .design-hm-body { padding: 1em; }
  .design-hm-head { flex-wrap: wrap; height: auto; gap: 0.5em 1.25em; }
  .design-hm-cols, .design-hm-row { display: flex; flex-direction: column; height: auto; }
  .design-hm-panel.g { flex: none; }
  .design-hm-panel:has(.design-hm-cal) { overflow-x: auto; }
  .design-hm-cal { flex: none; width: calc(3.6em + var(--days) * 4.6em); grid-auto-rows: 1.9em; }
  .design-hm-tide { flex: none; height: 5em; }
  .design-hm-paper { flex: none; height: 7em; }
  .design-sk-phones { flex-direction: column; padding: 1em; gap: 1em; }
  .design-sk-phone { flex: none; border-radius: 1.25em; }
}
.on-touch { display: none; }
@media (hover: none) { .on-touch { display: inline; } .on-hover { display: none; } }
.design-sk-badge { margin-left: auto; padding: 0 0.6em; border-radius: 1em; background: var(--warn); color: var(--card); font: 500 0.9em/1.5 var(--mono); }
`);

  const WEEK = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const dayOf = (d) => {
    const at = new Date(2026, 11, VC_SEED.billing.day - 1 + d);
    return `${WEEK[at.getDay()]} ${at.getDate()}`;
  };
  const BERTHS = ["A-01", "A-03", "A-06", "B-02", "B-07", "C-14", "C-02", "C-09", "D-04", "D-11"];
  const STAYS = [
    [0, 0, 1, "Marlin", true], [0, 3, 3, "Tern", true], [0, 8, 4, "Auk", true],
    [1, 1, 3, "Sea Otter", false], [1, 6, 5, "Skua", true],
    [2, 1, 2, "Nordlys", false], [2, 4, 3, "Gannet", true], [2, 9, 4, "Fulmar", true],
    [3, 0, 1, "Petrel", true], [3, 2, 3, "Osprey", true], [3, 7, 6, "Shearwater", true],
    [4, 1, 4, "Wren", true], [4, 7, 3, "Plover", true],
    [5, 1, 2, "Kittiwake", true], [5, 5, 2, "Dunlin", true], [5, 10, 3, "Heron", true],
    [6, 1, 3, "Halcyon", true], [6, 6, 6, "Grebe", true],
    [7, 0, 1, "Saltwind", true], [7, 3, 5, "Curlew", true], [7, 11, 3, "Teal", true],
    [8, 0, 4, "Avocet", true], [8, 5, 7, "Godwit", true],
    [9, 2, 2, "Merlin", true], [9, 5, 4, "Scoter", true], [9, 12, 2, "Brant", true],
  ];
  const ARRIVALS = [
    [9.5, "09:30", "Kittiwake", 32, "C-14", 4800, true],
    [10.25, "10:15", "Sea Otter", 41, "A-03", 5800, false],
    [11.67, "11:40", "Wren", 24, "B-07", 3600, true],
    [13.08, "13:05", "Nordlys", 38, "A-06", 5200, false],
    [16.33, "16:20", "Halcyon", 29, "C-02", 4400, true],
  ];
  const DEPARTURES = [["08:00", "Petrel", "B-02"], ["11:00", "Marlin", "A-01"], ["12:00", "Saltwind", "C-09"]];
  const tide = (hour) => 1.4 + Math.cos(((hour - 10.7) / 12.42) * 2 * Math.PI);
  const clock = (hour) => `${String(Math.floor(hour) % 24).padStart(2, "0")}:${String(Math.round((hour % 1) * 60)).padStart(2, "0")}`;
  const highWater = (hour) => clock(10.7 + Math.ceil((hour - 10.7) / 12.42) * 12.42);
  const em = (name, size) => ui.icon(name).replace(/width="\d+" height="\d+"/, `width="${size}em" height="${size}em"`);

  let marks = { put: () => "", hit: () => false };
  const box = (name, cls, inner) => `<div class="design-hm-panel${cls}${marks.hit(name) ? " design-changed" : ""}" data-panel="${name}">${inner}${marks.put(name)}</div>`;
  const calendar = (rows, days, word, deposits) => box("calendar", " g", `<b>${word} calendar</b>
    <div class="design-hm-cal" style="--days:${days};grid-template-columns:3.6em repeat(${days},1fr);grid-template-rows:auto repeat(${rows},1fr)">
      <i class="today" style="grid-column:3;grid-row:1/-1"></i>
      ${Array.from({ length: days }, (_, d) => `<span class="day" style="grid-column:${d + 2};grid-row:1">${dayOf(d)}</span>`).join("")}
      ${BERTHS.slice(0, rows).map((b, r) => `<span class="line" style="grid-row:${r + 2}"></span><span class="berth" style="grid-row:${r + 2}">${b}</span>`).join("")}
      ${STAYS.filter(([r, a]) => r < rows && a < days).map(([r, a, n, boat, paid]) => `<span class="stay${deposits && !paid ? " due" : ""}" style="grid-row:${r + 2};grid-column:${a + 2}/span ${Math.min(n, days - a)}">${boat}</span>`).join("")}
    </div>`);

  const arrive = (list, tides) => box("arrivals", "", `<b>Arrivals</b><div class="design-hm-list">${list.map(([hour, at, boat, feet, berth, , paid]) =>
    `<div><span class="n q">${at}</span><span class="g"><b>${boat}</b> <span class="q">${feet} ft</span></span><span class="n">${berth}</span><span class="n q">${tide(hour).toFixed(1)} m</span>${tides ? `<span class="n q">HW ${highWater(hour)}</span>` : ""}<i class="design-hm-dep${paid ? "" : " due"}"></i></div>`).join("")}</div>`);

  const depart = () => box("departures", "", `<b>Departures</b><div class="design-hm-list">${DEPARTURES.map(([at, boat, berth]) =>
    `<div><span class="n q">${at}</span><b class="g">${boat}</b><span class="n">${berth}</span></div>`).join("")}</div>`);

  const deposits = () => box("deposits", " g", `<b>Deposits</b><div class="design-hm-list">${ARRIVALS.map(([, , boat, , , cents, paid]) =>
    `<div><span class="g">${boat}</span>${ui.money(cents)}<i class="design-hm-dep${paid ? "" : " due"}"></i></div>`).join("")}</div>`);

  const tidePanel = (() => {
    const x = (h) => (h / 24) * 240;
    const y = (h) => 62 - ((tide(h) - 0.4) / 2) * 52;
    const pts = Array.from({ length: 49 }, (_, i) => `${x(i / 2).toFixed(1)},${y(i / 2).toFixed(1)}`).join(" ");
    return () => box("tide", " g", `<span style="display:flex;justify-content:space-between"><b>Tide</b><span class="q n">2.4 m 10:42</span></span>
      <svg class="design-hm-tide" viewBox="0 0 240 70" preserveAspectRatio="none"><polygon points="0,70 ${pts} 240,70" fill="currentColor" opacity="0.12"/><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="1.5" vector-effect="non-scaling-stroke"/>${ARRIVALS.map(([h]) => `<line x1="${x(h).toFixed(1)}" x2="${x(h).toFixed(1)}" y1="${y(h).toFixed(1)}" y2="70" stroke="currentColor" vector-effect="non-scaling-stroke"/>`).join("")}</svg>`);
  })();

  const printPanel = () => box("print", " g", `<b>Print view</b>
    <svg class="design-hm-paper" viewBox="0 0 110 80"><rect x="0.5" y="0.5" width="109" height="79" rx="2"/><path d="M10 12h34M10 24h90M10 31h90M10 38h90M10 45h62M10 57h90M10 64h90M10 71h48"/></svg>`);

  const head = `<div class="design-hm-head"><b class="h">Daily report</b><span class="q">${dayOf(1)} ${VC_SEED.billing.month.slice(0, 3)}</span>
    <span class="design-hm-stat"><b>${ARRIVALS.length}</b><span class="q">arrivals</span></span><span class="design-hm-stat"><b>${DEPARTURES.length}</b><span class="q">departures</span></span><span class="design-hm-stat"><b>${ARRIVALS.filter((a) => !a[6]).length}</b><span class="q">unpaid</span></span>
    <span class="design-hm-btn">${em("doc", 1.1)}Print</span></div>`;

  const harbor = (version, overlay) => {
    const fixes = VC.state.design.versions.filter((v) => v.n <= version).flatMap((v) => v.fixes);
    const word = fixes.includes(2) ? "Slip" : "Berth";
    const arrivals = fixes.includes(1) ? [...ARRIVALS].sort((a, b) => a[6] - b[6]) : ARRIVALS;
    const list = arrive(arrivals, fixes.includes(4));
    const cal = (rows, days, deposits) => calendar(rows, days, word, deposits);
    const two = (left, right, columns = "1fr 1fr") => `<div class="design-hm-cols" style="grid-template-columns:${columns}">${left}${right}</div>`;
    const body = version >= 4
      ? `${head}${two(`<div class="design-hm-col">${list}${depart()}</div>`, `<div class="design-hm-col">${cal(6, 7, true)}<div class="design-hm-row">${tidePanel()}${printPanel()}</div></div>`)}`
      : version === 3
        ? two(`<div class="design-hm-col">${list}${deposits()}</div>`, `<div class="design-hm-col">${cal(6, 7, true)}<div class="design-hm-row">${tidePanel()}</div></div>`)
        : version === 2
          ? two(cal(10, 10, true), deposits(), "2.6fr 1fr")
          : cal(10, 14, false);
    return `<div class="canvas design-frame"><div class="design-hm" role="img" aria-label="Harbor Booking prototype, version ${version}">
      <div class="design-hm-bar">${em("ship", 1.3)}<b>Harbor Booking</b><b>Today</b><span class="q">Calendar</span><span class="q">Boaters</span><span class="q" style="margin-left:auto">Port of Astoria</span></div>
      <div class="design-hm-body">${body}</div></div>${overlay}</div>`;
  };

  const sketch = (s, version, overlay) => {
    const p = VC.project();
    const sc = s.design.screen;
    const shown = sc.panels.slice(0, Math.min(sc.panels.length, version + 1));
    const panel = (x) => box(esc(x.title.toLowerCase()), " g", `${x.badge ? `<span style="display:flex;align-items:center"><b>${esc(x.title)}</b><span class="design-sk-badge">${x.badge}</span></span>` : `<b>${esc(x.title)}</b>`}
      <div class="design-hm-list">${x.rows.map(([what, value]) => `<div><span class="g">${esc(what)}</span><span class="q n">${esc(value)}</span></div>`).join("")}</div>`);
    const body = sc.phone
      ? `<div class="design-sk-phones">${shown.map((x) => `<div class="design-sk-phone"><b>${esc(p.name)}</b>${panel(x)}</div>`).join("")}</div>`
      : `<div class="design-hm-bar">${em("globe", 1.3)}${sc.nav.map((n, i) => (i ? `<span class="q">${esc(n)}</span>` : `<b>${esc(n)}</b>`)).join("")}</div>
        <div class="design-hm-body"><div class="design-hm-cols" style="grid-template-columns:repeat(${shown.length},1fr)">${shown.map(panel).join("")}</div></div>`;
    return `<div class="canvas design-frame"><div class="design-hm" role="img" aria-label="${esc(p.name)} prototype, version ${version}">${body}</div>${overlay}</div>`;
  };
  const INVOICES = [["Sea Otter", "A-03", 41200, false], ["Kittiwake", "C-14", 38000, true], ["Wren", "B-07", 29500, true], ["Nordlys", "A-06", 40400, false], ["Halcyon", "C-02", 33800, true], ["Tern", "A-01", 27600, true], ["Gannet", "B-02", 31200, true], ["Petrel", "D-04", 30100, true]];
  const PAID = [61, 74];
  const REFUNDS = [["Tern", 3800], ["Plover", 2400]];
  const ledger = (version, overlay = "") => {
    const refunds = version >= 2;
    const pdf = version >= 3;
    const invoices = box("invoices", " g", `<b>December invoices</b><div class="design-hm-list">${INVOICES.map(([boat, slip, cents, paid]) => {
      const back = refunds && REFUNDS.find(([b]) => b === boat);
      return `<div><i class="design-hm-dep${paid ? "" : " due"}"></i><b class="g">${boat}</b><span class="n q">${slip}</span>${back ? `<span class="n q">${ui.usd(-back[1])}</span>` : ""}<span class="n">${ui.usd(cents)}</span></div>`;
    }).join("")}</div>`);
    const paid = box("paid", "", `<span style="display:flex;justify-content:space-between"><b>Paid</b><span class="n">${PAID[0]} of ${PAID[1]}</span></span><span class="design-hm-meter"><i style="width:${((PAID[0] / PAID[1]) * 100).toFixed(1)}%"></i></span>`);
    const back = box("refunds", " g", `<b>Refunds</b><div class="design-hm-list">${REFUNDS.map(([boat, cents]) => `<div><span class="g">${boat}</span><span class="n">${ui.usd(cents)}</span></div>`).join("")}</div>`);
    const statement = box("statement", " g", `<span style="display:flex;justify-content:space-between"><b>Statement</b><span class="q n">Sea Otter</span></span>
      <svg class="design-hm-paper" viewBox="0 0 80 100" style="width:100%"><rect x="0.5" y="0.5" width="79" height="99" rx="2"/><path d="M8 12h30M8 26h64M8 33h64M8 40h40M8 54h64M8 61h52M8 75h64M50 88h22"/></svg>`);
    const head = `<div class="design-hm-head"><b class="h">Invoices</b><span class="design-hm-stat"><b>${PAID[1]}</b><span class="q">invoices</span></span><span class="design-hm-stat"><b>${PAID[1] - PAID[0]}</b><span class="q">unpaid</span></span>${pdf ? `<span class="design-hm-btn">${em("download", 1.1)}PDF</span>` : ""}</div>`;
    const cols = pdf ? "1.6fr 1fr 1fr" : refunds ? "1.6fr 1fr" : "1fr";
    return `<div class="canvas design-frame"><div class="design-hm" role="img" aria-label="Ledgerline prototype, version ${version}">
      <div class="design-hm-bar">${em("receipt", 1.3)}<b>Ledgerline</b><b>Invoices</b><span class="q">Boaters</span><span class="q">Statements</span><span class="q" style="margin-left:auto">Tidewater</span></div>
      <div class="design-hm-body">${head}<div class="design-hm-cols" style="grid-template-columns:${cols}">${invoices}${refunds ? `<div class="design-hm-col">${paid}${back}</div>` : ""}${pdf ? statement : ""}</div></div></div>${overlay}</div>`;
  };
  VC.mock = (s, version, overlay = "", put = () => "") => {
    const fixed = s.design.comments.filter((c) => c.fixedIn === version);
    marks = { put, hit: (name) => fixed.some((c) => c.panel === name) };
    const html = s.design.canvas === "harbor" ? harbor(version, overlay) : s.design.canvas === "ledgerline" ? ledger(version, overlay) : sketch(s, version, overlay);
    marks = { put: () => "", hit: () => false };
    return html;
  };
  VC.pinAt = (frame, x, y) => {
    const near = (r) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom));
    const panel = [...frame.querySelectorAll("[data-panel]")].map((el) => [el, el.getBoundingClientRect()]).sort((a, b) => near(a[1]) - near(b[1]))[0];
    if (!panel) return null;
    const [el, r] = panel;
    const pct = (v, lo, size) => Math.round((Math.min(Math.max(v - lo, 12), size - 12) / size) * 1000) / 10;
    return { panel: el.dataset.panel, x: pct(x, r.left, r.width), y: pct(y, r.top, r.height) };
  };


  const VERDICT = { approved: ["ok", "Approved"], changes: ["wait", "Changes wanted"], open: ["off", "Waiting for review"], none: ["off", "Waiting for review"] };
  const THREAD = { working: ["run", "With an agent"], waiting: ["wait", "The agent has a question"], review: ["wait", "Fix ready for review"] };
  const MINE = { approved: ["ok", "approved"], changes: ["wait", "asked for changes"] };

  const commentsOn = (s, n) => s.design.comments.filter((c) => c.v === n);
  const stateOf = (s, n) => {
    const v = s.design.versions.find((x) => x.n === n);
    if (v.outcome) return v.outcome;
    const given = s.design.reviewers.filter((r) => r.verdict);
    if (given.some((r) => r.verdict === "changes")) return "changes";
    if (commentsOn(s, n).some((c) => c.state !== "resolved")) return "open";
    return given.length ? "approved" : "none";
  };
  const seen = (s, r) => r.seenV ?? Math.max(0, ...s.design.versions.filter((v) => v.minutesAgo >= r.lastSeenMin).map((v) => v.n));
  const threadOf = (s, c) => c.thread && s.threads.find((x) => x.id === c.thread);
  const merged = (t) => t.state === "done" && /^Merged/.test(t.summary);

  const pins = (s, n, panel) => commentsOn(s, n).filter((c) => c.panel === panel).map((c) => `<button type="button" class="pin${c.state === "resolved" ? " done" : ""}" style="left:clamp(4px, ${c.x}%, calc(100% - 1.75rem - 4px));top:clamp(calc(1.75rem + 4px), ${c.y}%, calc(100% - 4px))" data-act="design-pin" data-n="${c.n}" aria-current="${s.ui.pin === c.n}" aria-label="Comment ${c.n}, ${esc(c.by)}">${c.n}</button>`).join("");
  const comment = (s, c, foot = "", client = false) => {
    const on = s.ui.pin === c.n;
    const t = c.state === "sent" && threadOf(s, c);
    const mark = !t ? "" : client ? `<span class="row tight small quiet nowrap">${ui.dot("run", "Being changed")}<span>Being changed</span></span>` : THREAD[t.state] ? ui.dot(...THREAD[t.state]) : "";
    return `<li class="card design-c" id="comment-${c.n}" aria-current="${on}">
      <button type="button" class="design-c-head" data-act="design-pin" data-n="${c.n}" aria-expanded="${on}"><span class="pin design-n${c.state === "resolved" ? " done" : ""}" aria-hidden="true">${c.n}</span><strong class="clip grow">${esc(c.by)}</strong>
        ${c.state === "resolved" ? "" : `<span class="quiet small num">${ui.ago(c.minutesAgo)}</span>`}${mark}</button>
      <p${c.state === "resolved" ? ' class="quiet"' : ""}>${esc(c.text)}</p>
      ${c.replies.map((r) => `<div class="reply">${ui.avatar(r.by)}<p class="grow">${esc(r.text)}</p></div>`).join("")}
      ${on ? foot : ""}</li>`;
  };
  const groups = (s, list, foot, { agent = true } = {}) => {
    const open = list.filter((c) => c.state === "open" || (!agent && c.state === "sent"));
    const sent = agent ? list.filter((c) => c.state === "sent") : [];
    const done = list.filter((c) => c.state === "resolved");
    const ul = (items) => `<ul class="design-group" aria-label="Comments">${items.map((c) => comment(s, c, foot(c), !agent)).join("")}</ul>`;
    return `${open.length ? ul(open) : ""}
      ${sent.length ? `<div class="design-group"><span class="field-label">With an agent</span>${ul(sent)}</div>` : ""}
      ${done.length ? ui.disclosure(`resolved-${s.here}`, `Resolved (${done.length})`, ul(done), { open: done.some((c) => c.n === s.ui.pin) || undefined }) : ""}`;
  };
  const spine = (s) => {
    const p = s.projects.find((x) => x.id === s.here);
    if (!p || !s.design.versions.length) return;
    const n = s.design.versions[0].n;
    const open = commentsOn(s, n).filter((c) => c.state === "open").length;
    const state = stateOf(s, n);
    p.spine.design = state === "approved" ? ["ok", "approved"] : open ? ["wait", `${ui.plural(open, "open comment")}`] : state === "changes" ? ["wait", "changes wanted"] : ["off", "waiting for review"];
  };
  VC.review = { commentsOn, pins, comment, groups, spine, seen, MINE };

  const gist = (text) => text.split(/(?<=[.?!])\s/)[0].replace(/\.$/, "");

  const actions = (s, c) => {
    if (!VC.may("build") || c.state === "resolved") return "";
    const story = 'spec/review/index.md, "Story: Comment and approve as a client"';
    const t = threadOf(s, c);
    if (c.state === "open") {
      const send = c.v === s.design.versions[0].n ? ui.btn("Send to an agent", "design-send", { kind: "primary", size: "sm", icon: "send", data: { n: c.n, version: c.v, story, quint: "sendToAgent" } }) : "";
      return `<div class="design-c-acts">${send}${ui.btn("No change needed", "design-no-change", { kind: "ghost", size: "sm", data: { n: c.n } })}</div>`;
    }
    if (!t) return "";
    const open = ui.btn("Open thread", null, { go: `chat/${t.id}`, kind: "ghost", size: "sm", data: { story } });
    return `<div class="design-c-acts">${t.state === "review" && (s.runs.find((x) => x.thread === t.id) || {}).state !== "run" ? VC.mergeButton(s, t, "primary", "sm") : ""}${open}</div>`;
  };

  const shareStory = 'spec/review/index.md, "Story: Share a prototype with a client"';
  const targetOf = (s, v) => ({ thread: v.thread || "root", revision: v.revision || `${s.here}-v${v.n}` });
  const selected = (s) => {
    const { query: params } = VC.route();
    if (["thread", "revision", "view"].some((name) => params.getAll(name).length > 1)) return;
    if (params.has("view") && params.get("view") !== "review") return;
    const versions = s.design.versions;
    if (!params.has("thread") && !params.has("revision")) return versions[0];
    const matches = versions.filter((v) => {
      const { thread, revision } = targetOf(s, v);
      return (!params.has("thread") || params.get("thread") === thread) &&
        (!params.has("revision") || params.get("revision") === revision) &&
        (thread === "root" || s.threads.some((t) => t.id === thread));
    });
    if (matches.length === 1 && (!s.design.share.on || matches[0] === versions[0])) return matches[0];
  };
  VC.review.available = (s, change) => s.design.versions.some((v) => {
    const { thread, revision } = targetOf(s, v);
    return v.n === change.version && thread === change.thread && revision === change.revision;
  });
  const versionMenu = (s, v) => s.design.share.on ? `<strong>v${v.n}</strong>` : ui.menu("design-version", {
    kind: "plain design-vmenu", align: "left", label: `Version ${v.n}, pick a version`,
    button: `v${v.n}${ui.icon("down", 14)}`,
    items: s.design.versions.map((x) => ({ label: `v${x.n} · ${ui.ago(x.minutesAgo)} · ${x.note}`, act: "design-version", data: { n: x.n }, current: x === v })),
  });

  const EXPIRES = [["never", "Never"], ["7", "7 days"], ["30", "30 days"]];
  const endsOn = (sh) => new Date(2026, 11, sh.endsDay).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  const review = (s, v) => {
    const d = s.design;
    const sh = d.share;
    const newest = v === d.versions[0];
    const state = stateOf(s, v.n);
    const yes = d.reviewers.filter((r) => r.verdict === "approved").length;
    const unresolved = commentsOn(s, v.n).filter((c) => c.state !== "resolved").length;
    const [tone, word] = state === "open" ? ["wait", yes && newest ? `Approved · ${ui.plural(unresolved, "comment")} unresolved` : ui.plural(unresolved, "open comment")] : VERDICT[state];
    const verdict = (r) => (MINE[r.verdict] ? `<span class="row tight small nowrap">${ui.dot(...MINE[r.verdict])}<span>${MINE[r.verdict][1]}</span></span>` : seen(s, r) < v.n ? `<span class="small quiet nowrap">hasn't seen v${v.n}</span>` : "");
    const reviewers = newest ? d.reviewers.map((r) => `<div class="row">${ui.avatar(r.name)}<span class="clip grow">${esc(r.name)}</span>${verdict(r)}</div>`).join("") : "";
    return `<section class="card design-review" aria-label="Review" data-story="${esc(shareStory)}">
      <div class="row between">${versionMenu(s, v)}<span class="row small">${ui.dot(tone, word)}<span>${word}</span></span></div>
      ${sh.on && d.versions.length > 1 && VC.may("build") ? '<span class="small quiet">Turn off the client link to choose another version.</span>' : ""}
      ${reviewers ? `<div class="stack">${reviewers}</div>` : ""}
      <hr>
      ${!newest ? '<p class="quiet small">Only the current version can be shared.</p>' : `<div class="stack">
        <div class="row">${VC.may("build") ? `<label class="grow" for="design-share">Client link</label>` : `<span class="grow">Client link</span>`}${VC.may("build") ? `<input type="checkbox" class="switch" id="design-share" data-story="${esc(shareStory)}" data-quint="${sh.on ? "stopSharing" : "share"}" data-act="design-share"${sh.on ? " checked" : ""}>` : `<span class="small quiet">${sh.on ? "On" : "Off"}</span>`}</div>
        ${sh.on ? (VC.review.protected(sh) ? '<span class="small quiet">Password required</span>' : "") : VC.may("build") ? `<label class="field"><span>Password (optional)</span><input id="share-password" class="input" type="password" autocomplete="new-password" maxlength="128" aria-describedby="share-access" data-scope="${esc(JSON.stringify([s.me.email, s.org.slug, s.here, v.n, sh.url]))}"></label><span class="small quiet" id="share-access">Use at least 12 characters. Send the password separately.</span>` : ""}
        ${sh.on ? `<span class="clip mono design-url" title="https://${esc(sh.url)}">${esc(sh.url)}</span>
          ${sh.expired ? `<span class="row tight small">${ui.dot("fail", "expired")}<span>Expired ${endsOn(sh)} · choose an expiry to renew it</span></span>` : `<div class="row">${ui.btn("Copy link", "copy", { size: "sm", icon: "copy", data: { text: `https://${sh.url}` } })}${VC.may("build") ? `<a class="small" href="#review" data-act="design-preview">Preview</a>` : ""}</div>`}` : ""}
        ${ui.disclosure(`design-link-${s.here}`, "Link settings", `<div class="stack tight"><div class="row between"><span class="field-label">Link expires</span><span class="small quiet num">${ui.plural(sh.views, "view")}</span></div>
          ${VC.may("build") ? `<div class="seg" role="group" aria-label="Link expires">${EXPIRES.map(([value, label]) => `<button type="button" data-act="design-expires" data-value="${value}" aria-pressed="${!sh.expired && sh.expires === value}">${label}</button>`).join("")}</div>` : sh.endsDay ? "" : `<span class="small quiet">Never expires</span>`}
          ${sh.endsDay && !sh.expired ? `<span class="small quiet">Expires ${endsOn(sh)}</span>` : ""}</div>`, { open: sh.on && sh.expired ? true : undefined })}
      </div>`}
    </section>`;
  };

  VC.screen("design", {
    shell: "project", title: "Design",
    render: (s) => {
      const d = s.design;
      const v = selected(s);
      if (!v && (d.versions.length || location.hash.includes("?"))) {
        const back = !d.versions.length;
        const go = back ? "chat" : "design";
        return `<div class="page narrow stack"><h1>This review link no longer identifies an available preview.</h1>
          <a href="#${go}" data-go="${go}">${back ? "Back to Chat" : d.share.on ? "Open current review" : "Choose a current preview"}</a></div>`;
      }
      if (VC.pendingPlan?.(s)) return `<div class="page narrow stack"><h1>Review your plan</h1><p>${esc(s.prd[0]?.body || "")}</p><div>${ui.btn("Open plan", null, { go: "prd", kind: "primary" })}</div></div>`;
      if (!d.versions.length) return first(s);
      const newest = d.versions[0];
      return `<div class="page"><div class="design-grid">
        <div class="stack">
          ${v === newest ? "" : `<div class="design-viewing"><span>Viewing v${v.n}</span><span class="quiet">·</span><button type="button" class="plain link" data-act="design-version" data-n="${newest.n}">Back to v${newest.n}</button></div>`}
          <div class="row wrap">${ui.btn("View plan", null, { go: "prd", size: "sm" })}${VC.may("build") ? ui.btn("Ask for a change", "design-change", { size: "sm", icon: "chat", data: { story: shareStory, ...targetOf(s, v) } }) : ""}<span class="right">${ui.btn("Build status", null, { go: "build", kind: "primary", size: "sm" })}</span></div>
          ${VC.mock(s, v.n, "", (panel) => pins(s, v.n, panel))}
          ${s.prd.length && d.screen && v === newest ? `<div class="row wrap">${ui.btn("Edit text in Plan", null, { go: "prd/" + s.prd[0].id, size: "sm", kind: "ghost", icon: "pencil" })}</div>` : ""}
        </div>
        <div class="design-side">${review(s, v)}${groups(s, commentsOn(s, v.n), (c) => actions(s, c))}</div>
      </div></div>`;
    },
  });

  const first = (s) => {
    const t = s.threads.find((x) => x.screen && x.state !== "done");
    return `<div class="page"><div class="canvas design-frame design-empty" aria-label="No prototype yet"><div class="stack" style="align-items:center">${ui.icon("design", 40)}
      ${t ? `<a class="row" href="#chat/${t.id}" data-go="chat/${t.id}">${ui.dot(t.state === "review" ? "ok" : "run", t.state === "review" ? "ready for review" : "working")}<span>${esc(t.title)}</span></a>`
        : VC.may("build") ? ui.btn("Draw the first screen", "design-first", { kind: "primary", icon: "play" }) : `<span class="small quiet">No prototype yet</span>`}</div></div></div>`;
  };
  VC.on("design-change", (el) => {
    const s = VC.state;
    const v = selected(s);
    if (!v || !VC.may("build")) return;
    const { thread, revision } = targetOf(s, v);
    if (el.dataset.thread !== thread || el.dataset.revision !== revision) return;
    const { draft } = VC.chatDraft(s, thread);
    if (draft.mark && draft.mark.run !== revision) delete draft.mark;
    draft.designChange = { thread, revision, version: v.n };
    Object.assign(s.ui, { thread, focus: "chat-input" });
    VC.go(thread === "root" ? "chat" : `chat/${thread}?revision=${encodeURIComponent(revision)}`);
  });
  VC.on("design-first", () => {
    const s = VC.state;
    if (VC.project().capPaused) { VC.toast(`${VC.pauseWord(VC.state, VC.project())}. Nothing new starts`); return; }
    const t = VC.startThread(s, { title: "First screen", screen: true, messages: [{ from: "agent", text: "Drawing the first screen from the PRD." }] });
    if (!t) return;
    VC.toast(`Thread started: ${t.title}`);
  });

  document.addEventListener("input", ({ target }) => {
    if (target.id !== "share-password") return;
    document.getElementById("design-share").disabled = !!target.value && target.value.trim().length < 12;
  });
  VC.on("design-share", () => {
    const s = VC.state;
    if (!VC.may("build") || !s.design.versions.length || selected(s) !== s.design.versions[0]) return;
    const password = document.getElementById("share-password")?.value || "";
    if (password && password.trim().length < 12) return;
    VC.review.toggle(s.design.share, password);
  });
  VC.on("design-expires", (el) => {
    const s = VC.state;
    if (!VC.may("build")) return;
    const sh = s.design.share;
    const value = el.dataset.value;
    Object.assign(sh, { expires: value, endsDay: value === "never" ? null : s.billing.day + Number(value), expired: false });
    VC.toast(value === "never" ? "The link never expires" : `The link expires ${endsOn(sh)}`);
  });
  VC.on("design-preview", () => { VC.state.ui.previewing = true; VC.go("review"); });
  VC.on("design-pin", (el) => {
    const u = VC.state.ui;
    u.pin = Number(el.dataset.n);
    u.reviewDrop = null;
    let narrow = false;
    try { narrow = matchMedia("(max-width: 767px)").matches; } catch (e) { narrow = false; }
    if (narrow && el.classList.contains("pin")) u.reveal = `comment-${u.pin}`;
  });
  VC.on("design-version", (el) => {
    const s = VC.state;
    const v = s.design.versions.find((x) => x.n === Number(el.dataset.n));
    if (!v || s.design.share.on) return;
    const list = commentsOn(s, v.n);
    s.ui.pin = (list.find((c) => c.state !== "resolved") || list[0] || { n: null }).n;
    VC.go(`design?${new URLSearchParams({ view: "review", ...targetOf(s, v) })}`);
  });

  VC.on("design-send", (el) => {
    const s = VC.state;
    const c = s.design.comments.find((x) => x.n === Number(el.dataset.n));
    if (!VC.may("build") || c?.state !== "open" || c.v !== Number(el.dataset.version) || c.v !== s.design.versions[0]?.n) return;
    if (VC.project().capPaused) { VC.toast(`${VC.pauseWord(VC.state, VC.project())}. Nothing new starts`); return; }
    const t = VC.startThread(s, { title: gist(c.text), branch: `review-${c.n}`, diff: [18, 6], comment: c.n,
      messages: [{ from: "me", text: `${c.by} on version ${c.v} of the prototype: "${c.text}"` }, { from: "agent", text: "On it. Changing the prototype and the rule behind it." }] });
    if (!t) return;
    c.state = "sent";
    c.thread = t.id;
    VC.toast("Sent to an agent");
  });

  VC.on("design-no-change", (el) => {
    const s = VC.state;
    const c = s.design.comments.find((x) => x.n === Number(el.dataset.n));
    Object.assign(c, { state: "resolved", noChange: true });
    spine(s);
    VC.toast(`Comment ${c.n}: no change needed`);
  });

  const source = (s, t) => ({ thread: t.id, revision: s.runs.find((r) => r.thread === t.id && r.state === "ok")?.id });
  const publish = (s, t, fixed) => {
    const d = s.design;
    const prev = d.versions[0];
    const n = prev.n + 1;
    prev.outcome = stateOf(s, prev.n);
    d.versions.unshift({ n, ...source(s, t), minutesAgo: 0, by: VC.harness(VC.account(t.account)), note: gist(fixed[0].text), fixes: fixed.map((c) => c.n) });
    d.comments.forEach((c) => { if (c.v === prev.n && c.state !== "resolved") c.v = n; });
    fixed.forEach((c) => { c.state = "resolved"; c.fixedIn = n; });
    d.reviewers.forEach((r) => {
      r.seenV = seen(s, r);
      r.verdict = null;
      if (r.email) r.versionEmail = { version: n, resolved: fixed.length };
    });
    const folder = ((s.repo && s.repo.files) || []).find((f) => f[0] === "prototype/");
    if (folder) folder[1] = `version ${n}`;
    (s.messages.root ||= []).push({ from: "agent", text: `Version ${n} of the prototype published${d.reviewers.some((r) => r.email) ? ", reviewers told" : ""}.` });
  };

  VC.tick((s) => {
    let changed = false;
    s.threads.forEach((t) => {
      if (!merged(t)) return;
      if (t.screen && !s.design.versions.length) {
        s.design.versions.unshift({ n: 1, ...source(s, t), minutesAgo: 0, by: VC.harness(VC.account(t.account)), note: "First screen", fixes: [] });
        VC.toast("Version 1 of the prototype is ready");
        changed = true;
        return;
      }
      const fixed = s.design.comments.filter((c) => c.state === "sent" && c.thread === t.id);
      if (!fixed.length) return;
      publish(s, t, fixed);
      changed = true;
    });
    if (!changed) return;
    spine(s);
    VC.render();
  }, { each: true });
})();
