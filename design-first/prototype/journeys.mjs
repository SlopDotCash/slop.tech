import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const page0 = pathToFileURL(join(import.meta.dirname, "index.html")).href;
const WIDTHS = [[1360, 850], [400, 800]];
const only = process.argv.slice(2).map(Number).filter(Boolean);
const shots = process.env.JOURNEY_SHOTS;

const walker = (page) => {
  let step = "";
  const at = (name) => { step = name; };
  const shown = async () => `${await page.locator("#app").innerText()}\n${await page.locator("#toasts").innerText()}`.replace(/\s+/g, " ");
  const see = async (...wanted) => {
    const now = await shown();
    const missing = wanted.find((w) => !now.includes(w));
    if (missing) throw new Error(`does not show "${missing}"`);
  };
  const gone = async (...unwanted) => {
    const now = (await page.locator("#app").innerText()).replace(/\s+/g, " ");
    const there = unwanted.find((w) => now.includes(w));
    if (there) throw new Error(`still shows "${there}"`);
  };
  const toast = async (wanted) => {
    const now = await page.locator("#toasts").innerText();
    if (!now.includes(wanted)) throw new Error(`toast says "${now.trim()}", not "${wanted}"`);
  };
  const visible = (selector) => page.locator(selector).filter({ visible: true }).first();
  const has = async (selector) => (await visible(selector).count()) > 0;
  const expect = async (selector, what) => { if (!(await has(selector))) throw new Error(what || `no ${selector}`); };
  const count = async (selector, wanted) => {
    const n = await page.locator(selector).filter({ visible: true }).count();
    if (n !== wanted) throw new Error(`${n} of ${selector}, not ${wanted}`);
  };
  const text = async (selector, wanted) => {
    await expect(selector);
    const now = (await visible(selector).innerText()).replace(/\s+/g, " ").trim();
    if (wanted instanceof RegExp ? !wanted.test(now) : !now.includes(wanted)) throw new Error(`${selector} reads "${now}", not "${wanted}"`);
  };
  const value = async (selector, wanted) => {
    await expect(selector);
    const now = await visible(selector).inputValue();
    if (now !== wanted) throw new Error(`${selector} holds "${now}", not "${wanted}"`);
  };
  const settle = async () => {
    await page.waitForTimeout(20);
    for (let i = 0; i < 80; i += 1) {
      if (await page.evaluate(() => location.hash.slice(1).split(/[/?]/)[0] === document.getElementById("app").dataset.screen)) return;
      await page.waitForTimeout(25);
    }
  };
  const press = async (name, within) => {
    const scope = within || ((await page.locator(".dialog").count()) ? page.locator(".dialog") : page);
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
  const route = async (name) => {
    const hash = await page.evaluate(() => location.hash);
    if (hash !== `#${name}`) throw new Error(`on ${hash}, not #${name}`);
  };
  const fill = async (selector, value) => { await visible(selector).fill(value); };
  const wait = async (secs) => { await page.clock.runFor(secs * 1000); await settle(); };
  const until = async (wanted, selector) => {
    for (let i = 0; i < 120; i += 1) {
      if ((selector ? (await visible(selector).innerText()) : await shown()).includes(wanted)) return;
      await wait(1);
    }
    throw new Error(`never showed "${wanted}"`);
  };
  const dialog = () => page.locator(".dialog");
  const popover = () => page.locator(".popover");
  const side = async (name) => { if (await has(`.ws-switch [data-value="${name}"]`)) await tap(`.ws-switch [data-value="${name}"]`); };
  const tab = async (name) => { await tap(`.pbar-tabs [data-tab="${name}"]`); await route(`project/${name}`); };
  const wide = async () => (await page.viewportSize()).width > 800;
  const reload = async () => { await page.reload(); await settle(); };
  const goto = async (hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await settle(); };
  const account = async (name) => { await tap('[data-act="menu"][data-id="account"]'); await tap(`.menu-pop button:has-text("${name}")`); };
  const demo = async (name) => {
    await page.locator("[data-demo-toggle]").click();
    const item = page.locator(`[data-demo="${name}"]`);
    if (!(await item.count())) throw new Error(`the Demo tray has no "${name}"`);
    await item.click();
    await settle();
  };
  return { at, see, gone, toast, press, tap, route, fill, value, text, count, wait, until, settle, dialog, popover, side, tab, account, visible, expect, demo, page, wide, reload, goto, step: () => step };
};

const el = (id) => `.canvas .proto [data-el="${id}"]`;
const card = (name) => `.pcard:has-text("${name}") [data-act="open-project"]`;
const cardMenu = async (w, id, item) => { await w.tap(`[data-act="menu"][data-id="card-${id}"]`); await w.tap(`.menu-pop button:has-text("${item}")`); };
const projectMenu = async (w, item) => { await w.tap('[data-act="menu"][data-id="project-name"]'); await w.tap(`.menu-pop button:has-text("${item}")`); };
const openProject = async (w, name) => { await w.tap(".topbar .brand, .topbar [aria-label='Back to Projects']"); await w.route("projects"); await w.tap(card(name)); await w.route("project/design"); };
const commentMode = async (w) => { await w.side("canvas"); await w.tap('.canvas-mode [data-value="comment"]'); };
const comment = async (w, id, words) => {
  await w.side("canvas");
  await w.tap(el(id));
  await w.tap('.popover [data-view="note"]');
  await w.fill("#design-note", words);
  await w.press("Add comment", w.popover());
};
const say = async (w, words) => { await w.side("chat"); await w.fill("#chat-input", words); await w.press("Send"); };

const buildMeter = async (w, before) => {
  const actual = await w.page.evaluate(() => {
    const build = VC.project().build;
    return { balance: VC.state.me.plan.units, reserved: VC.model.creditsHeld(), ...build };
  });
  const attempts = actual.steps.length + (actual.steps.filter((step) => step.stage === 1).length > 1 ? 1 : 0);
  const charged = attempts * 200000 + actual.secs * 36;
  if (actual.chargedUnits !== charged || actual.balance !== before - charged || actual.reserved !== 0) throw new Error("Build did not charge generation, repair and compute exactly once and release the unused reservation");
  await w.text('.calls', `${Math.floor(actual.balance / 6000) / 100} points left`);
};

const JOURNEYS = [
  ["First design from the home prompt", "projects", async (w) => {
    w.at("signed out on Home");
    await w.account("Sign out");
    await w.route("home");
    await w.see("What do you want to make?", "Free trial. No card.");
    await w.press("Start");
    await w.route("home");
    await w.fill("#home-prompt", "A booking page for my hair salon, Linden Lane");
    await w.press("Start");
    w.at("sign up with the prompt kept");
    await w.route("signin");
    await w.see("Sign in to make it", "A booking page for my hair salon, Linden Lane");
    await w.press("Continue with GitHub");
    await w.see("Choose an account");
    await w.tap('[data-act="signin-as"][data-email="ada@example.com"]');
    w.at("the project opens on Design");
    await w.route("project/design");
    await w.see("Linden Lane");
    await w.expect('.canvas-wait[aria-busy="true"]', "no placeholder shapes while the first screens are made");
    await w.wait(4);
    await w.text(".canvas .proto h1", "Fresh cut, no waiting");
    await w.count(".strip-item", 3);
    await w.see("33 points left");
    await w.count('.pbar [data-act="app-create"]', 0);
    await w.expect('.pbar [data-go="pricing"]', "on Free the project bar does not offer See plans");
    w.at("the prompt is in the chat and is not asked for again");
    await w.side("chat");
    await w.see("A booking page for my hair salon, Linden Lane", "Made the home screen, the booking screen and the done screen, with the stories 'Book an appointment' and 'See what's on offer'.", "0.3333333 points used");
    await w.value("#chat-input", "");
    w.at("the stories came with the screens, as one version");
    await w.tab("stories");
    await w.see("Book an appointment", "As a client, I want to book an appointment, so that I don't have to phone.", "Pick a day", "Choose a stylist", "See what's on offer");
    await w.gone("Nothing in the design leads to this story yet");
    await projectMenu(w, "Version history");
    await w.route("project/history");
    await w.count(".hist-row", 2);
    await w.see("Made the home screen, the booking screen and the done screen, with the stories 'Book an appointment' and 'See what's on offer'", "You started the project");
  }],

  ["Comment on elements and send", "project/design", async (w) => {
    w.at("comment on the Book button");
    await w.see("125 points left", "To comment on a part or change it, switch to Comment");
    await commentMode(w);
    await w.see("Pick any part of the design to comment on it or change it");
    await w.tap(el("book"));
    await w.see("Comment", "Edit text", "Delete", "Book a table", "Step 1: Open the booking page");
    await w.tap('.popover [data-view="note"]');
    await w.fill("#design-note", "Make this stand out");
    await w.press("Add comment", w.popover());
    await w.expect(`${el("book")}.x-note`, "the Book button carries no comment marker");
    await w.tap('.canvas-mode [data-value="use"]');
    await w.gone("switch to Comment");
    await w.tap('.canvas-mode [data-value="comment"]');
    await w.side("chat");
    await w.count(".chat-chips > li", 1);
    await w.see("Book a table", "Make this stand out");
    await w.gone("Book a table button");
    w.at("the chip survives a reload");
    await w.reload();
    await w.route("project/design");
    await w.side("chat");
    await w.count(".chat-chips > li", 1);
    w.at("comment on a second element");
    await comment(w, "h-title", "Say Dinner on the quay instead");
    await w.expect(`${el("h-title")}.x-note[style*='"2"']`, "the second pin is not numbered 2");
    await w.side("chat");
    await w.count(".chat-chips > li", 2);
    await w.text(".chat-chips > li:nth-child(2) .chip-n", "2");
    await w.see("125 points left");
    w.at("one Send carries both");
    await w.press("Send");
    await w.count(".chat-chips > li", 0);
    await w.count(".msg.ask:last-of-type .chip, .msg-chips .chip", 2);
    await w.wait(6);
    await w.see("Made the Book a table button stand out. Changed the heading \"Dinner by the harbour\" to say \"Dinner on the quay\".", "124.66 points left", "Show changes");
    w.at("both comments are done, in one version, and the changes are lit");
    await w.side("canvas");
    await w.count(".canvas .proto .x-note", 0);
    await w.count(".canvas .proto .x-flash", 2);
    await w.expect(`${el("book")}.a-loud`, "the Book button does not stand out");
    await w.text(el("h-title"), "Dinner on the quay");
    await projectMenu(w, "Version history");
    await w.count(".hist-row", 7);
    await w.text(".hist-row >> nth=0", "Made the Book a table button stand out and 1 more change");
    await w.expect('.pbar-tabs [data-tab="design"][aria-current="page"]', "Design is not marked while history is open");
  }],

  ["Direct edit and delete, and the story follows", "project/design", async (w) => {
    w.at("retype a heading");
    await commentMode(w);
    await w.tap(el("h-title"));
    await w.tap('.popover [data-act="design-edit"]');
    await w.fill("#design-editing", "Supper by the sea");
    await w.page.keyboard.press("Enter");
    await w.settle();
    await w.toast('Changed "Dinner by the harbour" to "Supper by the sea"');
    await w.text(el("h-title"), "Supper by the sea");
    await w.see("125 points left");
    w.at("delete the Sign up button");
    await w.tap(el("signup"));
    await w.see("Become a regular", "Step 1: Create an account", "Also removes the step 'Create an account'", "Nothing leads to the Sign up screen now");
    await w.tap('.popover [data-act="design-delete"]');
    await w.toast("Removed the Sign up button and the step 'Create an account'. Nothing leads to the Sign up screen now");
    await w.toast("Undo");
    await w.count(el("signup"), 0);
    w.at("Stories shows the step gone");
    await w.tab("stories");
    await w.see("Become a regular", "Give my email", "Nothing in the design leads to this story yet");
    await w.gone("Create an account");
    w.at("Undo brings back the button and the step");
    await w.tap("#toasts .toast-act");
    await w.see("Create an account");
    await w.tab("design");
    await w.count(el("signup"), 1);
    await w.see("125 points left");
    w.at("the top bar holds the Sign up button's step");
    await w.tap(el("h-bar"), [0.45, 0.5]);
    await w.see("Holds step 1: Create an account");
    await w.gone("Not part of a story yet");
    await w.page.keyboard.press("Escape");
    w.at("a comment on a removed part leaves the composer on Send");
    await comment(w, "signup", "Make this green");
    await w.tap(el("signup"));
    await w.tap('.popover [data-act="design-delete"]');
    await w.side("chat");
    await w.see("This part was removed", "Make this green");
    await w.press("Send");
    await w.wait(4);
    await w.count(".chat-chips > li", 0);
    await w.see("Sign up was removed, so its comment changed nothing.", "0.3333333 points used", "124.66 points left");
  }],

  ["Edit a story and the design follows", "project/stories", async (w) => {
    w.at("add a step to Book a table");
    await w.side("canvas");
    await w.press("Edit Book a table");
    await w.count(".st-editor [data-update]", 0);
    await w.count(".st-editor .size-pick", 0);
    await w.expect('.st-editor .btn.primary:has-text("Save")', "Save is not the primary while the story matches the design");
    await w.visible("#st-step-sp-date").press("Enter");
    await w.settle();
    await w.fill("#st-step-n1", "Pick a time");
    await w.expect(".st-editor .btn.primary[data-update]", "Save and update design is not the primary for a new step");
    await w.press("Save and update design · Est. 0.3333333 points");
    await w.see("Updating the design", "Pick a time");
    await w.wait(4);
    await w.gone("Updating the design");
    await w.see("124.66 points left");
    w.at("the booking screen gains a time picker linked to the step");
    await w.tap('.st-step:has-text("Pick a time")');
    await w.route("project/design");
    await w.expect('.strip-item[data-id="booking"][aria-current="true"]', "the Booking screen is not showing");
    await w.expect('.canvas .proto [data-label="Time"].x-sel', "the time picker is not selected on the booking screen");
    await w.text(".canvas-step", "Book a table · step 3 of 7: Pick a time");
    await w.press("Next step");
    await w.text(".canvas-step", "step 4 of 7: Say how many people");
    await w.expect(`${el("b-people")}.x-sel`, "Next step did not light How many people");
    await w.press("Previous step");
    await w.tap('.canvas .proto [data-label="Time"]');
    await w.see("Book a table", "Step 3: Pick a time");
    await w.page.keyboard.press("Escape");
    w.at("Save only, then update later");
    await w.tab("stories");
    await w.press("Edit See the menu");
    await w.press("Add a step");
    await w.fill("#st-step-n1", "Read about the chef");
    await w.press("Save only");
    await w.toast("Saved 'See the menu'");
    await w.see("Design not updated yet", "Not in the design yet", "124.66 points left");
    await w.press("Update design · Est. 0.3333333 points");
    await w.see("Updating the design");
    await w.wait(4);
    await w.gone("Design not updated yet", "Not in the design yet");
    await w.see("Read about the chef", "124.33 points left");
    if (await w.wide()) await w.text(".st-peek p", "About the chef");
  }],

  ["Undo, redo and version history", "project/design", async (w) => {
    w.at("a change that touches design and stories");
    await commentMode(w);
    await w.tap(el("signup"));
    await w.tap('.popover [data-act="design-delete"]');
    await w.count(el("signup"), 0);
    w.at("Undo takes back both");
    await w.press("Undo");
    await w.toast("Brought back the Sign up button");
    await w.count(el("signup"), 1);
    await w.tab("stories");
    await w.see("Create an account");
    w.at("Redo returns both");
    await w.press("Redo");
    await w.toast("Removed the Sign up button again");
    await w.gone("Create an account");
    await w.tab("design");
    await w.count(el("signup"), 0);
    w.at("Version history in plain words");
    await projectMenu(w, "Version history");
    await w.route("project/history");
    await w.expect('.pbar-tabs [data-tab="design"][aria-current="page"]', "the tab history was opened from is not marked");
    await w.see("Version history", "You deleted the Sign up button", "Added a choice of how many people to the booking screen", "Added the Menu screen, two ways to it from the home screen", "Made the home screen, the booking screen");
    await w.count(".hist-row", 7);
    w.at("restore an earlier version");
    await w.tap('.hist-row:has-text("Added a choice of how many people")');
    await w.press("Restore this version");
    await w.toast('Restored "Added a choice of how many people');
    await w.count(".hist-row", 8);
    await w.text(".hist-row >> nth=0", 'You restored "Added a choice of how many people');
    await w.press("Done");
    await w.route("project/design");
    await w.text(el("book"), "Reserve");
    await w.count(el("signup"), 1);
    w.at("Undo takes the restore back");
    await w.press("Undo");
    await w.toast('Took back the restore of "Added a choice of how many people');
    await w.text(el("book"), "Book a table");
    await w.count(el("signup"), 0);
    await w.see("125 points left");
  }],

  ["Keep my projects in order", "projects", async (w) => {
    const id = "pr-book-club";
    w.at("New project asks only what to make, and names it from that");
    await w.press("New project");
    await w.count("#new-name", 0);
    await w.fill("#new-prompt", "A page where my book club picks the next book");
    await w.press("Create project");
    await w.route("project/design");
    await w.see("Book Club");
    await w.wait(4);
    await w.side("canvas");
    await w.text(".canvas .proto h1", "Our book club picks the next book");
    await w.tap('[aria-label="Back to Projects"]');
    await w.route("projects");
    await w.text(".pcard >> nth=0", "Book Club");
    w.at("Rename");
    await cardMenu(w, id, "Rename");
    await w.fill("#rename-name", "Book Club Picks");
    await w.press("Rename", w.dialog());
    await w.toast("Renamed to Book Club Picks");
    await w.see("Book Club Picks");
    w.at("Duplicate");
    await cardMenu(w, id, "Duplicate");
    await w.toast("Copy of Book Club Picks is in My projects");
    await w.text(".pcard >> nth=0", "Copy of Book Club Picks");
    w.at("Delete");
    await cardMenu(w, id, "Delete");
    await w.see("Delete Book Club Picks?", "You can bring it back from Deleted for 30 days.");
    await w.press("Delete", w.dialog());
    await w.toast("Deleted Book Club Picks");
    await w.count(`[data-act="open-project"][data-id="${id}"]`, 0);
    w.at("Restore from Deleted");
    await w.tap('.ptabs a[href="#projects/deleted"]');
    await w.route("projects/deleted");
    await w.see("Book Club Picks", "Gone for good in 30 days");
    await w.tap(`[data-act="project-restore"][data-id="${id}"]`);
    await w.toast("Restored Book Club Picks");
    await w.count(`[data-act="project-restore"][data-id="${id}"]`, 0);
    await w.tap("#toasts .toast-act");
    await w.route("project/design");
    await w.see("Book Club Picks");
    await projectMenu(w, "Version history");
    await w.see("You started the project");
    w.at("an address that is not there goes to Projects and says so");
    await w.goto("#project/nothing");
    await w.route("projects");
    await w.toast("There is no page at project/nothing");
  }],

  ["Share the design with a stakeholder who comments", "project/design", async (w) => {
    w.at("Share: anyone with the link");
    await w.press("Share");
    await w.route("project/design?dialog=share");
    await w.see("Share Harbour Table", "Only me", "People I invite", "Anyone with the link", "Viewing and commenting are free.");
    await w.gone("Download a copy");
    await w.count(".share .copyrow", 0);
    await w.tap('.share-access [data-value="link"]');
    await w.toast("Anyone with the link can open the design");
    await w.expect('.share-access [data-value="link"][aria-pressed="true"]', "Anyone with the link is not chosen");
    await w.see("https://slop.tech/s/d-pr-harbour");
    await w.press("Copy link");
    await w.toast("Copied");
    await w.press("Done");
    await w.route("project/design");
    w.at("the stakeholder opens it with no account");
    await w.demo("open-link");
    await w.route("shared/design");
    await w.see("Harbour Table", "Design shared by Mara Lind", "Sign in");
    await w.tap(el("book"));
    await w.expect('.strip-item[data-id="booking"][aria-current="true"]', "a click did not lead to the Booking screen");
    w.at("gives a name and comments");
    await w.tap('.canvas-mode [data-value="comment"]');
    await w.tap(el("b-confirm"));
    await w.press("Add comment", w.popover());
    await w.expect('#design-who[aria-invalid="true"]', "a comment with no name was not refused");
    await w.fill("#design-who", "Tom");
    await w.fill("#design-note", "Make this say Reserve");
    await w.press("Add comment", w.popover());
    await w.toast("Comment sent to Mara");
    await w.side("stories");
    await w.see("Your comments", "Confirm booking", "Make this say Reserve", "Sent to Mara", "Report this page");
    await w.gone("Nothing in the design leads to this story yet");
    w.at("the owner finds it as a chip and sends");
    await w.demo("back-as-owner");
    await w.route("project/design");
    await w.side("chat");
    await w.count(".chat-chips > li", 1);
    await w.see("Tom on Confirm booking", "Make this say Reserve");
    await w.press("Send");
    await w.wait(5);
    await w.count(".chat-chips > li", 0);
    await w.see('Changed the Confirm booking button to say "Reserve".', "124.66 points left");
    await w.side("canvas");
    await w.tap('.strip-item[data-id="booking"]');
    await w.text(el("b-confirm"), "Reserve");
  }],

  ["Run out of free credits and choose a plan", "project/design", async (w) => {
    w.at("a new person on Free");
    await w.demo("new-person");
    await w.route("projects");
    await w.see("33.33 points left", "What do you want to make?");
    await w.fill("#start-prompt", "A booking page for my yoga studio");
    await w.press("Start");
    await w.route("project/design");
    await w.wait(4);
    await w.see("33 points left");
    w.at("the last message");
    await w.demo("last-call");
    await w.see("0.33 points left");
    await w.side("chat");
    await w.tap('[data-act="menu"][data-id="size-chat"]');
    await w.see("On paid plans");
    await w.expect('.size-menu [data-value="high"][disabled]', "High is offered on Free");
    await w.page.keyboard.press("Escape");
    await say(w, "Make it dark");
    await w.wait(4);
    await w.see("Changed the colours to dark on every screen.", "0 points left");
    w.at("one calm prompt, and everything stays open");
    await w.see("You have no points left", "Everything you made stays open and shareable, and editing text is still free.", "See plans");
    await w.count(".out-of-calls", 1);
    await w.expect('.chat-compose button[type="submit"][disabled]', "Send is still on with no points left");
    await w.gone("messages left at this size");
    await w.tab("stories");
    await w.see("Book a class");
    await w.press("Edit Book a class");
    await w.press("Add a step");
    await w.expect('.st-editor [data-update][disabled]', "Save and update design is not switched off with no credits");
    await w.see("Needs Est. 0.3333333 points. You have 0.");
    await w.press("Cancel");
    await projectMenu(w, "Download a copy");
    await w.toast("Downloaded a copy of Yoga Studio");
    w.at("choose the $25 plan and pay");
    await w.side("chat");
    await w.press("See plans");
    await w.route("pricing");
    await w.see("100 points a month", "Your plan", "0 points left", "Back to Yoga Studio", "What each message uses");
    await w.gone("messages a month");
    await w.see("One point covers $0.30 in usage", "actual buyer cost × 2.5", "provider cost × 1.80", "every operating system", "External GitHub Actions have no Slop charge", "Generation with your own key has no Slop charge");
    await w.press("Choose Pro");
    await w.route("checkout?for=plan&plan=pro-100-month");
    await w.see("$25", "a month", "100 points released monthly. All builders included.", "This page stands in for Stripe's.");
    await w.press("Pay $25");
    await w.press("Add passkey and approve");
    w.at("back in the project with 100 points and Normal and High");
    await w.route("project/stories");
    await w.toast("You're on Pro ($25/month), with 100 points");
    await w.see("Yoga Studio", "100 points left");
    await w.side("chat");
    await w.gone("You have no points left");
    await w.tap('[data-act="menu"][data-id="size-chat"]');
    await w.gone("On paid plans");
    await w.count(".size-menu [data-value]:not([disabled])", 2);
    await w.see("Est. 0.3333333 points", "Est. 1 points");
    await w.gone("messages left");
    await w.tap('.size-menu [data-value="high"]');
    await w.see("Send · Est. 1 points");
    w.at("Plan and billing: the receipt is its date, what it was for and the amount");
    await w.account("Plan and billing");
    await w.route("billing");
    await w.see("Today", "Monthly workspace plan", "$25");
    await w.gone("Download a copy");
  }],

  ["Create the app and watch it build", "project/app", async (w) => {
    w.at("what Create app does");
    await w.side("canvas");
    await w.see("Make it a real app", "Your design becomes a working app at its own address", "harbour-table--preview.slop.tech");
    const promised = /in about (\d+ minutes?)/.exec(await w.page.locator(".ap-lede").innerText())[1];
    await w.gone("You have 125 points.");
    await w.count('.pbar [data-act="app-create"]', 0);
    const quote = await w.visible('[data-act="app-create"]').innerText();
    await w.text('[data-act="app-create"]', /^Create app · Est\. [\d.]+ points$/);
    await w.press(quote);
    w.at("confirm the address");
    await w.value("#app-name", "harbour-table");
    await w.see("Address", ".slop.tech");
    await w.fill("#app-name", "booking");
    await w.see('"booking" is already taken.', "Use booking-app");
    for (const fake of ["paypa1-login", "g00gle", "apple-store"]) {
      await w.fill("#app-name", fake);
      await w.see("so it can't be used.");
      await w.expect('.dialog button[type="submit"][disabled]', `${fake} was not refused`);
    }
    await w.fill("#app-name", "harbour-table");
    await w.press(quote, w.dialog());
    w.at("the build in plain words");
    await w.route("project/app");
    await w.see("Creating your app", "Planning", "Building", "Checking", "Preview ready");
    await w.text('[data-tick="build-eta"]', `About ${promised} left`);
    await w.text('.calls', `${Math.floor((125 - Number(/([\d.]+) points$/.exec(quote)[1])) * 100) / 100} points left`);
    await w.gone("Helpers working", "Time so far");
    await w.side("chat");
    await w.gone("messages left");
    await w.side("canvas");
    await w.wait(1);
    await w.see("Reading your stories", "Planning 'Book a table'");
    await w.gone("rules");
    await w.text('[data-tick="build-eta"]', /^About \d+ minutes? left$/);
    await w.until("Nothing for you to do");
    await w.gone("Fixing a problem");
    await w.until("Building the booking screen");
    await w.see("Building the home screen", "Setting up sign-in for your app's users");
    await w.until("Checking that a booking cannot overlap");
    await w.see("Checking that every step of 'Book a table' works");
    await w.gone("Traceback", "Error:", "tr_");
    w.at("leave; it keeps building");
    await w.tap('[aria-label="Back to Projects"]');
    await w.route("projects");
    await w.text(card("Harbour Table"), /Building · about \d+ minutes? left/);
    await w.until("Preview ready", card("Harbour Table"));
    w.at("the email leads back to the preview");
    await w.demo("email");
    await w.route("project/app");
    await w.see("harbour-table--preview.slop.tech", "Version 1 · built", "Not published yet");
    await buildMeter(w, 75000000);
    await w.gone("Creating your app");
    await w.tab("design");
    await w.expect('.pbar [data-act="app-publish"]', "the primary button is not Publish");
  }],

  ["Preview, publish and go back", "project/design", async (w) => {
    w.at("open the preview at its address");
    await openProject(w, "Linden Hair");
    await w.tab("app");
    await w.see("linden-hair--preview.slop.tech", "Only you", "Not published yet");
    await w.press("Open the preview");
    await w.see("linden-hair--preview.slop.tech", "Fresh cut, no waiting");
    await w.tap(".ap-win .proto [data-to]");
    await w.see("Stylist");
    await w.press("Close");
    w.at("invite a stakeholder to the preview");
    await w.press("Share the preview");
    await w.route("project/app?dialog=share");
    await w.expect('[data-act="share-part"][data-value="app"][aria-pressed="true"]', "Share did not open on App preview");
    await w.expect('.share-access [data-value="me"][aria-pressed="true"]', "the preview is not private to start with");
    await w.count("#share-email", 0);
    await w.tap('.share-access [data-value="invite"]');
    await w.toast("Only people you invite can open the app preview");
    await w.expect('.share-access [data-value="invite"][aria-pressed="true"]', "People I invite is not chosen");
    await w.count(".share .copyrow", 0);
    await w.fill("#share-email", "tom@harbourtable.example");
    await w.press("Invite");
    await w.toast("Invited Tom Okafor");
    await w.see("Tom Okafor", "tom@harbourtable.example");
    await w.press("Done");
    w.at("the stakeholder opens it");
    await w.demo("email");
    await w.see("This invitation is for tom@harbourtable.example");
    await w.press("Sign out");
    await w.see("Mara Lind invited you to see the preview of Linden Hair");
    await w.press("Continue with Google");
    await w.tap('[data-act="signin-as"][data-email="tom@harbourtable.example"]');
    await w.route("shared/app");
    await w.see("Linden Hair", "App preview shared by Mara Lind", "linden-hair--preview.slop.tech", "Fresh cut, no waiting");
    await w.tap(".shared-app .proto [data-to]");
    await w.see("Stylist");
    w.at("Publish");
    await w.demo("back-as-owner");
    await w.tab("app");
    await w.tap('.ap-track [data-act="app-publish"]');
    await w.toast("Published at linden-hair.slop.tech");
    await w.see("linden-hair.slop.tech", "Version 1 · published", "Open to anyone");
    await w.gone("Go back to the previous version");
    w.at("stop publishing, and Undo");
    await w.press("Stop publishing");
    await w.toast("linden-hair.slop.tech is offline. The preview stays");
    await w.see("Not published", "Publishing opens it to anyone at linden-hair.slop.tech");
    await w.tap("#toasts .toast-act");
    await w.see("Version 1 · published", "Open to anyone");
    w.at("a second version goes live");
    await w.tab("design");
    await commentMode(w);
    await w.tap(".canvas .proto h1");
    await w.tap('.popover [data-act="design-edit"]');
    await w.fill("#design-editing", "Fresh cut, your way");
    await w.page.keyboard.press("Enter");
    await w.settle();
    await w.tab("app");
    await w.see("The design has changed since.");
    await w.tap('.ap-track [data-act="app-update"]');
    await w.see("Updating your app");
    await w.demo("finish-build");
    await w.see("Version 2 · built", "The preview is newer.");
    await w.tap('.ap-track [data-act="app-publish"]');
    await w.see("Version 2 · published");
    w.at("go back to the previous version");
    await w.see("Going back changes the app, not what its users have saved.");
    await w.press("Go back to the previous version");
    await w.toast("The previous version is live again");
    await w.toast("Put version 2 back");
    await w.see("Version 1 · published", "The preview is newer.");
    await w.press("Open the published app");
    await w.see("linden-hair.slop.tech", "Fresh cut, no waiting");
    await w.press("Close");
    w.at("a visitor sees the published app, with a way to report it");
    await w.demo("open-published");
    await w.route("shared/app?live=1");
    await w.see("Linden Hair", "linden-hair.slop.tech", "Fresh cut, no waiting", "Report this page");
    await w.gone("Sign in");
  }],

  ["Update the app after a design change", "project/design", async (w) => {
    w.at("change the design by chat");
    await openProject(w, "Pocket Plants");
    await w.expect('.pbar [data-act="app-open"]', "the primary button is not Open app while everything is in step");
    w.at("a send that fails says why, and the message waits in the box");
    await w.demo("fail-send");
    await say(w, "Show what people say about us");
    await w.wait(4);
    await w.see("couldn't reach the design helper", "ready to send again", "0.3333333 points used", "124.66 points left");
    await w.count(".msg.failed .btn", 0);
    await w.value("#chat-input", "Show what people say about us");
    await w.press("Send");
    await w.wait(4);
    await w.see("Added what people say to the home screen and the story 'Trust the place'.", "124.33 points left");
    await w.side("canvas");
    await w.expect('.strip-item:first-child[aria-current="true"]', "the canvas did not show the changed screen");
    await w.count(".canvas .proto .x-flash", 1);
    await w.see("Done in a minute, and they remembered us next time.");
    w.at("Update app, with a dot");
    await w.expect('.pbar [data-act="app-update"] .dot', "the primary button is not Update app with a dot");
    await w.tab("app");
    await w.see("The design has changed since.");
    await w.text('.ap-track [data-act="app-update"]', /^Update app · Est\. [\d.]+ points$/);
    await w.tap('.ap-track [data-act="app-update"]');
    w.at("the build names only what changed");
    await w.see("Updating your app");
    await w.wait(1);
    await w.see("Reading your stories", "Planning 'Trust the place'");
    await w.until("Building the home screen");
    await w.gone("Building the order screen", "Building the done screen", "Setting up sign-in for your app's users");
    await w.until("Checking that every step of 'Trust the place' works");
    await w.until("The preview is newer.");
    w.at("the preview is new and Publish shows a dot");
    await w.see("Version 4 · built", "Version 3 · published");
    await buildMeter(w, 74600000);
    await w.tab("design");
    await w.expect('.pbar [data-act="app-publish"] .dot', "the primary button is not Publish with a dot");
    await w.tap('.pbar [data-act="app-publish"]');
    await w.toast("Published at pocketplants.example");
    await w.tab("app");
    await w.see("Version 4 · published");
    await w.gone("The preview is newer.");
    await w.tab("design");
    await w.expect('.pbar [data-act="app-open"]', "the primary button did not return to Open app");
    w.at("taken down, the takedown is the one status");
    await w.page.evaluate(() => { VC.model.takeDown("pr-plants", "app", "pretends to be another person or business"); VC.render(); });
    await w.tab("app");
    await w.see("Taken down", "Paused while the app is taken down");
    await w.gone("Go back to the previous version", "Stop publishing");
  }],

  ["Connect or buy a domain", "project/design", async (w) => {
    w.at("open Domain");
    await openProject(w, "Linden Hair");
    await w.tab("app");
    await w.tap('.ap-track [data-act="app-publish"]');
    await w.press("Add a domain");
    await w.route("project/app/domain");
    w.at("search, see the price, pay");
    await w.fill("#app-domain-q", "lindenhair");
    await w.see("lindenhair.com", "$12 a year", "lindenhair.app", "$16 a year", "It is registered in your name, and you can move it elsewhere at any time.");
    await w.press("Buy lindenhair.com for $12 a year");
    await w.route("checkout?for=domain&name=lindenhair.com");
    await w.see("lindenhair.com", "$12", "a year", "Renews at cost price on this day each year.");
    await w.press("Pay $12");
    await w.route("project/app/domain");
    await w.toast("lindenhair.com is yours. Setting it up now");
    w.at("Setting up, then Active");
    await w.see("Setting up", "lindenhair.com", "There is nothing to add");
    await w.wait(5);
    await w.see("Active", "Your app answers here, and linden-hair.slop.tech sends visitors here.", "Renew every year · $12", "Move it to another company");
    await w.tap(".ap-back");
    await w.route("project/app");
    await w.text('.ap-track [data-act="app-open"][data-which="live"].link', "lindenhair.com");
    await w.press("Stop publishing");
    await w.see("Publishing opens it to anyone at lindenhair.com");
    await w.tap("#toasts .toast-act");
    w.at("or connect one I own");
    await w.press("Manage the domain");
    await w.press("Stop using this domain");
    await w.see("lindenhair.com stays yours");
    await w.press("Stop using it");
    await w.see("Disconnecting");
    await w.wait(4);
    await w.see("Yours already", "lindenhair.com", "Find a new one", "Use one I own", "Renew every year · $12", "Move it to another company");
    await w.tap("#app-domain-renew-lindenhair-com");
    await w.toast("lindenhair.com won't renew");
    await w.tap('[data-path="ui.app.way"][data-value="own"]');
    await w.fill("#app-domain-own", "not a domain");
    await w.press("Connect");
    await w.see("That doesn't look like a domain.");
    await w.fill("#app-domain-own", "www.lindenhair.example");
    await w.press("Connect");
    await w.see("Setting up", "Add this one record where you bought www.lindenhair.example.", "CNAME", "www", "linden-hair.slop.tech", "Copy value", "Copy the steps to send someone", "Where do I add it?");
    await w.wait(9);
    await w.see("Active", "Your app answers here");
  }],

  ["Work with a team", "projects", async (w) => {
    w.at("People, from the account menu");
    await w.account("People");
    await w.route("people");
    await w.see("A team is a group of people you share a project with all at once. Adding people is always free.");
    await w.press("New team");
    await w.fill("#team-name", "Regulars");
    await w.press("Make team");
    await w.toast("Made Regulars. Add people by email");
    await w.fill("#add-t-regulars", "tom@harbourtable.example");
    await w.press("Add to Regulars");
    await w.toast("Added Tom Okafor to Regulars");
    await w.fill("#add-t-regulars", "new@friend.example");
    await w.press("Add to Regulars");
    await w.toast("Invited new@friend.example to Regulars");
    await w.text('section[aria-label="Regulars"]', /3 people/);
    w.at("the account menu says what the team switch does");
    await w.tap('[data-act="menu"][data-id="account"]');
    await w.see("Mara Lind", "Show the projects of", "Just me", "Regulars");
    await w.page.keyboard.press("Escape");
    w.at("share a project with the team");
    await openProject(w, "Linden Hair");
    await w.press("Share");
    await w.tap('.share-access [data-value="invite"]');
    await w.press("Add Regulars");
    await w.toast("Shared with Regulars");
    await w.expect('select[aria-label="What Regulars can do"]', "the team has no role in the Share dialog");
    await w.value('select[aria-label="What Regulars can do"]', "view");
    w.at("invite someone as Can edit who has no paid plan");
    await w.fill("#share-email", "priya@studiofriday.example");
    await w.tap('[data-path="ui.share.role"][data-value="edit"]');
    await w.press("Invite");
    await w.toast("Invited Priya Raman");
    await w.see("Views and comments until they choose a paid plan");
    await w.press("Done");
    w.at("she views and comments, and sees what a plan adds");
    await w.demo("open-invited");
    await w.route("shared/design");
    await w.see("Linden Hair", "You can view and comment. With a paid plan you can edit this design too.", "See plans");
    await w.tap('[aria-label="Back to Projects"]');
    await w.tap('.ptabs a[href="#projects/shared"]');
    await w.route("projects/shared");
    await w.text(card("Linden Hair"), /Mara Lind · Can edit on a paid plan/);
    w.at("a team member finds it under Shared with me");
    await w.account("Sign out");
    await w.tap('.public-nav [data-go="signin"]');
    await w.fill("#signin-email", "tom@harbourtable.example");
    await w.press("Email me a link");
    await w.see("Check your email", "tom@harbourtable.example");
    await w.demo("email");
    await w.route("projects");
    await w.see("33.33 points left");
    await w.tap('.ptabs a[href="#projects/shared"]');
    await w.text(card("Linden Hair"), /Mara Lind · Can view/);
    await w.tap(card("Linden Hair"));
    await w.route("shared/design");
    await w.see("Design shared by Mara Lind");
  }],

  ["Turn on Advanced mode", "settings", async (w) => {
    w.at("nothing technical before");
    await openProject(w, "Pocket Plants");
    await w.tab("stories");
    await w.gone("Rules", "Proved");
    await w.tab("app");
    await w.gone("Technical detail");
    w.at("switch it on in Settings");
    await w.account("Settings");
    await w.route("settings");
    await w.see("Advanced mode", "Most people never need it.");
    await w.tap("#advanced-switch");
    await w.toast("Advanced mode is on. Stories and App now show more");
    w.at("Stories shows rules, their state and the formal model");
    await openProject(w, "Pocket Plants");
    await w.tab("stories");
    await w.see("Rules", "Every step of 'Place an order' can be reached in order", "Proved", "Tested");
    await w.tap(".st-rules summary");
    await w.see("module PlaceAnOrder", "var step: int");
    w.at("App shows technical detail and the code download");
    await w.tab("app");
    await w.tap('[data-disclosure="app-technical"] > summary');
    await w.see("Technical detail", "Version", "Rules", "proved", "Download app code");
    await w.press("Download app code");
    await w.toast("Downloading pocket-plants.zip");
    w.at("switch it off and it is all gone");
    await w.account("Settings");
    await w.tap("#advanced-switch");
    await w.toast("Advanced mode is off");
    await openProject(w, "Pocket Plants");
    await w.tab("stories");
    await w.gone("Rules", "Proved", "module PlaceAnOrder");
    await w.tab("app");
    await w.gone("Technical detail", "Download app code");
    w.at("a passkey added in Settings signs in");
    await w.account("Settings");
    await w.press("Add a passkey");
    await w.account("Sign out");
    await w.route("home");
    await w.tap('.public-nav [data-go="signin"]');
    await w.press("Sign in with a passkey");
    await w.route("projects");
    await w.toast("Signed in as mara@harbourtable.example");
  }],

  ["Reserve messages, cancel queued work and settle stopped usage", "project/design", async (w) => {
    w.at("reserve two messages without charging either estimate");
    await say(w, "Make it dark");
    await say(w, "Show what people say about us");
    await w.see("124.33 points left", "Runs after the current change");
    await w.press("Cancel");
    await w.toast("Taken back. 0 points used.");
    await w.see("124.66 points left");
    w.at("stopping the active message charges only its provider receipt");
    await w.press("Stop");
    await w.toast("Stopped. 0.1666667 points used; unused points released.");
    await w.see("124.83 points left", "Generation stopped. Your message is kept.");
    await w.reload();
    await w.side("chat");
    await w.see("124.83 points left", "0.1666667 points used");
    await w.value("#chat-input", "Show what people say about us");
  }],

  ["High estimates release the difference from actual provider usage", "project/design", async (w) => {
    await w.side("chat");
    await w.tap('[data-act="menu"][data-id="size-chat"]');
    await w.count('.size-menu [role="menuitemradio"]', 2);
    await w.tap('.size-menu [data-value="high"]');
    await w.fill("#chat-input", "Make it dark");
    await w.press("Send · Est. 1 points");
    await w.see("124 points left");
    await w.wait(4);
    await w.see("124.66 points left", "0.3333333 points used");
    await w.account("Plan and billing");
    await w.see("Builder", "Next renewal: 125 points", "124.66 points in your retained prior balance", "$25");
    const settled = await w.page.evaluate(() => ({ units: VC.state.me.plan.units, held: VC.model.creditsHeld() }));
    if (settled.units !== 74_800_000 || settled.held !== 0) throw new Error("High estimate did not settle at the provider cost and release the unused reservation");
  }],

  ["Stopped and failed builds keep actual charges and release reservations", "project/app", async (w) => {
    await w.side("canvas");
    await w.tap('[data-act="app-create"]');
    await w.tap('.dialog button[type="submit"]');
    await w.wait(1);
    const charged = await w.page.evaluate(() => VC.project().build.chargedUnits);
    if (charged !== 800720) throw new Error("First build interval must charge four generation attempts and 20 seconds of compute");
    await w.press("Stop");
    await w.see("Work already done uses points.");
    await w.press("Stop", w.dialog());
    await w.toast("Stopped. 1.3345333 points used; unused points released.");
    await w.see("123.66 points left");
    await w.tap('[data-act="app-create"]');
    await w.tap('.dialog button[type="submit"]');
    await w.demo("fail-build");
    await w.demo("finish-build");
    await w.see("Something went wrong.", "Usage before the failure was charged", "unused points released");
    const receipt = await w.page.evaluate(() => ({ ...VC.project().build, balance: VC.state.me.plan.units, held: VC.model.creditsHeld() }));
    if (receipt.held !== 0 || receipt.chargedUnits !== receipt.buyerCostMicro * 5 + Math.ceil(receipt.computeCostMicro * 3.6) || receipt.balance !== 75000000 - charged - receipt.chargedUnits) throw new Error("Failed build usage or reservation is incorrect");
    await w.wait(3);
    if (await w.page.evaluate(() => VC.state.me.plan.units) !== receipt.balance) throw new Error("Failed build was charged twice");
  }],

  ["Paid work stops at an empty wallet or the build estimate", "project/app", async (w) => {
    await w.side("canvas");
    await w.demo("last-call");
    await w.expect('[data-act="app-create"][disabled]', "Build starts without enough credits for its estimate");
    await w.page.evaluate(() => { VC.state.me.plan.units = 75000000; VC.render(); });
    await w.tap('[data-act="app-create"]');
    await w.tap('.dialog button[type="submit"]');
    await w.wait(1);
    await w.demo("no-calls");
    await w.wait(1);
    await w.see("Paid work stopped at the point balance or build estimate.", "0 points left");
    if (await w.page.evaluate(() => VC.state.me.plan.units) !== 0) throw new Error("Build overdrew an empty wallet");
    await w.page.evaluate(() => { VC.state.me.plan.units = 75000000; VC.render(); });
    await w.press("Try again");
    await w.wait(1);
    await w.page.evaluate(() => { VC.project().build.units = VC.project().build.chargedUnits; });
    const balance = await w.page.evaluate(() => VC.state.me.plan.units);
    await w.wait(1);
    await w.see("Paid work stopped at the point balance or build estimate.");
    if (await w.page.evaluate(() => VC.state.me.plan.units) !== balance) throw new Error("Build exceeded its reserved estimate");
  }],

  // spec/billing/index.md, "A larger plan changes access at once, and credits arrive only after payment"
  ["Approve a workspace upgrade and schedule a smaller plan", "billing", async (w) => {
    await w.press("Change plan");
    await w.page.locator("#plan-points").selectOption("200");
    await w.press("Choose Pro");
    const quote = await w.page.evaluate(() => structuredClone(VC.state.ui.account.quote));
    const balance = await w.page.evaluate(() => VC.state.me.plan.units);
    await w.press("Move to $50");
    await w.press("Not now");
    if (await w.page.evaluate(() => VC.state.me.plan.id) !== "builder") throw new Error("Dismissed approval changed the plan");
    await w.press("Move to $50");
    await w.press("Add passkey and approve");
    await w.route("billing");
    const changed = await w.page.evaluate(() => ({ id: VC.state.me.plan.id, balance: VC.state.me.plan.units, lot: VC.state.me.plan.lots[0], receipt: VC.state.me.plan.receipts[0] }));
    if (changed.id !== "pro-200-month" || changed.balance !== balance || changed.lot.units !== quote.units || changed.receipt.cents !== quote.cents) throw new Error("Approval did not preserve the quote and prior balance");
    await w.reload();
    await w.press("Change plan");
    await w.page.locator("#plan-points").selectOption("100");
    await w.press("Choose Pro");
    await w.press("Move to $25");
    await w.press("Approve with passkey");
    await w.route("billing");
    if (await w.page.evaluate(() => VC.state.me.plan.next) !== "pro-100-month") throw new Error("Smaller offer did not wait for renewal");
    await w.press("Keep my plan");
    if (await w.page.evaluate(() => VC.state.me.plan.next) !== null) throw new Error("Keep plan did not clear the scheduled change");
    await w.press("Change plan");
    await w.page.locator("#plan-points").selectOption("100");
    await w.press("Choose Business");
    await w.press("Move to $50");
    await w.press("Approve with passkey");
    await w.route("billing");
    const lower = await w.page.evaluate(() => structuredClone(VC.state.me.plan));
    if (lower.id !== "pro-200-month" || lower.next !== "business-100-month" || lower.receipts[0].cents !== quote.cents) throw new Error("An equal-price switch reduced the monthly allowance before renewal");
  }],

  ["Old call sessions migrate once without changing the design", "project/design", async (w) => {
    await w.page.evaluate(() => {
      const state = VC.state;
      delete state.creditVersion;
      state.people[0].plan.id = "p20";
      state.people[0].plan.next = "p20";
      state.people[0].plan.quarters = 848;
      delete state.people[0].plan.units;
      state.ui.size = "large";
    });
    await w.reload();
    await w.see("88.33 points left", "Harbour Table");
    await w.side("chat");
    await w.see("High", "0.3333333 points used");
    await w.reload();
    await w.side("chat");
    await w.see("88.33 points left", "High");
    const stored = await w.page.evaluate(() => ({ id: VC.state.me.plan.id, next: VC.state.me.plan.next, units: VC.state.me.plan.units }));
    if (stored.id !== "builder" || stored.next !== "builder" || stored.units !== 53000000) throw new Error("Legacy credits or plan IDs did not migrate exactly once");
  }],


  // spec/billing/index.md, "A paid plan adds 50 points through the existing Stripe checkout"
  ["Top up points without changing the subscription", "billing", async (w) => {
    await w.press("Add 50 points · $15");
    await w.route("checkout?for=credits");
    await w.see("50 points", "one time", "Valid for 12 months");
    await w.demo("pay-decline");
    await w.press("Pay $15");
    await w.see("Your card was declined");
    if (await w.page.evaluate(() => VC.state.me.plan.units !== 75000000 || (VC.state.me.plan.lots || []).length > 0)) throw new Error("Declined payment granted points");
    await w.press("Pay $15");
    await w.route("billing");
    await w.toast("Added 50 points");
    await w.see("175", "Builder", "50-point top-up", "$15");
    await w.reload();
    const plan = await w.page.evaluate(() => VC.state.me.plan);
    if (plan.id !== "builder" || plan.units !== 75000000 || plan.lots[0].units !== 30000000) throw new Error("Top-up changed the existing subscription or balance");
  }],

  // spec/billing/index.md, "Paid points roll over until their original expiry and lock when the plan lapses"; spec/identity/index.md, "Story: Sign in and stay signed in"
  ["Annual workspace approval, monthly releases, suspension and resume", "billing", async (w) => {
    await w.demo("new-person");
    await w.account("Plan and billing");
    await w.press("Change plan");
    await w.page.locator("#plan-cadence").selectOption("year");
    await w.press("Choose Business");
    await w.press("Pay $500");
    await w.press("Not now");
    if (await w.page.evaluate(() => VC.state.me.plan.id) !== "free") throw new Error("Dismissed approval charged the account");
    await w.press("Pay $500");
    await w.press("Add passkey and approve");
    await w.account("Plan and billing");
    const initial = await w.page.evaluate(() => structuredClone(VC.state.me.plan));
    if (initial.id !== "business-100-year" || initial.receipts[0].cents !== 50000 || initial.lots.length !== 12 || initial.lots.some((lot) => lot.units !== 60000000) || new Set(initial.lots.map((lot) => lot.expiresAt)).size !== 1) throw new Error("Annual plan did not buy twelve monthly allocations");
    const released = await w.page.evaluate(() => VC.model.creditsLeft());
    await w.demo("next-cycle");
    if (Math.abs(await w.page.evaluate(() => VC.model.creditsLeft()) - released - 100) > 0.01) throw new Error("Next monthly release is missing");
    await w.press("Add 50 points · $30");
    await w.press("Pay $30");
    await w.press("Cancel plan");
    await w.press("Cancel plan");
    for (let i = 0; i < 11; i += 1) await w.demo("next-cycle");
    const stopped = await w.page.evaluate(() => ({ id: VC.state.me.plan.id, points: VC.model.creditsLeft(), lots: VC.model.pointLots() }));
    if (stopped.id !== "free" || stopped.points !== 33.33 || stopped.lots.length !== 13) throw new Error("Unexpired paid points were lost or remain spendable after cancellation");
    await w.press("Resume a plan");
    await w.page.locator("#plan-cadence").selectOption("month");
    await w.press("Choose Pro");
    await w.press("Pay $25");
    await w.press("Approve with passkey");
    await w.account("Plan and billing");
    const resumed = await w.page.evaluate(() => structuredClone(VC.state.me.plan));
    if (resumed.lots[0].expiresAt !== initial.lots[0].expiresAt || resumed.id !== "pro-100-month") throw new Error("Resubscription changed original expiry");
    await w.demo("next-cycle");
    const remaining = await w.page.evaluate(() => VC.model.pointLots());
    if (remaining.some((lot) => lot.expiresAt === initial.lots[0].expiresAt)) throw new Error("Expired annual points remained available");
    await w.press("Change plan");
    await w.page.locator("#plan-points").selectOption("400");
    await w.page.locator("#plan-cadence").selectOption("year");
    await w.press("Choose Pro");
    await w.press("Move to $1000");
    await w.press("Approve with passkey");
    await w.route("billing");
    const yearly = await w.page.evaluate(() => structuredClone(VC.state.me.plan));
    const releases = yearly.lots.slice(-12);
    if (yearly.id !== "pro-400-year" || yearly.startsAt !== yearly.now || yearly.receipts[0].cents !== 100000 || releases.some((lot) => lot.units !== 240000000) || new Set(releases.map((lot) => lot.releasesAt)).size !== 12) throw new Error("Switching to annual billing did not start twelve new monthly releases at approval");
    if (yearly.lots.at(-13).expiresAt !== remaining.at(-1).expiresAt) throw new Error("Switching to annual billing changed the prior monthly expiry");
    await w.press("Change plan");
    await w.page.locator("#plan-points").selectOption("3000");
    await w.page.locator("#plan-cadence").selectOption("month");
    await w.press("Choose Business");
    await w.press("Move to $1410");
    await w.press("Approve with passkey");
    await w.route("billing");
    await w.see("3,000 points on");
    const scheduled = await w.page.evaluate(() => structuredClone(VC.state.me.plan));
    if (scheduled.id !== yearly.id || scheduled.next !== "business-3000-month" || scheduled.receipts.length !== yearly.receipts.length || scheduled.lots.length !== yearly.lots.length) throw new Error("Shortening the billing interval charged or switched before renewal");
    for (let i = 0; i < 12; i += 1) await w.demo("next-cycle");
    const renewed = await w.page.evaluate(() => structuredClone(VC.state.me.plan));
    if (renewed.id !== scheduled.next || renewed.startsAt !== yearly.endsAt || renewed.receipts[0].cents !== 141000 || renewed.lots.at(-1).units !== 1800000000) throw new Error("Monthly billing did not start with the promised points at annual renewal");
  }],

  // spec/identity/index.md, "Story: Sign in and stay signed in"; spec/web/index.md, "Story: Choose a plan and know what is left"
  ["Chosen offer survives cancelled passkey sign-in", "pricing", async (w) => {
    await w.account("Settings");
    await w.press("Add a passkey");
    await w.page.evaluate(() => { VC.model.signOut(); VC.go("pricing"); VC.render(); });
    await w.page.locator("#plan-points").selectOption("200");
    await w.page.locator("#plan-cadence").selectOption("year");
    await w.press("Choose Business");
    await w.demo("cancel-passkey");
    await w.press("Sign in with a passkey");
    if (await w.page.evaluate(() => VC.state.signedIn || VC.state.ui.wantPlan !== "business-200-year")) throw new Error("Cancelled sign-in lost the chosen offer or signed in");
    await w.press("Sign in with a passkey");
    await w.route("pricing?plan=business-200-year");
    await w.value("#plan-points", "200");
    await w.value("#plan-cadence", "year");
    await w.page.locator("#plan-cadence").selectOption("month");
    await w.gone("Continue to Stripe");
    await w.page.locator("#plan-cadence").selectOption("year");
    await w.press("Continue to Stripe");
    await w.route("portal?plan=business-200-year");
    if (await w.page.evaluate(() => VC.state.me.plan.id) !== "builder") throw new Error("Signing in changed the plan before approval");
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
    page.on("popup", (p) => p.close().catch(() => {}));
    await page.clock.install({ time: new Date("2026-12-02T08:59:00") });
    await page.clock.pauseAt(new Date("2026-12-02T09:00:00"));
    await page.goto(`${page0}#${start}`);
    const w = walker(page);
    try {
      await walk(w);
      if (errors.length) throw new Error(errors[0]);
    } catch (e) {
      misses.push(`${width} px${w.step() ? `, ${w.step()}` : ""}: ${e.message.split("\n")[0]}`);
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
