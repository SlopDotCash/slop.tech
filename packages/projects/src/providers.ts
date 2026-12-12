import { Context, Effect, Option, Schema } from "effect";
import { Clock, ProviderInputs } from "@vc/kit";
import type { CellRef, Endpoints, OrgId, ProjectId, SourceRevision } from "@vc/kit";
import type { Target } from "../gen/projects.ts";

const encoder = new TextEncoder();

export interface ArtifactsRepoInfo {
  readonly id: string;
  readonly name: string;
  readonly cloneUrl: string;
  readonly defaultBranch: string;
  readonly importRevision?: SourceRevision;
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

type ProjectRepository = Pick<Extract<CellRef, { readonly kind: "project" }>, "org" | "project">;

export interface ProjectsProviderShape {
  readonly createArtifactsRepo: (repo: ProjectRepository, importRepo?: string) => Effect.Effect<ArtifactsRepoInfo, { readonly retryable: boolean; readonly importError?: string }>;
  readonly deleteArtifactsRepo: (repo: ProjectRepository) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly mintRepoToken: (repo: ProjectRepository, scope: "read" | "write", ttlSeconds?: number) => Effect.Effect<MintedRepoToken, { readonly retryable: boolean }>;
  readonly ensureCacheNamespace: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly preparePreviewEnvironment: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly prepareFirstContainer: (projectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
  readonly checkGitHubMirrorTarget: (repoFullName: string) => Effect.Effect<MirrorCheckResult, { readonly retryable: boolean }>;
  readonly createPrivateGitHubRepo: (repoFullName: string) => Effect.Effect<{ readonly fullName: string; readonly private: boolean }, { readonly retryable: boolean }>;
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

const restoreObjects = `const RestoreFiles = Alchemy.Action("RestoreFiles", (input: { bucket: string; prefix: string; manifest: string }) => Effect.tryPromise(async () => {
  const manifest = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Struct({
    files: Schema.Array(Schema.Struct({ path: Schema.String, sha256: Schema.String })),
  })))(readFileSync("manifest.json", "utf8"))
  const headers = { authorization: "Bearer " + process.env.CLOUDFLARE_API_TOKEN }
  const api = "https://api.cloudflare.com/client/v4/accounts/" + process.env.CLOUDFLARE_ACCOUNT_ID + "/r2/buckets/" + input.bucket + "/objects/"
  let count = 0
  for (const file of manifest.files) {
    if (!file.path.startsWith(input.prefix)) continue
    const key = file.path.slice(input.prefix.length).split("/")
    if (key.some(part => !part || part === "." || part === ".." || part.includes(String.fromCharCode(92)))) throw new Error("Unsafe object key")
    const body = readFileSync(file.path)
    const digest = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex")
    if (digest(body) !== file.sha256) throw new Error("Changed snapshot file " + file.path)
    const url = api + key.map(encodeURIComponent).join("/")
    const existing = await fetch(url, { headers, redirect: "error" })
    if (existing.status === 404) {
      const written = await fetch(url, { method: "PUT", body, headers, redirect: "error" })
      if (!written.ok) throw new Error("Cannot upload " + file.path)
    } else if (!existing.ok || digest(new Uint8Array(await existing.arrayBuffer())) !== file.sha256) {
      throw new Error("Cannot safely restore " + file.path + " over an existing object.")
    }
    count++
  }
  return { count }
}))
const manifestDigest = createHash("sha256").update(readFileSync("manifest.json")).digest("hex")`;

/** @throws {never} */
export function buildProjectExportFiles(
  projectKey: string,
  secretNames: ReadonlyArray<string>,
  otherHosts: ReadonlyArray<string>,
  snapshots: ReadonlyArray<{ readonly sqlite: boolean; readonly postgres: boolean; readonly files: boolean; readonly service: boolean }> = [],
): Readonly<Record<string, string>> {
  const targets = snapshots.flatMap((item, i) => [
    ...(item.postgres ? ["POSTGRES_URL_" + i] : []),
    ...(item.service ? ["SERVICE_URL_" + i] : []),
  ]);
  const required = [...new Set([...secretNames, ...targets])].sort();
  const hasFiles = snapshots.some((item) => item.files);
  const restored = snapshots.flatMap(({ sqlite, files }, index) => [
    ...(sqlite ? [
      '  yield* Cloudflare.D1.Database("Database' + index + '", { importFiles: ["data/' + index + '/sqlite.sql"] }).pipe(Alchemy.RemovalPolicy.retain())',
    ] : []),
    ...(files ? [
      '  const files' + index + ' = yield* Cloudflare.R2.Bucket("Files' + index + '", {}).pipe(Alchemy.RemovalPolicy.retain())',
      '  yield* RestoreFiles("Upload' + index + '", { bucket: files' + index + '.bucketName, prefix: "data/' + index + '/files/", manifest: manifestDigest })',
    ] : []),
  ]);
  return {
    ".env.example": required.map((name) => name + "=\n").join(""),
    ".gitignore": ".env\n.alchemy/\nnode_modules/\n",
    "package.json": JSON.stringify({
      private: true, type: "module", packageManager: "pnpm@10.24.0",
      dependencies: { "@alchemy.run/cloudflare": "2.0.0-beta.85", alchemy: "2.0.0-beta.85", effect: "4.1.1" },
      scripts: { deploy: "ALCHEMY_FAST_DISTILLED=1 alchemy deploy" },
    }, null, 2),
    "alchemy.run.ts": [
      'import * as Cloudflare from "@alchemy.run/cloudflare"',
      'import * as Alchemy from "alchemy"',
      ...(hasFiles ? [
        'import { Effect, Schema } from "effect"',
        'import { existsSync, readFileSync } from "node:fs"',
        'import { createHash } from "node:crypto"',
        restoreObjects,
      ] : ['import { Effect } from "effect"', 'import { existsSync } from "node:fs"']),
      'const missing = ' + JSON.stringify(required) + '.filter(name => !process.env[name])',
      'if (missing.length) throw new Error("Set these environment variables first " + missing.join(", "))',
      'const outdir = existsSync("source/dist/index.html") ? "source/dist" : "source/apps/app/dist"',
      'if (!existsSync(outdir + "/index.html")) throw new Error("Build the site under source/ before deploying.")',
      'export default Alchemy.Stack(' + JSON.stringify(projectKey) + ', {providers: Cloudflare.providers(), state: Cloudflare.state()}, Effect.gen(function* () {',
      ...restored,
      '  const site = yield* Cloudflare.Website.StaticSite("App", {command: "test -d source", outdir, assets: {notFoundHandling: "single-page-application"}})',
      '  return {url: site.url}',
      '}))',
    ].join("\n"),
    "README.md": [
      "# " + projectKey,
      "Check manifest.json for the selected commit, captured resources, file sizes and SHA-256 checksums.",
      "Run git clone repo/history.bundle restored to recover the Git history. Then run git -C restored switch --detach followed by the commit in manifest.json.",
      "The source/ directory already contains that revision. Review it before running project code.",
      "With Node 26 and pnpm 10.24.0, run pnpm install --frozen-lockfile in source/. Run pnpm gen if the project defines it, then pnpm build or pnpm all build for an app workspace.",
      "This deployment serves the static client. Browser data stays on each device. Keep private data outside the web build. Connect any backend separately to its restored resources.",
      ...snapshots.flatMap((item, i) => [
        ...(item.sqlite ? ["Deploy imports data/" + i + "/sqlite.sql into a new D1 database. Keep this original dump unchanged."] : []),
        ...(item.files ? ["Deploy restores data/" + i + "/files/ to a new private R2 bucket. An empty file store has no entries."] : []),
        ...(item.postgres ? ["Restore data/" + i + "/postgres.dump into your new empty PostgreSQL database using pg_restore --no-owner --no-acl --exit-on-error. Set POSTGRES_URL_" + i + " to the new database address."] : []),
        ...(item.service ? ["Build data/" + i + "/Dockerfile with the corresponding source as the build context on your own host. Set SERVICE_URL_" + i + " to the deployed address."] : []),
      ]),
      "Use your own Cloudflare account. In the archive root run pnpm install, set CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN and the names in .env.example in your environment, then run ALCHEMY_FAST_DISTILLED=1 pnpm exec alchemy state bootstrap --backend cloudflare and pnpm run deploy --stage production.",
      "Keep credentials outside the repository and client code. Review any project-specific deployment files in source/ separately.",
      ...otherHosts.map((service) => "Provide your own host for " + service + "."),
    ].join("\n\n"),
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

export type RepositoryOperations = Pick<ProjectsProviderShape, "createArtifactsRepo" | "deleteArtifactsRepo" | "mintRepoToken">;
type ProjectOperations = Omit<ProjectsProviderShape, keyof RepositoryOperations | "ensureCacheNamespace" | "preparePreviewEnvironment" | "prepareFirstContainer">;

/** @throws {never} */
export function projectOperations(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): ProjectOperations {
  const githubBase = trimSlash(endpoints.github);
  const githubToken = secrets.GITHUB_INSTALLATION_TOKEN ?? "";

  const githubHeaders: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/vnd.github+json",
    "user-agent": "VibeCloud",
    ...(githubToken !== "" ? { authorization: `Bearer ${githubToken}` } : {}),
  };

  return {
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
            redirect: "manual",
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
          const metadata = Schema.decodeUnknownOption(Schema.Struct({ full_name: Schema.String, private: Schema.Literal(true) }))(await repoRes.json());
          if (Option.isNone(metadata) || metadata.value.full_name.toLowerCase() !== repoFullName.toLowerCase()) {
            return { target: "Unreachable" as Target, repo: repoFullName };
          }
          const branchesRes = await globalThis.fetch(
            `${githubBase}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/branches`,
            { method: "GET", headers: githubHeaders, redirect: "manual" },
          );
          if (!branchesRes.ok) return { target: "Unreachable" as Target, repo: repoFullName };
          const branches: unknown = await branchesRes.json();
          if (!Array.isArray(branches)) return { target: "Unreachable" as Target, repo: repoFullName };
          if (branches.length > 0) {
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
            redirect: "manual",
            body: JSON.stringify({ name, private: true, auto_init: false }),
          });
          const res =
            orgRes.status === 404
              ? await globalThis.fetch(`${githubBase}/user/repos`, {
                  method: "POST",
                  headers: githubHeaders,
                  redirect: "manual",
                  body: JSON.stringify({ name, private: true, auto_init: false }),
                })
              : orgRes;
          if (!res.ok) {
            throw Object.assign(new Error(`github create repo failed (${res.status})`), { retryable: res.status >= 500 || res.status === 429 });
          }
          const data = parseJsonSafe(await res.text());
          return {
            fullName: str(data.full_name),
            private: data.private === true,
          };
        },
        catch: (error) => {
          const retryable = typeof error === "object" && error !== null && "retryable" in error ? Boolean((error as { readonly retryable?: unknown }).retryable) : true;
          return { retryable };
        },
      }),
  };
}
