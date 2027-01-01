import { expect, test } from "vitest";
import { stagingAppPath } from "../src/hostname.ts";

test("ordinary slugs keep the existing staging path", () => {
  expect(stagingAppPath("org-a", "proj-1")).toBe("/_slop/app/org-a--proj-1/");
});

test("path separators in slugs cannot escape the staging prefix", () => {
  const path = stagingAppPath("../admin", "x/y");
  expect(path.startsWith("/_slop/app/")).toBe(true);
  expect(path).not.toContain("/../");
  expect(path).toBe("/_slop/app/..%2Fadmin--x%2Fy/");
});
