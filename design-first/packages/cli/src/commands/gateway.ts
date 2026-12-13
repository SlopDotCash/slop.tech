import { spawn } from "node:child_process";
import path from "node:path";
import { defineCommand, type CliContext, type CommandResult } from "../runner.ts";

const PROBE = `
import { Effect } from "effect"
import { probe } from "./src/index.ts"
const [base, key] = JSON.parse(process.argv[1])
const outcome = await Effect.runPromise(Effect.result(probe(base, key)))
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
    const child = spawn(process.execPath, ["--import", "vibelang/register", "--input-type=module", "--eval", PROBE, JSON.stringify([base, key])], {
      cwd: path.join(ctx.rootDir, "packages/models"),
      stdio: ["ignore", "pipe", "inherit"],
    });
    let out = "";
    child.stdout.on("data", (chunk: Buffer) => { out += chunk.toString(); });
    child.once("exit", () => {
      const line = out.trim().split("\n").pop() ?? "";
      try {
        resolve(JSON.parse(line) as Probed);
      } catch {
        resolve(undefined);
      }
    });
  });
}

async function probeGateway(ctx: CliContext, url: string | undefined, flagKey: string | undefined): Promise<CommandResult> {
  const key = (flagKey ?? process.env.GATEWAY_BUILD_KEY ?? process.env.GATEWAY_CHAT_KEY ?? "").trim();
  const base = (url ?? process.env.GATEWAY_URL ?? "").trim().replace(/\/+$/, "");
  if (base === "") return { ok: true, data: { skipped: "no gateway address: set GATEWAY_URL or pass --url" }, lines: ["skipped: no gateway address"] };
  if (key === "") return { ok: true, data: { base, skipped: "no gateway key: set GATEWAY_BUILD_KEY or pass --key" }, lines: [`skipped ${base}: no gateway key`] };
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
  usage: "pnpm cli gateway probe [--url <base>] [--key <key>] [--json]",
  flags: {
    url: { kind: "string", short: "u", description: "Gateway base URL (defaults to GATEWAY_URL)" },
    key: { kind: "string", short: "k", description: "Gateway key (defaults to GATEWAY_BUILD_KEY, then GATEWAY_CHAT_KEY)" },
  },
  run: async ({ flags, positionals }, ctx) => {
    const [action] = positionals;
    if (action !== "probe") return { ok: false, message: "Usage: pnpm cli gateway probe [--url <base>] [--key <key>]", exitCode: 2 };
    return probeGateway(ctx, flags.url, flags.key);
  },
});
