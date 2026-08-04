import { database } from "@repo/database";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { processIdeaGenerationJob } from "./idea-generation";

const TEST_USER_ID = "user_test_idea_gen";
const generateIdeasMock = vi.fn();

vi.mock("@repo/ai", () => ({
  aiProvider: {
    generateIdeas: (...args: unknown[]) => generateIdeasMock(...args),
  },
}));

describe("processIdeaGenerationJob", () => {
  let channelId: string;

  beforeEach(async () => {
    generateIdeasMock.mockReset();
    await database.user.upsert({
      where: { id: TEST_USER_ID },
      update: {},
      create: { id: TEST_USER_ID, email: "idea-gen-test@example.com" },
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

  it("creates ContentItem + Idea rows and marks the job succeeded", async () => {
    generateIdeasMock.mockResolvedValue({
      ideas: [
        { title: "Idea A", description: "About A" },
        { title: "Idea B", description: "About B" },
      ],
      usage: {
        provider: "vercel-ai-gateway",
        model: "anthropic/claude-sonnet-4.6",
        inputTokens: 100,
        outputTokens: 50,
        latencyMs: 200,
        estimatedCostUsd: 0.001,
      },
    });

    const job = await database.job.create({
      data: {
        userId: TEST_USER_ID,
        channelId,
        stage: "IDEA",
        status: "QUEUED",
        idempotencyKey: "test-key-1",
        payload: { channelId, count: 2 },
      },
    });

    await processIdeaGenerationJob(job.id);

    const updatedJob = await database.job.findUniqueOrThrow({
      where: { id: job.id },
    });
    expect(updatedJob.status).toBe("SUCCEEDED");
    expect(updatedJob.inputTokens).toBe(100);

    const contentItems = await database.contentItem.findMany({
      where: { channelId },
      include: { idea: true },
    });
    expect(contentItems).toHaveLength(2);
    expect(contentItems.every((item) => item.currentStage === "IDEA")).toBe(
      true
    );
    expect(contentItems.map((item) => item.idea?.title).sort()).toEqual([
      "Idea A",
      "Idea B",
    ]);
  });

  it("is idempotent: re-invoking a SUCCEEDED job does not duplicate rows", async () => {
    generateIdeasMock.mockResolvedValue({
      ideas: [{ title: "Idea A", description: "About A" }],
      usage: {
        provider: "vercel-ai-gateway",
        model: "anthropic/claude-sonnet-4.6",
        inputTokens: 10,
        outputTokens: 5,
        latencyMs: 50,
        estimatedCostUsd: 0.0001,
      },
    });

    const job = await database.job.create({
      data: {
        userId: TEST_USER_ID,
        channelId,
        stage: "IDEA",
        status: "QUEUED",
        idempotencyKey: "test-key-2",
        payload: { channelId, count: 1 },
      },
    });

    await processIdeaGenerationJob(job.id);
    await processIdeaGenerationJob(job.id); // redelivery

    expect(generateIdeasMock).toHaveBeenCalledTimes(1);
    const contentItems = await database.contentItem.findMany({
      where: { channelId },
    });
    expect(contentItems).toHaveLength(1);
  });

  it("marks the job failed when the AI provider throws", async () => {
    generateIdeasMock.mockRejectedValue(new Error("provider exploded"));

    const job = await database.job.create({
      data: {
        userId: TEST_USER_ID,
        channelId,
        stage: "IDEA",
        status: "QUEUED",
        idempotencyKey: "test-key-3",
        payload: { channelId, count: 1 },
      },
    });

    await processIdeaGenerationJob(job.id);

    const updatedJob = await database.job.findUniqueOrThrow({
      where: { id: job.id },
    });
    expect(updatedJob.status).toBe("FAILED");
    expect(updatedJob.error).toContain("provider exploded");
  });
});
