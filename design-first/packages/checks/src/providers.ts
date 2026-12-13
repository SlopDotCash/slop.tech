// spec/checks/index.md, "Story: Check every change"; spec/checks/index.md, "Story: Stop paying for stale runs"
import { repoName, RepoRefused, type RepoAt, type RepoStore, type StorageBucket } from "@vc/kit";
import { Schema } from "effect";
import type { Stage, Trigger } from "../gen/checks.ts";

const repositoryLog = Schema.Struct({
  success: Schema.Literal(true),
  result: Schema.Array(Schema.Struct({ sha: Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}(?:[0-9a-f]{24})?$/)) })),
});

/** @throws {RepoRefused} */
export async function branchCommit(store: RepoStore, repo: RepoAt, ref: string) {
  const namespace = encodeURIComponent(store.namespace);
  const project = encodeURIComponent(repoName(repo));
  const path = `/client/v4/accounts/${encodeURIComponent(store.accountId)}/artifacts/namespaces/${namespace}/repos/${project}/log`;
  const response = await fetch(store.apiUrl + path + "?" + new URLSearchParams({ ref, limit: "1" }).toString(), {
    redirect: "error", headers: { authorization: `Bearer ${store.token}` },
  });
  if (!response.ok) throw new RepoRefused("Unable to resolve the checked revision", response.status === 429 || response.status >= 500);
  return Schema.decodeUnknownSync(repositoryLog)(await response.json()).result[0]?.sha;
}

export interface ChecksProviderConfig {
  readonly storage?: StorageBucket;
  readonly r2Url: string;
  readonly r2Token: string;
  readonly r2AccountId: string;
  readonly r2Bucket: string;
  readonly namespace?: string;
  readonly stageCommands?: Partial<Readonly<Record<Stage, string>>>;
}

export interface CacheProbe {
  readonly hit: boolean;
  readonly trusted: boolean;
  readonly digest?: string;
}

export interface StageExecution {
  readonly passed: boolean;
  readonly exitCode?: number;
  readonly seconds: number;
  readonly output: string;
  readonly sandboxId?: string;
}

export const orderedStages: readonly Stage[] = [
  "Restore",
  "Generate",
  "Model",
  "Simulate",
  "Replay",
  "Types",
  "Proofs",
  "Tests",
  "Exploration",
  "Preview",
];

export const stageDisplayNames: Readonly<Record<Stage, string>> = {
  Restore: "Set up",
  Generate: "Generate",
  Model: "Model",
  Simulate: "Simulate",
  Replay: "Replay",
  Types: "Types",
  Proofs: "Proofs",
  Tests: "Tests",
  Exploration: "Click-through",
  Preview: "Deploy preview",
};

const restored = "pnpm install --frozen-lockfile --prefer-offline";

function inApp(name: string, command: string): string {
  return `if [ -f package.json ]; then ${command}; else printf '${name}:ready\\n'; fi`;
}

const stageCommands: Readonly<Record<Stage, string>> = {
  Restore: inApp("restore", restored),
  Generate: inApp("generate", `${restored} && pnpm exec vibestack gen`),
  Model: inApp("model", `${restored} && pnpm exec vibestack check --skip-tests`),
  Simulate: inApp("simulate", `${restored} && pnpm exec vibestack check --skip-tests`),
  Replay: inApp("replay", `${restored} && pnpm exec vibestack conformance`),
  Types: inApp("types", `${restored} && pnpm typecheck`),
  Proofs: inApp("proofs", `${restored} && pnpm exec vibestack check --skip-tests`),
  Tests: inApp("tests", `${restored} && pnpm test`),
  Exploration: inApp("exploration", `${restored} && pnpm exec vibestack explore`),
  Preview: inApp("preview", `${restored} && pnpm build`),
};

/** @throws {never} */
export function commandForStage(stage: Stage, overrides?: Partial<Readonly<Record<Stage, string>>>): string {
  return overrides?.[stage] ?? stageCommands[stage];
}

/** @throws {never} */
export function cacheObjectKey(scope: string, runKey: string, stage: Stage): string {
  const safe = (part: string) => part.replace(/[^A-Za-z0-9._-]/g, "_") || "default";
  return `checks/${safe(scope)}/${safe(runKey)}/${stage.toLowerCase()}.json`;
}

/** @throws {never} */
export function buildsTheApp(stage: Stage, trigger: Trigger): boolean {
  return stage === "Preview" && trigger === "Merge";
}

const bundleLimit = 25 * 1024 * 1024;
const batchLimit = 3 * 1024 * 1024;

export const mostBatches = 2 * Math.ceil(bundleLimit / batchLimit) + 1;

const intoSite = [
  "cd app || exit 1",
  "if [ -f package.json ]; then",
  "  site=$(node -e 'const p = require(\"./package.json\"); process.stdout.write(String((p.slop && p.slop.dist) || \"dist\"))') || exit 1",
  "  case \"$site\" in /*|*..*) echo \"package.json names $site as the built app, outside the app\" >&2; exit 4;; esac",
  "  cd \"$site\" || { echo \"the build wrote no $site folder\" >&2; exit 4; }",
  "fi",
].join("\n");

const findFiles = [
  "find . -name .git -prune -o -name node_modules -prune -o -type f",
  ...[".env", ".env.*", ".npmrc", ".netrc", ".pypirc", ".git-credentials", "credentials.json", "*service-account*.json", "*.pem", "*.key", "*.p12", "*.p8", "*.pfx", "*.jks", "*.keystore", "*.mobileprovision", "id_rsa", "id_ed25519"].map((pattern) => `! -iname '${pattern}'`),
  "-print",
].join(" ");

const siteFiles = [
  `paths=$(${findFiles}) || exit 4`,
  '[ -n "$paths" ] || exit 0',
  "paths=$(printf '%s\\n' \"$paths\" | LC_ALL=C sort) || exit 4",
  "printf '%s\\n' \"$paths\"",
].join("\n");

/** @throws {never} */
export function listScript(source: boolean): string {
  return [
    source ? "cd app || exit 1" : intoSite,
    `${siteFiles} | while IFS= read -r file; do`,
    'case "$file" in ./*) ;; *) exit 4;; esac',
    '[ -f "$file" ] && [ ! -L "$file" ] || exit 4',
    '  size=$(wc -c < "$file") || exit 4',
    "  printf '%s\\t%s\\n' \"$size\" \"${file#./}\"",
    "done",
  ].join("\n");
}

export interface SiteFile {
  readonly path: string;
  readonly size: number;
}

export interface Batch {
  readonly from: number;
  readonly to: number;
}

export type Listed =
  | { readonly kind: "files"; readonly files: ReadonlyArray<SiteFile> }
  | { readonly kind: "refused"; readonly why: string };

function safePath(path: string): boolean {
  return !/[\\:\t\r\n]/.test(path) && path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

/** @throws {never} */
export function listed(listing: string): Listed {
  const files: Array<SiteFile> = [];
  for (const line of listing.split("\n")) {
    if (line === "") continue;
    const tab = line.indexOf("\t");
    const size = Number(line.slice(0, tab));
    const path = line.slice(tab + 1);
    if (tab <= 0 || !Number.isInteger(size) || size < 0 || !safePath(path)) return { kind: "refused", why: `the built app lists a file it cannot serve: ${line.slice(0, 200)}` };
    files.push({ path, size });
  }
  const total = files.reduce((sum, file) => sum + file.size, 0);
  return total > bundleLimit ? { kind: "refused", why: `the built app is ${Math.ceil(total / 1024 / 1024)} MiB, more than 25 MiB` } : { kind: "files", files };
}

/** @throws {never} */
export function batchesOf(files: ReadonlyArray<SiteFile>): ReadonlyArray<Batch> {
  const batches: Array<Batch> = [];
  let from = 1;
  let size = 0;
  files.forEach((file, index) => {
    const line = index + 1;
    if (line > from && size + file.size > batchLimit) {
      batches.push({ from, to: line - 1 });
      from = line;
      size = 0;
    }
    size += file.size;
  });
  if (files.length >= from) batches.push({ from, to: files.length });
  return batches;
}

/** @throws {never} */
export function packScript(batch: Batch, source: boolean): string {
  return [
    source ? "cd app || exit 1" : intoSite,
    `${siteFiles} | sed -n '${String(batch.from)},${String(batch.to)}p' | while IFS= read -r file; do`,
    'case "$file" in ./*) ;; *) exit 4;; esac',
    '[ -f "$file" ] && [ ! -L "$file" ] || exit 4',
    '  encoded=$(base64 < "$file") || exit 4',
    "  printf '%s\\t' \"${file#./}\"",
    "  printf '%s' \"$encoded\" | tr -d '\\n' || exit 4",
    "  printf '\\n'",
    "done",
  ].join("\n");
}

/** @throws {never} */
export function unpacked(packed: string, batch: ReadonlyArray<SiteFile>): ReadonlyArray<{ readonly path: string; readonly base64: string }> | undefined {
  const files: Array<{ readonly path: string; readonly base64: string }> = [];
  for (const line of packed.split("\n")) {
    if (line === "") continue;
    const tab = line.indexOf("\t");
    const path = line.slice(0, tab);
    const base64 = line.slice(tab + 1);
    const entry = batch[files.length];
    if (tab <= 0 || entry?.path !== path || base64.length !== 4 * Math.ceil(entry.size / 3)) return undefined;
    const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
    if (base64.length / 4 * 3 - padding !== entry.size || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return undefined;
    files.push({ path, base64 });
  }
  return files.length === batch.length ? files : undefined;
}

/** @throws {never} */
export function isMainBranchRef(ref: string): boolean {
  return ref === "main" || ref === "refs/heads/main";
}

function baseHeaders(config: ChecksProviderConfig, extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return {
    ...(config.namespace !== undefined && config.namespace !== "" ? { "x-vibestack-namespace": config.namespace } : {}),
    ...extra,
  };
}

function trimSlash(url: string): string {
  return url.replace(/\/+$/, "");
}

export async function lookupStageCache(
  config: ChecksProviderConfig,
  scope: string,
  runKey: string,
  stage: Stage,
): Promise<CacheProbe> {
  if (config.storage) {
    const object = await config.storage.head("checks/" + cacheObjectKey(scope, runKey, stage));
    const metadata = object?.customMetadata;
    return { hit: metadata?.passed === "true", trusted: metadata?.trusted === "true", digest: object?.etag };
  }
  if (config.r2Url === "" || config.r2Bucket === "") {
    return { hit: false, trusted: false };
  }
  const objectKey = cacheObjectKey(scope, runKey, stage);
  const url = `${trimSlash(config.r2Url)}/${encodeURIComponent(config.r2Bucket)}/${objectKey}`;
  const response = await fetch(url, {
    method: "HEAD",
    headers: baseHeaders(config),
  });
  if (response.status !== 200) {
    return { hit: false, trusted: false };
  }
  const trusted = response.headers.get("x-amz-meta-trusted") === "true";
  const passed = response.headers.get("x-amz-meta-passed") !== "false";
  const etag = response.headers.get("etag") ?? undefined;
  return { hit: passed, trusted, ...(etag !== undefined ? { digest: etag } : {}) };
}

export async function storeStageCache(
  config: ChecksProviderConfig,
  scope: string,
  runKey: string,
  stage: Stage,
  trigger: Trigger,
  output: string,
): Promise<boolean> {
  const body = JSON.stringify({ runKey, stage, trigger, passed: true, output });
  if (config.storage) {
    await config.storage.put("checks/" + cacheObjectKey(scope, runKey, stage), body, {
      customMetadata: { trusted: String(trigger === "Merge"), passed: "true" },
    });
    return true;
  }
  if (config.r2Url === "" || config.r2Bucket === "") return false;
  const objectKey = cacheObjectKey(scope, runKey, stage);
  const url = `${trimSlash(config.r2Url)}/${encodeURIComponent(config.r2Bucket)}/${objectKey}`;
  const response = await fetch(url, {
    method: "PUT",
    headers: baseHeaders(config, {
      "content-type": "application/json",
      "x-amz-meta-trusted": trigger === "Merge" ? "true" : "false",
      "x-amz-meta-passed": "true",
    }),
    body,
  });
  return response.ok;
}
