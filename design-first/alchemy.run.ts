import path from "node:path";
import * as Cloudflare from "@alchemy.run/cloudflare";
import { providers } from "@alchemy.run/cloudflare/Providers";
import * as Alchemy from "alchemy";
import type { State } from "alchemy/State/State";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import {
  assertStageGuard,
  hashAssetDirectory,
  resolveAlchemyStateLayer,
  resolveStage,
  verifyDeploymentEndpoints,
} from "vibestack/alchemy";
import { cacheGateway, cacheGatewayConfig } from "./apps/cache-gateway/deploy/cache-gateway.ts";
import { control } from "./apps/control/deploy/control.ts";
import { dispatch } from "./apps/dispatch/deploy/dispatch.ts";

const webDist = path.resolve(import.meta.dirname, "apps/web/dist");

const WorkerConfig = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

function runtimeConfig(required: boolean) {
  const raw = process.env.SLOP_CONTROL_CONFIG?.trim();
  if (!required && !raw) return { env: {}, dispatch: {} };
  const settings = Schema.decodeUnknownOption(WorkerConfig)(raw ?? "{}");
  if (settings._tag === "None") throw new Error("SLOP_CONTROL_CONFIG must be a JSON object of strings.");
  const config = { ...settings.value };
  const buyerKey = process.env.SURPLUS_API_KEY?.trim();
  if (buyerKey) {
    if (!/^inf_(?!admin_)\S+$/.test(buyerKey)) throw new Error("SURPLUS_API_KEY must be a Surplus Intelligence buyer key.");
    config.GATEWAY_CHAT_KEY ??= buyerKey;
    config.GATEWAY_BUILD_KEY ??= buyerKey;
  }
  for (const name of ["BOAT_API_KEY", "STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]) {
    const value = process.env[name]?.trim();
    if (value) config[name] = value;
  }
  if (!config.AUTH_SECRET?.trim() || !config.VC_ORIGIN?.trim()) {
    throw new Error("SLOP_CONTROL_CONFIG requires AUTH_SECRET and VC_ORIGIN for the design-first worker.");
  }
  const origin = new URL(config.VC_ORIGIN);
  const domain = config.PREVIEW_DOMAIN?.trim().toLowerCase();
  const zoneId = config.CLOUDFLARE_ZONE_ID?.trim();
  const secret = config.PREVIEW_PASS_SECRET?.trim();
  if (required && (origin.protocol !== "https:" || origin.origin !== config.VC_ORIGIN || origin.hostname === "slop.tech")) {
    throw new Error("VC_ORIGIN must be this design-first deployment's own HTTPS origin.");
  }
  if (required && (!secret || secret === config.AUTH_SECRET.trim())) {
    throw new Error("Use an independent PREVIEW_PASS_SECRET for preview access.");
  }
  if (required && (!domain || !zoneId || !config.CLOUDFLARE_API_TOKEN?.trim())) {
    throw new Error("Publishing requires PREVIEW_DOMAIN, CLOUDFLARE_ZONE_ID and a runtime CLOUDFLARE_API_TOKEN.");
  }
  if (domain && (domain === "slop.tech" || domain === origin.hostname || origin.hostname.endsWith("." + domain) ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain))) {
    throw new Error("Use a dedicated PREVIEW_DOMAIN outside the Control and Studio addresses.");
  }
  if (domain) config.PREVIEW_DOMAIN = domain;
  if (secret) config.PREVIEW_PASS_SECRET = secret;
  const endpoints = { ...Schema.decodeUnknownSync(WorkerConfig)(config.VC_ENDPOINTS ?? "{}") };
  if (config.GATEWAY_CHAT_KEY || config.GATEWAY_BUILD_KEY) endpoints.llm = "https://api.surplusintelligence.ai";
  if (config.BOAT_API_KEY) endpoints.boat = "https://boat.dev/api/v1";
  if (config.STRIPE_SECRET_KEY) endpoints.stripe = "https://api.stripe.com";
  if (config.ARTIFACTS_API_TOKEN || config.CLOUDFLARE_API_TOKEN) endpoints.artifacts = "https://api.cloudflare.com";
  if (config.CF_API_TOKEN || config.CLOUDFLARE_API_TOKEN) endpoints.cloudflare = "https://api.cloudflare.com";
  if (config.CF_EMAIL_TOKEN) endpoints.email = "https://api.cloudflare.com";
  const turnstileSecret = config.TURNSTILE_SECRET?.trim();
  const turnstileSiteKey = config.TURNSTILE_SITE_KEY?.trim();
  if (!turnstileSecret !== !turnstileSiteKey) {
    throw new Error("Set TURNSTILE_SITE_KEY and TURNSTILE_SECRET together: the secret alone refuses every email sign-in, the site key alone shows a check nobody verifies.");
  }
  if (turnstileSecret && turnstileSiteKey) {
    config.TURNSTILE_SECRET = turnstileSecret;
    config.TURNSTILE_SITE_KEY = turnstileSiteKey;
    endpoints.turnstile = "https://challenges.cloudflare.com";
  }
  const env = Object.fromEntries(Object.entries({ ...config, VC_ENDPOINTS: JSON.stringify(endpoints) })
    .map(([key, value]) => [key, Redacted.make(value)]));
  const appMail = endpoints.email && config.CF_EMAIL_TOKEN
    ? { EMAIL_API: Redacted.make(endpoints.email), CF_EMAIL_TOKEN: env.CF_EMAIL_TOKEN, ...Object.fromEntries(["CF_ACCOUNT_ID", "EMAIL_FROM"].filter((key) => config[key]).map((key) => [key, env[key]])) }
    : {};
  return {
    env,
    controlDomain: required && !origin.hostname.endsWith(".workers.dev") ? origin.hostname : undefined,
    dispatch: {
      domain,
      zoneId: required ? zoneId : undefined,
      env: { CONTROL_ORIGIN: config.VC_ORIGIN, ...(secret ? { PREVIEW_PASS_SECRET: env.PREVIEW_PASS_SECRET } : {}), ...appMail },
    },
  };
}

const VerifySlopTech = Alchemy.Action(
  "VerifySlopTech",
  (input: {
    readonly controlUrl: string;
    readonly dispatchUrl: string;
    readonly cacheGatewayUrl: string;
    readonly assetHash: string;
  }) =>
    Effect.tryPromise(async () => {
      const [controlReceipt, dispatchReceipt, cacheReceipt] = await Promise.all([
        verifyDeploymentEndpoints(
          input.controlUrl,
          [
            { path: "/api/v1/health", expectedStatus: 200 },
            { path: "/", expectedStatus: 200, bodyIncludes: ['id="root"'] },
          ],
          { assetHash: input.assetHash },
        ),
        verifyDeploymentEndpoints(input.dispatchUrl, [{ path: "/", expectedStatus: [400, 404] }]),
        verifyDeploymentEndpoints(input.cacheGatewayUrl, [
          { path: "/health", expectedStatus: 200 },
          { path: "/v8/artifacts/status", expectedStatus: 200 },
        ]),
      ]);
      const ok = controlReceipt.ok && dispatchReceipt.ok && cacheReceipt.ok;
      const summary = {
        ok,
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

const state = await resolveAlchemyStateLayer<State>({ from: import.meta.url, defaultPrefix: "alchemy/slop-design-first/" });

export default Alchemy.Stack(
  "SlopDesignFirst",
  { providers: providers(), state },
  Effect.gen(function* () {
    const ctx = yield* Alchemy.AlchemyContext;
    const stageTarget = resolveStage({ stage: yield* Alchemy.Stage, cwd: import.meta.dirname });
    assertStageGuard(stageTarget, {});
    const assets = hashAssetDirectory(webDist);

    const retainStateful = <A, R>(resource: Effect.Effect<A, never, R>) =>
      ctx.dev
        ? resource.pipe(Alchemy.AdoptPolicy.adopt(true))
        : resource.pipe(Alchemy.AdoptPolicy.adopt(true), Alchemy.RemovalPolicy.retain());

    const config = runtimeConfig(!ctx.dev);
    const cacheSettings = process.env.SLOP_CACHE_CONFIG?.trim();
    const cacheEnv = ctx.dev && !cacheSettings ? {} : yield* Effect.promise(() => cacheGatewayConfig(cacheSettings ?? "", config.env));
    const dispatchRoutes = yield* retainStateful(Cloudflare.KV.Namespace("DispatchRoutes", {}));
    const dispatchRoutesDb = yield* retainStateful(Cloudflare.D1.Database("DispatchRoutesDb", {}));
    const dispatchNamespace = ctx.dev
      ? undefined
      : yield* retainStateful(
          Cloudflare.WorkersForPlatforms.DispatchNamespace("Tenants", {
            name: `slop-design-first-tenants-${stageTarget.stage}`,
          }),
        );
    const controlDb = yield* retainStateful(Cloudflare.D1.Database("ControlDb", {}));
    const controlStorage = yield* retainStateful(Cloudflare.R2.Bucket("ControlStorage", {}));
    const controlQueue = yield* Cloudflare.Queues.Queue("ControlQueue", {}).pipe(Alchemy.AdoptPolicy.adopt(true));
    const controlDeadLetters = yield* Cloudflare.Queues.Queue("ControlDeadLetters", {}).pipe(Alchemy.AdoptPolicy.adopt(true));
    const controlWorker = yield* control(assets, {
      db: controlDb,
      domain: config.controlDomain,
      env: {
        ...config.env,
        CLOUDFLARE_ACCOUNT_ID: dispatchRoutes.accountId,
        CLOUDFLARE_ROUTES_NAMESPACE: dispatchRoutes.namespaceId,
        ...(dispatchNamespace ? { CLOUDFLARE_DISPATCH_NAMESPACE: dispatchNamespace.name } : {}),
        STORAGE: controlStorage,
        ROUTES_DB: dispatchRoutesDb,
        CONTROL_QUEUE: controlQueue,
        CONTROL_DEAD_LETTERS: controlDeadLetters.queueName,
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));
    yield* Cloudflare.Queues.Consumer("ControlQueueConsumer", {
      queueId: controlQueue.queueId,
      scriptName: controlWorker.workerName,
      deadLetterQueue: controlDeadLetters.queueName,
      settings: { batchSize: 10, maxRetries: 100, maxWaitTimeMs: 5000, retryDelay: 60 },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));
    yield* Cloudflare.Queues.Consumer("ControlDeadLetterConsumer", {
      queueId: controlDeadLetters.queueId,
      scriptName: controlWorker.workerName,
      settings: { batchSize: 10, maxRetries: 100, maxWaitTimeMs: 5000, retryDelay: 60 },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const dispatchWorker = yield* dispatch({
      ...config.dispatch,
      dispatcher: dispatchNamespace,
      routes: dispatchRoutes,
      routesDb: dispatchRoutesDb,
      meteringUrl: controlWorker.url.as<string>(),
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const cacheBucket = yield* retainStateful(Cloudflare.R2.Bucket("CacheBucket", {}));
    const cacheDb = yield* retainStateful(Cloudflare.D1.Database("CacheDb", {}));
    const cacheKv = yield* retainStateful(Cloudflare.KV.Namespace("CacheKv", {}));
    const cacheGatewayWorker = yield* cacheGateway({
      env: cacheEnv,
      bucket: cacheBucket,
      db: cacheDb,
      kv: cacheKv,
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const url = controlWorker.url.as<string>();
    const dispatchUrl = dispatchWorker.url.as<string>();
    const cacheGatewayUrl = cacheGatewayWorker.url.as<string>();
    if (ctx.dev) return { url, dispatchUrl, cacheGatewayUrl, stage: stageTarget.stage };

    const receipt = yield* VerifySlopTech({
      controlUrl: url,
      dispatchUrl,
      cacheGatewayUrl,
      assetHash: assets.hash,
    });
    return { url, dispatchUrl, cacheGatewayUrl, stage: stageTarget.stage, assetHash: assets.hash, receipt };
  }),
);
