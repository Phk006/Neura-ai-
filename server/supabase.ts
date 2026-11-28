import { createHash } from "node:crypto";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Supabase access for the server.
 *
 * The browser-safe publishable key is used together with the signed-in user's
 * access token, so every query runs as that user and Postgres RLS enforces
 * isolation. No service-role key is used at runtime.
 */
export const SUPABASE_URL = process.env.SUPABASE_URL || "https://gvmvptwxizqpwznnuysi.supabase.co";
export const SUPABASE_PUBLISHABLE_KEY =
  process.env.SUPABASE_PUBLISHABLE_KEY || "sb_publishable_RDaLrTU34KVaEo1lfTFASA_B1ztKJ9j";

export type AuthUser = { id: string; email: string | null; displayName: string | null };
export type AuthContext = { user: AuthUser; token: string; sb: SupabaseClient };

const baseClient = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

export function userClient(token: string): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/** Short-lived cache of verified tokens to avoid an Auth round-trip per request. */
const verified = new Map<string, { user: AuthUser; until: number }>();
const CACHE_MS = 60_000;

function tokenKey(token: string) {
  return createHash("sha256").update(token).digest("base64url");
}

function tokenExpiry(token: string): number | null {
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8"));
    return typeof payload.exp === "number" ? payload.exp * 1000 : null;
  } catch {
    return null;
  }
}

/** Verify a Supabase access token with Supabase Auth. Returns null when invalid. */
export async function verifyToken(token: string): Promise<AuthUser | null> {
  if (!token || token.length > 4096 || token.split(".").length !== 3) return null;
  const key = tokenKey(token);
  const now = Date.now();
  const hit = verified.get(key);
  if (hit && hit.until > now) return hit.user;

  const { data, error } = await baseClient.auth.getUser(token);
  if (error || !data.user) {
    verified.delete(key);
    return null;
  }
  const user: AuthUser = {
    id: data.user.id,
    email: data.user.email ?? null,
    displayName: (data.user.user_metadata?.display_name as string | undefined) ?? null,
  };
  const exp = tokenExpiry(token) ?? now + CACHE_MS;
  verified.set(key, { user, until: Math.min(now + CACHE_MS, exp) });
  if (verified.size > 5000) {
    verified.forEach((v, k) => v.until <= now && verified.delete(k));
  }
  return user;
}

export function bearerToken(header: string | string[] | undefined): string | null {
  const value = Array.isArray(header) ? header[0] : header;
  if (!value?.startsWith("Bearer ")) return null;
  return value.slice(7).trim() || null;
}

export async function authenticate(authorization: string | string[] | undefined): Promise<AuthContext | null> {
  const token = bearerToken(authorization);
  if (!token) return null;
  const user = await verifyToken(token);
  if (!user) return null;
  return { user, token, sb: userClient(token) };
}
