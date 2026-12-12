import { Context, Effect, Layer } from "effect";
import { bundleStoreOf } from "@vc/kit";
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
            try: async () => {
              const { store } = wiring;
              const response = await globalThis.fetch(`${store.bucket}/${objectKey.replace(/^\/+/, "")}`, {
                method: "DELETE",
                headers: {
                  ...(store.token === "" ? {} : { authorization: `Bearer ${store.token}` }),
                  ...(store.namespace === undefined ? {} : { "x-vibestack-namespace": store.namespace }),
                },
              });
              await response.body?.cancel();
              if (!response.ok && response.status !== 404) {
                throw Object.assign(new Error(`r2 delete failed: ${response.status}`), { retryable: response.status >= 500 || response.status === 429 });
              }
            },
            catch: (error) => ({ retryable: typeof error === "object" && error !== null && "retryable" in error ? Boolean(error.retryable) : true }),
          }),
  };
  return Layer.succeed(CacheR2, shape);
}
