import { expect, test } from "vitest";
import { timingSafeEqual } from "../src/auth.platform.ts";

test("timingSafeEqual accepts only exact matches", () => {
  expect(timingSafeEqual("s3cret-value", "s3cret-value")).toBe(true);
  expect(timingSafeEqual("", "")).toBe(true);
  expect(timingSafeEqual("s3cret-value", "s3cret-valuf")).toBe(false);
  expect(timingSafeEqual("s3cret-value", "s3cret")).toBe(false);
  expect(timingSafeEqual("s3cret", "s3cret-value")).toBe(false);
  expect(timingSafeEqual("", "x")).toBe(false);
  expect(timingSafeEqual("x", "")).toBe(false);
  expect(timingSafeEqual("a\u0000", "a")).toBe(false);
});
