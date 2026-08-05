export interface AIUsage {
  estimatedCostUsd: number;
  inputTokens: number;
  latencyMs: number;
  model: string;
  outputTokens: number;
  provider: string;
}

export interface IdeaDraft {
  description: string;
  title: string;
}

export interface ChannelProfile {
  contentStyle: string;
  customInstructions: string | null;
  name: string;
  niche: string;
  targetAudience: string;
}

export interface GenerateIdeasInput {
  channel: ChannelProfile;
  count: number;
  prompt?: string;
}

export interface AIProvider {
  generateIdeas(
    input: GenerateIdeasInput
  ): Promise<{ ideas: IdeaDraft[]; usage: AIUsage }>;
}
