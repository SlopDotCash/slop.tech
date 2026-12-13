import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { defineCommand, type CliContext, type CommandResult } from "../runner.ts";

const ON_BOAT = `
import { readFileSync } from "node:fs"
import { Effect } from "effect"
import { HELPER_BIN, dropOneOff, imageOf, makeOneOff, readied, runIn, saveImage, writeInto } from "./src/index.ts"
const job = JSON.parse(readFileSync(process.argv[1], "utf8"))
const boat = { url: process.env.BOAT_API_URL, apiKey: process.env.BOAT_API_KEY }
const probeHelper = 'export PATH="' + HELPER_BIN + ':$PATH"; command -v vc-box && node --check "$HOME/.local/share/slop-box/dist/vc-box.mjs" && vc-box'
const probeAppApi = "export PATH=\\"" + HELPER_BIN + ":$PATH\\"; vc-box app-api -- node -e 'fetch(process.env.SLOP_API + \\"/_slop/me\\").then((r) => r.json()).then((me) => process.exit(me.user === null && me.maker === false ? 0 : 1), () => process.exit(1))'"
const helperIn = async (sandbox) => {
  const ran = await runIn(boat, sandbox, { command: probeHelper, env: {}, reaches: [], timeoutSeconds: 30 })
  if (ran.exitCode !== 2 || !ran.output.includes("usage: vc-box task")) return { found: false, exitCode: ran.exitCode ?? null, output: ran.output.slice(0, 2000) }
  const served = await runIn(boat, sandbox, { command: probeAppApi, env: {}, reaches: [], timeoutSeconds: 60 })
  return { found: served.exitCode === 0, exitCode: served.exitCode ?? null, output: (served.exitCode === 0 ? ran.output : "vc-box app-api did not answer /_slop/me: " + served.output).slice(0, 2000) }
}
const ready = async (sandbox) => {
  const state = await Effect.runPromise(Effect.result(readied(boat, sandbox)))
  return state._tag === "Success" && state.success === "ready"
}
const savedWithin = async (tries) => {
  for (let tried = 0; tried < tries; tried++) {
    const status = await imageOf(boat, job.image)
    if (status !== "saving") return status
    await Effect.runPromise(Effect.sleep("2 seconds"))
  }
  return "saving"
}
const machine = async (name, from, labels, work) => {
  const sandbox = await makeOneOff(boat, { name, ...(from ? { from } : {}), labels, ttlSeconds: 1800 })
  try {
    return (await ready(sandbox)) ? await work(sandbox) : { ready: false, failed: "the machine never became ready" }
  } finally {
    await dropOneOff(boat, sandbox)
  }
}
const probe = () => machine("vc-box-probe", job.image, { role: "probe" }, async (sandbox) => ({ ready: true, ...(await helperIn(sandbox)) }))
const publish = async () => {
  const prior = await savedWithin(300)
  if (prior === "ready") return { reused: true }
  if (prior === "saving") return { failed: "Boat is still saving the image" }
  return machine(job.image + "-build", undefined, { role: "image" }, async (sandbox) => {
    for (const file of job.files) await writeInto(boat, sandbox, file)
    const installed = await runIn(boat, sandbox, { command: job.script, env: {}, reaches: [], timeoutSeconds: 120 })
    if (installed.exitCode !== 0) return { failed: "the image script failed: " + installed.output.slice(0, 2000) }
    const helper = await helperIn(sandbox)
    if (!helper.found) return { failed: "vc-box is not on the build machine's PATH: " + (helper.output || "no output") }
    await saveImage(boat, sandbox, job.image)
    const status = await savedWithin(300)
    return status === "ready" ? { reused: false } : { failed: "Boat left the image " + status }
  })
}
try {
  process.stdout.write(JSON.stringify(job.action === "probe" ? await probe() : await publish()) + "\\n")
} catch (error) {
  process.stdout.write(JSON.stringify({ failed: error instanceof Error ? error.message : String(error) }) + "\\n")
}
`;

interface BoatTarget {
  readonly url: string;
  readonly key: string;
}

interface OnBoat {
  readonly failed?: string;
  readonly reused?: boolean;
  readonly ready?: boolean;
  readonly found?: boolean;
  readonly exitCode?: number | null;
  readonly output?: string;
}

interface ImageFile {
  readonly path: string;
  readonly base64: string;
}

type BoatJob =
  | { readonly action: "probe"; readonly image: string }
  | { readonly action: "publish"; readonly image: string; readonly files: ReadonlyArray<ImageFile>; readonly script: string };

function ran(command: string, args: ReadonlyArray<string>, cwd: string, boat?: BoatTarget): Promise<{ readonly code: number | null; readonly out: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: boat === undefined ? process.env : { ...process.env, BOAT_API_URL: boat.url, BOAT_API_KEY: boat.key }, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => { out += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => { if (boat === undefined) out += chunk; });
    child.once("error", (error) => resolve({ code: null, out: `${out}${error.message}` }));
    child.once("close", (code) => resolve({ code, out }));
  });
}

async function onBoat(ctx: CliContext, boat: BoatTarget, job: BoatJob): Promise<OnBoat> {
  const dir = await mkdtemp(path.join(os.tmpdir(), "slop-box-job-"));
  try {
    const jobFile = path.join(dir, "job.json");
    await writeFile(jobFile, JSON.stringify(job));
    const { code, out } = await ran(process.execPath, ["--import", "vibelang/register", "--input-type=module", "--eval", ON_BOAT, jobFile], path.join(ctx.rootDir, "packages/kit"), boat);
    if (code !== 0) return { failed: "the Boat command did not complete" };
    const line = out.trim().split("\n").pop() ?? "";
    try {
      const result = JSON.parse(line) as OnBoat;
      if (job.action === "publish" && result.failed === undefined && typeof result.reused !== "boolean") return { failed: "Boat did not confirm the image" };
      return result;
    } catch {
      return { failed: "Boat did not return a valid result" };
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function boatFrom(flags: { readonly url: string | undefined; readonly key: string | undefined }): BoatTarget | string {
  const url = (flags.url ?? process.env.BOAT_API_URL ?? "").trim().replace(/\/+$/, "");
  const key = (flags.key ?? process.env.BOAT_API_KEY ?? "").trim();
  if (url === "") return "no Boat address: set BOAT_API_URL or pass --url";
  if (key === "") return "no Boat key: set BOAT_API_KEY or pass --key";
  return { url, key };
}

async function builtImage(ctx: CliContext): Promise<{ readonly image: string; readonly files: ReadonlyArray<ImageFile>; readonly script: string; readonly bytes: number } | string> {
  const box = path.join(ctx.rootDir, "apps/box");
  const outDir = await mkdtemp(path.join(os.tmpdir(), "slop-box-build-"));
  try {
    const vite = await ran(process.execPath, [path.join(box, "node_modules/vite/bin/vite.js"), "build", "--config", path.join(box, "vite.config.ts"), "--outDir", outDir], box);
    if (vite.code !== 0) return `vc-box did not build:\n${vite.out.trim().slice(-2000)}`;
    const [launcher, bundle, script] = await Promise.all([
      readFile(path.join(box, "bin/vc-box")),
      readFile(path.join(outDir, "vc-box.mjs")),
      readFile(path.join(box, "image.sh"), "utf8"),
    ]);
    const image = `slop-box-${createHash("sha256").update(launcher).update(bundle).update(script).digest("hex").slice(0, 12)}`;
    const files = [
      { path: "vc-box", base64: launcher.toString("base64") },
      { path: "vc-box.mjs", base64: bundle.toString("base64") },
    ];
    return { image, files, script, bytes: launcher.length + bundle.length };
  } finally {
    await rm(outDir, { recursive: true, force: true });
  }
}

async function publishImage(ctx: CliContext, boat: BoatTarget): Promise<CommandResult> {
  const built = await builtImage(ctx);
  if (typeof built === "string") return { ok: false, message: built, exitCode: 1 };
  const result = await onBoat(ctx, boat, { action: "publish", image: built.image, files: built.files, script: built.script });
  const data = { url: boat.url, image: built.image, bytes: built.bytes, reused: result.reused === true, ...(result.failed === undefined ? {} : { failed: result.failed }) };
  if (result.failed !== undefined) return { ok: false, message: `Boat at ${boat.url} holds no image ${built.image}: ${result.failed}`, exitCode: 1, data };
  return {
    ok: true,
    data,
    lines: [
      boat.url,
      `  image   ${built.image} ${data.reused ? "(already published)" : "published"}, ${built.bytes} bytes of vc-box`,
      `  next    set BOAT_TASK_IMAGE=${built.image} on control`,
    ],
  };
}

async function probeImage(ctx: CliContext, boat: BoatTarget, image: string): Promise<CommandResult> {
  const built = await builtImage(ctx);
  if (typeof built === "string") return { ok: false, message: built, exitCode: 1 };
  if (built.image !== image) {
    const message = `${image} is not the image this checkout builds (${built.image}): run pnpm cli box image and set BOAT_TASK_IMAGE=${built.image} on control before deploying it`;
    return { ok: false, message, exitCode: 1, data: { url: boat.url, image, current: false, expected: built.image, found: false } };
  }
  const result = await onBoat(ctx, boat, { action: "probe", image });
  const found = result.found === true;
  const lines = [
    boat.url,
    `  machine  ${result.ready === true ? `ready from ${image}` : `not made from ${image}${result.failed === undefined ? "" : `: ${result.failed}`}`}`,
    `  vc-box   ${found ? "on the PATH of a new task machine, its app-api answering /_slop" : `missing: ${(result.output ?? "").slice(0, 200) || "no output"}`}`,
  ];
  const data = { url: boat.url, image, current: true, ...result, found };
  return found ? { ok: true, data, lines } : { ok: false, message: lines.join("\n"), exitCode: 1, data };
}

function controlConfig(): Readonly<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(process.env.SLOP_CONTROL_CONFIG ?? "{}");
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function configured(config: Readonly<Record<string, unknown>>, name: string): string {
  const value = process.env[name] ?? config[name];
  return typeof value === "string" ? value.trim() : "";
}

export async function imageRefusingDeploy(ctx: CliContext): Promise<CommandResult | undefined> {
  const config = controlConfig();
  const key = configured(config, "BOAT_API_KEY");
  if (key === "") return undefined;
  const image = configured(config, "BOAT_TASK_IMAGE");
  if (image === "") return { ok: false, message: "refusing to deploy: Boat is wired but no BOAT_TASK_IMAGE is named; run pnpm cli box image and set it in SLOP_CONTROL_CONFIG", exitCode: 1 };
  const url = (process.env.BOAT_API_URL ?? "https://boat.dev/api/v1").trim().replace(/\/+$/, "");
  const probed = await probeImage(ctx, { url, key }, image);
  return probed.ok ? undefined : { ...probed, message: `refusing to deploy: ${probed.message}` };
}

const usage = "pnpm cli box image|probe [--url <boat base>] [--key <key>] [--image <name>] [--json]";

export const boxCommand = defineCommand({
  name: "box",
  summary: "Build and publish the helper image that task machines start from, or probe that BOAT_TASK_IMAGE is the image this checkout builds and a new task machine has vc-box on its PATH with its app-api answering /_slop",
  usage,
  flags: {
    url: { kind: "string", short: "u", description: "Boat API base URL (defaults to BOAT_API_URL)" },
    key: { kind: "string", short: "k", description: "Boat API key (defaults to BOAT_API_KEY)" },
    image: { kind: "string", short: "i", description: "Image a probe makes its machine from (defaults to BOAT_TASK_IMAGE)" },
  },
  run: async ({ flags, positionals }, ctx) => {
    const [action] = positionals;
    if (action !== "probe" && action !== "image") return { ok: false, message: `Usage: ${usage}`, exitCode: 2 };
    const boat = boatFrom(flags);
    if (typeof boat === "string") {
      return action === "probe" ? { ok: true, data: { skipped: boat }, lines: [`skipped: ${boat}`] } : { ok: false, message: boat, exitCode: 2 };
    }
    if (action === "image") return publishImage(ctx, boat);
    const image = (flags.image ?? process.env.BOAT_TASK_IMAGE ?? "").trim();
    if (image === "") return { ok: false, message: "no task image: set BOAT_TASK_IMAGE or pass --image", exitCode: 2, data: { url: boat.url } };
    return probeImage(ctx, boat, image);
  },
});
