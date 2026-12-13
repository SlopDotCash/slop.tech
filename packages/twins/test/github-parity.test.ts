// spec/projects/index.md, "Story: Keep my work mine"; spec/checks/index.md, "Story: Check every change"
import { expect, it } from "vitest";
import { githubParity } from "./github-parity.ts";

it('Keep my work mine: Compare GitHub HTTP behavior with the independent Vercel emulator (spec/projects/index.md, "Story: Keep my work mine")', async () => {
  const result = await githubParity();
  expect(result.matchesContracts).toBe(true);
  expect(result.steps.filter((step) => step.twin !== step.oracle)).toEqual([
    { label: "unselected private repository is denied", twin: 404, oracle: 403 },
    { label: "installation lists its selected repository", twin: 200, oracle: 404 },
  ]);
  expect(result.steps.length).toBeGreaterThanOrEqual(12);
});
