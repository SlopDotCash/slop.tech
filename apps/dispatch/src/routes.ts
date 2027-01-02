import { AppCookie, ids, RevisionArtifactSchema, threadNumberOf } from "@vc/kit"
import { Option, Schema } from "effect"
import { PREVIEW_TTL_MS } from "./security.ts"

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
  readonly schedules?: readonly string[]
  readonly sessionCookie?: string
  readonly downloads?: true
  readonly session?: { readonly app: string; readonly browser: string }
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
  readonly activate: (intent: ReleaseIntent, record: RouteRecord, prepare?: () => Promise<void>) => Promise<RouteRecord | undefined>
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
const isSchedules = Schema.is(RevisionArtifactSchema.fields.schedules)
const isAppCookie = Schema.is(AppCookie)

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
  if (typeof rec.orgId !== "string" || !rec.orgId.trim()) return undefined
  if (typeof rec.projectId !== "string" || !rec.projectId.trim()) return undefined
  if (typeof rec.scriptName !== "string" || !rec.scriptName.trim()) return undefined
  if (!isRouteEnv(rec.env) || !isRouteStatus(rec.status)) return undefined
  if (rec.schedules !== undefined && !isSchedules(rec.schedules)) return undefined
  if (rec.sessionCookie !== undefined && !isAppCookie(rec.sessionCookie)) return undefined
  if (rec.downloads !== undefined && (rec.downloads !== true || !rec.sessionCookie)) return undefined
  const limitsRaw = typeof rec.limits === "object" && rec.limits !== null && !Array.isArray(rec.limits)
    ? (rec.limits as Record<string, unknown>)
    : undefined
  const limits: WorkerLimits | undefined = limitsRaw === undefined
    ? undefined
    : {
        ...(typeof limitsRaw.cpuMs === "number" && Number.isFinite(limitsRaw.cpuMs) && limitsRaw.cpuMs >= 0 ? { cpuMs: limitsRaw.cpuMs } : {}),
        ...(typeof limitsRaw.subRequests === "number" && Number.isFinite(limitsRaw.subRequests) && limitsRaw.subRequests >= 0 ? { subRequests: limitsRaw.subRequests } : {}),
      }
  return {
    orgId: rec.orgId,
    projectId: rec.projectId,
    scriptName: rec.scriptName,
    ...(rec.schedules ? { schedules: rec.schedules } : {}),
    ...(rec.sessionCookie ? { sessionCookie: rec.sessionCookie } : {}),
    ...(rec.downloads ? { downloads: rec.downloads } : {}),
    ...(typeof rec.revisionSha === "string" ? { revisionSha: rec.revisionSha } : {}),
    env: rec.env,
    status: rec.status,
    ...(typeof rec.threadId === "string" ? { threadId: rec.threadId } : {}),
    ...(typeof rec.deployedAt === "number" && Number.isFinite(rec.deployedAt) ? { deployedAt: rec.deployedAt } : {}),
    ...(typeof rec.expiresAt === "number" && Number.isFinite(rec.expiresAt) ? { expiresAt: rec.expiresAt } : {}),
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

export async function ensureDomainAliases(db: DispatchRouteDatabase): Promise<void> {
  await db.prepare(`CREATE TABLE IF NOT EXISTS dispatch_domain_alias (
    hostname TEXT PRIMARY KEY, org_id TEXT NOT NULL, project_id TEXT NOT NULL,
    claim_id TEXT NOT NULL, custom_hostname_id TEXT UNIQUE, status TEXT NOT NULL, valid_until INTEGER NOT NULL
  )`).bind().run()
}

const projectList = Schema.Array(Schema.String.check(Schema.makeFilter((id) => ids.parse("ProjectId", id) !== undefined)))
const cappedProjects = Schema.decodeUnknownOption(Schema.fromJsonString(projectList))

export async function storeProductionPolicy(db: DispatchRouteDatabase, org: string, seq: number, stopAt: number | null, paused: boolean, funded?: boolean, capped: readonly string[] = []) {
  if (!ids.parse("OrgId", org) || !Number.isSafeInteger(seq) || seq <= 0 || !Schema.is(projectList)(capped) ||
      (stopAt !== null && (!Number.isSafeInteger(stopAt) || stopAt < 0))) throw new Error("Invalid production policy")
  await db.prepare(`CREATE TABLE IF NOT EXISTS dispatch_org_policy (
    org_id TEXT PRIMARY KEY, seq INTEGER NOT NULL, stop_at INTEGER, paused INTEGER NOT NULL, funded INTEGER, capped TEXT NOT NULL DEFAULT '[]'
  )`).bind().run()
  for (const [column, type] of [["funded", "INTEGER"], ["capped", "TEXT NOT NULL DEFAULT '[]'"]] as const) {
    const installed = () => db.prepare("SELECT name FROM pragma_table_info('dispatch_org_policy') WHERE name = ?").bind(column).first()
    if (await installed() !== null) continue
    try {
      await db.prepare(`ALTER TABLE dispatch_org_policy ADD COLUMN ${column} ${type}`).bind().run()
    } catch (error) {
      if (await installed() === null) throw error
    }
  }
  const current = await db.prepare(`INSERT INTO dispatch_org_policy (org_id, seq, stop_at, paused, funded, capped) VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(org_id) DO UPDATE SET seq = excluded.seq, stop_at = excluded.stop_at, paused = excluded.paused, funded = excluded.funded, capped = excluded.capped
    WHERE excluded.seq > dispatch_org_policy.seq OR (excluded.seq = dispatch_org_policy.seq
      AND excluded.stop_at IS dispatch_org_policy.stop_at AND excluded.paused = dispatch_org_policy.paused
      AND excluded.funded IS dispatch_org_policy.funded AND excluded.capped = dispatch_org_policy.capped)
    RETURNING seq`).bind(org, seq, stopAt, paused ? 1 : 0, funded === undefined ? null : Number(funded), JSON.stringify(capped)).first()
  return current !== null
}

export async function storeProjectPolicy(db: DispatchRouteDatabase, org: string, project: string, seq: number, active: boolean | "closed") {
  if (!ids.parse("OrgId", org) || !ids.parse("ProjectId", project) || !Number.isSafeInteger(seq) || seq <= 0) throw new Error("Invalid project policy")
  await db.prepare(`CREATE TABLE IF NOT EXISTS dispatch_project_policy (
    org_id TEXT NOT NULL, project_id TEXT NOT NULL, seq INTEGER NOT NULL, active INTEGER NOT NULL,
    PRIMARY KEY(org_id, project_id)
  )`).bind().run()
  const current = await db.prepare(`INSERT INTO dispatch_project_policy (org_id, project_id, seq, active) VALUES (?, ?, ?, ?)
    ON CONFLICT(org_id, project_id) DO UPDATE SET seq = excluded.seq, active = excluded.active
    WHERE excluded.seq > dispatch_project_policy.seq OR (excluded.seq = dispatch_project_policy.seq
      AND excluded.active = dispatch_project_policy.active) RETURNING seq`).bind(org, project, seq, active === "closed" ? -1 : Number(active)).first()
  return current !== null
}

const productionAllowed = "(p.seq > 0 AND (p.stop_at IS NULL OR (typeof(p.stop_at) = 'integer' AND p.stop_at > ?)))"
const projectAllowed = (payload: string, suffix = "Id") => `EXISTS (SELECT 1 FROM dispatch_project_policy q
  WHERE q.org_id = json_extract(${payload}, '$.org${suffix}') AND q.project_id = json_extract(${payload}, '$.project${suffix}')
    AND q.seq > 0 AND q.active = 1)`

export async function lookupTenant(db: D1DatabaseLike, key: { readonly domain: string } | { readonly route: string }, now: number) {
  const alias = "domain" in key
  const match = await db.prepare(
    `SELECT (${productionAllowed} AND q.active = 1) AS allowed, r.payload${alias ? ", a.org_id, a.project_id, a.claim_id" : ""}
     FROM dispatch_routes r
     JOIN dispatch_project_policy q ON q.org_id = json_extract(r.payload, '$.orgId')
       AND q.project_id = json_extract(r.payload, '$.projectId') AND q.seq > 0 AND q.active IN (1, -1)
     LEFT JOIN dispatch_org_policy p ON p.org_id = json_extract(r.payload, '$.orgId')
     ${alias ? `JOIN dispatch_domain_alias a ON r.route_key = 'prod:' || replace(lower(a.org_id), '_', '-') || '--' || replace(lower(a.project_id), '_', '-')
     WHERE a.hostname = ? AND a.status = 'active'
       AND length(trim(a.claim_id)) > 0 AND length(trim(a.custom_hostname_id)) > 0
       AND typeof(a.valid_until) = 'integer' AND a.valid_until > ?` : "WHERE r.route_key = ?"}`,
  ).bind(now, ...(alias ? [key.domain, now] : [key.route])).first<{ readonly org_id?: unknown; readonly project_id?: unknown; readonly claim_id?: unknown; readonly payload: unknown; readonly allowed: unknown }>()
  if (!match) return undefined
  const route = decodeRouteRecord(match.payload)
  if (!route || (alias && (route.orgId !== match.org_id || route.projectId !== match.project_id))) return undefined
  if (match.allowed !== 1 && route.status === "active") return { ...route, status: "stopped" as const }
  if (!alias || !route.sessionCookie || typeof match.claim_id !== "string") return route
  return withAppSession(route, key.domain, match.claim_id)
}

async function scopeDigest(parts: readonly string[]) {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(parts)))))
}

export async function withAppSession(route: RouteRecord, host: string, claim: string) {
  if (!route.sessionCookie) return route
  const digest = await scopeDigest([host, route.orgId, route.projectId, claim, route.sessionCookie])
  return { ...route, session: { app: route.sessionCookie, browser: "__Host-app-" + digest } }
}

const grantWindow = 30 * 60_000
const Preview = Schema.fromJsonString(Schema.Struct({
  host: Schema.Literals(["tenant-stage.slop.tech", "tenant.slop.tech"]),
  org: Schema.String, project: Schema.String, thread: Schema.Int, threadId: Schema.String,
  version: Schema.Int.check(Schema.isGreaterThan(0)),
  sha: Schema.String, scriptName: Schema.String, deployedAt: Schema.Int,
  sessionCookie: Schema.optionalKey(AppCookie),
  downloads: RevisionArtifactSchema.fields.downloads,
  memberRevision: Schema.optionalKey(Schema.Int.check(Schema.isGreaterThan(0))),
  secret: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
}))
type StoredPreview = typeof Preview.Type
export type PreviewHost = StoredPreview["host"]
type PreviewBuild = Pick<StoredPreview, "thread" | "scriptName"> & Partial<Pick<StoredPreview, "sha" | "threadId" | "sessionCookie" | "downloads">>

export async function previewAppHost(ingress: PreviewHost, review: boolean, token: string, sha: string) {
  const key = await scopeDigest([ingress, review ? "review" : "preview", token.slice(0, 32), sha])
  const suffix = ingress === "tenant.slop.tech" ? "preview" : "stage"
  return `app-${key.slice(0, 32)}--${suffix}.slop.tech`
}

async function previewEntry(preview: StoredPreview, review: boolean, token: string) {
  const host = preview.scriptName.endsWith("-test") ? await previewAppHost(preview.host, review, token, preview.sha) : preview.host
  return `https://${host}/_slop/${review ? "review" : "preview"}/${token}/${preview.sha}/`
}

/** @throws {never} */
export function verifiedArtifact(sha: string | undefined, scriptName: string, env?: RouteEnv): boolean {
  return !!sha && /^[a-f0-9]{40}$/.test(sha) && /^tenant-[a-f0-9]{12}-[a-f0-9]{36}(?:-live|-test)?$/.test(scriptName) &&
    scriptName.startsWith(`tenant-${sha.slice(0, 12)}-`) &&
    !(env === "preview" && scriptName.endsWith("-live")) && !(env === "production" && scriptName.endsWith("-test"))
}

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("")
}

function verifiedPreview(payload: unknown) {
  const row = Schema.decodeUnknownSync(Preview)(payload)
  if (!ids.parse("OrgId", row.org) || !ids.parse("ProjectId", row.project) || !ids.parse("ThreadId", row.threadId) ||
      (row.downloads && !row.sessionCookie) || row.thread !== threadNumberOf(row.threadId) || !verifiedArtifact(row.sha, row.scriptName, "preview")) throw new Error("Invalid preview receipt")
  return row
}

const memberPreviews = "route_key GLOB ? AND json_extract(payload, '$.org') = ?"

export async function revokeMemberPreviews(db: DispatchRouteDatabase, org: string, revision: number): Promise<void> {
  if (!ids.parse("OrgId", org) || !Number.isSafeInteger(revision) || revision <= 0) throw new Error("Invalid roster revision")
  const installed = await db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'dispatch_private_preview'").bind().first()
  if (!installed) return
  await db.prepare(`UPDATE dispatch_private_preview SET payload = json_set(payload, '$.memberRevision', ?)
    WHERE ${memberPreviews} AND COALESCE(json_extract(payload, '$.memberRevision'), 0) < ?`)
    .bind(revision, `preview:${org.toLowerCase()}--*`, org, revision).run()
}

export async function registerPrivatePreview(
  db: DispatchRouteDatabase, host: PreviewHost, target: PreviewBuild & Pick<StoredPreview, "org" | "project" | "version">, now: number,
): Promise<string> {
  const payload = JSON.stringify({ ...target, host, deployedAt: now, secret: hex(crypto.getRandomValues(new Uint8Array(32))) })
  const preview = verifiedPreview(payload)
  const key = previewRouteKey(preview.org, preview.project, preview.threadId)
  await db.prepare(`CREATE TABLE IF NOT EXISTS dispatch_private_preview (
    route_key TEXT PRIMARY KEY, generation INTEGER NOT NULL, handle TEXT NOT NULL UNIQUE, payload TEXT NOT NULL
  )`).bind().run()
  await db.prepare(`INSERT INTO dispatch_private_preview (route_key, generation, handle, payload)
    SELECT ?, ?, ?, json_patch(?, json_object('memberRevision', MAX(json_extract(payload, '$.memberRevision'))))
    FROM dispatch_private_preview WHERE ${memberPreviews}
    ON CONFLICT(route_key) DO UPDATE SET generation = excluded.generation, handle = excluded.handle, payload = excluded.payload
    WHERE excluded.generation > dispatch_private_preview.generation`)
    .bind(key, preview.version, hex(crypto.getRandomValues(new Uint8Array(16))), payload, `preview:${preview.org.toLowerCase()}--*`, preview.org).run()
  const row = await db.prepare("SELECT handle, payload FROM dispatch_private_preview WHERE route_key = ? AND generation = ?")
    .bind(key, preview.version).first<{ readonly handle: string; readonly payload: string }>()
  if (!row) throw new Error("Superseded preview")
  const current = verifiedPreview(row.payload)
  if (current.sha !== preview.sha || current.scriptName !== preview.scriptName || current.host !== host || current.sessionCookie !== preview.sessionCookie ||
      current.downloads !== preview.downloads || current.org !== preview.org || current.project !== preview.project || current.threadId !== preview.threadId) throw new Error("Conflicting preview receipt")
  return row.handle
}

const currentPreview = `p.paused = 0 AND ${productionAllowed} AND ${projectAllowed("r.payload", "")}`
type PreviewRow = { readonly payload: unknown; readonly capped?: unknown }

function validAt(row: PreviewRow, host: PreviewHost, now: number) {
  const preview = verifiedPreview(row.payload)
  if (row.capped !== undefined) {
    const capped = cappedProjects(row.capped)
    if (Option.isNone(capped) || capped.value.includes(preview.project)) return undefined
  }
  return preview.host === host && preview.deployedAt <= now && now < preview.deployedAt + PREVIEW_TTL_MS ? preview : undefined
}

async function previewAt(db: D1DatabaseLike, host: PreviewHost, handle: string, now: number) {
  if (!/^[a-f0-9]{32}$/.test(handle)) return undefined
  const row = await db.prepare(`SELECT p.*, r.payload FROM dispatch_private_preview r
    JOIN dispatch_org_policy p ON p.org_id = json_extract(r.payload, '$.org')
    WHERE r.handle = ? AND ${currentPreview}`)
    .bind(handle, now).first<PreviewRow>()
  return row ? validAt(row, host, now) : undefined
}

async function previewGrant(preview: StoredPreview, handle: string, now: number) {
  const { secret, ...target } = preview
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const message = encoder.encode(JSON.stringify([handle, target, Math.floor(now / grantWindow)]))
  const signature = await crypto.subtle.sign("HMAC", key, message)
  return handle + hex(new Uint8Array(signature, 0, 16))
}

function sameGrant(expected: string, presented: string) {
  let difference = expected.length ^ presented.length
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ presented.charCodeAt(i)
  return difference === 0
}

export async function issuePrivatePreview(
  db: D1DatabaseLike, host: PreviewHost, target: PreviewBuild & { readonly registration: string }, now: number,
): Promise<string> {
  const preview = await previewAt(db, host, target.registration, now)
  if (!preview || preview.thread !== target.thread || preview.threadId !== target.threadId ||
      preview.sha !== target.sha || preview.scriptName !== target.scriptName) throw new Error("No current preview")
  return previewEntry(preview, false, await previewGrant(preview, target.registration, now))
}

export async function lookupPrivatePreview(
  db: D1DatabaseLike, host: PreviewHost, token: string, sha: string, now: number,
): Promise<RouteRecord | undefined> {
  const handle = token.slice(0, 32)
  const preview = await previewAt(db, host, handle, now)
  if (!preview || preview.sha !== sha) return undefined
  const current = await previewGrant(preview, handle, now)
  if (!sameGrant(current, token) && !sameGrant(await previewGrant(preview, handle, now - grantWindow), token)) return undefined
  return previewRecord(preview)
}

export interface ReviewPublication {
  readonly org: string
  readonly project: string
  readonly seq: number
  readonly linkHash: string
  readonly revoked?: boolean
  readonly registration: string
  readonly sha: string
  readonly expiresAt?: number
  readonly active: boolean
  readonly passwordProtected?: boolean
}

export async function storeReviewPublication(db: DispatchRouteDatabase, share: ReviewPublication) {
  await db.prepare(`CREATE TABLE IF NOT EXISTS dispatch_review (
    org_id TEXT NOT NULL, project_id TEXT NOT NULL, seq INTEGER NOT NULL, link_hash TEXT NOT NULL UNIQUE,
    token TEXT NOT NULL UNIQUE, handle TEXT NOT NULL, sha TEXT NOT NULL, expires_at INTEGER, active INTEGER NOT NULL,
    PRIMARY KEY (org_id, project_id)
  )`).bind().run()
  await db.prepare(`INSERT INTO dispatch_review
      (org_id,project_id,seq,link_hash,token,handle,sha,expires_at,active) VALUES (?,?,?,?,?,?,?,?,?)
    ON CONFLICT (org_id,project_id) DO UPDATE SET seq=MAX(dispatch_review.seq,excluded.seq), link_hash=excluded.link_hash,
      token=CASE WHEN excluded.link_hash=dispatch_review.link_hash THEN dispatch_review.token ELSE excluded.token END,
      handle=excluded.handle, sha=excluded.sha, expires_at=excluded.expires_at, active=excluded.active
    WHERE (excluded.seq > dispatch_review.seq OR (excluded.link_hash = dispatch_review.link_hash AND excluded.active = -1))
      AND (dispatch_review.active != -1 OR excluded.link_hash != dispatch_review.link_hash)`)
    .bind(share.org, share.project, share.seq, share.linkHash, hex(crypto.getRandomValues(new Uint8Array(share.passwordProtected ? 16 : 32))),
      share.registration, share.sha, share.expiresAt ?? null, share.revoked ? -1 : share.active ? 1 : 0).run()
}

export async function lookupReviewPublication(
  db: D1DatabaseLike, host: PreviewHost, key: { readonly token: string } | { readonly linkHash: string }, now: number,
) {
  const row = await db.prepare(`SELECT p.*, s.token,s.expires_at,json_remove(r.payload, '$.memberRevision') AS payload FROM dispatch_review s
    JOIN dispatch_private_preview r ON r.handle = s.handle
    JOIN dispatch_org_policy p ON p.org_id = s.org_id
    WHERE ${"token" in key ? "s.token IN (?, ?)" : "s.link_hash = ?"} AND s.active = 1 AND (s.expires_at IS NULL OR s.expires_at > ?)
      AND s.sha = json_extract(r.payload, '$.sha') AND s.org_id = json_extract(r.payload, '$.org')
      AND s.project_id = json_extract(r.payload, '$.project') AND ${currentPreview}`)
    .bind(...("token" in key ? [key.token, key.token.slice(0, 32)] : [key.linkHash]), now, now)
    .first<PreviewRow & { token: string; expires_at: number | null }>()
  if (!row || !/^(?:[a-f0-9]{32}){1,2}$/.test(row.token)) return undefined
  const preview = validAt(row, host, now)
  if (!preview) return undefined
  const passwordProtected = row.token.length === 32
  const grant = passwordProtected ? await previewGrant(preview, row.token, now) : row.token
  if ("token" in key && !sameGrant(grant, key.token) &&
      (!passwordProtected || !sameGrant(await previewGrant(preview, row.token, now - grantWindow), key.token))) return undefined
  return {
    url: await previewEntry(preview, true, grant),
    passwordProtected,
    fileGrantExpiresAt: passwordProtected ? (Math.floor(now / grantWindow) + 2) * grantWindow : undefined,
    route: previewRecord(preview),
    expiresAt: row.expires_at ?? undefined,
  }
}

function previewRecord(preview: StoredPreview): RouteRecord {
  return {
    env: "preview", status: "active", orgId: preview.org, projectId: preview.project,
    ...(preview.sessionCookie ? { sessionCookie: preview.sessionCookie } : {}),
    ...(preview.downloads ? { downloads: preview.downloads } : {}),
    scriptName: preview.scriptName, threadId: preview.threadId, revisionSha: preview.sha, deployedAt: preview.deployedAt,
  }
}

function publicRouteKey(route: ReleaseRoute): string {
  return route.kind === "custom" ? customDomainKey(route.hostname) : productionRouteKey(route.orgSlug, route.projectSlug)
}

async function ensureReleaseTables(db: DispatchRouteDatabase) {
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
}

export async function d1ReleaseRouteStore(db: DispatchRouteDatabase, mode?: "inspect"): Promise<ReleaseRouteStore> {
  if (mode !== "inspect") await ensureReleaseTables(db)
  const latest = "generation = (SELECT MAX(generation) FROM dispatch_release_intent WHERE route_key = ?)"
  return {
    async reserve(intent) {
      if (mode === "inspect") throw new Error("Cannot reserve a release during inspection")
      if (!Number.isSafeInteger(intent.generation) || intent.generation < 1) throw new Error("A release generation must be a positive integer")
      await db.prepare(`INSERT INTO dispatch_release_intent (route_key, release_id, sha, generation) VALUES (?, ?, ?, ?)
        ON CONFLICT(route_key, release_id) DO UPDATE SET generation = excluded.generation, payload = NULL
        WHERE dispatch_release_intent.sha = excluded.sha AND dispatch_release_intent.generation < excluded.generation`)
        .bind(publicRouteKey(intent.route), intent.id, intent.sha, intent.generation).run()
    },
    async activate(intent, record, prepare) {
      const key = publicRouteKey(intent.route)
      const release = [key, intent.id, intent.sha, intent.generation, key]
      const managed = record.revisionSha !== undefined
      const route = decodeRouteRecord(record)
      if (!route || route.status !== "active" || route.env !== "production") return undefined
      if (managed && (route.revisionSha !== intent.sha || !verifiedArtifact(intent.sha, route.scriptName, route.env) ||
          route.customHostname !== (intent.route.kind === "custom" ? intent.route.hostname : undefined) ||
          (intent.route.kind === "production" && key !== productionRouteKey(route.orgId.replace("_", "-"), route.projectId.replace("_", "-"))))) return undefined
      const matches = `route_key = ? AND release_id = ? AND sha = ? AND generation = ? AND ${latest}`
      if (mode === "inspect") {
        const initialized = await db.prepare("SELECT name FROM pragma_table_info('dispatch_release_intent') WHERE name = 'generation'").bind().first()
        if (!initialized) return undefined
      } else {
        await db.prepare(`UPDATE dispatch_release_intent SET payload = ? WHERE ${matches} AND payload IS NULL`)
          .bind(JSON.stringify(route), ...release).run()
      }
      const allowed = managed ? `EXISTS (SELECT 1 FROM dispatch_org_policy p WHERE p.org_id = json_extract(payload, '$.orgId') AND ${productionAllowed})
          AND ${projectAllowed("payload")}` : "1"
      const eligible = `${matches} AND payload IS NOT NULL AND ${allowed}`
      const policy = () => managed ? [Date.now()] : []
      const read = () => db.prepare(`SELECT payload, (${allowed}) AS allowed, EXISTS (
          SELECT 1 FROM dispatch_routes r WHERE r.route_key = dispatch_release_intent.route_key
            AND r.payload = dispatch_release_intent.payload
        ) AS installed FROM dispatch_release_intent WHERE ${matches} AND payload IS NOT NULL`)
        .bind(...policy(), ...release).first<{ readonly payload: string; readonly installed: number; readonly allowed: number }>()
      const pending = await read()
      const saved = decodeRouteRecord(pending?.payload)
      if (!pending || !saved || saved.revisionSha !== route.revisionSha) return undefined
      if (managed && JSON.stringify({ ...saved, deployedAt: undefined }) !== JSON.stringify({ ...route, deployedAt: undefined })) return undefined
      if (pending.installed === 1 && !pending.allowed) throw new Error("Installed release is suspended")
      if (!pending.allowed) return undefined
      if (pending.installed === 1) return saved
      if (mode === "inspect") return undefined
      await prepare?.()
      const confirmed = async () => {
        const active = await read()
        if (active?.installed === 1 && !active.allowed) throw new Error("Installed release is suspended")
        return active?.installed === 1 && active.payload === pending.payload
      }
      try {
        await db.prepare(
          `INSERT INTO dispatch_routes (route_key, payload)
           SELECT route_key, payload FROM dispatch_release_intent WHERE ${eligible} AND payload = ?
           ON CONFLICT(route_key) DO UPDATE SET payload = excluded.payload
           WHERE json_extract(dispatch_routes.payload, '$.orgId') = json_extract(excluded.payload, '$.orgId')
             AND json_extract(dispatch_routes.payload, '$.projectId') = json_extract(excluded.payload, '$.projectId')`,
        ).bind(...release, ...policy(), pending.payload).run()
      } catch (error) {
        if (await confirmed()) return saved
        throw error
      }
      return await confirmed() ? saved : undefined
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
