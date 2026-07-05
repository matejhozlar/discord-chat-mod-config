import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

const here = dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  root: here,
  // Deployed to a dedicated subdomain at root, so the default base is correct.
  // Only set base (and BrowserRouter basename) if mounted under a path instead.
  base: "/",
  resolve: {
    alias: {
      "@": resolve(here, "src"),
    },
  },
  plugins: [react(), tailwindcss()],
  build: {
    rollupOptions: {
      output: {
        // Pull React/router/scheduler into a stable react-core chunk so app-code
        // changes don't bust it; the rest lands in vendor. Depends on pnpm's
        // `name@version` path layout.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (
            /[\\/](react|react-dom|react-router|react-router-dom|scheduler)@/.test(
              id,
            )
          ) {
            return "react-core";
          }
          return "vendor";
        },
      },
    },
  },
  server: {
    host: "0.0.0.0",
    port: 5180,
    strictPort: true,
  },
  preview: {
    host: "0.0.0.0",
    port: 5181,
    strictPort: true,
  },
});
