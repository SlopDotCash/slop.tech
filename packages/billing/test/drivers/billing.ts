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
  type CellRuntime,
  type Instant,
  type InstanceKey,
  type Policies,
  type SqlDriver,
} from "@vc/kit";
import type { Driver, Options } from "../../gen/billing.conformance.ts";
import type { Account, Event, Party } from "../../gen/billing.ts";
import { billing, billingHost, initial, senderOf } from "../../src/billing.vibe";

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

let sql = makeSql();
const states = new Map<string, Account>();
let runtime: CellRuntime | undefined = undefined;

async function boot() {
  sql.close();
  sql = makeSql();
  states.clear();
  const person = ids.make("PersonId");
  const def = cellsOf([billing]).person;
  runtime = await Effect.runPromise(
    serveCell(def, { kind: "person", person }, policy).pipe(
      Effect.provideService(CellStore, sql.store),
      Effect.provideService(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
      Effect.provideService(Clock, { now: Effect.succeed(1_765_000_000_000 as Instant) }),
      Effect.provideService(ProviderInputs, { secrets: {}, endpoints: unwiredEndpoints }),
    ),
  );
}

async function runEvent(key: string, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  if (runtime === undefined) await boot();
  const current = states.get(key) ?? initial;
  const party = (typeof by === "string" ? by : "Platform") as Party;
  const stepped = await Effect.runPromise(
    Effect.result(billingHost.apply(current, event, senderOf(party))),
  );
  if (stepped._tag === "Failure") return "refused";
  states.set(key, stepped.success);
  await Effect.runPromise(
    billingHost.lens.write(key as InstanceKey, stepped.success, undefined).pipe(
      Effect.provideService(CellStore, sql.store),
    ),
  );
  return "accepted";
}

export const driver: Driver<Account> = {
  reset: () => boot(),
  dispatch: (key, event, by) => runEvent(key, event, by),
  observe: async (key) => {
    if (runtime === undefined) await boot();
    return Effect.runPromise(
      billingHost.lens.load(key as InstanceKey).pipe(Effect.provideService(CellStore, sql.store)),
    );
  },
  receive: async (key, raw, by) => {
    const decoded = await Effect.runPromise(Effect.result(billingHost.decodeEvent(raw)));
    if (decoded._tag === "Failure") return "refused";
    return runEvent(key, decoded.success, by);
  },
};

export const options: Options<Account> = {
  keys: ["a1", "a2"],
  walks: 20,
  steps: 30,
};
