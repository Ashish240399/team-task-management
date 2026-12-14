"use client";
import Link from "next/link";
import { canViewAll, isReadOnly } from "@/lib/domain/permissions";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Bell, BarChart3, CalendarRange, FolderKanban, GanttChart, Home, Inbox, ListTodo, LogOut, Menu, ScrollText, Settings2, Sparkles, TestTube2, Trophy, Users, Timer } from "lucide-react";
import { PushToggle } from "@/components/shell/push-toggle";
import { AccountDialog } from "@/components/shell/account-dialog";
import { ThemeSelector } from "@/components/theme-selector";
import { LinkIcon } from "@/components/shell/link-pending";
import { KeyRound } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { TimerBar } from "@/components/work/timer-bar";
import { logoutAction } from "@/app/actions/auth";
import { unreadCountAction } from "@/app/actions/notifications";
import { initials } from "@/lib/format";
import { cn } from "@/lib/utils";
import { setNavOrder, useGlide } from "@/components/motion/glide";
import { usePushDrawer } from "@/components/motion/push-drawer";
import { WarpedGrid } from "@/components/motion/warped-grid";
import { Rift } from "@/components/motion/rift";

type Me = { name: string; username: string; roles: string[]; isAdmin: boolean; isQa: boolean };

type NavItem = { href: string; label: string; short: string; icon: typeof Home; badge?: number };

function navFor(me: Me, approvals: number): { tabs: NavItem[]; groups: { title?: string; items: NavItem[] }[] } {
  if (canViewAll(me)) {
    const work: NavItem[] = [
      { href: "/dashboard", label: "Dashboard", short: "Home", icon: Home },
      { href: "/projects", label: "Projects", short: "Projects", icon: FolderKanban },
      { href: "/qa", label: "QA queue", short: "QA", icon: TestTube2 },
      { href: "/approvals", label: "Approvals", short: "Approvals", icon: Inbox, badge: approvals },
      { href: "/my-work", label: "My work", short: "My work", icon: ListTodo },
      { href: "/workload", label: "Workload & queues", short: "Workload", icon: GanttChart },
    ];
    const reports: NavItem[] = [
      { href: "/reports", label: "Daily report", short: "Daily", icon: BarChart3 },
      { href: "/reports/timesheet", label: "Timesheet", short: "Timesheet", icon: CalendarRange },
      { href: "/reports/scorecard", label: "Team scorecard", short: "Scorecard", icon: Trophy },
    ];
    const admin: NavItem[] = [
      ...(me.isAdmin ? [{ href: "/assistant", label: "Assistant", short: "Assistant", icon: Sparkles }] : []),
      { href: "/users", label: "Team & logins", short: "Team", icon: Users },
      { href: "/settings", label: "Settings", short: "Settings", icon: Settings2 },
      { href: "/audit", label: "Audit log", short: "Audit", icon: ScrollText },
    ];
    return { tabs: work.slice(0, 4), groups: [{ items: work }, { title: "Reports", items: reports }, { title: "Admin", items: admin }] };
  }
  const work: NavItem[] = [
    { href: "/my-work", label: "My work", short: "My work", icon: ListTodo },
    ...(me.isQa ? [{ href: "/qa", label: "QA queue", short: "QA", icon: TestTube2 }] : []),
    { href: "/projects", label: "Projects", short: "Projects", icon: FolderKanban },
  ];
  const reports: NavItem[] = [
    { href: "/reports", label: "My day", short: "My day", icon: BarChart3 },
    { href: "/reports/timesheet", label: "My timesheet", short: "Timesheet", icon: CalendarRange },
    { href: "/me", label: "My performance", short: "Me", icon: Trophy },
  ];
  return { tabs: [...work, reports[0]].slice(0, 4), groups: [{ items: work }, { title: "Reports", items: reports }] };
}

function SideLink({ n, active }: { n: NavItem; active: boolean }) {
  return (
    <Link href={n.href} aria-current={active ? "page" : undefined} className={cn("relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground", active && "bg-sidebar-accent text-sidebar-accent-foreground in-data-[glide=ready]:bg-transparent in-data-[glide=ready]:hover:bg-transparent")}>
      <LinkIcon icon={n.icon} className="size-4.5" />
      <span className="flex-1">{n.label}</span>
      {!!n.badge && <span className="rounded-full bg-destructive px-1.5 text-[11px] font-semibold leading-5 text-white">{n.badge}</span>}
    </Link>
  );
}

function Bell_({ initial }: { initial: number }) {
  const [count, setCount] = useState(initial);
  useEffect(() => setCount(initial), [initial]);
  useEffect(() => {
    let revision = 0;
    const read = (event: Event) => { revision++; setCount((event as CustomEvent<number>).detail); };
    window.addEventListener("teamtrack:notifications-read", read);
    const t = setInterval(async () => {
      const before = revision;
      try {
        const r = await unreadCountAction();
        if (r.ok && before === revision) setCount(r.data);
      } catch { /* Keep the last confirmed count until the next successful refresh. */ }
    }, 45_000);
    return () => { clearInterval(t); window.removeEventListener("teamtrack:notifications-read", read); };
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
  const [account, setAccount] = useState<"credentials" | "password" | null>(null);
  return (
    <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="h-10 gap-2 px-1.5" aria-label="Account menu">
          <Avatar className="size-8 ring-2 ring-pop"><AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">{initials(me.name)}</AvatarFallback></Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>
          <p className="font-medium">{me.name}</p>
          <p className="text-xs font-normal text-muted-foreground">@{me.username} · {me.roles.join(", ")}</p>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        {me.isAdmin && <DropdownMenuItem className="py-2" onSelect={() => setAccount("password")}><KeyRound />Change password</DropdownMenuItem>}
        {me.isAdmin && <DropdownMenuItem className="py-2" onSelect={() => setAccount("credentials")}><KeyRound />My login</DropdownMenuItem>}
        {!canViewAll(me) && <DropdownMenuItem className="py-2" asChild><Link href="/me"><Trophy />My performance</Link></DropdownMenuItem>}
        {!isReadOnly(me) && <div className="px-1 py-1"><PushToggle compact /></div>}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="py-2 text-destructive focus:text-destructive" onSelect={() => logoutAction()}>
          <LogOut />Log out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {account && <AccountDialog username={me.username} mode={account} onClose={() => setAccount(null)} />}
    </>
  );
}

export function AppShell({ me, unread, approvals = 0, children }: { me: Me; unread: number; approvals?: number; children: ReactNode }) {
  const pathname = usePathname();
  const nav = navFor(me, approvals);
  const hrefs = nav.groups.flatMap((g) => g.items.map((i) => i.href));
  // The bar and the dock carry the main pages; the menu behind the app carries only the rest,
  // so no page is listed twice.
  const inBar = new Set(nav.tabs.map((n) => n.href));
  const menuGroups = nav.groups.map((g) => ({ ...g, items: g.items.filter((n) => !inBar.has(n.href)) })).filter((g) => g.items.length);
  const order = [...nav.tabs.map((n) => n.href), ...menuGroups.flatMap((g) => g.items.map((n) => n.href))].join(" ");
  useEffect(() => setNavOrder(order.split(" ")), [order]);
  const matches = (href: string) => pathname === href || pathname.startsWith(`${href}/`);
  const best = hrefs.filter(matches).sort((a, b) => b.length - a.length)[0];
  const active = (href: string) => href === best;
  // One highlight glides between the links instead of each lighting up on its own: a glass lens
  // in the desktop nav pill and the phone dock, a pill in the menu behind the app.
  const sideNav = useRef<HTMLElement>(null);
  const sidePill = useRef<HTMLSpanElement>(null);
  const tabNav = useRef<HTMLElement>(null);
  const tabPill = useRef<HTMLSpanElement>(null);
  const barNav = useRef<HTMLElement>(null);
  const barLens = useRef<HTMLSpanElement>(null);
  useGlide(sideNav, sidePill, best, "y");
  useGlide(tabNav, tabPill, best, "x");
  useGlide(barNav, barLens, best, "x");
  // The full menu lives behind the app, which tilts aside in 3D to show it. "More" opens it, from
  // the end of the desktop nav pill and from the phone dock alike.
  const app = useRef<HTMLDivElement>(null);
  const menuLayer = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const toggleMenu = (event: MouseEvent<HTMLElement>) => { opener.current = event.currentTarget; setMenuOpen((open) => !open); };
  const closeMenu = () => { setMenuOpen(false); opener.current?.focus({ preventScroll: true }); };
  useEffect(() => setMenuOpen(false), [pathname]);
  usePushDrawer(app, menuLayer, menuOpen, closeMenu, pathname);

  return (
    <div className="relative min-h-dvh">
      <Rift />
      {/* BUG-64: keyboard users can jump past the navigation. */}
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-sm font-medium text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      {/* The menu, behind the app until the app is pushed aside */}
      <div ref={menuLayer} className="invisible fixed inset-0 opacity-0">
        {menuOpen && <WarpedGrid />}
        <aside className="absolute inset-y-0 left-0 flex w-[min(18rem,68vw)] flex-col pb-[env(safe-area-inset-bottom)] pt-[env(safe-area-inset-top)]">
          <Link href="/" data-drawer-item className="flex h-16 items-center gap-2 px-6 font-semibold">
            <span className="flex size-8 items-center justify-center rounded-lg bg-pop text-pop-foreground shadow-[0_6px_18px_-6px_var(--pop)]"><Timer className="size-4.5" /></span>
            <span className="font-display text-2xl font-normal leading-none">TeamTrack</span>
          </Link>
          <div data-drawer-item className="mx-4 mb-4 flex items-center gap-3 rounded-xl bg-sidebar-accent/60 p-3 ring-1 ring-(--glass-edge)">
            <Avatar className="size-9 ring-2 ring-pop"><AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">{initials(me.name)}</AvatarFallback></Avatar>
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{me.name}</p>
              <p className="truncate text-xs text-muted-foreground">@{me.username}</p>
            </div>
          </div>
          <nav ref={sideNav} aria-label="More pages" className="no-scrollbar relative flex-1 space-y-4 overflow-y-auto px-4 pb-24 md:pb-4">
            <span ref={sidePill} aria-hidden="true" className="pointer-events-none absolute inset-x-4 top-0 h-10 rounded-lg bg-sidebar-accent opacity-0 shadow-[inset_0_1px_0_0_var(--glass-highlight),0_10px_24px_-12px_var(--primary)] before:absolute before:inset-y-2 before:left-0 before:w-1 before:rounded-full before:bg-pop before:shadow-[0_0_10px_1px_var(--pop)]" />
            {menuGroups.map((g, gi) => (
              <div key={gi} className="space-y-1">
                {g.title && <p data-drawer-item className="px-3 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/70">{g.title}</p>}
                {g.items.map((n) => <SideLink key={n.href} n={n} active={active(n.href)} />)}
              </div>
            ))}
          </nav>
          <p data-drawer-item className="hidden px-6 pb-6 text-xs text-muted-foreground md:block">{isReadOnly(me) ? "Product Manager · View all business information" : "Start the timer when you start, pause it for every break."}</p>
        </aside>
      </div>

      <div ref={app} data-app-card className="relative min-h-dvh">
        {/* Top bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b bg-background/75 px-4 backdrop-blur-2xl md:bg-background/45 backdrop-saturate-150 md:h-16 md:px-6">
          <Link href="/" className="flex items-center gap-2 font-semibold">
            <span className="flex size-7 items-center justify-center rounded-lg bg-pop text-pop-foreground shadow-[0_6px_18px_-6px_var(--pop)] md:size-8"><Timer className="size-4 md:size-4.5" /></span>
            <span className="font-display text-xl font-normal leading-none md:text-2xl">TeamTrack</span>
          </Link>
          {/* Desktop navigation: a liquid-glass pill whose lens springs to the current page */}
          <nav ref={barNav} aria-label="Main" className="tt-dock relative mx-auto hidden h-11 items-stretch rounded-full p-1 md:flex">
            <span ref={barLens} aria-hidden="true" className="tt-dock-lens pointer-events-none absolute inset-y-1 left-0 w-16 rounded-full opacity-0" />
            {nav.tabs.map((n) => (
              <Link key={n.href} href={n.href} title={n.label} aria-current={active(n.href) ? "page" : undefined} className={cn("relative flex items-center gap-2 rounded-full px-3.5 text-sm font-medium text-muted-foreground transition-colors duration-300 hover:text-foreground xl:px-4", active(n.href) && "text-foreground")}>
                <LinkIcon icon={n.icon} className="size-4.5" />
                <span className="sr-only lg:not-sr-only">{n.short}</span>
                {!!n.badge && <span className="rounded-full bg-destructive px-1.5 text-[11px] font-semibold leading-5 text-white">{n.badge}</span>}
              </Link>
            ))}
            <button type="button" aria-expanded={menuOpen} aria-label="More pages" title="More pages" onClick={toggleMenu} className="relative flex items-center gap-2 rounded-full px-3.5 text-sm font-medium text-muted-foreground transition-colors duration-300 hover:text-foreground xl:px-4">
              <Menu className="size-4.5" />
              <span aria-hidden="true" className="hidden lg:inline">More</span>
            </button>
          </nav>
          <div className="ml-auto flex items-center gap-1 md:ml-0">
            {isReadOnly(me) && <span className="mr-2 rounded-md bg-muted px-2 py-1 text-xs font-medium max-sm:sr-only">Read-only access</span>}
            <ThemeSelector />
            <Bell_ initial={unread} />
            <UserMenu me={me} />
          </div>
        </header>

        {!isReadOnly(me) && <TimerBar />}

        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 pb-[calc(12rem+env(safe-area-inset-bottom))] pt-4 outline-none md:px-6 md:pb-12 md:pt-6">{children}</main>
      </div>

      {/* Mobile bottom tabs: a floating glass dock; the page fades out beneath it. */}
      {!menuOpen && <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 bottom-0 z-30 h-28 bg-linear-to-t from-background to-transparent md:hidden" />}
      <nav ref={tabNav} className="tt-dock fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 grid grid-cols-5 rounded-[1.75rem] p-1 md:hidden">
        <span ref={tabPill} aria-hidden="true" className="tt-dock-lens pointer-events-none absolute inset-y-1 left-0 w-16 rounded-3xl opacity-0" />
        {nav.tabs.map((n) => (
          <Link key={n.href} href={n.href} onClick={() => setMenuOpen(false)} aria-current={active(n.href) ? "page" : undefined} className={cn("relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-3xl text-[11px] font-medium text-muted-foreground transition-colors duration-300", active(n.href) && "text-foreground")}>
            <LinkIcon icon={n.icon} className="size-5" />
            {n.short}
            {!!n.badge && <span className="absolute right-[22%] top-1.5 min-w-4 rounded-full bg-destructive px-1 text-center text-[10px] leading-4 text-white">{n.badge}</span>}
          </Link>
        ))}
        <button type="button" aria-expanded={menuOpen} onClick={toggleMenu} className={cn("relative flex h-14 flex-col items-center justify-center gap-0.5 rounded-3xl text-[11px] font-medium text-muted-foreground transition-colors duration-300", menuOpen && "text-foreground")}><Menu className="size-5" />More</button>
      </nav>
    </div>
  );
}
