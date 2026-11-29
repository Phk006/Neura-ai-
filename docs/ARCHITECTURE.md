# NEURA AI Architecture

## Overview

```
Browser (React SPA)
  ├─ Supabase Auth (publishable key)  ── session JWT
  ├─ tRPC  /api/trpc/*   (Bearer JWT)  ── queries/mutations
  └─ SSE   /api/agent/*  (Bearer JWT)  ── streaming agent runs
          │
Express server (server/_core/index.ts)
  ├─ security headers, request logger, rate limiting
  ├─ authenticate(): verifies JWT with Supabase (60 s cache)
  ├─ userClient(token): per-request Supabase client, so RLS applies to every query
  ├─ AI engine (server/ai): router model → agent model with tool calls
  ├─ Tool registry (server/tools): memory, documents, Gmail, Calendar, Notion, GitHub, Vercel
  └─ Integrations (server/integrations): OAuth / token connect, refresh, HTTP client
          │
Supabase: Postgres (RLS on every table), Auth, private Storage bucket `user-files`
```

The server never holds a service-role key. Every database call runs as the signed-in user, so Postgres row-level security enforces isolation. Explicit `user_id` filters add defence in depth.

## Folder structure

| Path | Responsibility |
| --- | --- |
| `client/src/pages` | Route pages (Overview, Assistant, Voice, Automations, Apps, Memory, Activity, Settings, Login, ResetPassword, OAuthCallback) |
| `client/src/components/neura` | App shell, brand primitives, command bar, chat thread, approvals, right-hand task panel |
| `client/src/contexts/AssistantContext.tsx` | Shared run state: streaming text, plan, steps, approvals, cancel |
| `client/src/hooks/useVoice.ts` | Web Speech recognition and synthesis |
| `client/src/lib` | Supabase browser client and auth provider, SSE client, tRPC client |
| `server/routers.ts` | tRPC API (profile, overview, memory, conversations, tasks, activity, integrations, files) |
| `server/agentRoutes.ts` | SSE `run` / `resume` / `cancel`, file upload |
| `server/ai` | LLM client, intent router, execution engine |
| `server/tools` | Tool registry and tool implementations |
| `server/integrations` | Provider specs, OAuth flow, token verification and refresh |
| `server/security` | AES-GCM token encryption, rate limiter, untrusted-content wrapping, credential detection |
| `server/repos.ts` | All Supabase data access |
| `shared/neura.ts` | Types shared by client and server (events, statuses, providers) |
| `supabase/migrations` | Schema, RLS policies, storage bucket |

## Agent execution flow

1. **Route.** A small, fast model classifies the request with a JSON schema. It returns the intent, a title, a structured plan and the tool groups needed. Only those tool groups are exposed to the agent model.
2. **Execute.** The agent model streams text and tool calls, bounded by the user's `max_steps` preference.
   - Low-risk tools run in parallel.
   - Auto-approved writes run sequentially.
   - High-risk tools always pause for approval. Medium-risk tools pause when "require approval for medium-risk actions" is on, which is the default.
3. **Approve.** The task is saved as `awaiting_approval` together with its state. The UI shows each pending action. `POST /api/agent/resume` claims the task atomically and executes the approved steps; rejected steps are recorded as `rejected`.
4. **Verify.** Write tools re-fetch the result where the API allows it (for example, the created calendar event). Retries apply only to idempotent tools. Calendar event IDs are derived from an idempotency key, so a retry cannot create duplicates.
5. **Safety.** Content from external services is wrapped as untrusted data before it reaches the model, which mitigates prompt injection. Cancellation goes through an abort registry.
6. **Audit.** Every task, step and integration change is written to `activity_logs`.

SSE event types (`shared/neura.ts`): `task`, `plan`, `step`, `delta`, `approval`, `done`, `error`.

## Data model (Supabase)

`profiles`, `user_preferences`, `user_memories`, `conversations`, `messages`, `tasks`, `task_steps`, `activity_logs`, `connected_integrations` (tokens encrypted with AES-256-GCM), `oauth_states`, `uploaded_files`, `automation_rules` (reserved for scheduled automations), plus the `user-files` storage bucket. Every table has owner-only RLS policies. A trigger creates the profile and preferences rows on sign-up.

## Tools

| Group | Tools | Permission |
| --- | --- | --- |
| Memory | `memory_search`, `memory_save`, `memory_delete` | low / medium / high |
| Documents | `documents_list`, `documents_read` | low |
| Gmail | `gmail_search`, `gmail_read`, `gmail_create_draft`, `gmail_send` | low / medium / high |
| Calendar | `calendar_list_events`, `calendar_check_availability`, `calendar_create_event`, `calendar_update_event`, `calendar_delete_event` | low / medium / high |
| Notion | `notion_search`, `notion_get_page`, `notion_create_page`, `notion_append` | low / medium |
| GitHub | `github_list_repos`, `github_get_repo`, `github_list_issues`, `github_list_pull_requests`, `github_list_commits`, `github_create_issue` | low / medium |
| Vercel | `vercel_list_deployments`, `vercel_get_deployment` | low |

Each tool declares a name, a description, a Zod input schema (converted to JSON Schema for the model), a permission level, a timeout, an idempotency flag, a handler and an optional verifier. The exact permission for each tool is shown on the Connected Apps page.
