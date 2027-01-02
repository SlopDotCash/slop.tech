import { expect, test } from "vitest";
import { isReservedSlug } from "../src/slugs.ts";

test("canonical reserved slugs still match", () => {
  expect(isReservedSlug("pricing")).toBe(true);
  expect(isReservedSlug(".well-known")).toBe(true);
  expect(isReservedSlug("my-org")).toBe(false);
});

test("case and whitespace variants are reserved too", () => {
  expect(isReservedSlug("Pricing")).toBe(true);
  expect(isReservedSlug(" PRICING ")).toBe(true);
  expect(isReservedSlug("SignIn")).toBe(true);
});
