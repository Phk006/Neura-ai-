import { and, asc, desc, eq, inArray, lt } from "drizzle-orm";
import {
  connectedIntegrations,
  oauthStates,
  tasks,
  taskSteps,
  type IntegrationProvider,
  type StepStatus,
  type Task,
  type TaskStatus,
  type TaskStep,
} from "../../drizzle/schema";
import { decryptSecret, encryptSecret } from "../security/crypto";
import { clampLimit, db, newId } from "./base";

/* -------------------------------- Tasks ------------------------------- */

export async function createTask(input: {
  userId: number;
  conversationId: string | null;
  objective: string;
  intent: string;
  plan: string[];
  maxSteps: number;
}) {
  const d = await db();
  const id = newId();
  await d.insert(tasks).values({ id, ...input, status: "running" });
  return id;
}

export async function getTask(userId: number, id: string): Promise<Task | null> {
  const d = await db();
  const [row] = await d
    .select()
    .from(tasks)
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)))
    .limit(1);
  return row ?? null;
}

export async function updateTask(
  userId: number,
  id: string,
  patch: Partial<Pick<Task, "status" | "stepCount" | "state" | "result" | "error" | "completedAt" | "plan">>
) {
  const d = await db();
  await d
    .update(tasks)
    .set(patch)
    .where(and(eq(tasks.id, id), eq(tasks.userId, userId)));
}

export async function listTasks(
  userId: number,
  opts: { statuses?: TaskStatus[]; limit?: number; cursor?: Date } = {}
) {
  const d = await db();
  const conds = [eq(tasks.userId, userId)];
  if (opts.statuses?.length) conds.push(inArray(tasks.status, opts.statuses));
  if (opts.cursor) conds.push(lt(tasks.createdAt, opts.cursor));
  return d
    .select({
      id: tasks.id,
      objective: tasks.objective,
      intent: tasks.intent,
      plan: tasks.plan,
      status: tasks.status,
      stepCount: tasks.stepCount,
      maxSteps: tasks.maxSteps,
      error: tasks.error,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      completedAt: tasks.completedAt,
      conversationId: tasks.conversationId,
    })
    .from(tasks)
    .where(and(...conds))
    .orderBy(desc(tasks.createdAt))
    .limit(clampLimit(opts.limit, 20, 100));
}

export async function listSteps(userId: number, taskId: string): Promise<TaskStep[]> {
  const d = await db();
  return d
    .select()
    .from(taskSteps)
    .where(and(eq(taskSteps.taskId, taskId), eq(taskSteps.userId, userId)))
    .orderBy(asc(taskSteps.seq));
}

export async function listPendingApprovals(userId: number) {
  const d = await db();
  return d
    .select()
    .from(taskSteps)
    .where(and(eq(taskSteps.userId, userId), eq(taskSteps.status, "pending_approval")))
    .orderBy(desc(taskSteps.createdAt))
    .limit(50);
}

export async function insertStep(row: Omit<typeof taskSteps.$inferInsert, "id">) {
  const d = await db();
  const id = newId();
  await d.insert(taskSteps).values({ id, ...row });
  return id;
}

export async function updateStep(
  userId: number,
  id: string,
  patch: Partial<Pick<TaskStep, "status" | "output" | "attempts" | "verified" | "error" | "durationMs">>
) {
  const d = await db();
  await d
    .update(taskSteps)
    .set(patch)
    .where(and(eq(taskSteps.id, id), eq(taskSteps.userId, userId)));
}

export async function getStep(userId: number, id: string) {
  const d = await db();
  const [row] = await d
    .select()
    .from(taskSteps)
    .where(and(eq(taskSteps.id, id), eq(taskSteps.userId, userId)))
    .limit(1);
  return row ?? null;
}

/** Atomically move a step out of pending_approval; false if already decided. */
export async function decideStep(userId: number, id: string, status: StepStatus) {
  const d = await db();
  const [res] = await d
    .update(taskSteps)
    .set({ status })
    .where(
      and(
        eq(taskSteps.id, id),
        eq(taskSteps.userId, userId),
        eq(taskSteps.status, "pending_approval")
      )
    );
  return (res as { affectedRows?: number }).affectedRows === 1;
}

/* ----------------------------- Integrations --------------------------- */

export type DecryptedIntegration = {
  id: string;
  provider: IntegrationProvider;
  accountLabel: string | null;
  scopes: string | null;
  accessToken: string;
  refreshToken: string | null;
  expiresAt: Date | null;
  status: "active" | "error" | "revoked";
};

export async function listIntegrationRows(userId: number) {
  const d = await db();
  return d
    .select({
      provider: connectedIntegrations.provider,
      accountLabel: connectedIntegrations.accountLabel,
      scopes: connectedIntegrations.scopes,
      status: connectedIntegrations.status,
      lastError: connectedIntegrations.lastError,
      updatedAt: connectedIntegrations.updatedAt,
    })
    .from(connectedIntegrations)
    .where(eq(connectedIntegrations.userId, userId));
}

export async function getIntegration(
  userId: number,
  provider: IntegrationProvider
): Promise<DecryptedIntegration | null> {
  const d = await db();
  const [row] = await d
    .select()
    .from(connectedIntegrations)
    .where(
      and(eq(connectedIntegrations.userId, userId), eq(connectedIntegrations.provider, provider))
    )
    .limit(1);
  if (!row) return null;
  return {
    id: row.id,
    provider: row.provider,
    accountLabel: row.accountLabel,
    scopes: row.scopes,
    accessToken: decryptSecret(row.accessTokenEnc),
    refreshToken: row.refreshTokenEnc ? decryptSecret(row.refreshTokenEnc) : null,
    expiresAt: row.expiresAt,
    status: row.status,
  };
}

export async function saveIntegration(
  userId: number,
  provider: IntegrationProvider,
  data: {
    accessToken: string;
    refreshToken?: string | null;
    expiresAt?: Date | null;
    scopes?: string | null;
    accountLabel?: string | null;
  }
) {
  const d = await db();
  const values = {
    accessTokenEnc: encryptSecret(data.accessToken),
    refreshTokenEnc: data.refreshToken ? encryptSecret(data.refreshToken) : null,
    expiresAt: data.expiresAt ?? null,
    scopes: data.scopes ?? null,
    accountLabel: data.accountLabel ?? null,
    status: "active" as const,
    lastError: null,
  };
  const update: Record<string, unknown> = { ...values };
  // Keep an existing refresh token when the provider does not return a new one.
  if (!data.refreshToken) delete update.refreshTokenEnc;
  await d
    .insert(connectedIntegrations)
    .values({ id: newId(), userId, provider, ...values })
    .onDuplicateKeyUpdate({ set: update });
}

export async function markIntegrationError(
  userId: number,
  provider: IntegrationProvider,
  message: string
) {
  const d = await db();
  await d
    .update(connectedIntegrations)
    .set({ status: "error", lastError: message.slice(0, 500) })
    .where(
      and(eq(connectedIntegrations.userId, userId), eq(connectedIntegrations.provider, provider))
    );
}

export async function deleteIntegration(userId: number, provider: IntegrationProvider) {
  const d = await db();
  await d
    .delete(connectedIntegrations)
    .where(
      and(eq(connectedIntegrations.userId, userId), eq(connectedIntegrations.provider, provider))
    );
}

/* ------------------------------ OAuth state --------------------------- */

export async function createOAuthState(
  userId: number,
  provider: IntegrationProvider,
  state: string,
  redirectUri: string
) {
  const d = await db();
  await d.insert(oauthStates).values({
    state,
    userId,
    provider,
    redirectUri,
    expiresAt: new Date(Date.now() + 10 * 60_000),
  });
}

/** Single-use: returns the state row and deletes it. */
export async function consumeOAuthState(state: string) {
  const d = await db();
  const [row] = await d.select().from(oauthStates).where(eq(oauthStates.state, state)).limit(1);
  if (!row) return null;
  await d.delete(oauthStates).where(eq(oauthStates.state, state));
  if (row.expiresAt.getTime() < Date.now()) return null;
  return row;
}
