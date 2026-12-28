import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { Option, Schema } from "effect";
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { type DeploymentReceipt, resolveStage, type StageTarget, verifyDeploymentEndpoints } from "vibestack/alchemy";
import guestBuilds from "../../fixtures/guest/pack.json" with { type: "json" };
import type { CliContext, CommandResult } from "../runner.ts";
import { findBin } from "../workspace.ts";

interface DeployFlags {
  readonly stage: string | undefined;
  readonly "check-connections": string | undefined;
  readonly "dry-run": boolean;
  readonly verify: boolean;
  readonly destroy: boolean;
  readonly url: string | undefined;
  readonly dist: string | undefined;
}

interface DeploySummary {
  readonly action: "plan" | "deploy" | "destroy" | "verify";
  readonly stage: StageTarget["stage"];
  readonly stageKind: StageTarget["kind"];
  readonly config: string;
  readonly exitCode: number;
  readonly url?: string;
  readonly receipt?: DeploymentReceipt;
}

function extractDeployedUrl(output: string): string | undefined {
  return /^  url: '(https?:\/\/[^'\s]+)',?$/m.exec(stripVTControlCharacters(output))?.[1];
}

function studioShell(page: string) {
  const end = page.indexOf("</body>");
  if (end <= 0) return;
  const shell = page.slice(0, end).replace(/<script\b[^>]*\ssrc="https:\/\/static\.cloudflareinsights\.com\/beacon\.min\.js(?:\/[^"]*)?"[^>]*><\/script>\s*$/, "");
  if (/<div\b[^>]*\sid="root"/.test(shell) && /<script\b[^>]*\ssrc="\/assets\/[^"]+\.js"/.test(shell)) return shell;
}

function builtShells(dist: string) {
  return new Map(["/", ...Object.keys(guestBuilds).map((project) => `/examples/${project}`)].map((page) => {
    const shell = studioShell(fs.readFileSync(path.join(dist, page === "/" ? "index.html" : `${page}.html`), "utf8"));
    if (!shell) throw new Error(`Invalid Studio shell for ${page} in the web build.`);
    return [page, shell] as const;
  }));
}

function application(page: string) {
  return page.replace(/\s*<(?:title>[^<]*<\/title|meta\b[^>]*|link rel="canonical"[^>]*)>/g, "");
}

const GuestManifest = Schema.fromJsonString(Schema.Record(Schema.String, Schema.String));

function guestPacks(dist?: string) {
  const packs = new Map<string, { page: string; size: number; digest: string }>();
  if (!dist) return packs;
  const root = path.join(dist, "guest");
  const manifest = path.join(root, "manifest.json");
  const present = fs.lstatSync(root, { throwIfNoEntry: false })?.isDirectory() && fs.lstatSync(manifest, { throwIfNoEntry: false })?.isFile();
  const decoded = Schema.decodeUnknownOption(GuestManifest)(present ? fs.readFileSync(manifest, "utf8") : "");
  if (Option.isNone(decoded)) throw new Error("Missing or invalid guest/manifest.json in the web build.");
  for (const [project, build] of Object.entries(guestBuilds)) {
    if (!fs.lstatSync(path.join(root, project), { throwIfNoEntry: false })?.isDirectory()) {
      throw new Error(`Missing or invalid guest/${project} in the web build.`);
    }
    for (const kind of ["workspace", ...Object.keys(build.clients)]) {
      const key = `${project}/${kind}.pack`;
      const file = path.join(root, key);
      const digest = decoded.value[key];
      const stat = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!stat?.isFile() || !stat.size || stat.size > 25 * 1024 * 1024 || !digest || createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== digest) {
        throw new Error(`Missing or invalid guest/${key} in the web build.`);
      }
      packs.set(`/guest/${key}`, { page: `/examples/${project}`, size: stat.size, digest });
    }
  }
  if (Object.keys(decoded.value).length !== packs.size) throw new Error("Unexpected entry in guest/manifest.json in the web build.");
  return packs;
}

async function downloadDigest(response: Response, size?: number) {
  const reader = response.body?.getReader();
  if (!reader) return null;
  if (response.status !== 200) {
    await reader.cancel();
    return null;
  }
  const hash = createHash("sha256");
  let bytes = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) {
      if (size === undefined) return bytes > 0 ? "present" : null;
      return bytes === size ? hash.digest("hex") : null;
    }
    bytes += chunk.value.byteLength;
    if (bytes > (size ?? 16 * 1024 * 1024)) {
      await reader.cancel();
      return null;
    }
    if (size !== undefined) hash.update(chunk.value);
  }
}

interface BuiltDownload {
  readonly size: number;
  readonly digest: string;
  readonly type?: RegExp;
}

function downloadVerifier(retried = new Set<string>()) {
  return async (response: Response, expected?: BuiltDownload) => {
    const digest = await downloadDigest(response, expected?.size);
    if (expected && response.status === 200 && !retried.has(response.url) &&
      (digest !== expected.digest || (expected.type && !expected.type.test(response.headers.get("content-type") ?? "")))) {
      retried.add(response.url);
      throw new Error("Release download differs from the web build");
    }
    return new Response(digest, { status: response.status, headers: response.headers });
  };
}

async function verifyStudioAssets(url: string, shell: string, dist?: string) {
  const files = new Set<string>();
  for (const [tag, asset] of shell.matchAll(/<(?:script|link)\b[^>]*\s(?:src|href)="(\/assets\/[^"]+\.(?:js|css))"[^>]*>/gi)) {
    if (!/^\/assets\/[a-z0-9_.-]+\.(js|css)$/i.test(asset)) throw new Error("Invalid Studio asset path.");
    if (/^<script\b/i.test(tag) || /\srel="(?:modulepreload|stylesheet|preload)"/i.test(tag)) files.add(asset);
  }
  if (!files.size) throw new Error("No Studio assets in the homepage.");
  if (dist) {
    for (const file of fs.readdirSync(path.join(dist, "assets"), { withFileTypes: true })) {
      if (file.isFile() && /^[a-z0-9_.-]+\.(js|css)$/i.test(file.name)) files.add("/assets/" + file.name);
    }
  }
  const retried = new Set<string>();
  const verifyDownload = downloadVerifier(retried);
  const built = new Map<string, BuiltDownload>();
  const checks = [...files].map((file) => {
    const type = file.endsWith(".css") ? /^text\/css(?:;|$)/i : /^(application|text)\/javascript(?:;|$)/i;
    let digest = "present";
    if (dist) {
      const source = path.join(dist, file);
      if (!fs.lstatSync(source, { throwIfNoEntry: false })?.isFile()) throw new Error("Missing Studio asset " + file);
      const data = fs.readFileSync(source);
      if (!data.length) throw new Error("Empty Studio asset " + file);
      digest = createHash("sha256").update(data).digest("hex");
      built.set(file, { size: data.length, digest, type });
    }
    return { path: new URL(file, url).href, redirect: "manual" as const, expectedHeaders: { "content-type": type }, bodyIncludes: [digest] };
  });
  const results: Array<DeploymentReceipt["probes"][number]> = [];
  for (let i = 0; i < checks.length; i += 8) {
    const batch = await verifyDeploymentEndpoints(url, checks.slice(i, i + 8), {
      throwOnFailure: false,
      ...(dist ? { initialDelayMs: 3000, maxDelayMs: 3000 } : {}),
      fetch: async (input, init) => {
        const headers = new Headers(init?.headers);
        if (retried.has(input instanceof Request ? input.url : String(input))) headers.set("cache-control", "no-cache");
        const response = await fetch(input, { ...init, headers });
        return verifyDownload(response, built.get(new URL(response.url).pathname));
      },
    });
    results.push(...batch.probes);
    if (!batch.ok) break;
  }
  return results;
}

// spec/projects/index.md, "Story: Start a project from a prompt"
async function verifyRelease(url: string, dist?: string): Promise<DeploymentReceipt> {
  const revision = process.env.DEPLOY_SHA;
  if (revision !== undefined && !/^[a-f0-9]{40}$/.test(revision)) throw new Error("Deploy requires a full Git commit SHA.");
  const built = dist ? builtShells(dist) : undefined;
  const stale = "Studio page differs from the web build";
  const html = /^text\/html(?:;|$)/i;
  const document = { redirect: "manual", headers: { accept: "text/html" }, expectedHeaders: { "content-type": html } } as const;
  const pages = new Map<string, string>();
  const packs = guestPacks(dist);
  const verifyDownload = downloadVerifier();
  const receipt = await verifyDeploymentEndpoints(url, [
    { ...document, path: "/" },
    {
      path: "/api/v1/health",
      redirect: "manual",
      expectedHeaders: revision ? { "x-commit-sha": /^[a-f0-9]{40}$/ } : undefined,
      expectedCommitSha: revision,
      expectJson: (body) => typeof body === "object" && body !== null && "ok" in body && body.ok === true,
    },
    ...Object.keys(guestBuilds).map((project) => ({
      ...document, path: `/examples/${project}`,
    })),
    ...Array.from(packs, ([asset, pack]) => ({
      path: new URL(asset, url).href, redirect: "manual" as const, bodyIncludes: [pack.digest],
    })),
  ], {
    throwOnFailure: false,
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      const pack = packs.get(new URL(response.url).pathname);
      if (pack) return verifyDownload(response, pack);
      if (!response.ok || !html.test(response.headers.get("content-type") ?? "")) return response;
      const page = await response.text();
      const expected = built?.get(new URL(response.url).pathname);
      if (expected && response.status === 200 && !page.startsWith(expected) && studioShell(page)) {
        throw new Error(stale);
      }
      pages.set(response.url, page);
      return new Response(null, { status: response.status, headers: response.headers });
    },
  });
  const shell = built?.get("/") ?? studioShell(pages.get(receipt.probes[0].url) ?? "");
  const assets = receipt.probes.filter((probe) => packs.has(new URL(probe.url).pathname));
  const startup = shell && receipt.probes[0].ok ? await verifyStudioAssets(url, shell, dist) : [];
  const probes = receipt.probes.filter((probe) => !assets.includes(probe)).map((probe) => {
    const path = new URL(probe.url).pathname;
    if (!probe.ok) {
      if (probe.error === stale) return { ...probe, status: 200, error: `Invalid Studio shell at ${path}` };
      const reason = probe.status === 0 ? "No response"
        : probe.status !== 200 ? "Unexpected status"
        : probe.error?.includes('"x-commit-sha"') || probe.error?.startsWith("expected commit SHA ") ? "Release revision mismatch"
        : path === "/api/v1/health" ? "Invalid health response" : "Expected HTML";
      return { ...probe, error: `${reason} at ${path}` };
    }
    if (path === "/api/v1/health") return probe;
    const page = pages.get(probe.url);
    const expected = built?.get(path);
    const matches = page && shell && (expected ? page.startsWith(expected) : application(page).startsWith(application(shell)));
    if (!matches || !page.includes("</body>")) {
      const reason = !shell && path !== "/" ? "No valid homepage to compare" : "Invalid Studio shell";
      return { ...probe, ok: false, error: `${reason} at ${path}` };
    }
    const downloads = path === "/" ? startup : assets.filter((item) => packs.get(new URL(item.url).pathname)?.page === path);
    const failed = downloads.find((item) => !item.ok);
    if (failed) return { ...failed, url: probe.url, error: `Invalid download at ${new URL(failed.url).pathname}` };
    return {
      ...probe,
      attempts: Math.max(probe.attempts, ...downloads.map((item) => item.attempts)),
      durationMs: Math.max(probe.durationMs, ...downloads.map((item) => item.durationMs)),
    };
  });
  return { ...receipt, probes, ok: receipt.ok && probes.every((probe) => probe.ok) };
}

function verificationFailure(receipt: DeploymentReceipt, phase: "Verification" | "Post-deploy verification") {
  const failures = receipt.probes.filter((probe) => !probe.ok).map((probe) => {
    const status = probe.status ? `HTTP ${String(probe.status)}` : "no HTTP response";
    return `${probe.error} (${status}, ${String(probe.attempts)} attempt${probe.attempts === 1 ? "" : "s"})`;
  });
  return [`${phase} failed for ${new URL(receipt.baseUrl).origin}.`, ...failures].join("\n");
}

async function runAlchemy(
  bin: string,
  args: readonly string[],
  cwd: string,
  options: { readonly capture: boolean; readonly tee: boolean },
): Promise<{ readonly exitCode: number; readonly output: string; readonly error?: Error }> {
  return new Promise((resolve) => {
    const child = spawn(bin, [...args], {
      cwd,
      env: { ...process.env, ALCHEMY_FAST_DISTILLED: "1" },
      stdio: options.capture ? ["ignore", "pipe", "pipe"] : "inherit",
    });
    const chunks: string[] = [];
    if (options.capture) {
      child.stdout?.setEncoding("utf8");
      child.stderr?.setEncoding("utf8");
      child.stdout?.on("data", (chunk: string) => {
        chunks.push(chunk);
        if (options.tee) process.stdout.write(chunk);
      });
      child.stderr?.on("data", (chunk: string) => {
        if (options.tee) process.stderr.write(chunk);
      });
    }
    child.once("error", (error) => {
      resolve({ exitCode: 1, output: chunks.join(""), error });
    });
    child.once("close", (code) => {
      resolve({ exitCode: code ?? 1, output: chunks.join("") });
    });
  });
}

const accessCheck = `
import { readFileSync } from "node:fs"
import { checkApplicationAccess } from "@vc/hosting"
const { config, request } = JSON.parse(readFileSync(0, "utf8"))
process.stdout.write(JSON.stringify(await checkApplicationAccess(config, request)))
`;

const AccessResult = Schema.fromJsonString(Schema.Union([
  Schema.Struct({ kind: Schema.Literal("ready") }),
  Schema.Struct({
    kind: Schema.Literal("missing"),
    missing: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, kind: Schema.NonEmptyString, entrypoint: Schema.optionalKey(Schema.String) })),
  }),
]));

function checkConnections(ctx: CliContext, stage: string, file: string): CommandResult {
  const invalid = { ok: false, message: "Check the setup request, SLOP_CONTROL_CONFIG and CLOUDFLARE_ACCOUNT_ID. No deployment was made." } as const;
  try {
    const requestPath = path.resolve(ctx.cwd, file);
    const stat = fs.lstatSync(requestPath);
    if (!stat.isFile() || stat.size > 64 * 1024) return invalid;
    const accountId = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const control = Schema.decodeUnknownSync(Schema.fromJsonString(Schema.Record(Schema.String, Schema.String)))(process.env.SLOP_CONTROL_CONFIG);
    if (!accountId || !control.AUTH_SECRET?.trim()) return invalid;
    const config = {
      accountId, dispatchNamespace: `vibecloud-tenants-${stage}`,
      connections: control.APP_CONNECTIONS, signingKey: control.AUTH_SECRET,
    };
    const raw = execFileSync(process.execPath, ["--import", "vibelang/register", "--input-type=module", "--eval", accessCheck], {
      cwd: path.join(ctx.rootDir, "apps/control"), encoding: "utf8", stdio: ["pipe", "pipe", "ignore"],
      env: { PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: process.env.TMPDIR },
      input: JSON.stringify({ config, request: fs.readFileSync(requestPath, "utf8") }),
    });
    const result = Schema.decodeUnknownSync(AccessResult)(raw);
    const data = { stage, ...result };
    if (result.kind === "missing") {
      const names = result.missing.map(item => item.name).join(", ");
      return { ok: false, message: `Missing or mismatched connections for ${stage} include ${names}.`, data };
    }
    return { ok: true, data, lines: [`The requested connections match the ${stage} configuration. No services were contacted.`] };
  } catch {
    return invalid;
  }
}

// spec/hosting/index.md, "Story: Preview every change"
export async function runDeploy(
  { flags, positionals }: { readonly flags: DeployFlags; readonly positionals: readonly string[] },
  ctx: CliContext,
): Promise<CommandResult> {
  if (positionals.length) {
    return { ok: false, message: "Deploy takes no positional arguments. Use --stage <name> or --verify --url <url>.", exitCode: 2 };
  }
  if (flags["dry-run"] && flags.destroy) {
    return { ok: false, message: "Cannot combine --dry-run and --destroy.", exitCode: 2 };
  }
  if (flags.verify && (flags.destroy || flags["dry-run"])) {
    return { ok: false, message: "Cannot combine --verify with --destroy or --dry-run.", exitCode: 2 };
  }
  if (flags.stage !== undefined && flags.stage.trim().length === 0) {
    return { ok: false, message: "Flag --stage requires a non-empty stage name.", exitCode: 2 };
  }
  if (flags.url !== undefined && flags.url.trim().length === 0) {
    return { ok: false, message: "Flag --url requires a non-empty URL.", exitCode: 2 };
  }
  if (flags.url !== undefined && !flags.verify) {
    return { ok: false, message: "Use --url with --verify to check an existing release without deploying.", exitCode: 2 };
  }
  if (flags.dist !== undefined && (!flags.dist.trim() || !flags.url)) {
    return { ok: false, message: "Use --dist with a web build directory, --verify and --url.", exitCode: 2 };
  }
  const request = flags["check-connections"];
  if (request !== undefined && (!request.trim() || !flags.stage || flags.verify || flags.destroy || flags["dry-run"])) {
    return { ok: false, message: "Use --check-connections with a request file and an explicit --stage only.", exitCode: 2 };
  }

  const configPath = path.join(ctx.rootDir, "alchemy.run.ts");
  const target = resolveStage({ stage: flags.stage, cwd: ctx.rootDir });

  if (request !== undefined) return checkConnections(ctx, target.stage, request);

  if (flags.url !== undefined) {
    const receipt = await verifyRelease(flags.url, flags.dist ? path.resolve(ctx.cwd, flags.dist) : undefined);
    const data: DeploySummary = {
      action: "verify",
      stage: target.stage,
      stageKind: target.kind,
      config: path.relative(ctx.rootDir, configPath),
      exitCode: receipt.ok ? 0 : 1,
      url: flags.url,
      receipt,
    };
    return receipt.ok
      ? { ok: true, data, lines: [`verified ${flags.url} (${String(receipt.probes.length)} probe(s) ok)`] }
      : { ok: false, message: verificationFailure(receipt, "Verification"), exitCode: 1, data };
  }

  if (!fs.existsSync(configPath)) {
    return { ok: false, message: `No alchemy.run.ts found in ${ctx.rootDir}.`, exitCode: 1 };
  }

  const alchemyBin = findBin(ctx.rootDir, "alchemy");
  if (!alchemyBin) {
    return { ok: false, message: "alchemy binary not found in node_modules/.bin. Run pnpm install.", exitCode: 1 };
  }

  const action: DeploySummary["action"] = flags["dry-run"] ? "plan" : flags.destroy ? "destroy" : "deploy";
  const args = ["--fast-distilled", action, "--stage", target.stage, "--config", configPath];
  if (action !== "plan") args.push("--yes", "--no-input");
  if (ctx.json) args.push("--log-format", "json");

  const capture = ctx.json || flags.verify;
  const result = await runAlchemy(alchemyBin, args, ctx.rootDir, { capture, tee: capture && !ctx.json });

  if (result.error) {
    return { ok: false, message: result.error.message, exitCode: 1 };
  }

  const exitCode = result.exitCode;
  const detectedUrl = extractDeployedUrl(result.output);

  if (exitCode !== 0) {
    const data: DeploySummary = {
      action,
      stage: target.stage,
      stageKind: target.kind,
      config: path.relative(ctx.rootDir, configPath),
      exitCode,
      ...(detectedUrl ? { url: detectedUrl } : {}),
    };
    return {
      ok: false,
      message: `alchemy ${action} for stage "${target.stage}" exited with code ${String(exitCode)}.`,
      exitCode,
      data,
    };
  }

  let receipt: DeploymentReceipt | undefined;
  if (flags.verify && action === "deploy") {
    if (!detectedUrl) {
      return {
        ok: false,
        message: "Deployment succeeded, but no URL was detected. Run pnpm cli deploy --verify --url <url> to verify without deploying again.",
        exitCode: 1,
      };
    }
    receipt = await verifyRelease(detectedUrl, path.join(ctx.rootDir, "apps/web/dist"));
  }

  const data: DeploySummary = {
    action,
    stage: target.stage,
    stageKind: target.kind,
    config: path.relative(ctx.rootDir, configPath),
    exitCode: receipt && !receipt.ok ? 1 : exitCode,
    ...(detectedUrl ? { url: detectedUrl } : {}),
    ...(receipt ? { receipt } : {}),
  };

  if (receipt && !receipt.ok) {
    return { ok: false, message: verificationFailure(receipt, "Post-deploy verification"), exitCode: 1, data };
  }

  return {
    ok: true,
    data,
    lines: [`alchemy ${action} succeeded for stage ${target.stage}${detectedUrl ? ` (${detectedUrl})` : ""}`],
  };
}
