// spec/projects/index.md, "Story: Start a project from a prompt"; spec/projects/index.md, "Story: Keep my work mine"
import { Effect, Stream } from "effect";
import { CellStore, Clock, Courier, ProviderInputs, cellsOf, ids, serveCell } from "@vc/kit";
import type { Acting, CellRef, CellRuntime, Endpoints, IdemKey, Instant, InstanceKey, OrgId, Policies, ProjectId } from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/projects.conformance.ts";
import type { Actor, Event, Project } from "../../gen/projects.ts";
import { projects, projectsMachine } from "../../src/index.ts";
import { memberActing, outsiderActing, staffActing } from "../helpers.auth.ts";

interface DriverState {
  readonly org: OrgId;
  readonly keys: Map<string, ProjectId>;
  readonly db: Database;
  readonly runtime: CellRuntime;
  readonly viewer: Acting;
}

const driverPolicy: Policies = {
  lease: { quantumMs: 600_000, renewAtFraction: 0.5, mayWork: () => Effect.succeed(true) },
  permits: { buckets: { boatStart: [{ limit: 1_000, windowMs: 86_400_000 }], cloudflare: [{ limit: 1_200, windowMs: 300_000 }] } },
};

const dummyEndpoints = Object.fromEntries(
  [
    "stripe", "boat", "artifacts", "github", "cloudflare", "railway", "telegram",
    "webpush", "appstore", "play", "runners", "devices", "harness", "oauth",
    "clock", "email", "llm", "turnstile", "r2",
  ].map((name) => [name, `http://127.0.0.1:0/${name}`]),
) as unknown as Endpoints;

let current: DriverState | undefined;

function active(): DriverState {
  if (current === undefined) throw new Error("projects conformance driver was not reset");
  return current;
}

function keyOf(state: DriverState, key: string): ProjectId {
  const held = state.keys.get(key);
  if (held !== undefined) return held;
  const project = ids.make("ProjectId");
  state.keys.set(key, project);
  return project;
}

function readRowState(db: Database, key: string): Project {
  const [row] = db.rows<{ readonly state: string }>("select state from machine where area = 'projects' and key = ?", key);
  if (row === undefined) return projectsMachine().initial;
  return JSON.parse(row.state) as Project;
}

function writeRowState(db: Database, key: string, state: Project): void {
  db.run(
    "insert into machine (area, key, state, seq) values ('projects', ?, ?, 1) on conflict (area, key) do update set state = excluded.state, seq = machine.seq + 1",
    key,
    JSON.stringify(state),
  );
}

async function stepDirect(db: Database, key: string, event: Event, by: Actor): Promise<"accepted" | "refused"> {
  const machine = projectsMachine();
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

function actingForActor(org: OrgId, actor: Actor): Acting | undefined {
  if (actor === "Owner" || actor === "Admin" || actor === "Developer" || actor === "Billing" || actor === "Reviewer") {
    return memberActing(org, actor);
  }
  if (actor === "Outsider") return outsiderActing();
  return undefined;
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
    const project = ids.make("ProjectId");
    const ref: CellRef = { kind: "project", org, project };
    const db = openDatabase(`${scratchDir()}/projects.db`);
    const defs = cellsOf([projects]);
    const clockNow = 1_700_000_000_000;
    const runtime = await Effect.runPromise(
      serveCell(defs.project, ref, driverPolicy).pipe(
        Effect.provideService(CellStore, db),
        Effect.provideService(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
        Effect.provideService(Clock, { now: Effect.sync(() => clockNow as Instant) }),
        Effect.provideService(ProviderInputs, { secrets: {}, endpoints: dummyEndpoints }),
      ),
    );
    current = { org, keys: new Map(), db, runtime, viewer: staffActing() };
  },

  async dispatch(rawKey, event, by) {
    const state = active();
    const key = keyOf(state, rawKey);
    const actor = (by ?? "Developer") as Actor;
    const acting = actingForActor(state.org, actor);

    if (acting !== undefined) {
      if (event.type === "create") {
        return runTool(state, "projects_create", acting, { org: state.org, project: key, origin: event.origin });
      }
      if (event.type === "rename") {
        return runTool(state, "projects_rename", acting, { org: state.org, project: key, newName: event.newName });
      }
      if (event.type === "cloneRepository") {
        return runTool(state, "projects_cloneRepository", acting, { org: state.org, project: key });
      }
      if (event.type === "startMirror") {
        return runTool(state, "projects_startMirror", acting, { org: state.org, project: key, target: event.target });
      }
      if (event.type === "stopMirror") {
        return runTool(state, "projects_stopMirror", acting, { org: state.org, project: key });
      }
      if (event.type === "exportProject") {
        return runTool(state, "projects_exportProject", acting, { org: state.org, project: key });
      }
      if (event.type === "restore") {
        return runTool(state, "projects_restore", acting, { org: state.org, project: key });
      }
    }
    return stepDirect(state.db, key, event, actor);
  },

  async observe(rawKey): Promise<Project> {
    const state = active();
    const key = keyOf(state, rawKey);
    const frames = await Effect.runPromise(
      state.runtime.watch("projects", key as unknown as InstanceKey, state.viewer).pipe(
        Stream.take(1),
        Stream.runCollect,
      ),
    );
    const first = frames[0];
    if (first === undefined) throw new Error("expected frame from projects watch");
    return first.state as Project;
  },

  async receive(key, raw, by) {
    const decoded = await Effect.runPromise(
      projectsMachine().decodeEvent(raw).pipe(
        Effect.map((ev) => ({ ok: true as const, ev })),
        Effect.catch(() => Effect.succeed({ ok: false as const })),
      ),
    );
    if (!decoded.ok) return "refused";
    return driver.dispatch(key, decoded.ev, by);
  },
};

export const options: Options = {
  keys: ["proj-1", "proj-2"],
  walks: 25,
  steps: 40,
};
