import { builtinModules } from "node:module";
import vibelang from "vibelang-vite";
import { defineConfig } from "vite";

export default defineConfig({
  root: import.meta.dirname,
  plugins: [vibelang()],
  logLevel: "warn",
  ssr: { noExternal: true, target: "node" },
  build: {
    ssr: "src/task.vibe",
    outDir: "dist",
    emptyOutDir: true,
    target: "node24",
    rollupOptions: {
      external: builtinModules.flatMap((name) => [name, `node:${name}`]),
      output: { entryFileNames: "vc-box.mjs", codeSplitting: false },
    },
  },
});
