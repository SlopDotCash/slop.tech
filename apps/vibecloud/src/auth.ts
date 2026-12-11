import os from "node:os";
import { callControlTool, pollDeviceToken, requestDeviceCode, type DeviceCodeResponse, type FetchLike } from "./client.ts";
import { clearSession, loadSession, resolveControlUrl, saveSession, type PairedComputer, type SessionData, type SessionUser } from "./config.ts";

export interface AuthDeps {
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
  readonly sleepImpl?: (ms: number) => Promise<void>;
  readonly nowImpl?: () => number;
  readonly onDeviceCode?: (code: DeviceCodeResponse, computerName: string) => void;
}

export interface LoginResult {
  readonly session: SessionData;
  readonly sessionPath: string;
  readonly deviceCode: DeviceCodeResponse;
}

export interface WhoamiResult {
  readonly controlUrl: string;
  readonly user: SessionUser;
  readonly computer?: PairedComputer;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

async function resolveUserInfo(
  controlUrl: string,
  accessToken: string,
  orgHint?: string,
  fetchImpl?: FetchLike,
): Promise<SessionUser> {
  const response = await (fetchImpl ?? fetch)(`${controlUrl}/auth/oauth2/userinfo`, {
    headers: { authorization: `Bearer ${accessToken}`, accept: "application/json" },
    redirect: "error",
  });
  if (response.status === 401) throw new Error("Session expired. Run `slop login` again.");
  if (!response.ok) throw new Error(`Cannot verify your identity (HTTP ${response.status}).`);
  const user = asRecord(await response.json());
  const id = asString(user?.sub);
  if (!id) throw new Error("Control did not confirm your identity.");
  return { id, email: asString(user?.email), name: asString(user?.name), org: orgHint?.trim() || undefined };
}

export async function loginWithDeviceCode(
  options: {
    readonly controlUrl?: string;
    readonly computerName?: string;
    readonly org?: string;
    readonly pollIntervalMs?: number;
    readonly maxAttempts?: number;
  } & AuthDeps = {},
): Promise<LoginResult> {
  const env = options.env ?? process.env;
  const existing = loadSession(options.configDir, env);
  const controlUrl = resolveControlUrl(options.controlUrl, existing, env);
  const computerName = options.computerName?.trim() || os.hostname();
  const deviceCode = await requestDeviceCode(controlUrl, {
    computerName,
    fetchImpl: options.fetchImpl,
  });
  options.onDeviceCode?.(deviceCode, computerName);

  const token = await pollDeviceToken(controlUrl, {
    clientId: deviceCode.clientId,
    tokenEndpoint: deviceCode.tokenEndpoint,
    expiresIn: deviceCode.expiresIn,
    deviceCode: deviceCode.deviceCode,
    intervalMs: Math.max(options.pollIntervalMs ?? 0, deviceCode.interval * 1000),
    maxAttempts: options.maxAttempts,
    fetchImpl: options.fetchImpl,
    sleepImpl: options.sleepImpl,
  });

  const now = (options.nowImpl ?? Date.now)();
  const user = await resolveUserInfo(controlUrl, token.accessToken, options.org, options.fetchImpl);
  const session: SessionData = {
    controlUrl,
    clientId: deviceCode.clientId,
    accessToken: token.accessToken,
    refreshToken: token.refreshToken,
    tokenType: token.tokenType,
    scope: token.scope,
    expiresAt: token.expiresIn === undefined ? undefined : new Date(now + token.expiresIn * 1000).toISOString(),
    user,
  };
  const sessionPath = saveSession(session, options.configDir, env);
  return { session, sessionPath, deviceCode };
}

export function logoutSession(deps: Pick<AuthDeps, "configDir" | "env"> = {}): { readonly cleared: boolean } {
  return { cleared: clearSession(deps.configDir, deps.env) };
}

export async function whoamiSession(
  deps: Pick<AuthDeps, "configDir" | "env" | "fetchImpl"> & { readonly org?: string } = {},
): Promise<WhoamiResult> {
  const session = loadSession(deps.configDir, deps.env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");
  const live = await resolveUserInfo(session.controlUrl, session.accessToken, deps.org ?? session.user?.org, deps.fetchImpl);
  if (session.user?.id && session.user.id !== live.id) throw new Error("Session identity changed. Run `slop login` again.");
  return { controlUrl: session.controlUrl, user: live, computer: session.computer };
}

export async function pairComputer(
  options: {
    readonly controlUrl?: string;
    readonly computerName?: string;
    readonly org?: string;
    readonly project?: string;
    readonly thread?: string;
    readonly pollIntervalMs?: number;
    readonly maxAttempts?: number;
  } & AuthDeps = {},
): Promise<{ readonly computer: PairedComputer; readonly sessionPath: string }> {
  const env = options.env ?? process.env;
  const current = loadSession(options.configDir, env);
  const target = resolveControlUrl(options.controlUrl, current, env);
  const existing = current?.controlUrl === target && current.clientId
    ? current : (await loginWithDeviceCode(options)).session;
  const computerName = options.computerName?.trim() || os.hostname();
  const key = existing.computer?.id ?? existing.clientId;
  if (!key) throw new Error("Missing registered OAuth client.");
  const targetOrg = options.org?.trim() || existing.user?.org;
  if (!targetOrg) throw new Error("Choose the organization to pair with using --org.");
  const hasThreadTarget = options.project !== undefined && options.project !== "" && options.thread !== undefined && options.thread !== "";
  const outcome = hasThreadTarget
    ? await callControlTool<Record<string, unknown>>(
      existing.controlUrl,
      existing.accessToken,
      "handoff_confirmCode",
      { org: targetOrg, project: options.project, thread: options.thread, key },
      { fetchImpl: options.fetchImpl },
    )
    : await callControlTool<Record<string, unknown>>(
      existing.controlUrl,
      existing.accessToken,
      "identity_pairComputer",
      { org: targetOrg, key },
      { fetchImpl: options.fetchImpl },
    );
  if (!outcome.ok) {
    throw new Error(`Failed to pair computer: ${outcome.error}`);
  }
  const receipt = asRecord(outcome.value);
  const id = asString(receipt?.computerId);
  if (!id || receipt?.org !== targetOrg || (hasThreadTarget && (receipt.project !== options.project || receipt.thread !== options.thread))) {
    throw new Error("Control did not confirm the computer and target.");
  }
  const now = (options.nowImpl ?? Date.now)();
  const computer: PairedComputer = {
    id,
    name: computerName,
    pairedAt: new Date(now).toISOString(),
  };
  const sessionPath = saveSession({ ...existing, user: { ...existing.user, org: targetOrg }, computer }, options.configDir, env);
  return { computer, sessionPath };
}

export async function unpairComputer(
  deps: Pick<AuthDeps, "configDir" | "env" | "fetchImpl"> & {
    readonly org?: string;
    readonly project?: string;
    readonly thread?: string;
  } = {},
): Promise<{ readonly unpaired: boolean; readonly computerId?: string }> {
  const env = deps.env ?? process.env;
  const existing = loadSession(deps.configDir, env);
  if (!existing?.computer) return { unpaired: false };
  const computerId = existing.computer.id;
  const targetOrg = deps.org?.trim() || existing.user?.org;
  if (!targetOrg) throw new Error("Choose the organization to unpair from using --org.");
  const hasThreadTarget = deps.project !== undefined && deps.project !== "" && deps.thread !== undefined && deps.thread !== "";
  const outcome = hasThreadTarget
    ? await callControlTool<Record<string, unknown>>(
      existing.controlUrl,
      existing.accessToken,
      "handoff_forgetComputer",
      {
        org: targetOrg,
        project: deps.project,
        thread: deps.thread,
        key: computerId,
      },
      { fetchImpl: deps.fetchImpl },
    )
    : await callControlTool<Record<string, unknown>>(
      existing.controlUrl,
      existing.accessToken,
      "identity_forgetComputer",
      {
        org: targetOrg,
        key: computerId,
      },
      { fetchImpl: deps.fetchImpl },
    );
  if (!outcome.ok) {
    throw new Error(`Failed to unpair computer: ${outcome.error}`);
  }
  if (asRecord(outcome.value)?.forgotten !== true) throw new Error("Control did not confirm removal.");
  clearSession(deps.configDir, env);
  return { unpaired: true, computerId };
}
