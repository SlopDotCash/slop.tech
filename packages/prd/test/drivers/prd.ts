// spec/prd/index.md, "Story: Edit the PRD and keep the specs in step"; spec/prd/index.md, "Story: See whether each rule holds"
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
  type CellRef,
  type CellRuntime,
  type Endpoints,
  type IdemKey,
  type Instant,
  type OrgId,
  type Policies,
  type ProjectId,
} from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/prd.conformance.ts";
import type { Event, Section } from "../../gen/prd.ts";
import { prd, type SectionSnapshot } from "../../src/index.ts";
import { memberOf } from "../session.auth.vibe";

interface Run {
  readonly db: Database;
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly runtime: CellRuntime;
  seq: number;
}

const dummyEndpoints: Endpoints = {
  stripe: "http://127.0.0.1:1",
  boat: "http://127.0.0.1:1",
  artifacts: "http://127.0.0.1:1",
  github: "http://127.0.0.1:1",
  cloudflare: "http://127.0.0.1:1",
  railway: "http://127.0.0.1:1",
  telegram: "http://127.0.0.1:1",
  webpush: "http://127.0.0.1:1",
  appstore: "http://127.0.0.1:1",
  play: "http://127.0.0.1:1",
  runners: "http://127.0.0.1:1",
  devices: "http://127.0.0.1:1",
  harness: "http://127.0.0.1:1",
  oauth: "http://127.0.0.1:1",
  clock: "http://127.0.0.1:1",
  email: "http://127.0.0.1:1",
  llm: "http://127.0.0.1:1",
  turnstile: "http://127.0.0.1:1",
  r2: "http://127.0.0.1:1",
};

const driverPolicy: Policies = {
  lease: { quantumMs: 600_000, renewAtFraction: 0.5, mayWork: () => Effect.succeed(true) },
  permits: {
    buckets: {
      boatStart: [{ limit: 1000, windowMs: 86_400_000 }],
      cloudflare: [{ limit: 1200, windowMs: 300_000 }],
    },
  },
};

const def = cellsOf([prd]).project;
const sectionHost = prd.hosts[0];

let current: Run | undefined;

function activeRun(): Run {
  if (current === undefined) throw new Error("the driver was not reset");
  return current;
}

async function toolFor(run: Run, key: string, event: Event): Promise<{ readonly tool: string; readonly input: unknown } | undefined> {
  const base = { org: run.org, project: run.project, section: key };
  switch (event.type) {
    case "editPrd": return { tool: "prd_editPrd", input: base };
    case "editSpec": return { tool: "prd_editSpec", input: { ...base, id: event.id } };
    case "sendToAgent": return { tool: "prd_sendToAgent", input: { ...base, id: event.id } };
    case "catchUpPrd": {
      const current = await readState(run, key);
      return {
        tool: "prd_catchUpPrd",
        input: {
          ...base, id: event.id, expectedVersion: current.prdVersion, expectedSpecVersion: current.versions[event.id]?.specVersion ?? 0,
          body: `Section ${key} describes story ${event.id} at revision ${current.prdVersion + 1}.`,
        },
      };
    }
    case "writeStory": return { tool: "prd_writeStory", input: { ...base, id: event.id } };
    case "removeStory": return { tool: "prd_removeStory", input: { ...base, id: event.id } };
    case "removeSection": return { tool: "prd_removeSection", input: base };
    case "writeSection": return { tool: "prd_writeSection", input: base };
    case "catchUpStory": return undefined;
  }
}

async function readState(run: Run, key: string): Promise<Section> {
  run.seq += 1;
  const reply = await Effect.runPromise(
    run.runtime.command({
      kind: "tool",
      tool: "prd_readPrd",
      acting: memberOf(run.org),
      input: { org: run.org, project: run.project, section: key },
      idem: `read-${run.seq}` as IdemKey,
    }),
  );
  if (reply.kind !== "done") throw new Error("prd_readPrd failed");
  return (reply.value as SectionSnapshot).state;
}

async function dispatchEvent(run: Run, key: string, event: Event): Promise<"accepted" | "refused"> {
  const mapped = await toolFor(run, key, event);
  if (mapped !== undefined) {
    run.seq += 1;
    const reply = await Effect.runPromise(
      run.runtime.command({
        kind: "tool",
        tool: mapped.tool,
        acting: memberOf(run.org),
        input: mapped.input,
        idem: `cmd-${run.seq}` as IdemKey,
      }),
    );
    return reply.kind === "done" ? "accepted" : "refused";
  }
  const before = await readState(run, key);
  const applied = await Effect.runPromise(Effect.result(sectionHost.apply(before, event, undefined)));
  if (applied._tag === "Failure") return "refused";
  run.db.run(
    "insert into machine (area, key, state, seq) values (?, ?, ?, 1) on conflict (area, key) do update set state = excluded.state, seq = machine.seq + 1",
    "prd",
    key,
    JSON.stringify(applied.success),
  );
  return "accepted";
}

export const driver: Driver<Section> = {
  async reset() {
    current?.db.close();
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const db = openDatabase(`${scratchDir()}/prd.db`);
    for (const sql of cellSchema) db.run(sql);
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
  async dispatch(key, event) {
    return dispatchEvent(activeRun(), key, event);
  },
  async receive(key, raw) {
    const decoded = await Effect.runPromise(Effect.result(sectionHost.decodeEvent(raw)));
    if (decoded._tag === "Failure") return "refused";
    return dispatchEvent(activeRun(), key, decoded.success as Event);
  },
  async observe(key) {
    return readState(activeRun(), key);
  },
};

export const options: Options<Section> = {
  keys: ["sec-1", "sec-2"],
  walks: 40,
};
