NEURA AI — Complete Fix & Improvement Roadmap
🔴 Priority 1: Fix these before anything else
These are the most important issues I found.
#	Issue	What needs to be fixed
1	CI pipeline failing	GitHub Actions currently fails during TypeScript checking.
2	TypeScript configuration	tsconfig.json uses baseUrl, which the installed TypeScript 7.0.2 has removed.
3	Automated testing	The CI test and build stages are skipped because type-checking fails.
4	Agent routing fallback	If the AI request router fails, server/ai/router.ts exposes every tool group. Replace this with a safer, restricted fallback.
5	External integrations	Gmail, Calendar, Notion, GitHub and Vercel need proper live integration testing.
6	Approval execution	Test the complete approval → execution → verification flow with actual connected providers.


1. Fix the CI pipeline
This is the first thing I would fix.

The latest inspected CI run reports:

tsconfig.json(17,5): error TS5102: Option 'baseUrl' has been removed.

The installed TypeScript version is 7.0.2.

What to do:
- Remove the obsolete baseUrl configuration.
- Verify the existing path aliases still resolve correctly.
- Run pnpm check.
- Run pnpm test.
- Run pnpm build.
- Confirm all three GitHub Actions stages pass.
Also check whether the project should remain on TypeScript 7 or pin a compatible version. Don't downgrade blindly; verify compatibility with the current Vite and Vitest versions.

Inspect the failing CI run
2. Make agent routing safer
I found an important fallback in:

server/ai/router.ts

When the router model fails, it currently exposes all tool groups.

That is not ideal for an AI agent that can send emails, create calendar events and modify external services.

Fix:
- Never expose every connected tool just because routing failed.
- Use a restricted fallback.
- Require explicit intent classification before allowing actions.
- Keep sensitive operations behind the approval system.
- Log routing failures for debugging.
This should be treated as a security and reliability improvement.
🟠 Priority 2: Improve the AI agent itself
Your agent already has an execution engine, structured plans, tool calling, task persistence and approval handling.

Now make the experience more reliable.
#	Improvement	Expected result
7	Better intent detection	Understand what the user actually wants
8	Conversation context	Remember relevant previous messages
9	Task recovery	Recover interrupted tasks safely
10	Tool failure recovery	Retry appropriate failed operations
11	Execution verification	Confirm that actions actually happened
12	Better error explanations	Explain why an operation failed
13	Cost monitoring	Track model usage and estimated cost
14	Execution limits	Prevent infinite loops and excessive model calls


Particularly important: Task recovery
Imagine this:

You ask NEURA AI to prepare a meeting, update your Notion page and draft an email.

Halfway through, the server restarts.

The system should know:
- Which steps completed.
- Which steps failed.
- Which steps are waiting for approval.
- Which steps can safely resume.
- Which steps must not execute twice.
Your current architecture persists task state, but recovery after process restarts needs explicit testing and implementation.
🟡 Priority 3: Complete the existing features
I wouldn't introduce new integrations until the current ones work reliably.
15. Gmail
- Search emails.
- Read messages.
- Create drafts.
- Send only after approval.
- Handle expired OAuth tokens.
- Test Gmail scopes and permissions.
16. Google Calendar
- Retrieve upcoming events.
- Check availability.
- Create events.
- Update and delete events with approval.
- Prevent duplicate event creation.
17. Notion
- Search pages.
- Read page content.
- Create pages.
- Append information.
- Handle missing page permissions.
18. GitHub
- List repositories.
- Inspect issues and pull requests.
- Summarise commits.
- Create issues after approval.
19. Vercel
- Retrieve deployments.
- Inspect build status.
- Explain deployment failures.
My recommendation: Complete Google integration testing first, then Notion and GitHub, followed by Vercel.
🔵 Priority 4: Build the missing product capabilities
These are features that would make NEURA AI feel like a complete product.
#	Feature	Importance
20	Scheduled automations	Very high
21	Semantic memory search	High
22	Smart daily briefing	High
23	Notification centre	High
24	Automation execution history	High
25	Voice interaction improvements	Medium
26	Multi-step workflow visualisation	High
27	User-defined AI preferences	Medium
28	Exportable task reports	Medium


My top three feature recommendations
A. Autonomous Workflows

Allow users to schedule instructions such as:

"Every morning at 8 AM, summarise my calendar and important unread emails."

The scheduler must run server-side, even when the user is offline.

B. Semantic Memory

Instead of relying only on basic memory search, implement vector-based retrieval so NEURA can find relevant information based on meaning.

C. Daily Intelligence Briefing

Create a personalised dashboard containing:
- Today's meetings.
- Important emails.
- Pending tasks.
- Upcoming deadlines.
- Relevant project updates.
🟣 Priority 5: Security and production readiness
Your project already has several good security foundations: Supabase RLS, encrypted integration tokens, OAuth state validation, approval controls and upload validation.

But I would strengthen these areas:
#	Fix
29	Add automated cross-user RLS isolation tests.
30	Test OAuth state expiry and replay prevention.
31	Test token encryption, decryption and key rotation.
32	Move rate limiting to a shared store before multi-instance deployment.
33	Test prompt injection through emails and uploaded documents.
34	Add upload tests for malformed and oversized files.
35	Review secret handling and production environment variables.
36	Add backup and recovery procedures for user data.
37	Add monitoring for failed integrations and agent executions.


One specific limitation is already documented in server/security/rateLimit.ts: its rate limiter uses in-memory storage and is suitable for a single instance, not distributed deployment.
6. Documentation and repository fixes
Your README has a good foundation now. However, a professional repository needs documentation that accurately reflects the actual implementation.

Fix these:
- [ ] Update docs/STATUS.md after resolving CI failures.
- [ ] Keep README.md feature statuses aligned with tested functionality.
- [ ] Update TODO.md to remove outdated implementation statuses.
- [ ] Document all required environment variables.
- [ ] Add an integration setup guide for each provider.
- [ ] Add screenshots of the actual application.
- [ ] Add API endpoint documentation.
- [ ] Add database schema documentation.
- [ ] Document deployment and rollback procedures.
- [ ] Maintain a proper changelog.
7. The order in which I would work
Don't try to fix all 37 items simultaneously.
Phase	Work	Priority
Phase 1	TypeScript and CI failures	Critical
Phase 2	Agent routing safety and automated tests	Critical
Phase 3	Task recovery and execution reliability	Critical
Phase 4	Gmail and Calendar integration testing	High
Phase 5	Notion, GitHub and Vercel testing	High
Phase 6	Scheduled automations	High
Phase 7	Semantic memory and daily briefing	High
Phase 8	Security hardening and monitoring	High
Phase 9	UI polish and documentation	Medium


My final verdict
NEURA AI already has a meaningful foundation. It has authentication, an AI execution engine, connected-app architecture, persistent memory, approval handling and a task history system.

The biggest opportunity now is not adding another chatbot feature.

It is making the existing agent reliable, safe, recoverable and genuinely useful in everyday workflows.
The first five things I would personally fix:
1. Resolve the TypeScript 7 configuration error.
2. Get the entire CI pipeline passing.
3. Fix the agent router's unrestricted fallback.
4. Build meaningful automated tests for the agent and security layers.
5. Implement reliable task recovery.
One important note: I inspected the repository and the available CI results, but I haven't run the application locally or performed a fresh production security audit. Some recommendations therefore need runtime verification.

You can track the current code and fixes here: NEURA AI GitHub repository.

My advice: make NEURA AI dependable before making it more autonomous. That's what will distinguish it from another AI wrapper.