export interface S3Keys {
  readonly id: string
  readonly secret: string
}

export const s3KeySecrets: ReadonlyArray<string> = ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY"]

export interface S3Signing {
  readonly method: string
  readonly path: string
  readonly query: string
  readonly headers: Readonly<Record<string, string>>
  readonly payloadHash: string
  readonly amzDate: string
  readonly region: string
}

export interface S3Signed {
  readonly url: string
  readonly headers: Readonly<Record<string, string>>
}

const encoder = new TextEncoder()

const hex = (bytes: ArrayBuffer): string => Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("")

export const sha256Hex = async (data: string | Uint8Array<ArrayBuffer>): Promise<string> => hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? encoder.encode(data) : data))

const hmac = async (key: ArrayBuffer | string, data: string): Promise<ArrayBuffer> => {
  const imported = await crypto.subtle.importKey("raw", typeof key === "string" ? encoder.encode(key) : key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  return crypto.subtle.sign("HMAC", imported, encoder.encode(data))
}

const rfc3986 = (text: string): string => encodeURIComponent(text).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)

const decoded = (text: string): string => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

/** @throws {never} */
function canonicalPath(path: string): string {
  return path.split("/").map((segment) => rfc3986(decoded(segment))).join("/")
}

/** @throws {never} */
function canonicalQuery(query: string): string {
  return [...new URLSearchParams(query)]
    .map(([name, value]) => [rfc3986(name), rfc3986(value)] as const)
    .sort(([a, x], [b, y]) => (a === b ? (x < y ? -1 : x > y ? 1 : 0) : a < b ? -1 : 1))
    .map(([name, value]) => `${name}=${value}`)
    .join("&")
}

/** @throws {never} */
export function s3KeysOf(secrets: Readonly<Record<string, string>>): S3Keys | undefined {
  const id = secrets.R2_ACCESS_KEY_ID ?? ""
  const secret = secrets.R2_SECRET_ACCESS_KEY ?? ""
  return id === "" || secret === "" ? undefined : { id, secret }
}

/** @throws {never} */
export async function s3Signature(keys: S3Keys, signing: S3Signing): Promise<string> {
  const names = Object.keys(signing.headers).map((name) => name.toLowerCase()).sort()
  const lower = Object.fromEntries(Object.entries(signing.headers).map(([name, value]) => [name.toLowerCase(), value.trim().replace(/\s+/g, " ")]))
  const canonical = [
    signing.method.toUpperCase(),
    canonicalPath(signing.path),
    canonicalQuery(signing.query),
    names.map((name) => `${name}:${lower[name] ?? ""}\n`).join(""),
    names.join(";"),
    signing.payloadHash,
  ].join("\n")
  const day = signing.amzDate.slice(0, 8)
  const scope = `${day}/${signing.region}/s3/aws4_request`
  const toSign = ["AWS4-HMAC-SHA256", signing.amzDate, scope, await sha256Hex(canonical)].join("\n")
  const dated = await hmac(`AWS4${keys.secret}`, day)
  const located = await hmac(dated, signing.region)
  const serviced = await hmac(located, "s3")
  const signingKey = await hmac(serviced, "aws4_request")
  return hex(await hmac(signingKey, toSign))
}

/** @throws {never} */
export async function signS3(keys: S3Keys, method: string, url: string, body: string | Uint8Array<ArrayBuffer> = "", headers: Readonly<Record<string, string>> = {}, at: number = Date.now()): Promise<S3Signed> {
  const parsed = new URL(url)
  const path = canonicalPath(parsed.pathname)
  const query = canonicalQuery(parsed.search)
  const amzDate = new Date(at).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z")
  const payloadHash = await sha256Hex(body)
  const sent = { ...Object.fromEntries(Object.entries(headers).map(([name, value]) => [name.toLowerCase(), value])), "x-amz-content-sha256": payloadHash, "x-amz-date": amzDate }
  const signed = { host: parsed.host, ...sent }
  const region = "auto"
  const signature = await s3Signature(keys, { method, path, query, headers: signed, payloadHash, amzDate, region })
  return {
    url: `${parsed.origin}${path}${query === "" ? "" : `?${query}`}`,
    headers: {
      ...sent,
      authorization: `AWS4-HMAC-SHA256 Credential=${keys.id}/${amzDate.slice(0, 8)}/${region}/s3/aws4_request, SignedHeaders=${Object.keys(signed).sort().join(";")}, Signature=${signature}`,
    },
  }
}
