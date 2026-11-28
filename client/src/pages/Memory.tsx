import { EmptyState, Panel, timeAgo } from "@/components/neura/Brand";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { ACCEPTED_FILES, uploadFile } from "@/lib/agent";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { MEMORY_CATEGORIES, type MemoryCategory } from "@shared/neura";
import { Brain, FileText, Loader2, Pencil, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

const label = (c: string) => c.replace(/_/g, " ");

function Memories() {
  const utils = trpc.useUtils();
  const [category, setCategory] = useState<MemoryCategory | undefined>();
  const [query, setQuery] = useState("");
  const [draft, setDraft] = useState("");
  const [draftCat, setDraftCat] = useState<MemoryCategory>("preference");
  const [editing, setEditing] = useState<{ id: string; content: string } | null>(null);
  const list = trpc.memory.list.useQuery({ category, query: query.trim() || undefined });
  const inv = () => Promise.all([utils.memory.list.invalidate(), utils.overview.invalidate()]);
  const create = trpc.memory.create.useMutation({ onSuccess: async () => { setDraft(""); toast.success("Memory saved"); await inv(); }, onError: e => toast.error(e.message) });
  const update = trpc.memory.update.useMutation({ onSuccess: async () => { setEditing(null); await inv(); }, onError: e => toast.error(e.message) });
  const del = trpc.memory.delete.useMutation({ onSuccess: inv, onError: e => toast.error(e.message) });

  return (
    <div className="space-y-4">
      <Panel title="Add a memory">
        <form
          className="space-y-3"
          onSubmit={e => {
            e.preventDefault();
            if (draft.trim()) create.mutate({ category: draftCat, content: draft.trim() });
          }}
        >
          <Textarea value={draft} onChange={e => setDraft(e.target.value)} maxLength={2000} placeholder="e.g. I prefer meetings after 10am" aria-label="Memory content" />
          <div className="flex flex-wrap items-center gap-2">
            <select value={draftCat} onChange={e => setDraftCat(e.target.value as MemoryCategory)} aria-label="Category" className="h-9 rounded-md border border-white/10 bg-white/[0.03] px-2 text-sm capitalize text-slate-200">
              {MEMORY_CATEGORIES.map(c => <option key={c} value={c} className="bg-[#0E1218]">{label(c)}</option>)}
            </select>
            <Button type="submit" disabled={!draft.trim() || create.isPending}>{create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save</Button>
            <span className="text-xs text-slate-500">Never store passwords or keys; NEURA AI refuses them.</span>
          </div>
        </form>
      </Panel>

      <div className="flex flex-wrap items-center gap-2">
        <Input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search memories" className="max-w-xs" aria-label="Search memories" />
        {[undefined, ...MEMORY_CATEGORIES].map(c => (
          <button key={c ?? "all"} type="button" onClick={() => setCategory(c)} className={cn("rounded-full border px-3 py-1 text-xs capitalize", category === c ? "border-[#2F7BFF]/60 bg-[#2F7BFF]/15 text-white" : "border-white/10 text-slate-400 hover:text-white")}>
            {c ? label(c) : "All"}
          </button>
        ))}
      </div>

      <Panel>
        {list.isLoading ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : list.error ? (
          <p className="text-sm text-red-300">{list.error.message}</p>
        ) : !list.data?.length ? (
          <EmptyState icon={<Brain className="h-6 w-6" />} title="No memories">Saved memories personalise NEURA AI. You can also say "remember that…" in chat.</EmptyState>
        ) : (
          <ul className="divide-y divide-white/5">
            {list.data.map(m => (
              <li key={m.id} className="flex items-start gap-3 py-3">
                <div className="min-w-0 flex-1">
                  {editing?.id === m.id ? (
                    <form className="flex gap-2" onSubmit={e => { e.preventDefault(); update.mutate({ id: m.id, content: editing.content }); }}>
                      <Input value={editing.content} onChange={e => setEditing({ id: m.id, content: e.target.value })} maxLength={2000} autoFocus aria-label="Edit memory" />
                      <Button type="submit" size="sm" disabled={update.isPending}>Save</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>Cancel</Button>
                    </form>
                  ) : (
                    <p className="text-sm text-slate-200">{m.content}</p>
                  )}
                  <p className="mt-1 text-[11px] capitalize text-slate-500">{label(m.category)} · {m.source} · {timeAgo(m.updated_at)}</p>
                </div>
                <button type="button" aria-label="Edit" onClick={() => setEditing({ id: m.id, content: m.content })}><Pencil className="h-4 w-4 text-slate-500 hover:text-white" /></button>
                <button type="button" aria-label="Delete" onClick={() => confirm("Delete this memory?") && del.mutate({ id: m.id })}><Trash2 className="h-4 w-4 text-slate-500 hover:text-red-300" /></button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

function Documents() {
  const utils = trpc.useUtils();
  const files = trpc.files.list.useQuery();
  const del = trpc.files.delete.useMutation({ onSuccess: () => utils.files.list.invalidate(), onError: e => toast.error(e.message) });
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const onPick = async (list: FileList | null) => {
    if (!list?.length) return;
    setBusy(true);
    for (const f of Array.from(list).slice(0, 5)) {
      try {
        const up = await uploadFile(f);
        if (up.status === "ready") toast.success(`${up.filename} uploaded`);
        else toast.warning(`${up.filename}: ${up.error ?? "no text extracted"}`);
      } catch (e) {
        toast.error(`${f.name}: ${(e as Error).message}`);
      }
    }
    setBusy(false);
    if (ref.current) ref.current.value = "";
    await utils.files.list.invalidate();
  };
  return (
    <Panel
      title="Documents"
      action={
        <>
          <input ref={ref} type="file" hidden multiple accept={ACCEPTED_FILES} onChange={e => void onPick(e.target.files)} />
          <Button size="sm" disabled={busy} onClick={() => ref.current?.click()} className="gap-1.5">
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}Upload
          </Button>
        </>
      }
    >
      <p className="mb-3 text-xs text-slate-500">PDF, DOCX, TXT or CSV up to 10 MB. Stored privately; NEURA AI reads them only when you ask.</p>
      {files.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !files.data?.length ? (
        <EmptyState icon={<FileText className="h-6 w-6" />} title="No documents yet" />
      ) : (
        <ul className="divide-y divide-white/5">
          {files.data.map(f => (
            <li key={f.id} className="flex items-center gap-3 py-2.5 text-sm">
              <FileText className="h-4 w-4 shrink-0 text-[#22D3EE]" />
              <span className="min-w-0 flex-1 truncate text-slate-200">{f.filename}</span>
              <span className={cn("text-xs", f.status === "ready" ? "text-slate-500" : "text-amber-300")}>
                {f.status === "ready" ? `${Math.round(f.size_bytes / 1024)} KB · ${f.text_length.toLocaleString()} chars` : f.error ?? "failed"}
              </span>
              <span className="hidden text-xs text-slate-500 sm:inline">{timeAgo(f.created_at)}</span>
              <button type="button" aria-label={`Delete ${f.filename}`} onClick={() => confirm("Delete this file?") && del.mutate({ id: f.id })}>
                <Trash2 className="h-4 w-4 text-slate-500 hover:text-red-300" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export default function Memory() {
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <h1 className="font-display text-2xl font-semibold text-white">Memory</h1>
      <Tabs defaultValue="memories">
        <TabsList>
          <TabsTrigger value="memories">Saved memories</TabsTrigger>
          <TabsTrigger value="documents">Documents</TabsTrigger>
        </TabsList>
        <TabsContent value="memories" className="mt-4"><Memories /></TabsContent>
        <TabsContent value="documents" className="mt-4"><Documents /></TabsContent>
      </Tabs>
    </div>
  );
}
