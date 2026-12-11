import { parse } from "tldts"

const label = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/

const platformNames: ReadonlySet<string> = new Set([
  "www", "api", "app", "apps", "admin", "staff", "help", "mail", "preview", "status", "docs", "auth", "login", "signin",
])

const brands: ReadonlyArray<string> = [
  "google", "gmail", "youtube", "paypal", "apple", "icloud", "microsoft", "outlook", "amazon", "facebook", "instagram",
  "whatsapp", "netflix", "stripe", "github", "twitter", "linkedin", "coinbase", "binance", "chase", "wellsfargo",
  "bankofamerica", "venmo", "cashapp", "dropbox", "slack", "discord", "spotify", "shopify", "ebay", "slop",
]

const lookalikes: Readonly<Record<string, string>> = { "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", "8": "b", "9": "g", "$": "s", "@": "a" }

/** @throws {never} */
export function wellFormed(name: string): boolean {
  return label.test(name) && !name.includes("--") && !platformNames.has(name)
}

/** @throws {never} */
function plain(name: string): string {
  return [...name].map((c) => lookalikes[c] ?? c).join("").replace(/[^a-z]/g, "")
}

/** @throws {never} */
function isABrand(word: string): boolean {
  const seen = plain(word)
  const asI = seen.replace(/l/g, "i")
  return brands.some((brand) => seen === brand || asI === brand)
}

/** @throws {never} */
export function imitatesABrand(name: string): boolean {
  return isABrand(name) || name.split("-").some(isABrand)
}

/** @throws {never} */
export function suggestion(name: string, free: (candidate: string) => boolean): string {
  const base = name.toLowerCase().replace(/[^a-z0-9-]/g, "-").split("-").filter((word) => word !== "" && !isABrand(word)).join("-").slice(0, 30).replace(/-$/, "")
  const stem = base.length >= 3 && !imitatesABrand(base) ? base : "my-app"
  for (const candidate of [stem, `${stem}-app`, `${stem}-site`]) if (wellFormed(candidate) && free(candidate)) return candidate
  let n = 2
  while (!free(`${stem}-${n}`)) n += 1
  return `${stem}-${n}`
}

const hostLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const topLabel = /^(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/

/** @throws {never} */
export function ownedHost(host: string, platform: string): boolean {
  const labels = host.split(".")
  const top = labels[labels.length - 1] ?? ""
  return host.length <= 253 && labels.length >= 2 && labels.every((l) => hostLabel.test(l)) && topLabel.test(top) &&
    host !== platform && !host.endsWith(`.${platform}`)
}

/** @throws {never} */
export function partBeforeDomain(host: string): string | undefined {
  const { domain, subdomain } = parse(host)
  return domain === null || subdomain === null || subdomain === "" ? undefined : subdomain
}

/** @throws {never} */
export function wholeDomainOf(host: string): string | undefined {
  return parse(host).domain ?? undefined
}
