// spec/checks/index.md, "Story: Check every change"; spec/checks/index.md, "Story: Stop paying for stale runs"
import { networkPolicyForTrial, fetchWithoutRedirect, boatAcceptsCommands, fingerprint, SourceRevisionSchema, threadNumberOf, type Instant, type OrgId, type ProjectId } from "@vc/kit";
import { Schema } from "effect";
import type { Stage } from "../gen/checks.ts";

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

export interface StageInput {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly sha?: string;
  readonly stage: Stage;
  readonly previewHtml?: string;
}

export type CacheProbe =
  | { readonly hit: false; readonly trusted: false }
  | { readonly hit: true; readonly trusted: boolean; readonly usedAt: number };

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
  Restore: "pnpm install --frozen-lockfile --ignore-scripts --ignore-pnpmfile --prefer-offline",
  Generate: "pnpm exec spec gen",
  Model: "pnpm exec spec check --frozen --skip-tests",
  Simulate: "pnpm exec spec check --frozen --skip-tests",
  Replay: "pnpm exec spec conformance",
  Types: "pnpm run typecheck",
  Proofs: "pnpm exec spec check --frozen --skip-tests",
  Tests: "pnpm run test",
  Exploration: "pnpm exec spec check --frozen",
  Preview: "pnpm run build",
};

/** @throws {never} */
export function commandForStage(stage: Stage, overrides?: Partial<Readonly<Record<Stage, string>>>): string {
  return overrides?.[stage] ?? stageCommands[stage];
}

/** @throws {never} */
export function cacheObjectKey(input: StageInput, overrides?: ChecksProviderConfig["stageCommands"], trusted = true): string | undefined {
  const { org, project, sha, stage } = input;
  if (!org || !project || !isCommit(sha)) return;
  const steps = orderedStages.slice(0, orderedStages.indexOf(stage) + 1);
  const digest = fingerprint([
    org, project, sha, stage,
    ...steps.map((step) => commandForStage(step, overrides)),
    ...(stage === "Preview" && input.previewHtml !== undefined ? [input.previewHtml] : []),
  ]);
  return `checks/v3/${trusted ? "main" : "branch"}/${digest}`;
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

const isCommit = Schema.is(SourceRevisionSchema.fields.sha);
const miss: CacheProbe = { hit: false, trusted: false };
const utf8 = new TextEncoder();
const receiptBytes = 8 + 32;
const day = 86_400_000;

function stageReceipt(config: ChecksProviderConfig, input: StageInput, trusted: boolean) {
  if (!config.r2Url || !config.r2Bucket || !config.r2Token.trim()) return;
  const key = cacheObjectKey(input, config.stageCommands, trusted);
  if (!key) return;
  return {
    url: `${trimSlash(config.r2Url)}/${encodeURIComponent(config.r2Bucket)}/${key}`,
    headers: baseHeaders(config, { authorization: `Bearer ${config.r2Token}` }),
    signingKey: () => crypto.subtle.importKey("raw", utf8.encode(config.r2Token), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]),
    message: (at: number) => utf8.encode(JSON.stringify(["passed", key, at])),
  };
}

export async function lookupStageCache(config: ChecksProviderConfig, input: StageInput, now: Instant): Promise<CacheProbe> {
  for (const trusted of [true, false]) {
    const receipt = stageReceipt(config, input, trusted);
    if (!receipt) return miss;
    const response = await fetchWithoutRedirect(receipt.url, { headers: receipt.headers });
    if (response.status !== 200 || response.headers.get("content-length") !== String(receiptBytes)) {
      await response.body?.cancel();
      if (response.status === 404) continue;
      return miss;
    }
    const body = new Uint8Array(await response.arrayBuffer());
    if (body.length !== receiptBytes) return miss;
    const at = new DataView(body.buffer).getFloat64(0);
    const age = now - at;
    const days = input.stage === "Proofs" || input.stage === "Model" ? 30 : 14;
    if (!Number.isSafeInteger(at) || age < 0 || age >= days * day) continue;
    const valid = await crypto.subtle.verify("HMAC", await receipt.signingKey(), body.subarray(8), receipt.message(at));
    return valid ? { hit: true, trusted, usedAt: at } : miss;
  }
  return miss;
}

export async function storeStageCache(config: ChecksProviderConfig, input: StageInput, trusted: boolean, at: Instant): Promise<boolean> {
  const receipt = stageReceipt(config, input, trusted);
  if (!receipt) return false;
  const signature = await crypto.subtle.sign("HMAC", await receipt.signingKey(), receipt.message(at));
  const body = new Uint8Array(receiptBytes);
  new DataView(body.buffer).setFloat64(0, at);
  body.set(new Uint8Array(signature), 8);
  const response = await fetchWithoutRedirect(receipt.url, {
    method: "PUT",
    headers: { ...receipt.headers, "content-type": "application/octet-stream" },
    body,
  });
  await response.body?.cancel();
  return response.ok;
}

export async function createBoatSandbox(
  config: ChecksProviderConfig,
  name: string,
  idempotencyKey: string,
  trial: boolean,
): Promise<{ readonly id: string; readonly ready: boolean }> {
  if (config.boatUrl.trim() === "") {
    throw new Error("boat endpoint is not configured");
  }
  const response = await fetch(`${trimSlash(config.boatUrl)}/sandboxes`, {
    method: "POST",
    headers: baseHeaders(config, {
      authorization: `Bearer ${config.boatApiKey}`,
      "idempotency-key": idempotencyKey,
      "content-type": "application/json",
    }),
    body: JSON.stringify({ name, type: "default", ttlSeconds: 600, noEnv: true, ...(trial && { network: networkPolicyForTrial(trial) }) }),
  });
  const payload = (await response.json()) as {
    readonly ok?: boolean;
    readonly sandbox?: { readonly id?: string; readonly state?: string };
    readonly error?: { readonly message?: string };
  };
  if (!response.ok || payload.sandbox?.id === undefined) {
    throw new Error(`boat create sandbox failed (${response.status}): ${payload.error?.message ?? "unknown error"}`);
  }
  return { id: payload.sandbox.id, ready: boatAcceptsCommands(payload.sandbox.state) };
}

export async function isBoatSandboxReady(config: ChecksProviderConfig, sandboxId: string): Promise<boolean> {
  const infoRes = await fetch(`${trimSlash(config.boatUrl)}/sandboxes/${encodeURIComponent(sandboxId)}`, {
    method: "GET",
    headers: baseHeaders(config, { authorization: `Bearer ${config.boatApiKey}` }),
  });
  if (!infoRes.ok) {
    await infoRes.body?.cancel();
    return false;
  }
  const info = (await infoRes.json()) as { readonly sandbox?: { readonly id?: string; readonly state?: string } };
  return info.sandbox?.id === sandboxId && boatAcceptsCommands(info.sandbox.state);
}

export async function stopBoatSandbox(config: ChecksProviderConfig, sandboxId: string): Promise<void> {
  const response = await fetch(`${trimSlash(config.boatUrl)}/sandboxes/${encodeURIComponent(sandboxId)}/stop`, {
    method: "POST",
    headers: baseHeaders(config, {
      authorization: `Bearer ${config.boatApiKey}`,
      "content-type": "application/json",
    }),
    body: "{}",
  }).catch(() => undefined);
  await response?.body?.cancel();
}

const isCommandResult = Schema.is(Schema.Struct({
  ok: Schema.Boolean,
  success: Schema.Boolean,
  exitCode: Schema.NullOr(Schema.Int),
  timedOut: Schema.optional(Schema.Boolean),
  oomKilled: Schema.optional(Schema.Boolean),
  signal: Schema.optional(Schema.NullOr(Schema.String)),
  stdout: Schema.optional(Schema.String),
  stderr: Schema.optional(Schema.String),
}));

export async function executeBoatCommand(
  config: ChecksProviderConfig,
  sandboxId: string,
  input: StageInput,
): Promise<StageExecution> {
  const started = Date.now();
  if (!isCommit(input.sha)) {
    return { passed: false, seconds: 1, output: "Missing revision for this check.", sandboxId };
  }
  const command = [
    "set -eu",
    "test -e .git && test -f package.json || { echo 'Missing checkout' >&2; exit 1; }",
    "changes=$(git status --porcelain)",
    `test "$(git rev-parse --verify HEAD)" = "${input.sha}" && test -z "$changes" || { echo "Mismatched checkout" >&2; exit 1; }`,
    commandForStage(input.stage, config.stageCommands),
  ].join("\n");
  const response = await fetch(`${trimSlash(config.boatUrl)}/sandboxes/${encodeURIComponent(sandboxId)}/commands`, {
    method: "POST",
    headers: baseHeaders(config, {
      authorization: `Bearer ${config.boatApiKey}`,
      "content-type": "application/json",
    }),
    body: JSON.stringify({ command, timeoutSeconds: 60 }),
  });
  const payload: unknown = await response.json().catch(() => undefined);
  const elapsedSeconds = Math.max(1, Math.ceil((Date.now() - started) / 1000));
  if (!isCommandResult(payload)) {
    return { passed: false, seconds: elapsedSeconds, output: "The container did not return a command result.", sandboxId };
  }
  const passed = response.ok && payload.ok && payload.success && payload.exitCode === 0 &&
    !payload.timedOut && !payload.oomKilled && !payload.signal;
  const output = [payload.stdout ?? "", payload.stderr ?? ""].filter((s) => s !== "").join("\n").trim();
  return { passed, seconds: elapsedSeconds, output, sandboxId };
}

export async function verifyArtifactsReachable(config: ChecksProviderConfig, repo: string): Promise<boolean> {
  if (config.artifactsUrl === "") return false;
  const response = await fetch(`${trimSlash(config.artifactsUrl)}/${repo}/info/refs?service=git-upload-pack`, {
    method: "GET",
    headers: baseHeaders(config),
  }).catch(() => undefined);
  return response !== undefined && response.status < 500;
}
