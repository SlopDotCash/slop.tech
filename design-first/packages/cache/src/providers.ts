import { Context, Effect, Layer } from "effect";
import { BundleRefused, bundleStoreOf, dropBundle, ids, sendS3, storageKeys } from "@vc/kit";
import type { BundleStore, Endpoints } from "@vc/kit";
import { sha256Hex, verifyTrustedManifest, type TrustedManifestPayload } from "./crypto.ts";

export interface StoredCacheObject {
  readonly key: string;
  readonly bytes: Uint8Array;
  readonly sha256: string;
  readonly trusted: boolean;
  readonly etag: string | undefined;
}

export interface PutCacheObjectInput {
  readonly namespace: string;
  readonly kind: string;
  readonly hash: string;
  readonly bytes: Uint8Array;
  readonly expectedSha256?: string;
  readonly writer?: string;
  readonly manifestSignature?: string;
}

export interface CacheR2Shape {
  readonly put: (input: PutCacheObjectInput) => Effect.Effect<{ readonly key: string; readonly sha256: string; readonly sizeBytes: number }, { readonly retryable: boolean }>;
  readonly get: (namespace: string, kind: string, hash: string, expectedSha256?: string) => Effect.Effect<StoredCacheObject | undefined, { readonly retryable: boolean }>;
  readonly remove: (objectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly listKeys: (prefix: string) => Effect.Effect<ReadonlyArray<string>, { readonly retryable: boolean }>;
}

export class CacheR2 extends Context.Service<CacheR2, CacheR2Shape>()("@vc/cache/CacheR2") {}

const segment = /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*$/;

function cacheObjectKey(namespace: string, kind: string, hash: string): string {
  if (![namespace, kind, hash].every((part) => segment.test(part))) {
    throw new BundleRefused("invalid cache path", false);
  }
  return `${namespace}/${kind}/${hash}`;
}

/** @throws {never} */
export function ownCacheKey(scope: string, kind: string, key: string): boolean {
  const [namespace, storedKind, hash, extra] = key.split("/");
  return namespace === scope && (scope === "public" || ids.parse("OrgId", scope) !== undefined) &&
    storedKind === kind && hash !== undefined && segment.test(hash) && extra === undefined;
}

/** @throws {never} */
export function checksKey(scope: string, key: string): boolean {
  const [checks, org, project, sha, file, extra] = key.split("/");
  return checks === "checks" && org === scope && ids.parse("OrgId", org) !== undefined && ids.parse("ProjectId", project) !== undefined &&
    sha !== undefined && /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/.test(sha) && file !== undefined && /^[a-z]+-[0-9a-f]{16}(?:\.trusted)?\.json$/.test(file) && extra === undefined;
}

function requireSuccess(response: Response): void {
  const status = response.status;
  if (!response.ok) throw new BundleRefused(`R2 cache request failed (${status})`, status === 408 || status === 429 || status >= 500);
}

export function makeCacheR2Layer(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): Layer.Layer<CacheR2> {
  const wiring = bundleStoreOf(secrets, endpoints);
  const trustedPublicKey = secrets.CACHE_TRUSTED_PUBLIC_KEY;
  const withStore = <A>(run: (store: BundleStore) => Promise<A>) =>
    wiring.kind === "unwired"
      ? Effect.fail({ retryable: false })
      : Effect.tryPromise({
          try: () => run(wiring.store),
          catch: (error) => ({ retryable: error instanceof BundleRefused ? error.retryable : true }),
        });

  const shape: CacheR2Shape = {
    put: (input) => withStore(async (store) => {
      const key = cacheObjectKey(input.namespace, input.kind, input.hash);
      const bytes = Uint8Array.from(input.bytes);
      const sha256 = await sha256Hex(bytes);
      if (input.expectedSha256 !== undefined && sha256 !== input.expectedSha256.toLowerCase()) {
        throw new BundleRefused("cache digest mismatch", false);
      }
      const customMetadata = {
        "x-amz-meta-sha256": sha256,
        "x-amz-meta-kind": input.kind,
        "x-amz-meta-writer": input.writer ?? "Run",
        ...(input.manifestSignature === undefined ? {} : { "x-amz-meta-manifest-sig": input.manifestSignature }),
      };
      if ("storage" in store) {
        await store.storage.put("cache/" + key, bytes, { customMetadata });
      } else {
        requireSuccess(await sendS3(store, "PUT", `${store.bucket}/${key}`, bytes, { "content-type": "application/octet-stream", ...customMetadata }));
      }
      return { key, sha256, sizeBytes: bytes.byteLength };
    }),

    get: (namespace, kind, hash, expectedSha256) => withStore(async (store) => {
      const key = cacheObjectKey(namespace, kind, hash);
      const response = "storage" in store ? await store.storage.get("cache/" + key) : await sendS3(store, "GET", `${store.bucket}/${key}`);
      if (!response || ("status" in response && response.status === 404)) return undefined;
      if ("status" in response) requireSuccess(response);
      const headers = "headers" in response ? response.headers : new Headers({ ...response.customMetadata, ...(response.etag ? { etag: response.etag } : {}) });
      const bytes = new Uint8Array(await response.arrayBuffer());
      const sha256 = await sha256Hex(bytes);
      const recorded = headers.get("x-amz-meta-sha256");
      if ((expectedSha256 !== undefined && sha256 !== expectedSha256.toLowerCase()) || (recorded !== null && sha256 !== recorded.toLowerCase())) {
        throw new BundleRefused("corrupt cache entry", false);
      }
      const payload: TrustedManifestPayload = {
        namespace, kind, hash, sha256, sizeBytes: bytes.byteLength,
        writer: headers.get("x-amz-meta-writer") ?? "Run",
        signedAt: Number(headers.get("x-amz-meta-signed-at") ?? "0"),
      };
      const signature = headers.get("x-amz-meta-manifest-sig");
      const trusted = Number.isFinite(payload.signedAt) && await verifyTrustedManifest(payload, signature, trustedPublicKey);
      return { key, bytes, sha256, trusted, etag: headers.get("etag") ?? undefined };
    }),

    remove: (key) => withStore((store) => dropBundle(store, "storage" in store && !key.startsWith("checks/") ? "cache/" + key : key)),

    listKeys: (prefix) => withStore(async (store) => {
      if ("storage" in store) return prefix.startsWith("checks/") ? storageKeys(store.storage, prefix) : (await storageKeys(store.storage, "cache/" + prefix)).map((key) => key.slice("cache/".length));
      const params = new URLSearchParams({ prefix });
      const response = await sendS3(store, "GET", `${store.bucket}?${params.toString()}`);
      if (response.status === 404) return [];
      requireSuccess(response);
      return Array.from((await response.text()).matchAll(/<Key>([^<]+)<\/Key>/g), (match) => match[1] ?? "");
    }),
  };

  return Layer.succeed(CacheR2, shape);
}
