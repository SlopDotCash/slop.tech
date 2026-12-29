import { randomUUID } from "node:crypto";
import { Option, Schema } from "effect";
import { defineCommand, type CommandResult } from "../runner.ts";

interface HttpResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly json: unknown;
  readonly text: string;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function asArray(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? value : [];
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

function resolveUrl(flagUrl: string | undefined): string | undefined {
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

function parsePositiveInt(raw: string | undefined, fallback: number, flagName: string): { readonly ok: true; readonly value: number } | { readonly ok: false; readonly message: string } {
  if (raw === undefined) return { ok: true, value: fallback };
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n <= 0) {
    return { ok: false, message: `Flag ${flagName} must be a positive integer, got "${raw}".` };
  }
  return { ok: true, value: n };
}

function formatHttpFailure(status: number, body: unknown, action: string): string {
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

async function requestControl(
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
    const response = await fetch(url, { method, headers, body, cache: "no-store", redirect: "error" });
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
      const status = org?.suspended === true ? "suspended" : org?.suspended === false ? "active" : "unknown";
      const balance = org?.balanceCents !== undefined ? `  balance:${formatCents(org.balanceCents)}` : "";
      return `  ${id}  ${name}  [${status}]${balance}`;
    }),
  ];
  return { ok: true, data: { orgs }, lines };
}

// spec/identity/index.md, "Story: Suspend an organization"
const suspension = Schema.is(Schema.Struct({
  kind: Schema.Literal("done"), value: Schema.Struct({ suspended: Schema.Boolean, org: Schema.optional(Schema.String) }),
}));
const directSuspension = Schema.is(Schema.Struct({
  ok: Schema.Literal(true), org: Schema.String, suspended: Schema.Boolean, kind: Schema.optionalKey(Schema.Never),
}));

async function toggleOrg(baseUrl: string, token: string | undefined, action: "suspend" | "reinstate", org: string | undefined, reason: string | undefined): Promise<CommandResult> {
  if (!org?.trim() || org !== org.trim()) {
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
  const result = response.res.json;
  const receipt = suspension(result) ? result.value : directSuspension(result) ? result : undefined;
  if (response.res.status !== 200 || !receipt || receipt.suspended !== (action === "suspend") || (receipt.org !== undefined && receipt.org !== org)) {
    return { ok: false, message: "Organization status is unconfirmed. Check staff orgs before trying again.", exitCode: 1 };
  }
  return {
    ok: true,
    data: { action, org, result },
    lines: [`${action === "suspend" ? "suspended" : "reinstated"} ${org}`],
  };
}

const dealFields = {
  kind: Schema.Literals(["Percent", "Unlimited"]), percent: Schema.Int, allowance: Schema.Int,
  label: Schema.String, usesLeft: Schema.Int, daysLeft: Schema.Int,
};
const dealCode = Schema.String.check(Schema.isPattern(/^VC-[A-Z0-9]+-[A-Z0-9]{4}$/));
const issued = Schema.decodeUnknownOption(Schema.Struct({
  kind: Schema.Literal("done"),
  value: Schema.Struct({ code: dealCode, deal: Schema.Struct({ ...dealFields, status: Schema.Literal("Active"), held: Schema.Literal(false) }) }),
}));
const revoked = Schema.decodeUnknownOption(Schema.Struct({
  kind: Schema.Literal("done"),
  value: Schema.Struct({ ...dealFields, status: Schema.Literal("Revoked"), held: Schema.Literal(false) }),
}));
const listed = Schema.decodeUnknownOption(Schema.Struct({
  kind: Schema.Literal("keys"),
  items: Schema.Array(Schema.Struct({ ...dealFields, code: Schema.NonEmptyString, status: Schema.NonEmptyString })),
}));
const manifest = Schema.decodeUnknownOption(Schema.Struct({
  tools: Schema.Array(Schema.Struct({
    name: Schema.String,
    inputSchema: Schema.Struct({ properties: Schema.optional(Schema.Record(Schema.String, Schema.Unknown)) }),
  })),
}));

export async function checkKeyTool(baseUrl: string, token: string | undefined, name: "keys_issuePercent" | "keys_issueUnlimited" | "keys_revoke") {
  const response = await requestControl(baseUrl, token, "/api/v1/tools");
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 } as const;
  const tools = response.res.ok ? Option.getOrUndefined(manifest(response.res.json))?.tools : undefined;
  const revoke = tools?.find((tool) => tool.name === "keys_revoke");
  const code = asRecord(revoke?.inputSchema.properties?.code);
  const verifiesCode = code?.type === "string" || asArray(code?.anyOf).some((entry) => asRecord(entry)?.type === "string");
  if (!verifiesCode || !tools?.some((tool) => tool.name === name)) {
    return { ok: false, message: "Code-verified deal keys are unavailable on this Control server.", exitCode: 1 } as const;
  }
  return { ok: true } as const;
}

type Offer = { readonly uses: number; readonly days: number; readonly label?: string }
  & ({ readonly percent: number } | { readonly allowance: number });

export function issuedKey(body: unknown, offer: Offer) {
  const receipt = issued(body);
  if (Option.isNone(receipt)) return undefined;
  const { deal } = receipt.value.value;
  const matches = "percent" in offer
    ? deal.kind === "Percent" && deal.percent === offer.percent && deal.allowance === 0
    : deal.kind === "Unlimited" && deal.allowance === offer.allowance && deal.percent === 0;
  if (!matches || deal.usesLeft !== offer.uses || deal.daysLeft !== offer.days ||
    (offer.label !== undefined && offer.label !== deal.label)) return undefined;
  return receipt.value.value;
}

function dealFailure(response: HttpResponse, action: string): CommandResult {
  const message = response.status === 404
    ? "Deal keys are unavailable on this Control server."
    : formatHttpFailure(response.status, response.json, action);
  return { ok: false, message, exitCode: 1 };
}

async function listKeys(baseUrl: string, token: string | undefined, org: string | undefined): Promise<CommandResult> {
  const query = org?.trim() ? `?org=${encodeURIComponent(org.trim())}` : "";
  const response = await requestControl(baseUrl, token, `/api/v1/lists/keys${query}`);
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return dealFailure(response.res, "List deal keys");
  const result = listed(response.res.json);
  if (Option.isNone(result) || !result.value.items.length) {
    return { ok: false, message: "No published deal records. Key history could not be verified.", exitCode: 1 };
  }
  const keys = result.value.items;
  return {
    ok: true,
    data: { keys },
    lines: [
      `local deal records (${String(keys.length)})`,
      ...keys.map((key) => `  ${key.code}  ${key.kind}  [${key.status}]  uses:${String(key.usesLeft)}  days:${String(key.daysLeft)}  ${key.label}`),
    ],
  };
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
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      return { ok: false, message: `--allowance must be a positive integer (cents), got "${opts.allowance}".`, exitCode: 2 };
    }
    allowance = parsed;
  }

  const org = opts.org?.trim();
  if (!org) return { ok: false, message: "Issuing a local deal key requires --org <org>.", exitCode: 2 };
  const tool = kindRaw === "percent" ? "keys_issuePercent" : "keys_issueUnlimited";
  const supported = await checkKeyTool(baseUrl, token, tool);
  if (!supported.ok) return supported;
  const payload = { org, uses: uses.value, days: days.value, label: opts.label, ...(kindRaw === "percent" ? { percent } : { allowance }) };
  const response = await requestControl(baseUrl, token, `/api/v1/tools/${tool}`, {
    method: "POST",
    idempotencyKey: `cli-staff-issue-key-${randomUUID()}`,
    body: payload,
  });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return dealFailure(response.res, "Issue deal key");
  const key = issuedKey(response.res.json, payload);
  if (!key) return { ok: false, message: "Control did not confirm the requested deal key.", exitCode: 1 };
  return {
    ok: true,
    data: { request: payload, key },
    lines: [`issued local key ${key.code} for ${org}  uses:${String(key.deal.usesLeft)}  days:${String(key.deal.daysLeft)}`],
  };
}

async function revokeKey(
  baseUrl: string,
  token: string | undefined,
  code: string | undefined,
  org: string | undefined,
): Promise<CommandResult> {
  const normalized = code?.trim().toUpperCase();
  if (!org?.trim() || !Schema.is(dealCode)(normalized)) {
    return { ok: false, message: "Usage: pnpm cli staff keys revoke <code> --org <org>", exitCode: 2 };
  }
  const supported = await checkKeyTool(baseUrl, token, "keys_revoke");
  if (!supported.ok) return supported;
  const response = await requestControl(baseUrl, token, "/api/v1/tools/keys_revoke", {
    method: "POST",
    idempotencyKey: `cli-staff-revoke-key-${randomUUID()}`,
    body: { org: org.trim(), code: normalized },
  });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return dealFailure(response.res, "Revoke deal key");
  const result = revoked(response.res.json);
  if (Option.isNone(result)) return { ok: false, message: "Control did not confirm revocation.", exitCode: 1 };
  return {
    ok: true,
    data: { code: normalized, result: result.value.value },
    lines: [`revoked local key for ${org.trim()}`],
  };
}

// spec/billing/index.md, "Story: Watch each organization's margin"
const marginOrg = Schema.String.check(Schema.isPattern(/^org_[0-9A-HJKMNP-TV-Z]{26}$/));
const marginRow = Schema.Struct({
  org_id: marginOrg,
  period: Schema.String.check(Schema.isPattern(/^\d{4}-(?:0[1-9]|1[0-2])$/)),
  revenue_cents: Schema.Natural,
  cost_cents: Schema.Natural,
  margin_cents: Schema.Int,
}).check(Schema.makeFilter((row) => row.margin_cents === row.revenue_cents - row.cost_cents));
const marginPageSize = 200;
const marginPage = Schema.decodeUnknownOption(Schema.Struct({
  kind: Schema.Literal("margins"), org: Schema.optionalKey(marginOrg),
  offset: Schema.Natural, limit: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: marginPageSize })),
  items: Schema.Array(marginRow),
}));

async function showMargins(baseUrl: string, token: string | undefined, filter: string | undefined): Promise<CommandResult> {
  const org = filter?.trim();
  if (org !== undefined && !Schema.is(marginOrg)(org)) return { ok: false, message: "Expected an organization ID for margins.", exitCode: 2 };
  const query = new URLSearchParams({ limit: String(marginPageSize) });
  if (org !== undefined) query.set("org", org);
  const rows = new Map<string, typeof marginRow.Type>();
  const invalid = { ok: false, message: "Control returned inconsistent margin data. Retry the report.", exitCode: 1 } as const;
  for (;;) {
    query.set("offset", String(rows.size));
    const response = await requestControl(baseUrl, token, `/api/v1/lists/margins?${query}`);
    if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
    if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "Fetch margins"), exitCode: 1 };
    const page = Option.getOrUndefined(marginPage(response.res.json));
    if (!page || page.org !== org || page.offset !== rows.size || page.items.length > page.limit) return invalid;
    for (const row of page.items) {
      const key = `${row.org_id}/${row.period}`;
      if ((org !== undefined && row.org_id !== org) || rows.has(key)) return invalid;
      rows.set(key, row);
    }
    if (page.items.length < page.limit) break;
  }
  const margins = [...rows.values()].map(({ org_id, period, revenue_cents, cost_cents, margin_cents }) => ({
    org: org_id, period, revenueCents: revenue_cents, costCents: cost_cents, marginCents: margin_cents,
  })).sort((a, b) => a.marginCents - b.marginCents || b.period.localeCompare(a.period) || a.org.localeCompare(b.org));
  const lines = [
    `margins (${String(margins.length)}, lowest first)`,
    ...margins.map(({ org, period, revenueCents: revenue, costCents: cost, marginCents: margin }) => {
      const pct = revenue > 0 ? `${((margin / revenue) * 100).toFixed(1)}%` : "n/a";
      return `  ${org}  ${period}  revenue:${formatCents(revenue)}  cost:${formatCents(cost)}  margin:${formatCents(margin)} (${pct})`;
    }),
  ];
  return { ok: true, data: { margins }, lines };
}

// spec/containers/index.md, "Story: Clean up after me"
const resourceName = Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_-]+$/));
const orphanInventory = Schema.decodeUnknownOption(Schema.Struct({
  orphans: Schema.NonEmptyArray(Schema.Struct({
    id: resourceName, provider: resourceName, kind: resourceName, costCents: Schema.Natural,
    org: resourceName, project: resourceName, hours: Schema.Int.check(Schema.isGreaterThanOrEqualTo(24)),
    owned: Schema.Literal(false), running: Schema.Literal(false), listed: Schema.Literal(true),
  })),
}), { onExcessProperty: "error" });
const orphanDeletion = Schema.is(Schema.Struct({
  deleted: Schema.Literal(true), org: Schema.String, project: Schema.String, container: Schema.String, id: Schema.String,
  kind: Schema.optional(Schema.Literal("done")), status: Schema.optional(Schema.Literal("deleted")), ok: Schema.optional(Schema.Literal(true)),
}));
const destroyedContainer = Schema.is(Schema.Struct({
  kind: Schema.Literal("done"), value: Schema.Struct({ phase: Schema.Literal("Destroyed") }),
}));

async function cleanupOrphans(
  baseUrl: string,
  token: string | undefined,
  deleteId: string | undefined,
  org: string | undefined,
  project: string | undefined,
  reason: string | undefined,
): Promise<CommandResult> {
  if (deleteId !== undefined && ![deleteId, org, project].every(Schema.is(resourceName))) {
    return { ok: false, message: "Use staff cleanup orphans --delete <id> --org <org> --project <project>.", exitCode: 2 };
  }
  const inventory = await requestControl(baseUrl, token, "/api/v1/lists/orphans");
  if (!inventory.ok) return { ok: false, message: inventory.message, exitCode: 1 };
  if (!inventory.res.ok) return { ok: false, message: formatHttpFailure(inventory.res.status, inventory.res.json, "List orphans"), exitCode: 1 };
  const orphans = Option.getOrUndefined(orphanInventory(inventory.res.json))?.orphans;
  if (inventory.res.status !== 200 || !orphans || new Set(orphans.map(({ id }) => id)).size !== orphans.length) {
    return { ok: false, message: "Provider inventory unavailable. Check ownership at the provider.", exitCode: 1 };
  }
  if (deleteId !== undefined) {
    const resource = orphans.find(({ id }) => id === deleteId);
    if (resource?.provider !== "boat" || resource.kind !== "sandbox" || resource.org !== org || resource.project !== project) {
      return { ok: false, message: "No matching Boat sandbox in the provider inventory.", exitCode: 1 };
    }
    const target = { org, project, container: deleteId, id: deleteId };
    const response = await requestControl(baseUrl, token, "/api/v1/tools/containers_destroy", {
      method: "POST",
      idempotencyKey: `cli-staff-cleanup-${randomUUID()}`,
      body: {
        ...target,
        ...(reason !== undefined ? { reason } : {}),
      },
    });
    if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
    if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, `Delete orphan ${deleteId}`), exitCode: 1, data: response.res.json };
    const result = response.res.json;
    if (response.res.status !== 200 || !orphanDeletion(result) || result.org !== target.org || result.project !== target.project ||
      result.container !== target.container || result.id !== target.id) {
      const state = destroyedContainer(result) ? "Control marked the container destroyed." : "Cleanup is unconfirmed.";
      return { ok: false, message: `${state} Check ${target.id} at the provider before trying again.`, exitCode: 1 };
    }
    return {
      ok: true,
      data: { deleted: target.id, result },
      lines: [`deleted orphan ${target.id}`],
    };
  }

  const lines = [
    `orphans (${String(orphans.length)})`,
    ...orphans.map(({ id, provider, kind, costCents, hours, org, project }) =>
      `  ${id}  ${provider}/${kind}  cost:${formatCents(costCents)}  unowned ${String(hours)}h  ${org}/${project}`),
  ];
  return { ok: true, data: { orphans }, lines };
}

export const staffCommand = defineCommand({
  name: "staff",
  summary: "Staff operator console for orgs, suspend/reinstate, local deal records, margins, and orphan cleanup",
  usage: "pnpm cli staff <orgs|suspend <org>|reinstate <org>|keys list|keys issue --org <org>|keys revoke <code> --org <org>|margins [--org <org>]|cleanup orphans [--delete <id> --org <org> --project <project>]> [--url <url>] [--token <token>] [--org <org>] [--project <project>] [--json]",
  flags: {
    url: { kind: "string", short: "u", once: true, description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    token: { kind: "string", short: "t", once: true, description: "Staff Bearer token (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
    org: { kind: "string", short: "o", once: true, description: "Target organization ID for margins, deal keys, or orphan cleanup" },
    project: { kind: "string", short: "p", once: true, description: "Target project ID for orphan container cleanup" },
    reason: { kind: "string", short: "r", description: "Optional audit reason for suspend, reinstate, or cleanup" },
    kind: { kind: "string", short: "k", description: "Local record type for `keys issue` (percent or unlimited). Has no effect on billing." },
    percent: { kind: "string", description: "Percentage (1..100) for `keys issue --kind percent`" },
    allowance: { kind: "string", description: "Allowance in cents for `keys issue --kind unlimited`" },
    uses: { kind: "string", description: "Number of allowed redemptions for `keys issue` (default: 1)" },
    days: { kind: "string", description: "Days until expiry for `keys issue` (default: 30)" },
    label: { kind: "string", short: "l", description: "Optional display label for `keys issue`" },
    delete: { kind: "string", once: true, description: "Orphan resource ID to delete at the provider for `cleanup orphans --delete <id>`" },
  },
  run: async ({ flags, positionals }) => {
    const baseUrl = resolveUrl(flags.url);
    if (baseUrl === undefined) {
      return { ok: false, message: `Invalid --url "${String(flags.url)}". Expected an http(s) URL.`, exitCode: 2 };
    }
    const token = resolveToken(flags.token);
    const [action, sub, third] = positionals;

    if (action !== "cleanup" && (flags.delete !== undefined || flags.project !== undefined)) {
      return { ok: false, message: "Use --delete and --project only with staff cleanup orphans.", exitCode: 2 };
    }
    if (action === "orgs") return listOrgs(baseUrl, token);
    if (action === "suspend" || action === "reinstate") {
      if (third !== undefined || flags.org !== undefined) return { ok: false, message: "Specify one organization as a positional argument.", exitCode: 2 };
      return toggleOrg(baseUrl, token, action, sub, flags.reason);
    }
    if (action === "margins") {
      if (third !== undefined || (flags.org !== undefined && sub !== undefined)) {
        return { ok: false, message: "Choose at most one organization for margins.", exitCode: 2 };
      }
      return showMargins(baseUrl, token, flags.org ?? sub);
    }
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
      if (sub === "revoke") return revokeKey(baseUrl, token, third, flags.org);
      return { ok: false, message: `Unknown keys subcommand "${sub}". Use list, issue, or revoke.`, exitCode: 2 };
    }
    if (action === "cleanup") {
      if (third !== undefined || (flags.delete !== undefined && sub !== "orphans")) {
        return { ok: false, message: "Choose one resource with staff cleanup orphans --delete <id> --org <org> --project <project>.", exitCode: 2 };
      }
      if (sub === "orphans" || sub === undefined) {
        return cleanupOrphans(baseUrl, token, flags.delete, flags.org, flags.project, flags.reason);
      }
      return { ok: false, message: `Unknown cleanup target "${sub}". Use "cleanup orphans".`, exitCode: 2 };
    }

    return {
      ok: false,
      message: "Usage: pnpm cli staff <orgs|suspend <org>|reinstate <org>|keys list|keys issue --org <org>|keys revoke <code> --org <org>|margins|cleanup orphans>",
      exitCode: 2,
    };
  },
});
