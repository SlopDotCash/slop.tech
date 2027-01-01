import { WorkspaceOffer } from "@vc/billing"
import { SurplusTier } from "@vc/kit"
import { type Effect, type ManagedRuntime, Schema } from "effect"
import { useSyncExternalStore } from "react"
import { draftOwner, isPromptAttachment, loadHomeDraft, type PromptAttachment, submittedDraft, subscribeHomeDraft } from "./attachments.ts"
import { type AliasFacts, canonical, match, type Route } from "./routes.ts"
import { attempt, type Outcome } from "./run.ts"
import { isUsage, type Usage } from "./screens/public/estimate.ts"

export interface SentTurn {
  readonly tier?: SurplusTier
  readonly text: string
  readonly attachments: ReadonlyArray<PromptAttachment>
}

export interface Kept {
  readonly estimate?: WorkspaceOffer
  readonly usage?: Usage
  readonly tier?: SurplusTier
  readonly person?: string
  readonly prompt?: string
  readonly attachments?: ReadonlyArray<PromptAttachment>
  readonly sentTurn?: SentTurn
  readonly threadError?: string
}

export interface Here {
  readonly accountDeleted?: boolean
  readonly signInFailure?: "email" | "provider"
  readonly href: string
  readonly hash: string
  readonly route: Route | undefined
  readonly kept: Kept
}

type Entry = Omit<Here, "kept"> & { readonly kept: Kept | (() => Kept) }

const listeners = new Set<() => void>()
let here: Entry | undefined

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
  if (person && person !== draftOwner()) return {}
  const prompt = typeof record.prompt === "string" ? record.prompt : undefined
  const attachments = Array.isArray(record.attachments) ? record.attachments.filter(isPromptAttachment) : undefined
  const sentTurn = sentTurnOf(record.sentTurn)
  const threadError = typeof record.threadError === "string" && record.threadError.trim() !== "" ? record.threadError : undefined
  const ids = record.draftFileIds
  if ("draftFileIds" in record || "draftRevision" in record) {
    if (!Array.isArray(ids) || !ids.length) return {}
    const stored = loadHomeDraft()
    if (record.draftRevision !== stored.revision || person !== stored.person) return {}
    if (ids.length !== stored.attachments.length || !stored.attachments.every((file, i) => file.id === ids[i])) return {}
    return { ...stored, threadError }
  }
  return {
    person,
    ...(isUsage(record.usage) ? { usage: record.usage } : {}),
    ...(Schema.is(WorkspaceOffer)(record.estimate) ? { estimate: record.estimate } : {}),
    ...(Schema.is(SurplusTier)(record.tier) ? { tier: record.tier } : {}),
    ...(prompt === undefined ? {} : { prompt }),
    ...(attachments !== undefined && attachments.length > 0 ? { attachments } : {}),
    ...(sentTurn === undefined ? {} : { sentTurn }),
    ...(threadError === undefined ? {} : { threadError }),
  }
}

function read(): Entry {
  const current = new URL(window.location.href)
  const failed = current.searchParams.get("signInFailed")
  const signInFailure = failed === "email" || failed === "provider" ? failed : undefined
  if (signInFailure) {
    for (const field of ["signInFailed", "error", "error_description"]) current.searchParams.delete(field)
    window.history.replaceState(window.history.state, "", current.href)
  }
  const to = canonical(window.location)
  if (to !== undefined) window.history.replaceState(window.history.state, "", to)
  const { pathname, search, hash } = window.location
  const route = match(pathname, search)
  if (route?.place === "reviewStop") {
    window.history.replaceState(null, "", route.pattern)
    return { href: route.pattern, hash, route, kept: {} }
  }
  const state: unknown = window.history.state
  return { href: `${pathname}${search}${hash}`, hash, route, signInFailure, kept: () => keptOf(state) }
}

function publish(next: Entry) {
  here = next
  const served = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
  if (served && URL.parse(served.href)?.pathname !== window.location.pathname) served.remove()
  for (const listener of [...listeners]) listener()
}

const changed = () => publish(read())

export function settle(facts: AliasFacts) {
  const to = canonical(window.location, facts)
  if (to !== undefined) navigate(to, { replace: true, kept: keptOf(window.history.state) })
}

function historyState(kept: Kept) {
  if (kept.sentTurn?.attachments.length) return {}
  if (!kept.attachments?.length) return kept
  const draft = submittedDraft({ person: kept.person, prompt: kept.prompt ?? "", tier: kept.tier ?? "Normal", attachments: kept.attachments })
  if (!draft) return {}
  return { draftFileIds: draft.attachments.map((file) => file.id), draftRevision: draft.revision, threadError: kept.threadError, person: kept.person }
}

export function navigate(to: string, options: { readonly replace?: boolean; readonly kept?: Kept; readonly accountDeleted?: boolean } = {}) {
  const previous = window.location.pathname
  const kept: Kept = options.kept ? { ...options.kept, person: draftOwner() } : {}
  const state = historyState(kept)
  const fallback = "prompt" in state && state.prompt !== undefined ? { prompt: state.prompt, tier: kept.tier, person: kept.person } : {}
  try {
    if (options.replace) window.history.replaceState(state, "", to)
    else window.history.pushState(state, "", to)
  } catch {
    if (options.replace) window.history.replaceState(fallback, "", to)
    else window.history.pushState(fallback, "", to)
  }
  const next = read()
  if (previous !== window.location.pathname && !next.hash && (next.route?.place === "pricing" || next.route?.place === "start" || next.route?.place === "signin")) {
    window.scrollTo(0, 0)
  }
  publish({ ...next, kept, accountDeleted: options.accountDeleted })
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

export function trackVisit() {
  const entry = snapshot()
  return () => entry === snapshot()
}

export async function readWorkspace<A, E, R>(
  runtime: ManagedRuntime.ManagedRuntime<R, never>,
  read: Effect.Effect<A, E, R>,
  person: string | undefined,
): Promise<Outcome<A, E> | { readonly kind: "left" }> {
  const controller = new AbortController()
  const stopVisit = subscribe(() => controller.abort())
  const stopDraft = subscribeHomeDraft(() => {
    const next = draftOwner()
    if (person && next !== person) controller.abort()
    person ??= next
  })
  try {
    const result = await attempt(runtime, read, controller.signal)
    return controller.signal.aborted ? { kind: "left" } : result
  } finally {
    stopVisit()
    stopDraft()
  }
}

export function useHere(): Here {
  const current = useSyncExternalStore(subscribe, snapshot)
  const kept = typeof current.kept === "function" ? current.kept() : current.kept
  return { ...current, kept: kept.person && kept.person !== draftOwner() ? {} : kept }
}
