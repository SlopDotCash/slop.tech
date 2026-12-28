// spec/checks/index.md, "Story: Check every change"; spec/checks/index.md, "Story: Stop paying for stale runs"
import { HELPER_BIN, sendS3, sha256Hex, type BundleStore, type RepoAt } from "@vc/kit";
import { trustSensitive, type Stage, type Trigger } from "../gen/checks.ts";

export type App =
  | { readonly kind: "files" }
  | { readonly kind: "package"; readonly scripts: ReadonlyArray<string> };

export interface Pin {
  readonly ref: string;
  readonly sha: string;
  readonly app: App;
  readonly imageDigest?: string;
  readonly sandbox?: string;
  readonly operation?: string;
  readonly person?: string;
}

export interface StageReceipt {
  readonly entry: string;
  readonly body: string;
  readonly sha256: string;
}

export interface KeptStage {
  readonly sha256: string;
  readonly digest: number;
  readonly bytes: number;
}

export interface StageExecution {
  readonly passed: boolean;
  readonly exitCode?: number;
  readonly seconds: number;
  readonly output: string;
  readonly stdout?: string;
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

const install = `{ ${installScript}; } && mkdir -p node_modules && rm -f node_modules/.slop-generated && touch node_modules/.slop-installed`;
const installedFirst = `{ [ -f node_modules/.slop-installed ] || { ${install}; }; }`;
const generate = "pnpm run generate && touch node_modules/.slop-generated";
const besideAppApi = `PATH="${HELPER_BIN}:$PATH" vc-box app-api --`;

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
  if (stage === "Restore") return install;
  const script = stageScripts[stage];
  if (stage === "Generate") return app.scripts.includes(script) ? `${installedFirst} && ${generate}` : undefined;
  const prepared = app.scripts.includes("generate")
    ? `${installedFirst} && { [ -f node_modules/.slop-generated ] || { ${generate}; }; }`
    : installedFirst;
  if (!app.scripts.includes(script)) return stage === "Preview" ? prepared : undefined;
  const run = `pnpm run ${script}`;
  return `${prepared} && ${stage === "Tests" || stage === "Exploration" ? `${besideAppApi} ${run}` : run}`;
}

/** @throws {never} */
export async function stageReceipt(repo: RepoAt, sha: string, stage: Stage, command: string, image: string, trigger: Trigger): Promise<StageReceipt> {
  const scope = trustSensitive(stage) ? trigger === "Merge" ? "trusted" : "branch" : "shared";
  const version = stage === "Proofs" || stage === "Tests" ? 2 : 1;
  const inputs = await sha256Hex(JSON.stringify([repo.org, repo.project, sha, stage, command, image, scope, ...(version === 2 ? [version] : [])]));
  const entry = `checks/${encodeURIComponent(repo.org)}/${encodeURIComponent(repo.project)}/${sha}/${stage.toLowerCase()}-${inputs.slice(0, 16)}${scope === "trusted" ? ".trusted" : ""}.json`;
  const body = JSON.stringify({ version, inputs, scope, passed: true, exitCode: 0 });
  return { entry, body, sha256: await sha256Hex(body) };
}

/** @throws {never} */
export function buildsTheApp(stage: Stage, trigger: Trigger): boolean {
  return stage === "Preview" && trigger === "Merge";
}

const bundleLimit = 25 * 1024 * 1024;
const batchLimit = 3 * 1024 * 1024;

export const mostBatches = 2 * Math.ceil(bundleLimit / batchLimit) + 1;

export const stageSeconds = 540;

export const builtCheck = [
  "if [ -f package.json ]; then",
  "  site=$(node -e 'const p = require(\"./package.json\"); process.stdout.write(String((p.slop && p.slop.dist) || \"dist\"))') || exit 1",
  "  case \"$site\" in /*|*..*) echo \"package.json names $site as the built app, outside the app\" >&2; exit 4;; esac",
  "  [ -d \"$site\" ] || { echo \"the build wrote no $site folder: with a package.json the app served is what its build script writes there\" >&2; exit 4; }",
  "  here=$(pwd -P) && cd \"$site\" || exit 4",
  "  case \"$(pwd -P)\" in \"$here\"/*) ;; *) exit 4;; esac",
  "fi",
].join("\n");

export type Folder = "site" | "code";

const into: Readonly<Record<Folder, string>> = {
  site: ["cd app || exit 1", builtCheck].join("\n"),
  code: "cd code || exit 1",
};

export const folderSaid: Readonly<Record<Folder, string>> = { site: "the built app", code: "the app's code" };

export const codeScript = [
  'rm -rf code && mkdir code || exit 1',
  'export GIT_INDEX_FILE="$PWD/app/.git/slop-source-index"',
  'git -C app --no-replace-objects read-tree "$SHA" && git -C app --no-replace-objects checkout-index --all --prefix=../code/ && rm "$GIT_INDEX_FILE"',
].join("\n");

const findFiles = [
  "find . -name .git -prune -o -name node_modules -prune -o -type f",
  ...[".env", ".env.*", ".npmrc", ".netrc", ".pypirc", ".git-credentials", "credentials.json", "*service-account*.json", "*.pem", "*.key", "*.p12", "*.p8", "*.pfx", "*.jks", "*.keystore", "*.mobileprovision", "id_rsa", "id_ed25519"].map((pattern) => `! -iname '${pattern}'`),
  "-print",
].join(" ");

const siteFiles = [
  `paths=$(${findFiles}) || exit 4`,
  '[ -n "$paths" ] || exit 0',
  "paths=$(printf '%s\\n' \"$paths\" | LC_ALL=C sort) || exit 4",
  "printf '%s\\n' \"$paths\"",
].join("\n");

/** @throws {never} */
export function listScript(folder: Folder): string {
  return [
    into[folder],
    `${siteFiles} | while IFS= read -r file; do`,
    'case "$file" in ./*) ;; *) exit 4;; esac',
    '[ -f "$file" ] && [ ! -L "$file" ] || exit 4',
    '  size=$(wc -c < "$file") || exit 4',
    "  printf '%s\\t%s\\n' \"$size\" \"${file#./}\"",
    "done",
  ].join("\n");
}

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
  return !/[\\:\t\r\n]/.test(path) && path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}

/** @throws {never} */
export function listed(listing: string, folder: Folder): Listed {
  const files: Array<SiteFile> = [];
  for (const line of listing.split("\n")) {
    if (line === "") continue;
    const tab = line.indexOf("\t");
    const size = Number(line.slice(0, tab));
    const path = line.slice(tab + 1);
    if (tab <= 0 || !Number.isInteger(size) || size < 0 || !safePath(path)) return { kind: "refused", why: `${folderSaid[folder]} lists a file it cannot keep: ${line.slice(0, 200)}` };
    files.push({ path, size });
  }
  const total = files.reduce((sum, file) => sum + file.size, 0);
  if (files.length === 0) return { kind: "refused", why: `${folderSaid[folder]} contains no files` };
  return total > bundleLimit ? { kind: "refused", why: `${folderSaid[folder]} is ${Math.ceil(total / 1024 / 1024)} MiB, more than 25 MiB` } : { kind: "files", files };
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
export function packScript(folder: Folder, batch: Batch): string {
  return [
    into[folder],
    `${siteFiles} | sed -n '${String(batch.from)},${String(batch.to)}p' | while IFS= read -r file; do`,
    'case "$file" in ./*) ;; *) exit 4;; esac',
    '[ -f "$file" ] && [ ! -L "$file" ] || exit 4',
    '  encoded=$(base64 < "$file") || exit 4',
    "  printf '%s\\t' \"${file#./}\"",
    "  printf '%s' \"$encoded\" | tr -d '\\n' || exit 4",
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
    const entry = batch[files.length];
    if (tab <= 0 || entry?.path !== path || base64.length !== 4 * Math.ceil(entry.size / 3)) return undefined;
    const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
    if (base64.length / 4 * 3 - padding !== entry.size || !/^[A-Za-z0-9+/]*={0,2}$/.test(base64)) return undefined;
    files.push({ path, base64 });
  }
  return files.length === batch.length ? files : undefined;
}

async function matchingBody(stream: ReadableStream<Uint8Array>, receipt: StageReceipt): Promise<boolean> {
  const reader = stream.getReader();
  const bytes = new Uint8Array(receipt.body.length);
  let offset = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) return offset === bytes.length && await sha256Hex(bytes) === receipt.sha256;
    if (offset + chunk.value.byteLength > bytes.length) {
      await reader.cancel();
      return false;
    }
    bytes.set(chunk.value, offset);
    offset += chunk.value.byteLength;
  }
}

export async function lookupStage(store: BundleStore, receipt: StageReceipt): Promise<boolean> {
  const object = "storage" in store
    ? await store.storage.get(receipt.entry)
    : await sendS3(store, "GET", `${store.bucket}/${receipt.entry}`);
  if (object === null) return false;
  if ("status" in object && object.status !== 200) {
    await object.body?.cancel();
    if (object.status === 404) return false;
    throw new Error(`the stage cache refused a lookup (${object.status})`);
  }
  if ("body" in object && object.body instanceof ReadableStream) return matchingBody(object.body, receipt);
  if ("size" in object && object.size !== receipt.body.length) return false;
  const bytes = await object.arrayBuffer();
  return bytes.byteLength === receipt.body.length && await sha256Hex(new Uint8Array(bytes)) === receipt.sha256;
}

/** @throws {Error} */
export async function keepStage(store: BundleStore, receipt: StageReceipt): Promise<KeptStage> {
  const { entry, body } = receipt;
  if ("storage" in store) {
    await store.storage.put(entry, body);
  } else {
    const response = await sendS3(store, "PUT", `${store.bucket}/${entry}`, body, { "content-type": "application/json" });
    if (!response.ok) throw new Error(`the stage cache refused a write (${response.status})`);
  }
  if (!(await lookupStage(store, receipt))) throw new Error("the stage cache did not retain the accepted receipt");
  return { sha256: receipt.sha256, digest: Number.parseInt(receipt.sha256.slice(0, 12), 16), bytes: body.length };
}
