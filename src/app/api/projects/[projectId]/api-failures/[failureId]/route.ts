import { authorizeFailureAccess, failureHandler, failureJson, failureNotFound } from "@/server/api-failures/http";
import { completeApiFailure, deleteApiFailure, getApiFailure } from "@/server/api-failures/store";
import { isAdmin } from "@/lib/domain/permissions";
import { audit } from "@/server/audit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET — one visible failure of the project, with its request and response bodies. */
export function GET(_request: Request, context: { params: Promise<{ projectId: string; failureId: string }> }) {
  return failureHandler(async () => {
    const { projectId, failureId } = await context.params;
    const access = await authorizeFailureAccess(projectId);
    if ("response" in access) return access.response;
    const failure = await getApiFailure(projectId, failureId);
    return failure ? failureJson(failure) : failureNotFound();
  });
}

/** PATCH (no body) — mark the failure completed; it is deleted 3 days after the first completion. */
export function PATCH(request: Request, context: { params: Promise<{ projectId: string; failureId: string }> }) {
  return failureHandler(async () => {
    const { projectId, failureId } = await context.params;
    const access = await authorizeFailureAccess(projectId, request);
    if ("response" in access) return access.response;
    const result = await completeApiFailure(projectId, failureId, access.user.id);
    return result ? failureJson(result) : failureNotFound();
  });
}

/** DELETE — admins permanently remove one failure. The audit entry records who and which ID, never content. */
export function DELETE(request: Request, context: { params: Promise<{ projectId: string; failureId: string }> }) {
  return failureHandler(async () => {
    const { projectId, failureId } = await context.params;
    const access = await authorizeFailureAccess(projectId, request);
    if ("response" in access) return access.response;
    if (!isAdmin(access.user)) return failureJson({ error: "Only admins can delete API failures." }, 403);
    if (!(await deleteApiFailure(projectId, failureId))) return failureNotFound();
    await audit(access.user.id, "api_failure", failureId, "delete", null, { projectId });
    return failureJson({ deleted: true });
  });
}
