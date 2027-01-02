import { expect, test, vi } from "vitest";

vi.mock("@better-auth/mcp", () => ({
  requireMcpAuth: (claims: unknown, handler: (verified: unknown, claims: unknown) => Promise<Response>) =>
    async () => handler(undefined, claims),
}));

import { verifyOAuthBearerWithMcp } from "../src/auth.platform.ts";

const verify = (claims: unknown) =>
  verifyOAuthBearerWithMcp(
    claims as never, "https://example.test", "https://example.test/mcp", "agent",
    "token", async () => true,
  );

test("accepts well-formed claims and splits scopes on any whitespace", async () => {
  const evidence = await verify({ sub: "person-1", scope: "agent\tread  write", client_id: "codex", slop_grant: "grant-1" });
  expect(evidence).toMatchObject({ kind: "oauth", person: "person-1", client: "codex", grantId: "grant-1" });
  expect(evidence?.kind === "oauth" ? [...evidence.scopes].sort() : []).toEqual(["agent", "read", "write"]);
});

test("rejects blank grantId, blank sub and scope without the required scope", async () => {
  expect(await verify({ sub: "person-1", scope: "agent", slop_grant: "" })).toBeUndefined();
  expect(await verify({ sub: "person-1", scope: "agent", slop_grant: "   " })).toBeUndefined();
  expect(await verify({ sub: "  ", scope: "agent", slop_grant: "grant-1" })).toBeUndefined();
  expect(await verify({ sub: "person-1", scope: "", slop_grant: "grant-1" })).toBeUndefined();
  expect(await verify({ sub: "person-1", scope: "read write", slop_grant: "grant-1" })).toBeUndefined();
});
