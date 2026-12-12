export const DEFAULT_DOMAIN = "slop.tech"

export type Part = "preview" | "published"

export type ParsedHost =
  | { readonly kind: "app"; readonly part: Part; readonly name: string; readonly host: string }
  | { readonly kind: "custom"; readonly host: string }
  | { readonly kind: "invalid"; readonly host: string; readonly reason: string }

const DNS_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/
const PREVIEW_SUFFIX = "--preview"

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
  if (labels.some((label) => !DNS_LABEL_RE.test(label))) return { ok: false, reason: "invalid_dns_label" }
  return { ok: true, host: lower }
}

/** @throws {never} */
export function parseDispatchHost(rawHost: string, domain: string = DEFAULT_DOMAIN): ParsedHost {
  const normalized = normalizeHost(rawHost)
  if (!normalized.ok) return { kind: "invalid", host: rawHost, reason: normalized.reason }
  const host = normalized.host
  const platform = domain.trim().toLowerCase()
  if (host === platform) return { kind: "invalid", host, reason: "bare_platform_domain" }
  const suffix = `.${platform}`
  if (!host.endsWith(suffix)) return { kind: "custom", host }
  const label = host.slice(0, -suffix.length)
  if (label.includes(".")) return { kind: "invalid", host, reason: "nested_subdomain" }
  const preview = label.endsWith(PREVIEW_SUFFIX)
  const name = preview ? label.slice(0, -PREVIEW_SUFFIX.length) : label
  if (!DNS_LABEL_RE.test(name) || name.includes("--")) return { kind: "invalid", host, reason: "not_an_app_name" }
  return { kind: "app", part: preview ? "preview" : "published", name, host }
}
