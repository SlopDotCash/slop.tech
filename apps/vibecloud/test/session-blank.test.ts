import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { loadSession } from "../src/config.ts";

function sessionDir(contents: unknown): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vibecloud-session-"));
  fs.writeFileSync(path.join(dir, "session.json"), JSON.stringify(contents));
  return dir;
}

test("loads a well-formed saved session", () => {
  const dir = sessionDir({ controlUrl: "https://slop.tech", accessToken: "token-123", tokenType: "Bearer" });
  expect(loadSession(dir, {})).toMatchObject({ controlUrl: "https://slop.tech", accessToken: "token-123" });
});

test("treats blank control URL or access token as no session", () => {
  expect(loadSession(sessionDir({ controlUrl: "   ", accessToken: "token-123" }), {})).toBeUndefined();
  expect(loadSession(sessionDir({ controlUrl: "https://slop.tech", accessToken: "  " }), {})).toBeUndefined();
  expect(loadSession(sessionDir({ controlUrl: "https://slop.tech" }), {})).toBeUndefined();
});
