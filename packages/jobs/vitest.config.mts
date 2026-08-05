import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Each test's mock call history should be independent — without this,
    // `vi.mocked(fn).mock.calls[0]` in a later test can pick up a call
    // recorded by an earlier test in the same file.
    clearMocks: true,
  },
  resolve: {
    alias: {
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
