# Foundation & Channel Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the next-forge foundation (auth, database, trimmed package set) and ship working Channel CRUD — the first vertical slice of the Phase 1 spec.

**Architecture:** next-forge Turborepo scaffold (`apps/app` dashboard, `apps/api` webhooks), Clerk for auth synced into a local `User` row via webhook, Prisma + Neon for persistence, server actions for all Channel mutations, shadcn/ui + React Hook Form + Zod for the UI.

**Tech Stack:** Next.js App Router, TypeScript, Prisma, Neon Postgres, Clerk, shadcn/ui, React Hook Form, Zod, Vitest, bun.

**This is plan 1 of several.** It covers spec milestones M0 (foundation) and M1 (Channel CRUD) from `docs/superpowers/specs/2026-08-04-phase1-content-pipeline-design.md`. Idea generation (M2), the auto-chaining pipeline stages (M3), voice generation (M4), and the Jobs page (M5/M6) are separate follow-on plans once this ships and the foundation is proven.

## Global Constraints

- No `Workspace`/`WorkspaceMember`/roles. Every model is scoped directly by `userId` (spec §3, §5).
- `Channel` has exactly these fields: `name`, `niche`, `targetAudience`, `contentStyle`, `defaultVideoLength`, `customInstructions`. No scheduling, voice selection, country, platform, or competitor fields (spec §5).
- `defaultVideoLength` is the enum `SHORT | MEDIUM | LONG` (spec §5), default `MEDIUM`.
- Sidebar navigation shows only functional items — no "Coming soon" placeholders for unbuilt sections (spec, user revision #2). This plan only wires up `Dashboard` and `Channels`; `Content`, `Jobs`, `Settings` are added in their own future plans when built.
- Removed from the scaffold this phase: `apps/web`, `packages/payments`, `packages/cms`, `packages/analytics`, `packages/feature-flags`, `packages/internationalization`, `packages/notifications`, `packages/collaboration`, outbound-webhook (Svix) pieces of `packages/webhooks`, `packages/security`/`packages/rate-limit` (spec §3).
- Package manager is `bun` throughout.
- Strict TypeScript; no `any`.

---

### Task 1: Scaffold next-forge and verify it runs

**Files:**
- Create: entire repo scaffold (via CLI, into the current directory)

**Interfaces:**
- Produces: the on-disk monorepo structure (`apps/app`, `apps/api`, `apps/web`, `packages/*`) that every later task builds on.

- [ ] **Step 1: Run the scaffold CLI**

```bash
npx next-forge@latest init . --package-manager bun
```

If the CLI refuses to run against a non-empty directory (this repo already has a `.git` and a `docs/` folder from the design spec), run it into a sibling temp directory and merge, preserving `.git` and `docs/`:

```bash
npx next-forge@latest init ytos-scaffold --package-manager bun
rsync -a --exclude='.git' ytos-scaffold/ ./
rm -rf ytos-scaffold
```

- [ ] **Step 2: Install dependencies (if the CLI didn't already)**

```bash
bun install
```

- [ ] **Step 3: Record the generated top-level structure**

```bash
ls apps packages
```

Expected: `apps/` contains `app api docs email storybook studio web`; `packages/` contains the packages listed in the Global Constraints removal list plus `database auth design-system storage observability ai next-config typescript-config`.

- [ ] **Step 4: Verify the app boots**

```bash
bun dev --filter app
```

Expected: dev server starts on `http://localhost:3000` with no build errors (it will render Clerk's "missing publishable key" state until Task 3 — that's expected). Stop the server (Ctrl+C) once confirmed.

- [ ] **Step 5: Commit the scaffold**

```bash
git add -A
git commit -m "chore: scaffold next-forge foundation"
```

---

### Task 2: Remove unused apps and packages

**Files:**
- Delete: `apps/web`, `apps/docs`, `apps/storybook`, `apps/email` (keep `apps/studio` — it's just a Prisma Studio launcher, zero maintenance cost)
- Delete: `packages/payments`, `packages/cms`, `packages/analytics`, `packages/feature-flags`, `packages/internationalization`, `packages/notifications`, `packages/collaboration`, `packages/security`, `packages/rate-limit`
- Modify: `packages/webhooks/*` (remove Svix outbound + Stripe inbound, keep Clerk inbound)
- Modify: root `package.json` (workspaces), `turbo.json` if it references removed packages, `apps/app/package.json` and `apps/api/package.json` (remove now-dangling `@repo/*` dependencies)

**Interfaces:**
- Consumes: the scaffold from Task 1.
- Produces: a repo where `bun install` and `bun dev --filter app` succeed with only the kept packages.

- [ ] **Step 1: Delete unused apps**

```bash
rm -rf apps/web apps/docs apps/storybook apps/email
```

- [ ] **Step 2: Delete unused packages**

```bash
rm -rf packages/payments packages/cms packages/analytics packages/feature-flags \
       packages/internationalization packages/notifications packages/collaboration \
       packages/security packages/rate-limit
```

- [ ] **Step 3: Find and remove dangling references**

```bash
grep -rl "@repo/payments\|@repo/cms\|@repo/analytics\|@repo/feature-flags\|@repo/internationalization\|@repo/notifications\|@repo/collaboration\|@repo/security\|@repo/rate-limit" \
  --include="*.ts" --include="*.tsx" --include="package.json" apps packages
```

For each file listed: if it's a `package.json`, delete the matching dependency line. If it's application code (commonly the root layout/providers in `apps/app`, and Stripe/webhook routes in `apps/api`), remove the import and whatever JSX/logic it powers (e.g. a `<PostHogProvider>` wrapper, a Stripe webhook route file, a Knock notification feed component). Re-run the grep until it returns nothing.

- [ ] **Step 4: Trim `packages/webhooks`**

Open `packages/webhooks` and delete anything Stripe-related and the outbound Svix helper (`webhooks.send`, `getAppPortal`). Keep only what supports the inbound Clerk webhook (the `svix` dependency itself is still needed — the Clerk webhook route in Task 5 verifies signatures with it).

- [ ] **Step 5: Reinstall and verify**

```bash
bun install
bun dev --filter app
```

Expected: no missing-module errors. Stop the server once confirmed.

- [ ] **Step 6: Commit**

```bash
git add -A
git commit -m "chore: remove unused next-forge apps and packages for phase 1"
```

---

### Task 3: Configure Neon and Clerk

**Files:**
- Modify: `packages/database/.env`
- Modify: `apps/app/.env.local`

**Interfaces:**
- Consumes: a Neon project and a Clerk application (created out-of-band in their respective dashboards).
- Produces: `DATABASE_URL`, `CLERK_SECRET_KEY`, `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_WEBHOOK_SECRET` available to all later tasks.

- [ ] **Step 1: Create a Neon database**

Create a project at neon.tech (or via `vercel env` if the Vercel project already has the Neon Marketplace integration installed), copy the pooled connection string.

- [ ] **Step 2: Set the database URL**

In `packages/database/.env`:

```bash
DATABASE_URL="postgresql://<user>:<password>@<host>/<db>?sslmode=require"
```

- [ ] **Step 3: Create a Clerk application**

Create an application at clerk.com. Copy the publishable and secret keys from the API Keys page.

- [ ] **Step 4: Set Clerk keys**

In `apps/app/.env.local`:

```bash
CLERK_SECRET_KEY="sk_test_..."
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_..."
CLERK_WEBHOOK_SECRET="whsec_..."
```

`CLERK_WEBHOOK_SECRET` comes from the Clerk Dashboard → Webhooks → Add Endpoint (point it at
`http://localhost:3002/webhooks/auth` for now via a tunnel like `ngrok http 3002` if you want to
test it locally in this task; wiring the endpoint itself happens in Task 5).

- [ ] **Step 5: Verify sign-in works**

```bash
bun dev --filter app
```

Visit `http://localhost:3000`, confirm the Clerk sign-in screen renders and you can create an
account. Stop the server.

- [ ] **Step 6: Commit env examples (not secrets)**

Confirm `.env` and `.env.local` are in `.gitignore` (next-forge ships this by default). Update the
committed `.env.example` files with the variable names (no real values) if the scaffold didn't
already list them.

```bash
git add packages/database/.env.example apps/app/.env.example 2>/dev/null
git commit -m "chore: document required env vars" --allow-empty
```

---

### Task 4: Define the Prisma schema and migrate

**Files:**
- Modify: `packages/database/prisma/schema.prisma`

**Interfaces:**
- Produces: `database.user` and `database.channel` (Prisma Client models), the `VideoLength` enum (`'SHORT' | 'MEDIUM' | 'LONG'`), consumed by every task after this one.

- [ ] **Step 1: Replace the schema contents**

Open `packages/database/prisma/schema.prisma`. Keep the existing `generator` and `datasource`
blocks at the top (next-forge generates these correctly already), and replace everything below
them with:

```prisma
model User {
  id        String    @id
  email     String    @unique
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  channels  Channel[]
}

enum VideoLength {
  SHORT
  MEDIUM
  LONG
}

model Channel {
  id                 String      @id @default(cuid())
  userId             String
  user               User        @relation(fields: [userId], references: [id])
  name               String
  niche              String
  targetAudience     String
  contentStyle       String
  defaultVideoLength VideoLength @default(MEDIUM)
  customInstructions String?
  createdAt          DateTime    @default(now())
  updatedAt          DateTime    @updatedAt

  @@index([userId])
}
```

`User.id` is the Clerk user id (a string, not autogenerated) — set explicitly whenever a `User`
row is created, never via a default.

- [ ] **Step 2: Push the schema**

```bash
bun run migrate
```

Expected: `prisma format`, `prisma generate`, `prisma db push` all succeed with no errors.

- [ ] **Step 3: Verify in Prisma Studio**

```bash
bun dev --filter studio
```

Visit `http://localhost:3005`, confirm `User` and `Channel` tables exist with the columns above.
Stop the server.

- [ ] **Step 4: Commit**

```bash
git add packages/database/prisma/schema.prisma
git commit -m "feat: add User and Channel models"
```

---

### Task 5: Sync Clerk users into the local User table

**Files:**
- Create: `apps/api/app/webhooks/auth/route.ts` (or modify it, if the scaffold already generated a Clerk webhook route — replace its contents with the version below either way, since the default version likely assumes Clerk organizations, which this project doesn't use)
- Test: `apps/api/app/webhooks/auth/route.test.ts`

**Interfaces:**
- Consumes: `database` from `@repo/database` (Task 4), `svix`'s `Webhook` class.
- Produces: a `User` row for every Clerk account, keyed by Clerk's user id — required by Task 7's `createChannel` (FK constraint on `Channel.userId`).

- [ ] **Step 1: Write the failing test**

```typescript
// apps/api/app/webhooks/auth/route.test.ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { Webhook } from 'svix';
import { database } from '@repo/database';
import { POST } from './route';

const WEBHOOK_SECRET = 'whsec_test_secret_at_least_32_bytes_long';
const TEST_CLERK_USER_ID = 'user_test_webhook_sync';

vi.mock('next/headers', () => ({
  headers: vi.fn(),
}));

process.env.CLERK_WEBHOOK_SECRET = WEBHOOK_SECRET;

function signedRequest(payload: unknown) {
  const body = JSON.stringify(payload);
  const wh = new Webhook(WEBHOOK_SECRET);
  const svixId = 'msg_test';
  const svixTimestamp = Math.floor(Date.now() / 1000).toString();
  const signature = wh.sign(svixId, new Date(Number(svixTimestamp) * 1000), body);

  const { headers } = await import('next/headers');
  vi.mocked(headers).mockResolvedValue(
    new Headers({
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': signature,
    }) as never
  );

  return new Request('http://localhost/webhooks/auth', { method: 'POST', body });
}

describe('Clerk auth webhook', () => {
  afterEach(async () => {
    await database.user.deleteMany({ where: { id: TEST_CLERK_USER_ID } });
  });

  it('creates a User row on user.created', async () => {
    const request = signedRequest({
      type: 'user.created',
      data: {
        id: TEST_CLERK_USER_ID,
        primary_email_address_id: 'idn_1',
        email_addresses: [{ id: 'idn_1', email_address: 'webhook-test@example.com' }],
      },
    });

    const response = await POST(request);
    expect(response.status).toBe(200);

    const user = await database.user.findUnique({ where: { id: TEST_CLERK_USER_ID } });
    expect(user?.email).toBe('webhook-test@example.com');
  });

  it('rejects a request with an invalid signature', async () => {
    const { headers } = await import('next/headers');
    vi.mocked(headers).mockResolvedValue(
      new Headers({
        'svix-id': 'msg_bad',
        'svix-timestamp': Math.floor(Date.now() / 1000).toString(),
        'svix-signature': 'v1,invalidsignature',
      }) as never
    );
    const request = new Request('http://localhost/webhooks/auth', {
      method: 'POST',
      body: JSON.stringify({ type: 'user.created', data: {} }),
    });

    const response = await POST(request);
    expect(response.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

```bash
bun test apps/api/app/webhooks/auth/route.test.ts
```

Expected: FAIL — `Cannot find module './route'`.

- [ ] **Step 3: Write the route**

```typescript
// apps/api/app/webhooks/auth/route.ts
import { headers } from 'next/headers';
import { Webhook } from 'svix';
import { database } from '@repo/database';

type ClerkUserEvent = {
  type: 'user.created' | 'user.updated' | 'user.deleted';
  data: {
    id: string;
    email_addresses: { id: string; email_address: string }[];
    primary_email_address_id: string;
  };
};

export async function POST(request: Request) {
  const webhookSecret = process.env.CLERK_WEBHOOK_SECRET;
  if (!webhookSecret) {
    return new Response('Webhook secret not configured', { status: 500 });
  }

  const headerPayload = await headers();
  const svixId = headerPayload.get('svix-id');
  const svixTimestamp = headerPayload.get('svix-timestamp');
  const svixSignature = headerPayload.get('svix-signature');

  if (!svixId || !svixTimestamp || !svixSignature) {
    return new Response('Missing svix headers', { status: 400 });
  }

  const body = await request.text();
  const webhook = new Webhook(webhookSecret);

  let event: ClerkUserEvent;
  try {
    event = webhook.verify(body, {
      'svix-id': svixId,
      'svix-timestamp': svixTimestamp,
      'svix-signature': svixSignature,
    }) as ClerkUserEvent;
  } catch {
    return new Response('Invalid signature', { status: 400 });
  }

  if (event.type === 'user.created' || event.type === 'user.updated') {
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

  if (event.type === 'user.deleted') {
    await database.user.deleteMany({ where: { id: event.data.id } });
  }

  return new Response('OK', { status: 200 });
}
```

- [ ] **Step 4: Run the test to verify it passes**

```bash
bun test apps/api/app/webhooks/auth/route.test.ts
```

Expected: both tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/api/app/webhooks/auth/route.ts apps/api/app/webhooks/auth/route.test.ts
git commit -m "feat: sync Clerk users into the local User table"
```

---

### Task 6: Channel validation schema

**Files:**
- Create: `apps/app/lib/validations/channel.ts`
- Test: `apps/app/lib/validations/channel.test.ts`

**Interfaces:**
- Produces: `channelInputSchema` (Zod schema) and `ChannelInput` (TypeScript type), consumed by Task 7 (server actions) and Task 8 (form UI).

- [ ] **Step 1: Write the failing test**

```typescript
// apps/app/lib/validations/channel.test.ts
import { describe, it, expect } from 'vitest';
import { channelInputSchema } from './channel';

describe('channelInputSchema', () => {
  const validInput = {
    name: 'Luxury Finance',
    niche: 'Personal finance for high earners',
    targetAudience: '25-40, urban professionals',
    contentStyle: 'High-end documentary',
    defaultVideoLength: 'MEDIUM' as const,
    customInstructions: '',
  };

  it('accepts a fully valid channel', () => {
    const result = channelInputSchema.safeParse(validInput);
    expect(result.success).toBe(true);
  });

  it('rejects an empty name', () => {
    const result = channelInputSchema.safeParse({ ...validInput, name: '' });
    expect(result.success).toBe(false);
  });

  it('rejects an invalid defaultVideoLength', () => {
    const result = channelInputSchema.safeParse({ ...validInput, defaultVideoLength: 'EPIC' });
    expect(result.success).toBe(false);
  });

  it('defaults defaultVideoLength to MEDIUM when omitted', () => {
    const { defaultVideoLength, ...rest } = validInput;
    const result = channelInputSchema.parse(rest);
    expect(result.defaultVideoLength).toBe('MEDIUM');
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

```bash
bun test apps/app/lib/validations/channel.test.ts
```

Expected: FAIL — `Cannot find module './channel'`.

- [ ] **Step 3: Write the schema**

```typescript
// apps/app/lib/validations/channel.ts
import { z } from 'zod';

export const videoLengthValues = ['SHORT', 'MEDIUM', 'LONG'] as const;

export const channelInputSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  niche: z.string().trim().min(1, 'Niche is required').max(200),
  targetAudience: z.string().trim().min(1, 'Target audience is required').max(200),
  contentStyle: z.string().trim().min(1, 'Content style is required').max(200),
  defaultVideoLength: z.enum(videoLengthValues).default('MEDIUM'),
  customInstructions: z.string().trim().max(2000).optional().or(z.literal('')),
});

export type ChannelInput = z.infer<typeof channelInputSchema>;
```

- [ ] **Step 4: Run it to verify it passes**

```bash
bun test apps/app/lib/validations/channel.test.ts
```

Expected: all 4 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/app/lib/validations/channel.ts apps/app/lib/validations/channel.test.ts
git commit -m "feat: add channel input validation schema"
```

---

### Task 7: Channel server actions

**Files:**
- Create: `apps/app/app/actions/channels.ts`
- Test: `apps/app/app/actions/channels.test.ts`

**Interfaces:**
- Consumes: `database` from `@repo/database` (Task 4), `auth` from `@clerk/nextjs/server`, `channelInputSchema`/`ChannelInput` from `apps/app/lib/validations/channel.ts` (Task 6).
- Produces: `listChannels(): Promise<Channel[]>`, `getChannel(id: string): Promise<Channel>`,
  `createChannel(input: ChannelInput): Promise<Channel>`,
  `updateChannel(id: string, input: Partial<ChannelInput>): Promise<Channel>`,
  `deleteChannel(id: string): Promise<void>` — consumed by Task 8 (pages/forms).

- [ ] **Step 1: Write the failing tests**

```typescript
// apps/app/app/actions/channels.test.ts
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { database } from '@repo/database';
import { createChannel, updateChannel, deleteChannel, listChannels, getChannel } from './channels';

const TEST_USER_ID = 'user_test_channels';
const OTHER_USER_ID = 'user_test_channels_other';

vi.mock('@clerk/nextjs/server', () => ({
  auth: vi.fn().mockResolvedValue({ userId: TEST_USER_ID }),
}));

describe('channel server actions', () => {
  beforeEach(async () => {
    await database.user.upsert({
      where: { id: TEST_USER_ID },
      update: {},
      create: { id: TEST_USER_ID, email: 'channels-test@example.com' },
    });
    await database.user.upsert({
      where: { id: OTHER_USER_ID },
      update: {},
      create: { id: OTHER_USER_ID, email: 'channels-test-other@example.com' },
    });
  });

  afterEach(async () => {
    await database.channel.deleteMany({ where: { userId: { in: [TEST_USER_ID, OTHER_USER_ID] } } });
  });

  it('creates a channel scoped to the authenticated user', async () => {
    const channel = await createChannel({
      name: 'Luxury Finance',
      niche: 'Personal finance for high earners',
      targetAudience: '25-40, urban professionals',
      contentStyle: 'High-end documentary',
      defaultVideoLength: 'MEDIUM',
      customInstructions: '',
    });

    expect(channel.userId).toBe(TEST_USER_ID);
    expect(channel.name).toBe('Luxury Finance');
  });

  it('lists only the authenticated user\'s channels', async () => {
    await createChannel({
      name: 'Mine',
      niche: 'Niche',
      targetAudience: 'Audience',
      contentStyle: 'Style',
      defaultVideoLength: 'SHORT',
      customInstructions: '',
    });
    await database.channel.create({
      data: {
        userId: OTHER_USER_ID,
        name: 'Not Mine',
        niche: 'Niche',
        targetAudience: 'Audience',
        contentStyle: 'Style',
        defaultVideoLength: 'SHORT',
      },
    });

    const channels = await listChannels();
    expect(channels.length).toBeGreaterThan(0);
    expect(channels.every((c) => c.userId === TEST_USER_ID)).toBe(true);
  });

  it('updates a channel it owns', async () => {
    const created = await createChannel({
      name: 'Original Name',
      niche: 'Niche',
      targetAudience: 'Audience',
      contentStyle: 'Style',
      defaultVideoLength: 'LONG',
      customInstructions: '',
    });

    const updated = await updateChannel(created.id, { name: 'Updated Name' });
    expect(updated.name).toBe('Updated Name');
  });

  it('throws when updating a channel it does not own', async () => {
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

    await expect(updateChannel(otherChannel.id, { name: 'Hacked' })).rejects.toThrow(
      'Channel not found'
    );
  });

  it('deletes a channel it owns', async () => {
    const created = await createChannel({
      name: 'To Delete',
      niche: 'Niche',
      targetAudience: 'Audience',
      contentStyle: 'Style',
      defaultVideoLength: 'SHORT',
      customInstructions: '',
    });

    await deleteChannel(created.id);
    await expect(getChannel(created.id)).rejects.toThrow('Channel not found');
  });
});
```

- [ ] **Step 2: Run the tests to verify they fail**

```bash
bun test apps/app/app/actions/channels.test.ts
```

Expected: FAIL — `Cannot find module './channels'`.

- [ ] **Step 3: Write the server actions**

```typescript
// apps/app/app/actions/channels.ts
'use server';

import { auth } from '@clerk/nextjs/server';
import { revalidatePath } from 'next/cache';
import { database } from '@repo/database';
import { channelInputSchema, type ChannelInput } from '@/lib/validations/channel';

async function requireUserId(): Promise<string> {
  const { userId } = await auth();
  if (!userId) {
    throw new Error('Unauthorized');
  }
  return userId;
}

export async function listChannels() {
  const userId = await requireUserId();
  return database.channel.findMany({
    where: { userId },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getChannel(id: string) {
  const userId = await requireUserId();
  const channel = await database.channel.findFirst({ where: { id, userId } });
  if (!channel) {
    throw new Error('Channel not found');
  }
  return channel;
}

export async function createChannel(input: ChannelInput) {
  const userId = await requireUserId();
  const data = channelInputSchema.parse(input);
  const channel = await database.channel.create({
    data: { ...data, customInstructions: data.customInstructions || null, userId },
  });
  revalidatePath('/channels');
  return channel;
}

export async function updateChannel(id: string, input: Partial<ChannelInput>) {
  const userId = await requireUserId();
  const existing = await database.channel.findFirst({ where: { id, userId } });
  if (!existing) {
    throw new Error('Channel not found');
  }
  const data = channelInputSchema.partial().parse(input);
  const channel = await database.channel.update({
    where: { id },
    data: { ...data, customInstructions: data.customInstructions || null },
  });
  revalidatePath('/channels');
  revalidatePath(`/channels/${id}`);
  return channel;
}

export async function deleteChannel(id: string) {
  const userId = await requireUserId();
  const existing = await database.channel.findFirst({ where: { id, userId } });
  if (!existing) {
    throw new Error('Channel not found');
  }
  await database.channel.delete({ where: { id } });
  revalidatePath('/channels');
}
```

- [ ] **Step 4: Run the tests to verify they pass**

```bash
bun test apps/app/app/actions/channels.test.ts
```

Expected: all 5 tests pass.

- [ ] **Step 5: Commit**

```bash
git add apps/app/app/actions/channels.ts apps/app/app/actions/channels.test.ts
git commit -m "feat: add channel server actions"
```

---

### Task 8: Channels UI

**Files:**
- Create: `apps/app/app/channels/channel-form.tsx`
- Create: `apps/app/app/channels/page.tsx`
- Create: `apps/app/app/channels/new/page.tsx`
- Create: `apps/app/app/channels/[id]/page.tsx`

**Interfaces:**
- Consumes: `createChannel`, `updateChannel`, `listChannels`, `getChannel` from Task 7;
  `channelInputSchema`, `ChannelInput` from Task 6; shadcn/ui `Form`, `Input`, `Textarea`,
  `Button`, `Select` components.

- [ ] **Step 1: Add the shadcn components this UI needs**

```bash
npx shadcn@latest add form input textarea button select label -c packages/design-system
```

- [ ] **Step 2: Write the channel form**

```tsx
// apps/app/app/channels/channel-form.tsx
'use client';

import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@repo/design-system/components/ui/form';
import { Input } from '@repo/design-system/components/ui/input';
import { Textarea } from '@repo/design-system/components/ui/textarea';
import { Button } from '@repo/design-system/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@repo/design-system/components/ui/select';
import { channelInputSchema, type ChannelInput } from '@/lib/validations/channel';
import { createChannel, updateChannel } from '@/app/actions/channels';

type ChannelFormProps = {
  channelId?: string;
  defaultValues?: Partial<ChannelInput>;
};

export function ChannelForm({ channelId, defaultValues }: ChannelFormProps) {
  const router = useRouter();
  const [submitError, setSubmitError] = useState<string | null>(null);

  const form = useForm<ChannelInput>({
    resolver: zodResolver(channelInputSchema),
    defaultValues: {
      name: defaultValues?.name ?? '',
      niche: defaultValues?.niche ?? '',
      targetAudience: defaultValues?.targetAudience ?? '',
      contentStyle: defaultValues?.contentStyle ?? '',
      defaultVideoLength: defaultValues?.defaultVideoLength ?? 'MEDIUM',
      customInstructions: defaultValues?.customInstructions ?? '',
    },
  });

  const onSubmit = async (values: ChannelInput) => {
    setSubmitError(null);
    try {
      if (channelId) {
        await updateChannel(channelId, values);
      } else {
        await createChannel(values);
      }
      router.push('/channels');
      router.refresh();
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : 'Something went wrong');
    }
  };

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input placeholder="Luxury Finance" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="niche"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Niche</FormLabel>
              <FormControl>
                <Input placeholder="Personal finance for high earners" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="targetAudience"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Target audience</FormLabel>
              <FormControl>
                <Input placeholder="25-40, urban professionals" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="contentStyle"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Content style</FormLabel>
              <FormControl>
                <Input placeholder="High-end documentary" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="defaultVideoLength"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Default video length</FormLabel>
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a length" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="SHORT">Short (~30-60s)</SelectItem>
                  <SelectItem value="MEDIUM">Medium (~5 min)</SelectItem>
                  <SelectItem value="LONG">Long (~10-15 min)</SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />
        <FormField
          control={form.control}
          name="customInstructions"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Custom instructions (optional)</FormLabel>
              <FormControl>
                <Textarea
                  placeholder="Anything else the AI should always know about this channel"
                  {...field}
                />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />
        {submitError && <p className="text-sm text-destructive">{submitError}</p>}
        <Button type="submit" disabled={form.formState.isSubmitting}>
          {channelId ? 'Save changes' : 'Create channel'}
        </Button>
      </form>
    </Form>
  );
}
```

- [ ] **Step 3: Write the list page**

```tsx
// apps/app/app/channels/page.tsx
import Link from 'next/link';
import { listChannels } from '../actions/channels';
import { Button } from '@repo/design-system/components/ui/button';

export default async function ChannelsPage() {
  const channels = await listChannels();

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Channels</h1>
        <Button asChild>
          <Link href="/channels/new">New channel</Link>
        </Button>
      </div>
      {channels.length === 0 ? (
        <p className="text-muted-foreground">No channels yet. Create your first one.</p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {channels.map((channel) => (
            <li key={channel.id} className="p-4 hover:bg-muted/50">
              <Link href={`/channels/${channel.id}`} className="flex items-center justify-between">
                <div>
                  <p className="font-medium">{channel.name}</p>
                  <p className="text-sm text-muted-foreground">{channel.niche}</p>
                </div>
                <span className="text-sm text-muted-foreground">{channel.defaultVideoLength}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
```

- [ ] **Step 4: Write the new-channel page**

```tsx
// apps/app/app/channels/new/page.tsx
import { ChannelForm } from '../channel-form';

export default function NewChannelPage() {
  return (
    <div className="mx-auto max-w-2xl space-y-6 p-8">
      <h1 className="text-2xl font-semibold">New channel</h1>
      <ChannelForm />
    </div>
  );
}
```

- [ ] **Step 5: Write the edit-channel page**

```tsx
// apps/app/app/channels/[id]/page.tsx
import { notFound } from 'next/navigation';
import { getChannel } from '../../actions/channels';
import { ChannelForm } from '../channel-form';

export default async function EditChannelPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const channel = await getChannel(id).catch(() => null);
  if (!channel) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-8">
      <h1 className="text-2xl font-semibold">Edit channel</h1>
      <ChannelForm
        channelId={channel.id}
        defaultValues={{
          name: channel.name,
          niche: channel.niche,
          targetAudience: channel.targetAudience,
          contentStyle: channel.contentStyle,
          defaultVideoLength: channel.defaultVideoLength,
          customInstructions: channel.customInstructions ?? '',
        }}
      />
    </div>
  );
}
```

- [ ] **Step 6: Manually verify the flow**

```bash
bun dev --filter app
```

Sign in, visit `/channels`, create a channel, confirm it appears in the list, click into it, edit
a field, save, confirm the change persisted. Stop the server.

- [ ] **Step 7: Commit**

```bash
git add apps/app/app/channels
git commit -m "feat: add channel CRUD UI"
```

---

### Task 9: Wire up sidebar navigation

**Files:**
- Modify: the authenticated layout/sidebar component in `apps/app` (path discovered in Step 1)

**Interfaces:**
- Consumes: nothing new — this is a navigation-only change.

- [ ] **Step 1: Locate the sidebar navigation**

```bash
grep -rl "Dashboard\|nav" apps/app/app --include="*.tsx" -i | grep -iv test
```

Open the resulting layout/sidebar file(s) and find where nav items are declared (typically an
array of `{ title, href, icon }` objects or similar passed to a `<Sidebar>`/`<NavMain>`
component).

- [ ] **Step 2: Reduce the nav to only functional items**

Edit the nav item list so it contains exactly two entries for now: `Dashboard` (`href: '/'`) and
`Channels` (`href: '/channels'`). Remove or comment out any other default items the scaffold
generated (e.g. Billing, Settings) — they'll be added back in the plans that actually build them.
Do not add "Coming soon" placeholders for anything else (Global Constraints).

- [ ] **Step 3: Verify visually**

```bash
bun dev --filter app
```

Confirm the sidebar shows exactly `Dashboard` and `Channels`, and that clicking `Channels`
navigates to `/channels`. Stop the server.

- [ ] **Step 4: Commit**

```bash
git add -A
git commit -m "feat: trim sidebar nav to functional items only"
```

---

### Task 10: Full-stack smoke test and wrap-up

**Files:** none (verification only)

- [ ] **Step 1: Run the full test suite**

```bash
bun run test
```

Expected: all tests pass (validation schema, server actions, webhook route).

- [ ] **Step 2: Run lint**

```bash
bun run lint
```

Expected: no errors. Fix any that surface from the new files before proceeding.

- [ ] **Step 3: End-to-end manual smoke test**

```bash
bun dev
```

With `apps/app` (port 3000) and `apps/api` (port 3002) both running: sign up as a new user,
confirm a `User` row appears in Prisma Studio (`bun dev --filter studio`) via the webhook, create
two channels, edit one, delete the other, confirm the list reflects all changes.

- [ ] **Step 4: Final commit**

```bash
git add -A
git commit -m "chore: phase 1 foundation and channel CRUD complete" --allow-empty
```
