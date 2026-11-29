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
| Rate limiting | Global and per-user limits on the API and agent endpoints. |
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
