// spec/delivery/index.md, "Story: Nothing is lost and nothing is taken twice"
import { Option, Schema } from "effect";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defineCommand, type CommandResult } from "../runner.ts";

interface HttpResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly json: unknown;
}

interface SqliteCellSummary {
  readonly file: string;
  readonly cell: string;
  readonly machines: number;
  readonly logCount: number;
  readonly outboxPending: number;
  readonly inboxCount: number;
  readonly leaseRows: number;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function parseJsonSafe(text: string): unknown {
  if (text.trim() === "") return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function resolveBaseUrl(flagUrl: string | undefined): string | undefined {
  const raw = (flagUrl ?? process.env.VC_CONTROL_URL ?? "http://127.0.0.1:8787").trim();
  if (raw === "") return undefined;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return undefined;
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return undefined;
  }
}

function resolveToken(flagToken: string | undefined): string | undefined {
  const raw = (flagToken ?? process.env.VC_STAFF_TOKEN ?? process.env.VC_API_TOKEN ?? "").trim();
  return raw === "" ? undefined : raw;
}

function formatErrorMessage(status: number, body: unknown, fallback: string): string {
  const rec = asRecord(body);
  if (rec !== undefined) {
    if (typeof rec.error === "string" && rec.error !== "") return `${fallback} (HTTP ${String(status)}): ${rec.error}`;
    if (typeof rec.message === "string" && rec.message !== "") return `${fallback} (HTTP ${String(status)}): ${rec.message}`;
    const why = asRecord(rec.why);
    if (why !== undefined && typeof why.kind === "string") {
      const detail = typeof why.issues === "string" ? `: ${why.issues}` : typeof why.needs === "string" ? `: needs ${why.needs}` : "";
      return `${fallback} (HTTP ${String(status)}): ${why.kind}${detail}`;
    }
  }
  return `${fallback} (HTTP ${String(status)})`;
}

async function requestJson(url: string, token?: string): Promise<{ readonly ok: true; readonly res: HttpResponse } | { readonly ok: false; readonly message: string }> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (token !== undefined) headers.authorization = `Bearer ${token}`;
  try {
    const response = await fetch(url, { headers });
    const text = await response.text();
    return {
      ok: true,
      res: {
        ok: response.ok,
        status: response.status,
        json: parseJsonSafe(text),
      },
    };
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : String(error);
    return { ok: false, message: `Could not reach ${url}: ${detail}` };
  }
}

function tableExists(db: DatabaseSync, name: string): boolean {
  const row = db.prepare("select name from sqlite_master where type = 'table' and name = ?").get(name) as { readonly name?: string } | undefined;
  return row?.name === name;
}

function countTable(db: DatabaseSync, name: string): number {
  if (!tableExists(db, name)) return 0;
  const row = db.prepare(`select count(*) as total from ${name}`).get() as { readonly total?: number } | undefined;
  return Number(row?.total ?? 0);
}

function discoverSqliteFiles(targetPath: string): readonly string[] {
  const resolved = path.resolve(targetPath);
  if (!fs.existsSync(resolved)) return [];
  const stat = fs.statSync(resolved);
  if (stat.isFile()) return [resolved];
  if (!stat.isDirectory()) return [];
  return fs
    .readdirSync(resolved, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(?:sqlite|sqlite3|db)$/i.test(entry.name))
    .map((entry) => path.join(resolved, entry.name))
    .sort();
}

const ulid = "[0-9A-HJKMNP-TV-Z]{26}";
const project = `org_${ulid}/prj_${ulid}`;
const cellName = new RegExp(`^(platform|org:org_${ulid}|person:per_${ulid}|cache:(public|org_${ulid})|project:${project}|thread:${project}/thr_${ulid}|container:${project}/ctr_${ulid})$`);
const id = (prefix: string) => Schema.String.check(Schema.isPattern(new RegExp(`^${prefix}_${ulid}$`)));
const org = id("org");
const projectRef = { org, project: id("prj") };
const cellRef = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("platform") }),
  Schema.Struct({ kind: Schema.Literal("org"), org }),
  Schema.Struct({ kind: Schema.Literal("project"), ...projectRef }),
  Schema.Struct({ kind: Schema.Literal("thread"), ...projectRef, thread: id("thr") }),
  Schema.Struct({ kind: Schema.Literal("container"), ...projectRef, container: id("ctr") }),
  Schema.Struct({ kind: Schema.Literal("person"), person: id("per") }),
  Schema.Struct({ kind: Schema.Literal("cache"), scope: Schema.Union([org, Schema.Literal("public")]) }),
]);

function nameOf(ref: typeof cellRef.Type): string {
  switch (ref.kind) {
    case "platform": return "platform";
    case "org": return `org:${ref.org}`;
    case "project": return `project:${ref.org}/${ref.project}`;
    case "thread": return `thread:${ref.org}/${ref.project}/${ref.thread}`;
    case "container": return `container:${ref.org}/${ref.project}/${ref.container}`;
    case "person": return `person:${ref.person}`;
    case "cache": return `cache:${ref.scope}`;
  }
}

function readCell<T>(file: string, read: (db: DatabaseSync, cell: string) => T): T | undefined {
  const db = new DatabaseSync(file, { readOnly: true });
  try {
    db.exec("BEGIN");
    if (!tableExists(db, "cell")) return undefined;
    const [first, extra] = db.prepare("SELECT name FROM cell LIMIT 2").all();
    if (extra || typeof first?.name !== "string" || !cellName.test(first.name)) return undefined;
    return read(db, first.name);
  } finally {
    db.close();
  }
}

function readSqliteSummary(file: string): SqliteCellSummary | undefined {
  return readCell(file, (db, cell) => ({
    file, cell,
    machines: countTable(db, "machine"),
    logCount: countTable(db, "log"),
    outboxPending: countTable(db, "outbox"),
    inboxCount: countTable(db, "inbox"),
    leaseRows: countTable(db, "lease"),
  }));
}

function withSnapshot(target: string, requested: string | undefined, read: (snapshot: Snapshot) => CommandResult): CommandResult {
  const matches = discoverSqliteFiles(target).flatMap((file) => {
    const cell = readCell(file, (_db, name) => name);
    return cell && (requested === undefined || requested === cell) ? [{ file, cell }] : [];
  });
  if (!matches.length) return { ok: false, message: "No matching cell. Check the database and exact cell name." };
  if (matches.length !== 1) return { ok: false, message: "Multiple matching cells. Select one database file with --sqlite." };
  const [{ file, cell }] = matches;
  const result = readCell(file, (db, name) => name === cell ? read({ db, file, cell }) : undefined);
  return result ?? { ok: false, message: "Cell identity changed. Select the snapshot again." };
}

interface Snapshot {
  readonly db: DatabaseSync;
  readonly file: string;
  readonly cell: string;
}

const position = { area: Schema.NonEmptyString, key: Schema.String, seq: Schema.Int.check(Schema.isGreaterThan(0)) };
const isMachine = Schema.is(Schema.Struct({ ...position, state: Schema.String }));
const isLog = Schema.is(Schema.Struct({
  ...position, event: Schema.String, by: Schema.String, at: Schema.Natural, cause: Schema.String,
}));
const isEvent = Schema.is(Schema.Struct({ type: Schema.NonEmptyString }));
const isCause = Schema.is(Schema.Struct({
  ...position, seq: Schema.Natural, cell: cellRef, at: Schema.optionalKey(Schema.Natural),
}));

function machineRows(db: DatabaseSync, area?: string) {
  return area === undefined
    ? db.prepare("SELECT area, key, state, seq FROM machine ORDER BY area, key").iterate()
    : db.prepare("SELECT area, key, state, seq FROM machine WHERE area = ? ORDER BY key").iterate(area);
}

function inspectSqliteCell({ db, cell, file }: Snapshot, area?: string): CommandResult {
  const machines = Array.from(machineRows(db, area), (row) => {
    if (!isMachine(row)) throw new Error("Invalid machine row.");
    return { ...row, state: parseJsonSafe(row.state) ?? row.state };
  });
  const rows = area === undefined
    ? db.prepare("SELECT area, key, seq, event, by, at FROM log ORDER BY at DESC, seq DESC LIMIT 50").all()
    : db.prepare("SELECT area, key, seq, event, by, at FROM log WHERE area = ? ORDER BY at DESC, seq DESC LIMIT 50").all(area);
  const log = rows.map((row) => ({ ...row, event: typeof row.event === "string" ? parseJsonSafe(row.event) ?? row.event : row.event }));
  if (area !== undefined && !log.length && !machines.length) return { ok: false, message: "No records in this area." };
  const outbox = db.prepare("SELECT id, kind, target, due, attempts FROM outbox ORDER BY due, id LIMIT 50").all();
  const outboxPending = countTable(db, "outbox");
  const leases = db.prepare("SELECT id, holder, until, epoch FROM lease ORDER BY until").all();
  const inboxCount = countTable(db, "inbox");
  return {
    ok: true,
    data: { mode: "sqlite", file, cell, machines, log, outbox, outboxPending, inboxCount, leases },
    lines: [
      `cell ${cell} (sqlite: ${file})`,
      `  machines:${machines.length}  outbox:${outboxPending}  inbox:${inboxCount}  lease rows:${leases.length}`,
      ...machines.map((m) => `  - ${m.area}/${m.key}  seq:${m.seq}`),
    ],
  };
}

function verifyLog({ db, cell, file }: Snapshot, area: string | undefined, fromSeq: number): CommandResult {
  const erased = db.prepare("SELECT 1 FROM row WHERE area = '~kit' AND kind = 'erased' LIMIT 1").get();
  if (erased) return { ok: false, message: "This cell was purged. A complete log is unavailable." };
  const heads = new Map<string, { seq: number; seen: number }>();
  for (const machine of machineRows(db, area)) {
    if (!isMachine(machine) || !asRecord(parseJsonSafe(machine.state))) throw new Error("Invalid machine state or sequence.");
    const id = JSON.stringify([machine.area, machine.key]);
    if (heads.has(id)) throw new Error(`Duplicate machine ${id}.`);
    heads.set(id, { seq: machine.seq, seen: 0 });
  }
  const rows = area === undefined
    ? db.prepare("SELECT area, key, seq, event, by, at, cause FROM log ORDER BY area, key, seq").iterate()
    : db.prepare("SELECT area, key, seq, event, by, at, cause FROM log WHERE area = ? ORDER BY key, seq").iterate(area);
  let eventsChecked = 0;
  for (const row of rows) {
    if (!isLog(row)) throw new Error("Invalid log row.");
    const id = JSON.stringify([row.area, row.key]);
    const head = heads.get(id);
    if (!head) throw new Error(`No machine for log ${id}.`);
    if (row.seq !== head.seen + 1) throw new Error(`${id} expected sequence ${head.seen + 1}, found ${row.seq}.`);
    head.seen = row.seq;
    if (row.seq < fromSeq) continue;
    const cause = parseJsonSafe(row.cause);
    if (!isEvent(parseJsonSafe(row.event)) || parseJsonSafe(row.by) === undefined || !isCause(cause) ||
        (cause.area.startsWith("~") && nameOf(cause.cell) !== cell)) {
      throw new Error(`Invalid log entry for ${id} at sequence ${row.seq}.`);
    }
    eventsChecked++;
  }
  for (const [id, { seq, seen }] of heads) {
    if (seq !== seen) throw new Error(`${id} machine sequence ${seq} differs from the last log sequence ${seen}.`);
  }
  if (!eventsChecked) return { ok: false, message: "No events in the selected area and sequence range." };
  return {
    ok: true,
    data: { mode: "sqlite", file, cell, area, fromSeq, eventsChecked, machinesChecked: heads.size },
    lines: [`Log structure consistent for ${cell} from sequence ${fromSeq}. Checked ${eventsChecked} events and ${heads.size} machines.`],
  };
}

async function runHealth(baseUrl: string, token: string | undefined): Promise<CommandResult> {
  const health = await requestJson(`${baseUrl}/api/v1/health`, token);
  if (!health.ok) return { ok: false, message: health.message, exitCode: 1 };
  if (!health.res.ok) {
    return { ok: false, message: formatErrorMessage(health.res.status, health.res.json, "Health check failed"), exitCode: 1, data: health.res.json };
  }
  const tools = await requestJson(`${baseUrl}/api/v1/tools`, token);
  const toolRecords = tools.ok && tools.res.ok && Array.isArray(asRecord(tools.res.json)?.tools)
    ? (asRecord(tools.res.json)?.tools as readonly unknown[])
    : [];
  const toolNames = toolRecords
    .map((entry) => asRecord(entry)?.name)
    .filter((name): name is string => typeof name === "string");
  const data = {
    url: baseUrl,
    healthy: true,
    status: health.res.status,
    health: health.res.json ?? { ok: true },
    toolCount: toolNames.length,
    tools: toolNames,
  };
  return {
    ok: true,
    data,
    lines: [
      `control  ${baseUrl}  healthy (HTTP ${String(health.res.status)})  tools:${String(toolNames.length)}`,
    ],
  };
}

function listSnapshots(sqlitePath: string, cellFilter?: string): CommandResult {
  const named = discoverSqliteFiles(sqlitePath).map(readSqliteSummary).filter((item) => item !== undefined);
  if (!named.length) return { ok: false, message: `No named SQLite cells found at "${sqlitePath}".` };
  const summaries = named.filter((item) => cellFilter === undefined || item.cell.includes(cellFilter));
  const lines = [
    `sqlite cells (${String(summaries.length)})`,
    ...summaries.map(
      (s) => `  ${s.cell}  machines:${s.machines}  log:${s.logCount}  outbox:${s.outboxPending}  lease rows:${s.leaseRows}`,
    ),
  ];
  return { ok: true, data: { mode: "sqlite", path: sqlitePath, cells: summaries }, lines };
}

const directoryRow = Schema.Struct({
  cell: Schema.String.check(Schema.isPattern(cellName)), status: Schema.Literals(["reported", "erased"]), machines: Schema.Natural, outboxPending: Schema.Natural,
  updated_at: Schema.Natural.check(Schema.isLessThanOrEqualTo(8_640_000_000_000_000)),
});
const reportLine = (item: typeof directoryRow.Type) =>
  `${item.cell}  ${item.status}  ${new Date(item.updated_at).toISOString()}  machines:${item.machines}  outbox:${item.outboxPending}`;
const pageSize = 200;
const directoryPage = Schema.decodeUnknownOption(Schema.Struct({
  kind: Schema.Literal("cells"), items: Schema.Array(directoryRow),
  offset: Schema.Natural, limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: pageSize })),
}));

async function readDirectory(baseUrl: string, token: string | undefined, action: "list" | "inspect", cell?: string): Promise<CommandResult> {
  if (action === "inspect" && !cell?.trim()) return { ok: false, message: "Inspect requires a cell name or --sqlite <path>.", exitCode: 2 };
  const query = new URLSearchParams({ limit: String(pageSize) });
  if (cell !== undefined) query.set("cell", cell);
  const rows = new Map<string, typeof directoryRow.Type>();
  const invalid = { ok: false, message: "Control returned inconsistent cell data. Retry the lookup." } as const;
  for (;;) {
    query.set("offset", String(rows.size));
    const response = await requestJson(`${baseUrl}/api/v1/lists/cells?${query}`, token);
    if (!response.ok) return { ok: false, message: response.message };
    const { ok, status, json } = response.res;
    if (!ok) return { ok: false, message: formatErrorMessage(status, json, "Failed to list cells"), data: json };
    const decoded = directoryPage(json);
    if (Option.isNone(decoded)) return invalid;
    const page = decoded.value;
    if (page.offset !== rows.size || page.items.length > page.limit) return invalid;
    for (const row of page.items) {
      if (rows.has(row.cell)) return invalid;
      rows.set(row.cell, row);
    }
    if (page.items.length < page.limit) break;
  }
  if (action === "inspect") {
    const match = cell && rows.get(cell);
    if (!match) return { ok: false, message: "Control has no report for that cell." };
    return {
      ok: true,
      data: { ...match, mode: "http", url: baseUrl },
      lines: [`Cell report from ${baseUrl}`, reportLine(match)],
    };
  }
  const cells = [...rows.values()];
  return {
    ok: true,
    data: { mode: "http", url: baseUrl, cells },
    lines: [`Cell reports (${cells.length}) from ${baseUrl}`, ...cells.map(reportLine)],
  };
}

export const cellsCommand = defineCommand({
  name: "cells",
  summary: "Inspect cells and check local log structure without replaying events",
  usage: "pnpm cli cells [health|list|inspect] [cell] [--url <url>] [--token <token>] [--sqlite <path>] [--json]\n       pnpm cli cells verify-log [cell] --sqlite <path> [--area <name>] [--from-seq <n>] [--json]",
  flags: {
    url: { kind: "string", short: "u", description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    token: { kind: "string", short: "t", description: "Bearer token for Control API (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
    cell: { kind: "string", short: "c", once: true, description: "Exact cell name for inspect or verify-log, or filter for list" },
    sqlite: { kind: "string", short: "s", once: true, description: "Read-only local SQLite cell database file or directory" },
    area: { kind: "string", short: "a", once: true, description: "Limit local inspection or verification to one area" },
    "from-seq": { kind: "string", once: true, description: "Check event data from this positive sequence and verify continuity of the entire stream" },
  },
  run: async ({ flags, positionals }) => {
    const [first, second] = positionals;
    const action = first ?? (flags.cell !== undefined ? "inspect" : "list");
    if (action === "replay") return { ok: false, message: "Cell replay is unavailable. Use cells verify-log --sqlite <path> to check log structure.", exitCode: 2 };
    if (positionals.length > 2 || (second !== undefined && flags.cell !== undefined)) {
      return { ok: false, message: "Specify one cell name, either positionally or with --cell.", exitCode: 2 };
    }
    const cell = flags.cell ?? second;
    const { sqlite, area } = flags;
    if (cell === "" || sqlite === "" || area === "") return { ok: false, message: "Cell, file and area names cannot be empty.", exitCode: 2 };
    if (area !== undefined && (sqlite === undefined || (action !== "verify-log" && action !== "inspect"))) {
      return { ok: false, message: "--area requires local inspect or verify-log.", exitCode: 2 };
    }
    if (action === "verify-log") {
      if (!sqlite) return { ok: false, message: "Log verification requires --sqlite <path>.", exitCode: 2 };
      const raw = flags["from-seq"] ?? "1";
      const fromSeq = Number(raw);
      if (!/^[1-9][0-9]*$/.test(raw) || !Number.isSafeInteger(fromSeq)) {
        return { ok: false, message: "--from-seq must be a positive safe integer.", exitCode: 2 };
      }
      return withSnapshot(sqlite, cell, (snapshot) => verifyLog(snapshot, area, fromSeq));
    }
    if (flags["from-seq"] !== undefined) return { ok: false, message: "--from-seq requires verify-log.", exitCode: 2 };
    if (sqlite !== undefined) {
      if (action === "inspect") return withSnapshot(sqlite, cell, (snapshot) => inspectSqliteCell(snapshot, area));
      if (action === "list") return listSnapshots(sqlite, cell);
      return { ok: false, message: "Use --sqlite with list, inspect or verify-log.", exitCode: 2 };
    }
    const baseUrl = resolveBaseUrl(flags.url);
    if (baseUrl === undefined) return { ok: false, message: `Invalid --url "${String(flags.url)}". Expected an http(s) URL.`, exitCode: 2 };
    const token = resolveToken(flags.token);
    if (action === "health") return runHealth(baseUrl, token);
    if (action === "list" || action === "inspect") return readDirectory(baseUrl, token, action, cell);
    return { ok: false, message: `Unknown cells action "${action}". Use health, list, inspect, or verify-log.`, exitCode: 2 };
  },
});
