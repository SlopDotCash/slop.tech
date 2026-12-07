import type { Headers as EffectHeaders } from "effect/http/Headers"

/** @throws {never} */
export function webHeaders(headers: EffectHeaders): Headers {
  return new Headers(Object.entries(headers))
}

/** @throws {never} */
export function absoluteUrl(href: string): URL | undefined {
  return URL.parse(href) ?? undefined
}

/** @throws {never} */
function hex(bytes: ArrayBuffer, length?: number): string {
  return [...new Uint8Array(bytes).slice(0, length)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** @throws {never} */
export async function digest(vendor: string, body: Uint8Array<ArrayBuffer>): Promise<string> {
  return `${vendor}:${hex(await crypto.subtle.digest("SHA-256", body))}`;
}

