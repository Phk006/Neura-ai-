import CommandBar from "@/components/neura/CommandBar";
import { CORE_IMAGE, EmptyState, Panel, StatusBadge, timeAgo, Shimmer } from "@/components/neura/Brand";
import { useAssistant } from "@/contexts/AssistantContext";
import { trpc } from "@/lib/trpc";
import { PROVIDERS } from "@shared/neura";
import { Activity, Brain, CheckCircle2, Clock, MessageSquare, Plug, ShieldAlert } from "lucide-react";
import { Link, useLocation } from "wouter";

const QUICK = [
  "Summarise my unread emails from today",
  "What's on my calendar tomorrow?",
  "List open issues in my GitHub repos",
  "Remember that I prefer concise answers",
];

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Good night" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}

function Ring({ value, total }: { value: number; total: number }) {
  const pct = total ? Math.round((value / total) * 100) : 0;
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative h-24 w-24 shrink-0">
      <svg viewBox="0 0 80 80" className="h-full w-full -rotate-90">
        <circle cx="40" cy="40" r={r} stroke="rgba(255,255,255,.08)" strokeWidth="7" fill="none" />
        <circle cx="40" cy="40" r={r} stroke="url(#ring-g)" strokeWidth="7" fill="none" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c - (c * pct) / 100} className="transition-[stroke-dashoffset] duration-700" />
        <defs>
          <linearGradient id="ring-g" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#2F7BFF" />
            <stop offset="1" stopColor="#22D3EE" />
          </linearGradient>
        </defs>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-display text-xl font-semibold text-white">{pct}%</span>
        <span className="text-[10px] uppercase tracking-wider text-slate-500">done</span>
      </div>
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number | string }) {
  return (
    <div className="glass card-lift flex items-center gap-3 p-4">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#2F7BFF]/12 text-[#5B9BFF]">{icon}</div>
      <div>
        <p className="font-display text-2xl font-semibold text-white">{value}</p>
        <p className="text-xs text-slate-400">{label}</p>
      </div>
    </div>
  );
}

export default function Overview() {
  const [, navigate] = useLocation();
  const { send, newChat } = useAssistant();
  const me = trpc.me.get.useQuery();
  const ov = trpc.overview.useQuery(undefined, { refetchInterval: 15_000 });
  const name = me.data?.displayName?.split(" ")[0] ?? "";
  const c = ov.data?.counts;

  const quick = (q: string) => {
    newChat();
    navigate("/assistant");
    void send(q);
  };

  return (
    <div className="stagger mx-auto max-w-6xl space-y-6">
      <section className="glass-strong relative overflow-hidden p-6 md:p-8">
        <img src={CORE_IMAGE} alt="" className="pointer-events-none absolute -right-16 -top-10 hidden w-[380px] animate-neura-float opacity-70 md:block" />
        <div className="relative max-w-2xl">
          <p className="text-sm text-slate-400">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
          <h1 className="mt-1 font-display text-3xl font-semibold text-white md:text-4xl">
            {greeting()}
            {name && <span className="text-gradient">, {name}</span>}
          </h1>
          <p className="mt-2 text-slate-400">What should NEURA AI handle for you?</p>
          <div className="mt-6">
            <CommandBar
              onSent={() => {
                newChat();
                navigate("/assistant");
              }}
            />
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {QUICK.map(q => (
              <button key={q} type="button" onClick={() => quick(q)} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-slate-300 transition-all duration-200 hover:-translate-y-0.5 hover:border-[#2F7BFF]/50 hover:text-white">
                {q}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="stagger grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat icon={<Activity className="h-5 w-5" />} label="Tasks this week" value={c?.tasksThisWeek ?? "–"} />
        <Stat icon={<Clock className="h-5 w-5" />} label="Active tasks" value={c?.activeTasks ?? "–"} />
        <Stat icon={<MessageSquare className="h-5 w-5" />} label="Conversations" value={c?.conversations ?? "–"} />
        <Stat icon={<Brain className="h-5 w-5" />} label="Saved memories" value={c?.memories ?? "–"} />
      </div>

      <div className="stagger grid gap-4 lg:grid-cols-3">
        <Panel title="Weekly completion">
          <div className="flex items-center gap-5">
            <Ring value={c?.completedThisWeek ?? 0} total={c?.tasksThisWeek ?? 0} />
            <div className="space-y-1 text-sm">
              <p className="text-slate-300">
                <span className="font-semibold text-white">{c?.completedThisWeek ?? 0}</span> of {c?.tasksThisWeek ?? 0} tasks completed
              </p>
              {(ov.data?.pendingApprovals ?? 0) > 0 ? (
                <p className="flex items-center gap-1.5 text-amber-300">
                  <ShieldAlert className="h-4 w-4" />
                  {ov.data?.pendingApprovals} action(s) awaiting approval
                </p>
              ) : (
                <p className="flex items-center gap-1.5 text-emerald-300">
                  <CheckCircle2 className="h-4 w-4" />
                  No pending approvals
                </p>
              )}
            </div>
          </div>
        </Panel>

        <Panel title="Connected apps" action={<Link href="/apps" className="text-xs text-[#5B9BFF] hover:underline">Manage</Link>}>
          <ul className="space-y-2">
            {PROVIDERS.map(p => {
              const on = ov.data?.connected.includes(p);
              return (
                <li key={p} className="flex items-center justify-between text-sm">
                  <span className="capitalize text-slate-300">{p}</span>
                  <span className={on ? "text-emerald-300" : "text-slate-500"}>{on ? "Connected" : "Not connected"}</span>
                </li>
              );
            })}
          </ul>
        </Panel>

        <Panel title="Active tasks" action={<Link href="/activity" className="text-xs text-[#5B9BFF] hover:underline">History</Link>}>
          {ov.data?.activeTasks.length ? (
            <ul className="space-y-2">
              {ov.data.activeTasks.map(t => (
                <li key={t.id} className="flex items-start justify-between gap-2 text-sm">
                  <span className="line-clamp-2 text-slate-300">{t.objective}</span>
                  <StatusBadge status={t.status} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState icon={<Plug className="h-5 w-5" />} title="Nothing running">Tasks appear here while NEURA AI works.</EmptyState>
          )}
        </Panel>
      </div>

      <Panel title="Recent activity">
        {ov.isLoading ? (
          <Shimmer />
        ) : ov.error ? (
          <p className="text-sm text-red-300">{ov.error.message}</p>
        ) : ov.data?.recentActivity.length ? (
          <ul className="divide-y divide-white/5">
            {ov.data.recentActivity.map(a => (
              <li key={a.id} className="fade-in flex items-center justify-between gap-3 py-2.5 text-sm">
                <span className="text-slate-300">{a.summary}</span>
                <span className="shrink-0 text-xs text-slate-500">{timeAgo(a.created_at)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState title="No activity yet">Ask NEURA AI something to get started.</EmptyState>
        )}
      </Panel>
    </div>
  );
}
