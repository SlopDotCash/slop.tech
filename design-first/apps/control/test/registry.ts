import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = path.resolve(import.meta.dirname, "../../..");

export interface GeneratedTool { readonly fullName: string; readonly surfaces: ReadonlyArray<string> }

export interface GeneratedWire { readonly name: string; readonly side: "Emit" | "Accept" }

export interface Generated {
  readonly areas: ReadonlyArray<string>;
  readonly machines: ReadonlyArray<string>;
  readonly tools: ReadonlyArray<GeneratedTool>;
  readonly wires: ReadonlyArray<GeneratedWire>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isStrings = (value: unknown): value is ReadonlyArray<string> => Array.isArray(value) && value.every((entry) => typeof entry === "string");

function instancesOf(exports: Record<string, unknown>, kind: "Tool" | "Wire"): ReadonlyArray<unknown> {
  const listed = isRecord(exports.instances) ? exports.instances[kind] : undefined;
  return Array.isArray(listed) ? listed : [];
}

function toolOf(instance: unknown): GeneratedTool {
  if (isRecord(instance) && typeof instance.fullName === "string" && isStrings(instance.surfaces)) return { fullName: instance.fullName, surfaces: instance.surfaces };
  throw new Error(`not a generated Tool instance: ${JSON.stringify(instance)}`);
}

function wireOf(instance: unknown): GeneratedWire {
  if (isRecord(instance) && typeof instance.name === "string" && (instance.side === "Emit" || instance.side === "Accept")) return { name: instance.name, side: instance.side };
  throw new Error(`not a generated Wire instance: ${JSON.stringify(instance)}`);
}

/** @throws {never} */
export async function generated(): Promise<Generated> {
  const areas = readdirSync(path.join(root, "packages")).filter((name) => existsSync(path.join(root, "spec", name))).sort();
  const files = areas.flatMap((area) =>
    readdirSync(path.join(root, "packages", area, "gen"))
      .filter((file) => new RegExp(`^${area}(?:__\\w+)?\\.ts$`).test(file))
      .map((file) => ({ module: file.slice(0, -".ts".length), url: pathToFileURL(path.join(root, "packages", area, "gen", file)).href })),
  );
  const modules = await Promise.all(files.map(async ({ module, url }) => {
    const exports: unknown = await import(url);
    if (!isRecord(exports)) throw new Error(`${url} exports nothing`);
    return { module, exports };
  }));
  return {
    areas,
    machines: modules.filter(({ exports }) => exports.initial !== undefined).map(({ module }) => module).sort(),
    tools: modules.flatMap(({ exports }) => instancesOf(exports, "Tool").map(toolOf)),
    wires: modules.flatMap(({ exports }) => instancesOf(exports, "Wire").map(wireOf)),
  };
}

/** @throws {never} */
export function listedNames(tools: ReadonlyArray<GeneratedTool>): ReadonlyArray<string> {
  return tools.filter((tool) => tool.surfaces.includes("Web") || tool.surfaces.includes("Run")).map((tool) => tool.fullName).sort();
}
