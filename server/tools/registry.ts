import { z } from "zod";
import type { IntegrationProvider, Intent, Permission } from "@shared/neura";
import type { ToolSpec } from "../ai/llm";
import { getAccessToken } from "../integrations/providers";
import { requestJson } from "../integrations/http";
import type { Db } from "../repos";

export type ToolContext = {
  db: Db;
  taskId: string;
  /** Stable per tool call; used to make writes idempotent where the provider allows it. */
  idempotencyKey: string;
  signal: AbortSignal;
  requestId?: string;
};

export type ToolResult = {
  /** Data returned to the model (wrapped as untrusted when it comes from an external service). */
  output: unknown;
  /** Short human-readable outcome shown in the activity timeline. */
  summary: string;
  /** True when a write was confirmed by re-reading it from the provider. */
  verified?: boolean;
};

export type ToolGroup = "memory" | "documents" | "gmail" | "calendar" | "notion" | "github" | "vercel";

export type ToolDef<I = any> = {
  name: string;
  description: string;
  group: ToolGroup;
  /** Integration that must be connected for the tool to be offered. */
  provider?: IntegrationProvider;
  permission: Permission;
  input: z.ZodType<I>;
  /** Shape of `ToolResult.output`; validated after execution. */
  output: z.ZodType<unknown>;
  timeoutMs: number;
  retry: { maxAttempts: number; idempotent: boolean };
  /** One-line description of the concrete action, shown on approval cards. */
  describe: (input: I) => string;
  handler: (ctx: ToolContext, input: I) => Promise<ToolResult>;
  /** Whether output originates outside NEURA (prompt-injection boundary). */
  external: boolean;
};

export function defineTool<I>(def: ToolDef<I>): ToolDef<I> {
  if (!/^[a-z][a-z0-9_]{2,63}$/.test(def.name)) throw new Error(`Invalid tool name ${def.name}`);
  return def;
}

export class ToolRegistry {
  private tools = new Map<string, ToolDef>();

  register(...defs: ToolDef[]) {
    for (const d of defs) {
      if (this.tools.has(d.name)) throw new Error(`Duplicate tool ${d.name}`);
      this.tools.set(d.name, d);
    }
    return this;
  }

  get(name: string) {
    return this.tools.get(name);
  }

  all() {
    return Array.from(this.tools.values());
  }

  /** Explicit intent is an independent boundary; unknown groups never mean all tools. */
  available(groups: ToolGroup[] | null, connected: Set<IntegrationProvider>, intent: Intent = "retrieval") {
    if (!groups?.length || intent === "general" || intent === "unsupported") return [];
    return this.all().filter(t =>
      groups.includes(t.group) && (!t.provider || connected.has(t.provider)) &&
      (t.permission === "low" || intent === "action" || intent === "workflow" || (intent === "memory" && t.group === "memory"))
    );
  }
}

export function toToolSpec(t: ToolDef): ToolSpec {
  const schema = z.toJSONSchema(t.input, { target: "draft-7", unrepresentable: "any" }) as Record<string, unknown>;
  delete schema.$schema;
  const risk = t.permission === "low" ? "" : ` [${t.permission.toUpperCase()} risk: requires user approval]`;
  return { type: "function", function: { name: t.name, description: `${t.description}${risk}`, parameters: schema } };
}

/** Authenticated JSON request to a connected provider. */
export async function providerRequest<T = any>(
  ctx: ToolContext,
  provider: IntegrationProvider,
  url: string,
  opts: { method?: string; body?: unknown; headers?: Record<string, string>; allowStatus?: number[]; timeoutMs?: number } = {}
) {
  const token = await getAccessToken(ctx.db, provider);
  const headers: Record<string, string> = { Authorization: `Bearer ${token}`, ...opts.headers };
  if (provider === "notion") headers["Notion-Version"] = "2022-06-28";
  if (provider === "github") headers["X-GitHub-Api-Version"] = "2022-11-28";
  return requestJson<T>(provider, url, { ...opts, headers, signal: ctx.signal });
}

export const anyOutput = z.unknown();
