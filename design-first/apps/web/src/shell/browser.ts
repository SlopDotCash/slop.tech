export const defaultFetch: typeof globalThis.fetch = (input, init) => globalThis.fetch(input, init)

export const browserRedirect = (url: string) => {
  if (typeof window !== "undefined") window.location.assign(url)
}

export const readCsrfCookie = (): string | undefined => {
  if (typeof document === "undefined") return undefined
  const match = /(?:^|;\s*)vc_csrf=([^;]+)/.exec(document.cookie)
  if (!match) return undefined
  try {
    return decodeURIComponent(match[1] ?? "")
  } catch {
    return undefined
  }
}

/** @throws {never} */
export const isBrowserOffline = (): boolean =>
  typeof navigator !== "undefined" && navigator.onLine === false

export const requestPasskeyAssertion = (options: CredentialRequestOptions): Promise<Credential | null> =>
  typeof navigator !== "undefined" && navigator.credentials?.get
    ? navigator.credentials.get(options)
    : Promise.resolve(null)

export const requestPasskeyCreation = (options: CredentialCreationOptions): Promise<Credential | null> =>
  typeof navigator !== "undefined" && navigator.credentials?.create
    ? navigator.credentials.create(options)
    : Promise.resolve(null)

export const openBodyReader = (response: Response): ReadableStreamDefaultReader<Uint8Array> | undefined =>
  response.body?.getReader()

export const parseJson = (text: string): unknown => {
  try {
    return JSON.parse(text) as unknown
  } catch {
    return undefined
  }
}

export const installerFrom = async (response: Response, checksum: string) => {
  const bytes = await response.arrayBuffer()
  const digest = await crypto.subtle.digest("SHA-256", bytes)
  const actual = Array.from(new Uint8Array(digest), (value) => value.toString(16).padStart(2, "0")).join("")
  if (actual !== checksum || bytes.byteLength !== Number(response.headers.get("x-installer-size"))) return undefined
  return new Blob([bytes], { type: "application/octet-stream" })
}
