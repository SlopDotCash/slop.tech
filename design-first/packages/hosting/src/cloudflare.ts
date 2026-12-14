// spec/hosting/index.md, "Story: Publish and go back"; spec/billing/index.md, "Staff see what each app address keeps and what that costs a month, and are told what hosting cost is not measured"; spec/hosting/domains.md, "Story: Use a domain I own"
import { Schema } from "effect";
import type { Plan } from "../gen/billing__prices.ts";

const planNamed = { Free: "Free", P20: "P20", Builder: "Builder", P100: "P100", P200: "P200" } as const satisfies { readonly [P in Plan]: P };
export const PlanSchema = Schema.Literals(Object.values(planNamed));

export interface RoomsDatabase {
  readonly exec: (sql: string) => Promise<unknown>;
  readonly prepare: (sql: string) => { readonly bind: () => { readonly all: () => Promise<{ readonly results: ReadonlyArray<Record<string, unknown>> }> } };
}

export async function makeAppRooms(db: RoomsDatabase): Promise<void> {
  await db.exec("CREATE TABLE IF NOT EXISTS app_rooms (app TEXT NOT NULL, part TEXT NOT NULL, bytes INTEGER NOT NULL, kept INTEGER NOT NULL DEFAULT 0, at INTEGER NOT NULL, PRIMARY KEY (app, part))");
  const keepsKept = async () => (await db.prepare("PRAGMA table_info(app_rooms)").bind().all()).results.some((column) => column.name === "kept");
  if (await keepsKept()) return;
  await db.exec("ALTER TABLE app_rooms ADD COLUMN kept INTEGER NOT NULL DEFAULT 0").catch(async (failed: unknown) => {
    if (!(await keepsKept())) throw failed;
  });
}

export interface CloudflareConfig {
  readonly apiUrl: string;
  readonly accountId: string;
  readonly zoneId: string;
  readonly dispatchNamespace: string;
  readonly token: string;
  readonly routes: string;
  readonly namespace?: string;
}

export interface WorkerModule {
  readonly name: string;
  readonly content: string | Uint8Array;
  readonly contentType?: string;
}

export interface StaticAsset {
  readonly path: string;
  readonly content: string | Uint8Array;
  readonly contentType: string;
}

export interface DurableObjectMigration {
  readonly old_tag?: string;
  readonly new_tag: string;
  readonly new_sqlite_classes?: readonly string[];
  readonly new_classes?: readonly string[];
  readonly deleted_classes?: readonly string[];
  readonly renamed_classes?: readonly { readonly from: string; readonly to: string }[];
}

export interface WorkerUploadInput {
  readonly scriptName: string;
  readonly mainModule: string;
  readonly modules: readonly WorkerModule[];
  readonly compatibilityDate?: string;
  readonly compatibilityFlags?: readonly string[];
  readonly bindings?: readonly Record<string, unknown>[];
  readonly migrations?: DurableObjectMigration;
  readonly assets?: readonly StaticAsset[];
  readonly tags?: readonly string[];
  readonly message?: string;
}

export interface WorkerUploadResult {
  readonly scriptName: string;
  readonly etag: string;
  readonly versionId?: string;
  readonly migrationTag?: string;
  readonly hasAssets: boolean;
}

export interface CustomHostnameResult {
  readonly id: string;
  readonly hostname: string;
  readonly status: string;
  readonly sslStatus: string;
  readonly active: boolean;
}

export type AddedHostname =
  | { readonly kind: "added"; readonly hostname: CustomHostnameResult }
  | { readonly kind: "refused"; readonly why: string };

export class CloudflareRefusal extends Error {}

function refuses(status: number): boolean {
  return status >= 400 && status < 500 && status !== 408 && status !== 409 && status !== 429;
}

interface CfHostname {
  readonly id: string;
  readonly hostname: string;
  readonly status: string;
  readonly ssl?: { readonly status?: string };
}

function hostnameOf(found: CfHostname): CustomHostnameResult {
  return {
    id: found.id,
    hostname: found.hostname,
    status: found.status,
    sslStatus: found.ssl?.status ?? "pending_validation",
    active: found.status === "active",
  };
}

export interface AppScripts {
  readonly preview: string;
  readonly published: string;
}

export async function appScripts(app: string): Promise<AppScripts> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(app)));
  let id = "";
  for (const byte of digest.slice(0, 16)) id += byte.toString(16).padStart(2, "0");
  return { preview: `app-${id}-preview`, published: `app-${id}-published` };
}

interface CfEnvelope<T> {
  readonly success: boolean;
  readonly errors?: readonly { readonly code?: number; readonly message?: string }[];
  readonly result: T;
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function toBytes(content: string | Uint8Array): Uint8Array {
  return typeof content === "string" ? new TextEncoder().encode(content) : content;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function assetHashHex(bytes: Uint8Array): Promise<string> {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const digest = await crypto.subtle.digest("SHA-256", copy);
  const view = new Uint8Array(digest);
  let hex = "";
  for (const b of view) hex += b.toString(16).padStart(2, "0");
  return hex.slice(0, 32);
}

function cfHeaders(config: CloudflareConfig, extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return {
    authorization: `Bearer ${config.token}`,
    ...(config.namespace !== undefined && config.namespace !== "" ? { "x-vibestack-namespace": config.namespace } : {}),
    ...extra,
  };
}

async function parseEnvelope<T>(response: Response, label: string): Promise<T> {
  const body = (await response.json()) as CfEnvelope<T>;
  if (response.ok && body.success) return body.result;
  const detail = body.errors?.map((e) => e.message ?? String(e.code ?? "")).join("; ") ?? response.statusText;
  const message = `cloudflare ${label} failed (${response.status}): ${detail}`;
  throw refuses(response.status) ? new CloudflareRefusal(message) : new Error(message);
}

function scriptBaseUrl(config: CloudflareConfig, scriptName: string): string {
  return `${trimSlash(config.apiUrl)}/client/v4/accounts/${encodeURIComponent(config.accountId)}/workers/dispatch/namespaces/${encodeURIComponent(config.dispatchNamespace)}/scripts/${encodeURIComponent(scriptName)}`;
}

export async function ensureDispatchNamespace(config: CloudflareConfig): Promise<void> {
  const url = `${trimSlash(config.apiUrl)}/client/v4/accounts/${encodeURIComponent(config.accountId)}/workers/dispatch/namespaces`;
  const response = await fetch(url, {
    method: "POST",
    headers: cfHeaders(config, { "content-type": "application/json" }),
    body: JSON.stringify({ name: config.dispatchNamespace }),
  });
  if (response.status === 409 || response.ok) return;
  await parseEnvelope<unknown>(response, "ensure dispatch namespace");
}

export async function uploadStaticAssets(
  config: CloudflareConfig,
  scriptName: string,
  assets: readonly StaticAsset[],
): Promise<string> {
  const manifest: Record<string, { readonly hash: string; readonly size: number }> = {};
  const byHash = new Map<string, { readonly bytes: Uint8Array; readonly contentType: string }>();
  for (const asset of assets) {
    const bytes = toBytes(asset.content);
    const hash = await assetHashHex(bytes);
    const normalizedPath = asset.path.startsWith("/") ? asset.path : `/${asset.path}`;
    manifest[normalizedPath] = { hash, size: bytes.byteLength };
    byHash.set(hash, { bytes, contentType: asset.contentType });
  }
  const sessionUrl = `${scriptBaseUrl(config, scriptName)}/assets-upload-session`;
  const sessionRes = await fetch(sessionUrl, {
    method: "POST",
    headers: cfHeaders(config, { "content-type": "application/json" }),
    body: JSON.stringify({ manifest }),
  });
  const session = await parseEnvelope<{ readonly jwt: string; readonly buckets?: readonly (readonly string[])[] }>(
    sessionRes,
    "assets upload session",
  );
  const buckets = session.buckets ?? [];
  if (buckets.length === 0) return session.jwt;
  let completionJwt = session.jwt;
  const uploadUrl = `${trimSlash(config.apiUrl)}/client/v4/accounts/${encodeURIComponent(config.accountId)}/workers/assets/upload?base64=true`;
  for (const bucket of buckets) {
    const form = new FormData();
    for (const hash of bucket) {
      const entry = byHash.get(hash);
      if (entry === undefined) continue;
      form.append(hash, new File([toBase64(entry.bytes)], hash, { type: entry.contentType || "application/octet-stream" }));
    }
    const uploadRes = await fetch(uploadUrl, {
      method: "POST",
      headers: {
        authorization: `Bearer ${session.jwt}`,
        ...(config.namespace !== undefined && config.namespace !== "" ? { "x-vibestack-namespace": config.namespace } : {}),
      },
      body: form,
    });
    const uploaded = await parseEnvelope<{ readonly jwt?: string | null }>(uploadRes, "assets upload bucket");
    if (typeof uploaded.jwt === "string" && uploaded.jwt !== "") completionJwt = uploaded.jwt;
  }
  return completionJwt;
}

export async function uploadDispatchWorker(
  config: CloudflareConfig,
  input: WorkerUploadInput,
): Promise<WorkerUploadResult> {
  await ensureDispatchNamespace(config);
  const assets = input.assets ?? [];
  const completionJwt = assets.length > 0 ? await uploadStaticAssets(config, input.scriptName, assets) : undefined;
  const baseBindings = [...(input.bindings ?? [])];
  if (completionJwt !== undefined && !baseBindings.some((b) => b.type === "assets")) {
    baseBindings.push({ type: "assets", name: "ASSETS" });
  }
  const metadata: Record<string, unknown> = {
    main_module: input.mainModule,
    compatibility_date: input.compatibilityDate ?? "2026-01-01",
    ...(input.compatibilityFlags !== undefined ? { compatibility_flags: [...input.compatibilityFlags] } : {}),
    bindings: baseBindings,
    ...(input.migrations !== undefined ? { migrations: input.migrations } : {}),
    ...(input.tags !== undefined ? { tags: [...input.tags] } : {}),
    ...(input.message !== undefined ? { message: input.message } : {}),
    ...(completionJwt !== undefined
      ? { assets: { jwt: completionJwt, config: { not_found_handling: "single-page-application" } } }
      : {}),
  };
  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  for (const mod of input.modules) {
    const bytes = toBytes(mod.content);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    form.append(mod.name, new File([copy], mod.name, { type: mod.contentType ?? "application/javascript+module" }));
  }
  const response = await fetch(scriptBaseUrl(config, input.scriptName), {
    method: "PUT",
    headers: cfHeaders(config),
    body: form,
  });
  const result = await parseEnvelope<{
    readonly id: string;
    readonly etag: string;
    readonly has_assets?: boolean;
    readonly migration_tag?: string;
  }>(response, "upload worker");
  const versionsRes = await fetch(`${scriptBaseUrl(config, input.scriptName)}/versions`, {
    method: "GET",
    headers: cfHeaders(config),
  });
  let versionId: string | undefined;
  if (versionsRes.ok) {
    const listed = (await versionsRes.json()) as CfEnvelope<{ readonly items?: readonly { readonly id: string }[] }>;
    versionId = listed.result?.items?.[0]?.id;
  }
  return {
    scriptName: result.id,
    etag: result.etag,
    ...(versionId !== undefined ? { versionId } : {}),
    ...(result.migration_tag !== undefined ? { migrationTag: result.migration_tag } : {}),
    hasAssets: result.has_assets === true,
  };
}

export async function deleteDispatchWorker(config: CloudflareConfig, scriptName: string): Promise<boolean> {
  const response = await fetch(scriptBaseUrl(config, scriptName), {
    method: "DELETE",
    headers: cfHeaders(config),
  });
  if (response.status === 404) return false;
  await parseEnvelope<unknown>(response, "delete worker");
  return true;
}

export async function createCustomHostname(
  config: CloudflareConfig,
  hostname: string,
): Promise<AddedHostname> {
  const url = `${trimSlash(config.apiUrl)}/client/v4/zones/${encodeURIComponent(config.zoneId)}/custom_hostnames`;
  const response = await fetch(url, {
    method: "POST",
    headers: cfHeaders(config, { "content-type": "application/json" }),
    body: JSON.stringify({
      hostname,
      ssl: { method: "http", type: "dv" },
    }),
  });
  try {
    return { kind: "added", hostname: hostnameOf(await parseEnvelope<CfHostname>(response, "create custom hostname")) };
  } catch (cause) {
    if (cause instanceof CloudflareRefusal) return { kind: "refused", why: cause.message };
    throw cause;
  }
}

export async function checkCustomHostname(
  config: CloudflareConfig,
  hostname: string,
): Promise<CustomHostnameResult | undefined> {
  const url = `${trimSlash(config.apiUrl)}/client/v4/zones/${encodeURIComponent(config.zoneId)}/custom_hostnames?hostname=${encodeURIComponent(hostname)}`;
  const response = await fetch(url, {
    method: "GET",
    headers: cfHeaders(config),
  });
  const items = await parseEnvelope<readonly CfHostname[]>(response, "check custom hostname");
  const found = items.find((item) => item.hostname === hostname);
  return found === undefined ? undefined : hostnameOf(found);
}

export async function deleteCustomHostname(config: CloudflareConfig, hostnameId: string): Promise<boolean> {
  const url = `${trimSlash(config.apiUrl)}/client/v4/zones/${encodeURIComponent(config.zoneId)}/custom_hostnames/${encodeURIComponent(hostnameId)}`;
  const response = await fetch(url, {
    method: "DELETE",
    headers: cfHeaders(config),
  });
  if (response.status === 404) return false;
  await parseEnvelope<unknown>(response, "delete custom hostname");
  return true;
}

const cnameType = 5;
const nxDomain = 3;
const dnsAnswer = Schema.Struct({
  Status: Schema.Literals([0, nxDomain]),
  TC: Schema.optionalKey(Schema.Literal(false)),
  Question: Schema.Tuple([Schema.Struct({ name: Schema.NonEmptyString, type: Schema.Literal(cnameType) })]),
  Answer: Schema.optionalKey(Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, type: Schema.Int, data: Schema.NonEmptyString }))),
});

function withoutDot(name: string): string {
  return name.toLowerCase().replace(/\.$/, "");
}

export async function cnameOf(dnsUrl: string, hostname: string, namespace?: string): Promise<string> {
  const url = `${trimSlash(dnsUrl)}/dns-query?name=${encodeURIComponent(hostname)}&type=CNAME`;
  const response = await fetch(url, {
    headers: { accept: "application/dns-json", ...(namespace !== undefined && namespace !== "" ? { "x-vibestack-namespace": namespace } : {}) },
  });
  if (!response.ok) throw new Error(`dns lookup of ${hostname} failed (${response.status})`);
  const answer = Schema.decodeUnknownSync(dnsAnswer)(await response.json());
  const name = withoutDot(hostname);
  if (withoutDot(answer.Question[0].name) !== name) throw new Error(`dns response did not match ${hostname}`);
  if (answer.Status === nxDomain || !answer.Answer?.length) return "";
  const found = answer.Answer.find((record) => record.type === cnameType && withoutDot(record.name) === name);
  if (!found || !/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*\.?$/i.test(found.data)) throw new Error(`invalid CNAME response for ${hostname}`);
  return withoutDot(found.data);
}

function routeUrl(config: CloudflareConfig, key: string): string {
  return `${trimSlash(config.apiUrl)}/client/v4/accounts/${encodeURIComponent(config.accountId)}/storage/kv/namespaces/${encodeURIComponent(config.routes)}/values/${encodeURIComponent(key)}`;
}

export async function putRoute(config: CloudflareConfig, key: string, record: unknown): Promise<void> {
  const response = await fetch(routeUrl(config, key), {
    method: "PUT",
    headers: cfHeaders(config, { "content-type": "application/json" }),
    body: JSON.stringify(record),
  });
  await parseEnvelope<unknown>(response, "put route");
}

export async function readRoute(config: CloudflareConfig, key: string): Promise<unknown> {
  const response = await fetch(routeUrl(config, key), {
    method: "GET",
    headers: cfHeaders(config),
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`cloudflare read route failed (${response.status})`);
  return JSON.parse(await response.text()) as unknown;
}

export async function deleteRoute(config: CloudflareConfig, key: string): Promise<void> {
  const response = await fetch(routeUrl(config, key), {
    method: "DELETE",
    headers: cfHeaders(config),
  });
  if (response.status === 404) return;
  await parseEnvelope<unknown>(response, "delete route");
}
