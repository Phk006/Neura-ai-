import { Panel } from "@/components/neura/Brand";
import { trpc } from "@/lib/trpc";
import { PROVIDERS, type IntegrationProvider } from "@shared/neura";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Link, useLocation, useParams } from "wouter";

export default function OAuthCallback() {
  const { provider } = useParams<{ provider: string }>();
  const [, navigate] = useLocation();
  const utils = trpc.useUtils();
  const [error, setError] = useState<string | null>(null);
  const ran = useRef(false);
  const complete = trpc.integrations.completeOAuth.useMutation();

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    const params = new URLSearchParams(window.location.search);
    const code = params.get("code");
    const state = params.get("state");
    const denied = params.get("error");
    if (!PROVIDERS.includes(provider as IntegrationProvider)) return setError("Unknown integration.");
    if (denied) return setError(`Authorisation was not granted (${denied}).`);
    if (!code || !state) return setError("The authorisation response is missing required parameters.");
    complete
      .mutateAsync({ provider: provider as IntegrationProvider, code, state })
      .then(async r => {
        toast.success(`Connected${r?.label ? ` as ${r.label}` : ""}`);
        await utils.integrations.list.invalidate();
        navigate("/apps", { replace: true });
      })
      .catch(e => setError((e as Error).message));
  }, [provider]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mx-auto max-w-lg py-10">
      <Panel title="Connecting app">
        {error ? (
          <div className="space-y-3">
            <p role="alert" className="text-sm text-red-300">{error}</p>
            <Link href="/apps" className="text-sm text-[#5B9BFF] hover:underline">Back to Connected Apps</Link>
          </div>
        ) : (
          <p className="flex items-center gap-2 text-sm text-slate-300"><Loader2 className="h-4 w-4 animate-spin" />Verifying authorisation…</p>
        )}
      </Panel>
    </div>
  );
}
