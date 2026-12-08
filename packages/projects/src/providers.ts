import { Context, Effect, Layer, Option } from "effect";
import { Clock, ProviderInputs } from "@vc/kit";
import type { CellRef, Endpoints, OrgId, ProjectId } from "@vc/kit";

const encoder = new TextEncoder();

export interface ArtifactsRepoInfo {
  readonly id: string;
  readonly name: string;
  readonly cloneUrl: string;
  readonly defaultBranch: string;
}

export interface MintedRepoToken {
  readonly id: string;
  readonly plaintext: string;
  readonly scope: "read" | "write";
  readonly expiresAt: string;
}

export interface ProjectsProviderShape {
  readonly createArtifactsRepo: (projectKey: string) => Effect.Effect<ArtifactsRepoInfo, { readonly retryable: boolean }>;
  readonly deleteArtifactsRepo: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly mintRepoToken: (projectKey: string, scope: "read" | "write", ttlSeconds?: number) => Effect.Effect<MintedRepoToken, { readonly retryable: boolean }>;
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

function parseJsonSafe(text: string): Record<string, unknown> {
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export function makeProjectsProviderLayer(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): Layer.Layer<ProjectsProvider> {
  const artifactsBase = trimSlash(endpoints.artifacts);
  const r2Base = trimSlash(endpoints.r2);
  const cfBase = trimSlash(endpoints.cloudflare);

  const accountId = secrets.CLOUDFLARE_ACCOUNT_ID ?? "0123456789abcdef0123456789abcdef";
  const artifactsNs = secrets.ARTIFACTS_NAMESPACE ?? "vibecloud";
  const artifactsToken = secrets.ARTIFACTS_API_TOKEN ?? secrets.CLOUDFLARE_API_TOKEN ?? "";
  const cacheBucket = secrets.CACHE_BUCKET ?? "vc-cache";

  const artifactsHeaders: Record<string, string> = {
    "content-type": "application/json",
    ...(artifactsToken !== "" ? { authorization: `Bearer ${artifactsToken}` } : {}),
  };

  async function ensureArtifactsNamespace(): Promise<void> {
    await globalThis.fetch(`${artifactsBase}/client/v4/accounts/${accountId}/artifacts/namespaces`, {
      method: "POST",
      headers: artifactsHeaders,
      body: JSON.stringify({ namespace: artifactsNs }),
    });
  }

  const shape: ProjectsProviderShape = {
    createArtifactsRepo: (projectKey) =>
      Effect.tryPromise({
        try: async () => {
          const name = sanitizeRepoName(projectKey);
          await ensureArtifactsNamespace();
          const url = `${artifactsBase}/client/v4/accounts/${accountId}/artifacts/namespaces/${artifactsNs}/repos`;
          const response = await globalThis.fetch(url, {
            method: "POST",
            headers: artifactsHeaders,
            body: JSON.stringify({ name, description: `slop.tech project ${projectKey}` }),
          });
          if (response.status === 409) {
            return {
              id: name,
              name,
              cloneUrl: `${artifactsBase}/${accountId}/${artifactsNs}/${name}.git`,
              defaultBranch: "main",
            };
          }
          if (!response.ok) {
            throw Object.assign(new Error(`artifacts create repo failed (${response.status})`), { retryable: response.status >= 500 || response.status === 429 });
          }
          const data = parseJsonSafe(await response.text());
          const result = (typeof data.result === "object" && data.result !== null ? data.result : {}) as Record<string, unknown>;
          return {
            id: str(result.id, name),
            name: str(result.name, name),
            cloneUrl: str(result.clone_url, `${artifactsBase}/${accountId}/${artifactsNs}/${name}.git`),
            defaultBranch: str(result.default_branch, "main"),
          };
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    deleteArtifactsRepo: (projectKey) =>
      Effect.tryPromise({
        try: async () => {
          const name = sanitizeRepoName(projectKey);
          const response = await globalThis.fetch(
            `${artifactsBase}/client/v4/accounts/${accountId}/artifacts/namespaces/${artifactsNs}/repos/${encodeURIComponent(name)}`,
            { method: "DELETE", headers: artifactsHeaders },
          );
          if (!response.ok && response.status !== 404) {
            throw Object.assign(new Error(`artifacts delete repo failed (${response.status})`), { retryable: response.status >= 500 || response.status === 429 });
          }
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    mintRepoToken: (projectKey, scope, ttlSeconds = 3600) =>
      Effect.tryPromise({
        try: async () => {
          const name = sanitizeRepoName(projectKey);
          const response = await globalThis.fetch(
            `${artifactsBase}/client/v4/accounts/${accountId}/artifacts/namespaces/${artifactsNs}/repos/${encodeURIComponent(name)}/tokens`,
            {
              method: "POST",
              headers: artifactsHeaders,
              body: JSON.stringify({ scope, ttl: ttlSeconds }),
            },
          );
          if (!response.ok) {
            throw Object.assign(new Error(`artifacts mint token failed (${response.status})`), { retryable: response.status >= 500 || response.status === 429 });
          }
          const data = parseJsonSafe(await response.text());
          const result = (typeof data.result === "object" && data.result !== null ? data.result : {}) as Record<string, unknown>;
          return {
            id: str(result.id),
            plaintext: str(result.plaintext),
            scope,
            expiresAt: str(result.expires_at, str(result.expiresAt)),
          };
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    ensureCacheNamespace: (projectKey) =>
      Effect.tryPromise({
        try: async () => {
          const markerKey = `namespaces/${sanitizeRepoName(projectKey)}/.ready`;
          await globalThis.fetch(`${r2Base}/${cacheBucket}/${markerKey}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ project: projectKey, ready: true }),
          });
        },
        catch: () => ({ retryable: true }),
      }),

    preparePreviewEnvironment: (projectKey) =>
      Effect.tryPromise({
        try: async () => {
          await globalThis.fetch(`${cfBase}/client/v4/accounts/${accountId}/workers/scripts`, {
            method: "GET",
            headers: artifactsHeaders,
          });
          void projectKey;
        },
        catch: () => ({ retryable: true }),
      }),

    prepareFirstContainer: () => Effect.void,
  };

  return Layer.succeed(ProjectsProvider, shape);
}
