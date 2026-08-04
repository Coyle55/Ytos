# Idea Generation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let a user generate real, LLM-produced content ideas for a channel, review them on a new Content page, and approve the ones worth pursuing — proving out the async job-queue architecture every later pipeline stage will reuse.

**Architecture:** A new `packages/jobs` owns a thin `JobPublisher` interface with two implementations — `QStashJobPublisher` (real, used once QStash credentials exist) and `LocalJobPublisher` (calls the same job-processing function in-process) — selected automatically by whether `QSTASH_TOKEN` is set. A new `packages/ai` gets a thin `AIProvider` interface (`generateIdeas` only) implemented against Vercel AI Gateway via the `ai` SDK. `ContentItem`/`Idea`/`Job` Prisma models extend Plan 1's schema.

**Tech Stack:** Next.js App Router, TypeScript, Prisma, `ai` SDK v6 (Vercel AI Gateway), `@upstash/qstash`, Vitest, bun.

**This is plan 2 of several**, building on Plan 1 ("Foundation & Channel Management", already merged/in review). It covers spec milestone M2 from `docs/superpowers/specs/2026-08-04-phase1-content-pipeline-design.md`, scoped per `docs/superpowers/specs/2026-08-04-idea-generation-design.md`. Research/Outline/Script/Fact-Check auto-chaining is Plan 3.

## Global Constraints

- No `Workspace`/roles — `ContentItem`/`Idea`/`Job` are scoped by `userId` the same way `Channel` is (spec: idea-generation design §4).
- `AIProvider` has exactly one method in this plan (`generateIdeas`) and exactly one implementation (`GatewayAIProvider`) — no registry, no dynamic model routing (design §5).
- `JobPublisher` has exactly one interface and exactly two implementations (`QStashJobPublisher`, `LocalJobPublisher`), selected by `process.env.QSTASH_TOKEN` presence — not a registry, not speculative extensibility (design §6).
- Approving an idea sets `Idea.approved = true` only. It must NOT enqueue Research or touch `ContentItem.currentStage`/`pipelineStatus` — that auto-chain is explicitly out of scope for this plan (design §1).
- Idempotency: every job handler atomically claims its `Job` row (`UPDATE ... WHERE status='QUEUED'`) before doing any work, so redelivery/re-invocation is a safe no-op once a job is `RUNNING` or `SUCCEEDED` (design §6).
- Monorepo file convention: workspace packages keep files flat at the package root (e.g. `packages/database/index.ts`, not `packages/database/src/index.ts`) — follow this for the two new packages in this plan, not a `src/` layout.
- Package manager is `bun` throughout. Strict TypeScript, no `any`.
- Node version: run `nvm use 22.12.0` (`.nvmrc` present) before any `bun`/`npx` command.
- Real Neon/Clerk/QStash/AI-Gateway-billing credentials are still not configured in this environment (deliberately deferred by the project owner). The local dev Postgres container from Plan 1 (`postgresql://postgres:devpassword@localhost:5433/ytos_phase1`, in `packages/database/.env`) is used for all schema/test work. `LocalJobPublisher` is what makes the feature fully exercisable without real QStash; real `GatewayAIProvider` calls are exercised only through mocked unit tests until AI Gateway billing is added — this is expected, not a gap to fix in this plan.

---

### Task A: `ContentItem`/`Idea`/`Job` Prisma models

**Files:**
- Modify: `packages/database/prisma/schema.prisma`

**Interfaces:**
- Consumes: the existing `User`/`Channel` models from Plan 1.
- Produces: `database.contentItem`, `database.idea`, `database.job` (Prisma Client models); enums `PipelineStage`, `PipelineStatus`, `JobStage`, `JobStatus` — consumed by every later task in this plan.

- [ ] **Step 1: Add the relation field to `Channel`**

Open `packages/database/prisma/schema.prisma`. Find the existing `Channel` model and add a back-relation field (anywhere in the model body, conventionally near the other relation fields):

```prisma
  contentItems ContentItem[]
```

- [ ] **Step 2: Append the new models and enums**

Add the following at the end of the file:

```prisma
enum PipelineStage {
  IDEA
  RESEARCH
  OUTLINE
  SCRIPT
  FACT_CHECK
  VOICE
}

enum PipelineStatus {
  PENDING
  PROCESSING
  COMPLETED
  FAILED
}

model ContentItem {
  id             String          @id @default(cuid())
  userId         String
  channelId      String
  channel        Channel         @relation(fields: [channelId], references: [id], onDelete: Cascade)
  title          String
  currentStage   PipelineStage   @default(IDEA)
  pipelineStatus PipelineStatus  @default(PENDING)
  failedStage    PipelineStage?
  createdAt      DateTime        @default(now())
  updatedAt      DateTime        @updatedAt

  idea Idea?
  jobs Job[]

  @@index([userId])
  @@index([channelId])
}

model Idea {
  id            String      @id @default(cuid())
  contentItemId String      @unique
  contentItem   ContentItem @relation(fields: [contentItemId], references: [id], onDelete: Cascade)
  title         String
  description   String
  approved      Boolean     @default(false)
  createdAt     DateTime    @default(now())
}

enum JobStage {
  IDEA
  RESEARCH
  OUTLINE
  SCRIPT
  FACT_CHECK
  VOICE
}

enum JobStatus {
  QUEUED
  RUNNING
  SUCCEEDED
  FAILED
}

model Job {
  id               String        @id @default(cuid())
  userId           String
  channelId        String?
  contentItemId    String?
  contentItem      ContentItem?  @relation(fields: [contentItemId], references: [id], onDelete: SetNull)
  stage            JobStage
  status           JobStatus     @default(QUEUED)
  attempt          Int           @default(1)
  idempotencyKey   String        @unique
  provider         String?
  model            String?
  inputTokens      Int?
  outputTokens     Int?
  latencyMs        Int?
  estimatedCostUsd Decimal?      @db.Decimal(10, 6)
  error            String?
  payload          Json
  result           Json?
  createdAt        DateTime      @default(now())
  updatedAt        DateTime      @updatedAt

  @@index([userId])
  @@index([contentItemId])
  @@index([status])
}
```

`PipelineStage` and `JobStage` are separate enums with identical members today — `Job.stage` needs `IDEA` as a valid value independent of `ContentItem.currentStage`, and coupling them into one shared enum now would be premature (see design doc §4).

- [ ] **Step 3: Generate and apply the migration**

```bash
cd packages/database
nvm use 22.12.0
bunx prisma migrate dev --name add_content_items_and_jobs
```

Expected: a new `packages/database/prisma/migrations/<timestamp>_add_content_items_and_jobs/migration.sql` is created and applied cleanly against the local dev database (no drift prompts — Plan 1 already left this database on a real migration history).

- [ ] **Step 4: Verify**

```bash
bunx prisma studio
```

Confirm `ContentItem`, `Idea`, and `Job` tables exist with the columns above. Stop Prisma Studio once confirmed.

- [ ] **Step 5: Commit**

```bash
git add packages/database/prisma/schema.prisma packages/database/prisma/migrations
git commit -m "feat: add ContentItem, Idea, and Job models"
```

---

### Task B: `packages/ai` — `AIProvider` and idea generation

**Files:**
- Modify: `packages/ai/package.json` (check current contents first — see Step 1)
- Create: `packages/ai/types.ts`
- Create: `packages/ai/prompts/idea-generation.ts`
- Create: `packages/ai/gateway-provider.ts`
- Create: `packages/ai/index.ts`
- Test: `packages/ai/gateway-provider.test.ts`
- Create: `packages/ai/vitest.config.mts` (if one doesn't already exist)

**Interfaces:**
- Produces: `AIProvider` (interface), `GenerateIdeasInput`, `IdeaDraft`, `AIUsage` (types), `aiProvider` (the exported `GatewayAIProvider` instance), `buildIdeaGenerationPrompt(input): string` — consumed by Task C's job processor.

- [ ] **Step 1: Inspect the current package**

```bash
cat packages/ai/package.json
ls packages/ai
```

This package currently ships as a next-forge placeholder (chat-UI-oriented demo code, if any exists) with `ai`, `@ai-sdk/openai`, `zod` already installed as dependencies, but likely no `main`/`types` fields pointing at an entry file. Compare against `packages/database/package.json` (`"main": "./index.ts", "types": "./index.ts"`) and add matching `main`/`types` fields to `packages/ai/package.json` pointing at `./index.ts`. Delete any existing placeholder demo files that aren't part of this task (chat components, etc.) — this plan only needs `generateIdeas`.

- [ ] **Step 2: Write the shared types**

```typescript
// packages/ai/types.ts
export interface AIUsage {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostUsd: number;
}

export interface IdeaDraft {
  title: string;
  description: string;
}

export interface ChannelProfile {
  name: string;
  niche: string;
  targetAudience: string;
  contentStyle: string;
  customInstructions: string | null;
}

export interface GenerateIdeasInput {
  channel: ChannelProfile;
  prompt?: string;
  count: number;
}

export interface AIProvider {
  generateIdeas(input: GenerateIdeasInput): Promise<{ ideas: IdeaDraft[]; usage: AIUsage }>;
}
```

- [ ] **Step 3: Write the prompt builder**

```typescript
// packages/ai/prompts/idea-generation.ts
import type { GenerateIdeasInput } from '../types';

export function buildIdeaGenerationPrompt(input: GenerateIdeasInput): string {
  const { channel, prompt, count } = input;
  const lines = [
    'You are a content strategist generating video ideas for a content channel.',
    '',
    'Channel profile:',
    `- Name: ${channel.name}`,
    `- Niche: ${channel.niche}`,
    `- Target audience: ${channel.targetAudience}`,
    `- Content style: ${channel.contentStyle}`,
  ];

  if (channel.customInstructions) {
    lines.push(`- Additional instructions: ${channel.customInstructions}`);
  }

  if (prompt) {
    lines.push('', `Additional guidance from the creator: ${prompt}`);
  }

  lines.push(
    '',
    `Generate exactly ${count} distinct video ideas for this channel. Each idea must have a`,
    'short, compelling title and a 1-2 sentence description of what the video would cover.',
    'Avoid generic or interchangeable ideas — each one should be clearly different from the others.'
  );

  return lines.join('\n');
}
```

- [ ] **Step 4: Write the failing test**

```typescript
// packages/ai/gateway-provider.test.ts
import { describe, it, expect, vi } from 'vitest';
import { generateObject } from 'ai';
import { GatewayAIProvider } from './gateway-provider';

vi.mock('ai', () => ({
  generateObject: vi.fn(),
}));

describe('GatewayAIProvider.generateIdeas', () => {
  it('returns ideas and usage from the AI SDK response', async () => {
    vi.mocked(generateObject).mockResolvedValue({
      object: {
        ideas: [
          { title: 'Idea One', description: 'Description one.' },
          { title: 'Idea Two', description: 'Description two.' },
        ],
      },
      usage: { inputTokens: 500, outputTokens: 200 },
    } as never);

    const provider = new GatewayAIProvider();
    const result = await provider.generateIdeas({
      channel: {
        name: 'Luxury Finance',
        niche: 'Personal finance for high earners',
        targetAudience: '25-40, urban professionals',
        contentStyle: 'High-end documentary',
        customInstructions: null,
      },
      count: 2,
    });

    expect(result.ideas).toHaveLength(2);
    expect(result.ideas[0].title).toBe('Idea One');
    expect(result.usage.provider).toBe('vercel-ai-gateway');
    expect(result.usage.inputTokens).toBe(500);
    expect(result.usage.outputTokens).toBe(200);
    expect(result.usage.estimatedCostUsd).toBeGreaterThan(0);
    expect(result.usage.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('passes the channel profile, extra prompt, and count into the prompt', async () => {
    vi.mocked(generateObject).mockResolvedValue({
      object: { ideas: [] },
      usage: { inputTokens: 0, outputTokens: 0 },
    } as never);

    const provider = new GatewayAIProvider();
    await provider.generateIdeas({
      channel: {
        name: 'Luxury Finance',
        niche: 'Personal finance for high earners',
        targetAudience: '25-40, urban professionals',
        contentStyle: 'High-end documentary',
        customInstructions: 'Always mention risk disclaimers.',
      },
      prompt: 'Focus on real estate',
      count: 5,
    });

    const callArgs = vi.mocked(generateObject).mock.calls[0][0];
    expect(callArgs.prompt).toContain('Luxury Finance');
    expect(callArgs.prompt).toContain('Focus on real estate');
    expect(callArgs.prompt).toContain('Always mention risk disclaimers.');
    expect(callArgs.prompt).toContain('5 distinct video ideas');
  });
});
```

- [ ] **Step 5: Set up the test runner if needed**

Check whether `packages/ai` already has a `vitest.config.mts` and a `"test"` script in `package.json`. If not, look at `packages/database`'s sibling packages that do have tests (e.g. compare `apps/api/vitest.config.mts`) for the base pattern and create a minimal `packages/ai/vitest.config.mts` — this package doesn't import `@repo/database` or `server-only`, so it should NOT need the `server-only` alias Task C's package will need; a plain Vitest Node environment config is enough. Add `"test": "NODE_ENV=test vitest run"` to `packages/ai/package.json`'s `scripts` if missing.

- [ ] **Step 6: Run the test to verify it fails**

```bash
cd packages/ai
nvm use 22.12.0
bun run test gateway-provider.test.ts
```

Expected: FAIL — `Cannot find module './gateway-provider'`.

- [ ] **Step 7: Write the provider implementation**

```typescript
// packages/ai/gateway-provider.ts
import { generateObject } from 'ai';
import { z } from 'zod';
import type { AIProvider, AIUsage, GenerateIdeasInput, IdeaDraft } from './types';
import { buildIdeaGenerationPrompt } from './prompts/idea-generation';

const IDEA_GENERATION_MODEL = 'anthropic/claude-sonnet-4.6';

const ideasSchema = z.object({
  ideas: z.array(
    z.object({
      title: z.string(),
      description: z.string(),
    })
  ),
});

// The AI SDK's `usage` field reports only token counts, not dollar cost —
// this table converts counts to an estimate. Keep in sync with
// https://vercel.com/docs/ai-gateway when adding models.
const MODEL_PRICING_USD_PER_MILLION_TOKENS: Record<string, { input: number; output: number }> = {
  'anthropic/claude-sonnet-4.6': { input: 3, output: 15 },
};

function estimateCostUsd(model: string, inputTokens: number, outputTokens: number): number {
  const pricing = MODEL_PRICING_USD_PER_MILLION_TOKENS[model];
  if (!pricing) {
    return 0;
  }
  return (inputTokens / 1_000_000) * pricing.input + (outputTokens / 1_000_000) * pricing.output;
}

export class GatewayAIProvider implements AIProvider {
  async generateIdeas(input: GenerateIdeasInput): Promise<{ ideas: IdeaDraft[]; usage: AIUsage }> {
    const startedAt = Date.now();
    const { object, usage } = await generateObject({
      model: IDEA_GENERATION_MODEL,
      schema: ideasSchema,
      prompt: buildIdeaGenerationPrompt(input),
    });
    const latencyMs = Date.now() - startedAt;
    const inputTokens = usage.inputTokens ?? 0;
    const outputTokens = usage.outputTokens ?? 0;

    return {
      ideas: object.ideas,
      usage: {
        provider: 'vercel-ai-gateway',
        model: IDEA_GENERATION_MODEL,
        inputTokens,
        outputTokens,
        latencyMs,
        estimatedCostUsd: estimateCostUsd(IDEA_GENERATION_MODEL, inputTokens, outputTokens),
      },
    };
  }
}
```

- [ ] **Step 8: Run the test to verify it passes**

```bash
cd packages/ai
bun run test gateway-provider.test.ts
```

Expected: both tests pass.

- [ ] **Step 9: Write the package entry point**

```typescript
// packages/ai/index.ts
export * from './types';
export * from './prompts/idea-generation';
export * from './gateway-provider';
import { GatewayAIProvider } from './gateway-provider';
import type { AIProvider } from './types';

export const aiProvider: AIProvider = new GatewayAIProvider();
```

- [ ] **Step 10: Verify the package typechecks**

```bash
cd packages/ai
bun run typecheck
```

Expected: no errors.

- [ ] **Step 11: Commit**

```bash
git add packages/ai
git commit -m "feat: add AIProvider interface and idea generation via AI Gateway"
```

---

### Task C: `packages/jobs` — publisher abstraction and idea-generation processor

**Files:**
- Create: `packages/jobs/package.json`
- Create: `packages/jobs/tsconfig.json`
- Create: `packages/jobs/vitest.config.mts`
- Create: `packages/jobs/types.ts`
- Create: `packages/jobs/local-publisher.ts`
- Create: `packages/jobs/qstash-publisher.ts`
- Create: `packages/jobs/processors/idea-generation.ts`
- Create: `packages/jobs/index.ts`
- Test: `packages/jobs/processors/idea-generation.test.ts`

**Interfaces:**
- Consumes: `database` from `@repo/database` (Task A's models), `aiProvider`/`GenerateIdeasInput` from `@repo/ai` (Task B).
- Produces: `JobPublisher` (interface), `jobPublisher` (the selected instance), `processIdeaGenerationJob(jobId: string): Promise<void>` — consumed by Task D (the QStash route) and Task E (server actions, via `jobPublisher`).

- [ ] **Step 1: Scaffold the package**

```bash
cat packages/database/tsconfig.json
```

Create `packages/jobs/tsconfig.json` matching that pattern (extending `@repo/typescript-config`).

```json
// packages/jobs/package.json
{
  "name": "@repo/jobs",
  "version": "0.0.0",
  "private": true,
  "main": "./index.ts",
  "types": "./index.ts",
  "scripts": {
    "test": "NODE_ENV=test vitest run",
    "typecheck": "tsc --noEmit --emitDeclarationOnly false"
  },
  "dependencies": {
    "@repo/ai": "workspace:*",
    "@repo/database": "workspace:*"
  },
  "devDependencies": {
    "@repo/typescript-config": "workspace:*",
    "@types/node": "25.3.5",
    "typescript": "^5.9.3",
    "vitest": "^4.0.18"
  }
}
```

(Match the exact `@types/node`/`typescript`/`vitest` versions already used by `packages/database`'s `package.json` rather than the placeholders above if they differ.)

```bash
nvm use 22.12.0
bun add @upstash/qstash --cwd packages/jobs
```

This adds `@upstash/qstash` at its current version — don't hand-pick a version number.

- [ ] **Step 2: Set up the test runner**

```bash
cat apps/api/vitest.config.mts
```

`packages/jobs`'s processor imports `@repo/database`, which imports `server-only` — the same problem Plan 1's Task 5 solved for `apps/api`. Create `packages/jobs/vitest.config.mts` with the equivalent `server-only` → `empty.js` alias.

```bash
bun install
```

- [ ] **Step 3: Write the shared types**

```typescript
// packages/jobs/types.ts
export interface JobPublisher {
  publish(jobId: string): Promise<void>;
}
```

- [ ] **Step 4: Write the failing tests**

```typescript
// packages/jobs/processors/idea-generation.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { database } from '@repo/database';
import { processIdeaGenerationJob } from './idea-generation';

const TEST_USER_ID = 'user_test_idea_gen';
const generateIdeasMock = vi.fn();

vi.mock('@repo/ai', () => ({
  aiProvider: {
    generateIdeas: (...args: unknown[]) => generateIdeasMock(...args),
  },
}));

describe('processIdeaGenerationJob', () => {
  let channelId: string;

  beforeEach(async () => {
    generateIdeasMock.mockReset();
    await database.user.upsert({
      where: { id: TEST_USER_ID },
      update: {},
      create: { id: TEST_USER_ID, email: 'idea-gen-test@example.com' },
    });
    const channel = await database.channel.create({
      data: {
        userId: TEST_USER_ID,
        name: 'Test Channel',
        niche: 'Testing',
        targetAudience: 'Testers',
        contentStyle: 'Direct',
        defaultVideoLength: 'MEDIUM',
      },
    });
    channelId = channel.id;
  });

  afterEach(async () => {
    await database.job.deleteMany({ where: { userId: TEST_USER_ID } });
    await database.contentItem.deleteMany({ where: { userId: TEST_USER_ID } });
    await database.channel.deleteMany({ where: { userId: TEST_USER_ID } });
  });

  it('creates ContentItem + Idea rows and marks the job succeeded', async () => {
    generateIdeasMock.mockResolvedValue({
      ideas: [
        { title: 'Idea A', description: 'About A' },
        { title: 'Idea B', description: 'About B' },
      ],
      usage: {
        provider: 'vercel-ai-gateway',
        model: 'anthropic/claude-sonnet-4.6',
        inputTokens: 100,
        outputTokens: 50,
        latencyMs: 200,
        estimatedCostUsd: 0.001,
      },
    });

    const job = await database.job.create({
      data: {
        userId: TEST_USER_ID,
        channelId,
        stage: 'IDEA',
        status: 'QUEUED',
        idempotencyKey: 'test-key-1',
        payload: { channelId, count: 2 },
      },
    });

    await processIdeaGenerationJob(job.id);

    const updatedJob = await database.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(updatedJob.status).toBe('SUCCEEDED');
    expect(updatedJob.inputTokens).toBe(100);

    const contentItems = await database.contentItem.findMany({
      where: { channelId },
      include: { idea: true },
    });
    expect(contentItems).toHaveLength(2);
    expect(contentItems.every((item) => item.currentStage === 'IDEA')).toBe(true);
    expect(contentItems.map((item) => item.idea?.title).sort()).toEqual(['Idea A', 'Idea B']);
  });

  it('is idempotent: re-invoking a SUCCEEDED job does not duplicate rows', async () => {
    generateIdeasMock.mockResolvedValue({
      ideas: [{ title: 'Idea A', description: 'About A' }],
      usage: {
        provider: 'vercel-ai-gateway',
        model: 'anthropic/claude-sonnet-4.6',
        inputTokens: 10,
        outputTokens: 5,
        latencyMs: 50,
        estimatedCostUsd: 0.0001,
      },
    });

    const job = await database.job.create({
      data: {
        userId: TEST_USER_ID,
        channelId,
        stage: 'IDEA',
        status: 'QUEUED',
        idempotencyKey: 'test-key-2',
        payload: { channelId, count: 1 },
      },
    });

    await processIdeaGenerationJob(job.id);
    await processIdeaGenerationJob(job.id); // redelivery

    expect(generateIdeasMock).toHaveBeenCalledTimes(1);
    const contentItems = await database.contentItem.findMany({ where: { channelId } });
    expect(contentItems).toHaveLength(1);
  });

  it('marks the job failed when the AI provider throws', async () => {
    generateIdeasMock.mockRejectedValue(new Error('provider exploded'));

    const job = await database.job.create({
      data: {
        userId: TEST_USER_ID,
        channelId,
        stage: 'IDEA',
        status: 'QUEUED',
        idempotencyKey: 'test-key-3',
        payload: { channelId, count: 1 },
      },
    });

    await processIdeaGenerationJob(job.id);

    const updatedJob = await database.job.findUniqueOrThrow({ where: { id: job.id } });
    expect(updatedJob.status).toBe('FAILED');
    expect(updatedJob.error).toContain('provider exploded');
  });
});
```

- [ ] **Step 5: Run the tests to verify they fail**

```bash
cd packages/jobs
bun run test processors/idea-generation.test.ts
```

Expected: FAIL — `Cannot find module './idea-generation'`.

- [ ] **Step 6: Write the processor**

```typescript
// packages/jobs/processors/idea-generation.ts
import { database } from '@repo/database';
import { aiProvider } from '@repo/ai';

interface IdeaGenerationPayload {
  channelId: string;
  prompt?: string;
  count: number;
}

export async function processIdeaGenerationJob(jobId: string): Promise<void> {
  const claimed = await database.job.updateMany({
    where: { id: jobId, status: 'QUEUED' },
    data: { status: 'RUNNING' },
  });

  if (claimed.count === 0) {
    return;
  }

  const job = await database.job.findUniqueOrThrow({ where: { id: jobId } });
  const payload = job.payload as unknown as IdeaGenerationPayload;

  try {
    const channel = await database.channel.findUniqueOrThrow({
      where: { id: payload.channelId },
    });

    const { ideas, usage } = await aiProvider.generateIdeas({
      channel: {
        name: channel.name,
        niche: channel.niche,
        targetAudience: channel.targetAudience,
        contentStyle: channel.contentStyle,
        customInstructions: channel.customInstructions,
      },
      prompt: payload.prompt,
      count: payload.count,
    });

    await database.$transaction(async (tx) => {
      const contentItemIds: string[] = [];

      for (const idea of ideas) {
        const contentItem = await tx.contentItem.create({
          data: {
            userId: job.userId,
            channelId: payload.channelId,
            title: idea.title,
            currentStage: 'IDEA',
            pipelineStatus: 'PENDING',
          },
        });
        await tx.idea.create({
          data: {
            contentItemId: contentItem.id,
            title: idea.title,
            description: idea.description,
          },
        });
        contentItemIds.push(contentItem.id);
      }

      await tx.job.update({
        where: { id: jobId },
        data: {
          status: 'SUCCEEDED',
          provider: usage.provider,
          model: usage.model,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          latencyMs: usage.latencyMs,
          estimatedCostUsd: usage.estimatedCostUsd,
          result: { contentItemIds },
        },
      });
    });
  } catch (error) {
    await database.job.update({
      where: { id: jobId },
      data: {
        status: 'FAILED',
        error: error instanceof Error ? error.message : 'Unknown error',
      },
    });
  }
}
```

- [ ] **Step 7: Run the tests to verify they pass**

```bash
cd packages/jobs
bun run test processors/idea-generation.test.ts
```

Expected: all 3 tests pass.

- [ ] **Step 8: Write the publishers**

```typescript
// packages/jobs/local-publisher.ts
import type { JobPublisher } from './types';
import { processIdeaGenerationJob } from './processors/idea-generation';

export class LocalJobPublisher implements JobPublisher {
  async publish(jobId: string): Promise<void> {
    await processIdeaGenerationJob(jobId);
  }
}
```

```typescript
// packages/jobs/qstash-publisher.ts
import { Client } from '@upstash/qstash';
import type { JobPublisher } from './types';

export class QStashJobPublisher implements JobPublisher {
  private client: Client;
  private targetUrl: string;

  constructor() {
    const token = process.env.QSTASH_TOKEN;
    if (!token) {
      throw new Error('QSTASH_TOKEN is not set');
    }
    this.client = new Client({ token });

    const apiUrl = process.env.NEXT_PUBLIC_API_URL;
    if (!apiUrl) {
      throw new Error('NEXT_PUBLIC_API_URL is not set');
    }
    this.targetUrl = `${apiUrl}/jobs/idea-generation`;
  }

  async publish(jobId: string): Promise<void> {
    await this.client.publishJSON({
      url: this.targetUrl,
      body: { jobId },
      headers: { 'Upstash-Deduplication-Id': jobId },
    });
  }
}
```

- [ ] **Step 9: Write the package entry point**

```typescript
// packages/jobs/index.ts
export * from './types';
export * from './processors/idea-generation';
import type { JobPublisher } from './types';
import { LocalJobPublisher } from './local-publisher';
import { QStashJobPublisher } from './qstash-publisher';

export const jobPublisher: JobPublisher = process.env.QSTASH_TOKEN
  ? new QStashJobPublisher()
  : new LocalJobPublisher();
```

- [ ] **Step 10: Verify the package typechecks**

```bash
cd packages/jobs
bun run typecheck
```

Expected: no errors.

- [ ] **Step 11: Commit**

```bash
git add packages/jobs bun.lock
git commit -m "feat: add JobPublisher abstraction and idea-generation processor"
```

---

### Task D: QStash webhook route for idea generation

**Files:**
- Modify: `apps/api/package.json` (add `@repo/jobs` and `@upstash/qstash` dependencies)
- Create: `apps/api/app/jobs/idea-generation/route.ts`
- Test: `apps/api/app/jobs/idea-generation/route.test.ts`

**Interfaces:**
- Consumes: `processIdeaGenerationJob` from `@repo/jobs` (Task C).
- Produces: `POST /jobs/idea-generation` — the real QStash publish target, consumed by `QStashJobPublisher` (Task C) once real QStash credentials exist.

- [ ] **Step 1: Add dependencies**

```bash
nvm use 22.12.0
bun add @repo/jobs@workspace:* @upstash/qstash --cwd apps/api
```

- [ ] **Step 2: Write the failing tests**

```typescript
// apps/api/app/jobs/idea-generation/route.test.ts
import { describe, it, expect, vi } from 'vitest';

const processIdeaGenerationJobMock = vi.fn();

vi.mock('@repo/jobs', () => ({
  processIdeaGenerationJob: (...args: unknown[]) => processIdeaGenerationJobMock(...args),
}));

vi.mock('@upstash/qstash', () => ({
  Receiver: vi.fn().mockImplementation(() => ({
    verify: vi.fn().mockResolvedValue(true),
  })),
}));

process.env.QSTASH_CURRENT_SIGNING_KEY = 'sig_test_current';
process.env.QSTASH_NEXT_SIGNING_KEY = 'sig_test_next';

import { POST } from './route';

describe('POST /jobs/idea-generation', () => {
  it('processes the job when a signature is present', async () => {
    processIdeaGenerationJobMock.mockResolvedValue(undefined);

    const request = new Request('http://localhost/jobs/idea-generation', {
      method: 'POST',
      headers: { 'upstash-signature': 'valid-signature' },
      body: JSON.stringify({ jobId: 'job_123' }),
    });

    const response = await POST(request);

    expect(response.status).toBe(200);
    expect(processIdeaGenerationJobMock).toHaveBeenCalledWith('job_123');
  });

  it('rejects a request with no signature header', async () => {
    const request = new Request('http://localhost/jobs/idea-generation', {
      method: 'POST',
      body: JSON.stringify({ jobId: 'job_123' }),
    });

    const response = await POST(request);

    expect(response.status).toBe(400);
    expect(processIdeaGenerationJobMock).not.toHaveBeenCalled();
  });
});
```

Before relying on the mocked `Receiver` above: check whether `@upstash/qstash`'s `Receiver` (or a `Signer`) exposes a way to construct a real, validly-signed request body/signature pair synchronously for testing — similar to how `svix`'s `Webhook.sign()` was used for a real-signature test in Plan 1's Clerk webhook task. If it does, prefer a real-signature test (covering actual `verify()` correctness) over the fully-mocked `Receiver` shown above, and add a third test asserting an invalid/tampered signature is rejected with 400. If no such synchronous local-signing helper exists, the mocked-`Receiver` version above is an acceptable fallback — it still verifies the route's own logic (header gating, delegation to the processor) even though it doesn't exercise real QStash cryptography.

- [ ] **Step 3: Run the tests to verify they fail**

```bash
cd apps/api
bun run test app/jobs/idea-generation/route.test.ts
```

Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 4: Write the route**

```typescript
// apps/api/app/jobs/idea-generation/route.ts
import { Receiver } from '@upstash/qstash';
import { processIdeaGenerationJob } from '@repo/jobs';

export async function POST(request: Request) {
  const signingKey = process.env.QSTASH_CURRENT_SIGNING_KEY;
  const nextSigningKey = process.env.QSTASH_NEXT_SIGNING_KEY;

  if (!signingKey || !nextSigningKey) {
    return new Response('QStash signing keys not configured', { status: 500 });
  }

  const signature = request.headers.get('upstash-signature');
  if (!signature) {
    return new Response('Missing signature', { status: 400 });
  }

  const body = await request.text();
  const receiver = new Receiver({ currentSigningKey: signingKey, nextSigningKey });

  const isValid = await receiver.verify({ signature, body });
  if (!isValid) {
    return new Response('Invalid signature', { status: 400 });
  }

  const { jobId } = JSON.parse(body) as { jobId: string };
  await processIdeaGenerationJob(jobId);

  return new Response('OK', { status: 200 });
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
cd apps/api
bun run test app/jobs/idea-generation/route.test.ts
```

Expected: both (or three, if you added the real-signature test) pass.

- [ ] **Step 6: Commit**

```bash
git add apps/api
git commit -m "feat: add QStash webhook route for idea generation"
```

---

### Task E: `apps/app` server actions for content

**Files:**
- Modify: `apps/app/package.json` (add `@repo/jobs` dependency)
- Create: `apps/app/app/actions/content.ts`
- Test: `apps/app/app/actions/content.test.ts`

**Interfaces:**
- Consumes: `database` from `@repo/database`, `auth` from `@repo/auth/server`, `jobPublisher` from `@repo/jobs` (Task C).
- Produces: `generateIdeas(channelId, opts): Promise<{ jobId: string }>`, `listContentItems(): Promise<ContentItemWithIdea[]>`, `approveIdea(contentItemId): Promise<void>` — consumed by Task F's UI.

- [ ] **Step 1: Add the dependency**

```bash
nvm use 22.12.0
bun add @repo/jobs@workspace:* --cwd apps/app
```

- [ ] **Step 2: Write the failing tests**

```typescript
// apps/app/app/actions/content.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { database } from '@repo/database';
import { generateIdeas, listContentItems, approveIdea } from './content';

const TEST_USER_ID = 'user_test_content_actions';
const OTHER_USER_ID = 'user_test_content_actions_other';
const publishMock = vi.fn();

vi.mock('@repo/auth/server', () => ({
  auth: vi.fn().mockResolvedValue({ userId: TEST_USER_ID }),
}));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@repo/jobs', () => ({
  jobPublisher: { publish: (...args: unknown[]) => publishMock(...args) },
}));

describe('content server actions', () => {
  let channelId: string;

  beforeEach(async () => {
    publishMock.mockReset();
    await database.user.upsert({
      where: { id: TEST_USER_ID },
      update: {},
      create: { id: TEST_USER_ID, email: 'content-actions-test@example.com' },
    });
    const channel = await database.channel.create({
      data: {
        userId: TEST_USER_ID,
        name: 'Test Channel',
        niche: 'Testing',
        targetAudience: 'Testers',
        contentStyle: 'Direct',
        defaultVideoLength: 'MEDIUM',
      },
    });
    channelId = channel.id;
  });

  afterEach(async () => {
    await database.job.deleteMany({ where: { userId: TEST_USER_ID } });
    await database.contentItem.deleteMany({ where: { userId: TEST_USER_ID } });
    await database.channel.deleteMany({ where: { userId: TEST_USER_ID } });
  });

  it('generateIdeas creates a Job and publishes it', async () => {
    const { jobId } = await generateIdeas(channelId, { count: 3 });

    expect(publishMock).toHaveBeenCalledWith(jobId);
    const job = await database.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe('QUEUED');
    expect(job.stage).toBe('IDEA');
    expect((job.payload as { count: number }).count).toBe(3);
  });

  it('generateIdeas throws for a channel it does not own', async () => {
    await database.user.upsert({
      where: { id: OTHER_USER_ID },
      update: {},
      create: { id: OTHER_USER_ID, email: 'content-actions-other@example.com' },
    });
    const otherChannel = await database.channel.create({
      data: {
        userId: OTHER_USER_ID,
        name: 'Not Mine',
        niche: 'Niche',
        targetAudience: 'Audience',
        contentStyle: 'Style',
        defaultVideoLength: 'MEDIUM',
      },
    });

    await expect(generateIdeas(otherChannel.id)).rejects.toThrow('Channel not found');
    await database.channel.delete({ where: { id: otherChannel.id } });
  });

  it("listContentItems returns only the authenticated user's items with their idea", async () => {
    const contentItem = await database.contentItem.create({
      data: { userId: TEST_USER_ID, channelId, title: 'Idea title', currentStage: 'IDEA' },
    });
    await database.idea.create({
      data: { contentItemId: contentItem.id, title: 'Idea title', description: 'Idea body' },
    });

    const items = await listContentItems();

    expect(items).toHaveLength(1);
    expect(items[0].idea?.title).toBe('Idea title');
  });

  it('approveIdea sets Idea.approved to true', async () => {
    const contentItem = await database.contentItem.create({
      data: { userId: TEST_USER_ID, channelId, title: 'Idea title', currentStage: 'IDEA' },
    });
    await database.idea.create({
      data: { contentItemId: contentItem.id, title: 'Idea title', description: 'Idea body' },
    });

    await approveIdea(contentItem.id);

    const idea = await database.idea.findUniqueOrThrow({
      where: { contentItemId: contentItem.id },
    });
    expect(idea.approved).toBe(true);
  });

  it('approveIdea throws for a content item it does not own', async () => {
    await database.user.upsert({
      where: { id: OTHER_USER_ID },
      update: {},
      create: { id: OTHER_USER_ID, email: 'content-actions-other@example.com' },
    });
    const otherChannel = await database.channel.create({
      data: {
        userId: OTHER_USER_ID,
        name: 'Not Mine',
        niche: 'Niche',
        targetAudience: 'Audience',
        contentStyle: 'Style',
        defaultVideoLength: 'MEDIUM',
      },
    });
    const otherContentItem = await database.contentItem.create({
      data: {
        userId: OTHER_USER_ID,
        channelId: otherChannel.id,
        title: 'Not mine',
        currentStage: 'IDEA',
      },
    });

    await expect(approveIdea(otherContentItem.id)).rejects.toThrow('Content item not found');

    await database.contentItem.delete({ where: { id: otherContentItem.id } });
    await database.channel.delete({ where: { id: otherChannel.id } });
  });
});
```

- [ ] **Step 3: Run the tests to verify they fail**

```bash
cd apps/app
bun run test app/actions/content.test.ts
```

Expected: FAIL — `Cannot find module './content'`.

- [ ] **Step 4: Write the server actions**

```typescript
// apps/app/app/actions/content.ts
'use server';

import { auth } from '@repo/auth/server';
import { revalidatePath } from 'next/cache';
import { database } from '@repo/database';
import { jobPublisher } from '@repo/jobs';

async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error('Unauthorized');
  }
  return userId;
}

export async function generateIdeas(
  channelId: string,
  opts: { prompt?: string; count?: number } = {}
): Promise<{ jobId: string }> {
  const userId = await requireUserId();
  const channel = await database.channel.findFirst({ where: { id: channelId, userId } });
  if (!channel) {
    throw new Error('Channel not found');
  }

  const count = opts.count ?? 5;
  const job = await database.job.create({
    data: {
      userId,
      channelId,
      stage: 'IDEA',
      status: 'QUEUED',
      idempotencyKey: crypto.randomUUID(),
      payload: { channelId, prompt: opts.prompt, count },
    },
  });

  await jobPublisher.publish(job.id);
  revalidatePath('/content');

  return { jobId: job.id };
}

export async function listContentItems() {
  const userId = await requireUserId();
  return database.contentItem.findMany({
    where: { userId },
    include: { idea: true, channel: { select: { name: true } } },
    orderBy: { createdAt: 'desc' },
  });
}

export async function approveIdea(contentItemId: string): Promise<void> {
  const userId = await requireUserId();
  const contentItem = await database.contentItem.findFirst({
    where: { id: contentItemId, userId },
  });
  if (!contentItem) {
    throw new Error('Content item not found');
  }

  await database.idea.update({
    where: { contentItemId },
    data: { approved: true },
  });

  revalidatePath('/content');
}
```

- [ ] **Step 5: Run the tests to verify they pass**

```bash
cd apps/app
bun run test app/actions/content.test.ts
```

Expected: all 5 tests pass.

- [ ] **Step 6: Commit**

```bash
git add apps/app/app/actions/content.ts apps/app/app/actions/content.test.ts apps/app/package.json bun.lock
git commit -m "feat: add content server actions"
```

---

### Task F: Content page and Generate Ideas UI

**Files:**
- Create: `apps/app/app/(authenticated)/content/page.tsx`
- Create: `apps/app/app/(authenticated)/content/approve-idea-button.tsx`
- Create: `apps/app/app/(authenticated)/channels/generate-ideas-button.tsx`
- Modify: `apps/app/app/(authenticated)/channels/[id]/page.tsx` (render the new button)
- Modify: `apps/app/app/(authenticated)/components/sidebar.tsx` (add "Content" nav item)

**Interfaces:**
- Consumes: `listContentItems`, `approveIdea`, `generateIdeas` from `@/app/actions/content` (Task E).

- [ ] **Step 1: Write the approve button**

```tsx
// apps/app/app/(authenticated)/content/approve-idea-button.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@repo/design-system/components/ui/button';
import { approveIdea } from '@/app/actions/content';

export function ApproveIdeaButton({ contentItemId }: { contentItemId: string }) {
  const router = useRouter();
  const [isApproving, setIsApproving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onApprove = async () => {
    setIsApproving(true);
    setError(null);
    try {
      await approveIdea(contentItemId);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsApproving(false);
    }
  };

  return (
    <div className="flex flex-col items-end gap-1">
      <Button onClick={onApprove} disabled={isApproving} size="sm">
        {isApproving ? 'Approving...' : 'Approve'}
      </Button>
      {error && <p className="text-destructive text-xs">{error}</p>}
    </div>
  );
}
```

- [ ] **Step 2: Write the Content page**

```tsx
// apps/app/app/(authenticated)/content/page.tsx
import { listContentItems } from '@/app/actions/content';
import { ApproveIdeaButton } from './approve-idea-button';

export default async function ContentPage() {
  const items = await listContentItems();

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-8">
      <h1 className="text-2xl font-semibold">Content</h1>
      {items.length === 0 ? (
        <p className="text-muted-foreground">
          No ideas yet. Generate some from a channel to get started.
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {items.map((item) => (
            <li key={item.id} className="space-y-2 p-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-muted-foreground text-sm">{item.channel.name}</p>
                  <p className="font-medium">{item.idea?.title ?? item.title}</p>
                  {item.idea?.description && (
                    <p className="text-muted-foreground text-sm">{item.idea.description}</p>
                  )}
                </div>
                {item.idea && !item.idea.approved && (
                  <ApproveIdeaButton contentItemId={item.id} />
                )}
                {item.idea?.approved && (
                  <span className="text-muted-foreground text-sm">Approved</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 3: Write the Generate Ideas button**

```tsx
// apps/app/app/(authenticated)/channels/generate-ideas-button.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@repo/design-system/components/ui/button';
import { Input } from '@repo/design-system/components/ui/input';
import { generateIdeas } from '@/app/actions/content';

export function GenerateIdeasButton({ channelId }: { channelId: string }) {
  const router = useRouter();
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const onGenerate = async () => {
    setIsGenerating(true);
    setError(null);
    try {
      await generateIdeas(channelId, { prompt: prompt || undefined, count: 5 });
      router.push('/content');
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-2 rounded-lg border p-4">
      <p className="font-medium text-sm">Generate ideas</p>
      <Input
        onChange={(e) => setPrompt(e.target.value)}
        placeholder='Optional: guide the ideas (e.g. "focus on real estate")'
        value={prompt}
      />
      <Button disabled={isGenerating} onClick={onGenerate}>
        {isGenerating ? 'Generating...' : 'Generate 5 ideas'}
      </Button>
      {error && <p className="text-destructive text-sm">{error}</p>}
    </div>
  );
}
```

- [ ] **Step 4: Wire the button into the channel edit page**

```bash
cat apps/app/app/\(authenticated\)/channels/\[id\]/page.tsx
```

This file already renders `ChannelForm` and (from a prior plan) a `DeleteChannelButton`. Add an import for `GenerateIdeasButton` from `../generate-ideas-button` and render `<GenerateIdeasButton channelId={channel.id} />` near the existing content — place it above or below the delete button, whichever reads more naturally given the current layout. Don't restructure the rest of the page.

- [ ] **Step 5: Add "Content" to the sidebar**

```bash
cat apps/app/app/\(authenticated\)/components/sidebar.tsx
```

Find the nav item array (currently `Dashboard` and `Channels` only, from Plan 1's Task 9). Add a `Content` entry with `href: '/content'`, positioned between `Dashboard` and `Channels` or after `Channels` — your judgment on the most natural order. Follow the exact same entry shape (icon, title, href) as the existing two items.

- [ ] **Step 6: Verify**

```bash
cd apps/app
bun run typecheck
bun run test
```

Expected: typecheck clean, full suite still passing (18 tests from Plan 1 + this plan's new tests).

Boot check (real Clerk keys still aren't configured, so this is a routing/typecheck check, not an interactive click-through — same pattern as Plan 1's UI tasks):

```bash
bun dev --filter app
```

Curl `/content` and confirm it redirects to `/sign-in` (307), same as `/channels`. Stop the server.

- [ ] **Step 7: Commit**

```bash
git add apps/app/app/\(authenticated\)/content apps/app/app/\(authenticated\)/channels/generate-ideas-button.tsx apps/app/app/\(authenticated\)/channels/\[id\]/page.tsx apps/app/app/\(authenticated\)/components/sidebar.tsx
git commit -m "feat: add Content page and Generate Ideas UI"
```

---

### Task G: Full-pipeline smoke test and wrap-up

**Files:** none (verification only, plus a temporary, uncommitted smoke script)

- [ ] **Step 1: Run the full test suite**

From the repo root (the worktree root, not any individual `apps/`/`packages/` subdirectory):

```bash
nvm use 22.12.0
DATABASE_URL="postgresql://postgres:devpassword@localhost:5433/ytos_phase1" bun run test
```

Expected: every test from this plan plus Plan 1 passes (validation, channel actions, webhook, AI provider, job processor, QStash route, content actions).

- [ ] **Step 2: Run lint**

```bash
bun run check
```

Expected: clean. Fix anything trivial it flags in files this plan touched.

- [ ] **Step 3: Repo-wide typecheck**

Run each workspace's `typecheck` script (there's no single `turbo run typecheck` task wired up yet, per Plan 1's final review — this remains a known gap, not something to fix here). Confirm `apps/app`, `apps/api`, `packages/database`, `packages/ai`, and `packages/jobs` are all clean.

- [ ] **Step 4: End-to-end smoke test via `LocalJobPublisher`**

This exercises the full local chain together — `generateIdeas` action → real `Job` row → `LocalJobPublisher.publish` → `processIdeaGenerationJob` → (mocked) AI call → real `ContentItem`/`Idea` rows — which Task E's tests (which mock `jobPublisher` entirely) and Task C's tests (which call the processor directly, not via the action) don't cover together.

Write a one-off Vitest file (not committed — delete it after the run), following the pattern of Plan 1's Task 10 smoke test:

```typescript
// apps/app/app/actions/smoke-idea-generation.test.ts (temporary)
import { describe, it, expect, vi } from 'vitest';
import { database } from '@repo/database';
import { generateIdeas, listContentItems, approveIdea } from './content';

const TEST_USER_ID = 'user_smoke_idea_gen';

vi.mock('@repo/auth/server', () => ({
  auth: vi.fn().mockResolvedValue({ userId: TEST_USER_ID }),
}));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));
vi.mock('@repo/ai', () => ({
  aiProvider: {
    generateIdeas: vi.fn().mockResolvedValue({
      ideas: Array.from({ length: 5 }, (_, i) => ({
        title: `Smoke Idea ${i + 1}`,
        description: `Description ${i + 1}`,
      })),
      usage: {
        provider: 'vercel-ai-gateway',
        model: 'anthropic/claude-sonnet-4.6',
        inputTokens: 100,
        outputTokens: 100,
        latencyMs: 100,
        estimatedCostUsd: 0.001,
      },
    }),
  },
}));

describe('idea generation smoke test', () => {
  it('generates 5 ideas end-to-end via LocalJobPublisher and approves one', async () => {
    await database.user.upsert({
      where: { id: TEST_USER_ID },
      update: {},
      create: { id: TEST_USER_ID, email: 'smoke-idea-gen@example.com' },
    });
    const channel = await database.channel.create({
      data: {
        userId: TEST_USER_ID,
        name: 'Smoke Channel',
        niche: 'Testing',
        targetAudience: 'Testers',
        contentStyle: 'Direct',
        defaultVideoLength: 'MEDIUM',
      },
    });

    const { jobId } = await generateIdeas(channel.id, { count: 5 });

    const job = await database.job.findUniqueOrThrow({ where: { id: jobId } });
    expect(job.status).toBe('SUCCEEDED'); // LocalJobPublisher runs synchronously

    const items = await listContentItems();
    expect(items).toHaveLength(5);

    await approveIdea(items[0].id);
    const approved = await database.idea.findUniqueOrThrow({
      where: { contentItemId: items[0].id },
    });
    expect(approved.approved).toBe(true);

    await database.job.deleteMany({ where: { userId: TEST_USER_ID } });
    await database.contentItem.deleteMany({ where: { userId: TEST_USER_ID } });
    await database.channel.deleteMany({ where: { userId: TEST_USER_ID } });
  });
});
```

Note this test does NOT mock `@repo/jobs` — it exercises the real `jobPublisher` singleton, which resolves to `LocalJobPublisher` since `QSTASH_TOKEN` isn't set in this environment, so `processIdeaGenerationJob` runs synchronously and the job is already `SUCCEEDED` by the time `generateIdeas` returns.

```bash
cd apps/app
DATABASE_URL="postgresql://postgres:devpassword@localhost:5433/ytos_phase1" bun run test app/actions/smoke-idea-generation.test.ts
```

Expected: 1/1 passing. Delete the file afterward — it's verification, not a deliverable.

- [ ] **Step 5: Final commit**

Only if Step 2 (lint) produced fixes; otherwise nothing to commit for this task.

```bash
git add -A
git commit -m "chore: idea generation smoke-tested end-to-end" --allow-empty
```
