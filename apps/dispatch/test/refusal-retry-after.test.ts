import { expect, test } from "vitest";
import { refusalResponse } from "../src/security.ts";

const req = () => new Request("https://app.example.com/", { headers: { accept: "application/json" } });
const spec = (retryAfter?: number) => ({ status: 503, code: "org_suspended", title: "Service Temporarily Unavailable", detail: "paused", retryAfter });

test("valid retry-after values are sent as before", () => {
  expect(refusalResponse(req(), spec(300)).headers.get("retry-after")).toBe("300");
  expect(refusalResponse(req(), spec(0)).headers.get("retry-after")).toBe("0");
});

test("non-finite and negative retry-after values are omitted", () => {
  expect(refusalResponse(req(), spec(Number.NaN)).headers.get("retry-after")).toBeNull();
  expect(refusalResponse(req(), spec(-5)).headers.get("retry-after")).toBeNull();
  expect(refusalResponse(req(), spec()).headers.get("retry-after")).toBeNull();
});
