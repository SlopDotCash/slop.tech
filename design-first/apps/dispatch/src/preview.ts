import { passGoodAt } from "@vc/hosting"
import {
  checkedLifeMs,
  cookieOf,
  freshNonce,
  hostCookie,
  keepPass,
  keptLifeMs,
  nonceCookieFor,
  nonceDigest,
  openKept,
  openPass,
  passCookie,
  pathBack,
  ticketPath,
  ticketRoute,
  type PreviewPass,
} from "./pass.ts"
import { refusalResponse, type RefusalSpec } from "./security.ts"

export type Admission =
  | { readonly kind: "serve" }
  | { readonly kind: "answer"; readonly response: Response }
  | { readonly kind: "ticket"; readonly pass: PreviewPass; readonly response: Response }

export interface Admitting {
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

async function exchange(request: Request, url: URL, admitting: Admitting): Promise<Admission> {
  const back = pathBack(url.searchParams.get("back"))
  if (admitting.audience === "Anyone") return answer(redirect(back, []))
  const pass = await openPass(admitting.secret, url.searchParams.get("pass") ?? undefined, admitting.now)
  if (pass === undefined) return answer(refused(request, []))
  const named = nonceCookieFor(pass.nonce)
  const nonce = cookieOf(request.headers.get("cookie"), named)
  if (nonce === undefined) return answer(refused(request, []))
  const cleared = hostCookie(named, "", 0)
  const bound = pass.host === admitting.host && passGoodAt(admitting.epoch, pass.epoch) && pass.nonce === (await nonceDigest(nonce))
  if (!bound) return answer(refused(request, [cleared]))
  const kept = await keepPass(admitting.secret, { host: pass.host, person: pass.person, epoch: pass.epoch, checked: admitting.now })
  return { kind: "ticket", pass, response: redirect(back, [cleared, hostCookie(passCookie, kept, keptLifeMs / 1000)]) }
}

async function sendForPass(url: URL, admitting: Admitting): Promise<Admission> {
  const nonce = freshNonce()
  const digest = await nonceDigest(nonce)
  const ask = new URL(ticketRoute, admitting.control)
  ask.searchParams.set("host", admitting.host)
  ask.searchParams.set("nonce", digest)
  ask.searchParams.set("back", `${url.pathname}${url.search}`)
  return answer(redirect(ask.toString(), [hostCookie(nonceCookieFor(digest), nonce, nonceLifeS)]))
}

export async function admit(request: Request, admitting: Admitting): Promise<Admission> {
  const url = new URL(request.url)
  if (url.pathname === ticketPath) return exchange(request, url, admitting)
  if (admitting.audience === "Anyone") return serve
  if (admitting.secret === "") return answer(refused(request, []))
  const kept = await openKept(admitting.secret, cookieOf(request.headers.get("cookie"), passCookie))
  const ours = kept !== undefined && kept.host === admitting.host
  const current = ours && passGoodAt(admitting.epoch, kept.epoch)
  if (navigates(request)) return current && admitting.now < kept.checked + checkedLifeMs ? serve : sendForPass(url, admitting)
  if (current && admitting.now < kept.checked + keptLifeMs) return serve
  return answer(ours ? refusalResponse(request, reloadPreview) : refused(request, []))
}
