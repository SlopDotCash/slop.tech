import { Context, Effect, Layer } from "effect";
import type { Endpoints } from "@vc/kit";
import { sha256Hex, uploadBytes, verifyTrustedManifest, type TrustedManifestPayload } from "./crypto.ts";

export interface StoredCacheObject {
  readonly key: string;
  readonly bytes: Uint8Array;
  readonly sha256: string;
  readonly trusted: boolean;
  readonly etag: string | undefined;
}

export type PutCacheObjectInput = Pick<TrustedManifestPayload, "namespace" | "kind" | "hash"> & {
  readonly bytes: Uint8Array;
  readonly expectedSha256?: string;
} & (
  | { readonly writer?: "Run"; readonly signedAt?: never; readonly manifestSignature?: never }
  | { readonly writer: "TrustedRun"; readonly signedAt: number; readonly manifestSignature: string }
);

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

  const verified = (manifest: TrustedManifestPayload, signature: string | null) =>
    Number.isSafeInteger(manifest.signedAt) && manifest.signedAt > 0 &&
    verifyTrustedManifest(manifest, signature, trustedPublicKey);

  const shape: CacheR2Shape = {
    put: (input) =>
      Effect.tryPromise({
        try: async (signal) => {
          const { namespace, kind, hash, writer = "Run", signedAt, manifestSignature, expectedSha256, bytes: payload } = input;
          if (!(payload instanceof Uint8Array) || payload.byteLength === 0) {
            throw Object.assign(new Error("missing cache bytes"), { retryable: false });
          }
          const bytes = uploadBytes(payload);
          const actualSha256 = await sha256Hex(bytes);
          if (expectedSha256 !== undefined && actualSha256 !== expectedSha256.toLowerCase()) {
            throw Object.assign(new Error("cache digest mismatch"), { retryable: false });
          }
          const key = cacheObjectKey(namespace, kind, hash);
          const url = `${baseUrl}/${bucket}/${key}`;
          const headers: Record<string, string> = {
            ...authHeaders,
            "content-type": "application/octet-stream",
            "x-amz-meta-sha256": actualSha256,
            "x-amz-meta-kind": kind,
            "x-amz-meta-writer": writer,
          };
          if ("trusted" in input || writer !== "Run" || signedAt !== undefined || manifestSignature !== undefined) {
            if (writer !== "TrustedRun" || signedAt === undefined || !manifestSignature ||
              !(await verified({ namespace, kind, hash, sha256: actualSha256, sizeBytes: bytes.byteLength, writer, signedAt }, manifestSignature))) {
              throw Object.assign(new Error("invalid cache manifest"), { retryable: false });
            }
            headers["x-amz-meta-signed-at"] = String(signedAt);
            headers["x-amz-meta-manifest-sig"] = manifestSignature;
          }
          const response = await globalThis.fetch(url, {
            method: "PUT",
            signal,
            headers,
            body: bytes,
            redirect: "error",
          });
          await response.body?.cancel();
          if (!response.ok) {
            const retryable = response.status >= 500 || response.status === 429;
            throw Object.assign(new Error(`r2 put failed: ${response.status}`), { retryable });
          }
          return { key, sha256: actualSha256, sizeBytes: bytes.byteLength };
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    get: (namespace, kind, hash, expectedSha256) =>
      Effect.tryPromise({
        try: async (signal) => {
          const key = cacheObjectKey(namespace, kind, hash);
          const url = `${baseUrl}/${bucket}/${key}`;
          const response = await globalThis.fetch(url, { method: "GET", signal, headers: authHeaders, redirect: "error" });
          if (response.status !== 200) {
            await response.body?.cancel();
            if (response.status === 404) return undefined;
            throw Object.assign(new Error(`r2 get failed: ${response.status}`), { retryable: response.status >= 500 || response.status === 429 });
          }
          const bytes = new Uint8Array(await response.arrayBuffer());
          const actualSha256 = await sha256Hex(bytes);
          const writer = response.headers.get("x-amz-meta-writer");
          if (bytes.byteLength === 0 || response.headers.get("x-amz-meta-kind") !== kind ||
            (writer !== "Run" && writer !== "TrustedRun") ||
            response.headers.get("x-amz-meta-sha256")?.toLowerCase() !== actualSha256 ||
            (expectedSha256 !== undefined && expectedSha256.toLowerCase() !== actualSha256)) {
            throw Object.assign(new Error("corrupt cache entry"), { retryable: false });
          }
          const sig = response.headers.get("x-amz-meta-manifest-sig");
          const timestamp = response.headers.get("x-amz-meta-signed-at");
          const signedAt = Number(timestamp);
          const trusted = timestamp === String(signedAt) && await verified({
            namespace, kind, hash, sha256: actualSha256, sizeBytes: bytes.byteLength, writer, signedAt,
          }, sig);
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
        try: async (signal) => {
          const clean = objectKey.replace(/^\/+/, "");
          const response = await globalThis.fetch(`${baseUrl}/${bucket}/${clean}`, {
            method: "DELETE",
            headers: authHeaders,
            signal,
            redirect: "error",
          });
          await response.body?.cancel();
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
        try: async (signal) => {
          const params = new URLSearchParams({ prefix });
          const response = await globalThis.fetch(`${baseUrl}/${bucket}?${params.toString()}`, {
            method: "GET",
            headers: authHeaders,
            signal,
            redirect: "error",
          });
          if (!response.ok) await response.body?.cancel();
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
