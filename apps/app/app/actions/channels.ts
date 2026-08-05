"use server";

import { auth } from "@repo/auth/server";
import { database } from "@repo/database";
import { revalidatePath } from "next/cache";
import {
  type ChannelInput,
  type ChannelUpdateInput,
  channelInputSchema,
  channelUpdateSchema,
} from "@/lib/validations/channel";

async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error("Unauthorized");
  }
  return userId;
}

export async function listChannels() {
  const userId = await requireUserId();
  return database.channel.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
  });
}

export async function getChannel(id: string) {
  const userId = await requireUserId();
  const channel = await database.channel.findFirst({ where: { id, userId } });
  if (!channel) {
    throw new Error("Channel not found");
  }
  return channel;
}

export async function createChannel(input: ChannelInput) {
  const userId = await requireUserId();
  const data = channelInputSchema.parse(input);
  const channel = await database.channel.create({
    data: {
      ...data,
      customInstructions: data.customInstructions || null,
      userId,
    },
  });
  revalidatePath("/channels");
  return channel;
}

export async function updateChannel(id: string, input: ChannelUpdateInput) {
  const userId = await requireUserId();
  const existing = await database.channel.findFirst({ where: { id, userId } });
  if (!existing) {
    throw new Error("Channel not found");
  }
  const data = channelUpdateSchema.parse(input);
  const channel = await database.channel.update({
    where: { id },
    data: {
      ...data,
      // Only touch customInstructions when the caller actually supplied it —
      // `data.customInstructions || null` would otherwise null it out on
      // every partial update that omits the field (undefined || null = null).
      ...(data.customInstructions !== undefined && {
        customInstructions: data.customInstructions || null,
      }),
    },
  });
  revalidatePath("/channels");
  revalidatePath(`/channels/${id}`);
  return channel;
}

export async function deleteChannel(id: string) {
  const userId = await requireUserId();
  const existing = await database.channel.findFirst({ where: { id, userId } });
  if (!existing) {
    throw new Error("Channel not found");
  }
  await database.channel.delete({ where: { id } });
  revalidatePath("/channels");
}
