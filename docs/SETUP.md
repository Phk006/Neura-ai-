# NEURA AI Setup and Deployment

## 1. Supabase

1. Run `supabase/migrations/*.sql` in order in the SQL editor, or with `supabase db push`.
2. **Authentication → URL Configuration**
   - Site URL: your production URL, for example `https://neuraai-ae5jd5nu.manus.space`.
   - Redirect URLs: add the production URL and every preview or development origin, for example `http://localhost:3000`.
3. **Authentication → Emails → SMTP.** Supabase's built-in mailer only delivers to members of the project team and is heavily rate limited. Configure a custom SMTP provider (Resend, Postmark, SES and so on) so confirmation and password-reset emails reach real users.
4. Optional: turn off "Confirm email" while testing.

## 2. Environment variables

Copy `.env.example` to `.env`. Server-only values must never be prefixed with `VITE_`.

| Variable | Where | Purpose |
| --- | --- | --- |
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` | server | Verify JWTs and create per-user RLS clients |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | browser | Supabase Auth in the SPA (public by design) |
| `INTEGRATION_ENCRYPTION_KEY` | server | 32-byte key (base64 or hex) for AES-256-GCM encryption of integration tokens |
| `MANUS_API_URL`, `MANUS_API_KEY` | server | OpenAI-compatible chat-completions endpoint |
| `NEURA_ROUTER_MODEL`, `NEURA_AGENT_MODEL` | server | Optional model overrides |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | server | Gmail and Calendar OAuth |
| `NOTION_CLIENT_ID`, `NOTION_CLIENT_SECRET` | server | Optional Notion public OAuth; token connect works without it |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | server | Optional GitHub OAuth app; token connect works without it |

## 3. Gmail and Google Calendar

1. Open [Google Cloud Console → APIs & Services](https://console.cloud.google.com/apis/credentials).
2. Enable the **Gmail API** and the **Google Calendar API**.
3. Configure the **OAuth consent screen**. Choose External, add your account as a test user, and add these scopes:
   - `openid`, `email`
   - `https://www.googleapis.com/auth/gmail.readonly`, `https://www.googleapis.com/auth/gmail.compose`, `https://www.googleapis.com/auth/gmail.send`
   - `https://www.googleapis.com/auth/calendar.events`, `https://www.googleapis.com/auth/calendar.readonly`
4. Create credentials: **OAuth client ID → Web application**. Under **Authorised redirect URIs**, add one entry per origin:
   - `https://neuraai-ae5jd5nu.manus.space/integrations/google/callback`
   - `http://localhost:3000/integrations/google/callback` (development)
   - any preview origin + `/integrations/google/callback`

   The Connected Apps page shows the exact URI for the origin you are using, with a copy button.
5. Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` on the server and restart it. The Google card then shows **Connect with Gmail & Google Calendar**.

While the app is in Google's "Testing" mode, only listed test users can connect, and refresh tokens expire after 7 days. Production use of Gmail scopes requires Google verification.

## 4. Notion

Create an internal integration at <https://www.notion.so/profile/integrations>, copy the secret, and share the pages you want NEURA AI to access with that integration. Then paste the secret on **Connected Apps → Notion**. The server verifies it with `GET /v1/users/me` before saving it, encrypted.

## 5. GitHub

Create a fine-grained personal access token at <https://github.com/settings/personal-access-tokens>. Give it read access to Metadata, Contents, Issues and Pull requests, plus write access to Issues if you want NEURA AI to create issues. Paste it on **Connected Apps → GitHub**. The server verifies it with `GET /user`.

## 6. Vercel

Create a token at <https://vercel.com/account/tokens> and paste it on **Connected Apps → Vercel**. Only read tools are exposed.

## 7. Deployment

`pnpm build` produces `dist/index.js` (the server) and `dist/public` (the SPA). Run it with `NODE_ENV=production node dist/index.js` behind HTTPS. OAuth callbacks require HTTPS except on localhost. The managed deployment publishes automatically from `main`.
