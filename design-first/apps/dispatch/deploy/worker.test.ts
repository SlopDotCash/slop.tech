import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { expect } from "vitest";
import { resolveStage } from "vibestack/alchemy";
import type { AppRoute, DomainRoute, NameRoute } from "../src/index.ts";
import { mintPass, passCookie, passLifeMs, ticketPath } from "../src/pass.ts";
import { dispatch } from "./dispatch.ts";

const previewSecret = "local-workerd-preview-secret";
const stage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;

const DispatchStack = Alchemy.Stack(
  "DispatchWorkerdTest",
  { providers: providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const routes = yield* Cloudflare.KV.Namespace("DispatchRoutes", {});
    const routesDb = yield* Cloudflare.D1.Database("DispatchRoutesDb", {});
    const tenant = yield* dispatch({ name: "DispatchTenant", entry: "tenant-worker.ts" });
    const gateway = yield* dispatch({
      name: "DispatchGateway",
      entry: "test-worker.ts",
      routes,
      routesDb,
      domain: "apps.example.net",
      env: { TENANT: tenant, PREVIEW_PASS_SECRET: Redacted.make(previewSecret), CONTROL_ORIGIN: "https://control.example.net" },
    });
    return { url: gateway.url };
  }),
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({ providers: providers(), dev: true, sidecar: false, stage });

const stack = beforeAll(deploy(DispatchStack));
afterAll(destroy(DispatchStack));

const gatewayUrl = Effect.gen(function* () {
  const outputs = yield* stack;
  if (!outputs?.url) throw new Error("Missing local workerd Dispatch URL");
  return outputs.url;
});

const put = (url: string, key: string, record: AppRoute | DomainRoute | NameRoute) =>
  Effect.promise(() =>
    fetch(`${url}/__test/route`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key, record }),
    }),
  );

const visit = (url: string, host: string, path = "/", headers: Record<string, string> = {}) =>
  Effect.promise(() => fetch(`${url}${path}`, { redirect: "manual", headers: { "x-test-host": host, ...headers } }));

test(`Publish and go back: the Dispatch Worker boots in local workerd with its routes namespace and tenant Worker, routes the published and preview addresses, refuses old thread addresses, strips platform cookies, serves a connected domain once it is Active, and ends each page a person opens on a published app with the bar naming the app, its maker and its address, with Report this page (spec/hosting/index.md, "Story: Publish and go back"; spec/hosting/index.md, "Story: Open the preview"; spec/hosting/domains.md, "Story: Use a domain I own"; spec/review/index.md, "Story: Take down what breaks the rules")`, Effect.gen(function* () {
  const url = yield* gatewayUrl;
  expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);

  const health = yield* Effect.promise(() => fetch(`${url}/__test/health`).then((r) => r.json()));
  expect(health).toEqual({ ok: true, hasKv: true, hasTenant: true });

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
  const pass = yield* Effect.promise(() => mintPass(previewSecret, { host, nonce, person: "per_chef", exp: Date.now() + passLifeMs, epoch: 2 }));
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
  expect(page.headers.get("cache-control")).toBe("private, no-store");
  for (const name of ["etag", "last-modified", "digest", "content-digest", "repr-digest", "cdn-cache-control"]) expect(page.headers.has(name)).toBe(false);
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
