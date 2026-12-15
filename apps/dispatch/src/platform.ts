import { ids, previewAddress } from "@vc/kit"
import { DEFAULT_DOMAINS, isCustomerHostname, parseDispatchHost, stagingAppPath, type DispatchDomains } from "./hostname.ts"
import {
  analyticsEngineSink,
  buildLogEntry,
  estimateCpuMs,
  prepareEgressMeasure,
  httpMeteringSink,
  type AnalyticsEngineLike,
  type MeteringSink,
  type UsageEvent,
  type UsageOutcome,
} from "./metering.ts"
import {
  customDomainKey,
  d1RouteStore,
  kvRouteStore,
  lookupTenant,
  productionRouteKey,
  lookupPrivatePreview,
  lookupReviewPublication,
  previewAppHost,
  verifiedArtifact,
  withAppSession,
  type D1DatabaseLike,
  type KvNamespaceLike,
  type RouteRecord,
  type PreviewHost,
  type RouteStore,
  type WorkerLimits,
} from "./routes.ts"

export type WebRequest = globalThis.Request
export type WebResponse = globalThis.Response

export interface DispatchWorkerFetcher {
  readonly fetch: (request: WebRequest) => Promise<WebResponse>
}

export interface DispatchNamespaceBinding {
  readonly get: (
    scriptName: string,
    args?: Readonly<Record<string, unknown>>,
    options?: { readonly limits?: WorkerLimits },
  ) => DispatchWorkerFetcher
}

export interface DispatchEnv {
  readonly DISPATCHER: DispatchNamespaceBinding
  readonly ROUTES?: KvNamespaceLike
  readonly ROUTES_DB?: D1DatabaseLike
  readonly ROUTE_STORE?: RouteStore
  readonly USAGE_ANALYTICS?: AnalyticsEngineLike
  readonly METERING_URL?: string
  readonly METERING_TOKEN?: string
  readonly METERING_SINK?: MeteringSink
  readonly PREVIEW_DOMAIN?: string
  readonly PROD_DOMAIN?: string
  readonly STATIC_PRODUCTION_DOMAIN?: string
  readonly DISPATCH_INGRESS_HOST?: string
  readonly CLOCK_NOW?: () => number
}

export interface ExecutionContextLike {
  readonly waitUntil: (promise: Promise<unknown>) => void
  readonly passThroughOnException?: () => void
}

/** @throws {never} */
function domainsFromEnv(env: DispatchEnv): DispatchDomains {
  return {
    previewDomain: env.PREVIEW_DOMAIN !== undefined && env.PREVIEW_DOMAIN !== "" ? env.PREVIEW_DOMAIN : DEFAULT_DOMAINS.previewDomain,
    prodDomain: env.PROD_DOMAIN !== undefined && env.PROD_DOMAIN !== "" ? env.PROD_DOMAIN : DEFAULT_DOMAINS.prodDomain,
    exactHost: env.DISPATCH_INGRESS_HOST?.trim().toLowerCase() || undefined,
  }
}

/** @throws {never} */
function managedProject(orgSlug: string, projectSlug: string) {
  if (!orgSlug.startsWith("org-") || !projectSlug.startsWith("prj-")) return undefined
  const orgId = ids.parse("OrgId", `org_${orgSlug.slice(4).toUpperCase()}`)
  const projectId = ids.parse("ProjectId", `prj_${projectSlug.slice(4).toUpperCase()}`)
  if (!orgId || !projectId) return undefined
  return { kind: "production", mode: "tenant", orgSlug, projectSlug, orgId, projectId } as const
}

const previewAccess = "__Host-slop-preview="

/** @throws {never} */
function applicationIngress(request: WebRequest, host: string, ingress: PreviewHost, path: string) {
  if (!request.url.startsWith(`https://${host}/`)) return undefined
  const entry = path.startsWith("/_slop/")
  if (entry && request.method !== "GET") return undefined
  const cookies = request.headers.get("cookie")?.split(";").map(pair => pair.trim()).filter(pair => pair.startsWith(previewAccess))
  const access = cookies?.length === 1 ? cookies[0]?.slice(previewAccess.length) : undefined
  const address = previewAddress(entry ? request.url : `https://${host}/_slop/${access}/`)
  if (!address?.dedicated || address.ingress !== ingress) return undefined
  return {
    kind: "preview", mode: "application", entry, host, ingress, token: address.token,
    sha: address.sha, review: address.kind === "review", asset: entry ? "/" : path,
  } as const
}

/** @throws {never} */
export function openApplication(target: NonNullable<ReturnType<typeof applicationIngress>>): Response {
  const grant = `${target.review ? "review" : "preview"}/${target.token}/${target.sha}`
  return new Response(null, { status: 303, headers: {
    "set-cookie": `${previewAccess}${grant}; Path=/; Secure; HttpOnly; SameSite=Strict`,
    "location": `https://${target.host}/`, "cache-control": "no-store", "referrer-policy": "no-referrer",
    "x-robots-tag": "noindex, nofollow",
  } })
}

/** @throws {never} */
export function resolveIngress(request: WebRequest, env: DispatchEnv) {
  const domains = domainsFromEnv(env)
  const domain = env.STATIC_PRODUCTION_DOMAIN
  const rawHost = requestHost(request, domain === undefined && domains.exactHost === undefined)
  const path = requestPath(request)
  if (/^app-[a-f0-9]{32}--(?:preview|stage)\.slop\.tech$/.test(rawHost)) {
    const ingress = domains.exactHost
    if (ingress !== "tenant.slop.tech" && ingress !== "tenant-stage.slop.tech") return undefined
    return applicationIngress(request, rawHost, ingress, path)
  }
  if (rawHost.endsWith("--stage.slop.tech")) {
    if (domain !== undefined || domains.exactHost !== "tenant-stage.slop.tech" || !request.url.startsWith(`https://${rawHost}/`)) return undefined
    const stage = /^([a-z0-9]{26})--([a-z0-9]{26})--stage\.slop\.tech$/.exec(rawHost)
    const project = stage && managedProject("org-" + stage[1], "prj-" + stage[2])
    return project ? { ...project, host: rawHost } : undefined
  }
  if (path.startsWith("/_slop/app")) {
    if (domain !== undefined || rawHost !== "tenant-stage.slop.tech" || rawHost !== domains.exactHost ||
        !request.url.startsWith(`https://${rawHost}/`)) return undefined
    const match = /^\/_slop\/app\/(org-[a-z0-9]+)--(prj-[a-z0-9]+)(\/(?:[a-zA-Z0-9_.@-]+\/)*[a-zA-Z0-9_.@-]*)$/.exec(path)
    if (!match?.[1] || !match[2] || !match[3]) return undefined
    const project = managedProject(match[1], match[2])
    if (!project) return undefined
    return { ...project, host: rawHost, asset: match[3], mount: stagingAppPath(project.orgSlug, project.projectSlug) }
  }
  if (path.startsWith("/_slop/preview") || path.startsWith("/_slop/review")) {
    if (rawHost !== domains.exactHost || (rawHost !== "tenant.slop.tech" && rawHost !== "tenant-stage.slop.tech") ||
        !request.url.startsWith(`https://${rawHost}/`)) return undefined
    const match = /^\/_slop\/(?:preview|review)\/([a-f0-9]{64})\/([a-f0-9]{40})(\/(?:[a-zA-Z0-9_.@-]+\/)*[a-zA-Z0-9_.@-]*)$/.exec(path)
    if (!match || !match[1] || !match[2] || !match[3]) return undefined
    return { kind: "preview", mode: "private", host: rawHost, token: match[1], sha: match[2], asset: match[3],
      mount: path.slice(0, -match[3].length) + "/", review: path.startsWith("/_slop/review/") } as const
  }
  if (domain !== undefined && rawHost !== domains.exactHost) {
    const target = parseDispatchHost(rawHost)
    if (domain !== DEFAULT_DOMAINS.prodDomain || !request.url.startsWith(`https://${target.host}/`)) return undefined
    if (target.kind === "custom" && isCustomerHostname(target.host)) return { ...target, mode: "tenant" as const }
    if (target.kind !== "production") return undefined
    const project = managedProject(target.orgSlug, target.projectSlug)
    return project ? { ...project, host: target.host } : undefined
  }
  const target = parseDispatchHost(rawHost, domains)
  if (target.kind === "invalid") return target
  if (target.host === domains.exactHost) return { ...target, mode: "exact" as const }
  if (domains.exactHost !== undefined && target.kind !== "preview") return undefined
  return { ...target, mode: "shared" as const }
}

/** @throws {never} */
function routeStoreFromEnv(env: DispatchEnv, allowPreviewFallback = false): RouteStore | undefined {
  if (env.DISPATCH_INGRESS_HOST) {
    if (env.ROUTES_DB !== undefined) return d1RouteStore(env.ROUTES_DB)
    if (!allowPreviewFallback) return undefined
  }
  if (env.ROUTE_STORE !== undefined) return env.ROUTE_STORE
  if (env.ROUTES !== undefined) return kvRouteStore(env.ROUTES)
  if (env.ROUTES_DB !== undefined) return d1RouteStore(env.ROUTES_DB)
  return undefined
}

/** @throws {never} */
export function meteringSinkFromEnv(env: DispatchEnv): MeteringSink | undefined {
  if (env.METERING_SINK !== undefined) return env.METERING_SINK
  if (env.USAGE_ANALYTICS !== undefined) {
    const httpLog = env.METERING_URL !== undefined && env.METERING_URL !== ""
      ? httpMeteringSink(env.METERING_URL, fetch, env.METERING_TOKEN)
      : undefined
    return analyticsEngineSink(env.USAGE_ANALYTICS, httpLog === undefined ? undefined : (entry) => httpLog.recordLog(entry))
  }
  if (env.METERING_URL !== undefined && env.METERING_URL !== "") {
    return httpMeteringSink(env.METERING_URL, fetch, env.METERING_TOKEN)
  }
  return undefined
}

/** @throws {never} */
export function clockNow(env: DispatchEnv): number {
  try {
    return env.CLOCK_NOW !== undefined ? env.CLOCK_NOW() : Date.now()
  } catch {
    return Date.now()
  }
}

/** @throws {never} */
function requestHost(request: WebRequest, trustHeader = true): string {
  const headerHost = request.headers.get("host")
  if (trustHeader && headerHost !== null) return headerHost
  try {
    return new URL(request.url).host
  } catch {
    return ""
  }
}

/** @throws {never} */
export function requestPath(request: WebRequest): string {
  try {
    return new URL(request.url).pathname || "/"
  } catch {
    return "/"
  }
}

/** @throws {never} */
function unwrapErrorText(error: unknown): string {
  if (error instanceof Error) {
    const cause = (error as { readonly cause?: unknown }).cause
    if (cause !== undefined && cause !== error) return `${error.message} ${unwrapErrorText(cause)}`
    return error.message
  }
  if (typeof error === "object" && error !== null) {
    const rec = error as { readonly cause?: unknown; readonly error?: unknown; readonly message?: unknown }
    if (rec.cause !== undefined) return unwrapErrorText(rec.cause)
    if (rec.error !== undefined) return unwrapErrorText(rec.error)
    if (typeof rec.message === "string") return rec.message
  }
  return String(error)
}

/** @throws {never} */
export function classifyDispatchFailure(error: unknown): { readonly status: number; readonly code: string; readonly title: string; readonly detail: string; readonly logMessage: string } {
  const lower = unwrapErrorText(error).toLowerCase()
  if (lower.includes("not found") || lower.includes("does not exist")) {
    return {
      status: 404,
      code: "deployment_not_found",
      title: "Not Found",
      detail: "No active deployment exists at this address.",
      logMessage: "worker_not_found",
    }
  }
  if (lower.includes("limit") || lower.includes("exceeded") || lower.includes("cpu") || lower.includes("subrequest")) {
    return {
      status: 503,
      code: "worker_limit_exceeded",
      title: "Service Temporarily Overloaded",
      detail: "This application exceeded its per-request resource limit.",
      logMessage: "worker_limit_exceeded",
    }
  }
  return {
    status: 502,
    code: "worker_error",
    title: "Bad Gateway",
    detail: "The application failed to produce a valid response.",
    logMessage: "worker_dispatch_error",
  }
}

export async function invokeUserWorker(env: DispatchEnv, route: RouteRecord, forwarded: WebRequest): Promise<WebResponse> {
  const options = route.limits !== undefined ? { limits: route.limits } : undefined
  const worker = options !== undefined
    ? env.DISPATCHER.get(route.scriptName, {}, options)
    : env.DISPATCHER.get(route.scriptName)
  return worker.fetch(forwarded)
}

export async function lookupRoute(env: DispatchEnv, parsed: Exclude<ReturnType<typeof resolveIngress>, undefined | { readonly kind: "invalid" }>): Promise<RouteRecord | undefined> {
  if (parsed.mode === "private" || parsed.mode === "application") {
    if (!env.ROUTES_DB) return undefined
    const ingress = parsed.mode === "private" ? parsed.host : parsed.ingress
    const route = parsed.review
      ? (await lookupReviewPublication(env.ROUTES_DB, ingress, { token: parsed.token }, clockNow(env)))?.route
      : await lookupPrivatePreview(env.ROUTES_DB, ingress, parsed.token, parsed.sha, clockNow(env))
    if (!route || route.revisionSha !== parsed.sha) return undefined
    if (parsed.mode === "private") return route
    if (!route.scriptName.endsWith("-test") || parsed.host !== await previewAppHost(ingress, parsed.review, parsed.token, parsed.sha)) return undefined
    return withAppSession(route, parsed.host, route.scriptName)
  }
  if (parsed.mode === "tenant") {
    if (!env.ROUTES_DB) return undefined
    const route = await lookupTenant(env.ROUTES_DB, parsed.kind === "custom"
      ? { domain: parsed.host }
      : { route: productionRouteKey(parsed.orgSlug, parsed.projectSlug) }, clockNow(env))
    if (route?.env !== "production" ||
        route.customHostname !== undefined || route.threadId !== undefined ||
        !verifiedArtifact(route.revisionSha, route.scriptName, "production")) return undefined
    if (parsed.kind === "custom") {
      if (!ids.parse("OrgId", route.orgId) || !ids.parse("ProjectId", route.projectId)) return undefined
    } else if (route.orgId !== parsed.orgId || route.projectId !== parsed.projectId) return undefined
    else if (!("mount" in parsed) && route.scriptName.endsWith("-live")) return withAppSession(route, parsed.host, "managed")
    return route
  }
  const store = routeStoreFromEnv(env, parsed.kind === "preview")
  if (!store) return undefined
  if (parsed.kind === "preview") return store.lookupPreview(parsed.orgSlug, parsed.projectSlug, parsed.threadId)
  if (parsed.kind === "production") return store.lookupProduction(parsed.orgSlug, parsed.projectSlug)
  const route = await store.lookupCustomDomain(parsed.host)
  if (parsed.mode === "exact" && route?.customHostname && route.revisionSha) {
    if (!env.ROUTES_DB || route.customHostname !== parsed.host) return undefined
    return lookupTenant(env.ROUTES_DB, { route: customDomainKey(parsed.host) }, clockNow(env))
  }
  return route
}

/** @throws {never} */
export function flushTelemetry(
  sink: MeteringSink | undefined,
  ctx: ExecutionContextLike | undefined,
  route: RouteRecord,
  meta: {
    readonly timestamp: number
    readonly host: string
    readonly method: string
    readonly path: string
    readonly response: Response
    readonly durationMs: number
    readonly websocket: boolean
    readonly outcome: UsageOutcome
    readonly message?: string
  },
): Response {
  if (sink === undefined) return meta.response
  const { response, bytes } = prepareEgressMeasure(meta.response, meta.method, meta.websocket)
  const work = async () => {
    const egressBytes = await bytes
    const event: UsageEvent = {
      timestamp: meta.timestamp,
      orgId: route.orgId,
      projectId: route.projectId,
      scriptName: route.scriptName,
      env: route.env,
      host: meta.host,
      method: meta.method,
      path: meta.path,
      status: response.status,
      durationMs: meta.durationMs,
      estimatedCpuMs: estimateCpuMs(meta.durationMs, response.status, meta.websocket),
      egressBytes,
      websocket: meta.websocket,
      outcome: meta.outcome,
    }
    await Promise.all([
      Promise.resolve(sink.recordUsage(event)).catch(() => undefined),
      Promise.resolve(sink.recordLog(buildLogEntry(event, meta.message))).catch(() => undefined),
    ])
  }
  const safePromise = work().catch(() => undefined)
  if (ctx !== undefined) ctx.waitUntil(safePromise)
  return response
}
