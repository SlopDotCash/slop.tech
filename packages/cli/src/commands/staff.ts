import { randomUUID } from "node:crypto";
import { defineCommand, type CommandResult } from "../runner.ts";

interface HttpResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly json: unknown;
  readonly text: string;
}

export function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

export function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
}

export function textOf(value: unknown, fallback = ""): string {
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

export function resolveUrl(flagUrl: string | undefined): string | undefined {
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

export function resolveToken(flagToken: string | undefined): string | undefined {
  const raw = (flagToken ?? process.env.VC_STAFF_TOKEN ?? process.env.VC_API_TOKEN ?? "").trim();
  return raw === "" ? undefined : raw;
}

export function formatHttpFailure(status: number, body: unknown, action: string): string {
  const rec = asRecord(body);
  if (rec !== undefined) {
    if (typeof rec.error === "string" && rec.error !== "") return `${action} failed (HTTP ${String(status)}): ${rec.error}`;
    if (typeof rec.message === "string" && rec.message !== "") return `${action} failed (HTTP ${String(status)}): ${rec.message}`;
    const why = asRecord(rec.why);
    if (why !== undefined && typeof why.kind === "string") {
      const detail = typeof why.needs === "string" ? `: needs ${why.needs}` : typeof why.issues === "string" ? `: ${why.issues}` : "";
      return `${action} failed (HTTP ${String(status)}): ${why.kind}${detail}`;
    }
  }
  return `${action} failed (HTTP ${String(status)})`;
}

function formatCents(value: unknown): string {
  const cents = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return `$${(cents / 100).toFixed(2)}`;
}

export async function requestControl(
  baseUrl: string,
  token: string | undefined,
  pathname: string,
  options: { readonly method?: "GET" | "POST"; readonly body?: unknown; readonly idempotencyKey?: string } = {},
): Promise<{ readonly ok: true; readonly res: HttpResponse } | { readonly ok: false; readonly message: string }> {
  const method = options.method ?? "GET";
  const headers: Record<string, string> = { accept: "application/json" };
  if (token !== undefined) headers.authorization = `Bearer ${token}`;
  if (options.idempotencyKey !== undefined) headers["idempotency-key"] = options.idempotencyKey;
  let body: string | undefined;
  if (options.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(options.body);
  }
  const url = `${baseUrl}${pathname}`;
  try {
    const response = await fetch(url, { method, headers, body });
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

async function toggleAccount(baseUrl: string, token: string | undefined, action: "suspend" | "reinstate", person: string | undefined, reason: string | undefined): Promise<CommandResult> {
  const why = reason?.trim() ?? "";
  if (person === undefined || person.trim() === "" || (action === "suspend" && why === "") || why.length > 500) {
    return { ok: false, message: `Usage: pnpm cli staff ${action} <person> ${action === "suspend" ? "--reason <text>" : "[--reason <text>]"} (a reason is at most 500 characters)`, exitCode: 2 };
  }
  const tool = action === "suspend" ? "identity_suspend" : "identity_reinstate";
  const response = await requestControl(baseUrl, token, `/api/v1/tools/${tool}`, {
    method: "POST",
    idempotencyKey: `cli-staff-${action}-${randomUUID()}`,
    body: { person, ...(why === "" ? {} : { reason: why }) },
  });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, `${action} ${person}`), exitCode: 1, data: response.res.json };
  return {
    ok: true,
    data: { action, person, result: response.res.json },
    lines: [`${action === "suspend" ? "suspended" : "reinstated"} ${person}`],
  };
}

async function showMargins(baseUrl: string, token: string | undefined, person: string | undefined): Promise<CommandResult> {
  const query = person !== undefined && person.trim() !== "" ? `?person=${encodeURIComponent(person.trim())}` : "";
  const response = await requestControl(baseUrl, token, `/api/v1/lists/margins${query}`);
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "Fetch margins"), exitCode: 1, data: response.res.json };
  const margins = asArray(asRecord(response.res.json)?.items);
  const lines = [
    `margins (${String(margins.length)}, lowest first)`,
    ...margins.map((entry) => {
      const m = asRecord(entry);
      const revenue = Number(m?.revenueCents ?? 0);
      const margin = Number(m?.marginCents ?? 0);
      const pct = revenue > 0 ? `${((margin / revenue) * 100).toFixed(1)}%` : "n/a";
      return `  ${textOf(m?.person, "?")}  ${textOf(m?.plan, "?")}  revenue:${formatCents(revenue)}  cost:${formatCents(Number(m?.costCents ?? 0))}  margin:${formatCents(margin)} (${pct})`;
    }),
  ];
  return { ok: true, data: { margins }, lines };
}

export const staffCommand = defineCommand({
  name: "staff",
  summary: "Staff operator console: suspend or reinstate an account, and margins",
  usage: "pnpm cli staff <suspend <person> --reason <text>|reinstate <person>|margins [--person <person>]> [--url <url>] [--token <token>] [--json]",
  flags: {
    url: { kind: "string", short: "u", description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    token: { kind: "string", short: "t", description: "Staff Bearer token (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
    person: { kind: "string", short: "p", description: "Person whose margins to show" },
    reason: { kind: "string", short: "r", description: "Why: required to suspend, optional to reinstate, at most 500 characters" },
  },
  run: async ({ flags, positionals }) => {
    const baseUrl = resolveUrl(flags.url);
    if (baseUrl === undefined) {
      return { ok: false, message: `Invalid --url "${String(flags.url)}". Expected an http(s) URL.`, exitCode: 2 };
    }
    const token = resolveToken(flags.token);
    const [action, sub] = positionals;

    if (action === "suspend") return toggleAccount(baseUrl, token, "suspend", sub, flags.reason);
    if (action === "reinstate") return toggleAccount(baseUrl, token, "reinstate", sub, flags.reason);
    if (action === "margins") return showMargins(baseUrl, token, flags.person ?? sub);

    return {
      ok: false,
      message: "Usage: pnpm cli staff <suspend <person> --reason <text>|reinstate <person>|margins>",
      exitCode: 2,
    };
  },
});
