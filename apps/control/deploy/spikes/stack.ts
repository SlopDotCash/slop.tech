import { randomBytes } from "node:crypto";
import * as D1 from "@alchemy.run/cloudflare/D1";
import * as Workers from "@alchemy.run/cloudflare/Workers";
import * as WorkersForPlatforms from "@alchemy.run/cloudflare/WorkersForPlatforms";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import { resolveStage } from "vibestack/alchemy";
import { prebuild } from "../build.ts";
import type { PermitWindow } from "./rest.ts";
import type * as Spike from "./worker.ts";

export type SpikeTargets = {
  readonly artifactsUrl: string;
  readonly artifactsNamespace: string;
  readonly reposToken: Redacted.Redacted<string>;
  readonly cloudflareUrl: string;
  readonly accountId: string;
  readonly deployerToken: Redacted.Redacted<string>;
  readonly previewsNamespace: string;
  readonly pushBodyLimit: number;
  readonly clockUrl: string;
  readonly cloudflareWindows: readonly [PermitWindow, ...ReadonlyArray<PermitWindow>];
  readonly cloudflareShare: readonly [PermitWindow, ...ReadonlyArray<PermitWindow>];
};

export const cloudflareWindows: SpikeTargets["cloudflareWindows"] = [{ limit: 1_200, windowMs: 5 * 60_000 }];
export const cloudflareShare: SpikeTargets["cloudflareShare"] = [{ limit: 120, windowMs: 5 * 60_000 }];

export type SpikeSecrets = { readonly authSecret: Redacted.Redacted<string>; readonly operatorToken: Redacted.Redacted<string> };

export const freshSecrets = (): SpikeSecrets => ({ authSecret: Redacted.make(randomBytes(32).toString("hex")), operatorToken: Redacted.make(randomBytes(32).toString("hex")) });

export const liveTargets = (env: Readonly<Record<string, string | undefined>>): (SpikeTargets & { stage: string }) | undefined => {
  if (env.VC_SPIKE_PREVIEW !== "1") return undefined;
  const target = env.VC_SPIKE_STAGE?.trim() ? resolveStage({ stage: env.VC_SPIKE_STAGE }) : undefined;
  if (target?.kind !== "preview") throw new Error("Set VC_SPIKE_STAGE to pr-<number> for a live preview.");
  const { stage } = target;
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const apiToken = env.CLOUDFLARE_API_TOKEN?.trim();
  const reposToken = env.ARTIFACTS_TOKEN?.trim();
  const deployerToken = env.CF_DEPLOYER_TOKEN?.trim();
  if (!accountId || !apiToken || !reposToken || !deployerToken) {
    throw new Error("Live preview requires CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_API_TOKEN, ARTIFACTS_TOKEN and CF_DEPLOYER_TOKEN.");
  }
  if (new Set([apiToken, reposToken, deployerToken]).size !== 3) throw new Error("Use separate tokens for Alchemy, Artifacts and preview uploads.");
  return {
    stage,
    artifactsUrl: "https://api.cloudflare.com",
    artifactsNamespace: env.VC_SPIKE_ARTIFACTS_NAMESPACE ?? `vc-spike-${stage}`,
    reposToken: Redacted.make(reposToken),
    cloudflareUrl: "https://api.cloudflare.com",
    accountId,
    deployerToken: Redacted.make(deployerToken),
    previewsNamespace: `previews-${stage}`,
    pushBodyLimit: 1024 * 1024,
    clockUrl: "",
    cloudflareWindows,
    cloudflareShare,
  };
};

const spikeWorker = (main: string, db: D1.Database, targets: SpikeTargets, secrets: SpikeSecrets) =>
  Workers.Worker("Spike", {
    main,
    workersDev: true,
    dev: { port: 14200 },
    env: {
      DB: db,
      PUSHES: Workers.DurableObject<Spike.PushLedger>("PushLedger", { className: "PushLedger" }),
      PERMITS: Workers.DurableObject<Spike.CloudflarePermits>("CloudflarePermits", { className: "CloudflarePermits" }),
      AUTH_SECRET: secrets.authSecret,
      SPIKE_OPERATOR_TOKEN: secrets.operatorToken,
      ARTIFACTS_URL: targets.artifactsUrl,
      ARTIFACTS_NAMESPACE: targets.artifactsNamespace,
      ARTIFACTS_TOKEN: targets.reposToken,
      CF_API_URL: targets.cloudflareUrl,
      CF_ACCOUNT_ID: targets.accountId,
      CF_DEPLOYER_TOKEN: targets.deployerToken,
      PREVIEWS_NAMESPACE: targets.previewsNamespace,
      PUSH_BODY_LIMIT: String(targets.pushBodyLimit),
      CLOCK_URL: targets.clockUrl,
      CF_REST_WINDOWS: JSON.stringify(targets.cloudflareWindows),
      CF_REST_SHARE: JSON.stringify(targets.cloudflareShare),
    },
  });

export const spikeStack = (targets: SpikeTargets, secrets: SpikeSecrets, live: boolean) =>
  Effect.gen(function* () {
    const db = yield* D1.Database("SpikeAuth");
    if (live) yield* WorkersForPlatforms.DispatchNamespace("Previews", { name: targets.previewsNamespace });
    const main = yield* Effect.promise(() => prebuild("spikes/worker.ts"));
    const worker = yield* spikeWorker(main, db, targets, secrets);
    return { url: worker.url };
  });

export type SpikeEnv = Workers.InferEnv<ReturnType<typeof spikeWorker>>;
