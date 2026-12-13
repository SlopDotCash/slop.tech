import {
  handleDispatch,
  kvRouteStore,
  memoryMeteringSink,
  type DispatchEnv,
  type DispatchWorkerFetcher,
  type ExecutionContextLike,
} from "../src/index.ts";

interface KvWritable {
  readonly get: (key: string, type: "text") => Promise<string | null>;
  readonly put: (key: string, value: string) => Promise<void>;
}

interface TestDispatchEnv extends Pick<DispatchEnv, "ROUTES_DB" | "PREVIEW_PASS_SECRET" | "CONTROL_ORIGIN" | "DOMAIN"> {
  readonly ROUTES?: KvWritable;
  readonly TENANT?: DispatchWorkerFetcher;
}

const telemetry = memoryMeteringSink();

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });

export default {
  async fetch(request: Request, env: TestDispatchEnv, ctx?: ExecutionContextLike): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/__test/health" && request.method === "GET") {
      return json({ ok: true, hasKv: Boolean(env.ROUTES), hasTenant: Boolean(env.TENANT) });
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
      CONTROL_ORIGIN: "https://slop.tech",
      CONTROL: {
        fetch: async (asked) => {
          if (asked.headers.has("cookie") || asked.headers.has("authorization")) return json({ error: "unexpected_credentials" }, 403);
          const host = new URL(asked.url).searchParams.get("host") ?? "";
          return host === "recipe.slop.tech" ? json({ app: "Recipes <3", maker: "Ada", address: host, part: "published" }) : json({ error: "not_found" }, 404);
        },
      },
      ...(env.ROUTES === undefined ? {} : { ROUTE_STORE: kvRouteStore(env.ROUTES) }),
      ROUTES_DB: env.ROUTES_DB,
      PREVIEW_PASS_SECRET: env.PREVIEW_PASS_SECRET,
      CONTROL_ORIGIN: env.CONTROL_ORIGIN,
      DOMAIN: env.DOMAIN,
      METERING_SINK: telemetry,
    };

    return handleDispatch(rewritten, dispatchEnv, ctx);
  },
};
