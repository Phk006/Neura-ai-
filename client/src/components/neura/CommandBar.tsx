import { Button } from "@/components/ui/button";
import { useAssistant } from "@/contexts/AssistantContext";
import { useVoice } from "@/hooks/useVoice";
import { ACCEPTED_FILES, uploadFile, type UploadedFile } from "@/lib/agent";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { FileText, Loader2, Mic, Paperclip, SendHorizonal, Square, X } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

export default function CommandBar({ onSent, autoFocus, placeholder }: { onSent?: () => void; autoFocus?: boolean; placeholder?: string }) {
  const { send, status, cancel } = useAssistant();
  const me = trpc.me.get.useQuery();
  const prefs = me.data?.preferences;
  const [text, setText] = useState("");
  const [files, setFiles] = useState<UploadedFile[]>([]);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = status === "thinking" || status === "streaming";

  const voice = useVoice({
    lang: prefs?.voice_lang ?? "en-US",
    rate: prefs?.voice_rate ?? 100,
    onFinal: async transcript => {
      setText("");
      onSent?.();
      const reply = await send(transcript, { voice: true, fileIds: files.map(f => f.id) });
      setFiles([]);
      if (reply && (prefs?.voice_auto_speak ?? true)) await voice.speak(reply);
      else voice.finishProcessing();
    },
  });

  const submit = async () => {
    const message = text.trim();
    if (!message || busy) return;
    setText("");
    const fileIds = files.map(f => f.id);
    setFiles([]);
    onSent?.();
    await send(message, { fileIds });
  };

  const onPick = async (list: FileList | null) => {
    if (!list?.length) return;
    setUploading(true);
    for (const f of Array.from(list).slice(0, 5)) {
      try {
        const up = await uploadFile(f);
        setFiles(prev => [...prev, up]);
        if (up.status !== "ready") toast.warning(`${up.filename}: ${up.error ?? "no text extracted"}`);
      } catch (e) {
        toast.error(`${f.name}: ${(e as Error).message}`);
      }
    }
    setUploading(false);
    if (fileRef.current) fileRef.current.value = "";
  };

  const listening = voice.state === "listening";

  return (
    <div className="w-full">
      {files.length > 0 && (
        <div className="mb-2 flex flex-wrap gap-2">
          {files.map(f => (
            <span key={f.id} className="flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-xs text-slate-300">
              <FileText className="h-3.5 w-3.5 text-[#22D3EE]" />
              {f.filename}
              <button type="button" aria-label={`Remove ${f.filename}`} onClick={() => setFiles(p => p.filter(x => x.id !== f.id))}>
                <X className="h-3 w-3 text-slate-500 hover:text-white" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className={cn("glass flex items-end gap-2 p-2 transition-all duration-300 focus-within:border-[#2F7BFF]/40 focus-within:shadow-[0_0_40px_-12px_#2F7BFF]", listening && "glow-ring")}>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={listening ? "Stop listening" : "Speak a command"}
          aria-pressed={listening}
          onClick={() => (listening ? voice.stop() : voice.start())}
          className={cn("h-10 w-10 shrink-0 rounded-xl", listening ? "bg-[#2F7BFF]/20 text-[#5B9BFF]" : "text-slate-400 hover:text-white")}
        >
          {voice.state === "processing" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mic className={cn("h-5 w-5", listening && "animate-neura-pulse")} />}
        </Button>
        <textarea
          value={listening ? voice.interim : text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void submit();
            }
          }}
          rows={1}
          autoFocus={autoFocus}
          aria-label="Command"
          placeholder={listening ? "Listening…" : placeholder ?? "Ask NEURA AI anything, or give it a task…"}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-1 py-2.5 text-[15px] text-slate-100 placeholder:text-slate-500 focus:outline-none"
          style={{ fieldSizing: "content" } as React.CSSProperties}
        />
        <input ref={fileRef} type="file" accept={ACCEPTED_FILES} multiple hidden onChange={e => void onPick(e.target.files)} />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Attach a document"
          disabled={uploading}
          onClick={() => fileRef.current?.click()}
          className="h-10 w-10 shrink-0 rounded-xl text-slate-400 hover:text-white"
        >
          {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Paperclip className="h-5 w-5" />}
        </Button>
        {busy ? (
          <Button type="button" aria-label="Stop" onClick={() => void cancel()} className="h-10 w-10 shrink-0 rounded-xl bg-white/10 hover:bg-white/15">
            <Square className="h-4 w-4" />
          </Button>
        ) : (
          <Button
            type="button"
            aria-label="Send"
            disabled={!text.trim()}
            onClick={() => void submit()}
            className="btn-glow h-10 w-10 shrink-0 rounded-xl bg-gradient-to-br from-[#2F7BFF] to-[#1D5FE0] shadow-[0_0_24px_-6px_#2F7BFF] hover:opacity-95"
          >
            <SendHorizonal className="h-4 w-4" />
          </Button>
        )}
      </div>
      {voice.error && (
        <p role="alert" className="mt-2 text-xs text-amber-300">
          {voice.error}
        </p>
      )}
    </div>
  );
}
