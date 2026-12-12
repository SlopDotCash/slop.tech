export default {
  fetch(request: Request): Response {
    const url = new URL(request.url);
    if (url.pathname === "/boom") {
      return new Response("tenant exploded", { status: 500 });
    }
    if (url.pathname === "/page" || url.pathname === "/download") {
      return new Response("<html><body><h1>Recipes</h1></body></html>", { headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "public, max-age=3600",
        "cdn-cache-control": "max-age=7200",
        etag: '"original"',
        "last-modified": "Tue, 01 Dec 2026 00:00:00 GMT",
        digest: "sha-256=original",
        "content-digest": "sha-256=:original:",
        "repr-digest": "sha-256=:original:",
        ...(url.pathname === "/download" ? { "content-disposition": "attachment" } : {}),
      } });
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
