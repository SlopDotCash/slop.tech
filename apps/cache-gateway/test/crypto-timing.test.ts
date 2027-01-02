import { expect, test } from "vitest";
import { timingSafeEqualBytes } from "../src/crypto.ts";

test("timingSafeEqualBytes accepts only exact matches", () => {
  const sig = new Uint8Array([1, 2, 3, 4]);
  expect(timingSafeEqualBytes(sig, new Uint8Array([1, 2, 3, 4]))).toBe(true);
  expect(timingSafeEqualBytes(new Uint8Array(0), new Uint8Array(0))).toBe(true);
  expect(timingSafeEqualBytes(sig, new Uint8Array([1, 2, 3, 5]))).toBe(false);
  expect(timingSafeEqualBytes(sig, new Uint8Array([1, 2, 3]))).toBe(false);
  expect(timingSafeEqualBytes(new Uint8Array([1, 2, 3]), sig)).toBe(false);
  expect(timingSafeEqualBytes(new Uint8Array([1, 0]), new Uint8Array([1]))).toBe(false);
});
