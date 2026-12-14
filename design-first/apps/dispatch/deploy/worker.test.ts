import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Scope from "effect/Scope";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { PuzzleGiven, solvePuzzle } from "@vc/kit";
import { expect } from "vitest";
import { resolveStage } from "vibestack/alchemy";
import type { AppRoute, DomainRoute, NameRoute } from "../src/index.ts";
import { mintPass, passCookie, passLifeMs, ticketPath } from "../src/pass.ts";
import { mailTwin } from "../test/mailTwin.vibe";
import { dispatch } from "./dispatch.ts";

const previewSecret = "local-workerd-preview-secret";
const twinScope = Effect.runSync(Scope.make());
const mail = await Effect.runPromise(mailTwin(twinScope));
const stage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;

const DispatchStack = Alchemy.Stack(
  "DispatchWorkerdTest",
  { providers: providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const routes = yield* Cloudflare.KV.Namespace("DispatchRoutes", {});
    const routesDb = yield* Cloudflare.D1.Database("DispatchRoutesDb", {});
    const tenant = yield* dispatch({ name: "DispatchTenant", entry: "tenant-worker.ts", stores: false });
    const gateway = yield* dispatch({
      name: "DispatchGateway",
      entry: "test-worker.ts",
      routes,
      routesDb,
      domain: "apps.example.net",
      env: { TENANT: tenant, PREVIEW_PASS_SECRET: Redacted.make(previewSecret), CONTROL_ORIGIN: "https://control.example.net", EMAIL_API: mail, CF_EMAIL_TOKEN: Redacted.make("cf_twin_token"), CF_ACCOUNT_ID: "00000000000000000000000000000001" },
    });
    return { url: gateway.url };
  }),
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({ providers: providers(), dev: true, sidecar: false, stage });

const stack = beforeAll(deploy(DispatchStack));
afterAll(destroy(DispatchStack).pipe(Effect.ensuring(Scope.close(twinScope, Exit.void))));

const gatewayUrl = Effect.gen(function* () {
  const outputs = yield* stack;
  if (!outputs?.url) throw new Error("Missing local workerd Dispatch URL");
  return outputs.url;
});

const put = (url: string, key: string, record: AppRoute | DomainRoute | NameRoute | { readonly app: string; readonly at: number }) =>
  Effect.promise(() =>
    fetch(`${url}/__test/route`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, record }),
    }),
  );

const visit = (url: string, host: string, path = "/", headers: Record<string, string> = {}) =>
  Effect.promise(() => fetch(`${url}${path}`, { redirect: "manual", headers: { "x-test-host": host, ...headers } }));

test(`Publish and go back: the Dispatch Worker boots in local workerd with its routes namespace and tenant Worker, routes the published and preview addresses, refuses old thread addresses, strips platform cookies, serves a connected domain once it is Active, and ends each page a person opens on a published app with the bar naming the app, its maker and its address, with Report this page, answering 304 to a browser that already holds that page (spec/hosting/index.md, "Story: Publish and go back"; spec/hosting/index.md, "Story: Open the preview"; spec/hosting/domains.md, "Story: Use a domain I own"; spec/review/index.md, "Story: Take down what breaks the rules")`, Effect.gen(function* () {
  const url = yield* gatewayUrl;
  expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);

  const health = yield* Effect.promise(() => fetch(`${url}/__test/health`).then((r) => r.json()));
  expect(health).toEqual({ ok: true, hasKv: true, hasTenant: true, hasStores: true });

  const app: AppRoute = {
    org: "org_acme",
    project: "prj_recipe",
    preview: "tenant-recipe-preview",
    published: "tenant-recipe-published",
    audience: "Anyone",
    epoch: 1,
    previewDown: false,
    publishedState: "answers",
  };
  yield* put(url, "name:recipe", { name: "recipe", app: "org_acme/prj_recipe" });
  yield* put(url, "named:org_acme/prj_recipe", { name: "recipe", app: "org_acme/prj_recipe" });
  yield* put(url, "app:org_acme/prj_recipe", app);

  const previewRes = yield* visit(url, "recipe--preview.apps.example.net", "/hello", {
    "x-slop-org": "spoofed-org",
    cookie: "vc_session=secret; theme=dark",
  });
  expect(previewRes.status).toBe(200);
  const previewJson = yield* Effect.promise(() => previewRes.json() as Promise<Record<string, unknown>>);
  expect(previewJson).toEqual({
    ok: true,
    tenant: "workerd-tenant",
    method: "GET",
    pathname: "/hello",
    forwardedHost: "recipe--preview.apps.example.net",
    slopEnv: "preview",
    spoofedOrg: null,
    cookie: "theme=dark",
  });

  const host = "recipe--preview.apps.example.net";
  yield* put(url, "app:org_acme/prj_recipe", { ...app, audience: "Invited", epoch: 2 });
  const request = yield* visit(url, host, "/", { "sec-fetch-dest": "document" });
  expect(request.status).toBe(302);
  const location = new URL(request.headers.get("location") ?? "", url);
  expect(location.origin).toBe("https://control.example.net");
  const nonce = location.searchParams.get("nonce");
  const cookie = request.headers.get("set-cookie")?.split(";")[0];
  if (!nonce || !cookie) throw new Error("Preview did not request a browser-bound pass");
  const pass = yield* Effect.promise(() => mintPass(previewSecret, { app: "org_acme/prj_recipe", host, nonce, person: "per_chef", exp: Date.now() + passLifeMs, epoch: 2 }));
  const exchange = visit(url, host, `${ticketPath}?pass=${encodeURIComponent(pass)}`, { cookie });
  const answers = yield* Effect.all([exchange, exchange], { concurrency: "unbounded" });
  expect(answers.map((res) => res.status).sort()).toEqual([302, 403]);
  const kept = answers.find((res) => res.status === 302)?.headers.getSetCookie().find((value) => value.startsWith(passCookie + "="))?.split(";")[0];
  if (!kept) throw new Error("Successful exchange did not issue a preview cookie");
  expect((yield* visit(url, host, "/", { cookie: kept })).status).toBe(200);

  const publishedRes = yield* visit(url, "recipe.apps.example.net", "/menu");
  const publishedJson = yield* Effect.promise(() => publishedRes.json() as Promise<Record<string, unknown>>);
  expect([publishedRes.status, publishedJson.slopEnv]).toEqual([200, "production"]);

  const navigation = { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document", cookie: "theme=dark", authorization: "Bearer tenant-session" };
  const page = yield* visit(url, "recipe.apps.example.net", "/page", navigation);
  const pageHtml = yield* Effect.promise(() => page.text());
  const bar = pageHtml.match(/^<html><body><h1>Recipes<\/h1><footer data-slop-bar="" [^>]*>(.*)<\/footer><\/body><\/html>$/)?.[1] ?? "";
  expect([page.status, bar.replace(/<[^>]*>/g, "|").split("|").filter((part) => part !== ""), bar.match(/href="([^"]*)"/)?.[1]]).toEqual([
    200,
    ["Recipes &lt;3", "by Ada", "recipe.apps.example.net", "Report this page"],
    "https://control.example.net/report?page=recipe.apps.example.net",
  ]);
  expect([page.headers.get("cache-control"), page.headers.get("content-security-policy")]).toEqual(["private, no-cache", "frame-ancestors 'self' https://control.example.net"]);
  for (const name of ["last-modified", "digest", "content-digest", "repr-digest", "cdn-cache-control"]) expect(page.headers.has(name)).toBe(false);
  const tag = page.headers.get("etag") ?? "";
  const again = yield* visit(url, "recipe.apps.example.net", "/page", { ...navigation, "if-none-match": tag });
  expect([tag.startsWith('W/"'), tag.includes("original"), again.status, yield* Effect.promise(() => again.text())]).toEqual([true, false, 304, ""]);
  const fetched = yield* visit(url, "recipe.apps.example.net", "/page", { "sec-fetch-mode": "cors", "sec-fetch-dest": "empty" });
  const download = yield* visit(url, "recipe.apps.example.net", "/download", navigation);
  for (const untouched of [fetched, download]) {
    expect(yield* Effect.promise(() => untouched.text())).toBe("<html><body><h1>Recipes</h1></body></html>");
    expect(untouched.headers.get("etag")).toBe('"original"');
    expect(untouched.headers.get("cache-control")).toBe("public, max-age=3600");
  }

  const thread = yield* visit(url, "recipe--t42.apps.example.net");
  expect(thread.status).toBe(400);

  const domain = { host: "recipes.acme.example", bare: "", app: "org_acme/prj_recipe" };
  yield* put(url, `domain:${domain.host}`, { ...domain, standing: "setting_up" });
  const settingUp = yield* visit(url, domain.host, "/menu", { accept: "application/json" });
  expect(settingUp.status).toBe(404);
  expect(yield* Effect.promise(() => settingUp.json())).toMatchObject({ error: "domain_setting_up" });
  yield* put(url, `domain:${domain.host}`, { ...domain, standing: "active" });
  const customRes = yield* visit(url, domain.host, "/menu");
  expect(customRes.status).toBe(200);
  const customJson = yield* Effect.promise(() => customRes.json() as Promise<Record<string, unknown>>);
  expect(customJson.forwardedHost).toBe("recipes.acme.example");
  expect(customJson.slopEnv).toBe("production");
  const unavailable = yield* visit(url, "recipes.acme.example", "/page", navigation);
  const fallback = yield* Effect.promise(() => unavailable.text());
  expect(fallback.match(/href="([^"]*)"/)?.[1]).toBe("https://control.example.net/report?page=recipes.acme.example");
  expect(fallback).not.toContain("by Ada");

  const telemetry = yield* Effect.promise(() =>
    fetch(`${url}/__test/telemetry`).then((r) => r.json() as Promise<{ readonly usage: ReadonlyArray<unknown>; readonly logs: ReadonlyArray<unknown> }>),
  );
  expect(telemetry.usage.length).toBeGreaterThanOrEqual(3);
  expect(telemetry.logs.length).toBeGreaterThanOrEqual(3);
}));

const ask = (url: string, host: string, method: string, path: string, cookie = "", body?: unknown, extra: Record<string, string> = {}) =>
  Effect.promise(() =>
    fetch(`${url}${path}`, {
      method,
      redirect: "manual",
      headers: { "x-test-host": host, "sec-fetch-site": "same-origin", "sec-fetch-mode": "cors", ...(body === undefined ? {} : { "content-type": "application/json" }), ...(cookie === "" ? {} : { cookie }), ...extra },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    }),
  );

const readJson = (answered: Response) => Effect.promise(() => answered.json() as Promise<Record<string, unknown>>);

test(`Keep what my app's users save: in workerd the Dispatch Worker keeps each address's records and users in its own SQLite Durable Object behind /_slop/, takes a sign-in ask with a puzzle its browser worked out, once, and one with no puzzle, as an app built before the puzzle sends, up to 3 times an hour for one email, signs a user in when they press Sign in on the page the link mailed from slop.tech opens, ignores a spoofed store header, never shows the sign-in to the app, keeps the records when a new version is uploaded, and the sweep erases them once the purge left its tombstone, after which the address keeps nothing, and records what each address keeps in a rooms table made before plans (spec/hosting/index.md, "Story: Keep what my app's users save"; spec/hosting/index.md, "Each address keeps its own saved data and users; publishing, going back, stopping, a pause, a takedown, deleting, restoring and renaming keep them; only the purge erases them"; spec/hosting/index.md, "A sign-in link works once, within 15 minutes, at the address that sent it, and a session lasts 30 days or until sign-out"; spec/hosting/index.md, "Asking for sign-in mail carries a puzzle the asker's browser worked out, made for that address within five minutes and taken once"; spec/hosting/index.md, "An ask for sign-in mail that carries no puzzle answer goes at most 3 times an hour for one email and 10 times an hour for one place, at each address")`, Effect.gen(function* () {
  const url = yield* gatewayUrl;
  const host = "soup.apps.example.net";
  const app: AppRoute = {
    org: "org_acme",
    project: "prj_soup",
    preview: "tenant-soup-preview",
    published: "tenant-soup-published",
    audience: "Anyone",
    epoch: 1,
    previewDown: false,
    publishedState: "answers",
  };
  yield* put(url, "name:soup", { name: "soup", app: "org_acme/prj_soup" });
  yield* put(url, "named:org_acme/prj_soup", { name: "soup", app: "org_acme/prj_soup" });
  yield* put(url, "app:org_acme/prj_soup", app);

  const spoof = { "x-slop-store": JSON.stringify({ kind: "erase", app: "org_acme/prj_soup", host: "", maker: true, now: 0, from: "", email: "", report: "" }) };
  const puzzle = Schema.decodeUnknownSync(PuzzleGiven)(yield* readJson(yield* ask(url, host, "GET", "/_slop/sign-in/puzzle")));
  const proof = yield* Effect.promise(() => solvePuzzle(puzzle));
  const unworked: Array<Record<string, unknown>> = [];
  for (const email of ["ada@soup.test", "ada+1@soup.test", "ada+2@soup.test", "ada+3@soup.test"]) unworked.push(yield* readJson(yield* ask(url, host, "POST", "/_slop/sign-in", "", { email, next: "/bowls" }, spoof)));
  const asked = yield* ask(url, host, "POST", "/_slop/sign-in", "", { email: "ada@soup.test", next: "/bowls", proof }, spoof);
  const sentAgain = yield* readJson(yield* ask(url, host, "POST", "/_slop/sign-in", "", { email: "ada@soup.test", next: "/bowls", proof }, spoof));
  const mails = yield* Effect.promise(() => fetch(`${mail}/__twin/messages?to=ada@soup.test`).then((r) => r.json() as Promise<{ readonly messages: ReadonlyArray<{ readonly subject: string; readonly text: string }> }>));
  const link = new URL(mails.messages.at(-1)?.text.match(/https:\/\/\S+\/_slop\/sign-in\?\S+/)?.[0] ?? "https://nowhere.invalid/");
  const opened = yield* ask(url, host, "GET", `${link.pathname}${link.search}`, "", undefined, { "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" });
  const page = yield* Effect.promise(() => opened.text());
  const fields = Object.fromEntries([...page.matchAll(/<input type="hidden" name="([a-z]+)" value="([^"]*)">/g)].map((match) => [match[1] ?? "", match[2] ?? ""]));
  const used = yield* Effect.promise(() =>
    fetch(`${url}/_slop/sign-in/link`, {
      method: "POST",
      redirect: "manual",
      headers: { "x-test-host": host, "content-type": "application/x-www-form-urlencoded", origin: `https://${host}` },
      body: new URLSearchParams(fields).toString(),
    }),
  );
  const cookie = (used.headers.get("set-cookie") ?? "").split(";")[0] ?? "";
  const added = yield* ask(url, host, "POST", "/_slop/mine/bowls", cookie, { data: { soup: "Leek" } }, spoof);
  const me = yield* readJson(yield* ask(url, host, "GET", "/_slop/me", cookie, undefined, spoof));
  const tenantSaw = yield* readJson(yield* ask(url, host, "GET", "/hello", `${cookie}; theme=dark`));

  yield* put(url, "app:org_acme/prj_soup", { ...app, published: "tenant-soup-published-2" });
  const afterUpload = yield* readJson(yield* ask(url, host, "GET", "/_slop/mine/bowls", cookie));
  const previewSees = yield* readJson(yield* ask(url, "soup--preview.apps.example.net", "GET", "/_slop/mine/bowls", cookie));

  const roomsBeforePlans = yield* Effect.promise(() => fetch(`${url}/__test/rooms-before-plans`, { method: "POST" }).then((r) => r.json() as Promise<{ readonly results: unknown }>));

  yield* put(url, "erase:org_acme/prj_soup", { app: "org_acme/prj_soup", at: 1 });
  const swept = yield* Effect.promise(() => fetch(`${url}/__test/sweep`, { method: "POST" }).then((r) => r.json()));
  const afterSweep = yield* readJson(yield* ask(url, host, "GET", "/_slop/me", cookie));

  expect({
    asked: [unworked.map((answer) => answer.error ?? answer), asked.status, sentAgain.error],
    subject: mails.messages.at(-1)?.subject,
    used: [used.status, used.headers.get("location"), cookie.startsWith("__Host-slop_app=")],
    added: added.status,
    me: [(me.user as { readonly email?: string } | null)?.email, me.maker],
    tenantSaw: tenantSaw.cookie,
    afterUpload: Array.isArray(afterUpload.records) ? afterUpload.records.map((record: { readonly data: unknown }) => record.data) : afterUpload,
    previewSees: previewSees.error,
    swept,
    afterSweep: afterSweep.error,
    roomsBeforePlans: roomsBeforePlans.results,
  }).toEqual({
    asked: [[{ sent: true }, { sent: true }, { sent: true }, "too_many"], 202, "puzzle_needed"],
    subject: "Sign in to soup.apps.example.net",
    used: [303, "/bowls", true],
    added: 201,
    me: ["ada@soup.test", false],
    tenantSaw: "theme=dark",
    afterUpload: [{ soup: "Leek" }],
    previewSees: "sign_in_needed",
    swept: { erased: ["org_acme/prj_soup"] },
    afterSweep: "not_found",
    roomsBeforePlans: [
      { app: "org_acme/prj_old", part: "preview", bytes: 8192, kept: 2048, at: 2 },
      { app: "org_acme/prj_old", part: "published", bytes: 4096, kept: 4096, at: 3 },
    ],
  });
}));
