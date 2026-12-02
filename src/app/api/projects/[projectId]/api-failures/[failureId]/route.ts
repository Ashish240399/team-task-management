import { authorizeFailureAccess, failureJson, failureNotFound } from "@/server/api-failures/http";
import { getApiFailure } from "@/server/api-failures/store";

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
