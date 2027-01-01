import type { PreviewHost, RouteEnv, RouteRecord } from "./routes.ts"

export const PREVIEW_TTL_MS = 7 * 24 * 60 * 60 * 1000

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

const STRIPPED_HEADER_PREFIXES = ["x-vibecloud-", "x-vc-"]

const STRIPPED_COOKIES = new Set([
  "__host-vc_session",
  "__secure-vc_session",
  "vc_session",
  "vc_auth",
  "vc_csrf",
  "vc_preview_token",
])

const STRIPPED_COOKIE_PREFIXES = [
  "vc_internal_",
  "better-auth.",
  "__secure-better-auth.",
  "__host-better-auth.",
]

const VIBECLOUD_AUTH_TOKEN_PREFIXES = ["vc_run_", "vc_staff_", "vc_rev_", "vcc1."]

/** @throws {never} */
export function isVibeCloudAuthHeader(value: string): boolean {
  const trimmed = value.trim()
  const lower = trimmed.toLowerCase()
  const token = lower.startsWith("bearer ") ? trimmed.slice(7).trim() : trimmed
  return VIBECLOUD_AUTH_TOKEN_PREFIXES.some((prefix) => token.startsWith(prefix))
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
export function isPreviewExpired(route: RouteRecord, nowMs: number): boolean {
  if (route.env !== "preview") return false
  if (route.expiresAt !== undefined) return nowMs >= route.expiresAt
  if (route.deployedAt !== undefined) return nowMs >= route.deployedAt + PREVIEW_TTL_MS
  return false
}

/** @throws {never} */
export function isWebSocketUpgrade(request: Request): boolean {
  if (request.headers.get("upgrade")?.trim().toLowerCase() !== "websocket") return false
  const connection = request.headers.get("connection") ?? ""
  return connection.split(",").some((token) => token.trim().toLowerCase() === "upgrade")
}

/** @throws {never} */
export function filterCookieHeader(rawCookie: string): string | undefined {
  const kept: Array<string> = []
  for (const part of rawCookie.split(";")) {
    const trimmed = part.trim()
    if (trimmed === "") continue
    const eq = trimmed.indexOf("=")
    const name = (eq < 0 ? trimmed : trimmed.slice(0, eq)).trim().toLowerCase()
    if (STRIPPED_COOKIES.has(name) || STRIPPED_COOKIE_PREFIXES.some((prefix) => name.startsWith(prefix))) continue
    kept.push(trimmed)
  }
  return kept.length > 0 ? kept.join("; ") : undefined
}

/** @throws {never} */
export function sanitizeForwardHeaders(incoming: Headers, verifiedHost: string, proto: string, env: RouteEnv): Headers {
  const out = new Headers()
  incoming.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (STRIPPED_HEADERS.has(lower)) return
    if (STRIPPED_HEADER_PREFIXES.some((prefix) => lower.startsWith(prefix))) return
    if (lower === "authorization" && isVibeCloudAuthHeader(value)) return
    if (lower === "cookie") {
      const cleaned = filterCookieHeader(value)
      if (cleaned !== undefined) out.set("cookie", cleaned)
      return
    }
    out.set(key, value)
  })
  out.set("x-forwarded-host", verifiedHost)
  out.set("x-forwarded-proto", proto)
  out.set("x-vibecloud-env", env)
  return out
}

/** @throws {never} */
export function sanitizeForwardRequest(request: Request, verifiedHost: string, env: RouteEnv, isolated = false): Request {
  const parsedUrl = new URL(request.url)
  const proto = parsedUrl.protocol.replace(/:$/, "") || "https"
  const headers = sanitizeForwardHeaders(request.headers, verifiedHost, proto, env)
  if (isolated) {
    headers.delete("cookie")
    headers.delete("authorization")
  }
  const hasBody = request.method !== "GET" && request.method !== "HEAD" && request.body !== null
  return new Request(request.url, {
    method: request.method,
    headers,
    ...(hasBody ? { body: request.body, duplex: "half" } : {}),
    redirect: "manual",
  })
}

/** @throws {never} */
export function sessionRequestAllowed(request: Request, host: string): boolean {
  const origin = "https://" + host
  const from = request.headers.get("origin")
  const site = request.headers.get("sec-fetch-site")
  if (new URL(request.url).origin !== origin || (from !== null && from !== origin)) return false
  if (request.method === "GET" || request.method === "HEAD") return true
  if (from === null && site === null && !request.headers.has("cookie")) return true
  return from === origin && (site === null || site === "same-origin")
}

type AppSession = NonNullable<RouteRecord["session"]>
const sessionValue = /^[a-zA-Z0-9!#$%&'*+.^_`|~:/=-]{1,3800}$/

/** @throws {never} */
function appCookie(headers: Headers, session: AppSession) {
  const matches = headers.get("cookie")?.split(";").map(pair => pair.trim()).filter(pair => pair.startsWith(session.browser + "="))
  if (matches?.length !== 1) return
  const token = matches[0].slice(session.browser.length + 1)
  return sessionValue.test(token) ? session.app + "=" + token : undefined
}

/** @throws {never} */
function sessionHeader(headers: Headers, session: AppSession) {
  const cookies = headers.getSetCookie().filter(pair => pair.startsWith(session.app + "="))
  if (cookies.length !== 1) return
  const [pair, ...attributes] = cookies[0].split(";").map(value => value.trim())
  const token = pair.slice(session.app.length + 1)
  if ((token && !sessionValue.test(token)) || attributes.some(value => /^domain\s*=/i.test(value))) return
  const age = attributes.find(value => /^max-age=-?\d{1,12}$/i.test(value))?.split("=")[1]
  const expires = attributes.find(value => /^expires=/i.test(value))?.slice(8)
  const expiry = expires ? Date.parse(expires) : NaN
  const lifetime = !token ? "; Max-Age=0" : age ? "; Max-Age=" + age
    : Number.isFinite(expiry) ? "; Expires=" + new Date(expiry).toUTCString() : ""
  const sameSite = attributes.some(value => /^samesite=strict$/i.test(value)) ? "Strict" : "Lax"
  return session.browser + "=" + token + "; Path=/; Secure; HttpOnly; SameSite=" + sameSite + lifetime
}

/** @throws {never} */
export function tenantRequest(request: Request, asset: string | undefined, server: boolean, session?: AppSession): Request {
  const headers = new Headers()
  for (const name of server ? appHeaders : ["accept", "accept-language", "range"]) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  if (request.headers.get("sec-fetch-mode") === "navigate") headers.set("sec-fetch-mode", "navigate")
  const url = new URL(request.url)
  if (session) {
    const site = request.headers.get("sec-fetch-site")
    if (!site || site === "same-origin" || site === "none") {
      const cookie = appCookie(request.headers, session)
      if (cookie) headers.set("cookie", cookie)
    }
    if (request.headers.get("origin") === url.origin) headers.set("origin", url.origin)
  }
  if (asset !== undefined) {
    url.pathname = asset
    if (!server) url.search = ""
  }
  return new Request(url, {
    method: request.method, headers, redirect: "manual",
    ...(server && request.body ? { body: request.body, duplex: "half" } : {}),
  })
}

const appHeaders = ["accept", "accept-language", "range", "content-type", "if-match", "if-none-match", "idempotency-key", "x-app-token", "x-slop-expected-github-id"]
export const appMethods = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"]

/** @throws {never} */
export function appPreflight(request: Request): Response {
  const method = request.headers.get("access-control-request-method") ?? ""
  const requested = request.headers.get("access-control-request-headers")
  if (!appMethods.includes(method) || (requested && requested.split(",").some((name) => !appHeaders.includes(name.trim().toLowerCase())))) {
    return new Response(null, { status: 403, headers: { "cache-control": "no-store" } })
  }
  return new Response(null, { status: 204, headers: {
    "access-control-allow-origin": "*", "access-control-allow-methods": appMethods.join(", "),
    "access-control-allow-headers": appHeaders.join(", "), "cache-control": "no-store",
  } })
}

interface TenantSurface {
  readonly host: string
  readonly sha: string | undefined
  readonly method: string
  readonly preview: PreviewHost | undefined
  readonly mount: string
  readonly dedicated: boolean
  readonly session: AppSession | undefined
  readonly downloads?: true
}

/** @throws {never} */
export function tenantResponse(response: Response, { host, sha, method, preview, mount, dedicated, session, downloads }: TenantSurface): Response {
  if (!sha || response.headers.get("x-slop-revision") !== sha || response.status < 200 || (response.status >= 300 && response.status < 400)) {
    return new Response(null, { status: 502, headers: { "cache-control": "no-store" } })
  }
  const files = dedicated && session && downloads
  const origin = `https://${host}${mount}`
  const ancestor = !preview ? "'none'" : preview === "tenant.slop.tech" ? "https://slop.tech" : "https://staging.slop.tech"
  const headers = new Headers({
    ...(dedicated ? { "origin-agent-cluster": "?1" } : { "access-control-allow-origin": "*" }),
    "cache-control": "no-store",
    "content-security-policy": [
      dedicated ? "sandbox allow-scripts allow-forms allow-same-origin" + (files ? " allow-downloads" : "") : "sandbox allow-scripts allow-forms",
      "default-src 'none'", "worker-src 'none'", `frame-ancestors ${ancestor}`, "form-action 'none'", "base-uri 'none'",
      `script-src ${origin} 'unsafe-inline'`, `style-src ${origin} 'unsafe-inline'`, `connect-src ${origin}`,
      `img-src ${origin} data: blob:`, `font-src ${origin} data:`, `media-src ${origin} blob:`,
    ].join("; "),
    "referrer-policy": "no-referrer",
    "x-content-type-options": "nosniff",
    "x-slop-revision": sha,
  })
  if (preview) headers.set("x-robots-tag", "noindex, nofollow")
  if (files && method === "GET" && response.status === 200 &&
      response.headers.get("content-type") === "application/octet-stream" &&
      response.headers.get("content-disposition") === "attachment") headers.set("content-disposition", "attachment")
  if (session) {
    const cookie = sessionHeader(response.headers, session)
    if (cookie) headers.set("set-cookie", cookie)
  }
  for (const name of ["content-type", "content-encoding", "content-range", "accept-ranges", "etag", "retry-after"]) {
    const value = response.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  return new Response(method === "HEAD" ? null : response.body, { status: response.status, headers })
}

/** @throws {never} */
export function isolatedStaticResponse(response: Response): Response {
  if (response.status < 200) return new Response(null, { status: 502, headers: { "x-robots-tag": "noindex" } })
  const output = new Response(response.body, response)
  output.headers.delete("set-cookie")
  output.headers.set("x-robots-tag", "noindex")
  return output
}

/** @throws {never} */
export function previewEmbeddableResponse(response: Response): Response {
  const xfo = response.headers.get("x-frame-options")
  if (xfo === null || !/deny/i.test(xfo)) return response
  const output = new Response(response.body, response)
  output.headers.delete("x-frame-options")
  return output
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

export interface LifecycleGuardResult {
  readonly allowed: boolean
  readonly refusal?: RefusalSpec
  readonly outcome?: "expired" | "refused"
}

/** @throws {never} */
export function evaluateLifecycleGuard(route: RouteRecord, nowMs: number): LifecycleGuardResult {
  if (route.status === "deleted") {
    return {
      allowed: false,
      outcome: "refused",
      refusal: {
        status: 404,
        code: "project_deleted",
        title: "Not Found",
        detail: "This deployment is no longer available.",
      },
    }
  }
  if (route.status === "awaiting_dns") {
    return {
      allowed: false,
      outcome: "refused",
      refusal: {
        status: 404,
        code: "domain_not_verified",
        title: "Domain Pending Verification",
        detail: "This custom domain is waiting for DNS verification before serving traffic.",
      },
    }
  }
  if (route.status === "suspended") {
    return {
      allowed: false,
      outcome: "refused",
      refusal: {
        status: 503,
        code: "org_suspended",
        title: "Service Temporarily Unavailable",
        detail: "This application is currently unavailable.",
        retryAfter: 300,
      },
    }
  }
  if (route.status === "stopped") {
    return {
      allowed: false,
      outcome: "refused",
      refusal: {
        status: 503,
        code: "production_stopped",
        title: "Application Stopped",
        detail: "Production traffic is currently paused for this application.",
        retryAfter: 300,
      },
    }
  }
  if (isPreviewExpired(route, nowMs)) {
    return {
      allowed: false,
      outcome: "expired",
      refusal: {
        status: 410,
        code: "preview_expired",
        title: "Preview Expired",
        detail: "This preview expired after 7 days without a new deploy. Push or redeploy the thread to revive it.",
      },
    }
  }
  return { allowed: true }
}
