import { generateObject } from "ai";
import { describe, expect, it, vi } from "vitest";
import { GatewayAIProvider } from "./gateway-provider";

vi.mock("ai", () => ({
  generateObject: vi.fn(),
}));

describe("GatewayAIProvider.generateIdeas", () => {
  it("returns ideas and usage from the AI SDK response", async () => {
    vi.mocked(generateObject).mockResolvedValue({
      object: {
        ideas: [
          { title: "Idea One", description: "Description one." },
          { title: "Idea Two", description: "Description two." },
        ],
      },
      usage: { inputTokens: 500, outputTokens: 200 },
    } as never);

    const provider = new GatewayAIProvider();
    const result = await provider.generateIdeas({
      channel: {
        name: "Luxury Finance",
        niche: "Personal finance for high earners",
        targetAudience: "25-40, urban professionals",
        contentStyle: "High-end documentary",
        customInstructions: null,
      },
      count: 2,
    });

    expect(result.ideas).toHaveLength(2);
    expect(result.ideas[0].title).toBe("Idea One");
    expect(result.usage.provider).toBe("vercel-ai-gateway");
    expect(result.usage.inputTokens).toBe(500);
    expect(result.usage.outputTokens).toBe(200);
    expect(result.usage.estimatedCostUsd).toBeGreaterThan(0);
    expect(result.usage.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it("passes the channel profile, extra prompt, and count into the prompt", async () => {
    vi.mocked(generateObject).mockResolvedValue({
      object: { ideas: [] },
      usage: { inputTokens: 0, outputTokens: 0 },
    } as never);

    const provider = new GatewayAIProvider();
    await provider.generateIdeas({
      channel: {
        name: "Luxury Finance",
        niche: "Personal finance for high earners",
        targetAudience: "25-40, urban professionals",
        contentStyle: "High-end documentary",
        customInstructions: "Always mention risk disclaimers.",
      },
      prompt: "Focus on real estate",
      count: 5,
    });

    const callArgs = vi.mocked(generateObject).mock.calls[0][0];
    expect(callArgs.prompt).toContain("Luxury Finance");
    expect(callArgs.prompt).toContain("Focus on real estate");
    expect(callArgs.prompt).toContain("Always mention risk disclaimers.");
    expect(callArgs.prompt).toContain("5 distinct video ideas");
  });
});
