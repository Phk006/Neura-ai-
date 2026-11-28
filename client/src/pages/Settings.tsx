import { Panel } from "@/components/neura/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/lib/auth";
import { trpc } from "@/lib/trpc";
import { Loader2, LogOut } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";

const LANGS = ["en-US", "en-GB", "en-IN", "hi-IN", "kn-IN", "es-ES", "fr-FR", "de-DE", "ja-JP"];

export default function Settings() {
  const { user, signOut, sendReset } = useAuth();
  const utils = trpc.useUtils();
  const me = trpc.me.get.useQuery();
  const [name, setName] = useState("");
  const [prefs, setPrefs] = useState(me.data?.preferences);
  useEffect(() => {
    if (me.data) {
      setName(me.data.displayName ?? "");
      setPrefs(me.data.preferences);
    }
  }, [me.data]);

  const profile = trpc.me.updateProfile.useMutation({ onSuccess: async () => { toast.success("Profile saved"); await utils.me.get.invalidate(); }, onError: e => toast.error(e.message) });
  const save = trpc.me.savePreferences.useMutation({ onSuccess: async () => { toast.success("Preferences saved"); await utils.me.get.invalidate(); }, onError: e => toast.error(e.message) });

  if (me.isLoading || !prefs) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (me.error) return <p className="text-sm text-red-300">{me.error.message}</p>;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <h1 className="font-display text-2xl font-semibold text-white">Settings</h1>

      <Panel title="Profile">
        <form className="flex flex-wrap items-end gap-3" onSubmit={e => { e.preventDefault(); if (name.trim()) profile.mutate({ displayName: name.trim() }); }}>
          <div className="min-w-60 flex-1 space-y-1.5">
            <Label htmlFor="dn">Display name</Label>
            <Input id="dn" value={name} onChange={e => setName(e.target.value)} maxLength={120} />
          </div>
          <Button type="submit" disabled={profile.isPending || !name.trim()}>{profile.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
        </form>
      </Panel>

      <Panel title="Assistant">
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <p className="text-sm text-slate-200">Require approval for medium-risk actions</p>
              <p className="text-xs text-slate-500">High-risk actions (sending email, deleting events) always require approval.</p>
            </div>
            <Switch checked={prefs.require_approval_medium} onCheckedChange={v => setPrefs({ ...prefs, require_approval_medium: v })} aria-label="Require approval for medium-risk actions" />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="ms" className="text-sm text-slate-200">Maximum steps per task</Label>
            <Input id="ms" type="number" min={1} max={20} value={prefs.max_steps} onChange={e => setPrefs({ ...prefs, max_steps: Math.min(20, Math.max(1, Number(e.target.value) || 1)) })} className="w-24" />
          </div>
        </div>
      </Panel>

      <Panel title="Voice">
        <div className="space-y-5">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm text-slate-200">Speak replies to voice commands</p>
            <Switch checked={prefs.voice_auto_speak} onCheckedChange={v => setPrefs({ ...prefs, voice_auto_speak: v })} aria-label="Speak replies" />
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="lang" className="text-sm text-slate-200">Recognition language</Label>
            <select id="lang" value={prefs.voice_lang} onChange={e => setPrefs({ ...prefs, voice_lang: e.target.value })} className="h-9 rounded-md border border-white/10 bg-white/[0.03] px-2 text-sm text-slate-200">
              {Array.from(new Set([prefs.voice_lang, ...LANGS])).map(l => <option key={l} value={l} className="bg-[#0E1218]">{l}</option>)}
            </select>
          </div>
          <div className="flex items-center justify-between gap-4">
            <Label htmlFor="rate" className="text-sm text-slate-200">Speech rate ({prefs.voice_rate}%)</Label>
            <input id="rate" type="range" min={50} max={200} step={10} value={prefs.voice_rate} onChange={e => setPrefs({ ...prefs, voice_rate: Number(e.target.value) })} className="w-48 accent-[#2F7BFF]" />
          </div>
        </div>
      </Panel>

      <div className="flex justify-end">
        <Button disabled={save.isPending} onClick={() => save.mutate(prefs)} className="bg-gradient-to-br from-[#2F7BFF] to-[#1D5FE0] text-white">
          {save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save preferences
        </Button>
      </div>

      <Panel title="Account">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-slate-300">{user?.email}</p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={async () => { try { await sendReset(user!.email!); toast.success("Password reset email sent"); } catch (e) { toast.error((e as Error).message); } }}>Change password</Button>
            <Button variant="ghost" className="gap-1.5 text-red-300 hover:text-red-200" onClick={() => void signOut()}><LogOut className="h-4 w-4" />Sign out</Button>
          </div>
        </div>
      </Panel>
    </div>
  );
}
