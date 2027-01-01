import { isReservedSlug, type ReservedSlug } from "./slugs.ts"

type Address = "/" | `/:${string}` | `/${ReservedSlug}` | `/${ReservedSlug}/${string}`

const publicPages = [
  "/", "/examples/:project?", "/pricing", "/pricing/usage", "/connect",
] as const satisfies ReadonlyArray<Address>

const privatePages = [
  "/start", "/signin", "/signin/consent", "/r/:link", "/r/stop/email", "/approve/:ask", "/:org",
  "/:org/:project/chat/:thread?", "/:org/:project/prd/:section?", "/:org/:project/design", "/:org/:project/build/:thread?",
  "/:org/:project/ship/:target?", "/:org/:project/settings/:section?", "/:org/agents", "/:org/billing", "/:org/team/:section?",
  "/account/closed", "/account/:section?", "/staff/:section?",
] as const satisfies ReadonlyArray<Address>

export type PagePattern = (typeof publicPages | typeof privatePages)[number]
export type PageParam = "org" | "project" | "thread" | "section" | "target" | "link" | "ask"
export type PageParams = Partial<Record<PageParam, string>>

/** @throws {never} */
export function decodeSegment(segment: string): string {
  try {
    return decodeURIComponent(segment)
  } catch {
    return segment
  }
}

/** @throws {never} */
export const segmentsOf = (path: string): ReadonlyArray<string> => path.split("/").filter(Boolean).map(decodeSegment)

const pages = [...publicPages, ...privatePages].map((pattern) => {
  const parts = segmentsOf(pattern)
  return { pattern, parts, literals: parts.filter((part) => !part.startsWith(":")).length }
})

/** @throws {never} */
export const isFileName = (segment: string): boolean => /^[^/]*\.[^/]*$/.test(segment)

const bind = (parts: ReadonlyArray<string>, segments: ReadonlyArray<string>): PageParams | undefined => {
  const required = parts.filter((part) => !part.endsWith("?")).length
  if (segments.length < required || segments.length > parts.length) return undefined
  const params: PageParams = {}
  for (const [i, part] of parts.entries()) {
    const segment = segments[i]
    if (!part.startsWith(":")) {
      if (segment !== part) return undefined
      continue
    }
    if (part === ":org" && segment !== undefined && isReservedSlug(segment)) return undefined
    if ((part === ":org" || part === ":project") && segment !== undefined && isFileName(segment)) return undefined
    if (segment !== undefined) params[part.slice(1).replace(/\?$/, "") as PageParam] = segment
  }
  return params
}

/** @throws {never} */
export function matchPage(pathname: string): { readonly pattern: PagePattern; readonly params: PageParams } | undefined {
  const segments = segmentsOf(pathname)
  return pages
    .flatMap(({ pattern, parts, literals }) => {
      const params = bind(parts, segments)
      return params ? [{ pattern, params, literals }] : []
    })
    .sort((a, b) => b.literals - a.literals)[0]
}

/** @throws {never} */
export function opensPrivatePage(pathname: string): boolean {
  const page = matchPage(pathname) ?? (segmentsOf(pathname).length === 2 ? matchPage(`${pathname}/chat`) : undefined)
  return page !== undefined && !publicPages.some((pattern) => pattern === page.pattern)
}
