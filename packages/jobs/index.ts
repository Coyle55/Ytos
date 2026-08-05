export * from "./processors/idea-generation";
export * from "./types";

import { LocalJobPublisher } from "./local-publisher";
import { QStashJobPublisher } from "./qstash-publisher";
import type { JobPublisher } from "./types";

export { LocalJobPublisher } from "./local-publisher";
export { QStashJobPublisher } from "./qstash-publisher";

// `QStashJobPublisher`'s constructor throws if required env vars are
// missing, and this module is imported by code paths that never actually
// publish a job (e.g. the webhook route in `apps/api`). Constructing the
// publisher eagerly at module load meant just setting `QSTASH_TOKEN` (without
// also setting `NEXT_PUBLIC_API_URL` at that exact moment) crashed every
// importer, not just callers of `publish()`. Deferring construction to first
// use means the constructor's validation only fires when a publisher is
// actually needed.
let publisherInstance: JobPublisher | undefined;

function createJobPublisher(): JobPublisher {
  if (process.env.QSTASH_TOKEN) {
    return new QStashJobPublisher();
  }

  // `LocalJobPublisher` runs job processing synchronously, inline, inside
  // the caller (e.g. a server action). That's fine for local dev, but in
  // production it risks a serverless function timeout and a UI stuck on
  // "Generating..." instead of a fast-returning queued job. Fail loudly at
  // first use rather than silently degrading to synchronous processing.
  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "QSTASH_TOKEN is not set. LocalJobPublisher is a dev-only fallback " +
        "that runs jobs synchronously in-process; QStash must be configured " +
        "before running in production."
    );
  }

  return new LocalJobPublisher();
}

export function getJobPublisher(): JobPublisher {
  if (!publisherInstance) {
    publisherInstance = createJobPublisher();
  }
  return publisherInstance;
}
