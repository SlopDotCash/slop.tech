import { expect, test } from "vitest";
import { normalizeUrl } from "../src/config.ts";

test("ordinary control URLs normalise as before", () => {
  expect(normalizeUrl("https://slop.tech/")).toBe("https://slop.tech");
  expect(normalizeUrl(" http://localhost:8787/base/ ")).toBe("http://localhost:8787/base");
});

test("non-http schemes and embedded credentials are rejected", () => {
  expect(() => normalizeUrl("ftp://example.com")).toThrow();
  expect(() => normalizeUrl("https://user:pass@example.com")).toThrow();
});
