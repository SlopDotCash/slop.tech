import { expect, test } from "vitest";
import { publicGitHubRepo } from "../src/artifacts.ts";

test("ordinary owners and dotted repo names still parse", () => {
  expect(publicGitHubRepo("a-b/repo")).toBe("https://github.com/a-b/repo");
  expect(publicGitHubRepo("owner/.github")).toBe("https://github.com/owner/.github");
});

test("consecutive-hyphen owners are rejected", () => {
  expect(publicGitHubRepo("a--b/repo")).toBeUndefined();
  expect(publicGitHubRepo("https://github.com/a--b/repo")).toBeUndefined();
});
