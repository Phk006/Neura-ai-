# NEURA AI Status, Test Report and Roadmap

_Last updated: 2026-11-29_

## Verified

These checks ran against the live development server and the real Supabase project.

| Check | Result |
| --- | --- |
| `pnpm check` (TypeScript) and `pnpm build` | Pass |
| `/api/health` | 200 |
| Unauthenticated tRPC and `/api/agent/run` | 401 |
| Sign-up through Supabase Auth creates the profile and preferences (trigger) | Pass |
| Authenticated `me.get`, `overview`, `integrations.list` | Pass, real data |
| `memory.create`, then the agent answers "what do you remember about my preferences?" | Streamed "You prefer concise answers." and persisted the conversation |
| Agent asked to delete that memory | `memory_search` (low) ran and was verified; `memory_delete` (high) paused as `awaiting_approval` |
| Resume with rejection | Step recorded `rejected`, task completed, memory kept |
| All page routes served through Preview | 200 |

## Not yet verified

- The approve-and-execute path for write tools against external providers. This needs connected accounts.
- Gmail, Calendar, Notion, GitHub and Vercel live calls. This needs user credentials or tokens.
- Voice and file upload in a real browser session.
- Automated vitest suite. This is the next task.

## Known limitations

- Scheduled or recurring automations are not implemented; workflows run on demand.
- Gmail and Calendar stay unavailable until Google OAuth credentials are configured.
- Speech recognition depends on browser support (Chrome, Edge and Safari; not Firefox).
- Supabase's default mailer only emails project team members, so configure SMTP for real users.

## Roadmap

1. Unit tests: validation, approval and permission logic, credential guard, crypto, rate limiter, untrusted wrapping, email building, idempotent event IDs, file-type detection.
2. Google OAuth connection and end-to-end tests of Gmail and Calendar.
3. Notion and GitHub end-to-end tests with user tokens.
4. Saved automations with scheduling.
5. Semantic (vector) memory search.
