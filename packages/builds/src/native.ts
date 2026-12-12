// spec/builds/index.md, "Each native platform offers its own store channels"
import { Schema } from "effect";
import { NativeReceiptStatus, NativeTrack } from "@vc/kit";
export { NativeTrack };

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
export interface NativeStream extends Pick<NativeArtifact, "sha256" | "size"> {
  readonly body: ReadableStream<Uint8Array>;
}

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

export const NativeReceipt = Schema.Struct({
  id: identifier,
  status: NativeReceiptStatus,
  url: Schema.optional(Schema.String),
  reason: Schema.optional(Schema.String),
});
export type NativeReceipt = typeof NativeReceipt.Type;

const SubmissionReceipt = Schema.Struct({
  ...NativeReceipt.fields, track: NativeTrack, jobId: identifier, sha256, idempotencyKey: Schema.NonEmptyString,
});
const NativeReceipts = Schema.Struct({ receipts: Schema.Array(SubmissionReceipt) });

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
  readonly jobId?: string;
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

export function nativeClient(config: { readonly runners: string; readonly devices: string; readonly token: string }) {
  const request = async (url: string, key?: string, body?: unknown) => {
    if (!config.token.trim() || !validRunnerUrl(url)) throw new RunnerError(400, "Configure a trusted runner endpoint and token");
    const headers = new Headers({ authorization: `Bearer ${config.token}` });
    if (key !== undefined) headers.set("idempotency-key", key);
    if (body !== undefined) headers.set("content-type", "application/json");
    const response = await fetch(url, {
      method: key === undefined ? "GET" : "POST",
      redirect: "error",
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
  return {
    artifactUrl,
    async start(input: NativeStart, key: string) {
      const job = await read(NativeJob, jobs, key, input);
      if (job.target !== input.target || job.ref !== input.ref || job.build !== input.build ||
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
    cancel: (id: string) => read(NativeJob, jobUrl(id) + "/cancel", "cancel-" + id),
    expire: (id: string) => read(NativeJob, jobUrl(id) + "/expire", "expire-" + id),
    async stream(id: string, file: NativeArtifact): Promise<NativeStream> {
      const response = await request(artifactUrl(id, file.name));
      const length = response.headers.get("content-length");
      if (response.body === null || (length !== null && Number(length) !== file.size)) {
        await response.body?.cancel();
        throw new RunnerError(409, "Build artifact size differs from the approved package");
      }
      return { body: response.body, sha256: file.sha256, size: file.size };
    },
    async artifact(id: string, file: Pick<NativeArtifact, "name" | "sha256" | "size">) {
      const bytes = await (await request(artifactUrl(id, file.name))).arrayBuffer();
      const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
      const hex = Array.from(digest, (v) => v.toString(16).padStart(2, "0")).join("");
      if (bytes.byteLength !== file.size || hex !== file.sha256) throw new RunnerError(409, "Build artifact integrity check failed");
      return new Uint8Array(bytes);
    },
    async open(input: NativePreview, key: string) {
      const session = await read(NativeSession, devices, key, input);
      if (session.platform !== input.platform || session.status === "ended" || !validRunnerUrl(session.streamUrl) ||
          (session.artifactUrl && session.artifactUrl !== input.artifactUrl) || (session.url && session.url !== input.url)) {
        await read(NativeSession, devices + "/" + encodeURIComponent(session.id) + "/end", "end-" + session.id);
        throw new RunnerError(409, "Device session did not match the preview");
      }
      return session;
    },
    end: (id: string) => read(NativeSession, devices + "/" + encodeURIComponent(id) + "/end", "end-" + id),
    async release(id: string, input: NativeRelease, key: string) {
      const receipt = await read(SubmissionReceipt, jobUrl(id) + "/releases", key, input);
      if (receipt.jobId !== id || receipt.track !== input.track || receipt.sha256 !== input.sha256 || receipt.idempotencyKey !== key) {
        throw new RunnerError(409, "Store returned another submission");
      }
      return receipt;
    },
    async receipts(id: string) {
      const { receipts } = await read(NativeReceipts, jobUrl(id) + "/releases");
      if (receipts.some((row) => row.jobId !== id)) throw new RunnerError(409, "Store returned another job");
      return receipts;
    },
    async status(id: string, releaseId: string) {
      const receipt = await read(NativeReceipt, jobUrl(id) + "/releases/" + encodeURIComponent(releaseId));
      if (receipt.id !== releaseId) throw new RunnerError(409, "Store returned another submission");
      return receipt;
    },
  };
}
