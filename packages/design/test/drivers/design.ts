// spec/design/index.md, "Story: Change the design and its stories together"; spec/design/index.md, "Story: Edit the design by hand"; spec/design/index.md, "Story: Delete an element and its story follows"; spec/design/index.md, "Story: Write a story by hand"; spec/design/index.md, "Story: Comment on an element"; spec/design/index.md, "Story: Undo, redo and restore"; spec/design/index.md, "Story: Start a copy of a design"
import { Effect, Layer } from "effect";
import {
  CellStore,
  Clock,
  Courier,
  ProviderInputs,
  cellSchema,
  cellsOf,
  ids,
  serveCell,
  unwiredEndpoints,
  type Acting,
  type CellRef,
  type CellRuntime,
  type Endpoints,
  type IdemKey,
  type Instant,
  type InstanceKey,
  type OrgId,
  type PersonId,
  type Policies,
  type ProjectId,
} from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/design.conformance.ts";
import type { Design, Event } from "../../gen/design.ts";
import { design } from "../../src/index.ts";
import { memberOf, visitorOf } from "../session.auth.vibe";

interface Run {
  readonly db: Database;
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly runtime: CellRuntime;
  seq: number;
}

const dummyEndpoints = Object.fromEntries(Object.keys(unwiredEndpoints).map((name) => [name, "http://127.0.0.1:1"])) as unknown as Endpoints;

const driverPolicy: Policies = {
  lease: { quantumMs: 600_000, renewAtFraction: 0.5, mayWork: () => Effect.succeed(true) },
  permits: {
    buckets: {
      boatStart: [{ limit: 1000, windowMs: 86_400_000 }],
      cloudflare: [{ limit: 1200, windowMs: 300_000 }],
    },
  },
};

const def = cellsOf([design]).project;
const designHost = design.hosts[0];
const pages = { p1: `<main data-el="a"><h1 data-el="b">Tables</h1></main>`, p2: `<main data-el="a"><p data-el="b">Booked</p></main>` };

let current: Run | undefined;

function activeRun(): Run {
  if (current === undefined) throw new Error("the driver was not reset");
  return current;
}

function actingOf(run: Run, event: Event, by: unknown): Acting | undefined {
  const author = event.type === "comment" ? event.author : "ana";
  if (by === "Person") return memberOf(run.org, "Developer", author as PersonId);
  if (by === "Visitor") return visitorOf(run.org, author);
  return undefined;
}

function toolFor(run: Run, event: Event): { readonly tool: string; readonly input: unknown } | undefined {
  const base = { org: run.org, project: run.project };
  switch (event.type) {
    case "editText": return { tool: "design_editText", input: { ...base, element: event.element, words: `Words ${run.seq + 1}` } };
    case "deleteElement": return { tool: "design_deleteElement", input: { ...base, element: event.element } };
    case "saveStory": {
      const { story, fresh } = event.edit;
      const placed = (id: number) => (id < 0 && -id <= fresh ? {} : { id });
      return {
        tool: "design_saveStory",
        input: { ...base, story: { ...placed(story.id), title: story.title, purpose: story.purpose, steps: story.steps.map((p) => ({ ...placed(p.id), text: p.text, links: p.links })) } },
      };
    }
    case "renameScreen": return { tool: "design_renameScreen", input: { ...base, screen: event.screen, name: event.name } };
    case "moveScreen": return { tool: "design_moveScreen", input: { ...base, at: event.at, to: event.target } };
    case "deleteScreen": return { tool: "design_deleteScreen", input: { ...base, screen: event.screen } };
    case "deleteStory": return { tool: "design_deleteStory", input: { ...base, story: event.story } };
    case "moveStory": return { tool: "design_moveStory", input: { ...base, at: event.at, to: event.target } };
    case "comment": return { tool: "design_comment", input: { ...base, element: event.element, text: event.text } };
    case "rewordComment": return { tool: "design_rewordComment", input: { ...base, comment: event.id, text: event.text } };
    case "dismissComment": return { tool: "design_dismissComment", input: { ...base, comment: event.id } };
    case "undo": return { tool: "design_undo", input: base };
    case "redo": return { tool: "design_redo", input: base };
    case "restore": return { tool: "design_restore", input: { ...base, version: event.revision } };
    case "applyTurn":
    case "rejectTurn":
    case "seedFrom":
      return undefined;
  }
}

function inStore<A>(run: Run, effect: Effect.Effect<A, unknown, CellStore>): Promise<A> {
  return Effect.runPromise(Effect.provide(effect, Layer.succeed(CellStore, run.db)));
}

async function readState(run: Run, key: string): Promise<Design> {
  return (await inStore(run, designHost.lens.load(key as InstanceKey))) as Design;
}

function unpaged(state: Design): Design {
  return {
    ...state,
    revisions: state.revisions.map((r) => ({ ...r, doc: { ...r.doc, screens: r.doc.screens.map((s) => ({ ...s, page: "" })) } })),
  };
}

async function dispatchEvent(run: Run, key: string, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  const mapped = toolFor(run, event);
  const acting = actingOf(run, event, by);
  if (mapped !== undefined && acting !== undefined) {
    run.seq += 1;
    const reply = await Effect.runPromise(
      run.runtime.command({ kind: "tool", tool: mapped.tool, acting, input: mapped.input, idem: `cmd-${run.seq}` as IdemKey }),
    );
    return reply.kind === "done" ? "accepted" : "refused";
  }
  const before = await readState(run, key);
  const applied = await Effect.runPromise(Effect.result(designHost.apply(before, event, by)));
  if (applied._tag === "Failure") return "refused";
  await inStore(run, designHost.lens.write(key as InstanceKey, applied.success, undefined));
  return "accepted";
}

export const driver: Driver<Design> = {
  async reset() {
    current?.db.close();
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const db = openDatabase(`${scratchDir()}/design.db`);
    for (const sql of cellSchema) db.run(sql);
    for (const [page, body] of Object.entries(pages)) db.run("insert into row (area, kind, id, body) values ('design', 'page', ?, ?)", page, body);
    const ref: Extract<CellRef, { kind: "project" }> = { kind: "project", org, project };
    const layer = Layer.mergeAll(
      Layer.succeed(CellStore, db),
      Layer.succeed(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
      Layer.succeed(Clock, { now: Effect.succeed(1_700_000_000_000 as Instant) }),
      Layer.succeed(ProviderInputs, { secrets: {}, endpoints: dummyEndpoints }),
    );
    const runtime = await Effect.runPromise(Effect.provide(serveCell(def, ref, driverPolicy), layer));
    current = { db, org, project, runtime, seq: 0 };
  },
  async dispatch(key, event, by) {
    return dispatchEvent(activeRun(), key, event, by);
  },
  async receive(key, raw, by) {
    const decoded = await Effect.runPromise(Effect.result(designHost.decodeEvent(raw)));
    if (decoded._tag === "Failure") return "refused";
    return dispatchEvent(activeRun(), key, decoded.success as Event, by);
  },
  async observe(key) {
    return unpaged(await readState(activeRun(), key));
  },
};

export const options: Options<Design> = {
  keys: ["design"],
  walks: 40,
  view: unpaged,
};
