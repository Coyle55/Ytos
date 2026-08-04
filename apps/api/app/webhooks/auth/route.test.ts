// @vitest-environment node
import { database } from "@repo/database";
import { Webhook } from "svix";
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

// Must be `whsec_` + valid base64 (Svix secrets are base64-encoded key
// material, not arbitrary strings) — the brief's placeholder value contains
// underscores, which are not valid base64 characters and make `new Webhook()`
// throw before signature verification is even attempted.
const WEBHOOK_SECRET = "whsec_HKA40MRO3E8sCq7X+kjxeBMQX+Fr9GpYN/thVx/nKG4=";
const TEST_CLERK_USER_ID = "user_test_webhook_sync";

vi.mock("next/headers", () => ({
  headers: vi.fn(),
}));

process.env.CLERK_WEBHOOK_SECRET = WEBHOOK_SECRET;

async function signedRequest(payload: unknown) {
  const body = JSON.stringify(payload);
  const wh = new Webhook(WEBHOOK_SECRET);
  const svixId = "msg_test";
  const svixTimestamp = Math.floor(Date.now() / 1000).toString();
  const signature = wh.sign(
    svixId,
    new Date(Number(svixTimestamp) * 1000),
    body
  );

  const { headers } = await import("next/headers");
  vi.mocked(headers).mockResolvedValue(
    new Headers({
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": signature,
    }) as never
  );

  return new Request("http://localhost/webhooks/auth", {
    method: "POST",
    body,
  });
}

describe("Clerk auth webhook", () => {
  afterEach(async () => {
    await database.user.deleteMany({ where: { id: TEST_CLERK_USER_ID } });
  });

  it("creates a User row on user.created", async () => {
    const request = await signedRequest({
      type: "user.created",
      data: {
        id: TEST_CLERK_USER_ID,
        primary_email_address_id: "idn_1",
        email_addresses: [
          { id: "idn_1", email_address: "webhook-test@example.com" },
        ],
      },
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const user = await database.user.findUnique({
      where: { id: TEST_CLERK_USER_ID },
    });
    expect(user?.email).toBe("webhook-test@example.com");
  });

  it("deletes a user and their channels on user.deleted", async () => {
    await database.user.upsert({
      where: { id: TEST_CLERK_USER_ID },
      update: {},
      create: { id: TEST_CLERK_USER_ID, email: "webhook-test@example.com" },
    });
    const channel = await database.channel.create({
      data: {
        userId: TEST_CLERK_USER_ID,
        name: "Owned Channel",
        niche: "Niche",
        targetAudience: "Audience",
        contentStyle: "Style",
        defaultVideoLength: "MEDIUM",
      },
    });

    const request = await signedRequest({
      type: "user.deleted",
      data: {
        id: TEST_CLERK_USER_ID,
        primary_email_address_id: "idn_1",
        email_addresses: [],
      },
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const user = await database.user.findUnique({
      where: { id: TEST_CLERK_USER_ID },
    });
    expect(user).toBeNull();

    const deletedChannel = await database.channel.findUnique({
      where: { id: channel.id },
    });
    expect(deletedChannel).toBeNull();
  });

  it("rejects a request with an invalid signature", async () => {
    const { headers } = await import("next/headers");
    vi.mocked(headers).mockResolvedValue(
      new Headers({
        "svix-id": "msg_bad",
        "svix-timestamp": Math.floor(Date.now() / 1000).toString(),
        "svix-signature": "v1,invalidsignature",
      }) as never
    );
    const request = new Request("http://localhost/webhooks/auth", {
      method: "POST",
      body: JSON.stringify({ type: "user.created", data: {} }),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
  });
});
