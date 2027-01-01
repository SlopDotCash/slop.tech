import { expect, test } from "vitest";
import { httpMeteringSink, type UsageEvent } from "../src/metering.ts";

const event = { orgId: "org-a" } as unknown as UsageEvent;

function capture() {
  const seen: Array<Record<string, string>> = [];
  const fetcher = (async (_url: string, init?: RequestInit) => {
    seen.push((init?.headers ?? {}) as Record<string, string>);
    return new Response(null, { status: 200 });
  }) as unknown as typeof fetch;
  return { seen, fetcher };
}

test("a real token is sent as before", async () => {
  const { seen, fetcher } = capture();
  await httpMeteringSink("https://meter.example.com", fetcher, " token-123 ").recordUsage(event);
  expect(seen[0]?.authorization).toBe("Bearer token-123");
});

test("blank tokens send no authorization header", async () => {
  const { seen, fetcher } = capture();
  await httpMeteringSink("https://meter.example.com", fetcher, "   ").recordUsage(event);
  await httpMeteringSink("https://meter.example.com", fetcher).recordUsage(event);
  expect(seen[0]?.authorization).toBeUndefined();
  expect(seen[1]?.authorization).toBeUndefined();
});
