import { randomBytes } from "node:crypto";
import type { IntegrationProvider } from "@shared/neura";
import {
  consumeOAuthState,
  createOAuthState,
  getIntegration,
  markIntegrationError,
  saveIntegration,
  type Db,
} from "../repos";
import { IntegrationError, NOT_CONFIGURED_MESSAGE, requestJson } from "./http";

type ProviderSpec = {
  id: IntegrationProvider;
  name: string;
  description: string;
  capabilities: string[];
  oauth?: {
    clientIdEnv: string;
    clientSecretEnv: string;
    authorizeUrl: string;
    tokenUrl: string;
    scopes: string[];
    extraParams?: Record<string, string>;
    tokenAuth: "body" | "basic-json";
  };
  /** Personal access tokens are accepted for these providers. */
  tokenConnect?: { label: string; helpUrl: string };
  identify: (token: string) => Promise<string>;
};

const GOOGLE_SCOPES = [
  "openid",
  "email",
  "https://www.googleapis.com/auth/gmail.readonly",
  "https://www.googleapis.com/auth/gmail.compose",
  "https://www.googleapis.com/auth/gmail.send",
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
];

export const PROVIDERS: Record<IntegrationProvider, ProviderSpec> = {
  google: {
    id: "google",
    name: "Gmail & Google Calendar",
    description: "Search and summarise email, draft and send approved replies, manage calendar events.",
    capabilities: ["Search emails", "Read messages", "Draft replies", "Send approved emails", "List events", "Check availability", "Create / update / delete approved events"],
    oauth: {
      clientIdEnv: "GOOGLE_CLIENT_ID",
      clientSecretEnv: "GOOGLE_CLIENT_SECRET",
      authorizeUrl: "https://accounts.google.com/o/oauth2/v2/auth",
      tokenUrl: "https://oauth2.googleapis.com/token",
      scopes: GOOGLE_SCOPES,
      extraParams: { access_type: "offline", prompt: "consent", include_granted_scopes: "true" },
      tokenAuth: "body",
    },
    identify: async token => {
      const { data } = await requestJson("google", "https://www.googleapis.com/oauth2/v3/userinfo", {
        headers: { Authorization: `Bearer ${token}` },
      });
      return data?.email ?? "Google account";
    },
  },
  notion: {
    id: "notion",
    name: "Notion",
    description: "Search pages, read content, create notes and append updates.",
    capabilities: ["Search pages", "Read page content", "Create notes", "Append to pages"],
    oauth: {
      clientIdEnv: "NOTION_CLIENT_ID",
      clientSecretEnv: "NOTION_CLIENT_SECRET",
      authorizeUrl: "https://api.notion.com/v1/oauth/authorize",
      tokenUrl: "https://api.notion.com/v1/oauth/token",
      scopes: [],
      extraParams: { owner: "user" },
      tokenAuth: "basic-json",
    },
    tokenConnect: { label: "Notion internal integration secret", helpUrl: "https://www.notion.so/profile/integrations" },
    identify: async token => {
      const { data } = await requestJson("notion", "https://api.notion.com/v1/users/me", {
        headers: { Authorization: `Bearer ${token}`, "Notion-Version": "2022-06-28" },
      });
      return data?.bot?.workspace_name ?? data?.name ?? "Notion workspace";
    },
  },
  github: {
    id: "github",
    name: "GitHub",
    description: "List repositories, inspect issues, pull requests and commits, create approved issues.",
    capabilities: ["List repositories", "Inspect repository", "List issues", "Review pull requests", "Summarise commits", "Create approved issues"],
    oauth: {
      clientIdEnv: "GITHUB_CLIENT_ID",
      clientSecretEnv: "GITHUB_CLIENT_SECRET",
      authorizeUrl: "https://github.com/login/oauth/authorize",
      tokenUrl: "https://github.com/login/oauth/access_token",
      scopes: ["repo", "read:user"],
      tokenAuth: "body",
    },
    tokenConnect: { label: "GitHub fine-grained personal access token", helpUrl: "https://github.com/settings/personal-access-tokens" },
    identify: async token => {
      const { data } = await requestJson("github", "https://api.github.com/user", {
        headers: { Authorization: `Bearer ${token}`, "X-GitHub-Api-Version": "2022-11-28" },
      });
      return data?.login ?? "GitHub account";
    },
  },
  vercel: {
    id: "vercel",
    name: "Vercel",
    description: "Read deployment information, build status and failures.",
    capabilities: ["List deployments", "Inspect deployment status", "Show build information", "Report failures"],
    tokenConnect: { label: "Vercel access token (read)", helpUrl: "https://vercel.com/account/tokens" },
    identify: async token => {
      const { data } = await requestJson("vercel", "https://api.vercel.com/v2/user", {
        headers: { Authorization: `Bearer ${token}` },
      });
      return data?.user?.username ?? data?.user?.email ?? "Vercel account";
    },
  },
};

export function oauthConfigured(provider: IntegrationProvider) {
  const o = PROVIDERS[provider].oauth;
  return Boolean(o && process.env[o.clientIdEnv] && process.env[o.clientSecretEnv]);
}

/** Validate the browser-supplied origin used to build the callback URL. */
export function validateOrigin(origin: string): string {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw new IntegrationError("Invalid origin", "internal", null, false, "invalid_request");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !local) {
    throw new IntegrationError("OAuth callbacks require HTTPS", "internal", null, false, "invalid_request");
  }
  return url.origin;
}

export function callbackUri(origin: string, provider: IntegrationProvider) {
  return `${origin}/integrations/${provider}/callback`;
}

export async function startOAuth(db: Db, provider: IntegrationProvider, origin: string) {
  const spec = PROVIDERS[provider];
  if (!spec.oauth || !oauthConfigured(provider)) {
    throw new IntegrationError(NOT_CONFIGURED_MESSAGE, provider, null, false, "not_configured");
  }
  const redirectUri = callbackUri(validateOrigin(origin), provider);
  const state = randomBytes(24).toString("base64url");
  await createOAuthState(db, provider, state, redirectUri);
  const url = new URL(spec.oauth.authorizeUrl);
  url.searchParams.set("client_id", process.env[spec.oauth.clientIdEnv]!);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("state", state);
  if (spec.oauth.scopes.length) url.searchParams.set("scope", spec.oauth.scopes.join(" "));
  for (const [k, v] of Object.entries(spec.oauth.extraParams ?? {})) url.searchParams.set(k, v);
  return url.toString();
}

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
};

async function tokenRequest(provider: IntegrationProvider, params: Record<string, string>) {
  const o = PROVIDERS[provider].oauth!;
  const clientId = process.env[o.clientIdEnv]!;
  const clientSecret = process.env[o.clientSecretEnv]!;
  const res =
    o.tokenAuth === "basic-json"
      ? await requestJson<TokenResponse>(provider, o.tokenUrl, {
          method: "POST",
          headers: { Authorization: `Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString("base64")}` },
          body: params,
        })
      : await requestJson<TokenResponse>(provider, o.tokenUrl, {
          method: "POST",
          form: { ...params, client_id: clientId, client_secret: clientSecret },
        });
  if (!res.data?.access_token) {
    throw new IntegrationError(
      `${provider} token exchange failed: ${res.data?.error_description ?? res.data?.error ?? "no token returned"}`,
      provider,
      res.status,
      false,
      "invalid_request"
    );
  }
  return res.data;
}

/**
 * Complete the OAuth callback. The state must exist, be unexpired, match the
 * provider, and belong to the currently signed-in user (fail closed).
 */
export async function completeOAuth(db: Db, provider: IntegrationProvider, code: string, state: string) {
  if (!oauthConfigured(provider)) {
    throw new IntegrationError(NOT_CONFIGURED_MESSAGE, provider, null, false, "not_configured");
  }
  // RLS + explicit filter: only a state created by this signed-in user can be consumed.
  const row = await consumeOAuthState(db, state);
  if (!row || row.provider !== provider) {
    throw new IntegrationError("Invalid or expired authorization request. Please try connecting again.", provider, null, false, "invalid_request");
  }
  const tok = await tokenRequest(provider, {
    grant_type: "authorization_code",
    code,
    redirect_uri: row.redirect_uri,
  });
  const label = await PROVIDERS[provider].identify(tok.access_token!).catch(() => null);
  await saveIntegration(db, provider, {
    accessToken: tok.access_token!,
    refreshToken: tok.refresh_token ?? null,
    expiresAt: tok.expires_in ? new Date(Date.now() + tok.expires_in * 1000) : null,
    scopes: tok.scope ?? PROVIDERS[provider].oauth!.scopes.join(" "),
    accountLabel: label,
  });
  return { label };
}

/** Connect with a user-supplied token; the token is verified before storage. */
export async function connectWithToken(db: Db, provider: IntegrationProvider, token: string) {
  if (!PROVIDERS[provider].tokenConnect) {
    throw new IntegrationError("This integration requires OAuth.", provider, null, false, "invalid_request");
  }
  const label = await PROVIDERS[provider].identify(token.trim());
  await saveIntegration(db, provider, { accessToken: token.trim(), accountLabel: label, scopes: "token" });
  return label;
}

/** Return a valid access token, refreshing it when it is about to expire. */
export async function getAccessToken(db: Db, provider: IntegrationProvider): Promise<string> {
  const integ = await getIntegration(db, provider);
  if (!integ) {
    throw new IntegrationError(
      `${PROVIDERS[provider].name} is not connected. ${NOT_CONFIGURED_MESSAGE}`,
      provider,
      null,
      false,
      "not_connected"
    );
  }
  const expiring = integ.expires_at && new Date(integ.expires_at).getTime() < Date.now() + 60_000;
  if (!expiring) return integ.accessToken;
  if (!integ.refreshToken || !oauthConfigured(provider)) {
    await markIntegrationError(db, provider, "Access token expired");
    throw new IntegrationError(
      `${PROVIDERS[provider].name} authorization expired. Reconnect it in Connected Apps.`,
      provider,
      401,
      false,
      "auth_expired"
    );
  }
  try {
    const tok = await tokenRequest(provider, {
      grant_type: "refresh_token",
      refresh_token: integ.refreshToken,
    });
    await saveIntegration(db, provider, {
      accessToken: tok.access_token!,
      refreshToken: tok.refresh_token ?? null,
      expiresAt: tok.expires_in ? new Date(Date.now() + tok.expires_in * 1000) : null,
      scopes: tok.scope ?? integ.scopes,
      accountLabel: integ.account_label,
    });
    return tok.access_token!;
  } catch (error) {
    await markIntegrationError(db, provider, "Token refresh failed");
    throw new IntegrationError(
      `${PROVIDERS[provider].name} authorization could not be refreshed. Reconnect it in Connected Apps.`,
      provider,
      401,
      false,
      "auth_expired"
    );
  }
}
