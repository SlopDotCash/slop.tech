// spec/hosting/index.md, "Story: Keep what my app's users save"; spec/hosting/index.md, "A record's shelf says who reads it and who adds to it, and only its owner or a maker changes it"; spec/hosting/index.md, "A sign-in link works once, within 15 minutes, at the address that sent it, and a session lasts 30 days or until sign-out"; spec/hosting/index.md, "Sign-in mail comes from slop.tech, names the address, carries nothing the app wrote, and an account sends at most 5 an hour to one email, 20 an hour for one place, 200 a day for one app and 1,000 a day in all"; spec/hosting/index.md, "A record holds at most 64 KiB, an address keeps at most 1 GiB, and an inbox takes at most 30 records a minute from one place, 300 a minute in all and a quarter of the address's room"; spec/hosting/index.md, "One user keeps at most 64 MiB of an address on Mine and Shared and adds at most 60 records a minute there"
import {
  inboxFits,
  linkWorks,
  mayAddRecord,
  mayAddToInbox,
  mayChangeRecord,
  mayMail,
  mayReadRecord,
  mayUserAdd,
  recordBytes,
  recordFits,
  sessionWorks,
  userFits,
  type AppShelf,
  type AppVisitor,
} from "@vc/hosting"

export type SqlValue = string | number | null
export type SqlRow = Readonly<Record<string, SqlValue>>

export interface Sql {
  readonly exec: (query: string, ...binds: ReadonlyArray<SqlValue>) => ReadonlyArray<SqlRow>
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
const dayMs = 86_400_000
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
  readonly email: string
  readonly from: string
  readonly now: number
}

interface Counter {
  readonly kind: string
  readonly subject: string
  readonly since: number
}

/** @throws {never} */
function mailCounters(ask: MailAsk): { readonly email: Counter; readonly place: Counter; readonly app: Counter; readonly account: Counter } {
  const hour = startOf(ask.now, hourMs)
  const day = startOf(ask.now, dayMs)
  return {
    email: { kind: "mail-email", subject: ask.email, since: hour },
    place: { kind: "mail-place", subject: ask.from, since: hour },
    app: { kind: "mail-app", subject: ask.app, since: day },
    account: { kind: "mail-account", subject: "", since: day },
  }
}

/** @throws {never} */
export function reserveMail(sql: Sql, ask: MailAsk): boolean {
  const counters = mailCounters(ask)
  const now = (counter: Counter) => counted(sql, counter.kind, counter.subject, counter.since)
  if (!mayMail(now(counters.email), now(counters.place), now(counters.app), now(counters.account))) return false
  for (const counter of Object.values(counters)) bump(sql, counter.kind, counter.subject, counter.since, ask.now)
  return true
}

/** @throws {never} */
export function releaseMail(sql: Sql, ask: MailAsk): void {
  for (const counter of Object.values(mailCounters(ask))) {
    sql.exec("UPDATE limits SET count = MAX(0, count - 1) WHERE kind = ? AND subject = ? AND since = ?", counter.kind, counter.subject, counter.since)
  }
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

export async function useLink(sql: Sql, token: string, host: string, now: number): Promise<{ readonly session: string; readonly next: string } | undefined> {
  const link = await peekLink(sql, token, host, now)
  if (link === undefined) return undefined
  const session = freshToken()
  const sessionDigest = await digestOf(session)
  const email = link.email
  sql.exec("UPDATE links SET used = 1 WHERE digest = ?", link.digest)
  sql.exec("INSERT INTO users (id, email, created) VALUES (?, ?, ?) ON CONFLICT (email) DO NOTHING", freshId(), email, now)
  const user = textOf(sql.exec("SELECT id FROM users WHERE email = ?", email)[0], "id")
  sql.exec("INSERT INTO sessions (digest, account, started) VALUES (?, ?, ?)", sessionDigest, user, now)
  return { session, next: link.next }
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
function inboxKept(sql: Sql): number {
  return metaNumber(sql, "inboxBytes")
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
  const keys = shelf === "InboxShelf" ? ["bytes", "inboxBytes"] : ["bytes"]
  for (const key of keys) {
    sql.exec("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", key, String(Math.max(0, metaNumber(sql, key) + delta)))
  }
  if (owner === "" || !heldToTheUserShare(shelf)) return
  sql.exec("INSERT INTO owners (owner, bytes) VALUES (?, 0) ON CONFLICT (owner) DO NOTHING", owner)
  sql.exec("UPDATE owners SET bytes = MAX(0, bytes + ?) WHERE owner = ?", delta, owner)
}

/** @throws {never} */
export function forget(sql: Sql, signed: Signed): void {
  const user = signed.visitor.appUser
  const freed = sql.exec("SELECT shelf, COALESCE(SUM(LENGTH(CAST(body AS BLOB))), 0) AS bytes FROM records WHERE owner = ? GROUP BY shelf", user)
  sql.exec("DELETE FROM records WHERE owner = ?", user)
  sql.exec("DELETE FROM sessions WHERE account = ?", user)
  sql.exec("DELETE FROM links WHERE email = ?", signed.email)
  sql.exec("DELETE FROM users WHERE id = ?", user)
  sql.exec("DELETE FROM owners WHERE owner = ?", user)
  for (const row of freed) keepBytes(sql, textOf(row, "shelf") === "InboxShelf" ? "InboxShelf" : "MineShelf", "", -numberOf(row, "bytes"))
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
    const minute = startOf(at.now, minuteMs)
    if (!mayUserAdd(counted(sql, "user-adds", visitor.appUser, minute))) return { ok: false, refused: "too_many" }
    bump(sql, "user-adds", visitor.appUser, minute, at.now, inboxCountsMs)
  }
  if (shelved.shelf === "InboxShelf") {
    if (!inboxFits(size, inboxKept(sql), bytesKept(sql))) return { ok: false, refused: "inbox_full" }
    const minute = startOf(at.now, minuteMs)
    if (!visitor.appMaker) {
      if (!mayAddToInbox(counted(sql, "inbox", at.from, minute), counted(sql, "inbox-all", "", minute))) return { ok: false, refused: "too_many" }
      bump(sql, "inbox", at.from, minute, at.now, inboxCountsMs)
      bump(sql, "inbox-all", "", minute, at.now, inboxCountsMs)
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
