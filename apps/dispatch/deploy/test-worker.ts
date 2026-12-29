import {
  customDomainKey,
  d1ReleaseRouteStore,
  d1RouteStore,
  handleDispatch,
  kvRouteStore,
  memoryMeteringSink,
  previewRouteKey,
  productionRouteKey,
  storeProductionPolicy,
  storeProjectPolicy,
  type DispatchEnv,
  type DispatchRouteDatabase,
  type DispatchWorkerFetcher,
  type ExecutionContextLike,
  type ReleaseIntent,
  type RouteRecord,
} from "../src/index.ts";

interface KvWritable {
  readonly get: (key: string, type?: "text" | "json") => Promise<unknown>;
  readonly put: (key: string, value: string) => Promise<void>;
  readonly delete: (key: string) => Promise<void>;
}

interface D1Writable extends DispatchRouteDatabase {
  readonly exec: (query: string) => Promise<unknown>;
}

interface TestDispatchEnv {
  readonly ROUTES?: KvWritable;
  readonly ROUTES_DB?: D1Writable;
  readonly TENANT?: DispatchWorkerFetcher;
  readonly NEXT_TENANT?: DispatchWorkerFetcher;
  readonly NEXT_SCRIPT: string;
}

export interface TestRelease {
  readonly intent: ReleaseIntent;
  readonly record?: RouteRecord;
  readonly owner?: Pick<RouteRecord, "orgId" | "projectId">;
  readonly write?: string;
  readonly mode?: "inspect" | "interrupt";
}

const telemetry = memoryMeteringSink();

async function ensureD1Schema(db: D1Writable): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS dispatch_routes (route_key TEXT PRIMARY KEY, payload TEXT NOT NULL)");
}

function keyFor(input: { readonly kind: "preview" | "production" | "domain"; readonly orgSlug?: string; readonly projectSlug?: string; readonly threadId?: string; readonly hostname?: string }): string {
  if (input.kind === "preview") return previewRouteKey(input.orgSlug ?? "", input.projectSlug ?? "", input.threadId ?? "");
  if (input.kind === "production") return productionRouteKey(input.orgSlug ?? "", input.projectSlug ?? "");
  return customDomainKey(input.hostname ?? "");
}

export default {
  async fetch(request: Request, env: TestDispatchEnv, ctx?: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/__test/health" && request.method === "GET") {
      return new Response(
        JSON.stringify({ ok: true, hasKv: Boolean(env.ROUTES), hasD1: Boolean(env.ROUTES_DB), hasTenant: Boolean(env.TENANT) }),
        { headers: { "content-type": "application/json; charset=utf-8" } },
      );
    }
    if (url.pathname === "/__test/telemetry" && request.method === "GET") {
      return new Response(
        JSON.stringify({ usage: telemetry.usage, logs: telemetry.logs }),
        { headers: { "content-type": "application/json; charset=utf-8" } },
      );
    }
    if (url.pathname === "/__test/route" && request.method === "POST") {
      const body = (await request.json()) as {
        readonly store: "kv" | "d1";
        readonly kind: "preview" | "production" | "domain";
        readonly orgSlug?: string;
        readonly projectSlug?: string;
        readonly threadId?: string;
        readonly hostname?: string;
        readonly record: RouteRecord;
      };
      const key = keyFor(body);
      if (body.store === "kv" && env.ROUTES !== undefined) {
        await env.ROUTES.put(key, JSON.stringify(body.record));
        return new Response(JSON.stringify({ ok: true, store: "kv", key }), { headers: { "content-type": "application/json" } });
      }
      if (body.store === "d1" && env.ROUTES_DB !== undefined) {
        await ensureD1Schema(env.ROUTES_DB);
        await env.ROUTES_DB
          .prepare("INSERT OR REPLACE INTO dispatch_routes (route_key, payload) VALUES (?, ?)")
          .bind(key, JSON.stringify(body.record))
          .run();
        return new Response(JSON.stringify({ ok: true, store: "d1", key }), { headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({ ok: false, error: "store_unavailable" }), { status: 500 });
    }

    const testHost = request.headers.get("x-test-host");
    const testHostHeader = request.headers.get("x-test-host-header");
    const ingressHost = request.headers.get("x-test-ingress-host");
    const storeMode = request.headers.get("x-test-store") ?? "kv";
    const headers = new Headers(request.headers);
    headers.delete("x-test-host");
    headers.delete("x-test-host-header");
    headers.delete("x-test-store");
    headers.delete("x-test-ingress-host");
    const targetUrl =
      testHost !== null && testHost !== ""
        ? `https://${testHost}${url.pathname}${url.search}`
        : request.url;
    if (testHost !== null && testHost !== "") headers.set("host", testHostHeader ?? testHost);
    const routeStore =
      storeMode === "d1" && env.ROUTES_DB !== undefined
        ? d1RouteStore(env.ROUTES_DB)
        : env.ROUTES !== undefined
          ? kvRouteStore(env.ROUTES)
          : undefined;

    const dispatchEnv: DispatchEnv = {
      DISPATCHER: {
        get: (scriptName) => ({
          fetch: async (forwarded) => {
            const worker = scriptName === env.NEXT_SCRIPT ? env.NEXT_TENANT : env.TENANT;
            if (worker === undefined || !scriptName.startsWith("tenant-")) {
              throw new Error(`worker ${scriptName} not found`);
            }
            return worker.fetch(forwarded);
          },
        }),
      },
      ROUTE_STORE: routeStore,
      ...(storeMode === "tenant" ? { STATIC_PRODUCTION_DOMAIN: "slop.tech", ROUTES_DB: env.ROUTES_DB } : {}),
      ...(ingressHost === null ? {} : { DISPATCH_INGRESS_HOST: ingressHost, ROUTES: env.ROUTES, ROUTES_DB: env.ROUTES_DB }),
      METERING_SINK: telemetry,
    };

    if (url.pathname === "/__test/release" && request.method === "POST" && env.ROUTES_DB !== undefined) {
      const { intent, record, owner, write, mode } = await request.json() as TestRelease;
      const releases = await d1ReleaseRouteStore(env.ROUTES_DB, mode === "inspect" ? mode : undefined);
      if (!record) {
        if (owner) {
          await storeProductionPolicy(env.ROUTES_DB, owner.orgId, 1, null, false);
          await storeProjectPolicy(env.ROUTES_DB, owner.orgId, owner.projectId, 1, true);
        }
        await releases.reserve(intent);
        return Response.json({ reserved: true });
      }
      const interrupted = new Error("Interrupted before route installation");
      try {
        const active = await releases.activate(intent, record, async () => {
          if (write) {
            const response = await handleDispatch(new Request(`https://${testHost}/orders`, {
              method: "POST", body: write,
            }), dispatchEnv, ctx);
            if (!response.ok) throw new Error(`Order failed with ${response.status}`);
            await response.text();
          }
          if (mode === "interrupt") throw interrupted;
        });
        return Response.json(active ?? null);
      } catch (error) {
        if (error === interrupted) return Response.json({ interrupted: true });
        throw error;
      }
    }

    const rewritten = new Request(targetUrl, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    });

    return handleDispatch(rewritten, dispatchEnv, ctx);
  },
};
