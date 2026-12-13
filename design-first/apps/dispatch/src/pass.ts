import { puzzleMs, puzzleWorked, zerosNeeded } from "@vc/hosting"
import { leadingZeros, type PuzzleGiven } from "@vc/kit"
import { Schema } from "effect"
import * as Option from "effect/Option"

export const ticketPath = "/__slop/ticket"
export const ticketRoute = "/api/v1/preview-ticket"
export const passCookie = "__Host-slop_pass"
export const nonceCookie = "__Host-slop_nonce"
export const makerCookie = "__Host-slop_maker"
export const makerPath = "/_slop/maker"
export const makerTicketPath = "/_slop/maker/ticket"
export const passLifeMs = 60_000
export const checkedLifeMs = 600_000
export const keptLifeMs = 43_200_000

const PreviewPass = Schema.Struct({ app: Schema.String, host: Schema.String, person: Schema.String, epoch: Schema.Number, exp: Schema.Number, nonce: Schema.String })
export type PreviewPass = typeof PreviewPass.Type

const KeptPass = Schema.Struct({ app: Schema.String, host: Schema.String, person: Schema.String, epoch: Schema.Number, checked: Schema.Number })
export type KeptPass = typeof KeptPass.Type

const MadePuzzle = Schema.Struct({ for: Schema.String, made: Schema.Number, nonce: Schema.String })
type MadePuzzle = typeof MadePuzzle.Type

export type PassPurpose = "pass" | "maker"
type Purpose = PassPurpose | "kept" | "makerKept" | "puzzle"

const encoder = new TextEncoder()
const decoder = new TextDecoder()

/** @throws {never} */
function toBase64Url(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

/** @throws {never} */
function fromBase64Url(text: string): Uint8Array<ArrayBuffer> | undefined {
  if (!/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return undefined
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4))
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  return out
}

function keyOf(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"])
}

async function sealed(secret: string, purpose: Purpose, value: PreviewPass | KeptPass | MadePuzzle): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(value)))
  const signature = await crypto.subtle.sign("HMAC", await keyOf(secret), encoder.encode(`${purpose}:${body}`))
  return `${body}.${toBase64Url(new Uint8Array(signature))}`
}

async function opened<A>(secret: string, purpose: Purpose, schema: Schema.Codec<A>, token: string | undefined): Promise<A | undefined> {
  if (secret === "" || token === undefined) return undefined
  const [body = "", signature = "", ...extra] = token.split(".")
  const signed = fromBase64Url(signature)
  const bytes = fromBase64Url(body)
  if (extra.length > 0 || signed === undefined || bytes === undefined) return undefined
  if (!(await crypto.subtle.verify("HMAC", await keyOf(secret), signed, encoder.encode(`${purpose}:${body}`)))) return undefined
  try {
    return Option.getOrUndefined(Schema.decodeUnknownOption(schema)(JSON.parse(decoder.decode(bytes))))
  } catch {
    return undefined
  }
}

export function mintPass(secret: string, pass: PreviewPass, purpose: PassPurpose = "pass"): Promise<string> {
  return sealed(secret, purpose, pass)
}

export async function openPass(secret: string, token: string | undefined, now: number, purpose: PassPurpose = "pass"): Promise<PreviewPass | undefined> {
  const pass = await opened(secret, purpose, PreviewPass, token)
  return pass !== undefined && pass.exp > now ? pass : undefined
}

/** @throws {never} */
function keptPurpose(purpose: PassPurpose): Purpose {
  return purpose === "pass" ? "kept" : "makerKept"
}

export function keepPass(secret: string, kept: KeptPass, purpose: PassPurpose = "pass"): Promise<string> {
  return sealed(secret, keptPurpose(purpose), kept)
}

export function openKept(secret: string, token: string | undefined, purpose: PassPurpose = "pass"): Promise<KeptPass | undefined> {
  return opened(secret, keptPurpose(purpose), KeptPass, token)
}

export async function makePuzzle(secret: string, purpose: string, now: number): Promise<PuzzleGiven> {
  return { puzzle: await sealed(secret, "puzzle", { for: purpose, made: now, nonce: freshNonce() }), zeros: zerosNeeded }
}

export interface PuzzleTaken {
  readonly nonce: string
  readonly until: number
}

export async function workedPuzzle(secret: string, proof: string | undefined, purpose: string, now: number): Promise<PuzzleTaken | undefined> {
  const cut = proof?.lastIndexOf(".") ?? -1
  if (proof === undefined || cut < 0 || !/^\d{1,12}$/.test(proof.slice(cut + 1))) return undefined
  const made = await opened(secret, "puzzle", MadePuzzle, proof.slice(0, cut))
  if (made === undefined) return undefined
  const zeros = leadingZeros(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(proof))))
  const worked = puzzleWorked({ puzzleFor: made.for, puzzleMadeMs: made.made, puzzleZeros: zeros, puzzleTaken: false }, purpose, now)
  return worked ? { nonce: made.nonce, until: made.made + puzzleMs } : undefined
}

export async function nonceDigest(nonce: string): Promise<string> {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(nonce))))
}

/** @throws {never} */
export function nonceCookieFor(digest: string): string {
  return `${nonceCookie}_${digest}`
}

/** @throws {never} */
export function freshNonce(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(16)))
}

const ownOrigin = "https://back.invalid"

/** @throws {never} */
export function pathBack(raw: string | null): string {
  if (raw === null || !raw.startsWith("/") || raw.startsWith("//") || [...raw].some((char) => char === "\\" || char.charCodeAt(0) < 0x20 || char.charCodeAt(0) === 0x7f)) return "/"
  const resolved = URL.parse(raw, ownOrigin)
  if (resolved === null || resolved.origin !== ownOrigin || resolved.pathname.startsWith("//")) return "/"
  return `${resolved.pathname}${resolved.search}${resolved.hash}`
}

/** @throws {never} */
export function cookieOf(header: string | null, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const eq = part.indexOf("=")
    if (eq > 0 && part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim()
  }
  return undefined
}

/** @throws {never} */
export function hostCookie(name: string, value: string, maxAgeS: number): string {
  return `${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${maxAgeS}`
}
