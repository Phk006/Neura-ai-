import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CORE_IMAGE, NeuraMark, Wordmark } from "@/components/neura/Brand";
import { useAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";

type Mode = "signin" | "signup" | "forgot";

export default function Login() {
  const { signIn, signUp, sendReset } = useAuth();
  const [mode, setMode] = useState<Mode>("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      if (mode === "signin") await signIn(email.trim(), password);
      else if (mode === "signup") {
        const { needsConfirmation } = await signUp(email.trim(), password, name.trim() || email.split("@")[0]);
        if (needsConfirmation) setNotice("Check your inbox to confirm your email, then sign in.");
        else toast.success("Welcome to NEURA AI");
      } else {
        await sendReset(email.trim());
        setNotice("If an account exists for this email, a reset link has been sent.");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const tabs: { id: Mode; label: string }[] = [
    { id: "signin", label: "Sign in" },
    { id: "signup", label: "Create account" },
  ];

  return (
    <div className="grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      <div className="aurora" aria-hidden />
      <div className="relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="flex items-center gap-3">
          <NeuraMark />
          <Wordmark />
        </div>
        <img src={CORE_IMAGE} alt="" className="pointer-events-none absolute inset-0 m-auto w-[78%] max-w-[620px] animate-neura-float opacity-90" />
        <div className="relative">
          <h1 className="font-display text-4xl font-semibold leading-tight text-white">
            Your Intelligence.
            <br />
            Your Tools. <span className="text-gradient">Your Command.</span>
          </h1>
          <p className="mt-4 max-w-md text-sm text-slate-400">
            One assistant that plans, acts across your connected apps and asks before anything sensitive happens.
          </p>
        </div>
      </div>
      <div className="flex items-center justify-center p-6">
        <div className="glass-strong page-enter w-full max-w-md p-8">
          <div className="mb-6 flex items-center gap-3 lg:hidden">
            <NeuraMark />
            <Wordmark />
          </div>
          {mode === "forgot" ? (
            <h2 className="font-display text-xl font-semibold text-white">Reset your password</h2>
          ) : (
            <div className="mb-6 flex rounded-xl border border-white/10 bg-white/[0.03] p-1">
              {tabs.map(t => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setMode(t.id);
                    setError(null);
                    setNotice(null);
                  }}
                  className={cn(
                    "flex-1 rounded-lg py-2 text-sm transition-colors",
                    mode === t.id ? "bg-[#2F7BFF]/20 text-white" : "text-slate-400 hover:text-slate-200"
                  )}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}
          <form onSubmit={submit} className="mt-4 space-y-4">
            {mode === "signup" && (
              <div className="space-y-1.5">
                <Label htmlFor="name">Name</Label>
                <Input id="name" value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={120} />
              </div>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" />
            </div>
            {mode !== "forgot" && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="password">Password</Label>
                  {mode === "signin" && (
                    <button type="button" className="text-xs text-[#5B9BFF] hover:underline" onClick={() => setMode("forgot")}>
                      Forgot password?
                    </button>
                  )}
                </div>
                <Input
                  id="password"
                  type="password"
                  required
                  minLength={mode === "signup" ? 8 : 1}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                />
                {mode === "signup" && <p className="text-xs text-muted-foreground">At least 8 characters.</p>}
              </div>
            )}
            {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            {notice && <p role="status" className="text-sm text-emerald-300">{notice}</p>}
            <Button type="submit" disabled={busy} className="h-11 w-full bg-gradient-to-br from-[#2F7BFF] to-[#1D5FE0] text-white">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {mode === "signin" ? "Sign in" : mode === "signup" ? "Create account" : "Send reset link"}
            </Button>
            {mode === "forgot" && (
              <button type="button" className="w-full text-center text-sm text-slate-400 hover:text-white" onClick={() => setMode("signin")}>
                Back to sign in
              </button>
            )}
          </form>
        </div>
      </div>
    </div>
  );
}
