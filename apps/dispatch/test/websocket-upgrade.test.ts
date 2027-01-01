import { expect, test } from "vitest";
import { isWebSocketUpgrade } from "../src/security.ts";

const req = (headers: Record<string, string>) => new Request("https://app.example.com/", { headers });

test("genuine websocket upgrades are detected", () => {
  expect(isWebSocketUpgrade(req({ upgrade: "websocket", connection: "Upgrade" }))).toBe(true);
  expect(isWebSocketUpgrade(req({ upgrade: "WebSocket", connection: "keep-alive, Upgrade" }))).toBe(true);
});

test("upgrade header alone is not a websocket upgrade", () => {
  expect(isWebSocketUpgrade(req({ upgrade: "websocket" }))).toBe(false);
  expect(isWebSocketUpgrade(req({ upgrade: "websocket", connection: "keep-alive" }))).toBe(false);
  expect(isWebSocketUpgrade(req({ connection: "Upgrade" }))).toBe(false);
});
