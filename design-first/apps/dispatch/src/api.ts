// spec/hosting/index.md, "Makers see, download and tidy everything an address keeps on slop.tech's own page"; spec/hosting/index.md, "Story: Keep what my app's users save"; spec/hosting/index.md, "A record's shelf says who reads it and who adds to it, and only its owner or a maker changes it"; spec/hosting/index.md, "A sign-in link works once, within 15 minutes, at the address that sent it, and a session lasts 30 days or until sign-out"; spec/hosting/index.md, "Sign-in mail comes from slop.tech, names the address, carries nothing the app wrote, and keeps within limits per email, place, network, app and account, counting the app's users apart from newcomers"; spec/hosting/index.md, "Each address keeps its own saved data and users; publishing, going back, stopping, a pause, a takedown, deleting, restoring and renaming keep them; only the purge erases them"; spec/billing/index.md, "Staff see what each app address keeps and what that costs a month, and are told what hosting cost is not measured"; spec/hosting/index.md, "An ask for sign-in mail that carries no puzzle answer goes at most 3 times an hour for one email and 10 times an hour for one place, at each address"; spec/hosting/index.md, "An address whose version asks for sign-in mail only with a worked puzzle takes no ask without one, and hosting notes such a version from its pages as it puts it up"
import { PlanSchema, linkMs, maySeeTheData, needsAnAnswer, recordBytes, sessionMs, type AppShelf, type AppVisitor, type Plan } from "@vc/hosting"
import {
  RecordSent,
  SignInAsked,
  appDataErrors,
  appDataRoutes,
  collectionPattern,
  emailConfigFrom,
  recordIdPattern,
  sendTransactionalEmail,
  type AppDataError,
  type AppDataRoute,
  type ShelfName,
} from "@vc/kit"
import { Schema } from "effect"
import * as Option from "effect/Option"
import { doneAt, doneOf, notAMakerPage, overviewPage, peopleSeenPage, shelfOfName, shelfSeenPage } from "./dataPage.ts"
import { cookieOf, hostCookie, makePuzzle, pathBack, workedPuzzle } from "./pass.ts"
import type { KeepRoom, TakeOnce } from "./platform.ts"
import { escapeHtml } from "./security.ts"
import {
  SiteGiven,
  SiteMoved,
  add,
  askLink,
  change,
  clear,
  digestOf,
  endSession,
  erase,
  exportStream,
  forget,
  isUser,
  list,
  peekLink,
  limitsKeptMs,
  peoplePage,
  read,
  ready,
  releaseMail,
  remove,
  removeMany,
  reserveMail,
  roomOf,
  roomToRecord,
  shelfPage,
  siteIn,
  siteOut,
  sitePageBytes,
  startSiteCopy,
  useLink,
  visitorOf,
  type Done,
  type MailAsk,
  type Shelved,
  type Sql,
} from "./store.ts"

export const appCookie = "__Host-slop_app"
export const storeHeader = "x-slop-store"
const roomHeader = "x-slop-room"
const keptHeader = "x-slop-kept"
const storeOrigin = "https://store.invalid"

const StoreAsk = Schema.Struct({
  kind: Schema.Literals(["answer", "erase", "mail", "unmail", "known", "siteStart", "siteOut", "siteIn"]),
  app: Schema.String,
  host: Schema.String,
  maker: Schema.Boolean,
  preview: Schema.Boolean,
  now: Schema.Number,
  from: Schema.String,
  network: Schema.String,
  email: Schema.String,
  toAUser: Schema.Boolean,
  worked: Schema.Boolean,
  report: Schema.String,
  plan: PlanSchema,
})
export type StoreAsk = typeof StoreAsk.Type

const SiteStarted = Schema.Struct({ copy: Schema.String })
const Known = Schema.Struct({ known: Schema.Boolean })

export interface StoreEnv {
  readonly CLOCK_NOW?: () => number
  readonly EMAIL_API?: string
  readonly CF_EMAIL_TOKEN?: string
  readonly CF_API_TOKEN?: string
  readonly CF_ACCOUNT_ID?: string
  readonly EMAIL_FROM?: string
  readonly TWIN_NAMESPACE?: string
}

export interface StoreFetcher {
  readonly fetch: (request: Request) => Promise<Response>
}

export interface AppStores {
  readonly at: (address: string) => StoreFetcher
}

const shelves: Readonly<Record<ShelfName, AppShelf>> = shelfOfName

const plain = { "cache-control": "no-store", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer" }

/** @throws {never} */
function json(body: unknown, status = 200, cookies: ReadonlyArray<string> = []): Response {
  const headers = new Headers({ ...plain, "content-type": "application/json; charset=utf-8" })
  for (const cookie of cookies) headers.append("set-cookie", cookie)
  return new Response(JSON.stringify(body), { status, headers })
}

/** @throws {never} */
export function problem(error: AppDataError): Response {
  const { status, message } = appDataErrors[error]
  return json({ error, message }, status)
}

/** @throws {never} */
function answered<A>(done: Done<A>, status = 200): Response {
  return done.ok ? json(done.value, status) : problem(done.refused)
}

/** @throws {never} */
export function appAddress(app: string, part: "preview" | "published"): string {
  return `${app}#${part}`
}

/** @throws {never} */
export function isAppData(pathname: string): boolean {
  return pathname === "/_slop" || pathname.startsWith("/_slop/")
}

/** @throws {never} */
export function routeOf(method: string, pathname: string): { readonly kind: AppDataRoute["kind"]; readonly params: Readonly<Record<string, string>> } | undefined {
  const asked = pathname.split("/").filter((part) => part !== "")
  for (const route of appDataRoutes) {
    if (route.method !== method) continue
    const parts = (route.path.split("?")[0] ?? "").split("/").filter((part) => part !== "")
    if (parts.length !== asked.length) continue
    const params: Record<string, string> = {}
    const matches = parts.every((part, at) => {
      const value = asked[at] ?? ""
      if (!part.startsWith("<")) return part === value
      params[part.slice(1, -1)] = value
      return true
    })
    if (matches) return { kind: route.kind, params }
  }
  return undefined
}

/** @throws {never} */
function shelvedOf(params: Readonly<Record<string, string>>): Shelved | undefined {
  const shelf = Object.hasOwn(shelves, params.shelf ?? "") ? shelves[params.shelf as ShelfName] : undefined
  const collection = params.collection ?? ""
  return shelf === undefined || !collectionPattern.test(collection) ? undefined : { shelf, collection }
}

const bodyBytes = 2 * recordBytes

type Read = { readonly kind: "read"; readonly text: string } | { readonly kind: "tooLarge" }

const tooLarge: Read = { kind: "tooLarge" }

async function cappedText(request: Request, limit = bodyBytes): Promise<Read> {
  const declared = Number(request.headers.get("content-length") ?? "")
  if (Number.isFinite(declared) && declared > limit) return tooLarge
  const reader: ReadableStreamDefaultReader<Uint8Array> | undefined = request.body?.getReader()
  if (reader === undefined) return { kind: "read", text: "" }
  const chunks: Array<Uint8Array> = []
  let size = 0
  for (;;) {
    const next = await reader.read()
    if (next.done) break
    size += next.value.length
    if (size > limit) {
      await reader.cancel()
      return tooLarge
    }
    chunks.push(next.value)
  }
  const bytes = new Uint8Array(size)
  let at = 0
  for (const chunk of chunks) {
    bytes.set(chunk, at)
    at += chunk.length
  }
  return { kind: "read", text: new TextDecoder().decode(bytes) }
}

async function bodyOf<A>(request: Request, schema: Schema.Codec<A>, limit = bodyBytes): Promise<A | "too_large" | undefined> {
  const read = await cappedText(request, limit).catch((): Read => ({ kind: "read", text: "" }))
  if (read.kind === "tooLarge") return "too_large"
  try {
    return Option.getOrUndefined(Schema.decodeUnknownOption(schema)(JSON.parse(read.text)))
  } catch {
    return undefined
  }
}

/** @throws {never} */
function stored(data: unknown): string | undefined {
  return data === undefined ? undefined : JSON.stringify(data)
}

/** @throws {never} */
function mailAskOf(asked: StoreAsk): MailAsk {
  return { app: asked.app, address: appAddress(asked.app, asked.preview ? "preview" : "published"), email: asked.email, from: asked.from, network: asked.network, toAUser: asked.toAUser, worked: asked.worked, now: asked.now }
}

/** @throws {never} */
function emailOf(raw: string): string | undefined {
  const email = raw.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : undefined
}

/** @throws {never} */
function countedEmail(email: string): string {
  const at = email.lastIndexOf("@")
  return `${email.slice(0, at).split("+")[0] ?? ""}${email.slice(at)}`
}

/** @throws {never} */
export function afterOf(raw: string | null): { readonly created: number; readonly id: string } | undefined | "bad" {
  if (raw === null || raw === "") return undefined
  const [created = "", id = ""] = raw.split(".")
  return /^\d{1,16}$/.test(created) && recordIdPattern.test(id) ? { created: Number(created), id } : "bad"
}

/** @throws {never} */
function limitOf(raw: string | null): number | undefined {
  if (raw === null || raw === "") return 50
  return /^\d{1,3}$/.test(raw) && Number(raw) >= 1 && Number(raw) <= 100 ? Number(raw) : undefined
}

const pageHeaders = {
  ...plain,
  "referrer-policy": "same-origin",
  "content-type": "text/html; charset=utf-8",
  "content-security-policy": "default-src 'none'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'",
}

/** @throws {never} */
function linkPage(title: string, body: string, status: number): Response {
  const html = [
    "<!doctype html>",
    '<html lang="en">',
    `<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)} · slop.tech</title></head>`,
    `<body><main>${body}<footer>slop.tech</footer></main></body>`,
    "</html>",
  ].join("")
  return new Response(html, { status, headers: pageHeaders })
}

/** @throws {never} */
function spentLink(back: string): Response {
  return linkPage("Sign-in link used up", `<h1>This sign-in link no longer works</h1><p>Each link works once, for 15 minutes. Ask the app for a new one.</p><p><a href="${escapeHtml(back)}">Back to the app</a></p>`, 400)
}

/** @throws {never} */
function confirmLink(host: string, email: string, token: string, next: string): Response {
  return linkPage(`Sign in to ${host}`, [
    `<h1>Sign in to ${escapeHtml(host)}</h1>`,
    `<p>as ${escapeHtml(email)}</p>`,
    '<form method="post" action="/_slop/sign-in/link">',
    `<input type="hidden" name="token" value="${escapeHtml(token)}">`,
    `<input type="hidden" name="next" value="${escapeHtml(next)}">`,
    '<button type="submit">Sign in</button>',
    "</form>",
    "<p>If you did not ask to sign in, close this page.</p>",
  ].join(""), 200)
}

/** @throws {never} */
function crowdedLink(back: string): Response {
  return linkPage("Too many new sign-ups", `<h1>Too many people signed up from here today</h1><p>Try this app again tomorrow. People who signed up before can still sign in.</p><p><a href="${escapeHtml(back)}">Back to the app</a></p>`, 429)
}

/** @throws {never} */
function signInMail(host: string, link: string, report: string): { readonly subject: string; readonly text: string } {
  return {
    subject: `Sign in to ${host}`,
    text: [
      `Sign in to ${host}:`,
      "",
      link,
      "",
      "This link works once, for 15 minutes. If you did not ask to sign in, ignore this email.",
      "",
      `slop.tech sent this for the app at ${host}. To report the app: ${report}`,
    ].join("\n"),
  }
}

type ScheduleExpiry = (atMs: number) => Promise<void>

async function signIn(sql: Sql, env: StoreEnv, request: Request, asked: StoreAsk, pruneAt: ScheduleExpiry): Promise<Response> {
  const body = await bodyOf(request, SignInAsked)
  if (body === "too_large") return problem("too_large")
  const email = body === undefined ? undefined : emailOf(body.email)
  if (body === undefined || email === undefined) return problem("bad_request")
  const { CLOCK_NOW: _clock, EMAIL_API, ...secrets } = env
  const config = emailConfigFrom({ email: EMAIL_API ?? "" }, secrets)
  if (config === undefined) return problem("unavailable")
  await pruneAt(asked.now + linkMs)
  const token = await askLink(sql, { email, next: pathBack(body.next ?? "/"), host: asked.host, now: asked.now })
  const link = new URL(`https://${asked.host}/_slop/sign-in`)
  link.searchParams.set("token", token)
  const mail = signInMail(asked.host, link.toString(), asked.report)
  const sent = await sendTransactionalEmail(config, { to: email, ...mail, idempotencyKey: await digestOf(token) }).then(() => true, () => false)
  return sent ? json({ sent: true }, 202) : problem("unavailable")
}

const sitePage = 100

async function siteMoved(sql: Sql, request: Request, now: () => number, plan: Plan): Promise<Response> {
  const moved = await bodyOf(request, SiteMoved, sitePageBytes)
  if (moved === undefined || moved === "too_large") return problem("bad_request")
  if (!ready(sql)) return problem("not_found")
  const result = siteIn(sql, moved, now(), plan)
  if (result === "stale") return problem("unavailable")
  return result === "full" ? problem("full") : json({ copied: moved.records.length })
}

/** @throws {never} */
function cursorOf(raw: string | null): { readonly created: number; readonly id: string } | undefined {
  const after = afterOf(raw)
  return after === "bad" ? undefined : after
}

/** @throws {never} */
function dataSeen(sql: Sql, url: URL, asked: StoreAsk, visitor: AppVisitor): Response {
  if (!maySeeTheData(visitor)) return notAMakerPage(asked.host)
  const query = url.searchParams
  const done = doneOf(query.get("done"))
  const count = Number(query.get("n") ?? "0") || 0
  const after = cursorOf(query.get("after"))
  if (query.get("people") === "1") return peopleSeenPage({ host: asked.host, ...peoplePage(sql, 50, after), done })
  const shelved = shelvedOf({ shelf: query.get("shelf") ?? "", collection: query.get("collection") ?? "" })
  const shelf = query.get("shelf")
  if (shelved === undefined || shelf === null || !Object.hasOwn(shelves, shelf)) return overviewPage({ host: asked.host, preview: asked.preview, room: roomOf(sql), plan: asked.plan, done, count })
  return shelfSeenPage({ host: asked.host, shelf: shelf as ShelfName, collection: shelved.collection, ...shelfPage(sql, shelved, 50, after), done, count })
}

async function tidied(sql: Sql, request: Request, asked: StoreAsk, visitor: AppVisitor): Promise<Response> {
  if (!maySeeTheData(visitor)) return notAMakerPage(asked.host)
  const read = await cappedText(request).catch((): Read => ({ kind: "read", text: "" }))
  const form = new URLSearchParams(read.kind === "read" ? read.text : "")
  const shelf = form.get("shelf") ?? ""
  const shelved = shelvedOf({ shelf, collection: form.get("collection") ?? "" })
  const where: Readonly<Record<string, string>> = shelved === undefined ? {} : { shelf, collection: shelved.collection }
  switch (form.get("do") ?? "") {
    case "remove":
      return shelved === undefined ? problem("bad_request") : doneAt(where, "removed", removeMany(sql, shelved, form.getAll("id").filter((id) => recordIdPattern.test(id))))
    case "clear":
      if (shelved === undefined) return problem("bad_request")
      return form.get("sure") === "yes" ? doneAt(where, "cleared", clear(sql, shelved)) : doneAt(where, "notSure")
    case "forget":
      if (form.get("sure") !== "yes") return doneAt({ people: "1" }, "notSure")
      forget(sql, form.get("person") ?? "")
      return doneAt({ people: "1" }, "forgot")
    default:
      return problem("bad_request")
  }
}

/** @throws {never} */
function exported(sql: Sql, asked: StoreAsk, visitor: AppVisitor): Response {
  if (!maySeeTheData(visitor)) return problem("not_allowed")
  const name = `${asked.host}-${new Date(asked.now).toISOString().slice(0, 10)}.json`
  return new Response(exportStream(sql, asked.host, asked.now), {
    headers: { ...plain, "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}"` },
  })
}

/** @throws {never} */
function changesTheRoom(asked: StoreAsk, method: string): boolean {
  return asked.kind === "erase" || asked.kind === "siteStart" || asked.kind === "siteIn" || (asked.kind === "answer" && method !== "GET" && method !== "HEAD")
}

/** @throws {never} */
function withHeaders(answer: Response, change: (headers: Headers) => void): Response {
  const headers = new Headers(answer.headers)
  change(headers)
  return new Response(answer.body, { status: answer.status, statusText: answer.statusText, headers })
}

export async function answerStore(sql: Sql, env: StoreEnv, request: Request, pruneAt: ScheduleExpiry = () => Promise.resolve()): Promise<Response> {
  const asked = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.fromJsonString(StoreAsk))(request.headers.get(storeHeader) ?? ""))
  if (asked === undefined) return problem("bad_request")
  const answer = await answerAsked(sql, env, request, asked, pruneAt)
  const room = changesTheRoom(asked, request.method.toUpperCase()) ? roomToRecord(sql, asked.now, asked.kind === "erase", asked.plan) : undefined
  return room === undefined ? answer : withHeaders(answer, (headers) => {
    headers.set(roomHeader, String(room.bytes))
    headers.set(keptHeader, String(room.kept))
  })
}

async function answerAsked(sql: Sql, env: StoreEnv, request: Request, asked: StoreAsk, pruneAt: ScheduleExpiry): Promise<Response> {
  switch (asked.kind) {
    case "erase":
      erase(sql)
      return json({ erased: true })
    case "mail": {
      ready(sql)
      const reserved = reserveMail(sql, mailAskOf(asked))
      await pruneAt(asked.now + limitsKeptMs)
      return reserved ? json({ reserved: true }) : problem("too_many")
    }
    case "unmail":
      ready(sql)
      releaseMail(sql, mailAskOf(asked))
      return json({ released: true })
    case "known":
      return ready(sql) ? json({ known: isUser(sql, asked.email) }) : problem("not_found")
    case "siteStart": {
      if (!ready(sql)) return problem("not_found")
      const started = startSiteCopy(sql, asked.now)
      await pruneAt(started.expires)
      return json(started)
    }
    case "siteOut":
      return ready(sql) ? json(siteOut(sql, Number(new URL(request.url).searchParams.get("after") ?? "0") || 0, sitePage)) : problem("not_found")
    case "siteIn":
      return siteMoved(sql, request, env.CLOCK_NOW ?? Date.now, asked.plan)
    case "answer":
      break
    default: {
      const _exhaustive: never = asked.kind
      return _exhaustive
    }
  }
  if (!ready(sql)) return problem("not_found")
  const url = new URL(request.url)
  const route = routeOf(request.method.toUpperCase(), url.pathname)
  if (route === undefined) return problem("not_found")
  const session = cookieOf(request.headers.get("cookie"), appCookie)
  const signed = await visitorOf(sql, session, asked.maker, asked.now)
  const visitor = signed.visitor
  const cleared = hostCookie(appCookie, "", 0)
  switch (route.kind) {
    case "me":
      return json({ user: visitor.appUser === "" ? null : { id: visitor.appUser, email: signed.email }, maker: visitor.appMaker })
    case "signIn":
      return signIn(sql, env, request, asked, pruneAt)
    case "link": {
      const token = url.searchParams.get("token") ?? ""
      const seen = await peekLink(sql, token, asked.host, asked.now)
      return seen === undefined ? spentLink("/") : confirmLink(asked.host, seen.email, token, seen.next)
    }
    case "useLink": {
      const read = await cappedText(request).catch((): Read => ({ kind: "read", text: "" }))
      const form = new URLSearchParams(read.kind === "read" ? read.text : "")
      const used = await useLink(sql, form.get("token") ?? "", { host: asked.host, now: asked.now, from: asked.from })
      if (used.kind === "spent") return spentLink(pathBack(form.get("next")))
      if (used.kind === "crowded") return crowdedLink(used.next)
      await pruneAt(asked.now + sessionMs)
      const headers = new Headers({ ...plain, location: used.next })
      headers.append("set-cookie", hostCookie(appCookie, used.session, sessionMs / 1000))
      return new Response(null, { status: 303, headers })
    }
    case "signOut":
      if (session !== undefined) await endSession(sql, session)
      return json({ signedOut: true }, 200, [cleared])
    case "leave":
      if (visitor.appUser === "") return problem("sign_in_needed")
      forget(sql, visitor.appUser)
      return json({ deleted: true }, 200, [cleared])
    case "maker":
    case "puzzle":
      return problem("not_found")
    case "data":
      return dataSeen(sql, url, asked, visitor)
    case "tidy":
      return tidied(sql, request, asked, visitor)
    case "export":
      return exported(sql, asked, visitor)
    case "list": {
      const shelved = shelvedOf(route.params)
      const limit = limitOf(url.searchParams.get("limit"))
      const after = afterOf(url.searchParams.get("after"))
      if (shelved === undefined || limit === undefined || after === "bad") return problem(shelved === undefined ? "not_found" : "bad_request")
      return answered(list(sql, shelved, visitor, limit, after))
    }
    case "read":
    case "change":
    case "remove": {
      const shelved = shelvedOf(route.params)
      const id = route.params.id ?? ""
      if (shelved === undefined || !recordIdPattern.test(id)) return problem("not_found")
      if (route.kind === "read") return answered(read(sql, shelved, visitor, id))
      if (route.kind === "remove") return answered(remove(sql, shelved, visitor, id))
      const body = await bodyOf(request, RecordSent)
      if (body === "too_large") return problem("too_large")
      const data = body === undefined ? undefined : stored(body.data)
      return data === undefined ? problem("bad_request") : answered(change(sql, shelved, visitor, id, data, { now: asked.now, plan: asked.plan }))
    }
    case "add": {
      const shelved = shelvedOf(route.params)
      if (shelved === undefined) return problem("not_found")
      const body = await bodyOf(request, RecordSent)
      if (body === "too_large") return problem("too_large")
      const data = body === undefined ? undefined : stored(body.data)
      return data === undefined ? problem("bad_request") : answered(add(sql, shelved, visitor, data, { now: asked.now, from: asked.from, plan: asked.plan }), 201)
    }
    default: {
      const _exhaustive: never = route.kind
      return _exhaustive
    }
  }
}

type BodyKind = "json" | "form" | "none"

const sentBy: Readonly<Record<AppDataRoute["kind"], BodyKind>> = {
  me: "none", signIn: "json", puzzle: "none", link: "none", useLink: "form", signOut: "none", leave: "none", maker: "none",
  data: "none", tidy: "form", export: "none", list: "none", add: "json", read: "none", change: "json", remove: "none",
}

/** @throws {never} */
function sameOrigin(request: Request, host: string, sent: BodyKind): boolean {
  const type = (request.headers.get("content-type") ?? "").toLowerCase().split(";")[0]?.trim()
  const site = request.headers.get("sec-fetch-site")
  const origin = request.headers.get("origin")
  const typed = sent === "none" || type === (sent === "json" ? "application/json" : "application/x-www-form-urlencoded")
  return typed && (site === "same-origin" || origin === `https://${host}`)
}

/** @throws {never} */
function hextets(address: string): ReadonlyArray<string> | undefined {
  const [head = "", tail, ...extra] = address.split("::")
  if (extra.length > 0) return undefined
  const front = head === "" ? [] : head.split(":")
  const back = tail === undefined || tail === "" ? [] : tail.split(":")
  const gap = tail === undefined ? 0 : 8 - front.length - back.length
  const all = [...front, ...Array.from({ length: Math.max(0, gap) }, () => "0"), ...back]
  return all.length === 8 && all.every((part) => /^[0-9a-f]{1,4}$/.test(part)) ? all.map((part) => part.padStart(4, "0")) : undefined
}

/** @throws {never} */
function prefixOf(ip: string, kept: number): string {
  const address = ip.trim().toLowerCase()
  if (!address.includes(":")) return address
  return hextets(address)?.slice(0, kept).join(":") ?? address
}

/** @throws {never} */
export function placeOf(ip: string): string {
  return prefixOf(ip, 4)
}

/** @throws {never} */
export function networkOf(ip: string): string {
  return prefixOf(ip, 3)
}

/** @throws {never} */
function mailCounter(app: string): string {
  return `${app.split("/")[0] ?? ""}#mail`
}

async function keyedOf(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`slop-limits:${secret}`), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  const signed = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text)))
  return [...signed].map((byte) => byte.toString(16).padStart(2, "0")).join("")
}

const passedOn = ["cookie", "content-type", "accept"]

export interface Answering {
  readonly stores: AppStores | undefined
  readonly app: string
  readonly address: string
  readonly host: string
  readonly maker: boolean
  readonly now: number
  readonly report: string
  readonly secret: string
  readonly takeOnce: TakeOnce
  readonly keepRoom: KeepRoom
  readonly plan: Plan
  readonly puzzleOnly: boolean
}

/** @throws {never} */
function sizeIn(answer: Response, header: string): number | undefined {
  const size = Number(answer.headers.get(header) ?? "")
  return answer.headers.has(header) && Number.isSafeInteger(size) && size >= 0 ? size : undefined
}

async function roomKept(answer: Response, keepRoom: KeepRoom, app: string, address: string, at: number): Promise<Response> {
  const bytes = sizeIn(answer, roomHeader)
  const kept = sizeIn(answer, keptHeader)
  if (bytes === undefined || kept === undefined) return answer
  await keepRoom({ app, part: address === appAddress(app, "preview") ? "preview" : "published", bytes, kept, at })
  return withHeaders(answer, (headers) => {
    headers.delete(roomHeader)
    headers.delete(keptHeader)
  })
}

const asking: StoreAsk = { kind: "answer", app: "", host: "", maker: false, preview: false, now: 0, from: "", network: "", email: "", toAUser: false, worked: false, report: "", plan: "Free" }

/** @throws {never} */
function storeRequest(path: string, asked: StoreAsk, init: { readonly method: string; readonly headers?: Headers; readonly body?: string } = { method: "POST" }): Request {
  const headers = new Headers(init.headers)
  headers.set(storeHeader, JSON.stringify(asked))
  return new Request(new URL(path, storeOrigin), { method: init.method, headers, redirect: "manual", ...(init.body === undefined ? {} : { body: init.body }) })
}

/** @throws {never} */
function signInOf(text: string): { readonly email: string; readonly proof: string | undefined } | undefined {
  const asked = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.fromJsonString(SignInAsked))(text))
  const email = asked === undefined ? undefined : emailOf(asked.email)
  return email === undefined ? undefined : { email, proof: asked?.proof }
}

/** @throws {never} */
function signInPurpose(host: string): string {
  return `sign-in ${host}`
}

async function puzzleTaken(answering: Answering, proof: string): Promise<AppDataError | undefined> {
  const worked = await workedPuzzle(answering.secret, proof, signInPurpose(answering.host), answering.now)
  if (worked === undefined) return "puzzle_needed"
  const taken = await answering.takeOnce({ host: answering.host, nonce: worked.nonce, until: worked.until })
  return taken === undefined ? "unavailable" : taken ? undefined : "puzzle_needed"
}

async function decoded<A>(response: Response, schema: Schema.Codec<A>): Promise<A | undefined> {
  if (!response.ok) return undefined
  return Option.getOrUndefined(Schema.decodeUnknownOption(schema)(await response.json().catch(() => undefined)))
}

async function copySite(stores: AppStores, app: string, asked: StoreAsk, keepRoom: KeepRoom): Promise<Response> {
  const from = stores.at(appAddress(app, "preview"))
  const to = stores.at(appAddress(app, "published"))
  const kept = async (request: Request) => roomKept(await to.fetch(request), keepRoom, app, appAddress(app, "published"), asked.now)
  const started = await decoded(await kept(storeRequest("/_slop/site-start", { ...asked, kind: "siteStart" })), SiteStarted)
  if (started === undefined) return problem("unavailable")
  let revision: number | undefined
  for (let after = 0; ;) {
    const given = await decoded(await from.fetch(storeRequest(`/_slop/site-out?after=${after}`, { ...asked, kind: "siteOut" }, { method: "GET" })), SiteGiven)
    if (given === undefined || (revision !== undefined && revision !== given.revision) || (given.next !== null && given.next <= after)) return problem("unavailable")
    revision = given.revision
    const page = { copy: started.copy, after, records: given.records, next: given.next } satisfies typeof SiteMoved.Type
    const taken = await kept(storeRequest("/_slop/site-in", { ...asked, kind: "siteIn" }, { method: "POST", body: JSON.stringify(page) }))
    if (taken.status === 507) return doneAt({}, "copyFull")
    if (!taken.ok) return problem("unavailable")
    if (given.next === null) return doneAt({}, "copied")
    after = given.next
  }
}

async function signInAsked(stores: AppStores, answering: Answering, asked: StoreAsk, body: string, answered: () => Promise<Response>): Promise<Response> {
  const signing = signInOf(body)
  if (signing === undefined) return problem("bad_request")
  if (answering.secret === "") return problem("unavailable")
  if (needsAnAnswer(answering.puzzleOnly, signing.proof !== undefined)) return problem("puzzle_needed")
  const refused = signing.proof === undefined ? undefined : await puzzleTaken(answering, signing.proof)
  if (refused !== undefined) return problem(refused)
  const email = signing.email
  const known = await decoded(await stores.at(answering.address).fetch(storeRequest("/_slop/known", { ...asked, kind: "known", email })), Known)
  const counter = stores.at(mailCounter(answering.app))
  const mailing: StoreAsk = { ...asked, email: await keyedOf(answering.secret, countedEmail(email)), toAUser: known?.known === true, worked: signing.proof !== undefined }
  const reserved = await counter.fetch(storeRequest("/_slop/mail", { ...mailing, kind: "mail" }))
  if (!reserved.ok) return reserved
  const answer = await answered().catch(() => problem("unavailable"))
  if (answer.status !== 202) await counter.fetch(storeRequest("/_slop/unmail", { ...mailing, kind: "unmail" }))
  return answer
}

export async function answerApp(request: Request, answering: Answering): Promise<Response> {
  const method = request.method.toUpperCase()
  const url = new URL(request.url)
  const route = routeOf(method, url.pathname)
  const sent = route === undefined ? "none" : sentBy[route.kind]
  if (method !== "GET" && method !== "HEAD" && !sameOrigin(request, answering.host, sent)) return problem("cross_origin")
  const stores = answering.stores
  if (stores === undefined) return problem("unavailable")
  if (route?.kind === "puzzle") return answering.secret === "" ? problem("unavailable") : json(await makePuzzle(answering.secret, signInPurpose(answering.host), answering.now))
  const read = sent === "none" ? undefined : await cappedText(request)
  if (read?.kind === "tooLarge") return problem("too_large")
  const body = read?.text
  const headers = new Headers()
  for (const name of passedOn) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  const ip = request.headers.get("cf-connecting-ip") ?? ""
  const asked: StoreAsk = {
    ...asking,
    app: answering.app,
    host: answering.host,
    maker: answering.maker,
    preview: answering.address === appAddress(answering.app, "preview"),
    now: answering.now,
    from: await keyedOf(answering.secret, placeOf(ip)),
    network: await keyedOf(answering.secret, networkOf(ip)),
    report: answering.report,
    plan: answering.plan,
  }
  const answered = async () => roomKept(await stores.at(answering.address).fetch(storeRequest(`${url.pathname}${url.search}`, asked, { method, headers, ...(body === undefined ? {} : { body }) })), answering.keepRoom, answering.app, answering.address, answering.now)
  if (route?.kind === "signIn") return signInAsked(stores, answering, asked, body ?? "", answered)
  if (route?.kind !== "tidy" || new URLSearchParams(body ?? "").get("do") !== "copy") return answered()
  if (!asked.maker) return notAMakerPage(asked.host)
  if (!asked.preview) return problem("not_allowed")
  return new URLSearchParams(body ?? "").get("sure") === "yes" ? copySite(stores, answering.app, asked, answering.keepRoom) : doneAt({}, "notSure")
}

export async function eraseApp(stores: AppStores, app: string, keepRoom: KeepRoom, at: number): Promise<void> {
  const asked: StoreAsk = { ...asking, kind: "erase", app, now: at }
  for (const part of ["preview", "published"] as const) {
    const answer = await stores.at(appAddress(app, part)).fetch(storeRequest("/_slop/erase", asked))
    if (!answer.ok) throw new Error(`the store of ${appAddress(app, part)} was not erased`)
    await roomKept(answer, keepRoom, app, appAddress(app, part), at)
  }
}

/** @throws {never} */
export function sqlAppStores(open: (address: string) => Sql, env: StoreEnv = {}): AppStores {
  return { at: (address) => ({ fetch: (request) => answerStore(open(address), env, request) }) }
}
