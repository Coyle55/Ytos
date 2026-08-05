"use client";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@repo/design-system/components/ui/alert-dialog";
import { Button } from "@repo/design-system/components/ui/button";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deleteChannel } from "@/app/actions/channels";

interface DeleteChannelButtonProps {
  channelId: string;
  channelName: string;
}

export function DeleteChannelButton({
  channelId,
  channelName,
}: DeleteChannelButtonProps) {
  const router = useRouter();
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const onDelete = async () => {
    setDeleteError(null);
    setIsDeleting(true);
    try {
      await deleteChannel(channelId);
      router.push("/channels");
      router.refresh();
    } catch (error) {
      setIsDeleting(false);
      setDeleteError(
        error instanceof Error ? error.message : "Something went wrong"
      );
    }
  };

  return (
    <div className="space-y-2">
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button type="button" variant="destructive">
            Delete channel
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{channelName}"?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete this channel. This action cannot be
              undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={isDeleting} onClick={onDelete}>
              {isDeleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {deleteError && <p className="text-destructive text-sm">{deleteError}</p>}
    </div>
  );
}
