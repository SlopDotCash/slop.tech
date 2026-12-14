// spec/hosting/index.md, "Story: Keep what my app's users save"; spec/hosting/index.md, "A record's shelf says who reads it and who adds to it, and only its owner or a maker changes it"
import { Schema } from "effect"
import type { AppFile } from "./bundles.ts"

export const appDataRoot = "/_slop/"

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

export const callsAppData = (files: ReadonlyArray<AppFile>): boolean =>
  files.some((file) => {
    if (/\.(?:md|txt|map)$/i.test(file.path)) return false
    const source = atob(file.base64)
    return ["/", '"', "'", "`", "${"].some((suffix) => source.includes(appDataRoot.slice(0, -1) + suffix))
  })

const pageCode = (files: ReadonlyArray<AppFile>): string =>
  files.filter((file) => /\.(?:m?js|html?)$/i.test(file.path)).map((file) => atob(file.base64)).join("\n")

const signInPuzzles = /sign-in\/+puzzle/g
const signInAsks = /_slop\/+sign-in(?![\w-]|\/+(?:puzzle|link)\b)/g
const signInPieces = /(?<=["'`}/])sign-in(?=\/*(?:["'`?]|\$\{))/g
const slopPathInParts = /_slop\/?(?=["'`]|\$\{)/
const wholeAskBefore = /_slop\/+$/
const routeOrNameBefore = /\b(?:path|to|href|navigate|className|class|id)\s*[:=(]\s*["'`]\/?$/

const countOf = (code: string, pattern: RegExp): number => code.match(pattern)?.length ?? 0

const askPieces = (code: string): number =>
  Array.from(code.matchAll(signInPieces), (found) => code.slice(Math.max(0, found.index - 48), found.index))
    .filter((before) => !wholeAskBefore.test(before) && !routeOrNameBefore.test(before)).length

export const asksOnlyWithPuzzle = (files: ReadonlyArray<AppFile>): boolean => {
  const code = pageCode(files)
  const asks = countOf(code, signInAsks) + (slopPathInParts.test(code) ? askPieces(code) : 0)
  return asks === 0 || (asks === 1 && countOf(code, signInPuzzles) > 0)
}

export const shelfNames = ["mine", "shared", "site", "inbox"] as const
export type ShelfName = (typeof shelfNames)[number]

export const collectionPattern = /^[a-z][a-z0-9_-]{0,39}$/
export const recordIdPattern = /^[a-f0-9]{32}$/

export const SignInAsked = Schema.Struct({ email: Schema.String, next: Schema.optional(Schema.String), proof: Schema.optional(Schema.String) })
const maxPuzzleLength = 2048
const maxPuzzleZeros = 16
const maxPuzzleAttempts = 32 * 2 ** maxPuzzleZeros
export const PuzzleGiven = Schema.Struct({
  puzzle: Schema.NonEmptyString.check(Schema.isMaxLength(maxPuzzleLength)),
  zeros: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: maxPuzzleZeros })),
})
export type PuzzleGiven = typeof PuzzleGiven.Type
export const RecordSent = Schema.Struct({ data: Schema.Unknown })

export type AppDataRoute =
  | { readonly kind: "me"; readonly method: "GET"; readonly path: "/_slop/me"; readonly says: string }
  | { readonly kind: "signIn"; readonly method: "POST"; readonly path: "/_slop/sign-in"; readonly says: string }
  | { readonly kind: "puzzle"; readonly method: "GET"; readonly path: "/_slop/sign-in/puzzle"; readonly says: string }
  | { readonly kind: "link"; readonly method: "GET"; readonly path: "/_slop/sign-in?token="; readonly says: string }
  | { readonly kind: "useLink"; readonly method: "POST"; readonly path: "/_slop/sign-in/link"; readonly says: string }
  | { readonly kind: "signOut"; readonly method: "POST"; readonly path: "/_slop/sign-out"; readonly says: string }
  | { readonly kind: "leave"; readonly method: "DELETE"; readonly path: "/_slop/me"; readonly says: string }
  | { readonly kind: "maker"; readonly method: "GET"; readonly path: "/_slop/maker?next="; readonly says: string }
  | { readonly kind: "data"; readonly method: "GET"; readonly path: "/_slop/data"; readonly says: string }
  | { readonly kind: "tidy"; readonly method: "POST"; readonly path: "/_slop/data"; readonly says: string }
  | { readonly kind: "export"; readonly method: "GET"; readonly path: "/_slop/data/export"; readonly says: string }
  | { readonly kind: "list"; readonly method: "GET"; readonly path: "/_slop/<shelf>/<collection>?limit=&after="; readonly says: string }
  | { readonly kind: "add"; readonly method: "POST"; readonly path: "/_slop/<shelf>/<collection>"; readonly says: string }
  | { readonly kind: "read"; readonly method: "GET"; readonly path: "/_slop/<shelf>/<collection>/<id>"; readonly says: string }
  | { readonly kind: "change"; readonly method: "PUT"; readonly path: "/_slop/<shelf>/<collection>/<id>"; readonly says: string }
  | { readonly kind: "remove"; readonly method: "DELETE"; readonly path: "/_slop/<shelf>/<collection>/<id>"; readonly says: string }

export const appDataRoutes = [
  { kind: "me", method: "GET", path: "/_slop/me", says: "who is signed in: {user: {id, email} | null, maker: boolean}" },
  { kind: "signIn", method: "POST", path: "/_slop/sign-in", says: "body {email, next?, proof}: emails a sign-in link from slop.tech; answers 202 {sent: true}, 403 puzzle_needed, or 429 too_many. next is a path on this address, such as /orders; proof is solvePuzzle's answer to a puzzle fetched for this ask" },
  { kind: "puzzle", method: "GET", path: "/_slop/sign-in/puzzle", says: "a fresh puzzle {puzzle, zeros} for one sign-in ask, good for five minutes and taken once" },
  { kind: "link", method: "GET", path: "/_slop/sign-in?token=", says: "the emailed link itself: a slop.tech page whose Sign in button signs the user in for 30 days and goes to the next path sign-in was asked with" },
  { kind: "useLink", method: "POST", path: "/_slop/sign-in/link", says: "what that page's Sign in button sends; the app never calls it" },
  { kind: "signOut", method: "POST", path: "/_slop/sign-out", says: "signs the user out" },
  { kind: "leave", method: "DELETE", path: "/_slop/me", says: "deletes the signed-in user and everything they own here" },
  { kind: "maker", method: "GET", path: "/_slop/maker?next=", says: "open this as a page (a link, not fetch) for the app's makers: after slop.tech says they may build the app, me.maker is true and they see and tidy every record" },
  { kind: "data", method: "GET", path: "/_slop/data", says: "slop.tech's own page for the app's makers, opened as a link: everything the app keeps, where they read, download and remove records and people. Link makers to /_slop/maker?next=/_slop/data" },
  { kind: "tidy", method: "POST", path: "/_slop/data", says: "what that page's buttons send; the app never calls it" },
  { kind: "export", method: "GET", path: "/_slop/data/export", says: "that page's download of everything the address keeps; the app never calls it" },
  { kind: "list", method: "GET", path: "/_slop/<shelf>/<collection>?limit=&after=", says: "the records the user may read, newest first: {records, next}; limit is 1 to 100 (50 if left out), and next, when not null, is the after of the following page" },
  { kind: "add", method: "POST", path: "/_slop/<shelf>/<collection>", says: "body {data}: adds a record and answers 201 with it" },
  { kind: "read", method: "GET", path: "/_slop/<shelf>/<collection>/<id>", says: "one record" },
  { kind: "change", method: "PUT", path: "/_slop/<shelf>/<collection>/<id>", says: "body {data}: replaces the record's data and answers with it" },
  { kind: "remove", method: "DELETE", path: "/_slop/<shelf>/<collection>/<id>", says: "removes the record" },
] as const satisfies ReadonlyArray<AppDataRoute>

export const shelfWords: Readonly<Record<ShelfName, string>> = {
  mine: "a signed-in user's own records: only they and the makers see them, as a to-do list or saved favourites",
  shared: "seen by anyone who can open the app and added to by anyone signed in, as a guestbook or comments; only a record's owner and the makers change it",
  site: "what the makers put up for everyone, as a menu or a list of products; only makers add or change it",
  inbox: "anyone, signed in or not, adds a record, as a contact form or an order request; only the makers read it",
}

export const appDataErrors = {
  bad_request: { status: 400, message: "That request could not be read." },
  puzzle_needed: { status: 403, message: "This page could not show that a person is asking. Reload it and try again." },
  sign_in_needed: { status: 401, message: "Sign in to do that." },
  not_allowed: { status: 403, message: "You may not do that." },
  cross_origin: { status: 403, message: "Only this app's own pages may do that." },
  not_found: { status: 404, message: "There is nothing here." },
  too_large: { status: 413, message: "That is too much to save at once. Keep each record under 64 KiB." },
  too_many: { status: 429, message: "That has been asked too often. Try again later." },
  inbox_full: { status: 507, message: "This inbox has no room for more. Try again after the app's makers tidy it." },
  unavailable: { status: 503, message: "Saving is not open just now. Try again in a moment." },
  full: { status: 507, message: "This app has no room for more. Remove something first." },
  user_full: { status: 507, message: "You have saved as much as this app keeps for one person. Remove something first." },
} as const satisfies Readonly<Record<string, { readonly status: number; readonly message: string }>>

export type AppDataError = keyof typeof appDataErrors

export const leadingZeros = (hash: Uint8Array): number => {
  let zeros = 0
  for (const byte of hash) {
    if (byte !== 0) return zeros + Math.clz32(byte) - 24
    zeros += 8
  }
  return zeros
}

export async function solvePuzzle(given: PuzzleGiven): Promise<string> {
  if (!Schema.is(PuzzleGiven)(given)) throw new Error("Invalid sign-in or report puzzle")
  const text = new TextEncoder()
  for (let tried = 0; tried < maxPuzzleAttempts; tried += 256) {
    const hashes = await Promise.all(Array.from({ length: 256 }, (_, at) => crypto.subtle.digest("SHA-256", text.encode(`${given.puzzle}.${tried + at}`))))
    const found = hashes.findIndex((hash) => leadingZeros(new Uint8Array(hash)) >= given.zeros)
    if (found >= 0) return `${given.puzzle}.${tried + found}`
  }
  throw new Error("Request a new puzzle")
}

export const puzzleSolver = [
  "export async function solvePuzzle(given: { readonly puzzle: string; readonly zeros: number }): Promise<string> {",
  `  if (typeof given?.puzzle !== "string" || !given.puzzle || given.puzzle.length > ${maxPuzzleLength} ||`,
  `      !Number.isInteger(given.zeros) || given.zeros < 1 || given.zeros > ${maxPuzzleZeros}) throw new Error("Invalid sign-in puzzle")`,
  "  const text = new TextEncoder()",
  "  const zerosOf = (hash: ArrayBuffer): number => {",
  "    let zeros = 0",
  "    for (const byte of new Uint8Array(hash)) {",
  "      if (byte !== 0) return zeros + Math.clz32(byte) - 24",
  "      zeros += 8",
  "    }",
  "    return zeros",
  "  }",
  `  for (let tried = 0; tried < ${maxPuzzleAttempts}; tried += 256) {`,
  "    const hashes = await Promise.all(Array.from({ length: 256 }, (_, at) => crypto.subtle.digest(\"SHA-256\", text.encode(`${given.puzzle}.${tried + at}`))))",
  "    const found = hashes.findIndex((hash) => zerosOf(hash) >= given.zeros)",
  "    if (found >= 0) return `${given.puzzle}.${tried + found}`",
  "  }",
  "  throw new Error(\"Request a new puzzle\")",
  "}",
].join("\n")

export const appGuide = [
  "How a built app is served, keeps data and signs people in on slop.tech:",
  "- The app is served as the files it builds, at its own address, with no server of its own. With a package.json, its build script writes them to dist, or to the folder package.json names in slop.dist, and a package.json with no build script serves nothing; without a package.json, the repository's own files are served.",
  "- Anything it saves, and any sign-in, goes only through `/_slop/` on its own address. Never add a database, a server, an API key, another sign-in service or a secret, and never ask the person to set one up.",
  "- Keep every `/_slop` call in one module, `src/slop.ts`, with `fetch` and `credentials: \"same-origin\"`. Send every body as JSON with `content-type: application/json`.",
  "- Each record sits on a shelf, chosen by who should see it:",
  ...shelfNames.map((shelf) => `  - ${shelf}: ${shelfWords[shelf]}.`),
  "- A collection name is lower-case letters, digits, - or _, starting with a letter, at most 40 characters. A record is {id, mine, created, changed, data}, where data is any JSON under 64 KiB and mine says the user owns it.",
  "- The API:",
  ...appDataRoutes.map((route) => `  - ${route.method} ${route.path}: ${route.says}.`),
  `- An error answers {error, message}, one of ${Object.keys(appDataErrors).join(", ")}. Show its message to the user as it is.`,
  "- The app works signed out: show what a signed-out visitor may see and a Sign in form that sends the email and says to check the inbox.",
  "- Every sign-in ask carries a proof that a browser asked: src/slop.ts fetches GET /_slop/sign-in/puzzle, works it out with this function, copied into src/slop.ts as it is, and sends the answer as proof with the email. Fetch a new puzzle for every ask, never ask without its answer, even when the puzzle fails, and never show a captcha. Every page asks for sign-in only through one function in src/slop.ts, the only place that names the ask, which writes each `/_slop` path whole where it fetches it, as `${base}/_slop/sign-in`; a second place that names it, even a resend, keeps the app's sign-in from its newest protection. Whatever the task, when src/slop.ts or any page asks for sign-in without fetching a puzzle, bring it up to this:",
  "```ts",
  puzzleSolver,
  "```",
  "- Read records leniently: an older or newer version of the app may have written them. Add new fields with a default when they are missing, and never reshape or rename a collection.",
  "- Retry a failed read once; slop.tech may be restarting.",
  "- The app's makers read, download and remove what it keeps on slop.tech's own page, /_slop/data, so never build an admin view for that. Show makers a link to /_slop/maker?next=/_slop/data. Build maker screens only to put up Site records through the app's own forms; show them only when me.maker is true, and otherwise offer that link. me.maker turns false ten minutes after a maker last opened a page of the app; opening a page again asks slop.tech again.",
  "- The checks run the app's tests and click-through under `vc-box app-api`, a local /_slop that answers the API above from slop.tech's own code, empty for each run, at the address in the SLOP_API environment variable. Run `vc-box app-api -- <command>` to do the same, as `vc-box app-api -- pnpm test`. When process.env.SLOP_API is set, vite.config.ts proxies /_slop to it in both server.proxy and preview.proxy, so pages served for the click-through save and sign in. Tests call it directly: src/slop.ts takes the address it calls, '' in the app and process.env.SLOP_API in a test, and a test sends the session cookie itself. Never stand in for /_slop yourself.",
  "- Only under vc-box app-api, no mail is sent: GET /_slop/test/inbox?email= answers {mails: [{subject, text, link, token}]}, newest first, with the sign-in mail sent to that address; a test signs in by sending POST /_slop/sign-in/link with the form body token=<token> (content-type application/x-www-form-urlencoded) and keeping the __Host-slop_app cookie it sets. Opening GET /_slop/maker there makes whoever opens it a maker. Each request there counts as coming from a place of its own, so the limits per place never stop a run, but slop.tech's limits per email still hold: at most 5 sign-in mails an hour to one email, so a test signs each user in with an email of its own.",
].join("\n")
