import { spawn } from "node:child_process";
import path from "node:path";
import { defineCommand, type CliContext, type CommandResult } from "../runner.ts";

const PROBE = `
import { Effect } from "effect"
import { probe } from "./src/index.ts"
const base = process.env.GATEWAY_URL
const outcome = await Effect.runPromise(Effect.result(probe(base, process.env.GATEWAY_BUILD_KEY)))
process.stdout.write(JSON.stringify(outcome._tag === "Success" ? outcome.success : { base, unreachable: true }) + "\\n")
`;

interface Probed {
  readonly base: string;
  readonly ok?: boolean;
  readonly unreachable?: boolean;
  readonly missing?: readonly string[];
  readonly streamed?: boolean;
  readonly toolUse?: boolean;
}

function probed(ctx: CliContext, base: string, key: string): Promise<Probed | undefined> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--import", "vibelang/register", "--input-type=module", "--eval", PROBE], {
      cwd: path.join(ctx.rootDir, "packages/models"),
      env: { ...process.env, GATEWAY_URL: base, GATEWAY_BUILD_KEY: key },
      stdio: ["ignore", "pipe", "inherit"],
    });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { out += chunk; });
    child.once("error", () => resolve(undefined));
    child.once("close", (code) => {
      if (code !== 0) return resolve(undefined);
      const line = out.trim().split("\n").pop() ?? "";
      try {
        resolve(JSON.parse(line) as Probed);
      } catch {
        resolve(undefined);
      }
    });
  });
}

function unconfigured(required: boolean, base: string, why: string): CommandResult {
  return required
    ? { ok: false, message: `A deploy stops here: ${why}.`, exitCode: 1, data: { base, missing: why } }
    : { ok: true, data: { base, skipped: why }, lines: [`skipped: ${why}`] };
}

async function probeGateway(ctx: CliContext, url: string | undefined, flagKey: string | undefined, required: boolean): Promise<CommandResult> {
  const key = (flagKey ?? process.env.GATEWAY_BUILD_KEY ?? process.env.GATEWAY_CHAT_KEY ?? "").trim();
  const base = (url ?? process.env.GATEWAY_URL ?? "").trim().replace(/\/+$/, "");
  if (base === "") return unconfigured(required, base, "no gateway address: set GATEWAY_URL or pass --url");
  if (key === "") return unconfigured(required, base, "no gateway key: set GATEWAY_BUILD_KEY or pass --key");
  const result = await probed(ctx, base, key);
  if (result === undefined) return { ok: false, message: "The probe did not finish; its output is above.", exitCode: 1 };
  const lines = [
    `${base}`,
    `  models     ${result.missing === undefined ? "unknown" : result.missing.length === 0 ? "both model tiers offered" : `missing ${result.missing.join(", ")}`}`,
    `  streaming  ${result.streamed === true ? "yes" : "no"}`,
    `  tool use   ${result.toolUse === true ? "yes" : "no"}`,
  ];
  if (result.ok !== true) return { ok: false, message: result.unreachable === true ? `Could not reach ${base}.` : lines.join("\n"), exitCode: 1, data: result };
  return { ok: true, data: result, lines };
}

export const gatewayCommand = defineCommand({
  name: "gateway",
  summary: "Probe the model gateway: every size's model is offered, replies stream, and tool use works",
  usage: "pnpm cli gateway probe [--url <base>] [--key <key>] [--required] [--json]",
  flags: {
    url: { kind: "string", short: "u", description: "Gateway base URL (defaults to GATEWAY_URL)" },
    key: { kind: "string", short: "k", description: "Gateway key (defaults to GATEWAY_BUILD_KEY, then GATEWAY_CHAT_KEY)" },
    required: { kind: "boolean", description: "Fail, as a deploy must, when no gateway address or key is set" },
  },
  run: async ({ flags, positionals }, ctx) => {
    const [action] = positionals;
    if (action !== "probe") return { ok: false, message: "Usage: pnpm cli gateway probe [--url <base>] [--key <key>]", exitCode: 2 };
    return probeGateway(ctx, flags.url, flags.key, flags.required);
  },
});
