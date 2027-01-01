import { expect, test } from "vitest";
import { readConsent } from "../src/screens/public/consentReturn.ts";

const query = (challenge: string) => new URLSearchParams({
  client_id: "client-1",
  redirect_uri: "https://example.com/callback",
  scope: "mcp",
  sig: "sig-1",
  resource: "https://slop.tech/mcp",
  response_type: "code",
  code_challenge_method: "S256",
  code_challenge: challenge,
}).toString();

test("well-formed S256 challenge is accepted", () => {
  expect(readConsent(query("a".repeat(43)), "https://slop.tech/mcp", "per_test" as never)?.kind).toBe("review");
});

test("malformed challenges are rejected", () => {
  expect(readConsent(query("x"), "https://slop.tech/mcp", "per_test" as never)).toBeUndefined();
  expect(readConsent(query("!".repeat(43)), "https://slop.tech/mcp", "per_test" as never)).toBeUndefined();
  expect(readConsent(query("a".repeat(44)), "https://slop.tech/mcp", "per_test" as never)).toBeUndefined();
});
