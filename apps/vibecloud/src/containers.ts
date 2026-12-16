// spec/handoff/index.md, "Story: Connect the agent I already use"; spec/checks/index.md, "Story: Check every change"
import { Option, Schema } from "effect";
import { callControlTool, loadIds, loadKit, streamControlTool, type FetchLike, type StreamCallbacks, type StreamedRunResult } from "./client.ts";
import { loadSession } from "./config.ts";

export interface ContainerRunOptions extends StreamCallbacks {
  readonly mode: "run" | "exec";
  readonly command: readonly string[];
  readonly org?: string;
  readonly project?: string;
  readonly threadId?: string;
  readonly container?: string;
  readonly cwd?: string;
  readonly watch?: boolean;
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
}

export interface ContainerStatusOptions {
  readonly runId?: string;
  readonly org?: string;
  readonly project?: string;
  readonly container?: string;
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
}

export interface ContainerLogsOptions extends ContainerStatusOptions, StreamCallbacks {
  readonly tail?: number;
}

export async function runInContainer(options: ContainerRunOptions): Promise<StreamedRunResult> {
  if (options.command.length === 0) throw new Error("Provide a command to run inside the container.");
  const session = loadSession(options.configDir, options.env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");
  const org = options.org?.trim() || session.defaultOrg || "default";
  const project = options.project?.trim() || "default";
  const thread = options.threadId?.trim() || "default";
  return streamControlTool(
    session.controlUrl,
    session.accessToken,
    "handoff_runHeavyCommand",
    {
      org,
      project,
      thread,
      mode: options.mode,
      command: options.command.join(" "),
      argv: [...options.command],
      ...(options.container === undefined ? {} : { sandboxId: options.container }),
      ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
      ...(options.watch === true ? { watch: true } : {}),
    },
    {
      onStdout: options.onStdout,
      onStderr: options.onStderr,
      onUrl: options.onUrl,
      fetchImpl: options.fetchImpl,
    },
  );
}

const stages = ["Restore", "Generate", "Model", "Simulate", "Replay", "Types", "Proofs", "Tests", "Exploration", "Preview"] as const;
const stageName = Schema.Literals(stages);
const readSummary = Schema.decodeUnknownOption(Schema.Struct({
  run: Schema.Struct({
    trigger: Schema.Literals(["NotArrived", "Push", "Merge", "GitHubPush", "GitHubMerge"]),
    result: Schema.Literals(["Running", "Passed", "Failed", "Cancelled"]),
    position: Schema.Int,
  }),
  revision: Schema.optional(Schema.Struct({
    runKey: Schema.NonEmptyString,
    ref: Schema.String.check(Schema.isPattern(/^refs\/heads\/[A-Za-z0-9._/-]+$/)),
    sha: Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/)),
  })),
  nextStage: stageName,
  stages: Schema.Array(Schema.Struct({
    index: Schema.Int,
    stage: stageName,
    displayName: Schema.NonEmptyString.check(Schema.isPattern(/^[a-zA-Z0-9 -]+$/)),
    status: Schema.Literals(["passed", "failed", "running", "pending", "cancelled"]),
  })),
}));

async function checksTarget(options: ContainerStatusOptions) {
  if (options.container !== undefined) throw new Error("Container details are unavailable here. Use `slop status` with a project and optional check run key.");
  const session = loadSession(options.configDir, options.env);
  if (!session) throw new Error("Not signed in. Run `slop login` first.");
  const ids = await loadIds();
  const paired = session.computer?.target;
  const org = ids.parse("OrgId", options.org?.trim() || session.defaultOrg || paired?.org);
  const project = ids.parse("ProjectId", options.project?.trim() || (paired?.org === org ? paired?.project : undefined));
  if (!org || !project) throw new Error("Pass --org and --project with the IDs from the Studio project URL.");
  const key = options.runId?.trim();
  if (options.runId !== undefined && !key) throw new Error("Pass a check run key with --run.");
  return { session, input: { org, project, ...(key ? { key } : {}) } };
}

export async function getContainerStatus(options: ContainerStatusOptions = {}) {
  const { session, input } = await checksTarget(options);
  const outcome = await callControlTool<unknown>(session.controlUrl, session.accessToken, "checks_readChecks", input, {
    fetchImpl: options.fetchImpl, signal: AbortSignal.timeout(15_000),
  });
  if (!outcome.ok) throw new Error(`Failed to fetch status: ${outcome.error}`);
  const summary = readSummary(outcome.value);
  const invalid = new Error("Control did not return a valid checks summary.");
  if (Option.isNone(summary)) throw invalid;
  const { run, revision, nextStage, stages: checks } = summary.value;
  const result = run.trigger === "NotArrived" ? "NotArrived" : run.result;
  if (revision) {
    const { matchesCheckRun, revisionChecksKey } = await loadKit();
    const { runKey, ref, sha } = revision;
    const branch = ref.replace(/^refs\/heads\/(?:thread\/)?/, "");
    const merge = run.trigger === "Merge" || run.trigger === "GitHubMerge";
    if (result === "NotArrived" || /^0+$/.test(sha) || !matchesCheckRun(runKey, ref, sha) || merge !== (ref === "refs/heads/main") ||
        (input.key && ![runKey, ref, branch, revisionChecksKey(ref, sha)].includes(input.key))) throw invalid;
  }
  if (checks.length !== stages.length || run.position < 0 || run.position > stages.length ||
      (result === "Passed") !== (run.position === stages.length) ||
      (result === "NotArrived" && (run.position !== 0 || run.result !== "Running")) ||
      nextStage !== stages[Math.min(run.position, stages.length - 1)]) throw invalid;
  for (const [i, check] of checks.entries()) {
    const status = i < run.position ? "passed" : i === run.position && result !== "NotArrived" ? result.toLowerCase() : "pending";
    if (check.index !== i + 1 || check.stage !== stages[i] || check.status !== status) throw invalid;
  }
  return {
    kind: "checks" as const, org: input.org, project: input.project, result, stages: checks, trigger: run.trigger,
    scope: !input.key ? "latest-project" : revision?.runKey === input.key ? "pinned" : "selected",
    ...(revision ? { revision, key: input.key } : {}),
    running: checks.filter(check => check.status === "running").length,
    ...(result === "Running" ? { nextStage } : {}),
  };
}

export async function getContainerLogs(options: ContainerLogsOptions = {}): Promise<StreamedRunResult> {
  const { session, input } = await checksTarget(options);
  return streamControlTool(
    session.controlUrl,
    session.accessToken,
    "checks_readChecks",
    { ...input, ...(options.tail === undefined ? {} : { tail: options.tail }) },
    {
      onStdout: options.onStdout,
      onStderr: options.onStderr,
      onUrl: options.onUrl,
      fetchImpl: options.fetchImpl,
    },
  );
}
