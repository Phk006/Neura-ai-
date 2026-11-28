import { TRPCError } from "@trpc/server";
import { randomUUID } from "node:crypto";
import { getDb } from "../db";

export async function db() {
  const instance = await getDb();
  if (!instance) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Database is unavailable. Please try again shortly.",
    });
  }
  return instance;
}

export const newId = () => randomUUID();

export function clampLimit(limit: number | undefined, def = 20, max = 100) {
  if (!limit || limit < 1) return def;
  return Math.min(limit, max);
}
