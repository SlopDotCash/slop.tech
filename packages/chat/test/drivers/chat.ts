// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"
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
  type OrgId,
  type Policies,
  type ProjectId,
  type ThreadId,
} from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/chat.conformance.ts";
import type { Event, Thread } from "../../gen/chat.ts";
import { chat, type ThreadSnapshot } from "../../src/index.ts";
import { memberOf } from "../session.auth.vibe";

interface LiveCell {
  readonly db: Database;
  readonly runtime: CellRuntime;
}

interface Run {
  readonly dir: string;
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly cells: Map<string, LiveCell>;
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

const def = cellsOf([chat]).thread;
const chatHost = chat.hosts[0];

let current: Run | undefined;

function activeRun(): Run {
  if (current === undefined) throw new Error("the driver was not reset");
  return current;
}

async function cellFor(run: Run, key: string): Promise<LiveCell> {
  const existing = run.cells.get(key);
  if (existing !== undefined) return existing;
  const db = openDatabase(`${run.dir}/${key}.db`);
  for (const sql of cellSchema) db.run(sql);
  const ref: Extract<CellRef, { kind: "thread" }> = {
    kind: "thread",
    org: run.org,
    project: run.project,
    thread: key as ThreadId,
  };
  const layer = Layer.mergeAll(
    Layer.succeed(CellStore, db),
    Layer.succeed(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
    Layer.succeed(Clock, { now: Effect.succeed(1_700_000_000_000 as Instant) }),
    Layer.succeed(ProviderInputs, { secrets: {}, endpoints: dummyEndpoints }),
  );
  const runtime = await Effect.runPromise(Effect.provide(serveCell(def, ref, driverPolicy), layer));
  const live = { db, runtime };
  run.cells.set(key, live);
  return live;
}

function toolFor(run: Run, key: string, event: Event, by: unknown): { readonly tool: string; readonly input: unknown } | undefined {
  if (by !== "Person") return undefined;
  const base = { org: run.org, project: run.project, thread: key };
  switch (event.type) {
    case "setMode": return { tool: "chat_setMode", input: { ...base, mode: event.m } };
    case "startThread": return { tool: "chat_startThread", input: base };
    case "steer": return { tool: "chat_steer", input: base };
    case "discard": return { tool: "chat_discard", input: base };
    case "stopAgent": return { tool: "chat_stopAgent", input: base };
    case "stopSubagent": return { tool: "chat_stopSubagent", input: base };
    case "stopCommand": return { tool: "chat_stopCommand", input: base };
    case "answer": return { tool: "chat_answer", input: base };
    case "continueThread": return { tool: "chat_continueThread", input: base };
    case "setAutoMerge": return { tool: "chat_setAutoMerge", input: { ...base, allowed: event.allowed } };
    case "mergeThread": return { tool: "chat_mergeThread", input: base };
    case "mergeReady": return { tool: "chat_mergeReady", input: base };
    case "rebase": return { tool: "chat_rebase", input: base };
    case "stopGoal": return { tool: "chat_stopGoal", input: base };
    case "addToGoal": return { tool: "chat_addToGoal", input: base };
    case "addAgent":
    case "ask":
    case "autoConflictWithMain":
    case "autoMergeThread":
    case "chatStartThread":
    case "conflictWithMain":
    case "finishGoal":
    case "halt":
    case "handIn":
    case "loseStarter":
    case "recordChecks":
    case "reopen":
    case "runCommand":
    case "setMirrored":
    case "setPaused":
    case "setRoom":
    case "spawnSubagent":
    case "startGoal":
      return undefined;
  }
}

async function readState(run: Run, key: string): Promise<Thread> {
  const { runtime } = await cellFor(run, key);
  run.seq += 1;
  const reply = await Effect.runPromise(
    runtime.command({
      kind: "tool",
      tool: "chat_readThread",
      acting: memberOf(run.org),
      input: { org: run.org, project: run.project, thread: key },
      idem: `read-${run.seq}` as IdemKey,
    }),
  );
  if (reply.kind !== "done") throw new Error("chat_readThread failed");
  return (reply.value as ThreadSnapshot).state;
}

async function dispatchEvent(run: Run, key: string, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  const live = await cellFor(run, key);
  const mapped = toolFor(run, key, event, by);
  if (mapped !== undefined) {
    run.seq += 1;
    const reply = await Effect.runPromise(
      live.runtime.command({
        kind: "tool",
        tool: mapped.tool,
        acting: memberOf(run.org),
        input: mapped.input,
        idem: `cmd-${run.seq}` as IdemKey,
      }),
    );
    return reply.kind === "done" ? "accepted" : "refused";
  }
  const before = await readState(run, key);
  const applied = await Effect.runPromise(
    Effect.result(chatHost.apply(before, event, by)),
  );
  if (applied._tag === "Failure") return "refused";
  live.db.run(
    "insert into machine (area, key, state, seq) values (?, ?, ?, 1) on conflict (area, key) do update set state = excluded.state, seq = machine.seq + 1",
    "chat",
    key,
    JSON.stringify(applied.success),
  );
  return "accepted";
}

export const driver: Driver<Thread> = {
  reset() {
    if (current !== undefined) {
      for (const live of current.cells.values()) live.db.close();
    }
    current = {
      dir: scratchDir(),
      org: ids.make("OrgId"),
      project: ids.make("ProjectId"),
      cells: new Map(),
      seq: 0,
    };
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

export const options: Options<Thread> = {
  keys: ["thr-1", "thr-2"],
  walks: 40,
};
