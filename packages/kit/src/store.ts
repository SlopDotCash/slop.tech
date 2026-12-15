import { sha256 } from "@noble/hashes/sha2.js"
import { Effect, Exit, Schema } from "effect"
import type { CheckpointInput } from "./source-revision.ts"
import type { AskId, CellRef, SqlDriver } from "./kit.ts"
import { cellName, ids } from "./ids.ts"

export const cellSchema = [
  "create table cell (name text primary key)",
  "create table machine (area text, key text, state text not null, seq integer not null, primary key (area, key))",
  "create table row (area text, kind text, id text, body text not null, primary key (area, kind, id))",
  "create table log (area text, key text, seq integer, event text, by text, at integer, cause text, primary key (area, key, seq))",
  "create table outbox (id text primary key, kind text, target text, body text, due integer, attempts integer default 0)",
  "create table inbox (id text primary key, at integer)",
  "create table commands (key text primary key, result text, at integer)",
  "create table clock (area text, key text, last integer, primary key (area, key))",
  "create table lease (id text primary key, holder text, until integer, epoch integer)",
] as const

export const orgCellSchema = [
  ...cellSchema,
  "create index billing_usage_at on row (area, kind, json_extract(body, '$.at')) where area='billing' and kind='usageReceipt'",
  "create index billing_cache_at on row (area, kind, json_extract(body, '$.at')) where area='billing' and kind='cacheReceipt'",
] as const

class RolledBack extends Error {}

/** @throws {never} */
export function atomically<A, E>(driver: SqlDriver, program: Effect.Effect<A, E>): Exit.Exit<A, E> {
  let failure: Exit.Exit<A, E> | undefined
  try {
    return driver.transaction(() => {
      const exit = Effect.runSyncExit(program)
      if (Exit.isFailure(exit)) {
        failure = exit
        throw new RolledBack()
      }
      return exit
    })
  } catch (error) {
    if (error instanceof RolledBack && failure !== undefined) return failure
    return Exit.die(error)
  }
}

/** @throws {never} */
export function fromJson(text: string): unknown {
  return JSON.parse(text)
}

/** @throws {never} */
export function toJson(value: unknown): string {
  return JSON.stringify(value ?? null)
}

/** @throws {never} */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, held: unknown) =>
    typeof held === "object" && held !== null && !Array.isArray(held)
      ? Object.fromEntries(Object.entries(held).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : held) ?? "null"
}

/** @throws {never} */
export function sameValue(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false
  if (a instanceof Set && b instanceof Set) return a.size === b.size && [...a].every((x) => [...b].some((y) => sameValue(x, y)))
  if (a instanceof Map && b instanceof Map) return a.size === b.size && [...a].every(([k, v]) => b.has(k) && sameValue(v, b.get(k)))
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const keys = Object.keys(a)
  return keys.length === Object.keys(b).length && keys.every((k) => sameValue((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]))
}

/** @throws {never} */
export function stepUpUrl(cell: CellRef, ask: AskId): string {
  return `/approve/${ask}?${new URLSearchParams({ cell: cellName(cell) }).toString()}`
}

/** @throws {never} */
export function askIn(url: string): AskId | undefined {
  const [, place, ask, ...rest] = new URL(url, "https://kit.invalid").pathname.split("/")
  return place === "approve" && rest.length === 0 ? ids.parse("AskId", ask) : undefined
}

const hex = (bytes: ArrayBuffer | Uint8Array): string => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("")

/** @throws {never} */
export function fingerprint(parts: readonly string[]): string {
  return hex(sha256(new TextEncoder().encode(JSON.stringify(parts))))
}

/** @throws {never} */
export function checkpointId(computerId: string, input: typeof CheckpointInput.Type) {
  const { baseSha, note, files } = input
  return fingerprint([computerId, baseSha, note, ...files.flatMap(({ path, content }) => [path, content])])
}

/** @throws {never} */
export function randomKey(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)))
}

/** @throws {never} */
export function hmac(key: string, text: string): Effect.Effect<string> {
  const raw = Uint8Array.from(key.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16))
  return Effect.promise(async () => {
    const imported = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
    return hex(await crypto.subtle.sign("HMAC", imported, new TextEncoder().encode(text)))
  })
}

/** @throws {never} */
export function navigate(url: string): void {
  const page = globalThis as {
    readonly history?: { readonly pushState: (state: unknown, unused: string, url: string) => void }
    readonly dispatchEvent?: (event: Event) => boolean
    readonly PopStateEvent?: new (type: string) => Event
  }
  page.history?.pushState({}, "", url)
  if (page.PopStateEvent !== undefined) page.dispatchEvent?.(new page.PopStateEvent("popstate"))
}

/** @throws {never} */
export function decodeWith(schema: Schema.Schema<unknown>, input: unknown): Effect.Effect<unknown, Schema.SchemaError> {
  return Schema.decodeUnknownEffect(schema as Schema.Codec<unknown, unknown>)(input)
}
