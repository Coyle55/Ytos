import { z } from "zod";

export const videoLengthValues = ["SHORT", "MEDIUM", "LONG"] as const;

export const channelInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(100),
  niche: z.string().trim().min(1, "Niche is required").max(200),
  targetAudience: z
    .string()
    .trim()
    .min(1, "Target audience is required")
    .max(200),
  contentStyle: z.string().trim().min(1, "Content style is required").max(200),
  defaultVideoLength: z.enum(videoLengthValues).default("MEDIUM"),
  customInstructions: z.string().trim().max(2000).optional().or(z.literal("")),
});

export type ChannelInput = z.infer<typeof channelInputSchema>;
