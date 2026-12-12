import { Effect } from "effect";
import { sha256Hex, verifyTrustedManifest, type TrustedManifestPayload } from "./crypto.ts";

export interface BoxCacheConfig {
  readonly baseUrl: string;
  readonly token?: string;
  readonly namespace: string;
  readonly kind: string;
  readonly hash: string;
  readonly expectedSha256?: string;
  readonly requireTrusted?: boolean;
  readonly trustedPublicKey?: string;
  readonly payload?: Uint8Array;
  readonly onRestored?: (bytes: Uint8Array, sha256: string) => void;
}

export interface BoxCacheResult {
  readonly hit: boolean;
  readonly key: string;
  readonly sha256?: string;
  readonly sizeBytes?: number;
  readonly trusted?: boolean;
}

function readEnv(name: string): string | undefined {
  const proc = (globalThis as { readonly process?: { readonly env?: Readonly<Record<string, string | undefined>> } }).process;
  const value = proc?.env?.[name];
  return value !== undefined && value !== "" ? value : undefined;
}

function buildAuthHeaders(token?: string): Record<string, string> {
  return token !== undefined && token !== "" ? { authorization: `Bearer ${token}` } : {};
}

export function restoreFromGateway(config: BoxCacheConfig): Effect.Effect<BoxCacheResult, Error> {
  return Effect.tryPromise({
    try: async () => {
      const base = config.baseUrl.replace(/\/+$/, "");
      const key = `${config.namespace}/${config.kind}/${config.hash}`;
      const url = `${base}/v1/cache/${encodeURIComponent(config.namespace)}/${encodeURIComponent(config.kind)}/${encodeURIComponent(config.hash)}`;
      const response = await globalThis.fetch(url, {
        method: "GET",
        headers: buildAuthHeaders(config.token),
      });
      if (response.status === 404) {
        return { hit: false, key };
      }
      if (!response.ok) {
        throw new Error(`cache restore failed with status ${response.status}`);
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      const actualSha256 = await sha256Hex(bytes);
      const headerSha = response.headers.get("x-cache-sha256") ?? response.headers.get("x-amz-meta-sha256");
      const expected = (config.expectedSha256 ?? headerSha)?.toLowerCase();
      if (expected !== undefined && expected !== "" && actualSha256 !== expected) {
        throw new Error(`cache digest mismatch for ${key}`);
      }
      const writer = response.headers.get("x-cache-writer") ?? response.headers.get("x-amz-meta-writer") ?? "Run";
      const sig = response.headers.get("x-cache-manifest-signature") ?? response.headers.get("x-amz-meta-manifest-sig");
      const trusted = writer === "TrustedRun";
      if (config.requireTrusted === true) {
        if (!trusted) {
          throw new Error(`cache entry ${key} is not from a trusted run`);
        }
        if (config.trustedPublicKey !== undefined && config.trustedPublicKey !== "") {
          if (sig === null || sig === "") {
            throw new Error(`cache entry ${key} missing trusted manifest signature`);
          }
          const signedAt = Number(response.headers.get("x-cache-signed-at") ?? "0");
          const manifest: TrustedManifestPayload = {
            namespace: config.namespace,
            kind: config.kind,
            hash: config.hash,
            sha256: actualSha256,
            sizeBytes: bytes.byteLength,
            writer,
            signedAt: Number.isFinite(signedAt) ? signedAt : 0,
          };
          const valid = await verifyTrustedManifest(manifest, sig, config.trustedPublicKey);
          if (!valid) {
            throw new Error(`cache entry ${key} failed Ed25519 manifest verification`);
          }
        }
      }
      config.onRestored?.(bytes, actualSha256);
      return { hit: true, key, sha256: actualSha256, sizeBytes: bytes.byteLength, trusted };
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  });
}

export function saveToGateway(config: BoxCacheConfig): Effect.Effect<BoxCacheResult, Error> {
  return Effect.tryPromise({
    try: async () => {
      const bytes = config.payload ?? new Uint8Array();
      const sha256 = await sha256Hex(bytes);
      const base = config.baseUrl.replace(/\/+$/, "");
      const key = `${config.namespace}/${config.kind}/${config.hash}`;
      const url = `${base}/v1/cache/${encodeURIComponent(config.namespace)}/${encodeURIComponent(config.kind)}/${encodeURIComponent(config.hash)}`;
      const response = await globalThis.fetch(url, {
        method: "PUT",
        headers: {
          ...buildAuthHeaders(config.token),
          "content-type": "application/octet-stream",
          "x-cache-sha256": sha256,
        },
        body: bytes,
      });
      if (!response.ok) {
        throw new Error(`cache save failed with status ${response.status}`);
      }
      return { hit: true, key, sha256, sizeBytes: bytes.byteLength };
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  });
}

function configFromEnv(): BoxCacheConfig | undefined {
  const baseUrl = readEnv("VC_CACHE_URL") ?? readEnv("VC_R2_ENDPOINT");
  const namespace = readEnv("VC_CACHE_NAMESPACE");
  const kind = readEnv("VC_CACHE_KIND") ?? "BuildOutput";
  const hash = readEnv("VC_CACHE_HASH");
  if (baseUrl === undefined || namespace === undefined || hash === undefined) return undefined;
  return {
    baseUrl,
    token: readEnv("VC_CACHE_TOKEN"),
    namespace,
    kind,
    hash,
    expectedSha256: readEnv("VC_CACHE_SHA256"),
    requireTrusted: readEnv("VC_CACHE_TRUSTED") === "1",
    trustedPublicKey: readEnv("VC_CACHE_TRUSTED_PUBLIC_KEY"),
  };
}

export function createBoxCache(config: BoxCacheConfig): {
  readonly restore: Effect.Effect<BoxCacheResult, Error>;
  readonly save: Effect.Effect<BoxCacheResult, Error>;
} {
  return {
    restore: restoreFromGateway(config),
    save: saveToGateway(config),
  };
}

export const box: { readonly restore: Effect.Effect<void>; readonly save: Effect.Effect<void> } = {
  restore: Effect.suspend(() => {
    const cfg = configFromEnv();
    if (cfg === undefined) return Effect.void;
    return restoreFromGateway(cfg).pipe(Effect.asVoid, Effect.catch(() => Effect.void));
  }),
  save: Effect.suspend(() => {
    const cfg = configFromEnv();
    if (cfg === undefined) return Effect.void;
    return saveToGateway(cfg).pipe(Effect.asVoid, Effect.catch(() => Effect.void));
  }),
};
