// spec/checks/index.md, "Story: Check every change"; spec/checks/index.md, "Story: Stop paying for stale runs"
import type { BundleStore, RepoAt } from "@vc/kit";
import type { Stage, Trigger } from "../gen/checks.ts";

export type App =
  | { readonly kind: "files" }
  | { readonly kind: "package"; readonly scripts: ReadonlyArray<string> };

export interface Pin {
  readonly ref: string;
  readonly sha: string;
  readonly app: App;
  readonly sandbox?: string;
}

export interface CacheProbe {
  readonly hit: boolean;
  readonly trusted: boolean;
}

export interface KeptStage {
  readonly digest: number;
  readonly bytes: number;
}

export interface StageExecution {
  readonly passed: boolean;
  readonly exitCode?: number;
  readonly seconds: number;
  readonly output: string;
}

export const orderedStages: readonly Stage[] = [
  "Restore",
  "Generate",
  "Model",
  "Simulate",
  "Replay",
  "Types",
  "Proofs",
  "Tests",
  "Exploration",
  "Preview",
];

export const stageDisplayNames: Readonly<Record<Stage, string>> = {
  Restore: "Set up",
  Generate: "Generate",
  Model: "Model",
  Simulate: "Simulate",
  Replay: "Replay",
  Types: "Types",
  Proofs: "Proofs",
  Tests: "Tests",
  Exploration: "Click-through",
  Preview: "Deploy preview",
};

export const stageScripts: Readonly<Record<Exclude<Stage, "Restore">, string>> = {
  Generate: "generate",
  Model: "model",
  Simulate: "simulate",
  Replay: "replay",
  Types: "typecheck",
  Proofs: "proofs",
  Tests: "test",
  Exploration: "explore",
  Preview: "build",
};

export const installScript = "if [ -f pnpm-lock.yaml ]; then pnpm install --frozen-lockfile --prefer-offline; else pnpm install --prefer-offline; fi";

const installedFirst = `{ [ -d node_modules ] || { ${installScript}; }; }`;

/** @throws {never} */
export function appOf(packageJson: string | undefined): App {
  if (packageJson === undefined) return { kind: "files" };
  const parsed: unknown = (() => {
    try {
      return JSON.parse(packageJson) as unknown;
    } catch {
      return undefined;
    }
  })();
  const scripts = typeof parsed === "object" && parsed !== null && "scripts" in parsed ? parsed.scripts : undefined;
  const declared = typeof scripts === "object" && scripts !== null
    ? Object.entries(scripts).flatMap(([name, body]) => (typeof body === "string" && body.trim() !== "" ? [name] : []))
    : [];
  return { kind: "package", scripts: declared };
}

/** @throws {never} */
export function stageCommand(stage: Stage, app: App): string | undefined {
  if (app.kind === "files") return stage === "Preview" ? "true" : undefined;
  if (stage === "Restore") return installScript;
  const script = stageScripts[stage];
  if (!app.scripts.includes(script)) return stage === "Preview" ? installedFirst : undefined;
  return `${installedFirst} && pnpm run ${script}`;
}

export const appCheckScript = [
  "[ -f package.json ] || { echo 'No package.json: the files are served as they are, and nothing else is checked.'; exit 0; }",
  `{ ${installScript}; } || exit $?`,
  ...orderedStages.flatMap((stage) => {
    if (stage === "Restore") return [];
    const script = stageScripts[stage];
    return [`if node -e 'process.exit(((require("./package.json").scripts || {})[process.argv[1]] || "").trim() ? 0 : 1)' ${script}; then pnpm run ${script} || exit $?; else echo 'not declared, skipped: ${script}'; fi`];
  }),
].join("\n");

async function sha256(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
}

/** @throws {never} */
export async function stageEntry(repo: RepoAt, sha: string, stage: Stage, command: string): Promise<string> {
  const ran = [...(await sha256(command)).slice(0, 8)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `checks/${encodeURIComponent(repo.org)}/${encodeURIComponent(repo.project)}/${sha}/${stage.toLowerCase()}-${ran}.json`;
}

/** @throws {never} */
export function buildsTheApp(stage: Stage, trigger: Trigger): boolean {
  return stage === "Preview" && trigger === "Merge";
}

const bundleLimit = 25 * 1024 * 1024;
const batchLimit = 3 * 1024 * 1024;

export const mostBatches = 2 * Math.ceil(bundleLimit / batchLimit) + 1;

const intoSite = [
  "cd app || exit 1",
  "if [ -f package.json ]; then",
  "  site=$(node -e 'const p = require(\"./package.json\"); process.stdout.write(String((p.slop && p.slop.dist) || \"dist\"))') || exit 1",
  "  case \"$site\" in /*|*..*) echo \"package.json names $site as the built app, outside the app\" >&2; exit 4;; esac",
  "  cd \"$site\" || { echo \"the build wrote no $site folder\" >&2; exit 4; }",
  "fi",
].join("\n");

const siteFiles = "find . -path ./.git -prune -o -path ./node_modules -prune -o -type f -print | LC_ALL=C sort";

export const listScript = [
  intoSite,
  `${siteFiles} | while IFS= read -r file; do`,
  "  printf '%s\\t%s\\n' \"$(wc -c < \"$file\" | tr -d ' ')\" \"${file#./}\"",
  "done",
].join("\n");

export interface SiteFile {
  readonly path: string;
  readonly size: number;
}

export interface Batch {
  readonly from: number;
  readonly to: number;
}

export type Listed =
  | { readonly kind: "files"; readonly files: ReadonlyArray<SiteFile> }
  | { readonly kind: "refused"; readonly why: string };

function safePath(path: string): boolean {
  return path !== "" && !path.startsWith("/") && !path.split("/").includes("..");
}

/** @throws {never} */
export function listed(listing: string): Listed {
  const files: Array<SiteFile> = [];
  for (const line of listing.split("\n")) {
    if (line === "") continue;
    const tab = line.indexOf("\t");
    const size = Number(line.slice(0, tab));
    const path = line.slice(tab + 1);
    if (tab <= 0 || !Number.isInteger(size) || size < 0 || !safePath(path)) return { kind: "refused", why: `the built app lists a file it cannot serve: ${line.slice(0, 200)}` };
    files.push({ path, size });
  }
  const total = files.reduce((sum, file) => sum + file.size, 0);
  return total > bundleLimit ? { kind: "refused", why: `the built app is ${Math.ceil(total / 1024 / 1024)} MiB, more than 25 MiB` } : { kind: "files", files };
}

/** @throws {never} */
export function batchesOf(files: ReadonlyArray<SiteFile>): ReadonlyArray<Batch> {
  const batches: Array<Batch> = [];
  let from = 1;
  let size = 0;
  files.forEach((file, index) => {
    const line = index + 1;
    if (line > from && size + file.size > batchLimit) {
      batches.push({ from, to: line - 1 });
      from = line;
      size = 0;
    }
    size += file.size;
  });
  if (files.length >= from) batches.push({ from, to: files.length });
  return batches;
}

/** @throws {never} */
export function packScript(batch: Batch): string {
  return [
    intoSite,
    `${siteFiles} | sed -n '${String(batch.from)},${String(batch.to)}p' | while IFS= read -r file; do`,
    "  printf '%s\\t' \"${file#./}\"",
    "  base64 < \"$file\" | tr -d '\\n'",
    "  printf '\\n'",
    "done",
  ].join("\n");
}

/** @throws {never} */
export function unpacked(packed: string, batch: ReadonlyArray<SiteFile>): ReadonlyArray<{ readonly path: string; readonly base64: string }> | undefined {
  const files: Array<{ readonly path: string; readonly base64: string }> = [];
  for (const line of packed.split("\n")) {
    if (line === "") continue;
    const tab = line.indexOf("\t");
    const path = line.slice(0, tab);
    const base64 = line.slice(tab + 1);
    if (tab <= 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return undefined;
    files.push({ path, base64 });
  }
  return files.length === batch.length && files.every((file, index) => file.path === batch[index]?.path) ? files : undefined;
}

function headersOf(store: BundleStore, extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return {
    ...(store.token === "" ? {} : { authorization: `Bearer ${store.token}` }),
    ...(store.namespace === undefined ? {} : { "x-vibestack-namespace": store.namespace }),
    ...extra,
  };
}

/** @throws {Error} */
export async function lookupStage(store: BundleStore, entry: string): Promise<CacheProbe> {
  const response = await fetch(`${store.bucket}/${entry}`, { method: "HEAD", headers: headersOf(store) });
  if (response.status === 404) return { hit: false, trusted: false };
  if (!response.ok) throw new Error(`the stage cache refused a lookup (${response.status})`);
  return { hit: response.headers.get("x-amz-meta-passed") === "true", trusted: response.headers.get("x-amz-meta-trusted") === "true" };
}

/** @throws {Error} */
export async function keepStage(store: BundleStore, entry: string, trusted: boolean, body: string): Promise<KeptStage> {
  const response = await fetch(`${store.bucket}/${entry}`, {
    method: "PUT",
    headers: headersOf(store, { "content-type": "application/json", "x-amz-meta-trusted": String(trusted), "x-amz-meta-passed": "true" }),
    body,
  });
  if (!response.ok) throw new Error(`the stage cache refused a write (${response.status})`);
  const hashed = await sha256(body);
  return { digest: hashed.slice(0, 6).reduce((sum, byte) => sum * 256 + byte, 0), bytes: new TextEncoder().encode(body).byteLength };
}
