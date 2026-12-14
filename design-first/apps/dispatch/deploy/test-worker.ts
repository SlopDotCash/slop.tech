import {
  handleDispatch,
  kvRouteStore,
  sweep,
  type DurableNamespaceLike,
  memoryMeteringSink,
  type DispatchEnv,
  type DispatchWorkerFetcher,
  type ExecutionContextLike,
} from "../src/index.ts";
import { recordRoomFromEnv } from "../src/platform.ts";

export { AppStore } from "../src/index.ts";

interface KvWritable {
  readonly get: (key: string, type: "text") => Promise<string | null>;
  readonly put: (key: string, value: string) => Promise<void>;
  readonly list: (options: { readonly prefix: string; readonly cursor?: string }) => Promise<{ readonly keys: ReadonlyArray<{ readonly name: string }>; readonly list_complete: boolean; readonly cursor?: string }>;
  readonly delete: (key: string) => Promise<void>;
}

interface TestDispatchEnv extends Pick<DispatchEnv, "ROUTES_DB" | "PREVIEW_PASS_SECRET" | "CONTROL_ORIGIN" | "DOMAIN"> {
  readonly ROUTES?: KvWritable;
  readonly TENANT?: DispatchWorkerFetcher;
  readonly APP_STORES?: DurableNamespaceLike;
  readonly EMAIL_API?: string;
  readonly CF_EMAIL_TOKEN?: string;
  readonly CF_ACCOUNT_ID?: string;
}

const telemetry = memoryMeteringSink();

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

export default {
  async fetch(request: Request, env: TestDispatchEnv, ctx?: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/__test/health" && request.method === "GET") {
      return json({ ok: true, hasKv: Boolean(env.ROUTES), hasTenant: Boolean(env.TENANT), hasStores: Boolean(env.APP_STORES) });
    }
    if (url.pathname === "/__test/telemetry" && request.method === "GET") {
      return json({ usage: telemetry.usage, logs: telemetry.logs });
    }
    if (url.pathname === "/__test/route" && request.method === "POST") {
      const body = (await request.json()) as { readonly key: string; readonly record: unknown };
      if (env.ROUTES === undefined) return json({ ok: false, error: "store_unavailable" }, 500);
      await env.ROUTES.put(body.key, JSON.stringify(body.record));
      return json({ ok: true, key: body.key });
    }

    if (url.pathname === "/__test/sweep" && request.method === "POST") {
      return json({ erased: await sweep({ DISPATCHER: { get: () => ({ fetch: async () => new Response(null, { status: 404 }) }) }, ...(env.ROUTES === undefined ? {} : { ROUTES: env.ROUTES }), ...(env.APP_STORES === undefined ? {} : { APP_STORES: env.APP_STORES }) }) });
    }

    if (url.pathname === "/__test/rooms-before-plans" && request.method === "POST") {
      const db = env.ROUTES_DB;
      if (db === undefined) return json({ ok: false, error: "rooms_unavailable" }, 500);
      await db.exec("DROP TABLE IF EXISTS app_rooms");
      await db.exec("CREATE TABLE app_rooms (app TEXT NOT NULL, part TEXT NOT NULL, bytes INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (app, part))");
      await db.prepare("INSERT INTO app_rooms (app, part, bytes, at) VALUES (?, ?, ?, ?)").bind("org_acme/prj_old", "published", 4096, 1).run();
      const fresh = () => ({ exec: (sql: string) => db.exec(sql), prepare: (sql: string) => db.prepare(sql) });
      await recordRoomFromEnv({ DISPATCHER: { get: () => ({ fetch: async () => new Response(null, { status: 404 }) }) }, ROUTES_DB: fresh() })({ app: "org_acme/prj_old", part: "preview", bytes: 8192, kept: 2048, at: 2 });
      await recordRoomFromEnv({ DISPATCHER: { get: () => ({ fetch: async () => new Response(null, { status: 404 }) }) }, ROUTES_DB: fresh() })({ app: "org_acme/prj_old", part: "published", bytes: 4096, kept: 4096, at: 3 });
      return json(await db.prepare("SELECT app, part, bytes, kept, at FROM app_rooms ORDER BY part").bind().all());
    }

    const testHost = request.headers.get("x-test-host");
    const headers = new Headers(request.headers);
    headers.delete("x-test-host");
    const targetUrl = testHost !== null && testHost !== "" ? `https://${testHost}${url.pathname}${url.search}` : request.url;
    if (testHost !== null && testHost !== "") headers.set("host", testHost);
    const rewritten = new Request(targetUrl, {
      method: request.method,
      headers,
      body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    });

    const dispatchEnv: DispatchEnv = {
      DISPATCHER: {
        get: (scriptName) => ({
          fetch: async (forwarded) => {
            if (env.TENANT === undefined || !scriptName.startsWith("tenant-")) throw new Error(`worker ${scriptName} not found`);
            return env.TENANT.fetch(forwarded);
          },
        }),
      },
      CONTROL: {
        fetch: async (asked) => {
          if (asked.headers.has("cookie") || asked.headers.has("authorization")) return json({ error: "unexpected_credentials" }, 403);
          const host = new URL(asked.url).searchParams.get("host") ?? "";
          return host === `recipe.${env.DOMAIN}` ? json({ app: "Recipes <3", maker: "Ada", address: host, part: "published" }) : json({ error: "not_found" }, 404);
        },
      },
      ...(env.ROUTES === undefined ? {} : { ROUTE_STORE: kvRouteStore(env.ROUTES) }),
      ROUTES_DB: env.ROUTES_DB,
      PREVIEW_PASS_SECRET: env.PREVIEW_PASS_SECRET,
      CONTROL_ORIGIN: env.CONTROL_ORIGIN,
      DOMAIN: env.DOMAIN,
      ...(env.APP_STORES === undefined ? {} : { APP_STORES: env.APP_STORES }),
      ...(env.EMAIL_API === undefined ? {} : { EMAIL_API: env.EMAIL_API }),
      ...(env.CF_EMAIL_TOKEN === undefined ? {} : { CF_EMAIL_TOKEN: env.CF_EMAIL_TOKEN }),
      ...(env.CF_ACCOUNT_ID === undefined ? {} : { CF_ACCOUNT_ID: env.CF_ACCOUNT_ID }),
      METERING_SINK: telemetry,
    };

    return handleDispatch(rewritten, dispatchEnv, ctx);
  },
};
