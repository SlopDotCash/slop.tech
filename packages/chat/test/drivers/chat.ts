// spec/chat/index.md, "Story: Design by chatting"; spec/chat/index.md, "Story: Stop or cancel a send"; spec/chat/index.md, "Story: A send that changes nothing uses nothing"
import { Effect, Layer } from "effect";
import {
  CellStore,
  Clock,
  Courier,
  ProviderInputs,
  cellSchema,
  cellsOf,
  ids,
  serveCell,
  unwiredEndpoints,
  type CellRef,
  type CellRuntime,
  type Endpoints,
  type IdemKey,
  type Instant,
  type InstanceKey,
  type OrgId,
  type PersonId,
  type Policies,
  type ProjectId,
} from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/chat.conformance.ts";
import type { Conversation, Event } from "../../gen/chat.ts";
import { chat } from "../../src/index.ts";
import { memberOf } from "../session.auth.vibe";

interface Run {
  readonly db: Database;
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly runtime: CellRuntime;
  seq: number;
}

const dummyEndpoints = Object.fromEntries(Object.keys(unwiredEndpoints).map((name) => [name, "http://127.0.0.1:1"])) as unknown as Endpoints;

const driverPolicy: Policies = {
  lease: { quantumMs: 600_000, renewAtFraction: 0.5, mayWork: () => Effect.succeed(true) },
  permits: {
    buckets: {
      boatStart: [{ limit: 1000, windowMs: 86_400_000 }],
      cloudflare: [{ limit: 1200, windowMs: 300_000 }],
    },
  },
};

const def = cellsOf([chat]).project;
const chatHost = chat.hosts[0];

let current: Run | undefined;

function activeRun(): Run {
  if (current === undefined) throw new Error("the driver was not reset");
  return current;
}

function toolFor(run: Run, event: Event): { readonly tool: string; readonly input: unknown } | undefined {
  const base = { org: run.org, project: run.project };
  switch (event.type) {
    case "stop": return { tool: "chat_stop", input: { ...base, turn: event.turn } };
    case "cancel": return { tool: "chat_cancel", input: { ...base, turn: event.turn } };
    default: return undefined;
  }
}

function inStore<A>(run: Run, effect: Effect.Effect<A, unknown, CellStore>): Promise<A> {
  return Effect.runPromise(Effect.provide(effect, Layer.succeed(CellStore, run.db)));
}

async function readState(run: Run, key: string): Promise<Conversation> {
  return (await inStore(run, chatHost.lens.load(key as InstanceKey))) as Conversation;
}

async function dispatchEvent(run: Run, key: string, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  const mapped = toolFor(run, event);
  if (mapped !== undefined && by === "Person") {
    run.seq += 1;
    const reply = await Effect.runPromise(
      run.runtime.command({ kind: "tool", tool: mapped.tool, acting: memberOf(run.org, "person_1" as PersonId), input: mapped.input, idem: `cmd-${run.seq}` as IdemKey }),
    );
    return reply.kind === "done" ? "accepted" : "refused";
  }
  const before = await readState(run, key);
  const applied = await Effect.runPromise(Effect.result(chatHost.apply(before, event, by)));
  if (applied._tag === "Failure") return "refused";
  await inStore(run, chatHost.lens.write(key as InstanceKey, applied.success, undefined));
  return "accepted";
}

export const driver: Driver<Conversation> = {
  async reset() {
    current?.db.close();
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const db = openDatabase(`${scratchDir()}/chat.db`);
    for (const sql of cellSchema) db.run(sql);
    const ref: Extract<CellRef, { kind: "project" }> = { kind: "project", org, project };
    const layer = Layer.mergeAll(
      Layer.succeed(CellStore, db),
      Layer.succeed(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
      Layer.succeed(Clock, { now: Effect.succeed(1_700_000_000_000 as Instant) }),
      Layer.succeed(ProviderInputs, { secrets: {}, endpoints: dummyEndpoints }),
    );
    const runtime = await Effect.runPromise(Effect.provide(serveCell(def, ref, driverPolicy), layer));
    current = { db, org, project, runtime, seq: 0 };
  },
  async dispatch(key, event, by) {
    return dispatchEvent(activeRun(), key, event, by);
  },
  async receive(key, raw, by) {
    const decoded = await Effect.runPromise(Effect.result(chatHost.decodeEvent(raw)));
    if (decoded._tag === "Failure") return "refused";
    return dispatchEvent(activeRun(), key, decoded.success as Event, by);
  },
  async observe(key) {
    return readState(activeRun(), key);
  },
};

export const options: Options<Conversation> = {
  keys: ["chat"],
  walks: 40,
};
