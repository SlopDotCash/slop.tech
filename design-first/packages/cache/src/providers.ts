import { Context, Effect, Layer } from "effect";
import { storageKeys, type Endpoints } from "@vc/kit";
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

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

function cacheObjectKey(namespace: string, kind: string, hash: string): string {
  return `${namespace}/${kind}/${hash}`;
}

function parseListXmlKeys(xml: string): ReadonlyArray<string> {
  const keys: Array<string> = [];
  const pattern = /<Key>([^<]+)<\/Key>/g;
  let match = pattern.exec(xml);
  while (match !== null) {
    if (match[1] !== undefined) keys.push(match[1]);
    match = pattern.exec(xml);
  }
  return keys;
}

function makeAuthHeaders(secrets: Readonly<Record<string, string>>): Record<string, string> {
  const token = secrets.R2_API_TOKEN;
  const headers: Record<string, string> = {};
  if (token !== undefined && token !== "") {
    headers.authorization = `Bearer ${token}`;
  }
  return headers;
}

export function makeCacheR2Layer(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): Layer.Layer<CacheR2> {
  const baseUrl = trimTrailingSlash(endpoints.r2);
  const bucket = secrets.CACHE_BUCKET ?? "vc-cache";
  const trustedPublicKey = secrets.CACHE_TRUSTED_PUBLIC_KEY;
  const authHeaders = makeAuthHeaders(secrets);

  const shape: CacheR2Shape = {
    put: (input) =>
      Effect.tryPromise({
        try: async () => {
          const actualSha256 = await sha256Hex(input.bytes);
          if (input.expectedSha256 !== undefined && actualSha256 !== input.expectedSha256.toLowerCase()) {
            throw Object.assign(new Error("cache digest mismatch"), { retryable: false });
          }
          const key = cacheObjectKey(input.namespace, input.kind, input.hash);
          const url = `${baseUrl}/${bucket}/${key}`;
          const headers: Record<string, string> = {
            ...authHeaders,
            "content-type": "application/octet-stream",
            "x-amz-meta-sha256": actualSha256,
            "x-amz-meta-kind": input.kind,
            "x-amz-meta-writer": input.writer ?? "Run",
          };
          if (input.manifestSignature !== undefined) {
            headers["x-amz-meta-manifest-sig"] = input.manifestSignature;
          }
          if (endpoints.storage) {
            const customMetadata = Object.fromEntries(Object.entries(headers).filter(([name]) => name.startsWith("x-amz-meta-")));
            await endpoints.storage.put("cache/" + key, input.bytes, { customMetadata });
            return { key, sha256: actualSha256, sizeBytes: input.bytes.byteLength };
          }
          const response = await globalThis.fetch(url, {
            method: "PUT",
            headers,
            body: input.bytes,
          });
          if (!response.ok) {
            const retryable = response.status >= 500 || response.status === 429;
            throw Object.assign(new Error(`r2 put failed: ${response.status}`), { retryable });
          }
          return { key, sha256: actualSha256, sizeBytes: input.bytes.byteLength };
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    get: (namespace, kind, hash, expectedSha256) =>
      Effect.tryPromise({
        try: async () => {
          const key = cacheObjectKey(namespace, kind, hash);
          const url = `${baseUrl}/${bucket}/${key}`;
          const response = endpoints.storage
            ? await endpoints.storage.get("cache/" + key).then((object) => object === null ? undefined : {
                status: 200, ok: true, arrayBuffer: () => object.arrayBuffer(),
                headers: new Headers({ ...object.customMetadata, ...(object.etag ? { etag: object.etag } : {}) }),
              })
            : await globalThis.fetch(url, { method: "GET", headers: authHeaders });
          if (!response) return undefined;
          if (response.status === 404) return undefined;
          if (!response.ok) {
            throw Object.assign(new Error(`r2 get failed: ${response.status}`), { retryable: response.status >= 500 || response.status === 429 });
          }
          const bytes = new Uint8Array(await response.arrayBuffer());
          const actualSha256 = await sha256Hex(bytes);
          const recordedMeta = response.headers.get("x-amz-meta-sha256");
          const expected = (expectedSha256 ?? recordedMeta)?.toLowerCase();
          if (expected !== undefined && expected !== "" && actualSha256 !== expected) {
            throw Object.assign(new Error("corrupt cache entry"), { retryable: false });
          }
          const writer = response.headers.get("x-amz-meta-writer") ?? "Run";
          const sig = response.headers.get("x-amz-meta-manifest-sig");
          const signedAtRaw = Number(response.headers.get("x-amz-meta-signed-at") ?? "0");
          const payload: TrustedManifestPayload = {
            namespace,
            kind,
            hash,
            sha256: actualSha256,
            sizeBytes: bytes.byteLength,
            writer,
            signedAt: Number.isFinite(signedAtRaw) ? signedAtRaw : 0,
          };
          const trusted = await verifyTrustedManifest(payload, sig, trustedPublicKey);
          return {
            key,
            bytes,
            sha256: actualSha256,
            trusted,
            etag: response.headers.get("etag") ?? undefined,
          };
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    remove: (objectKey) =>
      Effect.tryPromise({
        try: async () => {
          const clean = objectKey.replace(/^\/+/, "");
          if (endpoints.storage) return endpoints.storage.delete("cache/" + clean);
          const response = await globalThis.fetch(`${baseUrl}/${bucket}/${clean}`, {
            method: "DELETE",
            headers: authHeaders,
          });
          if (!response.ok && response.status !== 404) {
            throw Object.assign(new Error(`r2 delete failed: ${response.status}`), { retryable: response.status >= 500 || response.status === 429 });
          }
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    listKeys: (prefix) =>
      Effect.tryPromise({
        try: async () => {
          if (endpoints.storage) return (await storageKeys(endpoints.storage, "cache/" + prefix)).map((key) => key.slice("cache/".length));
          const params = new URLSearchParams({ prefix });
          const response = await globalThis.fetch(`${baseUrl}/${bucket}?${params.toString()}`, {
            method: "GET",
            headers: authHeaders,
          });
          if (response.status === 404) return [];
          if (!response.ok) {
            throw Object.assign(new Error(`r2 list failed: ${response.status}`), { retryable: response.status >= 500 || response.status === 429 });
          }
          return parseListXmlKeys(await response.text());
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),
  };

  return Layer.succeed(CacheR2, shape);
}
