import { authorizeFailureAccess, failureJson, failureNotFound } from "@/server/api-failures/http";
import { completeApiFailure, getApiFailure } from "@/server/api-failures/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET — one visible failure of the project, with its request and response bodies. */
export async function GET(_request: Request, context: { params: Promise<{ projectId: string; failureId: string }> }) {
  const { projectId, failureId } = await context.params;
  const access = await authorizeFailureAccess(projectId);
  if ("response" in access) return access.response;
  const failure = await getApiFailure(projectId, failureId);
  return failure ? failureJson(failure) : failureNotFound();
}

/** PATCH (no body) — mark the failure completed; it is deleted 3 days after the first completion. */
export async function PATCH(request: Request, context: { params: Promise<{ projectId: string; failureId: string }> }) {
  const { projectId, failureId } = await context.params;
  const access = await authorizeFailureAccess(projectId, request);
  if ("response" in access) return access.response;
  const result = await completeApiFailure(projectId, failureId, access.user.id);
  return result ? failureJson(result) : failureNotFound();
}
