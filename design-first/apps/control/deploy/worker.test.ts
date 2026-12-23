import { readdirSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Test from "@alchemy.run/test/Vitest";
import * as Alchemy from "alchemy";
import * as Effect from "effect/Effect";
import * as Cause from "effect/Cause";
import * as Exit from "effect/Exit";
import * as Schedule from "effect/Schedule";
import * as Scope from "effect/Scope";
import { expect } from "vitest";
import { resolveStage } from "vibestack/alchemy";
import { controlWorker } from "../src/durable.vibe";
import { cellName, ids } from "@vc/kit";
import { clockTwin, container, everyCell, misnamed, notesKey, org, outsider, owner, payer, project, stubAreas, stubCredentials } from "../test/stub.vibe";
import { prebuild } from "./build.ts";
import { control } from "./control.ts";

const stubMain = Effect.runSync(Effect.cached(Effect.promise(() => prebuild("stub.ts"))));
const twinScope = Effect.runSync(Scope.make());
const endpoints = await Effect.runPromise(clockTwin(twinScope));
process.env.VC_ENDPOINTS = JSON.stringify(endpoints);

const localCells = path.resolve(import.meta.dirname, "..", ".alchemy", "local");

const baseStage = resolveStage({ mode: "test", cwd: path.resolve(import.meta.dirname, "..") }).stage;
const stage = `${baseStage}-worker-${process.pid}`;
const ControlStack = Alchemy.Stack(
  "ControlWorkerdTest",
  { providers: providers(), state: Alchemy.localState() },
  Effect.gen(function* () {
    const storage = yield* Cloudflare.R2.Bucket("ControlStorage", {});
    const worker = yield* control(undefined, { port: 14100, env: { STORAGE: storage } });
    const main = yield* stubMain;
    const stubbed = yield* Cloudflare.Worker("ControlStub", { main, dev: { port: 14101 }, env: { STORAGE: storage } }, controlWorker(stubAreas, stubCredentials));
    return { url: worker.url, stub: stubbed.url };
  }),
);

const { test, beforeAll, afterAll, deploy, destroy } = Test.make({ providers: providers(), dev: true, sidecar: false, stage });

const stack = beforeAll(deploy(ControlStack));
afterAll(destroy(ControlStack).pipe(Effect.ensuring(Scope.close(twinScope, Exit.void))));

const urls = Effect.gen(function* () {
  const outputs = yield* stack;
  if (!outputs?.url || !outputs.stub) throw new Error("Missing local workerd URL");
  return { control: outputs.url, stub: outputs.stub };
});

const as = (credential: string) => ({ authorization: `Bearer ${credential}`, "content-type": "application/json" });

const session = as(`session:${owner}`);

const note = (text: string) => JSON.stringify({ org, project, text });

const call = (url: string, tool: string, body: unknown, headers: Record<string, string> = session) =>
  Effect.promise(() => fetch(`${url}/api/v1/tools/${tool}`, { method: "POST", headers, body: JSON.stringify(body) }).then(async (r) => ({ status: r.status, body: (await r.json()) as { readonly value?: unknown; readonly why?: { readonly kind: string } } })));

const watchOf = (url: string, ...subs: ReadonlyArray<string>) => {
  const watched = new URL(`${url}/api/v1/watch`);
  for (const sub of subs) watched.searchParams.append("sub", sub);
  return watched;
};

const projectNotes = `${cellName({ kind: "project", org, project })}/notes/${notesKey}`;

interface Event { readonly event: string; readonly sub: string; readonly frame?: { readonly seq: number; readonly state: { readonly notes: ReadonlyArray<string> } } }

const openWatch = (watched: URL, headers: Record<string, string>) => Effect.gen(function* () {
  const sse = yield* Effect.promise((signal) => fetch(watched, { headers, signal }));
  expect([sse.status, sse.headers.get("content-type")]).toEqual([200, "text/event-stream"]);
  const { body } = sse;
  if (!body) throw new Error("Missing event stream");
  const reader = yield* Effect.acquireRelease(
    Effect.sync(() => body.getReader()),
    (stream) => Effect.promise(async () => {
      try {
        await stream.cancel();
      } finally {
        stream.releaseLock();
      }
    }),
  );
  const decoder = new TextDecoder();
  let buffered = "";
  return () => Effect.promise(async (): Promise<Event | undefined> => {
    while (!buffered.includes("\n\n")) {
      const { done, value } = await reader.read();
      if (done) return undefined;
      buffered += decoder.decode(value, { stream: true });
    }
    const [head = "", ...rest] = buffered.split("\n\n");
    buffered = rest.join("\n\n");
    const [event = "", data = ""] = head.split("\n").map((line) => line.replace(/^(event|data): /, ""));
    return { event, ...(JSON.parse(data) as Omit<Event, "event">) };
  });
});

test("Work as a team: in local workerd the control Worker answers its routes, refuses a caller that has not signed in and a change sent from a tenant app's address, and a signed-in member's tool call reaches each of the seven cells, which keeps it in its own SQLite (spec/identity/index.md, \"Story: Work as a team\")", Effect.gen(function* () {
  const { control: url, stub } = yield* urls;
  expect(url).toMatch(/^http:\/\/(?:localhost|127\.0\.0\.1):/);
  const health = yield* Effect.promise(() => fetch(`${url}/api/v1/health`));
  expect({ status: health.status, body: yield* Effect.promise(() => health.json()) }).toEqual({ status: 200, body: { ok: true } });
  const unknown = yield* Effect.promise(() => fetch(`${url}/api/v1/nothing`));
  const anonymous = yield* Effect.promise(() => fetch(`${url}/api/v1/tools/notes_jot`, { method: "POST", body: "{}" }));
  const fromTenant = yield* Effect.promise(() => fetch(`${url}/api/v1/tools/notes_jot`, { method: "POST", headers: { origin: "https://shop.slop.tech" }, body: "{}" }));
  expect([unknown.status, anonymous.status, fromTenant.status]).toEqual([404, 401, 403]);
  yield* Effect.promise(() => Promise.all([unknown, anonymous, fromTenant].map((reply) => reply.arrayBuffer())));

  const jotted = [];
  for (const cell of everyCell) {
    const headers = cell.kind === "platform" ? as(`staff:${owner}`) : session;
    const reply = yield* Effect.promise(() => fetch(`${stub}/api/v1/tools/notes_jot`, { method: "POST", headers, body: JSON.stringify({ cell: cellName(cell), text: "booted" }) }).then((r) => r.json()));
    jotted.push([cell.kind, reply]);
  }
  expect(jotted).toEqual(everyCell.map((cell) => [cell.kind, { kind: "done", value: { notes: ["booted"] }, seq: 1 }]));
}));

test('Publish and go back: Control keeps checked files and source in its bound R2 bucket and deletes only the requested versions and project (spec/hosting/index.md, "Story: Publish and go back")', Effect.gen(function* () {
  const { stub } = yield* urls;
  const other = ids.make("ProjectId");
  const store = (id: string, text: string) => call(stub, "notes_release", { org, project: id, text }).pipe(Effect.map((reply) => reply.body.value));
  const files = [{ path: "index.html", base64: "Ym9keQ==" }];
  const first = { commit: "a".repeat(40), source: [{ path: "src/main.ts", base64: "aGk=" }], files };
  expect(yield* store(project, "Ym9keQ==")).toEqual({ first, second: first });
  yield* store(other, "Ym9keQ==");
  expect(yield* store(project, "retain")).toEqual({ first });
  expect(yield* store(project, "withdraw")).toEqual({});
  expect(yield* store(other, "read")).toEqual({ first, second: first });
  yield* store(other, "withdraw");
}));

test("Work runs only while the team may work: in workerd a box asks its team for a lease through the courier and works once granted (spec/system/index.md, \"Story: Work runs only while the team may work\")", Effect.gen(function* () {
  const { stub: url } = yield* urls;
  const start = () => call(url, "containers_start", { org, project, container });
  const asked = yield* start();
  expect([asked.status, asked.body.why?.kind]).toEqual([409, "NoLease"]);
  const working = yield* start().pipe(
    Effect.flatMap((answered) => (answered.status === 200 ? Effect.succeed(answered) : Effect.fail(answered))),
    Effect.retry({ schedule: Schedule.spaced("100 millis"), times: 200 }),
  );
  expect(working.body.value).toEqual({ running: true });
}));

test("Work as a team: in workerd a member's web session open in two tabs watches their project live through a hibernatable WebSocket and SSE, a watch the cell refuses ends forbidden beside the ones it allows, a Billing member may not watch the project's work, and watches of organizations and projects that were never made leave no cell behind (spec/identity/index.md, \"Story: Work as a team\"; spec/identity/index.md, \"Each role may do what its row of the permission table says, and nothing else\")", Effect.gen(function* () {
  const { stub: url } = yield* urls;
  const add = (text: string, headers: Record<string, string> = session) =>
    Effect.promise(() => fetch(`${url}/api/v1/tools/notes_add`, { method: "POST", headers, body: note(text) }).then((r) => r.json()));
  const added = yield* add("first", { ...session, "idempotency-key": "k1" });
  expect(added).toEqual({ kind: "done", value: { notes: ["first"] }, seq: 1 });

  yield* Effect.scoped(Effect.gen(function* () {
    const open = (headers: Record<string, string>) =>
      Effect.map(openWatch(watchOf(url, projectNotes), headers), (next) => () => Effect.map(next(), (event) => event?.frame));
    const frame = yield* open(session);
    const otherTab = yield* open(session);
    expect(yield* frame()).toEqual({ seq: 1, state: { notes: ["first"] } });
    expect(yield* otherTab()).toEqual({ seq: 1, state: { notes: ["first"] } });
    yield* add("second");
    expect(yield* frame()).toEqual({ seq: 2, state: { notes: ["first", "second"] } });
    expect(yield* otherTab()).toEqual({ seq: 2, state: { notes: ["first", "second"] } });
    yield* add("later");
    expect(yield* frame()).toEqual({ seq: 3, state: { notes: ["first", "second", "later"] } });
    expect(yield* frame()).toEqual({ seq: 4, state: { notes: ["first", "second", "later", "tick"] } });
    expect(yield* add("first", { ...session, "idempotency-key": "k1" })).toEqual(added);

    const unknown = `${cellName({ kind: "project", org, project })}/nothing/${notesKey}`;
    const refused = yield* openWatch(watchOf(url, unknown), session);
    expect([yield* refused(), yield* refused()]).toEqual([{ event: "forbidden", sub: unknown }, undefined]);
    const mixed = yield* openWatch(watchOf(url, unknown, projectNotes), session);
    const events = [yield* mixed(), yield* mixed()].map((event) => [event?.event, event?.sub]).sort();
    expect(events).toEqual([["forbidden", unknown], ["frame", projectNotes]]);
  }));

  const status = (watched: URL, credential: string) => Effect.promise(async () => {
    const answered = await fetch(watched, { headers: as(credential) });
    await answered.body?.cancel();
    return answered.status;
  });
  const holdsTables = (file: string) => {
    const db = new DatabaseSync(file, { readOnly: true });
    const held = (db.prepare("select count(*) as n from sqlite_master").get() as { readonly n: number }).n > 0;
    db.close();
    return held;
  };
  const cellsOf = (kind: string) => readdirSync(localCells, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name.endsWith(`-${kind}`))
    .flatMap((entry) => readdirSync(path.join(localCells, entry.name)).filter((file) => /^[0-9a-f]{64}\.sqlite$/.test(file)).map((file) => path.join(localCells, entry.name, file)))
    .filter(holdsTables);
  const orgCells = () => cellsOf("OrgCell");
  const projectCells = () => cellsOf("ProjectCell");
  const billing = yield* status(watchOf(url, projectNotes), `session:${payer}`);
  const stranger = yield* status(watchOf(url, projectNotes), `session:${outsider}`);
  const before = orgCells();
  const projectsBefore = projectCells();
  const neverMade = Array.from({ length: 8 }, () => ids.make("OrgId"));
  const forged = [yield* status(watchOf(url, ...neverMade.map((made) => `${cellName({ kind: "org", org: made })}/identity/${outsider}`)), `session:${outsider}`)];
  for (const made of neverMade.slice(0, 2)) forged.push((yield* call(url, "notes_add", { org: made, project, text: "forged" }, as(`session:${outsider}`))).status);
  expect([billing, stranger, forged, orgCells()]).toEqual([403, 403, [403, 403, 403], before]);

  const invented = `${cellName({ kind: "project", org, project: ids.make("ProjectId") })}/notes/${notesKey}`;
  const seen = yield* openWatch(watchOf(url, invented), session).pipe(Effect.flatMap((next) => next()), Effect.scoped);
  expect([seen?.event, seen?.frame, projectCells()]).toEqual(["frame", { seq: 0, state: { notes: [] } }, projectsBefore]);
}));

test("Work runs only while the team may work: in workerd every cell keeps time by the endpoints' clock, so a clock twin moved a day ahead wakes a cell at that time, whether its alarm was set before or after the move (spec/system/index.md, \"Time passes a minute at a time, never past a lease a box is still awake on\")", Effect.gen(function* () {
  const { stub: url } = yield* urls;
  const day = 24 * 60 * 60 * 1000;
  const twin = (body?: unknown) => Effect.promise(() =>
    fetch(endpoints.clock.replace(/\/clock$/, "/__twin/clock"), body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json() as Promise<{ readonly now: number }>));
  const lastNote = (prefix: string) => Effect.gen(function* () {
    const next = yield* openWatch(watchOf(url, projectNotes), session);
    const last = yield* next().pipe(
      Effect.map((event) => event?.frame?.state.notes.at(-1) ?? ""),
      Effect.repeat({ until: (note) => note.startsWith(prefix) }),
    );
    return Number(last.slice(prefix.length));
  }).pipe(Effect.scoped);

  const before = yield* twin();
  const due = before.now + 60 * 60 * 1000;
  yield* call(url, "notes_add", { org, project, text: `wake at ${due}` });
  const moved = yield* twin({ advance: day });
  const woke = yield* lastNote("woke at ").pipe(Effect.timeout("20 seconds"));
  expect([woke >= moved.now, moved.now - Date.now() > day - 60_000]).toEqual([true, true]);

  yield* call(url, "notes_add", { org, project, text: "when" });
  expect(yield* lastNote("at ")).toBeGreaterThanOrEqual(moved.now);
}));

test.provider("Work as a team: a deploy with a tool whose needs names no permission is refused while Alchemy plans it, before any Worker is uploaded (spec/identity/index.md, \"Each role may do what its row of the permission table says, and nothing else\")", (scratch) => Effect.gen(function* () {
  const main = yield* stubMain;
  const planned = yield* Effect.exit(scratch.plan(Cloudflare.Worker("ControlMisnamed", { main }, controlWorker([...stubAreas, misnamed], stubCredentials))));
  expect(Exit.isFailure(planned)).toBe(true);
  if (Exit.isFailure(planned)) expect(String(Cause.squash(planned.cause))).toMatch(/misnamed_build needs "build"/);
}));
