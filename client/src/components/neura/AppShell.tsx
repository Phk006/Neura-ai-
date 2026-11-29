import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { useAssistant } from "@/contexts/AssistantContext";
import { useAuth } from "@/lib/auth";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Activity, Bot, Brain, LayoutDashboard, LogOut, Menu, Mic, PanelRight, Plug, Settings, Workflow } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { NeuraMark, Wordmark } from "./Brand";
import RightPanel from "./RightPanel";

export const NAV = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/assistant", label: "AI Assistant", icon: Bot },
  { href: "/voice", label: "Voice Control", icon: Mic },
  { href: "/automations", label: "Automations", icon: Workflow },
  { href: "/apps", label: "Connected Apps", icon: Plug },
  { href: "/memory", label: "Memory", icon: Brain },
  { href: "/activity", label: "Activity History", icon: Activity },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const [location] = useLocation();
  const { user, signOut } = useAuth();
  const me = trpc.me.get.useQuery();
  const { status } = useAssistant();
  const pending = trpc.tasks.pendingApprovals.useQuery(undefined, { staleTime: 10_000 });
  const name = me.data?.displayName || user?.email?.split("@")[0] || "You";

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 pb-6 pt-5">
        <NeuraMark />
        <div className="leading-tight">
          <Wordmark />
          <p className="text-[10px] uppercase tracking-[0.18em] text-slate-500">Your Command Center</p>
        </div>
      </div>
      <nav aria-label="Main" className="flex-1 space-y-1 px-3">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? location === "/" : location.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              className={cn(
                "group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition-all duration-200 hover:translate-x-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active ? "bg-[#2F7BFF]/15 text-white glow-ring" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
              )}
            >
              <Icon className={cn("h-[18px] w-[18px]", active ? "text-[#5B9BFF]" : "text-slate-500 group-hover:text-slate-300")} />
              <span className="flex-1">{label}</span>
              {href === "/assistant" && status !== "idle" && <span className="h-2 w-2 rounded-full bg-[#22D3EE] animate-neura-pulse" aria-label="Working" />}
              {href === "/activity" && (pending.data?.length ?? 0) > 0 && (
                <span className="rounded-full bg-amber-400/15 px-1.5 text-[10px] text-amber-300">{pending.data!.length}</span>
              )}
            </Link>
          );
        })}
      </nav>
      <div className="m-3 rounded-xl border border-white/[0.06] bg-white/[0.02] p-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-full bg-gradient-to-br from-[#2F7BFF] to-[#22D3EE] text-sm font-semibold text-white">
            {name.slice(0, 1).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium text-slate-100">{name}</p>
            <p className="truncate text-xs text-slate-500">{user?.email}</p>
          </div>
          <Button variant="ghost" size="icon" aria-label="Sign out" onClick={() => void signOut()} className="text-slate-400 hover:text-white">
            <LogOut className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

export default function AppShell({ children }: { children: ReactNode }) {
  const [navOpen, setNavOpen] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [location] = useLocation();
  const title = NAV.find(n => (n.href === "/" ? location === "/" : location.startsWith(n.href)))?.label ?? "NEURA AI";

  return (
    <div className="flex min-h-screen">
      <div className="aurora" aria-hidden />
      <aside className="glass-strong fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-white/[0.06] lg:block">
        <SidebarContent />
      </aside>
      <Sheet open={navOpen} onOpenChange={setNavOpen}>
        <SheetContent side="left" className="w-72 border-white/10 bg-[#0A0D13] p-0">
          <SheetTitle className="sr-only">Navigation</SheetTitle>
          <SidebarContent onNavigate={() => setNavOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="flex min-w-0 flex-1 flex-col lg:pl-64 xl:pr-80">
        <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-white/[0.05] bg-[#07090D]/70 px-4 backdrop-blur-xl lg:px-8">
          <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open navigation" onClick={() => setNavOpen(true)}>
            <Menu className="h-5 w-5" />
          </Button>
          <h1 className="font-display text-[15px] font-semibold tracking-wide text-slate-100">{title}</h1>
          <div className="ml-auto flex items-center gap-2">
            <span className="hidden items-center gap-1.5 rounded-full border border-emerald-400/20 bg-emerald-400/5 px-2.5 py-1 text-[11px] text-emerald-300 sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Secure session
            </span>
            <Button variant="ghost" size="icon" className="xl:hidden" aria-label="Open task panel" onClick={() => setPanelOpen(true)}>
              <PanelRight className="h-5 w-5" />
            </Button>
          </div>
        </header>
        <main key={location} className="page-enter flex-1 px-4 py-6 lg:px-8">{children}</main>
      </div>

      <aside className="glass-strong fixed inset-y-0 right-0 z-30 hidden w-80 overflow-y-auto border-l border-white/[0.06] xl:block">
        <RightPanel />
      </aside>
      <Sheet open={panelOpen} onOpenChange={setPanelOpen}>
        <SheetContent side="right" className="w-[22rem] overflow-y-auto border-white/10 bg-[#0A0D13] p-0">
          <SheetTitle className="sr-only">Task panel</SheetTitle>
          <RightPanel />
        </SheetContent>
      </Sheet>
    </div>
  );
}
