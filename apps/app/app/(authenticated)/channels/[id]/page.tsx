import { notFound } from "next/navigation";
import { getChannel } from "@/app/actions/channels";
import { ChannelForm } from "../channel-form";
import { GenerateIdeasButton } from "../generate-ideas-button";
import { DeleteChannelButton } from "./delete-channel-button";

export default async function EditChannelPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const channel = await getChannel(id).catch(() => null);
  if (!channel) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-8">
      <h1 className="font-semibold text-2xl">Edit channel</h1>
      <ChannelForm
        channelId={channel.id}
        defaultValues={{
          name: channel.name,
          niche: channel.niche,
          targetAudience: channel.targetAudience,
          contentStyle: channel.contentStyle,
          defaultVideoLength: channel.defaultVideoLength,
          customInstructions: channel.customInstructions ?? "",
        }}
      />
      <div className="border-t pt-6">
        <GenerateIdeasButton channelId={channel.id} />
      </div>
      <div className="border-t pt-6">
        <DeleteChannelButton
          channelId={channel.id}
          channelName={channel.name}
        />
      </div>
    </div>
  );
}
