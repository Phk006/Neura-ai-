# NEURA AI Database

Supabase PostgreSQL is the authoritative store. The deployed server does not use a service-role key. Every request uses a client authenticated with the user's Supabase JWT; owner-only RLS applies to reads and writes. Legacy Drizzle/MySQL starter files are not the application data store.

## Tables

| Table | Data | Ownership / relationships |
| --- | --- | --- |
| `profiles` | Display name and profile timestamps | `id = auth.uid()`; created by sign-up trigger |
| `user_preferences` | Voice language/rate, auto-speak, max steps, medium-risk approval setting | `user_id = auth.uid()` |
| `conversations` | Conversation title and timestamps | User-owned |
| `messages` | User and assistant text, optional task reference | User-owned; trigger ensures parent conversation has the same owner |
| `user_memories` | Category, content, source, timestamps | User-owned; credentials refused by API |
| `connected_integrations` | Provider, encrypted tokens, scopes, status, expiry, account label | User-owned; decrypted only on server |
| `oauth_states` | One-time OAuth state, provider, redirect URI, expiry | User-owned; consumed once |
| `tasks` | Objective, intent, plan, status, budgets, private checkpoint, result/error, worker lease | User-owned; worker-token checks prevent concurrent execution |
| `task_steps` | Sequence, call ID, permission, input/output, attempts, idempotency key, verification, status | User-owned; trigger checks parent task ownership; unique idempotency key |
| `activity_logs` | Audit events, summary, level, request/task IDs, metadata | Owner-only select/insert; no user update/delete policy |
| `automation_rules` | Reserved trigger/action configuration | Schema only; scheduled execution not implemented |
| `uploaded_files` | File metadata, extracted text, private storage path | User-owned |

All 12 tables have RLS enabled. The private `user-files` bucket permits access only under the authenticated user's path. Indexes support owner/timestamp listings and task/provider lookups.

## Migrations

Apply immutable migration files in order:

1. `20261128000001_neura_init.sql`: tables, ownership triggers, RLS, private bucket.
2. `20261128000002_revoke_definer_exec.sql`: remove public execution of the security-definer sign-up trigger function.
3. `20261201000003_task_leases.sql`: add nullable `worker_token` and `lease_expires_at` to `tasks` for recovery and atomic claims. Existing rows remain intact; legacy running tasks without valid checkpoints are not automatically replayed.

Forward migrations are in `supabase/migrations`; corresponding rollback SQL is in `supabase/rollback` where available. Never edit an applied migration in place. Confirm deployment and migration status in [STATUS.md](STATUS.md); a checked-in SQL file alone does not prove it is applied.

## Backup and restore

Before migration/rollback, export the database using the Supabase backup facility or `supabase db dump` through an appropriately authorised administrative connection. Store encrypted backups outside Git. Export Storage objects separately; SQL metadata does not contain uploaded bytes. Retain the encryption key used for provider tokens in a separate secure backup; encrypted token rows are unusable without it. Test restoration into a separate project before relying on the backup.

Restoring a database does not prove that an external action has or has not happened. Keep completed step records and idempotency keys, and manually verify uncertain writes with the provider before retrying. Stop execution workers while restoring; do not let an old worker continue against the restored database.
