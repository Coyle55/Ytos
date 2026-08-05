# Ytos

Ytos is an autonomous content studio: a content-automation platform that takes an idea
through research, outline, script, fact-check, and voice generation, producing a
downloadable narration audio file.

Built as a Turborepo monorepo on top of the [next-forge](https://github.com/vercel/next-forge)
scaffold.

## Structure

```
ytos/
├── apps/
│   ├── app/        # Main application
│   ├── api/        # API server (webhooks, cron jobs)
│   └── studio/     # Prisma Studio (database editor)
└── packages/       # Shared packages (database, auth, design-system, ...)
```

## Getting Started

### Prerequisites

- Node.js 22.12.0 (see `.nvmrc` — run `nvm use`)
- [Bun](https://bun.sh)

### Install

```sh
bun install
```

### Develop

```sh
bun dev
```

### Test

```sh
bun run test
```

### Other useful commands

```sh
bun run check       # lint
bun run fix         # lint --fix
bun run build       # turbo build
bun run migrate     # prisma migrate dev (packages/database)
```

## License

Private.
