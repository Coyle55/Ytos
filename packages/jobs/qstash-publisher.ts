import { Client } from "@upstash/qstash";
import type { JobPublisher } from "./types";

export class QStashJobPublisher implements JobPublisher {
  private readonly client: Client;
  private readonly targetUrl: string;

  constructor() {
    const token = process.env.QSTASH_TOKEN;
    if (!token) {
      throw new Error("QSTASH_TOKEN is not set");
    }
    this.client = new Client({ token });

    const apiUrl = process.env.NEXT_PUBLIC_API_URL;
    if (!apiUrl) {
      throw new Error("NEXT_PUBLIC_API_URL is not set");
    }
    this.targetUrl = `${apiUrl}/jobs/idea-generation`;
  }

  async publish(jobId: string): Promise<void> {
    await this.client.publishJSON({
      url: this.targetUrl,
      body: { jobId },
      headers: { "Upstash-Deduplication-Id": jobId },
    });
  }
}
