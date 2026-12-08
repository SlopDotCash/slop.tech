import { Effect, Stream } from "effect";
import { ids } from "@vc/kit";
import type { ContainerId, LeaseId, OrgId, ProjectId } from "@vc/kit";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const runTokenPrefix = "vc_run_";

export interface RunTokenClaims {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly container: ContainerId;
  readonly lease: LeaseId;
  readonly trusted: boolean;
  readonly exp: number;
}

export type RunTokenCheck =
  | { readonly valid: true; readonly claims: RunTokenClaims }
  | { readonly valid: false; readonly reason: "unkeyed" | "malformed" | "signature" | "expired" };

export interface TaskStart {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly container: ContainerId;
  readonly goal: string;
  readonly task: number;
  readonly lease: LeaseId;
}

export interface TaskLaunch {
  readonly command: string;
  readonly env: Readonly<Record<string, string>>;
}

export const taskProgram = "vc-box task";

const taskPidFile = ".vc-task.pid";

export const taskRunning = `[ -f ${taskPidFile} ] && kill -0 "$(cat ${taskPidFile})" 2>/dev/null`;

export const taskLaunchLimit = 3;

export const taskTokenLifeMs = 6 * 60 * 60 * 1000;

/** @throws {never} */
export function taskBranch(goal: string, task: number): string {
  return `task/${goal}/${task}`;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): Uint8Array | undefined {
  try {
    return Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (text.length % 4)) % 4)), (char) => char.charCodeAt(0));
  } catch {
    return undefined;
  }
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function signRun(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`run:${body}`))));
}

export async function mintRunToken(claims: RunTokenClaims, secret: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(claims)));
  return `${runTokenPrefix}${body}.${await signRun(secret, body)}`;
}

function claimsOf(body: string): RunTokenClaims | undefined {
  const decoded = fromBase64Url(body);
  if (decoded === undefined) return undefined;
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(decoder.decode(decoded)) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  const org = ids.parse("OrgId", parsed.org);
  const project = ids.parse("ProjectId", parsed.project);
  const container = ids.parse("ContainerId", parsed.container);
  const lease = ids.parse("LeaseId", parsed.lease);
  const { trusted, exp } = parsed;
  if (org === undefined || project === undefined || container === undefined || lease === undefined) return undefined;
  if (typeof trusted !== "boolean" || typeof exp !== "number" || !Number.isFinite(exp)) return undefined;
  return { org, project, container, lease, trusted, exp };
}

export async function verifyRunToken(token: string, secret: string, now: number): Promise<RunTokenCheck> {
  if (secret.trim() === "") return { valid: false, reason: "unkeyed" };
  if (!token.startsWith(runTokenPrefix)) return { valid: false, reason: "malformed" };
  const [body = "", sig = "", ...extra] = token.slice(runTokenPrefix.length).split(".");
  if (extra.length > 0 || body === "" || sig === "") return { valid: false, reason: "malformed" };
  if (!sameText(sig, await signRun(secret, body))) return { valid: false, reason: "signature" };
  const claims = claimsOf(body);
  if (claims === undefined) return { valid: false, reason: "malformed" };
  if (claims.exp <= now) return { valid: false, reason: "expired" };
  return { valid: true, claims };
}

export async function taskLaunch(start: TaskStart, controlUrl: string, secret: string, now: number): Promise<TaskLaunch> {
  const runToken = await mintRunToken(
    { org: start.org, project: start.project, container: start.container, lease: start.lease, trusted: false, exp: now + taskTokenLifeMs },
    secret,
  );
  return {
    command: `if ${taskRunning}; then exit 0; fi; echo $$ > ${taskPidFile}; exec ${taskProgram}`,
    env: {
      VC_CONTROL_URL: controlUrl,
      VC_RUN_TOKEN: runToken,
      VC_ORG_ID: start.org,
      VC_PROJECT_ID: start.project,
      VC_CONTAINER_ID: start.container,
      VC_GOAL: start.goal,
      VC_TASK: String(start.task),
      VC_BRANCH: taskBranch(start.goal, start.task),
    },
  };
}

export interface BoxRunnerConfig {
  readonly boatUrl: string;
  readonly sandboxId: string;
  readonly apiKey?: string;
  readonly heartbeatTtlSeconds?: number;
}

function readEnv(name: string): string | undefined {
  const proc = (globalThis as { readonly process?: { readonly env?: Readonly<Record<string, string | undefined>> } }).process;
  const value = proc?.env?.[name];
  return value !== undefined && value !== "" ? value : undefined;
}

function runnerConfigFromEnv(): BoxRunnerConfig | undefined {
  const boatUrl = readEnv("VC_BOAT_URL");
  const sandboxId = readEnv("VC_SANDBOX_ID");
  if (boatUrl === undefined || sandboxId === undefined) return undefined;
  return {
    boatUrl,
    sandboxId,
    apiKey: readEnv("BOAT_API_KEY") ?? readEnv("VC_RUN_TOKEN"),
    heartbeatTtlSeconds: Number(readEnv("VC_HEARTBEAT_TTL_SECONDS") ?? "600") || 600,
  };
}

function shellQuote(arg: string): string {
  if (/^[A-Za-z0-9_./:@%+=,-]+$/.test(arg)) return arg;
  return `'${arg.replace(/'/g, "'\\''")}'`;
}

function authHeaders(apiKey?: string): Record<string, string> {
  return {
    "content-type": "application/json",
    ...(apiKey !== undefined && apiKey !== "" ? { authorization: `Bearer ${apiKey}` } : {}),
  };
}

export function createBoxRunner(config: BoxRunnerConfig): {
  readonly heartbeatOnce: Effect.Effect<boolean>;
  readonly heartbeat: Stream.Stream<void>;
  readonly exec: (cmd: ReadonlyArray<string>) => Stream.Stream<Uint8Array>;
} {
  const baseUrl = config.boatUrl.replace(/\/+$/, "");
  const headers = authHeaders(config.apiKey);
  const ttlSeconds = config.heartbeatTtlSeconds ?? 600;

  const heartbeatOnce = Effect.tryPromise({
    try: async () => {
      const response = await globalThis.fetch(`${baseUrl}/sandboxes/${encodeURIComponent(config.sandboxId)}/extend`, {
        method: "POST",
        headers,
        body: JSON.stringify({ ttlSeconds }),
      });
      return response.ok;
    },
    catch: () => false,
  }).pipe(Effect.catch(() => Effect.succeed(false)));

  const heartbeat = Stream.fromEffect(heartbeatOnce).pipe(Stream.as(undefined as void));

  const exec = (cmd: ReadonlyArray<string>): Stream.Stream<Uint8Array> =>
    Stream.unwrap(
      Effect.tryPromise({
        try: async () => {
          const command = cmd.map(shellQuote).join(" ");
          const response = await globalThis.fetch(`${baseUrl}/sandboxes/${encodeURIComponent(config.sandboxId)}/commands`, {
            method: "POST",
            headers,
            body: JSON.stringify({ command, stream: false }),
          });
          const text = await response.text();
          if (!response.ok) {
            return Stream.make(encoder.encode(text));
          }
          const parsed = JSON.parse(text) as { readonly stdout?: string; readonly stderr?: string };
          const chunks: Array<Uint8Array> = [];
          if (typeof parsed.stdout === "string" && parsed.stdout.length > 0) {
            chunks.push(encoder.encode(parsed.stdout));
          }
          if (typeof parsed.stderr === "string" && parsed.stderr.length > 0) {
            chunks.push(encoder.encode(parsed.stderr));
          }
          return chunks.length === 0 ? Stream.empty : Stream.fromIterable(chunks);
        },
        catch: (error) => (error instanceof Error ? error : new Error(String(error))),
      }).pipe(Effect.catch((error) => Effect.succeed(Stream.make(encoder.encode(error.message))))),
    );

  return { heartbeatOnce, heartbeat, exec };
}

export const box: {
  readonly heartbeat: Stream.Stream<void>;
  readonly exec: (cmd: ReadonlyArray<string>) => Stream.Stream<Uint8Array>;
} = {
  heartbeat: Stream.unwrap(
    Effect.sync(() => {
      const cfg = runnerConfigFromEnv();
      if (cfg === undefined) return Stream.make(undefined);
      return createBoxRunner(cfg).heartbeat;
    }),
  ),
  exec: (cmd: ReadonlyArray<string>) =>
    Stream.unwrap(
      Effect.sync(() => {
        const cfg = runnerConfigFromEnv();
        if (cfg === undefined) return Stream.empty;
        return createBoxRunner(cfg).exec(cmd);
      }),
    ),
};
