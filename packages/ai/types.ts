export interface AIUsage {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostUsd: number;
}

export interface IdeaDraft {
  title: string;
  description: string;
}

export interface ChannelProfile {
  name: string;
  niche: string;
  targetAudience: string;
  contentStyle: string;
  customInstructions: string | null;
}

export interface GenerateIdeasInput {
  channel: ChannelProfile;
  prompt?: string;
  count: number;
}

export interface AIProvider {
  generateIdeas(input: GenerateIdeasInput): Promise<{ ideas: IdeaDraft[]; usage: AIUsage }>;
}
