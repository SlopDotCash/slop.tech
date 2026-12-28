import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";
import { sanitizeExecEnv } from "./exec.ts";

export type HarnessVendor = "claude-code" | "codex" | "antigravity" | "grok-build" | "muse";

const VALID_VENDORS: ReadonlySet<string> = new Set([
  "claude-code",
  "codex",
  "antigravity",
  "grok-build",
  "muse",
]);

const SENSITIVE_CONTROL_ENV_KEYS: ReadonlySet<string> = new Set([
  "VC_RUN_TOKEN",
  "VC_RUN_TOKEN_SECRET",
  "BOAT_API_KEY",
  "BOAT_WEBHOOK_SECRET",
  "CLOUDFLARE_API_TOKEN",
  "ARTIFACTS_API_TOKEN",
  "GITHUB_INSTALLATION_TOKEN",
  "GITHUB_APP_PRIVATE_KEY",
  "GITHUB_APP_CLIENT_ID",
  "GITHUB_APP_CLIENT_SECRET",
  "GITHUB_WEBHOOK_SECRET",
  "ARTIFACTS_TOKEN",
  "SLOP_REPO_AUTH",
  "SLOP_MIRROR_AUTH",
  "SLOP_TASK",
  "SNAPSHOT_BINDINGS",
  "SNAPSHOT_SECRET",
  "BUILDS_VAULT_KEY",
  "RUNNERS_API_TOKEN",
  "RUNNERS_WEBHOOK_SECRET",
]);

const SUBSCRIPTION_TOKEN_PATTERNS: ReadonlyArray<RegExp> = [
  /token/i,
  /secret/i,
  /cookie/i,
  /oauth/i,
  /session_key/i,
  /api_key/i,
  /auth/i,
];

export interface HarnessLaunchRequest {
  readonly vendor: string;
  readonly personId: string;
  readonly threadId?: string;
  readonly prompt?: string;
  readonly accountSlot?: "first" | "second";
  readonly extraEnv?: Readonly<Record<string, string>>;
}

export interface HarnessSessionRecord {
  readonly sessionId: string;
  readonly purpose: "volume-setup";
  readonly vendor: HarnessVendor;
  readonly org: string;
  readonly personId: string;
  readonly accountSlot: "first" | "second";
  readonly volumeDir: string;
  readonly homeDir: string;
  readonly configDir: string;
  readonly threadId?: string;
  readonly startedAt: string;
  readonly status: "running" | "stopped";
  readonly envKeysExposed: ReadonlyArray<string>;
}

export interface HarnessManager {
  readonly launch: (request: HarnessLaunchRequest) => { readonly ok: true; readonly session: HarnessSessionRecord } | { readonly ok: false; readonly status: 400 | 403 | 501; readonly error: string };
  readonly listSessions: () => ReadonlyArray<HarnessSessionRecord>;
  readonly wipePersonVolume: (personId: string) => { readonly ok: boolean; readonly wiped: boolean };
  readonly resolvePersonVolume: (personId: string) => string | undefined;
}

function isSafeSegment(value: string): boolean {
  return /^[A-Za-z0-9._-]{1,128}$/.test(value) && value !== "." && value !== "..";
}

/** @throws {never} */
export function resolveIsolatedVolume(volumesRoot: string, org: string, personId: string): string | undefined {
  if (!isSafeSegment(org) || !isSafeSegment(personId)) return undefined;
  const root = resolve(volumesRoot);
  const target = resolve(root, org, personId);
  if (!target.startsWith(`${root}${sep}`)) return undefined;
  return target;
}

/** @throws {never} */
export function sanitizeHarnessEnv(
  volumeDir: string,
  extraEnv: Readonly<Record<string, string>> = {},
): Readonly<Record<string, string>> {
  const homeDir = join(volumeDir, "home");
  const configDir = join(volumeDir, "config");
  const cacheDir = join(volumeDir, "cache");
  const out: Record<string, string> = {
    HOME: homeDir,
    XDG_CONFIG_HOME: configDir,
    XDG_CACHE_HOME: cacheDir,
    VC_BOX_ISOLATED: "1",
  };
  for (const [key, value] of Object.entries(sanitizeExecEnv(extraEnv))) {
    if (key.startsWith("XDG_") || isSensitiveEnvKey(key)) continue;
    out[key] = value;
  }
  return out;
}

function isSensitiveEnvKey(key: string): boolean {
  return SENSITIVE_CONTROL_ENV_KEYS.has(key) || SUBSCRIPTION_TOKEN_PATTERNS.some((p) => p.test(key));
}

export function createHarnessManager(
  volumesRoot: string,
  org: string,
  now: () => number = () => Date.now(),
): HarnessManager {
  const sessions = new Map<string, HarnessSessionRecord>();

  function resolvePersonVolume(personId: string): string | undefined {
    return resolveIsolatedVolume(volumesRoot, org, personId);
  }

  function launch(request: HarnessLaunchRequest): { readonly ok: true; readonly session: HarnessSessionRecord } | { readonly ok: false; readonly status: 400 | 403 | 501; readonly error: string } {
    if (!VALID_VENDORS.has(request.vendor)) {
      return { ok: false, status: 400, error: `unsupported harness vendor: ${request.vendor}` };
    }
    const volumeDir = resolvePersonVolume(request.personId);
    if (volumeDir === undefined) {
      return { ok: false, status: 403, error: "invalid person volume scope" };
    }
    if (request.prompt !== undefined) {
      return { ok: false, status: 501, error: "No agent is connected to this box. Open the project in your local agent to run this prompt." };
    }
    const slot = request.accountSlot === "second" ? "second" : "first";
    const slotRoot = join(volumeDir, slot);
    const homeDir = join(slotRoot, "home");
    const configDir = join(slotRoot, "config");
    const cacheDir = join(slotRoot, "cache");
    mkdirSync(homeDir, { recursive: true });
    mkdirSync(configDir, { recursive: true });
    mkdirSync(cacheDir, { recursive: true });
    writeFileSync(
      join(slotRoot, "session-owner.json"),
      JSON.stringify({ org, personId: request.personId, vendor: request.vendor, accountSlot: slot }, null, 2),
      { mode: 0o600 },
    );

    const env = sanitizeHarnessEnv(slotRoot, request.extraEnv);
    const envKeysExposed = Object.keys(env);
    const sessionId = `hsn_${randomBytes(6).toString("hex")}`;
    const record: HarnessSessionRecord = {
      sessionId,
      purpose: "volume-setup",
      vendor: request.vendor as HarnessVendor,
      org,
      personId: request.personId,
      accountSlot: slot,
      volumeDir: slotRoot,
      homeDir,
      configDir,
      ...(request.threadId === undefined ? {} : { threadId: request.threadId }),
      startedAt: new Date(now()).toISOString(),
      status: "running",
      envKeysExposed,
    };
    sessions.set(sessionId, record);
    return { ok: true, session: record };
  }

  function wipePersonVolume(personId: string): { readonly ok: boolean; readonly wiped: boolean } {
    const volumeDir = resolvePersonVolume(personId);
    if (volumeDir === undefined) return { ok: false, wiped: false };
    for (const [id, session] of sessions.entries()) {
      if (session.personId === personId) {
        sessions.set(id, { ...session, status: "stopped" });
      }
    }
    rmSync(volumeDir, { recursive: true, force: true });
    return { ok: true, wiped: true };
  }

  return {
    launch,
    listSessions: () => [...sessions.values()],
    wipePersonVolume,
    resolvePersonVolume,
  };
}
