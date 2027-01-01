import { expect, test } from "vitest";
import { extractBearerToken } from "../src/auth.ts";

test("extractBearerToken accepts whitespace variants around the scheme", () => {
  expect(extractBearerToken("Bearer tok123")).toBe("tok123");
  expect(extractBearerToken("bearer tok123")).toBe("tok123");
  expect(extractBearerToken("Bearer\ttok123")).toBe("tok123");
  expect(extractBearerToken("Bearer  tok123 ")).toBe("tok123");
  expect(extractBearerToken("  Bearer tok123")).toBe("tok123");
  expect(extractBearerToken("Bearer")).toBeUndefined();
  expect(extractBearerToken("Bearerx tok123")).toBeUndefined();
  expect(extractBearerToken("Basic abc123")).toBeUndefined();
  expect(extractBearerToken("")).toBeUndefined();
  expect(extractBearerToken(undefined)).toBeUndefined();
});
