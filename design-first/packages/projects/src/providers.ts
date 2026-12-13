import { Context, Effect, Layer, Option } from "effect";
import { Clock, ProviderInputs, RepoRefused, dropRepo, makeRepo, repoStoreOf } from "@vc/kit";
import type { CellRef, Endpoints, OrgId, ProjectId, RepoAt, RepoStore } from "@vc/kit";

const encoder = new TextEncoder();

export interface ProjectsProviderShape {
  readonly createArtifactsRepo: (repo: RepoAt) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly deleteArtifactsRepo: (repo: RepoAt) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly ensureCacheNamespace: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly preparePreviewEnvironment: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly prepareFirstContainer: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
}

export class ProjectsProvider extends Context.Service<ProjectsProvider, ProjectsProviderShape>()("@vc/projects/ProjectsProvider") {}

interface SubtleHmacLike {
  importKey(
    format: "raw",
    keyData: Uint8Array,
    algorithm: { readonly name: "HMAC"; readonly hash: "SHA-256" },
    extractable: boolean,
    keyUsages: ReadonlyArray<string>,
  ): Promise<unknown>;
  sign(algorithm: { readonly name: "HMAC" }, key: unknown, data: Uint8Array): Promise<ArrayBuffer>;
}

function getSubtle(): SubtleHmacLike {
  return (globalThis.crypto as unknown as { readonly subtle: SubtleHmacLike }).subtle;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : fallback;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) out += (bytes[i] ?? 0).toString(16).padStart(2, "0");
  return out;
}

function timingSafeEqualHex(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const subtle = getSubtle();
  const key = await subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await subtle.sign({ name: "HMAC" }, key, encoder.encode(message));
  return bytesToHex(new Uint8Array(sig));
}

/** @throws {never} */
export function sanitizeRepoName(projectKey: string): string {
  const cleaned = projectKey.toLowerCase().replace(/[^a-z0-9._-]/g, "-").replace(/^[.-]+/, "").replace(/\.git$/i, "");
  return cleaned === "" ? "project-repo" : cleaned.slice(0, 80);
}

export const WEBHOOK_REPLAY_TOLERANCE_SEC = 300;

export async function verifyArtifactsSignature(
  headers: Headers,
  rawBody: Uint8Array,
  secret: string,
  nowMs: number = Date.now(),
  toleranceSec: number = WEBHOOK_REPLAY_TOLERANCE_SEC,
): Promise<boolean> {
  if (secret === "") return false;
  const headerVal = headers.get("x-artifacts-signature") ?? "";
  const parts = Object.fromEntries(
    headerVal
      .split(",")
      .map((part) => part.trim().split("="))
      .filter((pair): pair is [string, string] => pair.length === 2),
  );
  const ts = parts.t ?? "";
  const v1 = parts.v1 ?? "";
  if (ts === "" || v1 === "") return false;
  const tsSec = Number(ts);
  if (!Number.isSafeInteger(tsSec) || tsSec <= 0) return false;
  if (Math.abs(Math.floor(nowMs / 1000) - tsSec) > toleranceSec) return false;
  const bodyText = new TextDecoder().decode(rawBody);
  const expected = await hmacSha256Hex(secret, `${ts}.${bodyText}`);
  return timingSafeEqualHex(v1, expected);
}

function cellFromWebhookBody(parsed: Record<string, unknown>): CellRef {
  const org = typeof parsed.org === "string" ? parsed.org : "";
  const project = typeof parsed.project === "string" ? parsed.project : "";
  if (org !== "" && project !== "") {
    return { kind: "project", org: org as OrgId, project: project as ProjectId };
  }
  return { kind: "platform" };
}

/** @throws {never} */
export function verifyArtifactsWebhook(
  headers: Headers,
  body: Uint8Array,
): Effect.Effect<ReadonlyArray<{ readonly cell: CellRef; readonly type: string; readonly body: unknown }>, { readonly kind: "Unsigned" }> {
  return Effect.gen(function* () {
    const inputs = yield* Effect.serviceOption(ProviderInputs);
    const secret = Option.isSome(inputs) ? inputs.value.secrets.ARTIFACTS_WEBHOOK_SECRET : undefined;
    if (secret === undefined || secret === "") {
      return yield* Effect.fail({ kind: "Unsigned" as const });
    }
    const clockOpt = yield* Effect.serviceOption(Clock);
    const nowMs = Option.isSome(clockOpt) ? yield* clockOpt.value.now : Date.now();
    return yield* Effect.tryPromise({
      try: async () => {
        const ok = await verifyArtifactsSignature(headers, body, secret, nowMs);
        if (!ok) throw new Error("unsigned");
        const parsed = JSON.parse(new TextDecoder().decode(body)) as Record<string, unknown>;
        const repo = (typeof parsed.repository === "object" && parsed.repository !== null ? parsed.repository : {}) as Record<string, unknown>;
        const data = (typeof parsed.data === "object" && parsed.data !== null ? parsed.data : {}) as Record<string, unknown>;
        return [{
          cell: cellFromWebhookBody(parsed),
          type: "projects.repo.pushed",
          body: {
            repo: str(repo.name, str(parsed.repo)),
            ref: str(data.ref, str(parsed.ref, "refs/heads/main")),
            after: str(data.after, str(parsed.after)),
          },
        }];
      },
      catch: () => ({ kind: "Unsigned" as const }),
    });
  });
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export function makeProjectsProviderLayer(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): Layer.Layer<ProjectsProvider> {
  const r2Base = trimSlash(endpoints.r2);
  const cfBase = trimSlash(endpoints.cloudflare);
  const wiring = repoStoreOf(secrets, endpoints);
  const accountId = secrets.CLOUDFLARE_ACCOUNT_ID ?? "";
  const cacheBucket = secrets.CACHE_BUCKET ?? "vc-cache";
  const cloudflareToken = secrets.CLOUDFLARE_API_TOKEN ?? "";

  const inStore = (work: (store: RepoStore) => Promise<void>): Effect.Effect<void, { readonly retryable: boolean }> =>
    wiring.kind === "unwired"
      ? Effect.fail({ retryable: false })
      : Effect.tryPromise({ try: () => work(wiring.store), catch: (cause) => ({ retryable: cause instanceof RepoRefused ? cause.retryable : true }) });

  const shape: ProjectsProviderShape = {
    createArtifactsRepo: (repo) => inStore((store) => makeRepo(store, repo)),
    deleteArtifactsRepo: (repo) => inStore((store) => dropRepo(store, repo)),

    ensureCacheNamespace: (projectKey) =>
      Effect.tryPromise({
        try: async () => {
          const markerKey = `namespaces/${sanitizeRepoName(projectKey)}/.ready`;
          const body = JSON.stringify({ project: projectKey, ready: true });
          if (endpoints.storage) {
            await endpoints.storage.put("cache/" + markerKey, body);
            return;
          }
          const response = await globalThis.fetch(`${r2Base}/${cacheBucket}/${markerKey}`, {
            method: "PUT",
            headers: { "content-type": "application/json", ...(secrets.TWIN_NAMESPACE ? { "x-vibestack-namespace": secrets.TWIN_NAMESPACE } : {}) },
            body,
          });
          if (!response.ok) throw new Error("The project cache could not be prepared.");
        },
        catch: () => ({ retryable: true }),
      }),

    preparePreviewEnvironment: (projectKey) =>
      Effect.tryPromise({
        try: async () => {
          await globalThis.fetch(`${cfBase}/client/v4/accounts/${accountId}/workers/scripts`, {
            method: "GET",
            headers: { "content-type": "application/json", ...(cloudflareToken === "" ? {} : { authorization: `Bearer ${cloudflareToken}` }) },
          });
          void projectKey;
        },
        catch: () => ({ retryable: true }),
      }),

    prepareFirstContainer: () => Effect.void,
  };

  return Layer.succeed(ProjectsProvider, shape);
}
