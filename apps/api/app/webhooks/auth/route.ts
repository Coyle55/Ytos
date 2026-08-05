import { database } from "@repo/database";
import { headers } from "next/headers";
import { Webhook } from "svix";

interface ClerkUserEvent {
  data: {
    id: string;
    email_addresses: { id: string; email_address: string }[];
    primary_email_address_id: string;
  };
  type: "user.created" | "user.updated" | "user.deleted";
}

export async function POST(request: Request) {
  const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return new Response("Webhook secret not configured", { status: 500 });
  }

  const headerPayload = await headers();
  const svixId = headerPayload.get("svix-id");
  const svixTimestamp = headerPayload.get("svix-timestamp");
  const svixSignature = headerPayload.get("svix-signature");

  if (!(svixId && svixTimestamp && svixSignature)) {
    return new Response("Missing svix headers", { status: 400 });
  }

  const body = await request.text();
  const webhook = new Webhook(webhookSecret);

  let event: ClerkUserEvent;
  try {
    event = webhook.verify(body, {
      "svix-id": svixId,
      "svix-timestamp": svixTimestamp,
      "svix-signature": svixSignature,
    }) as ClerkUserEvent;
  } catch {
    return new Response("Invalid signature", { status: 400 });
  }

  if (event.type === "user.created" || event.type === "user.updated") {
    const primaryEmail = event.data.email_addresses.find(
      (email) => email.id === event.data.primary_email_address_id
    );

    if (primaryEmail) {
      await database.user.upsert({
        where: { id: event.data.id },
        update: { email: primaryEmail.email_address },
        create: { id: event.data.id, email: primaryEmail.email_address },
      });
    }
  }

  if (event.type === "user.deleted") {
    await database.user.deleteMany({ where: { id: event.data.id } });
  }

  return new Response("OK", { status: 200 });
}
