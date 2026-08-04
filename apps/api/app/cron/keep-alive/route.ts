import { database } from "@repo/database";

// Pings the database with a trivial query to keep the connection warm and
// prevent a serverless Postgres provider (e.g. Neon) from idling/cold-starting.
export const GET = async () => {
  await database.$queryRaw`SELECT 1`;

  return new Response("OK", { status: 200 });
};
