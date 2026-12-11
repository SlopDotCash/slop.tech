import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, realpathSync } from "node:fs";
import { constants } from "node:os";
import { dirname, resolve, sep } from "node:path";
import { StringDecoder } from "node:string_decoder";
import type { EgressGuard } from "./egress.ts";

export const DEFAULT_EXEC_TIMEOUT_MS = 60_000;
export const MAX_EXEC_TIMEOUT_MS = 300_000;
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
      readonly interrupted?: boolean;
      readonly signal?: NodeJS.Signals;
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
  cancellation?: AbortSignal,
): Promise<{ readonly exitCode: number | null; readonly egressBlocked: boolean }> {
  const commandId = `cmd_${randomBytes(6).toString("hex")}`;
  const startedAtMs = now();
  const cwd = resolveWorkspaceCwd(workspaceDir, request.cwd);
  onFrame({ type: "started", commandId, cmd: request.cmd, cwd: cwd ?? workspaceDir, at: new Date(startedAtMs).toISOString() });
  type Exit = Extract<ExecNdjsonFrame, { type: "exit" }>;
  type Status = Omit<Exit, "type" | "commandId" | "success" | "durationMs">;
  const finish = (status: Status) => {
    onFrame({ type: "exit", commandId, ...status, success: status.exitCode === 0, durationMs: Math.max(0, now() - startedAtMs) });
    return { exitCode: status.exitCode, egressBlocked: status.egressBlocked === true };
  };
  if (cancellation?.aborted) return finish({ exitCode: 130, interrupted: true });
  if (cwd === undefined || !request.cmd[0]) {
    onFrame({ type: "stderr", data: cwd === undefined ? "invalid cwd: must stay inside workspace\n" : "command must not be empty\n" });
    return finish({ exitCode: 2 });
  }

  const blocked = egressGuard.inspectCommand(request.cmd, request.egressTargets);
  if (blocked !== undefined && !blocked.allowed) {
    const line = blocked.stderrLine ?? `[box-egress] blocked outbound connection to ${blocked.host}: ${blocked.reason}\n`;
    onFrame({ type: "stderr", data: line });
    return finish({
      exitCode: 7,
      egressBlocked: true,
      blockedHost: blocked.host,
      refusalReason: blocked.reason,
    });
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
    ...(egressGuard.policy.mode === "allowlist" ? { VC_EGRESS_MODE: "allowlist" } : {}),
  };

  const grouped = process.platform !== "win32";
  let child: ChildProcessWithoutNullStreams;
  try {
    child = spawn(binary, args, { cwd, env: childEnv, detached: grouped });
  } catch (error) {
    onFrame({ type: "stderr", data: `${error instanceof Error ? error.message : "Failed to spawn command"}\n` });
    return finish({ exitCode: 127 });
  }

  return new Promise((resolvePromise) => {
    const deadline = AbortSignal.timeout(timeoutMs);
    const stop = cancellation ? AbortSignal.any([cancellation, deadline]) : deadline;
    let status: Status | undefined;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      if (child.pid === undefined) return;
      if (grouped) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch (error) {
          if (error instanceof Error && "code" in error && error.code === "ESRCH") return;
          onFrame({ type: "stderr", data: "Could not stop command process group\n" });
          status ??= { exitCode: 1 };
          if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
        }
      } else if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGKILL");
      }
    };
    const terminate = (reason: Status) => {
      status ??= reason;
      release();
      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
    };
    const abort = () => terminate(deadline.aborted ? { exitCode: 124, timedOut: true } : { exitCode: 130, interrupted: true });
    stop.addEventListener("abort", abort, { once: true });
    let outputBytes = 0;
    for (const type of ["stdout", "stderr"] as const) {
      const decoder = new StringDecoder("utf8");
      child[type].on("data", (chunk: Buffer) => {
        if (status !== undefined) return;
        const remaining = maxOutputBytes - outputBytes;
        const data = decoder.write(chunk.subarray(0, remaining));
        if (data) onFrame({ type, data });
        outputBytes += chunk.byteLength;
        if (outputBytes > maxOutputBytes) {
          onFrame({ type: "stderr", data: `[box-exec] output cap exceeded (${maxOutputBytes} bytes); terminating process\n` });
          terminate({ exitCode: 137, outputTruncated: true });
        }
      });
      child[type].once("end", () => {
        const data = decoder.end();
        if (data && status === undefined) onFrame({ type, data });
      });
    }
    child.once("error", (err) => {
      onFrame({ type: "stderr", data: `${err.message}\n` });
      terminate({ exitCode: 127 });
    });
    child.once("exit", release);
    child.once("close", (code, signal) => {
      stop.removeEventListener("abort", abort);
      release();
      resolvePromise(finish(status ?? (signal ? { exitCode: 128 + constants.signals[signal], signal } : { exitCode: code })));
    });
    child.stdin.on("error", () => undefined);
    child.stdin.end(request.stdin);
  });
}
