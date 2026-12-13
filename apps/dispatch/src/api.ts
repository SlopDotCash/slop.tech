// spec/hosting/index.md, "Story: Keep what my app's users save"; spec/hosting/index.md, "A record's shelf says who reads it and who adds to it, and only its owner or a maker changes it"; spec/hosting/index.md, "A sign-in link works once, within 15 minutes, at the address that sent it, and a session lasts 30 days or until sign-out"; spec/hosting/index.md, "Sign-in mail comes from slop.tech, names the address, carries nothing the app wrote, and is limited to 5 an hour per email and 200 a day per address"; spec/hosting/index.md, "Each address keeps its own saved data and users; publishing, going back, stopping, a pause, a takedown, deleting, restoring and renaming keep them; only the purge erases them"
import { recordBytes, sessionMs, type AppShelf } from "@vc/hosting"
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
import { cookieOf, hostCookie, pathBack } from "./pass.ts"
import { escapeHtml } from "./security.ts"
import { add, askLink, change, digestOf, endSession, erase, forget, list, read, ready, remove, useLink, visitorOf, type Done, type Shelved, type Sql } from "./store.ts"

export const appCookie = "__Host-slop_app"
export const storeHeader = "x-slop-store"
const storeOrigin = "https://store.invalid"

const StoreAsk = Schema.Struct({
  kind: Schema.Literals(["answer", "erase"]),
  host: Schema.String,
  maker: Schema.Boolean,
  now: Schema.Number,
  from: Schema.String,
  report: Schema.String,
})
export type StoreAsk = typeof StoreAsk.Type

export interface StoreEnv {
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

const shelves: Readonly<Record<ShelfName, AppShelf>> = { mine: "MineShelf", shared: "SharedShelf", site: "SiteShelf", inbox: "InboxShelf" }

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

async function bodyOf<A>(request: Request, schema: Schema.Codec<A>): Promise<A | "too_large" | undefined> {
  const text = await request.text().catch(() => "")
  if (new TextEncoder().encode(text).length > 2 * recordBytes) return "too_large"
  try {
    return Option.getOrUndefined(Schema.decodeUnknownOption(schema)(JSON.parse(text)))
  } catch {
    return undefined
  }
}

/** @throws {never} */
function stored(data: unknown): string | undefined {
  return data === undefined ? undefined : JSON.stringify(data)
}

/** @throws {never} */
function emailOf(raw: string): string | undefined {
  const email = raw.trim().toLowerCase()
  return email.length <= 254 && /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/.test(email) ? email : undefined
}

/** @throws {never} */
function afterOf(raw: string | null): { readonly created: number; readonly id: string } | undefined | "bad" {
  if (raw === null || raw === "") return undefined
  const [created = "", id = ""] = raw.split(".")
  return /^\d{1,16}$/.test(created) && recordIdPattern.test(id) ? { created: Number(created), id } : "bad"
}

/** @throws {never} */
function limitOf(raw: string | null): number | undefined {
  if (raw === null || raw === "") return 50
  return /^\d{1,3}$/.test(raw) && Number(raw) >= 1 && Number(raw) <= 100 ? Number(raw) : undefined
}

/** @throws {never} */
function spentLink(back: string): Response {
  const html = [
    "<!doctype html>",
    '<html lang="en">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sign-in link used up · slop.tech</title></head>',
    `<body><main><h1>This sign-in link no longer works</h1><p>Each link works once, for 15 minutes. Ask the app for a new one.</p><p><a href="${escapeHtml(back)}">Back to the app</a></p><footer>slop.tech</footer></main></body>`,
    "</html>",
  ].join("")
  return new Response(html, { status: 400, headers: { ...plain, "content-type": "text/html; charset=utf-8" } })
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

async function signIn(sql: Sql, env: StoreEnv, request: Request, asked: StoreAsk): Promise<Response> {
  const body = await bodyOf(request, SignInAsked)
  if (body === "too_large") return problem("too_large")
  const email = body === undefined ? undefined : emailOf(body.email)
  if (body === undefined || email === undefined) return problem("bad_request")
  const config = emailConfigFrom({ email: env.EMAIL_API ?? "" }, { ...env })
  if (config === undefined) return problem("unavailable")
  const next = pathBack(body.next ?? "/")
  const token = await askLink(sql, { email, next, host: asked.host, now: asked.now })
  if (!token.ok) return problem(token.refused)
  const link = new URL(`https://${asked.host}/_slop/sign-in`)
  link.searchParams.set("token", token.value)
  link.searchParams.set("next", next)
  const mail = signInMail(asked.host, link.toString(), asked.report)
  const sent = await sendTransactionalEmail(config, { to: email, ...mail, idempotencyKey: await digestOf(token.value) }).then(() => true, () => false)
  return sent ? json({ sent: true }, 202) : problem("unavailable")
}

export async function answerStore(sql: Sql, env: StoreEnv, request: Request): Promise<Response> {
  const asked = Option.getOrUndefined(Schema.decodeUnknownOption(Schema.fromJsonString(StoreAsk))(request.headers.get(storeHeader) ?? ""))
  if (asked === undefined) return problem("bad_request")
  if (asked.kind === "erase") {
    erase(sql)
    return json({ erased: true })
  }
  ready(sql)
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
      return signIn(sql, env, request, asked)
    case "link": {
      const used = await useLink(sql, url.searchParams.get("token") ?? "", asked.host, asked.now)
      if (used === undefined) return spentLink(pathBack(url.searchParams.get("next")))
      const headers = new Headers({ ...plain, location: used.next })
      headers.append("set-cookie", hostCookie(appCookie, used.session, sessionMs / 1000))
      return new Response(null, { status: 303, headers })
    }
    case "signOut":
      if (session !== undefined) await endSession(sql, session)
      return json({ signedOut: true }, 200, [cleared])
    case "leave":
      if (visitor.appUser === "") return problem("sign_in_needed")
      forget(sql, signed)
      return json({ deleted: true }, 200, [cleared])
    case "maker":
      return problem("not_found")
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
      return data === undefined ? problem("bad_request") : answered(change(sql, shelved, visitor, id, data, asked.now))
    }
    case "add": {
      const shelved = shelvedOf(route.params)
      if (shelved === undefined) return problem("not_found")
      const body = await bodyOf(request, RecordSent)
      if (body === "too_large") return problem("too_large")
      const data = body === undefined ? undefined : stored(body.data)
      return data === undefined ? problem("bad_request") : answered(add(sql, shelved, visitor, data, { now: asked.now, from: asked.from }), 201)
    }
    default: {
      const _exhaustive: never = route.kind
      return _exhaustive
    }
  }
}

/** @throws {never} */
function sameOrigin(request: Request, host: string): boolean {
  const type = (request.headers.get("content-type") ?? "").toLowerCase().split(";")[0]?.trim()
  const site = request.headers.get("sec-fetch-site")
  const origin = request.headers.get("origin")
  return type === "application/json" && (site === "same-origin" || origin === `https://${host}`)
}

const passedOn = ["cookie", "content-type", "accept"]

export interface Answering {
  readonly stores: AppStores | undefined
  readonly address: string
  readonly host: string
  readonly maker: boolean
  readonly now: number
  readonly report: string
}

export async function answerApp(request: Request, answering: Answering): Promise<Response> {
  const method = request.method.toUpperCase()
  if (method !== "GET" && method !== "HEAD" && !sameOrigin(request, answering.host)) return problem("cross_origin")
  if (answering.stores === undefined) return problem("unavailable")
  const url = new URL(request.url)
  const headers = new Headers()
  for (const name of passedOn) {
    const value = request.headers.get(name)
    if (value !== null) headers.set(name, value)
  }
  const from = await digestOf(request.headers.get("cf-connecting-ip") ?? "")
  const asked: StoreAsk = { kind: "answer", host: answering.host, maker: answering.maker, now: answering.now, from, report: answering.report }
  headers.set(storeHeader, JSON.stringify(asked))
  const hasBody = method !== "GET" && method !== "HEAD"
  const body = hasBody ? await request.text() : undefined
  return answering.stores.at(answering.address).fetch(new Request(new URL(`${url.pathname}${url.search}`, storeOrigin), { method, headers, redirect: "manual", ...(body === undefined ? {} : { body }) }))
}

export async function eraseApp(stores: AppStores, app: string): Promise<void> {
  const asked: StoreAsk = { kind: "erase", host: "", maker: false, now: 0, from: "", report: "" }
  for (const part of ["preview", "published"] as const) {
    const answer = await stores.at(appAddress(app, part)).fetch(new Request(new URL("/_slop/erase", storeOrigin), { method: "POST", headers: { [storeHeader]: JSON.stringify(asked) } }))
    if (!answer.ok) throw new Error(`the store of ${appAddress(app, part)} was not erased`)
  }
}

/** @throws {never} */
export function sqlAppStores(open: (address: string) => Sql, env: StoreEnv = {}): AppStores {
  return { at: (address) => ({ fetch: (request) => answerStore(open(address), env, request) }) }
}
