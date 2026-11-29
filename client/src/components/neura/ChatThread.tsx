import { useAssistant } from "@/contexts/AssistantContext";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";
import { Streamdown } from "streamdown";
import { ApprovalGroup } from "./Approvals";
import { NeuraMark, PermissionBadge, toolLabel } from "./Brand";
import { StepIcon } from "./RightPanel";

type Msg = { id: string; role: "user" | "assistant"; content: string };

function UserBubble({ text }: { text: string }) {
  const [body, attach] = text.split("\n\n[Attached documents:");
  return (
    <div className="msg-enter flex justify-end">
      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-gradient-to-br from-[#2F7BFF]/90 to-[#1D5FE0]/90 px-4 py-2.5 text-[15px] text-white shadow-[0_8px_30px_-12px_#2F7BFF]">
        <p className="whitespace-pre-wrap">{body}</p>
        {attach && <p className="mt-1 text-xs text-blue-100/80">Attached: {attach.replace(/\(file_id[^)]*\)/g, "").replace(/\]$/, "")}</p>}
      </div>
    </div>
  );
}

function AssistantBubble({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="msg-enter flex gap-3">
      <NeuraMark className="mt-0.5 h-7 w-7 shrink-0" />
      <div className={cn("min-w-0 flex-1 text-[15px] leading-relaxed text-slate-200", className)}>{children}</div>
    </div>
  );
}

export default function ChatThread({ messages }: { messages: Msg[] }) {
  const { live, status, resume, taskId, error } = useAssistant();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, live?.text, live?.steps.length, live?.approvals.length]);

  return (
    <div className="space-y-6" aria-live="polite">
      {messages.map(m =>
        m.role === "user" ? (
          <UserBubble key={m.id} text={m.content} />
        ) : (
          <AssistantBubble key={m.id} className="prose-neura">
            <Streamdown>{m.content}</Streamdown>
          </AssistantBubble>
        )
      )}

      {live && (
        <>
          {live.userText && <UserBubble text={live.userText} />}
          <AssistantBubble>
            {live.steps.length > 0 && (
              <ul className="mb-3 space-y-1.5 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
                {live.steps.map(s => (
                  <li key={s.id} className="fade-in flex flex-wrap items-center gap-2 text-xs">
                    <StepIcon status={s.status} />
                    <span className="font-mono text-slate-300">{toolLabel(s.tool_name)}</span>
                    {s.permission !== "low" && <PermissionBadge permission={s.permission} />}
                    {s.summary && <span className="text-slate-500">· {s.summary}</span>}
                    {s.verified && <span className="text-emerald-400">· verified</span>}
                    {s.error && <span className="text-red-300">· {s.error}</span>}
                  </li>
                ))}
              </ul>
            )}
            {live.text ? (
              <div className="prose-neura">
                <Streamdown>{live.text}</Streamdown>
              </div>
            ) : (
              status !== "awaiting_approval" && (
                <p className="flex items-center gap-2 text-sm text-slate-400">
                  <Loader2 className="h-4 w-4 animate-spin text-[#22D3EE]" />
                  {live.plan.length ? "Working through the plan…" : "Understanding your request…"}
                </p>
              )
            )}
            {live.approvals.length > 0 && taskId && (
              <div className="mt-3">
                <ApprovalGroup steps={live.approvals} onSubmit={d => void resume(taskId, d)} />
              </div>
            )}
          </AssistantBubble>
        </>
      )}
      {error && !live && (
        <p role="alert" className="rounded-lg border border-red-400/30 bg-red-400/5 px-3 py-2 text-sm text-red-200">
          {error}
        </p>
      )}
      <div ref={end} />
    </div>
  );
}
