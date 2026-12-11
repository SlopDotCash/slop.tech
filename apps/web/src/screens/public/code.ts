// spec/handoff/index.md, "Sign-in from a terminal shows a device code, and only the person confirms it"
export const deviceCode = (text: string): string | undefined => {
  const trimmed = text.trim()
  return /^[a-zA-Z0-9]{4}-?[a-zA-Z0-9]{4}$/.test(trimmed) ? trimmed.replace("-", "").toUpperCase() : undefined
}

export type DeviceReturn = `/signin?user_code=${string}`

export const deviceReturn = (code: string, back: string | null): DeviceReturn => {
  const leave = safeBack(back)
  return `/signin?user_code=${encodeURIComponent(code)}${leave ? `&back=${encodeURIComponent(leave)}` : ""}`
}

export const deviceResource = () => `${window.location.origin}/mcp`

const parsed = (back: string, origin: string) => {
  try {
    return new URL(back, origin)
  } catch {
    return undefined
  }
}

export const safeBack = (back: string | null, origin = window.location.origin) => {
  const url = back === null ? undefined : parsed(back, origin)
  return url?.origin === origin && !url.pathname.startsWith("//") ? `${url.pathname}${url.search}${url.hash}` : undefined
}
