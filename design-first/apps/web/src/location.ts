import { useSyncExternalStore } from "react"
import { linkLifeMinutes } from "../gen/identity.ts"
import { canonical, match, type Route, to, visitedLink } from "./routes.ts"

export interface Here {
  readonly href: string
  readonly route: Route
  readonly notice: string | undefined
  readonly signInFailure: "email" | "provider" | undefined
}

const listeners = new Set<() => void>()
let here: Here | undefined

const projectInvite = "slop.projectInvite"

export function rememberInvite(email: string, team: string | undefined): string | undefined {
  const back = team === undefined ? `${to.sharedWithMe}?invite=${crypto.randomUUID()}` : `${to.invite(team)}&attempt=${crypto.randomUUID()}`
  const expires = String(Date.now() + linkLifeMinutes * 60_000)
  try {
    window.sessionStorage.setItem(projectInvite, new URLSearchParams({ back, email, expires }).toString())
    return back
  } catch {
    return undefined
  }
}

function returningToInvite({ pathname, search, searchParams }: URL) {
  const team = pathname === to.signin && searchParams.has("attempt") ? searchParams.get("invite") : null
  if (team === null && (pathname !== to.sharedWithMe || !searchParams.has("invite"))) return undefined
  const fallback = team === null ? to.sharedWithMe : to.invite(team)
  try {
    const saved = new URLSearchParams(window.sessionStorage.getItem(projectInvite) ?? "")
    if (saved.get("back") !== pathname + search) return fallback
    window.sessionStorage.removeItem(projectInvite)
    const email = saved.get("email")
    if (!email || !(Number(saved.get("expires")) > Date.now())) return fallback
    return team === null ? to.sharedAs(email) : to.invite(team, email)
  } catch {
    return fallback
  }
}

function read(): Here {
  const current = new URL(window.location.href)
  const failed = current.searchParams.get("signInFailed")
  const signInFailure = failed === "email" || failed === "provider" ? failed : undefined
  if (signInFailure) {
    for (const field of ["signInFailed", "error", "error_description"]) current.searchParams.delete(field)
  }
  const canonicalPath = returningToInvite(current) ?? canonical(current.pathname, current.hash)
  if (canonicalPath !== undefined) window.history.replaceState(null, "", canonicalPath)
  else if (signInFailure) window.history.replaceState(window.history.state, "", current.href)
  const { pathname, search, hash } = window.location
  const state: unknown = window.history.state
  const notice = typeof state === "object" && state !== null && "notice" in state && typeof state.notice === "string" ? state.notice : undefined
  return { href: `${pathname}${search}`, route: match(pathname, search, hash), notice, signInFailure }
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

export function clearPricingOffer() {
  const current = new URL(window.location.href)
  current.searchParams.delete("plan")
  navigate(current.href, { replace: true })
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

export function useOnPricing() {
  const { route } = useHere()
  return route.kind === "place" && route.place === "pricing"
}
