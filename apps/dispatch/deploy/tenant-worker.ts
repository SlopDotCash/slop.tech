import type { DispatchRouteDatabase } from "../src/index.ts";

export default {
  async fetch(request: Request, env: { DB: DispatchRouteDatabase; SHA: string }): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/orders") {
      await env.DB.prepare("CREATE TABLE IF NOT EXISTS orders (item TEXT NOT NULL, revision TEXT NOT NULL)").bind().run();
      if (request.method === "POST") {
        await env.DB.prepare("INSERT INTO orders VALUES (?, ?)").bind(await request.text(), env.SHA).run();
      }
      const row = await env.DB.prepare("SELECT json_group_array(json_array(item, revision) ORDER BY rowid) AS orders FROM orders")
        .bind().first<{ orders: string }>();
      return new Response(row?.orders, { headers: { "content-type": "application/json", "x-slop-revision": env.SHA } });
    }
    if (url.pathname === "/boom") {
      return new Response("tenant exploded", { status: 500 });
    }
    if (url.pathname === "/ingress") {
      return Response.json({
        tenant: "workerd-tenant",
        forwardedHost: request.headers.get("x-forwarded-host"),
        cookie: request.headers.get("cookie"),
        authorization: request.headers.get("authorization"),
      }, { headers: { "set-cookie": "test=tenant; Domain=slop.tech" } });
    }
    return new Response(
      JSON.stringify({
        ok: true,
        tenant: "workerd-tenant",
        method: request.method,
        pathname: url.pathname,
        forwardedHost: request.headers.get("x-forwarded-host"),
        vibecloudEnv: request.headers.get("x-vibecloud-env"),
        spoofedOrg: request.headers.get("x-vibecloud-org"),
        cookie: request.headers.get("cookie"),
      }),
      {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8" },
      },
    );
  },
};
