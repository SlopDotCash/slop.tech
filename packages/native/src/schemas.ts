// spec/builds/index.md, "Each native platform offers its own store channels"
import { Schema } from "effect"

export const NativeReceiptStatus = Schema.Literals(["unconfirmed", "submitted", "in_review", "released", "rejected"])
export const NativeTrack = Schema.Literals([
  "AppStore", "TestFlightExternal", "GooglePlay", "PlayClosedTesting",
  "MacAppStore", "MicrosoftStore", "SnapCandidate", "SnapStore",
])

const identifier = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/));
const sha256 = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
const nonnegative = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const positive = Schema.Int.check(Schema.isGreaterThan(0));
const os = Schema.Literals(["ios", "android", "macos", "windows", "linux"]);
const platform = Schema.Literals(["macos", "windows", "linux"]);
export const NativeArtifact = Schema.Struct({
  name: identifier,
  size: positive,
  sha256,
  url: Schema.String,
  signature: Schema.optional(Schema.String),
});
export type NativeArtifact = typeof NativeArtifact.Type;
export const NativeJob = Schema.Struct({
  id: identifier,
  clientReference: Schema.String,
  target: os,
  platform,
  ref: Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/)),
  build: positive,
  billedSeconds: nonnegative,
  secretReleased: Schema.Boolean,
  status: Schema.Literals(["queued", "running", "signing", "succeeded", "failed", "cancelled"]),
  artifacts: Schema.Array(NativeArtifact),
});
export type NativeJob = typeof NativeJob.Type;

export class RunnerError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

const sha = NativeJob.fields.ref;
const text = Schema.NonEmptyString;
export const GitHubNativeBinding = Schema.Struct({
  githubRepo: Schema.String.check(Schema.isPattern(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/)),
  githubCI: Schema.Literal(true), installationId: Schema.String.check(Schema.isPattern(/^[1-9][0-9]*$/)),
  repositoryId: positive, nativeWorkflowId: positive,
  mirrorAuthority: Schema.Struct({ epoch: text }),
  environment: text, publisherKey: text,
});
export type GitHubNativeBinding = typeof GitHubNativeBinding.Type;
export const GitHubNativeBuild = Schema.Struct({
  org: text, project: text, target: NativeJob.fields.target, platform: NativeJob.fields.platform,
  clientReference: text, ref: sha, build: positive, appId: text, version: Schema.String.check(Schema.isPattern(/^[0-9]+(\.[0-9]+){0,3}$/)), unsigned: Schema.Boolean,
});
const release = Schema.Struct({
  jobId: text, name: NativeArtifact.fields.name, sha256, size: positive, artifactId: positive,
  track: NativeTrack, idempotencyKey: text, runId: positive, promote: Schema.Boolean, revision: Schema.optional(text),
});
export const GitHubNativeOperation = Schema.Struct({
  id: Schema.String.check(Schema.isPattern(/^gha-[a-f0-9]{64}$/)),
  binding: GitHubNativeBinding, build: GitHubNativeBuild, workflowSha: sha,
  client: Schema.Struct({ url: text, sha256 }),
  release: Schema.optional(release), createdAt: positive,
});
export type GitHubNativeOperation = typeof GitHubNativeOperation.Type;
export const GitHubNativePreview = Schema.Struct({
  jobId: GitHubNativeOperation.fields.id, build: GitHubNativeBuild,
  artifact: NativeArtifact, idleTimeoutSeconds: positive,
});
export type GitHubNativePreview = typeof GitHubNativePreview.Type;

export const GitHubNativeReceipt = Schema.Struct({
  operation: GitHubNativeOperation, runId: positive, attempt: Schema.Literal(1),
  sequence: positive, issuedAt: positive,
  status: Schema.Literals(["succeeded", "submitted", "in_review", "released", "rejected"]),
  artifacts: Schema.Array(Schema.Struct({ ...NativeArtifact.fields, artifactId: Schema.optional(positive) })),
  revision: Schema.optional(text), reason: Schema.optional(text), url: Schema.optional(text),
});
export type GitHubNativeReceipt = typeof GitHubNativeReceipt.Type;
