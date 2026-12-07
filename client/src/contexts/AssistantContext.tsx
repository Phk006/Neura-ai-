import type { AgentEvent, Intent, PlanItem } from "@shared/neura";
import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { cancelAgentTask, streamAgent } from "@/lib/agent";
import { trpc } from "@/lib/trpc";

export type LiveStep = Extract<AgentEvent, { type: "step" }>["step"];
export type ApprovalItem = Extract<AgentEvent, { type: "approval" }>["steps"][number];

export type Live = {
  userText: string | null;
  text: string;
  plan: PlanItem[];
  steps: LiveStep[];
  intent: Intent | null;
  approvals: ApprovalItem[];
};

export type AssistantStatus = "idle" | "thinking" | "streaming" | "awaiting_approval";

type SendOpts = { fileIds?: string[]; voice?: boolean };

type AssistantValue = {
  conversationId: string | null;
  setConversationId: (id: string | null) => void;
  status: AssistantStatus;
  taskId: string | null;
  live: Live | null;
  error: string | null;
  send: (text: string, opts?: SendOpts) => Promise<string>;
  resume: (taskId: string, decisions: { stepId: string; approve: boolean }[]) => Promise<string>;
  recover: (taskId: string) => Promise<string>;
  cancel: () => Promise<void>;
  newChat: () => void;
};

const Ctx = createContext<AssistantValue | null>(null);
const emptyLive = (userText: string | null): Live => ({ userText, text: "", plan: [], steps: [], intent: null, approvals: [] });

export function AssistantProvider({ children }: { children: ReactNode }) {
  const utils = trpc.useUtils();
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [status, setStatus] = useState<AssistantStatus>("idle");
  const [taskId, setTaskId] = useState<string | null>(null);
  const [live, setLive] = useState<Live | null>(null);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const busy = useRef(false);

  const refresh = useCallback(
    async (convId: string | null) => {
      await Promise.all([
        utils.conversations.list.invalidate(),
        convId ? utils.conversations.messages.invalidate({ id: convId }) : Promise.resolve(),
        utils.overview.invalidate(),
        utils.activity.list.invalidate(),
        utils.tasks.list.invalidate(),
        utils.tasks.pendingApprovals.invalidate(),
        utils.memory.list.invalidate(),
      ]);
    },
    [utils]
  );

  const run = useCallback(
    async (path: string, body: unknown, userText: string | null, keepLive?: Live | null): Promise<string> => {
      if (busy.current) {
        toast.info("NEURA AI is still working on the current task.");
        return "";
      }
      busy.current = true;
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setError(null);
      setStatus("thinking");
      setLive(keepLive ? { ...keepLive, approvals: [], text: keepLive.text } : emptyLive(userText));
      let text = keepLive?.text ?? "";
      let finalStatus: string | null = null;
      let convId: string | null = conversationId;

      const upsertStep = (s: LiveStep) =>
        setLive(l => {
          if (!l) return l;
          const i = l.steps.findIndex(x => x.id === s.id);
          const steps = i >= 0 ? l.steps.map((x, j) => (j === i ? { ...x, ...s, summary: s.summary ?? x.summary } : x)) : [...l.steps, s];
          return { ...l, steps };
        });

      try {
        await streamAgent(
          path,
          body,
          ev => {
            switch (ev.type) {
              case "task":
                setTaskId(ev.taskId);
                convId = ev.conversationId;
                setConversationId(ev.conversationId);
                setLive(l => (l ? { ...l, intent: ev.intent } : l));
                break;
              case "plan":
                setLive(l => (l ? { ...l, plan: ev.plan } : l));
                break;
              case "delta":
                text += ev.text;
                setStatus("streaming");
                setLive(l => (l ? { ...l, text } : l));
                break;
              case "step":
                upsertStep(ev.step);
                break;
              case "approval":
                setLive(l => (l ? { ...l, approvals: ev.steps } : l));
                break;
              case "error":
                setError(ev.message);
                break;
              case "done":
                finalStatus = ev.status;
                break;
            }
          },
          ctrl.signal
        );
      } catch (e) {
        if (!ctrl.signal.aborted) {
          const msg = (e as Error).message || "Connection to NEURA AI was interrupted.";
          setError(msg);
          toast.error(msg);
        }
      } finally {
        busy.current = false;
        abortRef.current = null;
        await refresh(convId);
        if (finalStatus === "awaiting_approval") {
          setStatus("awaiting_approval");
        } else {
          setStatus("idle");
          setTaskId(null);
          setLive(null);
        }
      }
      return text;
    },
    [conversationId, refresh]
  );

  const send = useCallback(
    (message: string, opts: SendOpts = {}) =>
      run(
        "/api/agent/run",
        {
          message,
          conversationId,
          fileIds: opts.fileIds,
          voice: Boolean(opts.voice),
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
        },
        message
      ),
    [run, conversationId]
  );

  const resume = useCallback(
    (id: string, decisions: { stepId: string; approve: boolean }[]) =>
      run("/api/agent/resume", { taskId: id, decisions }, null, live && taskId === id ? live : null),
    [run, live, taskId]
  );

  const recover = useCallback(
    (id: string) => run("/api/agent/recover", { taskId: id }, null),
    [run]
  );

  const cancel = useCallback(async () => {
    const id = taskId;
    abortRef.current?.abort();
    if (id) {
      try {
        await cancelAgentTask(id);
        toast.success("Task cancelled");
      } catch (e) {
        toast.error((e as Error).message);
      }
    }
    setStatus("idle");
    setTaskId(null);
    setLive(null);
    busy.current = false;
    await refresh(conversationId);
  }, [taskId, conversationId, refresh]);

  const newChat = useCallback(() => {
    if (busy.current) return;
    setConversationId(null);
    setLive(null);
    setTaskId(null);
    setStatus("idle");
    setError(null);
  }, []);

  const value = useMemo(
    () => ({ conversationId, setConversationId, status, taskId, live, error, send, resume, recover, cancel, newChat }),
    [conversationId, status, taskId, live, error, send, resume, recover, cancel, newChat]
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAssistant() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAssistant must be used inside AssistantProvider");
  return v;
}
