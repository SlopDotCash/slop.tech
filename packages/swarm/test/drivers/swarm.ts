// spec/swarm/index.md, "Story: Give a goal and let it run"; spec/swarm/index.md, "Story: Work in parallel, always"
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
  type CellRef,
  type CellRuntime,
  type Endpoints,
  type IdemKey,
  type Instant,
  type OrgId,
  type Policies,
  type ProjectId,
} from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/swarm.conformance.ts";
import type { Event, Goal } from "../../gen/swarm.ts";
import { swarm, type GoalSnapshot } from "../../src/index.ts";
import { memberOf } from "../session.auth.vibe";

interface Run {
  readonly db: Database;
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly runtime: CellRuntime;
  seq: number;
}

const dummyEndpoints: Endpoints = {
  stripe: "http://127.0.0.1:1",
  boat: "http://127.0.0.1:1",
  artifacts: "http://127.0.0.1:1",
  github: "http://127.0.0.1:1",
  cloudflare: "http://127.0.0.1:1",
  railway: "http://127.0.0.1:1",
  telegram: "http://127.0.0.1:1",
  webpush: "http://127.0.0.1:1",
  appstore: "http://127.0.0.1:1",
  play: "http://127.0.0.1:1",
  runners: "http://127.0.0.1:1",
  devices: "http://127.0.0.1:1",
  harness: "http://127.0.0.1:1",
  oauth: "http://127.0.0.1:1",
  clock: "http://127.0.0.1:1",
  email: "http://127.0.0.1:1",
  llm: "http://127.0.0.1:1",
  turnstile: "http://127.0.0.1:1",
  r2: "http://127.0.0.1:1",
};

const driverPolicy: Policies = {
  lease: { quantumMs: 600_000, renewAtFraction: 0.5, mayWork: () => Effect.succeed(true) },
  permits: {
    buckets: {
      boatStart: [{ limit: 1000, windowMs: 86_400_000 }],
      cloudflare: [{ limit: 1200, windowMs: 300_000 }],
    },
  },
};

const def = cellsOf([swarm]).project;
const goalHost = swarm.hosts[0];

let current: Run | undefined;

function activeRun(): Run {
  if (current === undefined) throw new Error("the driver was not reset");
  return current;
}

function toolFor(run: Run, key: string, event: Event, by: unknown): { readonly tool: string; readonly input: unknown } | undefined {
  if (by !== "Person") return undefined;
  const base = { org: run.org, project: run.project, goal: key };
  switch (event.type) {
    case "retryTask": return { tool: "swarm_retryTask", input: base };
    case "mergeTask": return { tool: "swarm_mergeTask", input: { ...base, which: event.which, unblocks: event.unblocks } };
    case "recordReleasedMerge": return undefined;
    case "dropTask": return { tool: "swarm_dropTask", input: { ...base, which: event.which, unblocks: event.unblocks } };
    case "steerTask": return { tool: "swarm_steerTask", input: { ...base, which: event.which } };
    case "rebase": return { tool: "swarm_rebase", input: base };
    case "stopGoal": return { tool: "swarm_stopGoal", input: base };
    case "setAutoMerge": return { tool: "swarm_setAutoMerge", input: { ...base, allowed: event.allowed } };
    case "addTask":
    case "autoConflictWithMain":
    case "autoMergeTask":
    case "conflictWithMain":
    case "confirmHandoff":
    case "settlePlan":
    case "deferDispatch":
    case "dispatch":
    case "failChecks":
    case "failTask":
    case "finishGoal":
    case "handIn":
    case "passTask":
    case "pauseProject":
    case "planGoal":
    case "projectRuns":
    case "recordChecks":
    case "reopen":
    case "setLimit":
    case "setMirrored":
    case "setSuspended":
      return undefined;
  }
}

async function readState(run: Run, key: string): Promise<Goal> {
  run.seq += 1;
  const reply = await Effect.runPromise(
    run.runtime.command({
      kind: "tool",
      tool: "swarm_readGoal",
      acting: memberOf(run.org),
      input: { org: run.org, project: run.project, goal: key },
      idem: `read-${run.seq}` as IdemKey,
    }),
  );
  if (reply.kind !== "done") throw new Error("swarm_readGoal failed");
  return (reply.value as GoalSnapshot).state;
}

async function dispatchEvent(run: Run, key: string, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  const mapped = toolFor(run, key, event, by);
  if (mapped !== undefined) {
    run.seq += 1;
    const reply = await Effect.runPromise(
      run.runtime.command({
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
  const applied = await Effect.runPromise(Effect.result(goalHost.apply(before, event, by)));
  if (applied._tag === "Failure") return "refused";
  run.db.run(
    "insert into machine (area, key, state, seq) values (?, ?, ?, 1) on conflict (area, key) do update set state = excluded.state, seq = machine.seq + 1",
    "swarm",
    key,
    JSON.stringify(applied.success),
  );
  return "accepted";
}

export const driver: Driver<Goal> = {
  async reset() {
    current?.db.close();
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const db = openDatabase(`${scratchDir()}/swarm.db`);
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
    const decoded = await Effect.runPromise(Effect.result(goalHost.decodeEvent(raw)));
    if (decoded._tag === "Failure") return "refused";
    return dispatchEvent(activeRun(), key, decoded.success as Event, by);
  },
  async observe(key) {
    return readState(activeRun(), key);
  },
};

export const options: Options<Goal> = {
  keys: ["goal-1", "goal-2"],
  walks: 40,
};
