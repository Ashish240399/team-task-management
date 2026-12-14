import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="border-l-4 border-pop pl-3">
        <h1 className="font-display text-4xl leading-none text-balance">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {actions && <div className="pop-actions flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Section({ title, count, children, className, action }: { title: string; count?: number; children: ReactNode; className?: string; action?: ReactNode }) {
  return (
    <section className={cn("space-y-3", className)}>
      <div className="flex items-center gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">{title}</h2>
        {count !== undefined && <span className="rounded-full bg-pop px-2 text-xs font-semibold text-pop-foreground">{count}</span>}
        {action && <div className="ml-auto">{action}</div>}
      </div>
      {children}
    </section>
  );
}

export function Empty({ icon, title, hint }: { icon?: ReactNode; title: string; hint?: ReactNode }) {
  return (
    <div data-reveal className="glass flex flex-col items-center gap-2 rounded-xl border border-(--glass-edge) p-8 text-center">
      {icon && <div className="text-muted-foreground">{icon}</div>}
      <p className="font-medium">{title}</p>
      {hint && <p className="max-w-sm text-sm text-muted-foreground">{hint}</p>}
    </div>
  );
}

export function StatCard({ label, value, hint, className }: { label: string; value: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <div data-reveal className={cn("glass relative rounded-xl border border-(--glass-edge) p-4 before:absolute before:left-4 before:top-0 before:h-[3px] before:w-8 before:rounded-b-full before:bg-pop", className)}>
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 font-display text-4xl leading-none">{value}</p>
      {hint && <div className="mt-0.5 text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}
