export interface JobPublisher {
  publish(jobId: string): Promise<void>;
}
