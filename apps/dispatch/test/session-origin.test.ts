import { expect, test } from "vitest";
import { sessionRequestAllowed } from "../src/security.ts";

const req = (headers: Record<string, string>) =>
  new Request("https://app.example.com/", { method: "POST", headers });

test("same-origin session requests are allowed", () => {
  expect(sessionRequestAllowed(req({ origin: "https://app.example.com", "sec-fetch-site": "same-origin" }), "app.example.com")).toBe(true);
  expect(sessionRequestAllowed(req({ origin: "https://app.example.com/", "sec-fetch-site": "same-origin" }), "App.Example.COM")).toBe(true);
});

test("cross-origin session requests stay rejected", () => {
  expect(sessionRequestAllowed(req({ origin: "https://evil.example.com", "sec-fetch-site": "same-origin" }), "app.example.com")).toBe(false);
  expect(sessionRequestAllowed(req({ origin: "not a url", "sec-fetch-site": "same-origin" }), "app.example.com")).toBe(false);
});
