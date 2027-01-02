export const reservedSlugs = [
  "examples", "pricing", "connect", "start", "signin", "r", "approve", "account", "staff",
  "api", "mcp", "auth", "hooks", ".well-known", "git", "assets",
] as const

export type ReservedSlug = (typeof reservedSlugs)[number]

const reserved: ReadonlySet<string> = new Set(reservedSlugs)

export const isReservedSlug = (slug: string): boolean => reserved.has(slug.trim().toLowerCase())
