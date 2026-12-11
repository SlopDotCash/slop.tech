import type { OrgId, ProjectId, SqlDriver } from "@vc/kit";
import type { Platform, ReleaseTrack, StoreTarget } from "../gen/builds.ts";

export type BuildsWebhookVendor = "appstore" | "play" | "runners" | "devices";

export const BUILDS_WEBHOOK_SECRET_ENV: Readonly<Record<BuildsWebhookVendor, string>> = {
  appstore: "APPSTORE_WEBHOOK_SECRET",
  play: "PLAY_WEBHOOK_SECRET",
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
  for (const vendor of ["appstore", "play", "runners", "devices"] as const) {
    const value = validSecretValue(secrets[BUILDS_WEBHOOK_SECRET_ENV[vendor]]);
    if (value !== undefined) configuredWebhookSecrets.set(vendor, value);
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

export interface OrgSigningKey {
  readonly platform: Platform;
  readonly kind: "asc_p8" | "play_service_account" | "apple_developer_id" | "azure_artifact_signing";
  readonly secret: string;
  readonly kid?: string;
  readonly iss?: string;
  readonly azureTenantId?: string;
  readonly azureClientId?: string;
  readonly updatedAt: number;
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
  repo?: string;
  ref?: string;
  r2Bucket?: string;
  releaseTrack?: ReleaseTrack;
  activeJobId?: string;
  latestBuildId?: string;
  latestBuildVersion?: string;
  latestArtifactName?: string;
  latestArtifactSha256?: string;
  latestArtifactKey?: string;
  activeNotaryId?: string;
  activeVersionId?: string;
  activeSubmissionId?: string;
  publishedFeedUrl?: string;
  publishedDownloadUrl?: string;
  activeDeviceSessionId?: string;
  lastDeviceSeconds?: number;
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
  private readonly orgKeys = new Map<string, OrgSigningKey>();
  private readonly targets = new Map<string, TargetMetadata>();
  private readonly cellIndex = new Map<string, { readonly org: OrgId; readonly project: ProjectId; readonly key: string }>();

  /** @throws {never} */
  storeOrgKey(org: OrgId, key: OrgSigningKey): void {
    this.orgKeys.set(orgKeyId(org, key.platform), key);
  }

  /** @throws {never} */
  hasOrgKey(org: OrgId, platform: Platform): boolean {
    return this.orgKeys.has(orgKeyId(org, platform));
  }

  /** @throws {never} */
  leaseOrgKey(org: OrgId, platform: Platform): OrgSigningKey | undefined {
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
  indexExternal(vendor: string, externalId: string, org: OrgId, project: ProjectId, key: string): void {
    this.cellIndex.set(`${vendor}:${externalId}`, { org, project, key });
  }

  /** @throws {never} */
  resolveExternal(vendor: string, externalId: string): { readonly org: OrgId; readonly project: ProjectId; readonly key: string } | undefined {
    return this.cellIndex.get(`${vendor}:${externalId}`);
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
    this.cellIndex.clear();
    configuredWebhookSecrets.clear();
  }
}

export const buildsVault = new BuildVault();
