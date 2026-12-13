import { createHmac, randomUUID } from "node:crypto";
import { asArray, asRecord, formatHttpFailure, requestControl, resolveToken, resolveUrl, textOf } from "../control.ts";
import { defineCommand, type CommandResult } from "../runner.ts";

function formatCents(value: unknown): string {
  const cents = typeof value === "number" && Number.isFinite(value) ? value : 0;
  return `$${(cents / 100).toFixed(2)}`;
}

const personIdPattern = /^per_[0-9A-HJKMNP-TV-Z]{26}$/;

function mintToken(person: string | undefined, ttlRaw: string | undefined): CommandResult {
  const secret = (process.env.STAFF_SECRET ?? "").trim();
  const minutes = ttlRaw === undefined ? 60 : Number(ttlRaw);
  if (person === undefined || !personIdPattern.test(person.trim()) || !Number.isInteger(minutes) || minutes < 1 || minutes > 720) {
    return { ok: false, message: "Usage: pnpm cli staff token --person <per_…> [--ttl <minutes, 1 to 720>] with STAFF_SECRET set", exitCode: 2 };
  }
  if (secret === "") return { ok: false, message: "STAFF_SECRET is not set: a staff token is signed with the deployment's STAFF_SECRET.", exitCode: 2 };
  const exp = Date.now() + minutes * 60_000;
  const body = Buffer.from(JSON.stringify({ person: person.trim(), exp })).toString("base64url");
  const token = `vc_staff_${body}.${createHmac("sha256", secret).update(`staff:${body}`).digest("base64url")}`;
  return { ok: true, data: { person: person.trim(), exp, token }, lines: [token] };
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
  summary: "Staff operator console: mint a staff token, suspend or reinstate an account, and margins",
  usage: "pnpm cli staff <token --person <person> [--ttl <minutes>]|suspend <person> --reason <text>|reinstate <person>|margins [--person <person>]> [--url <url>] [--token <token>] [--json]",
  flags: {
    url: { kind: "string", short: "u", description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    token: { kind: "string", short: "t", description: "Staff Bearer token (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
    person: { kind: "string", short: "p", description: "Person whose margins to show" },
    reason: { kind: "string", short: "r", description: "Why: required to suspend, optional to reinstate, at most 500 characters" },
    ttl: { kind: "string", description: "Minutes a minted staff token lasts (default 60, at most 720)" },
  },
  run: async ({ flags, positionals }) => {
    const baseUrl = resolveUrl(flags.url);
    if (baseUrl === undefined) {
      return { ok: false, message: `Invalid --url "${String(flags.url)}". Expected an http(s) URL.`, exitCode: 2 };
    }
    const token = resolveToken(flags.token);
    const [action, sub] = positionals;

    if (action === "token") return mintToken(flags.person ?? sub, flags.ttl);
    if (action === "suspend") return toggleAccount(baseUrl, token, "suspend", sub, flags.reason);
    if (action === "reinstate") return toggleAccount(baseUrl, token, "reinstate", sub, flags.reason);
    if (action === "margins") return showMargins(baseUrl, token, flags.person ?? sub);

    return {
      ok: false,
      message: "Usage: pnpm cli staff <token --person <person>|suspend <person> --reason <text>|reinstate <person>|margins>",
      exitCode: 2,
    };
  },
});
