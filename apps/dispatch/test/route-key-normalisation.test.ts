import { expect, test } from "vitest";
import { customDomainKey, previewRouteKey, productionRouteKey } from "../src/routes.ts";

test("canonical route keys are unchanged", () => {
  expect(customDomainKey("example.com")).toBe("domain:example.com");
  expect(previewRouteKey("org-a", "proj-1", "abc")).toBe("preview:org-a--proj-1--tabc");
  expect(productionRouteKey("org-a", "proj-1")).toBe("prod:org-a--proj-1");
});

test("equivalent spellings map to the same key", () => {
  expect(customDomainKey(" Example.COM. ")).toBe("domain:example.com");
  expect(previewRouteKey(" Org-A ", "PROJ-1", " AbC ")).toBe("preview:org-a--proj-1--tabc");
  expect(productionRouteKey(" Org-A", "Proj-1 ")).toBe("prod:org-a--proj-1");
});
