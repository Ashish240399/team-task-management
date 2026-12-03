import { canViewAll, isReadOnly } from "@/lib/domain/permissions";
import Link from "next/link";
import { redirect } from "next/navigation";
import { TestTube2 } from "lucide-react";
import { requireUser } from "@/server/auth";
import { qaHome } from "@/server/queries";
import { PageHeader, Section, Empty } from "@/components/pages/section";
import { ItemList } from "@/components/pages/item-list";

export const metadata = { title: "QA queue" };

export default async function QaPage() {
  const me = await requireUser();
  const teamView = canViewAll(me);
  if (!me.isQa && !teamView) redirect("/");
  const d = await qaHome(me);
  return (
    <>
      <PageHeader title="QA queue" subtitle={teamView ? "View QA work and the testing queue across all projects." : "Items you developed are hidden — someone else tests those."} />
      <div className="space-y-8">
        <Section title={teamView ? "In testing" : "I’m testing"} count={d.inQa.length}>
          {d.inQa.length ? <ItemList items={d.inQa} me={me.id} mode="testing" readOnly={isReadOnly(me)} /> : <p className="text-sm text-muted-foreground">{teamView ? "No tasks are being tested." : "Nothing in progress. Pick one from the queue below."}</p>}
        </Section>
        {d.retests.length > 0 && (
          <Section title="Issues to retest" count={d.retests.length}>
            <ul className="divide-y rounded-lg border">
              {d.retests.map(issue => (
                <li key={issue.id}>
                  <Link className="block p-3 hover:bg-muted focus-visible:outline-ring" href={`/items/${issue.itemId}?tab=issues#issue-${issue.id}`}>
                    <span className="block text-sm font-medium">#{issue.number} {issue.title}</span>
                    <span className="text-xs text-muted-foreground">{issue.itemTitle}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </Section>
        )}
        <Section title="Ready for QA" count={d.queue.length}>
          {d.queue.length ? <ItemList items={d.queue} me={me.id} mode="qa" readOnly={isReadOnly(me)} /> : <Empty icon={<TestTube2 className="size-8" />} title="No tasks waiting for QA" hint={d.retests.length ? "Individual fixes are listed above." : teamView ? "No tasks are waiting for QA." : "You’ll get a notification when something is ready."} />}
        </Section>
        {d.recentlyFailed.length > 0 && (
          <Section title={teamView ? "Recent QA failures" : "Recently failed by me"} count={d.recentlyFailed.length}>
            {/* BUG-38: past activity — shows each item's status now and why you failed it. */}
            <p className="-mt-1 mb-2 text-xs text-muted-foreground">Status shown is where each item is now.</p>
            <ItemList items={d.recentlyFailed} me={me.id} mode="history" readOnly={isReadOnly(me)} />
          </Section>
        )}
      </div>
    </>
  );
}
