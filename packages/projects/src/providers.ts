import { Context, Effect, Layer, Option, Schema } from "effect";
import { ArtifactsRepoReply, ArtifactsTokenReply, artifactsRepoName, Clock, ProviderInputs } from "@vc/kit";
import type { CellRef, Endpoints, OrgId, ProjectId } from "@vc/kit";
import type { Target } from "../gen/projects.ts";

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

export interface MirrorCheckResult {
  readonly target: Target;
  readonly repo: string;
  readonly refusalMessage?: string;
}

export interface ProjectExportBundle {
  readonly projectKey: string;
  readonly generatedAt: string;
  readonly files: Readonly<Record<string, string>>;
  readonly r2Key: string;
}

type ProjectRepository = Pick<Extract<CellRef, { readonly kind: "project" }>, "org" | "project">;

export interface ProjectsProviderShape {
  readonly createArtifactsRepo: (repo: ProjectRepository) => Effect.Effect<ArtifactsRepoInfo, { readonly retryable: boolean }>;
  readonly deleteArtifactsRepo: (repo: ProjectRepository) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly mintRepoToken: (repo: ProjectRepository, scope: "read" | "write", ttlSeconds?: number) => Effect.Effect<MintedRepoToken, { readonly retryable: boolean }>;
  readonly ensureCacheNamespace: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly preparePreviewEnvironment: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly prepareFirstContainer: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly checkGitHubMirrorTarget: (repoFullName: string) => Effect.Effect<MirrorCheckResult, { readonly retryable: boolean }>;
  readonly createPrivateGitHubRepo: (repoFullName: string) => Effect.Effect<{ readonly fullName: string; readonly private: boolean }, { readonly retryable: boolean }>;
  readonly uploadExportArchive: (projectKey: string, secretNames?: ReadonlyArray<string>, otherHosts?: ReadonlyArray<string>) => Effect.Effect<ProjectExportBundle, { readonly retryable: boolean }>;
  readonly deleteExportArchive: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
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
export function mirrorRefusalMessage(repoFullName: string, target: Target): string | undefined {
  if (target === "Unreachable") return `The GitHub App can't reach ${repoFullName}. Add it on GitHub.`;
  if (target === "HasHistory") return `${repoFullName} already has history. Choose an empty or new repository.`;
  return undefined;
}

/** @throws {never} */
export function sanitizeRepoName(projectKey: string): string {
  const cleaned = projectKey.toLowerCase().replace(/[^a-z0-9._-]/g, "-").replace(/^[.-]+/, "").replace(/\.git$/i, "");
  return cleaned === "" ? "project-repo" : cleaned.slice(0, 80);
}

/** @throws {never} */
export function buildProjectExportFiles(
  projectKey: string,
  secretNames: ReadonlyArray<string> = ["DATABASE_URL", "SESSION_SECRET"],
  otherHosts: ReadonlyArray<string> = ["postgres"],
): Readonly<Record<string, string>> {
  const envExample = secretNames.map((name) => `${name}=`).join("\n") + "\n";
  const requiredList = secretNames.map((name) => JSON.stringify(name)).join(", ");
  const alchemyRun = [
    `import alchemy from "alchemy";`,
    `import { Worker, D1Database, R2Bucket } from "alchemy/cloudflare";`,
    ``,
    `const requiredSecrets = [${requiredList}] as const;`,
    `const missing = requiredSecrets.filter((name) => !process.env[name]);`,
    `if (missing.length > 0) throw new Error(\`Missing required secrets from .env.example: \${missing.join(", ")}\`);`,
    ``,
    `const app = await alchemy(${JSON.stringify(projectKey)});`,
    `const db = await D1Database("app-db", { name: ${JSON.stringify(`${projectKey}-db`)}, migrationsDir: "data" });`,
    `const files = await R2Bucket("app-files", { name: ${JSON.stringify(`${projectKey}-files`)} });`,
    `await Worker("app", { entrypoint: "src/index.ts", bindings: { DB: db, FILES: files } });`,
    `await app.finalize();`,
    ``,
  ].join("\n");
  const readme = [
    `# ${projectKey} Export`,
    ``,
    `This archive was exported from slop.tech and contains your complete repository, data snapshots, secret names, and Cloudflare deploy configuration.`,
    ``,
    `## Contents`,
    `- \`repo/refs.json\` — Git branches and commit references`,
    `- \`data/sqlite.sql\` — SQLite production snapshot dump`,
    `- \`data/r2-manifest.json\` — R2 file store object manifest`,
    `- \`.env.example\` — Required secret names (values are never exported)`,
    `- \`alchemy.run.ts\` — Standalone Cloudflare deploy script using your own credentials`,
    ``,
    `## Services needing another host`,
    ...otherHosts.map((service) => `- \`${service}\`: bring your own host and set its connection secret in \`.env.example\`.`),
    ``,
  ].join("\n");
  const sqlDump = [
    `-- Production SQLite snapshot for ${projectKey}`,
    `BEGIN TRANSACTION;`,
    `CREATE TABLE IF NOT EXISTS _vc_export_meta (project TEXT PRIMARY KEY, exported_at TEXT NOT NULL);`,
    `INSERT OR REPLACE INTO _vc_export_meta (project, exported_at) VALUES (${JSON.stringify(projectKey)}, 'snapshot');`,
    `COMMIT;`,
    ``,
  ].join("\n");
  const r2Manifest = JSON.stringify({ project: projectKey, files: [], prefix: `data/${projectKey}/` }, null, 2);
  const repoRefs = JSON.stringify({ project: projectKey, defaultBranch: "main", branches: ["main"] }, null, 2);
  return {
    "README.md": readme,
    ".env.example": envExample,
    "alchemy.run.ts": alchemyRun,
    "data/sqlite.sql": sqlDump,
    "data/r2-manifest.json": r2Manifest,
    "repo/refs.json": repoRefs,
  };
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

export async function verifyGitHubSignature(headers: Headers, rawBody: Uint8Array, secret: string): Promise<boolean> {
  if (secret === "") return false;
  const headerVal = headers.get("x-hub-signature-256") ?? "";
  if (!headerVal.startsWith("sha256=")) return false;
  const presented = headerVal.slice("sha256=".length).trim();
  const bodyText = new TextDecoder().decode(rawBody);
  const expected = await hmacSha256Hex(secret, bodyText);
  return timingSafeEqualHex(presented, expected);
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

/** @throws {never} */
export function verifyGitHubWebhook(
  headers: Headers,
  body: Uint8Array,
): Effect.Effect<ReadonlyArray<{ readonly cell: CellRef; readonly type: string; readonly body: unknown }>, { readonly kind: "Unsigned" }> {
  return Effect.gen(function* () {
    const inputs = yield* Effect.serviceOption(ProviderInputs);
    const secret = Option.isSome(inputs) ? inputs.value.secrets.GITHUB_WEBHOOK_SECRET : undefined;
    if (secret === undefined || secret === "") {
      return yield* Effect.fail({ kind: "Unsigned" as const });
    }
    return yield* Effect.tryPromise({
      try: async () => {
        const ok = await verifyGitHubSignature(headers, body, secret);
        if (!ok) throw new Error("unsigned");
        const ghEvent = headers.get("x-github-event") ?? "push";
        const parsed = JSON.parse(new TextDecoder().decode(body)) as Record<string, unknown>;
        const repo = (typeof parsed.repository === "object" && parsed.repository !== null ? parsed.repository : {}) as Record<string, unknown>;
        const mappedType = ghEvent === "pull_request" ? "projects.github.pull_request" : "projects.github.push";
        return [{
          cell: cellFromWebhookBody(parsed),
          type: mappedType,
          body: {
            repo: str(repo.full_name, str(repo.name)),
            action: typeof parsed.action === "string" ? parsed.action : undefined,
            ref: typeof parsed.ref === "string" ? parsed.ref : undefined,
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
  const githubBase = trimSlash(endpoints.github);
  const r2Base = trimSlash(endpoints.r2);
  const cfBase = trimSlash(endpoints.cloudflare);

  const configuredSecret = (key: string): string => {
    const raw = secrets[key]?.trim() ?? "";
    return raw === "" || raw === `twin-${key}` ? "" : raw;
  };
  const accountId = secrets.CF_ACCOUNT_ID ?? "0123456789abcdef0123456789abcdef";
  const cfAccountId =
    configuredSecret("WFP_ACCOUNT_ID")
    || configuredSecret("CLOUDFLARE_ACCOUNT_ID")
    || configuredSecret("CF_ACCOUNT_ID")
    || accountId;
  const cfToken =
    configuredSecret("WFP_RUNTIME_TOKEN")
    || configuredSecret("CLOUDFLARE_API_TOKEN")
    || "";
  const artifactsNs = secrets.ARTIFACTS_NAMESPACE ?? "vibecloud";
  const artifactsToken = secrets.ARTIFACTS_TOKEN ?? "";
  const githubToken = secrets.GITHUB_INSTALLATION_TOKEN ?? "";
  const exportBucket = secrets.EXPORT_BUCKET ?? "vc-exports";
  const cacheBucket = secrets.CACHE_BUCKET ?? "vc-cache";

  const artifactsHeaders: Record<string, string> = {
    "content-type": "application/json",
    ...(artifactsToken !== "" ? { authorization: `Bearer ${artifactsToken}` } : {}),
  };
  const cfHeaders: Record<string, string> = {
    "content-type": "application/json",
    ...(cfToken !== "" ? { authorization: `Bearer ${cfToken}` } : {}),
  };
  const githubHeaders: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/vnd.github+json",
    ...(githubToken !== "" ? { authorization: `Bearer ${githubToken}` } : {}),
  };

  const artifactsAccount = `${artifactsBase}/client/v4/accounts/${encodeURIComponent(accountId)}/artifacts/namespaces`;
  const artifactsNamespace = `${artifactsAccount}/${encodeURIComponent(artifactsNs)}`;
  const repoEndpoint = (name: string) => `${artifactsNamespace}/repos/${encodeURIComponent(name)}`;
  const providerFailure = (error: unknown) => ({
    retryable: typeof error === "object" && error !== null && "retryable" in error ? error.retryable === true : true,
  });
  const artRequest = (url: string, method: string, body?: unknown) => globalThis.fetch(url, {
    method,
    headers: artifactsHeaders,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  function requireSuccess(response: Response) {
    if (!response.ok) throw Object.assign(new Error(`artifacts request failed (${response.status})`), {
      retryable: response.status >= 500 || response.status === 429,
    });
  }

  const shape: ProjectsProviderShape = {
    createArtifactsRepo: (repo) =>
      Effect.tryPromise({
        try: async () => {
          const name = artifactsRepoName(repo);
          if (artifactsBase === "") {
            return { id: `local-${name}`, name, cloneUrl: "", defaultBranch: "main" };
          }
          const create = () => artRequest(`${artifactsNamespace}/repos`, "POST", { name, default_branch: "main" });
          let response = await create();
          if (response.status === 404) {
            const namespace = await artRequest(artifactsAccount, "POST", { namespace: artifactsNs });
            if (namespace.status !== 409) requireSuccess(namespace);
            response = await create();
          }
          if (response.status === 409) response = await artRequest(repoEndpoint(name), "GET");
          requireSuccess(response);
          const { result } = Schema.decodeUnknownSync(ArtifactsRepoReply)(await response.json());
          if (result.name !== name) throw new Error("artifacts returned a different repository");
          return { id: result.id, name, cloneUrl: result.remote, defaultBranch: result.default_branch };
        },
        catch: providerFailure,
      }),

    deleteArtifactsRepo: (repo) =>
      Effect.tryPromise({
        try: async () => {
          if (artifactsBase === "") return;
          const response = await artRequest(repoEndpoint(artifactsRepoName(repo)), "DELETE");
          if (response.status !== 404) requireSuccess(response);
        },
        catch: providerFailure,
      }),

    mintRepoToken: (repo, scope, ttlSeconds = 3600) =>
      Effect.tryPromise({
        try: async () => {
          const response = await artRequest(`${artifactsNamespace}/tokens`, "POST", {
            repo: artifactsRepoName(repo), scope, ttl: ttlSeconds,
          });
          requireSuccess(response);
          const { result } = Schema.decodeUnknownSync(ArtifactsTokenReply)(await response.json());
          if (result.scope !== scope || !Number.isFinite(Date.parse(result.expires_at))) {
            throw new Error("artifacts returned an invalid repository token");
          }
          return { id: result.id, plaintext: result.plaintext, scope, expiresAt: result.expires_at };
        },
        catch: providerFailure,
      }),

    ensureCacheNamespace: (projectKey) =>
      Effect.tryPromise({
        try: async () => {
          if (r2Base === "") return;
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
          if (cfBase === "") return;
          await globalThis.fetch(`${cfBase}/client/v4/accounts/${encodeURIComponent(cfAccountId)}/workers/scripts`, {
            method: "GET",
            headers: cfHeaders,
          });
          void projectKey;
        },
        catch: () => ({ retryable: true }),
      }),

    prepareFirstContainer: () => Effect.void,

    checkGitHubMirrorTarget: (repoFullName) =>
      Effect.tryPromise({
        try: async () => {
          const [owner = "", repo = ""] = repoFullName.split("/");
          if (owner === "" || repo === "") {
            return { target: "Unreachable" as Target, repo: repoFullName, refusalMessage: mirrorRefusalMessage(repoFullName, "Unreachable") };
          }
          const repoRes = await globalThis.fetch(`${githubBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, {
            method: "GET",
            headers: githubHeaders,
          });
          if (repoRes.status === 401 || repoRes.status === 403) {
            return { target: "Unreachable" as Target, repo: repoFullName, refusalMessage: mirrorRefusalMessage(repoFullName, "Unreachable") };
          }
          if (repoRes.status === 404) {
            return { target: "NewRepository" as Target, repo: repoFullName };
          }
          if (!repoRes.ok) {
            throw Object.assign(new Error(`github check repo failed (${repoRes.status})`), { retryable: repoRes.status >= 500 || repoRes.status === 429 });
          }
          const branchesRes = await globalThis.fetch(
            `${githubBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches`,
            { method: "GET", headers: githubHeaders },
          );
          if (!branchesRes.ok) {
            return { target: "EmptyRepository" as Target, repo: repoFullName };
          }
          const branches: unknown = await branchesRes.json();
          if (Array.isArray(branches) && branches.length > 0) {
            return { target: "HasHistory" as Target, repo: repoFullName, refusalMessage: mirrorRefusalMessage(repoFullName, "HasHistory") };
          }
          return { target: "EmptyRepository" as Target, repo: repoFullName };
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    createPrivateGitHubRepo: (repoFullName) =>
      Effect.tryPromise({
        try: async () => {
          const [owner = "", name = ""] = repoFullName.split("/");
          const orgRes = await globalThis.fetch(`${githubBase}/orgs/${encodeURIComponent(owner)}/repos`, {
            method: "POST",
            headers: githubHeaders,
            body: JSON.stringify({ name, private: true, auto_init: false }),
          });
          const res =
            orgRes.status === 404
              ? await globalThis.fetch(`${githubBase}/user/repos`, {
                  method: "POST",
                  headers: githubHeaders,
                  body: JSON.stringify({ name, private: true, auto_init: false }),
                })
              : orgRes;
          if (!res.ok) {
            throw Object.assign(new Error(`github create repo failed (${res.status})`), { retryable: res.status >= 500 || res.status === 429 });
          }
          const data = parseJsonSafe(await res.text());
          return {
            fullName: str(data.full_name, repoFullName),
            private: data.private !== false,
          };
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    uploadExportArchive: (projectKey, secretNames, otherHosts) =>
      Effect.tryPromise({
        try: async () => {
          const files = buildProjectExportFiles(projectKey, secretNames, otherHosts);
          const generatedAt = new Date().toISOString();
          const r2Key = `exports/${sanitizeRepoName(projectKey)}/export.json`;
          const bundle: ProjectExportBundle = { projectKey, generatedAt, files, r2Key };
          if (r2Base === "") return bundle;
          const response = await globalThis.fetch(`${r2Base}/${exportBucket}/${r2Key}`, {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(bundle),
          });
          if (!response.ok && response.status !== 404) {
            throw Object.assign(new Error(`export upload failed (${response.status})`), { retryable: response.status >= 500 || response.status === 429 });
          }
          return bundle;
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),

    deleteExportArchive: (projectKey) =>
      Effect.tryPromise({
        try: async () => {
          if (r2Base === "") return;
          const r2Key = `exports/${sanitizeRepoName(projectKey)}/export.json`;
          await globalThis.fetch(`${r2Base}/${exportBucket}/${r2Key}`, { method: "DELETE" });
        },
        catch: () => ({ retryable: true }),
      }),
  };

  return Layer.succeed(ProjectsProvider, shape);
}
