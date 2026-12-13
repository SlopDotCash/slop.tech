import { randomBytes, randomUUID } from "node:crypto";
import os from "node:os";
import { Schema } from "effect";
import { asRecord, asString, callControlTool, defaultSleep, loadIds, pollDeviceToken, requestDeviceCode, type DeviceCodeResponse, type FetchLike, type ToolCallOutcome } from "./client.ts";
import { clearSession, loadSession, resolveControlUrl, saveSession, sessionFilePath, type ComputerTarget, type PairedComputer, type SessionData, type SessionUser } from "./config.ts";

export interface AuthDeps {
  readonly configDir?: string;
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetchImpl?: FetchLike;
  readonly sleepImpl?: (ms: number) => Promise<void>;
  readonly nowImpl?: () => number;
  readonly onDeviceCode?: (code: DeviceCodeResponse, computerName: string) => void;
}

export interface LoginResult {
  readonly session: SessionData & { readonly user: SessionUser; readonly clientId: string };
  readonly sessionPath: string;
  readonly deviceCode: DeviceCodeResponse;
}

export interface WhoamiResult extends Pick<SessionData, "controlUrl" | "clientId" | "defaultOrg"> {
  readonly user: SessionUser;
  readonly savedComputer?: PairedComputer;
}

const disconnect = "In the Studio thread menu, open Connect computer and choose Disconnect computer if still connected.";
const reconnect = `${disconnect} Then run \`slop logout\` and pair again.`;

async function resolveUserInfo(
  controlUrl: string,
  accessToken: string,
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
  return { id, email: asString(user?.email), name: asString(user?.name) };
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
  if (existing?.computer && (controlUrl !== existing.controlUrl || !existing.clientId || !existing.user)) {
    throw new Error(`Sign in to the server where this computer was paired. ${reconnect}`);
  }
  const binding = existing?.computer ? await savedPairing(existing, { org: options.org?.trim() }) : undefined;
  const computerName = binding?.computer.name || options.computerName?.trim() || os.hostname();
  const deviceCode = await requestDeviceCode(controlUrl, {
    computerName,
    clientId: binding ? existing?.clientId : undefined,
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
  const user = await resolveUserInfo(controlUrl, token.accessToken, options.fetchImpl);
  let session: LoginResult["session"] = {
    controlUrl,
    clientId: deviceCode.clientId,
    defaultOrg: binding?.target.org ?? (options.org?.trim() || undefined),
    accessToken: token.accessToken,
    refreshToken: token.refreshToken,
    tokenType: token.tokenType,
    scope: token.scope,
    expiresAt: token.expiresIn === undefined ? undefined : new Date(now + token.expiresIn * 1000).toISOString(),
    user,
  };
  if (binding) {
    if (user.id !== existing?.user?.id) throw new Error("Sign in as the person who paired this computer.");
    const { target, computer, proof } = binding;
    const live = await readPairing(session, target, proof, computer.id, computer.name, options, now + 60_000);
    if (live.status !== "paired") throw new Error(`Control could not restore the pairing. ${reconnect}`);
    session = { ...session, computer, pairingProof: proof, gitHosts: existing.gitHosts };
  }
  unchanged(existing, options);
  const sessionPath = saveSession(session, options.configDir, env);
  return { session, sessionPath, deviceCode };
}

export function logoutSession(deps: Pick<AuthDeps, "configDir" | "env"> = {}): { readonly cleared: boolean } {
  return { cleared: clearSession(deps.configDir, deps.env) };
}

export async function whoamiSession(
  deps: Pick<AuthDeps, "configDir" | "env" | "fetchImpl"> = {},
): Promise<WhoamiResult> {
  const session = loadSession(deps.configDir, deps.env);
  if (session === undefined) throw new Error("Not signed in. Run `slop login` first.");
  const live = await resolveUserInfo(session.controlUrl, session.accessToken, deps.fetchImpl);
  if (session.user?.id && session.user.id !== live.id) throw new Error("Session identity changed. Run `slop login` again.");
  const { controlUrl, clientId, defaultOrg, computer } = session;
  return { controlUrl, clientId, defaultOrg, user: live, savedComputer: computer };
}

type Target = typeof ComputerTarget.Type;
const pairingWindow = 15 * 60_000;
const expired = `The pairing code expired. ${disconnect} Run \`slop pair\` again.`;

async function pairingTarget(input: Partial<Target>) {
  const ids = await loadIds();
  const org = ids.parse("OrgId", input.org?.trim());
  const project = ids.parse("ProjectId", input.project?.trim());
  const thread = ids.parse("ThreadId", input.thread?.trim());
  if (!org || !project || !thread) throw new Error("Pair one thread at a time. Use --org, --project and --thread with the IDs from the Studio thread URL.");
  return { org, project, thread };
}

function unchanged(session: SessionData | undefined, deps: AuthDeps) {
  const latest = loadSession(deps.configDir, deps.env);
  if (latest?.accessToken !== session?.accessToken || latest?.clientId !== session?.clientId || latest?.user?.id !== session?.user?.id ||
      latest?.controlUrl !== session?.controlUrl || latest?.computer?.id !== session?.computer?.id || latest?.pairingProof !== session?.pairingProof) {
    throw new Error("Your Slop session changed. Check the connection in Studio.");
  }
}

async function verifiedReply(
  send: (signal: AbortSignal, key: string) => Promise<ToolCallOutcome<unknown>>,
  deps: AuthDeps,
  deadline: number,
) {
  const key = randomUUID();
  const now = deps.nowImpl ?? Date.now;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await (deps.sleepImpl ?? defaultSleep)(1000);
    const remaining = deadline - now();
    if (remaining <= 0) throw new Error(expired);
    const response = await send(AbortSignal.timeout(Math.min(remaining, 15_000)), key).catch(() => undefined);
    if (!response || response.status >= 500) continue;
    if (response.ok) return response.value;
    if (response.status === 401) throw new Error(`Sign in again with \`slop login\`. If your access was revoked, reconnect the computer. ${reconnect}`);
    throw new Error(`Control refused the computer request (HTTP ${response.status}). Check your access. ${reconnect}`);
  }
  throw new Error("Could not reach Control. Check this thread in Studio before retrying.");
}

async function readPairing(
  session: SessionData, target: Target, proof: string, id: string, name: string, deps: AuthDeps, deadline: number,
) {
  const reply = await verifiedReply((signal, idempotencyKey) => callControlTool(
    session.controlUrl, session.accessToken, "handoff_readHandoff", { ...target, proof },
    { signal, idempotencyKey, fetchImpl: deps.fetchImpl },
  ), deps, deadline);
  const identity = {
    org: Schema.Literal(target.org), project: Schema.Literal(target.project), thread: Schema.Literal(target.thread),
    key: Schema.Literal(""),
  };
  const signedOut = Schema.is(Schema.Struct({ ...identity, state: Schema.Struct({ access: Schema.Literal("SignedOut") }) }));
  if (signedOut(reply) && !("pairing" in reply)) return { status: "released" as const };
  const matches = Schema.is(Schema.Struct({
    ...identity, state: Schema.Struct({ access: Schema.Literals(["SignedIn", "CodeShown"]) }),
    pairing: Schema.Struct({
      computerId: Schema.Literal(id), name: Schema.Literal(name),
      status: Schema.Literals(["pending", "paired"]), disconnected: Schema.optional(Schema.Literal(false)),
      checkpointVersion: Schema.optional(Schema.Int),
      checkpoint: Schema.optional(Schema.Struct({ id: Schema.NonEmptyString })),
    }),
  }));
  if (!matches(reply) || (reply.state.access === "SignedIn") !== (reply.pairing.status === "paired")) {
    throw new Error(`Control did not confirm this computer and thread. ${reconnect}`);
  }
  return reply.pairing;
}

async function savedPairing(session: SessionData, requested: Partial<Target>) {
  const { computer, pairingProof: proof } = session;
  if (!computer?.target || !proof || !(await loadIds()).parse("ComputerId", computer.id)) {
    throw new Error(`No verified thread pairing. ${reconnect} Use \`slop pair --org <id> --project <id> --thread <id>\`.`);
  }
  const target = await pairingTarget(computer.target);
  if (requested.org && requested.org !== target.org || requested.project && requested.project !== target.project ||
      requested.thread && requested.thread !== target.thread) {
    throw new Error("This computer is paired to a different thread. Check `slop whoami --json`.");
  }
  return { target, computer, proof };
}

export async function checkpointPairing(session: SessionData, requested: Partial<Target>, deps: AuthDeps) {
  const { target, computer, proof } = await savedPairing(session, requested);
  unchanged(session, deps);
  const pairing = await readPairing(session, target, proof, computer.id, computer.name, deps, (deps.nowImpl ?? Date.now)() + 60_000);
  unchanged(session, deps);
  if (pairing.status !== "paired" || pairing.checkpointVersion !== 1) {
    throw new Error("No active checkpoint pairing. Check the connection in Studio or commit and use `slop push` to share a revision.");
  }
  return { target, computerId: computer.id, proof, pending: pairing.checkpoint?.id };
}

export async function pairComputer(
  options: {
    readonly controlUrl?: string;
    readonly computerName?: string;
    readonly pollIntervalMs?: number;
    readonly maxAttempts?: number;
    readonly onPairingCode?: (code: string, url: string) => void;
  } & Partial<Target> & AuthDeps = {},
): Promise<{ readonly computer: PairedComputer; readonly sessionPath: string }> {
  const current = loadSession(options.configDir, options.env);
  const controlUrl = resolveControlUrl(options.controlUrl, current, options.env);
  const target = await pairingTarget({ ...options, org: options.org ?? current?.defaultOrg });
  if (current && (current.controlUrl !== controlUrl || !current.clientId)) {
    throw new Error("Check your current session with `slop whoami` and sign in to the selected Slop server.");
  }
  const now = options.nowImpl ?? Date.now;
  if (current?.computer) {
    const { computer, proof } = await savedPairing(current, target);
    const status = await readPairing(current, target, proof, computer.id, computer.name, options, now() + 60_000);
    if (status.status === "pending") throw new Error("Check the pending pairing in Studio.");
    if (status.status === "paired") {
      if (options.computerName && options.computerName.trim() !== computer.name) throw new Error("Unpair the saved computer before changing it.");
      unchanged(current, options);
      return { computer, sessionPath: sessionFilePath(options.configDir, options.env) };
    }
    if (!current.user || (await resolveUserInfo(controlUrl, current.accessToken, options.fetchImpl)).id !== current.user.id) {
      throw new Error("Sign in as the person who paired this computer.");
    }
    unchanged(current, options);
  }
  const name = (options.computerName ?? current?.computer?.name ?? os.hostname()).trim();
  if (!name || name.length > 80 || /[\p{Cc}\p{Cf}]/u.test(name)) throw new Error("Use a computer name with 1 to 80 printable characters.");
  const session = current ?? (await loginWithDeviceCode(options)).session;
  const proof = randomBytes(32).toString("hex");
  const code = randomBytes(5).toString("hex").toUpperCase();
  const deadline = now() + pairingWindow;
  const requested = await verifiedReply((signal, idempotencyKey) => callControlTool(
    controlUrl, session.accessToken, "handoff_requestCode", { ...target, proof, code, name },
    { signal, idempotencyKey, fetchImpl: options.fetchImpl },
  ), options, deadline);
  const { org, project, thread } = target;
  const pending = asRecord(requested);
  const computerId = (await loadIds()).parse("ComputerId", pending?.computerId);
  if (!computerId || pending?.org !== org || pending.project !== project || pending.thread !== thread || pending.status !== "pending") {
    throw new Error("Control did not confirm the pairing request.");
  }
  options.onPairingCode?.(`${code.slice(0, 5)}-${code.slice(5)}`, `${controlUrl}/${org}/${project}/chat/${thread}`);
  const delay = Math.max(1000, options.pollIntervalMs ?? 3000);
  for (let attempt = 0; attempt < (options.maxAttempts ?? Math.ceil(pairingWindow / delay)); attempt++) {
    if (now() + delay >= deadline) break;
    await (options.sleepImpl ?? defaultSleep)(delay);
    unchanged(session, options);
    const status = await readPairing(session, target, proof, computerId, name, options, deadline);
    if (now() >= deadline) break;
    if (status.status === "pending") continue;
    if (status.status === "released") throw new Error("Studio closed the pairing request. Run `slop pair` again.");
    unchanged(session, options);
    const computer = { id: status.computerId, name, target, pairedAt: new Date(now()).toISOString() };
    const sessionPath = saveSession({ ...session, defaultOrg: org, computer, pairingProof: proof }, options.configDir, options.env);
    return { computer, sessionPath };
  }
  throw new Error(expired);
}

export async function unpairComputer(
  deps: AuthDeps & Partial<Target> & { readonly controlUrl?: string } = {},
): Promise<{ readonly unpaired: boolean; readonly computerId?: string }> {
  const session = loadSession(deps.configDir, deps.env);
  if (!session?.computer) return { unpaired: false };
  if (session.controlUrl !== resolveControlUrl(deps.controlUrl, session, deps.env)) throw new Error("Use the server where this computer was paired.");
  const { target, computer, proof } = await savedPairing(session, deps);
  const value = await verifiedReply((signal, idempotencyKey) => callControlTool(
    session.controlUrl, session.accessToken, "handoff_releaseComputer", { ...target, proof, computerId: computer.id },
    { signal, idempotencyKey, fetchImpl: deps.fetchImpl },
  ), deps, (deps.nowImpl ?? Date.now)() + 60_000);
  if (!Schema.is(Schema.Struct({ forgotten: Schema.Literal(true), computerId: Schema.Literal(computer.id) }))(value)) {
    throw new Error("Control did not confirm removal of this computer.");
  }
  unchanged(session, deps);
  clearSession(deps.configDir, deps.env);
  return { unpaired: true, computerId: computer.id };
}
