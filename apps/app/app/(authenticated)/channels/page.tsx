import { Button } from "@repo/design-system/components/ui/button";
import Link from "next/link";
import { listChannels } from "@/app/actions/channels";

export default async function ChannelsPage() {
  const channels = await listChannels();

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-8">
      <div className="flex items-center justify-between">
        <h1 className="font-semibold text-2xl">Channels</h1>
        <Button asChild>
          <Link href="/channels/new">New channel</Link>
        </Button>
      </div>
      {channels.length === 0 ? (
        <p className="text-muted-foreground">
          No channels yet. Create your first one.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {channels.map((channel) => (
            <li className="p-4 hover:bg-muted/50" key={channel.id}>
              <Link
                className="flex items-center justify-between"
                href={`/channels/${channel.id}`}
              >
                <div>
                  <p className="font-medium">{channel.name}</p>
                  <p className="text-muted-foreground text-sm">
                    {channel.niche}
                  </p>
                </div>
                <span className="text-muted-foreground text-sm">
                  {channel.defaultVideoLength}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
