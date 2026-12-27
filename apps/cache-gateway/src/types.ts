export type CacheKind =
  | "BuildOutput"
  | "InstalledPackages"
  | "PackageStore"
  | "ProofResults"
  | "Browsers"
  | "Toolchains";

export type CacheWriter = "Run" | "TrustedRun" | "Platform";

export type CachePrincipal =
  | {
      readonly kind: "run";
      readonly orgId: string;
      readonly projectId: string;
      readonly trusted: boolean;
      readonly actor: "Run" | "TrustedRun";
    }
  | {
      readonly kind: "org";
      readonly orgId: string;
      readonly projectId?: string;
      readonly trusted: boolean;
      readonly actor: "Run" | "TrustedRun";
    }
  | {
      readonly kind: "platform";
      readonly actor: "Platform";
    }
  | {
      readonly kind: "sweeper";
      readonly actor: "Sweeper";
    };

export interface CacheTokenClaims {
  readonly kind: "run" | "org" | "platform" | "sweeper";
  readonly orgId?: string;
  readonly projectId?: string;
  readonly trusted?: boolean;
  readonly exp?: number;
}

export interface CacheEntryRecord {
  readonly namespace: string;
  readonly orgId: string | null;
  readonly projectId: string | null;
  readonly key: string;
  readonly r2Key: string;
  readonly kind: CacheKind;
  readonly writer: CacheWriter;
  readonly trusted: boolean;
  readonly sha256: string;
  readonly sizeBytes: number;
  readonly createdAtMs: number;
  readonly admittedAtMs?: number;
  readonly lastAccessedAtMs: number;
  readonly ttlMs: number;
  readonly writes: number;
  readonly hits: number;
  readonly relied: number;
  readonly lent: number;
  readonly durationMs?: number;
  readonly tag?: string;
  readonly clientCi?: string;
  readonly manifestPayload?: string;
  readonly manifestSignature?: string;
}

export interface ArtifactEventRecord {
  readonly orgId: string;
  readonly recordedAtMs: number;
  readonly sessionId?: string;
  readonly source?: string;
  readonly event: string;
  readonly hash: string;
  readonly duration?: number;
}

export interface MeteringRecord {
  readonly delivery?: "pending" | "delivered";
  readonly id: string;
  readonly orgId: string;
  readonly recordedAtMs: number;
  readonly bytesUsed: number;
  readonly exactGb: number;
  readonly billedGb: number;
  readonly quotaGb: number;
  readonly hourlyMillicents: number;
  readonly gbMonthRateMillicents: number;
  readonly entryCount: number;
  readonly byProject: Readonly<Record<string, number>>;
}

export type MeteringOptions = Pick<MeteringRecord, "quotaGb" | "gbMonthRateMillicents" | "delivery">;

export function estimate(bytes: number, byProject: Readonly<Record<string, number>>, monthlyRate: number) {
  const attributed = Object.values(byProject).reduce((total, size) => total + size, 0);
  const billedGb = attributed / BYTES_PER_GB;
  return { exactGb: bytes / BYTES_PER_GB, billedGb, hourlyMillicents: billedGb * monthlyRate / HOURS_PER_MONTH };
}

export interface BlobObject {
  readonly body: Uint8Array<ArrayBuffer>;
  readonly customMetadata?: Readonly<Record<string, string>>;
}

export interface BlobHead {
  readonly size: number;
  readonly customMetadata?: Readonly<Record<string, string>>;
}

export const PART_BYTES = 8 * 1024 * 1024;

export interface UploadPart {
  readonly partNumber: number;
  readonly etag: string;
}

export interface MultipartUpload {
  uploadPart(part: number, bytes: Uint8Array): Promise<UploadPart>;
  complete(parts: UploadPart[]): Promise<{ readonly size: number }>;
  abort(): Promise<void>;
}

export interface BlobStore {
  get(key: string): Promise<BlobObject | R2ObjectLike | null>;
  createMultipartUpload?(key: string): Promise<MultipartUpload>;
  head(key: string): Promise<BlobHead | null>;
  put(
    key: string,
    value: Uint8Array,
    options?: {
      readonly customMetadata?: Readonly<Record<string, string>>;
      readonly httpMetadata?: Readonly<Record<string, string>>;
    },
  ): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface MetadataStore {
  captureHourlyUsage?(atMs: number, quotaBytes: number, options?: MeteringOptions): Promise<readonly MeteringRecord[] | void>;
  recordHourlyMetering?(atMs: number, readings: readonly MeteringRecord[]): Promise<readonly MeteringRecord[]>;
  get(namespace: string, key: string): Promise<CacheEntryRecord | null>;
  put(record: CacheEntryRecord): Promise<void>;
  delete(namespace: string, key: string): Promise<boolean>;
  listNamespace(namespace: string, projectId?: string): Promise<readonly CacheEntryRecord[]>;
  listAll(): Promise<readonly CacheEntryRecord[]>;
  recordEvent(event: ArtifactEventRecord): Promise<void>;
  listEvents(orgId?: string): Promise<readonly ArtifactEventRecord[]>;
  recordMetering(reading: MeteringRecord): Promise<void>;
  listMetering(orgId?: string): Promise<readonly MeteringRecord[]>;
  pendingMetering?(): Promise<readonly MeteringRecord[]>;
  settleMetering?(records: readonly MeteringRecord[]): Promise<void>;
}

export interface MetadataIndex extends MetadataStore {
  listUsage(namespace: string, atMs: number, projectId?: string): Promise<readonly UsageGroup[]>;
  admit(record: CacheEntryRecord, quotaBytes: number): Promise<readonly CacheEntryRecord[] | null>;
  touch(record: CacheEntryRecord, access: CacheAccess): Promise<CacheEntryRecord | null>;
  remove(record: CacheEntryRecord): Promise<boolean>;
  pendingBlobDeletes(limit: number): Promise<readonly string[]>;
  settleBlobDeletes(result: { readonly deleted: readonly string[]; readonly retry: readonly string[] }): Promise<void>;
}

export interface UsageGroup {
  readonly kind: CacheKind;
  readonly projectId: string | null;
  readonly sizeBytes: number;
  readonly entryCount: number;
}

export interface CacheAccess {
  readonly at: number;
  readonly isLent: boolean;
  readonly isRelied: boolean;
}

export interface R2ObjectLike {
  readonly size: number;
  readonly body: NonNullable<Request["body"]>;
  readonly version: string;
  readonly customMetadata?: Record<string, string>;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2BucketLike {
  createMultipartUpload(key: string): Promise<MultipartUpload>;
  get(key: string): Promise<R2ObjectLike | null>;
  head(key: string): Promise<{ readonly size: number; readonly customMetadata?: Record<string, string> } | null>;
  put(
    key: string,
    value: Uint8Array | ArrayBuffer,
    options?: { readonly customMetadata?: Record<string, string>; readonly httpMetadata?: Record<string, string> },
  ): Promise<unknown>;
  delete(key: string): Promise<void>;
}

export interface KvNamespaceLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
  list(options?: { readonly prefix?: string; readonly cursor?: string }): Promise<{
    readonly keys: readonly { readonly name: string }[];
    readonly list_complete?: boolean;
    readonly cursor?: string;
  }>;
}

export interface D1PreparedStatementLike {
  bind(...values: unknown[]): D1PreparedStatementLike;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ readonly results: readonly T[] }>;
  run(): Promise<unknown>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatementLike;
  batch<T>(statements: readonly D1PreparedStatementLike[]): Promise<readonly { readonly results: readonly T[] }[]>;
}

export interface ExecutionContextLike {
  waitUntil(promise: Promise<unknown>): void;
}

export interface ScheduledEventLike {
  readonly scheduledTime?: number;
  readonly cron?: string;
}

export interface CacheGatewayEnv {
  readonly CACHE_BUCKET?: R2BucketLike;
  readonly CACHE_DB?: D1DatabaseLike;
  readonly CACHE_KV?: KvNamespaceLike;
  readonly AUTH_SECRET?: string;
  readonly TRUSTED_SIGNING_KEY?: string;
  readonly TRUSTED_VERIFY_KEY?: string;
  readonly QUOTA_BYTES?: string | number;
  readonly GB_MONTH_MILLICENTS?: string | number;
  readonly METERING_SINK_URL?: string;
  readonly METERING_TOKEN?: string;
  readonly blobStore?: BlobStore;
  readonly metadataIndex?: MetadataIndex;
  readonly now?: () => number;
  readonly onMetering?: (records: readonly MeteringRecord[]) => Promise<void> | void;
  readonly tokenResolver?: (token: string) => Promise<CachePrincipal | null> | CachePrincipal | null;
}

export const DAY_MS = 86_400_000;
export const SHORT_LIFE_DAYS = 14;
export const LONG_LIFE_DAYS = 30;
export const SHORT_LIFE_MS = SHORT_LIFE_DAYS * DAY_MS;
export const LONG_LIFE_MS = LONG_LIFE_DAYS * DAY_MS;
export const BYTES_PER_GB = 1024 * 1024 * 1024;
export const DEFAULT_ORG_QUOTA_GB = 20;
export const DEFAULT_ORG_QUOTA_BYTES = DEFAULT_ORG_QUOTA_GB * BYTES_PER_GB;
export const DEFAULT_GB_MONTH_MILLICENTS = 1_500;
export const HOURS_PER_MONTH = 720;
export const METERING_PAGE = 256;
export const SHARED_NAMESPACE = "shared";

export const VALID_CACHE_KINDS: ReadonlySet<CacheKind> = new Set([
  "BuildOutput",
  "InstalledPackages",
  "PackageStore",
  "ProofResults",
  "Browsers",
  "Toolchains",
]);

export function isCacheKind(value: string): value is CacheKind {
  return VALID_CACHE_KINDS.has(value as CacheKind);
}

export function isShareableKind(kind: CacheKind): boolean {
  return kind === "PackageStore" || kind === "Toolchains";
}

export function ttlMsFor(kind: CacheKind): number {
  return kind === "BuildOutput" || kind === "InstalledPackages" ? SHORT_LIFE_MS : LONG_LIFE_MS;
}

export function isExpired(record: CacheEntryRecord, nowMs: number): boolean {
  return nowMs - record.lastAccessedAtMs >= ttlMsFor(record.kind);
}

export function lruOrder(a: CacheEntryRecord, b: CacheEntryRecord): number {
  return a.lastAccessedAtMs - b.lastAccessedAtMs || a.createdAtMs - b.createdAtMs || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

export function orgNamespace(orgId: string): string {
  return `org:${orgId}`;
}

export function parseNamespace(raw: string):
  | { readonly kind: "shared"; readonly namespace: string; readonly orgId: null }
  | { readonly kind: "org"; readonly namespace: string; readonly orgId: string }
  | null {
  if (raw === SHARED_NAMESPACE) return { kind: "shared", namespace: SHARED_NAMESPACE, orgId: null };
  if (raw.startsWith("org:")) {
    const orgId = raw.slice(4);
    if (/^[A-Za-z0-9._-]{1,64}$/.test(orgId)) {
      return { kind: "org", namespace: raw, orgId };
    }
  }
  return null;
}
