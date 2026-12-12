import { assert, vi } from "vitest";
import { Schema } from "effect";

const BoatCommand = Schema.Struct({
  command: Schema.String,
  timeoutSeconds: Schema.Int.check(Schema.isGreaterThan(0)),
  env: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
const BoatCreate = Schema.Struct({ noEnv: Schema.Literal(true), ttlSeconds: Schema.Int.check(Schema.isGreaterThan(0)) });

export function stubBoatRevision(sha: string, repository?: { readonly accountId: string; readonly name: string }) {
  const commands: Array<typeof BoatCommand.Type> = [];
  const tokens: unknown[] = [];
  const observations = { commands, sha, disposed: 0, created: 0, tokens, failNextCommand: false };
  let remainingSeconds = 0;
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
    if (path.endsWith("/files/download-url")) {
      return Response.json({ url: "https://boat.example/download", method: "GET", path: "/tmp/slop-dist.json" });
    }
    if (path === "/download") {
      return Response.json({ sha: observations.sha, files: [{ path: "/index.html", content: btoa("<h1>Built source</h1>") }] });
    }
    if (path.endsWith("/commands")) {
      const command = Schema.decodeUnknownSync(BoatCommand)(await request.json());
      commands.push(command);
      remainingSeconds -= command.timeoutSeconds;
      if (observations.failNextCommand || remainingSeconds <= 0) {
        observations.failNextCommand = false;
        return Response.json({ success: false, exitCode: 1, timedOut: remainingSeconds <= 0 });
      }
      if (command.command.includes("check --frozen --json --timings")) {
        const results = ["model", "always", "sometimes", "replay", "types", "proof", "tests", "explore"]
          .map((stage) => ({ stage, ok: true }));
        const stderr = ["generation", "simulation", "types", "proof", "tests", "explore"]
          .map((phase) => `  ${phase} 0.05s`).join("\n");
        return Response.json({ success: true, exitCode: 0, stdout: JSON.stringify({ ok: true, results }), stderr });
      }
      return Response.json({ success: true, exitCode: 0 });
    }
    if (request.method === "DELETE") {
      observations.disposed += 1;
      return Response.json({ ok: true }, { status: 202 });
    }
    const create = Schema.decodeUnknownSync(BoatCreate)(await request.json());
    assert.strictEqual(create.noEnv, true);
    remainingSeconds = create.ttlSeconds;
    observations.created += 1;
    return Response.json({ sandbox: { id: "bx_fixture", state: "ready" } });
  });
  return { observations, restore: () => fetch.mockRestore() };
}
