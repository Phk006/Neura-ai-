import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { MEMORY_CATEGORIES, PROVIDERS, type IntegrationProvider } from "@shared/neura";
import { protectedProcedure, publicProcedure, router } from "./_core/trpc";
import { cancelTask, getRecoveryInfo } from "./ai/engine";
import { IntegrationError, NOT_CONFIGURED_MESSAGE } from "./integrations/http";
import { completeOAuth, connectWithToken, oauthConfigured, PROVIDERS as SPECS, startOAuth } from "./integrations/providers";
import * as repo from "./repos";
import { containsCredential } from "./security/contentSafety";
import { registry } from "./tools";

const uuid = z.string().uuid();
const provider = z.enum(PROVIDERS);

function integrationFailure(error: unknown): never {
  if (error instanceof IntegrationError) {
    const code = error.code === "not_configured" ? "PRECONDITION_FAILED" : error.code === "auth_expired" ? "UNAUTHORIZED" : "BAD_REQUEST";
    throw new TRPCError({ code, message: error.message });
  }
  throw error;
}

const CREDENTIAL_REFUSAL = "NEURA AI never stores passwords, keys or tokens in memory.";

const preferencesInput = z.object({
  voice_auto_speak: z.boolean().optional(),
  voice_rate: z.number().int().min(50).max(200).optional(),
  voice_lang: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/).max(16).optional(),
  max_steps: z.number().int().min(1).max(20).optional(),
  require_approval_medium: z.boolean().optional(),
});

export const appRouter = router({
  health: publicProcedure.query(() => ({ ok: true })),

  me: router({
    get: protectedProcedure.query(async ({ ctx }) => {
      const [profile, preferences] = await Promise.all([repo.getProfile(ctx.auth), repo.getPreferences(ctx.auth)]);
      return { id: ctx.auth.user.id, email: ctx.auth.user.email, displayName: profile?.display_name ?? null, preferences };
    }),
    updateProfile: protectedProcedure
      .input(z.object({ displayName: z.string().trim().min(1).max(120) }))
      .mutation(async ({ ctx, input }) => {
        await repo.updateProfile(ctx.auth, input.displayName);
        return { ok: true };
      }),
    savePreferences: protectedProcedure.input(preferencesInput).mutation(async ({ ctx, input }) => {
      const prefs = await repo.savePreferences(ctx.auth, input);
      await repo.logActivity(ctx.auth, { type: "settings_updated", summary: "Preferences updated" });
      return prefs;
    }),
  }),

  overview: protectedProcedure.query(async ({ ctx }) => {
    const [counts, recent, active, approvals, integrations] = await Promise.all([
      repo.overviewCounts(ctx.auth),
      repo.listActivity(ctx.auth, { limit: 8 }),
      repo.listTasks(ctx.auth, { status: ["running", "awaiting_approval"], limit: 5 }),
      repo.listPendingApprovals(ctx.auth),
      repo.listIntegrations(ctx.auth),
    ]);
    return {
      counts,
      recentActivity: recent.rows,
      activeTasks: active.rows,
      pendingApprovals: approvals.length,
      connected: integrations.filter(i => i.status === "active").map(i => i.provider),
    };
  }),

  memory: router({
    list: protectedProcedure
      .input(z.object({ category: z.enum(MEMORY_CATEGORIES).optional(), query: z.string().max(100).optional() }).optional())
      .query(({ ctx, input }) => repo.listMemories(ctx.auth, { ...input, limit: 200 })),
    create: protectedProcedure
      .input(z.object({ category: z.enum(MEMORY_CATEGORIES), content: z.string().trim().min(1).max(2000) }))
      .mutation(async ({ ctx, input }) => {
        if (containsCredential(input.content)) throw new TRPCError({ code: "BAD_REQUEST", message: CREDENTIAL_REFUSAL });
        const row = await repo.createMemory(ctx.auth, input.category, input.content, "user");
        await repo.logActivity(ctx.auth, { type: "memory_saved", summary: `Saved ${input.category} memory` });
        return row;
      }),
    update: protectedProcedure
      .input(z.object({ id: uuid, category: z.enum(MEMORY_CATEGORIES).optional(), content: z.string().trim().min(1).max(2000).optional() }))
      .mutation(async ({ ctx, input }) => {
        if (input.content && containsCredential(input.content)) throw new TRPCError({ code: "BAD_REQUEST", message: CREDENTIAL_REFUSAL });
        const { id, ...patch } = input;
        const row = await repo.updateMemory(ctx.auth, id, patch);
        if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "Memory not found." });
        return row;
      }),
    delete: protectedProcedure.input(z.object({ id: uuid })).mutation(async ({ ctx, input }) => {
      const ok = await repo.deleteMemory(ctx.auth, input.id);
      if (!ok) throw new TRPCError({ code: "NOT_FOUND", message: "Memory not found." });
      await repo.logActivity(ctx.auth, { type: "memory_deleted", summary: "Deleted a memory" });
      return { ok };
    }),
  }),

  conversations: router({
    list: protectedProcedure.query(({ ctx }) => repo.listConversations(ctx.auth, 50)),
    messages: protectedProcedure.input(z.object({ id: uuid })).query(async ({ ctx, input }) => {
      const conv = await repo.getConversation(ctx.auth, input.id);
      if (!conv) throw new TRPCError({ code: "NOT_FOUND", message: "Conversation not found." });
      return { conversation: conv, messages: await repo.listMessages(ctx.auth, input.id, 200) };
    }),
    rename: protectedProcedure.input(z.object({ id: uuid, title: z.string().trim().min(1).max(200) })).mutation(async ({ ctx, input }) => {
      await repo.renameConversation(ctx.auth, input.id, input.title);
      return { ok: true };
    }),
    delete: protectedProcedure.input(z.object({ id: uuid })).mutation(async ({ ctx, input }) => {
      await repo.deleteConversation(ctx.auth, input.id);
      return { ok: true };
    }),
  }),

  tasks: router({
    list: protectedProcedure
      .input(z.object({ limit: z.number().int().min(1).max(100).default(20), offset: z.number().int().min(0).default(0) }).optional())
      .query(({ ctx, input }) => repo.listTasks(ctx.auth, input ?? {})),
    get: protectedProcedure.input(z.object({ id: uuid })).query(async ({ ctx, input }) => {
      const task = await repo.getTask(ctx.auth, input.id, true);
      if (!task) throw new TRPCError({ code: "NOT_FOUND", message: "Task not found." });
      const { state: _privateState, worker_token: _workerToken, ...publicTask } = task;
      return { task: publicTask, recovery: getRecoveryInfo(task), steps: await repo.listSteps(ctx.auth, input.id) };
    }),
    pendingApprovals: protectedProcedure.query(async ({ ctx }) => {
      const rows = await repo.listPendingApprovals(ctx.auth);
      return rows.map(r => {
        const tool = registry.get(r.tool_name);
        let description = r.tool_name;
        try {
          if (tool) description = tool.describe(r.input as never);
        } catch {
          /* keep tool name */
        }
        return { ...r, description };
      });
    }),
    cancel: protectedProcedure.input(z.object({ id: uuid })).mutation(async ({ ctx, input }) => ({ cancelled: await cancelTask(ctx.auth, input.id) })),
  }),

  activity: router({
    list: protectedProcedure
      .input(z.object({ type: z.string().max(48).optional(), limit: z.number().int().min(1).max(100).default(30), offset: z.number().int().min(0).default(0) }).optional())
      .query(({ ctx, input }) => repo.listActivity(ctx.auth, input ?? {})),
  }),

  integrations: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      const rows = await repo.listIntegrations(ctx.auth);
      return PROVIDERS.map(id => {
        const spec = SPECS[id];
        const row = rows.find(r => r.provider === id) ?? null;
        const configured = oauthConfigured(id) || Boolean(spec.tokenConnect);
        return {
          id,
          name: spec.name,
          description: spec.description,
          capabilities: spec.capabilities,
          oauthAvailable: oauthConfigured(id),
          tokenConnect: spec.tokenConnect ?? null,
          configured,
          configurationMessage: configured ? null : NOT_CONFIGURED_MESSAGE,
          connection: row ? { status: row.status, account: row.account_label, lastError: row.last_error, updatedAt: row.updated_at } : null,
          tools: registry
            .all()
            .filter(t => t.provider === id)
            .map(t => ({ name: t.name, permission: t.permission, description: t.description })),
        };
      });
    }),
    startOAuth: protectedProcedure.input(z.object({ provider, origin: z.string().url().max(200) })).mutation(async ({ ctx, input }) => {
      try {
        return { url: await startOAuth(ctx.auth, input.provider, input.origin) };
      } catch (e) {
        integrationFailure(e);
      }
    }),
    completeOAuth: protectedProcedure
      .input(z.object({ provider, code: z.string().min(1).max(2048), state: z.string().min(10).max(200) }))
      .mutation(async ({ ctx, input }) => {
        try {
          const { label } = await completeOAuth(ctx.auth, input.provider, input.code, input.state);
          await repo.logActivity(ctx.auth, { type: "integration_connected", summary: `Connected ${SPECS[input.provider].name}${label ? ` (${label})` : ""}` });
          return { label };
        } catch (e) {
          integrationFailure(e);
        }
      }),
    connectToken: protectedProcedure
      .input(z.object({ provider, token: z.string().trim().min(10).max(500) }))
      .mutation(async ({ ctx, input }) => {
        try {
          const label = await connectWithToken(ctx.auth, input.provider as IntegrationProvider, input.token);
          await repo.logActivity(ctx.auth, { type: "integration_connected", summary: `Connected ${SPECS[input.provider].name} (${label}), token verified` });
          return { label };
        } catch (e) {
          integrationFailure(e);
        }
      }),
    disconnect: protectedProcedure.input(z.object({ provider })).mutation(async ({ ctx, input }) => {
      await repo.deleteIntegration(ctx.auth, input.provider);
      await repo.logActivity(ctx.auth, { type: "integration_disconnected", summary: `Disconnected ${SPECS[input.provider].name}`, level: "warn" });
      return { ok: true };
    }),
  }),

  files: router({
    list: protectedProcedure.query(({ ctx }) => repo.listFiles(ctx.auth, 100)),
    delete: protectedProcedure.input(z.object({ id: uuid })).mutation(async ({ ctx, input }) => {
      const ok = await repo.deleteFile(ctx.auth, input.id);
      if (!ok) throw new TRPCError({ code: "NOT_FOUND", message: "File not found." });
      await repo.logActivity(ctx.auth, { type: "file_deleted", summary: "Deleted a file" });
      return { ok };
    }),
  }),
});

export type AppRouter = typeof appRouter;
