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
const ROUTES = ["home", "pricing", "pricing/usage", "signin", "start", "connect", "projects", "chat", "prd", "prd/booking", "design", "build", "review", "ship", "settings", "agents", "usage", "team", "prefs", "admin", "settings/delete"];
const ALIASES = { specs: "prd", runs: "chat", containers: "settings/machines", cache: "settings/machines", repo: "settings/code" };
const named = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--out" && args[i - 1] !== "--from");
const routes = named.length ? named : ROUTES;
const sizes = flag("--phone") ? [["phone", 400, 800]] : flag("--desktop") ? [["desktop", 1360, 850]] : [["desktop", 1360, 850], ["tablet", 820, 1024], ["phone", 400, 800]];
const themes = flag("--dark") ? ["dark"] : flag("--both") ? ["light", "dark"] : ["light"];

mkdirSync(out, { recursive: true });
const browser = await chromium.launch();
const results = [];
for (const route of routes) {
  for (const [size, width, height] of sizes) {
    for (const theme of themes) {
      const page = await browser.newPage({ viewport: { width, height }, colorScheme: theme });
      const errors = [];
      page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.goto(`${pathToFileURL(join(from, "index.html"))}#${route}`);
      await page.waitForTimeout(250);
      const alias = /^runs\?device=/.test(route) ? "ship/" : ALIASES[route.split(/[/?]/)[0]];
      const landed = (await page.evaluate(() => location.hash)).slice(1);
      if (alias && !landed.startsWith(alias)) errors.push(`#${route} stayed on #${landed}, not #${alias}`);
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
      const file = join(out, `${route.replace(/[/?=&]/g, "_")}-${size}-${theme}.png`);
      await page.screenshot({ path: file });
      results.push({ route, size, theme, errors, overflow, file });
      await page.close();
    }
  }
}
await browser.close();
for (const r of results) {
  const bad = r.errors.length || r.overflow.page > 0 || r.overflow.elements.length;
  process.stdout.write(`${bad ? "✗" : "✓"} ${r.route} ${r.size} ${r.theme}${r.errors.length ? ` errors: ${r.errors.join(" | ")}` : ""}${r.overflow.page > 0 ? ` page overflows by ${r.overflow.page}px` : ""}${r.overflow.elements.length ? ` wider than the screen: ${r.overflow.elements.join(", ")}` : ""} ${r.file}\n`);
}
process.exitCode = results.some((r) => r.errors.length || r.overflow.page > 0) ? 1 : 0;
