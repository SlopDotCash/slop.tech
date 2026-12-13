// spec/hosting/index.md, "Story: Keep what my app's users save"; spec/hosting/index.md, "A record's shelf says who reads it and who adds to it, and only its owner or a maker changes it"; spec/hosting/index.md, "A sign-in link works once, within 15 minutes, at the address that sent it, and a session lasts 30 days or until sign-out"; spec/hosting/index.md, "Sign-in mail comes from slop.tech, names the address, carries nothing the app wrote, and keeps within limits per email, place, network, app and account, counting the app's users apart from newcomers"; spec/hosting/index.md, "A record holds at most 64 KiB, an address keeps at most 1 GiB, and an inbox takes at most 30 records a minute and 200 a day from one place, 300 a minute in all and a quarter of the address's room"; spec/hosting/index.md, "One user keeps at most 64 MiB of an address on Mine and Shared and adds at most 60 records a minute there, all users together keep at most half of it, and one place brings at most 10 new users a day"; spec/hosting/index.md, "An ask for sign-in mail that carries no puzzle answer goes at most 3 times an hour for one email and 10 times an hour for one place, at each address"
import {
  inboxFits,
  linkWorks,
  mayAddRecord,
  mayAddToInbox,
  mayAskForMail,
  mayChangeRecord,
  mayJoin,
  mayMailTo,
  mayReadRecord,
  mayUserAdd,
  recordBytes,
  recordFits,
  roomWorthRecording,
  sessionWorks,
  userFits,
  usersFit,
  type AppShelf,
  type AppVisitor,
} from "@vc/hosting"

export type SqlValue = string | number | null
export type SqlRow = Readonly<Record<string, SqlValue>>

export interface Sql {
  readonly exec: (query: string, ...binds: ReadonlyArray<SqlValue>) => ReadonlyArray<SqlRow>
  readonly size?: () => number
}

export type AppUserId = string & { readonly __brand: "AppUserId" }

export interface Signed {
  readonly visitor: AppVisitor
  readonly email: string
}

export interface WireRecord {
  readonly id: string
  readonly mine: boolean
  readonly created: number
  readonly changed: number
  readonly data: unknown
}

export interface Shelved {
  readonly shelf: AppShelf
  readonly collection: string
}

export type Refused = "sign_in_needed" | "not_allowed" | "not_found" | "too_many" | "full" | "user_full" | "inbox_full" | "too_large"

export type Done<A> = { readonly ok: true; readonly value: A } | { readonly ok: false; readonly refused: Refused }

const hourMs = 3_600_000
export const dayMs = 86_400_000
const minuteMs = 60_000
const inboxCountsMs = 2 * minuteMs
const someoneElse = "\u0001"

const migrations: ReadonlyArray<ReadonlyArray<string>> = [
  [
    "CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, created INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS links (digest TEXT PRIMARY KEY, email TEXT NOT NULL, host TEXT NOT NULL, next TEXT NOT NULL, sent INTEGER NOT NULL, used INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, account TEXT NOT NULL, started INTEGER NOT NULL)",
    "CREATE TABLE IF NOT EXISTS records (shelf TEXT NOT NULL, collection TEXT NOT NULL, id TEXT NOT NULL, owner TEXT NOT NULL, body TEXT NOT NULL, created INTEGER NOT NULL, changed INTEGER NOT NULL, PRIMARY KEY (shelf, collection, id))",
    "CREATE INDEX IF NOT EXISTS records_newest ON records (shelf, collection, created, id)",
    "CREATE INDEX IF NOT EXISTS records_owned ON records (shelf, collection, owner, created, id)",
    "CREATE INDEX IF NOT EXISTS records_owner ON records (owner)",
    "CREATE TABLE IF NOT EXISTS limits (kind TEXT NOT NULL, subject TEXT NOT NULL, since INTEGER NOT NULL, count INTEGER NOT NULL, PRIMARY KEY (kind, subject, since))",
  ],
  [
    "CREATE TABLE IF NOT EXISTS owners (owner TEXT PRIMARY KEY, bytes INTEGER NOT NULL)",
    "INSERT INTO owners (owner, bytes) SELECT owner, SUM(LENGTH(CAST(body AS BLOB))) FROM records WHERE owner != '' AND shelf IN ('MineShelf', 'SharedShelf') GROUP BY owner",
  ],
  [
    "INSERT INTO meta (key, value) SELECT 'usersBytes', CAST(COALESCE(SUM(LENGTH(CAST(body AS BLOB))), 0) AS TEXT) FROM records WHERE shelf IN ('MineShelf', 'SharedShelf') ON CONFLICT (key) DO UPDATE SET value = excluded.value",
  ],
]

const tables = ["meta", "users", "links", "sessions", "records", "limits", "owners"]

const encoder = new TextEncoder()

/** @throws {never} */
function hex(bytes: Uint8Array): string {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

/** @throws {never} */
export function freshId(): string {
  return hex(crypto.getRandomValues(new Uint8Array(16)))
}

/** @throws {never} */
export function freshToken(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)))
}

export async function digestOf(text: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text))))
}

/** @throws {never} */
function numberOf(row: SqlRow | undefined, column: string): number {
  const value = row?.[column]
  return typeof value === "number" ? value : 0
}

/** @throws {never} */
function textOf(row: SqlRow | undefined, column: string): string {
  const value = row?.[column]
  return typeof value === "string" ? value : ""
}

/** @throws {never} */
export function ready(sql: Sql): boolean {
  sql.exec("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
  if (sql.exec("SELECT value FROM meta WHERE key = 'erased'").length > 0) return false
  const at = Number(textOf(sql.exec("SELECT value FROM meta WHERE key = 'schema'")[0], "value") || "0")
  migrations.slice(at).forEach((steps, index) => {
    for (const step of steps) sql.exec(step)
    sql.exec("INSERT INTO meta (key, value) VALUES ('schema', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", String(at + index + 1))
  })
  return true
}

/** @throws {never} */
export function erase(sql: Sql): void {
  for (const table of tables) sql.exec(`DROP TABLE IF EXISTS ${table}`)
  sql.exec("CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
  sql.exec("INSERT INTO meta (key, value) VALUES ('erased', '1')")
}

/** @throws {never} */
function counted(sql: Sql, kind: string, subject: string, since: number): number {
  return numberOf(sql.exec("SELECT count FROM limits WHERE kind = ? AND subject = ? AND since = ?", kind, subject, since)[0], "count")
}

/** @throws {never} */
function bump(sql: Sql, kind: string, subject: string, since: number, now: number, keptMs = 2 * dayMs): void {
  sql.exec("DELETE FROM limits WHERE kind = ? AND since < ?", kind, now - keptMs)
  sql.exec("INSERT INTO limits (kind, subject, since, count) VALUES (?, ?, ?, 1) ON CONFLICT (kind, subject, since) DO UPDATE SET count = count + 1", kind, subject, since)
}

/** @throws {never} */
function startOf(now: number, span: number): number {
  return now - (now % span)
}

export async function visitorOf(sql: Sql, session: string | undefined, maker: boolean, now: number): Promise<Signed> {
  const anonymous: Signed = { visitor: { appUser: "", appMaker: maker }, email: "" }
  if (session === undefined || session === "") return anonymous
  const row = sql.exec("SELECT s.account AS account, s.started AS started, u.email AS email FROM sessions s JOIN users u ON u.id = s.account WHERE s.digest = ?", await digestOf(session))[0]
  if (row === undefined || !sessionWorks({ sessionStartedMs: numberOf(row, "started"), sessionEnded: false }, now)) return anonymous
  return { visitor: { appUser: textOf(row, "account"), appMaker: maker }, email: textOf(row, "email") }
}

export interface MailAsk {
  readonly app: string
  readonly address: string
  readonly email: string
  readonly from: string
  readonly network: string
  readonly toAUser: boolean
  readonly worked: boolean
  readonly now: number
}

interface Counter {
  readonly kind: string
  readonly subject: string
  readonly since: number
}

/** @throws {never} */
function mailCounters(ask: MailAsk): { readonly email: Counter; readonly place: Counter; readonly network: Counter; readonly app: Counter; readonly account: Counter; readonly unworked: ReadonlyArray<Counter> } {
  const hour = startOf(ask.now, hourMs)
  const day = startOf(ask.now, dayMs)
  const to = ask.toAUser ? "users" : "newcomers"
  return {
    email: { kind: "mail-email", subject: ask.email, since: hour },
    place: { kind: "mail-place", subject: ask.from, since: hour },
    network: { kind: "mail-network", subject: ask.network, since: hour },
    app: { kind: `mail-app-${to}`, subject: ask.app, since: day },
    account: { kind: `mail-account-${to}`, subject: "", since: day },
    unworked: ask.worked ? [] : unworkedCounters(ask, hour),
  }
}

/** @throws {never} */
function unworkedCounters(ask: MailAsk, hour: number): readonly [Counter, Counter] {
  return [{ kind: "mail-unworked-email", subject: `${ask.address} ${ask.email}`, since: hour }, { kind: "mail-unworked-place", subject: `${ask.address} ${ask.from}`, since: hour }]
}

/** @throws {never} */
function everyCounter(ask: MailAsk): ReadonlyArray<Counter> {
  const { unworked, ...counters } = mailCounters(ask)
  return [...Object.values(counters), ...unworked]
}

export const limitsKeptMs = 2 * dayMs + minuteMs

/** @throws {never} */
export function pruneLimits(sql: Sql, now: number): void {
  sql.exec("DELETE FROM limits WHERE since < ?", now - 2 * dayMs)
}

/** @throws {never} */
export function reserveMail(sql: Sql, ask: MailAsk): boolean {
  pruneLimits(sql, ask.now)
  const counters = mailCounters(ask)
  const now = (counter: Counter) => counted(sql, counter.kind, counter.subject, counter.since)
  const day = (to: "users" | "newcomers", kind: "app" | "account") => counted(sql, `mail-${kind}-${to}`, kind === "app" ? ask.app : "", counters.app.since)
  const app = { users: day("users", "app"), newcomers: day("newcomers", "app") }
  const account = { users: day("users", "account"), newcomers: day("newcomers", "account") }
  if (!mayMailTo(ask.toAUser, now(counters.email), now(counters.place), now(counters.network), app, account)) return false
  const [unworkedEmail, unworkedPlace] = unworkedCounters(ask, counters.email.since)
  if (!mayAskForMail(ask.worked, now(unworkedEmail), now(unworkedPlace))) return false
  for (const counter of everyCounter(ask)) bump(sql, counter.kind, counter.subject, counter.since, ask.now)
  return true
}

/** @throws {never} */
export function releaseMail(sql: Sql, ask: MailAsk): void {
  for (const counter of everyCounter(ask)) {
    sql.exec("UPDATE limits SET count = MAX(0, count - 1) WHERE kind = ? AND subject = ? AND since = ?", counter.kind, counter.subject, counter.since)
  }
}

/** @throws {never} */
export function isUser(sql: Sql, email: string): boolean {
  return sql.exec("SELECT 1 AS known FROM users WHERE email = ?", email).length > 0
}

export async function askLink(sql: Sql, asked: { readonly email: string; readonly next: string; readonly host: string; readonly now: number }): Promise<string> {
  const token = freshToken()
  const digest = await digestOf(token)
  sql.exec("DELETE FROM links WHERE sent < ?", asked.now - dayMs)
  sql.exec("INSERT INTO links (digest, email, host, next, sent, used) VALUES (?, ?, ?, ?, ?, 0)", digest, asked.email, asked.host, asked.next, asked.now)
  return token
}

export interface LinkSeen {
  readonly digest: string
  readonly email: string
  readonly next: string
}

export async function peekLink(sql: Sql, token: string, host: string, now: number): Promise<LinkSeen | undefined> {
  const digest = await digestOf(token)
  const link = sql.exec("SELECT email, host, next, sent, used FROM links WHERE digest = ?", digest)[0]
  if (link === undefined || !linkWorks({ linkHost: textOf(link, "host"), linkSentMs: numberOf(link, "sent"), linkUsed: numberOf(link, "used") !== 0 }, host, now)) return undefined
  return { digest, email: textOf(link, "email"), next: textOf(link, "next") }
}

export type LinkUsed = { readonly kind: "signedIn"; readonly session: string; readonly next: string } | { readonly kind: "spent" } | { readonly kind: "crowded"; readonly next: string }

export async function useLink(sql: Sql, token: string, at: { readonly host: string; readonly now: number; readonly from: string }): Promise<LinkUsed> {
  const link = await peekLink(sql, token, at.host, at.now)
  if (link === undefined) return { kind: "spent" }
  const email = link.email
  const day = startOf(at.now, dayMs)
  if (!isUser(sql, email)) {
    if (!mayJoin(counted(sql, "joins", at.from, day))) return { kind: "crowded", next: link.next }
    bump(sql, "joins", at.from, day, at.now)
  }
  const session = freshToken()
  const sessionDigest = await digestOf(session)
  sql.exec("UPDATE links SET used = 1 WHERE digest = ?", link.digest)
  sql.exec("INSERT INTO users (id, email, created) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING", freshId(), email, at.now)
  const user = textOf(sql.exec("SELECT id FROM users WHERE email = ?", email)[0], "id")
  sql.exec("INSERT INTO sessions (digest, account, started) VALUES (?, ?, ?)", sessionDigest, user, at.now)
  return { kind: "signedIn", session, next: link.next }
}

export async function endSession(sql: Sql, session: string): Promise<void> {
  sql.exec("DELETE FROM sessions WHERE digest = ?", await digestOf(session))
}

/** @throws {never} */
function metaNumber(sql: Sql, key: string): number {
  return Number(textOf(sql.exec("SELECT value FROM meta WHERE key = ?", key)[0], "value") || "0")
}

/** @throws {never} */
function bytesKept(sql: Sql): number {
  return metaNumber(sql, "bytes")
}

/** @throws {never} */
export function roomTaken(sql: Sql): number {
  return ready(sql) ? sql.size?.() ?? bytesKept(sql) : 0
}

/** @throws {never} */
export function roomToRecord(sql: Sql, now: number, emptied: boolean): number | undefined {
  const bytes = roomTaken(sql)
  if (!emptied && !roomWorthRecording(bytes, metaNumber(sql, "roomRecorded"), now - metaNumber(sql, "roomRecordedAt"))) return undefined
  for (const [key, value] of [["roomRecorded", bytes], ["roomRecordedAt", now]] as const) {
    sql.exec("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, String(value))
  }
  return bytes
}

/** @throws {never} */
function inboxKept(sql: Sql): number {
  return metaNumber(sql, "inboxBytes")
}

/** @throws {never} */
function usersKept(sql: Sql): number {
  return metaNumber(sql, "usersBytes")
}

/** @throws {never} */
function heldToTheUserShare(shelf: AppShelf): boolean {
  return shelf === "MineShelf" || shelf === "SharedShelf"
}

/** @throws {never} */
function userKept(sql: Sql, owner: string): number {
  return numberOf(sql.exec("SELECT bytes FROM owners WHERE owner = ?", owner)[0], "bytes")
}

/** @throws {never} */
function keepBytes(sql: Sql, shelf: AppShelf, owner: string, delta: number): void {
  const keys = shelf === "InboxShelf" ? ["bytes", "inboxBytes"] : heldToTheUserShare(shelf) ? ["bytes", "usersBytes"] : ["bytes"]
  for (const key of keys) {
    sql.exec("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, String(Math.max(0, metaNumber(sql, key) + delta)))
  }
  if (owner === "" || !heldToTheUserShare(shelf)) return
  sql.exec("INSERT INTO owners (owner, bytes) VALUES (?, 0) ON CONFLICT (owner) DO NOTHING", owner)
  sql.exec("UPDATE owners SET bytes = MAX(0, bytes + ?) WHERE owner = ?", delta, owner)
}

const shelfNamed: Readonly<Record<string, AppShelf>> = { MineShelf: "MineShelf", SharedShelf: "SharedShelf", SiteShelf: "SiteShelf", InboxShelf: "InboxShelf" }

/** @throws {never} */
export function forget(sql: Sql, user: string): boolean {
  const email = textOf(sql.exec("SELECT email FROM users WHERE id = ?", user)[0], "email")
  if (email === "") return false
  const freed = sql.exec("SELECT shelf, COALESCE(SUM(LENGTH(CAST(body AS BLOB))), 0) AS bytes FROM records WHERE owner = ? GROUP BY shelf", user)
  sql.exec("DELETE FROM records WHERE owner = ?", user)
  sql.exec("DELETE FROM sessions WHERE account = ?", user)
  sql.exec("DELETE FROM links WHERE email = ?", email)
  sql.exec("DELETE FROM users WHERE id = ?", user)
  sql.exec("DELETE FROM owners WHERE owner = ?", user)
  for (const row of freed) keepBytes(sql, shelfNamed[textOf(row, "shelf")] ?? "MineShelf", "", -numberOf(row, "bytes"))
  return true
}

/** @throws {never} */
function wire(row: SqlRow, visitor: AppVisitor): WireRecord {
  const owner = textOf(row, "owner")
  return {
    id: textOf(row, "id"),
    mine: visitor.appUser !== "" && visitor.appUser === owner,
    created: numberOf(row, "created"),
    changed: numberOf(row, "changed"),
    data: JSON.parse(textOf(row, "body")) as unknown,
  }
}

/** @throws {never} */
function readerOf(shelved: Shelved, visitor: AppVisitor): Done<string | undefined> {
  if (mayReadRecord(shelved.shelf, visitor, someoneElse)) return { ok: true, value: undefined }
  if (visitor.appUser !== "" && mayReadRecord(shelved.shelf, visitor, visitor.appUser)) return { ok: true, value: visitor.appUser }
  return { ok: false, refused: visitor.appUser === "" && shelved.shelf === "MineShelf" ? "sign_in_needed" : "not_allowed" }
}

/** @throws {never} */
function refusedFor(visitor: AppVisitor): Refused {
  return visitor.appUser === "" ? "sign_in_needed" : "not_allowed"
}

export interface Page {
  readonly records: ReadonlyArray<WireRecord>
  readonly next: string | null
}

/** @throws {never} */
export function list(sql: Sql, shelved: Shelved, visitor: AppVisitor, limit: number, after: { readonly created: number; readonly id: string } | undefined): Done<Page> {
  const reader = readerOf(shelved, visitor)
  if (!reader.ok) return reader
  const owned = reader.value === undefined ? "" : " AND owner = ?"
  const later = after === undefined ? "" : " AND (created < ? OR (created = ? AND id < ?))"
  const binds: Array<SqlValue> = [shelved.shelf, shelved.collection]
  if (reader.value !== undefined) binds.push(reader.value)
  if (after !== undefined) binds.push(after.created, after.created, after.id)
  const rows = sql.exec(`SELECT id, owner, body, created, changed FROM records WHERE shelf = ? AND collection = ?${owned}${later} ORDER BY created DESC, id DESC LIMIT ?`, ...binds, limit + 1)
  const records = rows.slice(0, limit).map((row) => wire(row, visitor))
  const last = records.at(-1)
  return { ok: true, value: { records, next: rows.length > limit && last !== undefined ? `${last.created}.${last.id}` : null } }
}

/** @throws {never} */
function rowOf(sql: Sql, shelved: Shelved, id: string): SqlRow | undefined {
  return sql.exec("SELECT id, owner, body, created, changed FROM records WHERE shelf = ? AND collection = ? AND id = ?", shelved.shelf, shelved.collection, id)[0]
}

/** @throws {never} */
export function read(sql: Sql, shelved: Shelved, visitor: AppVisitor, id: string): Done<WireRecord> {
  const row = rowOf(sql, shelved, id)
  if (row === undefined || !mayReadRecord(shelved.shelf, visitor, textOf(row, "owner"))) return { ok: false, refused: "not_found" }
  return { ok: true, value: wire(row, visitor) }
}

/** @throws {never} */
export function add(sql: Sql, shelved: Shelved, visitor: AppVisitor, body: string, at: { readonly now: number; readonly from: string }): Done<WireRecord> {
  if (!mayAddRecord(shelved.shelf, visitor)) return { ok: false, refused: refusedFor(visitor) }
  const size = encoder.encode(body).length
  if (!recordFits(size, bytesKept(sql))) return { ok: false, refused: size > recordBytes ? "too_large" : "full" }
  if (!visitor.appMaker && heldToTheUserShare(shelved.shelf)) {
    if (!userFits(size, userKept(sql, visitor.appUser))) return { ok: false, refused: "user_full" }
    if (!usersFit(size, usersKept(sql))) return { ok: false, refused: "full" }
    const minute = startOf(at.now, minuteMs)
    if (!mayUserAdd(counted(sql, "user-adds", visitor.appUser, minute))) return { ok: false, refused: "too_many" }
    bump(sql, "user-adds", visitor.appUser, minute, at.now, inboxCountsMs)
  }
  if (shelved.shelf === "InboxShelf") {
    if (!inboxFits(size, inboxKept(sql), bytesKept(sql))) return { ok: false, refused: "inbox_full" }
    const minute = startOf(at.now, minuteMs)
    const day = startOf(at.now, dayMs)
    if (!visitor.appMaker) {
      if (!mayAddToInbox(counted(sql, "inbox", at.from, minute), counted(sql, "inbox-all", "", minute), counted(sql, "inbox-day", at.from, day))) return { ok: false, refused: "too_many" }
      bump(sql, "inbox", at.from, minute, at.now, inboxCountsMs)
      bump(sql, "inbox-all", "", minute, at.now, inboxCountsMs)
      bump(sql, "inbox-day", at.from, day, at.now)
    }
  }
  const id = freshId()
  sql.exec("INSERT INTO records (shelf, collection, id, owner, body, created, changed) VALUES (?, ?, ?, ?, ?, ?, ?)", shelved.shelf, shelved.collection, id, visitor.appUser, body, at.now, at.now)
  keepBytes(sql, shelved.shelf, visitor.appUser, size)
  const row = rowOf(sql, shelved, id)
  return row === undefined ? { ok: false, refused: "not_found" } : { ok: true, value: wire(row, visitor) }
}

/** @throws {never} */
function changeable(sql: Sql, shelved: Shelved, visitor: AppVisitor, id: string): Done<SqlRow> {
  const row = rowOf(sql, shelved, id)
  if (row === undefined || !mayReadRecord(shelved.shelf, visitor, textOf(row, "owner"))) return { ok: false, refused: "not_found" }
  if (!mayChangeRecord(shelved.shelf, visitor, textOf(row, "owner"))) return { ok: false, refused: refusedFor(visitor) }
  return { ok: true, value: row }
}

/** @throws {never} */
export function change(sql: Sql, shelved: Shelved, visitor: AppVisitor, id: string, body: string, now: number): Done<WireRecord> {
  const found = changeable(sql, shelved, visitor, id)
  if (!found.ok) return found
  const size = encoder.encode(body).length
  const was = encoder.encode(textOf(found.value, "body")).length
  const owner = textOf(found.value, "owner")
  if (!recordFits(size, bytesKept(sql) - was)) return { ok: false, refused: size > recordBytes ? "too_large" : "full" }
  if (!visitor.appMaker && heldToTheUserShare(shelved.shelf) && !userFits(size, userKept(sql, owner) - was)) return { ok: false, refused: "user_full" }
  if (!visitor.appMaker && heldToTheUserShare(shelved.shelf) && !usersFit(size, usersKept(sql) - was)) return { ok: false, refused: "full" }
  if (shelved.shelf === "InboxShelf" && !inboxFits(size, inboxKept(sql) - was, bytesKept(sql) - was)) return { ok: false, refused: "inbox_full" }
  sql.exec("UPDATE records SET body = ?, changed = ? WHERE shelf = ? AND collection = ? AND id = ?", body, now, shelved.shelf, shelved.collection, id)
  keepBytes(sql, shelved.shelf, owner, size - was)
  const row = rowOf(sql, shelved, id)
  return row === undefined ? { ok: false, refused: "not_found" } : { ok: true, value: wire(row, visitor) }
}

/** @throws {never} */
export function remove(sql: Sql, shelved: Shelved, visitor: AppVisitor, id: string): Done<{ readonly removed: true }> {
  const found = changeable(sql, shelved, visitor, id)
  if (!found.ok) return found
  sql.exec("DELETE FROM records WHERE shelf = ? AND collection = ? AND id = ?", shelved.shelf, shelved.collection, id)
  keepBytes(sql, shelved.shelf, textOf(found.value, "owner"), -encoder.encode(textOf(found.value, "body")).length)
  return { ok: true, value: { removed: true } }
}

export interface Collection {
  readonly shelf: AppShelf
  readonly collection: string
  readonly records: number
  readonly bytes: number
}

export interface Room {
  readonly bytes: number
  readonly inboxBytes: number
  readonly usersBytes: number
  readonly people: number
  readonly collections: ReadonlyArray<Collection>
}

/** @throws {never} */
export function roomOf(sql: Sql): Room {
  const collections = sql.exec("SELECT shelf, collection, COUNT(*) AS records, COALESCE(SUM(LENGTH(CAST(body AS BLOB))), 0) AS bytes FROM records GROUP BY shelf, collection ORDER BY shelf, collection")
    .map((row) => ({ shelf: shelfNamed[textOf(row, "shelf")] ?? "MineShelf", collection: textOf(row, "collection"), records: numberOf(row, "records"), bytes: numberOf(row, "bytes") }))
  const people = numberOf(sql.exec("SELECT COUNT(*) AS people FROM users")[0], "people")
  return { bytes: bytesKept(sql), inboxBytes: inboxKept(sql), usersBytes: usersKept(sql), people, collections }
}

export interface Cursor {
  readonly created: number
  readonly id: string
}

export interface KeptRecord {
  readonly id: string
  readonly by: string
  readonly created: number
  readonly changed: number
  readonly body: string
}

/** @throws {never} */
function nextOf<A extends Cursor>(rows: ReadonlyArray<A>, limit: number): string | null {
  const last = rows[limit - 1]
  return rows.length > limit && last !== undefined ? `${last.created}.${last.id}` : null
}

/** @throws {never} */
export function shelfPage(sql: Sql, shelved: Shelved, limit: number, after: Cursor | undefined): { readonly records: ReadonlyArray<KeptRecord>; readonly next: string | null } {
  const later = after === undefined ? "" : " AND (r.created < ? OR (r.created = ? AND r.id < ?))"
  const rows = sql.exec(`SELECT r.id AS id, COALESCE(u.email, '') AS email, r.created AS created, r.changed AS changed, r.body AS body FROM records r LEFT JOIN users u ON u.id = r.owner WHERE r.shelf = ? AND r.collection = ?${later} ORDER BY r.created DESC, r.id DESC LIMIT ?`,
    shelved.shelf, shelved.collection, ...(after === undefined ? [] : [after.created, after.created, after.id]), limit + 1)
    .map((row) => ({ id: textOf(row, "id"), by: textOf(row, "email"), created: numberOf(row, "created"), changed: numberOf(row, "changed"), body: textOf(row, "body") }))
  return { records: rows.slice(0, limit), next: nextOf(rows, limit) }
}

export interface Person {
  readonly id: string
  readonly email: string
  readonly created: number
  readonly bytes: number
  readonly records: number
}

/** @throws {never} */
export function peoplePage(sql: Sql, limit: number, after: Cursor | undefined): { readonly people: ReadonlyArray<Person>; readonly next: string | null } {
  const later = after === undefined ? "" : " WHERE (u.created < ? OR (u.created = ? AND u.id < ?))"
  const rows = sql.exec(`SELECT u.id AS id, u.email AS email, u.created AS created, (SELECT COUNT(*) FROM records r WHERE r.owner = u.id) AS records, (SELECT COALESCE(SUM(LENGTH(CAST(r.body AS BLOB))), 0) FROM records r WHERE r.owner = u.id) AS bytes FROM users u${later} ORDER BY u.created DESC, u.id DESC LIMIT ?`,
    ...(after === undefined ? [] : [after.created, after.created, after.id]), limit + 1)
    .map((row) => ({ id: textOf(row, "id"), email: textOf(row, "email"), created: numberOf(row, "created"), bytes: numberOf(row, "bytes"), records: numberOf(row, "records") }))
  return { people: rows.slice(0, limit), next: nextOf(rows, limit) }
}

const makerSeat: AppVisitor = { appUser: "", appMaker: true }

/** @throws {never} */
export function removeMany(sql: Sql, shelved: Shelved, ids: ReadonlyArray<string>): number {
  return ids.filter((id) => remove(sql, shelved, makerSeat, id).ok).length
}

/** @throws {never} */
function clearWhere(sql: Sql, shelf: AppShelf, collection: string | undefined): number {
  const which = collection === undefined ? "" : " AND collection = ?"
  const binds = collection === undefined ? [shelf] : [shelf, collection]
  const freed = sql.exec(`SELECT owner, COUNT(*) AS records, COALESCE(SUM(LENGTH(CAST(body AS BLOB))), 0) AS bytes FROM records WHERE shelf = ?${which} GROUP BY owner`, ...binds)
  sql.exec(`DELETE FROM records WHERE shelf = ?${which}`, ...binds)
  for (const row of freed) keepBytes(sql, shelf, textOf(row, "owner"), -numberOf(row, "bytes"))
  return freed.reduce((sum, row) => sum + numberOf(row, "records"), 0)
}

/** @throws {never} */
export function clear(sql: Sql, shelved: Shelved): number {
  return clearWhere(sql, shelved.shelf, shelved.collection)
}

export interface SiteRecord {
  readonly collection: string
  readonly id: string
  readonly body: string
  readonly created: number
  readonly changed: number
}

/** @throws {never} */
export function siteOut(sql: Sql, after: number, limit: number): { readonly records: ReadonlyArray<SiteRecord>; readonly next: number | null } {
  const rows = sql.exec("SELECT rowid AS at, collection, id, body, created, changed FROM records WHERE shelf = 'SiteShelf' AND rowid > ? ORDER BY rowid LIMIT ?", after, limit + 1)
  const records = rows.slice(0, limit).map((row) => ({ collection: textOf(row, "collection"), id: textOf(row, "id"), body: textOf(row, "body"), created: numberOf(row, "created"), changed: numberOf(row, "changed") }))
  return { records, next: rows.length > limit ? numberOf(rows[limit - 1], "at") : null }
}

/** @throws {never} */
export function siteIn(sql: Sql, records: ReadonlyArray<SiteRecord>, fresh: boolean): boolean {
  if (fresh) clearWhere(sql, "SiteShelf", undefined)
  for (const record of records) {
    const size = encoder.encode(record.body).length
    if (!recordFits(size, bytesKept(sql))) return false
    const added = sql.exec("INSERT INTO records (shelf, collection, id, owner, body, created, changed) VALUES ('SiteShelf', ?, ?, '', ?, ?, ?) ON CONFLICT (shelf, collection, id) DO NOTHING RETURNING id", record.collection, record.id, record.body, record.created, record.changed)
    if (added.length > 0) keepBytes(sql, "SiteShelf", "", size)
  }
  return true
}

const exportPage = 200

function* exportChunks(sql: Sql, address: string, now: number): Generator<string> {
  yield `{"address":${JSON.stringify(address)},"exported":${JSON.stringify(new Date(now).toISOString())},"people":[`
  let comma = ""
  for (let after = 0; ;) {
    const rows = sql.exec("SELECT rowid AS at, id, email, created FROM users WHERE rowid > ? ORDER BY rowid LIMIT ?", after, exportPage)
    if (rows.length === 0) break
    yield rows.map((row) => {
      const said = `${comma}${JSON.stringify({ id: textOf(row, "id"), email: textOf(row, "email"), joined: new Date(numberOf(row, "created")).toISOString() })}`
      comma = ","
      return said
    }).join("")
    after = numberOf(rows.at(-1), "at")
  }
  yield `],"records":[`
  comma = ""
  for (let after = 0; ;) {
    const rows = sql.exec("SELECT rowid AS at, shelf, collection, id, owner, body, created, changed FROM records WHERE rowid > ? ORDER BY rowid LIMIT ?", after, exportPage)
    if (rows.length === 0) break
    yield rows.map((row) => {
      const head = JSON.stringify({ shelf: textOf(row, "shelf"), collection: textOf(row, "collection"), id: textOf(row, "id"), by: textOf(row, "owner") || null, created: new Date(numberOf(row, "created")).toISOString(), changed: new Date(numberOf(row, "changed")).toISOString() })
      const said = `${comma}${head.slice(0, -1)},"data":${textOf(row, "body")}}`
      comma = ","
      return said
    }).join("")
    after = numberOf(rows.at(-1), "at")
  }
  yield "]}"
}

/** @throws {never} */
export function exportStream(sql: Sql, address: string, now: number): ReadableStream<Uint8Array> {
  const chunks = exportChunks(sql, address, now)
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const next = chunks.next()
      if (next.done === true) controller.close()
      else controller.enqueue(encoder.encode(next.value))
    },
  })
}
