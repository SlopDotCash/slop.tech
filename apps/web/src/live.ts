import { Cause, Effect, Exit, type ManagedRuntime, Option, Stream } from "effect"
import { useCallback, useSyncExternalStore } from "react"

export type Live<A, E> =
  | { readonly kind: "waiting" }
  | { readonly kind: "value"; readonly value: A; readonly refreshing?: true }
  | { readonly kind: "failed"; readonly error: E | undefined }

interface Store<A, E> {
  readonly get: () => Live<A, E>
  readonly refresh: () => void
  readonly subscribe: (notify: () => void) => () => void
}

const waiting = { kind: "waiting" } as const
const stores = new WeakMap<object, Map<string, Store<unknown, unknown>>>()

export function refreshLive(runtime: object, key: string) {
  stores.get(runtime)?.get(key)?.refresh()
}

function storeOf<A, E, R>(runtime: ManagedRuntime.ManagedRuntime<R, never>, key: string, open: () => Stream.Stream<A, E, R>): Store<A, E> {
  const byKey = stores.get(runtime) ?? new Map<string, Store<unknown, unknown>>()
  stores.set(runtime, byKey)
  const known = byKey.get(key)
  if (known) return known as Store<A, E>
  let seen: Live<A, E> = waiting
  const listeners = new Set<() => void>()
  let stop: (() => void) | undefined
  const show = (next: Live<A, E>) => {
    seen = next
    for (const listener of [...listeners]) listener()
  }
  const start = () => {
    let active = true
    const fiber = runtime.runFork(Stream.runForEach(open(), (value) => Effect.sync(() => {
      if (active) show({ kind: "value", value })
    })))
    fiber.addObserver((exit) => {
      if (active && Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) show({ kind: "failed", error: Option.getOrUndefined(Cause.findErrorOption(exit.cause)) })
    })
    return () => {
      active = false
      fiber.interruptUnsafe()
    }
  }
  const store: Store<A, E> = {
    get: () => seen,
    refresh: () => {
      stop?.()
      if (seen.kind === "value") show({ ...seen, refreshing: true })
      else show(waiting)
      if (listeners.size) stop = start()
    },
    subscribe: (notify) => {
      listeners.add(notify)
      stop ??= start()
      return () => {
        if (!listeners.delete(notify) || listeners.size > 0) return
        byKey.delete(key)
        stop?.()
      }
    },
  }
  byKey.set(key, store)
  return store
}

export function useLive<A, E, R>(runtime: ManagedRuntime.ManagedRuntime<R, never>, key: string, open: () => Stream.Stream<A, E, R>): Live<A, E> {
  const get = useCallback(() => stores.get(runtime)?.get(key)?.get() ?? waiting, [runtime, key])
  const subscribe = useCallback((notify: () => void) => storeOf(runtime, key, open).subscribe(notify), [runtime, key])
  return useSyncExternalStore(subscribe, get, get) as Live<A, E>
}
