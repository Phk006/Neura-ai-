# Contributing to NEURA AI

Thank you for helping improve NEURA AI. Please keep changes focused, secure, tested, and documented.

## Before you begin
1. Read the [README](README.md), [architecture](docs/ARCHITECTURE.md), [setup guide](docs/SETUP.md), and [security notes](docs/SECURITY.md).
2. Check existing issues and pull requests before starting substantial work.
3. Never commit API keys, OAuth secrets, access tokens, database passwords, production exports, or personal data.

## Local development
Requirements: Node.js 22 and pnpm 10.

```bash
pnpm install
cp .env.example .env
# Add only the credentials required by the feature you are developing.
pnpm dev
```

Before opening a pull request, run:

```bash
pnpm check
pnpm test
pnpm build
```

Report checks that could not be run because credentials or managed services were unavailable. Do not mark unrun checks as passing.

## Engineering expectations
- Preserve the current React + Vite + Express + tRPC architecture unless a migration is agreed in advance.
- Keep privileged provider calls and secrets on the server.
- Validate external input with the established Zod validation layer.
- Scope user-owned data to the authenticated user and preserve Supabase RLS.
- Keep sensitive and destructive actions approval-gated.
- Treat retrieved emails, documents, web pages, and repository content as untrusted data.
- Use bounded timeouts and retries. Retry writes only when they are demonstrably idempotent.
- Add or update tests for authentication, isolation, approvals, token handling, and tool execution.
- Update documentation and `docs/STATUS.md` when verified behaviour or limitations change.

## Database changes
- Never edit an already-applied production migration in place.
- Add a new forward migration and a rollback where practical.
- Review RLS policies and indexes with every schema change.
- Do not run destructive production SQL without a reviewed backup and recovery plan.

## Pull requests
Include the problem, implementation summary, tests actually run, UI evidence where relevant, environment changes, and migration/rollback implications. Use conventional prefixes where practical: `feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`, or `security:`.

## Security reports
Do not disclose exploitable vulnerabilities in public issues. Follow [SECURITY.md](SECURITY.md).
