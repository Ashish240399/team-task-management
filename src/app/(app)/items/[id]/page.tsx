import { notFound } from "next/navigation";
import { requireUser, UserError } from "@/server/auth";
import { itemDetail } from "@/server/queries";
import { serialize } from "@/server/serialize";
import { ItemPage } from "@/components/work/item-detail";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  try {
    const d = await itemDetail(me, (await params).id);
    return { title: `${d.item.title} · ${d.item.projectCode}` };
  } catch {
    return {};
  }
}

/** A work item's full page — replaces the old side drawer. */
export default async function ItemRoute({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireUser();
  const { id } = await params;
  try {
    const d = await itemDetail(me, id);
    return <ItemPage initial={serialize<typeof d>(d)} me={me.id} />;
  } catch (e) {
    if (e instanceof UserError) notFound();
    throw e;
  }
}
