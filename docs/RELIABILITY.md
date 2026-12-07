# NEURA AI Reliability Work — 2026-12-07

## Scope

This delivery focuses on phases 1–3 of the [user's improvement roadmap](requirements/reliability-roadmap-2026-12-01.md): compiler/CI diagnosis, fail-closed routing, meaningful tests and safe restart recovery. It deliberately does not attempt all 37 recommendations at once.

## CI diagnosis and compiler decision

The inspected failing GitHub run is [46446021151](https://github.com/Phk006/Neura-ai-/actions/runs/46446021151), on a Dependabot development-dependencies PR (`27fd43b`). That PR upgrades TypeScript to 7.0.2, Vite to 8.4.0 and Vitest to 5.1.2 together. Its type-check fails with `TS5102: Option 'baseUrl' has been removed`.

The existing dependency line remains TypeScript **5.9.3**, Vite **7.3.7** and Vitest **2.1.9**. No downgrade or broad multi-major upgrade was made. `baseUrl` was removed; aliases remain explicit and relative to `tsconfig.json`: `@/*` → `./client/src/*`, `@shared/*` → `./shared/*`.

Local verification passes `pnpm check` (source and test fixture types), `pnpm test` (**8 files, 73 tests**), a separate TypeScript 7.0.2 compatibility check, and `pnpm build`. The build emits a non-fatal chunk-size advisory. GitHub Actions also passed all stages on mirror main commit `8a6817f`: [run 47764678323](https://github.com/Phk006/Neura-ai-/actions/runs/47764678323). CI uses frozen-lockfile installation, records tool versions, checks source/test types and TS7 compatibility, runs tests and production build, and uploads a JUnit artifact; diagnostic stages continue after a prior check failure while the job still fails overall.

## Routing and permissions

Router output is Zod-validated before trust. Router/network/classification failure yields an explicit task failure with zero tool access; cancellation is not converted to a fallback. The tool registry independently enforces intent: general/unsupported requests get no tools, retrieval gets low-risk tools only, and actions/workflows get selected groups; memory writes require the memory intent. Connected-provider availability is checked separately. High-risk actions always require approval; medium-risk actions require approval by default.

## Safe recovery design

Workers claim tasks with an atomic database lease that becomes ordinary `running` ownership. A heartbeat renews it within a bounded execution window. Checkpoints capture the model context and tool batch before tool handling; owned step inserts/updates/approval decisions use a transactional database function that locks and validates the parent task in the same transaction.

Use **Activity History → expand a running task → Recover safely** after a lease expires. Recovery is user-triggered, not a scheduler. Completed tool outcomes are reused, pending approvals remain pending, duplicate resumes are rejected, and idempotent interrupted operations may retry with their original idempotency key and bounded attempts. An uncertain non-idempotent action is never automatically repeated. Recovered action results are treated as untrusted content. Old running tasks without a valid checkpoint cannot be recovered and may be cancelled.

Exactly-once external execution is not claimed. A provider can commit immediately before a connection drops; without provider idempotency or later verification, the server cannot know the result.

## Database and test evidence

Migration `supabase/migrations/20261201000003_task_leases.sql` was applied to the configured Supabase project. The rollback-only database regression verified lease claim/duplicate denial, owned step insert, wrong/stale worker denial, one-time approval transition, verified step outcome, cross-user task/step/RPC denial, expired lease reclamation and cancellation guard. It ran inside a transaction and was rolled back.

The automated 73-test suite includes deterministic mocked workflows for approval, rejection, duplicate resume, cancellation, lost ownership, recovered terminal results, idempotent retry, uncertain non-idempotent action, pending approval, disconnected provider, invalid stored arguments, routing failure, tool-call limits, and security/input cases. No external-provider write was performed. There are currently no connected providers, so live Gmail/Calendar/Notion/GitHub/Vercel execution and verification remain blocked.

## Delivery and remaining work

The managed project still names `Phk006/neura-ai` as canonical, but that repository currently returns 404 / “Repository not found” to this session. Reliability commit `dceb6d6` and status commit `8a6817f` were pushed by normal fast-forward to the user-requested accessible mirror `Phk006/Neura-ai-` (main); mirror CI passed as noted above. The inaccessible primary repository must be restored before the managed checkpoint can proceed; no canonical checkpoint or publication is claimed. Do not silently switch canonical identity to the mirror.

Supabase Security Advisor warns that **Leaked Password Protection is disabled**. Enable it via [Supabase Auth password-security settings](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

The in-memory rate limiter remains single-instance only. Shared rate limiting, encryption-key rotation, broader cross-user RLS and OAuth expiry/replay review, provider live tests, scheduling/offline work, semantic memory, briefings/notifications, cost monitoring, SMTP, and real screenshots remain subsequent work. See [STATUS.md](STATUS.md) for the current evidence table.
