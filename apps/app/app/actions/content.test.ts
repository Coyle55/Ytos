// @vitest-environment node

import { database } from "@repo/database";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { approveIdea, generateIdeas, listContentItems } from "./content";

// `vi.mock` factories are hoisted above top-level `const` declarations, so
// plain `const TEST_USER_ID = ...` / `const publishMock = vi.fn()` referenced
// inside the factories below would throw a temporal-dead-zone
// ReferenceError at import time. `vi.hoisted` runs before that hoisting,
// making these safe to close over. (Same pattern as channels.test.ts.)
const { TEST_USER_ID, OTHER_USER_ID, publishMock } = vi.hoisted(() => ({
  TEST_USER_ID: "user_test_content_actions",
  OTHER_USER_ID: "user_test_content_actions_other",
  publishMock: vi.fn(),
}));

vi.mock("@repo/auth/server", () => ({
  auth: vi.fn().mockResolvedValue({ userId: TEST_USER_ID }),
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

vi.mock("@repo/jobs", () => ({
  getJobPublisher: () => ({
    publish: (...args: unknown[]) => publishMock(...args),
  }),
}));

describe("content server actions", () => {
  let channelId: string;

  beforeEach(async () => {
    publishMock.mockReset();
    await database.user.upsert({
      where: { id: TEST_USER_ID },
      update: {},
      create: { id: TEST_USER_ID, email: "content-actions-test@example.com" },
    });
    const channel = await database.channel.create({
      data: {
        userId: TEST_USER_ID,
        name: "Test Channel",
        niche: "Testing",
        targetAudience: "Testers",
        contentStyle: "Direct",
        defaultVideoLength: "MEDIUM",
      },
    });
    channelId = channel.id;
  });

  afterEach(async () => {
    await database.job.deleteMany({ where: { userId: TEST_USER_ID } });
    await database.contentItem.deleteMany({ where: { userId: TEST_USER_ID } });
    await database.channel.deleteMany({ where: { userId: TEST_USER_ID } });
  });

  it("generateIdeas creates a Job and publishes it", async () => {
    const { jobId } = await generateIdeas(channelId, { count: 3 });

    expect(publishMock).toHaveBeenCalledWith(jobId);
    const job = await database.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe("QUEUED");
    expect(job.stage).toBe("IDEA");
    expect((job.payload as { count: number }).count).toBe(3);
  });

  it("generateIdeas throws for a channel it does not own", async () => {
    await database.user.upsert({
      where: { id: OTHER_USER_ID },
      update: {},
      create: { id: OTHER_USER_ID, email: "content-actions-other@example.com" },
    });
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

    await expect(generateIdeas(otherChannel.id)).rejects.toThrow(
      "Channel not found"
    );
    await database.channel.delete({ where: { id: otherChannel.id } });
  });

  it("listContentItems returns only the authenticated user's items with their idea", async () => {
    const contentItem = await database.contentItem.create({
      data: {
        userId: TEST_USER_ID,
        channelId,
        title: "Idea title",
        currentStage: "IDEA",
      },
    });
    await database.idea.create({
      data: {
        contentItemId: contentItem.id,
        title: "Idea title",
        description: "Idea body",
      },
    });

    const items = await listContentItems();

    expect(items).toHaveLength(1);
    expect(items[0].idea?.title).toBe("Idea title");
  });

  it("approveIdea sets Idea.approved to true", async () => {
    const contentItem = await database.contentItem.create({
      data: {
        userId: TEST_USER_ID,
        channelId,
        title: "Idea title",
        currentStage: "IDEA",
      },
    });
    await database.idea.create({
      data: {
        contentItemId: contentItem.id,
        title: "Idea title",
        description: "Idea body",
      },
    });

    await approveIdea(contentItem.id);

    const idea = await database.idea.findUniqueOrThrow({
      where: { contentItemId: contentItem.id },
    });
    expect(idea.approved).toBe(true);
  });

  it("approveIdea throws for a content item it does not own", async () => {
    await database.user.upsert({
      where: { id: OTHER_USER_ID },
      update: {},
      create: { id: OTHER_USER_ID, email: "content-actions-other@example.com" },
    });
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
    const otherContentItem = await database.contentItem.create({
      data: {
        userId: OTHER_USER_ID,
        channelId: otherChannel.id,
        title: "Not mine",
        currentStage: "IDEA",
      },
    });

    await expect(approveIdea(otherContentItem.id)).rejects.toThrow(
      "Content item not found"
    );

    await database.contentItem.delete({ where: { id: otherContentItem.id } });
    await database.channel.delete({ where: { id: otherChannel.id } });
  });
});
