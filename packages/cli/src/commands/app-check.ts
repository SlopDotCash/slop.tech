// spec/checks/index.md, "The leased container reports results for the revision it actually checked"
import workflow from "@vc/checks/slop-checks.json" with { type: "json" };
import { Schema } from "effect";
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { defineCommand, type CliContext, type CommandResult } from "../runner.ts";

const commit = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/));
const Case = Schema.fromJsonString(Schema.Struct({ source: commit, tree: commit, plan: Schema.Record(Schema.String, Schema.Unknown) }));
const Applied = Schema.fromJsonString(Schema.Struct({
  sha: commit, branch: Schema.NonEmptyString, expectations: Schema.Int.check(Schema.isGreaterThan(0)),
}));

const replay = `
import { readFileSync } from "node:fs"
import { Effect } from "effect"
import { replayApplication } from "./test/application.vibe"
const [dir, seed, plan] = process.argv.slice(1)
const result = await Effect.runPromise(Effect.scoped(replayApplication(dir, seed, JSON.parse(readFileSync(plan, "utf8")))))
process.stdout.write(JSON.stringify(result))
`;

const receipt = `
import { readFileSync, statSync } from "node:fs"
import { createHash } from "node:crypto"
import { assetLimits, readCheckArtifact } from "./src/revision.platform.ts"
const [path, expected] = process.argv.slice(1)
if (statSync(path).size > assetLimits.siteBytes + assetLimits.serverBytes + assetLimits.indexBytes + 4100) throw new Error("Oversized receipt")
const checked = await readCheckArtifact(readFileSync(path), JSON.parse(expected))
if (checked.kind === "failed") {
  const { orderedStages } = await import("@vc/checks")
  process.stdout.write(JSON.stringify({ ...checked, stage: orderedStages[checked.seconds.length] }))
} else {
  const { assets, server } = checked.bundle
  const digest = body => createHash("sha256").update(body).digest("hex")
  process.stdout.write(JSON.stringify({
    kind: "passed", seconds: checked.seconds, artifact: digest(checked.manifest), assets: assets.length,
    ...(server ? {
      worker: digest(server.code), database: server.database ?? server.postgres, buckets: server.buckets,
      schedules: server.schedules ?? [], generated: server.generatedKeys ?? [],
      connections: [
        ...(server.postgres ? [server.postgres] : []), ...(server.email ? [server.email] : []),
        ...(server.services ?? []).map(item => item.name), ...(server.secrets ?? []), ...(server.settings ?? []),
      ],
    } : {}),
  }))
}
`;

const digest = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));
const names = Schema.Array(Schema.NonEmptyString);
const seconds = Schema.Array(Schema.Int);
const Receipt = Schema.fromJsonString(Schema.Union([
  Schema.Struct({
    kind: Schema.Literal("failed"), stage: Schema.NonEmptyString, seconds, failedSeconds: Schema.Int,
    issue: Schema.optionalKey(Schema.NonEmptyString),
    probe: Schema.optionalKey(Schema.Struct({
      method: Schema.NonEmptyString, status: Schema.Int, expectation: Schema.optionalKey(Schema.Int), request: Schema.optionalKey(Schema.Int),
    })),
  }),
  Schema.Struct({
    kind: Schema.Literal("passed"), seconds, artifact: digest, assets: Schema.Int,
    worker: Schema.optionalKey(digest), database: Schema.optionalKey(Schema.String),
    buckets: Schema.optionalKey(names), schedules: Schema.optionalKey(names), generated: Schema.optionalKey(names), connections: Schema.optionalKey(names),
  }),
]));

async function verify(context: CliContext, input: string, scenario: "feed" | "cash" | undefined, scratch: string, step: (name: string) => void): Promise<CommandResult> {
  const minutes = Number(workflow.find(line => line.startsWith("    timeout-minutes: "))?.split(": ")[1]);
  if (!Number.isSafeInteger(minutes) || minutes < 1) throw new Error("Missing workflow deadline");
  const deadline = performance.now() + minutes * 60_000;
  const remaining = () => {
    const ms = Math.ceil(deadline - performance.now());
    if (ms <= 0) throw new DOMException("Check deadline exceeded", "TimeoutError");
    return ms;
  };
  const dir = join(scratch, "checkout");
  const home = join(scratch, "home");
  mkdirSync(home);
  mkdirSync(dir);
  const env = {
    HOME: home, PATH: process.env.PATH, TMPDIR: scratch, RUNNER_TEMP: scratch, CI: "true",
    GIT_CONFIG_NOSYSTEM: "1", GIT_TERMINAL_PROMPT: "0", npm_config_manage_package_manager_versions: "false",
  };
  const execute = (cwd: string, command: string, args: string[]) =>
    execFileSync(command, args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: remaining(), killSignal: "SIGKILL" }).trim();
  const runControl = (program: string, ...args: string[]) => execute(join(context.rootDir, "apps/control"), process.execPath,
    ["--import", "vibelang/register", "--input-type=module", "--eval", program, ...args]);
  const git = (...args: string[]) => execute(dir, "git", args);
  const at = join(context.rootDir, "packages/cli/fixtures/app-check");
  const selected = scenario && Schema.decodeUnknownSync(Case)(readFileSync(join(at, scenario + ".json"), "utf8"));
  const repo = realpathSync(resolve(context.cwd, input));
  const source = selected?.source ?? Schema.decodeUnknownSync(commit)(execute(repo, "git", ["rev-parse", "--verify", "HEAD^{commit}"]));
  git("init", "-q", "-b", "main");
  if (scenario) step(`Reading the recorded ${scenario} commit ${source}`);
  git("fetch", "-q", "--no-tags", "--no-recurse-submodules", "--depth=1", "--", repo, source);
  const original = git("rev-parse", "FETCH_HEAD^{tree}");
  if (git("rev-parse", "FETCH_HEAD") !== source) throw new Error("Unexpected checkout");
  let submission = { sha: source, branch: "main", expectations: 0 };
  if (scenario && selected) {
    step("Replaying the plan and edits through Chat");
    const seed = git("-c", "user.name=Slop", "-c", "user.email=check@slop.invalid", "commit-tree", original, "-m", source);
    const plan = join(scratch, "plan.json");
    writeFileSync(plan, JSON.stringify({ ...selected.plan, check: readFileSync(join(at, scenario + ".mjs"), "utf8") }));
    submission = Schema.decodeUnknownSync(Applied)(runControl(replay, dir, seed, plan));
    if (git("rev-parse", "FETCH_HEAD") !== submission.sha || git("show", "-s", "--format=%P", submission.sha) !== seed) {
      throw new Error("Unexpected application base");
    }
  }
  const { branch, sha, expectations } = submission;
  const tree = git("rev-parse", sha + "^{tree}");
  if (selected && selected.tree !== tree) return { ok: false, message: "Review the changed application tree before building.", data: { source, original, tree } };
  step("Checking out the application commit");
  git("-c", "advice.detachedHead=false", "checkout", "-q", "--detach", sha);
  const start = workflow.indexOf("          node <<'SLOP_CHECK'");
  const end = workflow.indexOf("          SLOP_CHECK");
  if (start < 0 || end <= start) throw new Error("Missing workflow");
  const request = randomUUID();
  step("Running the application workflow");
  const script = join(scratch, "check.mjs");
  writeFileSync(script, workflow.slice(start + 1, end).map(line => line.slice(10)).join("\n") + "\n");
  const signal = AbortSignal.timeout(remaining());
  const grouped = process.platform !== "win32";
  const job = spawn(process.execPath, [script], {
    cwd: dir, env: { ...env, SLOP_REQUEST: request, SLOP_SHA: sha, SLOP_BRANCH: branch },
    stdio: "ignore", detached: grouped,
  });
  const stop = () => {
    if (job.pid === undefined || job.exitCode !== null || job.signalCode !== null) return;
    if (!grouped) return job.kill("SIGKILL");
    try {
      process.kill(-job.pid, "SIGKILL");
    } catch {
      job.kill("SIGKILL");
    }
  };
  signal.addEventListener("abort", stop);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  try {
    await once(job, "exit");
    signal.throwIfAborted();
    if (job.exitCode === null) throw new Error("Check interrupted");
  } finally {
    signal.removeEventListener("abort", stop);
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
  step("Validating the check result and artifact");
  const conclusion = job.exitCode === 0 ? "success" : "failure";
  const checked = Schema.decodeUnknownSync(Receipt)(runControl(receipt, join(scratch, "result.bin"), JSON.stringify({ request, sha, branch, conclusion })));
  const data = {
    source, original, sha, tree, workflow: createHash("sha256").update(workflow.join("\n")).digest("hex"),
    ...(selected ? { scenario, model: "scripted", expectations, apiChecks: selected.plan["apiChecks"] } : {}), scope: "isolated", ...checked,
  };
  if (checked.kind === "failed") {
    const reason = checked.issue ? ` (${checked.issue})` : "";
    return { ok: false, message: `Application check stopped at ${checked.stage}${reason}.`, data };
  }
  if (scenario && !checked.worker) return { ok: false, message: "The import did not produce a Worker.", data };
  return { ok: true, data, lines: [
    `Verified ${sha} with ${String(checked.assets)} public files${checked.worker ? " and a private Worker" : ""}.`,
    ...(scenario ? [`Replayed a scripted import of ${source} and checked ${String(expectations)} API outcomes.`] : []),
    ...(checked.connections?.length ? [`Needs provider access for ${checked.connections.join(", ")}.`] : []),
    "This isolated build did not authorize external providers or publish a release.",
  ] };
}

export const appCheckCommand = defineCommand({
  name: "app-check",
  summary: "Run hosted checks in a disposable copy of trusted application source",
  usage: "pnpm cli app-check --directory <checkout> [--case feed|cash] [--json]",
  flags: {
    directory: { kind: "string", once: true, description: "Trusted Git checkout on an isolated builder" },
    case: { kind: "string", once: true, description: "Replay a recorded Chat import of feed or cash" },
  },
  run: async ({ flags, positionals }, context) => {
    const scenario = flags.case;
    if (!flags.directory || positionals.length || (scenario !== undefined && scenario !== "feed" && scenario !== "cash")) {
      return { ok: false, message: "Specify a trusted --directory and optionally --case feed or --case cash." };
    }
    const scratch = mkdtempSync(join(tmpdir(), "slop-verify-"));
    let stage = "Reading the committed source";
    try {
      return await verify(context, flags.directory, scenario, scratch, name => {
        stage = name;
        if (!context.json) context.io.writeErr(name + "\n");
      });
    } catch (error) {
      if (error instanceof Error && (error.name === "TimeoutError" || ("code" in error && error.code === "ETIMEDOUT"))) {
        return { ok: false, message: `${stage} exceeded the workflow deadline.`, data: { stage, issue: "timeout" } };
      }
      return { ok: false, message: `${stage} failed. No verified result.`, data: { stage } };
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  },
});
