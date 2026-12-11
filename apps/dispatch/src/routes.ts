export type RouteEnv = "preview" | "production"

export type RouteStatus = "active" | "stopped" | "suspended" | "deleted" | "awaiting_dns"

export interface WorkerLimits {
  readonly cpuMs?: number
  readonly subRequests?: number
}

export interface RouteRecord {
  readonly orgId: string
  readonly projectId: string
  readonly scriptName: string
  readonly revisionSha?: string
  readonly env: RouteEnv
  readonly status: RouteStatus
  readonly threadId?: string
  readonly deployedAt?: number
  readonly expiresAt?: number
  readonly customHostname?: string
  readonly limits?: WorkerLimits
}

export interface RouteStore {
  readonly lookupCustomDomain: (hostname: string) => Promise<RouteRecord | undefined>
  readonly lookupPreview: (orgSlug: string, projectSlug: string, threadId: string) => Promise<RouteRecord | undefined>
  readonly lookupProduction: (orgSlug: string, projectSlug: string) => Promise<RouteRecord | undefined>
}

export interface KvNamespaceLike {
  readonly get: (key: string, type?: "text" | "json") => Promise<unknown>
}

export interface D1StatementLike {
  readonly bind: (...values: ReadonlyArray<unknown>) => {
    readonly first: <T = Record<string, unknown>>() => Promise<T | null>
  }
}

export interface D1DatabaseLike {
  readonly prepare: (query: string) => D1StatementLike
}

export interface DispatchRouteDatabase extends D1DatabaseLike {
  readonly prepare: (query: string) => {
    readonly bind: (...values: ReadonlyArray<unknown>) => {
      readonly first: <T = Record<string, unknown>>() => Promise<T | null>
      readonly run: () => Promise<unknown>
    }
  }
}

export type ReleaseRoute = {
  readonly kind: "production"
  readonly orgSlug: string
  readonly projectSlug: string
} | {
  readonly kind: "custom"
  readonly hostname: string
}

export interface ReleaseIntent {
  readonly id: string
  readonly route: ReleaseRoute
  readonly sha: string
  readonly generation: number
}

export interface ReleaseRouteStore {
  readonly reserve: (intent: ReleaseIntent) => Promise<void>
  readonly activate: (intent: ReleaseIntent, record: RouteRecord) => Promise<RouteRecord | undefined>
}

export interface PreviewRouteStore {
  readonly setPreview: (orgSlug: string, projectSlug: string, threadId: string, record: RouteRecord) => Promise<void>
  readonly deletePreview: (orgSlug: string, projectSlug: string, threadId: string) => Promise<void>
}

export interface MemoryRouteStore extends RouteStore {
  /** @throws {never} */ readonly setCustomDomain: (hostname: string, record: RouteRecord) => void
  /** @throws {never} */ readonly deleteCustomDomain: (hostname: string) => void
  /** @throws {never} */ readonly setPreview: (orgSlug: string, projectSlug: string, threadId: string, record: RouteRecord) => void
  /** @throws {never} */ readonly deletePreview: (orgSlug: string, projectSlug: string, threadId: string) => void
  /** @throws {never} */ readonly setProduction: (orgSlug: string, projectSlug: string, record: RouteRecord) => void
  /** @throws {never} */ readonly deleteProduction: (orgSlug: string, projectSlug: string) => void
  /** @throws {never} */ readonly clear: () => void
}

/** @throws {never} */
export function customDomainKey(hostname: string): string {
  return `domain:${hostname.toLowerCase()}`
}

/** @throws {never} */
export function previewRouteKey(orgSlug: string, projectSlug: string, threadId: string): string {
  return `preview:${orgSlug.toLowerCase()}--${projectSlug.toLowerCase()}--t${threadId.toLowerCase()}`
}

/** @throws {never} */
export function productionRouteKey(orgSlug: string, projectSlug: string): string {
  return `prod:${orgSlug.toLowerCase()}--${projectSlug.toLowerCase()}`
}

/** @throws {never} */
function isRouteEnv(value: unknown): value is RouteEnv {
  return value === "preview" || value === "production"
}

/** @throws {never} */
function isRouteStatus(value: unknown): value is RouteStatus {
  return value === "active" || value === "stopped" || value === "suspended" || value === "deleted" || value === "awaiting_dns"
}

/** @throws {never} */
export function decodeRouteRecord(raw: unknown): RouteRecord | undefined {
  let obj: unknown = raw
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw) as unknown
    } catch {
      return undefined
    }
  }
  if (typeof obj !== "object" || obj === null || Array.isArray(obj)) return undefined
  const rec = obj as Record<string, unknown>
  if (typeof rec.orgId !== "string" || rec.orgId === "") return undefined
  if (typeof rec.projectId !== "string" || rec.projectId === "") return undefined
  if (typeof rec.scriptName !== "string" || rec.scriptName === "") return undefined
  if (!isRouteEnv(rec.env) || !isRouteStatus(rec.status)) return undefined
  const limitsRaw = typeof rec.limits === "object" && rec.limits !== null && !Array.isArray(rec.limits)
    ? (rec.limits as Record<string, unknown>)
    : undefined
  const limits: WorkerLimits | undefined = limitsRaw === undefined
    ? undefined
    : {
        ...(typeof limitsRaw.cpuMs === "number" ? { cpuMs: limitsRaw.cpuMs } : {}),
        ...(typeof limitsRaw.subRequests === "number" ? { subRequests: limitsRaw.subRequests } : {}),
      }
  return {
    orgId: rec.orgId,
    projectId: rec.projectId,
    scriptName: rec.scriptName,
    ...(typeof rec.revisionSha === "string" ? { revisionSha: rec.revisionSha } : {}),
    env: rec.env,
    status: rec.status,
    ...(typeof rec.threadId === "string" ? { threadId: rec.threadId } : {}),
    ...(typeof rec.deployedAt === "number" ? { deployedAt: rec.deployedAt } : {}),
    ...(typeof rec.expiresAt === "number" ? { expiresAt: rec.expiresAt } : {}),
    ...(typeof rec.customHostname === "string" ? { customHostname: rec.customHostname } : {}),
    ...(limits !== undefined ? { limits } : {}),
  }
}

/** @throws {never} */
export function kvRouteStore(kv: KvNamespaceLike): RouteStore {
  const readKey = async (key: string): Promise<RouteRecord | undefined> => {
    const raw = await kv.get(key, "text")
    return decodeRouteRecord(raw)
  }
  return {
    lookupCustomDomain: (hostname) => readKey(customDomainKey(hostname)),
    lookupPreview: (orgSlug, projectSlug, threadId) => readKey(previewRouteKey(orgSlug, projectSlug, threadId)),
    lookupProduction: (orgSlug, projectSlug) => readKey(productionRouteKey(orgSlug, projectSlug)),
  }
}

/** @throws {never} */
export function d1RouteStore(db: D1DatabaseLike): RouteStore {
  const readKey = async (key: string): Promise<RouteRecord | undefined> => {
    const row = await db.prepare("SELECT payload FROM dispatch_routes WHERE route_key = ? LIMIT 1").bind(key).first<{ readonly payload?: unknown }>()
    if (row === null) return undefined
    return decodeRouteRecord(row.payload ?? row)
  }
  return {
    lookupCustomDomain: (hostname) => readKey(customDomainKey(hostname)),
    lookupPreview: (orgSlug, projectSlug, threadId) => readKey(previewRouteKey(orgSlug, projectSlug, threadId)),
    lookupProduction: (orgSlug, projectSlug) => readKey(productionRouteKey(orgSlug, projectSlug)),
  }
}

function publicRouteKey(route: ReleaseRoute): string {
  return route.kind === "custom" ? customDomainKey(route.hostname) : productionRouteKey(route.orgSlug, route.projectSlug)
}

export async function d1ReleaseRouteStore(db: DispatchRouteDatabase): Promise<ReleaseRouteStore> {
  await db.prepare("CREATE TABLE IF NOT EXISTS dispatch_routes (route_key TEXT PRIMARY KEY, payload TEXT NOT NULL)").bind().run()
  await db.prepare("CREATE TABLE IF NOT EXISTS dispatch_release_intent (ordinal INTEGER PRIMARY KEY AUTOINCREMENT, route_key TEXT NOT NULL, release_id TEXT NOT NULL, sha TEXT NOT NULL, payload TEXT, UNIQUE (route_key, release_id))").bind().run()
  const columns = await db.prepare("SELECT name FROM pragma_table_info('dispatch_release_intent') WHERE name = 'generation'").bind().first()
  if (columns === null) {
    try {
      await db.prepare("ALTER TABLE dispatch_release_intent ADD COLUMN generation INTEGER").bind().run()
    } catch (error) {
      const installed = await db.prepare("SELECT name FROM pragma_table_info('dispatch_release_intent') WHERE name = 'generation'").bind().first()
      if (installed === null) throw error
    }
  }
  await db.prepare("UPDATE dispatch_release_intent SET generation = ordinal WHERE generation IS NULL").bind().run()
  await db.prepare("CREATE UNIQUE INDEX IF NOT EXISTS dispatch_route_generation ON dispatch_release_intent (route_key, generation)").bind().run()
  const latest = "generation = (SELECT MAX(generation) FROM dispatch_release_intent WHERE route_key = ?)"
  return {
    async reserve(intent) {
      if (!Number.isSafeInteger(intent.generation) || intent.generation < 1) throw new Error("A release generation must be a positive integer")
      await db.prepare("INSERT INTO dispatch_release_intent (route_key, release_id, sha, generation) VALUES (?, ?, ?, ?) ON CONFLICT(route_key, release_id) DO NOTHING")
        .bind(publicRouteKey(intent.route), intent.id, intent.sha, intent.generation).run()
    },
    async activate(intent, record) {
      const key = publicRouteKey(intent.route)
      const release = [key, intent.id, intent.sha, intent.generation, key]
      await db.prepare(`UPDATE dispatch_release_intent SET payload = ? WHERE route_key = ? AND release_id = ? AND sha = ? AND generation = ? AND ${latest} AND payload IS NULL`)
        .bind(JSON.stringify(record), ...release).run()
      const active = await db.prepare(
        `INSERT INTO dispatch_routes (route_key, payload)
         SELECT route_key, payload FROM dispatch_release_intent
         WHERE route_key = ? AND release_id = ? AND sha = ? AND generation = ? AND ${latest} AND payload IS NOT NULL
         ON CONFLICT(route_key) DO UPDATE SET payload = excluded.payload
         WHERE json_extract(dispatch_routes.payload, '$.orgId') = json_extract(excluded.payload, '$.orgId')
           AND json_extract(dispatch_routes.payload, '$.projectId') = json_extract(excluded.payload, '$.projectId')
         RETURNING payload`,
      ).bind(...release).first<{ readonly payload: string }>()
      return decodeRouteRecord(active?.payload)
    },
  }
}

export async function d1PreviewRouteStore(db: DispatchRouteDatabase): Promise<PreviewRouteStore> {
  await db.prepare("CREATE TABLE IF NOT EXISTS dispatch_routes (route_key TEXT PRIMARY KEY, payload TEXT NOT NULL)").bind().run()
  return {
    async setPreview(orgSlug, projectSlug, threadId, record) {
      const key = previewRouteKey(orgSlug, projectSlug, threadId)
      await db.prepare("INSERT OR REPLACE INTO dispatch_routes (route_key, payload) VALUES (?, ?)")
        .bind(key, JSON.stringify(record))
        .run()
    },
    async deletePreview(orgSlug, projectSlug, threadId) {
      const key = previewRouteKey(orgSlug, projectSlug, threadId)
      await db.prepare("DELETE FROM dispatch_routes WHERE route_key = ?")
        .bind(key)
        .run()
    },
  }
}

/** @throws {never} */
export function memoryRouteStore(): MemoryRouteStore {
  const entries = new Map<string, RouteRecord>()
  return {
    lookupCustomDomain: (hostname) => Promise.resolve(entries.get(customDomainKey(hostname))),
    lookupPreview: (orgSlug, projectSlug, threadId) => Promise.resolve(entries.get(previewRouteKey(orgSlug, projectSlug, threadId))),
    lookupProduction: (orgSlug, projectSlug) => Promise.resolve(entries.get(productionRouteKey(orgSlug, projectSlug))),
    setCustomDomain: (hostname, record) => {
      entries.set(customDomainKey(hostname), record)
    },
    deleteCustomDomain: (hostname) => {
      entries.delete(customDomainKey(hostname))
    },
    setPreview: (orgSlug, projectSlug, threadId, record) => {
      entries.set(previewRouteKey(orgSlug, projectSlug, threadId), record)
    },
    deletePreview: (orgSlug, projectSlug, threadId) => {
      entries.delete(previewRouteKey(orgSlug, projectSlug, threadId))
    },
    setProduction: (orgSlug, projectSlug, record) => {
      entries.set(productionRouteKey(orgSlug, projectSlug), record)
    },
    deleteProduction: (orgSlug, projectSlug) => {
      entries.delete(productionRouteKey(orgSlug, projectSlug))
    },
    clear: () => {
      entries.clear()
    },
  }
}
