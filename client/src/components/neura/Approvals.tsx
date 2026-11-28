import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Check, ChevronDown, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { PermissionBadge, toolLabel } from "./Brand";

export type ApprovalStep = { id: string; tool_name: string; permission: "low" | "medium" | "high"; input: unknown; description: string };

/** Every pending action in a task needs an explicit decision before the task resumes. */
export function ApprovalGroup({
  steps,
  onSubmit,
  busy,
  compact,
  highlight,
}: {
  steps: ApprovalStep[];
  onSubmit: (d: { stepId: string; approve: boolean }[]) => void;
  busy?: boolean;
  compact?: boolean;
  highlight?: boolean;
}) {
  const [decisions, setDecisions] = useState<Record<string, boolean>>({});
  const [open, setOpen] = useState<string | null>(null);
  const decide = (id: string, approve: boolean) => {
    const next = { ...decisions, [id]: approve };
    setDecisions(next);
    if (steps.every(s => s.id in next)) onSubmit(steps.map(s => ({ stepId: s.id, approve: next[s.id] })));
  };

  return (
    <div className={cn("rounded-xl border border-amber-400/25 bg-amber-400/[0.04] p-3", highlight && "ring-1 ring-amber-300/40")}>
      {!compact && (
        <p className="mb-2 flex items-center gap-2 text-xs font-medium text-amber-200">
          <ShieldAlert className="h-4 w-4" /> NEURA AI needs your approval before acting
        </p>
      )}
      <ul className="space-y-2">
        {steps.map(s => {
          const decided = s.id in decisions;
          return (
            <li key={s.id} className="rounded-lg border border-white/[0.06] bg-black/20 p-2.5">
              <div className="flex items-center gap-2">
                <PermissionBadge permission={s.permission} />
                <span className="truncate font-mono text-[11px] text-slate-400">{toolLabel(s.tool_name)}</span>
                <button
                  type="button"
                  className="ml-auto text-slate-500 hover:text-slate-200"
                  aria-label="Show details"
                  onClick={() => setOpen(open === s.id ? null : s.id)}
                >
                  <ChevronDown className={cn("h-4 w-4 transition-transform", open === s.id && "rotate-180")} />
                </button>
              </div>
              <p className="mt-1.5 text-sm text-slate-100">{s.description}</p>
              {open === s.id && (
                <pre className="mt-2 max-h-48 overflow-auto rounded-md bg-black/40 p-2 font-mono text-[11px] text-slate-300">
                  {JSON.stringify(s.input, null, 2)}
                </pre>
              )}
              <div className="mt-2 flex gap-2">
                {decided ? (
                  <span className={cn("text-xs", decisions[s.id] ? "text-emerald-300" : "text-slate-400")}>
                    {decisions[s.id] ? "Approved" : "Rejected"}
                  </span>
                ) : (
                  <>
                    <Button size="sm" disabled={busy} className="h-7 bg-[#2F7BFF] px-3 text-xs hover:bg-[#2F7BFF]/90" onClick={() => decide(s.id, true)}>
                      <Check className="mr-1 h-3 w-3" /> {s.permission === "high" ? "Confirm" : "Approve"}
                    </Button>
                    <Button size="sm" disabled={busy} variant="outline" className="h-7 border-white/10 px-3 text-xs" onClick={() => decide(s.id, false)}>
                      <X className="mr-1 h-3 w-3" /> Reject
                    </Button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
