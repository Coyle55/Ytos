import { listContentItems } from "@/app/actions/content";
import { ApproveIdeaButton } from "./approve-idea-button";

export default async function ContentPage() {
  const items = await listContentItems();

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-8">
      <h1 className="font-semibold text-2xl">Content</h1>
      {items.length === 0 ? (
        <p className="text-muted-foreground">
          No ideas yet. Generate some from a channel to get started.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((item) => (
            <li className="space-y-2 p-4" key={item.id}>
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-muted-foreground text-sm">
                    {item.channel.name}
                  </p>
                  <p className="font-medium">
                    {item.idea?.title ?? item.title}
                  </p>
                  {item.idea?.description && (
                    <p className="text-muted-foreground text-sm">
                      {item.idea.description}
                    </p>
                  )}
                </div>
                {item.idea && !item.idea.approved && (
                  <ApproveIdeaButton contentItemId={item.id} />
                )}
                {item.idea?.approved && (
                  <span className="text-muted-foreground text-sm">
                    Approved
                  </span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
