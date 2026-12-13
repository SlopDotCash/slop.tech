import { project } from "vibestack/testing/vitest";

const tests = process.argv.some((arg) => arg.startsWith("deploy/"))
  ? ["test/**/*.test.{ts,tsx,vibe}", "generated/stories/stories.test.tsx", "deploy/**/*.test.ts"]
  : undefined;

export default project({ root: import.meta.dirname, tests });
