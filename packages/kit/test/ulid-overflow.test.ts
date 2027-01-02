import { expect, test } from "vitest";
import { ids } from "../src/ids.ts";

test("generated and ordinary ULIDs still parse", () => {
  const made = ids.make("OrgId");
  expect(ids.parse("OrgId", made)).toBe(made);
  expect(ids.parse("OrgId", "org_01ARZ3NDEKTSV4RRFFQ69G5FAV")).toBe("org_01ARZ3NDEKTSV4RRFFQ69G5FAV");
  expect(ids.parse("OrgId", "org_7ZZZZZZZZZZZZZZZZZZZZZZZZZ")).toBe("org_7ZZZZZZZZZZZZZZZZZZZZZZZZZ");
});

test("overflowing timestamp prefixes are rejected", () => {
  expect(ids.parse("OrgId", "org_8ZZZZZZZZZZZZZZZZZZZZZZZZZ")).toBeUndefined();
  expect(ids.parse("OrgId", "org_ZZZZZZZZZZZZZZZZZZZZZZZZZZ")).toBeUndefined();
});
