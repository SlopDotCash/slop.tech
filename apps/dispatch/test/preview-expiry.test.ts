import { expect, test } from "vitest";
import { isPreviewExpired, PREVIEW_TTL_MS } from "../src/security.ts";

const route = (over: Record<string, unknown>) =>
  ({ env: "preview", ...over }) as unknown as Parameters<typeof isPreviewExpired>[0];
const now = 1_800_000_000_000;

test("non-finite preview timestamps fail closed as expired", () => {
  expect(isPreviewExpired(route({ expiresAt: Number.NaN }), now)).toBe(true);
  expect(isPreviewExpired(route({ expiresAt: Number.POSITIVE_INFINITY }), now)).toBe(true);
  expect(isPreviewExpired(route({ deployedAt: Number.NaN }), now)).toBe(true);
});

test("finite preview timestamps keep their existing meaning", () => {
  expect(isPreviewExpired(route({ expiresAt: now + 1000 }), now)).toBe(false);
  expect(isPreviewExpired(route({ expiresAt: now - 1000 }), now)).toBe(true);
  expect(isPreviewExpired(route({ deployedAt: now - PREVIEW_TTL_MS + 1000 }), now)).toBe(false);
  expect(isPreviewExpired(route({ deployedAt: now - PREVIEW_TTL_MS - 1000 }), now)).toBe(true);
  expect(isPreviewExpired({ env: "production", expiresAt: Number.NaN } as unknown as Parameters<typeof isPreviewExpired>[0], now)).toBe(false);
});
