import { asArray, asRecord, formatHttpFailure, requestControl, resolveToken, resolveUrl, textOf } from "../control.ts";
import { defineCommand, type CommandResult } from "../runner.ts";

interface Place {
  readonly org: string | undefined;
  readonly project: string | undefined;
}

function placeQuery(fields: Readonly<Record<string, string | undefined>>): string {
  return new URLSearchParams(Object.entries(fields).flatMap(([name, value]) => (value === undefined ? [] : [[name, value]]))).toString();
}

async function listCalls(baseUrl: string, token: string | undefined, place: Place, trace: string | undefined, reason: string | undefined): Promise<CommandResult> {
  if (reason === undefined || reason.trim() === "") {
    return { ok: false, message: "Usage: pnpm cli calls list --reason <why> [--org <org>] [--project <project>] [--trace <trace>]", exitCode: 2 };
  }
  const response = await requestControl(baseUrl, token, `/api/v1/lists/calls?${placeQuery({ ...place, trace, reason })}`);
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "List calls"), exitCode: 1, data: response.res.json };
  const calls = asArray(asRecord(response.res.json)?.items);
  return {
    ok: true,
    data: { calls },
    lines: [
      `calls (${String(calls.length)})`,
      ...calls.map((entry) => {
        const call = asRecord(entry);
        return `  ${textOf(call?.call, "?")}  ${textOf(call?.size)}  ${textOf(call?.phase)}  trace:${textOf(call?.trace)}`;
      }),
    ],
  };
}

async function showCall(baseUrl: string, token: string | undefined, call: string | undefined, place: Place, reason: string | undefined): Promise<CommandResult> {
  if (call === undefined || call.trim() === "" || reason === undefined || reason.trim() === "") {
    return { ok: false, message: "Usage: pnpm cli calls show <call> --reason <why> [--org <org> --project <project>]", exitCode: 2 };
  }
  const response = await requestControl(baseUrl, token, `/api/v1/calls/${encodeURIComponent(call)}?${placeQuery({ ...place, reason })}`);
  if (!response.ok) return { ok: false, message: response.message, exitCode: 1 };
  if (!response.res.ok) return { ok: false, message: formatHttpFailure(response.res.status, response.res.json, "Show call"), exitCode: 1, data: response.res.json };
  const body = asRecord(response.res.json);
  const record = asRecord(body?.record);
  const usage = asRecord(record?.usage);
  const whole = asRecord(body?.whole);
  return {
    ok: true,
    data: body,
    lines: [
      `${call}  ${textOf(record?.size)} (${textOf(record?.model)})  ${textOf(record?.phase)}  trace:${textOf(record?.trace)}  stored attempt ${textOf(body?.attempt, "none")} of ${textOf(body?.attempts, "0")}`,
      `  usage  in:${textOf(usage?.input, "0")} out:${textOf(usage?.output, "0")} cached:${textOf(usage?.cached, "0")}`,
      `  request   ${textOf(record?.request)}`,
      `  response  ${textOf(record?.response)}`,
      `  whole     request ${String(textOf(whole?.request).length)} characters, response ${String(textOf(whole?.response).length)} characters`,
    ],
  };
}

export const callsCommand = defineCommand({
  name: "calls",
  summary: "Staff: list recorded model calls, or show one call's masked request and response; each opening is recorded once with its reason",
  usage: "pnpm cli calls <list --reason <why> [--org <org>] [--project <project>] [--trace <trace>]|show <call> --reason <why> [--org <org> --project <project>]> [--url <url>] [--token <token>] [--json]",
  flags: {
    url: { kind: "string", short: "u", description: "Control API base URL (defaults to VC_CONTROL_URL or http://127.0.0.1:8787)" },
    token: { kind: "string", short: "t", description: "Staff Bearer token (defaults to VC_STAFF_TOKEN or VC_API_TOKEN)" },
    org: { kind: "string", short: "o", description: "Only the calls of this organization" },
    project: { kind: "string", short: "p", description: "Only the calls of this project (with --org)" },
    trace: { kind: "string", description: "Only the calls of this send or build" },
    reason: { kind: "string", short: "r", description: "Why staff read this record; it is recorded with the reading" },
  },
  run: async ({ flags, positionals }) => {
    const baseUrl = resolveUrl(flags.url);
    if (baseUrl === undefined) return { ok: false, message: `Invalid --url "${String(flags.url)}". Expected an http(s) URL.`, exitCode: 2 };
    const token = resolveToken(flags.token);
    const [action, call] = positionals;
    const place = { org: flags.org, project: flags.project };
    if (action === "list" || action === undefined) return listCalls(baseUrl, token, place, flags.trace, flags.reason);
    if (action === "show") return showCall(baseUrl, token, call, place, flags.reason);
    return { ok: false, message: `Unknown calls action "${action}". Use list or show.`, exitCode: 2 };
  },
});
