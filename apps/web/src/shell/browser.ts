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

const themeKey = "slop.theme"
const subscribers = new Set<() => void>()
let current: "system" | "light" | "dark" = "system"

export const deviceTheme = () => current

function applyTheme(value: unknown) {
  current = value === "dark" || value === "light" ? value : "system"
  const classes = document.documentElement.classList
  classes.toggle("dark", current === "dark")
  classes.toggle("light", current === "light")
  for (const notify of subscribers) notify()
}

export function observeTheme(notify: () => void) {
  subscribers.add(notify)
  return () => { subscribers.delete(notify) }
}

export function initializeTheme() {
  try {
    const store = window.localStorage
    applyTheme(store.getItem(themeKey))
    window.addEventListener("storage", (event) => {
      if ((event.key === themeKey || event.key === null) && event.storageArea === store) applyTheme(event.newValue)
    })
  } catch {
    applyTheme("system")
  }
}

export function setDeviceTheme(value: string) {
  applyTheme(value)
  try {
    if (current === "system") window.localStorage.removeItem(themeKey)
    else window.localStorage.setItem(themeKey, current)
    return true
  } catch {
    return false
  }
}

export const pageAvailable = () => !isBrowserOffline() && (typeof document === "undefined" || document.visibilityState !== "hidden")

export function observePageResume(refresh: () => void, pause?: () => void) {
  if (typeof window === "undefined" || typeof document === "undefined") return
  const resume = () => {
    if (pageAvailable()) refresh()
    else pause?.()
  }
  document.addEventListener("visibilitychange", resume)
  window.addEventListener("pageshow", resume)
  window.addEventListener("online", resume)
  window.addEventListener("focus", resume)
  if (pause) {
    window.addEventListener("pagehide", pause)
    window.addEventListener("offline", pause)
  }
  return () => {
    document.removeEventListener("visibilitychange", resume)
    window.removeEventListener("pageshow", resume)
    window.removeEventListener("online", resume)
    window.removeEventListener("focus", resume)
    if (pause) {
      window.removeEventListener("pagehide", pause)
      window.removeEventListener("offline", pause)
    }
  }
}

const draftStore = "slop.draft-files"
const draftLifetime = 24 * 60 * 60 * 1000
type DraftAction = "read" | "remove" | { readonly content: string }

export const draftStorage = () => window.sessionStorage
export const draftDigest = async (value: string) =>
  toBase64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))

function transactFile(db: IDBDatabase, id: string, action: DraftAction) {
  return new Promise<string | undefined>((resolve, reject) => {
    const tx = db.transaction("files", action === "read" ? "readonly" : "readwrite")
    const files = tx.objectStore("files")
    let content: string | undefined
    tx.onabort = () => reject(new Error("Draft transaction failed", { cause: tx.error }))
    tx.oncomplete = () => resolve(content)
    if (action === "read") {
      const request = files.get(id)
      request.onsuccess = () => {
        const item: unknown = request.result
        if (item && typeof item === "object" && "content" in item && typeof item.content === "string"
          && "expires" in item && typeof item.expires === "number" && item.expires > Date.now()) content = item.content
      }
    } else if (action === "remove") files.delete(id)
    else {
      files.put({ ...action, expires: Date.now() + draftLifetime }, id)
      const expired = files.index("expires").openKeyCursor(IDBKeyRange.upperBound(Date.now()))
      expired.onsuccess = () => {
        const cursor = expired.result
        if (!cursor) return
        files.delete(cursor.primaryKey)
        cursor.continue()
      }
    }
  })
}

export async function draftFile(id: string, action: DraftAction) {
  const key = `${draftStore}.${id}`
  const fallback = () => {
    if (action === "remove") window.sessionStorage.removeItem(key)
    else if (action !== "read") window.sessionStorage.setItem(key, action.content)
    return action === "read" ? window.sessionStorage.getItem(key) ?? undefined : undefined
  }
  try {
    if (window.indexedDB) {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const open = window.indexedDB.open(draftStore, 1)
        open.onupgradeneeded = () => open.result.createObjectStore("files").createIndex("expires", "expires")
        open.onerror = () => reject(new Error("Could not open draft storage", { cause: open.error }))
        open.onblocked = () => {
          open.onsuccess = () => open.result.close()
          reject(new Error("Draft storage is blocked"))
        }
        open.onsuccess = () => resolve(open.result)
      })
      const result = await transactFile(db, id, action).finally(() => db.close())
      if (action !== "remove" && (action !== "read" || result !== undefined)) return result
    }
  } catch {
    return fallback()
  }
  return fallback()
}
