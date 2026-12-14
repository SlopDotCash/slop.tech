// spec/chat/index.md, "Story: Talk to one chat per project"; spec/chat/index.md, "Story: See what is running"; spec/chat/index.md, "Story: Decide what waits on me"; spec/chat/index.md, "Story: Attach files to a prompt or message"
import { Effect, Layer } from "effect";
import {
  CellStore,
  Clock,
  CurrentArea,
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
  type InstanceKey,
  type Instant,
  type OrgId,
  type Policies,
  type ProjectId,
  type ThreadId,
} from "@vc/kit";
import { openDatabase, scratchDir, type Database } from "@vc/harness";
import type { Driver, Options } from "../../gen/chat.conformance.ts";
import type { AttachmentKind, Event, Thread } from "../../gen/chat.ts";
import { chat, type ThreadSnapshot } from "../../src/index.ts";
import { memberOf } from "../session.auth.vibe";

interface LiveCell {
  readonly db: Database;
  readonly runtime: CellRuntime;
}

interface Run {
  readonly dir: string;
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly cells: Map<string, LiveCell>;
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

const def = cellsOf([chat]).thread;
const chatHost = chat.hosts[0];

let current: Run | undefined;

function activeRun(): Run {
  if (current === undefined) throw new Error("the driver was not reset");
  return current;
}

async function cellFor(run: Run, key: string): Promise<LiveCell> {
  const existing = run.cells.get(key);
  if (existing !== undefined) return existing;
  const db = openDatabase(`${run.dir}/${key}.db`);
  for (const sql of cellSchema) db.run(sql);
  const ref: Extract<CellRef, { kind: "thread" }> = {
    kind: "thread",
    org: run.org,
    project: run.project,
    thread: key as ThreadId,
  };
  const layer = Layer.mergeAll(
    Layer.succeed(CellStore, db),
    Layer.succeed(Courier, { deliver: () => Effect.succeed({ kind: "ack" as const }) }),
    Layer.succeed(Clock, { now: Effect.succeed(1_700_000_000_000 as Instant) }),
    Layer.succeed(ProviderInputs, { secrets: {}, endpoints: dummyEndpoints }),
  );
  const runtime = await Effect.runPromise(Effect.provide(serveCell(def, ref, driverPolicy), layer));
  const live = { db, runtime };
  run.cells.set(key, live);
  return live;
}

function sampleFileFor(supported: boolean, kind: AttachmentKind): { readonly name: string; readonly mimeType: string } {
  if (!supported) return { name: "archive.zip", mimeType: "application/zip" };
  switch (kind) {
    case "Image": return { name: "mockup.png", mimeType: "image/png" };
    case "Html": return { name: "page.html", mimeType: "text/html" };
    case "Pdf": return { name: "brief.pdf", mimeType: "application/pdf" };
    case "Markdown": return { name: "notes.md", mimeType: "text/markdown" };
    case "Text": return { name: "readme.txt", mimeType: "text/plain" };
  }
}

async function toolFor(run: Run, key: string, event: Event, by: unknown) {
  if (by !== "Person") return undefined;
  const base = { org: run.org, project: run.project, thread: key };
  const turn = async (tool: string) => ({
    tool,
    input: { ...base, attachments: (await readThread(run, key)).draftAttachments },
  });
  switch (event.type) {
    case "setMode": return { tool: "chat_setMode", input: { ...base, mode: event.m } };
    case "startThread": return turn("chat_startThread");
    case "steer": return turn("chat_steer");
    case "discard": return { tool: "chat_discard", input: base };
    case "stopAgent": return { tool: "chat_stopAgent", input: base };
    case "stopSubagent": return { tool: "chat_stopSubagent", input: base };
    case "stopCommand": return { tool: "chat_stopCommand", input: base };
    case "answer": return turn("chat_answer");
    case "continueThread": return { tool: "chat_continueThread", input: base };
    case "setAutoMerge": return { tool: "chat_setAutoMerge", input: { ...base, allowed: event.allowed } };
    case "requestMerge": return { tool: event.readyOnly ? "chat_mergeReady" : "chat_mergeThread", input: base };
    case "rebase": return { tool: "chat_rebase", input: base };
    case "stopGoal": return { tool: "chat_stopGoal", input: base };
    case "addToGoal": return turn("chat_addToGoal");
    case "attachFile": {
      const sample = sampleFileFor(event.supported, event.kind);
      return { tool: "chat_attachFile", input: { ...base, ...sample, bytes: event.bytes } };
    }
    case "clearDraftAttachments": return { tool: "chat_clearAttachments", input: base };
    case "addAgent":
    case "ask":
    case "proposePlan":
    case "autoConflictWithMain":
    case "autoMergeThread":
    case "chatStartThread":
    case "syncWorker":
    case "conflictWithMain":
    case "finishGoal":
    case "halt":
    case "handIn":
    case "loseStarter":
    case "mergeThread":
    case "mergeReady":
    case "mergeFailed":
    case "recordChecks":
    case "reopen":
    case "runCommand":
    case "setMirrored":
    case "setPaused":
    case "setRoom":
    case "spawnSubagent":
    case "startGoal":
      return undefined;
  }
}

async function readThread(run: Run, key: string): Promise<ThreadSnapshot> {
  const { runtime } = await cellFor(run, key);
  run.seq += 1;
  const reply = await Effect.runPromise(
    runtime.command({
      kind: "tool",
      tool: "chat_readThread",
      acting: memberOf(run.org),
      input: { org: run.org, project: run.project, thread: key },
      idem: `read-${run.seq}` as IdemKey,
    }),
  );
  if (reply.kind !== "done") throw new Error("chat_readThread failed");
  return reply.value as ThreadSnapshot;
}

async function dispatchEvent(run: Run, key: string, event: Event, by: unknown): Promise<"accepted" | "refused"> {
  const live = await cellFor(run, key);
  const mapped = await toolFor(run, key, event, by);
  if (mapped !== undefined) {
    run.seq += 1;
    const reply = await Effect.runPromise(
      live.runtime.command({
        kind: "tool",
        tool: mapped.tool,
        acting: memberOf(run.org),
        input: mapped.input,
        idem: `cmd-${run.seq}` as IdemKey,
      }),
    );
    return reply.kind === "done" ? "accepted" : "refused";
  }
  const before = (await readThread(run, key)).state;
  const applied = await Effect.runPromise(
    Effect.result(chatHost.apply(before, event, by)),
  );
  if (applied._tag === "Failure") return "refused";
  const { principal } = memberOf(run.org);
  const lens = principal.kind === "person" ? chatHost.lens.forPerson?.(principal.person) : undefined;
  if (!lens) throw new Error("Chat conformance requires a builder lens");
  await Effect.runPromise(
    lens.write(key as InstanceKey, applied.success, undefined).pipe(
      Effect.provideService(CurrentArea, chatHost.module),
      Effect.provideService(CellStore, live.db),
    ),
  );
  return "accepted";
}

export const driver: Driver<Thread> = {
  reset() {
    if (current !== undefined) {
      for (const live of current.cells.values()) live.db.close();
    }
    current = {
      dir: scratchDir(),
      org: ids.make("OrgId"),
      project: ids.make("ProjectId"),
      cells: new Map(),
      seq: 0,
    };
  },
  async dispatch(key, event, by) {
    return dispatchEvent(activeRun(), key, event, by);
  },
  async receive(key, raw, by) {
    const decoded = await Effect.runPromise(Effect.result(chatHost.decodeEvent(raw)));
    if (decoded._tag === "Failure") return "refused";
    return dispatchEvent(activeRun(), key, decoded.success as Event, by);
  },
  async observe(key) {
    return (await readThread(activeRun(), key)).state;
  },
};

export const options: Options<Thread> = {
  keys: ["thr-1", "thr-2"],
  walks: 40,
};
