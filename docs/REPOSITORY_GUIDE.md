# Repository Guide

This guide explains where to make changes and how the current application is assembled. For request flows and data models, see [Architecture](ARCHITECTURE.md).

## Current application shape

NEURA AI currently uses a **React + Vite single-page application with an Express + tRPC server**. It is not a Next.js application.

| Layer | Current implementation |
| --- | --- |
| Web client | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/Radix UI |
| API | Express, tRPC 11, Server-Sent Events for agent runs |
| AI | Server-side OpenAI-compatible model endpoint supplied by the current Manus runtime |
| Workspace identity and data | Supabase Auth and PostgreSQL with user-scoped access and Row Level Security |
| Legacy starter helpers | Drizzle/MySQL files remain but are not the NEURA AI data/auth path |
| File storage and hosting | Supabase private storage; Manus-managed hosting |
| Connected providers | Gmail, Google Calendar, Notion, GitHub, and Vercel adapters |

The code and deployment configuration are the source of truth. A future move to another host, framework, or database is a separately reviewed architecture change.

## Top-level layout

```text
.
├── client/                 # React application
│   └── src/
│       ├── components/     # Shared UI and NEURA-specific components
│       ├── contexts/       # Assistant and theme state
│       ├── hooks/          # Voice and reusable hooks
│       ├── lib/            # API, auth, and client helpers
│       └── pages/          # Application routes
├── server/
│   ├── _core/              # Server bootstrap and platform runtime adapters
│   ├── ai/                 # Routing and agent execution engine
│   ├── integrations/       # Provider authentication and API adapters
│   ├── security/           # Encryption, rate limiting, content safety
│   └── tools/              # Tool registry and handlers
├── shared/                 # Shared types and constants
├── supabase/               # PostgreSQL migrations and rollback scripts
├── drizzle/                # Drizzle schema and MySQL migrations
├── docs/                   # Architecture, setup, security, status, requirements
└── .github/                # CI, dependency updates, issue and PR templates
```

## Common commands

| Command | Purpose |
| --- | --- |
| `pnpm dev` | Start the local development server |
| `pnpm check` | Run TypeScript checks |
| `pnpm test` | Run Vitest tests |
| `pnpm build` | Build the client and server |
| `pnpm start` | Start the production server |
| `pnpm db:migrate` | Apply configured Drizzle migrations |
| `pnpm db:push` | Generate and apply Drizzle migrations; review generated SQL before production use |

## Change boundaries

- UI and navigation: `client/src/`.
- Agent planning and execution: `server/ai/`.
- Provider connections: `server/integrations/`.
- Tool schemas and handlers: `server/tools/`.
- User-owned Supabase data access: `server/repos.ts` and the relevant Supabase migration.
- Legacy starter data helpers (unused by NEURA AI): `server/db.ts` and `drizzle/`.
- Shared request/event types: `shared/`.

## Database safety

Supabase PostgreSQL owns all current NEURA workspace data and identity, enforcing user isolation with RLS. Drizzle/MySQL helpers are retained legacy starter code, not a second active application database. The Drizzle commands do not apply the Supabase SQL migrations.

Never edit an already-applied migration in place. Add a new migration, review its access policies and indexes, and document rollback steps. Do not run destructive production changes without an approved backup and recovery plan.

## Configuration

Start from [.env.example](../.env.example). Keep private values in a deployment secret manager or an untracked local `.env` file. Do not add secrets to Vite-exposed variables, source files, screenshots, test fixtures, or logs.

## Verification

The CI workflow runs `pnpm install --frozen-lockfile`, `pnpm check`, `pnpm test`, and `pnpm build`. Provider-specific end-to-end checks may require credentials and must be reported separately.
