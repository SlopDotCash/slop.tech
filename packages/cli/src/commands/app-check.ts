// spec/checks/index.md, "The leased container reports results for the revision it actually checked"
import workflow from "@vc/checks/slop-checks.json" with { type: "json" };
import { Schema } from "effect";
import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { defineCommand, type CliContext, type CommandResult } from "../runner.ts";

const commit = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/));
const Case = Schema.fromJsonString(Schema.Struct({ source: commit, tree: commit, plan: Schema.Record(Schema.String, Schema.Unknown) }));
const applied = {
  sha: commit, branch: Schema.NonEmptyString, expectations: Schema.Int.check(Schema.isGreaterThan(0)),
};
const Applied = Schema.fromJsonString(Schema.Struct(applied));
const replay = `
import { readFileSync } from "node:fs"
import { Effect } from "effect"
import { replayApplication } from "./test/application.vibe"
const [dir, seed, plan] = process.argv.slice(1)
const result = await Effect.runPromise(Effect.scoped(replayApplication(dir, seed, JSON.parse(readFileSync(plan, "utf8")))))
process.stdout.write(JSON.stringify(result))
`;

const create = `
import { Effect } from "effect"
import { createApplication } from "./test/application.vibe"
const [directory, original] = process.argv.slice(1)
const result = await Effect.runPromise(Effect.scoped(createApplication(directory, original)))
process.stdout.write(JSON.stringify(result))
`;

const receipt = `
import { Effect } from "effect"
import { checkApplication } from "./test/application.vibe"
const [dir, sha, branch, scenario] = process.argv.slice(1)
const checked = await Effect.runPromise(Effect.scoped(checkApplication(dir, sha, branch, scenario)))
process.stdout.write(JSON.stringify(checked))
`;

const digest = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));
const names = Schema.Array(Schema.NonEmptyString);
const seconds = Schema.Array(Schema.Int);
const compiler = { line: Schema.Int, column: Schema.Int };
const diagnostic = { ...compiler, code: Schema.String.check(Schema.isPattern(/^(?:TS[1-9]\d{3,4}|ESBUILD_(?:EXPORT|RESOLVE))$/)) };
const related = Schema.optionalKey(Schema.Array(Schema.Struct(diagnostic)).check(Schema.isBetweenLength(1, 11)));
const Failed = Schema.Struct({
  kind: Schema.Literal("failed"), stage: Schema.NonEmptyString, seconds, failedSeconds: Schema.Int,
  issue: Schema.optionalKey(Schema.NonEmptyString),
  connections: Schema.optionalKey(names),
  compiler: Schema.optionalKey(Schema.Struct({ ...diagnostic, related,
    closing: Schema.optionalKey(Schema.Struct({ token: Schema.Literals([")", "]", "}"]), replace: Schema.Boolean })),
  })),
  testFinding: Schema.optionalKey(Schema.Struct({
    reason: Schema.Literals(["assertion", "timeout", "exception", "generatedOnly"]), line: Schema.Int,
  })),
  probe: Schema.optionalKey(Schema.Union([
    Schema.Struct({
      check: Schema.Literals(["assertion", "order"]), at: Schema.Struct(compiler), expectation: Schema.optionalKey(Schema.Int),
      last: Schema.optionalKey(Schema.Struct({ request: Schema.Int, method: Schema.NonEmptyString, status: Schema.Int })),
    }),
    Schema.Struct({
      method: Schema.NonEmptyString, status: Schema.Int, expectation: Schema.optionalKey(Schema.Int), request: Schema.optionalKey(Schema.Int),
      database: Schema.optionalKey(Schema.Literals(["conflictKey", "column", "table", "bindings", "duplicate", "required", "reference", "syntax"])),
    }),
    Schema.Struct({ check: Schema.Literals(["import", "syntax", "name", "type", "readback", "sharing", "wait", "ambiguous"]), at: Schema.optionalKey(Schema.Struct(compiler)) }),
  ])),
});
const Passed = Schema.Struct({
  kind: Schema.Literal("passed"), seconds, artifact: digest, assets: Schema.Int,
  worker: Schema.optionalKey(digest), database: Schema.optionalKey(Schema.String),
  buckets: Schema.optionalKey(names), schedules: Schema.optionalKey(names), generated: Schema.optionalKey(names), connections: Schema.optionalKey(names),
});
const privatePreview = Schema.Struct({
  sha: commit, private: Schema.Literal(true), providers: Schema.Literal("simulated"),
  api: Schema.Literals(["post", "directory", "read", "protected", "page"]),
});
const Receipt = Schema.fromJsonString(Schema.Union([Failed, Schema.Struct({ ...Passed.fields, preview: privatePreview })]));
const creation = { ...applied, apiChecks: Schema.Array(Schema.Unknown) };
const repair = {
  ...creation, repairs: Schema.Literal(1),
  failure: Schema.Struct({
    sha: commit, stage: Schema.Literal("Types"), seconds, failedSeconds: Schema.Int,
    compiler: Schema.Struct({ ...compiler, code: Schema.Literal("TS2322"), related }),
  }),
};
const Created = Schema.fromJsonString(Schema.Union([
  Schema.Struct({ ...creation, repairs: Schema.Literal(0), checked: Failed }),
  Schema.Struct({ ...repair, checked: Failed }),
  Schema.Struct({
    ...repair, checked: Passed,
    preview: Schema.Struct({ sha: commit, private: Schema.Literal(true), persisted: Schema.Literal(true), review: Schema.Literal(true) }),
  }),
]));

type Step = (name: string) => void;
type Project = { readonly kind: "discussion" } | { readonly kind: "feed" | "cash" | undefined; readonly directory: string };

export function stopApplicationCheck(job: ChildProcess) {
  if (job.pid === undefined || job.exitCode !== null || job.signalCode !== null) return;
  if (process.platform === "win32") {
    try {
      execFileSync("taskkill", ["/pid", String(job.pid), "/t", "/f"], { stdio: "ignore", timeout: 5000 });
    } catch {
      job.kill("SIGKILL");
    }
    return;
  }
  const children = new Map<number, number[]>();
  try {
    const list = execFileSync("ps", ["-A", "-o", "pid=,ppid="], { encoding: "utf8", timeout: 5000 });
    for (const line of list.split("\n")) {
      const row = /^\s*(\d+)\s+(\d+)\s*$/.exec(line);
      if (!row) continue;
      const parent = Number(row[2]);
      const pids = children.get(parent) ?? [];
      pids.push(Number(row[1]));
      children.set(parent, pids);
    }
  } catch {
    children.clear();
  }
  const tree = new Set([job.pid]);
  for (const parent of tree) for (const child of children.get(parent) ?? []) tree.add(child);
  try {
    process.kill(-job.pid, "SIGKILL");
  } catch {
    job.kill("SIGKILL");
  }
  tree.delete(job.pid);
  for (const pid of tree) {
    try {
      process.kill(pid, "SIGKILL");
    } catch {
      continue;
    }
  }
}

async function control(root: string, env: NodeJS.ProcessEnv, ms: number, program: string, ...args: string[]) {
  const signal = AbortSignal.timeout(ms);
  const grouped = process.platform !== "win32";
  const job = spawn(process.execPath, ["--import", "vibelang/register", "--input-type=module", "--eval", program, ...args], {
    cwd: join(root, "apps/control"), env, stdio: ["ignore", "pipe", "ignore"], detached: grouped,
  });
  const stop = () => stopApplicationCheck(job);
  signal.addEventListener("abort", stop);
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);
  let result = "";
  job.stdout.setEncoding("utf8");
  job.stdout.on("data", (chunk: string) => {
    if (result.length + chunk.length > 1024 * 1024) stop();
    else result += chunk;
  });
  try {
    await once(job, "close");
    signal.throwIfAborted();
    if (job.exitCode !== 0) throw new Error("Check interrupted");
    return result;
  } finally {
    signal.removeEventListener("abort", stop);
    process.off("SIGINT", stop);
    process.off("SIGTERM", stop);
  }
}

async function prepare(context: CliContext, input: Project, scratch: string, step: Step) {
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
  const runControl = (program: string, ...args: string[]) => control(context.rootDir, env, remaining(), program, ...args);
  const git = (...args: string[]) => execute(dir, "git", args);
  git("init", "-q", "-b", "main");
  if (input.kind === "discussion") {
    const broken = join(scratch, "first");
    mkdirSync(broken);
    execute(broken, "git", ["init", "-q", "-b", "main"]);
    step("Checking builder access, creating the app through Chat, repairing it and opening the private preview");
    const created = Schema.decodeUnknownSync(Created)(await runControl(create, dir, broken));
    const checkout = created.repairs ? dir : broken;
    if ("preview" in created && created.preview.sha !== created.sha) throw new Error("Wrong preview revision");
    return { ...created, git: (...args: string[]) => execute(checkout, "git", args) };
  }
  const scenario = input.kind;
  const at = join(context.rootDir, "packages/cli/fixtures/app-check");
  const selected = scenario && Schema.decodeUnknownSync(Case)(readFileSync(join(at, scenario + ".json"), "utf8"));
  const repo = realpathSync(resolve(context.cwd, input.directory));
  const source = selected?.source ?? Schema.decodeUnknownSync(commit)(execute(repo, "git", ["rev-parse", "--verify", "HEAD^{commit}"]));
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
    submission = Schema.decodeUnknownSync(Applied)(await runControl(replay, dir, seed, plan));
    if (git("rev-parse", "FETCH_HEAD") !== submission.sha || git("show", "-s", "--format=%P", submission.sha) !== seed) {
      throw new Error("Unexpected application base");
    }
  }
  return { ...submission, git, runControl, dir, source, original, expected: selected?.tree, apiChecks: selected?.plan["apiChecks"] };
}

async function verify(context: CliContext, project: Project, scratch: string, step: Step): Promise<CommandResult> {
  const prepared = await prepare(context, project, scratch, step);
  const { git, branch, sha, expectations } = prepared;
  const tree = git("rev-parse", sha + "^{tree}");
  const scenario = project.kind;
  const provenance = "source" in prepared
    ? { source: prepared.source, original: prepared.original }
    : {
      repairs: prepared.repairs, executor: "isolated", providers: "simulated",
      ...("failure" in prepared ? { failure: prepared.failure } : {}),
      ...("preview" in prepared ? { preview: prepared.preview, builder: "included" } : {}),
    };
  if ("expected" in prepared && prepared.expected && prepared.expected !== tree) {
    return { ok: false, message: "Review the changed application tree before building.", data: { ...provenance, tree } };
  }
  let checked;
  let preview: typeof privatePreview.Type | undefined;
  if ("checked" in prepared) {
    checked = prepared.checked;
  } else {
    step("Checking out the application commit");
    git("-c", "advice.detachedHead=false", "checkout", "-q", "--detach", sha);
    step("Running the application checks and opening an isolated private preview");
    checked = Schema.decodeUnknownSync(Receipt)(await prepared.runControl(receipt, prepared.dir, sha, branch, scenario ?? ""));
    if (checked.kind === "passed" && (checked.preview.sha !== sha ||
        (scenario === "feed" ? checked.preview.api !== "post" : scenario === "cash" ? checked.preview.api !== "directory"
          : !["page", "read", "protected"].includes(checked.preview.api)))) {
      throw new Error("Missing verified preview");
    }
    if (checked.kind === "passed") preview = checked.preview;
  }
  const data = {
    ...provenance, sha, tree, workflow: createHash("sha256").update(workflow.join("\n")).digest("hex"),
    ...(scenario ? { scenario, model: "scripted", expectations, apiChecks: prepared.apiChecks } : {}), scope: "isolated", ...checked,
  };
  if (checked.kind === "failed") {
    const code = checked.compiler?.code ?? checked.testFinding?.reason ?? checked.issue;
    const issue: Readonly<Record<string, string>> = {
      assertion: "The application returned a different result than its test expected",
      timeout: "The application test timed out waiting for a response",
      exception: "An application test stopped with an error",
      generatedOnly: "A test only exercises generated code. Check the application behavior through its implementation",
      previewConnections: "Connect " + (checked.connections ?? []).join(", ") + " before previewing this app",
      previewUpload: "The app upload or database setup failed",
      previewRegistration: "The app could not get a private address",
      previewAccess: "The private address did not pass the access and revision checks",
      previewApi: "The API did not behave as expected on the private address",
    };
    if (code && Object.hasOwn(issue, code)) return { ok: false, message: issue[code] + ".", data };
    const reason = code ? ` (${code})` : "";
    return { ok: false, message: `Application check stopped at ${checked.stage}${reason}.`, data };
  }
  if (scenario && !checked.worker) return { ok: false, message: "The build did not produce a Worker.", data };
  return { ok: true, data, lines: [
    `Verified ${sha} with ${String(checked.assets)} public files${checked.worker ? " and a private Worker" : ""}.`,
    ...(!scenario && preview ? [preview.api === "read"
      ? "Verified the private page and a planned API read."
      : preview.api === "protected" ? "Verified the private page and a signed-out API refusal."
      : "Verified the private page. No API read was eligible for a signed-out check."] : []),
    ...(scenario ? [
      "source" in prepared ? `Replayed a scripted import of ${prepared.source} and verified the private preview and API with simulated providers.`
        : "Repaired the server type error once and verified a saved post in the private preview with simulated providers.",
      `Checked ${String(expectations)} API outcomes with scripted model replies.`,
    ] : []),
    ...(checked.connections?.length ? [`Needs provider access for ${checked.connections.join(", ")}.`] : []),
    "This isolated build did not authorize external providers or publish a release.",
  ] };
}

export const appCheckCommand = defineCommand({
  name: "app-check",
  summary: "Run hosted checks in a disposable copy of trusted application source",
  usage: "pnpm cli app-check --directory <checkout> [--case feed|cash] [--json] | pnpm cli app-check --case discussion [--json]",
  flags: {
    directory: { kind: "string", once: true, description: "Trusted Git checkout on an isolated builder" },
    case: { kind: "string", once: true, description: "Replay a Chat import of feed or cash, or create and repair discussion from scratch" },
  },
  run: async ({ flags, positionals }, context) => {
    const scenario = flags.case;
    if (positionals.length || (scenario !== undefined && scenario !== "feed" && scenario !== "cash" && scenario !== "discussion") ||
        (scenario === "discussion" ? flags.directory !== undefined : !flags.directory)) {
      return { ok: false, message: "Use --case discussion or a trusted --directory with optional --case feed or --case cash." };
    }
    const project: Project = scenario === "discussion" ? { kind: scenario } : { kind: scenario, directory: flags.directory ?? "" };
    const scratch = mkdtempSync(join(tmpdir(), "slop-verify-"));
    let stage = "Reading the committed source";
    let result: CommandResult;
    try {
      result = await verify(context, project, scratch, name => {
        stage = name;
        if (!context.json) context.io.writeErr(name + "\n");
      });
    } catch (error) {
      const expired = error instanceof Error && (error.name === "TimeoutError" || ("code" in error && error.code === "ETIMEDOUT"));
      result = expired
        ? { ok: false, message: `${stage} exceeded the workflow deadline.`, data: { stage, issue: "timeout" } }
        : { ok: false, message: `${stage} failed. No verified result.`, data: { stage } };
    }
    try {
      rmSync(scratch, { recursive: true, force: true, maxRetries: 5 });
    } catch {
      const warning = "Cleanup failed. Discard this builder.";
      return result.ok
        ? { ok: false, message: warning, data: { stage: "Cleanup", issue: "cleanup" } }
        : { ...result, message: `${result.message} ${warning}` };
    }
    return result;
  },
});
