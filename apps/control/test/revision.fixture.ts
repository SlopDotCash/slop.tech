import { assert, vi } from "vitest";
import { Schema } from "effect";

const BoatCommand = Schema.Struct({
  command: Schema.String,
  env: Schema.optionalKey(Schema.Record(Schema.String, Schema.String)),
});
const BoatCreate = Schema.Struct({ noEnv: Schema.Literal(true) });

export function stubBoatRevision(sha: string, repository?: { readonly accountId: string; readonly name: string }) {
  const commands: Array<typeof BoatCommand.Type> = [];
  const tokens: unknown[] = [];
  const observations = { commands, sha, disposed: 0, created: 0, tokens };
  const upstreamFetch = globalThis.fetch;
  const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const request = new Request(input, init);
    const { hostname, pathname: path } = new URL(request.url);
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
      commands.push(Schema.decodeUnknownSync(BoatCommand)(await request.json()));
      return Response.json({ success: true, exitCode: 0 });
    }
    if (request.method === "DELETE") {
      observations.disposed += 1;
      return Response.json({ ok: true }, { status: 202 });
    }
    const create = Schema.decodeUnknownSync(BoatCreate)(await request.json());
    assert.strictEqual(create.noEnv, true);
    observations.created += 1;
    return Response.json({ sandbox: { id: "bx_fixture", state: "ready" } });
  });
  return { observations, restore: () => fetch.mockRestore() };
}
