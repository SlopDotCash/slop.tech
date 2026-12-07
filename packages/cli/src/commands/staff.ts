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

function parsePositiveInt(raw: string | undefined, fallback: number, flagName: string): { readonly ok: true; readonly value: number } | { readonly ok: false; readonly message: string } {
  if (raw === undefined) return { ok: true, value: fallback };
  const n = Number(raw);
  if (!Number.isInteger(n) || n <= 0) {
    return { ok: false, message: `Flag ${flagName} must be a positive integer, got "${raw}".` };
  }
  return { ok: true, value: n };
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

async function listOrgs(baseUrl: string, token: string | undefined): Promise<CommandResult> {
  const response = await requestControl(baseUrl, token, "/api/v1/lists/orgs");
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "List orgs"), exitCode: 1, data: response.res.json };
  const body = asRecord(response.res.json);
  const orgs = Array.isArray(body?.orgs) ? asArray(body.orgs) : Array.isArray(body?.items) ? asArray(body.items) : asArray(response.res.json);
  const lines = [
    `orgs (${String(orgs.length)})`,
    ...orgs.map((entry) => {
      const org = asRecord(entry);
      const id = textOf(org?.id ?? org?.orgId, "?");
      const name = textOf(org?.name ?? org?.slug, id);
      const status = org?.suspended === true ? "suspended" : textOf(org?.status, "active");
      const balance = org?.balanceCents !== undefined ? `  balance:${formatCents(org.balanceCents)}` : "";
      return `  ${id}  ${name}  [${status}]${balance}`;
    }),
  ];
  return { ok: true, data: { orgs }, lines };
}

async function toggleOrg(baseUrl: string, token: string | undefined, action: "suspend" | "reinstate", org: string | undefined, reason: string | undefined): Promise<CommandResult> {
  if (org === undefined || org.trim() === "") {
    return { ok: false, message: `Usage: pnpm cli staff ${action} <org> [--reason <text>]`, exitCode: 2 };
  }
  const tool = action === "suspend" ? "identity_suspend" : "identity_reinstate";
  const response = await requestControl(baseUrl, token, `/api/v1/tools/${tool}`, {
    method: "POST",
    idempotencyKey: `cli-staff-${action}-${randomUUID()}`,
    body: { org, ...(reason !== undefined ? { reason } : {}) },
  });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, `${action} ${org}`), exitCode: 1, data: response.res.json };
  return {
    ok: true,
    data: { action, org, result: response.res.json },
    lines: [`${action === "suspend" ? "suspended" : "reinstated"} ${org}`],
  };
}

async function listKeys(baseUrl: string, token: string | undefined, org: string | undefined): Promise<CommandResult> {
  const query = org !== undefined && org.trim() !== "" ? `?org=${encodeURIComponent(org.trim())}` : "";
  let response = await requestControl(baseUrl, token, `/api/v1/lists/keys${query}`);
  if (response.ok && response.res.status === 404 && org !== undefined && org.trim() !== "") {
    response = await requestControl(baseUrl, token, "/api/v1/tools/keys_readKey", {
      method: "POST",
      idempotencyKey: `cli-staff-keys-list-${randomUUID()}`,
      body: { org: org.trim() },
    });
  }
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "List deal keys"), exitCode: 1, data: response.res.json };
  const body = asRecord(response.res.json);
  const keys = Array.isArray(body?.keys) ? asArray(body.keys) : Array.isArray(body?.items) ? asArray(body.items) : asArray(response.res.json);
  const lines = [
    `deal keys (${String(keys.length)})`,
    ...keys.map((entry) => {
      const k = asRecord(entry);
      const code = textOf(k?.code ?? k?.id, "?");
      const kind = textOf(k?.kind, "Percent");
      const size = kind.toLowerCase() === "unlimited" ? `${formatCents(k?.allowance)}/mo` : `${textOf(k?.percent, "0")}% off`;
      const status = textOf(k?.status, "Active");
      const uses = k?.usesLeft !== undefined ? `  uses:${textOf(k.usesLeft)}` : "";
      const days = k?.daysLeft !== undefined ? `  days:${textOf(k.daysLeft)}` : "";
      const label = typeof k?.label === "string" && k.label !== "" ? `  "${k.label}"` : "";
      return `  ${code}  ${size}  [${status}]${uses}${days}${label}`;
    }),
  ];
  return { ok: true, data: { keys }, lines };
}

async function issueKey(
  baseUrl: string,
  token: string | undefined,
  opts: {
    readonly org: string | undefined;
    readonly kind: string | undefined;
    readonly percent: string | undefined;
    readonly allowance: string | undefined;
    readonly uses: string | undefined;
    readonly days: string | undefined;
    readonly label: string | undefined;
  },
): Promise<CommandResult> {
  const kindRaw = (opts.kind ?? (opts.allowance !== undefined ? "unlimited" : "percent")).toLowerCase();
  if (kindRaw !== "percent" && kindRaw !== "unlimited") {
    return { ok: false, message: `Invalid --kind "${kindRaw}". Use "percent" or "unlimited".`, exitCode: 2 };
  }
  const uses = parsePositiveInt(opts.uses, 1, "--uses");
  if (!uses.ok) return { ok: false, message: uses.message, exitCode: 2 };
  const days = parsePositiveInt(opts.days, 30, "--days");
  if (!days.ok) return { ok: false, message: days.message, exitCode: 2 };

  let percent = 0;
  let allowance = 0;
  if (kindRaw === "percent") {
    if (opts.percent === undefined) {
      return { ok: false, message: "Issuing a percent key requires --percent <1..100>.", exitCode: 2 };
    }
    const parsed = Number(opts.percent);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 100) {
      return { ok: false, message: `--percent must be an integer between 1 and 100, got "${opts.percent}".`, exitCode: 2 };
    }
    percent = parsed;
  } else {
    if (opts.allowance === undefined) {
      return { ok: false, message: "Issuing a free-usage key requires --allowance <cents>.", exitCode: 2 };
    }
    const parsed = Number(opts.allowance);
    if (!Number.isInteger(parsed) || parsed <= 0) {
      return { ok: false, message: `--allowance must be a positive integer (cents), got "${opts.allowance}".`, exitCode: 2 };
    }
    allowance = parsed;
  }

  const org = opts.org?.trim() || "platform";
  const tool = kindRaw === "percent" ? "keys_issuePercent" : "keys_issueUnlimited";
  const payload = kindRaw === "percent"
    ? { org, percent, uses: uses.value, days: days.value, label: opts.label ?? "" }
    : { org, allowance, uses: uses.value, days: days.value, label: opts.label ?? "" };
  const response = await requestControl(baseUrl, token, `/api/v1/tools/${tool}`, {
    method: "POST",
    idempotencyKey: `cli-staff-issue-key-${randomUUID()}`,
    body: payload,
  });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "Issue deal key"), exitCode: 1, data: response.res.json };
  const body = asRecord(response.res.json);
  const code = typeof body?.code === "string" ? body.code : "issued";
  const terms = kindRaw === "percent" ? `${String(percent)}% off` : `${formatCents(allowance)}/mo free usage`;
  return {
    ok: true,
    data: { request: payload, key: response.res.json },
    lines: [`issued ${code}  ${terms}  uses:${String(uses.value)}  days:${String(days.value)}`],
  };
}

async function revokeKey(
  baseUrl: string,
  token: string | undefined,
  code: string | undefined,
  org: string | undefined,
  reason: string | undefined,
): Promise<CommandResult> {
  if (code === undefined || code.trim() === "") {
    return { ok: false, message: "Usage: pnpm cli staff keys revoke <code> [--org <org>] [--reason <text>]", exitCode: 2 };
  }
  const response = await requestControl(baseUrl, token, "/api/v1/tools/keys_revoke", {
    method: "POST",
    idempotencyKey: `cli-staff-revoke-key-${randomUUID()}`,
    body: {
      org: org?.trim() || "platform",
      key: code.trim(),
      code: code.trim(),
      ...(reason !== undefined ? { reason } : {}),
    },
  });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, `Revoke key ${code}`), exitCode: 1, data: response.res.json };
  return {
    ok: true,
    data: { code: code.trim(), result: response.res.json },
    lines: [`revoked ${code.trim()}`],
  };
}

async function showMargins(baseUrl: string, token: string | undefined, org: string | undefined): Promise<CommandResult> {
  const query = org !== undefined && org.trim() !== "" ? `?org=${encodeURIComponent(org.trim())}` : "";
  const response = await requestControl(baseUrl, token, `/api/v1/lists/margins${query}`);
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "Fetch margins"), exitCode: 1, data: response.res.json };
  const body = asRecord(response.res.json);
  const raw: readonly unknown[] = Array.isArray(body?.margins)
    ? asArray(body.margins)
    : Array.isArray(body?.orgs)
      ? asArray(body.orgs)
      : Array.isArray(body?.items)
        ? asArray(body.items)
        : asArray(response.res.json);
  const sorted = [...raw].sort((a, b) => {
    const ar = asRecord(a);
    const br = asRecord(b);
    const aMargin = typeof ar?.marginCents === "number" ? ar.marginCents : (Number(ar?.revenueCents ?? 0) - Number(ar?.costCents ?? 0));
    const bMargin = typeof br?.marginCents === "number" ? br.marginCents : (Number(br?.revenueCents ?? 0) - Number(br?.costCents ?? 0));
    return aMargin - bMargin;
  });
  const lines = [
    `margins (${String(sorted.length)}, lowest first)`,
    ...sorted.map((entry) => {
      const m = asRecord(entry);
      const rowOrg = textOf(m?.org ?? m?.orgId ?? m?.name, "?");
      const revenue = Number(m?.revenueCents ?? 0);
      const cost = Number(m?.costCents ?? 0);
      const margin = typeof m?.marginCents === "number" ? m.marginCents : revenue - cost;
      const pct = revenue > 0 ? `${((margin / revenue) * 100).toFixed(1)}%` : "n/a";
      return `  ${rowOrg}  revenue:${formatCents(revenue)}  cost:${formatCents(cost)}  margin:${formatCents(margin)} (${pct})`;
    }),
  ];
  return { ok: true, data: { margins: sorted }, lines };
}

async function cleanupOrphans(
  baseUrl: string,
  token: string | undefined,
  deleteId: string | undefined,
  org: string | undefined,
  project: string | undefined,
  reason: string | undefined,
): Promise<CommandResult> {
  if (deleteId !== undefined && deleteId.trim() !== "") {
    const response = await requestControl(baseUrl, token, "/api/v1/tools/containers_destroy", {
      method: "POST",
      idempotencyKey: `cli-staff-cleanup-${randomUUID()}`,
      body: {
        org: org?.trim() || "platform",
        project: project?.trim() || "default",
        container: deleteId.trim(),
        id: deleteId.trim(),
        ...(reason !== undefined ? { reason } : {}),
      },
    });
    if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
    if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, `Delete orphan ${deleteId}`), exitCode: 1, data: response.res.json };
    return {
      ok: true,
      data: { deleted: deleteId.trim(), result: response.res.json },
      lines: [`deleted orphan ${deleteId.trim()}`],
    };
  }

  const response = await requestControl(baseUrl, token, "/api/v1/lists/orphans");
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "List orphans"), exitCode: 1, data: response.res.json };
  const body = asRecord(response.res.json);
  const orphans = Array.isArray(body?.orphans) ? asArray(body.orphans) : Array.isArray(body?.items) ? asArray(body.items) : asArray(response.res.json);
  const lines = [
    `orphans (${String(orphans.length)})`,
    ...orphans.map((entry) => {
      const o = asRecord(entry);
      const id = textOf(o?.id, "?");
      const provider = textOf(o?.provider, "unknown");
      const kind = textOf(o?.kind, "resource");
      const cost = formatCents(o?.costCents ?? 0);
      return `  ${id}  ${provider}/${kind}  cost:${cost}`;
    }),
  ];
  return { ok: true, data: { orphans }, lines };
}

export const staffCommand = defineCommand({
  name: "staff",
  summary: "Staff operator console: orgs, suspend/reinstate, deal keys, margins, and orphan cleanup",
  usage: "pnpm cli staff <orgs|suspend <org>|reinstate <org>|keys list|keys issue|keys revoke <code>|margins [--org <org>]|cleanup orphans> [--url <url>] [--token <token>] [--org <org>] [--project <project>] [--json]",
  flags: {
    url: { kind: "string", short: "u", description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    token: { kind: "string", short: "t", description: "Staff Bearer token (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
    org: { kind: "string", short: "o", description: "Target organization ID for margins, deal keys, or orphan cleanup" },
    project: { kind: "string", short: "p", description: "Target project ID for orphan container cleanup" },
    reason: { kind: "string", short: "r", description: "Optional audit reason for suspend, reinstate, revoke, or cleanup" },
    kind: { kind: "string", short: "k", description: "Deal key kind for `keys issue`: percent or unlimited" },
    percent: { kind: "string", description: "Percent discount (1..100) for `keys issue --kind percent`" },
    allowance: { kind: "string", description: "Monthly free-usage allowance in cents for `keys issue --kind unlimited`" },
    uses: { kind: "string", description: "Number of allowed redemptions for `keys issue` (default: 1)" },
    days: { kind: "string", description: "Days until expiry for `keys issue` (default: 30)" },
    label: { kind: "string", short: "l", description: "Optional display label for `keys issue`" },
    delete: { kind: "string", description: "Orphan resource ID to delete at the provider for `cleanup orphans --delete <id>`" },
  },
  run: async ({ flags, positionals }) => {
    const baseUrl = resolveUrl(flags.url);
    if (baseUrl === undefined) {
      return { ok: false, message: `Invalid --url "${String(flags.url)}". Expected an http(s) URL.`, exitCode: 2 };
    }
    const token = resolveToken(flags.token);
    const [action, sub, third] = positionals;

    if (action === "orgs") return listOrgs(baseUrl, token);
    if (action === "suspend") return toggleOrg(baseUrl, token, "suspend", sub, flags.reason);
    if (action === "reinstate") return toggleOrg(baseUrl, token, "reinstate", sub, flags.reason);
    if (action === "margins") return showMargins(baseUrl, token, flags.org ?? sub);
    if (action === "keys") {
      if (sub === "list" || sub === undefined) return listKeys(baseUrl, token, flags.org);
      if (sub === "issue") {
        return issueKey(baseUrl, token, {
          org: flags.org,
          kind: flags.kind,
          percent: flags.percent,
          allowance: flags.allowance,
          uses: flags.uses,
          days: flags.days,
          label: flags.label,
        });
      }
      if (sub === "revoke") return revokeKey(baseUrl, token, third, flags.org, flags.reason);
      return { ok: false, message: `Unknown keys subcommand "${sub}". Use list, issue, or revoke.`, exitCode: 2 };
    }
    if (action === "cleanup") {
      if (sub === "orphans" || sub === undefined) {
        return cleanupOrphans(baseUrl, token, flags.delete, flags.org, flags.project, flags.reason);
      }
      return { ok: false, message: `Unknown cleanup target "${sub}". Use "cleanup orphans".`, exitCode: 2 };
    }

    return {
      ok: false,
      message: "Usage: pnpm cli staff <orgs|suspend <org>|reinstate <org>|keys list|keys issue|keys revoke <code>|margins|cleanup orphans>",
      exitCode: 2,
    };
  },
});
