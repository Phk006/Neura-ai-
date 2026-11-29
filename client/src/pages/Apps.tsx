import { Panel, PermissionBadge, timeAgo, toolLabel, Shimmer } from "@/components/neura/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { CheckCircle2, Copy, ExternalLink, Loader2, Settings2, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "../../../server/routers";

type Item = inferRouterOutputs<AppRouter>["integrations"]["list"][number];

const SETUP: Record<string, { console: string; consoleLabel: string; steps: string[]; envs: string[] }> = {
  google: {
    console: "https://console.cloud.google.com/apis/credentials",
    consoleLabel: "Google Cloud Console",
    steps: [
      "Enable the Gmail API and Google Calendar API for your project.",
      "Configure the OAuth consent screen and add yourself as a test user.",
      "Create an OAuth client ID of type “Web application” and add the redirect URI below.",
      "Give the client ID and secret to NEURA AI (stored server-side as GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).",
    ],
    envs: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  },
};

function SetupGuide({ app }: { app: Item }) {
  const guide = SETUP[app.id];
  const redirect = `${window.location.origin}/integrations/${app.id}/callback`;
  return (
    <div className="space-y-3 rounded-xl border border-amber-400/20 bg-amber-400/[0.04] p-3">
      <p className="flex items-center gap-1.5 text-sm font-medium text-amber-300">
        <Settings2 className="h-4 w-4" /> {app.configurationMessage}
      </p>
      {guide ? (
        <>
          <ol className="list-decimal space-y-1 pl-4 text-xs text-slate-300">
            {guide.steps.map(s => <li key={s}>{s}</li>)}
          </ol>
          <div>
            <p className="mb-1 text-[11px] uppercase tracking-wider text-slate-500">Authorised redirect URI</p>
            <button
              type="button"
              onClick={() => void navigator.clipboard.writeText(redirect).then(() => toast.success("Redirect URI copied"))}
              className="flex w-full items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-2 py-1.5 text-left font-mono text-[11px] text-slate-200 hover:border-[#2F7BFF]/50"
            >
              <span className="min-w-0 flex-1 break-all">{redirect}</span>
              <Copy className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            </button>
          </div>
          <a href={guide.console} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-[#5B9BFF] hover:underline">
            Open {guide.consoleLabel} <ExternalLink className="h-3 w-3" />
          </a>
        </>
      ) : (
        <p className="text-xs text-slate-400">The server administrator must add this provider's OAuth credentials.</p>
      )}
    </div>
  );
}

function AppCard({ app }: { app: Item }) {
  const utils = trpc.useUtils();
  const [token, setToken] = useState("");
  const [showTools, setShowTools] = useState(false);
  const done = async () => {
    await Promise.all([utils.integrations.list.invalidate(), utils.overview.invalidate()]);
  };
  const oauth = trpc.integrations.startOAuth.useMutation({
    onSuccess: r => {
      if (r?.url) window.location.href = r.url;
    },
    onError: e => toast.error(e.message),
  });
  const connect = trpc.integrations.connectToken.useMutation({
    onSuccess: async r => {
      setToken("");
      toast.success(`${app.name} connected as ${r?.label}`);
      await done();
    },
    onError: e => toast.error(e.message),
  });
  const disconnect = trpc.integrations.disconnect.useMutation({
    onSuccess: async () => {
      toast.success(`${app.name} disconnected`);
      await done();
    },
    onError: e => toast.error(e.message),
  });

  const conn = app.connection;
  const active = conn?.status === "active";

  return (
    <Panel className="card-lift flex flex-col">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="font-display text-base font-semibold leading-snug text-white">{app.name}</h2>
        <span
          className={cn(
            "flex shrink-0 items-center gap-1 rounded-md border px-2 py-0.5 text-xs",
            active ? "border-emerald-400/30 text-emerald-300" : conn ? "border-amber-400/40 text-amber-300" : "border-white/10 text-slate-400"
          )}
        >
          {active ? <CheckCircle2 className="h-3.5 w-3.5" /> : conn ? <TriangleAlert className="h-3.5 w-3.5" /> : null}
          {active ? "Connected" : conn ? (conn.status === "error" ? "Needs attention" : conn.status) : "Not connected"}
        </span>
      </div>
      <p className="mt-1 text-sm leading-relaxed text-slate-400">{app.description}</p>

      {conn && (
        <p className="mt-3 text-xs text-slate-400">
          {conn.account && <>Account: <span className="text-slate-200">{conn.account}</span> · </>}
          updated {timeAgo(conn.updatedAt)}
          {conn.lastError && <span className="mt-1 block text-amber-300">{conn.lastError}</span>}
        </p>
      )}

      <div className="mt-4 flex-1">
        {active ? null : !app.configured ? (
          <SetupGuide app={app} />
        ) : app.oauthAvailable ? (
          <Button
            disabled={oauth.isPending}
            onClick={() => oauth.mutate({ provider: app.id, origin: window.location.origin })}
            className="bg-gradient-to-br from-[#2F7BFF] to-[#1D5FE0] text-white"
          >
            {oauth.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Connect with {app.name}
          </Button>
        ) : app.tokenConnect ? (
          <form
            className="space-y-2"
            onSubmit={e => {
              e.preventDefault();
              connect.mutate({ provider: app.id, token: token.trim() });
            }}
          >
            <label htmlFor={`tok-${app.id}`} className="text-xs text-slate-400">
              {app.tokenConnect.label}{" "}
              <a href={app.tokenConnect.helpUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-0.5 text-[#5B9BFF] hover:underline">
                create one <ExternalLink className="h-3 w-3" />
              </a>
            </label>
            <div className="flex gap-2">
              <Input id={`tok-${app.id}`} type="password" autoComplete="off" value={token} onChange={e => setToken(e.target.value)} placeholder="Paste token" />
              <Button type="submit" disabled={token.trim().length < 10 || connect.isPending}>
                {connect.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify & connect"}
              </Button>
            </div>
            <p className="text-[11px] text-slate-500">The token is verified against {app.name}, encrypted server-side and never shown again.</p>
          </form>
        ) : null}
      </div>

      <div className="mt-4 flex items-center justify-between border-t border-white/5 pt-3">
        <button type="button" className="text-xs text-slate-400 hover:text-white" onClick={() => setShowTools(v => !v)}>
          {showTools ? "Hide" : "Show"} {app.tools.length} tools
        </button>
        {conn && (
          <Button size="sm" variant="ghost" disabled={disconnect.isPending} onClick={() => confirm(`Disconnect ${app.name}?`) && disconnect.mutate({ provider: app.id })} className="h-7 text-xs text-red-300 hover:text-red-200">
            Disconnect
          </Button>
        )}
      </div>
      {showTools && (
        <ul className="mt-2 space-y-1.5">
          {app.tools.map(t => (
            <li key={t.name} className="flex items-center justify-between gap-2 text-xs">
              <span className="capitalize text-slate-300">{toolLabel(t.name)}</span>
              <PermissionBadge permission={t.permission} />
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function Apps() {
  const list = trpc.integrations.list.useQuery();
  return (
    <div className="mx-auto max-w-6xl space-y-4">
      <div>
        <h1 className="font-display text-2xl font-semibold text-white">Connected Apps</h1>
        <p className="text-sm text-slate-400">Apps show as connected only after NEURA AI verifies the credentials with the provider.</p>
      </div>
      {list.isLoading ? (
        <Shimmer />
      ) : list.error ? (
        <p className="text-sm text-red-300">{list.error.message}</p>
      ) : (
        <div className="stagger grid gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {list.data?.map(app => <AppCard key={app.id} app={app} />)}
        </div>
      )}
    </div>
  );
}
