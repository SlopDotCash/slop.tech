// spec/containers/pool.md, "Story: Start the next thread on a warm spare"; spec/containers/pool.md, "Story: Let an unused spare sleep"
import { Effect, Stream } from "effect";
import { CellStore, Clock, Courier, ProviderInputs, cellsOf, ids, serveCell, unwiredEndpoints } from "@vc/kit";
import type { Acting, CellRef, CellRuntime, Endpoints, Instant, InstanceKey, OrgId, Policies, ProjectId } from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/containers__pool.conformance.ts";
import type { Event as PoolEvent, Pool } from "../../gen/containers__pool.ts";
import { containers, poolMachine } from "../../src/index.ts";
import { staffActing } from "../helpers.auth.ts";

interface PoolDriverState {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly ref: CellRef;
  readonly db: Database;
  readonly runtime: CellRuntime;
  readonly viewer: Acting;
}

const driverPolicy: Policies = {
  lease: { quantumMs: 600_000, renewAtFraction: 0.5, mayWork: () => Effect.succeed(true) },
  permits: { buckets: { boatStart: [{ limit: 1_000, windowMs: 86_400_000 }], cloudflare: [{ limit: 1_200, windowMs: 300_000 }] } },
};

const dummyEndpoints = Object.fromEntries(
  Object.keys(unwiredEndpoints).map((name) => [name, `http://127.0.0.1:0/${name}`]),
) as unknown as Endpoints;

let current: PoolDriverState | undefined;

function active(): PoolDriverState {
  if (current === undefined) throw new Error("containers__pool conformance driver was not reset");
  return current;
}

function readPoolState(db: Database, key: string): Pool {
  const [row] = db.rows<{ readonly state: string }>("select state from machine where area = 'containers__pool' and key = ?", key);
  if (row === undefined) return poolMachine().initial;
  return JSON.parse(row.state) as Pool;
}

function writePoolState(db: Database, key: string, state: Pool): void {
  db.run(
    "insert into machine (area, key, state, seq) values ('containers__pool', ?, ?, 1) on conflict (area, key) do update set state = excluded.state, seq = machine.seq + 1",
    key,
    JSON.stringify(state),
  );
}

async function stepPoolDirect(db: Database, key: string, event: PoolEvent): Promise<"accepted" | "refused"> {
  const machine = poolMachine();
  const before = readPoolState(db, key);
  return Effect.runPromise(
    machine.apply(before, event, undefined).pipe(
      Effect.map((after) => {
        writePoolState(db, key, after);
        return "accepted" as const;
      }),
      Effect.catch(() => Effect.succeed("refused" as const)),
    ),
  );
}

export const driver: Driver = {
  async reset() {
    current?.db.close();
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const ref: CellRef = { kind: "project", org, project };
    const db = openDatabase(`${scratchDir()}/containers-pool.db`);
    const defs = cellsOf([containers]);
    const clockNow = 1_700_000_000_000;
    const runtime = await Effect.runPromise(
      serveCell(defs.project, ref, driverPolicy).pipe(
        Effect.provideService(CellStore, db),
        Effect.provideService(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
        Effect.provideService(Clock, { now: Effect.sync(() => clockNow as Instant) }),
        Effect.provideService(ProviderInputs, { secrets: {}, endpoints: dummyEndpoints }),
      ),
    );
    current = { org, project, ref, db, runtime, viewer: staffActing() };
  },

  async dispatch(key, event) {
    const state = active();
    return stepPoolDirect(state.db, key, event);
  },

  async observe(key): Promise<Pool> {
    const state = active();
    const frames = await Effect.runPromise(
      state.runtime.watch("containers__pool", key as InstanceKey, state.viewer).pipe(
        Stream.take(1),
        Stream.runCollect,
      ),
    );
    const first = frames[0];
    if (first === undefined) throw new Error("expected frame from containers__pool watch");
    return first.state as Pool;
  },

  async receive(key, raw) {
    const decoded = await Effect.runPromise(
      poolMachine().decodeEvent(raw).pipe(
        Effect.map((ev) => ({ ok: true as const, ev })),
        Effect.catch(() => Effect.succeed({ ok: false as const })),
      ),
    );
    if (!decoded.ok) return "refused";
    return driver.dispatch(key, decoded.ev);
  },
};

export const options: Options = {
  keys: ["proj-a", "proj-b"],
  walks: 25,
  steps: 40,
};
