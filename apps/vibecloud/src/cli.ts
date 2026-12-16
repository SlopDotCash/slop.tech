import { loginWithDeviceCode, logoutSession, pairComputer, unpairComputer, whoamiSession, type WhoamiResult } from "./auth.ts";
import type { FetchLike } from "./client.ts";
import { loadSession, resolveControlUrl } from "./config.ts";
import { connectAgents, isAgentName, SUPPORTED_AGENTS, type AgentName } from "./connect.ts";
import { getContainerLogs, getContainerStatus, runInContainer } from "./containers.ts";
import { handleGitCredential, pushRepository } from "./git.ts";
import { handoffWork } from "./handoff.ts";
import { localAgent } from "./local-agent.ts";

export interface CliIo {
  readonly writeOut: (text: string) => void;
  readonly writeErr: (text: string) => void;
}

export interface RunCliOptions {
  readonly argv: readonly string[];
  readonly cwd: string;
  readonly io: CliIo;
  readonly stdin?: string;
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
  readonly nowImpl?: () => number;
  readonly sleepImpl?: (ms: number) => Promise<void>;
}

interface ParsedFlags {
  readonly flags: Record<string, string | boolean>;
  readonly positionals: string[];
}

const VALUE_FLAGS = new Set([
  "--dir", "--url", "--org", "--project", "--name", "--branch", "--remote",
  "--thread", "--container", "--note", "--target", "--computer", "--cwd", "--run", "--tail",
  "--confirm", "--poll-interval", "--agent", "--task",
]);

function parseCommandArgs(args: readonly string[], stopAtFirstPositional = false): ParsedFlags {
  const flags: Record<string, string | boolean> = {};
  const positionals: string[] = [];
  for (let i = 0; i < args.length; i += 1) {
    const token = args[i] ?? "";
    if (token === "--") {
      positionals.push(...args.slice(i + 1));
      break;
    }
    if (stopAtFirstPositional && positionals.length > 0) {
      positionals.push(token);
      continue;
    }
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq > 0) {
        flags[token.slice(2, eq)] = token.slice(eq + 1);
      } else if (VALUE_FLAGS.has(token) && i + 1 < args.length) {
        flags[token.slice(2)] = args[i + 1] ?? "";
        i += 1;
      } else {
        flags[token.slice(2)] = true;
      }
      continue;
    }
    positionals.push(token);
  }
  return { flags, positionals };
}

function strFlag(flags: Record<string, string | boolean>, key: string): string | undefined {
  const val = flags[key];
  return typeof val === "string" && val !== "" ? val : undefined;
}

function numFlag(flags: Record<string, string | boolean>, key: string): number | undefined {
  const raw = strFlag(flags, key);
  if (raw === undefined) return undefined;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function boolFlag(flags: Record<string, string | boolean>, key: string): boolean {
  return flags[key] === true || flags[key] === "true";
}

function printResult(io: CliIo, jsonMode: boolean, data: unknown, lines: readonly string[]): void {
  if (jsonMode) {
    io.writeOut(`${JSON.stringify(data, null, 2)}\n`);
    return;
  }
  for (const line of lines) io.writeOut(`${line}\n`);
}

function usageText(): string {
  return [
    "slop — configure agents, sign in and push projects to slop.tech",
    "",
    "Usage: slop <command> [options]",
    "",
    "Commands:",
    "  connect <claude|codex|antigravity|grok|muse> [--all] [--dir <path>] [--url <url>] [--dry-run]",
    "  connect <claude|codex> --status [--json]",
    "  connect <claude|codex> --open [--dir <path>] [--url <url>]",
    "  login [--url <url>] [--computer <name>] [--org <id>]",
    "  logout",
    "  whoami",
    "  pair --project <id> --thread <id> [--org <id>] [--name <computer>] [--url <url>]",
    "  handoff --target local [--dir <project-repository>] [--agent <claude|codex> [--task <description>]]",
    "  handoff --note <message> [--confirm <digest>] [--dir <thread-checkout>]",
    "  unpair [--org <id>] [--project <id>] [--thread <id>] [--url <url>]",
    "  push [--org <id>] [--project <id>] [--name <name>] [--branch <branch>] [--remote <name>] [--dir <path>]",
    "  git-credential <get|store|erase>",
    "  status [--org <id>] [--project <id>] [--run <check-key>] [--json]  Show project checks",
    "",
    "Additional tools for servers that stream logs or enable remote commands:",
    "  logs [--org <id>] [--project <id>] [--run <check-key>] [--tail <n>]",
    "  run [--org <id>] [--project <id>] [--thread <id>] [--watch] <command...>",
    "  exec [--org <id>] [--project <id>] [--thread <id>] <command...>",
  ].join("\n");
}

function handleConnect(rest: readonly string[], options: RunCliOptions): number {
  const { flags, positionals } = parseCommandArgs(rest);
  const jsonMode = boolFlag(flags, "json");
  const agents: AgentName[] = [];
  if (boolFlag(flags, "all")) {
    agents.push(...SUPPORTED_AGENTS);
  } else {
    for (const raw of positionals) {
      if (!isAgentName(raw)) throw new Error(`Unknown agent '${raw}'. Expected one of: ${SUPPORTED_AGENTS.join(", ")}`);
      agents.push(raw);
    }
  }
  const status = boolFlag(flags, "status");
  const launch = boolFlag(flags, "open");
  if ((launch || status) && (agents.length !== 1 || boolFlag(flags, "dry-run") || (launch && (jsonMode || status)))) {
    throw new Error("Use --status or --open with one agent. Use --open in an interactive terminal.");
  }
  const dir = strFlag(flags, "dir") ?? options.cwd;
  const agent = launch || status ? localAgent(agents[0], dir, options.env) : undefined;
  if (status && agent) {
    printResult(options.io, jsonMode, agent.account, [`Signed in to ${agent.account.agent} with ${agent.account.signedInWith}. Check usage in your agent.`]);
    return 0;
  }
  const existing = loadSession(options.configDir, options.env);
  const controlUrl = resolveControlUrl(strFlag(flags, "url"), existing, options.env);
  const result = connectAgents({
    agents,
    dir,
    controlUrl,
    dryRun: boolFlag(flags, "dry-run"),
  });
  const lines = [
    `${result.dryRun ? "Would configure" : "Configured"} ${result.agents.join(", ")} for ${result.mcpUrl}`,
    ...result.files.map((f) => `  ${f.changed ? (result.dryRun ? "would update" : "updated") : "unchanged"} ${f.path}`),
    ...(result.dryRun ? [] : [launch ? "Authorize Slop in the browser when your agent asks." : "Reload the agent, authorize Slop in the browser when prompted, then check its MCP tools."]),
  ];
  printResult(options.io, jsonMode, result, lines);
  agent?.open(result.dir);
  return 0;
}

function identityLines({ user, controlUrl, clientId, defaultOrg, savedComputer }: WhoamiResult): string[] {
  return [
    `Signed in to ${controlUrl} as ${user.email ?? user.name ?? user.id}`,
    ...(clientId ? [`OAuth client ID: ${clientId}`] : []),
    ...(defaultOrg ? [`Local default workspace: ${defaultOrg} (membership unverified)`] : []),
    ...(savedComputer ? [`Saved computer: ${savedComputer.name} (${savedComputer.id}, pairing unverified)`] : []),
  ];
}

async function handleAuthCommands(cmd: string, rest: readonly string[], options: RunCliOptions): Promise<number> {
  const { flags, positionals } = parseCommandArgs(rest);
  const jsonMode = boolFlag(flags, "json");

  if (cmd === "login") {
    const logged = await loginWithDeviceCode({
      controlUrl: strFlag(flags, "url"),
      computerName: strFlag(flags, "computer") ?? strFlag(flags, "name"),
      org: strFlag(flags, "org"),
      pollIntervalMs: numFlag(flags, "poll-interval"),
      configDir: options.configDir,
      env: options.env,
      fetchImpl: options.fetchImpl,
      nowImpl: options.nowImpl,
      sleepImpl: options.sleepImpl,
      onDeviceCode: (code, computer) => {
        const message = `Confirm code ${code.userCode} for ${computer} at ${code.verificationUriComplete ?? code.verificationUri}\n`;
        if (jsonMode) options.io.writeErr(message);
        else options.io.writeOut(message);
      },
    });
    const { controlUrl, clientId, defaultOrg, user } = logged.session;
    const info = { controlUrl, clientId, defaultOrg, user };
    printResult(options.io, jsonMode, { ok: true, ...info, sessionPath: logged.sessionPath }, identityLines(info));
    return 0;
  }

  if (cmd === "logout") {
    const out = logoutSession({ configDir: options.configDir, env: options.env });
    printResult(options.io, jsonMode, { ok: true, ...out }, [out.cleared ? "Signed out." : "Already signed out."]);
    return 0;
  }

  if (cmd === "whoami") {
    const info = await whoamiSession({ configDir: options.configDir, env: options.env, fetchImpl: options.fetchImpl });
    printResult(options.io, jsonMode, info, identityLines(info));
    return 0;
  }

  const allowed = ["url", "org", "project", "thread", "json"];
  if (cmd === "pair") allowed.push("name", "computer", "poll-interval");
  if (positionals.length || Object.keys(flags).some(key => !allowed.includes(key))) throw new Error(`Check the options for \`slop ${cmd}\` with \`slop --help\`.`);
  for (const [key, value] of Object.entries(flags)) {
    if (key !== "json" && (typeof value !== "string" || !value.trim() || value.startsWith("--"))) throw new Error(`Supply a value for --${key}.`);
  }
  const target = { controlUrl: strFlag(flags, "url"), org: strFlag(flags, "org"), project: strFlag(flags, "project"), thread: strFlag(flags, "thread") };
  if (cmd === "pair") {
    const paired = await pairComputer({
      ...target,
      computerName: strFlag(flags, "name") ?? strFlag(flags, "computer"),
      pollIntervalMs: numFlag(flags, "poll-interval"),
      configDir: options.configDir,
      env: options.env,
      fetchImpl: options.fetchImpl,
      nowImpl: options.nowImpl,
      sleepImpl: options.sleepImpl,
      onDeviceCode: (code, computer) => {
        const message = `Sign in on ${computer} with code ${code.userCode} at ${code.verificationUriComplete ?? code.verificationUri}\n`;
        if (jsonMode) options.io.writeErr(message);
        else options.io.writeOut(message);
      },
      onPairingCode: (code, url) => {
        const message = `Open ${url}\nIn the thread menu choose Connect computer and enter ${code} within 15 minutes.\n`;
        if (jsonMode) options.io.writeErr(message);
        else options.io.writeOut(message);
      },
    });
    printResult(options.io, jsonMode, paired, [`Paired computer ${paired.computer.name} (${paired.computer.id})`]);
    return 0;
  }

  const unpaired = await unpairComputer({
    ...target,
    configDir: options.configDir,
    env: options.env,
    fetchImpl: options.fetchImpl,
  });
  printResult(options.io, jsonMode, unpaired, [unpaired.unpaired ? `Unpaired computer ${unpaired.computerId ?? ""}`.trim() : "No paired computer."]);
  return 0;
}

async function handleGitCommands(cmd: string, rest: readonly string[], options: RunCliOptions): Promise<number> {
  if (cmd === "git-credential") {
    const action = rest[0] ?? "";
    if (action !== "get" && action !== "store" && action !== "erase") {
      throw new Error("Usage: slop git-credential <get|store|erase>");
    }
    const output = await handleGitCredential(action, options.stdin ?? "", {
      configDir: options.configDir,
      env: options.env,
      fetchImpl: options.fetchImpl,
    });
    if (output !== "") options.io.writeOut(output);
    return 0;
  }

  const { flags } = parseCommandArgs(rest);
  const jsonMode = boolFlag(flags, "json");
  const pushed = await pushRepository({
    dir: strFlag(flags, "dir") ?? options.cwd,
    org: strFlag(flags, "org"),
    project: strFlag(flags, "project"),
    name: strFlag(flags, "name"),
    branch: strFlag(flags, "branch"),
    remoteName: strFlag(flags, "remote"),
    configDir: options.configDir,
    env: options.env,
    fetchImpl: options.fetchImpl,
  });
  printResult(options.io, jsonMode, pushed, [
    `Pushed ${pushed.org}/${pushed.project} (${pushed.branch} @ ${pushed.commitSha.slice(0, 7)})`,
    `Project: ${pushed.projectUrl}`,
    ...(pushed.previewUrl === undefined ? [] : [`Preview: ${pushed.previewUrl}`]),
  ]);
  return 0;
}

async function handleContainerCommands(cmd: string, rest: readonly string[], options: RunCliOptions): Promise<number> {
  if (cmd === "run" || cmd === "exec") {
    const { flags, positionals } = parseCommandArgs(rest, true);
    const jsonMode = boolFlag(flags, "json");
    const result = await runInContainer({
      mode: cmd,
      command: positionals,
      org: strFlag(flags, "org"),
      project: strFlag(flags, "project"),
      threadId: strFlag(flags, "thread"),
      cwd: strFlag(flags, "cwd"),
      watch: boolFlag(flags, "watch"),
      configDir: options.configDir,
      env: options.env,
      fetchImpl: options.fetchImpl,
      onStdout: (chunk) => {
        if (!jsonMode) options.io.writeOut(chunk);
      },
      onStderr: (chunk) => {
        if (!jsonMode) options.io.writeErr(chunk);
      },
      onUrl: (url) => {
        if (!jsonMode) options.io.writeOut(`[slop.tech] ${url}\n`);
      },
    });
    if (jsonMode) options.io.writeOut(`${JSON.stringify(result, null, 2)}\n`);
    else if (result.error !== undefined) options.io.writeErr(`${result.error}\n`);
    return result.exitCode;
  }

  const { flags, positionals } = parseCommandArgs(rest);
  const allowed = ["org", "project", "run", "container", "json"];
  if (cmd === "logs") allowed.push("tail");
  if (positionals.length || Object.keys(flags).some(key => !allowed.includes(key))) throw new Error(`Check the options for \`slop ${cmd}\` with \`slop --help\`.`);
  for (const [key, value] of Object.entries(flags)) {
    if (key !== "json" && (typeof value !== "string" || !value.trim() || value.startsWith("--"))) throw new Error(`Supply a value for --${key}.`);
  }
  const jsonMode = boolFlag(flags, "json");
  const target = {
    org: strFlag(flags, "org"),
    project: strFlag(flags, "project"),
    container: strFlag(flags, "container"),
    runId: strFlag(flags, "run"),
    configDir: options.configDir,
    env: options.env,
    fetchImpl: options.fetchImpl,
  };
  if (cmd === "status") {
    const status = await getContainerStatus(target);
    const scope = status.scope === "latest-project" ? "Latest project run" : status.scope === "pinned" ? "Pinned run" : "Selected run";
    const lines = status.result === "NotArrived" ? ["No checks reported yet."] : [
      `${scope} (${status.trigger})`,
      status.revision ? `Run: ${status.revision.runKey}` : "Revision unavailable.",
      `Checks: ${status.result}`,
      ...status.stages.map(check => `  ${check.displayName}: ${check.status}`),
    ];
    printResult(options.io, jsonMode, status, lines);
    return 0;
  }

  const tail = numFlag(flags, "tail");
  if (flags.tail !== undefined && (tail === undefined || !Number.isSafeInteger(tail) || tail <= 0)) throw new Error("Use a positive whole number for --tail.");
  const logs = await getContainerLogs({
    ...target,
    tail,
    onStdout: (chunk) => {
      if (!jsonMode) options.io.writeOut(chunk);
    },
    onStderr: (chunk) => {
      if (!jsonMode) options.io.writeErr(chunk);
    },
  });
  if (jsonMode) options.io.writeOut(`${JSON.stringify(logs, null, 2)}\n`);
  else if (logs.error !== undefined) options.io.writeErr(`${logs.error}\n`);
  return logs.exitCode;
}

async function handleHandoffCommands(cmd: string, rest: readonly string[], options: RunCliOptions): Promise<number> {
  if (cmd === "daemon") throw new Error("Automatic transfers are unavailable. To review changes before sharing them, use `slop handoff --note <message>`.");
  const { flags, positionals } = parseCommandArgs(rest);
  const allowed = ["json", "target", "dir", "url", "org", "project", "thread", "note", "confirm", "agent", "task"];
  if (positionals.length || Object.keys(flags).some((key) => !allowed.includes(key))) throw new Error("Check the options for `slop handoff`.");
  for (const [key, value] of Object.entries(flags)) {
    if (key !== "json" && (typeof value !== "string" || !value.trim() || value.startsWith("--"))) throw new Error(`Supply a value for --${key}.`);
  }
  const target = flags.target ?? "cloud";
  if (target !== "local" && target !== "cloud") throw new Error("Choose --target local or --target cloud.");
  const agentName = strFlag(flags, "agent");
  if (flags.task && !agentName) throw new Error("Choose a local agent with --agent before supplying a task.");
  if (agentName && (target !== "local" || boolFlag(flags, "json"))) throw new Error("Use --agent with --target local in an interactive terminal.");
  const dir = strFlag(flags, "dir") ?? options.cwd;
  const agent = agentName && localAgent(agentName, dir, options.env);
  const result = await handoffWork({
    controlUrl: strFlag(flags, "url"),
    dir,
    threadId: strFlag(flags, "thread"),
    note: strFlag(flags, "note"),
    confirm: strFlag(flags, "confirm"),
    org: strFlag(flags, "org"),
    project: strFlag(flags, "project"),
    target,
    configDir: options.configDir,
    env: options.env,
    fetchImpl: options.fetchImpl,
  });
  const lines = [`${result.branch} @ ${result.baseSha}`, result.url];
  if (result.kind === "checkout") {
    lines.push(`Checked out in ${JSON.stringify(result.directory)}. Your original checkout is unchanged.`);
  } else {
    lines.push(...result.paths);
    if (result.kind === "preview") {
      if (result.replacing) lines.push("This will replace the previous checkpoint waiting for review.");
      lines.push("No edits sent. Review these files for secrets and repeat the same command with", `  --confirm ${result.digest}`);
    } else {
      lines.push("Checkpoint offered. Open Connect computer in Studio to review and apply it. Keep your local files.");
    }
  }
  printResult(options.io, boolFlag(flags, "json"), result, lines);
  if (agent && result.kind === "checkout") {
    agent.open(result.directory, strFlag(flags, "task"));
    options.io.writeOut(`Review the edits in ${JSON.stringify(result.directory)}. Run slop handoff --note "Describe the changes" there to preview what you can send.\n`);
  }
  return 0;
}

export async function runVibecloudCli(options: RunCliOptions): Promise<number> {
  const [cmd = "", ...rest] = options.argv;
  if (cmd === "" || cmd === "help" || cmd === "--help" || cmd === "-h") {
    options.io.writeOut(`${usageText()}\n`);
    return 0;
  }
  if (cmd === "--version" || cmd === "-v") {
    options.io.writeOut("slop 0.0.0\n");
    return 0;
  }
  try {
    if (cmd === "connect") return handleConnect(rest, options);
    if (cmd === "login" || cmd === "logout" || cmd === "whoami" || cmd === "pair" || cmd === "unpair") {
      return await handleAuthCommands(cmd, rest, options);
    }
    if (cmd === "push" || cmd === "git-credential") return await handleGitCommands(cmd, rest, options);
    if (cmd === "run" || cmd === "exec" || cmd === "status" || cmd === "logs") {
      return await handleContainerCommands(cmd, rest, options);
    }
    if (cmd === "handoff" || cmd === "daemon") return await handleHandoffCommands(cmd, rest, options);
    options.io.writeErr(`Unknown command '${cmd}'. Run \`slop --help\` for usage.\n`);
    return 2;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    options.io.writeErr(`Error: ${message}\n`);
    return 1;
  }
}
