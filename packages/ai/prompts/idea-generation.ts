import type { GenerateIdeasInput } from "../types";

export function buildIdeaGenerationPrompt(input: GenerateIdeasInput): string {
  const { channel, prompt, count } = input;
  const lines = [
    "You are a content strategist generating video ideas for a content channel.",
    "",
    "Channel profile:",
    `- Name: ${channel.name}`,
    `- Niche: ${channel.niche}`,
    `- Target audience: ${channel.targetAudience}`,
    `- Content style: ${channel.contentStyle}`,
  ];

  if (channel.customInstructions) {
    lines.push(`- Additional instructions: ${channel.customInstructions}`);
  }

  if (prompt) {
    lines.push("", `Additional guidance from the creator: ${prompt}`);
  }

  lines.push(
    "",
    `Generate exactly ${count} distinct video ideas for this channel. Each idea must have a`,
    "short, compelling title and a 1-2 sentence description of what the video would cover.",
    "Avoid generic or interchangeable ideas — each one should be clearly different from the others."
  );

  return lines.join("\n");
}
