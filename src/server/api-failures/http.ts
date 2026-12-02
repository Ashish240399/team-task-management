import "server-only";
import { Types } from "mongoose";
import { canViewApiFailures } from "@/lib/api-failures";
import { sessionUnauthorized } from "@/lib/session-response";
import { getCurrentUser, type CurrentUser } from "@/server/auth";
import { connectDb } from "@/server/db";
import { Project } from "@/server/models";
import { isSameOriginRequest } from "@/server/http/same-origin";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
export const failureJson = (body: unknown, status = 200) => Response.json(body, { status, headers });
export const failureNotFound = () => failureJson({ error: "Not found." }, 404);

/**
 * Current session (and, for a mutation, a same-origin request) plus current project membership, loaded on every request. A project the user may not
 * read answers exactly like a missing one, so IDs never confirm that another project exists.
 */
export async function authorizeFailureAccess(projectId: string, mutation?: Request): Promise<{ user: CurrentUser } | { response: Response }> {
  const user = await getCurrentUser();
  if (!user) return { response: sessionUnauthorized() };
  // Browser mutations must come from TeamTrack's own pages; checked before any record is read.
  if (mutation && !isSameOriginRequest(mutation)) return { response: failureJson({ error: "Only same-origin requests are allowed." }, 403) };
  if (!/^[0-9a-f]{24}$/.test(projectId)) return { response: failureNotFound() };
  await connectDb();
  const project = await Project.findById(projectId, { memberIds: 1 }).lean<{ memberIds?: Types.ObjectId[] }>();
  if (!project || !canViewApiFailures(user, (project.memberIds ?? []).map(String))) return { response: failureNotFound() };
  return { user };
}

/** Run a read/complete handler; an unexpected error becomes a private, no-store 503 with no details. */
export async function failureHandler(work: () => Promise<Response>): Promise<Response> {
  try {
    return await work();
  } catch {
    console.error("API failures: a project request could not be completed");
    return failureJson({ error: "Unavailable." }, 503);
  }
}
