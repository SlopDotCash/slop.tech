import type { RouteEnv } from "./routes.ts"

const STRIPPED_HEADERS = new Set([
  "x-forwarded-host",
  "x-forwarded-proto",
  "x-real-ip",
  "proxy-authorization",
  "x-internal-token",
  "cf-access-jwt-assertion",
  "cf-access-authenticated-user-email",
  "cf-access-client-id",
  "cf-access-client-secret",
])

const STRIPPED_HEADER_PREFIXES = ["x-slop-", "x-vc-"]

const STRIPPED_COOKIES = new Set([
  "__host-vc_session",
  "__secure-vc_session",
  "vc_session",
  "vc_auth",
  "vc_csrf",
  "vc_preview_token",
])

const STRIPPED_COOKIE_PREFIXES = [
  "__host-slop",
  "vc_internal_",
  "better-auth.",
  "__secure-better-auth.",
  "__host-better-auth.",
]

const SLOP_AUTH_TOKEN_PREFIXES = ["vc_run_", "vc_staff_", "vc_rev_", "vcc1."]

/** @throws {never} */
export function isSlopAuthHeader(value: string): boolean {
  const trimmed = value.trim()
  const lower = trimmed.toLowerCase()
  const token = lower.startsWith("bearer ") ? trimmed.slice(7).trim() : trimmed
  return SLOP_AUTH_TOKEN_PREFIXES.some((prefix) => token.startsWith(prefix))
}

/** @throws {never} */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
}

/** @throws {never} */
export function isWebSocketUpgrade(request: Request): boolean {
  return request.headers.get("upgrade")?.toLowerCase() === "websocket"
}

/** @throws {never} */
export function filterCookieHeader(rawCookie: string): string | undefined {
  const kept: Array<string> = []
  for (const part of rawCookie.split(";")) {
    const trimmed = part.trim()
    if (trimmed === "") continue
    const eq = trimmed.indexOf("=")
    const name = (eq < 0 ? trimmed : trimmed.slice(0, eq)).trim().toLowerCase()
    if (isPlatformCookie(name)) continue
    kept.push(trimmed)
  }
  return kept.length > 0 ? kept.join("; ") : undefined
}

/** @throws {never} */
function isPlatformCookie(name: string): boolean {
  const lower = name.trim().toLowerCase()
  return STRIPPED_COOKIES.has(lower) || STRIPPED_COOKIE_PREFIXES.some((prefix) => lower.startsWith(prefix))
}

/** @throws {never} */
function hostOnly(setCookie: string): string | undefined {
  const [pair = "", ...attributes] = setCookie.split(";")
  const eq = pair.indexOf("=")
  if (eq <= 0 || isPlatformCookie(pair.slice(0, eq))) return undefined
  return [pair, ...attributes.filter((attribute) => attribute.trim().split("=")[0]?.trim().toLowerCase() !== "domain")].join(";")
}

/** @throws {never} */
export function hostOnlyCookies(response: Response): Response {
  const set = response.status === 101 ? [] : response.headers.getSetCookie()
  if (set.length === 0) return response
  const headers = new Headers(response.headers)
  headers.delete("set-cookie")
  for (const cookie of set) {
    const kept = hostOnly(cookie)
    if (kept !== undefined) headers.append("set-cookie", kept)
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

/** @throws {never} */
export function framedOnlyHere(response: Response, control: string): Response {
  if (response.status === 101) return response
  const headers = new Headers(response.headers)
  headers.append("content-security-policy", `frame-ancestors 'self' ${URL.parse(control)?.origin ?? ""}`)
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers })
}

/** @throws {never} */
export function sanitizeForwardHeaders(incoming: Headers, verifiedHost: string, proto: string, env: RouteEnv): Headers {
  const out = new Headers()
  incoming.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (STRIPPED_HEADERS.has(lower)) return
    if (STRIPPED_HEADER_PREFIXES.some((prefix) => lower.startsWith(prefix))) return
    if (lower === "authorization" && isSlopAuthHeader(value)) return
    if (lower === "cookie") {
      const cleaned = filterCookieHeader(value)
      if (cleaned !== undefined) out.set("cookie", cleaned)
      return
    }
    out.set(key, value)
  })
  out.set("x-forwarded-host", verifiedHost)
  out.set("x-forwarded-proto", proto)
  out.set("x-slop-env", env)
  return out
}

/** @throws {never} */
export function sanitizeForwardRequest(request: Request, verifiedHost: string, env: RouteEnv): Request {
  const parsedUrl = new URL(request.url)
  const proto = parsedUrl.protocol.replace(/:$/, "") || "https"
  const headers = sanitizeForwardHeaders(request.headers, verifiedHost, proto, env)
  const hasBody = request.method !== "GET" && request.method !== "HEAD" && request.body !== null
  return new Request(request.url, {
    method: request.method,
    headers,
    ...(hasBody ? { body: request.body, duplex: "half" } : {}),
    redirect: "manual",
  })
}

/** @throws {never} */
function wantsJson(request: Request): boolean {
  const accept = (request.headers.get("accept") ?? "").toLowerCase()
  if (accept.includes("application/json") && !accept.includes("text/html")) return true
  return (request.headers.get("x-requested-with") ?? "").toLowerCase() === "xmlhttprequest"
}

export interface RefusalSpec {
  readonly status: number
  readonly code: string
  readonly title: string
  readonly detail: string
  readonly retryAfter?: number
}

/** @throws {never} */
export function forwardResponse(request: Request, host: string): Response {
  const asked = URL.parse(request.url)
  const rest = asked === null ? "/" : `${asked.pathname}${asked.search}`
  return new Response(null, { status: 302, headers: { location: `https://${host}${rest}`, "cache-control": "no-store", "referrer-policy": "no-referrer" } })
}

/** @throws {never} */
export function refusalResponse(request: Request, spec: RefusalSpec): Response {
  const baseHeaders: Record<string, string> = {
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "referrer-policy": "no-referrer",
    ...(spec.retryAfter !== undefined ? { "retry-after": String(spec.retryAfter) } : {}),
  }
  if (wantsJson(request)) {
    return new Response(JSON.stringify({ error: spec.code, title: spec.title, detail: spec.detail }), {
      status: spec.status,
      headers: { ...baseHeaders, "content-type": "application/json; charset=utf-8" },
    })
  }
  const html = [
    "<!doctype html>",
    '<html lang="en">',
    `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(spec.title)} · slop.tech</title></head>`,
    `<body><main><h1>${escapeHtml(spec.title)}</h1><p>${escapeHtml(spec.detail)}</p><footer>slop.tech</footer></main></body>`,
    "</html>",
  ].join("")
  return new Response(html, {
    status: spec.status,
    headers: { ...baseHeaders, "content-type": "text/html; charset=utf-8" },
  })
}
