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
  type CellRuntime,
  type Endpoints,
  type Instant,
  type InstanceKey,
  type Policies,
  type SqlDriver,
} from "@vc/kit";
import type { Driver, Options } from "../../gen/identity.conformance.ts";
import type { Event, Org, Role } from "../../gen/identity.ts";
import { identity, identityHost, initial } from "../../src/identity.vibe";
import { senderOf } from "../../src/sender.auth.ts";

const unwired: Endpoints = {
  stripe: "", boat: "", artifacts: "", github: "", cloudflare: "", railway: "", telegram: "", webpush: "",
  appstore: "", play: "", runners: "", devices: "", harness: "", oauth: "", clock: "",
  email: "", llm: "", turnstile: "", r2: "",
};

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
const states = new Map<string, Org>();
let runtime: CellRuntime | undefined = undefined;

async function boot() {
  sql.close();
  sql = makeSql();
  states.clear();
  const org = ids.make("OrgId");
  const def = cellsOf([identity]).org;
  runtime = await Effect.runPromise(
    serveCell(def, { kind: "org", org }, policy).pipe(
      Effect.provideService(CellStore, sql.store),
      Effect.provideService(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
      Effect.provideService(Clock, { now: Effect.succeed(1_765_000_000_000 as Instant) }),
      Effect.provideService(ProviderInputs, { secrets: {}, endpoints: unwired }),
    ),
  );
}

async function runEvent(key: string, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  if (runtime === undefined) await boot();
  const current = states.get(key) ?? initial;
  const role = (typeof by === "string" ? by : "Owner") as Role;
  const stepped = await Effect.runPromise(
    Effect.result(identityHost.apply(current, event, senderOf(role))),
  );
  if (stepped._tag === "Failure") return "refused";
  states.set(key, stepped.success);
  await Effect.runPromise(
    identityHost.lens.write(key as InstanceKey, stepped.success, undefined).pipe(
      Effect.provideService(CellStore, sql.store),
    ),
  );
  return "accepted";
}

export const driver: Driver<Org> = {
  reset: () => boot(),
  dispatch: (key, event, by) => runEvent(key, event, by),
  observe: async (key) => {
    if (runtime === undefined) await boot();
    return Effect.runPromise(
      identityHost.lens.load(key as InstanceKey).pipe(Effect.provideService(CellStore, sql.store)),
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
  walks: 80,
  steps: 30,
};
