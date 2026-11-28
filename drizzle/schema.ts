import {
  boolean,
  index,
  int,
  json,
  mediumtext,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from "drizzle-orm/mysql-core";

/**
 * NEURA AI schema.
 * Every application table carries `userId` and every query in server/db/* is
 * scoped by the authenticated user's id. The browser never talks to the
 * database directly.
 */
export const users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

const uuid = (name: string) => varchar(name, { length: 36 });
const owner = () =>
  int("userId")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });
const created = () => timestamp("createdAt").defaultNow().notNull();
const updated = () => timestamp("updatedAt").defaultNow().onUpdateNow().notNull();

export const userPreferences = mysqlTable("user_preferences", {
  userId: int("userId")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  displayName: varchar("displayName", { length: 120 }),
  voiceAutoSpeak: boolean("voiceAutoSpeak").default(true).notNull(),
  voiceRate: int("voiceRate").default(100).notNull(), // percent, 50–200
  voiceLang: varchar("voiceLang", { length: 16 }).default("en-US").notNull(),
  maxSteps: int("maxSteps").default(8).notNull(),
  requireApprovalMedium: boolean("requireApprovalMedium").default(true).notNull(),
  createdAt: created(),
  updatedAt: updated(),
});

export const conversations = mysqlTable(
  "conversations",
  {
    id: uuid("id").primaryKey(),
    userId: owner(),
    title: varchar("title", { length: 200 }).notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  t => [index("conv_user_updated_idx").on(t.userId, t.updatedAt)]
);

export const messages = mysqlTable(
  "messages",
  {
    id: uuid("id").primaryKey(),
    conversationId: uuid("conversationId")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    userId: owner(),
    role: mysqlEnum("role", ["user", "assistant"]).notNull(),
    content: mediumtext("content").notNull(),
    taskId: uuid("taskId"),
    createdAt: created(),
  },
  t => [index("msg_conv_created_idx").on(t.conversationId, t.createdAt)]
);

export const MEMORY_CATEGORIES = [
  "preference",
  "project",
  "saved_info",
  "workflow",
  "instruction",
] as const;

export const userMemories = mysqlTable(
  "user_memories",
  {
    id: uuid("id").primaryKey(),
    userId: owner(),
    category: mysqlEnum("category", MEMORY_CATEGORIES).notNull(),
    content: text("content").notNull(),
    source: mysqlEnum("source", ["user", "assistant"]).default("user").notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  t => [index("mem_user_cat_idx").on(t.userId, t.category)]
);

export const INTEGRATION_PROVIDERS = ["google", "notion", "github", "vercel"] as const;
export type IntegrationProvider = (typeof INTEGRATION_PROVIDERS)[number];

export const connectedIntegrations = mysqlTable(
  "connected_integrations",
  {
    id: uuid("id").primaryKey(),
    userId: owner(),
    provider: mysqlEnum("provider", INTEGRATION_PROVIDERS).notNull(),
    accountLabel: varchar("accountLabel", { length: 255 }),
    scopes: text("scopes"),
    /** AES-256-GCM ciphertext (server/security/crypto.ts). Never plaintext. */
    accessTokenEnc: text("accessTokenEnc").notNull(),
    refreshTokenEnc: text("refreshTokenEnc"),
    expiresAt: timestamp("expiresAt"),
    status: mysqlEnum("status", ["active", "error", "revoked"]).default("active").notNull(),
    lastError: varchar("lastError", { length: 500 }),
    createdAt: created(),
    updatedAt: updated(),
  },
  t => [uniqueIndex("integ_user_provider_uq").on(t.userId, t.provider)]
);

export const oauthStates = mysqlTable(
  "oauth_states",
  {
    state: varchar("state", { length: 64 }).primaryKey(),
    userId: owner(),
    provider: mysqlEnum("provider", INTEGRATION_PROVIDERS).notNull(),
    redirectUri: varchar("redirectUri", { length: 500 }).notNull(),
    expiresAt: timestamp("expiresAt").notNull(),
    createdAt: created(),
  },
  t => [index("oauth_user_idx").on(t.userId)]
);

export const TASK_STATUSES = [
  "running",
  "awaiting_approval",
  "completed",
  "failed",
  "cancelled",
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const tasks = mysqlTable(
  "tasks",
  {
    id: uuid("id").primaryKey(),
    userId: owner(),
    conversationId: uuid("conversationId").references(() => conversations.id, {
      onDelete: "set null",
    }),
    objective: text("objective").notNull(),
    intent: varchar("intent", { length: 32 }).notNull(),
    plan: json("plan").$type<string[]>(),
    status: mysqlEnum("status", TASK_STATUSES).default("running").notNull(),
    stepCount: int("stepCount").default(0).notNull(),
    maxSteps: int("maxSteps").default(8).notNull(),
    /** Serialized model transcript needed to resume after an approval. */
    state: json("state").$type<unknown>(),
    result: mediumtext("result"),
    error: varchar("error", { length: 1000 }),
    createdAt: created(),
    updatedAt: updated(),
    completedAt: timestamp("completedAt"),
  },
  t => [
    index("task_user_created_idx").on(t.userId, t.createdAt),
    index("task_user_status_idx").on(t.userId, t.status),
  ]
);

export const STEP_STATUSES = [
  "pending_approval",
  "running",
  "succeeded",
  "failed",
  "rejected",
  "skipped",
] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];

export const taskSteps = mysqlTable(
  "task_steps",
  {
    id: uuid("id").primaryKey(),
    taskId: uuid("taskId")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    userId: owner(),
    seq: int("seq").notNull(),
    toolName: varchar("toolName", { length: 64 }).notNull(),
    toolCallId: varchar("toolCallId", { length: 128 }).notNull(),
    permission: mysqlEnum("permission", ["low", "medium", "high"]).notNull(),
    input: json("input").$type<unknown>(),
    output: json("output").$type<unknown>(),
    status: mysqlEnum("status", STEP_STATUSES).notNull(),
    attempts: int("attempts").default(0).notNull(),
    /** Stable key reused on retries so writes are not duplicated. */
    idempotencyKey: varchar("idempotencyKey", { length: 64 }).notNull(),
    verified: boolean("verified").default(false).notNull(),
    error: varchar("error", { length: 1000 }),
    durationMs: int("durationMs"),
    createdAt: created(),
    updatedAt: updated(),
  },
  t => [
    index("step_task_seq_idx").on(t.taskId, t.seq),
    index("step_user_status_idx").on(t.userId, t.status),
    uniqueIndex("step_idem_uq").on(t.idempotencyKey),
  ]
);

export const activityLogs = mysqlTable(
  "activity_logs",
  {
    id: uuid("id").primaryKey(),
    userId: owner(),
    type: varchar("type", { length: 48 }).notNull(),
    summary: varchar("summary", { length: 500 }).notNull(),
    level: mysqlEnum("level", ["info", "warn", "error"]).default("info").notNull(),
    taskId: uuid("taskId"),
    requestId: varchar("requestId", { length: 40 }),
    metadata: json("metadata").$type<Record<string, unknown>>(),
    createdAt: created(),
  },
  t => [index("act_user_created_idx").on(t.userId, t.createdAt)]
);

export const uploadedFiles = mysqlTable(
  "uploaded_files",
  {
    id: uuid("id").primaryKey(),
    userId: owner(),
    filename: varchar("filename", { length: 255 }).notNull(),
    mimeType: varchar("mimeType", { length: 128 }).notNull(),
    sizeBytes: int("sizeBytes").notNull(),
    storageKey: varchar("storageKey", { length: 512 }).notNull(),
    /** Extracted plain text (bounded); file bytes live in object storage. */
    extractedText: mediumtext("extractedText"),
    status: mysqlEnum("status", ["ready", "failed"]).notNull(),
    error: varchar("error", { length: 500 }),
    createdAt: created(),
  },
  t => [index("file_user_created_idx").on(t.userId, t.createdAt)]
);

export type Conversation = typeof conversations.$inferSelect;
export type Message = typeof messages.$inferSelect;
export type UserMemory = typeof userMemories.$inferSelect;
export type ConnectedIntegration = typeof connectedIntegrations.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type TaskStep = typeof taskSteps.$inferSelect;
export type ActivityLog = typeof activityLogs.$inferSelect;
export type UploadedFile = typeof uploadedFiles.$inferSelect;
export type UserPreferences = typeof userPreferences.$inferSelect;
