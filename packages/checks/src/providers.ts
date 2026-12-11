// spec/checks/index.md, "Story: Check every change"; spec/checks/index.md, "Story: Stop paying for stale runs"
import { threadNumberOf } from "@vc/kit";
import type { InstanceKey } from "@vc/kit";
import type { Stage, Trigger } from "../gen/checks.ts";

export interface ChecksProviderConfig {
  readonly boatUrl: string;
  readonly r2Url: string;
  readonly artifactsUrl: string;
  readonly boatApiKey: string;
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
  Restore: "if [ -f package.json ]; then if [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile --prefer-offline; else pnpm install --prefer-offline; fi; else printf 'restore:ready\\n'; fi",
  Generate: "if [ -f package.json ] && [ -d spec ]; then pnpm exec vibestack gen; elif [ -f package.json ]; then printf 'generate:skipped (no spec/)\\n'; else printf 'generate:ready\\n'; fi",
  Model: "if [ -f package.json ] && [ -d spec ]; then pnpm exec vibestack check --skip-tests; elif [ -f package.json ]; then printf 'model:skipped (no spec/)\\n'; else printf 'model:ready\\n'; fi",
  Simulate: "if [ -f package.json ] && [ -d spec ]; then pnpm exec vibestack check --skip-tests; elif [ -f package.json ]; then printf 'simulate:skipped (no spec/)\\n'; else printf 'simulate:ready\\n'; fi",
  Replay: "if [ -f package.json ] && [ -d spec ]; then pnpm exec vibestack conformance; elif [ -f package.json ]; then printf 'replay:skipped (no spec/)\\n'; else printf 'replay:ready\\n'; fi",
  Types: "if [ -f package.json ]; then if grep -q '\"typecheck\"' package.json; then pnpm typecheck; elif [ -f tsconfig.json ]; then pnpm exec tsc --noEmit; else printf 'types:skipped (no spec/)\\n'; fi; else printf 'types:ready\\n'; fi",
  Proofs: "if [ -f package.json ] && [ -d spec ]; then pnpm exec vibestack check --skip-tests; elif [ -f package.json ]; then printf 'proofs:skipped (no spec/)\\n'; else printf 'proofs:ready\\n'; fi",
  Tests: "if [ -f package.json ]; then if grep -q '\"test\"' package.json; then pnpm test; else printf 'tests:skipped (no spec/)\\n'; fi; else printf 'tests:ready\\n'; fi",
  Exploration: "if [ -f package.json ] && [ -d spec ]; then pnpm exec vibestack explore; elif [ -f package.json ]; then printf 'exploration:skipped (no spec/)\\n'; else printf 'exploration:ready\\n'; fi",
  Preview: "if [ -f package.json ]; then if grep -q '\"build\"' package.json; then pnpm build; else printf 'preview:ready\\n'; fi; else printf 'preview:ready\\n'; fi",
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
export function checksRunKey(thread: string, runId: string | number): InstanceKey {
  return `${thread}:${runId}` as InstanceKey;
}

/** @throws {never} */
export function threadFromRunKey(runKey: string): string {
  const colon = runKey.indexOf(":");
  const base = colon >= 0 ? runKey.slice(0, colon) : runKey;
  return base.replace(/^refs\/heads\/(?:thread\/)?/, "");
}

/** @throws {never} */
export function parseThreadNumber(runKey: string): number {
  return threadNumberOf(threadFromRunKey(runKey));
}

/** @throws {never} */
export function isLocalBoatUrl(url: string): boolean {
  return /^https?:\/\/(?:127\.0\.0\.1|localhost)(?=[:/]|$)/i.test(url.trim());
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

export async function createBoatSandbox(
  config: ChecksProviderConfig,
  name: string,
): Promise<{ readonly id: string; readonly ready: boolean }> {
  if (config.boatUrl.trim() === "") {
    throw new Error("boat endpoint is not configured");
  }
  const response = await fetch(`${trimSlash(config.boatUrl)}/sandboxes`, {
    method: "POST",
    headers: baseHeaders(config, {
      authorization: `Bearer ${config.boatApiKey}`,
      "content-type": "application/json",
    }),
    body: JSON.stringify({ name, type: "default", ttlSeconds: 600 }),
  });
  const payload = (await response.json()) as {
    readonly ok?: boolean;
    readonly sandbox?: { readonly id?: string; readonly state?: string };
    readonly error?: { readonly message?: string };
  };
  if (!response.ok || payload.sandbox?.id === undefined) {
    throw new Error(`boat create sandbox failed (${response.status}): ${payload.error?.message ?? "unknown error"}`);
  }
  return { id: payload.sandbox.id, ready: payload.sandbox.state === "ready" };
}

export async function isBoatSandboxReady(config: ChecksProviderConfig, sandboxId: string): Promise<boolean> {
  const infoRes = await fetch(`${trimSlash(config.boatUrl)}/sandboxes/${encodeURIComponent(sandboxId)}`, {
    method: "GET",
    headers: baseHeaders(config, { authorization: `Bearer ${config.boatApiKey}` }),
  });
  if (!infoRes.ok) return false;
  const info = (await infoRes.json()) as { readonly sandbox?: { readonly state?: string } };
  return info.sandbox?.state === "ready";
}

export async function stopBoatSandbox(config: ChecksProviderConfig, sandboxId: string): Promise<void> {
  await fetch(`${trimSlash(config.boatUrl)}/sandboxes/${encodeURIComponent(sandboxId)}/stop`, {
    method: "POST",
    headers: baseHeaders(config, {
      authorization: `Bearer ${config.boatApiKey}`,
      "content-type": "application/json",
    }),
    body: "{}",
  }).catch(() => undefined);
}

export async function executeBoatCommand(
  config: ChecksProviderConfig,
  sandboxId: string,
  stage: Stage,
  commandOverride?: string,
): Promise<StageExecution> {
  const started = Date.now();
  const command = commandOverride ?? commandForStage(stage, config.stageCommands);
  const response = await fetch(`${trimSlash(config.boatUrl)}/sandboxes/${encodeURIComponent(sandboxId)}/commands`, {
    method: "POST",
    headers: baseHeaders(config, {
      authorization: `Bearer ${config.boatApiKey}`,
      "content-type": "application/json",
    }),
    body: JSON.stringify({ command, timeoutSeconds: 60 }),
  });
  const payload = (await response.json()) as {
    readonly ok?: boolean;
    readonly success?: boolean;
    readonly exitCode?: number;
    readonly stdout?: string;
    readonly stderr?: string;
  };
  const elapsedSeconds = Math.max(1, Math.ceil((Date.now() - started) / 1000));
  const passed = response.ok && payload.ok === true && payload.success === true && payload.exitCode === 0;
  const output = [payload.stdout ?? "", payload.stderr ?? ""].filter((s) => s !== "").join("\n").trim();
  return { passed, seconds: elapsedSeconds, output, sandboxId };
}

export async function runStageInBoat(
  config: ChecksProviderConfig,
  runKey: string,
  stage: Stage,
  commandOverride?: string,
): Promise<StageExecution> {
  const safeName = `chk-${runKey.replace(/[^a-z0-9-]/gi, "").toLowerCase().slice(0, 18) || "run"}-${stage.toLowerCase()}`;
  const created = await createBoatSandbox(config, safeName);
  try {
    return await executeBoatCommand(config, created.id, stage, commandOverride);
  } finally {
    await stopBoatSandbox(config, created.id);
  }
}

export async function verifyArtifactsReachable(config: ChecksProviderConfig, repo: string): Promise<boolean> {
  if (config.artifactsUrl === "") return false;
  const response = await fetch(`${trimSlash(config.artifactsUrl)}/${repo}/info/refs?service=git-upload-pack`, {
    method: "GET",
    headers: baseHeaders(config),
  }).catch(() => undefined);
  return response !== undefined && response.status < 500;
}
