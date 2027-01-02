import { expect, test } from "vitest";
import { parseDispatchHost } from "../src/hostname.ts";

const domains = { previewDomain: "preview.slop.tech", prodDomain: "slop.tech" };
const previewHost = "org--proj--tabc.preview.slop.tech";

test("a canonical exact host still wins over preview parsing", () => {
  expect(parseDispatchHost(previewHost, { ...domains, exactHost: previewHost }).kind).toBe("custom");
  expect(parseDispatchHost(previewHost, domains).kind).toBe("preview");
});

test("case and trailing-dot variants of the exact host also match", () => {
  expect(parseDispatchHost(previewHost, { ...domains, exactHost: "ORG--PROJ--TABC.PREVIEW.SLOP.TECH." }).kind)
    .toBe("custom");
});
