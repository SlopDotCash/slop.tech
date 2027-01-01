import { expect, test } from "vitest";
import { bearerOrBasicToken } from "../src/auth.platform.ts";

test("bearerOrBasicToken accepts any auth scheme casing", () => {
  const basic = "YWxpY2U6d29uZGVybGFuZA==";
  expect(bearerOrBasicToken("Bearer tok123")).toBe("tok123");
  expect(bearerOrBasicToken("bearer tok123")).toBe("tok123");
  expect(bearerOrBasicToken("BEARER tok123")).toBe("tok123");
  expect(bearerOrBasicToken("Bearer\ttok123")).toBe("tok123");
  expect(bearerOrBasicToken(`Basic ${basic}`)).toBe("wonderland");
  expect(bearerOrBasicToken(`basic ${basic}`)).toBe("wonderland");
  expect(bearerOrBasicToken(`BASIC  ${basic}`)).toBe("wonderland");
  expect(bearerOrBasicToken("Digest abc123")).toBeUndefined();
  expect(bearerOrBasicToken("Bearer")).toBeUndefined();
  expect(bearerOrBasicToken("Bearerx tok123")).toBeUndefined();
  expect(bearerOrBasicToken("")).toBeUndefined();
  expect(bearerOrBasicToken(undefined)).toBeUndefined();
});
