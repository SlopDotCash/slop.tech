import { expect, test } from "vitest";
import { isVibeCloudAuthHeader, sanitizeForwardHeaders } from "../src/security.ts";

test("recognises VibeCloud tokens behind whitespace-variant Bearer schemes", () => {
  expect(isVibeCloudAuthHeader("Bearer vc_run_abc")).toBe(true);
  expect(isVibeCloudAuthHeader("Bearer\tvc_run_abc")).toBe(true);
  expect(isVibeCloudAuthHeader("bearer\n  vcc1.payload.sig")).toBe(true);
  expect(isVibeCloudAuthHeader("vc_staff_abc")).toBe(true);
});

test("leaves non-VibeCloud authorization values alone", () => {
  expect(isVibeCloudAuthHeader("Bearer user-token")).toBe(false);
  expect(isVibeCloudAuthHeader("Basic dXNlcjpwYXNz")).toBe(false);
  const headers = new Headers({ authorization: "Bearer\tvc_run_abc" });
  expect(sanitizeForwardHeaders(headers, "app.example.com", "https", "production").has("authorization")).toBe(false);
  const userHeaders = new Headers({ authorization: "Bearer user-token" });
  expect(sanitizeForwardHeaders(userHeaders, "app.example.com", "https", "production").get("authorization")).toBe("Bearer user-token");
});
