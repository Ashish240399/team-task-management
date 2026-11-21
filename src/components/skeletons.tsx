import { Skeleton } from "@/components/ui/skeleton";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";

/** Shaded placeholders shown instantly while a page's data loads (cold starts + DB round trips on free tiers). */

export function HeaderSkeleton({ actions = 1 }: { actions?: number }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3" aria-hidden>
      <div className="space-y-2">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-4 w-72 max-w-[70vw]" />
      </div>
      <div className="flex gap-2">{Array.from({ length: actions }, (_, i) => <Skeleton key={i} className="h-9 w-32" />)}</div>
    </div>
  );
}

export function StatsSkeleton({ n = 4 }: { n?: number }) {
  return (
    <div className={cn("mb-6 grid grid-cols-2 gap-3", n >= 4 && "lg:grid-cols-4", n === 5 && "lg:grid-cols-5")} aria-hidden>
      {Array.from({ length: n }, (_, i) => (
        <Card key={i} className="gap-2 p-4">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="h-7 w-16" />
        </Card>
      ))}
    </div>
  );
}

export function ItemCardSkeleton() {
  return (
    <Card className="gap-3 p-4" aria-hidden>
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-4 w-4/5" />
      <div className="flex gap-2"><Skeleton className="h-5 w-20 rounded-full" /><Skeleton className="h-5 w-14 rounded-full" /></div>
      <Skeleton className="h-1.5 w-full" />
      <div className="flex gap-2"><Skeleton className="h-8 w-20" /><Skeleton className="h-8 w-28" /></div>
    </Card>
  );
}

export function CardGridSkeleton({ n = 4, cols = 2 }: { n?: number; cols?: 2 | 3 }) {
  return (
    <div className={cn("grid gap-3 sm:grid-cols-2", cols === 3 && "lg:grid-cols-3")}>
      {Array.from({ length: n }, (_, i) => <ItemCardSkeleton key={i} />)}
    </div>
  );
}

export function SectionTitleSkeleton() {
  return <Skeleton className="mb-3 h-4 w-32" aria-hidden />;
}

export function ListSkeleton({ rows = 6, avatar = false }: { rows?: number; avatar?: boolean }) {
  return (
    <Card className="gap-0 divide-y p-0" aria-hidden>
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3 px-4 py-3">
          {avatar && <Skeleton className="size-9 shrink-0 rounded-full" />}
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4" style={{ width: `${55 + ((i * 17) % 35)}%` }} />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="h-6 w-20 rounded-full" />
        </div>
      ))}
    </Card>
  );
}

export function TableSkeleton({ rows = 6, cols = 8 }: { rows?: number; cols?: number }) {
  return (
    <Card className="overflow-hidden p-0" aria-hidden>
      <div className="flex gap-3 border-b bg-muted/40 px-3 py-3">
        <Skeleton className="h-4 w-24" />
        {Array.from({ length: cols }, (_, i) => <Skeleton key={i} className="h-4 flex-1" />)}
      </div>
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="flex gap-3 border-b px-3 py-3 last:border-0">
          <Skeleton className="h-4 w-24" />
          {Array.from({ length: cols }, (_, i) => <Skeleton key={i} className="h-4 flex-1 opacity-70" />)}
        </div>
      ))}
    </Card>
  );
}

/** Wrapper that announces loading to screen readers. */
export function LoadingPage({ children, label = "Loading" }: { children: React.ReactNode; label?: string }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}
