import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { stripVTControlCharacters } from "node:util";
import { type DeploymentReceipt, resolveStage, type StageTarget, verifyDeploymentEndpoints } from "vibestack/alchemy";
import guestBuilds from "../../fixtures/guest/pack.json" with { type: "json" };
import type { CliContext, CommandResult } from "../runner.ts";
import { findBin } from "../workspace.ts";

interface DeployFlags {
  readonly stage: string | undefined;
  readonly "dry-run": boolean;
  readonly verify: boolean;
  readonly destroy: boolean;
  readonly url: string | undefined;
}

interface DeploySummary {
  readonly action: "plan" | "deploy" | "destroy";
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

async function verifyRelease(url: string): Promise<DeploymentReceipt> {
  const revision = process.env.DEPLOY_SHA;
  if (revision !== undefined && !/^[a-f0-9]{40}$/.test(revision)) throw new Error("Deploy requires a full Git commit SHA.");
  const html = /^text\/html(?:;|$)/i;
  const document = { redirect: "manual", expectedHeaders: { "content-type": html } } as const;
  const pages = new Map<string, string>();
  const receipt = await verifyDeploymentEndpoints(url, [
    { ...document, path: "/" },
    {
      path: "/api/v1/health",
      redirect: "manual",
      expectedHeaders: revision ? { "x-commit-sha": new RegExp(`^${revision}$`) } : undefined,
      expectJson: (body) => typeof body === "object" && body !== null && "ok" in body && body.ok === true,
    },
    ...Object.keys(guestBuilds).map((project) => ({
      ...document, path: `/examples/${project}`, headers: { accept: "text/html" },
    })),
  ], {
    throwOnFailure: false,
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      if (!response.ok || !html.test(response.headers.get("content-type") ?? "")) return response;
      pages.set(response.url, await response.text());
      return new Response(null, { status: response.status, headers: response.headers });
    },
  });
  const home = pages.get(receipt.probes[0].url) ?? "";
  const end = home.indexOf("</body>");
  const shell = end > 0 ? home.slice(0, end) : "";
  const valid = /<div\b[^>]*\sid="root"/.test(shell) && /<script\b[^>]*\ssrc="\/assets\/[^"]+\.js"/.test(shell);
  const probes = receipt.probes.map((probe) => {
    const path = new URL(probe.url).pathname;
    if (!probe.ok) {
      const reason = probe.status === 0 ? "No response"
        : probe.status !== 200 ? "Unexpected status"
        : probe.error?.includes('"x-commit-sha"') ? "Release revision mismatch"
        : path === "/api/v1/health" ? "Invalid health response" : "Expected HTML";
      return { ...probe, error: `${reason} at ${path}` };
    }
    if (path === "/api/v1/health") return probe;
    const page = pages.get(probe.url);
    if (valid && page?.startsWith(shell) && page.includes("</body>")) return probe;
    const reason = !valid && path !== "/" ? "No valid homepage to compare" : "Invalid Studio shell";
    return { ...probe, ok: false, error: `${reason} at ${path}` };
  });
  return { ...receipt, probes, ok: probes.every((probe) => probe.ok) };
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

export async function runDeploy(
  { flags }: { readonly flags: DeployFlags; readonly positionals: readonly string[] },
  ctx: CliContext,
): Promise<CommandResult> {
  if (flags["dry-run"] && flags.destroy) {
    return { ok: false, message: "Cannot combine --dry-run and --destroy.", exitCode: 2 };
  }
  if (flags.stage !== undefined && flags.stage.trim().length === 0) {
    return { ok: false, message: "Flag --stage requires a non-empty stage name.", exitCode: 2 };
  }
  if (flags.url !== undefined && flags.url.trim().length === 0) {
    return { ok: false, message: "Flag --url requires a non-empty URL.", exitCode: 2 };
  }

  const configPath = path.join(ctx.rootDir, "alchemy.run.ts");
  const target = resolveStage({ stage: flags.stage, cwd: ctx.rootDir });

  if (flags.verify && flags.url && !flags.destroy && !flags["dry-run"]) {
    const receipt = await verifyRelease(flags.url);
    const data: DeploySummary = {
      action: "deploy",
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

  const capture = ctx.json || (flags.verify && !flags.url && action === "deploy");
  const result = await runAlchemy(alchemyBin, args, ctx.rootDir, { capture, tee: capture && !ctx.json });

  if (result.error) {
    return { ok: false, message: result.error.message, exitCode: 1 };
  }

  const exitCode = result.exitCode;
  const detectedUrl = flags.url ?? extractDeployedUrl(result.output);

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
        message: "Post-deploy verification requested (--verify), but no deployed URL was detected. Pass --url <url> explicitly.",
        exitCode: 1,
      };
    }
    receipt = await verifyRelease(detectedUrl);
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
