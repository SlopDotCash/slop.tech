// spec/checks/index.md, "Story: Check every change"; spec/checks/index.md, "Story: Stop paying for stale runs"
import type { Stage, Trigger } from "../gen/checks.ts";

export interface ChecksProviderConfig {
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

const stageCommands: Readonly<Record<Stage, string>> = {
  Restore: "if [ -f package.json ]; then pnpm install --frozen-lockfile --prefer-offline; else printf 'restore:ready\\n'; fi",
  Generate: "if [ -f package.json ]; then pnpm exec vibestack gen; else printf 'generate:ready\\n'; fi",
  Model: "if [ -f package.json ]; then pnpm exec vibestack check --skip-tests; else printf 'model:ready\\n'; fi",
  Simulate: "if [ -f package.json ]; then pnpm exec vibestack check --skip-tests; else printf 'simulate:ready\\n'; fi",
  Replay: "if [ -f package.json ]; then pnpm exec vibestack conformance; else printf 'replay:ready\\n'; fi",
  Types: "if [ -f package.json ]; then pnpm typecheck; else printf 'types:ready\\n'; fi",
  Proofs: "if [ -f package.json ]; then pnpm exec vibestack check --skip-tests; else printf 'proofs:ready\\n'; fi",
  Tests: "if [ -f package.json ]; then pnpm test; else printf 'tests:ready\\n'; fi",
  Exploration: "if [ -f package.json ]; then pnpm exec vibestack explore; else printf 'exploration:ready\\n'; fi",
  Preview: "if [ -f package.json ]; then pnpm build; else printf 'preview:ready\\n'; fi",
};

/** @throws {never} */
export function commandForStage(stage: Stage, overrides?: Partial<Readonly<Record<Stage, string>>>): string {
  return overrides?.[stage] ?? stageCommands[stage];
}

/** @throws {never} */
export function cacheObjectKey(runKey: string, stage: Stage): string {
  const safeKey = runKey.replace(/[^A-Za-z0-9._-]/g, "_") || "default";
  return `checks/${safeKey}/${stage.toLowerCase()}.json`;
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
  runKey: string,
  stage: Stage,
): Promise<CacheProbe> {
  if (config.r2Url === "" || config.r2Bucket === "") {
    return { hit: false, trusted: false };
  }
  const objectKey = cacheObjectKey(runKey, stage);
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
  runKey: string,
  stage: Stage,
  trigger: Trigger,
  output: string,
): Promise<boolean> {
  if (config.r2Url === "" || config.r2Bucket === "") return false;
  const objectKey = cacheObjectKey(runKey, stage);
  const url = `${trimSlash(config.r2Url)}/${encodeURIComponent(config.r2Bucket)}/${objectKey}`;
  const body = JSON.stringify({ runKey, stage, trigger, passed: true, output });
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
