# Changelog

Notable repository changes are recorded here. NEURA AI is under active development; an entry does not imply that every planned capability is production-ready.

## Unreleased
- Added repository contribution and community guidelines.
- Added GitHub Actions CI for type-checking, tests, and production builds.
- Added Dependabot and structured issue / pull-request templates.
- Added a repository guide and clarified the current Manus + Supabase architecture.
- Removed the obsolete TypeScript `baseUrl` option while retaining the existing compatible dependency line; added source/test type checks and TypeScript 7 compatibility coverage.
- Hardened tool routing with validated classification, tool-free failure, and independent intent and provider enforcement.
- Added task leases, transactional owner-checked step mutations, durable checkpoints, explicit safe recovery, and approval/recovery regression tests.
- Applied the task-lease migration; local verification passed 73 tests, type checks, TypeScript 7 compatibility and production build. GitHub Actions passed on mirror main (run `47764678323`). Live provider tests, canonical checkpoint/publication and later roadmap phases remain outstanding; see `docs/STATUS.md`.
