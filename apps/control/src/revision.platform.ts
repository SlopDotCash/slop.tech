// spec/checks/index.md, "Story: Check every change"
import { matchesPreviewResponse, mayCarryDownloads, mayProbePreview } from "@vc/checks";
import type { PreviewInvocation } from "@vc/hosting";
import type { R2ObjectBody } from "@cloudflare/workers-types";
import { fetchWithoutRedirect, AppResources, CompilerFinding, isBundleImport, maxExpectations, RuleEvidenceList, ruleEvidenceBytes, TestFinding, ExplorationIssue, RevisionServerIssue, ServerProbe, SourceRevisionSchema, stageSeconds, type RevisionAsset, type RevisionServer } from "@vc/kit";
import { Buffer } from "node:buffer";
import { Option, Schema } from "effect";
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
const Index = Schema.fromJsonString(Schema.Struct({
  sha: Schema.String.check(Schema.isPattern(/^[a-f0-9]{40}$/)),
  server: Schema.optionalKey(Schema.Struct({
    mode: Schema.Literals(["api", "worker"]),
    ...AppResources.fields,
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

export const probePositionsBytes = maxExpectations * (String(maxExpectations).length + 1);
const receiptBytes = 4096;
export const checkArtifactBytes = assetLimits.siteBytes + assetLimits.serverBytes + assetLimits.indexBytes + 4 + receiptBytes + ruleEvidenceBytes + 1;
const CheckReceipt = Schema.fromJsonString(Schema.Struct({
  request: Schema.NonEmptyString, sha: SourceRevisionSchema.fields.sha, branch: Schema.NonEmptyString,
  rules: Schema.optionalKey(RuleEvidenceList),
  seconds: Schema.Array(stageSeconds).check(Schema.isMaxLength(10)), failedSeconds: Schema.optional(stageSeconds),
  issue: Schema.optional(Schema.Union([RevisionServerIssue, ExplorationIssue, Schema.Literals(["staleLockfile", "unsupportedToolchain", "contractTools", "unproved"])])),
  setupFailure: Schema.optional(Schema.Literal("deadline")),
  probe: Schema.optional(ServerProbe),
  compiler: Schema.optional(CompilerFinding),
  testFinding: Schema.optional(TestFinding),
}));

export async function readCheckArtifact(bytes: Uint8Array<ArrayBuffer>, expected: {
  readonly request: string; readonly sha: string; readonly branch: string; readonly conclusion: "success" | "failure";
}) {
  const end = bytes.indexOf(10);
  if (end < 1 || end > receiptBytes + probePositionsBytes + ruleEvidenceBytes) throw new InvalidManifest("Invalid check receipt size");
  const receipt = Schema.decodeUnknownSync(CheckReceipt)(new TextDecoder().decode(bytes.subarray(0, end)));
  const { seconds, failedSeconds, setupFailure, issue, probe, compiler, testFinding, rules } = receipt;
  const ruleBytes = rules ? Buffer.byteLength(JSON.stringify(rules)) : 0;
  if (end > receiptBytes + ruleBytes + (probe ? probePositionsBytes : 0)) throw new InvalidManifest("Invalid check receipt size");
  if (receipt.request !== expected.request || receipt.sha !== expected.sha || receipt.branch !== expected.branch) {
    throw new InvalidManifest("Unexpected check revision");
  }
  if (failedSeconds !== undefined || setupFailure) {
    if (seconds.length > 9 || expected.conclusion !== "failure" || bytes.length !== end + 1 || (probe && issue !== "serverJourney") ||
        (rules && seconds.length < 2) ||
        (setupFailure && (seconds.length !== 0 || failedSeconds !== undefined || issue || probe || compiler || testFinding)) ||
        ((issue === "staleLockfile" || issue === "unsupportedToolchain" || issue === "contractTools") && seconds.length !== 0) ||
        (issue === "unproved" && seconds.length !== 6) || (Schema.is(ExplorationIssue)(issue) && seconds.length !== 8) ||
        (compiler && (seconds.length !== (isBundleImport(compiler.code) ? 8 : 5) || issue)) || (testFinding && (seconds.length !== 7 || issue))) {
      throw new InvalidManifest("Invalid failure report");
    }
    return { kind: "failed" as const, seconds, failedSeconds: failedSeconds ?? 0, ...(setupFailure ? { setupFailure } : {}),
      ...(issue ? { issue } : {}), ...(probe ? { probe } : {}), ...(compiler ? { compiler } : {}), ...(testFinding ? { testFinding } : {}), ...(rules ? { rules } : {}) };
  }
  if (issue || probe || compiler || testFinding || seconds.length !== 10 || expected.conclusion !== "success") throw new InvalidManifest("Unverified build");
  const manifest = bytes.subarray(end + 1);
  const bundle = await readManifest(new ReadableStream<Uint8Array<ArrayBuffer>>({ start(controller) {
    controller.enqueue(manifest);
    controller.close();
  } }), receipt.sha);
  return { kind: "passed" as const, seconds, manifest, bundle, ...(rules ? { rules } : {}) };
}

function callable(value: unknown): value is (input: unknown) => unknown {
  return typeof value === "function";
}

interface ScheduledInvocation {
  readonly url: string;
  readonly signal: AbortSignal;
}

export function tenantInvoker(dispatcher: unknown) {
  if (!dispatcher || typeof dispatcher !== "object" || !("get" in dispatcher) || !callable(dispatcher.get)) return undefined;
  const get = dispatcher.get.bind(dispatcher);
  return async (script: string, headers: Record<string, string>, invocation?: ScheduledInvocation | PreviewInvocation) => {
    const worker = get(script);
    if (!worker || typeof worker !== "object" || !("fetch" in worker) || !callable(worker.fetch)) throw new Error("Missing application handler");
    const preview = invocation && "path" in invocation ? invocation : undefined;
    const page = preview?.path === "/";
    const url = invocation && "url" in invocation ? invocation.url : "https://app.invalid" + (preview?.path ?? "/");
    const reply: unknown = await worker.fetch(new Request(url, {
      method: preview ? "GET" : "POST", redirect: "manual",
      signal: preview ? AbortSignal.any([preview.signal, AbortSignal.timeout(30_000)]) : invocation?.signal,
      headers: preview ? page ? { accept: "text/html", "sec-fetch-mode": "navigate" } : { accept: "application/json" } : headers,
    }));
    if (!(reply instanceof Response)) throw new Error("Missing application response");
    const reader = reply.body?.getReader();
    try {
      if (!preview) return reply.status;
      const type = reply.headers.get("content-type") ?? "";
      const html = /^\s*text\/html(?:\s*;|\s*$)/i.test(type);
      if (reply.status >= 500) throw new Error("Preview temporarily unavailable");
      if ((!page && reply.headers.has("set-cookie")) || /^\s*text\/event-stream\b/i.test(type)) return 0;
      const chunk: unknown = page && html && reply.status === 200 ? (await reader?.read())?.value : undefined;
      const content = chunk instanceof Uint8Array && chunk.byteLength > 0;
      const current = reply.headers.get("x-slop-revision") === preview.sha;
      return matchesPreviewResponse(current, page, html, content, reply.status, preview.status) ? reply.status : 0;
    } finally {
      await reader?.cancel();
    }
  };
}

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
    const { database, buckets, postgres, services, secrets, settings, generatedKeys, schedules, migrations, email, mode, origins, sessionCookie, readOnly } = server;
    const { previewRead, checkedApi, downloads } = server;
    if (downloads && !mayCarryDownloads(!!checkedApi, mode === "api", !!sessionCookie, buckets.length)) throw new InvalidManifest("Invalid download receipt");
    if (previewRead && !mayProbePreview("GET", previewRead.status, true, !!sessionCookie)) throw new InvalidManifest("Invalid preview read");
    const names = [database, postgres, email, ...buckets, ...(services ?? []).map(service => service.name), ...(secrets ?? []),
      ...(settings ?? []), ...(generatedKeys ?? []), ...(origins ?? [])].filter(Boolean);
    if (new Set(names).size !== names.length || new Set(schedules).size !== (schedules?.length ?? 0) ||
        Boolean(database) === Boolean(postgres) || (migrations && !database) || (sessionCookie && readOnly)) throw new InvalidManifest("Invalid application bindings");
    return { assets, server: {
      code, mode, database, buckets, ...(checkedApi && { checkedApi }), ...(previewRead && { previewRead }), ...(postgres && { postgres }), ...(services && { services }),
      ...(origins?.length && { origins }), ...(sessionCookie && { sessionCookie }), ...(downloads && { downloads }), ...(readOnly && { readOnly }),
      ...(settings?.length && { settings }), ...(generatedKeys?.length && { generatedKeys }),
      ...(secrets && { secrets }), ...(schedules && { schedules }), ...(migrations && { migrations }), ...(email && { email }),
    } };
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
