import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { assert, vi } from "vitest";
import { Schema } from "effect";

const BoatCommand = Schema.Struct({
  command: Schema.String,
  timeoutSeconds: Schema.Int.check(Schema.isGreaterThan(0)),
  env: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
const BoatCreate = Schema.Struct({
  name: Schema.NonEmptyString,
  labels: Schema.optionalKey(Schema.Struct({ slop: Schema.NonEmptyString })),
  noEnv: Schema.Literal(true),
  ttlSeconds: Schema.Int.check(Schema.isGreaterThan(0)),
});

export function packWorkspace(prepare: string, command: string) {
  const cwd = mkdtempSync(join(tmpdir(), "slop-pack-"));
  const env = { PATH: process.env.PATH, SLOP_DIST: "apps/app/dist/web" };
  const git = (...args: string[]) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  try {
    git("init", "--quiet");
    git("-c", "user.email=preview@example.invalid", "-c", "user.name=Preview", "commit", "--quiet", "--allow-empty", "-m", "Preview");
    const dist = join(cwd, env.SLOP_DIST);
    mkdirSync(join(dist, ".well-known/agent-skills/preview"), { recursive: true });
    writeFileSync(join(dist, ".well-known/agent-skills/preview/SKILL.md"), "Preview");
    mkdirSync(join(cwd, "vendor/eliza/packages/core/src"), { recursive: true });
    writeFileSync(join(cwd, "package.json"), JSON.stringify({
      private: true, scripts: { "eliza:gen": "printf '<h1>Preview</h1>' > apps/app/dist/web/index.html" },
    }));
    execFileSync("sh", ["-ec", prepare], { cwd, env });
    writeFileSync(join(dist, "first.png"), Buffer.alloc(5 * 1024 * 1024, 0xff));
    writeFileSync(join(dist, "second.png"), Buffer.alloc(4 * 1024 * 1024, 0x80));
    writeFileSync(join(dist, "_worker.js"), "private worker");
    writeFileSync(join(dist, "notify.js"), "private worker");
    execFileSync("sh", ["-ec", command], { cwd, env });
    return { sha: git("rev-parse", "HEAD"), artifact: readFileSync(join(cwd, "site.bin")) };
  } finally {
    rmSync(cwd, { force: true, recursive: true });
  }
}

export function stubBoatRevision(
  sha: string,
  repository?: { readonly accountId: string; readonly name: string },
  duringFirstCheck?: (commandsSent: number) => Promise<void>,
) {
  const commands: Array<typeof BoatCommand.Type> = [];
  const tokens: unknown[] = [];
  const observations: {
    commands: Array<typeof BoatCommand.Type>;
    sha: string;
    artifact?: Uint8Array<ArrayBuffer>;
    disposed: number;
    created: number;
    tokens: unknown[];
    failNextCommand: boolean;
    typeError?: string;
    failure?: "network" | "transport" | "timeout" | "invalidReport" | "source";
  } = { commands, sha, disposed: 0, created: 0, tokens, failNextCommand: false };
  const sandboxes = new Map<string, { readonly settings: typeof BoatCreate.Type; remainingSeconds: number }>();
  let onCheck = duringFirstCheck;
  const upstreamFetch = globalThis.fetch;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const { hostname, pathname: path } = new URL(request.url);
    if (repository !== undefined && hostname === `${repository.accountId}.artifacts.cloudflare.net` && path.endsWith("/info/refs")) {
      const line = `${observations.sha} refs/heads/main\n`;
      return new Response(`${(line.length + 4).toString(16).padStart(4, "0")}${line}0000`);
    }
    if (hostname === "api.cloudflare.com" && repository !== undefined && path.includes("/artifacts/")) {
      if (path.endsWith("/tokens")) {
        tokens.push(await request.json());
        return Response.json({
          success: true,
          result: {
            id: "test-token",
            plaintext: "scoped-read-token",
            scope: "read",
            expires_at: new Date(Date.now() + 120_000).toISOString(),
          },
        });
      }
      return Response.json({
        success: true,
        result: {
          id: "test-repository",
          name: repository.name,
          remote: `https://${repository.accountId}.artifacts.cloudflare.net/${repository.name}`,
          default_branch: "main",
        },
      });
    }
    if (hostname !== "boat.example") return upstreamFetch(input, init);
    const id = /\/sandboxes\/([^/]+)/.exec(path)?.[1];
    const box = id && sandboxes.get(id);
    if (id && !box) return Response.json({ error: "not_found" }, { status: 404 });
    if (path.endsWith("/files/download-url")) {
      return Response.json({ url: "https://boat.example/download", method: "GET", path: "/tmp/slop-dist.bin" });
    }
    if (path === "/download") {
      if (observations.artifact) return new Response(observations.artifact);
      const html = Buffer.from("<h1>Built source</h1>");
      const index = Buffer.from(JSON.stringify({ sha: observations.sha, files: [{ path: "/index.html", size: html.length }] }));
      const length = Buffer.alloc(4);
      length.writeUInt32BE(index.length);
      return new Response(Buffer.concat([length, index, html]));
    }
    if (box && path.endsWith("/commands")) {
      const command = Schema.decodeUnknownSync(BoatCommand)(await request.json());
      commands.push(command);
      box.remainingSeconds -= command.timeoutSeconds;
      if (observations.failNextCommand || box.remainingSeconds <= 0) {
        observations.failNextCommand = false;
        return Response.json({ success: false, exitCode: 1, timedOut: box.remainingSeconds <= 0 });
      }
      if (command.command.includes("check --frozen --json --timings")) {
        const during = onCheck;
        onCheck = undefined;
        await during?.(commands.length);
        const ok = observations.typeError === undefined;
        const results = ["model", "always", "sometimes", "replay", "types", "proof", "tests", "explore"]
          .map((stage) => stage === "types" && !ok ? { stage, ok, summary: observations.typeError } : { stage, ok: true });
        const stderr = ["generation", "simulation", "types", "proof", "tests", "explore"]
          .map((phase) => `  ${phase} 0.05s`).join("\n");
        if (observations.failure === "invalidReport") {
          return Response.json({ success: false, exitCode: 1, stdout: JSON.stringify({ ok: false, results }), stderr: stderr + "\nTS2307" });
        }
        return Response.json({ success: ok, exitCode: ok ? 0 : 1, stdout: JSON.stringify({ ok, results }), stderr });
      }
      if (command.command.includes("SLOP_PACK") && observations.failure) {
        if (observations.failure === "transport") return Response.json({ error: "refused" }, { status: 403 });
        return Response.json({
          success: false, exitCode: 1, timedOut: observations.failure === "timeout", egressBlocked: observations.failure === "network",
        });
      }
      return Response.json({ success: true, exitCode: 0 });
    }
    if (id && request.method === "DELETE") {
      sandboxes.delete(id);
      observations.disposed += 1;
      return Response.json({ ok: true }, { status: 202 });
    }
    if (box && request.method === "GET") return Response.json({ sandbox: { id, ...box.settings, state: "ready" } });
    const create = Schema.decodeUnknownSync(BoatCreate)(await request.json());
    assert.strictEqual(create.noEnv, true);
    observations.created += 1;
    const sandboxId = `bx_fixture_${observations.created}`;
    sandboxes.set(sandboxId, { settings: create, remainingSeconds: create.ttlSeconds });
    return Response.json({ sandbox: { id: sandboxId, ...create, state: "ready" } });
  });
  return { observations, restore: () => fetch.mockRestore() };
}
