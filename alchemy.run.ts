import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Alchemy from "alchemy";
import * as Output from "alchemy/Output";
import type { State } from "alchemy/State/State";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import {
  assertStageGuard,
  hashAssetDirectory,
  resolveAlchemyStateLayer,
  resolveStage,
  verifyDeploymentEndpoints,
} from "vibestack/alchemy";
import { cacheGateway } from "./apps/cache-gateway/deploy/cache-gateway.ts";
import { githubAppConfig } from "./apps/control/deploy/github-app.ts";
import { dispatch } from "./apps/dispatch/deploy/dispatch.ts";

await import("vibelang/register");
const { control, verifyControl, validApplicationGrants } = await import("./apps/control/deploy/control.ts");

const webDist = path.resolve(import.meta.dirname, "apps/web/dist");

const WorkerConfig = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

function runtimeConfig(name: "SLOP_CONTROL_CONFIG" | "SLOP_CACHE_CONFIG", required: boolean): Record<string, Redacted.Redacted<string>> {
  const raw = process.env[name]?.trim();
  if (!required && !raw) return {};
  const decoded = Schema.decodeUnknownOption(WorkerConfig)(raw || "{}");
  if (Option.isNone(decoded)) throw new Error(`${name} must be a JSON object with string values.`);
  if (!decoded.value.AUTH_SECRET?.trim()) throw new Error(`${name} must include an AUTH_SECRET.`);
  const connections = decoded.value.APP_CONNECTIONS;
  if (name === "SLOP_CONTROL_CONFIG" && connections !== undefined && !validApplicationGrants(connections)) {
    throw new Error("Invalid application connections. Check grant scopes, distinct resources and binding names.");
  }
  return Object.fromEntries(Object.entries(decoded.value).map(([key, value]) => [key, Redacted.make(value)]));
}

const VerifySlopTech = Alchemy.Action(
  "VerifySlopTech",
  (input: {
    readonly controlUrl: string;
    readonly dispatchUrl: string;
    readonly cacheGatewayUrl: string;
    readonly assetHash: string;
    readonly revision: string | undefined;
    readonly controlVersion: string | undefined;
    readonly dispatchVersion: string | undefined;
    readonly cacheGatewayVersion: string | undefined;
  }) =>
    Effect.tryPromise(async () => {
      const assets = hashAssetDirectory(webDist);
      if (assets.hash !== input.assetHash) throw new Error("Web assets changed during deployment.");
      const [controlReceipt, dispatchReceipt, cacheReceipt] = await Promise.all([
        verifyControl(input.controlUrl, assets, input.revision),
        verifyDeploymentEndpoints(input.dispatchUrl, [{
          path: "/",
          headers: { accept: "application/json" },
          expectedStatus: 404,
          expectJson: Schema.is(Schema.Struct({ error: Schema.Literal("route_not_found") })),
        }]),
        verifyDeploymentEndpoints(input.cacheGatewayUrl, [
          { path: "/health", expectedStatus: 200, expectJson: Schema.is(Schema.Struct({ ok: Schema.Literal(true), service: Schema.Literal("cache-gateway") })) },
          { path: "/v8/artifacts/status", expectedStatus: 200, expectJson: Schema.is(Schema.Struct({ status: Schema.Literal("enabled") })) },
          { path: "/v8/artifacts/slop-deploy-probe", expectedStatus: 401 },
        ]),
      ]);
      const ok = controlReceipt.ok && dispatchReceipt.ok && cacheReceipt.ok;
      const summary = {
        ok,
        revision: input.revision,
        control: controlReceipt,
        dispatch: dispatchReceipt,
        cacheGateway: cacheReceipt,
      };
      if (!ok) {
        throw new Error(`slop.tech post-deploy verification failed: ${JSON.stringify(summary)}`);
      }
      return summary;
    }),
);

const state = await resolveAlchemyStateLayer<State>({ from: import.meta.url, defaultPrefix: "alchemy/vibecloud/" });

export default Alchemy.Stack(
  "VibeCloud",
  { providers: providers(), state },
  Effect.gen(function* () {
    const ctx = yield* Alchemy.AlchemyContext;
    const stageTarget = resolveStage({ stage: yield* Alchemy.Stage, cwd: import.meta.dirname });
    const productionControlDomain = process.env.SLOP_CONTROL_DOMAIN?.trim().toLowerCase() || "slop.tech";
    const productionCacheDomain = process.env.SLOP_CACHE_DOMAIN?.trim().toLowerCase() || "cache.slop.tech";
    const stagingControlDomain = process.env.SLOP_STAGING_CONTROL_DOMAIN?.trim().toLowerCase() || undefined;
    const stagingCacheDomain = process.env.SLOP_STAGING_CACHE_DOMAIN?.trim().toLowerCase() || undefined;
    const controlDomain = stageTarget.kind === "production" ? productionControlDomain
      : stageTarget.kind === "staging" ? stagingControlDomain : undefined;
    const cacheDomain = stageTarget.kind === "production" ? productionCacheDomain
      : stageTarget.kind === "staging" ? stagingCacheDomain : undefined;
    const productionDispatchDomain = process.env.SLOP_DISPATCH_DOMAIN?.trim().toLowerCase() || undefined;
    const exactHost = stageTarget.kind === "production" ? productionDispatchDomain
      : stageTarget.kind === "staging" ? process.env.SLOP_STAGING_DISPATCH_DOMAIN?.trim().toLowerCase() || undefined : undefined;
    const platformHosts = [productionControlDomain, productionCacheDomain, stagingControlDomain, stagingCacheDomain, "staging.slop.tech", "cache-staging.slop.tech"];
    if (exactHost !== undefined && (!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.slop\.tech$/.test(exactHost) || platformHosts.includes(exactHost))) {
      throw new Error("Tenant ingress requires a dedicated first-level slop.tech hostname.");
    }
    assertStageGuard(stageTarget, {
      domains: [controlDomain ?? "", cacheDomain ?? "", exactHost ?? ""],
      productionDomains: ["slop.tech", "cache.slop.tech", productionControlDomain, productionCacheDomain, ...(productionDispatchDomain ? [productionDispatchDomain] : [])],
    });
    const controlConfig = { ...runtimeConfig("SLOP_CONTROL_CONFIG", !ctx.dev), ...githubAppConfig(process.env.SLOP_GITHUB_APP) };
    delete controlConfig.REGISTRAR_SANDBOX_TOKEN;
    delete controlConfig.REGISTRAR_TOKEN;
    delete controlConfig.REGISTRAR_CONTACT;
    delete controlConfig.REGISTRAR_TEST_ORG;
    const registrar = stageTarget.kind === "staging" && process.env.SLOP_REGISTRAR_SANDBOX_TOKEN?.trim();
    if (registrar) {
      const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
      if (!accountId) throw new Error("The Registrar sandbox requires CLOUDFLARE_ACCOUNT_ID.");
      controlConfig.CF_ACCOUNT_ID = Redacted.make(accountId);
      controlConfig.REGISTRAR_SANDBOX_TOKEN = Redacted.make(registrar);
    }
    if (stageTarget.kind === "staging" || stageTarget.kind === "production") {
      const deployKey = process.env.STRIPE_SECRET_KEY?.trim();
      const deployWebhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
      const useDeploySecrets = Boolean(deployKey || deployWebhookSecret);
      const configuredKey = controlConfig.STRIPE_SECRET_KEY;
      const configuredWebhookSecret = controlConfig.STRIPE_WEBHOOK_SECRET;
      const stripeKey = useDeploySecrets ? deployKey : configuredKey && Redacted.value(configuredKey).trim();
      const stripeWebhookSecret = useDeploySecrets ? deployWebhookSecret : configuredWebhookSecret && Redacted.value(configuredWebhookSecret).trim();
      if (stageTarget.kind === "production" || stripeKey || stripeWebhookSecret) {
        const expectedMode = stageTarget.kind === "production" ? "live" : "test";
        const keyPattern = stageTarget.kind === "production" ? /^(sk|rk)_live_\S+$/ : /^(sk|rk)_test_\S+$/;
        if (!stripeKey || !stripeWebhookSecret) throw new Error(`Set both STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in the ${stageTarget.kind} GitHub environment.`);
        if (!keyPattern.test(stripeKey)) throw new Error(`STRIPE_SECRET_KEY must be a Stripe ${expectedMode} secret or restricted key in ${stageTarget.kind}.`);
        if (!/^whsec_\S+$/.test(stripeWebhookSecret)) throw new Error(`STRIPE_WEBHOOK_SECRET must be a Stripe webhook signing secret in ${stageTarget.kind}.`);
        controlConfig.STRIPE_SECRET_KEY = Redacted.make(stripeKey);
        controlConfig.STRIPE_WEBHOOK_SECRET = Redacted.make(stripeWebhookSecret);
        if (controlConfig.VC_ENDPOINTS !== undefined) {
          const endpoints = Schema.decodeUnknownOption(WorkerConfig)(Redacted.value(controlConfig.VC_ENDPOINTS));
          if (Option.isNone(endpoints)) throw new Error("VC_ENDPOINTS must be a JSON object with string values.");
          controlConfig.VC_ENDPOINTS = Redacted.make(JSON.stringify({ ...endpoints.value, stripe: "https://api.stripe.com" }));
        }
      }
    }
    const pilot = process.env.SLOP_REGISTRAR_TEST_ORG?.trim();
    if (stageTarget.kind === "production" && pilot) {
      const token = process.env.SLOP_REGISTRAR_TOKEN?.trim();
      const contact = process.env.SLOP_REGISTRAR_CONTACT?.trim();
      const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
      if (!/^org_[0-9A-HJKMNP-TV-Z]{26}$/.test(pilot) || !token || !contact || !accountId ||
          !controlConfig.STRIPE_SECRET_KEY || !controlConfig.STRIPE_WEBHOOK_SECRET || controlDomain !== "slop.tech") {
        throw new Error("The live domain pilot requires its test organization, Registrar credentials, contact, Cloudflare account and live Stripe setup on slop.tech.");
      }
      controlConfig.CF_ACCOUNT_ID = Redacted.make(accountId);
      controlConfig.REGISTRAR_TEST_ORG = Redacted.make(pilot);
      controlConfig.REGISTRAR_CONTACT = Redacted.make(contact);
      controlConfig.REGISTRAR_TOKEN = Redacted.make(token);
    }
    const emailSender = process.env.EMAIL_FROM?.trim();
    const emailToken = process.env.CF_EMAIL_TOKEN?.trim();
    if (emailSender) controlConfig.EMAIL_FROM = Redacted.make(emailSender);
    if (emailToken) {
      const account = controlConfig.CF_ACCOUNT_ID;
      const accountId = (account && Redacted.value(account).trim()) || process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
      if (!accountId) throw new Error("CF_EMAIL_TOKEN requires CF_ACCOUNT_ID in SLOP_CONTROL_CONFIG or CLOUDFLARE_ACCOUNT_ID.");
      controlConfig.CF_ACCOUNT_ID = Redacted.make(accountId);
      controlConfig.CF_EMAIL_TOKEN = Redacted.make(emailToken);
    }
    const revisionBoatKey = process.env.BOAT_API_KEY?.trim();
    const boatPlan = process.env.BOAT_PLAN?.trim();
    const surplusKey = process.env.SURPLUS_API_KEY?.trim();
    const vaultKey = process.env.LLM_VAULT_SECRET?.trim();
    const artifactsToken = process.env.SLOP_ARTIFACTS_API_TOKEN?.trim();
    const wfpToken = process.env.SLOP_WFP_RUNTIME_TOKEN?.trim();
    const storageToken = process.env.SLOP_APP_STORAGE_TOKEN?.trim();
    delete controlConfig.APP_STORAGE_TOKEN;
    if (storageToken) {
      if (!wfpToken || storageToken === wfpToken || storageToken === artifactsToken || storageToken === process.env.CLOUDFLARE_API_TOKEN?.trim()) {
        throw new Error("Managed app storage requires a dedicated SLOP_APP_STORAGE_TOKEN and a separate SLOP_WFP_RUNTIME_TOKEN.");
      }
      controlConfig.APP_STORAGE_TOKEN = Redacted.make(storageToken);
    }
    const hostnameToken = process.env.SLOP_CUSTOM_HOSTNAMES_TOKEN?.trim();
    const hostnameZone = process.env.SLOP_CUSTOM_HOSTNAMES_ZONE_ID?.trim();
    delete controlConfig.CUSTOM_HOSTNAMES_TOKEN;
    delete controlConfig.CUSTOM_HOSTNAMES_ZONE_ID;
    if (stageTarget.kind === "production" && (hostnameToken || hostnameZone)) {
      if (!hostnameToken || !hostnameZone || !/^[a-f0-9]{32}$/.test(hostnameZone) || hostnameToken === wfpToken) {
        throw new Error("Custom domains require the production zone ID and a separate custom hostname token.");
      }
      controlConfig.CUSTOM_HOSTNAMES_TOKEN = Redacted.make(hostnameToken);
      controlConfig.CUSTOM_HOSTNAMES_ZONE_ID = Redacted.make(hostnameZone);
    }
    const previewDomain = process.env.SLOP_PREVIEW_DOMAIN?.trim().toLowerCase()
      || (stageTarget.kind === "production" ? "preview.slop.tech" : stageTarget.kind === "staging" ? "preview-staging.slop.tech" : undefined);
    const smokeOrg = process.env.SLOP_STAGING_TENANT_SMOKE_ORG?.trim();
    const smokeProject = process.env.SLOP_STAGING_TENANT_SMOKE_PROJECT?.trim();
    const smokeSha = process.env.SLOP_STAGING_TENANT_SMOKE_SHA?.trim();
    delete controlConfig.VC_STAGING_TENANT_SMOKE;
    if (revisionBoatKey) controlConfig.BOAT_API_KEY = Redacted.make(revisionBoatKey);
    if (boatPlan) controlConfig.BOAT_PLAN = Redacted.make(boatPlan);
    delete controlConfig.LLM_API_KEY;
    delete controlConfig.LLM_API_BASE_URL;
    delete controlConfig.ANTHROPIC_API_KEY;
    if (stageTarget.kind === "staging" || stageTarget.kind === "production") {
      if (!surplusKey || !vaultKey) throw new Error(`Set SURPLUS_API_KEY and LLM_VAULT_SECRET in the ${stageTarget.kind} GitHub environment.`);
      if (!revisionBoatKey || !artifactsToken || !wfpToken || !storageToken) {
        throw new Error(`Set BOAT_API_KEY, SLOP_ARTIFACTS_API_TOKEN, SLOP_WFP_RUNTIME_TOKEN and SLOP_APP_STORAGE_TOKEN in the ${stageTarget.kind} GitHub environment for customer builds.`);
      }
    }
    if (surplusKey) {
      if (!/^inf_(?!admin_)\S+$/.test(surplusKey)) throw new Error("SURPLUS_API_KEY must be a Surplus Intelligence buyer key.");
      controlConfig.LLM_API_KEY = Redacted.make(surplusKey);
    }
    if (vaultKey) {
      if (vaultKey.length < 32 || vaultKey === surplusKey) throw new Error("LLM_VAULT_SECRET requires an independent encryption secret of at least 32 characters.");
      controlConfig.LLM_VAULT_SECRET = Redacted.make(vaultKey);
    }
    if (previewDomain) {
      controlConfig.PREVIEW_DOMAIN = Redacted.make(previewDomain);
      controlConfig.SLOP_PREVIEW_DOMAIN = Redacted.make(previewDomain);
    }
    if (stageTarget.kind === "staging" && (smokeOrg || smokeProject || smokeSha)) {
      if (!smokeOrg || !/^org_[0-9A-HJKMNP-TV-Z]{26}$/.test(smokeOrg) ||
          !smokeProject || !/^prj_[0-9A-HJKMNP-TV-Z]{26}$/.test(smokeProject) ||
          !smokeSha || !/^[a-f0-9]{40}$/.test(smokeSha) || !exactHost) {
        throw new Error("The staging tenant smoke requires its canonical organization, project, commit SHA and dispatch hostname.");
      }
      controlConfig.VC_STAGING_TENANT_SMOKE = Redacted.make(JSON.stringify({
        target: { org: smokeOrg, project: smokeProject, sha: smokeSha, hostname: exactHost },
        boatKey: revisionBoatKey,
      }));
    }
    if (artifactsToken || wfpToken) {
      const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
      if (!accountId) throw new Error("Tenant publishing requires CLOUDFLARE_ACCOUNT_ID.");
      controlConfig.CF_ACCOUNT_ID ??= Redacted.make(accountId);
      if (artifactsToken) {
        controlConfig.ARTIFACTS_TOKEN = Redacted.make(artifactsToken);
        controlConfig.ARTIFACTS_NAMESPACE = Redacted.make(`vibecloud-${stageTarget.stage}`);
      }
      if (wfpToken) {
        controlConfig.WFP_RUNTIME_TOKEN = Redacted.make(wfpToken);
        controlConfig.WFP_ACCOUNT_ID = Redacted.make(accountId);
        controlConfig.CLOUDFLARE_API_TOKEN = Redacted.make(wfpToken);
        controlConfig.CLOUDFLARE_ACCOUNT_ID = Redacted.make(accountId);
      }
    }
    const cacheConfig = runtimeConfig("SLOP_CACHE_CONFIG", !ctx.dev);
    const assets = hashAssetDirectory(webDist);
    const revision = process.env.DEPLOY_SHA ?? process.env.GITHUB_SHA;
    if (revision !== undefined && !/^[a-f0-9]{40}$/.test(revision)) throw new Error("Deploy requires a full Git commit SHA.");
    const dispatchNamespaceName = `vibecloud-tenants-${stageTarget.stage}`;
    const controlRouting = controlDomain === "slop.tech"
      ? { routes: [{ pattern: "slop.tech/*", zoneName: "slop.tech" }] }
      : controlDomain ? { domain: controlDomain } : {};

    const retainStateful = <A, R>(resource: Effect.Effect<A, never, R>) =>
      ctx.dev
        ? resource.pipe(Alchemy.AdoptPolicy.adopt(true))
        : resource.pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());

    const controlDb = yield* retainStateful(Cloudflare.D1.Database("ControlDb", {}));
    const cacheDb = yield* retainStateful(Cloudflare.D1.Database("CacheDb", {}));
    const controlStorage = yield* retainStateful(Cloudflare.R2.Bucket("ControlStorage", {}));
    const controlQueue = yield* Cloudflare.Queues.Queue("ControlQueue", {}).pipe(Alchemy.AdoptPolicy.adopt(true));
    const dispatchRoutesDb = yield* retainStateful(Cloudflare.D1.Database("DispatchRoutesDb", {}));
    const dispatchNamespace = ctx.dev
      ? undefined
      : yield* retainStateful(
          Cloudflare.WorkersForPlatforms.DispatchNamespace("Tenants", {
            name: dispatchNamespaceName,
          }),
        );
    const controlWorker = yield* control(assets, {
      db: controlDb,
      ...controlRouting,
      env: {
        ...controlConfig,
        ...(revision ? { DEPLOY_SHA: revision } : {}),
        ...(controlDomain ? { VC_ORIGIN: `https://${controlDomain}` } : {}),
        ...(cacheDomain ? { CACHE_GATEWAY_URL: `https://${cacheDomain}` } : {}),
        CLOUDFLARE_DISPATCH_NAMESPACE: dispatchNamespaceName,
        STORAGE: controlStorage,
        CACHE_DB: cacheDb,
        CONTROL_QUEUE: controlQueue,
        DISPATCH_ROUTES_DB: dispatchRoutesDb,
        ...(dispatchNamespace ? { DISPATCHER: dispatchNamespace } : {}),
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));
    yield* Cloudflare.Queues.Consumer("ControlQueueConsumer", {
      queueId: controlQueue.queueId,
      scriptName: controlWorker.workerName,
      settings: { batchSize: 10, maxRetries: 3, maxWaitTimeMs: 5000 },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const dispatchRoutes = yield* retainStateful(Cloudflare.KV.Namespace("DispatchRoutes", {}));
    const dispatchUsage = yield* Cloudflare.AnalyticsEngine.Dataset("DispatchUsage", {
      dataset: `vibecloud_dispatch_${stageTarget.stage.replaceAll("-", "_")}`,
    });
    const dispatchWorker = yield* dispatch({
      dispatcher: dispatchNamespace,
      routes: dispatchRoutes,
      routesDb: dispatchRoutesDb,
      exactHost,
      ...(previewDomain ? { previewDomain } : {}),
      env: {
        USAGE_ANALYTICS: dispatchUsage,
        ...(!ctx.dev && stageTarget.kind === "production" ? { STATIC_PRODUCTION_DOMAIN: "slop.tech" } : {}),
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const cacheBucket = yield* retainStateful(Cloudflare.R2.Bucket("CacheBucket", {}));
    const cacheKv = yield* retainStateful(Cloudflare.KV.Namespace("CacheKv", {}));
    const cacheGatewayWorker = yield* cacheGateway({
      bucket: cacheBucket,
      db: cacheDb,
      kv: cacheKv,
      ...(cacheDomain ? { domain: cacheDomain } : {}),
      env: cacheConfig,
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const url = !ctx.dev && controlDomain ? `https://${controlDomain}` : controlWorker.url.as<string>();
    const dispatchUrl = ctx.dev || exactHost === undefined ? dispatchWorker.url.as<string>() : dispatchWorker.urls.pipe(Output.map((urls) => {
      const workersDev = urls.find((workerUrl) => new URL(workerUrl).hostname.endsWith(".workers.dev"));
      if (workersDev === undefined) throw new Error("Dispatch workers.dev verification URL was not provisioned.");
      return workersDev;
    }));
    const cacheGatewayUrl = cacheGatewayWorker.url.as<string>();
    if (ctx.dev) return { url, dispatchUrl, cacheGatewayUrl, stage: stageTarget.stage };

    const receipt = yield* VerifySlopTech({
      controlUrl: url,
      dispatchUrl,
      cacheGatewayUrl,
      assetHash: assets.hash,
      revision,
      controlVersion: controlWorker.versionId,
      dispatchVersion: dispatchWorker.versionId,
      cacheGatewayVersion: cacheGatewayWorker.versionId,
    });
    return { url, dispatchUrl, cacheGatewayUrl, stage: stageTarget.stage, tenantIngressUrl: exactHost === undefined ? undefined : `https://${exactHost}`, assetHash: assets.hash, receipt };
  }),
);
