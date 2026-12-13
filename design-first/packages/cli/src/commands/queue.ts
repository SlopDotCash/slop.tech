import { asArray, asRecord, formatHttpFailure, requestControl, resolveToken, resolveUrl, textOf } from "../control.ts";
import { defineCommand, type CommandResult } from "../runner.ts";

const usage = "pnpm cli queue dead [--redrive [<id>...] | <id> --why <reason>] [--url <url>] [--token <token>] [--json]";

function letterLine(entry: unknown): string {
  const letter = asRecord(entry);
  const died = new Date(Number(letter?.diedAt ?? 0)).toISOString();
  const org = textOf(letter?.org);
  const why = textOf(letter?.why);
  return `  ${textOf(letter?.id, "?")}  ${textOf(letter?.kind, "unknown")}${org === "" ? "" : `  ${org}`}  died ${died}${why === "" ? "" : `  last failed: ${why}`}`;
}

async function listDead(baseUrl: string, token: string | undefined): Promise<CommandResult> {
  const response = await requestControl(baseUrl, token, "/api/v1/queue/dead");
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "List dead letters"), exitCode: 1, data: response.res.json };
  const letters = asArray(asRecord(response.res.json)?.letters);
  return { ok: true, data: { letters }, lines: [`dead letters (${String(letters.length)}, oldest first)`, ...letters.map(letterLine)] };
}

async function openDead(baseUrl: string, token: string | undefined, id: string, why: string): Promise<CommandResult> {
  const response = await requestControl(baseUrl, token, "/api/v1/queue/dead/open", { method: "POST", body: { id, why } });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "Open dead letter"), exitCode: 1, data: response.res.json };
  const letter = asRecord(asRecord(response.res.json)?.letter);
  return { ok: true, data: { letter }, lines: [letterLine(letter), JSON.stringify(letter?.body ?? null, null, 2)] };
}

async function redrive(baseUrl: string, token: string | undefined, ids: readonly string[]): Promise<CommandResult> {
  const response = await requestControl(baseUrl, token, "/api/v1/queue/dead/redrive", { method: "POST", body: { ids } });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "Redrive dead letters"), exitCode: 1, data: response.res.json };
  const data = asRecord(response.res.json);
  const redriven = asArray(data?.redriven).map((id) => textOf(id));
  const failed = asArray(data?.failed).map((entry) => ({ id: textOf(asRecord(entry)?.id), why: textOf(asRecord(entry)?.why) }));
  const forgotten = asArray(data?.forgotten).map((id) => textOf(id));
  const lines = [
    `redriven ${String(redriven.length)}, still dead ${String(failed.length)}, forgotten with their purged space ${String(forgotten.length)}`,
    ...redriven.map((id) => `  done  ${id}`),
    ...failed.map((entry) => `  failed  ${entry.id}  ${entry.why}`),
    ...forgotten.map((id) => `  forgotten  ${id}`),
  ];
  return failed.length === 0
    ? { ok: true, data: { redriven, failed, forgotten }, lines }
    : { ok: false, message: lines.join("\n"), exitCode: 1, data: { redriven, failed, forgotten } };
}

export const queueCommand = defineCommand({
  name: "queue",
  summary: "List the control queue's dead letters and run them again",
  usage,
  flags: {
    redrive: { kind: "boolean", description: "Run each dead letter, or only the ids given, once more; one that succeeds leaves the list, and one whose space was purged is forgotten" },
    why: { kind: "string", short: "w", description: "Why you open the one dead letter named, recorded as a staff opening of its space; shows its body" },
    url: { kind: "string", short: "u", description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    token: { kind: "string", short: "t", description: "Staff Bearer token (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
  },
  run: async ({ flags, positionals }) => {
    const baseUrl = resolveUrl(flags.url);
    if (baseUrl === undefined) return { ok: false, message: `Invalid --url "${String(flags.url)}". Expected an http(s) URL.`, exitCode: 2 };
    const [action, ...ids] = positionals;
    const why = typeof flags.why === "string" ? flags.why : undefined;
    const [only] = ids;
    if (action !== "dead" || (why !== undefined && (flags.redrive || only === undefined || ids.length > 1)) || (why === undefined && !flags.redrive && ids.length > 0)) return { ok: false, message: `Usage: ${usage}`, exitCode: 2 };
    const token = resolveToken(flags.token);
    if (why !== undefined && only !== undefined) return openDead(baseUrl, token, only, why);
    return flags.redrive ? redrive(baseUrl, token, ids) : listDead(baseUrl, token);
  },
});
