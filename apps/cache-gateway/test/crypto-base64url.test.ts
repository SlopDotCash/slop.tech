import { expect, test } from "vitest";
import { base64UrlDecode, base64UrlEncode } from "../src/crypto.ts";

test("base64UrlDecode accepts the canonical unpadded encoding it emits", () => {
  const bytes = new TextEncoder().encode("hello");
  expect(base64UrlEncode(bytes)).toBe("aGVsbG8");
  expect(base64UrlDecode("aGVsbG8")).toEqual(bytes);
  expect(base64UrlDecode("")).toEqual(new Uint8Array(0));
});

test("base64UrlDecode rejects non-canonical encodings of the same bytes", () => {
  expect(base64UrlDecode("aGVsbG8=")).toBeNull();
  expect(base64UrlDecode("aGVs bG8")).toBeNull();
  expect(base64UrlDecode("aGVsbG8\n")).toBeNull();
  expect(base64UrlDecode("aGVsbG9")).toBeNull();
  expect(base64UrlDecode("ab+cd/ef")).toBeNull();
  expect(base64UrlDecode("a")).toBeNull();
  expect(base64UrlDecode("####")).toBeNull();
});
