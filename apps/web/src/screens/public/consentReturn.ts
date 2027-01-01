// spec/handoff/index.md, "Story: Connect the agent I already use"
import type { PersonId } from "@vc/kit"
import { mcpScopes } from "./device.vibe"

export type ConsentReturn = `/signin/consent?resume=${string}`
export type ConsentReview = { readonly kind: "signIn"; readonly returnTo: ConsentReturn } | ConsentRequest
export interface ConsentRequest {
  readonly kind: "review"
  readonly query: string
  readonly person: PersonId
  readonly clientId: string
  readonly clientName?: string
  readonly scopes: ReadonlyArray<string>
  readonly callback: string
  readonly state: string | null
}

const absolute = (address: string) => {
  try {
    return new URL(address)
  } catch {
    return undefined
  }
}

const unique = (params: URLSearchParams, repeated?: string) => {
  const keys = new Set<string>()
  for (const name of params.keys()) {
    if (name === repeated) continue
    if (keys.has(name)) return false
    keys.add(name)
  }
  return true
}

const loopback = new Set(["localhost", "127.0.0.1", "[::1]"])
const responseFields = ["code", "error", "error_description", "state", "iss"]

export function readConsent(query: string, resource: string, person: PersonId): ConsentRequest | undefined {
  const params = new URLSearchParams(query)
  const clientId = params.get("client_id")
  const callback = absolute(params.get("redirect_uri") ?? "")
  const scopes = mcpScopes(params.get("scope") ?? "")
  const prompt = params.get("prompt")
  if (!clientId || !callback || !scopes || !unique(params, "ba_param") || !params.get("sig") || params.has("claims") ||
    params.has("max_age") || (prompt !== null && prompt.split(" ").some((token) => token !== "login" && token !== "consent")) ||
    params.get("resource") !== resource || params.get("response_type") !== "code" ||
    params.get("code_challenge_method") !== "S256" || !params.get("code_challenge")) return undefined
  if (callback.protocol !== "https:" && !(callback.protocol === "http:" && loopback.has(callback.hostname))) return undefined
  if (callback.username || callback.password || callback.href.includes("#") || !unique(callback.searchParams) ||
    responseFields.some((key) => callback.searchParams.has(key))) return undefined
  return { kind: "review", query, person, clientId, scopes, callback: callback.href, state: params.get("state") }
}

export function consentRedirect(request: ConsentRequest, accept: boolean, url: string, issuer: string) {
  const actual = absolute(url)
  const expected = absolute(request.callback)
  if (!actual || !expected || actual.username || actual.password || actual.href.includes("#") ||
    actual.origin !== expected.origin || actual.pathname !== expected.pathname) return undefined
  const params = actual.searchParams
  if (!unique(params) || params.get("state") !== request.state || params.get("iss") !== issuer) return undefined
  if (accept ? !params.get("code") || params.has("error") || params.has("error_description")
    : params.get("error") !== "access_denied" || params.has("code")) return undefined
  for (const key of responseFields) params.delete(key)
  const entries = (search: URLSearchParams) => JSON.stringify([...search.entries()].sort())
  return entries(params) === entries(expected.searchParams) ? url : undefined
}
