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

const application = Schema.String.check(Schema.isPattern(/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,199}$/));
export const NativeJob = Schema.Struct({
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

export const NativeReceipt = Schema.Struct({
  id: identifier,
  status: Schema.Literals(["submitted", "in_review", "released", "rejected"]),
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
const history = Schema.Struct({ jobs: Schema.Array(NativeJob) });
const releases = Schema.Struct({ receipts: Schema.Array(submission) });

export interface NativeStart {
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
  constructor(status: number, message: string) {
    super(message);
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
export function nativeArtifact(job: NativeJob, purpose: "preview" | "store") {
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

export function nativeClient(config: { readonly runners: string; readonly devices: string; readonly token: string; readonly namespace?: string }) {
  const request = async (url: string, key?: string, body?: unknown) => {
    if (!config.token.trim() || !validRunnerUrl(url)) throw new RunnerError(400, "Configure a trusted runner endpoint and token");
    const headers = new Headers({ authorization: `Bearer ${config.token}` });
    if (config.namespace) headers.set("x-vibestack-namespace", config.namespace);
    if (key !== undefined) headers.set("idempotency-key", key);
    if (body !== undefined) headers.set("content-type", "application/json");
    const response = await fetch(url, {
      method: key === undefined ? "GET" : "POST",
      redirect: "error",
      signal: AbortSignal.timeout(120000),
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) throw new RunnerError(response.status, `Runner request failed (HTTP ${response.status})`);
    return response;
  };
  const read = async <T>(schema: Schema.Codec<T>, url: string, key?: string, body?: unknown) => {
    const res = await request(url, key, body);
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
    async open(input: NativePreview, key: string) {
      const session = await read(NativeSession, devices, key, input);
      if (session.platform !== input.platform || session.status === "ended" || !validRunnerUrl(session.streamUrl) ||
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
const scope = { org: Schema.NonEmptyString, project: Schema.NonEmptyString, target: os };
const build = { ...scope, version: positive, appId: application };
const job = { ...build, jobId: identifier, ref: Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/)) };
export const NativeRequest = Schema.Union([
  Schema.Struct({ ...scope, action: Schema.Literal("history") }),
  Schema.Struct({ ...build, action: Schema.Literal("build") }),
  Schema.Struct({ ...job, action: Schema.Literal("retry") }),
  Schema.Struct({ ...job, action: Schema.Literal("refresh") }),
  Schema.Struct({ ...job, action: Schema.Literal("stop"), sessionId: identifier }),
  Schema.Struct({ ...job, action: Schema.Literals(["download", "preview"]), checksum: sha256 }),
  Schema.Struct({ ...job, action: Schema.Literal("submit"), checksum: sha256, track: NativeTrack, rejected: Schema.optional(identifier) }),
]);
export type NativeRequest = typeof NativeRequest.Type;
export const NativeResponse = Schema.Union([
  history,
  Schema.Struct({ job: NativeJob, receipts: Schema.optional(Schema.Array(submission)) }),
]);
export type NativeResponse = typeof NativeResponse.Type;
