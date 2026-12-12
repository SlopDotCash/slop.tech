import { handleDispatch } from "./dispatch.vibe"
import type { DispatchEnv, ExecutionContextLike, WebRequest, WebResponse } from "./platform.ts"

export { DEFAULT_DOMAIN, parseDispatchHost, type ParsedHost, type Part } from "./hostname.ts"
export {
  LOG_RETENTION_MS,
  analyticsEngineSink,
  buildLogEntry,
  estimateCpuMs,
  httpMeteringSink,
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
  type KeptPass,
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
  type DispatchEnv,
  type DispatchNamespaceBinding,
  type DispatchWorkerFetcher,
  type ExecutionContextLike,
  type Served,
  type WebRequest,
  type WebResponse,
} from "./platform.ts"
export { dispatchEffect, handleDispatch } from "./dispatch.vibe"

export default {
  fetch(request: WebRequest, env: DispatchEnv, ctx?: ExecutionContextLike): Promise<WebResponse> {
    return handleDispatch(request, env, ctx)
  },
}
