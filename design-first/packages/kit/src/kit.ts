/* eslint-disable @typescript-eslint/no-explicit-any -- the frozen kit interfaces type hosts, rules and tool inputs existentially */
import type { Context, Effect, Layer, Schema, Stream } from "effect"
import { serveCell as serving } from "./cell.vibe"
import type { Permits } from "./cell.vibe"
import { accept as accepting, answeredOutside as answering, bindTools as binding, cellsOf as grouping, defineArea as defining, emit as emitting, host as hosting } from "./compose.ts"
import { cellName as naming, everyInstance as anyKey, everyProject as allProjects, ids as minting, ownerOfSpace as spaceOwner, parseCellName as parsing, spaceOf as spaceOfPerson } from "./ids.ts"
import { lifted as lifting, wholeState as whole } from "./lens.vibe"
import { verifiedFrom as verifying } from "./principal.ts"
import { remoteMachine as remote } from "./remote.vibe"
import { CellStore as storeTag, Clock as clockTag, Courier as courierTag, Peers as peersTag, Progress as progressTag, Projector as projectorTag, ProviderInputs as inputsTag, SignIns as signInsTag, Transport as transportTag } from "./services.ts"
import { cellSchema as schema } from "./store.ts"
import type { SharedPart } from "./rows.ts"

type Brand<T, B extends string> = T & { readonly __brand: B }
export type OrgId = Brand<string, "OrgId">
export type ProjectId = Brand<string, "ProjectId">
export type ThreadId = Brand<string, "ThreadId">
export type ContainerId = Brand<string, "ContainerId">
export type PersonId = Brand<string, "PersonId">
export type RunId = Brand<string, "RunId">
export type LeaseId = Brand<string, "LeaseId">

/** @throws {never} */
export function repoName(repo: { readonly org: OrgId; readonly project: ProjectId }): string {
  return `${repo.org}--${repo.project}`
}

/** @throws {never} */
export function taskBranch(goal: string, task: number): string {
  return `task/${goal}/${task}`
}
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

/** @throws {never} */
export const cellName: (ref: CellRef) => string = naming
/** @throws {never} */
export const parseCellName: (name: string) => CellRef | undefined = parsing
/** @throws {never} */
export const spaceOf: (person: PersonId) => OrgId = spaceOfPerson
/** @throws {never} */
export const ownerOfSpace: (org: OrgId) => PersonId = spaceOwner
export const everyInstance: InstanceKey = anyKey
export const everyProject: ProjectId = allProjects
export const ids: {
  /** @throws {never} */ readonly parse: <B extends string>(brand: B, input: unknown) => Brand<string, B> | undefined
  /** @throws {never} */ readonly make: <B extends string>(brand: B) => Brand<string, B>
} = minting

export type Channel = "web" | "email"
export type ServiceName = "scheduler" | "platform" | "repo" | "checks" | "sweeper"

export type Principal =
  | { readonly kind: "person"; readonly person: PersonId; readonly via: Channel }
  | { readonly kind: "reviewer"; readonly link: string; readonly name?: string }
  | { readonly kind: "run"; readonly org: OrgId; readonly project: ProjectId; readonly container: ContainerId; readonly lease: LeaseId; readonly trusted: boolean }
  | { readonly kind: "service"; readonly service: ServiceName; readonly cause: LogPosition }
  | { readonly kind: "staff"; readonly person: PersonId }

declare const verified: unique symbol
export type Verified<P extends Principal = Principal> = P & { readonly [verified]: true }

export type Evidence =
  | { readonly kind: "session"; readonly person: PersonId; readonly via: Channel }
  | { readonly kind: "review"; readonly link: string; readonly name?: string }
  | { readonly kind: "runToken"; readonly org: OrgId; readonly project: ProjectId; readonly container: ContainerId; readonly lease: LeaseId; readonly trusted: boolean }
  | { readonly kind: "delivered"; readonly service: ServiceName; readonly cause: LogPosition }
  | { readonly kind: "access"; readonly person: PersonId; readonly opening?: string }
/** @throws {never} */
export const verifiedFrom: (evidence: Evidence) => Verified = verifying

export interface Acting {
  readonly principal: Verified
  readonly org?: OrgId
  readonly role?: "Owner" | "Editor" | "Viewer" | "Member" | "Invited" | "Staff"
  readonly suspended?: boolean
  readonly opens?: ReadonlyArray<SharedPart>
}

export interface LogPosition { readonly cell: CellRef; readonly area: string; readonly key: InstanceKey; readonly seq: number }

export interface SqlDriver {
  /** @throws {never} */ readonly rows: <R>(sql: string, ...binds: ReadonlyArray<SqlValue>) => ReadonlyArray<R>
  /** @throws {never} */ readonly run: (sql: string, ...binds: ReadonlyArray<SqlValue>) => void
  /** @throws {never} */ readonly transaction: <A>(body: () => A) => A
  /** @throws {never} */ readonly setAlarm: (at: Instant | undefined) => void
}
export type SqlValue = string | number | null | Uint8Array

export const cellSchema: typeof schema = schema

export interface Lens<S, Proof, Detail> {
  readonly load: (key: InstanceKey) => Effect.Effect<S, never, CellStore>
  readonly write: (key: InstanceKey, accepted: Proof, detail: Detail) => Effect.Effect<void, never, CellStore>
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
  /** @throws {never} */ readonly payload: (accepted: Proof, before: unknown, detail: Detail, key: InstanceKey, from: CellRef, seq: number) => Msg | undefined
  /** @throws {never} */ readonly to: (msg: Msg, from: CellRef) => { readonly cell: CellRef; readonly key: InstanceKey }
  readonly carries: boolean
}
/** @throws {never} */
export const emit: <Proof, Detail, Msg>(
  wire: WireInstance & { readonly side: "Emit" },
  payload: EmitRule<Proof, Detail, Msg>["payload"],
  to: EmitRule<Proof, Detail, Msg>["to"],
  carries?: boolean,
) => EmitRule<Proof, Detail, Msg> = emitting

export interface AcceptRule<Ev, By, Detail, Msg> {
  readonly wire: WireInstance & { readonly side: "Accept" }
  readonly decode: Schema.Schema<Msg>
  /** @throws {never} */ readonly event: (msg: Msg) => { readonly event: Ev; readonly detail: Detail }
  readonly sender: (delivered: Verified<Extract<Principal, { kind: "service" }>>) => Effect.Effect<By>
  readonly instances?: (msg: Msg) => Effect.Effect<ReadonlyArray<InstanceKey>, never, CellStore>
}
/** @throws {never} */
export const accept: <Ev, By, Detail, Msg>(
  wire: WireInstance & { readonly side: "Accept" },
  decode: Schema.Schema<Msg>,
  event: AcceptRule<Ev, By, Detail, Msg>["event"],
  sender: AcceptRule<Ev, By, Detail, Msg>["sender"],
  instances?: AcceptRule<Ev, By, Detail, Msg>["instances"],
) => AcceptRule<Ev, By, Detail, Msg> = accepting

export interface Listener<Ev, By, Detail, Outside> {
  readonly type: string
  readonly decode: Schema.Schema<Outside>
  /** @throws {never} */ readonly event: (o: Outside) => ReadonlyArray<{ readonly event: Ev; readonly detail: Detail; readonly key?: InstanceKey }>
  readonly sender: (delivered: Verified<Extract<Principal, { kind: "service" }>>) => Effect.Effect<By>
}

export type Surface = "Web" | "Run" | "Page"

export interface ToolInstance {
  readonly name: string
  readonly fullName: string
  readonly does: { readonly tag: "Sends"; readonly value: string } | { readonly tag: "Reads" } | { readonly tag: "Unmodeled"; readonly value: string }
  readonly as: ReadonlyArray<string>
  readonly needs: string
  readonly surfaces: ReadonlyArray<Surface>
}

export interface ToolHandler<Input, Out> {
  /** @throws {never} */ readonly at: (input: Input) => { readonly cell: CellRef; readonly key: InstanceKey }
  /** @throws {never} */ readonly whose?: (input: Input) => CellRef
  readonly run: (acting: Acting, input: Input, send: SendIn) => Effect.Effect<Out, ToolError>
  readonly outside?: (decided: Out, input: Input) => Effect.Effect<unknown, ToolError, ProviderInputs>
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
  handlers: { readonly [K in keyof Instances]: ToolHandler<Schema.Schema.Type<Inputs[K]>, unknown> },
) => ReadonlyArray<BoundTool> = binding

export type ToolError =
  | { readonly kind: "Rejected"; readonly event: string }
  | { readonly kind: "NotAnInput"; readonly issues: string }
  | { readonly kind: "NotPermitted"; readonly needs: string }
  | { readonly kind: "NoLease" }

export interface Host<S, Ev extends { readonly type: string }, By, Proof, Detail, R = Permits | ProviderInputs | Projector | CellStore | Progress | Clock | Peers> {
  readonly module: string
  readonly cell: CellKind
  readonly lens: Lens<S, Proof, Detail>
  readonly apply: (current: S, event: Ev, by: By) => Effect.Effect<Proof, { readonly kind: "Rejected" }>
  readonly decodeEvent: (raw: unknown) => Effect.Effect<Ev, unknown>
  readonly self: Effect.Effect<By>
  /** @throws {never} */ readonly reads: (key: InstanceKey, viewer: Acting) => string
  /** @throws {never} */ readonly clock?: (state: S, last: Instant, now: Instant) => { readonly events: ReadonlyArray<Ev>; readonly next?: Instant; readonly upTo?: Instant }
  readonly jobs: ReadonlyArray<Job<Ev, Proof, R>>
  readonly lease?: {
    readonly gated: ReadonlyArray<Ev["type"]>
    /** @throws {never} */ readonly onEnd: (state: S) => ReadonlyArray<Ev>
  }
  /** @throws {never} */ readonly redact: (event: Ev) => Ev
  readonly copy?: (key: InstanceKey) => Effect.Effect<object, never, CellStore>
  readonly view?: (key: InstanceKey) => Effect.Effect<object, never, CellStore>
}

export interface JobStep<Ev> {
  readonly event: Ev
  readonly detail: unknown
}

export interface Job<Ev, Proof, R = never> {
  readonly name: string
  /** @throws {never} */ readonly when: (accepted: Proof, event: Ev) => boolean
  readonly perform: (key: InstanceKey, accepted: Proof, idem: IdemKey, cell: CellRef, who: string) => Effect.Effect<ReadonlyArray<Ev | JobStep<Ev>>, { readonly retryable: boolean }, R>
  /** @throws {never} */ readonly giveUp?: (key: InstanceKey, accepted: Proof) => ReadonlyArray<Ev>
  readonly keepsTrying?: true
}

export interface GenMachine<S, Ev, By, Proof> {
  readonly module: string
  readonly initial: S
  readonly apply: (current: S, event: Ev, by: By) => Effect.Effect<Proof, { readonly kind: "Rejected" }>
  readonly decodeEvent: (raw: unknown) => Effect.Effect<Ev, unknown>
  readonly decodeState: (raw: unknown) => Effect.Effect<S, unknown>
}

/** @throws {never} */
export const host: <S, Ev extends { readonly type: string }, By, Proof, Detail = void, R = never>(
  gen: GenMachine<S, Ev, By, Proof>,
  options: Pick<Host<S, Ev, By, Proof, Detail, R>, "cell" | "self" | "reads"> & Partial<Pick<Host<S, Ev, By, Proof, Detail, R>, "lens" | "clock" | "jobs" | "lease" | "redact" | "copy" | "view">>,
) => Host<S, Ev, By, Proof, Detail, R> = hosting

export interface AreaModule<Name extends string> {
  readonly name: Name
  readonly hosts: ReadonlyArray<Host<any, any, any, any, any>>
  readonly tools: ReadonlyArray<BoundTool>
  readonly emits: ReadonlyArray<EmitRule<any, any, any>>
  readonly accepts: ReadonlyArray<AcceptRule<any, any, any, any>>
  readonly listens: ReadonlyArray<Listener<any, any, any, any>>
  readonly webhooks: ReadonlyArray<{ readonly vendor: string; readonly verify: (headers: Headers, body: Uint8Array) => Effect.Effect<ReadonlyArray<{ readonly cell: CellRef; readonly type: string; readonly body: unknown; readonly id?: string }>, { readonly kind: "Unsigned" }> }>
  readonly secrets: ReadonlyArray<string>
  readonly providers: (secrets: Readonly<Record<string, string>>, endpoints: Endpoints) => Layer.Any
}
export interface AreaDraft<Name extends string, R> extends Omit<AreaModule<Name>, "hosts" | "providers"> {
  readonly hosts: ReadonlyArray<Host<any, any, any, any, any, NoInfer<R> | Permits | Projector | CellStore | Progress | Clock | Peers>>
  readonly providers: (secrets: Readonly<Record<string, string>>, endpoints: Endpoints) => Layer.Layer<R, unknown, Permits>
}
/** @throws {never} */
export const defineArea: <Name extends string, R>(area: AreaDraft<Name, R>) => AreaModule<Name> = defining
/** @throws {never} */
export const answeredOutside: (tool: BoundTool, input: unknown, reply: Reply) => Effect.Effect<Reply, never, ProviderInputs> = answering

export interface ProviderInputsShape {
  readonly secrets: Readonly<Record<string, string>>
  readonly endpoints: Endpoints
}
export const ProviderInputs: Context.Service<"ProviderInputs", ProviderInputsShape> = inputsTag
export type ProviderInputs = "ProviderInputs"

export interface SignInsShape {
  readonly personOf: (provider: string, account: string) => Effect.Effect<PersonId | undefined>
}
export const SignIns: Context.Service<"SignIns", SignInsShape> = signInsTag
export type SignIns = "SignIns"

export interface ProjectorShape {
  readonly project: (row: unknown) => Effect.Effect<void, { readonly retryable: boolean }>
}
export const Projector: Context.Service<"Projector", ProjectorShape> = projectorTag
export type Projector = "Projector"

export interface ProgressShape {
  readonly report: (events: ReadonlyArray<unknown>) => Effect.Effect<void>
}
export const Progress: Context.Service<"Progress", ProgressShape> = progressTag
export type Progress = "Progress"

export interface PeersShape {
  readonly view: (area: string, key: InstanceKey) => Effect.Effect<unknown>
}
export const Peers: Context.Service<"Peers", PeersShape> = peersTag
export type Peers = "Peers"

interface StorageObject {
  readonly etag?: string
  readonly customMetadata?: Readonly<Record<string, string>>
}

export interface StorageBucket {
  put(key: string, data: string | Uint8Array, options?: { customMetadata?: Record<string, string> }): Promise<unknown>
  get(key: string): Promise<(StorageObject & { text(): Promise<string>; arrayBuffer(): Promise<ArrayBuffer> }) | null>
  head(key: string): Promise<StorageObject | null>
  delete(keys: string | string[]): Promise<void>
  list(query: { prefix: string; cursor?: string }): Promise<{
    objects: ReadonlyArray<{ key: string }>
  } & ({ truncated: true; cursor: string } | { truncated: false })>
}

export interface Endpoints {
  readonly storage?: StorageBucket
  readonly stripe: string; readonly boat: string; readonly artifacts: string; readonly github: string
  readonly cloudflare: string
  readonly oauth: string; readonly clock: string
  readonly email: string; readonly llm: string; readonly turnstile: string; readonly r2: string
  readonly registrar: string
  readonly runners: string
  readonly dns: string
}
export const unwiredEndpoints: Endpoints = {
  stripe: "", boat: "", artifacts: "", github: "", cloudflare: "",
  oauth: "", clock: "",
  email: "", llm: "", turnstile: "", r2: "",
  registrar: "", runners: "", dns: "",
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
  | { readonly kind: "tool"; readonly tool: string; readonly acting: Acting; readonly input: unknown; readonly idem: IdemKey }
  | { readonly kind: "signal"; readonly signal: Signal }
  | { readonly kind: "outside"; readonly type: string; readonly body: unknown; readonly id: string }
  | { readonly kind: "alarm"; readonly now: Instant }
  | { readonly kind: "jobDone" | "jobProgress"; readonly job: string; readonly events: ReadonlyArray<unknown> }

export interface Signal {
  readonly id: string
  readonly from: CellRef
  readonly to: CellRef
  readonly key: InstanceKey
  readonly body:
    | { readonly kind: "wire"; readonly wire: string; readonly msg: unknown }
    | { readonly kind: "ask"; readonly lease: LeaseId; readonly project: ProjectId; readonly at: Instant }
    | { readonly kind: "grant"; readonly lease: LeaseId; readonly until: Instant; readonly epoch: number }
    | { readonly kind: "refuse"; readonly lease: LeaseId; readonly epoch: number }
    | { readonly kind: "permit"; readonly bucket: "boatStart" | "cloudflare"; readonly job: string }
    | { readonly kind: "permitted" | "deferred"; readonly job: string; readonly until?: Instant }
  readonly cause: LogPosition
  readonly who?: string
}

export type Reply =
  | { readonly kind: "done"; readonly value: unknown; readonly before?: unknown; readonly after?: unknown; readonly seq: number }
  | { readonly kind: "refused"; readonly why: ToolError }
  | { readonly kind: "ack" }

export interface CellRuntime {
  readonly command: (c: Command) => Effect.Effect<Reply>
  readonly watch: (area: string, key: InstanceKey, viewer: Acting) => Stream.Stream<Frame, { readonly kind: "Forbidden" }>
  readonly pump: Effect.Effect<void>
}
export type Frame = { readonly seq: number; readonly state: unknown; readonly rows?: ReadonlyArray<unknown> }

export interface CourierShape {
  readonly command?: (cell: CellRef, command: Command) => Effect.Effect<Reply>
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

export interface TransportShape {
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
