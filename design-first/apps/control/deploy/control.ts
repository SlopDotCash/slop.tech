import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as D1 from "@alchemy.run/cloudflare/D1";
import * as Effect from "effect/Effect";
import { emitModule } from "vibelang/emit";
import type { HashedAssetDirectory } from "vibestack/alchemy";
import { areas } from "../src/areas.vibe";
import { productionControlWorker } from "../src/production.vibe";
import { controlCrons } from "../src/scheduled.vibe";

export interface ControlDeployOptions {
  readonly db?: D1.Database;
  readonly domain?: string;
  readonly env?: Record<string, unknown>;
  readonly crons?: ReadonlyArray<string>;
  readonly port?: number;
}

interface RolldownPlugin {
  readonly name: string;
  readonly resolveId?: (source: string, importer: string | undefined) => string | null;
  readonly load?: (id: string) => { readonly code: string; readonly map: unknown; readonly moduleType: "js" } | null;
}

const sources = [".vibe", ".vibex", ".ts", ".tsx"];
const moduleDeclaration = /^(.+\.vibex?)\.[^./\\]+\.js$/;
const external = [/^cloudflare:/, /^node:/, /^effect(?:\/|$)/, /^alchemy(?:\/|$)/, /^@alchemy\.run\//];

const vibeModules: RolldownPlugin = {
  name: "vibelang",
  resolveId(source, importer) {
    if (importer === undefined || !/\.vibex?$/.test(importer) || !source.startsWith(".") || !source.endsWith(".js")) return null;
    const stem = path.resolve(path.dirname(importer), source.slice(0, -".js".length));
    const declared = moduleDeclaration.exec(stem + ".js")?.[1];
    if (declared !== undefined && existsSync(declared)) return stem + ".js";
    return sources.map((extension) => stem + extension).find((file) => existsSync(file)) ?? null;
  },
  load(id) {
    if (!/\.vibex?$/.test(id) && !moduleDeclaration.test(id)) return null;
    const { code, map } = emitModule(id);
    return { code, map, moduleType: "js" };
  },
};

async function bundleControlWorker(entry: string): Promise<string> {
  const out = path.resolve(import.meta.dirname, "../.cache/worker", `${path.basename(entry, ".ts")}.js`);
  const resolved = createRequire(import.meta.resolve("@alchemy.run/cloudflare")).resolve("rolldown");
  const { build } = (await import(pathToFileURL(resolved).href)) as { readonly build: (options: object) => Promise<unknown> };
  await build({
    input: path.resolve(import.meta.dirname, entry),
    plugins: [vibeModules],
    external,
    platform: "neutral",
    resolve: { conditionNames: ["workerd", "worker", "import", "default"], mainFields: ["module", "main"] },
    output: { file: out, format: "esm", codeSplitting: false },
    write: true,
  });
  return out;
}

export const control = (assets?: HashedAssetDirectory, options?: ControlDeployOptions) =>
  Effect.flatMap(Effect.promise(() => bundleControlWorker("worker.ts")), (main) => {
    const env: Record<string, unknown> = { ...(options?.env ?? {}) };
    if (options?.db !== undefined) env.DB = options.db;
    const hasEnv = Object.keys(env).length > 0;
    return Cloudflare.Worker(
      "Control",
      {
        main,
        workersDev: true,
        ...(options?.domain ? { domain: options.domain } : {}),
        crons: [...(options?.crons ?? controlCrons)],
        ...(options?.port !== undefined ? { dev: { port: options.port } } : {}),
        ...(hasEnv ? { env: env as never } : {}),
        ...(assets
          ? {
              assets: {
                directory: assets.directory,
                hash: assets.hash,
                notFoundHandling: "single-page-application",
                runWorkerFirst: ["/api/*", "/auth/*", "/hooks/*", "/git/*"],
              },
            }
          : {}),
      },
      productionControlWorker(areas),
    );
  });
