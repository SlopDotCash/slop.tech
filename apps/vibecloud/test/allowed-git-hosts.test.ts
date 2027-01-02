import { expect, test } from "vitest";
import { allowedGitHosts, type SessionData } from "../src/config.ts";

const session = (over: Partial<SessionData>): SessionData => ({
  controlUrl: "https://slop.tech", accessToken: "token-123", tokenType: "Bearer", ...over,
});

test("bare hostnames and the control git host are allowed as before", () => {
  const hosts = allowedGitHosts(session({ gitHosts: ["git.example.com"] }));
  expect(hosts.has("slop.tech")).toBe(true);
  expect(hosts.has("git.slop.tech")).toBe(true);
  expect(hosts.has("git.example.com")).toBe(true);
});

test("URL-shaped, ported and dotted entries normalise to bare hostnames", () => {
  const hosts = allowedGitHosts(session({
    controlUrl: "https://slop.tech:8443",
    gitHosts: ["https://Git.Example.com:8443/path", " git2.example.com. ", "https://user@git3.example.com/repo", "   "],
  }));
  expect(hosts.has("git.slop.tech")).toBe(true);
  expect(hosts.has("git.example.com")).toBe(true);
  expect(hosts.has("git2.example.com")).toBe(true);
  expect(hosts.has("git3.example.com")).toBe(true);
  expect([...hosts].some((host) => host.includes("/") || host.includes(":"))).toBe(false);
});
