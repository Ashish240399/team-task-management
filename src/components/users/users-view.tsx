"use client";
import { MissingHint } from "@/components/missing-hint";
import { AccountDialog } from "@/components/shell/account-dialog";
import { useEffect, useState, useTransition } from "react";
import { useBusy } from "@/hooks/use-busy";
import Link from "next/link";
import { toast } from "sonner";
import { Copy, Eye, EyeOff, KeyRound, Lock, LogOut, MoreHorizontal, Pencil, Power, Sparkles, UserPlus, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ResponsiveDialog } from "@/components/work/work-provider";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { createUserAction, forceLogoutAction, generatePasswordAction, resetPasswordAction, revealPasswordAction, setActiveAction, unlockAction, updateUserAction } from "@/app/actions/users";
import type { usersAdmin } from "@/server/queries";
import { hoursLabel, initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { copyText } from "@/lib/clipboard";

type U = Awaited<ReturnType<typeof usersAdmin>>[number];
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

export function UsersView({ users, me, readOnly = false }: { users: U[]; me: string; readOnly?: boolean }) {
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<U | null>(null);
  const [resetting, setResetting] = useState<U | null>(null);
  const [ownAccount, setOwnAccount] = useState<string | null>(null);
  return (
    <>
      {!readOnly && <div className="mb-4 flex justify-end"><Button onClick={() => setCreating(true)}><UserPlus />Add person</Button></div>}
      <div className="grid gap-3 md:grid-cols-2">
        {users.map((u) => <UserCard key={u.id} u={u} me={me} readOnly={readOnly} onEdit={() => setEditing(u)} onReset={() => setResetting(u)} onChangeOwn={() => setOwnAccount(u.username)} />)}
      </div>
      {creating && <UserDialog onClose={() => setCreating(false)} />}
      {editing && <UserDialog user={editing} onClose={() => setEditing(null)} />}
      {resetting && <ResetDialog user={resetting} onClose={() => setResetting(null)} />}
      {ownAccount !== null && <AccountDialog username={ownAccount} mode="password" onClose={() => setOwnAccount(null)} />}
    </>
  );
}

function UserCard({ u, me, onEdit, onReset, onChangeOwn, readOnly }: { u: U; me: string; readOnly: boolean; onEdit: () => void; onReset: () => void; onChangeOwn: () => void }) {
  const [pw, setPw] = useState<string | null>(null);
  const { run, isBusy, busy } = useBusy();
  const isAdmin = u.roles.includes("admin");
  const [confirm, setConfirm] = useState<{ title: string; body: string; label: string; go: () => void } | null>(null);

  // BUG-49: a revealed password hides itself again after 30 s.
  useEffect(() => {
    if (!pw) return;
    const t = setTimeout(() => setPw(null), 30_000);
    return () => clearTimeout(t);
  }, [pw]);

  const reveal = () =>
    run("reveal", async () => {
      if (pw) return setPw(null);
      const r = await revealPasswordAction(u.id);
      if (!r.ok) return void toast.error(r.error);
      setPw(r.data);
    });
  const copy = async (text: string, what: string) => {
    if (await copyText(text)) toast.success(`${what} copied`);
    // Never echo a password into a toast; the eye icon shows it for copying by hand.
    else toast.error(what === "Password" ? "Couldn't copy — your browser blocked it. Show the password with the eye icon and copy it by hand." : `Couldn't copy — your browser blocked it. ${what}: ${text}`);
  };
  const copyPw = () =>
    run("copy", async () => {
      const r = pw ? { ok: true as const, data: pw } : await revealPasswordAction(u.id);
      if (!r.ok) return void toast.error(r.error);
      await copy(r.data, "Password");
    });
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, msg: string) =>
    run("act", async () => {
      const r = await fn();
      if (!r.ok) return void toast.error(r.error);
      toast.success(msg);
    });

  return (
    <Card className={cn("gap-3 p-4", !u.isActive && "opacity-60", isBusy("act") && "animate-pulse")}>
      <div className="flex items-start gap-3">
        <Avatar className="size-10"><AvatarFallback className="bg-primary/10 font-semibold text-primary">{initials(u.name)}</AvatarFallback></Avatar>
        <div className="min-w-0 flex-1">
          {isAdmin ? <p className="truncate font-medium">{u.name}</p> : <Link href={`/users/${u.id}`} className="block truncate font-medium hover:underline">{u.name}</Link>}
          <div className="mt-1 flex flex-wrap gap-1">
            {u.roles.map((r) => <Badge key={r} variant={r === "admin" ? "default" : "outline"} className="capitalize">{r === "qa" ? "QA" : r === "product_manager" ? "Product Manager (read-only)" : r}</Badge>)}
            {!u.isActive && <Badge variant="destructive">Deactivated</Badge>}
            {u.locked && <Badge variant="destructive"><Lock />Locked</Badge>}
          </div>
        </div>
        {!readOnly && isAdmin && u.id === me && <Button variant="outline" size="sm" onClick={onChangeOwn}><KeyRound />Change password</Button>}
        {!readOnly && !isAdmin && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label={`Actions for ${u.name}`}><MoreHorizontal /></Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuItem onSelect={onEdit}><Pencil />Edit details</DropdownMenuItem>
              <DropdownMenuItem onSelect={onReset}><KeyRound />Reset password</DropdownMenuItem>
              <DropdownMenuItem asChild><Link href={`/users/${u.id}`}><BarChart3 />Profile, performance & leave</Link></DropdownMenuItem>
              <DropdownMenuItem asChild><Link href={`/reports?user=${u.id}`}><BarChart3 />Daily report</Link></DropdownMenuItem>
              {u.locked && <DropdownMenuItem onSelect={() => act(() => unlockAction(u.id), "Unlocked")}><Lock />Unlock</DropdownMenuItem>}
              <DropdownMenuItem onSelect={() => setConfirm({ title: `Sign ${u.name} out everywhere?`, body: "They'll need to sign in again on every device.", label: "Force logout", go: () => act(async () => { const r = await forceLogoutAction(u.id); return r.ok ? { ok: true } : r; }, `${u.name} signed out everywhere`) })}><LogOut />Force logout</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className={u.isActive ? "text-destructive focus:text-destructive" : ""} disabled={u.id === me} onSelect={() =>
                  u.isActive
                    ? setConfirm({ title: `Deactivate ${u.name}?`, body: "They'll be signed out and can't sign in until you reactivate them. Their work and history stay.", label: "Deactivate", go: () => act(() => setActiveAction(u.id, false), `${u.name} deactivated`) })
                    : act(() => setActiveAction(u.id, true), `${u.name} reactivated`)
                }>
                <Power />{u.isActive ? "Deactivate" : "Reactivate"}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <div className="space-y-1.5 rounded-lg bg-muted/50 p-2 text-sm">
        <div className="flex items-center gap-2">
          <span className="w-20 text-xs text-muted-foreground">Username</span>
          <code className="flex-1 truncate font-mono">{u.username}</code>
          {!readOnly && <Button variant="ghost" size="icon-sm" aria-label="Copy username" onClick={() => copy(u.username, "Username")}><Copy /></Button>}
        </div>
        {!readOnly && <div className="flex items-center gap-2">
          <span className="w-20 text-xs text-muted-foreground">Password</span>
          <code className="flex-1 truncate font-mono">{pw ?? "••••••••••••"}</code>
          <Button variant="ghost" size="icon-sm" aria-label={pw ? "Hide password" : "Reveal password"} disabled={busy} loading={isBusy("reveal")} onClick={reveal}>{pw ? <EyeOff /> : <Eye />}</Button>
          <Button variant="ghost" size="icon-sm" aria-label="Copy password" disabled={busy} loading={isBusy("copy")} onClick={copyPw}><Copy /></Button>
        </div>}
      </div>

      {!isAdmin && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>{hoursLabel(u.remainingHours)} remaining</span>
          <span>{u.capacityHoursPerDay} h/day</span>
          <span>{u.projects.length ? u.projects.join(", ") : "No projects"}</span>
        </div>
      )}

      {/* BUG-09: destructive account actions ask first. */}
      <Dialog open={!!confirm} onOpenChange={(o) => !o && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{confirm?.title}</DialogTitle>
            <DialogDescription>{confirm?.body}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button variant="destructive" onClick={() => { confirm?.go(); setConfirm(null); }}>{confirm?.label}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function UserDialog({ user, onClose }: { user?: U; onClose: () => void }) {
  const [pending, start] = useTransition();
  const [genning, startGen] = useTransition();
  const [f, setF] = useState({
    name: user?.name ?? "",
    username: user?.username ?? "",
    email: user?.email ?? "",
    phone: user?.phone ?? "",
    roles: (user?.roles.filter((r) => r !== "admin") ?? ["member"]) as ("member" | "qa" | "product_manager")[],
    password: "",
    capacityHoursPerDay: user?.capacityHoursPerDay ?? 8,
  });
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));
  const gen = () => startGen(async () => { const r = await generatePasswordAction(); if (r.ok) set({ password: r.data }); });
  const toggleRole = (r: "member" | "qa" | "product_manager", on: boolean) => set({ roles: on ? r === "product_manager" ? [r] : [...new Set([...f.roles.filter(role => role !== "product_manager"), r])] : f.roles.filter((x) => x !== r) });

  const submit = () =>
    start(async () => {
      const r = user ? await updateUserAction(user.id, f) : await createUserAction(f);
      if (!r.ok) return void toast.error(r.error);
      toast.success(user ? "Saved" : `Account created for ${f.name}. Share the username and password with them.`);
      onClose();
    });

  return (
    <ResponsiveDialog panel open onOpenChange={(o) => !o && onClose()} title={user ? `Edit ${user.name}` : "Add a person"}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div className="space-y-2">
          <Label htmlFor="u-name">Full name</Label>
          <Input id="u-name" className="h-10" autoFocus value={f.name} onChange={(e) => set({ name: e.target.value })} />
        </div>
        {!user && (
          <>
            <div className="space-y-2">
              <Label htmlFor="u-username">Username</Label>
              <Input id="u-username" className="h-10" autoCapitalize="none" aria-invalid={!!f.username && !USERNAME_RE.test(f.username)} aria-describedby="u-username-err" value={f.username} onChange={(e) => set({ username: e.target.value.toLowerCase().replace(/\s/g, "") })} placeholder="e.g. ravi" />
              {/* BUG-19: say what's wrong while typing, not only after submit. */}
              {!!f.username && !USERNAME_RE.test(f.username) && <p id="u-username-err" className="text-xs text-destructive">3–32 letters, numbers, dots, dashes or underscores.</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="u-pw">Password</Label>
              <div className="flex gap-2">
                <Input id="u-pw" className="h-10 font-mono" value={f.password} onChange={(e) => set({ password: e.target.value })} placeholder="8+ characters" />
                <Button type="button" variant="outline" className="h-10" onClick={gen} loading={genning}><Sparkles />Generate</Button>
              </div>
            </div>
          </>
        )}
        <div className="space-y-2">
          <Label>Roles</Label>
          <div className="grid grid-cols-2 gap-2">
            {(["member", "qa", "product_manager"] as const).map((r) => (
              <Label key={r} className="flex items-center gap-2 rounded-lg border p-3 font-normal">
                <Checkbox checked={f.roles.includes(r)} onCheckedChange={(c) => toggleRole(r, c === true)} />
                {r === "member" ? "Developer / member" : r === "qa" ? "QA tester" : "Product Manager (read-only)"}
              </Label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-2">
            <Label htmlFor="u-email">Email (optional)</Label>
            <Input id="u-email" className="h-10" type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="u-phone">Phone (optional)</Label>
            <Input id="u-phone" className="h-10" type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} />
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="u-cap">Working hours per day (Mon–Fri)</Label>
          <Input id="u-cap" className="h-10 w-28" type="number" min={1} max={16} value={f.capacityHoursPerDay} onChange={(e) => set({ capacityHoursPerDay: Number(e.target.value) })} />
        </div>
        <Button size="lg" className="h-11 w-full" disabled={!f.name.trim() || (!user && (!USERNAME_RE.test(f.username) || f.password.length < 8)) || !f.roles.length} loading={pending}>
          {user ? "Save" : "Create account"}
        </Button>
        <MissingHint missing={[!f.name.trim() && "name", !user && !USERNAME_RE.test(f.username) && "a valid username", !user && f.password.length < 8 && "a password of 8+ characters", !f.roles.length && "a role"]} />
      </form>
    </ResponsiveDialog>
  );
}

function ResetDialog({ user, onClose }: { user: U; onClose: () => void }) {
  const [pw, setPw] = useState("");
  const [pending, start] = useTransition();
  const [genning, startGen] = useTransition();
  const [done, setDone] = useState(false);
  return (
    <ResponsiveDialog open onOpenChange={(o) => !o && onClose()} title={`Reset password for ${user.name}`} description="They’ll be signed out everywhere and need the new password.">
      <form className="space-y-4" onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await resetPasswordAction(user.id, pw);
          if (!r.ok) return void toast.error(r.error);
          if (await copyText(pw)) {
            toast.success("Password reset and copied");
            onClose();
          } else {
            // Keep the dialog open so the new password can still be copied by hand.
            toast.warning("Password reset, but your browser blocked copying — copy it from the box.");
            setDone(true);
          }
        });
      }}>
        <div className="flex gap-2">
          <Input className="h-10 font-mono" value={pw} readOnly={done} onFocus={(e) => done && e.currentTarget.select()} onChange={(e) => setPw(e.target.value)} placeholder="New password" aria-label="New password" />
          <Button type="button" variant="outline" className="h-10" loading={genning} onClick={() => startGen(async () => { const r = await generatePasswordAction(); if (r.ok) setPw(r.data); })}><Sparkles />Generate</Button>
        </div>
        {done ? (
          <Button type="button" size="lg" className="h-11 w-full" onClick={onClose}>Done</Button>
        ) : (
          <Button size="lg" className="h-11 w-full" disabled={pw.length < 8} loading={pending}>Reset password</Button>
        )}
      </form>
    </ResponsiveDialog>
  );
}
