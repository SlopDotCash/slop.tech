import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const root = import.meta.dirname;
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => (args.includes(name) ? args[args.indexOf(name) + 1] : fallback);
const from = option("--from", root);
const out = option("--out", join(from, ".shots"));

const SETUPS = {
  out: () => { VC.model.signOut(); },
  advanced: () => { VC.model.setAdvanced(true); },
  free: () => { VC.demos.find((d) => d.name === "new-person").run(VC.state); },
  preview: () => { VC.model.openProject("pr-linden"); },
  paying: () => { VC.model.openProject("pr-linden"); VC.model.startDomainCheckout(VC.project(), "lindenhair.app"); },
  live: () => { VC.model.openProject("pr-plants"); },
  visitor: () => { VC.model.openProject("pr-plants"); VC.model.signOut(); },
  building: () => { VC.model.startBuild("pr-harbour", { name: "harbour-table" }); },
  freeapp: () => { VC.demos.find((d) => d.name === "new-person").run(VC.state); VC.model.applyTurn(VC.model.createProject({ name: "Still Water Yoga" }).id, { text: "A page to book yoga classes" }); },
  paused: () => { VC.model.suspend("u-mara", "a payment was reversed"); },
  passkey: () => { VC.model.setPasskey(true); VC.model.signOut(); },
  annual: () => { VC.demos.find((d) => d.name === "new-person").run(VC.state); VC.model.choosePlan("pro-100-year"); },
  rollover: () => { VC.demos.find((d) => d.name === "new-person").run(VC.state); VC.model.choosePlan("pro-100-month"); VC.model.nextCycle(); },
  frozen: () => { VC.demos.find((d) => d.name === "new-person").run(VC.state); VC.model.choosePlan("pro-100-month"); VC.model.cancelPlan(); VC.model.nextCycle(); },
  approval: () => { VC.state.ui.account = { quote: VC.model.planQuote("pro-200-month"), approval: { action: "move", data: { plan: "pro-200-month" }, quote: VC.model.planQuote("pro-200-month") } }; },
  kept: () => { VC.model.openProject("pr-linden"); VC.model.me().domains.push({ name: "lindenhair.com", cents: 1200, renews: "2 December 2027", autoRenew: true }); },
  down: () => { VC.model.openProject("pr-plants"); VC.model.takeDown("pr-plants", "app", "pretends to be another person or business"); VC.model.takeDown("pr-plants", "preview", "pretends to be another person or business"); },
};
const ROUTES = [
  "out:home", "out:pricing", "pricing", "out:signin", "passkey:signin", "out:signin?with=google", "out:signin?invite=inv-tom", "out:privacy", "out:shared/design", "out:shared/app", "home",
  "projects", "projects/shared", "projects/deleted", "free:projects", "projects?dialog=new-project", "paused:projects",
  "project/design", "project/stories", "project/app", "project/app/domain", "project/history", "project/design?dialog=share", "freeapp:project/design",
  "advanced:project/stories", "advanced:project/app", "building:project/app", "preview:project/app", "live:project/app", "live:project/app/domain", "freeapp:project/app",
  "preview:project/app/domain", "kept:project/app/domain", "down:project/app", "down:project/app?dialog=share", "live:shared/app", "visitor:shared/app?live=1", "out:shared/zzz", "building:projects",
  "billing", "annual:billing", "rollover:billing", "frozen:billing", "approval:portal?plan=pro-200-month&dialog=approve-plan", "people", "settings", "help", "checkout?for=plan&plan=pro-100-month", "paying:project/app/domain", "paying:checkout?for=domain&name=lindenhair.app", "portal", "portal?plan=business-100-month",
  "staff", "staff/person?id=u-mara", "staff/project?id=pr-plants", "staff/record?id=tr_pr-harbour_r3", "staff/cost", "staff/builds", "staff/reports", "staff/names", "staff/log",
];
const named = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--out" && args[i - 1] !== "--from");
const routes = named.length ? named : ROUTES;
const sizes = flag("--phone") ? [["phone", 400, 800]] : flag("--desktop") ? [["desktop", 1360, 850]] : [["desktop", 1360, 850], ["phone", 400, 800]];
const themes = flag("--dark") ? ["dark"] : flag("--light") ? ["light"] : ["light", "dark"];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const context = await browser.newContext();
const results = [];
for (const entry of routes) {
  const [setup, route] = /^[a-z]+:/.test(entry) ? [entry.slice(0, entry.indexOf(":")), entry.slice(entry.indexOf(":") + 1)] : [null, entry];
  for (const [size, width, height] of sizes) {
    for (const theme of themes) {
      const page = await context.newPage();
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: theme });
      const errors = [];
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(`${pathToFileURL(join(from, "index.html"))}#${setup ? "home" : route}`);
      if (setup && !SETUPS[setup]) errors.push(`no setup "${setup}"`);
      if (setup && SETUPS[setup]) {
        await page.evaluate(SETUPS[setup]);
        await page.evaluate((to) => { VC.go(to); VC.render(); }, route);
      }
      await page.waitForTimeout(250);
      const landed = (await page.evaluate(() => location.hash)).slice(1);
      if (landed !== route) errors.push(`#${route} landed on #${landed}`);
      const shifted = await page.evaluate(() => { const bar = document.querySelector(".topbar"); return bar && (document.scrollingElement.scrollTop || Math.round(bar.getBoundingClientRect().top)); });
      if (shifted) errors.push(`the page scrolled the top bar away by ${shifted}px`);
      const overflow = await page.evaluate(() => {
        const wide = [...document.querySelectorAll("#app *")].filter((el) => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.right <= innerWidth + 1) return false;
          for (let p = el.parentElement; p; p = p.parentElement) {
            const o = getComputedStyle(p).overflowX;
            if (o === "auto" || o === "scroll" || o === "hidden") return false;
          }
          return true;
        });
        return { page: document.documentElement.scrollWidth - innerWidth, elements: wide.slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${el.className}`.slice(0, 80)) };
      });
      const file = join(out, `${entry.replace(/[/?=&:]/g, "_")}-${size}-${theme}.png`);
      await page.screenshot({ path: file });
      results.push({ entry, size, theme, errors, overflow, file });
      await page.close();
    }
  }
}
await context.close();
await browser.close();
const bad = (r) => r.errors.length || r.overflow.page > 0 || r.overflow.elements.length;
for (const r of results) {
  process.stdout.write(`${bad(r) ? "✗" : "✓"} ${r.entry} ${r.size} ${r.theme}${r.errors.length ? ` errors: ${r.errors.join(" | ")}` : ""}${r.overflow.page > 0 ? ` page overflows by ${r.overflow.page}px` : ""}${r.overflow.elements.length ? ` wider than the screen: ${r.overflow.elements.join(", ")}` : ""} ${r.file}\n`);
}
process.stdout.write(`${results.filter((r) => !bad(r)).length} of ${results.length} pass\n`);
process.exitCode = results.some(bad) ? 1 : 0;
