import { afterEach, expect, test, vi } from "vitest";
import { verifyTurnstile } from "../src/auth.platform.ts";

const config = { endpoint: "https://turnstile.example", secret: "test-secret" };

function stubSiteverify(body: unknown): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })),
  );
}

afterEach(() => {
  vi.unstubAllGlobals();
});

test("verifyTurnstile passes through a well-formed outcome", async () => {
  stubSiteverify({ success: true, "error-codes": [], hostname: "example.com" });
  expect(await verifyTurnstile(config, "token")).toEqual({
    success: true,
    errorCodes: [],
    hostname: "example.com",
  });
  stubSiteverify({ success: false, "error-codes": ["invalid-input-response"] });
  expect(await verifyTurnstile(config, "token")).toEqual({
    success: false,
    errorCodes: ["invalid-input-response"],
    hostname: undefined,
  });
});

test("verifyTurnstile fails closed on malformed outcome fields", async () => {
  stubSiteverify({ success: true, "error-codes": "invalid-input-response" });
  expect(await verifyTurnstile(config, "token")).toEqual({
    success: false,
    errorCodes: ["internal-error"],
  });
  stubSiteverify({ success: true, "error-codes": [42] });
  expect(await verifyTurnstile(config, "token")).toEqual({
    success: false,
    errorCodes: ["internal-error"],
  });
  stubSiteverify({ success: true, "error-codes": [], hostname: 123 });
  expect(await verifyTurnstile(config, "token")).toEqual({
    success: false,
    errorCodes: ["internal-error"],
  });
});
