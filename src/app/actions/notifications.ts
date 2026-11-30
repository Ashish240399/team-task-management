"use server";
import { revalidatePath } from "next/cache";
import { connectDb } from "@/server/db";
import { actor } from "@/server/auth";
import { run } from "@/server/action";
import { Notification } from "@/server/models";
import { unreadCount } from "@/server/queries";

export async function unreadCountAction() {
  return run(async () => unreadCount(await actor({ allowReadOnly: true })));
}

export async function markReadAction(id?: string | string[]) {
  return run(async () => {
    await connectDb();
    const user = await actor();
    const filter = Array.isArray(id) ? { _id: { $in: id } } : id ? { _id: id } : {};
    await Notification.updateMany({ userId: user.id, ...filter }, { isRead: true });
    revalidatePath("/", "layout");
    return unreadCount(user);
  });
}
