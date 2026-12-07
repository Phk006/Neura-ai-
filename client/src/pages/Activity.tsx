import { EmptyState, Panel, PermissionBadge, StatusBadge, timeAgo, toolLabel, Shimmer } from "@/components/neura/Brand";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { ChevronDown, History, RotateCcw } from "lucide-react";
import { useAssistant } from "@/contexts/AssistantContext";
import { useState } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

const PAGE = 20;

function TaskSteps({ id }: { id: string }) {
  const { recover, status } = useAssistant();
  const [, navigate] = useLocation();
  const q = trpc.tasks.get.useQuery({ id }, { refetchInterval: 15_000 });
  if (q.isLoading) return <p className="py-2 text-xs text-muted-foreground">Loading steps…</p>;
  if (q.error) return <p className="py-2 text-xs text-red-300">{q.error.message}</p>;
  const { task, steps, recovery } = q.data!;
  return (
    <div className="space-y-2 py-3">
      {task.error && <p className="text-xs text-red-300">{task.error}</p>}
      {task.status === "running" && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-white/[0.025] p-3">
          <p className="min-w-0 flex-1 text-xs text-slate-400">{recovery.reason}</p>
          {recovery.canRecover && (
            <Button
              size="sm"
              disabled={status !== "idle"}
              className="gap-1.5 bg-[#2F7BFF]/20 text-[#9CC1FF] hover:bg-[#2F7BFF]/30"
              onClick={() => { navigate("/assistant"); void recover(id); }}
            >
              <RotateCcw className="h-3.5 w-3.5" /> Recover safely
            </Button>
          )}
        </div>
      )}
      {!steps.length ? (
        <p className="text-xs text-slate-500">No tool steps recorded.</p>
      ) : (
        <ol className="space-y-1.5">
          {steps.map(s => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-mono text-slate-500">#{s.seq}</span>
              <span className="capitalize text-slate-200">{toolLabel(s.tool_name)}</span>
              <PermissionBadge permission={s.permission} />
              <StatusBadge status={s.status} />
              {s.verified && <span className="text-emerald-300">verified</span>}
              {s.duration_ms != null && <span className="text-slate-500">{s.duration_ms} ms</span>}
              {s.error && <span className="w-full text-red-300">{s.error}</span>}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Tasks() {
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const utils = trpc.useUtils();
  const q = trpc.tasks.list.useQuery({ limit: PAGE, offset }, { refetchInterval: 15_000 });
  const cancel = trpc.tasks.cancel.useMutation({
    onSuccess: async r => {
      toast[r.cancelled ? "success" : "info"](r.cancelled ? "Task cancelled" : "Task already finished");
      await utils.tasks.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });
  if (q.isLoading) return <Shimmer />;
  if (q.error) return <p className="text-sm text-red-300">{q.error.message}</p>;
  const { rows, total } = q.data!;
  if (!rows.length) return <EmptyState icon={<History className="h-6 w-6" />} title="No tasks yet" />;
  return (
    <>
      <ul className="divide-y divide-white/5">
        {rows.map(t => (
          <li key={t.id}>
            <div className="flex items-center gap-3 py-3">
              <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpen(open === t.id ? null : t.id)} aria-expanded={open === t.id}>
                <ChevronDown className={cn("h-4 w-4 shrink-0 text-slate-500 transition-transform", open === t.id && "rotate-180")} />
                <span className="truncate text-sm text-slate-200">{t.objective}</span>
              </button>
              <span className="hidden text-xs text-slate-500 sm:inline">{t.step_count} model turns</span>
              <StatusBadge status={t.status} />
              <span className="w-16 text-right text-xs text-slate-500">{timeAgo(t.created_at)}</span>
              {(t.status === "running" || t.status === "awaiting_approval") && (
                <Button size="sm" variant="ghost" className="h-7 text-xs" disabled={cancel.isPending} onClick={() => cancel.mutate({ id: t.id })}>Cancel</Button>
              )}
            </div>
            {open === t.id && <div className="pl-6"><TaskSteps id={t.id} /></div>}
          </li>
        ))}
      </ul>
      <Pager offset={offset} total={total} setOffset={setOffset} />
    </>
  );
}

function Pager({ offset, total, setOffset }: { offset: number; total: number; setOffset: (n: number) => void }) {
  if (total <= PAGE) return null;
  return (
    <div className="mt-3 flex items-center justify-end gap-2 text-xs text-slate-400">
      <span>{offset + 1}–{Math.min(offset + PAGE, total)} of {total}</span>
      <Button size="sm" variant="ghost" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE))}>Prev</Button>
      <Button size="sm" variant="ghost" disabled={offset + PAGE >= total} onClick={() => setOffset(offset + PAGE)}>Next</Button>
    </div>
  );
}

const LEVEL: Record<string, string> = { info: "bg-sky-400", warn: "bg-amber-400", error: "bg-red-400" };

function Audit() {
  const [offset, setOffset] = useState(0);
  const q = trpc.activity.list.useQuery({ limit: PAGE, offset });
  if (q.isLoading) return <Shimmer />;
  if (q.error) return <p className="text-sm text-red-300">{q.error.message}</p>;
  const { rows, total } = q.data!;
  if (!rows.length) return <EmptyState title="No audit entries yet" />;
  return (
    <>
      <ul className="divide-y divide-white/5">
        {rows.map(a => (
          <li key={a.id} className="flex items-center gap-3 py-2.5 text-sm">
            <span className={cn("h-2 w-2 shrink-0 rounded-full", LEVEL[a.level] ?? "bg-slate-500")} />
            <span className="min-w-0 flex-1 text-slate-200">{a.summary}</span>
            <span className="hidden font-mono text-[11px] text-slate-500 sm:inline">{a.type}</span>
            <span className="w-28 text-right text-xs text-slate-500">{new Date(a.created_at).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" })}</span>
          </li>
        ))}
      </ul>
      <Pager offset={offset} total={total} setOffset={setOffset} />
    </>
  );
}

export default function Activity() {
  return (
    <div className="stagger mx-auto max-w-5xl space-y-4">
      <h1 className="font-display text-2xl font-semibold text-white">Activity History</h1>
      <Tabs defaultValue="tasks">
        <TabsList>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="audit">Audit log</TabsTrigger>
        </TabsList>
        <TabsContent value="tasks" className="mt-4"><Panel><Tasks /></Panel></TabsContent>
        <TabsContent value="audit" className="mt-4"><Panel><Audit /></Panel></TabsContent>
      </Tabs>
    </div>
  );
}
