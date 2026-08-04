"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { Input } from "@repo/design-system/components/ui/input";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { generateIdeas } from "@/app/actions/content";

export function GenerateIdeasButton({ channelId }: { channelId: string }) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      await generateIdeas(channelId, { prompt: prompt || undefined, count: 5 });
      router.push("/content");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border p-4">
      <p className="font-medium text-sm">Generate ideas</p>
      <Input
        onChange={(e) => setPrompt(e.target.value)}
        placeholder='Optional: guide the ideas (e.g. "focus on real estate")'
        value={prompt}
      />
      <Button disabled={isGenerating} onClick={onGenerate}>
        {isGenerating ? "Generating..." : "Generate 5 ideas"}
      </Button>
      {error && <p className="text-destructive text-sm">{error}</p>}
    </div>
  );
}
