import { handleDispatch } from "./dispatch.vibe"
import type { DispatchEnv, ExecutionContextLike, WebRequest, WebResponse } from "./platform.ts"

export { DEFAULT_DOMAINS, canonicalScriptName, isCustomerHostname, parseDispatchHost, stagingAppPath, type DispatchDomains, type ParsedHost } from "./hostname.ts"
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
  customDomainKey,
  d1PreviewRouteStore,
  d1ReleaseRouteStore,
  d1RouteStore,
  decodeRouteRecord,
  ensureDomainAliases,
  issuePrivatePreview,
  lookupReviewPublication,
  kvRouteStore,
  lookupTenant,
  memoryRouteStore,
  previewRouteKey,
  productionRouteKey,
  registerPrivatePreview,
  revokeMemberPreviews,
  storeProductionPolicy,
  storeProjectPolicy,
  storeReviewPublication,
  verifiedArtifact,
  type D1DatabaseLike,
  type D1StatementLike,
  type DispatchRouteDatabase,
  type KvNamespaceLike,
  type MemoryRouteStore,
  type PreviewRouteStore,
  type PreviewHost,
  type ReviewPublication,
  type ReleaseIntent,
  type ReleaseRoute,
  type ReleaseRouteStore,
  type RouteEnv,
  type RouteRecord,
  type RouteStatus,
  type RouteStore,
  type WorkerLimits,
} from "./routes.ts"
export {
  PREVIEW_TTL_MS,
  escapeHtml,
  evaluateLifecycleGuard,
  filterCookieHeader,
  isPreviewExpired,
  isWebSocketUpgrade,
  previewEmbeddableResponse,
  refusalResponse,
  sanitizeForwardHeaders,
  sanitizeForwardRequest,
  type LifecycleGuardResult,
  type RefusalSpec,
} from "./security.ts"
export {
  type DispatchEnv,
  type DispatchNamespaceBinding,
  type DispatchWorkerFetcher,
  type ExecutionContextLike,
  type WebRequest,
  type WebResponse,
} from "./platform.ts"
export { dispatchEffect, handleDispatch } from "./dispatch.vibe"

export default {
  fetch(request: WebRequest, env: DispatchEnv, ctx?: ExecutionContextLike): Promise<WebResponse> {
    return handleDispatch(request, env, ctx)
  },
}
