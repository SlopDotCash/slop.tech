import { handleDispatch } from "./dispatch.vibe"
import { appStoresFromEnv, clockNow, recordRoomFromEnv, type DispatchEnv, type ExecutionContextLike, type WebRequest, type WebResponse } from "./platform.ts"
import { sweepErased, type KvSweepable } from "./sweep.ts"

export { DEFAULT_DOMAIN, parseDispatchHost, type ParsedHost, type Part } from "./hostname.ts"
export {
  LOG_RETENTION_MS,
  analyticsEngineSink,
  buildLogEntry,
  estimateCpuMs,
  logLevelForStatus,
  memoryMeteringSink,
  prepareEgressMeasure,
  type AnalyticsEngineDataPoint,
  type AnalyticsEngineLike,
  type LogEntry,
  type MemoryMeteringSink,
  type MeteringSink,
  type UsageEvent,
  type UsageOutcome,
} from "./metering.ts"
export {
  kvRouteStore,
  memoryRouteStore,
  resolveRoute,
  routeKeys,
  type AppRoute,
  type DomainRoute,
  type KvNamespaceLike,
  type MemoryRouteStore,
  type NameRoute,
  type Resolved,
  type RouteEnv,
  type RouteStore,
} from "./routes.ts"
export {
  checkedLifeMs,
  cookieOf,
  keepPass,
  keptLifeMs,
  makerCookie,
  makerPath,
  makerTicketPath,
  makePuzzle,
  mintPass,
  nonceCookie,
  nonceCookieFor,
  nonceDigest,
  openKept,
  passCookie,
  passLifeMs,
  pathBack,
  ticketPath,
  ticketRoute,
  workedPuzzle,
  type KeptPass,
  type PassPurpose,
  type PreviewPass,
} from "./pass.ts"
export {
  escapeHtml,
  filterCookieHeader,
  hostOnlyCookies,
  isWebSocketUpgrade,
  refusalResponse,
  sanitizeForwardHeaders,
  sanitizeForwardRequest,
  type RefusalSpec,
} from "./security.ts"
export {
  type CardCache,
  type DispatchEnv,
  type DispatchNamespaceBinding,
  type DispatchWorkerFetcher,
  type ExecutionContextLike,
  type Served,
  type WebRequest,
  type WebResponse,
} from "./platform.ts"
export { dispatchEffect, handleDispatch } from "./dispatch.vibe"
export { answerApp, answerStore, appAddress, appCookie, eraseApp, isAppData, placeOf, problem, routeOf, sqlAppStores, storeHeader, type Answering, type AppStores, type StoreEnv, type StoreFetcher } from "./api.ts"
export { reportUrl } from "./bar.ts"
export { AppStore, durableAppStores, durableSql, type DurableNamespaceLike, type DurableStateLike } from "./appStore.ts"
export { add, askLink, erase, list, ready, useLink, visitorOf, type Sql, type SqlRow, type SqlValue, type WireRecord } from "./store.ts"
export { eraseAfterMs, sweepErased, type KvSweepable } from "./sweep.ts"

export async function sweep(env: DispatchEnv): Promise<ReadonlyArray<string>> {
  const stores = appStoresFromEnv(env)
  const kv = env.ROUTES
  const list = kv?.list
  const drop = kv?.delete
  if (stores === undefined || kv === undefined || list === undefined || drop === undefined) return []
  const sweepable: KvSweepable = { get: (key, type) => kv.get(key, type), list: (options) => list.call(kv, options), delete: (key) => drop.call(kv, key) }
  return sweepErased(sweepable, stores, clockNow(env), recordRoomFromEnv(env))
}

export default {
  fetch(request: WebRequest, env: DispatchEnv, ctx?: ExecutionContextLike): Promise<WebResponse> {
    return handleDispatch(request, env, ctx)
  },
  scheduled(_event: unknown, env: DispatchEnv, ctx: ExecutionContextLike): void {
    ctx.waitUntil(sweep(env))
  },
}
