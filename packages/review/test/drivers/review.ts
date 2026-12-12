// spec/review/index.md, "Story: Share a prototype with a client"; spec/review/index.md, "Story: Comment and approve as a client"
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
import type { Driver, Options } from "../../gen/review.conformance.ts";
import type { Event, Review } from "../../gen/review.ts";
import { review, type ReviewSnapshot } from "../../src/index.ts";
import { memberOf, reviewerOf } from "../session.auth.vibe";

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

const def = cellsOf([review]).project;
const reviewHost = review.hosts[0];

let current: Run | undefined;

function activeRun(): Run {
  if (current === undefined) throw new Error("the driver was not reset");
  return current;
}

function toolFor(
  run: Run,
  key: string,
  event: Event,
  by: unknown,
): { readonly tool: string; readonly input: unknown; readonly acting: ReturnType<typeof memberOf> } | undefined {
  const base = { org: run.org, project: run.project, review: key };
  if (by === "Builder") {
    const acting = memberOf(run.org);
    switch (event.type) {
      case "share": return { tool: "review_share", input: base, acting };
      case "stopSharing": return { tool: "review_stopSharing", input: base, acting };
      case "setExpiry": return { tool: "review_setExpiry", input: base, acting };
      case "clearExpiry": return { tool: "review_clearExpiry", input: base, acting };
      case "sendToAgent": return { tool: "review_sendToAgent", input: base, acting };
      case "markNoChangeNeeded": return { tool: "review_markNoChangeNeeded", input: base, acting };
      case "addEmail":
      case "stopEmail":
      case "approve":
      case "changeVerdict":
      case "comment":
      case "expire":
      case "joinReview":
      case "openLink":
      case "publish":
      case "reply":
      case "returnToOpen":
      case "wantChanges":
        return undefined;
    }
  }
  if (by === "Reviewer") {
    const acting = reviewerOf(run.org);
    switch (event.type) {
      case "openLink": return { tool: "review_openLink", input: { ...base, who: event.who, member: event.member }, acting };
      case "joinReview": return { tool: "review_joinReview", input: { ...base, who: event.who, withName: event.withName, withEmail: event.withEmail }, acting };
      case "addEmail": return { tool: "review_addEmail", input: { ...base, who: event.who }, acting };
      case "stopEmail": return { tool: "review_stopEmail", input: { ...base, who: event.who }, acting };
      case "comment": return { tool: "review_comment", input: { ...base, who: event.who }, acting };
      case "reply": return { tool: "review_reply", input: { ...base, who: event.who }, acting };
      case "approve": return { tool: "review_approve", input: { ...base, who: event.who, onVersion: event.onVersion }, acting };
      case "wantChanges": return { tool: "review_wantChanges", input: { ...base, who: event.who, onVersion: event.onVersion }, acting };
      case "changeVerdict": return { tool: "review_changeVerdict", input: { ...base, who: event.who, onVersion: event.onVersion }, acting };
      case "clearExpiry":
      case "expire":
      case "markNoChangeNeeded":
      case "publish":
      case "returnToOpen":
      case "sendToAgent":
      case "setExpiry":
      case "share":
      case "stopSharing":
        return undefined;
    }
  }
  return undefined;
}

async function readState(run: Run, key: string): Promise<Review> {
  run.seq += 1;
  const reply = await Effect.runPromise(
    run.runtime.command({
      kind: "tool",
      tool: "review_readReview",
      acting: memberOf(run.org),
      input: { org: run.org, project: run.project, review: key },
      idem: `read-${run.seq}` as IdemKey,
    }),
  );
  if (reply.kind !== "done") throw new Error("review_readReview failed");
  return (reply.value as ReviewSnapshot).state;
}

async function dispatchEvent(run: Run, key: string, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  const mapped = toolFor(run, key, event, by);
  if (mapped !== undefined) {
    run.seq += 1;
    const reply = await Effect.runPromise(
      run.runtime.command({
        kind: "tool",
        tool: mapped.tool,
        acting: mapped.acting,
        input: mapped.input,
        idem: `cmd-${run.seq}` as IdemKey,
      }),
    );
    return reply.kind === "done" ? "accepted" : "refused";
  }
  const before = await readState(run, key);
  const applied = await Effect.runPromise(Effect.result(reviewHost.apply(before, event, by)));
  if (applied._tag === "Failure") return "refused";
  run.db.run(
    "insert into machine (area, key, state, seq) values (?, ?, ?, 1) on conflict (area, key) do update set state = excluded.state, seq = machine.seq + 1",
    "review",
    key,
    JSON.stringify(applied.success),
  );
  return "accepted";
}

export const driver: Driver<Review> = {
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
    );
    const runtime = await Effect.runPromise(Effect.provide(serveCell(def, ref, driverPolicy), layer));
    current = { db, org, project, runtime, seq: 0 };
  },
  async dispatch(key, event, by) {
    return dispatchEvent(activeRun(), key, event, by);
  },
  async receive(key, raw, by) {
    const decoded = await Effect.runPromise(Effect.result(reviewHost.decodeEvent(raw)));
    if (decoded._tag === "Failure") return "refused";
    return dispatchEvent(activeRun(), key, decoded.success as Event, by);
  },
  async observe(key) {
    return readState(activeRun(), key);
  },
};

export const options: Options<Review> = {
  keys: ["rev-1", "rev-2"],
  walks: 40,
};
