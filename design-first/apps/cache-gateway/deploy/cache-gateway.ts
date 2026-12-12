import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as D1 from "@alchemy.run/cloudflare/D1";
import type * as KV from "@alchemy.run/cloudflare/KV";
import type * as R2 from "@alchemy.run/cloudflare/R2";
import * as Effect from "effect/Effect";

export const cacheGatewayCrons: ReadonlyArray<string> = ["30 * * * *"];

export interface CacheGatewayDeployOptions {
  readonly name?: string;
  readonly entry?: string;
  readonly bucket?: R2.Bucket;
  readonly db?: D1.Database;
  readonly kv?: KV.Namespace;
  readonly crons?: ReadonlyArray<string>;
  readonly env?: Record<string, unknown>;
}

const external = [/^cloudflare:/, /^node:/];

export async function bundleCacheGatewayWorker(entry = "worker.ts"): Promise<string> {
  const out = path.resolve(import.meta.dirname, "../.cache/worker", `${path.basename(entry, ".ts")}.js`);
  const resolved = createRequire(import.meta.resolve("@alchemy.run/cloudflare")).resolve("rolldown");
  const { build } = (await import(pathToFileURL(resolved).href)) as { readonly build: (options: object) => Promise<unknown> };
  await build({
    input: path.resolve(import.meta.dirname, entry),
    external,
    platform: "neutral",
    resolve: { conditionNames: ["workerd", "worker", "import", "default"], mainFields: ["module", "main"] },
    output: { file: out, format: "esm", codeSplitting: false },
    write: true,
  });
  return out;
}

export const cacheGateway = (options: CacheGatewayDeployOptions = {}) =>
  Effect.flatMap(Effect.promise(() => bundleCacheGatewayWorker(options.entry ?? "worker.ts")), (main) => {
    const env: Record<string, unknown> = { ...(options.env ?? {}) };
    if (options.bucket !== undefined) env.CACHE_BUCKET = options.bucket;
    if (options.db !== undefined) env.CACHE_DB = options.db;
    if (options.kv !== undefined) env.CACHE_KV = options.kv;
    const hasEnv = Object.keys(env).length > 0;
    return Cloudflare.Worker(options.name ?? "CacheGateway", {
      main,
      workersDev: true,
      crons: [...(options.crons ?? cacheGatewayCrons)],
      ...(hasEnv ? { env: env as never } : {}),
    });
  });
