# Phase 1 Design: Autonomous Content Studio — Idea-to-Voice Pipeline

Status: Draft for review
Owner: Carson
Date: 2026-08-04

## 1. Objective

Validate the end-to-end creator workflow — not build a broad SaaS foundation. A single user
configures one channel, generates ideas, and pushes one idea through Research → Outline →
Script → Fact Check → Voice, with the ability to review, edit, regenerate, and retry at every
stage, ending in a downloadable narration audio file.

Everything not required to prove that loop is deferred. See §11 Non-Goals.

## 2. Success Criteria

Phase 1 is done when:

1. A channel can be configured in under a minute (6 fields, no scheduling/voice-select/country).
2. Five distinct ideas can be generated from a channel profile + optional prompt.
3. One idea can proceed through research, outline, script, fact-check, and voice generation.
4. Each stage can be reviewed, edited, regenerated, and retried independently.
5. A usable narration audio file can be downloaded.
6. The pipeline is idempotent — QStash's at-least-once delivery never duplicates records.
7. Failed jobs are observable (Jobs page) and recoverable (Retry).

## 3. Foundation

next-forge Turborepo scaffold, trimmed to what this phase uses:

- **Keep**: `apps/app` (the product), `apps/api` (QStash webhook receivers), `packages/database`
  (Prisma + Neon), `packages/auth` (Clerk), `packages/design-system` (shadcn/ui), `packages/ai`
  (new — provider abstraction), `packages/storage` (Vercel Blob), `packages/observability`
  (structured logging).
- **Removed/unused this phase**: `apps/web` (marketing), `payments`, `cms`, `analytics`
  (PostHog/GA), `feature-flags`, `internationalization`, `notifications`, `collaboration`,
  `webhooks` (outbound/Svix — inbound Clerk webhook stays), `security`/`rate-limit` unless a
  concrete abuse case shows up. Deleting the app/package directories keeps the repo honest about
  what's actually built; re-added when their feature is built, not before.

No Workspace/WorkspaceMember/roles. All records are scoped directly by `userId` (Clerk user id).
**How this stays addable later**: every root entity (`Channel`) hangs directly off `User` via a
single `userId` FK — nothing else assumes single-tenancy. Introducing `Workspace` later is one
migration: insert `Workspace` between `User` and `Channel`, backfill one workspace per existing
user, repoint the FK. No other model needs to change.

## 4. Folder Structure

```
apps/
  app/                        # authenticated dashboard (Next.js App Router)
    app/
      (dashboard)/
        dashboard/page.tsx
        channels/[..]
        content/[..]          # "Content" nav — ContentItem list + pipeline detail view
        jobs/page.tsx
        settings/page.tsx
      actions/                # server actions: channels.ts, ideas.ts, pipeline.ts, jobs.ts
  api/
    app/
      jobs/
        idea-generation/route.ts
        research/route.ts
        outline/route.ts
        script/route.ts
        fact-check/route.ts
        voice/route.ts
      webhooks/auth/route.ts  # Clerk user sync (next-forge default)
packages/
  ai/
    src/
      types.ts                # AIProvider interface + I/O types
      gateway-provider.ts      # single implementation
      prompts/                 # prompt templates per stage
      index.ts
  database/
    prisma/schema.prisma
  auth/
  design-system/
  storage/
  observability/
```

## 5. Data Model

Single-user scoped (no Workspace). Stage outputs (Research, Outline, Script, Fact Check,
Generated Assets) are **versioned** rows, not overwritten in place — see §7.

```prisma
model User {
  id        String    @id                 // Clerk user id
  email     String    @unique
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  channels  Channel[]
}

enum VideoLength { SHORT MEDIUM LONG }     // ~30-60s / ~5min / ~10-15min

model Channel {
  id                 String       @id @default(cuid())
  userId             String
  user               User         @relation(fields: [userId], references: [id])
  name               String
  niche              String
  targetAudience     String
  contentStyle       String
  defaultVideoLength VideoLength  @default(MEDIUM)
  customInstructions String?
  createdAt          DateTime     @default(now())
  updatedAt          DateTime     @updatedAt
  contentItems       ContentItem[]

  @@index([userId])
}

enum PipelineStage  { IDEA RESEARCH OUTLINE SCRIPT FACT_CHECK VOICE }
enum PipelineStatus { PENDING PROCESSING COMPLETED FAILED }

model ContentItem {
  id             String          @id @default(cuid())
  userId         String
  channelId      String
  channel        Channel         @relation(fields: [channelId], references: [id])
  title          String
  currentStage   PipelineStage   @default(IDEA)
  pipelineStatus PipelineStatus  @default(PENDING)
  failedStage    PipelineStage?
  createdAt      DateTime        @default(now())
  updatedAt      DateTime        @updatedAt

  idea              Idea?
  researchDocuments ResearchDocument[]
  outlines          Outline[]
  scripts           Script[]
  factCheckReports  FactCheckReport[]
  generatedAssets   GeneratedAsset[]
  jobs              Job[]

  @@index([userId])
  @@index([channelId])
}

model Idea {
  id            String       @id @default(cuid())
  contentItemId String       @unique
  contentItem   ContentItem  @relation(fields: [contentItemId], references: [id])
  title         String
  description   String
  approved      Boolean      @default(false)
  createdAt     DateTime     @default(now())
}

// Shared shape across Research / Outline / Script / FactCheckReport:
// version + isCurrent + isStale + editedByUser, unique on (contentItemId, version).

model ResearchDocument {
  id             String      @id @default(cuid())
  contentItemId  String
  contentItem    ContentItem @relation(fields: [contentItemId], references: [id])
  version        Int
  isCurrent      Boolean     @default(true)
  isStale        Boolean     @default(false)
  editedByUser   Boolean     @default(false)
  keyFacts       Json
  sources        Json
  counterpoints  Json
  timeline       Json
  statistics     Json
  claimsToVerify Json
  createdAt      DateTime    @default(now())

  @@unique([contentItemId, version])
}

model Outline {
  id            String      @id @default(cuid())
  contentItemId String
  contentItem   ContentItem @relation(fields: [contentItemId], references: [id])
  version       Int
  isCurrent     Boolean     @default(true)
  isStale       Boolean     @default(false)
  editedByUser  Boolean     @default(false)
  structure     Json        // ordered sections: hook, beats[], ending, cta
  createdAt     DateTime    @default(now())

  @@unique([contentItemId, version])
}

model Script {
  id            String      @id @default(cuid())
  contentItemId String
  contentItem   ContentItem @relation(fields: [contentItemId], references: [id])
  version       Int
  isCurrent     Boolean     @default(true)
  isStale       Boolean     @default(false)
  editedByUser  Boolean     @default(false)
  hook          String
  openLoop      String
  body          String
  transitions   Json
  ending        String
  cta           String
  wordCount     Int
  createdAt     DateTime    @default(now())

  @@unique([contentItemId, version])
}

model FactCheckReport {
  id            String      @id @default(cuid())
  contentItemId String
  contentItem   ContentItem @relation(fields: [contentItemId], references: [id])
  version       Int
  isCurrent     Boolean     @default(true)
  isStale       Boolean     @default(false)
  editedByUser  Boolean     @default(false)
  claims        Json        // [{ claim, verdict, note, resolved }]
  confidence    Float
  createdAt     DateTime    @default(now())

  @@unique([contentItemId, version])
}

enum AssetType { AUDIO IMAGE VIDEO THUMBNAIL SUBTITLE EXPORT }

model GeneratedAsset {
  id              String      @id @default(cuid())
  contentItemId   String
  contentItem     ContentItem @relation(fields: [contentItemId], references: [id])
  type            AssetType
  version         Int
  isCurrent       Boolean     @default(true)
  storageKey      String      // Vercel Blob key
  storageUrl      String
  mimeType        String
  sizeBytes       Int
  durationSeconds Float?
  metadata        Json?       // e.g. { voice: "eve", format: "mp3" }
  createdAt       DateTime    @default(now())

  @@unique([contentItemId, type, version])
}

enum JobStatus { QUEUED RUNNING SUCCEEDED FAILED }

model Job {
  id               String         @id @default(cuid())
  userId           String
  channelId        String?
  contentItemId    String?
  contentItem      ContentItem?   @relation(fields: [contentItemId], references: [id])
  stage            PipelineStage
  status           JobStatus      @default(QUEUED)
  attempt          Int            @default(1)
  idempotencyKey   String         @unique
  provider         String?
  model            String?
  inputTokens      Int?
  outputTokens     Int?
  latencyMs        Int?
  estimatedCostUsd Decimal?       @db.Decimal(10, 6)  // always "estimated" in UI
  error            String?
  payload          Json
  result           Json?
  createdAt        DateTime       @default(now())
  updatedAt        DateTime       @updatedAt

  @@index([userId])
  @@index([contentItemId])
  @@index([status])
}
```

No `Outline`/`FactCheckReport` tables exist in the master brief's model list — they're added here
because Phase 1 explicitly requires editing and versioning every stage, and giving them the same
shape as Research/Script keeps the pipeline uniform instead of special-casing two stages.

## 6. Pipeline State Machine

```mermaid
stateDiagram-v2
    [*] --> IDEA: idea generated (PENDING)
    IDEA --> RESEARCH: user approves idea
    RESEARCH --> OUTLINE: research job succeeds
    OUTLINE --> SCRIPT: outline job succeeds
    SCRIPT --> FACT_CHECK: script job succeeds
    FACT_CHECK --> VOICE: fact-check job succeeds
    VOICE --> [*]: voice job succeeds (COMPLETED = done)

    RESEARCH --> RESEARCH: job fails (FAILED, failedStage=RESEARCH)
    OUTLINE --> OUTLINE: job fails
    SCRIPT --> SCRIPT: job fails
    FACT_CHECK --> FACT_CHECK: job fails
    VOICE --> VOICE: job fails
```

`currentStage` + `pipelineStatus` together describe where an item is:

- `IDEA` / `PENDING` — idea generated, awaiting approval. Nothing enqueued yet.
- `<stage>` / `PROCESSING` — that stage's job is in flight.
- `<stage>` / `COMPLETED` — that stage finished. If `<stage> == VOICE`, this is terminal
  ("VOICE_COMPLETED" is this combination, not a separate enum value). For every earlier stage,
  completion immediately advances `currentStage` to the next stage and flips to `PROCESSING`
  (auto-chain) — so `COMPLETED` is only ever observed at rest for `VOICE`, or transiently for
  other stages between the DB write and the next enqueue.
- `<stage>` / `FAILED` — that stage's job failed after QStash exhausted retries; `failedStage`
  records it; requires manual Retry.

Auto-chaining stops being automatic only once, right after idea generation: a human picks which
idea is worth the cost of a full run. Every stage after that chains without further clicks.

## 7. Editing, Regeneration & Versioning

- **Edit**: submitting an edited stage result creates a new version row (`editedByUser=true`,
  `isCurrent=true`), flips the previous version's `isCurrent=false`. History is never destroyed.
- **Regenerate**: same versioning, `editedByUser=false`. Before enqueueing, the server action
  checks whether any downstream stage has a current version for this `ContentItem`. If so, it
  returns a confirmation payload instead of enqueueing (`{ requiresConfirmation: true,
  downstreamStages: [...] }`); the UI shows "This will make your Script and Voice outdated.
  Continue?" On confirm, the regenerate call is repeated with `confirmDownstreamInvalidation:
  true`, which sets `isStale=true` on all downstream current versions (does not delete or
  recompute them) and enqueues the job.
- Stale versions stay fully visible/downloadable; the UI just badges them "Outdated — based on a
  previous {stage}" so the user decides whether to regenerate forward.

## 8. Queue & Idempotency Strategy

All async work goes through QStash. Every job follows the same shape:

1. Server action creates a `Job` row synchronously (`status=QUEUED`, `idempotencyKey` = the job's
   own `cuid()`) **before** publishing to QStash.
2. QStash is published with the `Upstash-Deduplication-Id` header set to that same id, and the
   request body is just `{ jobId }` — handlers always reload state from Postgres, never trust
   the payload for anything beyond routing.
3. The webhook handler verifies the QStash signature, then atomically claims the job:
   `UPDATE "Job" SET status='RUNNING' WHERE id=$1 AND status='QUEUED'`. If zero rows are affected,
   another delivery is already processing or has finished it — return 200 and stop. This is what
   makes redelivery (QStash is at-least-once) safe.
4. On success, a single DB transaction writes the new versioned stage row(s), updates
   `ContentItem.currentStage`/`pipelineStatus`, and sets `Job.status=SUCCEEDED` with usage/cost.
   Either everything commits or nothing does — no partial pipeline advancement.
5. On success, if auto-chaining, the next stage's `Job` row + QStash publish happens inside the
   same handler invocation, following the same create-before-publish pattern.
6. On failure: retryable errors (rate limit, timeout, 5xx from the model) return a non-2xx status
   so QStash retries with backoff (configured: 3 attempts). Non-retryable errors (bad input,
   content policy) return 200 but mark `Job.status=FAILED` so QStash doesn't keep hammering a
   doomed request.
7. Manual **Retry** creates a **new** `Job` row (`attempt = previous + 1`, new idempotencyKey,
   same `contentItemId`/`stage`) rather than mutating the failed one — the Job table is a full,
   append-only execution history per stage, which is also what powers the Jobs page.

Idea generation is the one case with no `contentItemId` yet: the `Job` row carries `channelId`
instead, and on success the handler creates all N `ContentItem`+`Idea` rows and the Job row in one
transaction, storing their ids in `Job.result`. A redelivered "already SUCCEEDED" job short-
circuits at step 3 before any of that runs again, so retries can't double-create ideas.

## 9. AI Provider Abstraction

Thin by design — one interface, one implementation, no registry/DI container/dynamic routing:

```ts
// packages/ai/src/types.ts
export interface AIUsage {
  provider: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
  estimatedCostUsd: number;
}

export interface AIProvider {
  generateIdeas(input: GenerateIdeasInput): Promise<{ ideas: IdeaDraft[]; usage: AIUsage }>;
  generateResearch(input: ResearchInput): Promise<{ research: ResearchDraft; usage: AIUsage }>;
  generateOutline(input: OutlineInput): Promise<{ outline: OutlineDraft; usage: AIUsage }>;
  generateScript(input: ScriptInput): Promise<{ script: ScriptDraft; usage: AIUsage }>;
  factCheck(input: FactCheckInput): Promise<{ report: FactCheckDraft; usage: AIUsage }>;
  generateVoice(input: VoiceInput): Promise<{ audio: Buffer; mimeType: string; usage: AIUsage }>;
}
```

```ts
// packages/ai/src/gateway-provider.ts
export class GatewayAIProvider implements AIProvider { /* AI SDK calls via Vercel AI Gateway */ }
export const aiProvider: AIProvider = new GatewayAIProvider();
```

Text stages use `generateObject` against a Gateway model string (e.g.
`"anthropic/claude-sonnet-5"`). Voice uses the AI SDK's `experimental_generateSpeech` against
`"xai/grok-tts"`, also through the Gateway — **this is in beta as of AI SDK 7 / early 2026**. If
it proves unreliable during implementation, the fallback is calling a dedicated TTS provider
(e.g. ElevenLabs) directly inside `GatewayAIProvider.generateVoice` (or a second class) — call
sites never change because they only depend on the `AIProvider` interface. This is the concrete
reason the interface exists; it is not speculative.

Every `AIUsage` returned by every call is persisted onto the corresponding `Job` row (§5) and
surfaced in the UI labeled **"estimated cost"**, never as an exact/billed figure.

## 10. Voice Generation

- Stage `VOICE`: input is the current (non-stale) `Script` version + channel's implied tone; no
  Channel-level voice-selection field exists in Phase 1 (per §5's trimmed Channel model), so a
  single default voice is used, exposed as a request-time parameter to `generateVoice`, not a
  stored preference yet.
- Output audio (mp3) is uploaded to Vercel Blob (private) via `packages/storage`; a
  `GeneratedAsset(type=AUDIO)` row stores the key/url/duration/size and is what the download
  button in the UI resolves to a signed URL.
- Terminal success state for Phase 1 is `currentStage=VOICE, pipelineStatus=COMPLETED`.

## 11. API Contracts

Internal only — no public API in Phase 1. Server actions in `apps/app`:

```ts
createChannel(input: ChannelInput): Promise<Channel>
updateChannel(id: string, input: Partial<ChannelInput>): Promise<Channel>

generateIdeas(channelId: string, opts: { prompt?: string; count?: number }): Promise<{ jobId: string }>
approveIdea(contentItemId: string): Promise<{ jobId: string }>

getContentItem(id: string): Promise<ContentItemDetail>  // current versions of every stage + job history

editStageResult(contentItemId: string, stage: PipelineStage, content: unknown): Promise<{ versionId: string }>
regenerateStage(
  contentItemId: string,
  stage: PipelineStage,
  opts?: { confirmDownstreamInvalidation?: boolean }
): Promise<{ jobId: string } | { requiresConfirmation: true; downstreamStages: PipelineStage[] }>

retryJob(jobId: string): Promise<{ jobId: string }>
listJobs(filter?: { status?: JobStatus; contentItemId?: string }): Promise<Job[]>
```

QStash webhook targets in `apps/api` (all `POST`, body `{ jobId: string }`, signature-verified):

```
/api/jobs/idea-generation
/api/jobs/research
/api/jobs/outline
/api/jobs/script
/api/jobs/fact-check
/api/jobs/voice
```

## 12. Testing Strategy

- **Unit**: `packages/ai` — prompt-building and response-parsing logic, with the Gateway calls
  mocked; each `AIProvider` method tested for correct `AIUsage` extraction.
- **Integration**: `apps/api` webhook handlers against a real test database — verifies the claim-
  then-write transaction, idempotent redelivery (call the handler twice with the same jobId,
  assert one Job row and one stage-version row), and the staleness/confirmation flow.
- **Manual/smoke**: one full run — create channel, generate 5 ideas, approve one, walk it through
  to Voice, download the file — before calling a milestone done.

## 13. Milestone Breakdown

- **M0** — Scaffold next-forge, strip unused packages (§3), wire Clerk/Neon/Prisma, deploy an
  empty authenticated shell to Vercel.
- **M1** — Channel CRUD (`Channels` nav), `User`/`Channel` models only.
- **M2** — Idea generation: `AIProvider.generateIdeas`, QStash job, `Job` table, `Content` nav
  listing generated ideas, Approve action.
- **M3** — Research → Outline → Script → Fact Check auto-chain; per-stage edit/regenerate UI with
  versioning + staleness flags (§7).
- **M4** — Voice stage: `GeneratedAsset`, Blob storage, download UI, terminal state.
- **M5** — `Jobs` nav (queue/history + Retry), dashboard widgets from real data, idempotency
  hardening + integration tests (§12).
- **M6** — Polish: error/empty states, cost display, full-pipeline smoke test.

## 14. Non-Goals (Explicit)

Visual workflow/automation-rule builder, multi-platform support (platform field doesn't exist —
YouTube-shaped by default), Stripe/billing, YouTube Analytics integration, Workspaces/teams/roles/
member management, Prompt Library, Automation Rules engine, marketing website (`apps/web` stays
unbuilt), competitor monitoring / trend sourcing, thumbnail generation, video generation, upload/
publish integration, structured competitor data on Channel, channel-level voice selection,
scheduling, country/platform fields.
