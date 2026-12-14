import { advertisedCommit, ArtifactsRepoReply, ArtifactsTokenReply, artifactsRepoName, pushId } from "@vc/kit";
import type { ClockShape, OrgId, ProjectId } from "@vc/kit";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import { fetchWithoutRedirect } from "./fetch.platform.ts";
import type { D1DatabaseLike } from "./db.vibe";

export interface PermitWindow {
  readonly limit: number;
  readonly windowMs: number;
}

export type Allowance = "account" | "org" | "person";

export interface Deferral {
  readonly allowance: Allowance;
  readonly until: number;
  readonly waitMs: number;
}

export interface PermitAsk {
  readonly allowance: Allowance;
  readonly key: string;
  readonly windows: ReadonlyArray<PermitWindow>;
}

export interface PermitBucketStore {
  readonly take: (now: number, asks: ReadonlyArray<PermitAsk>) => Promise<Deferral | undefined>;
  readonly hold: (now: number, ask: Omit<PermitAsk, "windows">, waitMs: number) => Promise<Deferral>;
}

export interface RepoRef {
  readonly org: OrgId;
  readonly project: ProjectId;
}

export interface PushedEvent {
  readonly id: string;
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly thread: string;
  readonly ref: string;
  readonly sha: string;
  readonly via: "edge" | "direct";
}

export interface GitEdgeConfig {
  readonly apiUrl: string;
  readonly accountId: string;
  readonly namespace: string;
  readonly token: string;
  readonly pushBodyLimit?: number;
  readonly accountWindows?: ReadonlyArray<PermitWindow>;
  readonly shareWindows?: ReadonlyArray<PermitWindow>;
  readonly permits: PermitBucketStore;
  readonly exportDb?: D1DatabaseLike;
  readonly archiveStorage?: unknown;
  readonly clock: ClockShape;
  readonly waitUntil?: (work: Promise<unknown>) => void;
}

export type GitService = "git-upload-pack" | "git-receive-pack";

export interface GitRoute {
  readonly service: GitService;
  readonly advertise: boolean;
}

export const defaultPushBodyLimit = 1024 * 1024;
export const defaultAccountWindows: ReadonlyArray<PermitWindow> = [{ limit: 1200, windowMs: 5 * 60_000 }];
export const defaultShareWindows: ReadonlyArray<PermitWindow> = [{ limit: 120, windowMs: 5 * 60_000 }];

const cloudflareBlockMs = 5 * 60_000;
const zeroSha = "0".repeat(40);
const decoder = new TextDecoder();
const shallowLine = /^shallow [0-9a-f]{40}$/;
const commandLine = /^([0-9a-f]{40}) ([0-9a-f]{40}) (\S+)$/;
const reportCapabilities: ReadonlySet<string> = new Set(["report-status", "report-status-v2"]);
const edgeTokenTtl = 300;
const edgeTokenMarginMs = 60_000;
const directTokenTtl = 600;
const directTokenLeftMs = 300_000;
const gitServices: ReadonlyArray<GitService> = ["git-upload-pack", "git-receive-pack"];

const spentText: Readonly<Record<Allowance, string>> = {
  account: "Cloudflare's API allowance for this account",
  org: "this org's share of Cloudflare's API allowance",
  person: "your share of Cloudflare's API allowance",
};

export class RestDeferred extends Error {
  readonly deferral: Deferral;
  constructor(deferral: Deferral) {
    super(`${spentText[deferral.allowance]} is spent until ${new Date(deferral.until).toISOString()}; try again then`);
    this.deferral = deferral;
  }
}

export class PushTooLarge extends Error {
  readonly limit: number;
  constructor(limit: number) {
    super(`this push is larger than the ${limit} bytes the git edge accepts; push with a repository token from the repoToken tool instead`);
    this.limit = limit;
  }
}

export class RepoMissing extends Error {
  readonly repo: RepoRef;
  constructor(repo: RepoRef) {
    super(`there is no repository for ${repo.org}/${repo.project}`);
    this.repo = repo;
  }
}

interface GitCommand {
  readonly old: string;
  readonly sha: string;
  readonly ref: string;
}

interface ParsedCommands {
  readonly commands: ReadonlyArray<GitCommand>;
  readonly reported: boolean;
}

interface RepoToken {
  readonly plaintext: string;
  readonly expiresAt: string;
}

const remotesCache = new Map<string, string>();
const edgeTokensCache = new Map<string, RepoToken>();
const directTokensCache = new Map<string, RepoToken>();
const pendingTokens = new Map<string, Promise<RepoToken>>();

/** @throws {never} */
export function gitRouteOf(method: string, url: URL, rest: string): GitRoute | undefined {
  if (method === "GET" && rest === "/info/refs") {
    const asked = url.searchParams.get("service");
    const service = gitServices.find((name) => name === asked);
    return service === undefined ? undefined : { service, advertise: true };
  }
  if (method === "POST") {
    const service = gitServices.find((name) => rest === `/${name}`);
    return service === undefined ? undefined : { service, advertise: false };
  }
  return undefined;
}

/** @throws {never} */
export function isPushRoute(route: GitRoute): boolean {
  return route.service === "git-receive-pack";
}

/** @throws {never} */
export const repoName = artifactsRepoName;

export { pushId };

function threadOf(ref: string): string {
  return ref.replace(/^refs\/heads\//, "");
}

function pushedOf(repo: RepoRef, ref: string, sha: string, via: PushedEvent["via"]): PushedEvent {
  return { id: pushId(repo, ref, sha), org: repo.org, project: repo.project, thread: threadOf(ref), ref, sha, via };
}

function concatBytes(chunks: ReadonlyArray<Uint8Array>): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function parsePktLines(bytes: Uint8Array): { readonly lines: ReadonlyArray<Uint8Array>; readonly flushed: boolean } {
  const lines: Array<Uint8Array> = [];
  let at = 0;
  while (at + 4 <= bytes.byteLength) {
    const size = Number.parseInt(decoder.decode(bytes.subarray(at, at + 4)), 16);
    if (Number.isNaN(size)) return { lines, flushed: false };
    if (size === 0) return { lines, flushed: true };
    if (size < 4 || at + size > bytes.byteLength) return { lines, flushed: false };
    lines.push(bytes.subarray(at + 4, at + size));
    at += size;
  }
  return { lines, flushed: false };
}

function parseCommands(lines: ReadonlyArray<Uint8Array>): ParsedCommands | undefined {
  const commands: Array<GitCommand> = [];
  let reported = false;
  for (const line of lines) {
    const text = decoder.decode(line).replace(/\n$/, "");
    if (commands.length === 0 && shallowLine.test(text)) continue;
    const [command = "", capabilities, ...more] = text.split("\0");
    const parsed = commandLine.exec(command);
    if (parsed === null || more.length > 0 || (capabilities !== undefined && commands.length > 0)) return undefined;
    if (commands.length === 0) reported = (capabilities ?? "").split(" ").some((cap) => reportCapabilities.has(cap));
    commands.push({ old: parsed[1] ?? "", sha: parsed[2] ?? "", ref: parsed[3] ?? "" });
  }
  return { commands, reported };
}

function parseReport(body: Uint8Array): { readonly unpacked: boolean; readonly statuses: ReadonlyArray<string> } {
  const { lines } = parsePktLines(body);
  const sideband = lines.length > 0 && (lines[0]?.[0] ?? 4) <= 3;
  const report = sideband
    ? parsePktLines(concatBytes(lines.filter((line) => line[0] === 1).map((line) => line.subarray(1)))).lines
    : lines;
  const text = report.map((line) => decoder.decode(line).trim());
  return { unpacked: text.includes("unpack ok"), statuses: text.filter((line) => line.startsWith("ok ") || line.startsWith("ng ")) };
}

function refusalOf(read: ParsedCommands | undefined): string | undefined {
  if (read === undefined) {
    return "the git edge reads only shallow lines and plain ref updates before the pack, in its first 64 KiB; push without a push certificate, or with a repository token from the repoToken tool";
  }
  if (read.commands.length > 0 && !read.reported) {
    return "the git edge records a push from git's report of it; ask for report-status or report-status-v2 on the first command, as git push does";
  }
  if (new Set(read.commands.map((c) => c.ref)).size !== read.commands.length) {
    return "this push names a ref more than once; name each ref once";
  }
  return undefined;
}

function artifactsNamespace(config: GitEdgeConfig): string {
  const base = config.apiUrl.replace(/\/+$/, "");
  return `${base}/client/v4/accounts/${encodeURIComponent(config.accountId)}/artifacts/namespaces/${encodeURIComponent(config.namespace)}`;
}

function repoEndpoint(config: GitEdgeConfig, repo: RepoRef): string {
  return `${artifactsNamespace(config)}/repos/${encodeURIComponent(repoName(repo))}`;
}

function forgetRepo(config: GitEdgeConfig, repo: RepoRef) {
  const url = repoEndpoint(config, repo);
  remotesCache.delete(url);
  for (const key of directTokensCache.keys()) if (key.startsWith(`${url} `)) directTokensCache.delete(key);
  edgeTokensCache.delete(`${url} edge:read`);
  edgeTokensCache.delete(`${url} edge:write`);
}

function retryAfterMsOf(response: Response): number {
  const seconds = Number(response.headers.get("retry-after"));
  return Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds) * 1000 : cloudflareBlockMs;
}

async function permittedFetch(config: GitEdgeConfig, org: OrgId, subject: string, url: string, init: RequestInit): Promise<Response> {
  const now = await Effect.runPromise(config.clock.now);
  const accountWindows = config.accountWindows ?? defaultAccountWindows;
  const shareWindows = config.shareWindows ?? defaultShareWindows;
  const asks: ReadonlyArray<PermitAsk> = [
    { allowance: "account", key: "account", windows: accountWindows },
    { allowance: "org", key: `org:${org}`, windows: shareWindows },
    { allowance: "person", key: `person:${subject}`, windows: shareWindows },
  ];
  const deferral = await config.permits.take(now, asks);
  if (deferral !== undefined) throw new RestDeferred(deferral);
  const response = await fetchWithoutRedirect(url, init);
  if (response.status === 429) {
    await response.body?.cancel().catch(() => undefined);
    throw new RestDeferred(await config.permits.hold(now, { allowance: "account", key: "account" }, retryAfterMsOf(response)));
  }
  return response;
}

async function artifactsRequest(config: GitEdgeConfig, repo: RepoRef, subject: string, url: string, init: RequestInit = {}): Promise<unknown> {
  const response = await permittedFetch(config, repo.org, subject, url, {
    ...init,
    headers: { authorization: `Bearer ${config.token}`, "content-type": "application/json" },
  });
  if (response.status === 404) throw new RepoMissing(repo);
  if (!response.ok) throw new Error(`artifacts refused ${init.method ?? "GET"} for ${repoName(repo)}: ${response.status}`);
  return await response.json();
}

async function remoteOf(config: GitEdgeConfig, repo: RepoRef, subject: string): Promise<string> {
  const key = repoEndpoint(config, repo);
  const known = remotesCache.get(key);
  if (known !== undefined) return known;
  const { result } = Schema.decodeUnknownSync(ArtifactsRepoReply)(await artifactsRequest(config, repo, subject, repoEndpoint(config, repo)));
  const remote = new URL(result.remote);
  const api = new URL(config.apiUrl);
  const native = api.hostname === "api.cloudflare.com";
  const validRemote = native ? remote.origin === `https://${config.accountId.toLowerCase()}.artifacts.cloudflare.net`
    : remote.origin === api.origin;
  if (!validRemote || result.name !== repoName(repo) || remote.username !== "" || remote.password !== "" || remote.search !== "" || remote.hash !== "") {
    throw new Error("artifacts returned an invalid repository remote");
  }
  remotesCache.set(key, remote.href);
  return remote.href;
}

async function mintUpstreamToken(config: GitEdgeConfig, repo: RepoRef, subject: string, scope: "read" | "write", ttl: number): Promise<RepoToken> {
  try {
    const reply = await artifactsRequest(config, repo, subject, `${artifactsNamespace(config)}/tokens`, {
      method: "POST",
      body: JSON.stringify({ repo: repoName(repo), scope, ttl }),
    });
    const { result } = Schema.decodeUnknownSync(ArtifactsTokenReply)(reply);
    if (result.scope !== scope || !Number.isFinite(Date.parse(result.expires_at))) {
      throw new Error("artifacts returned an invalid repository token");
    }
    return { plaintext: result.plaintext, expiresAt: result.expires_at };
  } catch (error) {
    if (error instanceof RepoMissing) forgetRepo(config, repo);
    throw error;
  }
}

async function cachedToken(
  cache: Map<string, RepoToken>,
  key: string,
  now: number,
  margin: number,
  mint: () => Promise<RepoToken>,
): Promise<RepoToken> {
  const held = cache.get(key);
  if (held !== undefined && Date.parse(held.expiresAt) - now > margin) return held;
  const pending = pendingTokens.get(key);
  if (pending !== undefined) return pending;
  const task = mint().then((token) => {
    cache.set(key, token);
    return token;
  }).finally(() => pendingTokens.delete(key));
  pendingTokens.set(key, task);
  return task;
}

async function edgeUpstreamOf(config: GitEdgeConfig, repo: RepoRef, subject: string, scope: "read" | "write") {
  const now = await Effect.runPromise(config.clock.now);
  const remote = await remoteOf(config, repo, subject);
  const key = `${repoEndpoint(config, repo)} edge:${scope}`;
  const token = await cachedToken(edgeTokensCache, key, now, edgeTokenMarginMs, () => mintUpstreamToken(config, repo, subject, scope, edgeTokenTtl));
  return { remote, token };
}

export async function mintBuildRepoRead(config: GitEdgeConfig, repo: RepoRef, subject: string) {
  const { remote, token } = await edgeUpstreamOf(config, repo, subject, "read");
  return { remote, token: token.plaintext, expiresAt: token.expiresAt };
}

/** @throws {Error} */
export async function mintDirectRepoToken(config: GitEdgeConfig, repo: RepoRef, holder: string) {
  const now = await Effect.runPromise(config.clock.now);
  const remote = await remoteOf(config, repo, holder);
  const key = `${repoEndpoint(config, repo)} holder:${holder}`;
  const token = await cachedToken(directTokensCache, key, now, directTokenLeftMs, () => mintUpstreamToken(config, repo, holder, "write", directTokenTtl));
  return { remote, token: token.plaintext, expiresAt: token.expiresAt };
}

export async function advertisedShaOf(config: GitEdgeConfig, repo: RepoRef, subject: string, ref: string): Promise<string | undefined> {
  const { remote, token } = await edgeUpstreamOf(config, repo, subject, "read");
  const response = await fetchWithoutRedirect(`${remote}/info/refs?service=git-upload-pack`, {
    headers: { authorization: `Bearer ${token.plaintext}` },
  });
  if (response.status === 401 || response.status === 403 || response.status === 404) forgetRepo(config, repo);
  if (!response.ok) return undefined;
  return advertisedCommit(new Uint8Array(await response.arrayBuffer()), ref);
}

/** @throws {Error} */
export async function confirmDirectPush(
  config: GitEdgeConfig,
  repo: RepoRef,
  subject: string,
  thread: string,
  sha: string,
  deliver: (pushed: PushedEvent) => Promise<unknown>,
): Promise<boolean> {
  const ref = thread.startsWith("refs/") ? thread : `refs/heads/${thread}`;
  const live = await advertisedShaOf(config, repo, subject, ref);
  if (live !== sha) return false;
  await deliver(pushedOf(repo, ref, sha, "direct"));
  return true;
}

/** @throws {Error} */
export async function executePushProxy(
  config: GitEdgeConfig,
  repo: RepoRef,
  subject: string,
  route: GitRoute,
  headers: Headers,
  bodyBytes: Uint8Array,
  deliver: (pushed: PushedEvent) => Promise<unknown>,
  protectMain = false,
  mayWrite?: () => Promise<boolean>,
): Promise<Response> {
  const limit = config.pushBodyLimit ?? defaultPushBodyLimit;
  if (bodyBytes.byteLength > limit) {
    return new Response(`${new PushTooLarge(limit).message}\n`, { status: 413, headers: { "content-type": "text/plain", connection: "close" } });
  }
  const headSlice = bodyBytes.subarray(0, Math.min(bodyBytes.byteLength, 65_536));
  const { lines, flushed } = parsePktLines(headSlice);
  const parsed = flushed ? parseCommands(lines) : undefined;
  const refusal = protectMain && parsed?.commands.some(command => command.ref === "refs/heads/main")
    ? "GitHub owns main. Push and merge on GitHub." : refusalOf(parsed);
  if (refusal !== undefined) {
    return new Response(`${refusal}\n`, { status: 400, headers: { "content-type": "text/plain" } });
  }
  const { remote, token } = await edgeUpstreamOf(config, repo, subject, "write");
  const upstreamHeaders = new Headers({ authorization: `Bearer ${token.plaintext}` });
  for (const name of ["content-type", "accept", "git-protocol", "content-encoding", "user-agent"]) {
    const value = headers.get(name);
    if (value !== null) upstreamHeaders.set(name, value);
  }
  const target = `${remote}/${route.service}`;
  if (mayWrite && !await mayWrite()) return new Response("Source authority changed", { status: 409 });
  const upstream = await fetchWithoutRedirect(target, { method: "POST", headers: upstreamHeaders, body: new Uint8Array(bodyBytes), signal: AbortSignal.timeout(30_000) });
  if (upstream.status === 401 || upstream.status === 403 || upstream.status === 404) forgetRepo(config, repo);
  if (!upstream.ok) return upstream;
  const reportBytes = new Uint8Array(await upstream.arrayBuffer());
  const report = parseReport(reportBytes);
  const commands = parsed?.commands ?? [];
  const deliveryWork = (async () => {
    if (!report.unpacked) return;
    for (let i = 0; i < commands.length; i++) {
      const cmd = commands[i];
      if (cmd !== undefined && cmd.sha !== zeroSha && report.statuses[i] === `ok ${cmd.ref}`) {
        await deliver(pushedOf(repo, cmd.ref, cmd.sha, "edge"));
      }
    }
  })();
  if (config.waitUntil !== undefined) {
    config.waitUntil(deliveryWork);
  }
  await deliveryWork;
  return new Response(reportBytes, { status: upstream.status, headers: upstream.headers });
}

/** @throws {Error} */
export async function executeReadProxy(
  config: GitEdgeConfig,
  repo: RepoRef,
  subject: string,
  route: GitRoute,
  method: string,
  headers: Headers,
  bodyBytes: Uint8Array | undefined,
): Promise<Response> {
  const { remote, token } = await edgeUpstreamOf(config, repo, subject, isPushRoute(route) ? "write" : "read");
  const upstreamHeaders = new Headers({ authorization: `Bearer ${token.plaintext}` });
  for (const name of ["content-type", "accept", "git-protocol", "content-encoding", "user-agent"]) {
    const value = headers.get(name);
    if (value !== null) upstreamHeaders.set(name, value);
  }
  const suffix = route.advertise ? `/info/refs?service=${route.service}` : `/${route.service}`;
  const upstream = await fetchWithoutRedirect(`${remote}${suffix}`, {
    method,
    headers: upstreamHeaders,
    ...(bodyBytes !== undefined && !route.advertise ? { body: new Uint8Array(bodyBytes) } : {}),
  });
  if (upstream.status === 401 || upstream.status === 403 || upstream.status === 404) forgetRepo(config, repo);
  return upstream;
}

/** @throws {never} */
export function cloneWebResponse(response: Response): Response {
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key] = value;
  });
  return new Response(response.body, { status: response.status, headers });
}

const GatewayGrant = Schema.Struct({
  org: Schema.String, project: Schema.String, epoch: Schema.String, tenure: Schema.String,
  authorization: Schema.String, cookie: Schema.String, expires: Schema.Number,
});

export type GatewayGrant = typeof GatewayGrant.Type;

async function gatewayKey(secret: string) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("slop-git-gateway-v1:" + secret));
  return crypto.subtle.importKey("raw", bytes, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealGatewayGrant(config: GitEdgeConfig, grant: GatewayGrant) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await gatewayKey(config.token), new TextEncoder().encode(JSON.stringify(grant))));
  return "slopgit." + btoa(String.fromCharCode(...iv, ...encrypted)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export async function openGatewayGrant(config: GitEdgeConfig, token: string) {
  if (!token.startsWith("slopgit.")) return undefined;
  try {
    const raw = Uint8Array.from(atob(token.slice(8).replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: raw.slice(0, 12) }, await gatewayKey(config.token), raw.slice(12));
    const grant = Schema.decodeUnknownSync(Schema.fromJsonString(GatewayGrant))(new TextDecoder().decode(plain));
    return grant.expires > await Effect.runPromise(config.clock.now) ? grant : undefined;
  } catch {
    return undefined;
  }
}
