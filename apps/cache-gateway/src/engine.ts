// spec/cache/index.md, "Story: Never install twice"; spec/cache/index.md, "Story: Keep my cache mine"; spec/cache/index.md, "Story: Forget what nobody uses"
import { createHash } from "node:crypto";
import {
  canonicalManifestPayload,
  isValidSha256Hex,
  sha256Hex,
  signTrustedManifest,
  verifyTrustedManifest,
} from "./crypto.ts";
import {
  BYTES_PER_GB,
  DEFAULT_GB_MONTH_MILLICENTS,
  DEFAULT_ORG_QUOTA_BYTES,
  estimate,
  PART_BYTES,
  SHARED_NAMESPACE,
  isExpired,
  isShareableKind,
  lruOrder,
  orgNamespace,
  parseNamespace,
  ttlMsFor,
  type BlobStore,
  type CacheEntryRecord,
  type CacheKind,
  type CachePrincipal,
  type CacheWriter,
  type MetadataIndex,
  type MeteringRecord,
  type MultipartUpload,
  type R2ObjectLike,
  type UploadPart,
} from "./types.ts";

export interface EngineConfig {
  readonly meteringSink?: string;
  readonly blobStore: BlobStore;
  readonly metadataIndex: MetadataIndex;
  readonly now: () => number;
  readonly quotaBytes?: number;
  readonly gbMonthMillicents?: number;
  readonly signingKey?: string;
  readonly verifyKey?: string;
}

export type EngineErrorCode =
  | "unauthorized"
  | "cross_org_forbidden"
  | "cross_project_forbidden"
  | "shared_write_forbidden"
  | "kind_not_shareable"
  | "trusted_overwrite_forbidden"
  | "untrusted_proof_not_reusable"
  | "already_cached"
  | "invalid_namespace"
  | "invalid_key"
  | "invalid_digest"
  | "digest_mismatch"
  | "empty_body"
  | "entry_exceeds_quota"
  | "streaming_required"
  | "length_mismatch"
  | "transfer_failed"
  | "not_found"
  | "entry_changed"
  | "cache_expired"
  | "integrity_check_failed"
  | "invalid_manifest_signature"
  | "signing_key_unconfigured"
  | "forbidden";

export interface EngineFailure {
  readonly ok: false;
  readonly status: number;
  readonly code: EngineErrorCode;
  readonly message: string;
}

export interface PutInput {
  readonly principal: CachePrincipal | null;
  readonly namespace: string;
  readonly key: string;
  readonly kind: CacheKind;
  readonly body: Uint8Array | Request["body"];
  readonly contentLength?: number;
  readonly declaredSha256?: string;
  readonly durationMs?: number;
  readonly tag?: string;
  readonly clientCi?: string;
  readonly allowIdempotentSameDigest?: boolean;
}

export interface PutResult {
  readonly ok: true;
  readonly entry: CacheEntryRecord;
  readonly alreadyCached: boolean;
  readonly evictedKeys: readonly string[];
  readonly evictedBytes: number;
}

export interface ReadInput {
  readonly principal: CachePrincipal | null;
  readonly namespace: string;
  readonly key: string;
  readonly includeBody: boolean;
}

export interface ReadResult {
  readonly ok: true;
  readonly entry: CacheEntryRecord;
  readonly body?: Uint8Array<ArrayBuffer> | NonNullable<Request["body"]>;
}

export interface DeleteInput {
  readonly principal: CachePrincipal | null;
  readonly namespace: string;
  readonly key: string;
}

export interface DeleteResult {
  readonly ok: true;
  readonly deleted: boolean;
}

export interface SweepResult {
  readonly ok: true;
  readonly sweptAtMs: number;
  readonly expiredCount: number;
  readonly expiredBytes: number;
  readonly evictedCount: number;
  readonly evictedBytes: number;
  readonly metering: readonly MeteringRecord[];
}

export interface UsageInput {
  readonly orgId: string;
  readonly principal: CachePrincipal | null;
}

interface UsageTotals {
  readonly ok: true;
  readonly orgId: string;
  readonly bytesUsed: number;
  readonly entryCount: number;
  readonly byKind: Readonly<Record<string, { readonly count: number; readonly bytes: number }>>;
}

export interface ProjectUsageSummary extends UsageTotals {
  readonly projectId: string;
}

export interface OrgUsageSummary extends UsageTotals {
  readonly quotaBytes: number;
  readonly exactGb: number;
  readonly billedGb: number;
  readonly quotaGb: number;
  readonly hourlyMillicents: number;
  readonly gbMonthRateMillicents: number;
  readonly byProject: Readonly<Record<string, number>>;
  readonly recentMetering: readonly MeteringRecord[];
}

export interface CacheEngine {
  readonly quotaBytes: number;
  readonly gbMonthMillicents: number;
  put(input: PutInput): Promise<PutResult | EngineFailure>;
  read(input: ReadInput): Promise<ReadResult | EngineFailure>;
  remove(input: DeleteInput): Promise<DeleteResult | EngineFailure>;
  sweep(nowMs?: number, origin?: "manual" | "scheduled"): Promise<SweepResult>;
  emitHourlyMetering(nowMs?: number): Promise<readonly MeteringRecord[]>;
  usageOf(input: UsageInput): Promise<OrgUsageSummary | ProjectUsageSummary | EngineFailure>;
}

function fail(status: number, code: EngineErrorCode, message: string): EngineFailure {
  return { ok: false, status, code, message };
}

function isValidKey(key: string): boolean {
  return key.length >= 1 && key.length <= 256 && !key.includes("..") && !key.includes("\0") && /^[A-Za-z0-9._:@/-]+$/.test(key);
}

function checkWriteAuth(
  principal: CachePrincipal | null,
  ns: NonNullable<ReturnType<typeof parseNamespace>>,
  kind: CacheKind,
): { readonly ok: true; readonly writer: CacheWriter; readonly trusted: boolean; readonly projectId: string | null } | EngineFailure {
  if (principal === null) return fail(401, "unauthorized", "Authentication required to write cache entries.");
  if (principal.kind === "sweeper") return fail(403, "forbidden", "Sweeper may not write cache entries.");
  if (ns.kind === "shared") {
    if (principal.kind !== "platform") return fail(403, "shared_write_forbidden", "Only the platform may write to the shared namespace.");
    if (!isShareableKind(kind)) return fail(403, "kind_not_shareable", `Kind ${kind} cannot be placed in the shared namespace.`);
    return { ok: true, writer: "Platform", trusted: false, projectId: null };
  }
  if (principal.kind === "platform") return fail(403, "forbidden", "Platform writes only public packages and toolchains to shared.");
  if (principal.orgId !== ns.orgId) return fail(403, "cross_org_forbidden", "Cross-organization cache writes are forbidden.");
  const projectId = principal.kind === "run" ? principal.projectId : (principal.projectId ?? null);
  return { ok: true, writer: principal.actor, trusted: principal.trusted, projectId };
}

interface ResolvedEngineConfig {
  readonly meteringSink: string | undefined;
  readonly blobStore: BlobStore;
  readonly metadataIndex: MetadataIndex;
  readonly now: () => number;
  readonly quotaBytes: number;
  readonly quotaGb: number;
  readonly gbMonthMillicents: number;
  readonly signingKey: string | undefined;
  readonly verifyKey: string | undefined;
}

const DELETE_BATCH_SIZE = 32;

async function deleteRetiredBlobs(cfg: ResolvedEngineConfig, keys: readonly string[]): Promise<void> {
  if (keys.length === 0) return;
  const deleted: string[] = [];
  const retry: string[] = [];
  for (const key of keys) {
    try {
      await cfg.blobStore.delete(key);
      deleted.push(key);
    } catch {
      retry.push(key);
    }
  }
  await cfg.metadataIndex.settleBlobDeletes({ deleted, retry }).catch(() => undefined);
}

async function discardUpload(cfg: ResolvedEngineConfig, key: string): Promise<void> {
  await cfg.metadataIndex.settleBlobDeletes({ deleted: [], retry: [key] }).catch(() => undefined);
  await deleteRetiredBlobs(cfg, [key]);
}

async function purgeEntry(cfg: ResolvedEngineConfig, entry: CacheEntryRecord): Promise<boolean> {
  if (!await cfg.metadataIndex.remove(entry)) return false;
  await deleteRetiredBlobs(cfg, [entry.r2Key]);
  return true;
}

function storageLimit(cfg: ResolvedEngineConfig, size: number) {
  if (!cfg.blobStore.createMultipartUpload && size > PART_BYTES) {
    return fail(413, "streaming_required", "The cache store cannot stream this artifact.");
  }
  return undefined;
}

function uploadLimit(cfg: ResolvedEngineConfig, shared: boolean, size: number) {
  if (!shared && size > cfg.quotaBytes) return fail(413, "entry_exceeds_quota", "Entry exceeds the organization quota.");
  return storageLimit(cfg, size);
}

async function* chunks(body: PutInput["body"]) {
  if (!body) return;
  if (body instanceof Uint8Array) {
    yield body;
    return;
  }
  const reader = body.getReader();
  let complete = false;
  try {
    while (!complete) {
      const chunk = await reader.read();
      if (chunk.done) complete = true;
      else if (chunk.value instanceof Uint8Array) yield chunk.value;
      else throw new TypeError("Expected cache bytes");
    }
  } finally {
    if (!complete) await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

async function readUpload(cfg: ResolvedEngineConfig, input: PutInput, shared: boolean, key: string, compareOnly: boolean) {
  const denied = uploadLimit(cfg, shared, input.contentLength ?? 0);
  if (denied) return denied;
  const hash = createHash("sha256");
  let sizeBytes = 0;
  let used = 0;
  let buffer = new Uint8Array(0);
  const parts: UploadPart[] = [];
  let upload: MultipartUpload | undefined;
  try {
    for await (const chunk of chunks(input.body)) {
      sizeBytes += chunk.byteLength;
      const excess = uploadLimit(cfg, shared, sizeBytes);
      if (excess) return excess;
      hash.update(chunk);
      if (compareOnly) continue;
      for (let offset = 0; offset < chunk.byteLength;) {
        if (used === PART_BYTES) {
          if (!cfg.blobStore.createMultipartUpload) return fail(413, "streaming_required", "Cannot stream this artifact.");
          upload ??= await cfg.blobStore.createMultipartUpload(key);
          parts.push(await upload.uploadPart(parts.length + 1, buffer));
          used = 0;
        }
        const count = Math.min(PART_BYTES - used, chunk.byteLength - offset);
        if (used + count > buffer.length) {
          const grown = new Uint8Array(Math.min(PART_BYTES, Math.max(used + count, buffer.length * 2)));
          grown.set(buffer.subarray(0, used));
          buffer = grown;
        }
        buffer.set(chunk.subarray(offset, offset + count), used);
        used += count;
        offset += count;
      }
    }
    if (input.contentLength !== undefined && input.contentLength !== sizeBytes) {
      return fail(422, "length_mismatch", "The upload does not match its declared length.");
    }
    if (!sizeBytes) return fail(400, "empty_body", "Cache entry body must not be empty.");
    const sha256 = hash.digest("hex");
    if (input.declaredSha256 !== undefined && input.declaredSha256.toLowerCase() !== sha256) {
      return fail(422, "digest_mismatch", `SHA-256 mismatch: expected ${input.declaredSha256.toLowerCase()}, got ${sha256}.`);
    }
    const tail = buffer.subarray(0, used);
    if (!upload) return { ok: true as const, sizeBytes, sha256, body: tail };
    parts.push(await upload.uploadPart(parts.length + 1, tail));
    const stored = await upload.complete(parts);
    upload = undefined;
    if (stored.size !== sizeBytes) {
      await discardUpload(cfg, key);
      return fail(422, "length_mismatch", "Stored upload size differs from the received bytes.");
    }
    return { ok: true as const, sizeBytes, sha256, body: undefined };
  } catch {
    if (upload) await discardUpload(cfg, key);
    return fail(503, "transfer_failed", "Upload interrupted. Retry the transfer.");
  } finally {
    if (upload) await upload.abort().catch(() => undefined);
  }
}

function writeDenied(
  existing: CacheEntryRecord,
  auth: { readonly writer: CacheWriter; readonly projectId: string | null },
): EngineFailure | undefined {
  if (existing.projectId !== auth.projectId) {
    return fail(403, "cross_project_forbidden", "Cross-project private cache writes are forbidden.");
  }
  if ((existing.trusted || existing.manifestSignature !== undefined) && auth.writer !== "TrustedRun") {
    return fail(403, "trusted_overwrite_forbidden", "An untrusted branch run may not overwrite a trusted cache entry.");
  }
  return undefined;
}

async function putEntry(cfg: ResolvedEngineConfig, input: PutInput): Promise<PutResult | EngineFailure> {
  const ns = parseNamespace(input.namespace);
  if (ns === null) return fail(400, "invalid_namespace", `Invalid namespace: ${input.namespace}`);
  if (!isValidKey(input.key)) return fail(400, "invalid_key", `Invalid cache key: ${input.key}`);
  const auth = checkWriteAuth(input.principal, ns, input.kind);
  if (!auth.ok) return auth;
  const nowMs = cfg.now();
  const existing = await cfg.metadataIndex.get(ns.namespace, input.key);
  const conflict = (entry: CacheEntryRecord) => storageLimit(cfg, entry.sizeBytes)
    ?? fail(409, "already_cached", `Cache entry ${input.key} is already cached.`);
  if (existing && (!isExpired(existing, nowMs) || existing.projectId !== auth.projectId)) {
    const denied = writeDenied(existing, auth) ?? uploadLimit(cfg, ns.kind === "shared", input.contentLength ?? 0);
    if (denied) return denied;
    if (!input.allowIdempotentSameDigest) return conflict(existing);
  }
  if (input.declaredSha256 !== undefined && !isValidSha256Hex(input.declaredSha256)) {
    return fail(400, "invalid_digest", "Declared SHA-256 digest must be 64 hexadecimal characters.");
  }
  const duplicate = existing && !isExpired(existing, nowMs) ? existing : undefined;
  if (!duplicate && auth.writer === "TrustedRun" && input.kind === "ProofResults" && cfg.signingKey === undefined) {
    return fail(500, "signing_key_unconfigured", "TRUSTED_SIGNING_KEY is required to sign trusted proof manifests.");
  }
  const r2Key = `upload/${crypto.randomUUID()}`;
  const upload = await readUpload(cfg, input, ns.kind === "shared", r2Key, !!duplicate);
  if (!upload.ok) return upload;
  const { body, sizeBytes, sha256: actualSha256 } = upload;
  const replayDenied = (entry: CacheEntryRecord) => writeDenied(entry, auth) ??
    (input.allowIdempotentSameDigest && entry.kind === input.kind && entry.sha256 === actualSha256 ? undefined : conflict(entry));
  const confirmDuplicate = async (entry: CacheEntryRecord): Promise<PutResult | EngineFailure> => {
    const denied = replayDenied(entry);
    if (denied) return denied;
    const changed = () => fail(409, "entry_changed", "Cache entry changed during upload. Retry the transfer.");
    const before = await probeEntry(cfg, entry);
    if (!before.ok) return before.code === "entry_changed" || before.code === "cache_expired" ? changed() : before;
    const restricted = replayDenied(before.entry);
    if (restricted) return restricted;
    if (before.entry.sizeBytes !== sizeBytes) return conflict(before.entry);
    const verified = await verifiedBody(cfg, before.entry);
    if (!verified.ok) return verified.code === "entry_changed" ? changed() : verified;
    if (!(verified.body instanceof Uint8Array)) await verified.body.cancel().catch(() => undefined);
    const current = await currentEntry(cfg, before.entry);
    if (!current.ok || current.entry.sizeBytes !== sizeBytes) return changed();
    const refused = replayDenied(current.entry);
    if (refused) return refused;
    return { ok: true, entry: current.entry, alreadyCached: true, evictedKeys: [], evictedBytes: 0 };
  };
  if (duplicate) return confirmDuplicate(duplicate);
  let manifestPayload: string | undefined;
  let manifestSignature: string | undefined;
  try {
    if (auth.writer === "TrustedRun" && cfg.signingKey !== undefined) {
      manifestPayload = canonicalManifestPayload({
        namespace: ns.namespace,
        key: input.key,
        kind: input.kind,
        sha256: actualSha256,
        sizeBytes,
        orgId: ns.orgId,
        projectId: auth.projectId,
        createdAtMs: nowMs,
      });
      manifestSignature = await signTrustedManifest(cfg.signingKey, manifestPayload);
    }
    if (body) await cfg.blobStore.put(r2Key, body, {
      customMetadata: {
        sha256: actualSha256,
        kind: input.kind,
        writer: auth.writer,
        ...(manifestSignature !== undefined ? { manifestSignature } : {}),
      },
      httpMetadata: { contentType: "application/octet-stream" },
    });
    if (existing) await purgeEntry(cfg, existing);
  } catch (error) {
    await discardUpload(cfg, r2Key);
    throw error;
  }
  const admittedAtMs = cfg.now();
  const record: CacheEntryRecord = {
    namespace: ns.namespace,
    orgId: ns.orgId,
    projectId: auth.projectId,
    key: input.key,
    r2Key,
    kind: input.kind,
    writer: auth.writer,
    trusted: auth.trusted,
    sha256: actualSha256,
    sizeBytes,
    createdAtMs: nowMs,
    admittedAtMs,
    lastAccessedAtMs: admittedAtMs,
    ttlMs: ttlMsFor(input.kind),
    writes: (existing?.writes ?? 0) + 1,
    hits: 0,
    relied: 0,
    lent: 0,
    ...(input.durationMs !== undefined ? { durationMs: input.durationMs } : {}),
    ...(input.tag !== undefined ? { tag: input.tag } : {}),
    ...(input.clientCi !== undefined ? { clientCi: input.clientCi } : {}),
    ...(manifestPayload !== undefined ? { manifestPayload } : {}),
    ...(manifestSignature !== undefined ? { manifestSignature } : {}),
  };
  let removed: readonly CacheEntryRecord[] | null;
  try {
    removed = await cfg.metadataIndex.admit(record, cfg.quotaBytes);
  } catch (error) {
    const current = await cfg.metadataIndex.get(ns.namespace, input.key).catch(() => undefined);
    if (current !== undefined && current?.r2Key !== r2Key) await discardUpload(cfg, r2Key);
    throw error;
  }
  if (removed === null) {
    await discardUpload(cfg, r2Key);
    const winner = await cfg.metadataIndex.get(ns.namespace, input.key);
    return winner ? confirmDuplicate(winner) : fail(409, "already_cached", "Concurrent cache update.");
  }
  const evictedKeys: string[] = [];
  let evictedBytes = 0;
  await deleteRetiredBlobs(cfg, removed.slice(0, DELETE_BATCH_SIZE).map((entry) => entry.r2Key));
  for (const entry of removed) {
    if (!isExpired(entry, admittedAtMs) && entry.projectId === record.projectId) {
      evictedKeys.push(entry.key);
      evictedBytes += entry.sizeBytes;
    }
  }
  return { ok: true, entry: record, alreadyCached: false, evictedKeys, evictedBytes };
}

async function verifiedStream(cfg: ResolvedEngineConfig, record: CacheEntryRecord, blob: R2ObjectLike) {
  if (blob.size !== record.sizeBytes) {
    await blob.body.cancel().catch(() => undefined);
    return retireDamaged(cfg, record, "Stored cache blob size does not match the recorded size.");
  }
  const hash = createHash("sha256");
  let total = 0;
  const interrupted = () => fail(503, "transfer_failed", "Restore interrupted. Retry the transfer.");
  try {
    for await (const chunk of chunks(blob.body)) {
      total += chunk.byteLength;
      if (total > blob.size) return interrupted();
      hash.update(chunk);
    }
  } catch {
    return interrupted();
  }
  if (total !== blob.size) return interrupted();
  if (hash.digest("hex") !== record.sha256) return retireDamaged(cfg, record, "Stored cache blob digest mismatch.");
  const copy = await cfg.blobStore.get(record.r2Key);
  if (!copy || !("version" in copy)) return fail(404, "entry_changed", "The cache entry changed during the restore.");
  if (!blob.version || copy.version !== blob.version || copy.size !== blob.size) {
    await copy.body.cancel().catch(() => undefined);
    return fail(404, "entry_changed", "The cache entry changed during the restore.");
  }
  return { ok: true as const, body: copy.body };
}

async function verifiedBody(cfg: ResolvedEngineConfig, record: CacheEntryRecord) {
  const blob = await cfg.blobStore.get(record.r2Key);
  if (blob === null) return retireDamaged(cfg, record, "Stored cache blob is missing.");
  if ("version" in blob) return verifiedStream(cfg, record, blob);
  if (blob.body.byteLength !== record.sizeBytes) return retireDamaged(cfg, record, "Stored cache blob size does not match the recorded size.");
  const actualSha256 = await sha256Hex(blob.body);
  if (actualSha256 !== record.sha256) {
    return retireDamaged(cfg, record, `Stored blob SHA-256 ${actualSha256} does not match recorded ${record.sha256}.`);
  }
  return { ok: true as const, body: blob.body };
}

function expiredEntry(record: CacheEntryRecord) {
  return fail(404, "cache_expired", `Cache entry ${record.key} has expired.`);
}

async function currentEntry(cfg: ResolvedEngineConfig, record: CacheEntryRecord): Promise<ReadResult | EngineFailure> {
  const current = await cfg.metadataIndex.get(record.namespace, record.key);
  if (current?.r2Key !== record.r2Key) return fail(404, "entry_changed", "The cache entry changed during the probe.");
  if (isExpired(current, cfg.now())) return expiredEntry(current);
  return { ok: true, entry: current };
}

async function probeEntry(cfg: ResolvedEngineConfig, record: CacheEntryRecord): Promise<ReadResult | EngineFailure> {
  const head = await cfg.blobStore.head(record.r2Key);
  const current = await currentEntry(cfg, record);
  if (!current.ok) return current;
  if (head === null) return retireDamaged(cfg, current.entry, "Stored cache blob is missing.");
  if (head.size !== current.entry.sizeBytes) return retireDamaged(cfg, current.entry, "Stored cache blob size does not match the recorded size.");
  return current;
}

async function readEntry(cfg: ResolvedEngineConfig, input: ReadInput): Promise<ReadResult | EngineFailure> {
  const ns = parseNamespace(input.namespace);
  if (ns === null) return fail(400, "invalid_namespace", `Invalid namespace: ${input.namespace}`);
  if (!isValidKey(input.key)) return fail(400, "invalid_key", `Invalid cache key: ${input.key}`);
  const principal = input.principal;
  if (principal?.kind === "platform" || principal?.kind === "sweeper") {
    return fail(403, "forbidden", "Maintenance credentials cannot restore cache entries.");
  }
  if (ns.kind === "org") {
    if (principal === null) return fail(401, "unauthorized", "Authentication required to read private org cache entries.");
    if (principal.orgId !== ns.orgId) return fail(403, "cross_org_forbidden", "Cross-organization cache reads are forbidden.");
  }
  const record = await cfg.metadataIndex.get(ns.namespace, input.key);
  if (record === null) return fail(404, "not_found", `Cache entry ${input.key} not found.`);
  if (ns.kind === "org" && record.projectId !== (principal?.projectId ?? null)) {
    return fail(403, "cross_project_forbidden", "Cross-project private cache reads are forbidden.");
  }
  if (isExpired(record, cfg.now())) return expiredEntry(record);
  const isRelied = ns.kind === "org" && principal?.actor === "TrustedRun";
  if (isRelied && record.kind === "ProofResults" && record.writer !== "TrustedRun") {
    return fail(403, "untrusted_proof_not_reusable", "A trusted run on main may only rely on proof results written by a trusted run.");
  }
  if (record.manifestSignature !== undefined) {
    if (cfg.verifyKey === undefined || record.manifestPayload === undefined) {
      return fail(422, "invalid_manifest_signature", "Signed manifest cannot be verified.");
    }
    const expectedPayload = canonicalManifestPayload({
      namespace: record.namespace,
      key: record.key,
      kind: record.kind,
      sha256: record.sha256,
      sizeBytes: record.sizeBytes,
      orgId: record.orgId,
      projectId: record.projectId,
      createdAtMs: record.createdAtMs,
    });
    if (record.manifestPayload !== expectedPayload) return fail(422, "invalid_manifest_signature", "Manifest metadata does not match signed payload.");
    const validSig = await verifyTrustedManifest(cfg.verifyKey, record.manifestPayload, record.manifestSignature);
    if (!validSig) return fail(422, "invalid_manifest_signature", "Ed25519 manifest signature verification failed.");
  } else if (isRelied && record.kind === "ProofResults") {
    return fail(422, "invalid_manifest_signature", "Trusted proof result is missing an Ed25519 manifest signature.");
  }
  const denied = storageLimit(cfg, record.sizeBytes);
  if (!input.includeBody || denied) {
    const probe = await probeEntry(cfg, record);
    if (!probe.ok) return probe;
    return denied ?? { ok: true, entry: record };
  }
  const verified = await verifiedBody(cfg, record);
  if (!verified.ok) return verified;
  const { body } = verified;
  const at = cfg.now();
  try {
    const updated = await cfg.metadataIndex.touch(record, { at, isLent: ns.kind === "shared", isRelied });
    if (updated !== null) return { ok: true, entry: updated, body };
  } catch (error) {
    if (!(body instanceof Uint8Array)) await body.cancel().catch(() => undefined);
    throw error;
  }
  if (!(body instanceof Uint8Array)) await body.cancel().catch(() => undefined);
  if (isExpired(record, at)) {
    const current = await cfg.metadataIndex.get(record.namespace, record.key);
    if (current?.r2Key === record.r2Key && isExpired(current, at)) return expiredEntry(current);
  }
  return fail(404, "entry_changed", "The cache entry changed during the restore.");
}

async function retireDamaged(cfg: ResolvedEngineConfig, record: CacheEntryRecord, message: string): Promise<EngineFailure> {
  await purgeEntry(cfg, record);
  return fail(422, "integrity_check_failed", message);
}

async function removeEntry(cfg: ResolvedEngineConfig, input: DeleteInput): Promise<DeleteResult | EngineFailure> {
  const ns = parseNamespace(input.namespace);
  if (ns === null) return fail(400, "invalid_namespace", `Invalid namespace: ${input.namespace}`);
  if (!isValidKey(input.key)) return fail(400, "invalid_key", `Invalid cache key: ${input.key}`);
  if (input.principal === null) return fail(401, "unauthorized", "Authentication required to delete cache entries.");
  if (ns.kind === "shared" && input.principal.kind !== "platform" && input.principal.kind !== "sweeper") {
    return fail(403, "shared_write_forbidden", "Only the platform or sweeper may delete shared cache entries.");
  }
  if (ns.kind === "org" && (input.principal.kind === "run" || input.principal.kind === "org") && input.principal.orgId !== ns.orgId) {
    return fail(403, "cross_org_forbidden", "Cross-organization cache deletes are forbidden.");
  }
  const existing = await cfg.metadataIndex.get(ns.namespace, input.key);
  if (existing === null) return { ok: true, deleted: false };
  if ((input.principal.kind === "run" || input.principal.kind === "org") && existing.projectId !== (input.principal.projectId ?? null)) {
    return fail(403, "cross_project_forbidden", "Cross-project private cache deletes are forbidden.");
  }
  if (
    (existing.trusted || existing.manifestSignature !== undefined) &&
    input.principal.kind !== "platform" &&
    input.principal.kind !== "sweeper" &&
    input.principal.actor !== "TrustedRun"
  ) {
    return fail(403, "trusted_overwrite_forbidden", "An untrusted run may not delete a trusted cache entry.");
  }
  return { ok: true, deleted: await purgeEntry(cfg, existing) };
}

function usageEstimate(cfg: ResolvedEngineConfig, bytes: number, projects: ReadonlyMap<string, number>) {
  const byProject = Object.fromEntries(projects);
  return { ...estimate(bytes, byProject, cfg.gbMonthMillicents), quotaGb: cfg.quotaGb, gbMonthRateMillicents: cfg.gbMonthMillicents, byProject };
}

async function emitMetering(cfg: ResolvedEngineConfig, nowMs: number, snapshot?: readonly CacheEntryRecord[], origin: "manual" | "scheduled" = "manual"): Promise<readonly MeteringRecord[]> {
  const all = snapshot ?? await cfg.metadataIndex.listAll();
  const byOrg = new Map<string, { bytes: number; count: number; byProject: Map<string, number> }>();
  for (const entry of all) {
    if (entry.namespace === SHARED_NAMESPACE || entry.orgId === null || isExpired(entry, nowMs) ||
        (entry.admittedAtMs ?? entry.createdAtMs) > nowMs) continue;
    const acc = byOrg.get(entry.orgId) ?? { bytes: 0, count: 0, byProject: new Map<string, number>() };
    acc.bytes += entry.sizeBytes;
    acc.count += 1;
    const proj = entry.projectId;
    if (proj !== null) acc.byProject.set(proj, (acc.byProject.get(proj) ?? 0) + entry.sizeBytes);
    byOrg.set(entry.orgId, acc);
  }
  const period = origin === "scheduled" ? `hour_${Math.floor(nowMs / 3_600_000)}` : String(nowMs);
  const records: MeteringRecord[] = [];
  for (const [orgId, acc] of byOrg.entries()) {
    const reading: MeteringRecord = {
      ...(cfg.meteringSink ? { delivery: "pending" as const } : {}),
      id: `mtr_${orgId}_${period}`,
      orgId,
      recordedAtMs: nowMs,
      bytesUsed: acc.bytes,
      ...usageEstimate(cfg, acc.bytes, acc.byProject),
      entryCount: acc.count,
    };
    records.push(reading);
  }
  if (origin === "scheduled" && cfg.metadataIndex.recordHourlyMetering) {
    return cfg.metadataIndex.recordHourlyMetering(nowMs, records);
  }
  for (const record of records) await cfg.metadataIndex.recordMetering(record);
  return records;
}

async function sweepEntries(cfg: ResolvedEngineConfig, nowMs: number, origin: "manual" | "scheduled"): Promise<SweepResult> {
  const captured = origin === "scheduled" ? await cfg.metadataIndex.captureHourlyUsage?.(nowMs, cfg.quotaBytes, {
    quotaGb: cfg.quotaGb,
    gbMonthRateMillicents: cfg.gbMonthMillicents,
    ...(cfg.meteringSink ? { delivery: "pending" } : {}),
  }) : undefined;
  const all = await cfg.metadataIndex.listAll();
  let expiredCount = 0;
  let expiredBytes = 0;
  const orgEntries = new Map<string, CacheEntryRecord[]>();
  for (const entry of all) {
    if ((entry.admittedAtMs ?? entry.createdAtMs) > nowMs) continue;
    if (isExpired(entry, nowMs)) {
      if (!await cfg.metadataIndex.remove(entry)) continue;
      expiredCount += 1;
      expiredBytes += entry.sizeBytes;
    } else if (entry.namespace !== SHARED_NAMESPACE && entry.orgId !== null) {
      const list = orgEntries.get(entry.namespace) ?? [];
      list.push(entry);
      orgEntries.set(entry.namespace, list);
    }
  }
  const evicted = new Set<string>();
  let evictedBytes = 0;
  for (const list of orgEntries.values()) {
    let used = list.reduce((sum, e) => sum + e.sizeBytes, 0);
    if (used <= cfg.quotaBytes) continue;
    list.sort(lruOrder);
    for (const candidate of list) {
      if (used <= cfg.quotaBytes) break;
      if (!await cfg.metadataIndex.remove(candidate)) continue;
      used -= candidate.sizeBytes;
      evicted.add(candidate.r2Key);
      evictedBytes += candidate.sizeBytes;
    }
  }
  await deleteRetiredBlobs(cfg, await cfg.metadataIndex.pendingBlobDeletes(DELETE_BATCH_SIZE));
  const metering = captured ?? await emitMetering(cfg, nowMs, all.filter((entry) => !evicted.has(entry.r2Key)), origin);
  return { ok: true, sweptAtMs: nowMs, expiredCount, expiredBytes, evictedCount: evicted.size, evictedBytes, metering };
}

async function usageSummary(cfg: ResolvedEngineConfig, { orgId, principal }: UsageInput): ReturnType<CacheEngine["usageOf"]> {
  if (principal === null) return fail(401, "unauthorized", "Bearer token required.");
  if (principal.kind === "sweeper") return fail(403, "forbidden", "Sweeper may not read cache usage.");
  if (principal.kind !== "platform" && principal.orgId !== orgId) {
    return fail(403, "cross_org_forbidden", "Cannot read another organization's cache usage.");
  }
  const projectId = principal.kind === "platform" ? undefined : principal.projectId;
  const nowMs = cfg.now();
  const entries = await cfg.metadataIndex.listUsage(orgNamespace(orgId), nowMs, projectId);
  let bytesUsed = 0;
  let entryCount = 0;
  const byKind: Record<string, { count: number; bytes: number }> = {};
  const byProject = new Map<string, number>();
  for (const entry of entries) {
    if (projectId !== undefined && entry.projectId !== projectId) continue;
    bytesUsed += entry.sizeBytes;
    entryCount += entry.entryCount;
    const k = byKind[entry.kind] ?? { count: 0, bytes: 0 };
    k.count += entry.entryCount;
    k.bytes += entry.sizeBytes;
    byKind[entry.kind] = k;
    if (projectId === undefined && entry.projectId !== null) {
      byProject.set(entry.projectId, (byProject.get(entry.projectId) ?? 0) + entry.sizeBytes);
    }
  }
  const totals = { ok: true, orgId, bytesUsed, entryCount, byKind } as const;
  if (projectId !== undefined) return { ...totals, projectId };
  const recentMetering = await cfg.metadataIndex.listMetering(orgId);
  return {
    ...totals,
    quotaBytes: cfg.quotaBytes,
    ...usageEstimate(cfg, bytesUsed, byProject),
    recentMetering,
  };
}

export function createCacheEngine(config: EngineConfig): CacheEngine {
  const quotaBytes = Math.min(config.quotaBytes ?? DEFAULT_ORG_QUOTA_BYTES, DEFAULT_ORG_QUOTA_BYTES);
  const gbMonthMillicents = config.gbMonthMillicents ?? DEFAULT_GB_MONTH_MILLICENTS;
  const resolved: ResolvedEngineConfig = {
    meteringSink: config.meteringSink,
    blobStore: config.blobStore,
    metadataIndex: config.metadataIndex,
    now: config.now,
    quotaBytes,
    quotaGb: Math.max(1, Math.ceil(quotaBytes / BYTES_PER_GB)),
    gbMonthMillicents,
    signingKey: config.signingKey,
    verifyKey: config.verifyKey ?? config.signingKey,
  };
  return {
    quotaBytes,
    gbMonthMillicents,
    put: (input) => putEntry(resolved, input),
    read: (input) => readEntry(resolved, input),
    remove: (input) => removeEntry(resolved, input),
    sweep: (nowMs, origin = "manual") => sweepEntries(resolved, nowMs ?? resolved.now(), origin),
    emitHourlyMetering: (nowMs) => emitMetering(resolved, nowMs ?? resolved.now()),
    usageOf: (input) => usageSummary(resolved, input),
  };
}
