import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import vibelang from "vibelang-vite";
import { vibestackVite } from "vibestack/vite";
import { defineConfig } from "vite";
import { documents } from "./pages.ts";

export default defineConfig({
  plugins: [vibelang(), react(), tailwindcss(), ...vibestackVite(), documents()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: "framework", tags: ["$initial"], test: /node_modules/, minShareCount: 2 },
            { name: "shell", tags: ["$initial"] },
          ],
        },
      },
    },
  },
});
