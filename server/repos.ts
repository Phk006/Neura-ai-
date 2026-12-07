import type { SupabaseClient } from "@supabase/supabase-js";
import type {
  IntegrationProvider,
  MemoryCategory,
  Permission,
  PlanItem,
  StepStatus,
  TaskStatus,
} from "@shared/neura";
import { decryptSecret, encryptSecret } from "./security/crypto";
import type { AuthContext } from "./supabase";

/**
 * Data access for NEURA AI. Every function receives the per-request AuthContext;
 * queries run with the user's JWT so Postgres RLS enforces ownership. The
 * explicit user_id filters are defence in depth and keep index usage tight.
 */
export type Db = Pick<AuthContext, "sb" | "user">;

export class DbError extends Error {
  constructor(message: string, readonly code?: string) {
    super(message);
    this.name = "DbError";
  }
}

function must<T>(res: { data: T | null; error: { message: string; code?: string } | null }, what: string): T {
  if (res.error) throw new DbError(`${what}: ${res.error.message}`, res.error.code);
  return res.data as T;
}

export const clampLimit = (limit: number | undefined, def = 20, max = 100) =>
  Math.min(Math.max(1, Math.floor(limit ?? def)), max);

const from = (db: Db, table: string) => (db.sb as SupabaseClient).from(table);

// ---------------------------------------------------------------- profile / prefs

export type Preferences = {
  voice_auto_speak: boolean;
  voice_rate: number;
  voice_lang: string;
  max_steps: number;
  require_approval_medium: boolean;
};

export const DEFAULT_PREFERENCES: Preferences = {
  voice_auto_speak: true,
  voice_rate: 100,
  voice_lang: "en-US",
  max_steps: 8,
  require_approval_medium: true,
};

export async function getProfile(db: Db) {
  const row = must(
    await from(db, "profiles").select("id, display_name, email, created_at").eq("id", db.user.id).maybeSingle(),
    "profile"
  );
  return row as { id: string; display_name: string | null; email: string | null; created_at: string } | null;
}

export async function updateProfile(db: Db, displayName: string) {
  must(await from(db, "profiles").update({ display_name: displayName }).eq("id", db.user.id), "update profile");
}

export async function getPreferences(db: Db): Promise<Preferences> {
  const row = must(
    await from(db, "user_preferences")
      .select("voice_auto_speak, voice_rate, voice_lang, max_steps, require_approval_medium")
      .eq("user_id", db.user.id)
      .maybeSingle(),
    "preferences"
  );
  return { ...DEFAULT_PREFERENCES, ...(row ?? {}) } as Preferences;
}

export async function savePreferences(db: Db, prefs: Partial<Preferences>) {
  must(
    await from(db, "user_preferences").upsert({ user_id: db.user.id, ...prefs }, { onConflict: "user_id" }),
    "save preferences"
  );
  return getPreferences(db);
}

// ---------------------------------------------------------------- memory

export type MemoryRow = {
  id: string;
  category: MemoryCategory;
  content: string;
  source: "user" | "assistant";
  created_at: string;
  updated_at: string;
};
const MEMORY_COLS = "id, category, content, source, created_at, updated_at";

export async function listMemories(db: Db, opts: { category?: MemoryCategory; query?: string; limit?: number } = {}) {
  let q = from(db, "user_memories").select(MEMORY_COLS).eq("user_id", db.user.id);
  if (opts.category) q = q.eq("category", opts.category);
  if (opts.query?.trim()) {
    // Escape LIKE wildcards and PostgREST filter separators.
    const term = opts.query.trim().slice(0, 100).replace(/[%_\\,()]/g, " ");
    q = q.ilike("content", `%${term}%`);
  }
  return must(await q.order("updated_at", { ascending: false }).limit(clampLimit(opts.limit, 50, 200)), "memories") as MemoryRow[];
}

export async function createMemory(db: Db, category: MemoryCategory, content: string, source: "user" | "assistant") {
  return must(
    await from(db, "user_memories").insert({ user_id: db.user.id, category, content, source }).select(MEMORY_COLS).single(),
    "create memory"
  ) as MemoryRow;
}

export async function updateMemory(db: Db, id: string, patch: { category?: MemoryCategory; content?: string }) {
  return must(
    await from(db, "user_memories").update(patch).eq("id", id).eq("user_id", db.user.id).select(MEMORY_COLS).maybeSingle(),
    "update memory"
  ) as MemoryRow | null;
}

export async function deleteMemory(db: Db, id: string) {
  const rows = must(
    await from(db, "user_memories").delete().eq("id", id).eq("user_id", db.user.id).select("id"),
    "delete memory"
  ) as { id: string }[];
  return rows.length > 0;
}

// ---------------------------------------------------------------- conversations

export async function listConversations(db: Db, limit = 30) {
  return must(
    await from(db, "conversations")
      .select("id, title, created_at, updated_at")
      .eq("user_id", db.user.id)
      .order("updated_at", { ascending: false })
      .limit(clampLimit(limit, 30, 100)),
    "conversations"
  ) as { id: string; title: string; created_at: string; updated_at: string }[];
}

export async function getConversation(db: Db, id: string) {
  return must(
    await from(db, "conversations").select("id, title").eq("id", id).eq("user_id", db.user.id).maybeSingle(),
    "conversation"
  ) as { id: string; title: string } | null;
}

export async function createConversation(db: Db, title: string) {
  return must(
    await from(db, "conversations").insert({ user_id: db.user.id, title: title.slice(0, 200) || "New conversation" }).select("id, title").single(),
    "create conversation"
  ) as { id: string; title: string };
}

export async function renameConversation(db: Db, id: string, title: string) {
  must(await from(db, "conversations").update({ title: title.slice(0, 200) }).eq("id", id).eq("user_id", db.user.id), "rename conversation");
}

export async function touchConversation(db: Db, id: string) {
  must(await from(db, "conversations").update({ updated_at: new Date().toISOString() }).eq("id", id).eq("user_id", db.user.id), "touch conversation");
}

export async function deleteConversation(db: Db, id: string) {
  must(await from(db, "conversations").delete().eq("id", id).eq("user_id", db.user.id), "delete conversation");
}

export type MessageRow = { id: string; role: "user" | "assistant"; content: string; task_id: string | null; created_at: string };

export async function listMessages(db: Db, conversationId: string, limit = 100) {
  const rows = must(
    await from(db, "messages")
      .select("id, role, content, task_id, created_at")
      .eq("conversation_id", conversationId)
      .eq("user_id", db.user.id)
      .order("created_at", { ascending: false })
      .limit(clampLimit(limit, 100, 300)),
    "messages"
  ) as MessageRow[];
  return rows.reverse();
}

export async function addMessage(db: Db, conversationId: string, role: "user" | "assistant", content: string, taskId: string | null = null) {
  return must(
    await from(db, "messages")
      .insert({ conversation_id: conversationId, user_id: db.user.id, role, content: content.slice(0, 200_000), task_id: taskId })
      .select("id")
      .single(),
    "add message"
  ) as { id: string };
}

// ---------------------------------------------------------------- tasks / steps

export type TaskRow = {
  id: string;
  conversation_id: string | null;
  objective: string;
  intent: string;
  plan: PlanItem[];
  status: TaskStatus;
  step_count: number;
  max_steps: number;
  state: any;
  result: string | null;
  error: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
  worker_token: string | null;
  lease_expires_at: string | null;
};
const TASK_LIST_COLS = "id, conversation_id, objective, intent, plan, status, step_count, max_steps, result, error, created_at, updated_at, completed_at, lease_expires_at";

export async function createTask(db: Db, input: { conversationId: string; objective: string; intent: string; plan: PlanItem[]; maxSteps: number }) {
  return must(
    await from(db, "tasks")
      .insert({
        user_id: db.user.id,
        conversation_id: input.conversationId,
        objective: input.objective.slice(0, 4000),
        intent: input.intent,
        plan: input.plan,
        max_steps: input.maxSteps,
        status: "running",
      })
      .select("id")
      .single(),
    "create task"
  ) as { id: string };
}

export async function getTask(db: Db, id: string, withState = false) {
  return must(
    await from(db, "tasks")
      .select(withState ? `${TASK_LIST_COLS}, state, worker_token` : TASK_LIST_COLS)
      .eq("id", id)
      .eq("user_id", db.user.id)
      .maybeSingle(),
    "task"
  ) as TaskRow | null;
}

export async function updateTask(db: Db, id: string, patch: Partial<Omit<TaskRow, "id">>) {
  must(await from(db, "tasks").update(patch).eq("id", id).eq("user_id", db.user.id), "update task");
}

/** Atomically move a task from one status to another; returns false if it was not in `fromStatus`. */
export async function transitionTask(db: Db, id: string, fromStatus: TaskStatus[], patch: Partial<Omit<TaskRow, "id">>) {
  const rows = must(
    await from(db, "tasks").update(patch).eq("id", id).eq("user_id", db.user.id).in("status", fromStatus).select("id"),
    "transition task"
  ) as { id: string }[];
  return rows.length > 0;
}

const leaseUntil = (ttlMs: number) => new Date(Date.now() + ttlMs).toISOString();

/** Atomically acquire an unowned or expired task lease under the caller's RLS context. */
export async function claimTask(
  db: Db,
  id: string,
  workerToken: string,
  opts: { statuses?: TaskStatus[]; allowNullLease?: boolean; ttlMs?: number } = {}
) {
  const now = new Date().toISOString();
  const statuses = opts.statuses ?? ["running"];
  const leaseFilter = opts.allowNullLease === false ? `lease_expires_at.lt.${now}` : `lease_expires_at.is.null,lease_expires_at.lt.${now}`;
  const row = must(
    await from(db, "tasks")
      .update({ status: "running", worker_token: workerToken, lease_expires_at: leaseUntil(opts.ttlMs ?? 90_000) })
      .eq("id", id)
      .eq("user_id", db.user.id)
      .in("status", statuses)
      .or(leaseFilter)
      .select("id, worker_token, lease_expires_at")
      .maybeSingle(),
    "claim task"
  ) as { id: string; worker_token: string; lease_expires_at: string } | null;
  return Boolean(row && row.worker_token === workerToken);
}

/** Extend a live lease. False means cancellation, completion, or another worker won the race. */
export async function heartbeatTask(db: Db, id: string, workerToken: string, ttlMs = 90_000) {
  const rows = must(
    await from(db, "tasks")
      .update({ lease_expires_at: leaseUntil(ttlMs) })
      .eq("id", id)
      .eq("user_id", db.user.id)
      .eq("status", "running")
      .eq("worker_token", workerToken)
      .gt("lease_expires_at", new Date().toISOString())
      .select("id"),
    "heartbeat task"
  ) as { id: string }[];
  return rows.length > 0;
}

/** Persist a versioned checkpoint only while this worker owns a live running task. */
export async function checkpointTask(db: Db, id: string, workerToken: string, state: unknown, stepCount?: number) {
  const patch: Record<string, unknown> = { state };
  if (stepCount !== undefined) patch.step_count = stepCount;
  const rows = must(
    await from(db, "tasks")
      .update(patch)
      .eq("id", id)
      .eq("user_id", db.user.id)
      .eq("status", "running")
      .eq("worker_token", workerToken)
      .gt("lease_expires_at", new Date().toISOString())
      .select("id"),
    "checkpoint task"
  ) as { id: string }[];
  return rows.length > 0;
}

/** Finish/fail only while the same worker owns a live running lease. */
export async function transitionOwnedTask(
  db: Db,
  id: string,
  workerToken: string,
  status: Exclude<TaskStatus, "running" | "awaiting_approval">,
  patch: Partial<Omit<TaskRow, "id" | "worker_token" | "lease_expires_at">> = {}
) {
  const rows = must(
    await from(db, "tasks")
      .update({ ...patch, status, worker_token: null, lease_expires_at: null })
      .eq("id", id)
      .eq("user_id", db.user.id)
      .eq("status", "running")
      .eq("worker_token", workerToken)
      .gt("lease_expires_at", new Date().toISOString())
      .select("id"),
    "transition owned task"
  ) as { id: string }[];
  return rows.length > 0;
}

/** Release a running lease without changing status, for approval waits/final cleanup. */
export async function releaseTask(db: Db, id: string, workerToken: string) {
  const rows = must(
    await from(db, "tasks")
      .update({ worker_token: null, lease_expires_at: null })
      .eq("id", id)
      .eq("user_id", db.user.id)
      .eq("status", "running")
      .eq("worker_token", workerToken)
      .select("id"),
    "release task"
  ) as { id: string }[];
  return rows.length > 0;
}

/** Atomically persist approval state and release the worker lease. */
export async function awaitApprovalTask(db: Db, id: string, workerToken: string, state: unknown) {
  const rows = must(
    await from(db, "tasks")
      .update({ status: "awaiting_approval", state, worker_token: null, lease_expires_at: null })
      .eq("id", id)
      .eq("user_id", db.user.id)
      .eq("status", "running")
      .eq("worker_token", workerToken)
      .gt("lease_expires_at", new Date().toISOString())
      .select("id"),
    "await approval task"
  ) as { id: string }[];
  return rows.length > 0;
}

/** Parent task lock + step write run in one database transaction (security invoker/RLS). */
async function mutateStepOwned(db: Db, taskId: string, workerToken: string, mode: "insert" | "update" | "decide", stepId: string | null, data: unknown) {
  return must(await db.sb.rpc("neura_mutate_step", {
    p_task_id: taskId, p_worker_token: workerToken, p_mode: mode,
    p_step_id: stepId, p_data: data,
  }).maybeSingle(), "mutate owned step") as StepRow | null;
}

export async function updateStepOwned(db: Db, taskId: string, stepId: string, workerToken: string, patch: Partial<Omit<StepRow, "id" | "task_id">>) {
  return Boolean(await mutateStepOwned(db, taskId, workerToken, "update", stepId, patch));
}

export async function decideStepOwned(db: Db, taskId: string, stepId: string, workerToken: string, status: "running" | "rejected") {
  return mutateStepOwned(db, taskId, workerToken, "decide", stepId, { status });
}

export async function listTasks(db: Db, opts: { status?: TaskStatus[]; limit?: number; offset?: number } = {}) {
  const limit = clampLimit(opts.limit, 20, 100);
  const offset = Math.max(0, opts.offset ?? 0);
  let q = from(db, "tasks").select(TASK_LIST_COLS, { count: "exact" }).eq("user_id", db.user.id);
  if (opts.status?.length) q = q.in("status", opts.status);
  const res = await q.order("created_at", { ascending: false }).range(offset, offset + limit - 1);
  const rows = must(res, "tasks") as TaskRow[];
  return { rows, total: res.count ?? rows.length };
}

export type StepRow = {
  id: string;
  task_id: string;
  seq: number;
  tool_name: string;
  tool_call_id: string;
  permission: Permission;
  input: any;
  output: any;
  status: StepStatus;
  attempts: number;
  idempotency_key: string;
  verified: boolean;
  error: string | null;
  duration_ms: number | null;
  created_at: string;
  updated_at: string;
};
const STEP_COLS = "id, task_id, seq, tool_name, tool_call_id, permission, input, output, status, attempts, idempotency_key, verified, error, duration_ms, created_at, updated_at";

export async function listSteps(db: Db, taskId: string) {
  return must(
    await from(db, "task_steps").select(STEP_COLS).eq("task_id", taskId).eq("user_id", db.user.id).order("seq").limit(200),
    "steps"
  ) as StepRow[];
}

export async function insertStep(
  db: Db,
  row: Pick<StepRow, "task_id" | "seq" | "tool_name" | "tool_call_id" | "permission" | "input" | "status" | "idempotency_key">
) {
  return must(await from(db, "task_steps").insert({ ...row, user_id: db.user.id }).select(STEP_COLS).single(), "insert step") as StepRow;
}

/** Insert a step only while its parent task has a live running lease. */
export async function insertStepOwned(
  db: Db,
  taskId: string,
  workerToken: string,
  row: Omit<Pick<StepRow, "task_id" | "seq" | "tool_name" | "tool_call_id" | "permission" | "input" | "status" | "idempotency_key">, "task_id">
) {
  return mutateStepOwned(db, taskId, workerToken, "insert", null, row);
}

export async function updateStep(db: Db, id: string, patch: Partial<Omit<StepRow, "id" | "task_id">>) {
  must(await from(db, "task_steps").update(patch).eq("id", id).eq("user_id", db.user.id), "update step");
}

/** Atomically decide a pending step; returns the step only if it was still pending. */
export async function decideStep(db: Db, id: string, status: "running" | "rejected") {
  return must(
    await from(db, "task_steps")
      .update({ status })
      .eq("id", id)
      .eq("user_id", db.user.id)
      .eq("status", "pending_approval")
      .select(STEP_COLS)
      .maybeSingle(),
    "decide step"
  ) as StepRow | null;
}

export async function listPendingApprovals(db: Db) {
  return must(
    await from(db, "task_steps")
      .select("id, task_id, tool_name, permission, input, created_at")
      .eq("user_id", db.user.id)
      .eq("status", "pending_approval")
      .order("created_at", { ascending: false })
      .limit(50),
    "pending approvals"
  ) as Pick<StepRow, "id" | "task_id" | "tool_name" | "permission" | "input" | "created_at">[];
}

// ---------------------------------------------------------------- activity

export type ActivityRow = {
  id: string;
  type: string;
  summary: string;
  level: "info" | "warn" | "error";
  task_id: string | null;
  metadata: any;
  created_at: string;
};

export async function logActivity(
  db: Db,
  entry: { type: string; summary: string; level?: "info" | "warn" | "error"; taskId?: string | null; requestId?: string; metadata?: Record<string, unknown> }
) {
  // Audit logging must never break the user's action; failures are reported to server logs.
  const res = await from(db, "activity_logs").insert({
    user_id: db.user.id,
    type: entry.type.slice(0, 48),
    summary: entry.summary.slice(0, 500),
    level: entry.level ?? "info",
    task_id: entry.taskId ?? null,
    request_id: entry.requestId ?? null,
    metadata: entry.metadata ?? null,
  });
  if (res.error) console.error(JSON.stringify({ level: "error", event: "activity_log_failed", message: res.error.message }));
}

export async function listActivity(db: Db, opts: { type?: string; limit?: number; offset?: number } = {}) {
  const limit = clampLimit(opts.limit, 30, 100);
  const offset = Math.max(0, opts.offset ?? 0);
  let q = from(db, "activity_logs").select("id, type, summary, level, task_id, metadata, created_at", { count: "exact" }).eq("user_id", db.user.id);
  if (opts.type) q = q.eq("type", opts.type);
  const res = await q.order("created_at", { ascending: false }).range(offset, offset + limit - 1);
  return { rows: must(res, "activity") as ActivityRow[], total: res.count ?? 0 };
}

// ---------------------------------------------------------------- integrations

export type IntegrationSummary = {
  provider: IntegrationProvider;
  account_label: string | null;
  scopes: string | null;
  status: "active" | "error" | "revoked";
  last_error: string | null;
  expires_at: string | null;
  updated_at: string;
};

export type DecryptedIntegration = IntegrationSummary & { accessToken: string; refreshToken: string | null };

export async function listIntegrations(db: Db) {
  return must(
    await from(db, "connected_integrations")
      .select("provider, account_label, scopes, status, last_error, expires_at, updated_at")
      .eq("user_id", db.user.id)
      .limit(20),
    "integrations"
  ) as IntegrationSummary[];
}

export async function getIntegration(db: Db, provider: IntegrationProvider): Promise<DecryptedIntegration | null> {
  const row = must(
    await from(db, "connected_integrations")
      .select("provider, account_label, scopes, status, last_error, expires_at, updated_at, access_token_enc, refresh_token_enc")
      .eq("user_id", db.user.id)
      .eq("provider", provider)
      .eq("status", "active")
      .maybeSingle(),
    "integration"
  ) as (IntegrationSummary & { access_token_enc: string; refresh_token_enc: string | null }) | null;
  if (!row) return null;
  const { access_token_enc, refresh_token_enc, ...rest } = row;
  try {
    return {
      ...rest,
      accessToken: decryptSecret(access_token_enc),
      refreshToken: refresh_token_enc ? decryptSecret(refresh_token_enc) : null,
    };
  } catch {
    await markIntegrationError(db, provider, "Stored credentials could not be decrypted. Reconnect required.");
    return null;
  }
}

export async function saveIntegration(
  db: Db,
  provider: IntegrationProvider,
  v: { accessToken: string; refreshToken?: string | null; expiresAt?: Date | null; scopes?: string | null; accountLabel?: string | null }
) {
  must(
    await from(db, "connected_integrations").upsert(
      {
        user_id: db.user.id,
        provider,
        access_token_enc: encryptSecret(v.accessToken),
        refresh_token_enc: v.refreshToken ? encryptSecret(v.refreshToken) : null,
        expires_at: v.expiresAt ? v.expiresAt.toISOString() : null,
        scopes: v.scopes ?? null,
        account_label: v.accountLabel ?? null,
        status: "active",
        last_error: null,
      },
      { onConflict: "user_id,provider" }
    ),
    "save integration"
  );
}

export async function markIntegrationError(db: Db, provider: IntegrationProvider, message: string) {
  await from(db, "connected_integrations")
    .update({ status: "error", last_error: message.slice(0, 500) })
    .eq("user_id", db.user.id)
    .eq("provider", provider);
}

export async function deleteIntegration(db: Db, provider: IntegrationProvider) {
  must(await from(db, "connected_integrations").delete().eq("user_id", db.user.id).eq("provider", provider), "delete integration");
}

export async function createOAuthState(db: Db, provider: IntegrationProvider, state: string, redirectUri: string) {
  // Clear this user's expired states opportunistically.
  await from(db, "oauth_states").delete().eq("user_id", db.user.id).lt("expires_at", new Date().toISOString());
  must(
    await from(db, "oauth_states").insert({
      state,
      user_id: db.user.id,
      provider,
      redirect_uri: redirectUri,
      expires_at: new Date(Date.now() + 10 * 60_000).toISOString(),
    }),
    "create oauth state"
  );
}

/** Single-use: the row is deleted as it is read. RLS restricts it to the signed-in user. */
export async function consumeOAuthState(db: Db, state: string) {
  const rows = must(
    await from(db, "oauth_states").delete().eq("state", state).eq("user_id", db.user.id).select("provider, redirect_uri, expires_at"),
    "consume oauth state"
  ) as { provider: IntegrationProvider; redirect_uri: string; expires_at: string }[];
  const row = rows[0];
  if (!row || new Date(row.expires_at).getTime() < Date.now()) return null;
  return row;
}

// ---------------------------------------------------------------- files

export type FileRow = {
  id: string;
  filename: string;
  mime_type: string;
  size_bytes: number;
  storage_path: string;
  text_length: number;
  status: "ready" | "failed";
  error: string | null;
  created_at: string;
};
const FILE_COLS = "id, filename, mime_type, size_bytes, storage_path, text_length, status, error, created_at";

export async function insertFile(db: Db, row: Omit<FileRow, "id" | "created_at"> & { extracted_text: string | null }) {
  return must(await from(db, "uploaded_files").insert({ ...row, user_id: db.user.id }).select(FILE_COLS).single(), "insert file") as FileRow;
}

export async function listFiles(db: Db, limit = 50) {
  return must(
    await from(db, "uploaded_files").select(FILE_COLS).eq("user_id", db.user.id).order("created_at", { ascending: false }).limit(clampLimit(limit, 50, 100)),
    "files"
  ) as FileRow[];
}

export async function getFile(db: Db, id: string, withText = false) {
  return must(
    await from(db, "uploaded_files")
      .select(withText ? `${FILE_COLS}, extracted_text` : FILE_COLS)
      .eq("id", id)
      .eq("user_id", db.user.id)
      .maybeSingle(),
    "file"
  ) as (FileRow & { extracted_text?: string | null }) | null;
}

export async function deleteFile(db: Db, id: string) {
  const file = await getFile(db, id);
  if (!file) return false;
  await db.sb.storage.from("user-files").remove([file.storage_path]);
  must(await from(db, "uploaded_files").delete().eq("id", id).eq("user_id", db.user.id), "delete file");
  return true;
}

// ---------------------------------------------------------------- overview

export async function overviewCounts(db: Db) {
  const head = { count: "exact" as const, head: true };
  const since = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [tasksWeek, completedWeek, active, memories, conversations] = await Promise.all([
    from(db, "tasks").select("id", head).eq("user_id", db.user.id).gte("created_at", since),
    from(db, "tasks").select("id", head).eq("user_id", db.user.id).eq("status", "completed").gte("created_at", since),
    from(db, "tasks").select("id", head).eq("user_id", db.user.id).in("status", ["running", "awaiting_approval"]),
    from(db, "user_memories").select("id", head).eq("user_id", db.user.id),
    from(db, "conversations").select("id", head).eq("user_id", db.user.id),
  ]);
  return {
    tasksThisWeek: tasksWeek.count ?? 0,
    completedThisWeek: completedWeek.count ?? 0,
    activeTasks: active.count ?? 0,
    memories: memories.count ?? 0,
    conversations: conversations.count ?? 0,
  };
}
