# NEURA AI — Progress & TODO

## Key decisions / facts (persisted)
- Stack: React 19 + Vite + Tailwind 4 (client), Express + tRPC (server), hosted on Manus managed container. **Database, Auth and Storage = user's Supabase project** (user decision, 2026-11-28). Managed MySQL feature stays enabled but is UNUSED (cannot be turned off); Manus OAuth replaced by Supabase Auth.
- Supabase project: ref `gvmvptwxizqpwznnuysi`, URL `https://gvmvptwxizqpwznnuysi.supabase.co`, region ap-southeast-1, Postgres 17. Publishable key (browser-safe): `sb_publishable_RDaLrTU34KVaEo1lfTFASA_B1ztKJ9j`. Agent has Supabase MCP connector (apply_migration, execute_sql, get_advisors).
- Server data access uses the **user's Supabase JWT** (RLS enforced in Postgres). Service role key not used at runtime.
- OAuth callbacks for integrations go to a **frontend route** `/integrations/:provider/callback`, which POSTs code+state with the Bearer token (Supabase session is in localStorage, not cookies).
- LLM: built-in Manus endpoint (`MANUS_API_URL`/`MANUS_API_KEY`). Router model `gemini-3.5-flash-lite` (JSON schema, ~2s). Agent model `gpt-5.5` (streamed OpenAI-style tool_calls verified). Env overrides: `NEURA_ROUTER_MODEL`, `NEURA_AGENT_MODEL`.
- Token encryption: AES-256-GCM, key `INTEGRATION_ENCRYPTION_KEY` or HKDF from `MANUS_JWT_SECRET`.
- Git: canonical repo **https://github.com/Phk006/neura-ai** (private, connected via Webdev, verified). Mirror **https://github.com/Phk006/Neura-ai-** (public): local branch `mirror-main`, remote `mirror`; after each checkpoint run `scripts/mirror.sh` (merge main into mirror-main, push to mirror main). User's original README description in Neura-ai- (overwritten by merge) must be restored into project README during docs phase: "NEURA AI is an intelligent, autonomous personal AI assistant designed to transform how people interact with technology and manage their digital lives. Powered by advanced AI models, intelligent automation and third-party integrations, NEURA AI goes beyond traditional chatbots by understanding natural-language commands, planning tasks …" (full text: `git show mirror/main~1:README.md` → commit 553a707).
- Auto-publish is ON (verified 2026-12-01).

## Status (updated 2026-12-01)
| Area | Status |
| --- | --- |
| Supabase migration, RLS and private storage | Applied (12 tables); runtime uses per-user JWT |
| Dashboard, authentication and browser voice | Implemented; voice remains browser-dependent |
| Streaming AI, tools, approval engine, memory and task history | Implemented; prior live memory read/reject flow tested |
| Provider integrations | Implemented; live Google/Notion/GitHub/Vercel verification blocked on user credentials |
| File extraction and upload | Implemented; browser upload verification outstanding |
| Documentation and motion system | Implemented; repository additions from mirror preserved |
| TypeScript/CI and safe routing | Local checks and GitHub Actions on accessible mirror main pass; CI run `47764678323`. Primary canonical checkpoint remains blocked by 404. |
| Automated security/engine tests and restart recovery | 73 local tests pass; task-lease migration applied; rollback-only live PostgreSQL lease/RLS/step-RPC regression passed. |
| Scheduled automations, semantic memory, daily briefing | Not implemented; later phases |
| Primary GitHub repo access | `Phk006/neura-ai` returns 404; mirror remains accessible |

## Current reliability outcomes
- [~] Remove obsolete `baseUrl`; aliases resolve; `pnpm check`, `pnpm test`, `pnpm build` and TypeScript 7.0.2 compatibility pass. GitHub Actions passed on mirror main (`47764678323`); a canonical primary checkpoint remains blocked by repository access.
- [x] Validate classification; routing failures expose no tools; read-only intent cannot run writes; sensitive actions retain approval; log failures. Verified by tests.
- [x] Persist pre-execution checkpoints and worker leases; safely recover after restart; preserve completed steps and pending approvals; never automatically repeat an uncertain non-idempotent write. Migration applied; deterministic recovery tests and rollback-only database tests pass.
- [~] Add meaningful automated router, approval, recovery and security tests; align README, status, env and migration docs with evidence. Local suite is 8 files/73 passing tests and mirror CI passes; live-provider tests and canonical checkpoint remain blocked.

## Outcome items (acceptance)
1. Secure access: Supabase Auth (email/password + magic link), protected routes/APIs, per-user RLS isolation.
2. Dashboard: sidebar (Overview, AI Assistant, Voice Control, Automations, Connected Apps, Memory, Activity History, Settings), greeting, command interface, voice activation, response area, quick actions, recent activity, connected app status, active tasks; right panel (current task, progress, active tools, pending approvals, notifications); responsive desktop/tablet/mobile; accessible focus/contrast.
3. AI chat with streaming; intent classes general/retrieval/action/workflow/memory/unsupported; plan; tool selection; validation; execution; verification; final response.
4. Tool registry: name, description, input schema, permission, handler, timeout, retry policy, output schema, error behaviour. LOW auto; MEDIUM approval by default; HIGH always explicit.
5. Multi-step execution: sequential + parallel reads, progress, timeouts, bounded retries, cancellation, max steps, persisted task/steps, idempotency, approvals, history, verification.
6. Memory: categories preference/project/saved_info/workflow/instruction; CRUD + search; no credentials stored; user inspect/control.
7. Integrations: Gmail, Calendar, Notion, GitHub, Vercel via OAuth/token; "Integration requires configuration." when absent; never fake connected.
8. Voice: mic activation, STT, TTS, states IDLE/LISTENING/PROCESSING/SPEAKING, interruption, permission + unsupported-browser handling.
9. Files: PDF/TXT/DOCX/CSV upload, type + size validation (10 MB), private storage, text extraction, summarise + Q&A via assistant.
10. Security/perf: rate limiting, input validation, untrusted-content wrapping, audit logs, request ids, lazy loading.
11. Tests + test report, docs (architecture, env template, integration setup, auth guide, deployment, security checklist, limitations, roadmap).
