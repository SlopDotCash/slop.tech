export const defaultFetch: typeof globalThis.fetch = (input, init) => globalThis.fetch(input, init)

export function guestKey(storage: () => Storage, link: string): string {
  const slot = `slop.guest.${link}`
  try {
    const store = storage()
    const kept = store.getItem(slot)
    if (kept) return kept
    const key = crypto.randomUUID()
    store.setItem(slot, key)
    return key
  } catch {
    return crypto.randomUUID()
  }
}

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

export function observePageResume(refresh: () => void) {
  if (typeof window === "undefined" || typeof document === "undefined") return
  const resume = () => {
    if (!isBrowserOffline() && document.visibilityState !== "hidden") refresh()
  }
  const events = ["pageshow", "focus", "online"]
  document.addEventListener("visibilitychange", resume)
  for (const event of events) window.addEventListener(event, resume)
  return () => {
    document.removeEventListener("visibilitychange", resume)
    for (const event of events) window.removeEventListener(event, resume)
  }
}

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

export interface TurnstileParams {
  readonly sitekey: string
  readonly theme: "auto"
  readonly size: "flexible"
  readonly callback: (token: string) => void
  readonly "error-callback": () => boolean
  readonly "expired-callback": () => void
}

export interface TurnstileWidgets {
  readonly render: (container: HTMLElement, params: TurnstileParams) => string | undefined
  readonly remove: (widget: string) => void
}

const isTurnstile = (value: unknown): value is TurnstileWidgets =>
  typeof value === "object" && value !== null && typeof Reflect.get(value, "render") === "function" && typeof Reflect.get(value, "remove") === "function"

const turnstileLoads = new Map<string, Promise<TurnstileWidgets>>()

export const turnstileFrom = (script: string): Promise<TurnstileWidgets> => {
  const present: unknown = Reflect.get(window, "turnstile")
  if (isTurnstile(present)) return Promise.resolve(present)
  const known = turnstileLoads.get(script)
  if (known !== undefined) return known
  const loading = new Promise<TurnstileWidgets>((resolve, reject) => {
    const tag = document.createElement("script")
    tag.src = script
    tag.async = true
    const deadline = AbortSignal.timeout(15_000)
    const settled = () => {
      deadline.removeEventListener("abort", stalled)
      tag.onload = null
      tag.onerror = null
    }
    const failed = (reason: string) => {
      settled()
      tag.remove()
      reject(new Error(reason))
    }
    const stalled = () => failed("Turnstile took too long to load")
    deadline.addEventListener("abort", stalled, { once: true })
    tag.onload = () => {
      const loaded: unknown = Reflect.get(window, "turnstile")
      if (!isTurnstile(loaded)) return failed("Turnstile loaded without its widgets")
      settled()
      resolve(loaded)
    }
    tag.onerror = () => failed("Turnstile did not load")
    document.head.append(tag)
  }).finally(() => turnstileLoads.delete(script))
  turnstileLoads.set(script, loading)
  return loading
}
