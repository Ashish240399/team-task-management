"use server";
import { revalidatePath } from "next/cache";
import { connectDb } from "@/server/db";
import { actor } from "@/server/auth";
import { run } from "@/server/action";
import * as work from "@/server/work";
import { itemDetail, runningTimers } from "@/server/queries";
import { dependencySchema } from "@/lib/validation";
import type { CommitInput } from "@/lib/domain/submission";
import type { DepAction } from "@/lib/domain/dependencies";
import type { Status } from "@/lib/domain/workflow";
import { withDependencyPlanning, withItemPlanning } from "@/server/planning-transaction";

const ctx = async (allowReadOnly = false) => {
  await connectDb();
  return actor({ allowReadOnly });
};
const done = <T>(x: T) => {
  revalidatePath("/", "layout");
  return x;
};

export async function startTimerAction(itemId: string, confirmSwitch = false, branch?: string) {
  return run(async () => done(await withItemPlanning(itemId, async () => work.startTimer(await ctx(), itemId, confirmSwitch, branch))));
}

export async function setBranchAction(itemId: string, branch: string) {
  return run(async () => done(await work.setBranch(await ctx(), itemId, branch)));
}

export async function pauseTimerAction(reason?: string, itemId?: string) {
  return run(async () => done(await work.pauseTimer(await ctx(), reason, itemId)));
}

export async function confirmTimerAction(itemId: string, stillWorking = true) {
  return run(async () => done(await work.confirmTimer(await ctx(), itemId, stillWorking)));
}

export async function markPartialAction(itemId: string) {
  return run(async () => done(await withItemPlanning(itemId, async () => work.markPartial(await ctx(), itemId))));
}

export async function completeAction(itemId: string, input: { commits: CommitInput[]; fixDescription?: string; note?: string; qaReady: boolean; branch?: string }) {
  return run(async () => done(await withItemPlanning(itemId, async () => work.completeWork(await ctx(), itemId, input))));
}

export async function startQaAction(itemId: string, confirmSwitch = false) {
  return run(async () => done(await withItemPlanning(itemId, async () => work.startQa(await ctx(), itemId, confirmSwitch))));
}

export async function finishTestingAction(itemId: string) {
  return run(async () => done(await withItemPlanning(itemId, async () => work.finishTesting(await ctx(), itemId))));
}

export async function raiseDependencyAction(itemId: string, input: { providerId?: string; externalProviderName?: string; description: string; neededBy?: string; keepWorking: boolean }) {
  return run(async () => {
    const v = dependencySchema.parse(input);
    const user = await ctx();
    await withItemPlanning(itemId, () => work.raiseDependency(user, itemId, { ...v, neededBy: v.neededBy ? new Date(`${v.neededBy}T12:00:00Z`) : null }));
    return done(undefined);
  });
}

export async function dependencyAction(depId: string, action: DepAction, note?: string) {
  return run(async () => {
    const user = await ctx();
    return done(await withDependencyPlanning(depId, () => work.actOnDependency(user, depId, action, note)));
  });
}

export async function overrideStatusAction(itemId: string, status: Status, reason: string) {
  return run(async () => done(await withItemPlanning(itemId, async () => work.overrideStatus(await ctx(), itemId, status, reason))));
}

export async function getItemDetailAction(itemId: string) {
  return run(async () => itemDetail(await ctx(true), itemId));
}

export async function getRunningTimerAction() {
  return run(async () => runningTimers(await ctx(true)));
}
