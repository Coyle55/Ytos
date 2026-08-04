import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    // Each test's mock call history should be independent — without this,
    // `vi.mocked(fn).mock.calls[0]` in a later test can pick up a call
    // recorded by an earlier test in the same file.
    clearMocks: true,
  },
});
