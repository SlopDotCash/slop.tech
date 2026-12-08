import { Effect, Exit, Schema } from "effect"
import type { SqlDriver } from "./kit.ts"

export const cellSchema = [
  "create table machine (area text, key text, state text not null, seq integer not null, primary key (area, key))",
  "create table row (area text, kind text, id text, body text not null, primary key (area, kind, id))",
  "create table log (area text, key text, seq integer, event text, by text, at integer, cause text, primary key (area, key, seq))",
  "create table outbox (id text primary key, kind text, target text, body text, due integer, attempts integer default 0)",
  "create table inbox (id text primary key, at integer)",
  "create table commands (key text primary key, result text, at integer)",
  "create table clock (area text, key text, last integer, primary key (area, key))",
  "create table lease (id text primary key, holder text, until integer, epoch integer)",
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
export function decodeWith(schema: Schema.Schema<unknown>, input: unknown): Effect.Effect<unknown, Schema.SchemaError> {
  return Schema.decodeUnknownEffect(schema as Schema.Codec<unknown, unknown>)(input)
}
