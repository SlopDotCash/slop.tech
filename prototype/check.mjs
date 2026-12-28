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
const LANDMARKS = {
  home: "#home-prompt",
  pricing: '[aria-label="Business price"]',
  "pricing/usage": '[aria-label="Workspace payment"]',
  signin: "#signin-email",
  start: '[data-connect="start"]',
  connect: '[data-connect="connect"]',
  projects: "#projects-prompt",
  chat: ".chat-main",
  prd: ".prd-paper",
  "prd/booking": '#prd-booking[aria-current="true"]',
  design: 'section[aria-label="Review"]',
  build: ".build-work",
  review: "#review-new",
  ship: 'nav[aria-label="Destinations"]',
  settings: "#settings-general",
  agents: 'section[aria-label="Generation allowance"]',
  usage: 'section[aria-label="Builder plan"]',
  team: '[role="group"][aria-label="Team"]',
  prefs: "#prefs-notifications",
  admin: '[role="group"][aria-label="Staff console"]',
  "settings/delete": "#settings-delete",
};
const ALIASES = new Map([["made", "home?at=made"], ["specs", "prd"], ["runs", "chat/t7?panel=checks"], ["containers", "settings/machines"], ["cache", "settings/machines"], ["repo", "settings/code"]]);
const SPEC_SECTIONS = new Map([["berths", "berths"], ["booking", "booking"], ["payments", "deposits"], ["reports", "report"]]);
const destination = (route) => {
  const [path, query] = route.split("?");
  const device = new URLSearchParams(query).get("device");
  if (path === "runs" && device) {
    const targets = new Map([["ios", "ios"], ["android", "android"], ["desktop", "macos"]]);
    return `ship/${targets.get(device) ?? "web"}?${new URLSearchParams({ session: device })}`;
  }
  if (path.startsWith("specs/")) {
    const section = SPEC_SECTIONS.get(path.split("/")[1]);
    return section ? `prd/${section}` : "prd";
  }
  return ALIASES.get(path) ?? route;
};
const named = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--out" && args[i - 1] !== "--from");
const routes = named.length ? named : Object.keys(LANDMARKS);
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
      const expected = destination(route);
      const [path, query] = expected.split("?");
      const [name] = path.split("/");
      const landmark = path.startsWith("prd/") ? `#prd-${path.split("/")[1]}[aria-current="true"]`
        : new URLSearchParams(query).get("panel") === "checks" ? 'section[aria-label="Checks"]'
        : LANDMARKS[path] ?? LANDMARKS[name] ?? "main";
      const { landed, screen, signedIn } = await page.evaluate(() => ({
        landed: location.hash.slice(1), screen: document.querySelector("#app")?.dataset.screen, signedIn: VC.state.me.signedIn,
      }));
      if (landed !== expected || screen !== name) errors.push(`#${route} landed on #${landed} (${screen}), expected #${expected} (${name})`);
      if (signedIn !== !["signin", "review"].includes(name)) errors.push(`unexpected viewer on #${route}`);
      if (!await page.locator(`#app ${landmark}`).first().isVisible()) errors.push(`missing visible ${landmark}`);
      const shifted = await page.evaluate(() => { const bar = document.querySelector(".topbar"); return bar && (document.scrollingElement.scrollTop || Math.round(bar.getBoundingClientRect().top)); });
      if (shifted) errors.push(`the page scrolled the top bar away by ${shifted}px`);
      const overflow = await page.evaluate(() => {
        const elements = [...document.querySelectorAll("#app *")];
        for (const el of elements) if (el.shadowRoot) elements.push(...el.shadowRoot.querySelectorAll("*"));
        const parent = (el) => el.parentElement ?? el.getRootNode().host;
        const wide = elements.filter((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width || (r.right <= innerWidth + 1 && r.left >= -1)) return false;
          const art = el.closest('svg[aria-hidden="true"]');
          const masked = art && getComputedStyle(art).pointerEvents === "none" && getComputedStyle(art).maskImage !== "none";
          for (let p = el; p; p = parent(p)) {
            if (r.right <= 0 && p.matches(".shell:not(.rail-open) .rail")) return false;
            if (p === el) continue;
            const o = getComputedStyle(p).overflowX;
            if (masked && o === "clip") return false;
            if ((o === "auto" || o === "scroll") && p.scrollWidth > p.clientWidth) return false;
          }
          return true;
        });
        return { page: document.documentElement.scrollWidth - innerWidth, elements: wide.slice(0, 5).map((el) => `${el.tagName.toLowerCase()}.${el.getAttribute("class") ?? ""}`.slice(0, 80)) };
      });
      const file = join(out, `${route.replace(/[/?=&]/g, "_")}-${size}-${theme}.png`);
      await page.screenshot({ path: file });
      results.push({ route, size, theme, errors, overflow, file });
      await page.close();
    }
  }
}
await browser.close();
const bad = (r) => r.errors.length || r.overflow.page > 0 || r.overflow.elements.length;
for (const r of results) {
  process.stdout.write(`${bad(r) ? "✗" : "✓"} ${r.route} ${r.size} ${r.theme}${r.errors.length ? ` errors: ${r.errors.join(" | ")}` : ""}${r.overflow.page > 0 ? ` page overflows by ${r.overflow.page}px` : ""}${r.overflow.elements.length ? ` wider than the screen: ${r.overflow.elements.join(", ")}` : ""} ${r.file}\n`);
}
process.stdout.write(`${results.filter((r) => !bad(r)).length} of ${results.length} pass\n`);
process.exitCode = results.some(bad) ? 1 : 0;
