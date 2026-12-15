import { spawn } from "node:child_process";
import path from "node:path";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";
import { Schema } from "effect";
import { defineCommand, type CliContext, type CommandResult } from "../runner.ts";

const SIGNALS = ["SIGINT", "SIGTERM", "SIGHUP"] as const;

const NAMES = `
import { twinNames } from "./src/index.ts"
const unknownTwins = (asked) => asked.filter((name) => !twinNames.includes(name))
const refuse = (unknown) => {
  process.stdout.write(JSON.stringify({ refused: \`Unknown twin: \${unknown.join(", ")}. Twins: \${twinNames.join(", ")}.\` }) + "\\n")
  process.exit(0)
}
`;

const UP = `${NAMES}
import { Effect, Fiber } from "effect"
import { Twins, startTwins } from "./src/index.ts"
const [only, port] = JSON.parse(process.argv[1])
const asked = only === null ? [...twinNames] : [...new Set([...only, "clock"])]
if (unknownTwins(asked).length > 0) refuse(unknownTwins(asked))
const fiber = Effect.runFork(Effect.scoped(Effect.gen(function* () {
  const { endpoints } = yield* Twins
  process.stdout.write(JSON.stringify({ twins: asked, endpoints, controls: endpoints.clock.replace(/\\/clock$/, "/__twin") }) + "\\n")
  yield* Effect.never
}).pipe(Effect.provide(startTwins(asked, port)))))
// A tree kill delivers SIGTERM twice (directly and forwarded by the CLI), so
// every signal stays handled: a repeat must not end the process on the
// default action before the scope finalizers have killed what the twins own.
let stopping = false
const stop = () => {
  if (stopping) return
  stopping = true
  Effect.runFork(Fiber.interrupt(fiber))
}
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(signal, stop)
process.stdin.once("end", stop)
process.stdin.resume()
await Effect.runPromise(Effect.exit(Fiber.join(fiber)))
process.exit(0)
`;

const VERIFY = `${NAMES}
import { Effect } from "effect"
import { realFrom, twinOnly, verify, walkTwin } from "./test/contracts.vibe"
import { Twins, startTwins } from "./src/index.ts"
const [name] = JSON.parse(process.argv[1])
if (unknownTwins([name]).length > 0) refuse(unknownTwins([name]))
const found = realFrom(name, process.env)
const verdict = "real" in found
  ? { twin: name, ...(await Effect.runPromise(verify(name, found.real))) }
  : { twin: name, skipped: found.skipped, steps: twinOnly(await Effect.runPromise(Effect.scoped(Effect.gen(function* () {
      const { endpoints } = yield* Twins
      return yield* walkTwin(name, endpoints[name])
    }).pipe(Effect.provide(startTwins([name, "clock"])))))) }
process.stdout.write(JSON.stringify(verdict) + "\\n")
process.exit(0)
`;

const PARITY = `
import { githubParity } from "./test/github-parity.ts"
try {
  process.stdout.write(JSON.stringify(await githubParity()) + "\\n")
} catch (error) {
  process.stdout.write(JSON.stringify({ matchesContracts: false, agrees: false, oracle: "@emulators/github@0.15.0", steps: [], boundaries: [], error: String(error) }) + "\\n")
}
`;

interface ParityVerdict {
  readonly matchesContracts: boolean;
  readonly agrees: boolean;
  readonly oracle: string;
  readonly steps: ReadonlyArray<{ readonly label: string; readonly twin: number; readonly oracle: number }>;
  readonly boundaries: ReadonlyArray<string>;
  readonly error?: string;
}

async function parity(ctx: CliContext, name: string | undefined): Promise<CommandResult> {
  if (name !== "github") return { ok: false, message: "Use pnpm cli twin parity github.", exitCode: 2 };
  const child = launch(ctx, PARITY, []);
  const verdict = await firstLine<ParityVerdict>(child, ctx, "agrees");
  child.kill();
  if (verdict === undefined || "refused" in verdict) return { ok: false, message: "GitHub emulator parity did not complete; its output is above.", exitCode: 1 };
  const lines = [
    `github: ${verdict.matchesContracts ? "verified expected behavior against" : "failed comparison with"} ${verdict.oracle}`,
    ...verdict.steps.map((step) => `  ${step.label}: twin ${String(step.twin)}, oracle ${String(step.oracle)}`),
    ...verdict.boundaries,
    ...(verdict.error === undefined ? [] : [verdict.error]),
  ];
  return verdict.matchesContracts ? { ok: true, data: verdict, lines } : { ok: false, message: lines.join("\n"), data: verdict, exitCode: 1 };
}

interface Step {
  readonly label: string;
  readonly twin: number;
  readonly real?: number;
}

type Verdict =
  | { readonly twin: string; readonly agrees: boolean; readonly diffs: ReadonlyArray<string>; readonly steps: ReadonlyArray<Step> }
  | { readonly twin: string; readonly skipped: string; readonly steps: ReadonlyArray<Step> };

interface Up {
  readonly twins: ReadonlyArray<string>;
  readonly endpoints: Readonly<Record<string, string>>;
  readonly controls: string;
}

interface Refused {
  readonly refused: string;
}

function launch(ctx: CliContext, program: string, args: unknown) {
  return spawn(process.execPath, ["--import", "vibelang/register", "--input-type=module", "--eval", program, JSON.stringify(args)], {
    cwd: path.join(ctx.rootDir, "packages/twins"),
    stdio: ["pipe", "pipe", "inherit"],
  });
}

function firstLine<T>(child: ReturnType<typeof launch>, ctx: CliContext, marker: keyof T): Promise<T | Refused | undefined> {
  return new Promise((resolve) => {
    let answered = false;
    createInterface({ input: child.stdout }).on("line", (line) => {
      const parsed = answered ? undefined : parseLine<T>(line, marker);
      if (parsed === undefined) {
        ctx.io.writeErr(`${line}\n`);
        return;
      }
      answered = true;
      resolve(parsed);
    });
    child.once("exit", () => { resolve(undefined); });
  });
}

function parseLine<T>(line: string, marker: keyof T): T | Refused | undefined {
  try {
    const value: unknown = JSON.parse(line);
    if (typeof value !== "object" || value === null) return undefined;
    if ("refused" in value && typeof value.refused === "string") return { refused: value.refused };
    return marker in value ? (value as T) : undefined;
  } catch {
    return undefined;
  }
}

function parseOnly(only: string | undefined): readonly string[] | null {
  return only === undefined ? null : only.split(",").map((name) => name.trim()).filter((name) => name !== "");
}

async function up(ctx: CliContext, only: string | undefined, port: string | undefined): Promise<CommandResult> {
  const portNumber = port === undefined ? 0 : Number(port);
  if (!Number.isInteger(portNumber) || portNumber < 0 || portNumber > 65_535) return { ok: false, message: `--port must be a port number, not ${String(port)}.`, exitCode: 2 };
  const child = launch(ctx, UP, [parseOnly(only), portNumber]);
  const ready = await firstLine<Up>(child, ctx, "endpoints");
  if (ready === undefined || "refused" in ready) {
    child.kill();
    return ready === undefined ? { ok: false, message: "The twins did not start; their output is above.", exitCode: 1 } : { ok: false, message: ready.refused, exitCode: 2 };
  }
  let stopping = false;
  const stop = () => {
    if (stopping) return;
    stopping = true;
    child.kill("SIGTERM");
  };
  for (const signal of SIGNALS) process.on(signal, stop);
  child.once("exit", (code) => { process.exit(code ?? 0); });
  return {
    ok: true,
    data: ready,
    lines: [
      ...ready.twins.map((name) => `${name.padEnd(11)}${ready.endpoints[name] ?? ""}`),
      `controls   ${ready.controls}/{reset,clock,calls,fail}`,
      "Serving until Ctrl+C.",
    ],
  };
}

async function verify(ctx: CliContext, name: string | undefined): Promise<CommandResult> {
  if (name === undefined) return { ok: false, message: "Name the twin to verify: pnpm cli twin verify <name>.", exitCode: 2 };
  const child = launch(ctx, VERIFY, [name]);
  const verdict = await firstLine<Verdict>(child, ctx, "steps");
  child.kill();
  if (verdict === undefined) return { ok: false, message: `Verifying the ${name} twin failed; its output is above.`, exitCode: 1 };
  if ("refused" in verdict) return { ok: false, message: verdict.refused, exitCode: 2 };
  const steps = verdict.steps.map((step) => `  ${step.label}: twin ${String(step.twin)}${step.real === undefined ? "" : `, real ${String(step.real)}`}`);
  if ("skipped" in verdict) return { ok: true, data: verdict, lines: [`${name}: ${verdict.skipped}, so the journey ran against the twin only`, ...steps] };
  const lines = [`${name}: ${verdict.agrees ? "the twin agrees with the real service" : "the twin differs from the real service"}`, ...steps, ...verdict.diffs.map((diff) => `  ${diff}`)];
  return verdict.agrees ? { ok: true, data: verdict, lines } : { ok: false, message: lines.join("\n"), exitCode: 1, data: verdict };
}

// spec/checks/index.md, "Story: Check every change"
async function websites(sites: readonly string[], run: string | undefined, browse: boolean, tasks: boolean): Promise<CommandResult> {
  const root = process.env.VIBESTACK_EMULATORS_DIR;
  if (!root || !path.isAbsolute(root)) {
    return { ok: false, message: "Set VIBESTACK_EMULATORS_DIR to the absolute path of a trusted vibestack-emulators checkout.", exitCode: 2 };
  }
  const options = { sites, run, browse, ...(tasks ? { tasks } : {}) };
  const Client = Schema.Struct({
    websiteCommand: Schema.declare((fn): fn is (input: typeof options) => unknown => typeof fn === "function"),
    practiceTasks: Schema.optional(Schema.Unknown),
  });
  const Result = Schema.Struct({
    ok: Schema.Literal(true), data: Schema.Record(Schema.String, Schema.Unknown), lines: Schema.Array(Schema.String),
  });
  const source: unknown = await import(pathToFileURL(path.join(root, "qa/consumer.mjs")).href);
  const { websiteCommand, practiceTasks } = Schema.decodeUnknownSync(Client)(source);
  if (tasks && typeof practiceTasks !== "function") {
    return { ok: false, message: "Update vibestack-emulators to use --tasks.", exitCode: 2 };
  }
  return Schema.decodeUnknownSync(Result)(await websiteCommand(options));
}

export const twinCommand = defineCommand({
  name: "twin",
  summary: "Start API twins, verify captures, compare GitHub or check local websites",
  usage: "pnpm cli twin up [--only stripe,boat] [--port 8787] [--json] | pnpm cli twin verify <name> [--json] | pnpm cli twin parity github [--json] | pnpm cli twin websites [site ...] [--run <name>] [--browse] [--tasks] [--json]",
  flags: {
    only: { kind: "string", description: "Comma-separated twins to start (the clock always starts); every twin by default" },
    port: { kind: "string", description: "Port to serve the twins on; any free port by default" },
    run: { kind: "string", description: "Local website run for browser and API links" },
    browse: { kind: "boolean", description: "Exercise selected websites in an isolated Puppeteer run" },
    tasks: { kind: "boolean", description: "Show agent prompts and progress for the selected website run" },
  },
  run: ({ flags, positionals }, ctx) => {
    const [action, name] = positionals;
    if (action === "websites") {
      if (flags.only !== undefined || flags.port !== undefined) return { ok: false, message: "Pass website IDs as arguments. Use VIBESTACK_TWINS_URL for the local server.", exitCode: 2 };
      return websites(positionals.slice(1), flags.run, flags.browse, flags.tasks);
    }
    if (flags.tasks) return { ok: false, message: "--tasks requires twin websites.", exitCode: 2 };
    if (flags.run !== undefined || flags.browse) return { ok: false, message: "--run and --browse require twin websites.", exitCode: 2 };
    if (action === "up") return up(ctx, flags.only, flags.port);
    if (action === "verify") return verify(ctx, name);
    if (action === "parity") return parity(ctx, name);
    return { ok: false, message: "Use pnpm cli twin up, twin verify <name>, twin parity github or twin websites.", exitCode: 2 };
  },
});
