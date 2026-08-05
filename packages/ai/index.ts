export * from "./gateway-provider";
export * from "./prompts/idea-generation";
export * from "./types";

import { GatewayAIProvider } from "./gateway-provider";
import type { AIProvider } from "./types";

export const aiProvider: AIProvider = new GatewayAIProvider();
