import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src"),
      // "server-only" solo tiene sentido dentro de Next.js
      "server-only": path.resolve(import.meta.dirname, "tests/soporte/vacio.ts"),
    },
  },
  test: { include: ["tests/**/*.test.ts"] },
});
