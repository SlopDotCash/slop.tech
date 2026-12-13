// spec/builds/index.md, "Story: Create the app"
import { Schema } from "effect";

const identifier = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/));
const sha256 = Schema.String.check(Schema.isPattern(/^[a-f0-9]{64}$/));
const nonnegative = Schema.Int.check(Schema.isGreaterThanOrEqualTo(0));
const positive = Schema.Int.check(Schema.isGreaterThan(0));
const os = Schema.Literals(["ios", "android", "macos", "windows", "linux"]);
const platform = Schema.Literals(["macos", "windows", "linux"]);
const device = Schema.Literals(["ios", "android", "desktop", "browser"]);
export const NativeArtifact = Schema.Struct({
  name: identifier,
  size: positive,
  sha256,
  url: Schema.String,
  signature: Schema.optional(Schema.String),
});
export type NativeArtifact = typeof NativeArtifact.Type;

export const NativeSession = Schema.Struct({
  id: identifier,
  status: Schema.Literals(["running", "live", "ended"]),
  platform: device,
  streamUrl: Schema.String,
  billedSeconds: nonnegative,
  idleSeconds: nonnegative,
  recordingUrl: Schema.NullOr(Schema.String),
  artifactUrl: Schema.optional(Schema.NullOr(Schema.String)),
  url: Schema.optional(Schema.NullOr(Schema.String)),
});
export type NativeSession = typeof NativeSession.Type;

export const nativePrices = {
  tariff: "native-fixed-v1",
  build: { buyerMicro: 1_000_000, reserveUnits: 3_600_000, maxSeconds: 1800 },
  preview: { buyerMicro: 250_000, reserveUnits: 900_000, maxSeconds: 600 },
  submit: { buyerMicro: 250_000, reserveUnits: 900_000, maxSeconds: 300 },
} as const;
export type NativeAction = "build" | "preview" | "submit";
const price = (action: NativeAction) => Schema.Struct({
  buyerMicro: Schema.Literal(nativePrices[action].buyerMicro),
  reserveUnits: Schema.Literal(nativePrices[action].reserveUnits),
  maxSeconds: Schema.Literal(nativePrices[action].maxSeconds),
});
const metered = Schema.Struct({ operation: Schema.NonEmptyString, requestId: sha256, buyerMicro: positive, maxSeconds: positive });
export const NativePricing = Schema.Struct({
  tariff: Schema.Literal(nativePrices.tariff), build: price("build"), preview: price("preview"), submit: price("submit"),
});
const budget = (action: NativeAction) => Schema.Struct({
  tariff: Schema.Literal(nativePrices.tariff), action: Schema.Literal(action), operation: Schema.NonEmptyString,
  buyerMicro: Schema.Literal(nativePrices[action].buyerMicro),
  maxSeconds: positive.check(Schema.isLessThanOrEqualTo(nativePrices[action].maxSeconds)),
});
export const NativeBudget = Schema.Union([budget("build"), budget("preview"), budget("submit")]);
export type NativeBudget = typeof NativeBudget.Type;
/** @throws {never} */
export function nativeBudget(action: NativeAction, operation: string): NativeBudget {
  return { tariff: nativePrices.tariff, action, operation, buyerMicro: nativePrices[action].buyerMicro, maxSeconds: nativePrices[action].maxSeconds };
}

const application = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,199}$/));
export const NativeJob = Schema.Struct({
  budget: Schema.optional(NativeBudget),
  startedAt: Schema.optional(nonnegative),
  deadlineAt: Schema.optional(nonnegative),
  id: identifier,
  org: Schema.NonEmptyString,
  project: Schema.NonEmptyString,
  appId: application,
  unsigned: Schema.Boolean,
  preview: Schema.optional(NativeSession),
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
export const NativeJobView = Schema.Union([
  NativeJob,
  Schema.Struct({ ...NativeJob.fields, status: Schema.Literals(["unconfirmed", "expired", "unavailable"]), artifacts: Schema.Tuple([]) }),
]);
export type NativeJobView = typeof NativeJobView.Type;

export const NativeReceipt = Schema.Struct({
  id: identifier,
  status: Schema.Literals(["unconfirmed", "submitted", "in_review", "released", "rejected"]),
  url: Schema.optional(Schema.String),
  reason: Schema.optional(Schema.String),
});
export type NativeReceipt = typeof NativeReceipt.Type;

export const NativeTrack = Schema.Literals([
  "AppStore", "TestFlightExternal", "GooglePlay", "PlayClosedTesting",
  "MacAppStore", "MicrosoftStore", "SnapCandidate", "SnapStore",
]);

const submission = Schema.Struct({
  ...NativeReceipt.fields,
  track: NativeTrack,
  status: Schema.Literals(["unconfirmed", "submitted", "in_review", "released", "rejected"]),
});
const history = Schema.Struct({ runner: Schema.optional(Schema.Literals(["slop", "github"])), jobs: Schema.Array(NativeJob) });
const releases = Schema.Struct({ receipts: Schema.Array(submission) });

export interface NativeStart {
  readonly budget: NativeBudget;
  readonly org: string;
  readonly project: string;
  readonly files: readonly { readonly path: string; readonly base64: string }[];
  readonly target: typeof os.Type;
  readonly platform: typeof platform.Type;
  readonly clientReference: string;
  readonly ref: string;
  readonly build: number;
  readonly appId: string;
  readonly version: string;
  readonly unsigned: boolean;
  readonly signingSecrets?: Readonly<Record<string, string>>;
}

export interface NativePreview {
  readonly budget: NativeBudget;
  readonly target?: typeof os.Type | "web" | "webapp";
  readonly platform: typeof device.Type;
  readonly clientReference: string;
  readonly jobId: string;
  readonly artifactName?: string;
  readonly artifactUrl?: string;
  readonly sha256?: string;
  readonly url?: string;
  readonly idleTimeoutSeconds: number;
}

export interface NativeRelease {
  readonly budget: NativeBudget;
  readonly track: typeof NativeTrack.Type;
  readonly name: string;
  readonly sha256: string;
  readonly version: string;
  readonly appId: string;
  readonly clientReference: string;
  readonly signingSecrets: Readonly<Record<string, string>>;
}

export class RunnerError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  readonly refused: boolean;
  constructor(status: number, message: string, refused = false) {
    super(message);
    this.refused = refused;
    this.status = status;
    this.retryable = status === 429 || status >= 500;
  }
}

const suffixes = {
  ios: { preview: ".app.zip", store: ".ipa" },
  android: { preview: ".apk", store: ".aab" },
  macos: { preview: ".dmg", store: ".pkg" },
  windows: { preview: ".msi", store: ".msix" },
  linux: { preview: ".AppImage", store: ".snap" },
};

/** @throws {never} */
export function nativeArtifact(job: NativeJobView, purpose: "preview" | "store") {
  const suffix = suffixes[job.target][purpose];
  const files = job.artifacts.filter((file) => file.name.endsWith(suffix));
  return job.status === "succeeded" && !job.secretReleased && files.length === 1 ? files[0] : undefined;
}

/** @throws {never} */
export function validRunnerUrl(url: string): boolean {
  const parsed = URL.parse(url);
  return parsed !== null && !parsed.username && !parsed.password &&
    (parsed.protocol === "https:" || (parsed.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname)));
}

type PreviewUpload = { readonly metadata: GitHubNativePreview; readonly body: ReadableStream<Uint8Array> };

export function nativeClient(config: { readonly runners: string; readonly devices: string; readonly token: string; readonly namespace?: string }) {
  const request = async (url: string, key?: string, body?: unknown, upload?: PreviewUpload) => {
    if (!config.token.trim() || !validRunnerUrl(url)) throw new RunnerError(400, "Configure a trusted runner endpoint and token");
    const headers = new Headers({ authorization: `Bearer ${config.token}` });
    if (config.namespace) headers.set("x-vibestack-namespace", config.namespace);
    if (key !== undefined) headers.set("idempotency-key", key);
    if (upload && body) {
      const { budget } = Schema.decodeUnknownSync(Schema.Struct({ budget: NativeBudget }))(body);
      headers.set("content-type", "application/octet-stream");
      headers.set("x-slop-preview", encodeURIComponent(JSON.stringify({ ...upload.metadata, budget })));
    } else if (body !== undefined) headers.set("content-type", "application/json");
    const response = await fetch(url, {
      method: key === undefined ? "GET" : "POST",
      redirect: "error",
      signal: AbortSignal.timeout(120000),
      headers,
      body: upload?.body ?? (body === undefined ? undefined : JSON.stringify(body)),
      ...(upload ? { duplex: "half" } : {}),
    });
    if (!response.ok) throw new RunnerError(response.status, `Runner request failed (HTTP ${response.status})`, [400, 401, 403, 404, 409, 422].includes(response.status));
    return response;
  };
  const read = async <T>(schema: Schema.Codec<T>, url: string, key?: string, body?: unknown, upload?: PreviewUpload) => {
    const res = await request(url, key, body, upload);
    const decoded = Schema.decodeUnknownOption(schema)(await res.json());
    if (decoded._tag === "None") throw new RunnerError(400, "Invalid runner receipt");
    return decoded.value;
  };
  const jobs = config.runners.replace(/\/$/, "") + "/v1/jobs";
  const devices = config.devices.replace(/\/$/, "") + "/v1/sessions";
  const jobUrl = (id: string) => jobs + "/" + encodeURIComponent(id);
  const artifactUrl = (id: string, name: string) => jobUrl(id) + "/artifacts/" + encodeURIComponent(name);
  const end = async (id: string, jobId: string) => {
    const session = await read(NativeSession, devices + "/" + encodeURIComponent(id) + "/end", "end-" + id, { jobId });
    if (session.id !== id || session.status !== "ended") throw new RunnerError(409, "Could not verify the end of this preview");
    return session;
  };
  return {
    pricing: () => read(NativePricing, config.runners.replace(/\/$/, "") + "/v1/pricing"),
    metered: (requestId: string) => read(metered, config.runners.replace(/\/$/, "") + "/v1/metering/" + encodeURIComponent(requestId)),
    async history(org: string, project: string, target: NativeJob["target"]) {
      const query = new URLSearchParams({ org, project, target });
      const response = await read(history, jobs + "?" + query.toString());
      return response.jobs;
    },
    async receipts(jobId: string) {
      const response = await read(releases, jobUrl(jobId) + "/releases");
      return response.receipts;
    },
    async start(input: NativeStart, key: string) {
      const job = await read(NativeJob, jobs, key, input);
      if (job.org !== input.org || job.project !== input.project || job.appId !== input.appId || job.unsigned !== input.unsigned ||
          job.target !== input.target || job.ref !== input.ref || job.build !== input.build ||
          job.clientReference !== input.clientReference || job.platform !== input.platform) {
        throw new RunnerError(409, "Runner returned another build");
      }
      return job;
    },
    async job(id: string) {
      const job = await read(NativeJob, jobUrl(id));
      if (job.id !== id) throw new RunnerError(409, "Runner job changed");
      return job;
    },
    async artifact(id: string, file: NativeArtifact) {
      const response = await request(artifactUrl(id, file.name));
      if (!response.body) throw new RunnerError(409, "No installer was received");
      return response.body;
    },
    active: (job: string) => read(Schema.NullOr(NativeSession), devices + "/active/" + encodeURIComponent(job)),
    async open(input: NativePreview, key: string, upload?: PreviewUpload) {
      const session = await read(NativeSession, devices, key, input, upload);
      if (session.platform === input.platform && session.status === "ended") return session;
      if (session.platform !== input.platform || !validRunnerUrl(session.streamUrl) ||
          (session.artifactUrl !== input.artifactUrl) || (session.url && session.url !== input.url)) {
        await end(session.id, input.jobId);
        throw new RunnerError(409, "Device session did not match the preview");
      }
      return session;
    },
    end,
    release: (id: string, input: NativeRelease, key: string) => read(NativeReceipt, jobUrl(id) + "/releases", key, input),
  };
}

export const nativeDestinations = {
  ios: { name: "iOS", host: "macos", device: "ios", tracks: ["TestFlightExternal", "AppStore"] },
  android: { name: "Android", host: "linux", device: "android", tracks: ["PlayClosedTesting", "GooglePlay"] },
  macos: { name: "macOS", host: "macos", device: "desktop", tracks: ["MacAppStore"] },
  windows: { name: "Windows", host: "windows", device: "desktop", tracks: ["MicrosoftStore"] },
  linux: { name: "Linux", host: "linux", device: "desktop", tracks: ["SnapCandidate", "SnapStore"] },
} as const satisfies Record<NativeJob["target"], { name: string; host: NativeJob["platform"]; device: NativeSession["platform"]; tracks: readonly (typeof NativeTrack.Type)[] }>;
const scope = { runner: Schema.optional(Schema.Literals(["slop", "github"])), org: Schema.NonEmptyString, project: Schema.NonEmptyString, target: os };
const build = { ...scope, version: positive, appId: application };
const job = { ...build, jobId: identifier, ref: Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/)) };
export const NativeRequest = Schema.Union([
  Schema.Struct({ ...scope, action: Schema.Literal("history") }),
  Schema.Struct({ ...scope, action: Schema.Literal("runner") }),
  Schema.Struct({ ...build, action: Schema.Literal("build") }),
  Schema.Struct({ ...job, action: Schema.Literal("retry") }),
  Schema.Struct({ ...job, action: Schema.Literal("refresh") }),
  Schema.Struct({ ...job, action: Schema.Literal("stop"), sessionId: identifier }),
  Schema.Struct({ ...job, action: Schema.Literals(["download", "preview"]), checksum: sha256 }),
  Schema.Struct({ ...job, action: Schema.Literal("submit"), checksum: sha256, track: NativeTrack, rejected: Schema.optional(identifier) }),
]);
export type NativeRequest = typeof NativeRequest.Type;
export const NativeResponse = Schema.Union([
  Schema.Struct({ ...history.fields, jobs: Schema.Array(NativeJobView) }),
  Schema.Struct({ job: NativeJobView, receipts: Schema.optional(Schema.Array(submission)) }),
]);
export type NativeResponse = typeof NativeResponse.Type;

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

export interface NativeStream extends Pick<NativeArtifact, "sha256" | "size"> { readonly body: ReadableStream<Uint8Array> }
