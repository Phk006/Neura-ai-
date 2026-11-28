import type { CreateExpressContextOptions } from "@trpc/server/adapters/express";
import { getRequestId } from "../lib/logger";
import { authenticate, type AuthContext } from "../supabase";

export type TrpcContext = {
  req: CreateExpressContextOptions["req"];
  res: CreateExpressContextOptions["res"];
  auth: AuthContext | null;
  requestId: string | undefined;
};

export async function createContext(opts: CreateExpressContextOptions): Promise<TrpcContext> {
  let auth: AuthContext | null = null;
  try {
    auth = await authenticate(opts.req.headers.authorization);
  } catch {
    auth = null; // Auth service unreachable: treat as signed out (fail closed).
  }
  return { req: opts.req, res: opts.res, auth, requestId: getRequestId(opts.req) };
}
