import { useSyncExternalStore } from "react"
import { isPromptAttachment, type PromptAttachment } from "./attachments.ts"
import { type AliasFacts, canonical, match, type Route } from "./routes.ts"

export interface SentTurn {
  readonly text: string
  readonly attachments: ReadonlyArray<PromptAttachment>
}

export interface Kept {
  readonly prompt?: string
  readonly attachments?: ReadonlyArray<PromptAttachment>
  readonly sentTurn?: SentTurn
  readonly threadError?: string
}

export interface Here {
  readonly href: string
  readonly hash: string
  readonly route: Route | undefined
  readonly kept: Kept
}

const listeners = new Set<() => void>()
let here: Here | undefined

const sentTurnOf = (value: unknown): SentTurn | undefined => {
  if (typeof value !== "object" || value === null) return undefined
  const record = value as Record<string, unknown>
  if (typeof record.text !== "string") return undefined
  const attachments = Array.isArray(record.attachments) ? record.attachments.filter(isPromptAttachment) : []
  if (record.text.trim() === "" && attachments.length === 0) return undefined
  return { text: record.text, attachments }
}

const keptOf = (state: unknown): Kept => {
  if (typeof state !== "object" || state === null) return {}
  const record = state as Record<string, unknown>
  const prompt = typeof record.prompt === "string" ? record.prompt : undefined
  const attachments = Array.isArray(record.attachments) ? record.attachments.filter(isPromptAttachment) : undefined
  const sentTurn = sentTurnOf(record.sentTurn)
  const threadError = typeof record.threadError === "string" && record.threadError.trim() !== "" ? record.threadError : undefined
  return {
    ...(prompt === undefined ? {} : { prompt }),
    ...(attachments !== undefined && attachments.length > 0 ? { attachments } : {}),
    ...(sentTurn === undefined ? {} : { sentTurn }),
    ...(threadError === undefined ? {} : { threadError }),
  }
}

function read(): Here {
  const to = canonical(window.location)
  if (to !== undefined) window.history.replaceState(window.history.state, "", to)
  const { pathname, search, hash } = window.location
  return { href: `${pathname}${search}${hash}`, hash, route: match(pathname, search), kept: keptOf(window.history.state) }
}

function changed() {
  here = read()
  for (const listener of [...listeners]) listener()
}

export function settle(facts: AliasFacts) {
  const to = canonical(window.location, facts)
  if (to !== undefined) navigate(to, { replace: true, kept: keptOf(window.history.state) })
}

export function navigate(to: string, options: { readonly replace?: boolean; readonly kept?: Kept } = {}) {
  const state = options.kept ?? {}
  const fallback = state.prompt === undefined ? {} : { prompt: state.prompt }
  try {
    if (options.replace) window.history.replaceState(state, "", to)
    else window.history.pushState(state, "", to)
  } catch {
    if (options.replace) window.history.replaceState(fallback, "", to)
    else window.history.pushState(fallback, "", to)
  }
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
