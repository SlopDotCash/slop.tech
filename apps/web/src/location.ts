import { SurplusTier } from "@vc/kit"
import { Schema } from "effect"
import { useSyncExternalStore } from "react"
import { draftOwner, isPromptAttachment, loadHomeDraft, type PromptAttachment } from "./attachments.ts"
import { type AliasFacts, canonical, match, type Route } from "./routes.ts"

export interface SentTurn {
  readonly tier?: SurplusTier
  readonly text: string
  readonly attachments: ReadonlyArray<PromptAttachment>
}

export interface Kept {
  readonly tier?: SurplusTier
  readonly person?: string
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
  return { text: record.text, attachments, ...(Schema.is(SurplusTier)(record.tier) ? { tier: record.tier } : {}) }
}

const keptOf = (state: unknown): Kept => {
  if (typeof state !== "object" || state === null) return {}
  const record = state as Record<string, unknown>
  const person = typeof record.person === "string" ? record.person : undefined
  const prompt = typeof record.prompt === "string" ? record.prompt : undefined
  const attachments = Array.isArray(record.attachments) ? record.attachments.filter(isPromptAttachment) : undefined
  const sentTurn = sentTurnOf(record.sentTurn)
  const threadError = typeof record.threadError === "string" && record.threadError.trim() !== "" ? record.threadError : undefined
  const ids = record.draftFileIds
  if (Array.isArray(ids) && ids.length) {
    const stored = loadHomeDraft()
    if (ids.length !== stored.attachments.length || !stored.attachments.every((file, i) => file.id === ids[i])) return {}
    return { ...stored, threadError }
  }
  return {
    person,
    ...(Schema.is(SurplusTier)(record.tier) ? { tier: record.tier } : {}),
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
  const route = match(pathname, search)
  if (route?.place === "reviewStop") {
    window.history.replaceState(null, "", route.pattern)
    return { href: route.pattern, hash, route, kept: {} }
  }
  return { href: `${pathname}${search}${hash}`, hash, route, kept: keptOf(window.history.state) }
}

function publish(next: Here) {
  here = next
  for (const listener of [...listeners]) listener()
}

const changed = () => publish(read())

export function settle(facts: AliasFacts) {
  const to = canonical(window.location, facts)
  if (to !== undefined) navigate(to, { replace: true, kept: keptOf(window.history.state) })
}

export function navigate(to: string, options: { readonly replace?: boolean; readonly kept?: Kept } = {}) {
  const kept: Kept = options.kept ? { ...options.kept, person: draftOwner() } : {}
  const state = kept.attachments?.length
    ? { draftFileIds: kept.attachments.map((file) => file.id), threadError: kept.threadError, tier: kept.tier, person: kept.person }
    : kept.sentTurn?.attachments.length ? {} : kept
  const fallback = "prompt" in state && state.prompt !== undefined ? { prompt: state.prompt, tier: kept.tier, person: kept.person } : {}
  try {
    if (options.replace) window.history.replaceState(state, "", to)
    else window.history.pushState(state, "", to)
  } catch {
    if (options.replace) window.history.replaceState(fallback, "", to)
    else window.history.pushState(fallback, "", to)
  }
  publish({ ...read(), kept })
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

export function useHere(): Here {
  const current = useSyncExternalStore(subscribe, snapshot)
  return current.kept.person && current.kept.person !== draftOwner() ? { ...current, kept: {} } : current
}
