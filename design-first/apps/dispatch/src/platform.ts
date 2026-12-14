import { makeAppRooms } from "@vc/hosting"
import { DEFAULT_DOMAIN } from "./hostname.ts"
import {
  analyticsEngineSink,
  buildLogEntry,
  estimateCpuMs,
  type AnalyticsEngineLike,
  type MeteringSink,
  type UsageEvent,
  type UsageOutcome,
} from "./metering.ts"
import type { AppStores, StoreEnv } from "./api.ts"
import { durableAppStores, type DurableNamespaceLike } from "./appStore.ts"
import type { KvSweepable } from "./sweep.ts"
import { kvRouteStore, type KvNamespaceLike, type RouteEnv, type RouteStore } from "./routes.ts"
import { passLifeMs } from "./pass.ts"

export type WebRequest = globalThis.Request
export type WebResponse = globalThis.Response

export interface DispatchWorkerFetcher {
  readonly fetch: (request: WebRequest) => Promise<WebResponse>
}

export interface CardCache {
  readonly match: (request: WebRequest) => Promise<WebResponse | undefined>
  readonly put: (request: WebRequest, response: WebResponse) => Promise<void>
}

export interface DispatchNamespaceBinding {
  readonly get: (scriptName: string) => DispatchWorkerFetcher
}

export interface Served {
  readonly org: string
  readonly project: string
  readonly script: string
  readonly env: RouteEnv
}

interface PreviewDatabase {
  readonly exec: (sql: string) => Promise<unknown>
  readonly prepare: (sql: string) => {
    readonly bind: (...values: (string | number)[]) => {
      readonly run: () => Promise<unknown>
      readonly first: (column: string) => Promise<unknown>
      readonly all: () => Promise<{ readonly results: ReadonlyArray<Record<string, unknown>> }>
    }
  }
}

export interface DispatchEnv extends StoreEnv {
  readonly ROUTES_DB?: PreviewDatabase
  readonly DISPATCHER: DispatchNamespaceBinding
  readonly APP_STORES?: DurableNamespaceLike
  readonly APP_STORE_HOST?: AppStores
  readonly ROUTES?: KvNamespaceLike & Partial<Pick<KvSweepable, "list" | "delete">>
  readonly ROUTE_STORE?: RouteStore
  readonly USAGE_ANALYTICS?: AnalyticsEngineLike
  readonly METERING_SINK?: MeteringSink
  readonly DOMAIN?: string
  readonly CONTROL_ORIGIN?: string
  readonly CONTROL?: DispatchWorkerFetcher
  readonly CARD_CACHE?: CardCache
  readonly PREVIEW_PASS_SECRET?: string
}

export interface ExecutionContextLike {
  readonly waitUntil: (promise: Promise<unknown>) => void
  readonly passThroughOnException?: () => void
}

/** @throws {never} */
export function domainFromEnv(env: DispatchEnv): string {
  return env.DOMAIN !== undefined && env.DOMAIN !== "" ? env.DOMAIN : DEFAULT_DOMAIN
}

/** @throws {never} */
export function controlFromEnv(env: DispatchEnv): string {
  return env.CONTROL_ORIGIN !== undefined && env.CONTROL_ORIGIN !== "" ? env.CONTROL_ORIGIN : `https://${domainFromEnv(env)}`
}

/** @throws {never} */
export function controlFetcherFromEnv(env: DispatchEnv): DispatchWorkerFetcher {
  return env.CONTROL ?? { fetch: (request) => fetch(request) }
}

/** @throws {never} */
function isCardCache(found: unknown): found is CardCache {
  return typeof found === "object" && found !== null && "match" in found && typeof found.match === "function" && "put" in found && typeof found.put === "function"
}

/** @throws {never} */
export function cardCacheFromEnv(env: DispatchEnv): CardCache | undefined {
  if (env.CARD_CACHE !== undefined) return env.CARD_CACHE
  const storage: unknown = Reflect.get(globalThis, "caches")
  const found: unknown = typeof storage === "object" && storage !== null ? Reflect.get(storage, "default") : undefined
  return isCardCache(found) ? found : undefined
}

/** @throws {never} */
export function routeStoreFromEnv(env: DispatchEnv): RouteStore | undefined {
  if (env.ROUTE_STORE !== undefined) return env.ROUTE_STORE
  if (env.ROUTES !== undefined) return kvRouteStore(env.ROUTES)
  return undefined
}

/** @throws {never} */
export function appStoresFromEnv(env: DispatchEnv): AppStores | undefined {
  if (env.APP_STORE_HOST !== undefined) return env.APP_STORE_HOST
  return env.APP_STORES === undefined ? undefined : durableAppStores(env.APP_STORES)
}

/** @throws {never} */
export function meteringSinkFromEnv(env: DispatchEnv): MeteringSink | undefined {
  if (env.METERING_SINK !== undefined) return env.METERING_SINK
  return env.USAGE_ANALYTICS === undefined ? undefined : analyticsEngineSink(env.USAGE_ANALYTICS)
}

export type KeepRoom = (room: { readonly app: string; readonly part: "preview" | "published"; readonly bytes: number; readonly kept: number; readonly at: number }) => Promise<void>

const tablesMade = new WeakMap<PreviewDatabase, Set<string>>()

async function madeOnce(db: PreviewDatabase, table: string, make: (db: PreviewDatabase) => Promise<unknown>): Promise<void> {
  const made = tablesMade.get(db) ?? new Set<string>()
  if (made.has(table)) return
  await make(db)
  tablesMade.set(db, made.add(table))
}

const redemptionsTable = "CREATE TABLE IF NOT EXISTS preview_redemptions (host TEXT, nonce TEXT, expires INTEGER NOT NULL, PRIMARY KEY(host, nonce));\nCREATE INDEX IF NOT EXISTS preview_expirations ON preview_redemptions(expires)"

/** @throws {never} */
export function recordRoomFromEnv(env: DispatchEnv): KeepRoom {
  const db = env.ROUTES_DB
  return async ({ app, part, bytes, kept, at }) => {
    if (db === undefined) return
    await madeOnce(db, "app_rooms", makeAppRooms)
    await db.prepare("INSERT INTO app_rooms (app, part, bytes, kept, at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (app, part) DO UPDATE SET bytes = excluded.bytes, kept = excluded.kept, at = excluded.at WHERE excluded.at >= app_rooms.at")
      .bind(app, part, bytes, kept, at).run()
  }
}

/** @throws {never} */
export function keepRoomFromEnv(env: DispatchEnv, ctx?: ExecutionContextLike): KeepRoom {
  const record = recordRoomFromEnv(env)
  const kept = (room: Parameters<KeepRoom>[0]) => record(room).catch(() => undefined)
  if (ctx === undefined) return kept
  return (room) => {
    ctx.waitUntil(kept(room))
    return Promise.resolve()
  }
}

export type TakeOnce = (taken: { readonly host: string; readonly nonce: string; readonly until: number }) => Promise<boolean | undefined>

/** @throws {never} */
export function takeOnceFromEnv(env: DispatchEnv, now: number): TakeOnce {
  const db = env.ROUTES_DB
  return async ({ host, nonce, until }) => {
    if (db === undefined) return undefined
    try {
      await madeOnce(db, "preview_redemptions", (made) => made.exec(redemptionsTable))
      await db.prepare("DELETE FROM preview_redemptions WHERE rowid IN (SELECT rowid FROM preview_redemptions WHERE expires <= ? ORDER BY expires LIMIT 64)").bind(now - passLifeMs).run()
      const saved = await db.prepare("INSERT INTO preview_redemptions(host, nonce, expires) VALUES (?, ?, ?) ON CONFLICT(host, nonce) DO NOTHING RETURNING 1 AS accepted")
        .bind(host, nonce, until).first("accepted")
      return saved === 1
    } catch {
      return undefined
    }
  }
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
export function requestHost(request: WebRequest): string {
  const headerHost = request.headers.get("host")
  if (headerHost !== null) return headerHost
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

export async function invokeUserWorker(env: DispatchEnv, served: Served, forwarded: WebRequest): Promise<WebResponse> {
  return env.DISPATCHER.get(served.script).fetch(forwarded)
}

/** @throws {never} */
export function flushTelemetry(
  sink: MeteringSink | undefined,
  ctx: ExecutionContextLike | undefined,
  route: Served,
  meta: {
    readonly timestamp: number
    readonly host: string
    readonly method: string
    readonly path: string
    readonly status: number
    readonly durationMs: number
    readonly websocket: boolean
    readonly outcome: UsageOutcome
    readonly readEgress: () => Promise<number>
    readonly message?: string
  },
): void {
  if (sink === undefined) return
  const work = async () => {
    const egressBytes = await meta.readEgress()
    const event: UsageEvent = {
      timestamp: meta.timestamp,
      orgId: route.org,
      projectId: route.project,
      scriptName: route.script,
      env: route.env,
      host: meta.host,
      method: meta.method,
      path: meta.path,
      status: meta.status,
      durationMs: meta.durationMs,
      estimatedCpuMs: estimateCpuMs(meta.durationMs, meta.status, meta.websocket),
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
}
