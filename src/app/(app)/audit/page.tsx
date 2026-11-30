import Link from "next/link";
import { requireBusinessPage } from "@/server/auth";
import { auditLog } from "@/server/insights";
import { PageHeader } from "@/components/pages/section";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { fmtDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { entityLabel } from "@/lib/domain/audit-view";

export const metadata = { title: "Audit log" };

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ entity?: string; page?: string }> }) {
  await requireBusinessPage();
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
          <Button key={e} asChild size="sm" variant={sp.entity === e ? "secondary" : "ghost"}><Link href={href({ entity: e })}>{entityLabel(e)}</Link></Button>
        ))}
      </div>
      <Card className="gap-0 divide-y p-0">
        {d.rows.map((r) => (
          <details key={r.id} className="group px-4 py-3">
            <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm">
              <Badge variant="outline" className={cn(r.entity === "credential" && "border-warning text-warning-foreground dark:text-warning")}>{entityLabel(r.entity)}</Badge>
              <span className="font-medium">{r.action.replace(/_/g, " ")}</span>
              {r.target && <span className="min-w-0 truncate">“{r.target}”</span>}
              <span className="text-muted-foreground">by {r.actor || "system"}</span>
              <span className="ml-auto text-xs text-muted-foreground">{fmtDateTime(r.at)}</span>
            </summary>
            {r.changes.length > 0 && (
              <table className="mt-2 w-full table-fixed text-xs">
                <thead className="text-left text-muted-foreground">
                  <tr><th className="w-1/4 py-1 font-normal">Field</th><th className="py-1 font-normal">Before</th><th className="py-1 font-normal">After</th></tr>
                </thead>
                <tbody>
                  {r.changes.map((c) => (
                    <tr key={c.field} className="border-t align-top">
                      <td className="py-1 pr-2 font-medium">{c.field}</td>
                      <td className="break-words py-1 pr-2 text-muted-foreground [overflow-wrap:anywhere]">{c.before}</td>
                      <td className="break-words py-1 [overflow-wrap:anywhere]">{c.after}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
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
