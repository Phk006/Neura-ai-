import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NeuraMark, Wordmark } from "@/components/neura/Brand";
import { useAuth } from "@/lib/auth";
import { Loader2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { useLocation } from "wouter";

export default function ResetPassword() {
  const { updatePassword, session } = useAuth();
  const [, navigate] = useLocation();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    setError(null);
    try {
      await updatePassword(password);
      toast.success("Password updated");
      navigate("/");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center p-6">
      <div className="glass-strong w-full max-w-md p-8">
        <div className="mb-6 flex items-center gap-3">
          <NeuraMark />
          <Wordmark />
        </div>
        <h1 className="font-display text-xl font-semibold text-white">Set a new password</h1>
        {!session ? (
          <p className="mt-3 text-sm text-slate-400">
            This reset link is invalid or has expired. Request a new one from the{" "}
            <a href="/login" className="text-[#5B9BFF] hover:underline">sign-in page</a>.
          </p>
        ) : (
          <form onSubmit={submit} className="mt-5 space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="pw">New password</Label>
              <Input id="pw" type="password" required minLength={8} value={password} onChange={e => setPassword(e.target.value)} autoComplete="new-password" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="pw2">Confirm password</Label>
              <Input id="pw2" type="password" required minLength={8} value={confirm} onChange={e => setConfirm(e.target.value)} autoComplete="new-password" />
            </div>
            {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
            <Button type="submit" disabled={busy} className="h-11 w-full bg-gradient-to-br from-[#2F7BFF] to-[#1D5FE0] text-white">
              {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Update password
            </Button>
          </form>
        )}
      </div>
    </div>
  );
}
