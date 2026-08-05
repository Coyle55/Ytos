import { processIdeaGenerationJob } from "@repo/jobs";
import { Receiver } from "@upstash/qstash";

export async function POST(request: Request) {
  const currentSigningKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;

  if (!(currentSigningKey && nextSigningKey)) {
    return new Response("QStash signing keys not configured", {
      status: 500,
    });
  }

  const signature = request.headers.get("upstash-signature");
  if (!signature) {
    return new Response("Missing signature", { status: 400 });
  }

  const body = await request.text();
  const receiver = new Receiver({ currentSigningKey, nextSigningKey });

  // `Receiver.verify()` resolves `false` in some cases but throws a
  // `SignatureError` in others (e.g. when neither the current nor the next
  // signing key validates the JWT) — both outcomes mean "invalid signature"
  // here, so both are treated as a 400 rather than letting a thrown error
  // surface as an unhandled 500.
  let isValid: boolean;
  try {
    isValid = await receiver.verify({ signature, body });
  } catch {
    isValid = false;
  }

  if (!isValid) {
    return new Response("Invalid signature", { status: 400 });
  }

  const { jobId } = JSON.parse(body) as { jobId: string };
  await processIdeaGenerationJob(jobId);

  return new Response("OK", { status: 200 });
}
