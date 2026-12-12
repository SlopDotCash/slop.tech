// spec/hosting/index.md, "Story: Publish and go back"; spec/hosting/names.md, "Story: Name my app"; spec/hosting/domains.md, "Story: Use a domain I own"
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import { CellStore, cellSchema } from "@vc/kit";
import type { Host, InstanceKey } from "@vc/kit";
import { openDatabase, scratchDir } from "@vc/harness";
import type { Database } from "@vc/harness";
import { hosting } from "../src/index.ts";

type Outcome = "accepted" | "refused";

export interface MachineDriver<S, E> {
  reset(): void;
  dispatch(key: string, event: E, by?: unknown): Promise<Outcome>;
  receive(key: string, raw: unknown, by?: unknown): Promise<Outcome>;
  observe(key: string): Promise<S>;
}

export function machineDriver<S, E extends { readonly type: string }>(module: string, by: string): MachineDriver<S, E> {
  const found = hosting.hosts.find((h) => h.module === module);
  if (found === undefined) throw new Error(`hosting has no machine ${module}`);
  const machine = found as unknown as Host<S, E, unknown, S, void>;
  const fresh = (): Database => {
    const made = openDatabase(`${scratchDir()}/${module}-conformance.db`);
    for (const statement of cellSchema) made.run(statement);
    return made;
  };
  let db = fresh();
  const run = <A, X>(program: Effect.Effect<A, X, CellStore>): Promise<Exit.Exit<A, X>> =>
    Effect.runPromiseExit(Effect.provideService(program, CellStore, db));
  const stepped = async (key: string, event: Effect.Effect<E, unknown>, sender: unknown): Promise<Outcome> => {
    const instance = key as InstanceKey;
    const outcome = await run(
      Effect.gen(function* () {
        const decoded = yield* event;
        const current = yield* machine.lens.load(instance);
        const next = yield* machine.apply(current, decoded, sender ?? by);
        yield* machine.lens.write(instance, next, undefined);
      }),
    );
    return Exit.isSuccess(outcome) ? "accepted" : "refused";
  };
  return {
    reset() {
      db.close();
      db = fresh();
    },
    dispatch: (key, event, sender) => stepped(key, Effect.succeed(event), sender),
    receive: (key, raw, sender) => stepped(key, machine.decodeEvent(raw), sender),
    async observe(key) {
      const outcome = await run(machine.lens.load(key as InstanceKey));
      if (Exit.isFailure(outcome)) throw new Error(`failed to load ${module} state`);
      return outcome.value;
    },
  };
}
