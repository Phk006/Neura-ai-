> **Historical planning snapshot:** This document records the initial environment assessment and proposed Phase 1 architecture. It is retained for project history and is not the source of truth for the current implementation. For the current stack and code boundaries, use [docs/REPOSITORY_GUIDE.md](docs/REPOSITORY_GUIDE.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

# NEURA AI — Implementation Plan (Phase 1)

*Your Intelligence. Your Tools. Your Command.*

## 1. Environment inspection results

| Item | Finding |
| --- | --- |
| Existing source code | None. No prior NEURA repository, Next.js app or Supabase project in the workspace. |
| Initialized project | `/home/ubuntu/neuraai` — managed web project with **server + managed MySQL database** enabled, Preview on port 3000, container deployment (`Dockerfile`, `/api/health`). |
| Starter stack | React 19 + TypeScript + Tailwind 4 + shadcn/Radix UI (frontend), Express + tRPC + Zod (backend), Drizzle ORM + MySQL (database), Vitest (tests). |
| Authentication available | Manus OAuth with server-validated JWT session cookie (`webdev_app_session`), protected tRPC procedures. Works in Preview and production without extra credentials. |
| AI available | Built-in OpenAI-compatible LLM endpoint (server-side `MANUS_API_KEY`): chat completions, streaming (SSE), tool calling, JSON-schema structured output. No separate provider key needed. |
| Storage available | Managed object storage (server-side upload helper) for uploaded documents. |
| Speech available | Browser Web Speech API (client) plus optional server-side Whisper transcription. |
| Runtime | Node 22, pnpm 10. |
| Agent-session connectors | Only Manus platform tools (browser, media, tasks, triggers). **No Gmail, Google Calendar, Notion, Supabase or Vercel connector is enabled.** A GitHub CLI login exists for the agent sandbox only — it is *not* usable by the deployed app. |
| Application credentials present | None for external providers (no Google OAuth client, Notion, GitHub OAuth app, Supabase, or Vercel token). |

Project rule honoured: agent-side connectors never grant the deployed app access to user accounts; each integration needs its own OAuth app or token.

## 2. Key architectural decision (requires approval)

The specification prefers **Next.js + Supabase + Vercel**. None of these are configured, and using them now would require: a Supabase project (URL, anon key, service-role key), a Vercel account/token, and a plain-local (non-managed) project. The managed project above already provides equivalent capabilities with zero credentials.

**Recommendation: Option A — build the MVP on the managed stack**, keeping a provider-neutral boundary so Supabase/Vercel can be adopted later.

| | Option A — Managed stack (recommended) | Option B — Next.js + Supabase + Vercel |
| --- | --- | --- |
| Works today | Yes — auth, DB, storage, LLM, hosting all present | No — blocked until Supabase + Vercel credentials are supplied |
| Auth | Manus OAuth (server-validated sessions) | Supabase Auth |
| Data isolation | Enforced in every server query by `userId` from the session (no client DB access exists) | Postgres Row Level Security |
| LLM | Built-in, no key | Requires OpenAI/other API key |
| Credit cost | Lower (no infra bootstrapping, no Vercel/Supabase debugging) | Higher (+ setup, RLS policies, two-platform deploy) |
| Migration path | DB layer isolated in `server/db/*`, storage in `server/storage.ts`, LLM in `server/ai/provider.ts` | — |

Note on RLS: with Option A the browser never talks to the database; every read/write goes through authenticated server procedures that scope by `ctx.user.id`. This gives the same user-isolation guarantee RLS provides, and it is covered by automated isolation tests.

## 3. Architecture (Option A)

```
Browser (React)                       Server (Express + tRPC)                      Data / Providers
───────────────                       ───────────────────────                      ────────────────
Presentation layer  ── tRPC/SSE ──▶   Auth layer (session JWT, protectedProcedure)
  Dashboard, Chat                     AI intelligence layer                         Built-in LLM (stream,
  Voice layer (Web Speech)              classify intent → plan → tools → verify      tools, JSON schema)
  Approvals, Memory UI                Tool execution layer                          
                                        registry · permissions · timeouts ·         
                                        bounded retries · idempotency · max steps   
                                      Integration layer (adapters)                  Gmail / Calendar /
                                        status = "Integration requires               Notion / GitHub /
                                        configuration." until OAuth completes        Vercel APIs
                                      Database layer (Drizzle)                      Managed MySQL
                                      Monitoring layer (request IDs, structured     Object storage
                                        logs, activity_logs, rate limiting)
```

### Project structure

| Path | Responsibility |
| --- | --- |
| `client/src/pages/` | Overview, Assistant, Voice, Automations, Connected Apps, Memory, Activity, Settings (lazy-loaded). |
| `client/src/components/neura/` | Shell (sidebar, right panel), command bar, message list, approval cards, status chips. |
| `client/src/voice/` | `VoiceProvider` interface + `BrowserSpeechProvider` (STT/TTS, states IDLE/LISTENING/PROCESSING/SPEAKING, interruption, unsupported handling). |
| `server/ai/` | `provider.ts` (model adapter: routing model vs reasoning model), `engine.ts` (intent → plan → execute → verify → respond), `prompts.ts` (system rules, untrusted-content wrapping). |
| `server/tools/` | `registry.ts` (name, description, Zod input/output schema, permission level, timeout, retry policy, error behaviour, handler) and one file per tool. |
| `server/integrations/` | One adapter per provider (`gmail.ts`, `calendar.ts`, `notion.ts`, `github.ts`, `vercel.ts`) behind a common `Integration` interface; OAuth state + encrypted token storage. |
| `server/db/` | Query modules per domain (memories, tasks, conversations, files, activity). |
| `server/security/` | Rate limiter, AES-256-GCM token encryption, input sanitation, audit logger. |
| `drizzle/` | Version-controlled SQL migrations. |
| `docs/` | Architecture, env template, integration setup, deployment, security checklist, test report, limitations, roadmap. |

### Database tables (MySQL, UUID-style string IDs where external, FKs, indexes, timestamps)

`users` (existing), `user_preferences`, `conversations`, `messages`, `user_memories`, `connected_integrations` (encrypted tokens only), `oauth_states`, `tasks`, `task_steps`, `activity_logs`, `automation_rules`, `uploaded_files` (metadata only; content in object storage).

### Intelligence engine

One structured LLM call classifies intent (general / retrieval / app action / multi-step / memory / unsupported) **and** proposes a plan, using a cheaper model; complex workflows use a stronger model. Tool calls are validated against Zod schemas, permission-checked server-side (LOW auto, MEDIUM approval by default, HIGH always explicit), executed with timeout + bounded exponential backoff, and verified against the provider's returned result before the final streamed response. Max steps configurable (default 8). Every task/step persisted; approvals resume a paused task; idempotency keys prevent duplicate writes on retry. External content is wrapped as untrusted data and can never change permissions.

## 4. Missing credentials (integrations stay "Integration requires configuration." until provided)

| Integration | What you need to create | App secrets |
| --- | --- | --- |
| Gmail + Google Calendar | Google Cloud project, OAuth consent screen, OAuth Web client with redirect `https://<app-domain>/api/integrations/google/callback`; scopes `gmail.readonly`, `gmail.compose`, `gmail.send`, `calendar` | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` |
| Notion | Public Notion integration (OAuth) or internal integration token | `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET` (or `NOTION_TOKEN`) |
| GitHub | GitHub OAuth App (or fine-grained PAT for personal use) | `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` |
| Vercel | Vercel access token (read scope) | `VERCEL_TOKEN` (+ optional `VERCEL_TEAM_ID`) |
| Token encryption | Generated by me — no action needed | `INTEGRATION_ENCRYPTION_KEY` |
| Supabase | Not needed under Option A | — |

Google note: sensitive Gmail scopes in an unverified Google app work only for test users you add in the consent screen (up to 100). Fine for personal use; public launch needs Google verification.

## 5. Phased plan (budget allocation: 10,000 credits)

| Phase | Scope | Budget |
| --- | --- | --- |
| 1 | Inspection + architecture (this document) | 5% — done |
| 2 | Dashboard shell, sidebar, right panel, responsive layout | 15% (with 3) |
| 3 | Schema + migrations, auth-protected routes, preferences | 15% (with 2) |
| 4 | Streaming chat, model adapter, intent classification | 15% (with 5–6) |
| 5 | Tool registry, execution engine, approvals, task history | (with 4) |
| 6 | Persistent memory (CRUD, search, isolation) | (with 4) |
| 7 | Gmail + Calendar OAuth and tools | 20% (with 8) |
| 8 | Notion + GitHub (+ Vercel read-only) | (with 7) |
| 9 | Voice (browser STT/TTS, states, interruption) | 8% |
| 10 | File uploads (PDF/TXT/DOCX/CSV), extraction, Q&A | (from 7–9 reserve) |
| 11 | Security hardening, rate limits, performance | 12% (with 12) |
| 12 | Tests, test report, docs, publish | 5% + 12% |
| — | Emergency reserve | 5% |

MVP order: phases 2–6 and 9 are fully buildable now. Phases 7–8 are built as real OAuth adapters and verified end-to-end only once you supply credentials.

## 6. Credit-conscious strategy

Reuse the starter's auth, DB pool, storage helper, UI kit and Markdown renderer; add only small dependencies (`pdf-parse`, `mammoth` for DOCX). No generated imagery, no heavy animation libraries beyond what's installed. One structured LLM call per turn for routing+planning. Validate via type checks, Vitest unit/integration tests and HTTP checks rather than repeated browser sessions. One publish at the end, plus re-publishes only for fixes. Concise progress notes in `TODO.md` instead of long reports.

## 7. Technical risks

1. Google OAuth verification limits Gmail access to registered test users until Google approves the app.
2. Web Speech recognition is unsupported in Firefox and limited in some Safari versions; the UI degrades to text with a clear notice. No wake-word or always-on listening.
3. The managed database is shared by development and production; tests use isolated test users and clean up only their own rows. No point-in-time restore — backups via SQL export documented.
4. Long multi-step tasks may exceed HTTP request lifetimes; tasks are persisted step-by-step so they can be resumed/inspected, but a crashed worker requires a manual resume.
5. LLM output variance: plans are schema-validated and rejected/retried once, never executed unvalidated.
6. Custom domain `app.neura-ai.com` availability unverified; domain will not be purchased automatically.
7. Option A deviates from the preferred Next.js/Supabase/Vercel stack; migrating later costs a data-layer and auth swap (UI and engine are reusable).

## 8. Design direction

User-supplied visual identity is reused (no alternative styles explored).

- **Design movement:** Restrained "intelligence console" — Apple-grade simplicity applied to a dark mission-control surface.
- **Core principles:** information density without clutter; status is always truthful and visible; one accent colour does the work; motion only communicates state.
- **Colour philosophy:** near-black `#07090D` / charcoal `#0E1218` canvas so data reads first; electric blue `#2F7BFF` for primary action and the assistant's voice; cyan `#22D3EE` only for live/active states; amber for approvals, red for failures. Contrast ≥ 4.5:1 for all text.
- **Layout paradigm:** three-zone console — fixed left navigation rail, central command column, right "execution" rail (current task, progress, tools, approvals, notifications). Tablet collapses the right rail to a drawer; mobile uses bottom navigation and a full-width command bar.
- **Signature elements:** the "Neura core" — a small concentric-ring indicator that reflects voice/engine state (idle, listening, processing, speaking); hairline 1px borders with subtle glass cards (`backdrop-blur` at low opacity); monospaced step timeline for execution traces.
- **Interaction philosophy:** command-first (`Ctrl/⌘+K` focuses the command bar), every action shows its permission level before running, approvals are explicit two-button decisions.
- **Animation:** 150–200 ms opacity/transform transitions only; the core ring pulses only while listening/speaking; respects `prefers-reduced-motion`; no moving backgrounds.
- **Typography:** "Inter" for UI, "JetBrains Mono" for traces, IDs and timings; clear hierarchy (28/20/15/13 px).
- **Brand essence:** A personal command centre that actually executes your digital work and proves it did. — *precise, calm, accountable.*
- **Brand voice:** direct and factual. Examples: "3 steps complete. 1 awaiting your approval." / "Gmail isn't connected yet — Integration requires configuration."
- **Wordmark & logo:** "NEURA" in wide-tracked semibold caps with the "A" crossbar replaced by a short cyan bar; mark is two offset concentric arcs (the Neura core).
- **Signature brand colour:** Electric blue `#2F7BFF`.

## Current reliability work — 2026-12-01

The stack in the historical sections above has already been superseded: React/Vite + Express/tRPC now uses Supabase Auth, Postgres RLS and Storage. The user's latest 37-item roadmap is implemented in phases, not all at once.

This delivery targets phases 1–3: remove `baseUrl` while preserving explicit relative path aliases, retain the pinned TypeScript 5.9.3/Vite 7/Vitest 2 toolchain and additionally check TypeScript 7 compatibility; validate router output and deny tools when routing fails; add deterministic security/engine tests; introduce database worker leases, durable execution checkpoints and a user-triggered recovery action. Completed steps are reused, pending approvals remain pending, and interrupted non-idempotent writes are never automatically repeated. Model turns and tool calls remain bounded. This adds one forward Supabase migration without replacing the database or rewriting working UI.

The newer README, CI workflow and contribution files from `Phk006/Neura-ai-` are preserved. The canonical `Phk006/neura-ai` currently returns GitHub 404; no repository switch will be performed without user direction. Auto-publish is currently enabled.

Live provider testing remains dependent on user-authorised connected accounts and approval of the exact write payloads. Later scheduling, semantic memory and additional product features remain separate phases.
