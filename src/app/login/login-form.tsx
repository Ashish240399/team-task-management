"use client";
import { useState, useTransition } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { loginAction } from "@/app/actions/auth";

export function LoginForm({ next = "/" }: { next?: string }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <Card>
      <CardContent>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            // BUG-35: say what's missing instead of a silently disabled button.
            if (!username.trim() || !password) return setError("Enter your username and password.");
            setError(null);
            start(async () => {
              const r = await loginAction({ username, password, remember, next });
              if (r && !r.ok) setError(r.error);
            });
          }}
        >
          {error && <Alert variant="destructive"><AlertDescription>{error}</AlertDescription></Alert>}
          <div className="space-y-2">
            <Label htmlFor="username">Username</Label>
            <Input id="username" className="h-11" autoComplete="username" autoCapitalize="none" autoCorrect="off" autoFocus aria-required="true" value={username} onChange={(e) => setUsername(e.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <div className="relative">
              <Input id="password" className="h-11 pr-11" type={show ? "text" : "password"} autoComplete="current-password" aria-required="true" value={password} onChange={(e) => setPassword(e.target.value)} />
              <Button type="button" variant="ghost" size="icon" className="absolute right-1 top-1/2 size-9 -translate-y-1/2" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow((s) => !s)}>
                {show ? <EyeOff /> : <Eye />}
              </Button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Checkbox id="remember" checked={remember} onCheckedChange={(v) => setRemember(v === true)} />
            <Label htmlFor="remember" className="font-normal">Keep me signed in on this device (7 days)</Label>
          </div>
          <Button type="submit" size="lg" className="h-11 w-full" loading={pending}>
            Sign in
          </Button>
          <p className="text-center text-xs text-muted-foreground">Forgot your password? Ask your team lead.</p>
        </form>
      </CardContent>
    </Card>
  );
}
