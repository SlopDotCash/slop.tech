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
  const text = String(value).replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, "\uFFFD")
  return encodeURIComponent(text)
}

/** @throws {never} */
export function repeatText(text: string, count: number): string {
  if (!Number.isFinite(count) || count <= 0) return ""
  return text.repeat(Math.floor(count))
}

/** @throws {never} */
export function fixed(value: number, digits: number): string {
  const places = Number.isFinite(digits) ? Math.min(100, Math.max(0, Math.trunc(digits))) : 0
  return value.toFixed(places)
}

/** @throws {never} */
export function jsonResponse(body: unknown, options?: Parameters<typeof HttpServerResponse.jsonUnsafe>[1]): HttpServerResponse.HttpServerResponse {
  return HttpServerResponse.jsonUnsafe(body, options)
}

/** @throws {never} */
export function decoded<S extends Schema.ConstraintDecoder<unknown>>(schema: S, value: unknown): S["Type"] {
  return Schema.decodeUnknownSync(schema)(value)
}
