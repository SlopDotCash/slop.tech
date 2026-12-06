// spec/identity/index.md, "Story: Suspend an organization"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/billing/index.md, "Story: Know what everything costs"; spec/containers/index.md, "Story: Clean up after me"; spec/system/index.md, "Story: Work runs only while the organization may pay for it"
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, describe, expect, it } from "vitest";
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
        sendJson(res, 200, { tools: [{ name: "identity_exportRecord" }, { name: "identity_suspend" }] });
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
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_exportRecord") {
        sendJson(res, 200, { ok: true, replayed: 4, seq: 4 });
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

    const replayed = await execCli(["cells", "replay", "org:org_01", "--url", server.url, "--token", "staff_secret", "--area", "identity", "--from-seq", "1", "--json"]);
    expect(replayed.code).toBe(0);
    const replayCall = server.calls.find((c) => c.path === "/api/v1/tools/identity_exportRecord");
    expect(replayCall?.headers["idempotency-key"]).toMatch(/^cli-cells-replay-/);
    expect(replayCall?.json).toEqual({ org: "org_01", key: "identity", cell: "org:org_01", fromSeq: 1 });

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

  it('seed: resets and seeds twins and control demo org, members, projects, deal key, and wallet (spec/billing/index.md, "Story: Know what everything costs")', async () => {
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
      if (call.method === "POST" && call.path === "/stripe/v1/payment_intents") {
        expect(call.body).toContain("amount=5000");
        expect(call.body).toContain("payment_method=pm_card_visa");
        sendJson(res, 200, { id: "pi_seed_01", status: "succeeded", amount: 5000 });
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
      if (call.method === "POST" && call.path === "/__control/telegram/bot") {
        sendJson(res, 201, { ok: true, bot: { username: "acme_builders_bot" } });
        return;
      }
      if (call.method === "POST" && call.path === "/__control/webpush/subscriptions") {
        sendJson(res, 201, { ok: true, id: "wpsub_seed_01", endpoint: `${twins.url}/webpush/push/wpsub_seed_01` });
        return;
      }
      sendJson(res, 404, { error: `unexpected twin route ${call.method} ${call.path}` });
    });

    const control = await startServer((call, _req, res) => {
      if (call.path === "/api/v1/health") {
        sendJson(res, 200, { ok: true });
        return;
      }
      if (call.headers.authorization !== "Bearer seed_staff_token") {
        sendJson(res, 401, { error: "unauthorized" });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_signIn") {
        sendJson(res, 200, { orgId: "org_acme_01", slug: "acme-builders" });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/identity_invite") {
        sendJson(res, 200, { invited: true, ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/projects_create") {
        sendJson(res, 200, { projectId: "prj_01", ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/keys_issuePercent") {
        sendJson(res, 200, { code: "VC-DEMO-7Q2K", kind: "Percent", percent: 50 });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/billing_topUp") {
        sendJson(res, 200, { balanceCents: 5000 });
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
        readonly walletCents: number;
        readonly twins: { readonly stripeCustomerId: string; readonly webpushSubscriptionId: string };
        readonly control: { readonly members: readonly unknown[]; readonly projects: readonly unknown[] };
      };
    }).data;
    expect(data.reset).toBe(true);
    expect(data.walletCents).toBe(5000);
    expect(data.twins.stripeCustomerId).toBe("cus_seed_01");
    expect(data.twins.webpushSubscriptionId).toBe("wpsub_seed_01");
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
  });

  it('staff: manages orgs, suspend/reinstate, deal keys, margins (lowest first), and orphan cleanup (spec/identity/index.md, "Story: Suspend an organization"; spec/keys/index.md, "Story: Issue and revoke keys"; spec/containers/index.md, "Story: Clean up after me")', async () => {
    const server = await startServer((call, _req, res) => {
      if (call.headers.authorization !== "Bearer staff_secret") {
        sendJson(res, 403, { kind: "refused", why: { kind: "NotPermitted", needs: "Staff" } });
        return;
      }
      if (call.method === "GET" && call.path === "/api/v1/lists/orgs") {
        sendJson(res, 200, {
          orgs: [
            { id: "org_01", name: "Acme", suspended: false, balanceCents: 4200 },
            { id: "org_02", name: "AbuseCo", suspended: true, balanceCents: 0 },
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
      if (call.method === "GET" && call.path.startsWith("/api/v1/lists/keys")) {
        sendJson(res, 200, {
          keys: [
            { code: "VC-LAUNCH-7Q2K", kind: "Percent", percent: 50, status: "Active", usesLeft: 4, daysLeft: 29, label: "Launch week" },
          ],
        });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/keys_issuePercent") {
        const body = call.json as Record<string, unknown>;
        sendJson(res, 200, { code: "VC-LAUNCH-7Q2K", kind: "Percent", ...body });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/keys_issueUnlimited") {
        const body = call.json as Record<string, unknown>;
        sendJson(res, 200, { code: "VC-FREE-9K1M", kind: "Unlimited", ...body });
        return;
      }
      if (call.method === "POST" && call.path === "/api/v1/tools/keys_revoke") {
        sendJson(res, 200, { revoked: true, ...(call.json as Record<string, unknown>) });
        return;
      }
      if (call.method === "GET" && call.path.startsWith("/api/v1/lists/margins")) {
        sendJson(res, 200, {
          margins: [
            { org: "org_healthy", revenueCents: 12000, costCents: 9000, marginCents: 3000 },
            { org: "org_underwater", revenueCents: 2000, costCents: 4500, marginCents: -2500 },
            { org: "org_tight", revenueCents: 5000, costCents: 4800, marginCents: 200 },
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
      if (call.method === "POST" && call.path === "/api/v1/tools/containers_destroy") {
        sendJson(res, 200, { deleted: true, ...(call.json as Record<string, unknown>) });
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

    const suspended = await execCli(["staff", "suspend", "org_02", "--reason", "abuse", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(suspended.code).toBe(0);
    const suspendCall = server.calls.find((c) => c.path === "/api/v1/tools/identity_suspend");
    expect(suspendCall?.json).toEqual({ org: "org_02", reason: "abuse" });

    const reinstated = await execCli(["staff", "reinstate", "org_02", "--reason", "verified", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(reinstated.code).toBe(0);

    const invalidPercent = await execCli(["staff", "keys", "issue", "--kind", "percent", "--percent", "101", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(invalidPercent.code).toBe(2);

    const issuedPercent = await execCli([
      "staff",
      "keys",
      "issue",
      "--kind",
      "percent",
      "--percent",
      "50",
      "--uses",
      "5",
      "--days",
      "30",
      "--label",
      "Launch week",
      "--url",
      server.url,
      "--token",
      "staff_secret",
      "--json",
    ]);
    expect(issuedPercent.code).toBe(0);
    expect((issuedPercent.json as { readonly data: { readonly key: { readonly code: string } } }).data.key.code).toBe("VC-LAUNCH-7Q2K");

    const issuedUnlimited = await execCli([
      "staff",
      "keys",
      "issue",
      "--kind",
      "unlimited",
      "--allowance",
      "5000",
      "--uses",
      "2",
      "--days",
      "14",
      "--url",
      server.url,
      "--token",
      "staff_secret",
      "--json",
    ]);
    expect(issuedUnlimited.code).toBe(0);
    expect((issuedUnlimited.json as { readonly data: { readonly key: { readonly code: string } } }).data.key.code).toBe("VC-FREE-9K1M");

    const listedKeys = await execCli(["staff", "keys", "list", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(listedKeys.code).toBe(0);
    expect((listedKeys.json as { readonly data: { readonly keys: readonly unknown[] } }).data.keys).toHaveLength(1);

    const revoked = await execCli(["staff", "keys", "revoke", "VC-LAUNCH-7Q2K", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(revoked.code).toBe(0);

    const margins = await execCli(["staff", "margins", "--org", "org_01", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(margins.code).toBe(0);
    const marginCall = server.calls.find((c) => c.path.startsWith("/api/v1/lists/margins"));
    expect(marginCall?.path).toBe("/api/v1/lists/margins?org=org_01");
    const marginRows = (margins.json as { readonly data: { readonly margins: readonly { readonly org: string }[] } }).data.margins;
    expect(marginRows.map((row) => row.org)).toEqual(["org_underwater", "org_tight", "org_healthy"]);

    const orphans = await execCli(["staff", "cleanup", "orphans", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(orphans.code).toBe(0);
    expect((orphans.json as { readonly data: { readonly orphans: readonly unknown[] } }).data.orphans).toHaveLength(1);

    const deleted = await execCli(["staff", "cleanup", "orphans", "--delete", "sb_orphan_9", "--org", "org_01", "--project", "prj_01", "--url", server.url, "--token", "staff_secret", "--json"]);
    expect(deleted.code).toBe(0);
    const delCall = server.calls.find((c) => c.path === "/api/v1/tools/containers_destroy");
    expect(delCall?.json).toEqual({ org: "org_01", project: "prj_01", container: "sb_orphan_9", id: "sb_orphan_9" });
  });

  it('ledger diff: lists what was added, removed, renamed and changed between two commits of spec/lock.json, and against the working tree (spec/system/index.md, "Story: Work runs only while the organization may pay for it")', async () => {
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

  it('contract parity: every Control tool called by packages/cli exists in generated domain specs (spec/identity/index.md, "Story: Suspend an organization")', () => {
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
    expect(registered.size).toBeGreaterThanOrEqual(180);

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
      for (const match of text.matchAll(/"(identity_[a-zA-Z0-9_]+|keys_[a-zA-Z0-9_]+|billing_[a-zA-Z0-9_]+|projects_[a-zA-Z0-9_]+|containers_[a-zA-Z0-9_]+|staff_[a-zA-Z0-9_]+|cells_[a-zA-Z0-9_]+)"/g)) {
        if (match[1] !== undefined) called.push(match[1]);
      }
    }
    expect(called.length).toBeGreaterThan(0);
    const unknown = [...new Set(called)].filter((name) => !registered.has(name));
    expect(unknown).toEqual([]);
  });
});
