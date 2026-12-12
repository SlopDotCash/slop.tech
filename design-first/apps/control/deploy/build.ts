import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { emitModule } from "vibelang/emit";

interface Plugin {
  readonly name: string;
  readonly resolveId?: (source: string, importer: string | undefined) => string | null;
  readonly load?: (id: string) => { readonly code: string; readonly map: unknown; readonly moduleType: "js" } | null;
}

const sources = [".vibe", ".vibex", ".ts", ".tsx"];
const moduleDeclaration = /^(.+\.vibex?)\.[^./\\]+\.js$/;

const vibeModules: Plugin = {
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

const external = [/^cloudflare:/, /^node:/, /^effect(?:\/|$)/, /^alchemy(?:\/|$)/, /^@alchemy\.run\//];

const rolldown = async () => {
  const resolved = createRequire(import.meta.resolve("@alchemy.run/cloudflare")).resolve("rolldown");
  return (await import(pathToFileURL(resolved).href)) as { readonly build: (options: object) => Promise<unknown> };
};

/** @throws {Error} */
export async function prebuild(entry: string): Promise<string> {
  const out = path.resolve(import.meta.dirname, "../.cache/worker", `${path.basename(entry, ".ts")}.js`);
  const { build } = await rolldown();
  await build({
    input: path.resolve(import.meta.dirname, entry),
    plugins: [vibeModules],
    external,
    platform: "neutral",
    resolve: { conditionNames: ["workerd", "worker", "import", "default"], mainFields: ["module", "main"] },
    output: { file: out, format: "esm" },
    write: true,
  });
  return out;
}
