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

export function stubBoatRevision(
  sha: string,
  repository?: { readonly accountId: string; readonly name: string },
  duringFirstCheck?: (commandsSent: number) => Promise<void>,
) {
  const commands: Array<typeof BoatCommand.Type> = [];
  const tokens: unknown[] = [];
  const observations = { commands, sha, disposed: 0, created: 0, tokens, failNextCommand: false };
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
      return Response.json({ url: "https://boat.example/download", method: "GET", path: "/tmp/slop-dist.json" });
    }
    if (path === "/download") {
      return Response.json({ sha: observations.sha, files: [{ path: "/index.html", content: btoa("<h1>Built source</h1>") }] });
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
        const results = ["model", "always", "sometimes", "replay", "types", "proof", "tests", "explore"]
          .map((stage) => ({ stage, ok: true }));
        const stderr = ["generation", "simulation", "types", "proof", "tests", "explore"]
          .map((phase) => `  ${phase} 0.05s`).join("\n");
        return Response.json({ success: true, exitCode: 0, stdout: JSON.stringify({ ok: true, results }), stderr });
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
