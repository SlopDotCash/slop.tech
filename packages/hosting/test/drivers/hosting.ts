// spec/hosting/index.md, "Story: Preview every change"; spec/hosting/index.md, "Story: Ship to production safely"
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { CellStore, cellSchema } from "@vc/kit";
import type { Host, InstanceKey } from "@vc/kit";
import { openDatabase, scratchDir } from "@vc/harness";
import type { Database } from "@vc/harness";
import { hosting } from "../../src/index.ts";
import type { App, Event as HostingEvent, Role } from "../../gen/hosting.ts";
import type { Driver, Options } from "../../gen/hosting.conformance.ts";

const hostingHost = hosting.hosts[0] as unknown as Host<App, HostingEvent, Role, App, void>;

function initDb(): Database {
  const db = openDatabase(`${scratchDir()}/hosting-conformance.db`);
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
    const sender = (by ?? "Owner") as Role;
    const outcome = await runWithStore(
      Effect.gen(function* () {
        const current = yield* hostingHost.lens.load(instanceKey);
        const next = yield* hostingHost.apply(current, event, sender);
        yield* hostingHost.lens.write(instanceKey, next, undefined);
      }),
    );
    return Exit.isSuccess(outcome) ? "accepted" : "refused";
  },
  async receive(key, raw, by) {
    const instanceKey = key as InstanceKey;
    const sender = (by ?? "Owner") as Role;
    const outcome = await runWithStore(
      Effect.gen(function* () {
        const decoded = yield* hostingHost.decodeEvent(raw);
        const current = yield* hostingHost.lens.load(instanceKey);
        const next = yield* hostingHost.apply(current, decoded, sender);
        yield* hostingHost.lens.write(instanceKey, next, undefined);
      }),
    );
    return Exit.isSuccess(outcome) ? "accepted" : "refused";
  },
  async observe(key) {
    const outcome = await runWithStore(hostingHost.lens.load(key as InstanceKey));
    if (Exit.isFailure(outcome)) throw new Error("failed to load hosting state");
    return outcome.value;
  },
};

export const options: Options = {
  keys: ["app-a", "app-b"],
  walks: 200,
  steps: 30,
};
