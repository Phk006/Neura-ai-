import { Button } from "@/components/ui/button";
import { useAssistant } from "@/contexts/AssistantContext";
import { trpc } from "@/lib/trpc";
import { AlertTriangle, Bell, CheckCircle2, Circle, Loader2, ShieldCheck, Square, Wrench, XCircle } from "lucide-react";
import { useLocation } from "wouter";
import { ApprovalGroup } from "./Approvals";
import { EmptyState, StatusBadge, timeAgo, toolLabel } from "./Brand";

function Section({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="border-b border-white/[0.05] px-5 py-5">
      <h3 className="mb-3 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-400">
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

export function StepIcon({ status }: { status: string }) {
  if (status === "running") return <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-300" />;
  if (status === "succeeded") return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />;
  if (status === "failed") return <XCircle className="h-3.5 w-3.5 text-red-400" />;
  if (status === "pending_approval") return <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />;
  return <Circle className="h-3.5 w-3.5 text-slate-500" />;
}

export default function RightPanel() {
  const { status, live, cancel, resume, taskId } = useAssistant();
  const [, navigate] = useLocation();
  const approvals = trpc.tasks.pendingApprovals.useQuery(undefined, { staleTime: 10_000 });
  const notifications = trpc.activity.list.useQuery({ limit: 30 }, { staleTime: 20_000 });

  const groups = new Map<string, NonNullable<typeof approvals.data>>();
  for (const a of approvals.data ?? []) groups.set(a.task_id, [...(groups.get(a.task_id) ?? []), a]);
  const running = live?.steps.filter(s => s.status === "running") ?? [];
  const alerts = (notifications.data?.rows ?? []).filter(r => r.level !== "info").slice(0, 5);
  const done = live?.steps.filter(s => s.status === "succeeded").length ?? 0;
  const total = live?.steps.length ?? 0;

  return (
    <div>
      <Section title="Current task" icon={<Circle className="h-3 w-3 text-[#22D3EE]" />}>
        {status === "idle" || !live ? (
          <p className="text-sm text-slate-500">No task running. Give NEURA AI a command to begin.</p>
        ) : (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <StatusBadge status={status === "awaiting_approval" ? "awaiting_approval" : "running"} />
              {live.intent && <span className="font-mono text-[10px] uppercase tracking-wider text-slate-500">{live.intent}</span>}
            </div>
            {live.userText && <p className="line-clamp-3 text-sm text-slate-200">{live.userText}</p>}
            {live.plan.length > 0 && (
              <ol className="space-y-1.5">
                {live.plan.map((p, i) => (
                  <li key={i} className="flex gap-2 text-xs text-slate-400">
                    <span className="font-mono text-[#5B9BFF]">{String(i + 1).padStart(2, "0")}</span>
                    {p.step}
                  </li>
                ))}
              </ol>
            )}
            {total > 0 && (
              <div>
                <div className="mb-1 flex justify-between text-[11px] text-slate-500">
                  <span>Progress</span>
                  <span>{done}/{total} steps</span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                  <div className="h-full rounded-full bg-gradient-to-r from-[#2F7BFF] to-[#22D3EE] transition-all" style={{ width: `${(done / total) * 100}%` }} />
                </div>
              </div>
            )}
            {status !== "awaiting_approval" && (
              <Button size="sm" variant="outline" className="w-full border-white/10" onClick={() => void cancel()}>
                <Square className="mr-2 h-3 w-3" /> Stop task
              </Button>
            )}
          </div>
        )}
      </Section>

      <Section title="Active tools" icon={<Wrench className="h-3 w-3" />}>
        {live?.steps.length ? (
          <ul className="space-y-2">
            {live.steps.map(s => (
              <li key={s.id} className="flex items-center gap-2 text-xs">
                <StepIcon status={s.status} />
                <span className="flex-1 truncate font-mono text-slate-300">{toolLabel(s.tool_name)}</span>
                {s.verified && <span className="text-[10px] text-emerald-400">verified</span>}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">{running.length ? "" : "No tools in use."}</p>
        )}
      </Section>

      <Section title="Pending approvals" icon={<ShieldCheck className="h-3 w-3 text-amber-300" />}>
        {groups.size === 0 ? (
          <p className="text-sm text-slate-500">Nothing waiting for your approval.</p>
        ) : (
          <div className="space-y-3">
            {Array.from(groups.entries()).map(([id, steps]) => (
              <ApprovalGroup
                key={id}
                compact
                busy={status !== "idle" && status !== "awaiting_approval"}
                steps={steps.map(s => ({ id: s.id, tool_name: s.tool_name, permission: s.permission, input: s.input, description: s.description }))}
                onSubmit={decisions => {
                  navigate("/assistant");
                  void resume(id, decisions);
                }}
                highlight={id === taskId}
              />
            ))}
          </div>
        )}
      </Section>

      <Section title="Notifications" icon={<Bell className="h-3 w-3" />}>
        {alerts.length === 0 ? (
          <EmptyState title="All clear">Warnings and failures appear here.</EmptyState>
        ) : (
          <ul className="space-y-2.5">
            {alerts.map(a => (
              <li key={a.id} className="flex gap-2 text-xs">
                <AlertTriangle className={a.level === "error" ? "mt-0.5 h-3.5 w-3.5 shrink-0 text-red-400" : "mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300"} />
                <div className="min-w-0">
                  <p className="line-clamp-2 text-slate-300">{a.summary}</p>
                  <p className="text-[10px] text-slate-500">{timeAgo(a.created_at)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}
