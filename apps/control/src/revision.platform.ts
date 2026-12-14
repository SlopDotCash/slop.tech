// spec/checks/index.md, "Story: Check every change"
import type { R2ObjectBody } from "@cloudflare/workers-types";
import type { RevisionAsset, RevisionServer } from "@vc/hosting";
import { Buffer } from "node:buffer";
import { Option, Schema } from "effect";
import { fetchWithoutRedirect } from "./fetch.platform.ts";
import { digest } from "./edge.web.ts";

export const assetLimits = {
  files: 1_000,
  fileBytes: 8 * 1024 * 1024,
  siteBytes: 40 * 1024 * 1024,
  serverBytes: 10 * 1024 * 1024,
  indexBytes: 512 * 1024,
  pathLength: 256,
};
export const assetPath = /^\/(?:(?!_worker\.js(?:\/|$))(?:[A-Za-z0-9_@-][A-Za-z0-9_.@-]*\/)*[A-Za-z0-9_@-][A-Za-z0-9_.@-]*|\.well-known\/agent-skills\/(?:index\.json|[a-z0-9-]+\/SKILL\.md))$/;
const BindingName = Schema.String.check(Schema.isPattern(/^(?!ASSETS$)[A-Z][A-Z0-9_]{0,62}$/))
const Index = Schema.fromJsonString(Schema.Struct({
  sha: Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/)),
  server: Schema.optionalKey(Schema.Struct({
    mode: Schema.Literals(["api", "worker"]),
    database: BindingName,
    buckets: Schema.Array(BindingName).check(Schema.isMaxLength(4)),
    size: Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: assetLimits.serverBytes })),
    sha256: Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/)),
  })),
  files: Schema.Array(Schema.Struct({
    path: Schema.String.check(Schema.isMaxLength(assetLimits.pathLength), Schema.isPattern(assetPath)),
    size: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: assetLimits.fileBytes })),
  })).check(Schema.isMaxLength(assetLimits.files)),
}));

type Manifest = { readonly assets: RevisionAsset[]; readonly server?: RevisionServer };

export class InvalidManifest extends Error {}

/** @throws {never} */
export function applicationResourceName() {
  return "slop-" + crypto.randomUUID()
}

export async function readManifest(body: NonNullable<Response["body"]> | R2ObjectBody["body"], sha: string): Promise<Manifest> {
  const reader = body.getReader();
  let chunk: Uint8Array = new Uint8Array();
  async function read(size: number) {
    const bytes = new Uint8Array(size);
    let offset = 0;
    while (offset < size) {
      if (chunk.length === 0) {
        const next = await reader.read();
        if (next.done || !(next.value instanceof Uint8Array)) throw new InvalidManifest("Incomplete build artifact");
        chunk = next.value;
      }
      const length = Math.min(size - offset, chunk.length);
      bytes.set(chunk.subarray(0, length), offset);
      chunk = chunk.subarray(length);
      offset += length;
    }
    return bytes;
  }
  try {
    const size = new DataView((await read(4)).buffer).getUint32(0);
    if (size > assetLimits.indexBytes) throw new InvalidManifest("Oversized asset index");
    const index = Schema.decodeUnknownOption(Index)(new TextDecoder().decode(await read(size)), { onExcessProperty: "error" });
    if (Option.isNone(index) || index.value.sha !== sha) throw new InvalidManifest("Invalid asset index or Git revision");
    const { files, server } = index.value;
    const paths = new Set(files.map((file) => file.path));
    if (paths.size !== files.length || !paths.has("/index.html") || files.reduce((total, file) => total + file.size, 0) > assetLimits.siteBytes) {
      throw new InvalidManifest("Invalid site size or paths");
    }
    if (files.some(({ path }) => path.startsWith("/server/") || path === "/notify.js" || path.endsWith(".map"))) {
      throw new InvalidManifest("Private files in public assets");
    }
    const assets: RevisionAsset[] = [];
    for (const file of files) assets.push({ path: file.path, content: await read(file.size) });
    const code = server ? await read(server.size) : undefined;
    if (chunk.length > 0 || !(await reader.read()).done) throw new InvalidManifest("Unexpected trailing data");
    if (!server || !code) return { assets };
    if (await digest("sha256", code) !== `sha256:${server.sha256}`) throw new InvalidManifest("Server digest mismatch");
    const { mode, database, buckets } = server;
    if (new Set([database, ...buckets]).size !== buckets.length + 1) throw new InvalidManifest("Duplicate application binding");
    return { assets, server: { code, mode, database, buckets } };
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function downloadManifest(config: { readonly apiUrl: string; readonly apiKey: string }, sandbox: string, manifestPath: string, sha: string): Promise<Manifest> {
  return readManifest(await artifactBody(config, sandbox, manifestPath), sha)
}

export function encodeManifest(sha: string, assets: readonly RevisionAsset[]): Uint8Array<ArrayBuffer> {
  const files = assets.map(({ path, content }) => ({ path, size: content.byteLength }))
  const index = new TextEncoder().encode(JSON.stringify({ sha, files }))
  const result = new Uint8Array(4 + index.byteLength + files.reduce((sum, file) => sum + file.size, 0))
  new DataView(result.buffer).setUint32(0, index.byteLength)
  result.set(index, 4)
  let offset = 4 + index.byteLength
  for (const { content } of assets) {
    result.set(content, offset)
    offset += content.byteLength
  }
  return result
}

export async function nativeAssets(body: R2ObjectBody["body"], sha: string) {
  const { assets, server } = await readManifest(body, sha)
  if (server) throw new InvalidManifest("Unexpected backend in native package")
  return assets.map(({ path, content }) => ({ path, base64: Buffer.from(content).toString("base64") }))
}

async function artifactBody(config: { readonly apiUrl: string; readonly apiKey: string }, sandbox: string, manifestPath: string) {
  const base = config.apiUrl.replace(/\/+$/, "")
  const signed = await fetchWithoutRedirect(`${base}/sandboxes/${encodeURIComponent(sandbox)}/files/download-url`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ path: manifestPath, ttlSeconds: 60 }),
  })
  const Download = Schema.Struct({ url: Schema.String, method: Schema.Literal("GET"), path: Schema.Literal(manifestPath) })
  const url = signed.ok ? Schema.decodeUnknownOption(Download)(await signed.json()) : Option.none()
  if (Option.isNone(url)) throw new Error("Boat did not authorize the artifact download")
  const target = new URL(url.value.url)
  if (target.protocol !== "https:" && !(target.protocol === "http:" && new URL(base).origin === target.origin)) {
    throw new Error("Invalid Boat artifact URL")
  }
  if (target.username || target.password) throw new Error("Invalid Boat artifact credentials")
  const artifact = await fetchWithoutRedirect(target)
  if (!artifact.ok || artifact.body === null) throw new Error("Boat artifact download failed")
  return artifact.body
}

export async function downloadArtifact(config: { readonly apiUrl: string; readonly apiKey: string }, sandbox: string, manifestPath: string, limit: number): Promise<Uint8Array<ArrayBuffer>> {
  const body = await artifactBody(config, sandbox, manifestPath)
  const reader = body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const chunk = await reader.read()
      if (chunk.done) {
        const result = new Uint8Array(size)
        let offset = 0
        for (const bytes of chunks) {
          result.set(bytes, offset)
          offset += bytes.byteLength
        }
        return result
      }
      const bytes: unknown = chunk.value
      if (!(bytes instanceof Uint8Array)) throw new Error("Boat artifact stream did not return bytes")
      size += bytes.byteLength
      if (size > limit) throw new Error("Boat artifact is too large")
      chunks.push(bytes)
    }
  } finally {
    await reader.cancel().catch(() => undefined)
  }
}
