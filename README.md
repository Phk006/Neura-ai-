# NEURA AI

[![CI](https://github.com/Phk006/Neura-ai-/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Phk006/Neura-ai-/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE) [![TypeScript](https://img.shields.io/badge/TypeScript-5.9-blue.svg)](https://www.typescriptlang.org/) [![React](https://img.shields.io/badge/React-19-149eca.svg)](https://react.dev/)

**Live preview:** [neuraai-ae5jd5nu.manus.space](https://neuraai-ae5jd5nu.manus.space/)

**Your Intelligence. Your Tools. Your Command.**

NEURA AI is an intelligent, autonomous personal AI assistant designed to transform how people interact with technology and manage their digital lives. Powered by advanced AI models, intelligent automation and third-party integrations, NEURA AI goes beyond traditional chatbots: it understands natural-language commands, plans multi-step tasks, executes them through connected apps and verifies the result. It always asks for approval before sensitive actions.

## What works today

| Area | Status |
| --- | --- |
| Dashboard UI (Overview, AI Assistant, Voice Control, Automations, Connected Apps, Memory, Activity History, Settings) with motion | Implemented |
| Supabase Auth: sign up, sign in, sign out, persistent sessions, protected routes, password recovery | Implemented |
| Streaming AI chat with persisted conversations, structured plans and tool calling | Implemented and tested end to end |
| Tool registry with permission levels, timeouts, retries (idempotent tools only), verification | Implemented |
| Approval engine: high-risk (and optionally medium-risk) actions pause the task until approved or rejected | Implemented and tested (reject path) |
| User-controlled memory (create, edit, delete, search, categories) and document uploads (PDF, DOCX, TXT, CSV) | Implemented |
| Activity history: tasks with per-step details, audit log | Implemented |
| Browser-native voice (Web Speech STT/TTS) with listening/processing/speaking states | Implemented (browser-dependent) |
| Notion, GitHub, Vercel: connect with a verified access token | Implemented, awaiting user tokens |
| Gmail and Google Calendar (OAuth) | Implemented; requires `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` (see [Setup](docs/SETUP.md#3-gmail-and-google-calendar)) |
| Scheduled automations | Not implemented yet (shown honestly in the UI) |

Integrations are never shown as connected unless the provider has verified the credentials.

## Stack

The current repository is a React + Vite application with an Express + tRPC backend—not a Next.js application. The client uses React 19, TypeScript, Tailwind 4 and shadcn/ui. Supabase Auth and PostgreSQL provide workspace identity and user-scoped data with RLS; Drizzle + MySQL is used for the platform-managed user record. The current Manus runtime supplies the server-side OpenAI-compatible model endpoint, object storage and hosting. A move to Next.js or Vercel hosting is a separate architecture migration, not the current deployment contract.

## Quick start

```bash
pnpm install
cp .env.example .env   # fill in the values
pnpm dev               # http://localhost:3000
pnpm check             # typecheck
pnpm test              # vitest
pnpm build && pnpm start
```

Apply the SQL in `supabase/migrations/` to your Supabase project, in order. Rollback scripts are in `supabase/rollback/`.

## Documentation

- [Architecture](docs/ARCHITECTURE.md): system design, request flow, agent engine, data model
- [Repository guide](docs/REPOSITORY_GUIDE.md): source layout, runtime boundaries, database paths and development commands
- [Setup and deployment](docs/SETUP.md): Supabase Auth, environment variables, Google/Notion/GitHub/Vercel connections
- [Security](docs/SECURITY.md): controls and checklist
- [Status, tests and roadmap](docs/STATUS.md): verified behaviour, known limitations, next steps
- [Requirements](docs/requirements/): original product specification and correction brief
- [Plan](plan.md) and [TODO](TODO.md)

## Contributing and security

See [CONTRIBUTING.md](CONTRIBUTING.md) for development and pull-request guidance, [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) for community expectations, and [SECURITY.md](SECURITY.md) for private vulnerability reporting. The GitHub Actions workflow runs type-checking, tests, and a production build on pushes and pull requests to `main`.

## Changelog

See [CHANGELOG.md](CHANGELOG.md) for notable repository updates.
