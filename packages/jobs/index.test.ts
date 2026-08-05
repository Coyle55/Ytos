import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Regression coverage for the fix in d1344f5: `getJobPublisher()` lazily
// constructs its singleton instead of eagerly building it at module load,
// and explicitly guards against silently falling back to the dev-only
// `LocalJobPublisher` when running in production without `QSTASH_TOKEN`.
//
// Each case needs a fresh module instance reacting to that test's specific
// env vars, since `getJobPublisher()` caches `publisherInstance` at module
// scope after first successful construction. `vi.resetModules()` plus a
// dynamic `await import("./index")` (rather than a static top-level import)
// ensures the cache doesn't leak across test cases.
describe("job publisher selection", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it("does not throw on import even if QStashJobPublisher construction would fail", async () => {
    process.env.QSTASH_TOKEN = "fake-token";
    delete process.env.NEXT_PUBLIC_API_URL;
    process.env.NODE_ENV = "test";

    await expect(import("./index")).resolves.toBeDefined();
  });

  it("getJobPublisher() throws once actually invoked in that same state", async () => {
    process.env.QSTASH_TOKEN = "fake-token";
    delete process.env.NEXT_PUBLIC_API_URL;
    process.env.NODE_ENV = "test";

    const { getJobPublisher } = await import("./index");

    expect(() => getJobPublisher()).toThrow(/NEXT_PUBLIC_API_URL is not set/);
  });

  it("throws a distinct production guard error when NODE_ENV=production and QSTASH_TOKEN is unset", async () => {
    delete process.env.QSTASH_TOKEN;
    delete process.env.NEXT_PUBLIC_API_URL;
    process.env.NODE_ENV = "production";

    const { getJobPublisher } = await import("./index");

    // This must NOT be QStashJobPublisher's own "QSTASH_TOKEN is not set"
    // constructor error (that path is never reached here, since
    // createJobPublisher only constructs QStashJobPublisher when
    // QSTASH_TOKEN is present) — it's the intentional production guard that
    // refuses to silently fall back to the synchronous, dev-only
    // LocalJobPublisher.
    expect(() => getJobPublisher()).toThrow(/dev-only fallback/);
  });

  it("returns a LocalJobPublisher and does not throw when NODE_ENV=test and QSTASH_TOKEN is unset", async () => {
    delete process.env.QSTASH_TOKEN;
    delete process.env.NEXT_PUBLIC_API_URL;
    process.env.NODE_ENV = "test";

    const { getJobPublisher, LocalJobPublisher } = await import("./index");

    let publisher: unknown;
    expect(() => {
      publisher = getJobPublisher();
    }).not.toThrow();
    expect(publisher).toBeInstanceOf(LocalJobPublisher);
  });

  it("returns a LocalJobPublisher and does not throw when NODE_ENV=development and QSTASH_TOKEN is unset", async () => {
    delete process.env.QSTASH_TOKEN;
    delete process.env.NEXT_PUBLIC_API_URL;
    process.env.NODE_ENV = "development";

    const { getJobPublisher, LocalJobPublisher } = await import("./index");

    let publisher: unknown;
    expect(() => {
      publisher = getJobPublisher();
    }).not.toThrow();
    expect(publisher).toBeInstanceOf(LocalJobPublisher);
  });

  it("caches the publisher instance across repeated calls within the same module instance", async () => {
    delete process.env.QSTASH_TOKEN;
    delete process.env.NEXT_PUBLIC_API_URL;
    process.env.NODE_ENV = "test";

    const { getJobPublisher } = await import("./index");

    expect(getJobPublisher()).toBe(getJobPublisher());
  });
});
