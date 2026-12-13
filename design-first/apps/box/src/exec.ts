import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { dirname, resolve, sep } from "node:path";
import { stageSeconds } from "@vc/checks";
import type { EgressGuard } from "./egress.ts";

export const DEFAULT_EXEC_TIMEOUT_MS = 60_000;
export const MAX_EXEC_TIMEOUT_MS = stageSeconds * 1000;
export const DEFAULT_EXEC_MAX_OUTPUT_BYTES = 1_048_576;

const BLOCKED_ENV_EXACT = new Set([
  "PATH",
  "HOME",
  "NODE_OPTIONS",
  "NODE_EXTRA_CA_CERTS",
  "BASH_ENV",
  "ENV",
  "IFS",
  "SHELLOPTS",
  "PS4",
  "RUBYOPT",
  "PERL5OPT",
  "JAVA_TOOL_OPTIONS",
]);

const BLOCKED_ENV_PREFIXES = [
  "LD_",
  "DYLD_",
  "PYTHON",
  "VC_RUN_",
  "VC_BOX_",
  "VC_CACHE_",
  "BOAT_",
  "CLOUDFLARE_",
  "ARTIFACTS_",
  "GITHUB_",
];

export interface ExecRequest {
  readonly cmd: ReadonlyArray<string>;
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly stdin?: string;
  readonly egressTargets?: ReadonlyArray<string>;
  readonly timeoutMs?: number;
  readonly maxOutputBytes?: number;
}

export type ExecNdjsonFrame =
  | { readonly type: "started"; readonly commandId: string; readonly cmd: ReadonlyArray<string>; readonly cwd: string; readonly at: string }
  | { readonly type: "stdout"; readonly data: string }
  | { readonly type: "stderr"; readonly data: string }
  | {
      readonly type: "exit";
      readonly commandId: string;
      readonly exitCode: number | null;
      readonly success: boolean;
      readonly egressBlocked?: boolean;
      readonly blockedHost?: string;
      readonly refusalReason?: string;
      readonly outputTruncated?: boolean;
      readonly timedOut?: boolean;
      readonly durationMs: number;
    };

/** @throws {never} */
export function sanitizeExecEnv(requested?: Readonly<Record<string, string>>): Readonly<Record<string, string>> {
  const safe: Record<string, string> = {};
  if (requested === undefined) return safe;
  for (const [key, value] of Object.entries(requested)) {
    if (!/^[A-Z][A-Z0-9_]{0,63}$/.test(key)) continue;
    if (BLOCKED_ENV_EXACT.has(key)) continue;
    if (BLOCKED_ENV_PREFIXES.some((prefix) => key.startsWith(prefix))) continue;
    safe[key] = value;
  }
  return safe;
}

function realAncestorOf(target: string): string | undefined {
  let current = target;
  for (let i = 0; i < 64; i += 1) {
    if (existsSync(current)) {
      try {
        return realpathSync(current);
      } catch {
        return undefined;
      }
    }
    const parent = dirname(current);
    if (parent === current) return undefined;
    current = parent;
  }
  return undefined;
}

/** @throws {never} */
export function resolveWorkspaceCwd(workspaceDir: string, requestedCwd?: string): string | undefined {
  const lexicalRoot = resolve(workspaceDir);
  let realRoot: string;
  try {
    realRoot = existsSync(lexicalRoot) ? realpathSync(lexicalRoot) : lexicalRoot;
  } catch {
    return undefined;
  }
  if (requestedCwd === undefined || requestedCwd === "") return realRoot;
  const candidate = resolve(realRoot, requestedCwd.replace(/^\/+/, ""));
  if (candidate !== realRoot && !candidate.startsWith(`${realRoot}${sep}`)) return undefined;
  const existingReal = realAncestorOf(candidate);
  if (existingReal === undefined) return undefined;
  if (existingReal !== realRoot && !existingReal.startsWith(`${realRoot}${sep}`)) return undefined;
  return existsSync(candidate) ? existingReal : candidate;
}

export async function runStreamingExec(
  request: ExecRequest,
  workspaceDir: string,
  egressGuard: EgressGuard,
  now: () => number,
  onFrame: (frame: ExecNdjsonFrame) => void,
  group: "command" | "task",
): Promise<{ readonly exitCode: number | null; readonly egressBlocked: boolean }> {
  const commandId = `cmd_${randomBytes(6).toString("hex")}`;
  const startedAtMs = now();
  const cwd = resolveWorkspaceCwd(workspaceDir, request.cwd);
  if (cwd === undefined) {
    onFrame({ type: "started", commandId, cmd: request.cmd, cwd: workspaceDir, at: new Date(startedAtMs).toISOString() });
    onFrame({ type: "stderr", data: "invalid cwd: must stay inside workspace\n" });
    onFrame({ type: "exit", commandId, exitCode: 2, success: false, durationMs: 0 });
    return { exitCode: 2, egressBlocked: false };
  }
  if (request.cmd.length === 0 || request.cmd[0] === "") {
    onFrame({ type: "started", commandId, cmd: request.cmd, cwd, at: new Date(startedAtMs).toISOString() });
    onFrame({ type: "stderr", data: "command must not be empty\n" });
    onFrame({ type: "exit", commandId, exitCode: 2, success: false, durationMs: 0 });
    return { exitCode: 2, egressBlocked: false };
  }

  onFrame({ type: "started", commandId, cmd: request.cmd, cwd, at: new Date(startedAtMs).toISOString() });

  const blocked = egressGuard.inspectCommand(request.cmd, request.egressTargets);
  if (blocked !== undefined && !blocked.allowed) {
    const line = blocked.stderrLine ?? `[box-egress] blocked outbound connection to ${blocked.host}: ${blocked.reason}\n`;
    onFrame({ type: "stderr", data: line });
    onFrame({
      type: "exit",
      commandId,
      exitCode: 7,
      success: false,
      egressBlocked: true,
      blockedHost: blocked.host,
      refusalReason: blocked.reason,
      durationMs: Math.max(0, now() - startedAtMs),
    });
    return { exitCode: 7, egressBlocked: true };
  }

  const [binary = "", ...args] = request.cmd;
  const timeoutMs =
    typeof request.timeoutMs === "number" && Number.isFinite(request.timeoutMs)
      ? Math.max(100, Math.min(MAX_EXEC_TIMEOUT_MS, Math.floor(request.timeoutMs)))
      : DEFAULT_EXEC_TIMEOUT_MS;
  const maxOutputBytes =
    typeof request.maxOutputBytes === "number" && Number.isFinite(request.maxOutputBytes)
      ? Math.max(256, Math.min(DEFAULT_EXEC_MAX_OUTPUT_BYTES * 4, Math.floor(request.maxOutputBytes)))
      : DEFAULT_EXEC_MAX_OUTPUT_BYTES;

  const childEnv: Record<string, string> = {
    PATH: process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    LANG: "C.UTF-8",
    ...sanitizeExecEnv(request.env),
  };

  return new Promise<{ readonly exitCode: number | null; readonly egressBlocked: boolean }>((resolvePromise) => {
    const child = spawn(binary, args, {
      cwd,
      env: childEnv,
      stdio: ["pipe", "pipe", "pipe"],
      timeout: timeoutMs,
      killSignal: "SIGKILL",
      detached: group === "command",
    });
    const killGroup = (): void => {
      if (child.pid === undefined) return;
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        return;
      }
    };
    let outputBytes = 0;
    let outputTruncated = false;

    const emitChunk = (stream: "stdout" | "stderr", chunk: Buffer): void => {
      if (outputTruncated) return;
      outputBytes += chunk.byteLength;
      if (outputBytes > maxOutputBytes) {
        outputTruncated = true;
        onFrame({ type: "stderr", data: `[box-exec] output cap exceeded (${maxOutputBytes} bytes); terminating process\n` });
        if (group === "command") killGroup();
        else child.kill("SIGKILL");
        return;
      }
      onFrame({ type: stream, data: chunk.toString("utf8") });
    };

    child.stdout.on("data", (chunk: Buffer) => emitChunk("stdout", chunk));
    child.stderr.on("data", (chunk: Buffer) => emitChunk("stderr", chunk));
    child.on("error", (err) => {
      onFrame({ type: "stderr", data: `${err.message}\n` });
      onFrame({
        type: "exit",
        commandId,
        exitCode: 127,
        success: false,
        durationMs: Math.max(0, now() - startedAtMs),
      });
      resolvePromise({ exitCode: 127, egressBlocked: false });
    });
    if (group === "command") child.on("exit", killGroup);
    child.on("close", (code, signal) => {
      const timedOut = !outputTruncated && signal === "SIGKILL" && code === null;
      const exitCode = outputTruncated ? 137 : timedOut ? 124 : (code ?? 1);
      onFrame({
        type: "exit",
        commandId,
        exitCode,
        success: exitCode === 0 && !outputTruncated && !timedOut,
        ...(outputTruncated ? { outputTruncated: true } : {}),
        ...(timedOut ? { timedOut: true } : {}),
        durationMs: Math.max(0, now() - startedAtMs),
      });
      resolvePromise({ exitCode, egressBlocked: false });
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(request.stdin);
  });
}
