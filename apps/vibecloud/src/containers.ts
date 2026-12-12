import { callControlTool, streamControlTool, type FetchLike, type StreamCallbacks, type StreamedRunResult } from "./client.ts";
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
  readonly org?: string;
  readonly project?: string;
  readonly container?: string;
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
}

export interface ContainerLogsOptions extends StreamCallbacks {
  readonly org?: string;
  readonly project?: string;
  readonly container?: string;
  readonly runId?: string;
  readonly tail?: number;
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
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

export async function getContainerStatus(options: ContainerStatusOptions = {}): Promise<Record<string, unknown>> {
  const session = loadSession(options.configDir, options.env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");
  const org = options.org?.trim() || session.defaultOrg || "default";
  const project = options.project?.trim() || "default";
  const hasContainer = options.container !== undefined && options.container !== "";
  const outcome = hasContainer
    ? await callControlTool<Record<string, unknown>>(
      session.controlUrl,
      session.accessToken,
      "containers_readContainer",
      { org, project, container: options.container },
      { fetchImpl: options.fetchImpl },
    )
    : await callControlTool<Record<string, unknown>>(
      session.controlUrl,
      session.accessToken,
      "containers_readPool",
      { org, project },
      { fetchImpl: options.fetchImpl },
    );
  if (!outcome.ok) throw new Error(`Failed to fetch status: ${outcome.error}`);
  return outcome.value;
}

export async function getContainerLogs(options: ContainerLogsOptions = {}): Promise<StreamedRunResult> {
  const session = loadSession(options.configDir, options.env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");
  const org = options.org?.trim() || session.defaultOrg || "default";
  const project = options.project?.trim() || "default";
  const container = options.container ?? options.runId;
  const hasContainer = container !== undefined && container !== "";
  return streamControlTool(
    session.controlUrl,
    session.accessToken,
    hasContainer ? "containers_readContainer" : "checks_readChecks",
    {
      org,
      project,
      ...(hasContainer ? { container } : {}),
      ...(options.tail === undefined ? {} : { tail: options.tail }),
    },
    {
      onStdout: options.onStdout,
      onStderr: options.onStderr,
      onUrl: options.onUrl,
      fetchImpl: options.fetchImpl,
    },
  );
}
