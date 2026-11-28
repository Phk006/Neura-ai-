import ChatThread from "@/components/neura/ChatThread";
import CommandBar from "@/components/neura/CommandBar";
import { CORE_IMAGE, timeAgo } from "@/components/neura/Brand";
import { Button } from "@/components/ui/button";
import { useAssistant } from "@/contexts/AssistantContext";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { MessageSquarePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";

const SUGGESTIONS = [
  "Draft a reply to my latest email",
  "Find a free hour on my calendar this week",
  "Search my Notion for project notes",
  "Summarise the document I attach",
];

export default function Assistant() {
  const { conversationId, setConversationId, newChat, live, send, status } = useAssistant();
  const utils = trpc.useUtils();
  const list = trpc.conversations.list.useQuery();
  const msgs = trpc.conversations.messages.useQuery({ id: conversationId! }, { enabled: Boolean(conversationId) });
  const del = trpc.conversations.delete.useMutation({
    onSuccess: async (_d, v) => {
      if (v.id === conversationId) newChat();
      await utils.conversations.list.invalidate();
    },
    onError: e => toast.error(e.message),
  });

  const messages = (msgs.data?.messages ?? []).map(m => ({ id: m.id, role: m.role as "user" | "assistant", content: m.content }));
  const empty = !conversationId && !live;

  return (
    <div className="mx-auto flex h-[calc(100vh-7rem)] max-w-6xl gap-4">
      <aside className="glass hidden w-64 shrink-0 flex-col p-3 md:flex">
        <Button onClick={newChat} disabled={status !== "idle"} className="mb-3 w-full justify-start gap-2 bg-[#2F7BFF]/15 text-[#9CC1FF] hover:bg-[#2F7BFF]/25">
          <MessageSquarePlus className="h-4 w-4" /> New chat
        </Button>
        <p className="px-2 pb-2 text-[11px] uppercase tracking-[0.14em] text-slate-500">History</p>
        <div className="-mx-1 flex-1 overflow-y-auto">
          {list.data?.length ? (
            list.data.map(c => (
              <div
                key={c.id}
                className={cn(
                  "group flex items-center gap-1 rounded-lg px-2 py-2 text-sm",
                  c.id === conversationId ? "bg-white/[0.07] text-white" : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-200"
                )}
              >
                <button type="button" className="min-w-0 flex-1 text-left" disabled={status !== "idle"} onClick={() => setConversationId(c.id)}>
                  <span className="block truncate">{c.title}</span>
                  <span className="text-[11px] text-slate-500">{timeAgo(c.updated_at)}</span>
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${c.title}`}
                  onClick={() => confirm("Delete this conversation?") && del.mutate({ id: c.id })}
                  className="opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5 text-slate-500 hover:text-red-300" />
                </button>
              </div>
            ))
          ) : (
            <p className="px-2 text-xs text-slate-500">{list.isLoading ? "Loading…" : "No conversations yet."}</p>
          )}
        </div>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex-1 overflow-y-auto pr-1">
          {empty ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <img src={CORE_IMAGE} alt="" className="w-56 animate-neura-float md:w-72" />
              <h1 className="mt-2 font-display text-2xl font-semibold text-white">How can I help?</h1>
              <p className="mt-1 text-sm text-slate-400">NEURA AI plans the steps, uses your connected tools and asks before sensitive actions.</p>
              <div className="mt-5 flex max-w-xl flex-wrap justify-center gap-2">
                {SUGGESTIONS.map(s => (
                  <button key={s} type="button" onClick={() => void send(s)} className="rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5 text-xs text-slate-300 hover:border-[#2F7BFF]/50 hover:text-white">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : msgs.isLoading && conversationId ? (
            <p className="p-4 text-sm text-muted-foreground">Loading conversation…</p>
          ) : msgs.error ? (
            <p className="p-4 text-sm text-red-300">{msgs.error.message}</p>
          ) : (
            <ChatThread messages={messages} />
          )}
        </div>
        <div className="pt-3">
          <CommandBar autoFocus />
        </div>
      </section>
    </div>
  );
}
