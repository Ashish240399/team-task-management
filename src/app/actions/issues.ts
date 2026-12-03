"use server";
import { revalidatePath } from "next/cache";
import { connectDb } from "@/server/db";
import { actor } from "@/server/auth";
import { run } from "@/server/action";
import { actOnIssue, commentOnIssue, createIssue } from "@/server/issues";
import { issueCommentSchema, issueSchema } from "@/lib/validation";
import type { IssueAction } from "@/lib/domain/issues";
import type { z } from "zod";
import { withItemPlanning, withIssuePlanning } from "@/server/planning-transaction";

const refresh = () => revalidatePath("/", "layout");

export async function createIssueAction(itemId: string, input: z.input<typeof issueSchema>) {
  return run(() => withItemPlanning(itemId, async () => {
    await connectDb();
    const n = await createIssue(await actor(), itemId, issueSchema.parse(input));
    refresh();
    return n;
  }));
}

export async function issueAction(issueId: string, action: IssueAction, comment?: string) {
  return run(() => withIssuePlanning(issueId, async () => {
    await connectDb();
    const result = await actOnIssue(await actor(), issueId, action, comment);
    refresh();
    return result;
  }));
}

export async function issueCommentAction(issueId: string, comment: string) {
  return run(async () => {
    await connectDb();
    await commentOnIssue(await actor(), issueId, issueCommentSchema.parse({ comment }).comment);
    refresh();
  });
}
