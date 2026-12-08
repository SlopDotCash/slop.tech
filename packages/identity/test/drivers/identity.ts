import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { Effect } from "effect";
import {
  CellStore,
  Clock,
  Courier,
  ProviderInputs,
  cellsOf,
  ids,
  serveCell,
  unwiredEndpoints,
  type Instant,
  type InstanceKey,
  type Policies,
  type SqlDriver,
} from "@vc/kit";
import type { Driver, Options } from "../../gen/identity.conformance.ts";
import type { Event, Org, Role } from "../../gen/identity.ts";
import { identity, identityHost, initial } from "../../src/identity.vibe";
import { senderOf } from "../../src/sender.auth.ts";

const policy: Policies = {
  lease: { quantumMs: 60_000, renewAtFraction: 0.5, mayWork: () => Effect.succeed(true) },
  permits: { buckets: { boatStart: [{ limit: 100, windowMs: 60_000 }], cloudflare: [{ limit: 100, windowMs: 60_000 }] } },
};

function makeSql(): { readonly store: SqlDriver; readonly close: () => void } {
  const db = new DatabaseSync(":memory:");
  const toVal = (v: unknown): SQLInputValue => (v === null || v === undefined ? null : typeof v === "string" || typeof v === "number" || v instanceof Uint8Array ? v : JSON.stringify(v));
  const store: SqlDriver = {
    rows: <R>(sql: string, ...binds: ReadonlyArray<unknown>) => db.prepare(sql).all(...binds.map(toVal)) as unknown as ReadonlyArray<R>,
    run: (sql: string, ...binds: ReadonlyArray<unknown>) => {
      db.prepare(sql).run(...binds.map(toVal));
    },
    transaction: <A>(body: () => A) => {
      db.exec("BEGIN");
      try {
        const out = body();
        db.exec("COMMIT");
        return out;
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
    setAlarm: () => undefined,
  };
  return { store, close: () => db.close() };
}

const teams = new Map<string, { readonly store: SqlDriver; readonly close: () => void }>();
const states = new Map<string, Org>();

async function teamOf(key: string): Promise<SqlDriver> {
  const held = teams.get(key);
  if (held !== undefined) return held.store;
  const sql = makeSql();
  teams.set(key, sql);
  const def = cellsOf([identity]).org;
  await Effect.runPromise(
    serveCell(def, { kind: "org", org: ids.make("OrgId") }, policy).pipe(
      Effect.provideService(CellStore, sql.store),
      Effect.provideService(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
      Effect.provideService(Clock, { now: Effect.succeed(1_765_000_000_000 as Instant) }),
      Effect.provideService(ProviderInputs, { secrets: {}, endpoints: unwiredEndpoints }),
    ),
  );
  return sql.store;
}

function reset() {
  for (const sql of teams.values()) sql.close();
  teams.clear();
  states.clear();
}

async function runEvent(key: string, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  const store = await teamOf(key);
  const current = states.get(key) ?? initial;
  const role = (typeof by === "string" ? by : "Owner") as Role;
  const stepped = await Effect.runPromise(
    Effect.result(identityHost.apply(current, event, senderOf(role))),
  );
  if (stepped._tag === "Failure") return "refused";
  states.set(key, stepped.success);
  await Effect.runPromise(
    identityHost.lens.write(key as InstanceKey, stepped.success, undefined).pipe(
      Effect.provideService(CellStore, store),
    ),
  );
  return "accepted";
}

export const driver: Driver<Org> = {
  reset,
  dispatch: (key, event, by) => runEvent(key, event, by),
  observe: async (key) => {
    const store = await teamOf(key);
    return Effect.runPromise(
      identityHost.lens.load(key as InstanceKey).pipe(Effect.provideService(CellStore, store)),
    );
  },
  receive: async (key, raw, by) => {
    const decoded = await Effect.runPromise(Effect.result(identityHost.decodeEvent(raw)));
    if (decoded._tag === "Failure") return "refused";
    return runEvent(key, decoded.success, by);
  },
};

export const options: Options<Org> = {
  keys: ["org-a", "org-b"],
  walks: 20,
  steps: 30,
};
