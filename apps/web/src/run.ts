import { Cause, type Effect, Exit, type ManagedRuntime, Option } from "effect"

export type Outcome<A, E> = { readonly kind: "ok"; readonly value: A } | { readonly kind: "failed"; readonly error: E | undefined }

export const attempt = async <A, E, R>(runtime: ManagedRuntime.ManagedRuntime<R, never>, effect: Effect.Effect<A, E, R>, signal?: AbortSignal): Promise<Outcome<A, E>> => {
  const exit = await runtime.runPromiseExit(effect, { signal })
  return Exit.isSuccess(exit) ? { kind: "ok", value: exit.value } : { kind: "failed", error: Option.getOrUndefined(Cause.findErrorOption(exit.cause)) }
}
