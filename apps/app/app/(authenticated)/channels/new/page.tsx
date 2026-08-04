import { ChannelForm } from '../channel-form';

export default function NewChannelPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 p-8">
      <h1 className="text-2xl font-semibold">New channel</h1>
      <ChannelForm />
    </div>
  );
}
