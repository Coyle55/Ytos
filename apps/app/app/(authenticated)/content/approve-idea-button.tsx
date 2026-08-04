"use client";

import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { approveIdea } from "@/app/actions/content";

export function ApproveIdeaButton({
  contentItemId,
}: {
  contentItemId: string;
}) {
  const router = useRouter();
  const [isApproving, setIsApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onApprove = async () => {
    setIsApproving(true);
    setError(null);
    try {
      await approveIdea(contentItemId);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setIsApproving(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button disabled={isApproving} onClick={onApprove} size="sm">
        {isApproving ? "Approving..." : "Approve"}
      </Button>
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
}
