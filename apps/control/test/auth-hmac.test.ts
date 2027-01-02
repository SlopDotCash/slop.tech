import { expect, test } from "vitest";
import { hmacSign } from "../src/auth.platform.ts";

test("hmacSign rejects blank signing secrets and signs with a real secret", async () => {
  await expect(hmacSign("", "run:payload")).rejects.toThrow("Missing HMAC signing secret");
  await expect(hmacSign("   ", "run:payload")).rejects.toThrow("Missing HMAC signing secret");
  const sig = await hmacSign("test-secret", "run:payload");
  expect(sig).not.toBe("");
  expect(await hmacSign("test-secret", "run:payload")).toBe(sig);
  expect(await hmacSign("test-secret", "run:other")).not.toBe(sig);
});
