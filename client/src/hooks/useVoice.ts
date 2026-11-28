import { useCallback, useEffect, useRef, useState } from "react";

export type VoiceState = "idle" | "listening" | "processing" | "speaking";

/** Provider-neutral voice interface; the browser Web Speech API is the current implementation. */
export interface VoiceProvider {
  supported: { stt: boolean; tts: boolean };
  start(): void;
  stop(): void;
  speak(text: string): Promise<void>;
  stopSpeaking(): void;
}

type SR = any;
const getRecognition = (): SR | null =>
  typeof window === "undefined" ? null : (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition || null;

const ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access was blocked. Allow the microphone for this site in your browser settings and try again.",
  "service-not-allowed": "Speech recognition is disabled in this browser.",
  "no-speech": "I didn't hear anything. Tap the microphone and try again.",
  "audio-capture": "No microphone was found.",
  network: "Speech recognition needs a network connection.",
  aborted: "",
};

/** Strip Markdown so synthesized speech sounds natural. */
export function speakable(text: string) {
  return text
    .replace(/```[\s\S]*?```/g, " code block omitted. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*_#>|~-]{1,3}/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 1200);
}

export function useVoice(opts: { lang: string; rate: number; onFinal: (text: string) => void }) {
  const [state, setState] = useState<VoiceState>("idle");
  const [interim, setInterim] = useState("");
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<SR | null>(null);
  const finalRef = useRef("");
  const onFinalRef = useRef(opts.onFinal);
  onFinalRef.current = opts.onFinal;

  const supported = {
    stt: Boolean(getRecognition()),
    tts: typeof window !== "undefined" && "speechSynthesis" in window,
  };

  const stopSpeaking = useCallback(() => {
    if (supported.tts) window.speechSynthesis.cancel();
    setState(s => (s === "speaking" ? "idle" : s));
  }, [supported.tts]);

  const start = useCallback(() => {
    const Recognition = getRecognition();
    if (!Recognition) {
      setError("Voice input isn't supported in this browser. Try Chrome, Edge or Safari, or type your command.");
      return;
    }
    if (supported.tts) window.speechSynthesis.cancel(); // interruption: stop speaking when the user talks
    recRef.current?.abort();
    const rec = new Recognition();
    rec.lang = opts.lang;
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    finalRef.current = "";
    setInterim("");
    setError(null);
    rec.onresult = (e: any) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      setInterim(text);
      if (e.results[e.results.length - 1].isFinal) finalRef.current = text;
    };
    rec.onerror = (e: any) => {
      const msg = ERRORS[e.error] ?? `Voice error: ${e.error}`;
      if (msg) setError(msg);
      setState("idle");
    };
    rec.onend = () => {
      recRef.current = null;
      const text = (finalRef.current || "").trim();
      if (text) {
        setState("processing");
        onFinalRef.current(text);
      } else {
        setState(s => (s === "listening" ? "idle" : s));
      }
    };
    recRef.current = rec;
    try {
      rec.start();
      setState("listening");
    } catch {
      setError("Could not start the microphone.");
      setState("idle");
    }
  }, [opts.lang, supported.tts]);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const speak = useCallback(
    (text: string) =>
      new Promise<void>(resolve => {
        const clean = speakable(text);
        if (!supported.tts || !clean) {
          setState("idle");
          return resolve();
        }
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(clean);
        u.lang = opts.lang;
        u.rate = Math.min(2, Math.max(0.5, opts.rate / 100));
        u.onend = () => (setState("idle"), resolve());
        u.onerror = () => (setState("idle"), resolve());
        setState("speaking");
        window.speechSynthesis.speak(u);
      }),
    [opts.lang, opts.rate, supported.tts]
  );

  const finishProcessing = useCallback(() => setState(s => (s === "processing" ? "idle" : s)), []);

  useEffect(
    () => () => {
      recRef.current?.abort();
      if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    },
    []
  );

  return { state, interim, error, setError, supported, start, stop, speak, stopSpeaking, finishProcessing };
}
