import { Cause, Effect, Exit, type ManagedRuntime, Option, Stream } from "effect"
import { useCallback, useSyncExternalStore } from "react"

export type Live<A, E> =
  | { readonly kind: "waiting" }
  | { readonly kind: "value"; readonly value: A }
  | { readonly kind: "failed"; readonly error: E | undefined; readonly retry: () => void }

interface Store<A, E> {
  readonly get: () => Live<A, E>
  readonly subscribe: (notify: () => void) => () => void
}

const waiting = { kind: "waiting" } as const
const stores = new WeakMap<object, Map<string, Store<unknown, unknown>>>()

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
  const retry = () => {
    if (listeners.size === 0) return
    stop?.()
    show(waiting)
    stop = start()
  }
  const start = () => {
    const fiber = runtime.runFork(Stream.runForEach(open(), (value) => Effect.sync(() => show({ kind: "value", value }))))
    fiber.addObserver((exit) => {
      if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) show({ kind: "failed", error: Option.getOrUndefined(Cause.findErrorOption(exit.cause)), retry })
    })
    return () => fiber.interruptUnsafe()
  }
  const store: Store<A, E> = {
    get: () => seen,
    subscribe: (notify) => {
      listeners.add(notify)
      stop ??= start()
      return () => {
        listeners.delete(notify)
        if (listeners.size > 0) return
        stop?.()
        stop = undefined
        seen = waiting
      }
    },
  }
  byKey.set(key, store)
  return store
}

export function useLive<A, E, R>(runtime: ManagedRuntime.ManagedRuntime<R, never>, key: string, open: () => Stream.Stream<A, E, R>): Live<A, E> {
  const store = storeOf(runtime, key, open)
  const get = useCallback(() => store.get(), [store])
  return useSyncExternalStore(store.subscribe, get, get)
}
