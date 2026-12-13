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
import { cacheGateway } from "./apps/cache-gateway/deploy/cache-gateway.ts";
import { control } from "./apps/control/deploy/control.ts";
import { dispatch } from "./apps/dispatch/deploy/dispatch.ts";

const webDist = path.resolve(import.meta.dirname, "apps/web/dist");

const WorkerConfig = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

function runtimeConfig(required: boolean) {
  const raw = process.env.SLOP_CONTROL_CONFIG?.trim();
  if (!required && !raw) return {};
  const config = { ...Schema.decodeUnknownSync(WorkerConfig)(raw ?? "{}") };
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
  const endpoints = { ...Schema.decodeUnknownSync(WorkerConfig)(config.VC_ENDPOINTS ?? "{}") };
  if (config.GATEWAY_CHAT_KEY || config.GATEWAY_BUILD_KEY) endpoints.llm = "https://api.surplusintelligence.ai";
  if (config.BOAT_API_KEY) endpoints.boat = "https://boat.dev/api/v1";
  if (config.STRIPE_SECRET_KEY) endpoints.stripe = "https://api.stripe.com";
  if (config.ARTIFACTS_API_TOKEN || config.CLOUDFLARE_API_TOKEN) endpoints.artifacts = "https://api.cloudflare.com";
  if (config.CF_API_TOKEN || config.CLOUDFLARE_API_TOKEN) endpoints.cloudflare = "https://api.cloudflare.com";
  if (config.CF_EMAIL_TOKEN) endpoints.email = "https://api.cloudflare.com";
  return Object.fromEntries(Object.entries({ ...config, VC_ENDPOINTS: JSON.stringify(endpoints) })
    .map(([key, value]) => [key, Redacted.make(value)]));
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

    const controlDb = yield* retainStateful(Cloudflare.D1.Database("ControlDb", {}));
    const controlStorage = yield* retainStateful(Cloudflare.R2.Bucket("ControlStorage", {}));
    const controlQueue = yield* Cloudflare.Queues.Queue("ControlQueue", {}).pipe(Alchemy.AdoptPolicy.adopt(true));
    const controlWorker = yield* control(assets, {
      db: controlDb,
      env: {
        ...runtimeConfig(!ctx.dev),
        STORAGE: controlStorage,
        CONTROL_QUEUE: controlQueue,
      },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));
    yield* Cloudflare.Queues.Consumer("ControlQueueConsumer", {
      queueId: controlQueue.queueId,
      scriptName: controlWorker.workerName,
      settings: { batchSize: 10, maxRetries: 3, maxWaitTimeMs: 5000 },
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const dispatchRoutes = yield* retainStateful(Cloudflare.KV.Namespace("DispatchRoutes", {}));
    const dispatchRoutesDb = yield* retainStateful(Cloudflare.D1.Database("DispatchRoutesDb", {}));
    const dispatchNamespace = ctx.dev
      ? undefined
      : yield* retainStateful(
          Cloudflare.WorkersForPlatforms.DispatchNamespace("Tenants", {
            name: `slop-design-first-tenants-${stageTarget.stage}`,
          }),
        );
    const dispatchWorker = yield* dispatch({
      dispatcher: dispatchNamespace,
      routes: dispatchRoutes,
      routesDb: dispatchRoutesDb,
      meteringUrl: controlWorker.url.as<string>(),
    }).pipe(Alchemy.AdoptPolicy.adopt(true));

    const cacheBucket = yield* retainStateful(Cloudflare.R2.Bucket("CacheBucket", {}));
    const cacheDb = yield* retainStateful(Cloudflare.D1.Database("CacheDb", {}));
    const cacheKv = yield* retainStateful(Cloudflare.KV.Namespace("CacheKv", {}));
    const cacheGatewayWorker = yield* cacheGateway({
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
