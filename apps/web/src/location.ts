import { useSyncExternalStore } from "react"
import { canonical, match, type Route } from "./routes.ts"

export interface Here {
  readonly href: string
  readonly route: Route
}

const listeners = new Set<() => void>()
let here: Here | undefined

function read(): Here {
  const to = canonical(window.location.pathname)
  if (to !== undefined) window.history.replaceState(null, "", to)
  const { pathname, search } = window.location
  return { href: `${pathname}${search}`, route: match(pathname) }
}

function changed() {
  here = read()
  for (const listener of [...listeners]) listener()
}

export function navigate(to: string, options: { readonly replace?: boolean } = {}) {
  if (options.replace) window.history.replaceState(null, "", to)
  else window.history.pushState(null, "", to)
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

export const useHere = (): Here => useSyncExternalStore(subscribe, snapshot)
