import { Context, Effect, Layer, Schema } from "effect"
import type { Permits } from "./cell.vibe"
import type { AcceptRule, AreaDraft, AreaModule, BoundTool, CellDef, CellKind, CellRef, EmitRule, GenMachine, Host, IdemKey, InstanceKey, Job, Reply, ToolError, ToolHandler, ToolInstance, WireInstance } from "./kit.ts"
import { wholeState } from "./lens.vibe"
import { ProviderInputs } from "./services.ts"
import type { CellStore, Clock, Peers, Progress, Projector } from "./services.ts"

type AnyHost = AreaModule<string>["hosts"][number]
type AnyListener = AreaModule<string>["listens"][number]

const unbuilt = { retryable: true } as const

const cellKinds: ReadonlyArray<CellKind> = ["org", "project", "thread", "container", "person", "cache", "platform"]

const listenerAreas = new WeakMap<AnyListener, string>()
const areaJobs = new WeakSet<Job<unknown, unknown, Permits | ProviderInputs | Projector | CellStore | Progress | Clock | Peers>>()

/** @throws {never} */
export function definedByArea(job: Job<unknown, unknown, Permits | ProviderInputs | Projector | CellStore | Progress | Clock | Peers>): boolean {
  return areaJobs.has(job)
}

/** @throws {never} */
export function listenerArea(listener: AnyListener): string | undefined {
  return listenerAreas.get(listener)
}

/** @throws {never} */
export function host<S, Ev extends { readonly type: string }, By, Proof, Detail = void, R = never>(
  gen: GenMachine<S, Ev, By, Proof>,
  options: Pick<Host<S, Ev, By, Proof, Detail, R>, "cell" | "self" | "reads"> & Partial<Pick<Host<S, Ev, By, Proof, Detail, R>, "lens" | "clock" | "jobs" | "lease" | "redact" | "copy" | "view">>,
): Host<S, Ev, By, Proof, Detail, R> {
  return {
    module: gen.module,
    cell: options.cell,
    lens: options.lens ?? (wholeState<S, Proof>(gen.decodeState, gen.initial) as unknown as Host<S, Ev, By, Proof, Detail, R>["lens"]),
    apply: gen.apply,
    decodeEvent: gen.decodeEvent,
    self: options.self,
    reads: options.reads,
    ...(options.clock === undefined ? {} : { clock: options.clock }),
    jobs: options.jobs ?? [],
    ...(options.lease === undefined ? {} : { lease: options.lease }),
    redact: options.redact ?? ((event) => event),
    ...(options.copy === undefined ? {} : { copy: options.copy }),
    ...(options.view === undefined ? {} : { view: options.view }),
  }
}

/** @throws {never} */
export function emit<Proof, Detail, Msg>(
  wire: WireInstance & { readonly side: "Emit" },
  payload: EmitRule<Proof, Detail, Msg>["payload"],
  to: EmitRule<Proof, Detail, Msg>["to"],
  carries = false,
): EmitRule<Proof, Detail, Msg> {
  return { wire, payload, to, carries }
}

/** @throws {never} */
export function accept<Ev, By, Detail, Msg>(
  wire: WireInstance & { readonly side: "Accept" },
  decode: AcceptRule<Ev, By, Detail, Msg>["decode"],
  event: AcceptRule<Ev, By, Detail, Msg>["event"],
  sender: AcceptRule<Ev, By, Detail, Msg>["sender"],
  instances?: AcceptRule<Ev, By, Detail, Msg>["instances"],
): AcceptRule<Ev, By, Detail, Msg> {
  return instances === undefined ? { wire, decode, event, sender } : { wire, decode, event, sender, instances }
}

/** @throws {never} */
export function bindTools(
  instances: Readonly<Record<string, ToolInstance>>,
  inputs: Readonly<Record<string, BoundTool["input"]>>,
  handlers: Readonly<Record<string, ToolHandler<never, unknown>>>,
): ReadonlyArray<BoundTool> {
  return Object.keys(instances).map((name) => ({
    instance: instances[name],
    input: inputs[name],
    handler: handlers[name] as unknown as BoundTool["handler"],
  }))
}

/** @throws {never} */
export function defineArea<Name extends string, R>(area: AreaDraft<Name, R>): AreaModule<Name> {
  const own = (secrets: Readonly<Record<string, string>>) =>
    Object.fromEntries(area.secrets.flatMap((name) => (Object.hasOwn(secrets, name) ? [[name, secrets[name]] as const] : [])))
  const provided = (job: Job<unknown, unknown, unknown>): Job<unknown, unknown, Permits | ProviderInputs | Projector | CellStore | Progress | Clock | Peers> => {
    const wrapped: Job<unknown, unknown, Permits | ProviderInputs | Projector | CellStore | Progress | Clock | Peers> = {
      name: job.name,
      when: job.when,
      perform: (key: InstanceKey, accepted: unknown, idem: IdemKey, cell: CellRef, who: string) =>
        ProviderInputs.use(({ secrets, endpoints }) => {
          const layer = Layer.catch(area.providers(own(secrets), endpoints), () => Layer.effectDiscard(Effect.fail(unbuilt)))
          const inArea = Effect.provide(job.perform(key, accepted, idem, cell, who), layer) as Effect.Effect<ReadonlyArray<unknown>, { readonly retryable: boolean }, Permits | Projector | CellStore | Progress | Clock | Peers>
          return Effect.updateContext(inArea, (context: Context.Context<Permits | ProviderInputs | Projector | CellStore | Progress | Clock | Peers>) => Context.omit(ProviderInputs)(context))
        }),
      ...(job.giveUp === undefined ? {} : { giveUp: job.giveUp }),
      ...(job.keepsTrying === undefined ? {} : { keepsTrying: job.keepsTrying }),
    }
    areaJobs.add(wrapped)
    return wrapped
  }
  const outsideOwn = (tool: BoundTool): BoundTool => {
    const outside = tool.handler.outside
    if (outside === undefined) return tool
    return {
      ...tool,
      handler: {
        ...tool.handler,
        outside: (decided: unknown, input: unknown) =>
          ProviderInputs.use(({ secrets, endpoints }) => Effect.provideService(outside(decided, input), ProviderInputs, { secrets: own(secrets), endpoints })),
      },
    }
  }
  return { ...area, hosts: area.hosts.map((h) => ({ ...h, jobs: h.jobs.map(provided) })), tools: area.tools.map(outsideOwn) }
}

/** @throws {never} */
export function answeredOutside(tool: BoundTool, input: unknown, reply: Reply): Effect.Effect<Reply, never, ProviderInputs> {
  const outside = tool.handler.outside
  if (reply.kind !== "done" || outside === undefined) return Effect.succeed(reply)
  return Schema.decodeUnknownEffect(tool.input as Schema.Codec<unknown>)(input).pipe(
    Effect.mapError((error): ToolError => ({ kind: "NotAnInput", issues: String(error) })),
    Effect.flatMap((decoded) => outside(reply.value, decoded)),
    Effect.map((value): Reply => ({ ...reply, value })),
    Effect.catch((why: ToolError) => Effect.succeed<Reply>({ kind: "refused", why })),
  )
}

const ownsHost = (area: AreaModule<string>, kind: CellKind) => area.hosts.some((h: AnyHost) => h.cell === kind)

/** @throws {Error} */
export function cellsOf(areas: ReadonlyArray<AreaModule<string>>): { readonly [K in CellKind]: CellDef<K> } {
  const listened = new Map<string, string>()
  for (const area of areas) {
    for (const listener of area.listens) {
      const other = listened.get(listener.type)
      if (other !== undefined) throw new Error(`the outside event ${listener.type} has two listeners: ${other} and ${area.name}`)
      listened.set(listener.type, area.name)
      listenerAreas.set(listener, area.name)
    }
  }
  const defOf = <K extends CellKind>(kind: K): CellDef<K> => {
    const here = areas.filter((area) => ownsHost(area, kind))
    const modules = new Set(here.flatMap((area) => area.hosts.filter((h: AnyHost) => h.cell === kind).map((h: AnyHost) => h.module)))
    return {
      kind,
      hosts: here.flatMap((area) => area.hosts.filter((h: AnyHost) => h.cell === kind)),
      tools: here.flatMap((area) => area.tools),
      emits: areas.flatMap((area) => area.emits).filter((rule) => modules.has(rule.wire.from)),
      accepts: areas.flatMap((area) => area.accepts).filter((rule) => modules.has(rule.wire.to)),
      listens: here.flatMap((area) => area.listens),
    }
  }
  return Object.fromEntries(cellKinds.map((kind) => [kind, defOf(kind)])) as { readonly [K in CellKind]: CellDef<K> }
}
