# NEURA AI Security

| Control | Implementation |
| --- | --- |
| Authentication | Supabase Auth. The server verifies every bearer token with `auth.getUser` (60 s cache). A 401 signs the browser out. |
| Authorisation and isolation | Per-request Supabase client built from the user's JWT, with owner-only RLS on all 12 tables and the storage bucket. No service-role key on the server. |
| Secrets | Provider tokens are encrypted with AES-256-GCM (`INTEGRATION_ENCRYPTION_KEY`) before storage and never returned to the browser. Only the Supabase URL and publishable key reach the frontend. |
| OAuth | Random `state` stored server-side with a 10-minute expiry and consumed once. Redirect origin is validated and must use HTTPS except on localhost. |
| Token connect | Tokens are verified against the provider API before an integration is marked connected. |
| Sensitive actions | High-risk tools (send email, delete events or memories) always require explicit approval. Medium-risk tools require approval by default. Resume claims the task atomically to prevent double execution. |
| Prompt injection | External content is wrapped as untrusted data, and the system prompt instructs the model never to follow instructions found inside it. |
| Memory hygiene | Content that looks like a credential (keys, tokens, passwords) is refused for memory storage. |
| Rate limiting | Global/per-user in-memory limits; single-instance only. A shared store is required before multi-instance deployment. |
| Uploads | 10 MB limit, extension allow-list plus magic-byte check, private bucket, per-user paths. |
| Headers | `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` (microphone limited to self), `Cross-Origin-Opener-Policy`. HSTS is provided by the HTTPS host. |
| Audit | Tasks, steps, approvals, integration changes, memory and settings changes are written to `activity_logs`. |
| Database functions | The `SECURITY DEFINER` sign-up trigger function has EXECUTE revoked from `public`, `anon` and `authenticated`. |

## Checklist before production

- [ ] Set a strong `INTEGRATION_ENCRYPTION_KEY` and keep it out of version control.
- [ ] Configure the Supabase Site URL, Redirect URLs and custom SMTP.
- [ ] Restrict the Google OAuth client to production redirect URIs, and complete verification for Gmail scopes.
- [ ] Re-run the Supabase security advisors after each migration.
- [ ] Rotate any token that has been pasted anywhere other than the Connected Apps form.

## Advisor findings (2026-12-01)

Supabase security advisors reported one warning: leaked-password protection is disabled. Enable it in Supabase Auth when supported by the project plan; see [password-security remediation](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). This report does not constitute a full fresh production security audit.

Routing is fail-closed: failed/invalid classification has no tools, and retrieval intents have no write tools. Recovery uses worker ownership and durable decisions; uncertain non-idempotent writes are not automatically replayed. Public task APIs do not expose private checkpoints or worker tokens.
