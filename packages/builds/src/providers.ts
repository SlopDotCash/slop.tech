import { Context, Effect, Layer } from "effect";
import type { Endpoints } from "@vc/kit";
import type { Platform, ReleaseTrack } from "../gen/builds.ts";
import { builtOn, triedOn } from "../gen/builds.ts";
import { signAscEs256Jwt } from "./crypto.ts";
import type { OrgSigningKey } from "./vault.ts";

export interface ProviderError {
  readonly retryable: boolean;
  readonly message: string;
  readonly status?: number;
}

export interface RunnerJobSummary {
  readonly id: string;
  readonly status: string;
  readonly platform: string;
  readonly billedSeconds: number;
  readonly secretReleased: boolean;
  readonly artifacts: readonly { readonly name: string; readonly sha256: string; readonly size: number; readonly url: string }[];
}

export interface WindowsSignResult {
  readonly signed: boolean;
  readonly mode: string;
  readonly signedDigest?: string;
  readonly signature: string | null;
}

export interface DeviceSessionSummary {
  readonly id: string;
  readonly status: string;
  readonly platform: string;
  readonly streamUrl: string;
  readonly billedSeconds: number;
  readonly idleSeconds: number;
  readonly recordingUrl: string | null;
}

export interface BuildsProvidersShape {
  /** @throws {never} */
  readonly runnerArtifactUrl: (jobId: string, name: string) => string;
  readonly submitRunnerJob: (input: {
    readonly target: Platform;
    readonly clientReference: string;
    readonly repo: string;
    readonly ref: string;
    readonly unsigned: boolean;
    readonly signingKey?: OrgSigningKey;
    readonly idempotencyKey: string;
  }) => Effect.Effect<RunnerJobSummary, ProviderError>;
  readonly getRunnerJob: (jobId: string) => Effect.Effect<RunnerJobSummary, ProviderError>;
  readonly cancelRunnerJob: (jobId: string) => Effect.Effect<RunnerJobSummary, ProviderError>;
  readonly downloadRunnerArtifact: (jobId: string, name: string) => Effect.Effect<Uint8Array, ProviderError>;
  readonly signWindowsArtifact: (input: {
    readonly artifactSha256: string;
    readonly artifactName: string;
    readonly unsigned: boolean;
    readonly signingKey?: OrgSigningKey;
  }) => Effect.Effect<WindowsSignResult, ProviderError>;
  readonly lookupAppStoreApp: (input: {
    readonly key: OrgSigningKey;
    readonly bundleId: string;
    readonly nowSec: number;
  }) => Effect.Effect<{ readonly appId: string; readonly name: string } | undefined, ProviderError>;
  readonly submitAppStoreReview: (input: {
    readonly key: OrgSigningKey;
    readonly appId: string;
    readonly versionString: string;
    readonly buildVersion: string;
    readonly platform: "IOS" | "MAC_OS";
    readonly nowSec: number;
  }) => Effect.Effect<{ readonly buildId: string; readonly versionId: string; readonly submissionId: string }, ProviderError>;
  readonly submitNotary: (input: {
    readonly key: OrgSigningKey;
    readonly submissionName: string;
    readonly sha256: string;
    readonly nowSec: number;
  }) => Effect.Effect<{ readonly id: string; readonly status: string }, ProviderError>;
  readonly uploadPlayRelease: (input: {
    readonly key: OrgSigningKey;
    readonly packageName: string;
    readonly aabBytes: Uint8Array;
    readonly track: "internal" | "alpha" | "beta" | "production";
    readonly releaseName: string;
  }) => Effect.Effect<{ readonly editId: string; readonly versionCode: number; readonly sha256: string }, ProviderError>;
  readonly publishDesktopFeed: (input: {
    readonly bucket: string;
    readonly prefix: string;
    readonly version: string;
    readonly platform: Platform;
    readonly artifactName: string;
    readonly artifactBytes: Uint8Array;
    readonly signature: string | null;
    readonly unsigned: boolean;
  }) => Effect.Effect<{ readonly downloadUrl: string; readonly feedUrl: string; readonly artifactKey: string }, ProviderError>;
  readonly deleteR2Object: (bucket: string, key: string) => Effect.Effect<void, ProviderError>;
  readonly openDeviceSession: (input: {
    readonly target: Platform;
    readonly idempotencyKey: string;
    readonly clientReference: string;
    readonly artifactUrl?: string;
    readonly url?: string;
    readonly idleTimeoutSeconds?: number;
  }) => Effect.Effect<DeviceSessionSummary, ProviderError>;
  readonly endDeviceSession: (sessionId: string) => Effect.Effect<DeviceSessionSummary, ProviderError>;
}

export class BuildsProviders extends Context.Service<BuildsProviders, BuildsProvidersShape>()("@vc/builds/BuildsProviders") {}

class ProviderRequestError extends Error implements ProviderError {
  readonly retryable: boolean;
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.retryable = status === undefined || status >= 500 || status === 429;
    this.status = status;
  }
}

function providerFail(message: string, status?: number): ProviderRequestError {
  return new ProviderRequestError(message, status);
}

function runnerPlatformOf(target: Platform): "macos" | "windows" | "linux" {
  const runner = builtOn(target);
  if (runner === "MacRunner") return "macos";
  if (runner === "WindowsRunner") return "windows";
  return "linux";
}

function runnerTargetOf(target: Platform): "ios" | "android" | "macos" | "windows" {
  if (target === "Ios") return "ios";
  if (target === "Android") return "android";
  if (target === "MacOs") return "macos";
  return "windows";
}

/** @throws {never} */
export function devicePlatformOf(target: Platform): "ios" | "android" | "browser" | "desktop" {
  const kind = triedOn(target);
  if (kind === "Simulator") return "ios";
  if (kind === "Emulator") return "android";
  if (kind === "Browser") return "browser";
  return "desktop";
}

/** @throws {never} */
export function playTrackOf(releaseTrack?: ReleaseTrack): "internal" | "alpha" | "beta" | "production" {
  if (releaseTrack === "GooglePlay") return "production";
  if (releaseTrack === "PlayClosedTesting") return "alpha";
  return "internal";
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function fetchJson<T>(url: string, init: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const text = await response.text();
  const parsed = parseJson(text);
  if (!response.ok) {
    throw providerFail(`HTTP ${response.status} from ${url}: ${text.slice(0, 200)}`, response.status);
  }
  return (parsed ?? {}) as T;
}

function tryProvider<A>(run: () => Promise<A>): Effect.Effect<A, ProviderError> {
  return Effect.tryPromise({
    try: run,
    catch: (error) => (typeof error === "object" && error !== null && "retryable" in error ? (error as ProviderError) : providerFail(String(error))),
  });
}

function signingSecretsFrom(key: OrgSigningKey | undefined, unsigned: boolean): Record<string, string> | undefined {
  if (unsigned || key === undefined) return undefined;
  if (key.kind === "azure_artifact_signing") {
    return {
      AZURE_TENANT_ID: key.azureTenantId ?? "",
      AZURE_CLIENT_ID: key.azureClientId ?? "",
      AZURE_CLIENT_SECRET: key.secret,
    };
  }
  return { SIGNING_KEY_SECRET: key.secret };
}

/** @throws {never} */
export function makeBuildsProviders(endpoints: Endpoints): BuildsProvidersShape {
  const runnerArtifactUrl = (jobId: string, name: string) =>
    `${endpoints.runners}/v1/jobs/${encodeURIComponent(jobId)}/artifacts/${encodeURIComponent(name)}`;
  return {
    runnerArtifactUrl,
    submitRunnerJob: (input) => tryProvider(() =>
      fetchJson<RunnerJobSummary>(`${endpoints.runners}/v1/jobs`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "idempotency-key": input.idempotencyKey,
        },
        body: JSON.stringify({
          platform: runnerPlatformOf(input.target),
          clientReference: input.clientReference,
          target: runnerTargetOf(input.target),
          repo: input.repo,
          ref: input.ref,
          unsigned: input.unsigned,
          signingSecrets: signingSecretsFrom(input.signingKey, input.unsigned),
        }),
      }),
    ),
    getRunnerJob: (jobId) => tryProvider(() => fetchJson<RunnerJobSummary>(`${endpoints.runners}/v1/jobs/${encodeURIComponent(jobId)}`, { method: "GET" })),
    cancelRunnerJob: (jobId) => tryProvider(() => fetchJson<RunnerJobSummary>(`${endpoints.runners}/v1/jobs/${encodeURIComponent(jobId)}/cancel`, { method: "POST" })),
    downloadRunnerArtifact: (jobId, name) => tryProvider(async () => {
      const response = await fetch(runnerArtifactUrl(jobId, name));
      if (!response.ok) throw providerFail(`Artifact download failed (${response.status})`, response.status);
      return new Uint8Array(await response.arrayBuffer());
    }),
    signWindowsArtifact: (input) => tryProvider(() =>
      fetchJson<WindowsSignResult>(`${endpoints.runners}/v1/signing/sign`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          artifactSha256: input.artifactSha256,
          artifactName: input.artifactName,
          unsigned: input.unsigned,
          ...(input.unsigned || input.signingKey === undefined ? {} : {
            AZURE_TENANT_ID: input.signingKey.azureTenantId,
            AZURE_CLIENT_ID: input.signingKey.azureClientId,
            AZURE_CLIENT_SECRET: input.signingKey.secret,
          }),
        }),
      }),
    ),
    lookupAppStoreApp: (input) => tryProvider(async () => {
      const jwt = await signAscEs256Jwt({
        kid: input.key.kid ?? "",
        iss: input.key.iss ?? "",
        privateKeyPem: input.key.secret,
        nowSec: input.nowSec,
      });
      const res = await fetchJson<{ readonly data?: readonly { readonly id: string; readonly attributes?: { readonly name?: string } }[] }>(
        `${endpoints.appstore}/v1/apps?filter[bundleId]=${encodeURIComponent(input.bundleId)}`,
        { headers: { authorization: `Bearer ${jwt}` } },
      );
      const first = res.data?.[0];
      return first === undefined ? undefined : { appId: first.id, name: first.attributes?.name ?? input.bundleId };
    }),
    submitAppStoreReview: (input) => tryProvider(async () => {
      const jwt = await signAscEs256Jwt({
        kid: input.key.kid ?? "",
        iss: input.key.iss ?? "",
        privateKeyPem: input.key.secret,
        nowSec: input.nowSec,
      });
      const headers = { "content-type": "application/json", authorization: `Bearer ${jwt}` };
      const buildRes = await fetchJson<{ readonly data: { readonly id: string } }>(`${endpoints.appstore}/v1/builds`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          data: {
            type: "builds",
            attributes: { version: input.buildVersion },
            relationships: { app: { data: { type: "apps", id: input.appId } } },
          },
        }),
      });
      const verRes = await fetchJson<{ readonly data: { readonly id: string } }>(`${endpoints.appstore}/v1/appStoreVersions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          data: {
            type: "appStoreVersions",
            attributes: { platform: input.platform, versionString: input.versionString },
            relationships: { app: { data: { type: "apps", id: input.appId } } },
          },
        }),
      });
      const subRes = await fetchJson<{ readonly data: { readonly id: string } }>(`${endpoints.appstore}/v1/appStoreVersionSubmissions`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          data: {
            type: "appStoreVersionSubmissions",
            relationships: { appStoreVersion: { data: { type: "appStoreVersions", id: verRes.data.id } } },
          },
        }),
      });
      return { buildId: buildRes.data.id, versionId: verRes.data.id, submissionId: subRes.data.id };
    }),
    submitNotary: (input) => tryProvider(async () => {
      const jwt = await signAscEs256Jwt({
        kid: input.key.kid ?? "",
        iss: input.key.iss ?? "",
        privateKeyPem: input.key.secret,
        nowSec: input.nowSec,
      });
      const res = await fetchJson<{ readonly data: { readonly id: string; readonly attributes: { readonly status: string } } }>(
        `${endpoints.appstore}/notary/v2/submissions`,
        {
          method: "POST",
          headers: { "content-type": "application/json", authorization: `Bearer ${jwt}` },
          body: JSON.stringify({ submissionName: input.submissionName, sha256: input.sha256 }),
        },
      );
      return { id: res.data.id, status: res.data.attributes.status };
    }),
    uploadPlayRelease: (input) => tryProvider(async () => {
      const auth = { authorization: `Bearer ${input.key.secret}` };
      const pkg = encodeURIComponent(input.packageName);
      const edit = await fetchJson<{ readonly id: string }>(`${endpoints.play}/androidpublisher/v3/applications/${pkg}/edits`, {
        method: "POST",
        headers: auth,
      });
      const editId = encodeURIComponent(edit.id);
      try {
        const bodyCopy = new Uint8Array(input.aabBytes.byteLength);
        bodyCopy.set(input.aabBytes);
        const uploaded = await fetchJson<{ readonly versionCode: number; readonly sha256: string }>(
          `${endpoints.play}/upload/androidpublisher/v3/applications/${pkg}/edits/${editId}/bundles`,
          { method: "POST", headers: { ...auth, "content-type": "application/octet-stream" }, body: bodyCopy },
        );
        await fetchJson(`${endpoints.play}/androidpublisher/v3/applications/${pkg}/edits/${editId}/tracks/${input.track}`, {
          method: "PUT",
          headers: { ...auth, "content-type": "application/json" },
          body: JSON.stringify({
            track: input.track,
            releases: [{ name: input.releaseName, versionCodes: [String(uploaded.versionCode)], status: "completed" }],
          }),
        });
        await fetchJson(`${endpoints.play}/androidpublisher/v3/applications/${pkg}/edits/${editId}:validate`, { method: "POST", headers: auth });
        await fetchJson(`${endpoints.play}/androidpublisher/v3/applications/${pkg}/edits/${editId}:commit`, { method: "POST", headers: auth });
        return { editId: edit.id, versionCode: uploaded.versionCode, sha256: uploaded.sha256 };
      } catch (err) {
        await fetch(`${endpoints.play}/androidpublisher/v3/applications/${pkg}/edits/${editId}`, { method: "DELETE", headers: auth }).catch(() => undefined);
        throw err;
      }
    }),
    publishDesktopFeed: (input) => tryProvider(async () => {
      const artifactKey = `${input.prefix}/${input.artifactName}`;
      const feedKey = `${input.prefix}/latest.json`;
      const downloadUrl = `${endpoints.r2}/${input.bucket}/${artifactKey}`;
      const feedUrl = `${endpoints.r2}/${input.bucket}/${feedKey}`;
      const bytesCopy = new Uint8Array(input.artifactBytes.byteLength);
      bytesCopy.set(input.artifactBytes);
      const putArtifact = await fetch(downloadUrl, {
        method: "PUT",
        headers: { "content-type": "application/octet-stream" },
        body: bytesCopy,
      });
      if (!putArtifact.ok) throw providerFail(`R2 artifact upload failed (${putArtifact.status})`, putArtifact.status);
      const feedBody = JSON.stringify({
        version: input.version,
        platform: input.platform,
        unsigned: input.unsigned,
        platforms: {
          [input.platform === "Windows" ? "windows-x86_64" : "darwin-aarch64"]: {
            url: downloadUrl,
            signature: input.unsigned ? null : input.signature,
          },
        },
      });
      const putFeed = await fetch(feedUrl, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: feedBody,
      });
      if (!putFeed.ok) throw providerFail(`R2 updater feed upload failed (${putFeed.status})`, putFeed.status);
      return { downloadUrl, feedUrl, artifactKey };
    }),
    deleteR2Object: (bucket, key) => tryProvider(async () => {
      const res = await fetch(`${endpoints.r2}/${bucket}/${key}`, { method: "DELETE" });
      if (!res.ok && res.status !== 404) throw providerFail(`R2 delete failed (${res.status})`, res.status);
    }),
    openDeviceSession: (input) => tryProvider(() => {
      if (!endpoints.devices.trim()) throw providerFail("Device testing is unavailable", 400);
      return fetchJson<DeviceSessionSummary>(`${endpoints.devices}/v1/sessions`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": input.idempotencyKey },
        body: JSON.stringify({
          platform: devicePlatformOf(input.target),
          clientReference: input.clientReference,
          ...(input.artifactUrl === undefined ? {} : { artifactUrl: input.artifactUrl }),
          ...(input.url === undefined ? {} : { url: input.url }),
          idleTimeoutSeconds: input.idleTimeoutSeconds ?? 600,
        }),
      });
    }),
    endDeviceSession: (sessionId) => tryProvider(() =>
      fetchJson<DeviceSessionSummary>(`${endpoints.devices}/v1/sessions/${encodeURIComponent(sessionId)}/end`, { method: "POST" }),
    ),
  };
}

export function buildsProvidersLayer(endpoints: Endpoints): Layer.Layer<BuildsProviders> {
  return Layer.succeed(BuildsProviders, makeBuildsProviders(endpoints));
}
