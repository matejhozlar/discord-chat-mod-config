import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": resolve(here, "src"),
    },
  },
  test: {
    globals: true,
    environment: "node",
    include: ["tools/**/*.test.ts", "src/**/*.test.{ts,tsx}"],
    server: {
      deps: {
        // The published dist uses extensionless relative imports; let Vite
        // transform it instead of Node's stricter ESM resolution.
        inline: [/@createrington\//],
      },
    },
  },
});
