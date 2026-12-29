/* eslint-disable @typescript-eslint/no-explicit-any -- the frozen kit interfaces type hosts, rules and tool inputs existentially */
import { Option, Schema, type Context, type Effect, type Layer, type ManagedRuntime, type Stream } from "effect"
import type { NativeTrack } from "@repo/native"
import { serveCell as serving } from "./cell.vibe"
import type { Permits } from "./cell.vibe"
import { accept as accepting, bindTools as binding, cellsOf as grouping, defineArea as defining, emit as emitting, host as hosting } from "./compose.ts"
import { cellName as naming, ids as minting, parseCellName as parsing, threadNumberOf as threadNumbering } from "./ids.ts"
import { lifted as lifting, wholeState as whole } from "./lens.vibe"
import { type ActivityChannel, type Channel, verifiedFrom as verifying } from "./principal.ts"
import { remoteMachine as remote, resumeAsk as resuming, useTool as using, withInput as boundWith } from "./remote.vibe"
import { shown as marking } from "./shown.ts"
import { CellStore as storeTag, Clock as clockTag, Courier as courierTag, ProviderInputs as inputsTag, Transport as transportTag } from "./services.ts"
import { cellSchema as schema } from "./store.ts"

type Brand<T, B extends string> = T & { readonly __brand: B }
export type OrgId = Brand<string, "OrgId">
export type ProjectId = Brand<string, "ProjectId">
export type ThreadId = Brand<string, "ThreadId">
export type ContainerId = Brand<string, "ContainerId">
export type PersonId = Brand<string, "PersonId">
export type AgentGrantId = Brand<string, "AgentGrantId">
export type RunId = Brand<string, "RunId">
export type AskId = Brand<string, "AskId">
export type LeaseId = Brand<string, "LeaseId">
export type Instant = Brand<number, "Instant">
export type InstanceKey = Brand<string, "InstanceKey">
export type IdemKey = Brand<string, "IdemKey">

export type CellRef =
  | { readonly kind: "org"; readonly org: OrgId }
  | { readonly kind: "project"; readonly org: OrgId; readonly project: ProjectId }
  | { readonly kind: "thread"; readonly org: OrgId; readonly project: ProjectId; readonly thread: ThreadId }
  | { readonly kind: "container"; readonly org: OrgId; readonly project: ProjectId; readonly container: ContainerId }
  | { readonly kind: "person"; readonly person: PersonId }
  | { readonly kind: "cache"; readonly scope: OrgId | "public" }
  | { readonly kind: "platform" }
export type CellKind = CellRef["kind"]
export const BuildOwnerSchema = Schema.Struct({ person: Schema.NonEmptyString, tenure: Schema.NonEmptyString })
export type BuildOwner = typeof BuildOwnerSchema.Type
export const BuildRequester = Schema.Struct({
  person: Schema.optional(Schema.NonEmptyString),
  owner: Schema.optional(BuildOwnerSchema),
})
export interface BuildIdentity {
  readonly org: string
  readonly owner: BuildOwner
}
export interface BuildRequest extends BuildIdentity {
  readonly resumePublication?: true
  readonly project?: string
  readonly thread?: string
  readonly kind: "editor" | "revision"
  readonly operation: string
  readonly ttlSeconds: number
}
export interface BuildReservation extends BuildRequest {
  readonly name: string
  readonly idempotencyKey: string
  readonly sandboxId?: string
}
export interface EditorPublication extends BuildIdentity {
  readonly operation: IdemKey
  readonly project: string
  readonly ref: string
  readonly request: string
}
// spec/containers/index.md, "Story: Clean up after me"
export const BoatSandboxId = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]+$/))
export const BoatSandbox = Schema.Struct({
  id: BoatSandboxId,
  labels: Schema.optional(Schema.Record(Schema.String, Schema.String)),
  forkedFrom: Schema.optionalKey(BoatSandboxId),
  name: Schema.NonEmptyString,
  state: Schema.NonEmptyString,
  type: Schema.NonEmptyString,
  ttlSeconds: Schema.NullOr(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
  createdAt: Schema.String.check(Schema.isPattern(/^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/),
    Schema.makeFilter((value) => Number.isFinite(Date.parse(value)))),
})
export const BoatSandboxReply = Schema.Struct({
  ok: Schema.Literal(true),
  type: Schema.Literals(["sandbox.created", "sandbox.info"]),
  sandbox: BoatSandbox,
})

/** @throws {never} */
export function createdBoatSandbox(raw: unknown, input: { readonly name: string; readonly labels?: Readonly<Record<string, string>> }) {
  const receipt = Option.getOrUndefined(Schema.decodeUnknownOption(BoatSandboxReply)(raw))
  if (receipt?.type !== "sandbox.created") return undefined
  const box = receipt.sandbox
  if (box.name !== input.name || box.forkedFrom || Object.entries(input.labels ?? {}).some(([key, value]) => box.labels?.[key] !== value)) return undefined
  return box
}

interface EditorReceipt {
  readonly sha: string
  readonly sandboxId: string
}
type BuildEffect<A> = Effect.Effect<A, { readonly retryable: boolean }>
export interface BoatMeter {
  readonly identify: (org: string, project: string, name: string, container?: string) => BuildEffect<string>
  readonly open: (box: { readonly org: string; readonly project: string; readonly sandbox: string; readonly ttlSeconds: number; readonly owner?: string; readonly person?: string }) => BuildEffect<void>
  readonly wake: (sandbox: string, ttlSeconds: number, onTrial?: boolean) => BuildEffect<void>
  readonly find: (owner: string) => BuildEffect<{ readonly org: string; readonly project: string; readonly sandbox: string } | undefined>
  readonly handoff: (org: string, project: string, marker: string, thread?: string) => BuildEffect<void>
  readonly close: (sandbox: string) => BuildEffect<void>
}
export interface ActiveBuilds {
  readonly boatMeter?: BoatMeter
  readonly recoverPush: (publication: EditorPublication) => BuildEffect<EditorReceipt | "changed" | undefined>
  readonly declineEditor: (reservation: BuildReservation) => BuildEffect<void>
  readonly cancelRevision: (cell: Extract<CellRef, { kind: "container" }>, owner: BuildOwner) => BuildEffect<void>
  readonly recordPush: (publication: EditorPublication, receipt: EditorReceipt) => BuildEffect<void>
  readonly reserve: (request: BuildRequest) => BuildEffect<BuildReservation>
  readonly attach: (reservation: BuildReservation, sandbox: { readonly id: string; readonly name: string; readonly labels?: { readonly slop?: string } }) => BuildEffect<void>
  readonly guard: (identity: BuildIdentity, sandboxId: string) => BuildEffect<void>
  readonly remove: (sandboxId: string) => BuildEffect<void>
  readonly drain: (org?: string) => BuildEffect<void>
}
export type GenerationAdmission = (cell: Extract<CellRef, { kind: "project" }> & { readonly queuedAt: number }, person: string | undefined, owner?: BuildOwner) => BuildEffect<void>

/** @throws {never} */
export const cellName: (ref: CellRef) => string = naming
/** @throws {never} */
export const parseCellName: (name: string) => CellRef | undefined = parsing
/** @throws {never} */
export const threadNumberOf: (threadId: string) => number = threadNumbering
/** @throws {never} */
export const rootThreadId = (project: string): ThreadId =>
  (minting.parse("ProjectId", project) ? `thr_${project.slice(4)}` : "root") as ThreadId
export const ids: {
  /** @throws {never} */ readonly parse: <B extends string>(brand: B, input: unknown) => Brand<string, B> | undefined
  /** @throws {never} */ readonly make: <B extends string>(brand: B) => Brand<string, B>
} = minting

export { ActivityChannel, Channel } from "./principal.ts"
export type ServiceName = "scheduler" | "platform" | "repo" | "checks" | "sweeper"
export type AgentClient = "claude-code" | "codex" | "antigravity" | "grok-build" | "muse" | "vibecloud-cli" | "hosted-connector"

export interface Passkey { readonly ask: AskId; readonly at: Instant }

// spec/identity/index.md, "Story: Answer a support question"
export const StaffLogCategory = Schema.Literals(["support", "access", "discount", "project", "chat", "approval", "build", "publish", "other"])
const logTime = Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 8_640_000_000_000_000 }))
const logPosition = { at: logTime, position: Schema.Int.check(Schema.isGreaterThan(0)) }
const logCursor = Schema.optional(Schema.Struct(logPosition))
const logScope = {
  org: Schema.optional(Schema.String.check(Schema.makeFilter((value) => minting.parse("OrgId", value) !== undefined))),
  project: Schema.optional(Schema.String.check(Schema.makeFilter((value) => minting.parse("ProjectId", value) !== undefined))),
}
export const StaffLogQuery = Schema.Struct({
  ...logScope, category: Schema.optional(StaffLogCategory), from: Schema.optional(logTime), through: Schema.optional(logTime), before: logCursor,
}).check(Schema.makeFilter(({ from, through }) => from === undefined || through === undefined || from <= through))
export const StaffLogPage = Schema.Struct({
  items: Schema.Array(Schema.Struct({
    ...logPosition, ...logScope, category: StaffLogCategory, summary: Schema.NonEmptyString,
    name: Schema.optional(Schema.NonEmptyString), projectName: Schema.optional(Schema.NonEmptyString),
  })).check(Schema.isMaxLength(50)),
  before: logCursor,
})

// spec/identity/index.md, "Every membership change, rename and staff action is recorded once, and only an Owner or an Admin reads the record"
export const suspensionActivity = {
  identity_suspend: { actor: "Slop staff", summary: "Slop staff suspended the organization" },
  identity_reinstate: { actor: "Slop staff", summary: "Slop staff reinstated the organization" },
} as const

// spec/delivery/index.md, "Story: A message between cells is applied once"
export const chatActivities: ReadonlyMap<string, string> = new Map([
  ["chat_startThread", "Started a thread"],
  ["chat_applyCheckpoint", "Queued changes from a paired computer"],
  ["chat_steer", "Updated a thread"],
  ["chat_answer", "Answered a question"],
  ["chat_setMode", "Changed thread mode"],
  ["chat_setAutoMerge", "Changed automatic merging"],
  ["chat_rebase", "Requested a rebase"],
  ["chat_addToGoal", "Added to a goal"],
  ["chat_stopGoal", "Stopped a goal"],
  ["chat_stopSubagent", "Stopped a subagent"],
  ["chat_stopCommand", "Stopped a command"],
  ["chat_mergeThread", "Requested a merge"],
  ["chat_mergeReady", "Requested a merge of ready changes"],
  ["chat_discard", "Discarded a thread"],
  ["chat_stopAgent", "Stopped an agent"],
  ["chat_continueThread", "Continued a thread"],
])

// spec/builds/index.md, "Every store submission, store answer and desktop release is recorded once"
export const releaseActivities: ReadonlyMap<string, { readonly label: string; readonly by: "member" | "store" }> = new Map([
  ["builds_submitForReview", { label: "Store submission", by: "member" }],
  ["builds_releaseInStore", { label: "Store release", by: "store" }],
  ["builds_rejectInStore", { label: "Store rejection", by: "store" }],
  ["builds_publishDownload", { label: "Desktop release", by: "member" }],
])

export const nativeChannels: Readonly<Record<typeof NativeTrack.Type, string>> = {
  AppStore: "App Store", TestFlightExternal: "TestFlight external testing",
  GooglePlay: "Google Play", PlayClosedTesting: "Play closed testing",
  MacAppStore: "Mac App Store", MicrosoftStore: "Microsoft Store",
  SnapCandidate: "Snap candidate", SnapStore: "Snap Store",
}

export type Principal =
  | { readonly kind: "person"; readonly person: PersonId; readonly via: Channel; readonly passkey?: Passkey }
  | { readonly kind: "agent"; readonly person: PersonId; readonly client: AgentClient; readonly grantId: AgentGrantId; readonly scopes: ReadonlySet<string> }
  | { readonly kind: "reviewer"; readonly link: string; readonly name?: string }
  | { readonly kind: "run"; readonly org: OrgId; readonly project: ProjectId; readonly container: ContainerId; readonly lease: LeaseId; readonly trusted: boolean }
  | { readonly kind: "service"; readonly service: ServiceName; readonly cause: LogPosition }
  | { readonly kind: "staff"; readonly person: PersonId }

declare const verified: unique symbol
export type Verified<P extends Principal = Principal> = P & { readonly [verified]: true }

export type Evidence =
  | { readonly kind: "session"; readonly person: PersonId; readonly via: Channel; readonly passkey?: Passkey }
  | { readonly kind: "oauth"; readonly person: PersonId; readonly client: AgentClient; readonly grantId: AgentGrantId; readonly scopes: ReadonlySet<string> }
  | { readonly kind: "review"; readonly link: string; readonly name?: string }
  | { readonly kind: "runToken"; readonly org: OrgId; readonly project: ProjectId; readonly container: ContainerId; readonly lease: LeaseId; readonly trusted: boolean }
  | { readonly kind: "delivered"; readonly service: ServiceName; readonly cause: LogPosition }
  | { readonly kind: "access"; readonly person: PersonId }
/** @throws {never} */
export const verifiedFrom: (evidence: Evidence) => Verified = verifying

export interface Acting {
  readonly principal: Verified
  readonly computerAdmission?: { readonly id: string; readonly grant: string; readonly agent?: { readonly name: string; readonly clientId: string } }
  readonly owner?: BuildOwner
  readonly org?: OrgId
  readonly role?: "Owner" | "Admin" | "Developer" | "Billing" | "Reviewer" | "Staff"
}

/** @throws {never} */
export function builderPerson({ principal }: Acting): PersonId | undefined {
  return principal.kind === "person" || principal.kind === "agent" ? principal.person : undefined
}

export interface LogPosition { readonly cell: CellRef; readonly area: string; readonly key: InstanceKey; readonly seq: number; readonly at?: Instant }

export interface SqlDriver {
  /** @throws {never} */ readonly rows: <R>(sql: string, ...binds: ReadonlyArray<SqlValue>) => ReadonlyArray<R>
  /** @throws {never} */ readonly run: (sql: string, ...binds: ReadonlyArray<SqlValue>) => void
  /** @throws {never} */ readonly transaction: <A>(body: () => A) => A
  /** @throws {never} */ readonly setAlarm: (at: Instant | undefined) => void
}
export type SqlValue = string | number | null | Uint8Array

export const cellSchema: typeof schema = schema

export interface LensStep {
  readonly event: { readonly type: string }
  readonly cause: LogPosition
  readonly detail: unknown
  readonly at: Instant
}

export interface Lens<S, Proof, Detail> {
  readonly sharedKey?: InstanceKey
  /** @throws {never} */ readonly refreshOn?: (area: string, key: InstanceKey) => boolean
  readonly resolveKey?: (requested: InstanceKey) => Effect.Effect<InstanceKey, never, CellStore>
  /** @throws {never} */ readonly forPerson?: (person: PersonId, tenure?: string) => Pick<Lens<S, Proof, Detail>, "load" | "write" | "rows">
  /** @throws {never} */ readonly receipt?: (reply: Extract<Reply, { kind: "done" }>) => Extract<Reply, { kind: "done" }>
  readonly load: (key: InstanceKey, step?: LensStep) => Effect.Effect<S, never, CellStore>
  readonly write: (key: InstanceKey, accepted: Proof, detail: Detail, step?: LensStep) => Effect.Effect<void, never, CellStore>
  readonly rows?: (key: InstanceKey) => Effect.Effect<ReadonlyArray<unknown>, never, CellStore>
}

/** @throws {never} */
export const wholeState: <S, Proof>(decodeState: (raw: unknown) => Effect.Effect<S, unknown>, initial: S) => Lens<S, Proof, void> = whole

/** @throws {never} */
export const lifted: <S, Shared, Own, Proof>(defs: {
  /** @throws {never} */ readonly view: (shared: Shared, own: Own) => S
  /** @throws {never} */ readonly split: (state: S) => { readonly shared: Shared; readonly own: Own }
  readonly decodeShared: (raw: unknown) => Effect.Effect<Shared, unknown>
  readonly decodeOwn: (raw: unknown) => Effect.Effect<Own, unknown>
  readonly initial: S
}) => Lens<S, Proof, void> = lifting

export interface WireInstance {
  readonly name: string
  readonly side: "Emit" | "Accept"
  readonly from: string
  readonly after: ReadonlyArray<string>
  readonly to: string
  readonly does: string
  readonly as: string
  readonly onRefused: "Drop" | "Absorb" | "Alert"
}

export interface EmitRule<Proof, Detail, Msg> {
  readonly wire: WireInstance & { readonly side: "Emit" }
  /** @throws {never} */ readonly payload: (accepted: Proof, before: unknown, detail: Detail, key: InstanceKey) => Msg | undefined
  /** @throws {never} */ readonly to: (msg: Msg, from: CellRef) => { readonly cell: CellRef; readonly key: InstanceKey }
}
/** @throws {never} */
export const emit: <Proof, Detail, Msg>(
  wire: WireInstance & { readonly side: "Emit" },
  payload: EmitRule<Proof, Detail, Msg>["payload"],
  to: EmitRule<Proof, Detail, Msg>["to"],
) => EmitRule<Proof, Detail, Msg> = emitting

type WireEvent<Ev, Detail> = { readonly event: Ev; readonly detail: Detail }

export interface AcceptRule<Ev, By, Detail, Msg> {
  readonly wire: WireInstance & { readonly side: "Accept" }
  readonly decode: Schema.Schema<Msg>
  /** @throws {never} */ readonly event: (msg: Msg, cause: LogPosition, key: InstanceKey, target: CellRef) =>
    WireEvent<Ev, Detail> | Effect.Effect<WireEvent<Ev, Detail> | ListenerEvents<Ev, Detail>, never, CellStore>
  readonly sender: (delivered: Verified<Extract<Principal, { kind: "service" }>>) => Effect.Effect<By>
}
/** @throws {never} */
export const accept: <Ev, By, Detail, Msg>(
  wire: WireInstance & { readonly side: "Accept" },
  decode: Schema.Schema<Msg>,
  event: AcceptRule<Ev, By, Detail, Msg>["event"],
  sender: AcceptRule<Ev, By, Detail, Msg>["sender"],
) => AcceptRule<Ev, By, Detail, Msg> = accepting

type ListenerEvents<Ev, Detail> = ReadonlyArray<{ readonly key?: InstanceKey; readonly event: Ev; readonly detail: Detail }>

export interface Listener<Ev, By, Detail, Outside> {
  readonly type: string
  readonly recoveredBy?: string
  readonly decode: Schema.Schema<Outside>
  readonly snapshotRevision?: (o: Outside) => number
  /** @throws {never} */ readonly event: (o: Outside, key: InstanceKey, now: Instant) => ListenerEvents<Ev, Detail> | Effect.Effect<ListenerEvents<Ev, Detail>, never, CellStore>
  /** @throws {never} */ readonly onRejected?: (o: Outside) => { readonly event: Ev; readonly detail: Detail }
  readonly sender: (delivered: Verified<Extract<Principal, { kind: "service" }>>) => Effect.Effect<By>
}

export type Surface = "Web" | "Agent" | "Cli" | "Reply"

export interface ToolInstance {
  readonly name: string
  readonly fullName: string
  readonly does: { readonly tag: "Sends"; readonly value: string } | { readonly tag: "Reads" } | { readonly tag: "Unmodeled"; readonly value: string }
  readonly as: ReadonlyArray<string>
  readonly needs: string
  readonly surfaces: ReadonlyArray<Surface>
  readonly stepUp: "NoStepUp" | "Passkey"
}

export interface ToolHandler<Input, Out, Services = CellStore> {
  /** @throws {never} */ readonly at: (input: Input) => { readonly cell: CellRef; readonly key: InstanceKey }
  readonly run: (acting: Acting, input: Input, send: SendIn, read: Effect.Effect<Frame>, now: Instant) => Effect.Effect<Out, ToolError, Services>
}
export type SendIn = <Ev, By>(key: InstanceKey, event: Ev, by: By, detail?: unknown) => Effect.Effect<{ readonly before: unknown; readonly after: unknown }, ToolError>

export interface BoundTool<Input = unknown, Out = unknown> {
  readonly instance: ToolInstance
  readonly input: Schema.Schema<Input>
  readonly handler: ToolHandler<Input, Out>
}

/** @throws {never} */
export const bindTools: <
  Instances extends Record<string, ToolInstance>,
  Inputs extends { readonly [K in keyof Instances]: Schema.Schema<any> },
>(
  instances: Instances,
  inputs: Inputs,
  handlers: { readonly [K in keyof Instances]: ToolHandler<Schema.Schema.Type<Inputs[K]>, unknown, Instances[K]["does"]["tag"] extends "Reads" ? CellStore : never> },
) => ReadonlyArray<BoundTool> = binding

export type ToolError =
  | { readonly kind: "Rejected"; readonly event: string }
  | { readonly kind: "NotAnInput"; readonly issues: string; readonly retryable?: true }
  | { readonly kind: "NotPermitted"; readonly needs: string }
  | { readonly kind: "NoLease" }
  | { readonly kind: "NeedsBrowser"; readonly url: string }

export interface TimerTicks {
  /** @throws {never} */
  (name: string, unitMs: number, options?: { readonly restart?: boolean; readonly wakeAfter?: number | false; readonly endsAfter?: number }): number
}

export interface Host<S, Ev extends { readonly type: string }, By, Proof, Detail, R = Permits | ProviderInputs> {
  readonly module: string
  readonly cell: CellKind
  readonly lens: Lens<S, Proof, Detail>
  /** @throws {never} */ readonly recoverPurge?: (stored: unknown) => { readonly event: Ev; readonly accepted: Proof } | undefined
  readonly apply: (current: S, event: Ev, by: By) => Effect.Effect<Proof, { readonly kind: "Rejected" }>
  readonly decodeEvent: (raw: unknown) => Effect.Effect<Ev, unknown>
  readonly self: Effect.Effect<By>
  /** @throws {never} */ readonly reads: (key: InstanceKey, viewer: Acting) => string
  /** @throws {never} */ readonly clock?: (state: S, last: Instant, now: Instant, ticks: TimerTicks, event: Ev | undefined, store: Pick<SqlDriver, "rows">, key: InstanceKey) => { readonly events: ReadonlyArray<Ev>; readonly next?: Instant }
  readonly jobs: ReadonlyArray<Job<Ev, Proof, R>>
  readonly lease?: {
    readonly gated: ReadonlyArray<Ev["type"]>
    /** @throws {never} */ readonly onEnd: (state: S) => ReadonlyArray<Ev>
  }
  /** @throws {never} */ readonly redact: (event: Ev) => Ev
}

export interface JobContext extends Pick<ProviderInputsShape, "boatMeter" | "admitUsage" | "usage"> {
  readonly cell: CellRef
  readonly currentState: Effect.Effect<unknown>
  readonly input?: unknown
  readonly now: Instant
  readonly lastAttempt: boolean
}

export interface JobPreparation<Ev, Proof> {
  readonly cell: CellRef
  readonly key: InstanceKey
  readonly before: unknown
  readonly accepted: Proof
  readonly event: Ev
  readonly detail: unknown
  readonly now: Instant
}

export type JobPlan =
  | { readonly kind: "skip" }
  | { readonly kind: "run"; readonly input: unknown }
  | {
    readonly kind: "many"
    readonly inputs: ReadonlyArray<unknown>
    readonly reports?: ReadonlyArray<{ readonly wire: WireInstance & { readonly side: "Emit" }; readonly details: ReadonlyArray<unknown> }>
  }
export type JobOutcome<Ev> = ReadonlyArray<Ev> | {
  readonly events: ReadonlyArray<Ev>
  readonly result: unknown
  readonly receipt?: { readonly type: string; readonly body: unknown; readonly receipt: string }
}
export type JobCompletion<Ev> = void | { readonly kind: "stale" } | {
  readonly kind: "accepted"
  readonly detail: unknown
  readonly events?: ReadonlyArray<Ev>
  readonly applyAs?: "Person"
  readonly next?: { readonly afterMs: number; readonly input: unknown }
}

export interface Job<Ev, Proof, R = never> {
  readonly name: string
  readonly keepsTrying?: true
  /** @throws {never} */ readonly when: (accepted: Proof, event: Ev) => boolean
  readonly prepareAfterWrite?: true
  readonly prepare?: (context: JobPreparation<Ev, Proof>) => Effect.Effect<JobPlan, ToolError, CellStore>
  readonly readForDelivery?: (key: InstanceKey) => Effect.Effect<unknown, never, CellStore>
  readonly perform: (key: InstanceKey, accepted: Proof, idem: IdemKey, context: JobContext) => Effect.Effect<JobOutcome<Ev>, { readonly retryable: boolean }, R>
  readonly complete?: (key: InstanceKey, input: unknown, result: unknown, now: Instant) => Effect.Effect<JobCompletion<Ev>, never, CellStore>
}

export interface GenMachine<S, Ev, By, Proof> {
  readonly module: string
  readonly initial: S
  readonly apply: (current: S, event: Ev, by: By) => Effect.Effect<Proof, { readonly kind: "Rejected" }>
  readonly decodeEvent: (raw: unknown) => Effect.Effect<Ev, unknown>
  readonly decodeState: (raw: unknown) => Effect.Effect<S, unknown>
}

/** @throws {never} */
export const host: typeof hosting = hosting

export interface AreaModule<Name extends string> {
  readonly name: Name
  readonly hosts: ReadonlyArray<Host<any, any, any, any, any>>
  readonly tools: ReadonlyArray<BoundTool>
  readonly emits: ReadonlyArray<EmitRule<any, any, any>>
  readonly accepts: ReadonlyArray<AcceptRule<any, any, any, any>>
  readonly listens: ReadonlyArray<Listener<any, any, any, any>>
  readonly webhooks: ReadonlyArray<{ readonly vendor: string; readonly verify: (headers: Headers, body: Uint8Array) => Effect.Effect<ReadonlyArray<{ readonly cell: CellRef; readonly type: string; readonly body: unknown; readonly receipt?: string }>, { readonly kind: "Unsigned" | "ProviderUnavailable" }> }>
  readonly secrets: ReadonlyArray<string>
  readonly providers: (secrets: Readonly<Record<string, string>>, endpoints: Endpoints) => Layer.Any
}
export interface AreaDraft<Name extends string, R> extends Omit<AreaModule<Name>, "hosts" | "providers"> {
  readonly hosts: ReadonlyArray<Host<any, any, any, any, any, NoInfer<R> | Permits>>
  readonly providers: (secrets: Readonly<Record<string, string>>, endpoints: Endpoints) => Layer.Layer<R, unknown, Permits>
}
/** @throws {never} */
export const defineArea: <Name extends string, R>(area: AreaDraft<Name, R>) => AreaModule<Name> = defining

export type UsageReading = {
  readonly org: string
  readonly project: string
  readonly receipt: string
} & (
  | { readonly kind: "boat" | "runner"; readonly seconds: number; readonly platform?: string }
  | { readonly kind: "cache"; readonly hour: number; readonly bytes: number }
  | {
    readonly kind: "surplus"
    readonly operation?: string
    readonly model: SurplusAttempt["model"]
    readonly buyerCostMicro: number
    readonly inputTokens: number
    readonly outputTokens: number
  }
)

const tokenCount = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))
export const SurplusAttempt = Schema.Struct({
  key: Schema.NonEmptyString,
  org: Schema.NonEmptyString,
  project: Schema.NonEmptyString,
  model: Schema.Literals(["gpt-6.2-sol", "gpt-6.3-astra"]),
})
export type SurplusAttempt = typeof SurplusAttempt.Type
export const SurplusEntry = Schema.Struct({
  ...SurplusAttempt.fields,
  receipt: Schema.NonEmptyString,
  requestId: Schema.NonEmptyString,
  inputTokens: tokenCount,
  outputTokens: tokenCount,
  buyerCostMicro: Schema.optional(tokenCount),
})
export type SurplusEntry = typeof SurplusEntry.Type
export interface SurplusJournal {
  readonly begin: (attempt: SurplusAttempt, turn?: string) => BuildEffect<void>
  readonly pending: (attempt: SurplusAttempt, requestId: string, timeoutSeconds: number) => BuildEffect<void>
  readonly dispute: (attempt: SurplusAttempt, requestId: string) => BuildEffect<void>
  readonly record: (entry: SurplusEntry, verifiedOperation?: string) => BuildEffect<void>
  readonly finish: (key: string, outcome: "settled" | "declined") => BuildEffect<void>
}

export interface UsageSink {
  (reading: UsageReading): BuildEffect<void>
  readonly surplus?: SurplusJournal
}

export interface ProviderInputsShape {
  readonly admitUsage?: (org: string, project: string, person?: string) => BuildEffect<{ readonly onTrial: boolean }>
  readonly boatMeter?: BoatMeter
  readonly usage?: UsageSink
  readonly secrets: Readonly<Record<string, string>>
  readonly endpoints: Endpoints
}
export const ProviderInputs: Context.Service<"ProviderInputs", ProviderInputsShape> = inputsTag
export type ProviderInputs = "ProviderInputs"

export interface Endpoints {
  readonly stripe: string; readonly boat: string; readonly artifacts: string; readonly github: string
  readonly cloudflare: string; readonly railway: string; readonly telegram: string; readonly webpush: string
  readonly appstore: string; readonly play: string; readonly runners: string; readonly devices: string
  readonly harness: string; readonly oauth: string; readonly clock: string
  readonly email: string; readonly llm: string; readonly turnstile: string; readonly r2: string
}

export interface CellDef<K extends CellKind> {
  readonly kind: K
  readonly hosts: ReadonlyArray<Host<any, any, any, any, any>>
  readonly tools: ReadonlyArray<BoundTool>
  readonly emits: ReadonlyArray<EmitRule<any, any, any>>
  readonly accepts: ReadonlyArray<AcceptRule<any, any, any, any>>
  readonly listens: ReadonlyArray<Listener<any, any, any, any>>
}
/** @throws {Error} */
export const cellsOf: (areas: ReadonlyArray<AreaModule<string>>) => { readonly [K in CellKind]: CellDef<K> } = grouping

export type Command =
  | { readonly kind: "tool"; readonly tool: string; readonly acting: Acting; readonly input: unknown; readonly idem: IdemKey; readonly includeAcceptance?: true; readonly refuseNew?: ToolError }
  | { readonly kind: "signal"; readonly signal: Signal }
  | { readonly kind: "outside"; readonly type: string; readonly body: unknown; readonly id: string; readonly receipt?: string; readonly key?: InstanceKey }
  | { readonly kind: "alarm"; readonly now: Instant }
  | { readonly kind: "jobDone"; readonly job: string; readonly events: ReadonlyArray<unknown>; readonly result?: unknown }

export interface Signal {
  readonly id: string
  readonly from: CellRef
  readonly to: CellRef
  readonly key: InstanceKey
  readonly body:
    | { readonly kind: "wire"; readonly wire: string; readonly msg: unknown }
    | { readonly kind: "ask"; readonly lease: LeaseId; readonly project: ProjectId; readonly at: Instant; readonly reading: number }
    | { readonly kind: "grant"; readonly lease: LeaseId; readonly until: Instant; readonly epoch: number }
    | { readonly kind: "refuse"; readonly lease: LeaseId; readonly epoch: number }
    | { readonly kind: "permit"; readonly bucket: "boatStart" | "cloudflare"; readonly job: string }
    | { readonly kind: "permitted" | "deferred"; readonly job: string; readonly until?: Instant }
  readonly cause: LogPosition
}

export type Reply =
  | { readonly kind: "done"; readonly value: unknown; readonly before?: unknown; readonly after?: unknown; readonly seq: number }
  | { readonly kind: "refused"; readonly why: ToolError }
  | { readonly kind: "ack" }

export type CellReply = Reply & { readonly acceptance?: { readonly at: Instant; readonly via?: ActivityChannel } }

export interface PumpObserver {
  readonly claim: (signals: ReadonlyArray<string>) => Effect.Effect<void>
  readonly jobsDone: Effect.Effect<void>
}

export interface CellRuntime {
  readonly command: (c: Command) => Effect.Effect<CellReply>
  readonly watch: (area: string, key: InstanceKey, viewer: Acting) => Stream.Stream<Frame, { readonly kind: "Forbidden" }>
  readonly pump: Effect.Effect<void>
  readonly pumpBatch: (observer: PumpObserver) => Effect.Effect<void>
}
export type Frame = { readonly seq: number; readonly state: unknown; readonly rows?: ReadonlyArray<unknown> }

export interface CourierShape {
  readonly deliver: (signal: Signal) => Effect.Effect<Reply, { readonly kind: "Unreachable" }>
}
export const Courier: Context.Service<"Courier", CourierShape> = courierTag
export const CellStore: Context.Service<"CellStore", SqlDriver> = storeTag
export type CellStore = "CellStore"

export const serveCell: <K extends CellKind>(def: CellDef<K>, ref: Extract<CellRef, { kind: K }>, policy: Policies) => Effect.Effect<CellRuntime, never, CellStore | Courier | Clock | ProviderInputs> = serving

export interface Policies {
  readonly lease: {
    readonly quantumMs: number
    readonly renewAtFraction: number
    readonly mayWork: (read: (area: string, key: InstanceKey) => Effect.Effect<unknown>, project: ProjectId) => Effect.Effect<boolean>
  }
  readonly permits: {
    readonly buckets: Readonly<Record<"boatStart" | "cloudflare", readonly [PermitWindow, ...ReadonlyArray<PermitWindow>]>>
  }
}

export interface PermitWindow { readonly limit: number; readonly windowMs: number }

export interface ClockShape { readonly now: Effect.Effect<Instant> }
export const Clock: Context.Service<"Clock", ClockShape> = clockTag
export type Clock = "Clock"
export type Courier = "Courier"

export const mostSubscriptions = 32

export type CellTarget = { readonly cell: CellRef; readonly area: string; readonly key: InstanceKey }
export type WatchUpdate<T> =
  | { readonly kind: "frame"; readonly target: T; readonly frame: Frame }
  | { readonly kind: "missing" | "broken" | "disconnected"; readonly target: T }

export interface TransportShape {
  readonly watchMany?: <T extends CellTarget>(targets: ReadonlyArray<T>) => Stream.Stream<WatchUpdate<T>, { readonly kind: "Forbidden" }>
  readonly tool: (fullName: string, input: unknown, idem: IdemKey) => Effect.Effect<Reply, ToolError>
  readonly watch: (cell: CellRef, area: string, key: InstanceKey) => Stream.Stream<Frame, { readonly kind: "Forbidden" }>
}
export const Transport: Context.Service<"Transport", TransportShape> = transportTag
export type Transport = "Transport"

/** @throws {never} */
export const remoteMachine: <S, Ev extends { readonly type: string }, By, Proof, MachineId, MachineShape>(args: {
  readonly tag: Context.Key<MachineId, MachineShape>
  readonly cell: CellRef
  readonly area: string
  readonly key: InstanceKey
  readonly decodeState: (raw: unknown) => Effect.Effect<S, unknown>
  readonly apply: (current: S, event: Ev, by: By) => Effect.Effect<Proof, unknown>
  /** @throws {never} */ readonly toolFor: (event: Ev) => string
}) => Layer.Layer<MachineId, never, Transport> = remote

/** @throws {never} */
export const useTool: <T extends BoundTool>(runtime: ManagedRuntime.ManagedRuntime<"Transport", never>, tool: T) =>
  T["instance"]["stepUp"] extends "Passkey" ? { readonly open: () => void } : { readonly run: (input: Schema.Schema.Type<T["input"]>) => Promise<Reply> } = using

/** @throws {never} */
export const withInput: <T extends BoundTool>(tool: T, input: Schema.Schema.Type<T["input"]>) => T = boundWith

/** @throws {never} */
export const shown: <S extends Schema.Top>(schema: S) => S["Rebuild"] = marking

/** @throws {never} */
export const resumeAsk: (runtime: ManagedRuntime.ManagedRuntime<"Transport", never>, ask: AskId) => Promise<Reply> = resuming
