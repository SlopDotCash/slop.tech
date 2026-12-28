import type { InstanceKey, OrgId, PersonId, ProjectId, Transport } from "@vc/kit"
import { Cause, Effect, type ManagedRuntime, Option, Schema, Stream } from "effect"
import { addressOf, Forbidden, type Lists, MeterFrame, nameOf, PrdFrame, ProjectsFrame, RunningFrame, ThreadsFrame, type Watch, WaitingFrame, watched } from "../frames.vibe"
import { refreshLive, useLive } from "../live.ts"
import type { AliasFacts } from "../routes.ts"
import type { Session } from "../session.vibe"

export type AppRuntime = ManagedRuntime.ManagedRuntime<Session | Transport | Lists, never>

const key = (value: string) => value as InstanceKey

export { orgOf } from "../frames.vibe"
const OrgStatus = Schema.Struct({
  phase: Schema.Literals(["Active", "Deleted", "Purged"]),
  daysDeleted: Schema.Int,
  suspended: Schema.Boolean,
})
export const orgStatus = (org: OrgId) => ({ schema: OrgStatus, cell: { kind: "org", org }, area: "identity", key: key("") }) satisfies Watch<typeof OrgStatus.Type>
export const restored = Schema.is(Schema.Struct({ phase: Schema.Literal("Active"), suspended: Schema.Literal(false) }))
export const meterOf = (org: OrgId) => ({ schema: MeterFrame, cell: { kind: "org", org }, area: "billing", key: key("") }) satisfies Watch<MeterFrame>
export const projectsOf = (org: OrgId) => ({ schema: ProjectsFrame, list: { kind: "projects", org } }) satisfies Watch<ProjectsFrame>
export const waitingOf = (org: OrgId, person: PersonId) => ({ schema: WaitingFrame, list: { kind: "waiting", org, person } }) satisfies Watch<typeof WaitingFrame.Type>
export const runningOf = (org: OrgId, project: ProjectId) => ({ schema: RunningFrame, list: { kind: "running", org, project } }) satisfies Watch<RunningFrame>
export const threadsOf = (org: OrgId, project: ProjectId) => ({ schema: ThreadsFrame, list: { kind: "threads", org, project } }) satisfies Watch<ThreadsFrame>
export const prdOf = (org: OrgId, project: ProjectId) => ({ schema: PrdFrame, list: { kind: "sections", org, project } }) satisfies Watch<PrdFrame>

export type Trouble = "missing" | "refused" | "broken"

export type Refusal = "missing" | "refused"

const refusedBy = (cause: Cause.Cause<unknown>) => Option.getOrUndefined(Cause.findErrorOption(cause)) instanceof Forbidden && !Cause.hasDies(cause)

const failure = (name: string, cause: Cause.Cause<unknown>, refusal: Refusal) => {
  const error = Option.getOrUndefined(Cause.findErrorOption(cause))
  if (refusedBy(cause)) return refusal === "missing" ? Effect.void : Effect.logWarning("watch refused", { name })
  if (Schema.isSchemaError(error) && !Cause.hasDies(cause)) return Effect.logError("frame does not match frames.vibe", { name, issue: error.message })
  return Effect.logError("watch failed", { name, cause: Cause.pretty(cause) })
}

const guarded = <A, E, R>(name: string, stream: Stream.Stream<A, E, R>, refusal: Refusal): Stream.Stream<A, Trouble, R> =>
  Stream.catchCause(stream, (cause) => Stream.concat(Stream.fromEffectDrain(failure(name, cause, refusal)), Stream.fail(refusedBy(cause) ? refusal : "broken")))

const factsOf = <A>(watch: Watch<A>, facts: (frame: A) => AliasFacts, none: AliasFacts): Stream.Stream<AliasFacts, never, Transport | Lists> =>
  Stream.orElseSucceed(guarded(nameOf(watch), Stream.map(watched(watch), facts), "missing"), () => none)

export const sectionFacts = (org: OrgId, project: ProjectId) => factsOf(prdOf(org, project), (frame) => ({ sections: frame.sections }), { sections: [] })

export const runningFacts = (org: OrgId, project: ProjectId) => factsOf(runningOf(org, project), (frame) => ({ running: frame.running }), { running: [] })

export type Frame<A> = { readonly kind: "waiting" } | { readonly kind: "value"; readonly value: A; readonly refreshing?: true } | { readonly kind: "failed"; readonly trouble: Trouble }

export const useFrame = <A>(runtime: AppRuntime, watch: Watch<A> | undefined, refusal: Refusal = "refused"): Frame<A> => {
  const live = useLive(runtime, watch === undefined ? "unopened" : addressOf(watch), () => (watch === undefined ? Stream.never : guarded(nameOf(watch), watched(watch), refusal)))
  return live.kind === "failed" ? { kind: "failed", trouble: live.error ?? "broken" } : live
}

export const valueOf = <A>(frame: Frame<A>) => (frame.kind === "value" ? frame.value : undefined)

export const refreshFrame = <A>(runtime: AppRuntime, watch: Watch<A>) => refreshLive(runtime, addressOf(watch))
