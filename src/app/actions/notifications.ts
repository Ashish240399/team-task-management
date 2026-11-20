"use server";
import { revalidatePath } from "next/cache";
import { connectDb } from "@/server/db";
import { actor } from "@/server/auth";
import { run } from "@/server/action";
import { Notification } from "@/server/models";
import { unreadCount } from "@/server/queries";

export async function unreadCountAction() {
  return run(async () => unreadCount(await actor()));
}

export async function markReadAction(id?: string) {
  return run(async () => {
    await connectDb();
    const user = await actor();
    await Notification.updateMany({ userId: user.id, ...(id ? { _id: id } : {}) }, { isRead: true });
    revalidatePath("/", "layout");
  });
}
