import Link from "next/link";
import { requireAdminPage } from "@/server/auth";
import { auditLog } from "@/server/insights";
import { PageHeader } from "@/components/pages/section";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

export const metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ entity?: string; page?: string }> }) {
  await requireAdminPage();
  const sp = await searchParams;
  const d = await auditLog({ entity: sp.entity, page: Number(sp.page) || 1 });
  const href = (p: { entity?: string; page?: number }) => {
    const q = new URLSearchParams();
    if (p.entity) q.set("entity", p.entity);
    if (p.page && p.page > 1) q.set("page", String(p.page));
    return `/audit${q.size ? `?${q}` : ""}`;
  };
  return (
    <>
      <PageHeader title="Audit log" subtitle="Every change to users, credentials (including each password reveal), projects, items, time and approvals. Kept for 180 days." />
      <div className="mb-4 flex flex-wrap gap-1">
        <Button asChild size="sm" variant={!sp.entity ? "secondary" : "ghost"}><Link href={href({})}>All</Link></Button>
        {d.entities.map((e) => (
          <Button key={e} asChild size="sm" variant={sp.entity === e ? "secondary" : "ghost"}><Link href={href({ entity: e })}>{e}</Link></Button>
        ))}
      </div>
      <Card className="gap-0 divide-y p-0">
        {d.rows.map((r) => (
          <details key={r.id} className="group px-4 py-3">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm">
              <Badge variant="outline" className={cn(r.entity === "credential" && "border-warning text-warning-foreground dark:text-warning")}>{r.entity}</Badge>
              <span className="font-medium">{r.action.replace(/_/g, " ")}</span>
              <span className="text-muted-foreground">by {r.actor || "system"}</span>
              <span className="ml-auto text-xs text-muted-foreground">{fmtDateTime(r.at)}</span>
            </summary>
            {(r.before || r.after) && (
              <div className="mt-2 grid gap-2 text-xs sm:grid-cols-2">
                {r.before && <pre className="overflow-x-auto rounded bg-muted p-2"><b>Before</b>{"\n"}{r.before}</pre>}
                {r.after && <pre className="overflow-x-auto rounded bg-muted p-2"><b>After</b>{"\n"}{r.after}</pre>}
              </div>
            )}
          </details>
        ))}
        {!d.rows.length && <p className="p-6 text-center text-sm text-muted-foreground">Nothing logged yet.</p>}
      </Card>
      {d.pages > 1 && (
        <div className="mt-4 flex items-center justify-center gap-2 text-sm">
          <Button asChild variant="outline" size="sm" className={cn(d.page <= 1 && "pointer-events-none opacity-50")}><Link href={href({ entity: sp.entity, page: d.page - 1 })}>Previous</Link></Button>
          <span>Page {d.page} of {d.pages}</span>
          <Button asChild variant="outline" size="sm" className={cn(d.page >= d.pages && "pointer-events-none opacity-50")}><Link href={href({ entity: sp.entity, page: d.page + 1 })}>Next</Link></Button>
        </div>
      )}
    </>
  );
}
