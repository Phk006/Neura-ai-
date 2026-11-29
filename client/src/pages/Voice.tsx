import { Panel } from "@/components/neura/Brand";
import { Button } from "@/components/ui/button";
import { useAssistant } from "@/contexts/AssistantContext";
import { useVoice } from "@/hooks/useVoice";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Loader2, Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { useState } from "react";
import { Streamdown } from "streamdown";

const LABEL = { idle: "Tap to speak", listening: "Listening…", processing: "Thinking…", speaking: "Speaking…" } as const;

export default function Voice() {
  const { send, live, status } = useAssistant();
  const me = trpc.me.get.useQuery();
  const prefs = me.data?.preferences;
  const [heard, setHeard] = useState("");
  const [reply, setReply] = useState("");

  const voice = useVoice({
    lang: prefs?.voice_lang ?? "en-US",
    rate: prefs?.voice_rate ?? 100,
    onFinal: async transcript => {
      setHeard(transcript);
      setReply("");
      const text = await send(transcript, { voice: true });
      setReply(text);
      if (text && (prefs?.voice_auto_speak ?? true)) await voice.speak(text);
      else voice.finishProcessing();
    },
  });

  const s = voice.state;
  const shown = reply || (status !== "idle" ? live?.text : "") || "";

  if (!voice.supported.stt) {
    return (
      <div className="mx-auto max-w-2xl">
        <Panel title="Voice control">
          <p className="text-sm text-slate-300">
            Speech recognition is not available in this browser. Use Chrome, Edge or Safari, or type commands in the AI Assistant.
          </p>
        </Panel>
      </div>
    );
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-8 py-6">
      <div className="text-center">
        <h1 className="font-display text-3xl font-semibold text-white">Voice Control</h1>
        <p className="mt-1 text-sm text-slate-400">Speak naturally. NEURA AI still asks before sensitive actions.</p>
      </div>

      <button
        type="button"
        aria-label={s === "listening" ? "Stop listening" : "Start listening"}
        aria-pressed={s === "listening"}
        disabled={s === "processing"}
        onClick={() => (s === "listening" ? voice.stop() : s === "speaking" ? voice.stopSpeaking() : voice.start())}
        className={cn(
          "relative flex h-48 w-48 items-center justify-center rounded-full border transition-all duration-300",
          s === "idle" && "border-white/10 bg-white/[0.03] hover:border-[#2F7BFF]/50",
          s === "listening" && "glow-ring border-[#2F7BFF]/60 bg-[#2F7BFF]/15",
          s === "processing" && "border-[#22D3EE]/40 bg-[#22D3EE]/10",
          s === "speaking" && "border-[#22D3EE]/60 bg-[#22D3EE]/15"
        )}
      >
        <span className="orbit" aria-hidden />
        {s === "listening" && (<><span className="ripple" aria-hidden /><span className="ripple delay" aria-hidden /></>)}
        {s === "processing" ? (
          <Loader2 className="h-14 w-14 animate-spin text-[#22D3EE]" />
        ) : s === "speaking" ? (
          <span className="eq scale-[2.2]" aria-hidden><span /><span /><span /><span /></span>
        ) : (
          <Mic className={cn("h-14 w-14", s === "listening" ? "text-[#5B9BFF]" : "text-slate-300")} />
        )}
      </button>
      <p className="font-display text-lg text-slate-200" aria-live="polite">{LABEL[s]}</p>

      {voice.error && (
        <p role="alert" className="flex items-center gap-2 text-sm text-amber-300">
          <MicOff className="h-4 w-4" /> {voice.error}
        </p>
      )}

      <div className="grid w-full gap-4 md:grid-cols-2">
        <Panel title="You said">
          <p className="min-h-12 text-sm text-slate-300">{s === "listening" ? voice.interim || "…" : heard || "Nothing yet."}</p>
        </Panel>
        <Panel
          title="NEURA AI"
          action={
            s === "speaking" ? (
              <Button size="sm" variant="ghost" onClick={voice.stopSpeaking} className="h-7 gap-1 text-xs">
                <VolumeX className="h-3.5 w-3.5" /> Stop
              </Button>
            ) : reply && voice.supported.tts ? (
              <Button size="sm" variant="ghost" onClick={() => void voice.speak(reply)} className="h-7 gap-1 text-xs">
                <Volume2 className="h-3.5 w-3.5" /> Replay
              </Button>
            ) : null
          }
        >
          <div className="min-h-12 text-sm text-slate-300">{shown ? <Streamdown>{shown}</Streamdown> : status === "awaiting_approval" ? "Waiting for your approval in the side panel." : "No reply yet."}</div>
        </Panel>
      </div>
      {!voice.supported.tts && <p className="text-xs text-slate-500">Speech output is not supported in this browser; replies are shown as text.</p>}
    </div>
  );
}
