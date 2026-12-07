# NEURA AI API

All private endpoints require `Authorization: Bearer <Supabase access token>`. The server verifies the token; database queries execute with that user's RLS permissions. Never send provider tokens to agent endpoints. Connect them using the dedicated integration mutation.

## Health

`GET /api/health` is public and returns `{ "ok": true }`.

## Agent streams

JSON POST requests return Server-Sent Events (`text/event-stream`). Each event is a JSON object in a `data:` line. Event types are `task`, `plan`, `step`, `delta`, `approval`, `done`, `error`; their exact shapes are defined in `shared/neura.ts`. Keep streaming until `done`; an HTTP 200 alone does not mean the task succeeded. A disconnected browser does not cancel a bounded server-side task.

| Endpoint | JSON body | Behaviour |
| --- | --- | --- |
| `POST /api/agent/run` | `message`, optional `conversationId`, optional `fileIds` (up to 5), `timezone`, `voice` | Validate and classify the request, persist the task, stream plans/text/tool steps. No tools execute if classification fails. |
| `POST /api/agent/resume` | `taskId`, `decisions: [{stepId, approve}]` | Explicitly decide every pending action, claim the task atomically, validate persisted arguments, execute approved actions, continue the task. |
| `POST /api/agent/recover` | `taskId` | Recover a running task only after its worker lease expires and a valid recovery checkpoint exists. Reuse completed results; do not replay uncertain non-idempotent writes. Pending approvals remain pending. |
| `POST /api/agent/cancel` | `taskId` | Cancel the task; JSON `{cancelled: boolean}`. |

Run messages are limited to 8,000 characters. The API applies per-user rate limits and returns HTTP 429 with `Retry-After` when exceeded. Authentication failures return 401; validation failures return 400.

## Files

`POST /api/files/upload?name=<encoded filename>` uses an `application/octet-stream` body, not multipart. PDF, DOCX, TXT and CSV only; up to 10 MB. Both extension and content signatures are checked. The response contains metadata and extraction status; success at storage does not imply successful text extraction. Oversized bodies return 413.

## tRPC

Use the generated typed client in `client/src/lib/trpc.ts`. Queries use GET and mutations use POST under `/api/trpc/<procedure>`. The transport uses SuperJSON; raw calls wrap input as `{ "json": <input> }` (URL-encoded for GET). The client includes the bearer token.

| Namespace | Procedures |
| --- | --- |
| `health` | Public readiness query |
| `me` | `get`, `updateProfile({displayName})`, `savePreferences({...})` |
| `overview` | Counts, recent activity, active tasks, connected providers, pending approvals |
| `memory` | `list({category?, query?})`, `create({category, content})`, `update({id, category?, content?})`, `delete({id})` |
| `conversations` | `list`, `messages({id})`, `rename({id, title})`, `delete({id})` |
| `tasks` | `list({limit?, offset?})`, `get({id})`, `pendingApprovals`, `cancel({id})` |
| `activity` | `list({type?, limit?, offset?})` |
| `integrations` | `list`, `startOAuth({provider, origin})`, `completeOAuth({provider, code, state})`, `connectToken({provider, token})`, `disconnect({provider})` |
| `files` | `list`, `delete({id})` |

`tasks.get` returns sanitized task details, steps and recovery eligibility. Private model messages, durable approval decisions and worker tokens are never returned. Integration listings contain status/account labels only, never credentials. UUIDs are required for task, conversation, memory, step and file identifiers. Validation details are in `server/routers.ts` and `server/agentRoutes.ts`.
