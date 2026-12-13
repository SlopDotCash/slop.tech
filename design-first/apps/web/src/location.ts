import { useSyncExternalStore } from "react"
import { canonical, match, type Route, to, visitedLink } from "./routes.ts"

export interface Here {
  readonly href: string
  readonly route: Route
  readonly notice: string | undefined
}

const listeners = new Set<() => void>()
let here: Here | undefined

const projectInvite = "slop.projectInvite"

export function rememberProjectInvite(email: string): string | undefined {
  const back = `${to.sharedWithMe}?invite=${crypto.randomUUID()}`
  const expires = String(Date.now() + 10 * 60_000)
  try {
    window.sessionStorage.setItem(projectInvite, new URLSearchParams({ back, email, expires }).toString())
    return back
  } catch {
    return undefined
  }
}

function returningToInvite() {
  const { pathname, search } = window.location
  if (pathname !== to.sharedWithMe || !search.startsWith("?invite=")) return undefined
  try {
    const saved = new URLSearchParams(window.sessionStorage.getItem(projectInvite) ?? "")
    if (saved.get("back") !== pathname + search) return to.sharedWithMe
    window.sessionStorage.removeItem(projectInvite)
    const email = saved.get("email")
    return email && Number(saved.get("expires")) > Date.now() ? to.sharedAs(email) : to.sharedWithMe
  } catch {
    return to.sharedWithMe
  }
}

function read(): Here {
  const canonicalPath = returningToInvite() ?? canonical(window.location.pathname, window.location.hash)
  if (canonicalPath !== undefined) window.history.replaceState(null, "", canonicalPath)
  const { pathname, search, hash } = window.location
  const state: unknown = window.history.state
  const notice = typeof state === "object" && state !== null && "notice" in state && typeof state.notice === "string" ? state.notice : undefined
  return { href: `${pathname}${search}`, route: match(pathname, search, hash), notice }
}

function changed() {
  here = read()
  for (const listener of [...listeners]) listener()
}

export function navigate(to: string, options: { readonly replace?: boolean; readonly notice?: string | undefined } = {}) {
  const state = options.notice === undefined ? null : { notice: options.notice }
  if (options.replace) window.history.replaceState(state, "", to)
  else window.history.pushState(state, "", to)
  changed()
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("popstate", changed)
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
    if (listeners.size === 0) window.removeEventListener("popstate", changed)
  }
}

const snapshot = () => (here ??= read())

export const linkVisited = (): string | undefined => visitedLink(window.location.pathname)

export const supportHere = (): { readonly opening: string } | undefined =>
  match(window.location.pathname, "", "").kind === "staff" ? { opening: new URLSearchParams(window.location.search).get("opening") ?? "" } : undefined

export const useHere = (): Here => useSyncExternalStore(subscribe, snapshot)
