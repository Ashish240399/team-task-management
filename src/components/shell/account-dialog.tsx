"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveDialog } from "@/components/work/work-provider";
import { changeOwnCredentialsAction } from "@/app/actions/users";

export function AccountDialog({ username, onClose, mode = "credentials" }: { username: string; onClose: () => void; mode?: "credentials" | "password" }) {
  const passwordOnly = mode === "password";
  const router = useRouter();
  const [u, setU] = useState(username);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const [pending, start] = useTransition();
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && !pending && onClose()} title={passwordOnly ? "Change password" : "My login"} description={passwordOnly ? "Verify your current password, then choose a new one. Your other sessions will be signed out." : "Change your username or password. Leave the new password empty to keep it."}>
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        if (saving.current) return;
        setError(null);
        if (!cur) return setError("Enter your current password.");
        if (passwordOnly || next || confirmation) {
          if (next.length < 8) return setError("Password must be at least 8 characters.");
          if (next !== confirmation) return setError("New passwords do not match.");
        }
        saving.current = true;
        start(async () => {
          try {
            const r = await changeOwnCredentialsAction({ username: u, currentPassword: cur, newPassword: next || undefined });
            if (!r.ok) return setError(r.error);
            toast.success(passwordOnly ? "Password changed" : "Login details saved");
            setCur(""); setNext(""); setConfirmation("");
            onClose();
            router.refresh();
          } catch { setError("Couldn't save your login details. Please try again."); }
          finally { saving.current = false; }
        });
      }}>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <fieldset disabled={pending} className="space-y-4">
          {!passwordOnly && <div className="space-y-2"><Label htmlFor="acc-u">Username</Label><Input id="acc-u" className="h-10" autoComplete="username" autoCapitalize="none" value={u} onChange={(e) => setU(e.target.value)} /></div>}
          <div className="space-y-2"><Label htmlFor="acc-c">Current password</Label><Input id="acc-c" type={show ? "text" : "password"} autoComplete="current-password" aria-required="true" maxLength={1000} className="h-10" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="acc-n">New password</Label><Input id="acc-n" type={show ? "text" : "password"} autoComplete="new-password" aria-required={passwordOnly} maxLength={1000} className="h-10" value={next} onChange={(e) => setNext(e.target.value)} placeholder="8+ characters" /></div>
          <div className="space-y-2"><Label htmlFor="acc-confirm">Confirm new password</Label><Input id="acc-confirm" type={show ? "text" : "password"} autoComplete="new-password" aria-required={passwordOnly || !!next} maxLength={1000} className="h-10" value={confirmation} onChange={(e) => setConfirmation(e.target.value)} /></div>
          <Button type="button" size="sm" variant="ghost" aria-pressed={show} onClick={() => setShow(value => !value)}>{show ? "Hide passwords" : "Show passwords"}</Button>
        </fieldset>
        <Button type="submit" size="lg" className="h-11 w-full" loading={pending}>{passwordOnly ? "Change password" : "Save"}</Button>
      </form>
    </ResponsiveDialog>
  );
}
