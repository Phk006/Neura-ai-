/** Shared NEURA AI domain types (client + server). */

export const PROVIDERS = ["google", "notion", "github", "vercel"] as const;
export type IntegrationProvider = (typeof PROVIDERS)[number];

export const MEMORY_CATEGORIES = ["preference", "project", "saved_info", "workflow", "instruction"] as const;
export type MemoryCategory = (typeof MEMORY_CATEGORIES)[number];

export type Permission = "low" | "medium" | "high";
export type Intent = "general" | "retrieval" | "action" | "workflow" | "memory" | "unsupported";

export type TaskStatus = "running" | "awaiting_approval" | "completed" | "failed" | "cancelled";
export type StepStatus = "pending_approval" | "running" | "succeeded" | "failed" | "rejected" | "skipped";

export type PlanItem = { step: string; tool_group?: string | null };

/** Server-sent events emitted by /api/agent/* endpoints. */
export type AgentEvent =
  | { type: "task"; taskId: string; conversationId: string; intent: Intent }
  | { type: "plan"; plan: PlanItem[]; toolGroups: string[] }
  | {
      type: "step";
      step: {
        id: string;
        seq: number;
        tool_name: string;
        permission: Permission;
        status: StepStatus;
        input?: unknown;
        error?: string | null;
        verified?: boolean;
        summary?: string | null;
        duration_ms?: number | null;
      };
    }
  | { type: "delta"; text: string }
  | { type: "approval"; taskId: string; steps: { id: string; tool_name: string; permission: Permission; input: unknown; description: string }[] }
  | { type: "done"; taskId: string; status: TaskStatus; messageId?: string }
  | { type: "error"; message: string; taskId?: string };

export const NOT_CONFIGURED_MESSAGE = "Integration requires configuration.";

export const BRAND = {
  name: "NEURA AI",
  tagline: "Your Intelligence. Your Tools. Your Command.",
} as const;
