import { useEffect, useState } from "react";

type Health = "checking" | "online" | "offline";

const STATUS: { area: string; state: string; tone: "done" | "wip" | "todo" }[] = [
  { area: "Supabase database schema, row-level security, private file bucket", state: "Applied", tone: "done" },
  { area: "Security foundations (token encryption, rate limiting, audit logging)", state: "Implemented, not yet tested", tone: "wip" },
  { area: "Integration layer (Gmail, Calendar, Notion, GitHub, Vercel)", state: "In progress", tone: "wip" },
  { area: "Sign-in with Supabase Auth", state: "Not implemented yet", tone: "todo" },
  { area: "AI assistant: streaming chat, planning, tools, approvals", state: "Not implemented yet", tone: "todo" },
  { area: "Memory, file intelligence, voice control", state: "Not implemented yet", tone: "todo" },
];

const toneClass = {
  done: "text-[#22D3EE] border-[#22D3EE]/40",
  wip: "text-[#2F7BFF] border-[#2F7BFF]/40",
  todo: "text-slate-400 border-slate-600",
};

export default function Home() {
  const [health, setHealth] = useState<Health>("checking");

  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/health", { signal: ctrl.signal })
      .then(r => setHealth(r.ok ? "online" : "offline"))
      .catch(() => {
        if (!ctrl.signal.aborted) setHealth("offline");
      });
    return () => ctrl.abort();
  }, []);

  return (
    <div className="min-h-screen bg-[#07090D] text-slate-200 font-sans">
      <main className="mx-auto max-w-3xl px-6 py-16 sm:py-24">
        <div className="flex items-center gap-3">
          <div aria-hidden className="relative h-10 w-10 rounded-lg bg-[#0E1218] ring-1 ring-[#2F7BFF]/50">
            <span className="absolute inset-2 rounded-sm border-2 border-[#2F7BFF]" />
            <span className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#22D3EE]" />
          </div>
          <span className="text-xl font-bold tracking-[0.25em] text-white">NEURA&nbsp;AI</span>
        </div>

        <h1 className="mt-10 text-3xl font-semibold leading-tight text-white sm:text-4xl">
          Your Intelligence. Your Tools. Your Command.
        </h1>
        <p className="mt-4 max-w-2xl text-slate-400">
          NEURA AI is an autonomous personal assistant that understands, plans, executes and verifies
          digital tasks across your connected apps. The application is under active development. The
          list below shows the honest status of each area.
        </p>

        <div className="mt-8 inline-flex items-center gap-2 rounded-md border border-slate-700 bg-[#0E1218] px-3 py-1.5 text-sm">
          <span
            className={`h-2 w-2 rounded-full ${
              health === "online" ? "bg-emerald-400" : health === "offline" ? "bg-red-500" : "bg-slate-500"
            }`}
          />
          Server: {health === "checking" ? "checking…" : health}
        </div>

        <section aria-labelledby="status" className="mt-10">
          <h2 id="status" className="text-sm font-semibold uppercase tracking-wider text-slate-400">
            Build status
          </h2>
          <ul className="mt-4 divide-y divide-slate-800 rounded-lg border border-slate-800 bg-[#0E1218]">
            {STATUS.map(s => (
              <li key={s.area} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm text-slate-200">{s.area}</span>
                <span className={`shrink-0 rounded border px-2 py-0.5 text-xs ${toneClass[s.tone]}`}>{s.state}</span>
              </li>
            ))}
          </ul>
        </section>
      </main>
    </div>
  );
}
