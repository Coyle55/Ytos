export * from './types';
export * from './prompts/idea-generation';
export * from './gateway-provider';
import { GatewayAIProvider } from './gateway-provider';
import type { AIProvider } from './types';

export const aiProvider: AIProvider = new GatewayAIProvider();
