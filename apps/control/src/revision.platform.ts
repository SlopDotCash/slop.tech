// spec/checks/index.md, "Story: Check every change"
import type { RevisionAsset } from "@vc/hosting";
import { Option, Schema } from "effect";
import { fetchWithoutRedirect } from "./fetch.platform.ts";

export const assetLimits = {
  files: 1_000,
  fileBytes: 8 * 1024 * 1024,
  siteBytes: 40 * 1024 * 1024,
  indexBytes: 512 * 1024,
  pathLength: 256,
};
export const assetPath = /^\/(?:(?!_worker\.js(?:\/|$))(?:[A-Za-z0-9_@-][A-Za-z0-9_.@-]*\/)*[A-Za-z0-9_@-][A-Za-z0-9_.@-]*|\.well-known\/agent-skills\/(?:index\.json|[a-z0-9-]+\/SKILL\.md))$/;
const Index = Schema.fromJsonString(Schema.Struct({
  sha: Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/)),
  files: Schema.Array(Schema.Struct({
    path: Schema.String.check(Schema.isMaxLength(assetLimits.pathLength), Schema.isPattern(assetPath)),
    size: Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: assetLimits.fileBytes })),
  })).check(Schema.isMaxLength(assetLimits.files)),
}));

export class InvalidManifest extends Error {}

export async function readManifest(body: NonNullable<Response["body"]>, sha: string): Promise<RevisionAsset[]> {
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
    const index = Schema.decodeUnknownOption(Index)(new TextDecoder().decode(await read(size)));
    if (Option.isNone(index) || index.value.sha !== sha) throw new InvalidManifest("Invalid asset index or Git revision");
    const { files } = index.value;
    const paths = new Set(files.map((file) => file.path));
    if (paths.size !== files.length || !paths.has("/index.html") || files.reduce((total, file) => total + file.size, 0) > assetLimits.siteBytes) {
      throw new InvalidManifest("Invalid site size or paths");
    }
    const assets: RevisionAsset[] = [];
    for (const file of files) assets.push({ path: file.path, content: await read(file.size) });
    if (chunk.length > 0 || !(await reader.read()).done) throw new InvalidManifest("Unexpected trailing data");
    return assets;
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

export async function downloadManifest(config: { readonly apiUrl: string; readonly apiKey: string }, sandbox: string, manifestPath: string, sha: string): Promise<RevisionAsset[]> {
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
  return readManifest(artifact.body, sha)
}
