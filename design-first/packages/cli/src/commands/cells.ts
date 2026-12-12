import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defineCommand, type CommandResult } from "../runner.ts";

interface HttpResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly json: unknown;
  readonly text: string;
}

interface SqliteMachineRow {
  readonly area: string;
  readonly key: string;
  readonly state: string;
  readonly seq: number;
}

interface SqliteLogRow {
  readonly area: string;
  readonly key: string;
  readonly seq: number;
  readonly event: string;
  readonly by: string | null;
  readonly at: number | null;
  readonly cause: string | null;
}

interface SqliteOutboxRow {
  readonly id: string;
  readonly kind: string;
  readonly target: string;
  readonly due: number | null;
  readonly attempts: number;
}

interface SqliteLeaseRow {
  readonly id: string;
  readonly holder: string;
  readonly until: number;
  readonly epoch: number;
}

interface SqliteCellSummary {
  readonly file: string;
  readonly cell: string;
  readonly machines: number;
  readonly logCount: number;
  readonly outboxPending: number;
  readonly inboxCount: number;
  readonly activeLeases: number;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function textOf(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return fallback;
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

async function requestJson(
  url: string,
  options: { readonly token?: string } = {},
): Promise<{ readonly ok: true; readonly res: HttpResponse } | { readonly ok: false; readonly message: string }> {
  const headers: Record<string, string> = { accept: "application/json" };
  if (options.token !== undefined) headers.authorization = `Bearer ${options.token}`;
  try {
    const response = await fetch(url, { headers });
    const text = await response.text();
    return {
      ok: true,
      res: {
        ok: response.ok,
        status: response.status,
        json: parseJsonSafe(text),
        text,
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

function readSqliteSummary(filePath: string): SqliteCellSummary {
  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    let cell = path.basename(filePath);
    if (tableExists(db, "cell")) {
      const row = db.prepare("select name from cell limit 1").get() as { readonly name?: string } | undefined;
      if (typeof row?.name === "string" && row.name !== "") cell = row.name;
    }
    return {
      file: filePath,
      cell,
      machines: countTable(db, "machine"),
      logCount: countTable(db, "log"),
      outboxPending: countTable(db, "outbox"),
      inboxCount: countTable(db, "inbox"),
      activeLeases: countTable(db, "lease"),
    };
  } finally {
    db.close();
  }
}

function inspectSqliteCell(filePath: string, areaFilter: string | undefined): Record<string, unknown> {
  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    const cellRow = tableExists(db, "cell")
      ? (db.prepare("select name from cell limit 1").get() as { readonly name?: string } | undefined)
      : undefined;
    const cell = typeof cellRow?.name === "string" && cellRow.name !== "" ? cellRow.name : path.basename(filePath);
    const machines = tableExists(db, "machine")
      ? ((areaFilter !== undefined
          ? db.prepare("select area, key, state, seq from machine where area = ? order by area, key").all(areaFilter)
          : db.prepare("select area, key, state, seq from machine order by area, key").all()) as unknown as SqliteMachineRow[])
      : [];
    const log = tableExists(db, "log")
      ? ((areaFilter !== undefined
          ? db.prepare("select area, key, seq, event, by, at, cause from log where area = ? order by seq desc limit 50").all(areaFilter)
          : db.prepare("select area, key, seq, event, by, at, cause from log order by seq desc limit 50").all()) as unknown as SqliteLogRow[])
      : [];
    const outbox = tableExists(db, "outbox")
      ? (db.prepare("select id, kind, target, due, attempts from outbox order by due asc limit 50").all() as unknown as SqliteOutboxRow[])
      : [];
    const leases = tableExists(db, "lease")
      ? (db.prepare("select id, holder, until, epoch from lease order by until asc").all() as unknown as SqliteLeaseRow[])
      : [];
    return {
      mode: "sqlite",
      file: filePath,
      cell,
      machines: machines.map((m) => ({ area: m.area, key: m.key, seq: m.seq, state: parseJsonSafe(m.state) ?? m.state })),
      log: log.map((entry) => ({
        area: entry.area,
        key: entry.key,
        seq: entry.seq,
        event: parseJsonSafe(entry.event) ?? entry.event,
        by: entry.by,
        at: entry.at,
      })),
      outbox,
      inboxCount: countTable(db, "inbox"),
      leases,
    };
  } finally {
    db.close();
  }
}

function replaySqliteCell(
  filePath: string,
  areaFilter: string | undefined,
  fromSeq: number,
): { readonly ok: boolean; readonly data: Record<string, unknown>; readonly lines: readonly string[] } {
  const db = new DatabaseSync(filePath, { readOnly: true });
  try {
    const cellRow = tableExists(db, "cell")
      ? (db.prepare("select name from cell limit 1").get() as { readonly name?: string } | undefined)
      : undefined;
    const cell = typeof cellRow?.name === "string" && cellRow.name !== "" ? cellRow.name : path.basename(filePath);
    const machines = tableExists(db, "machine")
      ? ((areaFilter !== undefined
          ? db.prepare("select area, key, state, seq from machine where area = ? order by area, key").all(areaFilter)
          : db.prepare("select area, key, state, seq from machine order by area, key").all()) as unknown as SqliteMachineRow[])
      : [];
    const log = tableExists(db, "log")
      ? ((areaFilter !== undefined
          ? db.prepare("select area, key, seq, event, by, at, cause from log where area = ? and seq >= ? order by area, key, seq asc").all(areaFilter, fromSeq)
          : db.prepare("select area, key, seq, event, by, at, cause from log where seq >= ? order by area, key, seq asc").all(fromSeq)) as unknown as SqliteLogRow[])
      : [];

    const discrepancies: string[] = [];
    const byStream = new Map<string, SqliteLogRow[]>();
    for (const entry of log) {
      const streamKey = `${entry.area}/${entry.key}`;
      const existing = byStream.get(streamKey);
      if (existing !== undefined) existing.push(entry);
      else byStream.set(streamKey, [entry]);
      if (parseJsonSafe(entry.event) === undefined) {
        discrepancies.push(`${streamKey}@${String(entry.seq)}: invalid JSON event`);
      }
    }

    for (const [streamKey, entries] of byStream) {
      let expected = entries[0]?.seq ?? 1;
      for (const entry of entries) {
        if (entry.seq !== expected) {
          discrepancies.push(`${streamKey}: expected seq ${String(expected)}, found ${String(entry.seq)}`);
        }
        expected = entry.seq + 1;
      }
    }

    for (const machine of machines) {
      const streamKey = `${machine.area}/${machine.key}`;
      const entries = byStream.get(streamKey) ?? [];
      const lastEntry = entries[entries.length - 1];
      const maxLogSeq = lastEntry !== undefined ? lastEntry.seq : 0;
      if (fromSeq <= 1 && maxLogSeq > 0 && machine.seq !== maxLogSeq) {
        discrepancies.push(`${streamKey}: machine.seq=${String(machine.seq)} differs from log max seq=${String(maxLogSeq)}`);
      }
    }

    const ok = discrepancies.length === 0;
    const data = {
      mode: "sqlite",
      file: filePath,
      cell,
      replayedEvents: log.length,
      machinesChecked: machines.length,
      discrepancies,
    };
    const lines = [
      `replay ${cell}  events:${String(log.length)}  machines:${String(machines.length)}  status:${ok ? "ok" : "discrepancies"}`,
      ...discrepancies.map((issue) => `  ! ${issue}`),
    ];
    return { ok, data, lines };
  } finally {
    db.close();
  }
}

async function runHealth(baseUrl: string, token: string | undefined): Promise<CommandResult> {
  const health = await requestJson(`${baseUrl}/api/v1/health`, { token });
  if (!health.ok) return { ok: false, message: health.message, exitCode: 1 };
  if (!health.res.ok) {
    return { ok: false, message: formatErrorMessage(health.res.status, health.res.json, "Health check failed"), exitCode: 1, data: health.res.json };
  }
  const tools = await requestJson(`${baseUrl}/api/v1/tools`, { token });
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

async function runList(baseUrl: string, token: string | undefined, sqlitePath: string | undefined, cellFilter: string | undefined): Promise<CommandResult> {
  if (sqlitePath !== undefined) {
    const files = discoverSqliteFiles(sqlitePath);
    if (files.length === 0) {
      return { ok: false, message: `No SQLite cell files found at "${sqlitePath}".`, exitCode: 1 };
    }
    const summaries = files
      .map(readSqliteSummary)
      .filter((item) => cellFilter === undefined || item.cell === cellFilter || item.cell.includes(cellFilter));
    const lines = [
      `sqlite cells (${String(summaries.length)})`,
      ...summaries.map(
        (s) => `  ${s.cell}  machines:${String(s.machines)}  log:${String(s.logCount)}  outbox:${String(s.outboxPending)}  leases:${String(s.activeLeases)}`,
      ),
    ];
    return { ok: true, data: { mode: "sqlite", path: sqlitePath, cells: summaries }, lines };
  }

  const query = cellFilter !== undefined ? `?cell=${encodeURIComponent(cellFilter)}` : "";
  const response = await requestJson(`${baseUrl}/api/v1/lists/cells${query}`, { token });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) {
    return { ok: false, message: formatErrorMessage(response.res.status, response.res.json, "Failed to list cells"), exitCode: 1, data: response.res.json };
  }
  const body = asRecord(response.res.json);
  const rawCells = Array.isArray(body?.cells)
    ? body.cells
    : Array.isArray(body?.items)
      ? body.items
      : Array.isArray(response.res.json)
        ? response.res.json
        : [];
  const lines = [
    `cells (${String(rawCells.length)}) at ${baseUrl}`,
    ...rawCells.map((entry) => {
      const item = asRecord(entry);
      const name = textOf(item?.cell ?? item?.name ?? item?.id, "unknown");
      const machines = item?.machines !== undefined ? `  machines:${textOf(item.machines)}` : "";
      const outbox = item?.outboxPending !== undefined ? `  outbox:${textOf(item.outboxPending)}` : "";
      const status = typeof item?.status === "string" ? `  ${item.status}` : "";
      return `  ${name}${status}${machines}${outbox}`;
    }),
  ];
  return { ok: true, data: { mode: "http", url: baseUrl, cells: rawCells }, lines };
}

async function runInspect(
  baseUrl: string,
  token: string | undefined,
  sqlitePath: string | undefined,
  cell: string | undefined,
  area: string | undefined,
): Promise<CommandResult> {
  if (sqlitePath !== undefined) {
    const files = discoverSqliteFiles(sqlitePath);
    const firstFile = files[0];
    if (firstFile === undefined) return { ok: false, message: `No SQLite cell file found at "${sqlitePath}".`, exitCode: 1 };
    const matched = cell === undefined
      ? firstFile
      : (files.find((file) => readSqliteSummary(file).cell === cell) ?? firstFile);
    const inspected = inspectSqliteCell(matched, area);
    const machines = (inspected.machines as readonly Record<string, unknown>[]) ?? [];
    const outbox = (inspected.outbox as readonly unknown[]) ?? [];
    const leases = (inspected.leases as readonly unknown[]) ?? [];
    const lines = [
      `cell ${textOf(inspected.cell)} (sqlite: ${matched})`,
      `  machines:${String(machines.length)}  outbox:${String(outbox.length)}  inbox:${textOf(inspected.inboxCount, "0")}  leases:${String(leases.length)}`,
      ...machines.map((m) => `  - ${textOf(m.area, "?")}/${textOf(m.key, "?")}  seq:${textOf(m.seq, "0")}`),
    ];
    return { ok: true, data: inspected, lines };
  }

  if (cell === undefined || cell.trim() === "") {
    return { ok: false, message: "Inspect requires a cell name via positional argument or --cell <name>.", exitCode: 2 };
  }
  const params = new URLSearchParams({ cell });
  if (area !== undefined) params.set("area", area);
  const response = await requestJson(`${baseUrl}/api/v1/lists/cells?${params.toString()}`, { token });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) {
    return { ok: false, message: formatErrorMessage(response.res.status, response.res.json, `Failed to inspect cell ${cell}`), exitCode: 1, data: response.res.json };
  }
  const body = asRecord(response.res.json);
  const machines = Array.isArray(body?.machines) ? body.machines : [];
  const outbox = Array.isArray(body?.outbox) ? body.outbox : [];
  const lines = [
    `cell ${cell} at ${baseUrl}`,
    `  machines:${String(machines.length)}  outbox:${String(outbox.length)}`,
    ...machines.map((entry) => {
      const m = asRecord(entry);
      return `  - ${textOf(m?.area, "?")}/${textOf(m?.key, "?")}  seq:${textOf(m?.seq, "0")}`;
    }),
  ];
  return { ok: true, data: { mode: "http", url: baseUrl, cell, ...(body ?? { result: response.res.json }) }, lines };
}

function runReplay(
  sqlitePath: string | undefined,
  cell: string | undefined,
  area: string | undefined,
  fromSeqRaw: string | undefined,
): CommandResult {
  let fromSeq = 1;
  if (fromSeqRaw !== undefined) {
    const parsed = Number(fromSeqRaw);
    if (!Number.isInteger(parsed) || parsed < 0) {
      return { ok: false, message: `--from-seq must be a non-negative integer, got "${fromSeqRaw}".`, exitCode: 2 };
    }
    fromSeq = parsed;
  }

  if (sqlitePath !== undefined) {
    const files = discoverSqliteFiles(sqlitePath);
    const firstFile = files[0];
    if (firstFile === undefined) return { ok: false, message: `No SQLite cell file found at "${sqlitePath}".`, exitCode: 1 };
    const matched = cell === undefined
      ? firstFile
      : (files.find((file) => readSqliteSummary(file).cell === cell) ?? firstFile);
    const result = replaySqliteCell(matched, area, fromSeq);
    return result.ok
      ? { ok: true, data: result.data, lines: result.lines }
      : { ok: false, message: result.lines.join("\n"), exitCode: 1, data: result.data };
  }

  return { ok: false, message: "Replay reads a cell's own SQLite file: pass --sqlite <path>.", exitCode: 2 };
}

export const cellsCommand = defineCommand({
  name: "cells",
  summary: "Inspect, list, replay, and health-check Durable Object cells",
  usage: "pnpm cli cells [health|list|inspect|replay] [cell] [--url <url>] [--token <token>] [--cell <name>] [--sqlite <path>] [--area <name>] [--from-seq <n>] [--json]",
  flags: {
    url: { kind: "string", short: "u", description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    token: { kind: "string", short: "t", description: "Bearer token for Control API (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
    cell: { kind: "string", short: "c", description: "Target cell name (e.g. org:org_..., project:org_.../prj_..., platform)" },
    sqlite: { kind: "string", short: "s", description: "Local SQLite cell database file or directory for offline inspect/replay" },
    area: { kind: "string", short: "a", description: "Optional area filter for inspect or replay" },
    "from-seq": { kind: "string", description: "Starting log sequence number for replay" },
  },
  run: async ({ flags, positionals }) => {
    const baseUrl = resolveBaseUrl(flags.url);
    if (baseUrl === undefined) {
      return { ok: false, message: `Invalid --url "${String(flags.url)}". Expected an http(s) URL.`, exitCode: 2 };
    }
    const token = resolveToken(flags.token);
    const [first, second] = positionals;
    const action = first ?? (flags.cell !== undefined ? "inspect" : "list");
    const targetCell = flags.cell ?? second;

    if (action === "health") return runHealth(baseUrl, token);
    if (action === "list") return runList(baseUrl, token, flags.sqlite, flags.cell);
    if (action === "inspect") return runInspect(baseUrl, token, flags.sqlite, targetCell, flags.area);
    if (action === "replay") return runReplay(flags.sqlite, targetCell, flags.area, flags["from-seq"]);

    return {
      ok: false,
      message: `Unknown cells action "${action}". Use health, list, inspect, or replay.`,
      exitCode: 2,
    };
  },
});
