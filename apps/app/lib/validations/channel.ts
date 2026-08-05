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

// `channelInputSchema.partial()` does NOT suppress `.default()` on
// `defaultVideoLength` — Zod still applies the default to a field that's
// simply absent from the input, so a partial update that omits
// `defaultVideoLength` entirely would silently overwrite the existing value
// with `MEDIUM`. This schema drops the defaulted field and re-adds it as a
// plain optional enum instead, so omitting it means "leave unchanged".
export const channelUpdateSchema = channelInputSchema
  .omit({ defaultVideoLength: true })
  .partial()
  .extend({ defaultVideoLength: z.enum(videoLengthValues).optional() });

export type ChannelUpdateInput = z.infer<typeof channelUpdateSchema>;
