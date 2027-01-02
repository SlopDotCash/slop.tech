import { expect, test } from "vitest";
import { fixed, jsonText, repeatText, uriPart } from "../src/text.ts";

test("valid inputs are unchanged", () => {
  expect(jsonText({ a: 1 })).toBe('{"a":1}');
  expect(uriPart("a b/c")).toBe("a%20b%2Fc");
  expect(repeatText("ab", 3)).toBe("ababab");
  expect(fixed(1.5, 2)).toBe("1.50");
});

test("hostile inputs return strings instead of throwing", () => {
  const circular: Record<string, unknown> = {};
  circular.self = circular;
  expect(jsonText(circular)).toBe("null");
  expect(jsonText(undefined)).toBe("null");
  expect(uriPart("\uD800")).toBe("%EF%BF%BD");
  expect(repeatText("x", -1)).toBe("");
  expect(repeatText("x", Number.POSITIVE_INFINITY)).toBe("");
  expect(fixed(1.5, 101)).toBe((1.5).toFixed(100));
  expect(fixed(1.5, -1)).toBe("2");
});
