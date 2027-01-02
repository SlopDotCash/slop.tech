import { expect, test } from "vitest";
import { estimateCpuMs } from "../src/metering.ts";

test("finite durations keep their existing estimates", () => {
  expect(estimateCpuMs(100, 200, false)).toBe(25);
  expect(estimateCpuMs(0, 200, false)).toBe(0.1);
  expect(estimateCpuMs(100, 101, true)).toBe(2);
  expect(estimateCpuMs(1, 101, true)).toBe(1);
});

test("non-finite and negative durations fall back to the floor", () => {
  expect(estimateCpuMs(Number.NaN, 200, false)).toBe(0.1);
  expect(estimateCpuMs(Number.POSITIVE_INFINITY, 200, false)).toBe(0.1);
  expect(estimateCpuMs(-100, 200, false)).toBe(0.1);
  expect(estimateCpuMs(Number.NaN, 101, true)).toBe(0.5);
  expect(Number.isFinite(estimateCpuMs(Number.POSITIVE_INFINITY, 101, true))).toBe(true);
});
