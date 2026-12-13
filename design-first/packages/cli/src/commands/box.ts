import { spawn } from "node:child_process";
import path from "node:path";
import { defineCommand, type CliContext, type CommandResult } from "../runner.ts";

const PROBE = `
import { Effect } from "effect"
import { dropOneOff, makeOneOff, readied, runIn } from "./src/index.ts"
const url = process.env.BOAT_API_URL
const boat = { url, apiKey: process.env.BOAT_API_KEY }
const sandbox = await makeOneOff(boat, { name: "vc-box-probe", labels: { role: "probe" }, ttlSeconds: 300 }).catch(() => undefined)
if (sandbox === undefined) {
  process.stdout.write(JSON.stringify({ url, unreachable: true }) + "\\n")
} else {
  const state = await Effect.runPromise(Effect.result(readied(boat, sandbox)))
  const ready = state._tag === "Success" && state.success === "ready"
  const ran = ready ? await runIn(boat, sandbox, { command: "command -v vc-box && vc-box", env: {}, reaches: [], timeoutSeconds: 30 }).catch(() => undefined) : undefined
  await dropOneOff(boat, sandbox)
  process.stdout.write(JSON.stringify({ url, ready, exitCode: ran?.exitCode ?? null, output: ran?.output ?? "" }) + "\\n")
}
`;

interface Probed {
  readonly url: string;
  readonly unreachable?: boolean;
  readonly ready?: boolean;
  readonly exitCode?: number | null;
  readonly output?: string;
}

function probed(ctx: CliContext, url: string, key: string): Promise<Probed | undefined> {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, ["--import", "vibelang/register", "--input-type=module", "--eval", PROBE], {
      cwd: path.join(ctx.rootDir, "packages/kit"),
      env: { ...process.env, BOAT_API_URL: url, BOAT_API_KEY: key },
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

async function probeBox(ctx: CliContext, flagUrl: string | undefined, flagKey: string | undefined): Promise<CommandResult> {
  const url = (flagUrl ?? process.env.BOAT_API_URL ?? "").trim().replace(/\/+$/, "");
  const key = (flagKey ?? process.env.BOAT_API_KEY ?? "").trim();
  if (url === "") return { ok: true, data: { skipped: "no Boat address: set BOAT_API_URL or pass --url" }, lines: ["skipped: no Boat address"] };
  if (key === "") return { ok: true, data: { url, skipped: "no Boat key: set BOAT_API_KEY or pass --key" }, lines: [`skipped ${url}: no Boat key`] };
  const result = await probed(ctx, url, key);
  if (result === undefined) return { ok: false, message: "The probe did not finish; its output is above.", exitCode: 1 };
  if (result.unreachable === true) return { ok: false, message: `Boat at ${url} made no machine.`, exitCode: 1, data: result };
  const found = result.exitCode === 2 && (result.output ?? "").includes("usage: vc-box task");
  const lines = [
    url,
    `  machine  ${result.ready === true ? "ready" : "never ready"}`,
    `  vc-box   ${found ? "on the PATH of a new task machine" : `missing: ${(result.output ?? "").slice(0, 200) || "no output"}`}`,
  ];
  const data = { ...result, found };
  return found ? { ok: true, data, lines } : { ok: false, message: lines.join("\n"), exitCode: 1, data };
}

export const boxCommand = defineCommand({
  name: "box",
  summary: "Probe Boat: a new task machine starts and has the build helper vc-box on its PATH",
  usage: "pnpm cli box probe [--url <boat base>] [--key <key>] [--json]",
  flags: {
    url: { kind: "string", short: "u", description: "Boat API base URL (defaults to BOAT_API_URL)" },
    key: { kind: "string", short: "k", description: "Boat API key (defaults to BOAT_API_KEY)" },
  },
  run: async ({ flags, positionals }, ctx) => {
    const [action] = positionals;
    if (action !== "probe") return { ok: false, message: "Usage: pnpm cli box probe [--url <boat base>] [--key <key>]", exitCode: 2 };
    return probeBox(ctx, flags.url, flags.key);
  },
});
