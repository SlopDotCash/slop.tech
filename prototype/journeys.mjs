import { deepStrictEqual } from "node:assert";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import links from "../apps/web/links.json" with { type: "json" };

const page0 = pathToFileURL(join(import.meta.dirname, "index.html")).href;
const WIDTHS = [[1360, 850], [400, 800]];
const only = process.argv.slice(2).map(Number).filter(Boolean);
const shots = process.env.JOURNEY_SHOTS;

const walker = (page, errors) => {
  let step = "";
  const at = (name) => { step = name; };
  const text = async () => (await page.locator("#app").innerText()) + (await page.locator("#toasts").innerText());
  const see = async (...wanted) => {
    const now = await text();
    const missing = wanted.find((w) => !now.includes(w));
    if (missing) throw new Error(`does not show "${missing}"`);
  };
  const toast = async (wanted) => {
    const now = await page.locator("#toasts").innerText();
    if (!now.includes(wanted)) throw new Error(`toast says "${now.trim()}", not "${wanted}"`);
  };
  const visible = (selector) => page.locator(selector).filter({ visible: true }).first();
  const has = async (selector) => (await visible(selector).count()) > 0;
  const expect = async (selector, what) => { if (!(await has(selector))) throw new Error(what || `no ${selector}`); };
  const settle = async () => {
    await page.waitForTimeout(20);
    for (let i = 0; i < 80; i += 1) {
      if (await page.evaluate(() => location.hash.slice(1).split(/[/?]/)[0] === document.getElementById("app").dataset.screen)) return;
      await page.waitForTimeout(25);
    }
  };
  const press = async (name, scope = page) => {
    const target = scope.getByRole("button", { name, exact: true }).or(scope.getByRole("link", { name, exact: true })).filter({ visible: true }).first();
    if (!(await target.count())) throw new Error(`no control "${name}"`);
    await target.click();
    await settle();
  };
  const tap = async (selector, at) => {
    const target = visible(selector);
    if (!(await target.count())) throw new Error(`no control ${selector}`);
    const box = at && (await target.boundingBox());
    await target.click(box ? { position: { x: box.width * at[0], y: box.height * at[1] } } : {});
    await settle();
  };
  const offscreen = (sel) => page.evaluate((selector) => {
    const element = [...document.querySelectorAll(selector)].find((el) => el.checkVisibility({ visibilityProperty: true }));
    const box = element?.getBoundingClientRect();
    return !box?.width || !box.height || box.left < 0 || box.right > window.innerWidth;
  }, sel);
  const reach = async (sel) => {
    if (await offscreen(sel)) await tap('[data-act="toggle-rail"]');
    await tap(sel);
  };
  const route = async (name) => {
    const hash = await page.evaluate(() => location.hash);
    if (hash !== `#${name}`) throw new Error(`on ${hash}, not #${name}`);
  };
  const nav = async (name) => {
    if ((await offscreen(`[data-go="${name}"]`)) && (await has('[data-act="chat-list"]'))) await tap('[data-act="chat-list"]');
    await reach(`[data-go="${name}"]`);
    await route(name);
  };
  const fill = async (selector, value) => { await visible(selector).fill(value); };
  const wait = async (secs) => { await page.clock.runFor(secs * 1000); await settle(); };
  const open = async (name) => { await page.evaluate((n) => { location.hash = n; }, name); await settle(); };
  const dialog = () => page.locator(".dialog");
  const demo = async (name) => {
    await page.locator("[data-demo-toggle]").click();
    const item = page.locator(`[data-demo="${name}"]`);
    if (!(await item.count())) throw new Error(`the Demo tray has no "${name}"`);
    await item.click();
    await settle();
  };
  const thread = async (id) => {
    if (await offscreen(`[data-act="open-thread"][data-id="${id}"]`)) await tap('[data-act="chat-list"]');
    await tap(`[data-act="open-thread"][data-id="${id}"]`);
    await route(id === "root" ? "chat" : `chat/${id}`);
  };
  const project = async (id, target = "chat") => { await reach(`[data-act="open-project"][data-id="${id}"]`); await route(target); };
  const avatar = async (name) => {
    if (await has('.avatar-menu [data-act="menu"]')) { await tap('.avatar-menu [data-act="menu"]'); await tap(`.menu-pop [role="menuitem"]:has-text("${name}")`); return; }
    await tap('[data-act="toggle-rail"]');
    await press(name, page.locator(".rail"));
  };
  const passkey = async () => { await tap('.dialog [data-act="passkey"]'); };
  const exportActivity = async () => {
    const [file] = await Promise.all([page.waitForEvent("download", { timeout: 4000 }), press("Export activity")]);
    return JSON.parse(await readFile(await file.path(), "utf8"));
  };
  const offlinePicker = async () => {
    await page.route("https://api.surplusintelligence.ai/api/markets/**", (route) => {
      errors.push("offline picker requested a live Surplus price");
      return route.abort();
    });
    const names = { Normal: "Normal, GPT-6.2 Sol", High: "High, GPT-6.3 Astra" };
    const picker = page.locator('slop-studio[view="model"]');
    return async (from, to) => {
      await picker.getByRole("button", { name: "Model quality, " + names[from], exact: true }).filter({ visible: true }).click({ timeout: 4000 });
      const option = page.getByRole("button", { name: names[to], exact: true });
      await option.waitFor({ state: "visible", timeout: 4000 });
      await page.evaluate(() => VC.render());
      await option.click({ timeout: 4000 });
      await settle();
    };
  };
  return { at, see, toast, press, tap, reach, nav, route, fill, wait, open, dialog, visible, has, expect, demo, thread, project, avatar, passkey, exportActivity, offlinePicker, page, step: () => step };
};

const JOURNEYS = [
  ["First app from my agent", "connect", async ({ at, press, toast, see, route, tap, fill, reach, dialog, demo, expect, open, nav, exportActivity, page }) => {
    at("pick Claude"); await tap('[data-act="connect-vendor"][data-key="connect"][data-id="claude"]'); await see("https://slop.tech/mcp", "slop login --url https://slop.tech", "slop connect claude --url https://slop.tech --open", "HBRK-4471");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    at("copy the command"); await press("Copy command"); await toast("Copied");
    at("the page says what the terminal prints"); await see("Your terminal shows a link and a code");
    at("confirm the code"); await demo("confirm-code"); await route("connect"); await toast("Signed in by device code"); await see("Signed in as mara@tidewater.example");
    at("say what to build"); await demo("say-build"); await see("Yoga Studio created", "PRD, 1 section", "First story", "Preview yoga-studio.preview.slop.tech");
    at("the first story is under its PRD section"); await tap('a[data-act="connect-open"][data-to^="prd/"]'); await see("Open the app");
    at("open the project"); await open("connect"); await press("Open Yoga Studio"); await route("chat"); await see("Yoga Studio", "First story", "Open preview"); await expect('.chat-msgs a[target="_blank"][href*="yoga-studio.preview.slop.tech"]', "the first message does not link the preview");
    at("import a repository from GitHub"); await reach('.rail [data-act="new-project"]'); await press("Import from GitHub", dialog()); await press("Connect GitHub", dialog()); await see("Waiting for GitHub"); await demo("github-app"); await toast("GitHub connected on tidewater"); await tap('.dialog [data-act="np-import"][data-repo="slip-waitlist"]'); await route("chat"); await see("Slip waitlist", "Imported github.com/tidewater/slip-waitlist, 142 files", "Checking");
    at("its checks run as on any push"); await expect('.chat-msgs [data-tick^="run-secs-"]', "the import's checks are not running");
    at("send an optional request with another import"); await reach('.rail [data-act="new-project"]'); await press("Import from GitHub", dialog());
    const goal = "Show daily totals to the dock manager";
    await fill("#np-import-goal", goal); await tap('.dialog [data-act="np-import"][data-repo="fuel-dock-log"]'); await route("chat");
    await see(goal, "Your first plan is ready.", "Imported github.com/tidewater/fuel-dock-log, 64 files");
    await expect('.chat-msgs [data-tick^="run-secs-"]', "starting the plan lost the import check");
    at("distinguish the agent's first message from a browser import in Activity");
    await nav("team"); await press("Activity");
    const rows = await exportActivity();
    const first = rows.filter((r) => r.project_id === "yoga-studio");
    if (first.length !== 2 || new Set(first.map((r) => r.event_id)).size !== 2 || first.some((r) => r.channel !== "agent") ||
        !["projects_create", "chat_startThread"].every((kind) => first.some((r) => r.event_kind === kind))) throw new Error("Activity lost the two distinct agent actions");
    const imported = rows.filter((r) => r.project_id === "slip-waitlist");
    if (imported.length !== 1 || imported[0].event_kind !== "projects_create" || imported[0].channel !== "web") throw new Error("a browser import acquired a chat or the wrong channel");
    const planned = rows.filter((r) => r.project_id === "fuel-dock-log");
    if (planned.length !== 2 || planned.some((r) => r.channel !== "web") ||
        !["projects_create", "chat_startThread"].every((kind) => planned.some((r) => r.event_kind === kind))) throw new Error("lost the request that came with the import");
    const historical = rows.find((r) => r.summary.includes("Import NOAA tide tables"));
    if (!historical || "channel" in historical) throw new Error("assigned a channel to a historical deployment");
    await see("Channel unavailable");
  }],
  ["First app in the browser", "projects", async ({ at, press, toast, see, route, fill, tap, wait, visible, has, expect, demo, avatar, nav, project, thread, open, page, dialog, passkey, exportActivity, offlinePicker }) => {
    const chooseModel = await offlinePicker();
    at("signed-in home opens the workspace and offers agent links"); await open("home"); await see("Open in your agent", "Claude Desktop", "Antigravity Desktop", "Grok Build", "ChatGPT Desktop");
    if (await has('.public-nav [data-go="connect"]')) throw new Error("header still shows agent link");
    if (await has('.public-nav [data-go="pricing"]')) throw new Error("header still shows Pricing link");
    if (await has(".home-fig, .home-price, .home #plans") || await page.getByRole("heading", { name: "Pricing" }).count()) throw new Error("home still shows removed diagram or pricing section");
    await expect('.home a[href="/pricing"]', "home has no link to Pricing");
    const homeOk = await page.evaluate(() => {
      const agents = document.querySelector(".home-agents");
      const prompt = document.querySelector("#home-prompt");
      const showcase = document.querySelector('slop-studio[view="showcase"]');
      const navItems = [...document.querySelectorAll(".public-nav .links > *")].map((el) => el.textContent.trim());
      const links = Object.fromEntries([...document.querySelectorAll("[data-agent-deeplink]")].map((a) => [a.dataset.agentDeeplink, a.getAttribute("href")]));
      return !!(agents && prompt && showcase
        && !document.querySelector('.home [data-act="open-project"], .home [data-go="projects"]')
        && navItems.length === 1 && navItems[0] === "Open workspace"
        && (prompt.compareDocumentPosition(agents) & Node.DOCUMENT_POSITION_FOLLOWING)
        && (agents.compareDocumentPosition(showcase) & Node.DOCUMENT_POSITION_FOLLOWING)
        && links.claude?.startsWith("claude://claude.ai/new?q=") && links.claude.includes("slop.tech")
        && links.antigravity?.startsWith("antigravity://open?prompt=") && links.antigravity.includes("slop.tech")
        && links["grok-build"]?.startsWith("cursor://anysphere.cursor-deeplink/prompt?text=") && links["grok-build"].includes("slop.tech")
        && links.chatgpt?.startsWith("codex://threads/new?prompt=") && links.chatgpt.includes("slop.tech") && links.chatgpt.includes("mode=chat"));
    });
    if (!homeOk) throw new Error("agent deeplinks or header are missing, misordered, or malformed");
    deepStrictEqual(await page.locator(".home-agent slop-studio svg path").count(), 4);
    at("hand the current brief to a desktop agent");
    const agentPrompts = () => page.locator("[data-agent-deeplink]").evaluateAll((links) => links.map((link) => {
      const query = new URL(link.href).searchParams;
      return query.has("text") ? decodeURIComponent(query.get("text")) : query.get("prompt") ?? query.get("q");
    }));
    if ((await agentPrompts()).some((value) => value !== "Connect to https://slop.tech and help me build an app.")) throw new Error("empty brief lost the connection prompt");
    const longBrief = "Kayaks & canoes. ".repeat(600).trim();
    await fill("#home-prompt", longBrief);
    const grok = '[data-agent-deeplink="grok-build"]';
    if (await page.locator(grok).getAttribute("href") !== "cursor://anysphere.cursor-deeplink/prompt") throw new Error("oversized agent link did not fall back to the clipboard");
    const launch = async () => {
      await page.locator(grok).evaluate((link) => link.addEventListener("click", (event) => event.preventDefault(), { once: true }));
      await tap(grok);
    };
    at("keep the entire prompt available when clipboard access is denied");
    await page.context().grantPermissions([]);
    await launch();
    const fallback = page.getByRole("textbox", { name: "Prompt for your agent" });
    await fallback.waitFor({ timeout: 4000 });
    await see("Couldn’t copy automatically. Select this prompt and paste it in your agent.");
    if (await fallback.isEditable() || await fallback.inputValue() !== "Connect to https://slop.tech and build: " + longBrief) throw new Error("manual copy lost the original prompt");
    await fallback.focus();
    if (!await fallback.evaluate((field) => field.selectionStart === 0 && field.selectionEnd === field.value.length)) throw new Error("manual copy requires selecting the prompt by hand");
    at("retry the same handoff after granting clipboard access");
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await launch();
    await fallback.waitFor({ state: "hidden", timeout: 4000 });
    await see("Prompt copied.", "Grok Build opens Cursor.", "ChatGPT Desktop opens Codex.");
    if (await page.evaluate(() => navigator.clipboard.readText()) !== "Connect to https://slop.tech and build: " + longBrief) throw new Error("the clipboard lost the long brief");
    await fill("#home-prompt", "  Kayaks & canoes + 10%  ");
    if ((await agentPrompts()).some((value) => value !== "Connect to https://slop.tech and build: Kayaks & canoes + 10%")) throw new Error("an agent link lost the edited brief");
    at("open a project through the workspace"); await nav("projects"); await tap('.projects-card [data-act="open-project"][data-id="harbor"]'); await route("chat"); await see("Harbor Booking");
    at("sign out"); await avatar("Sign out"); await toast("Signed out"); await route("signin?mode=in");
    at("type a prompt on the home page"); await tap('.public-nav [data-go="home"]'); if (await has('.home [data-act="open-project"], .home [data-go="projects"]')) throw new Error("signed-out home shows private projects");
    const signedOutHeaderOk = await page.evaluate(() => {
      const navItems = [...document.querySelectorAll(".public-nav .links > *")].map((el) => el.textContent.trim());
      return navItems.length === 1 && navItems[0] === "Sign in";
    });
    if (!signedOutHeaderOk) throw new Error("signed-out header does not show a single Sign in button");
    await see("Open in your agent", "Add files"); await fill("#home-prompt", "A kayak rental with deposits and a waiver");
    at("choose High before signing in");
    await chooseModel("Normal", "High");
    if (await page.evaluate(() => VC.state.ui.promptTier) !== "High") throw new Error("home prompt lost its model");
    at("reject an unsupported file without losing the home draft");
    const homeAcceptOk = await page.evaluate(() => {
      const input = document.querySelector("#home-prompt-files");
      return input && input.getAttribute("accept") === ".png,.jpg,.jpeg,.webp,.gif,.svg,.html,.htm,.pdf,.md,.markdown,.txt,image/*,text/html,application/pdf,text/markdown,text/plain";
    });
    if (!homeAcceptOk) throw new Error("home file input missing expected accept attribute");
    await page.locator("#home-prompt-files").setInputFiles({ name: "archive.zip", mimeType: "application/zip", buffer: Buffer.from("PK") });
    await see("archive.zip is not a supported file type");
    if ((await page.locator("#home-prompt").inputValue()) !== "A kayak rental with deposits and a waiver") throw new Error("home draft lost after rejected attachment");
    const capsOk = await page.evaluate(() => {
      const overFile = VC.attachments.validate([{ name: "huge.pdf", mimeType: "application/pdf", bytes: 10485761 }]);
      const ten = Array.from({ length: 10 }, (_, i) => ({ name: `f${i}.txt`, mimeType: "text/plain", bytes: 100 }));
      const overCount = VC.attachments.validate([...ten, { name: "f10.txt", mimeType: "text/plain", bytes: 100 }]);
      const big = Array.from({ length: 3 }, (_, i) => ({ name: `p${i}.pdf`, mimeType: "application/pdf", bytes: 9 * 1024 * 1024 }));
      const overTotal = VC.attachments.validate(big);
      return !overFile.ok && overFile.message.includes("10.0 MB")
        && !overCount.ok && overCount.message.includes("At most 10 files")
        && !overTotal.ok && overTotal.message.includes("25.0 MB");
    });
    if (!capsOk) throw new Error("attachment count or byte caps were not enforced");
    at("attach all five allowed file kinds on home and remove one");
    await page.locator("#home-prompt-files").setInputFiles([
      { name: "mockup.png", mimeType: "image/png", buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) },
      { name: "landing.html", mimeType: "text/html", buffer: Buffer.from("<h1>Kayak Rental</h1>") },
      { name: "waiver.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n") },
      { name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Notes\nDeposit rules") },
      { name: "copy.txt", mimeType: "text/plain", buffer: Buffer.from("Plain text copy") },
    ]);
    await see("mockup.png", "landing.html", "waiver.pdf", "notes.md", "copy.txt");
    const homeKindsOk = await page.evaluate(() => {
      const kinds = [...document.querySelectorAll(".composer-attachments .att-kind")].map((el) => el.textContent.trim());
      return ["Image", "HTML", "PDF", "Markdown", "Text"].every((k) => kinds.includes(k)) && !document.querySelector(".composer-att-error");
    });
    if (!homeKindsOk) throw new Error("home composer did not render all five attachment kind badges or did not clear error");
    await see("Only text goes to your agent. Attach your files again there.");
    await press("Remove copy.txt");
    if (await has('.composer-attachments .att-chip:has-text("copy.txt")')) throw new Error("removed attachment chip stayed in home composer");
    await press("Start"); await route("signin?mode=join"); await see("Start free", "A kayak rental with deposits and a waiver", "mockup.png", "landing.html", "waiver.pdf", "notes.md", "10 prompts", "2 hours of machine builds", "$5 of extra usage", "The trial ends after 30 days or when that runs out.", "No card", "Google", "GitHub");
    at("switch sign-in mode without dropping the brief or starting a project");
    const identity = 'spec/identity/index.md, "Story: Sign in and stay signed in"';
    for (const [label, mode] of [["Sign in", "in"], ["Sign up", "join"]]) {
      const control = page.getByRole(label === "Sign in" ? "button" : "link", { name: label, exact: true });
      deepStrictEqual(await control.getAttribute("data-story"), identity);
      deepStrictEqual(await control.getAttribute("data-quint"), "signIn");
      await press(label); await route("signin?mode=" + mode);
      await see("A kayak rental with deposits and a waiver", "mockup.png", "waiver.pdf", mode === "in" ? "Sign in with passkey" : "Start free");
      deepStrictEqual(await page.evaluate(() => VC.state.me.signedIn), false);
    }
    at("sign up by email"); await fill("#signin-email", "sam@kayaks.example"); await press("Email me a link"); await see("Check your email", "sam@kayaks.example"); if (await has('#app [data-act="signin-join"]')) throw new Error("the page opens the link itself"); await demo("email-link"); await toast("sam@kayaks.example confirmed. Trial started"); await route("start"); await see("Connect your agent", "A kayak rental with deposits and a waiver", "mockup.png", "waiver.pdf");
    at("explore the one-screen tour without losing the brief");
    await page.getByRole("list", { name: "Project stages" }).waitFor({ timeout: 4000 });
    await see("Your workspace");
    deepStrictEqual(await page.locator('slop-studio[view="tour"] li strong').allTextContents(), ["Chat", "Plan", "Design", "Build", "Publish"]);
    await tap('slop-studio[view="tour"] summary');
    await expect('slop-studio[view="tour"] details[open] p:has-text("Connect computer")');
    await expect('slop-studio[view="tour"] details[open] p:has-text("Version History")');
    await press("Done", dialog());
    if (await has('slop-studio[view="tour"]')) throw new Error("tour still blocks the brief");
    if (await page.evaluate(() => VC.state.ui.newProject.tier) !== "High") throw new Error("sign-in lost the selected model");
    await see("Start in browser");
    if (await has('[data-connect="start"]')) throw new Error("agent setup opened before the person asked");
    await press("Connect your agent"); await route("start?agent=claude");
    at("return from agent setup to edit the same brief");
    await press("Edit brief"); await route("start?step=project");
    const draft = page.locator("#start-prompt");
    const brief = "A kayak rental with deposits and a waiver";
    if (await draft.inputValue() !== brief) throw new Error("editing the brief lost the prompt");
    await see("mockup.png", "waiver.pdf");
    await fill("#start-prompt", brief + " for groups");
    await press("Connect your coding agent instead"); await route("start?agent=claude"); await see(brief + " for groups");
    await press("Edit brief"); await fill("#start-prompt", brief);
    await press("Connect your coding agent instead"); await route("start?agent=claude");
    at("Claude is preselected"); await expect('[data-act="connect-vendor"][data-key="start"][data-id="claude"][aria-checked="true"]', "Claude is not preselected");
    if (await has('button.way[data-id="metered"]')) throw new Error("the trial offers pay as you go");
    at("run it on your computer"); await tap('button.way[data-key="start"][data-id="local"]'); await see("Waiting for your computer");
    at("terminal confirmation leaves the brief ready to send"); await demo("confirm-code"); await route("start");
    if (await draft.inputValue() !== brief || !await page.evaluate(() => !VC.state.projects.length && VC.state.accounts.some((a) => a.where === "local" && a.vendor === "claude"))) throw new Error("connecting the terminal did not leave the saved brief ready for review");
    await press("Start"); await route("chat"); await see("A kayak rental with deposits and a waiver", "Review plan");
    if (await has("#start-prompt")) throw new Error("the prompt was asked again");
    at("carried home attachments render on the first chat turn");
    const carriedOk = await page.evaluate(() => {
      const names = [...document.querySelectorAll(".chat-msgs .msg.me .msg-att .att-name")].map((el) => el.textContent.trim());
      return ["mockup.png", "landing.html", "waiver.pdf", "notes.md"].every((n) => names.includes(n));
    });
    if (!carriedOk) throw new Error("home attachments were not carried onto the first chat message");
    if (await page.evaluate(() => VC.state.messages.root.find((m) => m.from === "me")?.tier) !== "High") throw new Error("first project request did not use High");
    at("approve a revised plan before the build starts"); await press("Review plan"); await route("prd");
    await tap("#prd-overview .prd-text"); await fill("#prd-body", "Kayak rental with refundable deposits and a waiver.");
    if (await has('[data-act="approve-plan"]')) throw new Error("can approve an unsaved draft");
    await press("Save");
    await chooseModel("High", "Normal");
    await chooseModel("Normal", "High");
    await press("Approve plan & build"); await route("design"); await see("Kayak rental with refundable deposits and a waiver.");
    await press("Build status"); await route("build"); await nav("chat"); await see("2 pieces of work, all started", "0 of 2 done");
    if (!await page.evaluate(() => VC.state.goal?.tier === "High" && VC.state.threads.length === 2 && VC.state.threads.every((t) => t.tier === "High"))) throw new Error("the approved plan started work on a different model");
    at("the plan becomes threads with previews"); await wait(12); await see("Checking"); await wait(50); await see("Ready for review");
    at("each ready thread has its preview"); await thread("t11"); await expect('.chat-foot .strip a[target="_blank"]', "the ready thread has no Open preview"); await see("Open preview");
    at("Publish waits for main even when thread previews pass");
    await nav("ship");
    await see("No release yet", "Once main passes its checks", "Open project chat");
    if (await has('[data-act="ship-deploy"], [data-act="ship-ask"]')) throw new Error("A thread can bypass checked main");
    await press("Open project chat");
    await route("chat");
    at("merge all ready"); await thread("root"); await press("Merge all ready (2)"); await toast("Merged 2"); await see("2 of 2 done", "All 2 done. Checking");
    at("main goes to the project preview"); await wait(50); await see("Checks passed", "Goal done."); await expect('.chat-msgs a[target="_blank"][href*="preview.slop.tech"]', "no Open preview on main");
    at("credit the browser when a builder submits after connecting the terminal");
    await nav("team"); await press("Activity");
    await page.locator("#team-kind").selectOption("chat_startThread");
    const firstChat = await exportActivity();
    if (firstChat.length !== 1 || firstChat[0].project_id !== "kayak-rental" || firstChat[0].channel !== "web") throw new Error("Activity attributed the browser request to the connected agent");
    at("enroll a passkey without buying a plan");
    await nav("usage");
    await press("Review workspace price");
    await press("Add a passkey to approve this");
    if (await has('[data-act="workspace-pay"]')) throw new Error("enrollment approved the price");
    await press("Cancel", dialog());
    await project(await page.evaluate(() => VC.state.ui.project));
    at("review the exact checked release"); await nav("build"); await press("Review release"); await see("Search and sharing", "Kayak rental with refundable deposits and a waiver.");
    at("publish the reviewed version");
    await tap('[aria-label="Production"] [data-act="ship-deploy"]');
    if (await dialog().count()) await passkey();
    await toast("to production"); await see("live");
    await nav("chat");
    at("attach files in chat composer, reject unsupported, and render on sent message");
    if (await has('.chat-grid.show-list [data-act="open-thread"][data-id="root"]')) await thread("root");
    if (await has('form.composer [aria-label="Mode"]')) throw new Error("Chat asks for a mode before sending");
    await chooseModel("High", "Normal");
    await fill("#chat-input", "Use the updated pricing copy and diagram");
    await page.locator("#chat-input-files").setInputFiles({ name: "installer.exe", mimeType: "application/x-msdownload", buffer: Buffer.from("MZ") });
    await see("installer.exe is not a supported file type");
    if ((await page.locator("#chat-input").inputValue()) !== "Use the updated pricing copy and diagram") throw new Error("chat draft lost after rejected attachment");
    await page.locator("#chat-input-files").setInputFiles([
      { name: "pricing.txt", mimeType: "text/plain", buffer: Buffer.from("Half day $35") },
      { name: "flow.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>") },
    ]);
    await see("pricing.txt", "flow.svg");
    at("keep the model, text and files during a connection outage");
    await demo("offline");
    await press("Send");
    await toast("Reconnect to check your generation allowance.");
    if (!await page.evaluate(() => {
      const { draft } = VC.chatDraft(VC.state);
      return draft.tier === "Normal" && draft.attachments.length === 2 && draft.text === "Use the updated pricing copy and diagram";
    })) throw new Error("the offline send consumed the draft");
    await demo("offline");
    await press("Send");
    const chatSentOk = await page.evaluate(() => {
      const msgs = [...document.querySelectorAll(".chat-msgs .msg.me")];
      const last = msgs[msgs.length - 1];
      const names = last ? [...last.querySelectorAll(".msg-att .att-name")].map((el) => el.textContent.trim()) : [];
      return names.includes("pricing.txt") && names.includes("flow.svg") && !document.querySelector(".composer-attachments");
    });
    if (!chatSentOk) throw new Error("chat attachments did not render on sent turn or clear from composer");
    const planTiers = await page.evaluate(() => VC.state.messages.root.filter((m) => m.from === "me").map((m) => m.tier));
    if (planTiers[0] !== "High" || planTiers.at(-1) !== "Normal") throw new Error("changing the model changed an accepted request or missed the next one");
    deepStrictEqual(await page.locator(".chat-msgs .msg.me .body > .tiny.quiet").allTextContents(), ["High · GPT-6.3 Astra", "Normal · GPT-6.2 Sol"]);
    if (!await page.evaluate(() => VC.canGenerate(VC.state))) throw new Error("the trial lost access after sending a prompt");
    if (await has('.chat-foot [role="status"]:has-text("Free includes")')) throw new Error("The trial meter is visible in Chat");
    at("the trial is on the meter");
    await expect('[data-go="usage"][aria-label*="monthly cap 166.67 points, 16.67 points left in trial"]', "the meter must distinguish trial points from the monthly cap");
    await nav("usage"); await see("Trial points", "Free prompts left", "Free build time left", "Add a card");
    if (await visible('[data-go="admin"]').count()) throw new Error("a new person sees the Staff console");
    at("an owner can go straight to spending caps without setting a personal preference");
    await avatar("Your account");
    await see("Production deploys, database restores and store submissions always need approval.");
    if (await has("#prefs-spend")) throw new Error("A demo preference looks like a spending cap");
    await tap('[data-disclosure="prefs-advisory"] summary');
    await expect(`[data-story='spec/approvals/index.md, "Story: Step up for anything risky"'][data-quint="setSpendLimit"] #prefs-spend`);
    await tap('[data-disclosure="prefs-advisory"] summary');
    await press("Manage spending caps in Billing");
    await route("usage");
    await expect('[data-act="open-cap"]');
    at("deleting a solo account requires the account email and names the workspace being closed");
    await avatar("Your account");
    await expect('#prefs-sign-in [data-act="open-delete"][data-quint="deleteAccount"]');
    await press("Delete my account");
    await see("will close immediately.", "Nobody can restore them and their data will be deleted after 30 days.");
    deepStrictEqual(await dialog().locator("strong").allTextContents(), [await page.evaluate(() => VC.state.org.name)]);
    await fill("#prefs-delete", "other@example.test");
    const confirm = '.dialog button[data-quint="deleteAccount"]:enabled';
    await expect('.dialog button[data-quint="deleteAccount"]:disabled');
    if (await has(confirm)) throw new Error("Wrong email enables deletion");
    await fill("#prefs-delete", "  Sam@Kayaks.Example  ");
    await expect(confirm);
    await press("Cancel", dialog());
    await page.evaluate(() => { VC.state.org.deleted = { daysLeft: 28 }; });
    await press("Delete my account");
    await see("After deletion, nobody can restore these already closed organizations.");
    deepStrictEqual(await dialog().locator("strong").allTextContents(), [await page.evaluate(() => VC.state.org.name)]);
    await press("Cancel", dialog());
    await page.evaluate(() => { delete VC.state.org.deleted; });
    await press("Delete my account");
    if (await has(confirm) || await page.locator("#prefs-delete").inputValue()) throw new Error("confirmation survived cancel");
    await fill("#prefs-delete", "Sam@Kayaks.Example");
    for (const input of ["Enter", "Control+Enter", "button"]) {
      if (input === "button") await page.locator(confirm).click();
      else await page.locator("#prefs-delete").press(input);
      await see("Confirm it's you");
      deepStrictEqual(await page.evaluate(() => VC.state.ui.pending?.act), "delete-account");
      await press("Cancel", dialog());
      await press("Delete my account");
      if (input !== "button") await fill("#prefs-delete", "Sam@Kayaks.Example");
    }
    if (await has(confirm) || await page.locator("#prefs-delete").inputValue()) throw new Error("confirmation survived cancel");
    await press("Cancel", dialog());
    at("signed-in home carries dropped attachment directly into chat");
    await open("home");
    await fill("#home-prompt", "Add a kayak weather banner");
    await page.evaluate(() => {
      const form = document.querySelector("form.composer[data-drop-attachments]");
      const dt = new DataTransfer();
      dt.items.add(new File(["# Weather\nCheck NOAA"], "weather.md", { type: "text/markdown" }));
      form.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt }));
    });
    await see("weather.md");
    await press("Start");
    await route("chat");
    const directCarryOk = await page.evaluate(() => {
      const names = [...document.querySelectorAll(".chat-msgs .msg.me .msg-att .att-name")].map((el) => el.textContent.trim());
      return names.includes("weather.md");
    });
    if (!directCarryOk) throw new Error("signed-in home dropped attachment did not carry into chat");
    at("the first month needs approval and payment");
    await nav("usage");
    await press("Review workspace price");
    await press("Approve $25.00 with passkey");
    await expect('.dialog [data-act="workspace-pay"]');
    if (!await page.evaluate(() => !VC.state.billing.term && !VC.state.billing.card && VC.wallet(VC.state).included === 0)) throw new Error("approval alone activated the subscription");
    await press("Cancel checkout");
    await see("Trial points", "Review workspace price");
    await press("Add a card");
    await press("Approve $25.00 with passkey");
    await press("Simulate payment of $25.00");
    await see("All builders included", "Available points", "Current monthly deposit");
    if (await has('[aria-label="Trial"]') || !await page.evaluate(() => {
      const w = VC.wallet(VC.state);
      return w.balance === 0 && w.included === 3000 && w.trialLeft > 0 && VC.bill(VC.state).plan === 2500;
    })) throw new Error("paid, trial and included funds were mixed");
    at("a replacement card alone cannot reactivate a declined subscription");
    await demo("decline-plan");
    await press("Replace");
    await press("Add the new card");
    if (await page.evaluate(() => VC.canGenerate(VC.state) || VC.wallet(VC.state).included > VC.wallet(VC.state).used)) throw new Error("changing a card restored access or credit without payment");
    await press("Pay plan on Stripe");
    await press("Simulate payment of $25.00");
    if (!await page.evaluate(() => VC.canGenerate(VC.state) && VC.wallet(VC.state).included === 3000 && VC.bill(VC.state).plan === 2500)) throw new Error("the original invoice was not restored exactly once");
    at("a paid solo workspace requires resolving billing before account deletion");
    await avatar("Your account");
    await press("Delete my account");
    await see("End the current plan or resolve a pending checkout first.");
    if (await has("#prefs-delete")) throw new Error("The paid workspace could be closed without resolving billing");
    await tap('.dialog [data-act="prefs-owner-fix"]:has-text("Review billing")');
    await route("usage");
    at("a new builder starts in Slop without connecting a personal agent");
    await avatar("Sign out"); await open("home");
    await fill("#home-prompt", "A pottery workshop"); await press("Start");
    await route("signin?mode=join"); await press("Google"); await route("start");
    await press("Skip tour", dialog());
    await press("Edit brief"); await fill("#start-prompt", "A pottery workshop calendar");
    await press("Connect your coding agent instead"); await press("Start in browser");
    await route("chat"); await see("A pottery workshop calendar");
    if (!await page.evaluate(() => VC.state.projects.length === 1 && !VC.state.threads.length && !VC.state.accounts.length)) throw new Error("the browser draft started work before approval or added a personal agent");
    await fill("#chat-input", "Include evening classes"); await press("Send");
    await press("Review plan"); await route("prd"); await see("Include evening classes"); await press("Approve plan & build"); await route("design");
    await nav("chat"); await thread("t11"); await see("Slop · Surplus Intelligence");
    if (!await page.evaluate(() => !VC.state.accounts.length && !VC.state.failover.order.length && VC.state.threads.length === 2 && VC.state.threads.every((t) => t.state === "working" && t.account === "slop"))) throw new Error("the approved browser plan did not run on Slop");
    await wait(12); await see("Checking"); await wait(50);
    await expect('.chat-foot .strip a[target="_blank"]', "the Slop thread has no preview");
    at("start more projects with the same Slop trial");
    for (const [screen, brief] of [["projects", "A ceramics shop"], ["home", "Kiln bookings"]]) {
      await open(screen);
      await fill(`#${screen}-prompt`, brief); await press("Start"); await route("chat"); await see(brief, "Review plan");
    }
    if (!await page.evaluate(() => VC.state.projects.length === 3 && !VC.state.accounts.length)) throw new Error("the trial unexpectedly needed a personal account");
    at("keep same-name threads distinct across projects");
    await open("home"); await fill("#home-prompt", "Kiln bookings"); await press("Start"); await route("chat");
    at("one Free allowance covers all projects and automatic checks");
    if (!await page.evaluate(() => VC.free.prompts(VC.state) === 4 && VC.free.seconds(VC.state) < 7200 && VC.wallet(VC.state).trialLeft === 500)) throw new Error("Free used credits or counted automatic work as a prompt");
    for (const edit of ["Reserve by date", "Add a waitlist", "Show open seats", "Offer a cancellation link"]) {
      await fill("#chat-input", edit); await press("Send"); await see(edit);
    }
    deepStrictEqual(await page.locator(".chat-msgs .msg.me .body > .tiny.quiet").allTextContents(), ["Normal · GPT-6.2 Sol"]);
    await see("All 10 free prompts used.");
    await fill("#chat-input", "Add another room"); await press("Send"); await toast("All 10 free prompts used.");
    if (await page.evaluate(() => VC.canGenerate(VC.state) || VC.state.messages.root.some((m) => m.text === "Add another room"))) throw new Error("An eleventh free prompt started work");
    await nav("usage"); await see("0 of 10", "Free build time left");
    await nav("team"); await press("Activity");
    await page.locator("#team-kind").selectOption("chat_startThread");
    const sameTitle = (await exportActivity()).filter((r) => r.summary.includes("Kiln Bookings"));
    if (sameTitle.length !== 2 || !sameTitle.every((r) => r.channel === "web" && r.project_id && r.event_id) ||
        sameTitle[0].project_id === sameTitle[1].project_id || sameTitle[0].event_id === sameTitle[1].event_id) throw new Error("same-name starts lost their project identity");
    at("enrolling a passkey is separate from closing a solo workspace");
    await avatar("Your account");
    await press("Delete my account");
    await fill("#prefs-delete", await page.evaluate(() => VC.state.me.email));
    await press("Add a passkey", dialog());
    await press("Close and delete my account", dialog());
    at("membership changes during approval require a fresh review");
    await page.evaluate(() => { VC.state.org.suspended = true; });
    await passkey();
    await see("Ask support to reinstate this organization first.");
    if (await has('#prefs-delete, [data-act="prefs-owner-fix"]')) throw new Error("A suspended workspace could be closed or transferred");
    await press("Cancel", dialog());
    await page.evaluate(() => { delete VC.state.org.suspended; });
    await press("Delete my account");
    await fill("#prefs-delete", await page.evaluate(() => VC.state.me.email));
    await press("Close and delete my account", dialog());
    await passkey();
    await route("signin?mode=in");
    await see("Your account was deleted. All devices are signed out.");
    if (await has('[data-act="signin-back"]') || !await page.evaluate(() => {
      const s = VC.state;
      return s.me.deleted && !s.me.signedIn && !s.team.length && !s.prefs.passkeys.length && !s.prefs.sessions.length &&
        !s.projects.length && s.org.deleted.daysLeft === 30 && s.deleted.length >= 3 && s.audit[0].what === "Deleted their account" && s.audit[0].by === "Former member";
    })) throw new Error("The account, its credentials, or its workspace survived deletion");
  }],
  ["Start local, continue in the cloud", "chat", async ({ at, press, toast, see, tap, fill, dialog, demo, thread, expect, page, open, route, has, wait, offlinePicker }) => {
    const chooseModel = await offlinePicker();
    at("old run links open the most recent active thread or the selected device");
    await open("runs"); await route("chat/t7?panel=checks");
    await expect('section[aria-label="Get the Android app ready for Play testing"] section[aria-label="Checks"]');
    for (const [device, target] of [["ios", "ios"], ["android", "android"], ["desktop", "macos"], ["browser", "web"], ["constructor", "web"]]) {
      await open("runs?device=" + device); await route(`ship/${target}?session=${device}`);
      await expect("#ship-target");
      deepStrictEqual(await page.locator("#ship-target").inputValue(), target);
    }
    at("cancel closing a waiting thread and keep its draft");
    await open("chat/t9");
    await fill("#chat-input", "Use the morning tide");
    const closeThread = async () => {
      await tap('[data-act="menu"][data-id="thread-t9"]');
      await tap('[data-act="open-dialog"][data-name="close-thread"]');
      await see("Close “Tide alerts by text”?", "clears unsent drafts");
    };
    await closeThread();
    await press("Cancel", dialog());
    deepStrictEqual(await page.locator("#chat-input").inputValue(), "Use the morning tide");
    at("close without merging and clear only this thread’s draft");
    await closeThread();
    await press("Close thread", dialog());
    await see("Closed without merging. Its work is kept.");
    deepStrictEqual(await page.evaluate(() => [
      VC.state.threads.find((t) => t.id === "t9").state, VC.chatDraft(VC.state, "t9").draft.text,
    ]), ["done", ""]);
    await open("chat");
    at("pair a computer for one thread"); await thread("t1"); await tap('[data-act="thread-computer"]');
    await press("Refresh", dialog()); await fill("#thread-pair-code", "ae721-db894");
    at("keep the pairing code during a background update"); await page.evaluate(() => VC.render());
    if (await page.locator("#thread-pair-code").inputValue() !== "ae721-db894") throw new Error("update cleared the pending code");
    await press("Approve pairing", dialog());
    at("forget the paired computer"); await press("Disconnect computer", dialog()); await press("Confirm disconnect", dialog()); await press("Close", dialog());
    at("close the laptop mid-task"); await demo("sleep"); await thread("t1"); await see("Claude Code · MacBook Pro", "asleep");
    at("the thread offers the cloud"); await expect('.chat-foot .strip [data-act="handoff-ask"]', "the strip does not offer Continue in the cloud"); await see("MacBook Pro asleep");
    at("it also waits on you"); await tap('[data-name="inbox"]'); await see("Drag a stay to another berth: MacBook Pro asleep"); await press("Close");
    at("see what moves"); await tap('.chat-foot .strip [data-act="handoff-ask"]'); await see("Uncommitted changes", "A note of where it stopped", "The login stays on MacBook Pro");
    at("continue in the cloud"); await press("Continue", dialog()); await toast("Continuing on Claude work seat"); await see("Claude Code · Your cloud box");
    at("reply from the phone"); await demo("phone"); await fill("#phone-input", "Show the berth length too"); await press("Send", dialog()); await see("Show the berth length too", "On it.");
    at("leave an unsent file and message in the berth thread");
    const berth = "Only the berth view needs these dimensions";
    const report = "Move the totals here";
    const files = ".composer-attachments .att-chip";
    await fill("#chat-input", berth);
    await chooseModel("Normal", "High");
    await page.locator("#chat-input-files").setInputFiles({ name: "berths.txt", mimeType: "text/plain", buffer: Buffer.from("16m") });
    await expect(files);
    at("mark a spot in the daily report preview");
    const markReport = async (refresh = false) => {
      await open("build/t4");
      await page.getByRole("button", { name: "Mark a spot" }).waitFor({ timeout: 3000 });
      if (refresh) {
        at("copy a Studio link to this run and refresh its preview");
        await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
        await page.getByRole("button", { name: "Copy member link" }).click();
        const member = new URL(await page.evaluate(() => navigator.clipboard.readText()));
        const current = new URL(page.url());
        if (member.origin !== current.origin || member.pathname !== current.pathname || member.search || !/^#build\?run=.+/.test(member.hash)) throw new Error("Expected the run's Studio address");
        const frame = page.locator('iframe[title="Live preview"]');
        const previous = await frame.getAttribute("src");
        await press("Refresh");
        await page.locator(`iframe[title="Live preview"]:not([src="${previous}"])`).waitFor({ timeout: 3000 });
      }
      await page.evaluate(() => VC.render());
      await press("Mark a spot");
      await page.evaluate(() => VC.render());
      const target = '[aria-label="Place a mark on the preview"]';
      if (refresh) {
        at("choose a model in New project without losing a pending preview mark");
        await tap(".project-switch");
        await tap('.menu-pop [data-act="new-project"]');
        await chooseModel("Normal", "High");
        if (await page.evaluate(() => VC.state.ui.newProject.tier) !== "High") throw new Error("the dialog lost its model choice");
        await press("Cancel", dialog());
        at("keep the open preview picker through a background update");
        const picker = page.locator(target);
        await picker.scrollIntoViewIfNeeded();
        const bounds = await picker.boundingBox();
        if (!bounds) throw new Error("missing preview picker");
        await page.mouse.move(bounds.x + bounds.width / 4, bounds.y + bounds.height * 0.4);
        await page.mouse.down();
        await page.evaluate(() => VC.render());
        await page.mouse.up();
        await page.locator('[data-act="remove-mark"]').waitFor();
      } else await tap(target, [0.25, 0.4]);
      await route("chat/t4");
      await expect('[data-act="remove-mark"]');
    };
    at("place and cancel a keyboard mark");
    await open("build/t4");
    const spot = page.getByRole("button", { name: "Mark a spot" });
    await spot.click();
    const placement = page.getByRole("button", { name: "Place a mark on the preview" });
    await placement.press("ArrowRight");
    await placement.press("Shift+ArrowUp");
    if (!(await placement.textContent()).includes("55% from the left, 49% from the top")) throw new Error("keyboard mark did not move");
    await placement.press("Escape");
    await spot.click();
    await placement.press("ArrowLeft");
    await placement.press("Enter");
    await page.locator('[data-act="remove-mark"]').waitFor();
    await see("45% from the left, 50% from the top");
    await press("Remove mark");
    await markReport();
    if (await page.locator("#chat-input").inputValue() || await has(files)) throw new Error("berth draft carried into the report");
    await fill("#chat-input", report);
    await chooseModel("Normal", "High");
    await press("Remove mark");
    if ((await page.locator("#chat-input").inputValue()) !== report) throw new Error("removing the mark lost the report draft");
    await markReport(true);
    at("return to the unsent berth draft");
    await thread("t1");
    if ((await page.locator("#chat-input").inputValue()) !== berth || await has('[data-act="remove-mark"]')) throw new Error("the berth draft was lost or gained a mark");
    await chooseModel("High", "Normal");
    await expect('.composer-attachments [title="berths.txt"]');
    await demo("phone");
    await expect('.dialog .composer-attachments [title="berths.txt"]');
    await press("Close", dialog());
    at("send only the marked report change from the phone after a build slot opens");
    await wait(90);
    await thread("t4");
    if (await page.evaluate(() => VC.chatDraft(VC.state).draft.tier) !== "High") throw new Error("editing the berth changed the report model");
    await demo("phone");
    if ((await page.locator("#phone-input").inputValue()) !== report || await has(".dialog " + files)) throw new Error("wrong draft in Phone");
    await press("Send", dialog());
    const sent = page.locator(".chat-msgs .msg.me").filter({ hasText: report });
    if ((await sent.count()) !== 1) throw new Error(`report wasn't sent once: ${await page.locator("#toasts").innerText()}`);
    if (await page.evaluate(() => VC.state.messages.t4.findLast((m) => m.from === "me")?.tier) !== "High") throw new Error("phone submission lost the report model");
    if (!/25%.*40%/s.test(await sent.innerText()) || await sent.locator(".msg-attachments").count() || await has('[data-act="remove-mark"]')) throw new Error("sent message did not carry just the marked point and direction");
    at("the client review cannot expose a builder's phone draft");
    await thread("t1");
    if (await page.evaluate(() => VC.chatDraft(VC.state).draft.tier) !== "Normal") throw new Error("report submission changed the berth model");
    await open("review");
    await demo("phone");
    if (await has("#phone-input") || await has(".dialog " + files)) throw new Error("private draft visible in client review");
  }],
  ["Client review", "design", async ({ at, press, toast, see, tap, fill, wait, open, demo, route, expect, visible, page, project, avatar }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    at("copy the client link"); await press("Copy link"); await toast("Copied");
    const copiedReview = async () => {
      const url = new URL(await page.evaluate(() => navigator.clipboard.readText()));
      deepStrictEqual(url.origin, "https://review.slop.tech");
      deepStrictEqual(url.search + url.hash, "");
      if (!/^\/r\/[\w-]+$/.test(url.pathname)) throw new Error("Invalid client link");
      return "review/" + url.pathname.slice(3);
    };
    const firstLink = await copiedReview();
    at("retry a failed review without marking it seen");
    const views = () => page.evaluate(() => VC.state.design.share.views);
    const beforeOpen = await views();
    await demo("fail-load");
    await open(firstLink);
    await see("Couldn't load Review");
    deepStrictEqual(await views(), beforeOpen);
    at("the client opens v4"); await press("Retry"); await wait(1); await see("v4", "Approve v4");
    deepStrictEqual(await views(), beforeOpen + 1);
    at("place and cancel a pin by keyboard while preserving the comment");
    const draft = page.locator("#review-new");
    await draft.fill("Keep the draft");
    const placement = page.getByRole("button", { name: "Place a comment pin on the preview" });
    await press("Pin on preview");
    await placement.press("ArrowDown");
    await placement.press("Shift+ArrowRight");
    if (!(await placement.textContent()).includes("51% from the left, 55% from the top")) throw new Error("keyboard comment pin did not move");
    await placement.press("Escape");
    await expect("#review-new:focus");
    deepStrictEqual(await draft.inputValue(), "Keep the draft");
    await press("Pin on preview");
    await placement.press("ArrowLeft");
    await placement.press("Space");
    await expect(".review-new");
    await expect("#review-new:focus");
    await press("Remove pin");
    deepStrictEqual(await draft.inputValue(), "Keep the draft");
    at("the client pins a comment"); await tap(".review-drop", [0.25, 0.38]); await fill("#review-new", "Show the tide time beside each arrival"); if (await visible("#review-name").count()) await fill("#review-name", "Ines Ortega");
    at("keep the pin and comment when the connection drops");
    await demo("offline");
    await press("Post");
    await toast("Comment not sent");
    await expect(".review-new");
    deepStrictEqual(await draft.inputValue(), "Show the tide time beside each arrival");
    await demo("offline");
    await press("Post"); await toast("Comment 4 posted");
    at("and leaves an email"); await fill("#review-email input, input#review-email", "ines@portofastoria.example"); await page.locator('form[data-submit="review-email"]').evaluate((f) => f.requestSubmit()); await toast("ines@portofastoria.example");
    at("stop and restart version emails"); await press("Stop emailing me"); await press("Email me new versions"); await fill("input#review-email", "ines@portofastoria.example"); await press("Save");
    at("the builder selects the pin"); await demo("builder"); await route("design"); await tap('[data-act="design-pin"][data-n="4"]');
    at("the builder sends it to an agent");
    const story = 'spec/review/index.md, "Story: Comment and approve as a client"';
    deepStrictEqual(await visible('#comment-4 [data-quint="sendToAgent"]').getAttribute("data-story"), story);
    deepStrictEqual(await visible('#comment-4 [data-quint="sendToAgent"]').getAttribute("data-version"), "4");
    await press("Send to an agent"); await toast("Sent to an agent");
    at("open the comment's saved thread without starting a second one");
    const link = await page.evaluate(() => VC.state.design.comments.find((comment) => comment.n === 4).thread);
    const count = await page.evaluate(() => VC.state.threads.length);
    deepStrictEqual(await visible(`#comment-4 [data-go="chat/${link}"]`).getAttribute("data-story"), story);
    await press("Open thread", page.locator("#comment-4"));
    await route(`chat/${link}`);
    deepStrictEqual(await page.evaluate(() => VC.state.threads.length), count);
    await open("design"); await tap('[data-act="design-pin"][data-n="4"]');
    at("the agent's fix is merged"); await wait(60); await press("Merge"); await wait(2); await see("v5");
    const fix = await page.evaluate((thread) => VC.state.runs.find((r) => r.thread === thread && r.state === "ok").id, link);
    const target = `chat/${link}?revision=${encodeURIComponent(fix)}`;
    at("the client sees what changed"); await open("review"); await expect(".review-since", "no New since your last visit"); await see("New since your last visit", "v5");
    at("and approves"); await press("Approve v5"); await toast("Approved v5"); await see("You approved v5");
    at("open the example email without changing anything"); await press("Stop version emails");
    const stop = await page.evaluate(() => location.hash.slice(1));
    await open("review"); await see("Version emails on", "You approved v5");
    at("the builder closes the review"); await demo("builder"); await tap("#design-share"); await open("review"); await see("This link has ended");
    at("the email still lets the client unsubscribe"); await open(stop); await press("Stop emailing me"); await see("Version emails stopped");
    at("old mail cannot stop a later subscription"); await open("design"); await tap("#design-share"); await open("review"); await see("You approved v5"); await press("Email me new versions"); await fill("input#review-email", "ines@portofastoria.example"); await press("Save");
    await open(stop); await press("Stop emailing me"); await open("review"); await see("Version emails on", "You approved v5");
    at("keep a design request with its project while building in another");
    await demo("builder"); await press("Ask for a change"); await route(target);
    deepStrictEqual(await page.evaluate(() => VC.chatDraft(VC.state).draft.designChange), { thread: link, revision: fix, version: 5 });
    const change = "Emphasize arrival times on the harbor map";
    await fill("#chat-input", change);
    await open("projects"); await project("ledgerline");
    const invoice = "Show the refund date on statements";
    await fill("#chat-input", invoice); await press("Send");
    if (await page.evaluate(() => VC.state.goal?.text) !== invoice) throw new Error("The Harbor design request stopped Ledgerline from building");
    await open("projects"); await project("harbor", target);
    if (await page.locator("#chat-input").inputValue() !== change) throw new Error("Harbor lost its design request");
    await press("Send"); await expect('[data-act="build-plan"]', "The design change skipped approval");
    deepStrictEqual(await page.evaluate((id) => VC.state.messages[id].findLast((m) => m.from === "me").text, link), `Design v5 · ${fix}\n${change}`);
    at("select an earlier design and edit its exact thread and revision");
    const toggleLink = async (action) => {
      const toggle = page.getByRole("checkbox", { name: "Client link" });
      deepStrictEqual(await toggle.getAttribute("data-story"), 'spec/review/index.md, "Story: Share a prototype with a client"');
      deepStrictEqual(await toggle.getAttribute("data-quint"), action);
      await tap("#design-share");
    };
    await open("design"); await toggleLink("stopSharing");
    await press("Version 5, pick a version");
    await tap('[role="menuitemradio"][data-act="design-version"][data-n="3"]');
    const selected = "design?view=review&thread=t5&revision=r-479";
    await route(selected); await see("Viewing v3");
    await press("Ask for a change"); await route("chat/t5?revision=r-479");
    await see("Design v3 · r-479", "Import NOAA tide tables");
    deepStrictEqual(await page.evaluate(() => VC.chatDraft(VC.state).draft.designChange), { thread: "t5", revision: "r-479", version: 3 });
    await fill("#chat-input", "Round tide height to one decimal"); await press("Send");
    await expect('[data-act="build-plan"]');
    deepStrictEqual(await page.evaluate(() => VC.state.messages.t5.findLast((m) => m.from === "me").text), "Design v3 · r-479\nRound tide height to one decimal");
    at("recover from a stale, ambiguous or mismatched review without exposing sharing");
    for (const invalid of ["thread=t5&revision=r-481", "thread=t5&thread=t4", "revision=", "revision=gone", "thread=root", "view=edit"]) {
      await open("design?view=review&" + invalid);
      await see("This review link no longer identifies an available preview.");
      deepStrictEqual(await page.locator(".design-frame, #design-share, [data-act=design-change]").count(), 0);
    }
    await press("Choose a current preview"); await route("design");
    at("protect a replacement link and open the copied address as a signed-out visitor");
    const password = "misty seaside morning";
    await fill("#share-password", "short");
    await page.evaluate(() => VC.render());
    deepStrictEqual(await page.locator("#design-share").isDisabled(), true);
    await fill("#share-password", password);
    await page.evaluate(() => VC.render());
    await toggleLink("share");
    await see("Password required"); await press("Copy link"); await toast("Copied");
    const protectedLink = await copiedReview();
    if (protectedLink === firstLink || await page.evaluate((secret) => JSON.stringify(VC.state.design).includes(secret), password)) throw new Error("Reused a link or saved its password in the project");
    at("renew the same protected link for a week");
    await press("Expire in seven days"); await demo("link-expire");
    await see("The link expired.", "the link and password", "Renew for seven days");
    deepStrictEqual(await page.getByRole("button", { name: "Copy link" }).count(), 0);
    await press("Renew for seven days");
    deepStrictEqual(await page.evaluate(() => VC.state.design.share.endsDay - VC.state.billing.day), 7);
    await see("Password required", "Remove expiry"); await press("Copy link"); await toast("Copied");
    deepStrictEqual(await copiedReview(), protectedLink);
    await open(selected); await see("Open current review");
    deepStrictEqual(await page.locator(".design-frame, #design-share").count(), 0);
    await press("Open current review");
    const previousViews = await views();
    await avatar("Sign out"); await open(firstLink); await see("This link has ended");
    await open(protectedLink);
    deepStrictEqual(await page.evaluate(() => VC.state.me.signedIn), false);
    const locked = async () => {
      deepStrictEqual(await page.locator(".review-head, .design-frame, .design-side, #review-new").count(), 0);
      if ((await page.locator("#app").innerText()).includes("Harbor Booking")) throw new Error("Locked review exposed the project");
    };
    const unlock = async (secret) => {
      const button = page.getByRole("button", { name: "Open review" });
      deepStrictEqual(await button.getAttribute("data-story"), 'spec/review/index.md, "Story: Comment and approve as a client"');
      deepStrictEqual(await button.getAttribute("data-quint"), "openLink");
      await fill("#review-password", secret);
      await page.evaluate(() => VC.render());
      await press("Open review");
    };
    await locked(); await unlock("incorrect password"); await see("Incorrect password"); await locked();
    deepStrictEqual(await views(), previousViews);
    await unlock(password); await see("Approve v5"); await expect("#review-name");
    deepStrictEqual(await views(), previousViews + 1);
    at("restore the same visitor's comment and pin without replaying feedback");
    const countPosts = () => page.evaluate(() => VC.state.design.comments.length);
    const beforePost = await countPosts();
    await tap(".review-drop", [0.4, 0.6]); await fill("#review-name", "Noah"); await fill("#review-new", "Show the monthly total");
    await demo("review-expire"); await press("Post"); await see("Your session expired"); await locked();
    await unlock(password); await expect(".review-new");
    deepStrictEqual(await draft.inputValue(), "Show the monthly total");
    deepStrictEqual(await countPosts(), beforePost);
    await press("Post"); await toast("Comment 5 posted");
    deepStrictEqual(await countPosts(), beforePost + 1);
    at("hide unsent replies and comments from a different visitor");
    await fill("#review-reply", "Keep the mobile spacing"); await fill("#review-new", "Use blue");
    await demo("review-expire"); await press("Approve v5"); await locked(); await unlock(password);
    await see("Approve v5");
    deepStrictEqual(await page.locator("#review-reply").inputValue(), "Keep the mobile spacing");
    await demo("review-visitor"); await locked(); await unlock(password);
    deepStrictEqual(await draft.inputValue(), ""); await expect("#review-name");
    await tap("#comment-5 .design-c-head");
    deepStrictEqual(await page.locator("#review-reply").inputValue(), "");
  }],
  ["A limit hits", "agents", async ({ at, press, toast, see, tap, fill, demo, expect, project, page, has, dialog, thread }) => {
    at("the 5-hour window fills"); await demo("limit"); await toast("ChatGPT Pro");
    at("the current account moves"); await see("Claude Max to ChatGPT Pro");
    at("the next vendor fills"); await demo("limit"); await toast("AI Ultra");
    at("a second account of the same vendor asks first"); await demo("limit"); await tap('[data-name="inbox"]'); await expect('.drawer [data-act="agents-ask-yes"]', "no Switch to Claude work seat? in Waiting on you"); await see("Switch to Claude work seat?");
    at("switch"); await tap('.drawer [data-act="agents-ask-yes"]'); await toast("Claude work seat"); if (await has(".drawer")) await press("Close");
    at("the next thread opens on it and says why"); await project("harbor"); await fill("#chat-input", "Add a waitlist"); await press("Send"); await see("A goal is open"); await press("Stop Ship the Port of Astoria pilot by Friday and start this"); await see("Then this starts: Add a waitlist"); await press("Stop the goal", dialog()); await see("Goal stopped", "on Claude work seat, because Claude Max is full");
    at("an earlier goal’s reviewed work stays separate from the waitlist");
    await thread("t4"); await press("Merge"); await toast("Merged");
    await thread("root");
    if (!await page.evaluate(() => VC.state.goal?.text === "Add a waitlist" && VC.state.goal.done === 0 && VC.state.goal.total === 1)) throw new Error("the previous goal advanced the waitlist");
  }],
  ["Ship to the stores", "ship", async ({ at, press, toast, see, route, wait, tap, dialog, page, passkey, expect, reach, fill, nav, has }) => {
    const head = () => page.locator(".ship-head .btn.primary").filter({ visible: true }).first();
    const walk = async (until) => {
      for (let i = 0; i < 10; i += 1) {
        const form = page.locator('[aria-label="Your part"] form').filter({ visible: true }).first();
        if (!(await head().count()) && !(await form.locator(".btn.primary").count())) throw new Error(`neither the header nor the form has a primary before ${until}`);
        const label = (await head().count()) ? (await head().innerText()).trim() : "";
        if (label === until) return;
        if (await form.count()) {
          await form.locator('input[type="file"]').setInputFiles({ name: "key.p8", mimeType: "text/plain", buffer: Buffer.from("key") });
          for (const input of await form.locator("input.mono").all()) await input.fill("ABC123");
          await form.evaluate((f) => f.requestSubmit());
          await page.waitForTimeout(30);
        } else await tap('[aria-label="Your part"] [data-act="ship-need"]');
        if (await dialog().count()) await passkey();
      }
      throw new Error(`the header never offers ${until}`);
    };
    at("open macOS");
    const destination = page.getByLabel("Destination", { exact: true });
    const selected = async (target) => {
      await destination.locator(`option[value="${target}"][selected]`).waitFor({ state: "attached", timeout: 3000 });
      deepStrictEqual(await destination.inputValue(), target);
    };
    await selected("web");
    await destination.selectOption("macos"); await selected("macos"); await route("ship/macos"); await see("Your part");
    await page.goBack(); await selected("web"); await route("ship");
    await page.goForward(); await selected("macos"); await route("ship/macos");
    at("follow the checklist"); await walk("Build");
    at("build it"); await press("Build", page.locator(".ship-head")); await toast("Build 1 started"); await wait(14);
    at("try it on a Mac"); await press("Try on Mac"); await route("ship/macos"); await expect('[data-act="ship-try-stop"]', "no Try panel");
    at("stop without a recording receipt"); await tap('[data-act="ship-try-stop"]');
    await see("No recording confirmed for this session.");
    if (await has('[data-act="ship-watch"]')) throw new Error("Stopped session offered a recording without evidence");
    at("release the download"); await press("Release download"); if (await dialog().count()) await passkey(); await toast("public download"); await see("HarborBooking-1.dmg");
    at("start a new project"); await reach('.rail [data-act="new-project"]'); await fill("#np-prompt", "A booking page for my yoga studio with class passes"); await fill("#np-name", "Yoga Studio"); await press("Start", dialog()); await route("chat");
    at("approve the plan for this project"); await press("Review plan"); await press("Approve plan & build"); await route("design");
    at("open iOS"); await nav("ship"); await destination.selectOption("ios"); await selected("ios"); await route("ship/ios");
    at("walk the Apple checklist"); await walk("Build");
    at("build for TestFlight"); await press("Build", page.locator(".ship-head")); await wait(14); await see("In TestFlight");
    at("try on an iPhone"); await press("Try on iPhone"); await route("ship/ios"); await expect('[data-act="ship-try-stop"]', "no Try panel");
    at("submit with a passkey"); await press("Submit to App Store"); await passkey(); await toast("submitted"); await route("ship/ios");
  }],
  ["Out and about", "chat", async ({ at, press, toast, see, tap, dialog, demo, has, page }) => {
    at("the approval is in the bell"); await tap('[data-name="inbox"]'); await see("Priya Raman asked to raise the Fieldnotes cap"); await press("Close");
    at("open the push"); await demo("phone"); await see("Priya Raman asked to raise the Fieldnotes cap"); await tap('.dialog [data-act="approve"][data-id="i3"]'); await see("Confirm it's you", "Raise the Fieldnotes cap from 16.67 points to 66.67 points", await page.evaluate(() => `${(VC.state.projects.find((p) => p.id === "fieldnotes").spentCents / 30).toFixed(2)} points spent`));
    at("approve with a passkey"); await press("Raise to 66.67 points", dialog()); await toast("Fieldnotes cap 66.67 points. Builds resumed");
    at("answer in Telegram"); await demo("phone"); await see("Telegram"); await press("Full refund up to 48 hours", dialog()); await toast("Sent to Deposit and refund rules");
    if (await dialog().getByText("Prorate by days of notice").count()) throw new Error("the question still waits");
  }],
  ["The bill", "projects", async ({ at, press, toast, see, tap, fill, route, dialog, demo, passkey, project, thread, expect, nav, has, page, reach, open, offlinePicker }) => {
    at("the meter opens Billing"); await tap('.rail-meter, .topbar-meter'); await route("usage"); await see("Billing", "Base points", "Markup", "Points used", "Machines", "125.00 points", "GitHub Actions costs 0 points to Slop");
    if (await has("#usage-auto") || await has('[data-act="workspace-top-up"]')) throw new Error("a legacy account can buy new usage through a retired payment path");
    await press("Add domain funds");
    await fill("#usage-top-up", "8.20");
    await press("Simulate payment of $8.20");
    await see("Enter $10.00");
    await expect('.dialog [role="alert"]', "an underfunded deposit reached approval");
    await fill("#usage-top-up", "25.01");
    await press("Simulate payment of $25.01");
    await expect('.dialog [role="alert"]', "a deposit over the pilot limit reached approval");
    await press("Cancel", dialog());
    at("a pending domain order blocks deposits and refunds, even during passkey approval");
    const deposits = () => page.evaluate(() => VC.state.billing.ledger.filter((payment) => payment.domain).length);
    const beforeHold = await deposits();
    await press("Add domain funds");
    await fill("#usage-top-up", "25");
    await press("Simulate payment of $25.00");
    await page.evaluate(() => VC.state.org.domainPilotOrders.push({
      org: VC.state.org.slug, project: "harbor", orderId: "order-harbor", hostname: "harbor.example", status: "checking", sandbox: false, registrationCents: 1143,
    }));
    await passkey();
    if (await deposits() !== beforeHold || await has('[data-act="open-top-up"],[data-name="refund"]')) throw new Error("a pending domain order allowed a wallet change");
    await press("View domain order");
    await see("Pending domain order", "Project Harbor Booking", "harbor.example", "$11.43", "Awaiting registrar confirmation", "Order order-harbor");
    await expect('.dialog [data-act="copy"][data-text="order-harbor"]', "the receipt cannot copy its order ID");
    await press("Close", dialog());
    await nav("team"); await press("Close organization");
    await see("Refundable cash now", "$0.00", "Refunds are on hold until the domain order is settled.");
    deepStrictEqual(await dialog().locator('[data-tick="refundable"]').innerText(), "$0.00");
    await press("Cancel", dialog()); await nav("usage");
    await page.evaluate(() => { VC.state.org.domainPilotOrders[0].status = "released"; VC.render(); });
    await expect('[data-act="open-top-up"]', "a released hold still prevents deposits");
    at("a removed project cannot redirect a cap edit to the organization");
    const orgCap = await page.evaluate(() => VC.state.billing.capCents);
    await tap('[data-quint="changeProjectCap"][data-id="fieldnotes"]');
    await fill("#usage-cap-input", "10");
    await page.evaluate(() => {
      VC.state.ui.capFor = "removed-project";
      document.querySelector('form[data-submit="save-cap"]').requestSubmit();
    });
    await toast("This project is no longer available.");
    deepStrictEqual(await page.evaluate(() => VC.state.billing.capCents), orgCap);
    at("a large increase requires the exact cap even with a higher personal approval preference");
    const preference = await page.evaluate(() => {
      const prefs = VC.state.prefs.approve;
      const before = prefs.spendCents;
      prefs.spendCents = 2000;
      return before;
    });
    await tap('[data-quint="changeProjectCap"][data-id="fieldnotes"]');
    await fill("#usage-cap-input", "33.34");
    await expect('.dialog button[type="submit"]', "a 500-unit raise required a passkey");
    await fill("#usage-cap-input", "33.37");
    await see("Raising the cap from 16.67 points to 33.37 points requires a passkey.");
    await page.evaluate(() => { VC.state.projects.find((p) => p.id === "fieldnotes").capCents = 501; });
    await press("Approve with passkey", dialog());
    await toast("The cap changed. Review the new limit before approving.");
    deepStrictEqual(await page.evaluate(() => VC.state.projects.find((p) => p.id === "fieldnotes").capCents), 501);
    await page.evaluate((before) => {
      VC.state.prefs.approve.spendCents = before;
      VC.state.projects.find((p) => p.id === "fieldnotes").capCents = 500;
      VC.render();
    }, preference);
    at("set a cap"); await tap('[data-act="open-cap"]'); await fill("#usage-cap-input", "10"); await tap('.dialog button[type="submit"], .dialog [data-act="passkey"]'); if (await dialog().count()) await passkey(); await toast("10.00 points");
    at("the spending cap also locks the Projects model picker");
    const chooseModel = await offlinePicker();
    await open("projects");
    const prompt = page.locator("#projects-prompt");
    const picker = page.locator(".projects-start").getByRole("button", { name: /^Model quality,/ });
    if (!await picker.evaluate((button) => button.matches(":disabled")) || !await page.locator(".projects-start button[type=submit]").isDisabled()) throw new Error("the paused project can still start work");
    at("edit a draft without starting a project at the cap");
    const count = await page.evaluate(() => VC.state.projects.length);
    await prompt.fill("A sailing calendar");
    await prompt.press("Enter");
    deepStrictEqual(await page.evaluate(() => VC.state.projects.length), count);
    deepStrictEqual(await prompt.inputValue(), "A sailing calendar");
    at("a thread pauses at the cap"); await project("harbor"); await thread("t1"); await see("Paused at the cap");
    at("raise it with a passkey");
    const raise = page.getByRole("button", { name: /^Raise to [\d,.]+ points$/ }).filter({ visible: true }).first();
    const raised = Number((await raise.innerText()).replace(/[^0-9.]/g, ""));
    if (raised * 30 <= await page.evaluate(() => VC.state.billing.spentCents)) throw new Error("the offered cap does not allow more paid work");
    await raise.click(); await passkey(); await toast(`cap ${raised.toFixed(2)} points`);
    if (await has(".chat-foot .strip.warn")) throw new Error("the thread is still paused");
    at("the wallet runs out"); await demo("run-out"); await see("Production stops in 7");
    await expect('.banner:has-text("Builds paused · Production stops in")');
    at("one wallet reminder in Waiting on you"); await tap('[data-name="inbox"]');
    const reminder = page.locator('.drawer [data-quint="warningsDue"]');
    deepStrictEqual(await reminder.count(), 1);
    deepStrictEqual(await reminder.getAttribute("data-story"), 'spec/billing/index.md, "Story: Never be surprised by a bill"');
    await expect('.drawer [data-quint="warningsDue"]:has-text("Production stops in") button', "the wallet reminder has no billing action");
    await press("Close");
    at("production stops"); await demo("skip-stop"); await see("Production stopped · data, domains and secrets kept 30 days");
    at("add refundable domain funds without restoring usage");
    await open("usage");
    await press("Add domain funds");
    await fill("#usage-top-up", "12.35");
    await press("Simulate payment of $12.35");
    await passkey();
    await toast("Added $12.35 for domains");
    if (!await page.evaluate(() => VC.wallet(VC.state).funds === 0 && VC.state.billing.stop?.stopped && VC.state.billing.ledger[0].cashCents === 1235)) throw new Error("a domain deposit added usable points or restarted production");
    await press("Request refund"); await see("$12.35 returns"); await passkey(); await toast("Refunded $12.35");
    if (!await page.evaluate(() => VC.wallet(VC.state).funds === 0 && VC.state.billing.stop?.stopped && !VC.state.billing.ledger.reduce((sum, row) => sum + (row.domain ? row.cashCents : 0), 0))) throw new Error("refunding a domain deposit changed usable points or left refundable cash");
    at("honor a $25 wallet payment approved before domain-only deposits");
    await demo("legacy-receipt"); await toast("Production is back");
    if (!await page.evaluate(() => VC.state.billing.ledger[0].cents === 3750 && VC.state.billing.ledger[0].cashCents === 2500 && !VC.state.billing.ledger[0].expiresAt)) throw new Error("the legacy wallet lost its nonexpiring 50% bonus");
    if (await has(".banner")) throw new Error("the banner stayed");
    at("the wallet reminder clears"); await tap('[data-name="inbox"]');
    deepStrictEqual(await reminder.count(), 0);
    await press("Close");
    at("builds resume at once"); if (await page.evaluate(() => VC.state.threads.some((t) => t.capPaused) || [...document.querySelectorAll("#app button")].some((b) => { const m = b.innerText.match(/^Raise to (\d+)/); return m && Number(m[1]) * 30 <= VC.state.billing.capCents; }))) throw new Error("a thread is still paused, or a raise is not above the cap");
    at("choose a model again when the project form resumes");
    await open("projects");
    deepStrictEqual(await prompt.inputValue(), "A sailing calendar");
    await chooseModel("Normal", "High");
    if (!await prompt.isEnabled() || await page.evaluate(() => VC.state.ui.newProject.tier) !== "High") throw new Error("the funded project form did not accept a model change");
    at("a midterm builder cannot generate before payment");
    const ana = async (from, to) => {
      await nav("team");
      await tap(`[aria-label="Ana Souza, ${from}"]`);
      const roleAction = `[data-story='spec/identity/index.md, "Story: Work as a team"'][data-quint="changeRole"]`;
      await tap(`${roleAction}[data-role="${to}"]`);
      if (to === "Billing") {
        deepStrictEqual(await page.evaluate(() => VC.state.team.find((m) => m.name === "Ana Souza").role), from);
        await expect(`.dialog button${roleAction}`);
        await press("Make Billing", dialog());
      }
      await nav("usage");
    };
    const seat = () => page.evaluate(() => {
      const s = VC.state;
      const m = s.team.find((x) => x.name === "Ana Souza");
      const w = VC.wallet(s);
      return { ana: VC.covered(s, m), owner: VC.canGenerate(s), amount: VC.bill(s).plan, included: w.included, balance: w.balance, entries: s.billing.ledger.length, end: s.billing.term.end };
    });
    await ana("Billing", "Developer");
    at("resumed machines consume wallet funds independently of seat purchases");
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const resumed = await seat();
    await page.clock.runFor(20_000);
    const before = await seat();
    if (before.balance >= resumed.balance || before.entries !== resumed.entries) throw new Error("resumed usage was not metered against the wallet");
    if (before.ana || !before.owner || before.included !== 11250 || before.amount !== 7500) throw new Error("the roster changed paid access");
    const asAna = async (paid) => {
      at(paid ? "the paid builder shares the workspace allowance" : "the new builder waits for payment");
      await nav("team");
      await demo("view-as");
      await demo("view-as");
      await toast("Viewing as Ana Souza, Developer");
      const message = paid ? "Generation uses your workspace allowance." : "Ask an Owner or Billing member to approve your builder seat.";
      await see(message);
      await nav("agents");
      await see("Generation allowance");
      await see(message);
      await project("harbor");
      await thread("root");
      if (paid) {
        await expect("#chat-input", "a paid builder cannot type without a personal agent");
        if (await has(".chat-foot [role=status]") || !await page.evaluate(() => VC.canGenerate(VC.state) && VC.nextAccount(VC.state)?.where === "slop")) throw new Error("a paid builder is blocked or sees a routine credit notice");
      } else await see(message);
      if (await has('[data-go="usage"]')) throw new Error("developer sees billing controls");
      if (!paid) {
        await demo("phone");
        await fill("#phone-input", "Add a calendar");
        await press("Send", dialog());
        await toast(message);
        if (await page.locator("#phone-input").inputValue() !== "Add a calendar") throw new Error("blocked request lost its draft");
        await fill("#phone-input", "");
        await page.keyboard.press("Escape");
      }
      await demo("view-as");
      await nav("usage");
    };
    await asAna(false);
    await press("Review prorated price");
    await press("Approve $12.50 with passkey");
    await page.keyboard.press("Escape");
    await see("Open Stripe Checkout");
    if (JSON.stringify(await seat()) !== JSON.stringify(before)) throw new Error("passkey approval changed funds or access");
    at("an old checkout cannot grant a replacement seat");
    await ana("Developer", "Billing");
    await ana("Billing", "Developer");
    await press("Open Stripe Checkout");
    if (await has('[data-act="builder-pay"]')) throw new Error("the stale checkout still accepts payment");
    await press("Cancel checkout");
    at("half a month adds one seat and 62.50 points without changing the term or wallet");
    await press("Review prorated price");
    await see("62.50 points");
    await passkey();
    await press("Simulate payment of $12.50");
    const after = await seat();
    if (JSON.stringify(after) !== JSON.stringify({ ...before, ana: true, amount: 8750, included: 13125 })) throw new Error("the prorated payment changed the wallet, term or wrong seats");
    await see("Currently renewing · 4", "$100.00/mo");
    await page.clock.resume();
    await asAna(true);
    await ana("Developer", "Billing");
    await see("Currently renewing · 3", "$75.00/mo");
    await ana("Billing", "Developer");
    if ((await seat()).ana) throw new Error("a returning builder inherited a previous grant");
    await see("Review prorated price");
    at("generation follows the signed-in workspace and stops when its trial expires");
    await reach('[data-act="open-dialog"][data-name="orgs"]');
    await press("Mara Okafor", dialog());
    await nav("agents");
    await see("Free includes 10 prompts and 2 hours of machine builds.");
    await demo("end-trial");
    await see("A paid workspace subscription is required to generate apps.");
    await press("Open billing");
    await see("Review workspace price");
    if (await has('[data-act="open-top-up"]')) throw new Error("a workspace outside the pilot can deposit domain funds");
  }],
  ["A deal key", "usage", async ({ at, press, toast, see, fill, tap }) => {
    at("open the deal key field"); await press("Have a deal key?"); await fill("#usage-key", "VC-LAUNCH-0051"); await press("Apply");
    await see("No deal key VC-LAUNCH-0051");
    at("apply the issued sample only"); await fill("#usage-key", " vc-launch-0050 "); await press("Apply"); await toast("50%");
    at("the markup changes now, the plan fee from January"); await see("Example · Launch week", "from January");
    at("removing it does not restore the last use"); await tap('[data-act="remove-key"]'); await toast("Removed VC-LAUNCH-0050");
    await press("Have a deal key?"); await fill("#usage-key", "VC-LAUNCH-0050"); await press("Apply");
    await see("VC-LAUNCH-0050 has no uses left");
  }],
  ["Leaving", "chat", async ({ at, press, toast, see, route, wait, tap, nav, open, passkey, reach, avatar, has, dialog, demo, fill, page }) => {
    at("a sole owner gets a direct way to appoint someone before deleting an account");
    await avatar("Your account");
    await press("Delete my account");
    await see("You’re the only verified Owner", "Transfer ownership or close this organization first.");
    if (await has("#prefs-delete")) throw new Error("A sole owner could confirm account deletion");
    await press("Open Team for Tidewater Studio", dialog());
    await route("team/members");
    await open("chat");
    at("reopen version history through the project menu");
    if (await has(".project-switch")) {
      await tap(".project-switch");
      await tap('.menu-pop [role="menuitem"]:has-text("Version History")');
    } else await nav("settings/code?history=open");
    await route("settings/code?history=open");
    if (!await has('[data-disclosure="settings-history-harbor"][open] .set-commit')) throw new Error("Version History is still collapsed");
    await reach('[data-act="open-project"][data-id="harbor"]');
    at("open Project settings"); if (await has(".project-switch")) { await tap(".project-switch"); await tap('.menu-pop [role="menuitem"]:has-text("Project settings")'); } else await nav("settings"); await route("settings"); await see("Project settings", "General", "Code");
    at("sync to GitHub"); await tap('[data-act="settings-sync"]'); await see("Merge in slop.tech turns off"); await press("Connect GitHub", dialog()); await see("Waiting for GitHub"); await demo("github-app"); await see("Repository"); await press("Turn on sync", dialog()); await toast("github.com/tidewater/harbor-booking");
    at("export a copy"); await press("Export complete project"); await wait(6); await tap('[data-act="settings-download"]'); await toast("harbor-booking"); await see("pnpm cli deploy");
    at("return to the same source archive"); await press("Export source"); await open("projects"); await wait(6); await open("settings/code"); await see("Download again within 10 minutes");
    await tap('[data-act="settings-download"][data-scope="source"]'); await toast("harbor-booking-source.tar.gz");
    at("delete the project"); await tap('[data-name="delete-project"]'); await passkey(); await toast("Harbor Booking deleted"); await route("projects"); await see("Deleted (1)");
    at("find projects without hiding approvals or deleted projects");
    const cards = page.locator(".projects-card .name");
    const all = await cards.allTextContents();
    await fill("#find-project", "  LeDg  ");
    deepStrictEqual(await cards.allTextContents(), ["Ledgerline"]);
    await fill("#find-project", "missing project");
    await see("No projects match this name.", "Waiting on you", "Deleted (1)");
    await tap('[data-act="project-clear"]');
    deepStrictEqual(await cards.allTextContents(), all);
    if (!await has("#find-project:focus")) throw new Error("Clearing the search lost focus");
    at("it can be restored"); await tap('.disclosure summary:has-text("Deleted (1)")'); await see("Restore", "30 days left");
    at("switch organizations with an active search");
    await fill("#find-project", "ledger");
    await reach('[data-act="open-dialog"][data-name="orgs"]');
    await press("Mara Okafor", dialog());
    deepStrictEqual(await cards.allTextContents(), ["Tide clock"]);
    if (await has("#find-project")) throw new Error("The single-project workspace inherited a search");

    at("open settings from the project card without entering chat");
    await press("Settings for Tide clock");
    await route("settings");
    await see("Project settings", "Tide clock");
    await nav("projects");
    at("open the naming option directly, then return to the brief");
    await press("Start with a name");
    if (!await has("#np-name:focus")) throw new Error("Naming a project did not focus its name");
    await press("Cancel", dialog());
    at("write a multiline project brief and attach files from the workspace");
    const prompt = page.locator("textarea#projects-prompt");
    await prompt.press("Enter");
    if (!await has("#projects-prompt:focus")) throw new Error("Empty start lost the brief");
    await prompt.fill("A tide clock");
    await prompt.dispatchEvent("keydown", { key: "Enter", isComposing: true });
    await prompt.press("Shift+Enter");
    await prompt.pressSequentially("Show sunrise");
    await page.locator("#projects-prompt-files").setInputFiles({ name: "tide.txt", mimeType: "text/plain", buffer: Buffer.from("Morning") });
    await page.getByRole("button", { name: "Remove tide.txt" }).waitFor({ timeout: 4000 });
    deepStrictEqual(await prompt.inputValue(), "A tide clock\nShow sunrise");
    await press("Remove tide.txt");
    deepStrictEqual(await prompt.inputValue(), "A tide clock\nShow sunrise");
    at("start a project directly from a file");
    await prompt.fill("");
    await page.locator("#projects-prompt-files").setInputFiles({ name: "sunrise.txt", mimeType: "text/plain", buffer: Buffer.from("Show sunrise") });
    await page.getByRole("button", { name: "Remove sunrise.txt" }).waitFor({ timeout: 4000 });
    await prompt.press("Enter");
    await page.waitForURL(/#chat$/, { timeout: 4000 });
    await route("chat");
    await see("sunrise.txt", "Review plan");
    at("require the same approval for closing a workspace by keyboard or button");
    const beforeClosing = () => page.evaluate(() => [VC.state.org.name, VC.state.projects.length, VC.state.org.deleted, VC.state.audit.length]);
    const active = await beforeClosing();
    await nav("team");
    for (const input of ["Enter", "Control+Enter", "button"]) {
      await press("Close organization"); await fill("#team-delete-org", "Mara Okafor");
      const confirm = dialog().getByRole("button", { name: "Close organization", exact: true });
      deepStrictEqual(await confirm.getAttribute("data-story"), 'spec/identity/index.md, "Story: Close the organization"');
      deepStrictEqual(await confirm.getAttribute("data-quint"), "closeOrganization");
      if (input === "button") await press("Close organization", dialog());
      else await page.locator("#team-delete-org").press(input);
      await see("Confirm it's you", "Close Mara Okafor");
      deepStrictEqual(await beforeClosing(), active);
      if (input !== "button") await press("Cancel", dialog());
    }
    await passkey(); await route("projects"); await toast("Mara Okafor closed. Restore it within 30 days");
    deepStrictEqual(await page.evaluate(() => VC.state.orgs.find((o) => o.org.name === "Mara Okafor").org.deleted.daysLeft), 30);
    at("a passkey removal expires without changing access or approving anything");
    await open("prefs/sign-in");
    const proof = 'spec/identity/index.md, "Story: Sign in and stay signed in"';
    const keys = () => page.evaluate(() => [VC.state.prefs.passkeys.map((k) => k.name), VC.state.audit.length]);
    const initialKeys = await keys();
    const phone = page.getByRole("button", { name: "Remove passkey iPhone Face ID" });
    deepStrictEqual(await phone.isDisabled(), true);
    await press("Verify with a passkey");
    await press("Remove passkey iPhone Face ID");
    await see("It can no longer sign in or approve.");
    await page.clock.fastForward(302_000);
    deepStrictEqual(await dialog().count(), 0);
    deepStrictEqual(await keys(), initialKeys);
    await press("Verify with a passkey");
    await press("Remove passkey iPhone Face ID");
    deepStrictEqual(await dialog().locator('[data-quint="removePasskey"]').getAttribute("data-story"), proof);
    await press("Remove passkey", dialog());
    deepStrictEqual(await keys(), [["MacBook Pro Touch ID"], initialKeys[1]]);
    if (await has('[data-act="ask-remove-passkey"]')) throw new Error("The last passkey can be removed");
    await press("Add a passkey");
    await fill("#prefs-passkey-name", "Backup");
    deepStrictEqual(await dialog().locator('[data-quint="addPasskey"]').getAttribute("data-story"), proof);
    await press("Create passkey", dialog());
    deepStrictEqual(await keys(), [["MacBook Pro Touch ID", "Backup"], initialKeys[1]]);
    at("review device access with every organization closed");
    await page.evaluate(() => { VC.state.org.deleted = { daysLeft: 30, projects: VC.state.projects.map((p) => p.id) }; });
    await open("closed");
    await press("Your account");
    await see("Signed in as mara@tidewater.example", "This device");
    await press("Closed · Review");
    await see("Your organizations are closed");
    deepStrictEqual(await page.evaluate(() => VC.memberships().every((o) => o.org.deleted?.daysLeft === 30)), true);
    at("return after leaving the last workspace and review devices without creating another");
    await press("Sign out");
    await route("signin?mode=in");
    await page.evaluate(() => {
      for (const o of VC.memberships()) o.team = o.team.filter((m) => m.email !== VC.state.me.email);
      delete VC.state.org.deleted;
    });
    await press("Sign in with passkey");
    await press("Your account", dialog());
    await route("prefs/sign-in");
    await see("Signed in as mara@tidewater.example", "This device", "New organization");
    if (await has(".rail-org, [data-go=projects], [data-go=closed]")) throw new Error("Account linked to a former organization");
    deepStrictEqual(await page.evaluate(() => VC.memberships().length), 0);
    await press("Sign out");
    await route("signin?mode=in");
  }],
  ["Change the requirements", "prd", async ({ at, press, toast, see, tap, fill, wait, expect, visible, page, has, open, route }) => {
    at("keep the last result of each rule while only the thread has a check");
    await wait(1);
    await expect('#prd-booking [data-act="prd-rule"]:has-text("A stay moves only to a berth the boat fits") [aria-label="proved"]');
    await expect('#prd-booking [data-act="prd-rule"]:has-text("Moving a stay never changes its dates") [aria-label="not checked"]');
    await expect('#prd-report [data-act="prd-rule"]:has-text("Tested") [aria-label="tested on simulated runs, not proved"]');
    await expect('#prd-deposits [data-act="prd-rule"]:has-text("Failing") [aria-label="failing"]');
    await expect('#prd-booking [data-act="prd-rule"]:has-text("A berth can be fully booked"):has-text("Tested")');
    await tap('#prd-booking [data-act="prd-rule"]:has-text("Moving a stay never changes its dates")');
    await expect('#prd-booking pre:has-text("stepMoveKeepsDates")');
    await tap('#prd-booking [data-act="prd-rule"]:has-text("Moving a stay never changes its dates")');
    if (await has("#prd-booking pre")) throw new Error("Rule details did not close");
    at("open the failed reminder check on the affected stay");
    await open("build?run=r-478");
    await press("Review failed check in Plan");
    await route("prd/booking?story=Move%20a%20stay&run=r-478");
    await expect('#prd-booking .prd-story[aria-current="true"] li:has-text("Needs attention"):has-text("POST /api/stays/:id/reminders · 409")');
    if (await has('#prd-booking li:has-text("Save the new berth")')) throw new Error("Plan mixed in another thread's checks");
    await tap('#prd-booking .prd-story[aria-current="true"] button:has-text("View checks")');
    await route("build?run=r-478");
    await press("Review failed check in Plan");
    at("group missed checks by the story that Plan actually opens");
    const failBoth = async (title) => {
      await page.evaluate((story) => {
        const run = VC.state.runs.find((row) => row.id === "r-478");
        run.failedExpectation = 1;
        run.alsoMissing = [2];
        VC.state.threads.find((row) => row.id === run.thread).apiChecks[0][2] = story;
      }, title);
      await open("build?run=r-478");
      await press("Review 2 failed checks in Plan");
    };
    await failBoth("Story: Move a stay");
    await route("prd/booking?story=Move%20a%20stay&run=r-478");
    deepStrictEqual(await page.locator('#prd-booking .prd-story[aria-current="true"] b:has-text("Needs attention")').count(), 2);
    await failBoth("Run the day");
    await route("prd?run=r-478");
    await expect('#prd-booking li:has-text("Reject a second reminder after a move"):has-text("Needs attention") code:has-text("POST /api/stays/:id/reminders · 409")');
    await expect('#prd-report li:has-text("Read scheduled reminders"):has-text("Needs attention") code:has-text("GET /api/stays/:id/reminders · 200")');
    if (await has('#prd-report li:has-text("Read arrivals")')) throw new Error("Plan mixed in the daily report's checks");
    await tap('.prd-index [data-go="prd/report?run=r-478"]');
    await route("prd/report?run=r-478");
    await expect('#prd-report li:has-text("GET /api/stays/:id/reminders · 200")');
    await tap('#prd-report .prd-story:has-text("Read scheduled reminders") button:has-text("View checks")');
    await route("build?run=r-478");
    await open("prd");
    at("only a real edit can put stories out of date");
    await tap("#prd-booking .prd-text");
    const saveSection = page.locator("#prd-booking").getByRole("button", { name: "Save", exact: true });
    deepStrictEqual(await saveSection.getAttribute("data-story"), 'spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"');
    deepStrictEqual(await saveSection.getAttribute("data-quint"), "editPrd");
    deepStrictEqual(await saveSection.isDisabled(), true);
    await fill("#prd-body", `  ${await page.locator("#prd-body").inputValue()}  `);
    deepStrictEqual(await saveSection.isDisabled(), true);
    at("edit a PRD section"); await fill("#prd-body", "A stay has an arrival and a departure date. No two stays may occupy the same berth on the same night. Checkout day is free for the next arrival. The harbormaster can move a stay to another berth that fits, and extend it by a night when the berth is free."); await press("Save"); await toast("out of date");
    at("its margin says so"); await see("2 stories out of date");
    at("send it to an agent"); await tap('#prd-booking .prd-note [data-act="prd-start"]'); await toast("Sent to an agent"); await expect("#prd-booking .prd-note", "the note does not show the thread");
    at("only Build shows the rule checked on the unmerged branch"); await wait(60);
    if (await has('#prd-booking [data-act="prd-rule"]:has-text("extend")')) throw new Error("A branch result appeared on main");
    const branch = await page.evaluate(() => VC.state.runs.find((r) => r.thread === VC.state.threads.find((t) => t.prd === "booking").id).id);
    await open("build?run=" + branch);
    await tap('summary:has-text("Rules in this thread")');
    await expect('[data-act="prd-rule"]:has-text("extend"):has-text("Proved")');
    await open("prd");
    at("merge it there"); await tap('#prd-booking .prd-note [data-act="prd-merge"]'); await toast("Merged");
    at("the new rule is being checked"); await expect('#prd-booking .prd-story-title:has-text("Move a stay") [aria-label="Checking"]', "the story is not being checked"); await expect('#prd-booking [data-act="prd-rule"]:has-text("extend"):has-text("Checking")', "the new rule is not waiting for its check");
    at("show other specs on main read-only without assigning their results to a Plan story");
    await page.evaluate(() => {
      const s = VC.state;
      const checking = s.runs.find((r) => r.thread === "root" && r.state === "run").id;
      s.specs.push({ id: "arrival", prd: [], stories: [{ title: "Check an arrival", rules: [
        { title: "An arrival has a date", state: "sim", checking },
        { title: "A stay needs a booking", state: "fail" },
      ] }] });
    });
    await open("prd/booking");
    await open("prd");
    const unmatched = 'section:has(> h2:text-is("Other specs on main"))';
    await expect(`${unmatched}:has-text("Check an arrival"):has-text("1 failing"):has-text("Checking") li:has-text("Tested"):has-text("Checking")`);
    if (await has(`${unmatched} button`)) throw new Error("An unmatched check can edit Plan or open missing Quint");
    at("only the checked rule is proved");
    await wait(70);
    await expect('#prd-booking [data-act="prd-rule"]:has-text("extend") [aria-label="proved"]', "the new rule is not proved");
    await expect(`${unmatched}:has-text("1 failing"):has-text("0 of 2 proved") li:has-text("Tested")`);
    if (await has(`${unmatched}:has-text("Checking")`)) throw new Error("A finished run still shows Checking");
    if (!(await page.evaluate(() => location.hash.startsWith("#prd")))) throw new Error("the route changed");
    at("a repaired build retires the earlier failed requirement");
    await open("prd?run=r-478");
    if (await has('li:has-text("Needs attention")')) throw new Error("An obsolete correction link revived a failed outcome");
    await open("build?run=r-478");
    if (await has('button:has-text("Review failed check in Plan"),a:has-text("Review failed check in Plan"),button:has-text("failed checks in Plan")')) throw new Error("An obsolete failure links to a current requirement");
    await press("2 backend checks in Plan");
    if (await has('#prd-booking li:has-text("Needs attention")')) throw new Error("The successful retry did not clear the failed outcome");
    at("inspect the daily report's verified backend checks");
    await open("build?run=r-481");
    await press("3 passed backend checks in Plan");
    await route("prd");
    await expect('#prd-report .prd-story:has-text("Deny non-staff access")');
    await expect('#prd-report .prd-story:has-text("Backend checks passed")');
    await tap('.prd-index [data-go="prd/report"]');
    await see("GET /api/arrivals · 403");
    at("keep the checks visible after removing their section");
    await tap("#prd-report .prd-text");
    await press("Remove section");
    await tap('.dialog [data-act="prd-remove"]');
    await open("build?run=r-481");
    await press("3 passed backend checks in Plan");
    await expect('.prd-row li:has-text("Run the day"):has-text("GET /api/arrivals · 403")');
    await see("GET /api/departures · 200", "GET /api/arrivals · 200");
    at("write a replacement section for the existing report story");
    await open("prd");
    await tap('.prd-loose li:has-text("Run the day") button:has-text("Write the section")');
    await fill("#prd-entry-title", "Daily operations");
    await fill("#prd-entry-body", "Show arrivals and departures for today.");
    await press("Save section");
    await expect('#prd-report:has-text("Daily operations"):has-text("Story out of date") .prd-story:has-text("Run the day")');
    await expect('#prd-report button:has-text("Update story")');
    at("write and edit stories without attaching unrelated check results");
    const write = async (action, title, body) => {
      await tap(`#prd-notify button:has-text("${action}")`);
      await fill("#prd-entry-title", title);
      await fill("#prd-entry-body", body);
      await press("Save story");
      await expect(`#prd-notify .prd-story:has-text("${title}"):has-text("${body}"):has-text("No rule results")`);
    };
    await write("Write the story", "Receive a reminder", "Tell me where to dock.");
    await write("Add story", "Pause reminders", "Let me skip a reminder.");
    await tap('#prd-notify .prd-story:has-text("Receive a reminder") button:has-text("Edit story")');
    await fill("#prd-entry-title", "Read arrival details");
    await fill("#prd-entry-body", "Include the berth and arrival time.");
    await press("Save story");
    await expect('#prd-notify:has-text("PRD out of date") .prd-story:has-text("Read arrival details"):has-text("Include the berth and arrival time.")');
    await expect('#prd-notify .prd-story:has-text("Pause reminders"):has-text("Let me skip a reminder.")');
    at("a concurrent section save leaves the story draft available to copy");
    await tap('#prd-notify .prd-story:has-text("Pause reminders") button:has-text("Edit story")');
    await fill("#prd-entry-body", "Skip the next two reminders.");
    await page.locator("#prd-notify .prd-text").evaluate((node) => node.click());
    await page.locator("#prd-body").evaluate((node) => {
      node.value = "Deliver reminders to the booking address.";
      node.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await page.locator("#prd-body").evaluate((node) => node.form.requestSubmit());
    await expect('.dialog [role="alert"]:has-text("Copy your draft")');
    await expect('.dialog button[type="submit"]:disabled');
    deepStrictEqual(await page.locator("#prd-entry-body").inputValue(), "Skip the next two reminders.");
    deepStrictEqual(await page.locator('.dialog [data-act="copy"]').getAttribute("data-text"), "Pause reminders\n\nSkip the next two reminders.");
    await press("Cancel", page.locator(".dialog"));
    await expect('#prd-notify:has-text("Deliver reminders to the booking address.") .prd-story:has-text("Let me skip a reminder.")');
    at("open a replacement request in a new Chat thread");
    const pause = '#prd-notify .prd-story:has-text("Pause reminders")';
    const request = async (action) => {
      deepStrictEqual(await page.locator(`${pause} [data-quint="sendToAgent"]`).getAttribute("data-story"), 'spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"');
      await tap(`${pause} button:has-text("${action}")`);
      const thread = await page.evaluate(() => location.hash.slice(1));
      if (!thread.startsWith("chat/")) throw new Error("The story request did not open Chat");
      await open("prd");
      await expect(`${pause} [data-go="${thread}"]:has-text("Open thread")`);
      return thread;
    };
    const previous = await request("Update story");
    if (previous === await request("Replace request")) throw new Error("The earlier request still owns the story");
    at("a human edit supersedes the request sent to Chat");
    await tap(`${pause} button:has-text("Edit story")`);
    await expect('.dialog [role="status"]:has-text("prevent the open Chat thread")');
    await fill("#prd-entry-body", "Skip the next two reminders.");
    await press("Save story");
    await wait(60);
    await expect(`${pause}:has-text("Skip the next two reminders."):has-text("No rule results") button:has-text("Update story")`);
    await expect(`${pause} button:has-text("Add to PRD")`);
    at("a builder can confirm existing wording for the selected story");
    await tap(`${pause} button:has-text("Add to PRD")`);
    await expect('#prd-notify button[data-quint="catchUpPrd"]:enabled:has-text("Confirm wording")');
    await press("Confirm wording");
    if (await has(`${pause} [data-quint="sendToAgent"]`)) throw new Error("The confirmed story is still out of date");
  }],
  ["Ship and take it back", "chat", async ({ at, press, toast, see, tap, fill, route, thread, passkey, nav, has, page, dialog, wait, demo, open, avatar }) => {
    at("merge from the thread"); await thread("t4");
    await see("Goal running · 7 tasks · 2 merged · 0 dropped");
    await press("Merge"); await toast("Merged"); await see("Checking v42", "Goal running · 7 tasks · 3 merged · 0 dropped");
    at("main is checked"); await wait(50); await see("Production is behind");
    at("then deploy it"); await press("Deploy to production"); await see("SQLite and private files", "Preview data stays separate"); await passkey(); await toast("Deployed v42 to production");
    at("roll back on Ship"); await nav("ship"); await route("ship"); await see("v42 uses SQLite and private files.", "Switching versions changes only the code. Data and migrations stay in place."); await tap('[data-act="ship-rollback"][data-v="v40"][data-quint="rollBack"]'); if (await dialog().count()) await passkey(); await toast("Rolled back to v40. Data kept.");
    await see("v40 uses SQLite.", "Preview data stays separate");
    if (!(await has("#toasts .toast-undo"))) throw new Error("the rollback has no Undo");
    await tap("#toasts .toast-undo"); await see("v42 uses SQLite and private files.");
    at("review the starter estimate separately from the current request without accepting a fee");
    const snapshot = () => page.evaluate(() => [VC.state.billing.fixed, VC.state.ship.service]);
    const before = await snapshot();
    await tap('summary:has-text("Database and service fees")');
    await see("Railway Postgres · 34.20 points a month", "$5.70 provider cost", "Long-running service", "starter Postgres size", "Tide feed worker · 21.77 points a month", "Monthly fee not accepted", "Usage is extra.");
    deepStrictEqual(await snapshot(), before);
    at("record only a secret name in Project settings");
    await open("settings/secrets");
    await tap('[data-act="settings-secret-add"]');
    await fill("#settings-secret-name", "STRIPE_SECRET_KEY");
    const declare = () => page.locator('form[data-submit="settings-secret-save"]').evaluate((f) => f.requestSubmit());
    await declare();
    await toast("Already recorded in Production");
    deepStrictEqual(await dialog().count(), 0);
    await fill("#settings-secret-name", "STRIPE_API_KEY");
    await declare();
    if (await dialog().count()) await passkey();
    await toast("STRIPE_API_KEY");
    deepStrictEqual(await page.evaluate(() => VC.state.secrets.filter((s) => s.name === "STRIPE_API_KEY")), [{ name: "STRIPE_API_KEY", env: "Production" }]);
    at("review the missing mail connection on the next merge");
    await open("build");
    await demo("mail-access");
    await wait(50);
    const download = page.locator('a[download="request.json"]');
    const request = await download.evaluate(async (link) => (await fetch(link.href)).json());
    deepStrictEqual(request.requirements, [{ kind: "send_email", name: "MAIL" }]);
    const revision = () => page.evaluate(() => {
      const { id, sha, state } = VC.state.runs.find((item) => item.thread === "root");
      return { id, sha, state, version: VC.state.envs.find((env) => env.id === "preview-root").version };
    });
    const failed = await revision();
    deepStrictEqual([request.ref, request.sha, failed.state], ["refs/heads/main", failed.sha, "fail"]);
    at("connect the sender and retry the same version");
    await demo("mail-access");
    await tap('[data-act="retry-checks"]');
    await wait(50);
    const retried = await revision();
    if (retried.id === failed.id || await download.count()) throw new Error("the earlier failure is still actionable");
    deepStrictEqual(retried, { ...failed, id: retried.id, state: "ok" });
    await open("build?run=" + failed.id);
    if (await has('[data-act="retry-checks"]') || await download.count()) throw new Error("a superseded run still offers setup or retry");
    at("never accept secret values and discard draft names on cancellation and sign-out");
    await open("settings/secrets");
    for (const action of ["Cancel", "Sign out"]) {
      await press("Add secret name");
      const value = page.locator('input[data-model="ui.secret.value"]');
      deepStrictEqual(await value.count(), 0);
      deepStrictEqual(await page.locator("#settings-secret-name").inputValue(), "");
      await fill("#settings-secret-name", "NOT_SAVED");
      deepStrictEqual(await page.evaluate(() => VC.state.ui.secret), { name: "NOT_SAVED", env: "Production" });
      if (action === "Cancel") await press("Cancel", page.locator(".set-secret"));
      else { await avatar("Sign out"); await route("signin?mode=in"); }
      deepStrictEqual(await page.evaluate(() => VC.state.ui.secret), null);
      deepStrictEqual(await value.count(), 0);
    }
  }],
  ["Staff", "projects", async ({ at, press, toast, see, fill, tap, route, avatar, dialog, expect, page, nav, reach, demo, open, has, exportActivity, passkey }) => {
    at("open the Staff console"); await avatar("Staff console"); await route("admin"); await see("Staff console", "kite.dev", "Not suspended", "Status unavailable");
    at("find a workspace by name, slug or stable ID");
    for (const search of ["  KiTe.Dev  ", "kite-dev", "ORG-104"]) {
      await fill("#admin-find", search);
      await see("kite.dev", "org-104");
      if (await has('[aria-label="Open Bay Works read-only"]')) throw new Error("staff search retained an unrelated workspace");
    }
    await fill("#admin-find", "no such workspace");
    await see("No matching organizations");
    await press("Clear search");
    await expect("#admin-find:focus");
    await see("Bay Works");
    at("kite.dev loses money"); await expect('tr:has-text("kite.dev") .tone-fail, .admin-cards > div:has-text("kite.dev") .tone-fail', "kite.dev does not show a loss");
    at("open read-only and show only prior activity within the UTC year");
    await page.clock.setFixedTime(new Date("2026-12-04T18:30:00Z"));
    await page.evaluate(() => {
      const minutesAgo = (Date.now() - Date.parse("2025-12-04T18:30:00Z")) / 60_000;
      VC.state.tenants.find((t) => t.slug === "kite-dev").audit = [
        { channel: "staff", what: "Slop staff suspended the organization", ...VC.activityStamp(minutesAgo + 1) },
        { channel: "staff", what: "Slop staff suspended the organization", ...VC.activityStamp(-1) },
        { channel: "staff", what: "Slop staff reinstated the organization", ...VC.activityStamp(minutesAgo) },
      ];
    });
    await press("Open kite.dev read-only"); await see("Support view · read-only for kite.dev", "Recent activity", "Workspace plan", "Trial", "Plan charges", "Usage paid from wallet", "$0.00");
    const recent = page.locator('[aria-label="Recent activity"] .list > div');
    if (await recent.count() !== 1 || !await recent.filter({ hasText: "Slop staff reinstated the organization" }).count()) throw new Error("support lost the cutoff entry or included expired activity or this visit");
    await press("Close support view");
    at("return to a support view through browser history");
    await press("Open kite.dev read-only");
    await open("projects");
    await page.goBack();
    await see("Support view · read-only for kite.dev");
    if (await recent.count() !== 3) throw new Error("returning to support lost a visit");
    await press("Close support view");
    at("verify the paid workspace without exposing its activity details"); await press("Open Tidewater Studio read-only"); await see("Workspace plan", "Builder", "$75.00", "Harbor Booking", "1 prompt", "compute", "Organization activity");
    if (await recent.count() !== 5) throw new Error("support did not limit the prior activity to five entries");
    at("check the customer workspace without inheriting their actions");
    await press("View as customer");
    await see("Harbor Booking", "waiting on you", "Ready");
    const workspace = page.locator('[aria-label="Customer workspace"]');
    if (await workspace.locator("article").count() !== 3 || await workspace.locator("a, button, input").count()) throw new Error("support lost a project or allowed a customer action");
    await press("Back to usage");
    await see("Plan charges");
    await press("Older activity");
    if (await recent.count() <= 5) throw new Error("support did not expose older retained activity");
    if (await page.locator('[aria-label="Recent activity"]').filter({ hasText: /Deployed|Harbor Booking|Mara Okafor/ }).count()) throw new Error("support included private activity details");
    await press("Close support view");
    const manage = async (name, action) => {
      await press("Manage access for " + name);
      await fill("#access-name", name.slice(1));
      await expect('[data-act="change-access"]:disabled', "a different name allowed a change");
      await fill("#access-name", name);
      await press(action + " organization");
      await toast((action === "Suspend" ? "Suspended " : "Reinstated ") + name);
    };
    at("confirm the organization before suspending it"); await manage("kite.dev", "Suspend"); await see("Suspended");
    at("reinstate it"); await manage("kite.dev", "Reinstate");
    at("check the other organization’s record"); await press("Open kite.dev read-only"); await see("Slop staff suspended the organization", "Slop staff reinstated the organization"); await press("Close support view");
    at("suspend my organization"); await manage("Tidewater Studio", "Suspend");
    at("reinstate my organization"); await manage("Tidewater Studio", "Reinstate");
    at("switch people before confirming a staff action");
    await press("Manage access for Tidewater Studio");
    await fill("#access-name", "Tidewater Studio");
    await expect('[data-act="change-access"]:enabled');
    const visits = () => page.evaluate(() => VC.state.audit.filter((entry) => entry.channel === "staff").length);
    const before = await visits();
    for (const person of ["Priya Raman", "Ana Souza"]) {
      await demo("view-as");
      await toast("Viewing as " + person);
      await route("projects");
      if (await dialog().count() || await page.evaluate(() => VC.state.org.suspended || VC.state.ui.manageAccess)) throw new Error("the previous person's staff action survived the switch");
      await tap(await has('.avatar-menu [data-act="menu"]') ? '.avatar-menu [data-act="menu"]' : '[data-act="toggle-rail"]');
      if (await has('[data-go="admin"]')) throw new Error(person + " inherited staff access");
      await page.keyboard.press("Escape");
      await open("admin/org/tidewater");
      await route("projects");
      if (await visits() !== before) throw new Error("a rejected staff link recorded a support visit");
    }
    at("return as a Billing member with a Home draft");
    await avatar("Sign out");
    await open("home");
    const brief = "Build a marina calendar";
    await fill("#home-prompt", brief);
    await press("Start");
    await fill("#signin-email", "ana@tidewater.example");
    await press("Email me a link");
    await demo("email-link");
    await expect('.dialog [data-act="org-open"][data-name="Tidewater Studio"]');
    if (await dialog().locator('[data-act="org-open"]').count() !== 1) throw new Error("another person's workspace appeared in the picker");
    await press("Tidewater Studio", dialog());
    await route("projects");
    if (await has("#projects-prompt")) throw new Error("Billing gained builder access");
    at("carry the same draft into a new organization");
    await open("home");
    if (await page.locator("#home-prompt").inputValue() !== brief) throw new Error("opening Billing lost the Home draft");
    await press("Start");
    await press("New organization", dialog());
    await press("Create", dialog());
    await route("projects");
    await see("Start your first project");
    if (await page.locator("#projects-prompt").inputValue() !== brief) throw new Error("creating the organization lost the Home draft");
    await reach('[data-act="open-dialog"][data-name="orgs"]');
    await press("Tidewater Studio", dialog());
    await demo("view-as");
    await toast("Viewing as Mara Okafor");
    at("see both staff actions in the organization record"); await nav("team"); await press("Activity"); await see("Slop staff suspended the organization", "Slop staff reinstated the organization");
    if (await page.locator(".team-entry").filter({ hasText: /Slop staff (suspended|reinstated) the organization/ }).count() !== 2) throw new Error("staff actions from another organization appeared here");
    at("a fourth builder changes the directory and support count without a new plan charge");
    await press("Members");
    await tap('[aria-label="Ana Souza, Billing"]');
    await tap('[data-act="set-role"][data-role="Developer"]');
    await avatar("Staff console");
    await expect('tr:has-text("Tidewater Studio") td:text-is("4"), .admin-cards > div:has-text("Tidewater Studio") span:text-is("Builders 4")', "directory has the old builder count");
    await press("Open Tidewater Studio read-only");
    await expect('.list > div:has(span:text-is("Builders")):text-is("4")', "support has the old builder count");
    await see("$75.00");
    await press("Close support view");
    const northlight = async () => {
      await press("Open Northlight Labs read-only");
      await see("$175.00", "$9.20", "$184.20");
      await press("Close support view");
    };
    at("another organization's charges stay the same when staff switch to a trial");
    await northlight();
    await reach('[data-act="open-dialog"][data-name="orgs"]');
    await press("Mara Okafor", dialog());
    await avatar("Staff console");
    await northlight();
    at("inspect the previous workspace without switching back");
    await press("Open Tidewater Studio read-only");
    if (await recent.count() !== 5) throw new Error("support lost the previous workspace's activity");
    await press("Close support view");
    at("issue and revoke a workspace discount"); await tap('a[href="#admin/keys"], [data-go="admin/keys"]'); await see("Workspace discounts");
    await fill("#invite-code", "studio25"); await fill("#invite-percent", "25"); await fill("#invite-months", "3"); await press("Create code");
    await see("STUDIO25", "25% off · 3 months"); await press("Revoke"); await press("Stop new redemptions"); await see("No active codes");
    at("review staff logs without exposing invite codes or customer content");
    await press("Logs");
    const logs = page.locator('[aria-label="Logs"]');
    await page.locator("#log-category").selectOption("discount");
    await see("Issued a discount code", "Revoked a discount code");
    if ((await logs.innerText()).includes("STUDIO25")) throw new Error("a discount code appeared in logs");
    await fill("#log-from", "2026-12-06");
    await see("No matching events");
    await press("Reset", logs);
    await page.evaluate(() => {
      const workspace = VC.state.orgs.find((o) => o.org.slug === "tidewater");
      for (let i = 0; i < 51; i++) workspace.audit.push({ eventKind: i === 50 ? "build_previewing" : "build_failed", project: "harbor", what: "sensitive output", ...VC.activityStamp(5) });
    });
    await page.locator("#log-category").selectOption("build");
    await press("Tidewater Studio", logs);
    await press("Harbor Booking", logs);
    await see("Build failed", "Harbor Booking ×");
    if ((await logs.innerText()).includes("sensitive output") || await logs.locator("time").count() !== 50) throw new Error("staff logs included private output or missed a page");
    await press("Older events", logs);
    await see("Checks passed");
    if (await logs.locator("time").count() !== 1) throw new Error("events at the same time repeated on the next page");
    await press("Newest events", logs);
    await see("Build failed");
    at("refuse a discounted charge below the minimum and allow a fully covered month");
    await press("Discounts");
    for (const percent of ["99", "100"]) {
      await fill("#invite-code", "STUDIO" + percent); await fill("#invite-percent", percent); await press("Create code");
    }
    await fill("#invite-code", "firsttwo"); await fill("#invite-percent", "25"); await fill("#invite-months", "2"); await press("Create code");
    await open("usage");
    const reviewCode = async (code) => {
      await fill("#workspace-code", code);
      await press("Review workspace price");
    };
    await reviewCode("studio25");
    await toast("Check the invite code");
    await reviewCode("studio99");
    await toast("The discounted total must be $0 or at least $0.50.");
    if (await dialog().count()) throw new Error("an unpayable quote reached approval");
    await reviewCode("studio100");
    await see("Review workspace price", "100% off", "$0.00", "100.00 points"); await press("Cancel", dialog());
    at("annual plans accept only unlimited codes");
    const cycle = page.locator('select[data-model="ui.workspaceOffer.cadence"]');
    await cycle.selectOption("year");
    await reviewCode("firsttwo");
    await toast("Time-limited discounts require a monthly plan.");
    if (await dialog().count()) throw new Error("an annual quote used a time-limited code");
    await reviewCode("studio100");
    await see("100% off each term", "100.00 points", "$0.00/year");
    await press("Cancel", dialog());
    await cycle.selectOption("month");
    at("discount the first two terms without reducing points or top-up prices");
    await reviewCode("firsttwo");
    await see("25% off for 2 months", "$18.75/month", "$25.00/month", "100.00 points");
    await passkey();
    await press("Simulate payment of $18.75");
    if (await has("#workspace-code") || !await page.evaluate(() => VC.bill(VC.state).plan === 1875 && VC.wallet(VC.state).current === 3000)) throw new Error("payment lost points or left first-purchase discounts available");
    await press("Buy 50 points"); await see("$15.00"); await passkey();
    if (!await page.evaluate(() => VC.state.billing.ledger[0].cashCents === 1500)) throw new Error("a subscription discount changed the top-up price");
    await open("admin/keys");
    const redeemed = page.locator(".row").filter({ has: page.getByText("FIRSTTWO", { exact: true }) }).filter({ hasText: "1 redeemed" }).last();
    await press("Revoke", redeemed);
    await press("Stop new redemptions");
    await open("usage");
    at("apply the approved discount to the full upgrade difference after withdrawal");
    await page.locator('select[data-model="ui.workspaceOffer.points"]').selectOption("200");
    await press("Review workspace price");
    await see("25% off", "$18.75", "100.00 points", "$37.50/month", "approval charges $18.75 to your subscription card");
    await passkey();
    if (!await page.evaluate(() => VC.bill(VC.state).plan === 1875 && VC.wallet(VC.state).current === 3000)) throw new Error("approval alone changed the discounted plan");
    await press("Simulate Stripe confirmation of $18.75");
    if (!await page.evaluate(() => VC.bill(VC.state).plan === 3750 && VC.wallet(VC.state).current === 6000)) throw new Error("the upgrade charged or deposited the wrong difference");
    at("withdrawn codes keep approved terms through expiry");
    await demo("workspace-cycle");
    if (!await page.evaluate(() => VC.bill(VC.state).plan === 3750 && VC.wallet(VC.state).current === 6000)) throw new Error("withdrawing an invite changed an active discount");
    await demo("workspace-cycle");
    if (!await page.evaluate(() => VC.bill(VC.state).plan === 5000 && VC.wallet(VC.state).current === 6000)) throw new Error("renewal ignored the discount end");
    await open("admin/keys");
    at("issue a sample deal key"); await tap('summary:has-text("Preview planned key management")'); await see("Design preview"); await tap('[data-act="admin-new-key"]'); await fill("#admin-label", "Harbor meetup"); await tap('.dialog button[type="submit"]'); await toast("Issued");
    at("show the size of an unlabeled allowance");
    if (!await has('[data-act="admin-new-key"]')) await tap('summary:has-text("Preview planned key management")');
    await tap('[data-act="admin-new-key"]'); await tap('.dialog button:text-is("Free usage")');
    await tap('.dialog button[type="submit"]'); await toast("Issued");
    if (!await has('[data-act="admin-new-key"]')) await tap('summary:has-text("Preview planned key management")');
    await see("$50 free usage", "Harbor meetup");
    at("staff can review only verified, stopped resources after 24 hours without an owner");
    await tap('[data-go="admin/cleanup"]');
    await see("Stopped sandboxes", "boat-7f3a91", "kite / preview", "Unowned for 31 hours", "$1.12 spent");
    await press("Delete…");
    await see("This permanently deletes the sandbox and its files.");
    await press("Cancel");
    if (await has('[data-act="delete-stale"]')) throw new Error("Confirmation survived cancellation");
    for (const change of [{ running: true }, { owned: true }, { hours: 23 }, { listed: false }]) {
      await page.evaluate((change) => {
        const row = VC.state.platform.inventory.orphans[0];
        Object.assign(row, { running: false, owned: false, hours: 24, listed: true }, change);
      }, change);
      await press("Refresh");
      if (await has('[data-act="review-stale"][data-scope]')) throw new Error("Unverified sandbox offered for deletion");
    }
    await page.evaluate(() => {
      const rows = VC.state.platform.inventory.orphans;
      rows[0].listed = true;
      rows.push({ ...rows[0], project: "different" });
    });
    await press("Refresh");
    await see("Could not verify provider inventory");
    if (await has('[data-act="review-stale"][data-scope]')) throw new Error("Duplicate sandbox offered for deletion");
    await page.evaluate(() => { VC.state.platform.inventory.orphans.pop(); });
    await press("Refresh");
    await press("Delete…");
    await page.evaluate(() => { VC.state.platform.inventory.complete = false; });
    await press("Delete at provider");
    await see("Could not verify provider inventory");
    deepStrictEqual(await page.evaluate(() => VC.state.platform.inventory.orphans.length), 1);
    await page.evaluate(() => { VC.state.platform.inventory.complete = true; });
    await press("Refresh");
    await see("Unowned for 24 hours");
    await press("Delete…");
    await expect('[data-act="delete-stale"][data-quint="sweepProvider"]');
    await press("Delete at provider");
    await see("No sandboxes to clean up");
    at("on leap day export the filtered Activity back through March 1 at midnight UTC");
    await page.clock.setFixedTime(new Date("2028-02-29T15:00:00Z"));
    await page.evaluate(() => {
      const minutesAgo = (Date.now() - Date.parse("2027-03-01T00:00:00Z")) / 60_000;
      VC.state.audit.push(
        { channel: "staff", what: "Slop staff suspended the organization", ...VC.activityStamp(minutesAgo + 1) },
        { channel: "staff", what: "Slop staff reinstated the organization", ...VC.activityStamp(minutesAgo) },
      );
    });
    await nav("team");
    await press("Activity");
    const kind = page.locator("#team-kind");
    await kind.selectOption("staff");
    const entries = page.locator(".team-entry");
    const rows = await exportActivity();
    if (await entries.count() !== 1 || rows.length !== 1 || rows[0].occurred_at !== "2027-03-01T00:00:00.000Z" || !await entries.filter({ hasText: rows[0].summary }).count()) throw new Error("the Activity export did not match the visible leap-day window");
    if (rows[0].channel !== "staff" || rows[0].actor !== "Slop staff") throw new Error("the staff action lost its public attribution");
    at("keep the original event time through the last millisecond of the window");
    await page.clock.setFixedTime(new Date("2028-03-01T00:00:00Z"));
    await kind.selectOption("all");
    await kind.selectOption("staff");
    const again = await exportActivity();
    if (!rows[0].event_id || JSON.stringify(again) !== JSON.stringify(rows)) throw new Error("the original event changed during export");
    await page.clock.setFixedTime(new Date("2028-03-01T00:00:00.001Z"));
    await kind.selectOption("all");
    await kind.selectOption("staff");
    if (await entries.filter({ hasText: rows[0].summary }).count()) throw new Error("the previous year’s event stayed in the record");
    at("limit the visible record to the newest 50 before filtering");
    await press("Members");
    await page.evaluate(() => {
      VC.state.audit.push(...Array.from({ length: 50 }, (_, minutesAgo) => ({
        icon: "receipt", channel: "web", by: VC.state.me.name, what: `Top-up ${minutesAgo}`, ...VC.activityStamp(minutesAgo),
      })));
    });
    await press("Activity");
    await kind.selectOption("all");
    const latest = await exportActivity();
    if (await entries.count() !== 50 || latest.length !== 50 || latest.some((r, i) => r.summary !== `Top-up ${i}`)) throw new Error("the latest 50 were not exported newest first");
    await kind.selectOption("staff");
    if (!await page.getByRole("button", { name: "Export activity", disabled: true }).count()) throw new Error("filtering reached older staff actions");
    at("export older events without expanding the recent table");
    await press("Members");
    await page.evaluate(() => {
      VC.state.audit.push({ channel: "staff", what: "Slop staff reinstated the organization", ...VC.activityStamp(60) });
    });
    await press("Activity");
    await kind.selectOption("all");
    const complete = await exportActivity();
    if (await entries.count() !== 50 || complete.length !== 51 || complete.at(-1).channel !== "staff") throw new Error("the export lost the older event");
    await kind.selectOption("staff");
    const older = await exportActivity();
    if (await entries.filter({ hasText: older[0].summary }).count() || older.length !== 1 || older[0].event_id !== complete.at(-1).event_id) throw new Error("the filter did not apply to the full activity record");
    at("a signed-out staff link requires sign-in");
    await avatar("Sign out");
    await open("admin/org/kite-dev");
    await route("signin?mode=in");
  }],
  ["Explore projects without signing in", null, async ({ page, at, offlinePicker }) => {
    const mime = { jpg: "image/jpeg", svg: "image/svg+xml", webp: "image/webp", woff2: "font/woff2", mp4: "video/mp4", pack: "application/octet-stream", html: "text/html" };
    const allowed = (path) => path === "/prototype/index.html" || path === "/favicon.ico" ||
      /^\/apps\/web\/public\/(?:icon\.svg|(?:showcase|fonts|guest\/(?:cash|feed|operator))\/[a-zA-Z]+\.(?:jpg|webp|mp4|woff2|pack))$/.test(path);
    const server = createServer(async (req, res) => {
      const path = new URL(req.url, "http://localhost").pathname;
      if (req.method !== "GET" || !allowed(path)) return res.writeHead(404).end();
      if (path === "/favicon.ico") return res.writeHead(204).end();
      const asset = await readFile(join(import.meta.dirname, "..", path)).catch(() => undefined);
      if (!asset) return res.writeHead(404).end();
      res.writeHead(200, { "content-type": mime[path.split(".").at(-1)] }).end(asset);
    });
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const origin = "http://127.0.0.1:" + server.address().port;
      const leaks = [];
      page.context().on("request", (request) => {
        if (!/^https?:/.test(request.url())) return;
        const url = new URL(request.url());
        if (url.origin !== origin || request.method() !== "GET" || !allowed(url.pathname)) leaks.push(request.url());
      });
      const prototype = origin + "/prototype/index.html";
      await page.goto(prototype);
      const brief = "Build a kayak rental with weekly passes";
      const prompt = page.locator("#home-prompt");
      const signedOut = page.getByRole("button", { name: "Sign in", exact: true });
      const checkDraft = async () => {
        await signedOut.waitFor({ timeout: 4000 });
        if (await prompt.inputValue() !== brief) throw new Error("Exploring the examples lost the home prompt");
        await page.getByRole("button", { name: "Remove notes.txt" }).waitFor({ timeout: 4000 });
        await page.getByRole("button", { name: /^Model quality, High,/ }).waitFor({ timeout: 4000 });
      };
      at("prepare a signed-out draft with a file and model");
      await prompt.fill(brief);
      await page.locator("#home-prompt-files").setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("Two boats") });
      const chooseModel = await offlinePicker();
      await chooseModel("Normal", "High");
      await checkDraft();
      at("select the Build scene");
      const showcase = page.locator('slop-studio[view="showcase"]');
      const gallery = showcase.locator("#made:focus");
      await showcase.getByRole("button", { name: "Build" }).click();
      const clip = (stage, state) => page.waitForFunction(({ stage, state }) => {
        const video = document.querySelector('slop-studio[view="showcase"]')?.shadowRoot?.querySelector("video");
        if (!video?.src.endsWith("/" + stage + ".mp4")) return false;
        if (video.error) throw new Error(stage + " video failed: " + video.error.message);
        return state === "playing" ? !video.paused && video.currentTime > 0 : video[state];
      }, { stage, state }, { timeout: 8000 });
      const video = showcase.locator("video");
      await video.scrollIntoViewIfNeeded();
      await clip("build", "playing");
      at("pause the walkthrough when reduced motion is enabled and keep manual steps available");
      await page.emulateMedia({ reducedMotion: "reduce" });
      await clip("build", "paused");
      await showcase.getByRole("button", { name: "Plan" }).click();
      await clip("plan", "playing");
      await video.evaluate((clip) => { clip.playbackRate = 8; });
      await clip("plan", "ended");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await clip("design", "playing");
      for (const [id, name, query, screen, role, control] of [
        ["feed", "The Feed", "prediction market", "Markets", "button", /^Predictions/],
        ["cash", "slop.cash", "points", "How it works", "link", "Use the contributor skill"],
        ["operator", "Sloperator", "repository", "Maintainer", "button", "Follow a repository"],
      ]) {
        at("open " + name);
        await showcase.getByRole("link", { name: "Explore " + name }).click();
        const app = page.getByTitle(name + " guest app", { exact: true });
        await app.waitFor({ timeout: 10000 });
        const tabs = page.getByRole("navigation", { name: "Workspace" });
        const open = async (stage) => {
          at(name + " · " + stage);
          await tabs.getByRole("link", { name: stage, exact: true }).click();
          await tabs.locator('[aria-current="page"]').filter({ hasText: stage }).waitFor({ timeout: 4000 });
        };
        const link = (label) => page.getByRole("link", { name: label, exact: true });

        await open("Chat");
        await page.getByRole("textbox", { name: "Search project stories" }).fill(query);
        await page.getByRole("button", { name: "Search stories" }).click();
        const story = page.getByRole("link", { name: /^Read story ·/ });
        const [, , path, line] = (await story.getAttribute("href", { timeout: 4000 })).split("/");
        const title = await page.getByRole("heading", { level: 3 }).first().innerText();
        await story.click();

        at(name + " · read the matching story");
        await page.getByRole("article").getByRole("heading", { name: title }).waitFor({ timeout: 4000 });
        await open("Plan");
        const source = await link("Source").getAttribute("href");
        if (id === "cash") {
          at("follow a story across slop.cash plans");
          await page.goto(new URL("#plan/file/spec%2Ffrontend%2FrecordPages.md/1", page.url()).href);
          await page.getByRole("button", { name: "members who chose to be named" }).first().click();
          await page.waitForURL(/publicRecords\.md\/139$/, { timeout: 4000 });
          await page.getByRole("article").getByRole("heading", { name: "Name a paid member on the earnings board only with their consent" }).waitFor({ timeout: 4000 });
        } else if (id === "operator") {
          at("read the referenced section in Sloperator research");
          await page.goto(new URL("#plan/prd/378", page.url()).href);
          await page.getByRole("button", { name: "open problem", exact: true }).click();
          await page.getByRole("article").getByRole("heading", { name: "13. Open problems", exact: true }).waitFor({ timeout: 4000 });
          if (!(await link("Source").getAttribute("href")).endsWith("/research.md#L643")) throw new Error("Research link lost its section");
          await link("Full document").click();
          await page.getByRole("button", { name: "Open problems", exact: true }).click();
          await page.waitForURL(/research\.md\/643$/, { timeout: 4000 });
        }

        await open("Design");
        const picker = page.getByRole("combobox", { name: "Start screen" });
        if (id === "cash") {
          at("navigate within the contributor prototype");
          await picker.selectOption({ label: "Projects" });
          const cash = app.contentFrame();
          await cash.getByRole("link", { name: "How It Works", exact: true }).first().click();
          await cash.getByRole("link", { name: control }).first().waitFor({ timeout: 4000 });
          await cash.getByRole("button", { name: /^Scenarios/ }).click();
          await cash.getByRole("complementary", { name: "Prototype scenario controls" }).getByRole("combobox").first().selectOption("#home");
          await cash.getByRole("link", { name: control }).first().waitFor({ state: "hidden", timeout: 4000 });
          await cash.getByRole("link", { name: "How It Works", exact: true }).first().waitFor({ timeout: 4000 });
        } else {
          at(name + " · navigate between screens in a standalone preview");
          await picker.selectOption({ label: id === "feed" ? "Social feed" : "Browser demo" });
          const popupErrors = [];
          page.once("popup", (preview) => {
            preview.on("pageerror", (e) => popupErrors.push(String(e)));
            preview.on("console", (m) => { if (m.type() === "error") popupErrors.push(m.text()); });
          });
          const [popup] = await Promise.all([
            page.waitForEvent("popup"),
            link("Open preview in a new tab").click(),
          ]);
          try {
            const frame = popup.getByTitle(name, { exact: true }).contentFrame();
            if (id === "feed") await frame.getByRole("button", { name: /^Prototype:/ }).click();
            await frame.getByRole("link", { name: id === "feed" ? "markets.html" : "Back to overview" }).click();
            await popup.getByRole("heading", { name: name + " · " + (id === "feed" ? "Markets" : "Website") }).waitFor({ timeout: 10000 });
            if (id === "feed") await frame.getByRole("button", { name: /^Predictions/ }).first().waitFor({ timeout: 10000 });
            else await frame.getByRole("link", { name: /Download/ }).first().waitFor({ timeout: 10000 });
          } finally {
            await popup.close();
          }
          if (popupErrors.length) throw new Error(popupErrors[0]);
        }
        await picker.selectOption({ label: screen });
        const action = app.contentFrame().getByRole(role, { name: control }).first();
        await action.waitFor({ timeout: 10000 });
        const faq = app.contentFrame().getByRole("link", { name: "project", exact: true });
        const projectsInView = async () => {
          await app.contentFrame().getByRole("heading", { name: "Projects", exact: true }).waitFor({ timeout: 10000 });
          const home = await (await app.elementHandle()).contentFrame();
          await home.waitForFunction(() => {
            const section = document.getElementById("projects")?.getBoundingClientRect();
            return window.guestLocation.hash === "#projects" && scrollY > 0 && section?.top < innerHeight && section.bottom > 0;
          }, undefined, { timeout: 4000 });
        };
        if (id === "cash") {
          at("follow the contributor FAQ to the Projects section");
          const before = page.url();
          await faq.click();
          await page.waitForURL(/#design\/app\/\d+\/projects$/, { timeout: 4000 });
          await projectsInView();
          at("go back to the contributor FAQ");
          await page.goBack();
          await page.waitForURL(before, { timeout: 4000 });
          await faq.waitFor({ timeout: 10000 });
          await action.waitFor({ timeout: 10000 });
        }

        await open("Build");
        const [download] = await Promise.all([
          page.waitForEvent("download", { timeout: 4000 }),
          link("Save verification record").click(),
        ]);
        const record = JSON.parse(await readFile(await download.path(), "utf8"));
        if (download.suggestedFilename() !== id + "-verification.json" || record.name !== name) throw new Error("Wrong project's verification record");
        if (record.pack.pack !== "accepted" || record.pack.sha !== record.sha || !record.verification.checks.length) throw new Error("Missing build evidence");
        const repo = "https://github.com/" + record.repo;
        if (source !== repo + "/blob/" + record.sha + "/" + decodeURIComponent(path) + "#L" + line) throw new Error("Plan and build disagree on the story source");

        await open("Publish");
        if (await link("Repository").getAttribute("href") !== repo + "/tree/" + record.sha) throw new Error("Published source differs from the build");
        if (await link(new URL(links[id]).hostname).getAttribute("href") !== (links.counted[id] ?? links[id])) throw new Error("Wrong public project");
        await link("View app").click();
        await action.waitFor({ timeout: 4000 });
        if (id === "cash") {
          at("return from the contributor plan to the Projects section");
          await faq.click();
          await page.waitForURL(/#design\/app\/\d+\/projects$/, { timeout: 4000 });
          const projects = page.url();
          await link("Home plan").click();
          await link("View Home").click();
          await page.waitForURL(projects, { timeout: 4000 });
          await projectsInView();
        }
        if (id === "feed") {
          at("switch to Sloperator and revisit both examples through browser history");
          const feed = page.url();
          const project = page.getByRole("combobox", { name: "Project", exact: true });
          await project.selectOption("operator");
          const operator = page.getByTitle("Sloperator guest app", { exact: true });
          await operator.waitFor({ timeout: 10000 });
          await page.goBack();
          await page.waitForURL(feed, { timeout: 4000 });
          await app.waitFor({ timeout: 10000 });
          await page.goForward();
          await operator.waitFor({ timeout: 10000 });
        }
        await link("All projects").first().click();
        await gallery.waitFor({ timeout: 4000 });
        await checkDraft();
      }
      at("use the header passkey from sign-up to open Projects with the current draft");
      const revised = brief + " and group discounts";
      await prompt.fill(revised);
      await page.getByRole("button", { name: "Start", exact: true }).click();
      await page.locator("#signin-email").waitFor({ timeout: 4000 });
      await signedOut.click();
      await page.getByRole("button", { name: "Sign in with passkey" }).click();
      if (await page.locator("#projects-prompt").inputValue({ timeout: 4000 }) !== revised) throw new Error("Opening Projects lost the revised brief");
      await page.getByRole("button", { name: "Remove notes.txt" }).waitFor({ timeout: 4000 });
      await page.getByRole("button", { name: /^Model quality, High,/ }).waitFor({ timeout: 4000 });
      at("return from a direct Plan link and reopen it with Back");
      await page.goto(prototype + "?example=cash#plan");
      const plan = page.locator('nav a[aria-current="page"][href="#plan"]');
      await plan.waitFor({ timeout: 10000 });
      await page.getByRole("link", { name: "All projects", exact: true }).first().click();
      await gallery.waitFor({ timeout: 4000 });
      await signedOut.waitFor({ timeout: 4000 });
      await page.goBack();
      await plan.waitFor({ timeout: 10000 });
      await page.goForward();
      await gallery.waitFor({ timeout: 4000 });
      await signedOut.waitFor({ timeout: 4000 });
      if (leaks.length) throw new Error("Unexpected example request " + leaks[0]);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }],
  ["Review edits from a paired computer", "chat", async ({ at, thread, tap, press, fill, dialog, page, open, wait, offlinePicker }) => {
    at("pair a computer on the checked report");
    const chooseModel = await offlinePicker();
    await thread("t4");
    await chooseModel("Normal", "High");
    await tap('[data-act="thread-computer"]');
    await press("Refresh", dialog());
    await fill("#thread-pair-code", "AE721-DB894");
    await press("Approve pairing", dialog());
    at("review a local edit without starting work");
    const runs = await page.evaluate(() => VC.state.runs.length);
    const previous = await page.evaluate(() => ({
      run: VC.state.runs.find((run) => run.thread === "t4"),
      files: VC.state.repo.changeFiles.t4,
      offer: Studio.sampleEdits,
    }));
    await press("Refresh", dialog());
    await page.getByRole("region", { name: "Proposed file contents" }).waitFor({ timeout: 3000 });
    deepStrictEqual(await dialog().locator("pre").allTextContents(), previous.offer.files.map((file) => file.content));
    if (await page.evaluate(() => VC.state.runs.length) !== runs) throw new Error("Review started work without confirmation");
    at("apply those edits to just this thread");
    await page.getByRole("button", { name: "Apply and check" }).click({ timeout: 3000 });
    if (!await page.evaluate((before) => VC.state.runs.length === before + 1 && VC.state.runs[0].thread === "t4" &&
      VC.state.messages.t4.some((message) => message.from === "me" && message.text === Studio.sampleEdits.note), runs)) {
      throw new Error("The confirmed offer did not start one check on the report");
    }
    const { id, duration } = await page.evaluate(() => {
      const note = VC.state.messages.t4.findLast((message) => message.from === "me");
      if (note.tier || VC.chatDraft(VC.state, "t4").draft.tier !== "High" || VC.state.activity.some((item) => item.thread === "t4")) {
        throw new Error("Applying local edits started an agent or changed the next model choice");
      }
      const run = VC.state.runs[0];
      return { id: run.id, duration: run.plan.reduce((seconds, step) => seconds + step.secs, 0) };
    });
    const noFiles = async () => {
      if (await page.locator('[aria-label^="Lines changed in "], [data-diff-type], [aria-label="Search changed files"]').count()) {
        throw new Error("The file inspector is visible outside Version History");
      }
      for (const text of [...previous.files.map(([path]) => path), ...previous.offer.files.flatMap(({ path, content }) => [path, content])]) {
        if (await page.getByText(text).filter({ visible: true }).count()) throw new Error("Chat or Build exposed a changed file");
      }
    };
    at("open an older Chat link without exposing source files");
    await open("chat/t4?panel=changes");
    await page.locator(".chat-msgs").getByText(previous.offer.note).waitFor({ timeout: 3000 });
    await noFiles();
    await wait(duration);
    const paired = await page.evaluate((run) => VC.state.runs.find((item) => item.id === run), id);
    if (paired.state !== "ok" || id === previous.run.id) throw new Error("The paired edits did not pass their own checks");
    deepStrictEqual(paired.checkpoint, previous.offer);
    const checkResults = async (run) => {
      const build = page.locator('slop-studio[view="build"]');
      await build.getByRole("button", { name: `All ${run.stages.length} stages passed` }).click({ timeout: 3000 });
      await build.getByText("Deploy preview", { exact: true }).waitFor({ timeout: 3000 });
      await noFiles();
    };
    at("follow the paired edit to its exact build and expand passed checks");
    await tap(`.chat-msgs [data-go="build?run=${id}"]`);
    await checkResults(paired);
    await page.locator('iframe[title="Live preview"]').waitFor({ timeout: 3000 });
    at("reopen the original report without importing the later edit");
    await open("build?run=" + previous.run.id);
    await checkResults(previous.run);
    if (await page.locator('iframe[title="Live preview"]').count()) throw new Error("The original report showed the later preview");
    deepStrictEqual(await page.evaluate((run) => VC.state.runs.find((item) => item.id === run), previous.run.id), previous.run);
    deepStrictEqual(await page.evaluate(() => VC.state.repo.changeFiles.t4), previous.files);
  }],

  // spec/billing/index.md, "Story: Know what everything costs"; "Story: Never be surprised by a bill"
  ["Workspace subscriptions and points rollover", "usage", async ({ at, press, see, tap, nav, dialog, demo, passkey, page, has, avatar, open, route }) => {
    const choose = async (field, value) => {
      await page.locator(`select[data-model="ui.workspaceOffer.${field}"]`).selectOption(value);
    };
    const snapshot = () => page.evaluate(() => {
      const s = VC.state;
      const w = VC.wallet(s);
      return { funds: w.funds, current: w.current, rollover: w.rollover, frozen: w.frozen, balance: w.balance, offer: s.billing.workspace?.offer, active: s.billing.workspace?.active, paid: VC.bill(s).plan, next: s.billing.workspace?.nextOffer };
    });
    const checkSelection = async (plan, points, cadence, locked = false) => {
      await route("usage");
      const controls = page.getByLabel("Workspace plan").getByRole("combobox");
      deepStrictEqual(await controls.evaluateAll((fields) => fields.map((field) => [field.value, field.disabled])), [[plan, locked], [points, locked], [cadence, locked]]);
      if (await dialog().count() || (await snapshot()).active) throw new Error("selecting a plan opened checkout or activated a subscription");
    };
    await page.clock.pauseAt(new Date(await page.evaluate(() => Date.now() + 1000)));
    const before = await snapshot();
    const publicCopy = async () => {
      const screen = page.locator('.public-body slop-studio');
      const copy = await screen.locator("*").evaluateAll((nodes) => nodes.flatMap((node) =>
        [node.ariaLabel, node.title, ...Array.from(node.childNodes).filter((item) => item.nodeType === Node.TEXT_NODE).map((item) => item.textContent)]
      ).join(" "));
      if (/\b(?:points?|credits?)\b/i.test(copy)) throw new Error("public pricing shows internal units");
    };
    const compare = async (pro, business) => {
      await publicCopy();
      if (await page.locator('.public-body details, .public-body select, .public-body table').count()) throw new Error("pricing includes an explainer, tier picker or price table");
      deepStrictEqual(await page.getByRole("heading", { level: 2 }).allTextContents(), ["Free trial", "Pro", "Business"]);
      if (!await page.getByText("$0", { exact: true }).isVisible()) throw new Error("missing free trial price");
      deepStrictEqual(await page.getByLabel("Pro price").innerText(), pro);
      deepStrictEqual(await page.getByLabel("Business price").innerText(), business);
    };
    at("start a project from the signed-in trial card");
    await open("pricing");
    await compare("$25", "$100");
    await press("Start a project");
    await route("home");
    at("choose which of two owned workspaces receives an offer before reviewing any price");
    await press("Pricing");
    await press("Open billing", page.getByLabel("Business plan"));
    await route("pricing");
    await see("Mara Okafor", "Tidewater Studio");
    await press("Mara Okafor", dialog());
    await checkSelection("Business", "200", "month");
    if (!await has("#workspace-code")) throw new Error("the trial workspace was not selected");
    at("use standard prices for the first plan switch and keep a custom allowance");
    await choose("plan", "Pro");
    await checkSelection("Pro", "100", "month");
    await see("$25.00/month");
    await choose("plan", "Business");
    await checkSelection("Business", "200", "month");
    await see("$100.00/month");
    await choose("points", "100");
    await see("$50.00/month");
    await choose("points", "400");
    await choose("plan", "Pro");
    await checkSelection("Pro", "400", "month");
    await choose("points", "100");
    await press("Review workspace price");
    const draft = await page.evaluate(() => VC.state.ui.workspaceOrder);
    await press("Cancel", dialog());
    at("select a new offer without replacing an unapproved quote until review");
    await open("pricing");
    await press("Annual · 2 months free");
    await press("Open billing", page.getByLabel("Business plan"));
    await press("Mara Okafor", dialog());
    await checkSelection("Business", "200", "year");
    await see("$1,000.00/year");
    deepStrictEqual(await page.evaluate(() => VC.state.ui.workspaceOrder), draft);
    await press("Review workspace price");
    const replacement = await page.evaluate(() => VC.state.ui.workspaceOrder);
    deepStrictEqual(replacement.quote.offer, { plan: "Business", points: 200, cadence: "year" });
    if (replacement.id === draft.id || replacement.quote.amount !== 100000) throw new Error("review did not replace the first quote with annual Business");
    await press("Cancel", dialog());
    await open("pricing");
    await press("Open billing", page.getByLabel("Pro plan"));
    await press("Tidewater Studio", dialog());
    await checkSelection("Pro", "100", "month");
    deepStrictEqual(await snapshot(), before);
    at("migrate an existing subscription without losing paid balances");
    if (await has("#workspace-code")) throw new Error("an existing subscription can claim a first-purchase discount");
    await press("Review workspace price");
    const quoted = await page.evaluate(() => JSON.stringify(VC.state.ui.workspaceOrder.quote));
    const quoteDeadline = await page.evaluate(() => VC.state.ui.workspaceOrder.expires);
    await passkey();
    if (await page.evaluate(() => JSON.stringify(VC.state.billing.workspaceCheckout.quote)) !== quoted) throw new Error("approval changed the quote");
    if (await page.evaluate(() => VC.state.billing.workspaceCheckout.expires) <= quoteDeadline) throw new Error("checkout inherited the quote deadline");
    if (JSON.stringify(await snapshot()) !== JSON.stringify(before)) throw new Error("approval activated a plan");
    at("keep the approved checkout visible when a different plan is requested");
    await press("Close", dialog());
    await open("pricing");
    await press("Open billing", page.getByLabel("Business plan"));
    await press("Tidewater Studio", dialog());
    await checkSelection("Pro", "100", "month", true);
    await press("Open Stripe Checkout");
    if (await page.evaluate(() => JSON.stringify(VC.state.billing.workspaceCheckout.quote)) !== quoted) throw new Error("pricing replaced an approved checkout");
    await press("Cancel checkout");
    if (JSON.stringify(await snapshot()) !== JSON.stringify(before)) throw new Error("canceling checkout changed the plan");
    await checkSelection("Business", "200", "month");
    await choose("plan", "Pro");
    await checkSelection("Pro", "200", "month");
    await choose("points", "100");
    await press("Review workspace price"); await passkey();
    await press("Simulate payment of $25.00");
    const migrated = await snapshot();
    if (migrated.funds !== before.funds + 3000 || migrated.paid !== 2500 || !migrated.active) throw new Error("migration lost paid points or granted the wrong issue");
    at("another builder is included without a seat charge");
    await nav("team");
    await tap('[aria-label="Ana Souza, Billing"]');
    await tap('[data-act="set-role"][data-role="Developer"]');
    if (!await page.evaluate(() => VC.covered(VC.state, VC.state.team.find((m) => m.name === "Ana Souza")))) throw new Error("workspace did not cover its new builder");
    await nav("usage");
    if ((await snapshot()).paid !== migrated.paid) throw new Error("adding a builder charged the workspace");
    at("top up once and retain the cash amount separately");
    const cash = () => page.locator('[data-tick="refundable"]').innerText();
    const beforePack = await cash();
    await press("Buy 50 points"); await see("$15.00", "Expires"); await passkey();
    if (!await page.evaluate(() => VC.state.billing.ledger[0].cents === 1500 && VC.state.billing.ledger[0].cashCents === 1500)) throw new Error("Pro top-up price or point units are wrong");
    at("the closure estimate excludes point packs and agrees with Billing");
    const verifyClosure = async () => {
      const refundable = await cash();
      await nav("team"); await press("Close organization");
      deepStrictEqual(await dialog().locator('[data-tick="refundable"]').innerText(), refundable);
      if ((await dialog().innerText()).includes("goes back to")) throw new Error("closure promised a refund to a card");
      await press("Cancel", dialog()); await nav("usage");
    };
    deepStrictEqual(await cash(), beforePack);
    await verifyClosure();
    at("a separate domain payment leaves a paid workspace's points intact");
    const afterPack = await snapshot();
    await press("Add domain funds"); await press("Simulate payment of $10.00"); await passkey();
    deepStrictEqual(await snapshot(), afterPack);
    if (!await page.evaluate(() => VC.state.billing.ledger[0].domain && VC.state.billing.ledger[0].cashCents === 1000)) throw new Error("workspace domain payment was not kept separately");
    const cashCents = (value) => Number(value.replace(/\D/g, ""));
    deepStrictEqual(cashCents(await cash()) - cashCents(beforePack), 1000);
    await verifyClosure();
    at("a completed pilot keeps refunds and point packs available");
    await page.evaluate(() => { VC.state.org.domainPilotOrders.push({ status: "registered", sandbox: false }); VC.render(); });
    if (await has('[data-act="open-top-up"]') || !await has('[data-name="refund"]') || !await has('[data-act="workspace-top-up"]')) throw new Error("a completed registration disabled the wrong payments");
    at("the previous monthly issue rolls over, then expires");
    await demo("workspace-cycle");
    let rolled = await snapshot();
    if (rolled.current !== 3000 || rolled.rollover !== 3000) throw new Error("monthly issue did not roll over");
    await demo("workspace-cycle");
    rolled = await snapshot();
    if (rolled.current !== 3000 || rolled.rollover !== 3000) throw new Error("monthly points survived beyond two cycles");
    at("cancellation keeps access through the paid term");
    await press("Cancel renewal"); await passkey();
    if (!(await snapshot()).active) throw new Error("cancellation ended paid access early");
    await demo("workspace-cycle");
    const ended = await snapshot();
    if (ended.active || ended.frozen <= 0 || ended.funds !== before.funds || await page.evaluate(() => VC.canGenerate(VC.state))) throw new Error("ending the plan froze prior credit or left subscription access active");
    at("resubscribe before expiry to reactivate remaining points");
    await press("Review workspace price"); await passkey(); await press("Simulate payment of $25.00");
    if ((await snapshot()).funds !== ended.funds + ended.frozen + 3000) throw new Error("resubscription lost or duplicated suspended points");
    at("approve the upgrade charge once and wait for Stripe confirmation");
    await choose("plan", "Business");
    await press("Review workspace price");
    await see("approval charges $25.00 to your subscription card", "This prototype simulates the payment");
    await passkey();
    if ((await snapshot()).offer.plan !== "Pro") throw new Error("upgrade approval changed access before payment");
    await see("Waiting for Stripe to confirm the $25.00 upgrade", "No real card is charged");
    if (await dialog().count() || await has('[data-act="workspace-checkout"], [data-act="workspace-abandon"]')) throw new Error("an approved upgrade offered another checkout");
    await press("Simulate Stripe confirmation of $25.00");
    const invoices = await page.locator('a[download="subscription-invoices.csv"]').getAttribute("href");
    if (!decodeURIComponent(invoices).endsWith(",Business,25.00")) throw new Error("Business export lost the upgrade payment");
    const spending = await page.locator('a[download="monthly-spending.csv"]').getAttribute("href");
    if (decodeURIComponent(spending).split("\r\n").length !== await page.evaluate(() => VC.state.projects.length + 1)) throw new Error("Incomplete project export");
    await press("Buy 50 points"); await passkey();
    if (!await page.evaluate(() => VC.state.billing.ledger[0].cashCents === 3000 && VC.state.billing.ledger[0].cents === 1500)) throw new Error("Business top-up did not cost $30 for 50 points");
    at("schedule a lower annual plan at renewal");
    await choose("plan", "Pro"); await choose("cadence", "year");
    const beforeSchedule = await snapshot();
    await press("Review workspace price");
    await see("No charge today. The change starts at renewal.");
    await passkey();
    const scheduled = await snapshot();
    if (scheduled.paid !== beforeSchedule.paid || scheduled.offer.plan !== "Business" || scheduled.next?.cadence !== "year" || await has('[data-act="workspace-pay"]')) throw new Error("scheduled change charged early");
    await demo("workspace-cycle");
    const annual = await snapshot();
    if (await has('a[download="monthly-spending.csv"]')) throw new Error("Business exports remained after downgrade");
    if (annual.paid !== 25000 || annual.offer.cadence !== "year" || annual.current !== 3000) throw new Error("annual plan did not charge ten months upfront and issue one month");
    at("annual points issue monthly twelve times and expire after the term");
    await press("Cancel renewal"); await passkey();
    for (let i = 0; i < 11; i += 1) await demo("workspace-cycle");
    if (!await page.evaluate(() => VC.state.billing.workspace.issues === 12 && VC.wallet(VC.state).current + VC.wallet(VC.state).rollover === 36000)) throw new Error("annual term did not issue exactly twelve grants");
    await demo("workspace-cycle");
    if ((await snapshot()).active || (await snapshot()).frozen < 36000) throw new Error("annual points expired before the extra month");
    await demo("workspace-cycle");
    if (!await page.evaluate(() => VC.state.billing.workspace.buckets.filter((b) => b.kind === "plan").every((b) => b.expiresAt <= VC.state.billing.workspace.clock) && VC.wallet(VC.state).frozen === 0 && VC.wallet(VC.state).funds === VC.state.billing.workspace.buckets.filter((b) => b.kind === "prior").reduce((n, b) => n + b.left, 0))) throw new Error("expired plan or top-up points remained available");
    at("create a workspace to review the offer when no current membership can manage billing");
    await demo("view-as");
    await open("pricing");
    await press("Open billing", page.getByLabel("Business plan"));
    await press("Create", dialog());
    await checkSelection("Business", "200", "month");
    at("compare three plans from the home footer without showing billing units");
    await avatar("Sign out");
    await open("home");
    const projectBrief = "Private draft for an appointment calendar";
    await page.locator("#home-prompt").fill(projectBrief);
    await press("Pricing");
    await route("pricing");
    deepStrictEqual(await page.evaluate(() => window.scrollY), 0);
    await compare("$25", "$100");
    await press("Start free"); await route("signin?mode=join");
    await see(projectBrief, "$5 of extra usage", "No card required");
    if (/\b(?:points?|credits?)\b/i.test(await page.locator(".signin").innerText())) throw new Error("sign-up shows internal units");
    await open("pricing");
    await press("Get started", page.getByLabel("Pro plan"));
    await see("Continue with Pro", "$25 / month");
    if ((await page.locator(".signin").innerText()).includes(projectBrief)) throw new Error("paid sign-up displayed a project draft");
    deepStrictEqual(await page.evaluate(() => VC.state.ui.prompt), projectBrief);
    await open("pricing");
    await press("Estimate usage");
    await route("pricing/usage");
    deepStrictEqual(await page.evaluate(() => window.scrollY), 0);
    await tap('[aria-label="Examples"] button:has-text("First version")');
    deepStrictEqual(await page.getByLabel("Monthly total").innerText(), "$4.70");
    await page.getByLabel("Estimate for").selectOption("Business");
    await press("Annual · 2 months free");
    deepStrictEqual(await page.getByLabel("Annual plan").locator("option:checked").innerText(), "$1,000 / year");
    deepStrictEqual(await page.getByLabel("Workspace payment").innerText(), "$1,000.00");
    await tap('summary:has-text("Full price list")');
    await publicCopy();
    at("retain annual billing across the estimator, browser history and sign-up");
    await tap('[aria-label="Examples"] button:has-text("Busy app")');
    await page.reload();
    deepStrictEqual(await page.getByRole("button", { name: /Busy app/ }).getAttribute("aria-pressed"), "true");
    deepStrictEqual(await page.getByLabel("Workspace payment").innerText(), "$1,000.00");
    await route("pricing/usage?cadence=year");
    await press("Compare plans");
    await route("pricing?cadence=year");
    await compare("$250", "$1,000");
    await press("Estimate usage");
    await route("pricing/usage?cadence=year");
    deepStrictEqual(await page.getByLabel("Workspace payment").innerText(), "$250.00");
    await page.goBack();
    await page.getByLabel("Business price").waitFor({ timeout: 4000 });
    await route("pricing?cadence=year");
    await page.reload();
    await page.getByLabel("Business price").waitFor({ timeout: 4000 });
    await compare("$250", "$1,000");
    await press("Monthly");
    await route("pricing");
    await compare("$25", "$100");
    await press("Get started", page.getByLabel("Pro plan"));
    await see("Continue with Pro", "$25 / month", "Review your plan before any payment.");
    await page.goBack();
    await page.getByLabel("Business price").waitFor({ timeout: 4000 });
    await press("Annual · 2 months free");
    await press("Get started", page.getByLabel("Business plan"));
    await page.reload();
    await see("Continue with Business", "$1,000 / year", "Review your plan before any payment.");
    if (/Start free|Free includes|extra usage|No card required/.test(await page.locator(".signin").innerText())) throw new Error("paid signup shows free trial terms");
    await press("Google");
    await checkSelection("Business", "200", "year");
    await see("$1,000.00/year");
    at("return to the selected plan when signing in with a passkey");
    await avatar("Sign out");
    await open("pricing");
    await press("Get started", page.getByLabel("Business plan"));
    await press("Sign in");
    await see("Continue with Business", "$100 / month", "Review your plan before any payment.");
    await press("Sign up"); await see("Continue with Business", "$100 / month", "Review your plan before any payment.");
    await press("Sign in"); await see("Continue with Business", "$100 / month", "Sign in with passkey");
    if (await has('.public-nav [data-act="signin-mode"]')) throw new Error("the sign-in page links back to itself");
    await press("Sign in with passkey");
    await checkSelection("Business", "200", "month");
    at("open a different tier from the signed-in usage estimator");
    await open("pricing");
    await press("Estimate usage");
    const plan = page.getByLabel("Monthly plan");
    await plan.selectOption({ label: "$100 / month" });
    await publicCopy();
    await press("Open billing");
    await checkSelection("Pro", "400", "month");
  }],
];

const browser = await chromium.launch();
let failed = 0;
let ran = 0;
for (const [i, [name, start, walk]] of JOURNEYS.entries()) {
  if (only.length && !only.includes(i + 1)) continue;
  ran += 1;
  const misses = [];
  for (const [width, height] of WIDTHS) {
    const page = await browser.newPage({ viewport: { width, height } });
    const errors = [];
    page.on("pageerror", (e) => errors.push(String(e)));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    page.on("popup", (p) => {
      if (!new URL(p.url()).hash.startsWith("#preview/")) return p.close().catch(() => {});
    });
    if (start) {
      await page.clock.install({ time: new Date("2026-12-02T09:00:00") });
      await page.goto(`${page0}#${start}`);
    }
    const w = walker(page, errors);
    try {
      await walk(w);
      if (errors.length) throw new Error(errors[0]);
    } catch (e) {
      misses.push(`${width} px, ${w.step()}: ${e.message.split("\n")[0]}`);
      if (shots) await page.screenshot({ path: join(shots, `j${i + 1}-${width}.png`) }).catch(() => {});
    }
    await page.close();
  }
  if (misses.length) failed += 1;
  process.stdout.write(`${misses.length ? "✗" : "✓"} ${i + 1} ${name}${misses.length ? ` (${misses.join("; ")})` : ""}\n`);
}
await browser.close();
process.stdout.write(`${ran - failed} of ${ran} journeys pass\n`);
process.exitCode = failed ? 1 : 0;
