// spec/checks/index.md, "Story: Check every change"; spec/checks/index.md, "Story: Stop paying for stale runs"
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { CellStore, cellSchema } from "@vc/kit";
import type { Host, InstanceKey } from "@vc/kit";
import { openDatabase, scratchDir } from "@vc/harness";
import type { Database } from "@vc/harness";
import { checks } from "../../src/index.ts";
import type { Event as ChecksEvent, CheckRun as Run } from "../../gen/checks.ts";
import type { Driver, Options } from "../../gen/checks.conformance.ts";

const checksHost = checks.hosts[0] as unknown as Host<Run, ChecksEvent, unknown, Run, void>;

function initDb(): Database {
  const db = openDatabase(`${scratchDir()}/checks-conformance.db`);
  for (const statement of cellSchema) db.run(statement);
  return db;
}

let db: Database = initDb();

function runWithStore<A, E>(program: Effect.Effect<A, E, CellStore>): Promise<Exit.Exit<A, E>> {
  return Effect.runPromiseExit(Effect.provideService(program, CellStore, db));
}

export const driver: Driver = {
  reset() {
    db.close();
    db = initDb();
  },
  async dispatch(key, event, by) {
    const instanceKey = key as InstanceKey;
    const outcome = await runWithStore(
      Effect.gen(function* () {
        const current = yield* checksHost.lens.load(instanceKey);
        const next = yield* checksHost.apply(current, event, by);
        yield* checksHost.lens.write(instanceKey, next, undefined);
      }),
    );
    return Exit.isSuccess(outcome) ? "accepted" : "refused";
  },
  async receive(key, raw, by) {
    const instanceKey = key as InstanceKey;
    const outcome = await runWithStore(
      Effect.gen(function* () {
        const decoded = yield* checksHost.decodeEvent(raw);
        const current = yield* checksHost.lens.load(instanceKey);
        const next = yield* checksHost.apply(current, decoded, by);
        yield* checksHost.lens.write(instanceKey, next, undefined);
      }),
    );
    return Exit.isSuccess(outcome) ? "accepted" : "refused";
  },
  async observe(key) {
    const outcome = await runWithStore(checksHost.lens.load(key as InstanceKey));
    if (Exit.isFailure(outcome)) throw new Error("failed to load checks state");
    return outcome.value;
  },
};

export const options: Options = {
  keys: ["run-a", "run-b"],
  walks: 40,
  steps: 25,
};
