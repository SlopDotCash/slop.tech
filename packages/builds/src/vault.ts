// spec/builds/index.md, "Story: Build for every screen"
import { Schema } from "effect";
import type { BuildOwner, OrgId, ProjectId, SqlDriver, SourceRevision } from "@vc/kit";
import type { Platform, ReleaseTrack, StoreTarget } from "../gen/builds.ts";
import type { NativeJob, NativeReceipt } from "./native.ts";

export type BuildsWebhookVendor = "runners" | "devices";

export const BUILDS_WEBHOOK_SECRET_ENV: Readonly<Record<BuildsWebhookVendor, string>> = {
  runners: "RUNNERS_WEBHOOK_SECRET",
  devices: "DEVICES_WEBHOOK_SECRET",
};

const configuredWebhookSecrets = new Map<BuildsWebhookVendor, string>();

/** @throws {never} */
export function validSecretValue(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (trimmed === "" || trimmed.startsWith("twin-")) return undefined;
  return trimmed;
}

/** @throws {never} */
export function configureBuildsWebhookSecrets(secrets: Readonly<Record<string, string>>): void {
  for (const vendor of ["runners", "devices"] as const) {
    const value = validSecretValue(secrets[BUILDS_WEBHOOK_SECRET_ENV[vendor]]);
    if (value !== undefined) configuredWebhookSecrets.set(vendor, value);
    else configuredWebhookSecrets.delete(vendor);
  }
}

/** @throws {never} */
export function getBuildsWebhookSecret(vendor: BuildsWebhookVendor): string | undefined {
  return configuredWebhookSecrets.get(vendor);
}

/** @throws {never} */
export function clearBuildsWebhookSecrets(): void {
  configuredWebhookSecrets.clear();
}

export const KeyKind = Schema.Literals(["asc_p8", "play_service_account", "apple_developer_id", "azure_artifact_signing", "snapcraft"]);
const SigningKey = Schema.Struct({
  platform: Schema.Literals(["Web", "WebApp", "Ios", "Android", "MacOs", "Windows", "Linux"]),
  kind: KeyKind,
  secret: Schema.NonEmptyString,
  kid: Schema.optional(Schema.String), iss: Schema.optional(Schema.String),
  azureTenantId: Schema.optional(Schema.String), azureClientId: Schema.optional(Schema.String),
  updatedAt: Schema.Int,
});
export type OrgSigningKey = typeof SigningKey.Type;

interface Cipher {
  setAAD(data: Uint8Array): unknown;
  update(data: Uint8Array): Uint8Array;
  final(): Uint8Array;
}

export interface SigningVault {
  readonly master: string;
  readonly createCipheriv: (algorithm: "aes-256-gcm", key: Uint8Array, iv: Uint8Array) => Cipher & { getAuthTag(): Uint8Array };
  readonly createDecipheriv: (algorithm: "aes-256-gcm", key: Uint8Array, iv: Uint8Array) => Cipher & { setAuthTag(tag: Uint8Array): unknown };
  readonly createPrivateKey: (pem: string) => { readonly asymmetricKeyType?: string; readonly asymmetricKeyDetails?: { readonly namedCurve?: string } };
}

const encoder = new TextEncoder();
const serviceAccount = Schema.fromJsonString(Schema.Struct({
  type: Schema.Literal("service_account"), client_email: Schema.NonEmptyString, private_key: Schema.NonEmptyString,
}));

/** @throws {never} */
export function validCredential(vault: SigningVault | undefined, platform: Platform, secret: string): boolean {
  if (!vault) return false;
  try {
    if (platform === "Ios" || platform === "MacOs") {
      const key = vault.createPrivateKey(secret);
      return key.asymmetricKeyType === "ec" && key.asymmetricKeyDetails?.namedCurve === "prime256v1";
    }
    if (platform === "Android") {
      const account = Schema.decodeUnknownOption(serviceAccount)(secret);
      return account._tag === "Some" && vault.createPrivateKey(account.value.private_key).asymmetricKeyType === "rsa";
    }
    return (platform === "Windows" || platform === "Linux") && secret.trim() !== "";
  } catch {
    return false;
  }
}

/** @throws {never} */
export function sealSigningKey(vault: SigningVault | undefined, org: OrgId, key: OrgSigningKey): string | undefined {
  if (!vault || !/^[0-9a-f]{64}$/i.test(vault.master)) return undefined;
  try {
    const nonce = crypto.getRandomValues(new Uint8Array(12));
    const cipher = vault.createCipheriv("aes-256-gcm", Schema.decodeUnknownSync(Schema.Uint8ArrayFromHex)(vault.master), nonce);
    cipher.setAAD(encoder.encode(orgKeyId(org, key.platform)));
    const encrypted = [...cipher.update(encoder.encode(JSON.stringify(key))), ...cipher.final()];
    return Schema.encodeSync(Schema.Uint8ArrayFromBase64)(new Uint8Array([...nonce, ...cipher.getAuthTag(), ...encrypted]));
  } catch {
    return undefined;
  }
}

/** @throws {never} */
export function leaseSigningKey(vault: SigningVault | undefined, org: OrgId, platform: Platform, sealed?: string): OrgSigningKey | undefined {
  if (!vault || !sealed) return undefined;
  try {
    const encrypted = Schema.decodeUnknownSync(Schema.Uint8ArrayFromBase64)(sealed);
    const cipher = vault.createDecipheriv("aes-256-gcm", Schema.decodeUnknownSync(Schema.Uint8ArrayFromHex)(vault.master), encrypted.subarray(0, 12));
    cipher.setAAD(encoder.encode(orgKeyId(org, platform)));
    cipher.setAuthTag(encrypted.subarray(12, 28));
    const plaintext = new Uint8Array([...cipher.update(encrypted.subarray(28)), ...cipher.final()]);
    const key = Schema.decodeUnknownSync(Schema.fromJsonString(SigningKey))(new TextDecoder().decode(plaintext));
    return key.platform === platform ? key : undefined;
  } catch {
    return undefined;
  }
}

interface Submission extends NativeReceipt {
  readonly jobId: string;
  readonly clientReference: string;
  readonly sha256: string;
  readonly track: ReleaseTrack;
  readonly build: number;
}

export interface TargetMetadata {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly key: string;
  platform?: Platform;
  bundleId?: string;
  appStoreAppId?: string;
  betaGroupId?: string;
  packageName?: string;
  sealed?: string;
  activeRef?: string;
  activeVersion?: string;
  waitingSource?: SourceRevision & { readonly scriptName: string };
  waitingApproval?: { readonly owner?: BuildOwner; readonly queuedAt: number; readonly github?: boolean };
  candidate?: NativeJob;
  receipts?: Submission[];
  streamUrl?: string;
  failure?: string;
  releaseTrack?: ReleaseTrack;
  activeJobId?: string;
  latestBuildId?: string;
  latestBuildVersion?: string;
  latestArtifactName?: string;
  latestArtifactSha256?: string;
  latestArtifactKey?: string;
  activeNotaryId?: string;
  activeVersionId?: string;
  submissionJob?: string;
  submissionDigest?: string;
  activeSubmissionId?: string;
  publishedFeedUrl?: string;
  publishedDownloadUrl?: string;
  activeDeviceSessionId?: string;
  lastDeviceSeconds?: number;
  lastClosedDeviceSessionId?: string;
  closingReceipt?: { readonly id: string; readonly status: "ended"; readonly billedSeconds: number; readonly recordingUrl?: string | null };
  recordingDeadline?: number;
  pendingRecording?: { readonly session: string; readonly url: string };
  lastRecordingDeadline?: number;
  lastRecordingSessionId?: string;
  lastRecordingNumber?: number;
  lastRecordingUrl?: string;
  lastRejectionReason?: string;
  lastState?: StoreTarget;
  readonly invitedTesterEmails: string[];
  readonly activeTesterEmails: string[];
}

export interface TargetMetadataView {
  readonly org: OrgId;
  readonly project: ProjectId;
  readonly key: string;
  readonly platform?: Platform;
  readonly bundleId?: string;
  readonly appStoreAppId?: string;
  readonly packageName?: string;
  readonly releaseTrack?: ReleaseTrack;
  readonly activeRef?: string;
  readonly candidate?: NativeJob;
  readonly receipts: readonly Submission[];
  readonly streamUrl?: string;
  readonly failure?: string;
  readonly activeJobId?: string;
  readonly latestBuildId?: string;
  readonly latestBuildVersion?: string;
  readonly latestArtifactName?: string;
  readonly latestArtifactSha256?: string;
  readonly activeNotaryId?: string;
  readonly activeSubmissionId?: string;
  readonly publishedFeedUrl?: string;
  readonly publishedDownloadUrl?: string;
  readonly activeDeviceSessionId?: string;
  readonly lastDeviceSeconds?: number;
  readonly lastRecordingUrl?: string;
  readonly lastRejectionReason?: string;
  readonly invitedTesterEmails: readonly string[];
  readonly activeTesterEmails: readonly string[];
}

function orgKeyId(org: OrgId, platform: Platform): string {
  return `${org}:${platform}`;
}

function targetId(org: OrgId, project: ProjectId, key: string): string {
  return `${org}:${project}:${key}`;
}

export class BuildVault {
  private readonly orgKeys = new Map<string, string>();
  private readonly targets = new Map<string, TargetMetadata>();

  /** @throws {never} */
  storeOrgKey(org: OrgId, platform: Platform, sealed: string): void {
    this.orgKeys.set(orgKeyId(org, platform), sealed);
  }

  /** @throws {never} */
  hasOrgKey(org: OrgId, platform: Platform): boolean {
    return this.orgKeys.has(orgKeyId(org, platform));
  }

  /** @throws {never} */
  encryptedKey(org: OrgId, platform: Platform): string | undefined {
    return this.orgKeys.get(orgKeyId(org, platform));
  }

  /** @throws {never} */
  target(org: OrgId, project: ProjectId, key: string): TargetMetadata {
    const id = targetId(org, project, key);
    const existing = this.targets.get(id);
    if (existing !== undefined) return existing;
    const fresh: TargetMetadata = {
      org,
      project,
      key,
      invitedTesterEmails: [],
      activeTesterEmails: [],
    };
    this.targets.set(id, fresh);
    return fresh;
  }

  /** @throws {never} */
  getTarget(org: OrgId, project: ProjectId, key: string): TargetMetadata | undefined {
    return this.targets.get(targetId(org, project, key));
  }

  /** @throws {never} */
  persistTarget(store: SqlDriver | undefined, meta: TargetMetadata): void {
    if (store === undefined) return;
    store.run(
      "insert into row (area, kind, id, body) values ('builds', 'target_meta', ?, ?) on conflict (area, kind, id) do update set body = excluded.body",
      meta.key,
      JSON.stringify(meta),
    );
  }

  /** @throws {never} */
  hydrateTarget(store: SqlDriver | undefined, org: OrgId, project: ProjectId, key: string): TargetMetadata {
    const existing = this.targets.get(targetId(org, project, key));
    if (existing !== undefined) return existing;
    if (store !== undefined) {
      const [row] = store.rows<{ readonly body: string }>(
        "select body from row where area = 'builds' and kind = 'target_meta' and id = ?",
        key,
      );
      if (row !== undefined) {
        try {
          const parsed = JSON.parse(row.body) as TargetMetadata;
          if (parsed.org === org && parsed.project === project && parsed.key === key) {
            this.targets.set(targetId(org, project, key), parsed);
            return parsed;
          }
        } catch {
          return this.target(org, project, key);
        }
      }
    }
    return this.target(org, project, key);
  }

  /** @throws {never} */
  view(org: OrgId, project: ProjectId, key: string): TargetMetadataView {
    const meta = this.target(org, project, key);
    return {
      org: meta.org,
      project: meta.project,
      key: meta.key,
      platform: meta.platform,
      bundleId: meta.bundleId,
      appStoreAppId: meta.appStoreAppId,
      packageName: meta.packageName,
      releaseTrack: meta.releaseTrack,
      activeRef: meta.activeRef,
      candidate: meta.candidate,
      receipts: [...meta.receipts ?? []],
      streamUrl: meta.streamUrl,
      failure: meta.failure,
      activeJobId: meta.activeJobId,
      latestBuildId: meta.latestBuildId,
      latestBuildVersion: meta.latestBuildVersion,
      latestArtifactName: meta.latestArtifactName,
      latestArtifactSha256: meta.latestArtifactSha256,
      activeNotaryId: meta.activeNotaryId,
      activeSubmissionId: meta.activeSubmissionId,
      publishedFeedUrl: meta.publishedFeedUrl,
      publishedDownloadUrl: meta.publishedDownloadUrl,
      activeDeviceSessionId: meta.activeDeviceSessionId,
      lastDeviceSeconds: meta.lastDeviceSeconds,
      lastRecordingUrl: meta.lastRecordingUrl,
      lastRejectionReason: meta.lastRejectionReason,
      invitedTesterEmails: [...meta.invitedTesterEmails],
      activeTesterEmails: [...meta.activeTesterEmails],
    };
  }

  /** @throws {never} */
  reset(): void {
    this.orgKeys.clear();
    this.targets.clear();
    configuredWebhookSecrets.clear();
  }
}

export const buildsVault = new BuildVault();
