import { Effect, Option, Schema } from "effect";
import { Schemas } from "../gen/cache.effect.vibe";
import { base64UrlDecode, sha256Hex, uploadBytes, verifyManifestSignature } from "./crypto.ts";

export interface BoxCacheConfig {
  readonly baseUrl: string;
  readonly token?: string;
  readonly namespace: string;
  readonly projectId: string;
  readonly trustedRun: boolean;
  readonly kind: string;
  readonly hash: string;
  readonly expectedSha256?: string;
  readonly requireTrusted?: boolean;
  readonly trustedPublicKey?: string;
}

interface CacheReceipt {
  readonly hit: true;
  readonly key: string;
  readonly sha256: string;
  readonly sizeBytes: number;
}

type RestoreResult =
  | { readonly hit: false; readonly key: string }
  | (CacheReceipt & { readonly bytes: Uint8Array; readonly trusted: boolean });

export type BoxCacheResult = CacheReceipt | RestoreResult;

export class InvalidCachePayload extends Error {}

type Environment = Readonly<Record<string, string | undefined>>;

export interface BoxCacheSettings {
  readonly cacheUrl?: string;
  readonly cacheToken?: string;
  readonly cacheTrustedPublicKey?: string;
  readonly cacheDefault?: Pick<BoxCacheConfig, "namespace" | "projectId" | "kind" | "hash" | "expectedSha256" | "requireTrusted">;
}

export function boxCacheSettings(env: Environment): BoxCacheSettings {
  return {
    cacheUrl: env.VC_CACHE_URL,
    cacheToken: env.VC_CACHE_AUTH || env.VC_CACHE_TOKEN,
    cacheTrustedPublicKey: env.VC_CACHE_TRUSTED_PUBLIC_KEY,
    cacheDefault: env.VC_CACHE_NAMESPACE && env.VC_PROJECT_ID && env.VC_CACHE_HASH ? {
      namespace: env.VC_CACHE_NAMESPACE,
      projectId: env.VC_PROJECT_ID,
      hash: env.VC_CACHE_HASH,
      kind: env.VC_CACHE_KIND || "BuildOutput",
      expectedSha256: env.VC_CACHE_SHA256 || undefined,
      requireTrusted: env.VC_CACHE_TRUSTED === "1",
    } : undefined,
  };
}

const isCacheKind = Schema.is(Schemas.Kind);

function entryOf(config: BoxCacheConfig) {
  if (config.projectId.includes("/") || !isCacheKind(config.kind)) throw new InvalidCachePayload("Invalid cache scope");
  const band = config.kind === "ProofResults" ? (config.trustedRun || config.requireTrusted ? "trusted/" : "branch/") : "";
  const artifact = `${band}${config.kind}/${config.hash}`;
  const gatewayKey = config.namespace === "public" ? artifact : `${config.projectId}/${artifact}`;
  const key = `${config.namespace}/${gatewayKey}`;
  const namespace = config.namespace === "public" ? "shared" : `org:${config.namespace}`;
  const base = config.baseUrl.replace(/\/+$/, "");
  const url = `${base}/v1/entries/${encodeURIComponent(gatewayKey)}`;
  const headers = {
    "x-cache-namespace": namespace,
    "x-cache-kind": config.kind,
    ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
    "x-cache-project-id": config.projectId,
    "x-cache-run-trusted": String(config.trustedRun),
  };
  return { key, gatewayKey, namespace, url, headers };
}

const gatewayManifest = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({
  v: Schema.Literal(1),
  namespace: Schema.NonEmptyString,
  key: Schema.NonEmptyString,
  kind: Schema.NonEmptyString,
  orgId: Schema.NonEmptyString,
  projectId: Schema.NonEmptyString,
  createdAtMs: Schema.Int,
  sha256: Schema.NonEmptyString,
  sizeBytes: Schema.Int,
})));

async function verifiedRestore(
  config: BoxCacheConfig,
  entry: ReturnType<typeof entryOf>,
  headers: Headers,
  sha256: string,
  sizeBytes: number,
): Promise<boolean> {
  if (entry.namespace === "shared" || headers.get("x-cache-writer") !== "TrustedRun") return false;
  const envelope = headers.get("x-cache-manifest");
  const payload = envelope ? base64UrlDecode(envelope) : undefined;
  if (!payload || !await verifyManifestSignature(payload, headers.get("x-cache-manifest-signature"), config.trustedPublicKey)) return false;
  const manifest = Option.getOrUndefined(gatewayManifest(new TextDecoder().decode(payload)));
  return manifest !== undefined && manifest.createdAtMs >= 0 &&
    manifest.namespace === entry.namespace && manifest.key === entry.gatewayKey && manifest.kind === config.kind &&
    manifest.orgId === config.namespace && manifest.projectId === config.projectId &&
    manifest.sha256 === sha256 && manifest.sizeBytes === sizeBytes;
}

function readEntry(config: BoxCacheConfig): Effect.Effect<RestoreResult, Error> {
  return Effect.tryPromise({
    try: async (signal): Promise<RestoreResult> => {
      const entry = entryOf(config);
      const { key, url, headers } = entry;
      const response = await globalThis.fetch(url, { headers, redirect: "error", signal });
      if (response.status !== 200) {
        await response.body?.cancel();
        if (response.status === 404 && response.headers.get("x-cache-status") === "miss") return { hit: false, key };
        throw new Error(`cache restore failed with status ${response.status}`);
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      const sha256 = await sha256Hex(bytes);
      if (!bytes.byteLength || response.headers.get("x-content-sha256") !== sha256 ||
          (config.expectedSha256 !== undefined && config.expectedSha256.toLowerCase() !== sha256)) {
        throw new Error(`cache digest mismatch for ${key}`);
      }
      if (response.headers.get("x-cache-kind") !== config.kind) throw new Error(`cache kind mismatch for ${key}`);
      const trusted = await verifiedRestore(config, entry, response.headers, sha256, bytes.byteLength);
      if (!trusted && (config.requireTrusted || (config.trustedRun && config.kind === "ProofResults"))) {
        throw new Error(`cache entry ${key} carries no valid trusted manifest signature`);
      }
      return { hit: true, key, sha256, sizeBytes: bytes.byteLength, trusted, bytes };
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  });
}

function restore(config: BoxCacheConfig): Effect.Effect<RestoreResult, Error> {
  const read = readEntry(config);
  if (config.kind !== "ProofResults" || config.trustedRun || config.requireTrusted || !config.trustedPublicKey) return read;
  return Effect.flatMap(read, (entry) => entry.hit ? Effect.succeed(entry) : readEntry({ ...config, requireTrusted: true }));
}

function save(config: BoxCacheConfig, payload: Uint8Array): Effect.Effect<CacheReceipt, Error> {
  return Effect.tryPromise({
    try: async (signal): Promise<CacheReceipt> => {
      if (!payload.byteLength) throw new InvalidCachePayload("Empty cache entry");
      if (config.requireTrusted && !config.trustedRun) throw new InvalidCachePayload("Only trusted runs may save trusted entries");
      const bytes = uploadBytes(payload);
      const sha256 = await sha256Hex(bytes);
      if (config.expectedSha256 !== undefined && config.expectedSha256.toLowerCase() !== sha256) {
        throw new InvalidCachePayload("Cache digest mismatch");
      }
      const { key, url, headers } = entryOf(config);
      const response = await globalThis.fetch(url, {
        method: "PUT",
        signal,
        headers: { ...headers, "content-type": "application/octet-stream", "x-content-sha256": sha256 },
        body: bytes,
        redirect: "error",
      });
      await response.body?.cancel();
      if (!response.ok) throw new Error(`cache save failed with status ${response.status}`);
      if (response.headers.get("x-content-sha256") !== sha256) throw new Error(`cache digest mismatch for ${key}`);
      return { hit: true, key, sha256, sizeBytes: bytes.byteLength };
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  });
}

export const box = { restore, save };
