import {
  cookieOf,
  freshNonce,
  hostCookie,
  keepPass,
  keptLifeMs,
  nonceCookie,
  nonceDigest,
  openKept,
  openPass,
  passCookie,
  pathBack,
  ticketPath,
  ticketRoute,
} from "./pass.ts"
import { refusalResponse, type RefusalSpec } from "./security.ts"

export type Admission = { readonly kind: "serve" } | { readonly kind: "answer"; readonly response: Response }

export interface Admitting {
  readonly host: string
  readonly audience: "Invited" | "Anyone"
  readonly epoch: number
  readonly secret: string
  readonly control: string
  readonly now: number
}

const privatePreview: RefusalSpec = {
  status: 403,
  code: "preview_private",
  title: "This Preview Is Private",
  detail: "Only the people invited can open this preview. Ask the person who shared it for access.",
}

const nonceLifeS = 300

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
function stillGood(epoch: number, admitting: Admitting): boolean {
  return epoch >= admitting.epoch
}

async function exchange(request: Request, url: URL, admitting: Admitting): Promise<Admission> {
  const cleared = hostCookie(nonceCookie, "", 0)
  const back = pathBack(url.searchParams.get("back"))
  if (admitting.audience === "Anyone") return answer(redirect(back, [cleared]))
  const pass = await openPass(admitting.secret, url.searchParams.get("pass") ?? undefined, admitting.now)
  const nonce = cookieOf(request.headers.get("cookie"), nonceCookie)
  const bound = pass !== undefined && nonce !== undefined && pass.host === admitting.host && stillGood(pass.epoch, admitting) && pass.nonce === (await nonceDigest(nonce))
  if (!bound) return answer(refused(request, [cleared]))
  const kept = await keepPass(admitting.secret, { host: pass.host, person: pass.person, epoch: pass.epoch, exp: admitting.now + keptLifeMs })
  return answer(redirect(back, [cleared, hostCookie(passCookie, kept, keptLifeMs / 1000)]))
}

async function sendForPass(request: Request, url: URL, admitting: Admitting): Promise<Admission> {
  const navigates = (request.method === "GET" || request.method === "HEAD") && request.headers.get("upgrade") === null
  if (!navigates) return answer(refused(request, []))
  const nonce = freshNonce()
  const ask = new URL(ticketRoute, admitting.control)
  ask.searchParams.set("host", admitting.host)
  ask.searchParams.set("nonce", await nonceDigest(nonce))
  ask.searchParams.set("back", `${url.pathname}${url.search}`)
  return answer(redirect(ask.toString(), [hostCookie(nonceCookie, nonce, nonceLifeS)]))
}

export async function admit(request: Request, admitting: Admitting): Promise<Admission> {
  const url = new URL(request.url)
  if (url.pathname === ticketPath) return exchange(request, url, admitting)
  if (admitting.audience === "Anyone") return { kind: "serve" }
  if (admitting.secret === "") return answer(refused(request, []))
  const kept = await openKept(admitting.secret, cookieOf(request.headers.get("cookie"), passCookie), admitting.now)
  if (kept !== undefined && kept.host === admitting.host && stillGood(kept.epoch, admitting)) return { kind: "serve" }
  return sendForPass(request, url, admitting)
}
