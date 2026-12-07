# NEURA AI Status, Test Report and Roadmap

_Last updated: 2026-12-07_

## Verified in this continuation

These results were run locally against the current working tree unless specifically marked as Supabase or GitHub evidence. This is not a published checkpoint.

| Check | Result |
| --- | --- |
| `pnpm check` (application and test TypeScript) | Pass |
| `pnpm test` | Pass: 8 files, 73 tests |
| TypeScript 7.0.2 compatibility check | Pass |
| `pnpm build` | Pass; Vite reports a bundle-size advisory, not a failure |
| `git diff --check` | Pass |
| `/api/health` | 200, `{"status":"ok"}` |
| `/manus-routes.json` | 200; static route list returned |
| Unauthenticated `/api/agent/recover` and `/api/agent/resume` | 401 for both |
| Supabase lease migration `20261201000003_task_leases` | Applied successfully |
| Rollback-only PostgreSQL lease/RLS/step-RPC regression | Pass: live claim, duplicate denial, step insert, stale/wrong-worker denial, approval replay prevention, verified outcome, cross-user denial, reclaim and cancelled-task guard; rolled back |
| GitHub Actions CI on mirror commit `8a6817f` | Pass: install, version evidence, source/test type checks, TypeScript 7, all tests, production build and JUnit artifact; [run 47764678323](https://github.com/Phk006/Neura-ai-/actions/runs/47764678323) |

The 73 automated tests include router fail-closed cases, security/credential handling, provider configuration guards, files, tool registry, and mocked approval/recovery workflows (approve, reject, duplicate resume, cancellation, worker loss, recovery reuse, retry bounds, uncertain writes, disconnected tools and limits). Mocked provider handlers are not a substitute for live integration calls.

## Current implementation status

- TypeScript `baseUrl` was removed while relative aliases and the existing TypeScript 5.9/Vite 7/Vitest 2 dependency line were retained. The exact prior failure was on a Dependabot multi-major upgrade PR. The current CI workflow now passes on the mirror main commit linked above.
- Router classification is schema-validated and failure is tool-free. The registry separately enforces intent and provider availability. High-risk actions still need explicit approval; medium-risk actions need approval by default.
- Task leases, bounded heartbeat/retries, pre-execution checkpoints, approval persistence, transactional owner-checked step mutation and explicit user-triggered recovery are implemented. A non-idempotent action with uncertain outcome is not automatically replayed.
- Migration is applied to the configured Supabase project. The SQL regression fixture in `tests/sql/task_leases.sql` is rollback-only and targets a dedicated test account.

## Not yet verified / blocked

- Live Gmail, Calendar, Notion, GitHub or Vercel workflows, including provider-side approval → execution → verification. The database currently has zero connected providers; OAuth/API credentials are not configured.
- The optional authenticated manual smoke test requires `NEURA_TEST_EMAIL` and `NEURA_TEST_PASSWORD` for the dedicated test account. They were unavailable in this environment; no test account was created or modified here.
- The canonical checkpoint and auto-publish remain blocked. Reliability commit `dceb6d6` and status commit `8a6817f` were pushed normally to accessible mirror `Phk006/Neura-ai-` (main), and the CI run above passed. The managed project remains configured for `Phk006/neura-ai`, but GitHub reports that repository as unavailable/404 to this session. No canonical checkpoint or publication is claimed.
- Browser-based voice and upload flows have not been re-tested in this continuation.

## Security advisor and remaining roadmap

Supabase Security Advisor still reports **Leaked Password Protection Disabled**. Enable it in Supabase Auth password security: [Supabase password security guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

Still future work: shared/distributed rate limiting, encryption-key rotation, broad RLS/OAuth expiry and replay review, provider live tests, scheduled/offline workflows, semantic memory, briefings/notifications, voice/UI preferences, cost monitoring, SMTP, and real screenshots. The in-memory rate limiter is single-instance only. This status does not claim the entire 37-item roadmap is complete.
