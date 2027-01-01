import { Schema } from "effect"
import { HttpServerResponse } from "effect/http"

/** @throws {never} */
export function jsonText(value: unknown, replacer?: (string | number)[] | null, space?: string | number): string {
  try {
    return JSON.stringify(value, replacer, space) ?? "null"
  } catch {
    return "null"
  }
}

/** @throws {never} */
export function uriPart(value: string | number | boolean): string {
  return encodeURIComponent(value)
}

/** @throws {never} */
export function repeatText(text: string, count: number): string {
  return text.repeat(count)
}

/** @throws {never} */
export function fixed(value: number, digits: number): string {
  return value.toFixed(digits)
}

/** @throws {never} */
export function jsonResponse(body: unknown, options?: Parameters<typeof HttpServerResponse.jsonUnsafe>[1]): HttpServerResponse.HttpServerResponse {
  return HttpServerResponse.jsonUnsafe(body, options)
}

/** @throws {never} */
export function decoded<S extends Schema.ConstraintDecoder<unknown>>(schema: S, value: unknown): S["Type"] {
  return Schema.decodeUnknownSync(schema)(value)
}
