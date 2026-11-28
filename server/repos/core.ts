import { and, desc, eq, like, lt, or, sql } from "drizzle-orm";
import {
  activityLogs,
  conversations,
  MEMORY_CATEGORIES,
  messages,
  uploadedFiles,
  userMemories,
  userPreferences,
  type UserPreferences,
} from "../../drizzle/schema";
import { clampLimit, db, newId } from "./base";

export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

/* ------------------------------ Memories ------------------------------ */

export async function listMemories(
  userId: number,
  opts: { query?: string; category?: MemoryCategory; limit?: number } = {}
) {
  const d = await db();
  const conds = [eq(userMemories.userId, userId)];
  if (opts.category) conds.push(eq(userMemories.category, opts.category));
  if (opts.query?.trim()) {
    const terms = opts.query.trim().split(/\s+/).slice(0, 6);
    const termConds = terms.map(t => like(userMemories.content, `%${t.replace(/[%_]/g, "")}%`));
    conds.push(or(...termConds)!);
  }
  return d
    .select()
    .from(userMemories)
    .where(and(...conds))
    .orderBy(desc(userMemories.updatedAt))
    .limit(clampLimit(opts.limit, 50, 200));
}

export async function createMemory(
  userId: number,
  input: { category: MemoryCategory; content: string; source?: "user" | "assistant" }
) {
  const d = await db();
  const id = newId();
  await d.insert(userMemories).values({ id, userId, ...input, source: input.source ?? "user" });
  const [row] = await d.select().from(userMemories).where(eq(userMemories.id, id)).limit(1);
  return row;
}

export async function updateMemory(
  userId: number,
  id: string,
  patch: { category?: MemoryCategory; content?: string }
) {
  const d = await db();
  await d
    .update(userMemories)
    .set(patch)
    .where(and(eq(userMemories.id, id), eq(userMemories.userId, userId)));
  const [row] = await d
    .select()
    .from(userMemories)
    .where(and(eq(userMemories.id, id), eq(userMemories.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function deleteMemory(userId: number, id: string) {
  const d = await db();
  const [res] = await d
    .delete(userMemories)
    .where(and(eq(userMemories.id, id), eq(userMemories.userId, userId)));
  return (res as { affectedRows?: number }).affectedRows === 1;
}

/* ----------------------------- Preferences ---------------------------- */

export const DEFAULT_PREFERENCES = {
  displayName: null as string | null,
  voiceAutoSpeak: true,
  voiceRate: 100,
  voiceLang: "en-US",
  maxSteps: 8,
  requireApprovalMedium: true,
};

export async function getPreferences(userId: number) {
  const d = await db();
  const [row] = await d
    .select()
    .from(userPreferences)
    .where(eq(userPreferences.userId, userId))
    .limit(1);
  return row ?? { userId, ...DEFAULT_PREFERENCES };
}

export async function savePreferences(
  userId: number,
  patch: Partial<Omit<UserPreferences, "userId" | "createdAt" | "updatedAt">>
) {
  const d = await db();
  await d
    .insert(userPreferences)
    .values({ userId, ...DEFAULT_PREFERENCES, ...patch })
    .onDuplicateKeyUpdate({ set: patch });
  return getPreferences(userId);
}

/* ---------------------------- Conversations --------------------------- */

export async function listConversations(userId: number, limit = 30) {
  const d = await db();
  return d
    .select()
    .from(conversations)
    .where(eq(conversations.userId, userId))
    .orderBy(desc(conversations.updatedAt))
    .limit(clampLimit(limit, 30, 100));
}

export async function getConversation(userId: number, id: string) {
  const d = await db();
  const [row] = await d
    .select()
    .from(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function createConversation(userId: number, title: string) {
  const d = await db();
  const id = newId();
  await d.insert(conversations).values({ id, userId, title: title.slice(0, 200) });
  return id;
}

export async function deleteConversation(userId: number, id: string) {
  const d = await db();
  await d
    .delete(conversations)
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
}

export async function touchConversation(userId: number, id: string) {
  const d = await db();
  await d
    .update(conversations)
    .set({ updatedAt: new Date() })
    .where(and(eq(conversations.id, id), eq(conversations.userId, userId)));
}

export async function listMessages(userId: number, conversationId: string, limit = 100) {
  const d = await db();
  const rows = await d
    .select()
    .from(messages)
    .where(and(eq(messages.conversationId, conversationId), eq(messages.userId, userId)))
    .orderBy(desc(messages.createdAt))
    .limit(clampLimit(limit, 100, 200));
  return rows.reverse();
}

export async function addMessage(
  userId: number,
  conversationId: string,
  role: "user" | "assistant",
  content: string,
  taskId?: string
) {
  const d = await db();
  const id = newId();
  await d.insert(messages).values({ id, userId, conversationId, role, content, taskId });
  return id;
}

/* ------------------------------ Activity ------------------------------ */

export async function logActivity(
  userId: number,
  entry: {
    type: string;
    summary: string;
    level?: "info" | "warn" | "error";
    taskId?: string;
    requestId?: string;
    metadata?: Record<string, unknown>;
  }
) {
  try {
    const d = await db();
    await d.insert(activityLogs).values({
      id: newId(),
      userId,
      type: entry.type,
      summary: entry.summary.slice(0, 500),
      level: entry.level ?? "info",
      taskId: entry.taskId,
      requestId: entry.requestId,
      metadata: entry.metadata,
    });
  } catch (error) {
    // Audit logging must never break the user's action.
    console.error("[activity] failed to write log", (error as Error).message);
  }
}

export async function listActivity(
  userId: number,
  opts: { cursor?: Date; limit?: number; type?: string } = {}
) {
  const d = await db();
  const conds = [eq(activityLogs.userId, userId)];
  if (opts.cursor) conds.push(lt(activityLogs.createdAt, opts.cursor));
  if (opts.type) conds.push(like(activityLogs.type, `${opts.type.replace(/[%_]/g, "")}%`));
  const limit = clampLimit(opts.limit, 30, 100);
  const rows = await d
    .select()
    .from(activityLogs)
    .where(and(...conds))
    .orderBy(desc(activityLogs.createdAt))
    .limit(limit + 1);
  return {
    items: rows.slice(0, limit),
    nextCursor: rows.length > limit ? rows[limit - 1].createdAt : null,
  };
}

/* -------------------------------- Files ------------------------------- */

export async function insertFile(row: typeof uploadedFiles.$inferInsert) {
  const d = await db();
  await d.insert(uploadedFiles).values(row);
}

export async function listFiles(userId: number) {
  const d = await db();
  return d
    .select({
      id: uploadedFiles.id,
      filename: uploadedFiles.filename,
      mimeType: uploadedFiles.mimeType,
      sizeBytes: uploadedFiles.sizeBytes,
      status: uploadedFiles.status,
      error: uploadedFiles.error,
      createdAt: uploadedFiles.createdAt,
      textLength: sql<number>`CHAR_LENGTH(${uploadedFiles.extractedText})`,
    })
    .from(uploadedFiles)
    .where(eq(uploadedFiles.userId, userId))
    .orderBy(desc(uploadedFiles.createdAt))
    .limit(100);
}

export async function getFile(userId: number, id: string) {
  const d = await db();
  const [row] = await d
    .select()
    .from(uploadedFiles)
    .where(and(eq(uploadedFiles.id, id), eq(uploadedFiles.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function deleteFile(userId: number, id: string) {
  const d = await db();
  const [res] = await d
    .delete(uploadedFiles)
    .where(and(eq(uploadedFiles.id, id), eq(uploadedFiles.userId, userId)));
  return (res as { affectedRows?: number }).affectedRows === 1;
}
