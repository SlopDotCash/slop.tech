import { expect, test } from "vitest";
import { decodeRouteRecord } from "../src/routes.ts";

const valid = {
  orgId: "org-a", projectId: "proj-1", scriptName: "tenant-abc",
  env: "preview", status: "active", deployedAt: 1000, expiresAt: 2000,
  limits: { cpuMs: 50, subRequests: 10 },
};

test("decodes a well-formed route record unchanged", () => {
  expect(decodeRouteRecord(valid)).toMatchObject(valid);
  expect(decodeRouteRecord(JSON.stringify(valid))).toMatchObject(valid);
});

test("rejects blank identity fields", () => {
  expect(decodeRouteRecord({ ...valid, orgId: "   " })).toBeUndefined();
  expect(decodeRouteRecord({ ...valid, projectId: " " })).toBeUndefined();
  expect(decodeRouteRecord({ ...valid, scriptName: "\t" })).toBeUndefined();
});

test("drops non-finite or negative limits and timestamps", () => {
  const decoded = decodeRouteRecord({
    ...valid, deployedAt: Number.NaN, expiresAt: Number.POSITIVE_INFINITY,
    limits: { cpuMs: -5, subRequests: Number.POSITIVE_INFINITY },
  });
  expect(decoded).toBeDefined();
  expect(decoded?.deployedAt).toBeUndefined();
  expect(decoded?.expiresAt).toBeUndefined();
  expect(decoded?.limits).toEqual({});
  const fromJson = decodeRouteRecord(JSON.stringify(valid).replace('"expiresAt":2000', '"expiresAt":1e999'));
  expect(fromJson?.expiresAt).toBeUndefined();
});
