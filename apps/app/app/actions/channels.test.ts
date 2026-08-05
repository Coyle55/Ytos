// @vitest-environment node
import { database } from "@repo/database";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createChannel,
  deleteChannel,
  getChannel,
  listChannels,
  updateChannel,
} from "./channels";

// `vi.mock` factories are hoisted above top-level `const` declarations, so a
// plain `const TEST_USER_ID = ...` referenced inside the factory below would
// throw a temporal-dead-zone ReferenceError at import time. `vi.hoisted`
// runs before that hoisting, making the constants safe to close over.
const { TEST_USER_ID, OTHER_USER_ID } = vi.hoisted(() => ({
  TEST_USER_ID: "user_test_channels",
  OTHER_USER_ID: "user_test_channels_other",
}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: vi.fn().mockResolvedValue({ userId: TEST_USER_ID }),
}));

// `revalidatePath` requires a live Next.js request/static-generation context
// (it throws "Invariant: static generation store missing" otherwise), which
// doesn't exist when a server action is invoked directly from a Vitest test.
// Mock it out — the actions' revalidation side effect isn't under test here.
vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

describe("channel server actions", () => {
  beforeEach(async () => {
    await database.user.upsert({
      where: { id: TEST_USER_ID },
      update: {},
      create: { id: TEST_USER_ID, email: "channels-test@example.com" },
    });
    await database.user.upsert({
      where: { id: OTHER_USER_ID },
      update: {},
      create: { id: OTHER_USER_ID, email: "channels-test-other@example.com" },
    });
  });

  afterEach(async () => {
    await database.channel.deleteMany({
      where: { userId: { in: [TEST_USER_ID, OTHER_USER_ID] } },
    });
  });

  it("creates a channel scoped to the authenticated user", async () => {
    const channel = await createChannel({
      name: "Luxury Finance",
      niche: "Personal finance for high earners",
      targetAudience: "25-40, urban professionals",
      contentStyle: "High-end documentary",
      defaultVideoLength: "MEDIUM",
      customInstructions: "",
    });

    expect(channel.userId).toBe(TEST_USER_ID);
    expect(channel.name).toBe("Luxury Finance");
  });

  it("lists only the authenticated user's channels", async () => {
    await createChannel({
      name: "Mine",
      niche: "Niche",
      targetAudience: "Audience",
      contentStyle: "Style",
      defaultVideoLength: "SHORT",
      customInstructions: "",
    });
    await database.channel.create({
      data: {
        userId: OTHER_USER_ID,
        name: "Not Mine",
        niche: "Niche",
        targetAudience: "Audience",
        contentStyle: "Style",
        defaultVideoLength: "SHORT",
      },
    });

    const channels = await listChannels();
    expect(channels.length).toBeGreaterThan(0);
    expect(channels.every((c) => c.userId === TEST_USER_ID)).toBe(true);
  });

  it("updates a channel it owns", async () => {
    const created = await createChannel({
      name: "Original Name",
      niche: "Niche",
      targetAudience: "Audience",
      contentStyle: "Style",
      defaultVideoLength: "LONG",
      customInstructions: "",
    });

    const updated = await updateChannel(created.id, { name: "Updated Name" });
    expect(updated.name).toBe("Updated Name");
  });

  it("does not reset defaultVideoLength when omitted from a partial update", async () => {
    // Regression test: `channelInputSchema.partial()` does NOT suppress
    // `.default()`, so a naive partial update that omits
    // `defaultVideoLength` would silently coerce it back to "MEDIUM". This
    // asserts the dedicated `channelUpdateSchema` (which drops the default)
    // preserves the existing value instead.
    const created = await createChannel({
      name: "Original Name",
      niche: "Niche",
      targetAudience: "Audience",
      contentStyle: "Style",
      defaultVideoLength: "LONG",
      customInstructions: "",
    });

    const updated = await updateChannel(created.id, { name: "Updated Name" });
    expect(updated.name).toBe("Updated Name");
    expect(updated.defaultVideoLength).toBe("LONG");
  });

  it("throws when updating a channel it does not own", async () => {
    const otherChannel = await database.channel.create({
      data: {
        userId: OTHER_USER_ID,
        name: "Not Mine",
        niche: "Niche",
        targetAudience: "Audience",
        contentStyle: "Style",
        defaultVideoLength: "MEDIUM",
      },
    });

    await expect(
      updateChannel(otherChannel.id, { name: "Hacked" })
    ).rejects.toThrow("Channel not found");
  });

  it("deletes a channel it owns", async () => {
    const created = await createChannel({
      name: "To Delete",
      niche: "Niche",
      targetAudience: "Audience",
      contentStyle: "Style",
      defaultVideoLength: "SHORT",
      customInstructions: "",
    });

    await deleteChannel(created.id);
    await expect(getChannel(created.id)).rejects.toThrow("Channel not found");
  });

  it("throws when getting or deleting a channel it does not own", async () => {
    const otherChannel = await database.channel.create({
      data: {
        userId: OTHER_USER_ID,
        name: "Not Mine",
        niche: "Niche",
        targetAudience: "Audience",
        contentStyle: "Style",
        defaultVideoLength: "MEDIUM",
      },
    });

    await expect(getChannel(otherChannel.id)).rejects.toThrow(
      "Channel not found"
    );
    await expect(deleteChannel(otherChannel.id)).rejects.toThrow(
      "Channel not found"
    );
  });
});
