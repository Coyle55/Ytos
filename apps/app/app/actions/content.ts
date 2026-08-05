"use server";

import { auth } from "@repo/auth/server";
import { database } from "@repo/database";
import { getJobPublisher } from "@repo/jobs";
import { revalidatePath } from "next/cache";

async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }
  return userId;
}

export async function generateIdeas(
  channelId: string,
  opts: { prompt?: string; count?: number } = {}
): Promise<{ jobId: string }> {
  const userId = await requireUserId();
  const channel = await database.channel.findFirst({
    where: { id: channelId, userId },
  });
  if (!channel) {
    throw new Error("Channel not found");
  }

  const count = opts.count ?? 5;
  const job = await database.job.create({
    data: {
      userId,
      channelId,
      stage: "IDEA",
      status: "QUEUED",
      idempotencyKey: crypto.randomUUID(),
      payload: { channelId, prompt: opts.prompt, count },
    },
  });

  await getJobPublisher().publish(job.id);
  revalidatePath("/content");

  return { jobId: job.id };
}

export async function listContentItems() {
  const userId = await requireUserId();
  return database.contentItem.findMany({
    where: { userId },
    include: { idea: true, channel: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  });
}

export async function approveIdea(contentItemId: string): Promise<void> {
  const userId = await requireUserId();
  const contentItem = await database.contentItem.findFirst({
    where: { id: contentItemId, userId },
  });
  if (!contentItem) {
    throw new Error("Content item not found");
  }

  await database.idea.update({
    where: { contentItemId },
    data: { approved: true },
  });

  revalidatePath("/content");
}
