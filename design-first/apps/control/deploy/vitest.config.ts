import vibelang from "vibelang-vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [vibelang()],
  test: {
    include: ["deploy/**/*.test.ts"],
    pool: "threads",
    isolate: false,
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
