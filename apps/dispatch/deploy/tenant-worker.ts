export default {
  fetch(request: Request): Response {
    const url = new URL(request.url);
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
