import { expect, test } from "vitest";
import { createEgressGuard, extractHostsFromCommand } from "../src/egress.ts";

test("extracts bare numeric loopback hosts from network commands", () => {
  expect(extractHostsFromCommand(["nc", "2130706433", "6379"])).toContain("127.0.0.1");
  expect(extractHostsFromCommand(["curl", "0x7f000001"])).toContain("127.0.0.1");
  const guard = createEgressGuard({ mode: "allowlist" });
  expect(guard.inspectCommand(["nc", "2130706433", "6379"])?.allowed).toBe(false);
});

test("ordinary hosts and non-network numbers are unchanged", () => {
  expect(extractHostsFromCommand(["curl", "https://github.com"])).toContain("github.com");
  expect(extractHostsFromCommand(["echo", "2130706433"])).not.toContain("127.0.0.1");
  const guard = createEgressGuard({ mode: "allowlist" });
  expect(guard.inspectCommand(["curl", "https://github.com"])).toBeUndefined();
});
