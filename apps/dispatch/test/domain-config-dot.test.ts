import { expect, test } from "vitest";
import { parseDispatchHost } from "../src/hostname.ts";

test("canonical domains parse as before", () => {
  expect(parseDispatchHost("org-a--proj-1--tabc.preview.slop.tech").kind).toBe("preview");
  expect(parseDispatchHost("org-a--proj-1.slop.tech").kind).toBe("production");
});

test("trailing dots and case in configured domains still match", () => {
  const parsed = parseDispatchHost("org-a--proj-1--tabc.preview.slop.tech", {
    previewDomain: " Preview.Slop.Tech. ", prodDomain: "slop.tech.",
  });
  expect(parsed.kind).toBe("preview");
  expect(parseDispatchHost("org-a--proj-1.slop.tech", {
    previewDomain: "preview.slop.tech.", prodDomain: "Slop.Tech.",
  }).kind).toBe("production");
});
