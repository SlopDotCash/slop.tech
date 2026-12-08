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

export const isBrowserOffline = (): boolean =>
  typeof navigator !== "undefined" && navigator.onLine === false

export const requestPasskeyAssertion = (options: CredentialRequestOptions): Promise<Credential | null> =>
  typeof navigator !== "undefined" && navigator.credentials?.get
    ? navigator.credentials.get(options)
    : Promise.resolve(null)

export const fromBase64Url = (encoded: string): ArrayBuffer => {
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (encoded.length % 4)) % 4)
  const binary = atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export const toBase64Url = (buffer: ArrayBuffer): string => {
  const bytes = new Uint8Array(buffer)
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}

export async function requestPasskeyRegistration(options: PublicKeyCredentialCreationOptions) {
  if (typeof navigator === "undefined" || !navigator.credentials?.create) return null
  const credential = await navigator.credentials.create({ publicKey: options })
  if (!(credential instanceof PublicKeyCredential) || !(credential.response instanceof AuthenticatorAttestationResponse)) return null
  const response = credential.response
  return {
    id: credential.id,
    rawId: toBase64Url(credential.rawId),
    type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment,
    response: {
      attestationObject: toBase64Url(response.attestationObject),
      clientDataJSON: toBase64Url(response.clientDataJSON),
      transports: response.getTransports?.(),
    },
  }
}

export const openBodyReader = (response: Response): ReadableStreamDefaultReader<Uint8Array> | undefined =>
  response.body?.getReader()
