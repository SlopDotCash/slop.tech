import { expect, test } from "vitest";
import { buildLogEntry, LOG_RETENTION_MS, type UsageEvent } from "../src/metering.ts";

const event = (over: Partial<UsageEvent>): UsageEvent => ({
  timestamp: 1000, orgId: "org-a", projectId: "proj-1", scriptName: "tenant-abc",
  env: "production", host: "app.example.com", method: "GET", path: "/",
  status: 200, durationMs: 12, estimatedCpuMs: 3, egressBytes: 100,
  websocket: false, outcome: "ok", ...over,
});

test("finite events build the same log entry as before", () => {
  const entry = buildLogEntry(event({}));
  expect(entry.timestamp).toBe(1000);
  expect(entry.expiresAt).toBe(1000 + LOG_RETENTION_MS);
  expect(entry.durationMs).toBe(12);
  expect(entry.egressBytes).toBe(100);
});

test("non-finite fields cannot produce an unprunable entry", () => {
  const entry = buildLogEntry(event({ timestamp: Number.NaN, durationMs: Number.POSITIVE_INFINITY, egressBytes: -5 }));
  expect(entry.timestamp).toBe(0);
  expect(entry.expiresAt).toBe(LOG_RETENTION_MS);
  expect(entry.durationMs).toBe(0);
  expect(entry.egressBytes).toBe(0);
});
