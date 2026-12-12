const appLabel = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/

export const originLabel = "origin"

const platformNames: ReadonlySet<string> = new Set([
  originLabel, "www", "api", "app", "apps", "admin", "staff", "help", "mail", "preview", "status", "docs", "auth", "login", "signin",
])

/** @throws {never} */
export function isAppName(name: string): boolean {
  return appLabel.test(name) && !name.includes("--") && !platformNames.has(name)
}
