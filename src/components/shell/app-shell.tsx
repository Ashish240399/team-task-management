"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Bell, BarChart3, FolderKanban, Home, ListTodo, LogOut, TestTube2, Users, Timer } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { TimerBar } from "@/components/work/timer-bar";
import { logoutAction } from "@/app/actions/auth";
import { unreadCountAction } from "@/app/actions/notifications";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";

type Me = { name: string; username: string; roles: string[]; isAdmin: boolean; isQa: boolean };

function navFor(me: Me) {
  if (me.isAdmin) {
    return [
      { href: "/dashboard", label: "Dashboard", short: "Home", icon: Home },
      { href: "/projects", label: "Projects", short: "Projects", icon: FolderKanban },
      { href: "/qa", label: "QA queue", short: "QA", icon: TestTube2 },
      { href: "/users", label: "Team & logins", short: "Team", icon: Users },
      { href: "/reports", label: "Daily reports", short: "Reports", icon: BarChart3 },
    ];
  }
  return [
    { href: "/my-work", label: "My work", short: "My work", icon: ListTodo },
    ...(me.isQa ? [{ href: "/qa", label: "QA queue", short: "QA", icon: TestTube2 }] : []),
    { href: "/projects", label: "Projects", short: "Projects", icon: FolderKanban },
    { href: "/reports", label: "My day", short: "My day", icon: BarChart3 },
  ];
}

function Bell_({ initial }: { initial: number }) {
  const [count, setCount] = useState(initial);
  useEffect(() => setCount(initial), [initial]);
  useEffect(() => {
    const t = setInterval(async () => {
      const r = await unreadCountAction();
      if (r.ok) setCount(r.data);
    }, 45_000);
    return () => clearInterval(t);
  }, []);
  return (
    <Button asChild variant="ghost" size="icon" className="relative size-10" aria-label={`Notifications${count ? ` (${count} unread)` : ""}`}>
      <Link href="/notifications">
        <Bell className="size-5" />
        {count > 0 && (
          <span className="absolute right-1 top-1 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold leading-4 text-white">{count > 99 ? "99+" : count}</span>
        )}
      </Link>
    </Button>
  );
}

function UserMenu({ me }: { me: Me }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 px-1.5" aria-label="Account menu">
          <Avatar className="size-8"><AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">{initials(me.name)}</AvatarFallback></Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <p className="font-medium">{me.name}</p>
          <p className="text-xs font-normal text-muted-foreground">@{me.username} · {me.roles.join(", ")}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem className="py-2 text-destructive focus:text-destructive" onSelect={() => logoutAction()}>
          <LogOut />Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppShell({ me, unread, children }: { me: Me; unread: number; children: ReactNode }) {
  const pathname = usePathname();
  const nav = navFor(me);
  const active = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <div className="min-h-dvh md:pl-60">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r bg-sidebar md:flex">
        <Link href="/" className="flex h-16 items-center gap-2 px-5 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Timer className="size-4.5" /></span>
          TeamTrack
        </Link>
        <nav className="flex-1 space-y-1 px-3">
          {nav.map((n) => (
            <Link key={n.href} href={n.href} className={cn("flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground", active(n.href) && "bg-sidebar-accent text-sidebar-accent-foreground")}>
              <n.icon className="size-4.5" />
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="border-t p-3 text-xs text-muted-foreground">Start the timer when you start, pause it for every break.</div>
      </aside>

      {/* Top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/85 px-4 backdrop-blur md:h-16 md:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold md:hidden">
          <span className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Timer className="size-4" /></span>
          TeamTrack
        </Link>
        <div className="ml-auto flex items-center gap-1">
          <Bell_ initial={unread} />
          <UserMenu me={me} />
        </div>
      </header>

      <TimerBar />

      <main className="mx-auto max-w-6xl px-4 pb-40 pt-4 md:px-6 md:pb-12 md:pt-6">{children}</main>

      {/* Mobile bottom tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid border-t bg-background pb-[env(safe-area-inset-bottom)] md:hidden" style={{ gridTemplateColumns: `repeat(${nav.length}, minmax(0, 1fr))` }}>
        {nav.map((n) => (
          <Link key={n.href} href={n.href} className={cn("flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground", active(n.href) && "text-primary")}>
            <n.icon className="size-5" />
            {n.short}
          </Link>
        ))}
      </nav>
    </div>
  );
}
