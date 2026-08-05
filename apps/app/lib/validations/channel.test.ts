import { describe, expect, it } from "vitest";
import { channelInputSchema } from "./channel";

describe("channelInputSchema", () => {
  const validInput = {
    name: "Luxury Finance",
    niche: "Personal finance for high earners",
    targetAudience: "25-40, urban professionals",
    contentStyle: "High-end documentary",
    defaultVideoLength: "MEDIUM" as const,
    customInstructions: "",
  };

  it("accepts a fully valid channel", () => {
    const result = channelInputSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it("rejects an empty name", () => {
    const result = channelInputSchema.safeParse({ ...validInput, name: "" });
    expect(result.success).toBe(false);
  });

  it("rejects an invalid defaultVideoLength", () => {
    const result = channelInputSchema.safeParse({
      ...validInput,
      defaultVideoLength: "EPIC",
    });
    expect(result.success).toBe(false);
  });

  it("defaults defaultVideoLength to MEDIUM when omitted", () => {
    const { defaultVideoLength, ...rest } = validInput;
    const result = channelInputSchema.parse(rest);
    expect(result.defaultVideoLength).toBe("MEDIUM");
  });
});
