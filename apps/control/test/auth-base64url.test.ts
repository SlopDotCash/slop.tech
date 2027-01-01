import { expect, test } from "vitest";
import { fromBase64Url, toBase64Url } from "../src/auth.platform.ts";

test("fromBase64Url accepts the canonical unpadded encoding it emits", () => {
  const bytes = new TextEncoder().encode("hello");
  expect(toBase64Url(bytes)).toBe("aGVsbG8");
  expect(fromBase64Url("aGVsbG8")).toEqual(bytes);
  expect(fromBase64Url("")).toEqual(new Uint8Array(0));
});

test("fromBase64Url rejects non-canonical encodings of the same bytes", () => {
  expect(fromBase64Url("aGVsbG8=")).toBeUndefined();
  expect(fromBase64Url("aGVs bG8")).toBeUndefined();
  expect(fromBase64Url("aGVsbG9")).toBeUndefined();
  expect(fromBase64Url("ab+cd/ef")).toBeUndefined();
  expect(fromBase64Url("a")).toBeUndefined();
  expect(fromBase64Url("####")).toBeUndefined();
});
