// spec/hosting/index.md, "Story: Preview every change"; spec/hosting/index.md, "Story: Ship to production safely"; spec/hosting/index.md, "Story: Keep secrets in their environment"; spec/hosting/index.md, "Story: Use my own domain"; spec/hosting/index.md, "Story: Watch logs, requests, errors and cost"
import { fetchWithoutRedirect } from "@vc/kit";
import { Schema } from "effect";

export interface CloudflareConfig {
  readonly apiUrl: string;
  readonly accountId: string;
  readonly zoneId: string;
  readonly dispatchNamespace: string;
  readonly token: string;
  readonly namespace?: string;
}

export interface PreviewInvocation {
  readonly path: string;
  readonly sha: string;
  readonly status: number;
  readonly signal: AbortSignal;
}

export type DispatchConfig = Omit<CloudflareConfig, "zoneId"> & {
  readonly r2ApiUrl?: string;
  readonly storageToken?: string;
  readonly connections?: string;
  readonly signingKey?: string;
  readonly invoke?: (script: string, headers: Record<string, string>, preview?: PreviewInvocation) => Promise<number>;
};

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
  readonly runWorkerFirst?: boolean;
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

const CustomHostnameRecord = Schema.Struct({
  id: Schema.NonEmptyString,
  hostname: Schema.NonEmptyString,
  status: Schema.optional(Schema.String),
  ssl: Schema.optional(Schema.NullOr(Schema.Struct({ status: Schema.optional(Schema.String) }))),
});

function customHostnameResult(record: typeof CustomHostnameRecord.Type): CustomHostnameResult {
  const { id, hostname, status = "pending" } = record;
  const sslStatus = record.ssl?.status ?? "pending_validation";
  return { id, hostname, status, sslStatus, active: status === "active" && sslStatus === "active" };
}

export interface HyperdriveResult {
  readonly id: string;
  readonly name: string;
}

export interface CloudflareObservabilityResult {
  readonly requests: number;
  readonly errors: number;
  readonly logEvents: number;
  readonly logBytes: number;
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
  const parts: string[] = [];
  const chunk = 3 * 8192;
  for (let offset = 0; offset < bytes.length; offset += chunk) {
    parts.push(btoa(String.fromCharCode(...bytes.subarray(offset, offset + chunk))));
  }
  return parts.join("");
}

export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes));
  return Schema.encodeSync(Schema.Uint8ArrayFromHex)(new Uint8Array(digest));
}

export async function signApplicationInput(secret: string, input: readonly unknown[]): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const proof = await crypto.subtle.sign("HMAC", key, encoder.encode(JSON.stringify(["slop.tech/app/v1", ...input])));
  return Schema.encodeSync(Schema.Uint8ArrayFromHex)(new Uint8Array(proof));
}

function cfHeaders(config: DispatchConfig, extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return {
    authorization: `Bearer ${config.token}`,
    ...(config.namespace !== undefined && config.namespace !== "" ? { "x-vibestack-namespace": config.namespace } : {}),
    ...extra,
  };
}

async function parseEnvelope<T>(response: Response, label: string): Promise<T> {
  const body = (await response.json()) as CfEnvelope<T>;
  if (!response.ok || !body.success) {
    const detail = body.errors?.map((e) => e.message ?? String(e.code ?? "")).join("; ") ?? response.statusText;
    throw new Error(`cloudflare ${label} failed (${response.status}): ${detail}`);
  }
  return body.result;
}

function scriptBaseUrl(config: DispatchConfig, scriptName: string): string {
  return `${trimSlash(config.apiUrl)}/client/v4/accounts/${encodeURIComponent(config.accountId)}/workers/dispatch/namespaces/${encodeURIComponent(config.dispatchNamespace)}/scripts/${encodeURIComponent(scriptName)}`;
}

export class AppStorageUnavailable extends Error {}

export function appStorageToken(config: DispatchConfig) {
  const token = config.storageToken?.trim();
  return token && token !== config.token.trim() ? token : undefined;
}

async function storageRequest(config: DispatchConfig, url: string, init: Pick<RequestInit, "method" | "body" | "signal"> = {}) {
  const token = appStorageToken(config);
  if (!token) throw new AppStorageUnavailable();
  const headers = cfHeaders({ ...config, token }, init.body ? { "content-type": "application/json" } : {});
  const response = await fetchWithoutRedirect(url, { ...init, headers });
  if (response.status === 401 || response.status === 403) throw new AppStorageUnavailable();
  return response;
}

const TenantDatabase = Schema.Struct({
  uuid: Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9_-]{16,64}$/)),
  name: Schema.NonEmptyString,
});

function databases(config: DispatchConfig) {
  return `${trimSlash(config.apiUrl)}/client/v4/accounts/${encodeURIComponent(config.accountId)}/d1/database`;
}

async function findDatabase(config: DispatchConfig, name: string, signal?: AbortSignal) {
  const response = await storageRequest(config, `${databases(config)}?name=${encodeURIComponent(name)}`, { signal });
  const rows = Schema.decodeUnknownSync(Schema.Array(TenantDatabase))(await parseEnvelope<unknown>(response, "list app databases"));
  return rows.find((row) => row.name === name);
}

export async function provisionAppDatabase(config: DispatchConfig, name: string, signal: AbortSignal, expected?: string | null): Promise<string> {
  const existing = await findDatabase(config, name, signal);
  if (expected && existing?.uuid !== expected) throw new Error("Application database changed");
  if (existing) return existing.uuid;
  const response = await storageRequest(config, databases(config), { method: "POST", body: JSON.stringify({ name }), signal });
  if (response.status === 400 || response.status === 409) {
    const concurrent = await findDatabase(config, name, signal);
    if (concurrent) return concurrent.uuid;
  }
  const created = Schema.decodeUnknownSync(TenantDatabase)(await parseEnvelope<unknown>(response, "create app database"));
  if (created.name !== name) throw new Error("Unexpected application database");
  return created.uuid;
}

export async function retireAppDatabase(config: DispatchConfig, name: string, id: string | null): Promise<void> {
  const current = await findDatabase(config, name);
  if (!current) return;
  if (id !== null && id !== current.uuid) throw new Error("Database identity changed");
  const response = await storageRequest(config, `${databases(config)}/${current.uuid}`, { method: "DELETE" });
  if (response.status !== 404) await parseEnvelope<unknown>(response, "delete app database");
}

export async function appBookmark(config: DispatchConfig, database: string): Promise<string> {
  const response = await storageRequest(config, `${databases(config)}/${encodeURIComponent(database)}/time_travel/bookmark`);
  const record = await parseEnvelope<unknown>(response, "record recovery point");
  return Schema.decodeUnknownSync(Schema.Struct({ bookmark: Schema.NonEmptyString }))(record).bookmark;
}

const TenantBucket = Schema.Struct({ name: Schema.NonEmptyString, creation_date: Schema.NonEmptyString });
const ObjectKeys = Schema.Array(Schema.Struct({ key: Schema.NonEmptyString }));

function buckets(config: DispatchConfig) {
  return `${trimSlash(config.r2ApiUrl ?? config.apiUrl)}/client/v4/accounts/${encodeURIComponent(config.accountId)}/r2/buckets`;
}

async function findBucket(config: DispatchConfig, name: string, signal?: AbortSignal) {
  const response = await storageRequest(config, `${buckets(config)}/${encodeURIComponent(name)}`, { signal });
  if (response.status === 404) return;
  const row = Schema.decodeUnknownSync(TenantBucket)(await parseEnvelope<unknown>(response, "read app storage"));
  if (row.name !== name) throw new Error("Unexpected bucket");
  return row.creation_date;
}

export async function provisionAppBucket(config: DispatchConfig, name: string, signal: AbortSignal, expected?: string | null): Promise<string> {
  const existing = await findBucket(config, name, signal);
  if (expected && existing !== expected) throw new Error("Application storage changed");
  if (existing) return existing;
  const response = await storageRequest(config, buckets(config), { method: "POST", body: JSON.stringify({ name }), signal });
  if (response.status === 409) {
    const concurrent = await findBucket(config, name, signal);
    if (concurrent) return concurrent;
  }
  const created = Schema.decodeUnknownSync(TenantBucket)(await parseEnvelope<unknown>(response, "create app storage"));
  if (created.name !== name) throw new Error("Unexpected bucket");
  return created.creation_date;
}

export async function retireAppBucket(config: DispatchConfig, name: string, created: string | null): Promise<boolean> {
  const current = await findBucket(config, name);
  if (!current) return true;
  if (created !== null && current !== created) throw new Error("Bucket identity changed");
  const url = `${buckets(config)}/${encodeURIComponent(name)}`;
  const list = await storageRequest(config, `${url}/objects?per_page=8`);
  const objects = Schema.decodeUnknownSync(ObjectKeys)(await parseEnvelope<unknown>(list, "list app files"));
  if (created === null && objects.length) throw new Error("Unconfirmed bucket contains files");
  for (const { key } of objects.slice(0, 8)) {
    const encoded = encodeURIComponent(key);
    if (encoded === "." || encoded === "..") throw new Error("Unexpected object key");
    const response = await storageRequest(config, `${url}/objects/${encoded}`, { method: "DELETE" });
    if (!response.ok && response.status !== 404) throw new Error("Could not purge application file");
  }
  if (objects.length) return false;
  const response = await storageRequest(config, url, { method: "DELETE" });
  if (!response.ok && response.status !== 404) throw new Error("Could not purge application storage");
  return !(await findBucket(config, name));
}

export async function ensureDispatchNamespace(config: DispatchConfig): Promise<void> {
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
  config: DispatchConfig,
  scriptName: string,
  assets: readonly StaticAsset[],
  signal?: AbortSignal,
): Promise<string> {
  const manifest: Record<string, { readonly hash: string; readonly size: number }> = {};
  const byHash = new Map<string, { readonly bytes: Uint8Array; readonly contentType: string }>();
  for (const asset of assets) {
    const bytes = toBytes(asset.content);
    const mime = toBytes(asset.contentType);
    const identity = new Uint8Array(mime.byteLength + 1 + bytes.byteLength);
    identity.set(mime);
    identity.set(bytes, mime.byteLength + 1);
    const hash = (await sha256Hex(identity)).slice(0, 32);
    const normalizedPath = asset.path.startsWith("/") ? asset.path : `/${asset.path}`;
    manifest[normalizedPath] = { hash, size: bytes.byteLength };
    byHash.set(hash, { bytes, contentType: asset.contentType });
  }
  const sessionUrl = `${scriptBaseUrl(config, scriptName)}/assets-upload-session`;
  const sessionRes = await fetch(sessionUrl, {
    signal,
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
      signal,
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
  config: DispatchConfig,
  input: WorkerUploadInput,
  signal?: AbortSignal,
): Promise<WorkerUploadResult> {
  const assets = input.assets ?? [];
  const completionJwt = assets.length > 0 ? await uploadStaticAssets(config, input.scriptName, assets, signal) : undefined;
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
      ? { assets: { jwt: completionJwt, config: {
          not_found_handling: "single-page-application",
          ...(input.runWorkerFirst === true ? { run_worker_first: true } : {}),
        } } }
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
    signal,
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
    signal,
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

export async function deleteDispatchWorker(config: DispatchConfig, scriptName: string): Promise<boolean> {
  const response = await fetch(scriptBaseUrl(config, scriptName), {
    method: "DELETE",
    redirect: "manual",
    headers: cfHeaders(config),
  });
  if (response.status === 404) return false;
  await parseEnvelope<unknown>(response, "delete worker");
  return true;
}

async function readDispatchWorker(config: DispatchConfig, scriptName: string) {
  const response = await fetch(scriptBaseUrl(config, scriptName), { headers: cfHeaders(config), redirect: "manual" });
  if (response.status === 404) {
    const missing = Schema.is(Schema.Struct({
      success: Schema.Literal(false),
      errors: Schema.Tuple([Schema.Struct({ code: Schema.Literal(10007) })]),
    }));
    return missing(await response.json().catch(() => undefined)) ? "missing" as const : "refused" as const;
  }
  if (response.status === 401 || response.status === 403 || response.status === 409) {
    await response.body?.cancel().catch(() => undefined);
    return "refused" as const;
  }
  const result = await parseEnvelope<unknown>(response, "inspect worker");
  return Schema.decodeUnknownSync(Schema.Struct({
    script: Schema.Struct({
      id: Schema.optional(Schema.String),
      etag: Schema.NonEmptyString,
      tags: Schema.optional(Schema.Array(Schema.String)),
    }),
  }))(result).script;
}

export async function inspectDispatchWorker(config: DispatchConfig, scriptName: string) {
  const worker = await readDispatchWorker(config, scriptName);
  if (worker === "refused") throw new Error("Cloudflare refused Worker inspection");
  return worker === "missing" ? undefined : worker;
}

type WorkerIdentity = Pick<WorkerUploadResult, "scriptName" | "etag">;

async function matchDispatchWorker(config: DispatchConfig, artifact: WorkerIdentity) {
  const worker = await readDispatchWorker(config, artifact.scriptName);
  if (worker === "missing") return "missing";
  return worker !== "refused" && worker.etag === artifact.etag ? "matched" : "refused";
}

export async function verifyDispatchWorker(config: DispatchConfig, artifact: WorkerIdentity): Promise<boolean> {
  return await matchDispatchWorker(config, artifact) === "matched";
}

export async function verifyUploadedWorker(config: DispatchConfig, artifact: WorkerIdentity): Promise<boolean> {
  const result = await matchDispatchWorker(config, artifact);
  if (result === "missing") throw new Error("Uploaded Worker is not visible yet");
  return result === "matched";
}

export async function rollbackDispatchWorker(
  config: CloudflareConfig,
  scriptName: string,
  targetVersionNumber: number,
): Promise<{ readonly deploymentId: string; readonly versionId: string }> {
  const versionsRes = await fetch(`${scriptBaseUrl(config, scriptName)}/versions`, {
    method: "GET",
    headers: cfHeaders(config),
  });
  const versions = await parseEnvelope<{ readonly items: readonly { readonly id: string; readonly number: number }[] }>(
    versionsRes,
    "list versions",
  );
  const chosen = versions.items.find((v) => v.number === targetVersionNumber);
  if (chosen === undefined) {
    throw new Error(`cloudflare rollback: no version found for ${scriptName}`);
  }
  const depRes = await fetch(`${scriptBaseUrl(config, scriptName)}/deployments`, {
    method: "POST",
    headers: cfHeaders(config, { "content-type": "application/json" }),
    body: JSON.stringify({
      strategy: "percentage",
      versions: [{ version_id: chosen.id, percentage: 100 }],
      annotations: { "workers/message": `rollback to version ${targetVersionNumber}` },
    }),
  });
  const dep = await parseEnvelope<{ readonly id: string }>(depRes, "create rollback deployment");
  return { deploymentId: dep.id, versionId: chosen.id };
}

export async function putWorkerSecret(
  config: CloudflareConfig,
  scriptName: string,
  name: string,
  value: string,
): Promise<void> {
  const response = await fetch(`${scriptBaseUrl(config, scriptName)}/secrets`, {
    method: "PUT",
    headers: cfHeaders(config, { "content-type": "application/json" }),
    body: JSON.stringify({ name, text: value, type: "secret_text" }),
  });
  await parseEnvelope<unknown>(response, "put worker secret");
}

export async function deleteWorkerSecret(
  config: CloudflareConfig,
  scriptName: string,
  name: string,
): Promise<boolean> {
  const response = await fetch(`${scriptBaseUrl(config, scriptName)}/secrets/${encodeURIComponent(name)}`, {
    method: "DELETE",
    headers: cfHeaders(config),
  });
  if (response.status === 404) return false;
  await parseEnvelope<unknown>(response, "delete worker secret");
  return true;
}

export async function createCustomHostname(
  config: CloudflareConfig,
  hostname: string,
  appKey?: string,
): Promise<CustomHostnameResult> {
  const url = `${trimSlash(config.apiUrl)}/client/v4/zones/${encodeURIComponent(config.zoneId)}/custom_hostnames`;
  const requested = hostname.toLowerCase();
  const response = await fetch(url, {
    method: "POST",
    headers: cfHeaders(config, { "content-type": "application/json" }),
    body: JSON.stringify({
      hostname: requested,
      ssl: { method: "http", type: "dv" },
      ...(appKey ? { custom_metadata: { app: appKey } } : {}),
    }),
  });
  const result = Schema.decodeUnknownSync(CustomHostnameRecord)(
    await parseEnvelope<unknown>(response, "create custom hostname"),
  );
  if (result.hostname.toLowerCase() !== requested) throw new Error("Cloudflare created a different custom hostname");
  return customHostnameResult(result);
}

const CustomHostnamePage = Schema.Struct({
  success: Schema.Literal(true),
  result: Schema.Array(CustomHostnameRecord),
  result_info: Schema.Struct({
    page: Schema.Int,
    per_page: Schema.Int,
    count: Schema.Int,
    total_count: Schema.optional(Schema.Int),
  }),
});

export async function listCustomHostnameIds(config: CloudflareConfig): Promise<readonly string[]> {
  const url = `${trimSlash(config.apiUrl)}/client/v4/zones/${encodeURIComponent(config.zoneId)}/custom_hostnames`;
  const ids = new Set<string>();
  const pageSize = 50;
  for (let page = 1; ; page++) {
    const response = await fetch(`${url}?page=${page}&per_page=${pageSize}`, { headers: cfHeaders(config), redirect: "manual" });
    if (!response.ok) throw new Error("Cloudflare hostname usage unavailable");
    const { result, result_info: info } = Schema.decodeUnknownSync(CustomHostnamePage)(await response.json());
    if (info.page !== page || info.per_page !== pageSize || info.count !== result.length || result.length > pageSize) {
      throw new Error("Invalid Cloudflare hostname page");
    }
    for (const item of result) ids.add(item.id);
    if (ids.size !== (page - 1) * pageSize + result.length) throw new Error("Cloudflare hostname usage changed");
    if (ids.size >= 100 || info.total_count === ids.size) return [...ids];
    if (result.length < pageSize) {
      if (info.total_count !== undefined) throw new Error("Incomplete Cloudflare hostname list");
      return [...ids];
    }
  }
}

export async function checkCustomHostname(
  config: CloudflareConfig,
  hostname: string,
): Promise<CustomHostnameResult | undefined> {
  const requested = hostname.toLowerCase();
  const url = `${trimSlash(config.apiUrl)}/client/v4/zones/${encodeURIComponent(config.zoneId)}/custom_hostnames?hostname.exact=${encodeURIComponent(requested)}`;
  const response = await fetch(url, {
    method: "GET",
    headers: cfHeaders(config),
  });
  const items = Schema.decodeUnknownSync(Schema.Array(CustomHostnameRecord))(
    await parseEnvelope<unknown>(response, "check custom hostname"),
  );
  const [found, duplicate] = items.filter((item) => item.hostname.toLowerCase() === requested);
  if (duplicate !== undefined) throw new Error("Cloudflare returned multiple matching custom hostnames");
  return found === undefined ? undefined : customHostnameResult(found);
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

export async function createHyperdriveConfig(
  config: CloudflareConfig,
  name: string,
  origin: { readonly host: string; readonly port: number; readonly database: string; readonly user: string; readonly password: string },
): Promise<HyperdriveResult> {
  const url = `${trimSlash(config.apiUrl)}/client/v4/accounts/${encodeURIComponent(config.accountId)}/hyperdrive/configs`;
  const response = await fetch(url, {
    method: "POST",
    headers: cfHeaders(config, { "content-type": "application/json" }),
    body: JSON.stringify({
      name,
      origin: { ...origin, scheme: "postgres" },
      caching: { disabled: false },
    }),
  });
  const result = await parseEnvelope<{ readonly id: string; readonly name: string }>(response, "create hyperdrive");
  return { id: result.id, name: result.name };
}

export async function queryCloudflareObservability(
  config: CloudflareConfig,
  scriptName: string,
): Promise<CloudflareObservabilityResult> {
  const url = `${trimSlash(config.apiUrl)}/client/v4/graphql`;
  const query = `query Obs($accountTag: String!, $filter: AccountWorkersInvocationsAdaptiveFilter_InputObject) {
    viewer {
      accounts(filter: { accountTag: $accountTag }) {
        workersInvocationsAdaptive(limit: 100, filter: $filter) {
          sum { requests errors }
        }
        logsReceivedAdaptiveGroups(limit: 100) {
          sum { events bytes }
        }
      }
    }
  }`;
  const response = await fetch(url, {
    method: "POST",
    headers: cfHeaders(config, { "content-type": "application/json" }),
    body: JSON.stringify({
      query,
      variables: { accountTag: config.accountId, filter: { scriptName, dispatchNamespaceName: config.dispatchNamespace } },
    }),
  });
  const body = (await response.json()) as {
    readonly data?: {
      readonly viewer?: {
        readonly accounts?: readonly {
          readonly workersInvocationsAdaptive?: readonly { readonly sum?: { readonly requests?: number; readonly errors?: number } }[];
          readonly logsReceivedAdaptiveGroups?: readonly { readonly sum?: { readonly events?: number; readonly bytes?: number } }[];
        }[];
      };
    };
  };
  const account = body.data?.viewer?.accounts?.[0];
  let requests = 0;
  let errors = 0;
  let logEvents = 0;
  let logBytes = 0;
  for (const row of account?.workersInvocationsAdaptive ?? []) {
    requests += row.sum?.requests ?? 0;
    errors += row.sum?.errors ?? 0;
  }
  for (const row of account?.logsReceivedAdaptiveGroups ?? []) {
    logEvents += row.sum?.events ?? 0;
    logBytes += row.sum?.bytes ?? 0;
  }
  return { requests, errors, logEvents, logBytes };
}
