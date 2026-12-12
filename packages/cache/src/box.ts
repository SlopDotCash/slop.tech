import { Effect, Option, Schema } from "effect";
import { base64UrlDecode, sha256Hex, verifyManifestSignature } from "./crypto.ts";

export interface BoxCacheConfig {
  readonly baseUrl: string;
  readonly token?: string;
  readonly namespace: string;
  readonly projectId?: string;
  readonly trustedRun?: boolean;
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

function entryOf(config: BoxCacheConfig) {
  const key = `${config.namespace}/${config.kind}/${config.hash}`;
  const gatewayKey = `${config.kind}/${config.hash}`;
  const namespace = config.namespace === "public" ? "shared" : `org:${config.namespace}`;
  const base = config.baseUrl.replace(/\/+$/, "");
  const url = `${base}/v1/entries/${encodeURIComponent(gatewayKey)}`;
  const headers = {
    "x-cache-namespace": namespace,
    "x-cache-kind": config.kind,
    ...(config.token ? { authorization: `Bearer ${config.token}` } : {}),
    ...(config.projectId ? { "x-cache-project-id": config.projectId } : {}),
    ...(config.trustedRun !== undefined ? { "x-cache-run-trusted": String(config.trustedRun) } : {}),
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

export function restoreFromGateway(config: BoxCacheConfig): Effect.Effect<BoxCacheResult, Error> {
  return Effect.tryPromise({
    try: async () => {
      const entry = entryOf(config);
      const { key, url, headers } = entry;
      const response = await globalThis.fetch(url, { headers, redirect: "error" });
      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 404) return { hit: false, key };
        throw new Error(`cache restore failed with status ${response.status}`);
      }
      const bytes = new Uint8Array(await response.arrayBuffer());
      const sha256 = await sha256Hex(bytes);
      if (response.headers.get("x-content-sha256") !== sha256 ||
          (config.expectedSha256 !== undefined && config.expectedSha256.toLowerCase() !== sha256)) {
        throw new Error(`cache digest mismatch for ${key}`);
      }
      if (response.headers.get("x-cache-kind") !== config.kind) throw new Error(`cache kind mismatch for ${key}`);
      const trusted = await verifiedRestore(config, entry, response.headers, sha256, bytes.byteLength);
      if (!trusted && (config.requireTrusted || (config.trustedRun && config.kind === "ProofResults"))) {
        throw new Error(`cache entry ${key} carries no valid trusted manifest signature`);
      }
      config.onRestored?.(bytes, sha256);
      return { hit: true, key, sha256, sizeBytes: bytes.byteLength, trusted };
    },
    catch: (error) => (error instanceof Error ? error : new Error(String(error))),
  });
}

export function saveToGateway(config: BoxCacheConfig): Effect.Effect<BoxCacheResult, Error> {
  return Effect.tryPromise({
    try: async () => {
      const bytes = config.payload ?? new Uint8Array();
      const sha256 = await sha256Hex(bytes);
      const { key, url, headers } = entryOf(config);
      const response = await globalThis.fetch(url, {
        method: "PUT",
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

function configFromEnv(): BoxCacheConfig | undefined {
  const baseUrl = readEnv("VC_CACHE_URL");
  const namespace = readEnv("VC_CACHE_NAMESPACE");
  const kind = readEnv("VC_CACHE_KIND") ?? "BuildOutput";
  const hash = readEnv("VC_CACHE_HASH");
  if (baseUrl === undefined || namespace === undefined || hash === undefined) return undefined;
  return {
    baseUrl,
    token: readEnv("VC_CACHE_TOKEN") ?? readEnv("VC_CACHE_AUTH"),
    projectId: readEnv("VC_PROJECT_ID"),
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
