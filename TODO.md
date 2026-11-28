# NEURA AI — Progress & TODO

## Key decisions / facts (persisted)
- Stack: React 19 + Vite + Tailwind 4 (client), Express + tRPC (server), hosted on Manus managed container. **Database, Auth and Storage = user's Supabase project** (user decision, 2026-11-28). Managed MySQL feature stays enabled but is UNUSED (cannot be turned off); Manus OAuth replaced by Supabase Auth.
- Supabase project: ref `gvmvptwxizqpwznnuysi`, URL `https://gvmvptwxizqpwznnuysi.supabase.co`, region ap-southeast-1, Postgres 17. Publishable key (browser-safe): `sb_publishable_RDaLrTU34KVaEo1lfTFASA_B1ztKJ9j`. Agent has Supabase MCP connector (apply_migration, execute_sql, get_advisors).
- Server data access uses the **user's Supabase JWT** (RLS enforced in Postgres). Service role key not used at runtime.
- OAuth callbacks for integrations go to a **frontend route** `/integrations/:provider/callback`, which POSTs code+state with the Bearer token (Supabase session is in localStorage, not cookies).
- LLM: built-in Manus endpoint (`MANUS_API_URL`/`MANUS_API_KEY`). Router model `gemini-3.5-flash-lite` (JSON schema, ~2s). Agent model `gpt-5.5` (streamed OpenAI-style tool_calls verified). Env overrides: `NEURA_ROUTER_MODEL`, `NEURA_AGENT_MODEL`.
- Token encryption: AES-256-GCM, key `INTEGRATION_ENCRYPTION_KEY` or HKDF from `MANUS_JWT_SECRET`.
- Git: canonical repo **https://github.com/Phk006/neura-ai** (private, connected via Webdev, verified). Mirror **https://github.com/Phk006/Neura-ai-** (public): local branch `mirror-main`, remote `mirror`; after each checkpoint run `scripts/mirror.sh` (merge main into mirror-main, push to mirror main). User's original README description in Neura-ai- (overwritten by merge) must be restored into project README during docs phase: "NEURA AI is an intelligent, autonomous personal AI assistant designed to transform how people interact with technology and manage their digital lives. Powered by advanced AI models, intelligent automation and third-party integrations, NEURA AI goes beyond traditional chatbots by understanding natural-language commands, planning tasks …" (full text: `git show mirror/main~1:README.md` → commit 553a707).
- Auto-publish is OFF.

## Status
| Area | Status |
| --- | --- |
| Phase 1 inspection + plan | DONE (plan.md) |
| Supabase migration + RLS + storage bucket | WRITTEN (supabase/migrations/20261128000001_neura_init.sql) — apply via MCP |
| Server foundations (logger, crypto, rate limit, content safety) | IMPLEMENTED, not tested |
| Integration layer (http, providers/OAuth) | IMPLEMENTED, needs Supabase repo rewrite |
| server/repos/* | Written for MySQL — REWRITE for Supabase |
| Tool registry + engine + SSE | NOT STARTED |
| Frontend | NOT STARTED |
| Voice, files, docs, tests | NOT STARTED |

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
