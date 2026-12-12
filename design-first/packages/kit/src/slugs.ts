export const reservedSlugs = [
  "pricing", "connect", "start", "signin", "r", "approve", "account", "staff",
  "api", "mcp", "auth", "hooks", ".well-known", "git", "assets",
] as const

export type ReservedSlug = (typeof reservedSlugs)[number]

const reserved: ReadonlySet<string> = new Set(reservedSlugs)

export const isReservedSlug = (slug: string): slug is ReservedSlug => reserved.has(slug)

const appLabel = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/

const platformNames: ReadonlySet<string> = new Set([
  "www", "api", "app", "apps", "admin", "staff", "help", "mail", "preview", "status", "docs", "auth", "login", "signin",
])

/** @throws {never} */
export function isAppName(name: string): boolean {
  return appLabel.test(name) && !name.includes("--") && !platformNames.has(name)
}
