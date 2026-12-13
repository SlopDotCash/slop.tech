import { asArray, asRecord, formatHttpFailure, requestControl, resolveToken, resolveUrl, textOf } from "../control.ts";
import { defineCommand, type CommandResult } from "../runner.ts";

const usage = "pnpm cli queue dead [--redrive [<id>...]] [--url <url>] [--token <token>] [--json]";

function letterLine(entry: unknown): string {
  const letter = asRecord(entry);
  const kind = textOf(asRecord(letter?.body)?.kind, "unknown");
  const died = new Date(Number(letter?.diedAt ?? 0)).toISOString();
  const why = textOf(letter?.why);
  return `  ${textOf(letter?.id, "?")}  ${kind}  died ${died}${why === "" ? "" : `  last redrive failed: ${why}`}`;
}

async function listDead(baseUrl: string, token: string | undefined): Promise<CommandResult> {
  const response = await requestControl(baseUrl, token, "/api/v1/queue/dead");
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "List dead letters"), exitCode: 1, data: response.res.json };
  const letters = asArray(asRecord(response.res.json)?.letters);
  return { ok: true, data: { letters }, lines: [`dead letters (${String(letters.length)}, oldest first)`, ...letters.map(letterLine)] };
}

async function redrive(baseUrl: string, token: string | undefined, ids: readonly string[]): Promise<CommandResult> {
  const response = await requestControl(baseUrl, token, "/api/v1/queue/dead/redrive", { method: "POST", body: { ids } });
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "Redrive dead letters"), exitCode: 1, data: response.res.json };
  const data = asRecord(response.res.json);
  const redriven = asArray(data?.redriven).map((id) => textOf(id));
  const failed = asArray(data?.failed).map((entry) => ({ id: textOf(asRecord(entry)?.id), why: textOf(asRecord(entry)?.why) }));
  const lines = [`redriven ${String(redriven.length)}, still dead ${String(failed.length)}`, ...redriven.map((id) => `  done  ${id}`), ...failed.map((entry) => `  failed  ${entry.id}  ${entry.why}`)];
  return failed.length === 0
    ? { ok: true, data: { redriven, failed }, lines }
    : { ok: false, message: lines.join("\n"), exitCode: 1, data: { redriven, failed } };
}

export const queueCommand = defineCommand({
  name: "queue",
  summary: "List the control queue's dead letters and run them again",
  usage,
  flags: {
    redrive: { kind: "boolean", description: "Run each dead letter, or only the ids given, once more; one that succeeds leaves the list" },
    url: { kind: "string", short: "u", description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    token: { kind: "string", short: "t", description: "Staff Bearer token (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
  },
  run: async ({ flags, positionals }) => {
    const baseUrl = resolveUrl(flags.url);
    if (baseUrl === undefined) return { ok: false, message: `Invalid --url "${String(flags.url)}". Expected an http(s) URL.`, exitCode: 2 };
    const [action, ...ids] = positionals;
    if (action !== "dead" || (!flags.redrive && ids.length > 0)) return { ok: false, message: `Usage: ${usage}`, exitCode: 2 };
    const token = resolveToken(flags.token);
    return flags.redrive ? redrive(baseUrl, token, ids) : listDead(baseUrl, token);
  },
});
