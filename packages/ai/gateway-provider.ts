import { generateObject } from "ai";
import { z } from "zod";
import { buildIdeaGenerationPrompt } from "./prompts/idea-generation";
import type {
  AIProvider,
  AIUsage,
  GenerateIdeasInput,
  IdeaDraft,
} from "./types";

const IDEA_GENERATION_MODEL = "anthropic/claude-sonnet-4.6";

const ideasSchema = z.object({
  ideas: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
    })
  ),
});

// The AI SDK's `usage` field reports only token counts, not dollar cost —
// this table converts counts to an estimate. Keep in sync with
// https://vercel.com/docs/ai-gateway when adding models.
const MODEL_PRICING_USD_PER_MILLION_TOKENS: Record<
  string,
  { input: number; output: number }
> = {
  "anthropic/claude-sonnet-4.6": { input: 3, output: 15 },
};

function estimateCostUsd(
  model: string,
  inputTokens: number,
  outputTokens: number
): number {
  const pricing = MODEL_PRICING_USD_PER_MILLION_TOKENS[model];
  if (!pricing) {
    return 0;
  }
  return (
    (inputTokens / 1_000_000) * pricing.input +
    (outputTokens / 1_000_000) * pricing.output
  );
}

export class GatewayAIProvider implements AIProvider {
  async generateIdeas(
    input: GenerateIdeasInput
  ): Promise<{ ideas: IdeaDraft[]; usage: AIUsage }> {
    const startedAt = Date.now();
    const { object, usage } = await generateObject({
      model: IDEA_GENERATION_MODEL,
      schema: ideasSchema,
      prompt: buildIdeaGenerationPrompt(input),
    });
    const latencyMs = Date.now() - startedAt;
    const inputTokens = usage.inputTokens ?? 0;
    const outputTokens = usage.outputTokens ?? 0;

    return {
      ideas: object.ideas,
      usage: {
        provider: "vercel-ai-gateway",
        model: IDEA_GENERATION_MODEL,
        inputTokens,
        outputTokens,
        latencyMs,
        estimatedCostUsd: estimateCostUsd(
          IDEA_GENERATION_MODEL,
          inputTokens,
          outputTokens
        ),
      },
    };
  }
}
