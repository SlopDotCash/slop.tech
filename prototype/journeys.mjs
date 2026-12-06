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
  const account = async (name) => { await tap('[data-act="menu"][data-id="account"]'); await tap(`.menu-pop button:has-text("${name}")`); };
  const demo = async (name) => {
    await page.locator("[data-demo-toggle]").click();
    const item = page.locator(`[data-demo="${name}"]`);
    if (!(await item.count())) throw new Error(`the Demo tray has no "${name}"`);
    await item.click();
    await settle();
  };
  return { at, see, gone, toast, press, tap, route, fill, value, text, count, wait, until, settle, dialog, popover, side, tab, account, visible, expect, demo, page, step: () => step };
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

const JOURNEYS = [
  ["First design from the home prompt", "projects", async (w) => {
    w.at("signed out on Home");
    await w.account("Sign out");
    await w.route("home");
    await w.see("What do you want to make?", "10 free messages a month. No card.");
    await w.press("Start");
    await w.route("home");
    await w.fill("#home-prompt", "A booking page for my hair salon, Linden Lane");
    await w.press("Start");
    w.at("sign up with the prompt kept");
    await w.route("signin");
    await w.see("Sign in to make it", "A booking page for my hair salon, Linden Lane");
    await w.press("Continue with Google");
    await w.see("Choose an account");
    await w.tap('[data-act="signin-as"][data-email="ada@example.com"]');
    w.at("the project opens on Design");
    await w.route("project/design");
    await w.see("Hair Salon");
    await w.expect('.canvas-wait[aria-busy="true"]', "no placeholder shapes while the first screens are made");
    await w.wait(4);
    await w.text(".canvas .proto h1", "Fresh cut, no waiting");
    await w.count(".strip-item", 3);
    await w.see("9 calls left");
    w.at("the prompt is in the chat and is not asked for again");
    await w.side("chat");
    await w.see("A booking page for my hair salon, Linden Lane", "Made the home screen, the booking screen and the done screen, with the stories 'Book an appointment' and 'See what's on offer'.", "1 call");
    await w.value("#chat-input", "");
    w.at("the stories came with the screens, as one version");
    await w.tab("stories");
    await w.see("Book an appointment", "As a client, I want to book an appointment, so that I don't have to phone.", "See what's on offer");
    await projectMenu(w, "Version history");
    await w.route("project/history");
    await w.count(".hist-row", 2);
    await w.see("Made the first screens and stories", "You started the project");
  }],

  ["Comment on elements and send", "project/design", async (w) => {
    w.at("comment on the Book button");
    await w.see("212 calls left");
    await commentMode(w);
    await w.see("Pick any part of the design to comment on it or change it");
    await w.tap(el("book"));
    await w.see("Comment", "Edit text", "Delete", "Book a table", "Step 1: Open the booking page");
    await w.tap('.popover [data-view="note"]');
    await w.fill("#design-note", "Make this stand out");
    await w.press("Add comment", w.popover());
    await w.expect(`${el("book")}.x-note`, "the Book button carries no comment marker");
    await w.side("chat");
    await w.count(".chat-chips > li", 1);
    await w.see("Book a table button", "Make this stand out");
    w.at("comment on a second element");
    await comment(w, "h-title", "Say Dinner on the quay");
    await w.side("chat");
    await w.count(".chat-chips > li", 2);
    await w.see("212 calls left");
    w.at("one Send carries both");
    await w.press("Send");
    await w.count(".chat-chips > li", 0);
    await w.count(".msg.ask:last-of-type .chip, .msg-chips .chip", 2);
    await w.wait(6);
    await w.see("Made the Book a table button stand out. Changed the heading \"Dinner by the harbour\" to say \"Dinner on the quay\".", "211 calls left");
    w.at("both comments are done, in one version");
    await w.side("canvas");
    await w.count(".canvas .proto .x-note", 0);
    await w.expect(`${el("book")}.a-loud`, "the Book button does not stand out");
    await w.text(el("h-title"), "Dinner on the quay");
    await projectMenu(w, "Version history");
    await w.count(".hist-row", 7);
    await w.text(".hist-row >> nth=0", "Changed the Book a table button and 1 more");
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
    await w.see("212 calls left");
    w.at("delete the Sign up button");
    await w.tap(el("signup"));
    await w.see("Become a regular", "Step 1: Create an account", "Also removes the step 'Create an account'");
    await w.tap('.popover [data-act="design-delete"]');
    await w.toast("Removed the Sign up button and the step 'Create an account'");
    await w.toast("Undo");
    await w.count(el("signup"), 0);
    w.at("Stories shows the step gone");
    await w.tab("stories");
    await w.see("Become a regular", "Give my email");
    await w.gone("Create an account");
    w.at("Undo brings back the button and the step");
    await w.tap("#toasts .toast-act");
    await w.see("Create an account");
    await w.tab("design");
    await w.count(el("signup"), 1);
    await w.see("212 calls left");
  }],

  ["Edit a story and the design follows", "project/stories", async (w) => {
    w.at("add a step to Book a table");
    await w.side("canvas");
    await w.press("Edit Book a table");
    await w.visible("#st-step-sp-date").press("Enter");
    await w.settle();
    await w.fill("#st-step-n1", "Pick a time");
    await w.press("Save and update design · 1 call");
    await w.see("Updating the design", "Pick a time");
    await w.wait(4);
    await w.gone("Updating the design");
    await w.see("211 calls left");
    w.at("the booking screen gains a time picker linked to the step");
    await w.tap('.st-step:has-text("Pick a time")');
    await w.route("project/design");
    await w.expect('.strip-item[data-id="booking"][aria-current="true"]', "the Booking screen is not showing");
    await w.expect('.canvas .proto [data-label="Time"].x-sel', "the time picker is not selected on the booking screen");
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
    await w.see("Design not updated yet", "Not in the design yet", "211 calls left");
    await w.press("Update design · 1 call");
    await w.see("Updating the design");
    await w.wait(4);
    await w.gone("Design not updated yet", "Not in the design yet");
    await w.see("Read about the chef", "210 calls left");
  }],

  ["Undo, redo and version history", "project/design", async (w) => {
    w.at("a change that touches design and stories");
    await commentMode(w);
    await w.tap(el("signup"));
    await w.tap('.popover [data-act="design-delete"]');
    await w.count(el("signup"), 0);
    w.at("Undo takes back both");
    await w.press("Undo");
    await w.toast("Undid: You deleted the Sign up button");
    await w.count(el("signup"), 1);
    await w.tab("stories");
    await w.see("Create an account");
    w.at("Redo returns both");
    await w.press("Redo");
    await w.toast("Redid: You deleted the Sign up button");
    await w.gone("Create an account");
    await w.tab("design");
    await w.count(el("signup"), 0);
    w.at("Version history in plain words");
    await projectMenu(w, "Version history");
    await w.route("project/history");
    await w.see("Version history", "You deleted the Sign up button", "Changed the booking screen", "Added the Menu screen", "Made the first screens and stories");
    await w.count(".hist-row", 7);
    w.at("restore an earlier version");
    await w.tap('.hist-row:has-text("Changed the booking screen")');
    await w.press("Restore this version");
    await w.toast('Restored "Changed the booking screen"');
    await w.count(".hist-row", 8);
    await w.text(".hist-row >> nth=0", 'You restored "Changed the booking screen"');
    await w.press("Done");
    await w.route("project/design");
    await w.text(el("book"), "Reserve");
    await w.count(el("signup"), 1);
    w.at("Undo takes the restore back");
    await w.press("Undo");
    await w.toast('Undid: You restored "Changed the booking screen"');
    await w.text(el("book"), "Book a table");
    await w.count(el("signup"), 0);
    await w.see("212 calls left");
  }],

  ["Keep my projects in order", "projects", async (w) => {
    const id = "pr-corner-bakery";
    w.at("New project");
    await w.press("New project");
    await w.fill("#new-name", "Corner Bakery");
    await w.press("Create project");
    await w.route("project/design");
    await w.see("Corner Bakery");
    await w.tap('[aria-label="Back to Projects"]');
    await w.route("projects");
    await w.text(".pcard >> nth=0", "Corner Bakery");
    w.at("Rename");
    await cardMenu(w, id, "Rename");
    await w.fill("#rename-name", "Corner Bakery Orders");
    await w.press("Rename", w.dialog());
    await w.toast("Renamed to Corner Bakery Orders");
    await w.see("Corner Bakery Orders");
    w.at("Duplicate");
    await cardMenu(w, id, "Duplicate");
    await w.toast("Copy of Corner Bakery Orders is in My projects");
    await w.text(".pcard >> nth=0", "Copy of Corner Bakery Orders");
    w.at("Delete");
    await cardMenu(w, id, "Delete");
    await w.see("Delete Corner Bakery Orders?", "You can bring it back from Deleted for 30 days.");
    await w.press("Delete", w.dialog());
    await w.toast("Deleted Corner Bakery Orders");
    await w.count(`[data-act="open-project"][data-id="${id}"]`, 0);
    w.at("Restore from Deleted");
    await w.tap('.ptabs a[href="#projects/deleted"]');
    await w.route("projects/deleted");
    await w.see("Corner Bakery Orders", "Gone for good in 30 days");
    await w.tap(`[data-act="project-restore"][data-id="${id}"]`);
    await w.toast("Restored Corner Bakery Orders");
    await w.count(`[data-act="project-restore"][data-id="${id}"]`, 0);
    await w.tap("#toasts .toast-act");
    await w.route("project/design");
    await w.see("Corner Bakery Orders");
    await projectMenu(w, "Version history");
    await w.see("You started the project");
  }],

  ["Share the design with a stakeholder who comments", "project/design", async (w) => {
    w.at("Share: anyone with the link");
    await w.press("Share");
    await w.route("project/design?dialog=share");
    await w.see("Share Harbour Table", "Only people I invite", "Anyone with the link", "Viewing and commenting are free.");
    await w.tap('.share-access [data-value="link"]');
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
    await w.see("Your comments", "Confirm booking button", "Make this say Reserve", "Sent to Mara");
    w.at("the owner finds it as a chip and sends");
    await w.demo("back-as-owner");
    await w.route("project/design");
    await w.side("chat");
    await w.count(".chat-chips > li", 1);
    await w.see("Tom on Confirm booking button", "Make this say Reserve");
    await w.press("Send");
    await w.wait(5);
    await w.count(".chat-chips > li", 0);
    await w.see('Changed the Confirm booking button to say "Reserve".', "211 calls left");
    await w.side("canvas");
    await w.tap('.strip-item[data-id="booking"]');
    await w.text(el("b-confirm"), "Reserve");
  }],

  ["Run out of free calls and choose a plan", "project/design", async (w) => {
    w.at("a new person on Free");
    await w.demo("new-person");
    await w.route("projects");
    await w.see("10 calls left", "What do you want to make?");
    await w.fill("#start-prompt", "A booking page for my yoga studio");
    await w.press("Start");
    await w.route("project/design");
    await w.wait(4);
    await w.see("9 calls left");
    w.at("the tenth message");
    await w.demo("last-call");
    await w.see("1 call left");
    await w.side("chat");
    await w.tap('[data-act="menu"][data-id="size-chat"]');
    await w.see("On paid plans");
    await w.expect('.size-menu [data-value="large"][disabled]', "Large is offered on Free");
    await w.page.keyboard.press("Escape");
    await say(w, "Make it dark");
    await w.wait(4);
    await w.see("Changed the colours to dark on every screen.", "0 calls left");
    w.at("one calm prompt, and everything stays open");
    await w.see("You have used your 10 free calls this month", "Everything you made stays open and shareable, and editing text is still free.", "See plans");
    await w.count(".out-of-calls", 1);
    await w.expect('.chat-compose button[type="submit"][disabled]', "Send is still on with no calls left");
    await w.tab("stories");
    await w.see("Book a class");
    await w.press("Share");
    await w.see("Download a copy", "Only people I invite");
    await w.press("Done");
    w.at("choose the $20 plan and pay");
    await w.side("chat");
    await w.press("See plans");
    await w.route("pricing");
    await w.see("300 calls a month", "Your plan");
    await w.press("Choose $20");
    await w.route("checkout?for=plan&plan=p20");
    await w.see("$20", "a month", "300 calls each month, all four sizes, app builds, publishing and your own domain.", "This page stands in for Stripe's.");
    await w.press("Pay $20");
    w.at("back with 300 calls and all four sizes");
    await w.route("billing");
    await w.toast("You're on the $20 plan, with 300 calls");
    await w.see("$20 a month", "calls left of 300", "300 calls left");
    await w.tap(".topbar .brand");
    await w.tap(card("Yoga Studio"));
    await w.side("chat");
    await w.gone("You have used your 10 free calls this month");
    await w.tap('[data-act="menu"][data-id="size-chat"]');
    await w.gone("On paid plans");
    await w.count(".size-menu [data-value]:not([disabled])", 4);
    await w.tap('.size-menu [data-value="large"]');
    await w.see("Send · 3 calls", "About 100 messages left at this size");
  }],

  ["Create the app and watch it build", "project/app", async (w) => {
    w.at("what Create app does");
    await w.side("canvas");
    await w.see("Make it a real app", "Helpers build a working app from your design and stories, then check that every story works.", "You have 212 calls.", "harbour-table--preview.slop.tech");
    await w.press("Create app · 25 calls");
    w.at("confirm the name");
    await w.see("Its address: harbour-table.slop.tech");
    await w.fill("#app-name", "booking");
    await w.see('"booking" is already taken.', "Use booking-app");
    await w.fill("#app-name", "harbour-table");
    await w.press("Create app · 25 calls", w.dialog());
    w.at("the build in plain words");
    await w.route("project/app");
    await w.see("Creating your app", "Planning", "Building", "Checking", "Preview ready", "Helpers working", "Time so far", "Time left", "212 calls left");
    await w.wait(1);
    await w.see("Reading your stories", "Writing the rules for 'Book a table'");
    await w.text('[data-tick="build-helpers"]', "4");
    await w.text('[data-tick="build-secs"]', "20s");
    await w.text('[data-tick="build-eta"]', /^about \d+ minutes?$/);
    await w.until("Building the booking screen");
    await w.see("Building the home screen", "Setting up sign-in for your app's users");
    await w.until("Checking that a booking cannot overlap");
    await w.see("Checking that every step of 'Book a table' works");
    await w.gone("Traceback", "Error:", "tr_");
    w.at("leave; it keeps building");
    await w.tap('[aria-label="Back to Projects"]');
    await w.route("projects");
    await w.text(card("Harbour Table"), "Building");
    await w.until("Preview ready", card("Harbour Table"));
    w.at("the email leads back to the preview");
    await w.demo("email");
    await w.route("project/app");
    await w.see("harbour-table--preview.slop.tech", "Version 1 · built", "Not published yet", "187 calls left");
    await w.gone("Creating your app");
    await w.expect('.pbar [data-act="app-publish"]', "the primary button is not Publish");
  }],

  ["Preview, publish and go back", "project/design", async (w) => {
    w.at("open the preview at its address");
    await openProject(w, "Linden Hair");
    await w.tab("app");
    await w.see("linden-hair--preview.slop.tech", "Only people you invite", "Not published yet");
    await w.press("Open the preview");
    await w.see("linden-hair--preview.slop.tech", "Fresh cut, no waiting");
    await w.tap(".ap-win .proto [data-to]");
    await w.see("Stylist");
    await w.press("Close");
    w.at("invite a stakeholder to the preview");
    await w.press("Share the preview");
    await w.route("project/app?dialog=share");
    await w.expect('[data-act="share-part"][data-value="app"][aria-pressed="true"]', "Share did not open on App preview");
    await w.expect('.share-access [data-value="off"][aria-pressed="true"]', "the preview is not private to start with");
    await w.fill("#share-email", "tom@harbourtable.example");
    await w.press("Invite");
    await w.toast("Invited Tom Okafor");
    await w.expect('.share-access [data-value="invite"][aria-pressed="true"]', "inviting did not open the preview to invited people only");
    await w.see("Tom Okafor", "tom@harbourtable.example", "https://linden-hair--preview.slop.tech");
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
    await w.see("Version 1 · published", "The preview is newer.");
    await w.press("Open the published app");
    await w.see("linden-hair.slop.tech", "Fresh cut, no waiting");
  }],

  ["Update the app after a design change", "project/design", async (w) => {
    w.at("change the design by chat");
    await openProject(w, "Pocket Plants");
    await w.expect('.pbar [data-act="app-open"]', "the primary button is not Open app while everything is in step");
    await say(w, "Show what people say about us");
    await w.wait(4);
    await w.see("Added what people say to the home screen and the story 'Trust the place'.", "211 calls left");
    w.at("Update app, with a dot");
    await w.expect('.pbar [data-act="app-update"] .dot', "the primary button is not Update app with a dot");
    await w.tab("app");
    await w.see("The design has changed since.");
    await w.text('.ap-track [data-act="app-update"]', "Update app · 5 calls");
    await w.tap('.ap-track [data-act="app-update"]');
    w.at("the build names only what changed");
    await w.see("Updating your app");
    await w.wait(1);
    await w.see("Reading your stories", "Writing the rules for 'Trust the place'");
    await w.until("Building the home screen");
    await w.gone("Building the order screen", "Building the done screen", "Setting up sign-in for your app's users");
    await w.until("Checking that every step of 'Trust the place' works");
    await w.until("The preview is newer.");
    w.at("the preview is new and Publish shows a dot");
    await w.see("Version 4 · built", "Version 3 · published", "206 calls left");
    await w.expect('.pbar [data-act="app-publish"] .dot', "the primary button is not Publish with a dot");
    await w.tap('.pbar [data-act="app-publish"]');
    await w.toast("Published at pocketplants.example");
    await w.see("Version 4 · published");
    await w.gone("The preview is newer.");
    await w.expect('.pbar [data-act="app-open"]', "the primary button did not return to Open app");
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
    w.at("or connect one I own");
    await w.press("Manage the domain");
    await w.press("Stop using this domain");
    await w.see("lindenhair.com stays yours");
    await w.press("Stop using it");
    await w.see("Disconnecting");
    await w.wait(4);
    await w.see("Yours already", "lindenhair.com", "Find a new one", "Use one I own");
    await w.tap('[data-path="ui.app.way"][data-value="own"]');
    await w.fill("#app-domain-own", "not a domain");
    await w.press("Connect");
    await w.see("That doesn't look like a domain.");
    await w.fill("#app-domain-own", "www.lindenhair.example");
    await w.press("Connect");
    await w.see("Setting up", "Add this one record where you bought www.lindenhair.example.", "CNAME", "www", "linden-hair.slop.tech", "Copy value");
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
    w.at("share a project with the team");
    await openProject(w, "Linden Hair");
    await w.press("Share");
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
    await w.see("10 calls left");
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
    await page.clock.install({ time: new Date("2026-12-02T09:00:00") });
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
