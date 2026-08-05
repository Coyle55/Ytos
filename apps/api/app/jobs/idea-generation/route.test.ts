import { beforeEach, describe, expect, it, vi } from "vitest";

const processIdeaGenerationJobMock = vi.fn();
const verifyMock = vi.fn();

vi.mock("@repo/jobs", () => ({
  processIdeaGenerationJob: (...args: unknown[]) =>
    processIdeaGenerationJobMock(...args),
}));

// `@upstash/qstash`'s `Receiver` has no public, synchronous local-signing
// helper (no exported `Signer`/`sign()` — confirmed by inspecting the
// package's type declarations and source: `Receiver.verify()` is the only
// public surface, and internally it uses `jose.jwtVerify` + `crypto-js`,
// neither exposed for test use). Unlike Plan 1's `svix Webhook.sign()`
// precedent, there's nothing to construct a real signature with here, so
// this mocks `Receiver` entirely per the brief's approved fallback. This
// still verifies the route's own logic (env gating, header gating,
// delegation to the processor, and — importantly — that a *thrown*
// verification error is handled, since real `Receiver.verify()` throws
// rather than resolving `false` when both signing keys fail).
vi.mock("@upstash/qstash", () => ({
  // NOTE: the mock implementation must be a regular `function`, not an
  // arrow function — `new Receiver(...)` in the route requires a
  // constructable implementation, and arrow functions throw "is not a
  // constructor" when invoked with `new` (this differs from the brief's
  // literal example, which used an arrow function and fails for that
  // reason).
  Receiver: vi.fn().mockImplementation(function Receiver() {
    return { verify: (...args: unknown[]) => verifyMock(...args) };
  }),
}));

const ORIGINAL_ENV = { ...process.env };

import { POST } from "./route";

function buildRequest(options?: {
  headers?: Record<string, string>;
  body?: unknown;
}) {
  return new Request("http://localhost/jobs/idea-generation", {
    method: "POST",
    headers: options?.headers,
    body: JSON.stringify(options?.body ?? { jobId: "job_123" }),
  });
}

describe("POST /jobs/idea-generation", () => {
  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV };
    process.env.QSTASH_CURRENT_SIGNING_KEY = "sig_test_current";
    process.env.QSTASH_NEXT_SIGNING_KEY = "sig_test_next";
    processIdeaGenerationJobMock.mockReset();
    verifyMock.mockReset();
  });

  it("processes the job when the signature is valid", async () => {
    verifyMock.mockResolvedValue(true);
    processIdeaGenerationJobMock.mockResolvedValue(undefined);

    const response = await POST(
      buildRequest({ headers: { "upstash-signature": "valid-signature" } })
    );

    expect(response.status).toBe(200);
    expect(processIdeaGenerationJobMock).toHaveBeenCalledWith("job_123");
    expect(processIdeaGenerationJobMock).toHaveBeenCalledTimes(1);
  });

  it("rejects a request with no signature header", async () => {
    const response = await POST(buildRequest());

    expect(response.status).toBe(400);
    expect(verifyMock).not.toHaveBeenCalled();
    expect(processIdeaGenerationJobMock).not.toHaveBeenCalled();
  });

  it("rejects a request when verify() resolves false", async () => {
    verifyMock.mockResolvedValue(false);

    const response = await POST(
      buildRequest({ headers: { "upstash-signature": "bad-signature" } })
    );

    expect(response.status).toBe(400);
    expect(processIdeaGenerationJobMock).not.toHaveBeenCalled();
  });

  it("rejects a request when verify() throws (the real QStash Receiver's actual behavior for an invalid/tampered signature)", async () => {
    verifyMock.mockRejectedValue(new Error("signature verification failed"));

    const response = await POST(
      buildRequest({
        headers: { "upstash-signature": "tampered-signature" },
      })
    );

    expect(response.status).toBe(400);
    expect(processIdeaGenerationJobMock).not.toHaveBeenCalled();
  });

  it("returns 500 when signing keys are not configured", async () => {
    const {
      QSTASH_CURRENT_SIGNING_KEY: _current,
      QSTASH_NEXT_SIGNING_KEY: _next,
      ...rest
    } = process.env;
    process.env = rest;

    const response = await POST(
      buildRequest({ headers: { "upstash-signature": "valid-signature" } })
    );

    expect(response.status).toBe(500);
    expect(verifyMock).not.toHaveBeenCalled();
    expect(processIdeaGenerationJobMock).not.toHaveBeenCalled();
  });
});
