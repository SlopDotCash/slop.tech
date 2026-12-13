import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as D1 from "@alchemy.run/cloudflare/D1";
import type * as KV from "@alchemy.run/cloudflare/KV";
import type * as R2 from "@alchemy.run/cloudflare/R2";
import * as Effect from "effect/Effect";
import * as Redacted from "effect/Redacted";
import * as Schema from "effect/Schema";
import { signTrustedManifest, verifyTrustedManifest } from "../src/crypto.ts";

export const cacheGatewayCrons: ReadonlyArray<string> = ["30 * * * *"];

const cacheSettings = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({
  AUTH_SECRET: Schema.NonEmptyString,
  TRUSTED_SIGNING_KEY: Schema.NonEmptyString,
  TRUSTED_VERIFY_KEY: Schema.NonEmptyString,
})));

export async function cacheGatewayConfig(raw: string, control: Readonly<Record<string, Redacted.Redacted<string>>>) {
  const decoded = cacheSettings(raw);
  if (decoded._tag === "None") throw new Error("SLOP_CACHE_CONFIG requires AUTH_SECRET, TRUSTED_SIGNING_KEY and TRUSTED_VERIFY_KEY.");
  const { AUTH_SECRET, TRUSTED_SIGNING_KEY, TRUSTED_VERIFY_KEY } = decoded.value;
  if (!AUTH_SECRET.trim() || [control.AUTH_SECRET, control.PREVIEW_PASS_SECRET].some((key) => key && Redacted.value(key).trim() === AUTH_SECRET.trim())) {
    throw new Error("CacheGateway requires an independent AUTH_SECRET.");
  }
  const privateJwk = Schema.decodeUnknownOption(Schema.fromJsonString(Schema.Struct({ d: Schema.String })));
  if (privateJwk(TRUSTED_VERIFY_KEY)._tag === "Some") throw new Error("Use a public key for TRUSTED_VERIFY_KEY.");
  const proof = "Slop CacheGateway deployment";
  const valid = await signTrustedManifest(TRUSTED_SIGNING_KEY, proof)
    .then((signature) => verifyTrustedManifest(TRUSTED_VERIFY_KEY, proof, signature))
    .catch(() => false);
  if (!valid) throw new Error("CacheGateway requires a matching Ed25519 signing and verification key pair.");
  return Object.fromEntries(Object.entries(decoded.value).map(([key, value]) => [key, Redacted.make(value)]));
}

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
