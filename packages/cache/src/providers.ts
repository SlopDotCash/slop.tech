import { Context, Effect, Layer } from "effect";
import { BundleRefused, bundleStoreOf, dropBundle } from "@vc/kit";
import type { Endpoints } from "@vc/kit";

export interface CacheR2Shape {
  readonly remove: (objectKey: string) => Effect.Effect<void, { readonly retryable: boolean }>;
}

export class CacheR2 extends Context.Service<CacheR2, CacheR2Shape>()("@vc/cache/CacheR2") {}

export function makeCacheR2Layer(secrets: Readonly<Record<string, string>>, endpoints: Endpoints): Layer.Layer<CacheR2> {
  const wiring = bundleStoreOf(secrets, endpoints);
  const shape: CacheR2Shape = {
    remove: (objectKey) =>
      wiring.kind === "unwired"
        ? Effect.fail({ retryable: false })
        : Effect.tryPromise({
            try: () => dropBundle(wiring.store, objectKey.replace(/^\/+/, "")),
            catch: (error) => ({ retryable: error instanceof BundleRefused ? error.retryable : true }),
          }),
  };
  return Layer.succeed(CacheR2, shape);
}
