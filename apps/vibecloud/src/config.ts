import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { Option, Schema } from "effect";
import { asRecord, asString } from "./client.ts";

export const DEFAULT_CONTROL_URL = "https://slop.tech";

export const ComputerTarget = Schema.Struct({ org: Schema.NonEmptyString, project: Schema.NonEmptyString, thread: Schema.NonEmptyString });
export const pairingProof = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));

export interface PairedComputer {
  readonly id: string;
  readonly name: string;
  readonly pairedAt: string;
  readonly target?: typeof ComputerTarget.Type;
}

export interface SessionUser {
  readonly id: string;
  readonly email?: string;
  readonly name?: string;
}

export interface SessionData {
  readonly controlUrl: string;
  readonly clientId?: string;
  readonly defaultOrg?: string;
  readonly accessToken: string;
  readonly refreshToken?: string;
  readonly tokenType: string;
  readonly scope?: string;
  readonly expiresAt?: string;
  readonly user?: SessionUser;
  readonly computer?: PairedComputer;
  readonly pairingProof?: string;
  readonly gitHosts?: readonly string[];
}

export function normalizeUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  const parsed = new URL(trimmed);
  return `${parsed.protocol}//${parsed.host}${parsed.pathname === "/" ? "" : parsed.pathname}`.replace(/\/+$/, "");
}

export function hostKeyOf(rawUrl: string): string | undefined {
  try {
    const parsed = new URL(rawUrl);
    return parsed.host.toLowerCase();
  } catch {
    return undefined;
  }
}

export function resolveConfigDir(env: Readonly<Record<string, string | undefined>> = process.env): string {
  const explicit = env.SLOP_CONFIG_DIR?.trim() || env.VIBECLOUD_CONFIG_DIR?.trim();
  if (explicit !== undefined && explicit !== "") return path.resolve(explicit);
  const xdg = env.XDG_CONFIG_HOME?.trim();
  if (xdg !== undefined && xdg !== "") return path.join(path.resolve(xdg), "slop");
  return path.join(os.homedir(), ".config", "slop");
}

export function sessionFilePath(configDir?: string, env: Readonly<Record<string, string | undefined>> = process.env): string {
  return path.join(configDir ?? resolveConfigDir(env), "session.json");
}

export function resolveControlUrl(
  explicit?: string,
  session?: SessionData,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const candidate = explicit?.trim() || env.SLOP_URL?.trim() || env.VIBECLOUD_URL?.trim() || session?.controlUrl || DEFAULT_CONTROL_URL;
  return normalizeUrl(candidate);
}

export function loadSession(
  configDir?: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): SessionData | undefined {
  const file = sessionFilePath(configDir, env);
  if (!fs.existsSync(file)) return undefined;
  try {
    const rec = asRecord(JSON.parse(fs.readFileSync(file, "utf8")));
    const controlUrl = asString(rec?.controlUrl);
    const accessToken = asString(rec?.accessToken);
    if (!rec || !controlUrl || !accessToken) return undefined;
    const user = asRecord(rec.user);
    const id = asString(user?.id);
    const computer = asRecord(rec.computer);
    const computerId = asString(computer?.id);
    const name = asString(computer?.name);
    const pairedAt = asString(computer?.pairedAt);
    const target = Option.getOrUndefined(Schema.decodeUnknownOption(ComputerTarget)(computer?.target));
    return {
      controlUrl,
      accessToken,
      tokenType: asString(rec.tokenType) ?? "Bearer",
      clientId: asString(rec.clientId),
      defaultOrg: asString(rec.defaultOrg)?.trim() || asString(user?.org)?.trim() || undefined,
      refreshToken: asString(rec.refreshToken),
      scope: asString(rec.scope),
      expiresAt: asString(rec.expiresAt),
      user: id ? { id, email: asString(user?.email), name: asString(user?.name) } : undefined,
      computer: computerId && name && pairedAt ? { id: computerId, name, pairedAt, target } : undefined,
      pairingProof: Schema.is(pairingProof)(rec.pairingProof) ? rec.pairingProof : undefined,
      gitHosts: Array.isArray(rec.gitHosts) ? rec.gitHosts.filter((host): host is string => typeof host === "string") : undefined,
    };
  } catch {
    return undefined;
  }
}

export function saveSession(
  session: SessionData,
  configDir?: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const dir = configDir ?? resolveConfigDir(env);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, "session.json");
  const temp = path.join(dir, `.session.${process.pid}.${Date.now()}.tmp`);
  const payload = `${JSON.stringify(session, null, 2)}\n`;
  fs.writeFileSync(temp, payload, { encoding: "utf8", mode: 0o600 });
  fs.chmodSync(temp, 0o600);
  fs.renameSync(temp, file);
  fs.chmodSync(file, 0o600);
  return file;
}

export function clearSession(
  configDir?: string,
  env: Readonly<Record<string, string | undefined>> = process.env,
): boolean {
  const file = sessionFilePath(configDir, env);
  if (!fs.existsSync(file)) return false;
  fs.rmSync(file, { force: true });
  return true;
}

export function allowedGitHosts(session: SessionData): ReadonlySet<string> {
  const hosts = new Set<string>();
  const controlHost = hostKeyOf(session.controlUrl);
  if (controlHost !== undefined) {
    hosts.add(controlHost);
    hosts.add(`git.${controlHost.replace(/:\d+$/, "")}`);
  }
  for (const extra of session.gitHosts ?? []) {
    const trimmed = extra.trim().toLowerCase();
    if (trimmed === "") continue;
    try {
      const parsed = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
      const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
      if (host !== "") hosts.add(host);
    } catch {
      // Ignore malformed saved entries instead of allowing a non-host string.
    }
  }
  return hosts;
}
