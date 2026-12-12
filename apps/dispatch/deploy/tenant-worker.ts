export default {
  fetch(request: Request): Response {
    const url = new URL(request.url);
    if (url.pathname === "/boom") {
      return new Response("tenant exploded", { status: 500 });
    }
    return new Response(
      JSON.stringify({
        ok: true,
        tenant: "workerd-tenant",
        method: request.method,
        pathname: url.pathname,
        forwardedHost: request.headers.get("x-forwarded-host"),
        slopEnv: request.headers.get("x-slop-env"),
        spoofedOrg: request.headers.get("x-slop-org"),
        cookie: request.headers.get("cookie"),
      }),
      {
        status: 200,
        headers: { "content-type": "application/json; charset=utf-8" },
      },
    );
  },
};
