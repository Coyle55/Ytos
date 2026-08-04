import Link from 'next/link';
import { listChannels } from '@/app/actions/channels';
import { Button } from '@repo/design-system/components/ui/button';

export default async function ChannelsPage() {
  const channels = await listChannels();

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Channels</h1>
        <Button asChild>
          <Link href="/channels/new">New channel</Link>
        </Button>
      </div>
      {channels.length === 0 ? (
        <p className="text-muted-foreground">No channels yet. Create your first one.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {channels.map((channel) => (
            <li key={channel.id} className="p-4 hover:bg-muted/50">
              <Link href={`/channels/${channel.id}`} className="flex items-center justify-between">
                <div>
                  <p className="font-medium">{channel.name}</p>
                  <p className="text-sm text-muted-foreground">{channel.niche}</p>
                </div>
                <span className="text-sm text-muted-foreground">{channel.defaultVideoLength}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
