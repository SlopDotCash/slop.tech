// spec/identity/index.md, "Story: Suspend an account"; spec/billing/index.md, "Story: Choose a plan"; spec/containers/index.md, "Story: Clean up after me"; spec/system/index.md, "Story: Work runs only while the team may work"
import { execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { nativeHost, reconcile } from "../src/commands/native.ts";
import { devices } from "../src/native-device.ts";
import { NativeJob, nativeBudget, nativePrices } from "@repo/native";
import { Option, Schema } from "effect";
import { Socket } from "node:net";
import { checkSettings, digest, host, stageClient, type Build } from "../src/native-host.ts";
import fs from "node:fs";
import { createServer, IncomingMessage, ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it, vi } from "vitest";
import { commands, runCli } from "../src/index.ts";

interface CapturedCall {
  readonly method: string;
  readonly path: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly body: string;
  readonly json: unknown;
}

interface MockServer {
  readonly url: string;
  readonly calls: CapturedCall[];
  readonly close: () => Promise<void>;
}

const openServers: MockServer[] = [];
const tempDirs: string[] = [];

afterEach(async () => {
  while (openServers.length > 0) {
    const server = openServers.pop();
    if (server) await server.close();
  }
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  }
});

function parseMaybeJson(raw: string): unknown {
  if (raw.trim() === "") return undefined;
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

async function startServer(
  handler: (call: CapturedCall, req: IncomingMessage, res: ServerResponse) => void,
): Promise<MockServer> {
  const calls: CapturedCall[] = [];
  const server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => chunks.push(chunk));
    req.on("end", () => {
      const body = Buffer.concat(chunks).toString("utf8");
      const headers = Object.fromEntries(
        Object.entries(req.headers).map(([k, v]) => [k.toLowerCase(), Array.isArray(v) ? v.join(", ") : String(v ?? "")]),
      );
      const call: CapturedCall = {
        method: req.method ?? "GET",
        path: req.url ?? "/",
        headers,
        body,
        json: parseMaybeJson(body),
      };
      calls.push(call);
      handler(call, req, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const address = server.address();
  const port = typeof address === "object" && address !== null ? address.port : 0;
  const mock: MockServer = {
    url: `http://127.0.0.1:${String(port)}`,
    calls,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
  openServers.push(mock);
  return mock;
}

function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(payload));
}

const repoRoot = path.resolve(import.meta.dirname, "../../..");

async function execCli(argv: readonly string[], rootDir = repoRoot): Promise<{ readonly code: number; readonly out: string; readonly err: string; readonly json: unknown }> {
  let out = "";
  let err = "";
  const code = await runCli({
    argv,
    commands,
    rootDir,
    cwd: rootDir,
    io: {
      writeOut: (chunk) => {
        out += chunk;
      },
      writeErr: (chunk) => {
        err += chunk;
      },
    },
  });
  return { code, out, err, json: parseMaybeJson(out) };
}

function makeTempSqliteCell(dir: string, filename: string, cellName: string, options: { readonly mismatchSeq?: boolean } = {}): string {
  const filePath = path.join(dir, filename);
  const db = new DatabaseSync(filePath);
  try {
    db.exec(`
      create table cell (name text primary key);
      create table machine (area text, key text, state text not null, seq integer not null, primary key (area, key));
      create table log (area text, key text, seq integer, event text, by text, at integer, cause text, primary key (area, key, seq));
      create table outbox (id text primary key, kind text, target text, body text, due integer, attempts integer default 0);
      create table inbox (id text primary key, at integer);
      create table lease (id text primary key, holder text, until integer, epoch integer);
    `);
    db.prepare("insert into cell (name) values (?)").run(cellName);
    db.prepare("insert into machine (area, key, state, seq) values (?, ?, ?, ?)").run(
      "identity",
      "main",
      JSON.stringify({ suspended: false, members: 2 }),
      options.mismatchSeq ? 9 : 2,
    );
    db.prepare("insert into log (area, key, seq, event, by, at, cause) values (?, ?, ?, ?, ?, ?, ?)").run(
      "identity",
      "main",
      1,
      JSON.stringify({ type: "signIn" }),
      "Owner",
      1700000000000,
      null,
    );
    db.prepare("insert into log (area, key, seq, event, by, at, cause) values (?, ?, ?, ?, ?, ?, ?)").run(
      "identity",
      "main",
      2,
      JSON.stringify({ type: "invite" }),
      "Owner",
      1700000001000,
      null,
    );
    db.prepare("insert into outbox (id, kind, target, body, due, attempts) values (?, ?, ?, ?, ?, ?)").run(
      "out_1",
      "wire",
      "org:org_01",
      JSON.stringify({ type: "orgUpdated" }),
      1700000002000,
      0,
    );
    db.prepare("insert into inbox (id, at) values (?, ?)").run("in_1", 1700000000500);
    db.prepare("insert into lease (id, holder, until, epoch) values (?, ?, ?, ?)").run("lse_1", "runner-1", 1700000090000, 1);
  } finally {
    db.close();
  }
  return filePath;
}

describe("Ops CLI commands: cells, seed, and staff", () => {
  it('cells: health, list, inspect, replay over HTTP and local SQLite (spec/identity/index.md, "Story: Work as a team")', async () => {
    const server = await startServer((call, _req, res) => {
      if (call.path === "/api/v1/health") {
        sendJson(res, 200, { ok: true, region: "local" });
        return;
      }
      if (call.path === "/api/v1/tools") {
        sendJson(res, 200, { tools: [{ name: "identity_readOrg" }, { name: "identity_suspend" }] });
        return;
      }
      if (call.headers.authorization !== "Bearer staff_secret") {
        sendJson(res, 401, { error: "unauthorized" });
        return;
      }
      if (call.path === "/api/v1/lists/cells") {
        sendJson(res, 200, {
          cells: [
            { cell: "org:org_01", status: "active", machines: 3, outboxPending: 1 },
            { cell: "platform", status: "active", machines: 2, outboxPending: 0 },
          ],
        });
        return;
      }
      if (call.path.startsWith("/api/v1/lists/cells?")) {
        sendJson(res, 200, {
          cell: "org:org_01",
          machines: [{ area: "identity", key: "main", seq: 4 }],
          outbox: [{ id: "out_1", kind: "wire", attempts: 0 }],
        });
        return;
      }
      sendJson(res, 404, { error: "not found" });
    });

    const help = await execCli(["cells", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("--url");
    expect(help.out).toContain("--token");
    expect(help.out).toContain("--cell");

    const health = await execCli(["cells", "health", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(health.code).toBe(0);
    const healthData = (health.json as { readonly data: { readonly healthy: boolean; readonly toolCount: number } }).data;
    expect(healthData.healthy).toBe(true);
    expect(healthData.toolCount).toBe(2);

    const unauth = await execCli(["cells", "list", "--url", server.url, "--json"]);
    expect(unauth.code).toBe(1);

    const listed = await execCli(["cells", "list", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(listed.code).toBe(0);
    const listData = (listed.json as { readonly data: { readonly cells: readonly unknown[] } }).data;
    expect(listData.cells).toHaveLength(2);

    const inspected = await execCli(["cells", "inspect", "--url", server.url, "--token", "staff_secret", "--cell", "org:org_01", "--json"]);
    expect(inspected.code).toBe(0);
    const inspectData = (inspected.json as { readonly data: { readonly cell: string; readonly machines: readonly unknown[] } }).data;
    expect(inspectData.cell).toBe("org:org_01");
    expect(inspectData.machines).toHaveLength(1);

    const replayedOverHttp = await execCli(["cells", "replay", "org:org_01", "--url", server.url, "--token", "staff_secret", "--area", "identity", "--from-seq", "1", "--json"]);
    expect(replayedOverHttp.code).toBe(2);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vc-cli-cells-"));
    tempDirs.push(dir);
    const goodDb = makeTempSqliteCell(dir, "org_01.sqlite", "org:org_01");
    const badDb = makeTempSqliteCell(dir, "org_bad.sqlite", "org:org_bad", { mismatchSeq: true });

    const sqliteList = await execCli(["cells", "list", "--sqlite", dir, "--json"]);
    expect(sqliteList.code).toBe(0);
    expect((sqliteList.json as { readonly data: { readonly cells: readonly unknown[] } }).data.cells).toHaveLength(2);

    const sqliteInspect = await execCli(["cells", "inspect", "--sqlite", goodDb, "--json"]);
    expect(sqliteInspect.code).toBe(0);
    const sqData = (sqliteInspect.json as { readonly data: { readonly cell: string; readonly machines: readonly unknown[]; readonly inboxCount: number } }).data;
    expect(sqData.cell).toBe("org:org_01");
    expect(sqData.machines).toHaveLength(1);
    expect(sqData.inboxCount).toBe(1);

    const sqliteReplayOk = await execCli(["cells", "replay", "--sqlite", goodDb, "--json"]);
    expect(sqliteReplayOk.code).toBe(0);
    expect((sqliteReplayOk.json as { readonly data: { readonly replayedEvents: number } }).data.replayedEvents).toBe(2);

    const sqliteReplayBad = await execCli(["cells", "replay", "--sqlite", badDb, "--json"]);
    expect(sqliteReplayBad.code).toBe(1);
  });

  it('seed: resets and seeds twins, a demo team with invited people, and projects in the token\'s own space, the same ones on every run (spec/billing/index.md, "Story: Choose a plan"; spec/identity/index.md, "Story: Work as a team")', async () => {
    let nsExists = false;
    const twins = await startServer((call, _req, res) => {
      if (call.method === "POST" && call.path === "/__control/reset") {
        nsExists = false;
        sendJson(res, 200, { ok: true, reset: true });
        return;
      }
      if (call.method === "POST" && call.path === "/stripe/v1/customers") {
        expect(call.headers.authorization).toMatch(/^Bearer sk_test_/);
        sendJson(res, 200, { id: "cus_seed_01", object: "customer" });
        return;
      }
      if (call.method === "POST" && call.path.endsWith("/artifacts/namespaces")) {
        expect(call.headers.authorization).toBe("Bearer cf_twin_token");
        if (nsExists) {
          sendJson(res, 409, { success: false, errors: [{ code: 10201, message: "already exists" }] });
          return;
        }
        nsExists = true;
        sendJson(res, 200, { success: true, result: { name: "acme-builders" } });
        return;
      }
      if (call.method === "POST" && call.path.endsWith("/repos")) {
        sendJson(res, 200, { success: true, result: { name: "recipe-box" } });
        return;
      }
      sendJson(res, 404, { error: `unexpected twin route ${call.method} ${call.path}` });
    });

    const ownSpace = "org_01JDW000000000000000000001";
    const teams = new Set<string>();
    const created: Array<{ readonly org: string; readonly project: string }> = [];
    const control = await startServer((call, _req, res) => {
      if (call.path === "/api/v1/health") {
        sendJson(res, 200, { ok: true });
        return;
      }
      if (call.headers.authorization !== "Bearer seed_staff_token") {
        sendJson(res, 401, { error: "unauthorized" });
        return;
      }
      if (call.method === "GET" && call.path === "/api/v1/lists/spaces") {
        sendJson(res, 200, { items: [{ org: ownSpace, space: "Own", watched: "Owner", phase: "Active", suspended: 0 }] });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_makeSpace") {
        const org = (call.json as { readonly org: string }).org;
        const fresh = !teams.has(org);
        teams.add(org);
        sendJson(res, fresh ? 200 : 409, fresh ? { kind: "done" } : { kind: "refused", why: { kind: "Rejected", event: "makeSpace" } });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_invite") {
        sendJson(res, 200, { invited: true, ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/projects_create") {
        created.push(call.json as { readonly org: string; readonly project: string });
        sendJson(res, 200, { projectId: (call.json as { readonly project: string }).project, ...(call.json as Record<string, unknown>) });
        return;
      }
      sendJson(res, 404, { error: `unexpected control route ${call.method} ${call.path}` });
    });

    const help = await execCli(["seed", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("--control-url");
    expect(help.out).toContain("--twins-url");
    expect(help.out).toContain("--reset");

    const seeded = await execCli([
      "seed",
      "--control-url",
      control.url,
      "--twins-url",
      twins.url,
      "--token",
      "seed_staff_token",
      "--org",
      "Acme Builders",
      "--namespace",
      "seed-ns",
      "--reset",
      "--json",
    ]);
    expect(seeded.code).toBe(0);
    const data = (seeded.json as {
      readonly data: {
        readonly reset: boolean;
        readonly twins: { readonly stripeCustomerId: string };
        readonly control: { readonly members: readonly unknown[]; readonly projects: readonly unknown[] };
      };
    }).data;
    expect(data.reset).toBe(true);
    expect(data.twins.stripeCustomerId).toBe("cus_seed_01");
    expect(data.control.members).toHaveLength(3);
    expect(data.control.projects).toHaveLength(2);
    expect(twins.calls[0]?.path).toBe("/__control/reset");
    expect(twins.calls[0]?.headers["x-vibestack-namespace"]).toBe("seed-ns");

    const idempotent = await execCli([
      "seed",
      "--control-url",
      control.url,
      "--twins-url",
      twins.url,
      "--token",
      "seed_staff_token",
      "--org",
      "Acme Builders",
      "--json",
    ]);
    expect(idempotent.code).toBe(0);
    expect(teams.size).toBe(1);
    expect(created.every((project) => project.org === ownSpace && /^prj_[0-9A-HJKMNP-TV-Z]{26}$/.test(project.project))).toBe(true);
    expect(new Set(created.map((project) => project.project)).size).toBe(2);
  });

  it(`staff: manages orgs, suspend/reinstate, each person's margins (lowest first), and the orphan list (spec/identity/index.md, "Story: Suspend an account"; spec/billing/index.md, "Story: Watch each person's margin"; spec/containers/index.md, "Story: Clean up after me")`, async () => {
    const server = await startServer((call, _req, res) => {
      if (call.headers.authorization !== "Bearer staff_secret") {
        sendJson(res, 403, { kind: "refused", why: { kind: "NotPermitted", needs: "Staff" } });
        return;
      }
      if (call.method === "GET" && call.path === "/api/v1/lists/orgs") {
        sendJson(res, 200, {
          orgs: [
            { id: "org_01", name: "Acme", suspended: false },
            { id: "org_02", name: "AbuseCo", suspended: true },
          ],
        });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_suspend") {
        sendJson(res, 200, { ok: true, suspended: true, ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_reinstate") {
        sendJson(res, 200, { ok: true, suspended: false, ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "GET" && call.path.startsWith("/api/v1/lists/margins")) {
        sendJson(res, 200, {
          kind: "margins",
          items: [
            { person: "person_underwater", plan: "P20", period: 1, revenueCents: 2000, costCents: 4500, marginCents: -2500 },
            { person: "person_tight", plan: "P100", period: 1, revenueCents: 10000, costCents: 9800, marginCents: 200 },
            { person: "person_healthy", plan: "P200", period: 1, revenueCents: 20000, costCents: 9000, marginCents: 11000 },
          ],
        });
        return;
      }
      if (call.method === "GET" && call.path === "/api/v1/lists/orphans") {
        sendJson(res, 200, {
          orphans: [{ id: "sb_orphan_9", provider: "boat", kind: "sandbox", costCents: 340 }],
        });
        return;
      }
      sendJson(res, 404, { error: "not found" });
    });

    const help = await execCli(["staff", "--help"]);
    expect(help.code).toBe(0);
    expect(help.out).toContain("--url");
    expect(help.out).toContain("--token");

    const forbidden = await execCli(["staff", "orgs", "--url", server.url, "--token", "wrong", "--json"]);
    expect(forbidden.code).toBe(1);
    expect(forbidden.out).toContain("NotPermitted");

    const orgs = await execCli(["staff", "orgs", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(orgs.code).toBe(0);
    expect((orgs.json as { readonly data: { readonly orgs: readonly unknown[] } }).data.orgs).toHaveLength(2);

    const suspended = await execCli(["staff", "suspend", "person_02", "--reason", "abuse", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(suspended.code).toBe(0);
    const suspendCall = server.calls.find((c) => c.path === "/api/v1/tools/identity_suspend");
    expect(suspendCall?.json).toEqual({ person: "person_02", reason: "abuse" });

    const reinstated = await execCli(["staff", "reinstate", "person_02", "--reason", "verified", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(reinstated.code).toBe(0);

    const margins = await execCli(["staff", "margins", "--person", "person_01", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(margins.code).toBe(0);
    const marginCall = server.calls.find((c) => c.path.startsWith("/api/v1/lists/margins"));
    expect(marginCall?.path).toBe("/api/v1/lists/margins?person=person_01");
    const marginRows = (margins.json as { readonly data: { readonly margins: readonly { readonly person: string }[] } }).data.margins;
    expect(marginRows.map((row) => row.person)).toEqual(["person_underwater", "person_tight", "person_healthy"]);

    const orphans = await execCli(["staff", "cleanup", "orphans", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(orphans.code).toBe(0);
    expect((orphans.json as { readonly data: { readonly orphans: readonly unknown[] } }).data.orphans).toHaveLength(1);

  });

  it('ledger diff: lists what was added, removed, renamed and changed between two commits of spec/lock.json, and against the working tree (spec/system/index.md, "Story: Work runs only while the team may work")', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vc-ledger-"));
    tempDirs.push(dir);
    const git = (...args: readonly string[]) => execFileSync("git", ["-C", dir, "-c", "user.name=ledger", "-c", "user.email=ledger@example.test", "-c", "commit.gpgsign=false", ...args], { stdio: "ignore" });
    const record = (specs: Record<string, Record<string, readonly string[]>>, unproved: Record<string, { readonly text: string; readonly unproved: readonly string[] }>, contracts: Record<string, string>) => {
      fs.mkdirSync(path.join(dir, "spec"), { recursive: true });
      fs.writeFileSync(path.join(dir, "spec/lock.json"), JSON.stringify({ version: 1, specs, contracts, unproved }, null, 2));
    };
    const commit = (message: string) => {
      git("add", "spec/lock.json");
      git("commit", "-q", "-m", message);
    };
    const orders = "spec/orders/index.md";
    git("init", "-q");
    record(
      {
        [orders]: {
          "@document": ["d1"],
          "## Story: Check out": ["s1"],
          "Story: Check out / A draft can be submitted": ["p1", "m1", "r1"],
          "Story: Check out / A paid order is kept": ["p2", "m2"],
          "Story: Check out / An order has a total": ["p3", "m3", "r3"],
          "Story: Check out / A refund is recorded": ["p4", "m4"],
        },
      },
      { orders: { text: "accepted", unproved: ["submit_preserves_inv"] } },
      { "src/money.ts": "c1" },
    );
    commit("base");
    record(
      {
        [orders]: {
          "@document": ["d1"],
          "## Story: Check out": ["s2"],
          "Story: Check out / Only a non-empty draft can be submitted": ["p1", "m1", "r1"],
          "Story: Check out / An order has a total": ["p3b", "m3", "r3b"],
          "Story: Check out / A refund is recorded": ["p4", "m4b"],
        },
        "spec/design/index.md": { "@document": ["d2"] },
      },
      {},
      { "src/money.ts": "c2", "src/tax.ts": "c3" },
    );
    commit("head");

    const diffed = await execCli(["ledger", "diff", "HEAD~1", "HEAD", "--json"], dir);
    record({}, {}, {});
    const againstTree = await execCli(["ledger", "diff", "HEAD", "--json"], dir);
    const listed = await execCli(["ledger", "diff", "HEAD~1", "HEAD"], dir);
    const unknownCommit = await execCli(["ledger", "diff", "no-such-commit", "--json"], dir);
    const noBase = await execCli(["ledger", "diff", "--json"], dir);

    const rule = (heading: string) => ({ subject: "rule", spec: orders, story: "Story: Check out", heading });
    expect([diffed.code, diffed.json]).toEqual([0, {
      ok: true,
      command: "ledger",
      data: {
        base: "HEAD~1",
        head: "HEAD",
        changes: [
          { change: "renamed", item: rule("Only a non-empty draft can be submitted"), was: rule("A draft can be submitted") },
          { change: "removed", item: rule("A paid order is kept") },
          { change: "added", item: { subject: "document", spec: "spec/design/index.md" } },
          { change: "changed", item: { subject: "story", spec: orders, heading: "Story: Check out" }, moved: ["prose"] },
          { change: "changed", item: rule("An order has a total"), moved: ["prose", "relied"] },
          { change: "changed", item: rule("A refund is recorded"), moved: ["model"] },
        ],
        contracts: { added: ["src/tax.ts"], removed: [], changed: ["src/money.ts"] },
        unproved: { added: [], removed: ["orders: submit_preserves_inv"] },
      },
    }]);
    const tree = (againstTree.json as { readonly data: { readonly head: string; readonly changes: ReadonlyArray<{ readonly change: string }> } }).data;
    expect([tree.head, tree.changes.map((entry) => entry.change)]).toEqual(["working tree", ["removed", "removed", "removed", "removed", "removed", "removed"]]);
    expect(listed.out).toContain("renamed rule     spec/orders/index.md  Story: Check out / Only a non-empty draft can be submitted  (was spec/orders/index.md  Story: Check out / A draft can be submitted)");
    expect([unknownCommit.code, noBase.code]).toEqual([1, 2]);
  });

  it('contract parity: every Control tool called by packages/cli exists in generated domain specs (spec/identity/index.md, "Story: Suspend an account")', () => {
    const packagesDir = path.join(repoRoot, "packages");
    const registered = new Set<string>();
    for (const pkg of fs.readdirSync(packagesDir)) {
      const genDir = path.join(packagesDir, pkg, "gen");
      if (!fs.existsSync(genDir)) continue;
      for (const file of fs.readdirSync(genDir)) {
        if (!file.endsWith(".ts") || file.startsWith("_") || file.endsWith(".conformance.ts")) continue;
        const text = fs.readFileSync(path.join(genDir, file), "utf8");
        for (const match of text.matchAll(/"fullName"\s*:\s*"([^"]+)"/g)) {
          if (match[1] !== undefined) registered.add(match[1]);
        }
      }
    }
    expect(registered.size).toBeGreaterThanOrEqual(80);

    const commandsDir = path.join(repoRoot, "packages", "cli", "src", "commands");
    const called: string[] = [];
    for (const file of fs.readdirSync(commandsDir)) {
      if (!file.endsWith(".ts")) continue;
      const text = fs.readFileSync(path.join(commandsDir, file), "utf8");
      for (const match of text.matchAll(/callControlTool\([\s\S]{0,160}?"([a-z]+_[a-zA-Z0-9_]+)"/g)) {
        if (match[1] !== undefined) called.push(match[1]);
      }
      for (const match of text.matchAll(/\/api\/v1\/tools\/([a-z]+_[a-zA-Z0-9_]+)/g)) {
        if (match[1] !== undefined) called.push(match[1]);
      }
      for (const match of text.matchAll(/"(identity_[a-zA-Z0-9_]+|billing_[a-zA-Z0-9_]+|projects_[a-zA-Z0-9_]+|containers_[a-zA-Z0-9_]+|staff_[a-zA-Z0-9_]+|cells_[a-zA-Z0-9_]+)"/g)) {
        if (match[1] !== undefined) called.push(match[1]);
      }
    }
    expect(called.length).toBeGreaterThan(0);
    const unknown = [...new Set(called)].filter((name) => !registered.has(name));
    expect(unknown).toEqual([]);
  });
});

it('Run an authenticated packaging host and replay one immutable job (spec/builds/index.md, "Story: Create the app")', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "runner-"));
  tempDirs.push(dir);
  const configFile = path.join(dir, "host.json");
  const template = path.join(dir, "template");
  fs.mkdirSync(template);
  const token = "runner-authentication-key-for-testing";
  const signing = { ASC_PRIVATE_KEY: "secret-never-in-logs-or-job" };
  const identity = { org: "org_a", project: "prj_a", appId: "com.example.checked",
    target: host === "macos" ? "ios" : host === "windows" ? "windows" : "android" };
  const config = checkSettings({
    origin: "http://127.0.0.1:8197", directory: path.join(dir, "results"),
    profiles: [{ ...identity, template, signing }],
  });
  fs.writeFileSync(configFile, JSON.stringify(config));
  const report = await execCli(["native", "--config", configFile, "--json"]);
  expect(report.code).toBe(0);
  expect(report.out).not.toContain(signing.ASC_PRIVATE_KEY);
  const checked = await execCli(["native", "--config", configFile, "--verify", "--json"]);
  expect(checked.code).toBe(1);
  expect(checked.out + checked.err).toContain("preview device");
  expect(checked.out + checked.err).not.toContain(signing.ASC_PRIVATE_KEY);
  const files = [{ path: "/index.html", base64: Buffer.from("<main>Current version</main>").toString("base64") }];
  const verifyClient = await stageClient(files, path.join(dir, "dist"));
  const index = path.join(dir, "dist/index.html");
  expect(fs.readFileSync(index, "utf8")).toBe("<main>Current version</main>");
  await verifyClient();
  fs.writeFileSync(index, "Old shell build");
  await expect(verifyClient()).rejects.toThrow();
  fs.rmSync(index);
  await expect(verifyClient()).rejects.toThrow();
  const invalid = [{ ...files[0], path: "../escaped" }];
  await expect(stageClient(invalid, path.join(dir, "invalid"))).rejects.toThrow();
  expect(fs.existsSync(path.join(dir, "escaped"))).toBe(false);
  const input = { ...identity, platform: host, ref: "a".repeat(40), version: "1.0.2", build: 2,
    budget: nativeBudget("build", JSON.stringify([nativePrices.tariff, "build", "build-2"])),
    unsigned: true, clientReference: "review-2", files: invalid, signingSecrets: signing };
  const id = digest("/v1/jobs\nbuild-2");
  const callbackKey = "a-different-verified-webhook-key-for-testing";
  const open = async () => {
    const server = await nativeHost(config, token, callbackKey);
    await new Promise<void>((accept, reject) => server.once("error", reject).listen(0, "127.0.0.1", accept));
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Missing runner address");
    const url = "http://127.0.0.1:" + address.port;
    const call = (resource: string, data?: unknown) => fetch(url + "/v1/" + resource, {
      method: data === undefined ? "GET" : "POST",
      headers: { authorization: "Bearer " + token, "idempotency-key": "build-2" },
      body: JSON.stringify(data),
    });
    const close = () => new Promise<void>((accept, reject) => server.close((err) => err ? reject(err) : accept()));
    return { url, call, close };
  };
  const runner = await open();
  try {
    expect((await fetch(runner.url + "/v1/jobs/" + id)).status).toBe(401);
    expect((await runner.call("jobs", { ...input, project: "another" })).status).toBe(400);
    expect(await (await runner.call("pricing")).json()).toEqual(nativePrices);
    expect((await runner.call("jobs", { ...input, budget: undefined })).status).toBe(400);
    expect((await runner.call("jobs", { ...input, budget: { ...input.budget, maxSeconds: 1801 } })).status).toBe(400);
    expect((await runner.call("jobs", { ...input, budget: { ...input.budget, buyerMicro: 0 } })).status).toBe(400);
    expect((await runner.call("jobs", { ...input, budget: { ...input.budget, operation: "another" } })).status).toBe(400);
    const created = await runner.call("jobs", input);
    expect(created.status).toBe(202);
    const createdJob = Schema.decodeUnknownSync(Schema.Struct({
      ...NativeJob.fields, version: Schema.String, startedAt: Schema.Int, deadlineAt: Schema.Int,
    }))(await created.json());
    expect(createdJob).toMatchObject({ ...identity, id, platform: host, clientReference: input.clientReference,
      ref: input.ref, build: 2, unsigned: true, version: input.version, billedSeconds: 0, secretReleased: false,
      artifacts: [], status: "running", budget: input.budget });
    expect(createdJob.deadlineAt - createdJob.startedAt).toBe(1_800_000);
    expect((await runner.call("jobs", { ...input, files })).status).toBe(409);
    expect((await runner.call("release-status", {})).status).toBe(401);
    await vi.waitFor(async () => expect(await (await runner.call("jobs/" + id)).json()).toMatchObject({ id, status: "failed", artifacts: [] }), { timeout: 15000 });
    expect((await runner.call("jobs/" + id + "/releases", {})).status).toBe(409);
    expect((await runner.call("jobs/" + id + "/expire", {})).status).toBe(200);
    expect(fs.existsSync(path.join(config.directory, id))).toBe(false);
  } finally {
    await runner.close();
  }
  const releasedJob = digest("previously packaged");
  const receipt = digest("submission that was being reviewed at restart");
  const checksum = digest("previously signed binary");
  const snapJob = digest("archived Linux job");
  const snapReceipt = digest("candidate whose upload timed out");
  const saved = new DatabaseSync(path.join(config.directory, "runner.sqlite"));
  try {
    const archived = { ...identity, id: releasedJob, platform: host, clientReference: input.clientReference,
      ref: input.ref, build: 2, unsigned: false, version: input.version, billedSeconds: 1, secretReleased: false,
      artifacts: [], status: "cancelled" };
    const insert = saved.prepare("INSERT INTO request (id, fingerprint, result) VALUES (?, ?, ?)");
    insert.run(releasedJob, digest("package"), JSON.stringify(archived));
    insert.run(receipt, releasedJob, null);
    const track = host === "macos" ? "AppStore" : host === "windows" ? "MicrosoftStore" : "GooglePlay";
    const submission = saved.prepare("INSERT INTO submission(id,jobId,track,sha256,idempotencyKey) VALUES (?,?,?,?,?)");
    submission.run(receipt, releasedJob, track, checksum, "approved-second-build");
    insert.run(snapJob, digest("snap"), JSON.stringify({ ...archived, id: snapJob, target: "linux", platform: "linux" }));
    insert.run(snapReceipt, snapJob, null);
    submission.run(snapReceipt, snapJob, "SnapCandidate", checksum, "approved-candidate");
  } finally {
    saved.close();
  }
  const restarted = await open();
  try {
    const report = async (status: string, sha256 = checksum, age = 0) => {
      const body = JSON.stringify({ type: "release.updated", job: { id: releasedJob, clientReference: input.clientReference },
        release: { status, id: receipt, sha256 } });
      const t = Math.floor(Date.now() / 1000) - age;
      const signature = createHmac("sha256", callbackKey).update(t + "." + body).digest("hex");
      return fetch(restarted.url + "/v1/release-status", {
        method: "POST", headers: { authorization: "Bearer " + token, "x-runners-signature": "t=" + t + ",v1=" + signature }, body,
      });
    };
    const list = "jobs/" + releasedJob + "/releases";
    expect(await (await restarted.call(list)).json()).toMatchObject({ receipts: [{ id: receipt, status: "unconfirmed" }] });
    expect((await report("released", checksum, 301)).status).toBe(401);
    expect((await report("released", digest("other build"))).status).toBe(409);
    expect((await report("in_review")).status).toBe(200);
    const released = await reconcile(Number(new URL(restarted.url).port), JSON.stringify({
      type: "release.updated", job: { id: releasedJob, clientReference: input.clientReference },
      release: { status: "released", id: receipt, sha256: checksum },
    }), token, callbackKey);
    expect(released).toMatchObject({ id: receipt, status: "released" });
    expect((await report("rejected")).status).toBe(409);
    expect(await (await restarted.call(list + "/" + receipt)).json()).toMatchObject({ id: receipt, status: "released" });
    expect(await (await restarted.call("jobs?org=org_b&project=prj_a&target=" + identity.target)).json()).toEqual({ jobs: [] });
    const candidate = (revision?: string) => reconcile(Number(new URL(restarted.url).port), JSON.stringify({
      type: "release.updated", job: { id: snapJob, clientReference: input.clientReference },
      release: { status: "released", id: snapReceipt, sha256: checksum, revision },
    }), token, callbackKey);
    await expect(candidate()).rejects.toThrow();
    await expect(candidate("latest")).rejects.toThrow();
    expect(await candidate("42")).toMatchObject({ id: snapReceipt, status: "released", revision: "42" });
    await expect(candidate("43")).rejects.toThrow();
    expect(await candidate()).toMatchObject({ revision: "42" });
    const replay = await restarted.call("jobs", input);
    expect(replay.status).toBe(200);
    expect(await replay.json()).toMatchObject({ id, status: "cancelled", artifacts: [] });
  } finally {
    await restarted.close();
  }

  if (host === "linux" || host === "macos") {
    const profile = { ...identity, template, target: host, device: "adapter:vc-preview-ci" };
    const sessions = devices(checkSettings({ ...config, profiles: [profile] }));
    fs.writeFileSync(path.join(template, "preview"), [
      "#!/bin/sh",
      "set -eu",
      'test "$4" = vc-preview-ci',
      'case "$1" in',
      'launch) cp "$5" "$5.active" ;;',
      'capture) cat "$5.active" ;;',
      'close) rm "$5.active" ;;',
      '*) exit 1 ;;',
      "esac",
    ].join("\n"), { mode: 0o700 });
    const name = host === "macos" ? "macos-2.dmg" : "linux-2.AppImage";
    const file = path.join(config.directory, id, name);
    fs.mkdirSync(path.dirname(file));
    const frame = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAwUBAScY42YAAAAASUVORK5CYII=", "base64");
    fs.writeFileSync(file, frame);
    const sha256 = digest(frame);
    const job: Build = { ...input, target: host, platform: host };
    const lookup = () => Option.some({ ...job, status: "succeeded", artifacts: [{ name, sha256, url: config.origin + "/" + name }] });
    const preview = { budget: nativeBudget("preview", "preview-first"), target: host, platform: "desktop", clientReference: input.clientReference, jobId: id, artifactName: name, sha256, idleTimeoutSeconds: 60 };
    await expect(sessions.open("invalid", { ...preview, sha256: "invalid" }, lookup)).rejects.toThrow();
    const session = await sessions.open("first", preview, lookup);
    expect((await sessions.open("first", preview, lookup)).streamUrl).toBe(session.streamUrl);
    expect(sessions.current(id)?.id).toBe("first");
    await expect(sessions.open("other", preview, lookup)).rejects.toThrow();
    const view = async () => {
      const socket = new Socket();
      try {
        const response = new ServerResponse(new IncomingMessage(socket));
        await sessions.view(new URL(session.streamUrl).pathname, response);
        return response.statusCode;
      } finally {
        socket.destroy();
      }
    };
    expect(await view()).toBe(200);
    await expect(sessions.end("first", "other")).rejects.toThrow();
    await Promise.all([sessions.end("first", id), sessions.end("first", id)]);
    expect(await view()).toBe(410);
    expect(sessions.active(id)).toBe(false);
    expect(fs.existsSync(file + ".active")).toBe(false);
    await sessions.open("second", preview, lookup);
    fs.rmSync(file + ".active");
    await expect(sessions.end("second", id)).rejects.toThrow();
    expect(sessions.active(id)).toBe(false);
    expect(sessions.current(id)).toBeUndefined();
  }
}, 30_000);

it('Install native Actions, verify the file and protect local edits (spec/builds/index.md, "GitHub native execution keeps its authority and costs no Slop credits")', async () => {
  const project = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "slop-workflow-")));
  const cli = (...flags: string[]) => execCli(["github-actions", "--directory", project, "--json", ...flags]);
  const file = path.join(project, ".github/workflows/slop-native.yml");
  try {
    fs.writeFileSync(path.join(project, "package.json"), "{}");
    expect((await cli("--check")).code).not.toBe(0);
    expect(fs.existsSync(file)).toBe(false);
    expect((await cli()).json).toMatchObject({ ok: true, data: [{ created: true, path: file }] });
    expect((await cli("--check")).code).toBe(0);
    const previous = fs.readFileSync(file);
    fs.appendFileSync(file, "\n");
    expect((await cli()).code).not.toBe(0);
    expect(fs.readFileSync(file)).toEqual(Buffer.concat([previous, Buffer.from("\n")]));
    fs.rmSync(path.join(project, ".github"), { recursive: true });
    fs.symlinkSync(project, path.join(project, ".github"), "dir");
    expect((await cli()).code).not.toBe(0);
    expect(fs.existsSync(path.join(project, "workflows"))).toBe(false);
  } finally {
    fs.rmSync(project, { recursive: true, force: true });
  }
});
