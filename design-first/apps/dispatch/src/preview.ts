import { passGoodAt } from "@vc/hosting"
import {
  checkedLifeMs,
  cookieOf,
  freshNonce,
  hostCookie,
  keepPass,
  keptLifeMs,
  makerCookie,
  makerPath,
  makerTicketPath,
  nonceCookieFor,
  nonceDigest,
  openKept,
  openPass,
  passCookie,
  passLifeMs,
  pathBack,
  ticketPath,
  ticketRoute,
  type PassPurpose,
  type PreviewPass,
} from "./pass.ts"
import { refusalResponse, type RefusalSpec } from "./security.ts"

export type Admission =
  | { readonly kind: "serve" }
  | { readonly kind: "answer"; readonly response: Response }
  | { readonly kind: "ticket"; readonly pass: PreviewPass; readonly response: Response }

export interface Admitting {
  readonly app: string
  readonly host: string
  readonly audience: "Invited" | "Anyone"
  readonly epoch: number
  readonly secret: string
  readonly control: string
  readonly now: number
}

export const privatePreview: RefusalSpec = {
  status: 403,
  code: "preview_private",
  title: "This Preview Is Private",
  detail: "Only the people invited can open this preview. Ask the person who shared it for access.",
}

const reloadPreview: RefusalSpec = {
  status: 401,
  code: "preview_reload",
  title: "Reload This Page",
  detail: "This page has been open a long time or who may open the preview changed. Reload the page to keep going.",
}

const nonceLifeS = 30 * 60

const serve: Admission = { kind: "serve" }

/** @throws {never} */
function answer(response: Response): Admission {
  return { kind: "answer", response }
}

/** @throws {never} */
function redirect(location: string, cookies: ReadonlyArray<string>): Response {
  const headers = new Headers({ location, "cache-control": "no-store", "referrer-policy": "no-referrer" })
  for (const cookie of cookies) headers.append("set-cookie", cookie)
  return new Response(null, { status: 302, headers })
}

/** @throws {never} */
function refused(request: Request, cookies: ReadonlyArray<string>): Response {
  const page = refusalResponse(request, privatePreview)
  for (const cookie of cookies) page.headers.append("set-cookie", cookie)
  return page
}

/** @throws {never} */
function navigates(request: Request): boolean {
  if ((request.method !== "GET" && request.method !== "HEAD") || request.headers.get("upgrade") !== null) return false
  const mode = request.headers.get("sec-fetch-mode")
  const dest = request.headers.get("sec-fetch-dest")
  return mode === "navigate" || dest === "document" || (mode === null && dest === null)
}

interface Binding {
  readonly app: string
  readonly host: string
  readonly epoch: number
  readonly secret: string
  readonly control: string
  readonly now: number
}

type Exchanged = { readonly kind: "bound"; readonly pass: PreviewPass; readonly cookies: ReadonlyArray<string> } | { readonly kind: "refused"; readonly cookies: ReadonlyArray<string> }

async function exchanged(request: Request, url: URL, binding: Binding, purpose: PassPurpose): Promise<Exchanged> {
  const pass = await openPass(binding.secret, url.searchParams.get("pass") ?? undefined, binding.now, purpose)
  if (pass === undefined) return { kind: "refused", cookies: [] }
  const named = nonceCookieFor(pass.nonce)
  const nonce = cookieOf(request.headers.get("cookie"), named)
  if (nonce === undefined) return { kind: "refused", cookies: [] }
  const cleared = [hostCookie(named, "", 0)]
  const bound = pass.host === binding.host && passGoodAt(binding, pass) && pass.nonce === (await nonceDigest(nonce))
  return bound ? { kind: "bound", pass, cookies: cleared } : { kind: "refused", cookies: cleared }
}

async function exchange(request: Request, url: URL, admitting: Admitting): Promise<Admission> {
  const back = pathBack(url.searchParams.get("back"))
  if (admitting.audience === "Anyone") return answer(redirect(back, []))
  const got = await exchanged(request, url, admitting, "pass")
  if (got.kind === "refused") return answer(refused(request, got.cookies))
  const kept = await keepPass(admitting.secret, { app: got.pass.app, host: got.pass.host, person: got.pass.person, epoch: got.pass.epoch, checked: admitting.now })
  return { kind: "ticket", pass: got.pass, response: redirect(back, [...got.cookies, hostCookie(passCookie, kept, keptLifeMs / 1000)]) }
}

async function askControl(back: string, binding: Binding, purpose: PassPurpose, quiet: boolean): Promise<Response> {
  const nonce = freshNonce()
  const digest = await nonceDigest(nonce)
  const ask = new URL(ticketRoute, binding.control)
  ask.searchParams.set("host", binding.host)
  ask.searchParams.set("nonce", digest)
  ask.searchParams.set("back", back)
  if (purpose === "maker") ask.searchParams.set("purpose", "maker")
  if (quiet) ask.searchParams.set("quiet", "1")
  return redirect(ask.toString(), [hostCookie(nonceCookieFor(digest), nonce, nonceLifeS)])
}

async function sendForPass(url: URL, admitting: Admitting): Promise<Admission> {
  return answer(await askControl(`${url.pathname}${url.search}`, admitting, "pass", false))
}

export async function admit(request: Request, admitting: Admitting): Promise<Admission> {
  const url = new URL(request.url)
  if (url.pathname === ticketPath) return exchange(request, url, admitting)
  if (admitting.audience === "Anyone") return serve
  if (admitting.secret === "") return answer(refused(request, []))
  const kept = await openKept(admitting.secret, cookieOf(request.headers.get("cookie"), passCookie))
  const ours = kept !== undefined && kept.host === admitting.host
  const current = ours && passGoodAt(admitting, kept)
  if (navigates(request)) return current && admitting.now < kept.checked + checkedLifeMs ? serve : sendForPass(url, admitting)
  if (current && admitting.now < kept.checked + keptLifeMs) return serve
  return answer(ours ? refusalResponse(request, reloadPreview) : refused(request, []))
}

export type Making = Binding

export type MakerSeen =
  | { readonly kind: "answer"; readonly response: Response }
  | { readonly kind: "ticket"; readonly pass: PreviewPass; readonly response: Response; readonly refused: Response }
  | { readonly kind: "maker"; readonly maker: boolean }

const makersClosed: RefusalSpec = {
  status: 503,
  code: "makers_unwired",
  title: "Try Again Soon",
  detail: "Opening an app as its maker is not ready yet.",
  retryAfter: 300,
}

async function makerExchange(request: Request, url: URL, making: Making): Promise<MakerSeen> {
  const back = pathBack(url.searchParams.get("back"))
  const got = await exchanged(request, url, making, "maker")
  const refused = redirect(back, [...got.cookies, hostCookie(makerCookie, "", 0)])
  if (got.kind === "refused") return { kind: "answer", response: refused }
  const checked = Math.min(making.now, got.pass.exp - passLifeMs)
  const kept = await keepPass(making.secret, { app: got.pass.app, host: got.pass.host, person: got.pass.person, epoch: got.pass.epoch, checked }, "maker")
  return { kind: "ticket", pass: got.pass, response: redirect(back, [...got.cookies, hostCookie(makerCookie, kept, keptLifeMs / 1000)]), refused }
}

export async function seeMaker(request: Request, making: Making): Promise<MakerSeen> {
  const url = new URL(request.url)
  if (url.pathname === makerPath || url.pathname === makerTicketPath) {
    if (making.secret === "") return { kind: "answer", response: refusalResponse(request, makersClosed) }
    if (url.pathname === makerTicketPath) return makerExchange(request, url, making)
    return { kind: "answer", response: await askControl(pathBack(url.searchParams.get("next")), making, "maker", false) }
  }
  const kept = await openKept(making.secret, cookieOf(request.headers.get("cookie"), makerCookie), "maker")
  if (kept === undefined || kept.host !== making.host || !passGoodAt(making, kept)) return { kind: "maker", maker: false }
  const fresh = making.now < kept.checked + checkedLifeMs
  if (navigates(request) && !fresh) return { kind: "answer", response: await askControl(`${url.pathname}${url.search}`, making, "maker", true) }
  return { kind: "maker", maker: fresh }
}
