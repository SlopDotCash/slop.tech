// spec/review/index.md, "Story: Share the design"; spec/review/index.md, "Story: Take down what breaks the rules"
import { Effect, Layer } from "effect";
import {
  CellStore,
  Clock,
  Courier,
  Projector,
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
  type OrgId,
  type Policies,
  type ProjectId,
} from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/review.conformance.ts";
import type { Event, Sender, Share, Sharing } from "../../gen/review.ts";
import { review } from "../../src/index.ts";
import { personAs, staffOf, visitorOf } from "../session.auth.vibe";

interface Run {
  readonly db: Database;
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly runtime: CellRuntime;
  seq: number;
}

type Seen = Omit<Share, "link"> & { readonly linked: boolean };
type View = { readonly design: Seen; readonly preview: Seen; readonly appReports: number };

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

const def = cellsOf([review]).project;
const reviewHost = review.hosts[0];

let current: Run | undefined;

function activeRun(): Run {
  if (current === undefined) throw new Error("the driver was not reset");
  return current;
}

function actingOf(run: Run, by: unknown): Acting {
  switch (by as Sender) {
    case "Visitor": return visitorOf(run.org);
    case "Staff": return staffOf(run.org);
    case "Owner": return personAs(run.org, "Owner");
    case "Editor": return personAs(run.org, "Editor");
    case "Viewer": return personAs(run.org, "Viewer");
  }
}

function toolFor(run: Run, event: Event): { readonly tool: string; readonly input: Record<string, unknown> } {
  if (event.type === "reportApp") return { tool: "review_reportApp", input: { org: run.org, project: run.project, why: event.why } };
  const base = { org: run.org, project: run.project, part: event.part };
  switch (event.type) {
    case "choose": return { tool: "review_choose", input: { ...base, audience: event.audience } };
    case "invite": return { tool: "review_invite", input: { ...base, grantee: event.grantee, can: event.can } };
    case "inviteViewer": return { tool: "review_inviteViewer", input: { ...base, grantee: event.grantee } };
    case "uninvite": return { tool: "review_uninvite", input: { ...base, grantee: event.grantee } };
    case "uninviteViewer": return { tool: "review_uninviteViewer", input: { ...base, grantee: event.grantee } };
    case "report": return { tool: "review_report", input: { ...base, why: event.why } };
    case "takeDown": return { tool: "review_takeDown", input: { ...base, why: event.why } };
    case "putBack": return { tool: "review_putBack", input: base };
  }
}

async function command(run: Run, tool: string, acting: Acting, input: unknown) {
  run.seq += 1;
  return Effect.runPromise(run.runtime.command({ kind: "tool", tool, acting, input, idem: `cmd-${run.seq}` as IdemKey }));
}

async function dispatchEvent(run: Run, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  const { tool, input } = toolFor(run, event);
  const reply = await command(run, tool, actingOf(run, by), input);
  return reply.kind === "done" ? "accepted" : "refused";
}

const seen = (share: Share): Seen => {
  const { link, ...rest } = share;
  return { ...rest, linked: link !== "" };
};

export const driver: Driver<View> = {
  async reset() {
    current?.db.close();
    const org = ids.make("OrgId");
    const project = ids.make("ProjectId");
    const db = openDatabase(`${scratchDir()}/review.db`);
    for (const sql of cellSchema) db.run(sql);
    const ref: Extract<CellRef, { kind: "project" }> = { kind: "project", org, project };
    const layer = Layer.mergeAll(
      Layer.succeed(CellStore, db),
      Layer.succeed(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
      Layer.succeed(Clock, { now: Effect.succeed(1_700_000_000_000 as Instant) }),
      Layer.succeed(ProviderInputs, { secrets: {}, endpoints: dummyEndpoints }),
      Layer.succeed(Projector, { project: () => Effect.void }),
    );
    const runtime = await Effect.runPromise(Effect.provide(serveCell(def, ref, driverPolicy), layer));
    current = { db, org, project, runtime, seq: 0 };
  },
  async dispatch(_key, event, by) {
    return dispatchEvent(activeRun(), event, by);
  },
  async receive(_key, raw, by) {
    const decoded = await Effect.runPromise(Effect.result(reviewHost.decodeEvent(raw)));
    if (decoded._tag === "Failure") return "refused";
    return dispatchEvent(activeRun(), decoded.success as Event, by);
  },
  async observe() {
    const run = activeRun();
    const reply = await command(run, "review_readSharing", personAs(run.org, "Owner"), { org: run.org, project: run.project });
    if (reply.kind !== "done") throw new Error("review_readSharing failed");
    const sharing = reply.value as Sharing;
    return { design: seen(sharing.design), preview: seen(sharing.preview), appReports: sharing.appReports };
  },
};

export const options: Options<View> = {
  view: (sharing: Sharing) => ({ design: seen(sharing.design), preview: seen(sharing.preview), appReports: sharing.appReports }),
  keys: ["sharing"],
  walks: 40,
};
