import { base64UrlEncode, verifyCacheToken } from "./crypto.ts";
import { createCacheEngine, type CacheEngine, type EngineFailure } from "./engine.ts";
import {
  createD1MetadataIndex,
  createKvMetadataIndex,
  createMemoryBlobStore,
  createMemoryMetadataIndex,
  r2BucketToBlobStore,
} from "./stores.ts";
import {
  DEFAULT_GB_MONTH_MILLICENTS,
  DEFAULT_ORG_QUOTA_BYTES,
  METERING_PAGE,
  SHARED_NAMESPACE,
  isCacheKind,
  orgNamespace,
  type BlobStore,
  type CacheGatewayEnv,
  type CacheKind,
  type CachePrincipal,
  type ExecutionContextLike,
  type MetadataIndex,
  type MeteringRecord,
  type ScheduledEventLike,
} from "./types.ts";

interface Runtime {
  readonly blobStore: BlobStore;
  readonly metadataIndex: MetadataIndex;
  readonly engine: CacheEngine;
  readonly now: () => number;
}

const envRuntimes = new WeakMap<CacheGatewayEnv, Runtime>();

function parsePositiveInt(raw: string | number | undefined, fallback: number): number {
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) return Math.floor(raw);
  if (typeof raw === "string") {
    const parsed = Number(raw);
    if (Number.isFinite(parsed) && parsed > 0) return Math.floor(parsed);
  }
  return fallback;
}

function runtimeFor(env: CacheGatewayEnv): Runtime {
  const existing = envRuntimes.get(env);
  if (existing !== undefined) return existing;
  const blobStore = env.blobStore ?? (env.CACHE_BUCKET !== undefined ? r2BucketToBlobStore(env.CACHE_BUCKET) : createMemoryBlobStore());
  const metadataIndex =
    env.metadataIndex ??
    (env.CACHE_DB !== undefined
      ? createD1MetadataIndex(env.CACHE_DB)
      : env.CACHE_KV !== undefined
        ? createKvMetadataIndex(env.CACHE_KV)
        : createMemoryMetadataIndex());
  const now = env.now ?? (() => Date.now());
  const engine = createCacheEngine({
    blobStore,
    metadataIndex,
    now,
    quotaBytes: parsePositiveInt(env.QUOTA_BYTES, DEFAULT_ORG_QUOTA_BYTES),
    meteringSink: env.METERING_SINK_URL,
    gbMonthMillicents: parsePositiveInt(env.GB_MONTH_MILLICENTS, DEFAULT_GB_MONTH_MILLICENTS),
    signingKey: env.TRUSTED_SIGNING_KEY,
    verifyKey: env.TRUSTED_VERIFY_KEY,
  });
  const runtime: Runtime = { blobStore, metadataIndex, engine, now };
  envRuntimes.set(env, runtime);
  return runtime;
}

function jsonResponse(body: unknown, status = 200, extraHeaders?: Readonly<Record<string, string>>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...extraHeaders },
  });
}

function errorResponse(failure: EngineFailure): Response {
  return jsonResponse({ ok: false, error: failure.code, message: failure.message }, failure.status);
}

function extractBearer(request: Request): string | null {
  const auth = request.headers.get("authorization");
  if (auth === null) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(auth.trim());
  return match?.[1] ?? null;
}

async function resolvePrincipal(request: Request, env: CacheGatewayEnv, nowMs: number): Promise<CachePrincipal | null> {
  const token = extractBearer(request);
  if (token === null) return null;
  if (env.tokenResolver !== undefined) return env.tokenResolver(token);
  if (env.AUTH_SECRET !== undefined && env.AUTH_SECRET !== "") return verifyCacheToken(env.AUTH_SECRET, token, nowMs);
  return null;
}

function extractDeclaredSha(request: Request): string | undefined {
  const direct = request.headers.get("x-content-sha256") ?? request.headers.get("x-artifact-sha");
  if (direct !== null && direct.trim() !== "") return direct.trim();
  const digest = request.headers.get("digest");
  if (digest !== null) {
    const match = /sha-256=([a-f0-9]{64})/i.exec(digest);
    if (match?.[1] !== undefined) return match[1];
  }
  return undefined;
}

function parseOptionalInt(value: string | null): number | undefined {
  if (value === null || value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : undefined;
}

function resolveTurboNamespace(url: URL, principal: CachePrincipal | null): { readonly ok: true; readonly namespace: string; readonly orgId: string; readonly prefix: string } | EngineFailure {
  if (principal === null) return { ok: false, status: 401, code: "unauthorized", message: "Bearer token required for Turborepo remote cache." };
  if (principal.kind === "platform" || principal.kind === "sweeper") {
    return { ok: false, status: 403, code: "forbidden", message: "A project or organization token is required for Turborepo." };
  }
  const requestedTeam = url.searchParams.get("teamId") ?? url.searchParams.get("slug");
  if (requestedTeam !== null && requestedTeam !== "" && requestedTeam !== principal.orgId) {
    return { ok: false, status: 403, code: "cross_org_forbidden", message: "Token organization does not match requested teamId/slug." };
  }
  const prefix = principal.projectId === undefined ? "turbo" : `turbo-project/${base64UrlEncode(new TextEncoder().encode(principal.projectId))}`;
  return { ok: true, namespace: orgNamespace(principal.orgId), orgId: principal.orgId, prefix };
}

async function handleTurbo(request: Request, url: URL, principal: CachePrincipal | null, runtime: Runtime): Promise<Response> {
  const path = url.pathname;
  if (path === "/v8/artifacts/status" && request.method === "GET") {
    return jsonResponse({ status: "enabled" });
  }
  if (path === "/v8/artifacts/events" && request.method === "POST") {
    const resolved = resolveTurboNamespace(url, principal);
    if (!resolved.ok) return errorResponse(resolved);
    let parsed: unknown;
    try {
      parsed = await request.json();
    } catch {
      return jsonResponse({ ok: false, error: "invalid_json", message: "Events payload must be a JSON array." }, 400);
    }
    if (!Array.isArray(parsed)) return jsonResponse({ ok: false, error: "invalid_json", message: "Events payload must be a JSON array." }, 400);
    const nowMs = runtime.now();
    for (const item of parsed) {
      if (typeof item !== "object" || item === null) continue;
      const rec = item as Record<string, unknown>;
      if (typeof rec.hash !== "string" || typeof rec.event !== "string") continue;
      await runtime.metadataIndex.recordEvent({
        orgId: resolved.orgId,
        recordedAtMs: nowMs,
        ...(typeof rec.sessionId === "string" ? { sessionId: rec.sessionId } : {}),
        ...(typeof rec.source === "string" ? { source: rec.source } : {}),
        event: rec.event,
        hash: rec.hash,
        ...(typeof rec.duration === "number" ? { duration: rec.duration } : {}),
      });
    }
    return jsonResponse({});
  }
  const hashMatch = /^\/v8\/artifacts\/([^/]+)$/.exec(path);
  if (hashMatch === null) return jsonResponse({ ok: false, error: "not_found", message: `Unknown route ${request.method} ${path}` }, 404);
  const hash = safeDecodeUriComponent(hashMatch[1] ?? "");
  if (hash === null) return invalidUriResponse();
  const resolved = resolveTurboNamespace(url, principal);
  if (!resolved.ok) return errorResponse(resolved);
  const key = `${resolved.prefix}/${hash}`;

  if (request.method === "HEAD" || request.method === "GET") {
    const read = await runtime.engine.read({ principal, namespace: resolved.namespace, key, includeBody: request.method === "GET" });
    if (!read.ok) return errorResponse(read);
    const headers: Record<string, string> = {
      "content-type": "application/octet-stream",
      "content-length": String(read.entry.sizeBytes),
      "x-content-sha256": read.entry.sha256,
      etag: `"${read.entry.sha256}"`,
      ...(read.entry.durationMs !== undefined ? { "x-artifact-duration": String(read.entry.durationMs) } : {}),
      ...(read.entry.tag !== undefined ? { "x-artifact-tag": read.entry.tag } : {}),
      ...(read.entry.manifestSignature !== undefined ? { "x-cache-manifest-signature": read.entry.manifestSignature } : {}),
    };
    if (request.method === "HEAD") return new Response(null, { status: 200, headers });
    return new Response(read.body, { status: 200, headers });
  }
  if (request.method === "PUT") {
    const stored = await runtime.engine.put({
      principal,
      namespace: resolved.namespace,
      key,
      kind: "BuildOutput",
      body: request.body,
      contentLength: parseOptionalInt(request.headers.get("content-length")),
      declaredSha256: extractDeclaredSha(request),
      durationMs: parseOptionalInt(request.headers.get("x-artifact-duration")),
      tag: request.headers.get("x-artifact-tag") ?? undefined,
      clientCi: request.headers.get("x-artifact-client-ci") ?? undefined,
      allowIdempotentSameDigest: true,
    });
    if (!stored.ok) return errorResponse(stored);
    return jsonResponse({ urls: [`${url.origin}/v8/artifacts/${encodeURIComponent(hash)}`], sha256: stored.entry.sha256, alreadyCached: stored.alreadyCached }, 200);
  }
  return jsonResponse({ ok: false, error: "method_not_allowed", message: `Method ${request.method} not allowed.` }, 405);
}

function resolveV1Namespace(url: URL, request: Request, principal: CachePrincipal | null): string | null {
  const explicit = url.searchParams.get("namespace") ?? request.headers.get("x-cache-namespace");
  if (explicit !== null && explicit.trim() !== "") return explicit.trim();
  if (principal !== null && (principal.kind === "run" || principal.kind === "org")) return orgNamespace(principal.orgId);
  if (principal?.kind === "platform") return SHARED_NAMESPACE;
  return null;
}

function resolveKind(url: URL, request: Request): CacheKind | null {
  const raw = url.searchParams.get("kind") ?? request.headers.get("x-cache-kind") ?? "BuildOutput";
  return isCacheKind(raw) ? raw : null;
}

interface EstimateReceipt {
  readonly ok: true;
  readonly accepted?: number;
}

function isCompleteReceipt(value: unknown, count: number): value is EstimateReceipt {
  return typeof value === "object" && value !== null && "ok" in value && value.ok === true &&
    (!("accepted" in value) || value.accepted === count);
}

async function* estimateBatches(index: MetadataIndex, records: readonly MeteringRecord[]) {
  let remaining = records.length + 2 * METERING_PAGE;
  while (remaining > 0) {
    const pending = await index.pendingMetering?.() ?? records;
    for (let offset = 0; offset < pending.length; offset += 64) yield pending.slice(offset, offset + 64);
    if (!index.pendingMetering || !index.settleMetering || pending.length < METERING_PAGE) return;
    remaining -= pending.length;
  }
}

async function flushMetering(records: readonly MeteringRecord[], env: CacheGatewayEnv, ctx?: ExecutionContextLike): Promise<void> {
  const sink = env.METERING_SINK_URL;
  if (!sink && (!env.onMetering || records.length === 0)) return;
  const deliver = async () => {
    if (records.length > 0) await env.onMetering?.(records);
    if (!sink) return;
    const index = runtimeFor(env).metadataIndex;
    const token = env.METERING_TOKEN?.trim();
    for await (const batch of estimateBatches(index, records)) {
      const reply = await fetch(sink, {
        method: "POST", redirect: "error",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ records: batch }),
      });
      if (!reply.ok) throw new Error(`Cache estimates not delivered (HTTP ${reply.status})`);
      if (reply.status !== 204 && !isCompleteReceipt(await reply.json(), batch.length)) throw new Error("Incomplete cache estimate receipt");
      if (index.settleMetering) await index.settleMetering(batch);
      else for (const estimate of batch) await index.recordMetering({ ...estimate, delivery: "delivered" });
    }
  };
  if (ctx !== undefined) ctx.waitUntil(deliver());
  else await deliver();
}

function safeDecodeUriComponent(raw: string): string | null {
  try {
    return decodeURIComponent(raw);
  } catch {
    return null;
  }
}

function invalidUriResponse(): Response {
  return jsonResponse({ ok: false, error: "invalid_uri_encoding", message: "Malformed percent-encoding in URL path." }, 400);
}

async function handleV1Entries(
  request: Request,
  url: URL,
  key: string,
  principal: CachePrincipal | null,
  runtime: Runtime,
): Promise<Response> {
  const namespace = resolveV1Namespace(url, request, principal);
  if (namespace === null) return jsonResponse({ ok: false, error: "unauthorized", message: "Namespace or bearer token required." }, 401);
  const project = request.headers.get("x-cache-project-id");
  const trustedRun = request.headers.get("x-cache-run-trusted");
  if (namespace !== SHARED_NAMESPACE && (project !== null || trustedRun !== null)) {
    if ((principal?.kind !== "run" && principal?.kind !== "org") ||
        (project !== null && principal.projectId !== project) ||
        (trustedRun !== null && String(principal.trusted) !== trustedRun)) {
      return jsonResponse({ ok: false, error: "cache_scope_mismatch", message: "Cache token does not match this run." }, 403);
    }
  }

  if (request.method === "PUT") {
    const kind = resolveKind(url, request);
    if (kind === null) return jsonResponse({ ok: false, error: "invalid_kind", message: "Unsupported cache entry kind." }, 400);
    const stored = await runtime.engine.put({
      principal,
      namespace,
      key,
      kind,
      body: request.body,
      contentLength: parseOptionalInt(request.headers.get("content-length")),
      declaredSha256: extractDeclaredSha(request),
      tag: request.headers.get("x-artifact-tag") ?? undefined,
    });
    if (!stored.ok) return errorResponse(stored);
    return jsonResponse(
      {
        ok: true,
        entry: {
          namespace: stored.entry.namespace,
          key: stored.entry.key,
          kind: stored.entry.kind,
          writer: stored.entry.writer,
          trusted: stored.entry.trusted,
          sha256: stored.entry.sha256,
          sizeBytes: stored.entry.sizeBytes,
          writes: stored.entry.writes,
          ttlMs: stored.entry.ttlMs,
          expiresAtMs: stored.entry.lastAccessedAtMs + stored.entry.ttlMs,
          ...(stored.entry.manifestSignature !== undefined ? { manifestSignature: stored.entry.manifestSignature } : {}),
        },
        evictedKeys: stored.evictedKeys,
        evictedBytes: stored.evictedBytes,
      },
      201,
      {
        "x-content-sha256": stored.entry.sha256,
        ...(stored.entry.manifestSignature !== undefined ? { "x-cache-manifest-signature": stored.entry.manifestSignature } : {}),
      },
    );
  }
  if (request.method === "GET" || request.method === "HEAD") {
    const read = await runtime.engine.read({ principal, namespace, key, includeBody: request.method === "GET" });
    if (!read.ok) {
      const response = errorResponse(read);
      if (read.code === "not_found" || read.code === "cache_expired") response.headers.set("x-cache-status", "miss");
      return response;
    }
    const headers: Record<string, string> = {
      "content-type": "application/octet-stream",
      "content-length": String(read.entry.sizeBytes),
      "x-content-sha256": read.entry.sha256,
      "x-cache-kind": read.entry.kind,
      "x-cache-writer": read.entry.writer,
      "x-cache-trusted": String(read.entry.trusted),
      "x-cache-hits": String(read.entry.hits),
      "x-cache-relied": String(read.entry.relied),
      "x-cache-lent": String(read.entry.lent),
      ...(read.entry.manifestPayload !== undefined ? { "x-cache-manifest": base64UrlEncode(new TextEncoder().encode(read.entry.manifestPayload)) } : {}),
      ...(read.entry.manifestSignature !== undefined ? { "x-cache-manifest-signature": read.entry.manifestSignature } : {}),
    };
    if (request.method === "HEAD") return new Response(null, { status: 200, headers });
    return new Response(read.body, { status: 200, headers });
  }
  if (request.method === "DELETE") {
    const deleted = await runtime.engine.remove({ principal, namespace, key });
    if (!deleted.ok) return errorResponse(deleted);
    return jsonResponse({ ok: true, deleted: deleted.deleted }, deleted.deleted ? 200 : 404);
  }
  return jsonResponse({ ok: false, error: "method_not_allowed", message: `Method ${request.method} not allowed.` }, 405);
}

export async function handleFetch(request: Request, env: CacheGatewayEnv, ctx?: ExecutionContextLike): Promise<Response> {
  const url = new URL(request.url);
  if (url.pathname === "/health" && request.method === "GET") {
    return jsonResponse({ ok: true, service: "cache-gateway" });
  }
  const runtime = runtimeFor(env);
  const principal = await resolvePrincipal(request, env, runtime.now());

  if (url.pathname.startsWith("/v8/artifacts")) {
    return handleTurbo(request, url, principal, runtime);
  }
  if (url.pathname === "/v1/sweep" && request.method === "POST") {
    if (principal === null) return jsonResponse({ ok: false, error: "unauthorized", message: "Bearer token required." }, 401);
    if (principal.kind !== "platform" && principal.kind !== "sweeper") {
      return jsonResponse({ ok: false, error: "forbidden", message: "Only platform or sweeper may trigger cache sweeps." }, 403);
    }
    const { metering, ...cleanup } = await runtime.engine.sweep(runtime.now());
    await flushMetering(metering, env, ctx);
    return jsonResponse(principal.kind === "platform" ? { ...cleanup, metering } : cleanup);
  }
  const usageMatch = /^\/v1\/usage\/([^/]+)$/.exec(url.pathname);
  if (usageMatch !== null && request.method === "GET") {
    const orgId = safeDecodeUriComponent(usageMatch[1] ?? "");
    if (orgId === null) return invalidUriResponse();
    const summary = await runtime.engine.usageOf({ orgId, principal });
    return summary.ok ? jsonResponse(summary, 200, { "cache-control": "private, no-store" }) : errorResponse(summary);
  }
  if (url.pathname.startsWith("/v1/entries/")) {
    const key = safeDecodeUriComponent(url.pathname.slice("/v1/entries/".length));
    if (key === null) return invalidUriResponse();
    return handleV1Entries(request, url, key, principal, runtime);
  }
  return jsonResponse({ ok: false, error: "not_found", message: `No route ${request.method} ${url.pathname}` }, 404);
}

export async function handleScheduled(event: ScheduledEventLike, env: CacheGatewayEnv, ctx?: ExecutionContextLike): Promise<void> {
  const runtime = runtimeFor(env);
  const atMs = event.scheduledTime ?? runtime.now();
  const swept = await runtime.engine.sweep(atMs, "scheduled");
  await flushMetering(swept.metering, env, ctx);
}

export const cacheGatewayWorker = {
  fetch: handleFetch,
  scheduled: handleScheduled,
};

export default cacheGatewayWorker;
