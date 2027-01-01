import { expect, test } from "vitest";
import { isRestrictedLocalOrMetadataHost, normalizeHost } from "../src/egress.ts";

test("public hostnames starting with fc/fd are not restricted", () => {
  expect(isRestrictedLocalOrMetadataHost("fc.example.com")).toBe(false);
  expect(isRestrictedLocalOrMetadataHost("fd-cdn.example.org")).toBe(false);
  expect(isRestrictedLocalOrMetadataHost("github.com")).toBe(false);
  expect(isRestrictedLocalOrMetadataHost("8.8.8.8")).toBe(false);
  expect(isRestrictedLocalOrMetadataHost("100.128.0.1")).toBe(false);
});

test("loopback, private, link-local and mapped forms stay restricted", () => {
  expect(isRestrictedLocalOrMetadataHost("127.0.0.1")).toBe(true);
  expect(isRestrictedLocalOrMetadataHost("100.64.0.1")).toBe(true);
  expect(isRestrictedLocalOrMetadataHost("fd00::1")).toBe(true);
  expect(isRestrictedLocalOrMetadataHost("fe80::1")).toBe(true);
  expect(isRestrictedLocalOrMetadataHost("::ffff:7f00:1")).toBe(true);
  expect(isRestrictedLocalOrMetadataHost("::ffff:127.0.0.1")).toBe(true);
  expect(isRestrictedLocalOrMetadataHost(normalizeHost("https://[::ffff:127.0.0.1]/"))).toBe(true);
  expect(isRestrictedLocalOrMetadataHost("::ffff:808:808")).toBe(false);
});
