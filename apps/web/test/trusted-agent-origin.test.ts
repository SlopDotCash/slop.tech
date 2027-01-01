import { expect, test } from "vitest";
import { trustedAgentOrigin } from "../src/screens/public/agentLinks.ts";

test("ordinary local origins remain trusted", () => {
  expect(trustedAgentOrigin("http://localhost:3000")).toBe("http://localhost:3000");
  expect(trustedAgentOrigin("https://slop.tech")).toBe("https://slop.tech");
});

test("out-of-range ports are not trusted", () => {
  expect(trustedAgentOrigin("http://localhost:99999")).toBeUndefined();
  expect(trustedAgentOrigin("http://localhost:0")).toBeUndefined();
});
