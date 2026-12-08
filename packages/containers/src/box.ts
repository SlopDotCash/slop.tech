import { Effect, Stream } from "effect";

const encoder = new TextEncoder();

export interface RunTokenClaims {
  readonly org: string;
  readonly project: string;
  readonly container: string;
  readonly lease: string;
  readonly trusted: boolean;
  readonly exp: number;
}

export interface TaskStart {
  readonly org: string;
  readonly project: string;
  readonly container: string;
  readonly goal: string;
  readonly task: number;
  readonly lease: string;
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

/** @throws {never} */
export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function signRun(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`run:${body}`))));
}

export async function mintRunToken(claims: RunTokenClaims, secret: string): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(claims)));
  return `vc_run_${body}.${await signRun(secret, body)}`;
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
