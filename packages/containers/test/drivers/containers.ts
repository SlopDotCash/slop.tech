// spec/containers/index.md, "Story: Start working in seconds"; spec/containers/index.md, "Story: Pay only for seconds that work"; spec/containers/index.md, "Story: Clean up after me"
import { Effect, Stream } from "effect";
import { CellStore, Clock, Courier, ProviderInputs, cellsOf, ids, serveCell, unwiredEndpoints } from "@vc/kit";
import type { Acting, CellRef, CellRuntime, ContainerId, Endpoints, IdemKey, Instant, InstanceKey, OrgId, Policies, ProjectId } from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/containers.conformance.ts";
import type { Container, Event, Role } from "../../gen/containers.ts";
import { containers, containersMachine } from "../../src/index.ts";
import { memberActing, staffActing } from "../helpers.auth.ts";

interface DriverState {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly container: ContainerId;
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

let current: DriverState | undefined;

function active(): DriverState {
  if (current === undefined) throw new Error("containers conformance driver was not reset");
  return current;
}

function readRowState(db: Database, key: string): Container {
  const [row] = db.rows<{ readonly state: string }>("select state from machine where area = 'containers' and key = ?", key);
  if (row === undefined) return containersMachine().initial;
  return JSON.parse(row.state) as Container;
}

function writeRowState(db: Database, key: string, state: Container): void {
  db.run(
    "insert into machine (area, key, state, seq) values ('containers', ?, ?, 1) on conflict (area, key) do update set state = excluded.state, seq = machine.seq + 1",
    key,
    JSON.stringify(state),
  );
}

async function stepDirect(db: Database, key: string, event: Event, by: Role): Promise<"accepted" | "refused"> {
  const machine = containersMachine();
  const before = readRowState(db, key);
  return Effect.runPromise(
    machine.apply(before, event, by).pipe(
      Effect.map((after) => {
        writeRowState(db, key, after);
        return "accepted" as const;
      }),
      Effect.catch(() => Effect.succeed("refused" as const)),
    ),
  );
}

async function runTool(state: DriverState, tool: string, acting: Acting, containerKey: string): Promise<"accepted" | "refused"> {
  const idem: IdemKey = ids.make("IdemKey");
  const reply = await Effect.runPromise(
    state.runtime.command({
      kind: "tool",
      tool,
      acting,
      input: { org: state.org, project: state.project, container: containerKey },
      idem,
    }),
  );
  return reply.kind === "done" ? "accepted" : "refused";
}

export const driver: Driver = {
  async reset() {
    current?.db.close();
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const container = ids.make("ContainerId");
    const ref: CellRef = { kind: "container", org, project, container };
    const db = openDatabase(`${scratchDir()}/containers.db`);
    const defs = cellsOf([containers]);
    const clockNow = 1_700_000_000_000;
    const runtime = await Effect.runPromise(
      serveCell(defs.container, ref, driverPolicy).pipe(
        Effect.provideService(CellStore, db),
        Effect.provideService(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
        Effect.provideService(Clock, { now: Effect.sync(() => clockNow as Instant) }),
        Effect.provideService(ProviderInputs, { secrets: {}, endpoints: dummyEndpoints }),
      ),
    );
    db.run(
      "insert into lease (id, holder, until, epoch) values ('lse_driver', 'org', ?, 1) on conflict (id) do update set until = excluded.until",
      Number.MAX_SAFE_INTEGER,
    );
    current = { org, project, container, ref, db, runtime, viewer: staffActing() };
  },

  async dispatch(key, event, by) {
    const state = active();
    const role = (by ?? "Owner") as Role;
    const acting = memberActing(state.org, role);
    if (event.type === "hibernate") return runTool(state, "containers_hibernate", acting, key);
    if (event.type === "wake") return runTool(state, "containers_wake", acting, key);
    if (event.type === "destroy") return runTool(state, "containers_destroy", acting, key);
    if (event.type === "saveSnapshot" && (role === "Owner" || role === "Admin" || role === "Developer")) {
      return runTool(state, "containers_saveSnapshot", acting, key);
    }
    return stepDirect(state.db, key, event, role);
  },

  async observe(key): Promise<Container> {
    const state = active();
    const frames = await Effect.runPromise(
      state.runtime.watch("containers", key as InstanceKey, state.viewer).pipe(
        Stream.take(1),
        Stream.runCollect,
      ),
    );
    const first = frames[0];
    if (first === undefined) throw new Error("expected frame from containers watch");
    return first.state as Container;
  },

  async receive(key, raw, by) {
    const decoded = await Effect.runPromise(
      containersMachine().decodeEvent(raw).pipe(
        Effect.map((ev) => ({ ok: true as const, ev })),
        Effect.catch(() => Effect.succeed({ ok: false as const })),
      ),
    );
    if (!decoded.ok) return "refused";
    return driver.dispatch(key, decoded.ev, by);
  },
};

export const options: Options = {
  keys: ["box-1", "box-2"],
  walks: 25,
  steps: 40,
};
