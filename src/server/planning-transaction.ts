import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import mongoose, { type ClientSession } from "mongoose";
import { connectDb } from "./db";
import { actor, UserError } from "./auth";
import { Dependency, Issue, Project, TimeCorrection, TimeLog, WorkItem } from "./models";

const effects = new AsyncLocalStorage<(() => Promise<unknown>)[]>();
const mutationSessions = new AsyncLocalStorage<ClientSession>();

/** Share one transaction across command snapshots, existing actions and result persistence. */
export async function withMutationTransaction<T>(operation: () => Promise<T>): Promise<T> {
  if (mutationSessions.getStore()) return operation();
  await connectDb();
  mongoose.set("transactionAsyncLocalStorage", true);
  let committedEffects: (() => Promise<unknown>)[] = [];
  const result = await mongoose.connection.transaction(session => {
    // Mongoose may retry the callback; only the committed attempt's queue may escape.
    const queue: (() => Promise<unknown>)[] = [];
    return mutationSessions.run(session, () => effects.run(queue, async () => {
      const value = await operation();
      committedEffects = queue;
      return value;
    }));
  });
  for (const effect of committedEffects) await effect();
  return result;
}

/** Queue push delivery after commit, including when MongoDB retries a transaction. */
export function deferPlanningEffect(effect: () => Promise<unknown>): boolean {
  const queue = effects.getStore();
  if (!queue) return false;
  queue.push(effect);
  return true;
}

/** Every structural/schedule mutation locks the same project before reading its plan. */
export async function withProjectPlanning<T>(projectId: string, operation: () => Promise<T>): Promise<T> {
  return withMutationTransaction(async () => {
    const user = await actor();
    const session = mutationSessions.getStore()!;
    const locked = await Project.updateOne({ _id: projectId, ...(!user.isAdmin ? { memberIds: user.id } : {}) }, { $inc: { planningVersion: 1 } }, { session });
    if (!locked.matchedCount) throw new UserError("You don't have access to this project.");
    return operation();
  });
}

export async function withItemPlanning<T>(itemId: string, operation: () => Promise<T>): Promise<T> {
  await connectDb();
  const item = await WorkItem.findById(itemId, { projectId: 1 }).lean();
  if (!item) throw new UserError("That task no longer exists.");
  return withProjectPlanning(String(item.projectId), operation);
}

export async function withDependencyPlanning<T>(dependencyId: string, operation: () => Promise<T>): Promise<T> {
  await connectDb();
  const dep = await Dependency.findById(dependencyId, { projectId: 1 }).lean();
  if (!dep) throw new UserError("That dependency no longer exists.");
  return withProjectPlanning(String(dep.projectId), operation);
}

export async function withTimeLogPlanning<T>(logId: string, operation: () => Promise<T>): Promise<T> {
  await connectDb();
  const log = await TimeLog.findById(logId, { workItemId: 1 }).lean();
  if (!log) throw new UserError("That time entry no longer exists.");
  return withItemPlanning(String(log.workItemId), operation);
}

export async function withTimeCorrectionPlanning<T>(correctionId: string, operation: () => Promise<T>): Promise<T> {
  await connectDb();
  const correction = await TimeCorrection.findById(correctionId, { workItemId: 1 }).lean();
  if (!correction) throw new UserError("That correction no longer exists.");
  return withItemPlanning(String(correction.workItemId), operation);
}

export async function withIssuePlanning<T>(issueId: string, operation: () => Promise<T>): Promise<T> {
  await connectDb();
  const issue = await Issue.findById(issueId, { workItemId: 1 }).lean();
  if (!issue) throw new UserError("That issue no longer exists.");
  return withItemPlanning(String(issue.workItemId), operation);
}
