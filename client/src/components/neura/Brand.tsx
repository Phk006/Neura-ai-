import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

export const CORE_IMAGE = "/manus-storage/async-images/gyF5GL001DuE4vbktffJ2Y/image-1.webp";

/** NEURA mark: an orbit ring around a neural node with three synapse points. */
export function NeuraMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={cn("h-9 w-9", className)} aria-hidden>
      <defs>
        <linearGradient id="nm-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2F7BFF" />
          <stop offset="1" stopColor="#22D3EE" />
        </linearGradient>
      </defs>
      <rect x="1" y="1" width="38" height="38" rx="11" fill="#0E1218" stroke="url(#nm-g)" strokeOpacity=".55" />
      <ellipse cx="20" cy="20" rx="12" ry="5.5" fill="none" stroke="url(#nm-g)" strokeWidth="1.6" transform="rotate(-28 20 20)" />
      <circle cx="20" cy="20" r="4.2" fill="url(#nm-g)" />
      <circle cx="9.5" cy="25.5" r="1.6" fill="#22D3EE" />
      <circle cx="30.5" cy="14.5" r="1.6" fill="#2F7BFF" />
      <circle cx="27" cy="29" r="1.2" fill="#22D3EE" opacity=".8" />
    </svg>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <span className={cn("font-display text-[17px] font-semibold tracking-[0.22em] text-white", className)}>
      NEURA<span className="text-gradient"> AI</span>
    </span>
  );
}

export function NeuraSplash() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4">
      <NeuraMark className="h-12 w-12 animate-neura-pulse" />
      <Wordmark />
    </div>
  );
}

export function Panel({ title, action, children, className }: { title?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cn("glass p-5", className)}>
      {(title || action) && (
        <div className="mb-4 flex items-center justify-between gap-3">
          {title && <h2 className="text-[13px] font-semibold uppercase tracking-[0.14em] text-slate-300">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

const PERM = {
  low: "border-emerald-400/30 text-emerald-300 bg-emerald-400/5",
  medium: "border-amber-400/40 text-amber-300 bg-amber-400/5",
  high: "border-red-400/40 text-red-300 bg-red-400/5",
} as const;

export function PermissionBadge({ permission }: { permission: "low" | "medium" | "high" }) {
  return <span className={cn("rounded-md border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider", PERM[permission])}>{permission}</span>;
}

const STATUS: Record<string, string> = {
  running: "text-sky-300 border-sky-400/30",
  awaiting_approval: "text-amber-300 border-amber-400/40",
  pending_approval: "text-amber-300 border-amber-400/40",
  completed: "text-emerald-300 border-emerald-400/30",
  succeeded: "text-emerald-300 border-emerald-400/30",
  failed: "text-red-300 border-red-400/40",
  rejected: "text-slate-400 border-slate-500/40",
  cancelled: "text-slate-400 border-slate-500/40",
  skipped: "text-slate-400 border-slate-500/40",
};

export function StatusBadge({ status }: { status: string }) {
  return (
    <span className={cn("rounded-md border px-1.5 py-0.5 text-[11px] capitalize", STATUS[status] ?? "text-slate-300 border-slate-500/40")}>
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 py-8 text-center">
      {icon && <div className="text-slate-500">{icon}</div>}
      <p className="text-sm font-medium text-slate-300">{title}</p>
      {children && <div className="max-w-sm text-xs text-muted-foreground">{children}</div>}
    </div>
  );
}

export function timeAgo(iso: string) {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function toolLabel(name: string) {
  return name.replace(/_/g, " ");
}

/** Animated placeholder rows shown while data loads. */
export function Shimmer({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-2.5" role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="sheen h-4 rounded-md" style={{ width: `${92 - i * 14}%` }} />
      ))}
    </div>
  );
}
