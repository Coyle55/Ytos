import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
  },
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./"),
      "@repo": path.resolve(import.meta.dirname, "../../packages"),
      // `server-only` unconditionally throws unless a bundler resolves it via
      // the `react-server` export condition (webpack/Turbopack do this for
      // Next.js Server Components; Vitest does not). Alias it to the no-op
      // module the package itself ships for that condition so server-only
      // code (e.g. `@repo/database`) can be imported and exercised in tests.
      "server-only": path.resolve(
        import.meta.dirname,
        "../../packages/database/node_modules/server-only/empty.js"
      ),
    },
  },
});
