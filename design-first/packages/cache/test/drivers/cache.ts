// spec/cache/index.md, "Story: Never install twice"; spec/cache/index.md, "Story: Keep my cache mine"; spec/cache/index.md, "Story: Forget what nobody uses"
import { Effect, Stream } from "effect";
import { CellStore, Clock, Courier, ProviderInputs, cellsOf, ids, serveCell, unwiredEndpoints } from "@vc/kit";
import type { Acting, CellRef, CellRuntime, Endpoints, IdemKey, Instant, InstanceKey, OrgId, Policies } from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/cache.conformance.ts";
import type { Actor, Entry, Event } from "../../gen/cache.ts";
import { cache, cacheMachine } from "../../src/index.ts";
import { platformActing, runActing, staffActing } from "../helpers.auth.ts";

interface DriverState {
  readonly org: OrgId;
  readonly otherOrg: OrgId;
  readonly ref: CellRef;
  readonly db: Database;
  readonly runtime: CellRuntime;
  readonly viewer: Acting;
  now: number;
}

const driverPolicy: Policies = {
  lease: { quantumMs: 600_000, renewAtFraction: 0.5, mayWork: () => Effect.succeed(true) },
  permits: { buckets: { boatStart: [{ limit: 1_000, windowMs: 86_400_000 }], cloudflare: [{ limit: 1_200, windowMs: 300_000 }] } },
};

const dummyEndpoints = Object.fromEntries(
  Object.keys(unwiredEndpoints).map((name) => [name, `http://127.0.0.1:0/${name}`]),
) as unknown as Endpoints;

let current: DriverState | undefined;

function active(): DriverState {
  if (current === undefined) throw new Error("cache conformance driver was not reset");
  return current;
}

function readRowState(db: Database, key: string): Entry {
  const [row] = db.rows<{ readonly state: string }>("select state from machine where area = 'cache' and key = ?", key);
  if (row === undefined) return cacheMachine().initial;
  return JSON.parse(row.state) as Entry;
}

function writeRowState(db: Database, key: string, state: Entry): void {
  db.run(
    "insert into machine (area, key, state, seq) values ('cache', ?, ?, 1) on conflict (area, key) do update set state = excluded.state, seq = machine.seq + 1",
    key,
    JSON.stringify(state),
  );
}

async function stepDirect(db: Database, key: string, event: Event, by: Actor): Promise<"accepted" | "refused"> {
  const machine = cacheMachine();
  const before = readRowState(db, key);
  const outcome = await Effect.runPromise(
    machine.apply(before, event, by).pipe(
      Effect.map((after) => {
        writeRowState(db, key, after);
        return "accepted" as const;
      }),
      Effect.catch(() => Effect.succeed("refused" as const)),
    ),
  );
  return outcome;
}

async function runTool(state: DriverState, tool: string, acting: Acting, input: unknown): Promise<"accepted" | "refused"> {
  const idem: IdemKey = ids.make("IdemKey");
  const reply = await Effect.runPromise(
    state.runtime.command({ kind: "tool", tool, acting, input, idem }),
  );
  return reply.kind === "done" ? "accepted" : "refused";
}

export const driver: Driver = {
  async reset() {
    current?.db.close();
    const org = ids.make("OrgId");
    const otherOrg = ids.make("OrgId");
    const ref: CellRef = { kind: "cache", scope: org };
    const db = openDatabase(`${scratchDir()}/cache.db`);
    const defs = cellsOf([cache]);
    let clockNow = 1_700_000_000_000;
    const runtime = await Effect.runPromise(
      serveCell(defs.cache, ref, driverPolicy).pipe(
        Effect.provideService(CellStore, db),
        Effect.provideService(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
        Effect.provideService(Clock, { now: Effect.sync(() => clockNow as Instant) }),
        Effect.provideService(ProviderInputs, { secrets: {}, endpoints: dummyEndpoints }),
      ),
    );
    current = {
      org,
      otherOrg,
      ref,
      db,
      runtime,
      viewer: staffActing(),
      get now() {
        return clockNow;
      },
      set now(v: number) {
        clockNow = v;
      },
    };
  },

  async dispatch(key, event, by) {
    const state = active();
    const actor = (by ?? "Run") as Actor;
    const project = ids.make("ProjectId");
    const container = ids.make("ContainerId");

    if (event.type === "store" && (actor === "Run" || actor === "TrustedRun")) {
      return runTool(state, "cache_store", runActing(state.org, project, container, actor === "TrustedRun"), {
        scope: state.org,
        key,
        kind: event.kind,
        recorded: event.recorded,
        digest: event.digest,
        bytes: event.bytes,
      });
    }
    if (event.type === "storeShared" && actor === "Platform") {
      return runTool(state, "cache_store", platformActing(), {
        scope: state.org,
        key,
        kind: event.kind,
        recorded: event.recorded,
        digest: event.digest,
        bytes: event.bytes,
      });
    }
    if (event.type === "hit" && actor === "Run") {
      return runTool(state, "cache_hit", runActing(state.org, project, container, false), {
        scope: state.org,
        key,
      });
    }
    if (event.type === "hitShared" && actor === "Outsider") {
      return runTool(state, "cache_hit", runActing(state.otherOrg, project, container, false), {
        scope: state.org,
        key,
      });
    }
    if (event.type === "hitTrusted" && actor === "TrustedRun") {
      return runTool(state, "cache_hitTrusted", runActing(state.org, project, container, true), {
        scope: state.org,
        key,
      });
    }
    return stepDirect(state.db, key, event, actor);
  },

  async observe(key): Promise<Entry> {
    const state = active();
    const frames = await Effect.runPromise(
      state.runtime.watch("cache", key as InstanceKey, state.viewer).pipe(
        Stream.take(1),
        Stream.runCollect,
      ),
    );
    const first = frames[0];
    if (first === undefined) throw new Error("expected frame from cache watch");
    return first.state as Entry;
  },

  async receive(key, raw, by) {
    const decoded = await Effect.runPromise(
      cacheMachine().decodeEvent(raw).pipe(
        Effect.map((ev) => ({ ok: true as const, ev })),
        Effect.catch(() => Effect.succeed({ ok: false as const })),
      ),
    );
    if (!decoded.ok) return "refused";
    return driver.dispatch(key, decoded.ev, by);
  },
};

export const options: Options = {
  keys: ["entry-a", "entry-b"],
  walks: 25,
  steps: 40,
};
