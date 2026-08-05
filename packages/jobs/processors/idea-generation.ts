import { aiProvider } from "@repo/ai";
import { database } from "@repo/database";

interface IdeaGenerationPayload {
  channelId: string;
  count: number;
  prompt?: string;
}

export async function processIdeaGenerationJob(jobId: string): Promise<void> {
  const claimed = await database.job.updateMany({
    where: { id: jobId, status: "QUEUED", stage: "IDEA" },
    data: { status: "RUNNING" },
  });

  if (claimed.count === 0) {
    return;
  }

  try {
    const job = await database.job.findUniqueOrThrow({ where: { id: jobId } });
    const payload = job.payload as unknown as IdeaGenerationPayload;

    const channel = await database.channel.findUniqueOrThrow({
      where: { id: payload.channelId },
    });

    const { ideas, usage } = await aiProvider.generateIdeas({
      channel: {
        name: channel.name,
        niche: channel.niche,
        targetAudience: channel.targetAudience,
        contentStyle: channel.contentStyle,
        customInstructions: channel.customInstructions,
      },
      prompt: payload.prompt,
      count: payload.count,
    });

    await database.$transaction(async (tx) => {
      const contentItemIds: string[] = [];

      for (const idea of ideas) {
        const contentItem = await tx.contentItem.create({
          data: {
            userId: job.userId,
            channelId: payload.channelId,
            title: idea.title,
            currentStage: "IDEA",
            pipelineStatus: "PENDING",
          },
        });
        await tx.idea.create({
          data: {
            contentItemId: contentItem.id,
            title: idea.title,
            description: idea.description,
          },
        });
        contentItemIds.push(contentItem.id);
      }

      await tx.job.update({
        where: { id: jobId },
        data: {
          status: "SUCCEEDED",
          provider: usage.provider,
          model: usage.model,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          latencyMs: usage.latencyMs,
          estimatedCostUsd: usage.estimatedCostUsd,
          result: { contentItemIds },
        },
      });
    });
  } catch (error) {
    await database.job.update({
      where: { id: jobId },
      data: {
        status: "FAILED",
        error: error instanceof Error ? error.message : "Unknown error",
      },
    });
  }
}
