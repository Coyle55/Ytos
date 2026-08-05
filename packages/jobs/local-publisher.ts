import { processIdeaGenerationJob } from "./processors/idea-generation";
import type { JobPublisher } from "./types";

export class LocalJobPublisher implements JobPublisher {
  async publish(jobId: string): Promise<void> {
    await processIdeaGenerationJob(jobId);
  }
}
