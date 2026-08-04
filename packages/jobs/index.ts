export * from "./processors/idea-generation";
export * from "./types";

import { LocalJobPublisher } from "./local-publisher";
import { QStashJobPublisher } from "./qstash-publisher";
import type { JobPublisher } from "./types";

export const jobPublisher: JobPublisher = process.env.QSTASH_TOKEN
  ? new QStashJobPublisher()
  : new LocalJobPublisher();
