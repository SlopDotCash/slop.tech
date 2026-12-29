/*
  Sample data for the prototype: a person in two organizations. Tidewater Studio has three projects, one of them mid-build; each project keeps its own records
  (VC.PLACE in core.js): Harbor Booking's are at the top level of the seed, Fieldnotes' and Ledgerline's under records. Mara's own trial is in orgs.
  Money is integer cents unless a field name ends in Rate (cents per unit, fractional).
  Tones used everywhere: "ok" done or healthy, "run" working, "wait" needs a person, "fail" broken, "off" nothing yet.
*/
const VC_MARKUP = 0.8;
const VC_PRICED = (provider) => provider + Math.floor((provider * VC_MARKUP * 100) / 100);

const VC_VENDORS = {
  claude: { name: "Claude", harness: "Claude Code", short: "Cl", maker: "Anthropic", windows: "5-hour and weekly", usageSource: "status line" },
  codex: { name: "Codex", harness: "Codex CLI", short: "Cx", maker: "OpenAI", windows: "5-hour and weekly", usageSource: "app-server" },
  antigravity: { name: "Antigravity", harness: "Antigravity", short: "Ag", maker: "Google", windows: "5-hour and weekly", usageSource: "status line" },
  grok: { name: "Grok Build", harness: "Grok Build", short: "Gk", maker: "xAI", windows: "weekly", usageSource: "vendor page" },
  muse: { name: "Muse", harness: "Muse", short: "Mu", maker: "Meta", windows: "5-hour and weekly", usageSource: "muse usage" },
};

const VC_PRICES = [
  { group: "Build", item: "Container, 4 vCPU and 8 GB", unit: "hour", provider: 0.036, via: "boat.dev" },
  { group: "Build", item: "Container, 8 vCPU and 16 GB", unit: "hour", provider: 0.072, via: "boat.dev" },
  { group: "Build", item: "Mac runner", unit: "minute", provider: 0.08, via: "hosted macOS" },
  { group: "Build", item: "Windows runner", unit: "minute", provider: 0.008, via: "hosted Windows" },
  { group: "Build", item: "Simulator or emulator session", unit: "minute", provider: 0.1, via: "hosted devices" },
  { group: "Build", item: "Browser session", unit: "hour", provider: 0.018, via: "boat.dev" },
  { group: "Build", item: "Cache", unit: "GB-month", provider: 0.015, via: "Cloudflare R2" },
  { group: "Build", item: "Repository", unit: "GB-month", provider: 0.5, via: "Cloudflare Artifacts" },
  { group: "Build", item: "Repository operations", unit: "thousand", provider: 0.15, via: "Cloudflare Artifacts" },
  { group: "Run", item: "Requests", unit: "million", provider: 0.3, via: "Cloudflare Workers" },
  { group: "Run", item: "Compute", unit: "million CPU ms", provider: 0.02, via: "Cloudflare Workers" },
  { group: "Run", item: "Database requests", unit: "million", provider: 0.15, via: "Cloudflare Durable Objects" },
  { group: "Run", item: "Database active time", unit: "thousand GB-seconds", provider: 0.0125, via: "Cloudflare Durable Objects" },
  { group: "Run", item: "Database reads", unit: "million rows", provider: 0.001, via: "Cloudflare Durable Objects" },
  { group: "Run", item: "Database writes", unit: "million rows", provider: 1.0, via: "Cloudflare Durable Objects" },
  { group: "Run", item: "Database storage", unit: "GB-month", provider: 0.2, via: "Cloudflare Durable Objects" },
  { group: "Run", item: "Files", unit: "GB-month", provider: 0.015, via: "Cloudflare R2" },
  { group: "Run", item: "File writes", unit: "million", provider: 4.5, via: "Cloudflare R2" },
  { group: "Run", item: "File reads", unit: "million", provider: 0.36, via: "Cloudflare R2" },
  { group: "Run", item: "Logs", unit: "GB ingested", provider: 0.25, via: "Cloudflare" },
  { group: "Run", item: "Log storage", unit: "GB-month", provider: 0.1, via: "Cloudflare" },
  { group: "Run", item: "App", unit: "month", provider: 0.02, via: "Cloudflare Workers" },
  { group: "Run", item: "Custom domain", unit: "month", provider: 0.1, via: "Cloudflare" },
  { group: "Service or Postgres", item: "CPU", unit: "vCPU-month", provider: 20.0, via: "Railway" },
  { group: "Service or Postgres", item: "Memory", unit: "GB-month", provider: 10.0, via: "Railway" },
  { group: "Service or Postgres", item: "Disk", unit: "GB-month", provider: 0.15, via: "Railway" },
  { group: "Service or Postgres", item: "Egress", unit: "GB", provider: 0.05, via: "Railway" },
  { group: "Think", item: "Inference, your subscription or key", unit: "", provider: 0, via: "your vendor", own: true },
  { group: "Build", item: "GitHub Actions", unit: "", provider: 0, via: "GitHub", own: true },
  { group: "Think", item: "App generation", unit: "actual cost", provider: null, via: "Surplus Intelligence" },
];
const VC_HOURLY = (row) => Math.ceil((Math.round(row.provider * 100000) * (100 + VC_MARKUP * 100)) / 100000);
const VC_RATE = (item, perHour) => {
  const row = VC_PRICES.find((p) => p.item === item);
  return row.via === "boat.dev" ? VC_HOURLY(row) : Math.round(row.provider * perHour * (1 + VC_MARKUP) * 1e6) / 1e4;
};
const VC_METER = (row, qty, fixedCents) => {
  const provider = fixedCents ?? Math.floor(Math.round(row.provider * 100000 * qty) / 1000);
  const markup = VC_PRICED(provider) - provider;
  const rounding = row?.via === "boat.dev" ? Math.floor(VC_HOURLY(row) * qty) - provider - markup : 0;
  return { provider, markup, rounding };
};
const VC_RATES = { "4 vCPU, 8 GB": VC_RATE("Container, 4 vCPU and 8 GB", 1), "8 vCPU, 16 GB": VC_RATE("Container, 8 vCPU and 16 GB", 1), "M4, 8 cores": VC_RATE("Mac runner", 60), "Windows, 4 cores": VC_RATE("Windows runner", 60) };
const VC_RUN_CENTS = (secs) => (secs * VC_RATES["4 vCPU, 8 GB"]) / 3600;
/* What a build's runner costs a second: a Mac or Windows runner's rate, else its box's size. */
/* A bill line's quantity in its unit, and how many seconds make one of that unit for what the clock meters. */
const VC_UNIT_SECS = { hours: 3600, minutes: 60 };
const VC_QTY = (unit, qty) => (unit === "hours" || unit === "GB" ? `${qty.toFixed(1)} ${unit}` : `${Math.round(qty)} ${Math.round(qty) === 1 ? unit.slice(0, -1) : unit}`);
const VC_BUILD_RATE = (where, boxes) => VC_RATES[/^mac/.test(where) ? "M4, 8 cores" : /^win/.test(where) ? "Windows, 4 cores" : (boxes.find((c) => c.id === where) || { size: "4 vCPU, 8 GB" }).size] / 3600;

const VC_PROJECT_DRAFT = (prompt = "", attachments = [], tier = "Normal") => ({
  name: "", prompt, attachments: [...attachments], tier, attachmentError: "", start: "browser", from: "prompt", repo: null, importGoal: "",
});

const VC_MARA = { name: "Mara Okafor", email: "mara@tidewater.example", staff: true };

const VC_PILOT_THREADS = ["t6", "t5", "t4", "t1", "t2", "t3", "t7"];
const VC_SEED = {
  ui: {
    project: "harbor", rail: false, drawer: null, dialog: null, dialogArg: null, focus: null,
    thread: "root", chatDrafts: {}, prompt: "", promptTier: "Normal", promptAttachments: [], promptAttachmentError: "", menu: null, reveal: null, dealOpen: null, prdStory: null,
    prdSection: "booking", prdEdit: null,
    pin: 2, reviewName: "", reviewDraft: "", reviewMode: "comment",
    keyDraft: "", joinKey: null,
    signinStep: "choose", newProject: VC_PROJECT_DRAFT(),
    connect: {},
  },

  me: { ...VC_MARA, signedIn: true },
  org: { name: "Tidewater Studio", slug: "tidewater", plan: "Builder", domainPilotOrders: [] },

  vendors: VC_VENDORS,

  /* where: "local" = the vendor's own harness on a paired computer, signed in by its owner; "box" = the same harness in a cloud box only that person signs in to;
     "key" = an API key the user holds, used in cloud containers. */
  accounts: [
    { id: "a1", vendor: "claude", label: "Claude Max", where: "local", device: "MacBook Pro", owner: "mara@tidewater.example",
      windows: [{ name: "5 hours", used: 0.78, resetsMin: 128 }, { name: "Week", used: 0.46, resetsMin: 4380 }] },
    { id: "a2", vendor: "codex", label: "ChatGPT Pro", where: "local", device: "MacBook Pro", owner: "mara@tidewater.example",
      windows: [{ name: "Week", used: 0.31, resetsMin: 6100 }] },
    { id: "a3", vendor: "antigravity", label: "AI Ultra", where: "local", device: "Studio Mac mini", owner: "mara@tidewater.example",
      windows: [{ name: "5 hours", used: 0.12, resetsMin: 210 }, { name: "Week", used: 0.08, resetsMin: 6100 }] },
    { id: "a4", vendor: "claude", label: "Studio API key", where: "key", device: "Cloud containers", owner: "mara@tidewater.example", last4: "4f2a", spentCents: 1420, capCents: 5000, windows: [] },
    { id: "a6", vendor: "claude", label: "Claude work seat", where: "box", device: "Cloud box", owner: "mara@tidewater.example",
      windows: [{ name: "5 hours", used: 0.22, resetsMin: 204 }, { name: "Week", used: 0.35, resetsMin: 7300 }] },
    { id: "a7", vendor: "codex", label: "ChatGPT Plus", where: "box", device: "Cloud box", owner: "priya@tidewater.example",
      windows: [{ name: "Week", used: 0.4, resetsMin: 5200 }] },
  ],
  /* When a limit hits, new work goes to the first account in order that still has room. The order is the person's, the same in every project. */
  failover: { order: ["a1", "a2", "a3", "a6", "a7", "a4"], lastSwitch: { from: "a1", to: "a2", thread: "Deposit and refund rules", minutesAgo: 190 } },
  ways: [
    { id: "local", name: "Your computer", line: "Your subscription, no extra charge", icon: "desktop", billed: "Your subscription", adds: "0%", note: "", open: Object.keys(VC_VENDORS) },
    { id: "box", name: "Your cloud box", line: `Your subscription · $${(VC_RATES["4 vCPU, 8 GB"] / 100).toFixed(2)} an hour while awake`, rate: `$${(VC_RATES["4 vCPU, 8 GB"] / 100).toFixed(2)} an hour while awake`, icon: "cloud", billed: "Your subscription", adds: "0%", note: "", open: ["claude"] },
    { id: "key", name: "Your API key", line: "Billed to your key by the vendor", icon: "key", billed: "Your key", adds: "0%", note: "", open: Object.keys(VC_VENDORS) },
  ],
  /* Connecting an agent from its terminal: the device code, what to type per vendor, and what to say first. */
  connect: {
    code: "HBRK-4471", boxCode: "KQ7M-2290", link: "slop.tech/signin",
    says: ["Build a booking page for my yoga studio with class passes", "Run the checks and give me the preview link", "What has this project cost this month?"],
    login: "slop login --url https://slop.tech",
    heavy: [["pnpm install", "ok", 3], ["pnpm check", "run", 131], ["pnpm build", "off", 0]],
  },
  github: {
    account: "tidewater", installed: false,
    repos: [
      { name: "slip-waitlist", what: "A waitlist for open slips, first come first served", files: 142, updatedMin: 2880, tree: [["spec/", "1 area, 2 stories, 4 rules"], ["apps/app/", "React, 96 files"], ["apps/api/", "Worker, 38 files"], ["alchemy.run.ts", "deploy"]], sizes: [0.02, 2.4, 0.9, 0.004] },
      { name: "fuel-dock-log", what: "Fuel sold at the dock, by boat and by day", files: 64, updatedMin: 12900, tree: [["apps/app/", "React, 41 files"], ["apps/api/", "Worker, 19 files"], ["alchemy.run.ts", "deploy"]], sizes: [1.1, 0.5, 0.004] },
      { name: "pier-cams", what: "Live pier cameras with the tide beside each", files: 37, updatedMin: 43000, tree: [["apps/app/", "React, 29 files"], ["apps/api/", "Worker, 6 files"], ["alchemy.run.ts", "deploy"]], sizes: [0.7, 0.2, 0.004] },
    ],
    pushed: { name: "ramp-permits", what: "Launch ramp permits by the day or the season", files: 88, tree: [["spec/", "1 area, 1 story, 3 rules"], ["apps/app/", "React, 58 files"], ["apps/api/", "Worker, 24 files"], ["alchemy.run.ts", "deploy"]], sizes: [0.01, 1.6, 0.6, 0.004] },
  },
  bridges: [
    { id: "b1", name: "MacBook Pro", os: "macOS", owner: "mara@tidewater.example", online: true, lastSeenMin: 0 },
    { id: "b2", name: "Studio Mac mini", os: "macOS", owner: "mara@tidewater.example", online: true, lastSeenMin: 2 },
  ],

  /* here names the project whose records are the flat collections below (goal to ship); every other project's are under records, by id.
     A project deleted from its repository page waits in deleted, with daysLeft, until it is restored or the days run out. short prefixes its containers; spine holds the Design tab's state, and core.js derives the other tab dots. */
  here: "harbor",
  projects: [
    { id: "harbor", short: "hb", name: "Harbor Booking", client: "Port of Astoria", running: 3, waiting: 2, spentCents: 0, url: "book.portofastoria.example", targets: ["web", "ios", "android"],
      autoMerge: false, maxParallel: 5, accounts: {},
      spine: { design: ["wait", "1 open comment"] } },
    { id: "fieldnotes", short: "fn", name: "Fieldnotes", client: "Tidewater", running: 0, waiting: 1, spentCents: 0, capCents: 500, url: "fieldnotes.slop.tech", targets: ["ios", "android"],
      autoMerge: false, maxParallel: 8, accounts: {},
      spine: { design: ["ok", "approved"] } },
    { id: "ledgerline", short: "ll", name: "Ledgerline", client: "Tidewater", running: 0, waiting: 0, spentCents: 0, url: "ledger.tidewater.example", targets: ["web"],
      autoMerge: true, maxParallel: 8, accounts: {},
      spine: { design: ["ok", "approved"] } },
  ],
  deleted: [],

  /* One chat per project. "root" is the coordinator; every other thread is a chat it started and manages.
     startedMin and endedMin are minutes ago; a thread with no endedMin is still open.
     costCents is what the thread has been billed: below, its boxes' awake seconds at their rates and its device sessions; the clock adds to it while they run.
     A thread whose boxes are gone keeps the cents they were billed. */
  goal: { text: "Ship the Port of Astoria pilot by Friday", done: 2, total: VC_PILOT_THREADS.length, threads: VC_PILOT_THREADS },
  threads: [
    { id: "t1", checkStory: "Move a stay", apiChecks: [["Save the new berth", "PATCH /api/stays/:id · 200"], ["Reject a double booking", "PATCH /api/stays/:id · 409"], ["Read the updated calendar", "GET /api/calendar · 200"]], title: "Drag a stay to another berth", by: "mara@tidewater.example", state: "working", account: "a1", container: "hb-2", branch: "berth-drag", costCents: 0, startedMin: 46, summary: "Drag a stay on the calendar to a berth that fits; no stay can overlap after a move.", diff: [184, 22] },
    { id: "t2", title: "Deposit and refund rules", by: "mara@tidewater.example", state: "waiting", account: "a2", container: "hb-3", branch: "deposits", costCents: 0, startedMin: 190, summary: "Needs your call: refund the deposit in full up to 48 hours before arrival, or prorate?", diff: [96, 8] },
    { id: "t3", title: "Get the iOS app ready for TestFlight", by: "mara@tidewater.example", state: "working", account: "a4", container: "hb-6", branch: "ios-testflight", costCents: 0, startedMin: 9, summary: "Icons, launch screen and the privacy answers for App Store Connect.", diff: [46, 3] },
    { id: "t4", checkStory: "Run the day", apiChecks: [["Read arrivals", "GET /api/arrivals · 200"], ["Read departures", "GET /api/departures · 200"], ["Deny non-staff access", "GET /api/arrivals · 403"]], title: "Harbormaster daily report", by: "mara@tidewater.example", state: "review", account: "a1", container: "hb-4", branch: "daily-report", costCents: 0, startedMin: 260, endedMin: 24, summary: "Arrivals, departures and unpaid deposits on one page, with a print view.", diff: [312, 40] },
    { id: "t7", title: "Get the Android app ready for Play testing", by: "mara@tidewater.example", state: "working", account: "a4", container: "hb-5", branch: "android-play", costCents: 0, startedMin: 6, summary: "Adaptive icon, the Play listing text and an emulator smoke test.", diff: [38, 2] },
    { id: "t8", checkStory: "Move a stay", apiChecks: [["Read scheduled reminders", "GET /api/stays/:id/reminders · 200"], ["Reject a second reminder after a move", "POST /api/stays/:id/reminders · 409"]], title: "Reminder texts before arrival", by: "mara@tidewater.example", state: "review", account: "a2", container: null, branch: "reminders", costCents: 0, startedMin: 150, endedMin: 32, summary: "Texts each boater the day before arrival with the berth and the tide.", diff: [88, 6], checksFailed: true },
    { id: "t10", title: "Berth photos on each booking", by: "priya@tidewater.example", state: "waiting", account: "a7", container: null, branch: "berth-photos", costCents: 0, startedMin: 95, summary: "Needs Priya's call: show the berth photo to boaters, or to staff only?", diff: [64, 2] },
    { id: "t9", title: "Tide alerts by text", by: "mara@tidewater.example", state: "waiting", account: "a1", container: null, branch: "tide-alerts", costCents: 0, startedMin: 300, summary: "The agent stopped on its own twice.", diff: [42, 3], retry: true },
    { id: "t5", title: "Import NOAA tide tables", by: "mara@tidewater.example", state: "done", account: "a3", container: null, branch: "tides", costCents: 0, startedMin: 1500, endedMin: 1440, summary: "Merged. Tide height shows on every arrival.", diff: [140, 3], deployed: "v41" },
    { id: "t6", title: "Fix double booking on back-to-back stays", by: "mara@tidewater.example", state: "done", account: "a1", container: null, branch: "fix-overlap", costCents: 3, startedMin: 2900, endedMin: 2840, summary: "Merged. The model found it: checkout day could be booked twice.", diff: [28, 11], deployed: "v40" },
  ],
  /* What is running now: agents, the sub-agents they started, and commands, each on the box it runs in.
     A command that is a check or an app build names it (run, build) and ends when that does; any other ends after `ends` seconds. */
  activity: [
    { id: "x1", thread: "t1", kind: "agent", label: "Claude Code", where: "MacBook Pro", state: "run", secs: 2760 },
    { id: "x2", thread: "t1", kind: "subagent", label: "Explore: pointer and touch drag handlers", where: "MacBook Pro", state: "ok", secs: 94, parent: "x1" },
    { id: "x4", thread: "t1", kind: "command", label: "pnpm exec playwright test berth-drag", where: "hb-2", state: "wait", secs: 0, parent: "x1", detail: "queued", ends: 90 },
    { id: "x5", thread: "t3", kind: "agent", label: "Claude Code", where: "hb-6", state: "run", secs: 540 },
    { id: "x6", thread: "t3", kind: "command", label: "pnpm exec cap sync ios", where: "hb-6", state: "run", secs: 42, parent: "x5", ends: 120 },
    { id: "x7", thread: "t7", kind: "agent", label: "Claude Code", where: "hb-5", state: "run", secs: 360 },
    { id: "x8", thread: "t7", kind: "command", label: "pnpm exec cap run android --target emulator", where: "hb-5", state: "run", secs: 58, parent: "x7", ends: 140 },
    { id: "x9", thread: "t2", kind: "agent", label: "Codex CLI", where: "MacBook Pro", state: "wait", secs: 11400, detail: "waiting on you" },
  ],
  messages: {
    root: [
        { from: "me", text: "/goal Ship the Port of Astoria pilot by Friday. Dale needs the harbormaster report and both phone apps." },
        { from: "agent", text: "Seven pieces of work, five at a time. Each phone app is made ready for its store; you start the store builds from Ship.", plan: VC_PILOT_THREADS },
        { from: "agent", text: "Tide tables and the double-booking fix are merged. The daily report is ready for you to look at.", card: { kind: "review", thread: "t4" } },
        { from: "agent", text: "When Claude Max's 5-hour window fills, the next thread opens on ChatGPT Pro.", card: { kind: "limit", account: "a1" } },
        { from: "agent", needs: true },
    ],
    t1: [
        { from: "agent", text: "Dragging a stay now updates the berth and keeps its dates. I added a rule: a stay may only move to a berth long enough for the boat." },
        { from: "agent", text: "Checking · 41 of 58 proved." },
    ],
    t2: [
        { from: "agent", text: "The PRD says deposits are refundable \"with reasonable notice\". I need a number to write the rule." },
        { from: "agent", text: "Refund the deposit in full up to 48 hours before arrival, or prorate by days of notice?", card: { kind: "question", options: ["Full refund up to 48 hours", "Prorate by days of notice"] } },
    ],
    t10: [{ from: "agent", text: "Show the berth photo to boaters on their booking, or to harbor staff only?", card: { kind: "question", options: ["Boaters and staff", "Staff only"] } }],
    t3: [{ from: "agent", text: "Icons and the launch screen are in. Writing the privacy answers App Store Connect asks for; build 14 is the one you started from Ship." }, { from: "system", card: { kind: "tried", device: "ios" } }],
    t4: [
        { from: "agent", text: "The report lists today's arrivals, departures and unpaid deposits. Preview is live." },
        { from: "system", card: { kind: "tried", device: "browser" } },
        { from: "agent", text: "Checks passed. New rules: 1 of 2 proved, 1 tested.", card: { kind: "review", thread: "t4" } },
    ],
    t8: [
        { from: "agent", text: "Reminders go out at nine the morning before arrival, with the berth and the tide." },
        { from: "agent", text: "Ready for review." },
    ],
    t9: [{ from: "agent", text: "Texting a boater when the tide at their berth drops below their boat's draft." }],
    t7: [{ from: "agent", text: "Adaptive icon and the Play listing text are in. Running a smoke test on a Pixel 9 emulator next." }],
    t5: [{ from: "agent", text: "Merged. Tide height at arrival shows on each booking." }],
    t6: [{ from: "agent", text: "Merged. Checkout day is now free for the next arrival, and the rule that proves it is under Booking a stay in the PRD." }],
  },
  /* What waits on the person. An approval names the kind it is (approve, a key of prefs.approve); a spend approval names the one cap it sets and how much more it lets be spent (cents). */
  inbox: [
    { id: "i1", project: "harbor", thread: "t2", kind: "question", title: "Deposit and refund rules", detail: "Full refund up to 48 hours before arrival, or prorate?", done: false, minutesAgo: 14 },
    { id: "i6", project: "harbor", thread: "t10", kind: "question", title: "Berth photos on each booking", detail: "Boaters and staff, or staff only?", done: false, minutesAgo: 60 },
    { id: "i4", project: "harbor", thread: "t9", kind: "retry", title: "Tide alerts by text: stopped twice", detail: "", done: false, minutesAgo: 40,
      actions: [{ label: "Try again", act: "thread-retry", data: { project: "harbor", id: "t9" } }] },
    { id: "i3", project: "fieldnotes", thread: null, kind: "spend", approve: "spend", capCents: 2000, title: "Priya Raman asked to raise the Fieldnotes cap", by: "priya@tidewater.example", detail: "", done: false, minutesAgo: 205 },
  ],

  /* PRD sections and the stories they are linked to, both ways. Each link carries its own mark: "ok" in step, "prd" the PRD moved since the story, "spec" the story moved since the PRD, "both". */
  prd: [
    { id: "overview", title: "What this is", stories: [],
      body: "The Port of Astoria runs 240 slips from a paper ledger and a shared inbox. Harbor Booking lets a boater reserve a berth that fits their boat, pay a deposit, and show up. The harbormaster sees the day on one screen." },
    { id: "berths", title: "Berths", stories: [["berths", "Fit a boat to a berth"]],
      body: "Each berth has a length, a beam and a depth. A boat fits a berth only if it is no longer, wider or deeper than the berth allows. Berths can be taken out of service for repairs." },
    { id: "booking", title: "Booking a stay", stories: [["booking", "Book a berth"], ["booking", "Move a stay"]],
      body: "A stay has an arrival and a departure date. No two stays may occupy the same berth on the same night. Checkout day is free for the next arrival. The harbormaster can move a stay to another berth that fits.",
      drafts: [{ title: "A stay is extended by one night only when its berth is free", kind: "always" }] },
    { id: "deposits", title: "Deposits and refunds", stories: [["payments", "Hold a deposit", "prd"]],
      body: "A booking is held for 15 minutes while the boater pays a deposit of one night. Deposits are refundable with reasonable notice. Refunds never exceed what was paid." },
    { id: "report", title: "Harbormaster daily report", stories: [["reports", "Run the day", "spec"]],
      body: "One page each morning: arrivals, departures, and bookings with an unpaid deposit." },
    { id: "notify", title: "Reminders", stories: [],
      body: "Boaters get a reminder the day before arrival with the berth number and tide at arrival." },
  ],
  /* A spec's diagram draws its states; an edge names the rule [story, rule] that guards it, and below sends it under the chain. */
  specs: [
    { id: "berths", path: "spec/berths/index.md", title: "Berths", prd: ["berths"],
      diagram: { states: ["In service", "Out of service"], start: 0, edges: [
        { from: 0, to: 0, label: "reserve", guard: "boat fits", rule: [0, 0] },
        { from: 0, to: 1, label: "close", guard: "repairs", rule: [0, 1] },
        { from: 1, to: 0, label: "reopen", below: true },
      ] },
      stories: [
      { title: "Fit a boat to a berth", as: "As a boater, I want only berths my boat fits, so that I never arrive to a slip I can't use.", rules: [
        { title: "A boat fits a berth no shorter, narrower or shallower than it", kind: "law", state: "ok", quint: "pure def lawFit(boat: Boat, berth: Berth): bool =\n  (boat.length <= berth.length and boat.beam <= berth.beam and boat.draft <= berth.depth) implies fits(boat, berth)" },
        { title: "A berth out of service takes no new stay", kind: "always", state: "ok", quint: "pure def alwaysInService(b: Berth): bool = canReserve(b) implies b.inService" },
      ] },
    ] },
    { id: "booking", path: "spec/booking/index.md", title: "Booking", prd: ["booking"],
      diagram: { states: ["Free", "Held", "Booked", "Checked out"], start: 0, edges: [
        { from: 0, to: 1, label: "hold", guard: "fits, no overlap", rule: [0, 0] },
        { from: 1, to: 2, label: "pay", guard: "deposit paid" },
        { from: 2, to: 3, label: "check out", guard: "after 1 night", rule: [0, 2] },
        { from: 1, to: 0, label: "lapse", guard: "15 min unpaid" },
        { from: 2, to: 2, label: "move", guard: "fits, dates kept", rule: [1, 0] },
        { from: 3, to: 0, label: "free", guard: "checkout day", rule: [0, 1], below: true },
      ] },
      stories: [
      { title: "Book a berth", as: "As a boater, I want to reserve a berth for my dates, so that a slip is waiting when I arrive.", rules: [
        { title: "No two stays share a berth on the same night", kind: "always", state: "ok", quint: "pure def alwaysNoOverlap(m: Marina): bool =\n  m.stays.every(a => m.stays.every(b => a.id == b.id or a.berth != b.berth or not(overlaps(a, b))))" },
        { title: "Checkout day is free for the next arrival", kind: "law", state: "ok", quint: "pure def lawCheckout(a: Stay, b: Stay): bool = a.depart == b.arrive implies not(overlaps(a, b))" },
        { title: "A stay is at least one night", kind: "always", state: "ok", quint: "pure def alwaysAtLeastOneNight(m: Marina): bool = m.stays.every(s => s.arrive < s.depart)" },
        { title: "A berth can be fully booked", kind: "sometimes", state: "sim", quint: "pure def sometimesFull(m: Marina): bool = m.free == 0" },
      ] },
      { title: "Move a stay", as: "As the harbormaster, I want to move a stay to another berth, so that I can clear a slip for repairs.", rules: [
        { title: "A stay moves only to a berth the boat fits", kind: "law", state: "ok", quint: "pure def lawMoveFits(m: Marina, stay: int, to: int): bool =\n  canMove(m, stay, to) implies fitsBerth(m, stay, to)" },
        { title: "Moving a stay never changes its dates", kind: "step", state: "off", quint: "pure def stepMoveKeepsDates(before: Marina, after: Marina): bool = sameDates(before, after)" },
      ] },
    ] },
    { id: "payments", path: "spec/payments/index.md", title: "Payments", prd: ["deposits"],
      diagram: { states: ["Lapsed", "Held", "Paid", "Refunded"], start: 1, edges: [
        { from: 1, to: 0, label: "lapse", guard: "15 min unpaid", rule: [0, 0] },
        { from: 1, to: 2, label: "pay", guard: "one night" },
        { from: 2, to: 3, label: "refund", guard: "at most paid", rule: [0, 1] },
      ] },
      stories: [
      { title: "Hold a deposit", as: "As a boater, I want my berth held while I pay, so that nobody takes it mid-checkout.", rules: [
        { title: "An unpaid hold lapses after 15 minutes", kind: "law", state: "ok", quint: "pure def lawLapse(b: Booking, minutes: int): bool =\n  (b.status == Held and minutes >= 15) implies canLapse(b, minutes)" },
        { title: "A refund never exceeds what was paid", kind: "always", state: "fail", quint: "pure def alwaysRefundWithinPaid(b: Booking): bool = 0 <= b.refunded and b.refunded <= b.paid" },
      ] },
    ] },
    { id: "reports", path: "spec/reports/index.md", title: "Reports", prd: ["report"],
      diagram: { states: ["Upcoming", "Arriving", "In berth", "Departing"], start: 0, edges: [
        { from: 0, to: 1, label: "arrival day", guard: "listed once", rule: [0, 0] },
        { from: 1, to: 2, label: "check in", guard: "deposit paid", rule: [0, 1] },
        { from: 2, to: 3, label: "departure day" },
      ] },
      stories: [
      { title: "Run the day", as: "As the harbormaster, I want today's arrivals, departures and unpaid deposits on one page.", rules: [
        { title: "Every stay arriving today is on the report exactly once", kind: "law", state: "sim", quint: "pure def lawArrivalsListedOnce(m: Marina, day: int): bool =\n  arrivals(m, day).length() == m.stays.select(s => s.arrive == day).length()" },
        { title: "A paid booking is never listed as unpaid", kind: "always", state: "ok", quint: "pure def alwaysPaidNotListed(m: Marina): bool = unpaid(m).every(b => b.paid < b.deposit)" },
      ] },
    ] },
  ],
  /* The prototype a client reviews. A pin names the panel it was left on and sits in percent of that panel, so it stays on its target when the screen reflows. */
  design: {
    versions: [{ n: 4, thread: "t4", revision: "r-481", minutesAgo: 95, by: "Claude Code", note: "Report page, print view" }, { n: 3, thread: "t5", revision: "r-479", minutesAgo: 1500, by: "Antigravity", note: "Tide at arrival" }, { n: 2, minutesAgo: 4300, by: "Codex CLI", note: "Checkout with deposit" }, { n: 1, minutesAgo: 8700, by: "Claude Code", note: "Berth calendar" }],
    share: { on: true, url: "review.slop.tech/r/astoria-7fk2", expires: "never", views: 14 },
    reviewers: [{ name: "Dale Whitcombe", org: "Port of Astoria", lastSeenMin: 38, verdict: "changes" }, { name: "Rin Takeda", org: "Port of Astoria", lastSeenMin: 52, verdict: "approved" }],
    comments: [
      { n: 1, panel: "arrivals", x: 55, y: 40, by: "Dale Whitcombe", text: "Can unpaid deposits sort to the top? That's who I call first.", state: "sent", thread: "t4", minutesAgo: 38 },
      { n: 2, panel: "calendar", x: 86, y: 14, by: "Dale Whitcombe", text: "We say \"slip\", not \"berth\", on anything a boater sees.", state: "open", thread: null, minutesAgo: 36 },
      { n: 3, panel: "print", x: 50, y: 58, by: "Rin Takeda", text: "Print view is exactly right.", state: "resolved", noChange: true, thread: null, minutesAgo: 52 },
    ],
  },

  /* Checks. A running one carries plan: how long each stage takes and how it ends, so it finishes by itself. */
  runs: [
    { id: "r-482", title: "Drag a stay to another berth", thread: "t1", trigger: "push", state: "run", secs: 131, cacheHit: 0.96, box: "hb-c482",
      plan: [["ok", 3], ["ok", 2], ["ok", 4], ["ok", 22], ["ok", 6], ["ok", 9], ["ok", 121, "58 of 58 proved"], ["ok", 24, "12 journeys"], ["ok", 20, "no broken state"], ["ok", 6, "berth-drag.harbor.preview"]].map(([end, secs, note = ""]) => ({ end, secs, note })),
      stages: [["restore", "ok", 3, "snapshot + 212 MB from cache"], ["gen", "ok", 2, ""], ["model", "ok", 4, "4 specs"], ["simulate", "ok", 22, "48,000 traces"], ["replay", "ok", 6, ""], ["types", "ok", 9, ""], ["proof", "run", 85, "41 of 58 proved"], ["tests", "wait", 0, ""], ["explore", "wait", 0, ""], ["preview", "wait", 0, ""]] },
    { id: "r-481", title: "Harbormaster daily report", thread: "t4", trigger: "push", state: "ok", secs: 214, cacheHit: 0.91, box: "hb-c481",
      stages: [["restore", "ok", 3, ""], ["gen", "ok", 2, ""], ["model", "ok", 4, ""], ["simulate", "ok", 31, ""], ["replay", "ok", 7, ""], ["types", "ok", 11, ""], ["proof", "ok", 96, "64 of 64"], ["tests", "ok", 28, "12 journeys"], ["explore", "ok", 26, "no broken state"], ["preview", "ok", 6, "daily-report.harbor.preview"]] },
    { id: "r-478", title: "Reminder texts before arrival", thread: "t8", failedExpectation: 2, trigger: "push", state: "fail", secs: 74, cacheHit: 0.95, box: "hb-c478",
      stages: [["restore", "ok", 3, ""], ["gen", "ok", 2, ""], ["model", "ok", 4, ""], ["simulate", "ok", 21, ""], ["replay", "ok", 6, ""], ["types", "ok", 9, ""], ["proof", "ok", 18, "12 of 12"], ["tests", "fail", 11, "a stay moved overnight got two reminders"], ["explore", "off", 0, ""], ["preview", "off", 0, ""]] },
    { id: "r-479", title: "Import NOAA tide tables", thread: "t5", trigger: "merge", state: "ok", secs: 187, cacheHit: 0.88, box: "hb-c479",
      stages: [["restore", "ok", 4, ""], ["gen", "ok", 2, ""], ["model", "ok", 4, ""], ["simulate", "ok", 24, ""], ["replay", "ok", 6, ""], ["types", "ok", 10, ""], ["proof", "ok", 71, "52 of 52"], ["tests", "ok", 30, ""], ["explore", "ok", 26, ""], ["preview", "ok", 10, "production"]] },
  ],
  devices: [
    { id: "ios", name: "iPhone 17", kind: "iOS Simulator", thread: "t3", state: "ok", secs: 96, by: "Claude Code", steps: ["Open app", "Pick dates 12 to 14 Dec", "Choose slip C-14", "Pay deposit (test card)", "See confirmation"], costCents: 19 },
    { id: "android", name: "Pixel 9", kind: "Android Emulator", state: "wait", secs: 0, by: "Claude Code", steps: ["Open app", "Pick dates", "Choose slip", "Pay deposit", "See confirmation"], costCents: 0 },
    { id: "browser", name: "Chromium", kind: "Browser use", thread: "t4", state: "ok", secs: 41, by: "Claude Code", steps: ["Open preview", "Sign in as harbormaster", "Open daily report", "Print view"], costCents: 0 },
    { id: "desktop", name: "macOS desktop", kind: "Computer use", state: "off", secs: 0, by: "", steps: [], costCents: 0 },
  ],

  /* Hosting: what is live, per environment. */
  envs: [
    { id: "production", name: "Production", url: "book.portofastoria.example", state: "ok", version: "v41", deployedMin: 1440, by: "Mara Okafor" },
    { id: "preview-t4", name: "Preview: daily report", url: "daily-report.harbor.preview.slop.tech", state: "ok", version: "v42", deployedMin: 24, by: "Claude Code" },
    { id: "preview-t1", name: "Preview: berth drag", url: "berth-drag.harbor.preview.slop.tech", state: "run", version: "v43", deployedMin: 0, by: "Claude Code" },
  ],
  resources: [
    { kind: "Frontend", what: "Static assets", detail: "412 files, 3.1 MB", state: "ok", monthCents: 0, icon: "globe" },
    { kind: "Backend", what: "Worker", detail: "", cpuMs: 5, state: "ok", monthCents: 0, icon: "bolt" },
    { kind: "Database", what: "SQLite", detail: "", gb: 0.212, state: "ok", monthCents: 0, icon: "db" },
    { kind: "Files", what: "Object storage", detail: "1.4 GB", state: "ok", monthCents: 3, icon: "box" },
    { kind: "Domain", what: "book.portofastoria.example", detail: "certificate renews itself", state: "ok", monthCents: 12, icon: "link" },
  ],
  /* Production requests a day for the last 30 days, ending today. The backend's line and the bill's hosting line are priced from them. */
  traffic: [4270, 4640, 4430, 4350, 4860, 3650, 3410, 4870, 5440, 5410, 5090, 5460, 4290, 4100, 5510, 6090, 6400, 5970, 6020, 4830, 4850, 6280, 6630, 7270, 6990, 6670, 5250, 5560, 7220, 7190],
  /* A deploy with a migration takes a restore point of the production database first. */
  deploys: [
    { v: "v41", storage: "databaseAndFiles", what: "Import NOAA tide tables", minutesAgo: 1440, by: "Mara Okafor", state: "live", migration: true },
    { v: "v40", storage: "database", what: "Fix double booking on back-to-back stays", minutesAgo: 2840, by: "Mara Okafor", state: "ok" },
    { v: "v39", storage: "database", what: "Checkout with deposit", minutesAgo: 4300, by: "Jonas Lind", state: "ok", migration: true },
  ],
  secrets: [{ name: "STRIPE_SECRET_KEY", env: "Production" }, { name: "STRIPE_WEBHOOK_SECRET", env: "Production" }, { name: "NOAA_TOKEN", env: "Production" }, { name: "NOAA_TOKEN", env: "Preview" }],
  targets: [
    { id: "web", name: "Web", icon: "globe", state: "ok", status: "Live", detail: "book.portofastoria.example", needs: [] },
    { id: "pwa", name: "Installable web app", icon: "phone", state: "ok", status: "Live", detail: "Add to Home Screen, offline shell", needs: [] },
    { id: "ios", name: "iOS", icon: "apple", state: "run", status: "Build 14 archiving", detail: "TestFlight, then the App Store", needs: [["Apple Developer membership", true], ["App Store Connect API key", true], ["App record created", true], ["Privacy answers", true]] },
    { id: "android", name: "Android", icon: "android", state: "run", status: "Bundle building", detail: "Play testing, then Google Play", needs: [["Play Console account", true], ["Play API access", true], ["Play app record", true]] },
    { id: "macos", name: "macOS", icon: "desktop", state: "off", status: "Not set up", detail: ".app in a .dmg, notarized", needs: [["Developer ID certificate", false]] },
    { id: "windows", name: "Windows", icon: "desktop", state: "off", status: "Not set up", detail: ".exe installer", needs: [["Code signing certificate", false]] },
  ],
  /* App builds. A running one carries its phases ([name, seconds]), where it is in them, the target it belongs to and what it reads when done. */
  builds: [
    { id: "b-14", target: "ios", owner: "ios", n: 14, state: "run", secs: 242, costCents: 0, where: "mac-1", step: "Archive", phases: [["Archive", 290], ["Sign", 12], ["Upload", 30]], phase: 0, phaseSecs: 242, done: "In TestFlight" },
    { id: "b-13", target: "ios", n: 13, state: "ok", secs: 598, costCents: 0, where: "mac-1", step: "In TestFlight" },
    { id: "b-12", target: "ios", n: 12, state: "ok", secs: 640, costCents: 0, where: "mac-1", step: "Replaced by 13" },
    { id: "b-11", target: "ios", n: 11, state: "ok", secs: 562, costCents: 0, where: "mac-1", step: "Replaced by 12" },
    { id: "b-9", target: "android", owner: "android", n: 9, state: "run", secs: 118, costCents: 1, where: "hb-5", step: "Bundle", phases: [["Bundle", 150], ["Sign", 8], ["Upload", 20]], phase: 0, phaseSecs: 118, done: "In Play testing" },
    { id: "b-8", target: "android", n: 8, state: "ok", secs: 301, costCents: 2, where: "hb-5", step: "In Play testing" },
  ],

  containers: [
    { id: "hb-2", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "busy", thread: "t1", idleSecs: 0, billedSecs: 2760, rate: VC_RATES["4 vCPU, 8 GB"], start: "snapshot", startSecs: 4 },
    { id: "hb-3", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "ready", thread: "t2", idleSecs: 410, billedSecs: 11400, rate: VC_RATES["4 vCPU, 8 GB"], start: "snapshot", startSecs: 3 },
    { id: "hb-4", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "hibernated", thread: "t4", idleSecs: 0, billedSecs: 6900, rate: 0, start: "snapshot", startSecs: 4, asleepMin: 14 },
    { id: "hb-c482", role: "Check", size: "4 vCPU, 8 GB", state: "busy", thread: "t1", idleSecs: 0, billedSecs: 131, rate: VC_RATES["4 vCPU, 8 GB"], start: "snapshot", startSecs: 3 },
    { id: "hb-5", role: "Android build", size: "8 vCPU, 16 GB", state: "busy", thread: "t7", idleSecs: 0, billedSecs: 360, rate: VC_RATES["8 vCPU, 16 GB"], start: "snapshot", startSecs: 5 },
    { id: "hb-6", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "busy", thread: "t3", idleSecs: 0, billedSecs: 540, rate: VC_RATES["4 vCPU, 8 GB"], start: "warm pool", startSecs: 1 },
    { id: "mac-1", role: "Mac runner", size: "M4, 8 cores", state: "busy", thread: null, idleSecs: 0, billedSecs: 242, rate: VC_RATES["M4, 8 cores"], start: "pool", startSecs: 12 },
    { id: "hb-7", role: "Warm spare", size: "4 vCPU, 8 GB", state: "ready", thread: null, idleSecs: 95, billedSecs: 95, rate: VC_RATES["4 vCPU, 8 GB"], start: "snapshot", startSecs: 4 },
    { id: "hb-1", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "hibernated", thread: "t5", idleSecs: 0, billedSecs: 4250, rate: 0, start: "cold", startSecs: 48, asleepMin: 1430 },
  ],
  rates: VC_RATES,
  containerPolicy: { idleMin: 10, keepDays: 7, warmSpares: 1, maxParallel: 8 },
  sweeps: [
    { minutesAgo: 14, what: "Put an idle agent workspace to sleep", box: "hb-4" },
    { minutesAgo: 1430, what: "Put an idle agent workspace to sleep", box: "hb-1" },
    { minutesAgo: 2880, what: "Deleted 3 previews older than 7 days", savedCents: 0 },
    { minutesAgo: 4320, what: "Deleted 2 machines asleep for 7 days", savedCents: 0 },
    { minutesAgo: 4320, what: "Expired 1.8 GB of build cache unused for 14 days", savedCents: 3 },
  ],

  cache: {
    hitRate: 0.94, savedMin: 412, sizeMb: 6840, capMb: 20000,
    kinds: [
      { name: "Installed packages", what: "node_modules image", sizeMb: 2210, hits: 318, keepDays: 14, restoreSecs: 3 },
      { name: "Package store", what: "pnpm store", sizeMb: 1730, hits: 41, keepDays: 30, restoreSecs: 9 },
      { name: "Build outputs", what: "Turborepo cache", sizeMb: 960, hits: 1204, keepDays: 14, restoreSecs: 1 },
      { name: "Proof and model results", what: "Quint and Dafny", sizeMb: 310, hits: 877, keepDays: 30, restoreSecs: 1 },
      { name: "Browsers", what: "Playwright Chromium, WebKit", sizeMb: 890, hits: 96, keepDays: 30, restoreSecs: 4 },
      { name: "Mobile toolchains", what: "Gradle, CocoaPods", sizeMb: 740, hits: 22, keepDays: 30, restoreSecs: 6 },
    ],
    week: [0.81, 0.88, 0.9, 0.93, 0.92, 0.95, 0.94],
  },

  repo: {
    clone: "https://git.slop.tech/tidewater/harbor-booking.git", sizeMb: 48, mirror: { on: false, target: "github.com/tidewater/harbor-booking" },
    commits: [
      { id: "e4b7a10", what: "Sort unpaid deposits to the top of the report", by: "Claude Code", thread: "t4", minutesAgo: 24 },
      { id: "8d1f2c4", what: "Add the harbormaster daily report with a print view", by: "Claude Code", thread: "t4", minutesAgo: 95 },
      { id: "c0a93be", what: "Show tide height at arrival on each booking", by: "Antigravity", thread: "t5", minutesAgo: 1440 },
      { id: "71be0a2", what: "Free the checkout day for the next arrival", by: "Claude Code", thread: "t6", minutesAgo: 2840 },
      { id: "3f6a7d9", what: "Hold a berth for 15 minutes while the deposit is paid", by: "Codex CLI", thread: null, minutesAgo: 4300 },
    ],
    files: [["spec/", "4 areas, 5 stories, 12 rules"], ["apps/app/", "React, 62 files"], ["apps/api/", "Worker, 18 files"], ["packages/ui/", "24 components"], ["prototype/", "version 4"], ["alchemy.run.ts", "deploy"]],
    changeFiles: { t4: [["spec/reports/index.md", 96, 0], ["apps/app/src/report/DailyReport.tsx", 118, 0], ["apps/app/src/report/print.css", 41, 0], ["apps/api/src/report.vibe", 57, 12], ["apps/app/src/nav.tsx", 0, 28]] },
  },

  billing: {
    month: "December", day: 2, spentCents: 0, capCents: 10000, card: "Card ending 4242", stop: null, trial: null,
    planCents: Studio.planPrice, planIncludedCents: Studio.includedPerBuilder, markup: VC_MARKUP, key: null, keyOff: { provider: 0, markup: 0 },
    term: { end: "January 2", receipts: [{ id: "december", seats: ["mara", "jonas", "priya"], amount: 7500, credit: 11250 }] },
    lines: [
      { cat: "Containers", what: "Agent and build boxes", unit: "hours", icon: "box" },
      { cat: "Mac runners", what: "iOS and macOS builds", unit: "minutes", icon: "desktop" },
      { cat: "Windows runners", what: "Windows builds", unit: "minutes", icon: "desktop" },
      { cat: "Devices", what: "Simulator, emulator and browser sessions", unit: "minutes", icon: "phone" },
      { cat: "Checks", what: "Check containers", unit: "hours", icon: "runs" },
      { cat: "Hosting", what: "Requests, compute, database", unit: "apps", icon: "globe" },
      { cat: "Cache", what: "Build cache", unit: "GB", icon: "cache" },
      { cat: "Inference", what: "Studio API key, your own bill", qty: "$14.20 at Anthropic", own: true, icon: "agents" },
      { cat: "Custom domains", what: "Names you own, with certificates", unit: "domains", icon: "link" },
    ],
    /* What December metered that no project's records still list (their boxes and sessions are gone): [line, project, what, day, quantity in the line's unit, price-list row, cents when not priced by a row].
       Everything else is read from the records of each project: its containers, Mac builds, device sessions, checks, hosting, cache and domain, each on the day it carries. */
    earlier: [
      ["Containers", "harbor", "Agent workspaces for 4 planning threads", 1, 18],
      ["Devices", "harbor", "iPhone 17 simulator, build 12", 1, 8],
      ["Devices", "harbor", "Pixel 9 emulator, build 8", 1, 6],
      ["Checks", "harbor", "38 checks", 1, 2.6],
      ["Checks", "fieldnotes", "9 checks", 1, 1.2],
      ["Checks", "fieldnotes", "Store build check", 1, 1.139],
      ["Inference", "harbor", "Studio API key", 2, 0, null, 0],
    ],
    daily: [190, 122, 264, 408, 0, 0, 88, 176, 240, 330, 140, 0, 0, 96, 210, 284, 316, 402, 0, 0, 268, 446, 512, 478, 560, 0, 0, 884, 1406, 1778],
    invoices: [["November", 9612, "paid", 5510, 4500, 1500], ["October", 3890, "paid", 2409, 1500, 500], ["September", 2204, "paid", 1004, 1500, 500]],
    /* The wallet's own history, newest first: top-ups in, and each closed month's usage past what the plan included out. November's bill was the plan on the card and this on the wallet. */
    ledger: [
      { minutesAgo: 2021, cents: -5112, what: "November past 50.00 points included", month: "November" },
      { minutesAgo: 20000, cents: 3750, cashCents: 2500, what: "Card ending 4242" },
      { minutesAgo: 42000, cents: 7500, cashCents: 5000, what: "Card ending 4242" },
    ],
    fixed: [],
  },
  prices: VC_PRICES,
  plans: [
    { id: "trial", name: "Trial", price: 0, per: "30 days", gives: ["16.67 trial points", "No card", "Stops at zero"] },
    { id: "builder", name: "Builder", price: Studio.planPrice / 100, includedCents: Studio.includedPerBuilder, per: "builder / month", gives: ["Generation uses points", "125.00 shared points each month", "Unlimited projects and client reviewers"] },
  ],

  team: [
    { ...VC_MARA, role: "Owner", seat: "mara", lastMin: 0 },
    { name: "Jonas Lind", email: "jonas@tidewater.example", role: "Admin", seat: "jonas", lastMin: 55 },
    { name: "Priya Raman", email: "priya@tidewater.example", role: "Developer", seat: "priya", lastMin: 1300 },
    { name: "Ana Souza", email: "ana@tidewater.example", role: "Billing", lastMin: 7000 },
  ],
  roles: [["Owner", "Everything, including closing the organization"], ["Admin", "Everything a Developer can do, plus members, secrets, domains, approving production and deleting projects. Sees billing but cannot change it."], ["Developer", "Build, preview, ask for production"], ["Billing", "Top-ups, card, invoices, caps and deal keys"], ["Reviewer", "Comment on shared prototypes, no account"]],
  /* The record: who did what, when and from which channel (web, phone, telegram, agent, staff). Kept 12 months. */
  audit: [
    { icon: "key", what: "Set NOAA_TOKEN in Harbor Booking for both environments", by: "Jonas Lind", channel: "web", minutesAgo: 1600 },
    { icon: "shield", what: "Approved: Remove STRIPE_TEST_KEY from Harbor Booking", by: "Mara Okafor", channel: "phone", minutesAgo: 2880 },
    { icon: "key", what: "Set PUSH_KEY in Fieldnotes for both environments", by: "Jonas Lind", channel: "web", minutesAgo: 3000 },
    { icon: "team", what: "Changed Ana Souza's role to Billing", by: "Mara Okafor", channel: "web", minutesAgo: 7100 },
    { icon: "key", what: "Set STRIPE_WEBHOOK_SECRET in Harbor Booking for Production", by: "Mara Okafor", channel: "web", minutesAgo: 12000 },
    { icon: "key", what: "Set STRIPE_SECRET_KEY in Harbor Booking for Production", by: "Mara Okafor", channel: "web", minutesAgo: 12000 },
    { icon: "receipt", what: "Added $25.00 to the wallet from card 4242", by: "Mara Okafor", channel: "web", minutesAgo: 20000 },
    { icon: "key", what: "Set STRIPE_SECRET_KEY in Harbor Booking for Production", by: "Mara Okafor", channel: "web", minutesAgo: 26000 },
    { icon: "eye", what: "slop.tech support opened Tidewater Studio read-only", by: "slop.tech support", channel: "staff", minutesAgo: 30200 },
  ],
  /* What reached the builder's channels without waiting on them: a reviewer's comment, reply or verdict. */
  notices: [],

  prefs: {
    theme: "system",
    channels: [{ id: "push", name: "Phone", on: true }, { id: "telegram", name: "Telegram", on: true }, { id: "email", name: "Email", on: false }],
    phones: [{ name: "iPhone", pairedDays: 38 }], telegram: "@mara_okafor",
    quiet: { on: true, from: "22:00", to: "07:00" },
    approve: { production: "always", stores: "always", desktop: "ask", deletes: "ask", restores: "always", secrets: "ask", spendCents: 500 },
    passkeys: [{ name: "MacBook Pro Touch ID", addedDays: 40 }, { name: "iPhone Face ID", addedDays: 38 }],
  },

  /* Staff console. */
  keys: [
    { code: "VC-FRIENDS-9Q2M", kind: "unlimited", label: "Design partners", capCents: 20000, uses: 8, limit: 12, expires: "2027-06-30", state: "active" },
    { code: "VC-LAUNCH-0050", kind: "percent", percent: 50, label: "Launch week", capCents: 0, uses: 499, limit: 500, expires: "2027-01-15", state: "active" },
    { code: "VC-EDU-0030", kind: "percent", percent: 30, label: "Students", capCents: 0, uses: 61, limit: 1000, expires: "2027-08-31", state: "active" },
    { code: "VC-PILOT-ASTO", kind: "unlimited", label: "Port of Astoria pilot", capCents: 10000, uses: 1, limit: 1, expires: "2027-03-01", state: "revoked" },
  ],
  /* Each organization's month: what its providers charged (costCents) and its deal key. Its revenue is its bill, worked out as #usage works out this one's; a trial pays nothing. */
  tenants: [
    { id: "org-101", name: "Bay Works", slug: "bay-works", plan: "No plan", builders: 1, containers: 0 },
    { id: "org-102", name: "Tidewater Studio", slug: "tidewater", plan: "Builder", builders: 3, suspended: false, costCents: 0, flag: "" },
    { id: "org-103", name: "Northlight Labs", slug: "northlight", plan: "Builder", builders: 7, suspended: false, costCents: 15350, containers: 14, flag: "" },
    { id: "org-104", name: "kite.dev", slug: "kite-dev", plan: "Trial", builders: 1, suspended: false, costCents: 417, containers: 0, flag: "stopped at zero" },
    { id: "org-105", name: "Brightwater Co-op", slug: "brightwater", plan: "Builder", key: "VC-FRIENDS-9Q2M", builders: 2, suspended: false, costCents: 6120, containers: 3, flag: "" },
  ],
  platform: { tenants: 412, activeContainers: 287, monthRevenueCents: 2184000, monthCostCents: 1702000 },
};

/* A service or Postgres is charged a monthly fee quoted from the price-list rows and accepted before it starts, with the markup apart. */
const VC_ESTIMATE = (use) => {
  const provider = Math.round(use.reduce((n, [item, used]) => n + VC_PRICES.find((p) => p.item === item).provider * used, 0) * 100);
  return { provider, markup: VC_PRICED(provider) - provider, total: VC_PRICED(provider) };
};
const VC_STAGES = (note, secs = [3, 2, 4, 22, 6, 9, 70, 26, 24, 6]) => ["restore", "gen", "model", "simulate", "replay", "types", "proof", "tests", "explore", "preview"].map((name, i) => [name, "ok", secs[i], i === 9 ? note : ""]);
const VC_IDLE_DEVICES = () => [["ios", "iPhone 17", "iOS Simulator"], ["android", "Pixel 9", "Android Emulator"], ["browser", "Chromium", "Browser use"], ["desktop", "macOS desktop", "Computer use"]]
  .map(([id, name, kind]) => ({ id, name, kind, state: "off", secs: 0, by: "", steps: [], costCents: 0, step: 0, idleSecs: 0 }));

/* Harbor Booking's records, completed: what each place shows beyond the lists above. day is the December day a box, build, session or check was metered on. */
(() => {
  const s = VC_SEED;
  s.storyDrafts = {
    notify: {
      title: "Remind a boater before arrival", as: "As a boater, I want a reminder the day before I arrive, so that I know my slip and the tide.",
      rules: [
        { title: "Every stay arriving tomorrow has exactly one reminder", kind: "always", state: "ok", quint: "pure def alwaysRemindedOnce(m: Marina): bool =\n  m.stays.select(s => s.arrive == m.today + 1).every(s => reminders(m, s.id) == 1)" },
        { title: "A reminder names the berth and the tide at arrival", kind: "law", state: "ok", quint: "pure def lawReminderComplete(r: Reminder, s: Stay): bool =\n  r.berth == s.berth and r.tide == tideAt(s.arrive)" },
      ],
      diagram: { states: ["Booked", "Reminded", "Arrived"], start: 0, edges: [{ from: 0, to: 1, label: "remind", guard: "day before", rule: [0, 0] }, { from: 1, to: 2, label: "arrive" }] },
    },
  };
  /* A comment belongs to one version (v), carries replies, and names the version that fixed it (fixedIn). A version lists the comments it fixed and, once a newer one exists, keeps its outcome.
     canvas names the hand-drawn screen of this app; any other project's is sketched from design.screen. */
  s.design.canvas = "harbor";
  s.design.versions.forEach((v) => { v.fixes = []; if (v.n < 4) v.outcome = "approved"; });
  s.design.comments.forEach((c) => { c.v = 4; c.replies = []; });
  s.design.comments[2].replies.push({ by: "Dale Whitcombe", text: "Agreed. I print it at six every morning." });
  const CACHED = { "r-482": ["gen", "model", "replay"], "r-481": ["gen", "model"], "r-479": ["gen", "model", "replay"] };
  s.runs.forEach((r) => {
    Object.assign(r, { cached: CACHED[r.id] || [], day: 2 });
    r.env = r.trigger === "merge" ? "production" : (s.envs.find((e) => e.id === `preview-${r.thread}`) || {}).id;
  });
  s.runTraces = {
  };
  s.devices.forEach((d) => Object.assign(d, { step: d.state === "ok" ? d.steps.length : 0, idleSecs: 0, day: d.secs ? 2 : 0 }));
  for (const d of s.devices.filter((item) => item.id === "ios" || item.id === "browser")) {
    d.recordingForLatest = true;
    d.recording = { ...d, steps: d.steps.slice() };
  }
  s.devices.find((d) => d.id === "desktop").script = ["Open Harbor Booking", "Sign in as harbormaster", "Open daily report", "Print the report"];
  s.containers.forEach((c) => { c.day = c.thread === "t5" ? 1 : 2; });
  s.builds.forEach((b) => { b.day = b.state === "run" ? 2 : 1; });
  s.builds.push({ id: "b-41", target: "web", n: 41, state: "ok", secs: 38, costCents: 1, where: "hb-1", step: "Deployed" });
  s.containersDeleted = 2;
  Object.assign(s.cache, {
    readers: [["Containers", 1310], ["Checks", 1105], ["Your machine", 143]],
    start: { cached: [["Snapshot", 2], ["212 MB restored", 1]], cold: [["Install", 26], ["Browsers", 12], ["Toolchains", 10]] },
  });
  /* sizes: megabytes per entry of files, in the same order, summing to sizeMb. shapes: the files a thread touched, as weights of its added and removed lines; "*" for any other.
     rules: a thread that added a rule, its spec and the rule's title. lines: a thread that changed code only, the lines. fixes: what a client's comment changed in the prototype. */
  Object.assign(s.repo, {
    sizes: [2, 22, 6, 9, 9, 0.004],
    shapes: {
      t1: [["spec/booking/index.md", 3, 0], ["apps/app/src/calendar/BerthCalendar.tsx", 5, 6], ["apps/app/src/calendar/drag.ts", 4, 0], ["apps/api/src/stays.vibe", 2, 4]],
      t2: [["spec/payments/index.md", 5, 1], ["apps/api/src/deposits.vibe", 4, 3]],
      t3: [["apps/mobile/ios/App/Assets.xcassets/AppIcon.appiconset/Contents.json", 2, 0], ["apps/mobile/ios/App/LaunchScreen.storyboard", 3, 1], ["apps/mobile/store/privacy.json", 2, 0]],
      t7: [["apps/mobile/android/app/src/main/res/mipmap-anydpi/ic_launcher.xml", 2, 0], ["apps/mobile/store/play-listing.md", 3, 1]],
      t5: [["apps/api/src/noaa.vibe", 4, 0], ["apps/api/src/tides.vibe", 4, 1], ["apps/app/src/booking/Arrival.tsx", 2, 2]],
      t6: [["spec/booking/index.md", 2, 1], ["apps/api/src/stays.vibe", 1, 3]],
      "*": [["prototype/report.html", 3, 2], ["apps/app/src/report/DailyReport.tsx", 2, 1]],
    },
    rules: { t1: ["booking", "A stay moves only to a berth the boat fits"], t2: ["payments", "A refund never exceeds what was paid"], t4: ["reports", "Every stay arriving today is on the report exactly once"], t6: ["booking", "Checkout day is free for the next arrival"] },
    lines: { t5: { path: "apps/app/src/booking/Arrival.tsx", kept: ["export const Arrival = ({ stay }: { stay: Stay }) => (", "  <li>", "    <b>{stay.boat}</b>"], removed: ["    <span>{stay.berth}</span>"], added: ['    <span className="num">{stay.berth}</span>', "    <Tide at={stay.arrive} />"] } },
    fixes: {
      1: { kept: ["  const arrivals = stays.filter((s) => s.arrive === today);"], removed: [], added: ["  arrivals.sort((a, b) => a.paid - b.paid);"] },
      2: { kept: ['<section class="calendar">'], removed: ["  <h2>Berth calendar</h2>"], added: ["  <h2>Slip calendar</h2>"] },
    },
  });
  s.ship = {
    domains: [{ name: "book.portofastoria.example", state: "ok" }],
    errors: [0, 0, 1, 0, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 2, 0, 0, 0, 1, 0, 0, 3, 0, 0, 1, 0],
    /* [table, rows now, rows added a day, minutes since the migration that made it] */
    db: { tables: [["Stays", 1284, 18], ["Berths", 240, 0], ["Deposits", 61, 20, 4300], ["Tides", 8760, 0, 1440]], taken: [], copy: null },
    /* A long-running process the booking spec asks for: off until started, then awake, and asleep after it idles. */
    service: { kind: "Service", what: "Tide feed worker", spec: "spec/booking", state: "off", idleSecs: 0, icon: "cloud", use: [["CPU", 0.05], ["Memory", 0.25], ["Disk", 0.5], ["Egress", 1]] },
    logs: [["09:41:07", "GET", "/api/slips?from=2026-12-12", 200, 4], ["09:41:09", "POST", "/api/stays", 201, 11], ["09:41:12", "POST", "/api/deposits", 402, 9], ["09:41:30", "GET", "/report/today", 200, 6], ["09:41:31", "GET", "/api/tides/astoria", 200, 3]],
  };
  s.ship.service.monthCents = VC_ESTIMATE(s.ship.service.use).total;
})();

/* Fieldnotes: a phone app for the dock crews, merged and checked, whose first store builds wait on its cap. */
VC_SEED.records = {};
VC_SEED.records.fieldnotes = {
  goal: null, activity: [],
  threads: [
    { id: "f2", title: "Photos on a note", by: "mara@tidewater.example", state: "done", account: "a1", container: null, branch: "photos", costCents: 0, startedMin: 1620, endedMin: 1500, summary: "Merged. Photos queue offline with their note.", diff: [212, 14] },
    { id: "f1", title: "Queue notes offline and sync", by: "mara@tidewater.example", state: "done", account: "a2", container: null, branch: "offline-queue", costCents: 0, startedMin: 3100, endedMin: 2950, summary: "Merged. Notes written off the dock sync when signal returns.", diff: [348, 31] },
  ],
  messages: {
    root: [
      { from: "me", text: "Crews lose signal on the outer docks. Queue notes offline and sync them when it returns, photos included." },
      { from: "agent", text: "Both pieces are merged. The iOS and Android builds you started wait on the spend cap." },
      { from: "agent", needs: true },
    ],
    f1: [{ from: "agent", text: "Merged. A note written with no signal is queued and sent in order when the phone is back online." }],
    f2: [{ from: "agent", text: "Merged. Photos wait in the same queue as their note." }],
  },
  prd: [
    { id: "overview", title: "What this is", stories: [],
      body: "Dock crews at Tidewater write inspection notes on their phones, often where there is no signal. Fieldnotes keeps each note and its photos on the phone until it can send them." },
    { id: "offline", title: "Writing without signal", stories: [["notes", "Write a note offline"]],
      body: "A note written with no signal is saved on the phone and sent, in the order it was written, when the signal returns. Nothing is lost if the app is closed." },
    { id: "photos", title: "Photos", stories: [["notes", "Attach photos"]],
      body: "A note carries up to 10 photos. Photos wait in the same queue as their note and are never sent without it." },
    { id: "stores", title: "On the crews' phones", stories: [],
      body: "The app ships to the App Store and Google Play, for the crews' own phones." },
  ],
  specs: [
    { id: "notes", path: "spec/notes/index.md", title: "Notes", prd: ["offline", "photos"],
      diagram: { states: ["Draft", "Queued", "Sent"], start: 0, edges: [
        { from: 0, to: 1, label: "save", guard: "no signal", rule: [0, 0] },
        { from: 1, to: 2, label: "send", guard: "in order", rule: [0, 1] },
        { from: 0, to: 2, label: "send", guard: "signal", rule: [1, 0], below: true },
      ] },
      stories: [
        { title: "Write a note offline", as: "As a dock hand, I want to write a note with no signal, so that no inspection is lost.", rules: [
          { title: "A saved note is never lost", kind: "always", state: "ok", quint: "pure def alwaysKept(q: Queue): bool =\n  q.saved.every(n => q.queued.contains(n) or q.sent.contains(n))" },
          { title: "Queued notes are sent in the order they were written", kind: "step", state: "ok", quint: "pure def stepInOrder(before: Queue, after: Queue): bool =\n  sentOrder(after).isPrefixOf(writtenOrder(before))" },
        ] },
        { title: "Attach photos", as: "As a dock hand, I want photos on a note, so that the office sees the damage.", rules: [
          { title: "A photo is never sent before its note", kind: "always", state: "ok", quint: "pure def alwaysNoteFirst(q: Queue): bool = q.sentPhotos.every(p => q.sent.contains(p.note))" },
          { title: "A note carries at most 10 photos", kind: "always", state: "ok", quint: "pure def alwaysTenAtMost(n: Note): bool = n.photos.length() <= 10" },
        ] },
      ] },
  ],
  storyDrafts: {},
  design: {
    versions: [{ n: 2, thread: "f2", revision: "r-31", minutesAgo: 1500, by: "Claude Code", note: "Photos on a note", fixes: [1] }, { n: 1, thread: "f1", revision: "r-29", minutesAgo: 2950, by: "Codex CLI", note: "Offline queue", fixes: [], outcome: "approved" }],
    share: { on: true, url: "review.slop.tech/r/fieldnotes-3pk8", expires: "never", views: 6 },
    reviewers: [{ name: "Kai Moreno", org: "Tidewater docks", lastSeenMin: 1440, verdict: "approved" }],
    comments: [{ n: 1, panel: "waiting to send", x: 50, y: 18, by: "Kai Moreno", text: "Show how many notes are still waiting to send.", state: "resolved", thread: null, minutesAgo: 2700, v: 2, fixedIn: 2, replies: [] }],
    screen: { phone: true, nav: ["Notes", "Queue"], panels: [
      { title: "Today", rows: [["Pier 3, cleat loose", "3 photos"], ["Fuel dock hose", "1 photo"], ["Gate B latch", ""]] },
      { title: "Waiting to send", rows: [["Pier 7 piling", "queued"], ["Ramp lights", "queued"]], badge: 2 },
      { title: "New note", rows: [["Where", "Pier 5"], ["Photos", "2 of 10"], ["Save", ""]] },
    ] },
  },
  runs: [
    { id: "r-32", title: "main · Photos on a note", thread: "root", trigger: "merge", state: "ok", secs: 201, cacheHit: 0.94, box: "fn-c32", cached: ["gen", "model"], env: "preview-root", stages: VC_STAGES("main.fieldnotes.preview", [3, 2, 4, 22, 6, 9, 76, 33, 40, 6]) },
    { id: "r-31", title: "Photos on a note", thread: "f2", trigger: "merge", state: "ok", secs: 196, cacheHit: 0.93, box: "fn-c31", cached: ["gen", "model"], env: "preview-f2", day: 1, stages: VC_STAGES("photos.fieldnotes.preview", [3, 2, 4, 21, 6, 9, 74, 33, 38, 6]) },
    { id: "r-30", title: "Photos on a note", thread: "f2", trigger: "push", state: "ok", secs: 204, cacheHit: 0.9, box: "fn-c30", cached: ["gen"], env: "preview-f2", day: 1, stages: VC_STAGES("photos.fieldnotes.preview", [3, 2, 4, 23, 6, 10, 79, 33, 38, 6]) },
    { id: "r-29", title: "Queue notes offline and sync", thread: "f1", trigger: "merge", state: "ok", secs: 188, cacheHit: 0.87, box: "fn-c29", cached: [], day: 1, stages: VC_STAGES("", [4, 2, 4, 20, 6, 9, 70, 31, 36, 6]) },
  ],
  runTraces: {},
  devices: VC_IDLE_DEVICES().map((d) => (d.id === "ios" || d.id === "android"
    ? Object.assign(d, { thread: "f2", state: "ok", secs: d.id === "ios" ? 1320 : 1080, by: "Claude Code", steps: ["Open Fieldnotes", "Turn off the signal", "Write a note with 3 photos", "Turn the signal on", "See it sent"], step: 5, costCents: d.id === "ios" ? 264 : 216, day: 1 })
    : d)),
  envs: [{ id: "preview-root", name: "Preview", url: "main.fieldnotes.preview.slop.tech", state: "ok", version: "v4", deployedMin: 1490, by: "Claude Code", holds: "Photos on a note" },
    { id: "preview-f2", name: "Preview: photos on a note", url: "photos.fieldnotes.preview.slop.tech", state: "ok", version: "v3", deployedMin: 1500, by: "Claude Code" }],
  resources: [
    { kind: "Frontend", what: "Static assets", detail: "", state: "ok", monthCents: 0, icon: "globe" },
    { kind: "Backend", what: "Worker", detail: "", cpuMs: 4, state: "ok", monthCents: 0, icon: "bolt" },
    { kind: "Database", what: "SQLite", detail: "", state: "ok", monthCents: 0, icon: "db" },
    { kind: "Files", what: "Object storage", detail: "photos", state: "ok", monthCents: 0, icon: "box" },
    { kind: "Domain", what: "fieldnotes.slop.tech", detail: "", state: "ok", monthCents: 0, icon: "link" },
  ],
  traffic: Array(30).fill(0),
  deploys: [],
  secrets: [{ name: "PUSH_KEY", env: "Production" }, { name: "PUSH_KEY", env: "Preview" }],
  targets: [
    { id: "ios", name: "iOS", icon: "apple", state: "wait", status: "Build 1 paused at the cap", detail: "TestFlight, then the App Store", needs: [["Apple Developer membership", true], ["App Store Connect API key", true], ["App record created", true], ["Privacy answers", true]] },
    { id: "android", name: "Android", icon: "android", state: "wait", status: "Build 1 paused at the cap", detail: "Play testing, then Google Play", needs: [["Play Console account", true], ["Play API access", true], ["Play app record", true]] },
  ],
  /* Builds asked for while the project is paused wait on their target with the pause word, and start together when builds resume. */
  builds: [
    { id: "b-ios-1", target: "ios", owner: "ios", n: 1, state: "wait", secs: 0, costCents: 0, where: "mac-2", step: "Paused at the cap", phases: [["Archive", 290], ["Sign", 12], ["Upload", 30]], phase: 0, phaseSecs: 0, done: "In TestFlight" },
    { id: "b-android-1", target: "android", owner: "android", n: 1, state: "wait", secs: 0, costCents: 0, where: "fn-2", step: "Paused at the cap", phases: [["Bundle", 150], ["Sign", 8], ["Upload", 20]], phase: 0, phaseSecs: 0, done: "In Play testing" },
  ],
  containers: [
    { id: "fn-1", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "hibernated", thread: "f2", idleSecs: 0, billedSecs: 7800, rate: 0, start: "snapshot", startSecs: 4, asleepMin: 1490, day: 1 },
    { id: "fn-2", role: "Android build", size: "8 vCPU, 16 GB", state: "hibernated", thread: null, idleSecs: 0, billedSecs: 0, rate: 0, start: "snapshot", startSecs: 5, asleepMin: 1490 },
  ],
  containersDeleted: 1,
  sweeps: [{ minutesAgo: 1490, what: "Put an idle agent workspace to sleep", box: "fn-1" }],
  cache: {
    hitRate: 0.89, savedMin: 96, sizeMb: 2950, capMb: 20000,
    kinds: [
      { name: "Installed packages", what: "node_modules image", sizeMb: 1180, hits: 61, keepDays: 14, restoreSecs: 3 },
      { name: "Package store", what: "pnpm store", sizeMb: 640, hits: 12, keepDays: 30, restoreSecs: 7 },
      { name: "Build outputs", what: "Turborepo cache", sizeMb: 210, hits: 188, keepDays: 14, restoreSecs: 1 },
      { name: "Proof and model results", what: "Quint and Dafny", sizeMb: 80, hits: 140, keepDays: 30, restoreSecs: 1 },
      { name: "Mobile toolchains", what: "Gradle, CocoaPods", sizeMb: 840, hits: 9, keepDays: 30, restoreSecs: 6 },
    ],
    week: [0.82, 0.85, 0.86, 0.9, 0.88, 0.9, 0.89],
    readers: [["Containers", 214], ["Checks", 186], ["Your machine", 10]],
    start: { cached: [["Snapshot", 2], ["180 MB restored", 2]], cold: [["Install", 24], ["Browsers", 0], ["Toolchains", 31]] },
  },
  repo: {
    clone: "https://git.slop.tech/tidewater/fieldnotes.git", sizeMb: 21, mirror: { on: false, target: "github.com/tidewater/fieldnotes" },
    commits: [
      { id: "b81e3f0", what: "Queue a note's photos with it", by: "Claude Code", thread: "f2", minutesAgo: 1500 },
      { id: "4c2a9d1", what: "Show how many notes wait to send", by: "Claude Code", thread: "f2", minutesAgo: 1560 },
      { id: "e07b5aa", what: "Queue notes offline and send them in order", by: "Codex CLI", thread: "f1", minutesAgo: 2950 },
    ],
    files: [["spec/", "1 area, 2 stories, 4 rules"], ["apps/app/", "React and Capacitor, 31 files"], ["apps/api/", "Worker, 7 files"], ["alchemy.run.ts", "deploy"]],
    sizes: [1, 15, 5, 0.004],
    changeFiles: {},
    shapes: {
      f1: [["spec/notes/index.md", 4, 0], ["apps/app/src/queue.ts", 6, 1], ["apps/api/src/notes.vibe", 3, 1]],
      f2: [["spec/notes/index.md", 2, 0], ["apps/app/src/NoteEditor.tsx", 5, 2], ["apps/app/src/queue.ts", 2, 1]],
      "*": [["apps/app/src/App.tsx", 2, 1]],
    },
    rules: { f1: ["notes", "Queued notes are sent in the order they were written"], f2: ["notes", "A photo is never sent before its note"] },
    lines: {}, fixes: {},
  },
  ship: { domains: [], errors: Array(30).fill(0), db: { tables: [["Notes", 0, 0], ["Photos", 0, 0]], taken: [], copy: null }, service: null, logs: [] },
};

/* Ledgerline: a small web app in production on its own domain. */
VC_SEED.records.ledgerline = {
  goal: null, activity: [],
  threads: [
    { id: "l1", title: "Moorage statements as PDF", by: "mara@tidewater.example", state: "done", account: "a1", container: null, branch: "statements", costCents: 0, startedMin: 4500, endedMin: 4380, summary: "Merged. Each invoice has a statement to download.", diff: [176, 9], deployed: "v12" },
  ],
  messages: {
    root: [
      { from: "me", text: "Boaters ask for a statement of what they have paid. Add one to each invoice." },
      { from: "agent", text: "Merged and live on ledger.tidewater.example." },
    ],
    l1: [{ from: "agent", text: "Merged. The statement lists every payment and refund on the invoice." }],
  },
  prd: [
    { id: "overview", title: "What this is", stories: [],
      body: "Tidewater bills boaters for moorage each month. Ledgerline sends the invoices, takes the payments and keeps the record a boater can ask for." },
    { id: "invoices", title: "Invoices", stories: [["invoices", "Bill a boater"]],
      body: "Each boater gets one invoice a month for their berth. An invoice is paid once; a refund never exceeds what was paid." },
    { id: "statements", title: "Statements", stories: [["invoices", "Download a statement"]],
      body: "Any invoice has a statement as a PDF, listing every payment and refund on it." },
  ],
  specs: [
    { id: "invoices", path: "spec/invoices/index.md", title: "Invoices", prd: ["invoices", "statements"],
      diagram: { states: ["Sent", "Paid", "Refunded"], start: 0, edges: [
        { from: 0, to: 1, label: "pay", guard: "once", rule: [0, 0] },
        { from: 1, to: 2, label: "refund", guard: "at most paid", rule: [0, 1] },
        { from: 1, to: 1, label: "statement", guard: "every payment", rule: [1, 0] },
      ] },
      stories: [
        { title: "Bill a boater", as: "As the moorage office, I want one invoice a month per berth, so that every boater pays once.", rules: [
          { title: "An invoice is paid at most once", kind: "always", state: "ok", quint: "pure def alwaysPaidOnce(l: Ledger): bool = l.invoices.every(i => payments(l, i.id).length() <= 1)" },
          { title: "A refund never exceeds what was paid", kind: "always", state: "ok", quint: "pure def alwaysRefundWithinPaid(i: Invoice): bool = 0 <= i.refunded and i.refunded <= i.paid" },
        ] },
        { title: "Download a statement", as: "As a boater, I want a statement of what I paid, so that I can show it to my accountant.", rules: [
          { title: "A statement lists every payment and refund on its invoice", kind: "law", state: "ok", quint: "pure def lawStatementComplete(s: Statement, l: Ledger): bool =\n  s.lines == payments(l, s.invoice).concat(refunds(l, s.invoice))" },
        ] },
      ] },
  ],
  storyDrafts: {},
  design: {
    versions: [{ n: 3, thread: "l1", revision: "r-58", minutesAgo: 4380, by: "Claude Code", note: "Statement as PDF", fixes: [] }, { n: 2, minutesAgo: 26000, by: "Claude Code", note: "Refunds", fixes: [], outcome: "approved" }, { n: 1, minutesAgo: 41000, by: "Codex CLI", note: "Invoice list", fixes: [], outcome: "approved" }],
    share: { on: false, url: "review.slop.tech/r/ledgerline-9qd1", expires: "never", views: 3 },
    reviewers: [{ name: "Ruth Calloway", org: "Moorage office", lastSeenMin: 4300, verdict: "approved" }],
    comments: [],
    canvas: "ledgerline",
    screen: { phone: false, nav: ["Invoices", "Statements"], panels: [
      { title: "Invoices", rows: [["Sea Otter, December", "$40.00 refunded"], ["Nordlys, December", "paid"], ["Kittiwake, December", "paid"]] },
      { title: "Statement", rows: [["Sea Otter", "PDF"], ["Payments", "1"], ["Refunds", "1"]] },
      { title: "Statement lines", rows: [["1 Dec, card", "$412.00"], ["2 Dec, refund", "$40.00"]] },
    ] },
  },
  runs: [
    { id: "r-58", title: "Moorage statements as PDF", thread: "l1", trigger: "merge", state: "ok", secs: 141, cacheHit: 0.95, box: "ll-c58", cached: ["gen", "model"], env: "production", stages: VC_STAGES("production", [3, 2, 3, 14, 5, 8, 52, 25, 23, 6]) },
    { id: "r-57", title: "Moorage statements as PDF", thread: "l1", trigger: "push", state: "ok", secs: 150, cacheHit: 0.92, box: "ll-c57", cached: ["gen"], stages: VC_STAGES("statements.ledgerline.preview", [3, 2, 3, 15, 5, 8, 57, 26, 25, 6]) },
  ],
  runTraces: {},
  devices: VC_IDLE_DEVICES().map((d) => (d.id === "browser"
    ? Object.assign(d, { thread: "l1", state: "ok", secs: 52, by: "Claude Code", steps: ["Open an invoice", "Download the statement", "Check each line"], step: 3, costCents: 2 })
    : d)),
  envs: [{ id: "production", name: "Production", url: "ledger.tidewater.example", state: "ok", version: "v12", deployedMin: 4380, by: "Mara Okafor" }],
  resources: [
    { kind: "Frontend", what: "Static assets", detail: "96 files, 0.8 MB", state: "ok", monthCents: 0, icon: "globe" },
    { kind: "Backend", what: "Worker", detail: "", cpuMs: 6, state: "ok", monthCents: 0, icon: "bolt" },
    { kind: "Database", what: "SQLite", detail: "", gb: 0.018, state: "ok", monthCents: 0, icon: "db" },
    { kind: "Files", what: "Object storage", detail: "220 MB of statements", state: "ok", monthCents: 1, icon: "box" },
    { kind: "Domain", what: "ledger.tidewater.example", detail: "certificate renews itself", state: "ok", monthCents: 12, icon: "link" },
  ],
  traffic: [410, 388, 402, 395, 120, 96, 430, 445, 418, 409, 391, 102, 88, 452, 470, 433, 421, 407, 110, 94, 468, 480, 455, 437, 902, 1210, 640, 470, 452, 461],
  deploys: [
    { v: "v12", storage: "databaseAndFiles", what: "Moorage statements as PDF", minutesAgo: 4380, by: "Mara Okafor", state: "live", migration: true },
    { v: "v11", storage: "database", what: "Invoice reminders", minutesAgo: 12000, by: "Jonas Lind", state: "ok" },
    { v: "v10", storage: "database", what: "Refunds", minutesAgo: 26000, by: "Mara Okafor", state: "ok", migration: true },
  ],
  secrets: [{ name: "STRIPE_SECRET_KEY", env: "Production" }],
  targets: [{ id: "web", name: "Web", icon: "globe", state: "ok", status: "Live", detail: "ledger.tidewater.example", needs: [] }],
  builds: [{ id: "b-12", target: "web", n: 12, state: "ok", secs: 31, costCents: 1, where: "ll-1", step: "Deployed" }],
  containers: [{ id: "ll-1", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "hibernated", thread: "l1", idleSecs: 0, billedSecs: 7200, rate: 0, start: "snapshot", startSecs: 4, asleepMin: 4370 }],
  containersDeleted: 0,
  sweeps: [{ minutesAgo: 4370, what: "Put an idle agent workspace to sleep", box: "ll-1" }],
  cache: {
    hitRate: 0.95, savedMin: 58, sizeMb: 1240, capMb: 20000,
    kinds: [
      { name: "Installed packages", what: "node_modules image", sizeMb: 640, hits: 24, keepDays: 14, restoreSecs: 2 },
      { name: "Package store", what: "pnpm store", sizeMb: 310, hits: 6, keepDays: 30, restoreSecs: 5 },
      { name: "Build outputs", what: "Turborepo cache", sizeMb: 190, hits: 77, keepDays: 14, restoreSecs: 1 },
      { name: "Proof and model results", what: "Quint and Dafny", sizeMb: 100, hits: 51, keepDays: 30, restoreSecs: 1 },
    ],
    week: [0.93, 0.94, 0.95, 0.95, 0.96, 0.95, 0.95],
    readers: [["Containers", 92], ["Checks", 58], ["Your machine", 4]],
    start: { cached: [["Snapshot", 2], ["96 MB restored", 1]], cold: [["Install", 18], ["Browsers", 12], ["Toolchains", 0]] },
  },
  repo: {
    clone: "https://git.slop.tech/tidewater/ledgerline.git", sizeMb: 14, mirror: { on: true, target: "github.com/tidewater/ledgerline" },
    commits: [
      { id: "9a4c1e2", what: "Add a statement PDF to each invoice", by: "Claude Code", thread: "l1", minutesAgo: 4380 },
      { id: "51d0b7c", what: "Send a reminder three days before an invoice is due", by: "Codex CLI", thread: null, minutesAgo: 12000 },
      { id: "07f6e3a", what: "Refund up to what was paid", by: "Claude Code", thread: null, minutesAgo: 26000 },
    ],
    files: [["spec/", "1 area, 2 stories, 3 rules"], ["apps/app/", "React, 24 files"], ["apps/api/", "Worker, 11 files"], ["alchemy.run.ts", "deploy"]],
    sizes: [1, 8, 5, 0.004],
    changeFiles: {},
    shapes: { l1: [["spec/invoices/index.md", 2, 0], ["apps/api/src/statement.vibe", 5, 1], ["apps/app/src/Statement.tsx", 4, 0]], "*": [["apps/app/src/App.tsx", 2, 1]] },
    rules: { l1: ["invoices", "A statement lists every payment and refund on its invoice"] },
    lines: {}, fixes: {},
  },
  ship: {
    domains: [{ name: "ledger.tidewater.example", state: "ok" }],
    errors: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 2, 1, 0, 0, 0, 0],
    db: { tables: [["Invoices", 3120, 9], ["Payments", 2870, 8], ["Statements", 410, 6, 4380]], taken: [], copy: null },
    service: null,
    logs: [["09:38:52", "GET", "/invoices?month=2026-12", 200, 5], ["09:39:40", "POST", "/api/payments", 201, 12], ["09:40:15", "GET", "/statements/1182.pdf", 200, 38]],
  },
};

/* The first story and its two rules, linked to the PRD section that holds the prompt, as a project's first thread writes them when it starts; drawn on that thread until it merges. */
const VC_FIRST = (r, p, thread = null) => {
  r.prd[0].stories.push(["app", "Open the app"]);
  r.specs.push({ id: "app", path: "spec/index.md", title: p.name, prd: [r.prd[0].id], ...(thread ? { thread } : {}),
    diagram: { states: ["Closed", "First screen"], start: 0, edges: [{ from: 0, to: 1, label: "open", guard: "anyone", rule: [0, 0] }, { from: 1, to: 1, label: "start", guard: "one way", rule: [0, 1] }] },
    stories: [{ title: "Open the app", as: `As a visitor, I want to open ${p.name}, so that I can start.`, rules: [
      { title: "Anyone can reach the first screen", kind: "sometimes", state: thread ? "off" : "sim", quint: "pure def sometimesOpen(a: App): bool = a.screen == FirstScreen" },
      { title: "The first screen offers exactly one way to start", kind: "always", state: thread ? "off" : "ok", quint: "pure def alwaysOneStart(a: App): bool = a.screen != FirstScreen or a.starts.length() == 1" },
    ] }] });
  r.repo.files[0] = ["spec/", "1 area, 1 story, 2 rules"];
};

/* A new project's records: what creating it provisions without a question. A passing check, a preview, a cache and a repository;
   a PRD section holding the prompt when there is one, with the first story once its first thread writes it. */
const VC_FRESH = (p, prompt, owner, drafted = true) => {
  const slug = p.url.split(".")[0];
  const what = prompt || `${p.name}.`;
  const r = {
    goal: null, threads: [], activity: [], messages: { root: [] },
    prd: prompt ? [{ id: "overview", title: "What this is", stories: [], body: prompt }] : [],
    specs: [],
    storyDrafts: {},
    design: { versions: [], share: { on: false, url: `review.slop.tech/r/${slug}`, expires: "never", views: 0 }, reviewers: [], comments: [],
      screen: { phone: false, nav: [p.name, "Home"], panels: [{ title: p.name, rows: [[what.split(/[.,]/)[0].slice(0, 40), ""], ["Start", ""]] }] } },
    runs: [{ id: "r-1", title: "First version", thread: "root", trigger: "push", state: "ok", secs: 96, costCents: VC_RUN_CENTS(96), cacheHit: 0, box: `${p.short}-c1`, cached: [], env: "preview-root", day: VC_SEED.billing.day, stages: VC_STAGES(`${slug}.preview`, [9, 2, 2, 8, 3, 6, 21, 18, 21, 6]) }],
    runTraces: {},
    devices: VC_IDLE_DEVICES(),
    envs: [{ id: "preview-root", name: "Preview", url: `${slug}.preview.slop.tech`, state: "ok", version: "v1", deployedMin: 0, by: owner }],
    resources: [
      { kind: "Frontend", what: "Static assets", detail: "6 files", state: "ok", monthCents: 0, icon: "globe" },
      { kind: "Backend", what: "Worker", detail: "0k requests", cpuMs: 3, state: "ok", monthCents: 0, icon: "bolt" },
      { kind: "Database", what: "SQLite", detail: "empty", state: "ok", monthCents: 0, icon: "db" },
      { kind: "Domain", what: p.url, detail: "", state: "ok", monthCents: 0, icon: "link" },
    ],
    traffic: Array(30).fill(0),
    deploys: [], secrets: [], builds: [],
    targets: [
      { id: "web", name: "Web", icon: "globe", state: "ok", status: "Preview live", detail: p.url, needs: [] },
      { id: "pwa", name: "Installable web app", icon: "phone", state: "off", status: "Not set up", detail: "Add to Home Screen", needs: [] },
      { id: "ios", name: "iOS", icon: "apple", state: "off", status: "Not set up", detail: "TestFlight, then the App Store", needs: [["Apple Developer membership", false], ["App Store Connect API key", false], ["App record created", false], ["Privacy answers", false]] },
      { id: "android", name: "Android", icon: "android", state: "off", status: "Not set up", detail: "Play testing, then Google Play", needs: [["Play Console account", false], ["Play API access", false], ["Play app record", false]] },
      { id: "macos", name: "macOS", icon: "desktop", state: "off", status: "Not set up", detail: ".app in a .dmg, notarized", needs: [["Developer ID certificate", false]] },
      { id: "windows", name: "Windows", icon: "desktop", state: "off", status: "Not set up", detail: ".exe installer", needs: [["Code signing certificate", false]] },
    ],
    containers: [],
    containersDeleted: 0, sweeps: [],
    cache: { hitRate: 0, savedMin: 0, sizeMb: 180, capMb: 20000, kinds: [{ name: "Installed packages", what: "node_modules image", sizeMb: 180, hits: 1, keepDays: 14, restoreSecs: 3 }],
      week: [0, 0, 0, 0, 0, 0, 0], readers: [["Containers", 1], ["Checks", 1], ["Your machine", 0]], start: { cached: [["Snapshot", 2], ["180 MB restored", 1]], cold: [["Install", 24], ["Browsers", 12], ["Toolchains", 0]] } },
    repo: { clone: `https://git.slop.tech/${p.org}/${slug}.git`, sizeMb: 1, mirror: { on: false, target: `github.com/${p.org}/${slug}` },
      commits: [{ id: "a1c0d3e", what: prompt ? "Start from a prompt" : "Start the project", by: "slop.tech", thread: null, minutesAgo: 0 }],
      files: [["spec/", "the PRD"], ["apps/app/", "React, 6 files"], ["alchemy.run.ts", "deploy"]], sizes: [0.01, 0.9, 0.004],
      changeFiles: {}, shapes: { "PRD and first spec": [["spec/prd.md", 3, 0], ["spec/index.md", 2, 0]], "First screen": [["apps/app/src/App.tsx", 3, 1], ["apps/app/src/screens/First.tsx", 4, 0]], "*": [["apps/app/src/App.tsx", 3, 1], ["spec/index.md", 1, 0]] }, rules: {}, lines: {}, fixes: {} },
    ship: { domains: [{ name: p.url, state: "ok" }], errors: Array(30).fill(0), db: { tables: [["Visits", 0, 0]], taken: [], copy: null }, service: null, logs: [] },
  };
  if (drafted && prompt) VC_FIRST(r, p);
  return r;
};

const VC_FILLER = new Set(["a", "an", "the", "my", "our", "for", "with", "and", "of", "to", "build", "make", "me", "app", "page", "site"]);
const VC_NAME = (prompt) => {
  const words = prompt.toLowerCase().replace(/[^a-z0-9\s-]/g, " ").split(/\s+/).filter(Boolean);
  const own = words.findIndex((w) => w === "my" || w === "our");
  const content = (own >= 0 ? words.slice(own + 1) : words).filter((w) => !VC_FILLER.has(w));
  return content.length ? content.slice(0, 2).map((w) => w[0].toUpperCase() + w.slice(1)).join(" ") : "New project";
};

/* What creating a project made, as its agent reports it. */
const VC_MADE = (r) => {
  const sp = r.specs[0];
  const rules = sp ? sp.stories[0].rules : [];
  const t = sp && sp.thread && r.threads.find((x) => x.id === sp.thread);
  return [`PRD, ${VC.ui.plural(r.prd.length, "section")}`, !sp ? "First story, not written yet" : t ? `First story, being written on ${t.title}` : `First story, ${rules.filter((x) => x.state === "ok").length} of ${rules.length} proved`];
};

/* An organization's month, worked out from the records of every one of its projects, so every screen that shows a number shows the same one:
   each project's hosting from its traffic, and each line, project and day of the bill from the meter readings. */
const VC_DERIVE = (o) => {
  const price = (item) => VC_PRICES.find((p) => p.item === item).provider * 100;
  const sum = (list) => list.reduce((n, x) => n + x, 0);
  const b = o.billing;
  const DEFAULT = { Containers: "Container, 4 vCPU and 8 GB", "Mac runners": "Mac runner", "Windows runners": "Windows runner", Devices: "Simulator or emulator session", Checks: "Container, 4 vCPU and 8 GB", Cache: "Cache", "Custom domains": "Custom domain", Hosting: "App" };
  const TARGET = { ios: "iOS", macos: "macOS", windows: "Windows" };
  const PER = { hours: 1, minutes: 1, GB: b.day / 30, domains: 1, apps: 1 };
  const reading = (line, project, what, day, qty, item = DEFAULT[line], cents) => {
    const unit = b.lines.find((l) => l.cat === line).unit;
    const per = item === "Browser session" ? 1 / 60 : PER[unit];
    const row = VC_PRICES.find((p) => p.item === item);
    const fixed = row?.via === "boat.dev" ? undefined : Math.round(cents ?? qty * row.provider * 100 * per);
    const { provider, markup, rounding } = VC_METER(row, qty * per, fixed);
    return { line, project, what, day, qty, costCents: provider, markupCents: markup + rounding, roundingCents: rounding };
  };
  const sizeOf = (box) => (box.size === "8 vCPU, 16 GB" ? "Container, 8 vCPU and 16 GB" : "Container, 4 vCPU and 8 GB");
  const all = [[o.here, o], ...Object.entries(o.records)].filter(([id]) => id);
  const readings = all.flatMap(([id, r]) => {
    const requests = sum(r.traffic);
    const backend = r.resources.find((x) => x.kind === "Backend");
    const live = r.envs.find((e) => e.id === "production");
    if (backend && live) {
      backend.detail = `${Math.round(requests / 1000)}k requests, ${backend.cpuMs} ms median`;
      backend.providerCents = Math.round((requests / 1e6) * price("Requests") + ((requests * backend.cpuMs) / 1e6) * price("Compute"));
      backend.monthCents = VC_PRICED(backend.providerCents);
      const db = r.resources.find((x) => x.kind === "Database" && x.gb != null);
      if (db) {
        db.detail = `${Math.round(db.gb * 1000)} MB, ${Math.round(requests / 1000)}k rows written`;
        db.providerCents = Math.round((requests / 1e6) * (price("Database writes") + price("Database requests") + 20 * price("Database reads")) + db.gb * price("Database storage"));
        db.monthCents = VC_PRICED(db.providerCents);
      }
    }
    const hosting = sum(r.resources.filter((x) => x.kind !== "Domain").map((x) => x.providerCents ?? x.monthCents));
    const domain = r.resources.find((x) => x.kind === "Domain" && x.monthCents);
    r.runs.forEach((x) => { x.costCents = VC_RUN_CENTS(x.secs); });
    r.builds.filter((x) => !/^(mac|win)-/.test(x.where)).forEach((x) => { x.costCents = x.secs * VC_BUILD_RATE(x.where, r.containers); });
    const runners = r.builds.filter((x) => /^(mac|win)-/.test(x.where)).map((x) => [x, reading(/^win-/.test(x.where) ? "Windows runners" : "Mac runners", id, `${TARGET[x.target]} build ${x.n}`, x.day, x.secs / 60)]);
    runners.forEach(([x, y]) => { x.costCents = y.costCents + y.markupCents; });
    const checks = r.runs.filter((x) => x.day);
    const sessions = r.devices.filter((d) => d.secs).map((d) => [d, reading("Devices", id, `${d.name} ${d.kind === "Browser use" ? "browser" : d.kind.replace(/^iOS |^Android /, "").toLowerCase()}`, d.day, d.secs / 60, d.kind === "Browser use" ? "Browser session" : undefined)]);
    sessions.forEach(([d, x]) => { d.costCents = x.costCents + x.markupCents; });
    r.sweeps.forEach((w) => {
      const box = r.containers.find((c) => c.id === w.box && c.state === "hibernated");
      if (box) w.savedCents = Math.round((box.asleepMin / 60) * VC_RATES[box.size]);
    });
    return [
      ...r.containers.filter((c) => c.role !== "Mac runner" && c.role !== "Check" && c.day).map((c) => reading("Containers", id, c.id, c.day, c.billedSecs / 3600, sizeOf(c))),
      ...runners.filter(([x]) => x.day).map(([, y]) => y),
      ...sessions.filter(([d]) => d.day).map(([, x]) => x),
      ...(checks.length ? [{ ...reading("Checks", id, `${checks.length} check${checks.length === 1 ? "" : "s"}`, Math.max(...checks.map((x) => x.day)), sum(checks.map((x) => x.secs)) / 3600), ids: checks.map((x) => x.id).reverse().join(", ") }] : []),
      ...(live ? [reading("Hosting", id, `Requests and data, ${b.day} days`, 2, 0, null, (hosting * b.day) / 30)] : []),
      ...(r.cache.sizeMb ? [reading("Cache", id, `Build cache, ${b.day} days`, 2, r.cache.sizeMb / 1000)] : []),
      ...(live ? [reading("Hosting", id, `App, ${live.url}`, 1, 1)] : []),
      ...(domain ? [reading("Custom domains", id, domain.what, 1, 1)] : []),
    ];
  });
  b.readings = [...readings, ...b.earlier.map((r) => reading(...r))];
  b.lines.forEach((l) => {
    const mine = b.readings.filter((r) => r.line === l.cat);
    const qty = sum(mine.map((r) => r.qty));
    Object.assign(l, { costCents: sum(mine.map((r) => r.costCents)), markupCents: l.own ? 0 : sum(mine.map((r) => r.markupCents)), roundingCents: sum(mine.map((r) => r.roundingCents)) });
    if (!l.own) Object.assign(l, { amount: qty, qty: VC_QTY(l.unit, qty) });
  });
  const spentOf = (list) => sum(list.map((r) => r.costCents + r.markupCents));
  b.spentCents = spentOf(b.readings);
  o.projects.forEach((p) => { p.spentCents = spentOf(b.readings.filter((r) => r.project === p.id)); });
  b.daily[b.daily.length - 2] = spentOf(b.readings.filter((r) => r.day === 1));
  all.forEach(([, r]) => r.threads.forEach((t) => {
    const boxes = r.containers.filter((c) => c.thread === t.id).map((c) => (VC_RATES[c.size] * c.billedSecs) / 3600);
    const devices = r.devices.filter((d) => d.thread === t.id).map((d) => d.costCents);
    t.costCents += sum(boxes) + sum(devices);
  }));
};

(() => {
  const s = VC_SEED;
  VC_DERIVE(s);
  const fieldnotes = s.projects.find((p) => p.id === "fieldnotes");
  const raise = s.inbox.find((i) => i.id === "i3");
  Object.assign(raise, { cents: raise.capCents - fieldnotes.capCents, spentCents: fieldnotes.spentCents, atCents: fieldnotes.capCents, detail: "The iOS and Android builds start when builds resume" });
  Object.assign(fieldnotes, { capPaused: {}, capAsked: true });

  /* Mara's own trial, the other organization she belongs to. */
  const tide = { id: "tideclock", short: "tc", name: "Tide clock", client: "Mara Okafor", org: "mara-okafor", running: 0, waiting: 0, spentCents: 0, url: "tide-clock.slop.tech", targets: ["web"], autoMerge: false, maxParallel: 8, accounts: {},
    spine: { design: ["off", "no prototype"] } };
  const own = {
    org: { name: "Mara Okafor", slug: "mara-okafor", plan: "Trial" },
    projects: [tide], deleted: [], here: tide.id, records: {}, inbox: [], notices: [], ...VC.personal(s),
    team: [{ ...VC_MARA, role: "Owner", seat: "mara-trial", lastMin: 0 }],
    audit: [{ icon: "receipt", what: "Started the trial", by: s.me.name, channel: "web", minutesAgo: 9 * 1440 }],
    billing: { ...s.billing, spentCents: 0, capCents: 5000, card: null, trial: { daysLeft: 21, creditCents: 500 }, stop: null,
      planCents: 0, planIncludedCents: 0, term: null, key: null, keyOff: { provider: 0, markup: 0 },
      lines: s.billing.lines.map((l) => ({ ...l, costCents: 0, markupCents: 0, roundingCents: 0, qty: l.own ? "" : `0 ${l.unit}` })),
      earlier: [["Containers", tide.id, "tc-1", 1, 696 / 3600], ["Checks", tide.id, "r-1", 1, 96 / 3600]], daily: s.billing.daily.map(() => 0), invoices: [], ledger: [], fixed: [] },
    ...VC_FRESH(tide, "A tide clock for the Astoria waterfront that shows the next high and low water", s.me.name),
  };
  own.messages.root.push({ from: "me", text: "A tide clock for the Astoria waterfront that shows the next high and low water" }, { from: "agent", text: "Started from your prompt. The first check passed and the preview is live." });
  own.containers.push({ id: "tc-1", role: "Agent workspace", size: "4 vCPU, 8 GB", state: "hibernated", thread: null, idleSecs: 0, billedSecs: own.runs[0].secs + 600, rate: 0, start: "warm pool", startSecs: 1, asleepMin: 1490 });
  delete own.runs[0].day;
  Object.assign(own.envs[0], { deployedMin: 1500 });
  own.repo.commits[0].minutesAgo = 1500;
  VC_DERIVE(own);
  s.orgs = [own];
})();
