export interface DispatchDomains {
  readonly previewDomain: string
  readonly prodDomain: string
  readonly exactHost?: string
}

export const DEFAULT_DOMAINS: DispatchDomains = {
  previewDomain: "preview.slop.tech",
  prodDomain: "slop.tech",
}

/** @throws {never} */
export function stagingAppPath(orgSlug: string, projectSlug: string): string {
  return `/_slop/app/${orgSlug}--${projectSlug}/`
}

export type ParsedHost =
  | { readonly kind: "preview"; readonly orgSlug: string; readonly projectSlug: string; readonly threadId: string; readonly host: string }
  | { readonly kind: "production"; readonly orgSlug: string; readonly projectSlug: string; readonly host: string }
  | { readonly kind: "custom"; readonly host: string }
  | { readonly kind: "invalid"; readonly host: string; readonly reason: string }

const DNS_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const SLUG_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const THREAD_RE = /^[a-z0-9](?:[a-z0-9-]{0,48}[a-z0-9])?$/
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/

/** @throws {never} */
function normalizeHost(raw: string): { readonly ok: true; readonly host: string } | { readonly ok: false; readonly reason: string } {
  const trimmed = raw.trim()
  if (trimmed === "" || trimmed.length > 260) return { ok: false, reason: "empty_or_too_long" }
  if (/[\s/@\\?#[\]]/.test(trimmed)) return { ok: false, reason: "illegal_characters" }
  let hostPart = trimmed
  const colon = trimmed.lastIndexOf(":")
  if (colon >= 0) {
    const portStr = trimmed.slice(colon + 1)
    if (!/^\d{1,5}$/.test(portStr)) return { ok: false, reason: "invalid_port" }
    const port = Number(portStr)
    if (port < 1 || port > 65535) return { ok: false, reason: "invalid_port" }
    hostPart = trimmed.slice(0, colon)
  }
  const lower = hostPart.toLowerCase()
  if (lower.length === 0 || lower.length > 253) return { ok: false, reason: "invalid_length" }
  if (lower.startsWith(".") || lower.endsWith(".") || lower.includes("..")) return { ok: false, reason: "malformed_dots" }
  if (IPV4_RE.test(lower)) return { ok: false, reason: "ip_literal_not_allowed" }
  const labels = lower.split(".")
  if (labels.length < 2) return { ok: false, reason: "missing_tld" }
  for (const label of labels) {
    if (!DNS_LABEL_RE.test(label)) return { ok: false, reason: "invalid_dns_label" }
  }
  return { ok: true, host: lower }
}

const reservedHosts = ["slop.tech", "slop.cash", "workers.dev", "localhost"]

/** @throws {never} */
export function isCustomerHostname(host: string): boolean {
  const normalized = normalizeHost(host)
  return normalized.ok && normalized.host === host && !/^\d+$/.test(host.slice(host.lastIndexOf(".") + 1)) &&
    !reservedHosts.some((reserved) => host === reserved || host.endsWith(`.${reserved}`))
}

/** @throws {never} */
function isValidSlug(value: string): boolean {
  return SLUG_RE.test(value) && !value.includes("--")
}

/** @throws {never} */
function isValidThreadId(value: string): boolean {
  return THREAD_RE.test(value) && !value.includes("--")
}

/** @throws {never} */
export function parseDispatchHost(rawHost: string, domains: DispatchDomains = DEFAULT_DOMAINS): ParsedHost {
  const normalized = normalizeHost(rawHost)
  if (!normalized.ok) return { kind: "invalid", host: rawHost, reason: normalized.reason }

  const host = normalized.host
  const previewDomain = domains.previewDomain.trim().toLowerCase()
  const prodDomain = domains.prodDomain.trim().toLowerCase()

  const exact = domains.exactHost === undefined ? undefined : normalizeHost(domains.exactHost)
  if (exact?.ok && host === exact.host) {
    return { kind: "custom", host }
  }

  if (host === previewDomain || host === prodDomain) {
    return { kind: "invalid", host, reason: "bare_platform_domain" }
  }

  const previewSuffix = `.${previewDomain}`
  if (host.endsWith(previewSuffix)) {
    const prefix = host.slice(0, -previewSuffix.length)
    if (prefix.includes(".")) return { kind: "invalid", host, reason: "nested_preview_subdomain" }
    if (prefix.includes("---")) return { kind: "invalid", host, reason: "spoofed_multi_dash" }
    const parts = prefix.split("--")
    if (parts.length !== 3) return { kind: "invalid", host, reason: "invalid_preview_segments" }
    const [orgSlug = "", projectSlug = "", threadSegment = ""] = parts
    if (!isValidSlug(orgSlug) || !isValidSlug(projectSlug)) return { kind: "invalid", host, reason: "invalid_preview_slug" }
    if (!threadSegment.startsWith("t")) return { kind: "invalid", host, reason: "missing_thread_prefix" }
    const threadId = threadSegment.slice(1)
    if (!isValidThreadId(threadId)) return { kind: "invalid", host, reason: "invalid_thread_id" }
    return { kind: "preview", orgSlug, projectSlug, threadId, host }
  }

  if (domains.exactHost !== undefined) return { kind: "custom", host }

  const prodSuffix = `.${prodDomain}`
  if (host.endsWith(prodSuffix)) {
    const prefix = host.slice(0, -prodSuffix.length)
    if (prefix.includes(".")) return { kind: "invalid", host, reason: "nested_prod_subdomain" }
    if (prefix.includes("---")) return { kind: "invalid", host, reason: "spoofed_multi_dash" }
    const parts = prefix.split("--")
    if (parts.length !== 2) return { kind: "invalid", host, reason: "invalid_prod_segments" }
    const [orgSlug = "", projectSlug = ""] = parts
    if (!isValidSlug(orgSlug) || !isValidSlug(projectSlug)) return { kind: "invalid", host, reason: "invalid_prod_slug" }
    return { kind: "production", orgSlug, projectSlug, host }
  }

  return { kind: "custom", host }
}

/** @throws {never} */
export function canonicalScriptName(parsed: Extract<ParsedHost, { readonly kind: "preview" | "production" }>): string {
  if (parsed.kind === "preview") return `vc-preview-${parsed.orgSlug}--${parsed.projectSlug}--t${parsed.threadId}`
  return `vc-prod-${parsed.orgSlug}--${parsed.projectSlug}`
}
