import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import { expect } from "vitest";
import { resolveStage } from "vibestack/alchemy";
import { dispatch } from "./dispatch.ts";
import type { TestRelease } from "./test-worker.ts";

const stage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;

const stableSha = "a".repeat(40);
const nextSha = "b".repeat(40);
const script = (sha: string) => `tenant-${sha.slice(0, 12)}-${"d".repeat(36)}-live`;

const DispatchStack = Alchemy.Stack(
  "DispatchWorkerdTest",
  { providers: providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const routes = yield* Cloudflare.KV.Namespace("DispatchRoutes", {});
    const routesDb = yield* Cloudflare.D1.Database("DispatchRoutesDb", {});
    const DB = yield* Cloudflare.D1.Database("DispatchOrders", {});
    const tenant = yield* dispatch({ name: "DispatchTenant", entry: "tenant-worker.ts", env: { DB, SHA: stableSha } });
    const next = yield* dispatch({ name: "DispatchNext", entry: "tenant-worker.ts", env: { DB, SHA: nextSha } });
    const gateway = yield* dispatch({
      name: "DispatchGateway",
      entry: "test-worker.ts",
      routes,
      routesDb,
      env: { TENANT: tenant, NEXT_TENANT: next, NEXT_SCRIPT: script(nextSha) },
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

test(`A release activates one checked revision and ignores an older build finishing late (spec/hosting/index.md, "Story: Ship to production safely")`, Effect.gen(function* () {
  const url = yield* gatewayUrl;
  const route = { kind: "production", orgSlug: "fixture", projectSlug: "release" };
  const first = { route, id: "first", sha: "a".repeat(40), generation: 1 };
  const second = { route, id: "second", sha: "b".repeat(40), generation: 2 };
  const record = { orgId: "org_fixture", projectId: "prj_release", env: "production", status: "active", scriptName: "tenant-second", deployedAt: Date.now() };
  const stage = (intent: typeof first, proposed?: typeof record) => Effect.promise(() =>
    fetch(`${url}/__test/release`, {
      method: "POST",
      body: JSON.stringify({ intent, record: proposed }),
    }).then((response) => response.json()),
  );
  yield* stage(second);
  yield* stage(first);
  expect(yield* stage(first, { ...record, scriptName: "tenant-first" })).toBeNull();
  expect(yield* stage(second, record)).toEqual(record);
  yield* stage(first);
  expect(yield* stage(first, { ...record, scriptName: "tenant-first" })).toBeNull();
  expect(yield* stage(second, { ...record, scriptName: "tenant-reexecution" })).toEqual(record);
  const served = yield* Effect.promise(() => fetch(`${url}/release`, {
    headers: { "x-test-host": "fixture--release.slop.tech", "x-test-store": "d1" },
  }));
  expect(served.status).toBe(200);
  expect(yield* Effect.promise(() => served.json())).toMatchObject({ tenant: "workerd-tenant", vibecloudEnv: "production" });
  const rolledBack = { ...first, id: "rollback", generation: 3 };
  const previousRecord = { ...record, scriptName: "tenant-first" };
  yield* stage(rolledBack);
  expect(yield* stage(rolledBack, previousRecord)).toEqual(previousRecord);
  expect(yield* stage(second, record)).toBeNull();
  const wrongOwner = { ...second, id: "wrong-project", generation: 4 };
  yield* stage(wrongOwner);
  expect(yield* stage(wrongOwner, { ...record, projectId: "prj_other" })).toBeNull();
  const next = { ...second, id: "same-project", generation: 5 };
  yield* stage(next);
  expect(yield* stage(next, record)).toEqual(record);
  const refreshed = { ...second, generation: 6 };
  const replacement = { ...record, scriptName: "tenant-refreshed" };
  yield* stage(refreshed);
  expect(yield* stage(refreshed, replacement)).toEqual(replacement);
  yield* stage(second);
  expect(yield* stage(second, record)).toBeNull();
  const changed = { ...second, generation: 7, sha: first.sha };
  yield* stage(changed);
  expect(yield* stage(changed, record)).toBeNull();
  expect(yield* stage(refreshed, replacement)).toEqual(replacement);
}));

test(`Orders survive interrupted publication and rollback while both switches accept writes (spec/hosting/index.md, "Story: Ship to production safely"; spec/hosting/index.md, "Story: Take it back")`, Effect.gen(function* () {
  const url = yield* gatewayUrl;
  const owner = { orgId: "org_01JMA9X45HH3S3BS4Z6CE00DZE", projectId: "prj_01JMA9X45HH3S3BS4Z6CE00DZF" };
  const slug = (id: string) => id.toLowerCase().replace("_", "-");
  const route = { kind: "production" as const, orgSlug: slug(owner.orgId), projectSlug: slug(owner.projectId) };
  const headers = { "x-test-host": `${route.orgSlug}--${route.projectSlug}.slop.tech`, "x-test-store": "tenant" };
  const release = (generation: number, sha: string) => ({
    intent: { route, generation, id: `publish-${generation}`, sha },
    record: { ...owner, env: "production", status: "active", revisionSha: sha, scriptName: script(sha) } as const,
  });
  const first = release(1, stableSha);
  const second = release(2, nextSha);
  const back = release(3, stableSha);
  const publish = (body: TestRelease) => Effect.promise(async () => {
    const response = await fetch(`${url}/__test/release`, { method: "POST", headers, body: JSON.stringify(body) });
    expect(response.status).toBe(200);
    return response.json();
  });
  const orders = (sha: string, body?: string) => Effect.promise(async () => {
    const response = await fetch(`${url}/orders`, { method: body ? "POST" : "GET", headers, body });
    expect(response.status).toBe(200);
    expect(response.headers.get("x-slop-revision")).toBe(sha);
    return response.json();
  });
  yield* publish({ intent: first.intent, owner });
  expect(yield* publish(first)).toEqual(first.record);
  yield* orders(stableSha, "before");
  yield* publish({ intent: second.intent });
  expect(yield* publish({ ...second, write: "interrupted", mode: "interrupt" })).toEqual({ interrupted: true });
  expect(yield* publish({ ...second, mode: "inspect" })).toBeNull();
  expect(yield* orders(stableSha)).toEqual([["before", stableSha], ["interrupted", stableSha]]);
  expect(yield* publish({ ...second, write: "retry" })).toEqual(second.record);
  expect(yield* publish({ ...second, mode: "inspect" })).toEqual(second.record);
  expect(yield* publish({ ...second, write: "duplicate" })).toEqual(second.record);
  yield* orders(nextSha, "live");
  yield* publish({ intent: back.intent });
  expect(yield* publish({ ...back, write: "rollback" })).toEqual(first.record);
  expect(yield* publish(second)).toBeNull();
  expect(yield* orders(stableSha, "recovered")).toEqual([
    ["before", stableSha], ["interrupted", stableSha], ["retry", stableSha],
    ["live", nextSha], ["rollback", nextSha], ["recovered", stableSha],
  ]);
}));

test(`Isolated static ingress serves only its D1 production route and does not share browser credentials (spec/hosting/index.md, "Story: Use my own domain")`, Effect.gen(function* () {
  const url = yield* gatewayUrl;
  const hostname = "tenant-stage.slop.tech";
  const prodHost = "tenant.slop.tech";
  const record = { orgId: "org_fixture", projectId: "prj_release", status: "active", scriptName: "tenant-smoke" };
  const write = (store: string, host: string, env: string) => Effect.promise(async () => {
    const result = await fetch(`${url}/__test/route`, {
      method: "POST", body: JSON.stringify({ store, kind: "domain", hostname: host, record: { ...record, env } }),
    });
    expect(result.status).toBe(200);
  });
  const request = (host: string, method = "GET", hostHeader = host) => Effect.promise(() => fetch(`${url}/ingress`, {
    method,
    headers: {
      "x-test-host": host,
      "x-test-host-header": hostHeader,
      "x-test-ingress-host": hostname,
      accept: "application/json",
      authorization: "Bearer sensitive",
      cookie: "other_app=sensitive",
    },
  }));
  yield* write("kv", hostname, "production");
  yield* write("d1", hostname, "preview");
  expect((yield* request(hostname)).status).toBe(404);
  yield* write("d1", hostname, "production");
  yield* write("d1", prodHost, "production");
  const served = yield* request(hostname);
  expect(served.status).toBe(200);
  expect(served.headers.get("x-robots-tag")).toBe("noindex");
  expect(served.headers.get("set-cookie")).toBeNull();
  expect(yield* Effect.promise(() => served.json())).toEqual({ tenant: "workerd-tenant", forwardedHost: hostname, cookie: null, authorization: null });
  expect((yield* request(prodHost)).status).toBe(404);
  expect((yield* request(prodHost, "GET", hostname)).status).toBe(404);
  expect((yield* request(hostname, "POST")).status).toBe(405);
  const workerCheck = yield* request("dispatch.account.workers.dev");
  expect(workerCheck.status).toBe(404);
  expect(yield* Effect.promise(() => workerCheck.json())).toMatchObject({ error: "route_not_found" });

  yield* Effect.promise(() =>
    fetch(`${url}/__test/route`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        store: "d1",
        kind: "preview",
        orgSlug: "acme",
        projectSlug: "todo",
        threadId: "7",
        record: {
          orgId: "org_acme",
          projectId: "prj_todo",
          scriptName: "tenant-acme-todo-t7",
          env: "preview",
          status: "active",
          threadId: "7",
          deployedAt: Date.now(),
        },
      }),
    }),
  );
  const previewAlongsideIsolated = yield* request("acme--todo--t7.preview.slop.tech");
  expect(previewAlongsideIsolated.status).toBe(200);
  expect(previewAlongsideIsolated.headers.get("x-frame-options")).toBeNull();
  expect(yield* Effect.promise(() => previewAlongsideIsolated.json())).toMatchObject({
    tenant: "workerd-tenant",
    forwardedHost: "acme--todo--t7.preview.slop.tech",
  });
}));

test(`Preview every change: Dispatch Worker boots in local workerd with KV, D1, and tenant Worker bindings, sanitizes forwarded requests, enforces lifecycle refusals, and resolves custom domains from D1 (spec/hosting/index.md, "Story: Preview every change"; spec/hosting/index.md, "Story: Use my own domain")`, Effect.gen(function* () {
  const url = yield* gatewayUrl;
  expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);

  const health = yield* Effect.promise(() => fetch(`${url}/__test/health`).then((r) => r.json()));
  expect(health).toEqual({ ok: true, hasKv: true, hasD1: true, hasTenant: true });

  const now = Date.now();
  yield* Effect.promise(() =>
    fetch(`${url}/__test/route`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        store: "kv",
        kind: "preview",
        orgSlug: "acme",
        projectSlug: "recipe",
        threadId: "42",
        record: {
          orgId: "org_acme",
          projectId: "prj_recipe",
          scriptName: "tenant-acme-recipe-t42",
          env: "preview",
          status: "active",
          threadId: "42",
          deployedAt: now,
        },
      }),
    }),
  );

  const previewRes = yield* Effect.promise(() =>
    fetch(`${url}/hello`, {
      headers: {
        "x-test-host": "acme--recipe--t42.preview.slop.tech",
        "x-test-store": "kv",
        "x-vibecloud-org": "spoofed-org",
        cookie: "vc_session=secret; theme=dark",
      },
    }),
  );
  const previewJson = yield* Effect.promise(() => previewRes.json() as Promise<Record<string, unknown>>);
  expect(previewRes.status).toBe(200);
  expect(previewJson).toEqual({
    ok: true,
    tenant: "workerd-tenant",
    method: "GET",
    pathname: "/hello",
    forwardedHost: "acme--recipe--t42.preview.slop.tech",
    vibecloudEnv: "preview",
    spoofedOrg: null,
    cookie: "theme=dark",
  });

  yield* Effect.promise(() =>
    fetch(`${url}/__test/route`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        store: "kv",
        kind: "preview",
        orgSlug: "acme",
        projectSlug: "old",
        threadId: "1",
        record: {
          orgId: "org_acme",
          projectId: "prj_old",
          scriptName: "tenant-acme-old-t1",
          env: "preview",
          status: "active",
          threadId: "1",
          deployedAt: now - 8 * 24 * 60 * 60 * 1000,
        },
      }),
    }),
  );

  const expired = yield* Effect.promise(() =>
    fetch(`${url}/`, {
      headers: { "x-test-host": "acme--old--t1.preview.slop.tech", "x-test-store": "kv" },
    }),
  );
  expect(expired.status).toBe(410);

  yield* Effect.promise(() =>
    fetch(`${url}/__test/route`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        store: "d1",
        kind: "domain",
        hostname: "recipes.acme.example",
        record: {
          orgId: "org_acme",
          projectId: "prj_recipe",
          scriptName: "tenant-acme-recipe-prod",
          env: "production",
          status: "active",
          customHostname: "recipes.acme.example",
        },
      }),
    }),
  );

  const customRes = yield* Effect.promise(() =>
    fetch(`${url}/menu`, {
      headers: { "x-test-host": "recipes.acme.example", "x-test-store": "d1" },
    }),
  );
  const customJson = yield* Effect.promise(() => customRes.json() as Promise<Record<string, unknown>>);
  expect(customRes.status).toBe(200);
  expect(customJson.forwardedHost).toBe("recipes.acme.example");
  expect(customJson.vibecloudEnv).toBe("production");

  const telemetry = yield* Effect.promise(() =>
    fetch(`${url}/__test/telemetry`).then((r) => r.json() as Promise<{ readonly usage: ReadonlyArray<unknown>; readonly logs: ReadonlyArray<unknown> }>),
  );
  expect(telemetry.usage.length).toBeGreaterThanOrEqual(3);
  expect(telemetry.logs.length).toBeGreaterThanOrEqual(3);
}));
