import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as Cloudflare from "@alchemy.run/cloudflare";
import type * as D1 from "@alchemy.run/cloudflare/D1";
import type * as KV from "@alchemy.run/cloudflare/KV";
import type * as WorkersForPlatforms from "@alchemy.run/cloudflare/WorkersForPlatforms";
import * as Effect from "effect/Effect";
import { emitModule } from "vibelang/emit";

export interface DispatchDeployOptions {
  readonly name?: string;
  readonly entry?: string;
  readonly dispatcher?: WorkersForPlatforms.DispatchNamespace;
  readonly routes?: KV.Namespace;
  readonly routesDb?: D1.Database;
  readonly exactHost?: string;
  readonly previewDomain?: string;
  readonly prodDomain?: string;
  readonly env?: Record<string, unknown>;
}

interface RolldownPlugin {
  readonly name: string;
  readonly resolveId?: (source: string, importer: string | undefined) => string | null;
  readonly load?: (id: string) => { readonly code: string; readonly map: unknown; readonly moduleType: "js" } | null;
}

const sources = [".vibe", ".vibex", ".ts", ".tsx"];
const moduleDeclaration = /^(.+\.vibex?)\.[^./\\]+\.js$/;
const external = [/^cloudflare:/, /^node:/];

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

export async function bundleDispatchWorker(entry = "worker.ts"): Promise<string> {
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

export const dispatch = (options: DispatchDeployOptions = {}) =>
  Effect.flatMap(Effect.promise(() => bundleDispatchWorker(options.entry ?? "worker.ts")), (main) => {
    const env: Record<string, unknown> = { ...(options.env ?? {}) };
    if (options.dispatcher !== undefined) env.DISPATCHER = options.dispatcher;
    if (options.routes !== undefined) env.ROUTES = options.routes;
    if (options.routesDb !== undefined) env.ROUTES_DB = options.routesDb;
    if (options.previewDomain !== undefined) env.PREVIEW_DOMAIN = options.previewDomain;
    if (options.prodDomain !== undefined) env.PROD_DOMAIN = options.prodDomain;
    if (options.exactHost !== undefined) env.DISPATCH_INGRESS_HOST = options.exactHost;
    const hasEnv = Object.keys(env).length > 0;
    return Cloudflare.Worker(options.name ?? "Dispatch", {
      main,
      workersDev: true,
      ...(options.exactHost === undefined ? {} : { domain: options.exactHost }),
      ...(options.exactHost === "tenant-stage.slop.tech" ? {
        routes: [{ pattern: "*--stage.slop.tech/*", zoneName: "slop.tech" }],
      } : {}),
      ...(hasEnv ? { env: env as never } : {}),
    });
  });
