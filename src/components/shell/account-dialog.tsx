"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsiveDialog } from "@/components/work/work-provider";
import { changeOwnCredentialsAction } from "@/app/actions/users";

export function AccountDialog({ username, onClose }: { username: string; onClose: () => void }) {
  const router = useRouter();
  const [u, setU] = useState(username);
  const [cur, setCur] = useState("");
  const [next, setNext] = useState("");
  const [pending, start] = useTransition();
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title="My login" description="Change your username or password. Leave the new password empty to keep it.">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await changeOwnCredentialsAction({ username: u, currentPassword: cur, newPassword: next || undefined });
          if (!r.ok) return void toast.error(r.error);
          toast.success("Login details saved");
          onClose();
          router.refresh();
        });
      }}>
        <div className="space-y-2"><Label htmlFor="acc-u">Username</Label><Input id="acc-u" className="h-10" autoCapitalize="none" value={u} onChange={(e) => setU(e.target.value)} /></div>
        <div className="space-y-2"><Label htmlFor="acc-n">New password</Label><Input id="acc-n" type="password" autoComplete="new-password" className="h-10" value={next} onChange={(e) => setNext(e.target.value)} placeholder="8+ characters" /></div>
        <div className="space-y-2"><Label htmlFor="acc-c">Current password</Label><Input id="acc-c" type="password" autoComplete="current-password" className="h-10" value={cur} onChange={(e) => setCur(e.target.value)} /></div>
        <Button size="lg" className="h-11 w-full" disabled={!cur} loading={pending}>Save</Button>
      </form>
    </ResponsiveDialog>
  );
}
