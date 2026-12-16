// spec/builds/index.md, "Each native platform offers its own store channels"
import { Context, Effect, Layer, Schema } from "effect";
import type { BuildOwner, Endpoints, SourceRevision } from "@vc/kit";
import { fetchWithoutRedirect } from "@vc/kit";
import type { Platform } from "../gen/builds.ts";
import { builtOn, triedOn } from "../gen/builds.ts";
import { signAscEs256Jwt } from "./crypto.ts";
import { nativeClient, RunnerError, validRunnerUrl, type NativeArtifact, type NativeJob, type NativePreview, type NativeRelease, type NativeSession, type NativeStream } from "./native.ts";
import { githubNativeClient, type GitHubNativeBinding, type NativeGitHubAuthority } from "./github-native.ts";
import { githubNativeArchive } from "@repo/native";
import type { OrgSigningKey } from "./vault.ts";

export type RunnerJobSummary = NativeJob;
export type DeviceSessionSummary = NativeSession;

export interface ProviderError {
  readonly retryable: boolean;
  readonly message: string;
  readonly status?: number;
}

export interface NativeStorage {
  readonly origin: string;
  readonly write: (path: string, data: NativeStream | string, mime: string) => Promise<void>;
}
export interface NativeServices {
  readonly github?: NativeGitHubAuthority;
  readonly checkedFiles: (source: SourceRevision) => Promise<readonly { readonly path: string; readonly base64: string }[]>;
  readonly storage?: NativeStorage;
}

export type BuildsProvidersShape = ReturnType<typeof makeBuildsProviders>;
export class BuildsProviders extends Context.Service<BuildsProviders, BuildsProvidersShape>()("@vc/builds/BuildsProviders") {}

/** @throws {never} */
export function devicePlatformOf(target: Platform) {
  const kind = triedOn(target);
  if (kind === "Simulator") return "ios" as const;
  if (kind === "Emulator") return "android" as const;
  if (kind === "Browser") return "browser" as const;
  return "desktop" as const;
}

/** @throws {never} */
export function runnerTargetOf(target: Platform) {
  switch (target) {
    case "Ios": return "ios" as const;
    case "Android": return "android" as const;
    case "MacOs": return "macos" as const;
    case "Windows": return "windows" as const;
    case "Linux": return "linux" as const;
    case "Web":
    case "WebApp": return undefined;
  }
}

function tryProvider<A>(run: () => Promise<A>): Effect.Effect<A, ProviderError> {
  return Effect.tryPromise({
    try: run,
    catch: (error) => error instanceof RunnerError ? error : new RunnerError(503, "The build service could not complete this operation"),
  });
}

function signingSecrets(key: OrgSigningKey): Readonly<Record<string, string>> {
  switch (key.kind) {
    case "azure_artifact_signing":
      return { AZURE_TENANT_ID: key.azureTenantId ?? "", AZURE_CLIENT_ID: key.azureClientId ?? "", AZURE_CLIENT_SECRET: key.secret };
    case "play_service_account":
      return { PLAY_SERVICE_ACCOUNT_JSON: key.secret };
    case "snapcraft":
      return { SNAPCRAFT_STORE_CREDENTIALS: key.secret };
    case "asc_p8":
    case "apple_developer_id":
      return { ASC_KEY_ID: key.kid ?? "", ASC_ISSUER_ID: key.iss ?? "", ASC_PRIVATE_KEY: key.secret };
  }
}

function desktopFeed(endpoints: Endpoints, storage: NativeStorage | undefined) {
  const origin = storage?.origin ?? endpoints.r2 + "/vc-releases";
  const put = async (path: string, data: Uint8Array<ArrayBuffer> | string, mime: string) => {
    const uploaded = await fetchWithoutRedirect(origin + "/" + path, {
      method: "PUT", headers: { "content-type": mime }, body: data,
    });
    if (!uploaded.ok) throw new RunnerError(uploaded.status, "Artifact storage rejected this download");
  };
  return async (jobId: string, runner: Pick<ReturnType<typeof nativeClient>, "stream" | "artifact">, input: {
    readonly prefix: string;
    readonly platform: Platform;
    readonly version: string;
    readonly file: NativeArtifact;
    readonly unsigned: boolean;
  }) => {
    if (!validRunnerUrl(origin) || (!input.unsigned && !input.file.signature)) throw new RunnerError(400, "Missing download origin or signature");
    const artifactKey = `${input.prefix}/${input.file.sha256}/${input.file.name}`;
    const feedKey = input.prefix + "/latest.json";
    const downloadUrl = origin + "/" + artifactKey;
    const platform = input.platform === "Windows" ? "windows-x86_64" : input.platform === "Linux" ? "linux-x86_64" : "darwin-aarch64";
    const feed = {
      version: input.version,
      platform: input.platform,
      unsigned: input.unsigned,
      platforms: { [platform]: { url: downloadUrl, sha256: input.file.sha256, signature: input.unsigned ? null : input.file.signature } },
    };
    if (storage) {
      await storage.write(artifactKey, await runner.stream(jobId, input.file), "application/octet-stream");
      await storage.write(feedKey, JSON.stringify(feed), "application/json");
    } else {
      await put(artifactKey, await runner.artifact(jobId, input.file), "application/octet-stream");
      await put(feedKey, JSON.stringify(feed), "application/json");
    }
    return { downloadUrl, feedUrl: origin + "/" + feedKey, artifactKey };
  };
}

type RunnerEndpoints = Pick<Endpoints, "runners" | "devices">;
const hosts = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

/** @throws {never} */
function runnerEndpoints(endpoints: RunnerEndpoints, target: Platform) {
  const host = builtOn(target);
  const os = host === "MacRunner" ? "macos" : host === "WindowsRunner" ? "windows" : "linux";
  const address = (value: string) => {
    if (!value.startsWith("{")) return value;
    const urls = Schema.decodeUnknownOption(hosts)(value);
    return urls._tag === "Some" ? urls.value[os] ?? "" : "";
  };
  const runners = address(endpoints.runners);
  const devices = address(endpoints.devices) || (triedOn(target) === "Browser" ? "" : runners);
  return { runners, devices };
}

/** @throws {never} */
export function deviceHostConfigured(endpoints: RunnerEndpoints, token: string | undefined, target: Platform) {
  return !!token?.trim() && validRunnerUrl(runnerEndpoints(endpoints, target).devices);
}

/** @throws {never} */
export function makeBuildsProviders(endpoints: Endpoints, token = "", services?: NativeServices) {
  const client = (target: Platform) => nativeClient({ ...runnerEndpoints(endpoints, target), token });
  const github = services?.github ? githubNativeClient(services.github, githubNativeArchive, endpoints.github.replace(/\/+$/, "") || undefined) : undefined;
  const external = () => {
    if (!github) throw new RunnerError(409, "GitHub native authority unavailable");
    return github;
  };
  const execution = (target: Platform, id: string) => id.startsWith("gha-") ? external() : client(target);
  const publish = desktopFeed(endpoints, services?.storage);
  return {
    githubSigning: (org: string, project: string) => tryProvider(async () => !!await github?.access(org, project)),
    checkedFiles: (source: SourceRevision) => tryProvider(async () => {
      if (!services) throw new RunnerError(400, "Configure a checked source");
      return services.checkedFiles(source);
    }),
    submitRunnerJob: (input: {
      readonly source: SourceRevision;
      readonly files: Awaited<ReturnType<NativeServices["checkedFiles"]>>;
      readonly target: Platform;
      readonly clientReference: string;
      readonly appId: string;
      readonly version: string;
      readonly build: number;
      readonly unsigned: boolean;
      readonly key?: OrgSigningKey;
      readonly idempotencyKey: string;
      readonly github?: boolean;
      readonly githubBinding?: GitHubNativeBinding;
      readonly owner?: BuildOwner;
      readonly queuedAt?: number;
    }) => tryProvider(async () => {
      const target = runnerTargetOf(input.target);
      const useGitHub = !!await github?.access(input.source.org, input.source.project);
      if (input.github !== undefined && input.github !== useGitHub) throw new RunnerError(409, "Native execution authority changed");
      if (!target || !services || (!useGitHub && !input.unsigned && !input.key)) throw new RunnerError(400, "Configure a source and signing identity");
      const host = builtOn(input.target);
      const start = {
        org: input.source.org, project: input.source.project,
        platform: host === "MacRunner" ? "macos" as const : host === "WindowsRunner" ? "windows" as const : "linux" as const,
        target, files: input.files, ref: input.source.sha, build: input.build, version: input.version,
        appId: input.appId, unsigned: input.unsigned, clientReference: input.clientReference,
      };
      if (useGitHub) {
        if (!input.githubBinding || !input.owner || !input.queuedAt) throw new RunnerError(409, "Missing GitHub authorization");
        return external().start({ ...start, files: [] }, input.idempotencyKey, input.source,
          { githubBinding: input.githubBinding, owner: input.owner, queuedAt: input.queuedAt });
      }
      const job = await client(input.target).start({ ...start,
        signingSecrets: input.key?.kind === "azure_artifact_signing" && !input.unsigned ? signingSecrets(input.key) : undefined,
      }, input.idempotencyKey);
      if (job.id.startsWith("gha-")) throw new RunnerError(409, "Invalid internal runner identity");
      return job;
    }),
    expireRunnerJob: (target: Platform, id: string) => tryProvider(() => execution(target, id).expire(id)),
    getRunnerJob: (target: Platform, id: string) => tryProvider(() => execution(target, id).job(id)),
    cancelRunnerJob: (target: Platform, id: string) => tryProvider(() => execution(target, id).cancel(id)),
    submitStore: (id: string, input: Omit<NativeRelease, "signingSecrets">, key: OrgSigningKey | undefined, idem: string, requester: { readonly owner?: BuildOwner; readonly queuedAt?: number }) =>
      tryProvider(async () => {
        if (id.startsWith("gha-")) {
          if (!requester.owner || !requester.queuedAt) throw new RunnerError(409, "Missing GitHub authorization");
          return external().release(id, input, idem, { owner: requester.owner, queuedAt: requester.queuedAt });
        }
        if (!key) throw new RunnerError(400, "Signing identity unavailable");
        return client(key.platform).release(id, { ...input, signingSecrets: key.kind === "azure_artifact_signing" ? {} : signingSecrets(key) }, idem);
      }),
    storeReceipts: (target: Platform, id: string) => tryProvider(async () => execution(target, id).receipts(id)),
    publishDesktopFeed: (jobId: string, input: Parameters<typeof publish>[2]) =>
      tryProvider(() => publish(jobId, execution(input.platform, jobId), input)),
    openDeviceSession: (target: Platform, input: NativePreview, idem: string) => tryProvider(async () => {
      const upload = input.jobId?.startsWith("gha-") ? await external().preview(input.jobId, input) : undefined;
      return client(target).open(input, idem, upload);
    }),
    endDeviceSession: (target: Platform, id: string) => tryProvider(() => client(target).end(id)),
    submitNotary: (input: { readonly key: OrgSigningKey; readonly submissionName: string; readonly sha256: string; readonly nowSec: number }) =>
      tryProvider(async () => {
        const jwt = await signAscEs256Jwt({
          kid: input.key.kid ?? "", iss: input.key.iss ?? "", privateKeyPem: input.key.secret, nowSec: input.nowSec,
        });
        const response = await fetchWithoutRedirect(endpoints.appstore + "/notary/v2/submissions", {
          method: "POST",
          headers: { "content-type": "application/json", authorization: "Bearer " + jwt },
          body: JSON.stringify({ submissionName: input.submissionName, sha256: input.sha256 }),
        });
        if (!response.ok) throw new RunnerError(response.status, "Notary request failed");
        const res = Schema.decodeUnknownSync(Schema.Struct({ data: Schema.Struct({
          id: Schema.String, attributes: Schema.Struct({ status: Schema.String }),
        }) }))(await response.json());
        return { id: res.data.id, status: res.data.attributes.status };
      }),
  };
}

export function buildsProvidersLayer(endpoints: Endpoints, token: string, services?: NativeServices): Layer.Layer<BuildsProviders> {
  return Layer.succeed(BuildsProviders, makeBuildsProviders(endpoints, token, services));
}
