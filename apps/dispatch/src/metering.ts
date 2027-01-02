import type { RouteEnv } from "./routes.ts"

export const LOG_RETENTION_MS = 7 * 24 * 60 * 60 * 1000

export type UsageOutcome = "ok" | "error" | "refused" | "expired"

export interface UsageEvent {
  readonly timestamp: number
  readonly orgId: string
  readonly projectId: string
  readonly scriptName: string
  readonly env: RouteEnv
  readonly host: string
  readonly method: string
  readonly path: string
  readonly status: number
  readonly durationMs: number
  readonly estimatedCpuMs: number
  readonly egressBytes: number
  readonly websocket: boolean
  readonly outcome: UsageOutcome
}

export interface LogEntry {
  readonly timestamp: number
  readonly expiresAt: number
  readonly level: "info" | "warn" | "error"
  readonly orgId: string
  readonly projectId: string
  readonly scriptName: string
  readonly env: RouteEnv
  readonly method: string
  readonly path: string
  readonly status: number
  readonly durationMs: number
  readonly egressBytes: number
  readonly message?: string
}

export interface MeteringSink {
  readonly recordUsage: (event: UsageEvent) => Promise<void> | void
  readonly recordLog: (entry: LogEntry) => Promise<void> | void
}

export interface AnalyticsEngineDataPoint {
  readonly blobs?: ReadonlyArray<string>
  readonly doubles?: ReadonlyArray<number>
  readonly indexes?: ReadonlyArray<string>
}

export interface AnalyticsEngineLike {
  readonly writeDataPoint: (point: AnalyticsEngineDataPoint) => void
}

export interface MemoryMeteringSink extends MeteringSink {
  readonly usage: Array<UsageEvent>
  readonly logs: Array<LogEntry>
  /** @throws {never} */ readonly pruneExpired: (nowMs: number) => number
  /** @throws {never} */ readonly clear: () => void
}

/** @throws {never} */
export function estimateCpuMs(durationMs: number, status: number, websocket: boolean): number {
  if (websocket && status === 101) return Math.max(0.5, Math.min(durationMs, 2))
  return Math.max(0.1, Math.round(durationMs * 0.25 * 100) / 100)
}

/** @throws {never} */
export function prepareEgressMeasure(response: Response, method: string, websocket: boolean) {
  const body: ReadableStream<Uint8Array> | null = response.body
  if (method === "HEAD" || !body || response.status === 204 || response.status === 304 || (websocket && response.status === 101)) {
    return { response, bytes: Promise.resolve(0) }
  }
  const declared = response.headers.get("content-length")
  if (declared !== null && /^\d+$/.test(declared) && Number.isSafeInteger(Number(declared))) {
    return { response, bytes: Promise.resolve(Number(declared)) }
  }
  if (body.locked || response.bodyUsed) return { response, bytes: Promise.resolve(0) }
  const reader = body.getReader()
  const bytes = Promise.withResolvers<number>()
  let delivered = 0
  const measured = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const chunk = await reader.read()
        if (chunk.done) {
          bytes.resolve(delivered)
          controller.close()
        } else {
          controller.enqueue(chunk.value)
          delivered += chunk.value.byteLength
        }
      } catch (error) {
        bytes.resolve(delivered)
        controller.error(error)
      }
    },
    cancel(reason) {
      bytes.resolve(delivered)
      return reader.cancel(reason)
    },
  }, { highWaterMark: 0 })
  return { response: new Response(measured, response), bytes: bytes.promise }
}

/** @throws {never} */
export function logLevelForStatus(status: number): "info" | "warn" | "error" {
  if (status >= 500) return "error"
  if (status >= 400) return "warn"
  return "info"
}

/** @throws {never} */
export function buildLogEntry(event: UsageEvent, message?: string): LogEntry {
  const timestamp = Number.isFinite(event.timestamp) ? event.timestamp : 0
  return {
    timestamp,
    expiresAt: timestamp + LOG_RETENTION_MS,
    level: logLevelForStatus(event.status),
    orgId: event.orgId,
    projectId: event.projectId,
    scriptName: event.scriptName,
    env: event.env,
    method: event.method,
    path: event.path,
    status: event.status,
    durationMs: Number.isFinite(event.durationMs) ? Math.max(0, event.durationMs) : 0,
    egressBytes: Number.isFinite(event.egressBytes) ? Math.max(0, event.egressBytes) : 0,
    ...(message !== undefined ? { message } : {}),
  }
}

/** @throws {never} */
export function analyticsEngineSink(
  dataset: AnalyticsEngineLike,
  logSink?: (entry: LogEntry) => Promise<void> | void,
): MeteringSink {
  return {
    recordUsage: (event) => {
      dataset.writeDataPoint({
        indexes: [event.orgId],
        blobs: [event.orgId, event.projectId, event.scriptName, event.env, event.method, event.path, event.outcome],
        doubles: [1, event.status, event.durationMs, event.estimatedCpuMs, event.egressBytes, event.websocket ? 1 : 0],
      })
    },
    recordLog: async (entry) => {
      if (logSink !== undefined) await logSink(entry)
    },
  }
}

/** @throws {never} */
export function httpMeteringSink(endpoint: string, fetcher: typeof fetch = fetch, authToken?: string): MeteringSink {
  const base = endpoint.replace(/\/+$/, "")
  const headers: Record<string, string> = {
    "content-type": "application/json",
    ...(authToken !== undefined && authToken !== "" ? { authorization: `Bearer ${authToken}` } : {}),
  }
  return {
    recordUsage: async (event) => {
      await fetcher(`${base}/usage`, { method: "POST", headers, body: JSON.stringify(event) })
    },
    recordLog: async (entry) => {
      await fetcher(`${base}/logs`, { method: "POST", headers, body: JSON.stringify(entry) })
    },
  }
}

/** @throws {never} */
export function memoryMeteringSink(): MemoryMeteringSink {
  const usage: Array<UsageEvent> = []
  const logs: Array<LogEntry> = []
  return {
    usage,
    logs,
    recordUsage: (event) => {
      usage.push(event)
    },
    recordLog: (entry) => {
      logs.push(entry)
    },
    pruneExpired: (nowMs) => {
      const before = logs.length
      for (let i = logs.length - 1; i >= 0; i -= 1) {
        const entry = logs[i]
        if (entry !== undefined && entry.expiresAt <= nowMs) logs.splice(i, 1)
      }
      return before - logs.length
    },
    clear: () => {
      usage.length = 0
      logs.length = 0
    },
  }
}
